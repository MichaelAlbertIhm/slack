"""Pip: a small penguin courier in a yellow vest."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import ball, blend, both, join, tube, wrap
from hair import curl
from model import FUR_BODY, Character

NAVY, NAVY_LIGHT, WHITE, ORANGE, YELLOW, YELLOW_DEEP, RED = '#474a6b', '#5a5e84', '#fff0dc', '#f79a2e', '#f3ad3c', '#d28a26', '#e2574c'


def build():
    c = Character('pip', [('spring_tuft', 'head', (0, 1.005, -.02))])
    c.build = rig.Build(head=1.10, width=1.22, depth=1.20, torso=.92, sleeve=1.12, arm=.86, hand=1.05, leg=.56, thigh=1.12, foot=1.12)
    canvas = animals.head(c, NAVY, (.248, .224, .218), (.222, .116, .182), cheek=((.165, .685, .065), (.092, .076, .090), .06))
    # One white face made of two brow lobes and a wide chin.
    a = np.linspace(0, 2 * np.pi, 61)[:-1]
    for side in (1, -1):
        animals.patch(c, canvas, faces.oval((side * .098, .762), (.094, .112), 34), WHITE, .0040)
    animals.patch(c, canvas, faces.oval((0, .670), (.206, .090), 44, 2.3), WHITE, .0036)
    faces.dot_eyes(canvas, (.092, .756), (.026, .043))
    faces.cheeks(canvas, '#ffb9a2', (.158, .690), (.024, .014))
    z = float(canvas.depth(np.array([[0., .712]]))[0])
    beak = blend(ball((0, .714, z + .004), (.052, .025, .042)), (ball((0, .708, z + .026), (.024, .018, .034)), .014))
    c.add(wrap(beak, (0, .713, z + .006), 22, 14, .1), ORANGE, 'head', FUR_BODY)
    faces.animal_mouth(canvas, .698, .036, stem=0, line='#c56a22', always_open=.95)
    tufts = [curl([(x, 1.000, -.02), (x * 1.3 + .006, 1.050, -.018), (tx, ty, -.012)], [.026, .024, 0], [.016, .014, 0], (0, .95, 0), 9)
             for x, tx, ty in ((0, .034, 1.108), (.026, .092, 1.070), (-.022, -.048, 1.075))]
    c.add(join(*tufts), NAVY, 'spring_tuft', FUR_BODY)

    w.neck(c, NAVY, FUR_BODY)
    body = w.Body([(.190, .112, .100, 0), (.235, .138, .116, 0), (.31, .138, .114, 0), (.40, .124, .102, 0), (.465, .104, .088, 0),
                   (.505, .072, .068, 0), (.525, .050, .052, 0)])
    w.top(c, NAVY, .196, .515, 0, body=body, material=FUR_BODY)
    front = w.front_of(body, 0)
    w.badge(c, faces.oval((0, .245), (.085, .050), 28), WHITE, front, .005)
    vest = w.Body([(.250, .146, .122, 0), (.31, .147, .121, 0), (.40, .134, .110, 0), (.465, .115, .096, 0), (.505, .082, .076, 0), (.525, .060, .060, 0)])
    c.add(vest.coat(.262, .506, .006, .014), YELLOW, rig.garment)
    face = w.front_of(vest, .007)
    back = w.back_of(vest, .007)
    w.badge(c, w.rectangle(-.030, .318, .050, .036, .4), YELLOW_DEEP, back, .006, side=-1)
    w.badge(c, w.rectangle(-.030, .345, .053, .010, .4), YELLOW, back, .011, side=-1)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .078, .312, .038, .024, .3), YELLOW_DEEP, face, .009)
        w.badge(c, w.rectangle(side * .078, .334, .040, .008, .5), YELLOW, face, .013)
        w.badge(c, w.rectangle(side * .070, .395, .040, .006, .4, 14), YELLOW_DEEP, face, .005)
    # Flippers: one flat tapering paddle per arm.
    c.add(both(tube([(.062, .470, 0), (.110, .482, 0), (.200, .490, 0), (.300, .488, 0), (.362, .482, 0)], [.040, .050, .056, .050, .026],
                    18, 16, squash=.62, up=(0, 1, 0))), NAVY_LIGHT, rig.arm, FUR_BODY)
    w.trousers(c, NAVY, low=.020, waist=.28, radii=(.060, .054, .042, .036), grow=.004, material=FUR_BODY)
    toes = [wrap(blend(ball((.078 + dx, .001, .050), (.026, .022, .046)), (ball((.078, .006, .010), (.036, .026, .036)), .02)),
                 (.078 + dx * .5, .002, .030), 18, 12, .15) for dx in (-.032, 0, .032)]
    c.add(both(join(*toes)), ORANGE, rig.foot, FUR_BODY)
    w.satchel(c, RED, RED, body=vest, grow=.020, clasp='#ffd7c0', size=1.16)
    c.lower_head(.045)
    return c
