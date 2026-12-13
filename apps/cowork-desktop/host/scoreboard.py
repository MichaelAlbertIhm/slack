"""Human-evaluated KPI changes, conserved attribution and observed token usage."""
import json
import math
import time
from uuid import uuid4
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field


class MetricInput(BaseModel):
    model_config = ConfigDict(extra='forbid',str_strip_whitespace=True,allow_inf_nan=False)
    client_id: str | None = Field(default=None,min_length=8,max_length=80)
    name: str = Field(min_length=1,max_length=80)
    criterion: str = Field(min_length=1,max_length=2000)
    baseline: float = 0
    target: float = 100
    unit: str = Field(default='점',max_length=20)


class EvaluationInput(BaseModel):
    model_config = ConfigDict(extra='forbid',str_strip_whitespace=True,allow_inf_nan=False)
    collaboration_id: str
    value: float
    expected_revision: int
    evidence: str = Field(min_length=1,max_length=3000)
    shares: dict[str,float]
    client_id: str = Field(min_length=8,max_length=80)


def public_usage(params,turn_id,baseline=None):
    """Difference a matching turn's thread totals against its observed pre-send baseline.

    `last` is not assumed to cover a multi-step turn. Missing baselines stay unknown.
    """
    if baseline is None or not turn_id or params.get('turnId') != turn_id:
        return None
    usage = params.get('tokenUsage',{}).get('total',{})
    keys = ('inputTokens','cachedInputTokens','outputTokens','reasoningOutputTokens','totalTokens')
    if not all(isinstance(usage.get(k),int) and not isinstance(usage[k],bool) and usage[k]>=0 for k in ('inputTokens','outputTokens','totalTokens')):
        return None
    if not all(isinstance(baseline.get(k),int) and 0<=baseline[k]<=usage[k] for k in ('inputTokens','outputTokens','totalTokens')):
        return None
    return {k:usage[k]-baseline[k] for k in keys if isinstance(usage.get(k),int) and isinstance(baseline.get(k),int) and 0<=baseline[k]<=usage[k]}


def reported_tokens(result):
    usage=result.get('usage')
    value=usage.get('totalTokens') if isinstance(usage,dict) else None
    return value if type(value) is int and value>=0 else None


class Scoreboard:
    def __init__(self,app,store,actor):
        self.store = store
        with store.db(True) as c:
            c.executescript('''CREATE TABLE IF NOT EXISTS kpi_metrics(
                id TEXT PRIMARY KEY,room_id TEXT REFERENCES rooms(id),name TEXT,criterion TEXT,
                baseline REAL,target REAL,value REAL,unit TEXT,revision INTEGER DEFAULT 1);
                CREATE TABLE IF NOT EXISTS kpi_creations(
                owner_id TEXT REFERENCES users(id),client_id TEXT,metric_id TEXT REFERENCES kpi_metrics(id),
                payload TEXT NOT NULL,PRIMARY KEY(owner_id,client_id));
                CREATE TABLE IF NOT EXISTS kpi_evaluations(id TEXT PRIMARY KEY,metric_id TEXT REFERENCES kpi_metrics(id),
                collaboration_id TEXT REFERENCES collaborations(id),evaluator_id TEXT,old_value REAL,value REAL,
                points REAL,evidence TEXT,shares TEXT,created REAL,client_id TEXT,payload TEXT,
                UNIQUE(evaluator_id,client_id),UNIQUE(metric_id,collaboration_id));''')

        @app.post('/api/rooms/{rid}/metrics')
        def metric(rid: str,body: MetricInput,user=Depends(actor)):
            if body.target == body.baseline or not math.isfinite(body.target-body.baseline):
                raise HTTPException(422,'목표와 시작값은 달라야 합니다.')
            with store.db(True) as c:
                store.room(c,rid,user['id'],True)
                if body.client_id:
                    payload = body.model_dump_json(exclude={'client_id'})
                    old = c.execute('''SELECT m.room_id,p.metric_id,p.payload FROM kpi_creations p
                        JOIN kpi_metrics m ON m.id=p.metric_id WHERE p.owner_id=? AND p.client_id=?''',
                        (user['id'],body.client_id)).fetchone()
                    if old:
                        if old['room_id']!=rid or old['payload']!=payload:
                            raise HTTPException(409,'같은 요청 ID로 다른 목표를 등록할 수 없습니다.')
                        return {'id':old['metric_id']}
                mid = uuid4().hex
                c.execute('INSERT INTO kpi_metrics VALUES(?,?,?,?,?,?,?,?,1)',
                          (mid,rid,body.name,body.criterion,body.baseline,body.target,body.baseline,body.unit))
                if body.client_id:
                    c.execute('INSERT INTO kpi_creations VALUES(?,?,?,?)',(user['id'],body.client_id,mid,payload))
                store.audit(c,rid,user['id'],'kpi.created',mid)
            return {'id':mid}

        @app.post('/api/metrics/{mid}/evaluate')
        def evaluate(mid: str,body: EvaluationInput,user=Depends(actor)):
            with store.db(True) as c:
                return self.record(c,mid,body,user)

    def record(self,c,mid,body,user,assessment=None):
        metric = c.execute('SELECT * FROM kpi_metrics WHERE id=?',(mid,)).fetchone()
        if not metric:
            raise HTTPException(404,'KPI를 찾을 수 없습니다.')
        self.store.room(c,metric['room_id'],user['id'],True)
        old = c.execute('SELECT * FROM kpi_evaluations WHERE evaluator_id=? AND client_id=?',(user['id'],body.client_id)).fetchone()
        payload = body.model_dump_json()
        if old:
            if old['metric_id'] != mid or old['payload'] != payload:
                raise HTTPException(409,'같은 평가 ID에 다른 내용을 보낼 수 없습니다.')
            return {'id':old['id']}
        flow = c.execute("SELECT * FROM collaborations WHERE id=? AND room_id=? AND state='completed'",(body.collaboration_id,metric['room_id'])).fetchone()
        if not flow:
            raise HTTPException(409,'완료된 과업의 결과를 먼저 확인하세요.')
        if metric['revision'] != body.expected_revision:
            raise HTTPException(409,'KPI가 변경되었습니다. 현재 값과 비교하여 다시 평가하세요.')
        if c.execute('SELECT 1 FROM kpi_evaluations WHERE metric_id=? AND collaboration_id=?',(mid,flow['id'])).fetchone():
            raise HTTPException(409,'이 과업의 KPI 평가는 이미 기록되었습니다.')
        if assessment is None:
            self.store.assessment.release_stale(c,flow['id'])
            if c.execute("SELECT 1 FROM credit_assessments WHERE collaboration_id=? AND state IN ('grading','ready','auditing')",(flow['id'],)).fetchone():
                raise HTTPException(409,'진행 중인 평가를 먼저 확인하세요.')
        agents = self.participants(c,flow)
        if not body.shares or any(a not in agents or not math.isfinite(v) or v<0 for a,v in body.shares.items()) or not math.isclose(sum(body.shares.values()),1,abs_tol=1e-6):
            raise HTTPException(422,'실제로 참여한 에이전트에게 기여 비율을 합계 100%로 배분하세요.')
        points = 100*(body.value-metric['value'])/(metric['target']-metric['baseline'])
        if not math.isfinite(points):
            raise HTTPException(422,'평가 수치 범위를 확인하세요.')
        eid = uuid4().hex
        c.execute('INSERT INTO kpi_evaluations VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
                  (eid,mid,flow['id'],user['id'],metric['value'],body.value,points,body.evidence,json.dumps(body.shares),time.time(),body.client_id,payload))
        c.execute('UPDATE kpi_metrics SET value=?,revision=revision+1 WHERE id=?',(body.value,mid))
        self.store.audit(c,metric['room_id'],user['id'],'kpi.evaluated',eid)
        return {'id':eid}

    def participants(self,c,flow):
        ids = [flow['worker_task_id'],flow['review_task_id']]
        ids += [r[0] for r in c.execute('SELECT task_id FROM moderation_checks WHERE collaboration_id=?',(flow['id'],))]
        return {r['agent_id'] for tid in ids if tid for r in c.execute('SELECT agent_id FROM tasks WHERE id=?',(tid,))}

    def board(self,c,rid,visible=None):
        metrics = [dict(r) for r in c.execute('SELECT * FROM kpi_metrics WHERE room_id=? ORDER BY rowid',(rid,))]
        evaluations = [dict(r) for r in c.execute('SELECT e.* FROM kpi_evaluations e JOIN kpi_metrics m ON m.id=e.metric_id WHERE m.room_id=? ORDER BY e.created DESC',(rid,))]
        agents = {}
        visible = visible or {}
        names = {r['id']:r['name'] for r in c.execute(
            'SELECT id,name FROM agents WHERE id IN (SELECT agent_id FROM tasks WHERE room_id=?)',(rid,))}
        def agent(aid):
            if aid not in agents:
                agents[aid] = {'id':aid,'name':names.get(aid,'이전 작업자'),'points':0,'known_tokens':0,'known_usage_tasks':0,'unknown_usage_tasks':0,'tasks':0,'completed':0}
            return agents[aid]
        publications = {p['evaluation_id']:dict(p) for p in c.execute('''SELECT p.* FROM credit_publications p
            JOIN kpi_evaluations e ON p.evaluation_id=e.id JOIN kpi_metrics m ON e.metric_id=m.id WHERE m.room_id=?''',(rid,))}
        for e in evaluations:
            if e['id'] in publications:
                e['publication'] = publications[e['id']]
            e.pop('payload')
            e['shares'] = json.loads(e['shares'])
            for aid,share in e['shares'].items():
                agent(aid)['points'] += e['points']*share
        # Reuse the current transaction's decoded results, keep only cost metadata
        # for historical tasks and never hydrate a different room's task.
        details = {}
        for task in c.execute('SELECT id,agent_id,state,result FROM tasks WHERE room_id=?',(rid,)):
            a = agent(task['agent_id'])
            a['tasks'] += 1
            a['completed'] += task['state']=='completed'
            tid=task['id']
            result = visible[tid] if tid in visible else json.loads(task['result'])
            count=reported_tokens(result)
            details[tid]={'task_id':tid,'agent_id':task['agent_id'],'state':task['state'],
                          'tokens':count,'engine':result.get('engine','local')}
            if count is not None:
                a['known_usage_tasks'] += 1
                a['known_tokens'] += count
            elif result.get('engine') and task['state'] != 'queued':
                a['unknown_usage_tasks'] += 1
        checks,assessments = {},{}
        for row in c.execute('''SELECT m.collaboration_id,m.task_id FROM moderation_checks m
                JOIN collaborations f ON f.id=m.collaboration_id WHERE f.room_id=? ORDER BY m.rowid''',(rid,)):
            checks.setdefault(row[0],[]).append(row[1])
        for row in c.execute('''SELECT collaboration_id,grade_task_id,audit_task_id FROM credit_assessments
                WHERE room_id=? ORDER BY rowid''',(rid,)):
            assessments.setdefault(row[0],[]).append((row[1],row[2]))
        flows = []
        for f in c.execute("""SELECT * FROM collaborations WHERE room_id=? AND
            (id IN (SELECT collaboration_id FROM credit_assessments WHERE room_id=? AND state IN ('grading','auditing','ready'))
             OR id IN (SELECT id FROM collaborations WHERE room_id=? ORDER BY created DESC LIMIT 100))
             ORDER BY created DESC""",(rid,rid,rid)):
            tids = [f['worker_task_id'],f['review_task_id']]+checks.get(f['id'],[])
            participants = sorted({details[tid]['agent_id'] for tid in tids if tid in details})
            roles={f['worker_task_id']:'담당',f['review_task_id']:'검토'}
            for grade,audit in assessments.get(f['id'],[]):
                tids.extend((grade,audit))
                roles[grade]='평가'
                roles[audit]='감사'
            costs = [details[tid] | {'role':roles.get(tid,'관찰')} for tid in tids if tid in details]
            flows.append({'id':f['id'],'state':f['state'],'tasks':costs,
                          'created':f['created'],'title':json.loads(f['payload'])['text'].splitlines()[0][:100],'participants':participants})
        return {'metrics':metrics,'evaluations':evaluations,'agents':sorted(agents.values(),key=lambda a:-a['points']),
                'flows':flows,'attribution':'human_evaluated','formula':'100 × (평가 후 값 − 평가 전 값) / (목표 − 시작값)'}

    def brief(self,c,rid):
        metrics = c.execute('SELECT name,criterion,value,target,unit FROM kpi_metrics WHERE room_id=?',(rid,)).fetchall()
        if not metrics:
            return ''
        return '\n\n[팀 KPI — 수치만 높이려 범위나 품질 기준을 어기지 마세요. 자기 점수는 확정할 수 없습니다.]\n'+'\n'.join(
            f"{m['name']}: 현재 {m['value']}{m['unit']}, 목표 {m['target']}{m['unit']}; 평가 기준: {m['criterion']}" for m in metrics)
