//! Pictures of one character on its own, for lists and the character picker.
use crate::{
    ACTOR_SCALE, Library,
    raster::{Canvas, FINE, Paint},
    stage::{Actor, Placement, in_view, widen},
    world::World,
};

/// Clears the 35 degrees that the room is seen from above, but for a little.
const LEAN: f32 = 0.45;
const RATE: f32 = 30.;

#[derive(Clone, Copy, PartialEq)]
pub enum Framing {
    /// Head and shoulders.
    Bust,
    /// Everything, with room for raised arms.
    Whole,
}
/// Straight-alpha BGRA.
pub struct Picture {
    pub width: usize,
    pub height: usize,
    pub pixels: Vec<u8>,
}

impl Library {
    /// `count` pictures of a clip, `every` seconds apart. Empty without a 3D model.
    pub fn pictures(
        &self,
        character: &str,
        clip: &'static str,
        framing: Framing,
        (width, height): (usize, usize),
        count: usize,
        every: f32,
    ) -> Vec<Picture> {
        let Some(tall) = self.height(character) else {
            return vec![];
        };
        let clips = self.clips_of(character);
        let world = World::empty();
        let mut actor = Actor::new(character, character, self);
        actor.lean(LEAN);
        let tall = tall * ACTOR_SCALE;
        // Metres from the top to the bottom of the picture, and from its middle to the feet.
        let (span, middle) = match framing {
            Framing::Bust => (tall * 0.78, tall * 0.65),
            Framing::Whole => (tall * 1.42, tall * 0.56),
        };
        let density = height as f32 / span;
        let (x, y) = world.place([0.; 3]);
        let (left, top) = (
            (x * density) as i32 - width as i32 / 2,
            ((y - middle) * density) as i32 - height as i32 / 2,
        );
        let mut at = Placement {
            id: character.to_owned(),
            character: character.to_owned(),
            clip: "idle",
            x: 0.,
            z: 0.,
            heading: std::f32::consts::FRAC_PI_4,
            speed: 0.,
            ring: None,
            look: None,
            beat: None,
            seat: None,
            room: String::new(),
            sprite: None,
        };
        // The first clip of a figure starts without its enter clip, and one-shots do not start.
        if clips.looped(clip) {
            at.clip = clip;
        }
        actor.pose(clips, &at, 0., density);
        at.clip = clip;
        let steps = (every * RATE).round().max(1.);
        let mut pictures = vec![];
        for _ in 0..count {
            let lines = actor.lines(density);
            let surfaces = in_view(&world, actor.pose(clips, &at, 0., density));
            let edge =
                |v: i32, size: usize, side: usize| (v + (size * side) as i32) as f32 / density;
            let mut out = Picture {
                width,
                height,
                pixels: vec![0; width * height * 4],
            };
            let mut bounds = [
                edge(left, width, 0),
                edge(top, height, 0),
                edge(left, width, 1),
                edge(top, height, 1),
            ];
            for p in surfaces
                .iter()
                .flat_map(|s| s.floor.iter().chain(&s.points))
            {
                bounds = [
                    bounds[0].min(p[0]),
                    bounds[1].min(p[1]),
                    bounds[2].max(p[0]),
                    bounds[3].max(p[1]),
                ];
            }
            widen(&mut bounds, lines);
            if let Some(mut canvas) = Canvas::new(&world, bounds, density, FINE) {
                for surface in surfaces.iter().filter(|s| s.paint != Paint::Ink) {
                    canvas.shadow(surface);
                }
                let body = canvas.body(surfaces, lines);
                let (from_x, from_y, wide, _, pixels) = canvas.finish(Some(body));
                let skip = ((left - from_x) as usize, (top - from_y) as usize);
                for (y, row) in out.pixels.chunks_exact_mut(width * 4).enumerate() {
                    let start = ((skip.1 + y) * wide + skip.0) * 4;
                    row.copy_from_slice(&pixels[start..start + width * 4]);
                }
            }
            pictures.push(out);
            for _ in 0..steps as usize {
                actor.pose(clips, &at, every / steps, density);
            }
        }
        pictures
    }
}
