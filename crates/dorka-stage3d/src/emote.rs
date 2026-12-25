//! A comic sign beside the head for states that a small face cannot show.
//! A port of `world3d/engine/emote.ts`.
use crate::{
    effects::{Mote, Shape, Sign},
    portrait::Picture,
};
use std::f32::consts::PI;

const SIZE: f32 = 0.8;

fn sign(clip: &str, time: f32) -> Option<Sign> {
    match clip {
        "blocked" => Some(Sign::Alert),
        "nap" | "offline" => Some(Sign::Sleep),
        "talk" | "chat" | "gossip" | "present" => Some(Sign::Talk((time / 0.35) as usize % 3 + 1)),
        _ => None,
    }
}

/// Metres from the middle of the head to the middle of the sign, and how far below its top.
const SIDE: f32 = 0.86;
const DOWN: f32 = 0.22;

/// A head on the room picture in metres, and the height of the whole character.
#[derive(Clone, Copy)]
pub(crate) struct Head {
    pub x: f32,
    pub top: f32,
    pub height: f32,
}
/// Half a head as a part of the height, and half a sign in metres.
const HALF_HEAD: f32 = 0.27;
const HALF_SIGN: f32 = 0.35;

#[derive(Default)]
pub(crate) struct Emote {
    clip: String,
    time: f32,
    /// The sign stands left of the head, where it would else cover a neighbour.
    left: bool,
}
impl Emote {
    /// Takes the side where a sign hides less of the others. The side in use needs a clear
    /// reason to change.
    pub fn choose_side(&mut self, own: Head, others: impl Iterator<Item = Head> + Clone) {
        let cost = |left: bool| {
            let x = own.x + if left { -SIDE } else { SIDE };
            let hidden = others.clone().map(|other| {
                let half = other.height * HALF_HEAD;
                let away = (x - other.x).hypot(own.top + DOWN - other.top - half);
                (half + HALF_SIGN - away).max(0.)
            });
            hidden.sum::<f32>() + if left == self.left { 0. } else { 0.2 }
        };
        if cost(!self.left) < cost(self.left) {
            self.left = !self.left;
        }
    }
    /// `top` is the top of the head on the room picture, in metres.
    pub fn update(
        &mut self,
        seconds: f32,
        clip: &str,
        top: (f32, f32),
        still: bool,
    ) -> Option<Mote> {
        if clip != self.clip {
            clip.clone_into(&mut self.clip);
            self.time = 0.;
        }
        if !still {
            self.time += seconds;
        }
        let t = self.time;
        let sign = sign(clip, t)?;
        let (right, up, size) = if sign == Sign::Sleep {
            // Rises, grows and starts again.
            let cycle = if still { 0.35 } else { t % 2.4 / 2.4 };
            (0.6 + cycle * 0.3, cycle * 0.75, 0.45 + cycle * 0.55)
        } else {
            // Pops out a little too large and settles.
            let pop = if still { 1. } else { (t / 0.22).min(1.) };
            let bob = if still { 0. } else { (t * 3.).sin() * 0.03 };
            (SIDE, bob, pop * (1. + 0.35 * (pop * PI).sin()))
        };
        // Heights shrink by the slope of the view.
        let slope = (2f32 / 3.).sqrt();
        Some(Mote {
            x: top.0 + if self.left { -right } else { right },
            y: top.1 - (up - DOWN) * slope,
            size: SIZE * size.max(0.001),
            color: 0xffffff,
            alpha: 1.,
            shape: Shape::Sign(sign, self.left && sign != Sign::Sleep),
        })
    }
}

/// Pixels across a drawn sign or star.
const CANVAS: usize = 128;
const INK: [f32; 3] = [29., 20., 36.];
const WHITE: [f32; 3] = [255.; 3];

/// Distance to a line, below 0 within `width` / 2.
fn line((x, y): (f32, f32), a: (f32, f32), b: (f32, f32), width: f32) -> f32 {
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let share = ((x - a.0) * dx + (y - a.1) * dy) / (dx * dx + dy * dy).max(1e-6);
    let share = share.clamp(0., 1.);
    (x - a.0 - dx * share).hypot(y - a.1 - dy * share) - width / 2.
}
/// Distance to a rounded box.
fn block((x, y): (f32, f32), [left, top, w, h]: [f32; 4], round: f32) -> f32 {
    let across = (x - left - w / 2.).abs() - w / 2. + round;
    let down = (y - top - h / 2.).abs() - h / 2. + round;
    across.max(0.).hypot(down.max(0.)) + across.max(down).min(0.) - round
}
/// Distance to a triangle with its corners listed clockwise on the screen.
fn triangle((x, y): (f32, f32), corners: [(f32, f32); 3]) -> f32 {
    (0..3).fold(f32::MIN, |far, i| {
        let (a, b) = (corners[i], corners[(i + 1) % 3]);
        let (dx, dy) = (b.0 - a.0, b.1 - a.1);
        far.max(((x - a.0) * dy - (y - a.1) * dx) / dx.hypot(dy))
    })
}
/// Draws layers of a distance and a colour over each other, from the bottom up.
fn paint(layers: impl Fn((f32, f32)) -> Vec<(f32, [f32; 3])>) -> Picture {
    let mut pixels = Vec::with_capacity(CANVAS * CANVAS * 4);
    for i in 0..CANVAS * CANVAS {
        let at = ((i % CANVAS) as f32 + 0.5, (i / CANVAS) as f32 + 0.5);
        let (mut color, mut alpha) = ([0f32; 3], 0f32);
        for (distance, paint) in layers(at) {
            let cover = (0.5 - distance).clamp(0., 1.);
            let all = cover + alpha * (1. - cover);
            if all > 0. {
                for n in 0..3 {
                    color[n] += (paint[n] - color[n]) * cover / all;
                }
            }
            alpha = all;
        }
        let [r, g, b] = color.map(|v| v.round() as u8);
        pixels.extend([b, g, r, (alpha * 255.).round() as u8]);
    }
    Picture {
        width: CANVAS,
        height: CANVAS,
        pixels,
    }
}
impl Sign {
    pub const ALL: [Self; 5] = [
        Self::Alert,
        Self::Sleep,
        Self::Talk(1),
        Self::Talk(2),
        Self::Talk(3),
    ];
    /// The sign as in `emote.ts`, with its tail towards a head on the left, or on the right
    /// when it is mirrored.
    pub fn picture(self, mirrored: bool) -> Picture {
        paint(|at| {
            if self == Self::Sleep {
                let ends = [(40., 36.), (88., 36.), (40., 92.), (88., 92.)];
                let letter = |width| {
                    let strokes = ends.windows(2).map(|e| line(at, e[0], e[1], width));
                    strokes.fold(f32::MAX, f32::min)
                };
                return vec![(letter(30.), INK), (letter(15.), [207., 228., 255.])];
            }
            let across = if mirrored { CANVAS as f32 - at.0 } else { at.0 };
            let tail = triangle((across, at.1), [(30., 78.), (58., 86.), (18., 114.)]);
            let bubble = block(at, [14., 14., 100., 78.], 30.).min(tail);
            let alert = self == Self::Alert;
            let body = if alert { [255., 90., 95.] } else { WHITE };
            let mut layers = vec![(bubble - 6., INK), (bubble, body)];
            if let Self::Talk(dots) = self {
                let dot = |i| {
                    line(
                        at,
                        (38. + i as f32 * 26., 53.),
                        (38. + i as f32 * 26., 53.),
                        16.,
                    )
                };
                layers.extend((0..dots).map(|i| (dot(i), INK)));
            } else {
                layers.push((line(at, (64., 32.), (64., 56.), 12.), WHITE));
                layers.push((line(at, (64., 74.), (64., 74.), 12.), WHITE));
            }
            layers
        })
    }
}
fn channels(color: u32) -> [f32; 3] {
    [16, 8, 0].map(|shift| (color >> shift & 255) as f32)
}
/// Pictures that show half a turn of a chip, after which it looks the same again.
pub const CHIP_TURNS: usize = 12;
/// A piece of confetti, in an sRGB colour and at one of `CHIP_TURNS`.
pub fn chip(color: u32, turn: usize) -> Picture {
    let (sin, cos) = (turn as f32 * PI / CHIP_TURNS as f32).sin_cos();
    let middle = CANVAS as f32 / 2.;
    let (wide, high) = (middle * 0.62, middle * 0.39);
    paint(|(x, y)| {
        let (x, y) = (x - middle, y - middle);
        let at = (x * cos + y * sin, y * cos - x * sin);
        let shape = [-wide, -high, 2. * wide, 2. * high];
        vec![(block(at, shape, 0.), channels(color))]
    })
}
/// A spark with four points, in an sRGB colour.
pub fn star(color: u32) -> Picture {
    let color = channels(color);
    let middle = CANVAS as f32 / 2.;
    paint(|(x, y)| {
        let (x, y) = ((x - middle).abs() / middle, (y - middle).abs() / middle);
        // Each point is a thin triangle from the middle to the edge.
        let (long, short) = (x.max(y), x.min(y));
        vec![((short - 0.16 * (1. - long)) * middle, color)]
    })
}
/// A music note, in an sRGB colour.
pub fn note(color: u32) -> Picture {
    let color = channels(color);
    paint(|at| {
        // The head, the stem and the flag at its top.
        let head = line(at, (46., 100.), (58., 96.), 36.);
        let stem = block(at, [63., 14., 10., 86.], 3.);
        let flag = line(at, (68., 20.), (96., 44.), 17.);
        vec![(head.min(stem).min(flag), color)]
    })
}
/// A heart, in an sRGB colour.
pub fn heart(color: u32) -> Picture {
    let color = channels(color);
    paint(|at| {
        let left = line(at, (43., 46.), (64., 82.), 46.);
        let right = line(at, (85., 46.), (64., 82.), 46.);
        vec![(left.min(right), color)]
    })
}
/// Height of a circle on the floor for its width, as the camera sees it.
pub const FLAT: f32 = 0.577;
/// Two rings of light on the floor, in an sRGB colour.
pub fn wave(color: u32) -> Picture {
    let [r, g, b] = channels(color).map(|v| v as u8);
    let width = 4 * CANVAS;
    let height = (width as f32 * FLAT) as usize;
    let mut pixels = Vec::with_capacity(width * height * 4);
    // Sharp in front, with a soft tail.
    let front = |r: f32, at: f32| (-((r - at) / if at > r { 0.075 } else { 0.02 }).powi(2)).exp();
    for y in 0..height {
        for x in 0..width {
            let from_middle = |v: usize, size: usize| (v as f32 + 0.5) / size as f32 * 2. - 1.;
            let far = from_middle(x, width).hypot(from_middle(y, height));
            let light = (front(far, 0.93) + 0.5 * front(far, 0.7)).min(1.);
            let edge = ((1. - far) / 0.05).clamp(0., 1.);
            // The app expects blue first.
            pixels.extend([b, g, r, (light * edge * 255.) as u8]);
        }
    }
    Picture {
        width,
        height,
        pixels,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sign_moves_to_the_other_side_rather_than_cover_a_neighbour() {
        let head = |x, top| Head {
            x,
            top,
            height: 2.6,
        };
        let side = |others: &[Head], left| {
            let mut emote = Emote {
                left,
                ..Emote::default()
            };
            emote.choose_side(head(0., -2.), others.iter().copied());
            emote.left
        };
        let (right, left) = (head(1.1, -2.9), head(-1.1, -2.9));
        assert!(!side(&[], false));
        assert!(side(&[right], false));
        assert!(side(&[right], true));
        assert!(!side(&[right, left], false), "no better side");
        assert!(!side(&[head(1.1, -9.)], false), "far above");
    }
}
