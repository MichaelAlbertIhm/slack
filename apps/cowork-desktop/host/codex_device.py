"""Short-lived, owner-scoped Codex device sign-in on an unused isolated connection."""
from collections import Counter
from dataclasses import dataclass
import re
import secrets
from threading import Lock, RLock, Timer
from weakref import WeakValueDictionary

from fastapi import Body, Depends, HTTPException, Response

_URLS = ('https://auth.openai.com/codex/device', 'https://chatgpt.com/activate')
_TTL = 300


@dataclass(repr=False)
class _Pending:
    rpc: object
    login_id: str
    attempt: str
    timer: Timer


def _cancel_rpc(rpc, login_id):
    """Never forward an RPC error containing a code, URL or provider identifier."""
    if login_id:
        try:
            reply = rpc.request('account/login/cancel', {'loginId': login_id})
            if isinstance(reply, dict) and reply.get('status') in ('canceled', 'notFound'):
                return True
        except Exception:
            pass
    # A failed start may have issued a code without returning a usable loginId.
    # Drop only that isolated app-server process, never another connection's RPC.
    try:
        rpc.close()
    except Exception:
        pass
    return False


class DeviceLogin:
    def __init__(self, app, store, actor):
        self.connections = store.connections
        self._mutex = Lock()
        self._guards = WeakValueDictionary()
        self._pending = {}
        self._leaving = Counter()
        self._closed = False

        @app.post('/api/connections/{cid}/device')
        def start(cid: str, response: Response, user=Depends(actor)):
            response.headers['Cache-Control'] = 'no-store'
            return self.start(cid, user['id'])

        @app.post('/api/connections/{cid}/device-cancel')
        def cancel(cid: str, body: object = Body(None), user=Depends(actor)):
            # Never echo an accidental code in a schema-validation response.
            attempt = body.get('attempt') if isinstance(body, dict) and len(body) == 1 else None
            if not isinstance(attempt, str) or not re.fullmatch(r'[a-f0-9]{32}', attempt):
                raise HTTPException(422, '로그인 요청을 다시 확인하세요.')
            with self.guard(cid, user['id']):
                self.connections.row(cid, user['id'])
                if not self._stop(cid, user['id'], attempt):
                    raise HTTPException(409, '로그인 취소를 확인할 수 없습니다. 계정 상태를 확인하세요.')
            return {'ok': True}

    def guard(self, cid, owner):
        # Shared with account refresh, browser login and disconnect. The mutex
        # only protects bookkeeping; requests for different owners are independent.
        with self._mutex:
            key = (cid, owner)
            lock = self._guards.get(key)
            if lock is None:
                self._guards[key] = lock = RLock()
            return lock

    def require_idle(self, cid, owner):
        with self.guard(cid, owner), self._mutex:
            if self._closed or self._leaving[owner]:
                raise HTTPException(503, '로그인 서비스를 종료하고 있습니다.')
            if (cid, owner) in self._pending:
                raise HTTPException(409, '진행 중인 기기 로그인을 완료하거나 취소하세요.')

    def start(self, cid, owner):
        with self.guard(cid, owner):
            self.require_idle(cid, owner)
            row = self.connections.row(cid, owner)
            if (row['provider'] != 'codex' or row['mode'] != 'isolated' or row['account_key']
                    or row['status'] not in ('not_checked', 'login_required')):
                raise HTTPException(409, '아직 로그인하지 않은 새 Codex 별도 계정에서만 시작할 수 있습니다.')
            try:
                rpc = self.connections.runtime(row)
                account = rpc.request('account/read', {'refreshToken': False})
                if not isinstance(account, dict) or 'account' not in account:
                    raise ValueError()
            except Exception:
                raise HTTPException(503, 'Codex 로그인 상태를 확인하지 못했습니다.') from None
            if account['account'] is not None:
                raise HTTPException(409, '이미 로그인한 연결입니다. 계정을 확인하세요.')

            self.require_idle(cid, owner)  # Logout may have begun during account/read.
            login_id = None
            try:
                result = rpc.request('account/login/start', {'type': 'chatgptDeviceCode'})
                value = result.get('loginId')
                if not isinstance(value, str) or not value.strip() or not value.isprintable() or len(value) > 256:
                    raise ValueError()
                login_id = value
                url, code = result.get('verificationUrl'), result.get('userCode')
                if (result.get('type') != 'chatgptDeviceCode' or url not in _URLS
                        or not isinstance(code, str) or not 4 <= len(code) <= 32
                        or not re.fullmatch(r'[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*', code)
                        or code == login_id):
                    raise ValueError()
            except Exception:
                _cancel_rpc(rpc, login_id)
                raise HTTPException(503, 'Codex 기기 로그인을 시작할 수 없습니다.') from None

            attempt = secrets.token_hex(16)
            timer = Timer(_TTL, self._stop, args=(cid, owner, attempt))
            timer.daemon = True
            # Only the RPC handle and cancellation metadata live past the first response.
            with self._mutex:
                closing = self._closed or self._leaving[owner]
                if not closing:
                    self._pending[cid, owner] = _Pending(rpc, login_id, attempt, timer)
            if closing:
                _cancel_rpc(rpc, login_id)
                raise HTTPException(503, '로그인 서비스를 종료하고 있습니다.')
            try:
                timer.start()
            except RuntimeError:
                self._stop(cid, owner, attempt)
                raise HTTPException(503, 'Codex 기기 로그인을 시작할 수 없습니다.') from None
            return {'attempt': attempt, 'verification_url': url, 'user_code': code, 'ttl_seconds': _TTL}

    def _stop(self, cid, owner, attempt):
        with self.guard(cid, owner):
            with self._mutex:
                entry = self._pending.get((cid, owner))
                if entry is None or not secrets.compare_digest(entry.attempt, attempt):
                    return False
                del self._pending[cid, owner]
            entry.timer.cancel()
            return _cancel_rpc(entry.rpc, entry.login_id)

    def finish(self, cid, owner):
        """The caller has confirmed the account on this same isolated connection."""
        with self.guard(cid, owner):
            with self._mutex:
                entry = self._pending.pop((cid, owner), None)
            if entry is not None:
                entry.timer.cancel()

    def _drain(self, owner=None):
        with self._mutex:
            if owner is None:
                self._closed = True
            else:
                self._leaving[owner] += 1
            # Include starts that have not received their provider loginId yet.
            keys = set(self._guards) | set(self._pending)
        try:
            for cid, user in keys:
                if owner is not None and user != owner:
                    continue
                with self.guard(cid, user):
                    with self._mutex:
                        entry = self._pending.get((cid, user))
                    if entry is not None:
                        self._stop(cid, user, entry.attempt)
        finally:
            if owner is not None:
                with self._mutex:
                    self._leaving[owner] -= 1
                    if not self._leaving[owner]:
                        del self._leaving[owner]

    def cancel_owner(self, owner):
        if owner:
            self._drain(owner)

    def close(self):
        self._drain()
