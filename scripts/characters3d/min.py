"""Min: a cloud of dark curls, teal glasses and a flight jacket."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import ball, wrap
from hair import Scalp, add_hair
from model import Character
from paint import color, mix

SKINTONE, HAIR, HAIR_DEEP = '#bd7a50', '#5b3a33', '#482c28'
TEAL, TEAL_DEEP, CREAM, GOLD, CHAR = '#3f8089', '#2f646d', '#fff0dc', '#f2b23c', '#4a444c'


def hair(c):
    """Round curls packed over the scalp, larger towards the top."""
    s = Scalp(center=(0, .825, -.022), radii=(.226, .226, .216))
    curls = []
    rng = np.random.default_rng(7)
    rows = [(84, 1, 0, .100), (58, 5, 20, .100), (32, 9, 0, .088), (8, 9, 26, .082), (-12, 11, 0, .074), (-30, 10, 18, .066)]
    for elevation, count, turn, size in rows:
        for i in range(count):
            azimuth = turn + i * 360 / count + rng.uniform(-5, 5)
            front = np.cos(np.radians(azimuth))
            if (elevation < 0 and front > -.15) or (elevation < 20 and front > .55):
                continue
            d = s.direction(azimuth, elevation + rng.uniform(-3, 3))
            at = s.surface(d[None], np.array([.012]))[0]
            r = size * rng.uniform(.92, 1.08)
            curls.append((at, np.array([r, r * .88, r])))
    # Loose curls over the forehead.
    for x, y, r in ((-.150, .885, .060), (-.085, .918, .062), (-.012, .905, .058), (.060, .930, .060), (.128, .905, .058), (.185, .850, .050)):
        z = .235 - 1.9 * x * x - .35 * max(y - .88, 0)
        curls.append((np.array([x, y, z - .030]), np.array([r, r * .82, r * .72])))
    shapes = [ball(at, radii) for at, radii in curls]
    skull = ball(s.center, s.radii)
    forms = [s.cap(front=36, side=6, back=-26)]
    for i, (at, radii) in enumerate(curls):
        form = wrap(shapes[i], at, 15, 10, .2)
        # Leave out what is buried in the head or in the neighbouring curls.
        others = np.min([skull(form.v)] + [shape(form.v) for k, shape in enumerate(shapes) if k != i], axis=0)
        form.f = form.f[~np.all(others[form.f] < -.010, axis=1)]
        used, form.f = np.unique(form.f, return_inverse=True)
        form.f = form.f.reshape(-1, 3)
        form.v, form.n, form.s, form.a = form.v[used], form.n[used], form.s[used], form.a[used]
        forms.append(form)
    add_hair(c, forms, lambda f: mix(HAIR, HAIR_DEEP, np.clip((.86 - f.v[:, 1]) / .20, 0, .8)))


def build():
    c = Character('min')
    canvas = faces.human_head(c, SKINTONE, blush='#d9694e', ears=True)
    faces.human_eyes(canvas, ('#1c0f0e', '#3d211a', '#8a5030'), '#1f1210', half=(.036, .046), lash_weight=.75, flick=.1)
    faces.brows(canvas, '#3a231f', thickness=.017, center=(.094, .800))
    faces.human_mouth(canvas, line='#6e2a24', width=.024)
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
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .084, .335, .027, .026, .3), TEAL_DEEP, top, .006)
    wing = np.array([(0, .012), (.012, .010), (.036, .018), (.030, .004), (.016, -.008), (0, -.014)])
    outline = np.vstack([wing, wing[-2:0:-1] * [-1, 1]]) + [.080, .425]
    w.badge(c, outline, GOLD, top, .009)
    c.lower_head(.018)
    return c
