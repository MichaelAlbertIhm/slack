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
        let depth = image
            .pixels()
            .map(|p| match u16::from_be_bytes([p[0], p[1]]) {
                0 => f32::NEG_INFINITY,
                v => far + (v - 1) as f32 / 65534. * (near - far),
            })
            .collect();
        let world = Self {
            left: number("left")?,
            right: number("right")?,
            top: number("top")?,
            bottom: number("bottom")?,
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

    /// Distance toward the viewer of the nearest solid surface, for metres from the top left.
    pub fn depth(&self, x: f32, y: f32) -> f32 {
        let (w, h) = self.size();
        let column = (x / w * self.width as f32).floor();
        let row = (y / h * self.height as f32).floor();
        if column < 0. || row < 0. || column >= self.width as f32 || row >= self.height as f32 {
            return f32::NEG_INFINITY;
        }
        self.depth[row as usize * self.width + column as usize]
    }

    #[cfg(test)]
    pub(crate) fn empty() -> Self {
        Self {
            left: -33.,
            right: 33.,
            top: 23.,
            bottom: -21.,
            width: 1,
            height: 1,
            depth: vec![f32::NEG_INFINITY],
        }
    }
}
