use super::*;

/// What a character can show in the picker. The first five have painted frames as well.
pub(super) const POSES: [(&str, &str); 34] = [
    ("idle", "대기"),
    ("walk", "걷기"),
    ("work", "작업"),
    ("success", "완료"),
    ("blocked", "확인 필요"),
    ("greet", "인사"),
    ("talk", "말하기"),
    ("inspect", "살펴보기"),
    ("carry", "나르기"),
    ("deliver", "전달"),
    ("wait", "기다리기"),
    ("clap", "박수"),
    ("drink", "커피"),
    ("play", "게임"),
    ("pingpong", "탁구"),
    ("exercise", "체조"),
    ("rps", "가위바위보"),
    ("high_five", "하이파이브"),
    ("photo", "단체 사진"),
    ("huddle", "화이팅"),
    ("music", "음악"),
    ("dance", "춤"),
    ("workout", "운동"),
    ("stretch", "기지개"),
    ("yawn", "하품"),
    ("snack", "간식"),
    ("water", "물 주기"),
    ("pet", "고양이 쓰다듬기"),
    ("phone", "통화"),
    ("read", "읽기"),
    ("present", "발표"),
    ("observe", "관찰"),
    ("repair", "수리"),
    ("offline", "자리 비움"),
];

impl Desktop {
    /// Opt-in UI exercise; authentication and all writes still go through the host.
    pub(super) fn workroom_smoke_step(&mut self, cx: &mut Context<Self>) {
        if !self.online || self.pending || self.auth["authenticated"] != true {
            return;
        }
        match self.smoke_stage {
            0 if self.room.is_some() && array(&self.catalog, "agents").len() >= 15 => {
                self.view = "scene".into();
                self.smoke_stage = 20;
                cx.notify();
            }
            20 if self.captured.contains(&20) => {
                self.selected_agent = text(&array(&self.catalog, "agents")[0], "id");
                self.open("appearance", cx);
                self.smoke_stage = 21;
            }
            21 if self.captured.contains(&21) => {
                self.selected_character = "orbit".into();
                self.preview_clip = "work".into();
                self.smoke_stage = 22;
                cx.notify();
            }
            22 if self.captured.contains(&22) => {
                self.save_modal(cx);
                self.smoke_stage = 23;
            }
            23 if self.agent()["character_id"] == "orbit" => {
                self.trace.push(json!({"event":"character_saved","agent":self.selected_agent,"character":"orbit"}));
                self.open("appearance", cx);
                self.smoke_stage = 24;
            }
            24 if self.captured.contains(&24) => {
                // A closed draft must not replace the saved appearance.
                self.selected_character = "pip".into();
                self.modal.clear();
                self.open("appearance", cx);
                self.trace.push(json!({"event":"character_cancel_preserved","character":self.selected_character}));
                self.modal.clear();
                self.selected_agent = text(&array(&self.catalog, "agents")[1], "id");
                self.open("appearance", cx);
                self.selected_character = "pip".into();
                self.save_modal(cx);
                self.smoke_stage = 26;
            }
            26 if self.agent()["character_id"] == "pip" => {
                self.trace.push(json!({"event":"second_character_saved","agent":self.selected_agent,"character":"pip"}));
                self.view = "scene".into();
                self.smoke_stage = 27;
                cx.notify();
            }
            27 if self.captured.contains(&27) && self.started.elapsed().as_secs() > 22 => {
                self.smoke_stage = 28;
                cx.notify();
            }
            28 if self.captured.contains(&28) => {
                self.open("crew", cx);
                self.smoke_stage = 29;
            }
            29 if self.captured.contains(&29) => {
                self.modal.clear();
                let id = self.selected_agent.clone();
                self.navigation.move_to(&id, "development");
                self.smoke_stage = 30;
                cx.notify();
            }
            _ => {}
        }
    }

    /// Name of the 2D picture for this moment in `self.images`, or a path below `self.assets`.
    pub(super) fn character_key(&self, id: &str, clip: &str, animate: bool) -> String {
        if self.portraits.contains_key(id) {
            let pose = match clip {
                "walk" if animate && !self.reduced_motion => 1 + self.frame % 2,
                "work" | "inspect" => 3,
                _ => 0,
            };
            let key = format!("gal/{id}/{pose}");
            if self.images.contains_key(&key) {
                return key;
            }
        }
        self.characters
            .frame(id, clip, self.frame, animate && !self.reduced_motion)
    }

    pub(super) fn character_image(&self, id: &str, clip: &str, animate: bool) -> ImageSource {
        let path = self.character_key(id, clip, animate);
        self.images
            .get(&path)
            .cloned()
            .map(ImageSource::from)
            .unwrap_or_else(|| self.assets.join(path).into())
    }

    pub(super) fn portrait_image(&self, id: &str, clip: &str, animate: bool) -> ImageSource {
        self.bust(id)
            .or_else(|| self.portraits.get(id).cloned())
            .map(ImageSource::from)
            .unwrap_or_else(|| self.character_image(id, clip, animate))
    }

    fn portrait_label(&self, id: &str) -> String {
        if self.portraits.contains_key(id) {
            if let Some((_, label)) = characters::PORTRAITS.iter().find(|(slot, _)| *slot == id) {
                return (*label).into();
            }
        }
        text(self.characters.get(id), "name")
    }

    pub(super) fn character_picker(&self, cx: &mut Context<Self>) -> AnyElement {
        let mut grid = div().flex().flex_wrap().gap_2();
        let mut entries: Vec<_> = self.characters.entries().iter().collect();
        entries.sort_by_key(|entry| {
            characters::PORTRAITS
                .iter()
                .position(|(slot, _)| entry["id"] == *slot)
                .unwrap_or(usize::MAX)
        });
        for character in entries {
            let id = text(character, "id");
            let selected = self.selected_character == id;
            let sprite = self.portrait_image(&id, "idle", false);
            grid = grid.child(
                div()
                    .id(SharedString::from(format!("character-{id}")))
                    .w(px(92.))
                    .h(px(108.))
                    .flex()
                    .flex_col()
                    .items_center()
                    .justify_center()
                    .rounded_md()
                    .border_2()
                    .border_color(rgb(if selected { 0x16846a } else { 0xe2e8e6 }))
                    .bg(rgb(if selected { 0xe6f5ed } else { 0xf7f9f8 }))
                    .cursor_pointer()
                    .hover(|s| s.bg(rgb(0xdceee6)))
                    .child(img(sprite).w(px(64.)).h(px(75.)))
                    .child(div().text_size(px(12.)).child(format!(
                        "{}{}",
                        if selected { "● " } else { "" },
                        self.portrait_label(&id)
                    )))
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.selected_character = id.clone();
                        cx.notify();
                    })),
            );
        }
        let mut actions = div().flex().flex_wrap().gap_2();
        let poses = POSES.iter().enumerate();
        for (_, &(clip, title)) in
            poses.filter(|(i, (clip, _))| *i < 5 || self.can_show(&self.selected_character, clip))
        {
            actions = actions.child(
                button(SharedString::from(format!("preview-{clip}")), title)
                    .bg(rgb(if self.preview_clip == clip {
                        0xbde4d3
                    } else {
                        0xe6f2ee
                    }))
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.preview_clip = clip.into();
                        cx.notify();
                    })),
            );
        }
        let preview = if let Some(moving) = self.preview_image() {
            ImageSource::from(moving)
        } else if self.preview_clip == "idle" {
            self.portrait_image(&self.selected_character, "idle", true)
        } else {
            self.character_image(&self.selected_character, &self.preview_clip, true)
        };
        let kind = if self.bust(&self.selected_character).is_some() {
            "3D 캐릭터".to_owned()
        } else if self
            .portraits
            .contains_key(self.selected_character.as_str())
        {
            "프로필 · 동작은 작업실 모습".to_owned()
        } else {
            text(self.characters.get(&self.selected_character), "kind")
        };
        div().flex().flex_col().gap_2()
            .child(caption("작업실 캐릭터 · 외형을 바꿔도 계정 연결과 역할은 유지됩니다."))
            .child(div().id("character-grid").max_h(px(354.)).overflow_y_scroll().child(grid))
            .child(div().flex().items_center().gap_3()
                .child(img(preview).w(px(132.)).h(px(154.)))
                .child(div().flex_1().flex().flex_col().gap_2()
                    .child(format!("{} · {}", self.portrait_label(&self.selected_character), kind))
                    .child(actions).child(caption("저장을 눌러 적용합니다. 같은 캐릭터를 여러 작업자에게 지정할 수도 있습니다."))))
            .into_any_element()
    }
}
