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

/// What several people do together, all in time.
struct Together {
    clip: &'static str,
    people: (usize, usize),
    /// Seconds from one to the next.
    rest: (f32, f32),
    /// How long it lasts, in whole rounds of the clip.
    seconds: f32,
}
const TOGETHER: [Together; 5] = [
    Together {
        clip: "exercise",
        people: (3, 4),
        rest: (150., 240.),
        seconds: 32.,
    },
    Together {
        clip: "dance",
        people: (2, 3),
        rest: (70., 130.),
        seconds: 16.,
    },
    Together {
        clip: DUEL,
        people: (2, 2),
        rest: (50., 90.),
        seconds: 19.2,
    },
    Together {
        clip: PHOTO,
        people: (3, 4),
        rest: (180., 300.),
        seconds: 8.,
    },
    Together {
        clip: HUDDLE,
        people: (3, 3),
        rest: (200., 320.),
        seconds: 4.8,
    },
];
/// Two people play rock, paper, scissors.
const DUEL: &str = "rps";
/// Several people pose for a photo, soon after somebody's success at the latest. The camera goes
/// off twice.
const PHOTO: &str = "photo";
const PHOTO_AFTER: f32 = 6.;
const SHOTS: [f32; 2] = [2.4, 6.];
/// A team cheer with all hands in the middle, so many seconds after a meeting of so many people,
/// and the seconds for the steps into the ring and out of it.
const HUDDLE: &str = "huddle";
const HUDDLE_AFTER: f32 = 8.;
const MEETING: usize = 3;
const RING_STEP: f32 = 0.3;
/// Seconds for the step towards an opponent or into the picture.
const STEP_UP: f32 = 0.5;
/// Every second duel ends with a high five of so many seconds.
const FIVE: f32 = 2.;
pub const HIGH_FIVE: &str = "high_five";

/// The other one in a duel.
pub struct Opponent {
    pub id: String,
    /// Whether the one who asks is the first of the two.
    pub first: bool,
    /// How far they have stepped up to each other, from 0 to 1.
    pub near: f32,
    /// It has come to the high five.
    pub five: bool,
}
/// Several people around a point.
pub struct Circle<'a> {
    pub ids: &'a [String],
    /// How far they are in it, from 0 to 1.
    pub near: f32,
    /// Which way they walk: 1 in, -1 out, 0 not at all.
    pub way: f32,
}
/// Several people in front of a camera.
pub struct Photo<'a> {
    pub ids: &'a [String],
    /// How close they have moved up to each other, from 0 to 1.
    pub near: f32,
    /// Seconds since the camera went off, if it has.
    pub flash: Option<f32>,
}
struct Group {
    /// Index in `TOGETHER`.
    what: usize,
    ids: Vec<String>,
    /// Who plays the music, and stays there meanwhile.
    keep: Option<String>,
    from: f32,
    until: f32,
    on: bool,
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
    group: Option<Group>,
    next_group: [f32; 5],
    /// A meeting that is still going on.
    meeting: bool,
    /// Whether the last duel ended with a high five.
    fives: bool,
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
            group: None,
            meeting: false,
            next_group: TOGETHER.map(|t| t.rest.0 / 2.),
            fives: false,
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
        if talkers.len() >= MEETING {
            self.meeting = true;
        } else if talkers.is_empty() && std::mem::take(&mut self.meeting) {
            self.bring(HUDDLE, HUDDLE_AFTER);
        }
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
    /// Has something else to do than to change places.
    fn busy(&self, id: &str) -> bool {
        let plays = |g: &Game| g.players.iter().any(|p| p == id);
        let joins = |g: &Group| g.keep.as_deref() == Some(id) || g.ids.iter().any(|i| i == id);
        self.game.as_ref().is_some_and(plays) || self.group.as_ref().is_some_and(joins)
    }
    /// Those who have been at their place for a while and could go to another one, the longest
    /// first. `resting` lists all who have a station to go to and are not on their way.
    pub fn settled(&self, resting: &[String]) -> Vec<String> {
        let moved = |id: &String| self.moved.get(id).copied().unwrap_or(0.);
        let ready = |id: &&String| self.clock - moved(id) > STAY && !self.busy(id);
        let mut ready: Vec<_> = resting.iter().filter(ready).cloned().collect();
        ready.sort_by(|a, b| moved(a).total_cmp(&moved(b)));
        ready
    }
    /// Somebody goes to another place now.
    pub fn leaves(&mut self, id: &str) {
        self.moved.insert(id.to_owned(), self.clock);
    }
    /// Now and then one of those who have been at a place for a while: time for another one.
    /// `resting` lists all who have a station to go to and are not on their way.
    pub fn restless(&mut self, resting: &[String]) -> Option<String> {
        if self.clock < self.next_walk {
            return None;
        }
        self.next_walk = self.clock + self.between(WANDER);
        let ready = self.settled(resting);
        let moved = |id: &String| self.moved.get(id).copied().unwrap_or(0.);
        // Of two picked by chance, the one who has been there longer.
        let mut pick = || (self.random.next() * ready.len() as f32) as usize;
        let (a, b) = (ready.get(pick())?, ready.get(pick())?);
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
        let ready = ready.iter().filter(|id| !self.busy(id));
        let mut ready: Vec<_> = ready.filter(rested).collect();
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

    /// Several people are together, or it is time for it.
    pub fn may_gather(&self) -> bool {
        self.group.is_some() || self.next_group.iter().any(|at| self.clock >= *at)
    }
    /// Now and then several idle people for something to do together: the clip, who they are and
    /// how many it takes at least. Tell `gathered` who can come. `ready` lists the idle ones at
    /// rest, `player` makes music, and `able` tells who can do it.
    pub fn invite(
        &mut self,
        ready: &[String],
        player: Option<&str>,
        able: impl Fn(&str, &str) -> bool,
    ) -> Option<(&'static str, Vec<String>, usize)> {
        if self.group.is_some() {
            return None;
        }
        let player = player.filter(|id| !self.busy(id));
        // What has been due the longest comes first.
        let mut order: Vec<usize> = (0..TOGETHER.len()).collect();
        order.sort_by(|a, b| self.next_group[*a].total_cmp(&self.next_group[*b]));
        for what in order {
            let plan = &TOGETHER[what];
            if self.clock < self.next_group[what] {
                continue;
            }
            let free =
                |id: &&String| player != Some(id.as_str()) && !self.busy(id) && able(id, plan.clip);
            let mut ready: Vec<_> = ready.iter().filter(free).collect();
            // Some stay where they are, so that the sofa is not empty. There is no dancing
            // without music.
            let (least, most) = plan.people;
            let count = most.min(ready.len() * 3 / 5);
            let dance = plan.clip == "dance";
            if count < least || dance && player.is_none() {
                self.next_group[what] = self.clock + GAME.0 / 5.;
                continue;
            }
            let mut pick = || {
                let at = (self.random.next() * ready.len() as f32) as usize % ready.len();
                ready.swap_remove(at).clone()
            };
            let ids: Vec<String> = (0..count).map(|_| pick()).collect();
            self.group = Some(Group {
                what,
                ids: ids.clone(),
                keep: player.filter(|_| dance).map(str::to_owned),
                from: 0.,
                until: self.clock + ARRIVE,
                on: false,
            });
            return Some((plan.clip, ids, least));
        }
        None
    }
    /// Those of the invited who are on their way.
    pub fn gathered(&mut self, ids: Vec<String>) {
        if let Some(group) = &mut self.group {
            group.ids = ids;
        }
    }
    /// What somebody does in a group, once everybody is there. `idle` on the way into a ring.
    pub fn together(&self, id: &str) -> Option<&'static str> {
        let group = self.group.as_ref().filter(|g| g.on)?;
        let joins = group.ids.iter().any(|i| i == id);
        let five = self.opponent(id).is_some_and(|o| o.five);
        let clip = if five {
            HIGH_FIVE
        } else if self.circle().is_some_and(|c| c.way != 0.) {
            "idle"
        } else {
            TOGETHER[group.what].clip
        };
        joins.then_some(clip)
    }
    /// The one that somebody plays rock, paper, scissors with, once both are there.
    pub fn opponent(&self, id: &str) -> Option<Opponent> {
        let group = self.group.as_ref().filter(|g| g.on)?;
        let plan = &TOGETHER[group.what];
        let [a, b] = &group.ids[..] else { return None };
        if plan.clip != DUEL || a != id && b != id {
            return None;
        }
        let since = self.clock - group.from;
        let near = since.min(group.until - self.clock) / STEP_UP;
        Some(Opponent {
            id: if a == id { b } else { a }.clone(),
            first: a == id,
            near: near.clamp(0., 1.),
            five: since >= plan.seconds,
        })
    }
    /// The ring of a team cheer.
    pub fn circle(&self) -> Option<Circle<'_>> {
        let group = self.group.as_ref().filter(|g| g.on)?;
        if TOGETHER[group.what].clip != HUDDLE {
            return None;
        }
        let into = (self.clock - group.from) / RING_STEP;
        let out = (group.until - self.clock) / RING_STEP;
        Some(Circle {
            ids: &group.ids,
            near: into.min(out).clamp(0., 1.),
            way: match (into < 1., out < 1.) {
                (true, _) => 1.,
                (_, true) => -1.,
                _ => 0.,
            },
        })
    }
    /// The photo that is being taken.
    pub fn photo(&self) -> Option<Photo<'_>> {
        let group = self.group.as_ref().filter(|g| g.on)?;
        if TOGETHER[group.what].clip != PHOTO {
            return None;
        }
        let since = self.clock - group.from;
        let near = since.min(group.until - self.clock) / STEP_UP;
        let shot = SHOTS.iter().rev().find(|at| **at <= since);
        Some(Photo {
            ids: &group.ids,
            near: near.clamp(0., 1.),
            flash: shot.map(|at| since - at),
        })
    }
    /// Somebody celebrates, which is worth a photo.
    pub fn celebrate(&mut self) {
        self.bring(PHOTO, PHOTO_AFTER);
    }
    /// People do this together in so many seconds at the latest.
    fn bring(&mut self, clip: &str, seconds: f32) {
        let soon = self.clock + seconds;
        for (at, plan) in self.next_group.iter_mut().zip(&TOGETHER) {
            if plan.clip == clip {
                *at = at.min(soon);
            }
        }
    }
    /// The people who may go: those of a group that is over, and those who came too late. Whoever is called to work drops out before. `five`
    /// tells whether there is a high five.
    pub fn parted(
        &mut self,
        five: bool,
        idle: impl Fn(&str) -> bool,
        there: impl Fn(&str) -> bool,
    ) -> Vec<String> {
        let Some(mut group) = self.group.take() else {
            return vec![];
        };
        let plan = &TOGETHER[group.what];
        group.ids.retain(|id| idle(id));
        let enough = group.ids.len() >= plan.people.0;
        let (here, late): (Vec<_>, Vec<_>) = group.ids.iter().cloned().partition(|id| there(id));
        // Whoever has not got through after a while is not waited for.
        let waits = !late.is_empty() && self.clock < group.until;
        let begins = !group.on && here.len() >= plan.people.0 && !waits;
        if begins {
            group.on = true;
            group.ids = here;
            group.from = self.clock;
            group.until = self.clock + plan.seconds;
            if plan.clip == DUEL {
                self.fives = !self.fives;
                group.until += if self.fives && five { FIVE } else { 0. };
            }
            if plan.clip == HUDDLE {
                group.until += 2. * RING_STEP;
            }
        }
        if self.clock < group.until && enough {
            self.group = Some(group);
            return if begins { late } else { vec![] };
        }
        self.next_group[group.what] = self.clock + self.between(plan.rest);
        group.ids.iter().for_each(|id| self.leaves(id));
        group.ids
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
    fn groups_begin_together_and_only_dance_to_music() {
        let mut pastimes = Pastimes::default();
        let ids: Vec<String> = (0..8).map(|i| format!("p{i}")).collect();
        let mut seen = vec![];
        pastimes.clock = 200.;
        assert_eq!(pastimes.invite(&ids[..2], None, |_, _| true), None);
        for player in [None, Some("p0")] {
            for _ in 0..3000 {
                pastimes.advance(0.1);
                let Some((clip, who, least)) = pastimes.invite(&ids, player, |_, _| true) else {
                    continue;
                };
                assert!(least <= who.len() && !who.iter().any(|id| player == Some(id)));
                assert!(clip != "dance" || player.is_some());
                assert!(player.is_none() || pastimes.busy("p0") == (clip == "dance"));
                pastimes.gathered(who.clone());
                assert!(pastimes.parted(true, |_| true, |_| false).is_empty());
                assert_eq!(pastimes.together(&who[0]), None);
                let began = pastimes.clock;
                let left = loop {
                    pastimes.advance(0.1);
                    let left = pastimes.parted(true, |_| true, |_| true);
                    if !left.is_empty() {
                        break left;
                    }
                    let five = pastimes.opponent(&who[0]).is_some_and(|o| o.five);
                    let steps = pastimes.circle().is_some_and(|c| c.way != 0.);
                    let now = match (five, steps) {
                        (true, _) => "high_five",
                        (_, true) => "idle",
                        _ => clip,
                    };
                    assert!(who.iter().all(|id| pastimes.together(id) == Some(now)));
                    if let Some(other) = pastimes.opponent(&who[0]) {
                        assert!(clip == "rps" && other.id == who[1] && other.first);
                    }
                    assert!(!pastimes.settled(&ids).contains(&who[0]));
                };
                assert_eq!(left, who);
                let time = pastimes.clock - began;
                let near = |lasts: f32| (time - lasts).abs() < 0.3;
                assert!(match clip {
                    "dance" => near(16.),
                    // Every second time with a high five.
                    "rps" => near(19.2) || near(21.2),
                    "photo" => near(8.),
                    "huddle" => near(5.4),
                    _ => near(32.),
                });
                seen.push(clip);
            }
        }
        assert!(
            seen.contains(&"dance") && seen.contains(&"exercise"),
            "{seen:?}"
        );
        // Called to work: too few are left.
        pastimes.group = Some(super::Group {
            what: 0,
            ids: ids[..3].to_vec(),
            keep: None,
            from: 0.,
            until: pastimes.clock + 9.,
            on: true,
        });
        assert_eq!(
            pastimes.parted(true, |id| id != "p1", |_| true),
            ["p0", "p2"]
        );
        assert!(pastimes.group.is_none());
    }

    #[::core::prelude::v1::test]
    fn a_success_is_followed_by_a_photo_with_two_flashes() {
        let mut pastimes = Pastimes::default();
        let ids: Vec<String> = (0..7).map(|i| format!("p{i}")).collect();
        let only = |_: &str, clip: &str| clip == "photo";
        pastimes.clock = 20.;
        assert_eq!(pastimes.invite(&ids, None, only), None);
        pastimes.celebrate();
        pastimes.advance(5.9);
        assert_eq!(pastimes.invite(&ids, None, only), None);
        pastimes.advance(0.2);
        let (clip, who, _) = pastimes.invite(&ids, None, only).unwrap();
        assert!(clip == "photo" && who.len() == 4 && pastimes.photo().is_none());
        let (mut flashes, mut before) = (0, f32::MAX);
        while pastimes.parted(false, |_| true, |_| true).is_empty() {
            let photo = pastimes.photo().unwrap();
            assert_eq!(photo.ids, who);
            if let Some(since) = photo.flash {
                flashes += u32::from(since < before);
                before = since;
            }
            pastimes.advance(0.1);
        }
        assert!(flashes == 2 && pastimes.photo().is_none());
    }

    #[::core::prelude::v1::test]
    fn a_meeting_ends_with_a_cheer_that_does_not_wait_for_ever() {
        let mut pastimes = Pastimes::default();
        let ids: Vec<String> = (0..7).map(|i| format!("p{i}")).collect();
        let cheer = |_: &str, clip: &str| clip == "huddle";
        pastimes.appoint(&ids[..3], |_| true);
        pastimes.advance(20.);
        assert_eq!(pastimes.invite(&ids, None, cheer), None);
        pastimes.appoint(&[], |_| true);
        pastimes.advance(8.1);
        let (_, who, least) = pastimes.invite(&ids, None, cheer).unwrap();
        assert!(who.len() == 3 && least == 3);
        // One more than it takes, and that one is stuck.
        let mut four = who.clone();
        four.push("late".into());
        pastimes.gathered(four);
        let there = |id: &str| id != "late";
        pastimes.advance(29.);
        assert!(pastimes.parted(true, |_| true, there).is_empty());
        assert!(pastimes.circle().is_none());
        pastimes.advance(1.1);
        assert_eq!(pastimes.parted(true, |_| true, there), ["late"]);
        assert_eq!(pastimes.circle().unwrap().ids, who);
        let mut ways = vec![];
        while pastimes.parted(true, |_| true, there).is_empty() {
            let circle = pastimes.circle().unwrap();
            assert!(circle.way != 0. || circle.near == 1.);
            if ways.last() != Some(&circle.way) {
                ways.push(circle.way);
            }
            pastimes.advance(0.1);
        }
        assert_eq!(ways, [1., 0., -1.]);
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
