"""Checks on the baked character clips: contract shape and visible motion faults."""

import json
import math
import struct
import unittest

import build_character_clips as clips

RIG = clips.reference_rig()
BAKED = {name: clips.bake(RIG, name) for name in clips.CLIPS}
DOCUMENT, BLOB = clips.build(RIG)


def angle(a, b):
    return math.degrees(2 * math.acos(min(1.0, abs(clips.dot(a, b)))))


def sole(places, turns, side, forward):
    """Model-space point under the foot, forward metres from the ankle."""
    spin, bone = (0.0, 0.0, 0.0, 1.0), side + "Foot"
    chain = []
    while bone != "root":
        chain.append(bone)
        bone = RIG.bones[bone][0]
    for bone in reversed(chain):
        spin = clips.qmul(spin, turns[bone])
    foot = side + "Foot"
    return clips.add(places[foot], clips.rotate(spin, (0, -RIG.at(foot)[1], forward)))


def frames(name):
    times, _, turns, places = BAKED[name]
    for i, t in enumerate(times):
        yield t, {bone: track[i] for bone, track in turns.items()}, places[i]


class ContractTest(unittest.TestCase):
    def test_required_clips_and_metadata(self):
        names = {a["name"] for a in DOCUMENT["animations"]}
        self.assertLessEqual({"idle", "walk", "work", "talk", "inspect", "blocked", "success"}, names)
        self.assertEqual(names, set(clips.metadata(RIG)["clips"]))

    def test_identity_rest_and_allowed_tracks(self):
        self.assertEqual(len(DOCUMENT["nodes"]), 20)
        for node in DOCUMENT["nodes"]:
            self.assertFalse({"rotation", "scale", "matrix"} & set(node))
        for animation in DOCUMENT["animations"]:
            for channel in animation["channels"]:
                target = channel["target"]
                bone = DOCUMENT["nodes"][target["node"]]["name"]
                self.assertNotEqual(bone, "root")
                if target["path"] != "rotation":
                    self.assertEqual((bone, target["path"]), ("hips", "translation"))

    def test_checked_in_files_are_current(self):
        folder = clips.OUTPUT
        raw = (folder / "clips.glb").read_bytes()
        size = struct.unpack("<I", raw[12:16])[0]
        self.assertEqual(json.loads(raw[20 : 20 + size]), json.loads(json.dumps(DOCUMENT)))
        self.assertEqual(raw[28 + size : 28 + size + len(BLOB)], BLOB)
        self.assertEqual(json.loads((folder / "clips.json").read_text("utf-8")), clips.metadata(RIG))


class MotionTest(unittest.TestCase):
    def test_no_pops_inside_a_clip_or_across_the_loop(self):
        for name, (_, _, turns, _) in BAKED.items():
            for bone, track in turns.items():
                for i in range(1, len(track)):
                    with self.subTest(clip=name, bone=bone, frame=i):
                        self.assertLess(angle(track[i - 1], track[i]), 42 if name == "success" else 35)

    def test_enter_and_exit_clips_join_their_state(self):
        for name, info in clips.metadata(RIG)["clips"].items():
            for key, at in (("enter", -1), ("exit", 0)):
                if key not in info:
                    continue
                self.assertFalse(clips.CLIPS[info[key]]["loop"])
                _, moves, turns, _ = BAKED[info[key]]
                _, state_moves, state_turns, _ = BAKED[name]
                self.assertLess(clips.length(clips.sub(moves[at], state_moves[0])), 1e-6)
                for bone, track in turns.items():
                    self.assertLess(angle(track[at], state_turns[bone][0]), 0.1)

    def test_success_ends_in_the_idle_pose(self):
        _, moves, turns, _ = BAKED["success"]
        _, idle_moves, idle_turns, _ = BAKED["idle"]
        self.assertLess(clips.length(clips.sub(moves[-1], idle_moves[0])), 1e-6)
        for bone, track in turns.items():
            self.assertLess(angle(track[-1], idle_turns[bone][0]), 0.5)

    def test_soles_stay_above_the_floor(self):
        for name in BAKED:
            for t, turns, places in frames(name):
                for side, _ in clips.SIDES:
                    for forward in (-0.063, 0.176):  # the boot from heel to toe
                        with self.subTest(clip=name, t=round(t, 2), side=side):
                            self.assertGreater(sole(places, turns, side, forward)[1], -0.015)

    def test_standing_feet_do_not_slide(self):
        for name in ("idle", "talk", "inspect", "blocked", "offline", "deliver"):
            for side, _ in clips.SIDES:
                points = [sole(places, turns, side, RIG.ball) for _, turns, places in frames(name)]
                for point in points:
                    with self.subTest(clip=name, side=side):
                        self.assertLess(clips.length(clips.sub(point, points[0])), 0.006)

    def test_planted_walking_foot_matches_the_published_speed(self):
        speed = clips.metadata(RIG)["clips"]["walk"]["speed"]
        for offset, side in ((0.0, "left"), (0.5, "right")):
            planted = []
            for i in range(100):  # finer than the baked keys
                u = (i / 100 + offset) % 1
                if 0.10 < u < clips.STANCE:  # flat, then rolling over the ball
                    _, turns, places = clips.solve(RIG, clips.walk(i / 100 * clips.WALK))
                    planted.append((u, sole(places, turns, side, RIG.ball)[2]))
            planted.sort()
            first, start = planted[0]
            for u, z in planted:
                moved = speed * (u - first) * clips.WALK
                self.assertAlmostEqual(start - z, moved, delta=0.003)

    def test_hands_stay_out_of_the_head(self):
        radius = 0.31
        for name in BAKED:
            for t, _, places in frames(name):
                neck = clips.sub(places["head"], places["neck"])
                centre = clips.add(places["head"], clips.mul(clips.unit(neck), radius))
                for side, _ in clips.SIDES:
                    with self.subTest(clip=name, t=round(t, 2), side=side):
                        gap = clips.length(clips.sub(places[side + "Hand"], centre))
                        self.assertGreater(gap, radius)


if __name__ == "__main__":
    unittest.main()
