"""Private per-user, per-room drafts; never shared through room messages or audit."""
import json
import time

from task_files import FileRef
from fastapi import Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator


class RunModel(BaseModel):
    """Pinned to one worker on one revision of an owned local API."""
    model_config = ConfigDict(extra='forbid')
    agent_id: str = Field(min_length=1, max_length=64)
    agent_revision: int = Field(ge=1, strict=True)
    connection_id: str = Field(min_length=1, max_length=64)
    connection_revision: int = Field(ge=1, strict=True)
    model: str = Field(min_length=1, max_length=200)


class CodexModel(BaseModel):
    """Unlike local API overrides, these options change subsequent turns."""
    model_config = ConfigDict(extra='forbid')
    agent_id: str = Field(min_length=1,max_length=64)
    agent_revision: int = Field(ge=1,strict=True)
    connection_id: str = Field(min_length=1,max_length=64)
    target_id: str = Field(min_length=1,max_length=64)
    model: str = Field(min_length=1,max_length=200)
    effort: str = Field(default='',max_length=20)


class Content(BaseModel):
    inactive_recipient: str | None = Field(default=None, max_length=64)
    files_for: str | None = Field(default=None, max_length=64)
    files: list[FileRef] | None = Field(default=None,max_length=4)
    run_model: RunModel | CodexModel | None = None
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=False)
    text: str = Field(default='', max_length=32000)
    mode: bool = False
    recipient: str = Field(default='', max_length=64)
    reviewer: str = Field(default='', max_length=64)
    moderator: str = Field(default='', max_length=64)
    source_message: str = Field(default='', max_length=64)
    source_task: str = Field(default='', max_length=64)
    history_chat_id: str = Field(default='', max_length=64)
    history_version: str = Field(default='', max_length=32)
    selection_start: int = Field(default=0, ge=0, le=128000)
    selection_end: int = Field(default=0, ge=0, le=128000)
    reversed: bool = False
    scroll: float = Field(default=0, ge=0, le=1000000, allow_inf_nan=False)

    @model_validator(mode='after')
    def selection_boundaries(self):
        raw = self.text.encode('utf-8')
        if not 0 <= self.selection_start <= self.selection_end <= len(raw):
            raise ValueError('Selection is outside the draft')
        try:
            raw[:self.selection_start].decode('utf-8')
            raw[:self.selection_end].decode('utf-8')
        except UnicodeDecodeError as exc:
            raise ValueError('Selection must be on UTF-8 boundaries') from exc
        return self


class Save(BaseModel):
    model_config = ConfigDict(extra='forbid')
    owner_id: str = Field(min_length=1, max_length=64)
    revision: int = Field(ge=0)
    content: Content


class DraftChanged(Exception):
    pass


class Drafts:
    def __init__(self, app, store, actor):
        self.store = store
        with store.db(True) as c:
            c.execute('''CREATE TABLE IF NOT EXISTS private_drafts(
                user_id TEXT NOT NULL REFERENCES users(id),
                room_id TEXT NOT NULL REFERENCES rooms(id),
                content TEXT NOT NULL, revision INTEGER NOT NULL, updated REAL NOT NULL,
                PRIMARY KEY(user_id,room_id))''')

        @app.exception_handler(DraftChanged)
        async def changed(request, exc):
            return JSONResponse({'detail':'다른 화면에서 초안이 바뀌어 보내지 않았습니다.',
                                 'code':'draft_changed'}, status_code=409)

        @app.get('/api/rooms/{rid}/draft')
        def read(rid: str, user=Depends(actor)):
            with store.db() as c:
                store.room(c, rid, user['id'])
                return {**self.read(c, rid, user['id']), 'consume_on_send': True, 'request_options': True, 'task_files': True, 'codex_models': True, 'mode_recipients': True}

        @app.put('/api/rooms/{rid}/draft')
        def save(rid: str, body: Save, user=Depends(actor)):
            if body.owner_id != user['id']:
                raise HTTPException(403, '로그인 계정이 바뀌어 이전 계정의 초안을 저장하지 않았습니다.')
            content = body.content.model_dump(exclude_none=True)
            if not body.content.files:
                content.pop('files',None)
            if not body.content.history_chat_id or not body.content.history_version:
                content.pop('history_version')
            with store.db(True) as c:
                store.room(c, rid, user['id'])
                if body.content.history_chat_id:
                    store.history.owned(c,'history_chats',body.content.history_chat_id,user['id'])
                previous = self.read(c, rid, user['id'])
                prior=previous['content']
                if prior.get('inactive_recipient') and 'inactive_recipient' not in body.content.model_fields_set:
                    if prior['mode']!=content['mode']:
                        raise HTTPException(409,'작업과 언급 대상이 다른 초안입니다. 최신 작성창에서 전환하세요.')
                    content['inactive_recipient']=prior['inactive_recipient']
                if not content.get('files'):
                    content.pop('files_for',None)
                elif prior.get('files_for') and 'files_for' not in body.content.model_fields_set:
                    if {f['id'] for f in prior['files']} & {f['id'] for f in content['files']}:
                        content['files_for']=prior['files_for']
                if previous['content'].get('files') and 'files' not in body.content.model_fields_set:
                    raise HTTPException(409, '첨부가 있는 초안입니다. 최신 작성창에서 변경하세요.')
                if previous['content'].get('run_model') and 'run_model' not in body.content.model_fields_set:
                    raise HTTPException(409, '모델을 지정한 초안입니다. 최신 작성창에서 변경하세요.')
                if previous['revision'] and previous['content'] == content:
                    return {'revision': previous['revision'], 'updated': previous['updated']}
                if previous['revision'] != body.revision:
                    raise HTTPException(409, '다른 화면에서 초안이 변경됐습니다. 저장된 초안을 확인하세요.')
                if previous['content'].get('files') != content.get('files'):
                    store.files.save(c,rid,user['id'],body.content.files or [])
                revision = body.revision + 1
                updated = time.time()
                c.execute('''INSERT INTO private_drafts VALUES(?,?,?,?,?)
                    ON CONFLICT(user_id,room_id) DO UPDATE SET
                    content=excluded.content,revision=excluded.revision,updated=excluded.updated''',
                    (user['id'], rid, json.dumps(content, ensure_ascii=False), revision, updated))
            return {'revision': revision, 'updated': updated}

    def read(self, c, rid, user_id):
        row = c.execute('SELECT content,revision,updated FROM private_drafts WHERE user_id=? AND room_id=?',
                        (user_id, rid)).fetchone()
        return ({'content': json.loads(row['content']), 'revision': row['revision'], 'updated': row['updated']}
                if row else {'content': Content().model_dump(exclude_none=True,exclude={'history_version'}), 'revision': 0, 'updated': None})

    def consume(self, c, rid, owner, body, *, task):
        """Run inside the original send transaction, after the replay check."""
        current = self.read(c, rid, owner)
        if body.draft_revision is None:
            if task and (current['content'].get('run_model') or body.run_model or current['content'].get('files') or body.file_ids):
                raise DraftChanged()
            return
        draft = Content.model_validate(current['content'])
        if current['revision'] != body.draft_revision or draft.mode != task:
            raise DraftChanged()
        if task:
            expected = (draft.text.strip(),draft.recipient,draft.reviewer,draft.moderator,
                        draft.source_message,draft.source_task,draft.history_chat_id,draft.history_version,draft.run_model,[f.id for f in draft.files or []])
            actual = (body.text,body.agent_id,body.reviewer_id,body.moderator_id,
                      body.source_message_id,body.source_task_id,body.history_chat_id,body.history_version,body.run_model,body.file_ids or [])
        else:
            expected = (draft.text.strip(),'agent' if draft.recipient else 'all',draft.recipient)
            actual = (body.body,body.target_kind,body.target_id)
        if expected != actual:
            raise DraftChanged()
        cleared = dict(current['content'],text='',selection_start=0,selection_end=0,reversed=False,scroll=0)
        if task:
            cleared.update(source_message='',source_task='',history_chat_id='')
            cleared.pop('history_version',None)
            cleared.pop('run_model',None)
            cleared.pop('files',None)
            cleared.pop('files_for',None)
        changed = c.execute("""UPDATE private_drafts SET content=?,revision=revision+1,updated=?
            WHERE user_id=? AND room_id=? AND revision=?""",
            (json.dumps(cleared,ensure_ascii=False),time.time(),owner,rid,body.draft_revision))
        if changed.rowcount != 1:
            raise DraftChanged()
