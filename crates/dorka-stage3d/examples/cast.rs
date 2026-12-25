//! Draws every character in a few poses on one picture, for checking by eye:
//! `cargo run --release -p dorka-stage3d --example cast -- <picture.png> [clip ...]`
use dorka_stage3d::{Library, Placement, Stage, World};
use image::{Rgba, RgbaImage, imageops};
use std::path::Path;

fn main() -> anyhow::Result<()> {
    let mut args = std::env::args().skip(1);
    let out = args.next().unwrap_or("cast.png".into());
    let mut clips: Vec<&'static str> = args.map(|a| &*a.leak()).collect();
    if clips.is_empty() {
        clips = vec!["idle", "walk", "work"];
    }
    let assets = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../apps/cowork-desktop/assets");
    let (library, problems) = Library::load(&assets.join("characters3d"))?;
    println!("problems: {problems:?}");
    let mut names: Vec<String> = library.characters().map(str::to_owned).collect();
    names.sort();
    let mut stage = Stage::new(World::load(&assets.join("world3d"))?, library);
    const CELL: (u32, u32) = (250, 330);
    let mut picture = RgbaImage::from_pixel(
        CELL.0 * names.len().div_ceil(2) as u32,
        CELL.1 * 2 * clips.len() as u32,
        Rgba([88, 118, 176, 255]),
    );
    for (row, clip) in clips.iter().enumerate() {
        // An open stretch of the corridor. One worker at a time, in the same place.
        for (i, name) in names.iter().enumerate() {
            let at = [Placement {
                id: format!("{name}-{clip}"),
                character: name.clone(),
                clip,
                x: 9.6,
                z: -0.8,
                heading: std::f32::consts::FRAC_PI_4,
                speed: if *clip == "walk" { 3.33 } else { 0. },
                ring: None,
                sprite: None,
                look: None,
                beat: None,
                seat: None,
                room: String::new(),
            }];
            let mut tiles = vec![];
            for _ in 0..50 {
                tiles = stage.frame(1. / 30., &at, 90., None, false);
            }
            let foot = World::load(&assets.join("world3d"))?.place([9.6, 0., -0.8]);
            let half = names.len().div_ceil(2);
            let corner = (
                (i % half) as i64 * CELL.0 as i64 + 105,
                (row * 2 + i / half) as i64 * CELL.1 as i64 + 290,
            );
            for tile in tiles {
                let mut pixels = tile.pixels.to_vec();
                pixels.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
                let image =
                    RgbaImage::from_raw(tile.width as u32, tile.height as u32, pixels).unwrap();
                let left = corner.0 + tile.left as i64 - (foot.0 * 90.) as i64;
                let top = corner.1 + tile.top as i64 - (foot.1 * 90.) as i64;
                imageops::overlay(&mut picture, &image, left, top);
            }
        }
    }
    picture.save(out)?;
    println!("{}", names.join(" "));
    Ok(())
}
