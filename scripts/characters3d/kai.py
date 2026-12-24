"""Kai: tousled brown hair and a mustard crew jacket."""
import numpy as np

import faces
import wardrobe as w
from hair import Scalp, add_hair, curl
from model import Character
from paint import mix

SKINTONE, HAIR, TIP = '#ffd2b0', '#7b4a52', '#5c343f'
MUSTARD, DEEP, NAVY, CREAM = '#e9a63a', '#c9832a', '#333a5c', '#fff0dc'


def hair(c):
    s = Scalp(center=(0, .815, -.010), radii=(.246, .246, .238), whorl=(200, 74))
    locks = [s.cap(front=32)]
    for a, e, k in ((112, -30, 1), (138, -38, 1), (164, -42, 1), (190, -42, -1), (216, -38, -1), (244, -30, -1)):
        locks.append(s.lock(a, e, .062, lift=.002, flick=.016, swirl=.06 * k))
    for a, e, k in ((100, 0, 1), (128, -8, -1), (156, -14, 1), (184, -10, 1), (212, -14, -1), (238, -6, 1), (262, 0, -1)):
        locks.append(s.lock(a, e, .068, .032, lift=.012, puff=.034, flick=.105, swirl=.14 * k))
    for side in (1, -1):
        locks += [s.lock(side * 84, -22, .048, lift=.006, flick=.020), s.lock(side * 72, 2, .054, .032, lift=.014, puff=.030, flick=.110, swirl=side * .10),
                  s.lock(side * 62, -20, .046, .028, lift=.008, puff=.016, flick=.050, swirl=side * -.08)]
    # The fringe sweeps to one side.
    for a, e, width, k in ((-48, -14, .056, -.10), (-32, 0, .056, -.18), (-14, -11, .062, -.20), (6, 1, .056, -.12), (22, -5, .054, .10), (42, -11, .060, .16)):
        locks.append(s.lock(a, e, width, .030, lift=.014, puff=.032, flick=.022, swirl=k))
    # Upright tufts at the crown.
    for x, tip in ((.02, (-.135, 1.180, .010)), (.05, (.150, 1.135, -.040)), (-.03, (-.160, 1.075, -.060))):
        base = np.array([x, 1.045, -.040])
        tip = np.array(tip)
        middle = (base + tip) / 2 + [0, .034, 0]
        locks.append(curl([base, (base + middle) / 2 + [0, .012, 0], middle, tip], [.044, .050, .036, 0], [.022, .026, .018, 0], (0, .9, 0), 11))
    add_hair(c, locks, lambda f: mix(HAIR, TIP, np.clip((f.s - .5) / .5, 0, 1) * .7))


def build():
    c = Character('kai')
    canvas = faces.human_head(c, SKINTONE, ears=True)
    faces.human_eyes(canvas, ('#1f2c4d', '#3f6796', '#8fc1e6'), '#2c1a26', half=(.041, .050), lash_weight=.72, flick=.2)
    faces.brows(canvas, '#5c343f', thickness=.014, center=(.094, .796))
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
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .084, .340, .029, .028, .3), DEEP, front, .007)
        w.badge(c, w.rectangle(side * .084, .366, .031, .008, .5), MUSTARD, front, .011)
    w.badge(c, w.rectangle(.084, .424, .027, .014, .3), CREAM, front, .006)
    for x in (.072, .084, .096):
        w.badge(c, w.rectangle(x, .424, .0032, .008, .3, 10), DEEP, front, .008)
    w.badge(c, w.rectangle(-.090, .424, .012, .019, .3), NAVY, front, .006)
    c.lower_head(.018)
    return c
