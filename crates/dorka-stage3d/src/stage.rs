//! Keeps the cast and draws every character of one frame.
use crate::{
    ACTOR_SCALE, NOMINAL_HEIGHT,
    animator::Animator,
    clips::ClipSet,
    face::{Face, Seeded},
    model::{Model, globals},
    raster::{Canvas, Paint, Sprite, Surface, cast, to_view},
    springs::Springs,
    world::{World, project},
};
use anyhow::{Context, Result};
use avatar3d::{Mat4, Vec3};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
    sync::Arc,
};

const TURN_RATE: f32 = 11.;
const TELEPORT: f32 = 1.5;
const RING_RADIUS: f32 = 0.82;

/// Characters and clips on disk.
pub struct Library {
    pub clips: ClipSet,
    models: HashMap<String, Arc<Model>>,
}
impl Library {
    /// Reads every `<id>.glb` next to `clips.glb`. A broken character is left out and
    /// reported, so it falls back to its 2D picture.
    pub fn load(folder: &Path) -> Result<(Self, Vec<String>)> {
        let read = |name: &str| {
            std::fs::read(folder.join(name)).with_context(|| format!("cannot read {name}"))
        };
        let clips = ClipSet::from_glb(&read("clips.glb")?, &read("clips.json")?)?;
        let (mut models, mut problems) = (HashMap::new(), vec![]);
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
                    models.insert(id, Arc::new(model));
                }
                Err(error) => problems.push(format!("{id}: {error}")),
            }
        }
        Ok((Self { clips, models }, problems))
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
    /// Shown when the character has no 3D model.
    pub sprite: Option<Sprite>,
}
/// One drawn character. `left` and `top` are pixels from the corner of the room picture.
pub struct Tile {
    pub id: String,
    pub left: i32,
    pub top: i32,
    pub width: usize,
    pub height: usize,
    /// Straight-alpha BGRA.
    pub pixels: Vec<u8>,
    pub three_d: bool,
}

struct Body {
    model: Arc<Model>,
    animator: Animator,
    face: Face,
    springs: Springs,
}
struct Actor {
    character: String,
    random: Seeded,
    body: Option<Body>,
    at: (f32, f32),
    heading: f32,
    placed: bool,
}

pub struct Stage {
    world: World,
    library: Library,
    actors: HashMap<String, Actor>,
}
impl Stage {
    pub fn new(world: World, library: Library) -> Self {
        Self {
            world,
            library,
            actors: HashMap::new(),
        }
    }
    /// Advances the cast to `placements` and draws it, furthest worker first.
    pub fn frame(
        &mut self,
        seconds: f32,
        placements: &[Placement],
        pixels_per_metre: f32,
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
        let mut jobs: Vec<(&Placement, &mut Actor, Option<Tile>)> = self
            .actors
            .iter_mut()
            .filter_map(|(id, actor)| {
                placements
                    .iter()
                    .find(|p| &p.id == id)
                    .map(|p| (p, actor, None))
            })
            .collect();
        jobs.sort_by(|(a, ..), (b, ..)| (a.x + a.z).total_cmp(&(b.x + b.z)).then(a.id.cmp(&b.id)));
        let threads = std::thread::available_parallelism()
            .map_or(1, |n| n.get())
            .clamp(1, 4);
        let (world, clips) = (&self.world, &self.library.clips);
        // Deal the workers out in turn, so that a 3D crowd in one corner is shared evenly.
        let mut hands: Vec<Vec<_>> = (0..threads).map(|_| vec![]).collect();
        for (i, job) in jobs.iter_mut().enumerate() {
            hands[i % threads].push(job);
        }
        std::thread::scope(|scope| {
            for hand in hands.into_iter().filter(|h| !h.is_empty()) {
                scope.spawn(move || {
                    for (placement, actor, tile) in hand {
                        *tile =
                            actor.draw(world, clips, placement, seconds, pixels_per_metre, still);
                    }
                });
            }
        });
        jobs.into_iter().filter_map(|(_, _, tile)| tile).collect()
    }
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
    fn new(id: &str, character: &str, library: &Library) -> Self {
        let mut random = Seeded::new(id);
        let body = library.models.get(character).map(|model| Body {
            model: model.clone(),
            animator: Animator::new(random.next()),
            face: Face::new(&mut random),
            springs: Springs::new(model),
        });
        Self {
            character: character.to_owned(),
            random,
            body,
            at: (0., 0.),
            heading: 0.,
            placed: false,
        }
    }

    fn draw(
        &mut self,
        world: &World,
        clips: &ClipSet,
        to: &Placement,
        seconds: f32,
        pixels_per_metre: f32,
        still: bool,
    ) -> Option<Tile> {
        let jump = !self.placed || (to.x - self.at.0).hypot(to.z - self.at.1) > TELEPORT;
        let turn = to.heading - self.heading;
        let turn = turn.sin().atan2(turn.cos());
        self.heading += if jump || still {
            turn
        } else {
            turn * (1. - (-TURN_RATE * seconds).exp())
        };
        self.at = (to.x, to.z);
        self.placed = true;
        let base = [to.x, 0., to.z];
        let (x, y) = world.place(base);
        let foot = [x, y, project(base)[2]];
        let reach = RING_RADIUS;
        let mut bounds = [x - reach, y - reach * 0.58, x + reach, y + reach * 0.58];
        let mark = |canvas: &mut Canvas| {
            if let Some(ring) = to.ring {
                canvas.floor(foot, RING_RADIUS, |d| ring_paint(ring, d));
            }
        };
        let canvas = match &mut self.body {
            Some(body) => {
                if jump {
                    body.springs.reset();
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
                let floor: Vec<Vec<Vec3>> = surfaces
                    .iter()
                    .map(|(s, points)| match s.paint {
                        Paint::Ink => vec![],
                        _ => to_view(world, &cast(points)),
                    })
                    .collect();
                let surfaces: Vec<Surface> = surfaces
                    .into_iter()
                    .map(|(s, points)| Surface {
                        points: to_view(world, &points),
                        ..s
                    })
                    .collect();
                let all = floor
                    .iter()
                    .flatten()
                    .chain(surfaces.iter().flat_map(|s| &s.points));
                for p in all {
                    bounds = [
                        bounds[0].min(p[0]),
                        bounds[1].min(p[1]),
                        bounds[2].max(p[0]),
                        bounds[3].max(p[1]),
                    ];
                }
                let mut canvas = Canvas::new(world, bounds, pixels_per_metre)?;
                mark(&mut canvas);
                let mut mask = vec![];
                for (surface, floor) in surfaces.iter().zip(&floor).filter(|(_, f)| !f.is_empty()) {
                    canvas.shadow(floor, surface.triangles, &mut mask);
                }
                canvas.darken(&mask);
                for surface in &surfaces {
                    canvas.surface(surface);
                }
                canvas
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
                let mut canvas = Canvas::new(world, bounds, pixels_per_metre)?;
                mark(&mut canvas);
                canvas.floor(foot, 0.6, |d| {
                    [10., 14., 30., 0.5 * (1. - d / 0.6).min(0.8)]
                });
                canvas.sprite(foot, sprite);
                canvas
            }
        };
        let (left, top, width, height, pixels) = canvas.finish();
        Some(Tile {
            id: to.id.clone(),
            left,
            top,
            width,
            height,
            pixels,
            three_d: self.body.is_some(),
        })
    }
}

impl Body {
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
        let stride =
            clips.get(clips.resolve("walk")).speed * ACTOR_SCALE * model.height / NOMINAL_HEIGHT;
        let rate = if stride > 0. {
            (to.speed / stride).clamp(0.3, 2.5)
        } else {
            1.
        };
        self.animator
            .play(clips, if walking { "walk" } else { to.clip });
        self.animator.update(clips, seconds, rate, still);
        self.face
            .update(seconds, self.animator.current(), still, random);
        let mut pose = clips.pose(model, &self.animator.layers());
        let (sin, cos) = (heading / 2.).sin_cos();
        let actor = Mat4::from_trs([to.x, 0., to.z], [0., sin, 0., cos], [ACTOR_SCALE; 3]);
        let mut world = globals(&model.nodes, &model.order, &pose, &actor);
        if !still {
            self.springs.update(model, &mut pose, &mut world, seconds);
        }
        // 2 cm on the floor, but never thinner than about one pixel.
        let ink = (1.1 / pixels_per_metre).clamp(0.02, 0.05) / ACTOR_SCALE;
        let props = &clips.get(self.animator.current()).props;
        let mut out = vec![];
        for mesh in &model.meshes {
            if mesh.prop.as_ref().is_some_and(|p| !props.contains(p)) {
                continue;
            }
            let (points, normals, shell) = model.deform(mesh, &world, &self.face.weights, ink);
            let surface = |paint, normals| Surface {
                points: vec![],
                normals,
                colors: &mesh.color,
                triangles: &mesh.triangles,
                paint,
                two_sided: mesh.two_sided,
            };
            let paint = if mesh.flat { Paint::Flat } else { Paint::Toon };
            out.push((surface(paint, normals), points));
            if mesh.outlined {
                out.push((surface(Paint::Ink, vec![]), shell));
            }
        }
        out
    }
}
