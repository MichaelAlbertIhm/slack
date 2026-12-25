"""Goomba gal, shown for id ari: a brown hood, blunt white hair and a scowl."""
import numpy as np

import faces
import gals
import rig
import wardrobe as w
from forms import both, plate, strand, wrap, ball
from hair import add_hair
from model import CLOTH, Character

SKINTONE, BROWN, BROWN_DEEP, WHITE, BLACK, RED = '#ec9858', '#703a0c', '#4a2608', '#f7f5ff', '#1e191a', '#f5101a'


# The drawing: head axis at column 103, chin at row 180.
D = gals.Drawing(103, 180, .0043)


def build():
    c = Character('ari', [('spring_ear_left', 'head', (.110, 1.040, -.02)), ('spring_ear_right', 'head', (-.110, 1.040, -.02))])
    c.ink, c.look = gals.INK, gals.LOOK
    c.build = rig.Build(head=1.0, width=1.15, torso=.88, sleeve=1.18, arm=.88, hand=1.18, leg=.66, thigh=1.20, foot=1.10)
    canvas = faces.human_head(c, SKINTONE, blush='#cf6a45')
    faces.human_eyes(canvas, ('#1f1730', '#3a2c5a', '#6a56a0'), '#2a1a22', half=(.062, .064), lid_drop=.16, sides=(1,), lash_weight=1.25, flick=.3, center=(.104, .752), white=('#c9bcf5', '#9a86d6'))
    # Straight heavy brows and a flat, unimpressed mouth.
    for side in (1,):
        line = faces.spline([(.046, .800), (.096, .816), (.150, .826)], 7) * [side, 1]
        canvas.stroke(line, [.012, .015, .006], BROWN_DEEP, .0062, smile=lambda q: q + np.c_[np.zeros(len(q)), .008 + .34 * (.105 - np.abs(q[:, 0]))], mouthOpen=lambda q: q + np.c_[np.zeros(len(q)), .10 * (.120 - np.abs(q[:, 0]))], frown=lambda q: q - [0, .006], blink=lambda q: q - [0, .006])
    u = np.linspace(-1, 1, 9)
    canvas.stroke(np.c_[u * .036, .642 - .010 * u ** 2], [.004, .008, .004], '#3a1712', .003, smile=lambda q: np.c_[q[:, 0], 1.276 - q[:, 1]],
                  mouthOpen=lambda q: np.c_[q[:, 0] * .8, .637 + (q[:, 1] - .637) * 2.4], frown=lambda q: np.c_[q[:, 0], q[:, 1] - .010 * (q[:, 0] / .022) ** 2])
    edge = gals.hood(c, BROWN, BROWN_DEEP, '#8d7fd6', flare=(((.255, .660, .000), (.120, .088, .125)),), drawn=(27, 50, 57, 1.45))
    # Two fangs stand on the lower edge of the hood, in front of the cheeks.
    for side in (1, -1):
        at = edge[np.argmin(np.sum((edge - [side * .092, .615, .2]) ** 2, 1))]
        c.add(strand([at + [side * .004, -.014, .010], at + [side * .002, .008, .016], at + [-side * .010, .062, .010]], [.042, .032, 0], [.022, .018, 0],
                     (0, at[1], -.4), 8), WHITE, 'head', CLOTH)
    # Blunt white hair in two flat pieces, with a lilac one in shade behind them.
    # They stand well in front of the head, so they are drawn a little smaller and lower than on paper.
    near = lambda corners: (np.array(corners, float) - [84, 118]) * [.89, .84] + [82, 118]
    dome = D.mound((82, 118), (98, 68), .070, .225, 2.4)
    for corners, paint, lift in (([(1, 119), (12, 100), (30, 84), (52, 73), (74, 70), (80, 84), (64, 106), (50, 124), (26, 121)], WHITE, -.016),
                                 ([(70, 69), (95, 73), (113, 83), (122, 99), (120, 118), (116, 135), (82, 139), (43, 144), (50, 122), (64, 101)], WHITE, .0),
                                 ([(110, 84), (128, 97), (143, 113), (130, 121), (114, 130)], '#a99bee', -.022),
                                 ([(72, 82), (80, 90), (52, 130), (38, 123), (52, 104)], '#a99bee', -.007)):
        add_hair(c, [D.slab(near(corners), dome, skirt=.17, lift=lift)], paint)
    # Black ribbons that stand up like brows, cut off at a slant.
    for corners, joint in (([(66, 80), (55, 60), (50, 33), (70, 24), (98, 15), (86, 38), (84, 74)], 'spring_ear_right'), ([(126, 76), (140, 47), (165, 19), (181, 27), (196, 46), (164, 60), (142, 88)], 'spring_ear_left')):
        c.add(D.slab(corners, lambda q: np.full(len(q), -.01), skirt=.030, rings=2), BLACK, joint, CLOTH)

    w.neck(c, SKINTONE)
    hoodie = w.Body([(.210, .138, .114, 0), (.26, .150, .124, 0), (.34, .144, .118, 0), (.42, .130, .106, 0), (.480, .108, .092, 0), (.520, .080, .076, 0)])
    w.top(c, BROWN, .222, .515, 0, body=hoodie)
    w.ring(c, hoodie, .224, BROWN_DEEP, .013, .002)
    pocket = np.array([(-.104, .252), (.104, .252), (.112, .310), (.088, .398), (-.088, .398), (-.112, .310)])
    pocket = faces.spline(np.vstack([pocket, pocket[:1]]), 31)[:-1]
    w.badge(c, pocket, '#6b360a', w.front_of(hoodie, 0), .012, rings=3)
    w.collar(c, BROWN, spread=.092, drop=.470, stand=.538, thick=.028, back=.090)
    w.sleeve(c, BROWN, radii=(.046, .056, .066, .072, .062), end=.300, cuff=BROWN_DEEP, cuff_radius=.056)
    w.mitts(c, SKINTONE, .9)
    w.bare_legs(c, SKINTONE, high=.222, radii=(.046, .042, .037, .035))
    w.trousers(c, BLACK, low=.200, waist=.27, radii=(.058, .060, .062, .062), grow=-.004)
    w.shoes(c, RED, '#241c26', shaft=.008, shaft_radius=.056, trim='#c21c22', width=.068, length=.092, height=.050, splay=26, apart=.014, reach=0)
    c.lower_head(.020)
    return c
