"""Native connection-flow fixture. No real provider process, login or network calls."""
import asyncio
import argparse
import json
from pathlib import Path
import queue
import sys

from collaboration_fixture_host import DesktopHost, Identity


class FixtureRPC:
    def __init__(self, home, cwd):
        self.closed = False
        self.cwd = cwd
        self.reads = 0
        self.stream = queue.Queue()

    def request(self, method, params):
        if method == 'account/read':
            self.reads += 1
            return {'account': None if self.reads == 1 else {
                'type': 'chatgpt', 'email': 'fixture@example.test', 'planType': 'fixture'}}
        if method == 'thread/list':
            second = params.get('cursor') == 'page/2?fixture=yes'
            return {'data': [{'id': 'fixture-two' if second else 'fixture-one',
                'name': '이어서 할 작업 · 합성 대화' if second else '첫 프로젝트 · 합성 대화',
                'cwd': self.cwd}], 'nextCursor': None if second else 'page/2?fixture=yes'}
        if method == 'thread/start':
            return {'thread': {'id': 'fixture-new'}}
        if method in ('thread/read', 'thread/resume'):
            return {'thread': {'id': params['threadId'], 'status': {'type': 'idle'}}}
        if method == 'turn/start':
            self.stream.put({'method': 'item/completed', 'params': {'turnId': 'fixture-turn',
                'item': {'type': 'agentMessage', 'id': 'fixture-answer',
                    'text': '연결부터 첫 요청까지 확인했습니다. 이 답변은 외부 호출 없는 합성 응답입니다.'}}})
            self.stream.put({'method': 'turn/completed', 'params': {
                'turn': {'id': 'fixture-turn', 'status': 'completed'}}})
            return {'turn': {'id': 'fixture-turn'}}
        raise AssertionError(f'Unexpected provider operation: {method}')

    def subscribe(self, thread):
        return self.stream

    def unsubscribe(self, thread):
        pass

    def close(self):
        self.closed = True


async def main(live=False):
    parser = argparse.ArgumentParser()
    parser.add_argument('--data', type=Path, required=True)
    args = parser.parse_args()
    if not args.data.name.startswith('workroom-fixture-'):
        raise ValueError('Requires isolated fixture directory')
    if live and not args.data.name.startswith('workroom-fixture-live-'):
        raise ValueError('Live probe requires explicitly named isolated data')
    host = DesktopHost(args.data, worker=True, google=Identity())
    if not live:
        host.app.state.store.connections.factory = FixtureRPC
    async with host.app.router.lifespan_context(host.app):
        await host.request('GET', '/api/auth/status')
        state = (await host.request('GET', '/api/state'))['body']
        if not state['rooms']:
            await host.request('POST', '/api/agents', {'name': '새 작업자', 'role': '구현 담당'})
            await host.request('POST', '/api/rooms', {'name': 'Codex 실제 응답 검증' if live else '연결 검증 · 합성 응답', 'agents': []})
        for line in sys.stdin:
            request = json.loads(line)
            reply = await host.request(request['method'], request['path'], request.get('body'))
            print(json.dumps({'id': request['id'], **reply}, ensure_ascii=False), flush=True)
        host.close_identity()


if __name__ == '__main__':
    asyncio.run(main())
