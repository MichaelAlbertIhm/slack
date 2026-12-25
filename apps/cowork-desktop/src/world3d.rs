//! The 3D workroom: loads the baked room, runs the character stage off the UI
//! thread and keeps the camera. `world_view.rs` lays the result out.
use super::*;
use crate::{
    navigation::Cheer,
    pastimes::{GAMES, HIGH_FIVE},
};
use dorka_stage3d::{
    CHIP_TURNS, Framing, Library, Mote, Moving, Picture as Drawn, Placement, Ring, Scene, Shape,
    Shot, Sign, Sprite, Stage, World, chip as chip_picture,
};
use std::{cell::Cell, collections::HashSet, path::Path, rc::Rc};

const FRAME: Duration = Duration::from_millis(33);
/// Another window has the focus: keep moving, but leave the processor alone.
const BACKGROUND_FRAME: Duration = Duration::from_millis(66);
/// The rooms and corridors with their walls, in metres. Zoom 1 fits this in the window.
const ROOMS: ([f32; 2], f32) = ([22.4, 14.4], 3.3);
/// Share of the full resolution to draw workers at, the frames for each new picture of those who
/// stand or sit, and whether edges are hard, from best to fastest. Hard edges suit the pixel art
/// better than a picture drawn small and blown up, so that comes last.
const QUALITY: [(f32, usize, bool); 5] = [
    (1., 1, false),
    (1., 2, false),
    (1., 2, true),
    (1., 3, true),
    (0.7, 3, true),
];
/// How long the view stays in a room when it goes round by itself.
const STAY: Duration = Duration::from_secs(9);
/// Milliseconds per frame above and below which the quality changes.
const PACE: (f32, f32) = (42., 36.);
/// Seconds below the second pace before a better picture is tried. Every try that fails
/// doubles them, up to the second number.
const PATIENCE: (f32, f32) = (3., 60.);
/// Pixels of the pictures in lists, shown at up to 84 x 96 points.
const BUST: (usize, usize) = (144, 168);
/// The same for the moving picture in the character picker.
const PREVIEW: (usize, usize) = (288, 336);
/// Seconds that a short loop such as a step is repeated for, and the pause after an action that
/// happens once.
const PREVIEW_SECONDS: f32 = 2.;
const PREVIEW_PAUSE: f32 = 0.6;
const PREVIEW_RATE: f32 = 12.;
/// Size, number and rate of the pictures of each character on the welcome screen.
const GREETING: (usize, usize) = (200, 260);
const GREETING_FRAMES: usize = 72;
const GREETING_RATE: f32 = 12.;
/// The second player of a game runs this part of the loop behind the first: half a stroke of eight.
const ANSWER: f32 = 1. / 16.;
/// Metres between two people who play rock, paper, scissors, and radians that both turn from each
/// other to the viewer.
const APART: f32 = 1.75;
const OPEN: f32 = 0.6;
/// How much people move up to each other for a photo, as a share of the way to the middle.
const CLOSE: f32 = 0.22;
/// Metres from the middle of a ring, and the pace of the steps into it.
const RING: f32 = 0.91;
const RING_PACE: f32 = 0.8;
/// The light of a camera: seconds until it has faded, metres across, and how bright it is.
const FLASH: (f32, f32, f32) = (0.3, 9., 0.75);
/// How far a speaker looks for a listener, in metres.
const EARSHOT: f32 = 7.;
pub const ZOOM: (f32, f32) = (0.8, 4.);

type View = [f32; 4];
/// One frame for the background: stage, seconds, cast, shot.
type Job = (Arc<Mutex<Stage>>, f32, Vec<Placement>, Shot);

/// A loaded picture with smaller copies, because GPUI has no mipmaps.
struct Picture(Vec<Arc<RenderImage>>);
impl Picture {
    fn load(path: &Path, levels: usize) -> anyhow::Result<Self> {
        let mut image = image::open(path)?.to_rgba8();
        for p in image.pixels_mut() {
            p.0.swap(0, 2);
        }
        Ok(Self::new(image, levels))
    }
    fn drawn(picture: Drawn, levels: usize) -> Option<Self> {
        let (width, height) = (picture.width as u32, picture.height as u32);
        let image = image::RgbaImage::from_raw(width, height, picture.pixels)?;
        Some(Self::new(image, levels))
    }
    fn new(mut image: image::RgbaImage, levels: usize) -> Self {
        let mut out = vec![];
        for level in 0..levels {
            if level > 0 {
                let (w, h) = image.dimensions();
                image = image::imageops::thumbnail(&weighted(image), w / 2, h / 2);
                for p in image.pixels_mut().filter(|p| p.0[3] > 0) {
                    let alpha = u32::from(p.0[3]);
                    for v in &mut p.0[..3] {
                        *v = (u32::from(*v) * 255 / alpha).min(255) as u8;
                    }
                }
            }
            out.push(image.clone());
        }
        Self(out.into_iter().map(render_image).collect())
    }
    /// The smallest copy that is still sharp at this many device pixels across.
    fn at(&self, width: f32) -> Arc<RenderImage> {
        let wide = |i: &&Arc<RenderImage>| i32::from(i.size(0).width) as f32 >= width * 0.9;
        self.0.iter().rev().find(wide).unwrap_or(&self.0[0]).clone()
    }
}
/// Colours times their opacity, so that clear pixels do not darken the edges of a smaller copy.
fn weighted(mut image: image::RgbaImage) -> image::RgbaImage {
    for p in image.pixels_mut().filter(|p| p.0[3] < 255) {
        let alpha = u32::from(p.0[3]);
        for v in &mut p.0[..3] {
            *v = (u32::from(*v) * alpha / 255) as u8;
        }
    }
    image
}
fn drawn(picture: Drawn) -> Option<Arc<RenderImage>> {
    let (width, height) = (picture.width as u32, picture.height as u32);
    image::RgbaImage::from_raw(width, height, picture.pixels).map(render_image)
}
/// Soft white light, brightest in the middle.
fn flash_picture() -> Arc<RenderImage> {
    const SIZE: u32 = 192;
    let half = SIZE as f32 / 2.;
    render_image(image::RgbaImage::from_fn(SIZE, SIZE, |x, y| {
        let far = (x as f32 + 0.5 - half).hypot(y as f32 + 0.5 - half) / half;
        let edge = far.min(1.);
        let light = 1. - edge * edge * (3. - 2. * edge);
        // Blue first, as GPUI wants it.
        image::Rgba([240, 250, 255, (light * light * 255.) as u8])
    }))
}
pub(super) fn render_image(image: image::RgbaImage) -> Arc<RenderImage> {
    Arc::new(RenderImage::new(vec![image::Frame::new(image)]))
}

/// A room with its lights in the alarm colour, to fade in over the deck picture.
struct Alarm {
    room: String,
    /// Metres from the top left of the deck picture.
    left: f32,
    top: f32,
    width: f32,
    height: f32,
    picture: Picture,
}
fn alarms(folder: &Path) -> anyhow::Result<Vec<Alarm>> {
    let list = std::fs::read(folder.join("alarms.json"))?;
    let list: HashMap<String, HashMap<String, f32>> = serde_json::from_slice(&list)?;
    let read = |(room, place): (String, HashMap<String, f32>)| {
        let metres = |key: &str| place.get(key).copied().unwrap_or_default();
        Ok(Alarm {
            left: metres("left"),
            top: metres("top"),
            width: metres("width"),
            height: metres("height"),
            picture: Picture::load(&folder.join(format!("alarm-{room}.png")), 3)?,
            room,
        })
    };
    list.into_iter().map(read).collect()
}

/// How dark the world below is at an hour of the day, and how close to sunrise or sunset. The
/// same as `clock` in `room/workroom.ts`.
fn daylight(hour: f32) -> (f32, f32) {
    let smooth = |from: f32, to: f32| {
        let t = ((hour - from) / (to - from)).clamp(0., 1.);
        t * t * (3. - 2. * t)
    };
    let near = |at: f32, reach: f32| 1. - (hour - at).abs() / reach;
    let night = 1. - smooth(5.5, 7.5) * (1. - smooth(17., 19.5));
    (night, near(6.5, 1.5).max(near(18.2, 1.7)).max(0.))
}
/// Hour of the day on this computer's clock.
#[cfg(windows)]
fn local_hour() -> f32 {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        /// Year, month, day of the week, day, hour, minute, second, millisecond.
        fn GetLocalTime(time: *mut [u16; 8]);
    }
    let mut time = [0; 8];
    // SAFETY: the function only fills in the eight numbers of a SYSTEMTIME.
    unsafe { GetLocalTime(&mut time) };
    f32::from(time[4]) + f32::from(time[5]) / 60.
}
#[cfg(not(windows))]
fn local_hour() -> f32 {
    12.
}

struct Loaded {
    deck: Picture,
    alarms: Vec<Alarm>,
    /// The world below the ship by day, at night, and at sunrise and sunset.
    space: [Arc<RenderImage>; 3],
    /// What the light at night and at sunrise and sunset lays over the deck picture.
    shades: [Arc<RenderImage>; 2],
    /// Metres across and down the deck picture.
    size: (f32, f32),
    /// Middle of the rooms, in metres from the top left of the picture.
    middle: (f32, f32),
    /// Metres across and down the rooms.
    rooms: (f32, f32),
    corner: (f32, f32),
    stage: Arc<Mutex<Stage>>,
    library: Library,
    /// Characters that have a 3D model.
    modelled: HashSet<String>,
    /// The clips that anybody has.
    clips: Arc<HashSet<String>>,
    /// Head and shoulders of each of them.
    busts: HashMap<String, Arc<RenderImage>>,
    /// Each sign as it is and mirrored.
    signs: HashMap<(Sign, bool), Picture>,
    /// Sparks by colour.
    stars: HashMap<u32, Picture>,
    notes: HashMap<u32, Picture>,
    hearts: HashMap<u32, Picture>,
    /// Light that runs over the floor from a finished task.
    wave: Option<Picture>,
    /// The light of a camera on a group of people.
    flash: Arc<RenderImage>,
    /// Lights in the floor of the main corridor that furniture does not hide.
    guides: Vec<(f32, f32)>,
    /// Confetti by colour and turn.
    chips: HashMap<(u32, usize), Picture>,
    problems: Vec<String>,
}
fn colored(colors: &[u32], draw: fn(u32) -> Drawn) -> HashMap<u32, Picture> {
    let one = |&c: &u32| Some((c, Picture::drawn(draw(c), 4)?));
    colors.iter().filter_map(one).collect()
}
fn load(assets: &Path, mut guides: Vec<(f32, f32)>) -> anyhow::Result<Loaded> {
    let folder = assets.join("world3d");
    let world = World::load(&folder)?;
    guides.retain(|&(x, z)| !world.hides([x, 0.03, z]));
    let moving = Moving::load(&folder, &world)?;
    let (library, problems) = Library::load(&assets.join("characters3d"))?;
    let modelled: HashSet<String> = library.characters().map(str::to_owned).collect();
    let busts = modelled
        .iter()
        .filter_map(|id| {
            let picture = library
                .pictures(id, "idle", Framing::Bust, BUST, 1, 0.1)
                .pop()?;
            Some((id.clone(), drawn(picture)?))
        })
        .collect();
    let ([x, z], wall) = ROOMS;
    let corners = [[-x, wall, -z], [x, 0., z], [-x, 0., z], [x, 0., -z]].map(|p| world.place(p));
    let (top, bottom) = (corners[0].1, corners[1].1);
    let (left, right) = (corners[2].0, corners[3].0);
    let deck = Picture::load(&folder.join("deck.png"), 3)?;
    let sky = |name: &str| anyhow::Ok(Picture::load(&folder.join(name), 1)?.at(0.));
    let space = [
        sky("space.png")?,
        sky("space-night.png")?,
        sky("space-dusk.png")?,
    ];
    let shades = [sky("shade-night.png")?, sky("shade-dusk.png")?];
    Ok(Loaded {
        deck,
        alarms: alarms(&folder)?,
        space,
        shades,
        size: world.size(),
        middle: ((left + right) / 2., (top + bottom) / 2.),
        rooms: (right - left, bottom - top),
        corner: (world.left, world.top),
        modelled,
        clips: Arc::new(library.clip_names()),
        busts,
        signs: Sign::ALL
            .into_iter()
            .flat_map(|sign| [(sign, false), (sign, true)])
            .filter_map(|key| Some((key, Picture::drawn(key.0.picture(key.1), 4)?)))
            .collect(),
        stars: colored(&dorka_stage3d::SPARKS, dorka_stage3d::star),
        notes: colored(&dorka_stage3d::NOTES, dorka_stage3d::note),
        hearts: colored(&dorka_stage3d::HEARTS, dorka_stage3d::heart),
        guides,
        flash: flash_picture(),
        wave: Picture::drawn(dorka_stage3d::wave(0xfff1d6), 3),
        chips: dorka_stage3d::CONFETTI
            .into_iter()
            .flat_map(|c| (0..CHIP_TURNS).map(move |turn| (c, turn)))
            .filter_map(|(c, turn)| Some(((c, turn), Picture::drawn(chip_picture(c, turn), 4)?)))
            .collect(),
        stage: Arc::new(Mutex::new(Stage::new(world, library.clone()).with(moving))),
        library,
        problems,
    })
}

/// One character image on screen, in metres from the top left of the deck picture.
struct Shown {
    left: f32,
    top: f32,
    width: f32,
    height: f32,
    /// What the stage drew, to recognize it in the next frame.
    pixels: Arc<Vec<u8>>,
    image: Arc<RenderImage>,
}
#[derive(Default)]
pub struct Workroom3d {
    loaded: Option<Loaded>,
    error: Option<String>,
    tiles: Vec<Shown>,
    motes: Vec<Mote>,
    /// How red the lights of a room are because someone in it is stuck, 0 to 1.
    alarms: HashMap<String, f32>,
    /// Seconds of the slow pulse of these lights.
    beat: f32,
    /// Pan and zoom that the view is on its way to, and the time of the last step.
    glide: Option<((f32, f32), f32, Instant)>,
    /// The view stays with the selected worker, at this zoom.
    follow: Option<f32>,
    /// The room that the view was last sent to. Empty for all of them.
    room: Option<String>,
    /// When the view last went on by itself, while it goes from room to room.
    round: Option<Instant>,
    /// Images already replaced. They must be freed from the GPU by the window.
    stale: Vec<Arc<RenderImage>>,
    sprites: HashMap<String, Sprite>,
    /// Character and clip of the moving picture in the character picker, and its frames.
    preview: Option<(String, &'static str, Vec<Arc<RenderImage>>)>,
    preview_start: Option<Instant>,
    /// Those on the welcome screen as they wave and then stand around.
    greeters: Vec<(&'static str, Vec<Arc<RenderImage>>)>,
    greeted: Option<Instant>,
    last: Option<Instant>,
    /// What the present images show, to skip drawing when nothing moves.
    drawn: Option<(Vec<Placement>, Shot)>,
    /// Part of the deck picture in the window, in metres: left, top, right, bottom.
    view: View,
    /// Index into `QUALITY`, and the usual milliseconds per frame at it.
    quality: usize,
    pace: f32,
    /// Seconds to wait before the next try, and when the quality or the pace last forbade one.
    patience: f32,
    slow_at: Option<Instant>,
    /// When the last better picture was tried.
    tried: Option<Instant>,
    /// Device pixels per metre on screen.
    density: f32,
    /// Shift of the camera from the middle of the rooms, in metres.
    pan: (f32, f32),
    drag: Option<Point<Pixels>>,
    bounds: Rc<Cell<Option<Bounds<Pixels>>>>,
    frames: usize,
    workers: usize,
    three_d: usize,
    slowest_ms: f32,
}

/// Where the camera puts the room for one layout of the window.
#[derive(Clone, Copy)]
pub struct Camera {
    pub width: f32,
    pub height: f32,
    /// Window pixels per metre.
    pub scale: f32,
    left: f32,
    top: f32,
    corner: (f32, f32),
}
impl Camera {
    /// Window pixels for a point in the room, in metres.
    pub fn place(&self, x: f32, y: f32, z: f32) -> (f32, f32) {
        let [right, up, _] = dorka_stage3d::project([x, y, z]);
        (
            self.left + (right - self.corner.0) * self.scale,
            self.top + (self.corner.1 - up) * self.scale,
        )
    }
}

/// Where somebody stands who has stepped up to another one, by a share of `near`, and the heading.
/// `palms` are the places of the two hands that meet, to the left and ahead of each.
fn face_to_face(
    (x, z): (f32, f32),
    to: (f32, f32),
    near: f32,
    palms: Option<((f32, f32), (f32, f32))>,
) -> ((f32, f32), f32) {
    let (dx, dz) = (to.0 - x, to.1 - z);
    let (far, towards) = (dx.hypot(dz).max(0.01), dx.atan2(dz));
    let (apart, turn) = match palms {
        // They face opposite ways, each with the other's palm in reach.
        Some((mine, theirs)) => {
            let (left, ahead) = (mine.0 + theirs.0, mine.1 + theirs.1);
            (left.hypot(ahead), -left.atan2(ahead))
        }
        // Half turned to the viewer, so that the face shows.
        None => {
            let side = std::f32::consts::FRAC_PI_4 - towards;
            (
                APART.min(far),
                side.sin().atan2(side.cos()).clamp(-OPEN, OPEN),
            )
        }
    };
    let step = near * (1. - apart / far) / 2.;
    ((x + dx * step, z + dz * step), towards + turn)
}

impl Desktop {
    /// Loads the room in the background, then draws the cast for as long as the app runs.
    pub(super) fn start_workroom3d(&self, cx: &mut Context<Self>) {
        let assets = self.assets.clone();
        let guides = self.navigation.guide_lights();
        cx.spawn(async move |this, cx| {
            let loaded = cx
                .background_executor()
                .spawn(async move { load(&assets, guides) })
                .await;
            let ready = loaded.is_ok();
            let shown = this.update(cx, |this, cx| {
                match loaded {
                    Ok(loaded) => {
                        this.world3d.loaded = Some(loaded);
                        this.world3d.room = Some(String::new());
                    }
                    Err(error) => this.world3d.error = Some(format!("{error:#}")),
                }
                cx.notify();
            });
            if shown.is_err() || !ready {
                return;
            }
            loop {
                let begun = Instant::now();
                let Ok(job) = this.update(cx, |this, cx| this.next_frame(cx)) else {
                    return;
                };
                if let Some((stage, seconds, cast, shot)) = job {
                    let (scene, cast) = cx
                        .background_executor()
                        .spawn(async move {
                            let mut stage = stage.lock().unwrap_or_else(|e| e.into_inner());
                            (stage.scene(seconds, &cast, shot), cast)
                        })
                        .await;
                    let spent = begun.elapsed();
                    let applied = this.update(cx, |this, cx| {
                        this.navigation.actors.iter_mut().for_each(|a| {
                            let tile = scene.tiles.iter().find(|t| t.id == a.id);
                            a.seated = tile.is_some_and(|t| t.seated);
                            let asked = cast.iter().any(|p| p.id == a.id && p.clip == "success");
                            let over = tile.is_none_or(|t| !t.seated && !t.cheering);
                            if a.cheer == Cheer::Now && asked && over {
                                a.cheer = Cheer::Done;
                            }
                        });
                        this.world3d.show(scene, (cast, shot), spent);
                        cx.notify();
                    });
                    if applied.is_err() {
                        return;
                    }
                }
                let Ok(wanted) = this.update(cx, |this, cx| this.next_preview(cx)) else {
                    return;
                };
                if let Some((library, id, clip)) = wanted {
                    let frames = cx
                        .background_executor()
                        .spawn({
                            let id = id.clone();
                            async move {
                                // Whole clips, so that they close without a jump.
                                let long = library.duration(&id, clip).unwrap_or(3.);
                                let long = if library.looped(&id, clip) {
                                    long * (PREVIEW_SECONDS / long).ceil().max(1.)
                                } else {
                                    long + PREVIEW_PAUSE
                                };
                                let count = (long * PREVIEW_RATE).round() as usize;
                                let every = 1. / PREVIEW_RATE;
                                library
                                    .pictures(&id, clip, Framing::Whole, PREVIEW, count, every)
                                    .into_iter()
                                    .filter_map(drawn)
                                    .collect()
                            }
                        })
                        .await;
                    let applied = this.update(cx, |this, cx| {
                        let world = &mut this.world3d;
                        if let Some((_, _, old)) = world.preview.replace((id, clip, frames)) {
                            world.stale.extend(old);
                        }
                        world.preview_start = Some(Instant::now());
                        cx.notify();
                    });
                    if applied.is_err() {
                        return;
                    }
                }
                let Ok(wanted) = this.update(cx, |this, cx| this.next_greeting(cx)) else {
                    return;
                };
                if let Some(library) = wanted {
                    let greet = move |id| {
                        let every = 1. / GREETING_RATE;
                        let frames = library.pictures(
                            id,
                            "greet",
                            Framing::Whole,
                            GREETING,
                            GREETING_FRAMES,
                            every,
                        );
                        (id, frames.into_iter().filter_map(drawn).collect())
                    };
                    let greeters = cx
                        .background_executor()
                        .spawn(async move { welcome::GREETERS.map(greet).into() })
                        .await;
                    let applied = this.update(cx, |this, cx| {
                        this.world3d.greeters = greeters;
                        this.world3d.greeted = Some(Instant::now());
                        cx.notify();
                    });
                    if applied.is_err() {
                        return;
                    }
                }
                let Ok(frame) = cx.update(|cx| {
                    if cx.active_window().is_some() {
                        FRAME
                    } else {
                        BACKGROUND_FRAME
                    }
                }) else {
                    return;
                };
                let pause = frame
                    .saturating_sub(begun.elapsed())
                    .max(Duration::from_millis(4));
                cx.background_executor().timer(pause).await;
            }
        })
        .detach();
    }

    /// The library, if those on the welcome screen are still to be drawn.
    fn next_greeting(&mut self, cx: &mut Context<Self>) -> Option<Library> {
        let world = &mut self.world3d;
        if self.auth["authenticated"] == true {
            let old = std::mem::take(&mut world.greeters);
            world.stale.extend(old.into_iter().flat_map(|g| g.1));
            world.greeted = None;
        } else if self.reduced_motion {
            return None;
        } else if world.greeted.is_none() {
            return Some(world.loaded.as_ref()?.library.clone());
        } else {
            cx.notify();
        }
        None
    }
    /// A character of the welcome screen at this moment. Each waves a little later than the
    /// one before.
    pub(super) fn greeter(&self, place: usize) -> Option<Arc<RenderImage>> {
        let world = &self.world3d;
        let (_, frames) = world.greeters.get(place)?;
        let since = world.greeted?.elapsed().as_secs_f32() - 0.25 * place as f32;
        let at = (since * GREETING_RATE).max(0.) as usize;
        // After the wave they stand around: the last frames forth and back, without a jump.
        let calm = GREETING_FRAMES / 2;
        let at = if at < GREETING_FRAMES {
            at
        } else {
            let back = (at - GREETING_FRAMES) % (2 * calm);
            GREETING_FRAMES - 1 - back.min(2 * calm - 1 - back)
        };
        frames.get(at).cloned()
    }
    /// Whether the 3D model of a character has this clip.
    pub(super) fn can_show(&self, id: &str, clip: &str) -> bool {
        let loaded = self.world3d.loaded.as_ref();
        loaded.is_some_and(|l| l.modelled.contains(id) && l.library.duration(id, clip).is_some())
    }
    /// The moving picture to draw next for the open character picker.
    fn next_preview(&mut self, cx: &mut Context<Self>) -> Option<(Library, String, &'static str)> {
        if self.modal != "appearance" {
            return None;
        }
        let mut poses = workroom::POSES.iter().map(|(clip, _)| *clip);
        let clip = poses.find(|clip| self.preview_clip == *clip);
        let clip = clip.filter(|clip| self.can_show(&self.selected_character, clip));
        let clip = clip.unwrap_or("idle");
        let loaded = self.world3d.loaded.as_ref()?;
        let id = &self.selected_character;
        if !loaded.modelled.contains(id) {
            return None;
        }
        if let Some((shown, playing, _)) = &self.world3d.preview {
            if shown == id && *playing == clip {
                if !self.reduced_motion {
                    cx.notify();
                }
                return None;
            }
        }
        Some((loaded.library.clone(), id.clone(), clip))
    }
    /// Metres on the view from the feet of a worker to the top of its head.
    pub(super) fn figure(&self, actor: &navigation::Actor, character: &str) -> f32 {
        let height = |l: &Loaded| l.library.height(character);
        let height = self.world3d.loaded.as_ref().and_then(height);
        // Heights shrink by the slope of the view; the round head adds a little on top.
        let standing = height.unwrap_or(1.6) * dorka_stage3d::ACTOR_SCALE * 0.816 + 0.3;
        // On a chair they are lower, on the floor even more so.
        match (actor.seated, actor.chair) {
            (true, Some(_)) => standing - 0.3,
            (true, None) => standing - 0.65,
            _ => standing,
        }
    }
    /// Head and shoulders of a character with a 3D model.
    pub(super) fn bust(&self, id: &str) -> Option<Arc<RenderImage>> {
        self.world3d.loaded.as_ref()?.busts.get(id).cloned()
    }
    /// The picker's picture of the selected character at this moment.
    pub(super) fn preview_image(&self) -> Option<Arc<RenderImage>> {
        let world = &self.world3d;
        let id = &self.selected_character;
        match &world.preview {
            Some((shown, _, frames)) if shown == id && !frames.is_empty() => {
                let seconds = world.preview_start?.elapsed().as_secs_f32();
                let at = if self.reduced_motion {
                    0
                } else {
                    (seconds * PREVIEW_RATE) as usize % frames.len()
                };
                Some(frames[at].clone())
            }
            _ => self.bust(id),
        }
    }

    /// Moves the workers along the shared clock. Safe to call at any rate.
    pub(super) fn advance_navigation(&mut self) {
        let elapsed = self.last_navigation.elapsed().as_secs_f32();
        self.last_navigation = Instant::now();
        if self.online && self.auth["authenticated"] == true {
            self.navigation.tick(elapsed);
            self.pastimes.advance(elapsed.min(1.));
            if self.view == "scene" && !self.reduced_motion {
                self.wander();
            }
        }
    }
    /// Now and then somebody without a task finds something else to do.
    fn wander(&mut self) {
        let nav = &self.navigation;
        if nav.actors.iter().any(|a| a.cheer == Cheer::Now) {
            self.pastimes.celebrate();
        }
        let free = |a: &&navigation::Actor| {
            nav.rests(a) && nav.has_stations(&a.id) && !self.pastimes.presents(&a.id)
        };
        let resting = nav.actors.iter().filter(free);
        let resting: Vec<String> = resting.map(|a| a.id.clone()).collect();
        if let Some(id) = self.pastimes.restless(&resting) {
            // Everything is taken, so somebody who has had it for long makes room.
            if !self.navigation.wander(&id) {
                let mut others = self.pastimes.settled(&resting).into_iter();
                if let Some(other) = others.find(|other| self.navigation.trade(&id, other)) {
                    self.pastimes.leaves(&other);
                }
            }
        }
        let nav = &self.navigation;
        let together = |a: &str, b: &str| {
            let first = nav.actors.iter().find(|actor| actor.id == a);
            let other = first.and_then(|actor| nav.opposite(actor));
            other.is_some_and(|actor| actor.id == b)
        };
        for id in self.pastimes.finished(together).into_iter().flatten() {
            self.navigation.part(&id);
        }
        if self.world3d.loaded.is_none() || !self.pastimes.may_play() && !self.pastimes.may_gather()
        {
            return;
        }
        let idlers = self.idlers();
        let library = &self.world3d.loaded.as_ref().unwrap().library;
        let able = |id: &str, clip: &str| {
            let character = idlers.get(id);
            character.is_some_and(|character| library.can_show(character, clip))
        };
        let nav = &self.navigation;
        let there = |id: &str| nav.actors.iter().any(|a| a.id == id && nav.rests(a));
        // In the order of the room, so that chance alone decides.
        let ids = nav.actors.iter().map(|a| &a.id);
        let ready = ids.filter(|id| idlers.contains_key(*id) && there(id));
        let ready: Vec<String> = ready.cloned().collect();
        let mut players = nav.actors.iter().filter(|a| ready.contains(&a.id));
        let player = players.find(|a| nav.purpose(a) == Some("music"));
        let player = player.map(|a| a.id.clone());
        let five = self.world3d.clips()(HIGH_FIVE);
        let over = self
            .pastimes
            .parted(five, |id| idlers.contains_key(id), there);
        let group = self.pastimes.invite(&ready, player.as_deref(), able);
        let games = |id: &&String| GAMES.iter().all(|clip| able(id, clip));
        let gamers: Vec<String> = ready.iter().filter(games).cloned().collect();
        let two = self.pastimes.challenge(&gamers);
        for id in over {
            self.navigation.dismiss(&id);
        }
        if let Some((clip, ids, least)) = group {
            let came = self.navigation.gather(&ids, clip, least);
            self.pastimes.gathered(came);
        }
        if let Some([first, second]) = two {
            self.navigation.pair(&first, &second);
        }
    }
    /// Those without anything to do, with their characters.
    fn idlers(&self) -> HashMap<String, String> {
        let tasks = self.tasks();
        let members = self.room.as_ref().map(|r| array(r, "members"));
        let agents = members.into_iter().flatten();
        let free = |m: Value| {
            let (id, profile) = (text(&m, "participant_id"), &m["profile"]);
            let s = worker_status::status(&tasks, &id, &text(profile, "role"), self.online);
            (s.motion == "idle").then(|| (id, text(profile, "character_id")))
        };
        agents.filter_map(free).collect()
    }
    /// Those who talk at the meeting table.
    pub(super) fn talkers(&self) -> Vec<String> {
        let tasks = self.tasks();
        let members = self.room.as_ref().map(|r| array(r, "members"));
        let agents = members
            .into_iter()
            .flatten()
            .filter(|m| m["kind"] == "agent");
        let talks = |profile: &Value| {
            let (id, role) = (text(profile, "id"), text(profile, "role"));
            let s = worker_status::status(&tasks, &id, &role, self.online);
            (s.motion == "talk" && s.zone == "meeting").then_some(id)
        };
        agents.filter_map(|m| talks(&m["profile"])).collect()
    }

    fn next_frame(&mut self, _: &mut Context<Self>) -> Option<Job> {
        if self.view != "scene" || self.world3d.density <= 0. {
            // Nobody sees them stand up.
            self.navigation.actors.iter_mut().for_each(|a| {
                a.seated = false;
                if a.cheer == Cheer::Now {
                    a.cheer = Cheer::Done;
                }
            });
            self.world3d.last = None;
            return None;
        }
        self.advance_navigation();
        self.raise_alarms();
        let cast = self.placements();
        let world = &mut self.world3d;
        let still = self.reduced_motion || !self.online;
        let (share, rest, coarse) = QUALITY[if still { 0 } else { world.quality }];
        let density = world.density * share;
        let view = world.view;
        if still
            && world.drawn.as_ref().is_some_and(|(old, shot)| {
                *old == cast
                    && shot.still
                    && shot.pixels_per_metre == density
                    && shot.view == Some(view)
            })
        {
            world.last = None;
            return None;
        }
        let seconds = world
            .last
            .map_or(0., |t| t.elapsed().as_secs_f32().min(0.1));
        world.last = Some(Instant::now());
        let stage = world.loaded.as_ref()?.stage.clone();
        let shot = Shot {
            pixels_per_metre: density,
            view: Some(view),
            still,
            rest,
            coarse,
        };
        Some((stage, seconds, cast, shot))
    }

    /// Someone who is stuck turns the lights of the room red until it is solved.
    fn raise_alarms(&mut self) {
        let tasks = self.tasks();
        let members = self.room.as_ref().map(|r| array(r, "members"));
        let stuck: HashSet<&str> = members
            .iter()
            .flatten()
            .filter_map(|member| {
                let id = text(member, "participant_id");
                let role = text(&member["profile"], "role");
                let state = worker_status::status(&tasks, &id, &role, self.online);
                let actor = self.navigation.actors.iter().find(|a| a.id == id)?;
                (state.clip == "blocked").then(|| self.navigation.whereabouts(actor))?
            })
            .collect();
        let world = &mut self.world3d;
        let seconds = world.last.map_or(1., |t| t.elapsed().as_secs_f32());
        let share = if self.reduced_motion {
            1.
        } else {
            1. - (-seconds * 3.).exp()
        };
        world.beat = (world.beat + seconds) % 1000.;
        for alarm in world.loaded.iter().flat_map(|l| &l.alarms) {
            let level = world.alarms.entry(alarm.room.clone()).or_default();
            *level += (f32::from(u8::from(stuck.contains(alarm.room.as_str()))) - *level) * share;
        }
    }

    fn placements(&mut self) -> Vec<Placement> {
        let tasks = self.tasks();
        let members = self
            .room
            .as_ref()
            .map(|r| array(r, "members"))
            .unwrap_or_default();
        let mut cast = vec![];
        let mut partners = vec![];
        for member in &members {
            let profile = &member["profile"];
            let id = text(member, "participant_id");
            let Some(actor) = self.navigation.actors.iter().find(|a| a.id == id) else {
                continue;
            };
            let state = worker_status::status(&tasks, &id, &text(profile, "role"), self.online);
            let ((mut x, mut z), seat) = self.navigation.footing(actor);
            let arrived = actor.cell == actor.goal && !actor.walking();
            let room = actor.zone.clone();
            let chair = actor.chair;
            let character = text(profile, "character_id");
            let purpose = self.navigation.purpose(actor);
            let loaded = self.world3d.loaded.as_ref();
            let can_show = |clip: &str| {
                clip == "play" || loaded.is_some_and(|l| l.library.can_show(&character, clip))
            };
            let suits = |clip: &str, motion: &str| {
                let play = clip == "play" && motion == "wait";
                play || self.pastimes.uses(&id, motion, |_| true).contains(&clip)
            };
            // Two who stand opposite each other play together.
            let opposite = self.navigation.opposite(actor);
            let partner = opposite.map(|a| (a.id.clone(), actor.cell < a.cell));
            let group = self.pastimes.together(&id).filter(|_| arrived);
            let duel = self.pastimes.opponent(&id).filter(|_| group.is_some());
            let duel = duel.and_then(|o| {
                let other = self.navigation.actors.iter().find(|a| a.id == o.id)?;
                let palm = |id: &str| {
                    let member = members.iter().find(|m| text(m, "participant_id") == id)?;
                    let character = text(&member["profile"], "character_id");
                    loaded?.library.palm(&character, HIGH_FIVE)
                };
                let palms = palm(&id).zip(palm(&o.id)).filter(|_| o.five);
                let to = self.navigation.ground(other);
                let place = face_to_face((x, z), to, o.near, palms);
                Some((o, place))
            });
            if let Some((_, (at, _))) = &duel {
                (x, z) = *at;
            }
            let photo = self.pastimes.photo().filter(|p| p.ids.contains(&id));
            if let Some((photo, (mx, mz))) = photo.and_then(|p| Some((p.near, self.middle(p.ids)?)))
            {
                x += (mx - x) * CLOSE * photo;
                z += (mz - z) * CLOSE * photo;
            }
            let mut turned = duel.as_ref().map(|(_, (_, heading))| *heading);
            let mut pace = 0.;
            let circle = self.pastimes.circle().filter(|c| c.ids.contains(&id));
            if let Some((circle, (mx, mz))) = circle.and_then(|c| {
                let centre = self.centre(c.ids)?;
                Some((c, centre))
            }) {
                let (dx, dz) = (mx - x, mz - z);
                let step = circle.near * (1. - RING / dx.hypot(dz).max(0.01)).max(0.);
                (x, z) = (x + dx * step, z + dz * step);
                let out = if circle.way < 0. {
                    std::f32::consts::PI
                } else {
                    0.
                };
                turned = Some(dx.atan2(dz) + out);
                pace = circle.way.abs() * RING_PACE;
            }
            let motion = match state.motion {
                _ if group.is_some() => group.unwrap(),
                _ if partner.is_some() => purpose.unwrap_or("idle"),
                motion if purpose.is_some() => purpose
                    .filter(|p| suits(p, motion) && can_show(p))
                    .unwrap_or(motion),
                motion => chair.map_or(motion, |_| worker_status::seated(motion)),
            };
            let walk = self.navigation.motion(actor).filter(|_| self.online);
            let (heading, speed) = walk.unzip();
            // Furniture would cut the ring of someone on a chair. Their label shows it instead.
            let ring = if chair.is_some() && arrived {
                None
            } else if self.selected_agent == id {
                Some(Ring::Selected)
            } else if state.clip == "blocked" {
                Some(Ring::Alert)
            } else if state.clip == "work" && arrived && chair.is_none() {
                Some(Ring::Work)
            } else {
                None
            };
            let playing = match (motion, actor.cheer) {
                ("success", Cheer::Now) => "success",
                ("success", _) => "idle",
                // Whoever is on the way does not start to work in the corridor.
                _ if !arrived && !(motion == "deliver" && walk.is_some()) => "idle",
                _ => motion,
            };
            let modelled = |l: &Loaded| l.modelled.contains(&character);
            let modelled = self.world3d.loaded.as_ref().is_some_and(modelled);
            let sprite = if modelled {
                None
            } else {
                let clip = if heading.is_some() {
                    "walk"
                } else {
                    state.clip
                };
                self.sprite(&character, clip)
            };
            cast.push(Placement {
                id,
                character,
                clip: playing,
                x,
                z,
                // Workers turn to their desk, or else to the viewer, when they stop.
                heading: heading
                    .or(chair)
                    .or(turned)
                    .unwrap_or(std::f32::consts::FRAC_PI_4),
                speed: speed.map_or(pace, |s| s.max(0.2)),
                ring,
                sprite,
                room,
                look: None,
                seat,
                beat: match &partner {
                    Some((_, lower)) => Some(if *lower { 0. } else { -ANSWER }),
                    // One of two in a duel throws half a loop later, so that each wins once.
                    None => group
                        .filter(|clip| !matches!(*clip, HIGH_FIVE | "idle"))
                        .map(|_| {
                            let second = duel.as_ref().is_some_and(|(o, _)| !o.first);
                            if second { -0.5 } else { 0. }
                        }),
                },
            });
            let other = partner.map(|(other, _)| other).or(duel.map(|(o, _)| o.id));
            partners.extend(other.map(|other| (cast.len() - 1, other)));
        }
        for (i, other) in partners {
            let other = cast.iter().find(|p| p.id == other);
            cast[i].look = other.map(|p| (p.x, p.z));
        }
        // Speakers look at whoever is nearest.
        for i in 0..cast.len() {
            if matches!(cast[i].clip, "talk" | "chat" | "deliver") && cast[i].speed == 0. {
                let (x, z) = (cast[i].x, cast[i].z);
                cast[i].look = cast
                    .iter()
                    .filter(|p| p.id != cast[i].id)
                    .map(|p| (p.x, p.z))
                    .min_by(|a, b| {
                        let far = |p: &(f32, f32)| (p.0 - x).hypot(p.1 - z);
                        far(a).total_cmp(&far(b))
                    })
                    .filter(|p| (p.0 - x).hypot(p.1 - z) < EARSHOT);
            }
        }
        cast
    }

    /// The point of the floor between several people.
    fn middle(&self, ids: &[String]) -> Option<(f32, f32)> {
        let nav = &self.navigation;
        let theirs = nav.actors.iter().filter(|a| ids.contains(&a.id));
        let places: Vec<_> = theirs.map(|a| nav.ground(a)).collect();
        let share = 1. / places.len() as f32;
        let add = |sum: (f32, f32), p: &(f32, f32)| (sum.0 + p.0 * share, sum.1 + p.1 * share);
        (!places.is_empty()).then(|| places.iter().fold((0., 0.), add))
    }

    /// The point between the two of several people who are furthest apart.
    fn centre(&self, ids: &[String]) -> Option<(f32, f32)> {
        let nav = &self.navigation;
        let theirs = nav.actors.iter().filter(|a| ids.contains(&a.id));
        let places: Vec<_> = theirs.map(|a| nav.ground(a)).collect();
        let pairs = places
            .iter()
            .flat_map(|a| places.iter().map(move |b| (a, b)));
        let far = |(a, b): &(&(f32, f32), &(f32, f32))| (a.0 - b.0).hypot(a.1 - b.1);
        let (a, b) = pairs.max_by(|p, q| far(p).total_cmp(&far(q)))?;
        Some(((a.0 + b.0) / 2., (a.1 + b.1) / 2.))
    }

    /// The 2D picture that stands in for a character without a 3D model.
    fn sprite(&mut self, id: &str, clip: &str) -> Option<Sprite> {
        let key = self.character_key(id, clip, self.online);
        if let Some(sprite) = self.world3d.sprites.get(&key) {
            return Some(sprite.clone());
        }
        let image = self.images.get(&key)?;
        let size = image.size(0);
        let sprite = Sprite {
            width: i32::from(size.width) as usize,
            height: i32::from(size.height) as usize,
            pixels: image.as_bytes(0)?.into(),
            // The floor anchor of every frame, see docs/ASSETS.md.
            foot: (48., 104.),
            pixels_per_metre: 34.,
        };
        self.world3d.sprites.insert(key, sprite.clone());
        Some(sprite)
    }

    /// Fits the room to the space it was given in the last layout.
    pub(super) fn camera(&mut self, window: &Window) -> Option<Camera> {
        self.glide();
        let zoom = self.world_zoom;
        let world = &mut self.world3d;
        let loaded = world.loaded.as_ref()?;
        let (width, height) = match world.bounds.get() {
            Some(b) => (f32::from(b.size.width), f32::from(b.size.height)),
            None => {
                let size = window.viewport_size();
                (
                    (f32::from(size.width) - 248.).max(1.),
                    (f32::from(size.height) - 52.).max(1.),
                )
            }
        };
        let scale = (width / loaded.rooms.0).min(height / loaded.rooms.1) * zoom;
        // Keep some of the rooms in view.
        let limit = |pan: f32, rooms: f32, view: f32| {
            let most = ((rooms - view / scale) / 2.).max(0.) + 2.;
            pan.clamp(-most, most)
        };
        world.pan = (
            limit(world.pan.0, loaded.rooms.0, width),
            limit(world.pan.1, loaded.rooms.1, height),
        );
        let device = window.scale_factor();
        world.density = scale * device;
        let middle = (loaded.middle.0 + world.pan.0, loaded.middle.1 + world.pan.1);
        let half = (width / scale / 2., height / scale / 2.);
        world.view = [
            middle.0 - half.0,
            middle.1 - half.1,
            middle.0 + half.0,
            middle.1 + half.1,
        ];
        let snap = |v: f32| (v * device).round() / device;
        Some(Camera {
            width,
            height,
            scale,
            left: snap(width / 2. - middle.0 * scale),
            top: snap(height / 2. - middle.1 * scale),
            corner: loaded.corner,
        })
    }

    /// Moves the view to a point on the floor. `None` shows all rooms.
    pub(super) fn focus_world(&mut self, target: Option<((f32, f32), f32)>) {
        self.world3d.follow = None;
        self.world3d.room = target.is_none().then(String::new);
        self.world3d.round = None;
        let (pan, zoom) = match target {
            None => ((0., 0.), 1.),
            Some((at, zoom)) => match self.world3d.aim(at) {
                Some(pan) => (pan, zoom),
                None => return,
            },
        };
        self.world3d.glide = Some((pan, zoom, Instant::now()));
    }
    /// Keeps the view on the selected worker, until someone drags it away or asks for another
    /// view.
    pub(super) fn follow_worker(&mut self, zoom: Option<f32>) {
        self.world3d.follow = zoom;
        self.world3d.glide = None;
        self.world3d.round = None;
        self.world3d.room = None;
    }
    /// Shows one room, or all of them without an id.
    pub(super) fn look_at_room(&mut self, id: &str) {
        let at = self.navigation.room_centre(id);
        self.focus_world(at.map(|at| (at, world_view::ROOM_ZOOM)));
        self.world3d.room = Some(id.to_owned());
    }
    pub(super) fn goes_round(&self) -> bool {
        self.world3d.round.is_some()
    }
    /// Lets the view go from room to room by itself, or stops it where it is.
    pub(super) fn go_round(&mut self, on: bool) {
        self.world3d.round = None;
        if on {
            self.next_room();
        }
    }
    /// Shows the next room with somebody in it, and all of them after the last one.
    fn next_room(&mut self) {
        let rooms = self.navigation.map["rooms"].as_array().unwrap();
        let rooms: Vec<_> = rooms.iter().map(|r| text(r, "id")).collect();
        let now = self.world3d.room.as_ref();
        let from = rooms
            .iter()
            .position(|r| Some(r) == now)
            .map_or(0, |i| i + 1);
        let busy = |r: &&String| {
            let here = |a: &navigation::Actor| a.zone == **r && !a.walking();
            self.navigation.actors.iter().any(here)
        };
        let next = rooms[from..].iter().find(busy).cloned();
        self.look_at_room(&next.unwrap_or_default());
        self.world3d.round = Some(Instant::now());
    }
    pub(super) fn looks_at(&self, id: &str) -> bool {
        self.world3d.room.as_deref() == Some(id)
    }
    pub(super) fn follows(&self) -> bool {
        self.world3d.follow.is_some()
    }
    /// One step of the way to the place of `focus_world`.
    fn glide(&mut self) {
        if self.world3d.round.is_some_and(|t| t.elapsed() > STAY) {
            self.next_room();
        }
        if let Some(zoom) = self.world3d.follow {
            let actors = &self.navigation.actors;
            let actor = actors.iter().find(|a| a.id == self.selected_agent);
            let at = actor.map(|a| self.navigation.ground(a));
            match at.and_then(|at| self.world3d.aim(at)) {
                Some(pan) => {
                    let last = self.world3d.glide.map_or_else(Instant::now, |g| g.2);
                    self.world3d.glide = Some((pan, zoom, last));
                }
                None => self.world3d.follow = None,
            }
        }
        let Some((pan, zoom, last)) = self.world3d.glide else {
            return;
        };
        let seconds = last.elapsed().as_secs_f32().min(0.1);
        // Slower when nobody asked for this place.
        let pace = if self.goes_round() { 1.8 } else { 6. };
        let ease = 1. - (-pace * seconds).exp();
        let near = (zoom / self.world_zoom).ln().abs() < 0.01
            && (pan.0 - self.world3d.pan.0).hypot(pan.1 - self.world3d.pan.1) < 0.05;
        if near || self.reduced_motion {
            (self.world3d.pan, self.world_zoom, self.world3d.glide) = (pan, zoom, None);
            return;
        }
        self.world3d.pan.0 += (pan.0 - self.world3d.pan.0) * ease;
        self.world3d.pan.1 += (pan.1 - self.world3d.pan.1) * ease;
        self.world_zoom *= (zoom / self.world_zoom).powf(ease);
        self.world3d.glide = Some((pan, zoom, Instant::now()));
    }
    /// Changes the zoom and keeps the point under `at` in place, in window pixels.
    pub(super) fn zoom_world(&mut self, factor: f32, at: Option<Point<Pixels>>) {
        if let Some(zoom) = &mut self.world3d.follow {
            *zoom = (*zoom * factor).clamp(ZOOM.0, ZOOM.1);
            return;
        }
        self.world3d.glide = None;
        self.world3d.room = None;
        self.world3d.round = None;
        let old = self.world_zoom;
        self.world_zoom = (old * factor).clamp(ZOOM.0, ZOOM.1);
        let world = &mut self.world3d;
        if let (Some(at), Some(bounds), Some(loaded)) = (at, world.bounds.get(), &world.loaded) {
            let size = bounds.size;
            let fit = (f32::from(size.width) / loaded.rooms.0)
                .min(f32::from(size.height) / loaded.rooms.1);
            let from = at - bounds.center();
            let shift = 1. / (fit * old) - 1. / (fit * self.world_zoom);
            world.pan.0 += f32::from(from.x) * shift;
            world.pan.1 += f32::from(from.y) * shift;
        }
    }
    pub(super) fn reset_world_camera(&mut self) {
        self.focus_world(None);
    }

    /// Everything drawn in 3D: space, the deck and the workers, with drag and wheel control.
    pub(super) fn world_stage(
        &mut self,
        camera: Option<Camera>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        for old in std::mem::take(&mut self.world3d.stale) {
            let _ = window.drop_image(old);
        }
        let known = self.world3d.bounds.clone();
        let view = cx.entity().downgrade();
        let measure = canvas(
            move |bounds, window, _| {
                if known
                    .replace(Some(bounds))
                    .is_none_or(|old| old.size != bounds.size)
                {
                    window.on_next_frame(move |_, cx| {
                        let _ = view.update(cx, |_, cx| cx.notify());
                    });
                }
            },
            |_, _, _, _| {},
        );
        let stage = div()
            .id("office-world")
            .absolute()
            .top_0()
            .left_0()
            .size_full()
            .overflow_hidden()
            .bg(rgb(0x0a1226))
            .child(measure.absolute().size_full());
        let world = &self.world3d;
        let (Some(loaded), Some(camera)) = (&world.loaded, camera) else {
            let message = match &world.error {
                Some(error) => format!(
                    "3D 작업실 파일을 읽지 못했습니다. 앱 폴더의 assets를 확인하세요. ({error})"
                ),
                None => "작업실을 준비하는 중…".into(),
            };
            return stage.child(
                div()
                    .absolute()
                    .size_full()
                    .flex()
                    .items_center()
                    .justify_center()
                    .text_color(rgb(0xd0e9e2))
                    .child(message),
            );
        };
        let place = |image: Arc<RenderImage>, left: f32, top: f32, width: f32, height: f32| {
            img(ImageSource::from(image))
                .absolute()
                .left(px(left))
                .top(px(top))
                .w(px(width))
                .h(px(height))
        };
        let (deck_w, deck_h) = (loaded.size.0 * camera.scale, loaded.size.1 * camera.scale);
        // Space covers the window; the pictures are 8:5.
        let cover = camera.width.max(camera.height * 1.6);
        let (night, dusk) = daylight(local_hour());
        let mut stage = stage
            .cursor(if world.drag.is_some() {
                CursorStyle::ClosedHand
            } else {
                CursorStyle::OpenHand
            })
            .children({
                let layers = loaded.space.iter().zip([1., night, dusk]);
                layers
                    .filter(|(_, share)| *share > 0.)
                    .map(|(image, share)| {
                        place(image.clone(), 0., 0., cover, cover / 1.6).opacity(share)
                    })
            })
            .child(place(
                loaded.deck.at(deck_w * window.scale_factor()),
                camera.left,
                camera.top,
                deck_w,
                deck_h,
            ))
            .children({
                // The dusk picture is that of a whole evening and takes over from the night.
                let layers = loaded.shades.iter().zip([night * (1. - dusk), dusk]);
                layers
                    .filter(|(_, share)| *share > 0.01)
                    .map(|(image, share)| {
                        let (left, top) = (camera.left, camera.top);
                        place(image.clone(), left, top, deck_w, deck_h).opacity(share)
                    })
            });
        // Slowly pulsing, so that the room is found from the overview.
        let beat = if self.reduced_motion {
            0.8
        } else {
            0.55 + 0.4 * (world.beat * 2.6).sin()
        };
        for alarm in &loaded.alarms {
            let level = world.alarms.get(&alarm.room).copied().unwrap_or_default();
            if level > 0.01 {
                let (width, height) = (alarm.width * camera.scale, alarm.height * camera.scale);
                let image = alarm.picture.at(width * window.scale_factor());
                let left = camera.left + alarm.left * camera.scale;
                let top = camera.top + alarm.top * camera.scale;
                stage = stage.child(place(image, left, top, width, height).opacity(level * beat));
            }
        }
        // Pulses run along the guide lights, one way on each side of the corridor.
        if !self.reduced_motion {
            let time = world.beat * 1.6;
            let mut lights = vec![];
            for &(x, z) in &loaded.guides {
                let way = if z > -0.8 { -1. } else { 1. };
                let run = (0.5 + 0.5 * (x * 0.45 + way * time).cos()).powi(6);
                if run > 0.05 {
                    let [right, up, _] = dorka_stage3d::project([x, 0.03, z]);
                    lights.push(Mote {
                        x: right - loaded.corner.0,
                        y: loaded.corner.1 - up,
                        size: 0.7,
                        color: 0x7ff0ff,
                        alpha: run,
                        shape: Shape::Puff,
                    });
                }
            }
            let glow = canvas(
                |_, _, _| {},
                move |b, _, w, _| paint_puffs(&lights, camera, b.origin, w),
            );
            stage = stage.child(glow.absolute().size_full());
        }
        let waves = world.motes.iter().filter(|m| m.shape == Shape::Wave);
        for (mote, picture) in waves.zip(loaded.wave.iter().cycle()) {
            let width = mote.size * camera.scale;
            let height = width * dorka_stage3d::FLAT;
            let left = camera.left + mote.x * camera.scale - width / 2.;
            let top = camera.top + mote.y * camera.scale - height / 2.;
            let image = picture.at(width * window.scale_factor());
            stage = stage.child(place(image, left, top, width, height).opacity(mote.alpha));
        }
        for tile in &world.tiles {
            stage = stage.child(place(
                tile.image.clone(),
                camera.left + tile.left * camera.scale,
                camera.top + tile.top * camera.scale,
                tile.width * camera.scale,
                tile.height * camera.scale,
            ));
        }
        // Sparks, confetti and signs are pictures, because every change between boxes and paths costs the
        // graphics card a full pass.
        let mut puffs = vec![];
        let mut signs = vec![];
        for mote in &world.motes {
            let picture = match mote.shape {
                Shape::Star => loaded.stars.get(&mote.color),
                Shape::Note => loaded.notes.get(&mote.color),
                Shape::Heart => loaded.hearts.get(&mote.color),
                // Drawn above, under the feet.
                Shape::Wave => None,
                Shape::Sign(sign, mirrored) => loaded.signs.get(&(sign, mirrored)),
                Shape::Chip(angle) => {
                    let turn = angle / std::f32::consts::PI * CHIP_TURNS as f32;
                    let turn = turn as usize % CHIP_TURNS;
                    loaded.chips.get(&(mote.color, turn))
                }
                Shape::Puff => {
                    puffs.push(*mote);
                    None
                }
            };
            let Some(picture) = picture else { continue };
            let size = mote.size * camera.scale;
            let left = camera.left + mote.x * camera.scale - size / 2.;
            let top = camera.top + mote.y * camera.scale - size / 2.;
            let image = picture.at(size * window.scale_factor());
            let image = place(image, left, top, size, size).opacity(mote.alpha);
            if matches!(mote.shape, Shape::Sign(..)) {
                signs.push(image);
            } else {
                stage = stage.child(image);
            }
        }
        if !puffs.is_empty() {
            let dust = canvas(
                |_, _, _| {},
                move |b, _, w, _| paint_puffs(&puffs, camera, b.origin, w),
            );
            stage = stage.child(dust.absolute().size_full());
        }
        stage = stage.children(signs);
        let photo = self.pastimes.photo().filter(|_| !self.reduced_motion);
        if let Some((since, (x, z))) = photo.and_then(|p| Some((p.flash?, self.middle(p.ids)?))) {
            let left = 1. - since / FLASH.0;
            if left > 0. {
                let [right, up, _] = dorka_stage3d::project([x, 1., z]);
                let size = FLASH.1 * camera.scale;
                let at = |edge: f32, v: f32| edge + v * camera.scale - size / 2.;
                let across = at(camera.left, right - loaded.corner.0);
                let down = at(camera.top, loaded.corner.1 - up);
                let light = place(loaded.flash.clone(), across, down, size, size);
                stage = stage.child(light.opacity(FLASH.2 * left * left));
            }
        }
        let scale = camera.scale;
        stage
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|this, event: &MouseDownEvent, _, _| {
                    this.world3d.drag = Some(event.position);
                }),
            )
            .on_mouse_move(cx.listener(move |this, event: &MouseMoveEvent, _, cx| {
                let Some(from) = this.world3d.drag else {
                    return;
                };
                if event.pressed_button != Some(MouseButton::Left) {
                    this.world3d.drag = None;
                    return;
                }
                let moved = event.position - from;
                this.world3d.drag = Some(event.position);
                this.world3d.glide = None;
                this.world3d.follow = None;
                this.world3d.room = None;
                this.world3d.round = None;
                this.world3d.pan.0 -= f32::from(moved.x) / scale;
                this.world3d.pan.1 -= f32::from(moved.y) / scale;
                cx.notify();
            }))
            .on_mouse_up(
                MouseButton::Left,
                cx.listener(|this, _, _, cx| {
                    this.world3d.drag = None;
                    cx.notify();
                }),
            )
            .on_scroll_wheel(cx.listener(|this, event: &ScrollWheelEvent, _, cx| {
                let lines = f32::from(event.delta.pixel_delta(px(40.)).y) / 40.;
                this.zoom_world((lines.clamp(-4., 4.) * 0.06).exp(), Some(event.position));
                cx.notify();
            }))
    }
}

fn tint(color: u32, alpha: f32) -> Rgba {
    rgba(color << 8 | (alpha.clamp(0., 1.) * 255.) as u32)
}
/// Discs inside each other, for a soft edge.
fn paint_puffs(puffs: &[Mote], camera: Camera, origin: Point<Pixels>, window: &mut Window) {
    for puff in puffs {
        let middle = origin
            + point(
                px(camera.left + puff.x * camera.scale),
                px(camera.top + puff.y * camera.scale),
            );
        for (size, share) in [
            (1., 0.12),
            (0.86, 0.14),
            (0.72, 0.16),
            (0.58, 0.18),
            (0.42, 0.2),
        ] {
            let radius = px(size * puff.size * camera.scale / 2.);
            let corner = point(radius, radius);
            let area = Bounds::from_corners(middle - corner, middle + corner);
            let disc = fill(area, tint(puff.color, puff.alpha * share));
            window.paint_quad(disc.corner_radii(radius));
        }
    }
}

impl Workroom3d {
    /// The pan that has a point of the floor in the middle of the view.
    fn aim(&self, (x, z): (f32, f32)) -> Option<(f32, f32)> {
        let loaded = self.loaded.as_ref()?;
        // A little above the floor, where the people are.
        let [right, up, _] = dorka_stage3d::project([x, 1., z]);
        let at = (right - loaded.corner.0, loaded.corner.1 - up);
        Some((at.0 - loaded.middle.0, at.1 - loaded.middle.1))
    }
    /// Middle and size of the signs beside heads, in window pixels.
    pub fn signs(&self, camera: Camera) -> impl Iterator<Item = (f32, f32, f32)> + '_ {
        let signs = |m: &&Mote| matches!(m.shape, Shape::Sign(..));
        self.motes.iter().filter(signs).map(move |m| {
            let at = |edge: f32, v: f32| edge + v * camera.scale;
            (
                at(camera.left, m.x),
                at(camera.top, m.y),
                m.size * camera.scale,
            )
        })
    }
    fn show(&mut self, scene: Scene, drawn: (Vec<Placement>, Shot), spent: Duration) {
        let density = drawn.1.pixels_per_metre;
        let tiles = scene.tiles;
        let workers = || tiles.iter().filter(|t| !t.id.is_empty());
        self.workers = workers().count();
        self.three_d = workers().filter(|t| t.three_d).count();
        self.motes = scene.motes;
        let mut old = std::mem::take(&mut self.tiles);
        for t in tiles {
            // Pictures that did not change are already on the graphics card.
            let known = old.iter().position(|s| Arc::ptr_eq(&s.pixels, &t.pixels));
            let image = match known {
                Some(at) => old.swap_remove(at).image,
                None => {
                    let pixels = t.pixels.to_vec();
                    let (width, height) = (t.width as u32, t.height as u32);
                    let Some(image) = image::RgbaImage::from_raw(width, height, pixels) else {
                        continue;
                    };
                    render_image(image)
                }
            };
            self.tiles.push(Shown {
                left: t.left as f32 / density,
                top: t.top as f32 / density,
                width: t.width as f32 / density,
                height: t.height as f32 / density,
                pixels: t.pixels,
                image,
            });
        }
        self.stale.extend(old.into_iter().map(|t| t.image));
        self.drawn = Some(drawn);
        self.frames += 1;
        let spent = spent.as_secs_f32() * 1000.;
        self.slowest_ms = self.slowest_ms.max(spent);
        // Smooth motion matters more than sharp edges on a slow computer.
        self.pace += (spent - self.pace) * 0.08;
        self.adapt(Instant::now());
    }
    /// Lowers the quality when frames take too long, and tries a better one after a calm while.
    fn adapt(&mut self, now: Instant) {
        let since = |t: Option<Instant>| t.map(|t| (now - t).as_secs_f32());
        let settled = (PACE.0 + PACE.1) / 2.;
        if self.pace > PACE.0 && self.quality + 1 < QUALITY.len() {
            let failed = since(self.tried).is_some_and(|s| s < PATIENCE.0);
            let longer = if failed { self.patience * 2. } else { 0. };
            self.patience = longer.clamp(PATIENCE.0, PATIENCE.1);
            self.quality += 1;
            self.pace = settled;
            self.slow_at = Some(now);
        } else if self.pace > PACE.1 || self.slow_at.is_none() {
            self.slow_at = Some(now);
        } else if self.quality > 0 && since(self.slow_at) > Some(self.patience) {
            self.quality -= 1;
            self.pace = settled;
            self.slow_at = Some(now);
            self.tried = Some(now);
        }
    }
    /// Tells which clips there are.
    pub fn clips(&self) -> impl Fn(&str) -> bool + use<> {
        let names = self.loaded.as_ref().map(|l| l.clips.clone());
        move |clip| names.as_ref().is_some_and(|names| names.contains(clip))
    }
    pub fn ready(&self) -> bool {
        self.loaded.is_some()
    }
    pub fn evidence(&self) -> Value {
        json!({"ready":self.loaded.is_some(),"error":self.error,"frames":self.frames,"workers":self.workers,
            "workers_3d":self.three_d,"slowest_frame_ms":self.slowest_ms,
            "frame_ms":self.pace,"quality":QUALITY[self.quality].0,
            "problems":self.loaded.as_ref().map(|l|l.problems.clone())})
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Runs frames for some seconds that take `cost` milliseconds at each quality.
    fn run(world: &mut Workroom3d, clock: &mut Instant, seconds: f32, cost: [f32; 5]) -> usize {
        let (mut left, mut changes) = (seconds, 0);
        while left > 0. {
            let spent = cost[world.quality];
            let step = spent.max(33.) / 1000.;
            left -= step;
            *clock += Duration::from_secs_f32(step);
            world.pace += (spent - world.pace) * 0.08;
            let before = world.quality;
            world.adapt(*clock);
            changes += (before != world.quality) as usize;
        }
        changes
    }
    #[::core::prelude::v1::test]
    fn hands_meet_in_a_high_five() {
        let (a, b) = ((3., 1.), (4.6, -0.6));
        let (mine, theirs) = ((-0.62, 0.48), (-0.55, 0.42));
        let hand = |((x, z), heading): ((f32, f32), f32), (left, ahead): (f32, f32)| {
            let (sin, cos) = heading.sin_cos();
            (x + cos * left + sin * ahead, z - sin * left + cos * ahead)
        };
        let one = hand(face_to_face(a, b, 1., Some((mine, theirs))), mine);
        let other = hand(face_to_face(b, a, 1., Some((theirs, mine))), theirs);
        assert!(
            (one.0 - other.0).hypot(one.1 - other.1) < 0.01,
            "{one:?} {other:?}"
        );
        let ((x, z), _) = face_to_face(a, b, 1., None);
        let ((to_x, to_z), _) = face_to_face(b, a, 1., None);
        assert!(((x - to_x).hypot(z - to_z) - APART).abs() < 0.01);
        assert_eq!(face_to_face(a, b, 0., None).0, a);
    }
    #[::core::prelude::v1::test]
    fn the_world_below_is_bright_at_noon_and_dark_at_midnight() {
        assert_eq!(daylight(12.), (0., 0.));
        assert_eq!(daylight(0.), (1., 0.));
        let (night, dusk) = daylight(18.2);
        assert!(night > 0.3 && night < 0.7 && dusk == 1.);
    }
    #[::core::prelude::v1::test]
    fn the_picture_gets_sharp_again_after_a_slow_moment() {
        let (mut world, mut clock) = (Workroom3d::default(), Instant::now());
        run(&mut world, &mut clock, 5., [30.; 5]);
        assert_eq!(world.quality, 0);
        run(&mut world, &mut clock, 5., [150.; 5]);
        assert_eq!(world.quality, 4);
        run(&mut world, &mut clock, 30., [30.; 5]);
        assert_eq!(world.quality, 0);
    }
    #[::core::prelude::v1::test]
    fn a_slow_computer_does_not_flicker_between_two_pictures() {
        let (mut world, mut clock) = (Workroom3d::default(), Instant::now());
        let cost = [90., 60., 45., 30., 20.];
        run(&mut world, &mut clock, 120., cost);
        let changes = run(&mut world, &mut clock, 600., cost);
        assert_eq!(world.quality, 3);
        assert!(changes <= 20, "{changes}");
    }
}
