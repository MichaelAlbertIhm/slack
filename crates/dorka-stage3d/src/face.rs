//! Blinks, talks and shows a mood. A port of `world3d/engine/face.ts`.

/// Small repeatable random numbers, so one worker always behaves the same way.
pub(crate) struct Seeded(u32);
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
    /// In the order of `model::MORPHS`.
    pub weights: [f32; 4],
}
impl Face {
    pub fn new(random: &mut Seeded) -> Self {
        let clock = random.next() * 10.;
        Self {
            clock,
            next_blink: clock + 1. + random.next() * 3.,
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
        let on = |value: bool| if value { 1. } else { 0. };
        let speaking = !still && matches!(clip, "talk" | "deliver");
        let t = self.clock;
        let open = if speaking {
            (0.45 + 0.35 * (t * 17.).sin() + 0.3 * (t * 7.3).sin()).clamp(0., 1.)
        } else {
            0.
        };
        let [blink, mouth, smile, frown] = &mut self.weights;
        *smile += (on(matches!(clip, "success" | "talk" | "deliver")) - *smile) * ease(10.);
        *frown += (on(clip == "blocked") - *frown) * ease(10.);
        *mouth += (open - *mouth) * ease(25.);
        let since = t - self.next_blink;
        *blink = if !still && since > 0. && since < 0.16 {
            (since / 0.16 * std::f32::consts::PI).sin()
        } else {
            0.
        };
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
