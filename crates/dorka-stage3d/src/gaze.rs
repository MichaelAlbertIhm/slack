//! Turns the head and neck a little on top of any clip: glances around, or toward a point.
//! A port of `world3d/engine/gaze.ts`.
use crate::{
    face::Seeded,
    model::{Local, Model},
};
use avatar3d::Quat;

/// How far the head may turn, in radians. Busy hands need steady eyes.
fn freedom(clip: &str) -> f32 {
    match clip {
        "idle" => 0.7,
        "wait" => 0.8,
        "offline" | "nap" => 0.,
        "talk" | "chat" | "gossip" => 0.75,
        "rest" => 0.6,
        "deliver" => 0.5,
        "blocked" => 0.35,
        "walk" | "carry" => 0.25,
        "work" => 0.12,
        "desk" => 0.2,
        "inspect" => 0.1,
        _ => 0.2,
    }
}
/// The most that clip and gaze may turn the head together.
const REACH: f32 = 0.8;
/// The camera looks down on large heads, so a head bent over a laptop is all hair. Bends
/// beyond `LEVEL` (radians, negative is up) are kept only in part, so faces stay in view.
const LEVEL: f32 = -0.2;
const KEPT: f32 = 0.35;
const LIFT: f32 = 0.7;

fn times(a: Quat, b: Quat) -> Quat {
    let ([ax, ay, az, aw], [bx, by, bz, bw]) = (a, b);
    [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ]
}

pub(crate) struct Gaze {
    yaw: f32,
    pitch: f32,
    /// Yaw and pitch of the present glance, and the seconds left of it.
    glance: (f32, f32, f32),
    /// 0 asleep, when the head may hang.
    awake: f32,
}
impl Default for Gaze {
    fn default() -> Self {
        Self {
            yaw: 0.,
            pitch: 0.,
            glance: (0., 0., 0.),
            awake: 1.,
        }
    }
}
impl Gaze {
    /// `target` is the angle to the point to look at, from straight ahead.
    pub fn update(&mut self, seconds: f32, clip: &str, target: Option<f32>, random: &mut Seeded) {
        let limit = freedom(clip);
        self.glance.2 -= seconds;
        if self.glance.2 < 0. {
            // Mostly straight ahead, with now and then a look to the side.
            self.glance = if random.next() < 0.55 {
                (
                    (random.next() * 2. - 1.) * limit,
                    (random.next() - 0.4) * 0.25 * limit,
                    0.8 + random.next() * 1.8,
                )
            } else {
                (0., 0., 1.5 + random.next() * 3.)
            };
        }
        let (mut yaw, mut pitch, _) = self.glance;
        if let Some(angle) = target {
            yaw = angle.sin().atan2(angle.cos());
            // Somebody behind the back is not worth a broken neck.
            yaw = if yaw.abs() > 2.2 {
                0.
            } else {
                yaw.clamp(-limit, limit)
            };
            pitch = 0.;
        }
        let ease = 1. - (-6. * seconds).exp();
        self.yaw += (yaw - self.yaw) * ease;
        self.pitch += (pitch - self.pitch) * ease;
        let awake = if matches!(clip, "offline" | "nap") {
            0.
        } else {
            1.
        };
        self.awake += (awake - self.awake) * if seconds > 0. { ease } else { 1. };
    }
    pub fn apply(&self, model: &Model, pose: &mut [Local]) {
        let bones = ["neck", "head"].map(|b| model.bones[b]);
        // Clips turn the head too, so only use what they leave of its reach.
        let clip: f32 = bones
            .iter()
            .map(|&b| 2. * pose[b].r[1].atan2(pose[b].r[3]))
            .sum();
        let yaw = self
            .yaw
            .clamp((-REACH - clip).min(0.), (REACH - clip).max(0.));
        let mut total = [0., 0., 0., 1.];
        let mut at = Some(bones[1]);
        while let Some(node) = at {
            total = times(pose[node].r, total);
            at = model.nodes[node].parent;
        }
        // How far the face points down.
        let [x, y, z, w] = total;
        let bend = -(2. * (y * z - w * x)).clamp(-1., 1.).asin();
        let lift = self.awake * ((bend - LEVEL).max(0.) * (1. - KEPT)).min(LIFT);
        let pitch = self.pitch - lift;
        for (bone, share) in [("neck", 0.35), ("head", 0.65)] {
            let (sy, cy) = (yaw * share / 2.).sin_cos();
            let (sx, cx) = (pitch * share / 2.).sin_cos();
            let turn = times([0., sy, 0., cy], [sx, 0., 0., cx]);
            let joint = &mut pose[model.bones[bone]].r;
            *joint = times(turn, *joint);
        }
    }
}
