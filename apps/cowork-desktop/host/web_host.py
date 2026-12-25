"""Same-origin web adapter for the existing authenticated Dorka domain.

One worker/store, separate Google attempts and Dorka identities per browser session.
No identity injection endpoint and no provider credentials in browser storage.
"""
import gzip
from hashlib import sha256
import re
import argparse
import asyncio
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path
import secrets
import time
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from app import create_app
from desktop_host import DesktopHost, MAX_LINE
from google_login import GoogleLogin

COOKIE = 'dorka_web_session'
SESSION_TTL = 8 * 3600


STATIC_TYPES={'dorka.js':'text/javascript','dorka-3d.js':'text/javascript','dorka-web-design.css':'text/css'}
ASSET_TYPES={'png':'image/png','woff2':'font/woff2','glb':'model/gltf-binary'}
ASSET_REF=re.compile(rb'/assets/([0-9a-f]{64}\.(?:png|woff2|glb))')

def static_files(root):
    # Only public resources in the production bundles. No directory mount.
    entries, media = {}, {}
    for name,mime in STATIC_TYPES.items():
        source=root/name
        if not source.is_file():
            continue
        raw=source.read_bytes()
        entries[name]=(mime,raw,gzip.compress(raw,compresslevel=5,mtime=0))
        for match in ASSET_REF.findall(raw):
            resource=match.decode('ascii')
            path=root/'assets'/resource
            if path.resolve().parent!=root.resolve()/'assets' or path.is_symlink():
                raise ValueError('Invalid web resource path')
            contents=path.read_bytes()
            digest,ext=resource.split('.')
            if sha256(contents).hexdigest()!=digest:
                raise ValueError('Web resource does not match its name')
            media[resource]=(ASSET_TYPES[ext],contents)
    return entries,media

def accepts_gzip(value):
    for token in value.lower().split(','):
        name,_,quality=token.strip().partition(';')
        if name.strip()=='gzip':
            try:
                return not quality or 0<float(quality.strip().removeprefix('q='))<=1
            except ValueError:
                return False
    return False

@dataclass
class BrowserSession:
    host: DesktopHost
    expires: float
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def close(self):
        self.host.google.cancel()
        self.host.close_identity()


def create_web_app(data_dir, static_dir, origin='http://127.0.0.1:14630', *,
                   worker=True, google_factory=GoogleLogin):
    parsed = urlsplit(origin)
    if parsed.scheme not in ('http', 'https') or not parsed.netloc or parsed.path or parsed.query or parsed.fragment:
        raise ValueError('A single exact origin is required')
    data_dir, static_dir = Path(data_dir), Path(static_dir)
    entries, media = static_files(static_dir)
    domain = create_app(data_dir, invite=secrets.token_urlsafe(32), worker=worker)
    sessions = {}

    @asynccontextmanager
    async def lifespan(app):
        async with domain.router.lifespan_context(domain):
            try:
                yield
            finally:
                for session in sessions.values():
                    session.close()
                sessions.clear()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.domain = domain

    def error(status, message):
        return JSONResponse({'detail': message}, status_code=status)

    @app.middleware('http')
    async def boundary(request, call_next):
        # Check authority before issuing a cookie or touching authentication state.
        local_health=(request.url.path=='/healthz' and request.method=='GET'
                      and request.url.hostname in ('127.0.0.1','localhost','::1'))
        if not local_health and request.headers.get('host', '').lower() != parsed.netloc.lower():
            return error(403, 'Host denied')
        if request.headers.get('origin') not in (None, origin):
            return error(403, 'Origin denied')
        if request.headers.get('sec-fetch-site') == 'cross-site':
            # External links can open the static shell. Only its own subsequent
            # same-origin requests may establish a session or access the API.
            if not (request.method == 'GET' and request.url.path == '/'
                    and request.headers.get('sec-fetch-mode') == 'navigate'
                    and request.headers.get('sec-fetch-dest') == 'document'):
                return error(403, 'Cross-site request denied')
        if request.url.path.startswith('/api/'):
            if request.headers.get('x-dorka-request') != '1':
                return error(403, 'Dorka request header required')
            try:
                length = int(request.headers.get('content-length', '0'))
            except ValueError:
                return error(400, 'Invalid request length')
            if not 0 <= length <= MAX_LINE:
                return error(413, 'Request too large')
        response = await call_next(request)
        if not request.url.path.startswith('/assets/') or response.status_code!=200:
            response.headers['Cache-Control'] = 'no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['Content-Security-Policy'] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; "
            "base-uri 'none'; form-action 'self'")
        return response

    @app.api_route('/api/{path:path}', methods=['GET', 'POST', 'PUT', 'DELETE'])
    async def api(path: str, request: Request):
        now = time.monotonic()
        for token, session in list(sessions.items()):
            if session.expires < now and not session.lock.locked():
                session.close()
                del sessions[token]
        token = request.cookies.get(COOKIE)
        session = sessions.get(token)
        fresh = False
        if not session:
            if request.method != 'GET' or path != 'auth/status':
                return error(401, '브라우저 세션이 만료됐습니다. 다시 로그인하세요.')
            if len(sessions) >= 16:
                return error(429, '열린 브라우저 세션이 너무 많습니다. 잠시 후 다시 시도하세요.')
            token = secrets.token_urlsafe(32)
            session = BrowserSession(DesktopHost(data_dir, app=domain,
                google=google_factory(data_dir)), now + SESSION_TTL)
            sessions[token] = session
            fresh = True
        session.expires = now + SESSION_TTL
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > MAX_LINE:
                return error(413, 'Request too large')
        body = None
        if raw:
            import json
            try:
                body = json.loads(raw)
            except (ValueError, UnicodeError):
                return error(400, 'Invalid JSON')
        query = ('?' + request.url.query) if request.url.query else ''
        async with session.lock:
            try:
                expected_owner = request.headers.get('x-dorka-owner')
                if expected_owner or (request.method != 'GET' and not path.startswith('auth/')):
                    identity = session.host.auth_request('GET', '/api/auth/status', None)['body']
                    actual_owner = (identity.get('me') or {}).get('id')
                    if not actual_owner:
                        return error(401, '로그인이 필요합니다. 입력 내용을 보존했습니다.')
                    if actual_owner != expected_owner:
                        return JSONResponse({'detail': '로그인 계정이 바뀌었습니다. 이전 계정의 요청을 보내지 않았습니다.',
                                             'code': 'account_changed'}, status_code=409)
                result = await session.host.request(request.method, '/api/' + path + query, body)
            except Exception:
                # Do not propagate provider errors, request bodies, tokens or source paths.
                return error(500, '요청을 처리하지 못했습니다. 입력 내용을 보존하고 다시 시도하세요.')
        response = JSONResponse(result['body'], status_code=result['status'])
        if fresh:
            response.set_cookie(COOKIE, token, max_age=SESSION_TTL, httponly=True,
                                secure=parsed.scheme == 'https', samesite='strict')
        return response

    @app.get('/healthz')
    async def health():
        return {'app':'dorka-mvp','status':'ready','ui':'live'}

    @app.get('/')
    async def index():
        return FileResponse(static_dir / 'index.html')

    @app.get('/assets/{name}')
    async def resource(name: str):
        if name not in media:
            return error(404, 'Not found')
        mime,data=media[name]
        return Response(data,media_type=mime,headers={'Cache-Control':'private, max-age=31536000, immutable'})

    @app.get('/{asset}')
    async def asset(asset: str, request: Request):
        if asset not in entries:
            return error(404, 'Not found')
        mime,raw,compressed=entries[asset]
        headers={'Vary':'Accept-Encoding'}
        if accepts_gzip(request.headers.get('Accept-Encoding','')):
            headers['Content-Encoding']='gzip'
            return Response(compressed, media_type=mime, headers=headers)
        return Response(raw, media_type=mime, headers=headers)

    return app


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--data', type=Path, required=True)
    parser.add_argument('--static', type=Path, required=True)
    parser.add_argument('--port', type=int, default=14630)
    parser.add_argument('--origin', default='http://127.0.0.1:14630')
    args = parser.parse_args()
    import uvicorn
    uvicorn.run(create_web_app(args.data, args.static, args.origin), host='127.0.0.1',
                port=args.port, access_log=False)
