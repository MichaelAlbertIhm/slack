"""Dorka-owned Claude Code sign-ins and chats. Never enumerate the PC's sessions."""
import hashlib
import json
from pathlib import Path
import threading
import time
from typing import Literal
from uuid import uuid4

from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from claude_cli import ClaudeCLI
from connections import ProviderError
from orca_bridge import task_prompt


class Deploy(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    client_id: str = Field(pattern=r'^[A-Za-z0-9-]{8,80}$')
    target_id: str = Field(default='', pattern=r'^(?:[a-f0-9]{32})?$')
    name: str = Field(default='', max_length=40)
    title: str = Field(default='', max_length=80)
    model: Literal['', 'sonnet', 'opus', 'haiku'] = ''


def binding_for(target, model):
    return {'provider': 'claude_code', 'claude_target_id': target, 'model': model, 'connected': True}


class ClaudeAccounts:
    def __init__(self, app, store, actor, data):
        self.store = store
        self.data = Path(data).resolve()
        self.cli = ClaudeCLI()
        self.closed = threading.Event()
        self.locks = {}
        with store.db(True) as c:
            c.execute('''CREATE TABLE IF NOT EXISTS claude_accounts(
                owner_id TEXT PRIMARY KEY REFERENCES users(id), identity_hash TEXT NOT NULL,
                connected INTEGER NOT NULL DEFAULT 0, reauth_pending INTEGER NOT NULL DEFAULT 0)''')
            if 'reauth_pending' not in {r['name'] for r in c.execute('PRAGMA table_info(claude_accounts)')}:
                c.execute('ALTER TABLE claude_accounts ADD COLUMN reauth_pending INTEGER NOT NULL DEFAULT 0')
            c.execute('''CREATE TABLE IF NOT EXISTS claude_targets(
                id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES claude_accounts(owner_id),
                agent_id TEXT UNIQUE NOT NULL REFERENCES agents(id), title TEXT NOT NULL, model TEXT NOT NULL,
                session_id TEXT UNIQUE NOT NULL, state TEXT NOT NULL DEFAULT 'new',
                current_task_id TEXT UNIQUE REFERENCES tasks(id), created REAL NOT NULL)''')
            c.execute('CREATE INDEX IF NOT EXISTS claude_owner ON claude_targets(owner_id,created)')
            # Claude may retain the input in a resumed conversation after the
            # host deletes task_files. Keep the room boundary independently.
            c.execute('''CREATE TABLE IF NOT EXISTS claude_file_rooms(
                target_id TEXT PRIMARY KEY REFERENCES claude_targets(id),
                room_id TEXT NOT NULL REFERENCES rooms(id), session_digest TEXT NOT NULL)''')
            # A submitted turn can change the external transcript even if the
            # host never received its answer. Recovery must not resume it.
            c.execute("""CREATE TRIGGER IF NOT EXISTS claude_settled AFTER UPDATE OF state ON tasks
                WHEN NEW.state NOT IN ('queued','running','stop_requested')
                BEGIN
                    UPDATE claude_targets SET current_task_id=NULL,
                        state=CASE WHEN NEW.state='completed' AND state='busy' THEN 'ready' ELSE 'blocked' END
                    WHERE current_task_id=NEW.id;
                END""")
            c.execute("""CREATE TRIGGER IF NOT EXISTS claude_unbound AFTER UPDATE OF binding ON agents
                WHEN OLD.binding<>NEW.binding
                BEGIN UPDATE claude_targets SET state='blocked' WHERE agent_id=OLD.id; END""")

        @app.post('/api/claude/login')
        def login(user=Depends(actor)):
            return self.refresh(user['id'], login=True)

        @app.post('/api/claude/refresh')
        def refresh(user=Depends(actor)):
            return self.refresh(user['id'])

        @app.post('/api/claude/reauth')
        def reauth(user=Depends(actor)):
            owner = user['id']
            with self._lock(owner):
                if self.closed.is_set():
                    raise ProviderError('Claude Code 연결을 종료하고 있습니다.')
                # Serialize the stop check and the admission barrier with enqueue.
                # The barrier survives restarts and a failed login launcher.
                with store.db(True) as c:
                    account = c.execute('SELECT identity_hash FROM claude_accounts WHERE owner_id=?',
                                        (owner,)).fetchone()
                    if not account or not account['identity_hash']:
                        raise HTTPException(409, '먼저 Claude Code 계정을 연결하세요.')
                    if c.execute("""SELECT 1 FROM claude_targets t JOIN tasks j ON j.agent_id=t.agent_id
                            WHERE t.owner_id=? AND j.state IN ('queued','running','stop_requested') LIMIT 1""",
                            (owner,)).fetchone():
                        raise HTTPException(409, '진행 중인 Claude 작업이 끝난 뒤 다시 로그인하세요.')
                    c.execute('UPDATE claude_accounts SET connected=0,reauth_pending=1 WHERE owner_id=?', (owner,))
                try:
                    home, _ = self._paths(owner)
                    if not self.cli.login_pending(home):
                        self.cli.login(home)
                except Exception:
                    raise ProviderError('Claude Code 로그인을 시작할 수 없습니다. 다시 시도하세요.') from None
                return {'status': 'login_required', 'account': {}, 'targets': []}

        @app.post('/api/rooms/{rid}/claude/deploy')
        def deploy(rid: str, body: Deploy, user=Depends(actor)):
            owner = user['id']
            payload = json.dumps({'room_id': rid, **body.model_dump(exclude={'client_id'})}, sort_keys=True)

            def previous(c):
                store.room(c, rid, owner, True)
                return store.connections.operation(c, owner, 'claude_deploy', body.client_id, payload)

            # Do not hold a SQLite writer lock across a CLI call.
            with self._lock(owner):
                with store.db() as c:
                    prior = previous(c)
                    if prior:
                        return prior
                if not body.target_id and not (body.name and body.title):
                    raise HTTPException(422, '작업자 이름과 Claude 대화 제목을 입력하세요.')
                if not self._verify(owner):
                    raise HTTPException(409, '먼저 Claude Code 계정에 로그인하세요.')
                with store.db(True) as c:
                    prior = previous(c)
                    if prior:
                        return prior
                    target = body.target_id
                    if target:
                        row = self._target(c, target, owner)
                        if c.execute("""SELECT 1 FROM tasks WHERE agent_id=?
                                AND state IN ('queued','running','stop_requested')""", (row['agent_id'],)).fetchone():
                            raise HTTPException(409, '진행 중인 Claude 요청이 끝난 뒤 다시 시도하세요.')
                        if body.model and body.model != row['model']:
                            raise HTTPException(409, '기존 Claude 대화의 모델은 변경할 수 없습니다.')
                        aid = row['agent_id']
                    else:
                        target, aid = uuid4().hex, uuid4().hex
                        spec = dict(persona='', skills=[], context='', folders=[], mcp=[], env_refs=[])
                        c.execute("""INSERT INTO agents(id,owner_id,name,role,avatar,shared,spec,binding,character_id)
                            VALUES(?,?,?,'Claude Code','fox',0,?,?,'noah')""",
                            (aid, owner, body.name, json.dumps(spec), json.dumps(binding_for(target, body.model))))
                        c.execute("""INSERT INTO claude_targets(id,owner_id,agent_id,title,model,session_id,created)
                            VALUES(?,?,?,?,?,?,?)""",
                            (target, owner, aid, body.title, body.model, str(uuid4()), time.time()))
                        store.audit(c, rid, owner, 'agent.created', aid)
                    store.add_agent(c, rid, aid, owner)
                    store.audit(c, rid, owner, 'agent.placed', aid)
                    receipt = {'id': aid, 'room_id': rid, 'target_id': target}
                    store.connections.record_operation(c, owner, 'claude_deploy', body.client_id, payload, receipt)
                    return receipt

    def _lock(self, owner):
        return self.locks.setdefault(owner, threading.Lock())

    def _paths(self, owner):
        base = self.data / 'claude_code' / hashlib.sha256(owner.encode()).hexdigest()
        home, cwd = base / 'home', base / 'workspace'
        for folder in (base.parent, base, home, cwd):
            if folder.resolve() != folder:
                raise ProviderError('Claude Code의 전용 폴더를 확인하세요.')
            folder.mkdir(mode=0o700, exist_ok=True)
        return home, cwd

    def _verify(self, owner, *, confirm_reauth=False):
        """Pin the first authenticated identity. A plan change is not a new user."""
        if self.closed.is_set():
            raise ProviderError('Claude Code 연결을 종료하고 있습니다.')
        with self.store.db() as c:
            pending = c.execute('SELECT 1 FROM claude_accounts WHERE owner_id=? AND reauth_pending=1',
                                (owner,)).fetchone()
        if pending and not confirm_reauth:
            raise ProviderError('처음 연결한 계정으로 로그인한 뒤 계정을 확인하세요.')
        try:
            home, _ = self._paths(owner)
            if pending and self.cli.login_pending(home):
                return {}
            account = self.cli.status(home)
            email = account.get('email', '')
            if account and (account.get('type') != 'claudeai' or not isinstance(email, str)
                            or not email.strip() or not email.isprintable()):
                raise ProviderError('Claude.ai 계정 정보를 확인할 수 없습니다.')
        except Exception:
            with self.store.db(True) as c:
                c.execute('UPDATE claude_accounts SET connected=0 WHERE owner_id=?', (owner,))
            raise ProviderError('Claude Code 설치와 계정 상태를 확인하세요.') from None
        key = hashlib.sha256(email.strip().casefold().encode()).hexdigest() if account else ''
        with self.store.db(True) as c:
            prior = c.execute('SELECT identity_hash,reauth_pending FROM claude_accounts WHERE owner_id=?', (owner,)).fetchone()
            changed = bool(prior and key and key != prior['identity_hash'])
            if prior:
                if prior['reauth_pending'] and not (pending and confirm_reauth):
                    raise ProviderError('처음 연결한 계정으로 로그인한 뒤 계정을 확인하세요.')
                connected = bool(key and not changed)
                c.execute('UPDATE claude_accounts SET connected=?,reauth_pending=? WHERE owner_id=?',
                          (connected, prior['reauth_pending'] and not connected, owner))
            elif key:
                c.execute('INSERT INTO claude_accounts(owner_id,identity_hash,connected) VALUES(?,?,1)', (owner, key))
        if changed:
            raise ProviderError('Claude Code 계정이 바뀌었습니다. 처음 연결한 계정으로 로그인하세요.')
        return account

    def refresh(self, owner, login=False):
        with self._lock(owner):
            account = self._verify(owner, confirm_reauth=not login)
            if not account:
                if login:
                    self.cli.login(self._paths(owner)[0])
                return {'status': 'login_required', 'account': {}, 'targets': []}
            with self.store.db() as c:
                rows = c.execute("""SELECT t.id,t.title,t.agent_id,a.revision,t.model,f.room_id,
                    CASE WHEN t.state='blocked' THEN 'blocked' WHEN EXISTS (
                        SELECT 1 FROM tasks j WHERE j.agent_id=t.agent_id
                        AND j.state IN ('queued','running','stop_requested')) THEN 'busy'
                        ELSE t.state END AS state
                    FROM claude_targets t JOIN agents a ON a.id=t.agent_id AND a.owner_id=t.owner_id
                    LEFT JOIN claude_file_rooms f ON f.target_id=t.id
                    WHERE t.owner_id=? ORDER BY t.created DESC,t.id""", (owner,)).fetchall()
            safe = {k: account[k] for k in ('email', 'planType') if isinstance(account.get(k), str)}
            targets = [{k: v for k, v in dict(r).items() if v is not None} for r in rows]
            return {'status': 'connected', 'account': safe, 'targets': targets}

    def title(self, c, agent_id, owner_id):
        row = c.execute('SELECT title FROM claude_targets WHERE agent_id=? AND owner_id=?',
                        (agent_id, owner_id)).fetchone()
        return row['title'] if row else ''

    @staticmethod
    def _target(c, target, owner, *, dispatch=False):
        row = c.execute("""SELECT t.*,a.binding,u.connected,u.reauth_pending FROM claude_targets t
            JOIN agents a ON a.id=t.agent_id AND a.owner_id=t.owner_id
            JOIN claude_accounts u ON u.owner_id=t.owner_id
            WHERE t.id=? AND t.owner_id=?""", (target, owner)).fetchone()
        # A previous refresh may have invalidated a queued login. The worker
        # still reserves its session, then verifies the live identity before use.
        if not row or row['reauth_pending'] or (not dispatch and not row['connected']):
            raise HTTPException(409, '내 Claude Code 계정과 대화를 다시 확인하세요.')
        if row['state'] == 'blocked' or json.loads(row['binding']) != binding_for(target, row['model']):
            raise HTTPException(409, '이 대화는 재개할 수 없습니다. 새 Claude 대화를 만드세요.')
        if row['state'] == 'busy':
            raise HTTPException(409, '진행 중인 Claude 요청이 끝난 뒤 다시 시도하세요.')
        return row

    @staticmethod
    def check_room(c, agent, room, *, require_pin=False):
        # The general placement and room creation routes also reach this guard.
        if c.execute("""SELECT 1 FROM claude_targets t JOIN claude_accounts u ON u.owner_id=t.owner_id
                WHERE t.agent_id=? AND u.reauth_pending=1""", (agent,)).fetchone():
            raise HTTPException(409, 'Claude Code 계정 확인을 마친 뒤 다시 시도하세요.')
        pin = c.execute("""SELECT f.room_id,f.session_digest,t.session_id FROM claude_targets t
            JOIN claude_file_rooms f ON f.target_id=t.id WHERE t.agent_id=?""", (agent,)).fetchone()
        if not pin and not require_pin:
            return
        if not pin or pin['room_id'] != room or pin['session_digest'] != hashlib.sha256(pin['session_id'].encode()).hexdigest():
            raise HTTPException(409, '첨부가 있는 대화는 원래 작업실에서만 쓸 수 있습니다. 새 Claude 대화를 만드세요.')

    def pin_files(self, c, agent, owner, rid):
        row = self.admit(c, agent, {'id': owner}, rid=rid)
        # Inactive memberships count too. Removing a participant cannot
        # erase the history of a previously shared conversation.
        if c.execute("""SELECT 1 FROM members WHERE kind='agent' AND participant_id=? AND room_id<>?
                UNION ALL SELECT 1 FROM tasks WHERE agent_id=? AND room_id<>? LIMIT 1""",
                (agent['id'], rid, agent['id'], rid)).fetchone():
            raise HTTPException(409, '여러 작업실에 배치한 대화입니다. 첨부하려면 새 Claude 대화를 만드세요.')
        digest = hashlib.sha256(row['session_id'].encode()).hexdigest()
        c.execute("""INSERT INTO claude_file_rooms(target_id,room_id,session_digest) VALUES(?,?,?)
            ON CONFLICT(target_id) DO NOTHING""", (row['id'], rid, digest))

    def admit(self, c, a, user, *, rid, dispatch=False):
        if a['owner_id'] != user['id']:
            raise HTTPException(403, 'Claude Code 연결 소유자만 요청할 수 있습니다.')
        binding = json.loads(a['binding'])
        target = binding.get('claude_target_id')
        row = self._target(c, target, user['id'], dispatch=dispatch)
        if row['agent_id'] != a['id'] or json.loads(row['binding']) != binding:
            raise HTTPException(409, 'Claude 작업자 연결이 변경되었습니다.')
        self.check_room(c, a['id'], rid, require_pin=dispatch and bool(a.get('file_ids')))
        a['input_route'] = {'service': 'claude_code', 'account': 'Claude Code', 'thread': row['title']}
        return row

    def run(self, tid):
        result = {'engine': 'claude_code', 'phase': 'running'}
        dispatched = False

        def stopped():
            if self.closed.is_set():
                return True
            with self.store.db() as c:
                return not c.execute("""SELECT 1 FROM tasks j JOIN claude_targets t ON t.current_task_id=j.id
                    JOIN claude_accounts u ON u.owner_id=t.owner_id AND u.connected=1
                    JOIN members m ON m.room_id=j.room_id AND m.participant_id=t.owner_id AND m.kind='human'
                    JOIN members a ON a.room_id=j.room_id AND a.participant_id=t.agent_id AND a.kind='agent'
                    WHERE j.id=? AND j.state='running' AND t.state='busy' AND m.active=1 AND a.active=1
                    AND t.session_id=? AND t.agent_id=j.agent_id AND j.room_id=? AND t.owner_id=j.requester_id
                    AND j.owner_id=t.owner_id""", (tid, row['session_id'], task['room_id'])).fetchone()

        try:
            with self.store.db(True) as c:
                task = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
                if not task or task['state'] != 'running':
                    return
                if c.execute('SELECT 1 FROM claude_targets WHERE current_task_id=?', (tid,)).fetchone():
                    return
                owner = task['requester_id']
                self.store.room(c, task['room_id'], owner)
                agent = json.loads(task['snapshot'])
                if task['owner_id'] != owner or task['agent_id'] != agent['id']:
                    raise ProviderError('연결 소유자가 다릅니다.')
                row = self.admit(c, agent, {'id': owner}, rid=task['room_id'], dispatch=True)
                # Reserve the session before the first irreversible call.
                c.execute("UPDATE claude_targets SET current_task_id=?,state='busy' WHERE id=?", (tid, row['id']))
            with self._lock(owner):
                account = self._verify(owner)
                home, cwd = self._paths(owner)
            if not account or stopped():
                raise ProviderError('Claude 요청을 시작할 수 없습니다.')
            with self.store.db() as c:
                self.check_room(c, agent['id'], task['room_id'], require_pin=bool(agent.get('file_ids')))
                prompt, images = self.store.files.inputs(c, task, task_prompt(task))
            if images or stopped():
                raise ProviderError('Claude 첨부 또는 연결을 다시 확인하세요.')
            dispatched = True
            reply = self.cli.turn(home, cwd, row['session_id'], row['state']=='new', prompt, stopped,
                                  account, model=row['model'])
            if not isinstance(reply.get('text'), str) or not reply['text'].strip() or stopped():
                raise ProviderError('응답 완료를 확인할 수 없습니다.')
            result.update(phase='completed', text=reply['text'])
            if isinstance(reply.get('model'), str):
                result['model'] = reply['model']
            total = (reply.get('usage') or {}).get('totalTokens')
            if type(total) is int and 0 <= total < 2**53:
                result['usage'] = {'totalTokens': total}
        except Exception:
            result = {'engine': 'claude_code', 'phase': 'failed',
                      'reason': 'Claude Code 계정과 대화를 확인하세요. 자동 재전송하지 않습니다.'}
        with self.store.db(True) as c:
            current = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
            if not current or current['state'] not in ('running','stop_requested'):
                return
            if current['state'] == 'stop_requested':
                state = 'detached' if dispatched else 'stopped'
                result = {'engine': 'claude_code', 'phase': state,
                          'reason': '수신을 중지했습니다. Claude 실행이 계속될 수 있습니다.' if dispatched else '전송을 중지했습니다.'}
            else:
                state = result['phase']
            self.store.settle(c, current, state, result)

    def close(self):
        self.closed.set()
        self.cli.close()
