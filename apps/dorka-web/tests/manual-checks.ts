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
 start('ask','첫 작업 보내기','작업 → 담당자 선택 → 소라 → “오늘 할 일” 입력 → ↑','소라가 한 번만 답하면 통과','compose'),
 start('chat','일반 대화와 언급','대화 → 아리 언급 → 인사 보내기','메시지만 표시되고 작업은 생성되지 않음','compose'),
 start('draft','작업 초안 보관','담당자·모델 선택 → 파일 첨부 → 대화 → 작업','대화에는 보관 안내, 작업에는 기존 선택 유지','compose'),
 start('fold','접고 펼치기','작성 중 폰을 펼치고 가로로 돌렸다가 다시 접기','작업실·입력 유지, 전송 버튼 표시','compose'),
 check('작업실과 기록','first-visit')('first','처음 시작하기','빈 화면 → 첫 작업실 만들기 → 이름 지정','방 한 개가 생기고 작업자 배치 가능'),
 room('rooms','작업실 찾기와 전환','대화 목록 → 다른 방 → 원래 방으로 돌아오기','방마다 제목·참여자·대화가 바뀜','rooms'),
 history('project','프로젝트와 스레드 찾기','Dorka 프로젝트 #b → 더 보기 → 동명 대화 열기','구분 표시와 원문으로 서로 다른 기록 확인','history'),
 history('history','과거 대화 발췌','기록 선택 → 발췌 확인 → 작업 요청에 첨부','참조만 붙고 공개 본문에 원문이 복사되지 않음','history'),
 history('latest','최신 한 줄과 숨김','PC 기록 가져오기 → 기록 찾기 → 최신 한 줄 → 한 개 숨기기','제목 아래 최신 발화 표시 · 숨김 목록에서 복원 가능','history'),
 history('deletecopy','가져온 사본 삭제','대화 상세 → 휴지통 → 사본 삭제','작업실은 남고 PC 기록에서 다시 가져올 수 있음','history'),
 connect('services','계정과 대화 선택','Codex → 계정 확인 → 기존 대화 선택','폴더와 대화 제목 확인 · 키 입력 없음','models'),
 check('연결과 모델','threads')('devicecode','휴대폰에서 Codex 로그인','Codex → 이 기기에서 코드로 로그인 → 예시 코드','인증 후 코드가 사라지고 예시 대화가 열림','models'),
 connect('claudechat','Claude 로그인과 대화','Claude Code → 예시 로그인 → 새 대화 → 모델 선택','배치 후 요청 작성에서 담당자와 모델 확인','models'),
 connect('orcachat','Orca에서 이어가기','Orca → 설계 검토 선택 → 연결하고 배치','같은 제목 구분 · 진행 중인 대화는 선택 불가','models'),
 connect('gal','캐릭터 교체','아리 프로필 → 캐릭터 변경 → 네 얼굴 중 선택','대화와 작업 카드에 같은 캐릭터 표시','people'),
 connect('pausechat','새 요청 중지와 재개','아리 프로필 → 대화 연결 → 중지 후 재개','중지 중 담당자 선택 불가 · 기존 대화 유지','people'),
 connect('local','샘플 API 작업자 배치','고급 → 로컬 API → dorka-large → 테스트 → 배치','작업실 서버의 새 작업자에 선택한 모델 표시','models'),
 connect('once','이번 요청만 모델 변경','소라 옆 모델 → dorka-large → 한 번 전송','답변은 large, 다음 요청은 기본 small','compose'),
 connect('effort','Codex 모델과 추론 강도','아리 옆 Codex → 모델·추론 선택 → 적용 → 입력 → ↑','계정·대화·모델과 이후 요청 적용 안내 확인','compose'),
 worker('place','프로필과 캐릭터','새 프로필 → 지침·얼굴·이름 선택 → 만들어 배치','참여자의 이름과 캐릭터가 선택과 일치','team'),
 worker('group','상태와 역할별 보기','상태별·역할별 전환 → 작업자 한 명 열기','분류가 바뀌고 프로필에 현재 작업 표시','people'),
 worker('skills','스킬 조정','아리 → 스킬 하나 끄기 → 저장 후 다시 열기','아리의 설정만 변경됨','people'),
 worker('roles','검토와 모더레이션 배정','담당자 → 작성 옵션 → 검토자·모더레이터 지정','같은 작업자를 두 역할에 중복 배정할 수 없음','compose'),
 send('file','파일 첨부와 미리보기','클립 → 예시 파일로 체험 → 파일 열고 제거','본문 미리보기 가능, 제거 후 작성창에서도 사라짐','compose'),
 send('handoff','첨부 수신자 변경','소라 선택 → 예시 첨부 → 아리 선택 → 입력 → ↑','소라 → 아리 변경 표시, 수정으로 돌아가도 파일 유지','compose'),
 send('receipt','파일 전송 내역','소라에게 첨부 전송 → 내 요청의 클립 누르기','작업 상세에서 모델·첨부 종류 확인','compose'),
 check('파일과 전송','picker-demo&slow-send&lost-receipt')('lost','응답이 늦을 때','소라에게 전송 직후 다음 글 입력 → 접수 확인 대기','요청 한 건만 접수되고 다음 초안 유지','compose'),
 read('view','표와 코드 읽기','작업실 표시 검토 → 전체 읽기 → 상세 → 원문 복사','표·코드가 보이고 복사 제한 시 직접 선택 가능'),
 read('find','메시지 검색','“방금 새 버전” 검색 → 메시지 열기','앞뒤 대화 표시 · 답변 검색은 작업 기록에서','search'),
 read('follow','답변을 다음 요청에 참조','작업실 표시 검토 → 다음 요청에 참조 → 참조 누르기','원문이 열리고 자동 전송되지 않음','tasks'),
 check('답변과 검색','timeline&origin-deep&origin-full&answer-full')('origin','원 요청으로 이동','긴 답변 제목 → 원 요청 확인 → 답변 복귀','요청과 답변 사이를 이동해도 위치 유지'),
 check('작업과 승인','card-decision')('queue','진행 상태와 중지','대기 중 → 검색 결과 비교 → 중지 확인','선택한 작업만 중지됨','tasks'),
 action('approval','승인 요청 검토','모바일 회귀 테스트 → npm run test 경로 확인 → 거절','명령 요청만 사라지고 파일 변경 요청 유지','alerts'),
 check('작업과 승인','moderation')('moderate','모더레이터 개입','검토 · 카드 높이 조절 → 모더레이터 개입','근거 발화와 수정 지시를 비교할 수 있음','alerts'),
 check('작업과 승인','git-review&many-files')('diff','변경 파일과 실행 결과','모바일 입력창 수정 → 변경 파일 검색 → 차이 보기','추가·삭제한 줄과 실행 결과 구분','tasks'),
 check('목표와 평가','score')('kpi','목표와 점수판','팀 성과 → 성공률과 오류 수 비교','성공률 증가와 오류 감소를 각각 반영','tasks'),
 scores('credit','기여도와 토큰','팀 성과 → 프로젝트 열기 수정과 검증 → 기여도 평가','2,300·720 토큰 비교와 별도 점수 배분 가능','tasks'),
 scores('peer','동료 피드백','프로젝트 열기 수정 → 동료 피드백 → 평가 확인','평가의 대상과 근거를 볼 수 있음','tasks'),
 login('google','Google 로그인','Google로 로그인 → 새로고침','본인 Dorka 계정과 작업실 유지'),
 login('import','내 프로젝트 가져오기','가져올 범위 확인 → 허용한 프로젝트와 대화 찾기','기록 참조와 원격 대화 재개가 구분됨'),
 provider('codex','Codex 대화 연결','테스트용 대화 연결 → 질문 전송 → 원래 대화 확인','지정한 대화에 요청과 응답이 한 번씩 남음'),
 provider('device','Codex 기기 인증','새 로그인 → 기기 코드 받기 → 공식 페이지 승인','계정 확인 후 대화 선택 · 취소 시 코드 숨김'),
 provider('api','로컬 API 연결 유지','내 서버·모델 등록 → 응답 확인 → 다시 로그인','연결은 유지되고 저장한 키 원문은 숨겨짐'),
 provider('claudelogin','Claude 계정으로 이어가기','PC 로그인 → 새 대화 → 짧은 질문 후 다시 열기','대화 선택 후 이전 답변의 맥락 확인'),
 provider('orcalink','Orca 대화 연결','PC 소유자로 대화 연결 → 테스트 질문 1회','선택한 대화에서만 요청과 답변 확인'),
 provider('claude','고급 · Claude API 응답','Claude 연결 → 비용·수신자 확인 → 짧은 질문 전송','선택한 모델과 Claude 실제 응답 확인'),
 provider('gemini','고급 · Gemini API 응답','Gemini 연결 → 비용·수신자 확인 → 짧은 질문 전송','선택한 모델과 Gemini 실제 응답 확인'),
 provider('pdf','PDF·이미지 처리','공개 가능한 글자 PDF·그림을 이미지 지원 모델에 첨부','미리 본 글과 그림을 실제 답변에서 확인'),
 live('resume','초안 복원과 충돌','두 창에서 같은 방의 초안을 다르게 편집','덮어쓰기 전 두 초안을 비교할 수 있음'),
 live('team','협업과 평가','테스트 방 → 역할·목표 지정 → 작업 하나 완료','진행 발화·검토 결과·기여도·토큰 확인'),
 live('scope','공개 범위와 로그아웃','테스트 자료로 요청 → 다른 참여자 화면·로그아웃 확인','개인 연결·첨부 원문 비공개, 로그아웃 후 접근 종료'),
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
