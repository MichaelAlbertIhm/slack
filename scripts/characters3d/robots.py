"""Helmets, visors and fittings for the robot crew."""
import numpy as np

from faces import FaceCanvas, oval
from forms import ball, blend, both, circle, join, loop, spline, tube, wrap
from model import CLOTH


def helmet(c, paint, radii, center, power=2.25, jaw=None):
    lump = ball(center, radii, power)
    if jaw:
        lump = blend(lump, jaw)
    c.add(wrap(lump, center, 46, 32), paint, 'head', CLOTH)
    return FaceCanvas(c, lump)


def rim(c, canvas, outline, paint, radius=.012, lift=.002):
    c.add(loop(np.c_[outline, canvas.depth(outline) + lift], radius, 10), paint, 'head')


def seam(canvas, points, paint, width=.004):
    canvas.stroke(spline(points, 8), [width, width], paint, .0012)


def back_seam(c, center, radii, paint, start=80, end=205, power=2.25):
    """A raised seam over the helmet; angles run from the front over the crown to the nape."""
    a = np.radians(np.linspace(start, end, 22))
    d = np.c_[np.zeros(22), np.sin(a), np.cos(a)]
    d /= np.sum(np.abs(d / radii) ** power, axis=1, keepdims=True) ** (1 / power)
    c.add(tube(np.asarray(center) + d * 1.002, [.002, .0065, .0065, .002], 6, 22), paint, 'head', CLOTH)


def back_panel(c, center, radii, rim, size=.074, power=2.25):
    """A round vent with three slots on the back of the helmet."""
    def at(x, y, lift):
        d = np.c_[x, y, -np.ones(len(x)) * .214]
        d /= np.sum(np.abs(d / radii) ** power, axis=1, keepdims=True) ** (1 / power)
        return np.asarray(center) + d * (1 + lift)
    a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    x, y = size * 1.15 * np.cos(a), size * np.sin(a) - .02
    c.add(loop(at(x, y, .004), .0075, 6), rim, 'head', CLOTH)
    for row in (-.030, 0, .030):
        x = np.linspace(-.042, .042, 8)
        c.add(tube(at(x, np.full(8, row - .02), .004), [.0075, .0075], 6, 8), rim, 'head', CLOTH)


def ear_cups(c, y, radius, ring, dome, x=.222, bulge=.030, z=-.005):
    # Taller than wide, as the side views draw them.
    rim = tube([(x - .030, y, z), (x + .016, y, z)], [radius * 1.06, radius * 1.06], 26, 4, dome=.12)
    rim.v = rim.v * [1, 1, .80] + [0, 0, z * .20]
    c.add(both(rim), ring, 'head')
    lump = ball((x + .020, y, z), (bulge + .010, radius * .88, radius * .66))
    c.add(both(wrap(lump, (x + .020, y, z), 24, 14, .15, axis=0)), dome, 'head')


def antenna(c, base, top, rod, bulb, size, joint='spring_antenna'):
    x, y, z = base
    c.add(tube([(x, y - .02, z), (x, y + .014, z)], [.026, .020], 16, 4), rod, 'head')
    c.add(tube([(x, y, z), (x + .006, (y + top) / 2, z), (x + .014, top, z)], [.0095, .0085, .0085], 10, 6), rod, joint)
    c.add(wrap(ball((x + .014, top + size * .6, z), (size, size * .86, size)), (x + .014, top + size * .6, z), 20, 14, .1), bulb, joint)


def _shut(center):
    """Flatten a stroke but keep its thickness, so a blinking light bar stays bright."""
    def move(q):
        middle = np.tile(q[len(q) // 3:2 * len(q) // 3], (3, 1))
        across = np.repeat([1, 0, -1], len(q) // 3) * .005
        return np.c_[middle[:, 0], center + (middle[:, 1] - center) * .10 + across]
    return move


def happy_eyes(canvas, paint, center=(.08, .775), lift=.003, width=.034, thick=.013):
    """Curved light bars that flatten when blinking."""
    cx, cy = center
    for side in (1, -1):
        u = np.linspace(-1, 1, 13)
        arc = np.c_[side * cx + u * width, cy - .012 + .034 * np.maximum(1 - np.abs(u * .98) ** 3, 0) ** .5]
        canvas.stroke(arc, [thick * .9, thick, thick * .9], paint, lift, blink=_shut(cy),
                      frown=lambda q: np.c_[q[:, 0], cy + .010 - (q[:, 1] - cy)], smile=lambda q: q + [0, .005])


def led_mouth(canvas, paint, y, lift=.003, width=.030):
    u = np.linspace(-1, 1, 9)
    line = np.c_[u * width, y + .008 * u ** 2]
    canvas.stroke(line, [.008, .012, .008], paint, lift, smile=lambda q: np.c_[q[:, 0] * 1.3, q[:, 1] + .010 * (q[:, 0] / width) ** 2 - .004],
                  frown=lambda q: np.c_[q[:, 0], 2 * y + .008 - q[:, 1]],
                  mouthOpen=lambda q: np.c_[q[:, 0], y + (q[:, 1] - y) * 3.2])
