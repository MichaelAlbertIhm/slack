# Chat participant profiles

The live web workspace shows actual active agent membership in each chat:

- The sidebar includes up to three character portraits and an overflow count.
- A 48 px participant bar stays above the conversation timeline. Names open the existing profile drawer; a status dot reflects the same observed task state as the right rail.
- The profile drawer shows the selected character, role, observed status, provider configuration and this chat's tasks. Provider configuration is not an online-status claim.
- The compact right rail remains scoped to the current chat. Empty chats offer worker placement, rather than displaying the global agent catalog.
- Narrow screens scroll the participant strip horizontally without widening the page.

`GET /api/state` adds `rooms[].participants`, containing only `id`, `name`, `role` and `character_id` for active agent members of rooms accessible to the current user. No connection credentials or profile specification are included. Removing membership removes the summary on refresh. No database migration is required.

Validation on 2026-12-10: production web build; 5 real HTTP/SQLite participant and web-boundary tests; 13 existing crew-state and workspace-navigation tests. Browser fixture checks covered 5 → 1 → 0 → 5 participants, profile detail, desktop 1360 px and mobile 390 px, loaded portraits and no mobile page overflow. Browser evidence is test-double UI evidence, not live authentication or model execution. Existing service activation remains deferred.
