"""Checks on the baked character clips: contract shape and visible motion faults."""

import json
import math
import multiprocessing
import struct
import unittest

import build_character_clips as clips
from character_clips.motion import DESK, REFERENCE, SEAT

RIGS = {"": clips.REFERENCE} | {who: clips.character_rig(who) for who in clips.BODIES}
CLIPS = {"": clips.shared()} | {who: clips.own(who) for who in clips.BODIES}


def parts(who):
    """File -> the clips in it."""
    if not who:
        return {clips.OUTPUT / "clips": CLIPS[""]}
    late = clips.pastimes.NAMES
    return {
        clips.OUTPUT / "clips" / who: {k: v for k, v in CLIPS[who].items() if k not in late},
        clips.OUTPUT / "pastimes" / who: {k: v for k, v in CLIPS[who].items() if k in late},
    }


def prepare(who):
    rig = RIGS[who]
    baked = {name: clips.bake(rig, source) for name, source in CLIPS[who].items()}
    return baked, clips.build(rig, CLIPS[who]), {path: clips.build(rig, found) for path, found in parts(who).items()}


def everything():
    """(body, clip) -> samples, body -> (glTF JSON, binary), and the same per file. The shared clips have the body ""."""
    with multiprocessing.Pool() as pool:
        done = dict(zip(RIGS, pool.map(prepare, RIGS, chunksize=1)))
    return {(who, name): track for who in done for name, track in done[who][0].items()}, {who: done[who][1] for who in done}, {
        who: done[who][2] for who in done
    }


BAKED, FILES, PARTS = everything()


def angle(a, b):
    return math.degrees(2 * math.acos(min(1.0, abs(clips.dot(a, b)))))


def sole(rig, places, turns, side, forward):
    """Model-space point under the foot, forward metres from the ankle."""
    spin, bone = (0.0, 0.0, 0.0, 1.0), side + "Foot"
    chain = []
    while bone != "root":
        chain.append(bone)
        bone = rig.bones[bone][0]
    for bone in reversed(chain):
        spin = clips.qmul(spin, turns[bone])
    foot = side + "Foot"
    return clips.add(places[foot], clips.rotate(spin, (0, -rig.at(foot)[1], forward)))


def frames(key):
    times, _, turns, places = BAKED[key]
    for i, t in enumerate(times):
        yield t, {bone: track[i] for bone, track in turns.items()}, places[i]


class ContractTest(unittest.TestCase):
    def test_required_clips_and_metadata(self):
        shared = {name for who, name in BAKED if not who}
        self.assertLessEqual({"idle", "walk", "work", "talk", "inspect", "blocked", "success"}, shared)
        for who, (document, _) in FILES.items():
            names = {a["name"] for a in document["animations"]}
            described = clips.metadata(RIGS[who], CLIPS[who])["clips"]
            with self.subTest(body=who):
                self.assertEqual(names, set(described))
                for info in described.values():
                    self.assertLessEqual({info[key] for key in ("enter", "exit") if key in info}, names)

    def test_identity_rest_and_allowed_tracks(self):
        for document, _ in FILES.values():
            self.assertEqual(len(document["nodes"]), 20)
            for node in document["nodes"]:
                self.assertFalse({"rotation", "scale", "matrix"} & set(node))
            for animation in document["animations"]:
                for channel in animation["channels"]:
                    target = channel["target"]
                    bone = document["nodes"][target["node"]]["name"]
                    self.assertNotEqual(bone, "root")
                    if target["path"] != "rotation":
                        self.assertEqual((bone, target["path"]), ("hips", "translation"))

    def test_checked_in_files_are_current(self):
        for who, path, (document, blob) in ((who, path, built) for who in PARTS for path, built in PARTS[who].items()):
            with self.subTest(file=str(path)):
                raw = path.with_suffix(".glb").read_bytes()
                size = struct.unpack("<I", raw[12:16])[0]
                self.assertTrue(json.loads(raw[20 : 20 + size]) == json.loads(json.dumps(document)))
                self.assertTrue(raw[28 + size : 28 + size + len(blob)] == blob)
                self.assertEqual(json.loads(path.with_suffix(".json").read_text("utf-8")), clips.metadata(RIGS[who], parts(who)[path]))

    def test_bodies_match_the_models(self):
        if not (clips.OUTPUT / "sora.glb").exists():
            self.skipTest("the character models are not in this checkout")
        self.assertEqual(clips.read_bodies(clips.OUTPUT), clips.BODIES)


class MotionTest(unittest.TestCase):
    def test_no_pops_inside_a_clip_or_across_the_loop(self):
        for key, (_, _, turns, _) in BAKED.items():
            for bone, track in turns.items():
                jump, frame = max((angle(a, b), i) for i, (a, b) in enumerate(zip(track, track[1:]), 1))
                with self.subTest(clip=key, bone=bone, frame=frame):
                    self.assertLess(jump, clips.turn_limit(RIGS[key[0]], key[1]))

    def test_enter_and_exit_clips_join_their_state(self):
        for who in FILES:
            for name, info in clips.metadata(RIGS[who], CLIPS[who])["clips"].items():
                for key, at in (("enter", -1), ("exit", 0)):
                    if not info.get(key, "").startswith(name):
                        continue  # shared by a relative: the engine fades between them
                    self.assertFalse(clips.CLIPS[info[key]]["loop"])
                    _, moves, turns, _ = BAKED[who, info[key]]
                    _, state_moves, state_turns, _ = BAKED[who, name]
                    with self.subTest(body=who, clip=info[key]):
                        self.assertLess(clips.length(clips.sub(moves[at], state_moves[0])), 1e-6)
                        self.assertLess(max(angle(track[at], state_turns[bone][0]) for bone, track in turns.items()), 0.1)

    def test_success_ends_in_the_idle_pose(self):
        for who in FILES:
            _, moves, turns, _ = BAKED[who, "success"]
            _, idle_moves, idle_turns, _ = BAKED[who, "idle"]
            with self.subTest(body=who):
                self.assertLess(clips.length(clips.sub(moves[-1], idle_moves[0])), 1e-6)
                self.assertLess(max(angle(track[-1], idle_turns[bone][0]) for bone, track in turns.items()), 1.5)

    def test_cheering_goes_from_the_desk_over_the_chair_to_the_floor(self):
        for who, rig in RIGS.items():
            _, moves, turns, _ = BAKED[who, "cheer"]
            _, desk_moves, desk_turns, _ = BAKED[who, "desk"]
            _, idle_moves, idle_turns, _ = BAKED[who, "idle"]
            with self.subTest(body=who):
                for at, other_moves, other_turns in ((0, desk_moves, desk_turns), (-1, idle_moves, idle_turns)):
                    self.assertLess(clips.length(clips.sub(moves[at], other_moves[0])), 1e-3)
                    self.assertLess(max(angle(track[at], other_turns[bone][0]) for bone, track in turns.items()), 1.5)
                low = min(sole(rig, places, turned, side, rig.ball)[1] for t, turned, places in frames((who, "cheer")) if 0.5 < t < 2.4 for side, _ in clips.SIDES)
                self.assertAlmostEqual(low, SEAT["height"], delta=0.025)

    def test_soles_stay_above_the_floor(self):
        for key in BAKED:
            rig = RIGS[key[0]]
            boot = [x * rig.size["foot"] for x in (-0.063, 0.176)]  # from heel to toe
            low, t = min((sole(rig, places, turns, side, x)[1], t) for t, turns, places in frames(key) for side, _ in clips.SIDES for x in boot)
            with self.subTest(clip=key, t=round(t, 2)):
                self.assertGreater(low, -0.022)

    def test_standing_feet_do_not_slide(self):
        for key in BAKED:
            if key[1] not in ("talk", "inspect", "deliver") and key not in (("", "idle"), ("", "blocked")):
                continue  # some characters hop or tap a foot
            rig = RIGS[key[0]]
            for side, _ in clips.SIDES:
                points = [sole(rig, places, turns, side, rig.ball) for _, turns, places in frames(key)]
                with self.subTest(clip=key, side=side):
                    self.assertLess(max(clips.length(clips.sub(point, points[0])) for point in points), 0.006)

    def test_planted_walking_feet_match_the_published_speed(self):
        for who, rig in RIGS.items():
            speed = clips.metadata(rig, CLIPS[who])["clips"]["walk"]["speed"]
            at = clips.CLIPS[CLIPS[who]["walk"]]["at"]
            for side, _ in clips.SIDES:
                flat = []
                for i in range(100):  # finer than the baked keys
                    pose = at(i / 100 * clips.WALK)
                    # Planted: on the floor, moving back, flat or rolling over the ball.
                    if pose[f"foot.{side}"][1] == 0 and pose[f"pitch.{side}"] >= 0:
                        _, turns, places = clips.solve(rig, pose)
                        flat.append((i, sole(rig, places, turns, side, rig.ball)[2]))
                self.assertGreater(len(flat), 20)
                for (i, z), (j, later) in zip(flat, flat[1:]):
                    if j == i + 1:
                        with self.subTest(body=who, side=side, at=i):
                            self.assertAlmostEqual(z - later, speed * clips.WALK / 100, delta=0.002)

    def test_hands_stay_out_of_the_head(self):
        for key in BAKED:
            radius = 0.31 * RIGS[key[0]].size["head"]
            gaps = []
            for t, _, places in frames(key):
                centre = clips.add(places["head"], clips.mul(clips.unit(clips.sub(places["head"], places["neck"])), radius))
                gaps += [(clips.length(clips.sub(places[side + "Hand"], centre)) - radius, t) for side, _ in clips.SIDES]
            gap, t = min(gaps)
            with self.subTest(clip=key, t=round(t, 2)):
                self.assertGreater(gap, 0)

    def test_the_bat_meets_the_ball(self):
        """The room draws the ball to the same places for everybody."""
        table = clips.pastimes
        for who, rig in RIGS.items():
            for stroke in range(len(table.RALLY)):
                _, turns, places = clips.solve(rig, clips.CLIPS[f"pingpong_{who}" if who else "pingpong"]["at"](table.STROKE * stroke))
                spin, bone, chain = (0.0, 0.0, 0.0, 1.0), "rightHand", []
                while bone != "root":
                    chain.append(bone)
                    bone = rig.bones[bone][0]
                for bone in reversed(chain):
                    spin = clips.qmul(spin, turns[bone])
                bat = clips.add(places["rightHand"], clips.rotate(spin, (-0.17, -0.05, 0)))
                with self.subTest(body=who, stroke=stroke):
                    self.assertLess(math.dist(bat, table.bat_at(stroke)), 0.045)

    def test_seated_hands_and_hips_meet_the_furniture(self):
        for who, rig in RIGS.items():
            places = BAKED[who, "desk"][3][0]
            with self.subTest(body=who):
                self.assertAlmostEqual(places["hips"][1] - rig.seat, SEAT["height"], delta=0.02)
                for side, _ in clips.SIDES:
                    x, y, z = places[side + "Hand"]
                    self.assertLess(DESK["height"], y)
                    self.assertLess(y, DESK["height"] + 0.09)
                    self.assertLess(DESK["edge"] - 0.03, z)


if __name__ == "__main__":
    unittest.main()
