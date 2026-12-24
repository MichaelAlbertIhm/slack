"""Signed-distance sculpting on a voxel grid.

A Sculpt is a dense distance field over a box. Shapes are blended in with add()
and carved out with cut(); mesh() extracts, relaxes and decimates the surface.
Units are metres, Y is up and characters face +Z.
"""
import numpy as np
import fast_simplification
from scipy.spatial import cKDTree
from skimage import measure

FAR = 1.0


def _v(value):
    return np.asarray(value, np.float32)


def bezier(points, count=12):
    """Sample a Bezier curve of any degree."""
    points = np.asarray(points, float)
    t = np.linspace(0, 1, count)[:, None]
    layers = [np.repeat(p[None], count, 0) for p in points]
    while len(layers) > 1:
        layers = [a * (1 - t) + b * t for a, b in zip(layers, layers[1:])]
    return layers[0]


def spline(points, count=16):
    """Sample a Catmull-Rom curve that passes through every point."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for u in np.linspace(0, len(p) - 3, count):
        i = min(int(u), len(p) - 4)
        t = u - i
        a, b, c, d = p[i:i + 4]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2
                         + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


# Every shape is (distance function, box minimum, box maximum).

def ellipsoid(center, radii, power=2.0):
    """An ellipsoid; power above 2 squares it off."""
    c, r = _v(center), _v(radii)

    def distance(p):
        q = np.abs((p - c) / r)
        k = np.sum(q ** power, -1) ** (1 / power)
        return (k - 1) * float(r.min())
    return distance, c - r, c + r


def tube(points, radii, flatten=None, center=None):
    """A tapering tube through points.

    With flatten below 1 the tube is thinned along the direction away from
    center, which turns it into a lock of hair lying on the head.
    """
    pts = np.asarray(points, np.float32)
    rad = np.interp(np.linspace(0, 1, len(pts)), np.linspace(0, 1, len(radii)), radii).astype(np.float32)

    def distance(p):
        best = np.full(p.shape[:-1], FAR, np.float32)
        for a, b, ra, rb in zip(pts, pts[1:], rad, rad[1:]):
            ab = b - a
            t = np.clip((p - a) @ ab / max(float(ab @ ab), 1e-9), 0, 1)
            v = p - a - t[..., None] * ab
            if flatten:
                n = (a + b) / 2 - _v(center)
                n /= np.linalg.norm(n)
                v = v + (v @ n)[..., None] * n * (1 / flatten - 1)
            np.minimum(best, np.sqrt(np.einsum('...i,...i', v, v)) - (ra + (rb - ra) * t), out=best)
        return best
    pad = rad.max()
    return distance, pts.min(0) - pad, pts.max(0) + pad


def loft(sections, power=2.4):
    """A closed vertical form from (y, half width, half depth, z offset) sections."""
    s = np.asarray(sections, np.float32)
    s = s[np.argsort(s[:, 0])]

    def distance(p):
        y = p[..., 1]
        w, d, z = (np.interp(y, s[:, 0], s[:, i]).astype(np.float32) for i in (1, 2, 3))
        k = (np.abs(p[..., 0] / w) ** power + np.abs((p[..., 2] - z) / d) ** power) ** (1 / power)
        side = (k - 1) * np.minimum(w, d)
        return np.maximum(side, np.maximum(s[0, 0] - y, y - s[-1, 0]))
    reach = s[:, 1:3].max(0)
    return (distance, _v([-reach[0], s[0, 0], (s[:, 3] - s[:, 2]).min()]),
            _v([reach[0], s[-1, 0], (s[:, 3] + s[:, 2]).max()]))


def box(center, half, round_=.004, tilt=None):
    """A rounded box; tilt is a 3x3 matrix whose columns are its axes."""
    c, h = _v(center), _v(half)
    axes = np.eye(3, dtype=np.float32) if tilt is None else _v(tilt)

    def distance(p):
        q = np.abs((p - c) @ axes) - (h - round_)
        return (np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - round_)
    reach = np.abs(axes) @ h
    return distance, c - reach, c + reach


def shape(function, low, high):
    return function, _v(low), _v(high)


def band(center, axis, radius, half, round_=.004):
    """A flat-ended ring of cloth: a short cylinder along axis (0, 1 or 2)."""
    c = _v(center)
    others = [i for i in range(3) if i != axis]

    def distance(p):
        q = p - c
        a = np.hypot(q[..., others[0]], q[..., others[1]]) - (radius - round_)
        b = np.abs(q[..., axis]) - (half - round_)
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - round_
    reach = np.full(3, radius, np.float32)
    reach[axis] = half
    return distance, c - reach, c + reach


def moved(item, by):
    f, low, high = item
    by = _v(by)
    return (lambda p: f(p - by)), low + by, high + by


def mirror(item):
    f, low, high = item
    flip = _v([-1, 1, 1])
    a, b = low * flip, high * flip
    return (lambda p: f(p * flip)), np.minimum(a, b), np.maximum(a, b)


class Sculpt:
    def __init__(self, low, high, voxel=.004):
        self.low, self.voxel = _v(low), voxel
        self.size = np.ceil((_v(high) - self.low) / voxel).astype(int) + 1
        self.field = np.full(self.size, FAR, np.float32)

    def _window(self, low, high, margin):
        a = np.clip(np.floor((low - margin - self.low) / self.voxel).astype(int), 0, self.size)
        b = np.clip(np.ceil((high + margin - self.low) / self.voxel).astype(int) + 1, 0, self.size)
        axes = [self.low[i] + self.voxel * np.arange(a[i], b[i], dtype=np.float32) for i in range(3)]
        return tuple(slice(*s) for s in zip(a, b)), np.stack(np.meshgrid(*axes, indexing='ij'), -1)

    def add(self, item, blend=0.0):
        f, low, high = item
        window, p = self._window(low, high, blend + 4 * self.voxel)
        old, new = self.field[window], f(p).astype(np.float32)
        out = np.minimum(old, new)
        if blend:
            out -= np.maximum(blend - np.abs(old - new), 0) ** 2 / (4 * blend)
        self.field[window] = out
        return self

    def cut(self, item, blend=0.0):
        f, low, high = item
        window, p = self._window(low, high, blend + 4 * self.voxel)
        old, new = self.field[window], -f(p).astype(np.float32)
        out = np.maximum(old, new)
        if blend:
            out += np.maximum(blend - np.abs(old - new), 0) ** 2 / (4 * blend)
        self.field[window] = out
        return self

    def both(self, item, blend=0.0):
        for one in (item, mirror(item)):
            self.add(one, blend)
        return self

    def both_cut(self, item, blend=0.0):
        for one in (item, mirror(item)):
            self.cut(one, blend)
        return self

    def mesh(self, triangles, loops=()):
        """Return (positions, normals, faces) decimated to about triangles.

        loops lists (axis, value) planes that receive an edge loop afterwards, so
        that long decimated triangles still bend at a joint.
        """
        field = np.pad(self.field, 1, constant_values=FAR)
        v, f, _, _ = measure.marching_cubes(np.clip(field, -4 * self.voxel, 4 * self.voxel), 0,
                                            gradient_direction='descent')
        v = (v - 1) * self.voxel + self.low
        v = _relax(v, f, 4)
        dense, dense_n = v, vertex_normals(v, f)
        if len(f) > triangles:
            v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32),
                                                1 - triangles / len(f))
        for axis, value in loops:
            v, f = _slice(v, f, axis, value)
        # Shade with the full-resolution normals so decimation does not show.
        _, near = cKDTree(dense).query(v, k=4)
        n = dense_n[near].mean(1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        return v.astype(np.float32), n.astype(np.float32), f.astype(np.int64)


def _relax(v, f, rounds):
    """Taubin smoothing: removes voxel stepping without shrinking."""
    edges = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    a, b = np.r_[edges[:, 0], edges[:, 1]], np.r_[edges[:, 1], edges[:, 0]]
    degree = np.bincount(a, minlength=len(v))[:, None]
    for i in range(rounds * 2):
        mean = np.stack([np.bincount(a, v[b, k], len(v)) for k in range(3)], 1) / degree
        v = v + (.5 if i % 2 == 0 else -.53) * (mean - v)
    return v


def _slice(v, f, axis, value, snap=.0015):
    """Split every triangle that crosses a plane, without opening the surface."""
    v = v.copy()
    near = np.abs(v[:, axis] - value) < snap
    v[near, axis] = value
    side = np.where(near, 0, np.sign(v[:, axis] - value)).astype(int)
    points, faces, middle = list(v), [], {}

    def crossing(a, b):
        key = (min(a, b), max(a, b))
        if key not in middle:
            a, b = key
            t = (value - v[a, axis]) / (v[b, axis] - v[a, axis])
            middle[key] = len(points)
            points.append(v[a] + (v[b] - v[a]) * t)
        return middle[key]

    for tri in f:
        s = side[tri]
        if not (s.min() < 0 < s.max()):
            faces.append(tri)
        elif 0 in s:
            a, b, c = np.roll(tri, -int(np.argmin(np.abs(s))))
            m = crossing(b, c)
            faces += [(a, b, m), (a, m, c)]
        else:
            lone = int(np.argmax(s == -np.sign(s.sum())))
            a, b, c = np.roll(tri, -lone)
            p, q = crossing(a, b), crossing(a, c)
            faces += [(a, p, q), (p, b, c), (p, c, q)]
    return np.array(points), np.array(faces)


def vertex_normals(v, f):
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n = np.stack([np.bincount(f.ravel(), np.repeat(face[:, k], 3), len(v)) for k in range(3)], 1)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
