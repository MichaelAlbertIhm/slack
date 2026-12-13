"""Task-scoped, evidence-linked peer feedback; never a global reputation verdict."""
import json
import time
from typing import Literal
from uuid import uuid4
from fastapi import Depends,HTTPException,Query
from pydantic import BaseModel,ConfigDict,Field,ValidationError


class PeerInput(BaseModel):
    model_config = ConfigDict(extra='forbid',str_strip_whitespace=True)
    subject_kind: Literal['human','agent']
    subject_id: str
    dimension: Literal['delegation','execution','review','cooperation']
    rating: int = Field(ge=1,le=5,strict=True)
    evidence: str = Field(min_length=1,max_length=2000)
    improvement: str = Field(min_length=1,max_length=2000)


class HumanFeedback(PeerInput):
    client_id: str = Field(min_length=8,max_length=80)


class DisputeInput(BaseModel):
    client_id: str | None = Field(default=None,min_length=8,max_length=80)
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
                author_id TEXT,text TEXT,created REAL);
                CREATE INDEX IF NOT EXISTS peer_feedback_task ON peer_feedback(task_id,created,id);
                CREATE INDEX IF NOT EXISTS feedback_disputes_feedback ON feedback_disputes(feedback_id,created);
                CREATE TABLE IF NOT EXISTS dispute_receipts(
                author_id TEXT,client_id TEXT,dispute_id TEXT REFERENCES feedback_disputes(id),
                PRIMARY KEY(author_id,client_id));''')

        @app.get('/api/tasks/{tid}/feedback')
        def page(tid: str,before: str=Query('',max_length=64),limit: int=Query(20,ge=1,le=50),user=Depends(actor)):
            with store.db() as c:
                task=c.execute('SELECT * FROM tasks WHERE id=?',(tid,)).fetchone()
                if not task:
                    raise HTTPException(404,'과업을 찾을 수 없습니다.')
                rid=task['room_id']
                store.room(c,rid,user['id'])
                params=[rid,tid]
                scope='room_id=? AND task_id=?'
                total=c.execute('SELECT COUNT(*) FROM peer_feedback WHERE '+scope,params).fetchone()[0]
                if before:
                    cursor=c.execute('SELECT created,id FROM peer_feedback WHERE '+scope+' AND id=?',params+[before]).fetchone()
                    if not cursor:
                        raise HTTPException(400,'이 과업의 피드백 위치를 다시 확인하세요.')
                    scope+=' AND (created,id)<(?,?)'
                    params.extend(cursor)
                rows=c.execute('SELECT * FROM peer_feedback WHERE '+scope+' ORDER BY created DESC,id DESC LIMIT ?',params+[limit+1]).fetchall()
                sources=self.sources(c,task)
                return {'task_id':tid,'room_id':rid,'owner_id':user['id'],'total':total,
                        'requester_id':task['requester_id'],'agent_id':task['agent_id'],
                        'request':sources[0],'result':sources[1],
                        'items':self.public_rows(c,rows[:limit],{tid:sources}),
                        'next_cursor':rows[limit-1]['id'] if len(rows)>limit else ''}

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
                if body.client_id:
                    old=c.execute('''SELECT d.* FROM dispute_receipts r JOIN feedback_disputes d ON d.id=r.dispute_id
                                     WHERE r.author_id=? AND r.client_id=?''',(user['id'],body.client_id)).fetchone()
                    if old:
                        if old['feedback_id']!=fid or old['text']!=body.text:
                            raise HTTPException(409,'같은 의견 ID에 다른 내용을 보낼 수 없습니다.')
                        return {'id':old['id']}
                did = uuid4().hex
                c.execute('INSERT INTO feedback_disputes VALUES(?,?,?,?,?)',(did,fid,user['id'],body.text,time.time()))
                if body.client_id:
                    c.execute('INSERT INTO dispute_receipts VALUES(?,?,?)',(user['id'],body.client_id,did))
                store.audit(c,row['room_id'],user['id'],'feedback.disputed',fid)
            return {'id':did}

    @staticmethod
    def sources(c,task):
        # task.body may include imported references, context or generated review prompts.
        row=c.execute('SELECT payload FROM collaborations WHERE worker_task_id=? AND room_id=?',(task['id'],task['room_id'])).fetchone()
        request=json.loads(row[0]).get('text') if row else ''
        result=json.loads(task['result']).get('text')
        return (request if isinstance(request,str) else '',result if isinstance(result,str) else '')

    @staticmethod
    def public_rows(c,rows,sources):
        if not rows:
            return []
        ids=[r['id'] for r in rows]  # At most one bounded page, never caller-supplied SQL.
        slots=','.join('?' for _ in ids)
        disputes={}
        for d in c.execute(f'''SELECT d.*,u.name author_name FROM feedback_disputes d
                LEFT JOIN users u ON u.id=d.author_id WHERE d.feedback_id IN ({slots})
                ORDER BY d.created,d.id''',ids):
            disputes.setdefault(d['feedback_id'],[]).append(dict(d))
        authors=dict(c.execute(f'''SELECT f.id,CASE WHEN f.author_kind='agent' THEN a.name ELSE u.name END
                FROM peer_feedback f LEFT JOIN agents a ON a.id=f.author_id
                LEFT JOIN users u ON u.id=f.author_id WHERE f.id IN ({slots})''',ids))
        results=[]
        for source in rows:
            row=dict(source)
            row.pop('client_id',None)
            request,result=sources.get(row['task_id'],('',''))
            row['source']='request' if row['evidence'] in request else 'result' if row['evidence'] in result else ''
            if not row['source']:
                row['evidence']=''
            row['disputes']=disputes.get(row['id'],[])
            row['author_name']=authors.get(row['id']) or ''
            results.append(row)
        return results

    def save(self,c,task,body,kind,author,source,key):
        # The task's actual requester and executor are the only attributable subjects.
        if (body.subject_kind,body.subject_id) not in {('human',task['requester_id']),('agent',task['agent_id'])}:
            raise HTTPException(422,'이 과업의 요청자 또는 수행자를 평가 대상으로 선택하세요.')
        old = c.execute('SELECT * FROM peer_feedback WHERE author_kind=? AND author_id=? AND client_id=?',(kind,author,key)).fetchone()
        if old:
            if old['task_id']!=task['id'] or any(old[k]!=v for k,v in body.model_dump().items()):
                raise HTTPException(409,'같은 평가 ID에 다른 내용을 보낼 수 없습니다.')
            return {'id':old['id']}
        if not any(body.evidence in text for text in self.sources(c,task)):
            raise HTTPException(422,'공개 요청 또는 공개 결과에서 인용하세요.')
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

    def rows(self,c,rid,visible=None):
        rows=c.execute('SELECT * FROM peer_feedback WHERE room_id=? ORDER BY created DESC,id DESC LIMIT 100',(rid,)).fetchall()
        if not rows:
            return []
        visible=visible or {}
        tids={row['task_id'] for row in rows}
        # Only public responses and the initiating collaboration's text can be quoted.
        answers={tid:visible[tid].get('text') for tid in tids if tid in visible}
        missing=list(tids-answers.keys())
        if missing:
            slots=','.join('?' for _ in missing)
            for tid,raw in c.execute(f'SELECT id,result FROM tasks WHERE room_id=? AND id IN ({slots})',[rid,*missing]):
                answers[tid]=json.loads(raw).get('text')
        slots=','.join('?' for _ in tids)
        requests={tid:json.loads(raw).get('text') for tid,raw in c.execute(
            f'SELECT worker_task_id,payload FROM collaborations WHERE room_id=? AND worker_task_id IN ({slots})',[rid,*tids])}
        def text(value):
            return value if isinstance(value,str) else ''
        sources={tid:(text(requests.get(tid)),text(answer)) for tid,answer in answers.items()}
        return self.public_rows(c,rows,sources)
