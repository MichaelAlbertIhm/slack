//! What people do with each other: they take turns to talk at a table, look at who speaks, and
//! wave to a passer-by. A port of `mingle` and `listener` in `apps/dorka-web/src/world3d/open.ts`.
use crate::{face::Seeded, stage::Placement};
use std::collections::HashMap;

/// Seconds that one person speaks at a table.
const TURN: (f32, f32) = (6., 10.);
/// How near somebody has to pass, and the seconds of a wave and between two of them.
const REACH: f32 = 3.4;
const WAVE: f32 = 1.8;
const REST: f32 = 25.;

pub(crate) struct Mingle {
    clock: f32,
    random: Seeded,
    /// Who speaks in a room, and until when.
    speakers: HashMap<String, (String, f32)>,
    /// To whom a worker waved last, and when.
    waves: HashMap<String, (String, f32)>,
}
impl Default for Mingle {
    fn default() -> Self {
        Self {
            clock: 0.,
            random: Seeded::new("mingle"),
            speakers: HashMap::new(),
            waves: HashMap::new(),
        }
    }
}
impl Mingle {
    /// Gives the cast its clips and points to look at for this moment.
    pub fn update(&mut self, seconds: f32, cast: &mut [Placement]) {
        self.clock += seconds;
        let now = self.clock;
        self.waves.retain(|id, _| cast.iter().any(|p| &p.id == id));

        let mut tables: HashMap<String, Vec<usize>> = HashMap::new();
        for (i, p) in cast.iter().enumerate() {
            if p.clip == "chat" && p.speed == 0. {
                tables.entry(p.room.clone()).or_default().push(i);
            }
        }
        self.speakers.retain(|room, _| tables.contains_key(room));
        for (room, table) in tables {
            let present = self.speakers.get(&room);
            let seat = present.and_then(|(id, _)| table.iter().position(|&i| cast[i].id == *id));
            if seat.is_none() || present.is_some_and(|(_, until)| now > *until) {
                let next = table[seat.map_or(0, |s| (s + 1) % table.len())];
                let until = now + TURN.0 + self.random.next() * (TURN.1 - TURN.0);
                self.speakers
                    .insert(room.clone(), (cast[next].id.clone(), until));
            }
            let speaker = &self.speakers[&room].0;
            let Some(&speaker) = table.iter().find(|&&i| cast[i].id == *speaker) else {
                continue;
            };
            let at = (cast[speaker].x, cast[speaker].z);
            for i in table.into_iter().filter(|&i| i != speaker) {
                cast[i].clip = "listen";
                cast[i].look = Some(at);
            }
        }

        let walkers: Vec<(String, f32, f32)> = cast
            .iter()
            .filter(|p| p.speed > 0.)
            .map(|p| (p.id.clone(), p.x, p.z))
            .collect();
        for p in cast.iter_mut() {
            if p.speed > 0. || !matches!(p.clip, "idle" | "wait") {
                continue;
            }
            let tired = |at: f32| now - at < REST;
            if !self.waves.get(&p.id).is_some_and(|w| tired(w.1)) {
                let near = |(_, x, z): &&(String, f32, f32)| (x - p.x).hypot(z - p.z) < REACH;
                if let Some((to, ..)) = walkers.iter().find(near) {
                    self.waves.insert(p.id.clone(), (to.clone(), now));
                }
            }
            if let Some((to, _)) = self.waves.get(&p.id).filter(|w| now - w.1 < WAVE) {
                p.clip = "greet";
                let seen = walkers.iter().find(|(id, ..)| id == to);
                p.look = seen.map(|(_, x, z)| (*x, *z));
            }
        }
    }
}
