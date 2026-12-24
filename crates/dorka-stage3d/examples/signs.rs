//! Draws the signs and sparks side by side, for checking by eye:
//! `cargo run --release -p dorka-stage3d --example signs -- <output file>`
use dorka_stage3d::{CONFETTI, SPARKS, Sign, chip, star};
use image::{Rgba, RgbaImage, imageops};

fn main() -> anyhow::Result<()> {
    let out = std::env::args().nth(1).unwrap_or("signs.png".into());
    let signs = Sign::ALL.into_iter().map(|sign| sign.picture(false));
    let pictures: Vec<_> = signs
        .chain(SPARKS.into_iter().map(star))
        .chain(
            CONFETTI
                .into_iter()
                .enumerate()
                .map(|(turn, c)| chip(c, turn)),
        )
        .collect();
    let mut sheet =
        RgbaImage::from_pixel(pictures.len() as u32 * 128, 128, Rgba([80, 110, 150, 255]));
    for (i, mut p) in pictures.into_iter().enumerate() {
        p.pixels.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
        let image = RgbaImage::from_raw(p.width as u32, p.height as u32, p.pixels).unwrap();
        imageops::overlay(&mut sheet, &image, i as i64 * 128, 0);
    }
    Ok(sheet.save(out)?)
}
