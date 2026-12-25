"""Collects forms and face decals into one exportable character."""
import ctypes

from meshoptimizer import simplifier
import numpy as np

import glb
import props
import rig
from forms import unit
from paint import color

# Material names tell the engine how to shade a surface; see docs/CHARACTER-3D-CONTRACT.md.
FACE, SKIN, HAIR, CLOTH, DRAWN = 'face_skin', 'skin_body', 'hair_main', 'cloth', 'flat_face_noline'
# Animals: soft fur, and flat markings on it that carry no outline of their own.
PATCH = 'fur_patch_noline'
FUR_BODY = 'fur_body'
# Measured on the outlines of the original sprites.
INK = '#2c1714'
# Badges, buttons and rivets below this size keep every triangle.
SMALL = .08
# How much a joint's hold on the skin counts when triangles are dropped.
BEND = .4
# Allowed error in metres of the coarse triangle lists.
COARSE, COARSE_FACE, COARSE_FLAT = .012, .008, .003

# The Python package leaves this call undeclared, so sizes and the float would be passed wrongly.
_size, _pointer = ctypes.c_size_t, ctypes.c_void_p
simplifier.lib.meshopt_simplifyWithAttributes.argtypes = [
    _pointer, _pointer, _size, _pointer, _size, _size, _pointer, _size, _pointer, _size, _pointer, _size,
    ctypes.c_float, ctypes.c_uint, _pointer]
simplifier.lib.meshopt_simplifyWithAttributes.restype = _size


class Character:
    def __init__(self, name, springs=()):
        self.name, self.parts, self.decals = name, [], []
        self.joints = rig.skeleton(springs)
        self.names = [j[0] for j in self.joints]
        self.build = rig.Build()
        self.ink = INK      # colour of the outline
        self.spare = 1.0    # above 1, more triangles are dropped: for characters near the limit
        self.look = {}      # shading that the engine takes from the asset: shade, white, gloss

    def add(self, form, paint, weights, material=CLOTH):
        """paint is a hex colour or a function form -> linear RGB per vertex.
        weights is a joint name or a function positions -> {joint: weight}."""
        rgb = paint(form) if callable(paint) else np.tile(color(paint), (len(form.v), 1))
        w = rig.rigid(weights) if isinstance(weights, str) else weights
        self.parts.append((material, form, rgb, rig.skin(w(form.v), self.names, len(form.v))))
        return form

    def lower_head(self, by):
        """Settle the finished head and everything on it closer to the shoulders."""
        parents, above = {j[0]: j[1] for j in self.joints}, {'head'}
        for name, parent in parents.items():
            if parent in above:
                above.add(name)
        self.joints = [(n, p, (at[0], at[1] - by, at[2]) if n in above and n != 'head' else at) for n, p, at in self.joints]
        on_head = [self.names.index(n) for n in above]
        for _, form, _, (joints, weights) in self.parts:
            if np.all(np.isin(joints, on_head) | (weights == 0)):
                form.v = form.v - [0, by, 0]
        for d in self.decals:
            d['position'] = d['position'] - [0, by, 0]

    def meshes(self):
        out = []
        for material in dict.fromkeys(p[0] for p in self.parts):
            parts = [p for p in self.parts if p[0] == material]
            start = np.cumsum([0] + [len(p[1].v) for p in parts])
            out.append(dict(
                name=material.removesuffix('_noline'), material=material,
                position=np.vstack([p[1].v for p in parts]), normal=np.vstack([p[1].n for p in parts]),
                color=np.vstack([p[2] for p in parts]), joints=np.vstack([p[3][0] for p in parts]),
                weights=np.vstack([p[3][1] for p in parts]),
                fixed=np.concatenate([np.full(len(p[1].v), np.ptp(p[1].v, 0).max() < SMALL, np.uint8) for p in parts]),
                faces=np.vstack([p[1].f + s for p, s in zip(parts, start)])))
        if self.decals:
            out.append(self._drawn())
        return out

    def _drawn(self):
        morphs = sorted({m for d in self.decals for m in d['morphs']})
        v = np.vstack([d['position'] for d in self.decals])
        starts = np.cumsum([0] + [len(d['position']) for d in self.decals])
        j, w = rig.skin(rig.rigid('head')(v), self.names, len(v))
        return dict(
            name='drawn', material=DRAWN, position=v, normal=np.vstack([d['normal'] for d in self.decals]),
            color=np.vstack([d['color'] for d in self.decals]), joints=j, weights=w,
            faces=np.vstack([d['faces'] + s for d, s in zip(self.decals, starts)]),
            morphs={m: np.vstack([d['morphs'].get(m, np.zeros_like(d['position'])) for d in self.decals])
                    for m in morphs})

    def _proportion(self, mesh, placed):
        """Carry a mesh from the plain skeleton to this character's own proportions."""
        old, size, new = (np.array([placed[n][k] for n in self.names]) for k in range(3))
        j, w = mesh['joints'], mesh['weights'][..., None] / 255
        p = mesh['position'][:, None]
        mesh['position'] = np.sum(w * (new[j] + size[j] * (p - old[j])), 1)
        stretch = np.sum(w * size[j], 1)
        mesh['normal'] = unit(mesh['normal'] / stretch)
        mesh['morphs'] = {k: d * stretch for k, d in mesh.get('morphs', {}).items()}

    def write(self, path):
        meshes = self.meshes()
        placed = self.build.place(self.joints)
        for mesh in meshes:
            self._proportion(mesh, placed)
            mesh['position'] = (mesh['position'] - [0, rig.FLOOR, 0]) * rig.SCALE
            mesh['morphs'] = {k: d * rig.SCALE for k, d in mesh.get('morphs', {}).items()}
        joints = [(j, parent, (np.array(at) - [0, rig.FLOOR, 0]) * rig.SCALE) for j, parent, _ in self.joints for at in [placed[j][2]]]
        meshes += props.all_props(CLOTH, self.build.scale('leftHand'))
        for mesh in meshes:
            slim(mesh, self.spare)
        glb.write(path, self.name, joints, meshes, {'proportions': self.build.numbers, 'ink': self.ink, **self.look})
        return sum(len(m['faces']) for m in meshes), sum(len(m['coarse']) for m in meshes)


def simplify(mesh, error, fixed=None, prune=False, care=1.0):
    """Return the triangles that keep the surface within error metres, light, colour and bending included.
    A lower care lets shading drift further than shape."""
    looks, value = [mesh['normal'], mesh['color']], [.4 * care] * 3 + [.8 * care] * 3
    for joint in np.unique(mesh.get('joints', [])):
        hold = np.sum((mesh['joints'] == joint) * mesh['weights'] / 255, 1, keepdims=True)
        if hold.any() and len(looks) < 28:      # the simplifier takes 32 numbers per point
            looks.append(hold)
            value.append(BEND * care)
    faces, out = mesh['faces'].astype(np.uint32).ravel(), np.zeros(mesh['faces'].size, np.uint32)
    count = simplifier.simplify_with_attributes(
        out, faces, np.ascontiguousarray(mesh['position'], np.float32), np.ascontiguousarray(np.hstack(looks), np.float32),
        np.array(value, np.float32), target_index_count=0, target_error=error, vertex_lock=fixed,
        options=4 + 8 * prune)      # 4: the error is in metres, 8: specks may vanish
    return out[:count].reshape(-1, 3)


def slim(mesh, spare=1.0):
    """Drop the triangles that nobody would miss: the shape moves by at most 2 mm, hair by 3.6.
    Drawn features, faces and stacked markings stay whole, or they would poke through each other."""
    name = mesh['material']
    flat, face = name.startswith('flat_') or name.endswith('_noline'), name.startswith('face_')
    if not flat and not face:
        mesh['faces'] = simplify(mesh, spare * (.0036 if name.startswith('hair_') else .002), mesh.get('fixed'))
    used, faces = np.unique(mesh['faces'], return_inverse=True)
    mesh['faces'] = faces.reshape(-1, 3)
    for key in ('position', 'normal', 'color', 'joints', 'weights'):
        if key in mesh:
            mesh[key] = mesh[key][used]
    mesh['morphs'] = {k: d[used] for k, d in mesh.get('morphs', {}).items()}
    # A second list over the same points, for figures that are small on screen and for shadows.
    mesh['coarse'] = simplify(mesh, COARSE_FLAT if flat else COARSE_FACE if face else COARSE, prune=not flat, care=1.0 if flat else .4)


class FaceCanvas:
    """Draws flat shapes in (x, y) and lays them on the front of a head."""

    def __init__(self, character, distance):
        self.character, self.distance = character, distance
        self.near = 0.0     # any depth known to be inside the form
        self.base = 0.0     # raise this once markings cover the bare head

    def depth(self, xy):
        near, far = np.full(len(xy), self.near), np.full(len(xy), .5)
        for _ in range(26):
            mid = (near + far) / 2
            inside = self.distance(np.c_[xy, mid]) < 0
            near, far = np.where(inside, mid, near), np.where(inside, far, mid)
        return near

    def place(self, xy, lift):
        p = np.c_[xy, self.depth(xy)]
        n = unit(np.stack([self.distance(p + d) - self.distance(p - d) for d in np.eye(3) * .004], 1))
        return p + n * (lift + self.base), n

    def _emit(self, xy, faces, rgb, lift, morphs, rest=None):
        a, b, c = (xy[faces[:, i]] for i in range(3))
        turn = (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]
        faces = np.where((turn < 0)[:, None], faces[:, ::-1], faces)
        p, n = self.place(rest(xy) if rest else xy, lift)
        rgb = rgb(xy) if callable(rgb) else np.tile(color(rgb), (len(xy), 1))
        self.character.decals.append(dict(
            position=p, normal=n, color=rgb, faces=faces,
            morphs={k: self.place(move(xy), lift)[0] - p for k, move in morphs.items()}))

    def blob(self, outline, rgb, lift, rings=4, rest=None, **morphs):
        """Fill a star-shaped outline. rest gives its neutral shape when that
        differs from the outline, as for a closed mouth."""
        outline = np.asarray(outline, float)
        count, middle = len(outline), outline.mean(0)
        xy = np.vstack([middle] + [middle + (outline - middle) * r / rings for r in range(1, rings + 1)])
        faces = [(0, 1 + i, 1 + (i + 1) % count) for i in range(count)]
        for r in range(rings - 1):
            a, b = 1 + r * count, 1 + (r + 1) * count
            for i in range(count):
                k = (i + 1) % count
                faces += [(a + i, b + i, b + k), (a + i, b + k, a + k)]
        self._emit(xy, np.array(faces), rgb, lift, morphs, rest)

    def stroke(self, line, widths, rgb, lift, **morphs):
        """Draw a line whose width varies along its length."""
        line = np.asarray(line, float)
        t = np.linspace(0, 1, len(line))
        half = np.interp(t, np.linspace(0, 1, len(widths)), widths)[:, None] / 2
        along = np.gradient(line, axis=0)
        side = np.c_[-along[:, 1], along[:, 0]] / np.linalg.norm(along, axis=1, keepdims=True)
        xy = np.vstack([line + side * half, line, line - side * half])
        n = len(line)
        faces = [q for r in (0, n) for i in range(r, r + n - 1)
                 for q in ((i, i + n, i + n + 1), (i, i + n + 1, i + 1))]

        def upright(move):
            # A morph that turns the line over would show its back, so swap its two edges.
            def moved(q):
                p = move(q)
                along, across = np.gradient(p[n:2 * n], axis=0), p[:n] - p[2 * n:]
                turned = np.sum(along[:, 0] * across[:, 1] - along[:, 1] * across[:, 0]) < 0
                return np.vstack([p[2 * n:], p[n:2 * n], p[:n]]) if turned else p
            return moved
        self._emit(xy, np.array(faces), rgb, lift, {k: upright(move) for k, move in morphs.items()})
