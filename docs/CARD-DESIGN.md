# Dorka cards

Implemented 2026-12-12 in the live Mantine web workspace. Existing native screens are unchanged.

| Card | Visible information | Actions |
| --- | --- | --- |
| Imported project | Name, imported chat count, read-only label, linked room participants and observed task counts | Browse chats; open linked room |
| Chat | Name, attention/running/queued state, latest task title, participant portraits; priority count | Open chat by clicking the card |
| Agent | Character/name/status, current task or idle role/provider, activity strip; 72 px | Assign when idle; view active task; review outstanding attention |
| Task | Title, observed execution/review/approval state, one-line progress/result, assignee | Review approval, view progress/result, or inspect problem |

Project cards use imported project records. Goal editing, native project creation, project membership management and last-visited-chat tracking are not implied. Opening a project room does not resume a provider session. Imported transcript rows remain read-only.

Chat summaries come from authorized room membership and actual stored tasks. Attention counts distinct tasks with a failure, a held/blocked collaboration or the current user's unexpired running-task approval. These are unresolved historical records as well as current work, not unread counts. A task with both a hold and approval is counted once. No schema migration is needed.

Agent assignment preserves the composer text and references, selects its recipient, and focuses the composer. It does not submit a model request. Each agent card keeps its two text lines and activity strip; the strip is not a percentage.

Approval details open before an explicit approve/deny action. Cards do not approve on open. Completed model executions say `실행 완료`; reviewer work says `검토 중`. User acceptance and automatic restart after moderation are not implemented by these cards. Error, interrupted and detached states do not appear as completed.

Validation: production TypeScript/Vite build; 17 card/crew/workspace unit tests; 6 HTTP/SQLite boundary and integration tests (Google/provider doubles). Browser fixture exercises assignment with draft preservation, approval to result, project browsing and linked-room navigation. Screenshots cover 1360 px desktop and 390 px mobile. This is not live OAuth/provider verification, and no service is activated by this change.
