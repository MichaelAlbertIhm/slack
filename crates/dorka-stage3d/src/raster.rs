//! A small triangle rasterizer with the cel look of `world3d/engine/toon.ts`: two tones,
//! a coloured outline, a shadow on the floor and on the body, and 2x2 supersampling.
use crate::world::{World, project};
use avatar3d::{Vec3, add, dot, normalize, scale};
use std::{
    array::from_fn,
    sync::{Arc, LazyLock},
};

/// Samples across and down each output pixel, for smooth edges. With one they are hard, as in
/// the pixel art, for about half the work.
pub(crate) const FINE: usize = 2;
pub(crate) const COARSE: usize = 1;
/// Largest side of one character image, in output pixels.
const MAX_SIDE: f32 = 1600.;
const INK: u32 = 0x1d1424;
const SHADOW: [f32; 4] = [10., 14., 30., 0.42];
/// The baked depth map is coarser than the picture; this keeps feet on the floor.
const DEPTH_SLACK: f32 = 0.09;
/// Metres that something must be above a spot on the body to put it in shadow.
const SHADOW_BIAS: f32 = 0.07;
/// Makes every distance in the room positive, so that zeroed memory means "nothing here".
const NEAR_BIAS: f32 = 1000.;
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

/// How one kind of material is shaded. The numbers are those of `SURFACES` in `toon.ts`.
struct Look {
    prefix: &'static str,
    /// Colour that the shade tone is multiplied with.
    shade: u32,
    saturate: f32,
    /// Where the light turns into shade, from 0 (facing away) to 1 (facing the light).
    edge: (f32, f32),
    /// Strength of cast shadows.
    cast: f32,
    shine: f32,
    rim: f32,
}
const LOOKS: [Look; 5] = [
    // Faces ignore cast shadows: a fringe would leave the whole face dark.
    Look {
        prefix: "face_",
        shade: 0xefc6ae,
        saturate: 1.08,
        edge: (0.16, 0.24),
        cast: 0.,
        shine: 0.,
        rim: 0.,
    },
    Look {
        prefix: "skin_",
        shade: 0xe4b49c,
        saturate: 1.08,
        edge: (0.38, 0.43),
        cast: 0.5,
        shine: 0.,
        rim: 0.,
    },
    Look {
        prefix: "hair_",
        shade: 0xc0adb0,
        saturate: 1.08,
        edge: (0.42, 0.46),
        cast: 0.6,
        shine: 0.35,
        rim: 0.08,
    },
    Look {
        prefix: "fur_",
        shade: 0xd8bfa8,
        saturate: 1.08,
        edge: (0.36, 0.43),
        cast: 0.,
        shine: 0.,
        rim: 0.,
    },
    Look {
        prefix: "",
        shade: 0xbfa59f,
        saturate: 1.08,
        edge: (0.4, 0.44),
        cast: 0.4,
        shine: 0.,
        rim: 0.06,
    },
];
/// Number of the look for a material name.
pub(crate) fn look(material: &str) -> usize {
    LOOKS
        .iter()
        .position(|l| material.starts_with(l.prefix))
        .unwrap()
}

/// Linear colours and directions that never change.
struct Light {
    direction: Vec3,
    /// Toward the viewer.
    view: Vec3,
    /// Up on the screen.
    up: Vec3,
    /// Halfway to the light, for the shine on hair.
    half: Vec3,
    shades: [Vec3; LOOKS.len()],
    ink: Vec3,
    srgb: Vec<u8>,
}
pub(crate) fn linear(hex: u32) -> Vec3 {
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
    let direction = normalize(KEY);
    let view = normalize([1., 1., 1.]);
    Light {
        direction,
        view,
        up: normalize([-1., 2., -1.]),
        half: normalize(add(direction, scale(view, 1.2))),
        shades: LOOKS.map(|l| linear(l.shade)),
        ink: linear(INK),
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
pub(crate) fn encode_linear(c: Vec3) -> [u8; 3] {
    encode(&LIGHT, c)
}
fn encode(light: &Light, c: Vec3) -> [u8; 3] {
    c.map(|v| light.srgb[(v.clamp(0., 1.) * 4095.) as usize])
}
pub(crate) fn smoothstep(from: f32, to: f32, v: f32) -> f32 {
    let t = ((v - from) / (to - from)).clamp(0., 1.);
    t * t * (3. - 2. * t)
}

/// Vertices on the view plane: metres right, metres down, metres toward the viewer.
pub(crate) struct Surface<'a> {
    pub points: Vec<Vec3>,
    /// Where the light casts each vertex on the floor, in view metres, and its height.
    pub floor: Vec<Vec3>,
    pub normals: Vec<Vec3>,
    pub colors: &'a [Vec3],
    pub triangles: &'a [[u32; 3]],
    pub paint: Paint,
    /// Index from `look`.
    pub look: usize,
    pub two_sided: bool,
    /// The heavy line around the figure goes round this part.
    pub edged: bool,
}
/// The drawing style that a model asks for in the `extras` of its asset block, in linear colours.
/// It is `Look` in `toon.ts`.
#[derive(Clone, Copy)]
pub(crate) struct Style {
    /// Colour of the lines.
    pub ink: Vec3,
    /// Tint for the shade of every coloured surface.
    pub shade: Option<Vec3>,
    /// The same for white surfaces.
    pub white: Option<Vec3>,
    /// Paints the highlight on hair as a white patch of this strength.
    pub gloss: f32,
}
/// The lines of a character. Machines have none of their own.
#[derive(Clone, Copy)]
pub(crate) struct Lines {
    pub style: Style,
    /// Width of the line around the whole figure, in metres.
    pub edge: f32,
}
/// The edge is this much nearer to the viewer, so that the floor does not hide it under a shoe.
const EDGE_LIFT: f32 = 0.12;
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
/// Slides points along the key light onto the floor. Keeps the height as the third number.
pub(crate) fn cast(world: &World, points: &[Vec3]) -> Vec<Vec3> {
    points
        .iter()
        .map(|&[x, y, z]| {
            let fall = y.max(0.) / KEY[1];
            let (right, down) = world.place([x - KEY[0] * fall, 0., z - KEY[2] * fall]);
            [right, down, y]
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
    /// Samples across and down each output pixel: `FINE` or `COARSE`.
    samples: usize,
    /// Samples per metre.
    density: f32,
    /// Floor marks and pictures under the body, straight-alpha RGBA.
    color: Vec<[u8; 4]>,
    /// Distance toward the viewer plus `NEAR_BIAS`; 0 is empty.
    depth: Vec<f32>,
    /// 1 + number of the visible triangle, counted over all surfaces; 0 is empty.
    front: Vec<u32>,
    /// Height of the body part that keeps the light off each floor sample; 0 is lit.
    shade: Vec<f32>,
    /// Where each sample column and row falls in the room's depth map.
    columns: Vec<(u32, f32)>,
    rows: Vec<(u32, f32)>,
}
impl<'a> Canvas<'a> {
    /// `bounds` is min x, min y, max x, max y in view metres.
    pub fn new(
        world: &'a World,
        bounds: [f32; 4],
        pixels_per_metre: f32,
        samples: usize,
    ) -> Option<Self> {
        let edge = |v: f32, grow: f32| (v * pixels_per_metre + grow) as i32;
        let (left, top) = (edge(bounds[0], -2.), edge(bounds[1], -2.));
        let width = (edge(bounds[2], 3.) - left) as f32;
        let height = (edge(bounds[3], 3.) - top) as f32;
        if !(1. ..=MAX_SIDE).contains(&width) || !(1. ..=MAX_SIDE).contains(&height) {
            return None;
        }
        let (width, height) = (width as usize * samples, height as usize * samples);
        let density = pixels_per_metre * samples as f32;
        let metres =
            |v: usize, corner: i32| (v as f32 + 0.5 + (corner * samples as i32) as f32) / density;
        Some(Self {
            world,
            left,
            top,
            width,
            height,
            samples,
            density,
            color: vec![[0; 4]; width * height],
            depth: vec![0.; width * height],
            front: vec![0; width * height],
            shade: vec![0.; width * height],
            columns: (0..width).map(|x| world.column(metres(x, left))).collect(),
            rows: (0..height).map(|y| world.row(metres(y, top))).collect(),
        })
    }
    fn pixel(&self, p: Vec3) -> Vec3 {
        [
            p[0] * self.density - (self.left * self.samples as i32) as f32,
            p[1] * self.density - (self.top * self.samples as i32) as f32,
            p[2],
        ]
    }
    /// True when the room hides a point at this pixel and distance.
    fn hidden(&self, x: usize, y: usize, toward: f32) -> bool {
        self.world.depth_between(self.columns[x], self.rows[y]) > toward + DEPTH_SLACK
    }
    fn blend(&mut self, i: usize, [r, g, b, alpha]: [f32; 4]) {
        let under = self.color[i];
        let base = under[3] as f32 / 255.;
        let out = alpha + base * (1. - alpha);
        if out <= 0. {
            return;
        }
        let mix = |c: f32, u: u8| ((c * alpha + u as f32 * base * (1. - alpha)) / out + 0.5) as u8;
        self.color[i] = [
            mix(r, under[0]),
            mix(g, under[1]),
            mix(b, under[2]),
            (out * 255. + 0.5) as u8,
        ];
    }

    /// Calls `paint` for every sample in the triangle with the third number of its corners
    /// interpolated there.
    #[inline(always)]
    fn fill(&self, [a, b, c]: [Vec3; 3], mut paint: impl FnMut(usize, f32)) {
        // Whole numbers by casting: `ceil` is a slow library call on plain x86-64.
        let ceil = |v: f32| {
            let whole = v as i32;
            whole + i32::from((whole as f32) < v)
        };
        let low = |p: f32, q: f32| if p < q { p } else { q };
        let high = |p: f32, q: f32| if p > q { p } else { q };
        // The samples between the outermost corners.
        let span = |k: usize, size: usize| {
            let first = low(low(a[k], b[k]), c[k]) - 0.5;
            let last = high(high(a[k], b[k]), c[k]) + 0.5;
            (ceil(first).max(0), (last as i32).min(size as i32))
        };
        let ((x0, x1), (y0, y1)) = (span(0, self.width), span(1, self.height));
        // Many triangles of a small figure lie between the samples.
        if x0 >= x1 || y0 >= y1 {
            return;
        }
        let area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if area.abs() < 1e-6 {
            return;
        }
        let inverse = 1. / area;
        // Weights of the corners a and b at the first sample, and their steps.
        let (px, py) = (x0 as f32 + 0.5, y0 as f32 + 0.5);
        let mut u = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) * inverse;
        let mut v = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) * inverse;
        let (ux, uy) = ((b[1] - c[1]) * inverse, (c[0] - b[0]) * inverse);
        let (vx, vy) = ((c[1] - a[1]) * inverse, (a[0] - c[0]) * inverse);
        let wide = x1 - x0 > 8;
        for y in y0..y1 {
            // The part of a long row where all three weights are positive.
            let (mut from, mut to) = (0, x1 - x0);
            if wide {
                for (value, step) in [(u, ux), (v, vx), (1. - u - v, -ux - vx)] {
                    if step > 0. {
                        from = from.max((-value / step) as i32);
                    } else if step < 0. {
                        to = to.min((-value / step + 2.) as i32);
                    }
                }
            }
            let row = y as usize * self.width + x0 as usize;
            let (mut s, mut t) = (u + ux * from as f32, v + vx * from as f32);
            for x in from..to {
                let w = 1. - s - t;
                if s >= 0. && t >= 0. && w >= 0. {
                    paint(row + x as usize, a[2] * s + b[2] * t + c[2] * w);
                }
                s += ux;
                t += vx;
            }
            u += uy;
            v += vy;
        }
    }

    /// Finds the visible triangle of every sample. `finish` paints them.
    pub fn body(&mut self, surfaces: Vec<Surface<'a>>, lines: Option<Lines>) -> Body<'a> {
        let mut depth = std::mem::take(&mut self.depth);
        let mut front = std::mem::take(&mut self.front);
        let mut first = 1;
        let mut parts = vec![];
        // What the figure covers without its inner lines: 1, or 2 where the edge goes round it.
        let mut covered = vec![0u8; if lines.is_some() { depth.len() } else { 0 }];
        for surface in surfaces {
            let cover = match surface.paint {
                Paint::Ink => 0,
                _ => 1 + u8::from(surface.edged),
            };
            let covers = lines.is_some() && cover > 0;
            let points: Vec<Vec3> = surface.points.iter().map(|&p| self.pixel(p)).collect();
            for (number, t) in surface.triangles.iter().enumerate() {
                let [a, b, c] = t.map(|i| points[i as usize]);
                // Rows grow downward, so a front face turns the other way round.
                let faces = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0.;
                let wanted = match surface.paint {
                    Paint::Ink => !faces,
                    _ => faces || surface.two_sided,
                };
                if !wanted {
                    continue;
                }
                self.fill([a, b, c], |at, toward| {
                    let toward = toward + NEAR_BIAS;
                    if covers {
                        covered[at] = covered[at].max(cover);
                    }
                    if toward > depth[at] {
                        depth[at] = toward;
                        front[at] = first + number as u32;
                    }
                });
            }
            let floor = surface.floor.iter().map(|&p| self.pixel(p)).collect();
            let count = surface.triangles.len() as u32;
            parts.push(Part {
                first,
                points,
                floor,
                surface,
            });
            first += count;
        }
        if let Some(lines) = lines {
            self.edge(&covered, &depth, &mut front, lines);
        }
        // What the room hides is taken away once, from the nearest surface only.
        for (at, id) in front.iter_mut().enumerate().filter(|(_, id)| **id > 0) {
            if self.hidden(at % self.width, at / self.width, depth[at] - NEAR_BIAS) {
                *id = 0;
            }
        }
        (self.depth, self.front) = (depth, front);
        Body { parts, lines }
    }
    /// Draws the line around the figure, wherever the figure itself is not.
    fn edge(&mut self, covered: &[u8], depth: &[f32], front: &mut [u32], lines: Lines) {
        let radius = lines.edge * self.density;
        let reach = radius as usize;
        // Half the width of the round pen in each of its rows, from the middle one outward.
        let pen: Vec<usize> = (0..=reach)
            .map(|y| (radius * radius - (y * y) as f32).sqrt() as usize)
            .collect();
        let [r, g, b] = encode(&LIGHT, lines.style.ink);
        let (width, height) = (self.width, self.height);
        // Distance of the line toward the viewer, where there is one.
        let mut line: Vec<f32> = vec![0.; covered.len()];
        for y in 1..height - 1 {
            for x in 1..width - 1 {
                let at = y * width + x;
                if covered[at] != 2
                    || [at - 1, at + 1, at - width, at + width]
                        .iter()
                        .all(|&n| covered[n] > 0)
                {
                    continue;
                }
                let toward = depth[at];
                for row in y.saturating_sub(reach)..(y + reach + 1).min(height) {
                    let half = pen[row.abs_diff(y)];
                    let from = row * width + x.saturating_sub(half);
                    let to = row * width + (x + half + 1).min(width);
                    for v in &mut line[from..to] {
                        *v = if *v < toward { toward } else { *v };
                    }
                }
            }
        }
        let line = line.into_iter().zip(covered);
        let line = line.map(|(toward, &body)| if body == 0 { toward } else { 0. });
        for (at, toward) in line.enumerate().filter(|l| l.1 > 0.) {
            front[at] = 0;
            let toward = toward - NEAR_BIAS + EDGE_LIFT;
            if !self.hidden(at % self.width, at / self.width, toward) {
                self.color[at] = [r, g, b, 255];
            }
        }
    }

    /// Notes what keeps the light off the floor, and off lower parts of the body.
    pub fn shadow(&mut self, surface: &Surface) {
        let points: Vec<Vec3> = surface.floor.iter().map(|&p| self.pixel(p)).collect();
        let mut shade = std::mem::take(&mut self.shade);
        for t in surface.triangles {
            let [a, b, c] = t.map(|i| points[i as usize]);
            // The side away from the light covers the same floor as the whole closed mesh,
            // and cannot put the lit side in its own shadow.
            if !surface.two_sided && (b[0] - a[0]) * (c[1] - a[1]) < (b[1] - a[1]) * (c[0] - a[0]) {
                continue;
            }
            self.fill([a, b, c], |at, height| {
                if height > shade[at] {
                    shade[at] = height;
                }
            });
        }
        self.shade = shade;
    }
    /// Darkens the floor in the shadow. `foot` is any point on it.
    pub fn darken(&mut self, foot: Vec3) {
        let y0 = self.pixel(foot)[1];
        for at in 0..self.shade.len() {
            if self.shade[at] <= 0. {
                continue;
            }
            let (x, y) = (at % self.width, at / self.width);
            if !self.hidden(x, y, self.floor_depth(foot, y0, y)) {
                self.blend(at, SHADOW);
            }
        }
    }
    /// How much light reaches a point of the body, from 0 to 1.
    fn lit(&self, [x, y, height]: Vec3) -> f32 {
        // Nine places around it, further apart in a large picture, so that the edge is soft.
        let step = (self.density * 0.012).max(1.);
        let reach = step as usize + 1;
        let (x, y) = (x.max(0.), y.max(0.));
        if x as usize + reach >= self.width || y as usize + reach >= self.height {
            return 1.;
        }
        let mut open = 0.;
        for down in [-step, 0., step] {
            let row = (y + down).max(0.) as usize * self.width;
            for right in [-step, 0., step] {
                let above = self.shade[row + (x + right).max(0.) as usize] - height;
                open += 1. - ((above - SHADOW_BIAS) / SHADOW_BIAS).clamp(0., 1.);
            }
        }
        open / 9.
    }
    /// Distance toward the viewer of the floor in a sample row, from a floor point at row `y0`.
    fn floor_depth(&self, foot: Vec3, y0: f32, y: usize) -> f32 {
        // Lower on the screen is nearer on the floor.
        foot[2] + (y as f32 + 0.5 - y0) / self.density * 2f32.sqrt()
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
                let toward = self.floor_depth(centre, at[1], y);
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

    /// Paints the body and averages the samples. Returns left, top, width, height and
    /// straight-alpha BGRA pixels.
    pub fn finish(self, body: Option<Body>) -> (i32, i32, usize, usize, Vec<u8>) {
        match self.samples {
            FINE => self.average::<FINE, { FINE * FINE }>(body),
            _ => self.average::<COARSE, { COARSE * COARSE }>(body),
        }
    }
    /// `N` is `SS` squared.
    fn average<const SS: usize, const N: usize>(
        self,
        body: Option<Body>,
    ) -> (i32, i32, usize, usize, Vec<u8>) {
        let (width, height) = (self.width / SS, self.height / SS);
        let mut out = vec![0; width * height * 4];
        for (at, pixel) in out.chunks_exact_mut(4).enumerate() {
            let (x, y) = (at % width * SS, at / width * SS);
            let corner = y * self.width + x;
            let samples: [usize; N] = from_fn(|k| corner + k / SS * self.width + k % SS);
            let ids = samples.map(|s| self.front[s]);
            let under = samples.map(|s| self.color[s]);
            if ids == [0; N] && under.iter().all(|c| c[3] == 0) {
                continue;
            }
            // Samples of one triangle share one colour, taken at their middle.
            let mut colors = under;
            for k in 0..ids.len() {
                let (Some(body), true) = (&body, ids[k] > 0) else {
                    continue;
                };
                if let Some(same) = (0..k).find(|&j| ids[j] == ids[k]) {
                    colors[k] = colors[same];
                    continue;
                }
                let mut middle = [0f32; 3];
                for j in (k..ids.len()).filter(|&j| ids[j] == ids[k]) {
                    middle[0] += (x + j % SS) as f32 + 0.5;
                    middle[1] += (y + j / SS) as f32 + 0.5;
                    middle[2] += 1.;
                }
                let [r, g, b] =
                    body.paint(&self, ids[k], middle[0] / middle[2], middle[1] / middle[2]);
                colors[k] = [r, g, b, 255];
            }
            let mut sum = [0u32; 4];
            for [r, g, b, a] in colors {
                let a = a as u32;
                for (total, c) in sum
                    .iter_mut()
                    .zip([b as u32 * a, g as u32 * a, r as u32 * a, a])
                {
                    *total += c;
                }
            }
            for k in 0..3 {
                pixel[k] = ((sum[k] + sum[3] / 2) / sum[3]) as u8;
            }
            pixel[3] = (sum[3] / N as u32) as u8;
        }
        (self.left, self.top, width, height, out)
    }
}

struct Part<'a> {
    /// Number of its first triangle.
    first: u32,
    points: Vec<Vec3>,
    floor: Vec<Vec3>,
    surface: Surface<'a>,
}
/// The surfaces of one character with their corners in canvas pixels.
pub(crate) struct Body<'a> {
    parts: Vec<Part<'a>>,
    lines: Option<Lines>,
}
impl Body<'_> {
    /// Colour of a triangle at a pixel position.
    fn paint(&self, canvas: &Canvas, id: u32, x: f32, y: f32) -> [u8; 3] {
        let light = &*LIGHT;
        let part = &self.parts[self.parts.partition_point(|p| p.first <= id) - 1];
        let surface = &part.surface;
        let corners = surface.triangles[(id - part.first) as usize].map(|i| i as usize);
        let [a, b, c] = corners.map(|i| part.points[i]);
        let area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        let u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area;
        let v = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
        let mix = |list: &[Vec3]| -> Vec3 {
            let [a, b, c] = corners.map(|i| list[i]);
            std::array::from_fn(|n| a[n] * u + b[n] * v + c[n] * (1. - u - v))
        };
        let base = mix(surface.colors);
        let color = match surface.paint {
            Paint::Flat => base,
            // Lines keep a trace of the colour they enclose.
            Paint::Ink => {
                let (ink, trace) = self.lines.map_or((light.ink, 0.5), |l| (l.style.ink, 0.12));
                std::array::from_fn(|n| ink[n] * (1. - trace) + base[n] * base[n] * 0.35 * trace)
            }
            Paint::Toon => {
                let normal = normalize(mix(&surface.normals));
                // The far side of a two-sided sheet.
                let normal = if area > 0. {
                    scale(normal, -1.)
                } else {
                    normal
                };
                let open = if LOOKS[surface.look].cast > 0. {
                    canvas.lit(mix(&part.floor))
                } else {
                    1.
                };
                cel(
                    light,
                    surface.look,
                    self.lines.map(|l| l.style),
                    base,
                    normal,
                    open,
                )
            }
        };
        encode(light, color)
    }
}

/// The `cel` shader of `world3d/engine/toon.ts`. The lit tone is the artist's colour,
/// the shade tone is derived from it.
fn cel(
    light: &Light,
    kind: usize,
    style: Option<Style>,
    base: Vec3,
    normal: Vec3,
    open: f32,
) -> Vec3 {
    let look = &LOOKS[kind];
    let facing = dot(normal, light.direction) * 0.5 + 0.5;
    let lit = smoothstep(look.edge.0, look.edge.1, facing)
        * (1. - look.cast * (1. - smoothstep(0.25, 0.75, open)));
    let grey = dot(base, [0.2126, 0.7152, 0.0722]);
    let rim = look.rim
        * smoothstep(0.62, 0.72, 1. - dot(normal, light.view).max(0.))
        * smoothstep(0.1, 0.5, dot(normal, light.up));
    // Only on what shines at all, which is hair.
    let gloss = style.filter(|_| look.shine > 0.).map_or(0., |s| s.gloss);
    let tint = style.and_then(|s| s.shade).unwrap_or(light.shades[kind]);
    let tint = match style.and_then(|s| s.white) {
        Some(white) => {
            let most = base[0].max(base[1]).max(base[2]).max(0.001);
            let share = smoothstep(0.65, 0.9, base[0].min(base[1]).min(base[2]) / most);
            std::array::from_fn(|n| tint[n] + (white[n] - tint[n]) * share)
        }
        None => tint,
    };
    let patch = if gloss > 0. {
        gloss * smoothstep(0.972, 0.978, dot(normal, light.half))
    } else {
        0.
    };
    let shine = if look.shine > 0. && gloss == 0. {
        look.shine * smoothstep(0.955, 0.975, dot(normal, light.half)) * lit
    } else {
        0.
    };
    std::array::from_fn(|n| {
        let shade = (grey + (base[n] - grey) * look.saturate).max(0.) * tint[n];
        let color = shade + (base[n] - shade) * lit + (base[n] * 0.7 + 0.06) * (rim + shine);
        color + (1. - color) * patch
    })
}
