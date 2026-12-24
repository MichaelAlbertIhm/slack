//! Milliseconds per frame for a full room:
//! `cargo run --release -p dorka-stage3d --example bench`
use dorka_stage3d::{Library, Placement, Stage, World};
use std::{path::Path, time::Instant};

fn main() -> anyhow::Result<()> {
    let assets = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../apps/cowork-desktop/assets");
    let (library, _) = Library::load(&assets.join("characters3d"))?;
    let names: Vec<String> = library.characters().map(str::to_owned).collect();
    let clips = ["idle", "walk", "work", "talk", "inspect"];
    let mut stage = Stage::new(World::load(&assets.join("world3d"))?, library);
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
        })
        .collect();
    for density in [30., 60., 120.] {
        let mut times: Vec<f32> = (0..60)
            .map(|_| {
                let start = Instant::now();
                stage.frame(1. / 30., &cast, density, None, false);
                start.elapsed().as_secs_f32() * 1000.
            })
            .collect();
        times.sort_by(f32::total_cmp);
        println!(
            "20 workers at {density} pixels per metre: median {:.1} ms, 95% {:.1} ms",
            times[30], times[57]
        );
    }
    Ok(())
}
