# Validation scope

The source was separated from the GPUI workspace into this repository. GPUI remains a Git dependency pinned to `c40eb146ea2797ecdfbace3d443c5c72e58dba27`; its private source/history is not part of this repository.

The existing implementation passed 25 Python tests and two Rust state tests. Tests cover authorization, idempotency, stop behavior, receipt handling, restart fencing and the real stdio host protocol. A native integration run created a room, profile, message and two local tasks, observed persisted stopped/completed states, preserved multiline input, listed two real Orca conversations and saved a binding in an isolated test database. The run sent no Orca task.

Native screenshots come from the application's own GPU capture and synthetic local fixture. External GUI automation was blocked by the host antivirus, so mouse/keyboard/IME end-to-end testing was not completed. Live model generation was not tested. Known toolkit compiler warnings and pending qualifications are not hidden by the passing tests.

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
