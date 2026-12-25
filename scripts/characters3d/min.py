"""Min: a cloud of dark curls, teal glasses and a flight jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import ball, strand, wrap
from hair import Scalp
from model import Character
from trace import Trace, add_locks

SKINTONE, HAIR, SHADE, LIGHT, INK = '#c6865d', '#5f4136', '#442d26', '#775142', '#35211a'
TEAL, TEAL_DEEP, CREAM, GOLD, CHAR = '#37707a', '#27525c', '#fbe6cd', '#e8a838', '#4a403d'


def hair(c):
    """Loose curls: every lock turns most of a circle before it runs out."""
    s = Scalp(center=(0, .820, -.016), radii=(.205, .215, .205))
    locks = [s.cap(front=30, side=2, back=-40, grow=.014)]
    # A mound under the crown, or the sky shows through the raised curls when the head tips forward.
    locks.append(wrap(ball((0, .940, -.024), (.205, .160, .200)), (0, .940, -.024), 28, 14, .3))

    def ringlet(azimuth, elevation, size, turn, start, lift=.018, sweep=235):
        """A fat curl lying on the scalp. turn is its direction, start its first angle."""
        d = s.direction(azimuth, elevation)
        across = np.cross([0, 1, 0], d) / np.linalg.norm(np.cross([0, 1, 0], d))
        upward = np.cross(d, across)
        k = np.linspace(0, 1, 8)
        angle = np.radians(start + turn * sweep * k)
        reach = size * (.78 + .45 * k)[:, None]
        flat = d + (np.cos(angle)[:, None] * across + np.sin(angle)[:, None] * upward) * reach / .235
        path = s.surface(flat, lift + .030 * np.sin(np.pi * k) + .020 * k)
        return strand(path, size * np.array([.25, .72, .88, .90, .84, .70, .44, 0]), size * np.array([.20, .55, .68, .70, .64, .50, .30, 0]),
                      s.center, 11, soften=(s.center, .25))
    rows = [(76, 3, 40, .076, .016), (52, 8, 10, .072, .028), (28, 11, 24, .068, .022), (4, 12, 0, .068, .014), (-20, 11, 18, .064, .006)]
    for r, (elevation, count, turn, size, lift) in enumerate(rows):
        for i in range(count):
            azimuth = turn + i * 360 / count
            front = np.cos(np.radians(azimuth))
            if np.cos(np.radians(azimuth - 10)) > (.10 if elevation < 40 else .5):
                continue
            side = 1 if (i + r) % 2 else -1
            locks.append(ringlet(azimuth, elevation + 4 * (i % 2), size * (1 + .10 * ((i * 7 + r) % 3 - 1)), side, 90 + side * (20 + 35 * (i % 3)), lift))
    d = Trace(s, middle=20)
    bump = dict(root=.6, belly=.5, point=3.2, thick=2.2)
    under = [d.lock([(34, 25), (36, 30), (35, 36)], 5, back=.12, **bump), d.lock([(27, 33), (28, 36), (30, 38.5)], 4.5, back=.10, **bump)]
    # The outline is a row of blunt tufts.
    over = [d.lock(line, width, back=.02, **bump) for line, width in (
        ([(12, 12), (6, 10), (1.5, 6)], 6), ([(10, 16), (4, 16.5), (-1.5, 17)], 7), ([(9, 19), (4, 21), (.5, 27)], 7), ([(14, 11), (10, 7), (7.5, 4)], 6),
        ([(15, 9), (15, 4), (18, .5)], 7), ([(20, 9), (20.5, 3), (24.5, -.5)], 7.5), ([(25, 9), (28, 4), (32, 4)], 7), ([(28, 11), (32.5, 8), (35.5, 10)], 7),
        ([(29, 14), (35, 12.5), (40, 13)], 7), ([(30, 18), (36, 18), (39, 20)], 7), ([(30, 21), (36, 21.5), (41, 23)], 7), ([(31, 21), (36, 25), (38.5, 29.5)], 6))]
    # Crown and fringe: short turns that leave the left temple free.
    over += [d.lock(line, width, lift=(.004, .034, .020), **bump) for line, width in (
        ([(20, 9), (14, 7.5), (9, 11)], 7.5), ([(21, 9), (27, 7.5), (32, 12)], 7.5), ([(13, 11), (8, 14), (7.5, 21.5)], 7), ([(17, 9), (12, 13), (10.5, 18.5)], 7),
        ([(18, 10), (15.5, 14), (15.5, 17)], 5.5), ([(20.5, 9), (19.5, 12), (20.5, 13)], 5.5), ([(23, 9), (23.5, 13), (23, 13)], 5), ([(24, 9), (28.5, 13), (27.5, 19)], 6.5), ([(27, 10), (32, 17), (29.5, 25)], 7))]
    light = [d.lock(line, 2, thick=1, lift=(.036, .046, .040)) for line in ([(12.5, 9), (10.5, 11), (10, 14)], [(17.5, 5.5), (16, 7), (16, 10)], [(26, 11), (28, 13), (28, 17)], [(33, 13), (34.5, 14.5), (34.5, 17)])]
    add_locks(c, [(SHADE, locks + under), (HAIR, over)], [(LIGHT, light)])


def build():
    c = Character('min')
    c.build = rig.Build(head=1.02, width=1.2, depth=1.10, torso=.94, sleeve=1.2, arm=.94, hand=1.25, leg=.78, thigh=1.12, foot=1.0)
    canvas = faces.human_head(c, SKINTONE, blush='#d9694e', ears=True, width=.94)
    faces.human_eyes(canvas, ('#2c1a16', '#33201a', '#4a2e22'), INK, center=(.072, .730), half=(.023, .044), iris_half=(.045, .056), look=0,
                     pupil=None, white=None, lash_weight=.45, flick=0, shine=.55)
    faces.brows(canvas, '#4a2f28', thickness=.034, center=(.080, .842), width=.046)
    faces.human_mouth(canvas, line=INK, inside='#5d241f', tongue='#e0766c', y=.640, width=.034, always_open=1.0)
    faces.glasses(c, canvas.depth, '#4a8a90', center=(.080, .728), half=(.062, .058), power=4.0, wire=.0085)
    hair(c)
    w.neck(c, SKINTONE)
    w.top(c, CREAM)
    w.trousers(c, CHAR, low=.076, radii=(.064, .061, .060, .059), cuff='#5b545e')
    w.shoes(c, '#f4e6d6', '#fffaf2', toe_cap='#ffffff', welt=False)
    w.mitts(c, SKINTONE, 1.06)
    jacket = w.Body([(.250, .138, .112, 0), (.31, .143, .114, 0), (.40, .133, .105, 0), (.465, .114, .092, 0), (.505, .080, .072, 0), (.522, .060, .060, 0)])
    c.add(jacket.coat(.272, .508, .012, .014), TEAL, rig.garment)
    c.add(jacket.coat(.250, .280, .013, .018, count=4, grow=.002), TEAL_DEEP, rig.garment)
    front = w.front_of(jacket, .004)
    w.badge(c, w.rectangle(0, .378, .0115, .126, .1, 16), CREAM, front, .006)
    # Shoulder patches are part of the sleeve, so they bend with it.
    w.sleeve(c, w.bands(TEAL, (.13, CREAM), (.33, TEAL)), radii=(.050, .059, .060, .058, .052), borders=(.13, .33), cuff=TEAL_DEEP, cuff_radius=.055)
    w.collar(c, TEAL_DEEP, spread=.076, thick=.018, drop=.478)
    top = w.front_of(jacket, .007)
    back = w.back_of(jacket, .007)
    w.badge(c, w.rectangle(0, .425, .094, .0045, .2, 24), TEAL_DEEP, back, .003, side=-1)
    u = np.linspace(-1, 1, 14)
    moon = np.r_[np.c_[.050 * u, .345 + .022 * u ** 2], np.c_[.050 * u, .345 - .024 + .046 * u ** 2][::-1]]
    w.badge(c, moon, GOLD, back, .006, side=-1)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .084, .335, .027, .026, .3), TEAL_DEEP, top, .006)
    wing = np.array([(0, .012), (.012, .010), (.036, .018), (.030, .004), (.016, -.008), (0, -.014)])
    outline = np.vstack([wing, wing[-2:0:-1] * [-1, 1]]) + [.080, .425]
    w.badge(c, outline, GOLD, top, .009)
    c.lower_head(.018)
    return c
