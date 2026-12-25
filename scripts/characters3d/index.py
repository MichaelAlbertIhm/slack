"""Index: a lop-eared rabbit archivist in a navy waistcoat."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import strand, unit
from hair import Scalp
from model import FUR_BODY, Character
from trace import Trace

FUR, PINK, NAVY, NAVY_DEEP, GOLD, CREAM = '#fce8cd', '#e8887a', '#3e4163', '#2a2c48', '#e8a83c', '#fbe9d2'
LEATHER, SHORTS = '#9a5530', '#4d4441'
# The ears are a shade warmer than the head, so that the hanging one stands off the cheek.
EAR = '#f7dfc0'


def build():
    c = Character('index', [('spring_ear_left', 'head', (.080, .985, -.01)), ('spring_ear_left_tip', 'spring_ear_left', (.262, .850, .018)),
                            ('spring_ear_right', 'head', (-.075, .985, -.01)), ('spring_ear_right_tip', 'spring_ear_right', (-.225, .880, .02))]
                  + animals.tail_joints([(0, .29, -.08), (0, .30, -.12), (0, .31, -.16)]))
    c.build = rig.Build(head=1.08, width=1.02, torso=.92, sleeve=1.23, arm=.92, hand=1.23, leg=.64, thigh=1.05, foot=.88)
    canvas = animals.head(c, FUR, (.192, .218, .206), (.168, .118, .168), cheek=((.108, .678, .080), (.066, .066, .085), .06))
    faces.dot_eyes(canvas, (.079, .772), (.024, .044))
    animals.nose(c, canvas, .730, (.018, .012, .011), '#e08a7c')
    faces.animal_mouth(canvas, .704, .034, always_open=.95, stem=.016, height=1.35, line='#3a2018')

    def sway(side):
        def weights(p):
            t = animals.rig.ramp(-p[:, 1], -.92, -.76)
            return {f'spring_ear_{side}': 1 - t, f'spring_ear_{side}_tip': t}
        return weights
    # The left ear hangs beside the face, the right one is folded over the crown.
    d = Trace(Scalp((0, .795, 0), (.200, .224, .206)), middle=19)
    # The left ear hangs down the side of the face, the right one is folded over the crown and hangs behind it.
    full = dict(round_tip=.16, count=20)
    ears = [
        ('left', [(23, 10), (27, 11.5), (30.4, 17), (32.8, 27), (33.8, 42.5)], (.004, .024, .034, .038, .034), [.040, .050, .060, .070, .073], .0),
        ('right', [(6.5, 13), (4.5, 20), (4.5, 30), (5.5, 42.5)], (.0, .010, .012, .012), [.050, .062, .066, .064], .04),
        ('right', [(23, 7), (18, 5.5), (12, 6.5), (7, 11), (5.5, 17.5)], (.006, .034, .046, .050, .044), [.050, .066, .074, .074, .066], .0)]
    for side, line, lift, wide, back in ears:
        path = d.points(line, lift, back)
        c.add(strand(path, wide, [.026, .032, .034, .032, .028], lambda p: unit(p - d.scalp.center) + 1.1 * d.near, soften=(d.scalp.center, .2), **full), EAR, sway(side), FUR_BODY)
    # The lining shows on the part that hangs behind.
    path = d.points([(5.5, 20), (4.6, 30), (5.4, 40.5)], (.014, .016, .016), .010)
    c.add(strand(path, [.012, .030, .032], [.010, .012, .010], lambda p: unit(p - d.scalp.center) + 1.1 * d.near, 14, round_tip=.2), PINK, sway('right'), 'fur_patch_noline')

    w.neck(c, FUR, FUR_BODY)
    vest = w.Body([(.270, .126, .100, 0), (.33, .124, .098, 0), (.40, .118, .094, 0), (.460, .104, .086, 0), (.500, .076, .068, 0), (.520, .052, .052, 0)])
    w.top(c, NAVY, .280, .505, 0, body=vest)
    front = w.front_of(vest, 0)
    w.worn_sleeve(c, '#cdb08c', (.040, .050, .059, .064, .054))
    w.limb_folds(c, '#2f2926', (.066, .065, .064, .063), [(.225, -50, 30, .012), (.180, 0, 70, .010), (.165, -65, -5, -.008)], start=.268, end=.135, leg=True)
    w.badge(c, w.rectangle(0, .378, .0045, .098, .1, 12), NAVY_DEEP, front, .004)
    for y in (.345, .395, .440):
        for side in (1, -1):
            w.badge(c, faces.oval((side * .036, y), (.012, .010), 12), GOLD, front, .009)
        w.badge(c, w.rectangle(0, y, .034, .0060, .4, 12), GOLD, front, .006)
    w.sleeve(c, CREAM, radii=(.040, .050, .059, .064, .054), end=.285, cuff='#ead3b4', cuff_radius=.054, cuff_length=.020)
    w.mitts(c, FUR, material=FUR_BODY)
    w.trousers(c, SHORTS, low=.135, waist=.325, radii=(.066, .065, .064, .063), grow=.006)
    w.bare_legs(c, FUR, radii=(.050, .048, .044, .042), material=FUR_BODY)
    w.shoes(c, NAVY, NAVY_DEEP, shaft=.050, shaft_radius=.057)
    w.collar(c, CREAM, spread=.066, thick=.015, drop=.470)
    w.satchel(c, LEATHER, '#9a5632', body=vest, clasp=GOLD, size=1.30, shape=(.033, .046, .022), height=.225, out=.104)
    # A folded map sticks out of the bag.
    w.badge(c, w.rectangle(-.080, .214, .017, .040, .2), CREAM, lambda q: np.full(len(q), .150), .008)
    animals.tail(c, [(0, .29, -.080), (0, .30, -.115), (0, .31, -.140)], [.030, .046, .040], FUR, count=8)
    c.lower_head(.040)
    return c
