# Orca connection analysis and live evidence

Observed on 2026-12-10 against local Orca 1.4.288. Installed executable modules were inspected read-only. No Orca implementation or private conversation dump is included in this repository.

## Structure relevant to Cowork

| Boundary observed in Orca | Why it matters to this project |
| --- | --- |
| Agent CLI maps list/read/send/wait to runtime RPC | The CLI is a transport/control client, not another LLM agent turn |
| Local runtime transport uses a named pipe/Unix socket, bounded requests and runtime identity checks | Direct connection must retain authentication, endpoint trust and restart identity checks |
| Durable mutation envelope and request receipt | Acceptance and uncertain delivery must be recoverable without a new send |
| Session account binding and provider context lineage | A target must remain attached to its owner/account and the correct conversation after resume/clear |
| Transport identities distinguish Codex app-server and Claude SDK paths | Provider-specific adapters sit below a shared task/event model |
| Runtime subscriptions and capability gates | Unsupported versions must be reported explicitly; feature presence is not execution proof |

Inspected modules include `cli/agents/agent-send-wait.js`, `cli/runtime/client.js`, `cli/runtime/connection/local-runtime-send.js`, `cli/runtime/connection/transport.js`, `shared/agent-session/lifecycle/accounts/agent-session-account-home.js`, and `shared/agent-session/conversation-context/agent-session-provider-context.js`. These are installed internal modules, not a promised public SDK. Their account/profile boundaries were inspected as code; credentials were not read or copied into this project.

The architectural recommendation is our own durable dispatch/event layer with provider-specific persistent connectors. Removing Orca does not require reimplementing its editor, bots or scheduler. A private Orca RPC fast path can diagnose overhead, but coupling the product to unpublished internal modules would trade process cost for compatibility maintenance.

## One real Orca roundtrip

The test used the actual desktop host's JSON-lines protocol and authenticated domain routes, a real existing Orca chat, and a new isolated Cowork database. Timing instrumentation wrapped the real transport calls without replacing their results. Exactly one `agent send` was observed. The prompt requested a unique one-line marker and no tools, file edits or external messages.

| Observation | Elapsed from task submission |
| --- | ---: |
| Queued state observed | 13.59 ms |
| Running/sending observed | 419.78 ms |
| Request receipt stored | 1,229.55 ms |
| Completed state and exact expected response stored | 7,705.87 ms |

The final receipt was `status=done`, `outcome=success`, `turn=own`. The exact marker response matched the task request and was saved in SQLite. `timed_out` wait responses were observations of unfinished work, not triggers for another send. Local raw receipt/task/session evidence is excluded from Git.

This is a live integration test of the stdio host, backend worker and Orca transport. It is not an external mouse/keyboard test, a live Claude test, a Dots bridge test, or a stress/performance qualification.

## Control-path measurement

To check whether CLI overhead is material, five interleaved read-only `agent.list` calls per path compared the native CLI with one resident process using Orca's installed internal runtime client. Both paths returned the same session identities. The stop rule was five samples per path; no model tasks were submitted for this experiment.

| Path | Median | Range | Samples |
| --- | ---: | ---: | ---: |
| Start Orca CLI per read | 824.59 ms | 747.24–853.71 ms | 5 |
| Resident internal runtime client | 2.87 ms | 2.68–26.03 ms | 5 |

The resident client's module startup was outside its measured RPC interval. The difference includes process/CLI initialization and wrapper checks; it does not isolate a single cause or predict model-turn speedups. The live send itself took 725.97 ms and final transcript read 561.19 ms including their CLI execution. Wait calls include the intentional wait deadline, so their full duration must not be counted as avoidable relay overhead.

These measurements support avoiding a fresh CLI process for every polling operation and favoring persistent event streams in new direct adapters. They do not show that model generation becomes hundreds of times faster, and they do not justify dropping durability, permissions or completion attribution.

## Findings applied now

Completion validation now requires an explicit `turn=own`; missing or unknown turn ownership fails closed. Regression fixtures cover both cases. The current receipt/read integration remains the compatibility baseline while the direct connector scope is designed.
