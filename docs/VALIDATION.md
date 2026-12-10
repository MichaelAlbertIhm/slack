# Validation scope

## Actual provider recovery and web task/Git review — 2026-12-10

- Actual Orca 1.4.288: one task send, detach, two distinct host processes, saved-receipt recovery,
  done/success/own and exact public answer verified. Evidence: `evidence/orca-recovery-live-20261210/probe-ready`.
  An empty newly launched conversation was initially undiscoverable; the failed preflight is preserved
  in `probe`. One separate bootstrap message activated it before the single-send recovery experiment.
- Actual Codex: one turn/start, zero thread/resume; deliberately discarded a real completed-turn
  notification, restarted the host, recovered the exact saved turn with thread/read. Evidence:
  `evidence/codex-recovery-live-20261210`. The injected failure was notification loss, not a hard OS kill.
- Python domain suite: **106 passed, 1 skipped** (62.21s). Symlink privilege was unavailable on Windows;
  that case is explicitly skipped. Git tests use real temporary repositories and check owner/path
  bounds, staged/worktree/Unicode/binary/large files, unchanged index and disabled repository filters.
- Node controller suite: **32 passed**. The expanded real HTTP/SQLite controller contract also passed
  separately after adding task archive search, detail and queued cancellation. No listener is used.
- Rust desktop/client suite: **27 passed**. Production TypeScript/Vite and native builds pass.
  Rust formatting drift in three existing conversation sections was normalized without behavior changes.
- Browser: actual React fixture with explicit synthetic transport; 85-task paging, old task search,
  recovery and Git diff. Final 1360px and 390px screenshots inspected, no horizontal overflow.
  Evidence: `evidence/essential-20261210/browser`. Earlier scripts hit stale/unsupported snapshot refs
  and a wrong expected fixture string; fresh inspection confirmed the actions and final flow succeeded.
- Actual Google browser authentication through provider completion, hosted deployment and native Git
  UI remain unqualified/unimplemented. Synthetic browser evidence is separate from real provider probes.

Design, limits and next priorities: [recovery and review](ORCA-RECOVERY-AND-REVIEW.md).

The refreshed `dist/dorka-essential-20261210` package contains 272 manifest-verified files,
including production web assets and no test identity, SQLite data or fixture code. The packaged
native binary and packaged Python host passed the isolated 1024×768 history/recovery scenario
(stage 145, second page 40 rows, recovery without resend). Evidence:
`evidence/essential-20261210/package-verified.json` and `native-package/`. This native scenario
uses a synthetic receipt and does not replace the separate actual-provider probes above.

## MVP integration candidate — 2026-12-10

UI iteration frozen by the user. The feature chat and UI chat share one checkout, so integration
is a combined source checkpoint, not a merge between independently committed feature branches.
The candidate contains the Mantine app, common Python domain, native executable, assets/licenses,
managed activation/check scripts and a SHA-256 manifest. Existing user data is outside releases.

Initial full Python run: 106 passed, 1 skipped (Windows symlink privilege unavailable). Added
managed `/healthz` and production-static/auth-boundary test: web-host suite 4 passed. Node controller
run: 32 passed. Rust: cowork-client 2 and cowork-desktop 25 passed; native build and formatting passed.

Final combined Python run after the health change: **107 passed, 1 skipped** (57.84s). Final web build
passed. The packaged native binary SHA-256 matches the feature chat's separately verified native
scenario binary (`d42b07c0ebfa6964be07d7d58f6cb44d56c51ea1d76fac05cecbf9df28fb5e31`). PowerShell
activation/check scripts pass syntax parsing; executing OS registration remains deferred. Public
source exclusions and inspection limits are recorded in [release scope](RELEASE-SCOPE.md).

`verify_dorka_package.py` checks the actual assembled package, signed-out API gate, production JS/CSS,
and a consistent clone of the existing SQLite DB. Row counts and integrity survive initialization;
the original database hash is unchanged. It starts no listener and bypasses no login. The first check
found a verification-script SQLite connection not closed before Windows temp cleanup; explicit
connection closing fixed it. A subsequent combined check/temp-delete command was rejected before
execution by automatic review (`blocked by policy`, no detailed reason). Deletion was not retried.
The read-only package check was run separately and passed. One earlier temp clone may remain at
`%LOCALAPPDATA%/Temp/dorka-package-check-uphzpy0_`; it is excluded from source and release artifacts.

Service activation remains deferred: the previous automatic review rejected OS-managed registration,
and the user said they cannot run activation now. No alternate unmanaged server was launched.
Real browser Google login and end-to-end request through the hosted UI remain unverified; separate
actual Codex/Orca provider evidence from the feature work is recorded in its own section.

## Web history handoff and compact crew cards — 2026-12-10

- `npm run build`, `build-review.py`: passed; design-demo output and HTTP production bundles refreshed.
- Node draft/workspace/Codex/history/crew tests: 28 passed. History tests cover preserving both room
  drafts, existing roles/selection/whitespace, conflicting references, pending submissions, bounded
  selection and uncertain scan receipt recovery. Crew tests cover observed status priority, old
  errors alongside active work, moderator holds, unknown token usage and state/role grouping.
- Python history import/context/draft/collaboration tests: 31 passed. Added project-list search and
  owner isolation, history draft ownership, immutable task excerpt after reimport and replay, and
  mutually exclusive sources. Original transcript preservation remains covered.
- Real HTTP controller contract: 1 passed. TypeScript HistoryBrowser scans/imports a test transcript,
  pages/searches projects, reads a chat, preserves target-room text, saves its reference and submits
  through the actual DesktopHost route whitelist/domain/SQLite. Google and Codex RPC are doubles;
  no listening server or external provider execution was started.
- `cargo check -p cowork-desktop`: passed after native draft-reference preservation changes. Native
  package was not rebuilt or visually qualified by this increment.
- Ego browser `evidence/web-live-ui/round-16.mjs` through `round-30.mjs`: fixture login, grouped scan,
  preview/import, read-only transcript, reference chip and both existing drafts preserved; 390px
  history layout had no horizontal overflow. Crew fixture showed all five states, 72px card heights,
  role groups, agent detail and approval navigation. 390/320px crew drawer stayed within viewport.
  Initial transcript summary selector missed its accessible spacing; fresh snapshot ref succeeded.
  First mobile capture caught the drawer transition; replaced after its final bounds settled.
  Evidence: `history-mobile.png`, `crew-states.png`, `crew-roles.png`, `crew-mobile.png`.
  Rounds 31–32 also exercised the concurrently added task archive: the test transport initially
  lacked its detail/list routes, which were added; the error badge then opened the failed task.
- Cards are two text rows plus a segmented activity strip. No percentage, budget or HP/MP is invented.
  Unknown usage stays unknown. Error badges open task details; approval/held badges return to attention.
- Limitations: browser fixture is explicitly synthetic. Hosted authentication, real provider run,
  native packaging and durable uncertain-send recovery across browser restart remain unqualified.

## Orca gap implementation — 2026-12-10

Implemented receipt-only Orca recovery, room-scoped full task history search and cursor paging,
and execution-session scheduling that also fences live collectors after detach. Native controls
include status filters, queue positions, paging and authorized result recovery. See
[design and remaining scope](ORCA-GAP-IMPLEMENTATION.md).

- Python domain/transport suite: **91 passed** (45.32 seconds); baseline before this pass: 82.
- Rust: **25 desktop + 2 client tests passed**; desktop build and formatting check passed.
- Native handler scenarios: **1360×900 source build and 1024×768 packaged build passed**.
  Each isolated DB contains 126 tasks. The app displayed a second 40-row page, searched an
  old interrupted task, recovered its saved receipt once and displayed the completed answer.
- `scripts/verify_task_history.py` checked screenshots, stored state, a single recovery audit
  event, no-resend acknowledgement and all package manifest hashes.
- Evidence: `evidence/orca-gap-20261210/verified.json`, `final-wide/`, `packaged-small/`.
  Earlier `wide/` and `small/` runs are retained as pre-final layout evidence.
- Package: `dist/dorka-orca-gap-20261210/Run-Cowork.cmd`; existing packages were not overwritten.
  Executable SHA-256: `f686543872338f86596030e8f5aa2611ca38da6599d745a3d757aabd6316111f`.

These are synthetic-provider and native-handler checks, not a new live Orca roundtrip or physical
keyboard/mouse/IME qualification. No real account login, prompt, external message or service
deployment was performed. Codex turn recovery, Git diff UI and Mantine production wiring remain
outside this implementation. An existing dependency emits a future-compatibility warning for
`proc-macro-error2 2.0.1`; compilation and tests succeeded.

## Attention and connection drafts — 2026-12-10 continuation

The current-room attention entry groups approvals, held/blocked collaboration and failed/interrupted/
detached tasks by originating work. Moderator reason, correction and public evidence stay together;
opening a task clears the chat search so a stale filter cannot hide its evidence. Approval requires
expanding the request details, and still uses the existing owner/expiry/live-task checks and one-shot
provider decision. A header entry remains visible outside the workroom. The existing global provider
menu was found still wired to the local API form; it now opens the actual provider selector.

Local API forms preserve both existing and new connection drafts (name, URL, model input/selection,
revision and unsaved key) across switching and close/reopen in account-scoped process memory. Logout
clears these drafts. They are not durable credential drafts. Probe/binding actions require saved values;
explicit reset asks whether to discard the current edit. Saving also registers a typed model ID. Newly
bound local API workers are placed into the current room before composing. Unbound workers are visibly
labelled document-inspection-only, with an LLM connection entry beside the composer.

Backend snapshot queries retain active tasks and held/blocked flows beyond 100 recent records, including
the relevant original tasks and request text. A regression fixture adds 105 later completed records and
verifies the original attention state survives. Separate approval tests reject another owner, reject a
settled task and prove duplicate decisions do not send again. Rust has 24 passing tests; Python has 79.

Native evidence: `evidence/attention-settings/wide-final`, `small-final`, `packaged-small` reach stage 117,
covering grouped attention, expanded approval, a synthetic denial receipt, moderator evidence, focused
task navigation and restored connection edits. The initial `wide`/`small` runs stopped at stage 113:
the fixture used a non-hex approval ID rejected by the private transport. The fixture was corrected to
the production ID shape; no route authorization was relaxed. Real provider commands are not executed
by this approval fixture. The packaged run uses the packaged executable and host modules at 1024×768.
Run `scripts/verify_attention_settings.py <evidence/attention-settings> --package dist/dorka-workroom`
to validate captures, persisted denial, unsaved-edit isolation, key absence in reports and manifest hashes.
This pass does not claim physical input, OS IME, screen reader or a new real provider call.

## Sustained usability session — 2026-12-10

The active session goal is [DORKA-SESSION-GOAL.md](DORKA-SESSION-GOAL.md). The goal remains
in progress. The implementation now includes a true wrapped multiline input, per-account/per-room
SQLite drafts with revision conflict protection, normal-close/logout flushing, native Codex connection
setup and first-worker placement, role templates, and collapsed/searchable project import candidates.

Validation: 23 Rust tests (21 desktop, 2 client), 77 Python tests, formatting and debug build pass.
The draft tests cover exact whitespace/Unicode/selection round trips, ownership/membership isolation,
process reopening, stale writes, idempotent retries and rejected invalid boundaries. The native process
was closed and relaunched against the same isolated database; multiline text, recipient, task mode and
reverse selection restored. In-memory room changes retain undo; restart does not restore undo history.
The search model locates a requested chat across 50 projects/500 candidates and respects provider filters.

Native GPU captures and handler scenarios: `evidence/usability-session/wide` (1360×900), `narrow`
(1024×900), `restart`, `connections`, and `packaged-small` (1024×768). The latter uses the packaged
executable and packaged Python host modules. The connection fixture covers login-required state,
opaque cursor paging, a new target, binding, placement, first request and a synthetic response. Captures
are diagnostic, not physical mouse/keyboard tests. Windows 150% DPI and assistive technology remain
unqualified. Orca computer capabilities/list-apps returned `runtime_unavailable` with missing runtime
metadata, so no GUI input success is claimed.

### Live Codex check

The native handler path used an isolated Dorka test identity/database and the existing authenticated
Codex CLI account. It created a new read-only provider conversation, bound the worker, placed it into
the room and sent one exact bounded request: “Reply with exactly DORKA_LIVE_CONNECTION_OK. Do not use
tools, access files, or perform any other action.” The completed response was exactly
`DORKA_LIVE_CONNECTION_OK` and is visible in `live-codex-fixed/native-stage-99.png`. The successful
run's event ledger has one dispatch, one accepted turn and one completed turn. This is a real model
reply; the Dorka Google identity boundary is synthetic and does not qualify fresh Google onboarding.

The first live attempt (`live-codex`) failed before dispatch with `no rollout found for thread id`.
New threads can exist in the creating runtime before they have persisted rollout history. The host now
uses that same runtime for the first turn, then reads/resumes later turns normally; it never creates a
replacement automatically after uncertain dispatch. A regression test covers both first and second
turns. The sequence follows the [Codex app-server lifecycle](https://learn.chatgpt.com/docs/app-server).
If the runtime restarts before a new thread's first turn, that unpersisted target may need explicit
replacement; transparent recreation is intentionally not implemented.

Run `python scripts/verify_session_progress.py <absolute evidence/usability-session> --package dist/dorka-workroom`
for persisted checks. The package includes the adapted input's source attribution and Apache license.
The existing production `cowork.sqlite3` SHA-256 remained
`BFF353880E4D69CEE0A85961ECC4BB28EFACE83A1B28B1181B6AA833AD175447`; all domain test writes used isolated data.
Actual local API credentials, Orca execution, OS IME, keyboard-only navigation, connection-form edit
protection and the complete approval/moderation journey remain separate qualification work.

## UI simplification — 2026-12-10

The first usability pass replaces always-visible utilities with named disclosures: workroom
tools (six controls behind one trigger), worker actions (request/settings first), application
utilities (one menu), composer options, conversation search/team tools, result copy/feedback,
and local API management. The default center navigation has two destinations instead of four.
Project discovery now has one combined Codex/Claude scan action. Imported context explicitly
opens task mode. Disabled zero-selection import has no click handler.

Three new Rust regression tests cover single-open disclosure state, room-specific draft/role
restoration, and late send acknowledgement isolation. `cargo test --workspace --locked` passes
10 tests (8 desktop + 2 client). Build and formatting pass. A pre-existing dependency warning
for future `proc-macro-error2` compatibility remains.

The initial native run exposed a duplicated GPUI hover-style registration panic that unit tests
did not catch. Shared button construction was corrected; the failed runs are retained under
`evidence/ui-simplification/wide`, `narrow`, and `retry`. Subsequent native runs reach stage 78
at 1360×900 and 1024×900. The isolated fixture exercises collapsed and expanded workroom tools,
worker settings, composer options and app menu, plus existing import/settings flows. It does
not execute a live provider or inject physical pointer/keyboard/IME input.

Final packaged evidence is in `evidence/ui-simplification/wide-final` and `narrow-final`.
Use `scripts/verify_ui_simplification.py <directory> --width <1360|1024> --package dist/dorka-workroom`
to check required frames, imported task mode, existing handler events, absence of runtime errors,
and every package manifest hash. Screenshots are app-owned GPU captures of synthetic data.
They are not evidence that a first-time user can complete the whole product journey.

Draft preservation currently covers room changes during one process lifetime; restart persistence
is pending. Local API close/reopen retains edits, but changing the selected connection still needs
dirty-state protection. Real multiline editing, full first-task onboarding, 1024×768/150% DPI,
keyboard focus/accessibility and physical interaction remain unqualified. See
[the design guide](DORKA-DESIGN-GUIDE.md) and [remaining remediation](DORKA-UI-REMEDIATION.md).

## Conversation orchestration, moderation and evaluation (2026-12-10)

The native conversation now supports explicit execution mode, worker/reviewer/
moderator selection, reference messages/results, multiline draft composition,
public progress/result cards, owner-scoped approvals, cancellation and preserved
scroll position. The KPI view links measurements, moderator credit proposals,
independent audits, conserved contribution points, task/agent usage and reciprocal
feedback. Worker-specific common/custom skills are separate from enforced tool
restrictions. See [the protocol and qualification boundaries](COLLABORATION-PROTOCOL.md).

Domain tests exercise real authenticated routes and SQLite with synthetic provider
results: atomic two-stage dispatch, idempotency, changed permissions, cancellation,
restart fencing, public-only moderation, observation limits, reviewer-authored
feedback, score conservation, stale measurements, audit rejection, independent
auditors, human confirmation, correction disputes and tool-policy enforcement.
The native fixture executes real composer and skill-setting requests with an
isolated test identity. Its model answers and usage figures are explicitly synthetic.

Provider-native boundaries were compared with current official Codex app-server,
Claude Agent SDK and Gemini CLI ACP documentation. Only the existing Orca/Codex
execution paths are implemented. Claude/Gemini adapters, native steering, parallel
workflow graphs and external KPI measurement collectors remain separate work.
No new live provider roundtrip, real keyboard/mouse/IME or accessibility qualification
is implied by the test fixtures. Token totals remain unknown when attributable
provider observations are missing. Existing unrelated character/navigation tests
are retained as regression coverage.

## Joined wall assets (2026-12-10)

The six-room background now uses a reusable ten-module wall kit: two straights,
four L corners and four closed jambs. All 24 room corners use continuous inside
and outside profiles, including the colored top cap. Each layer is welded across
module ports and the paired internal faces are removed. The editable Blender
library, transparent module previews, pivots and placement manifest are in
`art/workroom-walls`.

The saved library and assembled world pass closed-manifold, consistent-winding,
positive-volume and nonzero-face checks on 48 meshes. A geometry clearance check
samples the actual walkable graph against the saved walls, with a required worker
radius of 0.32 world units. The navigation JSON is byte-identical to the previous
version: 385 walkable cells and 28 door cells. Seven Rust tests and the locked
desktop build pass. Native captures use the isolated synthetic worker fixture;
this visual update does not constitute a new live provider test.

## Office zones, navigation and status chips (2026-12-10)

This supersedes the static scene behavior described below. The workroom now fills the
viewport below the header, with no fixed right sidebar or lower card section cutting
off the foreground. Six offices, 28 door cells, a corridor loop and furniture obstacles
share one generated map with 385 connected walkable cells. The native view includes
zoom controls, room destinations, selectable actors and a separate worker-card overlay.

The Rust checks now total seven (including the two client tests). A 30-worker scenario
runs 650 movement rounds, changes destinations across the map, and checks exclusive
cells, no edge swaps, cardinal walkable moves and arrival of all workers. A second
scenario sends 30 workers to one office and checks distinct destinations and eventual
arrival using overflow rooms. Waiting workers replan to free arrival spots; parked
workers can yield. Navigation is presentation state and does not control LLM scheduling.

Status chips appear above characters and on cards. Movement comes from navigation;
search and speaking come from explicit Codex item/delta events, and delivery uses the
send phase. Approval, queued, completed, stopped and offline states take precedence
where appropriate. No tool activity is inferred from prompt text or role names. Orca's
coarse receipt interface does not establish detailed search/speaking events.

All 43 Python tests passed after the provider activity update. Native fixture captures
exercise 15 workers, explicit synthetic search/speaking/delivery events, movement,
character changes and the worker-card view. These are UI/domain integration checks,
not a new live provider qualification. The bundled background, map and 191 character
frames are sufficient at runtime; Blender and the neighboring art lab are build inputs
only. Original art-lab sources are unchanged.

## 2D workroom and per-worker characters (2026-12-10)

The desktop bundles a 1152×832 spacecraft background and 15 selectable characters
(141 transparent 96×112 frames). Sora uses the existing v11 full-body artwork; the
other 14 use the v10 modular anatomy and existing expressions. Source hashes and
the deterministic export script are included. The runtime does not need the art lab.

- Python: 43 tests passed, including legacy database migration, all 15 character IDs,
  owner-only edits, revision conflicts, preservation of account bindings/context,
  older-client compatibility and selection persistence after reopening SQLite.
- Rust: 3 tests passed, including all character/state frames, transparent/nonempty
  image checks, 15 distinct idle images, reduced-motion frame selection and safe
  fallback for unknown IDs. Locked desktop build and formatting passed.
- App-owned GPUI captures at 1360×900 and 1024×900 exercise the real selector and
  workroom. The isolated fixture saves Orbit for one worker and Pip for another,
  reopens the picker and confirms closing an unsaved draft preserves Orbit.
  The fixture uses the real domain API with a test identity, not live Google or LLM
  sessions or external mouse/keyboard input. Capture review caught and fixed a
  zero-width background layout in the pinned GPUI release.

The background and characters share scaled image coordinates. This does not provide
3D depth occlusion, pathfinding or walking to furniture. Character poses reflect task
state; queued workers walk in place. Existing profiles default to Sora. Profile owners
can change appearance without changing LLM permissions.

## Dorka Google login

The Google login change passed 40 Python tests, two Rust state tests, a locked desktop build and formatting checks. RSA-signed test tokens exercise the real verifier; network responses in those tests are fixtures. Loopback tests cover state/PKCE, denial, timeout, cancellation during verification and late-result fencing. Host tests cover explicit login, stable identity mapping, logout revocation and cross-account workroom/binding denial. No test-only authentication route is present in production.

The native signed-out scenario captures the actual GPU-rendered Dorka login screen and verifies an empty user/session database; no anonymous owner is created. Existing workroom smoke evidence below predates required Google sign-in. Google Cloud OAuth registration and a real Google browser round trip remain separate, unfinished validation steps until the required account setup is completed. See [Google login](GOOGLE-LOGIN.md).

The source was separated from the GPUI workspace into this repository. GPUI remains a Git dependency pinned to `c40eb146ea2797ecdfbace3d443c5c72e58dba27`; its private source/history is not part of this repository.

The existing implementation passed 25 Python tests and two Rust state tests. Tests cover authorization, idempotency, stop behavior, receipt handling, restart fencing and the real stdio host protocol. A native integration run created a room, profile, message and two local tasks, observed persisted stopped/completed states, preserved multiline input, listed two real Orca conversations and saved a binding in an isolated test database. The run sent no Orca task.

Native screenshots come from the application's own GPU capture and synthetic local fixture. External GUI automation was blocked by the host antivirus, so mouse/keyboard/IME end-to-end testing was not completed. Those initial scenarios did not test live model generation; the subsequent authorized live test is recorded below. Known toolkit compiler warnings and pending qualifications are not hidden by the passing tests.

## Publication review

Only application source, tests, build scripts, lockfile, documentation and project artwork are published. Local databases, session evidence, chat identifiers, personal paths, build output and neighboring research/worktrees are excluded. Product Korean strings and Unicode fixtures are retained as intentional UI/test content; public engineering documents use English.

The review checks the initial tracked file set; this repository has no earlier commits to sanitize. No dedicated secret-scanner executable was available, so filename/content checks are a manual-pattern audit rather than a certified secret scan. Remote issues, release assets and third-party dependency history were not audited. No credentials were found in the reviewed publication set.

The standalone repository was then rebuilt with locked Git dependencies. Python tests (25), Rust tests (2), formatting and the native scenario passed again after separation. The final scenario checked persisted stopped/completed states, multiline input, two real Orca conversations, binding persistence and five GPU captures, with zero Orca task sends.

| Category | Publication handling | Verification or limit |
| --- | --- | --- |
| Application source and tests | Included in this repository | Standalone build and 27 tests passed |
| GPUI engine | Pinned Git dependency; no source/history copied | Private dependency access required |
| Local data and conversations | Excluded | Tracked-file allowlist and manual pattern audit |
| Product strings and Unicode fixtures | Korean retained intentionally | Existing behavior and tests preserved |
| Artwork and screenshot | Project assets and synthetic fixture included | Provenance documented; no live response claim |
| Remote credentials and historical artifacts | Not included or newly created | No dedicated secret scanner; third-party history not audited |

## Authorized live integration test

On 2026-12-10, one task went through the real stdio host, authenticated routes and Orca CLI to an existing Codex chat. A unique exact response was received and persisted as completed, with an owned successful turn receipt, in about 7.7 seconds. Only one send was observed. Raw session identifiers, prompt receipt and database remain local; [the analysis](ORCA-ANALYSIS.md) contains the sanitized evidence and timing limits.

Completion ownership was tightened to reject absent or unknown `turn` values, with two regression cases. This does not establish direct Codex/Claude connectors, Dots routing, cross-user approval behavior or external GUI qualification; these have separate gates in [the connection scope](CONNECTION-SCOPE.md).

After that change, all 27 Python tests passed. The capability probe was exercised against installed CLIs and official documents; a missing Markdown changelog endpoint was detected and replaced with its canonical page, whose automated fetch also remained unavailable. Eleven of twelve watched sources were fetched; the remaining source was reviewed separately on the official website. Fetch errors remain review items instead of silently counting as unchanged documentation. A comparison run and the CLI-versus-resident read-only measurement are local diagnostic evidence, not unattended monitoring or a production direct adapter.


## Local LLM connection settings and compact workroom UI

The OpenAI-compatible adapter passed four isolated tests using a real loopback HTTP server,
Windows DPAPI and SQLite. The complete backend suite passed 62 tests; seven Rust state/asset/navigation
checks passed and the locked native build succeeded. The bounded SSE reader was subsequently rechecked
with the four connector tests. No existing OpenCode credentials or user model server were available.
These results establish local integration behavior, not qualification of an external model service.

Authenticated API tests cover listing/discovery, saved-model validation, successful probe and streamed
work, observed usage, owner isolation, encrypted key round-trip, error redaction, key rotation, revision
conflicts, redirects, active-task mutation guards, unbinding/deletion, and reopening the database.
An application package refresh preserved the isolated saved database byte-for-byte (SHA-256 comparison).
The product database remains outside the package at `%LOCALAPPDATA%/CoworkDesktop/data/cowork.sqlite3`.

Native offscreen GPU smoke runs at 1360×900 and 1024×900 reached stage 52. They exercised saving a
connection through the native request path, retained a masked key indicator and model chip, and captured
the mission HUD, compact conversation, crew/scoreboard and settings modal. The saved fixture key was
absent from the native evidence JSON. These are app-owned render/handler checks, not physical mouse,
keyboard or IME qualification. Internal screenshots are in `evidence/local-api-ui` and
`evidence/local-api-narrow`; the synthetic fixture is excluded from the application package.

## T3 reference review and asynchronous connection checks

The version-pinned T3 Code v0.1.15 review records 65 adoption items in `docs/t3-review`, with
observations separated from proposed Dorka behavior. Project/chat import is a P0 requirement.
At the initial review, onboarding, import and independent workspace windows were proposals.
The import/onboarding entry delivered afterward is qualified in the following section.
T3 itself was not built or benchmarked, and its user history was not imported.

The review exposed a timeout mismatch: synchronous model checks could outlast the native client's
15-second transport deadline. Checks now return immediately, run in bounded background work,
deduplicate an identical pending request and fence obsolete connection revisions. A blocking-network
regression test verifies an unrelated UI request stays responsive and edited settings reject old
results. All 63 Python tests and seven Rust tests pass; the locked native build succeeds and the
251-file package was refreshed. These checks use isolated fixtures, not a user's live LLM service.

## Project/chat import and onboarding delivery

The current delivery implements the import portion of the T3 review: explicit local source discovery,
read-only public-message previews, selected imports into project rooms, saved-chat paging and a labelled
context draft. First-time empty accounts see its welcome entry after Google login; completion is persisted.
Independent execution resume, remote/custom history sources, Git-remote grouping and general multiple
workspace windows remain unimplemented. Current sequencing is in `DORKA-IMPLEMENTATION-PLAN.md`.

All 73 Python tests and seven Rust tests pass. Ten import tests cover owner isolation, original hashes,
duplicate import, append/rescan, archive identity, cancellation before commit and after partial commit,
restart recovery, source path escapes, paged discovery, partial records, large tool records and the native
authenticated host routes. No import operation starts a provider process or sends model prompts.

Native offscreen GPU/handler smoke runs at 1360×900 and 1024×900 reached stage 71, through welcome,
candidates, preview, import library, project/chat opening and a context draft. Captures live in
`evidence/history-native` and `evidence/history-native-narrow`. These fixtures use synthetic source records
and synthetic Google identity, not physical keyboard/IME or real account authentication qualification.

Six bounded real local transcript samples (three Codex, three Claude) were parsed read-only. All had
project/session metadata and public messages; all six hashes were unchanged. One Codex sample contained
an oversized record, which is skipped while later public messages remain readable. The sanitized count
report is `evidence/history-source-compatibility.json`; it contains no conversation text or source paths.
These are compatibility samples, not exhaustive version coverage or a performance benchmark.

The package now contains 252 files. Source histories, isolated databases and test fixtures are excluded;
the existing user database stays outside the installation directory.

## 2026-12-10 T3-style shell and native keyboard checkpoint

User steering explicitly rejected the green palette and previous layout. The current package uses
T3 Code's light-theme reference: neutral zinc surfaces, compact sidebar, 52px context header,
736px maximum chat column, right-aligned user turns, unboxed agent responses and a compact bottom
composer. Default view is chat; the game workroom remains a contextual view. Reference and limits:
`DORKA-T3-UI-REFERENCE.md`. This is not a claim that onboarding or navigation parity is complete.

`cargo test --workspace --locked` passes **26 tests** (24 desktop + 2 client), including distinct
single-line settings paste/multiline request rules. The locked build and rustfmt check pass. Existing
Python backend tests were not rerun for this presentation-only checkpoint; their earlier counts above
belong to their respective changes.

The current packaged binary ran three isolated key-event cases at 1360x900 and 1024x768, all reaching
stage 132. `scripts/verify_keyboard_ui.py evidence/t3-ui-release --package dist/dorka-workroom`
checks Space opening the settings menu, Enter opening connections, Esc returning focus, 30 forward
and 30 reverse Tab steps confined to a form, field replacement, multiline Enter, undo/redo and
Ctrl+Enter persistence of exactly one `alpha\nb` team message. Capture gates wait for state after
queued keys so the image shows the checked value. The event route is GPUI keydown, installed text
input and keyup, not direct button callbacks or physical OS keyboard input.

The same package also passes the 1024x900 render/handler flow through import, context drafts,
worker settings, local API settings, game workroom and collapsed tools (stage 78). A 1024x768
attention/settings case reaches stage 117, verifying a synthetic approval denial exactly once,
its result, and in-memory unsaved connection draft restoration. Evidence is under
`evidence/t3-ui-release/flows` and `evidence/t3-ui-release/attention/packaged-small`. Provider replies
and Dorka identity in these fixtures are synthetic. They neither send a live model task nor qualify
Google login, physical input, Korean OS IME, screen readers or every game/legacy Panel control.

Manually inspected native images include wide/narrow chat, focused multiline composer, field modal,
provider selection, import candidates and local API settings. The package contains 260 manifest files,
including design guidance and T3's retained MIT license. Binary SHA256:
`089b265f9905e37fad13f5ee0b9b4f1f1050015697ca33ed3523c15b78f1ade1`.
The existing user database hash remains
`BFF353880E4D69CEE0A85961ECC4BB28EFACE83A1B28B1181B6AA833AD175447`.
No reset, commit, push or production-account task was performed. The session goal remains active.

## T3 and Mantine web/native comparison — 2026-12-10

The actual Mantine React review builds with TypeScript and Vite and is packaged as offline
`output/dorka-ui-comparison/index.html`. `compare.html` embeds six unmodified browser captures.
Ego browser verified all six images load. Both visual modes pass viewport bounds at 1360x900,
1024x768 and 390x844: no document horizontal overflow, composer inside viewport, desktop settings
footer reachable. See `evidence/style-comparison/browser/viewport-results.json`.

Browser input checks cover style/chat/reload draft preservation, Enter newline, Ctrl+Enter synthetic
receipt, sample project import, read-only context handoff, preserving an occupied target draft,
creating a working chat when an imported project has none, mobile navigation, modal focus and Esc,
and synthetic moderator correction. Real account/provider execution, SQLite persistence and OS IME
are not qualified by this web demo. A service registration command was denied before execution with
`blocked by policy`; no permanent server or tailnet URL is claimed.

Native T3/Mantine key scenarios both reach stage 132 and report `style_switch_draft_preserved=true`.
Rust 26 tests and locked build passed for the presentation changes. A separate native review package
is at `dist/dorka-style-review`; its manifest hashes match and the executable matches the tested build:
`106db70902bb96038854f06ed03f63cc0f8b7fbb2122c034ef36197bd74a1592`.
The packaged copy was hash-verified, not separately launched. The existing `dist/dorka-workroom`
package was preserved. Production database SHA256 remains
`BFF353880E4D69CEE0A85961ECC4BB28EFACE83A1B28B1181B6AA833AD175447`.

## Mantine spaceship direction — 2026-12-10

The default web theme is now the user's preferred Mantine direction, with pixel ship artwork,
crew selection and translucent panels. Original generated art and its full prompt are retained
in `apps/dorka-web/src/assets/PROVENANCE.md`. The image is scenery, not a pathfinding map.
Browser tests verified selecting a crew member updates the composer recipient, preserves the draft
and focuses the editor; switching light/ship styles also preserves it. All three viewport sizes
pass bounds checks. The final build computes `blur(16px)` for the composer and `blur(14px)` for the
header; an initial prefix ordering error was fixed before qualification. The primary onboarding
button has measured foreground/background contrast 11.67:1. This is a specific contrast check,
not a claim of complete accessibility compliance. Evidence: `evidence/style-comparison/ship/`.

Before the design steering, `web_host.py` introduced separate browser identities over a shared
domain/store. `pytest .../test_web_host.py .../test_desktop_host.py -q`: 5 passed. The tests use real
SQLite and domain routes with a Google identity-boundary double, covering account separation,
draft conflicts, logout, restart recovery and HTTP origin guards. The React review is not wired
to this adapter yet. No server, managed task, production login or live provider task was started.

## Responsive grid and summary settings — 2026-12-10

The ship web UI now uses actual 12/8/4-column CSS Grid, 16px gutters and a 944px
content maximum. The earlier fixed horizontal 8px geometry experiment is superseded;
8px remains the vertical spacing unit. `grid/web-grid-results.json` verifies 1360,
1024, 390 and 320px: expected visible column count, guide/content and composer alignment,
no document horizontal overflow, and composer inside the viewport.

The user-provided Claude artifact was inspected after manual login. Its list + summary
row organization informed connection settings. Browser rounds 12–13 verify URL editing,
one expanded editor, direct model addition, rejection of credentials embedded in URLs,
selection preservation across reopening, 48px summary rows and mobile selector visibility.
Final captures `settings-summary.png`, `settings-model-open.png`, `settings-mobile.png`
and `clean-wide.png` were visually inspected. Grid guides stay below modals. Mobile target
selection uses a dropdown instead of a horizontal list that could hide the selected item.
Evidence directory: `evidence/style-comparison/grid/`. TypeScript/Vite build passed.

Follow-up host tests passed 6 cases, including stale-account write rejection. Four draft
unit tests cover in-flight edits, conflicts, account changes and idempotent ambiguous-send
retry. These are adapter foundations: the React demo is still not wired to authenticated
domain operations. No live login, provider execution or native port is claimed here.

## Fonts and right agent rail — 2026-12-10

Bundled Noto Sans KR and Intel One Mono WOFF2 faces both reached `loaded` in the browser;
computed body and technical-label font families match their intended defaults. Vite embeds
the files in CSS so the offline artifact does not depend on OS installation or a font CDN.
Font provenance, hashes and OFL files are in `apps/dorka-web/src/assets/fonts/`. Native shell
and sign-in source select Noto Sans KR; `cargo check -p cowork-desktop --locked` passed.
The native executable was not rebuilt or repackaged for this change.

The right 256px agent rail exposes role/provider, state chip, current work and an attention
badge. Browser input verified profile → public evidence, request handoff → composer focus
with the draft preserved, and attention badge → evidence → synthetic scope correction.
The correction removes the corresponding badge. Below 1280px the rail becomes a drawer;
1360/1024/390/320px checks report no horizontal overflow and a visible composer. Both wide
and 320px drawer captures were inspected. Evidence: `grid/agent-rail-wide.png`,
`grid/agent-rail-mobile.png`, `grid/rail-viewports.json`, rounds 17–21. Round 19's final snapshot
used an unsupported root selector after successful interaction checks; round 20 recovered
with a fresh snapshot without replaying the actions.

TypeScript/Vite build passed; HTTP adapter tests passed 6 cases after allowing bundled data
fonts through the font CSP directive. Rail state remains explicitly synthetic, not live
provider telemetry. User-provided graph inspiration and future flow-view boundaries are
recorded in `DORKA-WEB-GRID.md`.

## Authenticated React entry and controller — 2026-12-10

`main.tsx` now renders the design demo only on `file:` and `LiveApp` on HTTP(S). LiveApp
uses the existing auth/room/draft/collaboration/task/approval API. It has no demo fallback
when the backend fails. Owner-scoped controller instances cannot retarget another identity.
Room navigation waits for draft persistence, revision conflicts require explicit resolution,
late sends preserve subsequent edits, and uncertain retries reuse their original payload/ID.
UTF-16 textarea selection is converted to native UTF-8 byte offsets, including Korean/emoji.

13 Node tests pass (`draft.test.mjs`, `workspace.test.mjs`), including duplicate room-create
click prevention. The new Python contract test
runs the real TypeScript Workspace through a stdio TestClient bridge, actual HTTP middleware,
domain and SQLite. It verifies room switching, Unicode draft persistence, a real stored
message and queued collaboration, logout denial and reauthentication draft recovery. Only
Google identity is substituted. This test does not execute a provider task. The first bridge
run exposed Windows stdin encoding mismatch; explicit UTF-8 fixed the test transport.

Browser evidence under `evidence/web-live-ui/` exercises the real React/controller with an
explicit test-only transport. It verifies Enter newline, request submission, readable result
with collapsed execution metadata, per-room text restoration and logout/reauth restoration.
An initially broad query still found Mantine's hidden autosize measurement textarea after
logout; inspection confirmed its zero-height/aria-hidden state and one-character measurement
value, while the actual private composer was removed. No account text was visible on login.
1360/1024/390/320px bounds checks passed. Workspace, result and mobile captures were inspected.

TypeScript/Vite production and fixture builds pass. Fixture code is not in the production
entry; tests do not create a listening server. No real Google browser login, hosted deployment,
provider run, project import or refreshed native package is claimed. Provider setup, history
import/paging, full profile wizard and durable uncertain-send recovery after forced browser
closure remain unfinished. The full session goal is active.

## Codex web setup and atomic deployment — 2026-12-10

`CodexSettings` uses live APIs with the list/summary-row layout: existing/isolated accounts,
explicit account check, provider login, paginated targets, new conversation, owned/new worker,
room placement and first-request handoff. Account verification is distinct from a model reply.
Target selection explicitly resumes execution in Codex, not read-only history import.

Connection creation accepts an optional backward-compatible `client_id`. The new
`POST /api/rooms/{rid}/connections/{cid}/deploy` transaction checks room administration,
connection/target ownership and match, agent ownership/revision, active tasks and duplicate
bindings. It preserves existing profile/spec/character data and atomically writes binding,
membership and owner-scoped receipt. Replayed IDs with changed payloads are rejected.
The actual HTTP controller contract exposed a missing desktop adapter allowlist entry;
the specific route was added and the contract passed.

Six setup Node tests pass: uncertain create/deploy retries, existing-worker selection,
non-repetition of uncertain external conversation creation, draft-preserving handoff and
rejection of a changed binding. Three new API tests cover idempotency, ownership, revisions,
target conflicts, active work and first-task completion through the real dispatcher with
`FreshRPC`. Existing connection regressions, the expanded real HTTP/SQLite TypeScript
controller contract and HTTP auth/native adapter checks pass.

Browser rounds 9–13 under `evidence/web-live-ui/` verify account check, existing target
selection, placement, first-request recipient/focus, draft preservation and one submitted
test request. Wide and 390px summary modals were inspected. Round 11's keyboard selection
did not select a target; the disabled deploy button correctly prevented progress. A fresh
dropdown snapshot and actual option selection completed the flow without bypassing controls.
`codex-summary.png` and `codex-mobile.png` are test-transport captures, not live account
evidence. Production TypeScript/Vite build passed and offline review was regenerated.

No real provider login/task or managed server was started. Other-provider/local API settings,
history import, profile assembly, hosted-browser qualification and native package refresh
remain open. The session goal is active.
