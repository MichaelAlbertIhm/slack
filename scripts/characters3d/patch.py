"""Patch: a stitched plush cat with a field vest and satchel."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import spline
from model import FUR_BODY, Character

FUR, PINK, STITCH = '#fbd5af', '#f58d76', '#c08048'
VEST, VEST_DEEP, TRIM, LEATHER = '#5a7a70', '#3c564e', '#d9c795', '#9a5530'
TAIL = [(0, .285, -.075), (-.030, .225, -.135), (-.080, .205, -.200), (-.135, .240, -.250), (-.150, .325, -.270)]


def build():
    c = Character('patch', animals.ear_joints(.135, .945) + animals.tail_joints(TAIL))
    c.build = rig.Build(head=1.08, width=.98, depth=.90, torso=0.99, sleeve=1.14, arm=1.02, hand=1.32, leg=0.75, thigh=1.10, foot=0.79)
    canvas = animals.head(c, FUR, (.254, .222, .215), (.204, .114, .180), cheek=((.150, .700, .066), (.090, .080, .090), .06))
    animals.add_ears(c, *animals.pointed_ear((.140, .870, -.005), (.196, 1.105, -.012), .142, point=1.75, inner=.62), FUR, PINK)
    faces.dot_eyes(canvas, (.112, .784), (.032, .055))
    animals.nose(c, canvas, .752, (.020, .013, .011), '#b8503c')
    faces.animal_mouth(canvas, .716, .038, stem=0, line='#3a2018')
    for side in (1, -1):
        for y0, y1 in ((.742, .746), (.706, .688)):
            canvas.stroke(spline([(side * .152, y0), (side * .228, y1)], 6), [.012, .012, .008], '#3a2018', .003)
    # The seam runs from the crown to between the eyes.
    for i in range(6):
        y = .985 - i * .030
        x = .010 - .012 * np.sin(i * .5)
        canvas.stroke(spline([(x, y), (x - .002, y - .016)], 4), [.011, .011], STITCH, .002)
    # And on over the crown, down to the nape.
    for a in range(92, 212, 10):
        animals.back_stroke(c, canvas, (a, a + 5.5), [.008, .008], STITCH)
    w.neck(c, FUR, FUR_BODY)
    vest = w.Body([(.235, .134, .106, 0), (.30, .130, .102, 0), (.38, .120, .096, 0), (.450, .108, .088, 0), (.500, .080, .070, 0),
                   (.520, .054, .052, 0)])
    w.top(c, VEST, .240, .505, 0, body=vest)
    w.ring(c, vest, .246, VEST_DEEP, .010, .006)
    w.trousers(c, FUR, low=.03, waist=.30, radii=(.058, .054, .048, .046), grow=-.004, material=FUR_BODY)
    front = w.front_of(vest, 0)
    w.folds(c, VEST_DEEP, w.front_of(vest, .004), [[(-.050, .380), (-.078, .372), (-.106, .378)], [(-.104, .452), (-.092, .430), (-.094, .390)], [(.036, .292), (.070, .286), (.106, .292)]])
    back = w.back_of(vest, 0)
    w.badge(c, w.rectangle(0, .425, .076, .0045, .2, 24), VEST_DEEP, back, .004, side=-1)
    w.badge(c, w.rectangle(.066, .312, .040, .036, .3), VEST_DEEP, front, .008)
    for x in (.031, .101):
        w.badge(c, w.rectangle(x, .318, .0050, .028, .2, 12), TRIM, front, .013)
    w.badge(c, w.rectangle(.066, .290, .038, .0065, .5), TRIM, front, .012)
    w.badge(c, w.rectangle(-.030, .318, .0055, .062, .1, 12), TRIM, front, .004)
    w.badge(c, w.rectangle(.004, .372, .0055, .120, .1, 12), TRIM, front, .004)
    w.badge(c, w.rectangle(.070, .408, .037, .040, .35, 22), '#eb9f2c', front, .008)
    w.badge(c, faces.oval((.064, .418), (.022, .019), 16), '#ffd257', front, .013)
    w.sleeve(c, FUR, radii=(.038, .040, .043, .046, .044), end=.312, material=FUR_BODY)
    w.mitts(c, FUR, material=FUR_BODY)
    w.shoes(c, '#a4592f', '#5e311c', shaft=.012, shaft_radius=.052)
    w.satchel(c, LEATHER, '#8f4d29', body=vest, size=1.42)
    animals.tail(c, TAIL, [.028, .034, .037, .036, .028], FUR)
    c.lower_head(.045)
    return c
