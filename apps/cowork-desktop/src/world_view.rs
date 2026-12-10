use super::*;
use worker_status::{chip, status};

impl Desktop {
    pub(super) fn agent_cards(&self, cx: &mut Context<Self>) -> AnyElement {
        let tasks = self.tasks();
        let mut cards = div().flex().flex_wrap().gap_3();
        let mut members = self
            .room
            .as_ref()
            .map(|r| array(r, "members"))
            .unwrap_or_default();
        members.sort_by_key(|m| text(&m["profile"], "name"));
        for member in members.iter().filter(|m| m["kind"] == "agent") {
            let a = &member["profile"];
            let id = text(a, "id");
            let s = status(&tasks, &id, &text(a, "role"), self.online);
            let actor = self.navigation.actors.iter().find(|p| p.id == id);
            let moving = self.online && actor.is_some_and(|p| p.cell != p.next);
            let mut badges = div()
                .flex()
                .flex_wrap()
                .gap_1()
                .child(chip(s.label, s.color));
            if moving {
                badges = badges.child(chip("이동 중", 0x8ccee8));
            } else if actor.is_some_and(|p| p.waiting) {
                badges = badges.child(chip("길 양보 중", 0xd7b77a));
            }
            let mut card = div()
                .w(px(170.))
                .p_3()
                .rounded_lg()
                .bg(rgb(0xf3f7f5))
                .flex()
                .flex_col()
                .gap_2()
                .child(
                    img(self.character_image(
                        &text(a, "character_id"),
                        if moving { "walk" } else { s.clip },
                        self.online,
                    ))
                    .w(px(72.))
                    .h(px(84.)),
                )
                .child(
                    button(
                        SharedString::from(format!("select-card-{id}")),
                        text(a, "name"),
                    )
                    .on_click(cx.listener({
                        let id = id.clone();
                        move |this, _, _, cx| {
                            this.selected_agent = id.clone();
                            this.modal.clear();
                            cx.notify();
                        }
                    })),
                )
                .child(caption(text(a, "role")))
                .child(badges);
            if a["owner_id"] == self.auth["me"]["id"] {
                card = card.child(
                    button(
                        SharedString::from(format!("appearance-{id}")),
                        "캐릭터 변경",
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.selected_agent = id.clone();
                        this.open("appearance", cx);
                    })),
                )
            }
            cards = cards.child(card);
        }
        cards.into_any_element()
    }

    pub(super) fn scene(&self, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        let w = (f32::from(window.viewport_size().width) - 225.).max(1.);
        let h = (f32::from(window.viewport_size().height) - 64.).max(1.);
        let scale = (w / 1920.).min(h / 1120.) * self.world_zoom;
        let left = (w - 1920. * scale) / 2.;
        let top = 0.;
        let room = self
            .images
            .get("office-world.png")
            .cloned()
            .map(ImageSource::from)
            .unwrap_or_else(|| self.assets.join("office-world.png").into());
        let mut stage = div()
            .id("office-world")
            .relative()
            .w(px(w))
            .h(px(h))
            .overflow_hidden()
            .bg(rgb(0x333d48))
            .child(
                img(room)
                    .absolute()
                    .left(px(left))
                    .top(px(top))
                    .w(px(1920. * scale))
                    .h(px(1280. * scale)),
            );
        for zone in self.navigation.map["rooms"].as_array().unwrap() {
            let id = text(zone, "id");
            let label = text(zone, "name");
            let x = zone["label_px"][0].as_f64().unwrap() as f32 * scale + left;
            let y = zone["label_px"][1].as_f64().unwrap() as f32 * scale + top;
            let marker = div().absolute().left(px(x - 30.)).top(px(y - 34.));
            stage = stage.child(if self.disclosure == Disclosure::World {
                marker.child(
                    button(SharedString::from(format!("zone-{id}")), label)
                        .px_2()
                        .py_1()
                        .text_size(px(11.))
                        .on_click(cx.listener(move |this, _, _, cx| {
                            if !this.selected_agent.is_empty() {
                                this.navigation.move_to(&this.selected_agent.clone(), &id);
                                this.notice = "선택한 작업자가 구역으로 이동합니다.".into();
                            } else {
                                this.notice = "먼저 이동할 작업자를 선택하세요.".into();
                            }
                            cx.notify();
                        })),
                )
            } else {
                marker.child(
                    div()
                        .px_2()
                        .py_1()
                        .rounded_md()
                        .bg(rgba(0x20323cbb))
                        .text_color(rgb(0xd0e9e2))
                        .text_size(px(11.))
                        .child(label),
                )
            });
        }
        let tasks = self.tasks();
        let members = self
            .room
            .as_ref()
            .map(|r| array(r, "members"))
            .unwrap_or_default();
        let mut actors: Vec<_> = self.navigation.actors.iter().collect();
        actors.sort_by(|a, b| {
            self.navigation
                .point(a)
                .1
                .total_cmp(&self.navigation.point(b).1)
        });
        let mut label_boxes: Vec<(f32, f32, f32)> = Vec::new();
        for actor in actors {
            let Some(member) = members.iter().find(|m| m["participant_id"] == actor.id) else {
                continue;
            };
            let a = &member["profile"];
            let id = actor.id.clone();
            let s = status(&tasks, &id, &text(a, "role"), self.online);
            let moving = self.online && actor.cell != actor.next;
            let (x, y) = self.navigation.point(actor);
            let sprite_scale = scale * 1.05;
            let sprite = self.character_image(
                &text(a, "character_id"),
                if moving { "walk" } else { s.clip },
                self.online,
            );
            stage = stage.child(
                div()
                    .id(SharedString::from(format!("walker-{id}")))
                    .absolute()
                    .left(px(left + x * scale - 48. * sprite_scale))
                    .top(px(top + y * scale - 104. * sprite_scale))
                    .w(px(96. * sprite_scale))
                    .h(px(112. * sprite_scale))
                    .cursor_pointer()
                    .when(self.selected_agent == id, |s| {
                        s.rounded_lg().bg(hsla(0.43, 0.5, 0.7, 0.18))
                    })
                    .child(img(sprite).size_full())
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.selected_agent = id.clone();
                        cx.notify();
                    })),
            );
            let title: String = if actor.waiting && self.online {
                "길 양보 중".into()
            } else {
                s.label.into()
            };
            let name: String = text(a, "name").chars().take(5).collect();
            let badge = if moving {
                format!("{name} · 이동 중 · {}", s.label)
            } else {
                format!("{name} · {title}")
            };
            let width = (badge.chars().count() as f32 * 10.5 + 16.).min(240.);
            let base_x = left + x * scale - width / 2.;
            let base_y = top + y * scale - 108. * sprite_scale - 22.;
            let mut pos = (base_x.clamp(6., (w - width - 6.).max(6.)), base_y.max(58.));
            'position: for dy in [0., -26., -52., -78., -104., 26., 52.] {
                for dx in [0., -width / 2., width / 2.] {
                    let px = (base_x + dx).clamp(6., (w - width - 6.).max(6.));
                    let py = (base_y + dy).max(58.);
                    if !label_boxes.iter().any(|(bx, by, bw)| {
                        px < bx + bw + 3.
                            && px + width + 3. > *bx
                            && py < by + 25.
                            && py + 25. > *by
                    }) {
                        pos = (px, py);
                        break 'position;
                    }
                }
            }
            label_boxes.push((pos.0, pos.1, width));
            let badge_id = actor.id.clone();
            stage = stage.child(
                div()
                    .id(SharedString::from(format!("status-{badge_id}")))
                    .absolute()
                    .left(px(pos.0))
                    .top(px(pos.1))
                    .w(px(width))
                    .cursor_pointer()
                    .child(chip(badge, if moving { 0x8ccee8 } else { s.color }))
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.selected_agent = badge_id.clone();
                        cx.notify();
                    })),
            );
        }
        let mut tools = div()
            .absolute()
            .top(px(16.))
            .right(px(18.))
            .flex()
            .flex_col()
            .items_end()
            .gap_2()
            .child(self.disclosure("world-tools", "작업실 도구", Disclosure::World, cx));
        if self.disclosure == Disclosure::World {
            tools = tools.child(
                div()
                    .w(px(260.))
                    .p_3()
                    .rounded_lg()
                    .bg(rgb(0xf5f8f6))
                    .occlude()
                    .flex()
                    .flex_col()
                    .gap_2()
                    .child(caption("보기 · 이동"))
                    .child(
                        div()
                            .flex()
                            .gap_2()
                            .child(button("world-zoom-out", "−").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.world_zoom = (this.world_zoom - 0.1).max(0.8);
                                    cx.notify();
                                },
                            )))
                            .child(
                                button(
                                    "world-zoom-reset",
                                    format!("{}%", (self.world_zoom * 100.).round() as u32),
                                )
                                .on_click(cx.listener(
                                    |this, _, _, cx| {
                                        this.world_zoom = 1.;
                                        cx.notify();
                                    },
                                )),
                            )
                            .child(button("world-zoom-in", "+").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.world_zoom = (this.world_zoom + 0.1).min(1.3);
                                    cx.notify();
                                },
                            ))),
                    )
                    .child(caption("작업자를 선택한 뒤 구역 이름을 눌러 이동"))
                    .child(
                        button(
                            "crew-overview",
                            format!("작업자 {}명 보기", self.navigation.actors.len()),
                        )
                        .on_click(cx.listener(|this, _, _, cx| this.open("crew", cx))),
                    )
                    .child(
                        button("world-add", "+ 팀원 추가")
                            .on_click(cx.listener(|this, _, _, cx| this.open("members", cx))),
                    )
                    .child(
                        button(
                            "motion",
                            if self.reduced_motion {
                                "동작 켜기"
                            } else {
                                "동작 줄이기"
                            },
                        )
                        .on_click(cx.listener(|this, _, _, cx| {
                            this.reduced_motion = !this.reduced_motion;
                            cx.notify();
                        })),
                    ),
            );
        }
        stage = stage.child(self.mission_hud(cx)).child(tools);
        if !members.iter().any(|m| m["kind"] == "agent")
            && (self.room.is_some() || array(&self.catalog, "rooms").is_empty())
        {
            let empty = array(&self.catalog, "rooms").is_empty();
            stage = stage.child(
                div()
                    .absolute()
                    .left(px(20.))
                    .top(px(80.))
                    .w(px(280.))
                    .p_4()
                    .rounded_lg()
                    .bg(rgb(0xf5f8f6))
                    .flex()
                    .flex_col()
                    .gap_3()
                    .child(div().text_lg().child(if empty {
                        "첫 작업실을 만들어 보세요"
                    } else {
                        "함께할 작업자를 배치하세요"
                    }))
                    .child(caption(
                        "작업자를 연결한 뒤 대화에서 일을 요청하고 결과를 확인할 수 있습니다.",
                    ))
                    .child(
                        primary_button(
                            "empty-workroom-start",
                            if empty {
                                "작업실 만들기"
                            } else {
                                "첫 작업자 추가"
                            },
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.open(if empty { "room" } else { "members" }, cx)
                        })),
                    ),
            );
        }
        let a = self.agent();
        if !a.is_null() {
            let s = status(&tasks, &text(&a, "id"), &text(&a, "role"), self.online);
            let actor = self
                .navigation
                .actors
                .iter()
                .find(|p| p.id == text(&a, "id"));
            let mut badges = div().flex().gap_1().child(chip(s.label, s.color));
            if self.online && actor.is_some_and(|p| p.cell != p.next) {
                badges = badges.child(chip("이동 중", 0x8ccee8));
            }
            let info = div()
                .absolute()
                .left(px(20.))
                .bottom(px(50.))
                .w(px(260.))
                .p_3()
                .rounded_lg()
                .bg(rgb(0x182932))
                .text_color(rgb(0xe8f2ef))
                .flex()
                .flex_col()
                .gap_2()
                .child(text(&a, "name"))
                .child(badges)
                .child(self.worker_actions(cx));
            stage = stage.child(info);
        }
        stage
            .child(
                div()
                    .absolute()
                    .bottom(px(12.))
                    .left(px(20.))
                    .right(px(20.))
                    .child(chip(self.notice.clone(), 0xc2d0d5)),
            )
            .into_any_element()
    }
}
