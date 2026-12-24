"""Echo: a cheerful helmet robot in an olive field tunic."""
import numpy as np

import faces
import robots
import rig
import wardrobe as w
from forms import spline
from model import CLOTH, Character

SHELL, SEAM, GLASS, MINT, ORANGE, GREY = '#fbe6cd', '#d9b79a', '#16383d', '#a6f5cf', '#f5a32c', '#454250'
OLIVE, OLIVE_DEEP, OLIVE_LIGHT = '#75917a', '#587160', '#a3b99a'


def build():
    c = Character('echo', [('spring_antenna', 'head', (.030, 1.020, -.01))])
    c.build = rig.Build(head=1.08, width=1.0, torso=.96, sleeve=.94, arm=.92, hand=1.0, leg=.74, thigh=.90, foot=.92)
    canvas = robots.helmet(c, SHELL, (.244, .200, .222), (0, .790, 0))
    outline = faces.oval((0, .775), (.178, .118), 40, 3.0)
    robots.rim(c, canvas, faces.oval((0, .775), (.192, .132), 44, 3.0), SEAM)
    faces.screen(canvas, outline, GLASS, '#5fa39a', rim=.010)
    robots.happy_eyes(canvas, MINT, (.080, .775), lift=.012)
    robots.led_mouth(canvas, MINT, .725, lift=.012)
    robots.seam(canvas, [(0, .986), (0, .950), (0, .915)], SEAM)
    robots.back_seam(c, (0, .790, 0), (.244, .200, .222), SEAM, 100)
    robots.ear_cups(c, .775, .078, GREY, ORANGE)
    robots.antenna(c, (.030, 1.0, -.01), 1.090, GREY, ORANGE, .040)
    w.neck(c, GREY, CLOTH)
    tunic = w.Body([(.215, .158, .124, 0), (.28, .146, .114, 0), (.37, .126, .100, 0), (.450, .110, .088, 0), (.500, .080, .070, 0),
                    (.520, .054, .054, 0)])
    w.top(c, OLIVE, .222, .508, 0, body=tunic)
    w.ring(c, tunic, .228, OLIVE_DEEP, .009, .005)
    front = w.front_of(tunic, 0)
    # A small power pack, with a charge light.
    back = w.back_of(tunic, 0)
    w.badge(c, w.rectangle(0, .378, .066, .064, .4, 24), GREY, back, .030, side=-1, rings=2)
    w.badge(c, w.rectangle(0, .398, .042, .026, .4), GLASS, back, .036, side=-1)
    for x in (-.022, 0, .022):
        w.badge(c, w.rectangle(x, .398, .0065, .015, .4, 12), MINT, back, .040, side=-1)
    w.badge(c, w.rectangle(0, .345, .036, .008, .4, 16), ORANGE, back, .036, side=-1)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .076, .278, .043, .034, .3), OLIVE_DEEP, front, .008)
        w.badge(c, w.rectangle(side * .076, .306, .046, .012, .4), OLIVE_LIGHT, front, .012)
        w.badge(c, faces.oval((side * .076, .304), (.006, .006), 10), '#ffe4a8', front, .016)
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
