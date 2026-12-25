"""Private JSON-lines adapter. Dorka login precedes authenticated domain requests.

Only the temporary Google OAuth callback uses a loopback listener. No session or
provider credentials cross stdout; all workroom operations use domain authorization.
"""
import argparse
import asyncio
import hashlib
import json
import re
import secrets
import sqlite3
import sys
import time
import traceback
from pathlib import Path
from urllib.parse import urlsplit

from app import AlreadyRunning, create_app, uid
from google_login import GoogleLogin, LoginError

MAX_LINE = 4 * 1024 * 1024
ROUTES = re.compile(r'^/api/(?:state|protocol|history/(?:scan|import|onboarding/complete|jobs/[a-f0-9]+(?:/cancel)?|candidates/(?:[a-f0-9]+/preview|visibility)|projects(?:/[a-f0-9]+)?|chats/[a-f0-9]+)|local-api(?:/[a-f0-9]+(?:/(?:models|test))?)?|orca/sessions|claude/(?:login|refresh|reauth)|connections(?:/[a-f0-9]+(?:/(?:refresh|login|targets|models|device|device-cancel))?)?|feedback/[a-f0-9]+/disputes|assessments/[a-f0-9]+/(?:confirm|dismiss)|metrics/[a-f0-9]+/evaluate|collaborations/[a-f0-9]+(?:/stop)?|approvals/[a-f0-9]+|agents(?:/[a-f0-9]+(?:/(?:binding|skills|chat-control|character))?)?|rooms(?:/[a-f0-9]+(?:/(?:connections/[a-f0-9]+/deploy|(?:claude|orca)/deploy|placements|files(?:/[a-f0-9]+)?|draft|receipts|messages(?:/search)?|tasks(?:/search)?|collaborations(?:/[a-f0-9]+/correction)?|metrics|assessments|objects(?:/[a-f0-9]+)?|members(?:/(?:human|agent)/[a-f0-9]+)?|agents/[a-f0-9]+/(?:drain|ready)))?)?|tasks/[a-f0-9]+(?:/(?:stop|events|feedback|recover|changes(?:/diff)?))?)$')


class DesktopHost:
    def __init__(self, data_dir, orca=None, worker=True, google=None, app=None):
        # A web gateway shares one domain worker but owns an identity per browser session.
        self.app = app if app is not None else create_app(
            data_dir, invite=secrets.token_urlsafe(32), orca=orca, worker=worker)
        self.cookie = None
        self.token_hash = None
        self.google = google if google is not None else GoogleLogin(data_dir)
        with self.app.state.store.db(True) as c:
            c.execute('''CREATE TABLE IF NOT EXISTS external_identities(
                provider TEXT NOT NULL, subject TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
                email TEXT NOT NULL, PRIMARY KEY(provider,subject))''')

    def accept_google_identity(self, identity):
        """Internal only: called with the one-shot result of Google token validation."""
        self.close_identity()
        store = self.app.state.store
        token = secrets.token_urlsafe(32)
        self.token_hash = hashlib.sha256(token.encode()).hexdigest()
        with store.db(True) as c:
            user = c.execute("SELECT user_id FROM external_identities WHERE provider='google' AND subject=?",
                             (identity['subject'],)).fetchone()
            user_id = user['user_id'] if user else uid()
            if not user:
                # No password login, email-based merging, or legacy-owner adoption.
                salt = secrets.token_hex(16)
                password = hashlib.scrypt(secrets.token_bytes(32), salt=salt.encode(), n=16384, r=8, p=1).hex()
                c.execute('INSERT INTO users VALUES(?,?,?,?,?)',
                          (user_id, 'google_' + user_id, identity['name'], salt, password))
                c.execute('INSERT INTO external_identities VALUES(?,?,?,?)',
                          ('google', identity['subject'], user_id, identity['email']))
            else:
                c.execute('UPDATE users SET name=? WHERE id=?', (identity['name'], user_id))
                c.execute("UPDATE external_identities SET email=? WHERE provider='google' AND subject=?",
                          (identity['email'], identity['subject']))
            c.execute('DELETE FROM sessions WHERE expires<?', (time.time(),))
            c.execute('INSERT INTO sessions VALUES(?,?,?)', (self.token_hash, user_id, time.time()+86400*7))
        self.cookie = 'cowork_session=' + token

    def close_identity(self):
        if self.token_hash:
            store = self.app.state.store
            with store.db(True) as c:
                row = c.execute('SELECT user_id FROM sessions WHERE token=?', (self.token_hash,)).fetchone()
                c.execute('DELETE FROM sessions WHERE token=?', (self.token_hash,))
            if row:
                store.device.cancel_owner(row['user_id'])
        self.cookie = None
        self.token_hash = None

    def auth_request(self, method, path, body):
        try:
            if method == 'GET' and path == '/api/auth/status':
                identity = self.google.take_identity()
                if identity:
                    self.accept_google_identity(identity)
                user = None
                if self.token_hash:
                    with self.app.state.store.db() as c:
                        row = c.execute('''SELECT u.id,u.username,u.name,e.email FROM sessions s
                            JOIN users u ON u.id=s.user_id
                            LEFT JOIN external_identities e ON e.user_id=u.id AND e.provider='google'
                            WHERE s.token=? AND s.expires>?''', (self.token_hash, time.time())).fetchone()
                        user = dict(row) if row else None
                    if not user:
                        self.close_identity()
                return {'status': 200, 'body': {'authenticated': bool(user), 'me': user,
                                               'google': self.google.status()}}
            if method == 'POST' and path == '/api/auth/logout':
                self.google.cancel()
                self.close_identity()
                return {'status': 200, 'body': {'ok': True}}
            if method == 'POST' and path == '/api/auth/google/cancel':
                self.google.cancel()
                return {'status': 200, 'body': {'ok': True}}
            if method == 'POST' and path == '/api/auth/google/configure':
                if self.cookie:
                    return {'status': 409, 'body': {'detail': '설정을 변경하려면 먼저 로그아웃하세요.'}}
                if not isinstance(body, dict) or set(body) != {'path'} or not isinstance(body['path'], str):
                    return {'status': 400, 'body': {'detail': 'OAuth JSON 파일 경로가 필요합니다.'}}
                self.google.configure(body['path'])
                return {'status': 200, 'body': self.google.status()}
            if method == 'POST' and path == '/api/auth/google/start':
                if self.cookie:
                    return {'status': 409, 'body': {'detail': '이미 로그인되어 있습니다.'}}
                return {'status': 200, 'body': self.google.start()}
        except LoginError as exc:
            return {'status': 400, 'body': {'detail': str(exc)}}
        return {'status': 400, 'body': {'detail': 'Unsupported authentication request'}}

    async def request(self, method, path, body=None):
        split = urlsplit(path)
        if not split.scheme and not split.netloc and split.path.startswith('/api/auth/'):
            return self.auth_request(method, split.path, body)
        if split.scheme or split.netloc or not ROUTES.fullmatch(split.path) or method not in ('GET', 'POST', 'PUT', 'DELETE'):
            return {'status': 400, 'body': {'detail': 'Unsupported desktop request'}}
        payload = json.dumps(body, ensure_ascii=False).encode('utf-8') if body is not None else b''
        headers = [(b'host', b'desktop.local'), (b'cookie', (self.cookie or '').encode()),
                   (b'x-cowork-request', b'1'), (b'content-type', b'application/json'),
                   (b'content-length', str(len(payload)).encode())]
        scope = {'type': 'http', 'asgi': {'version': '3.0'}, 'http_version': '1.1',
                 'method': method, 'scheme': 'http', 'path': split.path,
                 'raw_path': split.path.encode(), 'query_string': split.query.encode(),
                 'root_path': '', 'headers': headers, 'client': ('127.0.0.1', 0),
                 'server': ('desktop.local', 0)}
        received = False
        events = []
        finished = asyncio.Event()

        async def receive():
            nonlocal received
            if not received:
                received = True
                return {'type': 'http.request', 'body': payload, 'more_body': False}
            await finished.wait()
            return {'type': 'http.disconnect'}

        async def send(event):
            events.append(event)
            if event['type'] == 'http.response.body' and not event.get('more_body', False):
                finished.set()

        await self.app(scope, receive, send)
        status = next(e['status'] for e in events if e['type'] == 'http.response.start')
        raw = b''.join(e.get('body', b'') for e in events if e['type'] == 'http.response.body')
        try:
            value = json.loads(raw)
        except ValueError:
            value = {'detail': raw.decode('utf-8', errors='replace')}
        return {'status': status, 'body': value}

    async def prepare(self):
        """Called once before the first request."""

    async def serve(self):
        async with self.app.router.lifespan_context(self.app):
            try:
                await self.prepare()
                while True:
                    line = await asyncio.to_thread(sys.stdin.buffer.readline, MAX_LINE + 1)
                    if not line:
                        break
                    if len(line) > MAX_LINE:
                        raise ValueError('Desktop frame too large')
                    packet = json.loads(line)
                    if packet.get('method') == 'close':
                        break
                    try:
                        result = await self.request(packet['method'], packet['path'], packet.get('body'))
                    except Exception:
                        result = {'status': 500, 'body': {'detail': 'Desktop host request failed'}}
                    sys.stdout.write(json.dumps({'id': packet.get('id'), **result}, ensure_ascii=False) + '\n')
                    sys.stdout.flush()
            finally:
                self.google.cancel()
                self.close_identity()


def explain(error):
    """What to tell the person when the host cannot start or go on. Details stay in stderr."""
    if isinstance(error, AlreadyRunning):
        return 'Dorka가 이미 실행 중입니다. 열려 있는 Dorka 창을 사용하거나, 그 창을 닫고 다시 시도해 주세요.'
    if isinstance(error, sqlite3.Error):
        return '저장된 작업실 데이터를 열지 못했습니다. 디스크 여유 공간을 확인하고 다시 시도해 주세요.'
    if isinstance(error, OSError):
        return '데이터 폴더를 읽거나 쓰지 못했습니다. 디스크 여유 공간과 폴더 권한을 확인해 주세요.'
    return ''


def serve(program):
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        asyncio.run(program())
    except Exception as exc:
        traceback.print_exc()
        sys.stdout.write(json.dumps({'fatal': explain(exc)}, ensure_ascii=False) + '\n')
        sys.stdout.flush()
        sys.exit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--data', type=Path, required=True)
    args = parser.parse_args()

    async def program():
        await DesktopHost(args.data).serve()
    serve(program)
