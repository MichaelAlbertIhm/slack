# Dorka implementation goals

## 2026-12-10 Orca gap pass

Implemented receipt-only Orca result recovery, room-scoped full task history search/paging,
and execution-session queue ordering with live-collector fencing. Native task results expose
search, status filters, pagination, queue position and authorized recovery controls.
See [the comparison, design and remaining scope](ORCA-GAP-IMPLEMENTATION.md).
This does not complete the broader usability qualification or the Mantine production integration.

## Priority override: usability recovery

The user's 2026-12-10 UI rejection supersedes feature-expansion sequencing below.
Use [DORKA-UI-REMEDIATION.md](DORKA-UI-REMEDIATION.md) as the next implementation plan:
preserve drafts and correct request semantics, establish navigation and input contracts, complete
the first-task flow, then integrate project history and the game workroom. Existing “implemented”
labels below describe code availability, not usability acceptance. Defer independent multiple
windows and additional provider expansion until the single-window core journeys pass.

First usability pass implemented: progressive disclosure for workroom/worker/composer utilities,
two default center views, differentiated primary actions, room-local in-memory drafts with
origin-aware send acknowledgements, and task mode for imported context. See
[DORKA-DESIGN-GUIDE.md](DORKA-DESIGN-GUIDE.md).

The sustained session now implements multiline editing, SQLite owner/room-scoped drafts with
revision conflicts and normal-close flushing, native Codex account/target/worker setup, role templates,
and grouped/searchable import candidates. A real Codex reply was verified using the existing CLI login
and an isolated Dorka test identity. This does not qualify fresh Google onboarding or physical input.
Track the still-active completion gates in [DORKA-SESSION-GOAL.md](DORKA-SESSION-GOAL.md).

The next sustained pass adds current-room attention grouped by originating task, inspected one-shot
approval/denial, moderator evidence and failure routing. Active tasks and held/blocked flows survive
the recent-history limit. Local API forms retain per-connection in-memory edits across switching and
close/reopen; unsaved edits cannot silently drive saved-configuration probes or bindings. The global
connection menu now actually opens the provider selector. These changes still need physical input
and accessibility qualification; existing scenario automation calls native handlers.

The initial delivery prioritizes importing existing projects and chats so users can continue
their work in Dorka. The T3 v0.1.15 review provides the reference evidence; this plan tracks
implementation status rather than treating all 65 proposals as delivered.

## 1. Existing work and onboarding — implemented, bounded scope

- After Google login, a new account with no rooms sees the welcome/import entry. Existing
  accounts can reopen it from the left rail. Completing or skipping setup is saved per user.
- Explicitly scan local Codex session/archive and Claude project directories. No CLI process,
  authentication flow, network call or inference is triggered by discovery.
- Preview public messages, select chats and create project rooms from their source working
  directories. Windows path casing is normalized; distinct worktrees remain distinct projects.
- Store source identity and imported snapshots in the existing per-user SQLite database.
  Importing again updates a chat; moving a Codex session into its archive retains its identity.
- Read saved chats with paging. Place an explicitly labelled historical excerpt into a new
  request draft without overwriting another draft or sending it automatically.
- Keep source files unchanged. Hide reasoning, tool bodies, attachments and known internal
  setup records. Show bounded or omitted content honestly. Cancelled work retains committed chats.

Current scope: default local CLI history directories. This is history import and context
transfer, not provider-native execution resume. Custom provider homes, remote desktop history,
Git-remote grouping and account-specific execution reconnection remain follow-up work.

Acceptance: duplicate import, archive move, append/rescan, ownership isolation, partial cancellation,
restart recovery, paging, large tool record draining and native UI flow. Tests use isolated accounts
and fixture histories; real local samples are read-only parser compatibility checks.

## 2. Compose and direct intervention — implemented input, qualification pending

The line-by-line draft editor is replaced by a multiline GPUI editor. It preserves IME
composition, selection, undo/redo, paste and per-chat drafts. Keep send, steer and queue separate;
only expose operations an adapter actually supports. Add source-linked quote chips and compact
moderator intervention controls.

Acceptance: Korean IME Enter does not send prematurely; switching chats does not lose drafts;
an intervention keeps its source public-message ID; duplicate clicks cannot create duplicate tasks.

## 3. Agent readiness and attention — next P0

Separate worker profile, owned connection, model and execution session. Normalize capabilities
without pretending all providers support identical tools, permissions, usage or cancellation.
Show installation, authentication, configuration and verified response as different states.
Collect approval requests, questions, moderator holds and failures in one attention view with
stable ordering. Preserve the game workroom as the main view and open detailed evidence on demand.

Acceptance: saving a key never marks inference verified; passive health checks never start work;
unsupported actions are unavailable; acting on an alert updates the originating task everywhere.

## 4. Shared execution and independent windows — planned

Move the host/client lifetime to an application runtime before adding independent workspace
windows. Each window owns its selection, scroll and layout; authentication, tasks, receipts and
provider processes are shared. Closing one window must not stop another window's tasks. Define
the last-window policy and draft conflict policy explicitly.

Acceptance: two windows observing one task execute it once; approvals and cancellation converge;
logout clears user data in every window; restored bounds fit an available display and DPI.

## 5. Import expansion and orchestration durability — planned

Add explicit source/account selection and custom history homes, project-level selection/filtering,
incremental import cursors and Git-remote grouping without merging distinct worktrees blindly.
Verify provider-native resume separately for each adapter and supported version. Use durable
command receipts, committed effects and bounded replay for execution recovery. Preserve independent
moderator/auditor evaluation and KPI contribution accounting as Dorka-specific behavior.

Acceptance: imported history cannot silently bind a different account or restart an old tool call;
network recovery does not replay uncertain mutations; completion and post-processing stay distinct.
