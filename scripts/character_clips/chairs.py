"""Celebrating on the chair: everybody's `success`, seen above the desk or the meeting table."""

from __future__ import annotations

from . import newcomers  # noqa: F401  their successes have to be there first
from .actions import CLIPS, between, clip
from .motion import BODIES, SEAT, SIDES, curve, hop, nudge

UP = 14 / 30  # seconds to get from the seat onto the feet
DOWN = 0.52  # to jump off again


def on_the_chair(sitting, party, seconds):
    """Hops from the seat onto the feet, celebrates up there, jumps off."""
    leaves = UP + seconds - 0.40  # the last part of a celebration only calms down

    def pose_at(t):
        if t < UP:
            pose = between(
                sitting,
                party(0.0),
                {
                    "": curve(t, [(0.10, 0), (0.42, 1)]),
                    "perch": curve(t, [(0.12, 0), (0.36, 1)]),
                    "forward": curve(t, [(0.12, 0), (0.36, 1)]),
                    "head": curve(t, [(0.16, 0), (UP, 1)]),
                },
            )
        else:
            pose = dict(party(min(t - UP, seconds)))
        pose["raise"] = SEAT["height"] * (curve(t, [(0.10, 0), (0.34, 1)]) - curve(t, [(leaves + 0.14, 0), (leaves + 0.42, 1)]))
        push = curve(t, [(0, 0), (0.12, 1), (0.24, 0)])
        crouch = curve(t, [(leaves - 0.08, 0), (leaves + 0.08, 1), (leaves + 0.18, 0)])
        land = curve(t, [(leaves + 0.38, 0), (leaves + 0.48, 1), (leaves + 0.72, 0)])
        air = hop(t, 0.10, 0.40, 1) + hop(t, leaves + 0.10, leaves + 0.44, 1)
        nudge(pose, "go", (0, 0.24 * air, 0))
        nudge(pose, "move", (0, -0.16 * crouch - 0.18 * land, 0))
        nudge(pose, "chest", (10 * push + 9 * crouch + 9 * land, 0, 0))
        nudge(pose, "head", (-8 * push - 8 * crouch - 8 * land, 0, 0))
        for side, _ in SIDES:
            nudge(pose, f"hand.{side}", (0.26 * air, 0.26 * air, 0))
            nudge(pose, f"foot.{side}", (0, 0.20 * air, 0))
        return pose

    return pose_at, leaves + DOWN + 0.22


for _name in (*(f"_{who}" for who in BODIES), ""):
    _party = CLIPS[f"success{_name}"]
    _at, _seconds = on_the_chair(CLIPS[f"desk{_name}"]["at"](0.0), _party["at"], _party["seconds"])
    clip(f"cheer{_name}", _seconds, loop=False, loose=0.0)(_at)
