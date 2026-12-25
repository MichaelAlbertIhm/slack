# Dorka Desktop

Run `cowork-desktop.exe` from an unpacked package. Keep it together with `host`, `assets` and `python`, the private Python that `scripts/windows_python.py` assembles. A package made without it needs Python 3.12+ and `host/requirements.txt` on the computer. The guide for users is `읽어주세요.txt`.

**Looking around without signing in** starts `host/tour_host.py` instead of `host/desktop_host.py`: one example worker per character in a temporary directory that is deleted at the end. It takes no data directory and refuses every request that would reach an account, a file or the network, so it is not a way around the login. `--tour` opens it directly.

1. Sign in to Dorka with Google. Application developers configure the Desktop OAuth client once in the login screen or through `DORKA_GOOGLE_CLIENT_FILE`; ordinary users use that application configuration.
2. Create a workroom and add an agent profile with a name, role, skills and a character. Preview its poses before saving. Use **캐릭터 변경** on a workroom card to change appearance later; the execution account and permissions are preserved.
3. If your Dorka user is the explicitly configured `COWORK_ORCA_OWNER`, select an agent, open the Orca connection dialog, choose an existing conversation and save.
4. Request a task with a title and instruction. Use the document-paste action for multiline source text; line breaks are preserved.
5. Inspect requester, recipient, state and result in the task view. Log out to return to Google sign-in.

The product currently uses Korean UI labels. A profile without an Orca binding performs deterministic local document counting, not an LLM call. Room chat is a public channel record and does not invoke Orca. Explicit task requests send the task and profile context to the bound conversation. Models and tool permissions remain controlled by Orca.

Stopping collection after remote acceptance does not cancel execution in Orca. Stop the remote turn in Orca when necessary. The app does not retry uncertain sends or report receipt acceptance as completion.

## Options

- `--python <executable>`: Python interpreter; defaults to `python/python.exe` next to the program, then `python`.
- `--data <directory>`: persistent database directory; defaults to `%LOCALAPPDATA%/CoworkDesktop/data`.
- `--host <desktop_host.py>` and `--assets <directory>`: override package resources.
- `COWORK_ORCA_EXE`: optional override for the local Orca CLI executable.

## When something goes wrong

The window opens before the host does and says why the host cannot start: no Python, missing files, another Dorka on the same data, a full disk. When the host ends later, a banner offers to connect again; nothing is sent twice, and a new start asks for the login again. Python errors are in `host-log.txt` and `tour-log.txt`, a crash of the window in `error.txt`, all in `%LOCALAPPDATA%/CoworkDesktop`.

## Workroom artwork

The six-room office fills the workroom viewport with a continuous foreground floor.
Development, research, review, meeting, lounge and operations rooms connect through
two-cell doors and a corridor loop. The background is a picture of the 3D workroom in
`apps/dorka-web`, stored with its depth in `assets/world3d`; the navigation grid
comes from the original procedural Blender assets. A character with a model in
`assets/characters3d/<id>.glb` is drawn live in 3D by `crates/dorka-stage3d`; any other
character stands in the same room as its 2D sprite. Furniture and walls hide both.
Machines, the cleaning robot, shuttles, screens, lights and particles are drawn live too.
People sit on the chairs of the map for work and meetings and rest on the sofa. Character
movement uses shortest-path routing, exclusive cell reservations and waiting/replanning; occupied
cells cannot be swapped or crossed. A six-worker parking limit per room sends overflow
to other free rooms. Clicking a room label moves the selected worker without submitting
an LLM task. Drag to pan and use the wheel to zoom; a worker-card overlay is separate.

A character with a 3D model joins with `python3 scripts/add_character.py ID NAME KIND`, which draws its 2D frames from the model. The 15 painted characters use Sora v11 and v10 modular artwork (191 transparent frames). `sora`, `ari`, `noah` and `rin` show the four gals, as saved profiles expect; the pixel originals of those four are `sora-px`, `ari-px`, `noah-px` and `rin-px`.
Movement, working, speaking, delivery, searching and waiting appear as status chips on
actors and cards. Search/speaking require explicit provider events, never role-name
guesses. Orca's coarse receipt interface only exposes sending/running/completion.
Reduced motion freezes pose animation and shows everyone at their destination. This is presentation movement, not a
remote service's execution location or a change to its task schedule.
Appearance is owned by the profile owner and persists across workrooms and restarts.
Closing the picker discards its draft. Older profiles default to Sora.

Artwork is bundled in `assets/characters`, with the catalog in `assets/characters.json`.
The optional `scripts/build_workroom_assets.py` exporter rebuilds from the local art lab;
normal builds and installations do not require that lab, Blender or a browser.
`scripts/build_office_world.py` rebuilds the navigation map and the earlier 2D room image.

The visual test uses `--workroom-smoke` with `scripts/workroom_fixture_host.py` and a
separate `workroom-fixture-*` data directory. It captures the real GPUI renderer and
exercises save/reopen/cancel through the real domain API with a test identity. It does
not verify Google login, physical mouse input or LLM execution and is not packaged.

## Local integration scenario

Create an empty evidence directory and run the built application with `--smoke --data <new-test-directory> --evidence <directory/result.json>`.
With a fresh data directory, it captures the signed-out screen (stage 0) and exits after 40 seconds. It never bypasses Google login. The historical signed-in scenario creates synthetic local data, observes stopped/completed tasks, reads real Orca conversations and saves a binding in the test database. That scenario requires an explicitly authenticated and authorized account and at least one existing Orca conversation. It sends no Orca task.

The window is created offscreen and captures its own GPU output. This exercises app-owned handlers and the real host, not external mouse/keyboard/IME interaction. Never use a production data directory for this scenario. Keep evidence local because session metadata may be present.

After exit, run `python scripts/verify_cowork_smoke.py <evidence-directory> --signed-out` to check the login gate. Omit `--signed-out` only for the authenticated workroom scenario; that checks task states, line breaks, binding, captures and package hashes.
# Conversation collaboration

Use **대화 → 작업 요청** to choose a worker, an optional reviewer and an optional
progress moderator. Enter adds a draft line; Ctrl+Enter submits; Ctrl+Shift+V pastes
multiline text with a visible draft. Ordinary room conversation does not start agents.
Results can be referenced in follow-up requests without switching to the task view.

**KPI·평가** records team goals and measured outcomes. A moderator proposes contribution
shares and an independent auditor can approve publication; without an auditor the
room owner confirms. Per-workflow cost includes monitoring and assessment tasks.
Unknown provider usage is labeled unknown. Task feedback and disputes are preserved
separately from KPI credit. This is an evaluation loop, not automatic model training.

Open a participant's **스킬** control in the role picker to toggle common instructions
or add custom skills. Runtime tool restrictions are separate; unsupported denials
block dispatch instead of claiming unavailable enforcement.

Claude and Gemini native adapter contracts are specified but not executable in this
build. Codex/Orca controls retain their actual capability limits. See
`docs/COLLABORATION-PROTOCOL.md` in the repository for the detailed contract.

# Connections and existing work

## Existing projects and chats

Open **프로젝트 · 대화 가져오기** in the left rail. First-time users with no rooms see this
entry after Dorka login; **작업실 시작** skips it and remembers completion for that account.
Choose **Codex 프로젝트 찾기** or **Claude 프로젝트 찾기**, preview a chat, select it and import.
Imported projects appear as rooms and in the import library. Open a saved chat to read it or use
**맥락으로 새 요청 작성** to prepare a new draft. This does not send a prompt or resume an old run.

Sources are this Windows user's `.codex/sessions`, `.codex/archived_sessions` and `.claude/projects`.
Only public text is imported. Reasoning, tool bodies and attachments are omitted. Discovery considers
up to 20,000 directory entries, retains at most 500 recent candidate files within that enumeration,
and has a 30-second work budget. Each chat reads at most 32 MiB / 100,000 records, drains oversized
records without loading their bodies, and retains the first user prompt plus recent public messages
within 200 messages / 120,000 characters. Individual messages are capped at 8,000 characters.
The UI reports omissions; a preview shows at most ten retained messages. Import batches allow 30 chats.

Original files are never written. A changed file requires rescanning. Repeat imports and Codex
archive moves update the same imported chat. Cancellation preserves completed chats; interrupted
jobs are not replayed automatically. Imported data is owned by the Dorka account and stored in the
existing application database outside the install directory. Original provider execution resume,
custom/remote history roots and Git-remote grouping are not implemented in this import flow.

The implementation sequence and acceptance gates are tracked in `docs/DORKA-IMPLEMENTATION-PLAN.md`.

## API connections

Open **LLM 연결 설정** in the left rail, or select a character and open **LLM 연결**.
Enter a name and an OpenAI-compatible base URL (including `/v1` when the server requires it).
Paste the API key using **키 붙여넣기**; the UI never displays its value. **키 없음** explicitly removes it.
Save, fetch models with **모델 조회**, or enter a model ID directly. Select the desired models and save again.
**응답 테스트** sends a small fixed prompt to the selected saved model. Select a worker to bind that model.
Model discovery and response tests return a check receipt immediately and run in the background.
The settings view shows checking separately from a verified model response; saving settings alone
does not verify inference. Identical running checks are deduplicated, and a result for an edited
connection is discarded. Interrupted checks are not automatically retried after restart.
Existing connections can be edited, keys replaced, and unused connections deleted. An empty key preserves
the saved key. A URL change requires re-entering the key or explicitly clearing it.

Settings live in the existing per-user database at
`%LOCALAPPDATA%\CoworkDesktop\data\cowork.sqlite3`, outside the executable and package directory.
The legacy directory name is deliberately retained to preserve existing accounts and rooms.
Packaging/updating/reinstalling application files does not replace this database. `--data` explicitly
selects a different database. Do not delete this user-data folder during reinstall. Close Dorka before
backing up the database. Keys are encrypted with Windows DPAPI and cannot be restored on an unrelated
Windows user/machine without re-entering them. There is no plaintext-key export.

This adapter supports text generation and streaming public progress. It does not execute local tools,
shell commands, or MCP calls. It can serve worker/reviewer/moderator/auditor roles, subject to their
existing permission and structured-output checks. Missing usage remains unknown. Stop detaches the
receiver; the server may continue inference. No uncertain request is automatically resent.

The local HTTP test fixture verifies model discovery, authenticated generation, public streaming,
usage accounting, ownership, key rotation, revision conflicts, redirection rejection, sanitized errors,
and reopening encrypted settings. A real user's model server has not been tested without its URL/key.

# Interaction direction

The request composer is a multiline editor: Enter/Shift+Enter insert a newline, Ctrl+Enter sends,
and standard paste/undo/redo work across lines. Private drafts save by Dorka account and room in the
existing SQLite data directory, including roles, selection and scroll. Normal close/logout waits for
save acknowledgement; forced process termination can lose the last unacknowledged edit. Concurrent
draft conflicts require choosing a version. Restart restores content and selection, not undo history.

Use the header menu's worker/account connection entry to verify an existing Codex login or configure
an isolated account, choose/create a Codex conversation and bind a worker. The worker is placed in the
current room before the first request. Claude is currently history-only; the local API adapter is text
generation only. Setup/credential confirmation does not imply that a model reply has been verified.
The native input adaptation and retained upstream license are documented in `THIRD-PARTY-INPUT.md`.

The header's attention entry groups current-room approvals, moderator holds and execution errors by
task. Expand an approval's details before allowing that single operation, or deny it. Opening its task
clears chat search and shows the originating context. Active tasks and held/blocked flows remain visible
beyond the recent-history window. Completed history is still bounded in the current snapshot.

Local API forms retain unsaved edits for each connection during this run, including a new connection
draft. Switching or closing the settings panel preserves these edits; logout/exit clears unsaved form
memory. Save before probing or binding, and use the explicit reset to discard edits. Unbound workers
are labelled document-inspection-only and have an LLM connection entry beside the composer.

The prior `output/pixel-ui-refined-brief.json` specifies a shared workshop, pixel crew and short mission
rows with quiet controls. The native workroom now exposes a collapsible mission tray, goal meters and
intervention indicators. Clicking a mission opens its related conversation; clicking a goal opens the
scoreboard. Crew portraits return to the selected character in the workroom. Multi-line results and
evidence start with a single short line and expand on demand; the complete text remains copyable.
These controls use the real task/scoreboard state. The fixture's scores and model responses are synthetic.


The UI now follows the T3 Code light-theme reference: neutral zinc surfaces, compact left navigation,
a 52px context header and a centered 736px conversation/composer column. Chat opens by default;
the game workroom is available from the context header. Settings live at the bottom of the sidebar.
The palette/geometry adaptation is recorded in `docs/DORKA-T3-UI-REFERENCE.md`; the retained T3 MIT
license is included in the package. Connection onboarding and persistent project browsing still need
further integration with this layout.

Tab/Shift+Tab navigate shared buttons and fields. Enter/Space activate a focused button. Esc closes
the active panel and returns focus to its entry point. Enter adds a request line; Ctrl+Enter sends.
App-owned GPUI key dispatch is verified separately from physical keyboard, OS IME and screen readers.

An alternative Mantine-inspired native palette/layout is available from Settings or
`--ui-style mantine`. T3 remains the default. Switching presentation preserves the request draft.
The actual Mantine React review lives in `apps/dorka-web`; see `DORKA-UI-COMPARISON.md` for the
web-first interaction review and GPUI porting criteria. The file entry is a synthetic demo;
the HTTP entry now uses the authenticated domain API. See the web README for qualification limits.

Task history provides full-room search, filtering, cursor paging and saved-result recovery.
Orca receipt recovery and Codex saved-turn recovery have been verified with actual providers
across separate host processes. Recovery does not submit a new model request. Read
`ORCA-RECOVERY-AND-REVIEW.md` for evidence and authorization boundaries.

Packages built with `--web-dir apps/dorka-web/dist` also contain production `web/` assets.
The existing `host/web_host.py` serves those assets with authenticated APIs when deployed.
Git change review is currently a web feature; packaging web assets does not start a server.
