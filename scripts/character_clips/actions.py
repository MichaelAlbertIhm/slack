"""The shared action clips, one per worker state."""

from __future__ import annotations

import functools
import math

from .motion import (
    BODIES, SIDES, TAU, add, blend, breathe, curve, drift, hop, layer, lean, mul, nudge, stand, wave,
)

CLIPS = {}



def clip(name, seconds, loop=True, loose=1.0, **notes):
    """Register a clip. loose is how far the wrists trail behind the arms."""

    def register(pose_at):
        CLIPS[name] = {"at": pose_at, "seconds": seconds, "loop": loop, "loose": loose, **notes}
        return pose_at

    return register


# Newcomers take after somebody in most things and after somebody else in a few. newcomers.py has their own ways.
TAKES_AFTER = {
    "mori": {"": "noah-px", "naps": "bolt", "gives": "pip"},
    "coral": {"": "orbit", "chats": "jin", "drinks": "yuna", "claps": "muse"},
    "momo": {"": "ari-px", "desks": "min", "queues": "index", "drinks": "noah"},
    "haru": {"": "yuna", "verdicts": "jin", "chats": "sora-px", "rests": "rin"},
    "dot": {"": "echo", "chats": "patch", "claps": "patch", "queues": "kai"},
}


def for_both_designs(manner):
    """Let what is registered for a character also hold for its pixel-art design, "<character>-px",
    and for newcomers who take after either.

    Something registered for the pixel-art design itself afterwards replaces that.
    """

    @functools.wraps(manner)
    def spread(character, *args, **notes):
        names = [name for name in (character, f"{character}-px") if name in BODIES]
        for newcomer, models in TAKES_AFTER.items():
            if newcomer in BODIES and models.get(manner.__name__, models[""]) in names:
                names.append(newcomer)
        registers = [manner(name, *args, **notes) for name in names]

        def register(change):
            for each in registers:
                each(change)
            return change

        return register

    return spread


IDLE = 12.0


def linger(t):
    """What every idle shares: breathing, weight shifts and a look to each side."""
    p = stand()
    breathe(p, t, 3.0)
    drift(p, t, 12.0)
    lean(p, curve(t, [(0, 0), (0.8, 0.9), (3.2, 1), (4.2, -0.9), (7.0, -1), (7.8, 0), (11.4, 0)], 12.0))
    look = curve(t, [(0.3, 0), (1.3, 0), (1.65, 24), (2.8, 22), (3.2, 0), (4.9, 0), (5.25, -26), (6.4, -23), (6.8, 0)], 12.0)
    tip = curve(t, [(1.3, 0), (1.48, 5), (1.8, 0), (4.9, 0), (5.08, 5), (5.4, 0)], 12.0)
    nudge(p, "head", (tip - 9, look, look * 0.36))  # chin up, for a camera that looks down
    spring = curve(t, [(1.2, 0), (1.42, 1), (1.72, -0.35), (2.0, 0), (4.8, 0), (5.02, 1), (5.32, -0.35), (5.6, 0)], 12.0)
    nudge(p, "move", (0, -0.075 * spring, 0))  # the knees give a little before every look
    # The chest follows the look a little later.
    turned = curve(t, [(0.3, 0), (1.45, 0), (2.0, 7), (2.9, 6), (3.5, 0), (5.05, 0), (5.6, -7), (6.5, -6), (7.1, 0)], 12.0)
    nudge(p, "chest", (-4, turned, 0))
    return p


@clip("idle", IDLE)
def idle(t):
    """Weight goes from leg to leg, a look to each side, then a good stretch."""
    p = linger(t)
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


def trot(
    t,
    gap=0.5,  # share of the cycle between the two footfalls
    bounce=0.07, low=0.10, lift=0.26, width=-0.05, toe=-6.0, sway=0.05,
    roll=4.0, yaw=13.0, counter=20.0, bend=6.0, hunch=2.0, head=-16.0, nod=3.5, steady=1.0,
    front=(0.10, -0.42, 0.74), back=(0.46, -0.66, -0.36), elbow=(0.75, -0.2, -1), palm=-20.0,
    leap=0.0,  # height of the one big hop in each cycle, for those whose feet land almost together
):
    """The shared gait. Feet always match the published speed; the rest is manner."""
    p = stand()
    p["stride"] = 1.0
    phase = t / WALK
    swing = math.cos(TAU * phase)  # +1 when the left foot is ahead
    beat = math.cos(2 * TAU * (phase - STANCE / 2))  # +1 at the middle of each stance
    side_to_side = wave(t, WALK)
    p["move"] = (sway * wave(t, WALK, STANCE / 2 - 0.25), -low - bounce * beat, 0)
    flight = math.cos(TAU * (phase - (1 + gap + STANCE) / 2)) if leap else 0.0  # +1 with both feet in the air
    nudge(p, "move", (0, leap * (max(0.0, flight) ** 1.5 - 0.35 * max(0.0, -flight) ** 2), 0))
    p["hips"] = (bend - 6 * flight, -yaw * swing, -roll * side_to_side)
    p["spine"] = (2, 0.46 * yaw * swing, 0)
    p["chest"] = (hunch + 2.5 * beat, counter * swing, 1.25 * roll * side_to_side * steady)
    late = math.cos(2 * TAU * (phase - STANCE / 2 - 0.09))
    p["head"] = (head + nod * late, (yaw * 0.54 - counter) * swing, -0.5 * roll * wave(t, WALK, 0.06))
    for side, offset in (("left", 0.0), ("right", 1 - gap)):
        u = (phase + offset) % 1
        if u < STANCE:
            z, up = STEP * (1 - 2 * u / STANCE), 0.0
        else:
            v = (u - STANCE) / (1 - STANCE)
            z = STEP * (-1 + 2 * v * v * (3 - 2 * v))
            up = lift * math.sin(math.pi * v) ** 1.5
        p[f"foot.{side}"] = (width, up, z)
        p[f"pitch.{side}"] = curve(u, [(0, -12), (0.10, 0), (0.18, 0), (0.50, 32), (0.94, -12)], 1.0)
        p[f"toe.{side}"] = toe
        arm = math.cos(TAU * (phase + (0.0 if side == "left" else 0.5) - 0.05))  # +1 swung back
        if leap:
            arm = -math.cos(TAU * (phase - (1 + gap + STANCE) / 2 + 0.06))  # both arms fly up together
        p[f"hand.{side}"] = blend(front, back, (arm + 1) / 2)
        p[f"elbow.{side}"] = elbow
        p[f"palm.{side}"] = palm
        p[f"shoulder.{side}"] = (0, -7 * arm, -3 - 3 * beat)
    return p


@clip("walk", WALK, loose=0.35, speed=True)
def walk(t):
    """A bouncy trot with bent arms. The head stays steadier than the body."""
    return trot(t)


def loaded(t, counter=20.0, hunch=4.0, head=-11.0, yaw=13.0, **manner):
    """The same gait around a parcel: the arms are busy, the chest leans back a little."""
    kept = {key: value for key, value in manner.items() if key not in ("front", "back", "elbow", "palm")}
    p = trot(t, counter=min(counter, 6.0), hunch=hunch - 5, head=head, yaw=min(yaw, 9.0), **kept)
    p["grip"] = 1.0
    bob = wave(t, WALK / 2, 0.1)
    for side, _ in SIDES:
        p[f"hand.{side}"] = (-0.02, -0.44 + 0.025 * bob, 0.62)
        p[f"elbow.{side}"] = (1, -0.7, -0.5)
        p[f"shoulder.{side}"] = (0, 0, -2 * bob)
    return p


@clip("carry", WALK, loose=0.35, speed=True, props=["parcel"])
def carry(t):
    """The walk with a parcel in both arms."""
    return loaded(t)


@clip("work", 12.0, loose=0.0, props=["laptop"], enter="work_in", exit="work_out")
def work(t, own=False):
    """Types in bursts, reads, thinks with a hand at the chin, gets it, types on.

    With own=True the thinking is left out and the hands are free from 4.7 to 9.3 s.
    """
    p = stand()
    breathe(p, t, 4.0, 0.8)
    drift(p, t, 12.0, 0.7)
    p["sit"] = p["lap"] = 1.0
    typing = curve(t, [(0, 1), (3.2, 1), (3.5, 0), (7.9, 0), (8.15, 1), (11.99, 1)], 12.0)
    read = curve(t, [(3.2, 0), (3.6, 1), (4.7, 1), (5.2, 0)], 12.0)
    think = curve(t, [(4.6, 0), (5.2, 1), (7.0, 1), (7.4, 0)], 12.0)
    idea = curve(t, [(7.0, 0), (7.3, 1), (7.75, 0)], 12.0)
    rush = curve(t, [(8.0, 0), (8.5, 1), (10.6, 1), (11.1, 0)], 12.0)
    if own:
        think = idea = 0.0
        typing = curve(t, [(0, 1), (3.2, 1), (3.5, 0), (9.4, 0), (9.65, 1), (11.99, 1)], 12.0)
        rush = curve(t, [(9.5, 0), (9.9, 1), (10.6, 1), (11.1, 0)], 12.0)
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


def sit_down(t, standing, sitting):
    """1 s: one foot out, drop to the floor, bounce, bring the hands to their place."""
    p = between(
        standing,
        sitting,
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
    return p if t < 1.0 else sitting


def get_up(t, sitting, standing):
    """0.9 s: rock forward, pull the feet under, push up a little too far, settle."""
    p = between(
        sitting,
        standing,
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


@clip("work_in", 1.0, loop=False, loose=0.0)
def work_in(t):
    return sit_down(t, laptop_in_hand(), work(0.0))


@clip("work_out", 0.9, loop=False, loose=0.0)
def work_out(t):
    return get_up(t, work(0.0), laptop_in_hand())


def gesture(rest, out, amount, lift=0.22):
    """Move a hand between two poses on an arc instead of a straight line."""
    arc = 4 * max(0.0, amount) * max(0.0, 1 - amount)
    return add(blend(rest, out, amount), (0.10 * arc, 0, lift * arc))


def seated(t, swing=0.0):
    """On a chair that is a little too high: the feet hang and swing."""
    p = stand()
    p["perch"], p["forward"] = 1.0, 0.189
    p["hips"] = (4, 0, 0)
    p["spine"] = (8, 0, 0)
    p["chest"] = (8, 0, 0)
    p["head"] = (-19, 0, 0)  # the room is seen from above, so the face stays up
    for side, phase in (("left", 0.0), ("right", 0.5)):
        kick = wave(t, 1.0, phase) * swing
        p[f"foot.{side}"] = (0.05, 0.56 + 0.05 * kick, 1.20 + 0.20 * kick)
        p[f"pitch.{side}"] = 14.0 - 16 * kick
        p[f"toe.{side}"] = 6.0
        p[f"knee.{side}"] = (1, 0, -0.05)
        p[f"hand.{side}"] = (-0.14, -0.21, 0.93)
        p[f"elbow.{side}"] = (1, -0.6, -0.2)
        p[f"wrist.{side}"] = (0, 0, 6)
    return p


def at_desk(t, swing=0.25):
    """Types, leans in to read, types on. From 4.7 to 9.3 s the hands are free."""
    typing = curve(t, [(0, 1), (2.8, 1), (3.1, 0), (9.4, 0), (9.65, 1), (11.99, 1)], 12.0)
    read = curve(t, [(2.9, 0), (3.3, 1), (4.2, 1), (4.7, 0)], 12.0)
    final = curve(t, [(11.0, 0), (11.12, 1), (11.3, 0)], 12.0)
    p = seated(t, swing)
    breathe(p, t, 4.0, 0.8)
    # Bold enough to read when the whole room is on screen.
    scan = curve(t, [(0, -8), (0.9, 9), (1.7, -8), (2.6, 9), (3.2, -14), (3.7, 13), (4.3, -8), (5.0, 0), (9.2, 0), (9.9, 9), (10.7, -8), (11.4, 6)], 12.0)
    windup = curve(t, [(10.55, 0), (10.9, 1), (11.1, 0)], 12.0)
    nudge(p, "chest", (8 * read - 6 * windup + 7 * final, 0.5 * scan, -0.25 * scan))
    nudge(p, "spine", (7 * read, 0, 0))
    nudge(p, "head", (2.2 * wave(t, 0.5) * typing - 7 * windup + 8 * final, scan, 0.35 * scan - 3 * read))
    for side, phase in (("left", 0.0), ("right", 0.5)):
        tap = max(0.0, wave(t, 0.25, phase)) * typing
        reach = curve(t, [(0, 0.02), (0.7, 0.09), (1.3, -0.04), (2.1, 0.06), (2.9, 0), (9.7, 0.08), (10.3, -0.04), (11.0, 0.08), (11.6, 0)], 12.0)
        nudge(p, f"hand.{side}", (reach if side == "left" else -reach, 0.16 * tap, 0))
        nudge(p, f"wrist.{side}", (0, 0, -22 * tap))
    nudge(p, "hand.right", (0, 0.80 * windup, 0))
    return p


def stretch_up(p, amount):
    """Both arms up and out, chest open."""
    for side, _ in SIDES:
        p[f"hand.{side}"] = gesture(p[f"hand.{side}"], (0.94, 0.36, 0.36), amount, 0.30)
        layer(p, amount, **{f"elbow_{side}": (1, -0.6, -0.3), f"palm_{side}": -60.0})
        nudge(p, f"shoulder.{side}", (0, 0, -14 * amount))


@clip("desk", 12.0, loose=0.0, enter="desk_in", exit="desk_out")
def desk(t):
    """Types, thinks with a hand at the chin and swinging feet, stretches, types on."""
    think = curve(t, [(4.4, 0), (5.0, 1), (6.6, 1), (7.0, 0)], 12.0)
    stretch = curve(t, [(7.3, 0), (8.0, 1), (8.6, 1), (9.2, 0)], 12.0)
    p = at_desk(t, 0.25 + 0.75 * think - 0.25 * stretch)
    nudge(p, "chest", (-5 * think - 13 * stretch, 6 * think, -4 * think))
    nudge(p, "spine", (-4 * think - 7 * stretch, 0, 0))
    nudge(p, "head", (-4 * think - 9 * stretch, 12 * think, 9 * think + 5 * stretch))
    stretch_up(p, stretch)
    layer(p, think, hand_right=(-0.44, 0.24, 0.70), elbow_right=(0.6, -1, -0.1), wrist_right=(0, 0, -25), palm_right=-50.0)
    return p


def hop_on(t, sitting):
    """0.95 s: dips, hops onto the seat, bounces, brings the hands to their place."""
    late = curve(t, [(0.55, 0), (0.93, 1)])
    p = between(
        idle(0.0),
        sitting,
        {
            "": curve(t, [(0.18, 0), (0.60, 1)]),
            "move": curve(t, [(0.16, 0), (0.50, 1)]),
            "perch": curve(t, [(0.16, 0), (0.50, 1)]),
            "forward": curve(t, [(0.16, 0), (0.50, 1)]),
            "head": curve(t, [(0.30, 0), (0.90, 1)]),
            "hand.left": late,
            "hand.right": late,
        },
    )
    dip = curve(t, [(0, 0), (0.15, 1), (0.28, 0)])
    bounce = curve(t, [(0.46, 0), (0.56, 1), (0.70, -0.35), (0.84, 0)])
    nudge(p, "move", (0, 0.42 * hop(t, 0.17, 0.52, 1) - 0.16 * dip - 0.03 * bounce, 0))
    nudge(p, "hips", (12 * dip, 0, 0))
    nudge(p, "chest", (12 * dip + 7 * bounce, 0, 0))
    nudge(p, "head", (-12 * dip + 10 * bounce, 0, 0))
    air = hop(t, 0.17, 0.52, 1)
    for side, s in SIDES:
        nudge(p, f"hand.{side}", (0.30 * air, 0.30 * air, -0.35 * dip))
        nudge(p, f"foot.{side}", (0, (0.34 if s > 0 else 0.24) * air, -0.10 * air))
        nudge(p, f"shoulder.{side}", (0, 0, 9 * bounce - 8 * air))
        p[f"pitch.{side}"] += 18 * air - 14 * bounce
    return p


def hop_off(t, sitting):
    """0.9 s: pushes off, slides down, lands softly."""
    p = between(
        sitting,
        idle(0.0),
        {
            "": curve(t, [(0.16, 0), (0.70, 1)]),
            "move": curve(t, [(0.18, 0), (0.54, 1)]),
            "perch": curve(t, [(0.18, 0), (0.54, 1)]),
            "forward": curve(t, [(0.18, 0), (0.54, 1)]),
            "foot.left": curve(t, [(0.18, 0), (0.52, 1)]),
            "foot.right": curve(t, [(0.18, 0), (0.54, 1)]),
            "pitch.left": curve(t, [(0.20, 0), (0.60, 1)]),
            "pitch.right": curve(t, [(0.20, 0), (0.62, 1)]),
        },
    )
    push = curve(t, [(0, 0), (0.18, 1), (0.36, 0)])
    land = curve(t, [(0.48, 0), (0.60, 1), (0.86, 0)])
    nudge(p, "move", (0, 0.24 * hop(t, 0.16, 0.54, 1) - 0.15 * land, 0))
    nudge(p, "chest", (10 * push + 10 * land, 0, 0))
    nudge(p, "head", (-6 * push - 6 * land, 0, 0))
    air = hop(t, 0.16, 0.54, 1)
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (0.26 * air, 0.22 * air, 0))
        nudge(p, f"foot.{side}", (0, 0.22 * air, 0))
        p[f"pitch.{side}"] += 14 * air
    return p


def on_sofa(t, kick=0.0):
    """Leaning back with the legs out on the seat, hands beside them."""
    p = stand()
    breathe(p, t, 4.0, 1.2)
    p["perch"], p["forward"] = 1.0, 0.034
    nudge(p, "move", (0, -0.09, 0))  # leaning back tucks the hips under
    p["hips"] = (-12, 0, 0)
    p["spine"] = (-3, 0, 0)
    nudge(p, "chest", (4, 0, 0))
    nudge(p, "head", (2, 0, 0))
    for side, phase in (("left", 0.0), ("right", 0.5)):
        swing = wave(t, 0.8, phase) * kick
        p[f"foot.{side}"] = (0.06, 1.03 + 0.07 * swing, 1.05 - 0.02 * abs(swing))
        p[f"pitch.{side}"] = -58.0 - 7 * swing
        p[f"toe.{side}"] = 14.0
        p[f"knee.{side}"] = (1, -0.2, 0)
        p[f"hand.{side}"] = (0.16, -0.78, 0.40)
        p[f"elbow.{side}"] = (1, 0, -0.8)
    return p


@clip("rest", 12.0, loose=0.0, enter="rest_in", exit="rest_out")
def rest(t):
    """Looks around, kicks, stretches, nods along."""
    kick = curve(t, [(0.2, 0), (0.8, 1), (3.6, 1), (4.2, 0), (9.6, 0), (10.0, 0.7), (11.4, 0.7), (11.9, 0)], 12.0)
    stretch = curve(t, [(6.0, 0), (6.8, 1), (7.6, 1), (8.3, 0)], 12.0)
    look = curve(t, [(0.6, 0), (1.1, 24), (2.4, 21), (2.9, -20), (4.4, -23), (5.0, 0), (8.6, 0), (9.0, 13), (11.0, 12), (11.6, 0)], 12.0)
    nod = curve(t, [(9.5, 0), (9.7, 1), (9.95, 0), (10.15, 0.8), (10.4, 0)], 12.0)
    p = on_sofa(t, kick)
    nudge(p, "spine", (-3 * stretch, 0, 0))
    nudge(p, "chest", (-7 * stretch, 0.25 * look, 0))
    nudge(p, "head", (-8 * stretch + 9 * nod, look, 0.25 * look + 6 * stretch))
    stretch_up(p, stretch)
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (0, 0.05 * stretch, 0))
        p[f"pitch.{side}"] += 24 * stretch
    return p


@clip("nap", 8.0, loose=0.0, enter="nap_in", exit="nap_out")
def nap(t):
    """Asleep on the sofa: the head lolls to one side, the chest rises slowly."""
    p = rest(0.0)
    p["move"], p["chest"] = (0, 0, 0), (4, 0, 0)
    breathe(p, t, 4.0, 1.9)
    sway = wave(t, 8.0)
    twitch = curve(t, [(5.0, 0), (5.12, 1), (5.4, 0)], 8.0)
    nudge(p, "spine", (5, 0, 2))
    nudge(p, "chest", (5, 0, 4 + 1.5 * sway))
    p["head"] = (4 + 3 * wave(t, 4.0, 0.1), -6, 19 + 3 * wave(t, 8.0, 0.1) - 5 * twitch)
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, 8))
        p[f"toe.{side}"] = 26.0
        p[f"palm.{side}"] = -60.0
    p["pitch.right"] -= 14 * twitch
    return p


@clip("talk", 8.0)
def talk(t):
    p = stand()
    breathe(p, t, 2.0, 0.8)
    drift(p, t, 8.0)
    lean(p, curve(t, [(0, 0.2), (0.6, 0.9), (2.2, 0.8), (2.9, -0.9), (4.6, -0.8), (5.3, 0), (7.4, 0)], 8.0))
    beats, reach = explain(p, t)
    nudge(p, "move", (0, -0.03 * beats, 0.02 * reach))
    return p


@clip("listen", 8.0, enter="chat_in", exit="chat_out")
def listen(t):
    """At the table while somebody else talks: nods, tilts the head, leans in."""
    p = seated(t, 0.35)
    breathe(p, t, 4.0, 1.0)
    close = curve(t, [(2.6, 0), (3.3, 1), (5.4, 1), (6.2, 0)], 8.0)
    tilt = curve(t, [(0.2, 0), (0.9, 1), (2.5, 1), (3.2, -0.7), (5.6, -0.7), (6.3, 0)], 8.0)
    nods = sum(k * curve(t, [(at - 0.16, 0), (at, 1), (at + 0.22, 0)], 8.0) for at, k in ((1.3, 1), (1.75, 0.7), (4.4, 1), (6.7, 0.8), (7.15, 0.6)))
    nudge(p, "chest", (-7 + 7 * close, 0, 0))
    nudge(p, "head", (8 * nods + 2 - 5 * close, 6 * tilt, 8 * tilt))
    p["hand.left"], p["hand.right"] = (-0.22, -0.26, 0.86), (-0.30, -0.20, 0.96)  # folded on the table
    return p


@clip("greet", 2.0, loop=False)
def greet(t):
    """A quick wave to somebody passing by."""
    p = idle(0.0)
    k = curve(t, [(0.08, 0), (0.40, 1), (1.45, 1), (1.85, 0)])
    side_wave = wave(t, 0.36) * curve(t, [(0.35, 0), (0.5, 1), (1.35, 1), (1.5, 0)])
    p["hand.right"] = gesture(p["hand.right"], (0.88 + 0.12 * side_wave, 0.30, 0.48), k, 0.3)
    layer(p, k, elbow_right=(1, -0.5, -0.3), palm_right=-80.0)
    nudge(p, "wrist.right", (0, 0, 16 * wave(t, 0.36, 0.15) * k))
    nudge(p, "chest", (-3 * k, 0, 5 * k))
    nudge(p, "head", (-4 * k, 0, -9 * k))
    up = curve(t, [(0.15, 0), (0.40, 1), (0.62, 0)])
    nudge(p, "move", (0, 0.03 * up, 0))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 10 * up
    return p


@clip("chat", 8.0, enter="chat_in", exit="chat_out")
def chat(t):
    """Talking on a chair at the meeting table."""
    p = seated(t, 0.5)
    breathe(p, t, 2.0, 0.8)
    nudge(p, "chest", (-6, 0, 0))
    explain(p, t)
    return p


def explain(p, t):
    """Offers a point with one hand, weighs it with the other, sums up with both."""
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
    return beats, max(left, right)


@clip("gossip", 8.0, loose=0.0, enter="rest_in", exit="rest_out")
def gossip(t):
    """Talking to a neighbour on the sofa."""
    p = on_sofa(t)
    explain(p, t)
    return p


@clip("inspect", 10.0, loose=0.0, props=["tablet"])
def inspect(t, looks=1.0, tilt=1.0):
    """Swipes through pages, leans in on a find, looks around, taps to note it.

    With looks=0 the right hand and the head are free from 5.8 to 8.7 s. tilt is how far the head
    goes to the right on a find; -1 suits a fringe that would fall over the open eye.
    """
    p = stand()
    breathe(p, t, 2.5, 0.8)
    drift(p, t, 10.0, 0.8)
    lean(p, curve(t, [(0, 0.8), (3.2, 0.9), (4.0, 0), (5.6, 0), (6.4, -0.8), (9.0, -0.7), (9.7, 0.7)], 10.0))
    find = curve(t, [(3.3, 0), (3.65, 1), (5.4, 1), (5.9, 0)], 10.0)
    look = looks * curve(t, [(5.8, 0), (6.2, 1), (8.2, 1), (8.6, 0)], 10.0)
    around = looks * curve(t, [(5.8, 0), (6.3, 30), (7.0, 28), (7.5, -24), (8.1, -22), (8.6, 0)], 10.0)
    read = curve(t, [(0, 14), (0.85, -13), (1.15, 14), (1.95, -13), (2.25, 14), (3.1, -9), (3.5, 0), (8.6, 0), (9.2, 9)], 10.0)
    oh = curve(t, [(3.2, 0), (3.42, 1), (3.66, 1), (3.95, 0)], 10.0)  # up on the knees, then down to the screen
    nudge(p, "chest", (3 + 10 * find - 17 * oh - 2 * look, 0.3 * around + 0.45 * read, 0))
    nudge(p, "head", (1 + 3 * find - 9 * oh - 7 * look, 0.8 * read + around, tilt * (3 + 8 * find - 3 * look)))
    nudge(p, "move", (0, -0.09 * find + 0.045 * oh - 0.04 * max(0.0, wave(t, 1.05)) * (1 - find) * (t < 3.2), -0.03 * find))
    p["hand.left"] = (-0.12, -0.54 + 0.02 * wave(t, 2.5) + 0.10 * find, 0.76)
    p["elbow.left"] = (0.9, -0.8, -0.3)
    p["palm.left"] = -96.0
    p["wrist.left"] = (0, 0, 40)  # flat under the tablet, which tilts towards the face
    swipe = sum(curve(t, [(at - 0.25, 0), (at, 1), (at + 0.3, 0)], 10.0) for at in (0.95, 2.05, 3.1))
    tap = sum(curve(t, [(at - 0.12, 0), (at, 1), (at + 0.14, 0)], 10.0) for at in (4.3, 4.65, 8.95, 9.25))
    p["hand.right"] = (-0.10 + 0.72 * swipe, -0.12 + 0.12 * swipe - 0.10 * tap + 0.12 * find, 0.70 - 0.08 * swipe)
    layer(p, oh, hand_right=(0.66, 0.04, 0.66))
    p["elbow.right"] = (1, -0.35, -0.3)
    p["wrist.right"] = (0, 24 * swipe, -6 - 16 * tap)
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
        high = (0.74, 0.50 - 0.48 * pump, 0.50 + 0.08 * pump)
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
    high = (0.76 + 0.15 * waving * wave(t, 0.4), 0.40, 0.52)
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
        # One hand rests on the other, so that they do not merge.
        over = side == "right"
        p[f"hand.{side}"] = (-0.30 if over else -0.24, (-0.50 if over else -0.56) + 0.05 * max(rock, 0), 0.80 if over else 0.64)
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
    nudge(p, "head", (-1 - 7 * give + 5 * dip + 11 * bow, 0, 7 * give * (1 - bow)))
    for side, _ in SIDES:
        p[f"hand.{side}"] = (-0.02, -0.46 + 0.30 * give - 0.10 * dip + 0.12 * bow, 0.60 + 0.38 * give - 0.04 * dip)
        p[f"elbow.{side}"] = (1, -0.7, -0.5)
        nudge(p, f"shoulder.{side}", (0, -6 * give, -3 * give))
    return p


@clip("offline", 8.0, loose=0.0, enter="offline_in", exit="offline_out")
def offline(t):
    """Asleep on the floor: the head sinks, jerks up and sinks again."""
    p = stand()
    breathe(p, t, 4.0, 1.8)
    sink = curve(t, [(0, 0), (4.7, 1), (4.95, -0.35), (5.4, 0.12), (6.2, 0)], 8.0)
    jerk = curve(t, [(4.7, 0), (4.92, 1), (5.5, 0)], 8.0)
    sway = wave(t, 8.0)
    p["sit"] = 1.0
    nudge(p, "hips", (-9, 0, 1.5 * sway))
    nudge(p, "spine", (13 + 4 * sink, 0, 2 * sway))
    nudge(p, "chest", (13 + 5 * sink - 4 * jerk, 0, 2 * wave(t, 8.0, 0.08)))
    nudge(p, "head", (-8 + 12 * sink, -5, 9 + 4 * wave(t, 8.0, 0.14) + 4 * sink))
    for side, s in SIDES:
        # Hands lie open in the lap.
        p[f"hand.{side}"] = (0.02, -0.62, 0.62)
        p[f"elbow.{side}"] = (1, -0.2, -0.6)
        p[f"palm.{side}"] = -70.0
        nudge(p, f"shoulder.{side}", (0, 0, 9 - 9 * jerk))
        p[f"foot.{side}"] = (0.30, 0.0, 0.90)
        p[f"knee.{side}"] = (1, -0.5, 0)
        p[f"toe.{side}"] = 30.0
        p[f"pitch.{side}"] = -58.0 + 4 * sway * s - 7 * jerk
    return p


@clip("offline_in", 1.0, loop=False, loose=0.0)
def offline_in(t):
    return sit_down(t, idle(0.0), offline(0.0))


@clip("offline_out", 0.9, loop=False, loose=0.0)
def offline_out(t):
    return get_up(t, offline(0.0), idle(0.0))


def ways_in_and_out(name, seat):
    """Register the clips that sit down for a seated state and stand up again."""
    clip(name.format("in"), 0.95, loop=False, loose=0.0)(lambda t: hop_on(t, seat(0.0)))
    clip(name.format("out"), 0.9, loop=False, loose=0.0)(lambda t: hop_off(t, seat(0.0)))


for _seat in (desk, chat, rest, nap):
    ways_in_and_out(f"{_seat.__name__}_{{}}", _seat)
