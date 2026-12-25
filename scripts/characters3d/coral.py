"""Coral: an axolotl scientist in a lab coat, goggles on the brow."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import ball, both, circle, join, loop, rotation, strand, tube, wrap
from model import FUR_BODY, Character

SKINTONE, DEEP, GILL, GILL_DEEP, INK = '#f7bcc4', '#dc8f9d', '#e4607a', '#b8405c', '#3a1c26'
COAT, COAT_SHADE, SEAM, TEAL, TROUSER, STRAP, GLASS = '#f8f1e8', '#cfc5c6', '#8d7f86', '#3f9a9c', '#59627f', '#5b4a5c', '#6fd0cc'
TAIL = [(0, .275, -.070), (0, .222, -.145), (0, .205, -.220), (0, .222, -.290), (0, .250, -.345)]


def build():
    c = Character('coral', animals.ear_joints(.205, .830, -.04) + animals.tail_joints(TAIL))
    c.ink = INK
    c.build = rig.Build(head=1.06, width=.96, depth=.92, torso=1.0, sleeve=1.12, arm=1.02, hand=1.16, leg=.76, thigh=1.02, foot=.78)
    canvas = animals.head(c, SKINTONE, (.250, .204, .208), (.206, .108, .180), cheek=((.146, .706, .066), (.092, .080, .092), .06), center=(0, .792, 0))
    faces.dot_eyes(canvas, (.128, .786), (.030, .050), rgb=INK)
    faces.human_mouth(canvas, line=INK, y=.716, width=.036, drop=.040, curve=.014, thick=.0095)
    faces.cheeks(canvas, '#ee8b96', (.166, .728), (.030, .015))
    # Six feathery gills that sweep back.
    fronds = []
    for path, wide in (([(.170, .880, -.050), (.248, .968, -.105), (.326, 1.052, -.175)], .040), ([(.215, .820, -.050), (.296, .842, -.115), (.374, .872, -.190)], .036),
                       ([(.200, .752, -.045), (.276, .728, -.105), (.340, .690, -.170)], .034)):
        fronds.append(strand(path, [wide * .75, wide, wide * .95, wide * .8], [.020, .024, .022, .016], lambda p: np.tile([.75, .1, .66], (len(p), 1)), 12, round_tip=.22))

    def sway(p):
        return {'spring_ear_left': (p[:, 0] > 0) * 1.0, 'spring_ear_right': (p[:, 0] <= 0) * 1.0}
    c.add(both(join(*fronds)), GILL, sway, FUR_BODY)
    # A darker stripe from the crown to the nape.
    animals.back_stroke(c, canvas, (84, 196), [.008, .050, .056, .040, .006], GILL, center=(0, .792, 0))
    # Goggles: a band round the head and two lenses.
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    out = np.c_[np.sin(a), np.zeros(40), np.cos(a)]
    y = .918
    near, far = np.zeros(40), np.full(40, .5)
    for _ in range(26):
        mid = (near + far) / 2
        inside = canvas.distance(out * mid[:, None] + [0, y, 0]) < 0
        near, far = np.where(inside, mid, near), np.where(inside, far, mid)
    c.add(loop(out * (near + .002)[:, None] + [0, y, 0], .021, 8, .40, up=out), STRAP, 'head')
    turn = rotation((1, 0, 0), -28)
    for side in (1, -1):
        spin = rotation((0, 1, 0), side * 16) @ turn
        x = side * .078
        at = np.array([x, y + .004, float(canvas.depth(np.array([[x, y + .004]]))[0]) + .014])
        frame = join(tube([(0, 0, -.030), (0, 0, .012)], [.062, .062], 26, 4, dome=.05), loop(circle((0, 0, .014), (.058), count=26), .0070, 8))
        c.add(frame.turned(spin).moved(at), STRAP, 'head')
        c.add(wrap(ball((0, 0, .010), (.056, .056, .022)), (0, 0, .010), 22, 12, .1, axis=2).turned(spin).moved(at), GLASS, 'head', 'flat_glass')
        c.add(wrap(ball((-.018, .018, .026), (.015, .011, .006)), (-.018, .018, .026), 12, 8, .1, axis=2).turned(spin).moved(at), '#ffffff', 'head', 'flat_glass_noline')

    w.neck(c, SKINTONE, FUR_BODY)
    w.top(c, TEAL)
    w.trousers(c, TROUSER, low=.040, radii=(.062, .058, .054, .054), grow=0)
    w.shoes(c, GILL, '#fff0ea', shaft_radius=.050)
    coat = w.Body([(.180, .158, .126, 0), (.25, .148, .116, 0), (.33, .136, .108, 0), (.40, .127, .101, 0), (.465, .110, .090, 0), (.505, .079, .072, 0), (.522, .060, .060, 0)])
    c.add(coat.coat(.186, .508, lambda h: .004 + .040 * np.clip((h - .400) / .10, 0, 1), .014), COAT, rig.garment)
    front, back = w.front_of(coat, .007), w.back_of(coat, .007)
    # Lapels, pockets and pens.
    for side in (1, -1):
        w.badge(c, np.array([(.012, .392), (.040, .430), (.058, .492), (.088, .470), (.074, .420), (.046, .402)]) * [side, 1], COAT_SHADE, front, .008)
        w.badge(c, w.rectangle(side * .080, .262, .038, .034, .25), COAT_SHADE, front, .007)
        w.badge(c, w.rectangle(side * .080, .290, .040, .008, .4), COAT, front, .012)
    for x, paint in ((.070, TEAL), (.094, '#f0b040')):
        w.badge(c, w.rectangle(x, .312, .0070, .022, .4, 12), paint, front, .012)
    for y in (.300, .352):
        w.badge(c, faces.oval((.022, y), (.009, .009), 10), SEAM, front, .006)
    w.badge(c, w.rectangle(0, .318, .072, .012, .3, 24), COAT_SHADE, back, .006, side=-1)
    w.folds(c, SEAM, front, [[(s * .114, .445), (s * .098, .415), (s * .100, .365)] for s in (1, -1)])
    radii = (.042, .052, .060, .064, .062)
    w.sleeve(c, COAT, end=.275, radii=radii, cuff=COAT_SHADE, cuff_radius=.060, cuff_length=.022)
    w.worn_sleeve(c, SEAM, radii, .262)
    w.mitts(c, SKINTONE, material=FUR_BODY)
    animals.tail(c, TAIL, [.030, .046, .050, .040, .012], SKINTONE, count=14)
    fin = [(x, y + lift, z) for (x, y, z), lift in zip(TAIL, (.026, .042, .046, .040, .006))]
    animals.tail(c, fin, [.004, .022, .028, .024, .008], GILL, count=14, ring=10)
    c.lower_head(.045)
    return c
