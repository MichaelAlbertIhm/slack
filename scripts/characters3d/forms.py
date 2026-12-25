"""Clean parametric surfaces for characters.

Every form is a regular grid of vertices, so silhouettes stay round, normals stay
smooth and colour borders fall exactly on an edge loop. Units are sculpting units
(see rig.SCALE), Y is up and characters face +Z.
"""
from dataclasses import dataclass

import numpy as np


@dataclass
class Form:
    v: np.ndarray           # positions
    n: np.ndarray           # normals
    f: np.ndarray           # triangles
    s: np.ndarray           # 0..1 along the form
    a: np.ndarray           # 0..1 around the form

    def keep(self, faces):
        """Drop the other triangles and the points that only they used."""
        used, f = np.unique(self.f[faces], return_inverse=True)
        self.f = f.reshape(-1, 3)
        self.v, self.n, self.s, self.a = self.v[used], self.n[used], self.s[used], self.a[used]

    def mirrored(self):
        flip = np.array([-1, 1, 1])
        return Form(self.v * flip, self.n * flip, self.f[:, ::-1], self.s, self.a)

    def moved(self, by):
        return Form(self.v + by, self.n, self.f, self.s, self.a)

    def turned(self, matrix, about=(0, 0, 0)):
        about = np.asarray(about, float)
        return Form((self.v - about) @ matrix.T + about, self.n @ matrix.T, self.f, self.s, self.a)


def join(*forms):
    start = np.cumsum([0] + [len(p.v) for p in forms])
    return Form(np.vstack([p.v for p in forms]), np.vstack([p.n for p in forms]),
                np.vstack([p.f + s for p, s in zip(forms, start)]),
                np.concatenate([p.s for p in forms]), np.concatenate([p.a for p in forms]))


def both(form):
    return join(form, form.mirrored())


def rotation(axis, degrees):
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis)
    c, s = np.cos(np.radians(degrees)), np.sin(np.radians(degrees))
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * k @ k


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def spline(points, count=None, at=None):
    """Sample a smooth curve through points, at even or given parameters 0..1."""
    p = np.asarray(points, float)
    p = p[:, None] if p.ndim == 1 else p
    if len(p) == 1:
        p = np.vstack([p, p])
    at = np.linspace(0, 1, count) if at is None else np.asarray(at, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    u = np.clip(at, 0, 1) * (len(p) - 1)
    i = np.minimum(u.astype(int), len(p) - 2)
    t = (u - i)[:, None]
    a, b, c, d = q[i], q[i + 1], q[i + 2], q[i + 3]
    out = .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3)
    return out[:, 0] if np.ndim(points[0]) == 0 else out


def grid(points, s=None, around=True, along=False):
    """Mesh a (sections, ring, 3) array; around/along say which direction is closed."""
    rows, ring = points.shape[:2]
    v = points.reshape(-1, 3)
    r = np.arange(rows if along else rows - 1)
    k = np.arange(ring if around else ring - 1)
    r, k = (m.ravel() for m in np.meshgrid(r, k, indexing='ij'))
    r1, k1 = (r + 1) % rows, (k + 1) % ring
    a, b, c, d = r * ring + k, r * ring + k1, r1 * ring + k1, r1 * ring + k
    f = np.vstack([np.c_[a, b, c], np.c_[a, c, d]])
    cross = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    keep = np.linalg.norm(cross, axis=1) > 1e-10
    f, cross = f[keep], cross[keep]
    if np.einsum('ij,ij', v[f].mean(1) - v.mean(0), cross) < 0:
        f, cross = f[:, ::-1], -cross
    # Vertices that share a place (poles, tips, colour borders) share a normal.
    _, same = np.unique(np.round(v, 5), axis=0, return_inverse=True)
    same = same.ravel()
    n = np.stack([np.bincount(same[f].ravel(), np.repeat(cross[:, i], 3), same.max() + 1) for i in range(3)], 1)
    n = unit(n[same])
    # Points that no triangle uses still need a valid direction.
    n[np.linalg.norm(n, axis=1) < .5] = [0, 1, 0]
    s = np.linspace(0, 1, rows) if s is None else np.asarray(s, float)
    a = np.arange(ring) / (ring if around else ring - 1)
    return Form(v, n, f, np.repeat(s, ring), np.tile(a, rows))


def _rings(count, borders):
    """Even parameters plus a doubled ring at every colour border."""
    s = np.linspace(0, 1, count)
    for b in borders:
        s = np.append(s[np.abs(s - b) > .35 / count], [b - 1e-5, b + 1e-5])
    return np.sort(s)


def tube(path, radii, ring=14, count=14, borders=(), caps=(True, True), squash=1.0, up=None, dome=.55):
    """A tube along a curve. squash flattens it along up;
    dome is how far the rounded ends bulge, relative to the radius."""
    if up is None:
        reach = np.abs(np.ptp(np.asarray(path, float), axis=0))
        up = (0, 0, 1) if reach[1] >= reach[0] or reach[0] >= reach[2] else (0, 1, 0)
        if reach[2] > 2 * reach[:2].max():
            up = (0, 1, 0)      # a tube cannot be flattened along its own length
    s = _rings(count, borders)
    centers, r = spline(path, at=s), spline(radii, at=s)
    ends = []
    for end, wanted in ((0, caps[0]), (-1, caps[1])):
        out = unit(centers[0] - centers[1] if end == 0 else centers[-1] - centers[-2])
        ends.append([(centers[end] + out * r[end] * dome * np.sin(q), r[end] * np.cos(q), s[end])
                     for q in ((.5, 1.0, np.pi / 2) if wanted else ())])
    rows = ends[0][::-1] + list(zip(centers, r, s)) + ends[1]
    centers, r, s = (np.array(x) for x in zip(*rows))
    along = unit(np.gradient(centers, axis=0))
    side = unit(np.cross(along, up))
    lift = np.cross(side, along)
    angle = np.linspace(0, 2 * np.pi, ring, endpoint=False)
    ring_points = (side[:, None] * np.cos(angle)[None, :, None] + lift[:, None] * np.sin(angle)[None, :, None] * squash)
    return grid(centers[:, None] + ring_points * np.maximum(r, 0)[:, None, None], s)


def loop(points, radius, ring=8, squash=1.0, up=(0, 0, 1)):
    """A closed ring of cord or wire through the given points."""
    p = np.asarray(points, float)
    along = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0))
    side = unit(np.cross(along, up))
    lift = np.cross(side, along)
    angle = np.linspace(0, 2 * np.pi, ring, endpoint=False)
    rows = p[:, None] + radius * (side[:, None] * np.cos(angle)[None, :, None]
                                  + lift[:, None] * np.sin(angle)[None, :, None] * squash)
    form = grid(rows, along=True)
    # A ring encloses its own centre, so check the winding on the tube itself.
    if np.einsum('ij,ij', form.n, form.v - np.repeat(p, ring, 0)) < 0:
        form.n, form.f = -form.n, form.f[:, ::-1]
    return form


def circle(center, rx, ry=None, count=24, axis=2):
    a = np.linspace(0, 2 * np.pi, count, endpoint=False)
    p = np.c_[rx * np.cos(a), (ry or rx) * np.sin(a), np.zeros(count)]
    return np.roll(p, axis - 2, 1) + center


# The cross-section of a lock of hair: a rounded outside with a shallow inside.
_LOCK_ANGLES = np.radians([0, 32, 62, 90, 118, 148, 180, 270])
_LOCK_DEPTH = np.array([0, .62, .92, 1, .92, .62, 0, -.45])


def strand(path, widths, depths, outward, count=14, borders=(), soften=None, round_tip=0.0, round_root=0.0):
    """A tapering lock. outward is a point to face away from, or a direction per call.

    soften=(center, amount) bends the shading towards a sphere, which keeps toon
    light calm across many locks. round_tip is the share of the length that closes
    in a half circle instead of a point, and round_root does the same at the start.
    """
    s = _rings(count, borders)
    if round_tip:
        s = np.unique(np.r_[s, 1 - round_tip * np.array([.5, .3, .15, .05, .01])])
    if round_root:
        s = np.unique(np.r_[s, round_root * np.array([.5, .3, .15, .05, .01])])
    centers = spline(path, at=s)
    w, d = np.maximum(spline(widths, at=s), 0), np.maximum(spline(depths, at=s), 0)
    if round_tip:
        close = np.sqrt(np.maximum(1 - (np.maximum(s - 1 + round_tip, 0) / round_tip) ** 2, 0))
        w, d = w * close, d * close
    if round_root:
        close = np.sqrt(np.maximum(1 - (np.maximum(round_root - s, 0) / round_root) ** 2, 0))
        w, d = w * close, d * close
    along = unit(np.gradient(centers, axis=0))
    out = outward(centers) if callable(outward) else centers - np.asarray(outward, float)
    out = unit(out - np.sum(out * along, 1, keepdims=True) * along)
    side = np.cross(along, out)
    points = (centers[:, None] + side[:, None] * (np.cos(_LOCK_ANGLES)[None, :] * w[:, None])[..., None]
              + out[:, None] * (_LOCK_DEPTH[None, :] * d[:, None])[..., None])
    # A blunt end is closed with a flat face of its own.
    if w[-1] > .004:
        points = np.concatenate([points, points[-1:], np.repeat(points[-1:].mean(1, keepdims=True), len(_LOCK_ANGLES), 1)])
        points[-2:] += along[-1] * 2e-4
        s = np.r_[s, 1, 1]
    form = grid(points, s)
    form.a = np.tile(np.clip(_LOCK_DEPTH, 0, 1), len(s))     # 1 along the ridge, 0 at the edges
    if soften:
        center, amount = soften
        form.n = unit(form.n * (1 - amount) + unit(form.v - center) * amount)
    return form


def _superellipse(angle, w, d, power):
    s, c = np.sin(angle), np.cos(angle)
    return w * np.sign(s) * np.abs(s) ** (2 / power), d * np.sign(c) * np.abs(c) ** (2 / power)


class Body:
    """A vertical form given by (y, half width, half depth, z offset) sections."""

    def __init__(self, sections, power=2.3):
        self.sections = np.array(sorted(sections), float)
        self.power = power

    def at(self, y):
        t = np.interp(y, self.sections[:, 0], np.linspace(0, 1, len(self.sections)))
        return spline(self.sections[:, 1:], at=np.atleast_1d(t)).T

    def points(self, y, angle, grow=0.0):
        """angle 0 is the front, a quarter turn is the character's left."""
        w, d, z = self.at(y)
        x, depth = _superellipse(angle, w + grow, d + grow, self.power)
        return np.stack([x, np.broadcast_to(y, x.shape), depth + z], -1)

    def front(self, xy, side=1):
        w, d, z = self.at(xy[:, 1])
        k = np.clip(np.abs(xy[:, 0]) / w, 0, .98)
        return z + side * d * (1 - k ** self.power) ** (1 / self.power)

    def solid(self, low=None, high=None, ring=32, count=10, borders=(), grow=0.0, round_=.008):
        """A closed form between two heights with softly rounded ends."""
        low = self.sections[0, 0] if low is None else low
        high = self.sections[-1, 0] if high is None else high
        s = _rings(count, borders)
        angle = np.linspace(0, 2 * np.pi, ring, endpoint=False)
        rows = [(low + (high - low) * t, 0.0, t) for t in s]
        bottom = [(low - round_ * np.sin(q), -round_ * (1 - np.cos(q)), 0) for q in (1.4, .7)]
        top = [(high + round_ * np.sin(q), -round_ * (1 - np.cos(q)), 1) for q in (.7, 1.4)]
        points = [self.points(np.full(ring, y), angle, grow + g) for y, g, _ in bottom + rows + top]
        first, last = points[0].mean(0), points[-1].mean(0)
        points = np.array([np.tile(first, (ring, 1))] + points + [np.tile(last, (ring, 1))])
        return grid(points, [0] + [t for _, _, t in bottom + rows + top] + [1])

    def coat(self, low, high, gap, thick=.012, ring=30, count=8, grow=0.0, flare=0.0, back=False):
        """An open-fronted garment with real thickness and rounded edges.

        gap is the half width of the opening: a number, or a function of height.
        back puts the opening behind, as on an apron.
        """
        t = np.linspace(0, 1, count)
        y = low + (high - low) * t
        half = thick / 2
        # Around the cloth: up the outside, over the edge, down the inside.
        profile = ([(p, half) for p in y] + [(high + half * .8, half * .5), (high + half * .8, -half * .5)]
                   + [(p, -half) for p in y[::-1]] + [(low - half * .8, -half * .5), (low - half * .8, half * .5)])
        columns = []
        u = np.linspace(0, 1, ring)
        u = np.unique(np.r_[u, .004, .996])
        for k in u:
            edge = min(k, 1 - k)
            slim = 1.0 if edge > .003 else .35
            column = []
            for height, side in profile:
                h = np.clip(height, low, high)
                g = gap(h) if callable(gap) else gap
                w = self.at(h)[0][0] + grow
                start = np.arcsin(np.clip(g / w, 0, 1) ** (self.power / 2))
                angle = start + k * (2 * np.pi - 2 * start) + np.pi * back
                spread = flare * (1 - (h - low) / (high - low)) ** 2
                column.append(self.points(np.array([height]), np.array([angle]), grow + spread + side * slim)[0])
            columns.append(column)
        form = grid(np.array(columns), u, around=True)
        form.s = np.tile(np.clip([(p[0] - low) / (high - low) for p in profile], 0, 1), len(u))
        return form


# Signed distances for organic lumps that a grid is then wrapped around.

def ball(center, radii, power=2.0):
    c, r = np.asarray(center, float), np.asarray(radii, float)

    def distance(p):
        q = np.abs((p - c) / r) ** power
        return (np.sum(q, -1) ** (1 / power) - 1) * r.min()
    return distance


def capsule(a, b, ra, rb):
    a, b = np.asarray(a, float), np.asarray(b, float)

    def distance(p):
        t = np.clip((p - a) @ (b - a) / np.sum((b - a) ** 2), 0, 1)
        return np.linalg.norm(p - a - t[..., None] * (b - a), axis=-1) - (ra + (rb - ra) * t)
    return distance


def flipped(shape):
    return lambda p: shape(p * [-1, 1, 1])


def blend(first, *others):
    """others are (shape, softness) pairs merged into first."""
    def distance(p):
        d = first(p)
        for shape, k in others:
            e = shape(p)
            d = np.minimum(d, e) - np.maximum(k - np.abs(d - e), 0) ** 2 / (4 * k)
        return d
    return distance


def wrap(distance, center, ring=36, count=20, reach=.6, low=-90, high=90, axis=1, borders=(), seams=()):
    """Wrap a latitude-longitude grid around a lump that is star-shaped from center.
    borders are latitudes where a colour changes; 0 is level with center. seams are the same for
    angles from the front, on both sides."""
    center = np.asarray(center, float)
    lat = np.linspace(low, high, count)
    for b in borders:
        lat = np.sort(np.append(lat[np.abs(lat - b) > 2], [b - .02, b + .02]))
    lat = np.radians(lat)
    lon = np.linspace(0, 360, ring, endpoint=False)
    for b in [x for s in seams for x in (s, 360 - s)]:
        lon = np.sort(np.append(lon[np.abs(lon - b) > 2], [b - .02, b + .02]))
    lon = np.radians(lon)
    lat, lon = np.meshgrid(lat, lon, indexing='ij')
    d = np.stack([np.sin(lon) * np.cos(lat), np.sin(lat), np.cos(lon) * np.cos(lat)], -1)
    d = np.roll(d, axis - 1, -1)
    near, far = np.zeros(lat.shape), np.full(lat.shape, reach)
    for _ in range(30):
        mid = (near + far) / 2
        inside = distance(center + d * mid[..., None]) < 0
        near, far = np.where(inside, mid, near), np.where(inside, far, mid)
    points = center + d * near[..., None]
    form = grid(points)
    e = .002
    form.n = unit(np.stack([distance(form.v + o) - distance(form.v - o) for o in np.eye(3) * e], -1))
    return form


def plate(outline, surface, thick=.006, rings=2, bevel=.75, lift=0.0, side=1):
    """A raised flat piece, such as a badge or pocket, that follows a surface.

    outline is a star-shaped (x, y) polygon; surface gives z for (x, y).
    """
    outline = np.asarray(outline, float)
    middle = outline.mean(0)
    # Outside ring sits below the surface, the bevel ring at full height.
    steps = [(1, -.004), (1, thick * .6), (bevel + (1 - bevel) * .6, thick)]
    steps += [(bevel * r / rings, thick) for r in range(rings - 1, -1, -1)]
    rows = []
    for scale, height in steps:
        xy = middle + (outline - middle) * scale
        rows.append(np.c_[xy, surface(xy) + side * (height + lift)])
    form = grid(np.array(rows))
    if np.sum(form.n[-len(outline):, 2]) * side < 0:
        form.n, form.f = -form.n, form.f[:, ::-1]
    return form
