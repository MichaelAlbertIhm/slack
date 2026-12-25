"""Bake Dorka's character action clips to mesh-free GLBs.

The clips are functions of time in character_clips/: actions.py and interactions.py
are shared by everyone, signatures.py, quiet.py and social.py hold the ways of single characters.
clips.glb has the shared clips on the reference body. clips/<character id>.glb has the
clips of one character, solved on that character's own joints: its signature clips
and every shared clip in which hands or body touch something. pastimes/<character id>.glb
has what it does in a break; an app may load that later.
"""

from __future__ import annotations

import argparse
import functools
import json
import math
import multiprocessing
import struct
from pathlib import Path

from character_clips import breaks, chairs, interactions, moments, newcomers, newcomers_breaks, pastimes, quiet, signatures, social  # noqa: F401  register their clips
from character_clips.actions import CLIPS, STANCE, STEP, TAKES_AFTER, WALK, walk  # noqa: F401
from character_clips.motion import (
    BODIES, BODIES_FILE, REFERENCE, SIDES, add, blend, character_rig, dot, length, mul, nudge, qinv, qmul, rotate, solve, sub, unit,
)

OUTPUT = Path(__file__).parents[1] / "apps/cowork-desktop/assets/characters3d"
FPS = 30
# Shared clips in which hands meet or touch chairs, laptops, tablets, parcels or the arcade machine.
TOUCHING = ("work", "desk", "chat", "listen", "rest", "gossip", "nap", "inspect", "deliver", "clap", "high_five", "play", "drink", *pastimes.NAMES)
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


# The fastest a joint may turn, in degrees per frame, on the reference body.
TURN = 36
FAST = {"walk": 42, "carry": 42, "success": 42, "cheer": 42, "work_in": 55, "offline_in": 55, "clap": 45, "high_five": 55}


def turn_limit(rig, name):
    """Shorter limbs turn faster for the same move."""
    return FAST.get(name, TURN) * max(1, 0.9 * REFERENCE.leg / rig.leg)


def calm(track, limit, loop):
    """Spread a turn that is too fast for one frame over its neighbours.

    A limb that folds up close to its own root flips there. The hand or foot is hardly
    elsewhere a frame earlier or later, so the flip may take longer.
    """
    count = len(track) - 1 if loop else len(track)
    near = math.cos(math.radians(limit) / 2)
    for _ in range(60):
        fast = [i for i in range(1, len(track)) if abs(dot(track[i - 1], track[i])) < near]
        if not fast:
            break
        for k in sorted({i + d for i in fast for d in range(-3, 3)}):
            if loop:
                k %= count
            elif not 0 < k < count - 1:
                continue
            before, here, after = track[k - 1 if k else count - 1], track[k], track[k + 1]
            before, after = (mul(q, -1) if dot(q, here) < 0 else q for q in (before, after))
            mean = add(mul(here, 2), add(before, after))
            track[k] = mul(mean, 1 / length(mean))
            if loop and k == 0:
                track[-1] = track[0]
    return track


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
        if "Arm" in bone or "Leg" in bone:
            plain = name.rpartition("_")[0] if name.rpartition("_")[2] in BODIES else name
            track = calm(track, 0.94 * turn_limit(rig, plain), spec["loop"])
        for i in range(1, len(track)):  # stay in one hemisphere for lerp
            if dot(track[i - 1], track[i]) < 0:
                track[i] = mul(track[i], -1)
        turns[bone] = track
    for side, _ in SIDES:  # a calmed leg must not tilt the sole
        upper, lower, foot = (side + bone for bone in ("UpperLeg", "LowerLeg", "Foot"))
        for i, (_, was, _) in enumerate(frames):
            sole = qmul(qmul(was[upper], was[lower]), was[foot])
            q = qmul(qinv(qmul(turns[upper][i], turns[lower][i])), sole)
            turns[foot][i] = mul(q, -1) if i and dot(q, turns[foot][i - 1]) < 0 else q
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


def shared():
    """Published name -> clip, for the clips that everybody can play."""
    return {name: name for name in CLIPS if name.rsplit("_", 1)[-1] not in BODIES}


def own(character):
    """Published name -> clip, for the clips made for one character."""
    found = {}
    for name, spec in CLIPS.items():
        plain, _, owner = name.rpartition("_")
        if owner == character:
            found[plain] = name  # the enter and exit clips of its own come later in CLIPS
            for key in ("enter", "exit"):
                if key in spec:
                    found.setdefault(spec[key], spec[key])
    for name in TOUCHING:
        found.setdefault(name, name)
        for key in ("enter", "exit"):
            if key in CLIPS[name]:
                found.setdefault(CLIPS[name][key], CLIPS[name][key])
    return found


def metadata(rig, clips):
    described = {}
    for published, name in clips.items():
        spec = CLIPS[name]
        described[published] = {"loop": spec["loop"]}
        if "speed" in spec:
            described[published]["speed"] = round(walk_speed(rig), 3)
        if "contact" in spec:  # when and where the right palm meets the other's
            _, _, places = solve(rig, spec["at"](spec["contact"]))
            arm = unit(sub(places["rightHand"], places["rightLowerArm"]))
            palm = add(places["rightHand"], add(mul(arm, 0.045 * rig.size["hand"]), (0, 0, 0.02 * rig.size["hand"])))
            described[published] |= {"contact": spec["contact"], "palm": [round(x, 3) for x in palm]}
        described[published] |= {key: spec[key] for key in ("props", "enter", "exit") if key in spec}
    return {"version": 1, "clips": described}


def build(rig, clips):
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

    for published, name in clips.items():
        times, moves, turns, _ = bake(rig, name)
        samplers, channels = [], []
        tracks = [("hips", "translation", moves, 0.0004)]
        tracks += [(bone, "rotation", track, 0.0022 if bone in TRUNK else 0.004) for bone, track in turns.items()]
        for bone, path, values, tolerance in tracks:
            at, kept = thin(times, values, tolerance)
            if path == "rotation":
                kept = [unit(q) for q in kept]
            samplers.append({"input": store(at, "SCALAR"), "output": store(kept, "VEC4" if path == "rotation" else "VEC3")})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": index[bone], "path": path}})
        animations.append({"name": published, "samplers": samplers, "channels": channels})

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


def read_bodies(models):
    """Joints and part sizes of every character, from the finished models."""
    bodies = {}
    for character in dict.fromkeys((*BODIES, *TAKES_AFTER)):
        raw = (models / f"{character}.glb").read_bytes()
        document = json.loads(raw[20 : 20 + struct.unpack("<I", raw[12:16])[0]])
        at = {node["name"]: [round(x, 5) for x in node["translation"]] for node in document["nodes"] if "translation" in node}
        size = document["asset"]["extras"]["proportions"]
        bodies[character] = {bone: at[bone][1] for bone in ("hips", "spine", "chest", "neck", "head")} | {
            "shoulder": at["leftShoulder"][:2],
            "upperArm": at["leftUpperArm"][0],
            "lowerArm": at["leftLowerArm"][0],
            "hand": at["leftHand"][0],
            "upperLeg": at["leftUpperLeg"][:2],
            "lowerLeg": at["leftLowerLeg"][1],
            "foot": at["leftFoot"][1],
            "size": {part: size[part] for part in ("head", "width", "depth", "hand", "foot", "thigh")},
        }
    return bodies


def write(folder, name, rig, clips):
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / f"{name}.glb"
    write_glb(target, *build(rig, clips))
    text = json.dumps(metadata(rig, clips), indent=1) + "\n"
    (folder / f"{name}.json").write_text(text, encoding="utf-8")
    return f"{target}: {len(clips)} clips, {target.stat().st_size / 1024:.0f} KiB"


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("folder", type=Path, nargs="?", default=OUTPUT)
    parser.add_argument("--bodies", type=Path, metavar="MODELS", help="first read the joints again from the models in this folder")
    args = parser.parse_args()
    if args.bodies:
        lines = [f' "{name}": {json.dumps(body)}' for name, body in read_bodies(args.bodies).items()]
        BODIES_FILE.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")
        BODIES.update(json.loads(BODIES_FILE.read_text("utf-8")))
    jobs = [(args.folder, "clips", REFERENCE, shared())]
    for character in BODIES:
        rig, clips = character_rig(character), own(character)
        jobs += [
            (args.folder / "clips", character, rig, {k: v for k, v in clips.items() if k not in pastimes.NAMES}),
            (args.folder / "pastimes", character, rig, {k: v for k, v in clips.items() if k in pastimes.NAMES}),
        ]
    with multiprocessing.Pool() as pool:
        for line in pool.starmap(write, jobs, chunksize=1):
            print(line)


if __name__ == "__main__":
    main()
