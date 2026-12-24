"""Index: a lop-eared rabbit archivist in a navy waistcoat."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import strand
from model import FUR_BODY, Character

FUR, PINK, NAVY, NAVY_DEEP, GOLD, CREAM = '#fff0d6', '#ff9e8e', '#3f4672', '#2e3356', '#f0b440', '#fff4e2'
LEATHER, SHORTS = '#a8623a', '#57505c'
# The ears are a shade warmer than the head, so that the hanging one stands off the cheek.
EAR = '#fae3c3'


def build():
    c = Character('index', [('spring_ear_left', 'head', (.080, .985, -.01)), ('spring_ear_left_tip', 'spring_ear_left', (.262, .850, .018)),
                            ('spring_ear_right', 'head', (-.075, .985, -.01)), ('spring_ear_right_tip', 'spring_ear_right', (-.250, 1.060, .02))]
                  + animals.tail_joints([(0, .29, -.08), (0, .30, -.12), (0, .31, -.16)]))
    c.build = rig.Build(head=1.08, width=1.02, torso=.92, sleeve=1.05, arm=.92, hand=1.10, leg=.64, thigh=1.05, foot=.96)
    canvas = animals.head(c, FUR, (.226, .218, .212), (.196, .118, .172), cheek=((.128, .678, .080), (.076, .066, .085), .06))
    faces.dot_eyes(canvas, (.084, .774), (.027, .045))
    faces.cheeks(canvas, '#ffc0ac', (.142, .704), (.023, .014))
    animals.nose(c, canvas, .724, (.013, .009, .009), '#ff8f80')
    faces.animal_mouth(canvas, .700, .028, always_open=.9, stem=.014)

    def sway(side):
        def weights(p):
            t = animals.rig.ramp(np.abs(p[:, 0]), .19, .27) if side == 'right' else animals.rig.ramp(-p[:, 1], -.90, -.76)
            return {f'spring_ear_{side}': 1 - t, f'spring_ear_{side}_tip': t}
        return weights
    # The left ear hangs beside the face, the right one is folded over the crown.
    hang = [(.060, .965, .000), (.130, 1.020, .024), (.212, .985, .048), (.262, .868, .066), (.274, .725, .072), (.268, .560, .066)]
    flop = [(-.040, .960, -.03), (-.050, 1.060, -.010), (-.118, 1.120, .050), (-.205, 1.075, .120), (-.262, .960, .150), (-.290, .840, .140)]
    k = np.array([.060, .068, .076, .074, .082, .086, .084])
    narrow = np.array([.060, .066, .074, .082, .088, .090, .084])
    d = np.array([.024, .028, .030, .032, .032, .030, .028])

    def broad(side):
        return lambda p: np.tile([side * .55, .10, .83], (len(p), 1))
    c.add(strand(hang, k, d, broad(1), 20, round_tip=.13), EAR, sway('left'), FUR_BODY)
    c.add(strand(flop, narrow, d, broad(-1), 20, round_tip=.13), EAR, sway('right'), FUR_BODY)
    # The flopped ear shows its lining.
    lining = [np.array(p) + [-.010, -.004, .034] for p in flop[2:]]
    c.add(strand([lining[0] * .5 + lining[1] * .5, *lining[1:-1], lining[-1] + [0, .030, 0]], [0, .034, .050, .058, .056], [.004, .008, .010, .010, .008], broad(-1), 14, round_tip=.2),
          PINK, sway('right'), 'fur_patch_noline')

    w.neck(c, FUR, FUR_BODY)
    vest = w.Body([(.270, .126, .100, 0), (.33, .124, .098, 0), (.40, .118, .094, 0), (.460, .104, .086, 0), (.500, .076, .068, 0), (.520, .052, .052, 0)])
    w.top(c, NAVY, .280, .505, 0, body=vest)
    front = w.front_of(vest, 0)
    w.badge(c, w.rectangle(0, .378, .0045, .098, .1, 12), NAVY_DEEP, front, .004)
    for y in (.345, .395, .440):
        for side in (1, -1):
            w.badge(c, faces.oval((side * .026, y), (.0095, .0095), 12), GOLD, front, .009)
        w.badge(c, w.rectangle(0, y, .022, .004, .4, 12), GOLD, front, .006)
    w.sleeve(c, CREAM, radii=(.046, .058, .064, .064, .050), end=.285, cuff='#ead3b4', cuff_radius=.049, cuff_length=.020)
    w.mitts(c, FUR, material=FUR_BODY)
    w.trousers(c, SHORTS, low=.135, waist=.325, radii=(.066, .065, .064, .063), grow=.006)
    w.bare_legs(c, FUR, radii=(.050, .048, .044, .042), material=FUR_BODY)
    w.shoes(c, NAVY, NAVY_DEEP, shaft=.004, shaft_radius=.052)
    w.collar(c, CREAM, spread=.066, thick=.015, drop=.470)
    w.satchel(c, LEATHER, '#9a5632', body=vest, clasp=CREAM, size=1.18)
    animals.tail(c, [(0, .29, -.080), (0, .30, -.115), (0, .31, -.140)], [.030, .046, .040], FUR, count=8)
    c.lower_head(.040)
    return c
