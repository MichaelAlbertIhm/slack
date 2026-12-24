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


def garment(p):
    """A torso piece whose hem gives way to the thighs instead of being pierced."""
    w = torso(p)
    hem = .45 * ramp(-p[:, 1], -.335, -.250)
    left = ramp(p[:, 0], -.05, .05)
    w = {n: v * (1 - hem) for n, v in w.items()}
    w['leftUpperLeg'], w['rightUpperLeg'] = hem * left, hem * (1 - left)
    return w


def arm(p):
    left = p[:, 0] >= 0
    w = _chain(np.abs(p[:, 0]), ['Shoulder', 'UpperArm', 'LowerArm', 'Hand'],
               [(.070, .130), (.175, .235), (.293, .317)])
    return {s + n: v * (left == (s == 'left')) for n, v in w.items() for s in ('left', 'right')}


def hand(p):
    left = p[:, 0] >= 0
    return {'leftHand': left * 1.0, 'rightHand': ~left * 1.0}


def leg(p):
    """Trousers and socks: each vertex follows the leg on its own side."""
    left = p[:, 0] >= 0
    w = _chain(-p[:, 1], ['hips', 'UpperLeg', 'LowerLeg', 'Foot'],
               [(-.290, -.235), (-.185, -.115), (-.060, -.025)])
    out = {'hips': w.pop('hips')}
    out.update({s + n: v * (left == (s == 'left')) for n, v in w.items() for s in ('left', 'right')})
    return out


def pelvis(p):
    """The seat of the trousers, shared softly between both thighs."""
    left = ramp(p[:, 0], -.045, .045)
    down = .75 * ramp(-p[:, 1], -.290, -.225)
    return {'hips': 1 - down, 'leftUpperLeg': down * left, 'rightUpperLeg': down * (1 - left)}


def foot(p):
    left = p[:, 0] >= 0
    up = ramp(p[:, 1], .030, .085)
    return {s + n: v * (left == (s == 'left')) for n, v in (('Foot', 1 - up), ('LowerLeg', up))
            for s in ('left', 'right')}


def stuck_to(point, weights):
    """Move a small hard piece as one, with the cloth it is pinned to."""
    at = weights(np.array([point], float))
    return lambda p: {n: np.full(len(p), w[0]) for n, w in at.items()}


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
