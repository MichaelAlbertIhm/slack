use super::*;
use worker_status::{chip, status};

/// Zoom that fills the window with one room, and with one worker.
pub(super) const ROOM_ZOOM: f32 = 2.1;
pub(super) const WORKER_ZOOM: f32 = 3.2;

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
            let moving = self.online && actor.is_some_and(|p| p.walking());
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
                    img(self.portrait_image(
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

    /// Picture, name and state of the selected worker, and the way to stay with them.
    fn worker_card(&self, a: &Value, badges: Div, cx: &mut Context<Self>) -> Div {
        let follows = self.follows();
        div()
            .flex()
            .gap_3()
            .child(
                div()
                    .flex_shrink_0()
                    .rounded_md()
                    .bg(rgb(0x2b444c))
                    .child(self.face(a, 64.)),
            )
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .flex()
                    .flex_col()
                    .gap_1()
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .justify_between()
                            .child(div().min_w_0().truncate().child(text(a, "name")))
                            .child(
                                div()
                                    .id("worker-follow")
                                    .flex_shrink_0()
                                    .px_2()
                                    .rounded_md()
                                    .cursor_pointer()
                                    .text_size(px(11.))
                                    .bg(rgb(if follows { 0x7cf0d0 } else { 0x2b444c }))
                                    .text_color(rgb(if follows { 0x10302a } else { 0xd0e9e2 }))
                                    .child(if follows {
                                        "따라가는 중"
                                    } else {
                                        "따라가기"
                                    })
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        let on = !this.follows();
                                        let zoom = this.world_zoom.max(ROOM_ZOOM);
                                        this.follow_worker(on.then_some(zoom));
                                        cx.notify();
                                    })),
                            ),
                    )
                    .child(
                        div()
                            .truncate()
                            .text_size(px(11.))
                            .text_color(rgb(0xa9c0c4))
                            .child(text(a, "role")),
                    )
                    .child(badges),
            )
    }
    /// Head and shoulders of a worker, this wide.
    pub(super) fn face(&self, a: &Value, width: f32) -> Img {
        img(self.portrait_image(&text(a, "character_id"), "idle", false))
            .w(px(width))
            .h(px(width * 7. / 6.))
    }
    /// Everyone in the room, with what they do. A click goes to them.
    pub(super) fn crew_list(&self, cx: &mut Context<Self>) -> Stateful<Div> {
        let tasks = self.tasks();
        let room = self.room.as_ref();
        let mut members = room.map(|r| array(r, "members")).unwrap_or_default();
        members.retain(|m| m["kind"] == "agent");
        members.sort_by_key(|m| text(&m["profile"], "name"));
        let rows = members.iter().map(|member| {
            let a = &member["profile"];
            let id = text(a, "id");
            let s = status(&tasks, &id, &text(a, "role"), self.online);
            let dot = div().size(px(7.)).rounded_full().bg(rgb(s.color));
            div()
                .id(SharedString::from(format!("crew-{id}")))
                .flex()
                .flex_shrink_0()
                .items_center()
                .gap_2()
                .px_2()
                .py(px(2.))
                .rounded_md()
                .cursor_pointer()
                .hover(|d| d.bg(rgb(theme::current().selected)))
                .when(self.selected_agent == id, |d| {
                    d.bg(rgb(theme::current().selected))
                })
                .child(self.face(a, 30.))
                .child(div().flex_1().min_w_0().truncate().child(text(a, "name")))
                .child(caption(s.label))
                .child(dot)
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.selected_agent = id.clone();
                    this.view = "scene".into();
                    this.follow_worker(Some(ROOM_ZOOM));
                    cx.notify();
                }))
        });
        let list = div().id("crew-list").flex().flex_col().children(rows);
        list.flex_1().min_h_0().overflow_y_scroll()
    }

    /// The way to each room, with how many are busy there and who waits for the person.
    fn room_bar(&self, cx: &mut Context<Self>) -> Div {
        let tasks = self.tasks();
        let room = self.room.as_ref();
        let members = room.map(|r| array(r, "members")).unwrap_or_default();
        let agents = members.iter().filter(|m| m["kind"] == "agent");
        let states: Vec<_> = agents
            .map(|m| {
                let a = &m["profile"];
                status(&tasks, &text(a, "id"), &text(a, "role"), self.online)
            })
            .collect();
        let rooms = self.navigation.map["rooms"].as_array().unwrap();
        let mut views = vec![(String::new(), "전체".to_owned())];
        views.extend(rooms.iter().map(|r| (text(r, "id"), text(r, "name"))));
        let mut bar = div()
            .absolute()
            .top(px(16.))
            .left(px(20.))
            .right(px(190.))
            .flex()
            .flex_wrap()
            .gap_1();
        for (id, name) in views {
            let here = states.iter().filter(|s| s.zone == id);
            let urgent = here.clone().any(|s| s.clip == "blocked");
            let count = here.count();
            let on = self.looks_at(&id);
            bar = bar.child(
                div()
                    .id(SharedString::from(format!("view-{id}")))
                    .occlude()
                    .flex()
                    .items_center()
                    .gap_1()
                    .px_3()
                    .py(px(5.))
                    .rounded_full()
                    .cursor_pointer()
                    .text_size(px(12.))
                    .bg(rgba(if on { 0x73dec7ff } else { 0x142334e6 }))
                    .text_color(rgb(if on { 0x072b29 } else { 0xc7d4df }))
                    .child(name)
                    .when(count > 0, |d| {
                        d.child(
                            div()
                                .text_size(px(11.))
                                .when(urgent, |d| {
                                    d.px(px(5.))
                                        .rounded_full()
                                        .bg(rgb(0xc5303b))
                                        .text_color(rgb(0xffffff))
                                })
                                .child(count.to_string()),
                        )
                    })
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.look_at_room(&id);
                        cx.notify();
                    })),
            );
        }
        let on = self.goes_round();
        bar.child(
            div()
                .id("view-round")
                .occlude()
                .px_3()
                .py(px(5.))
                .rounded_full()
                .cursor_pointer()
                .text_size(px(12.))
                .bg(rgba(if on { 0xffc96bff } else { 0x142334e6 }))
                .text_color(rgb(if on { 0x3a2503 } else { 0xffd58a }))
                .child(if on {
                    "■ 자동 보기 멈추기"
                } else {
                    "▶ 자동 보기"
                })
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.go_round(!on);
                    cx.notify();
                })),
        )
    }

    pub(super) fn scene(&mut self, window: &mut Window, cx: &mut Context<Self>) -> AnyElement {
        let camera = self.camera(window);
        let mut stage = self.world_stage(camera, window, cx);
        // Left, top and width of every label so far, so that badges keep clear of them.
        let mut label_boxes: Vec<(f32, f32, f32)> = Vec::new();
        // The buttons on the right and the card of the chosen worker lie over the stage.
        if let Some(view) = camera {
            label_boxes.extend([60., 82.].map(|top| (view.width - 180., top, 180.)));
            if !self.selected_agent.is_empty() {
                label_boxes.extend((1..10).map(|row| (0., view.height - 25. * row as f32, 282.)));
            }
        }
        let tasks = self.tasks();
        let members = self
            .room
            .as_ref()
            .map(|r| array(r, "members"))
            .unwrap_or_default();
        let mut actors: Vec<_> = self
            .navigation
            .actors
            .iter()
            .filter_map(|actor| {
                let (x, z) = self.navigation.ground(actor);
                Some((actor, camera?, camera?.place(x, 0., z)))
            })
            .filter(|(_, c, (x, y))| *x > 0. && *x < c.width && *y > 0. && *y < c.height + 40.)
            .collect();
        actors.sort_by(|a, b| a.2.1.total_cmp(&b.2.1));
        // Faces, which labels of others should not cover.
        let mut faces: Vec<_> = actors
            .iter()
            .map(|(actor, camera, (x, y))| {
                let member = members.iter().find(|m| m["participant_id"] == actor.id);
                let character =
                    member.map_or(String::new(), |m| text(&m["profile"], "character_id"));
                let (half, tall) = (
                    0.6 * camera.scale,
                    self.figure(actor, &character) * camera.scale,
                );
                (actor.id.clone(), x - half, y - tall, 2. * half, tall * 0.55)
            })
            .collect();
        // The signs beside them are to be seen as well.
        if let Some(camera) = camera {
            let signs = self.world3d.signs(camera);
            faces.extend(signs.map(|(x, y, size)| {
                let half = size / 2.;
                (String::new(), x - half, y - half, size, size)
            }));
        }
        for zone in self.navigation.map["rooms"].as_array().unwrap() {
            let Some(camera) = camera else { break };
            let id = text(zone, "id");
            let label = text(zone, "name");
            let (x, z) = self.navigation.label_point(zone);
            let (x, y) = camera.place(x, 1.6, z);
            let width = label.chars().count() as f32 * 11. + 18.;
            label_boxes.push((x - 30., y - 34., width));
            // People pass in front of the name of a room, not behind it.
            let hides = |(_, left, top, w, h): &(String, f32, f32, f32, f32)| {
                x - 30. < left + w && x - 30. + width > *left && y - 34. < top + h && y - 9. > *top
            };
            let hides = faces.iter().any(hides);
            let marker = div().absolute().left(px(x - 30.)).top(px(y - 34.));
            stage = stage.child(if self.disclosure == Disclosure::World {
                marker.child(
                    panel_button(button(SharedString::from(format!("zone-{id}")), label))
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
                        .id(SharedString::from(format!("look-{id}")))
                        .cursor_pointer()
                        .on_click(cx.listener(move |this, _, _, cx| {
                            // The same label also leads back to the whole deck.
                            let close = this.world_zoom > ROOM_ZOOM * 0.9;
                            this.look_at_room(if close { "" } else { &id });
                            cx.notify();
                        }))
                        .px_2()
                        .py_1()
                        .rounded_md()
                        .bg(rgba(0x20323cbb))
                        .text_color(rgb(0xd0e9e2))
                        .text_size(px(11.))
                        .when(hides, |d| d.opacity(0.35))
                        .child(label),
                )
            });
        }
        for (actor, camera, (x, y)) in actors {
            let Some(member) = members.iter().find(|m| m["participant_id"] == actor.id) else {
                continue;
            };
            let a = &member["profile"];
            let id = actor.id.clone();
            let s = status(&tasks, &id, &text(a, "role"), self.online);
            let moving = self.online && actor.walking();
            // The figure itself is part of the stage. This is where it can be clicked.
            let (half, tall) = (
                0.75 * camera.scale,
                self.figure(actor, &text(a, "character_id")) * camera.scale,
            );
            stage = stage.child(
                div()
                    .id(SharedString::from(format!("walker-{id}")))
                    .absolute()
                    .left(px(x - half))
                    .top(px(y - tall))
                    .w(px(half * 2.))
                    .h(px(tall + 0.2 * camera.scale))
                    .cursor_pointer()
                    .on_click(cx.listener(move |this, event: &ClickEvent, _, cx| {
                        this.selected_agent = id.clone();
                        if event.click_count() == 2 {
                            this.follow_worker(Some(WORKER_ZOOM));
                        }
                        cx.notify();
                    })),
            );
            let title: String = if actor.waiting && self.online && self.selected_agent == actor.id {
                "길 양보 중".into()
            } else {
                s.label.into()
            };
            let name: String = text(a, "name").chars().take(5).collect();
            // From afar the full text would cover the crew: only the colour tells the state.
            // Up close a worker at rest needs only the name too, and a walk can be seen.
            let selected = self.selected_agent == actor.id;
            let resting = s.label == "대기 중";
            let afar = !selected && (self.world_zoom < 1.5 || resting);
            let badge = if afar {
                name
            } else if moving && selected && resting {
                format!("{name} · 이동 중")
            } else if moving && selected {
                format!("{name} · 이동 중 · {}", s.label)
            } else {
                format!("{name} · {title}")
            };
            let width = (badge
                .chars()
                .map(|c| if c.is_ascii() { 6.2 } else { 11. })
                .sum::<f32>()
                + if afar { 12. } else { 18. })
            .min(240.);
            let w = camera.width;
            // Over the head, beside it, or under the feet: the best of the places that stay
            // close, cover no other label and as few faces as possible.
            let top = y - tall;
            let beside = 0.55 * camera.scale + width / 2. + 4.;
            let high = if afar { 18. } else { 25. };
            let mut places = vec![(0., top - high - 1., 0.), (0., y + 6., 14.)];
            for down in [0.1, 0.35, 0.6] {
                let at = top + tall * down;
                places.extend([(beside, at, 18.), (-beside, at, 18.)]);
            }
            for shift in [0.3, 0.6] {
                let cost = 40. * shift;
                places.extend([
                    (width * shift, top - high - 1., cost),
                    (-width * shift, top - high - 1., cost),
                ]);
            }
            places.extend([(0., top - 2. * high - 3., 45.), (0., y + high + 8., 60.)]);
            let mut pos = (x - width / 2., top - high - 1.);
            let mut least = f32::MAX;
            // The place in use needs a clear reason to change, or names would hop about as
            // people walk by.
            let now = self.name_places.get(&actor.id).copied();
            let mut chosen = 0;
            for (number, (right, at, far)) in places.into_iter().enumerate() {
                let px = (x + right - width / 2.).clamp(6., (w - width - 6.).max(6.));
                let py = at.max(58.);
                let labels = label_boxes.iter().filter(|(bx, by, bw)| {
                    px < bx + bw + 3. && px + width + 3. > *bx && py < by + 25. && py + high > *by
                });
                let faces = faces.iter().filter(|(id, bx, by, bw, bh)| {
                    let over =
                        px < bx + bw && px + width > *bx && py < by + bh && py + high - 1. > *by;
                    over && *id != actor.id
                });
                let cost = labels.count() as f32 * 200.
                    + faces.count() as f32 * 50.
                    + far
                    + (at - py).abs()
                    - if now == Some(number) { 30. } else { 0. };
                if cost < least {
                    least = cost;
                    chosen = number;
                    pos = (px, py);
                }
            }
            self.name_places.insert(actor.id.clone(), chosen);
            // A name half behind the card of the chosen worker is only in the way.
            let card = !self.selected_agent.is_empty() && !selected;
            if card && pos.0 < 278. && pos.1 + high > camera.height - 222. {
                continue;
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
                    .child(
                        chip(badge, if moving { 0x8ccee8 } else { s.color })
                            .text_center()
                            .when(afar, |d| {
                                d.px_1().py_0().rounded_full().bg(rgba(0x142334e0))
                            })
                            .when(self.selected_agent == badge_id, |d| {
                                d.border_1().border_color(rgb(0x7cf0d0))
                            }),
                    )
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
            .child(panel_button(self.disclosure(
                "world-tools",
                "작업실 도구",
                Disclosure::World,
                cx,
            )));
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
                            .child(button("world-zoom-out", "-").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.zoom_world(0.8, None);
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
                                        this.reset_world_camera();
                                        cx.notify();
                                    },
                                )),
                            )
                            .child(button("world-zoom-in", "+").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.zoom_world(1.25, None);
                                    cx.notify();
                                },
                            ))),
                    )
                    .child(caption("끌어서 둘러보고 휠로 확대합니다. 방 이름을 누르거나 작업자를 두 번 누르면 가까이 보며 따라갑니다. 이 도구를 연 채 작업자를 선택한 뒤 구역 이름을 누르면 이동합니다."))
                    .child(
                        button(
                            "full-screen",
                            if self.wide {
                                "전체 화면 끝내기 · F11"
                            } else {
                                "전체 화면으로 보기 · F11"
                            },
                        )
                        .on_click(cx.listener(|this, _, window, cx| {
                            this.disclosure = Disclosure::None;
                            window.toggle_fullscreen();
                            cx.notify();
                        })),
                    )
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
                    .when_some(self.furniture.as_ref(), |d, list| {
                        d.child(
                            button("world-furniture", list.title())
                                .on_click(cx.listener(|this, _, _, cx| this.open_furniture(cx))),
                        )
                    })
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
        stage = stage
            .child(self.room_bar(cx))
            .child(self.mission_hud(cx).occlude())
            .child(tools.occlude());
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
            if self.online && actor.is_some_and(|p| p.walking()) {
                badges = badges.child(chip("이동 중", 0x8ccee8));
            }
            let busy = |t: &&Value| {
                let state = t["state"].as_str().unwrap_or("");
                t["agent_id"] == a["id"]
                    && !matches!(state, "completed" | "failed" | "canceled" | "detached")
            };
            let task = tasks.iter().find(busy);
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
                .occlude()
                .child(self.worker_card(&a, badges, cx))
                .children(task.map(|t| {
                    div()
                        .text_size(px(12.))
                        .text_color(rgb(0xa9c0c4))
                        .truncate()
                        .child(text(t, "title"))
                }))
                .child(self.worker_actions(cx));
            stage = stage.child(info);
        }
        let hint = if self.tour && self.notice.is_empty() {
            "작업자를 눌러 살펴보세요. 끌어서 움직이고 휠로 확대합니다.".into()
        } else {
            self.notice.clone()
        };
        stage
            .child(
                div()
                    .absolute()
                    .bottom(px(12.))
                    .left(px(20.))
                    .right(px(20.))
                    .flex()
                    .when(!hint.is_empty(), |d| d.child(chip(hint, 0xc2d0d5))),
            )
            .into_any_element()
    }
}
