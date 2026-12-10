# Validation scope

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
