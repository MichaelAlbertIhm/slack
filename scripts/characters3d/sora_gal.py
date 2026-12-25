"""Koopa gal, shown for id sora: a great blond swoop and a shell crest."""
import numpy as np

import faces
import gals
import rig
import wardrobe as w
from forms import ball, both, circle, join, loop, rotation, strand, wrap
from hair import Scalp, add_hair
from model import CLOTH, SKIN, Character
from paint import mix

SKINTONE, BLOND, GOLD, GREEN, GREEN_DEEP, WHITE = '#e8955a', '#ffdf1f', '#dba90f', '#27a344', '#157a33', '#fbfaff'


def hair(c):
    s = Scalp(center=(0, .815, -.012), radii=(.252, .250, .246), whorl=(120, 72))
    paint = lambda f: mix(BLOND, GOLD, np.clip((f.s - .45) / .55, 0, 1) * .75)
    locks = [s.cap(front=34)]
    # The long fall behind, in two layers down to the hips.
    long = []
    for i, x in enumerate((-.215, -.135, -.050, .045, .130, .210)):
        bend = .030 * (1 if i % 2 else -1)
        long.append(strand([(x * .75, .930, -.165), (x * 1.02, .760, -.225), (x * 1.12 + bend * .3, .560, -.205),
                            (x * 1.38 + bend, .400, -.180), (x * 1.90 + bend * 1.6, .300 + .020 * (i % 3), -.150)],
                           [.050, .078, .078, .056, 0], [.026, .040, .040, .028, 0], (0, .60, .10), 16, soften=((0, .60, 0), .3)))
    for a in (112, 146, 180, 214, 248):
        locks.append(s.lock(a, -36, .074, .032, lift=.012, puff=.016))
    # The side behind the short lock is covered down to the jaw.
    for a, e in ((66, -30), (90, -48)):
        locks.append(s.lock(a, e, .066, .030, lift=.006, puff=.010))
    # One huge rounded sweep hides her right eye and hooks in at the jaw.
    shape = (-.092, .866, .090), (.286, .192, .216), 33
    locks.append(gals.swoop(*shape))
    # Raised locks run along the sweep and shade it; deep enough to be drawn as strands.
    c.add(join(*[gals.streak(*shape, across, width, depth=.040) for across, width in ((.24, .066),)],
               *[gals.side_streak(*shape, across, width) for across, width in ((.30, .050), (-.22, .056))]),
          paint, 'head', 'hair_strands')
    locks.append(strand([(-.095, .860, .180), (-.146, .770, .224), (-.176, .690, .216), (-.185, .620, .190), (-.130, .596, .190)],
                        [.080, .134, .124, .070, 0], [.050, .066, .058, .036, 0], (-.02, .76, .02), 16, soften=((0, .8, 0), .5)))
    # Two points break its lower edge.
    for path in ([(-.040, .900, .250), (-.030, .840, .268), (-.045, .760, .284), (-.075, .672, .268)], [(-.110, .840, .270), (-.100, .780, .284), (-.120, .690, .285), (-.110, .575, .236)]):
        locks.append(strand(path, [.006, .046, .058, 0], [.004, .024, .032, 0], (0, .80, 0), 12, soften=((0, .8, 0), .5)))
    # The short side hangs in one lock with a turned-up tip.
    locks.append(strand([(.120, .985, .110), (.205, .880, .140), (.232, .760, .130), (.215, .655, .140), (.150, .625, .168)],
                        [.030, .056, .058, .038, 0], [.026, .036, .036, .026, 0], (0, .78, 0), 16, soften=((0, .8, 0), .4)))
    add_hair(c, locks, paint)

    def fall(p):
        import rig
        t = rig.ramp(-p[:, 1], -.74, -.52)
        return {'head': 1 - t, 'spring_hair_back': t}
    # The hair behind the shoulders lies in shade, which sets the sweep off.
    add_hair(c, long, lambda f: mix('#ecc01a', '#cf9c12', np.clip((f.s - .2) / .7, 0, 1)), fall)


def build():
    c = Character('sora', [('spring_hair_back', 'head', (0, .720, -.200))])
    c.build = rig.Build(head=1.06, width=1.16, torso=.90, sleeve=1.29, arm=.92, hand=1.43, leg=.70, thigh=1.12, foot=1.08)
    canvas = faces.human_head(c, SKINTONE, blush='#e06a4a')
    faces.human_eyes(canvas, ('#0f6b2a', '#1f9a3f', '#5fd46a'), '#241612', half=(.047, .055), lash_weight=1.25, lid_drop=.10)
    gals.smirk(canvas)
    hair(c)
    # The crest: a white shell rim with green scales inside.
    turn = rotation((0, 0, 1), -24) @ rotation((1, 0, 0), -10)
    at = np.array([.130, 1.080, -.070])
    c.add(wrap(ball((0, 0, 0), (.158, .190, .050), 2.2), (0, 0, 0), 32, 18, .3).turned(turn).moved(at), WHITE, 'head', CLOTH)
    c.add(wrap(ball((0, -.012, .012), (.110, .138, .050), 2.1), (0, -.012, .012), 30, 16, .3).turned(turn).moved(at), GREEN, 'head', CLOTH)
    ridge = strand([(0, .100, .046), (.004, .040, .060), (0, -.060, .056)], [.004, .006, .004], [.003, .005, .003], (0, 0, -.2), 7)
    c.add(ridge.turned(turn).moved(at), GREEN_DEEP, 'head', CLOTH)

    w.neck(c, SKINTONE)
    w.top(c, SKINTONE, .262, .512, .0, material=SKIN)
    w.top(c, WHITE, .352, .478, .009)
    for side in (1, -1):
        c.add(w.tube([(side * .058, .470, .080), (side * .064, .505, .040), (side * .060, .512, -.010), (side * .056, .470, -.076)], [.0125, .0125], 9, 10, squash=.6),
              WHITE, 'chest')
    w.sleeve(c, SKINTONE, radii=(.038, .040, .038, .036, .031), end=.312, material=SKIN)
    w.hands(c, SKINTONE)
    w.bare_legs(c, SKINTONE, high=.212)
    w.trousers(c, GREEN, low=.188, waist=.322, radii=(.066, .065, .062, .059), grow=.007)
    # A thin white piping closes each leg of the shorts.
    c.add(both(loop(circle((.069, .191, 0), .061, .061, 24, axis=1), .0075, 8, up=(0, 1, 0))), WHITE, w.rig.leg)
    front = w.front_of(w.TRUNK, .007)
    for x, y, r in ((-.066, .296, .012), (.030, .300, .014), (.078, .274, .010), (-.024, .272, .010)):
        w.badge(c, faces.oval((x, y), (r, r * .8), 14), GREEN_DEEP, front, .0035)
    # Slouched white socks over green trainers.
    c.add(both(w.tube([(.0745, .118, 0), (.0755, .050, 0)], [.050, .054], 18, 5)), WHITE, w.rig.leg)
    w.shoes(c, GREEN, WHITE, shaft=.004, shaft_radius=.054, toe_cap=None)
    c.lower_head(.012)
    return c
