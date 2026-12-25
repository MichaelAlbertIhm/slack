"""Dot: a robot with an old television for a head, in a purple hoodie."""
import numpy as np

import faces
import rig
import robots
import wardrobe as w
from forms import ball, both, join, loop, tube, wrap
from model import CLOTH, Character, FaceCanvas

CASE, CASE_DEEP, BEZEL, GLASS, MINT, METAL, ORANGE, INK = '#ecd9b6', '#c3a986', '#9b8468', '#2b3a4c', '#a9f0c4', '#8d8794', '#ef9f3c', '#2a2030'
HOOD, HOOD_DEEP, TROUSER, SHOE, CREAM = '#8068b4', '#54417f', '#4c4a62', '#dc5f52', '#fff0dc'
SCREEN = -.040      # the picture sits beside the knobs


def screen_face(canvas):
    """Square pixel eyes and a stepped smile on the glass."""
    cy = .836
    for side in (1, -1):
        cx = SCREEN + side * .066

        def shut(q):
            return np.c_[q[:, 0], cy + (q[:, 1] - cy) * .16]

        def happy(q, cx=cx):
            # The lower edge arches, so the squares turn into two smiling bows.
            low = q[:, 1] < cy
            return np.c_[q[:, 0], q[:, 1] + low * (.026 - 18 * (q[:, 0] - cx) ** 2)]

        def sad(q, cx=cx, side=side):
            return np.c_[q[:, 0], np.minimum(q[:, 1], cy + .012 - .7 * side * (q[:, 0] - cx))]
        canvas.blob(w.rectangle(cx, cy, .023, .032, .12, 28), MINT, .013, 3, blink=shut, smile=happy, frown=sad)
    y, wide = .752, .044
    u = np.linspace(-1, 1, 11)
    line = np.c_[SCREEN + u * wide, y + .018 * u ** 2 - .006]
    canvas.stroke(line, [.010, .013, .013, .010], MINT, .013, smile=lambda q: np.c_[SCREEN + (q[:, 0] - SCREEN) * 1.3, q[:, 1] + .012 * ((q[:, 0] - SCREEN) / wide) ** 2 - .004],
                  frown=lambda q: np.c_[q[:, 0], 2 * y + .004 - q[:, 1]], mouthOpen=lambda q: np.c_[q[:, 0], y + (q[:, 1] - y) * 2.6])


def head(c):
    middle = np.array([0, .792, 0])

    def lump(p):
        # The tube at the back is narrower than the front.
        slim = 1 - .20 * np.clip(-p[..., 2:3] / .19, 0, 1)
        q = p - middle
        return ball((0, 0, 0), (.250, .200, .186), 5)(np.concatenate([q[..., :2] / slim, q[..., 2:3]], -1))
    c.add(wrap(lump, middle, 64, 40), CASE, 'head', CLOTH)
    canvas = FaceCanvas(c, lump)
    robots.rim(c, canvas, faces.oval((SCREEN, .792), (.172, .152), 44, 3.6), BEZEL, .013)
    faces.screen(canvas, faces.oval((SCREEN, .792), (.163, .143), 44, 3.6), GLASS, '#5a7288', rim=.010)
    screen_face(canvas)
    # Two knobs and the loudspeaker.
    for y, paint in ((.872, ORANGE), (.802, METAL)):
        z = float(canvas.depth(np.array([[.190, y]]))[0])
        c.add(tube([(.190, y, z - .01), (.190, y, z + .010)], [.034, .034], 18, 4, dome=.1), BEZEL, 'head', 'cloth_noline')
        c.add(tube([(.190, y, z), (.190, y, z + .026)], [.027, .025], 18, 4, dome=.15), paint, 'head', 'cloth_noline')
        c.add(tube([(.190, y - .002, z + .0310), (.190, y + .020, z + .0310)], [.0042, .0042], 6, 3), INK, 'head', 'cloth_noline')
    for y in (.738, .712, .686):
        z = float(canvas.depth(np.array([[.190, y]]))[0])
        c.add(tube([(.168, y, z), (.212, y, z - .002)], [.0060, .0060], 6, 4), BEZEL, 'head', 'cloth_noline')
    # A seam round the case and slots at the sides.
    a = np.linspace(0, 2 * np.pi, 56, endpoint=False)
    s, k = np.sin(a), np.cos(a)
    r = (np.abs(s / .250) ** 5 + np.abs(k / .200) ** 5) ** -.2 * .9995
    c.add(loop(np.c_[r * s, .792 + r * k, np.full(56, .072)], .0065, 6), BEZEL, 'head', 'cloth_noline')
    slots = []
    for y in (.866, .826, .786, .746):
        slots.append(tube([(.2495, y, .010), (.241, y, -.085)], [.0060, .0060], 6, 5))
    c.add(both(join(*slots)), BEZEL, 'head', 'cloth_noline')
    # The back: a raised panel, three slots and a small lamp.
    back = wrap(ball((0, .792, -.172), (.150, .130, .044), 4.5), (0, .792, -.172), 36, 20, .3, axis=2)
    c.add(back, CASE_DEEP, 'head', CLOTH)
    for y in (.850, .810, .770):
        c.add(tube([(-.080, y, -.2155), (.080, y, -.2155)], [.0070, .0070], 6, 4), '#8a7258', 'head', 'cloth_noline')
    c.add(wrap(ball((0, .715, -.212), (.022, .022, .014)), (0, .715, -.212), 14, 10, .1), ORANGE, 'head')
    # Two aerials on a round foot.
    c.add(wrap(ball((0, .988, -.01), (.066, .034, .056)), (0, .988, -.01), 24, 12, .15), METAL, 'head')
    for side, name in ((1, 'left'), (-1, 'right')):
        top = np.array([side * .150, 1.142, -.01 + side * .040])
        c.add(tube([(side * .012, 1.000, -.01), (side * .080, 1.068, -.01 + side * .018), top], [.0100, .0090, .0085], 8, 6), METAL, 'spring_antenna_' + name)
        c.add(wrap(ball(top, (.030, .030, .030)), top, 16, 12, .1), ORANGE, 'spring_antenna_' + name)


def build():
    c = Character('dot', [('spring_antenna_' + name, 'head', (side * .015, 1.000, -.01)) for side, name in ((1, 'left'), (-1, 'right'))])
    c.ink = INK
    c.build = rig.Build(head=1.06, width=.98, depth=.94, torso=.97, sleeve=1.10, arm=1.06, hand=1.16, leg=.80, thigh=1.0, foot=.78)
    head(c)
    w.neck(c, METAL, CLOTH)
    hoodie = w.Body([(.222, .144, .116, 0), (.27, .147, .119, 0), (.34, .139, .111, 0), (.40, .129, .103, 0), (.465, .111, .091, 0), (.505, .079, .073, 0), (.522, .058, .058, 0)])
    w.top(c, HOOD, .228, .508, 0, body=hoodie)
    w.ring(c, hoodie, .236, HOOD_DEEP, .013, .003)
    front = w.front_of(hoodie, 0)
    # The kangaroo pocket and the cords.
    w.badge(c, np.array([(-.054, .344), (.054, .344), (.092, .290), (.092, .262), (-.092, .262), (-.092, .290)]), HOOD, front, .010, rings=3)
    for side in (1, -1):
        w.folds(c, HOOD_DEEP, w.front_of(hoodie, .009), [[(side * .058, .340), (side * .078, .318), (side * .092, .290)]], .0062)
        c.add(tube([(side * .034, .470, .108), (side * .036, .440, .117), (side * .034, .412, .121)], [.0075, .0075], 8, 7), CREAM, 'chest', 'cloth_noline')
        c.add(tube([(side * .034, .412, .121), (side * .034, .398, .121)], [.0100, .0100], 8, 3), ORANGE, 'chest', 'cloth_noline')
    radii = (.044, .054, .062, .066, .062)
    w.sleeve(c, HOOD, end=.275, radii=radii, cuff=HOOD_DEEP, cuff_radius=.058, cuff_length=.026)
    w.worn_sleeve(c, HOOD_DEEP, radii, .260)
    w.mitts(c, METAL, material=CLOTH)
    w.collar(c, HOOD, spread=.092, thick=.029, drop=.470, stand=.530, back=.088)
    c.add(wrap(ball((0, .478, -.082), (.142, .104, .062), 2.3), (0, .478, -.082), 28, 16, .25), HOOD, 'chest')
    w.trousers(c, TROUSER, low=.040, radii=(.064, .061, .058, .057), grow=0)
    w.worn_legs(c, '#2f2c42', (.064, .061, .058, .057), .040)
    w.shoes(c, SHOE, CREAM, shaft_radius=.052)
    c.lower_head(.045)
    return c
