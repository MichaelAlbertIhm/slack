"""Clips for characters who react to each other or use something in the lounge."""

from __future__ import annotations

from .actions import clip, gesture, idle
from .motion import SIDES, breathe, curve, drift, layer, nudge, stand, wave

# Two people who face opposite ways start high_five together, and their right palms meet after
# contact seconds. The palm is off to the side, because the big heads would bump otherwise.
HIGH_FIVE = {"contact": 0.76}
# The player's distance from the middle of the controls of the arcade machine, and their height.
ARCADE = {"away": 0.42, "height": 0.68}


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
    """Winds up, slaps the other's palm at 0.76 s, shakes it off with a grin."""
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
    nudge(p, "move", (0, 0.05 * slap - 0.05 * wind, 0.05 * slap))
    p["fixed.right"] = curve(t, [(0.50, 0), (0.75, 1), (0.88, 1), (1.05, 0)])
    nudge(p, "hand.left", (0.25 * up, 0.12 * up, -0.10 * slap))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 16 * slap
    return p


@clip("play", 8.0, loose=0.0)
def play(t):
    """At the arcade machine: steers, hammers the buttons, dodges, wins a round."""
    p = stand()
    breathe(p, t, 2.0, 0.6)
    drift(p, t, 8.0, 0.6)
    win = curve(t, [(5.9, 0), (6.2, 1), (7.2, 1), (7.6, 0)], 8.0)
    steer = curve(t, [(0, 0), (0.5, 1), (0.9, -0.6), (1.4, 0.8), (1.9, -1), (2.7, -1), (3.0, 1), (3.7, 1), (4.0, -0.7), (4.4, 0.6), (4.8, -1), (5.4, 0.3), (5.9, 0)], 8.0)
    body = curve(t, [(0.05, 0), (0.6, 0.7), (1.0, -0.4), (1.5, 0.5), (2.05, -1), (2.7, -1), (3.15, 1), (3.7, 1), (4.1, -0.5), (4.5, 0.4), (4.95, -0.8), (5.5, 0.2), (6.0, 0)], 8.0)
    mash = max(0.0, wave(t, 0.2)) * (1 - win)
    p["move"] = (0.10 * body, -0.05 + p["move"][1], 0.04 * (1 - win))
    nudge(p, "hips", (4, 0, 3 * body))
    nudge(p, "chest", (6 - 10 * win, 0, -9 * body))
    nudge(p, "head", (-7 - 6 * win, -5 * body, -7 * body))
    p["fixed.left"] = p["fixed.right"] = 1 - min(1.0, 2 * win)
    p["hand.left"] = (0.02 + 0.10 * steer, 0.10, 0.97)
    p["hand.right"] = (-0.12 + 0.05 * wave(t, 0.8), 0.12 - 0.12 * mash, 0.97)
    for side, _ in SIDES:
        p[f"elbow.{side}"] = (1, -0.5, -0.3)
        p[f"foot.{side}"] = (0.10, 0, 0.06 if side == "left" else -0.10)
        cheer = 0.10 * wave(t, 0.5) * win
        p[f"hand.{side}"] = gesture(p[f"hand.{side}"], (0.72, 0.62 + cheer, 0.40), win, 0.2)
        layer(p, win, **{f"palm_{side}": -60.0})
        p[f"pitch.{side}"] += 12 * win * (0.5 + 0.5 * wave(t, 0.5))
    return p
