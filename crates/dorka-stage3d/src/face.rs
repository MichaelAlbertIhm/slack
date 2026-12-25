//! Blinks, talks and shows a mood. A port of `world3d/engine/face.ts`.

/// Small repeatable random numbers, so one worker always behaves the same way.
pub struct Seeded(u32);
impl Seeded {
    pub fn new(text: &str) -> Self {
        Self(
            text.bytes()
                .fold(2166136261u32, |h, b| (h ^ b as u32).wrapping_mul(16777619))
                | 1,
        )
    }
    pub fn next(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        (self.0 >> 8) as f32 / (1u32 << 24) as f32
    }
}

pub(crate) struct Face {
    clock: f32,
    next_blink: f32,
    /// How far the eyes close between blinks.
    lids: f32,
    /// In the order of `model::MORPHS`.
    pub weights: [f32; 4],
}
impl Face {
    pub fn new(random: &mut Seeded) -> Self {
        let clock = random.next() * 10.;
        Self {
            clock,
            next_blink: clock + 1. + random.next() * 3.,
            lids: 0.,
            weights: [0.; 4],
        }
    }
    pub fn update(&mut self, seconds: f32, clip: &str, still: bool, random: &mut Seeded) {
        self.clock += seconds;
        let ease = |rate: f32| {
            if still {
                1.
            } else {
                1. - (-rate * seconds).exp()
            }
        };
        // Low lids for focus, nearly shut ones for sleep.
        let (happy, sad, lids) = match clip {
            "idle" | "walk" | "rest" | "drink" | "workout" => (0.3, 0., 0.),
            "wait" => (0., 0., 0.25),
            "work" | "desk" | "inspect" | "repair" | "read" => (0., 0., 0.12),
            "talk" | "chat" | "gossip" | "play" | "present" | "music" | "snack" | "pingpong"
            | "exercise" => (0.8, 0., 0.),
            "listen" => (0.45, 0., 0.),
            "carry" | "phone" | "water" | "rps" => (0.5, 0., 0.),
            "greet" | "clap" | "deliver" | "success" | "pet" | "dance" | "high_five" | "photo" => {
                (1., 0., 0.)
            }
            "blocked" => (0., 1., 0.),
            "offline" | "nap" => (0., 0., 0.95),
            "yawn" => (0., 0., 0.8),
            "stretch" => (0., 0., 0.6),
            _ => (0., 0., 0.),
        };
        let speaking = !still && matches!(clip, "talk" | "chat" | "gossip" | "deliver" | "present");
        let t = self.clock;
        let yawns = clip == "yawn";
        let open = if speaking {
            (0.45 + 0.35 * (t * 17.).sin() + 0.3 * (t * 7.3).sin()).clamp(0., 1.)
        } else if yawns {
            0.9
        } else {
            0.
        };
        let [blink, mouth, smile, frown] = &mut self.weights;
        *smile += (happy - *smile) * ease(10.);
        *frown += (sad - *frown) * ease(10.);
        *mouth += (open - *mouth) * ease(if yawns { 3. } else { 25. });
        self.lids += (lids - self.lids) * ease(4.);
        let since = t - self.next_blink;
        let shut: f32 = if !still && since > 0. && since < 0.16 {
            (since / 0.16 * std::f32::consts::PI).sin()
        } else {
            0.
        };
        *blink = shut.max(self.lids);
        if since > 0.16 {
            let pause = if random.next() < 0.15 {
                0.1
            } else {
                2. + random.next() * 3.5
            };
            self.next_blink = t + pause;
        }
    }
}
