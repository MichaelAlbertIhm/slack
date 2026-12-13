use super::*;

#[derive(Clone, Default)]
pub(super) struct Settings {
    pub open: bool,
    options: bool,
    id: String,
    revision: u64,
    secret: String,
    clear_key: bool,
    has_key: bool,
    models: Vec<String>,
    discovered: Vec<String>,
    selected: String,
    scroll: ScrollHandle,
    seen_check: String,
    reset_confirm: bool,
}

#[derive(Clone)]
pub(super) struct Draft {
    state: Settings,
    name: String,
    url: String,
    model_input: String,
}

impl Desktop {
    pub(super) fn local_api_draft_smoke(&mut self, cx: &mut Context<Self>) -> Value {
        let row = array(&self.catalog, "local_connections")
            .first()
            .cloned()
            .unwrap();
        self.choose_local_api(Some(&row), cx);
        self.set_field("api_name", "보존할 연결 이름".into(), cx);
        self.set_field("api_url", "http://127.0.0.1:23456/v1".into(), cx);
        self.set_field("api_model", "작성 중인 모델 ID".into(), cx);
        self.local_api.secret = "fixture-unsaved-secret".into();
        self.local_api.selected = "example/local-model".into();
        let revision = self.local_api.revision;
        self.new_local_api(cx);
        self.set_field("api_name", "새 연결의 초안".into(), cx);
        self.choose_local_api(Some(&row), cx);
        let restored = self.field("api_name", cx) == "보존할 연결 이름"
            && self.field("api_url", cx) == "http://127.0.0.1:23456/v1"
            && self.field("api_model", cx) == "작성 중인 모델 ID"
            && self.local_api.secret == "fixture-unsaved-secret"
            && self.local_api.selected == "example/local-model"
            && self.local_api.revision == revision;
        self.local_api.open = false;
        self.open_local_api(cx);
        let reopened = self.local_api.secret == "fixture-unsaved-secret";
        self.new_local_api(cx);
        let new_restored = self.field("api_name", cx) == "새 연결의 초안";
        self.choose_local_api(Some(&row), cx);
        self.local_api.options = true;
        json!({"existing_restored":restored,"new_restored":new_restored,"reopened":reopened,"dirty":self.local_api_dirty(cx)})
    }
    pub(super) fn open_local_api(&mut self, cx: &mut Context<Self>) {
        self.disclosure = Disclosure::None;
        if self.field("api_name", cx).is_empty() {
            self.new_local_api(cx);
        } else {
            self.local_api.open = true;
            cx.notify();
        }
    }
    fn new_local_api(&mut self, cx: &mut Context<Self>) {
        self.choose_local_api(None, cx);
    }
    fn stash_local_api(&mut self, cx: &App) {
        if self.field("api_name", cx).is_empty() && self.local_api.id.is_empty() {
            return;
        }
        self.api_drafts.insert(
            self.local_api.id.clone(),
            Draft {
                state: self.local_api.clone(),
                name: self.field("api_name", cx),
                url: self.field("api_url", cx),
                model_input: self.field("api_model", cx),
            },
        );
    }
    fn choose_local_api(&mut self, row: Option<&Value>, cx: &mut Context<Self>) {
        let id = row.map(|r| text(r, "id")).unwrap_or_default();
        self.stash_local_api(cx);
        if let Some(draft) = self.api_drafts.remove(&id) {
            self.local_api = draft.state;
            self.local_api.open = true;
            self.local_api.reset_confirm = false;
            self.set_field("api_name", draft.name, cx);
            self.set_field("api_url", draft.url, cx);
            self.set_field("api_model", draft.model_input, cx);
        } else {
            self.load_local_api(row, cx);
        }
        cx.notify();
    }
    fn load_local_api(&mut self, row: Option<&Value>, cx: &mut Context<Self>) {
        self.local_api = Settings {
            open: true,
            ..Default::default()
        };
        if let Some(row) = row {
            self.local_api.id = text(row, "id");
            self.local_api.revision = row["revision"].as_u64().unwrap_or(0);
            self.local_api.has_key = row["has_key"].as_i64().unwrap_or(0) > 0;
            self.local_api.models = array(row, "models")
                .iter()
                .filter_map(|m| m.as_str().map(str::to_owned))
                .collect();
            self.local_api.selected = self.local_api.models.first().cloned().unwrap_or_default();
            self.set_field("api_name", text(row, "name"), cx);
            self.set_field("api_url", text(row, "base_url"), cx);
        } else {
            self.set_field("api_name", "로컬 LLM".into(), cx);
            self.set_field("api_url", "http://127.0.0.1:1234/v1".into(), cx);
        }
        self.set_field("api_model", String::new(), cx);
        cx.notify();
    }
    fn local_api_dirty(&self, cx: &App) -> bool {
        let Some(saved) = array(&self.catalog, "local_connections")
            .into_iter()
            .find(|r| r["id"] == self.local_api.id)
        else {
            return true;
        };
        !self.local_api.secret.is_empty()
            || self.local_api.clear_key
            || !self.field("api_model", cx).is_empty()
            || self.field("api_name", cx).trim() != text(&saved, "name")
            || self.field("api_url", cx).trim().trim_end_matches('/') != text(&saved, "base_url")
            || json!(self.local_api.models) != saved["models"]
    }

    pub(super) fn save_local_api(&mut self, cx: &mut Context<Self>) {
        let model = self.field("api_model", cx).trim().to_owned();
        if !model.is_empty() {
            if !self.local_api.models.contains(&model) {
                self.local_api.models.push(model.clone());
            }
            self.local_api.selected = model;
            self.set_field("api_model", String::new(), cx);
        }
        let id = self.local_api.id.clone();
        self.request(
            if id.is_empty() { "POST" } else { "PUT" },
            if id.is_empty() {
                "/api/local-api".into()
            } else {
                format!("/api/local-api/{id}")
            },
            json!({"name":self.field("api_name",cx),"base_url":self.field("api_url",cx),
                        "api_key":self.local_api.secret,"clear_key":self.local_api.clear_key,
                        "models":self.local_api.models,"revision":self.local_api.revision}),
            "api-save",
            cx,
        );
    }

    pub(super) fn local_api_result(&mut self, kind: &str, v: &Value, cx: &mut Context<Self>) {
        if kind == "api-save" {
            self.api_drafts.remove(&self.local_api.id);
            self.local_api.id = text(v, "id");
            self.local_api.revision += 1;
            self.local_api.has_key = !self.local_api.clear_key
                && (self.local_api.has_key || !self.local_api.secret.is_empty());
            self.local_api.secret.clear();
            self.local_api.clear_key = false;
        } else if kind == "api-delete" {
            self.api_drafts.remove(&self.local_api.id);
            self.local_api = Settings::default();
            self.set_field("api_name", String::new(), cx);
            self.choose_local_api(None, cx);
        } else if kind == "api-bind" {
            if !self.room_id().is_empty()
                && !self
                    .chat_members()
                    .iter()
                    .any(|a| a["id"] == self.selected_agent)
            {
                self.add_member(self.selected_agent.clone(), cx);
            }
            self.local_api.open = false;
            self.begin_worker_request(cx);
        }
        self.notice = if kind == "api-unbind" {
            "작업자의 모델 연결을 해제했습니다.".into()
        } else if kind == "api-bind" {
            "작업자에게 모델을 연결했습니다.".into()
        } else {
            text(v, "message")
        };
        cx.notify();
    }

    pub(super) fn sync_local_api_check(&mut self) {
        if !self.local_api.open {
            return;
        }
        let Some(row) = array(&self.catalog, "local_connections")
            .into_iter()
            .find(|r| r["id"] == self.local_api.id)
        else {
            return;
        };
        let check = &row["check"];
        let id = text(check, "id");
        if id.is_empty() || id == self.local_api.seen_check {
            return;
        }
        if check["status"] == "running" {
            self.notice = "연결 확인 중… 다른 작업을 계속할 수 있습니다.".into();
            return;
        }
        self.local_api.seen_check = id;
        if check["current"] == true && check["status"] == "completed" && check["kind"] == "models" {
            self.local_api.discovered = array(&check["result"], "models")
                .iter()
                .filter_map(|m| m.as_str().map(str::to_owned))
                .collect();
        }
        self.notice = text(&check["result"], "message");
    }

    pub(super) fn local_api_smoke(&mut self, cx: &mut Context<Self>) {
        self.open_local_api(cx);
        self.set_field("api_name", "테스트 연결 · 서버 미지정".into(), cx);
        self.local_api.models = vec!["example/local-model".into()];
        self.local_api.selected = "example/local-model".into();
        self.local_api.secret = "isolated-fixture-key".into();
    }

    pub(super) fn local_api_view(&self, cx: &mut Context<Self>) -> AnyElement {
        let state = &self.local_api;
        let dirty = self.local_api_dirty(cx);
        let mut saved = div().flex().flex_wrap().gap_2();
        for row in array(&self.catalog, "local_connections") {
            if matches!(text(&row, "api_kind").as_str(), "anthropic" | "gemini") {
                saved = saved.child(caption(format!("{} · 외부 API 관리 및 요금 확인은 웹에서", text(&row, "name"))));
                continue;
            }
            let cid = text(&row, "id");
            saved = saved.child(
                button(
                    SharedString::from(format!("api-{cid}")),
                    format!(
                        "{} · {}",
                        text(&row, "name"),
                        if row["check"]["current"] == true
                            && row["check"]["kind"] == "test"
                            && row["check"]["status"] == "completed"
                        {
                            "응답 확인"
                        } else if row["check"]["status"] == "running" {
                            "확인 중"
                        } else {
                            "설정됨"
                        }
                    ),
                )
                .when(state.id == cid, |d| d.bg(rgb(0xe4e4e7)))
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.choose_local_api(Some(&row), cx);
                })),
            );
        }
        saved = saved.child(
            button("api-new", "+ 새 연결")
                .on_click(cx.listener(|this, _, _, cx| this.new_local_api(cx))),
        );
        let mut content = div()
            .flex()
            .flex_col()
            .gap_3()
            .child(saved)
            .child(caption(if dirty {"편집 중 · 연결을 바꾸거나 닫아도 이 실행 중 입력을 보존합니다. 저장 전 설정은 테스트에 사용하지 않습니다."} else {"저장된 설정 · 응답 확인은 별도로 진행합니다."}))
            .child(self.field_view("api_name", "연결 이름"))
            .child(self.field_view("api_url", "API 기본 URL · /v1 포함"));
        let key_label = if state.clear_key {
            "키 없음으로 저장"
        } else if !state.secret.is_empty() {
            "● 새 키 입력됨"
        } else if state.has_key {
            "● 저장된 키 유지"
        } else {
            "○ 키 없음"
        };
        content = content.child(
            div()
                .flex()
                .flex_wrap()
                .gap_2()
                .items_center()
                .child(key_label)
                .child(button("api-key-paste", "키 붙여넣기").on_click(cx.listener(
                    |this, _, _, cx| {
                        if let Some(value) = cx.read_from_clipboard().and_then(|c| c.text()) {
                            if value.trim().len() <= 4096 {
                                this.local_api.secret = value.trim().to_owned();
                                this.local_api.clear_key = false;
                                cx.notify();
                            }
                        }
                    },
                )))
                .child(button("api-key-clear", "키 없음").on_click(cx.listener(
                    |this, _, _, cx| {
                        this.local_api.secret.clear();
                        this.local_api.clear_key = true;
                        cx.notify();
                    },
                ))),
        );
        let mut models = div().flex().flex_wrap().gap_2();
        let mut all = state.models.clone();
        for id in &state.discovered {
            if !all.contains(id) {
                all.push(id.clone());
            }
        }
        for (index, model) in all.into_iter().enumerate() {
            let registered = state.models.contains(&model);
            let selected = state.selected == model;
            let remove = model.clone();
            models = models.child(
                div()
                    .flex()
                    .gap_1()
                    .child(
                        button(
                            SharedString::from(format!("api-model-{index}")),
                            format!(
                                "{} {}",
                                if selected {
                                    "●"
                                } else if registered {
                                    "✓"
                                } else {
                                    "+"
                                },
                                model
                            ),
                        )
                        .when(selected, |d| d.bg(rgb(0xe4e4e7)))
                        .on_click(cx.listener(move |this, _, _, cx| {
                            if !this.local_api.models.contains(&model) {
                                this.local_api.models.push(model.clone());
                            }
                            this.local_api.selected = model.clone();
                            cx.notify();
                        })),
                    )
                    .when(registered && state.options, |d| {
                        d.child(
                            button(SharedString::from(format!("api-model-remove-{index}")), "×")
                                .on_click(cx.listener(move |this, _, _, cx| {
                                    this.local_api.models.retain(|m| m != &remove);
                                    if this.local_api.selected == remove {
                                        this.local_api.selected.clear();
                                    }
                                    cx.notify();
                                })),
                        )
                    }),
            );
        }
        content = content
            .child(
                div()
                    .flex()
                    .flex_wrap()
                    .gap_2()
                    .child(
                        (if dirty || state.id.is_empty() {
                            primary_button("api-save", "설정 저장")
                        } else {
                            quiet_button("api-save", "설정 저장")
                        })
                        .on_click(cx.listener(|this, _, _, cx| {
                            this.save_local_api(cx);
                        })),
                    )
                    .child(
                        button(
                            "api-options",
                            if state.options {
                                "연결 관리 ▴"
                            } else {
                                "연결 관리 ▾"
                            },
                        )
                        .on_click(cx.listener(|this, _, _, cx| {
                            this.local_api.options = !this.local_api.options;
                            cx.notify();
                        })),
                    )
                    .when(!state.id.is_empty() && state.options && !dirty, |d| {
                        d.child(button("api-discover", "모델 조회 ↻").on_click(cx.listener(
                            |this, _, _, cx| {
                                this.request(
                                    "POST",
                                    format!("/api/local-api/{}/models", this.local_api.id),
                                    json!({}),
                                    "api-models",
                                    cx,
                                )
                            },
                        )))
                    }),
            )
            .child(caption("모델을 선택하거나 직접 등록한 뒤 저장하세요."))
            .child(models)
            .child(
                div()
                    .flex()
                    .gap_2()
                    .items_center()
                    .child(
                        div()
                            .flex_1()
                            .child(self.field_view("api_model", "모델 ID 직접 입력")),
                    )
                    .child(button("api-add-model", "+ 등록").on_click(cx.listener(
                        |this, _, _, cx| {
                            let model = this.field("api_model", cx).trim().to_owned();
                            if !model.is_empty() && !this.local_api.models.contains(&model) {
                                this.local_api.models.push(model.clone());
                                this.local_api.selected = model;
                                this.set_field("api_model", String::new(), cx);
                                cx.notify();
                            }
                        },
                    ))),
            );
        let can_bind =
            !self.selected_agent.is_empty() && self.agent()["owner_id"] == self.auth["me"]["id"];
        if !state.id.is_empty() && !dirty && !state.selected.is_empty() && can_bind {
            content=content.child(primary_button("api-bind",format!("{}에게 연결",text(&self.agent(),"name")))
                .on_click(cx.listener(|this,_,_,cx|this.request("PUT",format!("/api/agents/{}/binding",this.selected_agent),
                    json!({"provider":"local_api","connection_id":this.local_api.id,"model":this.local_api.selected,"revision":this.agent()["revision"]}),"api-bind",cx))));
        }
        if !state.id.is_empty() && state.options && !dirty {
            content =
                content.child(
                    div()
                        .flex()
                        .flex_wrap()
                        .gap_2()
                        .child(button("api-test", "응답 테스트").on_click(cx.listener(
                            |this, _, _, cx| {
                                this.request(
                                    "POST",
                                    format!("/api/local-api/{}/test", this.local_api.id),
                                    json!({"model":this.local_api.selected}),
                                    "api-test",
                                    cx,
                                );
                            },
                        )))
                        .when(
                            can_bind
                                && self.agent()["binding"]["provider"] == "local_api"
                                && self.agent()["binding"]["connection_id"] == state.id,
                            |d| {
                                d.child(button("api-unbind", "작업자 연결 해제").on_click(
                                    cx.listener(|this, _, _, cx| {
                                        this.request(
                                        "PUT",
                                        format!("/api/agents/{}/binding", this.selected_agent),
                                        json!({"provider":"","revision":this.agent()["revision"]}),
                                        "api-unbind",
                                        cx,
                                    )
                                    }),
                                ))
                            },
                        )
                        .child(
                            button("api-delete", "연결 삭제")
                                .text_color(rgb(0xa33e36))
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.request(
                                        "DELETE",
                                        format!("/api/local-api/{}", this.local_api.id),
                                        json!({}),
                                        "api-delete",
                                        cx,
                                    );
                                })),
                        ),
                );
        }
        if state.options && dirty {
            content = content.child(
                quiet_button("api-reset", "저장된 값으로 되돌리기…").on_click(cx.listener(
                    |this, _, _, cx| {
                        this.local_api.reset_confirm = true;
                        cx.notify();
                    },
                )),
            );
        }
        if state.reset_confirm {
            content =
                content.child(
                    div()
                        .p_3()
                        .bg(rgb(0xfff2d6))
                        .flex()
                        .flex_col()
                        .gap_2()
                        .child("현재 연결의 미저장 입력과 새 키를 버릴까요?")
                        .child(
                            div()
                                .flex()
                                .gap_2()
                                .child(button("api-reset-cancel", "계속 편집").on_click(
                                    cx.listener(|this, _, _, cx| {
                                        this.local_api.reset_confirm = false;
                                        cx.notify();
                                    }),
                                ))
                                .child(
                                    button("api-reset-confirm", "입력 버리고 복원")
                                        .text_color(rgb(0xa33e36))
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            this.api_drafts.remove(&this.local_api.id);
                                            let row = array(&this.catalog, "local_connections")
                                                .into_iter()
                                                .find(|r| r["id"] == this.local_api.id);
                                            this.load_local_api(row.as_ref(), cx);
                                        })),
                                ),
                        ),
                );
        }
        content = content
            .child(caption(
                "텍스트 응답용 · 도구 실행 없음 · 선택한 서버로 요청 전송",
            ))
            .child(div().p_2().bg(rgb(0xececee)).child(self.notice.clone()));
        div()
            .absolute()
            .inset_0()
            .bg(rgba(0x18181b66))
            .flex()
            .items_center()
            .justify_center()
            .child(
                div()
                    .w(px(660.))
                    .max_w_full()
                    .max_h(relative(0.92))
                    .p_4()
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
                            .child(div().text_lg().child("로컬 API 연결"))
                            .child(button("api-close", "닫기 ×").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.local_api.open = false;
                                    cx.notify();
                                },
                            ))),
                    )
                    .child(
                        div()
                            .id("api-scroll")
                            .overflow_y_scroll()
                            .track_scroll(&state.scroll)
                            .child(content),
                    ),
            )
            .when(self.pending, |d| {
                d.child(
                    div()
                        .absolute()
                        .inset_0()
                        .occlude()
                        .bg(rgba(0x18181b66))
                        .flex()
                        .items_center()
                        .justify_center()
                        .child(div().p_4().bg(rgb(0xffffff)).child("연결 처리 중…")),
                )
            })
            .into_any_element()
    }
}
