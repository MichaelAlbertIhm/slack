//! Who goes where without being told: idle people move between the sofa and the furniture that
//! does something, and one of those who talk at the table stands at the board. The other half of
//! `apps/dorka-web/src/world3d/social.ts` is `mingle.rs` in dorka-stage3d.
use dorka_stage3d::Seeded;
use std::collections::HashMap;

/// Somebody at the board speaks to at least this many others, for so many seconds.
const AUDIENCE: usize = 2;
const PRESENT: (f32, f32) = (50., 80.);
/// Seconds between two people who change their place, and how long everybody stays at least.
const WANDER: (f32, f32) = (9., 16.);
const STAY: f32 = 30.;

/// The stations that suit a state.
fn stations(motion: &str) -> &'static [&'static str] {
    match motion {
        "idle" => &[
            "play", "water", "music", "drink", "workout", "pet", "observe",
        ],
        "wait" => &["repair"],
        "inspect" => &["read"],
        _ => &[],
    }
}

pub struct Pastimes {
    clock: f32,
    random: Seeded,
    /// Who stands at the board, if anyone, and until when.
    presenter: Option<(String, f32)>,
    next_walk: f32,
    /// When somebody was sent to the present place.
    moved: HashMap<String, f32>,
}
impl Default for Pastimes {
    fn default() -> Self {
        Self {
            clock: 0.,
            random: Seeded::new("pastimes"),
            presenter: None,
            next_walk: WANDER.1,
            moved: HashMap::new(),
        }
    }
}
impl Pastimes {
    pub fn advance(&mut self, seconds: f32) {
        self.clock += seconds;
    }
    fn between(&mut self, (least, most): (f32, f32)) -> f32 {
        least + self.random.next() * (most - least)
    }
    /// The stations that somebody may go to. `can` tells which clips there are.
    pub fn uses(&self, id: &str, motion: &str, can: impl Fn(&str) -> bool) -> Vec<&'static str> {
        if motion == "talk" && self.presents(id) {
            return vec!["present"];
        }
        let all = stations(motion).iter().copied();
        all.filter(|clip| can(clip)).collect()
    }
    pub fn presents(&self, id: &str) -> bool {
        self.presenter.as_ref().is_some_and(|(who, _)| who == id)
    }
    /// Chooses who stands at the board from those who talk at the table.
    pub fn appoint(&mut self, talkers: &[String], can: impl Fn(&str) -> bool) {
        if talkers.len() <= AUDIENCE || !can("present") {
            self.presenter = None;
            return;
        }
        let now = self.presenter.as_ref();
        let at = now.and_then(|(who, _)| talkers.iter().position(|id| id == who));
        if at.is_some() && now.is_some_and(|(_, until)| self.clock < *until) {
            return;
        }
        let next = talkers[at.map_or(0, |at| (at + 1) % talkers.len())].clone();
        let until = self.clock + self.between(PRESENT);
        self.presenter = Some((next, until));
    }
    /// Now and then one of those who have been at a place for a while: time for another one.
    /// `resting` lists all who have a station to go to and are not on their way.
    pub fn restless(&mut self, resting: &[String]) -> Option<String> {
        if self.clock < self.next_walk {
            return None;
        }
        self.next_walk = self.clock + self.between(WANDER);
        let moved = |id: &String| self.moved.get(id).copied().unwrap_or(0.);
        let ready = resting.iter().filter(|id| self.clock - moved(id) > STAY);
        let ready: Vec<_> = ready.collect();
        // Of two picked by chance, the one who has been there longer.
        let mut pick = || (self.random.next() * ready.len() as f32) as usize;
        let (a, b) = (*ready.get(pick())?, *ready.get(pick())?);
        let id = if moved(b) < moved(a) { b } else { a }.clone();
        self.moved.insert(id.clone(), self.clock);
        Some(id)
    }
}

#[cfg(test)]
mod tests {
    use super::Pastimes;

    #[::core::prelude::v1::test]
    fn people_present_in_turn_and_wander_one_by_one() {
        let mut pastimes = Pastimes::default();
        let ids: Vec<String> = ["a", "b", "c"].map(str::to_owned).into();
        let (mut presented, mut walks) = (vec![], vec![]);
        for _ in 0..3000 {
            pastimes.advance(0.1);
            pastimes.appoint(&ids, |_| true);
            let now: Vec<_> = ids.iter().filter(|id| pastimes.presents(id)).collect();
            assert_eq!(now.len(), 1);
            assert_eq!(pastimes.uses(now[0], "talk", |_| true), ["present"]);
            if presented.last() != Some(now[0]) {
                presented.push(now[0].clone());
            }
            if let Some(id) = pastimes.restless(&ids) {
                walks.push((id, pastimes.clock));
            }
        }
        assert!((4..=7).contains(&presented.len()), "{presented:?}");
        assert!(walks.len() > 10, "{walks:?}");
        for (i, (id, at)) in walks.iter().enumerate() {
            let before = walks[..i].iter().rev().find(|(other, _)| other == id);
            assert!(before.is_none_or(|(_, then)| at - then > super::STAY));
        }
        // Two people talk at the table without the board, and nobody goes where a clip is missing.
        pastimes.appoint(&ids[..2], |_| true);
        assert!(!ids.iter().any(|id| pastimes.presents(id)));
        assert_eq!(pastimes.uses("a", "idle", |clip| clip == "pet"), ["pet"]);
        assert!(pastimes.uses("a", "work", |_| true).is_empty());
    }
}
