"""Private JSON-lines adapter for the native desktop; no TCP listener.

The parent process owns this local identity. All domain requests still pass through
the same authenticated ASGI routes as the web client. No credentials cross stdout.
"""
import argparse
import asyncio
import hashlib
import json
import re
import secrets
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

from app import create_app, uid

MAX_LINE = 4 * 1024 * 1024
ROUTES = re.compile(r'^/api/(?:state|orca/sessions|agents(?:/[a-f0-9]+(?:/binding)?)?|rooms(?:/[a-f0-9]+(?:/(?:messages|tasks|objects(?:/[a-f0-9]+)?|members(?:/(?:human|agent)/[a-f0-9]+)?|agents/[a-f0-9]+/(?:drain|ready)))?)?|tasks/[a-f0-9]+/stop)$')


class DesktopHost:
    def __init__(self, data_dir, orca=None, worker=True):
        self.app = create_app(data_dir, invite=secrets.token_urlsafe(32), orca=orca,
                              orca_owner='desktop_owner', worker=worker)
        self.cookie = None
        self.token_hash = None

    def open_identity(self):
        store = self.app.state.store
        token = secrets.token_urlsafe(32)
        self.token_hash = hashlib.sha256(token.encode()).hexdigest()
        with store.db(True) as c:
            user = c.execute("SELECT id FROM users WHERE username='desktop_owner'").fetchone()
            user_id = user['id'] if user else uid()
            if not user:
                # A random, discarded password prevents this local principal being
                # usable as a password login if the database is later served over HTTP.
                salt = secrets.token_hex(16)
                password = hashlib.scrypt(secrets.token_bytes(32), salt=salt.encode(), n=16384, r=8, p=1).hex()
                c.execute('INSERT INTO users VALUES(?,?,?,?,?)',
                          (user_id, 'desktop_owner', '나', salt, password))
            c.execute('DELETE FROM sessions WHERE expires<?', (time.time(),))
            c.execute('INSERT INTO sessions VALUES(?,?,?)', (self.token_hash, user_id, time.time()+86400*7))
        self.cookie = 'cowork_session=' + token

    def close_identity(self):
        if self.token_hash:
            with self.app.state.store.db(True) as c:
                c.execute('DELETE FROM sessions WHERE token=?', (self.token_hash,))

    async def request(self, method, path, body=None):
        split = urlsplit(path)
        if split.scheme or split.netloc or not ROUTES.fullmatch(split.path) or method not in ('GET', 'POST', 'PUT', 'DELETE'):
            return {'status': 400, 'body': {'detail': 'Unsupported desktop request'}}
        payload = json.dumps(body, ensure_ascii=False).encode('utf-8') if body is not None else b''
        headers = [(b'host', b'desktop.local'), (b'cookie', self.cookie.encode()),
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

    async def serve(self):
        async with self.app.router.lifespan_context(self.app):
            self.open_identity()
            try:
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
                self.close_identity()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--data', type=Path, required=True)
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding='utf-8')
    asyncio.run(DesktopHost(args.data).serve())
