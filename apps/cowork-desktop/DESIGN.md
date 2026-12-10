# Architecture

This application belongs to the standalone Cowork repository. The UI toolkit is fetched from a fixed GPUI Git revision; changes to Cowork do not require changes to the GPUI repository.

## Runtime

`GPUI Desktop -> cowork-client -> private JSON-lines stdio -> desktop_host -> authenticated ASGI routes -> SQLite / Orca CLI`

The native UI reuses Panel, Row and TextInput from the toolkit. The Python child process calls the same domain routes as the browser client, preserving authorization and task transitions. Dorka requires explicit Google sign-in before creating a Dorka session. The host validates the signed Google ID token, then maps its subject to a Dorka user. No password, provider token or Dorka cookie crosses the UI protocol. A temporary loopback listener receives the OAuth callback; workroom APIs remain private stdio. See `docs/GOOGLE-LOGIN.md` at the repository root.

Requests are serialized and frames are bounded to 4 MiB with a 15-second response limit. Uncertain transport failures poison the connection instead of replaying mutations. Backend idempotency keys guard duplicate task requests. On restart, uncertain remote work is marked interrupted and is not sent again.

An Orca receipt is acceptance, not completion. The adapter checks its own request/turn outcome and matches the exact unique prompt before accepting assistant output. Refused, shared, unknown, missing or unrelated results do not become success. Detaching result collection fences late output.

## UI contract

The left panel selects workrooms, the center switches between the scene, room chat and tasks, and the right panel selects team members and actions. Profiles retain name, role, persona, skill descriptions, context and existing extra settings. Binding a conversation does not itself send a message.

Chat is visible to room participants; task requests are explicit. Short fields are single-line. Document paste preserves multiline content and provides preview/removal. Each task shows requester, recipient and owner. Activity is derived from persisted task state, prioritizing current work over old completion. No invented progress percentage, internal reasoning, token count or billing is displayed.

Animation stops on connection loss and supports reduced motion. All agents currently share a replaceable provisional Sora sprite. The scene does not claim physical pathfinding or obstacle avoidance.

## Scope

The desktop is currently a single-computer, local-user product. Existing multi-user web backend code is not evidence of distributed desktop collaboration. Orca models and tools retain their own permissions; profile skill descriptions are prompt context, not installed tools. Stored folder/MCP/environment references do not grant new runtime access.

The package includes Python source and dependencies metadata, but not a Python interpreter. Windows is the validated desktop platform. One real Orca roundtrip has passed; full external keyboard/mouse/IME qualification, broader provider qualification, accessibility, multiple DPI configurations and performance comparisons remain separate checks. See the validation document for measured results and limits.
