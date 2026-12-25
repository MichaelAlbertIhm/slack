//! Animated 3D characters for the desktop workroom.
//!
//! GPUI draws images, not triangles. The room is therefore rendered once by the
//! web engine (`apps/dorka-web/tests/world3d/bake-desktop.mjs`) into a picture
//! and a depth map, and only what moves is drawn live, on the CPU, into one
//! small image each. The depth map hides them behind walls and furniture. Models
//! and clips follow `docs/CHARACTER-3D-CONTRACT.md` and look the same as on the web.
mod animator;
mod clips;
mod effects;
mod emote;
mod face;
mod gaze;
mod mingle;
mod model;
mod moving;
mod portrait;
mod raster;
mod springs;
mod stage;
mod world;

pub use clips::ClipSet;
pub use effects::{CONFETTI, HEARTS, Mote, NOTES, SPARKS, Shape, Sign};
pub use emote::{CHIP_TURNS, FLAT, chip, heart, note, star, wave};
pub use face::Seeded;
pub use model::Model;
pub use moving::Moving;
pub use portrait::{Framing, Picture};
pub use raster::Sprite;
pub use stage::{Library, Placement, Ring, Scene, Shot, Stage, Tile};
pub use world::{World, project};

/// The stage draws characters larger than the furniture, as the web does.
pub const ACTOR_SCALE: f32 = 1.75;
pub const NOMINAL_HEIGHT: f32 = 1.6;

#[cfg(test)]
mod tests;
