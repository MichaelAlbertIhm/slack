"""Check saved wall geometry against the real navigation graph in Blender."""
import json
from pathlib import Path

import bmesh
import bpy
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]


def main():
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/'evidence/office-world/office-world.blend'))
    walls = [obj for obj in bpy.data.objects if obj.name.startswith('GEO-') and '-wall-' in obj.name]
    assert len(walls) == 18
    surface = bmesh.new()
    for obj in walls:
        surface.from_mesh(obj.data)
    tree = BVHTree.FromBMesh(surface)
    surface.free()
    nav = json.loads((ROOT/'apps/cowork-desktop/assets/office-world.json').read_text())
    walk = set(nav['walkable'])
    cols, cell = nav['columns'], nav['cell_world_size']
    checks, clearance = 0, float('inf')
    for origin in walk:
        x,y = origin%cols,origin//cols
        for dx,dy in [(1,0),(0,1)]:
            if (y+dy)*cols+x+dx not in walk:
                continue
            for step in range(5):
                q = ((x+dx*step/4-15.5)*cell,(11.5-y-dy*step/4)*cell,.5)
                distance = tree.find_nearest(q)[3]
                assert distance >= .32, (origin,dx,dy,step,distance)
                clearance = min(clearance,distance)
                checks += 1
    with bpy.data.libraries.load(str(ROOT/'art/workroom-walls/wall-kit.blend'),link=False) as (_,target):
        target.collections = ['Dorka.WallKit']
    kit = target.collections[0]
    assert len(kit.children) == 10
    module_meshes = [obj for group in kit.children for obj in group.objects]
    assert len(module_meshes) == 30
    for obj in walls+module_meshes:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        assert all(e.is_manifold and e.is_contiguous for e in bm.edges), obj.name
        assert all(f.calc_area() > 1e-9 for f in bm.faces), obj.name
        assert bm.calc_volume(signed=True) > 0, obj.name
        bm.free()
    result = {'saved_meshes_checked':len(walls+module_meshes),'modules':10,
              'walkable_cells':len(walk),'door_cells':len(nav['doors']),
              'path_samples':checks,'minimum_wall_clearance':round(clearance,6),
              'required_character_radius':.32,'closed_consistent_meshes':True}
    (ROOT/'evidence/office-world/wall-verification.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    print('RESULT '+json.dumps(result))


main()
