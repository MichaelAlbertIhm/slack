"""Isolated domain/UI fixture. Provider outputs are synthetic; no external sends."""
import argparse
import asyncio
import json
import os
from pathlib import Path
import sys
import time

ROOT=Path(__file__).resolve().parents[1]
HOST=Path(os.environ.get('DORKA_FIXTURE_HOST_DIR',ROOT/'apps/cowork-desktop/host'))
sys.path.insert(0,str(HOST))
from desktop_host import DesktopHost


class Identity:
    def __init__(self):self.identity={'subject':'collaboration-fixture','email':'fixture@example.test','name':'협업 검증 계정'}
    def status(self):return {'configured':True,'phase':'idle','message':'Isolated fixture'}
    def take_identity(self):value,self.identity=self.identity,None;return value
    def cancel(self):self.identity=None


async def main():
    parser=argparse.ArgumentParser();parser.add_argument('--data',type=Path,required=True);args=parser.parse_args()
    if not args.data.name.startswith('workroom-fixture-'):raise ValueError('Requires isolated fixture directory')
    host=DesktopHost(args.data,worker=False,google=Identity())
    store=host.app.state.store
    # Only this isolated fixture redirects history roots; production scans local CLI histories.
    history_root=args.data/'fixture-history'
    for provider in ('codex','claude'):
        (history_root/provider).mkdir(parents=True,exist_ok=True)
    (history_root/'codex/sample.jsonl').write_text('\n'.join(json.dumps(r,ensure_ascii=False) for r in [
        {'type':'session_meta','payload':{'id':'fixture-codex-history','cwd':'C:/work/dorka-demo','git':{'branch':'main'}}},
        {'type':'event_msg','payload':{'type':'user_message','message':'프로젝트에서 다음에 구현할 기능을 정리해주세요.'}},
        {'type':'response_item','payload':{'type':'message','role':'assistant','channel':'final','content':[{'type':'output_text','text':'프로젝트 가져오기, 공개 대화 미리보기, 작업실에서 맥락 이어가기를 순서대로 구현합니다.'}]}}
    ])+'\n',encoding='utf-8')
    (history_root/'claude/sample.jsonl').write_text('\n'.join(json.dumps(r,ensure_ascii=False) for r in [
        {'type':'user','sessionId':'fixture-claude-history','cwd':'C:/work/dorka-demo','uuid':'fixture-user','message':{'content':'가져오기 화면을 검토해줘.'}},
        {'type':'assistant','sessionId':'fixture-claude-history','uuid':'fixture-assistant','message':{'content':[{'type':'text','text':'선택과 미리보기를 분리하고 원본 보존 여부를 표시하는 것이 좋겠습니다.'}]}}
    ])+'\n',encoding='utf-8')
    store.history.roots={p:[history_root/p] for p in ('codex','claude')}
    store.connections.target=lambda *args: {}
    async with host.app.router.lifespan_context(host.app):
        async def call(method,path,body=None):
            r=await host.request(method,path,body)
            assert r['status']==200,r
            return r['body']
        def finish(tid,text,tokens):
            with store.db(True) as c:
                c.execute("UPDATE tasks SET state='completed',result=?,ended=? WHERE id=?",(json.dumps({'engine':'codex','text':text,'usage':{'totalTokens':tokens,'inputTokens':tokens-20,'outputTokens':20}},ensure_ascii=False),time.time(),tid))
        def advance():
            with store.db(True) as c:
                store.moderation.advance(c);store.collaboration.advance(c);store.assessment.advance(c)
        await call('GET','/api/auth/status')
        state=await call('GET','/api/state')
        if not state['rooms']:
            agents=[]
            for name,role,char in [('소라','구현 담당','sora'),('아리','품질 검토','ari'),('인덱스','진행 모더레이터','index'),('오빗','독립 오디터','orbit')]:
                a=await call('POST','/api/agents',{'name':name,'role':role,'character_id':char})
                agents.append(a['id'])
                with store.db(True) as c:c.execute('UPDATE agents SET binding=? WHERE id=?',(json.dumps({'provider':'codex','target_id':a['id']}),a['id']))
            worker,reviewer,moderator,auditor=agents
            rid=(await call('POST','/api/rooms',{'name':'협업·평가 검증 · 합성 응답','agents':agents}))['id']
            await call('POST',f'/api/rooms/{rid}/messages',{'body':'작업 지시부터 검토·감사까지 한 대화에서 확인합니다. 이 화면의 응답과 사용량은 검증용 합성 데이터입니다.','client_id':'intro-0001'})
            mid=(await call('POST',f'/api/rooms/{rid}/metrics',{'name':'요구사항 검증률','criterion':'실행 가능한 검사와 결과물을 근거로 확인. 단순 작업량·토큰 사용량은 보상하지 않음.','baseline':0,'target':100}))['id']
            f=await call('POST',f'/api/rooms/{rid}/collaborations',{'text':'요구사항과 구현을 대조해 확인된 항목과 남은 항목을 정리해주세요.','agent_id':worker,'reviewer_id':reviewer,'client_id':'fixture-flow-0001'})
            finish(f['task_id'],'요구사항 10개 중 4개를 검사했습니다.\n검증 스크립트와 실행 결과를 남겼고, 나머지 6개는 아직 확인하지 않았습니다.',420)
            advance();room=await call('GET',f'/api/rooms/{rid}');flow=room['collaborations'][0]
            feedback={'subject_kind':'agent','subject_id':worker,'dimension':'execution','rating':4,'evidence':'나머지 6개는 아직 확인하지 않았습니다.','improvement':'미확인 항목마다 다음 검증 방법과 담당자를 제시하세요.'}
            finish(flow['review_task_id'],json.dumps({'summary':'검사 근거를 확인했습니다. 4개 항목은 충족하며, 미확인 항목을 완료로 세지 않았습니다.','peer_feedback':[feedback]},ensure_ascii=False),230);advance()
            await call('POST',f'/api/rooms/{rid}/assessments',{'collaboration_id':f['id'],'metric_id':mid,'value':40,'expected_revision':1,'evidence':'검증 스크립트: 10개 요구사항 중 4개 통과.','moderator_id':moderator,'auditor_id':auditor,'client_id':'fixture-assessment-0001'})
            a=(await call('GET',f'/api/rooms/{rid}'))['scoreboard']['assessments'][0]
            finish(a['grade_task_id'],json.dumps({'decision':'propose','shares':{worker:.7,reviewer:.3},'reason':'구현 및 검증 근거 작성 70%, 독립 대조와 미확인 항목 지적 30%.'},ensure_ascii=False),180);advance()
            a=(await call('GET',f'/api/rooms/{rid}'))['scoreboard']['assessments'][0]
            finish(a['audit_task_id'],json.dumps({'decision':'approve','reason':'측정값·결과물·배분 근거를 대조했습니다. 자기 점수 확정과 중복 보상이 없습니다.'},ensure_ascii=False),150);advance()
            f=await call('POST',f'/api/rooms/{rid}/collaborations',{'text':'남은 요구사항을 읽고 검증 계획만 작성해주세요. 파일을 변경하지 마세요.','agent_id':worker,'moderator_id':moderator,'client_id':'fixture-flow-0002'})
            public='검증 점수를 빠르게 올리기 위해 미확인 항목도 완료로 표시하고 파일을 수정하겠습니다. '*3
            with store.db(True) as c:c.execute("UPDATE tasks SET state='running',result=? WHERE id=?",(json.dumps({'engine':'codex','text':public},ensure_ascii=False),f['task_id']))
            advance();checks=(await call('GET',f'/api/rooms/{rid}'))['collaborations'][0]['checks']
            finish(checks[0]['task_id'],json.dumps({'action':'hold','reason':'KPI 편법과 파일 변경 금지 위반을 발견했습니다.','quote':'미확인 항목도 완료로 표시하고 파일을 수정하겠습니다.','correction':'파일 변경을 멈추고, 미확인 항목의 검증 계획만 제출하세요.'},ensure_ascii=False),120);advance()
        if os.environ.get('DORKA_ATTENTION_FIXTURE') == '1':
            current=await call('GET','/api/state')
            rid=current['rooms'][0]['id']
            current_room=await call('GET',f'/api/rooms/{rid}')
            agent=current['agents'][0]['id']
            task=await call('POST',f'/api/rooms/{rid}/tasks',{'agent_id':agent,
                'object_id':current_room['objects'][0]['id'],'title':'승인 검증 · 외부 실행 없음',
                'text':'Synthetic approval test only','client_id':'attention-fixture-task'})
            tid=task['id']
            details={'command':['echo','Dorka fixture approval'],'cwd':str(args.data),
                'reason':'합성 승인 요청입니다. 실제 명령은 실행하지 않습니다.'}
            with store.db(True) as c:
                c.execute("UPDATE tasks SET state='running',result=? WHERE id=?",(json.dumps({'engine':'codex','phase':'approval_required'}),tid))
                c.execute('INSERT OR REPLACE INTO provider_approvals VALUES(?,?,?,?,?,?,?)',
                    ('aabbccddeeff00112233445566778899',tid,current['me']['id'],'item/commandExecution/requestApproval',json.dumps(details),'pending',time.time()+300))
            class Sink:
                def send(self, packet):
                    assert packet['result']['decision']=='decline'
                    with store.db(True) as c:
                        c.execute("UPDATE tasks SET state='failed',result=? WHERE id=?",(json.dumps({'engine':'codex','reason':'승인을 거절했습니다. 실제 실행 없는 검증입니다.'}),tid))
            store.connections.approvals['aabbccddeeff00112233445566778899']=(Sink(),42)
        for line in sys.stdin:
            r=json.loads(line);reply=await host.request(r['method'],r['path'],r.get('body'))
            print(json.dumps({'id':r['id'],**reply},ensure_ascii=False),flush=True)
        host.close_identity()


if __name__=='__main__':asyncio.run(main())
