//! Draws the picture of the application icon from one of the 3D characters:
//! `cargo run --release -p dorka-stage3d --example icon -- <picture.png> [character]`.
//! `scripts/build_app_icon.py` turns it into the icon file.
use dorka_stage3d::{Framing, Library};
use std::path::Path;

fn main() -> anyhow::Result<()> {
    let mut args = std::env::args().skip(1);
    let out = args.next().unwrap_or("icon.png".into());
    let who = args.next().unwrap_or("pip".into());
    let models =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../apps/cowork-desktop/assets/characters3d");
    let (library, _) = Library::load(&models)?;
    let picture = library
        .pictures(&who, "idle", Framing::Bust, (1024, 1024), 1, 0.1)
        .pop()
        .ok_or_else(|| anyhow::anyhow!("no character {who}"))?;
    let mut pixels = picture.pixels.to_vec();
    pixels.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
    image::RgbaImage::from_raw(picture.width as u32, picture.height as u32, pixels)
        .ok_or_else(|| anyhow::anyhow!("picture of the wrong size"))?
        .save(out)?;
    Ok(())
}
