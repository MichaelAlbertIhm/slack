"""Kai: tousled brown hair and a mustard crew jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from hair import Scalp
from model import Character
from trace import Mantle, Tones, Trace, add_locks, add_mantle, shingles

SKINTONE, HAIR, SHADE, LIGHT = '#fccfae', '#78454f', '#5a333b', '#9c5f69'
INK = '#2c1a1c'
MUSTARD, DEEP, NAVY, CREAM, FOLD = '#e9a63a', '#c47d26', '#3c3e57', '#fff0dc', '#a9661b'


def hair(c):
    s = Scalp(center=(0, .815, -.010), radii=(.205, .222, .205), whorl=(200, 74))
    d = Trace(s, middle=19.5)
    under, over = [], shingles(s, [(40, 0, 5, .016), (14, -22, 4, .018)], width=.062, thick=.018, puff=.012, flick=.085, span=(95, 265))
    under += [
        # Behind the ears and in the nape.
        d.lock([(34, 20), (36.5, 27), (34, 35)], 6, back=.10), d.lock([(27, 28), (28, 34), (29.5, 37.5)], 4, back=.10),
        d.lock([(8, 18), (6.5, 26), (9, 33)], 5, back=.03), d.lock([(5, 19), (2, 24), (.5, 30)], 5, back=.05),
        d.lock([(35, 19), (38, 24), (38, 30.5)], 5, back=.05)]
    over += [
        # The outline: points to the left, a curl and points to the right.
        d.lock([(11, 11), (5, 14.5), (-1, 16)], 6, back=.03), d.lock([(9, 15), (4, 19.5), (-1.8, 21.5)], 6, back=.02),
        d.lock([(30, 13), (35, 15.5), (40, 11.5)], 4.4, back=.05), d.lock([(33, 15), (37, 20), (39.8, 24)], 5, back=.03),
        d.lock([(16, 7), (9, 4.8), (2, 8)], 4.6, back=.03),
        d.lock([(10, 17), (5.5, 23), (1, 26.5)], 4.8, back=.0), d.lock([(12, 9), (7, 10.5), (2.5, 12.5)], 4.5, back=.02),
        d.lock([(33, 18), (37, 24), (39.3, 28.5)], 4.6, back=.05), d.lock([(31, 9), (36, 11), (39, 17.5)], 4.5, back=.05),
        # Crown.
        d.lock([(23, 7), (13, 8), (6, 16)], 9, lift=(.0, .016, .024)), d.lock([(25, 7), (31, 9), (35.5, 18)], 9, lift=(.0, .014, .024)),
        # Fringe.
        d.lock([(17, 8), (11.2, 14), (10.5, 23.5)], 9), d.lock([(30, 9), (34, 18), (32.6, 28)], 6),
        d.lock([(22, 8), (15, 16), (14, 28)], 7.5, lift=(.006, .036, .020)), d.lock([(24, 8), (22, 16), (19.6, 27)], 7.6, lift=(.006, .034, .014)),
        d.lock([(24, 8), (29.5, 15), (30.4, 30)], 5.6, lift=(.006, .038, .020))]
    over += [s.lock(a, e, .070, .024, lift=.026, puff=.014, flick=.03, start=(a + 10, 62), count=11) for a, e in ((248, -10), (272, 2), (290, -4), (96, 6))]
    add_mantle(c, Mantle([(76, 26), (100, 31), (122, 35.5), (145, 36.5), (168, 37.5), (192, 37.5), (215, 36.5), (238, 35.5), (260, 31), (284, 26)],
                         top=3.4, wide=(17, 16.2, 14.5, 17.4), low=(37, .74)), HAIR, SHADE)
    # The long one stands up and bends over to one side.
    over.append(d.lock([(24.5, 8), (26, 3), (21, -1), (10.5, 1.2)], 3.8, thick=2.2, lift=(.0, .0, .0), root=.8, belly=.5))
    light = [d.lock(line, width, thick=1.2, lift=(.030, .046, .034)) for line, width in (
        ([(12.5, 8.5), (10.5, 11), (10, 14.5)], 3), ([(18, 11.5), (16.5, 14), (16.5, 18)], 3), ([(25, 12.5), (26.3, 15), (26.8, 18.5)], 2.6), ([(30, 9.5), (32, 12), (32.6, 15.5)], 3))]
    creases = [d.lock(line, 1.5, thick=1, lift=(.038, .055, .042), root=.7) for line in (
        [(22.8, 10.3), (18, 9.5), (14.2, 12.5), (12.5, 15.5)], [(22.8, 13.3), (22.6, 16.8), (20.7, 21)], [(25, 7.3), (28.4, 10), (30.6, 16)], [(14.6, 13.8), (11.2, 16.7), (7.3, 20.6)])]
    add_locks(c, [(SHADE, under), (Tones(d, 'kai', HAIR, '#985a66', '#5f353f'), over)], [(LIGHT, light), ('#4a2832', creases)])


def build():
    c = Character('kai')
    c.spare = 1.2
    c.build = rig.Build(head=1.03, width=1.0, depth=.90, torso=.92, arm=1.06, sleeve=1.19, hand=1.18, leg=.94, thigh=1.02, foot=0.77, stance=0.015)
    canvas = faces.human_head(c, SKINTONE, ears=True, width=.81)
    # Scalp in the colour of the hair, where the side view looks in under the fringe.
    canvas.blob(faces.oval((-.092, .905), (.052, .058), 20), SHADE, .0025, 2)
    faces.human_eyes(canvas, ('#14121f', '#263352', '#6683ae'), INK, center=(.084, .722), half=(.045, .052), iris_half=(.034, .053), look=-.012,
                     pupil='#171426', lash_weight=1.35, flick=.1, white=('#ffffff', '#e6dcea'))
    faces.brows(canvas, INK, center=(.080, .806), width=.034, thickness=.016)
    faces.human_mouth(canvas, line='#7a3a34', y=.636, width=.026)
    hair(c)
    w.neck(c, SKINTONE)
    w.top(c, CREAM)
    w.trousers(c, NAVY, low=.050, radii=(.061, .057, .058, .061))
    w.shoes(c, '#4b4344', '#7d7173', length=.080, welt=False)
    w.mitts(c, SKINTONE, 1.06)
    jacket = w.Body([(.250, .140, .112, 0), (.31, .142, .113, 0), (.40, .132, .104, 0), (.465, .114, .092, 0), (.505, .080, .072, 0), (.522, .060, .060, 0)])
    c.add(jacket.coat(.272, .508, .034, .014), MUSTARD, w.rig.garment)
    c.add(jacket.coat(.256, .276, .036, .018, count=4, grow=.002), CREAM, w.rig.garment)
    w.sleeve(c, w.bands(NAVY, (.24, MUSTARD)), radii=(.042, .049, .054, .058, .057), borders=(.24,), cuff=NAVY, cuff_radius=.059)
    w.collar(c, NAVY, spread=.080)
    front = w.front_of(jacket, .007)
    back = w.back_of(jacket, .007)
    w.folds(c, FOLD, front, [[(s * .046, .480), (s * .052, .440), (s * .050, .290)] for s in (1, -1)] + [[(s * .128, .452), (s * .106, .440), (s * .096, .398)] for s in (1, -1)] + [[(s * .118, .392), (s * .090, .388), (s * .060, .392)] for s in (1, -1)])
    w.limb_folds(c, FOLD, (.042, .049, .054, .058, .057), [(.130, -20, 80, .025), (.175, -70, 20, -.02), (.205, 10, 90, .015), (.095, 10, 80, .02)])
    w.limb_folds(c, '#22232f', (.061, .057, .058, .061), [(.215, -60, 20, .014), (.130, -20, 60, .012), (.110, -70, 0, -.010), (.085, 10, 80, .010)], start=.268, end=.050, leg=True)
    w.badge(c, w.rectangle(0, .418, .094, .0045, .2, 24), DEEP, back, .003, side=-1)
    w.badge(c, w.rectangle(0, .352, .040, .030, .3), CREAM, back, .005, side=-1)
    w.badge(c, w.star(0, .353, .021), NAVY, back, .009, side=-1)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .084, .336, .033, .032, .3), '#d8922f', front, .007)
        w.badge(c, w.rectangle(side * .084, .366, .035, .009, .5), MUSTARD, front, .011)
    w.badge(c, w.rectangle(.084, .424, .027, .014, .3), CREAM, front, .006)
    for x in (.072, .084, .096):
        w.badge(c, w.rectangle(x, .424, .0032, .008, .3, 10), DEEP, front, .008)
    w.badge(c, w.rectangle(-.090, .424, .012, .019, .3), NAVY, front, .006)
    c.lower_head(.018)
    return c
