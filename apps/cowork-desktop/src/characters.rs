use serde_json::{Value, json};

/// Row-major portrait slots, independent of the world animation catalog.
pub const PORTRAITS: [(&str, &str); 4] = [
    ("sora", "쿠파gal"),
    ("ari", "굼바gal"),
    ("noah", "샤이gal"),
    ("rin", "ppgal"),
];

pub fn split_portraits(sheet: &image::RgbaImage) -> Vec<(&'static str, image::RgbaImage)> {
    let (w, h) = sheet.dimensions();
    if w != h || w < 2 || w % 2 != 0 {
        return Vec::new();
    }
    let size = w / 2;
    PORTRAITS.iter().enumerate().filter_map(|(index, &(id, _))| {
        let x = index as u32 % 2 * size;
        let y = index as u32 / 2 * size;
        let tile = image::imageops::crop_imm(sheet, x, y, size, size).to_image();
        tile.pixels().any(|p| p[3] != 0).then_some((id, tile))
    }).collect()
}

/// Register the four authored poses per character against the existing floor anchor.
pub fn world_tiles(sheet: &image::RgbaImage) -> Vec<(String, image::RgbaImage)> {
    let (w, h) = sheet.dimensions();
    if w < 64 || w != h { return Vec::new(); }
    let mut tiles = Vec::new();
    let lines = [0, 318, 630, 941, 1254];
    for (column, &(id, _)) in PORTRAITS.iter().enumerate() {
        let x = column as u32 * w / 4;
        for pose in 0..4 {
            let y = lines[pose] * h / 1254;
            let bottom = lines[pose + 1] * h / 1254;
            let tile = image::imageops::crop_imm(sheet, x, y, w / 4, bottom-y).to_image();
            let mut canvas = image::RgbaImage::new(96,112);
            let body = image::imageops::resize(&tile,96,96,image::imageops::FilterType::Lanczos3);
            image::imageops::replace(&mut canvas,&body,0,8);
            tiles.push((format!("gal/{id}/{pose}"),canvas));
        }
    }
    tiles
}

/// Immutable local catalog. Never interpret a profile value as a filesystem path.
pub struct Characters {
    pub data: Value,
}

impl Characters {
    pub fn load() -> Self {
        Self {
            data: serde_json::from_str(include_str!("../assets/characters.json"))
                .expect("bundled character catalog"),
        }
    }

    pub fn entries(&self) -> &[Value] {
        self.data["characters"].as_array().unwrap()
    }

    pub fn get(&self, id: &str) -> &Value {
        self.entries()
            .iter()
            .find(|c| c["id"] == id)
            .unwrap_or(&self.entries()[0])
    }

    pub fn frame(&self, id: &str, clip: &str, tick: usize, animate: bool) -> String {
        let character = self.get(id);
        let frames = character["clips"][clip]
            .as_array()
            .unwrap_or_else(|| character["clips"]["idle"].as_array().unwrap());
        frames[if animate { tick % frames.len() } else { 0 }]
            .as_str()
            .unwrap()
            .to_owned()
    }

    pub fn evidence(&self) -> Value {
        json!({"count": self.entries().len()})
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{collections::HashSet, path::Path};

    #[test]
    fn portrait_slots_are_row_major_and_ignore_empty_or_invalid_tiles() {
        let mut atlas = image::RgbaImage::from_fn(4, 4, |x, y| {
            image::Rgba([(x / 2 + y / 2 * 2) as u8, 0, 0, 255])
        });
        let tiles = split_portraits(&atlas);
        assert_eq!(tiles.len(), 4);
        for (index, (id, tile)) in tiles.iter().enumerate() {
            assert_eq!(*id, ["sora", "ari", "noah", "rin"][index]);
            assert_eq!(tile.dimensions(), (2, 2));
            assert!(tile.pixels().all(|p| p[0] == index as u8 && p[3] == 255));
        }
        for p in atlas.pixels_mut().filter(|p| p[0] == 2) {
            p[3] = 0;
        }
        assert_eq!(split_portraits(&atlas).len(), 3);
        assert!(split_portraits(&image::RgbaImage::new(4, 6)).is_empty());
    }

    #[test]
    fn portrait_and_world_tiles_have_all_four_slots() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("assets");
        let sprites = world_tiles(&image::open(root.join("gal-world.png")).unwrap().to_rgba8());
        let faces = split_portraits(&image::open(root.join("gal-portraits.png")).unwrap().to_rgba8());
        assert_eq!((sprites.len(),faces.len()),(16,4));
        for (_,sprite) in sprites {
            assert_eq!(sprite.dimensions(),(96,112));
            assert!(sprite.pixels().filter(|p|p[3]>128).count()>1000);
            assert!(sprite.rows().skip(104).flatten().all(|p|p[3]==0));
        }
    }

    #[test]
    fn every_character_and_task_state_has_bundled_transparent_frames() {
        let catalog = Characters::load();
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("assets");
        assert!(catalog.entries().len() >= 19);
        let mut unique_idle = HashSet::new();
        for character in catalog.entries() {
            let id = character["id"].as_str().unwrap();
            for clip in [
                "idle", "walk", "work", "success", "blocked", "talk", "inspect",
            ] {
                for tick in 0..8 {
                    let path = catalog.frame(id, clip, tick, true);
                    let folder = id.trim_end_matches("-px");
                    assert!(path.starts_with(&format!("characters/{folder}/")));
                    let img = image::open(root.join(&path)).unwrap().to_rgba8();
                    assert_eq!(img.dimensions(), (96, 112));
                    assert!(img.pixels().any(|p| p.0[3] > 0));
                    assert!(img.pixels().any(|p| p.0[3] == 0));
                }
            }
            unique_idle
                .insert(std::fs::read(root.join(catalog.frame(id, "idle", 0, false))).unwrap());
        }
        // The gals share the painted frames of the four characters they replaced.
        assert_eq!(unique_idle.len(), catalog.entries().len() - 4);
        assert_eq!(
            catalog.frame("../../outside", "missing", 400, true),
            catalog.frame("sora", "idle", 400, true)
        );
        assert_eq!(
            catalog.frame("patch", "walk", 50, false),
            catalog.frame("patch", "walk", 0, false)
        );
        assert_eq!(image::open(root.join("room.png")).unwrap().width(), 1152);
    }
}
