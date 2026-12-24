"""Min: a cloud of dark curls, teal glasses and a flight jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import ball, strand, wrap
from hair import Scalp, add_hair
from model import Character
from paint import color, mix

SKINTONE, HAIR, HAIR_DEEP = '#bd7a50', '#6d463b', '#4f302b'
TEAL, TEAL_DEEP, CREAM, GOLD, CHAR = '#3f8089', '#2f646d', '#fff0dc', '#f2b23c', '#4a444c'


def hair(c):
    """Loose curls: every lock turns most of a circle before it runs out."""
    s = Scalp(center=(0, .820, -.016), radii=(.234, .232, .226))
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
    rows = [(76, 3, 40, .076, .016), (52, 8, 10, .072, .028), (28, 11, 24, .068, .022), (4, 13, 0, .066, .014), (-20, 13, 18, .060, .006)]
    for r, (elevation, count, turn, size, lift) in enumerate(rows):
        for i in range(count):
            azimuth = turn + i * 360 / count
            front = np.cos(np.radians(azimuth))
            if (elevation < -10 and front > -.10) or (elevation < 10 and front > .15) or (elevation < 40 and front > .62):
                continue
            side = 1 if (i + r) % 2 else -1
            locks.append(ringlet(azimuth, elevation + 4 * (i % 2), size * (1 + .10 * ((i * 7 + r) % 3 - 1)), side, 90 + side * (20 + 35 * (i % 3)), lift))
    # The fringe falls over her right brow and leaves the other side of the forehead free.
    for azimuth, elevation, size, turn, start in ((-66, 0, .056, -1, 120), (-50, 8, .060, 1, 60), (-32, 10, .060, -1, 130), (-14, 17, .060, 1, 60), (4, 25, .058, -1, 120), (22, 32, .056, 1, 70),
                                                  (40, 28, .056, -1, 110), (56, 16, .056, 1, 60), (70, 2, .054, -1, 110)):
        locks.append(ringlet(azimuth, elevation, size, turn, start, .022))
    add_hair(c, locks, lambda f: mix(HAIR, HAIR_DEEP, np.clip((f.s - .45) / .55, 0, 1) * .85))


def build():
    c = Character('min')
    c.build = rig.Build(head=1.02, width=1.14, depth=1.10, torso=.94, sleeve=1.12, arm=.94, hand=1.12, leg=.78, thigh=1.12, foot=1.0)
    canvas = faces.human_head(c, SKINTONE, blush='#d9694e', ears=True)
    faces.human_eyes(canvas, ('#1c0f0e', '#3d211a', '#8a5030'), '#1f1210', half=(.036, .046), lash_weight=.75, flick=.1)
    faces.brows(canvas, '#3a231f', thickness=.022, center=(.094, .800))
    faces.human_mouth(canvas, line='#6e2a24', width=.026, always_open=.75)
    faces.glasses(c, canvas.depth, '#4fa7ad', half=(.060, .050), power=3.0, wire=.0068)
    hair(c)
    w.neck(c, SKINTONE)
    w.top(c, CREAM)
    w.trousers(c, CHAR, low=.076, radii=(.064, .061, .060, .059), cuff='#5b545e')
    w.shoes(c, '#f4e6d6', '#fffaf2', toe_cap='#ffffff', welt=False)
    w.hands(c, SKINTONE)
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
