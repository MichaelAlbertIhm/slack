"""Pip: a small penguin courier in a yellow vest."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import ball, blend, both, join, rotation, tube, wrap
from hair import curl
from model import FUR_BODY, Character
from paint import color

NAVY, NAVY_LIGHT, WHITE, ORANGE, YELLOW, YELLOW_DEEP, RED = '#515068', '#565570', '#fcebd6', '#ee982f', '#e9a138', '#bd7a22', '#d75749'


def build():
    c = Character('pip', [('spring_tuft', 'head', (0, 1.005, -.02))])
    c.build = rig.Build(head=1.10, width=1.06, depth=.98, torso=1.03, sleeve=1.31, arm=1.0, hand=1.18, leg=0.63, thigh=1.12, foot=0.9)
    def plumage(form):
        # The chin is white to its edge, further round than the face below can reach.
        x, y, z = form.v.T
        return np.where(((y < .742) & (np.abs(np.arctan2(x, z)) < np.radians(78)))[:, None], color(WHITE), color(NAVY))
    canvas = animals.head(c, plumage, (.248, .224, .218), border=.742, seam=78, jaw=(.204, .116, .182), cheek=((.136, .690, .065), (.080, .072, .088), .06))
    # One white face made of two brow lobes and a wide chin.
    a = np.linspace(0, 2 * np.pi, 61)[:-1]
    for side in (1, -1):
        animals.patch(c, canvas, faces.oval((side * .112, .782), (.108, .132), 36), WHITE, .0040)
    animals.patch(c, canvas, faces.oval((0, .682), (.222, .080), 48, 2.4), WHITE, .0036)
    faces.dot_eyes(canvas, (.110, .790), (.036, .060))
    z = float(canvas.depth(np.array([[0., .732]]))[0])
    beak = blend(ball((0, .746, z + .004), (.046, .030, .044)), (ball((0, .738, z + .034), (.018, .020, .034)), .014))
    c.add(wrap(beak, (0, .743, z + .006), 22, 14, .1), ORANGE, 'head', FUR_BODY)
    faces.animal_mouth(canvas, .712, .038, stem=0, line='#3a2018', always_open=1.0, height=1.35, tongue='#ee7f6e')
    tufts = [curl([(x, 1.000, -.02), (x * 1.3 + .006, 1.050, -.018), (tx, ty, -.012)], [.046, .040, 0], [.026, .022, 0], (0, .95, 0), 9)
             for x, tx, ty in ((0, .034, 1.108), (.026, .092, 1.070), (-.022, -.048, 1.075))]
    c.add(join(*tufts), NAVY, 'spring_tuft', FUR_BODY)

    w.neck(c, NAVY, FUR_BODY)
    body = w.Body([(.190, .112, .100, 0), (.235, .138, .116, 0), (.31, .138, .114, 0), (.40, .124, .102, 0), (.465, .104, .088, 0),
                   (.505, .072, .068, 0), (.525, .050, .052, 0)])
    w.top(c, NAVY, .196, .515, 0, body=body, material=FUR_BODY)
    front = w.front_of(body, 0)
    w.badge(c, faces.oval((0, .248), (.104, .056), 28), WHITE, front, .005)
    vest = w.Body([(.250, .146, .122, 0), (.31, .147, .121, 0), (.40, .134, .110, 0), (.465, .115, .096, 0), (.505, .082, .076, 0), (.525, .060, .060, 0)])
    c.add(vest.coat(.276, .506, .006, .014), YELLOW, rig.garment)
    face = w.front_of(vest, .007)
    w.folds(c, YELLOW_DEEP, face, [[(s * .122, .450), (s * .106, .425), (s * .108, .360)] for s in (1, -1)] + [[(s * .118, .372), (s * .080, .368), (s * .030, .372)] for s in (1, -1)])
    back = w.back_of(vest, .007)
    w.badge(c, w.rectangle(-.030, .318, .050, .036, .4), YELLOW_DEEP, back, .006, side=-1)
    w.badge(c, w.rectangle(-.030, .345, .053, .010, .4), YELLOW, back, .011, side=-1)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .078, .312, .038, .024, .3), YELLOW_DEEP, face, .009)
        w.badge(c, w.rectangle(side * .078, .334, .040, .008, .5), YELLOW, face, .013)
        w.badge(c, w.rectangle(side * .070, .395, .040, .006, .4, 14), YELLOW_DEEP, face, .005)
    # Flippers: one flat tapering paddle per arm.
    c.add(both(tube([(.062, .470, 0), (.110, .482, 0), (.190, .490, 0), (.280, .488, 0), (.335, .482, 0)], [.040, .050, .056, .050, .026],
                    18, 16, squash=.62, up=(0, 1, 0))), NAVY_LIGHT, rig.arm, FUR_BODY)
    w.trousers(c, NAVY, low=.020, waist=.28, radii=(.060, .054, .042, .036), grow=.004, material=FUR_BODY)
    toes = [wrap(blend(ball((.080 + dx, .003, .056), (.031, .026, .056)), (ball((.078, .006, .010), (.044, .032, .040)), .02)),
                 (.078 + dx * .5, .002, .030), 18, 12, .15) for dx in (-.042, 0, .042)]
    c.add(both(join(*toes).turned(rotation((0, 1, 0), 20), (.078, 0, 0)).moved((.012, 0, 0))), ORANGE, rig.foot, FUR_BODY)
    w.satchel(c, RED, RED, body=vest, grow=.020, clasp=None, size=1.30, shape=(.044, .046, .030), power=2.3, flap=False, height=.262, out=.112)
    c.lower_head(.045)
    return c
