//! What moves in the room without being a worker: machines, the cleaning robot, passing
//! shuttles, screens and the light in doorways. `moving.json` holds the shapes of the web
//! room; the motion follows `room/furniture.ts`, `room/life.ts` and `room/materials.ts`.
use crate::{
    effects::Events,
    raster::{
        Canvas, FINE, Paint, Surface, cast, encode_linear, linear, look, smoothstep, to_view,
    },
    stage::Tile,
    world::{World, project},
};
use anyhow::{Context, Result};
use avatar3d::{Mat4, Vec3, add, normalize, scale};
use serde::Deserialize;
use std::{f32::consts::PI, path::Path, sync::Arc};

/// Activity of a room that the picture was baked with.
const BAKED: f32 = 0.7;
/// Seconds until a doorway or a desk is dark again.
const DOOR_FADE: f32 = 1.1;
const DESK_FADE: f32 = 1.6;
/// Seconds that a room celebrates a finished task.
const CHEER: f32 = 1.8;
/// Edge of a floor cell in metres.
const CELL: f32 = 1.6;
/// Every screen is redrawn once in this many frames.
const SCREEN_TURNS: usize = 5;
const ROBOT_SPEED: f32 = 1.3;
/// Two corners of the robot's path and the one between them, in metres.
const ROBOT_PATH: [[f32; 2]; 3] = [[-23.2, 16.4], [24.4, 16.4], [24.4, -15.04]];
/// Seconds that the robot takes to turn on the spot.
const ROBOT_TURN: f32 = 1.4;

/// The clips of the stations whose moving parts respond to somebody.
const STATIONS: [&str; 3] = ["pet", "repair", "workout"];
/// Metres per second of the treadmill, and between two stripes on it.
const BELT: f32 = 2.6;
const STRIPES: f32 = 0.38;
/// Radius of the shadow under the ball, in metres.
const SHADE: f32 = 0.17;
/// Where the cleaning robot is, and its heading, as `place` in `room/life.ts`. It drives to a
/// stop, turns on the spot and goes on: along the front, round the corner, to the end and back.
fn robot(time: f32) -> ([f32; 2], f32) {
    let [start, corner, end] = ROBOT_PATH;
    let legs = [
        (start, corner, PI / 2., PI / 2.),
        (corner, end, PI, PI),
        (end, corner, 2. * PI, -PI / 2.),
        (corner, start, 1.5 * PI, PI),
    ];
    let drive =
        |from: [f32; 2], to: [f32; 2]| (to[0] - from[0]).hypot(to[1] - from[1]) / ROBOT_SPEED;
    let lap: f32 = legs.iter().map(|l| drive(l.0, l.1) + ROBOT_TURN).sum();
    let mut t = (time + 20.) % lap;
    let mut leg = 0;
    while leg < 3 && t >= drive(legs[leg].0, legs[leg].1) + ROBOT_TURN {
        t -= drive(legs[leg].0, legs[leg].1) + ROBOT_TURN;
        leg += 1;
    }
    let (from, to, face, turn) = legs[leg];
    let along = (t / drive(from, to)).min(1.);
    let turned = ((t - drive(from, to)) / ROBOT_TURN).clamp(0., 1.);
    let turned = turned * turned * (3. - 2. * turned);
    let at = [0, 1].map(|i| from[i] + (to[i] - from[i]) * along);
    (at, face + turn * turned + (time * 2.).sin() * 0.06)
}

#[cfg(test)]
mod robot_tests {
    use super::*;

    #[test]
    fn the_ball_follows_its_path_and_rests() {
        let rally = Rally {
            path: vec![
                [0., 1., 0., 0.],
                [1., 1., 0., 0.7],
                [2., 1., 0., 0.7],
                [1., 1., 0., 0.],
            ],
            rest: [5.; 4],
        };
        assert_eq!(rally.at(None), [5.; 4]);
        assert_eq!(rally.at(Some(0.375)), [1.5, 1., 0., 0.7]);
        assert_eq!(rally.at(Some(0.875)), [0.5, 1., 0., 0.]);
        assert_eq!(Rally::default().at(Some(0.5)), [0.; 4]);
    }

    #[test]
    fn robot_never_jumps() {
        for i in 0..4000 {
            let time = i as f32 * 0.05;
            let (a, b) = (robot(time), robot(time + 0.05));
            let moved = (b.0[0] - a.0[0]).hypot(b.0[1] - a.0[1]);
            let turned = (b.1 - a.1 + PI).rem_euclid(2. * PI) - PI;
            assert!(
                moved < 0.07 && turned.abs() < 0.2,
                "{time}: {moved} {turned}"
            );
        }
    }
}

#[derive(Deserialize)]
struct File {
    parts: Vec<PartFile>,
    lights: Vec<Light>,
    screens: Vec<ScreenFile>,
    #[serde(default)]
    rally: Rally,
}
/// The way of the ball while two people play, as in `room/rally.ts`.
#[derive(Default, Deserialize)]
struct Rally {
    /// Places in equal steps over one loop of the clip: x, y, z, and the height of the shadow
    /// below or 0 beside the table.
    path: Vec<[f32; 4]>,
    /// Where it lies while nobody plays.
    rest: [f32; 4],
}
impl Rally {
    fn at(&self, share: Option<f32>) -> [f32; 4] {
        let Some(share) = share.filter(|_| !self.path.is_empty()) else {
            return self.rest;
        };
        let at = share.rem_euclid(1.) * self.path.len() as f32;
        let from = self.path[at as usize % self.path.len()];
        let to = self.path[(at as usize + 1) % self.path.len()];
        let mut place: [f32; 4] = std::array::from_fn(|i| from[i] + (to[i] - from[i]) * at.fract());
        place[3] = from[3];
        place
    }
}
#[derive(Deserialize)]
struct PartFile {
    name: String,
    room: String,
    parent: Option<usize>,
    at: Vec3,
    /// Heading of the station that it belongs to.
    #[serde(default)]
    turn: f32,
    shapes: Vec<ShapeFile>,
}
#[derive(Deserialize)]
struct ShapeFile {
    surface: String,
    vertices: Vec<f32>,
    triangles: Vec<u32>,
}
#[derive(Deserialize)]
struct ScreenFile {
    room: String,
    kind: u8,
    seed: f32,
    aspect: f32,
    color: u32,
    /// Top left, top right and bottom left.
    corners: [Vec3; 3],
}

struct Shape {
    paint: Paint,
    points: Vec<Vec3>,
    normals: Vec<Vec3>,
    colors: Vec<Vec3>,
    /// The colours at the present brightness of the room.
    lit: Vec<Vec3>,
    triangles: Vec<[u32; 3]>,
}
struct Part {
    motion: Motion,
    /// Index in `rooms`.
    room: Option<usize>,
    parent: Option<usize>,
    at: Vec3,
    turn: f32,
    shapes: Vec<Shape>,
}
#[derive(Clone, Copy, PartialEq)]
enum Motion {
    Rest,
    Gem,
    Globe,
    ArmBase,
    ArmLower,
    ArmUpper,
    Drone,
    Cat,
    CatHead,
    CatTail,
    /// The head of the robot that waits for repair.
    Broken,
    /// The stripes on the treadmill.
    Belt,
    Robot,
    Card,
    Sheet,
    Hand,
    Strand,
    Earth,
    /// The ball on the table for two.
    Ball,
    Fireflies(f32),
    /// Number of the flight.
    Shuttle(usize),
}
struct Screen {
    room: Option<usize>,
    kind: u8,
    seed: f32,
    aspect: f32,
    color: Vec3,
    patch: Patch,
}
/// A patch that flashes and fades: a floor cell in a doorway, or the glow on a desk.
#[derive(Deserialize)]
struct Light {
    /// Middle of the patch in the room, in metres.
    at: Vec3,
    /// From the middle to two neighbouring edges.
    across: Vec3,
    along: Vec3,
    /// sRGB
    color: u32,
    /// Round, and gone at the rim.
    round: bool,
    /// Where feet or hands set it off.
    spot: [f32; 2],
    /// From 0 to 1.
    #[serde(skip)]
    level: f32,
}

/// A flat parallelogram in view metres: a corner and the steps along its two sides.
struct Patch {
    corner: Vec3,
    right: Vec3,
    down: Vec3,
}
#[derive(Default)]
pub struct Moving {
    parts: Vec<Part>,
    screens: Vec<Screen>,
    lights: Vec<Light>,
    rooms: Vec<String>,
    /// How much each of `STATIONS` is in use, and how far the belt has run.
    used: [f32; 3],
    belt: f32,
    rally: Rally,
    /// How far the present game is in its loop.
    share: Option<f32>,
    activity: Vec<f32>,
    /// 1 when a task was finished in the room, then falling to 0.
    cheer: Vec<f32>,
    time: f32,
    turn: usize,
    /// Last picture of every screen, with the scale that it was drawn at.
    drawn: Vec<Option<(f32, Tile)>>,
}
impl Moving {
    /// Reads `moving.json` from the baked folder.
    pub fn load(folder: &Path, world: &World) -> Result<Self> {
        let bytes = std::fs::read(folder.join("moving.json")).context("cannot read moving.json")?;
        let file: File = serde_json::from_slice(&bytes)?;
        let mut rooms: Vec<String> = vec![];
        let mut room = |id: &str| {
            (!id.is_empty()).then(|| {
                rooms.iter().position(|r| r == id).unwrap_or_else(|| {
                    rooms.push(id.to_owned());
                    rooms.len() - 1
                })
            })
        };
        let mut flights = 0..;
        let mut parts = vec![];
        for p in file.parts {
            let motion = match p.name.as_str() {
                "sample_chamber-0" => Motion::Gem,
                "briefing_table-0" => Motion::Globe,
                "fabricator-0" => Motion::ArmBase,
                "fabricator-1" => Motion::ArmLower,
                "fabricator-2" => Motion::ArmUpper,
                "drone_dock-0" => Motion::Drone,
                "pet-0" => Motion::Cat,
                "pet-1" => Motion::CatHead,
                "pet-2" => Motion::CatTail,
                "repair-0" => Motion::Broken,
                "workout-0" => Motion::Belt,
                "robot" => Motion::Robot,
                "card" => Motion::Card,
                "sheet" => Motion::Sheet,
                "hand" => Motion::Hand,
                "strand" => Motion::Strand,
                "earth" => Motion::Earth,
                "ball" => Motion::Ball,
                "fireflies-0" => Motion::Fireflies(0.),
                "fireflies-1" => Motion::Fireflies(1.),
                "shuttle" => Motion::Shuttle(flights.next().unwrap_or(0)),
                // A machine that is new on the web stands still until its motion is added here.
                _ => Motion::Rest,
            };
            anyhow::ensure!(
                p.parent.is_none_or(|i| i < parts.len()),
                "moving.json lists {} before its parent",
                p.name
            );
            parts.push(Part {
                motion,
                room: room(&p.room),
                parent: p.parent,
                at: p.at,
                turn: p.turn,
                shapes: p.shapes.into_iter().map(shape).collect::<Result<_>>()?,
            });
        }
        let screens: Vec<Screen> = file
            .screens
            .into_iter()
            .map(|s| Screen {
                room: room(&s.room),
                kind: s.kind,
                seed: s.seed,
                aspect: s.aspect,
                color: linear(s.color),
                patch: Patch::new(world, s.corners),
            })
            .collect();
        Ok(Self {
            parts,
            drawn: screens.iter().map(|_| None).collect(),
            screens,
            lights: file.lights,
            rally: file.rally,
            activity: vec![0.; rooms.len()],
            cheer: vec![0.; rooms.len()],
            rooms,
            ..Self::default()
        })
    }

    /// Lights the doorways that somebody walks through and the desks where somebody works.
    /// Signs and screens swell for a moment where a task was finished.
    pub(crate) fn react(&mut self, events: &Events) {
        for (cheer, room) in self.cheer.iter_mut().zip(&self.rooms) {
            if events.finished.contains(room) {
                *cheer = 1.;
            }
        }
        for light in &mut self.lights {
            let (places, reach) = if light.round {
                (&events.works, 0.3)
            } else {
                (&events.steps, CELL * 1.25)
            };
            let near = |(x, z): &(f32, f32)| (light.spot[0] - x).hypot(light.spot[1] - z) < reach;
            if places.iter().any(near) {
                light.level = 1.;
            }
        }
    }
    /// Moves everything on. `life` tells how much goes on in a room, 0 to 1, and `used`
    /// whether somebody is busy at the station for a clip.
    pub(crate) fn update(
        &mut self,
        seconds: f32,
        life: impl Fn(&str) -> f32,
        used: impl Fn(&str) -> bool,
        still: bool,
    ) {
        for (level, clip) in self.used.iter_mut().zip(STATIONS) {
            *level = if still {
                0.
            } else {
                *level + (f32::from(used(clip)) - *level) * (1. - (-seconds * 5.).exp())
            };
        }
        self.belt = (self.belt + seconds * self.used[2] * BELT) % STRIPES;
        for (level, room) in self.activity.iter_mut().zip(&self.rooms) {
            let wanted = life(room);
            *level += (wanted - *level)
                * if still {
                    1.
                } else {
                    1. - (-seconds * 3.).exp()
                };
        }
        for cheer in &mut self.cheer {
            *cheer = if still {
                0.
            } else {
                (*cheer - seconds / CHEER).max(0.)
            };
        }
        if !still {
            self.time += seconds;
        }
        for light in &mut self.lights {
            let fade = if light.round { DESK_FADE } else { DOOR_FADE };
            light.level = (light.level - seconds / fade).max(0.);
        }
        self.turn += 1;
    }

    /// Lets the ball fly. At 0 the player at one end hits it and at 0.5 the other one. Without a
    /// game it lies on the table.
    pub(crate) fn rally(&mut self, share: Option<f32>) {
        self.share = share;
    }

    /// How lively a room is now.
    fn level(&self, room: usize) -> f32 {
        self.activity[room] + (self.cheer[room] * std::f32::consts::PI).sin() * 0.9
    }
    /// Draws the lights and screens, then the machines and vehicles. Only one share of the
    /// screens is new.
    pub(crate) fn draw(
        &mut self,
        world: &World,
        pixels_per_metre: f32,
        view: Option<[f32; 4]>,
        still: bool,
    ) -> (Vec<Tile>, Vec<Tile>) {
        let seen = |[left, top, right, bottom]: [f32; 4]| {
            view.is_none_or(|v| left < v[2] && right > v[0] && top < v[3] && bottom > v[1])
        };
        let mut flat = vec![];
        // The headlights of the robot, on the floor ahead of it.
        let ([x, z], heading) = robot(self.time);
        let (sin, cos) = heading.sin_cos();
        let has_robot = self.parts.iter().any(|p| matches!(p.motion, Motion::Robot));
        let beams = [
            (0.75, 1.3, 1.3, 0xffffff, 0.75),
            (0.45, 0.9, 1.1, 0x7ff0ff, 0.85),
        ]
        .into_iter()
        .filter(|_| has_robot)
        .map(|(width, length, ahead, color, level)| Light {
            at: [x + sin * ahead, 0.04, z + cos * ahead],
            across: [cos * width, 0., -sin * width],
            along: [sin * length, 0., cos * length],
            color,
            round: true,
            level,
            spot: [x, z],
        })
        .collect::<Vec<_>>();
        for light in self.lights.iter().chain(&beams).filter(|l| l.level > 0.) {
            let corner = |across: f32, along: f32| -> Vec3 {
                std::array::from_fn(|n| {
                    light.at[n] + light.across[n] * across + light.along[n] * along
                })
            };
            let patch = Patch::new(world, [corner(-1., -1.), corner(1., -1.), corner(-1., 1.)]);
            if !seen(patch.bounds()) {
                continue;
            }
            let [r, g, b] = [16, 8, 0].map(|shift| (light.color >> shift) as u8);
            let strength = light.level * light.level * 255.;
            flat.push(patch.draw(world, pixels_per_metre, |u, v| {
                let share = if light.round {
                    0.65 * (1. - (u * 2. - 1.).hypot(v * 2. - 1.)).max(0.)
                } else {
                    0.5
                };
                [b, g, r, (strength * share) as u8]
            }));
        }
        let ball = self.rally.at(self.share.filter(|_| !still));
        if ball[3] > 0. {
            let corner = |x: f32, z: f32| [ball[0] + x, ball[3], ball[2] + z];
            let patch = Patch::new(
                world,
                [
                    corner(-SHADE, -SHADE),
                    corner(SHADE, -SHADE),
                    corner(-SHADE, SHADE),
                ],
            );
            if seen(patch.bounds()) {
                flat.push(patch.draw(world, pixels_per_metre, |u, v| {
                    let share = (1.4 * (1. - (u * 2. - 1.).hypot(v * 2. - 1.))).clamp(0., 1.);
                    [23, 8, 5, (150. * share) as u8]
                }));
            }
        }
        // The picture already shows them at rest.
        if !still {
            for (i, screen) in self.screens.iter().enumerate() {
                if !seen(screen.patch.bounds()) {
                    self.drawn[i] = None;
                    continue;
                }
                let level = screen.room.map_or(BAKED, |r| self.level(r));
                let old = &mut self.drawn[i];
                if i % SCREEN_TURNS == self.turn % SCREEN_TURNS
                    || old.as_ref().is_none_or(|(at, _)| *at != pixels_per_metre)
                {
                    let tile = screen.draw(world, pixels_per_metre, self.time, level);
                    *old = Some((pixels_per_metre, tile));
                }
                flat.extend(old.as_ref().map(|(_, tile)| tile.clone()));
            }
        }
        let mut places: Vec<Option<Mat4>> = vec![];
        for part in &self.parts {
            let level = match part.motion {
                Motion::Cat | Motion::CatHead | Motion::CatTail => self.used[0],
                Motion::Broken => self.used[1],
                Motion::Belt => self.belt,
                _ => part.room.filter(|_| !still).map_or(0., |r| self.level(r)),
            };
            let above = part.parent.map(|p| places[p]);
            let own = if part.motion == Motion::Ball {
                Some(turned([ball[0], ball[1], ball[2]], [0.; 3]))
            } else if part.turn == 0. {
                pose(part.motion, part.at, self.time, level)
            } else {
                let frame = turned(part.at, [0., part.turn, 0.]);
                pose(part.motion, [0.; 3], self.time, level).map(|own| frame.mul(&own))
            };
            places.push(match above {
                Some(above) => above.zip(own).map(|(a, b)| a.mul(&b)),
                None => own,
            });
        }
        let mut tiles = vec![];
        let children: Vec<Option<usize>> = self.parts.iter().map(|p| p.parent).collect();
        for root in 0..self.parts.len() {
            if children[root].is_some() {
                continue;
            }
            // Parts of one machine share a picture, so that they hide each other.
            let top = |mut i: usize| {
                while let Some(parent) = children[i] {
                    i = parent;
                }
                i
            };
            let vehicle = matches!(self.parts[root].motion, Motion::Shuttle(_));
            // The shadow of the ball is on the table and not on the floor.
            let airborne = vehicle || self.parts[root].motion == Motion::Ball;
            let Some(base) = places[root] else { continue };
            let mut surfaces = vec![];
            for (i, part) in self.parts.iter_mut().enumerate() {
                if top(i) != root {
                    continue;
                }
                let Some(place) = places[i] else { continue };
                let glow = 0.72 + 0.75 * part.room.map_or(0.5, |r| self.activity[r]);
                for shape in &mut part.shapes {
                    if shape.paint == Paint::Flat {
                        for (to, from) in shape.lit.iter_mut().zip(&shape.colors) {
                            *to = neutral(scale(*from, glow));
                        }
                    }
                    surfaces.push(shape.place(world, &place, !airborne));
                }
            }
            let mut bounds = [f32::MAX, f32::MAX, f32::MIN, f32::MIN];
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
            if !seen(bounds) {
                continue;
            }
            let Some(mut canvas) = Canvas::new(world, bounds, pixels_per_metre, FINE) else {
                continue;
            };
            let at = base.point([0.; 3]);
            if !airborne {
                for surface in surfaces.iter().filter(|s| s.paint == Paint::Toon) {
                    canvas.shadow(surface);
                }
                let foot = [at[0], 0., at[2]];
                let (x, y) = world.place(foot);
                canvas.darken([x, y, project(foot)[2]]);
            }
            let body = canvas.body(surfaces, None);
            let (left, top, width, height, pixels) = canvas.finish(Some(body));
            tiles.push(Tile {
                id: String::new(),
                left,
                top,
                width,
                height,
                pixels: Arc::new(pixels),
                three_d: true,
                seated: false,
                cheering: false,
                // Shuttles pass behind everything.
                near: if vehicle { f32::MIN } else { at[0] + at[2] },
            });
        }
        (flat, tiles)
    }
}

fn shape(file: ShapeFile) -> Result<Shape> {
    let count = file.vertices.len() / 7;
    anyhow::ensure!(
        file.triangles.len() % 3 == 0 && file.triangles.iter().all(|&i| (i as usize) < count),
        "moving.json has a broken shape"
    );
    let vertices = || file.vertices.chunks_exact(7);
    let colors: Vec<Vec3> = vertices().map(|v| linear(v[6] as u32)).collect();
    Ok(Shape {
        paint: match file.surface.as_str() {
            "glow" => Paint::Flat,
            "ink" => Paint::Ink,
            _ => Paint::Toon,
        },
        points: vertices().map(|v| [v[0], v[1], v[2]]).collect(),
        normals: vertices().map(|v| [v[3], v[4], v[5]]).collect(),
        lit: colors.clone(),
        colors,
        triangles: file
            .triangles
            .chunks_exact(3)
            .map(|t| [t[0], t[1], t[2]])
            .collect(),
    })
}
impl Shape {
    fn place(&self, world: &World, place: &Mat4, shadow: bool) -> Surface<'_> {
        let points: Vec<Vec3> = self.points.iter().map(|&p| place.point(p)).collect();
        let origin = place.point([0.; 3]);
        let turned = |&n: &Vec3| {
            let to = place.point(n);
            normalize(std::array::from_fn(|k| to[k] - origin[k]))
        };
        Surface {
            floor: if self.paint == Paint::Toon && shadow {
                cast(world, &points)
            } else {
                // The cel shader asks for it; far below any shadow.
                vec![to_view(world, &[origin])[0]; points.len()]
            },
            points: to_view(world, &points),
            normals: self.normals.iter().map(turned).collect(),
            colors: &self.lit,
            triangles: &self.triangles,
            paint: self.paint,
            look: look(""),
            two_sided: false,
            edged: false,
        }
    }
}

/// Rotation about X, then Y, then Z, in the order of three.js.
fn turned(at: Vec3, [x, y, z]: Vec3) -> Mat4 {
    let about = |axis: usize, angle: f32, t: Vec3| {
        let (sin, cos) = (angle / 2.).sin_cos();
        let mut q = [0., 0., 0., cos];
        q[axis] = sin;
        Mat4::from_trs(t, q, [1.; 3])
    };
    about(0, x, at)
        .mul(&about(1, y, [0.; 3]))
        .mul(&about(2, z, [0.; 3]))
}
/// Where a part is, or nothing while it is away. `l` is the activity of its room.
fn pose(motion: Motion, at: Vec3, t: f32, l: f32) -> Option<Mat4> {
    let lift = |by: f32| [at[0], at[1] + by, at[2]];
    Some(match motion {
        Motion::Rest | Motion::Ball => turned(at, [0.; 3]),
        Motion::Gem => turned(lift((t * 1.3).sin() * 0.06), [0., t * (0.4 + l), 0.]),
        Motion::Globe => turned(lift(t.sin() * 0.06), [0., t * (0.25 + l * 0.8), 0.35]),
        Motion::ArmBase => turned(at, [0., 0.25 + (t * (0.5 + l)).sin() * 0.55, 0.]),
        Motion::ArmLower => turned(at, [0., 0., -0.55 + (t * (0.8 + l) + 1.).sin() * 0.16]),
        Motion::ArmUpper => turned(at, [0., 0., -1.75 + (t * (1.1 + l)).sin() * 0.22]),
        Motion::Drone => turned(
            lift((t * 1.7).sin() * 0.12 + l * 0.35),
            [0., (t * 0.5).sin() * 0.6, (t * 1.1).sin() * 0.05],
        ),
        // The stations, see `room/stations.ts`.
        Motion::Cat => turned(lift((t * 1.6).sin() * 0.006), [0.; 3]),
        Motion::CatHead => turned(
            at,
            [
                (t * 0.8).sin() * 0.06 + l * 0.16,
                0.,
                (t * 1.3).sin() * 0.09,
            ],
        ),
        Motion::CatTail => turned(at, [0.3, 0., (t * 2.1).sin() * 0.5]),
        Motion::Broken => {
            let loose = 1. - l * 0.8;
            let twitch = (t * 0.9).sin().max(0.).powi(8) * loose;
            let nod = (t * 0.6).sin() * 0.2 * loose + twitch * (t * 22.).sin() * 0.12;
            turned(at, [0., nod, 0.22 * loose - twitch * 0.3])
        }
        // Here the level is how far the belt has run.
        Motion::Belt => turned([at[0], at[1], at[2] - l], [0.; 3]),
        // The small parts of `room/details.ts`. The file has them where they are at 0 seconds.
        Motion::Card => {
            let step = t % 14.;
            let way = smoothstep(3., 4.1, step) + smoothstep(8., 9.1, step);
            turned([at[0] + 0.86 * way, at[1], at[2]], [0.; 3])
        }
        Motion::Sheet => {
            let out = smoothstep(0., 2., t % 5.) * (l * 2.).min(1.);
            turned([at[0] + 0.34 * out, at[1], at[2]], [0.; 3])
        }
        Motion::Hand => turned(at, [0., 0., -t.floor() * PI / 30.]),
        Motion::Strand => turned(at, [0., t * (0.5 + l), 0.]),
        Motion::Earth => turned(lift((t * 0.8).sin() * 0.05), [0., t * 0.4, 0.]),
        Motion::Fireflies(n) => {
            let bob = (t * 0.9 + n * 2.).sin() - (n * 2.).sin();
            let turn = if n > 0. { -t } else { t };
            turned(lift(bob * 0.16), [0., turn * 0.35, 0.])
        }
        Motion::Robot => {
            let ([x, z], heading) = robot(t);
            turned([x, 0., z], [0., heading, 0.])
        }
        Motion::Shuttle(flight) => {
            // Metres right and up on the view, seconds between flights and before the first.
            let (from, to, period, offset) = if flight % 2 == 0 {
                ((-58., -11.), (58., -16.), 34., 6.)
            } else {
                ((58., 9.), (-58., 22.), 47., 29.)
            };
            let share = ((t + period - offset) % period) / 16.;
            if share >= 1. {
                return None;
            }
            let sky = |(right, up): (f32, f32)| -> Vec3 {
                let (side, rise) = (right / 2f32.sqrt(), up / 6f32.sqrt());
                [side - rise - 18., 2. * rise - 18., -side - rise - 18.]
            };
            let (from, to) = (sky(from), sky(to));
            let way: Vec3 = std::array::from_fn(|n| to[n] - from[n]);
            let mut at = add(from, scale(way, share));
            at[1] += (t * 1.1).sin() * 0.4;
            let [x, y, z] = normalize(way);
            turned(at, [0., x.atan2(z), 0.]).mul(&turned([0.; 3], [-y.asin(), 0., 0.]))
        }
    })
}

/// The tone curve of the web room, `NeutralToneMapping` in three.js.
fn neutral(c: Vec3) -> Vec3 {
    let low = c[0].min(c[1]).min(c[2]);
    let offset = if low < 0.08 {
        low - 6.25 * low * low
    } else {
        0.04
    };
    let c = c.map(|v| v - offset);
    let peak = c[0].max(c[1]).max(c[2]);
    let start = 0.8 - 0.04;
    if peak < start {
        return c;
    }
    let d = 1. - start;
    let new = 1. - d * d / (peak + d - start);
    let grey = 1. - 1. / (0.15 * (peak - new) + 1.);
    c.map(|v| v * new / peak * (1. - grey) + new * grey)
}

fn hash(x: f32, y: f32) -> f32 {
    ((x * 41.3 + y * 289.1).sin() * 43758.547).rem_euclid(1.)
}
fn step(edge: f32, v: f32) -> f32 {
    if v < edge { 0. } else { 1. }
}
impl Patch {
    /// From the top left, top right and bottom left corner in the room.
    fn new(world: &World, corners: [Vec3; 3]) -> Self {
        let [corner, right, down] = corners.map(|p| to_view(world, &[p])[0]);
        let step = |to: Vec3| std::array::from_fn(|n| to[n] - corner[n]);
        Self {
            corner,
            right: step(right),
            down: step(down),
        }
    }
    fn bounds(&self) -> [f32; 4] {
        let mut bounds = [f32::MAX, f32::MAX, f32::MIN, f32::MIN];
        for (u, v) in [(0., 0.), (1., 0.), (0., 1.), (1., 1.)] {
            let at = |n: usize| self.corner[n] + self.right[n] * u + self.down[n] * v;
            bounds = [
                bounds[0].min(at(0)),
                bounds[1].min(at(1)),
                bounds[2].max(at(0)),
                bounds[3].max(at(1)),
            ];
        }
        bounds
    }
    /// Paints what the room does not hide. `paint` gets the shares of the way right and down
    /// and returns BGRA.
    fn draw(
        &self,
        world: &World,
        pixels_per_metre: f32,
        paint: impl Fn(f32, f32) -> [u8; 4],
    ) -> Tile {
        let bounds = self.bounds().map(|v| v * pixels_per_metre);
        let (left, top) = (bounds[0].floor() as i32, bounds[1].floor() as i32);
        let width = (bounds[2].ceil() as i32 - left).max(1) as usize;
        let height = (bounds[3].ceil() as i32 - top).max(1) as usize;
        let mut pixels = vec![0; width * height * 4];
        let area = self.right[0] * self.down[1] - self.right[1] * self.down[0];
        for (i, pixel) in pixels.chunks_exact_mut(4).enumerate() {
            let x = (left as f32 + (i % width) as f32 + 0.5) / pixels_per_metre;
            let y = (top as f32 + (i / width) as f32 + 0.5) / pixels_per_metre;
            let (dx, dy) = (x - self.corner[0], y - self.corner[1]);
            let u = (dx * self.down[1] - dy * self.down[0]) / area;
            let v = (dy * self.right[0] - dx * self.right[1]) / area;
            if !(0. ..=1.).contains(&u) || !(0. ..=1.).contains(&v) {
                continue;
            }
            let toward = self.corner[2] + self.right[2] * u + self.down[2] * v;
            if world.depth_between(world.column(x), world.row(y)) <= toward + 0.12 {
                pixel.copy_from_slice(&paint(u, v));
            }
        }
        Tile {
            id: String::new(),
            left,
            top,
            width,
            height,
            pixels: Arc::new(pixels),
            three_d: false,
            seated: false,
            cheering: false,
            near: f32::MIN,
        }
    }
}
impl Screen {
    fn draw(&self, world: &World, pixels_per_metre: f32, time: f32, level: f32) -> Tile {
        self.patch.draw(world, pixels_per_metre, |u, v| {
            let [r, g, b] = encode_linear(neutral(self.shade(u, 1. - v, time, level)));
            [b, g, r, 255]
        })
    }
    /// `screenMaterial` in `room/materials.ts`.
    fn shade(&self, u: f32, v: f32, time: f32, level: f32) -> Vec3 {
        let (seed, aspect) = (self.seed, self.aspect);
        let t = time * 0.6;
        let ink = match self.kind {
            0 => {
                let y = v * 8. - (t * 1.6).floor();
                let row = y.floor();
                let part = y - row;
                let indent = (hash(row, seed) * 3.).floor() * 0.09 + 0.08;
                let length = 0.25 + hash(row, seed + 3.) * 0.5;
                let word = step(0.18, hash((u * 14. * aspect).floor(), row + seed));
                step(indent, u)
                    * step(u, (indent + length).min(0.93))
                    * step(0.3, part)
                    * step(part, 0.72)
                    * word
            }
            1 => {
                let n = (6. * aspect).floor();
                let i = (u * n).floor();
                let h = 0.2 + 0.6 * hash(i, seed) * (0.75 + 0.25 * (t * 2. + i * 1.7 + seed).sin());
                step(0.1, v) * step(v, 0.1 + h * 0.85) * step(0.2, (u * n).fract()) * 0.85
            }
            2 => {
                let (x, y) = ((u - 0.5) * 2. * aspect, (v - 0.5) * 2.);
                let r = x.hypot(y);
                let inside = step(r, 0.95);
                let ring = (1. - smoothstep(0., 0.05, ((r * 3.).fract() - 0.5).abs() - 0.02)) * 0.5;
                let sweep = (y.atan2(x) / (2. * PI) - t * 0.25).rem_euclid(1.).powi(6);
                (ring + sweep * 0.8) * inside
            }
            5 => {
                // Rows of invaders step from side to side above a ship that keeps firing.
                let beat = (t * 3.).floor();
                let swing = (beat % 8. - 4.).abs() * 0.045 - 0.09;
                let (x, y) = ((u - swing - 0.14) / 0.72 * 5., (v - 0.42) / 0.46 * 3.);
                let (column, row) = (x.floor(), y.floor());
                let side = (((x - column) * 7.).floor() - 3.).abs();
                let up = ((y - row) * 7.).floor() - 3.;
                let legs = (beat + column).rem_euclid(2.);
                let eye = side == 1. && up == 1.;
                let body = side <= 2. && (-1. ..=2.).contains(&up) && !eye;
                let body = body || up == -2. && side == 1. + legs;
                let there = (0. ..=4.).contains(&column) && (0. ..=2.).contains(&row);
                let alive = there
                    && hash(
                        column + (t * 0.35).floor() + seed,
                        row + (t * 0.35).floor() + seed,
                    ) >= 0.2;
                let ship = 0.5 + 0.32 * (t * 1.3).sin();
                let shot = (t * 0.9).fract();
                let fired = 0.5 + 0.32 * ((t - shot / 0.9) * 1.3).sin();
                let near = |x: f32, wide: f32, y: f32, high: f32| {
                    step((u - x).abs(), wide) * step((v - y).abs(), high)
                };
                (if body && alive { 1. } else { 0. })
                    + near(ship, 0.07, 0.12, 0.03)
                    + near(ship, 0.02, 0.16, 0.03)
                    + near(fired, 0.012, 0.2 + shot * 0.7, 0.035)
            }
            6 => {
                // A curve that climbs from left to right, filled below.
                let x = u - t * 0.02;
                let curve = 0.16
                    + 0.5 * u * u
                    + 0.09 * (x * 13. + seed).sin()
                    + 0.05 * (x * 31. + seed * 2.).sin();
                let grid = (u * 6. * aspect).fract().max((v * 5.).fract());
                1. - smoothstep(0.012, 0.028, (v - curve).abs())
                    + step(v, curve) * 0.28 * (v / curve)
                    + step(0.95, grid) * 0.12
            }
            7 => {
                // Bars of a schedule under a line that marks today.
                let row = (v * 7.).floor();
                let part = v * 7. - row;
                let from = 0.08 + 0.1 * (6. - row) + 0.08 * hash(row, seed);
                let wide = 0.2 + 0.22 * hash(row, seed + 2.);
                let done = 0.5 + 0.5 * (t * 0.4 + row).sin();
                let there = (1. ..=5.).contains(&row) && (0.28..=0.72).contains(&part);
                let bar = there && (from..=(from + wide).min(0.95)).contains(&u);
                let shade = if u < from + wide * done { 0.95 } else { 0.4 };
                let today = 0.2 + 0.6 * (t * 0.02).fract();
                (if bar { shade } else { 0. })
                    + step((u - today).abs(), 0.006) * 0.9
                    + step(0.94, (u * 8.).fract()) * 0.1
            }
            _ => {
                let line = |v: f32| (v.fract() - 0.5).abs();
                let grid = step(0.46, line(u * 8. * aspect).max(line(v * 8.))) * 0.22;
                let mut plan = 0f32;
                for i in 0..4 {
                    let i = i as f32;
                    let x = hash(i, seed) * 0.7 * aspect + 0.15 * aspect;
                    let y = 0.2 + 0.6 * hash(seed, i);
                    let edge = ((u * aspect - x).abs() - 0.16).max((v - y).abs() - 0.09);
                    plan = plan.max(step(edge.abs(), 0.018));
                }
                grid + plan * (0.7 + 0.3 * (t * 3.).sin())
            }
        };
        let edge = |v: f32| smoothstep(0., 0.04, v) * smoothstep(0., 0.04, 1. - v);
        let scan = 0.93 + 0.07 * (v * 90.).sin();
        let frame = 0.5 + 0.5 * edge(u) * edge(v);
        let dark = [0.012, 0.03, 0.06];
        std::array::from_fn(|n| {
            let base = dark[n] * 0.4 + self.color[n] * 0.13 * 0.6;
            (base + self.color[n] * ink * (0.65 + 0.75 * level)) * scan * frame
        })
    }
}
