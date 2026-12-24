use super::*;

fn brief(s: &str, n: usize) -> String {
    let line = s.lines().find(|l| !l.trim().is_empty()).unwrap_or("");
    let mut out = line.chars().take(n).collect::<String>();
    if line.chars().count() > n {
        out.push('…');
    }
    out
}

impl Desktop {
    pub(super) fn crew_strip(&self, cx: &mut Context<Self>) -> Div {
        let mut crew = div().flex().gap_2().flex_wrap().items_center();
        let members = self
            .room
            .as_ref()
            .map(|r| array(r, "members"))
            .unwrap_or_default();
        for m in members.iter().filter(|m| m["kind"] == "agent").take(8) {
            let a = &m["profile"];
            let id = text(a, "id");
            let state = worker_status::status(&self.tasks(), &id, &text(a, "role"), self.online);
            crew = crew.child(
                div()
                    .id(SharedString::from(format!("crew-strip-{id}")))
                    .flex()
                    .items_center()
                    .gap_1()
                    .px_2()
                    .rounded_md()
                    .bg(rgb(0xe9f0eb))
                    .cursor_pointer()
                    .child(
                        img(self.portrait_image(&text(a, "character_id"), state.clip, false))
                            .w(px(32.))
                            .h(px(38.)),
                    )
                    .child(
                        div()
                            .flex()
                            .flex_col()
                            .child(text(a, "name"))
                            .child(caption(state.label)),
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.selected_agent = id.clone();
                        this.view = "scene".into();
                        cx.notify();
                    })),
            );
        }
        crew
    }

    pub(super) fn mission_hud(&self, cx: &mut Context<Self>) -> Div {
        let room = self.room.clone().unwrap_or(Value::Null);
        let mut tasks = self.tasks();
        tasks.sort_by(|a, b| {
            let active = |t: &Value| {
                matches!(
                    t["state"].as_str(),
                    Some("queued" | "running" | "stop_requested")
                )
            };
            active(b).cmp(&active(a)).then_with(|| {
                b["created"]
                    .as_f64()
                    .unwrap_or(0.)
                    .total_cmp(&a["created"].as_f64().unwrap_or(0.))
            })
        });
        let active = tasks
            .iter()
            .filter(|t| {
                matches!(
                    t["state"].as_str(),
                    Some("queued" | "running" | "stop_requested")
                )
            })
            .count();
        let alerts = self.attention_items().len();
        let mut hud = div()
            .absolute()
            .right(px(18.))
            .top(px(if self.disclosure == Disclosure::World {
                350.
            } else {
                72.
            }))
            .when(self.chat.mission_open, |d| {
                d.w(px(278.)).p_3().bg(rgba(0x14272bef))
            })
            .rounded_lg()
            .text_color(rgb(0xeaf4ef))
            .flex()
            .flex_col()
            .gap_2()
            .child(
                panel_button(button(
                    "mission-tray",
                    format!(
                        "임무 {active}   ·   확인 {alerts}   {}",
                        if self.chat.mission_open { "▲" } else { "▼" }
                    ),
                ))
                .on_click(cx.listener(|this, _, _, cx| {
                    this.chat.mission_open = !this.chat.mission_open;
                    cx.notify();
                })),
            );
        for metric in array(&room["scoreboard"], "metrics")
            .into_iter()
            .take(if self.chat.mission_open { 2 } else { 0 })
        {
            let baseline = metric["baseline"].as_f64().unwrap_or(0.);
            let target = metric["target"].as_f64().unwrap_or(100.);
            let value = metric["value"].as_f64().unwrap_or(baseline);
            let progress = if target == baseline {
                0.
            } else {
                ((value - baseline) / (target - baseline)).clamp(0., 1.)
            };
            let id = text(&metric, "id");
            hud = hud.child(
                div()
                    .id(SharedString::from(format!("goal-hud-{id}")))
                    .cursor_pointer()
                    .flex()
                    .flex_col()
                    .gap_1()
                    .child(format!(
                        "{}  {} / {}",
                        brief(&text(&metric, "name"), 18),
                        metric["value"],
                        metric["target"]
                    ))
                    .child(
                        div().h(px(7.)).bg(rgb(0x394c50)).rounded_md().child(
                            div()
                                .h_full()
                                .w(relative(progress as f32))
                                .bg(rgb(0x9dd8af))
                                .rounded_md(),
                        ),
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.chat.metric = id.clone();
                        this.view = "board".into();
                        cx.notify();
                    })),
            );
        }
        if self.chat.mission_open {
            if alerts > 0 {
                hud = hud.child(
                    button("mission-attention", format!("! 확인할 과업 {alerts}개"))
                        .bg(rgb(0xffe2a2))
                        .on_click(cx.listener(|this, _, _, cx| {
                            this.attention_open = true;
                            cx.notify();
                        })),
                );
            }
            for t in tasks.iter().take(3) {
                let tid = text(t, "id");
                hud = hud.child(
                    div()
                        .id(SharedString::from(format!("mission-{tid}")))
                        .p_2()
                        .rounded_md()
                        .bg(rgb(0x263d40))
                        .cursor_pointer()
                        .flex()
                        .flex_col()
                        .gap_1()
                        .child(brief(&text(t, "title"), 24))
                        .child(format!(
                            "{} · {}",
                            text(t, "agent_name"),
                            label(t["state"].as_str().unwrap_or(""))
                        ))
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.selected_task = tid.clone();
                            this.view = "chat".into();
                            this.chat.scroll.scroll_to_bottom();
                            cx.notify();
                        })),
                );
            }
            hud = hud.child(
                panel_button(button("mission-chat", "대화 · 임무 전체 보기 →")).on_click(
                    cx.listener(|this, _, _, cx| {
                        this.selected_task.clear();
                        this.view = "chat".into();
                        cx.notify();
                    }),
                ),
            );
        }
        hud
    }
}
