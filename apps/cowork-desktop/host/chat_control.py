"""Owner-only admission switch for a direct chat worker, across all rooms."""
import json

from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field


class ChatControl(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    revision: int = Field(ge=1)
    paused: bool


def paused(c, aid):
    return c.execute('SELECT 1 FROM chat_pauses WHERE agent_id=?', (aid,)).fetchone() is not None


def _check_chat(c, aid, binding, user, require_orca_owner):
    # Verify ownership locally, even offline. A resume cannot grant access to a
    # provider: the existing admission and dispatch checks still apply.
    provider = binding.get('provider')
    if provider == 'orca':
        require_orca_owner(user)
        if binding.get('orca_session_id'):
            return
    elif provider == 'codex':
        if c.execute("""SELECT 1 FROM external_targets t JOIN connections n ON t.connection_id=n.id
                WHERE t.id=? AND n.id=? AND n.provider='codex' AND n.owner_id=?""",
                (binding.get('target_id'), binding.get('connection_id'), user['id'])).fetchone():
            return
    elif provider == 'claude_code':
        if c.execute("""SELECT 1 FROM claude_targets WHERE id=? AND agent_id=? AND owner_id=?""",
                (binding.get('claude_target_id'), aid, user['id'])).fetchone():
            return
    raise HTTPException(409, '내 Codex, Claude Code 또는 Orca 대화에 직접 연결한 작업자만 설정할 수 있습니다.')


def install(app, store, actor, require_orca_owner):
    with store.db(True) as c:
        c.execute("""CREATE TABLE IF NOT EXISTS chat_pauses(
            agent_id TEXT PRIMARY KEY NOT NULL REFERENCES agents(id) ON DELETE CASCADE)""")

    @app.post('/api/agents/{aid}/chat-control')
    def control(aid: str, body: ChatControl, user=Depends(actor)):
        owner = user['id']
        with store.db(True) as c:
            row = c.execute('SELECT revision,binding FROM agents WHERE id=? AND owner_id=?',
                            (aid, owner)).fetchone()
            if not row:
                raise HTTPException(403, '작업자 소유자만 요청 수신을 설정할 수 있습니다.')
            _check_chat(c, aid, json.loads(row['binding']), user, require_orca_owner)
            revision = row['revision']
            # A lost response may be retried once the original change committed.
            # No stale caller may reverse the current state.
            if paused(c, aid) == body.paused and body.revision in (revision, revision - 1):
                return {'revision': revision, 'paused': body.paused}
            if body.revision != revision:
                raise HTTPException(409, '작업자 설정이 바뀌었습니다. 최신 상태를 다시 확인하세요.')
            if body.paused:
                c.execute('INSERT INTO chat_pauses(agent_id) VALUES(?)', (aid,))
            else:
                c.execute('DELETE FROM chat_pauses WHERE agent_id=?', (aid,))
            c.execute('UPDATE agents SET revision=revision+1 WHERE id=?', (aid,))
            store.audit(c, None, owner, 'agent.chat.paused' if body.paused else 'agent.chat.resumed', aid)
            return {'revision': revision + 1, 'paused': body.paused}
