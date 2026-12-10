import base64
import hashlib
import json
import time
from urllib.parse import parse_qs, urlencode, urlsplit

import pytest
import requests

from test_backend import backend
from google_login import GoogleLogin, LoginError, load_client, exchange_identity


@pytest.fixture
def flow(tmp_path, monkeypatch):
    monkeypatch.delenv('DORKA_GOOGLE_CLIENT_FILE', raising=False)
    config = tmp_path / 'client.local.json'
    config.write_text(json.dumps({'installed': {'client_id': '123-test.apps.googleusercontent.com',
                                               'client_secret': 'test-only'}}))
    opened = []
    calls = []
    def exchange(*args):
        calls.append(args)
        return {'subject': 'verified', 'email': 'a@example.test', 'name': 'A'}
    login = GoogleLogin(tmp_path, exchange=exchange, opener=lambda url: opened.append(url) or True)
    login.configure(str(config))
    yield login, opened, calls
    login.cancel()


def callback(url, **params):
    query = parse_qs(urlsplit(url).query)
    return query['redirect_uri'][0] + '?' + urlencode({'state': query['state'][0], 'code': 'test-code', **params})


def test_pkce_state_callback_and_single_consumption(flow):
    login, opened, calls = flow
    assert login.start()['phase'] == 'waiting'
    query = parse_qs(urlsplit(opened[0]).query)
    assert query['scope'] == ['openid email profile']
    assert query['code_challenge_method'] == ['S256']
    assert requests.get(callback(opened[0], state='forged'), timeout=3).status_code == 400
    assert calls == [] and login.take_identity() is None
    assert requests.get(callback(opened[0]), timeout=3).status_code == 200
    assert len(calls) == 1
    verifier = calls[0][2]
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
    assert query['code_challenge'] == [challenge]
    assert calls[0][4] == query['nonce'][0]
    assert login.take_identity()['subject'] == 'verified'
    assert login.take_identity() is None
    assert 'test-code' not in json.dumps(login.status())


def test_denied_cancelled_and_stale_attempts_cannot_sign_in(flow):
    login, opened, calls = flow
    login.start()
    requests.get(callback(opened[-1], error='access_denied'), timeout=3)
    assert login.status()['phase'] == 'error' and login.take_identity() is None
    assert not calls
    login.start()
    old = opened[-1]
    login.cancel()
    login.start()
    current = parse_qs(urlsplit(opened[-1]).query)
    old_state = parse_qs(urlsplit(old).query)['state'][0]
    assert requests.get(current['redirect_uri'][0] + '?' + urlencode({'state': old_state, 'code': 'stale'}), timeout=3).status_code == 400
    assert not calls and login.take_identity() is None


def test_missing_and_web_client_rejected(tmp_path, monkeypatch):
    monkeypatch.delenv('DORKA_GOOGLE_CLIENT_FILE', raising=False)
    login = GoogleLogin(tmp_path)
    assert login.status()['configured'] is False
    with pytest.raises(LoginError):
        login.start()
    path = tmp_path / 'web.local.json'
    path.write_text('{"web":{"client_id":"123.apps.googleusercontent.com"}}')
    with pytest.raises(LoginError):
        load_client(path)


def test_cancellation_during_exchange_fences_late_identity(flow):
    import threading
    login, opened, calls = flow
    entered, release = threading.Event(), threading.Event()
    def exchange(*args):
        entered.set()
        assert release.wait(3)
        return {'subject': 'late', 'email': 'late@example.test', 'name': 'Late'}
    login.exchange = exchange
    login.start()
    response = []
    thread = threading.Thread(target=lambda: response.append(requests.get(callback(opened[0]), timeout=5).status_code))
    thread.start()
    assert entered.wait(3)
    login.cancel()
    release.set()
    thread.join(3)
    assert response == [400]
    assert login.take_identity() is None


def test_timeout_and_browser_failure_are_recoverable(flow):
    login, opened, calls = flow
    login.start()
    login.attempt['deadline'] = time.monotonic() - 1
    deadline = time.monotonic() + 3
    while login.status()['phase'] == 'waiting' and time.monotonic() < deadline:
        time.sleep(.02)
    assert login.status()['phase'] == 'error'
    assert login.take_identity() is None
    login.opener = lambda url: False
    assert login.start()['phase'] == 'error'
    assert login.attempt is None
    login.opener = lambda url: True
    assert login.start()['phase'] == 'waiting'


@pytest.mark.parametrize('bad_claim', ['nonce', 'aud', 'iss', 'exp', 'email_verified', 'signature', None])
def test_actual_signed_id_token_validation(monkeypatch, bad_claim):
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.primitives import serialization
    from google.auth import jwt, crypt
    import google_login
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    public = key.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    claims = {'iss': 'https://accounts.google.com', 'aud': '123-test.apps.googleusercontent.com',
              'sub': 'google-user', 'nonce': 'expected', 'email_verified': True,
              'email': 'a@example.test', 'iat': int(time.time()) - 1, 'exp': int(time.time()) + 120}
    if bad_claim in ('nonce', 'aud', 'iss'):
        claims[bad_claim] = 'wrong'
    if bad_claim == 'exp':
        claims['exp'] = int(time.time()) - 100
    if bad_claim == 'email_verified':
        claims['email_verified'] = False
    token = jwt.encode(crypt.RSASigner.from_string(private, key_id='test-key'), claims).decode()
    if bad_claim == 'signature':
        parts = token.split('.')
        parts[-1] = ('A' if parts[-1][0] != 'A' else 'B') + parts[-1][1:]
        token = '.'.join(parts)
    class Response:
        def raise_for_status(self):
            pass
        def json(self):
            return {'id_token': token}
    class Certs:
        status = 200
        data = json.dumps({'test-key': public.decode()}).encode()
    monkeypatch.setattr(google_login.requests, 'post', lambda *args, **kwargs: Response())
    monkeypatch.setattr(google_login, 'Request', lambda **kwargs: lambda *args, **kwargs: Certs())
    client = {'client_id': claims['aud'] if bad_claim != 'aud' else '123-test.apps.googleusercontent.com', 'client_secret': ''}
    if bad_claim:
        with pytest.raises(LoginError):
            exchange_identity(client, 'code', 'verifier', 'http://127.0.0.1/callback', 'expected')
    else:
        assert exchange_identity(client, 'code', 'verifier', 'http://127.0.0.1/callback', 'expected')['subject'] == 'google-user'
