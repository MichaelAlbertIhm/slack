"""Echo: a cheerful helmet robot in an olive field tunic."""
import numpy as np

import faces
import robots
import rig
import wardrobe as w
from forms import spline
from model import CLOTH, Character

SHELL, SEAM, GLASS, MINT, ORANGE, GREY = '#fae1c8', '#c9a488', '#27403f', '#a5ecc8', '#ee9d2c', '#413c40'
OLIVE, OLIVE_DEEP, OLIVE_LIGHT = '#7a8975', '#54624f', '#98a58c'


def build():
    c = Character('echo', [('spring_antenna', 'head', (.030, 1.000, -.01))])
    c.build = rig.Build(head=1.11, width=1.05, torso=.96, sleeve=1.1, arm=.92, hand=1.12, leg=.80, thigh=.90, foot=.85)
    canvas = robots.helmet(c, SHELL, (.234, .200, .214), (0, .785, 0))
    outline = faces.oval((0, .758), (.172, .128), 40, 2.8)
    robots.rim(c, canvas, faces.oval((0, .758), (.184, .140), 44, 2.8), SEAM)
    faces.screen(canvas, outline, GLASS, '#5fa39a', rim=.010)
    robots.happy_eyes(canvas, MINT, (.082, .762), lift=.012, width=.040, thick=.019)
    robots.led_mouth(canvas, MINT, .716, lift=.012, width=.020)
    robots.seam(canvas, [(0, .986), (0, .950), (0, .915)], SEAM)
    robots.back_seam(c, (0, .785, 0), (.226, .200, .214), SEAM, 100)
    robots.ear_cups(c, .762, .108, GREY, ORANGE, x=.222, bulge=.034)
    robots.antenna(c, (.030, .985, -.01), 1.040, GREY, ORANGE, .056)
    w.neck(c, GREY, CLOTH)
    tunic = w.Body([(.215, .158, .124, 0), (.28, .146, .114, 0), (.37, .126, .100, 0), (.450, .110, .088, 0), (.500, .080, .070, 0),
                    (.520, .054, .054, 0)])
    w.top(c, OLIVE, .222, .508, 0, body=tunic)
    w.ring(c, tunic, .228, OLIVE_DEEP, .009, .005)
    front = w.front_of(tunic, 0)
    w.folds(c, OLIVE_DEEP, w.front_of(tunic, .006), [[(s * .112, .440), (s * .096, .410), (s * .098, .350)] for s in (1, -1)] + [[(s * .110, .368), (s * .080, .364), (s * .034, .368)] for s in (1, -1)])
    w.worn_legs(c, '#26222a', (.058, .054, .050, .050), .030)
    # A small power pack, with a charge light.
    back = w.back_of(tunic, 0)
    w.badge(c, w.rectangle(0, .378, .066, .064, .4, 24), GREY, back, .030, side=-1, rings=2)
    w.badge(c, w.rectangle(0, .398, .042, .026, .4), GLASS, back, .036, side=-1)
    for x in (-.022, 0, .022):
        w.badge(c, w.rectangle(x, .398, .0065, .015, .4, 12), MINT, back, .040, side=-1)
    w.badge(c, w.rectangle(0, .345, .036, .008, .4, 16), ORANGE, back, .036, side=-1)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .074, .292, .050, .044, .25), '#6c7b68', front, .008)
        w.badge(c, w.rectangle(side * .074, .326, .053, .013, .4), OLIVE_LIGHT, front, .012)
        w.badge(c, w.rectangle(side * .074, .293, .046, .0045, .4), OLIVE_DEEP, front, .012)
        w.badge(c, w.rectangle(side * .074, .270, .046, .0045, .4), OLIVE_DEEP, front, .012)
        w.badge(c, faces.oval((side * .100, .305), (.007, .007), 10), '#ffe4a8', front, .016)
    # A gold shield on a cream patch.
    shield = np.array([(-.5, .5), (0, .58), (.5, .5), (.5, .05), (.32, -.35), (0, -.62), (-.32, -.35), (-.5, .05)])
    w.badge(c, shield * .066 + [.060, .421], '#fff0dc', front, .007)
    w.badge(c, shield * .042 + [.060, .422], ORANGE, front, .012)
    w.badge(c, w.rectangle(0, .360, .0040, .125, .1, 12), OLIVE_DEEP, front, .003)
    w.sleeve(c, w.bands(GREY, (.55, SHELL)), radii=(.044, .046, .043, .044, .042), end=.300, borders=(.55,), cuff=GREY, cuff_radius=.046, cuff_length=.018)
    w.mitts(c, SHELL, material=CLOTH)
    w.trousers(c, GREY, low=.030, radii=(.058, .054, .050, .050), grow=0)
    w.shoes(c, GREY, '#fff0dc')
    w.collar(c, OLIVE_DEEP, spread=.070, thick=.015)
    c.lower_head(.050)
    return c
