"""Yuna: long silver bob, a navy star clip and a lavender jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import plate, unit
from hair import Scalp
from model import Character
from trace import Trace, add_locks, shingles

SKINTONE, HAIR, SHADE, LINE = '#fccda4', '#f3e6dc', '#cbb3ae', '#b9a09c'
INK = '#36231c'
LAVENDER, LAVENDER_DEEP, CREAM, CHAR, TIGHTS, NAVY = '#a98bbd', '#7f6596', '#fff0dc', '#4a423f', '#6b4a3c', '#33334d'


def hair(c):
    s = Scalp(center=(0, .830, -.012), radii=(.202, .246, .205), whorl=(150, 74))
    d = Trace(s, middle=20, chin=39.5)
    long = dict(root=.6, belly=.45, point=2.6)
    under = [s.cap(front=36, side=-30, back=-45)] + shingles(s, [(30, -40, 8, .004), (0, -62, 8, .004)], width=.085, flick=.07, puff=.020, seed=3)
    under += [d.lock([(20, 6), (12, 11), (6, 18), (3, 23)], 9, lift=(.0, .020, .016), **long),
        d.lock([(9, 20), (7, 31), (7.5, 41)], 6, back=.05, **long), d.lock([(33, 20), (34, 31), (34.5, 41)], 7, back=.14, **long),
        d.lock([(31, 30), (31, 36), (29, 41.5)], 6, back=.12, **long)]
    over = shingles(s, [(78, 0, 7, .012), (40, -30, 8, .016)], width=.090, flick=.06, puff=.026, seed=5)
    over += [
        # To the viewer's left the hair falls in waves that kick out.
        d.lock([(9, 17), (5, 27), (5.5, 33), (1.5, 39)], 7.5, back=.04, lift=(.0, .008, .010), **long), d.lock([(10, 16), (6, 22), (5, 26), (-.5, 29.5)], 7, back=.01, lift=(.0, .020, .024), **long),
        d.lock([(22, 5), (13, 8), (7, 14), (0, 15.5)], 7, lift=(.0, .018, .022), **long),
        d.lock([(22.5, 5), (13, 10), (8.5, 19), (-2, 24.5)], 9.5, lift=(.0, .040, .038), **long),
        # Behind the ear on the other side.
        d.lock([(34, 16), (35, 27), (35.5, 32), (40.5, 36)], 7, back=.12, **long), d.lock([(33, 14), (36, 21), (36, 26), (42, 29)], 7, back=.10, **long),
        d.lock([(24, 5), (31, 7), (35.5, 14), (37, 23)], 8, lift=(.0, .024, .030), **long),
        # The fringe parts over her left eye.
        d.lock([(22.5, 6), (17, 10), (14.5, 17), (12.5, 26)], 6.5, lift=(.0, .040, .022), **long),
        d.lock([(24, 6), (28.5, 11), (30, 20), (28.5, 29.5)], 7, lift=(.0, .040, .022), **long)]
    strands = [d.lock(line, 1.6, thick=1, lift=(.036, .050, .044), root=.6) for line in (
        [(20, 6.5), (14.5, 9.5), (11.5, 15), (10, 21)], [(21, 7.5), (17, 11.5), (13.5, 19), (12.2, 23.5)], [(25.5, 7), (30, 9), (33.5, 14)], [(30.5, 20), (31.2, 24), (30.5, 28)])]
    add_locks(c, [(SHADE, under), (HAIR, over)], [(LINE, strands)])
    # The big star clip above her left eye, laid flat on the hair.
    at = d.points([(30.3, 14.8)], [.046])[0]
    out = unit(at - s.center + .12 * d.near)
    side = unit(np.cross([0, 1, 0], out))
    turn = np.c_[side, np.cross(out, side), out]
    for size, height, paint in ((.082, 0, NAVY), (.044, .014, CREAM)):
        c.add(plate(w.star(0, 0, size, inner=.60), lambda q: np.zeros(len(q)), .020, 2, lift=height).turned(turn).moved(at), paint, 'head')


def build():
    c = Character('yuna')
    c.build = rig.Build(head=1.06, width=1.03, torso=.88, sleeve=1.17, arm=.92, hand=1.18, leg=.78, foot=.96)
    canvas = faces.human_head(c, SKINTONE, ears='left', width=.89, crown=.955)
    faces.human_eyes(canvas, ('#38222f', '#4a3050', '#8a5f9a'), INK, center=(.074, .744), half=(.040, .054), iris_half=(.034, .053), look=-.010,
                     pupil='#2e1b2b', lash_weight=1.5, flick=.6, white=('#fff6ea', '#ead6cc'))
    faces.brows(canvas, '#a58a78', center=(.076, .856), width=.028, thickness=.013)
    faces.human_mouth(canvas, line=INK, tongue='#f08a78', y=.644, width=.036, always_open=1.0, drop=.046)
    hair(c)
    w.neck(c, SKINTONE)
    w.top(c, CREAM)
    w.trousers(c, CHAR, low=.165, waist=.345, radii=(.066, .065, .064, .064), grow=.008, cuff='#5d5262')
    w.bare_legs(c, TIGHTS, radii=(.054, .050, .043, .040))
    w.ring(c, w.TRUNK, .330, '#2f2a38', .010, .014)
    w.badge(c, w.rectangle(0, .330, .013, .010, .3), '#d9b25a', w.front_of(w.TRUNK, .014), .006)
    w.shoes(c, LAVENDER, '#8a6c9e', shaft=.0, shaft_radius=.050, trim=LAVENDER_DEEP)
    w.mitts(c, SKINTONE, 1.06)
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
