//! The shared clip library. Clips fit every character, because the contract
//! gives all of them identity rest rotations.
use crate::model::{Local, Model, read_skeleton};
use anyhow::{Context, Result, ensure};
use avatar3d::{Quat, Vec3, quat_nlerp, quat_normalize};
use serde_json::Value;
use std::{collections::HashMap, sync::Arc};

#[derive(Clone)]
struct Track<T> {
    times: Vec<f32>,
    values: Vec<T>,
}
impl<T: Copy> Track<T> {
    fn at(&self, time: f32) -> (T, T, f32) {
        let last = self.times.len() - 1;
        let next = self.times.partition_point(|&t| t <= time);
        if next == 0 || next > last {
            let end = self.values[if next == 0 { 0 } else { last }];
            return (end, end, 0.);
        }
        let (from, to) = (self.times[next - 1], self.times[next]);
        let part = (time - from) / (to - from).max(1e-6);
        (self.values[next - 1], self.values[next], part)
    }
}
#[derive(Clone)]
pub(crate) struct Clip {
    pub duration: f32,
    pub looped: bool,
    /// Seconds until the hips are highest.
    pub top: f32,
    /// Ground speed in m/s at rate 1, for a character of nominal size.
    pub speed: f32,
    /// Where the hand meets another one: metres to the left, up and ahead.
    pub palm: Option<Vec3>,
    pub props: Vec<String>,
    /// One-shot clips that lead into this loop and out of it.
    pub enter: Option<String>,
    pub exit: Option<String>,
    /// Made on the joints of the character that plays it, so it is played as it is.
    pub own: bool,
    turns: Vec<(String, Track<Quat>)>,
    hips: Option<Track<Vec3>>,
}
pub struct ClipSet {
    clips: HashMap<String, Arc<Clip>>,
    hips: Vec3,
    hip_height: f32,
}

/// How much of the body rests on a chair, 0 to 1, at a share of a clip's duration.
pub(crate) fn seated(name: &str, share: f32) -> f32 {
    let mut words = name.split('_');
    if !matches!(
        words.next(),
        Some("desk" | "chat" | "listen" | "rest" | "gossip" | "nap" | "phone" | "snack")
    ) {
        return 0.;
    }
    // The change of height happens mid-way, while the feet are off the floor.
    let share = ((share - 0.25) / 0.5).clamp(0., 1.);
    let eased = share * share * (3. - 2. * share);
    match words.next() {
        Some("in") => eased,
        Some("out") => 1. - eased,
        _ => 1.,
    }
}

impl ClipSet {
    /// Reads `clips.glb` and its `clips.json`.
    pub fn from_glb(bytes: &[u8], manifest: &[u8]) -> Result<Self> {
        let gltf = gltf::Gltf::from_slice(bytes)?;
        let blob = gltf.blob.as_deref().context("the GLB has no binary data")?;
        let manifest: Value = serde_json::from_slice(manifest)?;
        let skeleton = read_skeleton(&gltf.document)?;
        let mut clips = HashMap::new();
        for animation in gltf.animations() {
            let name = animation.name().unwrap_or("").to_owned();
            let info = &manifest["clips"][&name];
            let mut clip = Clip {
                duration: 0.,
                top: 0.,
                looped: info["loop"].as_bool().unwrap_or(name != "success"),
                speed: info["speed"].as_f64().unwrap_or(0.) as f32,
                palm: serde_json::from_value(info["palm"].clone()).ok(),
                own: false,
                props: serde_json::from_value(info["props"].clone()).unwrap_or_default(),
                enter: info["enter"].as_str().map(str::to_owned),
                exit: info["exit"].as_str().map(str::to_owned),
                turns: vec![],
                hips: None,
            };
            for channel in animation.channels() {
                use gltf::animation::util::ReadOutputs;
                let bone = channel.target().node().name().unwrap_or("");
                if !skeleton.bones.contains_key(bone) {
                    continue;
                }
                let reader = channel.reader(|_| Some(blob));
                let times: Vec<f32> = reader
                    .read_inputs()
                    .context("a clip has no times")?
                    .collect();
                let last = *times.last().context("a clip has no keys")?;
                match reader.read_outputs().context("a clip has no values")? {
                    ReadOutputs::Rotations(r) => {
                        let values: Vec<Quat> = r.into_f32().collect();
                        ensure!(values.len() == times.len(), "clip {name} is not linear");
                        clip.turns.push((bone.to_owned(), Track { times, values }));
                    }
                    ReadOutputs::Translations(t) if bone == "hips" => {
                        let values: Vec<Vec3> = t.collect();
                        ensure!(values.len() == times.len(), "clip {name} is not linear");
                        let mut highest = f32::MIN;
                        for (value, time) in values.iter().zip(&times) {
                            if value[1] > highest + 1e-3 {
                                (highest, clip.top) = (value[1], *time);
                            }
                        }
                        clip.hips = Some(Track { times, values });
                    }
                    _ => continue,
                }
                clip.duration = clip.duration.max(last);
            }
            ensure!(clip.duration > 0., "clip {name} is empty");
            clips.insert(name, clip);
        }
        Ok(Self {
            clips: clips.into_iter().map(|(n, c)| (n, Arc::new(c))).collect(),
            hips: skeleton.nodes[skeleton.bones["hips"]].rest.t,
            hip_height: skeleton.hip_height,
        })
    }

    /// Clips may name others that lead in and out, which must be there.
    pub(crate) fn complete(self) -> Result<Self> {
        for clip in self.clips.values() {
            for name in [&clip.enter, &clip.exit].into_iter().flatten() {
                ensure!(
                    self.clips.get(name).is_some_and(|c| !c.looped),
                    "{name} must be a clip that does not loop"
                );
            }
        }
        Ok(self)
    }

    /// These clips with those made for one character in place of the shared ones.
    pub(crate) fn with_own(&self, own: Self, character: &str) -> Result<Self> {
        let mut clips = self.clips.clone();
        for (name, clip) in own.clips {
            // The state's version for this character gives way as well.
            clips.remove(&format!("{name}_{character}"));
            let mut clip = Arc::unwrap_or_clone(clip);
            clip.own = true;
            clips.insert(name, Arc::new(clip));
        }
        Self { clips, ..*self }.complete()
    }

    #[cfg(test)]
    pub(crate) fn only(&self, name: &str) -> Self {
        let clips = HashMap::from([(name.to_owned(), self.clips[name].clone())]);
        Self { clips, ..*self }
    }
    pub fn names(&self) -> impl Iterator<Item = &str> {
        self.clips.keys().map(String::as_str)
    }
    pub(crate) fn duration(&self, name: &str) -> Option<f32> {
        self.clips.get(name).map(|c| c.duration)
    }
    pub fn looped(&self, name: &str) -> bool {
        self.clips.get(name).is_some_and(|c| c.looped)
    }
    pub(crate) fn get(&self, name: &str) -> &Clip {
        &self.clips[name]
    }
    /// The state and clip to play for a request: the state itself, its fallback, then idle.
    /// A clip named `<state>_<character>` is that character's own version of the state.
    pub(crate) fn resolve(&self, name: &str, character: &str) -> (&str, &str) {
        let fallback = match name {
            "deliver" | "chat" | "present" => "talk",
            "read" | "observe" => "inspect",
            "phone" | "snack" => "rest",
            "listen" => "chat",
            "nap" => "offline",
            "desk" => "work",
            "carry" => "walk",
            "gossip" => "rest",
            _ => "idle",
        };
        let state = [name, fallback, "idle"]
            .into_iter()
            .find_map(|n| self.clips.get_key_value(n))
            .map_or("idle", |(key, _)| key.as_str());
        let own = self.clips.get_key_value(&format!("{state}_{character}"));
        (state, own.map_or(state, |(key, _)| key.as_str()))
    }

    /// Mixes weighted clips into a pose of `model`. Weights add up to 1.
    pub(crate) fn pose(&self, model: &Model, layers: &[(&str, f32, f32)]) -> Vec<Local> {
        let mut pose = model.rest();
        let mut turns: HashMap<usize, Quat> = HashMap::new();
        let hips = model.bones["hips"];
        let ratio = model.hip_height / self.hip_height;
        let rest = pose[hips].t;
        for &(name, time, weight) in layers {
            let clip = &self.clips[name];
            for (bone, track) in &clip.turns {
                let (from, to, part) = track.at(time);
                let q = quat_nlerp(from, to, part);
                let sum = turns.entry(model.bones[bone]).or_insert([0.; 4]);
                let aligned: f32 = (0..4).map(|k| sum[k] * q[k]).sum();
                let sign = if aligned < 0. { -weight } else { weight };
                for k in 0..4 {
                    sum[k] += q[k] * sign;
                }
            }
            if let Some(track) = &clip.hips {
                let (from, to, part) = track.at(time);
                let seated = if clip.own {
                    1.
                } else {
                    seated(name, time / clip.duration.max(0.001))
                };
                for k in 0..3 {
                    let at = from[k] + (to[k] - from[k]) * part;
                    let scaled = (at - self.hips[k]) * ratio;
                    // The seat is as high for a short character as for a tall one.
                    let moved = scaled + (at - rest[k] - scaled) * seated;
                    pose[hips].t[k] += moved * weight;
                }
            }
        }
        for (bone, sum) in turns {
            pose[bone].r = quat_normalize(sum);
        }
        pose
    }
}
