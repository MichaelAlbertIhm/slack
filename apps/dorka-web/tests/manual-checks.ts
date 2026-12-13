// Test harness only. Never include room data or user-supplied text in a checkpoint.
export type Destination='compose'|'rooms'|'create'|'history'|'people'|'team'|'models'|'tasks'|'alerts'|'search'|'stay';
type Item={id:string;group:string;title:string;steps:string;expect:string;scene:string;target:Destination;real:boolean};
const basic='picker-demo&many-models';
const check=(group:string,scene:string,real=false)=>(id:string,title:string,steps:string,expect:string,target:Destination='stay'):Item=>
  ({id,group,scene,title,steps,expect,target,real});
const start=check('첫 대화',basic),room=check('작업실과 기록','room-list&roster'),history=check('작업실과 기록','many&twins');
const connect=check('연결과 모델',basic),worker=check('작업자와 역할','picker-demo&skills');
const send=check('파일과 전송',basic),read=check('답변과 검색','render-result&timeline');
const action=check('작업과 승인','issues&linked-decision&card-decision');
const scores=check('목표와 평가','credit&peer-many');
const login=check('계정과 기록','',true),provider=check('실제 연결','',true),live=check('협업과 복구','',true);

export const checks=[
 start('ask','첫 작업 보내기','작업 → 담당자 선택 → 소라. “오늘 할 일 세 가지”를 입력하고 ↑를 누르세요.','내 요청 아래에 소라의 체험판 답변이 한 번 나타납니다.','compose'),
 start('chat','일반 대화와 언급','대화로 전환해 아리를 언급하고 짧은 인사를 보내세요.','메시지만 올라오고 새 작업은 생기지 않습니다.','compose'),
 start('draft','작업 초안 보관','작업에서 담당자와 모델을 고르고 파일을 붙인 뒤 대화 → 작업을 오가세요.','일반 대화에는 보관 안내가 보이고 돌아오면 선택이 유지됩니다.','compose'),
 start('fold','접고 펼치기','글을 쓰다가 폰을 펼치고 가로로 돌린 뒤 다시 접어 보세요.','같은 작업실과 입력 내용이 남고 전송 버튼이 가려지지 않습니다.','compose'),
 check('작업실과 기록','first-visit')('first','처음 시작하기','빈 화면에서 새 작업실을 만들고 이름을 정하세요.','새 작업실이 한 개 생기고 첫 작업자를 배치할 수 있습니다.'),
 room('rooms','작업실 찾기와 전환','대화 목록에서 다른 방을 찾아 열고 원래 방으로 돌아오세요.','선택한 방의 제목과 참여자, 대화가 일치합니다.','rooms'),
 history('project','프로젝트와 스레드 찾기','Dorka 프로젝트 #b에서 대화 목록을 더 불러오세요. 이름이 같은 기록을 각각 여세요.','출처와 구분 표시로 기록을 구별하고 원문을 읽을 수 있습니다.','history'),
 history('history','과거 대화 발췌','기록을 열어 사용할 부분을 확인하고 작업 요청에 첨부하세요.','작성창에 참조가 붙고 공개 본문에는 원문이 복사되지 않습니다.','history'),
 connect('services','서비스별 연결 화면','모델 연결에서 Codex, Claude, Gemini, 로컬 API를 차례로 열어 보세요.','Codex 대화 연결과 API 설정이 구분됩니다. 체험판에는 키를 넣지 마세요.','models'),
 connect('local','샘플 API 작업자 배치','로컬 API → 작업실 서버 → 모델 선택 → 응답 테스트. 새 작업자에 이름을 넣고 이 방에 배치하세요.','참여자 목록에 선택한 모델의 작업자가 한 명 표시됩니다.','models'),
 connect('once','이번 요청만 모델 변경','작업 → 담당자 선택 → 소라 옆 모델 → dorka-large. 한 번 전송하세요.','답변에는 dorka-large가 남고 다음 요청은 기본 모델로 돌아옵니다.','compose'),
 connect('effort','Codex 모델과 추론 강도','아리 옆 Codex를 누르고 모델을 검색해 추론 강도를 바꾸세요. 작성창에 적용한 뒤 짧은 요청을 입력하고 ↑를 누르세요.','확인창에 연결과 대화, 선택한 모델, 이후 요청에도 적용된다는 설명이 보입니다.','compose'),
 worker('place','프로필과 캐릭터','새 프로필에서 템플릿과 지침을 고르고 얼굴을 눌러 캐릭터를 바꾸세요. 이름을 정하고 만들어 배치를 누르세요.','목록과 프로필에 이름과 선택한 캐릭터가 일치합니다.','team'),
 worker('group','상태와 역할별 보기','에이전트 목록에서 상태와 역할을 번갈아 선택하고 한 명을 여세요.','분류가 바뀌고 프로필에서 현재 작업을 볼 수 있습니다.','people'),
 worker('skills','스킬 조정','아리의 프로필에서 스킬을 열고 하나를 끄거나 지침을 추가해 저장하세요.','다시 열었을 때 선택한 작업자의 설정만 달라집니다.','people'),
 worker('roles','검토와 모더레이션 배정','담당자를 고른 뒤 작성 옵션에서 검토자와 모더레이터를 선택해 보세요.','같은 작업자를 두 역할에 중복 배정할 수 없습니다.','compose'),
 send('file','파일 첨부와 미리보기','작업 → 클립 → 예시 파일로 체험. 파일명을 눌러 내용을 읽고 돌아오세요.','전달할 파일의 본문이 보이고 제거하면 작성창에서도 사라집니다.','compose'),
 send('handoff','첨부 수신자 변경','소라에게 예시 파일을 붙이고 아리로 바꾼 뒤 본문을 쓰고 ↑를 누르세요.','소라 → 아리 변경과 전달 범위가 표시됩니다. 수정으로 돌아가도 파일이 남습니다.','compose'),
 send('receipt','파일 전송 내역','소라에게 예시 파일과 요청을 보내고 내 요청 옆 클립 수를 누르세요.','작업 상세에서 요청 모델과 첨부 종류를 확인할 수 있습니다.','compose'),
 check('파일과 전송','picker-demo&slow-send&lost-receipt')('lost','응답이 늦을 때','소라에게 작업을 보내자마자 다음 글을 입력하세요. 다시 보내지 말고 자동 접수 확인을 기다리세요.','요청이 중복되지 않고 다음 글이 유지됩니다.','compose'),
 read('view','표와 코드 읽기','작업실 표시 검토 → 전체 읽기에서 표와 코드를 보세요. 답변 오른쪽 작업 상세 → 원문 복사를 누르세요.','본문이 잘리지 않고 복사 제한 시 직접 선택할 수 있습니다.'),
 read('find','메시지 검색','메시지 검색에 “방금 새 버전”을 입력하고 결과를 여세요.','해당 메시지와 앞뒤 대화가 보입니다. 답변은 작업 기록에서 찾습니다.','search'),
 read('follow','답변을 다음 요청에 참조','작업실 표시 검토에서 다음 요청에 참조를 누르세요. 최신 답변은 인용 버튼으로도 붙일 수 있습니다.','작성창의 답변 참조를 누르면 원문이 열립니다. 전송 전에는 새 작업이 생기지 않습니다.','tasks'),
 check('답변과 검색','timeline&origin-deep&origin-full&answer-full')('origin','원 요청으로 이동','긴 답변의 제목을 눌러 원 요청을 확인한 뒤 답변으로 돌아오세요.','요청과 연결된 답변을 잃지 않고 오갈 수 있습니다.'),
 check('작업과 승인','card-decision')('queue','진행 상태와 중지','대기 중 → 검색 결과 비교를 열고 중지 확인 절차를 진행하세요.','해당 작업의 상태만 바뀌고 다른 작업은 유지됩니다.','tasks'),
 action('approval','승인 요청 검토','모바일 회귀 테스트에서 npm run test 명령의 경로를 확인하고 예시 요청을 거절하세요.','명령 요청만 사라지고 같은 작업의 파일 변경 요청은 남습니다.','alerts'),
 check('작업과 승인','moderation')('moderate','모더레이터 개입','검토 · 카드 높이 조절 → 모더레이터 개입을 열어 근거 발화와 수정 지시를 비교하세요.','어디에서 벗어났는지 읽고 수정 요청 또는 종료를 선택할 수 있습니다.','alerts'),
 check('작업과 승인','git-review&many-files')('diff','변경 파일과 실행 결과','모바일 입력창 수정 작업을 열고 변경 파일을 검색해 차이를 확인하세요.','추가·삭제한 줄과 실행 결과를 구분할 수 있습니다.','tasks'),
 check('목표와 평가','score')('kpi','목표와 점수판','팀 성과를 열고 목표별 점수와 진행 내역을 살펴보세요.','늘려야 하는 성공률과 줄여야 하는 오류의 달성 방향이 다릅니다.','tasks'),
 scores('credit','기여도와 토큰','팀 성과 → 프로젝트 열기 수정과 검증에서 토큰을 확인하고 기여도 평가를 열어 보세요.','2,300·720 토큰을 비교하고 점수 배분을 따로 정할 수 있습니다.','tasks'),
 scores('peer','동료 피드백','프로젝트 열기 수정 → 동료 피드백에서 최근 평가와 이의 내용을 확인하세요.','대상과 근거를 확인하고 후속 개선 요청을 준비할 수 있습니다.','tasks'),
 login('google','Google 로그인','실제 작업실에서 Google로 로그인한 뒤 새로고침하세요.','본인 Dorka 계정과 작업실이 유지됩니다.'),
 login('import','내 프로젝트 가져오기','가져올 폴더와 기록 범위를 확인하고 허용한 기록 하나를 찾으세요.','개인 기록이 보이고 원격 세션 재개와 발췌 참조가 구분됩니다.'),
 provider('codex','Codex 대화 연결','테스트용 대화를 연결하고 짧은 질문을 한 번 보낸 뒤 원래 대화에서도 확인하세요.','선택한 대화에 요청과 응답이 각각 한 번 남습니다.'),
 provider('api','로컬 API 연결 유지','내 서버와 모델을 등록해 응답을 확인하고 다시 로그인하세요.','설정이 남고 저장한 키 원문은 보이지 않습니다.'),
 provider('claude','Claude 응답','테스트용 API 연결을 선택하고 비용과 전달 대상을 검토한 뒤 짧은 요청 한 건을 보내세요.','Claude의 실제 답변과 요청 모델을 확인합니다.'),
 provider('gemini','Gemini 응답','테스트용 API 연결을 선택하고 비용과 전달 대상을 검토한 뒤 짧은 요청 한 건을 보내세요.','Gemini의 실제 답변과 요청 모델을 확인합니다.'),
 provider('pdf','PDF·이미지 처리','공개 가능한 텍스트 PDF와 그림을 준비해 이미지 지원 모델로 전달 내용을 확인하세요.','발췌한 글과 그림을 미리 보고 실제 답변에서 둘을 확인합니다.'),
 live('resume','초안 복원과 충돌','두 창에서 같은 방의 초안을 다르게 편집해 보세요.','자동 덮어쓰기 전에 두 내용을 비교할 수 있습니다.'),
 live('team','협업과 평가','테스트 방에서 담당·검토·모더레이션 역할과 목표를 정하고 한 작업을 마치세요.','진행 발화, 검토 결과, 기여도와 토큰을 확인할 수 있습니다.'),
 live('scope','공개 범위와 로그아웃','공유 테스트 방에 비민감 예시로 작업을 요청한 뒤 다른 참여자의 화면과 로그아웃 상태를 확인하세요.','다른 참여자에게 개인 연결과 첨부 원문이 보이지 않고 로그아웃하면 접근이 종료됩니다.'),
];
export type Verdict='pass'|'issue'|'hold';
export type Review={current:string;results:Partial<Record<string,Verdict>>};
const verdicts=['pass','issue','hold'] as const;
export function encodeReview(state:Review){
  const codes=checks.flatMap(c=>{
    const status=state.results[c.id];
    return status?[c.id+'.'+verdicts.indexOf(status)]:[];
  });
  return '#qa1/'+[state.current,...codes].join('/');
}
export function restoreReview(fragment:string):Review{
  const clean:Review={current:checks[0].id,results:{}};
  if(!/^#qa1\/[a-z0-9]+(?:\/[a-z0-9]+\.[012])*$/.test(fragment)||fragment.length>1024)return clean;
  const [,current,...codes]=fragment.split('/');
  if(checks.some(c=>c.id===current))clean.current=current;
  for(const code of codes){
    const [id,index]=code.split('.');
    if(checks.some(c=>c.id===id))clean.results[id]=verdicts[Number(index)];
  }
  return clean;
}
export function nextOpen(state:Review,filter:Verdict|'pending'='pending'){
  const i=checks.findIndex(c=>c.id===state.current);
  const order=[...checks.slice(i+1),...checks.slice(0,i+1)];
  return order.find(c=>c.real===checks[i]?.real&&(state.results[c.id]??'pending')===filter)?.id;
}
