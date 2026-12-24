"""Bake Dorka's character action clips to a mesh-free GLB.

The clips are functions of time in character_clips/actions.py (shared by everyone)
and character_clips/signatures.py (walks and idles of single characters).
"""

from __future__ import annotations

import argparse
import functools
import json
import math
import struct
from pathlib import Path

from character_clips import signatures  # noqa: F401  registers its clips
from character_clips.actions import CLIPS, STANCE, STEP, WALK, walk  # noqa: F401
from character_clips.motion import (
    SIDES, add, blend, dot, length, mul, nudge, qmul, reference_rig, rotate, solve, sub, unit,
)

OUTPUT = Path(__file__).parents[1] / "apps/cowork-desktop/assets/characters3d"
FPS = 30
TRUNK = {"hips", "spine", "chest", "neck"}  # an error here moves the whole upper body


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


@functools.cache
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
        if "speed" in spec:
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

    blob, accessors, animations, stored = bytearray(), [], [], {}

    def store(rows, kind):
        key = (kind, tuple(rows))
        if key in stored:  # many tracks share their key times
            return stored[key]
        flat = [x for row in rows for x in (row if isinstance(row, tuple) else (row,))]
        start = len(blob)
        accessor = {"bufferView": 0, "byteOffset": start, "componentType": 5126, "count": len(rows), "type": kind}
        if kind == "VEC4":  # quaternions as normalized shorts: half the size, exact to 0.01 degrees
            accessor |= {"componentType": 5122, "normalized": True}
            blob.extend(struct.pack(f"<{len(flat)}h", *(round(32767 * x) for x in flat)))
        else:
            blob.extend(struct.pack(f"<{len(flat)}f", *flat))
        if kind == "SCALAR":
            accessor |= {"min": [struct.unpack("<f", struct.pack("<f", min(rows)))[0]],
                         "max": [struct.unpack("<f", struct.pack("<f", max(rows)))[0]]}
        accessors.append(accessor)
        stored[key] = len(accessors) - 1
        return stored[key]

    for name, spec in CLIPS.items():
        times, moves, turns, _ = bake(rig, name)
        samplers, channels = [], []
        tracks = [("hips", "translation", moves, 0.0004)]
        tracks += [(bone, "rotation", track, 0.0018 if bone in TRUNK else 0.003) for bone, track in turns.items()]
        for bone, path, values, tolerance in tracks:
            at, kept = thin(times, values, tolerance)
            if path == "rotation":
                kept = [unit(q) for q in kept]
            samplers.append({"input": store(at, "SCALAR"), "output": store(kept, "VEC4" if path == "rotation" else "VEC3")})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": index[bone], "path": path}})
        animations.append({"name": name, "samplers": samplers, "channels": channels})

    return {
        "asset": {"version": "2.0", "generator": "Dorka build_character_clips.py"},
        "scene": 0,
        "scenes": [{"nodes": [index[n] for n in names if rig.bones[n][0] is None]}],
        "nodes": nodes,
        "buffers": [{"byteLength": len(blob)}],
        "bufferViews": [{"buffer": 0, "byteLength": len(blob)}],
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
