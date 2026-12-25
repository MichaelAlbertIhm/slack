use super::{animator::Animator, *};
use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    sync::Arc,
};

fn assets() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../apps/cowork-desktop/assets")
}
fn library() -> Library {
    let (library, problems) = Library::load(&assets().join("characters3d")).unwrap();
    assert!(problems.is_empty(), "{problems:?}");
    library
}
fn worker(clip: &'static str, x: f32, z: f32) -> Placement {
    Placement {
        id: "a".into(),
        character: "sora".into(),
        clip,
        x,
        z,
        heading: 0.8,
        speed: 0.,
        ring: None,
        sprite: None,
        look: None,
        beat: None,
        seat: None,
        room: String::new(),
    }
}
fn solid(tile: &Tile) -> usize {
    tile.pixels.chunks_exact(4).filter(|p| p[3] == 255).count()
}

#[test]
fn every_clip_draws_a_complete_moving_body() {
    let clips: Vec<String> = library().clips.names().map(str::to_owned).collect();
    for name in [
        "idle", "walk", "work", "talk", "inspect", "success", "blocked", "wait", "deliver",
        "offline",
    ] {
        assert!(clips.iter().any(|c| c == name), "missing {name}");
    }
    for clip in [
        "idle", "work", "talk", "inspect", "success", "blocked", "deliver",
    ] {
        let mut stage = Stage::new(World::empty(), library());
        stage.frame(0., &[worker("idle", 0., 0.)], 40., None, false);
        let mut frames = vec![];
        for _ in 0..24 {
            let tile = stage
                .frame(1. / 24., &[worker(clip, 0., 0.)], 40., None, false)
                .remove(0);
            assert!(
                tile.three_d && solid(&tile) > 1500,
                "{clip}: {}",
                solid(&tile)
            );
            frames.push(tile.pixels);
        }
        frames.dedup();
        assert!(frames.len() > 10, "{clip} does not move");
    }
}

#[test]
fn reduced_motion_holds_one_pose() {
    let mut stage = Stage::new(World::empty(), library());
    let first = stage
        .frame(0.1, &[worker("work", 0., 0.)], 30., None, true)
        .remove(0);
    let later = stage
        .frame(0.7, &[worker("work", 0., 0.)], 30., None, true)
        .remove(0);
    assert_eq!(first.pixels, later.pixels);
}

#[test]
fn walls_hide_workers_behind_them_but_not_in_front() {
    let world = || World::load(&assets().join("world3d")).unwrap();
    let mut open = Stage::new(World::empty(), library());
    let mut room = Stage::new(world(), library());
    let mut share = |x, z| {
        let at = [worker("idle", x, z)];
        let whole = solid(&open.frame(0., &at, 40., None, true)[0]);
        solid(&room.frame(0., &at, 40., None, true)[0]) as f32 / whole as f32
    };
    // The corridor is open floor beyond the table for table tennis. Cell (5, 1) lies behind the tall rear wall of the first room.
    let open_floor = share((23. - 15.5) * 1.6, -0.8);
    let behind = share((5. - 15.5) * 1.6, (1. - 11.5) * 1.6);
    assert!(open_floor > 0.98, "{open_floor}");
    assert!(behind < 0.5, "{behind}");
}

#[test]
fn a_worker_without_a_model_shows_its_picture() {
    let mut stage = Stage::new(World::empty(), library());
    let mut p = worker("idle", 1., 2.);
    p.character = "nobody".into();
    assert!(
        stage
            .frame(0., std::slice::from_ref(&p), 40., None, false)
            .is_empty()
    );
    p.sprite = Some(Sprite {
        width: 2,
        height: 4,
        pixels: [10u8, 20, 30, 255].repeat(8).into(),
        foot: (1., 4.),
        pixels_per_metre: 2.,
    });
    let tile = stage.frame(0., &[p], 40., None, false).remove(0);
    assert!(!tile.three_d);
    // 1 x 2 metres at 40 pixels per metre.
    let count = tile
        .pixels
        .chunks_exact(4)
        .filter(|p| p == &[10, 20, 30, 255])
        .count();
    assert!((3000..3400).contains(&count), "{count}");
}

#[test]
fn feet_stay_at_the_placed_point() {
    let world = World::empty();
    let (x, y) = world.place([3.2, 0., -4.]);
    let mut stage = Stage::new(world, library());
    let tile = stage
        .frame(0., &[worker("idle", 3.2, -4.)], 40., None, true)
        .remove(0);
    let (x, y) = (x * 40. - tile.left as f32, y * 40. - tile.top as f32);
    assert!(
        x > 0. && x < tile.width as f32 && y > tile.height as f32 * 0.5 && y < tile.height as f32
    );
}

#[test]
fn a_broken_rig_names_every_problem() {
    let bytes = std::fs::read(assets().join("characters3d/clips.glb")).unwrap();
    // The clip file has the skeleton but nothing to draw.
    assert!(
        Model::from_glb(&bytes)
            .err()
            .unwrap()
            .to_string()
            .contains("no triangle meshes")
    );
    let text = String::from_utf8_lossy(&bytes).contains("leftHand");
    assert!(text);
    let mut renamed = bytes.clone();
    let at = bytes
        .windows(10)
        .position(|w| w == b"\"leftHand\"")
        .unwrap();
    renamed[at + 1] = b'X';
    let problem = Model::from_glb(&renamed).err().unwrap().to_string();
    assert!(problem.contains("missing joint leftHand"), "{problem}");
}

#[test]
fn sitting_down_and_standing_up_surround_the_work_loop() {
    let clips = library().clips;
    let mut animator = Animator::new("nobody", 0.3);
    let mut seen: Vec<String> = vec![];
    let mut run = |animator: &mut Animator, name: &str, seconds: f32| {
        animator.play(&clips, name);
        for _ in 0..(seconds * 30.) as usize {
            animator.update(&clips, 1. / 30., 1., false);
            let top = animator.layers().last().unwrap().0.to_owned();
            if seen.last() != Some(&top) {
                seen.push(top);
            }
            let total: f32 = animator.layers().iter().map(|l| l.2).sum();
            assert!((total - 1.).abs() < 1e-3);
            assert_eq!(
                animator.current() == "work",
                animator.clip(&clips).props == ["laptop"]
            );
        }
    };
    run(&mut animator, "idle", 0.5);
    run(&mut animator, "work", 4.);
    run(&mut animator, "idle", 4.);
    run(&mut animator, "work", 4.);
    run(&mut animator, "walk", 1.);
    assert_eq!(
        seen,
        [
            "idle", "work_in", "work", "work_out", "idle", "work_in", "work", "walk"
        ]
    );
}

#[test]
fn workers_outside_the_view_are_not_drawn() {
    let world = World::empty();
    let (x, y) = world.place([0., 0., 0.]);
    let mut stage = Stage::new(world, library());
    let cast = [worker("idle", 0., 0.)];
    let mut count = |view| stage.frame(0.1, &cast, 20., Some(view), false).len();
    assert_eq!(count([x - 5., y - 5., x + 5., y + 5.]), 1);
    assert_eq!(count([x + 9., y - 5., x + 19., y + 5.]), 0);
}

#[test]
fn the_room_moves_and_reacts_to_people_at_work() {
    let folder = assets().join("world3d");
    let world = World::load(&folder).unwrap();
    let moving = Moving::load(&folder, &world).unwrap();
    let mut stage = Stage::new(world, library()).with(moving);
    let shot = |still| Shot {
        pixels_per_metre: 20.,
        view: None,
        still,
        rest: 1,
        coarse: false,
    };
    let mut scene = |clip, still| stage.scene(0.1, &[worker(clip, 0., 0.)], shot(still));
    let pixels =
        |s: Scene| -> Vec<Arc<Vec<u8>>> { s.tiles.into_iter().map(|t| t.pixels).collect() };
    let still = pixels(scene("idle", true));
    assert!(still.len() >= 6, "{} machines", still.len());
    assert_eq!(still, pixels(scene("idle", true)));
    // Screens join in, and nothing stays as it was.
    let first = pixels(scene("idle", false));
    assert!(first.len() > still.len() + 10);
    assert_ne!(first, pixels(scene("idle", false)));
    // Confetti waits for the top of the jump.
    let chips = |s: Scene| {
        let chip = |m: &&Mote| matches!(m.shape, Shape::Chip(_));
        s.motes.iter().filter(chip).count()
    };
    assert_eq!(chips(scene("success", false)), 0);
    let most = (0..20).map(|_| chips(scene("success", false))).max();
    assert!(most > Some(40), "{most:?}");
    assert!(scene("idle", true).motes.is_empty());
    // A station gives something while somebody uses it.
    let mut shapes = |clip| -> Vec<Shape> {
        scene("idle", true);
        let last = (0..10).map(|_| scene(clip, false)).last().unwrap();
        last.motes.into_iter().map(|m| m.shape).collect()
    };
    for (clip, shape) in [("music", Shape::Note), ("pet", Shape::Heart)] {
        assert!(shapes(clip).contains(&shape), "{clip}");
        assert!(!shapes("idle").contains(&shape));
    }
}

#[test]
fn short_and_tall_characters_sit_at_the_same_height() {
    let library = library();
    let hips = |model: &model::Model, clip: &str, time: f32| {
        library.clips.pose(model, &[(clip, time, 1.)])[model.bones["hips"]].t[1]
    };
    for (id, model) in &library.models {
        for clip in ["desk", "rest"] {
            let seat = hips(model, clip, 0.);
            let chair = hips(&library.models["pip"], clip, 0.);
            assert!((seat - chair).abs() < 0.001, "{id} {clip}: {seat}");
            // They start on their own feet and end on the seat without a jump.
            let enter = library.clips.get(clip).enter.clone().unwrap();
            let end = library.clips.get(&enter).duration;
            assert!((hips(model, &enter, 0.) - model.hip_height).abs() < 0.01);
            assert!((hips(model, &enter, end) - seat).abs() < 0.01);
        }
    }
}

#[test]
fn people_take_turns_to_talk_and_wave_once_to_a_passer_by() {
    let mut mingle = mingle::Mingle::default();
    let person = |id: &str, clip, x, speed| Placement {
        id: id.into(),
        speed,
        room: "meeting".into(),
        ..worker(clip, x, 0.)
    };
    let table = [
        person("a", "chat", 0., 0.),
        person("b", "chat", 1., 0.),
        person("c", "idle", 2., 0.),
        person("d", "idle", 3., 3.),
    ];
    let (mut spoke, mut waved) = (HashSet::new(), 0);
    for _ in 0..200 {
        let mut cast = table.to_vec();
        mingle.update(0.1, &mut cast, |_| false, |_, _| false);
        let mut clips = [cast[0].clip, cast[1].clip];
        let speaker = clips.iter().position(|c| *c == "chat").unwrap();
        assert_eq!(cast[1 - speaker].look, Some((speaker as f32, 0.)));
        spoke.insert(speaker);
        clips.sort();
        assert_eq!(clips, ["chat", "listen"]);
        waved += (cast[2].clip == "greet") as usize;
        assert_eq!(cast[3].clip, "idle");
    }
    assert_eq!(spoke.len(), 2);
    assert!((15..=20).contains(&waved), "{waved}");
    // A colleague's success is applauded once, for as long as it takes.
    let mut claps = 0;
    for _ in 0..60 {
        let mut cast = table.to_vec();
        mingle.update(0.1, &mut cast, |id| id == "a", |_, _| false);
        claps += (cast[2].clip == "clap") as usize;
    }
    assert!((22..=26).contains(&claps), "{claps}");
    // Coffee is for those with nothing to do and a mug.
    let mut cups = 0;
    for _ in 0..470 {
        let mut cast = vec![person("c", "idle", 2., 0.), person("e", "blocked", 1., 0.)];
        mingle.update(0.1, &mut cast, |_| false, |_, c| c == "drink");
        cups += (cast[0].clip == "drink") as usize;
        assert_eq!(cast[1].clip, "blocked");
    }
    assert!((115..=125).contains(&cups), "{cups}");
    // With everything at hand, the breaks take turns.
    let (mut breaks, mut sofa) = (HashSet::new(), HashSet::new());
    for _ in 0..2000 {
        let mut cast = vec![person("c", "idle", 2., 0.), person("s", "rest", 1., 0.)];
        cast[1].room = "lounge".into();
        mingle.update(0.1, &mut cast, |_| false, |_, _| true);
        breaks.insert(cast[0].clip);
        sofa.insert(cast[1].clip);
    }
    for clip in ["drink", "stretch", "dance", "yawn"] {
        assert!(breaks.contains(clip), "{breaks:?}");
    }
    assert!(sofa.contains("phone") && sofa.contains("snack"), "{sofa:?}");
    // Whoever is at the board speaks, and the table listens.
    for _ in 0..100 {
        let mut cast = table.to_vec();
        cast[2].clip = "present";
        mingle.update(0.1, &mut cast, |_| false, |_, _| false);
        assert_eq!(
            [cast[0].clip, cast[1].clip, cast[2].clip],
            ["listen", "listen", "present"]
        );
        assert_eq!(cast[0].look, Some((2., 0.)));
    }
}

#[test]
fn people_on_the_sofa_tell_stories_in_turn_and_then_rest() {
    let mut mingle = mingle::Mingle::default();
    let sofa: Vec<_> = ["a", "b", "c"]
        .into_iter()
        .enumerate()
        .map(|(i, id)| Placement {
            id: id.into(),
            room: "lounge".into(),
            ..worker("rest", i as f32, 0.)
        })
        .collect();
    let (mut tellers, mut quiet) = (vec![], 0);
    for _ in 0..1000 {
        let mut cast = sofa.clone();
        mingle.update(0.1, &mut cast, |_| false, |_, _| false);
        let telling: Vec<_> = (0..3).filter(|&i| cast[i].clip == "gossip").collect();
        let Some(&teller) = telling.first() else {
            quiet += 1;
            continue;
        };
        assert_eq!(telling.len(), 1);
        for (i, p) in cast.iter().enumerate() {
            assert!(p.look.is_some() && (i == teller || p.look == Some((teller as f32, 0.))));
        }
        if tellers.last() != Some(&teller) {
            tellers.push(teller);
        }
    }
    assert!(tellers.len() >= 3 && tellers[0] != tellers[1] && tellers[1] != tellers[2]);
    assert!((400..=700).contains(&quiet), "{quiet}");
    // Nobody talks to an empty sofa.
    for _ in 0..600 {
        let mut cast = sofa[..1].to_vec();
        mingle.update(0.1, &mut cast, |_| false, |_, _| false);
        assert_eq!(cast[0].clip, "rest");
    }
}

#[test]
fn talking_changes_to_listening_without_standing_up() {
    let clips = library().clips;
    let mut animator = Animator::new("nobody", 0.3);
    let mut seen: Vec<String> = vec![];
    for name in ["idle", "chat", "listen", "chat", "idle"] {
        animator.play(&clips, name);
        for _ in 0..90 {
            animator.update(&clips, 1. / 30., 1., false);
            let top = animator.layers().last().unwrap().0.to_owned();
            if seen.last() != Some(&top) {
                seen.push(top);
            }
        }
    }
    assert_eq!(
        seen,
        [
            "idle", "chat_in", "chat", "listen", "chat", "chat_out", "idle"
        ]
    );
}

#[test]
fn a_success_at_a_desk_is_celebrated_on_the_chair() {
    let library = library();
    let clips = library.clips_of("sora");
    let mut animator = Animator::new("sora", 0.3);
    let mut seen: Vec<String> = vec![];
    let (mut sunk, mut peaks) = (vec![], 0);
    for name in ["desk", "success", "idle", "success"] {
        animator.play(clips, name);
        for _ in 0..150 {
            animator.update(clips, 1. / 30., 1., false);
            let top = animator.layers().last().unwrap().0.to_owned();
            if top == "cheer" {
                sunk.push(animator.sunk(clips));
                peaks += usize::from(animator.peaked(clips));
            }
            if seen.last() != Some(&top) {
                seen.push(top);
            }
        }
    }
    assert_eq!(seen, ["desk", "cheer", "idle", "success", "idle"]);
    assert!(peaks > 0 && peaks < sunk.len(), "{peaks} of {}", sunk.len());
    assert_eq!((sunk[0], *sunk.last().unwrap()), (1., 0.));
    assert!(sunk.is_sorted_by(|a, b| a >= b));
}

#[test]
fn a_sign_follows_the_head_down_to_a_chair() {
    let mut stage = Stage::new(World::empty(), library());
    let shot = Shot {
        pixels_per_metre: 20.,
        view: None,
        still: true,
        rest: 1,
        coarse: false,
    };
    let mut sign = |clip| stage.scene(0., &[worker(clip, 0., 0.)], shot).motes;
    assert!(sign("idle").is_empty());
    let (standing, asleep) = (sign("blocked"), sign("offline"));
    assert_eq!(standing[0].shape, Shape::Sign(Sign::Alert, false));
    assert_eq!(asleep[0].shape, Shape::Sign(Sign::Sleep, false));
    // The z has drifted up by a fifth of a metre at this moment.
    let fall = asleep[0].y - standing[0].y + 0.21;
    assert!(fall > 0.25, "{fall}");
}

#[test]
fn clips_of_one_character_replace_the_shared_ones_of_the_same_name() {
    let library = library();
    let shared = &library.clips;
    let own = library.clips_of("sora");
    assert!(own.get("desk").own && !shared.get("desk").own);
    assert!(shared.names().all(|name| own.names().any(|n| n == name)));
    // They are not fitted to the body, because they already are.
    let own = shared.with_own(shared.only("walk"), "sora").unwrap();
    let model = &library.models["sora"];
    let hips = |set: &ClipSet| set.pose(model, &[("walk", 0.2, 1.)])[model.bones["hips"]].t[1];
    assert!(hips(&own) > hips(shared) + 0.02);
}
