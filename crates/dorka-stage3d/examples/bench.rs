//! Milliseconds per frame for a full room:
//! `cargo run --release -p dorka-stage3d --example bench`
use dorka_stage3d::{Library, Moving, Placement, Shot, Stage, World};
use std::{path::Path, time::Instant};

fn main() -> anyhow::Result<()> {
    let assets = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../apps/cowork-desktop/assets");
    let (library, _) = Library::load(&assets.join("characters3d"))?;
    let names: Vec<String> = library.characters().map(str::to_owned).collect();
    let clips = ["idle", "walk", "work", "talk", "inspect"];
    let world = World::load(&assets.join("world3d"))?;
    let moving = Moving::load(&assets.join("world3d"), &world)?;
    let mut stage = Stage::new(world, library).with(moving);
    let cast: Vec<Placement> = (0..20)
        .map(|i| Placement {
            id: format!("worker-{i}"),
            character: names[i % names.len()].clone(),
            clip: clips[i % 5],
            x: (i % 5) as f32 * 3.2 - 8.,
            z: (i / 5) as f32 * 3.2 - 4.8,
            heading: i as f32,
            speed: if i % 5 == 1 { 3.33 } else { 0. },
            ring: None,
            sprite: None,
            look: None,
            beat: None,
            seat: None,
            room: String::new(),
        })
        .collect();
    for (density, workers, rest, coarse) in [
        (30., 20, 1, false),
        (60., 0, 1, false),
        (60., 20, 1, false),
        (60., 20, 2, false),
        (60., 20, 2, true),
        (120., 20, 2, false),
        (120., 20, 2, true),
        (120., 20, 4, true),
    ] {
        let shot = Shot {
            pixels_per_metre: density,
            view: None,
            still: false,
            rest,
            coarse,
        };
        let mut times: Vec<f32> = (0..60)
            .map(|_| {
                let start = Instant::now();
                stage.scene(1. / 30., &cast[..workers], shot);
                start.elapsed().as_secs_f32() * 1000.
            })
            .collect();
        times.sort_by(f32::total_cmp);
        println!(
            "{workers} workers at {density} pixels per metre, 1 in {rest}{}: median {:.1} ms, 95% {:.1} ms",
            if coarse { " coarse" } else { "" },
            times[30],
            times[57]
        );
    }
    Ok(())
}
