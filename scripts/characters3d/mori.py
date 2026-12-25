"""Mori: a frog courier in a blue duffle coat and yellow rain boots."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import ball, both, flipped, plate, wrap
from model import FUR_BODY, PATCH, Character, FaceCanvas
from paint import color

SKINTONE, DEEP, CREAM, INK, LINE = '#86c06a', '#5f9a50', '#f3eec2', '#1d2a1c', '#23331f'
COAT, COAT_DEEP, COAT_LIGHT, TOGGLE, BOOT = '#4f8fc4', '#2f6494', '#8bb8dc', '#fbe3a6', '#f2b53c'
THROAT = .706


def eyes(c):
    """Two big eyes on top of the head. Their whites close with the lids."""
    dome = ball((.146, .968, .034), (.100, .104, .096))
    c.add(both(wrap(dome, (.146, .968, .034), 26, 18, .2)), SKINTONE, 'head', FUR_BODY)
    canvas = FaceCanvas(c, lambda p: np.minimum(dome(p), flipped(dome)(p)))
    canvas.near = .034
    cx, cy = .150, .968

    def shut(q):
        return np.c_[np.sign(q[:, 0]) * (cx + (np.abs(q[:, 0]) - cx) * .2), cy - .002 + (q[:, 1] - cy) * .02]

    def lid(q):
        return np.c_[q[:, 0], cy - .004 - .016 * ((np.abs(q[:, 0]) - cx - .010) / .07) ** 2 + (q[:, 1] - cy) * .9]

    def happy(q):
        return np.c_[q[:, 0], np.maximum(q[:, 1], cy - .040 - 4 * (np.abs(q[:, 0]) - cx) ** 2)]

    def sad(q):
        return np.c_[q[:, 0], np.minimum(q[:, 1], cy + .046 - .55 * (np.abs(q[:, 0]) - cx))]
    for side in (1, -1):
        canvas.blob(faces.oval((side * (cx + .010), cy), (.068, .076), 32), '#fffbe8', .0022, 4, blink=shut, smile=happy, frown=sad)
        # The line of the closed lid waits under the white.
        canvas.blob(faces.oval((side * (cx + .010), cy), (.064, .0075), 24), INK, .0010, 2, blink=lid)
    faces.dot_eyes(canvas, (cx - .006, cy), (.031, .052), rgb=INK)


def build():
    c = Character('mori')
    c.ink = INK
    c.build = rig.Build(head=1.06, width=1.0, depth=.94, torso=.97, sleeve=1.12, arm=1.02, hand=1.22, leg=.78, thigh=1.10, foot=.92)

    def skin(form):
        x, y, z = form.v.T
        return np.where(((y < THROAT) & (np.abs(np.arctan2(x, z)) < np.radians(118)))[:, None], color(CREAM), color(SKINTONE))
    canvas = animals.head(c, skin, (.252, .186, .232), (.212, .104, .200), cheek=((.150, .705, .066), (.096, .080, .092), .06), center=(0, .786, 0), border=THROAT, seam=118)
    canvas.base = .003
    eyes(c)
    faces.human_mouth(canvas, line=LINE, y=.722, width=.128, drop=.060, curve=.024, thick=.0115, inside='#8a3038')
    for side in (1, -1):
        canvas.blob(faces.oval((side * .020, .806), (.006, .005), 10), DEEP, .0014, 1)
    faces.cheeks(canvas, '#ee9a86', (.168, .744), (.030, .015))
    # Spots on the back of the head.
    behind = FaceCanvas(c, lambda p: canvas.distance(p * [1, 1, -1]))
    for spot in ((.030, .910), (-.042, .850), (.034, .790)):
        c.add(plate(faces.oval(spot, (.026, .019), 18), lambda q: -behind.depth(q), .0030, 2, side=-1), DEEP, 'head', PATCH)
    w.neck(c, SKINTONE, FUR_BODY)
    coat = w.Body([(.185, .166, .134, 0), (.25, .154, .122, 0), (.33, .142, .112, 0), (.40, .130, .104, 0), (.465, .112, .092, 0), (.505, .080, .074, 0), (.525, .058, .058, 0)])
    w.top(c, COAT, .192, .508, 0, body=coat)
    w.ring(c, coat, .200, COAT_LIGHT, .008, .005)
    front, back = w.front_of(coat, 0), w.back_of(coat, 0)
    w.badge(c, w.rectangle(0, .330, .0045, .130, .1, 12), COAT_DEEP, front, .004)
    for y in (.330, .395):
        w.badge(c, w.rectangle(0, y, .044, .0085, .5, 16), TOGGLE, front, .009)
        for side in (1, -1):
            w.badge(c, faces.oval((side * .040, y), (.012, .012), 12), TOGGLE, front, .012)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .088, .262, .040, .030, .25), COAT, front, .008)
        w.badge(c, w.rectangle(side * .088, .288, .043, .010, .4), COAT_DEEP, front, .012)
    w.badge(c, w.rectangle(0, .270, .0045, .066, .1, 12), COAT_DEEP, back, .004, side=-1)
    w.folds(c, COAT_DEEP, w.front_of(coat, .003), [[(s * .122, .440), (s * .104, .412), (s * .106, .360)] for s in (1, -1)])
    radii = (.044, .054, .062, .066, .062)
    w.sleeve(c, COAT, end=.280, radii=radii, cuff=COAT_LIGHT, cuff_radius=.062, cuff_length=.022)
    w.worn_sleeve(c, COAT_DEEP, radii)
    w.mitts(c, SKINTONE, material=FUR_BODY)
    # The hood rests on the shoulders and hangs down behind.
    w.collar(c, COAT, spread=.092, thick=.029, drop=.468, stand=.530, back=.088)
    c.add(wrap(ball((0, .478, -.082), (.142, .104, .062), 2.3), (0, .478, -.082), 28, 16, .25), COAT, 'chest')
    w.trousers(c, SKINTONE, low=.050, waist=.29, radii=(.056, .054, .052, .052), grow=-.002, material=FUR_BODY)
    w.shoes(c, BOOT, '#b67a1e', shaft=.040, shaft_radius=.062, width=.060, trim='#ffd069')
    c.lower_head(.045)
    return c
