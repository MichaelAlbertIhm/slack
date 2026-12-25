"""The tour shows a lively example and has no way to anything real."""
import asyncio
import json
import subprocess
import sys
from pathlib import Path

from tour_host import DAY, REFUSED, TourHost

HOST = Path(__file__).parents[1]


def toured(tmp_path, visit):
    async def run():
        host = TourHost(tmp_path)
        async with host.app.router.lifespan_context(host.app):
            await host.prepare()
            state = (await host.request('GET', '/api/state'))['body']
            return await visit(host, state)
    return asyncio.run(run())


def test_every_character_is_there_and_the_day_goes_on(tmp_path):
    async def visit(host, state):
        room = '/api/rooms/' + state['rooms'][0]['id']
        catalog = json.loads((HOST.parent / 'assets/characters.json').read_text(encoding='utf-8'))['characters']
        assert {a['character_id'] for a in state['agents']} == {c['id'] for c in catalog}
        assert len(state['agents']) == len(catalog)
        seen = set()
        for second in range(0, sum(step[2] for step in DAY[1]), 10):
            host.clock = lambda: 1000 + second
            tasks = (await host.request('GET', room))['body']['tasks']
            assert len(tasks) == len(catalog) - len(catalog) // 3
            seen |= {(t['state'], t['result'].get('activity')) for t in tasks}
        assert {s for s, _ in seen} == {'queued', 'running', 'completed', 'failed'}
        assert {a for _, a in seen} >= {'working', 'searching', 'speaking', 'delivering'}
    toured(tmp_path, visit)


def test_accounts_files_and_execution_are_refused(tmp_path):
    async def visit(host, state):
        room = '/api/rooms/' + state['rooms'][0]['id']
        sora = next(a for a in state['agents'] if a['character_id'] == 'sora')
        agent = '/api/agents/' + sora['id']
        for method, path in (
                ('GET', '/api/connections'), ('POST', '/api/connections'), ('GET', '/api/orca/sessions'),
                ('POST', '/api/history/scan'), ('POST', '/api/claude/login'), ('POST', '/api/local-api'),
                ('GET', '/api/local-api'), ('POST', '/api/agents'), ('POST', '/api/rooms'), ('PUT', agent + '/binding'),
                ('POST', room + '/tasks'), ('POST', room + '/collaborations'), ('POST', room + '/files'),
                ('POST', '/api/auth/google/start'), ('POST', '/api/auth/google/configure')):
            reply = await host.request(method, path, {})
            assert reply == {'status': 403, 'body': {'detail': REFUSED}}, path
        reply = await host.request('POST', agent + '/character', {
            'character_id': 'pip', 'expected_character_id': 'sora', 'revision': sora['revision']})
        assert reply['status'] == 200, reply
    toured(tmp_path, visit)


def test_it_runs_as_a_program_without_a_data_directory():
    lines = [{'id': 1, 'method': 'GET', 'path': '/api/auth/status'}, {'method': 'close'}]
    done = subprocess.run([sys.executable, str(HOST / 'tour_host.py')], capture_output=True, timeout=60,
                          input='\n'.join(map(json.dumps, lines)).encode())
    assert done.returncode == 0, done.stderr
    reply = json.loads(done.stdout)
    assert reply['body']['authenticated'] is True and reply['body']['me']['name'] == '둘러보기'


def test_a_second_host_says_why_it_cannot_start(tmp_path):
    command = [sys.executable, str(HOST / 'desktop_host.py'), '--data', str(tmp_path)]
    first = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    try:
        first.stdin.write(b'{"id":1,"method":"GET","path":"/api/auth/status"}\n')
        first.stdin.flush()
        assert json.loads(first.stdout.readline())['status'] == 200
        second = subprocess.run(command, input=b'', capture_output=True, timeout=60)
        assert second.returncode == 1
        assert '이미 실행 중' in json.loads(second.stdout)['fatal']
    finally:
        first.communicate(b'{"method":"close"}\n', timeout=30)
