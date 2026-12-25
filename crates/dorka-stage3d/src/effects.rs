//! Dust under walking feet, sparks over people at work, confetti for a finished task and
//! steam in the galley, as in `room/effects.ts`.
use crate::{
    face::Seeded,
    stage::Placement,
    world::{World, project},
};
use avatar3d::Vec3;
use std::{collections::HashSet, f32::consts::TAU};

/// Colours of the stars: the first two over desks, the last two for a finished task.
pub const SPARKS: [u32; 3] = [0x7ff0e6, 0xf4f6f8, 0xffd49a];
/// Colours of the confetti.
pub const CONFETTI: [u32; 6] = [0xf2b04a, 0xe06a55, 0x3fb8a8, 0x9bd86a, 0xa493d6, 0xf4f6f8];
/// Colours of music notes and of hearts.
pub const NOTES: [u32; 3] = [0xf4f6f8, 0xf2b04a, 0x7ff0e6];
pub const HEARTS: [u32; 2] = [0xe06a55, 0xff8fa8];

/// What rises or falls while somebody is busy at a station, as in `room/stations.ts`.
struct Gift {
    clip: &'static str,
    /// Seconds from one to the next.
    every: f32,
    /// Metres from the feet: to the left hand, up and ahead.
    at: Vec3,
    spray: Spray<'static>,
}
const GIFTS: [Gift; 4] = [
    Gift {
        clip: "music",
        every: 0.6,
        at: [0.2, 1.15, 1.15],
        spray: Spray {
            count: 1,
            shape: Shape::Note,
            colors: &NOTES,
            size: (0.6, 0.8),
            life: (1.8, 2.4),
            spread: 0.5,
            speed: (0.05, 0.25),
            lift: (0.8, 1.15),
            gravity: 0.,
            height: 0.,
        },
    },
    Gift {
        clip: "pet",
        every: 0.9,
        at: [0.1, 0.7, 1.15],
        spray: Spray {
            count: 1,
            shape: Shape::Heart,
            colors: &HEARTS,
            size: (0.45, 0.6),
            life: (1.4, 2.),
            spread: 0.2,
            speed: (0.05, 0.2),
            lift: (0.5, 0.8),
            gravity: 0.,
            height: 0.,
        },
    },
    Gift {
        clip: "water",
        every: 0.09,
        at: [0., 0.9, 0.92],
        spray: Spray {
            count: 3,
            shape: Shape::Puff,
            colors: &[0x9fe4ff, 0xf4f6f8],
            size: (0.16, 0.24),
            life: (0.3, 0.42),
            spread: 0.07,
            speed: (0.02, 0.12),
            lift: (-0.2, 0.),
            gravity: 5.,
            height: 0.,
        },
    },
    Gift {
        clip: "repair",
        every: 0.8,
        at: [-0.0875, 0.78, 0.6],
        spray: Spray {
            count: 3,
            shape: Shape::Star,
            colors: &SPARKS,
            size: (0.3, 0.5),
            life: (0.3, 0.55),
            spread: 0.05,
            speed: (0.4, 1.1),
            lift: (0.5, 1.3),
            gravity: 4.,
            height: 0.,
        },
    },
];
const MOST: usize = 600;
/// Metres that the light of a finished task reaches across the floor.
const WAVE: f32 = 11.;
/// What the room reacts to: points where a foot lands or somebody works, and rooms where a
/// task was finished.
#[derive(Default)]
pub(crate) struct Events {
    pub steps: Vec<(f32, f32)>,
    pub works: Vec<(f32, f32)>,
    pub finished: Vec<String>,
}

/// Seconds between puffs of dust, between sparks, and between wisps of steam.
const EVERY: [f32; 3] = [0.24, 0.45, 0.35];
const STEAM: Vec3 = [0.18, 1.5, 6.0];

/// A sign beside a head: a red bubble, a drifting z, or a bubble with 1 to 3 dots.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Sign {
    Alert,
    Sleep,
    Talk(usize),
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Shape {
    /// A soft disc.
    Puff,
    Star,
    Note,
    Heart,
    /// Rings of light that lie on the floor. They are `FLAT` times as high as wide.
    Wave,
    /// A small rectangle, turned by this many radians.
    Chip(f32),
    /// A sign, mirrored when it stands left of the head. Has its own colours.
    Sign(Sign, bool),
}
/// One particle on the room picture, in metres from its top left corner.
#[derive(Clone, Copy, Debug)]
pub struct Mote {
    pub x: f32,
    pub y: f32,
    pub size: f32,
    /// sRGB
    pub color: u32,
    pub alpha: f32,
    pub shape: Shape,
}

#[derive(Clone, Copy)]
struct Particle {
    from: Vec3,
    velocity: Vec3,
    gravity: f32,
    age: f32,
    life: f32,
    size: f32,
    color: u32,
    shape: Shape,
}
#[derive(Clone, Copy)]
struct Spray<'a> {
    count: usize,
    shape: Shape,
    colors: &'a [u32],
    size: (f32, f32),
    life: (f32, f32),
    spread: f32,
    speed: (f32, f32),
    lift: (f32, f32),
    gravity: f32,
    height: f32,
}

pub(crate) struct Effects {
    particles: Vec<Particle>,
    random: Seeded,
    clocks: [f32; 3],
    /// Seconds until the next of each of `GIFTS`.
    gifts: [f32; 4],
    /// Who celebrated in the last frame.
    cheered: HashSet<String>,
}
impl Default for Effects {
    fn default() -> Self {
        Self {
            particles: vec![],
            random: Seeded::new("effects"),
            clocks: [0.; 3],
            gifts: [0.; 4],
            cheered: HashSet::new(),
        }
    }
}
impl Effects {
    fn spray(&mut self, [x, y, z]: Vec3, s: Spray) {
        for _ in 0..s.count.min(MOST - self.particles.len()) {
            let random = &mut self.random;
            let mut between = |(a, b): (f32, f32)| a + random.next() * (b - a);
            let (sin, cos) = between((0., TAU)).sin_cos();
            let off = between((0., s.spread));
            let speed = between(s.speed);
            self.particles.push(Particle {
                from: [x + cos * off, y + s.height, z + sin * off],
                velocity: [cos * speed, between(s.lift), sin * speed],
                gravity: s.gravity,
                age: 0.,
                life: between(s.life),
                size: between(s.size),
                color: s.colors[between((0., s.colors.len() as f32 - 0.01)) as usize],
                shape: s.shape,
            });
        }
    }

    /// Moves the particles on and adds new ones.
    /// Confetti belongs to the jump, which may come after standing up.
    pub fn update(
        &mut self,
        seconds: f32,
        cast: &[Placement],
        leapt: impl Fn(&str) -> bool,
    ) -> Events {
        for p in &mut self.particles {
            p.age += seconds;
        }
        self.particles.retain(|p| p.age < p.life);
        let mut due = [false; 3];
        for ((clock, every), due) in self.clocks.iter_mut().zip(EVERY).zip(&mut due) {
            *clock += seconds;
            if *clock > every {
                *clock = 0.;
                *due = true;
            }
        }
        let [dust, spark, steam] = due;
        for (number, gift) in GIFTS.iter().enumerate() {
            let busy = cast.iter().find(|p| p.speed == 0. && p.clip == gift.clip);
            let Some(p) = busy else { continue };
            self.gifts[number] -= seconds;
            if self.gifts[number] <= 0. {
                self.gifts[number] = gift.every;
                let ([x, y, z], (sin, cos)) = (gift.at, p.heading.sin_cos());
                let at = [p.x + x * cos + z * sin, y, p.z - x * sin + z * cos];
                self.spray(at, gift.spray);
            }
        }
        let mut events = Events::default();
        for p in cast {
            let at = [p.x, 0., p.z];
            if p.speed > 0. && dust {
                events.steps.push((p.x, p.z));
                self.spray(
                    at,
                    Spray {
                        count: 3,
                        shape: Shape::Puff,
                        colors: &[0xa9bfd8],
                        size: (0.35, 0.6),
                        life: (0.35, 0.6),
                        spread: 0.15,
                        speed: (0.2, 0.6),
                        lift: (0.15, 0.4),
                        gravity: 0.,
                        height: 0.,
                    },
                );
            }
            if p.speed == 0. && matches!(p.clip, "work" | "desk") && spark {
                events.works.push((p.x, p.z));
                self.spray(
                    at,
                    Spray {
                        count: 2,
                        shape: Shape::Star,
                        colors: &SPARKS[..2],
                        size: (0.3, 0.6),
                        life: (0.7, 1.2),
                        spread: 0.7,
                        speed: (0.05, 0.3),
                        lift: (0.5, 1.),
                        gravity: 0.,
                        height: 2.,
                    },
                );
            }
            if !leapt(&p.id) {
                self.cheered.remove(&p.id);
            } else if self.cheered.insert(p.id.clone()) {
                self.success(at);
                events.finished.push(p.room.clone());
            }
        }
        self.cheered.retain(|id| cast.iter().any(|p| &p.id == id));
        if steam {
            self.spray(
                STEAM,
                Spray {
                    count: 1,
                    shape: Shape::Puff,
                    colors: &[0xf4f6f8],
                    size: (0.3, 0.5),
                    life: (1.2, 2.),
                    spread: 0.08,
                    speed: (0.02, 0.12),
                    lift: (0.35, 0.6),
                    gravity: 0.,
                    height: 0.,
                },
            );
        }
        events
    }
    fn success(&mut self, at: Vec3) {
        self.spray(
            at,
            Spray {
                count: 1,
                shape: Shape::Wave,
                colors: &SPARKS[2..],
                size: (WAVE, WAVE),
                life: (1.5, 1.5),
                spread: 0.,
                speed: (0., 0.),
                lift: (0., 0.),
                gravity: 0.,
                height: 0.,
            },
        );
        self.spray(
            at,
            Spray {
                count: 46,
                shape: Shape::Chip(0.),
                colors: &CONFETTI,
                size: (0.22, 0.38),
                life: (1.1, 1.9),
                spread: 0.2,
                speed: (0.8, 2.6),
                lift: (2.8, 5.6),
                gravity: 6.5,
                height: 3.4,
            },
        );
        self.spray(
            at,
            Spray {
                count: 12,
                shape: Shape::Star,
                colors: &SPARKS[1..],
                size: (0.5, 0.95),
                life: (0.5, 1.),
                spread: 0.9,
                speed: (0.2, 1.),
                lift: (0.4, 1.6),
                gravity: 0.,
                height: 1.8,
            },
        );
    }
    pub fn clear(&mut self) {
        self.particles.clear();
    }
    pub fn motes(&self, world: &World) -> Vec<Mote> {
        self.particles
            .iter()
            .map(|p| {
                let share = p.age / p.life;
                let gone = p.age * (1. - 0.35 * share);
                let mut at: Vec3 = std::array::from_fn(|n| p.from[n] + p.velocity[n] * gone);
                at[1] = (at[1] - 0.5 * p.gravity * p.age * p.age).max(0.05);
                let [right, up, _] = project(at);
                let late = ((1. - share) / 0.4).min(1.);
                let (size, alpha) = match p.shape {
                    Shape::Puff => (0.6 + share, 0.5 * late),
                    // Fast at first, and fading all the way.
                    Shape::Wave => (1. - (1. - share).powi(2), 0.85 * (1. - share)),
                    _ => (1. - 0.5 * share, late),
                };
                Mote {
                    x: right - world.left,
                    y: world.top - up,
                    size: p.size * size,
                    color: p.color,
                    alpha,
                    shape: match p.shape {
                        Shape::Chip(_) => Shape::Chip(share * 9.),
                        shape => shape,
                    },
                }
            })
            .collect()
    }
}
