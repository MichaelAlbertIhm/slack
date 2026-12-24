"""Yuna: long silver bob, a navy star clip and a lavender jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import plate, strand
from hair import Scalp, add_hair
from model import Character, SKIN
from paint import mix

SKINTONE, HAIR, TIP = '#ffd4b4', '#efe4ea', '#cdb9c9'
LAVENDER, LAVENDER_DEEP, CREAM, CHAR, TIGHTS, NAVY = '#b79ad0', '#9878b6', '#fff0dc', '#4c4350', '#7a5648', '#2f3358'


def hair(c):
    s = Scalp(center=(0, .815, -.012), radii=(.248, .250, .244), whorl=(150, 74))
    locks = [s.cap(front=34)]
    # The long under-layer hangs to the shoulders and turns outwards at the tips.
    for i, a in enumerate((95, 129, 163, 197, 231, 265)):
        turn, low = np.radians(a), .490 + .022 * (i % 2)
        ring = lambda r, y, more=0.0: (r * np.sin(turn + more), y, r * .97 * np.cos(turn + more) - .012)
        locks.append(strand([ring(.225, .860), ring(.252, .740), ring(.250, .620, .03), ring(.268, .540, .07), ring(.322, low, .13)], [.064, .092, .090, .062, 0],
                            [.022, .032, .030, .022, 0], (0, .74, -.01), 10, soften=((0, .78, 0), .35)))
    for a in (115, 148, 180, 212, 245):
        locks.append(s.lock(a, -36, .080, .034, lift=.018, puff=.020, flick=.050, swirl=.05, count=11))
    for a, e in ((-84, -46), (-54, -30)):
        locks.append(s.lock(a, e, .074, .028, lift=.004, puff=.008, flick=.010, count=11))
    # A deep side parting: one long sweep to her right, a short tuck to her left.
    part = (28, 58)
    for a, e, width in ((-14, 4, .056), (-32, -9, .062), (-50, -28, .062), (-68, -50, .062), (-86, -60, .064)):
        locks.append(s.lock(a, e, width, .030, lift=.014, puff=.024, flick=.014, start=part, swirl=-.08, begin=-.10))
    for a, e, width in ((46, -2, .050), (62, -34, .058), (80, -58, .062)):
        locks.append(s.lock(a, e, width, .030, lift=.014, puff=.018, flick=.018, start=part, swirl=.05, begin=-.12))
    add_hair(c, locks, lambda f: mix(HAIR, TIP, np.clip((f.s - .5) / .5, 0, 1) * .8))


def build():
    c = Character('yuna')
    canvas = faces.human_head(c, SKINTONE, ears=True)
    faces.human_eyes(canvas, ('#3a2350', '#6d4c96', '#c3a0e6'), '#3a2834')
    faces.brows(canvas, '#a78fa4')
    faces.human_mouth(canvas, width=.022)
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
