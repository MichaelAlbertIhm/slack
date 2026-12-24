"""The skeleton shared by every Dorka character.

All joints have identity rest rotation, so a clip's local rotation is a rotation
in model axes. Core joints sit at the same place in every character; that is what
lets one clip drive all of them. Characters may append spring_* joints, which the
engine moves. Names and rules: docs/CHARACTER-3D-CONTRACT.md.

Characters are sculpted at the small scale below and enlarged by SCALE on export.
"""
import numpy as np

# Sculpting units to contract metres.
SCALE = 1.3
# The sculpting origin floats this far above the floor; export moves the floor to 0.
FLOOR = -.03

_CENTER = [
    ('root', None, (0, FLOOR, 0)),
    ('hips', 'root', (0, .27, 0)),
    ('spine', 'hips', (0, .33, 0)),
    ('chest', 'spine', (0, .41, 0)),
    ('neck', 'chest', (0, .53, 0)),
    ('head', 'neck', (0, .57, 0)),
]
_SIDE = [
    ('Shoulder', 'chest', (.045, .49, 0)),
    ('UpperArm', 'Shoulder', (.105, .49, 0)),
    ('LowerArm', 'UpperArm', (.205, .49, 0)),
    ('Hand', 'LowerArm', (.305, .49, 0)),
    ('HandSocket', 'Hand', (.350, .475, .01)),
    ('UpperLeg', 'hips', (.072, .26, 0)),
    ('LowerLeg', 'UpperLeg', (.072, .150, 0)),
    ('Foot', 'LowerLeg', (.072, .04, 0)),
]


# Where garments need edge loops to bend cleanly.
ELBOWS = [(0, s * x) for s in (1, -1) for x in (.192, .218)]
KNEES = [(1, y) for y in (.138, .164)]


def skeleton(extra=()):
    """Return [(name, parent, rest position)] with parents first."""
    joints = list(_CENTER)
    for side, sign in (('left', 1), ('right', -1)):
        for name, parent, (x, y, z) in _SIDE:
            parent = parent if parent in ('chest', 'hips') else side + parent
            joints.append((side + name, parent, (sign * x, y, z)))
    return joints + list(extra)


def ramp(x, low, high):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def rigid(joint):
    return lambda p: {joint: np.ones(len(p))}


def _chain(value, names, bounds):
    """Blend along a chain; bounds holds one (low, high) band per joint change."""
    passed = [np.ones(len(value))] + [ramp(value, *b) for b in bounds] + [np.zeros(len(value))]
    return {n: passed[i] - passed[i + 1] for i, n in enumerate(names)}


def torso(p):
    return _chain(p[:, 1], ['hips', 'spine', 'chest'], [(.29, .36), (.37, .45)])


def arm(p):
    side = np.where(p[:, 0] >= 0, 1, 0)
    w = _chain(np.abs(p[:, 0]), ['Shoulder', 'UpperArm', 'LowerArm', 'Hand'],
               [(.075, .135), (.180, .230), (.293, .317)])
    return {s + n: v * (side == k) for n, v in w.items() for s, k in (('left', 1), ('right', 0))}


def stuck_to(point, weights):
    """Move a small hard piece as one, with the cloth it is pinned to."""
    at = weights(np.array([point], float))
    return lambda p: {n: np.full(len(p), w[0]) for n, w in at.items()}


def torso_and_arms(p):
    """For garments made in one piece with their sleeves."""
    x, y = np.abs(p[:, 0]), p[:, 1]
    # The underside of a sleeve hangs lower than the armpit, so past the chest x decides.
    sleeve = np.maximum(ramp(y, .425, .470), ramp(x, .125, .150) * ramp(y, .395, .430))
    out = ramp(x, .055, .125) * sleeve
    w = {n: v * (1 - out) for n, v in torso(p).items()}
    w.update({n: v * out for n, v in arm(p).items()})
    return w


def legs(p):
    left = ramp(p[:, 0], -.02, .02)
    w = _chain(-p[:, 1], ['hips', 'UpperLeg', 'LowerLeg', 'Foot'],
               [(-.285, -.225), (-.175, -.125), (-.055, -.025)])
    out = {'hips': w.pop('hips')}
    for n, v in w.items():
        out['left' + n], out['right' + n] = v * left, v * (1 - left)
    return out


def skin(weights, names, count):
    """Turn {joint: weight} into four joint indices and weights per vertex."""
    full = np.zeros((count, len(names)))
    for joint, w in weights.items():
        full[:, names.index(joint)] = w
    top = np.argsort(-full, 1)[:, :4]
    w = np.take_along_axis(full, top, 1)
    w /= w.sum(1, keepdims=True)
    # Quantise to bytes that still sum to exactly 255.
    w = np.round(w * 255).astype(int)
    w[:, 0] += 255 - w.sum(1)
    return np.where(w > 0, top, 0).astype(np.uint8), w.astype(np.uint8)
