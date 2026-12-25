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
/// A game for two: seconds from one to the next, how long it lasts, and how long the players may
/// take to get there.
const GAME: (f32, f32) = (25., 50.);
const PLAY: (f32, f32) = (30., 45.);
const ARRIVE: f32 = 30.;
/// The clips that two people play together.
pub const GAMES: [&str; 1] = ["pingpong"];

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

struct Game {
    players: [String; 2],
    until: f32,
    /// Both have been at the table.
    on: bool,
}
pub struct Pastimes {
    clock: f32,
    random: Seeded,
    /// Who stands at the board, if anyone, and until when.
    presenter: Option<(String, f32)>,
    next_walk: f32,
    game: Option<Game>,
    next_game: f32,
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
            game: None,
            next_game: GAME.0,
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
        let plays = |id: &String| self.game.as_ref().is_some_and(|g| g.players.contains(id));
        let ready = |id: &&String| self.clock - moved(id) > STAY && !plays(id);
        let ready = resting.iter().filter(ready);
        let ready: Vec<_> = ready.collect();
        // Of two picked by chance, the one who has been there longer.
        let mut pick = || (self.random.next() * ready.len() as f32) as usize;
        let (a, b) = (*ready.get(pick())?, *ready.get(pick())?);
        let id = if moved(b) < moved(a) { b } else { a }.clone();
        self.moved.insert(id.clone(), self.clock);
        Some(id)
    }
    /// Time for the next game.
    pub fn may_play(&self) -> bool {
        self.game.is_none() && self.clock >= self.next_game
    }
    /// Now and then two idle people who go and play a game. `ready` lists all who could.
    pub fn challenge(&mut self, ready: &[String]) -> Option<[String; 2]> {
        if !self.may_play() {
            return None;
        }
        let rested = |id: &&String| self.moved.get(*id).is_none_or(|at| self.clock - at >= STAY);
        let mut ready: Vec<_> = ready.iter().filter(rested).collect();
        if ready.len() < 2 {
            self.next_game = self.clock + GAME.0 / 5.;
            return None;
        }
        let mut pick =
            || ready.swap_remove((self.random.next() * ready.len() as f32) as usize % ready.len());
        let players = [pick().clone(), pick().clone()];
        self.game = Some(Game {
            players: players.clone(),
            until: self.clock + ARRIVE,
            on: false,
        });
        Some(players)
    }
    /// The players of a game that has just ended, or that never began. `together` tells whether
    /// two people stand at the table, opposite each other.
    pub fn finished(&mut self, together: impl Fn(&str, &str) -> bool) -> Option<[String; 2]> {
        let mut game = self.game.take()?;
        let on = together(&game.players[0], &game.players[1]);
        if on && !game.on {
            game.on = true;
            game.until = self.clock + self.between(PLAY);
        }
        if self.clock < game.until && (on || !game.on) {
            self.game = Some(game);
            return None;
        }
        self.next_game = self.clock + self.between(GAME);
        for id in &game.players {
            self.moved.insert(id.clone(), self.clock);
        }
        Some(game.players)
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

    #[::core::prelude::v1::test]
    fn a_game_starts_when_both_are_there_and_ends_for_both() {
        let mut pastimes = Pastimes::default();
        let ids: Vec<String> = ["a", "b", "c"].map(str::to_owned).into();
        let start = |pastimes: &mut Pastimes| {
            for _ in 0..2000 {
                pastimes.advance(0.1);
                if let Some(two) = pastimes.challenge(&ids) {
                    return two;
                }
            }
            panic!("nobody plays");
        };
        let last = |pastimes: &mut Pastimes, there: &dyn Fn(f32) -> bool| {
            let began = pastimes.clock;
            loop {
                pastimes.advance(0.1);
                let time = pastimes.clock - began;
                if let Some(two) = pastimes.finished(|_, _| there(time)) {
                    return (time, two);
                }
                let walks = pastimes.restless(&ids);
                let game = pastimes.game.as_ref().unwrap();
                assert!(walks.is_none_or(|id| !game.players.contains(&id)));
                assert!(time < 200.);
            }
        };
        pastimes.clock = 100.;
        assert_eq!(pastimes.challenge(&ids[..1]), None);
        let two = start(&mut pastimes);
        assert_ne!(two[0], two[1]);
        let (time, ended) = last(&mut pastimes, &|time| time > 10.);
        assert!(ended == two && (40.0..55.2).contains(&time), "{time}");
        // One is called away.
        start(&mut pastimes);
        let (time, _) = last(&mut pastimes, &|time| (10.0..15.).contains(&time));
        assert!((15.0..15.2).contains(&time), "{time}");
        // Nobody arrives.
        start(&mut pastimes);
        let (time, _) = last(&mut pastimes, &|_| false);
        assert!((30.0..30.2).contains(&time), "{time}");
    }
}
