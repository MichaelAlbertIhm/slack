# Dorka Desktop

Run `Run-Cowork.cmd` from a prepared package. Keep the executable, `host` and `assets` together. Python 3.12+ and `host/requirements.txt` must be installed; Python is not bundled.

1. Sign in to Dorka with Google. Application developers configure the Desktop OAuth client once in the login screen or through `DORKA_GOOGLE_CLIENT_FILE`; ordinary users use that application configuration.
2. Create a workroom and add an agent profile with a name, role and skills.
3. If your Dorka user is the explicitly configured `COWORK_ORCA_OWNER`, select an agent, open the Orca connection dialog, choose an existing conversation and save.
4. Request a task with a title and instruction. Use the document-paste action for multiline source text; line breaks are preserved.
5. Inspect requester, recipient, state and result in the task view. Log out to return to Google sign-in.

The product currently uses Korean UI labels. A profile without an Orca binding performs deterministic local document counting, not an LLM call. Room chat is a public channel record and does not invoke Orca. Explicit task requests send the task and profile context to the bound conversation. Models and tool permissions remain controlled by Orca.

Stopping collection after remote acceptance does not cancel execution in Orca. Stop the remote turn in Orca when necessary. The app does not retry uncertain sends or report receipt acceptance as completion.

## Options

- `--python <executable>`: Python interpreter; defaults to `python`.
- `--data <directory>`: persistent database directory; defaults to `%LOCALAPPDATA%/CoworkDesktop/data`.
- `--host <desktop_host.py>` and `--assets <directory>`: override package resources.
- `COWORK_ORCA_EXE`: optional override for the local Orca CLI executable.

## Local integration scenario

Create an empty evidence directory and run the built application with `--smoke --data <new-test-directory> --evidence <directory/result.json>`.
With a fresh data directory, it captures the signed-out screen (stage 0) and exits after 40 seconds. It never bypasses Google login. The historical signed-in scenario creates synthetic local data, observes stopped/completed tasks, reads real Orca conversations and saves a binding in the test database. That scenario requires an explicitly authenticated and authorized account and at least one existing Orca conversation. It sends no Orca task.

The window is created offscreen and captures its own GPU output. This exercises app-owned handlers and the real host, not external mouse/keyboard/IME interaction. Never use a production data directory for this scenario. Keep evidence local because session metadata may be present.

After exit, run `python scripts/verify_cowork_smoke.py <evidence-directory> --signed-out` to check the login gate. Omit `--signed-out` only for the authenticated workroom scenario; that checks task states, line breaks, binding, captures and package hashes.
