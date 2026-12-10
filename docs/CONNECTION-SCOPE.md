# Collaboration connections: scope and implementation gates

Decision date: 2026-12-10. This is the proposed direct-connection design, not a claim that these adapters are implemented.

## Product boundary

Users first sign in to **Dorka** with Google, then connect their own Codex or Claude account/runtime and existing service agents or bots under that Dorka user. Dorka authentication and provider authentication are distinct. People select these participants in the workroom, send messages or assign work, review responses and answer approval requests there. Project/thread browsing is a secondary view over the same records, not a separate primary product.

Bot support means connecting an existing bot and preserving its external identity and conversation. It does not mean building another bot engine, memory service, scheduler or model harness. A Codex thread, a Desktop chat and a cloud dot are different kinds of target. Starting a new provider session is never a substitute for connecting the requested existing target.

## First release scope

| Area | Required behavior | Completion gate |
| --- | --- | --- |
| Account/runtime connection | Provider-owned sign-in; connection status; owner and allowed workspace | Auth remains at its provider/runtime boundary; no account accidentally reused for another participant |
| Existing targets | Discover supported projects, threads, chats or bots; manually register a verified target where discovery is unavailable | Stable external identity, provider, account, host and conversation shown before sending |
| Workroom participation | Add a target as a participant, display role/owner/capabilities and choose the recipient | New workroom messages go to the intended target; ordinary room chat is not indiscriminately broadcast to bots |
| Dispatch | Send message/task once, show accepted/queued/running distinctly | Saved request ID and outbound record precede send; ambiguous delivery is not silently retried |
| Results | Stream where supported; otherwise show observed status and attributed replies | Request, target and external turn/conversation correlate; receipt is not completion |
| Approvals/questions | Route a request to the authorized human with operation details and expiry | An unrelated room participant cannot approve; expired requests cannot authorize later operations |
| Cancellation/reconnect | Cancel only when supported; otherwise detach collection; recover durable event cursor | Late output does not revive cancelled/detached work; reconnection does not duplicate execution |
| Secondary views | Browse the user's allowed projects and threads, open the original service, inspect retained results | Same task records as the workroom; no hidden duplicate conversation database |

One account-backed runtime per connection is enough initially. Additional accounts are separate connections; no global default-account switching or credential pooling. Cross-machine execution is allowed only through the particular service's supported connection; a generic fleet manager is outside this scope.

## Connection model

- `DorkaUser`: application user ID with a Google `(issuer, subject)` identity mapping; email is display metadata, not the ownership key. Current desktop authentication is implemented in `desktop_host.py`; a hosted cross-device identity service is a separate deployment step.
- `AccountConnection`: Dorka user owner, provider, runtime location, opaque credential reference, authentication status, observed version. Queries, updates and dispatches must enforce this owner before resolving runtime credentials.
- `ExternalTarget`: connection, kind (`provider_thread`, `desktop_chat`, `service_bot`), external identity, project/thread references, capability evidence and original-service link.
- `RoomBinding`: workroom participant, target, visibility, allowed requesters and approvers. Adding a participant does not expose all of its old private history.
- `Dispatch`: workroom task/message, target snapshot, client request key, provider receipt/turn references, delivery state and result state.
- `Event`: local sequence, provider cursor/event ID, dispatch, normalized kind, timestamp, source and bounded raw evidence reference.
- `Approval`: provider request ID, dispatch, owner, exact proposed operation, expiry and response receipt.

Delivery and execution are independent: `prepared -> accepted -> running -> reply_received -> completed`, with explicit `failed`, `unknown_delivery`, `cancel_requested`, `cancelled` and `detached` outcomes. Adapters without a definitive completion event can report a reply without claiming that the task finished. End-to-end exactly-once execution is not promised when a provider cannot deduplicate.

## Minimal adapter contract

`inspect_connection`, `discover_targets`, `read_events(cursor)`, `send(request_key, target, input)`, `subscribe(cursor)`, `answer_approval`, `request_cancel`, `open_original`.

Every method has a capability state: `verified`, `documented_unverified`, `unavailable`, or `unknown`. Disabled operations explain the actual limitation. Unsupported streaming does not become a fabricated animation; unsupported cancellation does not become a success message.

## Integration lanes

1. **Codex provider runtime:** a persistent app-server connection for account/thread/turn events and approvals. This is appropriate for provider sessions, not automatic access to every Desktop chat or dot. [Official app-server protocol](https://learn.chatgpt.com/docs/app-server).
2. **Existing Codex Desktop threads:** attach using a supported Desktop/daemon surface and preserve thread identity. The installed CLI exposes `queue --thread` and `--resume`, but queue success may still include a resume failure. Verify the receiving turn and answer before marking complete. Agent tools available inside the assistant are evidence of that assistant's access, not an automatically reusable public application API. [Developer commands](https://learn.chatgpt.com/docs/developer-commands).
3. **Dots/service bots:** connect the actual existing bot through a supported service channel. Official dot documentation describes ChatGPT/Slack contact continuity, while visible conversations remain separate. A general direct dot API for this app has not been established. Until a connector is verified, retain the original-service link rather than silently creating a substitute agent. [Dots messaging and memory](https://learn.chatgpt.com/docs/dots/tasks-and-memory).
4. **Existing Claude Code session/bot:** evaluate a two-way channel adapter. Channels inject into a running session and can provide a reply tool and permission relay; custom channels remain research-preview/allowlist gated. This matches connecting an existing participant more closely than launching a fresh SDK run for every message. [Channels](https://code.claude.com/docs/en/channels), [channel contract](https://code.claude.com/docs/en/channels-reference).
5. **Claude managed by our product:** use the official Agent SDK with the supported authentication model when we intentionally own a new session. Keep this separate from connecting an existing Claude bot. [SDK overview](https://code.claude.com/docs/en/agent-sdk/overview).
6. **Orca compatibility:** retain the current working adapter while direct connectors are qualified. Do not make Orca's installed private JavaScript modules a production dependency.

Claude Desktop/cloud chats and tasks are also tracked as a separate service surface. A channel into Claude Code does not establish external control of all Claude Desktop conversations. Qualify the actual bot/task API or supported connector before enabling dispatch there. [Claude product release notes](https://support.claude.com/en/articles/12138966-release-notes).

Authentication is not identical across providers. For Claude, the documented distinction is between users signing into the unmodified Claude Code binary through Anthropic's flow and a third-party application offering Claude.ai login or handling subscription tokens. Design around provider-owned login for the former; use supported API/cloud authentication for our SDK integration. Do not collect or proxy subscription credentials. This is a design constraint drawn from current documentation, not a blanket claim that connecting a user's Claude Code is prohibited. [Authentication and credential use](https://code.claude.com/docs/en/legal-and-compliance).

## Outside this scope

Full IDE/worktree management, terminal emulation, remote machine fleet administration, generic bot creation, autonomous bot-to-bot loops, automatic account rotation, billing resale, and rebuilding provider memory/agent loops. Existing provider features remain at their source; Cowork exposes the subset needed to collaborate.

## Delivery sequence

1. Keep the verified Orca roundtrip as the baseline; add the target/capability registry without changing stored Orca task semantics.
2. Implement read-only discovery for supported Codex Desktop/provider targets and a two-way Claude channel spike. Pin versions and gate experimental paths.
3. For each connector, prove one exact-target roundtrip, a second turn preserving context, approval routing, disconnect recovery, no duplicate send, and truthful cancel/detach behavior.
4. Expose qualified connectors inside the existing workroom; add project/thread filters over the same records.
5. Qualify Dots and other service bots by their real channel/identity contract. No invented universal bot API.

The live Orca test establishes only the existing adapter. None of the direct-provider or bot lanes above has yet passed Cowork's acceptance gates.
