# Dorka collaboration protocol v1

This version defines the app's collaboration contract against **Codex, Claude Code
and Gemini CLI**, rather than assuming their wire protocols are interchangeable.
Official sources were reviewed on 2026-12-10. The authenticated `/api/protocol`
endpoint exposes versioned request schemas and the provider capability boundaries.
The app's REST-shaped commands travel over its private JSONL host connection.

## Provider contracts and qualification

| Provider surface | Native integration | Public progress and intervention | Dorka status |
| --- | --- | --- | --- |
| Codex app-server | Bidirectional JSON-RPC over JSONL; thread/turn identities | Agent-message events; active-turn steering has an expected-turn guard; interruption has a terminal outcome | Existing direct adapter, read-only sandbox; current change adds usage observation. Steering is not enabled. No new live qualification here. |
| Claude Code Agent SDK | SDK-managed streaming session with session resume | Public text stream; interruption followed by new input | Contract specified; adapter not implemented |
| Gemini CLI ACP | Initialize/authenticate, negotiate capabilities, create/load session, prompt | Public message updates; cancel and follow-up; permissions relayed to client | Contract specified; adapter not implemented |

These are integration surfaces for coding agents. They do not establish access to
arbitrary Desktop chats, cloud bots or web conversations. An existing bot must use
its supported connection, preserving its real identity. The Orca compatibility
adapter remains available and does not become the protocol for the other providers.

Sources: [Codex app-server](https://learn.chatgpt.com/docs/app-server),
[Claude streaming sessions](https://code.claude.com/docs/en/agent-sdk/streaming-vs-single-mode),
[Claude permissions](https://code.claude.com/docs/en/agent-sdk/permissions),
[Gemini ACP mode](https://geminicli.com/docs/cli/acp-mode/).

## Imported history in a task

Read a selected transcript with `GET /api/history/chats/{id}`. The owner receives
a bounded `reference` and opaque `history_version`. Store the version with
`history_chat_id` in the private draft and send both on a new collaboration.
A version is tied to the exact provider/title/excerpt, source identity, project
and source room. Import time and display tags do not affect it. A legacy server
without a version can still display its records. Update it before attaching.

When a submitted version is missing or differs, the host rejects the new task
with HTTP 409 and `code=history_changed`. Keep the draft and assignments.
Show the current excerpt for explicit approval before updating the version.
A moved source requires a new choice in its destination room. Never automatically
resubmit. A retry of an already accepted identical request keeps the original
receipt even if the source changed, including pre-version receipts.

The assigned worker and designated review and moderation agents may receive
the excerpt. Their public output may quote it. Shared room responses omit
execution context and private chat IDs. An authorized requester can read
`history_attachment` from the linked task detail while still a room member.
An archived entry contains the exact submitted reference plus title, provider
and optional disambiguation tag. A legacy entry with `archived=false` has
no separate snapshot. Never infer a historical excerpt from today's transcript.
This contract covers structured attachments. Text pasted into the public request
body is visible to room members.

## Draft delivery and receipts

When the private draft GET advertises `consume_on_send`, a composer can include
the saved positive `draft_revision` on the initial message or collaboration.
The host checks the authenticated user, room, revision, mode, normalized text
and applicable recipients and references in the write transaction. A stale
request returns 409 with `code=draft_changed`. A successful send clears the
sent text and cursor, removes task references only on task sends, and advances
the revision by one. Failed validation rolls back the change. An accepted
`client_id` is resolved before these checks and never consumes another draft.

For a lost response use `GET /api/rooms/{rid}/receipts` with the original
`client_id` and `kind=messages` or `kind=collaborations`. The read returns
only the current sender's linked receipt identifiers. An empty result is
inconclusive. A retry must preserve the original command, revision and ID.
The client serializes automatic saves until this read or submission finishes.
Edits still awaiting a save are local to the live tab.

## Identity and delivery

Every dispatch retains the Dorka requester, connection owner, target snapshot,
room, task ID, and provider conversation/turn receipt. A collaboration connects
the human request message, execution task, review task and moderation observations.
Provider events never get to nominate their own Dorka sender or owner. Runtime
adapters bind them to the authenticated dispatch and reject mismatched turns.

`client_id` makes repeated identical start/evaluation/feedback commands idempotent.
Changing a payload under the same ID is a conflict. Atomic database transactions
precede external sends. Unknown delivery is not retried automatically. Restarted
in-flight tasks become interrupted; downstream steps do not silently resume.

## Conversation workflow

The first executable workflow is bounded: one worker, optionally one reviewer.
Only the selected message or completed result is added as reference context, plus
a snapshot of the team's KPI criteria. This does not remove pre-existing context
from the provider's own conversation. The transcript distinguishes requests,
public progress, results, approvals, handoffs and interventions.

The reviewer receives the original request, selected context and worker result.
Long handoffs are rejected for manual selection instead of silently truncating the
work product. Changes to reviewer settings, connection, sharing or room membership
block automatic handoff. Stop fences downstream scheduling. Orca detach means the
external run may continue; Codex interruption waits for the provider outcome.

## Moderation

A separately selected moderator observes only assistant text already exposed to
the user. It does not receive hidden reasoning, raw tool arguments, provider
credentials or unrelated private chat history. Streaming observation depends on
what the connected runtime actually exposes; no progress is fabricated.

Observation is limited to three checks per workflow, at least 15 seconds apart
while running, with a final check when the public result changes. Each check
records its source task, public-text digest and the recent 4,000-character excerpt.
The moderator returns a strict JSON object with `action` (`continue` or `hold`),
`reason`, `quote` and `correction`. A hold requires a verbatim observed quote and a
correction. Invalid output, missing public evidence or exhausted observation budget
holds the workflow for human attention. Holds block handoff and request stopping
active tasks; they do not claim immediate cancellation or native steering.

## KPI, contribution and independent audit

Each KPI has a baseline, target, current measured value, unit and written evaluation
criterion. Criteria are included in task context. A human supplies the measurement
and its evidence; the moderator proposes contribution shares over actual worker,
reviewer and monitoring participants. Token consumption alone is not contribution.

An auditor must be independent of the task's eligible recipients and grading
moderator. It receives the measurement, public artifacts and proposed shares, then
approves or rejects. An approved audit publishes atomically; without an auditor,
the room owner must confirm the proposal. The app does not count an evaluation
twice or apply it to a stale KPI revision. Source measurements are not made true
merely because a model approves them; external metric collectors are a future gate.

Points are `100 * (new value - previous value) / (target - baseline)`, distributed
by shares summing to one. This supports increasing and decreasing targets and
negative contributions. The board preserves the measurement and allocation ledger.
It is an incentive/evaluation loop, not implemented reinforcement-learning training.

Codex usage is counted only when the matching turn's cumulative observation can be
subtracted from an observed pre-send thread baseline. Missing baselines remain
unknown. Claude's SDK has different per-step, per-turn and resumed-session scopes;
its future adapter must deduplicate message IDs and distinguish main-loop/subagent
usage. Gemini ACP usage remains unknown until a version-specific event contract is
qualified. Room totals and per-workflow totals include observation, grading and audit
tasks. See [Claude usage scopes](https://code.claude.com/docs/en/agent-sdk/cost-tracking).

## Reciprocal feedback

Feedback addresses a particular task's requester or executor and distinguishes
delegation, execution, review and cooperation. Each entry has a 1–5 rating, a
verbatim request/result quote, a concrete improvement and an authenticated author.
Reviewer-produced entries are ingested only from the bound review task's completed
output. Human clients cannot spoof an agent author. Room members can append disputes
and corrections without erasing the original record. These are contextual opinions,
not global judgments of a person's character and not automatic KPI deductions.

## Common skills and runtime tools

Defaults: web research, file reading, file writing, shell verification, browser
operation, evidence synthesis, handoff and review. Owners can disable individual
instruction skills and add or disable custom ones. Skill instructions describe
methods; they do not install tools or grant permissions.

Tool-denial policies are separate. The current Codex connector can enforce its
read-only filesystem boundary. Unsupported per-tool restrictions reject dispatch
instead of falsely displaying successful enforcement. Native Claude/Gemini policy
mapping requires their adapters and runtime qualification before exposure.

## Remaining gates

The executable feature is sequential worker/reviewer orchestration with bounded
monitoring and evaluation. Parallel dependency graphs, native steering, Claude and
Gemini transport implementations, automatic external KPI collectors, actual model
training, and complete keyboard/IME/accessibility qualification are not complete.
Native fixture captures and provider-shaped test packets are not live service proof.
