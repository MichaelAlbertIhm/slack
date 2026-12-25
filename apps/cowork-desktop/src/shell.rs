//! Compact project navigation, conversation-first workspace and contextual tools.
use super::*;

impl Desktop {
    pub(super) fn app_shell(
        &self,
        center: AnyElement,
        right: AnyElement,
        cx: &mut Context<Self>,
    ) -> Div {
        let title = self
            .room
            .as_ref()
            .map(|r| text(&r["room"], "name"))
            .unwrap_or_else(|| "Dorka".into());
        let members = self.room.as_ref().map(|r| array(r, "members"));
        let agents = |m: &Vec<Value>| m.iter().filter(|m| m["kind"] == "agent").count();
        let crew = members.as_ref().map_or(0, agents);
        let rooms = array(&self.catalog, "rooms").len();
        let sidebar =
            div()
                .w(px(theme::current().sidebar_width))
                .flex_shrink_0()
                .h_full()
                .bg(rgb(theme::current().sidebar))
                .border_r_1()
                .border_color(rgb(theme::current().border))
                .flex()
                .flex_col()
                .when(!theme::mantine(), |d| {
                    d.child(
                        div()
                            .h(px(theme::current().topbar_height))
                            .flex_shrink_0()
                            .px_4()
                            .flex()
                            .items_center()
                            .child(
                                div()
                                    .text_size(px(15.))
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .child("Dorka"),
                            ),
                    )
                })
                .child(
                    div()
                        .p_2()
                        .flex()
                        .flex_col()
                        .gap_1()
                        .child(
                            button("new-room", "+ 새 작업실")
                                .bg(gpui::transparent_black())
                                .border_color(gpui::transparent_black())
                                .on_click(cx.listener(|this, _, _, cx| this.open("room", cx))),
                        )
                        .child(
                            button("history-open", "프로젝트 · 대화 가져오기")
                                .bg(gpui::transparent_black())
                                .border_color(gpui::transparent_black())
                                .on_click(cx.listener(|this, _, _, cx| this.open_history(cx))),
                        ),
                )
                .child(
                    div()
                        .px_4()
                        .pt_4()
                        .pb_2()
                        .child(caption("프로젝트 · 작업실")),
                )
                .child(
                    div()
                        .map(|d| match crew {
                            0 => d.flex_1().min_h_0(),
                            // The rest of the height is for the crew.
                            _ => d.h(px(rooms.clamp(1, 5) as f32 * 38.)).flex_shrink_0(),
                        })
                        .px_2()
                        .flex()
                        .flex_col()
                        .child(self.room_list(cx)),
                )
                .when(crew > 0, |d| {
                    d.child(
                        div()
                            .px_4()
                            .pt_3()
                            .pb_1()
                            .child(caption(format!("팀원 {crew}명"))),
                    )
                    .child(
                        div()
                            .flex_1()
                            .min_h_0()
                            .px_2()
                            .flex()
                            .flex_col()
                            .child(self.crew_list(cx)),
                    )
                })
                .when(self.disclosure == Disclosure::Workspace, |d| {
                    d.child(
                        div()
                            .p_2()
                            .flex()
                            .flex_col()
                            .gap_1()
                            .child(button("show-tasks", "작업 · 결과").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.view = "tasks".into();
                                    this.disclosure = Disclosure::None;
                                    this.rebuild(cx);
                                },
                            )))
                            .child(button("show-board", "팀 목표 · 기여").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.view = "board".into();
                                    this.disclosure = Disclosure::None;
                                    cx.notify();
                                },
                            )))
                            .when_some(self.furniture.as_ref(), |d, list| {
                                d.child(button("show-furniture", list.title()).on_click(
                                    cx.listener(|this, _, _, cx| this.open_furniture(cx)),
                                ))
                            }),
                    )
                })
                .child(
                    div()
                        .p_2()
                        .border_t_1()
                        .border_color(rgb(theme::current().border))
                        .flex()
                        .flex_col()
                        .gap_1()
                        .child(self.disclosure(
                            "workspace-menu",
                            "작업실 도구",
                            Disclosure::Workspace,
                            cx,
                        ))
                        .child(
                            self.disclosure("app-menu", "설정 · 계정", Disclosure::App, cx)
                                .track_focus(&self.keyboard.menu),
                        )
                        .child(
                            div()
                                .px_3()
                                .py_2()
                                .child(caption(text(&self.auth["me"], "name"))),
                        ),
                );
        let mut actions = div().flex().items_center().gap_1();
        // First, so that the buttons after it stay where they are when it comes and goes.
        if !self.attention_items().is_empty() {
            actions = actions.child(
                button(
                    "attention-entry",
                    format!("확인 필요 {}", self.attention_items().len()),
                )
                .bg(rgb(0xfff4db))
                .text_color(rgb(0x92400e))
                .on_click(cx.listener(|this, _, _, cx| {
                    this.attention_open = true;
                    this.disclosure = Disclosure::None;
                    cx.notify();
                })),
            );
        }
        actions = actions.child(
            quiet_button(
                "shell-view",
                if self.view == "scene" {
                    "대화로 돌아가기"
                } else {
                    "작업실 보기"
                },
            )
            .on_click(cx.listener(|this, _, _, cx| {
                this.view = if this.view == "scene" {
                    "chat"
                } else {
                    "scene"
                }
                .into();
                this.disclosure = Disclosure::None;
                cx.notify();
            })),
        );
        if self.view == "chat" {
            actions = actions.child(self.disclosure(
                "conversation-tools",
                "검색 · 팀",
                Disclosure::Conversation,
                cx,
            ));
        }
        if !self.online && self.down.is_none() {
            actions = actions.child(caption("연결 확인 중…"));
        }
        if self.tour {
            actions = actions.child(
                button("tour-end", "둘러보기 끝내기")
                    .on_click(cx.listener(|this, _, _, cx| this.begin(false, cx))),
            );
        }
        let mut header = div()
            .h(px(theme::current().topbar_height))
            .flex_shrink_0()
            .bg(rgb(0xffffff))
            .px_5()
            .border_b_1()
            .border_color(rgb(theme::current().border))
            .flex()
            .items_center()
            .justify_between()
            .gap_3()
            .when(theme::mantine(), |d| {
                d.child(
                    div()
                        .w(px(theme::current().sidebar_width - 32.))
                        .flex_shrink_0()
                        .text_size(px(18.))
                        .font_weight(FontWeight::SEMIBOLD)
                        .child("Dorka"),
                )
            })
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .truncate()
                    .text_size(px(13.))
                    .child(title),
            )
            .child(actions.flex_shrink_0());
        let mantine_header = if theme::mantine() {
            Some(std::mem::replace(&mut header, div()))
        } else {
            None
        };
        let workspace = div()
            .flex_1()
            .min_w_0()
            .h_full()
            .flex()
            .flex_col()
            .when(!theme::mantine() && !self.wide, |d| d.child(header))
            .children(self.lost_connection(cx))
            .child(
                div()
                    .flex_1()
                    .min_h_0()
                    .flex()
                    .child(center)
                    .when(self.view == "tasks", |d| d.child(right)),
            )
            .when(
                // The workroom shows it in its own corner.
                self.view != "scene"
                    && !self.notice.is_empty()
                    && self.notice != "Dorka에 로그인했습니다.",
                |d| {
                    d.child(
                        div()
                            .px_5()
                            .py_1()
                            .border_t_1()
                            .border_color(rgb(theme::current().border))
                            .child(caption(self.notice.clone())),
                    )
                },
            );
        div()
            .tab_group()
            .track_focus(&self.keyboard.root)
            .on_key_down(cx.listener(Self::navigation_key))
            .size_full()
            .relative()
            .flex()
            .bg(rgb(theme::current().canvas))
            .text_color(rgb(theme::current().text))
            .font_family("Noto Sans KR")
            .text_size(px(theme::current().ui_font))
            .when_some(mantine_header.filter(|_| !self.wide), |d, header| {
                d.flex_col().child(header)
            })
            .child(
                div()
                    .flex_1()
                    .min_h_0()
                    .flex()
                    .when(!self.wide, |d| d.child(sidebar))
                    .child(workspace),
            )
    }
}
