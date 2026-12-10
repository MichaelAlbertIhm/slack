# 실제 제공자 복구와 코드 변경 검토

2026-12-10. 첫 Orca 기능 차이 점검 이후의 설계·구현 결과다. 기존 변경을 보존했다.

| 우선순위 | 부족했던 기능 | 구현·검증 결과 |
| --- | --- | --- |
| P0 | Orca 복구의 실제 제공자 근거 | 실제 1회 전송→수신 중지→호스트 프로세스 재시작→같은 접수증으로 완료 회수 |
| P0 | 웹의 전체 작업 기록·복구 흐름 | 검색·상태 필터·페이징·작업 상세·복구·대기 취소 Drawer |
| P1 | Codex 직접 연결의 결과 복구 | 저장 thread/turn 읽기 전용 복구; 실제 완료 알림 유실 실험 통과 |
| P1 | 앱에서 코드 변경 검토 | 새 Codex 작업의 cwd 저장, 웹 변경 목록·스테이징/작업 파일 diff |

HTTP 진입점은 실제 인증/도메인 API를 사용하는 LiveApp이며 file: 진입점만 디자인 데모다.
기존 웹 연결 설정·가져오기·상태 레일 작업 위에 TaskPanel을 연결했다. 실제 Google 웹
로그인부터 제공자 실행까지의 연속 사용자 검증과 운영 호스팅은 별도 미완료 항목이다.

## 저장 턴 결과 복구

Orca는 저장 request_id의 agent wait/read만 사용한다. 기존 작업·스냅샷·접수증을
유지하며 복구에서 agent send를 다시 호출하지 않는다. 실제 요청의 done/success/own을
확인하고 원래 프롬프트에 귀속된 공개 답을 읽었다.

Codex는 thread_id와 turn_id가 모두 저장된 interrupted/detached/failed 작업에 한해
연결 소유자가 복구한다. 현재 대상은 저장된 연결·대화와 일치해야 한다.
`thread/read`의 `includeTurns: true`에서 정확히 같은 턴만 읽고 완료/실패/중단을 반영한다.
복구 경로에 `thread/resume`, `turn/start`는 없다. 공개 agentMessage만 결과 본문으로
채택하며 진행 중이면 한정된 시간 동안 조회한다. 로컬 종료 뒤 늦게 도착한 접수증은
보존하되 종료 상태를 되돌리지 않는다. 늦은 완료 이벤트도 종료 결과를 덮어쓰지 않는다.
공식 [Codex app-server 계약](https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md)의
read/resume 구분을 확인하고 설치된 실제 제공자로 검증했다.

실행 접수증이 없거나 대상이 불일치하면 자동 재전송하지 않는다. 복구는 결과 관측이며
원격 모델 실행을 새로 시작하거나 실패한 협업 후속 단계를 자동 재시작하는 기능은 아니다.

## 웹 기록과 읽기 전용 Git 검토

`TaskArchive`는 검색에 적용한 조건으로 페이지를 이동한다. 계정·방·선택 작업이 바뀐 뒤의
늦은 응답, 이전 폴링 결과, 이전 파일 diff는 버린다. GET 작업 상세 경로가 최근 목록 밖의
작업도 갱신한다. 기존 웹 인증과 stdio allowlist를 통과한다.

새 Codex 작업은 접수 당시 cwd를 스냅샷에 저장한다. 소유자이며 현재 방 구성원인 사용자만
`/api/tasks/{id}/changes`와 `/changes/diff`를 읽는다. 경로 없는 과거 작업과 다른 제공자의
경로는 추정하지 않는다. Git 루트와 실행 하위 경로 안의 현재 변경만 표시하며, 특정 작업이
만든 변경 목록으로 표현하지 않는다. 다른 작업의 변경이 포함될 수 있다는 설명을 표시한다.

- 스테이징은 HEAD→index, 작업 파일은 index→현재 파일을 비교한다.
- 새 파일·삭제·한글 파일명, 바이너리 및 크기 제한을 처리한다.
- Git index를 갱신하지 않으며 외부 diff/textconv, clean/process filter, fsmonitor를 실행하지 않는다.
- 목록은 500개, 파일당 256KB, 표시 diff는 120KB로 제한한다.
- commandExecution의 상태·종료 코드·시간만 별도로 표시한다. 테스트 통과로 해석하지 않는다.
- Git 화면은 웹에 구현했다. 네이티브 Git 화면은 아직 없으며 공통 API만 지원한다.

## 실제 검증 근거

Orca CLI/runtime 1.4.288, 격리된 검증 프로젝트와 새 대화를 사용했다. 빈 새 대화는 첫 요청 전
목록에 노출되지 않아 첫 사전 점검이 중단됐다. 별도 준비용 요청 1회로 활성화한 뒤 본 복구
요청은 정확히 1회 전송했다. 실패 기록도 `evidence/orca-recovery-live-20261210/probe`에 보존했다.
성공 근거: `probe-ready/verified.json`, transport.jsonl 및 단계별 JSON.

- Orca: send_count=1, detach_verified=true, process_restart=true.
  실제 회수 답: `DORKA_RECOVER_840AC761ABA1`.
- Codex: 실제 모델 완료 뒤 알림만 의도적으로 누락시켜 수집 실패를 재현했다. 새 호스트
  프로세스가 저장 턴을 읽어 `DORKA_CODEX_RECOVER_7BFA5DB132DD`를 회수했다.
  turn_start_count=1, thread_resume_count=0. 강제 OS 장애를 주입한 실험은 아니다.
  근거: `evidence/codex-recovery-live-20261210/verified.json`.
- 웹: 합성 transport를 명시한 실제 React 화면에서 85건 중 두 번째 페이지 이동, 오래된
  작업 검색·복구·diff를 브라우저 입력으로 확인했다. 390px/1360px 캡처는
  `evidence/essential-20261210/browser`에 있다. 실제 제공자/인증 종단 증거로 간주하지 않는다.
- 실제 HTTP/SQLite 계약 검사는 TypeScript TaskArchive의 검색·상세·취소와 저장 상태를 확인한다.
  Google identity와 Codex RPC는 이 계약 검사에서만 대역이다. Git 테스트는 실제 임시 저장소를 쓴다.

재현 스크립트는 별도 프로세스와 격리 Dorka DB를 사용한다. 실행하면 검증용 모델 요청이
한 번 발생한다. Orca에는 준비된 검증용 대화 ID를 전달한다.

```powershell
python scripts/verify_orca_recovery_live.py --session <test-session-id> --output evidence/orca-recovery-live-new
python scripts/verify_codex_recovery_live.py --output evidence/codex-recovery-live-new
```

## 다음 우선순위

| 순서 | 남은 항목 | 설계·완료 기준 |
| --- | --- | --- |
| P0 검증 | 실제 Google 웹 로그인→연결→요청→복구 | 운영 호스트와 실제 브라우저 인증·제공자 증거를 연결 |
| P1 | 강제 브라우저 종료 뒤 전송 불확실성 복구 | 계정/방별 원래 client_id·payload 내구 저장; 접수증 확인 전 재전송 금지 |
| P1 | 네이티브 Git 검토 화면 | 같은 소유권/경로 제한 API 사용, 현재 폴더 변경이라는 의미 유지 |
| P2 | Claude 직접 실행 등 제공자 확장 | 계정·승인·중지·사용량을 capability로 구분하고 실제 계약부터 검증 |

전체 제품 사용성 목표를 완료로 처리하지 않는다. 독립 창·예약·원격 호스트는 위 핵심 흐름보다 뒤에 둔다.
