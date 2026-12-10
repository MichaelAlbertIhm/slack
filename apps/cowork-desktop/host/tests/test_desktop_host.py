import asyncio
import json
import subprocess
import sys
from pathlib import Path

from test_backend import backend
from desktop_host import DesktopHost


def test_native_uses_authenticated_domain_routes_and_persists(tmp_path):
    async def run():
        host = DesktopHost(tmp_path, worker=False)
        async with host.app.router.lifespan_context(host.app):
            host.open_identity()
            async def call(method, path, body=None):
                result = await host.request(method, path, body)
                assert result['status'] == 200, result
                return result['body']
            before = await call('GET', '/api/state')
            assert before['me']['username'] == 'desktop_owner'
            assert before['can_connect_orca'] is True
            aid = (await call('POST', '/api/agents', {'name': '소라', 'role': '검토자'}))['id']
            rid = (await call('POST', '/api/rooms', {'name': '원본 작업실', 'agents': [aid]}))['id']
            room = await call('GET', f'/api/rooms/{rid}')
            payload = {'agent_id': aid, 'object_id': room['objects'][0]['id'], 'title': '네이티브 테스트',
                       'text': 'TODO 확인 필요', 'client_id': 'native-test-task'}
            tid = (await call('POST', f'/api/rooms/{rid}/tasks', payload))['id']
            assert (await call('POST', f'/api/rooms/{rid}/tasks', payload))['id'] == tid
            host.app.state.store.tick()
            result = (await call('GET', f'/api/rooms/{rid}'))['tasks'][0]
            assert result['state'] == 'completed' and result['result']['findings'] == 2
            assert (await host.request('GET', '/static/app.js'))['status'] == 400
            assert (await host.request('GET', 'http://untrusted/api/state'))['status'] == 400
            assert (await host.request('POST', '/api/register', {}))['status'] == 400
            host.close_identity()
            assert (await host.request('GET', '/api/state'))['status'] == 401
        again = DesktopHost(tmp_path, worker=False)
        async with again.app.router.lifespan_context(again.app):
            again.open_identity()
            state = (await again.request('GET', '/api/state'))['body']
            assert state['me']['id'] == before['me']['id']
            assert state['rooms'][0]['id'] == rid
            again.close_identity()
    asyncio.run(run())


def test_real_stdio_host_protocol(tmp_path):
    host = Path(__file__).parents[1] / 'desktop_host.py'
    lines = [json.dumps({'id': 7, 'method': 'GET', 'path': '/api/state'}),
             json.dumps({'method': 'close'})]
    result = subprocess.run([sys.executable, str(host), '--data', str(tmp_path)],
                            input='\n'.join(lines)+'\n', text=True, encoding='utf-8',
                            capture_output=True, timeout=15)
    assert result.returncode == 0, result.stderr
    frames = result.stdout.splitlines()
    assert len(frames) == 1
    packet = json.loads(frames[0])
    assert packet['id'] == 7 and packet['status'] == 200
    assert 'password' not in packet['body']['me']
