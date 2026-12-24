//! Grid routing with one shared movement clock, exclusive destinations and cell reservations.
//! This is presentation state only: movement never submits or completes an LLM task.
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet, VecDeque};

/// Metres per grid cell, `cell_world_size` in the map.
const CELL: f32 = 1.6;
/// Seconds to cross one cell.
const STEP_SECONDS: f32 = 0.48;
pub const WALK_SPEED: f32 = CELL / STEP_SECONDS;

pub struct Actor {
    pub id: String,
    pub cell: usize,
    pub next: usize,
    pub goal: usize,
    pub zone: String,
    pub waiting: bool,
    /// Sits at work. It must stand up before it can leave, see `rising`.
    pub seated: bool,
}
impl Actor {
    /// Wants to be elsewhere, but still has to stand up.
    pub fn rising(&self) -> bool {
        self.seated && self.cell == self.next && self.cell != self.goal
    }
}

pub struct Navigation {
    pub map: Value,
    pub actors: Vec<Actor>,
    walkable: HashSet<usize>,
    pub phase: f32,
    rounds: usize,
    moves: usize,
    waits: usize,
    room: String,
    desired: HashMap<String, String>,
    overrides: HashMap<String, String>,
}

impl Navigation {
    pub fn new() -> Self {
        let map: Value = serde_json::from_str(include_str!("../assets/office-world.json")).unwrap();
        let walkable = map["walkable"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_u64().unwrap() as usize)
            .collect();
        Self {
            map,
            walkable,
            actors: vec![],
            phase: 0.,
            rounds: 0,
            moves: 0,
            waits: 0,
            room: String::new(),
            desired: HashMap::new(),
            overrides: HashMap::new(),
        }
    }

    pub fn sync(&mut self, room: &str, requests: &[(String, String)]) {
        if self.room != room {
            self.actors.clear();
            self.desired.clear();
            self.overrides.clear();
            self.phase = 0.;
            self.room = room.into();
        }
        self.actors
            .retain(|a| requests.iter().any(|(id, _)| id == &a.id));
        self.desired
            .retain(|id, _| requests.iter().any(|(key, _)| key == id));
        self.overrides
            .retain(|id, _| requests.iter().any(|(key, _)| key == id));
        let spawn: Vec<usize> = self.map["spawn"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_u64().unwrap() as usize)
            .collect();
        for (id, zone) in requests {
            if self.desired.get(id).is_some_and(|old| old != zone) {
                self.overrides.remove(id);
            }
            self.desired.insert(id.clone(), zone.clone());
            if !self.actors.iter().any(|a| &a.id == id) {
                let occupied: HashSet<usize> =
                    self.actors.iter().flat_map(|a| [a.cell, a.next]).collect();
                let offset = self.actors.len() * 17 % spawn.len();
                if let Some(&cell) = spawn
                    .iter()
                    .cycle()
                    .skip(offset)
                    .take(spawn.len())
                    .find(|c| !occupied.contains(c))
                {
                    self.actors.push(Actor {
                        id: id.clone(),
                        cell,
                        next: cell,
                        goal: cell,
                        zone: String::new(),
                        waiting: false,
                        seated: false,
                    });
                }
            }
            let zone = self
                .overrides
                .get(id)
                .cloned()
                .unwrap_or_else(|| zone.clone());
            if self.actors.iter().any(|a| &a.id == id && a.zone != zone) {
                self.set_goal(id, &zone);
            }
        }
    }

    fn set_goal(&mut self, id: &str, zone: &str) {
        let Some(index) = self.actors.iter().position(|a| a.id == id) else {
            return;
        };
        let used: HashSet<usize> = self
            .actors
            .iter()
            .filter(|a| a.id != id)
            .map(|a| a.goal)
            .collect();
        let width = self.map["columns"].as_u64().unwrap() as usize;
        let mut rooms: Vec<_> = self.map["rooms"].as_array().unwrap().iter().collect();
        if !rooms.iter().any(|r| r["id"] == zone) {
            return;
        }
        let count = |r: &&Value| {
            r["cells"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|v| used.contains(&(v.as_u64().unwrap() as usize)))
                .count()
        };
        // Six workers per office leaves circulation space. Extra workers use the
        // least occupied office instead of filling doorways or trapping peers.
        rooms.sort_by_key(|r| {
            (
                if r["id"] == zone && count(r) < 6 {
                    0
                } else {
                    1
                },
                count(r),
            )
        });
        for room in rooms {
            if count(&room) >= 6 {
                continue;
            }
            let choices: Vec<usize> = room["cells"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_u64().unwrap() as usize)
                .collect();
            let offset = id
                .bytes()
                .fold(0usize, |a, b| a.wrapping_mul(31).wrapping_add(b as usize))
                % choices.len();
            let goal = (0..choices.len())
                .map(|i| choices[(i + offset) % choices.len()])
                .find(|c| {
                    used.iter().all(|g| {
                        (c % width).abs_diff(g % width) + (c / width).abs_diff(g / width) >= 2
                    })
                });
            if let Some(goal) = goal {
                self.actors[index].goal = goal;
                self.actors[index].zone = zone.into();
                return;
            }
        }
    }

    pub fn move_to(&mut self, id: &str, zone: &str) {
        self.overrides.insert(id.into(), zone.into());
        self.set_goal(id, zone);
    }

    fn neighbors(&self, cell: usize) -> Vec<usize> {
        let width = self.map["columns"].as_u64().unwrap() as usize;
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
                if blocked.contains(&next) || parent.contains_key(&next) {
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
            a.cell = a.next;
        }
        let occupied: HashSet<usize> = self.actors.iter().map(|a| a.cell).collect();
        let mut reserved = HashSet::new();
        let n = self.actors.len();
        for offset in 0..n {
            let i = (offset + self.rounds) % n;
            let a = &self.actors[i];
            let mut blocked = occupied.clone();
            blocked.remove(&a.cell);
            blocked.extend(&reserved);
            // Destination claims prohibit shared cells; occupied start cells prohibit swaps
            // and enforce a whole-cell following gap throughout interpolated movement.
            let next = if a.rising() {
                a.cell
            } else {
                self.route(a.cell, a.goal, &blocked).unwrap_or(a.cell)
            };
            reserved.insert(next);
            let a = &mut self.actors[i];
            a.waiting = next == a.cell && a.cell != a.goal && !a.seated;
            if a.waiting {
                self.waits += 1
            }
            if next != a.cell {
                self.moves += 1
            }
            a.next = next;
        }
        if self.rounds % 8 == 0 {
            self.clear_parked_blocker();
        }
    }

    fn clear_parked_blocker(&mut self) {
        // Arrival means reaching a free spot in the requested office, not a fixed
        // chair. Prefer a reachable nearby spot when other workers occupy its aisle.
        for index in 0..self.actors.len() {
            let waiter = &self.actors[index];
            if !waiter.waiting {
                continue;
            }
            let Some(room) = self.map["rooms"].as_array().unwrap().iter().find(|r| {
                r["cells"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|v| v.as_u64() == Some(waiter.goal as u64))
            }) else {
                continue;
            };
            let used: HashSet<usize> = self
                .actors
                .iter()
                .filter(|a| a.id != waiter.id)
                .map(|a| a.goal)
                .collect();
            let occupied: HashSet<usize> = self
                .actors
                .iter()
                .filter(|a| a.id != waiter.id)
                .flat_map(|a| [a.cell, a.next])
                .collect();
            let choice = room["cells"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_u64().unwrap() as usize)
                .filter(|c| !used.contains(c))
                .filter_map(|c| self.path(waiter.cell, c, &occupied).map(|p| (p.len(), c)))
                .min();
            if let Some((_, goal)) = choice {
                self.actors[index].goal = goal;
                return;
            }
        }
        for waiter in self.actors.iter().filter(|a| a.waiting) {
            let Some(path) = self.path(waiter.cell, waiter.goal, &HashSet::new()) else {
                continue;
            };
            let Some(index) = self
                .actors
                .iter()
                .position(|a| a.cell == a.goal && path.contains(&a.cell))
            else {
                continue;
            };
            let blocker = &self.actors[index];
            let used: HashSet<usize> = self
                .actors
                .iter()
                .filter(|a| a.id != blocker.id)
                .flat_map(|a| [a.cell, a.next, a.goal])
                .collect();
            let room = self.map["rooms"].as_array().unwrap().iter().find(|r| {
                r["cells"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|v| v.as_u64() == Some(blocker.cell as u64))
            });
            let Some(room) = room else { continue };
            let mut choices: Vec<usize> = room["cells"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_u64().unwrap() as usize)
                .filter(|c| !used.contains(c) && !path.contains(c))
                .collect();
            let width = self.map["columns"].as_u64().unwrap() as usize;
            choices.sort_by_key(|c| {
                (c % width).abs_diff(blocker.cell % width)
                    + (c / width).abs_diff(blocker.cell / width)
            });
            if let Some(goal) = choices
                .into_iter()
                .find(|c| self.path(blocker.cell, *c, &used).is_some())
            {
                self.actors[index].goal = goal;
                return;
            }
        }
    }

    /// Metres on the floor, with the grid centre as the origin.
    pub fn ground(&self, a: &Actor) -> (f32, f32) {
        let (from, to) = (self.cell_centre(a.cell), self.cell_centre(a.next));
        let f = self.phase.min(1.);
        (from.0 + (to.0 - from.0) * f, from.1 + (to.1 - from.1) * f)
    }

    /// Turn about the vertical axis of a walking actor; 0 faces the front of the deck.
    pub fn heading(&self, a: &Actor) -> Option<f32> {
        let (from, to) = (self.cell_centre(a.cell), self.cell_centre(a.next));
        (a.cell != a.next).then(|| (to.0 - from.0).atan2(to.1 - from.1))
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
    #[test]
    fn crowded_office_routes_without_wall_crossings_swaps_or_collisions() {
        let mut nav = Navigation::new();
        let zones = [
            "development",
            "research",
            "review",
            "meeting",
            "lounge",
            "operations",
        ];
        let requests: Vec<_> = (0..30)
            .map(|i| (format!("worker-{i}"), zones[i % 6].into()))
            .collect();
        nav.sync("room", &requests);
        for round in 0..650 {
            if round == 240 {
                for (i, (id, _)) in requests.iter().enumerate() {
                    nav.move_to(id, zones[(i + 3) % 6]);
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
                        assert!(a.next != b.cell || a.next == a.cell);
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
        nav.sync("room", &[("a".into(), "research".into())]);
        nav.actors[0].seated = true;
        let start = nav.actors[0].cell;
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
                ("a".into(), "research".into()),
                ("b".into(), "review".into()),
            ],
        );
        assert!(nav.route(nav.actors[0].cell, 0, &HashSet::new()).is_none());
        nav.sync("one", &[("b".into(), "review".into())]);
        assert_eq!(nav.actors.len(), 1);
        nav.sync("two", &[]);
        assert!(nav.actors.is_empty());
        assert_eq!(nav.phase, 0.);
    }

    #[test]
    fn full_room_uses_free_spots_without_duplicate_destinations() {
        let mut nav = Navigation::new();
        let requests: Vec<_> = (0..30)
            .map(|i| (format!("crowd-{i}"), "development".into()))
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
}
