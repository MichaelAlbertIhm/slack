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
    locks = [s.cap(front=19, side=5, back=-34)]
    for a in (118, 142, 166, 194, 218, 242):
        locks.append(s.lock(a, -44, .064, .030, lift=.0, flick=.030))
    # Combed back from a side parting: every lock rises from the hairline and streams behind.
    def combed(points, width, depth, count=16):
        return strand(points, width * np.array([.52, .84, 1, .92, .62, 0]), depth * np.array([.34, .8, 1, .9, .6, 0]), (0, .80, 0), count, soften=calm)
    locks += [
        combed([(0.020, 0.880, 0.202), (0.030, 1.071, 0.165), (0.040, 1.121, 0.060), (0.040, 1.090, -0.080), (0.030, 0.976, -0.190)], 0.075, 0.059),
        combed([(0.068, 0.872, 0.192), (0.110, 1.026, 0.150), (0.150, 1.064, 0.030), (0.150, 1.008, -0.100), (0.120, 0.890, -0.190)], 0.070, 0.057),
        combed([(0.126, 0.846, 0.168), (0.180, 0.963, 0.115), (0.215, 0.963, 0.000), (0.215, 0.890, -0.110), (0.180, 0.790, -0.195)], 0.066, 0.051),
        combed([(0.170, 0.840, 0.145), (0.222, 0.885, 0.070), (0.248, 0.860, -0.030), (0.245, 0.780, -0.120), (0.215, 0.690, -0.180)], 0.061, 0.046),
        combed([(-0.034, 0.884, 0.202), (-0.060, 1.083, 0.130), (-0.070, 1.109, 0.020), (-0.065, 1.039, -0.120), (-0.040, 0.900, -0.210)], 0.074, 0.057),
        combed([(-0.105, 0.900, 0.168), (-0.160, 1.026, 0.060), (-0.185, 0.976, -0.050), (-0.180, 0.870, -0.150), (-0.140, 0.770, -0.215)], 0.070, 0.051),
        # Narrow strands ride on top and show the direction of the comb.
        combed([(-.006, .892, .206), (-.012, 1.085, .150), (-.016, 1.125, .030), (-.014, 1.075, -.110), (-.010, .950, -.230)], .040, .058),
        combed([(.098, .872, .182), (.142, 1.035, .140), (.182, 1.040, .010), (.182, .965, -.110), (.150, .850, -.210)], .038, .050),
        combed([(-.090, .960, .160), (-.120, 1.055, .090), (-.138, 1.045, -.020), (-.130, .960, -.140), (-.100, .840, -.225)], .038, .050)]
    # The largest one curls forward over the right temple.
    locks.append(strand([(.034, .892, .204), (-.030, 1.010, .232), (-.124, 1.055, .206), (-.214, .985, .170), (-.232, .865, .150), (-.200, .795, .165), (-.150, .800, .185)],
                        np.array([.026, .064, .084, .078, .056, .030, 0]), np.array([.020, .054, .072, .064, .048, .028, 0]), (-.02, .84, .04), 20, soften=calm))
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
    faces.brows(canvas, '#6b5c62', thickness=.029, center=(.094, .788), width=.040)
    faces.human_mouth(canvas, y=.612, width=.017)
    faces.glasses(c, canvas.depth, '#4a3a3a', half=(.056, .054), wire=.0036)
    # A full moustache curling up at the ends.
    z = float(canvas.depth(np.array([[0., .650]]))[0])
    c.add(both(strand([(-.004, .650, z - .002), (.028, .655, z + .005), (.066, .636, z - .006), (.104, .654, z - .034)], [.012, .022, .017, 0],
                      [.012, .018, .014, 0], (0, .66, -.1), 10)), SILVER, 'head', HAIR)
    hair(c)
    w.neck(c, SKINTONE)
    w.top(c, CREAM, grow=.002)
    vest = w.Body([(.250, .130, .104, 0), (.31, .131, .104, 0), (.40, .121, .097, 0), (.465, .105, .087, 0), (.500, .080, .072, 0), (.520, .060, .060, 0)])
    # The waistcoat opens in a V over the shirt.
    c.add(vest.coat(.262, .500, lambda y: .003 + .052 * np.clip((y - .415) / .085, 0, 1), .013), WINE, w.rig.garment)
    front = w.front_of(vest, .006)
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
    y = .345 - .062 * np.sin(np.linspace(0, np.pi, 9)) - .012 * np.linspace(0, 1, 9)
    c.add(tube(np.c_[x, y, front(np.c_[x, y]) + .006], [.0056, .0056], 7, 16), GOLD, w.rig.garment)
    w.sleeve(c, CREAM, radii=(.046, .057, .061, .060, .055), end=.255, cuff='#ecd8c0', cuff_radius=.057, cuff_length=.028)
    w.forearm(c, SKINTONE, start=.20)
    w.hands(c, SKINTONE)
    w.trousers(c, CHAR, low=.072, radii=(.063, .060, .060, .061))
    w.shoes(c, '#7a4055', '#432231', welt=False)
    c.lower_head(.018)
    return c
