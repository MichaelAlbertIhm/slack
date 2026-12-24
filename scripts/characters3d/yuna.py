"""Yuna: long silver bob, a navy star clip and a lavender jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import plate, strand
from hair import Scalp, add_hair
from model import Character, SKIN
from paint import mix

SKINTONE, HAIR, TIP = '#ffd4b4', '#f2e9ea', '#bfaebf'
LAVENDER, LAVENDER_DEEP, CREAM, CHAR, TIGHTS, NAVY = '#b79ad0', '#9878b6', '#fff0dc', '#4c4350', '#7a5648', '#2f3358'


def hair(c):
    s = Scalp(center=(0, .815, -.012), radii=(.248, .250, .244), whorl=(150, 74))
    locks = [s.cap(front=34, side=-45, grow=.010)]
    # The long under-layer hangs to the shoulders and turns outwards at the tips.
    for i, a in enumerate((82, 112, 146, 180, 214, 248, 278)):
        turn, low = np.radians(a), .400 + .040 * (i % 2)
        ring = lambda r, y, more=0.0: (r * np.sin(turn + more), y, r * .97 * np.cos(turn + more) - .012)
        locks.append(strand([ring(.195, .900), ring(.276, .745, .035 * (-1) ** i), ring(.268, .620, -.045 * (-1) ** i), ring(.304, .520, .030 * (-1) ** i), ring(.330, low + .045, .010 * (-1) ** i), ring(.338, low - .010, -.010 * (-1) ** i)], [.030, .100, .114, .092, .056, 0],
                            [.010, .040, .042, .034, .022, 0], (0, .74, -.01), 12, soften=((0, .78, 0), .35)))
    for a, k in ((89, .02), (112, .03), (134, .05), (157, .05), (180, .0), (203, -.05), (226, -.05), (248, -.03), (271, -.02)):
        raised = round((a - 89) / 22.7) % 2
        locks.append(s.lock(a, -36 - 7 * raised, .058, .034 + .012 * raised, lift=.008 + .016 * raised, puff=.020, flick=.090, swirl=k, count=11))
    for a, e in ((-84, -46), (-54, -30)):
        locks.append(s.lock(a, e, .074, .028, lift=.004, puff=.008, flick=.010, count=11))
    # Loose waves in front of the shoulders, with tips that kick out.
    for side, low in ((1, .455), (-1, .430)):
        locks.append(strand([(side * .205, .880, .035), (side * .262, .760, .040), (side * .254, .640, .046), (side * .272, .535, .050), (side * .296, low + .040, .053), (side * .306, low - .015, .056)],
                            [.050, .072, .072, .058, .036, 0], [.026, .038, .036, .028, .018, 0], (0, .74, .02), 12, soften=((0, .78, 0), .35)))
        # Slimmer strands on top part the wave into three.
        for z, out, tip in ((.082, .024, .030), (.008, .032, -.030)):
            locks.append(strand([(side * .225, .840, z), (side * (.276 + out), .735, z + .008), (side * (.272 + out), .630, z), (side * (.286 + out), .550, z + .4 * tip), (side * (.300 + out), low + .055 - .4 * z, z + .8 * tip), (side * (.306 + out), low + .005 - .4 * z, z + tip)],
                                [.012, .036, .040, .033, .021, 0], [.012, .026, .028, .022, .015, 0], (0, .74, .02), 12, soften=((0, .78, 0), .25)))
    # A deep side parting: one long sweep to her right, a short tuck to her left.
    part = (28, 58)
    for a, e, width, kick in ((-12, 6, .052, .010), (-29, -12, .058, .040), (-45, -18, .056, .050), (-72, -40, .054, .065), (-98, -54, .062, .080)):
        locks.append(s.lock(a, e, width, .034, lift=.014 + .10 * kick, puff=.024, flick=kick, start=part, swirl=-.08, begin=-.10))
    for a, e, width in ((46, -2, .050), (62, -34, .058), (80, -58, .062)):
        locks.append(s.lock(a, e, width, .030, lift=.014, puff=.018, flick=.018, start=part, swirl=.05, begin=-.12))
    add_hair(c, locks, lambda f: mix(HAIR, TIP, np.clip(np.maximum((f.s - .50) / .50, (.18 - f.a) / .40), 0, 1) * .80))


def build():
    c = Character('yuna')
    c.build = rig.Build(head=1.06, width=.98, torso=.88, sleeve=1.0, arm=.92, hand=1.05, leg=.78, foot=.96)
    canvas = faces.human_head(c, SKINTONE, ears=True)
    faces.human_eyes(canvas, ('#3a2350', '#6d4c96', '#c3a0e6'), '#3a2834')
    faces.brows(canvas, '#a78fa4')
    faces.human_mouth(canvas, width=.023, always_open=.65)
    hair(c)
    # The clip sits on the hair above her left eye.
    turn = w.rotation((0, 1, 0), 34) @ w.rotation((1, 0, 0), -14)
    for size, height, paint in ((.052, 0, NAVY), (.027, .009, CREAM)):
        clip = plate(w.star(0, 0, size, inner=.58), lambda q: np.zeros(len(q)), .014, 2, lift=height)
        c.add(clip.turned(turn).moved(np.array([.163, .900, .222])), paint, 'head')
    w.neck(c, SKINTONE)
    w.top(c, CREAM)
    w.trousers(c, CHAR, low=.165, waist=.345, radii=(.066, .065, .064, .064), grow=.008, cuff='#5d5262')
    w.bare_legs(c, TIGHTS, radii=(.054, .050, .043, .040))
    w.ring(c, w.TRUNK, .330, '#2f2a38', .010, .014)
    w.badge(c, w.rectangle(0, .330, .013, .010, .3), '#d9b25a', w.front_of(w.TRUNK, .014), .006)
    w.shoes(c, LAVENDER, '#fff0f4', shaft=.004, shaft_radius=.050, trim=LAVENDER_DEEP)
    w.hands(c, SKINTONE)
    jacket = w.Body([(.300, .134, .108, 0), (.40, .128, .102, 0), (.465, .111, .091, 0), (.505, .079, .072, 0), (.522, .060, .060, 0)])
    c.add(jacket.coat(.335, .508, .040, .014), LAVENDER, rig.garment)
    c.add(jacket.coat(.326, .346, .042, .018, count=4, grow=.003), LAVENDER_DEEP, rig.garment)
    w.sleeve(c, LAVENDER, end=.215, radii=(.050, .062, .066, .064, .060), cuff=LAVENDER_DEEP, cuff_radius=.062, cuff_length=.022)
    w.forearm(c, SKINTONE)
    w.collar(c, LAVENDER_DEEP, spread=.076, thick=.017)
    front = w.front_of(jacket, .007)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .084, .405, .024, .020, .3), LAVENDER_DEEP, front, .006)
    c.lower_head(.016)
    return c
