use serde_json::{Value, json};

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
    fn every_character_and_task_state_has_bundled_transparent_frames() {
        let catalog = Characters::load();
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("assets");
        assert_eq!(catalog.entries().len(), 15);
        let mut unique_idle = HashSet::new();
        for character in catalog.entries() {
            let id = character["id"].as_str().unwrap();
            for clip in [
                "idle", "walk", "work", "success", "blocked", "talk", "inspect",
            ] {
                for tick in 0..8 {
                    let path = catalog.frame(id, clip, tick, true);
                    assert!(path.starts_with(&format!("characters/{id}/")));
                    let img = image::open(root.join(&path)).unwrap().to_rgba8();
                    assert_eq!(img.dimensions(), (96, 112));
                    assert!(img.pixels().any(|p| p.0[3] > 0));
                    assert!(img.pixels().any(|p| p.0[3] == 0));
                }
            }
            unique_idle
                .insert(std::fs::read(root.join(catalog.frame(id, "idle", 0, false))).unwrap());
        }
        assert_eq!(unique_idle.len(), 15);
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
