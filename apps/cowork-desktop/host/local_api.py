"""Owner-scoped model endpoints, secrets remain DPAPI-encrypted in SQLite."""
import base64
import ctypes
import hashlib
from ctypes import wintypes
import json
import os
import secrets
import time
import threading
from urllib.parse import urlsplit

import requests
import provider_api as vendor
from fastapi import Depends, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from orca_bridge import task_prompt


def protect(value, decrypt=False):
    if not value:
        return ''
    if os.name != 'nt':
        raise HTTPException(503, 'API 키 보관은 현재 Windows에서 지원합니다.')
    class Blob(ctypes.Structure):
        _fields_ = [('size', wintypes.DWORD), ('data', ctypes.POINTER(ctypes.c_byte))]
    raw = base64.b64decode(value) if decrypt else value.encode('utf-8')
    buf = ctypes.create_string_buffer(raw)
    source = Blob(len(raw), ctypes.cast(buf, ctypes.POINTER(ctypes.c_byte)))
    target = Blob()
    api = ctypes.windll.crypt32.CryptUnprotectData if decrypt else ctypes.windll.crypt32.CryptProtectData
    if not api(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(target)):
        raise HTTPException(503, '이 Windows 계정에서 API 키를 열거나 저장할 수 없습니다.')
    try:
        result = ctypes.string_at(target.data, target.size)
        return result.decode('utf-8') if decrypt else base64.b64encode(result).decode('ascii')
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.cast(target.data, ctypes.c_void_p))


class Config(BaseModel):
    api_kind: str = vendor.COMPAT
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=80)
    base_url: str = Field(min_length=1, max_length=1000)
    api_key: str = Field(default='', max_length=4096)
    clear_key: bool = False
    models: list[str] = Field(default_factory=list, max_length=200)
    revision: int = 0
    client_id: str = Field(default='', pattern=r'^(?:[a-zA-Z0-9-]{8,80})?$')


class CheckInput(BaseModel):
    revision: int | None = None


class Probe(CheckInput):
    model: str = Field(min_length=1, max_length=200)


def validate(body):
    vendor.endpoint(body.api_kind,body.base_url.rstrip('/'))
    if body.api_kind!=vendor.COMPAT:
        if body.clear_key:
            raise HTTPException(422,'공식 API는 키가 필요합니다. 키를 교체하거나 연결을 삭제하세요.')
        for model in body.models:
            vendor.model_id(body.api_kind,model)
    if body.clear_key and body.api_key:
        raise HTTPException(422, '키 입력과 삭제 중 하나만 선택하세요.')
    u = urlsplit(body.base_url)
    if u.scheme not in ('http', 'https') or not u.hostname or u.username or u.password or u.query or u.fragment:
        raise HTTPException(422, 'HTTP(S) 기본 URL을 입력하세요. 키·쿼리·로그인 정보는 URL에 넣지 마세요.')
    try:
        u.port
    except ValueError:
        raise HTTPException(422, 'URL 포트를 확인하세요.') from None
    if any(not m or len(m) > 200 or any(ord(ch) < 32 for ch in m) for m in body.models):
        raise HTTPException(422, '모델 ID는 1~200자의 한 줄로 입력하세요.')
    if any(ord(ch) < 33 or ord(ch) > 126 for ch in body.api_key):
        raise HTTPException(422, 'API 키 형식을 확인하세요.')
    return body.base_url.rstrip('/'), list(dict.fromkeys(body.models))


class LocalAPI:
    def __init__(self, app, store, actor):
        self.store = store
        @app.exception_handler(RequestValidationError)
        async def validation_error(request, exc):
            if request.url.path.startswith('/api/local-api'):
                return JSONResponse(status_code=422, content={'detail':'연결 설정의 필드 형식·길이를 확인하세요.'})
            return await request_validation_exception_handler(request, exc)
        with store.db(True) as c:
            c.execute('''CREATE TABLE IF NOT EXISTS local_api_connections(
                id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id), name TEXT NOT NULL,
                base_url TEXT NOT NULL, secret TEXT NOT NULL DEFAULT '', models TEXT NOT NULL DEFAULT '[]',
                revision INTEGER NOT NULL DEFAULT 1, created REAL NOT NULL)''')
            if 'api_kind' not in [r[1] for r in c.execute('PRAGMA table_info(local_api_connections)')]:
                c.execute("ALTER TABLE local_api_connections ADD COLUMN api_kind TEXT NOT NULL DEFAULT 'openai_compatible'")
            c.execute("""CREATE TABLE IF NOT EXISTS local_api_checks(
                connection_id TEXT PRIMARY KEY REFERENCES local_api_connections(id),
                id TEXT NOT NULL, revision INTEGER NOT NULL, kind TEXT NOT NULL, model TEXT NOT NULL,
                status TEXT NOT NULL, result TEXT NOT NULL, created REAL NOT NULL, finished REAL)""")
            c.execute("UPDATE local_api_checks SET status='interrupted',result=?,finished=? WHERE status='running'",
                      (json.dumps({'message':'앱 재시작으로 확인이 중단되었습니다. 다시 확인하세요.'}),time.time()))


        @app.get('/api/local-api')
        def listing(user=Depends(actor)):
            return {'connections': self.list(user['id'])}

        @app.post('/api/local-api')
        def create(body: Config, user=Depends(actor)):
            url, models = validate(body)
            cid = secrets.token_hex(16)
            if body.api_kind!=vendor.COMPAT and not body.api_key:
                raise HTTPException(422,'API 키를 입력하세요.')
            encrypted = protect(body.api_key)
            with store.db(True) as c:
                # Never retain request bodies, plaintext keys or key digests in the receipt table.
                owner = user['id']
                fields = [body.name,url,models]
                if body.api_kind!=vendor.COMPAT:
                    fields.append(body.api_kind)
                intent = hashlib.sha256(json.dumps(fields).encode()).hexdigest()
                prior = store.connections.operation(c, owner, 'local_create', body.client_id, intent)
                if prior:
                    saved = self.row(c, prior['id'], owner)
                    if saved['revision'] != 1 or not secrets.compare_digest(protect(saved['secret'], True), body.api_key):
                        raise HTTPException(409, '이미 처리한 연결입니다. 저장된 설정을 확인하세요.')
                    return prior
                c.execute('''INSERT INTO local_api_connections
                    (id,owner_id,name,base_url,secret,models,revision,created,api_kind) VALUES(?,?,?,?,?,?,1,?,?)''',
                    (cid,user['id'],body.name,url,encrypted,json.dumps(models),time.time(),body.api_kind))
                receipt = {'id': cid, 'message': '연결 설정을 저장했습니다.'}
                store.connections.record_operation(c, owner, 'local_create', body.client_id, intent, receipt)
            return receipt

        @app.put('/api/local-api/{cid}')
        def update(cid: str, body: Config, user=Depends(actor)):
            url, models = validate(body)
            with store.db(True) as c:
                old = self.row(c, cid, user['id'])
                self.idle(c, cid)
                if old['api_kind']!=body.api_kind:
                    raise HTTPException(409,'API 제공자는 바꿀 수 없습니다. 새 연결을 만드세요.')
                if old['revision'] != body.revision:
                    raise HTTPException(409, '설정이 변경되었습니다. 다시 열어 주세요.')
                # A blank field preserves the key, but never carries it to another endpoint.
                if old['base_url'] != url and old['secret'] and not (body.api_key or body.clear_key):
                    raise HTTPException(409, 'URL 변경 시 키를 다시 입력하거나 키 없음을 선택하세요.')
                secret = '' if body.clear_key else protect(body.api_key) if body.api_key else old['secret']
                c.execute('UPDATE local_api_connections SET name=?,base_url=?,secret=?,models=?,revision=revision+1 WHERE id=?',
                          (body.name, url, secret, json.dumps(models), cid))
                for a in c.execute('SELECT id,binding FROM agents WHERE owner_id=?', (user['id'],)).fetchall():
                    binding = json.loads(a['binding'])
                    if binding.get('connection_id') == cid and binding.get('provider') == 'local_api':
                        if binding.get('model') in json.loads(old['models']) and binding.get('model') not in models:
                            raise HTTPException(409, '작업자에 연결된 모델입니다. 다른 모델로 연결한 뒤 제외하세요.')
                        c.execute('UPDATE agents SET revision=revision+1 WHERE id=?', (a['id'],))
            return {'id': cid, 'message': '연결 설정을 갱신했습니다.'}

        @app.delete('/api/local-api/{cid}')
        def delete(cid: str, user=Depends(actor)):
            with store.db(True) as c:
                self.row(c, cid, user['id'])
                self.idle(c, cid)
                for a in c.execute('SELECT binding FROM agents'):
                    if json.loads(a['binding']).get('connection_id') == cid:
                        raise HTTPException(409, '작업자의 모델 연결을 먼저 해제하세요.')
                if c.execute("SELECT 1 FROM local_api_checks WHERE connection_id=? AND status='running'",(cid,)).fetchone():
                    raise HTTPException(409,'연결 확인이 끝난 뒤 삭제하세요.')
                c.execute('DELETE FROM local_api_checks WHERE connection_id=?',(cid,))
                c.execute('DELETE FROM local_api_connections WHERE id=?', (cid,))
            return {'ok': True}

        @app.post('/api/local-api/{cid}/models')
        def models(cid: str, body: CheckInput | None = None, user=Depends(actor)):
            return self.start_check(cid,user['id'],'models','',body.revision if body else None)

        @app.post('/api/local-api/{cid}/test')
        def test(cid: str, body: Probe, user=Depends(actor)):
            return self.start_check(cid,user['id'],'test',body.model,body.revision)

    def start_check(self,cid,owner,kind,model,revision=None):
        with self.store.db(True) as c:
            row=self.row(c,cid,owner)
            if revision is not None and revision!=row['revision']:
                raise HTTPException(409,'API 설정이 바뀌었습니다. 다시 확인하세요.')
            if kind=='test':
                self.model(row,model)
            previous=c.execute('SELECT * FROM local_api_checks WHERE connection_id=?',(cid,)).fetchone()
            if previous and previous['status']=='running':
                if (previous['revision'],previous['kind'],previous['model'])==(row['revision'],kind,model):
                    return {'id':previous['id'],'status':'running','message':'연결 확인을 실행 중입니다.'}
                raise HTTPException(409,'이 연결을 확인 중입니다. 완료 후 다시 시도하세요.')
            if c.execute("SELECT count(*) FROM local_api_checks WHERE status='running'").fetchone()[0]>=4:
                raise HTTPException(409,'동시 연결 확인 한도에 도달했습니다. 잠시 후 다시 시도하세요.')
            jid=secrets.token_hex(16)
            c.execute('INSERT OR REPLACE INTO local_api_checks VALUES(?,?,?,?,?,?,?,?,NULL)',
                      (cid,jid,row['revision'],kind,model,'running','{}',time.time()))
        threading.Thread(target=self.check,args=(row,jid,kind,model),daemon=True).start()
        return {'id':jid,'status':'running','message':'연결 확인 중… 다른 작업을 계속할 수 있습니다.'}

    def check(self,row,jid,kind,model):
        try:
            if kind=='models':
                found=vendor.catalog(row['api_kind'],lambda path:self.call(row,'GET',path))
                if not found:
                    raise HTTPException(422,'모델 목록이 비어 있습니다. 모델 ID를 직접 등록할 수 있습니다.')
                result={'models':found,'message':f'모델 {len(found)}개를 조회했습니다. 선택 후 저장하세요.'}
            else:
                path,payload=vendor.request(row['api_kind'],model,'Reply with OK only.',[],False)
                data=self.call(row,'POST',path,payload)
                try:
                    answer=vendor.answer(row['api_kind'],data)
                    if not isinstance(answer,str) or not answer.strip():
                        raise ValueError()
                except (KeyError,IndexError,TypeError,ValueError):
                    raise HTTPException(502,'응답 텍스트를 확인하지 못했습니다.') from None
                result={'ok':True,'message':'모델 응답을 확인했습니다.'}
            status='completed'
        except Exception as exc:
            status='failed'
            result={'message':exc.detail if isinstance(exc,HTTPException) else '연결 확인에 실패했습니다.'}
        with self.store.db(True) as c:
            current=c.execute('SELECT revision FROM local_api_connections WHERE id=?',(row['id'],)).fetchone()
            if not current or current['revision']!=row['revision']:
                status='obsolete';result={'message':'설정이 변경되어 이전 확인 결과를 적용하지 않았습니다.'}
            c.execute("UPDATE local_api_checks SET status=?,result=?,finished=? WHERE connection_id=? AND id=? AND status='running'",
                (status,json.dumps(result,ensure_ascii=False),time.time(),row['id'],jid))

    def list(self, owner):
        with self.store.db() as c:
            rows = [dict(r) for r in c.execute('SELECT id,name,base_url,api_kind,models,revision,length(secret)>0 has_key FROM local_api_connections WHERE owner_id=? ORDER BY created', (owner,))]
            checks = {r['connection_id']:dict(r) for r in c.execute('SELECT k.* FROM local_api_checks k JOIN local_api_connections n ON n.id=k.connection_id WHERE n.owner_id=?',(owner,))}
        for r in rows:
            r['models'] = json.loads(r['models'])
            check=checks.get(r['id'])
            if check:
                check['result']=json.loads(check['result'])
                check['current']=check['revision']==r['revision']
            r['check']=check
        return rows

    def row(self, c, cid, owner):
        row = c.execute('SELECT * FROM local_api_connections WHERE id=? AND owner_id=?', (cid, owner)).fetchone()
        if not row:
            raise HTTPException(403, '내 계정의 API 연결을 선택하세요.')
        return dict(row)

    def get(self, cid, owner):
        with self.store.db() as c:
            return self.row(c, cid, owner)

    def model(self, row, model):
        if model not in json.loads(row['models']):
            raise HTTPException(422, '연결에 등록된 모델을 선택하세요.')

    def binding(self, c, binding, owner):
        row = self.row(c, binding.get('connection_id', ''), owner)
        self.model(row, binding.get('model', ''))
        return row

    def idle(self, c, cid):
        for t in c.execute("SELECT snapshot FROM tasks WHERE state IN ('queued','running','stop_requested')"):
            if json.loads(json.loads(t['snapshot'])['binding']).get('connection_id') == cid:
                raise HTTPException(409, '진행 중인 작업이 끝난 뒤 연결을 변경하세요.')

    def call(self, row, method, path, body=None, consume=None):
        session = requests.Session()
        session.trust_env = False
        headers = {'Content-Type': 'application/json'}
        vendor.endpoint(row['api_kind'],row['base_url'])
        headers.update(vendor.auth(row['api_kind'],protect(row['secret'],True) if row['secret'] else ''))
        try:
            with session.request(method, row['base_url'] + path, headers=headers, json=body,
                                 timeout=(8, 90), allow_redirects=False, stream=True) as response:
                if not 200 <= response.status_code < 300:
                    raise HTTPException(502, f'API 응답 오류 ({response.status_code}). URL·키·모델을 확인하세요.')
                if consume:
                    return consume(response)
                raw = bytearray()
                for chunk in response.iter_content(8192):
                    raw.extend(chunk)
                    if len(raw) > 2_000_000:
                        raise HTTPException(502, 'API 응답 크기 제한을 초과했습니다.')
                value = json.loads(raw)
                if not isinstance(value, dict):
                    raise ValueError()
                return value
        except (requests.RequestException, ValueError):
            raise HTTPException(502, 'API 연결 또는 응답을 확인할 수 없습니다. URL과 서버 상태를 확인하세요.') from None
        finally:
            session.close()

    def run(self, tid):
        result = {'engine': 'local_api', 'text': '', 'activity': 'working', 'phase': 'running'}
        try:
            with self.store.db() as c:
                t = dict(c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone())
                if t['state'] != 'running':
                    return
                binding = json.loads(json.loads(t['snapshot'])['binding'])
                row = self.binding(c, binding, t['owner_id'])
                kind=row['api_kind']
                if kind!=vendor.COMPAT and t['owner_id']!=t['requester_id']:
                    raise HTTPException(403,'외부 API는 연결 소유자만 실행할 수 있습니다.')
                prompt,images = self.store.files.inputs(c,t,task_prompt(t))
                path,payload=vendor.request(kind,binding['model'],prompt,images)

            def consume(response):
                completed = False
                native=vendor.NativeStream(kind) if kind!=vendor.COMPAT else None
                deadline = time.monotonic() + 300
                def lines():
                    pending = bytearray()
                    total = 0
                    for chunk in response.iter_content(chunk_size=1):
                        total += len(chunk)
                        pending.extend(chunk)
                        if total > 2_000_000 or time.monotonic() > deadline:
                            raise HTTPException(502, '모델 응답 한도를 초과했습니다.')
                        # HTTP chunks need not line up with SSE boundaries. Decode
                        # only after assembling a line, including split UTF-8.
                        if b'\n' in chunk:
                            lines = pending.split(b'\n')
                            pending = lines.pop()
                            for line in lines:
                                if len(line) > 262144:
                                    raise HTTPException(502, '모델 응답 한도를 초과했습니다.')
                                yield bytes(line).rstrip(b'\r')
                        if len(pending) > 262144:
                            raise HTTPException(502, '모델 응답 한도를 초과했습니다.')
                    if pending:
                        yield bytes(pending)
                for raw in lines():
                    with self.store.db() as c:
                        state = c.execute('SELECT state FROM tasks WHERE id=?', (tid,)).fetchone()[0]
                    if state != 'running':
                        return False
                    if not raw.startswith(b'data:'):
                        continue
                    payload = raw[5:].strip()
                    if payload == b'[DONE]':
                        if not native:
                            completed = True
                        break
                    packet = json.loads(payload)
                    if native:
                        completed=native.update(packet,result)
                        if result['text']:
                            with self.store.db(True) as c:
                                c.execute("UPDATE tasks SET result=?,updated=? WHERE id=? AND state='running'",
                                    (json.dumps(result,ensure_ascii=False),time.time(),tid))
                        if completed and kind=='anthropic':
                            break
                        continue
                    if 'error' in packet:
                        raise HTTPException(502, '모델이 생성 오류를 반환했습니다.')
                    for choice in packet.get('choices', []):
                        if choice.get('index', 0) != 0:
                            continue
                        delta = choice.get('delta', {})
                        if delta.get('tool_calls'):
                            raise HTTPException(502, '이 연결은 텍스트 응답용입니다. 도구 실행 요청은 지원하지 않습니다.')
                        content = delta.get('content')
                        if isinstance(content, str):
                            result['text'] = (result['text'] + content)[:200000]
                            result['activity'] = 'speaking'
                        if choice.get('finish_reason') == 'stop':
                            completed = True
                        elif choice.get('finish_reason'):
                            raise HTTPException(502, '모델 출력이 정상 완료되지 않았습니다.')
                    usage = packet.get('usage') or {}
                    if all(type(usage.get(k)) is int and usage[k] >= 0 for k in ('prompt_tokens', 'completion_tokens', 'total_tokens')):
                        result['usage'] = dict(zip(('inputTokens','outputTokens','totalTokens'),
                            (usage[k] for k in ('prompt_tokens','completion_tokens','total_tokens'))))
                    with self.store.db(True) as c:
                        c.execute("UPDATE tasks SET result=?,updated=? WHERE id=? AND state='running'",
                                  (json.dumps(result, ensure_ascii=False), time.time(), tid))
                return completed and bool(result['text'].strip())

            complete = self.call(row,'POST',path,payload,consume)
            with self.store.db(True) as c:
                current = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
                if current['state'] == 'running':
                    result['phase'] = 'completed' if complete else 'incomplete'
                    if not complete:
                        result['reason'] = '응답 완료를 확인하지 못했습니다. 자동 재전송하지 않습니다.'
                    self.store.settle(c, current, 'completed' if complete else 'failed', result)
        except Exception as exc:
            with self.store.db(True) as c:
                current = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
                if current and current['state'] == 'running':
                    result['reason'] = exc.detail if isinstance(exc, HTTPException) else 'API 응답 처리 중 오류가 발생했습니다.'
                    self.store.settle(c, current, 'failed', result)
