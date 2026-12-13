import asyncio
import json
import subprocess
import sys
from pathlib import Path

from test_backend import backend
from desktop_host import DesktopHost


class VerifiedGoogle:
    """Test-only provider boundary; production has no identity injection route."""
    def __init__(self, subject='google-alice'):
        self.subject = subject
        self.identity = None

    def status(self):
        return {'configured': True, 'phase': 'idle', 'message': ''}

    def start(self):
        self.identity = {'subject': self.subject, 'name': 'Google user', 'email': 'same@example.test'}
        return self.status()

    def take_identity(self):
        identity, self.identity = self.identity, None
        return identity

    def cancel(self):
        self.identity = None


async def sign_in(host):
    assert (await host.request('POST', '/api/auth/google/start'))['status'] == 200
    assert (await host.request('GET', '/api/auth/status'))['body']['authenticated'] is True


def test_native_uses_authenticated_domain_routes_and_persists(tmp_path):
    async def run():
        host = DesktopHost(tmp_path, worker=False, google=VerifiedGoogle())
        async with host.app.router.lifespan_context(host.app):
            assert (await host.request('GET', '/api/state'))['status'] == 401
            await sign_in(host)
            async def call(method, path, body=None):
                result = await host.request(method, path, body)
                assert result['status'] == 200, result
                return result['body']
            before = await call('GET', '/api/state')
            assert before['me']['username'].startswith('google_')
            assert before['can_connect_orca'] is False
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
        again = DesktopHost(tmp_path, worker=False, google=VerifiedGoogle())
        async with again.app.router.lifespan_context(again.app):
            assert (await again.request('GET', '/api/auth/status'))['body']['authenticated'] is False
            await sign_in(again)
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
    assert packet['id'] == 7 and packet['status'] == 401


def test_google_accounts_never_merge_by_email_or_adopt_legacy_owner(tmp_path):
    async def run():
        google = VerifiedGoogle()
        host = DesktopHost(tmp_path, worker=False, google=google)
        with host.app.state.store.db(True) as c:
            c.execute('INSERT INTO users VALUES(?,?,?,?,?)', ('legacy', 'desktop_owner', 'Old user', 'salt', 'unusable'))
        await sign_in(host)
        alice = (await host.request('GET', '/api/auth/status'))['body']['me']['id']
        assert alice != 'legacy'
        aid = (await host.request('POST', '/api/agents', {'name': 'Private', 'role': 'Test', 'shared': False}))['body']['id']
        rid = (await host.request('POST', '/api/rooms', {'name': 'Private', 'agents': [aid]}))['body']['id']
        old_cookie = host.cookie
        await host.request('POST', '/api/auth/logout')
        assert host.cookie is None
        assert (await host.request('GET', '/api/state'))['status'] == 401
        google.subject = 'google-bob'
        await sign_in(host)
        state = (await host.request('GET', '/api/state'))['body']
        assert state['me']['id'] != alice
        assert state['rooms'] == [] and state['agents'] == []
        assert (await host.request('GET', f'/api/rooms/{rid}'))['status'] in (403, 404)
        assert (await host.request('PUT', f'/api/agents/{aid}/binding', {'provider': 'orca', 'orca_session_id': 'dummy', 'revision': 1}))['status'] in (403, 404)
        assert (await host.request('POST', '/api/auth/google/complete', {'subject': 'google-alice'}))['status'] == 400
        host.cookie = old_cookie
        assert (await host.request('GET', '/api/state'))['status'] == 401
        host.close_identity()
    asyncio.run(run())

def test_desktop_receipt_matches_the_committed_attachment(tmp_path):
    async def run():
        host = DesktopHost(tmp_path, worker=False, google=VerifiedGoogle())
        async with host.app.router.lifespan_context(host.app):
            await sign_in(host)
            async def call(method, path, body=None):
                result = await host.request(method, path, body)
                assert result['status'] == 200, result
                return result['body']
            owner = (await call('GET', '/api/state'))['me']['id']
            aid = (await call('POST', '/api/agents', {'name': '윤서', 'role': '검토'}))['id']
            rid = (await call('POST', '/api/rooms', {'name': '공유 작업실', 'agents': [aid]}))['id']
            room = '/api/rooms/' + rid
            pid, cid = 'a' * 32, 'b' * 32
            transcript = {'messages': [{'role': 'user', 'text': 'private sample'}]}
            with host.app.state.store.db(True) as db:
                db.execute('INSERT INTO history_projects VALUES(?,?,?,?,?)', (pid, owner, 'test', rid, 'sample'))
                db.execute('INSERT INTO history_chats VALUES(?,?,?,?,?,?,?,?,?,?)',
                           (cid, owner, pid, 'source', 'codex', '51', 'sample', json.dumps(transcript), 1, 'test'))
            assert (await call('GET', room))['draft']['consume_on_send'] is True
            version = (await call('GET', '/api/history/chats/' + cid))['history_version']
            ref = {'history_chat_id': cid, 'history_version': version, 'text': '검토 요청'}
            content = {**ref, 'mode': True, 'recipient': aid}
            saved = await call('PUT', room + '/draft', {'owner_id': owner, 'revision': 0, 'content': content})
            payload = {**ref, 'agent_id': aid, 'client_id': 'native-attachment', 'draft_revision': saved['revision']}
            sent = await call('POST', room + '/collaborations', payload)
            receipt = await call('GET', room + '/receipts?kind=collaborations&client_id=native-attachment')
            assert receipt['owner_id'] == owner and receipt['room_id'] == rid
            assert receipt['receipt']['task_id'] == sent['task_id']
            assert (await call('GET', room + '/receipts?kind=collaborations&client_id=native-other'))['receipt'] is None
            after = (await call('GET', room))['draft']
            assert after['revision'] == saved['revision'] + 1
            assert not after['content']['history_chat_id'] and not after['content']['text']
            assert (await host.request('POST', room + '/collaborations', {**payload, 'client_id': 'native-new'}))['status'] == 409
            assert len((await call('GET', room))['collaborations']) == 1
    asyncio.run(run())
