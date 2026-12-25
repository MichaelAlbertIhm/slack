"""Jin: silver pompadour, round spectacles and a burgundy waistcoat."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import both, strand, tube
from hair import Scalp
from model import HAIR, Character
from trace import Mantle, Trace, add_locks, add_mantle

SKINTONE, SILVER, SHADE, LINE, BROW, INK = '#fcca9f', '#e5d2ca', '#bfaca4', '#96827d', '#6b5752', '#35221c'
WINE, WINE_DEEP, CREAM, GOLD, CHAR = '#6a3845', '#472530', '#fbe9d2', '#e8a838', '#4a413e'


def hair(c):
    s = Scalp(center=(0, .818, -.014), radii=(.215, .226, .215))
    d = Trace(s, middle=20)
    wave = dict(root=.55, belly=.45, point=2.4)
    under = [
        d.lock([(30, 20), (34, 22.5), (37.5, 26)], 6, back=.07, **wave), d.lock([(28.5, 17), (30, 20), (30, 24)], 3, back=.02, **wave),
        # The hollow of the front wave.
        d.lock([(17, 13), (12, 10), (7.5, 13), (6.5, 19)], 7.5, lift=(.004, .020, .010), **wave)]
    over = [
        # Swept back over the ear in points that turn up.
        d.lock([(26, 20), (32, 21.5), (36, 23), (39.5, 25)], 7.5, back=.03, **wave), d.lock([(25.5, 16.5), (31, 16.5), (36, 18), (39.6, 20.8)], 7.8, back=.02, **wave),
        d.lock([(25, 14), (30, 10.5), (35, 12.5), (39.6, 16.4)], 8.4, lift=(.0, .030, .020), **wave),
        # Lobes over the crown.
        d.lock([(24.5, 14), (26.5, 7), (31, 5.5), (35, 9)], 6.5, lift=(.0, .030, .020), **wave), d.lock([(21, 14), (21.5, 6), (25, 2.6), (30, 5)], 7, lift=(.0, .034, .024), **wave),
        d.lock([(17, 15), (15.5, 6), (18, .0), (25, 1.5)], 8.5, lift=(.0, .050, .030), **wave),
        # The front wave rolls to the viewer's left and kicks out over the temple.
        d.lock([(20, 12.5), (16, 5), (8, 4), (3.6, 10), (4.2, 17), (-1.6, 22)], 8, thick=3.2, lift=(.006, .050, .030), root=.6, belly=.4, point=2.6, count=20)]
    # Creases of the comb.
    lines = [d.lock(line, 1.8, thick=1, lift=(.038, .055, .042), root=.7) for line in (
        [(18.4, 13), (18, 8), (15.5, 5)], [(23.4, 12.5), (23.5, 8), (24.5, 4)], [(26, 13), (29, 9.5), (33.5, 9.3)], [(28, 15.5), (32, 14.2), (37, 16)], [(28, 19), (33, 19), (38, 21)], [(29, 23), (33, 23), (37, 25.5)])]
    over += [s.lock(a, e, .078, .024, lift=.022, puff=.014, flick=.02, start=(a + 20, 60), count=11) for a, e in ((246, -18), (270, 0), (290, 12))]
    add_mantle(c, Mantle([(80, 24), (104, 29), (128, 32.5), (153, 34), (180, 34.5), (207, 34), (232, 32.5), (256, 29), (280, 24)],
                         top=2.6, wide=(18, 16, 13.5, 17), low=(35, .74), side=20, notch=2.2, groove=.045), SILVER, SHADE)
    add_locks(c, [(SHADE, under), (SILVER, over)], [(LINE, lines)])


def build():
    c = Character('jin')
    c.build = rig.Build(head=1.045, width=.98, depth=.94, torso=.96, sleeve=1.10, arm=1.04, hand=1.2, leg=.82, thigh=1.02, foot=0.78)
    canvas = faces.human_head(c, SKINTONE, ears=True, width=.88, crown=.940)
    faces.human_eyes(canvas, ('#2c1e1a', '#33231e', '#4a332a'), INK, center=(.074, .742), half=(.026, .042), iris_half=(.045, .056), look=0,
                     pupil=None, white=None, lash_weight=.5, flick=0, shine=.55)
    faces.brows(canvas, BROW, thickness=.036, center=(.080, .846), width=.046)
    faces.human_mouth(canvas, line=INK, y=.612, width=.024)
    faces.glasses(c, canvas.depth, INK, center=(.078, .736), half=(.065, .070), wire=.0070)
    # A full moustache curling up at the ends.
    z = float(canvas.depth(np.array([[0., .652]]))[0])
    c.add(both(strand([(-.006, .660, z), (.034, .658, z + .010), (.072, .640, z - .004), (.112, .660, z - .036)], [.014, .028, .022, 0],
                      [.016, .024, .018, 0], (0, .66, -.1), 10)), SILVER, 'head', HAIR)
    hair(c)
    w.neck(c, SKINTONE)
    w.top(c, CREAM, grow=.002)
    vest = w.Body([(.250, .130, .104, 0), (.31, .131, .104, 0), (.40, .121, .097, 0), (.465, .105, .087, 0), (.500, .080, .072, 0), (.520, .060, .060, 0)])
    # The waistcoat opens in a V over the shirt.
    c.add(vest.coat(.262, .500, lambda y: .003 + .052 * np.clip((y - .415) / .085, 0, 1), .013), WINE, w.rig.garment)
    front = w.front_of(vest, .006)
    w.folds(c, WINE_DEEP, w.front_of(vest, .013), [[(s * .092, .430), (s * .080, .390), (s * .082, .345)] for s in (1, -1)] + [[(s * .050, .292), (s * .080, .300), (s * .108, .296)] for s in (1, -1)])
    w.worn_sleeve(c, '#cfb393', (.040, .050, .058, .062, .060), .280)
    w.worn_legs(c, '#2e2725', (.063, .060, .061, .063), .050)
    # The cinch strap and buckle at the back of the waistcoat.
    back = w.back_of(vest, .006)
    w.badge(c, w.rectangle(0, .318, .088, .0095, .2, 24), WINE_DEEP, back, .005, side=-1)
    w.badge(c, w.rectangle(0, .318, .017, .017, .3, 20), GOLD, back, .009, side=-1)
    w.badge(c, w.rectangle(0, .318, .009, .009, .3, 16), WINE_DEEP, back, .012, side=-1)
    for y in (.300, .340, .380):
        w.badge(c, faces.oval((.014, y), (.0065, .0065), 10), GOLD, front, .008)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .078, .322, .026, .006, .4), WINE_DEEP, front, .005)
    # A wine tie: a small knot, and a blade that runs into the waistcoat.
    shirt = w.front_of(w.TRUNK, .002)
    w.badge(c, np.array([(-.009, .478), (.009, .478), (.019, .434), (0, .408), (-.019, .434)]), WINE_DEEP, shirt, .011, rings=1)
    w.badge(c, np.array([(-.017, .497), (.017, .497), (.011, .474), (-.011, .474)]), WINE_DEEP, shirt, .018, rings=1)
    # A watch chain looping to the pocket.
    x = np.linspace(.014, .092, 9)
    y = .345 - .078 * np.sin(np.linspace(0, np.pi, 9)) - .030 * np.linspace(0, 1, 9)
    c.add(tube(np.c_[x, y, front(np.c_[x, y]) + .006], [.0085, .0085], 7, 16), GOLD, w.rig.garment)
    w.sleeve(c, CREAM, radii=(.040, .050, .058, .062, .060), end=.280, cuff='#ecd8c0', cuff_radius=.061, cuff_length=.028)
    w.forearm(c, SKINTONE, start=.20)
    w.mitts(c, SKINTONE, 1.06)
    w.trousers(c, CHAR, low=.050, radii=(.063, .060, .061, .063))
    w.shoes(c, '#6d3f45', '#3b2226', welt=False)
    c.lower_head(.018)
    return c
