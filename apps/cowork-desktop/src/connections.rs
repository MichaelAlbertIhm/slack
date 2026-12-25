//! Native connection flow: choose provider, verify account, choose target, bind worker.
use super::*;

#[derive(Default)]
pub(super) struct Setup {
    pub open: bool,
    page: String,
    connection: String,
    agent: String,
    isolated: bool,
    targets: Vec<Value>,
    target: String,
    cursor: String,
    manage: bool,
    scroll: ScrollHandle,
}

pub(super) fn capability(a: &Value) -> &'static str {
    match a["capability_status"].as_str().unwrap_or("") {
        "codex" => "Codex 대화 연결",
        "orca" => "Orca 대화 연결",
        "local_api" => "로컬 API · 텍스트 응답",
        _ => "문서 검사 전용 · LLM 미연결",
    }
}

impl Desktop {
    pub(super) fn connection_smoke_step(&mut self, cx: &mut Context<Self>) {
        let live = std::env::args().any(|a| a == "--live-codex-smoke");
        if self.pending || !self.chat.sync.loaded {
            return;
        }
        match self.smoke_stage {
            0 => {
                self.selected_agent = array(&self.catalog, "agents")
                    .first()
                    .map(|a| text(a, "id"))
                    .unwrap_or_default();
                self.open_connections(cx);
                self.smoke_stage = 90;
            }
            90 if self.captured.contains(&90) => {
                self.connection_setup.page = "codex".into();
                self.connection_setup.isolated = !live;
                let mut cwd = std::env::current_dir().unwrap();
                if live {
                    cwd = self
                        .evidence
                        .as_ref()
                        .unwrap()
                        .parent()
                        .unwrap()
                        .join("provider-workspace");
                    std::fs::create_dir_all(&cwd).unwrap();
                }
                self.set_field("connection_path", cwd.to_string_lossy().into(), cx);
                self.smoke_stage = 91;
            }
            91 if self.captured.contains(&91) => {
                self.create_connection(cx);
                self.smoke_stage = 92;
            }
            92 if live && self.connection_setup.page == "targets" => {
                self.request(
                    "POST",
                    format!(
                        "/api/connections/{}/targets",
                        self.connection_setup.connection
                    ),
                    Value::Null,
                    "connection-new-target",
                    cx,
                );
                self.smoke_stage = 95;
            }
            92 if array(&self.catalog, "connections")
                .iter()
                .any(|c| c["status"] == "login_required")
                && self.captured.contains(&92) =>
            {
                self.trace
                    .push(json!({"event":"connection_login_required_visible"}));
                self.refresh_connection(cx);
                self.smoke_stage = 93;
            }
            93 if self.connection_setup.page == "targets"
                && !self.connection_setup.targets.is_empty() =>
            {
                self.connection_targets(true, cx);
                self.smoke_stage = 94;
            }
            94 if self.connection_setup.targets.len() == 2 && self.captured.contains(&94) => {
                self.trace.push(json!({"event":"connection_pagination","targets":self.connection_setup.targets.len(),"cursor_empty":self.connection_setup.cursor.is_empty()}));
                self.request(
                    "POST",
                    format!(
                        "/api/connections/{}/targets",
                        self.connection_setup.connection
                    ),
                    Value::Null,
                    "connection-new-target",
                    cx,
                );
                self.smoke_stage = 95;
            }
            95 if !self.connection_setup.target.is_empty() && self.captured.contains(&95) => {
                self.bind_connection_worker(cx);
                self.smoke_stage = 96;
            }
            96 if self.connection_setup.page == "ready"
                && self
                    .chat_members()
                    .iter()
                    .any(|a| a["id"] == self.selected_agent)
                && self.captured.contains(&96) =>
            {
                self.connection_setup.open = false;
                self.begin_worker_request(cx);
                self.composer.update(cx, |f, cx| {
                    f.set(
                        if live {"Reply with exactly DORKA_LIVE_CONNECTION_OK. Do not use tools, access files, or perform any other action."} else {"첫 요청 연결을 확인해주세요.\n합성 검증임을 표시해주세요."}.into(),
                        cx,
                    )
                });
                self.smoke_stage = 97;
            }
            97 if self.captured.contains(&97) => {
                self.send_conversation(cx);
                self.smoke_stage = 98;
            }
            98 if self.tasks().iter().any(|t| {
                t["state"] == "completed"
                    && text(&t["result"], "text").contains(if live {
                        "DORKA_LIVE_CONNECTION_OK"
                    } else {
                        "합성 응답"
                    })
            }) =>
            {
                self.chat.scroll.scroll_to_bottom();
                self.trace
                    .push(json!({"event":"connection_first_request_completed","synthetic":!live}));
                self.smoke_stage = 99;
            }
            99 if self.captured.contains(&99) => {
                self.close_requested = true;
            }
            _ => {}
        }
        cx.notify();
    }
    pub(super) fn profile_template(&mut self, kind: &str, cx: &mut Context<Self>) {
        let (role, persona, skills) = match kind {
            "review" => (
                "품질 검토",
                "요청과 결과물을 대조하고 실패한 조건과 근거를 명확하게 기록합니다.",
                "회귀 검증, 근거 확인",
            ),
            "research" => (
                "조사 담당",
                "출처를 확인하고 사실과 추정을 구분하여 다음 행동에 필요한 정보를 정리합니다.",
                "자료 조사, 출처 확인",
            ),
            _ => (
                "구현 담당",
                "요청을 작은 작업으로 나누고 기존 데이터를 보존하며 구현과 검증 결과를 보고합니다.",
                "구현, 테스트",
            ),
        };
        if self.field("name", cx).is_empty() {
            self.set_field("name", "새 작업자".into(), cx);
        }
        self.set_field("role", role.into(), cx);
        self.set_field("persona", persona.into(), cx);
        self.set_field("skills", skills.into(), cx);
        cx.notify();
    }
    pub(super) fn begin_worker_request(&mut self, cx: &mut Context<Self>) {
        if self.room_id().is_empty() {
            self.open("room", cx);
            return;
        }
        if self.selected_agent.is_empty() {
            self.open("members", cx);
            return;
        }
        self.chat.set_mode(true);
        self.chat.recipient = self.selected_agent.clone();
        self.view = "chat".into();
        self.selected_task.clear();
        self.disclosure = Disclosure::None;
        self.modal.clear();
        self.chat.scroll.scroll_to_bottom();
        cx.notify();
    }
    pub(super) fn open_connections(&mut self, cx: &mut Context<Self>) {
        self.disclosure = Disclosure::None;
        self.modal.clear();
        self.connection_setup.open = true;
        self.connection_setup.page = "providers".into();
        self.connection_setup.agent = self.selected_agent.clone();
        self.connection_setup.target.clear();
        self.connection_setup.targets.clear();
        self.connection_setup.cursor.clear();
        if self.field("connection_name", cx).is_empty() {
            self.set_field("connection_name", "내 Codex".into(), cx);
        }
        if self.field("connection_path", cx).is_empty() {
            if let Some(p) = array(&self.catalog["history"], "projects")
                .into_iter()
                .find(|p| p["room_id"] == self.room_id())
            {
                self.set_field("connection_path", text(&p, "path"), cx);
            }
        }
        cx.notify();
    }
    fn create_connection(&mut self, cx: &mut Context<Self>) {
        self.request("POST","/api/connections".into(),json!({"name":self.field("connection_name",cx),
            "cwd":self.field("connection_path",cx),"mode":if self.connection_setup.isolated {"isolated"} else {"existing"}}),"connection-create",cx);
    }
    fn refresh_connection(&mut self, cx: &mut Context<Self>) {
        self.request(
            "POST",
            format!(
                "/api/connections/{}/refresh",
                self.connection_setup.connection
            ),
            Value::Null,
            "connection-refresh",
            cx,
        );
    }
    fn connection_targets(&mut self, more: bool, cx: &mut Context<Self>) {
        let mut path = format!(
            "/api/connections/{}/targets",
            self.connection_setup.connection
        );
        if more && !self.connection_setup.cursor.is_empty() {
            // Provider cursors are opaque; percent-encode before adding them to the route.
            let encoded = self
                .connection_setup
                .cursor
                .bytes()
                .map(|b| format!("%{b:02X}"))
                .collect::<String>();
            path.push_str(&format!("?cursor={encoded}"));
        } else {
            self.connection_setup.targets.clear();
        }
        self.request("GET", path, Value::Null, "connection-targets", cx);
    }
    fn bind_connection_worker(&mut self, cx: &mut Context<Self>) {
        let agent = array(&self.catalog, "agents")
            .into_iter()
            .find(|a| a["id"] == self.connection_setup.agent);
        let Some(agent) = agent else {
            self.notice = "먼저 연결할 작업자를 선택하세요.".into();
            cx.notify();
            return;
        };
        if self.connection_setup.target.is_empty() {
            return;
        }
        self.request("PUT",format!("/api/agents/{}/binding",self.connection_setup.agent),json!({
            "provider":"codex","connection_id":self.connection_setup.connection,"target_id":self.connection_setup.target,
            "revision":agent["revision"]}),"connection-bind",cx);
    }
    pub(super) fn connection_result(&mut self, kind: &str, value: &Value, cx: &mut Context<Self>) {
        match kind {
            "connection-create" => {
                self.connection_setup.connection = text(value, "id");
                self.refresh_connection(cx);
            }
            "connection-refresh" => {
                if value["status"] == "connected" {
                    self.connection_setup.page = "targets".into();
                    if !std::env::args().any(|a| a == "--live-codex-smoke") {
                        self.connection_targets(false, cx);
                    }
                } else {
                    self.connection_setup.page = "codex".into();
                    self.notice =
                        "Codex 로그인이 필요합니다. 계정을 연결한 뒤 다시 확인하세요.".into();
                }
            }
            "connection-targets" => {
                self.connection_setup.page = "targets".into();
                self.connection_setup
                    .targets
                    .extend(array(value, "targets"));
                self.connection_setup.cursor = text(value, "next_cursor");
                if !self
                    .connection_setup
                    .targets
                    .iter()
                    .any(|t| t["id"] == self.connection_setup.target)
                {
                    self.connection_setup.target.clear();
                }
                self.notice =
                    "연결할 Codex 대화를 선택하세요. 아직 작업은 보내지 않았습니다.".into();
            }
            "connection-new-target" => {
                self.connection_setup.target = text(value, "id");
                self.connection_setup.targets.push(json!({"id":value["id"],"title":"Dorka 새 대화","cwd":self.field("connection_path",cx)}));
                self.connection_setup.page = "targets".into();
                self.notice =
                    "새 대화를 만들었습니다. 작업자에게 연결하면 요청을 작성할 수 있습니다.".into();
            }
            "connection-join" => {
                self.notice = "작업자를 현재 작업실에 배치했습니다.".into();
            }
            "connection-login" => self.notice = text(value, "message"),
            "connection-delete" => {
                self.connection_setup.connection.clear();
                self.connection_setup.page = "codex".into();
            }
            "connection-bind" => {
                let room = self.room_id();
                if !room.is_empty()
                    && !self.room.as_ref().is_some_and(|r| {
                        array(r, "members")
                            .iter()
                            .any(|m| m["participant_id"] == self.connection_setup.agent)
                    })
                {
                    self.request(
                        "POST",
                        format!("/api/rooms/{room}/members"),
                        json!({"kind":"agent","participant_id":self.connection_setup.agent}),
                        "connection-join",
                        cx,
                    );
                }
                self.connection_setup.page = "ready".into();
                self.selected_agent = self.connection_setup.agent.clone();
                self.notice =
                    "작업자에게 Codex 대화를 연결했습니다. 요청 작성 후 직접 전송하세요.".into();
            }
            _ => {}
        }
        cx.notify();
    }
    pub(super) fn connections_view(&self, cx: &mut Context<Self>) -> AnyElement {
        let state = &self.connection_setup;
        let owned = array(&self.catalog, "agents")
            .into_iter()
            .filter(|a| a["owner_id"] == self.auth["me"]["id"])
            .collect::<Vec<_>>();
        let agent = owned.iter().find(|a| a["id"] == state.agent);
        let mut content = div().flex().flex_col().gap_3();
        if state.page == "providers" {
            content = content
                .child(div().text_lg().child("작업자가 사용할 연결을 선택하세요"))
                .child(caption(
                    "설정을 저장하는 것과 실제 모델 응답 확인은 별개입니다.",
                ));
            if let Some(agent) = agent {
                content = content.child(caption(format!("연결할 작업자: {}", text(agent, "name"))));
            } else {
                content = content.child(caption("내 작업자 선택"));
                for a in &owned {
                    let id = text(a, "id");
                    content = content.child(
                        button(
                            SharedString::from(format!("connection-worker-{id}")),
                            text(a, "name"),
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.connection_setup.agent = id.clone();
                            this.selected_agent = id.clone();
                            cx.notify();
                        })),
                    );
                }
                if owned.is_empty() {
                    content = content.child(
                        primary_button("connection-add-worker", "첫 작업자 만들기").on_click(
                            cx.listener(|this, _, _, cx| {
                                this.connection_setup.open = false;
                                this.open("agent", cx);
                            }),
                        ),
                    );
                }
            }
            content=content.child(primary_button("choose-codex","Codex 계정 · 대화 연결").on_click(cx.listener(|this,_,_,cx|{
                this.connection_setup.page="codex".into();cx.notify();
            })))
                .child(button("choose-local-api","로컬 LLM · API 연결").on_click(cx.listener(|this,_,_,cx|{
                    this.connection_setup.open=false;this.selected_agent=this.connection_setup.agent.clone();this.open_local_api(cx);
                })))
                .when(self.catalog["can_connect_orca"]==true && agent.is_some(),|d|d.child(button("choose-orca","Orca 대화 연결").on_click(cx.listener(|this,_,_,cx|{
                    this.connection_setup.open=false;this.selected_agent=this.connection_setup.agent.clone();this.open("sessions",cx);
                }))))
                .child(caption("Claude 기록은 프로젝트 가져오기에서 조회할 수 있습니다. 직접 실행 연결은 아직 지원하지 않습니다."));
        } else if state.page == "codex" {
            content = content.child(div().text_lg().child("Codex 계정"));
            for row in array(&self.catalog, "connections") {
                let id = text(&row, "id");
                let label = match row["status"].as_str().unwrap_or("") {
                    "connected" => "계정 확인됨",
                    "login_required" => "로그인 필요",
                    _ => "확인 필요",
                };
                content = content.child(
                    button(
                        SharedString::from(format!("connection-{id}")),
                        format!("{} · {label}", text(&row, "name")),
                    )
                    .when(state.connection == id, |d| d.bg(rgb(0xe4e4e7)))
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.connection_setup.connection = id.clone();
                        this.connection_setup.target.clear();
                        this.set_field("connection_path", text(&row, "cwd"), cx);
                        this.refresh_connection(cx);
                    })),
                );
            }
            if state.connection.is_empty() {
                content = content
                    .child(self.field_view("connection_name", "연결 이름"))
                    .child(self.field_view("connection_path", "작업할 프로젝트 폴더 경로"))
                    .child(
                        button(
                            "connection-account-mode",
                            if state.isolated {
                                "별도 계정으로 로그인 ▼"
                            } else {
                                "이 PC의 Codex 로그인 사용 ▼"
                            },
                        )
                        .on_click(cx.listener(|this, _, _, cx| {
                            this.connection_setup.isolated = !this.connection_setup.isolated;
                            cx.notify();
                        })),
                    )
                    .child(
                        primary_button("connection-create", "계정 연결 확인")
                            .on_click(cx.listener(|this, _, _, cx| this.create_connection(cx))),
                    );
            } else {
                let row = array(&self.catalog, "connections")
                    .into_iter()
                    .find(|r| r["id"] == state.connection)
                    .unwrap_or(Value::Null);
                content = content
                    .child(caption(format!("프로젝트: {}", text(&row, "cwd"))))
                    .child(
                        primary_button("connection-refresh", "연결 다시 확인")
                            .on_click(cx.listener(|this, _, _, cx| this.refresh_connection(cx))),
                    );
                if row["mode"] == "isolated" {
                    content =
                        content.child(button("connection-login", "브라우저에서 로그인").on_click(
                            cx.listener(|this, _, _, cx| {
                                this.request(
                                    "POST",
                                    format!(
                                        "/api/connections/{}/login",
                                        this.connection_setup.connection
                                    ),
                                    Value::Null,
                                    "connection-login",
                                    cx,
                                );
                            }),
                        ));
                } else {
                    content = content.child(caption(
                        "기존 계정의 로그인은 Codex에서 완료한 뒤 다시 확인하세요.",
                    ));
                }
                content =
                    content
                        .child(
                            button(
                                "connection-manage",
                                if state.manage {
                                    "계정 관리 ▲"
                                } else {
                                    "계정 관리 ▼"
                                },
                            )
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.connection_setup.manage = !this.connection_setup.manage;
                                cx.notify();
                            })),
                        )
                        .when(state.manage, |d| {
                            d.child(button("connection-other", "다른 계정 연결").on_click(
                                cx.listener(|this, _, _, cx| {
                                    this.connection_setup.connection.clear();
                                    this.connection_setup.isolated = true;
                                    cx.notify();
                                }),
                            ))
                            .child(
                                button("connection-delete", "연결 해제")
                                    .text_color(rgb(0xa33e36))
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.request(
                                            "DELETE",
                                            format!(
                                                "/api/connections/{}",
                                                this.connection_setup.connection
                                            ),
                                            Value::Null,
                                            "connection-delete",
                                            cx,
                                        );
                                    })),
                            )
                        });
            }
        } else if state.page == "targets" {
            content=content.child(div().text_lg().child("작업을 실행할 Codex 대화"))
                .child(caption("선택한 대화의 기존 맥락을 사용합니다. 새 대화는 읽기 전용 작업 공간으로 생성합니다."));
            for target in &state.targets {
                let id = text(target, "id");
                content = content
                    .child(
                        button(
                            SharedString::from(format!("connection-target-{id}")),
                            format!(
                                "{}{}",
                                if state.target == id { "● " } else { "" },
                                text(target, "title")
                            ),
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.connection_setup.target = id.clone();
                            cx.notify();
                        })),
                    )
                    .child(caption(text(target, "cwd")));
            }
            if state.targets.is_empty() {
                content = content.child(caption(
                    "연결할 대화가 없습니다. 새 대화를 만들 수 있습니다.",
                ));
            }
            if !state.cursor.is_empty() {
                content = content.child(
                    button("connection-more", "대화 더 불러오기")
                        .on_click(cx.listener(|this, _, _, cx| this.connection_targets(true, cx))),
                );
            }
            content = content.child(button("connection-new-target", "새 대화 만들기").on_click(
                cx.listener(|this, _, _, cx| {
                    this.request(
                        "POST",
                        format!(
                            "/api/connections/{}/targets",
                            this.connection_setup.connection
                        ),
                        Value::Null,
                        "connection-new-target",
                        cx,
                    );
                }),
            ));
            if let Some(agent) = agent {
                content = content.child(
                    primary_button(
                        "connection-bind",
                        format!("{}에게 연결", text(agent, "name")),
                    )
                    .when(state.target.is_empty(), |d| {
                        d.opacity(0.45).cursor_default().tab_stop(false)
                    })
                    .when(!state.target.is_empty(), |d| {
                        d.on_click(cx.listener(|this, _, _, cx| this.bind_connection_worker(cx)))
                    }),
                );
            } else {
                content = content.child(caption("연결할 작업자는 이전 단계에서 선택하세요."));
            }
        } else if state.page == "ready" {
            content = content
                .child(div().text_lg().child("작업자에게 대화를 연결했습니다"))
                .child(caption(
                    "계정과 실행 대상을 확인했습니다. 모델의 실제 응답은 첫 요청에서 확인합니다.",
                ))
                .child(
                    primary_button("connection-first-request", "첫 요청 작성").on_click(
                        cx.listener(|this, _, _, cx| {
                            this.connection_setup.open = false;
                            this.begin_worker_request(cx);
                        }),
                    ),
                );
        }
        div()
            .absolute()
            .inset_0()
            .occlude()
            .bg(rgba(0x18181b66))
            .flex()
            .items_center()
            .justify_center()
            .child(
                div()
                    .w(px(650.))
                    .max_w(relative(0.94))
                    .max_h(relative(0.90))
                    .p_5()
                    .rounded_lg()
                    .bg(rgb(0xffffff))
                    .flex()
                    .flex_col()
                    .gap_3()
                    .child(
                        div()
                            .flex()
                            .justify_between()
                            .items_center()
                            .child(div().text_lg().child("작업자 연결"))
                            .child(button("connection-close", "닫기 ×").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.connection_setup.open = false;
                                    cx.notify();
                                },
                            ))),
                    )
                    .child(
                        div()
                            .id("connection-scroll")
                            .overflow_y_scroll()
                            .track_scroll(&state.scroll)
                            .child(content),
                    )
                    .child(
                        div()
                            .p_2()
                            .bg(rgb(0xfafafa))
                            .child(caption(self.notice.clone())),
                    )
                    .when(state.page != "providers", |d| {
                        d.child(quiet_button("connection-back", "← 연결 방식으로").on_click(
                            cx.listener(|this, _, _, cx| {
                                this.connection_setup.page = "providers".into();
                                cx.notify();
                            }),
                        ))
                    }),
            )
            .when(self.pending, |d| {
                d.child(
                    div()
                        .absolute()
                        .inset_0()
                        .occlude()
                        .bg(rgba(0x18181b44))
                        .flex()
                        .items_center()
                        .justify_center()
                        .child(
                            div()
                                .p_4()
                                .rounded_md()
                                .bg(rgb(0xffffff))
                                .child("연결 확인 중…"),
                        ),
                )
            })
            .into_any_element()
    }
}
