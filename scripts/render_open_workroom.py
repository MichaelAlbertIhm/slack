"""Render an open foreground from the existing Blender room without changing its projection.

blender --background --factory-startup --python-exit-code 1 --python scripts/render_open_workroom.py
The source blend and other chats' artwork are read-only. Only the Dorka foreground changes.
"""
from pathlib import Path
import hashlib
import json
import bpy

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'blender-pixel-lab/v3/output/spacecraft-workshop.blend'
OUT = ROOT / 'apps/cowork-desktop/assets'
EVIDENCE = ROOT / 'evidence/open-workroom'


def main():
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    scene = bpy.context.scene
    assert scene.camera.data.type == 'ORTHO'
    projection = {'position': list(scene.camera.location), 'rotation': list(scene.camera.rotation_euler),
                  'scale': scene.camera.data.ortho_scale}
    changed = []
    for obj in list(bpy.data.objects):
        if obj.name.startswith(('deck.structural_base', 'deck.outer_trim', 'deck.edge_inlay')):
            obj.hide_render = True
            changed.append(obj.name)
    floor = bpy.data.objects['deck.continuous_surface']
    floor.location.x, floor.location.y = 29, -29
    floor.dimensions = (82, 82, floor.dimensions.z)
    primary = bpy.data.objects['deck.primary_walkway']
    primary.location.y, primary.dimensions.y = -29, 82
    cross = bpy.data.objects['deck.cross_walkway']
    cross.location.x, cross.dimensions.x = 29, 82
    bpy.context.view_layer.update()
    assert all(abs(floor.dimensions[i] - 82) < .001 for i in (0, 1))
    scene.render.resolution_x, scene.render.resolution_y = 1152, 832
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.film_transparent = True
    scene.render.filepath = str(OUT / 'room-open.png')
    bpy.ops.wm.save_as_mainfile(filepath=str(EVIDENCE / 'room-open.blend'), copy=True)
    bpy.ops.render.render(write_still=True)
    result = {'blender': bpy.app.version_string, 'source': SOURCE.relative_to(ROOT).as_posix(),
              'source_sha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
              'camera_unchanged': projection == {'position': list(scene.camera.location),
                 'rotation': list(scene.camera.rotation_euler), 'scale': scene.camera.data.ortho_scale},
              'floor_dimensions': list(floor.dimensions), 'hidden_front_edges': changed,
              'output_sha256': hashlib.sha256((OUT / 'room-open.png').read_bytes()).hexdigest()}
    assert result['camera_unchanged']
    (OUT / 'room-open.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    print('RESULT ' + json.dumps(result))


main()
