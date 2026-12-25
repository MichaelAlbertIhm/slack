"""Bolt: a diving-helmet engineer in yellow overalls."""
import numpy as np

import faces
import rig
import robots
import wardrobe as w
from forms import ball, both, circle, join, loop, tube, wrap
from model import Character

YELLOW, YELLOW_DEEP, BROWN, STEEL, GLASS, CREAM, RED, LID = '#e8a038', '#b87224', '#4f3f3b', '#9a8d86', '#45a59f', '#f8e0c2', '#df5f50', '#27605d'


def build():
    c = Character('bolt')
    c.build = rig.Build(head=1.00, width=.98, depth=.92, torso=1.01, sleeve=1.08, arm=1.04, hand=1.25, leg=0.86, thigh=1.14, foot=0.85, stance=-.006)
    canvas = robots.helmet(c, YELLOW, (.236, .218, .226), (0, .780, 0), 2.1)
    eye = np.array([0, .775, .222])
    # The porthole: brass collar, steel ring and a glass dome.
    c.add(tube([eye - [0, 0, .080], eye + [0, 0, .012]], [.164, .154], 40, 4, dome=.05), BROWN, 'head')
    c.add(loop(circle(eye + [0, 0, .016], .127, count=40), .025, 10), BROWN, 'head')
    c.add(loop(circle(eye + [0, 0, .022], .092, count=36), .0140, 10), STEEL, 'head')
    glass = ball(eye + [0, 0, .006], (.092, .092, .038))
    c.add(wrap(glass, eye + [0, 0, .006], 32, 18, .15, axis=2), GLASS, 'head', 'flat_glass')
    # Reflections double as the eye's expression.
    lens = faces.FaceCanvas(c, glass)
    lens.near = .222

    def shut(q):
        return np.c_[q[:, 0], .775 + (q[:, 1] - .775) * .12]

    def speak(q):
        # There is no mouth, so the pupil widens with every syllable.
        return [0, .770] + (q - [0, .770]) * 1.28
    lens.blob(faces.oval((0, .770), (.050, .056), 28), '#62cbc3', .002, 3, blink=shut, mouthOpen=speak)
    lens.blob(faces.oval((-.028, .804), (.036, .036), 20), '#ffffff', .004, 2, blink=shut, mouthOpen=speak)
    lens.blob(faces.oval((.020, .750), (.008, .009), 12), '#c9fbf2', .004, 1, blink=shut, mouthOpen=speak)
    # Two metal lids slide over the glass. At rest they are folded away behind the ring.
    disc = faces.oval((0, .775), (.080, .080), 36)

    def lid(edge, sign):
        def move(q):
            rim = np.sqrt(np.maximum(.080 ** 2 - q[:, 0] ** 2, 0))
            level = np.clip(edge(q[:, 0]), -rim, rim)
            t = (q[:, 1] - .775 + rim) / np.maximum(2 * rim, 1e-6)
            return np.c_[q[:, 0], .775 + (level + (rim - level) * t if sign > 0 else -rim + (level + rim) * t)]
        return move

    def away(sign):
        return lid(lambda x: np.full(len(x), sign), sign)
    lens.blob(disc, LID, .006, 3, rest=away(1), blink=lid(lambda x: -.012 - 3 * x ** 2, 1), frown=lid(lambda x: .018 + .30 * x, 1), smile=away(1))
    lens.blob(disc, LID, .006, 3, rest=away(-1), blink=lid(lambda x: -.016 - 3 * x ** 2, -1), smile=lid(lambda x: -.018 - 5 * x ** 2, -1), frown=away(-1))
    for a in np.linspace(0, 2 * np.pi, 8, endpoint=False) + .39:
        at = eye + np.array([np.cos(a) * .152, np.sin(a) * .152, .018])
        c.add(wrap(ball(at, (.0095, .0095, .007)), at, 8, 6, .05), STEEL, 'head')
    # Helmet seams, side bolts and the lamp on top.
    middle = np.array([0, .780, 0])
    for turn in (38, -38, 92, -92):
        a = np.linspace(.32, np.pi - .32, 18)
        path = np.c_[np.sin(np.radians(turn)) * .236 * np.sin(a) * 1.0, .780 + .220 * np.cos(a), -np.cos(np.radians(turn)) * .228 * np.sin(a)]
        c.add(tube(path, [.0050, .0050], 6, 20), '#6f411d', 'head')
    # Behind, the plates meet in a cross.
    a = np.radians(np.linspace(-78, 78, 24))
    c.add(tube(np.c_[.239 * np.sin(a), np.full(24, .775), -.229 * np.cos(a)], [.0062, .0062], 6, 24), '#6f411d', 'head')
    a = np.radians(np.linspace(-58, 66, 20))
    c.add(tube(np.c_[np.zeros(20), .780 + .221 * np.sin(a), -.229 * np.cos(a)], [.0062, .0062], 6, 20), '#6f411d', 'head')
    for x, y in ((.178, .872), (.186, .690), (.075, .945)):
        at = np.array([x, y, float(canvas.depth(np.array([[x, y]]))[0])])
        c.add(both(wrap(ball(at, (.0105, .0105, .0105)), at, 8, 6, .05)), YELLOW_DEEP, 'head')
    c.add(loop(circle(middle + [0, -.165, 0], .176, .170, 36, axis=1), .013, 8, up=(0, 1, 0)), YELLOW_DEEP, 'head')
    c.add(both(tube([(.205, .775, -.01), (.252, .775, -.01)], [.078, .071], 24, 4, dome=.10)), YELLOW_DEEP, 'head')
    c.add(both(tube([(.252, .775, -.01), (.284, .775, -.01)], [.060, .054], 18, 4, dome=.25)), STEEL, 'head')
    c.add(tube([(0, .985, 0), (0, 1.012, 0)], [.094, .086], 26, 4, dome=.08), YELLOW_DEEP, 'head')
    c.add(tube([(0, 1.012, 0), (0, 1.060, 0)], [.046, .045], 20, 5, dome=.75), RED, 'head')

    w.neck(c, STEEL, 'cloth')
    w.top(c, CREAM, grow=.004)
    overall = w.Body([(.230, .134, .110, 0), (.30, .130, .105, 0), (.355, .124, .100, 0), (.40, .120, .097, 0)])
    w.top(c, YELLOW, .238, .368, 0, body=overall)
    chest = w.front_of(w.TRUNK, .006)
    w.badge(c, w.rectangle(0, .405, .076, .060, .25), YELLOW, chest, .012, rings=3)
    for side in (1, -1):
        path = np.c_[side * np.array([.060, .064, .052, .006, -.050]), [.448, .492, .516, .500, .380], [.098, .068, .010, -.062, -.098]]
        c.add(tube(path, [.0125, .0125], 8, 14, squash=.6), YELLOW_DEEP, 'chest')
        w.badge(c, faces.oval((side * .056, .446), (.010, .010), 12), STEEL, chest, .024)
    w.badge(c, w.rectangle(-.012, .398, .034, .026, .3), YELLOW_DEEP, chest, .018)
    w.ring(c, overall, .345, YELLOW_DEEP, .010, .006)
    front = w.front_of(overall, 0)
    w.folds(c, YELLOW_DEEP, w.front_of(overall, .003), [[(.040, .312), (.076, .304), (.112, .312)], [(.004, .300), (.0, .270), (.0, .246)]])
    w.worn_sleeve(c, '#cfae88', (.042, .052, .060, .064, .061), .262)
    w.worn_legs(c, YELLOW_DEEP, (.078, .076, .076, .076), .055)
    w.badge(c, w.rectangle(-.088, .292, .046, .056, .3), '#7d5a4b', front, .026)
    w.badge(c, w.rectangle(-.088, .324, .049, .022, .4), '#64463b', front, .031)
    # A spanner tucked behind the bib.
    z = float(chest(np.array([[.046, .400]]))[0]) + .016

    c.add(tube([(.046, .335, z), (.046, .430, z)], [.0135, .0135], 8, 5, squash=.6), STEEL, 'chest')
    for side in (1, -1):
        c.add(tube([(.046, .428, z), (.046 + side * .023, .443, z), (.046 + side * .021, .474, z)], [.0135, .0130, .0095], 8, 7), STEEL, 'chest')
    w.sleeve(c, CREAM, end=.262, radii=(.042, .052, .060, .064, .061), cuff='#ecd2ac', cuff_radius=.064, cuff_length=.024)
    w.forearm(c, BROWN, start=.21, radii=(.044, .046, .046), material='cloth')
    w.mitts(c, BROWN, 1.10, 'cloth')
    w.trousers(c, YELLOW, low=.055, waist=.30, radii=(.068, .066, .066, .066), grow=.010, cuff=YELLOW_DEEP)
    w.shoes(c, '#7d7772', '#4b4542', shaft=.012, shaft_radius=.056, width=.062, welt=False)
    c.lower_head(.050)
    return c
