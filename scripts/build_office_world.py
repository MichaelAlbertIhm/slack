"""Build a six-room 2D office background and the matching walkable navigation grid.

Run in Blender factory-startup. Reuses only the project's original procedural furniture.
"""
import bpy
import json
import math
import sys
from pathlib import Path
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from workroom_wall_kit import WallKit
OUT = ROOT / 'apps/cowork-desktop/assets'
EVIDENCE = ROOT / 'evidence/office-world'
COLS, ROWS, CELL = 32, 22, 1.6
ROOMS = [
    ('development', '개발실', (2, 2, 9, 8), 'teal_dark'),
    ('research', '분석실', (12, 2, 19, 8), 'indigo_dark'),
    ('review', '검토실', (22, 2, 29, 8), 'ochre'),
    ('meeting', '회의실', (2, 12, 9, 19), 'teal'),
    ('lounge', '라운지', (12, 12, 19, 19), 'coral_dark'),
    ('operations', '운영실', (22, 12, 29, 19), 'sage_dark'),
]

# Cells with a chair: (column, row, side the worker faces). Navigation enters them only to sit down.
# They fill in this order: neighbours at a table come last, because their heads overlap on screen.
SEATS = {
    'development': [(4, 3, 'S'), (7, 3, 'S'), (5, 5, 'S'), (6, 5, 'S')],
    'research': [(14, 3, 'S'), (14, 6, 'S')],
    'review': [(25, 4, 'S'), (24, 5, 'E'), (26, 4, 'S')],
    'meeting': [(5, 15, 'E'), (7, 14, 'S'), (5, 17, 'E'), (5, 16, 'E')],
    'lounge': [(15, 16, 'S'), (16, 16, 'S'), (17, 16, 'S'), (13, 13, 'N')],
    'operations': [(24, 13, 'S'), (27, 13, 'S')],
}

# Seats that are a place to do something else, standing.
USES = {(13, 13): 'play'}
# More of them, apart from the seats: (column, row, side the worker faces, clip). Nobody walks across these cells.
STATIONS = {
    'research': [(18, 5, 'S', 'read'), (18, 7, 'E', 'observe')],
    'meeting': [(6, 13, 'S', 'present'), (3, 13, 'S', 'drink'), (3, 18, 'S', 'water')],
    'lounge': [(13, 18, 'S', 'music')],
    'operations': [(23, 18, 'S', 'repair')],
    'development': [(3, 7, 'E', 'workout')],
    'review': [(28, 6, 'S', 'pet')],
}
# Leads around the end of the sofa, so that its front is reached from inside the lounge.
SOFA_AISLE = {(14, 18), (15, 18)}
# Cells behind tall furniture or in front of a seated worker, seen from the camera.
# Workers pass through but do not stop there.
HIDDEN = [
    (5, 3), (8, 3), (15, 3), (16, 3), (17, 3), (18, 3), (24, 3), (5, 4), (8, 4), (16, 4), (27, 4), (7, 5),
    (16, 5), (17, 5), (27, 5), (7, 6), (15, 6), (16, 6), (24, 6), (25, 6), (27, 6), (28, 6),
    (7, 7), (8, 7), (15, 7), (26, 7), (14, 13), (14, 14), (25, 13), (26, 13), (28, 13), (8, 14), (28, 14), (8, 15),
    (18, 16), (26, 16), (15, 17), (16, 17), (17, 17), (18, 17), (23, 17), (26, 17), (5, 18), (6, 18), (7, 18), (14, 18), (15, 18), (18, 18),
]
# Planters in the main corridor. Only the 3D room draws them.
GARDENS = [(5.5, 10), (25.5, 10)]
# A table for two between them, with a player at either end. Also only in the 3D room.
TABLE = (15.5, 10)
PLAYERS = [(14, 10, 'E'), (17, 10, 'W')]


# A chair that would hide whoever uses the station stays empty meanwhile.
CLEAR = {'present': (7, 14)}


def world(x, y, z=0):
    return ((x - 15.5) * CELL, ((ROWS - 1) / 2 - y) * CELL, z)


def main():
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'blender-pixel-lab/v3/output/spacecraft-workshop.blend'))
    scene = bpy.context.scene
    for collection in list(scene.collection.children):
        if collection.name != 'RenderRig':
            scene.collection.children.unlink(collection)
    owned = bpy.data.collections.new('Dorka.OfficeWorld')
    scene.collection.children.link(owned)
    materials = bpy.data.materials
    wall_kit = WallKit()
    wall_audit = []

    def box(name, loc, dimensions, mat):
        # Direct mesh creation keeps this generator independent from UI/operator context.
        sx, sy, sz = (v / 2 for v in dimensions)
        mesh = bpy.data.meshes.new('GEO-' + name)
        mesh.from_pydata([(x*sx,y*sy,z*sz) for x,y,z in
            [(-1,-1,-1),(-1,-1,1),(-1,1,-1),(-1,1,1),(1,-1,-1),(1,-1,1),(1,1,-1),(1,1,1)]], [],
            [(0,4,6,2),(1,3,7,5),(0,1,5,4),(2,6,7,3),(0,2,3,1),(4,5,7,6)])
        mesh.validate()
        obj = bpy.data.objects.new('GEO-' + name, mesh)
        owned.objects.link(obj)
        obj.location = loc
        obj.data.materials.append(materials[mat])
        return obj

    box('continuous-foreground', (0, -35, -.10), (180, 140, .2), 'floor')
    walk = set()
    for y in range(1, ROWS - 1):
        for x in range(1, 31):
            if 9 <= y <= 11 or x in (10, 11, 20, 21):
                walk.add((x, y))
                box(f'corridor-{x}-{y}', world(x,y,.015), (CELL,CELL,.025), 'floor_alt')
    room_cells = {}
    doors = set()
    for rid, label, (left, top, right, bottom), color in ROOMS:
        midx = (left + right) // 2
        # Two-cell doors support passing and link the ring of horizontal/vertical corridors.
        edge_y = bottom if top < 10 else top
        openings = {(midx,edge_y),(midx+1,edge_y)}
        side_x = right if left == 2 else left
        midy = (top+bottom)//2
        openings |= {(side_x,midy),(side_x,midy+1)}
        if left == 12:
            openings |= {(right,midy),(right,midy+1)}
        doors |= openings
        wall_cells = set()
        for y in range(top,bottom+1):
            for x in range(left,right+1):
                boundary = x in (left,right) or y in (top,bottom)
                box(f'{rid}-floor-{x}-{y}',world(x,y,.025),(CELL,CELL,.03),'floor')
                if boundary and (x,y) not in openings:
                    wall_cells.add((x,y))
                else:
                    walk.add((x,y))
        wall_audit.append(wall_kit.assemble(rid,wall_cells,world,owned,color))
        room_cells[rid] = {(x,y) for x,y in walk if left < x < right and top < y < bottom}
        for x,y in openings:
            box(f'{rid}-door-{x}-{y}',world(x,y,.047),(CELL*.85,CELL*.85,.035),color)
    # Tall rear structure gives the cutaway a background without closing the foreground.
    box('rear-wall', world(15.5,.2,1.25), (31*CELL,.22,2.5), 'hull_dark')
    for x in range(2,31,3):
        box(f'rear-display-{x}',world(x,.36,1.45),(3.2,.08,1.25),'glass')
        box(f'rear-light-{x}',world(x,.42,2.35),(3,.04,.04),'cyan_dim')

    source_meta = json.loads((ROOT / 'blender-pixel-lab/v3/output/manifest.json').read_text(encoding='utf-8'))
    furniture = []
    def place(asset,x,y):
        obj = bpy.data.objects.new(f'Furniture.{asset}.{x}.{y}', None)
        owned.objects.link(obj)
        obj.instance_type = 'COLLECTION'
        obj.instance_collection = bpy.data.collections['Asset.' + asset]
        obj.location = world(x,y,.07)
        lo,hi = source_meta['assets'][asset]['bounds']
        # Include a foot-radius margin, so navigation cannot skim through furniture.
        blocked = set()
        for cell in walk:
            px,py,_ = world(*cell)
            if obj.location.x+lo[0]-.32 <= px <= obj.location.x+hi[0]+.32 and obj.location.y+lo[1]-.32 <= py <= obj.location.y+hi[1]+.32:
                blocked.add(cell)
        if asset == 'lounge': blocked -= SOFA_AISLE
        walk.difference_update(blocked)
        furniture.append({'asset':asset,'cell':[x,y],'blocked':[list(c) for c in sorted(blocked)]})
    for args in [('computer',4,4),('computer',7,4),('table',5.5,6),
                 ('analysis_station',14,4),('bookshelf',17.5,4),('sample_chamber',17,6),('computer',14,7),
                 ('whiteboard',25.5,3.2),('table',25.5,5),
                 ('briefing_table',6.5,16.2),('whiteboard',7.5,13),
                 ('lounge',15.5,16.5),('galley',15.5,13.5),('hydroponics',18,15),
                 ('fabricator',25.5,14.5),('power_cell',27,17.5),('drone_dock',24,17.5)]:
        place(*args)
    for asset,(x,y) in [('garden',at) for at in GARDENS]+[('pingpong',TABLE)]:
        cells = {(int(x-.5),y),(int(x+.5),y)}
        walk.difference_update(cells)
        furniture.append({'asset':asset,'cell':[x,y],'blocked':[list(c) for c in sorted(cells)]})
    scene.camera.data.ortho_scale = 76
    target = Vector((0,0,0))
    scene.camera.location = target + Vector((40,-40,40))
    scene.camera.rotation_euler = (target-scene.camera.location).to_track_quat('-Z','Y').to_euler()
    scene.render.resolution_x,scene.render.resolution_y = 1920,1280
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    bpy.context.view_layer.update()
    def project(cell):
        q = world_to_camera_view(scene,scene.camera,Vector(world(*cell,.08)))
        return [round(q.x*1920,3),round((1-q.y)*1280,3)]
    # Flood-fill gates every traversable tile, door and room after furniture placement.
    pending = [next(iter(walk))]; reached=set(pending)
    while pending:
        x,y=pending.pop()
        for c in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]:
            if c in walk and c not in reached: reached.add(c);pending.append(c)
    # Furniture may create small inaccessible pockets; they are never navigation targets.
    inaccessible = sorted(walk-reached)
    assert len(inaccessible) < 12, inaccessible
    walk = reached
    room_data=[]
    for rid,label,rect,color in ROOMS:
        cells=sorted(room_cells[rid] & walk)
        assert len(cells)>=12,(rid,len(cells))
        # Destinations stay inside rooms; nobody stops in a doorway.
        room_data.append({'id':rid,'name':label,'cells':[y*COLS+x for x,y in cells],
                          'label_px':project(((rect[0]+rect[2])/2,rect[1]+.5))})
    seats=[{'room':rid,'cell':y*COLS+x,'facing':facing} for rid,places in SEATS.items() for x,y,facing in places]
    # The sofa has a backrest: its seats open only toward the cell in front.
    for s in seats:
        use = USES.get((s['cell'] % COLS, s['cell'] // COLS))
        if use: s['use'] = use
        elif s['room'] == 'lounge': s['front'] = s['cell'] + COLS
    stations=[{'room':rid,'cell':y*COLS+x,'facing':facing,'use':use} for rid,places in STATIONS.items() for x,y,facing,use in places]
    ends=[y*COLS+x for x,y,_ in PLAYERS]
    stations+=[{'room':'lounge','cell':cell,'facing':facing,'use':'pingpong','partner':other} for (_,_,facing),cell,other in zip(PLAYERS,ends,ends[::-1])]
    for s in stations:
        if s['use'] in CLEAR: s['clear'] = CLEAR[s['use']][1]*COLS+CLEAR[s['use']][0]
    assert all((s['cell']%COLS,s['cell']//COLS) in walk for s in seats+stations)
    data={'columns':COLS,'rows':ROWS,'image_size':[1920,1280], 'cell_world_size':CELL,
          'walkable':[y*COLS+x for x,y in sorted(walk)],
          'points':[project((x,y)) for y in range(ROWS) for x in range(COLS)],
          'doors':[y*COLS+x for x,y in sorted(doors)],'rooms':room_data,'furniture':furniture,'seats':seats,'stations':stations,
          'hidden':[y*COLS+x for x,y in HIDDEN if (x,y) in walk],
          'inaccessible':[y*COLS+x for x,y in inaccessible],
          'spawn':[y*COLS+x for y in (9,10,11) for x in range(2,30) if (x,y) in walk and y*COLS+x not in ends]}
    (OUT/'office-world.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    wall_kit.export(ROOT / 'art/workroom-walls')
    (EVIDENCE/'wall-audit.json').write_text(json.dumps(wall_audit,indent=2),encoding='utf-8')
    scene.render.filepath=str(OUT/'office-world.png')
    bpy.ops.wm.save_as_mainfile(filepath=str(EVIDENCE/'office-world.blend'),copy=True)
    bpy.ops.render.render(write_still=True)
    print('RESULT '+json.dumps({'version':bpy.app.version_string,'rooms':len(room_data),'walkable':len(walk),
                               'doors':len(doors),'connected':reached==walk,'furniture':len(furniture)}))


main()
