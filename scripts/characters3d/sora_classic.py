"""Sora: burgundy twin tails, amber eyes and a coral crew jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import both, join, strand, tube
from hair import Scalp, add_hair, curl
from model import Character
from paint import bands, mix

SKINTONE, HAIR_COLOR, HAIR_TIP = '#ffd9c0', '#7f3b59', '#612a48'
CORAL, CORAL_DEEP, CREAM, NAVY = '#f0705d', '#cf4f4a', '#fff0dc', '#3d4470'
TIE = np.array([.236, .640, -.075])


def hair(c):
    scalp = Scalp()

    def paint(form):
        return mix(HAIR_COLOR, HAIR_TIP, np.clip((form.s - .55) / .45, 0, 1) * .8)
    locks = [scalp.cap(front=34)]
    # Back: a long lower layer, then a shorter one on top.
    locks += [scalp.lock(a, -50, .062, lift=.000, swirl=.05 * np.sign(180 - a)) for a in (112, 139, 166, 194, 221, 248)]
    locks += [scalp.lock(a, -22, .070, lift=.010, puff=.014) for a in (98, 126, 154, 180, 206, 234, 262)]
    # Sides, framing the cheeks.
    for s in (1, -1):
        locks += [scalp.lock(s * 66, -47, .054, lift=.004, swirl=-s * .05), scalp.lock(s * 52, -30, .046, lift=.010),
                  scalp.lock(s * 84, -34, .060, lift=.012)]
    # Fringe: broad locks that part around a central point.
    for azimuth, tip, width, swirl in ((38, -7, .056, .05), (-38, -7, .056, -.05), (20, 1, .056, .04), (-21, 1, .056, -.04),
                                       (-1, -7, .054, .02)):
        locks.append(scalp.lock(azimuth, tip, width, lift=.014, puff=.018, swirl=swirl))
    # Loose wings that arch away from the head.
    for shift, size in ((0, 1.0), (.070, .8)):
        locks.append(both(curl([(.130, .990 - shift, -.03), (.235, .960 - shift, -.030), (.305, .880 - shift, -.025),
                                (.330, .790 - shift, -.020), (.372, .720 - shift, -.010)],
                               np.array([.040, .070, .074, .050, 0]) * size, np.array([.020, .036, .040, .026, 0]) * size,
                               (0, .80, 0))))
    # Hair gathered down into the ties.
    locks.append(both(tube([(.190, .770, -.085), (.232, .700, -.090), TIE], [.062, .050, .026], 14, 7)))
    add_hair(c, locks, paint)

    tails = []
    for angle in range(0, 360, 60):
        a = np.radians(angle + 15)
        out = np.array([np.cos(a), 0, np.sin(a)])
        tails.append(strand([TIE, TIE + out * .046 + [.016, -.040, 0], TIE + out * .056 + [.026, -.115, 0],
                             TIE + out * .022 + [.034, -.205 - .022 * np.cos(a * 2), 0]],
                            [.016, .046, .048, 0], [.010, .026, .026, 0], TIE + np.array([.02, -.09, 0]), 13,
                            soften=(TIE + np.array([.02, -.09, 0]), .35)))
    add_hair(c, [both(join(*tails))], paint, lambda p: {'spring_hair_left': (p[:, 0] > 0) * 1.0,
                                                       'spring_hair_right': (p[:, 0] <= 0) * 1.0})
    c.add(both(tube([TIE + [-.006, .016, 0], TIE + [.004, -.014, 0]], [.034, .034], 16, 4)), CORAL, 'head')

    def sway(p):
        t = rig.ramp(-p[:, 0], -.03, .06) * rig.ramp(p[:, 1], 1.08, 1.12)
        base = rig.ramp(p[:, 1], 1.050, 1.085)
        return {'head': 1 - base, 'spring_hair_top': base * (1 - t), 'spring_hair_top_tip': base * t}
    cowlick = strand([(.030, 1.040, -.03), (.052, 1.110, -.016), (.022, 1.168, 0), (-.050, 1.180, .008),
                      (-.108, 1.146, .012), (-.128, 1.092, .012)], [.018, .024, .031, .031, .022, 0],
                     [.012, .015, .018, .018, .013, 0], (-.03, 1.09, 0), 20)
    add_hair(c, [cowlick], paint, sway)


def clothes(c):
    w.neck(c, SKINTONE)
    w.top(c, CREAM)
    w.trousers(c, NAVY, low=.085, radii=(.066, .062, .054, .050))
    w.shoes(c, '#6a4058', '#3c2433', shaft=.055, shaft_radius=.058, trim='#7d4f68')
    w.hands(c, SKINTONE)
    jacket = w.Body([(.250, .142, .114, 0), (.31, .140, .112, 0), (.40, .128, .102, 0), (.465, .110, .090, 0),
                     (.505, .078, .072, 0), (.522, .060, .060, 0)])
    c.add(jacket.coat(.268, .508, .040, .014), CORAL, rig.garment)
    c.add(jacket.coat(.250, .278, .042, .018, count=4, grow=.005), CORAL_DEEP, rig.garment)
    w.sleeve(c, bands(CORAL, (.47, CREAM), (.60, CORAL)), radii=(.048, .056, .057, .055, .052), borders=(.47, .60),
             cuff=CORAL_DEEP, cuff_radius=.055)
    w.collar(c, CREAM)
    front = w.front_of(jacket, .007)
    w.badge(c, w.star(.082, .412, .026), '#ffc93c', front, .010)
    w.badge(c, w.rectangle(-.082, .412, .025, .011), CREAM, front, .006)
    for s in (1, -1):
        w.badge(c, w.rectangle(s * .088, .318, .024, .006), CORAL_DEEP, front, .005)


def build():
    c = Character('sora', [('spring_hair_left', 'head', tuple(TIE)), ('spring_hair_right', 'head', tuple(TIE * [-1, 1, 1])),
                           ('spring_hair_top', 'head', (.030, 1.050, -.03)),
                           ('spring_hair_top_tip', 'spring_hair_top', (-.020, 1.180, .004))])
    canvas = faces.human_head(c, SKINTONE)
    faces.human_eyes(canvas, ('#4a1420', '#b04a1e', '#ffbe45'), '#3b1424')
    faces.brows(canvas, '#6e2c4c')
    faces.human_mouth(canvas)
    hair(c)
    clothes(c)
    c.lower_head(.015)
    return c
