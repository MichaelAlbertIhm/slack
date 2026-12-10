"""Single-process cowork with local document analysis and an Orca chat adapter."""
from __future__ import annotations
import base64
import hashlib
import hmac
import io
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import threading
import time
from collections import Counter
from contextlib import contextmanager, asynccontextmanager
from typing import Literal
from uuid import uuid4

from fastapi import FastAPI, Request, Response, HTTPException, Depends, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ConfigDict
from PIL import Image
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from orca_bridge import OrcaBridge, OrcaError, task_prompt

ACTIVE = ('queued', 'running', 'stop_requested')
ROOT = Path(__file__).resolve().parent

def uid():
    return uuid4().hex

def fail(code, message):
    raise HTTPException(code, message)

class Input(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)

class Register(Input):
    username: str = Field(min_length=3, max_length=40, pattern=r'^[a-zA-Z0-9_.-]+$')
    name: str = Field(min_length=1, max_length=40)
    password: str = Field(min_length=10, max_length=128)
    invite: str = Field(min_length=1, max_length=128)

class Login(Input):
    username: str = Field(min_length=1, max_length=40)
    password: str = Field(min_length=1, max_length=128)

class Folder(Input):
    path: str = Field(min_length=1, max_length=500)
    mode: Literal['read', 'read_write'] = 'read'

class MCP(Input):
    name: str = Field(min_length=1, max_length=60)
    connection_ref: str = Field(min_length=1, max_length=200)

class EnvRef(Input):
    name: str = Field(pattern=r'^[A-Z_][A-Z0-9_]{0,79}$')
    secret_ref: str = Field(min_length=1, max_length=200)

class AgentSpec(Input):
    persona: str = Field(default='', max_length=6000)
    skills: list[str] = Field(default_factory=list, max_length=30)
    context: str = Field(default='', max_length=12000)
    folders: list[Folder] = Field(default_factory=list, max_length=20)
    mcp: list[MCP] = Field(default_factory=list, max_length=20)
    env_refs: list[EnvRef] = Field(default_factory=list, max_length=30)

class AgentInput(Input):
    name: str = Field(min_length=1, max_length=40)
    role: str = Field(min_length=1, max_length=80)
    avatar: str = Field(default='fox', max_length=2900000)
    shared: bool = False
    spec: AgentSpec = Field(default_factory=AgentSpec)
    revision: int | None = None

class Binding(Input):
    provider: str = Field(default='', max_length=100)
    model: str = Field(default='', max_length=100)
    credential_ref: str = Field(default='', max_length=200)
    orca_session_id: str = Field(default='', max_length=80, pattern=r'^(?:[a-zA-Z0-9-]+)?$')
    revision: int

class MemberInput(Input):
    kind: Literal['human', 'agent']
    participant_id: str

class RoomInput(Input):
    name: str = Field(min_length=1, max_length=80)
    agents: list[str] = Field(default_factory=list, max_length=30)

class ObjectInput(Input):
    kind: Literal['table', 'board', 'computer', 'studio']
    name: str = Field(min_length=1, max_length=80)

class ObjectEdit(Input):
    name: str = Field(min_length=1, max_length=80)
    note: str = Field(default='', max_length=12000)
    revision: int

class TaskInput(Input):
    agent_id: str
    object_id: str
    title: str = Field(min_length=1, max_length=100)
    text: str = Field(min_length=1, max_length=100000)
    client_id: str = Field(min_length=8, max_length=80)

class MessageInput(Input):
    body: str = Field(min_length=1, max_length=6000)
    target_kind: Literal['all', 'human', 'agent'] = 'all'
    target_id: str = Field(default='', max_length=80)
    client_id: str = Field(min_length=8, max_length=80)

def encode(value):
    return json.dumps(value, ensure_ascii=False)

def avatar_safe(value):
    if value in ('human', 'fox', 'owl', 'robot', 'crystal', 'plant'):
        return value
    if not value.startswith('data:') and len(value) <= 12:
        return value
    try:
        prefix, data = value.split(',', 1)
        if prefix not in ('data:image/png;base64', 'data:image/jpeg;base64', 'data:image/webp;base64', 'data:image/gif;base64'):
            raise ValueError()
        raw = base64.b64decode(data, validate=True)
        if len(raw) > 2 * 1024 * 1024:
            raise ValueError()
        with Image.open(io.BytesIO(raw)) as im:
            if im.width * im.height > 16000000:
                raise ValueError()
            im.thumbnail((192, 192))
            out = io.BytesIO()
            im.convert('RGBA').save(out, format='PNG')
        return 'data:image/png;base64,' + base64.b64encode(out.getvalue()).decode()
    except Exception:
        fail(422, '이미지 형식을 확인하세요. PNG/JPEG/WebP/GIF, 최대 2MB입니다.')

class Store:
    def __init__(self, path, orca=None):
        self.path = path
        self.orca = orca or OrcaBridge()
        self.orca_jobs = {}
        self.orca_guard = threading.Lock()
        with self.db() as c:
            c.executescript('''
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT UNIQUE, name TEXT, salt TEXT, password TEXT);
            CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), expires REAL);
            CREATE TABLE IF NOT EXISTS agents(id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id), name TEXT, role TEXT, avatar TEXT, shared INTEGER, spec TEXT, binding TEXT, revision INTEGER DEFAULT 1);
            CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id), name TEXT, created REAL);
            CREATE TABLE IF NOT EXISTS members(room_id TEXT REFERENCES rooms(id), kind TEXT, participant_id TEXT, active INTEGER DEFAULT 1, draining INTEGER DEFAULT 0, PRIMARY KEY(room_id,kind,participant_id));
            CREATE TABLE IF NOT EXISTS objects(id TEXT PRIMARY KEY, room_id TEXT REFERENCES rooms(id), kind TEXT, name TEXT, note TEXT DEFAULT '', revision INTEGER DEFAULT 1, position INTEGER);
            CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, room_id TEXT REFERENCES rooms(id), agent_id TEXT REFERENCES agents(id), object_id TEXT REFERENCES objects(id), requester_id TEXT REFERENCES users(id), owner_id TEXT, title TEXT, body TEXT, state TEXT, processed INTEGER DEFAULT 0, total INTEGER, result TEXT DEFAULT '{}', created REAL, started REAL, updated REAL, ended REAL, client_id TEXT, snapshot TEXT, UNIQUE(requester_id,client_id));
            CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, room_id TEXT REFERENCES rooms(id), seq INTEGER, sender_id TEXT REFERENCES users(id), body TEXT, target_kind TEXT, target_id TEXT, created REAL, client_id TEXT, UNIQUE(room_id,seq), UNIQUE(sender_id,client_id));
            CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, room_id TEXT, actor_id TEXT, action TEXT, target_id TEXT, created REAL);
            CREATE INDEX IF NOT EXISTS task_room ON tasks(room_id,created);
            CREATE INDEX IF NOT EXISTS task_state ON tasks(state,agent_id);
            CREATE INDEX IF NOT EXISTS message_room ON messages(room_id,seq);
            ''')

    @contextmanager
    def db(self, write=False):
        c = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        c.row_factory = sqlite3.Row
        c.execute('PRAGMA foreign_keys=ON')
        try:
            c.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
            yield c
            c.commit()
        except BaseException:
            c.rollback()
            raise
        finally:
            c.close()

    def audit(self, c, room, actor, action, target):
        c.execute('INSERT INTO audit(room_id,actor_id,action,target_id,created) VALUES(?,?,?,?,?)', (room, actor, action, target, time.time()))

    def room(self, c, room, user, admin=False):
        row = c.execute('SELECT * FROM rooms WHERE id=?', (room,)).fetchone()
        member = c.execute("SELECT 1 FROM members WHERE room_id=? AND kind='human' AND participant_id=? AND active=1", (room, user)).fetchone()
        if not row or not member:
            fail(404, '참여 중인 대화방이 아닙니다.')
        if admin and row['owner_id'] != user:
            fail(403, '방 관리자만 참가자를 변경할 수 있습니다.')
        return row

    def add_agent(self, c, room, agent, user):
        a = c.execute('SELECT * FROM agents WHERE id=?', (agent,)).fetchone()
        if not a or (a['owner_id'] != user and not a['shared']):
            fail(403, '소유자가 공유를 허용한 에이전트만 초대할 수 있습니다.')
        m = c.execute("SELECT * FROM members WHERE room_id=? AND kind='agent' AND participant_id=?", (room, agent)).fetchone()
        if m and m['active']:
            return
        c.execute("INSERT INTO members VALUES(?,'agent',?,1,0) ON CONFLICT(room_id,kind,participant_id) DO UPDATE SET active=1,draining=0", (room, agent))

    def settle(self, c, t, state, result=None):
        now = time.time()
        result = result if result is not None else json.loads(t['result'])
        if state == 'stopped' and result.get('engine') == 'orca' and result.get('phase'):
            state = 'detached'
            result['reason'] = '결과 수신을 중지했습니다. Orca 실행은 계속될 수 있으며 Orca에서 직접 중지할 수 있습니다.'
        c.execute('UPDATE tasks SET state=?,ended=?,updated=?,result=? WHERE id=?', (state, now, now, encode(result), t['id']))
        self.audit(c, t['room_id'], 'worker', 'task.' + state, t['id'])

    def recover(self):
        with self.db(True) as c:
            for t in c.execute("SELECT * FROM tasks WHERE state IN ('queued','running','stop_requested')").fetchall():
                result = json.loads(t['result'])
                result['reason'] = '서버 재시작으로 수신이 종료되었습니다. 자동 재실행하지 않습니다.' + (' Orca 실행은 계속될 수 있습니다.' if result.get('engine') == 'orca' else '')
                c.execute("UPDATE tasks SET state='interrupted',ended=updated,result=? WHERE id=?", (encode(result), t['id']))
                self.audit(c, t['room_id'], 'system', 'task.interrupted', t['id'])

    def tick(self):
        with self.orca_guard:
            self.orca_jobs = {tid: thread for tid, thread in self.orca_jobs.items() if thread.is_alive()}
        with self.db(True) as c:
            for t in c.execute("SELECT * FROM tasks WHERE state='stop_requested'").fetchall():
                self.settle(c, t, 'stopped')
            running = {r[0] for r in c.execute("SELECT agent_id FROM tasks WHERE state='running'")}
            for t in c.execute("SELECT * FROM tasks WHERE state='queued' ORDER BY created LIMIT 40").fetchall():
                if t['agent_id'] in running or len(running) >= 12:
                    continue
                m = c.execute("SELECT * FROM members WHERE room_id=? AND kind='agent' AND participant_id=?", (t['room_id'], t['agent_id'])).fetchone()
                if not m or not m['active'] or m['draining']:
                    self.settle(c, t, 'stopped')
                    continue
                running.add(t['agent_id'])
                c.execute("UPDATE tasks SET state='running',started=?,updated=? WHERE id=?", (time.time(), time.time(), t['id']))
            jobs = [dict(r) for r in c.execute("SELECT * FROM tasks WHERE state='running'")]
        for t in jobs:
            if json.loads(t['result']).get('engine') == 'orca':
                with self.orca_guard:
                    old = self.orca_jobs.get(t['id'])
                    if not old or not old.is_alive():
                        thread = threading.Thread(target=self.orca_step, args=(t['id'],), daemon=True)
                        self.orca_jobs[t['id']] = thread
                        thread.start()
                continue
            # Bounded local work outside the transaction. One 500-character chunk per tick.
            chunk = t['body'][t['processed'] * 500:(t['processed'] + 1) * 500]
            stats = json.loads(t['result'])
            words = Counter(stats.get('words', {}))
            words.update(re.findall(r'[\w가-힣]{2,}', chunk.lower()))
            stats['words'] = dict(words.most_common(100))
            stats['characters'] = stats.get('characters', 0) + len(chunk)
            stats['findings'] = stats.get('findings', 0) + len(re.findall(r'TODO|FIXME|확인 필요|미정', chunk, re.I))
            with self.db(True) as c:
                current = c.execute('SELECT * FROM tasks WHERE id=?', (t['id'],)).fetchone()
                # A concurrent stop fences this result before any commit.
                if current['state'] != 'running':
                    if current['state'] == 'stop_requested':
                        self.settle(c, current, 'stopped')
                    continue
                # Fence a stale computation if a second tick already committed this chunk.
                if current['processed'] != t['processed']:
                    continue
                done = t['processed'] + 1
                c.execute('UPDATE tasks SET processed=?,result=?,updated=? WHERE id=?', (done, encode(stats), time.time(), t['id']))
                if done >= t['total']:
                    self.settle(c, current, 'completed', stats)

    def orca_step(self, tid):
        try:
            with self.db(True) as c:
                t = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
                if not t or t['state'] != 'running':
                    return
                t = dict(t)
                result = json.loads(t['result'])
                phase = result.get('phase')
                if not phase:
                    result['phase'] = 'sending'
                    c.execute('UPDATE tasks SET result=?,updated=? WHERE id=?', (encode(result), time.time(), tid))
                elif phase != 'waiting':
                    raise OrcaError('전송 상태가 불확실하여 자동 재전송하지 않습니다.')
            prompt = task_prompt(t)
            session = json.loads(json.loads(t['snapshot'])['binding'])['orca_session_id']
            if not phase:
                result['request_id'] = self.orca.send(session, prompt)
                result['phase'] = 'waiting'
                state = None
            else:
                if time.time() - t['started'] > 1800:
                    raise OrcaError('30분 동안 완료를 확인하지 못했습니다. Orca에서 상태를 확인하세요.')
                receipt = self.orca.wait(result['request_id'])
                result['receipt'] = {k: receipt[k] for k in ('status', 'outcome', 'turn') if k in receipt}
                if receipt.get('status') == 'timed_out':
                    state = None
                elif receipt.get('status') == 'done' and receipt.get('outcome') == 'success':
                    if receipt.get('turn') == 'shared':
                        raise OrcaError('다른 요청과 같은 턴에 합쳐져 이 작업의 응답을 확정하지 못했습니다.')
                    result['text'] = self.orca.reply(session, prompt)
                    result['phase'] = 'completed'
                    state = 'completed'
                else:
                    raise OrcaError('Orca 완료를 확인하지 못했습니다: ' + str(receipt.get('status', 'unknown')))
            with self.db(True) as c:
                current = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
                if current['state'] != 'running':
                    # Preserve a late send receipt, but never publish a late answer.
                    saved = json.loads(current['result'])
                    if result.get('request_id'):
                        saved['request_id'] = result['request_id']
                    c.execute('UPDATE tasks SET result=? WHERE id=?', (encode(saved), tid))
                    return
                c.execute('UPDATE tasks SET result=?,updated=?,processed=? WHERE id=?', (encode(result), time.time(), 1 if state else 0, tid))
                if state:
                    self.settle(c, current, state, result)
        except Exception as exc:
            with self.db(True) as c:
                current = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
                if current and current['state'] == 'running':
                    result = json.loads(current['result'])
                    result['reason'] = str(exc) if isinstance(exc, OrcaError) else 'Orca 연결 처리 중 오류가 발생했습니다.'
                    self.settle(c, current, 'failed', result)


def create_app(data_dir=None, invite=None, worker=True, tick_seconds=.4, origin=None, orca=None, orca_owner=None):
    data = Path(data_dir or os.environ.get('COWORK_DATA', ROOT / 'data'))
    data.mkdir(parents=True, exist_ok=True)
    store = Store(data / 'cowork.sqlite3', orca)
    orca_owner = orca_owner or os.environ.get('COWORK_ORCA_OWNER', '')
    secret_path = data / 'invitation.txt'
    if invite is None:
        if not secret_path.exists():
            secret_path.write_text(secrets.token_urlsafe(24), encoding='utf-8')
        invite = secret_path.read_text(encoding='utf-8').strip()
    stop = threading.Event()
    allowed_origin = origin or os.environ.get('APP_ORIGIN', 'http://127.0.0.1:18780')

    @asynccontextmanager
    async def lifespan(app):
        lock = open(data / 'instance.lock', 'a+b')
        lock.seek(0)
        try:
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            store.recover()
            stop.clear()
            def loop():
                while not stop.wait(tick_seconds):
                    try:
                        store.tick()
                    except Exception:
                        import logging
                        logging.exception('worker tick failed')
            thread = threading.Thread(target=loop, daemon=True)
            if worker:
                thread.start()
            yield
            stop.set()
            if worker:
                thread.join(timeout=10)
            store.recover()
            for job in list(store.orca_jobs.values()):
                job.join(timeout=9)
        finally:
            lock.close()

    app = FastAPI(title='함께 Cowork MVP', lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.store = store
    attempts = {}
    attempts_lock = threading.Lock()

    @app.middleware('http')
    async def guard(request: Request, call_next):
        if request.method not in ('GET', 'HEAD', 'OPTIONS'):
            supplied_origin = request.headers.get('origin')
            if supplied_origin and supplied_origin != allowed_origin:
                return Response('Origin denied', status_code=403)
            if request.headers.get('x-cowork-request') != '1':
                return Response('Request header required', status_code=403)
            try:
                content_length = int(request.headers.get('content-length', '0'))
            except ValueError:
                return Response('Invalid content length', status_code=400)
            if content_length < 0 or content_length > 3200000:
                return Response('Request too large', status_code=413)
        response = await call_next(request)
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        if request.url.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
        return response

    def actor(request: Request):
        token = hashlib.sha256(request.cookies.get('cowork_session', '').encode()).hexdigest()
        with store.db() as c:
            u = c.execute('SELECT u.id,u.username,u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?', (token, time.time())).fetchone()
        if not u:
            fail(401, '로그인이 필요합니다.')
        return dict(u)

    def issue(response, user):
        token = secrets.token_urlsafe(32)
        with store.db(True) as c:
            c.execute('DELETE FROM sessions WHERE expires<?', (time.time(),))
            c.execute('INSERT INTO sessions VALUES(?,?,?)', (hashlib.sha256(token.encode()).hexdigest(), user, time.time() + 86400 * 7))
        response.set_cookie('cowork_session', token, max_age=86400 * 7, httponly=True, secure=allowed_origin.startswith('https:'), samesite='strict')

    def throttle(request):
        key = request.client.host
        with attempts_lock:
            now = time.time()
            values = [v for v in attempts.get(key, []) if now - v < 60]
            if len(values) >= 20:
                fail(429, '잠시 후 다시 시도하세요.')
            attempts[key] = values + [now]

    @app.get('/api/health')
    def health():
        return {'app': 'cowork-mvp', 'version': '0.2.0', 'worker': 'local-document+orca', 'llm_connected': False, 'orca_adapter': True}

    def require_orca_owner(user):
        if not orca_owner or user['username'] != orca_owner:
            fail(403, '서버의 COWORK_ORCA_OWNER로 지정된 계정만 Orca 대화를 조회하고 연결할 수 있습니다.')

    @app.get('/api/orca/sessions')
    def orca_sessions(user=Depends(actor)):
        require_orca_owner(user)
        try:
            return {'sessions': store.orca.sessions()}
        except OrcaError as exc:
            fail(503, str(exc))

    @app.post('/api/register')
    def register(body: Register, request: Request, response: Response):
        throttle(request)
        if not hmac.compare_digest(body.invite, invite):
            fail(403, '참가 코드를 확인하세요.')
        salt = secrets.token_hex(16)
        password = hashlib.scrypt(body.password.encode(), salt=salt.encode(), n=16384, r=8, p=1).hex()
        user = uid()
        try:
            with store.db(True) as c:
                c.execute('INSERT INTO users VALUES(?,?,?,?,?)', (user, body.username.lower(), body.name, salt, password))
        except sqlite3.IntegrityError:
            fail(409, '이미 사용 중인 아이디입니다.')
        issue(response, user)
        return {'id': user}

    @app.post('/api/login')
    def login(body: Login, request: Request, response: Response):
        throttle(request)
        with store.db() as c:
            u = c.execute('SELECT * FROM users WHERE username=?', (body.username.lower(),)).fetchone()
        hashed = hashlib.scrypt(body.password.encode(), salt=(u['salt'] if u else 'dummy').encode(), n=16384, r=8, p=1).hex()
        if not u or not hmac.compare_digest(hashed, u['password']):
            fail(401, '아이디 또는 비밀번호를 확인하세요.')
        issue(response, u['id'])
        return {'id': u['id']}

    @app.post('/api/logout')
    def logout(request: Request, response: Response, user=Depends(actor)):
        with store.db(True) as c:
            c.execute('DELETE FROM sessions WHERE token=?', (hashlib.sha256(request.cookies['cowork_session'].encode()).hexdigest(),))
        response.delete_cookie('cowork_session')
        return {'ok': True}

    def agent_view(row, user, detail=False):
        a = dict(row)
        a['spec'] = json.loads(a['spec'])
        a['binding'] = json.loads(a['binding'])
        a['capability_status'] = 'orca' if a['binding'].get('provider') == 'orca' and a['binding'].get('orca_session_id') else 'configured_only'
        if a['owner_id'] != user:
            a['spec'] = {'skills': a['spec']['skills'], 'persona': a['spec']['persona']}
            a['binding'] = {'connected': False}
        return a

    @app.get('/api/state')
    def state(user=Depends(actor)):
        with store.db() as c:
            rooms = [dict(r) for r in c.execute("SELECT r.* FROM rooms r JOIN members m ON m.room_id=r.id WHERE m.kind='human' AND m.participant_id=? AND m.active=1 ORDER BY r.created", (user['id'],))]
            agents = [agent_view(r, user['id']) for r in c.execute('SELECT a.*,u.name owner_name FROM agents a JOIN users u ON u.id=a.owner_id WHERE a.shared=1 OR a.owner_id=? ORDER BY a.name', (user['id'],))]
            humans = [dict(r) for r in c.execute('SELECT id,name FROM users ORDER BY name')]
        return {'me': user, 'rooms': rooms, 'agents': agents, 'humans': humans, 'can_connect_orca': user['username'] == orca_owner}

    @app.post('/api/agents')
    def create_agent(body: AgentInput, user=Depends(actor)):
        aid = uid()
        avatar = avatar_safe(body.avatar)
        if any(len(s) > 500 for s in body.spec.skills):
            fail(422, '스킬 설명은 각각 500자 이내로 작성하세요.')
        with store.db(True) as c:
            c.execute('INSERT INTO agents(id,owner_id,name,role,avatar,shared,spec,binding) VALUES(?,?,?,?,?,?,?,?)', (aid, user['id'], body.name, body.role, avatar, body.shared, body.spec.model_dump_json(), '{}'))
            store.audit(c, None, user['id'], 'agent.created', aid)
        return {'id': aid}

    @app.put('/api/agents/{aid}')
    def edit_agent(aid: str, body: AgentInput, user=Depends(actor)):
        avatar = avatar_safe(body.avatar)
        if any(len(s) > 500 for s in body.spec.skills):
            fail(422, '스킬 설명은 각각 500자 이내로 작성하세요.')
        with store.db(True) as c:
            a = c.execute('SELECT * FROM agents WHERE id=? AND owner_id=?', (aid, user['id'])).fetchone()
            if not a:
                fail(403, '프로필은 소유자만 수정할 수 있습니다.')
            if a['revision'] != body.revision:
                fail(409, '다른 곳에서 변경되었습니다. 다시 열어 주세요.')
            c.execute('UPDATE agents SET name=?,role=?,avatar=?,shared=?,spec=?,revision=revision+1 WHERE id=?', (body.name, body.role, avatar, body.shared, body.spec.model_dump_json(), aid))
            store.audit(c, None, user['id'], 'agent.edited', aid)
        return {'ok': True}

    @app.put('/api/agents/{aid}/binding')
    def binding(aid: str, body: Binding, user=Depends(actor)):
        connected = body.provider == 'orca'
        if connected:
            require_orca_owner(user)
            try:
                sessions = store.orca.sessions()
            except OrcaError as exc:
                fail(503, str(exc))
            if not any(s['orcaSessionId'] == body.orca_session_id for s in sessions):
                fail(422, '현재 호스트의 Orca 대화를 선택해 주세요.')
        with store.db(True) as c:
            a = c.execute('SELECT * FROM agents WHERE id=? AND owner_id=?', (aid, user['id'])).fetchone()
            if not a:
                fail(403, '소유자만 LLM 연결 설정을 변경할 수 있습니다.')
            if a['revision'] != body.revision:
                fail(409, '프로필을 다시 열어 주세요.')
            if c.execute("SELECT 1 FROM tasks WHERE agent_id=? AND state IN ('queued','running','stop_requested')", (aid,)).fetchone():
                fail(409, '진행 중인 작업이 끝난 뒤 연결을 변경해 주세요.')
            if connected:
                for row in c.execute('SELECT id,binding FROM agents WHERE id!=?', (aid,)):
                    if json.loads(row['binding']).get('orca_session_id') == body.orca_session_id:
                        fail(409, '이 Orca 대화는 이미 다른 프로필에 연결되어 있습니다.')
            value = body.model_dump(exclude={'revision'}) | {'connected': connected}
            c.execute('UPDATE agents SET binding=?,revision=revision+1 WHERE id=?', (encode(value), aid))
            store.audit(c, None, user['id'], 'agent.binding.changed', aid)
        return {'ok': True, 'connected': connected}

    @app.post('/api/rooms')
    def create_room(body: RoomInput, user=Depends(actor)):
        rid = uid()
        with store.db(True) as c:
            c.execute('INSERT INTO rooms VALUES(?,?,?,?)', (rid, user['id'], body.name, time.time()))
            c.execute("INSERT INTO members VALUES(?,'human',?,1,0)", (rid, user['id']))
            for aid in set(body.agents):
                store.add_agent(c, rid, aid, user['id'])
            for n, (kind, name) in enumerate([('table', '협업 테이블'), ('board', '화이트보드'), ('computer', '검색 컴퓨터'), ('studio', '작업실')]):
                c.execute('INSERT INTO objects(id,room_id,kind,name,position) VALUES(?,?,?,?,?)', (uid(), rid, kind, name, n))
            store.audit(c, rid, user['id'], 'room.created', rid)
        return {'id': rid}

    def message_rows(c, rid, after=0, limit=100, newest=False):
        # Addressed channel messages are visible to all current room members, not DMs.
        order = 'DESC' if newest else 'ASC'
        rows = [dict(r) for r in c.execute(f'''SELECT m.*,u.name sender_name,
            CASE m.target_kind WHEN 'all' THEN '모두'
              WHEN 'human' THEN COALESCE(h.name,'이전 참가자')
              WHEN 'agent' THEN COALESCE(a.name,'이전 에이전트') END target_name
            FROM messages m JOIN users u ON u.id=m.sender_id
            LEFT JOIN users h ON m.target_kind='human' AND h.id=m.target_id
            LEFT JOIN agents a ON m.target_kind='agent' AND a.id=m.target_id
            WHERE m.room_id=? AND m.seq>? ORDER BY m.seq {order} LIMIT ?''', (rid, after, limit))]
        return rows[::-1] if newest else rows

    @app.get('/api/rooms/{rid}/messages')
    def get_messages(rid: str, after: int = Query(default=0, ge=0),
                     limit: int = Query(default=100, ge=1, le=200), user=Depends(actor)):
        with store.db() as c:
            store.room(c, rid, user['id'])
            latest = c.execute('SELECT COALESCE(MAX(seq),0) FROM messages WHERE room_id=?', (rid,)).fetchone()[0]
            if after > latest:
                fail(409, '메시지 커서가 현재 방의 마지막 순서보다 큽니다. 방을 다시 열어 주세요.')
            messages = message_rows(c, rid, after, limit)
        next_seq = messages[-1]['seq'] if messages else after
        return {'messages': messages, 'next_seq': next_seq, 'latest_seq': latest,
                'has_more': next_seq < latest, 'server_time': time.time()}

    @app.get('/api/rooms/{rid}')
    def get_room(rid: str, include_messages: bool = True, user=Depends(actor)):
        with store.db() as c:
            room = dict(store.room(c, rid, user['id']))
            members = []
            for m in c.execute('SELECT * FROM members WHERE room_id=? AND active=1', (rid,)):
                if m['kind'] == 'agent':
                    a = c.execute('SELECT a.*,u.name owner_name FROM agents a JOIN users u ON u.id=a.owner_id WHERE a.id=?', (m['participant_id'],)).fetchone()
                    participant = agent_view(a, user['id'])
                else:
                    participant = dict(c.execute('SELECT id,name FROM users WHERE id=?', (m['participant_id'],)).fetchone()) | {'avatar': 'human', 'role': '방 관리자' if room['owner_id'] == m['participant_id'] else '협업 참여자'}
                members.append(dict(m) | {'profile': participant})
            tasks = []
            for t in c.execute('SELECT t.*,u.name requester_name FROM tasks t JOIN users u ON u.id=t.requester_id WHERE room_id=? ORDER BY created DESC LIMIT 100', (rid,)):
                d = dict(t)
                d.pop('body')
                snap = json.loads(d.pop('snapshot'))
                d['agent_name'] = snap['name']
                d['owner_name'] = snap['owner_name']
                d['result'] = json.loads(d['result'])
                d['can_stop'] = user['id'] in (d['requester_id'], d['owner_id'], room['owner_id'])
                d['elapsed_seconds'] = round(max(0, (d['ended'] or time.time()) - d['created']), 1)
                d['active_seconds'] = round(max(0, (d['ended'] or time.time()) - d['started']), 1) if d['started'] else 0
                tasks.append(d)
            messages = message_rows(c, rid, newest=True) if include_messages else []
            latest_message_seq = c.execute('SELECT COALESCE(MAX(seq),0) FROM messages WHERE room_id=?', (rid,)).fetchone()[0]
            objects = [dict(r) for r in c.execute('SELECT * FROM objects WHERE room_id=? ORDER BY position', (rid,))]
            audit = [dict(r) for r in c.execute('SELECT * FROM audit WHERE room_id=? ORDER BY id DESC LIMIT 30', (rid,))]
        return {'room': room, 'members': members, 'objects': objects, 'tasks': tasks,
                'messages': messages, 'message_cursor': messages[-1]['seq'] if messages else 0,
                'latest_message_seq': latest_message_seq, 'audit': audit, 'server_time': time.time()}

    @app.post('/api/rooms/{rid}/members')
    def add_member(rid: str, body: MemberInput, user=Depends(actor)):
        with store.db(True) as c:
            store.room(c, rid, user['id'], True)
            if body.kind == 'agent':
                store.add_agent(c, rid, body.participant_id, user['id'])
            else:
                if not c.execute('SELECT 1 FROM users WHERE id=?', (body.participant_id,)).fetchone():
                    fail(404, '참가자를 찾을 수 없습니다.')
                c.execute("INSERT INTO members VALUES(?,'human',?,1,0) ON CONFLICT(room_id,kind,participant_id) DO UPDATE SET active=1", (rid, body.participant_id))
            store.audit(c, rid, user['id'], 'member.added', body.participant_id)
        return {'ok': True}

    @app.post('/api/rooms/{rid}/agents/{aid}/drain')
    def drain(rid: str, aid: str, user=Depends(actor)):
        with store.db(True) as c:
            room = store.room(c, rid, user['id'])
            a = c.execute('SELECT * FROM agents WHERE id=?', (aid,)).fetchone()
            if not a or user['id'] not in (a['owner_id'], room['owner_id']):
                fail(403, '에이전트 소유자 또는 방 관리자가 중지할 수 있습니다.')
            m = c.execute("SELECT * FROM members WHERE room_id=? AND kind='agent' AND participant_id=? AND active=1", (rid, aid)).fetchone()
            if not m:
                fail(404, '현재 방의 참가자가 아닙니다.')
            c.execute("UPDATE members SET draining=1 WHERE room_id=? AND kind='agent' AND participant_id=?", (rid, aid))
            for t in c.execute("SELECT * FROM tasks WHERE room_id=? AND agent_id=? AND state IN ('queued','running')", (rid, aid)).fetchall():
                if t['state'] == 'queued':
                    store.settle(c, t, 'stopped')
                else:
                    c.execute("UPDATE tasks SET state='stop_requested',updated=? WHERE id=?", (time.time(), t['id']))
            store.audit(c, rid, user['id'], 'member.drain_requested', aid)
        return {'ok': True, 'message': '신규 작업을 차단했습니다. 실행 중인 작업의 정리를 기다립니다.'}

    @app.post('/api/rooms/{rid}/agents/{aid}/ready')
    def ready(rid: str, aid: str, user=Depends(actor)):
        with store.db(True) as c:
            store.room(c, rid, user['id'], True)
            if not c.execute("SELECT 1 FROM members WHERE room_id=? AND kind='agent' AND participant_id=? AND active=1", (rid, aid)).fetchone():
                fail(404, '현재 방의 참가자가 아닙니다.')
            if c.execute("SELECT 1 FROM tasks WHERE room_id=? AND agent_id=? AND state IN ('queued','running','stop_requested')", (rid, aid)).fetchone():
                fail(409, '진행 중인 작업의 종료를 기다려 주세요.')
            c.execute("UPDATE members SET draining=0 WHERE room_id=? AND kind='agent' AND participant_id=? AND active=1", (rid, aid))
            store.audit(c, rid, user['id'], 'member.ready', aid)
        return {'ok': True}

    @app.delete('/api/rooms/{rid}/members/{kind}/{pid}')
    def remove(rid: str, kind: Literal['human', 'agent'], pid: str, user=Depends(actor)):
        with store.db(True) as c:
            room = store.room(c, rid, user['id'], True)
            if kind == 'human' and pid == room['owner_id']:
                fail(409, '방 관리자는 제외할 수 없습니다.')
            if kind == 'agent' and c.execute("SELECT 1 FROM tasks WHERE room_id=? AND agent_id=? AND state IN ('queued','running','stop_requested')", (rid, pid)).fetchone():
                fail(409, '작업 중입니다. 중지하고 정리가 끝난 뒤 제외하세요.')
            member = c.execute('SELECT active FROM members WHERE room_id=? AND kind=? AND participant_id=?', (rid, kind, pid)).fetchone()
            if not member:
                fail(404, '현재 방의 참가자가 아닙니다.')
            if not member['active']:
                return {'ok': True}
            c.execute('UPDATE members SET active=0 WHERE room_id=? AND kind=? AND participant_id=?', (rid, kind, pid))
            store.audit(c, rid, user['id'], 'member.removed', pid)
        return {'ok': True}

    @app.post('/api/rooms/{rid}/objects')
    def create_object(rid: str, body: ObjectInput, user=Depends(actor)):
        oid = uid()
        with store.db(True) as c:
            store.room(c, rid, user['id'])
            count = c.execute('SELECT count(*) FROM objects WHERE room_id=?', (rid,)).fetchone()[0]
            if count >= 20:
                fail(409, '작업 공간은 방마다 20개까지 만들 수 있습니다.')
            c.execute('INSERT INTO objects(id,room_id,kind,name,position) VALUES(?,?,?,?,?)', (oid, rid, body.kind, body.name, count))
            store.audit(c, rid, user['id'], 'object.created', oid)
        return {'id': oid}

    @app.put('/api/rooms/{rid}/objects/{oid}')
    def edit_object(rid: str, oid: str, body: ObjectEdit, user=Depends(actor)):
        with store.db(True) as c:
            store.room(c, rid, user['id'])
            updated = c.execute('UPDATE objects SET name=?,note=?,revision=revision+1 WHERE id=? AND room_id=? AND revision=?', (body.name, body.note, oid, rid, body.revision)).rowcount
            if not updated:
                fail(409, '다른 참가자가 수정했습니다. 다시 열어 주세요.')
            store.audit(c, rid, user['id'], 'object.edited', oid)
        return {'ok': True}

    @app.post('/api/rooms/{rid}/tasks')
    def task(rid: str, body: TaskInput, user=Depends(actor)):
        tid = uid()
        with store.db(True) as c:
            store.room(c, rid, user['id'])
            old = c.execute('SELECT * FROM tasks WHERE requester_id=? AND client_id=?', (user['id'], body.client_id)).fetchone()
            if old:
                if any(old[k] != v for k, v in {'room_id': rid, 'agent_id': body.agent_id, 'object_id': body.object_id, 'title': body.title, 'body': body.text}.items()):
                    fail(409, '같은 요청 ID에 다른 내용을 보낼 수 없습니다.')
                return {'id': old['id']}
            m = c.execute("SELECT * FROM members WHERE room_id=? AND kind='agent' AND participant_id=? AND active=1", (rid, body.agent_id)).fetchone()
            if not m or m['draining']:
                fail(409, '에이전트가 없거나 작업 수신을 중지했습니다.')
            obj = c.execute('SELECT * FROM objects WHERE id=? AND room_id=?', (body.object_id, rid)).fetchone()
            if not obj or obj['kind'] not in ('table', 'studio'):
                fail(409, '로컬 문서 검토는 협업 테이블 또는 작업실에서 실행할 수 있습니다.')
            a = c.execute('SELECT a.*,u.name owner_name FROM agents a JOIN users u ON u.id=a.owner_id WHERE a.id=?', (body.agent_id,)).fetchone()
            if a['owner_id'] != user['id'] and not a['shared']:
                fail(403, '소유자가 다른 참가자의 작업 요청을 허용하지 않았습니다.')
            if c.execute("SELECT count(*) FROM tasks WHERE state IN ('queued','running','stop_requested')").fetchone()[0] >= 100:
                fail(409, '작업 대기열이 가득 찼습니다.')
            now = time.time()
            execution = json.loads(a['binding'])
            is_orca = execution.get('provider') == 'orca' and execution.get('orca_session_id')
            if is_orca:
                owner = c.execute('SELECT username FROM users WHERE id=?', (a['owner_id'],)).fetchone()
                if not orca_owner or owner['username'] != orca_owner:
                    fail(403, '현재 서버에서 이 Orca 연결을 사용할 수 없습니다.')
                probe = {'id': tid, 'snapshot': encode(dict(a)), 'title': body.title, 'body': body.text}
                if len(task_prompt(probe).encode('utf-16-le')) // 2 > 24000:
                    fail(422, 'Orca 요청과 프로필 맥락을 합쳐 24,000자 이내로 줄여 주세요.')
            c.execute('INSERT INTO tasks(id,room_id,agent_id,object_id,requester_id,owner_id,title,body,state,total,created,updated,client_id,snapshot) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', (tid, rid, body.agent_id, body.object_id, user['id'], a['owner_id'], body.title, body.text, 'queued', (len(body.text)+499)//500, now, now, body.client_id, encode(dict(a))))
            if is_orca:
                c.execute('UPDATE tasks SET total=1,result=? WHERE id=?', (encode({'engine': 'orca'}), tid))
            store.audit(c, rid, user['id'], 'task.requested', tid)
        return {'id': tid}

    @app.post('/api/tasks/{tid}/stop')
    def stop_task(tid: str, user=Depends(actor)):
        with store.db(True) as c:
            t = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
            if not t:
                fail(404, '작업을 찾을 수 없습니다.')
            room = store.room(c, t['room_id'], user['id'])
            if user['id'] not in (t['requester_id'], t['owner_id'], room['owner_id']):
                fail(403, '요청자·소유자·방 관리자만 중지할 수 있습니다.')
            if t['state'] == 'queued':
                store.settle(c, t, 'stopped')
            elif t['state'] == 'running':
                c.execute("UPDATE tasks SET state='stop_requested',updated=? WHERE id=?", (time.time(), tid))
            store.audit(c, t['room_id'], user['id'], 'task.stop_requested', tid)
        return {'ok': True}

    @app.post('/api/rooms/{rid}/messages')
    def message(rid: str, body: MessageInput, user=Depends(actor)):
        if body.target_kind == 'all' and body.target_id:
            fail(422, '전체 메시지에는 개별 수신자를 지정할 수 없습니다.')
        if body.target_kind != 'all' and not body.target_id:
            fail(422, '현재 방의 수신자를 선택하세요.')
        with store.db(True) as c:
            store.room(c, rid, user['id'])
            old = c.execute('SELECT * FROM messages WHERE sender_id=? AND client_id=?', (user['id'], body.client_id)).fetchone()
            if old:
                if any(old[k] != v for k, v in {'room_id': rid, 'body': body.body, 'target_kind': body.target_kind, 'target_id': body.target_id}.items()):
                    fail(409, '같은 메시지 ID에 다른 내용을 보낼 수 없습니다.')
                return {'id': old['id'], 'seq': old['seq']}
            if body.target_kind != 'all' and not c.execute('SELECT 1 FROM members WHERE room_id=? AND kind=? AND participant_id=? AND active=1', (rid, body.target_kind, body.target_id)).fetchone():
                fail(422, '현재 방의 수신자를 선택하세요.')
            seq = c.execute('SELECT COALESCE(MAX(seq),0)+1 FROM messages WHERE room_id=?', (rid,)).fetchone()[0]
            mid = uid()
            c.execute('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?)', (mid, rid, seq, user['id'], body.body, body.target_kind, body.target_id, time.time(), body.client_id))
        return {'id': mid, 'seq': seq}

    app.mount('/static', StaticFiles(directory=ROOT / 'static'), name='static')

    @app.get('/')
    def index():
        return FileResponse(ROOT / 'static/index.html')

    return app

if __name__ == '__main__':
    import uvicorn
    uvicorn.run(create_app(), host='127.0.0.1', port=int(os.environ.get('PORT', '18780')), proxy_headers=False, access_log=False)
