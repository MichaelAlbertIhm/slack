"""Offline GET benchmark using an isolated test_backend world. No agent workers."""
import contextlib
import hashlib
import json
from pathlib import Path
import statistics
import sys
import time

from fastapi.testclient import TestClient
from test_backend import backend, world
from test_collaboration import start,finish,advance,owned


def seed(folder):
    folder.mkdir()
    with contextlib.contextmanager(world.__wrapped__)(folder) as w:
        store=w[0].state.store
        agents=[w[3]]+[owned(w,f'Agent {n}') for n in range(59)]
        client=w[1][0]
        tasks=[]
        for n in range(105):
            agent=agents[n%len(agents)]
            res=start(w,worker=agent,client_id=f'flow-bench-{n:04d}')
            assert res.is_success, res.text
            tid=res.json()['task_id']
            tasks.append(tid)
            finish(w,tid,'검토 결과')
            advance(w)
            res=client.post(f'/api/tasks/{tid}/feedback',json={
                'subject_kind':'agent','subject_id':agent,'dimension':'execution','rating':4,
                'evidence':'검토 결과','improvement':'환경과 함께 재현 기록 남기기','client_id':f'bench-{n:04d}'})
            assert res.is_success,res.text
            fid=res.json()['id']
            res=client.post(f'/api/feedback/{fid}/disputes',json={'text':'근거 확인'})
            assert res.is_success,res.text
        with store.db(True) as c:
            for i,tid in enumerate(tasks):
                text='검토 결과 '+str(i)+'\n'+('일반적인 작업실 결과를 재현한 합성 문장입니다.\n'*1100)
                result={'text':text,'usage':{'totalTokens':i},'engine':'codex'}
                c.execute('UPDATE tasks SET result=? WHERE id=?',(json.dumps(result,ensure_ascii=False),tid))
        (folder/'synthetic-room.json').write_text(json.dumps({'id':w[4]}))


def fingerprint(data):
    omit={'server_time','elapsed_seconds','active_seconds','result_digest','results_unchanged'}
    def clean(obj):
        if isinstance(obj,list):
            return [clean(v) for v in obj]
        if isinstance(obj,dict):
            return {k:clean(v) for k,v in obj.items() if k not in omit}
        return obj
    return hashlib.sha256(json.dumps(clean(data),sort_keys=True,ensure_ascii=False).encode()).hexdigest()


def measure(folder,rounds=11):
    rid=json.loads((folder/'synthetic-room.json').read_text())['id']
    app=backend.create_app(folder,invite='local-test-invite',worker=False)
    store=app.state.store
    original=store.db
    queries=[]
    @contextlib.contextmanager
    def db(write=False):
        with original(write) as c:
            c.set_trace_callback(lambda s:queries.append(s.split(None,1)[0]))
            yield c
    store.db=db
    report={}
    with TestClient(app,headers={'x-cowork-request':'1'}) as client:
        login=client.post('/api/login',json={'username':'tester0','password':'test-only-password'})
        assert login.is_success,login.text
        url='/api/rooms/'+rid
        base=client.get(url)
        first=base.json()
        digest=first.get('result_digest','')
        assert len(first['tasks'])==100
        assert sum(a['known_tokens'] for a in first['scoreboard']['agents'])==sum(range(105))
        assert len(first['scoreboard']['feedback'])==100
        assert all(f['disputes'] and f['evidence'] for f in first['scoreboard']['feedback'])
        report['contract']=fingerprint(first)
        for phase,route in [('state','/api/state'),('full',url),('refresh',url+'?include_messages=false'+('&known_results='+digest if digest else ''))]:
            timings=[]
            for _ in range(rounds):
                queries.clear()
                begin=time.perf_counter()
                res=client.get(route)
                timings.append((time.perf_counter()-begin)*1000)
                assert res.is_success,res.text[:80]
            report[phase]={'bytes':len(res.content),'queries':len(queries),
                'median_ms':round(statistics.median(timings),2),'p95_ms':round(sorted(timings)[int(.95*rounds)],2)}
        body=res.json()
        if digest:
            assert body['results_unchanged'] is True and body['result_digest']==digest
            prior={t['id']:t['result'] for t in first['tasks']}
            for t in body['tasks']:
                assert 'result' not in t
                t['result']=prior[t['id']]
        first['messages']=[]
        first['message_cursor']=0
        assert fingerprint(first)==fingerprint(body)
    return report

if __name__=='__main__':
    root=Path(sys.argv[1]).resolve()/'synthetic-refresh-105'
    if not root.exists():
        seed(root)
    print(json.dumps(measure(root)))
