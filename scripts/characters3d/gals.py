"""Pieces shared by the four gal designs: hoods and heavy drawn features."""
import numpy as np

from faces import oval
from forms import ball, blend, grid, join, loop, rotation, spline, strand, tube, wrap
from model import CLOTH


# These drawings have a black line, violet shade and hard white lights.
INK, LOOK = '#060606', dict(shade='#b0969a', white='#ae96f6', gloss=.9)


def hood(c, paint, lining, inside=None, center=(0, .790, -.014), radii=(.272, .276, .290), opening=47, flare=(), tail=None, drawn=None):
    """A cloth hood around the head with a rolled edge. opening is in degrees from the front;
    drawn=(top, side, bottom, power) gives those of a pointed opening instead, where a power near 1 makes straight edges."""
    center = np.asarray(center, float)
    lump = ball(center, radii, 2.1)
    if flare or tail:
        lump = blend(lump, *[(ball((side * x, y, z), size), .09) for side in (1, -1) for (x, y, z), size in flare], *([tail] if tail else []))
    # flare pushes the cloth out beside the jaw; tail is a blended (shape, softness) point.
    form = wrap(lump, center, 44, 24, low=-90, high=90 - (min(drawn[:3]) if drawn else opening), axis=2)
    if drawn:
        form = _reach(form, center, *drawn)
    c.add(form, paint, 'head', CLOTH)
    edge = form.v.reshape(24, 44, 3)[-1]
    c.add(loop(edge, .017, 10), paint, 'head', CLOTH)
    # A stitched seam over the crown and two folds at the nape give the back some shape.
    seams = []
    for start, end, side, pull in ((58, 200, 0, 0), (128, 214, .30, .10), (128, 214, -.30, -.10)):
        a = np.radians(np.linspace(start, end, 20))
        d = np.c_[side + pull * np.sin((a - a[0]) / (a[-1] - a[0]) * np.pi / 2), np.sin(a), np.cos(a)]
        d /= np.linalg.norm(d / radii, axis=1, keepdims=True)
        seams.append(tube(center + d * 1.004, [.002, .0075, .0075, .002], 6, 20))
    c.add(join(*seams), lining, 'head', CLOTH)
    # The lining runs straight back from the edge until it meets the face.
    inner = edge * [1, 1, 1] - [0, 0, .11]
    c.add(grid(np.stack([edge, (edge + inner) / 2, inner])), inside or lining, 'head', CLOTH)
    return edge


def _reach(form, center, top, side, bottom, power):
    """End every column of the hood where the drawn opening begins."""
    v, n = form.v.reshape(24, 44, 3), form.n.reshape(24, 44, 3)
    rows = np.arange(24)
    for j in range(44):
        ray = v[:, j] - center
        polar = np.degrees(np.arctan2(np.hypot(ray[:, 0], ray[:, 1]), ray[:, 2]))
        x, y = ray[-1, :2] / np.hypot(*ray[-1, :2])
        end = ((abs(x) / side) ** power + (abs(y) / (top if y > 0 else bottom)) ** power) ** (-1 / power)
        last = np.interp(-end, -polar, rows)
        at = rows * last / 23
        for grid_ in (v, n):
            grid_[:, j] = np.stack([np.interp(at, rows, grid_[:, j, k]) for k in range(3)], 1)
    form.v, form.n = v.reshape(-1, 3), n.reshape(-1, 3)
    return form


def swoop(center, radii, degrees, power=2.4, ring=40, count=26, lean=0.0):
    """One great smooth mass of hair, tilted around the viewing axis."""
    turn = rotation((0, 0, 1), degrees) @ rotation((0, 1, 0), lean)
    form = wrap(ball((0, 0, 0), radii, power), (0, 0, 0), ring, count, max(radii) * 1.8, axis=0)
    return form.turned(turn).moved(np.asarray(center, float))


def streak(center, radii, degrees, across, width, reach=(.80, -.92), depth=.020, power=2.4):
    """A raised lock that follows a swoop from its root to its tip, at a height of -1..1 across it."""
    t = np.linspace(0, 1, 9)
    x = reach[0] + (reach[1] - reach[0]) * t
    y = across * (1 - .35 * t) * np.sqrt(np.maximum(1 - np.abs(x) ** power, 0))
    z = np.maximum(1 - np.abs(x) ** power - np.abs(y) ** power, 0) ** (1 / power)
    path = np.c_[x, y, z] * (np.asarray(radii) - .002)
    turn = rotation((0, 0, 1), degrees)
    form = strand(path, width * np.array([.05, .6, .9, 1, .95, .85, .65, .4, 0]), depth * np.array([.2, .7, 1, 1, 1, .9, .7, .5, 0]), (0, 0, 0), 15,
                  soften=((0, 0, 0), .4))
    return form.turned(turn).moved(np.asarray(center, float))


def side_streak(center, radii, degrees, across, width, depth=.036, start=84, end=-62, power=2.4):
    """A raised lock over the outer side of a swoop, from the crown down; across is -1..1 from back to front."""
    t = np.radians(np.linspace(start, end, 11))
    d = np.c_[-np.cos(t), np.sin(t), np.full(11, 0.0)]
    d /= np.sum(np.abs(d) ** power, 1, keepdims=True) ** (1 / power)
    z = across * np.linspace(.75, 1.1, 11)
    path = np.c_[d[:, :2] * (1 - np.abs(z) ** power)[:, None] ** (1 / power), z] * (np.asarray(radii) - .002)
    form = strand(path, width * np.array([.05, .55, .85, 1, 1, 1, .95, .85, .65, .4, 0]), depth * np.array([.2, .7, 1, 1, 1, 1, 1, .9, .7, .5, 0]), (0, 0, 0), 15,
                  soften=((0, 0, 0), .4))
    return form.turned(rotation((0, 0, 1), degrees)).moved(np.asarray(center, float))


def smirk(face, y=.640, line='#3a1712'):
    u = np.linspace(0, 1, 11)
    points = np.c_[-.020 + .056 * u, y - .004 + .020 * u ** 2.2]

    def open_(q):
        return q + np.c_[np.zeros(len(q)), .010 * np.sin(np.pi * np.clip((q[:, 0] + .020) / .056, 0, 1))]
    # Opened, the smirk drops a rounded lower lip and keeps its upper line.
    t = np.linspace(0, np.pi, 11)[1:-1]
    upper = open_(points)
    lower = np.c_[.008 + .026 * np.cos(t), np.interp(.008 + .026 * np.cos(t), upper[:, 0], upper[:, 1]) - .030 * np.sin(t) ** .7]
    face.blob(np.vstack([upper, lower]), '#8c2a33', .0014, 2, mouthOpen=lambda q: q,
              rest=lambda q: np.c_[q[:, 0], np.interp(q[:, 0], points[:, 0], points[:, 1])])
    face.stroke(points, [.003, .007, .008, .005], line, .0030, mouthOpen=open_, smile=lambda q: q + np.c_[np.zeros(len(q)), .006 * np.clip(q[:, 0] / .036, 0, 1)],
                frown=lambda q: np.c_[q[:, 0], 2 * y - q[:, 1]])


class Drawing:
    """Turns pixels of a gal drawing into places on the model.

    middle is the column of the head's axis, chin the row of the chin. The faces look
    a few degrees to the viewer's left, so everything traced is turned by yaw at the end.
    """

    def __init__(self, middle, chin, pixel=.004, yaw=10, chin_height=.578):
        self.middle, self.chin, self.pixel, self.chin_height = middle, chin, pixel, chin_height
        self.turn = rotation((0, 1, 0), yaw)

    def flat(self, line):
        line = np.asarray(line, float)
        return np.stack([(line[..., 0] - self.middle) * self.pixel, self.chin_height + (self.chin - line[..., 1]) * self.pixel], -1)

    def place(self, form):
        return form.turned(self.turn)

    def mound(self, center, size, depth, height, power=2.0):
        """A dome over the drawing's plane: depth(x, y) with its top at depth + height. center and size are in pixels."""
        at, size = self.flat(center), np.asarray(size, float) * self.pixel

        def surface(q):
            r = np.sum(np.abs((q - at) / size) ** power, 1)
            return depth + height * np.maximum(1 - r, 0) ** (1 / power)
        return surface

    def slab(self, corners, surface, skirt=.09, bevel=.012, lift=0.0, rings=5, step=5):
        """A thick piece with the drawn outline whose front follows surface. Corners stay sharp; the skirt runs back to the head."""
        corners = np.asarray(corners, float)
        rim = [np.linspace(a, b, max(int(np.linalg.norm(b - a) / step), 1) + 1)[:-1] for a, b in zip(corners, np.roll(corners, -1, 0))]
        outline = self.flat(np.vstack(rim))
        middle = outline.mean(0)
        rows = []
        for scale, back in [(0, skirt), (.97, skirt), (1, bevel * 1.2), (1 - .5 * bevel / .12, 0)] + [(.92 * k / rings, 0) for k in range(rings, -1, -1)]:
            xy = middle + (outline - middle) * scale
            rows.append(np.c_[xy, surface(xy) + lift - back])
        form = grid(np.array(rows))
        if np.sum(form.n[-len(outline):, 2]) < 0:
            form.n, form.f = -form.n, form.f[:, ::-1]
        return self.place(form)

    def lock(self, line, width, depth, thick=.05, root=.7, count=16, sides=.0):
        """A flat lock along a line of pixels; depth is its distance towards the viewer at the root and at the tip."""
        t = np.linspace(0, 1, 15)
        path = np.c_[self.flat(spline(np.asarray(line, float), at=t)), np.interp(t, np.linspace(0, 1, len(depth)), depth)]
        shape = np.where(t < .35, root + (1 - root) * np.sin(t / .35 * np.pi / 2), np.maximum(1 - ((t - .35) / .65) ** 2.4, 0))
        shape[0] = .05
        return self.place(strand(path, width * self.pixel / 2 * shape, thick * np.minimum(shape * 1.1, 1), lambda p: np.tile([0, 0, 1.0], (len(p), 1)), count))
