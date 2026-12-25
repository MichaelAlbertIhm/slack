"""Heads, ears and tails for the animal crew."""
import numpy as np

import rig
from faces import FaceCanvas
from forms import ball, blend, both, flipped, join, plate, rotation, strand, tube, wrap
from model import FUR_BODY, PATCH


def head(c, paint, radii=(.246, .226, .215), jaw=(.205, .110, .175), cheek=None, muzzle=None, center=(0, .795, 0), border=None, seam=None):
    """A wide plush head. cheek and muzzle are (centre, radii, softness).
    border is a height where the paint changes along a clean level line,
    seam an angle from the front, in degrees, where it changes along an upright one."""
    x, y, z = center
    parts = [(ball((x, y - .105, z + .022), jaw), .07)]
    for extra in (cheek, muzzle):
        if extra:
            lump = ball(extra[0], extra[1])
            parts.append((lump, extra[2]))
            if extra[0][0]:
                parts.append((flipped(lump), extra[2]))
    lump = blend(ball(center, radii), *parts)
    c.add(wrap(lump, (0, border or .755, 0), 46, 34, borders=(0,) if border else (), seams=(seam,) if seam else ()), paint, 'head', FUR_BODY)
    return FaceCanvas(c, lump)


def patch(c, canvas, outline, paint, thick=.0035, rings=4):
    """A marking that lies on the face, without an outline."""
    canvas.base = max(canvas.base, thick + .0008)
    return c.add(plate(outline, canvas.depth, thick, rings, bevel=.92), paint, 'head', PATCH)


def back_stroke(c, canvas, angles, widths, paint, turn=0.0, center=(0, .795, 0)):
    """A marking over the crown and down the back of the head. Angles run from the front (0) over
    the crown (90) to the nape (about 220); turn moves the line sideways, in degrees."""
    a, side = np.radians(np.linspace(*angles, 14)), np.radians(turn)
    d = np.c_[np.sin(side) * np.ones(14), np.sin(a) * np.cos(side), np.cos(a) * np.cos(side)]
    near, far = np.zeros(14), np.full(14, .6)
    for _ in range(30):
        mid = (near + far) / 2
        inside = canvas.distance(np.asarray(center) + d * mid[:, None]) < 0
        near, far = np.where(inside, mid, near), np.where(inside, far, mid)
    # Mostly sunk into the fur, so that it reads as colour and not as a cord.
    path = np.asarray(center) + d * near[:, None]
    c.add(tube(path - d * .003, widths, 8, 14, up=(1, 0, 0)), paint, 'head', PATCH)


def nose(c, canvas, y, radii, paint, sink=.004):
    z = float(canvas.depth(np.array([[0., y]]))[0]) - sink
    c.add(wrap(ball((0, y, z), radii, 2.2), (0, y, z), 16, 10, .1), paint, 'head', FUR_BODY)


def pointed_ear(base, tip, width, depth=.056, inner=.66, lean=0.0, point=1.25, turn=48):
    """An upright ear on the character's left: (outer form, inner form).

    turn is how far, in degrees, the open side faces outwards: ears have a side view too.
    point near 1 gives a sharp cat ear, 2 and above a round one.
    """
    base, tip = np.asarray(base, float), np.asarray(tip, float)
    t = np.linspace(0, 1, 13)[:, None]
    bow = np.array([.018 + lean, 0, 0])
    # Rows crowd towards the tip, where the outline turns fastest.
    t = 1 - (1 - t) ** 1.5
    path = base + (tip - base) * t + bow * np.sin(np.pi * t)
    u = np.clip((t[:, 0] - .10) / .90, 0, 1)
    shape = np.maximum(1 - u ** point, 0) ** (1 / point if point > 1.6 else 1)

    def backwards(p):
        return np.tile([.12, 0, -1.0], (len(p), 1))
    outer = strand(path, width * shape, depth * np.minimum(shape * 1.4, 1), backwards, 15)
    small = base + (path - base) * .85 + np.array([-.004, -.008, depth * .44])
    lining = strand(small, width * inner * shape, .006 * np.minimum(shape * 1.4, 1), lambda p: -backwards(p), 13)
    spin = rotation((0, 1, 0), turn)
    return outer.turned(spin, base), lining.turned(spin, base)


def add_ears(c, outer, lining, paint, inside, material=FUR_BODY, joint='spring_ear'):
    def sway(p):
        return {joint + '_left': (p[:, 0] > 0) * 1.0, joint + '_right': (p[:, 0] <= 0) * 1.0}
    c.add(both(outer), paint, sway, material)
    c.add(both(lining), inside, sway, material)


def ear_joints(x, y, z=0.0, joint='spring_ear'):
    return [(joint + '_left', 'head', (x, y, z)), (joint + '_right', 'head', (-x, y, z))]


def tail(c, path, radii, paint, borders=(), material=FUR_BODY, ring=16, count=18):
    """A tail that swings on spring_tail_1..3, which must sit along path."""
    form = tube(path, radii, ring, count, borders)

    def sway(p):
        s = form.s
        a, b, d = rig.ramp(s, .04, .16), rig.ramp(s, .30, .50), rig.ramp(s, .62, .82)
        return {'hips': 1 - a, 'spring_tail_1': a - b, 'spring_tail_2': b - d, 'spring_tail_3': d}
    c.add(form, paint, sway, material)


def tail_joints(path):
    from forms import spline
    p = spline(path, at=[.06, .40, .72])
    return [('spring_tail_1', 'hips', tuple(p[0])), ('spring_tail_2', 'spring_tail_1', tuple(p[1])),
            ('spring_tail_3', 'spring_tail_2', tuple(p[2]))]


def tuft(points, width, depth, center=(0, .80, 0)):
    k = np.array([.6, 1, .8, 0])
    return strand(points, width * k, depth * k, center, 9)
