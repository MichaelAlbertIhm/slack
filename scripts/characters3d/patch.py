"""Patch: a stitched plush cat with a field vest and satchel."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import spline
from model import FUR_BODY, Character

FUR, PINK, STITCH = '#ffdcb0', '#ff9a86', '#b9743f'
VEST, VEST_DEEP, TRIM, LEATHER = '#4f7f78', '#3b645f', '#ecd49a', '#a8623a'
TAIL = [(0, .285, -.075), (.02, .265, -.150), (.07, .300, -.205), (.105, .375, -.205), (.100, .430, -.180)]


def build():
    c = Character('patch', animals.ear_joints(.135, .945) + animals.tail_joints(TAIL))
    c.build = rig.Build(head=1.08, width=1.06, torso=.90, sleeve=1.12, arm=.90, hand=1.18, leg=.68, thigh=1.10, foot=1.02)
    canvas = animals.head(c, FUR, (.254, .222, .215), (.216, .110, .175), cheek=((.178, .692, .066), (.096, .078, .086), .06))
    animals.add_ears(c, *animals.pointed_ear((.138, .900, -.005), (.218, 1.120, -.012), .130, point=1.4), FUR, PINK)
    faces.dot_eyes(canvas, (.090, .774), (.027, .046))
    animals.nose(c, canvas, .730, (.013, .009, .010), '#e2765e')
    faces.animal_mouth(canvas, .708, .031, stem=.014)
    for side in (1, -1):
        for y0, y1 in ((.732, .742), (.704, .700)):
            canvas.stroke(spline([(side * .150, y0), (side * .204, y1)], 5), [.005, .0045, .002], '#4a2b22', .003)
    # The seam runs from the crown to between the eyes.
    for i in range(6):
        y = .985 - i * .030
        x = .010 - .012 * np.sin(i * .5)
        canvas.stroke(spline([(x, y), (x - .002, y - .016)], 4), [.006, .006], STITCH, .002)
    # And on over the crown, down to the nape.
    for a in range(92, 212, 10):
        animals.back_stroke(c, canvas, (a, a + 5.5), [.0050, .0050], STITCH)
    w.neck(c, FUR, FUR_BODY)
    vest = w.Body([(.235, .134, .106, 0), (.30, .130, .102, 0), (.38, .120, .096, 0), (.450, .108, .088, 0), (.500, .080, .070, 0),
                   (.520, .054, .052, 0)])
    w.top(c, VEST, .240, .505, 0, body=vest)
    w.ring(c, vest, .246, VEST_DEEP, .010, .006)
    w.trousers(c, FUR, low=.03, waist=.30, radii=(.058, .054, .048, .046), grow=-.004, material=FUR_BODY)
    front = w.front_of(vest, 0)
    back = w.back_of(vest, 0)
    w.badge(c, w.rectangle(0, .425, .076, .0045, .2, 24), VEST_DEEP, back, .004, side=-1)
    w.badge(c, w.rectangle(.066, .316, .036, .032, .3), VEST_DEEP, front, .008)
    w.badge(c, w.rectangle(.066, .344, .038, .008, .5), TRIM, front, .012)
    w.badge(c, w.rectangle(-.004, .372, .0045, .120, .1, 12), TRIM, front, .004)
    w.badge(c, faces.oval((.086, .398), (.033, .032), 22), '#f2a62b', front, .008)
    w.badge(c, w.star(.086, .398, .023), '#ffdf75', front, .013)
    w.sleeve(c, FUR, radii=(.042, .042, .040, .038, .037), end=.312, material=FUR_BODY)
    w.mitts(c, FUR, material=FUR_BODY)
    w.shoes(c, '#a8623a', '#6b3a24', shaft=.012, shaft_radius=.052)
    w.satchel(c, LEATHER, '#9a5632', body=vest, size=1.24)
    animals.tail(c, TAIL, [.026, .030, .032, .031, .024], FUR)
    c.lower_head(.045)
    return c
