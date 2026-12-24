"""Shy gal, shown for id noah: a red hood, a white mask and teal hair."""
import numpy as np

import faces
import gals
import rig
import wardrobe as w
from forms import ball, capsule, both, join, loop, strand, tube, wrap
from hair import add_hair
from model import CLOTH, Character
from paint import mix

MASK, RED, RED_DEEP, TEAL, TEAL_DEEP, BLACK, GOLD, PURPLE = '#fbf9ff', '#ea2229', '#b9141f', '#1fcda6', '#0f8f86', '#231f2a', '#fbd92c', '#6a3fc0'


def build():
    c = Character('noah', [('spring_hair_side', 'head', (-.215, .700, .060))])
    c.build = rig.Build(head=1.04, width=1.14, torso=.88, sleeve=1.15, arm=.92, hand=1.30, leg=.70, thigh=1.12, foot=1.10)
    canvas = faces.human_head(c, MASK, blush=None)
    # The mask: tall hollow eyes and a small round mouth.
    for side in (1, -1):
        eye = faces.oval((side * .092, .722), (.045, .066), 30) @ np.array([[.99, .12 * side], [-.12 * side, .99]])
        eye = eye - eye.mean(0) + [side * .092, .722]
        canvas.blob(eye, BLACK, .003, 3, blink=lambda q: np.c_[q[:, 0], .706 + (q[:, 1] - .706) * .12],
                    smile=lambda q: np.c_[q[:, 0], np.maximum(q[:, 1], .686 - .5 * (np.abs(q[:, 0]) - .092) ** 2 / .045)],
                    frown=lambda q: np.c_[q[:, 0], np.minimum(q[:, 1], .770 - .30 * (np.abs(q[:, 0]) - .060))])
    canvas.blob(faces.oval((0, .632), (.017, .021), 18), BLACK, .003, 2, mouthOpen=lambda q: np.c_[q[:, 0] * 1.25, .630 + (q[:, 1] - .630) * 1.5],
                smile=lambda q: np.c_[q[:, 0] * 1.35, .632 + (q[:, 1] - .632) * .8], frown=lambda q: np.c_[q[:, 0] * .8, q[:, 1] - .004])
    gals.hood(c, RED, RED_DEEP, '#3b2630', tail=(capsule((0, .76, -.200), (0, .640, -.330), .110, .034), .10))
    paint = lambda f: mix(TEAL, TEAL_DEEP, np.clip((f.s - .5) / .5, 0, 1) * .6)
    shape = ((-.088, .868, .086), (.206, .150, .186), 38)
    sweep = gals.swoop(*shape)
    strands = [gals.streak(*shape, across, width, depth=.034) for across, width in ((.56, .040), (-.04, .046), (-.58, .038))]
    strands += [gals.side_streak(*shape, across, .036, .030) for across in (.42, .02)]
    ends = [strand([(-.100, .860, .180), (-.165, .760, .205), (-.178, .670, .195), (-.150, .605, .185)], [.060, .076, .054, 0], [.036, .048, .036, 0],
                   (0, .78, 0), 14, soften=((0, .8, 0), .5)),
            strand([(-.020, .930, .200), (-.030, .830, .245), (-.070, .745, .236)], [.060, .058, 0], [.030, .030, 0], (0, .8, 0), 11, soften=((0, .8, 0), .5)),
            strand([(.188, .745, .140), (.170, .692, .176), (.122, .672, .210)], [.030, .030, 0], [.018, .018, 0], (0, .78, 0), 9)]
    add_hair(c, [sweep, *ends], paint)
    c.add(join(*strands), paint, 'head', 'hair_strands')
    flick = [strand([(-.190, .730, .080), (-.255, .690, .085), (-.315, .690 + d, .080), (-.350, .735 + d, .070)], [.040, .044, .030, 0], [.022, .024, .018, 0],
                    (-.2, .80, 0), 11) for d in (.010, -.040)]
    add_hair(c, flick, TEAL_DEEP, 'spring_hair_side')
    # Three startled drops above the hood.
    for x, y, lean in ((-.105, 1.150, -.35), (0, 1.170, .05), (.105, 1.145, .5)):
        c.add(tube([(x, y - .036, .03), (x + lean * .010, y - .012, .03), (x + lean * .030, y + .018, .03), (x + lean * .038, y + .030, .03)],
                   [.003, .014, .022, .016], 14, 9, dome=.9), MASK, 'head', CLOTH)

    w.neck(c, MASK)
    robe = w.Body([(.205, .156, .126, 0), (.26, .146, .118, 0), (.33, .126, .102, 0), (.40, .126, .102, 0), (.465, .112, .092, 0), (.510, .082, .074, 0)])
    w.top(c, RED, .214, .508, 0, body=robe)
    w.ring(c, robe, .218, RED_DEEP, .009, .004)
    w.ring(c, robe, .335, BLACK, .019, .006)
    front = w.front_of(robe, .006)
    w.badge(c, w.rectangle(0, .335, .036, .025, .15, 24), GOLD, front, .012)
    w.badge(c, w.rectangle(0, .335, .019, .010, .15, 16), BLACK, front, .015)
    # A thick scarf, wound twice and higher at her left.
    a = np.linspace(0, 2 * np.pi, 36, endpoint=False)
    for y, rx, rz, r, tip, paint_ in ((.492, .108, .096, .036, -.012, RED_DEEP), (.556, .124, .122, .052, .024, RED)):
        c.add(loop(np.c_[rx * np.sin(a), y + tip * np.sin(a + .5), rz * np.cos(a) + .014], r, 14, up=(0, 1, 0)), paint_, 'chest')
    w.sleeve(c, RED, radii=(.050, .060, .064, .064, .058), end=.296, cuff=MASK, cuff_radius=.060, cuff_length=.040)
    # Purple mittens and white cuffs: all in red, a stretched arm did not read as an arm with a hand.
    w.mitts(c, PURPLE, 1.05, CLOTH)
    w.trousers(c, MASK, low=.030, waist=.29, radii=(.056, .052, .046, .045), grow=.0)
    w.shoes(c, PURPLE, '#3b2178', shaft=.010, shaft_radius=.054, trim='#7d55d0', width=.062)
    c.lower_head(.006)
    return c
