"""Owner-only, read-only Git inspection rooted in a task's execution snapshot."""
import difflib
import json
import os
from pathlib import Path
import subprocess

from fastapi import Depends, HTTPException, Query

MAX_FILE = 256_000


def git(cwd, *args, optional=False, config=()):
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith('GIT_')}
    env['GIT_OPTIONAL_LOCKS'] = '0'
    command = ['git', '--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false',
               '-c', 'core.untrackedCache=false', *config, '-C', str(cwd), *args]
    try:
        result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            timeout=10, env=env, shell=False, creationflags=0x08000000 if os.name == 'nt' else 0)
    except (OSError, subprocess.TimeoutExpired):
        raise HTTPException(409, 'Git 실행 위치와 설치 상태를 확인하세요.') from None
    if result.returncode:
        if optional:
            return None
        raise HTTPException(409, 'Git 저장소를 읽지 못했습니다. 원본 작업 경로를 확인하세요.')
    if len(result.stdout) > 4_000_000:
        raise HTTPException(413, '변경 목록이 너무 큽니다. 프로젝트 범위를 줄여 주세요.')
    return result.stdout


def safe_config(cwd):
    # Status may otherwise execute a repository's clean/process filters while
    # refreshing file state. Never execute them, textconv, external diff or hooks.
    keys = git(cwd, 'config', '--name-only', '--get-regexp', r'^filter\..*\.(clean|process|required)$', optional=True) or b''
    config = []
    for key in keys.decode('utf-8', 'replace').splitlines():
        if key.startswith('filter.') and key.rsplit('.', 1)[-1] in ('clean', 'process', 'required'):
            config.extend(('-c', key + ('=false' if key.endswith('.required') else '=')))
    return config


def scope(store, tid, user):
    with store.db() as c:
        task = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
        if not task:
            raise HTTPException(404, '작업을 찾을 수 없습니다.')
        store.room(c, task['room_id'], user['id'])
        if task['owner_id'] != user['id']:
            raise HTTPException(403, '실행 연결 소유자만 로컬 변경을 검토할 수 있습니다.')
        execution = json.loads(task['snapshot']).get('execution', {})
    if not execution.get('cwd'):
        raise HTTPException(409, '이 작업에는 확인된 실행 경로가 없습니다. 새 Codex 작업부터 변경 검토를 지원합니다.')
    cwd = Path(execution['cwd']).resolve()
    if not cwd.is_dir():
        raise HTTPException(409, '원래 실행 경로가 존재하지 않습니다.')
    root = Path(git(cwd, 'rev-parse', '--show-toplevel').decode('utf-8').strip()).resolve()
    if not cwd.is_relative_to(root):
        raise HTTPException(409, '실행 경로와 저장소 경계가 일치하지 않습니다.')
    return cwd, root


def changed(cwd, root):
    records = git(root, 'status', '--porcelain=v1', '-z', '--untracked-files=all',
                  '--ignore-submodules=all', '--', cwd.relative_to(root).as_posix() or '.', config=safe_config(root)).split(b'\0')
    files, index = [], 0
    while index < len(records) and records[index]:
        record = records[index].decode('utf-8', 'replace')
        index += 1
        code, name = record[:2], record[3:]
        original = None
        if 'R' in code or 'C' in code:
            original = records[index].decode('utf-8', 'replace')
            index += 1
        path = root / name
        if not path.resolve().is_relative_to(cwd):
            continue
        files.append({'path': name, 'original_path': original, 'status': code,
                      'staged': code[0] not in (' ', '?'), 'unstaged': code[1] != ' '})
    return files


def install(app, store, actor):
    @app.get('/api/tasks/{tid}/changes')
    def changes(tid: str, user=Depends(actor)):
        cwd, root = scope(store, tid, user)
        files = changed(cwd, root)
        return {'task_id': tid, 'root': str(root), 'cwd': str(cwd), 'files': files[:500],
                'truncated': len(files) > 500, 'read_only': True, 'attribution': 'current_worktree'}

    @app.get('/api/tasks/{tid}/changes/diff')
    def diff(tid: str, path: str = Query(min_length=1, max_length=1500),
             staged: bool = False, user=Depends(actor)):
        cwd, root = scope(store, tid, user)
        files = changed(cwd, root)
        selected = next((f for f in files if f['path'] == path), None)
        if selected is None:
            raise HTTPException(409, '현재 변경 목록에 없는 파일입니다. 목록을 새로고침하세요.')
        if not selected['staged' if staged else 'unstaged']:
            raise HTTPException(409, '선택한 비교 기준의 변경이 사라졌습니다. 목록을 새로고침하세요.')
        if selected['status'] in ('DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'):
            raise HTTPException(409, '병합 충돌이 있는 파일입니다. 원본 저장소에서 확인하세요.')
        target = root / path
        if not target.resolve().is_relative_to(cwd) or target.is_symlink():
            raise HTTPException(403, '실행 경로 밖이나 심볼릭 링크의 내용은 표시하지 않습니다.')
        if staged:
            before = git(root, 'show', 'HEAD:' + (selected['original_path'] or path), optional=True) or b''
            after = git(root, 'show', ':' + path, optional=True) or b''
        else:
            before = git(root, 'show', ':' + path, optional=True) or b''
            try:
                if target.exists() and not target.is_file():
                    raise HTTPException(409, '일반 파일만 비교할 수 있습니다.')
                with target.open('rb') as stream:
                    after = stream.read(MAX_FILE + 1)
            except FileNotFoundError:
                after = b''
            except OSError:
                raise HTTPException(409, '파일이 변경됐거나 읽을 수 없습니다.') from None
        binary = b'\0' in before or b'\0' in after
        large = len(before) > MAX_FILE or len(after) > MAX_FILE
        patch = ''
        if not binary and not large:
            previous = selected['original_path'] if staged and selected['original_path'] else path
            lines = difflib.unified_diff(
                before.decode('utf-8', 'replace').splitlines(keepends=True),
                after.decode('utf-8', 'replace').splitlines(keepends=True),
                fromfile='before/' + previous, tofile='after/' + path)
            # Mark unterminated lines so a deletion and addition never appear as one line.
            patch = ''.join(line if line.endswith('\n') else line + '\n\\ No newline at end of file\n'
                            for line in lines)
        return {'task_id': tid, 'path': path, 'staged': staged, 'binary': binary,
                'truncated': large or len(patch) > 120_000, 'diff': patch[:120_000],
                'attribution': 'current_worktree', 'read_only': True}
