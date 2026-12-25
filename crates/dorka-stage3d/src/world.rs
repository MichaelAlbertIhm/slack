//! The baked room: its view rectangle and its depth map.
use anyhow::{Context, Result, ensure};
use avatar3d::Vec3;
use serde_json::Value;
use std::path::Path;

/// Room metres to the view plane of the fixed isometric camera:
/// right, up, and distance toward the viewer.
pub fn project([x, y, z]: Vec3) -> Vec3 {
    [
        (x - z) * std::f32::consts::FRAC_1_SQRT_2,
        (2. * y - x - z) / 6f32.sqrt(),
        (x + y + z) / 3f32.sqrt(),
    ]
}

/// Distance of open space, behind everything in the room.
const EMPTY: f32 = -100.;
/// What rises less than this toward the viewer counts as floor. It is 14 cm in height.
const CARPET: f32 = 0.25;

fn cell(share: f32, count: usize) -> (u32, f32) {
    let at = (share * count as f32 - 0.5).clamp(0., (count - 1) as f32);
    (at as u32, at.fract())
}

pub struct World {
    /// View-plane rectangle of the picture, in metres.
    pub left: f32,
    pub right: f32,
    pub top: f32,
    pub bottom: f32,
    width: usize,
    height: usize,
    depth: Vec<f32>,
}

impl World {
    /// Reads `world.json` and `depth.png` from the baked folder.
    pub fn load(folder: &Path) -> Result<Self> {
        let info: Value = serde_json::from_slice(&std::fs::read(folder.join("world.json"))?)?;
        let number = |key: &str| {
            info[key]
                .as_f64()
                .map(|v| v as f32)
                .with_context(|| format!("world.json has no {key}"))
        };
        let (far, near) = (number("far")?, number("near")?);
        let image = image::open(folder.join("depth.png"))?.to_rgb8();
        let (top, bottom) = (number("top")?, number("bottom")?);
        let depth = image
            .enumerate_pixels()
            .map(|(_, y, p)| {
                let depth = match u16::from_be_bytes([p[0], p[1]]) {
                    0 => return EMPTY,
                    v => far + (v - 1) as f32 / 65534. * (near - far),
                };
                let up = top - (y as f32 + 0.5) / image.height() as f32 * (top - bottom);
                let floor = -up * 2f32.sqrt();
                // Carpets and painted lines must not cut into shadows on the floor.
                if (depth - floor).abs() < CARPET {
                    floor
                } else {
                    depth
                }
            })
            .collect();
        let world = Self {
            left: number("left")?,
            right: number("right")?,
            top,
            bottom,
            width: image.width() as usize,
            height: image.height() as usize,
            depth,
        };
        ensure!(
            world.right > world.left && world.top > world.bottom,
            "world.json has an empty view"
        );
        Ok(world)
    }

    /// Size of the view in metres.
    pub fn size(&self) -> (f32, f32) {
        (self.right - self.left, self.top - self.bottom)
    }

    /// Metres from the top left corner of the picture.
    pub fn place(&self, point: Vec3) -> (f32, f32) {
        let [right, up, _] = project(point);
        (right - self.left, self.top - up)
    }

    /// Whether something solid stands between the viewer and a point.
    pub fn hides(&self, point: Vec3) -> bool {
        let (x, y) = self.place(point);
        self.depth_between(self.column(x), self.row(y)) > project(point)[2] + 0.2
    }

    /// Depth map cell left of a position in metres, and the share of the next one.
    pub(crate) fn column(&self, x: f32) -> (u32, f32) {
        cell(x / self.size().0, self.width)
    }
    /// The same for a row.
    pub(crate) fn row(&self, y: f32) -> (u32, f32) {
        cell(y / self.size().1, self.height)
    }
    /// Distance toward the viewer of the nearest solid surface. Blended between cells, so
    /// that the edge of a wall in front of a character is a line and not a staircase.
    pub(crate) fn depth_between(&self, (x, right): (u32, f32), (y, down): (u32, f32)) -> f32 {
        let at = |x: usize, y: usize| {
            self.depth[y.min(self.height - 1) * self.width + x.min(self.width - 1)]
        };
        let (x, y) = (x as usize, y as usize);
        let top = at(x, y) * (1. - right) + at(x + 1, y) * right;
        let bottom = at(x, y + 1) * (1. - right) + at(x + 1, y + 1) * right;
        top * (1. - down) + bottom * down
    }

    /// Open floor without a room.
    pub(crate) fn empty() -> Self {
        Self {
            left: -33.,
            right: 33.,
            top: 23.,
            bottom: -21.,
            width: 1,
            height: 1,
            depth: vec![EMPTY],
        }
    }
}
