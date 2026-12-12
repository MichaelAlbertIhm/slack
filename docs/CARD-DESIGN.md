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

## Mobile workspace

Below 48em the bottom bar opens conversations, task history and agents. Project search and connection settings are in the conversation drawer. The header opens an attention list for the current conversation. Select one item to review an approval, inspect a hold or read a failure. Approval always requires an explicit choice.

The participant row shows two or three profiles at phone widths and opens the full roster through the remaining count. At heights up to 540px the roster is accessible from the bottom bar. Task titles can occupy two lines on phones. Primary task buttons are at least 44px high. Opening a task shows its result first, with a return path to the list. Preserve the current search and page while inspecting a result.

## Browser checks

From `apps/dorka-web`, run `node tests/build-fixture.mjs`. Open `evidence/web-live-ui/index.html?crew&cards` from the repository root in a browser and use the fixture login. Append `&long` for long Korean task and agent names and an unbroken URL. The fixture has no real account or provider actions.

- At 390 × 844 all four sample tasks and their actions fit above the composer. At 320 × 640 scroll the timeline to the fourth task or reach it from the header.
- Inspect horizontal overflow in the participant row, composer and timeline at 320, 360, 390, 430, 768 and 1360 CSS pixels. At 320 × 410 focus the composer and open reviewer options.
- Open an approval, confirm the command is visible before deciding, then approve in the fixture. Open its result and return to the list. Assign an idle agent and check the recipient without sending.
- Select an imported project and read-only conversation, then attach it to a request. Check the target room and reference chip. Test real device keyboards and live OAuth/provider execution separately.
