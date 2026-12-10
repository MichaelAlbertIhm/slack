"""Isolated native history/recovery scenario. No provider or Google calls."""
import argparse
import asyncio
import json
import os
from pathlib import Path
import sys

from workroom_fixture_host import DesktopHost, FixtureIdentity


class ReceiptFixture:
    def send(self, *args):
        raise AssertionError('Recovery must never send a prompt')

    def wait(self, request):
        assert request == 'saved-fixture-receipt'
        return {'status': 'done', 'outcome': 'success', 'turn': 'own'}

    def reply(self, *args):
        return '저장된 접수증으로 복구한 합성 결과입니다. 새 요청은 전송하지 않았습니다.'


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--data', type=Path, required=True)
    args = parser.parse_args()
    if not args.data.name.startswith('workroom-fixture-'):
        raise ValueError('Requires an isolated fixture directory')
    os.environ['COWORK_ORCA_OWNER'] = 'fixture-orca'
    host = DesktopHost(args.data, worker=True, orca=ReceiptFixture(), google=FixtureIdentity())
    async with host.app.router.lifespan_context(host.app):
        async def call(method, path, body=None):
            result = await host.request(method, path, body)
            assert result['status'] == 200, result
            return result['body']
        await call('GET', '/api/auth/status')
        state = await call('GET', '/api/state')
        if not state['rooms']:
            agent = await call('POST', '/api/agents', {'name': '소라', 'role': '복구 검증 담당'})
            room = await call('POST', '/api/rooms', {'name': '작업 기록 · 복구 검증', 'agents': [agent['id']]})
            data = await call('GET', f'/api/rooms/{room["id"]}')
            tid = (await call('POST', f'/api/rooms/{room["id"]}/tasks', {
                'agent_id': agent['id'], 'object_id': data['objects'][0]['id'], 'title': '오래된 과업 · 복구 확인',
                'text': '합성 접수증 복구', 'client_id': 'fixture-old-task'}))['id']
            with host.app.state.store.db(True) as c:
                c.execute('UPDATE users SET username=? WHERE id=?', ('fixture-orca', state['me']['id']))
                original = dict(c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone())
                snapshot = json.loads(original['snapshot'])
                snapshot['binding'] = json.dumps({'provider': 'orca', 'orca_session_id': 'fixture-session'})
                c.execute("UPDATE tasks SET state='interrupted',started=1,created=1,updated=1,result=?,snapshot=? WHERE id=?",
                          (json.dumps({'engine': 'orca', 'phase': 'waiting', 'request_id': 'saved-fixture-receipt'}), json.dumps(snapshot), tid))
                for i in range(125):
                    row = original | {'id': f'{i:032x}', 'client_id': f'fixture-history-{i}', 'state': 'completed',
                        'title': f'프로젝트 검토 기록 {i+1:03d}', 'created': 1000 + i, 'updated': 1000 + i,
                        'result': json.dumps({'text': f'화면 검증용 보관 결과 {i+1} · 실제 제공자 실행 없음'})}
                    c.execute('INSERT INTO tasks(' + ','.join(row) + ') VALUES(' + ','.join('?' for _ in row) + ')', list(row.values()))
        for line in sys.stdin:
            packet = json.loads(line)
            result = await host.request(packet['method'], packet['path'], packet.get('body'))
            print(json.dumps({'id': packet['id'], **result}, ensure_ascii=False), flush=True)
        host.close_identity()


if __name__ == '__main__':
    asyncio.run(main())
