"""Collects sculpted parts and face decals into one exportable character."""
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

import glb
import rig


def color(value):
    """'#rrggbb' to linear RGB."""
    s = np.array([int(value[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)


def mix(a, b, t):
    return a + (b - a) * np.asarray(t)[..., None]


class Character:
    def __init__(self, name, extra_joints=()):
        self.name, self.parts, self.decals = name, [], []
        self.joints = rig.skeleton(extra_joints)
        self.names = [j[0] for j in self.joints]
        self._low, self._cell = np.array([-.5, -.08, -.5]), .008
        self._solid = np.zeros((126, 176, 126), np.float32)

    def part(self, name, sculpt, paint, weights, triangles, loops=()):
        """paint is a hex colour or a function (positions, normals) -> linear RGB."""
        v, n, f = sculpt.mesh(triangles, loops)
        rgb = paint(v, n) if callable(paint) else np.tile(color(paint), (len(v), 1))
        self.parts.append((name, v, n, f, rgb, weights(v)))
        inside = np.argwhere(sculpt.field < 0) * sculpt.voxel + sculpt.low
        cell = np.round((inside - self._low) / self._cell).astype(int)
        cell = cell[np.all((cell >= 0) & (cell < self._solid.shape), 1)]
        self._solid[tuple(cell.T)] = 1

    def _shade(self, v, n):
        """Soft contact shadow where other volume sits just above the surface."""
        light = np.ones(len(v))
        for reach, strength in ((.02, .55), (.05, .45)):
            blurred = gaussian_filter(self._solid, reach / self._cell / 2)
            at = (v + n * reach - self._low) / self._cell
            light *= 1 - strength * np.clip(map_coordinates(blurred, at.T, order=1) * 1.25 - .12, 0, 1)
        return light

    def write(self, path, props=()):
        v, n, rgb, indices, weights, faces, start = [], [], [], [], [], [], 0
        for _, pv, pn, pf, prgb, pw in self.parts:
            # Occlusion darkens towards a warm tone, never to black.
            shade = self._shade(pv, pn)[:, None]
            rgb.append(prgb * (shade + (1 - shade) * np.array([.42, .26, .30])))
            j, w = rig.skin(pw, self.names, len(pv))
            v.append(pv), n.append(pn), indices.append(j), weights.append(w), faces.append(pf + start)
            start += len(pv)
        meshes = [dict(name='body', position=np.vstack(v), normal=np.vstack(n), color=np.vstack(rgb),
                       joints=np.vstack(indices), weights=np.vstack(weights), faces=np.vstack(faces),
                       material='body')]
        if self.decals:
            meshes.append(self._face_mesh())
        for mesh in meshes:
            mesh['position'] = (mesh['position'] - [0, rig.FLOOR, 0]) * rig.SCALE
            mesh['morphs'] = {k: d * rig.SCALE for k, d in mesh.get('morphs', {}).items()}
        joints = [(j, parent, (np.array(at) - [0, rig.FLOOR, 0]) * rig.SCALE) for j, parent, at in self.joints]
        meshes += props
        glb.write(path, self.name, joints, meshes)
        return {m['name']: len(m['faces']) for m in meshes}

    def _face_mesh(self):
        morphs = sorted({m for d in self.decals for m in d['morphs']})
        v = np.vstack([d['position'] for d in self.decals])
        starts = np.cumsum([0] + [len(d['position']) for d in self.decals])
        j, w = rig.skin(rig.rigid('head')(v), self.names, len(v))
        return dict(
            name='face', position=v.astype(np.float32), normal=np.vstack([d['normal'] for d in self.decals]),
            color=np.vstack([d['color'] for d in self.decals]), joints=j, weights=w,
            faces=np.vstack([d['faces'] + s for d, s in zip(self.decals, starts)]), material='flat_face_noline',
            morphs={m: np.vstack([d['morphs'].get(m, np.zeros_like(d['position'])) for d in self.decals])
                    .astype(np.float32) for m in morphs})


class FaceCanvas:
    """Draws flat shapes in (x, y) and lays them on the front of a head."""

    def __init__(self, character, distance):
        self.character, self.distance = character, distance

    def place(self, xy, lift):
        near, far = np.zeros(len(xy)), np.full(len(xy), .5)
        for _ in range(26):
            mid = (near + far) / 2
            inside = self.distance(np.c_[xy, mid].astype(np.float32)) < 0
            near, far = np.where(inside, mid, near), np.where(inside, far, mid)
        p = np.c_[xy, near]
        e = .004
        n = np.stack([self.distance((p + d).astype(np.float32)) - self.distance((p - d).astype(np.float32))
                      for d in np.eye(3) * e], 1)
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        return p + n * lift, n

    def _emit(self, xy, faces, rgb, lift, morphs, rest=None):
        a, b, c = (xy[faces[:, i]] for i in range(3))
        turn = (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]
        faces = np.where((turn < 0)[:, None], faces[:, ::-1], faces)
        p, n = self.place(rest(xy) if rest else xy, lift)
        rgb = rgb(xy) if callable(rgb) else np.tile(color(rgb), (len(xy), 1))
        self.character.decals.append(dict(
            position=p, normal=n.astype(np.float32), color=rgb, faces=faces,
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
        self._emit(xy, np.array(faces), rgb, lift, morphs)
