"""Reusable low office partitions. Coordinates are world X/east, Y/north, Z/up.

Each module has exact half-cell ports. Corners are single L-shaped solids, not
intersecting boxes. Assembly welds ports and removes the paired internal faces.
"""
import json
from collections import Counter
from pathlib import Path

import bmesh
import bpy

CELL = 1.6
DIRECTIONS = {'E': (1, 0), 'N': (0, -1), 'W': (-1, 0), 'S': (0, 1)}
LAYERS = [('base', .26, .025, .115), ('body', .18, .115, .875),
          ('cap', .24, .875, .93)]
# Quarter turns from east, or from the canonical east+north corner.
VARIANTS = {'EW': ('straight', 0), 'NS': ('straight', 1),
            'EN': ('corner', 0), 'NW': ('corner', 1),
            'SW': ('corner', 2), 'ES': ('corner', 3),
            'E': ('jamb', 0), 'N': ('jamb', 1),
            'W': ('jamb', 2), 'S': ('jamb', 3)}


def outline(kind, width, quarter):
    a, h = CELL / 2, width / 2
    if kind == 'corner':
        points = [(-h,-h),(a,-h),(a,h),(h,h),(h,a),(-h,a)]
    elif kind == 'jamb':
        # The wider closed end stays entirely in the blocked wall cell.
        j, end = h + .05, -a + .18
        points = [(-a,-j),(end,-j),(end,-h),(a,-h),
                  (a,h),(end,h),(end,j),(-a,j)]
    else:
        points = [(-a,-h),(a,-h),(a,h),(-a,h)]
    for _ in range(quarter):
        points = [(-y,x) for x,y in points]
    return points


def prism(points, bottom, top):
    n = len(points)
    verts = [(x,y,z) for z in (bottom,top) for x,y in points]
    faces = [tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return verts, faces


def mesh_from_parts(name, parts):
    vertices, lookup, faces = [], {}, {}
    joined = 0
    for verts, polygons, offset in parts:
        indices = []
        for vert in verts:
            xyz = tuple(round(v+d,6) for v,d in zip(vert,offset))
            if xyz not in lookup:
                lookup[xyz] = len(vertices)
                vertices.append(xyz)
            indices.append(lookup[xyz])
        for face in polygons:
            mapped = tuple(indices[i] for i in face)
            key = tuple(sorted(mapped))
            if key in faces:
                del faces[key]
                joined += 1
            else:
                faces[key] = mapped
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], list(faces.values()))
    assert not mesh.validate(), name
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    assert all(e.is_manifold and e.is_contiguous for e in bm.edges), name
    assert all(f.calc_area() > 1e-9 for f in bm.faces), name
    volume = bm.calc_volume(signed=True)
    assert volume > 0, (name, volume)
    bm.free()
    return mesh, joined


class WallKit:
    def __init__(self):
        self.collection = bpy.data.collections.new('Dorka.WallKit')
        self.modules = {}
        for ports,(kind,quarter) in VARIANTS.items():
            group = bpy.data.collections.new('Wall.' + ports)
            self.collection.children.link(group)
            group.asset_mark()
            group.asset_data.description = f'Dorka {kind}; ports {ports}; 1.6 m grid'
            parts = {}
            for layer,width,bottom,top in LAYERS:
                verts, faces = prism(outline(kind,width,quarter),bottom,top)
                mesh, joins = mesh_from_parts(f'GEO-Wall.{ports}.{layer}',[(verts,faces,(0,0,0))])
                obj = bpy.data.objects.new(mesh.name,mesh)
                group.objects.link(obj)
                mesh.materials.append(bpy.data.materials['teal' if layer == 'cap' else 'ceramic_dark'])
                parts[layer] = (verts,faces)
            self.modules[ports] = (group,parts)
        self.instances = []

    def assemble(self, rid, cells, world, target, color):
        parts = {layer: [] for layer,*_ in LAYERS}
        adjacency = sum((x+dx,y+dy) in cells for x,y in cells
                        for dx,dy in DIRECTIONS.values()) // 2
        counts = Counter()
        for x,y in sorted(cells):
            ports = ''.join(sorted(d for d,(dx,dy) in DIRECTIONS.items() if (x+dx,y+dy) in cells))
            assert ports in self.modules, (rid,(x,y),ports)
            counts[VARIANTS[ports][0]] += 1
            self.instances.append({'room':rid,'cell':[x,y],'module':ports})
            for layer,(verts,faces) in self.modules[ports][1].items():
                parts[layer].append((verts,faces,world(x,y)))
        for layer,items in parts.items():
            mesh, joined = mesh_from_parts(f'GEO-{rid}-wall-{layer}', items)
            assert joined == adjacency, (rid,layer,joined,adjacency)
            obj = bpy.data.objects.new(mesh.name,mesh)
            target.objects.link(obj)
            mesh.materials.append(bpy.data.materials[color if layer == 'cap' else 'ceramic_dark'])
        assert counts['corner'] == 4, (rid,counts)
        return {'room':rid,**counts,'welded_joins_per_layer':adjacency}

    def export(self, path):
        path = Path(path)
        path.mkdir(parents=True,exist_ok=True)
        bpy.data.libraries.write(str(path/'wall-kit.blend'), {self.collection}, fake_user=True)
        manifest = {'version':1,'generator':'scripts/workroom_wall_kit.py',
                    'cell_size':CELL,'height':.93,'door_clear_width':2*CELL,
                    'coordinates':'X east, Y north, Z up; pivot at cell center on floor',
                    'layers':[dict(zip(('name','width','bottom','top'),v)) for v in LAYERS],
                    'modules':{ports:{'kind':kind,'quarter_turns':q,
                               'collection':'Wall.'+ports,'preview':f'{ports}.png'}
                               for ports,(kind,q) in VARIANTS.items()},
                    'instances':self.instances}
        (path/'wall-kit.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
