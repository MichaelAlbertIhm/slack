//! Draws the 2D frames of a character that was made in 3D first. `scripts/add_character.py` runs it:
//! `cargo run --release -p dorka-stage3d --example sprites -- <character> <folder>`
use dorka_stage3d::{Framing, Library};
use image::{RgbaImage, imageops};
use std::path::{Path, PathBuf};

/// The canvas of the painted cast. Its feet end 8 pixels above the lower edge.
const CANVAS: (u32, u32) = (96, 112);
/// Pixels from the crown to the feet, as in the painted cast.
const TALL: f32 = 72.;
/// Name, frames and seconds between them.
const CLIPS: [(&str, usize, f32); 7] = [
    ("idle", 4, 0.5),
    ("walk", 8, 0.1),
    ("work", 4, 0.2),
    ("talk", 4, 0.25),
    ("inspect", 4, 0.4),
    ("success", 4, 0.3),
    ("blocked", 4, 0.4),
];

fn main() -> anyhow::Result<()> {
    let mut args = std::env::args().skip(1);
    let (Some(id), Some(folder)) = (args.next(), args.next().map(PathBuf::from)) else {
        anyhow::bail!("name a character and a folder");
    };
    let assets = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../apps/cowork-desktop/assets");
    let (library, _) = Library::load(&assets.join("characters3d"))?;
    std::fs::create_dir_all(&folder)?;
    // `Framing::Whole` shows 1.42 heights, with the feet 0.56 heights below the middle. The line under
    // the soles takes 3 pixels.
    let size = (CANVAS.0 as usize, (TALL * 1.42) as usize);
    let down = 101 - (size.1 as f32 / 2. + TALL * 0.56) as i64;
    for (clip, count, every) in CLIPS {
        let frames = library.pictures(&id, clip, Framing::Whole, size, count, every);
        anyhow::ensure!(!frames.is_empty(), "{id} has no 3D model");
        for (n, frame) in frames.into_iter().enumerate() {
            let mut pixels = frame.pixels;
            for p in pixels.chunks_exact_mut(4) {
                p.swap(0, 2);
                // Hard edges and no shadow, as in the painted cast.
                *<&mut [u8; 4]>::try_from(p)? = if p[3] < 128 {
                    [0; 4]
                } else {
                    [p[0], p[1], p[2], 255]
                };
            }
            let figure = RgbaImage::from_raw(size.0 as u32, size.1 as u32, pixels).unwrap();
            let mut canvas = RgbaImage::new(CANVAS.0, CANVAS.1);
            imageops::overlay(&mut canvas, &figure, 0, down);
            canvas.save(folder.join(format!("{clip}-{n}.png")))?;
        }
    }
    Ok(())
}
