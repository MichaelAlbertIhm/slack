"""Bolt: a diving-helmet engineer in yellow overalls."""
import numpy as np

import faces
import rig
import robots
import wardrobe as w
from forms import ball, both, circle, join, loop, tube, wrap
from model import Character

YELLOW, YELLOW_DEEP, BROWN, STEEL, GLASS, CREAM, RED = '#f5b03a', '#d28a22', '#54423f', '#a49a98', '#3fb0ac', '#ffeccc', '#e4574c'


def build():
    c = Character('bolt')
    canvas = robots.helmet(c, YELLOW, (.236, .218, .226), (0, .780, 0), 2.1)
    eye = np.array([0, .775, .205])
    # The porthole: brass collar, steel ring and a glass dome.
    c.add(tube([eye - [0, 0, .060], eye + [0, 0, .012]], [.140, .132], 40, 4, dome=.05), BROWN, 'head')
    c.add(loop(circle(eye + [0, 0, .016], .112, count=40), .014, 10), BROWN, 'head')
    c.add(loop(circle(eye + [0, 0, .022], .086, count=36), .0125, 10), STEEL, 'head')
    glass = ball(eye + [0, 0, .006], (.080, .080, .036))
    c.add(wrap(glass, eye + [0, 0, .006], 32, 18, .15, axis=2), GLASS, 'head', 'flat_glass')
    # Reflections double as the eye's expression.
    lens = faces.FaceCanvas(c, glass)
    lens.near = .205

    def shut(q):
        return np.c_[q[:, 0], .775 + (q[:, 1] - .775) * .12]
    lens.blob(faces.oval((0, .770), (.044, .050), 28), '#1d6f74', .002, 3, blink=shut, smile=lambda q: np.c_[q[:, 0] * 1.05, np.maximum(q[:, 1], .748)],
              frown=lambda q: np.c_[q[:, 0], np.minimum(q[:, 1], .788)])
    lens.blob(faces.oval((-.024, .802), (.019, .021), 18), '#ffffff', .004, 2, blink=shut)
    lens.blob(faces.oval((.022, .748), (.009, .010), 12), '#c9fbf2', .004, 1, blink=shut)
    for a in np.linspace(0, 2 * np.pi, 8, endpoint=False) + .39:
        at = eye + np.array([np.cos(a) * .124, np.sin(a) * .124, .018])
        c.add(wrap(ball(at, (.0095, .0095, .007)), at, 8, 6, .05), STEEL, 'head')
    # Helmet seams, side bolts and the lamp on top.
    middle = np.array([0, .780, 0])
    for turn in (38, -38, 148, -148):
        a = np.linspace(.32, np.pi - .32, 18)
        path = np.c_[np.sin(np.radians(turn)) * .236 * np.sin(a) * 1.0, .780 + .220 * np.cos(a), -np.cos(np.radians(turn)) * .228 * np.sin(a)]
        c.add(tube(path, [.0055, .0055], 6, 20), YELLOW_DEEP, 'head')
    for x, y in ((.178, .872), (.186, .690), (.075, .945)):
        at = np.array([x, y, float(canvas.depth(np.array([[x, y]]))[0])])
        c.add(both(wrap(ball(at, (.0105, .0105, .0105)), at, 8, 6, .05)), YELLOW_DEEP, 'head')
    c.add(loop(circle(middle + [0, -.165, 0], .176, .170, 36, axis=1), .013, 8, up=(0, 1, 0)), YELLOW_DEEP, 'head')
    c.add(both(tube([(.205, .775, -.01), (.246, .775, -.01)], [.066, .060], 24, 4, dome=.10)), YELLOW_DEEP, 'head')
    c.add(both(tube([(.246, .775, -.01), (.268, .775, -.01)], [.040, .036], 18, 4, dome=.25)), STEEL, 'head')
    c.add(tube([(0, .985, 0), (0, 1.012, 0)], [.076, .068], 26, 4, dome=.08), YELLOW_DEEP, 'head')
    c.add(tube([(0, 1.012, 0), (0, 1.060, 0)], [.037, .036], 20, 5, dome=.75), RED, 'head')

    w.neck(c, STEEL, 'cloth')
    w.top(c, CREAM, grow=.004)
    overall = w.Body([(.230, .134, .110, 0), (.30, .130, .105, 0), (.355, .124, .100, 0), (.40, .120, .097, 0)])
    w.top(c, YELLOW, .238, .368, 0, body=overall)
    chest = w.front_of(w.TRUNK, .006)
    w.badge(c, w.rectangle(0, .405, .076, .060, .25), YELLOW, chest, .012, rings=3)
    for side in (1, -1):
        path = np.c_[side * np.array([.060, .064, .056, .044, .036]), [.448, .492, .516, .500, .380], [.098, .068, .010, -.062, -.098]]
        c.add(tube(path, [.0125, .0125], 8, 14, squash=.6), YELLOW_DEEP, 'chest')
        w.badge(c, faces.oval((side * .056, .446), (.010, .010), 12), STEEL, chest, .024)
    w.badge(c, w.rectangle(-.012, .398, .034, .026, .3), YELLOW_DEEP, chest, .018)
    w.ring(c, overall, .345, YELLOW_DEEP, .010, .006)
    front = w.front_of(overall, 0)
    w.badge(c, w.rectangle(-.094, .318, .032, .034, .35), BROWN, front, .020)
    w.badge(c, w.rectangle(-.094, .336, .034, .014, .4), '#6d5752', front, .025)
    # A spanner tucked behind the bib.
    z = float(chest(np.array([[.046, .400]]))[0]) + .016

    c.add(tube([(.046, .368, z), (.046, .438, z)], [.0085, .0085], 8, 5, squash=.6), STEEL, 'chest')
    for side in (1, -1):
        c.add(tube([(.046, .436, z), (.046 + side * .016, .446, z), (.046 + side * .015, .466, z)], [.0095, .0095, .0070], 8, 7), STEEL, 'chest')
    w.sleeve(c, CREAM, end=.240, radii=(.048, .060, .064, .062, .058), cuff='#ecd2ac', cuff_radius=.060, cuff_length=.024)
    w.forearm(c, BROWN, start=.19, radii=(.044, .046, .046), material='cloth')
    w.mitts(c, BROWN, 1.10, 'cloth')
    w.trousers(c, YELLOW, low=.055, waist=.30, radii=(.068, .066, .066, .066), grow=.010, cuff=YELLOW_DEEP)
    w.shoes(c, '#847c80', '#5b5458', shaft=.012, shaft_radius=.056, width=.062, welt=False)
    c.lower_head(.050)
    return c
