//! Plays one requested clip at a time and cross-fades between clips.
//! A port of `apps/dorka-web/src/world3d/engine/animator.ts`; keep the two in step.
use crate::clips::{self, Clip, ClipSet};

/// Seconds to blend an enter clip into its loop.
const JOIN: f32 = 0.1;
/// Chairs behind a table, where a jump on the floor is hardly seen. `cheer` is a success on
/// such a chair that hops off at the end.
const CHEERED_ON: [&str; 3] = ["desk", "chat", "listen"];
/// Seconds before the end of `cheer` at which the feet leave the chair, and time in the air.
const HOP: (f32, f32) = (0.64, 0.34);

struct Layer {
    /// Clip in the library, which may be the character's own version of the state.
    clip: String,
    time: f32,
    weight: f32,
    from: f32,
}
pub(crate) struct Animator {
    character: String,
    layers: Vec<Layer>,
    requested: String,
    /// State on screen, also while its enter or exit clip plays.
    state: String,
    /// State to show when the present one-shot clip ends.
    next: String,
    elapsed: f32,
    duration: f32,
    /// Offsets loops, so a crowd does not move in step.
    phase: f32,
}
fn fade_time(from: &str, to: &str) -> f32 {
    match to {
        "walk" | "carry" => 0.18,
        "success" => 0.14,
        "blocked" => 0.32,
        _ if matches!(from, "walk" | "carry") => 0.2,
        _ => 0.28,
    }
}

impl Animator {
    pub fn new(character: &str, phase: f32) -> Self {
        Self {
            character: character.to_owned(),
            layers: vec![],
            requested: String::new(),
            state: String::new(),
            next: "idle".into(),
            elapsed: 0.,
            duration: 0.,
            phase,
        }
    }
    /// The state on screen, after fallbacks and finished one-shots.
    pub fn current(&self) -> &str {
        &self.state
    }
    /// The clip on screen.
    fn top(&self) -> &str {
        self.layers.last().map_or("", |l| &l.clip)
    }
    /// The present state's clip, which knows its props, enter and exit.
    pub fn clip<'a>(&self, clips: &'a ClipSet) -> &'a Clip {
        clips.get(clips.resolve(&self.state, &self.character).1)
    }
    /// Shows a state that has an exit clip, or that exit clip.
    pub fn seated(&self, clips: &ClipSet) -> bool {
        self.clip(clips).exit.is_some()
    }
    /// How far the body is on its seat: 1 while sitting, 0 while standing.
    pub fn sunk(&self, clips: &ClipSet) -> f32 {
        let share = |l: &Layer| {
            let duration = clips.get(&l.clip).duration;
            if l.clip.split('_').next() == Some("cheer") {
                let gone = ((l.time - duration + HOP.0) / HOP.1).clamp(0., 1.);
                return 1. - gone * gone * (3. - 2. * gone);
            }
            clips::seated(&l.clip, l.time / duration)
        };
        self.layers.last().map_or(0., share)
    }
    /// The clip on screen has reached its highest point: the top of a leap.
    pub fn peaked(&self, clips: &ClipSet) -> bool {
        let reached = |l: &Layer| l.time >= clips.get(&l.clip).top;
        self.layers.last().is_some_and(reached)
    }
    /// The clip that shows a success on the present chair.
    fn cheer<'a>(&self, clips: &'a ClipSet, state: &str) -> Option<&'a str> {
        let seated = CHEERED_ON.contains(&self.state.as_str())
            && self.clip(clips).exit.as_deref() != Some(self.top());
        let (found, clip) = clips.resolve("cheer", &self.character);
        (state == "success" && seated && found == "cheer").then_some(clip)
    }
    pub fn play(&mut self, clips: &ClipSet, name: &str) {
        if name == self.requested {
            return;
        }
        let first = self.requested.is_empty();
        self.requested = name.to_owned();
        let (state, clip) = clips.resolve(name, &self.character);
        // A worker that finished long ago should not celebrate again when the view opens.
        let state = if first && !clips.get(clip).looped {
            "idle"
        } else {
            state
        };
        if first {
            self.begin(clips, state, true);
            return;
        }
        if state == self.state && self.next == state {
            return;
        }
        let present = self.clip(clips);
        let leaving = present.exit.as_deref() == Some(self.top());
        let entering = present.enter.as_deref() == Some(self.top())
            && self
                .layers
                .last()
                .is_some_and(|l| l.time < clips.get(&l.clip).duration * 0.4);
        let next = clips.get(clip);
        if next.enter.is_some() && (&next.enter, &next.exit) == (&present.enter, &present.exit) {
            if !leaving && state != self.state {
                // Talking and listening share a chair: change over without standing up.
                let seated = self
                    .layers
                    .last()
                    .is_some_and(|l| clips.get(&l.clip).looped);
                let from = std::mem::replace(&mut self.state, state.to_owned());
                self.next = state.to_owned();
                if seated {
                    self.show_from(clips, clip, &from, state, 0., false);
                }
                return;
            }
        }
        // Whoever is already walking cannot stand up first.
        if !matches!(state, "walk" | "carry") && !entering {
            if leaving {
                self.next = state.to_owned();
                return;
            }
            let stands_up = state != self.state && self.cheer(clips, state).is_none();
            if let (Some(exit), true) = (present.exit.clone(), stands_up) {
                self.next = state.to_owned();
                self.show(clips, &exit, "idle", 0., false);
                return;
            }
        }
        self.begin(clips, state, false);
    }
    /// Shows a state, through its enter clip if it has one.
    fn begin(&mut self, clips: &ClipSet, state: &str, immediate: bool) {
        let (state, name) = clips.resolve(state, &self.character);
        let name = self.cheer(clips, state).unwrap_or(name);
        let clip = clips.get(name);
        let from = std::mem::replace(&mut self.state, state.to_owned());
        if let (Some(enter), false) = (&clip.enter, immediate) {
            self.next = state.to_owned();
            self.show_from(clips, enter, &from, state, 0., false);
            return;
        }
        self.next = if clip.looped { state } else { "idle" }.to_owned();
        // Other loops open with the part that tells the state.
        let start = if clip.looped && (immediate || state == "idle") {
            self.phase * clip.duration
        } else {
            0.
        };
        self.show_from(clips, name, &from, state, start, immediate);
    }
    /// Puts a loop that two people play together on their common clock. `share` is the part of the
    /// loop that this one is ahead.
    pub fn keep_time(&mut self, clips: &ClipSet, seconds: f32, share: f32) {
        let (state, name) = clips.resolve(&self.requested, &self.character);
        let Some(top) = self.layers.last_mut() else {
            return;
        };
        let clip = clips.get(&top.clip);
        if state == self.requested && top.clip == name && clip.looped {
            top.time = (seconds + share * clip.duration).rem_euclid(clip.duration);
        }
    }
    /// `rate` is the playback rate of the walk clip. `still` holds the first pose, without fades.
    pub fn update(&mut self, clips: &ClipSet, seconds: f32, rate: f32, still: bool) {
        if still {
            if !clips.get(self.top()).looped {
                let next = self.next.clone();
                self.begin(clips, &next, true);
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
            let clip = clips.get(&layer.clip);
            layer.time += seconds * if clip.speed > 0. { rate } else { 1. };
            layer.time = if clip.looped {
                layer.time.rem_euclid(clip.duration)
            } else {
                layer.time.min(clip.duration)
            };
        }
        let Some(top) = self.layers.last() else {
            return;
        };
        let clip = clips.get(&top.clip);
        if clip.looped {
            return;
        }
        let present = self.clip(clips);
        if present.enter.as_deref() == Some(self.top()) {
            // The enter clip ends in the first pose of the loop.
            if top.time >= clip.duration - JOIN {
                let state = self.state.clone();
                let name = clips.resolve(&state, &self.character).1;
                self.show(clips, name, &state, 0., false);
                self.duration = JOIN;
            }
        } else if top.time >= clip.duration - fade_time(&self.state, &self.next) {
            let next = self.next.clone();
            self.begin(clips, &next, false);
        }
    }
    /// Clip, time and weight of everything on screen.
    pub fn layers(&self) -> Vec<(&str, f32, f32)> {
        self.layers
            .iter()
            .map(|l| (l.clip.as_str(), l.time, l.weight))
            .collect()
    }

    fn show(&mut self, clips: &ClipSet, name: &str, to: &str, start: f32, immediate: bool) {
        let from = self.state.clone();
        self.show_from(clips, name, &from, to, start, immediate);
    }
    fn show_from(
        &mut self,
        clips: &ClipSet,
        name: &str,
        from: &str,
        to: &str,
        start: f32,
        immediate: bool,
    ) {
        if name == self.top() {
            return;
        }
        for layer in &mut self.layers {
            layer.from = layer.weight;
        }
        let layer = match self.layers.iter().position(|l| l.clip == name) {
            // Coming back to a loop that is still fading out: carry on from its present time.
            Some(old) if clips.get(name).looped => self.layers.remove(old),
            // A one-shot starts over, next to its own fading copy, so the pose does not jump.
            _ => Layer {
                clip: name.to_owned(),
                time: start,
                weight: 0.,
                from: 0.,
            },
        };
        self.layers.push(layer);
        self.elapsed = 0.;
        self.duration = if immediate { 0. } else { fade_time(from, to) };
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
