"""Read-only local history discovery and owner-scoped, bounded imports.

No provider process, login, inference, source writes or execution resume is involved.
Jobs commit each imported chat independently; cancelled/interrupted jobs keep receipts.
"""
from collections import OrderedDict
import hashlib
import heapq
import json
import os
from pathlib import Path
import threading
import time
from typing import Literal
from uuid import uuid4

from fastapi import Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

MAX_FILES = 500
MAX_ENTRIES = 20000
MAX_BYTES = 32 * 1024 * 1024
MAX_LINE = 1024 * 1024
MAX_RECORDS = 100000
MAX_MESSAGES = 200
MAX_TEXT = 120000


def dump(value):
    return json.dumps(value, ensure_ascii=False)


def key(*parts):
    return hashlib.sha256('\0'.join(map(str, parts)).encode()).hexdigest()[:32]


def project_key(cwd):
    # Windows paths are case-insensitive; retain worktree paths as separate projects.
    value = cwd.replace('\\', '/').rstrip('/')
    return value.casefold() if ':' in value[:3] or value.startswith('//') else value


def source_account(provider, root):
    root = Path(root)
    # Moving a Codex session to its archive does not create a new conversation.
    return str(root.parent if provider=='codex' and root.name in ('sessions','archived_sessions') else root)


def plain(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return '\n'.join(b.get('text', '') for b in content if isinstance(b, dict)
                         and b.get('type') in ('text', 'input_text', 'output_text')
                         and isinstance(b.get('text'), str))
    return ''


def hidden_user(text):
    return text.lstrip().startswith(('# AGENTS.md instructions', '<environment_context>',
        '<permissions instructions>', '<turn_aborted>', '<system-reminder>',
        '<local-command', '<command-name>', '<task-notification>'))


def records(path, max_bytes=MAX_BYTES, cancelled=lambda: False):
    used = 0
    with path.open('rb') as source:
        for index in range(MAX_RECORDS):
            if cancelled():
                raise InterruptedError()
            line = source.readline(min(MAX_LINE + 1, max_bytes - used + 1))
            if not line:
                return
            used += len(line)
            if used > max_bytes:
                yield index, None, used
                return
            if len(line)>MAX_LINE:
                # Drain a giant tool/blob record without allocating it, then keep reading.
                while not line.endswith(b'\n'):
                    if cancelled():
                        raise InterruptedError()
                    line=source.readline(min(65536,max_bytes-used+1))
                    used+=len(line)
                    if not line or used>max_bytes:
                        yield index,None,used
                        return
                yield index,{'_dorka_truncated_record':True},used
                continue
            # A writer's unfinished last record is not committed history.
            if not line.endswith(b'\n'):
                yield index, None, used
                return
            try:
                row = json.loads(line)
                yield index, row if isinstance(row, dict) else {}, used
            except (ValueError, UnicodeError):
                yield index, {}, used
        yield MAX_RECORDS, None, used


def metadata(path, provider, cancelled=lambda: False):
    result = {'session_id': '', 'project_path': '', 'branch': '', 'title': '', 'provider': provider}
    for _, row, _ in records(path, min(MAX_BYTES, 2 * MAX_LINE), cancelled):
        if row is None:
            break
        payload = row.get('payload') if isinstance(row.get('payload'), dict) else {}
        if provider == 'codex' and row.get('type') == 'session_meta':
            result['session_id'] = str(payload.get('id') or payload.get('session_id') or '')[:200]
            result['project_path'] = str(payload.get('cwd') or '')[:1000]
            git = payload.get('git') or {}
            result['branch'] = str(git.get('branch') or '')[:100] if isinstance(git, dict) else ''
        if provider == 'claude':
            result['session_id'] = result['session_id'] or str(row.get('sessionId') or '')[:200]
            result['project_path'] = result['project_path'] or str(row.get('cwd') or '')[:1000]
            result['branch'] = result['branch'] or str(row.get('gitBranch') or '')[:100]
        message = visible(row, provider)
        if message and message['role'] == 'user' and not result['title']:
            result['title'] = ' '.join(message['text'].split())[:100]
        if result['session_id'] and result['project_path'] and result['title']:
            break
    result['title'] = result['title'] or '제목 없는 대화'
    return result


def visible(row, provider):
    record_type = row.get('type')
    origin = 'message'
    if provider == 'claude':
        if record_type not in ('user', 'assistant') or any(row.get(k) for k in ('isSidechain', 'isMeta', 'isCompactSummary')):
            return None
        value = row.get('message') or {}
        if not isinstance(value, dict):
            return None
        role = record_type
        text = plain(value.get('content'))
        native_id = row.get('uuid') or value.get('id')
    else:
        value = row.get('payload') or {}
        if not isinstance(value, dict):
            return None
        if record_type == 'event_msg' and value.get('type') == 'user_message':
            role, text, native_id, origin = 'user', value.get('message', ''), None, 'event'
        elif record_type == 'response_item' and value.get('type') == 'message':
            role = value.get('role')
            if role not in ('user', 'assistant') or value.get('channel') not in (None, 'final', 'commentary'):
                return None
            text, native_id = plain(value.get('content')), value.get('id')
        else:
            return None
    if not isinstance(text, str) or not text.strip() or (role == 'user' and hidden_user(text)):
        return None
    return {'role': role, 'text': text.strip(), 'native_id': str(native_id or '')[:200],
            'timestamp': str(row.get('timestamp') or '')[:60], 'origin': origin}


def transcript(path, provider, cancelled=lambda: False):
    messages = OrderedDict()
    first = None
    total = skipped = 0
    limited = False
    used = 0
    previous = None
    for index, row, used in records(path, cancelled=cancelled):
        if row is None:
            limited = True
            break
        if row.get('_dorka_truncated_record'):
            limited = True
            skipped += 1
            continue
        message = visible(row, provider)
        if not message:
            skipped += 1
            continue
        # Two Codex encodings of the same adjacent user prompt are one public turn.
        duplicate = (previous and provider == 'codex' and message['role'] == previous['role'] == 'user'
                     and message['text'] == previous['text'] and message['origin'] != previous['origin'])
        if duplicate:
            previous = None
            continue
        previous = message.copy()
        message['id'] = message.pop('native_id') or f'line-{index}'
        message.pop('origin')
        message['truncated'] = len(message['text']) > 8000
        message['text'] = message['text'][:8000]
        if message['id'] not in messages:
            total += 1
        messages[message['id']] = message
        if first is None and message['role'] == 'user':
            first = message
        while len(messages) > MAX_MESSAGES - 1:
            messages.popitem(last=False)
    kept = list(messages.values())
    if first and all(m['id'] != first['id'] for m in kept):
        kept.insert(0, first)
    while sum(len(m['text']) for m in kept) > MAX_TEXT and len(kept) > 1:
        kept.pop(1 if first and kept[0]['id'] == first['id'] else 0)
    return {'messages': kept, 'visible_count': total, 'omitted_messages': max(0, total - len(kept)),
            'excluded_records': skipped, 'limited': limited, 'read_bytes': used,
            'truncated_messages': sum(m['truncated'] for m in kept),
            'mode': 'history_only', 'can_resume': False,
            'notice': '공개 텍스트 기록만 가져옵니다. 도구 로그·추론·첨부는 제외하며 원래 실행 세션은 재개하지 않습니다.'}


class Input(BaseModel):
    model_config = ConfigDict(extra='forbid')


class Scan(Input):
    provider: Literal['codex', 'claude', 'all'] = 'all'


class Selection(Input):
    candidate_ids: list[str] = Field(min_length=1, max_length=30)


class History:
    def __init__(self, app, store, actor):
        self.store = store
        self.roots = {'codex': [Path.home()/'.codex/sessions', Path.home()/'.codex/archived_sessions'],
                      'claude': [Path.home()/'.claude/projects']}
        with store.db(True) as c:
            c.executescript('''
            CREATE TABLE IF NOT EXISTS history_jobs(id TEXT PRIMARY KEY, owner TEXT NOT NULL,
              kind TEXT NOT NULL, status TEXT NOT NULL, progress INTEGER DEFAULT 0, result TEXT DEFAULT '{}', created REAL);
            CREATE TABLE IF NOT EXISTS history_candidates(id TEXT PRIMARY KEY, owner TEXT NOT NULL,
              provider TEXT NOT NULL, root TEXT NOT NULL, path TEXT NOT NULL, fingerprint TEXT NOT NULL,
              metadata TEXT NOT NULL, scan_id TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS history_projects(id TEXT PRIMARY KEY, owner TEXT NOT NULL,
              project_key TEXT NOT NULL, room_id TEXT NOT NULL REFERENCES rooms(id), path TEXT NOT NULL,
              UNIQUE(owner,project_key));
            CREATE TABLE IF NOT EXISTS history_chats(id TEXT PRIMARY KEY, owner TEXT NOT NULL,
              project_id TEXT NOT NULL REFERENCES history_projects(id), source_key TEXT NOT NULL,
              provider TEXT NOT NULL, source_session TEXT NOT NULL, title TEXT NOT NULL,
              body TEXT NOT NULL, imported REAL NOT NULL, source_path TEXT NOT NULL,
              UNIQUE(owner,source_key));
            CREATE TABLE IF NOT EXISTS onboarding(owner TEXT PRIMARY KEY, version INTEGER NOT NULL, completed REAL);
            CREATE INDEX IF NOT EXISTS history_job_owner ON history_jobs(owner,created);
            CREATE INDEX IF NOT EXISTS history_chat_project ON history_chats(owner,project_id);
            CREATE INDEX IF NOT EXISTS history_chat_title ON history_chats(owner,lower(trim(title)),id);
            ''')
            c.execute("UPDATE history_jobs SET status='interrupted',result=? WHERE status='running'",
                      (dump({'message': '앱이 종료되어 중단되었습니다. 완료된 가져오기는 보존됩니다.'}),))

        @app.post('/api/history/scan')
        def scan(body: Scan, user=Depends(actor)):
            return self.start(user['id'], 'scan', body.provider)

        @app.get('/api/history/jobs/{jid}')
        def job(jid: str, offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=500), user=Depends(actor)):
            with store.db() as c:
                row = self.owned(c, 'history_jobs', jid, user['id'])
                result = json.loads(row['result'])
                if row['kind'] == 'scan':
                    rows = c.execute('SELECT id,metadata FROM history_candidates WHERE owner=? AND scan_id=? ORDER BY json_extract(metadata,\'$.modified\') DESC LIMIT ? OFFSET ?',
                                     (user['id'], jid, limit, offset)).fetchall()
                    result['candidates'] = [dict(id=r['id'], **json.loads(r['metadata'])) for r in rows]
                    result['total'] = c.execute('SELECT count(*) FROM history_candidates WHERE owner=? AND scan_id=?', (user['id'],jid)).fetchone()[0]
                    result['offset'] = offset
                # A preview or import becomes the latest job. Keep the list discoverable
                # after a reload without re-scanning the user's disk.
                scan = c.execute('SELECT scan_id FROM history_candidates WHERE owner=? LIMIT 1',
                                 (user['id'],)).fetchone()
                return {**dict(row), 'result': result, 'scan_id': scan['scan_id'] if scan else None}

        @app.post('/api/history/jobs/{jid}/cancel')
        def cancel(jid: str, user=Depends(actor)):
            with store.db(True) as c:
                self.owned(c, 'history_jobs', jid, user['id'])
                c.execute("UPDATE history_jobs SET status='cancelled' WHERE id=? AND status='running'", (jid,))
            return {'message': '중단했습니다. 이미 가져온 대화는 유지됩니다.'}

        @app.post('/api/history/candidates/{cid}/preview')
        def preview(cid: str, user=Depends(actor)):
            with store.db() as c:
                self.owned(c, 'history_candidates', cid, user['id'])
            return self.start(user['id'], 'preview', cid)

        @app.post('/api/history/import')
        def import_chats(body: Selection, user=Depends(actor)):
            with store.db() as c:
                for cid in body.candidate_ids:
                    self.owned(c, 'history_candidates', cid, user['id'])
            return self.start(user['id'], 'import', list(dict.fromkeys(body.candidate_ids)))

        @app.get('/api/history/projects')
        def projects(q: str=Query('',max_length=200),offset: int=Query(0,ge=0),
                     search_chats: bool=False, chat_offset: int=Query(0,ge=0),
                     room_links: bool=False,user=Depends(actor)):
            with store.db() as c:
                clause='p.owner=? AND (?=\'\' OR instr(lower(r.name || char(10) || p.path),lower(?))>0)'
                args=(user['id'],q,q)
                total=c.execute('SELECT count(*) FROM history_projects p JOIN rooms r ON r.id=p.room_id WHERE '+clause,args).fetchone()[0]
                rows=c.execute('''SELECT p.*,r.name,(SELECT count(*) FROM history_chats h WHERE h.project_id=p.id AND h.owner=p.owner) chat_count
                    FROM history_projects p JOIN rooms r ON r.id=p.room_id WHERE '''+clause+' ORDER BY r.created DESC,p.id LIMIT 50 OFFSET ?',(*args,offset)).fetchall()
                result = {'projects':[dict(r) for r in rows],'total':total,'offset':offset}
                if search_chats and q:
                    # Search only imported public titles. A hit never loads the transcript.
                    scope = ''' FROM history_chats h
                        JOIN history_projects p ON p.id=h.project_id AND p.owner=h.owner
                        JOIN rooms r ON r.id=p.room_id
                        WHERE h.owner=? AND instr(lower(h.title),lower(?))>0'''
                    params = (user['id'],q)
                    result['match_total'] = c.execute('SELECT count(*)'+scope,params).fetchone()[0]
                    link = ',p.room_id project_room_id' if room_links else ''
                    matches = c.execute('''SELECT h.id,h.title,h.provider,h.project_id,
                        r.name project_name''' + link + scope + ' ORDER BY h.imported DESC,h.id LIMIT 25 OFFSET ?',
                        (*params,chat_offset)).fetchall()
                    result['matches'] = self.with_tags(c, user['id'], matches)
            return result

        @app.get('/api/history/projects/{pid}')
        def project(pid: str, offset: int = Query(0, ge=0), q: str = Query('', max_length=200), user=Depends(actor)):
            with store.db() as c:
                row = self.owned(c, 'history_projects', pid, user['id'])
                scope = ' FROM history_chats WHERE project_id=? AND owner=? AND instr(lower(title),lower(?))>0'
                params = (pid,user['id'],q)
                chats = c.execute('SELECT id,title,provider,imported'+scope+' ORDER BY imported DESC,id LIMIT 50 OFFSET ?',
                                  (*params,offset)).fetchall()
                total = c.execute('SELECT count(*)'+scope,params).fetchone()[0]
                tagged = self.with_tags(c, user['id'], chats)
            return {**dict(row), 'chats': tagged, 'total': total, 'offset': offset}

        @app.get('/api/history/chats/{cid}')
        def chat(cid: str, offset: int = Query(0, ge=0), summary_only: bool = False, user=Depends(actor)):
            with store.db() as c:
                if summary_only:
                    summary = c.execute('SELECT id,title,provider FROM history_chats WHERE id=? AND owner=?',
                                        (cid,user['id'])).fetchone()
                    if not summary:
                        raise HTTPException(404, '내 계정의 가져오기 항목을 찾을 수 없습니다.')
                    return self.with_tags(c, user['id'], [summary])[0]
                row = self.with_tags(c, user['id'], [self.owned(c, 'history_chats', cid, user['id'])])[0]
                project = self.owned(c, 'history_projects', row['project_id'], user['id'])
            body = json.loads(row['body'])
            messages = body.pop('messages')
            context = self.excerpt(messages)
            reference = self.reference(row, messages)
            return {**dict(row), 'body': {**body, 'messages': messages[offset:offset+40]},
                    'total': len(messages), 'offset': offset, 'room_id': project['room_id'],
                    'reference': reference, 'history_version': self.version(row, project, reference),
                    'context': f"[가져온 과거 대화 · 실행 재개 아님 · {row['provider']}]\n{context}\n\n다음 요청: "}

        @app.post('/api/history/onboarding/complete')
        def complete(user=Depends(actor)):
            with store.db(True) as c:
                c.execute('INSERT OR REPLACE INTO onboarding VALUES(?,1,?)', (user['id'], time.time()))
            return {'message': '작업실을 시작합니다.'}

    @staticmethod
    def with_tags(c, owner, rows):
        """Compare the page's titles with the owner's entire library, without loading bodies."""
        if not rows:
            return []
        titles = {row['title'] for row in rows}
        placeholders = ','.join('lower(trim(?))' for _ in titles)
        groups = {}
        for name, cid in c.execute(
            'SELECT lower(trim(title)), id FROM history_chats '
            f'WHERE owner=? AND lower(trim(title)) IN ({placeholders})', (owner, *titles)
        ):
            groups.setdefault(name, []).append(cid)
        tags = {}
        for ids in groups.values():
            if len(ids) < 2:
                continue
            width = 4
            while len({cid[-width:] for cid in ids}) < len(ids):
                width += 1
            tags.update((cid, cid[-width:]) for cid in ids)
        return [{**dict(row), **({'tag': tags[row['id']]} if row['id'] in tags else {})} for row in rows]

    @staticmethod
    def version(row, project, reference):
        # A repeat import with the same handoff must not invalidate an open draft.
        return key(row['id'], project['id'], project['room_id'], reference)

    @staticmethod
    def excerpt(messages):
        selected = messages[:1] + messages[-5:] if len(messages)>6 else messages
        return '\n\n'.join(f"[{m['role']}] {m['text']}" for m in selected)[:4000]

    @classmethod
    def reference(cls, source, messages):
        header = f"[읽기 전용 과거 대화 · 실행 재개 아님 · {source['provider']} · {source['title']}]\n"
        return header + cls.excerpt(messages)

    @staticmethod
    def owned(c, table, identifier, owner):
        row = c.execute(f'SELECT * FROM {table} WHERE id=? AND owner=?', (identifier,owner)).fetchone()
        if not row:
            raise HTTPException(404, '내 계정의 가져오기 항목을 찾을 수 없습니다.')
        return row

    def summary(self, owner):
        with self.store.db() as c:
            job = c.execute('SELECT id,kind,status,progress FROM history_jobs WHERE owner=? ORDER BY created DESC LIMIT 1', (owner,)).fetchone()
            projects = c.execute('''SELECT p.*,r.name,(SELECT count(*) FROM history_chats h WHERE h.project_id=p.id AND h.owner=p.owner) chat_count
                FROM history_projects p JOIN rooms r ON r.id=p.room_id WHERE p.owner=? ORDER BY r.created DESC LIMIT 100''', (owner,)).fetchall()
            completed = c.execute('SELECT version FROM onboarding WHERE owner=?', (owner,)).fetchone()
        return {'job': dict(job) if job else None, 'projects': [dict(r) for r in projects],
                'onboarding_complete': bool(completed), 'version': 1}

    def start(self, owner, kind, payload):
        jid = uuid4().hex
        with self.store.db(True) as c:
            if c.execute("SELECT 1 FROM history_jobs WHERE owner=? AND status='running'", (owner,)).fetchone():
                raise HTTPException(409, '진행 중인 탐색·가져오기를 완료하거나 중단하세요.')
            if c.execute("SELECT count(*) FROM history_jobs WHERE status='running'").fetchone()[0]>=4:
                raise HTTPException(409, '가져오기 작업이 많습니다. 잠시 후 다시 시도하세요.')
            c.execute('INSERT INTO history_jobs(id,owner,kind,status,created) VALUES(?,?,?,\'running\',?)', (jid,owner,kind,time.time()))
        threading.Thread(target=self.run, args=(jid,owner,kind,payload), daemon=True).start()
        return {'id': jid, 'message': '기록을 확인 중입니다. 작업실을 계속 사용할 수 있습니다.'}

    def cancelled(self, jid):
        with self.store.db() as c:
            row = c.execute('SELECT status FROM history_jobs WHERE id=?', (jid,)).fetchone()
        return not row or row['status'] != 'running'

    def guard(self, jid):
        next_check = 0
        stopped = False
        def check():
            nonlocal next_check, stopped
            now = time.monotonic()
            if now >= next_check:
                stopped = self.cancelled(jid)
                next_check = now + .05
            return stopped
        return check

    def safe_path(self, root, path):
        root, path = Path(root), Path(path)
        # Do not follow symlinks/junctions outside the selected history source.
        relative = path.relative_to(root)
        current = root
        for part in ('', *relative.parts):
            current = current / part
            if current.is_symlink() or current.is_junction():
                raise ValueError('linked source')
        if not path.resolve().is_relative_to(root.resolve()) or not path.is_file():
            raise ValueError('source path')
        return path

    @staticmethod
    def fingerprint(path):
        stat = path.stat()
        return f'{stat.st_size}:{stat.st_mtime_ns}'

    def read_candidate(self, cid, owner, jid):
        with self.store.db() as c:
            row = dict(self.owned(c, 'history_candidates', cid, owner))
        path = self.safe_path(row['root'], row['path'])
        if self.fingerprint(path) != row['fingerprint']:
            raise ValueError('changed source')
        data = transcript(path, row['provider'], self.guard(jid))
        if self.fingerprint(path) != row['fingerprint']:
            raise ValueError('changed source')
        return row, data

    def discover(self, jid, owner, provider):
        newest = []
        entries = skipped = 0
        deadline = time.monotonic()+30
        cancelled = self.guard(jid)
        for kind, roots in self.roots.items():
            if provider not in ('all',kind):
                continue
            for root in roots:
                if not root.is_dir() or root.is_symlink() or root.is_junction():
                    continue
                for folder, directories, files in os.walk(root, followlinks=False):
                    directories[:] = [d for d in directories if not (Path(folder)/d).is_symlink()
                        and not (Path(folder)/d).is_junction() and d not in ('subagents',)]
                    if len(Path(folder).relative_to(root).parts)>=5:
                        directories.clear()
                    for name in files:
                        entries += 1
                        if entries>MAX_ENTRIES or time.monotonic()>deadline or cancelled():
                            break
                        if not name.endswith('.jsonl') or name.startswith('agent-'):
                            continue
                        try:
                            path = self.safe_path(root, Path(folder)/name)
                            item = (path.stat().st_mtime_ns, str(path), kind, str(root))
                            heapq.heappush(newest, item)
                            if len(newest)>MAX_FILES:
                                heapq.heappop(newest)
                        except (OSError, ValueError):
                            skipped += 1
                    if entries>MAX_ENTRIES or time.monotonic()>deadline or cancelled():
                        break
        with self.store.db(True) as c:
            if self.owned(c,'history_jobs',jid,owner)['status']!='running':
                raise InterruptedError()
            c.execute('DELETE FROM history_candidates WHERE owner=?', (owner,))
        for count, (_, name, kind, root) in enumerate(sorted(newest, reverse=True)):
            if self.cancelled(jid):
                raise InterruptedError()
            if time.monotonic()>deadline:
                break
            try:
                path = self.safe_path(root,name)
                before = self.fingerprint(path)
                meta = metadata(path,kind,cancelled)
                if not meta['session_id'] or not meta['project_path'] or before!=self.fingerprint(path):
                    skipped += 1
                    continue
                meta.update(modified=path.stat().st_mtime, size=path.stat().st_size,
                            project_name=meta['project_path'].replace('\\','/').rstrip('/').split('/')[-1])
                cid = key(owner,kind,source_account(kind,root),meta['session_id'])
                with self.store.db(True) as c:
                    if self.owned(c,'history_jobs',jid,owner)['status']!='running':
                        raise InterruptedError()
                    c.execute('INSERT OR IGNORE INTO history_candidates VALUES(?,?,?,?,?,?,?,?)', (cid,owner,kind,root,name,before,dump(meta),jid))
                    c.execute('UPDATE history_jobs SET progress=? WHERE id=?', (count+1,jid))
            except (OSError, ValueError):
                skipped += 1
        return {'message': '프로젝트·대화 후보를 찾았습니다. 미리본 뒤 가져올 항목을 선택하세요.',
                'skipped_files': skipped, 'candidate_limit': MAX_FILES,
                'limited': entries>MAX_ENTRIES or len(newest)>=MAX_FILES or time.monotonic()>deadline}

    def save_chat(self, row, data, owner, jid):
        meta = json.loads(row['metadata'])
        source = key(row['provider'], source_account(row['provider'],row['root']), meta['session_id'])
        cid = key(owner, source)
        pkey = project_key(meta['project_path'])
        with self.store.db(True) as c:
            if self.owned(c,'history_jobs',jid,owner)['status']!='running':
                raise InterruptedError()
            project = c.execute('SELECT * FROM history_projects WHERE owner=? AND project_key=?', (owner,pkey)).fetchone()
            if not project:
                pid, rid = uuid4().hex, uuid4().hex
                c.execute('INSERT INTO rooms VALUES(?,?,?,?)', (rid,owner,meta['project_name'][:80] or '가져온 프로젝트',time.time()))
                c.execute("INSERT INTO members VALUES(?,'human',?,1,0)", (rid,owner))
                for position,(kind,name) in enumerate([('table','협업 테이블'),('board','화이트보드'),('computer','검색 컴퓨터'),('studio','작업실')]):
                    c.execute('INSERT INTO objects(id,room_id,kind,name,position) VALUES(?,?,?,?,?)', (uuid4().hex,rid,kind,name,position))
                c.execute('INSERT INTO history_projects VALUES(?,?,?,?,?)', (pid,owner,pkey,rid,meta['project_path']))
            else:
                pid,rid = project['id'],project['room_id']
            c.execute('''INSERT INTO history_chats VALUES(?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(owner,source_key) DO UPDATE SET project_id=excluded.project_id,title=excluded.title,body=excluded.body,imported=excluded.imported,source_path=excluded.source_path''',
                (cid,owner,pid,source,row['provider'],meta['session_id'],meta['title'],dump(data),time.time(),row['path']))
            self.store.audit(c,rid,owner,'history.imported',cid)
        return {'id':cid, 'room_id':rid, 'project_id':pid}

    def run(self, jid, owner, kind, payload):
        result = {}
        try:
            if kind=='scan':
                result = self.discover(jid,owner,payload)
            elif kind=='preview':
                row,data = self.read_candidate(payload,owner,jid)
                messages = data['messages']
                data['messages'] = messages[:1]+messages[-9:] if len(messages)>10 else messages
                result = {**data,'metadata':json.loads(row['metadata']), 'candidate_id':payload,
                          'preview_omitted':len(messages)-len(data['messages']), 'message':'읽기 전용 미리보기입니다.'}
            else:
                result = {'imported':[], 'failures':[]}
                for cid in payload:
                    if self.cancelled(jid):
                        raise InterruptedError()
                    try:
                        row,data = self.read_candidate(cid,owner,jid)
                        if not data['messages']:
                            raise ValueError('empty')
                        saved = self.save_chat(row,data,owner,jid)
                        result['imported'].append({**saved, 'candidate_id':cid})
                    except (OSError,ValueError,HTTPException):
                        result['failures'].append({'id':cid,'message':'기록이 변경되었거나 읽을 수 없습니다. 다시 탐색하세요.'})
                    with self.store.db(True) as c:
                        c.execute('UPDATE history_jobs SET progress=?,result=? WHERE id=?', (len(result['imported'])+len(result['failures']),dump(result),jid))
                result['message'] = f"대화 {len(result['imported'])}개 가져옴 · {len(result['failures'])}개 확인 필요"
            with self.store.db(True) as c:
                c.execute("UPDATE history_jobs SET status='completed',result=? WHERE id=? AND status='running'", (dump(result),jid))
        except InterruptedError:
            pass
        except Exception:
            with self.store.db(True) as c:
                c.execute("UPDATE history_jobs SET status='failed',result=? WHERE id=? AND status='running'",
                          (dump({'message':'기록을 읽지 못했습니다. 원본이 변경되었으면 다시 탐색하세요.'}),jid))
