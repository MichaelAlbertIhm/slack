"""Kai: tousled brown hair and a mustard crew jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from hair import Scalp, add_hair, curl
from model import Character
from paint import mix

SKINTONE, HAIR, TIP = '#ffd2b0', '#83495a', '#5c3040'
MUSTARD, DEEP, NAVY, CREAM = '#e9a63a', '#c9832a', '#333a5c', '#fff0dc'


def hair(c):
    s = Scalp(center=(0, .815, -.010), radii=(.246, .246, .238), whorl=(200, 74))
    locks = [s.cap(front=32)]
    for a, e, k in ((112, -20, 1), (138, -30, 1), (164, -36, 1), (190, -36, -1), (216, -30, -1), (244, -20, -1)):
        locks.append(s.lock(a, e, .062, lift=.002, flick=.016, swirl=.06 * k))
    for a, e, k in ((100, 0, 1), (128, -8, -1), (156, -14, 1), (184, -10, 1), (212, -14, -1), (238, -6, 1), (262, 0, -1)):
        locks.append(s.lock(a, e, .068, .032, lift=.012, puff=.040, flick=.115, swirl=.14 * k))
    for side in (1, -1):
        locks += [s.lock(side * 84, -12, .050, lift=.006, flick=.020), s.lock(side * 72, 2, .054, .032, lift=.014, puff=.030, flick=.110, swirl=side * .10),
                  s.lock(side * 64, -12, .058, .032, lift=.012, puff=.026, flick=.060, swirl=side * -.10),
                  s.lock(side * 90, -14, .058, .032, lift=.014, puff=.030, flick=.095, swirl=side * .12)]
        # A lock in front of the ear frames the face.
        locks.append(s.lock(side * 70, -31, .046, .028, lift=.010, puff=.016, flick=.034, swirl=side * .06))
    # The fringe sweeps to one side.
    for a, e, width, k in ((-56, -17, .060, -.08), (-40, -4, .060, -.20), (-24, -13, .062, -.24), (-7, 1, .060, -.20), (10, -10, .062, -.22), (22, 5, .046, .10), (33, -5, .058, .14), (50, -13, .062, .18)):
        locks.append(s.lock(a, e, width, .030, lift=.014, puff=.032, flick=.022, swirl=k))
    # Thin strands break up the smooth crown.
    for a, e, k in ((-40, 34, -.20), (-6, 38, -.24), (26, 36, .20)):
        locks.append(s.lock(a, e, .036, .026, lift=.030, puff=.040, flick=.070, swirl=k, count=10))
    # Loose tufts that stand off the head and curl at the tips.
    for a, e, width, k in ((-74, 26, .046, -.16), (-98, 14, .050, .16), (74, 30, .046, .16), (100, 16, .050, -.16), (-126, 22, .050, -.14),
                           (128, 24, .050, .14), (160, 12, .050, -.12), (-158, 8, .050, .12)):
        locks.append(s.lock(a, e, width, .030, lift=.026, puff=.046, flick=.120, swirl=k, count=11))
    # Upright tufts at the crown.
    for x, tip in ((.05, (.150, 1.135, -.040)), (-.03, (-.160, 1.075, -.060))):
        base = np.array([x, 1.045, -.040])
        tip = np.array(tip)
        middle = (base + tip) / 2 + [0, .034, 0]
        locks.append(curl([base, (base + middle) / 2 + [0, .012, 0], middle, tip], [.044, .050, .036, 0], [.022, .026, .018, 0], (0, .9, 0), 11))
    # The long one bends over to one side and hooks at the end.
    locks.append(curl([(.030, 1.040, -.030), (.045, 1.110, -.022), (.010, 1.172, -.010), (-.070, 1.186, .004), (-.140, 1.150, .014), (-.158, 1.112, .018)],
                      [.040, .050, .054, .046, .028, 0], [.022, .026, .026, .022, .014, 0], (0, 1.02, 0), 13))
    add_hair(c, locks, lambda f: mix(HAIR, TIP, np.clip((f.s - .5) / .5, 0, 1) * .7))


def build():
    c = Character('kai')
    c.build = rig.Build(head=1.05, width=1.10, depth=1.02, torso=.92, sleeve=1.12, hand=1.08, leg=.88, thigh=1.02, foot=.98)
    canvas = faces.human_head(c, SKINTONE, ears=True)
    faces.human_eyes(canvas, ('#1f2c4d', '#3f6796', '#8fc1e6'), '#2c1a26', half=(.041, .050), lash_weight=.72, flick=.2)
    faces.brows(canvas, '#5c343f', thickness=.017, center=(.094, .790))
    faces.human_mouth(canvas, width=.019)
    hair(c)
    w.neck(c, SKINTONE)
    w.top(c, CREAM)
    w.trousers(c, NAVY, low=.072, radii=(.063, .060, .061, .062))
    w.shoes(c, '#4a4550', '#8f8790', length=.090, welt=False)
    w.hands(c, SKINTONE)
    jacket = w.Body([(.250, .140, .112, 0), (.31, .142, .113, 0), (.40, .132, .104, 0), (.465, .114, .092, 0), (.505, .080, .072, 0), (.522, .060, .060, 0)])
    c.add(jacket.coat(.272, .508, .034, .014), MUSTARD, w.rig.garment)
    c.add(jacket.coat(.252, .280, .036, .018, count=4, grow=.002), NAVY, w.rig.garment)
    w.sleeve(c, w.bands(NAVY, (.24, MUSTARD)), radii=(.050, .058, .059, .057, .052), borders=(.24,), cuff=NAVY, cuff_radius=.054)
    w.collar(c, NAVY, spread=.080)
    front = w.front_of(jacket, .007)
    back = w.back_of(jacket, .007)
    w.badge(c, w.rectangle(0, .418, .094, .0045, .2, 24), DEEP, back, .003, side=-1)
    w.badge(c, w.rectangle(0, .352, .040, .030, .3), CREAM, back, .005, side=-1)
    w.badge(c, w.star(0, .353, .021), NAVY, back, .009, side=-1)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .084, .340, .029, .028, .3), DEEP, front, .007)
        w.badge(c, w.rectangle(side * .084, .366, .031, .008, .5), MUSTARD, front, .011)
    w.badge(c, w.rectangle(.084, .424, .027, .014, .3), CREAM, front, .006)
    for x in (.072, .084, .096):
        w.badge(c, w.rectangle(x, .424, .0032, .008, .3, 10), DEEP, front, .008)
    w.badge(c, w.rectangle(-.090, .424, .012, .019, .3), NAVY, front, .006)
    c.lower_head(.018)
    return c
