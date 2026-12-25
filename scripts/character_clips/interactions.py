"""Clips for characters who react to each other or use something in the lounge."""

from __future__ import annotations

from .actions import clip, gesture, idle
from .motion import SIDES, breathe, curve, drift, hop, layer, lean, nudge, stand, wave

# Two people who face opposite ways start high_five together, and their right palms meet after
# contact seconds. The palm is off to the side, because the big heads would bump otherwise.
HIGH_FIVE = {"contact": 0.76}
# The player's distance from the middle of the controls of the arcade machine, and their height.
ARCADE = {"away": 0.42, "height": 0.68}
ROUND = 9.0


@clip("clap", 2.6, loop=False, loose=0.4)
def clap(t):
    """Applause for a colleague, bouncing on the heels."""
    p = idle(0.0)
    k = curve(t, [(0.05, 0), (0.36, 1), (2.1, 1), (2.5, 0)])
    beat = 0.5 - 0.5 * wave(t, 0.30, 0.25)  # 0 when the palms meet
    beat = beat * curve(t, [(0.36, 1), (0.5, 1), (2.05, 1), (2.2, 0.4)])
    for side, s in SIDES:
        high = 0.05 if side == "left" else -0.05
        p[f"hand.{side}"] = gesture(p[f"hand.{side}"], (-0.38 + 0.95 * beat, -0.06 + high, 0.86), k, 0.1)
        layer(p, k, **{f"elbow_{side}": (1, -0.7, -0.3), f"palm_{side}": -75.0})
        nudge(p, f"shoulder.{side}", (0, 0, -5 * k))
        p[f"pitch.{side}"] += 7 * k * beat
    bob = wave(t, 0.6)
    nudge(p, "move", (0, 0.025 * k * beat, 0))
    nudge(p, "chest", (-5 * k, 0, 2.5 * bob * k))
    nudge(p, "head", (-3 * k + 3 * k * (1 - beat), 0, 6 * bob * k))
    return p


@clip("high_five", 1.9, loop=False, loose=0.3, contact=HIGH_FIVE["contact"])
def high_five(t):
    """Crouches, jumps, slaps the other's palm in the air at 0.76 s, lands and bounces with a fist."""
    p = idle(0.0)
    wind = curve(t, [(0.05, 0), (0.42, 1), (0.54, 1), (0.70, 0)])
    slap = curve(t, [(0.50, 0), (HIGH_FIVE["contact"], 1), (0.84, 1), (1.12, 0)])
    after = curve(t, [(0.84, 0), (1.12, 1), (1.35, 1), (1.80, 0)])
    up = max(wind, slap)
    p["hand.right"] = gesture(p["hand.right"], (0.72, 0.42, 0.10), wind, 0.2) if t < 0.54 else p["hand.right"]
    if t >= 0.54:
        high = gesture(p["hand.right"], (0.62, 0.22, 0.52), after, 0.0)
        p["hand.right"] = curve(t, [(0.54, (0.72, 0.42, 0.10)), (0.76, (1.05, 0.30, 0.42)), (0.88, (1.05, 0.28, 0.42)), (1.18, high), (1.9, high)])
    layer(p, max(up, after), elbow_right=(1, -0.6, -0.3), palm_right=-80.0)
    nudge(p, "hips", (0, -6 * wind + 10 * slap, 0))
    nudge(p, "chest", (-4 * wind + 7 * slap - 4 * after, -16 * wind + 8 * slap, 0))
    nudge(p, "head", (-4 * wind - 7 * slap - 3 * after, 10 * wind - 22 * slap, -7 * after))
    air = hop(t, 0.52, 1.0, 1.0)
    land = curve(t, [(0.96, 0), (1.06, 1), (1.24, 0)])
    bounce = hop(t, 1.26, 1.54, 1.0)
    p["raise"] = 0.15 * air + 0.045 * bounce  # in metres, so that both are equally high
    nudge(p, "move", (0, -0.17 * wind - 0.13 * land, 0.05 * slap))
    nudge(p, "spine", (6 * wind + 5 * land, 0, 0))
    p["fixed.right"] = curve(t, [(0.50, 0), (0.75, 1), (0.88, 1), (1.05, 0)])
    nudge(p, "hand.left", (0.30 * up, 0.30 * up, -0.10 * slap))
    for side, s in SIDES:
        p[f"pitch.{side}"] += 26 * air + 14 * bounce
        nudge(p, f"foot.{side}", (0, 0.10 * air if s > 0 else 0, -0.22 * air if s > 0 else 0))  # one heel kicks back
    return p


def both_arms_up(p, t, k):
    up = 0.10 * wave(t, 0.5) * k
    for side, _ in SIDES:
        p[f"hand.{side}"] = gesture(p[f"hand.{side}"], (0.72, 0.62 + up, 0.40), k, 0.2)
        layer(p, k, **{f"palm_{side}": -60.0})
        p[f"pitch.{side}"] += 12 * k * (0.5 + 0.5 * wave(t, 0.5))
    nudge(p, "chest", (-10 * k, 0, 0))
    nudge(p, "head", (-6 * k, 0, 0))


@clip("play", ROUND, loose=0.0)
def play(t, cheer=both_arms_up, sway=1.0):
    """At the arcade machine: steers, hammers the buttons, dodges, wins a round.

    The winner hops round to the viewer, who stands behind and to the left, and back again.
    cheer(pose, t, k) is the reaction there, with k at 1 from 6.3 to 7.6 s. sway is how far
    the body steers along.
    """
    p = stand()
    breathe(p, t, 3.0, 0.6)
    drift(p, t, ROUND, 0.6)
    off = curve(t, [(5.72, 0), (6.05, 1), (8.4, 1), (8.75, 0)], ROUND)  # hands off the controls
    win = curve(t, [(6.25, 0), (6.6, 1), (7.9, 1), (8.15, 0)])
    steer = curve(t, [(0, 0), (0.5, 1), (0.9, -0.6), (1.4, 0.8), (1.9, -1), (2.7, -1), (3.0, 1), (3.7, 1), (4.0, -0.7), (4.4, 0.6), (4.8, -1), (5.4, 0.3), (5.9, 0)], ROUND)
    body = sway * curve(t, [(0.05, 0), (0.6, 0.7), (1.0, -0.4), (1.5, 0.5), (2.05, -1), (2.7, -1), (3.15, 1), (3.7, 1), (4.1, -0.5), (4.5, 0.4), (4.95, -0.8), (5.5, 0.2), (6.0, 0)], ROUND)
    mash = max(0.0, wave(t, 0.2)) * (1 - off)
    p["move"] = (0.10 * body, -0.05 + p["move"][1], 0.04 * (1 - off))
    nudge(p, "hips", (4, 0, 3 * body))
    nudge(p, "chest", (6, 0, -9 * body))
    nudge(p, "head", (-7, -5 * body, -7 * body))
    p["fixed.left"] = p["fixed.right"] = 1 - off
    p["hand.left"] = (0.02 + 0.10 * steer, 0.10, 0.97)
    p["hand.right"] = (-0.12 + 0.05 * wave(t, 0.8), 0.12 - 0.12 * mash, 0.97)
    for side, _ in SIDES:
        p[f"elbow.{side}"] = (1, -0.5, -0.3)
        p[f"foot.{side}"] = (0.10, 0, 0.06 if side == "left" else -0.10)
        p[f"hand.{side}"] = gesture(p[f"hand.{side}"], (0.42, -0.50, 0.44), off, 0.1)
    turned = curve(t, [(6.02, 0), (6.36, 1), (8.12, 1), (8.46, 0)])
    p["face"] = -135 * turned
    # Away from the machine, so that nobody's hair ends up in it.
    p["go"] = (0, hop(t, 6.0, 6.38, 0.26) + hop(t, 8.1, 8.48, 0.22), -0.42 * turned)
    cheer(p, t - 0.3, win)
    return p


def with_mug(p, t, sips, period):
    """Hold a mug in front of the chest and bring it to the mouth around the given times."""
    sip = sum(curve(t, [(at - 0.7, 0), (at, 1), (at + 0.9, 1), (at + 1.5, 0)], period) for at in sips)
    tilt = sum(curve(t, [(at - 0.1, 0), (at + 0.35, 1), (at + 0.75, 1), (at + 1.1, 0)], period) for at in sips)
    p["cup"], p["tip"] = 1.0, 8 * sip + 34 * tilt
    p["hand.right"] = gesture((-0.10, -0.30, 0.80), (-0.16, 0.42, 1.02), sip, 0.0)
    p["elbow.right"] = (1, -0.7, -0.2)
    nudge(p, "head", (3 * sip - 8 * tilt, 0, 0))
    nudge(p, "chest", (3 * sip - 6 * tilt, 0, 0))
    return sip


@clip("drink", 12.0, loose=0.0, props=["mug"])
def drink(t, looks=1.0):
    """A coffee break: blows on it, sips, looks around contentedly. looks is how far."""
    p = stand()
    breathe(p, t, 3.0)
    drift(p, t, 12.0)
    lean(p, curve(t, [(0, 0.9), (4.6, 0.9), (5.6, -0.9), (10.4, -0.9), (11.4, 0.9)], 12.0))
    look = looks * curve(t, [(3.4, 0), (3.9, 22), (5.2, 20), (5.7, -18), (6.8, -16), (7.3, 0)], 12.0)
    sip = with_mug(p, t, (1.8, 8.6), 12.0)
    bliss = curve(t, [(10.2, 0), (10.6, 1), (11.3, 1), (11.8, 0)], 12.0)
    nudge(p, "chest", (0, 0.3 * look, 0))
    nudge(p, "head", (-4 * bliss, look, 0.25 * look + 8 * bliss))
    p["hand.left"] = gesture((0.30, -0.76, 0.20), (0.26, -0.72, 0.28), sip, 0.0)
    p["elbow.left"] = (1, 0, -0.35)
    p["palm.left"] = 30.0
    return p
