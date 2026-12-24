"""Jin: silver pompadour, round spectacles and a burgundy waistcoat."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import both, strand, tube
from hair import Scalp, add_hair
from model import HAIR, Character
from paint import mix

SKINTONE, SILVER, SILVER_DEEP = '#ffcfa8', '#e6dcdc', '#bfb0b4'
WINE, WINE_DEEP, CREAM, GOLD, CHAR = '#74394f', '#562a3c', '#fff2e0', '#f2b840', '#4d464c'


def hair(c):
    s = Scalp(center=(0, .815, -.016), radii=(.240, .234, .236))
    calm = ((0, .82, 0), .4)
    locks = [s.cap(front=36, side=6, back=-34)]
    for a in (118, 142, 166, 194, 218, 242):
        locks.append(s.lock(a, -44, .064, .030, lift=.0, flick=.030))
    # Combed back from a side parting: every lock rises from the hairline and streams behind.
    def combed(points, width, depth, count=16):
        return strand(points, width * np.array([.10, .72, 1, .92, .62, 0]), depth * np.array([.2, .8, 1, .9, .6, 0]), (0, .80, 0), count, soften=calm)
    locks += [
        combed([(.020, .925, .205), (.030, 1.035, .165), (.040, 1.075, .060), (.040, 1.050, -.080), (.030, .960, -.190)], .082, .044),
        combed([(.055, .915, .200), (.110, 1.000, .150), (.150, 1.030, .030), (.150, .985, -.100), (.120, .890, -.190)], .076, .042),
        combed([(.115, .885, .185), (.180, .950, .115), (.215, .950, .000), (.215, .890, -.110), (.180, .790, -.195)], .072, .038),
        combed([(.170, .840, .145), (.222, .885, .070), (.248, .860, -.030), (.245, .780, -.120), (.215, .690, -.180)], .066, .034),
        combed([(-.030, .940, .195), (-.060, 1.045, .130), (-.070, 1.065, .020), (-.065, 1.010, -.120), (-.040, .900, -.210)], .080, .042),
        combed([(-.120, .960, .130), (-.160, 1.000, .060), (-.185, .960, -.050), (-.180, .870, -.150), (-.140, .770, -.215)], .076, .038)]
    # The largest one curls forward over the right temple.
    locks.append(strand([(.030, .915, .212), (-.030, 1.010, .222), (-.120, 1.030, .200), (-.205, .965, .165), (-.232, .865, .150), (-.200, .795, .165), (-.150, .800, .185)],
                        np.array([.010, .062, .080, .074, .054, .030, 0]), np.array([.010, .044, .056, .052, .040, .024, 0]), (-.02, .84, .04), 20, soften=calm))
    # The sides sweep past the ears and flick up behind them.
    for start, end, y in (((62, 8), (128, -34), .012), ((60, 24), (122, -10), .020)):
        for side in (1, -1):
            locks.append(s.lock(side * end[0], end[1], .066, .034, lift=.004, puff=y, flick=.055, start=(side * start[0], start[1]), belly=.4, soft=.5))
    add_hair(c, locks, lambda f: mix(SILVER, SILVER_DEEP, np.clip((f.s - .45) / .55, 0, 1) * .8))


def build():
    c = Character('jin')
    c.build = rig.Build(head=1.0, width=1.16, depth=1.18, torso=.98, sleeve=1.08, arm=.94, hand=1.08, leg=.80, thigh=1.10, foot=1.0)
    canvas = faces.human_head(c, SKINTONE, ears=True)
    faces.human_eyes(canvas, ('#241815', '#4a3026', '#8d6244'), '#33241f', half=(.030, .038), lash_weight=.7, flick=.1, center=(.092, .710))
    faces.brows(canvas, '#75676c', thickness=.022, center=(.094, .786), width=.036)
    faces.human_mouth(canvas, y=.612, width=.017)
    faces.glasses(c, canvas.depth, '#4a3a3a', half=(.056, .054), wire=.0048)
    # A full moustache curling up at the ends.
    z = float(canvas.depth(np.array([[0., .650]]))[0])
    c.add(both(strand([(-.004, .652, z - .004), (.026, .656, z + .002), (.058, .640, z - .008), (.086, .652, z - .030)], [.010, .017, .013, 0],
                      [.010, .014, .011, 0], (0, .66, -.1), 10)), SILVER, 'head', HAIR)
    hair(c)
    w.neck(c, SKINTONE)
    w.top(c, CREAM, grow=.002)
    vest = w.Body([(.250, .130, .104, 0), (.31, .131, .104, 0), (.40, .121, .097, 0), (.465, .105, .087, 0), (.500, .080, .072, 0), (.520, .060, .060, 0)])
    # The waistcoat opens in a V over the shirt.
    c.add(vest.coat(.262, .500, lambda y: .003 + .052 * np.clip((y - .415) / .085, 0, 1), .013), WINE, w.rig.garment)
    front = w.front_of(vest, .006)
    for y in (.300, .340, .380):
        w.badge(c, faces.oval((.014, y), (.0065, .0065), 10), GOLD, front, .008)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .078, .322, .026, .006, .4), WINE_DEEP, front, .005)
        w.badge(c, np.array([(0, 0), (.030, .012), (.028, -.012)]) * [side, 1] + [0, .487], WINE_DEEP, w.front_of(w.TRUNK, .002), .020, rings=1)
    # A watch chain looping to the pocket.
    x = np.linspace(.016, .080, 9)
    y = .338 - .040 * np.sin(np.linspace(0, np.pi, 9)) - .012 * np.linspace(0, 1, 9)
    c.add(tube(np.c_[x, y, front(np.c_[x, y]) + .006], [.0042, .0042], 7, 14), GOLD, w.rig.garment)
    w.sleeve(c, CREAM, radii=(.046, .057, .061, .060, .055), end=.255, cuff='#ecd8c0', cuff_radius=.057, cuff_length=.028)
    w.forearm(c, SKINTONE, start=.20)
    w.hands(c, SKINTONE)
    w.trousers(c, CHAR, low=.072, radii=(.063, .060, .060, .061))
    w.shoes(c, '#7a4055', '#432231', welt=False)
    c.lower_head(.018)
    return c
