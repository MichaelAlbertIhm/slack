//! Keeps the cast and draws every character of one frame.
use crate::{
    ACTOR_SCALE, NOMINAL_HEIGHT,
    animator::Animator,
    clips::ClipSet,
    effects::{Effects, Mote},
    emote::{Emote, Head},
    face::{Face, Seeded},
    gaze::Gaze,
    mingle::Mingle,
    model::{Model, globals},
    moving::Moving,
    raster::{COARSE, Canvas, FINE, Lines, Paint, Sprite, Surface, cast, to_view},
    springs::Springs,
    world::{World, project},
};
use anyhow::{Context, Result, ensure};
use avatar3d::{Mat4, Vec3};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
    sync::{Arc, Mutex},
};

/// Below this height in pixels a character is drawn with fewer triangles.
const SMALL: f32 = 150.;
/// The room is seen from 35 degrees above, which shows the crown of a head and shortens the
/// body. Whoever stands leans back by this many radians, to look as drawn from the front.
const LEAN: f32 = 0.3;
/// Metres toward the viewer, which nobody can see, to keep the head out of the wall behind.
const FORWARD: f32 = 0.35;
const TURN_RATE: f32 = 11.;
const TELEPORT: f32 = 1.5;
/// Metres on the view plane that a character and its shadow may extend from its feet.
const REACH: f32 = 3.;
const RING_RADIUS: f32 = 0.82;
/// Radius of the soft dark spot that ties the feet to the floor.
const SPOT: f32 = 0.92;

/// Characters and clips on disk. Copies share the data.
#[derive(Clone)]
pub struct Library {
    pub clips: Arc<ClipSet>,
    pub(crate) models: HashMap<String, Arc<Model>>,
    /// The clips of characters that bring some made for their own joints, from `clips/<id>.glb` and
    /// `pastimes/<id>.glb`.
    own: HashMap<String, Arc<ClipSet>>,
}
impl Library {
    /// Reads every `<id>.glb` next to `clips.glb`. A broken character is left out and
    /// reported, so it falls back to its 2D picture.
    pub fn load(folder: &Path) -> Result<(Self, Vec<String>)> {
        let read = |name: &str| {
            std::fs::read(folder.join(name)).with_context(|| format!("cannot read {name}"))
        };
        let clips = |name: &str| -> Result<ClipSet> {
            let (glb, json) = (
                read(&format!("{name}.glb"))?,
                read(&format!("{name}.json"))?,
            );
            ClipSet::from_glb(&glb, &json)
        };
        let shared = Arc::new(clips("clips")?.complete()?);
        ensure!(
            shared.names().any(|n| n == "idle"),
            "the clip library needs an idle clip"
        );
        let (mut models, mut own, mut problems) = (HashMap::new(), HashMap::new(), vec![]);
        for entry in std::fs::read_dir(folder)?.flatten() {
            let path = entry.path();
            let id = path
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned();
            if path.extension().is_none_or(|e| e != "glb") || id == "clips" {
                continue;
            }
            match std::fs::read(&path)
                .map_err(Into::into)
                .and_then(|b| Model::from_glb(&b))
            {
                Ok(model) => {
                    // The breaks and the clips for stations come in a file of their own.
                    for part in ["clips", "pastimes"] {
                        let name = format!("{part}/{id}");
                        if !folder.join(format!("{name}.glb")).exists() {
                            continue;
                        }
                        let base = own.get(&id).unwrap_or(&shared);
                        match clips(&name).and_then(|set| base.with_own(set, &id)) {
                            Ok(all) => _ = own.insert(id.clone(), Arc::new(all)),
                            Err(error) => problems.push(format!("{name}: {error}")),
                        }
                    }
                    models.insert(id, Arc::new(model));
                }
                Err(error) => problems.push(format!("{id}: {error}")),
            }
        }
        let library = Self {
            clips: shared,
            models,
            own,
        };
        Ok((library, problems))
    }
    /// The clips made for a character, or else the shared ones.
    pub(crate) fn clips_of(&self, character: &str) -> &ClipSet {
        self.own.get(character).unwrap_or(&self.clips)
    }
    /// Metres from the floor to the top of a character, before the stage scale.
    pub fn height(&self, character: &str) -> Option<f32> {
        self.models.get(character).map(|m| m.height)
    }
    fn has_prop(&self, character: &str, prop: &str) -> bool {
        let has = |m: &Arc<Model>| m.meshes.iter().any(|m| m.prop.as_deref() == Some(prop));
        self.models.get(character).is_some_and(has)
    }
    /// Whether a character has a clip, and a model of everything that it holds in it.
    pub fn can_show(&self, character: &str, clip: &str) -> bool {
        let clips = self.clips_of(character);
        clips.duration(clip).is_some()
            && clips
                .get(clip)
                .props
                .iter()
                .all(|p| self.has_prop(character, p))
    }
    /// Where the hand of a character meets another one in a clip, in metres on the floor: to the
    /// left and ahead.
    pub fn palm(&self, character: &str, clip: &str) -> Option<(f32, f32)> {
        let clips = self.clips_of(character);
        let clip = clips.get(clips.resolve(clip, character).1);
        clip.palm.map(|p| (p[0] * ACTOR_SCALE, p[2] * ACTOR_SCALE))
    }
    /// The clips that anybody has.
    pub fn clip_names(&self) -> HashSet<String> {
        let sets = self.own.values().chain([&self.clips]);
        sets.flat_map(|s| s.names()).map(str::to_owned).collect()
    }
    /// Seconds that a clip lasts for this character, if there is such a clip.
    pub fn duration(&self, character: &str, clip: &str) -> Option<f32> {
        self.clips_of(character).duration(clip)
    }
    pub fn looped(&self, character: &str, clip: &str) -> bool {
        self.clips_of(character).looped(clip)
    }
    /// Characters that have a 3D model.
    pub fn characters(&self) -> impl Iterator<Item = &str> {
        self.models.keys().map(String::as_str)
    }
}

/// A mark on the floor around a worker.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Ring {
    Selected,
    Alert,
    Work,
}
/// Where one worker is and what it does.
#[derive(Clone, PartialEq)]
pub struct Placement {
    pub id: String,
    pub character: String,
    pub clip: &'static str,
    /// Metres on the floor.
    pub x: f32,
    pub z: f32,
    /// Turn about the vertical axis; 0 faces +Z.
    pub heading: f32,
    /// Ground speed in m/s, 0 when standing.
    pub speed: f32,
    pub ring: Option<Ring>,
    /// The room that it is in, by id.
    pub room: String,
    /// The seat, where it is a step away from the place to stand. Sitting down moves the body
    /// there.
    pub seat: Option<(f32, f32)>,
    /// A point on the floor to look at.
    pub look: Option<(f32, f32)>,
    /// For a clip that several people play together: the part of the loop that this one is ahead
    /// of the others. They all begin at once.
    pub beat: Option<f32>,
    /// Shown when the character has no 3D model.
    pub sprite: Option<Sprite>,
}
/// What one frame shows.
#[derive(Clone, Copy)]
pub struct Shot {
    pub pixels_per_metre: f32,
    /// The visible part of the room picture in metres: left, top, right, bottom.
    pub view: Option<[f32; 4]>,
    /// Without motion.
    pub still: bool,
    /// Draw workers who stand or sit only once in this many frames.
    pub rest: usize,
    /// Hard edges for the workers, for less work.
    pub coarse: bool,
}
/// Everything that lies over the room picture, from the bottom up.
pub struct Scene {
    /// Lights, screens, machines and characters, furthest first.
    pub tiles: Vec<Tile>,
    pub motes: Vec<Mote>,
}
/// One drawn character or machine. `left` and `top` are pixels from the corner of the room picture.
#[derive(Clone)]
pub struct Tile {
    /// The worker. Empty for everything else.
    pub id: String,
    pub left: i32,
    pub top: i32,
    pub width: usize,
    pub height: usize,
    /// Straight-alpha BGRA.
    pub pixels: Arc<Vec<u8>>,
    pub three_d: bool,
    /// Sits or stands up, and must do so before walking away.
    pub seated: bool,
    /// Celebrates a finished task.
    pub cheering: bool,
    /// Place in the drawing order.
    pub near: f32,
}

struct Body {
    model: Arc<Model>,
    animator: Animator,
    face: Face,
    emote: Emote,
    /// Metres from the floor to the top of the head in the present pose.
    top: f32,
    gaze: Gaze,
    springs: Springs,
    /// Radians that the figure leans back, for pictures from the front.
    lean: Option<f32>,
    /// How much of `LEAN` is on, from 0 to 1.
    leaning: f32,
}
pub(crate) struct Actor {
    character: String,
    random: Seeded,
    body: Option<Body>,
    at: (f32, f32),
    heading: f32,
    placed: bool,
    /// Seconds since the last drawing, and that drawing with its place and scale.
    waited: f32,
    /// Seconds since a clip that several people play together began.
    clock: f32,
    drawn: Option<(Placement, f32, Tile)>,
}

pub struct Stage {
    world: Arc<World>,
    library: Library,
    actors: HashMap<String, Actor>,
    moving: Moving,
    effects: Effects,
    mingle: Mingle,
    /// Seconds for the clips that two people play together.
    clock: f32,
    /// When each of them began.
    begun: HashMap<&'static str, f32>,
    rest: usize,
    turn: usize,
    samples: usize,
}
impl Stage {
    pub fn new(world: World, library: Library) -> Self {
        Self {
            world: Arc::new(world),
            library,
            actors: HashMap::new(),
            moving: Moving::default(),
            effects: Effects::default(),
            mingle: Mingle::default(),
            clock: 0.,
            begun: HashMap::new(),
            rest: 1,
            turn: 0,
            samples: FINE,
        }
    }
    /// Adds the machines, vehicles, screens and door lights of the room.
    pub fn with(mut self, moving: Moving) -> Self {
        self.moving = moving;
        self
    }
    /// Advances the room and the cast, and draws all that moves.
    pub fn scene(&mut self, seconds: f32, placements: &[Placement], shot: Shot) -> Scene {
        let Shot {
            pixels_per_metre,
            view,
            still,
            rest,
            coarse,
        } = shot;
        self.rest = rest;
        self.samples = if coarse { COARSE } else { FINE };
        self.turn += 1;
        let mut cast = placements.to_vec();
        if still {
            self.effects.clear();
        } else {
            let shared = |clip: &str| {
                placements
                    .iter()
                    .any(|p| p.clip == clip && p.beat.is_some())
            };
            self.begun.retain(|clip, _| shared(clip));
            for p in placements.iter().filter(|p| p.beat.is_some()) {
                self.begun.entry(p.clip).or_insert(self.clock);
            }
            self.clock += seconds;
            let cheering = |id: &str| self.actors.get(id).is_some_and(Actor::cheering);
            let can = |character: &str, clip: &str| self.library.can_show(character, clip);
            self.mingle.update(seconds, &mut cast, cheering, can);
            // Confetti belongs to the top of the jump, which may come after a climb on the chair.
            let leapt = |id: &str| {
                let actor = self.actors.get(id).filter(|a| a.cheering());
                actor.is_some_and(|a| a.peaked(self.library.clips_of(&a.character)))
            };
            let events = self.effects.update(seconds, placements, leapt);
            self.moving.react(&events);
        }
        let life = |room: &str| {
            let here = |p: &&Placement| p.speed == 0. && p.room == room;
            let lively = |p: &Placement| match p.clip {
                "work" | "desk" => 1.,
                "talk" | "chat" | "deliver" | "inspect" | "present" | "read" => 0.6,
                "offline" | "nap" => 0.,
                _ => 0.3,
            };
            placements
                .iter()
                .filter(here)
                .map(lively)
                .fold(0., f32::max)
        };
        let used = |clip: &str| {
            let here = |p: &Placement| p.speed == 0. && p.clip == clip;
            placements.iter().any(here)
        };
        self.moving.update(seconds, life, used, still);
        let mut players = placements.iter().filter(|p| p.clip == RALLY);
        let player = players.find(|p| p.beat.is_some());
        let loops = player.and_then(|p| self.library.clips_of(&p.character).duration(RALLY));
        let time = self.clock - self.begun.get(RALLY).unwrap_or(&0.);
        self.moving.rally(loops.map(|loops| time / loops % 1.));
        // The room is drawn beside the cast. Both only read the depth map.
        let mut moving = std::mem::take(&mut self.moving);
        let world = self.world.clone();
        let ((mut all, machines), mut tiles) = std::thread::scope(|scope| {
            let room = scope.spawn(|| moving.draw(&world, pixels_per_metre, view, still));
            let tiles = self.frame(seconds, &cast, pixels_per_metre, view, still);
            (room.join().unwrap_or_default(), tiles)
        });
        self.moving = moving;
        tiles.extend(machines);
        tiles.sort_by(|a, b| a.near.total_cmp(&b.near));
        all.extend(tiles);
        let mut motes = self.effects.motes(&self.world);
        let head = |p: &Placement| Some((p.id.clone(), self.actors.get(&p.id)?.head(&world)?));
        let heads: Vec<(String, Head)> = cast.iter().filter_map(head).collect();
        for (id, own) in &heads {
            let others = heads.iter().filter(|(other, _)| other != id);
            let others = others.map(|(_, head)| *head);
            let sign = |a: &mut Actor| a.sign(*own, others, seconds, still);
            motes.extend(self.actors.get_mut(id).and_then(sign));
        }
        Scene { tiles: all, motes }
    }
    /// Advances the cast to `placements` and draws it, furthest worker first. `view` is the
    /// visible part of the room picture in metres: left, top, right, bottom. Workers outside
    /// it are left out and rest.
    pub fn frame(
        &mut self,
        seconds: f32,
        placements: &[Placement],
        pixels_per_metre: f32,
        view: Option<[f32; 4]>,
        still: bool,
    ) -> Vec<Tile> {
        let ids: HashSet<&str> = placements.iter().map(|p| p.id.as_str()).collect();
        self.actors.retain(|id, _| ids.contains(id.as_str()));
        for p in placements {
            if self
                .actors
                .get(&p.id)
                .is_none_or(|a| a.character != p.character)
            {
                let actor = Actor::new(&p.id, &p.character, &self.library);
                self.actors.insert(p.id.clone(), actor);
            }
        }
        let world = &self.world;
        let seen = |p: &Placement| {
            let (x, y) = world.place([p.x, 0., p.z]);
            view.is_none_or(|[left, top, right, bottom]| {
                x > left - REACH && x < right + REACH && y > top - 1. && y < bottom + 2. * REACH
            })
        };
        let mut jobs: Vec<(&Placement, &mut Actor, Option<Tile>)> = self
            .actors
            .iter_mut()
            .filter_map(|(id, actor)| {
                placements
                    .iter()
                    .find(|p| &p.id == id)
                    .map(|p| (p, actor, None))
            })
            .filter_map(|(p, actor, tile)| {
                if seen(p) {
                    return Some((p, actor, tile));
                }
                actor.placed = false;
                None
            })
            .collect();
        jobs.sort_by(|(a, ..), (b, ..)| (a.x + a.z).total_cmp(&(b.x + b.z)).then(a.id.cmp(&b.id)));
        let threads = std::thread::available_parallelism()
            .map_or(1, |n| n.get())
            .clamp(1, 8);
        let library = &self.library;
        let (turn, rest, samples) = (self.turn, self.rest.max(1), self.samples);
        let clock = self.clock;
        for (p, actor, _) in &mut jobs {
            actor.clock = clock - self.begun.get(p.clip).unwrap_or(&0.);
        }
        let due = |number: usize| still || (number + turn) % rest == 0;
        // Everyone takes the next worker when done, because 3D ones cost more than pictures.
        let queue = Mutex::new(jobs.iter_mut().enumerate());
        let next = || queue.lock().unwrap_or_else(|e| e.into_inner()).next();
        std::thread::scope(|scope| {
            for _ in 0..threads.min(placements.len()) {
                scope.spawn(|| {
                    while let Some((number, (placement, actor, tile))) = next() {
                        let clips = library.clips_of(&placement.character);
                        *tile = if due(number) {
                            actor.draw(
                                world,
                                clips,
                                placement,
                                seconds,
                                pixels_per_metre,
                                samples,
                                still,
                            )
                        } else {
                            actor.rest(
                                world,
                                clips,
                                placement,
                                seconds,
                                pixels_per_metre,
                                samples,
                                still,
                            )
                        };
                    }
                });
            }
        });
        drop(queue);
        jobs.into_iter().filter_map(|(_, _, tile)| tile).collect()
    }
}

pub(crate) fn in_view<'a>(
    world: &World,
    surfaces: Vec<(Surface<'a>, Vec<Vec3>)>,
) -> Vec<Surface<'a>> {
    surfaces
        .into_iter()
        .map(|(s, points)| Surface {
            points: to_view(world, &points),
            floor: match s.paint {
                Paint::Ink => vec![],
                _ => cast(world, &points),
            },
            ..s
        })
        .collect()
}

fn ring_paint(ring: Ring, distance: f32) -> [f32; 4] {
    let ([r, g, b], strength) = match ring {
        Ring::Selected => ([124., 240., 208.], 0.95),
        Ring::Alert => ([255., 122., 92.], 0.95),
        Ring::Work => ([127., 224., 230.], 0.45),
    };
    let edge = 1. - ((distance - 0.72).abs() / 0.07).min(1.);
    let glow = 0.22 * (distance / RING_RADIUS).powi(2);
    [r, g, b, (edge.sqrt() + glow).min(1.) * strength]
}

impl Actor {
    pub(crate) fn new(id: &str, character: &str, library: &Library) -> Self {
        let mut random = Seeded::new(id);
        let body = library.models.get(character).map(|model| Body {
            model: model.clone(),
            animator: Animator::new(character, random.next()),
            face: Face::new(&mut random),
            emote: Emote::default(),
            top: model.height * ACTOR_SCALE,
            gaze: Gaze::default(),
            springs: Springs::new(model),
            lean: None,
            leaning: 1.,
        });
        Self {
            character: character.to_owned(),
            random,
            body,
            at: (0., 0.),
            heading: 0.,
            placed: false,
            waited: 0.,
            clock: 0.,
            drawn: None,
        }
    }

    fn cheering(&self) -> bool {
        let current = |b: &Body| b.animator.current() == "success";
        self.placed && self.body.as_ref().is_some_and(current)
    }
    fn peaked(&self, clips: &ClipSet) -> bool {
        let peaked = |b: &Body| b.animator.peaked(clips);
        self.body.as_ref().is_some_and(peaked)
    }
    /// Where the head is, for whoever is in view.
    fn head(&self, world: &World) -> Option<Head> {
        let body = self.body.as_ref().filter(|_| self.placed)?;
        let back = (LEAN * body.leaning).sin() * body.model.height * ACTOR_SCALE;
        let back = back * std::f32::consts::FRAC_1_SQRT_2;
        let (x, top) = world.place([self.at.0 - back, body.top, self.at.1 - back]);
        let height = body.model.height * ACTOR_SCALE;
        Some(Head { x, top, height })
    }
    /// The sign beside the head.
    fn sign(
        &mut self,
        own: Head,
        others: impl Iterator<Item = Head> + Clone,
        seconds: f32,
        still: bool,
    ) -> Option<Mote> {
        let body = self.body.as_mut()?;
        body.emote.choose_side(own, others);
        let clip = body.animator.current();
        body.emote.update(seconds, clip, (own.x, own.top), still)
    }
    pub(crate) fn lean(&mut self, angle: f32) {
        if let Some(body) = &mut self.body {
            body.lean = Some(angle);
        }
    }
    pub(crate) fn lines(&self, pixels_per_metre: f32) -> Option<Lines> {
        self.body.as_ref().map(|b| b.lines(pixels_per_metre))
    }
    /// Moves the body on and returns its surfaces. Empty without a 3D model.
    pub(crate) fn pose(
        &mut self,
        clips: &ClipSet,
        to: &Placement,
        seconds: f32,
        pixels_per_metre: f32,
    ) -> Vec<(Surface<'_>, Vec<Vec3>)> {
        let Some(body) = &mut self.body else {
            return vec![];
        };
        let random = &mut self.random;
        body.pose(
            clips,
            to,
            to.heading,
            seconds,
            pixels_per_metre,
            false,
            random,
        )
    }

    /// The last drawing once more, if the worker still does the same in the same place.
    #[allow(clippy::too_many_arguments)]
    fn rest(
        &mut self,
        world: &World,
        clips: &ClipSet,
        to: &Placement,
        seconds: f32,
        pixels_per_metre: f32,
        samples: usize,
        still: bool,
    ) -> Option<Tile> {
        let same = |(at, scale, _): &&(Placement, f32, Tile)| {
            at == to && *scale == pixels_per_metre && to.speed == 0.
        };
        if let Some((_, _, tile)) = self.drawn.as_ref().filter(same) {
            self.waited += seconds;
            return Some(tile.clone());
        }
        self.draw(world, clips, to, seconds, pixels_per_metre, samples, still)
    }
    #[allow(clippy::too_many_arguments)]
    fn draw(
        &mut self,
        world: &World,
        clips: &ClipSet,
        to: &Placement,
        seconds: f32,
        pixels_per_metre: f32,
        samples: usize,
        still: bool,
    ) -> Option<Tile> {
        let seconds = seconds + std::mem::take(&mut self.waited);
        let jump = !self.placed || (to.x - self.at.0).hypot(to.z - self.at.1) > TELEPORT;
        let turn = to.heading - self.heading;
        let turn = turn.sin().atan2(turn.cos());
        self.heading += if jump || still {
            turn
        } else {
            turn * (1. - (-TURN_RATE * seconds).exp())
        };
        let mut goal = (to.x, to.z);
        if let Some((x, z)) = to.seat {
            let sunk = self.body.as_ref().map_or(1., |b| b.animator.sunk(clips));
            goal.0 += (x - goal.0) * sunk;
            goal.1 += (z - goal.1) * sunk;
        }
        self.at = goal;
        self.placed = true;
        let asked = to;
        let to = &Placement {
            x: self.at.0,
            z: self.at.1,
            ..to.clone()
        };
        let base = [to.x, 0., to.z];
        let (x, y) = world.place(base);
        let foot = [x, y, project(base)[2]];
        let reach = SPOT;
        let mut bounds = [x - reach, y - reach * 0.58, x + reach, y + reach * 0.58];
        let mark = |canvas: &mut Canvas| {
            if let Some(ring) = to.ring {
                canvas.floor(foot, RING_RADIUS, |d| ring_paint(ring, d));
            }
        };
        let (left, top, width, height, pixels) = match &mut self.body {
            Some(body) => {
                if jump {
                    body.springs.reset();
                }
                let lines = Some(body.lines(pixels_per_metre));
                if let Some(share) = to.beat.filter(|_| !still) {
                    let before = self.clock - seconds;
                    body.animator.keep_time(clips, before, share);
                }
                let surfaces = body.pose(
                    clips,
                    to,
                    self.heading,
                    seconds,
                    pixels_per_metre,
                    still,
                    &mut self.random,
                );
                let surfaces = in_view(world, surfaces);
                for p in surfaces
                    .iter()
                    .flat_map(|s| s.floor.iter().chain(&s.points))
                {
                    bounds = [
                        bounds[0].min(p[0]),
                        bounds[1].min(p[1]),
                        bounds[2].max(p[0]),
                        bounds[3].max(p[1]),
                    ];
                }
                widen(&mut bounds, lines);
                let mut canvas = Canvas::new(world, bounds, pixels_per_metre, samples)?;
                for surface in surfaces.iter().filter(|s| s.paint != Paint::Ink) {
                    canvas.shadow(surface);
                }
                canvas.floor(foot, SPOT, |d| {
                    let edge = ((d / SPOT - 0.15) / 0.85).clamp(0., 1.);
                    [5., 8., 23., 0.5 * (1. - edge * edge * (3. - 2. * edge))]
                });
                mark(&mut canvas);
                canvas.darken(foot);
                let drawn = canvas.body(surfaces, lines);
                canvas.finish(Some(drawn))
            }
            None => {
                let sprite = to.sprite.as_ref()?;
                let size = 1. / sprite.pixels_per_metre;
                let (sx, sy) = sprite.foot;
                bounds = [
                    bounds[0].min(x - sx * size),
                    bounds[1].min(y - sy * size),
                    bounds[2].max(x + (sprite.width as f32 - sx) * size),
                    bounds[3].max(y + (sprite.height as f32 - sy) * size),
                ];
                let mut canvas = Canvas::new(world, bounds, pixels_per_metre, samples)?;
                mark(&mut canvas);
                canvas.floor(foot, 0.6, |d| {
                    [10., 14., 30., 0.5 * (1. - d / 0.6).min(0.8)]
                });
                canvas.sprite(foot, sprite);
                canvas.finish(None)
            }
        };
        let tile = Tile {
            id: to.id.clone(),
            left,
            top,
            width,
            height,
            pixels: Arc::new(pixels),
            three_d: self.body.is_some(),
            seated: self.body.as_ref().is_some_and(|b| b.animator.seated(clips)),
            cheering: self.cheering(),
            near: to.x + to.z,
        };
        self.drawn = Some((asked.clone(), pixels_per_metre, tile.clone()));
        Some(tile)
    }
}

/// Makes room for the line around the figure.
pub(crate) fn widen(bounds: &mut [f32; 4], lines: Option<Lines>) {
    let edge = lines.map_or(0., |l| l.edge);
    for (side, by) in bounds.iter_mut().zip([-edge, -edge, edge, edge]) {
        *side += by;
    }
}

/// The game whose ball flies between two players.
const RALLY: &str = "pingpong";
/// Clips whose hands must meet furniture, so the body does not lean.
const UPRIGHT: [&str; 8] = [
    "play", "water", "music", "repair", "workout", "pet", "observe", "pingpong",
];
impl Body {
    /// One dot of the pixel art is 4 cm on a figure. The lines keep that weight at any zoom.
    fn lines(&self, pixels_per_metre: f32) -> Lines {
        Lines {
            style: self.model.style,
            edge: (2.6 / pixels_per_metre).clamp(0.062, 0.11),
        }
    }
    /// Moves the body on and returns its surfaces with their points in room metres.
    #[allow(clippy::too_many_arguments)]
    fn pose(
        &mut self,
        clips: &ClipSet,
        to: &Placement,
        heading: f32,
        seconds: f32,
        pixels_per_metre: f32,
        still: bool,
        random: &mut Seeded,
    ) -> Vec<(Surface<'_>, Vec<Vec3>)> {
        let model = &self.model;
        let walking = to.speed > 0.;
        // A parcel is in the hands on the way as well.
        let gait = if to.clip == "deliver" {
            "carry"
        } else {
            "walk"
        };
        let walk = clips.get(clips.resolve(gait, &to.character).1);
        let stride = walk.speed * ACTOR_SCALE * model.height / NOMINAL_HEIGHT;
        let rate = if stride > 0. {
            (to.speed / stride).clamp(0.3, 2.5)
        } else {
            1.
        };
        self.animator
            .play(clips, if walking { gait } else { to.clip });
        self.animator.update(clips, seconds, rate, still);
        self.face
            .update(seconds, self.animator.current(), still, random);
        let mut pose = clips.pose(model, &self.animator.layers());
        if !still {
            let target = to.look.map(|(x, z)| (x - to.x).atan2(z - to.z) - heading);
            self.gaze
                .update(seconds, self.animator.current(), target, random);
            self.gaze.apply(model, &mut pose, heading);
        }
        let (sin, cos) = (heading / 2.).sin_cos();
        let turn = Mat4::from_trs([0.; 3], [0., sin, 0., cos], [ACTOR_SCALE; 3]);
        // On a chair and at a station the hands must stay where the furniture is.
        let upright = if UPRIGHT.contains(&self.animator.current()) {
            1.
        } else {
            self.animator.sunk(clips)
        };
        let ease = if still {
            1.
        } else {
            1. - (-8. * seconds).exp()
        };
        self.leaning += (1. - upright - self.leaning) * ease;
        let forward = FORWARD * self.leaning / 3f32.sqrt();
        // About the line across the screen, so that the face rises toward the viewer.
        let (sin, cos) = (self.lean.unwrap_or(LEAN * self.leaning) / 2.).sin_cos();
        let across = sin * std::f32::consts::FRAC_1_SQRT_2;
        let at = [to.x + forward, forward, to.z + forward];
        let actor = Mat4::from_trs(at, [-across, 0., across, cos], [1.; 3]).mul(&turn);
        let mut world = globals(&model.nodes, &model.order, &pose, &actor);
        if !still {
            self.springs.update(model, &mut pose, &mut world, seconds);
        }
        // Low on a chair, and lower still for a nap on the floor.
        let head = model.bones["head"];
        self.top = model.height * ACTOR_SCALE + world[head].0[3][1]
            - forward
            - model.head_height * ACTOR_SCALE;
        let ink = (1.4 / pixels_per_metre).clamp(0.034, 0.06) / ACTOR_SCALE;
        let small = pixels_per_metre * NOMINAL_HEIGHT * ACTOR_SCALE < SMALL;
        let props = &self.animator.clip(clips).props;
        let mut out = vec![];
        for mesh in &model.meshes {
            if mesh.prop.as_ref().is_some_and(|p| !props.contains(p)) {
                continue;
            }
            let mesh = mesh.small.as_deref().filter(|_| small).unwrap_or(mesh);
            let (points, normals, shell) = model.deform(mesh, &world, &self.face.weights, ink);
            let surface = |paint, normals| Surface {
                points: vec![],
                floor: vec![],
                normals,
                colors: &mesh.color,
                triangles: &mesh.triangles,
                paint,
                look: mesh.look,
                two_sided: mesh.two_sided,
                edged: mesh.outlined,
            };
            let paint = if mesh.flat { Paint::Flat } else { Paint::Toon };
            out.push((surface(paint, normals), points));
            // At a small size the edge alone reads better.
            if mesh.outlined && !small {
                out.push((surface(Paint::Ink, vec![]), shell));
            }
        }
        out
    }
}
