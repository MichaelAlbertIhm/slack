"""Place a worker for a chat exposed by this PC's Orca bridge."""
import hashlib
import json
import re
from uuid import uuid4

from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from connections import ProviderError
from orca_bridge import OrcaError


class Deployment(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    client_id: str = Field(pattern=r'^[a-zA-Z0-9-]{8,80}$')
    orca_session_id: str = Field(pattern=r'^[a-zA-Z0-9-]{1,80}$')
    expected_agent: str | None = Field(default=None, min_length=1, max_length=160)
    name: str = Field(min_length=1, max_length=40)
    agent_id: str = Field(default='', max_length=64)
    revision: int | None = Field(default=None, ge=0, strict=True)


class _SessionConflict(OrcaError):
    pass


def check_session(bridge, session_id, agent='') -> dict:
    """Resolve the exact chat again before placement or dispatch, without reading messages."""
    if not isinstance(session_id, str) or not re.fullmatch(r'[a-zA-Z0-9-]{1,80}', session_id):
        raise _SessionConflict('Orca 대화를 다시 선택하세요.')
    try:
        sessions = bridge.sessions()
    except (AttributeError, KeyError, TypeError, ValueError, OSError, RuntimeError) as exc:
        raise OrcaError('Orca 대화 목록을 확인할 수 없습니다.') from exc
    if not isinstance(sessions, list) or not all(isinstance(s, dict) for s in sessions):
        raise OrcaError('Orca 대화 목록을 확인할 수 없습니다.')
    matches = [s for s in sessions if s.get('orcaSessionId') == session_id]
    if len(matches) != 1:
        raise _SessionConflict('Orca에서 해당 대화 한 건을 확인할 수 없습니다. 목록을 새로고침하세요.')
    session = matches[0]
    current = session.get('agent')
    if not isinstance(current, str) or not current.strip() or (agent and agent != current):
        raise _SessionConflict('Orca 대화의 에이전트를 다시 확인하세요.')
    state = session.get('state')
    if not isinstance(state, str) or not state.strip():
        raise _SessionConflict('Orca 대화의 상태를 확인할 수 없습니다.')
    status = re.sub(r'[\s_-]+', '', state.casefold())
    if status in {'working', 'running', 'busy', 'queued', 'pending', 'starting', 'streaming',
                  'processing', 'inprogress', 'waiting', 'waitingforapproval', 'awaitingapproval',
                  'stopping', 'cancelling', 'canceling', 'stoprequested'}:
        raise _SessionConflict('Orca 대화에 진행 중인 요청이 있습니다. 완료 후 다시 시도하세요.')
    if status in {'error', 'errored', 'failed', 'failure', 'unavailable', 'offline',
                  'disconnected', 'blocked', 'closed', 'deleted', 'expired', 'archived'}:
        raise _SessionConflict('현재 사용할 수 없는 Orca 대화입니다. Orca에서 상태를 확인하세요.')
    return session


def _existing_worker(c, owner, body):
    # A session cannot be reassigned here, even from a different worker owned by the caller.
    rows = c.execute("""SELECT id, owner_id, revision, binding FROM agents
                        WHERE json_extract(binding, '$.orca_session_id')=?""",
                     (body.orca_session_id,)).fetchall()
    if not rows and not body.agent_id and body.revision is None:
        return None
    if len(rows) != 1 or rows[0]['owner_id'] != owner or rows[0]['id'] != body.agent_id:
        raise HTTPException(409, '해당 Orca 대화에 연결된 내 작업자를 다시 선택하세요.')
    worker = rows[0]
    binding = json.loads(worker['binding'])
    if binding.get('provider') != 'orca' or worker['revision'] != body.revision:
        raise HTTPException(409, '작업자 연결 또는 버전이 변경되었습니다. 다시 선택하세요.')
    return binding


def install(app, store, actor, require_orca_owner):
    @app.post('/api/rooms/{rid}/orca/deploy')
    def deploy(rid: str, body: Deployment, user=Depends(actor)):
        require_orca_owner(user)
        owner = user['id']
        # Keep the original intent hash for callers that don't send a picker hint.
        fields = body.model_dump(exclude={'client_id', 'expected_agent'})
        if not body.agent_id and body.expected_agent is not None:
            fields['expected_agent'] = body.expected_agent
        intent = json.dumps([rid, fields], sort_keys=True)
        fingerprint = hashlib.sha256(intent.encode()).hexdigest()

        def previous(c):
            store.room(c, rid, owner, admin=True)
            try:
                return store.connections.operation(c, owner, 'orca_deploy', body.client_id, fingerprint)
            except ProviderError as exc:
                raise HTTPException(409, '같은 배치 요청 ID로 다른 설정을 보낼 수 없습니다.') from exc

        # A receipt replay must work even when Orca is offline. Never hold SQLite's
        # writer lock across a potentially slow CLI session listing.
        with store.db() as c:
            prior = previous(c)
            if prior is not None:
                return prior
            existing = _existing_worker(c, owner, body)
        expected = existing.get('chat_agent', '') if existing else body.expected_agent or ''
        try:
            session = check_session(store.orca, body.orca_session_id, expected)
        except _SessionConflict as exc:
            raise HTTPException(409, str(exc)) from exc
        except OrcaError as exc:
            raise HTTPException(503, '이 PC의 Orca 대화 목록을 확인할 수 없습니다.') from exc

        with store.db(True) as c:
            prior = previous(c)
            if prior is not None:
                return prior
            binding = _existing_worker(c, owner, body)
            aid = body.agent_id
            if binding is None:
                aid = uuid4().hex
                title = session.get('title')
                binding = {'provider': 'orca', 'orca_session_id': body.orca_session_id,
                           'connected': True, 'owner_only': True,
                           'chat_title': title[:160] if isinstance(title, str) else '',
                           'chat_agent': session['agent']}
                spec = {'persona': '', 'skills': [], 'context': '', 'folders': [], 'mcp': [], 'env_refs': []}
                c.execute("""INSERT INTO agents(id,owner_id,name,role,avatar,shared,spec,binding,character_id)
                             VALUES(?,?,?,'Orca 대화','fox',0,?,?,'sora')""",
                          (aid, owner, body.name, json.dumps(spec), json.dumps(binding, ensure_ascii=False)))
                store.audit(c, rid, owner, 'agent.created', aid)
                store.audit(c, rid, owner, 'agent.binding.changed', aid)
            elif binding != existing:
                raise HTTPException(409, 'Orca 연결이 변경되었습니다. 다시 확인하세요.')
            store.add_agent(c, rid, aid, owner)
            store.audit(c, rid, owner, 'member.added', aid)
            receipt = {'id': aid, 'room_id': rid}
            store.connections.record_operation(c, owner, 'orca_deploy', body.client_id, fingerprint, receipt)
            return receipt
