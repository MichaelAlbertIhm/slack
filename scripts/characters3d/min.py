"""Min: a cloud of dark curls, teal glasses and a flight jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import ball, unit, wrap
from hair import Scalp
from model import Character
from trace import Trace, add_locks

SKINTONE, HAIR, SHADE, LIGHT, INK = '#c6865d', '#5f4136', '#4f352c', '#775142', '#35211a'
TEAL, TEAL_DEEP, CREAM, GOLD, CHAR = '#37707a', '#27525c', '#fbe6cd', '#e8a838', '#4a403d'


def hair(c):
    """Loose curls: every lock turns most of a circle before it runs out."""
    s = Scalp(center=(0, .820, -.016), radii=(.205, .215, .205))
    locks = [s.cap(front=30, side=2, back=-40, grow=.014)]
    # A mound under the crown, or the sky shows through the raised curls when the head tips forward.
    locks.append(wrap(ball((0, .940, -.024), (.205, .160, .200)), (0, .940, -.024), 28, 14, .3))

    # Round curls all over the sides and the back, each with an outline of its own.
    curls, shines = [], []
    for r, (elevation, count, turn, size) in enumerate([(64, 3, 128, .092), (36, 6, 76, .092), (6, 7, 70, .090), (-24, 5, 96, .088), (-52, 4, 124, .080)]):
        for i in range(count):
            azimuth = turn + i * (360 - 2 * turn) / (count - 1)
            at = s.surface(s.direction(azimuth, elevation + 5 * (i % 2))[None], np.array([-.012]))[0]
            size_ = size * (1 + .07 * ((i * 5 + r) % 3 - 1))
            curls.append(wrap(ball(at, (size_, size_ * .96, size_)), at, 10, 6, .2))
            out = (at - s.center) / np.linalg.norm(at - s.center)
            up = np.array([0, 1, 0]) - out * out[1]
            side = np.cross(up, out)
            k = np.radians(np.linspace(35, 145, 5))
            path = at + size_ * 1.02 * unit(out * .80 + (np.cos(k)[:, None] * side + np.sin(k)[:, None] * up) * .60)
            shines.append(w._crease(path, unit(path - at), .0052))
    d = Trace(s, middle=20)
    bump = dict(root=.6, belly=.5, point=3.2, thick=2.2, count=11)
    under = [d.lock([(34, 20), (36, 24), (36, 29)], 5, back=.12, **bump)]
    # The outline is a row of blunt tufts.
    over = [d.lock(line, width, back=.02, **bump) for line, width in (
        ([(13, 11), (7, 9.5), (4, 9)], 7), ([(10, 16), (4, 16.5), (-1.5, 17)], 7), ([(9, 19), (4, 21), (.5, 27)], 7), ([(14, 11), (10, 7), (7.5, 4)], 6),
        ([(15, 9), (15, 4), (18, .5)], 7), ([(20, 9), (20.5, 3), (24.5, -.5)], 7.5), ([(25, 9), (28, 4), (32, 4)], 7), ([(28, 11), (32.5, 8), (35.5, 10)], 7),
        ([(29, 14), (35, 12.5), (40, 13)], 7), ([(30, 18), (36, 18), (39, 20)], 7), ([(30, 21), (36, 21.5), (41, 23)], 7), ([(31, 21), (36, 25), (38.5, 29.5)], 6))]
    # Crown and fringe: short turns that leave the left temple free.
    over += [d.lock(line, width, lift=(.004, .034, .020), **bump) for line, width in (
        ([(20, 9), (14, 7.5), (9, 11)], 7.5), ([(21, 9), (27, 7.5), (32, 12)], 7.5), ([(13, 11), (8, 14), (7.5, 21.5)], 7), ([(17, 9), (12, 13), (10.5, 18.5)], 7),
        ([(18, 9), (15, 12), (14.5, 16)], 5), ([(20.5, 8), (19.5, 10.5), (19, 12.5)], 5), ([(23, 9), (23.5, 13), (23, 13)], 5), ([(24, 9), (28.5, 13), (28, 21)], 6.5), ([(27, 10), (32, 17), (29.5, 25)], 7))]
    light = [d.lock(line, 2, thick=1, lift=(.036, .046, .040)) for line in ([(12.5, 9), (10.5, 11), (10, 14)], [(17.5, 5.5), (16, 7), (16, 10)], [(26, 11), (28, 13), (28, 17)], [(33, 13), (34.5, 14.5), (34.5, 17)])]
    add_locks(c, [(SHADE, under + locks), (HAIR, curls + over)], [(LIGHT, light + shines)])


def build():
    c = Character('min')
    c.spare = 1.3
    c.build = rig.Build(head=1.055, width=1.02, depth=.92, torso=.94, sleeve=1.13, arm=1.04, hand=1.25, leg=.80, thigh=1.04, foot=0.77)
    canvas = faces.human_head(c, SKINTONE, blush='#d9694e', ears=True, width=.88)
    faces.human_eyes(canvas, ('#2c1a16', '#33201a', '#4a2e22'), INK, center=(.072, .730), half=(.023, .044), iris_half=(.045, .056), look=0,
                     pupil=None, white=None, lash_weight=.45, flick=0, shine=.55)
    faces.brows(canvas, '#4a2f28', thickness=.034, center=(.080, .842), width=.046)
    faces.human_mouth(canvas, line=INK, inside='#5d241f', tongue='#e0766c', y=.654, width=.036, always_open=1.0, drop=.052)
    faces.glasses(c, canvas.depth, '#4a8a90', center=(.082, .728), half=(.066, .062), power=4.0, wire=.0085)
    hair(c)
    w.neck(c, SKINTONE)
    w.top(c, CREAM)
    w.trousers(c, CHAR, low=.056, radii=(.064, .061, .061, .062), cuff='#5b545e')
    w.shoes(c, '#f4e6d6', '#fffaf2', toe_cap='#ffffff', welt=False)
    w.mitts(c, SKINTONE, 1.06)
    jacket = w.Body([(.250, .138, .112, 0), (.31, .143, .114, 0), (.40, .133, .105, 0), (.465, .114, .092, 0), (.505, .080, .072, 0), (.522, .060, .060, 0)])
    c.add(jacket.coat(.272, .508, .012, .014), TEAL, rig.garment)
    c.add(jacket.coat(.250, .280, .013, .018, count=4, grow=.002), TEAL_DEEP, rig.garment)
    front = w.front_of(jacket, .004)
    w.badge(c, w.rectangle(0, .378, .0115, .126, .1, 16), CREAM, front, .006)
    # Shoulder patches are part of the sleeve, so they bend with it.
    w.sleeve(c, w.bands(TEAL, (.15, CREAM), (.44, TEAL)), radii=(.042, .049, .055, .059, .057), borders=(.15, .44), cuff=TEAL_DEEP, cuff_radius=.060)
    w.collar(c, TEAL_DEEP, spread=.076, thick=.018, drop=.478)
    top = w.front_of(jacket, .007)
    w.folds(c, '#1f434b', top, [[(s * .126, .455), (s * .106, .440), (s * .098, .400)] for s in (1, -1)] + [[(s * .118, .392), (s * .088, .388), (s * .054, .392)] for s in (1, -1)])
    w.limb_folds(c, '#1f434b', (.042, .049, .055, .059, .057), [(.165, -20, 75, .025), (.200, -65, 15, -.02), (.235, 15, 85, .015)])
    w.worn_legs(c, '#2f2826', (.064, .061, .061, .062), .056)
    back = w.back_of(jacket, .007)
    w.badge(c, w.rectangle(0, .425, .094, .0045, .2, 24), TEAL_DEEP, back, .003, side=-1)
    u = np.linspace(-1, 1, 14)
    moon = np.r_[np.c_[.050 * u, .345 + .022 * u ** 2], np.c_[.050 * u, .345 - .024 + .046 * u ** 2][::-1]]
    w.badge(c, moon, GOLD, back, .006, side=-1)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .084, .338, .030, .030, .3), '#55857f', top, .006)
    wing = np.array([(0, .012), (.012, .010), (.036, .018), (.030, .004), (.016, -.008), (0, -.014)])
    outline = np.vstack([wing, wing[-2:0:-1] * [-1, 1]]) + [.080, .425]
    w.badge(c, outline, GOLD, top, .009)
    c.lower_head(.018)
    return c
