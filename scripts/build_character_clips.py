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

    ball and heel are distances from the ankle along the foot; seat is the hip
    height when sitting on the floor.
    """

    def __init__(self, bones, ball=0.09, heel=0.04, seat=0.13):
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
        "hips": ("root", (0, 0.351, 0)),
        "spine": ("hips", (0, 0.429, 0)),
        "chest": ("spine", (0, 0.533, 0)),
        "neck": ("chest", (0, 0.689, 0)),
        "head": ("neck", (0, 0.741, 0)),
    }
    for side, s in SIDES:
        for bone, parent, (x, y) in (
            ("Shoulder", "chest", (0.0585, 0.637)),
            ("UpperArm", f"{side}Shoulder", (0.1365, 0.637)),
            ("LowerArm", f"{side}UpperArm", (0.2535, 0.637)),
            ("Hand", f"{side}LowerArm", (0.364, 0.637)),
            ("UpperLeg", "hips", (0.0936, 0.338)),
            ("LowerLeg", f"{side}UpperLeg", (0.0936, 0.2145)),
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
            f"knee.{side}": (0.12, 0, 1),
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
        lean = lambda v: (v[0], s * v[1], s * v[2])
        name = lambda channel: f"{channel}.{side}"

        hang(f"{side}Shoulder", local=lean(pose[name("shoulder")]))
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
            hang(hand, qmul(turn(low, roll / 2), qmul(spin[lower], euler(lean(pose[name("wrist")])))))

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
        knee = flip(pose[name("knee")])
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


def breathe(pose, t, period, depth=1.0):
    """Chest leads, head and arms follow slightly later."""
    chest, late = wave(t, period), wave(t, period, 0.08)
    nudge(pose, "move", (0, 0.008 * depth * (chest - 1), 0))
    nudge(pose, "chest", (-1.6 * depth * chest, 0, 0))
    nudge(pose, "head", (1.2 * depth * late, 0, 0))
    for side, _ in SIDES:
        nudge(pose, f"shoulder.{side}", (0, 0, -2.0 * depth * chest))


# ---------------------------------------------------------------- clips

CLIPS = {}


def clip(name, seconds, loop=True, **notes):
    def register(pose_at):
        CLIPS[name] = {"at": pose_at, "seconds": seconds, "loop": loop, **notes}
        return pose_at

    return register


@clip("idle", 6.0)
def idle(t):
    """Breathing, one slow weight shift, and a glance to each side."""
    p = stand()
    breathe(p, t, 3.0)
    sway = wave(t, 6.0)
    nudge(p, "move", (0.035 * sway, 0, 0))
    nudge(p, "hips", (0, 0, 1.6 * sway))
    nudge(p, "chest", (0, 0, -2.2 * sway))
    look = curve(t, [(0, 0), (1.2, 0), (1.6, 14), (2.6, 14), (3.0, 0), (4.1, 0), (4.5, -11), (5.3, -11), (5.7, 0)], 6.0)
    nudge(p, "head", (0, look, look * 0.15))
    nudge(p, "chest", (0, look * 0.2, 0))
    return p


# The app moves a character at 1.9 m/s, a trot for legs this short, so there is
# a brief moment with both feet off the floor.
WALK = 0.4  # seconds per two steps
STANCE = 0.36  # share of the cycle that a foot is planted
STEP = 0.554  # leg lengths ahead of and behind the hips


@clip("walk", WALK)
def walk(t):
    p = stand()
    phase = t / WALK
    swing = math.cos(TAU * phase)  # +1 when the left foot is ahead
    # Low as each foot lands, high as the legs pass.
    p["move"] = (0.045 * wave(t, WALK), -0.10 - 0.04 * math.cos(2 * TAU * (phase - 0.03)), 0)
    p["hips"] = (5, -9 * swing, -3 * wave(t, WALK))
    p["chest"] = (3, 17 * swing, 3 * wave(t, WALK))
    p["head"] = (-6 + 2 * math.cos(2 * TAU * (phase - 0.12)), -8 * swing, -2 * wave(t, WALK))
    for side, offset in (("left", 0.0), ("right", 0.5)):
        u = (phase + offset) % 1
        if u < STANCE:
            z, lift = STEP * (1 - 2 * u / STANCE), 0.0
        else:
            v = (u - STANCE) / (1 - STANCE)
            z = STEP * (-1 + 2 * v * v * (3 - 2 * v))
            lift = 0.26 * math.sin(math.pi * v) ** 1.5
        p[f"foot.{side}"] = (-0.04, lift, z)
        p[f"pitch.{side}"] = curve(
            u, [(0, -16), (0.10, 0), (0.18, 0), (0.52, 40), (0.94, -16)], 1.0
        )
        p[f"toe.{side}"] = 4.0
        arm = math.cos(TAU * (phase + offset - 0.04))  # opposite to this side's leg
        p[f"hand.{side}"] = (0.30, -0.80 + 0.10 * abs(arm), 0.12 - 0.52 * arm)
        p[f"palm.{side}"] = 10.0
    return p


@clip("work", 4.0, props=["laptop"])
def work(t):
    """Sitting on the floor and typing, with a pause to read."""
    p = stand()
    breathe(p, t, 4.0, 0.7)
    p["sit"] = 1.0
    reading = curve(t, [(0, 0), (2.3, 0), (2.6, 1), (3.4, 1), (3.7, 0)], 4.0)
    p["hips"] = (-6, 0, 0)
    p["spine"] = (10, 0, 0)
    nudge(p, "chest", (8 - 4 * reading, 0, 0))
    nudge(p, "head", (3 - 5 * reading, curve(t, [(0, -4), (1, 4), (2, -3), (3, 5)], 4.0), 5 * reading))
    for side, phase in (("left", 0.0), ("right", 0.5)):
        tap = max(0.0, wave(t, 1 / 3, phase)) * (1 - reading)
        reach = curve(t, [(0, 0), (0.7, 0.05), (1.4, -0.03), (2.1, 0.03)], 4.0)
        p[f"hand.{side}"] = (-0.10 + reach, -0.52 + 0.07 * tap, 0.66)
        p[f"elbow.{side}"] = (1, -0.5, -0.4)
        p[f"wrist.{side}"] = (-10 - 12 * tap, 0, 0)
        p[f"foot.{side}"] = (0.42, 0.0, 0.86)
        p[f"pitch.{side}"] = -62.0
        p[f"toe.{side}"] = 24.0
        p[f"knee.{side}"] = (0.5, 1, 0.1)
    return p


@clip("talk", 4.0)
def talk(t):
    """Two phrases: an open hand to one side, then both hands."""
    p = stand()
    breathe(p, t, 2.0, 0.8)
    beat = wave(t, 0.5)
    left = curve(t, [(0, 0), (0.35, 1), (1.5, 1), (1.9, 0.25), (2.3, 1), (3.3, 1), (3.8, 0)], 4.0)
    right = curve(t, [(0, 0), (1.9, 0), (2.3, 1), (3.3, 1), (3.8, 0)], 4.0)
    for side, up in (("left", left), ("right", right)):
        rest = p[f"hand.{side}"]
        open_hand = (0.68, -0.26 + 0.07 * beat, 0.52)
        p[f"hand.{side}"] = add(mul(rest, 1 - up), mul(open_hand, up))
        p[f"elbow.{side}"] = (0.5, -0.6 * up, -1 + 0.4 * up)
        p[f"palm.{side}"] = -95 * up
        p[f"wrist.{side}"] = (0, 0, -10 * up * beat)
    turn_to = curve(t, [(0, 0), (0.4, 12), (1.6, 12), (2.3, -4), (3.3, -4), (3.8, 0)], 4.0)
    nudge(p, "chest", (3 * (left + right) / 2, turn_to * 0.6, 0))
    nudge(p, "head", (2.5 * beat * max(left, right), turn_to, 5 * (left - right)))
    nudge(p, "move", (0.03 * (left - right), 0, 0))
    return p


@clip("inspect", 5.0, props=["tablet"])
def inspect(t):
    """Tablet in the left hand, right hand swipes, one look up and around."""
    p = stand()
    breathe(p, t, 2.5, 0.8)
    look = curve(t, [(0, 0), (3.0, 0), (3.4, 1), (4.3, 1), (4.7, 0)], 5.0)
    read = curve(t, [(0, 7), (0.9, -7), (1.0, -7), (1.4, 7), (2.4, -7), (2.8, 7)], 5.0)
    nudge(p, "chest", (5, 0, 0))
    nudge(p, "head", (9 - 16 * look, read * (1 - look) + curve(t, [(3.3, 0), (3.7, 20), (4.3, -14), (4.8, 0)]), 3))
    p["hand.left"] = (-0.12, -0.42 + 0.02 * wave(t, 2.5), 0.68)
    p["elbow.left"] = (0.9, -0.8, -0.3)
    p["palm.left"] = -100.0
    swipe = curve(t, [(0, 0), (0.5, 0), (0.8, 1), (1.1, 0), (1.9, 0), (2.2, 1), (2.5, 0)], 5.0)
    p["hand.right"] = (-0.10 + 0.20 * swipe, -0.32 + 0.10 * swipe, 0.72)
    p["elbow.right"] = (1, -0.6, -0.3)
    p["wrist.right"] = (12 - 20 * swipe, 0, 0)
    p["foot.left"] = (0.06, 0, 0.10)
    return p


@clip("success", 2.4, loop=False)
def success(t):
    """Crouch, jump with both arms up, land, a small second hop, settle."""
    p = stand()
    calm = idle(0.0)
    done = curve(t, [(0, 1), (0.12, 0), (1.75, 0), (2.4, 1)])
    height = hop(t, 0.34, 0.78, 0.55) + hop(t, 1.02, 1.30, 0.16)
    crouch = curve(
        t, [(0, 0), (0.24, 0.34), (0.36, 0), (0.76, 0), (0.88, 0.30), (1.02, 0.04), (1.28, 0.02), (1.38, 0.14), (1.6, 0)]
    )
    p["move"] = (0, height - crouch - 0.008, 0)
    p["hips"] = (30 * crouch, 0, 0)
    p["chest"] = (24 * crouch - 9 * min(1, height * 3), 0, 0)
    p["head"] = (curve(t, [(0, 0), (0.24, 10), (0.5, -14), (0.8, -4), (0.92, 8), (1.15, -9), (1.7, -5), (2.4, 0)]), 0, 0)
    up = curve(t, [(0, 0), (0.20, 0), (0.50, 1), (1.7, 1), (2.3, 0)])
    back = curve(t, [(0, 0), (0.22, 1), (0.40, 0)])
    pump = curve(t, [(0.8, 0), (0.92, 1), (1.14, 0), (1.36, 0.8), (1.6, 0)])
    for side, _ in SIDES:
        rest = calm[f"hand.{side}"]
        high = (0.62, 0.72 - 0.42 * pump, 0.24)
        # Through the side, so that the hands do not cut through a large head.
        via = mul((0.55, 0, 0.1), 4 * up * (1 - up) * 0.5)
        p[f"hand.{side}"] = add(add(mul(rest, 1 - up), mul(high, up)), add(via, (0, 0.10 * back, -0.45 * back)))
        p[f"elbow.{side}"] = (0.5 + 0.5 * up, -0.4 * up, -1 + 0.7 * up)
        p[f"shoulder.{side}"] = (0, 0, -14 * up)
        tuck = curve(t, [(0.36, 0), (0.56, 1), (0.74, 0)]) if t < 0.8 else 0
        p[f"foot.{side}"] = (0.02 + 0.05 * tuck, height + 0.10 * tuck, -0.10 * tuck)
        p[f"pitch.{side}"] = 32.0 * min(1, height * 5)
    return {k: blend(p[k], calm[k], done) for k in p}


def blend(a, b, k):
    if isinstance(a, tuple):
        return add(mul(a, 1 - k), mul(b, k))
    return a * (1 - k) + b * k


@clip("blocked", 4.0)
def blocked(t):
    """Raises a hand for attention, then droops and shakes the head."""
    p = stand()
    breathe(p, t, 2.0, 0.7)
    ask = curve(t, [(0, 0), (0.4, 1), (2.1, 1), (2.6, 0)], 4.0)
    shake = curve(t, [(2.5, 0), (2.75, 13), (3.0, -13), (3.25, 9), (3.5, 0)]) if t > 2.5 else 0
    droop = curve(t, [(0, 0.4), (0.4, 0), (2.1, 0), (2.6, 1), (3.5, 1)], 4.0)
    high = (0.72, 0.50, 0.44 + 0.02 * wave(t, 0.5))
    p["hand.left"] = add(blend(p["hand.left"], high, ask), mul((0.30, 0, 0.25), 2 * ask * (1 - ask)))
    nudge(p, "hand.left", (0.13 * ask * wave(t, 0.5), 0, 0))
    p["elbow.left"] = blend((0.5, 0, -1), (1, -0.4, -0.3), ask)
    p["palm.left"] = -80 * ask
    nudge(p, "shoulder.left", (0, 0, -12 * ask))
    nudge(p, "chest", (9 * droop - 2 * ask, 0, -5 * ask))
    nudge(p, "head", (13 * droop - 4 * ask, shake, 9 * ask))
    nudge(p, "move", (-0.04 * ask, -0.02 * droop, 0))
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (0, 0, 0.10 * droop))
        nudge(p, f"shoulder.{side}", (0, 0, 7 * droop))
    return p


@clip("wait", 4.0)
def wait(t):
    """Queued: hands folded in front, rocking heel to toe."""
    p = stand()
    breathe(p, t, 2.0, 0.5)
    rock = wave(t, 2.0)
    p["move"] = (0, p["move"][1] + 0.03 * max(rock, 0), 0.05 * rock)
    for side, _ in SIDES:
        p[f"hand.{side}"] = (-0.42, -0.68, 0.58)
        p[f"elbow.{side}"] = (1, -0.3, -0.5)
        p[f"pitch.{side}"] = 13 * max(rock, 0) ** 2 - 7 * max(-rock, 0) ** 2
    glance = curve(t, [(0, 0), (0.5, 16), (1.5, 16), (2.0, 0), (2.5, -16), (3.5, -16)], 4.0)
    nudge(p, "head", (-3, glance, glance * 0.3))
    nudge(p, "chest", (-3 - 2 * rock, 0, 0))
    return p


@clip("deliver", 3.0, props=["parcel"])
def deliver(t):
    """Holds a parcel in both hands and offers it forward."""
    p = stand()
    breathe(p, t, 3.0, 0.6)
    give = curve(t, [(0, 0), (0.6, 0), (1.0, 1), (2.0, 1), (2.6, 0)], 3.0)
    nudge(p, "move", (0, -0.02 * give, 0.07 * give))
    nudge(p, "hips", (4 * give, 0, 0))
    nudge(p, "chest", (8 * give, 0, 0))
    nudge(p, "head", (7 - 10 * give, 0, 7 * give))
    p["grip"] = 1.0
    for side, _ in SIDES:
        p[f"hand.{side}"] = (-0.02, -0.46 + 0.16 * give, 0.60 + 0.30 * give)
        p[f"elbow.{side}"] = (1, -0.7, -0.5)
    return p


@clip("offline", 5.0)
def offline(t):
    """Asleep on its feet: head down, slow breath, one small nod."""
    p = stand()
    breathe(p, t, 5.0, 1.8)
    nod = curve(t, [(0, 0), (2.6, 1), (2.85, -0.3), (3.3, 0)], 5.0)
    nudge(p, "move", (0, -0.03, 0))
    nudge(p, "spine", (5, 0, 0))
    nudge(p, "chest", (6 + 2 * nod, 0, 0))
    nudge(p, "neck", (2, 0, 0))
    nudge(p, "head", (6 + 7 * nod, 0, 6))
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (-0.04, 0, 0.16))
        nudge(p, f"shoulder.{side}", (0, 0, 8))
    return p


# --------------------------------------------------------------- output


def bake(rig, name):
    """Sample a clip. Loops repeat their first frame at the end."""
    spec = CLIPS[name]
    count = round(spec["seconds"] * FPS)
    times = [i / FPS for i in range(count + 1)]
    frames = []
    for i, t in enumerate(times):
        at = 0.0 if spec["loop"] and i == count else t
        frames.append(solve(rig, spec["at"](at)))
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
        if "props" in spec:
            clips[name]["props"] = spec["props"]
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
