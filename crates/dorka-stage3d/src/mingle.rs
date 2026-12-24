//! What people do with each other: they take turns to talk at a table, tell stories on the sofa,
//! look at who speaks, and wave to a passer-by or applaud a success. A port of
//! `apps/dorka-web/src/world3d/social.ts`.
use crate::{face::Seeded, stage::Placement};
use std::collections::HashMap;

/// Seconds that one person speaks at a table.
const TURN: (f32, f32) = (11., 14.);
/// Seconds of one story on the sofa, how many there are in a row, and seconds of quiet afterwards.
const STORY: f32 = 12.;
const STORIES: usize = 3;
const QUIET: f32 = 30.;
/// How far a storyteller looks for a listener, in metres.
const NEIGHBOUR: f32 = 7.;
/// How near somebody has to pass, and the seconds of a wave and between two of them.
const REACH: f32 = 3.4;
const WAVE: f32 = 1.8;
const REST: f32 = 25.;
/// The same for applause.
const CLAP_REACH: f32 = 6.;
const CLAP: f32 = 2.4;

/// Seconds from one cup of coffee to the next, and for one.
const COFFEE: (f32, f32) = (47., 12.);

/// A wave or applause.
struct Sign {
    clip: &'static str,
    to: String,
    at: f32,
}
impl Sign {
    fn lasts(&self, now: f32) -> bool {
        now - self.at < if self.clip == "clap" { CLAP } else { WAVE }
    }
}

pub(crate) struct Mingle {
    clock: f32,
    random: Seeded,
    /// Who speaks in a room, and until when.
    speakers: HashMap<String, (String, f32)>,
    /// Who tells a story on the sofa, if anyone, until when, and the stories so far.
    story: (Option<String>, f32, usize),
    /// The last one of every worker.
    signs: HashMap<String, Sign>,
}
impl Default for Mingle {
    fn default() -> Self {
        Self {
            clock: 0.,
            random: Seeded::new("mingle"),
            speakers: HashMap::new(),
            story: (None, 20., 0),
            signs: HashMap::new(),
        }
    }
}
impl Mingle {
    /// Gives the cast its clips and points to look at for this moment.
    /// `cheering` tells who celebrates, and `mug` whose model has a mug.
    pub fn update(
        &mut self,
        seconds: f32,
        cast: &mut [Placement],
        cheering: impl Fn(&str) -> bool,
        mug: impl Fn(&str) -> bool,
    ) {
        self.clock += seconds;
        let now = self.clock;
        self.signs.retain(|id, _| cast.iter().any(|p| &p.id == id));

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

        self.tell_stories(cast);

        let place = |p: &Placement| (p.id.clone(), p.x, p.z);
        let walkers: Vec<_> = cast.iter().filter(|p| p.speed > 0.).map(place).collect();
        let heroes: Vec<_> = cast.iter().filter(|p| cheering(&p.id)).map(place).collect();
        for p in cast.iter_mut() {
            if p.speed > 0. || !matches!(p.clip, "idle" | "wait" | "inspect") {
                continue;
            }
            let near = |all: &[(String, f32, f32)], reach: f32| {
                let close = |(id, x, z): &&(String, f32, f32)| {
                    *id != p.id && (x - p.x).hypot(z - p.z) < reach
                };
                all.iter().find(close).map(|(id, ..)| id.clone())
            };
            let last = self.signs.get(&p.id);
            let busy = last.is_some_and(|s| s.lasts(now));
            let hero =
                near(&heroes, CLAP_REACH).filter(|to| !busy && last.is_none_or(|s| s.to != *to));
            let tired = p.clip == "inspect" || last.is_some_and(|s| now - s.at < REST);
            let sign = match hero {
                Some(to) => Some(("clap", to)),
                None if tired => None,
                None => near(&walkers, REACH).map(|to| ("greet", to)),
            };
            if let Some((clip, to)) = sign {
                self.signs.insert(p.id.clone(), Sign { clip, to, at: now });
            }
            if let Some(sign) = self.signs.get(&p.id).filter(|s| s.lasts(now)) {
                p.clip = sign.clip;
                let mut seen = walkers.iter().chain(&heroes);
                p.look = seen
                    .find(|(id, ..)| *id == sign.to)
                    .map(|(_, x, z)| (*x, *z));
            } else if p.clip != "inspect" && mug(&p.character) {
                // Everyone at a different time.
                let phase = Seeded::new(&p.id).next() * COFFEE.0;
                if (now + phase) % COFFEE.0 < COFFEE.1 {
                    p.clip = "drink";
                }
            }
        }
    }

    /// Now and then those who rest on the sofa talk to each other.
    fn tell_stories(&mut self, cast: &mut [Placement]) {
        let now = self.clock;
        let resting = |p: &Placement| p.clip == "rest" && p.speed == 0.;
        let sofa: Vec<usize> = (0..cast.len()).filter(|&i| resting(&cast[i])).collect();
        if sofa.len() < 2 {
            self.story = (None, now + QUIET / 2., 0);
            return;
        }
        let (teller, until, turns) = &self.story;
        let seat = |id: &String| sofa.iter().position(|&i| cast[i].id == *id);
        let mut at = teller.as_ref().and_then(seat);
        if now > *until || teller.is_some() && at.is_none() {
            let turns = turns + 1;
            at = (turns <= STORIES).then(|| match at {
                Some(at) => (at + 1) % sofa.len(),
                None => (self.random.next() * sofa.len() as f32) as usize % sofa.len(),
            });
            self.story = match at {
                Some(at) => (Some(cast[sofa[at]].id.clone()), now + STORY, turns),
                None => (None, now + QUIET * (0.7 + self.random.next() * 0.6), 0),
            };
        }
        let Some(teller) = at.map(|at| sofa[at]) else {
            return;
        };
        let (x, z) = (cast[teller].x, cast[teller].z);
        for &i in sofa.iter().filter(|&&i| i != teller) {
            cast[i].look = Some((x, z));
        }
        let far = |p: &(f32, f32)| (p.0 - x).hypot(p.1 - z);
        let others = cast.iter().enumerate().filter(|(i, _)| *i != teller);
        let nearest = others
            .map(|(_, p)| (p.x, p.z))
            .min_by(|a, b| far(a).total_cmp(&far(b)));
        cast[teller].look = nearest.filter(|p| far(p) < NEIGHBOUR);
        cast[teller].clip = "gossip";
    }
}
