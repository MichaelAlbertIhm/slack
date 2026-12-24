//! Plays one requested clip at a time and cross-fades between clips.
//! A port of `apps/dorka-web/src/world3d/engine/animator.ts`; keep the two in step.
use crate::clips::ClipSet;

struct Layer {
    name: String,
    time: f32,
    weight: f32,
    from: f32,
}
pub(crate) struct Animator {
    layers: Vec<Layer>,
    requested: String,
    elapsed: f32,
    duration: f32,
    /// Offsets loops, so a crowd does not move in step.
    phase: f32,
}
fn fade_time(from: &str, to: &str) -> f32 {
    match to {
        "walk" => 0.18,
        "success" => 0.14,
        "blocked" => 0.32,
        _ if from == "walk" => 0.2,
        _ => 0.28,
    }
}

impl Animator {
    pub fn new(phase: f32) -> Self {
        Self {
            layers: vec![],
            requested: String::new(),
            elapsed: 0.,
            duration: 0.,
            phase,
        }
    }
    /// The clip on screen, after fallbacks and finished one-shots.
    pub fn current(&self) -> &str {
        self.layers.last().map_or("", |l| &l.name)
    }
    pub fn play(&mut self, clips: &ClipSet, name: &str) {
        if name == self.requested {
            return;
        }
        let first = self.requested.is_empty();
        self.requested = name.to_owned();
        let clip = clips.resolve(name);
        // A worker that finished long ago should not celebrate again when the view opens.
        let clip = if first && !clips.get(clip).looped {
            "idle"
        } else {
            clip
        };
        self.show(clips, clip, first);
    }
    /// `rate` is the playback rate of the walk clip. `still` holds the first pose, without fades.
    pub fn update(&mut self, clips: &ClipSet, seconds: f32, rate: f32, still: bool) {
        if still {
            if self
                .layers
                .last()
                .is_some_and(|l| !clips.get(&l.name).looped)
            {
                self.show(clips, "idle", true);
            }
            self.layers.drain(..self.layers.len().saturating_sub(1));
            if let Some(top) = self.layers.last_mut() {
                (top.time, top.weight) = (0., 1.);
            }
            self.duration = 0.;
            return;
        }
        if self.elapsed < self.duration {
            self.elapsed = (self.elapsed + seconds).min(self.duration);
            let t = self.elapsed / self.duration;
            self.weigh(t * t * (3. - 2. * t));
        }
        for layer in &mut self.layers {
            let clip = clips.get(&layer.name);
            layer.time += seconds * if layer.name == "walk" { rate } else { 1. };
            layer.time = if clip.looped {
                layer.time.rem_euclid(clip.duration)
            } else {
                layer.time.min(clip.duration)
            };
        }
        if let Some(top) = self.layers.last() {
            let clip = clips.get(&top.name);
            if !clip.looped && top.time >= clip.duration - fade_time(&top.name, "idle") {
                self.show(clips, "idle", false);
            }
        }
    }
    /// Clip, time and weight of everything on screen.
    pub fn layers(&self) -> Vec<(&str, f32, f32)> {
        self.layers
            .iter()
            .map(|l| (l.name.as_str(), l.time, l.weight))
            .collect()
    }

    fn show(&mut self, clips: &ClipSet, name: &str, immediate: bool) {
        if name == self.current() {
            return;
        }
        let clip = clips.get(name);
        let fade = fade_time(self.current(), name);
        for layer in &mut self.layers {
            layer.from = layer.weight;
        }
        let layer = match self.layers.iter().position(|l| l.name == name) {
            // Coming back to a clip that is still fading out: carry on from its present time.
            Some(old) => {
                let mut layer = self.layers.remove(old);
                if !clip.looped {
                    layer.time = 0.;
                }
                layer
            }
            None => Layer {
                name: name.to_owned(),
                time: if clip.looped && name != "walk" {
                    self.phase * clip.duration
                } else {
                    0.
                },
                weight: 0.,
                from: 0.,
            },
        };
        self.layers.push(layer);
        self.elapsed = 0.;
        self.duration = if immediate { 0. } else { fade };
        self.weigh(if immediate { 1. } else { 0. });
    }
    fn weigh(&mut self, progress: f32) {
        let Some((top, rest)) = self.layers.split_last_mut() else {
            return;
        };
        top.weight = top.from + (1. - top.from) * progress;
        for layer in rest {
            layer.weight = layer.from * (1. - progress);
        }
        if progress >= 1. {
            self.layers.drain(..self.layers.len() - 1);
        }
    }
}
