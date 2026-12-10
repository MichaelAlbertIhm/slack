"""Isolated visual-test host, NEVER shipped in the desktop package.

Uses the real domain API with a test identity boundary. No Google/LLM calls.
Only accepts a directory named workroom-fixture-* to avoid touching user data.
"""
import argparse
import asyncio
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
HOST = Path(os.environ.get('DORKA_FIXTURE_HOST_DIR', ROOT / 'apps/cowork-desktop/host'))
sys.path.insert(0, str(HOST))
from desktop_host import DesktopHost


class FixtureIdentity:
    def __init__(self):
        self.identity = {'subject': 'workroom-visual-fixture', 'email': 'fixture@example.test',
                         'name': '화면 검증용 계정'}

    def status(self):
        return {'configured': True, 'phase': 'idle', 'message': 'Isolated visual fixture'}

    def take_identity(self):
        result, self.identity = self.identity, None
        return result

    def cancel(self):
        self.identity = None


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--data', type=Path, required=True)
    args = parser.parse_args()
    if not args.data.name.startswith('workroom-fixture-'):
        raise ValueError('Visual fixture requires a separate workroom-fixture-* directory')
    host = DesktopHost(args.data, worker=False, google=FixtureIdentity())
    async with host.app.router.lifespan_context(host.app):
        async def call(method, path, body=None):
            result = await host.request(method, path, body)
            assert result['status'] == 200, result
            return result['body']
        await call('GET', '/api/auth/status')
        state = await call('GET', '/api/state')
        if not state['rooms']:
            catalog = json.loads((HOST.parent / 'assets/characters.json').read_text(encoding='utf-8'))
            agents = []
            for i, c in enumerate(catalog['characters']):
                a = await call('POST', '/api/agents', {'name': f'{i+1:02d} {c["name"]}',
                    'role': ['개발', '리서치', '문서 검토'][i % 3], 'character_id': c['id'],
                    'spec': {'skills': ['구현', '검토'], 'persona': '시각 검증용 작업자'}})
                agents.append(a['id'])
            room = await call('POST', '/api/rooms', {'name': '2D 작업실 · 화면 검증', 'agents': agents})
            data = await call('GET', f'/api/rooms/{room["id"]}')
            for i, a in enumerate(agents):
                t = await call('POST', f'/api/rooms/{room["id"]}/tasks', {
                    'agent_id': a, 'object_id': data['objects'][0]['id'], 'title': '화면 검증',
                    'text': 'fixture', 'client_id': f'visual-fixture-{i}'})
                status = ['queued', 'running', 'completed', 'failed', 'stopped'][i % 5]
                activity = {1: 'searching', 6: 'speaking', 11: 'delivering'}.get(i, 'working')
                with host.app.state.store.db(True) as c:
                    c.execute('UPDATE tasks SET state=?,result=? WHERE id=?', (status, json.dumps({'activity': activity}), t['id']))
        for line in sys.stdin:
            request = json.loads(line)
            reply = await host.request(request['method'], request['path'], request.get('body'))
            print(json.dumps({'id': request['id'], **reply}, ensure_ascii=False), flush=True)
        host.close_identity()


if __name__ == '__main__':
    asyncio.run(main())
