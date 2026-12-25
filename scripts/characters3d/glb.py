"""A minimal GLB writer for skinned, vertex-coloured, morphable characters."""
import json
import struct
import numpy as np

_FORMAT = {'f': 5126, 'H': 5123, 'I': 5125, 'B': 5121}
_SHAPE = {1: 'SCALAR', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}


class _Buffer:
    def __init__(self):
        self.data, self.views, self.accessors = bytearray(), [], []

    def put(self, array, kind, target=None, bounds=False, normalized=False):
        array = np.ascontiguousarray(array, dtype=np.dtype(kind).newbyteorder('<'))
        self.data += b'\0' * (-len(self.data) % 4)
        view = {'buffer': 0, 'byteOffset': len(self.data), 'byteLength': array.nbytes}
        if target:
            view['target'] = target
        self.data += array.tobytes()
        self.views.append(view)
        width = 1 if array.ndim == 1 else array.shape[1]
        accessor = {'bufferView': len(self.views) - 1, 'componentType': _FORMAT[kind],
                    'count': len(array), 'type': _SHAPE[width]}
        if normalized:
            accessor['normalized'] = True
        if bounds:
            accessor['min'], accessor['max'] = array.min(0).tolist(), array.max(0).tolist()
        self.accessors.append(accessor)
        return len(self.accessors) - 1


def write(path, name, joints, meshes, extras=None):
    """meshes: dicts with name, position, normal, color (linear RGB), faces,
    material and optionally morphs {name: position delta}. Skinned meshes carry
    joints and weights; a mesh with a bone instead hangs from that joint, placed by
    translation and rotation."""
    buffer, names = _Buffer(), [j[0] for j in joints]
    at = {j[0]: np.array(j[2], float) for j in joints}
    nodes = []
    for joint, parent, position in joints:
        offset = at[joint] - (at[parent] if parent else 0)
        node = {'name': joint, 'translation': [round(float(x), 6) for x in offset]}
        children = [names.index(j[0]) for j in joints if j[1] == joint]
        if children:
            node['children'] = children
        nodes.append(node)
    inverse = np.tile(np.eye(4, dtype=np.float32), (len(joints), 1, 1))
    for i, joint in enumerate(joints):
        inverse[i, 3, :3] = -at[joint[0]]
    gltf = {
        'asset': {'version': '2.0', 'generator': 'dorka characters3d', 'extras': extras or {}},
        'scene': 0, 'scenes': [{'name': name, 'nodes': [0]}], 'nodes': nodes,
        'skins': [{'joints': list(range(len(joints))), 'skeleton': 0,
                   'inverseBindMatrices': buffer.put(inverse.reshape(-1, 16), 'f')}],
        'meshes': [], 'materials': [],
    }
    for mesh in meshes:
        attributes = {
            'POSITION': buffer.put(mesh['position'], 'f', 34962, bounds=True),
            'NORMAL': buffer.put(mesh['normal'], 'f', 34962),
            'COLOR_0': buffer.put(np.c_[np.clip(mesh['color'], 0, 1) * 65535 + .5,
                                        np.full(len(mesh['color']), 65535)], 'H', 34962, normalized=True),
        }
        if 'joints' in mesh:
            attributes['JOINTS_0'] = buffer.put(mesh['joints'], 'B', 34962)
            attributes['WEIGHTS_0'] = buffer.put(mesh['weights'], 'B', 34962, normalized=True)
        material = next((i for i, m in enumerate(gltf['materials']) if m['name'] == mesh['material']), None)
        if material is None:
            material = len(gltf['materials'])
            gltf['materials'].append({'name': mesh['material'], 'pbrMetallicRoughness': {
                'metallicFactor': 0.0, 'roughnessFactor': 0.8}})
        kind = 'H' if len(mesh['position']) < 65535 else 'I'
        primitive = {'attributes': attributes, 'material': material,
                     'indices': buffer.put(mesh['faces'].ravel(), kind, 34963)}
        if 'coarse' in mesh:
            primitive['extras'] = {'coarse': buffer.put(mesh['coarse'].ravel(), kind, 34963)}
        entry = {'name': mesh['name'], 'primitives': [primitive]}
        if mesh.get('morphs'):
            primitive['targets'] = [{'POSITION': buffer.put(d, 'f', 34962, bounds=True)}
                                    for d in mesh['morphs'].values()]
            entry['weights'] = [0.0] * len(mesh['morphs'])
            entry['extras'] = {'targetNames': list(mesh['morphs'])}
        node = {'name': mesh['name'], 'mesh': len(gltf['meshes'])}
        if 'bone' in mesh:
            node.update(translation=list(mesh['translation']), rotation=list(mesh['rotation']))
            nodes[names.index(mesh['bone'])].setdefault('children', []).append(len(nodes))
        else:
            node['skin'] = 0
            gltf['scenes'][0]['nodes'].append(len(nodes))
        nodes.append(node)
        gltf['meshes'].append(entry)
    gltf.update(accessors=buffer.accessors, bufferViews=buffer.views,
                buffers=[{'byteLength': len(buffer.data)}])
    text = json.dumps(gltf, ensure_ascii=False, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    body = bytes(buffer.data) + b'\0' * (-len(buffer.data) % 4)
    with open(path, 'wb') as out:
        out.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(body)))
        out.write(struct.pack('<II', len(text), 0x4E4F534A) + text)
        out.write(struct.pack('<II', len(body), 0x004E4942) + body)
