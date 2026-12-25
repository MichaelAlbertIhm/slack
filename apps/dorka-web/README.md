# Dorka web UI and design review

Task history now includes room-wide search, state filtering, cursor paging, detail refresh,
queued cancellation and receipt-only Orca/Codex result recovery. New Codex tasks also expose
owner-only read-only Git changes and staged/worktree text diffs. These describe the current
worktree, not changes proven to belong to one task. Command exit statuses are not test-pass
claims. See [recovery and review design](../../docs/ORCA-RECOVERY-AND-REVIEW.md).

`tests/tasks.test.mjs` covers applied paging conditions, identity/selection isolation,
duplicate recovery, stale diffs and out-of-order polls. The real HTTP/SQLite controller
contract checks archive search/detail/cancellation. `tests/build-task-fixture.mjs` builds
the explicitly synthetic browser flow; it is excluded from production.

Actual Mantine React UI with two entry modes. Opening the standalone HTML over `file:`
uses the design demo. Serving `dist` through `host/web_host.py` uses `LiveApp` and the
authenticated domain API. The live UI is implemented but has not been hosted or qualified
through a real Google/browser/provider journey. It is not yet a complete native replacement.

## Build

Run in this directory:

```powershell
npm ci
npm run build
C:/Python312/python.exe build-review.py
```

The live HTTP app uses `dist/` with hashed local fonts and images. Deploy
the complete web folder together with its matching host. The comparison build
uses `dist-review/` and stays embedded in the offline HTML. After changing
Korean copy, the optional `build-ui-font.py` script can refresh the bundled
subset with fontTools and Brotli. Missing glyphs still use the original font.

Open `../../output/dorka-ui-comparison/index.html` in a browser. All runtime JS/CSS
and ship artwork is included. The default is the dark Mantine ship theme.
`?style=t3` and `?style=mantine` select the earlier light variants. The Settings menu
also switches styles. Open the ship deck and pick a crew member to select a request recipient.
The demo persists drafts, chats and messages in browser localStorage under
`dorka-design-*-v1`. Data is browser-local and is not synced to a Dorka account.

Use Settings → screen style to compare the same conversation. Settings → onboarding
previews sample provider readiness and project import. Imported records are read-only;
the context action prepares a new request and preserves existing drafts.
Enter adds a line; Ctrl/Meta+Enter records a synthetic receipt with no network request.

`server.py` is a legacy static-only host and cannot serve the authenticated API.
Use the standalone file for design review. Managed service registration was denied before
execution, so there is no active hosted URL.
Do not present the offline artifact as proof of server availability or real execution.

See [comparison and porting contract](../../docs/DORKA-UI-COMPARISON.md).

The current ship layout uses a real 12/8/4-column responsive CSS grid, 16px gutters
and an 8px vertical spacing unit. `grid.html` opens the alignment layers; the header
grid control toggles columns, vertical rhythm and region bounds independently.
Connection settings use a left selection list and 48px summary rows with one open
editor. Mobile replaces the list with a selector. Public sample connection settings
persist locally; API keys are never entered in this preview.
See [layout contract](../../docs/DORKA-WEB-GRID.md).

## Authenticated UI boundary

`LiveApp.tsx` connects Google status/start/cancel/configure, account-scoped workspace lists,
room creation and agent placement, private SQLite drafts, messages and collaboration requests,
current tasks and results, approvals and stop requests. The rail reads room members/tasks.
Codex setup supports existing/isolated accounts, refresh/login, paginated target selection or
new conversation, and atomic worker binding/placement into the selected room. Other-provider
connection setup and rich profile editing
are still missing in this entry. Existing bindings can receive requests; unbound agents
are explicitly labeled document-analysis-only. No credentials are stored by React.

Project/chat history now supports local Codex/Claude scan, project-grouped selection, public
preview, import jobs, cancellation, owner-scoped project search and paged transcripts. A history
reference chip links a selected public excerpt to a new request without replacing existing text.
This is read-only history, not resuming the original provider session.

The agent rail uses 72px cards: two text rows and an activity strip, grouped by observed state
or role. Waiting approvals/moderator holds, working, queued, idle and errors remain distinct.
The strip shows activity, not a percentage or fabricated HP/MP. Unknown usage stays unknown.

`Workspace` retains drafts per owner/room, serializes saves, prevents navigation on conflict,
preserves edits made during sends, and reuses uncertain request IDs while this page remains
open. Native UTF-8 selection offsets are converted from textarea UTF-16 offsets. Closing a
page with unsaved text or an uncertain request prompts the browser; forced closure and durable
ambiguous-send recovery across browser restart are not guaranteed.

Validation:

```powershell
node --experimental-strip-types --test tests/draft.test.mjs tests/workspace.test.mjs
node --experimental-strip-types --test tests/codex-setup.test.mjs
node tests/build-fixture.mjs
```

The browser fixture has a test-only transport and a visible test banner. It is excluded from
the production entry. `host/tests/test_web_controller.py` instead runs the actual TypeScript
controller through the HTTP middleware/domain/SQLite using a stdio test bridge; only Google
identity is substituted, no listener is started. These evidence levels are distinct.

Codex create/deploy retries retain their original payload and operation ID. The server records
receipts per owner; deployment creates/updates the profile, binds the target and adds room
membership in one transaction. An uncertain external conversation creation is not silently
retried: the provider endpoint has no verified idempotency contract. First-request handoff
rechecks the binding and preserves existing text and reviewer/moderator choices. The expanded
HTTP controller test uses a deterministic Codex RPC double as well as the Google identity double.

## 3D workroom

`src/world3d/room/` builds the six-room workroom with three.js. `createWorkroom()` returns the
scene group, lights, camera rig and effects; the caller owns the renderer, canvas and loop.
All geometry and shaders are procedural, so no model or texture files are fetched.

- `map.ts` reads the desktop app's `office-world.json`. Rooms, doors, furniture cells and walkable
  cells are therefore the same in both apps. One cell is 1.6 m, and the default camera uses the same
  projection as `scripts/build_office_world.py`. The flat `office-world.png` predates the present map.
- `furniture.ts` holds the pieces the map places. `decor.ts` holds each room's own props, wall pieces
  and floor markings. The test checks that neither reaches into a walkable cell.
- `arrange.ts` fills the far walls, the deck's edge and the rug places from the pieces in `src/world3d/furniture/`. The seed
  changes with the viewer's calendar day; pass `createWorkroom({furnishing: 1})` for one fixed arrangement.
  Pieces keep off doorways, signs, chairs and walkable cells. `taken` in `decor.ts` lists what a room already holds there.
- `stations.ts` holds what stands at a map seat with a `use`: keyboard, treadmill, cat, telescope, robot to repair.
  Sizes follow the clip of the same name.
- `life.ts` holds things that move on their own. Doors light up when `effects.footstep` is called nearby,
  and desks when `effects.work` is called at their seat.
- `Kit.inked` adds dark shells around solid parts, which match the character outlines.
- `Kit.assemble` bakes everything that never moves. It drops faces that point away from the camera, whose
  direction is fixed, and one mesh of simple shapes throws all shadows. `lamps.ts` stores the room lamps in
  the vertices, so the scene has one real light and a hemisphere. If the camera ever turns, change `VIEW` there.
- `navigation.ts` is a port of `cowork-desktop/src/navigation.rs`. Change the two together.
- `hidden` in the map lists cells behind tall furniture: workers walk through them but do not stop there.
- `seats` in the map are the chairs. A worker synced with `seat: true` takes a free chair in its zone and
  gets `seated` on arrival; without one it stands. Nobody walks across a chair. Sofa seats have a `front`,
  the only cell they are entered from. `use` marks a standing place with something to do, like the arcade. Desk and chair sizes in
  `furniture.ts` fit the seated clip, so change them only together with it.
- The planet, the deck and the lamps follow the viewer's clock. Pass `createWorkroom({hour: 12})` for stable stills.
- Reduced motion freezes moving parts, particles and camera easing. Floor rings remain, because
  they show selection, work and alerts.

```powershell
node --experimental-strip-types --test tests/world3d/room.test.mjs
npm run dev   # then open /tests/world3d/room-preview.html
```

The preview page uses plain capsules in place of characters and is not part of any build.

## 3D character engine

**작업실** in the live header or mobile dock opens the 3D workroom. `src/world3d/open.ts` joins the
engine (`src/world3d/engine`), the room and navigation (`src/world3d/room`) and the character files in
`apps/cowork-desktop/assets/characters3d`. It is built as `dorka-3d.js` and loads on first use, so chat
does not download three.js. The host, packaging and release checks list that file and `.glb` assets.

Task state picks the clip, movement overrides it with `walk`, and a character without a valid GLB
appears as its 2D portrait. Reduced motion shows still poses at the destination. Without WebGL 2 the
dialog lists workers and their states. The asset format is in
[the 3D character contract](../../docs/CHARACTER-3D-CONTRACT.md); check files with
`node tests/world3d/validate-3d-assets.mjs [file or folder]`.

## 3D furniture

`src/world3d/furniture/` lists the pieces that furnish the workroom: 1,429 of them in 98 kinds and 1,008 designs. A
design in several sizes gives several pieces; a repainted copy does not count. `pieces` is the whole list and `piece(id)`
finds one. `build(kit, look)` draws it with its front to +Z. `piece.ts` says where each `mount` (stand, hang, top, floor,
rug) has its origin and how large it may be.

To add a design, put an entry in a `family()` call: a name, one size per size key, and a function that draws with the
`Pen`, whose origin is the middle of the footprint. Ids are built from kind, design and size, so do not rename them.
The test checks that ids, names and shapes are unique, that pieces keep to their size, and what they cost to draw.

```sh
node --experimental-strip-types --test tests/world3d/furniture.test.mjs
npm run dev   # then open /tests/world3d/furniture-preview.html?kind=sofa,lab
```
