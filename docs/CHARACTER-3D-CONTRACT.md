# 3D character asset contract, v1

Shared by the engine, the character models, the action clips and the 3D workroom.
`apps/dorka-web/tests/world3d/validate-3d-assets.mjs` checks the rules marked **[checked]**.

## Runtime

- three.js `0.188.0`, exact pin, WebGL2, in `apps/dorka-web`. The engine owns the dependency, renderer, canvas and loop.
- sRGB output, `NeutralToneMapping`, exposure 1, PCF soft shadows. The room supplies the lights.
- The page CSP blocks `blob:` and `data:` fetches, so runtime GLBs cannot embed textures. See Materials.

- The desktop app does not run three.js. `crates/dorka-stage3d` reads the same GLBs and clips, draws the characters on the CPU and hides them behind the baked room by its depth map (`assets/world3d`, see ASSETS.md). Machines, vehicles, screens and lights come from `moving.json` there; their motion is repeated in `crates/dorka-stage3d/src/moving.rs`, so change it together with `room/furniture.ts` and `room/life.ts`.

## Space

- 1 unit = 1 metre, Y up, right-handed. Floor at y = 0.
- Characters face **+Z**. The character's own left side is **+X**.
- The model origin is on the floor, between the feet.
- Body height is 1.6 m nominal, 1.3 to 1.9 m including hat, ears or hair. **[checked]**
- Navigation grid: `x = (col - 15.5) * 1.6`, `z = (row - 11.5) * 1.6`.
- The stage draws characters at `ACTOR_SCALE = 1.75`, because the 2D sprites are also oversized against the furniture. Models and clips are authored without this scale.

## Files

All 3D character files live in `apps/cowork-desktop/assets/characters3d/`, so a native renderer can use them too.

| File | Owner | Content |
| --- | --- | --- |
| `<id>.glb` | models | One rigged character. `id` as in `characters.json` |
| `clips.glb` | clips | The skeleton without a mesh, plus every shared clip |
| `clips.json` | clips | Clip metadata, see Clips |

glTF 2.0 binary, self-contained, no Draco, Meshopt or KTX2 compression. A character GLB may hold a clip with a shared name; it overrides the shared clip for that character. A missing character GLB falls back to the 2D portrait.

## Skeleton

Names follow VRM humanoid naming. They contain no `.`, `:`, `/`, `[` or `]`, because three.js strips those characters from node names.

```
root
└ hips
  ├ spine ─ chest ┬ neck ─ head
  │               ├ leftShoulder ─ leftUpperArm ─ leftLowerArm ─ leftHand
  │               └ rightShoulder ─ rightUpperArm ─ rightLowerArm ─ rightHand
  ├ leftUpperLeg ─ leftLowerLeg ─ leftFoot
  └ rightUpperLeg ─ rightLowerLeg ─ rightFoot
```

- All 20 nodes are required, with this exact parenting. **[checked]**
- The rest pose is a **T-pose**: arms straight along ±X, palms down, legs straight down, feet pointing +Z.
- **Every bone has an identity rest rotation and unit scale.** Local axes equal model axes in the rest pose. Only rest translations differ between characters. This is what lets one clip library drive every character. **[checked]**
- So `leftUpperArm` rotated about Z by -90° hangs the left arm down, and `leftLowerLeg` rotated about X by +90° bends the knee backwards.
- Optional secondary bones (hair, ears, tails, scarves) are named `spring_<name>` and may be parented to any bone. The engine moves them; clips must not.
- At most 48 bones and 4 influences per vertex. **[checked]**

## Clips

- Keys are relative to the identity rest pose. In place, no root motion, 30 fps keys, linear interpolation.
- Rotation tracks on the bones above; a translation track on `hips` only. No scale and no morph tracks. **[checked]**
- `hips` translation is the full local position in the clip file's own skeleton. The engine rescales it by hip height for each character.
- Looping clips end on their first pose.
- Required: `idle`, `walk`, `work`, `talk`, `inspect`, `blocked` (loops) and `success` (one-shot, ends in the idle pose). **[checked]**
- Optional, with fallback: `wait` to `idle`, `deliver` to `talk`, `offline` to `idle`, `desk` to `work`, `chat` to `talk`, `rest` to `idle`, `nap` to `offline`, `listen` to `chat`, `carry` to `walk`, `gossip` to `rest`, `greet`, `clap`, `play` and `drink` to `idle`. `carry` is the walk of someone who delivers, with the same length and speed as `walk`. The stage chooses `listen` and those from `carry` on itself: people awake on the sofa take turns to `gossip`, at a table one person talks for 11 to 14 seconds while the others `listen`, and a standing idle worker gives a one-shot `greet` to someone who walks by, claps for a colleague's success, plays at the arcade machine in the lounge, or has a coffee (`drink`) if the model has `prop_mug`. `desk`, `chat`, `rest` and `nap` are those states on a chair or sofa: the actor stands on the seat cell, and `enter` and `exit` move the hips onto the chair and back.

`clips.json`, all fields but `loop` optional:

```json
{"version":1,"clips":{
  "walk":{"loop":true,"speed":1.9},
  "work":{"loop":true,"props":["laptop"]},
  "sit":{"loop":false},
  "stand":{"loop":false},
  "read":{"loop":true,"enter":"sit","exit":"stand"},
  "success":{"loop":false}
}}
```

`speed` is the ground speed in m/s at playback rate 1, for a 1.6 m character. The actor crosses one 1.6 m cell in 0.48 s, which is 1.9 m/s in unscaled model space.

`enter` and `exit` name one-shots around a loop, such as sitting down and standing up. **[checked]** `enter` ends on the first pose of the loop, which then starts at its first frame. `exit` starts from any point of the loop with a 0.12 s blend. The props of the loop stay visible in both. A worker finishes `exit` before walking away, so keep it under 1 s. Two loops with the same `enter` and the same `exit`, such as `chat` and `listen`, fade straight into each other.

The engine scales the hips' movement to each character's hip height, except on furniture: `desk`, `chat`, `listen`, `rest` and `nap` keep the hips exactly where the clip has them, and their `enter` and `exit` blend between the two.

A clip named `<clip>_<character id>`, such as `walk_pip`, replaces `<clip>` for that character. Its `clips.json` entry only needs the fields that differ. Keep `clips.glb` under 1,500 KiB. **[checked]**

`cheer` is optional: a one-shot that starts seated at a desk, celebrates on top of the chair and ends in the first pose of `idle` on the floor. The engine shows it instead of `<exit>` and `success` for whoever succeeds from `desk`, `chat` or `listen`.

### Places and breaks

`stations` in `office-world.json` are places to stand at a piece of furniture. Their `use` is the name of the clip that plays there, and nobody is sent to a station whose clip does not exist. Idle workers move between the sofa and `play`, `water`, `music`, `drink`, `workout`, `pet` and `observe`; those who wait for a request `repair`; those who search may `read`; and with three or more at the meeting table one of them stands at the board to `present` while the others `listen`. `play`, `water`, `music`, `repair`, `workout`, `pet` and `observe` are played upright, without the lean towards the camera, so that hands meet the furniture.

Two stations that name each other as `partner` are a place for two, such as `pingpong`. Two idle people are sent there together and leave together. Both stand facing each other, and the clip plays only while both are there. The engine sets its time from one shared clock: the lower cell is at 0 and the other one sixteenth of a loop later. Such a clip is one loop without `enter` or `exit`, of the same length for everybody, with eight hits at equal distances and the first at time 0, so that the two hit in turn. Something both use, such as the ball, is drawn by the room.

`exercise` and `dance` are also done by a group, all at the same phase from time 0 once everybody is there: three or four idle people do `exercise` in the corridor for two rounds, and two or three `dance` in the lounge for two rounds while somebody plays `music`. Both are plain loops. Two people play `rps` anywhere in the corridor, 1.75 m apart and facing each other, for two loops of 9.6 s with the second one half a loop later. Every second time they finish with `high_five`, a one-shot that both start at the same moment. Its `palm` in the manifest (metres to the person's left, up and ahead, before the actor scale) places the two so that the hands meet. Three or four people pose for a `photo`, one loop of 8 s, now and then and soon after somebody's `success`; the light of the camera comes at 2.4 and 6.0 s. Three people `huddle`, one loop of 4.8 s, now and then and soon after a meeting: each stands 0.91 m from the middle and faces it, one on either side and one behind. The floor for each is `floors` in `room/map.ts`.

Idle workers also take breaks, 47 s apart: standing `drink` (12 s), `stretch` (6 s), `dance` (16 s) and `yawn` (5 s), on the sofa `phone` (20 s) and `snack` (16 s). `phone` and `snack` share `enter` and `exit` with `rest`. A clip that lists a prop which the model lacks is skipped.

When a state begins on screen its loop starts at the first frame, so put the readable part first. Only `idle`, and whatever plays when the view opens, start at a random phase.

Clips that must meet furniture or a prop exactly go in `clips/<character id>.glb` with their entries in `clips/<character id>.json`, solved on that character's own joints and under plain names such as `desk`. They replace the shared clips of the same name and are played unscaled. A character appears once this file is there, so keep it under 500 KB. Clips for stations and breaks go in `pastimes/<character id>.glb` and `.json` in the same way: they load one after the other when everybody has appeared, and the shared versions play until then.

## Materials and faces

- Base colour comes from the material `baseColorFactor`, optionally multiplied by vertex colours (`COLOR_0`). **No textures.** **[checked]**
- The engine replaces materials with cel shading and adds the lines: a heavy one around the whole figure, 2.2 percent of its height or more, and one of about 1.2 percent between its parts. Their colour is `asset.extras.ink` of the model (such as `"#0c0810"`), or `#2c1714` without it, measured on the pixel art. Three more optional entries in `asset.extras` choose a bolder style: `shade` (a tint for the shade of all coloured surfaces), `white` (the shade of white ones) and `gloss` (0 to 1, a white patch as the hair highlight). Do not model an outline, and do not paint shadows or highlights into vertex colours: use the plain lit colour.
- The start of the material name picks the shading:

  | Prefix | For | Shading |
  | --- | --- | --- |
  | `face_` | The face | Almost no shade, takes no cast shadow |
  | `skin_` | Hands, neck, legs | Warm shade |
  | `hair_` | Hair, brows | Neutral shade, highlight band |
  | `fur_` | Animal heads, limbs, tails | Warm shade, takes no cast shadow |
  | `flat_` | Eyes, mouth, screens | Unlit, no outline |
  | any other | Clothes and props | Warm grey shade |

  A name that ends with `_noline` gets no outline.
- The engine turns `neck` and `head` a little on top of every clip: glances, and towards a listener while talking.
- Optional morph targets, driven by the engine: `blink`, `mouthOpen`, `smile`, `frown`.
- A mesh node named `prop_<name>` (for example `prop_laptop`) is hidden unless the current clip lists `<name>` in `props`. Parent it to the bone that carries it. In use: `prop_laptop` (work), `prop_tablet` (inspect), `prop_parcel` (deliver).

## Budgets per character **[checked]**

At most 24,000 triangles, 6 materials and 1.2 MB. Use less where it looks the same: the outline and shadow draw each triangle again. The stage must hold 20 characters on a phone.

A primitive may name a second index accessor for small sizes, `"extras":{"coarse":12}`, over the same vertices. It is drawn when the character is under 150 screen pixels tall, as in the view of the whole deck. Aim for 4,000 to 6,000 triangles per character.

## State mapping

`worker_status.rs` stays the reference for which status plays which clip; `src/world3d/engine/status.ts` is its web counterpart. Movement on the grid overrides the status clip with `walk`.
