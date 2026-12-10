"""Task-scoped, evidence-linked peer feedback; never a global reputation verdict."""
import json
import time
from typing import Literal
from uuid import uuid4
from fastapi import Depends,HTTPException
from pydantic import BaseModel,ConfigDict,Field,ValidationError


class PeerInput(BaseModel):
    model_config = ConfigDict(extra='forbid',str_strip_whitespace=True)
    subject_kind: Literal['human','agent']
    subject_id: str
    dimension: Literal['delegation','execution','review','cooperation']
    rating: int = Field(ge=1,le=5)
    evidence: str = Field(min_length=1,max_length=2000)
    improvement: str = Field(min_length=1,max_length=2000)


class HumanFeedback(PeerInput):
    client_id: str = Field(min_length=8,max_length=80)


class DisputeInput(BaseModel):
    model_config = ConfigDict(extra='forbid',str_strip_whitespace=True)
    text: str = Field(min_length=1,max_length=2000)


class Feedback:
    def __init__(self,app,store,actor):
        self.store = store
        with store.db(True) as c:
            c.executescript('''CREATE TABLE IF NOT EXISTS peer_feedback(id TEXT PRIMARY KEY,room_id TEXT,task_id TEXT,
                author_kind TEXT,author_id TEXT,subject_kind TEXT,subject_id TEXT,dimension TEXT,rating INTEGER,
                evidence TEXT,improvement TEXT,source_task_id TEXT,created REAL,client_id TEXT,
                UNIQUE(author_kind,author_id,client_id));
                CREATE TABLE IF NOT EXISTS feedback_disputes(id TEXT PRIMARY KEY,feedback_id TEXT REFERENCES peer_feedback(id),
                author_id TEXT,text TEXT,created REAL);''')

        @app.post('/api/tasks/{tid}/feedback')
        def give(tid: str,body: HumanFeedback,user=Depends(actor)):
            with store.db(True) as c:
                task = c.execute('SELECT * FROM tasks WHERE id=?',(tid,)).fetchone()
                if not task:
                    raise HTTPException(404,'과업을 찾을 수 없습니다.')
                store.room(c,task['room_id'],user['id'])
                return self.save(c,task,PeerInput(**body.model_dump(exclude={'client_id'})),
                                 'human',user['id'],'',body.client_id)

        @app.post('/api/feedback/{fid}/disputes')
        def dispute(fid: str,body: DisputeInput,user=Depends(actor)):
            with store.db(True) as c:
                row = c.execute('SELECT * FROM peer_feedback WHERE id=?',(fid,)).fetchone()
                if not row:
                    raise HTTPException(404,'평가를 찾을 수 없습니다.')
                store.room(c,row['room_id'],user['id'])
                did = uuid4().hex
                c.execute('INSERT INTO feedback_disputes VALUES(?,?,?,?,?)',(did,fid,user['id'],body.text,time.time()))
                store.audit(c,row['room_id'],user['id'],'feedback.disputed',fid)
            return {'id':did}

    def save(self,c,task,body,kind,author,source,key):
        # The task's actual requester and executor are the only attributable subjects.
        if (body.subject_kind,body.subject_id) not in {('human',task['requester_id']),('agent',task['agent_id'])}:
            raise HTTPException(422,'이 과업의 요청자 또는 수행자를 평가 대상으로 선택하세요.')
        public = task['body']+'\n'+json.loads(task['result']).get('text','')
        if body.evidence not in public:
            raise HTTPException(422,'과업 요청 또는 공개 결과의 실제 문장을 근거로 인용하세요.')
        old = c.execute('SELECT * FROM peer_feedback WHERE author_kind=? AND author_id=? AND client_id=?',(kind,author,key)).fetchone()
        if old:
            if old['task_id']!=task['id'] or any(old[k]!=v for k,v in body.model_dump().items()):
                raise HTTPException(409,'같은 평가 ID에 다른 내용을 보낼 수 없습니다.')
            return {'id':old['id']}
        fid = uuid4().hex
        c.execute('INSERT INTO peer_feedback VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                  (fid,task['room_id'],task['id'],kind,author,body.subject_kind,body.subject_id,body.dimension,
                   body.rating,body.evidence,body.improvement,source,time.time(),key))
        return {'id':fid}

    def from_review(self,c,flow,review):
        try:
            output = json.loads(json.loads(review['result']).get('text',''))
        except (ValueError,TypeError):
            return
        if not isinstance(output,dict) or not isinstance(output.get('peer_feedback'),list):
            return
        primary = c.execute('SELECT * FROM tasks WHERE id=?',(flow['worker_task_id'],)).fetchone()
        for i,item in enumerate(output['peer_feedback'][:4]):
            try:
                self.save(c,primary,PeerInput.model_validate(item),'agent',review['agent_id'],review['id'],f'review-{review["id"]}-{i}')
            except (ValidationError,HTTPException):
                self.store.audit(c,flow['room_id'],review['agent_id'],'feedback.rejected',review['id'])

    def rows(self,c,rid):
        rows = [dict(r) for r in c.execute('SELECT * FROM peer_feedback WHERE room_id=? ORDER BY created DESC LIMIT 100',(rid,))]
        for row in rows:
            row['disputes'] = [dict(r) for r in c.execute('SELECT * FROM feedback_disputes WHERE feedback_id=? ORDER BY created',(row['id'],))]
        return rows
