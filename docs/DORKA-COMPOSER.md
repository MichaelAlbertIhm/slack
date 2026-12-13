# Dorka 웹 작성창

작업실에서는 먼저 **대화**와 **작업**을 구분한다. 대화는 참여자에게 보내는 메시지다.
작업은 지정한 담당자에게 보내는 요청이다. 둘 다 본문과 답변은 작업실에서 읽을 수 있다.

## 계정·대화 연결

먼저 Google로 Dorka에 로그인한다. 작업실에서 **작업 → 담당자 선택 → 계정·대화 연결**을 연다.
빈 방에서는 첫 화면의 **계정·대화 연결**을 누른다. 서비스 인증은 Dorka 로그인과 별개다.
서비스마다 다음 순서로 진행한다.

- **Codex** · 새 로그인은 Dorka가 실행되는 PC에서 ChatGPT 브라우저 승인을 시작한다.
  새 대화의 작업 폴더를 생략하면 사용자 전용 폴더를 만든다.
  **이 기기에서 코드로 로그인**은 아직 인증하지 않은 별도 연결에서만 사용한다.
  기기 인증을 허용한 ChatGPT 계정에서 본인이 요청한 코드만 공식 인증 페이지에 입력한다.
  승인은 해당 PC에 대한 접근을 허용한다. 코드를 타인에게 전달하지 않는다.
  Dorka는 5분 동안 승인을 기다린다. 취소·만료 후에는 계정 상태를 확인하고 필요할 때 직접 다시 시작한다.
- **이 PC의 Codex** · PC에서 사용 중인 Codex 대화를 찾는다. 최초 연결은 호스트에 지정한
  `DORKA_PC_OWNER`의 Dorka 사용자 ID 또는 사용자명과 일치해야 한다. 미지정 시 Dorka의
  Google 이메일과 Codex 계정 이메일을 대조한다. 새 별도 로그인에는 기존 PC 세션이 없을 수 있다.
  제목과 폴더를 확인하고 사용할 대화를 선택한다. 일반 ChatGPT 웹 대화는 여기에 표시되지 않는다.
- **Claude Code** · PC에 설치한 공식 Claude Code에서 별도로 로그인한다.
  Dorka 전용 홈에서 새 대화를 만들 때 모델을 고른다. 같은 대화를 다시 선택하면 동일 세션과 모델 설정으로 이어진다.
  다른 Claude 앱의 대화나 가져온 기록을 자동으로 재개하지 않는다. 계정 변경이 감지되면 원래 계정으로 재인증한다.
  실행 도구는 끈다. 설치본에 안전 모드가 없으면 실행을 거절한다.
- **Orca** · `COWORK_ORCA_OWNER`로 지정된 사용자만 PC의 열린 채팅을 선택한다.
  제목이 같으면 에이전트·작업실·표식 끝자리를 확인한다. 이 경로만 Orca를 거친다.

대화를 선택한 뒤 **연결하고 배치**를 누른다. **요청 작성**에서 담당자와 대화를 확인하고 전송한다.
작업자 프로필의 **대화 연결**에서 모든 방의 새 요청을 중지·재개할 수 있다.
접수된 작업과 로그인, 대화는 유지된다. 계정 로그아웃과는 다른 동작이다.

## 고급 설정

**고급 · API 설정**을 펼치면 기존 호환 서버와 선택형 API 연결을 관리할 수 있다.
호환 서버에 입력하는 localhost는 Dorka 호스트 PC를 가리킨다.
**저장 후 모델 조회** 또는 직접 입력으로 목록을 정한다. **응답 테스트**부터 외부 비용이 발생할 수 있다.
기존 작업자를 변경하면 그 작업자가 참여한 모든 방에 적용된다.

| 연결 | 인증과 전달 범위 | 모델 선택 |
| --- | --- | --- |
| Codex | 호스트가 연결한 Codex 계정과 대화 | 기존 설정 유지가 기본이다. 별도로 고른 모델과 추론 강도는 다음 턴에도 적용될 수 있으므로 전송 전에 확인한다. |
| Claude Code | 본인 Claude 구독 로그인 | 전용 대화에서 계정 기본 모델 또는 Sonnet·Opus·Haiku 별칭을 유지한다. 이용 가능 모델은 구독에 따라 달라진다. |
| 로컬 API | OpenAI 호환 기본 주소, 선택적 키 | 저장된 모델을 이번 요청에만 지정한다. 주소에 따라 외부 서버로 전송될 수 있다. |
| Claude API | Anthropic API 키 | 모델 목록 조회와 Messages 요청을 지원한다. |
| Gemini API | Gemini API 키 | generateContent를 지원하는 모델을 조회하고 작업은 스트리밍으로 요청한다. |
| Orca | 기존에 연결된 담당자 | 기존 설정으로 텍스트만 보낸다. |

Claude API와 Gemini API는 직접 연결한 소유자만 요청할 수 있다. 검토·모더레이션·평가·감사도
별도 호출이 생길 수 있다. API 모델의 선택은 이번 담당 작업에만 적용한다. 작업 기록의
**요청 모델**은 클라이언트가 지정한 모델이다. 실제 제공자가 실행한 모델을 추정하지 않는다.

## 첨부

작업 모드의 클립에서 파일을 선택하거나 입력란에 붙여넣고, PC에서는 작성창으로 끌어 놓는다.
파일명을 누르면 실제 입력을 미리 볼 수 있다. 파일을 뺄 때는 해당 파일 옆의 ×를 사용한다.
본문을 작성하고 전송 버튼을 누르면 받는 사람과 공개 범위를 확인할 수 있다.

- 최대 4개, 개별 2MiB, 합계 4MiB. 글은 파일마다 12,000자, 합계 30,000자까지 보낸다.
- 텍스트와 코드는 UTF-8을 사용한다. PDF는 암호 없는 20쪽 이하 문서에서 추출한 글을 보낸다.
  글이 없는 페이지·스캔 PDF는 거절한다. 도표와 레이아웃을 보여주려면 이미지로 첨부한다.
- PNG·JPEG·WebP는 단일 이미지와 1,600만 화소 이하를 지원한다. 방향을 맞추고 메타데이터를
  제거한 뒤 다시 인코딩한다. Codex 이미지는 변환 후 합계 2MiB까지다. 모델의 이미지 지원이 필요하다.
- Claude Code는 텍스트와 PDF에서 추출한 글만 받는다. 첨부가 접수된 세션은 한 방에서만 사용한다.
  여러 방에서 사용한 세션에 첨부하려면 새 대화를 만든다. 첨부 내용은 서비스의 대화 기록에 남을 수 있다.
  Orca는 첨부를 지원하지 않는다.
- 파일은 **직접 연결한 담당자**에게만 보낸다. 요청 본문, 답변, 작업 결과는 방에 공개된다.
  답변에 첨부 내용이 인용될 수 있다. 과거 대화 참조는 파일과 별개이며 검토자와 모더레이터도
  참조할 수 있다. 일반 대화로 바꾸면 작업용 파일은 초안에 보관한다.

## 저장과 복구

- 연결 정보와 세션 매핑은 사용자별 SQLite에 보관한다. CLI의 로그인 정보는 별도의 전용 홈에 남는다.
  실제 인증 결과는 해당 CLI에서 다시 확인한다. 선택형 API 키는 Windows DPAPI로 보호하며 화면에는 저장 여부만 보인다.
  같은 Windows 사용자와 기존 데이터 경로를 유지한다. 호환 서버 주소를 바꿀 때 기존 키를 자동으로 옮기지 않는다.
- 파일은 방과 사용자에 귀속한다. 초안에 연결되지 않은 업로드는 한 시간 후 정리한다.
  작업 종료 시 서버의 첨부 데이터 행을 삭제한다. 이미 생성된 백업과 외부 서비스의 보존 정책은 별개다.
- 접수가 불확실하면 **접수 확인**을 먼저 사용한다. 재시도는 동일한 요청 키와 전송 내용을 사용한다.
  Codex의 실제 실행 여부가 불명확할 때는 원래 대화를 확인한다.
- GPUI에서는 웹 전용 옵션이 있는 초안을 보존하며 해당 요청은 웹 작성창에서 보낸다.
  체험판은 브라우저 메모리에서만 동작한다. 키·요금·실제 API 실행·PDF 추출은 체험판에서 사용할 수 없다.

## 구현 근거

- [Codex 인증](https://developers.openai.com/codex/auth/)과 [app-server](https://developers.openai.com/codex/app-server/)
- [Claude Code 실행 옵션](https://code.claude.com/docs/en/cli-reference)과 [모델 별칭](https://code.claude.com/docs/en/model-config)
- [Google 개인용 Gemini CLI 로그인 변경](https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals)
  및 [Antigravity CLI의 세션 지원](https://antigravity.google/docs/cli/headless/). Antigravity 직접 로그인은 미구현이다.

- [Anthropic API 개요](https://platform.claude.com/docs/en/api/overview),
  [모델 목록](https://platform.claude.com/docs/en/api/models/list),
  [이미지](https://platform.claude.com/docs/en/build-with-claude/vision),
  [스트림 이벤트](https://platform.claude.com/docs/en/build-with-claude/streaming)
- [Gemini API 키](https://ai.google.dev/gemini-api/docs/api-key),
  [모델 목록](https://ai.google.dev/api/models),
  [이미지 입력](https://ai.google.dev/gemini-api/docs/image-understanding),
  [콘텐츠 생성과 스트림](https://ai.google.dev/api/generate-content)
- Codex CLI 0.174.0의 `app-server generate-json-schema` 출력 중
  `ModelListParams`, `ModelListResponse`, `TurnStartParams`를 대조했다.
  각 계정의 실행 가능 모델은 연결에서 조회하며 코드에 고정하지 않는다.
