//! Grid routing with one shared movement clock, exclusive destinations and cell reservations.
//! `world3d/room/navigation.ts` is the same in TypeScript. Keep the two in step.
//! This is presentation state only: movement never submits or completes an LLM task.
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet, VecDeque};

/// Metres per grid cell, `cell_world_size` in the map.
const CELL: f32 = 1.6;
/// Seconds to cross one cell.
const STEP_SECONDS: f32 = 0.48;
#[cfg(test)]
const WALK_SPEED: f32 = CELL / STEP_SECONDS;

/// Metres from the middle of a sofa seat to the feet of whoever is about to sit down.
const SOFA_STEP: f32 = 0.75;

/// Workers per office that still leave room to walk. Extra workers go elsewhere.
const ROOM_CAPACITY: usize = 6;

/// Whoever cannot get past a parked worker walks up to it, but keeps this many cells free for
/// it to leave.
const APPROACH: usize = 2;

/// One in this many prefers the arcade machine or a station to a chair.
const USE_EVERY: u64 = 3;

/// Clips that belong to a place, see `use` in the map.
const USES: [&str; 11] = [
    "play", "read", "observe", "present", "drink", "water", "music", "repair", "workout", "pet",
    "pingpong",
];

/// Whoever has waited for this many rounds squeezes past the one in the way.
const PATIENCE: usize = 48;

/// Free floor where several people do something together, as columns and rows. In the corridor the
/// lanes on both sides stay free, and in the lounge nobody hides the sofa.
const FLOORS: [(&str, &[(usize, usize)]); 14] = [
    ("exercise", &[(18, 10), (20, 10), (22, 10), (24, 10)]),
    ("exercise", &[(7, 10), (9, 10), (11, 10), (13, 10)]),
    ("dance", &[(13, 16), (14, 15), (16, 15)]),
    // Across the view, so that both faces show.
    ("rps", &[(20, 10), (21, 9)]),
    ("rps", &[(8, 10), (9, 9)]),
    ("rps", &[(28, 10), (29, 9)]),
    ("rps", &[(2, 10), (3, 9)]),
    ("rps", &[(13, 16), (14, 15)]),
    // Two rows, with the back one between the heads of the front one.
    ("photo", &[(20, 10), (20, 9), (21, 9), (19, 10)]),
    ("photo", &[(9, 10), (9, 9), (10, 9), (8, 10)]),
    ("photo", &[(28, 10), (28, 9), (29, 9), (27, 10)]),
    // One on either side and one behind, open to the viewer.
    ("huddle", &[(20, 10), (20, 9), (21, 9)]),
    ("huddle", &[(9, 10), (9, 9), (10, 9)]),
    ("huddle", &[(28, 10), (28, 9), (29, 9)]),
];

/// Rounds after which even a crowd has arrived.
const LONGEST_WALK: usize = 400;

/// Where a worker should go. `seat` asks for a chair in the zone; without a free one the
/// worker gets a standing place. `uses` names the stations that would do as well.
pub struct Request {
    pub id: String,
    pub zone: String,
    pub seat: bool,
    pub uses: Vec<&'static str>,
}
/// Why somebody changes places without a new state: for a station, or back to a chair.
#[derive(Clone, Copy, PartialEq)]
enum Change {
    Use,
    Leave,
}
pub struct Actor {
    pub id: String,
    /// The cell before `cell`: the walk is drawn half a cell behind the grid.
    pub last: usize,
    pub cell: usize,
    pub next: usize,
    pub goal: usize,
    pub zone: String,
    pub waiting: bool,
    /// Rounds spent waiting on this walk.
    waited: usize,
    /// Heading of the chair or station that it is at.
    pub chair: Option<f32>,
    /// The figure sits, on a chair or on the floor. It must stand up before it can leave, see `rising`.
    pub seated: bool,
    /// A finished task is celebrated on the spot, before the walk.
    pub cheer: Cheer,
}
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum Cheer {
    /// Still has something to finish.
    #[default]
    Ahead,
    Now,
    Done,
}
impl Actor {
    /// Is drawn on its way from one cell to another.
    pub fn walking(&self) -> bool {
        self.last != self.cell || self.cell != self.next
    }
    /// Wants to be elsewhere, but still has to stand up or to celebrate.
    pub fn rising(&self) -> bool {
        (self.seated || self.cheer == Cheer::Now)
            && self.cell == self.next
            && self.cell != self.goal
    }
}

struct Seat {
    /// The only cell from which a sofa seat is entered, and to which it is left.
    front: Option<usize>,
    /// Not a chair, but a place to stand and do this.
    purpose: Option<&'static str>,
    /// In the list of stations, and not of seats.
    station: bool,
    /// A chair that would hide who stands here.
    clear: Option<usize>,
    /// The other side of a place for two. Nobody goes there alone, see `pair`.
    partner: Option<usize>,
    room: String,
    cell: usize,
    heading: f32,
}
pub struct Navigation {
    pub map: Value,
    pub actors: Vec<Actor>,
    width: usize,
    walkable: HashSet<usize>,
    spawn: Vec<usize>,
    /// Cells of every room.
    rooms: Vec<(String, HashSet<usize>)>,
    seats: Vec<Seat>,
    /// Every cell to stand on: no chairs, and nothing that can only be reached across a chair.
    open: Vec<usize>,
    /// The same for every room, in the order of `rooms`.
    standing: Vec<Vec<usize>>,
    pub phase: f32,
    rounds: usize,
    moves: usize,
    waits: usize,
    room: String,
    desired: HashMap<String, String>,
    overrides: HashMap<String, String>,
    sitters: HashSet<String>,
    uses: HashMap<String, Vec<&'static str>>,
    /// Workers who stepped aside for someone, and the cell they still want.
    aside: HashMap<String, usize>,
}

fn cells(list: &Value) -> Vec<usize> {
    let number = |v: &Value| v.as_u64().unwrap() as usize;
    list.as_array().unwrap().iter().map(number).collect()
}

impl Navigation {
    pub fn new() -> Self {
        let map: Value = serde_json::from_str(include_str!("../assets/office-world.json")).unwrap();
        let name = |v: &Value| v.as_str().unwrap().to_owned();
        let list = |key: &str| map[key].as_array().unwrap().iter();
        let places = list("seats").map(|s| (s, false));
        let places = places.chain(list("stations").map(|s| (s, true)));
        let seats = places.map(|(s, station)| Seat {
            room: name(&s["room"]),
            cell: s["cell"].as_u64().unwrap() as usize,
            front: s["front"].as_u64().map(|cell| cell as usize),
            heading: match s["facing"].as_str() {
                Some("E") => std::f32::consts::FRAC_PI_2,
                Some("N") => std::f32::consts::PI,
                Some("W") => -std::f32::consts::FRAC_PI_2,
                _ => 0.,
            },
            purpose: USES.into_iter().find(|name| s["use"] == *name),
            station,
            clear: s["clear"].as_u64().map(|cell| cell as usize),
            partner: s["partner"].as_u64().map(|cell| cell as usize),
        });
        let rooms = map["rooms"].as_array().unwrap().iter();
        let rooms: Vec<_> = rooms
            .map(|r| (name(&r["id"]), cells(&r["cells"])))
            .collect();
        let walkable = cells(&map["walkable"]);
        let mut nav = Self {
            width: map["columns"].as_u64().unwrap() as usize,
            spawn: cells(&map["spawn"]),
            seats: seats.collect(),
            rooms: vec![],
            open: vec![],
            standing: vec![],
            walkable: walkable.iter().copied().collect(),
            map,
            actors: vec![],
            phase: 0.,
            rounds: 0,
            moves: 0,
            waits: 0,
            room: String::new(),
            desired: HashMap::new(),
            overrides: HashMap::new(),
            sitters: HashSet::new(),
            uses: HashMap::new(),
            aside: HashMap::new(),
        };
        let reachable = |c: &usize| {
            nav.chair(*c).is_none() && nav.path(nav.spawn[0], *c, &HashSet::new()).is_some()
        };
        nav.open = walkable.into_iter().filter(reachable).collect();
        // Tall furniture would hide whoever stands there.
        let hidden = cells(&nav.map["hidden"]);
        for (id, cells) in rooms {
            let seen = |c: &usize| nav.open.contains(c) && !hidden.contains(c);
            let open = cells.iter().copied().filter(seen);
            nav.standing.push(open.collect());
            nav.rooms.push((id, cells.into_iter().collect()));
        }
        nav
    }
    /// Heading of whoever sits on this cell, if it has a chair.
    fn chair(&self, cell: usize) -> Option<f32> {
        self.seats
            .iter()
            .find(|s| s.cell == cell)
            .map(|s| s.heading)
    }
    /// Whether `other` is on a side of the seat at `cell` that has a backrest.
    fn behind(&self, cell: usize, other: usize) -> bool {
        let seat = self.seats.iter().find(|s| s.cell == cell);
        seat.and_then(|s| s.front).is_some_and(|f| f != other)
    }
    fn distance(&self, a: usize, b: usize) -> usize {
        (a % self.width).abs_diff(b % self.width) + (a / self.width).abs_diff(b / self.width)
    }

    /// Whether someone at one of the cells stands in front of the other, as the camera looks
    /// along the diagonal.
    fn covers(&self, a: usize, b: usize) -> bool {
        let place = |c: usize| ((c % self.width) as i32, (c / self.width) as i32);
        let ((ax, ay), (bx, by)) = (place(a), place(b));
        let (dx, dy) = (ax - bx, ay - by);
        (dx - dy).abs() <= 1 && (dx + dy).abs() <= 3
    }

    pub fn sync(&mut self, room: &str, requests: &[Request]) {
        if self.room != room {
            self.actors.clear();
            self.desired.clear();
            self.overrides.clear();
            self.sitters.clear();
            self.uses.clear();
            self.aside.clear();
            self.phase = 0.;
            self.room = room.into();
        }
        let opening = self.actors.is_empty();
        let known = |id: &str| requests.iter().any(|r| r.id == id);
        self.actors.retain(|a| known(&a.id));
        self.sitters.retain(|id| known(id));
        self.uses.retain(|id, _| known(id));
        for saved in [&mut self.desired, &mut self.overrides] {
            saved.retain(|id, _| known(id));
        }
        self.aside.retain(|id, _| known(id));
        for Request {
            id,
            zone,
            seat,
            uses,
        } in requests
        {
            if self.desired.get(id).is_some_and(|old| old != zone) {
                self.overrides.remove(id);
            }
            self.desired.insert(id.clone(), zone.clone());
            if !self.actors.iter().any(|a| &a.id == id) {
                let occupied: HashSet<usize> =
                    self.actors.iter().flat_map(|a| [a.cell, a.next]).collect();
                let offset = self.actors.len() * 17 % self.spawn.len();
                if let Some(&cell) = self
                    .spawn
                    .iter()
                    .cycle()
                    .skip(offset)
                    .take(self.spawn.len())
                    .find(|c| !occupied.contains(c))
                {
                    self.actors.push(Actor {
                        id: id.clone(),
                        last: cell,
                        cell,
                        next: cell,
                        goal: cell,
                        zone: String::new(),
                        waiting: false,
                        waited: 0,
                        chair: None,
                        seated: false,
                        cheer: Cheer::Done,
                    });
                }
            }
            let zone = self.overrides.get(id).unwrap_or(zone).clone();
            let mut changed = if *seat {
                self.sitters.insert(id.clone())
            } else {
                self.sitters.remove(id)
            };
            changed |= self
                .uses
                .insert(id.clone(), uses.clone())
                .unwrap_or_default()
                != *uses;
            if self
                .actors
                .iter()
                .any(|a| &a.id == id && (a.zone != zone || changed))
            {
                self.set_goal(id, &zone, None);
            }
        }
        // The view opens on people at work. They walk only when something changes.
        if opening {
            self.settle();
        }
    }
    /// Tells whether a worker's task is finished. `shown` is false while nobody would see the
    /// celebration. Whoever is new here has celebrated before.
    pub fn finish(&mut self, id: &str, finished: bool, shown: bool) {
        if let Some(a) = self.actors.iter_mut().find(|a| a.id == id) {
            a.cheer = match (finished, a.cheer) {
                (false, _) => Cheer::Ahead,
                (true, Cheer::Ahead) if shown => Cheer::Now,
                (true, Cheer::Ahead) => Cheer::Done,
                (true, cheer) => cheer,
            };
        }
    }
    /// Everyone arrives at once, without the walk.
    pub fn settle(&mut self) {
        for _ in 0..LONGEST_WALK {
            let still = |a: &Actor| !a.walking() && (a.cell == a.goal || a.rising());
            if self.actors.iter().all(still) {
                break;
            }
            self.phase = 1.;
            self.tick(0.);
        }
    }

    fn set_goal(&mut self, id: &str, zone: &str, change: Option<Change>) {
        let Some(index) = self.actors.iter().position(|a| a.id == id) else {
            return;
        };
        if !self.rooms.iter().any(|(id, _)| id == zone) {
            return;
        }
        self.aside.remove(id);
        let others = self.actors.iter().filter(|a| a.id != id);
        let used: HashSet<usize> = others.map(|a| a.goal).collect();
        let hash = id
            .bytes()
            .fold(0u64, |a, b| a.wrapping_mul(31).wrapping_add(u64::from(b)));
        let taken = self.seats.iter().filter(|s| used.contains(&s.cell));
        let kept: Vec<_> = taken.filter_map(|s| s.clear).collect();
        let sits = self.sitters.contains(id);
        let uses = self.uses.get(id).map_or(&[][..], Vec::as_slice);
        let suits = |s: &&Seat| {
            let wanted = if s.station {
                s.partner.is_none() && s.purpose.is_some_and(|p| uses.contains(&p))
            } else {
                sits && s.room == zone && !kept.contains(&s.cell)
            };
            wanted && !used.contains(&s.cell)
        };
        let free: Vec<&Seat> = self.seats.iter().filter(suits).collect();
        let chair = free.iter().find(|s| s.purpose.is_none()).copied();
        let (here, elsewhere): (Vec<&Seat>, Vec<&Seat>) = free
            .iter()
            .filter(|s| s.purpose.is_some())
            .partition(|s| s.room == zone);
        let turn = hash.wrapping_add((self.rounds >> 6) as u64);
        let some = |list: &[&'_ Seat]| {
            let at = (turn / USE_EVERY) as usize % list.len().max(1);
            list.get(at).map(|s| s.cell)
        };
        let chair = chair.map(|s| s.cell);
        // Chairs come first. Now and then someone prefers something else to do. Stations in
        // other rooms are for when this one is full, or for a change.
        let place = match change {
            Some(Change::Use) => some(&[here, elsewhere].concat()),
            Some(Change::Leave) => chair,
            None => chair
                .filter(|_| turn % USE_EVERY != 0)
                .or_else(|| some(&here))
                .or(chair)
                .or_else(|| elsewhere.first().map(|s| s.cell)),
        };
        if let Some(cell) = place {
            self.actors[index].goal = cell;
            self.actors[index].zone = zone.into();
            let clear = self.seats.iter().find(|s| s.cell == cell);
            let hides = |a: &&Actor| clear.and_then(|s| s.clear) == Some(a.goal);
            if let Some(other) = self.actors.iter().find(hides) {
                let (id, zone) = (other.id.clone(), other.zone.clone());
                self.set_goal(&id, &zone, None);
            }
            return;
        }
        // Nothing else to do, so stay.
        if change == Some(Change::Use) || change == Some(Change::Leave) && sits {
            return;
        }
        // Extra workers use the least occupied office instead of filling doorways or
        // trapping peers.
        let mut rooms: Vec<(bool, usize, usize)> = self
            .rooms
            .iter()
            .enumerate()
            .map(|(i, (id, cells))| (id != zone, cells.intersection(&used).count(), i))
            .filter(|(_, count, _)| *count < ROOM_CAPACITY)
            .collect();
        rooms.sort();
        let from = self.actors[index].next;
        for (_, _, room) in rooms {
            // Whoever is already in the room takes the nearest place; arrivals spread out by
            // their id.
            let mut choices = self.standing[room].clone();
            let here = self.rooms[room].1.contains(&from);
            if here {
                let steps = |c: usize| self.path(from, c, &HashSet::new()).map(|p| p.len());
                choices.sort_by_cached_key(|&c| (steps(c).unwrap_or(usize::MAX), c));
            }
            let offset = if here {
                0
            } else {
                (hash % choices.len() as u64) as usize
            };
            let order = choices[offset..].iter().chain(&choices[..offset]).copied();
            let mut free = order.filter(|&c| used.iter().all(|&g| self.distance(c, g) >= 2));
            // A few more steps are worth it when nobody hides behind anybody.
            let clear = |&c: &usize| !used.iter().any(|&g| self.covers(c, g));
            let goal = free.clone().find(clear).or_else(|| free.next());
            if let Some(goal) = goal {
                self.actors[index].goal = goal;
                self.actors[index].zone = zone.into();
                return;
            }
        }
    }

    pub fn move_to(&mut self, id: &str, zone: &str) {
        self.overrides.insert(id.into(), zone.into());
        self.set_goal(id, zone, None);
    }

    /// At the goal, with the last step done.
    pub fn rests(&self, a: &Actor) -> bool {
        a.cell == a.goal && !a.walking() && !self.aside.contains_key(&a.id)
    }
    pub fn has_stations(&self, id: &str) -> bool {
        self.uses.get(id).is_some_and(|uses| !uses.is_empty())
    }
    /// Sends somebody who has had enough of a chair to a station, or back. False if there is
    /// nowhere else to go.
    pub fn wander(&mut self, id: &str) -> bool {
        let Some(i) = self.actors.iter().position(|a| a.id == id) else {
            return false;
        };
        let a = &self.actors[i];
        let goal = a.goal;
        if self.rests(a) {
            let change = if self.purpose(a).is_some() {
                Change::Leave
            } else {
                Change::Use
            };
            let zone = a.zone.clone();
            self.set_goal(id, &zone, Some(change));
        }
        self.actors[i].goal != goal
    }

    /// Two people change places, when everything there is to do is taken. False if one of the
    /// places does not suit the other.
    pub fn trade(&mut self, first: &str, second: &str) -> bool {
        let find = |id: &str| {
            let here = |a: &Actor| a.id == id && self.rests(a);
            self.actors.iter().position(here)
        };
        let (Some(a), Some(b)) = (find(first), find(second)) else {
            return false;
        };
        let place = |cell: usize| self.seats.iter().find(|s| s.cell == cell);
        let purpose = |i: usize| place(self.actors[i].cell).and_then(|s| s.purpose);
        let suits = |i: usize, cell: usize| {
            let Actor { id, zone, .. } = &self.actors[i];
            // When a room is full some already stand in another one, and there may be somebody
            // else as well.
            place(cell).is_none_or(|s| match s.purpose {
                _ if s.partner.is_some() => false,
                Some(purpose) => self.uses.get(id).is_some_and(|u| u.contains(&purpose)),
                None => s.room == *zone && self.sitters.contains(id),
            })
        };
        let (one, other) = (self.actors[a].cell, self.actors[b].cell);
        if a == b || purpose(a) == purpose(b) || !suits(a, other) || !suits(b, one) {
            return false;
        }
        for (i, goal) in [(a, other), (b, one)] {
            self.actors[i].goal = goal;
            self.aside.remove(&self.actors[i].id);
        }
        true
    }

    /// Sends people to the floor for `clip`, each to the nearest place. Returns those who found
    /// one: nobody if there is no room for `least`.
    pub fn gather(&mut self, ids: &[String], clip: &str, least: usize) -> Vec<String> {
        let floors: Vec<_> = FLOORS.iter().filter(|(name, _)| *name == clip).collect();
        // Another place every time.
        let start = self.rounds % floors.len().max(1);
        for (_, floor) in floors.iter().cycle().skip(start).take(floors.len()) {
            let floor = floor.iter().map(|(x, y)| y * self.width + x);
            let others = || self.actors.iter().filter(|a| !ids.contains(&a.id));
            let taken = |c: usize| others().any(|a| a.goal == c);
            let open = |c: &usize| self.walkable.contains(c) && self.chair(*c).is_none();
            let mut free: Vec<usize> = floor.filter(|c| open(c) && !taken(*c)).collect();
            let mut plan = vec![];
            // Whoever already stands there stays.
            let there = |id: &&String| {
                let goal = self.actors.iter().find(|a| a.id == **id).map(|a| a.goal);
                !goal.is_some_and(|goal| free.contains(&goal))
            };
            let mut order: Vec<_> = ids.iter().collect();
            order.sort_by_key(there);
            for id in order {
                let Some(i) = self.actors.iter().position(|a| a.id == *id) else {
                    continue;
                };
                let far = |&c: &usize| {
                    let path = self.path(self.actors[i].next, c, &HashSet::new());
                    path.map(|p| (p.len(), c))
                };
                if let Some((_, cell)) = free.iter().filter_map(far).min() {
                    free.retain(|&c| c != cell);
                    plan.push((i, cell));
                }
            }
            if plan.len() >= least {
                for &(i, cell) in &plan {
                    self.actors[i].goal = cell;
                    self.aside.remove(&self.actors[i].id);
                }
                let ids = plan.iter().map(|&(i, _)| self.actors[i].id.clone());
                return ids.collect();
            }
        }
        vec![]
    }
    /// Sends somebody who stands anywhere back to a place of their own.
    pub fn dismiss(&mut self, id: &str) {
        let actor = self.actors.iter().find(|a| a.id == id);
        if let Some(zone) = actor.map(|a| a.zone.clone()) {
            self.set_goal(id, &zone, None);
        }
    }

    /// Sends two people to a place that takes both, such as a table for a game. False if there is
    /// no free one.
    pub fn pair(&mut self, first: &str, second: &str) -> bool {
        let find = |id: &str| self.actors.iter().position(|a| a.id == id);
        let (Some(a), Some(b)) = (find(first), find(second)) else {
            return false;
        };
        let taken = |cell: usize| self.actors.iter().any(|a| a.goal == cell);
        let mut sides = self.seats.iter().filter_map(|s| Some((s.cell, s.partner?)));
        let side = sides.find(|&(one, other)| !taken(one) && !taken(other));
        let Some((one, other)) = side.filter(|_| a != b) else {
            return false;
        };
        // The nearer side for the first one, and no walk around the other.
        let far = |i: usize, cell: usize| {
            let path = self.path(self.actors[i].next, cell, &HashSet::new());
            path.map(|p| p.len())
        };
        let both = |x: Option<usize>, y: Option<usize>| Some(x? + y?);
        let ahead = both(far(a, one), far(b, other));
        let across = both(far(a, other), far(b, one));
        let straight = match (ahead, across) {
            (None, None) => return false,
            (Some(ahead), Some(across)) => ahead <= across,
            (ahead, _) => ahead.is_some(),
        };
        let goals = if straight { (one, other) } else { (other, one) };
        for (i, goal) in [(a, goals.0), (b, goals.1)] {
            self.actors[i].goal = goal;
            self.aside.remove(&self.actors[i].id);
        }
        true
    }
    /// Sends somebody away from a place for two.
    pub fn part(&mut self, id: &str) {
        let actor = self.actors.iter().find(|a| a.id == id);
        let actor = actor.filter(|a| self.partner_of(a).is_some());
        if let Some(zone) = actor.map(|a| a.zone.clone()) {
            self.set_goal(id, &zone, None);
        }
    }
    /// Who stands at the other side of a place for two, once both are there.
    pub fn opposite(&self, actor: &Actor) -> Option<&Actor> {
        let cell = self.partner_of(actor).filter(|_| self.rests(actor))?;
        self.actors.iter().find(|a| a.cell == cell && self.rests(a))
    }
    fn partner_of(&self, actor: &Actor) -> Option<usize> {
        self.seats.iter().find(|s| s.cell == actor.goal)?.partner
    }

    fn neighbors(&self, cell: usize) -> Vec<usize> {
        let width = self.width;
        let mut result = Vec::with_capacity(4);
        if cell % width > 0 {
            result.push(cell - 1)
        }
        if cell % width + 1 < width {
            result.push(cell + 1)
        }
        if cell >= width {
            result.push(cell - width)
        }
        result.push(cell + width);
        result
            .into_iter()
            .filter(|c| self.walkable.contains(c))
            .collect()
    }

    // Unit-weight grid BFS is a shortest-path search; neighbors never cut corners.
    // A chair is entered only to sit on it, never crossed.
    fn route(&self, start: usize, goal: usize, blocked: &HashSet<usize>) -> Option<usize> {
        self.path(start, goal, blocked)
            .map(|p| p.first().copied().unwrap_or(start))
    }

    fn path(&self, start: usize, goal: usize, blocked: &HashSet<usize>) -> Option<Vec<usize>> {
        if start == goal {
            return Some(vec![]);
        }
        let mut queue = VecDeque::from([start]);
        let mut parent = HashMap::from([(start, start)]);
        while let Some(cell) = queue.pop_front() {
            for next in self.neighbors(cell) {
                let across = next != goal && self.chair(next).is_some();
                // Nobody climbs over the back of the sofa.
                let climbs = self.behind(cell, next) || self.behind(next, cell);
                if blocked.contains(&next) || parent.contains_key(&next) || across || climbs {
                    continue;
                }
                parent.insert(next, cell);
                if next == goal {
                    let mut step = next;
                    let mut path = vec![step];
                    while parent[&step] != start {
                        step = parent[&step];
                        path.push(step);
                    }
                    path.reverse();
                    return Some(path);
                }
                queue.push_back(next);
            }
        }
        None
    }

    pub fn tick(&mut self, seconds: f32) {
        self.phase += (seconds.max(0.).min(0.2)) / STEP_SECONDS;
        if self.phase < 1. {
            return;
        }
        self.phase = 0.;
        self.rounds += 1;
        for a in &mut self.actors {
            (a.last, a.cell) = (a.cell, a.next);
        }
        // Whoever is left alone at a place for two goes as well.
        for i in 0..self.actors.len() {
            let a = &self.actors[i];
            let other = self.partner_of(a);
            if other.is_some_and(|cell| !self.actors.iter().any(|b| b.goal == cell)) {
                let id = a.id.clone();
                self.part(&id);
            }
        }
        let occupied: HashSet<usize> = self.actors.iter().map(|a| a.cell).collect();
        let mut reserved = HashSet::new();
        let past = self.squeeze();
        for (order, &(i, next)) in past.iter().enumerate() {
            let a = &mut self.actors[i];
            if order > 0 {
                // Lets the other one get away first.
                a.waited = 0;
            }
            (a.next, a.waiting, a.chair) = (next, false, None);
            reserved.insert(next);
            self.moves += 1;
        }
        let n = self.actors.len();
        for offset in 0..n {
            let i = (offset + self.rounds) % n;
            if past.iter().any(|&(other, _)| other == i) {
                continue;
            }
            let a = &self.actors[i];
            let mut blocked = occupied.clone();
            blocked.remove(&a.cell);
            blocked.extend(&reserved);
            // Destination claims prohibit shared cells; occupied start cells prohibit swaps
            // and enforce a whole-cell following gap throughout interpolated movement.
            let next = if a.rising() {
                a.cell
            } else {
                self.route(a.cell, a.goal, &blocked)
                    .or_else(|| self.approach(a, &occupied, &reserved))
                    .unwrap_or(a.cell)
            };
            reserved.insert(next);
            let chair = self.chair(next);
            let a = &mut self.actors[i];
            a.waiting = next == a.cell && a.cell != a.goal && !a.rising();
            if a.waiting {
                self.waits += 1;
                a.waited += 1;
            } else if a.cell == a.goal {
                a.waited = 0;
            }
            if next != a.cell {
                self.moves += 1
            }
            a.next = next;
            a.chair = chair.filter(|_| !a.walking());
        }
        if self.rounds % 8 == 0 {
            let arrived = |id: &String| {
                let there = |a: &Actor| &a.id == id && a.cell == a.goal && a.next == a.goal;
                self.actors.iter().any(there)
            };
            let back: Vec<_> = self
                .aside
                .iter()
                .filter(|(id, _)| arrived(id))
                .map(|(id, goal)| (id.clone(), *goal))
                .collect();
            for (id, goal) in back {
                self.aside.remove(&id);
                let free = self.actors.iter().all(|a| a.goal != goal);
                let actor = self.actors.iter_mut().find(|a| a.id == id);
                let Some(a) = actor else { continue };
                if free {
                    a.goal = goal;
                } else {
                    let zone = a.zone.clone();
                    self.set_goal(&id, &zone, None);
                }
            }
            self.clear_parked_blocker();
        }
    }

    /// Whoever has waited longest, if that is too long, takes the next step in any case, and
    /// changes places with the one who stands there. So no crowd is stuck for good. Returns who
    /// goes to which cell.
    fn squeeze(&self) -> Vec<(usize, usize)> {
        let late = |a: &&Actor| a.waited >= PATIENCE && a.cell != a.goal && !a.rising();
        let Some(a) = self.actors.iter().filter(late).max_by_key(|a| a.waited) else {
            return vec![];
        };
        let Some(step) = self.route(a.cell, a.goal, &HashSet::new()) else {
            return vec![];
        };
        let at = |cell: usize| self.actors.iter().position(|a| a.cell == cell);
        let other = at(step);
        let busy = |b: &Actor| b.seated || b.cheer == Cheer::Now || b.chair.is_some();
        if other.is_some_and(|i| busy(&self.actors[i])) {
            return vec![];
        }
        let first = at(a.cell).map(|i| (i, step));
        first
            .into_iter()
            .chain(other.map(|i| (i, a.cell)))
            .collect()
    }

    /// The next cell for someone who is shut in or out by people further along: no reason to
    /// stand still until they have moved.
    fn approach(
        &self,
        actor: &Actor,
        occupied: &HashSet<usize>,
        reserved: &HashSet<usize>,
    ) -> Option<usize> {
        let path = self.path(actor.cell, actor.goal, &HashSet::new())?;
        let taken = |c: &usize| occupied.contains(c) || reserved.contains(c);
        if path.iter().take(APPROACH + 1).any(taken) {
            return None;
        }
        path.first().copied()
    }

    fn room_of(&self, cell: usize) -> Option<usize> {
        self.rooms
            .iter()
            .position(|(_, cells)| cells.contains(&cell))
    }
    /// The free cell nearest to a worker that it can reach, off the `needed` ones.
    fn retreat(&self, index: usize, cells: &[usize], needed: &HashSet<usize>) -> Option<usize> {
        let from = self.actors[index].cell;
        let others = self.actors.iter().enumerate().filter(|(i, _)| *i != index);
        let used: HashSet<usize> = others.flat_map(|(_, a)| [a.cell, a.next, a.goal]).collect();
        let free = |c: &usize| !used.contains(c) && !needed.contains(c) && *c != from;
        let mut choices: Vec<usize> = cells.iter().copied().filter(free).collect();
        choices.sort_by_key(|&c| self.distance(c, from));
        choices
            .into_iter()
            .find(|&c| self.path(from, c, &used).is_some())
    }

    fn clear_parked_blocker(&mut self) {
        // Those who have arrived will not move by themselves.
        let there = self
            .actors
            .iter()
            .filter(|a| a.cell == a.goal && a.next == a.goal);
        let parked: HashSet<usize> = there.map(|a| a.cell).collect();
        let shut = |a: &Actor| {
            a.cell != a.goal && !a.rising() && self.path(a.cell, a.goal, &parked).is_none()
        };
        let waiting: Vec<usize> = (0..self.actors.len())
            .filter(|&i| self.actors[i].waiting || shut(&self.actors[i]))
            .collect();
        // Arrival means reaching a free spot in the requested office, not a fixed one.
        // Prefer a reachable nearby spot when other workers occupy its aisle.
        for &index in &waiting {
            let waiter = &self.actors[index];
            // Nobody gives up a chair: whoever stands in front of it moves instead.
            if self.chair(waiter.goal).is_some() {
                continue;
            }
            let Some(room) = self.room_of(waiter.goal) else {
                continue;
            };
            let others = || self.actors.iter().filter(|a| a.id != waiter.id);
            let used: HashSet<usize> = others().map(|a| a.goal).collect();
            let occupied: HashSet<usize> = others().flat_map(|a| [a.cell, a.next]).collect();
            let choice = self.standing[room]
                .iter()
                .filter(|c| !used.contains(c))
                .filter_map(|&c| self.path(waiter.cell, c, &occupied).map(|p| (p.len(), c)))
                .min();
            if let Some((_, goal)) = choice {
                self.actors[index].goal = goal;
                return;
            }
        }
        // Nobody is sent onto a cell that another waiting worker needs, and every worker gets
        // a turn to be helped first.
        let turn = self.rounds / 8 % waiting.len().max(1);
        let route = |&index: &usize| {
            let a = &self.actors[index];
            let path = self.path(a.cell, a.goal, &HashSet::new());
            (index, path.unwrap_or_default())
        };
        let (late, early) = waiting.split_at(turn);
        let routes: Vec<_> = early.iter().chain(late).map(route).collect();
        let needed: HashSet<usize> = routes.iter().flat_map(|(_, path)| path).copied().collect();
        for (_, path) in &routes {
            // Nearest first: a parked worker further along may have nowhere to go.
            for &cell in path {
                let parked = |a: &Actor| a.cell == cell && a.cell == a.goal;
                let (Some(blocker), Some(room)) =
                    (self.actors.iter().position(parked), self.room_of(cell))
                else {
                    continue;
                };
                // A packed room can seal itself off, so other rooms are the last resort.
                let goal = self
                    .retreat(blocker, &self.standing[room], &needed)
                    .or_else(|| self.retreat(blocker, &self.standing.concat(), &needed));
                if let Some(goal) = goal {
                    self.actors[blocker].goal = goal;
                    return;
                }
            }
        }
        // Two waiting workers can stand in each other's way. One steps aside and sets out
        // again afterwards.
        for (index, path) in &routes {
            let on_path = |&&i: &&usize| i != *index && path.contains(&self.actors[i].cell);
            let Some(&blocker) = waiting.iter().find(on_path) else {
                continue;
            };
            if let Some(goal) = self.retreat(blocker, &self.open, &needed) {
                let a = &mut self.actors[blocker];
                let wanted = std::mem::replace(&mut a.goal, goal);
                // Who steps aside twice still wants the first place.
                self.aside.entry(a.id.clone()).or_insert(wanted);
                return;
            }
        }
    }

    /// The room that a worker stands in.
    pub fn whereabouts(&self, a: &Actor) -> Option<&str> {
        self.room_of(a.cell).map(|i| self.rooms[i].0.as_str())
    }

    /// Metres on the floor, with the grid centre as the origin.
    pub fn ground(&self, a: &Actor) -> (f32, f32) {
        // From the middle of the last step to the middle of the next one, bent over the cell
        // between them: corners come out round, and people gather speed and slow down.
        let [last, at, next] = [a.last, a.cell, a.next].map(|c| self.cell_centre(c));
        let f = self.phase.min(1.);
        let g = 1. - f;
        let bend = |a: f32, b: f32, c: f32| b + (a - b) * g * g / 2. + (c - b) * f * f / 2.;
        (bend(last.0, at.0, next.0), bend(last.1, at.1, next.1))
    }

    /// Where the feet are, and the middle of the sofa seat that the worker is on or next to.
    /// A sofa is sat on from the front: the walk ends there and does not go through the cushion.
    pub fn footing(&self, a: &Actor) -> ((f32, f32), Option<(f32, f32)>) {
        let (x, z) = self.ground(a);
        let sofa = |s: &&Seat| s.front.is_some() && [a.last, a.cell, a.next].contains(&s.cell);
        let Some(seat) = self.seats.iter().find(sofa) else {
            return ((x, z), None);
        };
        let middle = self.cell_centre(seat.cell);
        let (ahead_x, ahead_z) = seat.heading.sin_cos();
        let past = (x - middle.0) * ahead_x + (z - middle.1) * ahead_z;
        let short = (SOFA_STEP - past).max(0.);
        ((x + ahead_x * short, z + ahead_z * short), Some(middle))
    }
    /// The clip that belongs to the station or the arcade machine where the worker stands.
    pub fn purpose(&self, a: &Actor) -> Option<&'static str> {
        let here = self.seats.iter().find(|s| s.cell == a.cell);
        a.chair.and(here).and_then(|s| s.purpose)
    }

    /// Turn about the vertical axis of a walking actor and its metres a second. 0 faces the
    /// front of the deck.
    pub fn motion(&self, a: &Actor) -> Option<(f32, f32)> {
        let [last, at, next] = [a.last, a.cell, a.next].map(|c| self.cell_centre(c));
        let f = self.phase.min(1.);
        let rate = |a: f32, b: f32, c: f32| (b - a) * (1. - f) + (c - b) * f;
        let (x, z) = (rate(last.0, at.0, next.0), rate(last.1, at.1, next.1));
        let pace = x.hypot(z);
        // At the very start and end of a walk there is no speed to tell the way.
        let (x, z) = if pace > 0.01 {
            (x, z)
        } else {
            (next.0 - last.0, next.1 - last.1)
        };
        a.walking().then(|| (x.atan2(z), pace / STEP_SECONDS))
    }

    /// The middle of a room on the floor.
    pub fn room_centre(&self, id: &str) -> Option<(f32, f32)> {
        let (_, cells) = self.rooms.iter().find(|(room, _)| room == id)?;
        let centres = || cells.iter().map(|&c| self.cell_centre(c));
        let middle = |axis: fn((f32, f32)) -> f32| {
            let low = centres().map(axis).fold(f32::MAX, f32::min);
            let high = centres().map(axis).fold(f32::MIN, f32::max);
            (low + high) / 2.
        };
        Some((middle(|c| c.0), middle(|c| c.1)))
    }
    /// Above the rear wall of a room, for its name.
    pub fn label_point(&self, room: &Value) -> (f32, f32) {
        let columns = self.map["columns"].as_u64().unwrap() as usize;
        let cells = room["cells"].as_array().unwrap();
        let cells: Vec<_> = cells.iter().map(|v| v.as_u64().unwrap() as usize).collect();
        let row = cells.iter().map(|c| c / columns).min().unwrap();
        let left = cells.iter().map(|c| c % columns).min().unwrap();
        let right = cells.iter().map(|c| c % columns).max().unwrap();
        let (a, b) = (
            self.cell_centre(row * columns + left),
            self.cell_centre(row * columns + right),
        );
        ((a.0 + b.0) / 2., a.1 - CELL / 2.)
    }

    /// The lights and the chevrons in the floor along the main corridor, as in `room/shell.ts`.
    pub fn guide_lights(&self) -> Vec<(f32, f32)> {
        let columns = self.map["columns"].as_u64().unwrap() as usize;
        let doors = self.map["doors"].as_array().unwrap();
        let mut lights = vec![];
        // The row, the doors beside it, and how far the lights are from the middle of the row.
        for (row, beside, off) in [(8, 8, 0.12), (11, 12, -0.12)] {
            for x in 1..columns - 1 {
                let door = doors.contains(&json!(beside * columns + x));
                if !door && ![10, 11, 20, 21].contains(&x) {
                    let (x, z) = self.cell_centre(row * columns + x);
                    lights.push((x, z + CELL / 2. + off));
                }
            }
        }
        // The chevrons in the lane, but not under the emblem, the planters and the grilles.
        let lane = self.cell_centre(10 * columns).1;
        for i in 0..=28 {
            let x = i as f32 * CELL - 22.4;
            if x.abs() >= 3. && (x.abs() - 16.).abs() >= 3. && (x.abs() - 10.4).abs() >= 1.5 {
                lights.extend([(x, lane - 0.75), (x, lane + 0.75)]);
            }
        }
        lights
    }
    fn cell_centre(&self, cell: usize) -> (f32, f32) {
        let columns = self.map["columns"].as_u64().unwrap() as usize;
        let rows = self.map["rows"].as_u64().unwrap() as usize;
        let from_centre = |v: usize, count: usize| (v as f32 - (count - 1) as f32 / 2.) * CELL;
        (
            from_centre(cell % columns, columns),
            from_centre(cell / columns, rows),
        )
    }

    pub fn evidence(&self) -> Value {
        json!({"rooms":6,"agents":self.actors.len(),"moves":self.moves,"waits":self.waits,
               "arrived":self.actors.iter().filter(|a|a.cell==a.goal).count(),"rounds":self.rounds})
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const ZONES: [&str; 6] = [
        "development",
        "research",
        "review",
        "meeting",
        "lounge",
        "operations",
    ];
    fn request(id: impl Into<String>, zone: &str, seat: bool) -> Request {
        Request {
            id: id.into(),
            zone: zone.into(),
            seat,
            uses: vec![],
        }
    }
    #[test]
    fn crowded_office_routes_without_wall_crossings_swaps_or_collisions() {
        let mut nav = Navigation::new();
        let requests: Vec<_> = (0..30)
            .map(|i| request(format!("worker-{i}"), ZONES[i % 6], false))
            .collect();
        nav.sync("room", &requests);
        for round in 0..650 {
            if round == 240 {
                for (i, Request { id, .. }) in requests.iter().enumerate() {
                    nav.move_to(id, ZONES[(i + 3) % 6]);
                }
            }
            for _ in 0..5 {
                nav.tick(0.1);
            }
            let mut occupied = HashSet::new();
            let mut targets = HashSet::new();
            for a in &nav.actors {
                assert!(occupied.insert(a.cell));
                assert!(targets.insert(a.next));
                assert!(nav.walkable.contains(&a.cell) && nav.walkable.contains(&a.next));
                if a.cell != a.next {
                    assert!(nav.neighbors(a.cell).contains(&a.next));
                }
                for b in &nav.actors {
                    if a.id != b.id {
                        let squeezes = a.waited.max(b.waited) >= PATIENCE;
                        assert!(a.next != b.cell || a.next == a.cell || squeezes);
                    }
                }
            }
        }
        assert!(nav.moves > 500);
        assert_eq!(
            nav.actors.iter().filter(|a| a.cell == a.goal).count(),
            30,
            "{} {:?}",
            nav.evidence(),
            nav.actors
                .iter()
                .map(|a| (&a.id, a.cell, a.goal, &a.zone))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn a_seated_worker_stays_until_it_stands() {
        let mut nav = Navigation::new();
        nav.sync("room", &[request("a", "research", false)]);
        nav.actors[0].seated = true;
        let start = nav.actors[0].cell;
        assert_eq!(start, nav.actors[0].goal);
        nav.move_to("a", "review");
        for _ in 0..20 {
            nav.tick(0.2);
        }
        assert!(nav.actors[0].rising() && nav.actors[0].cell == start);
        nav.actors[0].seated = false;
        for _ in 0..400 {
            nav.tick(0.2);
        }
        assert!(nav.actors[0].cell == nav.actors[0].goal && nav.actors[0].cell != start);
    }

    #[test]
    fn room_change_removal_and_unreachable_goal_are_safe() {
        let mut nav = Navigation::new();
        nav.sync(
            "one",
            &[
                request("a", "research", false),
                request("b", "review", false),
            ],
        );
        assert!(nav.route(nav.actors[0].cell, 0, &HashSet::new()).is_none());
        nav.sync("one", &[request("b", "review", false)]);
        assert_eq!(nav.actors.len(), 1);
        nav.sync("two", &[]);
        assert!(nav.actors.is_empty());
        assert_eq!(nav.phase, 0.);
    }

    #[test]
    fn full_room_uses_free_spots_without_duplicate_destinations() {
        let mut nav = Navigation::new();
        let requests: Vec<_> = (0..30)
            .map(|i| request(format!("crowd-{i}"), "development", false))
            .collect();
        nav.sync("room", &requests);
        assert_eq!(
            nav.actors
                .iter()
                .map(|a| a.goal)
                .collect::<HashSet<_>>()
                .len(),
            30
        );
        for _ in 0..2500 {
            nav.tick(0.1);
        }
        assert_eq!(
            nav.actors.iter().filter(|a| a.cell == a.goal).count(),
            30,
            "{} {:?}",
            nav.evidence(),
            nav.actors
                .iter()
                .map(|a| (&a.id, a.cell, a.goal, &a.zone))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn people_at_work_sit_on_chairs_that_nobody_walks_through() {
        let mut nav = Navigation::new();
        let requests: Vec<_> = (0..24)
            .map(|i| request(format!("sitter-{i}"), ZONES[i % 6], i % 24 < 12))
            .collect();
        nav.sync("room", &requests);
        for _ in 0..3000 {
            nav.tick(0.2);
            for a in nav.actors.iter().filter(|a| a.next != a.goal) {
                assert!(nav.chair(a.next).is_none(), "{} crosses a chair", a.id);
            }
        }
        assert!(nav.actors.iter().all(|a| a.cell == a.goal));
        for (a, r) in nav.actors.iter().zip(&requests) {
            assert_eq!(a.chair, nav.chair(a.cell));
            assert!(r.seat || a.chair.is_none(), "{} took a chair", a.id);
        }
        // All twelve of them: no room is short of chairs.
        let seated = nav.actors.iter().filter(|a| a.chair.is_some()).count();
        assert_eq!(seated, 12);
        // Work is over: everyone gets up and leaves the chairs free.
        let standing: Vec<_> = requests
            .iter()
            .map(|r| request(r.id.clone(), &r.zone, false))
            .collect();
        nav.sync("room", &standing);
        for _ in 0..3000 {
            nav.tick(0.2);
        }
        assert!(
            nav.actors
                .iter()
                .all(|a| a.chair.is_none() && a.cell == a.goal)
        );
    }

    #[test]
    fn a_finished_task_is_celebrated_once_before_the_walk() {
        let mut nav = Navigation::new();
        let ask = |zone: &str| vec![request("a".to_owned(), zone, false)];
        nav.sync("room", &ask("review"));
        nav.finish("a", true, true);
        assert_eq!(nav.actors[0].cheer, Cheer::Done, "finished before we came");
        nav.finish("a", false, true);
        nav.finish("a", true, true);
        nav.sync("room", &ask("lounge"));
        let start = nav.actors[0].cell;
        for _ in 0..20 {
            nav.tick(0.2);
        }
        assert!(nav.actors[0].cell == start && !nav.actors[0].waiting);
        nav.actors[0].cheer = Cheer::Done;
        for _ in 0..600 {
            nav.finish("a", true, true);
            nav.tick(0.2);
        }
        assert!(nav.actors[0].cell == nav.actors[0].goal && nav.actors[0].cell != start);
    }

    #[test]
    fn sofa_seats_are_entered_and_left_only_from_the_front() {
        let mut nav = Navigation::new();
        let mut used = 0;
        for zone in ["lounge", "review"] {
            let requests: Vec<_> = (0..6)
                .map(|i| request(format!("l-{i}"), if i < 3 { zone } else { "meeting" }, true))
                .collect();
            nav.sync("room", &requests);
            for _ in 0..600 {
                nav.tick(0.2);
                for a in nav.actors.iter().filter(|a| a.cell != a.next) {
                    assert!(!nav.behind(a.cell, a.next) && !nav.behind(a.next, a.cell));
                    let sofa = |s: &Seat| s.front.is_some() && [a.cell, a.next].contains(&s.cell);
                    used += nav.seats.iter().any(sofa) as usize;
                }
            }
            assert!(nav.actors.iter().all(|a| a.cell == a.goal));
        }
        assert!(used >= 6, "{used}");
    }

    #[test]
    fn people_are_drawn_rounding_corners_and_coming_to_rest_on_their_cell() {
        let mut nav = Navigation::new();
        let ask = |shift: usize| -> Vec<_> {
            (0..12)
                .map(|i| request(format!("p-{i}"), ZONES[(i + shift) % 6], i % 2 == 0))
                .collect()
        };
        nav.sync("room", &ask(0));
        nav.sync("room", &ask(2));
        let step = STEP_SECONDS / 12.;
        let view = |nav: &Navigation| -> Vec<_> {
            let each = nav.actors.iter();
            each.map(|a| (nav.ground(a), nav.motion(a))).collect()
        };
        let (mut before, mut turns, mut fastest) = (view(&nav), 0., 0f32);
        for _ in 0..1500 {
            nav.tick(step);
            let now = view(&nav);
            for (i, (&((x, z), motion), &(old, was))) in now.iter().zip(&before).enumerate() {
                assert!((x - old.0).hypot(z - old.1) <= WALK_SPEED * step + 1e-3);
                if let (Some((heading, speed)), Some((old, slow))) = (motion, was) {
                    fastest = fastest.max(speed);
                    if speed.min(slow) > WALK_SPEED * 0.6 {
                        let turn = (heading - old).sin().atan2((heading - old).cos()).abs();
                        assert!(turn < 0.3, "{turn}");
                        turns += turn;
                    }
                }
                for (other, _) in &now[..i] {
                    assert!((x - other.0).hypot(z - other.1) > CELL * 0.9);
                }
            }
            before = now;
        }
        assert!(turns > 1. && fastest > WALK_SPEED * 0.99);
        for (a, (at, motion)) in nav.actors.iter().zip(before) {
            assert!(!a.walking() && motion.is_none() && at == nav.cell_centre(a.goal));
        }
    }

    #[test]
    fn nobody_stands_still_because_of_someone_parked_far_ahead() {
        let mut nav = Navigation::new();
        let lounge = ["pip", "echo", "yuna", "rin", "muse"];
        let ask = |changed: bool| -> Vec<_> {
            let names = ["sora", "noah", "bolt"].iter().chain(&lounge);
            names
                .map(|&id| {
                    let rests = lounge.contains(&id) != (changed && ["noah", "pip"].contains(&id));
                    let zone = if rests { "lounge" } else { "development" };
                    request(id, zone, !(changed && id == "pip"))
                })
                .collect()
        };
        nav.sync("room", &ask(false));
        assert!(nav.actors.iter().all(|a| a.cell == a.goal));
        nav.sync("room", &ask(true));
        let mut still = 0;
        for _ in 0..400 {
            nav.tick(0.1);
            let noah = nav.actors.iter().find(|a| a.id == "noah").unwrap();
            still += (noah.cell != noah.goal && noah.next == noah.cell) as usize;
        }
        assert!(still < 10, "{still}");
        assert!(nav.actors.iter().all(|a| a.cell == a.goal));
    }

    #[test]
    fn a_crowd_that_wants_every_chair_settles_after_changing_rooms() {
        let mut nav = Navigation::new();
        let requests: Vec<_> = (0..27)
            .map(|i| request(format!("w3-{i}"), ZONES[i % 6], true))
            .collect();
        nav.sync("room", &requests);
        let run = |nav: &mut Navigation, rounds: usize| {
            for _ in 0..rounds * 3 {
                nav.tick(0.2);
            }
        };
        run(&mut nav, 150);
        for (i, r) in requests.iter().enumerate() {
            nav.move_to(&r.id, ZONES[(i + 3) % 6]);
        }
        run(&mut nav, 300);
        assert!(nav.actors.iter().all(|a| a.cell == a.goal));
        let seated = nav.actors.iter().filter(|a| a.chair.is_some()).count();
        assert_eq!(seated, nav.seats.iter().filter(|s| !s.station).count());
    }

    #[test]
    fn idle_people_go_to_stations_and_come_back() {
        let mut nav = Navigation::new();
        assert!(nav.seats.iter().all(|s| !s.station || s.purpose.is_some()));
        // Nobody goes to a place for two by themselves, whatever they ask for.
        let alone = |u: &&str| !["present", "pingpong"].contains(u);
        let all: Vec<_> = USES.into_iter().filter(alone).collect();
        let ask = |uses: &[&'static str]| -> Vec<_> {
            let one = |i| Request {
                uses: uses.to_vec(),
                ..request(format!("i{i}"), "lounge", true)
            };
            (0..14).map(one).collect()
        };
        let walk = |nav: &mut Navigation| {
            for _ in 0..1500 {
                nav.tick(0.2);
            }
            assert!(nav.actors.iter().all(|a| nav.rests(a)));
        };
        nav.sync(
            "room",
            &ask(&USES.map(|u| if u == "present" { "play" } else { u })),
        );
        walk(&mut nav);
        let doing = |nav: &Navigation| {
            let each = nav.actors.iter().filter_map(|a| nav.purpose(a));
            each.collect::<HashSet<_>>().len()
        };
        // Three on the sofa and one at every other place, then two without a place.
        assert_eq!(doing(&nav), all.len());
        // A chair is left for a station, and the station for a chair.
        let sitter = |nav: &Navigation| {
            let sits = |a: &&Actor| a.chair.is_some() && nav.purpose(a).is_none();
            nav.actors.iter().find(sits).unwrap().id.clone()
        };
        let mut few = Navigation::new();
        few.sync("room", &ask(&["pet"])[..2]);
        walk(&mut few);
        let id = sitter(&few);
        let at = |nav: &Navigation| {
            let a = nav.actors.iter().find(|a| a.id == id).unwrap();
            nav.purpose(a)
        };
        few.wander(&id);
        walk(&mut few);
        assert!(at(&few).is_some());
        few.wander(&id);
        walk(&mut few);
        assert_eq!(at(&few), None);
    }

    #[test]
    fn two_people_go_to_the_table_together_and_leave_together() {
        let mut nav = Navigation::new();
        let ask: Vec<_> = (0..4)
            .map(|i| request(format!("p{i}"), ZONES[i], i % 2 == 0))
            .collect();
        nav.sync("room", &ask);
        let walk = |nav: &mut Navigation| {
            for _ in 0..600 {
                nav.tick(0.2);
            }
            assert!(nav.actors.iter().all(|a| nav.rests(a)));
        };
        let players = |nav: &Navigation| -> Vec<String> {
            let plays = |a: &&Actor| nav.opposite(a).is_some();
            nav.actors
                .iter()
                .filter(plays)
                .map(|a| a.id.clone())
                .collect()
        };
        assert!(!nav.pair("p1", "p1") && !nav.pair("p1", "nobody"));
        assert!(nav.pair("p1", "p2") && !nav.pair("p0", "p3"));
        assert!(players(&nav).is_empty(), "they are on their way");
        walk(&mut nav);
        assert_eq!(players(&nav), ["p1", "p2"]);
        for a in nav.actors.iter().filter(|a| nav.opposite(a).is_some()) {
            assert_eq!(nav.purpose(a), Some("pingpong"));
            assert_eq!(nav.opposite(nav.opposite(a).unwrap()).unwrap().id, a.id);
        }
        // One is called away, so the other goes too.
        nav.move_to("p2", "review");
        walk(&mut nav);
        assert!(nav.actors.iter().all(|a| nav.partner_of(a).is_none()));
        assert!(nav.pair("p0", "p3"));
        nav.part("p0");
        walk(&mut nav);
        assert!(players(&nav).is_empty());
        assert!(nav.actors.iter().all(|a| nav.partner_of(a).is_none()));
    }

    #[test]
    fn two_people_trade_places_when_everything_is_taken() {
        let mut nav = Navigation::new();
        let one = |i| Request {
            uses: USES.to_vec(),
            ..request(format!("i{i}"), "lounge", true)
        };
        let crowd: Vec<_> = (0..24).map(one).collect();
        nav.sync("room", &crowd);
        let ids: Vec<_> = nav.actors.iter().map(|a| a.id.clone()).collect();
        let goals = |nav: &Navigation| nav.actors.iter().map(|a| a.goal).collect::<HashSet<_>>();
        let mut trades = 0;
        for (first, second) in ids.iter().flat_map(|a| ids.iter().map(move |b| (a, b))) {
            let before = goals(&nav);
            if !nav.trade(first, second) {
                continue;
            }
            trades += 1;
            assert_eq!(goals(&nav), before);
            let mut rounds = 0;
            while !nav.actors.iter().all(|a| nav.rests(a)) {
                nav.phase = 1.;
                nav.tick(0.);
                rounds += 1;
                assert!(rounds < 500, "{first} and {second}");
            }
            if trades == 60 {
                return;
            }
        }
        assert!(trades > 20, "{trades}");
    }

    #[test]
    fn a_group_gathers_on_free_floor_and_goes_home() {
        for (clip, count) in [("exercise", 4), ("dance", 3), ("rps", 2)] {
            let mut nav = Navigation::new();
            let mut ask: Vec<_> = (0..count)
                .map(|i| request(format!("g{i}"), "lounge", true))
                .collect();
            nav.sync("room", &ask);
            let ids: Vec<_> = ask.iter().map(|r| r.id.clone()).collect();
            nav.settle();
            assert_eq!(nav.gather(&ids, clip, count), ids);
            nav.settle();
            assert!(nav.actors.iter().all(|a| nav.rests(a) && a.chair.is_none()));
            // Whoever is there already stays, and nobody else finds room on the dance floor.
            assert_eq!(nav.gather(&ids, clip, count).len(), count);
            ask.push(request("late", "lounge", true));
            nav.sync("room", &ask);
            let late = ["late".to_owned()];
            assert_eq!(nav.gather(&late, clip, 1).is_empty(), clip == "dance");
            ask.iter().for_each(|r| nav.dismiss(&r.id));
            nav.settle();
            let seated = nav.actors.iter().filter(|a| a.chair.is_some()).count();
            assert!(seated >= count.min(3), "{seated}");
        }
    }

    #[test]
    fn nobody_sits_in_front_of_the_one_at_the_board() {
        let mut nav = Navigation::new();
        let mut table: Vec<_> = (0..4)
            .map(|i| request(format!("m{i}"), "meeting", true))
            .collect();
        nav.sync("room", &table);
        let board = nav.seats.iter().find(|s| s.clear.is_some()).unwrap();
        let (board, chair) = (board.cell, board.clear.unwrap());
        let sits = nav.actors.iter().find(|a| a.goal == chair).unwrap();
        let speaker = table.iter().position(|r| r.id != sits.id).unwrap();
        table[speaker].uses = vec!["present"];
        table[speaker].seat = false;
        nav.sync("room", &table);
        assert!(nav.actors.iter().any(|a| a.goal == board));
        assert!(nav.actors.iter().all(|a| a.goal != chair));
        let goals: HashSet<_> = nav.actors.iter().map(|a| a.goal).collect();
        assert_eq!(goals.len(), 4);
    }

    #[test]
    fn crowds_that_sit_never_block_each_other_for_good() {
        for (size, spread, turn) in [24, 30, 32]
            .into_iter()
            .flat_map(|size| [1, 5].map(|spread| (size, spread)))
            .flat_map(|(size, spread)| (0..6).map(move |turn| (size, spread, turn)))
        {
            let mut nav = Navigation::new();
            for shift in 0..4 {
                let requests: Vec<_> = (0..size)
                    .map(|i| {
                        let zone = ZONES[(i * spread + turn + shift) % 6];
                        request(format!("c{i}"), zone, (i + shift) % 3 > 0)
                    })
                    .collect();
                nav.sync("room", &requests);
                let there = |nav: &Navigation| nav.actors.iter().all(|a| nav.rests(a));
                let mut rounds = 0;
                while !there(&nav) {
                    nav.phase = 1.;
                    nav.tick(0.);
                    rounds += 1;
                    let case = (size, spread, turn, shift);
                    assert!(rounds < 1000, "size, spread, turn, shift: {case:?}");
                }
            }
        }
    }
}
