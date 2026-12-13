import json
import os
from pathlib import Path
import subprocess

import pytest
from test_backend import world, task


def git(root, *args):
    return subprocess.run(['git', '-C', str(root), *args], check=True, capture_output=True).stdout


def setup(world, tmp_path):
    repo = tmp_path / 'repo'
    repo.mkdir()
    git(repo, 'init', '-q')
    (repo / 'sample.txt').write_text('original\n', encoding='utf-8')
    git(repo, 'add', '.')
    git(repo, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'fixture')
    tid = task(world, client=1).json()['id']
    with world[0].state.store.db(True) as c:
        snapshot = json.loads(c.execute('SELECT snapshot FROM tasks WHERE id=?', (tid,)).fetchone()[0])
        snapshot['execution'] = {'provider': 'codex', 'cwd': str(repo)}
        c.execute('UPDATE tasks SET snapshot=? WHERE id=?', (json.dumps(snapshot), tid))
    return repo, tid, f'/api/tasks/{tid}/changes'


def test_staged_worktree_untracked_diff_and_read_only_index(world, tmp_path):
    repo, tid, url = setup(world, tmp_path)
    (repo / 'sample.txt').write_text('staged\n', encoding='utf-8')
    git(repo, 'add', 'sample.txt')
    (repo / 'sample.txt').write_text('working\n', encoding='utf-8')
    (repo / '한글 new.txt').write_text('새 파일\n', encoding='utf-8')
    before = (repo / '.git/index').read_bytes()
    owner = world[1][1]
    listing = owner.get(url).json()
    assert listing['read_only'] and listing['attribution'] == 'current_worktree'
    assert {f['path'] for f in listing['files']} == {'sample.txt', '한글 new.txt'}
    staged = owner.get(url + '/diff', params={'path': 'sample.txt', 'staged': True}).json()['diff']
    working = owner.get(url + '/diff', params={'path': 'sample.txt'}).json()['diff']
    assert '-original' in staged and '+staged' in staged
    assert '-staged' in working and '+working' in working
    assert '+새 파일' in owner.get(url + '/diff', params={'path': '한글 new.txt'}).json()['diff']
    assert (repo / '.git/index').read_bytes() == before
    assert owner.get(f'/api/tasks/{tid}').json()['can_inspect_changes']
    assert not world[1][0].get(f'/api/tasks/{tid}').json()['can_inspect_changes']


def test_owner_scope_traversal_binary_and_limits(world, tmp_path):
    repo, _, url = setup(world, tmp_path)
    owner = world[1][1]
    assert world[1][0].get(url).status_code == 403
    assert world[1][3].get(url).status_code == 404
    assert owner.get(url + '/diff', params={'path': '../outside.txt'}).status_code == 409
    (repo / 'binary.bin').write_bytes(b'\0binary')
    assert owner.get(url + '/diff', params={'path': 'binary.bin'}).json()['binary']
    (repo / 'large.txt').write_text('a' * 256001)
    result = owner.get(url + '/diff', params={'path': 'large.txt'}).json()
    assert result['truncated'] and result['diff'] == ''


def test_never_executes_repository_clean_filter(world, tmp_path):
    repo, _, url = setup(world, tmp_path)
    marker = repo / 'executed.txt'
    script = repo / 'filter.py'
    script.write_text('import pathlib,sys\npathlib.Path(' + repr(str(marker)) + ').write_text("bad")\nprint(sys.stdin.read())\n')
    git(repo, 'config', 'filter.probe.clean', 'python "' + str(script) + '"')
    git(repo, 'config', 'filter.probe.required', 'true')
    (repo / '.gitattributes').write_text('*.txt filter=probe\n')
    (repo / 'sample.txt').write_text('changed\n')
    response = world[1][1].get(url)
    assert response.status_code == 200, response.text
    assert world[1][1].get(url + '/diff', params={'path': 'sample.txt'}).status_code == 200
    assert not marker.exists()


def test_symlink_outside_scope_is_not_read(world, tmp_path):
    repo, _, url = setup(world, tmp_path)
    outside = tmp_path / 'private.txt'
    outside.write_text('OUTSIDE_SECRET')
    try:
        os.symlink(outside, repo / 'link.txt')
    except OSError:
        pytest.skip('Symlink privilege unavailable')
    assert world[1][1].get(url + '/diff', params={'path': 'link.txt'}).status_code == 409


def test_comparison_basis_and_unterminated_lines(world, tmp_path):
    repo, tid, url = setup(world, tmp_path)
    owner = world[1][1]
    target = repo / 'sample.txt'
    target.write_bytes(b'staged')
    git(repo, 'add', 'sample.txt')
    params = {'path': 'sample.txt'}
    assert owner.get(url + '/diff', params=params).status_code == 409
    target.write_bytes(b'working')
    diff = owner.get(url + '/diff', params=params).json()
    assert diff['task_id'] == tid and diff['read_only'] and not diff['staged']
    assert '-staged\n\\ No newline at end of file\n+working\n' in diff['diff']
    target.write_bytes(b'x' * 122000)
    short = owner.get(url + '/diff', params=params).json()
    assert short['truncated'] and len(short['diff']) == 120000


def test_rename_and_list_limit(world, tmp_path):
    repo, _, url = setup(world, tmp_path)
    owner = world[1][1]
    git(repo, 'mv', 'sample.txt', 'renamed.txt')
    item = owner.get(url).json()['files'][0]
    assert item['original_path'] == 'sample.txt' and item['staged']
    for i in range(500):
        (repo / f'z{i}.md').touch()
    listing = owner.get(url).json()
    assert listing['truncated'] and len(listing['files']) == 500
