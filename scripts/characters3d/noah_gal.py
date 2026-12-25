"""Shy gal, shown for id noah: a red hood, a white mask and teal hair."""
import numpy as np

import faces
import gals
import rig
import wardrobe as w
from forms import capsule, loop, tube
from hair import add_hair
from model import CLOTH, Character

MASK, RED, RED_DEEP, TEAL, TEAL_DEEP, BLACK, GOLD, PURPLE = '#fbf9ff', '#f5101a', '#ac0608', '#06cd98', '#088a80', '#1c1819', '#fbd92c', '#6a3fc0'


# The drawing: head axis at column 97, chin at row 167.
D = gals.Drawing(97, 167, .0042)


def build():
    c = Character('noah', [('spring_hair_side', 'head', (-.215, .700, .060))])
    c.ink, c.look = gals.INK, gals.LOOK
    c.build = rig.Build(head=1.0, width=1.07, torso=.90, sleeve=1.20, arm=.94, hand=1.46, leg=.72, thigh=1.22, foot=1.10)
    canvas = faces.human_head(c, MASK, blush=None)
    # The mask: tall hollow eyes and a small round mouth.
    for side in (1, -1):
        eye = faces.oval((side * .098, .790), (.056, .088), 30) @ np.array([[.99, .12 * side], [-.12 * side, .99]])
        eye = eye - eye.mean(0) + [side * .098, .790]
        canvas.blob(eye, BLACK, .003, 3, blink=lambda q: np.c_[q[:, 0], .770 + (q[:, 1] - .770) * .12],
                    smile=lambda q: np.c_[q[:, 0], np.maximum(q[:, 1], .744 - .5 * (np.abs(q[:, 0]) - .098) ** 2 / .045)],
                    frown=lambda q: np.c_[q[:, 0], np.minimum(q[:, 1], .850 - .30 * (np.abs(q[:, 0]) - .060))])
    canvas.blob(faces.oval((.004, .652), (.028, .031), 22), BLACK, .003, 2, mouthOpen=lambda q: np.c_[q[:, 0] * 1.25, .630 + (q[:, 1] - .630) * 1.5],
                smile=lambda q: np.c_[q[:, 0] * 1.35, .632 + (q[:, 1] - .632) * .8], frown=lambda q: np.c_[q[:, 0] * .8, q[:, 1] - .004])
    gals.hood(c, RED, RED_DEEP, '#3b2630', radii=(.272, .262, .290), drawn=(47, 62, 56, 2.0), flare=(((.225, .720, -.050), (.085, .140, .120)),), tail=(capsule((0, .76, -.200), (0, .640, -.330), .110, .034), .10))
    # One smooth sweep of teal hair with a straight edge across the mask, and a jagged lock on the other side.
    dome = D.mound((66, 116), (72, 62), .100, .215, 2.3)
    sweep = [(114, 70), (103, 66), (90, 64.5), (74, 67), (57, 73), (41, 84), (28, 97), (21.5, 111), (20.5, 125), (25, 139), (36, 151), (50, 159), (66, 165), (63, 154), (63.5, 145), (67, 137),
             (77, 130), (86, 121), (97, 108), (105, 95), (110, 83)]
    add_hair(c, [D.slab(sweep, dome, skirt=.12)], TEAL)
    # The nick in the fringe, next to the eye that peeks out below it.
    c.add(D.slab([(73, 113), (69.5, 124), (67.5, 136), (64.5, 143), (65, 132), (68, 121)], dome, skirt=.004, bevel=.002, lift=.004, rings=2, step=99), BLACK, 'head', 'cloth_noline')
    gloss = faces.spline([(28, 108), (36, 95), (51, 91), (48, 103), (36, 113), (28, 108)], 24)[:-1]
    c.add(D.slab(gloss, dome, skirt=.004, bevel=.002, lift=.004, rings=2, step=99), '#ffffff', 'head', 'cloth_noline')
    jag = [(140, 130), (127, 137), (109, 136), (116, 145), (128, 149), (111, 152), (118, 160), (131, 164), (141, 156)]
    add_hair(c, [D.slab(jag, lambda q: np.full(len(q), .205), skirt=.09, rings=2)], TEAL)
    flick = [D.lock(line, width, (.10, .06, .03), .024) for line, width in (([(40, 136), (24, 140), (12, 136), (1, 127)], 22), ([(44, 146), (34, 156), (24, 158), (8, 150)], 20), ([(56, 156), (46, 168), (34, 172), (18, 166)], 18))]
    add_hair(c, flick, TEAL_DEEP, 'spring_hair_side')
    # Three startled drops above the hood.
    for x, y, lean in ((-.075, 1.140, -.35), (.030, 1.160, .05), (.140, 1.130, .5)):
        c.add(tube([(x, y - .036, .03), (x + lean * .010, y - .012, .03), (x + lean * .030, y + .018, .03), (x + lean * .038, y + .030, .03)],
                   [.003, .014, .022, .016], 14, 9, dome=.9), MASK, 'head', CLOTH)

    w.neck(c, MASK)
    robe = w.Body([(.205, .156, .126, 0), (.26, .146, .118, 0), (.33, .126, .102, 0), (.40, .126, .102, 0), (.465, .112, .092, 0), (.510, .082, .074, 0)])
    w.top(c, RED, .214, .508, 0, body=robe)
    w.ring(c, robe, .218, RED_DEEP, .009, .004)
    w.ring(c, robe, .335, BLACK, .019, .006)
    front = w.front_of(robe, .006)
    w.badge(c, w.rectangle(0, .335, .040, .027, .15, 24), GOLD, front, .012)
    # A thick scarf, wound twice and higher at her left.
    a = np.linspace(0, 2 * np.pi, 36, endpoint=False)
    for y, rx, rz, r, tip, paint_ in ((.480, .108, .096, .036, -.012, RED_DEEP), (.540, .124, .122, .052, .024, RED)):
        c.add(loop(np.c_[rx * np.sin(a), y + tip * np.sin(a + .5), rz * np.cos(a) + .014], r, 14, up=(0, 1, 0)), paint_, 'chest')
    w.sleeve(c, RED, radii=(.042, .050, .058, .068, .066), end=.296)
    w.mitts(c, RED, 1.05, CLOTH)
    w.trousers(c, MASK, low=.030, waist=.29, radii=(.050, .046, .041, .040), grow=.0)
    w.shoes(c, PURPLE, '#3b2178', shaft=.010, shaft_radius=.054, trim='#7d55d0', width=.068, length=.092, height=.052, splay=26, apart=.014, reach=0)
    c.lower_head(.006)
    return c
