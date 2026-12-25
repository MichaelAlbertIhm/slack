"""Sora: burgundy twin tails, amber eyes and a coral crew jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import both, join, loop, circle, strand, tube
from hair import Scalp
from model import HAIR as HAIR_MATERIAL, Character
from paint import bands
from trace import Mantle, Tones, Trace, add_locks, add_mantle

SKINTONE, HAIR, SHADE, LIGHT, INK = '#fbd8c4', '#7d3f5a', '#54283f', '#a35672', '#30161f'
CORAL, CORAL_DEEP, CREAM, NAVY, GOLD, BOOT = '#dc6a63', '#a8434a', '#fbe8d4', '#3b3852', '#eaad3a', '#4d3648'
TIE = np.array([.176, .592, -.090])


def hair(c):
    s = Scalp(center=(0, .806, -.004), radii=(.208, .220, .214), whorl=(180, 78))
    d = Trace(s, middle=21.5, chin=38, yaw=0)

    def pair(line, width, **kw):
        return both(d.lock(line, width, **kw))
    long = dict(root=.6, belly=.45, point=2.4)
    under = [pair([(28, 10), (32.5, 16), (34, 25)], 7, back=.015, lift=(.0, .006, .006), root=.7, belly=.4, point=4), pair([(32, 14), (37, 24), (37, 30), (34, 36.5)], 7, back=.05, **long)]
    over = [
        # Wings arch off the head, broad locks frame the cheeks.
        pair([(28, 9), (36.5, 15), (41.5, 21.5), (41, 27)], 5.5, back=.03, **long),
        pair([(29, 11), (34.5, 19), (36.5, 27), (34.5, 35)], 8, back=.02, lift=(.0, .022, .020), **long),
        pair([(28, 11), (32.8, 19), (33.2, 26), (32.2, 32)], 5.6, lift=(.0, .034, .024), **long),
        # The fringe: one point in the middle and two on either side.
        pair([(24, 9), (27.5, 14), (28.6, 19), (29, 25)], 5.4, lift=(.0, .038, .022), **long), pair([(22.5, 9), (25, 14), (25.6, 21.5)], 5, lift=(.0, .036, .020)),
        d.lock([(21.5, 8), (21.4, 15.5), (22, 25.4)], 5.2, lift=(.0, .044, .024), **long)]
    light = [pair([(26, 13), (28, 15), (28.6, 18.5)], 2.6, thick=1, lift=(.040, .052, .044)), d.lock([(20.5, 14), (20.6, 16.5), (20.8, 20)], 2.6, thick=1, lift=(.044, .056, .048)),
             pair([(30.5, 10), (33, 12.5), (34.5, 16)], 2.2, thick=1, lift=(.030, .034, .030))]
    add_mantle(c, Mantle([(74, 33), (98, 36), (122, 38), (150, 38.5), (180, 38.5), (210, 38.5), (238, 38), (262, 36), (286, 33)],
                         top=5.4, wide=(21, 16.4, 14.5, 16.5), low=(38.5, .80), front=13, side=22, notch=1.8, flick=.0), HAIR, SHADE)
    add_locks(c, [(SHADE, under), (Tones(d, 'sora', HAIR, '#a8587a', '#5d2d47', view='front'), over)], [(LIGHT, light)])
    # Bushy tails that hang from the ties beside the neck.
    tails, middle = [], TIE + [.070, -.090, .010]
    for angle in range(0, 360, 60):
        a = np.radians(angle + 15)
        out = np.array([np.cos(a), 0, np.sin(a)])
        tails.append(strand([TIE, TIE + out * .040 + [.036, -.026, 0], TIE + out * .056 + [.052, -.100, 0], TIE + out * .014 + [.040, -.200 - .02 * np.cos(2 * a), .01]],
                            [.018, .048, .052, 0], [.012, .032, .034, 0], middle, 13, soften=(middle, .35)))
    c.add(both(join(*tails)), HAIR, lambda p: {'spring_hair_left': (p[:, 0] > 0) * 1.0, 'spring_hair_right': (p[:, 0] <= 0) * 1.0}, HAIR_MATERIAL)
    c.add(both(tube([TIE + [-.020, .016, 0], TIE + [.014, -.012, 0]], [.040, .040], 16, 4)), CORAL, 'head')

    def sway(p):
        base = rig.ramp(p[:, 1], 1.02, 1.06)
        t = rig.ramp(-p[:, 0], -.03, .06) * base
        return {'head': 1 - base, 'spring_hair_top': base - t, 'spring_hair_top_tip': t}
    # The long bow on top.
    c.add(d.lock([(25.5, 9.5), (26.5, 4), (21, -1.2), (13.5, .4), (10.5, 7)], 3.4, thick=2.0, lift=(0, 0, 0), root=.8, belly=.5, count=18), HAIR, sway, HAIR_MATERIAL)


def build():
    c = Character('sora-px', [('spring_hair_left', 'head', tuple(TIE)), ('spring_hair_right', 'head', tuple(TIE * [-1, 1, 1])),
                           ('spring_hair_top', 'head', (.060, 1.030, -.01)), ('spring_hair_top_tip', 'spring_hair_top', (-.010, 1.090, .0))])
    c.build = rig.Build(head=1.05, width=.98, depth=.90, torso=.92, sleeve=1.10, arm=1.02, hand=1.16, leg=.86, thigh=1.08, foot=0.8)
    canvas = faces.human_head(c, SKINTONE, width=.92, crown=.880)
    faces.human_eyes(canvas, ('#421a17', '#7a3418', '#e09a36'), INK, center=(.080, .702), half=(.047, .056), iris_half=(.034, .055), look=-.012,
                     pupil='#35140f', lash_weight=1.25, flick=.1, white=('#ffffff', '#eadbe0'))
    faces.human_mouth(canvas, line='#a5584c', y=.622, width=.016)
    hair(c)
    w.neck(c, SKINTONE)
    w.top(c, CREAM)
    w.trousers(c, NAVY, low=.095, radii=(.068, .064, .060, .058))
    w.shoes(c, BOOT, '#30202c', shaft=.040, shaft_radius=.056, trim='#6a4c60')
    w.mitts(c, SKINTONE, 1.06)
    jacket = w.Body([(.250, .142, .114, 0), (.31, .140, .112, 0), (.40, .128, .102, 0), (.465, .110, .090, 0), (.505, .078, .072, 0), (.522, .060, .060, 0)])
    c.add(jacket.coat(.262, .508, .040, .014), CORAL, rig.garment)
    c.add(jacket.coat(.250, .270, .042, .018, count=4, grow=.003), CORAL_DEEP, rig.garment)
    w.sleeve(c, bands(CORAL, (.47, CREAM), (.64, CORAL)), radii=(.048, .056, .057, .055, .052), borders=(.47, .64), cuff=CORAL_DEEP, cuff_radius=.055)
    w.collar(c, CREAM, spread=.082)
    front = w.front_of(jacket, .007)
    w.badge(c, w.star(.082, .412, .036, inner=.60), GOLD, front, .010)
    w.badge(c, w.rectangle(-.082, .412, .030, .014), CREAM, front, .006)
    w.badge(c, w.rectangle(0, .420, .112, .013, .2, 24), CREAM, w.back_of(jacket, .007), .005, side=-1)
    for s in (1, -1):
        w.badge(c, w.rectangle(s * .086, .325, .030, .026, .3), CORAL_DEEP, front, .005)
    c.lower_head(.015)
    return c
