"""Haru: a painter with a black bob, a red beret and brushes in the bib."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import ball, blend, both, rotation, spline, tube, wrap
from hair import Scalp
from model import Character
from trace import Mantle, Trace, add_locks, add_mantle

SKINTONE, HAIR, SHADE, LIGHT, INK = '#fdd3b4', '#4a4255', '#332c3d', '#6d6480', '#2a1b1f'
RED, RED_DEEP, DRESS, DRESS_DEEP, SHIRT, SHIRT_DEEP, TIGHTS, SHOE = '#d24a45', '#99303a', '#5676ad', '#36507f', '#fff0dc', '#d3b799', '#4b4150', '#a8573c'
YELLOW, PINK, MINT = '#f0b040', '#e8705f', '#7fc0a0'


def hair(c):
    s = Scalp(center=(0, .818, -.008), radii=(.206, .232, .208), whorl=(180, 78))
    d = Trace(s, middle=20, chin=38.5, yaw=0)
    # Blunt locks: a straight fringe, and two sides that stop at the chin.
    blunt = dict(root=.6, belly=.4, point=9, count=12)
    fringe = [d.lock([(20, 7), (20, 14), (20, 22.6)], 6.2, lift=(0, .026, .022), **blunt)]
    fringe += [both(d.lock(line, wide, lift=(0, .025, .020), **blunt)) for line, wide in (([(22, 7), (25, 13), (25.4, 23)], 6), ([(23, 7), (29, 12.5), (30.6, 22.4)], 6))]
    # A lock at the temple closes the gap that opens between them from the side.
    fringe += [both(d.lock([(24, 8), (31.5, 13), (33.8, 23)], 6, back=.012, lift=(0, .016, .014), **blunt))]
    sides = [both(d.lock([(24, 7), (33, 14), (35.4, 25), (35, 37.4)], 5.6, back=.030, lift=(0, .016, .012, .008), **blunt))]
    light = [both(d.lock(line, 1.8, thick=1, lift=(.030, .040, .036))) for line in ([(23.5, 15.4), (26.5, 14.8), (29, 15.6)],)]
    creases = [both(d.lock(line, 1.3, thick=1, lift=(.026, .038, .034), root=.7)) for line in ([(21.6, 14), (22.6, 18), (22.8, 22)], [(26.5, 14.5), (28, 18), (28.2, 22)])]
    add_mantle(c, Mantle([(50, 37.2), (70, 37.6), (91, 38), (113, 38.6), (135, 39), (158, 39.2), (180, 39.2), (202, 39.2), (225, 39), (247, 38.6), (269, 38), (290, 37.6), (310, 37.2)],
                         top=4.6, wide=(25, 17.0, 14.5, 16.6), low=(39, .99), front=12, side=22, notch=.9, groove=.030, flick=-.004), HAIR, SHADE)
    add_locks(c, [(HAIR, fringe + sides)], [(LIGHT, light), (SHADE, creases)])


def beret(c):
    lump = blend(ball((.012, .960, .002), (.226, .060, .228)), (ball((.048, 1.010, -.010), (.216, .074, .214)), .05))
    c.add(wrap(lump, (.036, .990, -.016), 40, 24), RED, 'head')
    c.add(tube([(.045, 1.070, -.020), (.050, 1.100, -.020), (.066, 1.122, -.020)], [.013, .012, .012], 10, 6), RED, 'head')
    # The band shows at the back only; in front the fringe covers it.
    a = np.radians(np.linspace(82, 278, 26))
    r = .212 - .040 * np.abs(np.linspace(-1, 1, 26)) ** 8       # both ends sink into the hair
    band = tube(np.c_[r * np.sin(a), np.zeros(26), r * np.cos(a)], [.013, .015, .013], 8, 26, up=(0, 1, 0))
    c.add(band.turned(rotation((0, 0, 1), -5)).moved((.004, .926, -.010)), RED_DEEP, 'head')


def build():
    c = Character('haru')
    c.ink = INK
    c.build = rig.Build(head=1.05, width=.95, depth=.90, torso=.92, sleeve=1.12, arm=1.05, hand=1.16, leg=.80, thigh=.98, foot=.76)
    canvas = faces.human_head(c, SKINTONE, width=.90, crown=.880)
    faces.human_eyes(canvas, ('#3a2119', '#5e3a2c', '#a06a44'), INK, center=(.086, .728), half=(.045, .055), iris_half=(.035, .054), look=-.010,
                     pupil='#2a1510', lash_weight=1.4, flick=.7, white=('#ffffff', '#ead8d4'))
    faces.brows(canvas, SHADE, center=(.080, .836), width=.026, thickness=.010)
    faces.human_mouth(canvas, line='#a34a42', y=.640, width=.024, curve=.011, thick=.0070)
    hair(c)
    beret(c)
    w.neck(c, SKINTONE)
    w.top(c, SHIRT, grow=.004)
    w.collar(c, SHIRT, spread=.076, thick=.016)
    radii = (.044, .056, .064, .064, .054)
    w.sleeve(c, SHIRT, end=.280, radii=radii, cuff=SHIRT_DEEP, cuff_radius=.052, cuff_length=.018)
    w.worn_sleeve(c, SHIRT_DEEP, radii, .265)
    w.mitts(c, SKINTONE, 1.06)
    # A pinafore dress with a bib and crossed straps.
    dress = w.Body([(.176, .186, .154, 0), (.23, .164, .134, 0), (.29, .144, .116, 0), (.345, .128, .102, 0), (.39, .122, .097, 0)])
    w.top(c, DRESS, .182, .366, 0, body=dress)
    w.ring(c, dress, .190, DRESS_DEEP, .006, .004)
    w.ring(c, dress, .356, DRESS_DEEP, .009, .005)
    chest, front, behind = w.front_of(w.TRUNK, .008), w.front_of(dress, 0), w.back_of(dress, 0)
    w.badge(c, w.rectangle(0, .412, .074, .060, .25), DRESS, chest, .010, rings=3)
    for side in (1, -1):
        path = np.c_[side * np.array([.058, .062, .052, .006, -.052]), [.455, .492, .516, .490, .362], [.096, .066, .010, -.074, -.106]]
        c.add(tube(path, [.0125, .0125], 8, 14, squash=.6), DRESS, 'chest')
        w.badge(c, faces.oval((side * .054, .452), (.009, .009), 10), YELLOW, chest, .021)
        loop_ = spline([(0, .350), (.030, .376), (.062, .372), (.058, .342), (.030, .334), (0, .350)], 21)[:-1]
        w.badge(c, np.array([(.002, .346), (.016, .342), (.044, .276), (.022, .270)]) * [side, 1], DRESS_DEEP, behind, .007, side=-1)
        w.badge(c, loop_ * [side, 1], DRESS_DEEP, behind, .012, side=-1)
    w.badge(c, w.rectangle(0, .352, .013, .014, .4), DRESS, behind, .017, side=-1)
    # The pocket, paint on the cloth and two brushes in the bib.
    w.badge(c, w.rectangle(0, .280, .062, .036, .25), DRESS, front, .010, rings=3)
    w.badge(c, w.rectangle(0, .309, .064, .008, .4), DRESS_DEEP, front, .015)
    for x, y, r, paint, lift in ((-.028, .286, .016, YELLOW, .014), (.012, .276, .015, PINK, .014), (.106, .226, .014, SHIRT, .005), (-.102, .244, .012, MINT, .005), (.086, .250, .008, PINK, .005)):
        w.badge(c, faces.oval((x, y), (r, r * .85), 14), paint, front, lift)
    w.badge(c, w.rectangle(.010, .400, .034, .026, .3), DRESS_DEEP, chest, .015)
    z = float(chest(np.array([[.010, .420]]))[0]) + .026
    for x, top, tip in ((-.004, .474, PINK), (.024, .462, YELLOW)):
        c.add(tube([(x, .400, z), (x, top, z)], [.0060, .0060], 8, 5), '#e0b27c', 'chest')
        c.add(tube([(x, top, z), (x, top + .020, z)], [.0100, .0060], 8, 4), tip, 'chest')
    w.folds(c, DRESS_DEEP, w.front_of(dress, .003), [[(s * .084, .330), (s * .098, .270), (s * .118, .200)] for s in (1, -1)])
    w.trousers(c, TIGHTS, low=.030, waist=.29, radii=(.054, .051, .046, .044), grow=-.004)
    w.shoes(c, SHOE, '#5c2c20', shaft=.0, shaft_radius=.050)
    c.lower_head(.016)
    return c
