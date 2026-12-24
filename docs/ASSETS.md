# Artwork provenance

The provisional Sora frames were generated for this project with the image-generation tool, then normalized from the full-body sprite experiment to a 96 x 112 canvas with foot anchor (48, 104). Selected clips are idle/S, walk/SE, work/SE, success/S and blocked/S. They are provisional visual assets rather than a model capability claim.

The spacecraft background is a rendering of original procedural Blender meshes authored for this project's spacecraft experiment. The source scene has twenty seats and modular equipment. No GPUI toolkit artwork is redistributed.

`apps/cowork-desktop/assets/provenance.json` records source snapshot hashes and clip mapping. The optional `scripts/prepare_cowork.py` importer accepts explicit source paths and does not modify its inputs. The checked-in assets are sufficient for building; the original research directories are not required.

The 3D workroom in `apps/dorka-web/src/world3d/room` is original procedural geometry and shader code written for this project. It uses the MIT-licensed three.js library and no third-party models or textures.

`apps/cowork-desktop/assets/world3d` is that 3D workroom rendered once for the desktop app: the picture (`deck.png`), its depth (`depth.png`, 16 bits in red and green), the backdrop by day, at night and at sunset (`space.png`, `space-night.png`, `space-dusk.png`), what the light at night and at sunset changes on the deck (`shade-night.png`, `shade-dusk.png`), the camera (`world.json`), every room with its lights in the alarm colour (`alarm-<room>.png`, places in `alarms.json`), and the shapes of what moves (`moving.json`). Rebuild it after a change to the room by running `node tests/world3d/bake-desktop.mjs` in `apps/dorka-web`, with Playwright available to Node.

## Application icon

`apps/cowork-desktop/assets/app-icon.ico` shows the 3D character Pip. It is drawn by `--example icon` of `crates/dorka-stage3d` and put on its background by `scripts/build_app_icon.py`.
