"""Rin: sage green tousled hair, a coral clip and a jacket off the shoulders."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import ball, both, circle, loop, plate, unit, wrap
from hair import Scalp
from model import SKIN, Character
from paint import bands
from trace import Mantle, Tones, Trace, add_locks, add_mantle

SKINTONE, HAIR, SHADE, LIGHT, INK = '#f6ba88', '#8dab8a', '#5b7a66', '#b2caa2', '#2f2320'
CORAL, CORAL_DEEP, CREAM, CREAM_DEEP, SLATE, NAVY, TIGHTS, GOLD = '#e46f5a', '#b04a40', '#fbe3c6', '#d9b692', '#4e485c', '#46425a', '#54444a', '#eccf6a'


def hair(c):
    s = Scalp(center=(0, .822, -.010), radii=(.206, .236, .208), whorl=(190, 76))
    d = Trace(s, middle=20)
    free = dict(root=.6, belly=.42, point=2.3)
    under = [
              d.lock([(9, 21), (6, 28), (5.5, 37)], 5.5, back=.04, **free), d.lock([(8, 22), (4, 27), (.5, 31)], 5, back=.05, **free),
              d.lock([(31, 18), (34, 26), (33.5, 34)], 6, back=.09, **free)]
    over = [
        # The outline: tufts to the left, a round top and flicks to the right.
        d.lock([(15, 9), (10, 6), (7.5, .5)], 6, back=.03, **free), d.lock([(13, 10), (7, 8), (1.5, 6)], 6, back=.02, **free),
        d.lock([(12, 12), (5, 13), (1, 19)], 7, back=.01, **free), d.lock([(11, 14), (5, 19), (1, 25.5)], 7.5, **free), d.lock([(10, 17), (6, 23), (4, 31)], 7, **free),
        d.lock([(18, 9), (16, 3.5), (21, .2)], 8, lift=(0, .010, .010), **free), d.lock([(22, 8), (24, 3), (30, 3.5)], 8, lift=(0, .012, .010), **free),
        d.lock([(24, 7), (32, 8.5), (35, 13), (40.5, 16)], 8, back=.02, **free), d.lock([(27, 9), (34, 15), (36, 20), (40.5, 23)], 7.5, back=.03, **free),
        d.lock([(29, 12), (35, 20), (37, 30)], 7.5, back=.07, **free),
        # Fringe: swept to the viewer's left, tucked behind the clip on the other side.
        d.lock([(20, 7), (12, 11), (8.5, 17), (8.5, 24)], 7.5, lift=(0, .034, .020), **free), d.lock([(21, 7), (15, 11), (12, 16), (12, 22.5)], 7, lift=(0, .038, .022), **free),
        d.lock([(21.5, 7), (18, 11), (16, 14), (14.5, 19)], 5.5, lift=(0, .038, .022), **free),
        d.lock([(22, 7), (27, 10), (29.5, 18), (28.5, 32)], 6.5, lift=(0, .036, .020), **free)]
    light = [d.lock(line, 2.4, thick=1, lift=(.032, .046, .036)) for line in ([(14, 9), (10.5, 11.5), (8.5, 15.5)], [(20, 3.5), (22, 3), (25, 4.2)], [(29, 9.5), (31.5, 11.5), (33, 14)])]
    # Tufts that stand off the back of the head.
    over += [s.lock(a, e, .066, .024, lift=.024, puff=.014, flick=.045, start=(a + 8, e + 48), count=11) for a, e in ((118, 14), (150, -2), (186, 10), (214, -6), (244, 12), (168, 34), (226, 36))]
    # Spikes that leave the head on either side, as in the drawing.
    over += [d.lock([(28, 14), (35, 21), (41.5, 26.5)], 6.5, back=.05, **free), d.lock([(10, 12), (3.5, 14.5), (-1.5, 17)], 6, back=.03, **free), d.lock([(9, 19), (3, 23.5), (-1, 28)], 6, back=.03, **free),
             d.lock([(27, 16), (34, 25), (39.5, 32)], 6, back=.07, **free)]
    creases = [d.lock(line, 1.5, thick=1, lift=(.038, .055, .042), root=.7) for line in (
        [(17.2, 7), (21.5, 7.8), (24, 11)], [(13.8, 10), (11.6, 13.5), (11.2, 17)], [(25, 11), (28.4, 9.3), (30, 11.8)], [(7.5, 14), (6, 16), (5.2, 18.5)])]
    add_mantle(c, Mantle([(70, 23), (91, 28), (112, 31), (135, 34), (158, 32.5), (180, 35), (202, 32.5), (225, 34), (248, 31), (269, 28), (290, 23)],
                         top=1.6, wide=(18, 17.6, 13.5, 17.5), low=(36, .80), notch=5, groove=.07, flick=.034), HAIR, SHADE)
    add_locks(c, [(SHADE, under), (Tones(d, 'rin', HAIR, '#b4cfa4', '#6f9379', whole=True), over)], [(LIGHT, light), ('#4f7060', creases)])
    # The coral clip over her left temple.
    at = d.points([(29.8, 17)], [.044])[0]
    out = unit(at - s.center + .3 * d.near)
    side = unit(np.cross([0, 1, 0], out))
    turn = np.c_[side, np.cross(out, side), out]
    u = np.linspace(0, 2 * np.pi, 24, endpoint=False)
    shape = np.c_[.058 * np.cos(u), .026 * np.sin(u)] @ np.array([[.86, .5], [-.5, .86]])
    c.add(plate(shape, lambda q: np.zeros(len(q)), .020, 2).turned(turn).moved(at), CORAL, 'head')


def build():
    c = Character('rin-px')
    c.spare = 1.1
    c.build = rig.Build(head=1.04, width=.98, depth=.90, torso=.92, sleeve=1.16, arm=1.02, hand=1.14, leg=.82, thigh=1.04, foot=0.78, stance=0.025)
    canvas = faces.human_head(c, SKINTONE, ears=True, width=.91)
    faces.human_eyes(canvas, ('#28211f', '#33403c', '#6d9084'), INK, center=(.084, .738), half=(.045, .054), iris_half=(.035, .055), look=-.012,
                     pupil='#1f1a19', lash_weight=1.4, flick=.8, white=('#fff2e4', '#ecc9ab'))
    faces.brows(canvas, '#4a5a4c', center=(.078, .852), width=.030, thickness=.013)
    faces.human_mouth(canvas, line=INK, tongue='#ee7f70', y=.650, width=.030, always_open=1.0, drop=.042)
    hair(c)
    # A gold stud in the ear.
    x = .220
    c.add(both(wrap(ball((x, .622, .064), (.014, .018, .014)), (x, .622, .064), 10, 8, .1)), GOLD, 'head')
    w.neck(c, SKINTONE)
    w.top(c, SKINTONE, .44, .512, .0, material=SKIN)
    w.top(c, SLATE, .262, .470, .004)
    for side in (1, -1):
        c.add(w.tube([(side * .050, .462, .084), (side * .056, .505, .044), (side * .054, .512, -.010), (side * .050, .462, -.080)], [.0125, .0125], 9, 10, squash=.6), SLATE, 'chest')
    # An open cream shirt, and the coral jacket worn low on the arms.
    shirt = w.Body([(.240, .142, .114, 0), (.31, .136, .108, 0), (.40, .124, .100, 0), (.465, .108, .090, 0), (.500, .082, .074, 0), (.520, .060, .060, 0)])
    c.add(shirt.coat(.252, .500, lambda y: .034 + .02 * np.clip((y - .42) / .08, 0, 1), .014), CREAM, rig.garment)
    face = w.front_of(shirt, .007)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .082, .318, .026, .030, .3), CREAM_DEEP, face, .006)
    w.sleeve(c, bands(CREAM, (.26, CORAL)), radii=(.044, .056, .066, .068, .060), end=.285, borders=(.26,), cuff=CORAL_DEEP, cuff_radius=.058)
    w.mitts(c, SKINTONE, 1.06)
    w.trousers(c, NAVY, low=.175, waist=.330, radii=(.070, .069, .067, .066), grow=.009, cuff='#353148')
    w.bare_legs(c, TIGHTS, radii=(.054, .050, .046, .044))
    w.ring(c, w.TRUNK, .318, '#352f40', .010, .014)
    w.shoes(c, CORAL, CREAM, shaft=.0, shaft_radius=.050)
    c.lower_head(.016)
    return c
