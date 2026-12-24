//! A small triangle rasterizer with the toon look of `world3d/engine/toon.ts`:
//! three bands of light, a dark outline, a shadow on the floor and 2x2 supersampling.
use crate::world::{World, project};
use avatar3d::{Vec3, dot, normalize, scale};
use std::sync::{Arc, LazyLock};

const SS: usize = 2;
/// Largest side of one character image, in output pixels.
const MAX_SIDE: f32 = 1600.;
const INK: u32 = 0x17141d;
const SHADOW: [f32; 4] = [10., 14., 30., 0.42];
/// The baked depth map is coarser than the picture; this keeps feet on the floor.
const DEPTH_SLACK: f32 = 0.09;
/// Position of the room's key light, as in `world3d/room/workroom.ts`.
const KEY: Vec3 = [-16., 38., 20.];

/// A 2D picture for a character without a 3D model. Straight alpha, BGRA.
#[derive(Clone, PartialEq)]
pub struct Sprite {
    pub width: usize,
    pub height: usize,
    pub pixels: Arc<[u8]>,
    /// Pixel that stands on the floor.
    pub foot: (f32, f32),
    pub pixels_per_metre: f32,
}

struct Light {
    direction: Vec3,
    key: Vec3,
    lamp: Vec3,
    sky: Vec3,
    ground: Vec3,
    srgb: Vec<u8>,
}
fn linear(hex: u32) -> Vec3 {
    [16, 8, 0].map(|shift| {
        let c = (hex >> shift & 255) as f32 / 255.;
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    })
}
static LIGHT: LazyLock<Light> = LazyLock::new(|| {
    // three.js: outgoing light = irradiance * colour / pi.
    let part = |hex, power: f32| scale(linear(hex), power / std::f32::consts::PI);
    Light {
        direction: normalize(KEY),
        key: part(0xfff1dc, 2.5),
        lamp: part(0xffffff, 0.35),
        sky: part(0xbcd4ff, 1.35),
        ground: part(0x3a3550, 1.35),
        srgb: (0..=4095)
            .map(|i| {
                let c = i as f32 / 4095.;
                let s = if c <= 0.0031308 {
                    c * 12.92
                } else {
                    1.055 * c.powf(1. / 2.4) - 0.055
                };
                (s * 255.).round() as u8
            })
            .collect(),
    }
});
/// Khronos PBR Neutral, the web renderer's tone mapping.
fn neutral(mut c: Vec3) -> Vec3 {
    const START: f32 = 0.8 - 0.04;
    const FADE: f32 = 0.15;
    let low = c[0].min(c[1]).min(c[2]);
    let offset = if low < 0.08 {
        low - 6.25 * low * low
    } else {
        0.04
    };
    c = c.map(|v| v - offset);
    let peak = c[0].max(c[1]).max(c[2]);
    if peak < START {
        return c;
    }
    let d = 1. - START;
    let new = 1. - d * d / (peak + d - START);
    let g = 1. - 1. / (FADE * (peak - new) + 1.);
    c.map(|v| v * new / peak * (1. - g) + new * g)
}
fn encode(c: Vec3) -> [u8; 3] {
    c.map(|v| LIGHT.srgb[(v.clamp(0., 1.) * 4095.) as usize])
}

/// Vertices on the view plane: metres right, metres down, metres toward the viewer.
pub(crate) struct Surface<'a> {
    pub points: Vec<Vec3>,
    pub normals: Vec<Vec3>,
    pub colors: &'a [Vec3],
    pub triangles: &'a [[u32; 3]],
    pub paint: Paint,
    pub two_sided: bool,
}
#[derive(Clone, Copy, PartialEq)]
pub(crate) enum Paint {
    Toon,
    Flat,
    /// Back faces of a swollen shell.
    Ink,
}
pub(crate) fn to_view(world: &World, points: &[Vec3]) -> Vec<Vec3> {
    points
        .iter()
        .map(|&p| {
            let (x, y) = world.place(p);
            [x, y, project(p)[2]]
        })
        .collect()
}
/// Slides points along the key light onto the floor.
pub(crate) fn cast(points: &[Vec3]) -> Vec<Vec3> {
    points
        .iter()
        .map(|&[x, y, z]| {
            let fall = y.max(0.) / KEY[1];
            [x - KEY[0] * fall, 0., z - KEY[2] * fall]
        })
        .collect()
}

/// One character image. All coordinates are supersampled pixels from its corner.
pub(crate) struct Canvas<'a> {
    world: &'a World,
    left: i32,
    top: i32,
    width: usize,
    height: usize,
    /// Supersampled pixels per metre.
    density: f32,
    color: Vec<[u8; 4]>,
    depth: Vec<f32>,
}
impl<'a> Canvas<'a> {
    /// `bounds` is min x, min y, max x, max y in view metres.
    pub fn new(world: &'a World, bounds: [f32; 4], pixels_per_metre: f32) -> Option<Self> {
        let edge = |v: f32, grow: f32| (v * pixels_per_metre + grow) as i32;
        let (left, top) = (edge(bounds[0], -2.), edge(bounds[1], -2.));
        let width = (edge(bounds[2], 3.) - left) as f32;
        let height = (edge(bounds[3], 3.) - top) as f32;
        if !(1. ..=MAX_SIDE).contains(&width) || !(1. ..=MAX_SIDE).contains(&height) {
            return None;
        }
        let (width, height) = (width as usize * SS, height as usize * SS);
        Some(Self {
            world,
            left,
            top,
            width,
            height,
            density: pixels_per_metre * SS as f32,
            color: vec![[0; 4]; width * height],
            depth: vec![f32::NEG_INFINITY; width * height],
        })
    }
    fn pixel(&self, p: Vec3) -> Vec3 {
        [
            p[0] * self.density - (self.left * SS as i32) as f32,
            p[1] * self.density - (self.top * SS as i32) as f32,
            p[2],
        ]
    }
    /// True when the room hides a point at this pixel and distance.
    fn hidden(&self, x: usize, y: usize, toward: f32) -> bool {
        let metres =
            |v: usize, corner: i32| (v as f32 + 0.5 + (corner * SS as i32) as f32) / self.density;
        self.world.depth(metres(x, self.left), metres(y, self.top)) > toward + DEPTH_SLACK
    }
    fn blend(&mut self, i: usize, [r, g, b, alpha]: [f32; 4]) {
        let under = self.color[i];
        let base = under[3] as f32 / 255.;
        let out = alpha + base * (1. - alpha);
        if out <= 0. {
            return;
        }
        let mix =
            |c: f32, u: u8| ((c * alpha + u as f32 * base * (1. - alpha)) / out).round() as u8;
        self.color[i] = [
            mix(r, under[0]),
            mix(g, under[1]),
            mix(b, under[2]),
            (out * 255.).round() as u8,
        ];
    }

    /// Calls `paint` for every pixel centre in the triangle with its barycentric weights.
    fn fill(&self, [a, b, c]: [Vec3; 3], mut paint: impl FnMut(usize, usize, usize, [f32; 3])) {
        let area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if area.abs() < 1e-6 {
            return;
        }
        let span = |k: usize, size: usize| {
            let low = a[k].min(b[k]).min(c[k]) - 0.5;
            let high = a[k].max(b[k]).max(c[k]) - 0.5;
            (
                low.ceil().max(0.) as usize,
                (high.floor() + 1.).clamp(0., size as f32) as usize,
            )
        };
        let ((x0, x1), (y0, y1)) = (span(0, self.width), span(1, self.height));
        let inverse = 1. / area;
        let slope = [(b[1] - c[1]) * inverse, (c[1] - a[1]) * inverse];
        for y in y0..y1 {
            let py = y as f32 + 0.5;
            let px = x0 as f32 + 0.5;
            let mut u = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) * inverse;
            let mut v = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) * inverse;
            for x in x0..x1 {
                let w = 1. - u - v;
                if u >= 0. && v >= 0. && w >= 0. {
                    paint(x, y, y * self.width + x, [u, v, w]);
                }
                u += slope[0];
                v += slope[1];
            }
        }
    }

    pub fn surface(&mut self, surface: &Surface) {
        let light = &*LIGHT;
        let points: Vec<Vec3> = surface.points.iter().map(|&p| self.pixel(p)).collect();
        let lit: Vec<f32> = surface
            .normals
            .iter()
            .map(|&n| dot(n, light.direction))
            .collect();
        let ink = [16, 8, 0].map(|shift| (INK >> shift & 255) as u8);
        let mut color = std::mem::take(&mut self.color);
        let mut depth = std::mem::take(&mut self.depth);
        for &[i, j, k] in surface.triangles {
            let (i, j, k) = (i as usize, j as usize, k as usize);
            let (a, b, c) = (points[i], points[j], points[k]);
            // Rows grow downward, so a front face turns the other way round.
            let front = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0.;
            let wanted = match surface.paint {
                Paint::Ink => !front,
                _ => front || surface.two_sided,
            };
            if !wanted {
                continue;
            }
            self.fill([a, b, c], |x, y, at, [u, v, w]| {
                let toward = a[2] * u + b[2] * v + c[2] * w;
                if toward <= depth[at] || self.hidden(x, y, toward) {
                    return;
                }
                depth[at] = toward;
                let mix = |f: &dyn Fn(usize) -> f32| f(i) * u + f(j) * v + f(k) * w;
                let base = |n: usize| mix(&|p| surface.colors[p][n]);
                let [r, g, b] = match surface.paint {
                    Paint::Ink => ink,
                    Paint::Flat => encode([base(0), base(1), base(2)]),
                    Paint::Toon => {
                        let band = match mix(&|p| lit[p]) * 0.5 + 0.5 {
                            t if t < 0.25 => 105. / 255.,
                            t if t < 0.5 => 175. / 255.,
                            _ => 1.,
                        };
                        let up = mix(&|p| surface.normals[p][1]) * 0.5 + 0.5;
                        encode(neutral(std::array::from_fn(|n| {
                            let sky = light.ground[n] + (light.sky[n] - light.ground[n]) * up;
                            base(n) * ((light.key[n] + light.lamp[n]) * band + sky)
                        })))
                    }
                };
                color[at] = [r, g, b, 255];
            });
        }
        (self.color, self.depth) = (color, depth);
    }

    /// Darkens the floor under a flattened body. Overlapping parts do not add up.
    pub fn shadow(&mut self, points: &[Vec3], triangles: &[[u32; 3]], mask: &mut Vec<bool>) {
        let points: Vec<Vec3> = points.iter().map(|&p| self.pixel(p)).collect();
        mask.resize(self.color.len(), false);
        for t in triangles {
            let corners = t.map(|i| points[i as usize]);
            self.fill(corners, |x, y, at, [u, v, w]| {
                if !mask[at] {
                    let toward = corners[0][2] * u + corners[1][2] * v + corners[2][2] * w;
                    mask[at] = !self.hidden(x, y, toward);
                }
            });
        }
    }
    pub fn darken(&mut self, mask: &[bool]) {
        for (i, _) in mask.iter().enumerate().filter(|(_, on)| **on) {
            self.blend(i, SHADOW);
        }
    }

    /// Soft or ring-shaped mark on the floor. `paint` gets the distance from the centre in metres.
    pub fn floor(&mut self, centre: Vec3, radius: f32, paint: impl Fn(f32) -> [f32; 4]) {
        let at = self.pixel(centre);
        let reach = radius * self.density;
        // The floor is seen at 35.26 degrees: circles are as flat as 1 / sqrt(3).
        let squash = 3f32.sqrt();
        let range = |c: f32, r: f32, size: usize| {
            (c - r).max(0.) as usize..((c + r + 1.).max(0.) as usize).min(size)
        };
        for y in range(at[1], reach / squash, self.height) {
            for x in range(at[0], reach, self.width) {
                let dx = x as f32 + 0.5 - at[0];
                let dy = (y as f32 + 0.5 - at[1]) * squash;
                let distance = (dx * dx + dy * dy).sqrt() / self.density;
                // Lower on the screen is nearer on the floor.
                let toward = centre[2] + (y as f32 + 0.5 - at[1]) / self.density * 2f32.sqrt();
                let color = if distance < radius {
                    paint(distance)
                } else {
                    [0.; 4]
                };
                if color[3] > 0. && !self.hidden(x, y, toward) {
                    self.blend(y * self.width + x, color);
                }
            }
        }
    }

    /// Stands a picture upright on the floor at `foot`.
    pub fn sprite(&mut self, foot: Vec3, sprite: &Sprite) {
        let at = self.pixel(foot);
        let step = sprite.pixels_per_metre / self.density;
        // Height above the floor per metre on the view plane, and its share toward the viewer.
        let lean = (3f32 / 2.).sqrt() / 3f32.sqrt();
        for y in 0..self.height {
            let up = at[1] - (y as f32 + 0.5);
            let row = sprite.foot.1 - up * step;
            if row < 0. || row >= sprite.height as f32 {
                continue;
            }
            let toward = foot[2] + (up / self.density).max(0.) * lean;
            for x in 0..self.width {
                let column = sprite.foot.0 + (x as f32 + 0.5 - at[0]) * step;
                if column < 0. || column >= sprite.width as f32 {
                    continue;
                }
                let from = (row as usize * sprite.width + column as usize) * 4;
                let [b, g, r, a] = sprite.pixels[from..from + 4] else {
                    continue;
                };
                if a > 0 && !self.hidden(x, y, toward) {
                    let color = [r as f32, g as f32, b as f32, a as f32 / 255.];
                    self.blend(y * self.width + x, color);
                }
            }
        }
    }

    /// Averages the samples. Returns left, top, width, height and straight-alpha BGRA pixels.
    pub fn finish(self) -> (i32, i32, usize, usize, Vec<u8>) {
        let (width, height) = (self.width / SS, self.height / SS);
        let mut out = vec![0; width * height * 4];
        for (at, pixel) in out.chunks_exact_mut(4).enumerate() {
            let (x, y) = (at % width * SS, at / width * SS);
            let mut sum = [0u32; 4];
            for row in 0..SS {
                for &[r, g, b, a] in &self.color[(y + row) * self.width + x..][..SS] {
                    let a = a as u32;
                    for (total, c) in
                        sum.iter_mut()
                            .zip([b as u32 * a, g as u32 * a, r as u32 * a, a])
                    {
                        *total += c;
                    }
                }
            }
            if sum[3] > 0 {
                for k in 0..3 {
                    pixel[k] = ((sum[k] + sum[3] / 2) / sum[3]) as u8;
                }
                pixel[3] = (sum[3] / (SS * SS) as u32) as u8;
            }
        }
        (self.left, self.top, width, height, out)
    }
}
