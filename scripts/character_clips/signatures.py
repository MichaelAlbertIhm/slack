"""Clips that belong to one character, named <clip>_<character id>.

A character without its own version plays the shared clip.
"""

from __future__ import annotations

from .actions import IDLE, WALK, blocked, clip, gesture, linger, success, trot
from .motion import SIDES, curve, hop, layer, nudge, wave


def walks(character, **manner):
    clip(f"walk_{character}", WALK, loose=0.35, speed=True)(lambda t: trot(t, **manner))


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


POCKETS = {"hand": (0.20, -0.80, 0.24), "elbow": (1, 0, -0.8)}
MUFF = {"hand": (-0.12, -0.63, 0.31), "elbow": (1, -0.2, -0.4)}


# --------------------------------------------------- sora: sure of herself

walks("sora", roll=8, yaw=17, counter=24, head=-13, front=(0.16, -0.30, 0.78), back=(0.62, -0.62, -0.42))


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


# ------------------------------------------------ ari: grumpy in a hoodie

walks("ari", roll=6, yaw=8, counter=7, hunch=13, bend=9, head=-8, nod=2, front=MUFF["hand"], back=MUFF["hand"], elbow=MUFF["elbow"], toe=12)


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


# ------------------------------------------------------------ noah: shy

walks("noah", roll=3, yaw=6, counter=6, bounce=0.05, hunch=9, head=-3, toe=-9, lift=0.20, front=(-0.24, -0.26, 0.80), back=(-0.24, -0.34, 0.74), elbow=(0.9, -0.8, -0.3))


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
    nudge(p, "head", (5, 0, 0))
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


def jump(pose, t, start, end, height):
    """A small hop on the spot with its crouch before and after."""
    crouch = curve(t, [(start - 0.22, 0), (start - 0.06, 1), (start + 0.02, 0)]) if t < start + 0.02 else 0.0
    if t > end - 0.02:
        crouch = curve(t, [(end - 0.02, 0), (end + 0.07, 0.9), (end + 0.28, 0)])
    up = hop(t, start, end, height)
    # Knees stay soft, so that the landing does not lock them.
    soft = curve(t, [(start - 0.22, 0), (start, 1), (end, 1), (end + 0.28, 0)])
    nudge(pose, "move", (0, up - 0.5 * height * crouch - 0.045 * soft, 0))
    nudge(pose, "hips", (14 * crouch * height / 0.2, 0, 0))
    for side, _ in SIDES:
        nudge(pose, f"foot.{side}", (0, up, 0))
        toes = hop(t, start - 0.05, end + 0.05, 1.0)
        pose[f"pitch.{side}"] = pose[f"pitch.{side}"] * (1 - toes) + 18 * toes


# ------------------------------------------------------------ patch: cat

walks("patch", roll=3, yaw=10, counter=12, bounce=0.05, bend=11, hunch=8, head=-19, lift=0.32, front=(0.02, -0.46, 0.78), back=(0.12, -0.60, 0.30), elbow=(0.6, -0.6, -0.8))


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

walks("kai", roll=5, yaw=11, counter=9, bounce=0.05, bend=3, hunch=2, head=-6, front=POCKETS["hand"], back=POCKETS["hand"], elbow=POCKETS["elbow"], toe=10)


@idles("kai")
def kai(p, t):
    """Hands in the pockets; checks a watch and shrugs."""
    arms(p, 1.0, **POCKETS)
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

walks("echo", roll=2, yaw=5, counter=8, bounce=0.04, head=-8, nod=0.5, steady=0, front=(0.24, -0.72, 0.60), back=(0.24, -0.72, -0.56), elbow=(0.2, 0, -1), palm=0.0, width=0.0)


@idles("echo", loose=0.0)
def echo(p, t):
    """Scans the room in steps, then beeps with a double nod."""
    arms(p, 1.0, (0.34, -0.72, 0.36), (0.3, 0, -1))
    steps = [(7.8, 0), (7.95, 16), (8.3, 16), (8.45, 32), (8.9, 32), (9.1, 0), (9.3, 0), (9.45, -16), (9.8, -16), (9.95, -32), (10.4, -32), (10.6, 0)]
    nudge(p, "head", (0, curve(t, steps, IDLE), 0))
    beep = sum(curve(t, [(at - 0.12, 0), (at, 1), (at + 0.14, 0)], IDLE) for at in (10.95, 11.3))
    nudge(p, "head", (9 * beep, 0, 0))
    nudge(p, "move", (0, -0.03 * beep, 0))
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (0.10 * beep, 0.14 * beep, 0.10 * beep))


# ---------------------------------------------------------- yuna: graceful

walks("yuna", roll=5, yaw=12, counter=9, bounce=0.045, bend=4, hunch=1, head=-6, nod=1.5, width=-0.10, lift=0.20, front=(0.34, -0.70, 0.42), back=(0.44, -0.74, -0.16), elbow=(0.4, 0, -1), palm=15.0)


@idles("yuna")
def yuna(p, t):
    """Hands folded; tucks a lock of hair behind the ear."""
    arms(p, 1.0, (-0.24, -0.58, 0.64), (1, -0.3, -0.5))
    p["hand.right"] = (-0.30, -0.52, 0.80)
    k = span(t, 7.9, 10.4, 0.5)
    tuck = curve(t, [(8.5, 0), (9.2, 1), (9.7, 1), (10.2, 0)], IDLE)
    p["hand.left"] = gesture(p["hand.left"], (0.52 + 0.14 * tuck, 0.44, 0.66 - 0.34 * tuck), k, 0.15)
    layer(p, k, elbow_left=(0.9, -0.8, -0.1), palm_left=-30.0)
    nudge(p, "head", (5 * k, -9 * k, 9 * k))


# ------------------------------------------------------- index: a bunny

walks("index", gap=0.10, bounce=0.0, low=0.11, roll=1, yaw=3, counter=4, sway=0, bend=10, hunch=5, head=-13, nod=0, lift=0.34, front=(-0.04, -0.34, 0.74), back=(0.02, -0.44, 0.64), elbow=(0.7, -0.8, -0.5), palm=20.0)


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

walks("min", roll=3, yaw=10, counter=14, hunch=7, head=-9, front=(-0.02, -0.36, 0.78), back=(0.40, -0.62, -0.22))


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
    arms(p, 1.0, (0.56, -0.66, 0.24), (0.3, -0.3, -1))
    arms(p, float_up, (0.92, -0.10 + 0.08 * bob, 0.28), (0.2, -1, -0.5))
    star = curve(t, [(7.4, 0), (8.2, 24), (10.3, -24), (11.2, 0)], IDLE)
    nudge(p, "head", (-15 * float_up, star, -0.2 * star))
    nudge(p, "chest", (-5 * float_up, 0.3 * star, 0))
    nudge(p, "move", (0, 0.09 * float_up, 0))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 14 * float_up


# -------------------------------------------------------- jin: the elder

walks("jin", roll=3, yaw=6, counter=7, bounce=0.04, bend=8, hunch=12, head=-14, nod=1.5, lift=0.17, toe=12, front=(0.16, -0.70, 0.52), back=(0.30, -0.80, 0.0), elbow=(0.5, 0, -1))


@idles("jin")
def jin(p, t):
    """A little stooped; strokes the chin and nods to himself."""
    nudge(p, "spine", (5, 0, 0))
    nudge(p, "chest", (4, 0, 0))
    nudge(p, "head", (-5, 0, 0))
    k = span(t, 7.6, 11.2, 0.55)
    stroke = wave(t, 0.8) * span(t, 8.2, 9.8)
    p["hand.right"] = gesture(p["hand.right"], (-0.40, 0.06 - 0.06 * stroke, 0.88), k, 0.12)
    layer(p, k, elbow_right=(0.7, -1, -0.1), wrist_right=(0, 0, -20), hand_left=(-0.30, -0.46, 0.60), elbow_left=(1, -0.3, -0.3))
    nod = sum(curve(t, [(at - 0.25, 0), (at, 1), (at + 0.3, 0)], IDLE) for at in (10.0, 10.55))
    nudge(p, "head", (-4 * k + 11 * nod, 9 * k, 5 * k))


# ------------------------------------------------- muse: up to something

walks("muse", roll=4, yaw=11, counter=10, bounce=0.05, low=0.14, bend=12, hunch=10, head=-19, lift=0.34, front=(-0.14, -0.28, 0.80), back=(-0.02, -0.40, 0.60), elbow=(0.9, -0.6, -0.4))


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

walks("bolt", roll=9, yaw=9, counter=13, bounce=0.09, width=0.08, toe=12, head=-9, nod=5, front=(0.50, -0.56, 0.56), back=(0.66, -0.66, -0.22), elbow=(0.9, 0, -0.7), palm=20.0)


@idles("bolt")
def bolt(p, t):
    """Stands wide; flexes twice."""
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (0.10, 0, 0))
        p[f"toe.{side}"] = 16.0
    nudge(p, "move", (0, -0.025, 0))
    arms(p, 1.0, (0.52, -0.72, 0.20), (0.9, 0, -0.7))
    k = span(t, 7.7, 10.8)
    flex = sum(curve(t, [(at - 0.25, 0), (at, 1), (at + 0.35, 1), (at + 0.6, 0)], IDLE) for at in (8.5, 9.6))
    arms(p, k, (0.88 - 0.24 * flex, 0.02 + 0.34 * flex, 0.26), (0.6, -1, -0.2), palm=20.0)
    nudge(p, "chest", (-6 * flex, 0, 0))
    nudge(p, "move", (0, -0.05 * flex, 0))
    turn_to = curve(t, [(8.0, 0), (8.4, 18), (9.0, 18), (9.5, -18), (10.1, -18), (10.6, 0)], IDLE)
    nudge(p, "head", (-3 * flex, turn_to, 0))


# ------------------------------------------------------- pip: a penguin

walks("pip", roll=13, yaw=10, counter=4, bounce=0.03, sway=0.13, steady=-0.3, lift=0.16, bend=2, hunch=0, head=-6, nod=1, width=0.04, toe=22, front=(0.70, -0.68, 0.02), back=(0.74, -0.60, -0.18), elbow=(0, 0, -1), palm=0.0)


@idles("pip", loose=0.3)
def pip(p, t):
    """Flippers out, a fast flap and two hops."""
    for side, _ in SIDES:
        p[f"toe.{side}"] = 20.0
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


# ------------------------------------- raised arms that clear broad heads and hair

def cheers(character, wide):
    clip(f"success_{character}", 2.8, loop=False)(lambda t: success(t, wide))


cheers("sora", 0.5)
cheers("patch", 1.0)
cheers("pip", 1.0)
for _character in ("patch", "pip"):
    clip(f"blocked_{_character}", 8.0)(lambda t: blocked(t, wide=1.0))
