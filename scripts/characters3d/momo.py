"""Momo: a sheep with a cloud of wool, a knitted jumper and a scarf."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import ball, blend, both, tube, unit, wrap
from model import FUR_BODY, Character

WOOL, WOOL_DEEP, FACE, DARK, HORN, INK = '#fdf0dc', '#cfb59c', '#8a675c', '#6b4c46', '#e3b566', '#33211f'
KNIT, KNIT_DEEP, CREAM, SCARF, SCARF_DEEP, TROUSER, SHOE = '#b9474f', '#7f2c38', '#fbe3c6', '#7f9468', '#566a48', '#5f6b52', '#6d4636'
MIDDLE = np.array([0, .838, -.022])
# Each bump of the wool: azimuth (0 in front, 90 at the figure's own left), elevation, distance, size.
BUMPS = ([(0, 88, .190, .092)] + [(a, 50, .186, .090) for a in (0, 58, 122, 180, 238, 302)]
         + [(a, 22, .188, .082) for a in (0, 38, 322)] + [(a, 10, .190, .086) for a in (76, 112, 148, 184, 220, 256, 292, 284 - 208)]
         + [(a, -28, .190, .084) for a in (78, 114, 150, 186, 222, 258, 282)] + [(a, -62, .200, .082) for a in (120, 160, 200, 240)])


def spot(azimuth, elevation, distance):
    a, e = np.radians(azimuth), np.radians(elevation)
    return MIDDLE + distance * np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])


def wool(c):
    lump = blend(ball(MIDDLE, (.200, .205, .195)), *[(ball(spot(a, e, d), (r, r, r)), .012) for a, e, d, r in BUMPS])
    c.add(wrap(lump, MIDDLE, 72, 46), WOOL, 'head', FUR_BODY)
    # A small curl drawn on some of the bumps.
    for a, e in ((0, 24), (40, 26), (320, 26), (58, 54), (302, 54), (76, 10), (284, 10), (112, 12), (148, 10), (184, 12), (220, 10), (256, 12),
                 (122, 52), (180, 54), (238, 52), (114, -26), (150, -28), (186, -26), (222, -28), (258, -26)):
        out = unit(spot(a, e, 1) - MIDDLE)
        side = unit(np.cross([0, 1, 0], out))
        up = np.cross(out, side)
        t = np.linspace(0, 1, 13)
        turn, size = 2 * np.pi * (.15 + 1.15 * t), .032 * (1 - .62 * t)
        flat = side * (size * np.cos(turn))[:, None] + up * (size * np.sin(turn))[:, None]
        near, far = np.zeros(13), np.full(13, .4)
        for _ in range(26):
            mid = (near + far) / 2
            inside = lump(MIDDLE + flat + out * mid[:, None]) < 0
            near, far = np.where(inside, mid, near), np.where(inside, far, mid)
        c.add(w._crease(MIDDLE + flat + out * (near + .003)[:, None], np.tile(out, (13, 1)), .0062), WOOL_DEEP, 'head', 'cloth_noline')


def zigzag(c, body, y, height, paint, count=22, width=.0075):
    """A knitted zigzag all round the jumper."""
    a = np.linspace(-np.pi, np.pi, count * 4 + 1)
    wave = np.abs((np.arange(len(a)) / 2) % 2 - 1) * 2 - 1
    path = body.points(y + wave * height, a, .003)
    out = unit(np.c_[path[:, 0], np.zeros(len(a)), path[:, 2]])
    c.add(w._crease(path, out, width), paint, rig.garment, w.FOLD)


def build():
    c = Character('momo', animals.ear_joints(.215, .800) + animals.tail_joints([(0, .27, -.08), (0, .28, -.12), (0, .29, -.16)]))
    c.ink = INK
    c.build = rig.Build(head=1.04, width=1.0, depth=.94, torso=.98, sleeve=1.12, arm=1.02, hand=1.16, leg=.78, thigh=1.04, foot=.80)
    canvas = animals.head(c, FACE, (.196, .190, .200), (.160, .104, .182), cheek=((.100, .700, .092), (.080, .072, .080), .05), center=(0, .785, .012))
    wool(c)
    faces.dot_eyes(canvas, (.088, .752), (.029, .046), rgb='#24130f')
    animals.nose(c, canvas, .703, (.020, .012, .011), '#e99a8c')
    faces.animal_mouth(canvas, .675, .024, stem=.012, line='#2c1714', height=.9)
    faces.cheeks(canvas, '#c9796b', (.142, .706), (.024, .013))

    def sway(p):
        return {'spring_ear_left': (p[:, 0] > 0) * 1.0, 'spring_ear_right': (p[:, 0] <= 0) * 1.0}
    ear = blend(ball((.268, .796, .012), (.074, .040, .030)), (ball((.310, .786, .012), (.038, .034, .024)), .03))
    c.add(both(wrap(ear, (.275, .794, .012), 18, 12, .2, axis=0)), FACE, sway, FUR_BODY)
    # Short horns that curl outwards.
    c.add(both(tube([(.088, .985, .050), (.100, 1.060, .060), (.158, 1.096, .066), (.212, 1.062, .072), (.200, 1.014, .080)], [.034, .034, .031, .025, .012], 14, 16)),
          HORN, 'head')

    w.neck(c, FACE, FUR_BODY)
    jumper = w.Body([(.222, .144, .116, 0), (.27, .146, .118, 0), (.34, .138, .110, 0), (.40, .128, .102, 0), (.465, .110, .090, 0), (.505, .078, .072, 0), (.522, .058, .058, 0)])
    w.top(c, KNIT, .228, .508, 0, body=jumper)
    w.ring(c, jumper, .236, KNIT_DEEP, .013, .004)
    zigzag(c, jumper, .318, .011, CREAM)
    radii = (.044, .054, .062, .066, .062)
    w.sleeve(c, KNIT, end=.275, radii=radii, cuff=CREAM, cuff_radius=.060, cuff_length=.024)
    w.worn_sleeve(c, KNIT_DEEP, radii, .262)
    w.mitts(c, DARK, material=FUR_BODY)
    w.trousers(c, TROUSER, low=.040, radii=(.064, .061, .058, .057), grow=0)
    w.worn_legs(c, '#3e4836', (.064, .061, .058, .057), .040)
    w.shoes(c, SHOE, '#3d251c', shaft=.004, shaft_radius=.053)
    # The scarf: one fat turn and an end that hangs in front.
    w.collar(c, SCARF, spread=.092, thick=.031, drop=.474, stand=.528, back=.088)
    c.add(tube([(-.070, .492, .078), (0, .478, .112), (.070, .492, .078)], [.024, .033, .024], 12, 10), SCARF, 'chest')
    front = w.front_of(jumper, .006)
    w.badge(c, w.rectangle(.066, .400, .027, .066, .25), SCARF, front, .018, rings=3)
    w.badge(c, w.rectangle(.066, .350, .028, .0075, .3), CREAM, front, .022)
    animals.tail(c, [(0, .27, -.080), (0, .275, -.120), (0, .28, -.150)], [.030, .054, .046], WOOL, count=8)
    c.lower_head(.045)
    return c
