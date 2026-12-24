"""Bake Dorka's character action clips to a mesh-free GLB.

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

import argparse
import json
import math
import struct
from pathlib import Path

OUTPUT = Path(__file__).parents[1] / "apps/cowork-desktop/assets/characters3d"
FPS = 30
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


# ---------------------------------------------------------------- clips

CLIPS = {}


def clip(name, seconds, loop=True, loose=1.0, **notes):
    """Register a clip. loose is how far the wrists trail behind the arms."""

    def register(pose_at):
        CLIPS[name] = {"at": pose_at, "seconds": seconds, "loop": loop, "loose": loose, **notes}
        return pose_at

    return register


@clip("idle", 12.0)
def idle(t):
    """Weight goes from leg to leg, a look to each side, then a good stretch."""
    p = stand()
    breathe(p, t, 3.0)
    drift(p, t, 12.0)
    lean(p, curve(t, [(0, 0), (0.8, 0.9), (3.2, 1), (4.2, -0.9), (7.0, -1), (7.8, 0), (11.4, 0)], 12.0))
    look = curve(t, [(0.3, 0), (1.3, 0), (1.65, 24), (2.8, 22), (3.2, 0), (4.9, 0), (5.25, -26), (6.4, -23), (6.8, 0)], 12.0)
    tip = curve(t, [(1.3, 0), (1.48, 5), (1.8, 0), (4.9, 0), (5.08, 5), (5.4, 0)], 12.0)
    nudge(p, "head", (tip, look, look * 0.18))
    # The chest follows the look a little later.
    turned = curve(t, [(0.3, 0), (1.45, 0), (2.0, 7), (2.9, 6), (3.5, 0), (5.05, 0), (5.6, -7), (6.5, -6), (7.1, 0)], 12.0)
    nudge(p, "chest", (0, turned, 0))

    wind = curve(t, [(7.9, 0), (8.25, 1), (8.55, 0)], 12.0)
    reach = curve(t, [(8.2, 0), (8.9, 1), (10.0, 1.06), (10.45, 0)], 12.0)
    drop = curve(t, [(10.15, 0), (10.6, 1), (11.3, 0)], 12.0)
    nudge(p, "chest", (7 * wind - 13 * reach + 6 * drop, 0, 0))
    nudge(p, "head", (6 * wind - 9 * reach + 7 * drop, 0, 3 * reach))
    nudge(p, "move", (0, -0.05 * wind + 0.10 * reach - 0.05 * drop, 0.03 * reach))
    for side, _ in SIDES:
        layer(p, reach, **{f"hand_{side}": (0.95, -0.16, 0.12), f"elbow_{side}": (0.2, -1, -0.5), f"palm_{side}": -40.0})
        nudge(p, f"shoulder.{side}", (0, 0, -13 * reach + 6 * drop))
        p[f"pitch.{side}"] += 15 * max(0, reach)
    return p


# The app moves a character at 1.9 m/s, a trot for legs this short, so there is
# a brief moment with both feet off the floor.
WALK = 0.4  # seconds per two steps
STANCE = 0.36  # share of the cycle that a foot is planted
STEP = 0.478  # leg lengths ahead of and behind the hips


@clip("walk", WALK, loose=0.35)
def walk(t):
    """A bouncy trot with bent arms. The head stays steadier than the body."""
    p = stand()
    phase = t / WALK
    swing = math.cos(TAU * phase)  # +1 when the left foot is ahead
    bounce = math.cos(2 * TAU * (phase - STANCE / 2))  # +1 at the middle of each stance
    p["move"] = (0.05 * wave(t, WALK, STANCE / 2 - 0.25), -0.10 - 0.07 * bounce, 0)
    p["hips"] = (7, -13 * swing, -4 * wave(t, WALK))
    p["spine"] = (2, 6 * swing, 0)
    p["chest"] = (4 + 2.5 * bounce, 20 * swing, 5 * wave(t, WALK))
    late = math.cos(2 * TAU * (phase - STANCE / 2 - 0.09))
    p["head"] = (-11 + 3.5 * late, -13 * swing, -2 * wave(t, WALK, 0.06))
    for side, offset in (("left", 0.0), ("right", 0.5)):
        u = (phase + offset) % 1
        if u < STANCE:
            z, lift = STEP * (1 - 2 * u / STANCE), 0.0
        else:
            v = (u - STANCE) / (1 - STANCE)
            z = STEP * (-1 + 2 * v * v * (3 - 2 * v))
            lift = 0.26 * math.sin(math.pi * v) ** 1.5
        p[f"foot.{side}"] = (-0.05, lift, z)
        p[f"pitch.{side}"] = curve(u, [(0, -12), (0.10, 0), (0.18, 0), (0.50, 32), (0.94, -12)], 1.0)
        p[f"toe.{side}"] = 4.0
        arm = math.cos(TAU * (phase + offset - 0.05))  # +1 swung back
        p[f"hand.{side}"] = blend((0.10, -0.42, 0.74), (0.46, -0.66, -0.36), (arm + 1) / 2)
        p[f"elbow.{side}"] = (0.75, -0.2, -1)
        p[f"palm.{side}"] = -20.0
        p[f"shoulder.{side}"] = (0, -7 * arm, -3 - 3 * bounce)
    return p


@clip("work", 12.0, loose=0.0, props=["laptop"], enter="work_in", exit="work_out")
def work(t):
    """Types in bursts, reads, thinks with a hand at the chin, gets it, types on."""
    p = stand()
    breathe(p, t, 4.0, 0.8)
    drift(p, t, 12.0, 0.7)
    p["sit"] = 1.0
    typing = curve(t, [(0, 1), (3.2, 1), (3.5, 0), (7.9, 0), (8.15, 1), (11.99, 1)], 12.0)
    read = curve(t, [(3.2, 0), (3.6, 1), (4.7, 1), (5.2, 0)], 12.0)
    think = curve(t, [(4.6, 0), (5.2, 1), (7.0, 1), (7.4, 0)], 12.0)
    idea = curve(t, [(7.0, 0), (7.3, 1), (7.75, 0)], 12.0)
    rush = curve(t, [(8.0, 0), (8.5, 1), (10.6, 1), (11.1, 0)], 12.0)
    final = curve(t, [(11.0, 0), (11.12, 1), (11.3, 0)], 12.0)

    p["hips"] = (-6, 0, 0)
    p["spine"] = (10 + 3 * rush - 5 * think, 0, 0)
    nudge(p, "chest", (6 + 5 * rush + 5 * read - 5 * think - 9 * idea, 6 * think, -4 * think))
    scan = curve(t, [(0, -4), (0.9, 5), (1.7, -4), (2.6, 5), (3.5, -8), (4.1, 7), (4.6, -5), (5.2, 0), (7.6, 0), (8.6, 5), (9.4, -4), (10.3, 5), (11.1, 0)], 12.0)
    beat = wave(t, 0.5)
    nudge(p, "head", (3 + 3 * rush + 4 * read - 10 * think - 12 * idea + 1.3 * beat * typing + 7 * final, scan + 13 * think, 9 * think - 3 * read))
    nudge(p, "move", (0, 0.025 * idea, 0))
    for side, phase in (("left", 0.0), ("right", 0.5)):
        tap = max(0.0, wave(t, 0.25, phase)) * typing * (0.75 + 0.35 * rush)
        reach = curve(t, [(0, 0.02), (0.7, 0.09), (1.3, -0.04), (2.1, 0.06), (3.0, 0), (8.4, 0.08), (9.0, -0.04), (9.7, 0.08), (10.5, 0)], 12.0)
        shift = reach if side == "left" else -reach
        p[f"hand.{side}"] = (-0.10 + shift, -0.52 + 0.11 * tap, 0.66)
        p[f"elbow.{side}"] = (1, -0.5, -0.4)
        p[f"wrist.{side}"] = (0, 0, 10 - 24 * tap)
        p[f"foot.{side}"] = (0.42, 0.0, 0.86)
        p[f"toe.{side}"] = 24.0
        p[f"knee.{side}"] = (1, -0.5, 0)
        # Feet wag while thinking.
        wag = wave(t, 0.8, phase) * think
        p[f"pitch.{side}"] = -62.0 + 5 * wag
        p[f"toe.{side}"] += 9 * wag
    nudge(p, "hand.right", (0, 0.42 * final, 0))
    layer(p, think, hand_right=(-0.40, 0.10, 0.84), elbow_right=(0.6, -1, -0.1), wrist_right=(0, 0, -25), palm_right=-50.0)
    layer(p, idea, hand_right=(0.30, 0.42, 0.72), elbow_right=(1, -0.8, -0.2), palm_right=-80.0)
    return p


def laptop_in_hand():
    """Standing, with the laptop held where work puts it."""
    p = stand()
    for side, _ in SIDES:
        p[f"hand.{side}"] = (0.08, -0.50, 0.70)
        p[f"elbow.{side}"] = (1, -0.5, -0.4)
        p[f"palm.{side}"] = -40.0
    p["head"] = (8, 0, 0)
    return p


def between(a, b, amounts):
    """Blend two poses with a separate amount per channel; "" is the default."""
    return {k: blend(a[k], b[k], amounts.get(k, amounts[""])) for k in a}


@clip("work_in", 1.0, loop=False, loose=0.0)
def work_in(t):
    """One foot out, drop to the floor, bounce, settle at the keys."""
    end = 1.0
    p = between(
        laptop_in_hand(),
        work(0.0),
        {
            "": curve(t, [(0.10, 0), (0.62, 1)]),
            "sit": curve(t, [(0.06, 0), (0.50, 1)]) ** 1.3,
            "foot.left": curve(t, [(0.02, 0), (0.34, 1)]),
            "pitch.left": curve(t, [(0.10, 0), (0.42, 1)]),
            "foot.right": curve(t, [(0.22, 0), (0.54, 1)]),
            "pitch.right": curve(t, [(0.28, 0), (0.60, 1)]),
            "head": curve(t, [(0.30, 0), (0.90, 1)]),
            "hand.left": curve(t, [(0.60, 0), (0.92, 1)]),
            "hand.right": curve(t, [(0.66, 0), (0.96, 1)]),
        },
    )
    bounce = curve(t, [(0.46, 0), (0.56, 1), (0.70, -0.35), (0.84, 0)])
    brace = curve(t, [(0, 0), (0.26, 1), (0.52, 0)])
    nudge(p, "foot.left", (0, 0.30 * hop(t, 0.02, 0.34, 1), 0))
    nudge(p, "foot.right", (0, 0.24 * hop(t, 0.22, 0.54, 1), 0))
    nudge(p, "move", (0, 0.05 * hop(t, 0.50, 0.70, 1), -0.10 * brace))
    nudge(p, "hips", (10 * brace, 0, 0))
    nudge(p, "chest", (12 * brace + 7 * bounce, 0, 0))
    nudge(p, "head", (-10 * brace + 11 * bounce, 0, 0))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, 9 * bounce))
        p[f"pitch.{side}"] -= 9 * bounce
    return p if t < end else work(0.0)


@clip("work_out", 0.9, loop=False, loose=0.0)
def work_out(t):
    """Rock forward, pull the feet under, push up a little too far, settle."""
    p = between(
        work(0.0),
        laptop_in_hand(),
        {
            "": curve(t, [(0.16, 0), (0.62, 1)]),
            "sit": curve(t, [(0.10, 0), (0.56, 1)]),
            "foot.right": curve(t, [(0.14, 0), (0.46, 1)]),
            "pitch.right": curve(t, [(0.04, 0), (0.44, 1)]),
            "foot.left": curve(t, [(0.24, 0), (0.56, 1)]),
            "pitch.left": curve(t, [(0.14, 0), (0.54, 1)]),
        },
    )
    rock = curve(t, [(0, 0), (0.28, 1), (0.56, 0)])
    rise = curve(t, [(0.50, 0), (0.64, 1), (0.82, 0)])
    nudge(p, "foot.right", (0, 0.16 * hop(t, 0.14, 0.46, 1), 0))
    nudge(p, "foot.left", (0, 0.16 * hop(t, 0.24, 0.56, 1), 0))
    nudge(p, "move", (0, 0.05 * rise, 0.10 * rock))
    nudge(p, "chest", (20 * rock - 6 * rise, 0, 0))
    nudge(p, "head", (-10 * rock - 6 * rise, 0, 0))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 12 * rise
        nudge(p, f"shoulder.{side}", (0, 0, -7 * rise))
    return p


def gesture(rest, out, amount, lift=0.22):
    """Move a hand between two poses on an arc instead of a straight line."""
    arc = 4 * max(0.0, amount) * max(0.0, 1 - amount)
    return add(blend(rest, out, amount), (0.10 * arc, 0, lift * arc))


@clip("talk", 8.0)
def talk(t):
    """Offers a point with one hand, weighs it with the other, sums up with both."""
    p = stand()
    breathe(p, t, 2.0, 0.8)
    drift(p, t, 8.0)
    lean(p, curve(t, [(0, 0.2), (0.6, 0.9), (2.2, 0.8), (2.9, -0.9), (4.6, -0.8), (5.3, 0), (7.4, 0)], 8.0))
    left = curve(t, [(0.1, 0), (0.3, -0.10), (0.65, 1.08), (0.9, 1), (2.1, 1), (2.6, 0.15), (4.9, 0.1), (5.1, 0), (5.45, 1.06), (5.7, 1), (6.9, 1), (7.4, 0)], 8.0)
    right = curve(t, [(2.3, 0), (2.5, -0.10), (2.85, 1.08), (3.1, 1), (4.4, 1), (5.0, 0.2), (5.45, 1.06), (5.7, 1), (6.9, 1), (7.4, 0)], 8.0)
    both = curve(t, [(5.0, 0), (5.45, 1), (6.9, 1), (7.4, 0)], 8.0)
    # Three beats per point, each softer than the last.
    beats = sum(k * curve(t, [(at - 0.12, 0), (at, 1), (at + 0.26, 0)], 8.0)
                for at, k in ((1.05, 1), (1.45, 0.8), (1.85, 0.5), (3.25, 1), (3.65, 0.8), (4.05, 0.5), (5.95, 1), (6.4, 0.8)))
    for side, up in (("left", left), ("right", right)):
        out = blend((0.66, -0.16, 0.58), (0.86, -0.08, 0.42), both)
        out = add(out, (0.05 * beats, -0.17 * beats, 0.06 * beats))
        p[f"hand.{side}"] = gesture(p[f"hand.{side}"], out, up)
        layer(p, max(0, min(1, up)), **{f"elbow_{side}": (0.5, -0.8, -0.6), f"palm_{side}": -100.0})
        nudge(p, f"shoulder.{side}", (0, 0, -8 * max(0, up) * (0.6 + 0.6 * both)))
    aim_at = curve(t, [(0.2, 0), (0.7, 17), (2.2, 14), (2.9, -17), (4.5, -14), (5.4, 0), (7.4, 0)], 8.0)
    nudge(p, "chest", (4 * max(left, right) + 3 * beats - 5 * both, aim_at * 0.55, 0))
    nudge(p, "head", (6 * beats - 5 * both, aim_at, -aim_at * 0.35 + 5 * both))
    nod = curve(t, [(7.2, 0), (7.4, 9), (7.6, 0), (7.75, 5), (7.95, 0)], 8.0)
    nudge(p, "head", (nod, 0, 0))
    nudge(p, "move", (0, -0.03 * beats, 0.02 * max(left, right)))
    return p


@clip("inspect", 10.0, loose=0.0, props=["tablet"])
def inspect(t):
    """Swipes through pages, leans in on a find, looks around, taps to note it."""
    p = stand()
    breathe(p, t, 2.5, 0.8)
    drift(p, t, 10.0, 0.8)
    lean(p, curve(t, [(0, 0.8), (3.2, 0.9), (4.0, 0), (5.6, 0), (6.4, -0.8), (9.0, -0.7), (9.7, 0.7)], 10.0))
    find = curve(t, [(3.3, 0), (3.65, 1), (5.4, 1), (5.9, 0)], 10.0)
    look = curve(t, [(5.8, 0), (6.2, 1), (8.2, 1), (8.6, 0)], 10.0)
    around = curve(t, [(5.8, 0), (6.3, 30), (7.0, 28), (7.5, -24), (8.1, -22), (8.6, 0)], 10.0)
    read = curve(t, [(0, 8), (0.9, -8), (1.1, 8), (2.0, -8), (2.2, 8), (3.2, -5), (3.7, 0), (8.6, 0), (9.2, 5)], 10.0)
    nudge(p, "chest", (5 + 9 * find - 4 * look, 0.3 * around, 0))
    nudge(p, "head", (9 + 5 * find - 15 * look, read + around, 3 + 8 * find - 3 * look))
    nudge(p, "move", (0, -0.03 * find, -0.03 * find))
    p["hand.left"] = (-0.12, -0.42 + 0.02 * wave(t, 2.5) + 0.12 * find, 0.68)
    p["elbow.left"] = (0.9, -0.8, -0.3)
    p["palm.left"] = -100.0
    swipe = sum(curve(t, [(at - 0.25, 0), (at, 1), (at + 0.3, 0)], 10.0) for at in (0.95, 2.05, 3.1))
    tap = sum(curve(t, [(at - 0.12, 0), (at, 1), (at + 0.14, 0)], 10.0) for at in (4.3, 4.65, 8.95, 9.25))
    p["hand.right"] = (-0.10 + 0.32 * swipe, -0.29 + 0.13 * swipe - 0.10 * tap + 0.14 * find, 0.74 - 0.05 * swipe)
    p["elbow.right"] = (1, -0.6, -0.3)
    p["wrist.right"] = (0, 20 * swipe, 6 + 16 * tap)
    # The free hand shades the eyes for the look around.
    layer(p, look, hand_right=(0.30, -0.62, 0.52), wrist_right=(0, 0, 0))
    p["foot.left"] = (0.06, 0, 0.10)
    return p


@clip("success", 2.8, loop=False)
def success(t):
    """Deep crouch, a high jump with thrown arms, landing, a hop and fist pumps."""
    p = stand()
    calm = idle(0.0)
    done = curve(t, [(0, 1), (0.10, 0), (2.05, 0), (2.8, 1)])
    height = hop(t, 0.36, 0.86, 0.80) + hop(t, 1.14, 1.42, 0.20)
    crouch = curve(
        t,
        [(0, 0), (0.24, 0.42), (0.29, 0.42), (0.38, 0), (0.84, 0), (0.95, 0.38), (1.02, 0.36), (1.15, 0.03),
         (1.41, 0.02), (1.50, 0.19), (1.70, -0.01), (1.85, 0.03), (2.05, 0.0)],
    )
    air = min(1.0, height * 3)
    p["move"] = (0, height - crouch - 0.010, -0.10 * crouch)
    p["hips"] = (42 * crouch, 0, 0)
    p["spine"] = (14 * crouch - 5 * air, 0, 0)
    p["chest"] = (26 * crouch - 10 * air, 0, 0)
    p["head"] = (
        curve(t, [(0, 0), (0.24, -16), (0.36, 8), (0.55, -18), (0.80, -6), (0.98, -8), (1.2, -10), (1.52, 6), (1.75, -8), (2.1, -6), (2.8, 0)]),
        0,
        curve(t, [(1.4, 0), (1.7, 9), (2.1, 9), (2.6, 0)]),
    )
    up = curve(t, [(0, 0), (0.24, 0), (0.52, 1), (2.0, 1), (2.6, 0)])
    back = curve(t, [(0, 0), (0.22, 1), (0.28, 1), (0.44, 0)])
    pump = curve(t, [(0.84, 0), (0.98, 1), (1.20, 0), (1.50, 1), (1.72, 0), (1.92, 0.7), (2.1, 0.2)])
    for side, s in SIDES:
        rest = calm[f"hand.{side}"]
        high = (0.66, 0.70 - 0.62 * pump, 0.30 + 0.22 * pump)
        hand = gesture(rest, high, up, 0.25)
        p[f"hand.{side}"] = add(hand, (0.22 * back, 0.24 * back, -0.70 * back))
        p[f"elbow.{side}"] = (0.5 + 0.5 * up, -0.6 * up, -1 + 0.7 * up)
        p[f"shoulder.{side}"] = (0, 0, -18 * up + 8 * back)
        p[f"palm.{side}"] = -50.0 * up
        tuck = hop(t, 0.42, 0.84, 1.0)
        # Knees tuck unevenly, which looks less like a puppet than a mirrored jump.
        p[f"foot.{side}"] = (0.02 + 0.06 * tuck, height + (0.20 if s > 0 else 0.10) * tuck, (-0.24 if s > 0 else -0.05) * tuck)
        # Rolls off the toes and lands on them.
        p[f"pitch.{side}"] = curve(
            t, [(0.24, 0), (0.38, 32), (0.72, 28), (0.92, 0), (1.06, 0), (1.17, 22), (1.34, 20), (1.48, 0)]
        )
    return {k: blend(p[k], calm[k], done) for k in p}


@clip("blocked", 8.0)
def blocked(t):
    """Raises a hand and waves for help, looks about, then sighs and droops."""
    p = stand()
    breathe(p, t, 2.0, 0.6)
    drift(p, t, 8.0)
    ask = curve(t, [(0.1, 0), (0.3, -0.08), (0.7, 1.05), (0.95, 1), (3.3, 1), (3.8, 0)], 8.0)
    waving = curve(t, [(0.8, 0), (1.1, 1), (2.0, 1), (2.3, 0.1), (2.5, 0.8), (3.1, 0.8), (3.4, 0)], 8.0)
    seek = curve(t, [(0.6, 0), (1.0, 12), (1.9, 12), (2.3, -16), (3.1, -16), (3.6, 0)], 8.0)
    inhale = curve(t, [(3.9, 0), (4.5, 1), (4.75, 1), (5.2, 0)], 8.0)
    droop = curve(t, [(0, 0.35), (0.5, 0), (4.6, 0), (5.3, 1), (7.0, 0.9)], 8.0)
    shake = curve(t, [(5.5, 0), (5.8, 14), (6.15, -14), (6.5, 9), (6.85, 0)], 8.0)
    lean(p, -0.8 * max(0, ask))
    high = (0.72 + 0.17 * waving * wave(t, 0.4), 0.52, 0.42)
    p["hand.left"] = gesture(p["hand.left"], high, ask, 0.30)
    layer(p, max(0, min(1, ask)), elbow_left=(1, -0.5, -0.3), palm_left=-80.0)
    nudge(p, "wrist.left", (0, 0, 20 * waving * wave(t, 0.4, 0.15)))
    nudge(p, "shoulder.left", (0, 0, -15 * max(0, ask)))
    nudge(p, "chest", (12 * droop - 9 * inhale - 3 * ask, 0.4 * seek, -5 * ask))
    nudge(p, "spine", (5 * droop, 0, 0))
    nudge(p, "head", (13 * droop - 9 * inhale - 4 * ask, shake + seek, 7 * ask))
    nudge(p, "move", (0, -0.055 * droop, 0))
    p["pitch.left"] += 4 * max(0, ask)
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (-0.06 * droop, 0.05 * inhale, 0.17 * droop))
        nudge(p, f"shoulder.{side}", (0, 0, 11 * droop - 15 * inhale))
    return p


@clip("wait", 8.0, loose=0.4)
def wait(t):
    """Queued: hands folded, rocks on the toes, then taps a foot."""
    p = stand()
    breathe(p, t, 2.0, 0.6)
    drift(p, t, 8.0)
    rocking = curve(t, [(0, 0), (0.4, 1), (3.6, 1), (4.0, 0)], 8.0)
    rock = wave(t, 2.0, 0.05) * rocking
    p["move"] = (0, p["move"][1] + 0.07 * max(rock, 0), 0.07 * rock)
    lean(p, -curve(t, [(3.9, 0), (4.5, 1), (7.3, 1), (7.9, 0)], 8.0))
    for side, _ in SIDES:
        p[f"hand.{side}"] = (-0.40, -0.52 + 0.05 * max(rock, 0), 0.74)
        p[f"elbow.{side}"] = (1, -0.3, -0.5)
        p[f"pitch.{side}"] += 17 * max(rock, 0) - 9 * max(-rock, 0)
    tap = sum(curve(t, [(at - 0.16, 0), (at, 1), (at + 0.12, 0)], 8.0) for at in (4.9, 5.3, 5.7, 6.4, 6.8))
    p["pitch.left"] = p["pitch.left"] * (1 - min(1, 4 * tap)) - 17 * tap if t > 4.6 else p["pitch.left"]
    glance = curve(t, [(0.2, 0), (0.7, 20), (1.7, 20), (2.2, 0), (2.6, -20), (3.5, -20), (4.0, 0), (4.8, 0), (5.2, 14), (6.9, 12), (7.5, 0)], 8.0)
    nudge(p, "head", (-3 - 3 * rock + 2 * tap, glance, glance * 0.3))
    nudge(p, "chest", (-3 - 4 * rock, 0.3 * glance, 0))
    return p


@clip("deliver", 4.0, loose=0.0, props=["parcel"])
def deliver(t):
    """Hugs a parcel, dips, holds it out with a small bow, takes it back."""
    p = stand()
    breathe(p, t, 2.0, 0.6)
    drift(p, t, 4.0, 0.5)
    p["grip"] = 1.0
    dip = curve(t, [(0.5, 0), (0.8, 1), (1.05, 0)], 4.0)
    give = curve(t, [(0.8, 0), (1.2, 1.07), (1.45, 1), (2.7, 1), (3.3, 0)], 4.0)
    bow = curve(t, [(1.6, 0), (1.95, 1), (2.3, 1), (2.65, 0)], 4.0)
    bob = curve(t, [(3.2, 0), (3.4, 1), (3.6, 0)], 4.0)
    nudge(p, "move", (0, -0.09 * dip - 0.02 * give - 0.04 * bob, 0.08 * give - 0.04 * dip))
    nudge(p, "hips", (5 * give + 5 * dip, 0, 0))
    nudge(p, "chest", (8 * give + 5 * dip + 9 * bow, 0, 0))
    nudge(p, "head", (5 - 9 * give + 6 * dip + 15 * bow, 0, 7 * give * (1 - bow)))
    for side, _ in SIDES:
        p[f"hand.{side}"] = (-0.02, -0.46 + 0.20 * give - 0.10 * dip + 0.12 * bow, 0.60 + 0.30 * give - 0.04 * dip)
        p[f"elbow.{side}"] = (1, -0.7, -0.5)
        nudge(p, f"shoulder.{side}", (0, -6 * give, -3 * give))
    return p


@clip("offline", 8.0)
def offline(t):
    """Asleep on its feet: sways, sinks slowly, catches itself, sinks again."""
    p = stand()
    breathe(p, t, 4.0, 1.7)
    sink = curve(t, [(0, 0), (4.9, 1), (5.15, -0.45), (5.5, 0.1), (6.2, 0)], 8.0)
    sway = wave(t, 8.0)
    nudge(p, "move", (0.05 * sway, -0.035 - 0.045 * sink, 0))
    nudge(p, "hips", (2 * sink, 0, 2.5 * sway))
    nudge(p, "spine", (5 + 2 * sink, 0, 0))
    nudge(p, "chest", (6 + 4 * sink, 0, 1.5 * wave(t, 8.0, 0.08)))
    nudge(p, "neck", (2, 0, 0))
    nudge(p, "head", (6 + 10 * sink, 0, 6 + 4 * wave(t, 8.0, 0.14)))
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (-0.05, 0, 0.16 + 0.05 * sink))
        nudge(p, f"shoulder.{side}", (0, 0, 9))
    return p


# --------------------------------------------------------------- output


def moving(spec, t):
    """The clip's pose with wrists that trail behind the hands."""
    pose = spec["at"](t)
    if not spec["loose"]:
        return pose
    # A little in the past: the wrist reacts after the arm has moved.
    step, delay = 0.04, 0.05
    before, after = (
        spec["at"](at % spec["seconds"] if spec["loop"] else min(max(at, 0.0), spec["seconds"]))
        for at in (t - delay - step, t - delay + step)
    )
    for side, _ in SIDES:
        speed = mul(sub(after[f"hand.{side}"], before[f"hand.{side}"]), 1 / (2 * step))
        bend = lambda v: 30 * spec["loose"] * math.tanh(v / 3.5)
        nudge(pose, f"wrist.{side}", (0, bend(-speed[2]), bend(speed[1])))
    return pose


def bake(rig, name):
    """Sample a clip. Loops repeat their first frame at the end."""
    spec = CLIPS[name]
    count = round(spec["seconds"] * FPS)
    times = [i / FPS for i in range(count + 1)]
    frames = []
    for i, t in enumerate(times):
        at = 0.0 if spec["loop"] and i == count else t
        frames.append(solve(rig, moving(spec, at)))
    moves = [frame[0] for frame in frames]
    turns = {}
    for bone in frames[0][1]:
        track = [frame[1][bone] for frame in frames]
        for i in range(1, len(track)):  # stay in one hemisphere for lerp
            if dot(track[i - 1], track[i]) < 0:
                track[i] = mul(track[i], -1)
        turns[bone] = track
    return times, moves, turns, [frame[2] for frame in frames]


def thin(times, values, tolerance):
    """Drop samples that linear interpolation restores within tolerance."""
    if all(length(sub(v, values[0])) <= tolerance for v in values):
        return times[:1], values[:1]
    keep, start = [0], 0
    while start < len(times) - 1:
        end = start + 1
        while end + 1 < len(times):
            far = end + 1
            fits = all(
                length(sub(values[k], blend(values[start], values[far], (k - start) / (far - start)))) <= tolerance
                for k in range(start + 1, far)
            )
            if not fits:
                break
            end = far
        keep.append(end)
        start = end
    return [times[k] for k in keep], [values[k] for k in keep]


def walk_speed(rig):
    """Metres per second at which planted feet do not slide."""
    return 2 * STEP * rig.leg / (STANCE * WALK)


def metadata(rig):
    clips = {}
    for name, spec in CLIPS.items():
        clips[name] = {"loop": spec["loop"]}
        if name == "walk":
            clips[name]["speed"] = round(walk_speed(rig), 3)
        clips[name] |= {key: spec[key] for key in ("props", "enter", "exit") if key in spec}
    return {"version": 1, "clips": clips}


def build(rig):
    """Return the glTF JSON and its binary chunk."""
    names = list(rig.bones)
    index = {name: i for i, name in enumerate(names)}
    nodes = []
    for name in names:
        parent, at = rig.bones[name]
        node = {"name": name, "translation": list(sub(at, rig.at(parent)) if parent else at)}
        children = [index[n] for n in names if rig.bones[n][0] == name]
        if children:
            node["children"] = children
        nodes.append(node)

    blob, views, accessors, animations = bytearray(), [], [], []

    def store(rows, kind):
        flat = [x for row in rows for x in (row if isinstance(row, tuple) else (row,))]
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": 4 * len(flat)})
        blob.extend(struct.pack(f"<{len(flat)}f", *flat))
        accessor = {"bufferView": len(views) - 1, "componentType": 5126, "count": len(rows), "type": kind}
        if kind == "SCALAR":
            accessor |= {"min": [struct.unpack("<f", struct.pack("<f", min(rows)))[0]],
                         "max": [struct.unpack("<f", struct.pack("<f", max(rows)))[0]]}
        accessors.append(accessor)
        return len(accessors) - 1

    for name, spec in CLIPS.items():
        times, moves, turns, _ = bake(rig, name)
        samplers, channels = [], []
        tracks = [("hips", "translation", moves, 0.0004)]
        tracks += [(bone, "rotation", track, 0.0012) for bone, track in turns.items()]
        for bone, path, values, tolerance in tracks:
            at, kept = thin(times, values, tolerance)
            if path == "rotation":
                kept = [unit(q) for q in kept]
            samplers.append({"input": store(at, "SCALAR"), "output": store(kept, "VEC4" if path == "rotation" else "VEC3"),
                             "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": index[bone], "path": path}})
        animations.append({"name": name, "samplers": samplers, "channels": channels})

    return {
        "asset": {"version": "2.0", "generator": "Dorka build_character_clips.py"},
        "scene": 0,
        "scenes": [{"nodes": [index[n] for n in names if rig.bones[n][0] is None]}],
        "nodes": nodes,
        "buffers": [{"byteLength": len(blob)}],
        "bufferViews": views,
        "accessors": accessors,
        "animations": animations,
    }, bytes(blob)


def write_glb(path, document, blob):
    text = json.dumps(document, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    blob += b"\0" * (-len(blob) % 4)
    with open(path, "wb") as out:
        out.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(blob)))
        out.write(struct.pack("<I4s", len(text), b"JSON") + text)
        out.write(struct.pack("<I4s", len(blob), b"BIN\0") + blob)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("folder", type=Path, nargs="?", default=OUTPUT)
    args = parser.parse_args()
    rig = reference_rig()
    args.folder.mkdir(parents=True, exist_ok=True)
    target = args.folder / "clips.glb"
    write_glb(target, *build(rig))
    (args.folder / "clips.json").write_text(json.dumps(metadata(rig), indent=1) + "\n", encoding="utf-8")
    print(f"{target}: {len(CLIPS)} clips, {target.stat().st_size / 1024:.0f} KiB")


if __name__ == "__main__":
    main()
