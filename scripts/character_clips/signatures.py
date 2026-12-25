"""Clips that belong to one character, named <clip>_<character id>.

A character without its own version plays the shared clip.
"""

from __future__ import annotations

from .actions import (
    CLIPS, IDLE, WALK, at_desk, clip, gesture, get_up, laptop_in_hand, linger, on_sofa, seated, sit_down, stretch_up,
    loaded, trot, ways_in_and_out, work, for_both_designs,
)
from .motion import SIDES, blend, breathe, curve, drift, hop, layer, lean, nudge, rotate, stand, turn, wave


@for_both_designs
def walks(character, **manner):
    clip(f"walk_{character}", WALK, loose=0.35, speed=True)(lambda t: trot(t, **manner))
    clip(f"carry_{character}", WALK, loose=0.35, speed=True, props=["parcel"])(lambda t: loaded(t, **manner))


@for_both_designs
def idles(character, **notes):
    """Register an idle that adds to the shared one: change(pose, t)."""

    def register(change):
        def pose_at(t):
            pose = linger(t)
            change(pose, t)
            return pose

        clip(f"idle_{character}", IDLE, **notes)(pose_at)
        return change

    return register


def span(t, start, end, ease=0.4):
    """0 to 1 to 0 around an action, looping with the idle."""
    return curve(t, [(start, 0), (start + ease, 1), (end - ease, 1), (end, 0)], IDLE)


def arms(pose, amount, hand, elbow, **more):
    for side, _ in SIDES:
        pose[f"hand.{side}"] = gesture(pose[f"hand.{side}"], hand, amount, 0.12)
        layer(pose, amount, **{f"elbow_{side}": elbow}, **{f"{k}_{side}": v for k, v in more.items()})


POCKETS = {"hand": (0.16, -0.74, 0.14), "elbow": (1, 0, -0.6)}
MUFF = {"hand": (-0.12, -0.63, 0.20), "elbow": (1, -0.2, -0.4)}
LAP = {"hand": (0.02, -0.56, 0.62), "elbow": (1, -0.1, -0.5)}


# --------------------------------------------------- sora: sure of herself

walks("sora", roll=8, yaw=17, counter=24, head=-13, front=(0.16, -0.30, 0.78), back=(0.62, -0.62, -0.42))
walks("sora-px", roll=5, yaw=13, counter=20, bounce=0.06, bend=3, hunch=0, head=-13, toe=0, front=(0.42, -0.50, 0.70), back=(0.72, -0.60, -0.42), elbow=(1, -0.1, -0.7))


@idles("sora")
def sora(p, t):
    """A hand on the hip; tosses the hair back."""
    layer(p, 1.0, hand_right=(0.16, -0.66, 0.24), elbow_right=(1, 0, -0.35), palm_right=30.0)
    nudge(p, "hips", (0, 0, -2))
    k = span(t, 7.9, 10.0)
    toss = curve(t, [(8.6, 0), (8.9, -1), (9.2, 1), (9.8, 0)], IDLE)
    p["hand.left"] = gesture(p["hand.left"], (0.80, 0.42 + 0.10 * toss, 0.30 - 0.20 * toss), k, 0.3)
    layer(p, k, elbow_left=(1, -0.6, -0.2), palm_left=-60.0)
    nudge(p, "head", (-7 * toss, 15 * toss, 9 * k))
    nudge(p, "chest", (-5 * k, 0, 0))


@idles("sora-px")
def sora_px(p, t):
    """Stands ready, hands beside the hips; tosses the hair back."""
    k = span(t, 7.9, 10.0)
    toss = curve(t, [(8.6, 0), (8.9, -1), (9.2, 1), (9.8, 0)], IDLE)
    p["hand.left"] = gesture(p["hand.left"], (0.80, 0.42 + 0.10 * toss, 0.30 - 0.20 * toss), k, 0.3)
    layer(p, k, elbow_left=(1, -0.6, -0.2), palm_left=-60.0)
    nudge(p, "head", (-7 * toss, 15 * toss, 9 * k))
    nudge(p, "chest", (-5 * k, 0, 0))


# --------------------------- ari: grumpy in a hoodie; ari-px: alert, a bit proud

walks("ari", roll=6, yaw=8, counter=7, hunch=13, bend=9, head=-14, nod=2, front=MUFF["hand"], back=MUFF["hand"], elbow=MUFF["elbow"], toe=0)
walks("ari-px", roll=4, yaw=12, counter=18, bounce=0.06, bend=5, hunch=2, head=-15, lift=0.30, front=(0.42, -0.50, 0.70), back=(0.72, -0.60, -0.42), elbow=(1, -0.1, -0.7))


@idles("ari")
def ari(p, t):
    """Hands in the front pocket; huffs, looks away and taps a foot."""
    arms(p, 1.0, **MUFF)
    nudge(p, "spine", (4, 0, 0))
    nudge(p, "chest", (5, 0, 0))
    huff = curve(t, [(7.8, 0), (8.2, 1), (8.4, 1), (8.6, 0)], IDLE)
    away = span(t, 8.3, 11.2, 0.35)
    tap = sum(curve(t, [(at - 0.14, 0), (at, 1), (at + 0.12, 0)], IDLE) for at in (9.0, 9.35, 9.7, 10.05, 10.4))
    nudge(p, "chest", (-8 * huff + 3 * away, 9 * away, 0))
    nudge(p, "head", (-5 * huff - 4 * away, 27 * away, -4 * away))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -13 * huff))
    p["pitch.right"] = p["pitch.right"] * (1 - min(1, 4 * tap)) - 15 * tap


@idles("ari-px")
def ari_px(p, t):
    """Stands alert; huffs, looks away and taps a foot."""
    huff = curve(t, [(7.8, 0), (8.2, 1), (8.4, 1), (8.6, 0)], IDLE)
    away = span(t, 8.3, 11.2, 0.35)
    tap = sum(curve(t, [(at - 0.14, 0), (at, 1), (at + 0.12, 0)], IDLE) for at in (9.0, 9.35, 9.7, 10.05, 10.4))
    nudge(p, "chest", (-8 * huff + 3 * away, 9 * away, 0))
    nudge(p, "head", (-5 * huff - 4 * away, 27 * away, -4 * away))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -13 * huff))
    p["pitch.right"] = p["pitch.right"] * (1 - min(1, 4 * tap)) - 15 * tap


# ------------------------------------------------------------ noah: shy

walks("noah", roll=3, yaw=6, counter=6, bounce=0.05, hunch=9, head=-9, toe=-9, lift=0.20, front=(-0.24, -0.26, 0.80), back=(-0.24, -0.34, 0.74), elbow=(0.9, -0.8, -0.3))
walks("noah-px", roll=8, yaw=9, counter=14, bounce=0.05, bend=3, hunch=0, head=-13, toe=0, width=0.04, front=(0.44, -0.54, 0.62), back=(0.66, -0.62, -0.30), elbow=(1, -0.1, -0.7))


@idles("noah")
def noah(p, t):
    """Knees together, fidgeting; hides behind both hands and peeks out."""
    for side, _ in SIDES:
        p[f"toe.{side}"] = -10.0
    fidget = wave(t, 0.6) * (0.5 + 0.5 * wave(t, 6.0))
    arms(p, 1.0, (-0.34, -0.44, 0.74), (0.9, -0.6, -0.4))
    nudge(p, "hand.left", (0.03 * fidget, 0.04 * fidget, 0))
    nudge(p, "hand.right", (0.03 * fidget, -0.04 * fidget, 0))
    nudge(p, "chest", (4, 0, 0))
    nudge(p, "head", (-1, 0, 0))
    hide = curve(t, [(7.7, 0), (8.1, 1), (9.0, 1), (9.3, 0.62), (10.1, 0.62), (10.3, 1), (10.8, 1), (11.4, 0)], IDLE)
    peek = curve(t, [(9.0, 0), (9.3, 1), (10.1, 1), (10.3, 0)], IDLE)
    arms(p, hide, (-0.22, 0.20, 0.92), (0.8, -1, -0.1), palm=60.0)
    nudge(p, "head", (9 * hide - 13 * peek, 13 * peek, 8 * peek))
    nudge(p, "chest", (6 * hide, 0, 0))
    nudge(p, "move", (0, -0.05 * hide, 0))


@idles("noah-px")
def noah_px(p, t):
    """Stands square and calm; hides behind both paws and peeks out."""
    hide = curve(t, [(7.7, 0), (8.1, 1), (9.0, 1), (9.3, 0.62), (10.1, 0.62), (10.3, 1), (10.8, 1), (11.4, 0)], IDLE)
    peek = curve(t, [(9.0, 0), (9.3, 1), (10.1, 1), (10.3, 0)], IDLE)
    arms(p, hide, (-0.22, 0.20, 0.92), (0.8, -1, -0.1), palm=60.0)
    nudge(p, "head", (9 * hide - 13 * peek, 13 * peek, 8 * peek))
    nudge(p, "chest", (6 * hide, 0, 0))
    nudge(p, "move", (0, -0.05 * hide, 0))


# --------------------------------------------------- rin: loves the stage

walks("rin", roll=10, yaw=19, counter=16, width=-0.10, head=-12, front=(0.52, -0.58, 0.44), back=(0.66, -0.56, -0.26), elbow=(0.3, -0.2, -1), palm=30.0)


@idles("rin")
def rin(p, t):
    """Sways with the palms out; a big wave with a hop."""
    sway = wave(t, 2.0)
    nudge(p, "hips", (0, 0, 3.0 * sway))
    nudge(p, "chest", (0, 0, -4.2 * wave(t, 2.0, 0.06)))
    nudge(p, "head", (0, 0, 3.0 * wave(t, 2.0, 0.12)))
    arms(p, 1.0, (0.56, -0.74, 0.14), (0.4, 0, -1), palm=25.0)
    k = span(t, 7.9, 10.8)
    side_wave = wave(t, 0.4) * span(t, 8.2, 10.5)
    p["hand.right"] = gesture(p["hand.right"], (0.78 + 0.16 * side_wave, 0.46, 0.40), k, 0.3)
    layer(p, k, elbow_right=(1, -0.5, -0.3), palm_right=-80.0)
    nudge(p, "wrist.right", (0, 0, 18 * wave(t, 0.4, 0.15) * k))
    jump(p, t, 8.45, 8.72, 0.20)
    nudge(p, "head", (-6 * k, 0, -9 * k))


@idles("rin-px")
def rin_px(p, t):
    """Sways with both hands in the jacket pockets; a big wave with a hop."""
    sway = wave(t, 2.0)
    nudge(p, "hips", (0, 0, 3.0 * sway))
    nudge(p, "chest", (0, 0, -4.2 * wave(t, 2.0, 0.06)))
    nudge(p, "head", (0, 0, 3.0 * wave(t, 2.0, 0.12)))
    arms(p, 1.0, **POCKETS)
    k = span(t, 7.9, 10.8)
    side_wave = wave(t, 0.4) * span(t, 8.2, 10.5)
    p["hand.right"] = gesture(p["hand.right"], (0.78 + 0.16 * side_wave, 0.46, 0.40), k, 0.3)
    layer(p, k, elbow_right=(1, -0.5, -0.3), palm_right=-80.0)
    nudge(p, "wrist.right", (0, 0, 18 * wave(t, 0.4, 0.15) * k))
    jump(p, t, 8.45, 8.72, 0.20)
    nudge(p, "head", (-6 * k, 0, -9 * k))


def jump(pose, t, start, end, height):
    """A small hop on the spot with its crouch before and after."""
    crouch = curve(t, [(start - 0.22, 0), (start - 0.06, 1), (start + 0.02, 0)]) if t < start + 0.02 else 0.0
    if t > end - 0.02:
        crouch = curve(t, [(end - 0.02, 0), (end + 0.07, 0.9), (end + 0.28, 0)])
    up = hop(t, start, end, height)
    # Knees stay soft, so that the landing does not lock them.
    soft = curve(t, [(start - 0.22, 0), (start, 1), (end, 1), (end + 0.28, 0)])
    nudge(pose, "move", (0, up - min(0.5 * height, 0.24) * crouch - 0.045 * soft, 0))
    fold = min(70 * height, 26) * crouch
    nudge(pose, "hips", (fold, 0, 0))
    nudge(pose, "head", (-0.7 * max(0, fold - 14), 0, 0))  # keep the face in view
    for side, _ in SIDES:
        nudge(pose, f"foot.{side}", (0, up, 0))
        toes = hop(t, start - 0.05, end + 0.05, 1.0)
        pose[f"pitch.{side}"] = pose[f"pitch.{side}"] * (1 - toes) + 18 * toes


# ------------------------------------------------------------ patch: cat

walks("patch", roll=4, yaw=12, counter=18, bounce=0.06, bend=5, hunch=2, head=-15, lift=0.32, front=(0.42, -0.50, 0.70), back=(0.72, -0.60, -0.42), elbow=(1, -0.1, -0.7))


@idles("patch")
def patch(p, t):
    """Washes a cheek with one paw."""
    k = span(t, 7.8, 11.0)
    rub = wave(t, 0.55) * span(t, 8.2, 10.6)
    p["hand.right"] = gesture(p["hand.right"], (0.02, 0.16 + 0.12 * rub, 0.94), k, 0.2)
    layer(p, k, elbow_right=(1, -0.8, -0.1), palm_right=40.0)
    nudge(p, "head", (7 * k + 4 * rub, -11 * k, 11 * k - 3 * rub))
    nudge(p, "chest", (4 * k, -5 * k, 0))
    layer(p, k, hand_left=(-0.10, -0.56, 0.62))


# ------------------------------------------------------ kai: laid back

walks("kai", roll=5, yaw=13, counter=20, bounce=0.06, bend=3, hunch=0, head=-13, front=(0.42, -0.50, 0.70), back=(0.72, -0.60, -0.42), elbow=(1, -0.1, -0.7), toe=0)


@idles("kai")
def kai(p, t):
    """Checks a watch and shrugs."""
    nudge(p, "chest", (-3, 0, 0))
    k = span(t, 7.7, 9.5)
    p["hand.left"] = gesture(p["hand.left"], (-0.24, -0.18, 0.78), k, 0.12)
    layer(p, k, elbow_left=(1, -0.3, -0.3), palm_left=30.0)
    nudge(p, "head", (13 * k, 9 * k, 4 * k))
    shrug = curve(t, [(9.4, 0), (9.75, 1), (10.4, 1), (10.8, 0)], IDLE)
    arms(p, shrug, (0.72, -0.34, 0.44), (0.4, -1, -0.5), palm=-100.0)
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -17 * shrug))
    nudge(p, "head", (-4 * shrug, 0, 12 * shrug))


# ------------------------------------------------ echo: eager little robot

walks("echo", roll=2, yaw=5, counter=12, bounce=0.04, head=-13, nod=0.5, steady=0, front=(0.56, -0.56, 0.62), back=(0.66, -0.58, -0.56), elbow=(1, 0, -0.6), palm=0.0, width=0.0)


@idles("echo", loose=0.0)
def echo(p, t):
    """Scans the room in steps, then beeps with a double nod."""
    arms(p, 1.0, (0.44, -0.82, 0.02), (1, 0, -0.25))
    steps = [(7.8, 0), (7.95, 16), (8.3, 16), (8.45, 32), (8.9, 32), (9.1, 0), (9.3, 0), (9.45, -16), (9.8, -16), (9.95, -32), (10.4, -32), (10.6, 0)]
    nudge(p, "head", (0, curve(t, steps, IDLE), 0))
    beep = sum(curve(t, [(at - 0.12, 0), (at, 1), (at + 0.14, 0)], IDLE) for at in (10.95, 11.3))
    nudge(p, "head", (9 * beep, 0, 0))
    nudge(p, "move", (0, -0.03 * beep, 0))
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (0.10 * beep, 0.14 * beep, 0.10 * beep))


# ---------------------------------------------------------- yuna: graceful

walks("yuna", roll=5, yaw=12, counter=12, bounce=0.045, bend=3, hunch=0, head=-13, nod=1.5, width=-0.08, lift=0.20, front=(0.46, -0.64, 0.46), back=(0.62, -0.68, -0.24), elbow=(1, 0, -0.7), palm=15.0)


@idles("yuna")
def yuna(p, t):
    """Tucks a lock of hair behind the ear."""
    k = span(t, 7.9, 10.4, 0.5)
    tuck = curve(t, [(8.5, 0), (9.2, 1), (9.7, 1), (10.2, 0)], IDLE)
    p["hand.left"] = gesture(p["hand.left"], (0.52 + 0.14 * tuck, 0.44, 0.66 - 0.34 * tuck), k, 0.15)
    layer(p, k, elbow_left=(0.9, -0.8, -0.1), palm_left=-30.0)
    nudge(p, "head", (5 * k, -9 * k, 9 * k))


# ------------------------------------------------------- index: a bunny

walks("index", gap=0.10, bounce=0.0, low=0.11, roll=1, yaw=3, counter=4, sway=0, bend=10, hunch=5, head=-13, nod=0, lift=0.34, front=(0.50, -0.56, 0.44), back=(0.58, -0.66, 0.10), elbow=(1, -0.1, -0.6), palm=20.0)


@idles("index")
def index(p, t):
    """Paws up and three quick hops, then a sniff."""
    k = span(t, 7.7, 10.2)
    arms(p, k, (0.02, -0.30, 0.74), (0.7, -0.8, -0.5), palm=20.0)
    for start in (8.15, 8.65, 9.15):
        jump(p, t, start, start + 0.24, 0.24)
    sniff = wave(t, 0.2) * span(t, 9.8, 11.0, 0.2)
    nudge(p, "head", (-6 * k + 1.8 * sniff - 5 * span(t, 9.8, 11.2), 0, 0))


# ------------------------------------------------------ min: thinks a lot

walks("min", roll=4, yaw=11, counter=17, hunch=1, head=-15, front=(0.36, -0.50, 0.66), back=(0.64, -0.62, -0.32), elbow=(1, -0.1, -0.7))


@idles("min")
def minseo(p, t):
    """Pushes the glasses up, then has an idea."""
    k = span(t, 7.8, 9.2, 0.45)
    push = curve(t, [(8.2, 0), (8.45, 1), (8.8, 0)], IDLE)
    p["hand.right"] = gesture(p["hand.right"], (-0.34, 0.20 + 0.10 * push, 0.96), k, 0.12)
    layer(p, k, elbow_right=(0.8, -1, -0.1), palm_right=20.0)
    nudge(p, "head", (8 * k - 8 * push, 0, -3 * k))
    idea = span(t, 9.3, 11.1, 0.35)
    p["hand.right"] = gesture(p["hand.right"], (0.46, 0.44, 0.62), idea, 0.12)
    layer(p, idea, elbow_right=(1, -0.8, -0.2), palm_right=-70.0)
    nudge(p, "head", (-9 * idea, -8 * idea, -7 * idea))
    nudge(p, "chest", (-5 * idea, 0, 0))


# ------------------------------------------------ orbit: walks on the moon

walks("orbit", roll=5, yaw=7, counter=6, bounce=0.03, bend=2, hunch=0, head=-9, nod=1, lift=0.34, front=(0.62, -0.52, 0.40), back=(0.76, -0.46, -0.05), elbow=(0.3, -0.4, -1), palm=-10.0)


@idles("orbit", loose=0.6)
def orbit(p, t):
    """The arms float up while the eyes follow a star across the sky."""
    float_up = curve(t, [(6.9, 0), (8.6, 1), (10.0, 1), (11.6, 0)], IDLE)
    bob = wave(t, 3.0)
    arms(p, 1.0, (0.44, -0.80, 0.06), (1, 0, -0.3))
    arms(p, float_up, (0.92, -0.10 + 0.08 * bob, 0.28), (0.2, -1, -0.5))
    star = curve(t, [(7.4, 0), (8.2, 24), (10.3, -24), (11.2, 0)], IDLE)
    nudge(p, "head", (-15 * float_up, star, -0.2 * star))
    nudge(p, "chest", (-5 * float_up, 0.3 * star, 0))
    nudge(p, "move", (0, 0.09 * float_up, 0))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 14 * float_up


# -------------------------------------------------------- jin: the elder

walks("jin", roll=3, yaw=8, counter=11, bounce=0.04, bend=4, hunch=1, head=-14, nod=1.5, lift=0.17, toe=2, front=(0.44, -0.62, 0.46), back=(0.60, -0.68, -0.18), elbow=(1, 0, -0.6))


@idles("jin")
def jin(p, t):
    """Straight as a candle; strokes the chin and nods to himself."""
    nudge(p, "chest", (-3, 0, 0))
    k = span(t, 7.6, 11.2, 0.55)
    stroke = wave(t, 0.8) * span(t, 8.2, 9.8)
    p["hand.right"] = gesture(p["hand.right"], (-0.40, 0.06 - 0.06 * stroke, 0.88), k, 0.12)
    layer(p, k, elbow_right=(0.7, -1, -0.1), wrist_right=(0, 0, -20), hand_left=(-0.30, -0.46, 0.60), elbow_left=(1, -0.3, -0.3))
    nod = sum(curve(t, [(at - 0.25, 0), (at, 1), (at + 0.3, 0)], IDLE) for at in (10.0, 10.55))
    nudge(p, "head", (-4 * k + 11 * nod, 9 * k, 5 * k))


# ------------------------------------------------- muse: up to something

walks("muse", roll=5, yaw=12, counter=16, bounce=0.06, bend=5, hunch=2, head=-16, lift=0.32, front=(0.40, -0.52, 0.62), back=(0.66, -0.60, -0.30), elbow=(1, -0.1, -0.7))


@idles("muse")
def muse(p, t):
    """Rubs the paws together and checks that nobody is watching."""
    k = span(t, 7.6, 11.2)
    rub = wave(t, 0.36) * span(t, 8.0, 10.8)
    arms(p, k, (-0.36, -0.34, 0.78), (0.9, -0.5, -0.4))
    nudge(p, "hand.left", (0, 0.05 * rub, 0.05 * rub))
    nudge(p, "hand.right", (0, -0.05 * rub, -0.05 * rub))
    glance = curve(t, [(8.3, 0), (8.5, 26), (9.2, 26), (9.45, -26), (10.2, -26), (10.5, 0)], IDLE)
    nudge(p, "head", (7 * k, glance, 0.2 * glance))
    nudge(p, "chest", (8 * k, 0.15 * glance, 0))
    nudge(p, "move", (0, -0.06 * k, 0))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -9 * k))


# ------------------------------------------------ bolt: strong and heavy

walks("bolt", roll=9, yaw=9, counter=13, bounce=0.09, width=0.08, toe=0, head=-9, nod=5, front=(0.64, -0.54, 0.50), back=(0.66, -0.66, -0.22), elbow=(0.9, 0, -0.7), palm=20.0)


@idles("bolt")
def bolt(p, t):
    """Stands wide; flexes twice."""
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (0.10, 0, 0))
        p[f"toe.{side}"] = 5.0
    nudge(p, "move", (0, -0.025, 0))
    arms(p, 1.0, (0.46, -0.80, 0.02), (1, 0, -0.25))
    k = span(t, 7.7, 10.8)
    flex = sum(curve(t, [(at - 0.25, 0), (at, 1), (at + 0.35, 1), (at + 0.6, 0)], IDLE) for at in (8.5, 9.6))
    arms(p, k, (0.88 - 0.24 * flex, 0.02 + 0.34 * flex, 0.26), (0.6, -1, -0.2), palm=20.0)
    nudge(p, "chest", (-6 * flex, 0, 0))
    nudge(p, "move", (0, -0.05 * flex, 0))
    turn_to = curve(t, [(8.0, 0), (8.4, 18), (9.0, 18), (9.5, -18), (10.1, -18), (10.6, 0)], IDLE)
    nudge(p, "head", (-3 * flex, turn_to, 0))


# ------------------------------------------------------- pip: a penguin

walks("pip", roll=13, yaw=10, counter=4, bounce=0.03, sway=0.13, steady=-0.3, lift=0.16, bend=2, hunch=0, head=-6, nod=1, width=0.04, toe=10, front=(0.70, -0.68, 0.02), back=(0.74, -0.60, -0.18), elbow=(0, 0, -1), palm=0.0)


@idles("pip", loose=0.3)
def pip(p, t):
    """Flippers out, a fast flap and two hops."""
    for side, _ in SIDES:
        p[f"toe.{side}"] = 6.0
    arms(p, 1.0, (0.58, -0.80, 0.02), (0, 0, -1))
    k = span(t, 7.7, 10.0, 0.3)
    flap = wave(t, 0.2) * span(t, 7.9, 9.8, 0.2)
    arms(p, k, (0.92, -0.22 + 0.22 * flap, 0.06), (0, -0.5, -1))
    for start in (8.3, 9.0):
        jump(p, t, start, start + 0.28, 0.20)
    nudge(p, "head", (-7 * k, 0, 0))
    shake = wave(t, 0.25) * span(t, 10.0, 11.0, 0.25)
    nudge(p, "hips", (0, 9 * shake, 0))
    nudge(p, "head", (0, -11 * shake, 0))


# ------------------------------------------------------------- celebrations


@for_both_designs
def cheers(character, seconds=2.8, **notes):
    """Register a success that starts and ends in the character's own idle: change(pose, t)."""

    def register(change):
        rest = CLIPS[f"idle_{character}"]["at"]

        def pose_at(t):
            pose = rest(0.0)
            change(pose, t)
            home = curve(t, [(seconds - 0.65, 0), (seconds, 1)])
            return {key: blend(value, rest(0.0)[key], home) for key, value in pose.items()}

        clip(f"success_{character}", seconds, loop=False, **notes)(pose_at)
        return change

    return register


def leap(p, t, start, end, height, tuck=0.12):
    """A jump on the spot: a deep dip, the feet tucked in the air, a soft landing."""
    jump(p, t, start, end, height)
    air = hop(t, start, end, 1.0) ** 2  # the legs stay long at take-off and landing
    for side, s in SIDES:
        nudge(p, f"foot.{side}", (0.04 * air, (tuck + 0.05 * s) * air, -0.12 * air))


def spin(p, t, start, end):
    """One full turn to the left. Hips, knees and feet turn together."""
    yaw = curve(t, [(start, 0), (end, 360)])
    if not 0 < yaw < 360:
        return
    stance = 0.327  # half the distance between the ankles, in leg lengths
    nudge(p, "hips", (0, yaw, 0))
    for side, s in SIDES:
        back = turn((0, 1, 0), s * yaw)
        x, y, z = p[f"foot.{side}"]
        x, _, z = rotate(back, (stance + x, 0, z))
        p[f"foot.{side}"] = (x - stance, y, z)
        p[f"knee.{side}"] = rotate(back, p[f"knee.{side}"])
        p[f"toe.{side}"] += s * yaw


def pulse(t, *beats, rise=0.14, fall=0.16):
    """0 to 1 to 0 at each beat."""
    return sum(curve(t, [(at - rise, 0), (at, 1), (at + fall, 0)]) for at in beats)


def raised(p, side, hand, amount, palm=-60.0, elbow=(1, -0.6, -0.3), lift=0.25):
    """Bring one hand to a pose on an arc, elbow out."""
    p[f"hand.{side}"] = gesture(p[f"hand.{side}"], hand, amount, lift)
    p[f"elbow.{side}"] = blend(p[f"elbow.{side}"], elbow, amount)
    p[f"palm.{side}"] = blend(p[f"palm.{side}"], palm, amount)


def held(t, start, end, ease=0.24):
    return curve(t, [(start, 0), (start + ease, 1), (end, 1), (end + 0.35, 0)])


UP = (0.92, 0.62, 0.42)
BESIDE = (0.96, 0.28, 0.50)  # clear of the widest heads


def tada(p, t, start, end):
    """One open hand held out, chin up: how the original art shows a success."""
    k = held(t, start, end)
    raised(p, "right", (0.98, -0.12, 0.34), k, **OPEN)
    nudge(p, "chest", (-5 * k, 8 * k, 0))
    nudge(p, "head", (-7 * k, -5 * k, 7 * k))


def hooray(p, t, start, end, wave_by=0.0, hand=UP):
    """Both arms thrown up and wide: the moment of a celebration that reads on a phone."""
    k = curve(t, [(start - 0.03, 0), (start + 0.21, 1.05), (start + 0.33, 1), (end, 1), (end + 0.35, 0)])
    for side, _ in SIDES:
        raised(p, side, hand, k)
        nudge(p, f"hand.{side}", (0, wave_by * wave(t, 0.3) * min(k, 1.0), 0))
        nudge(p, f"shoulder.{side}", (0, 0, -12 * k))
    nudge(p, "chest", (-7 * k, 0, 0))
    nudge(p, "head", (-8 * k, 0, 0))


@cheers("sora")
def sora_cheer(p, t):
    """A victory pose: one fist to the sky, the other hand on the hip."""
    k = held(t, 0.34, 2.15)
    raised(p, "left", (0.78, 0.60, 0.36), k)
    leap(p, t, 0.36, 0.86, 0.62)
    pump = pulse(t, 1.30, 1.66)
    nudge(p, "hand.left", (0.06 * pump, -0.40 * pump, 0.10 * pump))
    nudge(p, "hips", (0, 0, 6 * k))
    nudge(p, "chest", (-6 * k, 8 * k, -9 * k))
    nudge(p, "head", (-9 * k + 4 * pump, -8 * k, 9 * k))


@cheers("ari", 3.2)
def ari_cheer(p, t):
    """A leap that gets out by itself, then a cool little fist pump and a look away."""
    leap(p, t, 0.30, 0.82, 0.66)
    hooray(p, t, 0.32, 1.05)
    k = held(t, 1.42, 1.98)
    raised(p, "right", (0.62, 0.16, 0.70), k, palm=-20.0, elbow=(1, -0.8, -0.4))
    pump = curve(t, [(1.66, 0), (1.82, 1), (2.06, 0.9), (2.30, 0)])
    nudge(p, "hand.right", (-0.10 * pump, -0.52 * pump, -0.06 * pump))
    nudge(p, "move", (0, -0.13 * pump, 0))
    look = held(t, 1.90, 2.55)
    nudge(p, "chest", (8 * pump, -8 * pump, 0))
    nudge(p, "head", (4 * pump - 6 * look, 26 * look, -7 * look))


@cheers("ari-px", 3.2)
def ari_px_cheer(p, t):
    """A leap that gets out by itself, then an open paw: there you go."""
    leap(p, t, 0.30, 0.82, 0.66)
    hooray(p, t, 0.32, 1.15)
    tada(p, t, 1.60, 2.50)


@cheers("noah", 3.2)
def noah_cheer(p, t):
    """One brave jump, then quick little claps, bouncing on the toes."""
    leap(p, t, 0.32, 0.80, 0.58)
    hooray(p, t, 0.30, 1.12, wave_by=0.12)
    k = held(t, 1.45, 2.40, 0.3)
    clap = max(0.0, wave(t, 0.30)) * k
    for side, _ in SIDES:
        raised(p, side, (-0.26, -0.06, 0.86), k, palm=-10.0, elbow=(1, -0.5, -0.2), lift=0.1)
        nudge(p, f"hand.{side}", (0.50 * clap, 0, -0.08 * clap))
    for start in (1.66, 1.96, 2.26):
        jump(p, t, start, start + 0.20, 0.17)
    nudge(p, "head", (-7 * k, 0, 7 * k * wave(t, 0.6) - 8 * held(t, 0.4, 1.1)))


@cheers("rin")
def rin_cheer(p, t):
    """A jump with a full turn, landing with both arms open to the crowd."""
    leap(p, t, 0.36, 0.94, 0.78)
    wide = held(t, 0.26, 2.1)
    for side, _ in SIDES:
        raised(p, side, (0.98, 0.18, 0.22), wide, palm=-70.0)
        nudge(p, f"wrist.{side}", (0, 0, 16 * wave(t, 0.4) * held(t, 1.1, 1.9)))
    pose = held(t, 0.95, 2.1)
    nudge(p, "chest", (-8 * pose, 0, 6 * pose))
    nudge(p, "head", (-10 * pose, 0, -9 * pose))
    spin(p, t, 0.36, 0.98)


@cheers("yuna", 3.4)
def yuna_cheer(p, t):
    """Turns once on the toes, opens the arms to the room and closes with a curtsy."""
    turning = held(t, 0.10, 1.05, 0.32)
    for side, _ in SIDES:
        raised(p, side, (0.72, -0.42, 0.30), turning, palm=0.0, elbow=(0.5, 0, -1), lift=0.1)
    leap(p, t, 0.40, 1.02, 0.34, tuck=0.04)
    hooray(p, t, 1.12, 1.90, wave_by=0.06, hand=BESIDE)
    curtsy = curve(t, [(1.95, 0), (2.25, 1), (2.50, 1), (2.80, 0)])
    for side, _ in SIDES:
        raised(p, side, (0.86, -0.40, 0.34), curtsy, palm=0.0, lift=0.0)
    nudge(p, "move", (0, -0.17 * curtsy, 0))
    nudge(p, "foot.right", (-0.10 * curtsy, 0, -0.34 * curtsy))
    p["pitch.right"] += 20 * curtsy
    nudge(p, "chest", (10 * curtsy, 0, 0))
    nudge(p, "head", (4 * curtsy, 0, 9 * curtsy))
    spin(p, t, 0.40, 1.08)


@cheers("kai", 3.2)
def kai_cheer(p, t):
    """Punches the air in a leap, pumps both fists, then presents it with an open hand."""
    leap(p, t, 0.32, 0.86, 0.72)
    hooray(p, t, 0.32, 1.50)
    pump = pulse(t, 1.14, 1.46)
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (-0.06 * pump, -0.36 * pump, 0.08 * pump))
    nudge(p, "move", (0, -0.08 * pump, 0))
    tada(p, t, 1.76, 2.55)


@cheers("echo", 3.6, loose=0.0)
def echo_cheer(p, t):
    """The robot: arms swap up and down on the beat, then an open hand."""
    k = held(t, 0.10, 2.05, 0.2)
    swap = curve(t, [(0.45, -1), (0.62, 1), (0.85, 1), (1.02, -1), (1.25, -1), (1.42, 1), (1.65, 1), (1.82, -1)])
    for side, s in SIDES:
        raised(p, side, (0.94, -0.10, 0.50), k, palm=-20.0, elbow=(1, 0, -0.2), lift=0.0)
        nudge(p, f"hand.{side}", (0, 0.50 * s * swap * k, 0))
    beat = pulse(t, 0.53, 0.93, 1.33, 1.73, rise=0.16)
    nudge(p, "move", (0, -0.11 * beat, 0))
    jump(p, t, 0.98, 1.24, 0.24)  # the confetti waits for the highest point
    nudge(p, "head", (-5 * k, 0, 13 * swap * k))
    nudge(p, "chest", (0, 0, -9 * swap * k))
    tada(p, t, 2.25, 2.95)


@cheers("index")
def index_cheer(p, t):
    """Three hops, each higher than the last."""
    k = held(t, 0.10, 2.1)
    top = curve(t, [(1.20, 0), (1.50, 1), (1.95, 1), (2.25, 0)])
    for side, _ in SIDES:
        raised(p, side, (0.02, -0.26, 0.78), k, palm=20.0, elbow=(0.8, -0.8, -0.4))
        raised(p, side, BESIDE, top)
    for start, end, height in ((0.30, 0.54, 0.22), (0.76, 1.06, 0.38)):
        jump(p, t, start, end, height)
    leap(p, t, 1.30, 1.78, 0.75)
    nudge(p, "head", (-8 * k, 0, 0))


@cheers("min", 3.2)
def min_cheer(p, t):
    """Both arms up in a jump, then yes! yes! two fist pumps from the knees."""
    leap(p, t, 0.32, 0.76, 0.46)
    hooray(p, t, 0.30, 0.98, wave_by=0.10)
    k = held(t, 1.10, 2.36)
    pump = pulse(t, 1.62, 2.14, rise=0.16, fall=0.32)
    raised(p, "right", (0.62, 0.22, 0.60), k)
    raised(p, "left", (0.10, -0.30, 0.66), k, palm=-10.0)
    nudge(p, "hand.right", (-0.16 * pump, -0.66 * pump, 0.06 * pump))
    nudge(p, "move", (0, -0.17 * pump, 0))
    nudge(p, "hips", (8 * pump, 0, 0))
    nudge(p, "chest", (9 * pump - 6 * k, 10 * pump, 0))
    nudge(p, "head", (-6 * k + 4 * pump, 0, 5 * k))


@cheers("orbit", 3.2)
def orbit_cheer(p, t):
    """A moon jump: slow, high, and once around."""
    leap(p, t, 0.42, 1.72, 0.95, tuck=0.06)
    air = held(t, 0.30, 1.75, 0.4)
    for side, _ in SIDES:
        raised(p, side, (0.98, 0.04, 0.24), air, palm=-40.0, elbow=(0.2, -1, -0.5))
    nudge(p, "head", (-10 * air, 0, 6 * air))
    spin(p, t, 0.50, 1.70)


@cheers("jin", 3.4)
def jin_cheer(p, t):
    """Applauds with wide hands, then opens both arms to the whole team."""
    k = held(t, 0.10, 1.40, 0.35)
    clap = max(0.0, wave(t, 0.36)) * k
    for side, s in SIDES:
        raised(p, side, (-0.24, -0.12 - 0.05 * s, 0.84), k, palm=0.0, elbow=(1, -0.4, -0.2), lift=0.05)
        nudge(p, f"hand.{side}", (0.55 * clap, 0, -0.10 * clap))
    welcome = curve(t, [(1.70, 0), (2.05, 1), (2.60, 1), (3.05, 0)])
    jump(p, t, 1.82, 2.10, 0.27)  # the confetti waits for the highest point
    for side, _ in SIDES:
        raised(p, side, (0.98, -0.02, 0.52), welcome, palm=70.0, elbow=(1, -0.8, -0.3), lift=0.0)
    nod = pulse(t, 0.75, 1.30, 2.35, rise=0.24, fall=0.26)
    nudge(p, "head", (-7 * k - 9 * welcome + 9 * nod, 6 * k, 4 * k + 5 * welcome))
    nudge(p, "chest", (-5 * k - 7 * welcome + 3 * nod, 0, 0))


@cheers("muse", loose=0.4)
def muse_cheer(p, t):
    """Crouches, checks left and right, then bursts into a leap."""
    sneak = curve(t, [(0, 0), (0.25, 1), (0.90, 1), (1.05, 0)])
    nudge(p, "move", (0, -0.24 * sneak, 0))
    nudge(p, "hips", (12 * sneak, 0, 0))
    nudge(p, "chest", (12 * sneak, 0, 0))
    glance = curve(t, [(0.20, 0), (0.36, 30), (0.52, 30), (0.70, -30), (0.86, -30), (1.02, 0)])
    nudge(p, "head", (-12 * sneak, glance, 0))
    for side, _ in SIDES:
        raised(p, side, (-0.20, -0.30, 0.80), sneak, palm=0.0, elbow=(0.9, -0.5, -0.4), lift=0.0)
        raised(p, side, BESIDE, held(t, 1.00, 2.1))
    leap(p, t, 1.10, 1.62, 0.80)
    nudge(p, "head", (-10 * held(t, 1.1, 2.0), 0, 0))


@cheers("bolt")
def bolt_cheer(p, t):
    """Stomps left and right, then a double flex."""
    for side, at in (("left", 0.42), ("right", 0.86)):
        nudge(p, f"foot.{side}", (0.04 * pulse(t, at), 0.34 * hop(t, at - 0.22, at + 0.08, 1.0), 0))
    thud = pulse(t, 0.54, 0.98, rise=0.05, fall=0.22)
    lean = curve(t, [(0.10, 0), (0.36, -1), (0.62, 0), (0.80, 1), (1.06, 0)])
    nudge(p, "move", (0.10 * lean, -0.09 * thud, 0))
    nudge(p, "chest", (5 * thud, 0, 8 * lean))
    flex = curve(t, [(1.02, 0), (1.28, 1.05), (1.40, 1), (2.05, 1), (2.4, 0)])
    squeeze = pulse(t, 1.50, 1.86)
    jump(p, t, 1.16, 1.42, 0.24)  # the confetti waits for the highest point
    for side, _ in SIDES:
        raised(p, side, (0.84, 0.10, 0.34), flex, palm=-20.0, elbow=(1, -0.2, -0.3))
        nudge(p, f"hand.{side}", (-0.12 * squeeze, 0.08 * squeeze, 0))
    nudge(p, "chest", (-9 * flex + 5 * squeeze, 0, 0))
    nudge(p, "head", (-4 * flex, 14 * flex * wave(t, 1.6, 0.8), 0))


@cheers("patch", 3.2)
def patch_cheer(p, t):
    """A crouch with a wiggle, then a pounce straight up."""
    crouch = curve(t, [(0, 0), (0.24, 1), (0.72, 1), (0.88, 0)])
    wiggle = wave(t, 0.24) * crouch
    nudge(p, "move", (0, -0.26 * crouch, 0))
    nudge(p, "hips", (18 * crouch, 0, 5 * wiggle))
    nudge(p, "head", (-20 * crouch, 0, -5 * wiggle))
    for side, _ in SIDES:
        raised(p, side, (0.06, -0.46, 0.72), crouch, palm=10.0, lift=0.0)
        raised(p, side, BESIDE, held(t, 0.82, 1.55))
    leap(p, t, 0.94, 1.46, 0.85)
    tada(p, t, 1.80, 2.55)


@cheers("pip", loose=0.3)
def pip_cheer(p, t):
    """Flaps as hard as possible and nearly takes off."""
    k = held(t, 0.10, 2.05, 0.2)
    flap = wave(t, 0.24)
    for side, _ in SIDES:
        raised(p, side, (0.94, -0.20, 0.10), k, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"hand.{side}", (-0.04 * abs(flap) * k, 0.30 * flap * k, 0))
    for start, end, height in ((0.36, 0.60, 0.16), (0.84, 1.10, 0.26)):
        jump(p, t, start, end, height)
    leap(p, t, 1.32, 1.90, 0.50, tuck=0.02)
    nudge(p, "head", (-10 * k, 0, 0))


# ------------------------------------------------------------- at the desk


@for_both_designs
def desks(character, lift=0.0, swing=0.25, back=1.0):
    """Register work at a desk and on the floor: change(pose, t) fills the free time between 4.7 and 9.3 s.

    lift raises the face, for heads that a hat or hair hides from the camera above.
    back is how far the body leaves the desk in the free time.
    """

    def register(change):
        def pose_at(t):
            pose = at_desk(t, swing)
            away = span(t, 4.5, 9.4, 0.7) * back
            nudge(pose, "spine", (-12 * away, 0, 0))
            nudge(pose, "head", (-2 + 7 * away, 0, 0))
            nudge(pose, "move", (0, 0, -0.16 * away))
            nudge(pose, "head", (-5 - lift, 0, 0))
            calm = dict(pose)
            change(pose, t)
            for part in ("spine", "chest", "head"):  # the room is seen from far away
                pose[part] = blend(calm[part], pose[part], 1.45)
            return pose

        def on_floor(t):
            """The same free time with the laptop on the knees."""
            pose = work(t, own=True)
            legs = {key: value for key, value in pose.items() if key.startswith(("foot", "toe", "pitch", "knee"))}
            away = span(t, 4.5, 9.4, 0.7)
            nudge(pose, "spine", (-6 * away, 0, 0))
            nudge(pose, "head", (-15 - lift - 3 * away, 0, 0))
            place = pose["move"]
            change(pose, t)
            pose["move"] = blend(place, pose["move"], 0.4)
            return pose | legs

        clip(f"desk_{character}", IDLE, loose=0.0, enter="desk_in", exit="desk_out")(pose_at)
        ways_in_and_out(f"desk_{{}}_{character}", pose_at)
        clip(f"work_{character}", IDLE, loose=0.0, props=["laptop"], enter="work_in", exit="work_out")(on_floor)
        clip(f"work_in_{character}", 1.0, loop=False, loose=0.0)(lambda t: sit_down(t, laptop_in_hand(), on_floor(0.0)))
        clip(f"work_out_{character}", 0.9, loop=False, loose=0.0)(lambda t: get_up(t, on_floor(0.0), laptop_in_hand()))
        return change

    return register


def beats(t, *at, rise=0.12, fall=0.16):
    """pulse() for loops of 12 s."""
    return sum(curve(t, [(a - rise, 0), (a, 1), (a + fall, 0)], IDLE) for a in at)


ELBOW_IN = (0.6, -1, -0.1)


def wide(p, t, start, end, hand=UP, ease=0.35, palm=-60.0):
    """Both arms thrown open in the seat: the part of the free time that reads from across the room."""
    k = curve(t, [(start, 0), (start + ease, 1.06), (start + ease + 0.15, 1), (end - ease, 1), (end, 0)], IDLE)
    for side, _ in SIDES:
        raised(p, side, hand, k, palm=palm)
        nudge(p, f"shoulder.{side}", (0, 0, -9 * min(k, 1.0)))
    nudge(p, "move", (0, 0.12 * k, 0))
    nudge(p, "chest", (-8 * k, 0, 6 * k * wave(t, 1.1)))
    nudge(p, "head", (-5 * k, 0, 0))
    return k


@desks("sora", lift=5)
def sora_desk(p, t):
    """Folds the arms, looks over the work and approves: that one!"""
    k = span(t, 4.7, 7.3, 0.45)
    raised(p, "left", (-0.62, -0.06, 0.62), k, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.1)
    raised(p, "right", (-0.58, -0.20, 0.74), k, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.1)
    nudge(p, "chest", (-9 * k, 0, 0))
    nudge(p, "head", (-3 * k + 9 * beats(t, 6.1, 6.6), 0, 9 * k))
    shot = curve(t, [(7.2, 0), (7.55, 1.08), (7.7, 1), (8.8, 1), (9.3, 0)], IDLE)
    raised(p, "right", (0.92, 0.36, 0.56), shot, palm=-30.0)
    nudge(p, "chest", (-5 * shot, 0, 6 * shot))
    nudge(p, "head", (0, 0, 8 * shot))
    nudge(p, "move", (0, 0.12 * shot, 0))


@desks("ari", lift=2, swing=0.0, back=0.0)
def ari_desk(p, t):
    """Sinks onto one fist, bored; one finger drums on the desk. Then a long stretch."""
    k = span(t, 4.7, 7.2, 0.5)
    raised(p, "right", (-0.10, 0.18, 0.72), k, palm=-40.0, elbow=(0.9, -1, 0.1), lift=0.05)
    drum = beats(t, 5.4, 5.6, 5.8, 6.3, 6.5, 6.7, rise=0.08, fall=0.09)
    nudge(p, "wrist.left", (0, 0, 26 * drum))
    nudge(p, "chest", (4 * k, -4 * k, 7 * k))
    nudge(p, "head", (2 * k, -13 * k, -15 * k))
    out = wide(p, t, 7.0, 9.3, hand=(0.98, 0.40, 0.48), ease=0.6)
    nudge(p, "chest", (0, 0, 9 * out * wave(t, 1.8)))
    nudge(p, "head", (0, 0, -6 * out * wave(t, 1.8)))


@desks("noah", lift=4, swing=0.0, back=0.0)
def noah_desk(p, t):
    """Ducks behind the desk, peeks over the edge, and pops up: nobody there!"""
    k = span(t, 4.6, 7.3, 0.4)
    peek = curve(t, [(5.5, 0), (5.8, 1), (6.6, 1), (6.9, 0)], IDLE)
    for side, _ in SIDES:
        raised(p, side, (-0.20, 0.16, 0.90), k * (1 - 0.35 * peek), palm=50.0, elbow=ELBOW_IN, lift=0.05)
        p[f"toe.{side}"] = -10.0
        nudge(p, f"shoulder.{side}", (0, 0, -9 * k))
    nudge(p, "chest", (15 * k - 11 * peek, 0, 0))
    nudge(p, "head", (9 * k - 13 * peek, 18 * peek, 8 * peek))
    pop = wide(p, t, 7.2, 9.3, hand=(0.94, 0.44, 0.48), ease=0.3)
    for side, s in SIDES:
        nudge(p, f"hand.{side}", (0, 0.12 * s * wave(t, 0.45) * min(pop, 1.0), 0))


@desks("rin", lift=9, swing=0.9)
def rin_desk(p, t):
    """Sings along: sways in the seat and drums a solo on the desk."""
    k = span(t, 4.6, 9.2, 0.4)
    sway = wave(t, 1.0)
    nudge(p, "chest", (-5 * k, 0, 6 * sway * (0.3 + 0.7 * k)))
    nudge(p, "head", (-3 * k, 0, -9 * sway * (0.3 + 0.7 * k)))
    for side, phase in (("left", 0.0), ("right", 0.5)):
        hit = max(0.0, wave(t, 0.5, phase)) * k
        raised(p, side, (0.24, -0.16, 0.86), k, palm=0.0, elbow=(1, -0.4, -0.3), lift=0.0)
        nudge(p, f"hand.{side}", (0.05 * hit, 0.34 * hit, 0))


@desks("yuna", lift=4, back=0.0)
def yuna_desk(p, t):
    """Tucks the hair back and rests the chin on both hands, until an idea sparkles."""
    k = span(t, 4.7, 7.3, 0.45)
    for side, _ in SIDES:
        raised(p, side, (-0.34, 0.20, 0.72), k, palm=-50.0, elbow=(0.8, -1, 0), lift=0.12)
    tilt = curve(t, [(5.0, 0), (5.5, 1), (6.0, 1), (6.5, -0.8), (6.9, -0.8), (7.3, 0)], IDLE)
    nudge(p, "chest", (2 * k, 0, 3 * tilt))
    nudge(p, "head", (-3 * k, -5 * tilt, 10 * tilt))
    joy = wide(p, t, 7.2, 9.3)
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (0.07 * wave(t, 0.35) * min(joy, 1.0), 0, 0))
    nudge(p, "head", (0, 0, 9 * joy * wave(t, 1.4)))


@desks("kai", lift=2)
def kai_desk(p, t):
    """Tips back in the chair and lets the arms hang."""
    k = curve(t, [(4.6, 0), (5.4, 1.06), (5.8, 1), (8.4, 1), (9.1, 0)], IDLE)
    rock = wave(t, 1.6) * k
    for side, _ in SIDES:
        raised(p, side, (0.46, -0.84, -0.12), k, palm=0.0, elbow=(0.6, 0, -1), lift=0.0)
        nudge(p, f"foot.{side}", (0.03 * k, 0.12 * k, 0.12 * k))
        p[f"pitch.{side}"] -= 26 * k + 4 * rock
    nudge(p, "hips", (-9 * k - 2 * rock, 0, 0))
    nudge(p, "spine", (-7 * k, 0, 0))
    nudge(p, "chest", (-7 * k, 0, 0))
    look = curve(t, [(5.6, 0), (6.1, 20), (7.2, 20), (7.9, 0)], IDLE)
    nudge(p, "head", (9 * k, look, 0))


@desks("echo", lift=2, swing=0.0, back=0.0)
def echo_desk(p, t):
    """Overclocks: types in fast strict steps while the head tracks the lines. Done: both arms signal it."""
    k = span(t, 4.5, 7.2, 0.15)
    for side, phase in (("left", 0.0), ("right", 0.5)):
        nudge(p, f"hand.{side}", (0, 0.16 * max(0.0, wave(t, 0.2, phase)) * k, 0))
    steps = [(4.7, 0)] + [(5.0 + 0.6 * n + d, a) for n in range(4) for d, a in ((0.0, -14), (0.42, 14))] + [(7.4, 0)]
    nudge(p, "head", (0, curve(t, steps, IDLE), 0))
    nudge(p, "head", (9 * beats(t, 9.55), 0, 0))
    signal = curve(t, [(7.15, 0), (7.6, 1), (8.85, 1), (9.4, 0)], IDLE)
    flip = curve(t, [(7.7, 1), (7.85, -1), (8.2, -1), (8.35, 1), (8.7, 1), (8.85, 0)], IDLE)
    for side, s in SIDES:
        raised(p, side, (0.94, 0.28 + 0.30 * s * flip, 0.48), signal, elbow=(1, 0, -0.2), lift=0.0)
    nudge(p, "chest", (-6 * signal, 0, 0))
    nudge(p, "head", (0, 0, -9 * flip * signal))


@desks("index", lift=3, swing=0.8)
def index_desk(p, t):
    """Found something: paws up, bouncing in the seat."""
    k = span(t, 5.0, 8.7, 0.3)
    for side, _ in SIDES:
        raised(p, side, (0.06, -0.02, 0.78), k, palm=20.0, elbow=(0.8, -0.8, -0.4), lift=0.05)
    bounce = sum(hop(t, a, a + 0.28, 1.0) for a in (5.5, 5.9, 6.3, 7.4, 7.8))
    nudge(p, "move", (0, 0.13 * bounce, 0))
    nudge(p, "chest", (-7 * k, 0, 0))
    nudge(p, "head", (-4 * k + 3 * bounce, 0, 9 * k * wave(t, 2.4)))


@desks("min", lift=10)
def min_desk(p, t):
    """Pushes the glasses up, leans in, and there it is: a finger in the air."""
    k = span(t, 4.7, 6.4, 0.4)
    push = beats(t, 5.5, rise=0.25, fall=0.3)
    raised(p, "right", (-0.34, 0.24 + 0.08 * push, 0.94), k, palm=20.0, elbow=(0.8, -1, -0.1), lift=0.1)
    nudge(p, "head", (6 * k - 7 * push, 0, -3 * k))
    idea = span(t, 6.7, 8.9, 0.3)
    raised(p, "right", (0.50, 0.40, 0.62), idea, palm=-70.0, elbow=(1, -0.8, -0.2), lift=0.1)
    nudge(p, "chest", (4 * k - 7 * idea, 0, 0))
    nudge(p, "head", (-6 * idea, -8 * idea, -7 * idea))


@desks("orbit", lift=9, swing=0.5)
def orbit_desk(p, t):
    """Loses gravity for a moment and floats over the seat with the arms out."""
    up = curve(t, [(4.7, 0), (6.3, 1), (7.6, 1), (8.4, 0)], IDLE)
    land = beats(t, 8.5, rise=0.1, fall=0.3)
    nudge(p, "move", (0, 0.34 * up + 0.03 * wave(t, 1.5) * up - 0.03 * land, 0))
    nudge(p, "hips", (10 * up, 0, 0))
    for side, s in SIDES:
        raised(p, side, (0.96, 0.16 + 0.16 * s * wave(t, 1.6), 0.42), up, palm=-20.0, elbow=(1, -0.4, -0.3), lift=0.05)
        nudge(p, f"foot.{side}", (0, 0.36 * up, -0.55 * up))
        p[f"pitch.{side}"] += 24 * up
        nudge(p, f"shoulder.{side}", (0, 0, -8 * up))
    nudge(p, "head", (-10 * up + 9 * land, 0, 7 * up * wave(t, 3.0)))


@desks("jin", lift=5, swing=0.0)
def jin_desk(p, t):
    """Strokes the chin for a while and comes to a verdict: a finger in the air."""
    k = span(t, 4.7, 7.4, 0.5)
    stroke = wave(t, 0.8) * span(t, 5.2, 6.8)
    raised(p, "right", (-0.42, 0.22 - 0.06 * stroke, 0.74), k, palm=0.0, elbow=ELBOW_IN, lift=0.1)
    layer(p, k, wrist_right=(0, 0, -20))
    nudge(p, "chest", (-4 * k, 0, 0))
    nudge(p, "head", (-3 * k + 9 * beats(t, 8.1, 8.6, rise=0.22, fall=0.26), 9 * k, 6 * k))
    verdict = curve(t, [(7.2, 0), (7.55, 1.1), (7.7, 1), (8.8, 1), (9.3, 0)], IDLE)
    raised(p, "right", (0.84, 0.50, 0.50), verdict, palm=-40.0)
    nudge(p, "chest", (-7 * verdict, 0, 0))
    nudge(p, "head", (-5 * verdict, 0, -7 * verdict))
    nudge(p, "move", (0, 0.12 * verdict, 0))


@desks("muse", lift=5, back=0.0)
def muse_desk(p, t):
    """Checks for witnesses, snickers into the paws, then laughs out loud."""
    glance = curve(t, [(4.5, 0), (4.75, 30), (5.2, 30), (5.5, -30), (5.95, -30), (6.2, 0)], IDLE)
    k = span(t, 6.1, 7.7, 0.3)
    shake = wave(t, 0.22) * span(t, 6.4, 8.9, 0.2)
    for side, _ in SIDES:
        raised(p, side, (-0.34, 0.0, 0.78), k, palm=0.0, elbow=(0.9, -0.5, -0.4), lift=0.0)
        nudge(p, f"shoulder.{side}", (0, 0, -9 * k - 4 * shake))
    nudge(p, "chest", (5 * k, 0.2 * glance, 0))
    nudge(p, "head", (-3 * k + 2 * shake, glance, 0.2 * glance + 8 * k))
    laugh = wide(p, t, 7.5, 9.3, hand=(0.94, 0.34, 0.52))
    nudge(p, "head", (3 * shake * laugh, 0, 0))


@desks("bolt", lift=2)
def bolt_desk(p, t):
    """Heavy hands: loosens the shoulders, then a double flex."""
    roll = span(t, 4.7, 6.4, 0.3)
    for side, phase in (("left", 0.0), ("right", 0.5)):
        nudge(p, f"shoulder.{side}", (0, 0, -15 * roll * (0.5 + 0.5 * wave(t, 0.8, phase))))
    flex = span(t, 6.5, 9.0, 0.35)
    squeeze = beats(t, 7.3, 8.0, rise=0.2, fall=0.25)
    for side, _ in SIDES:
        raised(p, side, (0.84, 0.10, 0.34), flex, palm=-20.0, elbow=(1, -0.2, -0.3))
        nudge(p, f"hand.{side}", (-0.12 * squeeze, 0.08 * squeeze, 0))
    nudge(p, "chest", (-8 * flex + 4 * squeeze, 0, 7 * roll * wave(t, 0.8)))


@desks("patch", lift=3, back=0.0)
def patch_desk(p, t):
    """Washes a cheek, then a long cat stretch, paws to the ceiling."""
    k = span(t, 4.6, 6.7, 0.35)
    rub = wave(t, 0.5) * span(t, 4.9, 6.4, 0.2)
    raised(p, "right", (0.02, 0.16 + 0.12 * rub, 0.94), k, palm=40.0, elbow=(1, -0.8, -0.1), lift=0.1)
    nudge(p, "head", (5 * k + 4 * rub, -11 * k, 11 * k))
    reach = curve(t, [(6.8, 0), (7.5, 1), (8.3, 1), (9.0, 0)], IDLE)
    for side, s in SIDES:
        raised(p, side, (0.96, 0.50 + 0.06 * s * wave(t, 0.8), 0.46), reach, elbow=(1, -0.4, -0.2))
        nudge(p, f"shoulder.{side}", (0, 0, -12 * reach))
    nudge(p, "spine", (-6 * reach, 0, 0))
    nudge(p, "chest", (-9 * reach, 0, 6 * reach * wave(t, 1.5)))
    nudge(p, "head", (-4 * reach, 0, -4 * reach * wave(t, 1.5)))
    nudge(p, "move", (0, 0.12 * reach, 0))


@desks("pip", lift=1, swing=0.9)
def pip_desk(p, t):
    """Pecks at the keys, is startled by the result, flaps."""
    peck = beats(t, 5.0, 5.4, 5.8, 6.2, rise=0.14, fall=0.12)
    nudge(p, "chest", (7 * peck, 0, 0))
    nudge(p, "head", (13 * peck, 0, 0))
    k = span(t, 6.6, 9.0, 0.3)
    flap = wave(t, 0.28) * k
    for side, _ in SIDES:
        raised(p, side, (0.92, -0.10, 0.16), k, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"hand.{side}", (0, 0.26 * flap, 0))
    nudge(p, "move", (0, 0.05 * k + 0.02 * flap, 0))
    nudge(p, "chest", (-9 * k, 0, 0))
    nudge(p, "head", (-5 * k, 0, 6 * k))


# ------------------------------------------------------------- in a meeting


@for_both_designs
def chats(character, lift=0.0, swing=0.4, chatter=1.0):
    """Register a way to talk, at the table, standing and on the sofa: change(pose, t), looping after 12 s."""

    def register(change):
        def pose_at(t):
            pose = seated(t, swing)
            breathe(pose, t, 2.0, 0.8)
            nudge(pose, "chest", (-7, 0, 0))
            syllables = wave(t, 0.4) * (0.55 + 0.45 * wave(t, 2.4)) * chatter
            turned = curve(t, [(0, 0), (0.8, 16), (3.4, 14), (4.4, -15), (7.2, -13), (8.2, 6), (11.2, 5)], IDLE)
            nudge(pose, "chest", (0, 0.5 * turned, 0))
            nudge(pose, "head", (-lift + 2.4 * syllables, turned, -0.3 * turned))
            change(pose, t)
            return pose

        def standing(t):
            """The same way of talking without a table: the weight shifts from leg to leg."""
            pose = stand()
            breathe(pose, t, 2.0, 0.8)
            drift(pose, t, IDLE)
            lean(pose, curve(t, [(0, 0), (0.8, 0.8), (4.4, 0.8), (5.4, -0.8), (9.6, -0.8), (10.8, 0)], IDLE))
            settled, feet = pose["move"], {side: pose[f"toe.{side}"] for side, _ in SIDES}
            turned = curve(t, [(0.2, 0), (1.0, 14), (4.0, 12), (5.0, -14), (8.8, -12), (10.0, 0)], IDLE)
            nudge(pose, "chest", (-3, 0.5 * turned, 0))
            nudge(pose, "head", (-0.5 * lift + 2.4 * wave(t, 0.4) * chatter, turned, -0.3 * turned))
            change(pose, t)
            pose["move"] = blend(settled, pose["move"], 0.25)  # there is no seat to bounce on
            for side, toe in feet.items():
                pose[f"toe.{side}"] = toe
            return pose

        def lounging(t):
            """And with a neighbour on the sofa. The gaze turns the head, so the clip only leans in."""
            pose = on_sofa(t)
            legs = {key: value for key, value in pose.items() if key.startswith(("foot", "toe", "pitch", "knee"))}
            settled = pose["move"]
            eager = curve(t, [(0.2, 0), (1.0, 1), (4.0, 0.8), (4.8, 0), (6.6, 0), (7.4, 1), (10.4, 0.8), (11.4, 0)], IDLE)
            nudge(pose, "spine", (4 * eager, 0, 0))
            nudge(pose, "chest", (5 * eager, 0, 0))
            nudge(pose, "head", (-3 - 0.6 * lift - 5 * eager + 2.4 * wave(t, 0.4) * chatter, 0, 0))
            change(pose, t)
            return pose | legs | {"move": blend(settled, pose["move"], 0.4)}

        clip(f"chat_{character}", IDLE, enter="chat_in", exit="chat_out")(pose_at)
        clip(f"talk_{character}", IDLE)(standing)
        clip(f"gossip_{character}", IDLE, loose=0.0, enter="rest_in", exit="rest_out")(lounging)
        ways_in_and_out(f"chat_{{}}_{character}", pose_at)
        return change

    return register


OPEN = {"palm": -100.0, "elbow": (0.5, -0.8, -0.6)}  # an open hand, palm up
WIDE = {"palm": -60.0, "elbow": (1, -0.5, -0.3)}


@chats("sora", lift=4)
def sora_chat(p, t):
    """Makes the point with a raised finger, then rests the case with folded arms."""
    k = span(t, 0.3, 6.8, 0.4)
    beat = beats(t, 1.3, 1.9, 2.5, 4.3, 4.9, 5.5)
    raised(p, "right", (0.86, 0.32 - 0.34 * beat, 0.58 + 0.10 * beat), k, **WIDE)
    raised(p, "left", (0.10, -0.62, 0.20), k, palm=30.0, elbow=(1, 0, -0.35), lift=0.0)
    nudge(p, "chest", (6 * beat * k, 0, 6 * k))
    nudge(p, "head", (7 * beat * k, 0, -5 * k))
    done = span(t, 7.4, 11.5, 0.45)
    raised(p, "left", (-0.62, -0.02, 0.62), done, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.1)
    raised(p, "right", (-0.58, -0.16, 0.74), done, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.1)
    nudge(p, "chest", (-10 * done, 0, 0))
    nudge(p, "head", (-5 * done + 9 * beats(t, 9.0, 9.5), 0, 8 * done))


@chats("sora-px", lift=4)
def sora_px_chat(p, t):
    """Makes the point with a raised finger, then rests the case with folded arms."""
    k = span(t, 0.3, 6.8, 0.4)
    beat = beats(t, 1.3, 1.9, 2.5, 4.3, 4.9, 5.5)
    raised(p, "right", (0.86, 0.32 - 0.34 * beat, 0.58 + 0.10 * beat), k, **WIDE)
    raised(p, "left", (0.56, -0.74, 0.06), k, elbow=(1, 0, -0.35), lift=0.0)
    nudge(p, "chest", (6 * beat * k, 0, 6 * k))
    nudge(p, "head", (7 * beat * k, 0, -5 * k))
    done = span(t, 7.4, 11.5, 0.45)
    raised(p, "left", (-0.62, -0.02, 0.62), done, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.1)
    raised(p, "right", (-0.58, -0.16, 0.74), done, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.1)
    nudge(p, "chest", (-10 * done, 0, 0))
    nudge(p, "head", (-5 * done + 9 * beats(t, 9.0, 9.5), 0, 8 * done))


@chats("ari", lift=1, swing=0.0, chatter=0.6)
def ari_chat(p, t):
    """Mutters into the hoodie; two big shrugs say the rest."""
    arms(p, 1.0, (-0.16, -0.40, 0.56), (1, -0.4, -0.4))
    nudge(p, "chest", (6, 0, 0))
    shrug = curve(t, [(1.6, 0), (2.0, 1), (3.1, 1), (3.6, 0), (7.4, 0), (7.8, 1), (8.9, 1), (9.4, 0)], IDLE)
    for side, _ in SIDES:
        raised(p, side, (0.72, -0.20, 0.46), shrug, lift=0.05, **OPEN)
        nudge(p, f"shoulder.{side}", (0, 0, -20 * shrug))
    away = span(t, 9.6, 11.6, 0.4)
    nudge(p, "head", (-4 * shrug + 4 * away, 22 * away, 13 * shrug - 5 * away))


@chats("ari-px", lift=1, swing=0.0, chatter=0.6)
def ari_px_chat(p, t):
    """Lays it out on one open hand; two big shrugs say the rest."""
    offer = span(t, 3.7, 7.2, 0.35)
    raised(p, "right", (0.94, -0.16 + 0.08 * wave(t, 0.9), 0.36), offer, **OPEN)
    nudge(p, "head", (-4 * offer, 0, 6 * offer))
    shrug = curve(t, [(1.6, 0), (2.0, 1), (3.1, 1), (3.6, 0), (7.4, 0), (7.8, 1), (8.9, 1), (9.4, 0)], IDLE)
    for side, _ in SIDES:
        raised(p, side, (0.72, -0.20, 0.46), shrug, lift=0.05, **OPEN)
        nudge(p, f"shoulder.{side}", (0, 0, -20 * shrug))
    away = span(t, 9.6, 11.6, 0.4)
    nudge(p, "head", (-4 * shrug + 4 * away, 22 * away, 13 * shrug - 5 * away))


@chats("noah", lift=5, swing=0.0, chatter=0.7)
def noah_chat(p, t):
    """Talks to the table with twisting hands, finds the courage for one big sentence, hides again."""
    fidget = wave(t, 0.75) * curve(t, [(0, 0), (0.1, 0), (0.6, 1), (11.4, 1), (11.9, 0)], IDLE)
    for side, s in SIDES:
        p[f"hand.{side}"] = (-0.30, -0.12 + 0.05 * s * fidget, 0.80)
        p[f"toe.{side}"] = -10.0
    brave = span(t, 3.4, 6.6, 0.4)
    raised(p, "right", (0.90, 0.26 + 0.14 * wave(t, 0.8), 0.52), brave, **WIDE)
    raised(p, "left", (0.90, 0.26 - 0.14 * wave(t, 0.8), 0.52), brave, **WIDE)
    hide = span(t, 7.4, 10.6, 0.4)
    for side, _ in SIDES:
        raised(p, side, (-0.20, 0.18, 0.90), hide, palm=50.0, elbow=ELBOW_IN, lift=0.05)
        nudge(p, f"shoulder.{side}", (0, 0, -9 * hide))
    nudge(p, "move", (0, 0.08 * brave, 0))
    nudge(p, "chest", (4 - 7 * brave + 9 * hide, 0, 0))
    nudge(p, "head", (5 - 9 * brave + 7 * hide, 12 * hide, 6 * brave))


@chats("noah-px", lift=5, swing=0.0, chatter=0.7)
def noah_px_chat(p, t):
    """Listens first, finds the courage for one big sentence, hides behind the paws."""
    brave = span(t, 3.4, 6.6, 0.4)
    raised(p, "right", (0.90, 0.26 + 0.14 * wave(t, 0.8), 0.52), brave, **WIDE)
    raised(p, "left", (0.90, 0.26 - 0.14 * wave(t, 0.8), 0.52), brave, **WIDE)
    hide = span(t, 7.4, 10.6, 0.4)
    for side, _ in SIDES:
        raised(p, side, (-0.20, 0.18, 0.90), hide, palm=50.0, elbow=ELBOW_IN, lift=0.05)
        nudge(p, f"shoulder.{side}", (0, 0, -9 * hide))
    nudge(p, "move", (0, 0.08 * brave, 0))
    nudge(p, "chest", (4 - 7 * brave + 9 * hide, 0, 0))
    nudge(p, "head", (5 - 9 * brave + 7 * hide, 12 * hide, 6 * brave))


@chats("rin", lift=9, swing=0.9, chatter=1.6)
def rin_chat(p, t):
    """Tells it like a show: sweeps, a drum roll and both arms in the air."""
    sway = wave(t, 1.2)
    nudge(p, "chest", (0, 0, 7 * sway))
    nudge(p, "head", (0, 0, -9 * sway))
    first, second = span(t, 0.3, 3.4, 0.4), span(t, 3.2, 6.2, 0.4)
    raised(p, "right", (0.95, 0.06 + 0.16 * wave(t, 0.8), 0.40), first, **WIDE)
    raised(p, "left", (0.95, 0.06 + 0.16 * wave(t, 0.8), 0.40), second, **WIDE)
    roll, tada = span(t, 6.6, 8.6, 0.3), span(t, 8.5, 11.4, 0.25)
    for side, phase in (("left", 0.0), ("right", 0.5)):
        raised(p, side, (0.16, -0.14 + 0.24 * max(0.0, wave(t, 0.24, phase)) * roll, 0.88), roll, palm=0.0, elbow=(1, -0.4, -0.3), lift=0.0)
        raised(p, side, (0.98, 0.46 + 0.08 * wave(t, 0.6), 0.30), tada, **WIDE)
    nudge(p, "chest", (9 * roll - 12 * tada, 0, 0))
    nudge(p, "head", (-7 * tada, 0, 0))


@chats("yuna", lift=4, swing=0.3, chatter=0.7)
def yuna_chat(p, t):
    """Soft and unhurried: an open palm, then a cheek in the hand while thinking."""
    offer = span(t, 0.4, 4.6, 0.8)
    raised(p, "right", (0.88 + 0.08 * wave(t, 1.6), 0.10 + 0.06 * wave(t, 1.6, 0.25), 0.66), offer, **OPEN)
    think = span(t, 5.0, 8.6, 0.7)
    raised(p, "left", (-0.10, 0.18, 0.72), think, palm=-40.0, elbow=(0.9, -1, 0.1), lift=0.1)
    both = span(t, 8.9, 11.6, 0.6)
    for side, _ in SIDES:
        raised(p, side, (0.88, 0.14 + 0.08 * wave(t, 0.9), 0.56), both, **OPEN)
    nudge(p, "chest", (0, 0, 4 * think - 3 * offer))
    nudge(p, "head", (0, 0, -13 * think + 8 * offer + 5 * both))


@chats("kai", lift=2, swing=0.8, chatter=1.2)
def kai_chat(p, t):
    """All in: lays out the plan on an open hand and punches the air."""
    chop = beats(t, 1.0, 1.6, 2.2, 2.8, rise=0.2, fall=0.14)
    k = span(t, 0.3, 3.5, 0.35)
    raised(p, "right", (0.94, 0.02 - 0.20 * chop, 0.52), k, **OPEN)
    wide = span(t, 3.9, 6.8, 0.35)
    for side, _ in SIDES:
        raised(p, side, (0.96, 0.12 + 0.14 * wave(t, 0.8), 0.46), wide, **WIDE)
    punch = beats(t, 8.2, 8.9, rise=0.22, fall=0.3)
    fist = span(t, 7.2, 10.2, 0.4)
    raised(p, "right", (0.84, 0.04 + 0.52 * punch, 0.58 - 0.14 * punch), fist, **WIDE)
    nudge(p, "chest", (7 * chop - 9 * wide - 5 * punch, 0, 5 * punch))
    nudge(p, "head", (5 * chop - 5 * punch, 0, 0))
    nudge(p, "move", (0, 0.14 * punch, 0))


@chats("echo", lift=2, swing=0.0, chatter=0.0)
def echo_chat(p, t):
    """Reports in steps: every sentence is one exact move."""
    step = lambda *keys: curve(t, [(at + d, v) for at, v in keys for d in (0.0, 0.75)], IDLE)
    left = step((0.2, 0), (1.2, 1), (2.2, 1), (3.2, 0), (6.2, 0), (7.2, 1), (9.2, 1), (10.4, 0))
    right = step((0.2, 0), (2.2, 0), (3.2, 1), (4.2, 1), (5.2, 0), (7.2, 1), (9.2, 1), (10.4, 0))
    high = step((0.2, 0), (2.2, 1), (3.2, 0), (4.2, 1), (5.2, 0), (7.2, 0), (8.2, 1), (9.2, 0), (10.4, 0))
    for side, k in (("left", left), ("right", right)):
        raised(p, side, (0.94, -0.16 + 0.42 * high, 0.48), k, palm=-100.0, elbow=(1, -0.6, -0.2), lift=0.0)
    nudge(p, "head", (0, step((0.2, 0), (1.2, 14), (3.2, -14), (5.2, 0), (7.2, 12), (8.2, -12), (9.2, 0), (10.4, 0)), 0))
    nudge(p, "head", (10 * beats(t, 5.8, 10.0, 10.5), 0, 0))


@chats("index", lift=3, swing=0.8, chatter=1.3)
def index_chat(p, t):
    """Cannot wait to tell: paws up, bouncing, then a whisper behind a paw."""
    k = span(t, 0.3, 6.2, 0.35)
    bounce = sum(hop(t, a, a + 0.3, 1.0) for a in (0.9, 1.3, 1.7, 3.6, 4.0, 4.4))
    for side, _ in SIDES:
        raised(p, side, (0.62 + 0.30 * bounce, 0.06 + 0.24 * bounce, 0.66 - 0.12 * bounce), k, palm=-40.0, elbow=(0.8, -0.8, -0.4), lift=0.05)
    nudge(p, "move", (0, 0.14 * bounce, 0))
    secret = span(t, 7.0, 10.8, 0.45)
    raised(p, "right", (-0.06, 0.22, 0.86), secret, palm=-90.0, elbow=(1, -0.8, 0), lift=0.1)
    nudge(p, "chest", (-5 * k + 11 * secret, 8 * secret, -7 * secret))
    nudge(p, "head", (-4 * secret, 12 * secret, 9 * wave(t, 2.4) * k - 9 * secret))


@chats("min", lift=3, swing=0.4)
def min_chat(p, t):
    """Lecture mode: glasses up, one, two, three points, and a proof with both hands."""
    push = span(t, 0.3, 1.9, 0.35)
    raised(p, "right", (-0.34, 0.26, 0.94), push, palm=20.0, elbow=(0.8, -1, -0.1), lift=0.1)
    count = beats(t, 2.9, 3.9, 4.9, rise=0.25, fall=0.4)
    k = span(t, 2.2, 6.0, 0.35)
    raised(p, "right", (0.80, 0.14 + 0.34 * count, 0.56), k, **WIDE)
    proof = span(t, 6.8, 11.2, 0.5)
    turn = wave(t, 1.4)
    raised(p, "left", (0.78, 0.06 + 0.20 * turn, 0.62), proof, palm=-90.0, elbow=(1, -0.6, -0.3))
    raised(p, "right", (0.78, 0.06 - 0.20 * turn, 0.62), proof, palm=-90.0, elbow=(1, -0.6, -0.3))
    nudge(p, "chest", (-5 * count, 0, 7 * turn * proof))
    nudge(p, "head", (-5 * push + 6 * count, 0, -5 * turn * proof))


@chats("orbit", lift=9, swing=0.6, chatter=0.6)
def orbit_chat(p, t):
    """Draws slow planets in the air and drifts along with them."""
    k = span(t, 0.3, 11.6, 0.8)
    for side, phase in (("left", 0.0), ("right", 0.5)):
        a, b = wave(t, 4.0, phase), wave(t, 4.0, phase + 0.25)
        raised(p, side, (0.62 + 0.26 * a, 0.10 + 0.32 * b, 0.62), k, palm=-50.0, elbow=(1, -0.5, -0.3), lift=0.0)
    nudge(p, "move", (0, 0.07 + 0.05 * wave(t, 3.0), 0))
    nudge(p, "chest", (-3, 0, 7 * wave(t, 4.0)))
    nudge(p, "head", (0, 0, -8 * wave(t, 4.0, 0.06)))


@chats("jin", lift=5, swing=0.0, chatter=0.5)
def jin_chat(p, t):
    """Weighs it at the chin, then spreads both hands: so it has always been."""
    k = span(t, 0.3, 4.8, 0.6)
    raised(p, "right", (-0.42, 0.22, 0.74), k, palm=0.0, elbow=ELBOW_IN, lift=0.1)
    layer(p, k, wrist_right=(0, 0, -20))
    calm = span(t, 5.2, 10.6, 0.8)
    for side, _ in SIDES:
        raised(p, side, (0.88 + 0.08 * wave(t, 2.4), 0.04 + 0.07 * wave(t, 1.2), 0.62), calm, **OPEN)
    nudge(p, "chest", (4 * k - 6 * calm, 0, 0))
    nudge(p, "head", (9 * beats(t, 3.2, 11.0, rise=0.25, fall=0.35), 0, 9 * k - 4 * calm))


@chats("muse", lift=5, swing=0.5)
def muse_chat(p, t):
    """Has a scheme: rubs the paws, leans in, throws the idea on the table."""
    k = span(t, 0.3, 5.4, 0.4)
    rub = wave(t, 0.4) * k
    for side, s in SIDES:
        raised(p, side, (-0.40, -0.02 + 0.10 * s * rub, 0.82 + 0.05 * s * rub), k, palm=-70.0, elbow=(0.9, -0.6, -0.3), lift=0.05)
    show = span(t, 6.0, 10.4, 0.3)
    flick = beats(t, 6.6, 7.6, 8.6, rise=0.25, fall=0.25)
    raised(p, "right", (0.90, 0.06 + 0.32 * flick, 0.54), show, **OPEN)
    raised(p, "left", (0.12, -0.60, 0.22), show, palm=30.0, elbow=(1, 0, -0.35), lift=0.0)
    nudge(p, "chest", (10 * k - 6 * show, 0, -5 * show))
    nudge(p, "head", (-5 * k, 10 * k * wave(t, 2.4), 9 * show))


@chats("bolt", lift=2, swing=0.0)
def bolt_chat(p, t):
    """Plain words: a fist on the table, twice, then arms as wide as the ship."""
    slam = beats(t, 1.3, 2.1, rise=0.24, fall=0.45)
    k = span(t, 0.4, 3.4, 0.35)
    raised(p, "right", (0.20, 0.50 - 0.66 * slam, 0.80), k, palm=-20.0, elbow=(1, -0.5, -0.2), lift=0.0)
    wide = span(t, 4.0, 7.6, 0.45)
    for side, _ in SIDES:
        raised(p, side, (1.0, 0.06 + 0.08 * wave(t, 1.0), 0.30), wide, **WIDE)
    thumb = span(t, 8.4, 11.0, 0.4)
    raised(p, "left", (0.50, 0.16 + 0.10 * beats(t, 9.4, 10.0), 0.74), thumb, **WIDE)
    nudge(p, "chest", (-7 * k + 13 * slam - 9 * wide, 0, 0))
    nudge(p, "head", (5 * slam, 0, 7 * thumb))


@chats("patch", lift=3, swing=0.6)
def patch_chat(p, t):
    """Bats at the words with one paw, then kneads the table contentedly."""
    k = span(t, 0.4, 5.2, 0.35)
    bat = beats(t, 1.2, 1.6, 2.0, 3.4, 3.8, 4.2, rise=0.14, fall=0.2)
    raised(p, "right", (0.74, 0.36 - 0.44 * bat, 0.58 + 0.16 * bat), k, palm=-20.0, elbow=(1, -0.7, -0.2))
    knead = span(t, 6.0, 11.4, 0.5)
    for side, phase in (("left", 0.0), ("right", 0.5)):
        press = 0.5 + 0.5 * wave(t, 0.9, phase)
        raised(p, side, (0.02, -0.12 + 0.16 * press, 0.88), knead, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.0)
    nudge(p, "chest", (4 * bat, 0, 5 * knead * wave(t, 0.9)))
    nudge(p, "head", (0, 0, 13 * k - 9 * knead))


@chats("pip", lift=1, swing=1.0, chatter=1.5)
def pip_chat(p, t):
    """Chirps with half-open wings; every important word needs a flap."""
    k = span(t, 0.3, 11.6, 0.4)
    burst = span(t, 1.4, 3.0, 0.2) + span(t, 5.0, 6.6, 0.2) + span(t, 9.0, 10.8, 0.2)
    flap = wave(t, 0.28) * burst
    for side, _ in SIDES:
        raised(p, side, (0.80 + 0.14 * burst, -0.34 + 0.30 * burst, 0.34 - 0.16 * burst), k, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"hand.{side}", (0, 0.26 * flap, 0))
    nudge(p, "move", (0, 0.05 * burst + 0.02 * flap, 0))
    nudge(p, "chest", (-7 * burst, 0, 0))
    nudge(p, "head", (-5 * burst, 0, 9 * (1 - burst) * wave(t, 3.0)))


# ------------------------------------------------------------- on the sofa


@for_both_designs
def rests(character, lift=0.0, **notes):
    """Register a way to sit on the sofa: change(pose, t), looping after 12 s."""

    def register(change):
        def pose_at(t):
            pose = on_sofa(t)
            nudge(pose, "head", (-lift, 0, 0))
            change(pose, t)
            return pose

        clip(f"rest_{character}", IDLE, loose=0.0, enter="rest_in", exit="rest_out", **notes)(pose_at)
        ways_in_and_out(f"rest_{{}}_{character}", pose_at)
        return change

    return register


def look_around(p, t, reach=20.0):
    """A slow look to one side, then to the other."""
    yaw = curve(t, [(0.8, 0), (1.4, 1), (2.8, 0.9), (3.4, -0.9), (5.0, -1), (5.7, 0)], IDLE)
    nudge(p, "head", (0, reach * yaw, 0.2 * reach * yaw))
    nudge(p, "chest", (0, 0.25 * reach * yaw, 0))


def kicks(p, t, amount, period=0.8):
    for side, phase in (("left", 0.0), ("right", 0.5)):
        swing = wave(t, period, phase) * amount
        nudge(p, f"foot.{side}", (0, 0.07 * swing, -0.02 * abs(swing)))
        p[f"pitch.{side}"] -= 7 * swing


@rests("sora", lift=4)
def sora_rest(p, t):
    """One arm along the backrest, legs crossed; the free hand throws the hair back."""
    raised(p, "left", (0.98, -0.02, -0.10), 1.0, palm=-10.0, elbow=(0.2, -0.6, -1))
    nudge(p, "foot.right", (-0.30, 0.10, 0.02))
    look_around(p, t)
    toss = curve(t, [(7.6, 0), (7.9, 1), (8.2, -0.7), (8.7, 0)], IDLE)
    nudge(p, "head", (0, 9 * toss, 15 * toss))
    p["pitch.right"] -= 9 * wave(t, 1.0)
    k = span(t, 7.3, 9.6, 0.35)
    raised(p, "right", (0.92 + 0.12 * toss, 0.14, 0.56), k, palm=-60.0)
    nudge(p, "chest", (-5 * k, 0, 5 * k))


@rests("ari")
def ari_rest(p, t):
    """Slouched with the hands in the pocket; dozes off for a second, then a long stretch."""
    arms(p, 1.0, **MUFF)
    nudge(p, "hips", (-5, 0, 0))
    nudge(p, "chest", (5, 0, 3))
    look_around(p, t, 12.0)
    doze = curve(t, [(6.4, 0), (8.8, 1), (9.0, -0.4), (9.5, 0)], IDLE)
    nudge(p, "head", (3 + 15 * doze, 0, -6 - 5 * doze))
    reach = curve(t, [(9.4, 0), (10.0, 1), (10.9, 1), (11.5, 0)], IDLE)
    stretch_up(p, reach)
    nudge(p, "chest", (-9 * reach, 0, 0))
    nudge(p, "head", (-10 * reach, 0, 5 * reach))


@rests("ari-px")
def ari_px_rest(p, t):
    """Both paws in the lap; dozes off for a second, then a long stretch."""
    arms(p, 1.0, **LAP)
    nudge(p, "hips", (-5, 0, 0))
    nudge(p, "chest", (5, 0, 3))
    look_around(p, t, 12.0)
    doze = curve(t, [(6.4, 0), (8.8, 1), (9.0, -0.4), (9.5, 0)], IDLE)
    nudge(p, "head", (3 + 15 * doze, 0, -6 - 5 * doze))
    reach = curve(t, [(9.4, 0), (10.0, 1), (10.9, 1), (11.5, 0)], IDLE)
    stretch_up(p, reach)
    nudge(p, "chest", (-9 * reach, 0, 0))
    nudge(p, "head", (-10 * reach, 0, 5 * reach))


@rests("noah", lift=3)
def noah_rest(p, t):
    """Hugs the knees and rocks; dares a small wave."""
    rock = wave(t, 3.0)
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (-0.04, 0.04, -0.34))
        p[f"pitch.{side}"] = -6.0
        p[f"toe.{side}"] = -6.0
        p[f"hand.{side}"] = (-0.30, -0.42, 0.92)
        p[f"elbow.{side}"] = (1, -0.2, -0.2)
    nudge(p, "hips", (9 + 3 * rock, 0, 0))
    nudge(p, "chest", (5, 0, 0))
    nudge(p, "head", (-2 * rock, 0, 0))
    look_around(p, t, 14.0)
    k = span(t, 7.0, 9.8, 0.4)
    raised(p, "left", (0.78 + 0.12 * wave(t, 0.45) * k, 0.60, 0.44), k, palm=-60.0)
    nudge(p, "head", (0, 0, -8 * k))


@rests("rin", lift=9)
def rin_rest(p, t):
    """Sways to a tune, kicks, and waves at somebody."""
    sway = wave(t, 1.5)
    nudge(p, "chest", (0, 0, 5 * sway))
    nudge(p, "head", (0, 0, -8 * sway))
    kicks(p, t, 1.0, 0.75)
    k = span(t, 7.4, 10.0, 0.35)
    side_wave = wave(t, 0.4) * k
    raised(p, "right", (0.90 + 0.10 * side_wave, 0.34, 0.40), k, palm=-80.0, elbow=(1, -0.5, -0.3))


@rests("yuna", lift=3)
def yuna_rest(p, t):
    """Hands folded in the lap, ankles together; hums and conducts with one hand."""
    p["hand.left"], p["hand.right"] = (-0.26, -0.62, 0.62), (-0.30, -0.56, 0.74)
    for side, s in SIDES:
        nudge(p, f"foot.{side}", (-0.10 + 0.10 * s, 0, 0))
        p[f"toe.{side}"] = 14.0 - 10 * s
        p[f"elbow.{side}"] = (1, -0.3, -0.5)
    look_around(p, t, 16.0)
    hum = wave(t, 1.5) * span(t, 6.4, 11.2, 0.6)
    nudge(p, "head", (0, 0, 9 * hum))
    nudge(p, "chest", (0, 0, -2 * hum))
    k = span(t, 6.8, 11.0, 0.5)
    raised(p, "right", (0.72 + 0.20 * wave(t, 1.5) * k, -0.06 + 0.12 * wave(t, 0.75) * k, 0.72), k, palm=-40.0, lift=0.1)


@rests("kai")
def kai_rest(p, t):
    """Both arms on the backrest, one foot over the other; tells a joke and points twice."""
    for side, _ in SIDES:
        raised(p, side, (0.98, -0.04, -0.14), 1.0, palm=-10.0, elbow=(0.2, -0.6, -1))
    nudge(p, "foot.left", (-0.32, 0.12, 0.02))
    p["pitch.left"] -= 9 * wave(t, 1.0) * span(t, 5.8, 11.0)
    nudge(p, "hips", (-4, 0, 0))
    nudge(p, "head", (3, 0, 0))
    look_around(p, t, 24.0)
    nudge(p, "head", (-9 * beats(t, 8.0, rise=0.25, fall=0.4), 0, 0))
    k = span(t, 7.4, 10.8, 0.35)
    shot = beats(t, 8.3, 9.0, 9.9, rise=0.14, fall=0.24)
    raised(p, "right", (0.50, -0.02 + 0.08 * shot, 0.74 + 0.14 * shot), k, palm=-30.0)
    nudge(p, "chest", (6 * shot - 3 * k, 8 * k, 0))
    nudge(p, "move", (0, 0.03 * shot, 0))


@rests("echo")
def echo_rest(p, t):
    """Standby: the head turns in steps and beeps; then a little robot dance."""
    steps = [(1.0, 0), (1.12, 20), (2.6, 20), (2.72, -20), (4.4, -20), (4.52, 0), (7.0, 0), (7.12, 12), (9.4, 12), (9.52, 0)]
    nudge(p, "head", (0, curve(t, steps, IDLE), 0.5 * curve(t, steps, IDLE) * (1 if t > 6 else 0)))
    beep = beats(t, 5.4, 5.75, 10.3)
    nudge(p, "head", (9 * beep, 0, 0))
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (0.06 * beep, 0.16 * beep, 0.06 * beep))
    k = span(t, 6.8, 9.9, 0.25)
    swap = curve(t, [(6.8, 0), (7.0, 1), (7.5, 1), (7.65, -1), (8.15, -1), (8.3, 1), (8.8, 1), (8.95, -1), (9.5, -1), (9.8, 0)], IDLE)
    for side, s in SIDES:
        raised(p, side, (0.94, -0.10 + 0.36 * s * swap, 0.50), k, palm=-20.0, elbow=(1, 0, -0.2), lift=0.0)
    nudge(p, "chest", (0, 0, -6 * swap))


@rests("index", lift=2)
def index_rest(p, t):
    """Cannot sit still: kicks, bounces, looks everywhere."""
    kicks(p, t, 0.4 + 0.8 * span(t, 0.6, 5.0), 0.5)
    for side, _ in SIDES:
        p[f"hand.{side}"] = (-0.02, -0.52, 0.66)
        p[f"elbow.{side}"] = (0.9, -0.5, -0.5)
    look_around(p, t, 28.0)
    bounce = sum(hop(t, a, a + 0.28, 1.0) for a in (7.0, 7.4, 7.8, 9.6))
    nudge(p, "move", (0, 0.12 * bounce, 0))
    nudge(p, "head", (-5 * span(t, 6.8, 8.4, 0.2), 0, 0))
    glee = span(t, 6.8, 8.8, 0.3)
    for side, _ in SIDES:
        raised(p, side, (0.90, 0.22 + 0.16 * bounce, 0.50), glee, **WIDE)


@rests("min", props=["tablet"])
def min_rest(p, t):
    """Reads on the tablet, turning pages, and laughs at one of them."""
    p["hand.left"] = (-0.12, -0.50 + 0.02 * wave(t, 4.0), 0.76)
    p["elbow.left"], p["palm.left"], p["wrist.left"] = (0.9, -0.8, -0.3), -96.0, (0, 0, 40)
    swipe = beats(t, 3.0, 6.2, 9.8, rise=0.25, fall=0.3)
    p["hand.right"] = (-0.10 + 0.30 * swipe, -0.02 + 0.02 * swipe, 0.70 - 0.04 * swipe)
    p["elbow.right"], p["wrist.right"] = (1, -0.35, -0.3), (0, 20 * swipe, -6)
    read = curve(t, [(0, 8), (2.8, -8), (3.1, 8), (6.0, -8), (6.3, 8), (9.6, -8), (9.9, 6), (11.4, 8)], IDLE)
    nudge(p, "head", (9, read, 3))
    nudge(p, "chest", (3, 0, 0))
    laugh = span(t, 6.9, 9.0, 0.35)
    raised(p, "right", (0.88, 0.16 + 0.10 * wave(t, 0.5), 0.54), laugh, **WIDE)
    nudge(p, "chest", (-8 * laugh, 0, 5 * laugh))
    nudge(p, "head", (-13 * laugh + 2 * wave(t, 0.25) * laugh, 0, 7 * laugh))


@rests("orbit", lift=8)
def orbit_rest(p, t):
    """Drifts off the cushion again and again."""
    up = 0.5 + 0.5 * wave(t, 6.0, 0.25)
    nudge(p, "move", (0, 0.22 * up, 0))
    for side, s in SIDES:
        p[f"hand.{side}"] = (0.74 + 0.20 * up, -0.56 + 0.66 * up, 0.24 + 0.20 * up)
        p[f"elbow.{side}"] = (0.3, -0.5, -1)
        nudge(p, f"foot.{side}", (0.03 * up, (0.24 + 0.05 * s) * up, -0.04 * up))
    nudge(p, "head", (-6 * up, 0, 6 * wave(t, 6.0)))
    look_around(p, t, 16.0)


@rests("jin", lift=4)
def jin_rest(p, t):
    """Hands on the belly; nods off, wakes with a start and waves it away: wide awake!"""
    for side, s in SIDES:
        p[f"hand.{side}"] = (-0.24, -0.50 + 0.03 * s, 0.62)
        p[f"elbow.{side}"] = (1, -0.3, -0.5)
    doze = curve(t, [(0.6, 0), (6.2, 1), (6.4, -0.6), (6.9, 0)], IDLE)
    nudge(p, "head", (18 * doze, 0, 6 * doze))
    nudge(p, "chest", (4 * doze, 0, 0))
    after = curve(t, [(6.5, 0), (6.9, 18), (8.2, 18), (8.8, -16), (10.2, -16), (10.9, 0)], IDLE)
    nudge(p, "head", (0, after, 0))
    k = span(t, 6.5, 8.9, 0.3)
    for side, s in SIDES:
        raised(p, side, (0.66 + 0.18 * s * wave(t, 0.5) * k, -0.02, 0.72), k, palm=-80.0, elbow=(1, -0.6, -0.2), lift=0.05)
    nudge(p, "chest", (-6 * k, 0, 0))


@rests("muse", lift=3)
def muse_rest(p, t):
    """Lounges sideways and plots, rubbing the paws, until it is too funny."""
    nudge(p, "hips", (0, 0, 5))
    nudge(p, "head", (0, 0, -6))
    k = span(t, 5.8, 8.4, 0.45)
    rub = wave(t, 0.36) * k
    for side, s in SIDES:
        raised(p, side, (-0.34, -0.36, 0.76), k, palm=0.0, elbow=(0.9, -0.5, -0.4), lift=0.0)
        nudge(p, f"hand.{side}", (0, 0.05 * rub * s, 0.05 * rub * s))
    look_around(p, t, 26.0)
    nudge(p, "head", (4 * k, 0, 5 * k))
    laugh = span(t, 8.5, 11.2, 0.35)
    shake = wave(t, 0.25) * laugh
    for side, _ in SIDES:
        raised(p, side, (0.90, 0.10 + 0.04 * shake, 0.52), laugh, **WIDE)
    nudge(p, "chest", (-7 * laugh, 0, 2 * shake))
    nudge(p, "head", (-6 * laugh + 3 * shake, 0, 0))


@rests("bolt")
def bolt_rest(p, t):
    """Feet wide, fists on the knees; cracks the neck and spreads both arms."""
    for side, _ in SIDES:
        p[f"hand.{side}"] = (0.26, -0.50, 0.70)
        p[f"elbow.{side}"] = (1, 0, -0.4)
        nudge(p, f"foot.{side}", (0.20, 0, 0))
        p[f"toe.{side}"] = 24.0
    look_around(p, t, 14.0)
    crack = curve(t, [(6.8, 0), (7.2, 18), (7.9, 18), (8.4, -18), (9.1, -18), (9.6, 0)], IDLE)
    nudge(p, "head", (0, 0, crack))
    nudge(p, "chest", (0, 0, -0.25 * crack))
    reach = curve(t, [(9.7, 0), (10.2, 1), (11.0, 1), (11.6, 0)], IDLE)
    for side, _ in SIDES:
        raised(p, side, (0.98, 0.12, 0.40), reach, palm=-40.0)
    nudge(p, "chest", (-9 * reach, 0, 0))
    nudge(p, "head", (-6 * reach, 0, 0))


@rests("patch", lift=2)
def patch_rest(p, t):
    """Kneads the cushion, then a big stretch."""
    k = span(t, 0.6, 5.6, 0.5)
    for side, phase in (("left", 0.0), ("right", 0.5)):
        press = max(0.0, wave(t, 1.0, phase)) * k
        nudge(p, f"hand.{side}", (-0.14 * k, 0.12 * press, 0.14 * k))
    nudge(p, "head", (5 * k, 0, 6 * k * wave(t, 1.0)))
    reach = curve(t, [(6.8, 0), (7.6, 1), (8.4, 1), (9.2, 0)], IDLE)
    stretch_up(p, reach)
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 26 * reach
    nudge(p, "chest", (-8 * reach, 0, 0))
    nudge(p, "head", (-8 * reach, 0, 7 * reach))


@rests("pip")
def pip_rest(p, t):
    """Short legs in the air, wiggling; a sleepy flap."""
    kicks(p, t, 0.9, 1.0)
    look_around(p, t, 18.0)
    k = span(t, 7.0, 9.2, 0.3)
    for side, _ in SIDES:
        raised(p, side, (0.90, -0.24, 0.10), k, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"hand.{side}", (0, 0.24 * wave(t, 0.4) * k, 0))
    nudge(p, "head", (-5 * k, 0, 0))
