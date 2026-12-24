"""Math, rig, posing and timing helpers for the action clips.

Clips are written as functions of time over a small pose vocabulary: torso
angles, hand targets and foot targets. Two-bone IK turns those into bone
rotations, so one clip fits any rig with the same bone names whatever its
proportions. Only hips are translated.

Space: Y up, character faces +Z, its left side is +X, metres, feet at y=0.
Units in clips: degrees; hand targets in arm lengths from the shoulder in chest
space; hips and foot offsets in leg lengths. Side channels are written for the
left side and mirrored for the right.
"""

from __future__ import annotations

import math

TAU = math.tau

# ---------------------------------------------------------------- vectors


def add(a, b):
    return tuple(x + y for x, y in zip(a, b))


def sub(a, b):
    return tuple(x - y for x, y in zip(a, b))


def mul(a, k):
    return tuple(x * k for x in a)


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def length(a):
    return math.sqrt(dot(a, a))


def unit(a):
    size = length(a)
    return mul(a, 1 / size) if size > 1e-9 else (0.0, 0.0, 0.0)


def reject(a, axis):
    """Part of a that is perpendicular to the unit vector axis."""
    return sub(a, mul(axis, dot(a, axis)))


# ------------------------------------------------- quaternions (x, y, z, w)


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def qinv(q):
    return (-q[0], -q[1], -q[2], q[3])


def rotate(q, v):
    return qmul(qmul(q, (*v, 0.0)), qinv(q))[:3]


def turn(axis, degrees):
    half = math.radians(degrees) / 2
    return (*mul(axis, math.sin(half)), math.cos(half))


def euler(angles):
    """Yaw, then pitch, then roll: x nods down, y turns left, z tilts right."""
    x, y, z = angles
    return qmul(
        turn((0, 1, 0), y), qmul(turn((1, 0, 0), x), turn((0, 0, 1), -z))
    )


def qframe(x, y, z):
    """Quaternion of the rotation whose columns are x, y, z."""
    trace = x[0] + y[1] + z[2]
    if trace > 0:
        s = math.sqrt(trace + 1) * 2
        q = ((y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4)
    elif x[0] > y[1] and x[0] > z[2]:
        s = math.sqrt(1 + x[0] - y[1] - z[2]) * 2
        q = (s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s)
    elif y[1] > z[2]:
        s = math.sqrt(1 + y[1] - x[0] - z[2]) * 2
        q = ((y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s)
    else:
        s = math.sqrt(1 + z[2] - x[0] - y[1]) * 2
        q = ((z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s)
    return q


def aim(from_dir, from_side, to_dir, to_side):
    """Rotation taking one (direction, bend side) pair to another."""

    def basis(direction, side):
        d = unit(direction)
        s = unit(reject(side, d))
        return qframe(d, s, cross(d, s))

    return qmul(basis(to_dir, to_side), qinv(basis(from_dir, from_side)))


# ---------------------------------------------------------------- the rig

SIDES = (("left", 1), ("right", -1))


class Rig:
    """T-pose skeleton with identity rest rotations: name -> (parent, joint position).

    ball and heel are where the stiff boot rolls, measured from the ankle; seat is the hip
    height when sitting on the floor.
    """

    def __init__(self, bones, ball=0.14, heel=0.07, seat=0.13):
        self.bones = bones
        self.ball, self.heel, self.seat = ball, heel, seat
        self.arm = self.span("leftUpperArm", "leftLowerArm", "leftHand")
        self.leg = self.span("leftUpperLeg", "leftLowerLeg", "leftFoot")

    def at(self, name):
        return self.bones[name][1]

    def span(self, *chain):
        return sum(length(sub(self.at(b), self.at(a))) for a, b in zip(chain, chain[1:]))


def reference_rig():
    """The joint positions that all Dorka character models share."""
    bones = {
        "root": (None, (0, 0, 0)),
        "hips": ("root", (0, 0.39, 0)),
        "spine": ("hips", (0, 0.468, 0)),
        "chest": ("spine", (0, 0.572, 0)),
        "neck": ("chest", (0, 0.728, 0)),
        "head": ("neck", (0, 0.78, 0)),
    }
    for side, s in SIDES:
        for bone, parent, (x, y) in (
            ("Shoulder", "chest", (0.0585, 0.676)),
            ("UpperArm", f"{side}Shoulder", (0.1365, 0.676)),
            ("LowerArm", f"{side}UpperArm", (0.2665, 0.676)),
            ("Hand", f"{side}LowerArm", (0.3965, 0.676)),
            ("UpperLeg", "hips", (0.0936, 0.377)),
            ("LowerLeg", f"{side}UpperLeg", (0.0936, 0.234)),
            ("Foot", f"{side}LowerLeg", (0.0936, 0.091)),
        ):
            bones[side + bone] = (parent, (s * x, y, 0))
    return Rig(bones)


# --------------------------------------------------------------- posing


def stand():
    """Neutral pose. Every clip starts from this and changes channels."""
    pose = {name: (0, 0, 0) for name in ("move", "hips", "spine", "chest", "neck", "head")}
    pose["sit"] = 0.0
    pose["grip"] = 0.0  # 1 keeps hands level, palms facing, to carry a box
    for side, _ in SIDES:
        pose |= {
            f"shoulder.{side}": (0, 0, 0),
            f"hand.{side}": (0.42, -0.86, 0.10),
            f"elbow.{side}": (0.5, 0, -1),
            f"wrist.{side}": (0, 0, 0),
            f"palm.{side}": 0.0,
            f"foot.{side}": (0.02, 0, 0),
            f"pitch.{side}": 0.0,
            f"toe.{side}": 8.0,
            f"knee.{side}": (1, 0, -0.12),  # hinge axis; bends forward about it
        }
    return pose


def limb(root, target, upper, lower, bend):
    """Two-bone IK. Returns the directions of the upper and lower bone."""
    reach = sub(target, root)
    span = min(max(length(reach), abs(upper - lower) + 1e-4), (upper + lower) * 0.998)
    line = unit(reach)
    side = unit(reject(bend, line))
    along = (upper**2 - lower**2 + span**2) / (2 * span)
    out = math.sqrt(max(upper**2 - along**2, 0))
    joint = add(mul(line, along), mul(side, out))
    return unit(joint), unit(sub(mul(line, span), joint)), side


def solve(rig, pose):
    """Pose -> (hips translation, {bone: local rotation}, {bone: joint position})."""
    still = (0.0, 0.0, 0.0, 1.0)
    # Model-space rotations and joint positions.
    spin, place = {"root": still}, {"root": rig.at("root")}

    def hang(name, change=None, local=(0, 0, 0)):
        parent, rest = rig.bones[name]
        place[name] = add(place[parent], rotate(spin[parent], sub(rest, rig.at(parent))))
        spin[name] = change or qmul(spin[parent], euler(local))

    hips = rig.at("hips")
    drop = (0, (rig.seat - hips[1]) * pose["sit"], 0)
    place["hips"] = add(add(hips, drop), mul(pose["move"], rig.leg))
    spin["hips"] = euler(pose["hips"])
    for name in ("spine", "chest", "neck", "head"):
        hang(name, local=pose[name])

    for side, s in SIDES:
        flip = lambda v: (s * v[0], v[1], v[2])
        turned = lambda v: (v[0], s * v[1], s * v[2])
        name = lambda channel: f"{channel}.{side}"

        hang(f"{side}Shoulder", local=turned(pose[name("shoulder")]))
        upper, lower, hand = (side + bone for bone in ("UpperArm", "LowerArm", "Hand"))
        a, b, c = map(rig.at, (upper, lower, hand))
        hang(upper)
        chest = spin["chest"]
        target = add(place[upper], rotate(chest, mul(flip(pose[name("hand")]), rig.arm)))
        elbow = rotate(chest, flip(pose[name("elbow")]))
        up, low, _ = limb(place[upper], target, length(sub(b, a)), length(sub(c, b)), elbow)
        spin[upper] = aim(sub(b, a), (0, 0, -1), up, elbow)
        roll = s * pose[name("palm")]
        hang(lower, qmul(turn(low, roll / 2), aim(sub(c, b), (0, 0, -1), low, elbow)))
        if pose["grip"]:
            hang(hand, aim((s, 0, 0), (0, -1, 0), (0, 0, 1), (-s, 0, 0)))
        else:
            hang(hand, qmul(turn(low, roll / 2), qmul(spin[lower], euler(turned(pose[name("wrist")])))))

        upper, lower, foot = (side + bone for bone in ("UpperLeg", "LowerLeg", "Foot"))
        a, b, c = map(rig.at, (upper, lower, foot))
        hang(upper)
        pitch = pose[name("pitch")]
        sole = qmul(turn((0, 1, 0), s * pose[name("toe")]), turn((1, 0, 0), pitch))
        # The foot rolls over the ball when the toe drops, the heel when it lifts.
        pivot = (0, -c[1], rig.ball if pitch > 0 else -rig.heel)
        flat = turn((0, 1, 0), s * pose[name("toe")])
        ankle = add(c, mul(flip(pose[name("foot")]), rig.leg))
        ankle = add(ankle, sub(rotate(flat, pivot), rotate(sole, pivot)))
        # A hinge has no dead direction, unlike a point for the knee to aim at.
        line = sub(ankle, place[upper])
        knee = flip(cross(flip(line), pose[name("knee")]))
        up, low, _ = limb(place[upper], ankle, length(sub(b, a)), length(sub(c, b)), knee)
        spin[upper] = aim(sub(b, a), (0, 0, 1), up, knee)
        hang(lower, aim(sub(c, b), (0, 0, 1), low, knee))
        hang(foot, sole)

    local = {
        name: qmul(qinv(spin[parent]), spin[name])
        for name, (parent, _) in rig.bones.items()
        if parent
    }
    return sub(place["hips"], rig.at("root")), local, place


# --------------------------------------------------------------- timing


def curve(t, keys, period=None):
    """Smooth value through (time, value) keys that never overshoots a key.

    Equal neighbours therefore hold still. With a period the curve wraps.
    """
    scalar = not isinstance(keys[0][1], tuple)
    points = [(at, (value,) if scalar else value) for at, value in keys]
    if period:
        t %= period
        before = [(at - period, v) for at, v in points[-2:]]
        after = [(at + period, v) for at, v in points[:2]]
        points = before + points + after
    if t <= points[0][0]:
        out = points[0][1]
    elif t >= points[-1][0]:
        out = points[-1][1]
    else:
        i = max(k for k in range(len(points) - 1) if points[k][0] <= t)
        (t0, v0), (t1, v1) = points[i], points[i + 1]
        width = t1 - t0
        u = (t - t0) / width

        def slope(k, axis):
            if k in (0, len(points) - 1):
                return 0.0
            (ta, a), (tb, b), (tc, c) = points[k - 1 : k + 2]
            left, right = (b[axis] - a[axis]) / (tb - ta), (c[axis] - b[axis]) / (tc - tb)
            return 2 * left * right / (left + right) if left * right > 0 else 0.0

        out = tuple(
            v0[x] * (1 + 2 * u) * (1 - u) ** 2
            + slope(i, x) * width * u * (1 - u) ** 2
            + v1[x] * u * u * (3 - 2 * u)
            - slope(i + 1, x) * width * u * u * (1 - u)
            for x in range(len(v0))
        )
    return out[0] if scalar else out


def hop(t, start, end, height):
    """Ballistic arc: zero outside start..end."""
    u = (t - start) / (end - start)
    return 4 * height * u * (1 - u) if 0 < u < 1 else 0.0


def wave(t, period, phase=0.0):
    return math.sin(TAU * (t / period - phase))


def nudge(pose, channel, amount):
    pose[channel] = add(pose[channel], amount)


def layer(pose, amount, **channels):
    """Blend channels towards the given values. Dots are written as underscores."""
    for key, value in channels.items():
        channel = key.replace("_", ".")
        pose[channel] = blend(pose[channel], value, amount)


def blend(a, b, k):
    if isinstance(a, tuple):
        return add(mul(a, 1 - k), mul(b, k))
    return a * (1 - k) + b * k


def breathe(pose, t, period, depth=1.0):
    """Chest leads, head and arms follow slightly later."""
    chest, late = wave(t, period), wave(t, period, 0.08)
    nudge(pose, "move", (0, 0.010 * depth * (chest - 1), 0))
    nudge(pose, "chest", (-2.0 * depth * chest, 0, 0))
    nudge(pose, "head", (1.5 * depth * late, 0, 0))
    for side, _ in SIDES:
        nudge(pose, f"shoulder.{side}", (0, 0, -2.6 * depth * chest))


def drift(pose, t, period, amount=1.0):
    """Small uneven movement, so that a held pose never freezes. Loops with period."""
    a = wave(t, period, 0.10) + 0.6 * wave(t, period / 2, 0.35) + 0.4 * wave(t, period / 3, 0.72)
    b = wave(t, period, 0.45) + 0.6 * wave(t, period / 3, 0.15) + 0.4 * wave(t, period / 4, 0.50)
    nudge(pose, "head", (0.9 * amount * b, 1.6 * amount * a, 1.0 * amount * b))
    nudge(pose, "chest", (0, 0.7 * amount * a, 0.5 * amount * b))
    nudge(pose, "hand.left", (0.010 * amount * a, 0, 0.014 * amount * b))
    nudge(pose, "hand.right", (0.010 * amount * b, 0, -0.014 * amount * a))


def lean(pose, amount):
    """Rest on one leg: hips over it, shoulders level out, the other heel lifts."""
    nudge(pose, "move", (0.075 * amount, -0.022 * abs(amount), 0))
    nudge(pose, "hips", (0, 0, 3.6 * amount))
    nudge(pose, "chest", (0, 0, -5.0 * amount))
    nudge(pose, "head", (0, 0, 2.2 * amount))
    free = "right" if amount > 0 else "left"
    pose[f"pitch.{free}"] += 11 * abs(amount)
