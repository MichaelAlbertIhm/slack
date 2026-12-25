//! What is there before the workroom: signing in, looking around without it, and
//! what to do when the program behind the window is gone.
use super::*;

/// Characters that greet the person, from left to right.
pub const GREETERS: [&str; 5] = ["kai", "ari-px", "sora-px", "yuna", "pip"];

impl Desktop {
    /// Starts the person's own workroom, or the examples, from the beginning.
    pub(super) fn begin(&mut self, tour: bool, cx: &mut Context<Self>) {
        if self.tx.try_send(Command::Start { tour }).is_err() {
            self.notice = "이전 요청을 마치는 중입니다. 잠시 뒤 다시 눌러 주세요.".into();
            cx.notify();
            return;
        }
        self.tour = tour;
        self.down = None;
        self.begun = Instant::now();
        self.online = false;
        self.pending = false;
        self.auth = Value::Null;
        self.logout_requested = false;
        self.view = if tour { "scene" } else { "chat" }.into();
        self.notice = String::new();
        cx.notify();
    }

    /// Whether the window may close now. A draft is saved first where that is possible.
    pub(super) fn may_close(&mut self, cx: &mut Context<Self>) -> bool {
        if self.tour || self.auth["authenticated"] != true || self.drafts_settled(cx) {
            return true;
        }
        if self.down.is_some() {
            // Nothing can save it any more, so the second try closes.
            if self.close_requested {
                return true;
            }
            self.notice =
                "저장하지 못한 글이 있습니다. 필요하면 복사한 뒤, 창을 한 번 더 닫아 주세요."
                    .into();
        }
        self.close_requested = true;
        self.autosave_drafts(true, cx);
        cx.notify();
        false
    }

    /// Why nothing works any more, and the way back. Stays above everything else.
    pub(super) fn lost_connection(&self, cx: &mut Context<Self>) -> Option<Div> {
        let reason = self.down.clone()?;
        let unsaved = !self.tour && !self.drafts_settled(cx);
        Some(
            div()
                .px_5()
                .py_3()
                .flex()
                .items_center()
                .justify_between()
                .gap_4()
                .bg(rgb(0xfff4db))
                .text_color(rgb(0x92400e))
                .text_size(px(13.))
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .flex()
                        .flex_col()
                        .gap_1()
                        .child(reason)
                        .when(unsaved, |d| {
                            d.child(
                                "저장하지 못한 글이 있습니다. 다시 연결하기 전에 복사해 두세요.",
                            )
                        }),
                )
                .child(
                    primary_button(
                        "reconnect",
                        if self.auth.is_null() {
                            "다시 시도"
                        } else {
                            "다시 연결"
                        },
                    )
                    .on_click(cx.listener(|this, _, _, cx| {
                        let tour = this.tour;
                        this.begin(tour, cx);
                    })),
                ),
        )
    }

    pub(super) fn welcome(&self, cx: &mut Context<Self>) -> Div {
        let google = &self.auth["google"];
        let configured = google["configured"] == true;
        let waiting = matches!(google["phase"].as_str(), Some("waiting" | "verifying"));
        // Their heads and shoulders until they have been drawn from head to foot.
        let whole = self.greeter(0).is_some();
        let (width, height) = if whole { (150., 195.) } else { (96., 96.) };
        let faces = GREETERS.iter().enumerate();
        let faces = faces.filter_map(|(i, id)| self.greeter(i).or_else(|| self.bust(id)));
        let mut greeting = div()
            .h(px(150.))
            .flex()
            .items_end()
            .justify_center()
            .when(!whole, |d| d.gap_2());
        for face in faces {
            greeting = greeting.child(
                img(face)
                    .w(px(width))
                    .h(px(height))
                    // The pictures leave room for raised arms.
                    .when(whole, |d| d.mx(px(-26.)).mb(px(-14.)))
                    .object_fit(ObjectFit::Contain),
            );
        }
        let mut card = div()
            .w(px(560.))
            .p_8()
            .rounded_xl()
            .bg(rgb(0xffffff))
            .border_1()
            .border_color(rgb(theme::current().border))
            .flex()
            .flex_col()
            .gap_4()
            .child(greeting)
            .child(
                div()
                    .flex()
                    .flex_col()
                    .items_center()
                    .gap_1()
                    .child(
                        div()
                            .text_size(px(36.))
                            .font_weight(FontWeight::SEMIBOLD)
                            .child("Dorka"),
                    )
                    .child(caption("사람과 에이전트가 함께하는 작업실")),
            );
        if let Some(problem) = self.lost_connection(cx) {
            card = card.child(problem.rounded_lg());
        } else if self.auth.is_null() {
            // The first start takes longest: Windows checks every new file.
            let slow = self.begun.elapsed() > Duration::from_secs(6);
            card = card.child(div().text_center().child(caption(if slow {
                "작업실을 준비하고 있습니다. 처음 실행할 때는 1분쯤 걸릴 수 있습니다."
            } else {
                "작업실을 준비하고 있습니다…"
            })));
        } else if waiting {
            card = card
                .child(div().text_center().child(caption(
                    "브라우저에서 Google 로그인을 마치면 이 창으로 돌아옵니다.",
                )))
                .child(
                    centered(button("google-cancel", "로그인 취소")).on_click(cx.listener(
                        |this, _, _, cx| {
                            this.request(
                                "POST",
                                "/api/auth/google/cancel".into(),
                                Value::Null,
                                "auth-cancel",
                                cx,
                            );
                        },
                    )),
                );
        } else {
            let tour = centered(if configured {
                button("tour", "로그인 없이 둘러보기")
            } else {
                primary_button("tour", "로그인 없이 3D 작업실 둘러보기")
            })
            .on_click(cx.listener(|this, _, _, cx| this.begin(true, cx)));
            if configured {
                card = card.child(
                    centered(primary_button("google-sign-in", "Google로 계속하기")).on_click(
                        cx.listener(|this, _, _, cx| {
                            this.request(
                                "POST",
                                "/api/auth/google/start".into(),
                                Value::Null,
                                "auth-start",
                                cx,
                            );
                        }),
                    ),
                );
            }
            card = card
                .child(tour)
                .child(div().text_center().child(caption(
                    "둘러보기의 작업자와 작업은 예시이며, 끝내면 지워집니다.",
                )))
                .when(!configured, |d| {
                    d.child(div().text_center().child(caption(
                        "내 작업실을 만들려면 Google 로그인 설정이 필요합니다.",
                    )))
                })
                .child(
                    centered(quiet_button("google-settings", "Google 로그인 설정")).on_click(
                        cx.listener(|this, _, _, cx| {
                            this.auth_setup = !this.auth_setup;
                            cx.notify();
                        }),
                    ),
                );
            if self.auth_setup {
                card = card.child(
                    div()
                        .flex()
                        .flex_col()
                        .gap_2()
                        .child(caption(
                            "Google Cloud에서 데스크톱 앱용 OAuth 클라이언트를 만들고 내려받은 JSON 파일의 경로를 넣어 주세요.",
                        ))
                        .child(self.field_view("oauth_path", "JSON 파일 경로"))
                        .child(centered(button("google-configure", "설정 저장")).on_click(
                            cx.listener(|this, _, _, cx| {
                                let path = this.field("oauth_path", cx);
                                this.request(
                                    "POST",
                                    "/api/auth/google/configure".into(),
                                    json!({"path":path.trim().trim_matches('"')}),
                                    "auth-configure",
                                    cx,
                                );
                            }),
                        )),
                );
            }
        }
        // The state of the login itself is already told by the buttons.
        if self.down.is_none() && !self.notice.is_empty() && !self.auth.is_null() {
            card = card.child(div().text_center().child(caption(self.notice.clone())));
        }
        div()
            .tab_group()
            .track_focus(&self.keyboard.root)
            .on_key_down(cx.listener(Self::navigation_key))
            .size_full()
            .bg(rgb(0xf4f4f5))
            .font_family("Noto Sans KR")
            .text_color(rgb(0x18181b))
            .flex()
            .items_center()
            .justify_center()
            .child(card)
    }
}

fn centered(button: Stateful<Div>) -> Stateful<Div> {
    button.w_full().flex().justify_center()
}
