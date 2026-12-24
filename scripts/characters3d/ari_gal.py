"""Goomba gal, shown for id ari: a brown hood, blunt white hair and a scowl."""
import numpy as np

import faces
import gals
import rig
import wardrobe as w
from forms import both, plate, strand, wrap, ball
from hair import add_hair
from model import CLOTH, Character
from paint import mix

SKINTONE, BROWN, BROWN_DEEP, WHITE, BLACK, RED = '#e3935c', '#7a3d14', '#5a2b0c', '#f7f5ff', '#2c2530', '#e8262a'


def build():
    c = Character('ari', [('spring_ear_left', 'head', (.110, 1.040, -.02)), ('spring_ear_right', 'head', (-.110, 1.040, -.02))])
    c.build = rig.Build(head=1.06, width=1.20, torso=.86, sleeve=1.12, arm=.88, hand=1.12, leg=.64, thigh=1.10, foot=1.10)
    canvas = faces.human_head(c, SKINTONE, blush='#cf6a45')
    faces.human_eyes(canvas, ('#1f1730', '#3a2c5a', '#6a56a0'), '#2a1a22', half=(.049, .057), lid_drop=.13, lash_weight=1.25, flick=.3, center=(.096, .706), white=('#c9bcf5', '#9a86d6'))
    # Straight heavy brows and a flat, unimpressed mouth.
    for side in (1, -1):
        line = faces.spline([(.046, .768), (.092, .782), (.140, .790)], 7) * [side, 1]
        canvas.stroke(line, [.012, .015, .006], BROWN_DEEP, .0062, smile=lambda q: q + np.c_[np.zeros(len(q)), .008 + .34 * (.105 - np.abs(q[:, 0]))], mouthOpen=lambda q: q + np.c_[np.zeros(len(q)), .10 * (.120 - np.abs(q[:, 0]))], frown=lambda q: q - [0, .006], blink=lambda q: q - [0, .006])
    u = np.linspace(-1, 1, 9)
    canvas.stroke(np.c_[u * .022, .640 - .006 * u ** 2], [.003, .006, .003], '#6a2a20', .003, smile=lambda q: np.c_[q[:, 0], 1.276 - q[:, 1]],
                  mouthOpen=lambda q: np.c_[q[:, 0] * .8, .637 + (q[:, 1] - .637) * 2.4], frown=lambda q: np.c_[q[:, 0], q[:, 1] - .010 * (q[:, 0] / .022) ** 2])
    edge = gals.hood(c, BROWN, BROWN_DEEP, '#8d7fd6', flare=(((.205, .640, .020), (.110, .085, .120)),))
    # Two fangs stand on the lower edge of the hood, in front of the cheeks.
    for side in (1, -1):
        at = edge[np.argmin(np.sum((edge - [side * .064, .600, .2]) ** 2, 1))]
        c.add(strand([at + [side * .004, -.014, .010], at + [side * .002, .008, .016], at + [-side * .006, .040, .014]], [.031, .025, 0], [.020, .016, 0],
                     (0, at[1], -.4), 8), WHITE, 'head', CLOTH)
    # One full sweep of white hair juts out past the hood; its lower edge breaks into three points over her right eye.
    fan = [gals.swoop((-.122, .862, .104), (.206, .092, .168), 30)]
    for path, wide, deep in (([(-.020, .905, .200), (.012, .860, .262), (-.010, .762, .292)], .066, .028),
                             ([(-.050, .895, .200), (-.090, .790, .290), (-.150, .650, .268)], .108, .040),
                             ([(-.150, .860, .190), (-.225, .770, .238), (-.330, .690, .200)], .112, .050)):
        fan.append(strand(path, [wide * .8, wide, wide * .62, 0], [deep, deep, deep * .7, 0], (0, .80, -.02), 13, soften=((0, .80, 0), .5)))
    add_hair(c, fan, lambda f: mix(WHITE, '#c4b8ee', np.clip((f.s - .60) / .40, 0, 1) * .75))
    # Black ribbons that stand up like brows.
    bow = strand([(.100, 1.035, -.02), (.128, 1.100, -.015), (.190, 1.150, -.005), (.262, 1.165, .010), (.300, 1.150, .016)], [.034, .042, .050, .056, .054],
                 [.012, .013, .013, .012, .010], lambda p: np.tile([-.35, .30, .88], (len(p), 1)), 14)
    c.add(both(bow), BLACK, lambda p: {'spring_ear_left': (p[:, 0] > 0) * 1.0, 'spring_ear_right': (p[:, 0] <= 0) * 1.0})

    w.neck(c, SKINTONE)
    hoodie = w.Body([(.210, .138, .114, 0), (.26, .150, .124, 0), (.34, .144, .118, 0), (.42, .130, .106, 0), (.480, .108, .092, 0), (.520, .080, .076, 0)])
    w.top(c, BROWN, .222, .515, 0, body=hoodie)
    w.ring(c, hoodie, .224, BROWN_DEEP, .013, .002)
    pocket = np.array([(-.074, .262), (.074, .262), (.082, .300), (.052, .352), (-.052, .352), (-.082, .300)])
    pocket = faces.spline(np.vstack([pocket, pocket[:1]]), 31)[:-1]
    w.badge(c, pocket, BROWN_DEEP, w.front_of(hoodie, 0), .012, rings=3)
    w.collar(c, BROWN, spread=.092, drop=.470, stand=.538, thick=.028, back=.090)
    for side in (1, -1):
        c.add(w.tube([(side * .030, .492, .100), (side * .034, .455, .116), (side * .032, .420, .122)], [.0055, .0055, .0070], 7, 6), WHITE, 'chest')
    w.sleeve(c, BROWN, radii=(.054, .066, .070, .068, .058), end=.300, cuff=BROWN_DEEP, cuff_radius=.056)
    w.hands(c, SKINTONE)
    w.bare_legs(c, SKINTONE, high=.222)
    w.trousers(c, BLACK, low=.200, waist=.27, radii=(.058, .060, .062, .062), grow=-.004)
    w.shoes(c, RED, '#241c26', shaft=.008, shaft_radius=.056, trim='#c21c22', width=.062)
    c.lower_head(.020)
    return c
