"""Koopa gal, shown for id sora: a great blond swoop and a shell crest."""
import numpy as np

import faces
import gals
import rig
import wardrobe as w
from forms import ball, both, circle, loop, plate, rotation, strand, wrap
from hair import Scalp, add_hair
from model import CLOTH, SKIN, Character

SKINTONE, BLOND, GOLD, GREEN, GREEN_DEEP, WHITE = '#f28a42', '#fde314', '#b98d08', '#27a344', '#157a33', '#fbfaff'


# The drawing: head axis at column 103, chin at row 158.
D = gals.Drawing(103, 158, .0038)


def hair(c):
    s = Scalp(center=(0, .815, -.020), radii=(.246, .250, .240), whorl=(120, 72))
    cap = [s.cap(front=34, side=-20, back=-50)]
    # The long hair behind her: smooth and wide, split into points at the hips.
    long = [D.lock(line, width, depth, .050) for line, width, depth in (
        ([(150, 60), (170, 95), (166, 140), (166, 180), (184, 208)], 38, (-.06, -.10, -.12)), ([(140, 70), (156, 120), (158, 175), (172, 224)], 50, (-.10, -.14, -.14)),
        ([(56, 100), (48, 145), (40, 180), (26, 232)], 46, (-.08, -.12, -.12)), ([(110, 60), (108, 130), (118, 190), (128, 232)], 80, (-.18, -.20, -.18)),
        ([(90, 60), (86, 130), (78, 190), (72, 232)], 80, (-.18, -.20, -.18)))]
    bright = [D.lock([(52, 110), (48, 148), (28, 182), (2, 210)], 38, (-.03, -.07, -.09), .048)]
    # One huge smooth egg of hair hides her right eye.
    radii, lean = np.array([.278, .188, .240]), rotation((0, 0, 1), 32)
    x, y = D.flat((77, 90))

    def egg(form):
        return D.place(form.turned(lean).moved((x, y, .085)))
    locks = cap + [egg(wrap(ball((0, 0, 0), radii, 2.25), (0, 0, 0), 44, 26, .54, axis=0))]
    # The short side hooks in under her left eye.
    locks.append(D.lock([(143, 52), (157, 88), (160, 120), (149, 147), (120, 143)], 20, (.05, .150, .190, .215, .245), .045, root=.5))
    add_hair(c, locks, BLOND)
    gloss = faces.oval((-.020, .092), (.094, .046), 30)
    c.add(egg(plate(gloss, lambda q: radii[2] * np.maximum(1 - np.sum(np.abs(q / radii[:2]) ** 2.25, 1), 0) ** (1 / 2.25), .003, 3)), '#ffffff', 'head', 'cloth_noline')

    def fall(p):
        t = rig.ramp(-p[:, 1], -.74, -.52)
        return {'head': 1 - t, 'spring_hair_back': t}
    # The hair behind lies in shade, which sets the egg off.
    add_hair(c, long, GOLD, fall)
    add_hair(c, bright, BLOND, fall)


def build():
    c = Character('sora', [('spring_hair_back', 'head', (0, .720, -.200))])
    c.ink, c.look = gals.INK, gals.LOOK
    c.build = rig.Build(head=1.0, width=1.06, torso=.92, sleeve=1.14, arm=.94, hand=1.52, leg=.72, thigh=1.20, foot=1.06)
    canvas = faces.human_head(c, SKINTONE, blush='#e06a4a')
    faces.human_eyes(canvas, ('#0f6b2a', '#1f9a3f', '#5fd46a'), '#241612', center=(.090, .728), half=(.062, .066), iris_half=(.031, .040), look=-.010, lash_weight=1.3, lid_drop=.06, flick=.2, sides=(1,), white=('#ffffff', '#cbbcf0'))
    gals.smirk(canvas)
    hair(c)
    # The crest: a white shell rim with green scales inside.
    turn = rotation((0, 0, 1), -20) @ rotation((1, 0, 0), -8)
    at = np.array([.138, 1.000, -.090])
    c.add(wrap(ball((0, 0, 0), (.176, .186, .060), 2.1), (0, 0, 0), 34, 18, .3).turned(turn).moved(at), WHITE, 'head', CLOTH)
    c.add(wrap(ball((-.022, .004, .020), (.116, .146, .052), 2.0), (-.022, .004, .020), 30, 16, .3).turned(turn).moved(at), GREEN, 'head', CLOTH)
    for line in ([(-.070, -.070, .050), (-.030, .020, .070), (.040, .110, .040)], [(-.030, .020, .070), (.030, .030, .066)]):
        c.add(strand(line, [.006, .007, .004], [.004, .005, .003], (0, 0, -.2), 7).turned(turn).moved(at), GREEN_DEEP, 'head', CLOTH)

    w.neck(c, SKINTONE)
    # A narrow waist between the top and the shorts.
    trunk = w.Body([(.215, .106, .080, 0), (.27, .118, .092, 0), (.325, .096, .080, 0), (.365, .096, .082, 0), (.42, .106, .088, 0),
                    (.465, .094, .078, 0), (.500, .066, .062, 0), (.520, .046, .048, 0)])
    w.top(c, SKINTONE, .262, .512, .0, material=SKIN, body=trunk)
    w.top(c, WHITE, .372, .478, .009, body=trunk)
    for side in (1, -1):
        c.add(w.tube([(side * .058, .470, .080), (side * .064, .505, .040), (side * .060, .512, -.010), (side * .056, .470, -.076)], [.0125, .0125], 9, 10, squash=.6),
              WHITE, 'chest')
    w.sleeve(c, SKINTONE, radii=(.038, .040, .038, .036, .031), end=.312, material=SKIN)
    w.mitts(c, SKINTONE, 1.0)
    w.bare_legs(c, SKINTONE, high=.212, radii=(.046, .043, .038, .036))
    w.trousers(c, GREEN, low=.188, waist=.312, radii=(.060, .058, .055, .053), grow=.007)
    # A thin white piping closes each leg of the shorts.
    c.add(both(loop(circle((.069, .191, 0), .056, .056, 24, axis=1), .0075, 8, up=(0, 1, 0))), WHITE, w.rig.leg)
    front = w.front_of(w.TRUNK, .007)
    for x, y, r in ((-.066, .296, .012), (.030, .300, .014), (.078, .274, .010), (-.024, .272, .010)):
        w.badge(c, faces.oval((x, y), (r, r * .8), 14), GREEN_DEEP, front, .0035)
    # Slouched white socks over green trainers.
    c.add(both(w.tube([(.0745, .138, 0), (.0755, .050, 0)], [.050, .052], 18, 5)), WHITE, w.rig.leg)
    w.shoes(c, GREEN, WHITE, shaft=.004, shaft_radius=.058, width=.068, length=.092, height=.056, splay=26, apart=.014)
    c.lower_head(.012)
    return c
