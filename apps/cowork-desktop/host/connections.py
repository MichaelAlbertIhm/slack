"""Owner-scoped provider connections, targets, dispatch events and approvals."""
import hashlib
import json
import os
from pathlib import Path
import queue
import re
import secrets
import tempfile
import threading
import time
from urllib.parse import urlsplit
import webbrowser

from codex_direct import CodexRPC, ProviderError
from orca_bridge import task_prompt


def encode(value):
    return json.dumps(value, ensure_ascii=False)


def _verified_thread(reply, expected):
    """Never adopt the provider's current conversation in place of the selected one."""
    thread = reply.get('thread') if isinstance(reply, dict) else None
    if (not isinstance(expected, str) or not expected.strip()
            or not isinstance(thread, dict) or thread.get('id') != expected):
        raise ProviderError('선택한 Codex 대화와 응답이 일치하지 않아 중단했습니다.')
    return thread


def account_identity(reply):
    """Use the legacy key format, but never mistake a credential type for a person."""
    if not isinstance(reply, dict) or 'account' not in reply:
        raise ProviderError('Codex 계정 상태를 확인하지 못했습니다.')
    account = reply['account']
    if account is None:
        return '', {}
    if not isinstance(account, dict) or account.get('type') != 'chatgpt':
        raise ProviderError('ChatGPT 계정으로 로그인하세요. API 키 연결은 사용할 수 없습니다.')
    email, uid = account.get('email'), reply.get('userId')
    if email is not None and (not isinstance(email, str) or len(email) > 320 or not email.isprintable()
                              or not re.fullmatch(r'[^@\s]+@[^@\s]+', email)):
        raise ProviderError('ChatGPT 계정 이메일을 확인할 수 없습니다.')
    identifier = uid or email
    if not isinstance(identifier, str) or not identifier.strip() or not identifier.isprintable():
        raise ProviderError('ChatGPT 계정을 식별할 수 없습니다. 다시 로그인하세요.')
    safe = {'type': 'chatgpt'}
    if email:
        safe['email'] = email
    plan = account.get('planType')
    if isinstance(plan, str) and len(plan) <= 80 and plan.isprintable():
        safe['planType'] = plan
    return hashlib.sha256(identifier.encode()).hexdigest(), safe


class Connections:
    def __init__(self, store, data, factory=CodexRPC):
        self.store, self.data, self.factory = store, Path(data), factory
        self.runtimes = {}
        # A newly started thread may have no rollout until its first turn. Only
        # the same runtime that created it can use this in-memory fast path.
        self.fresh_targets = {}
        self.lock = threading.RLock()
        self.pc_registration = threading.Lock()
        self.approvals = {}
        with store.db(True) as c:
            c.executescript('''
            CREATE TABLE IF NOT EXISTS connections(id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id),
                provider TEXT NOT NULL,name TEXT NOT NULL,mode TEXT NOT NULL,home TEXT UNIQUE NOT NULL,
                cwd TEXT NOT NULL,status TEXT NOT NULL,account TEXT NOT NULL DEFAULT '{}',
                account_key TEXT NOT NULL DEFAULT '',enabled INTEGER NOT NULL DEFAULT 1,created REAL);
            CREATE TABLE IF NOT EXISTS external_targets(id TEXT PRIMARY KEY,connection_id TEXT REFERENCES connections(id),
                external_id TEXT NOT NULL,title TEXT,cwd TEXT,UNIQUE(connection_id,external_id));
            CREATE TABLE IF NOT EXISTS provider_events(id INTEGER PRIMARY KEY AUTOINCREMENT,task_id TEXT REFERENCES tasks(id),
                kind TEXT,payload TEXT,created REAL);
            CREATE TABLE IF NOT EXISTS provider_approvals(id TEXT PRIMARY KEY,task_id TEXT REFERENCES tasks(id),
                owner_id TEXT REFERENCES users(id),kind TEXT,details TEXT,status TEXT,expires REAL);
            CREATE TABLE IF NOT EXISTS connection_operations(owner_id TEXT,operation TEXT,client_id TEXT,
                payload TEXT NOT NULL,receipt TEXT NOT NULL,PRIMARY KEY(owner_id,operation,client_id));
            ''')
            c.execute("UPDATE provider_approvals SET status='expired' WHERE status='pending'")

    def row(self, connection_id, owner):
        with self.store.db() as c:
            row = c.execute('SELECT * FROM connections WHERE id=? AND owner_id=? AND enabled=1',
                            (connection_id, owner)).fetchone()
        if not row:
            raise ProviderError('내 계정에 연결된 제공자를 선택하세요.')
        return dict(row)

    def runtime(self, row):
        with self.lock:
            rpc = self.runtimes.get(row['id'])
            if rpc is None or rpc.closed:
                rpc = self.factory(row['home'], row['cwd'])
                self.runtimes[row['id']] = rpc
            return rpc

    def list(self, owner):
        with self.store.db() as c:
            rows = [dict(r) for r in c.execute('SELECT id,name,provider,mode,cwd,status,account FROM connections WHERE owner_id=? AND enabled=1 ORDER BY created', (owner,))]
            approvals = [dict(r) for r in c.execute("SELECT * FROM provider_approvals WHERE owner_id=? AND status='pending' AND expires>?", (owner, time.time()))]
        for row in rows:
            row['account'] = json.loads(row['account'])
            if row['status'] == 'connected' and row['account'].get('type') != 'chatgpt':
                row.update(status='login_required', account={})
        for row in approvals:
            row['details'] = json.loads(row['details'])
        return {'connections': rows, 'approvals': approvals}

    def _pc_identity(self, owner, home):
        """Probe once before first registration, without exposing the PC profile."""
        designated = os.environ.get('DORKA_PC_OWNER', '').strip()
        email = ''
        with self.store.db() as c:
            if designated:
                row = c.execute('SELECT id FROM users WHERE id=? OR username=? ORDER BY (id=?) DESC LIMIT 1',
                                (designated, designated, designated)).fetchone()
                if not row or row['id'] != owner:
                    raise ProviderError('이 PC의 Codex 연결은 지정된 소유자만 등록할 수 있습니다.')
            else:
                if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='external_identities'").fetchone():
                    identity = c.execute("""SELECT email FROM external_identities
                        WHERE provider='google' AND user_id=?""", (owner,)).fetchone()
                    email = identity['email'].strip().casefold() if identity else ''
                if not email:
                    raise ProviderError('PC 소유자를 확인할 수 없습니다. 별도 계정을 연결하세요.')
        # Never start an account probe inside a caller-selected project.
        try:
            with tempfile.TemporaryDirectory(prefix='dorka-codex-check-') as folder:
                probe = self.factory(home, folder)
                try:
                    key, account = account_identity(probe.request('account/read', {'refreshToken': False}))
                finally:
                    probe.close()
        except Exception:
            raise ProviderError('PC의 ChatGPT 로그인을 확인할 수 없습니다. 별도 계정을 연결하세요.') from None
        if not key or (not designated and email != account.get('email', '').casefold()):
            raise ProviderError('PC 계정 소유자를 확인할 수 없습니다. 별도 계정을 연결하세요.')
        return key

    def create(self, owner, name, mode, cwd='', client_id=''):
        if not re.fullmatch(r'[a-zA-Z0-9_-]{1,128}', owner):
            raise ProviderError('Dorka 사용자 정보를 확인하세요.')
        default = not cwd.strip()
        cwd = (self.data.resolve() / 'working' / owner / 'codex') if default else Path(cwd).expanduser().resolve()
        payload = encode({'name': name, 'mode': mode, 'cwd': str(cwd)})
        with self.store.db() as c:
            prior = self.operation(c, owner, 'create', client_id, payload)
            if prior is not None:
                return prior
        connection_id = secrets.token_hex(16)
        home = (Path.home() / '.codex') if mode == 'existing' else self.data / 'providers' / owner / connection_id
        home = str(home.resolve())
        if mode == 'existing':
            with self.pc_registration:
                with self.store.db() as c:
                    registered = c.execute('SELECT owner_id FROM connections WHERE home=?', (home,)).fetchone()
                if registered and registered['owner_id'] != owner:
                    raise ProviderError('이 컴퓨터의 Codex 연결은 다른 Dorka 사용자가 소유하고 있습니다.')
                key = '' if registered else self._pc_identity(owner, home)
                return self._register(owner, name, mode, cwd, default, home, connection_id, client_id, payload, key)
        return self._register(owner, name, mode, cwd, default, home, connection_id, client_id, payload, '')

    def _register(self, owner, name, mode, cwd, default, home, connection_id, client_id, payload, key):
        with self.store.db(True) as c:
            prior = self.operation(c,owner,'create',client_id,payload)
            if prior is not None:
                return prior
            old = c.execute('SELECT id,owner_id,enabled FROM connections WHERE home=?', (home,)).fetchone()
            if old:
                if old['owner_id'] != owner:
                    raise ProviderError('이 컴퓨터의 Codex 연결은 다른 Dorka 사용자가 소유하고 있습니다.')
                c.execute('UPDATE connections SET enabled=1 WHERE id=?', (old['id'],))
                receipt = {'id': old['id']}
                self.record_operation(c,owner,'create',client_id,payload,receipt)
                return receipt
            if default:
                for directory in (cwd.parent.parent, cwd.parent, cwd):
                    if directory.resolve() != directory:
                        raise ProviderError('Codex 기본 작업 폴더의 연결 경로를 확인하세요.')
                    directory.mkdir(mode=0o700, exist_ok=True)
            if not cwd.is_dir():
                raise ProviderError('사용할 프로젝트 폴더를 확인하세요.')
            Path(home).mkdir(parents=True, exist_ok=True)
            c.execute('INSERT INTO connections(id,owner_id,provider,name,mode,home,cwd,status,created,account_key) VALUES(?,?,?,?,?,?,?,?,?,?)',
                      (connection_id, owner, 'codex', name, mode, home, str(cwd), 'not_checked', time.time(), key))
            self.record_operation(c,owner,'create',client_id,payload,{'id':connection_id})
        return {'id': connection_id}

    def operation(self, c, owner, operation, client_id, payload):
        if not client_id:
            return None
        old = c.execute('SELECT payload,receipt FROM connection_operations WHERE owner_id=? AND operation=? AND client_id=?',
                        (owner,operation,client_id)).fetchone()
        if old:
            if old['payload'] != payload:
                raise ProviderError('같은 요청 ID에 다른 연결 설정을 보낼 수 없습니다.')
            return json.loads(old['receipt'])
        return None

    def record_operation(self,c,owner,operation,client_id,payload,receipt):
        if client_id:
            c.execute('INSERT INTO connection_operations VALUES(?,?,?,?,?)',
                      (owner,operation,client_id,payload,encode(receipt)))

    def refresh(self, connection_id, owner, *, require_identity=False):
        row = self.row(connection_id, owner)
        return self._checked(row, require_identity=require_identity)[1]

    def _checked(self, row, rpc=None, *, require_identity=True):
        """Use only the RPC that passed the identity check."""
        try:
            if rpc is None:
                rpc = self.runtime(row)
            reply = rpc.request('account/read', {'refreshToken': False})
            key, safe = account_identity(reply)
        except Exception:
            with self.store.db(True) as c:
                c.execute("""UPDATE connections SET status='login_required',account='{}'
                    WHERE id=? AND owner_id=? AND enabled=1""", (row['id'], row['owner_id']))
            raise ProviderError('Codex의 ChatGPT 계정을 확인할 수 없습니다. 로그인 상태를 확인하세요.') from None
        with self.store.db(True) as c:
            # A concurrent check may have pinned the identity while RPC was in flight.
            current = c.execute('SELECT account_key FROM connections WHERE id=? AND owner_id=? AND enabled=1',
                                (row['id'], row['owner_id'])).fetchone()
            if not current:
                raise ProviderError('해제된 Codex 연결입니다.')
            changed = bool(current['account_key'] and key and key != current['account_key'])
            status = 'connected' if key and not changed else 'login_required'
            if changed:
                safe = {}
            c.execute('UPDATE connections SET status=?,account=?,account_key=? WHERE id=?',
                      (status, encode(safe), current['account_key'] or key, row['id']))
        if changed:
            raise ProviderError('Codex 로그인 계정이 바뀌었습니다. 처음 연결한 계정으로 로그인하세요.')
        if require_identity and not key:
            raise ProviderError('먼저 Codex 계정에 로그인하세요.')
        return rpc, {'status': status, 'account': safe}

    def login(self, connection_id, owner):
        row = self.row(connection_id, owner)
        if row['mode'] == 'existing':
            raise ProviderError('기존 Codex 로그인은 Codex 앱에서 관리합니다. 별도 계정은 새 계정 연결을 선택하세요.')
        try:
            response = self.runtime(row).request('account/login/start', {'type': 'chatgpt'})
            url = response['authUrl']
            parts = urlsplit(url)
            if (response.get('type') != 'chatgpt' or parts.scheme != 'https'
                    or parts.netloc.lower() not in ('auth.openai.com', 'auth0.openai.com', 'chatgpt.com')
                    or '\\' in url or not url.isprintable() or any(ch.isspace() for ch in url)):
                raise ValueError()
        except Exception:
            raise ProviderError('Codex 로그인 주소를 확인하지 못했습니다.') from None
        try:
            opened = webbrowser.open(url)
        except Exception:
            opened = False
        if not opened:
            raise ProviderError('PC에서 로그인 브라우저를 열 수 없습니다.')
        return {'message': '브라우저에서 Codex 로그인 후 연결 확인을 눌러 주세요.'}

    @staticmethod
    def check_target(c, target, agent_id, cid):
        if target['connection_id']!=cid:
            raise ProviderError('선택한 Codex 대화와 연결이 일치하지 않습니다.')
        for row in c.execute("""SELECT a.id FROM agents a JOIN external_targets t
            ON t.id=json_extract(a.binding,'$.target_id')
            WHERE a.id!=? AND json_extract(a.binding,'$.provider')='codex' AND t.external_id=? LIMIT 1""",
            (agent_id,target['external_id'])):
            raise ProviderError('다른 담당자도 이 Codex 대화를 사용 중입니다. 별도 대화를 선택하세요.')

    @staticmethod
    def catalog(rpc):
        items={}
        params={'limit':100,'includeHidden':False}
        for _ in range(4):
            reply=rpc.request('model/list',params)
            for entry in reply.get('data',[]):
                model=entry.get('model')
                if (entry.get('hidden') or not isinstance(model,str) or not 0<len(model)<=200
                        or not model.isprintable() or model in items):
                    continue
                efforts=[e.get('reasoningEffort') for e in entry.get('supportedReasoningEfforts',[])]
                efforts=list(dict.fromkeys(x for x in efforts if x in ('none','minimal','low','medium','high','xhigh')))
                items[model]={'model':model,'efforts':efforts,
                    'default_effort':entry.get('defaultReasoningEffort') if entry.get('defaultReasoningEffort') in efforts else '',
                    'images':'image' in entry.get('inputModalities',[])}
            cursor=reply.get('nextCursor')
            if not cursor or params.get('cursor')==cursor:
                break
            params={**params,'cursor':cursor}
        if not items:
            raise ProviderError('사용 가능한 Codex 모델을 찾지 못했습니다.')
        return list(items.values())

    def models(self, connection_id, owner):
        rpc, _ = self._checked(self.row(connection_id, owner))
        return self.catalog(rpc)

    @staticmethod
    def validate_choice(catalog, model, effort, images):
        selected=next((row for row in catalog if row['model']==model),None)
        if not selected or (effort and effort not in selected['efforts']):
            raise ProviderError('사용 가능한 Codex 모델과 추론 강도를 다시 선택하세요.')
        if images and not selected['images']:
            raise ProviderError('선택한 Codex 모델은 이미지 입력을 지원하지 않습니다.')

    def targets(self, connection_id, owner, cursor=None):
        row = self.row(connection_id, owner)
        rpc, _ = self._checked(row)
        response = rpc.request('thread/list', {'limit': 50, 'cursor': cursor,
            'currentAccountOnly': True, 'sortKey': 'updated_at', 'useStateDbOnly': True})
        self._checked(row, rpc)
        targets = []
        with self.store.db(True) as c:
            for item in response.get('data', []):
                target_id = secrets.token_hex(16)
                title = item.get('name') or item.get('preview') or item['id']
                c.execute('INSERT INTO external_targets VALUES(?,?,?,?,?) ON CONFLICT(connection_id,external_id) DO UPDATE SET title=excluded.title,cwd=excluded.cwd',
                          (target_id, connection_id, item['id'], title[:300], item.get('cwd', '')))
                saved = c.execute('SELECT * FROM external_targets WHERE connection_id=? AND external_id=?', (connection_id, item['id'])).fetchone()
                targets.append(dict(saved) | {'status': item.get('status')})
        return {'targets': targets, 'next_cursor': response.get('nextCursor')}

    def new_target(self, connection_id, owner):
        row = self.row(connection_id, owner)
        rpc, _ = self._checked(row)
        result = rpc.request('thread/start', {'cwd': row['cwd'], 'sandbox': 'read-only',
            'approvalPolicy': 'on-request', 'ephemeral': False})
        item = result['thread']
        target_id = secrets.token_hex(16)
        with self.store.db(True) as c:
            c.execute('INSERT INTO external_targets VALUES(?,?,?,?,?)',
                      (target_id, connection_id, item['id'], 'Dorka 새 대화', row['cwd']))
        with self.lock:
            self.fresh_targets[target_id] = rpc
        return {'id': target_id, 'external_id': item['id']}

    def target(self, c, target_id, owner):
        row = c.execute('''SELECT t.*,n.owner_id,n.provider,n.name connection_name FROM external_targets t JOIN connections n
            ON n.id=t.connection_id WHERE t.id=? AND n.owner_id=? AND n.enabled=1 AND n.status='connected' ''',
            (target_id, owner)).fetchone()
        if not row:
            raise ProviderError('내 계정에 연결된 대화를 선택하세요.')
        return dict(row)

    def disconnect(self, connection_id, owner):
        self.row(connection_id, owner)
        with self.store.db(True) as c:
            for task in c.execute("SELECT snapshot FROM tasks WHERE owner_id=? AND state IN ('queued','running','stop_requested')", (owner,)):
                if json.loads(json.loads(task['snapshot'])['binding']).get('connection_id') == connection_id:
                    raise ProviderError('진행 중인 작업을 중지한 뒤 연결을 해제하세요.')
            c.execute('UPDATE connections SET enabled=0,status=\'disconnected\' WHERE id=?', (connection_id,))
        with self.lock:
            rpc = self.runtimes.pop(connection_id, None)
        if rpc:
            rpc.close()
            with self.lock:
                self.fresh_targets = {key: value for key, value in self.fresh_targets.items() if value is not rpc}
        return {'ok': True}

    def event(self, tid, kind, payload):
        with self.store.db(True) as c:
            c.execute('INSERT INTO provider_events(task_id,kind,payload,created) VALUES(?,?,?,?)',
                      (tid, kind, encode(payload), time.time()))

    def answer(self, approval_id, owner, decision):
        with self.lock:
            pending = self.approvals.get(approval_id)
            with self.store.db(True) as c:
                row = c.execute("SELECT p.* FROM provider_approvals p JOIN tasks t ON t.id=p.task_id WHERE p.id=? AND p.owner_id=? AND p.status='pending' AND p.expires>? AND t.state='running'",
                                (approval_id, owner, time.time())).fetchone()
                if not row or not pending:
                    raise ProviderError('승인 요청이 종료되었거나 내 계정의 요청이 아닙니다.')
                c.execute('UPDATE provider_approvals SET status=? WHERE id=?', (decision, approval_id))
            rpc, request_id = self.approvals.pop(approval_id)
            # Single-operation decision only. No session-wide or persistent grants.
            rpc.send({'id': request_id, 'result': {'decision': 'accept' if decision == 'approve' else 'decline'}})
        self.event(row['task_id'], 'approval.' + decision, {'approval_id': approval_id})
        return {'ok': True}

    def run(self, tid):
        with self.store.db() as c:
            saved = c.execute('SELECT result FROM tasks WHERE id=?', (tid,)).fetchone()
        if saved and json.loads(saved['result']).get('phase') == 'recovering':
            self.recover_result(tid)
            return
        rpc, thread_id, subscribed = None, None, False
        try:
            with self.store.db(True) as c:
                t = c.execute("SELECT * FROM tasks WHERE id=? AND state='running'", (tid,)).fetchone()
                if not t:
                    return
                t = dict(t)
                result = json.loads(t['result'])
                if result.get('phase'):
                    raise ProviderError('전송 여부가 불확실합니다. 자동 재전송하지 않습니다.')
                snapshot = json.loads(t['snapshot'])
                binding = json.loads(snapshot['binding'])
                target = self.target(c, binding['target_id'], t['owner_id'])
                execution = snapshot.get('execution', {})
                if (target['connection_id'] != binding['connection_id']
                        or execution.get('external_id', target['external_id']) != target['external_id']):
                    raise ProviderError('저장된 실행 대화와 현재 연결이 일치하지 않습니다.')
                result['phase'] = 'preparing'
                c.execute('UPDATE tasks SET result=? WHERE id=?', (encode(result), tid))
            row = self.row(target['connection_id'], t['owner_id'])
            choice=snapshot.get('codex_override')
            rpc, _ = self._checked(row)
            thread_id = target['external_id']
            stream = rpc.subscribe(thread_id)
            subscribed = True
            with self.lock:
                fresh = self.fresh_targets.get(target['id']) is rpc
            if not fresh:
                metadata = _verified_thread(rpc.request('thread/read', {
                    'threadId': thread_id, 'includeTurns': False}), thread_id)
                if metadata.get('status', {}).get('type') == 'active':
                    raise ProviderError('선택한 Codex 대화가 다른 곳에서 실행 중입니다.')
                _verified_thread(rpc.request('thread/resume', {
                    'threadId': thread_id, 'excludeTurns': True, 'sandbox': 'read-only',
                    'approvalPolicy': 'on-request'}), thread_id)
            usage_baseline = None
            while True:
                try:
                    restored = stream.get_nowait()
                except queue.Empty:
                    break
                if restored.get('method') == 'thread/tokenUsage/updated':
                    usage_baseline = restored.get('params',{}).get('tokenUsage',{}).get('total')
            overrides={}
            if choice:
                catalog=self.catalog(rpc)
                overrides={k:v for k,v in choice.items() if k in ('model','effort') and v}
            if choice or not fresh:
                self._checked(row, rpc)
            with self.store.db(True) as c:
                current = c.execute('SELECT state FROM tasks WHERE id=?', (tid,)).fetchone()
                if current['state'] != 'running':
                    return
                prompt,images = self.store.files.inputs(c,t,task_prompt(t))
                if choice:
                    self.check_target(c,target,t['agent_id'],binding['connection_id'])
                    self.validate_choice(catalog,choice['model'],choice['effort'],images)
                result['phase'] = 'sending'
                c.execute('UPDATE tasks SET result=? WHERE id=?', (encode(result), tid))
            self.event(tid, 'dispatch.sending', {'thread_id': thread_id})
            with self.lock:
                self.fresh_targets.pop(target['id'], None)
            reply = rpc.request('turn/start', {**overrides,'threadId': thread_id, 'clientUserMessageId': tid,
                'input': [{'type':'text','text':prompt,'text_elements':[]},
                          *({'type':'image','url':url} for url in images)]})
            turn_id = reply['turn']['id']
            result.update({'phase': 'running', 'thread_id': thread_id, 'turn_id': turn_id, 'text': ''})
            with self.store.db(True) as c:
                current = c.execute('SELECT state,result FROM tasks WHERE id=?', (tid,)).fetchone()
                if current['state'] in ('running', 'stop_requested'):
                    c.execute('UPDATE tasks SET result=? WHERE id=?', (encode(result), tid))
                else:
                    saved = json.loads(current['result'])
                    saved.update(thread_id=thread_id, turn_id=turn_id)
                    c.execute('UPDATE tasks SET result=? WHERE id=?', (encode(saved), tid))
            self.event(tid, 'turn.accepted', {'thread_id': thread_id, 'turn_id': turn_id})
            deadline = time.monotonic() + 1800
            cancel_sent = False
            messages = {}
            active_items = {}
            while time.monotonic() < deadline:
                self.expire_approvals(tid)
                with self.store.db() as c:
                    state = c.execute('SELECT state FROM tasks WHERE id=?', (tid,)).fetchone()['state']
                if state not in ('running', 'stop_requested'):
                    return
                if state == 'stop_requested' and not cancel_sent:
                    rpc.request('turn/interrupt', {'threadId': thread_id, 'turnId': turn_id})
                    cancel_sent = True
                    deadline = min(deadline, time.monotonic() + 15)
                    self.event(tid, 'turn.interrupt_requested', {'turn_id': turn_id})
                try:
                    packet = stream.get(timeout=.25)
                except queue.Empty:
                    continue
                if 'error' in packet:
                    raise ProviderError('Codex 실행 연결이 종료되었습니다. 자동 재전송하지 않습니다.')
                method, params = packet['method'], packet.get('params') or {}
                packet_turn = params.get('turnId') or params.get('turn', {}).get('id')
                if packet_turn and packet_turn != turn_id:
                    if 'id' in packet:
                        rpc.send({'id': packet['id'], 'error': {'code': -32601, 'message': 'Turn mismatch'}})
                    continue
                if 'id' in packet:
                    if method not in ('item/commandExecution/requestApproval', 'item/fileChange/requestApproval') or cancel_sent:
                        rpc.send({'id': packet['id'], 'error': {'code': -32601, 'message': 'This interaction is not supported in Dorka yet'}})
                        self.event(tid, 'interaction.unsupported', {'method': method})
                        continue
                    approval_id = secrets.token_hex(16)
                    with self.lock:
                        with self.store.db(True) as c:
                            c.execute('INSERT INTO provider_approvals VALUES(?,?,?,?,?,?,?)',
                                (approval_id, tid, t['owner_id'], method, encode(params), 'pending', time.time() + 300))
                        self.approvals[approval_id] = (rpc, packet['id'])
                    result['phase'] = 'approval_required'
                    self.event(tid, 'approval.requested', {'id': approval_id, 'method': method})
                elif method == 'thread/tokenUsage/updated':
                    from scoreboard import public_usage
                    usage = public_usage(params,turn_id,usage_baseline)
                    if usage is not None:
                        result['usage'] = usage
                elif method == 'item/started':
                    item = params.get('item', {})
                    kind = {'webSearch': 'searching', 'agentMessage': 'speaking'}.get(item.get('type'), 'working')
                    active_items[item.get('id', 'unknown')] = kind
                    result['activity'] = kind
                    self.event(tid, 'item.started', {'type': item.get('type'), 'id': item.get('id')})
                elif method == 'item/agentMessage/delta' and not cancel_sent:
                    item_id = params.get('itemId', 'answer')
                    messages[item_id] = (messages.get(item_id, '') + params.get('delta', ''))[:200000]
                    result['text'] = '\n\n'.join(messages.values())[:500000]
                    result['phase'] = 'running'
                    result['activity'] = 'speaking'
                elif method == 'item/completed':
                    item = params.get('item', {})
                    if item.get('type') == 'commandExecution':
                        checks = result.setdefault('execution_checks', [])
                        checks.append({k: item.get(k) for k in ('id', 'status', 'exitCode', 'durationMs')})
                        result['execution_checks'] = checks[-100:]
                    active_items.pop(item.get('id', 'unknown'), None)
                    result['activity'] = next(reversed(active_items.values()), 'working')
                    if item.get('type') == 'agentMessage' and not cancel_sent:
                        messages[item['id']] = item.get('text', '')[:200000]
                        result['text'] = '\n\n'.join(messages.values())[:500000]
                    self.event(tid, 'item.completed', {'type': item.get('type'), 'id': item.get('id')})
                elif method == 'turn/completed':
                    turn = params['turn']
                    status = turn['status']
                    result['phase'] = status
                    if turn.get('error'):
                        result['reason'] = ('첨부 요청에 실패했습니다. 모델 지원 여부를 확인하세요.'
                            if json.loads(t['snapshot']).get('file_ids') else str(turn['error'].get('message', 'Codex 작업 실패'))[:2000])
                    with self.store.db(True) as c:
                        current = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
                        if current['state'] not in ('running', 'stop_requested'):
                            return
                        final = ('stopped' if status == 'interrupted' else 'detached') if current['state'] == 'stop_requested' else ('completed' if status == 'completed' else 'failed')
                        if final in ('stopped', 'detached'):
                            result['text'] = ''
                        self.store.settle(c, current, final, result)
                    self.event(tid, 'turn.completed', {'status': status, 'turn_id': turn_id})
                    return
                with self.store.db(True) as c:
                    c.execute("UPDATE tasks SET result=?,updated=? WHERE id=? AND state='running'", (encode(result), time.time(), tid))
                self.expire_approvals(tid)
            raise ProviderError('완료를 확인하지 못했습니다. 원래 Codex 대화에서 상태를 확인하세요.')
        except Exception as exc:
            with self.store.db(True) as c:
                current = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
                if current and current['state'] in ('running', 'stop_requested'):
                    result = json.loads(current['result'])
                    result['reason'] = str(exc)[:2000] if isinstance(exc, ProviderError) else 'Codex 연결 처리 중 오류가 발생했습니다.'
                    if json.loads(current['snapshot']).get('file_ids'):
                        result['reason'] = '첨부 요청에 실패했습니다. 연결과 모델 지원 여부를 확인하세요.'
                    if json.loads(current['snapshot']).get('codex_override') and result.get('phase')=='sending':
                        result['reason']='Codex 요청 접수와 모델 변경 여부를 확인할 수 없습니다. 원래 대화에서 확인하세요. 자동으로 다시 보내지 않습니다.'
                    state = 'detached' if current['state'] == 'stop_requested' else 'failed'
                    self.store.settle(c, current, state, result)
        finally:
            self.expire_approvals(tid, all_pending=True)
            if rpc and thread_id and subscribed:
                rpc.unsubscribe(thread_id)

    def recover_result(self, tid):
        """Observe only the saved turn. Never resume a thread or start new inference."""
        try:
            with self.store.db() as c:
                task = c.execute("SELECT * FROM tasks WHERE id=? AND state='running'", (tid,)).fetchone()
                if not task:
                    return
                task = dict(task)
                result = json.loads(task['result'])
                binding = json.loads(json.loads(task['snapshot'])['binding'])
                target = self.target(c, binding['target_id'], task['owner_id'])
            if target['external_id'] != result['thread_id'] or target['connection_id'] != binding['connection_id']:
                raise ProviderError('저장된 실행 대화와 현재 연결이 일치하지 않습니다.')
            row = self.row(target['connection_id'], task['owner_id'])
            rpc, _ = self._checked(row)
            thread = _verified_thread(rpc.request('thread/read', {
                'threadId': result['thread_id'], 'includeTurns': True}), result['thread_id'])
            turns = [t for t in thread.get('turns', []) if t.get('id') == result['turn_id']]
            if len(turns) != 1:
                raise ProviderError('저장된 실행 턴을 확인하지 못했습니다. 새 요청을 보내지 않았습니다.')
            turn = turns[0]
            status = turn.get('status')
            if status == 'inProgress':
                if time.time() - result['observation_started'] > 1800:
                    raise ProviderError('기존 실행이 아직 완료되지 않았습니다. 원래 대화에서 상태를 확인하세요.')
                return
            if status not in ('completed', 'failed', 'interrupted'):
                raise ProviderError('기존 실행의 완료 상태를 확인하지 못했습니다.')
            result['text'] = '\n\n'.join(item.get('text', '') for item in turn.get('items', [])
                if item.get('type') == 'agentMessage')[:500000]
            result['execution_checks'] = [{k: item.get(k) for k in ('id', 'status', 'exitCode', 'durationMs')}
                for item in turn.get('items', []) if item.get('type') == 'commandExecution'][-100:]
            result['phase'] = status
            result['recovery_mode'] = 'saved_turn_read_only'
            result['reason'] = {'completed': '', 'failed': '원래 Codex 실행이 실패했습니다.',
                                'interrupted': '원래 Codex 실행이 중단됐습니다.'}[status]
            with self.store.db(True) as c:
                current = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
                if current['state'] != 'running':
                    return
                self.store.settle(c, current, {'completed': 'completed', 'failed': 'failed',
                                              'interrupted': 'stopped'}[status], result)
            self.event(tid, 'turn.recovered', {'turn_id': result['turn_id'], 'status': status})
        except Exception as exc:
            with self.store.db(True) as c:
                current = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
                if current and current['state'] == 'running':
                    result = json.loads(current['result'])
                    result['reason'] = str(exc)[:2000] if isinstance(exc, ProviderError) else 'Codex 결과 조회에 실패했습니다. 새 요청을 보내지 않았습니다.'
                    self.store.settle(c, current, 'failed', result)

    def expire_approvals(self, tid, all_pending=False):
        with self.lock:
            with self.store.db(True) as c:
                rows = c.execute("SELECT id FROM provider_approvals WHERE task_id=? AND status='pending' AND (? OR expires<?)",
                                 (tid, int(all_pending), time.time())).fetchall()
                for row in rows:
                    c.execute("UPDATE provider_approvals SET status='expired' WHERE id=?", (row['id'],))
            for row in rows:
                pending = self.approvals.pop(row['id'], None)
                if pending:
                    try:
                        pending[0].send({'id': pending[1], 'result': {'decision': 'decline'}})
                    except ProviderError:
                        pass

    def close(self):
        with self.lock:
            for rpc in self.runtimes.values():
                rpc.close()
            self.runtimes.clear()
            self.fresh_targets.clear()
