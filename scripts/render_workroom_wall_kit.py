"""Render reusable transparent wall modules and a labeled inspection sheet in Blender."""
import json
from pathlib import Path

import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'art/workroom-walls'


def main():
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/'evidence/office-world/office-world.blend'))
    scene = bpy.context.scene
    for collection in list(scene.collection.children):
        if collection.name != 'RenderRig':
            scene.collection.children.unlink(collection)
    with bpy.data.libraries.load(str(OUT/'wall-kit.blend'), link=False) as (source,target):
        target.collections = ['Dorka.WallKit']
    kit = target.collections[0]
    groups = {group.name.split('.')[1]:group for group in kit.children}
    gallery = bpy.data.collections.new('Dorka.WallPreview')
    scene.collection.children.link(gallery)
    camera = scene.camera
    camera.data.type = 'ORTHO'
    target_point = Vector((0,0,.46))
    camera.location = target_point + Vector((4,-4,4))
    camera.rotation_euler = (target_point-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = 2.7
    scene.render.resolution_x = scene.render.resolution_y = 256
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    manifest = json.loads((OUT/'wall-kit.json').read_text())
    for ports,group in groups.items():
        gallery.children.link(group)
        bpy.context.view_layer.update()
        scene.render.filepath = str(OUT/f'{ports}.png')
        bpy.ops.render.render(write_still=True)
        pivot = world_to_camera_view(scene,camera,Vector((0,0,0)))
        manifest['modules'][ports]['image_size'] = [256,256]
        manifest['modules'][ports]['pivot_px'] = [round(pivot.x*256,3),round((1-pivot.y)*256,3)]
        gallery.children.unlink(group)
    (OUT/'wall-kit.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')

    text_mat = bpy.data.materials.new('Dorka.WallPreview.Text')
    node = text_mat.node_tree.nodes.get('Principled BSDF')
    node.inputs['Base Color'].default_value = (.75,.85,.91,1)
    node.inputs['Emission Color'].default_value = (.75,.85,.91,1)
    node.inputs['Emission Strength'].default_value = 1
    right = Vector((1,1,0)).normalized()
    up = Vector((-1,1,0)).normalized()
    screen_up = camera.rotation_euler.to_quaternion() @ Vector((0,1,0))
    for i,(ports,group) in enumerate(groups.items()):
        center = right*((i%5-2)*3.7) + up*((.5-i//5)*6)
        for original in group.objects:
            obj = original.copy()
            gallery.objects.link(obj)
            obj.location = center
        label = bpy.data.curves.new('WallLabel.'+ports,'FONT')
        label.body = manifest['modules'][ports]['kind'].upper()+' / '+ports
        label.size = .28
        label.align_x = 'CENTER'
        label.materials.append(text_mat)
        obj = bpy.data.objects.new('WallLabel.'+ports,label)
        gallery.objects.link(obj)
        obj.location = center-screen_up*1.05
        obj.rotation_euler = camera.rotation_euler
    camera.data.ortho_scale = 19.5
    scene.render.resolution_x, scene.render.resolution_y = 1536,768
    bpy.context.view_layer.update()
    scene.render.filepath = str(OUT/'wall-kit.png')
    bpy.ops.render.render(write_still=True)
    print('RESULT '+json.dumps({'modules':len(groups),'preview':str(OUT/'wall-kit.png')}))


main()
