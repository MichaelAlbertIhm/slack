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
        "offline" | "nap" | "observe" | "yawn" | "photo" | "huddle" => 0.,
        "talk" | "chat" | "gossip" => 0.75,
        "rest" => 0.6,
        "deliver" | "present" => 0.5,
        "snack" => 0.4,
        "music" | "dance" | "pingpong" => 0.3,
        "pet" | "water" => 0.15,
        "rps" | "high_five" => 0.17,
        "blocked" => 0.35,
        "walk" | "carry" => 0.25,
        "work" => 0.12,
        "desk" => 0.2,
        "exercise" | "inspect" | "repair" | "read" | "workout" | "stretch" | "phone" => 0.1,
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
/// The same for those who sit: they do not lean back as a whole, so the head does more.
const SEAT: (f32, f32, f32) = (-0.42, 0.2, 0.95);
/// Heading of someone who looks at the camera.
const FACE_CAMERA: f32 = std::f32::consts::FRAC_PI_4;
/// Those who sit stay for long, so clip and gaze together keep the face at most this far from
/// the camera: big hair and hats hide a face that turns further.
const SHOWN: f32 = 0.65;
/// On a chair that itself faces away, the head turns back by up to this.
const BACK: f32 = 0.5;

fn wrap(angle: f32) -> f32 {
    angle.sin().atan2(angle.cos())
}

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
    /// 1 on a chair, where the face stays in view.
    shown: f32,
}
impl Default for Gaze {
    fn default() -> Self {
        Self {
            yaw: 0.,
            pitch: 0.,
            glance: (0., 0., 0.),
            awake: 1.,
            shown: 0.,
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
            yaw = wrap(angle);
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
        // An eye at a telescope has to stay there.
        let awake = if matches!(clip, "offline" | "nap" | "observe") {
            0.
        } else {
            1.
        };
        let ease = if seconds > 0. { ease } else { 1. };
        self.awake += (awake - self.awake) * ease;
        let shown = match clip {
            "desk" | "chat" | "listen" | "rest" | "gossip" | "phone" | "snack" => 1.,
            _ => 0.,
        };
        self.shown += (shown - self.shown) * ease;
    }
    /// `heading` is the turn of the body about the vertical axis.
    pub fn apply(&self, model: &Model, pose: &mut [Local], heading: f32) {
        let bones = ["neck", "head"].map(|b| model.bones[b]);
        // Clips turn the head too, so only use what they leave of its reach.
        let clip: f32 = bones
            .iter()
            .map(|&b| 2. * pose[b].r[1].atan2(pose[b].r[3]))
            .sum();
        let mut yaw = self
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
        let chair = wrap(heading - FACE_CAMERA);
        let ahead = (2. * (x * z + w * y)).atan2(1. - 2. * (x * x + y * y));
        let away = wrap(chair + ahead + yaw);
        let most = SHOWN.max(chair.abs() - BACK);
        yaw += (away.clamp(-most, most) - away) * self.shown;
        let mix = |stand: f32, sit: f32| stand + (sit - stand) * self.shown;
        let (level, kept) = (mix(LEVEL, SEAT.0), mix(KEPT, SEAT.1));
        let lift = (bend - level).max(0.) * (1. - kept);
        let lift = self.awake * lift.min(mix(LIFT, SEAT.2));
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn seated_people_keep_their_face_in_view() {
        let assets = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../apps/cowork-desktop/assets/characters3d/sora.glb");
        let model = Model::from_glb(&std::fs::read(assets).unwrap()).unwrap();
        let away = |clip: &str| {
            let (mut gaze, mut random) = (Gaze::default(), Seeded::new("sora"));
            // Someone far to the right of a body that faces +Z.
            for _ in 0..180 {
                gaze.update(1. / 60., clip, Some(-1.5), &mut random);
            }
            let mut pose: Vec<Local> = model.rest();
            gaze.apply(&model, &mut pose, 0.);
            let turn = ["neck", "head"].map(|b| pose[model.bones[b]].r);
            let yaw: f32 = turn.iter().map(|r| 2. * r[1].atan2(r[3])).sum();
            (yaw - FACE_CAMERA).abs()
        };
        assert!(away("talk") > SHOWN + 0.1);
        assert!(away("gossip") < SHOWN + 0.1);
    }
}
