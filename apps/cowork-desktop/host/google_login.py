"""Desktop Google OIDC: system browser, PKCE and a short-lived loopback callback.

Provider tokens never leave this module or persist to disk. The caller consumes
one verified identity; a Dorka session is a separate, local credential.
"""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

import requests
from google.auth.transport.requests import Request
from google.oauth2 import id_token


class LoginError(Exception):
    pass


def load_client(path):
    try:
        file = Path(path).expanduser()
        if file.stat().st_size > 32768:
            raise ValueError()
        client = json.loads(file.read_text(encoding='utf-8-sig'))['installed']
        client_id = client['client_id']
        if not isinstance(client_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]+\.apps\.googleusercontent\.com', client_id):
            raise ValueError()
        secret = client.get('client_secret', '')
        if not isinstance(secret, str) or len(secret) > 512:
            raise ValueError()
        # Never trust endpoints supplied by a client configuration file.
        return {'client_id': client_id, 'client_secret': secret}
    except (OSError, ValueError, KeyError, TypeError):
        raise LoginError('Google Cloud에서 내려받은 데스크톱 앱 OAuth JSON 파일을 선택하세요.') from None


def exchange_identity(client, code, verifier, redirect, nonce):
    try:
        response = requests.post('https://oauth2.googleapis.com/token', data={
            'client_id': client['client_id'], 'client_secret': client['client_secret'],
            'code': code, 'code_verifier': verifier, 'redirect_uri': redirect,
            'grant_type': 'authorization_code'}, timeout=12)
        response.raise_for_status()
        token = response.json()['id_token']
        claims = id_token.verify_oauth2_token(token, Request(session=TimeoutSession()),
                                             audience=client['client_id'])
        # google-auth verifies signature, issuer, audience, issued-at and expiry.
        if (claims.get('iss') not in ('accounts.google.com', 'https://accounts.google.com')
                or claims.get('aud') != client['client_id']
                or claims.get('azp', client['client_id']) != client['client_id']
                or not hmac.compare_digest(str(claims.get('nonce', '')), nonce)
                or claims.get('email_verified') is not True
                or not isinstance(claims.get('sub'), str)
                or not 1 <= len(claims['sub']) <= 255):
            raise ValueError()
        return {'subject': claims['sub'], 'email': str(claims.get('email', ''))[:320],
                'name': str(claims.get('name') or claims.get('email') or 'Dorka user')[:80]}
    except Exception:
        # Google responses can contain codes or tokens; never propagate them.
        raise LoginError('Google 로그인 검증에 실패했습니다. 다시 로그인해 주세요.') from None


class TimeoutSession(requests.Session):
    def request(self, *args, **kwargs):
        kwargs['timeout'] = 12
        return super().request(*args, **kwargs)


class GoogleLogin:
    def __init__(self, data_dir, exchange=exchange_identity, opener=webbrowser.open):
        self.config_path = Path(data_dir) / 'google-oauth-path.local.json'
        self.exchange = exchange
        self.opener = opener
        self.lock = threading.RLock()
        self.attempt = None
        self.message = ''
        self.phase = 'idle'

    def client(self):
        path = os.environ.get('DORKA_GOOGLE_CLIENT_FILE', '')
        if not path and self.config_path.exists():
            try:
                path = json.loads(self.config_path.read_text(encoding='utf-8'))['path']
            except (OSError, ValueError, KeyError):
                raise LoginError('Google OAuth 설정 경로를 다시 지정하세요.') from None
        if not path:
            raise LoginError('Dorka용 Google OAuth 클라이언트 설정이 필요합니다.')
        return load_client(path)

    def configure(self, path):
        load_client(path)
        with self.lock:
            self.cancel()
            self.config_path.parent.mkdir(parents=True, exist_ok=True)
            self.config_path.write_text(json.dumps({'path': str(Path(path).expanduser().resolve())}), encoding='utf-8')
            self.phase, self.message = 'idle', 'Google 로그인 설정을 저장했습니다.'

    def status(self):
        with self.lock:
            configured = False
            error = ''
            try:
                self.client()
                configured = True
            except LoginError as exc:
                error = str(exc)
            return {'configured': configured, 'phase': self.phase,
                    'message': self.message or error}

    def cancel(self):
        with self.lock:
            if self.attempt:
                self.attempt['cancel'].set()
                self.attempt.pop('identity', None)
            self.attempt = None
            self.phase, self.message = 'idle', ''

    def take_identity(self):
        with self.lock:
            if self.phase != 'complete' or not self.attempt:
                return None
            identity = self.attempt.pop('identity', None)
            self.cancel()
            return identity

    def start(self):
        with self.lock:
            client = self.client()
            self.cancel()
            attempt = {'state': secrets.token_urlsafe(32), 'nonce': secrets.token_urlsafe(32),
                       'verifier': secrets.token_urlsafe(48), 'cancel': threading.Event(),
                       'deadline': time.monotonic() + 300}
            owner = self

            class Callback(BaseHTTPRequestHandler):
                def log_message(self, *args):
                    pass

                def do_GET(self):
                    url = urlsplit(self.path)
                    params = parse_qs(url.query)
                    valid = (url.path == '/oauth/callback'
                             and self.headers.get('Host') == attempt['host']
                             and len(params.get('state', [])) == 1
                             and hmac.compare_digest(params['state'][0], attempt['state']))
                    with owner.lock:
                        current = owner.attempt is attempt and owner.phase == 'waiting' and not attempt['cancel'].is_set()
                        if valid and current:
                            owner.phase = 'verifying'
                    if not valid or not current:
                        self.reply(400, 'Invalid or expired login request.')
                        return
                    identity = None
                    message = 'Google 로그인이 취소되었습니다. 다시 시도할 수 있습니다.'
                    if 'error' not in params and len(params.get('code', [])) == 1 and len(params['code'][0]) <= 8192:
                        try:
                            identity = owner.exchange(client, params['code'][0], attempt['verifier'],
                                                      attempt['redirect'], attempt['nonce'])
                        except Exception:
                            message = 'Google 로그인 검증에 실패했습니다. 다시 시도해 주세요.'
                    accepted = False
                    with owner.lock:
                        if owner.attempt is attempt and not attempt['cancel'].is_set():
                            if identity:
                                attempt['identity'] = identity
                                owner.phase, owner.message = 'complete', 'Google 계정을 확인했습니다.'
                                accepted = True
                            else:
                                owner.phase, owner.message = 'error', message
                        attempt['cancel'].set()
                    self.reply(200 if accepted else 400,
                               'Google sign-in verified. Return to Dorka.' if accepted else 'Sign-in failed or cancelled. Return to Dorka to retry.')

                def reply(self, status, message):
                    body = ('<!doctype html><meta charset="utf-8"><title>Dorka</title>'
                            '<h1>Dorka</h1><p>' + message + '</p>').encode()
                    self.send_response(status)
                    self.send_header('Content-Type', 'text/html; charset=utf-8')
                    self.send_header('Content-Length', str(len(body)))
                    self.send_header('Cache-Control', 'no-store')
                    self.send_header('Referrer-Policy', 'no-referrer')
                    self.send_header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
                    self.end_headers()
                    self.wfile.write(body)

            class Server(HTTPServer):
                def get_request(self):
                    sock, address = super().get_request()
                    sock.settimeout(2)
                    return sock, address

                def handle_error(self, *args):
                    pass

            server = Server(('127.0.0.1', 0), Callback)
            server.timeout = .25
            attempt['host'] = f'127.0.0.1:{server.server_port}'
            attempt['redirect'] = f"http://{attempt['host']}/oauth/callback"
            challenge = base64.urlsafe_b64encode(hashlib.sha256(attempt['verifier'].encode()).digest()).decode().rstrip('=')
            url = 'https://accounts.google.com/o/oauth2/v2/auth?' + urlencode({
                'client_id': client['client_id'], 'redirect_uri': attempt['redirect'],
                'response_type': 'code', 'scope': 'openid email profile',
                'state': attempt['state'], 'nonce': attempt['nonce'],
                'code_challenge': challenge, 'code_challenge_method': 'S256',
                'prompt': 'select_account'})
            self.attempt = attempt
            self.phase, self.message = 'waiting', '브라우저에서 Google 로그인을 완료하세요. (5분 이내)'

            def listen():
                try:
                    while not attempt['cancel'].is_set() and time.monotonic() < attempt['deadline']:
                        server.handle_request()
                    with owner.lock:
                        if owner.attempt is attempt and owner.phase == 'waiting':
                            owner.phase, owner.message = 'error', '로그인 시간이 만료되었습니다. 다시 시도하세요.'
                finally:
                    server.server_close()

            threading.Thread(target=listen, daemon=True).start()
            try:
                opened = self.opener(url)
            except Exception:
                opened = False
            if not opened:
                self.cancel()
                self.phase, self.message = 'error', '시스템 브라우저를 열지 못했습니다. 기본 브라우저 설정을 확인하세요.'
            return self.status()
