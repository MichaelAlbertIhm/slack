"""Hair traced from the original drawings.

Every drawing shows the head turned a little to the viewer's left. A lock is given by
points in the drawing's own pixels and laid on the head from that same side, so the
outline and the fringe of the drawing come back when the model is seen from there.
"""
import numpy as np

from forms import grid, spline, strand, unit
from hair import Scalp
from model import HAIR

PIXEL = .014


class Trace:
    """middle is the column of the head's axis and chin the row of the chin in the drawing."""

    def __init__(self, scalp, middle=20, chin=38.5, yaw=22, pixel=PIXEL, chin_height=.578):
        a = np.radians(yaw)
        self.scalp, self.middle, self.chin, self.pixel, self.chin_height = scalp, middle, chin, pixel, chin_height
        self.right, self.near = np.array([np.cos(a), 0, -np.sin(a)]), np.array([np.sin(a), 0, np.cos(a)])

    def points(self, line, lift, back=0.0):
        """Drawing pixels to the outside of the hair, on the side that faces the viewer."""
        line = np.asarray(line, float)
        x = (line[:, 0] - self.middle) * self.pixel
        y = self.chin_height + (self.chin - line[:, 1]) * self.pixel - self.scalp.center[1]
        size = self.scalp.radii + np.asarray(lift, float)[:, None]
        # Below its widest place hair hangs down instead of following the skull.
        high = np.where(y < 0, y * .55, y) / size[:, 1]
        depth = size[:, 2] * np.sqrt(np.maximum(1 - (x / size[:, 0]) ** 2 - high ** 2, 0)) - back
        return self.scalp.center + x[:, None] * self.right + depth[:, None] * self.near + y[:, None] * [0, 1, 0]

    def lock(self, line, width, thick=1.9, lift=(.004, .030, .012), root=.5, belly=.4, back=0.0, point=2.0, count=13, soft=.30, face=.7):
        """One lock along a line of pixels, root first. width and thick are in pixels too;
        lift holds the height above the scalp at the root, in the middle and at the tip."""
        t = np.linspace(0, 1, 11)
        path = self.points(spline(np.asarray(line, float), at=t), spline(lift, at=t), back)
        shape = np.where(t < belly, root + (1 - root) * np.sin(t / belly * np.pi / 2), 1 - np.maximum((t - belly) / (1 - belly), 0) ** point)
        shape[0] = .05
        half, deep = width * self.pixel / 2, thick * self.pixel

        def outward(p):
            # At the rim a lock turns its broad side to the viewer, as a drawn one does.
            return unit(p - self.scalp.center) + face * self.near
        return strand(path, half * shape, deep * np.minimum(shape * 1.1, 1), outward, count, soften=(self.scalp.center, soft))


def shingles(scalp, rows, width=.066, thick=.030, flick=.05, puff=.030, swirl=.10, seed=1, span=(70, 300)):
    """Layers of short locks for the sides and the back, which no drawing shows.
    rows holds (start elevation, end elevation, count, lift) from the top down."""
    rng, out = np.random.default_rng(seed), []
    for i, (top, low, count, lift) in enumerate(rows):
        for k in range(count):
            a = span[0] + (span[1] - span[0]) * (k + .5 + .25 * (i % 2)) / count + rng.uniform(-4, 4)
            side = 1 if (k + i) % 2 else -1
            size = rng.uniform(.85, 1.15)
            out.append(scalp.lock(a + side * 5, low + rng.uniform(-5, 5), width * size, thick, lift=lift, puff=puff, flick=flick * rng.uniform(.6, 1.3),
                                  start=(a - side * 7, top), swirl=swirl * side, count=11))
    return out


def add_locks(c, groups, drawn=(), weights='head'):
    """Both are lists of (colour or paint, locks). drawn holds creases and lights, which get no outline."""
    from forms import join
    for paint, locks in groups:
        c.add(join(*locks), paint, weights, HAIR)
    for paint, locks in drawn:
        c.add(join(*locks), paint, weights, HAIR + '_noline')
