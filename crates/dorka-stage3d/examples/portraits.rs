//! Draws the picker pictures of every character, for checking by eye:
//! `cargo run --release -p dorka-stage3d --example portraits -- <picture.png>`
use dorka_stage3d::{Framing, Library};
use image::{Rgba, RgbaImage, imageops};
use std::path::Path;

fn main() -> anyhow::Result<()> {
    let out = std::env::args().nth(1).unwrap_or("portraits.png".into());
    let assets = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../apps/cowork-desktop/assets");
    let (library, _) = Library::load(&assets.join("characters3d"))?;
    let mut names: Vec<String> = library.characters().map(str::to_owned).collect();
    names.sort();
    let shots = [
        ("idle", Framing::Bust),
        ("idle", Framing::Whole),
        ("work", Framing::Whole),
        ("success", Framing::Whole),
    ];
    let (w, h) = (192, 224);
    let mut sheet = RgbaImage::from_pixel(
        w * names.len().div_ceil(2) as u32,
        h * 2 * shots.len() as u32,
        Rgba([247, 249, 248, 255]),
    );
    let half = names.len().div_ceil(2);
    for (row, (clip, framing)) in shots.into_iter().enumerate() {
        for (i, name) in names.iter().enumerate() {
            let size = (w as usize, h as usize);
            let count = if framing == Framing::Bust { 1 } else { 4 };
            let mut pictures = library.pictures(name, clip, framing, size, count, 0.2);
            let mut pixels = pictures.pop().unwrap().pixels;
            pixels.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
            let image = RgbaImage::from_raw(w, h, pixels).unwrap();
            let (x, y) = ((i % half) as u32 * w, (row * 2 + i / half) as u32 * h);
            imageops::overlay(&mut sheet, &image, x as i64, y as i64);
        }
    }
    sheet.save(out)?;
    Ok(())
}
