//! Draws every clip over the baked room, for checking by eye:
//! `cargo run --release -p dorka-stage3d --example sheet -- <output folder>`
use dorka_stage3d::{Library, Moving, Placement, Ring, Shot, Stage, World};
use image::{Rgba, RgbaImage, imageops};
use std::{path::Path, time::Instant};

fn main() -> anyhow::Result<()> {
    let out = std::env::args().nth(1).unwrap_or(".".into());
    let assets = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../apps/cowork-desktop/assets");
    let world = World::load(&assets.join("world3d"))?;
    let moving = Moving::load(&assets.join("world3d"), &world)?;
    let deck = image::open(assets.join("world3d/deck.png"))?.to_rgba8();
    let pixels_per_metre = deck.width() as f32 / world.size().0;
    let (library, problems) = Library::load(&assets.join("characters3d"))?;
    println!("problems: {problems:?}");
    let mut stage = Stage::new(world, library).with(moving);
    let clips = [
        "idle", "walk", "work", "talk", "inspect", "success", "blocked", "wait", "deliver",
        "offline",
    ];
    let cast: Vec<Placement> = clips
        .iter()
        .enumerate()
        .map(|(i, clip)| Placement {
            id: format!("worker-{i}"),
            character: "sora".into(),
            clip,
            x: (i % 5) as f32 * 3.2 - 8.,
            z: (i / 5) as f32 * 3.2 - 2.4,
            heading: if *clip == "walk" {
                1.57
            } else {
                std::f32::consts::FRAC_PI_4
            },
            speed: if *clip == "walk" { 3.33 } else { 0. },
            ring: [
                None,
                Some(Ring::Selected),
                Some(Ring::Work),
                Some(Ring::Alert),
            ][i % 4],
            sprite: None,
            look: None,
            beat: None,
            seat: None,
            room: String::new(),
        })
        .collect();
    for scale in [1., 0.33] {
        let start = Instant::now();
        let mut tiles = vec![];
        for _ in 0..30 {
            let shot = Shot {
                pixels_per_metre: pixels_per_metre * scale,
                view: None,
                still: false,
                rest: 1,
                coarse: false,
            };
            tiles = stage.scene(1. / 30., &cast, shot).tiles;
        }
        println!(
            "{:.1} ms per frame for {} workers at scale {scale}",
            start.elapsed().as_secs_f32() * 1000. / 30.,
            cast.len()
        );
        let size = |v: u32| (v as f32 * scale) as u32;
        let mut picture = RgbaImage::from_pixel(
            size(deck.width()),
            size(deck.height()),
            Rgba([10, 18, 38, 255]),
        );
        imageops::overlay(
            &mut picture,
            &imageops::resize(
                &deck,
                size(deck.width()),
                size(deck.height()),
                imageops::Triangle,
            ),
            0,
            0,
        );
        for tile in tiles {
            let mut pixels = tile.pixels.to_vec();
            pixels.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
            let image = RgbaImage::from_raw(tile.width as u32, tile.height as u32, pixels).unwrap();
            imageops::overlay(&mut picture, &image, tile.left as i64, tile.top as i64);
        }
        picture.save(Path::new(&out).join(format!("sheet-{scale}.png")))?;
    }
    Ok(())
}
