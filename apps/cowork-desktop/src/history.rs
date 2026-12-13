use super::*;
use std::collections::HashSet;

#[derive(Default)]
pub(super) struct History {
    pub open: bool,
    offered: bool,
    page: String,
    scan_id: String,
    seen_job: String,
    candidates: Value,
    preview: Value,
    project: Value,
    saved: Value,
    selected: HashSet<String>,
    group: String,
    provider: String,
    pending_draft: Option<Value>,
    checking: bool,
    scroll: ScrollHandle,
}

// Keep the private transcript out of the shared message and saved draft text.
fn attachment(saved: &Value) -> Option<Value> {
    let id = text(saved, "id");
    let version = text(saved, "history_version");
    let room = text(saved, "room_id");
    if id.is_empty() || version.is_empty() || room.is_empty() || text(saved, "reference").is_empty()
    {
        return None;
    }
    let tag = text(saved, "tag");
    let suffix = if tag.is_empty() {
        String::new()
    } else {
        format!(" #{tag}")
    };
    Some(json!({
        "room_id":room, "history_chat_id":id, "history_version":version,
        "label": format!("{} · {}{suffix}",text(saved,"provider"),compact(&text(saved,"title"),32))
    }))
}

fn compact(value: &str, length: usize) -> String {
    let mut value: String = value.chars().take(length).collect();
    if value.chars().count() == length {
        value.push('…');
    }
    value
}

fn matches_history(row: &Value, query: &str, provider: &str) -> bool {
    (provider.is_empty() || row["provider"] == provider)
        && [
            "title",
            "name",
            "path",
            "project_path",
            "project_name",
            "branch",
        ]
        .iter()
        .any(|key| {
            text(row, key)
                .to_lowercase()
                .contains(&query.to_lowercase())
        })
}

fn candidate_groups(rows: Vec<Value>, query: &str, provider: &str) -> Vec<(String, Vec<Value>)> {
    let mut groups = std::collections::BTreeMap::<String, Vec<Value>>::new();
    for row in rows
        .into_iter()
        .filter(|r| matches_history(r, query, provider))
    {
        let path = text(&row, "project_path").replace('\\', "/").to_lowercase();
        groups.entry(path).or_default().push(row);
    }
    groups.into_iter().collect()
}

impl Desktop {
    pub(super) fn history_smoke_step(&mut self, cx: &mut Context<Self>) {
        if self.pending {
            return;
        }
        match self.smoke_stage {
            52 if self.captured.contains(&52) => {
                self.local_api.open = false;
                self.open_history(cx);
                self.smoke_stage = 60;
            }
            60 if self.captured.contains(&60) => {
                self.scan_history("all", cx);
                self.smoke_stage = 61;
            }
            61 if self.history.page == "candidates"
                && !array(&self.history.candidates, "candidates").is_empty() =>
            {
                self.smoke_stage = 62;
                cx.notify();
            }
            62 if self.captured.contains(&62) => {
                let id = text(&array(&self.history.candidates, "candidates")[0], "id");
                self.history.group = text(
                    &array(&self.history.candidates, "candidates")[0],
                    "project_path",
                )
                .replace('\\', "/")
                .to_lowercase();
                self.history.selected.insert(id.clone());
                self.request(
                    "POST",
                    format!("/api/history/candidates/{id}/preview"),
                    Value::Null,
                    "history-start",
                    cx,
                );
                self.smoke_stage = 63;
            }
            63 if self.history.page == "preview" => {
                self.smoke_stage = 64;
                cx.notify();
            }
            64 if self.captured.contains(&64) => {
                self.import_history(cx);
                self.smoke_stage = 65;
            }
            65 if self.history.page == "library"
                && !array(&self.catalog["history"], "projects").is_empty() =>
            {
                self.smoke_stage = 66;
                cx.notify();
            }
            66 if self.captured.contains(&66) => {
                let id = text(&array(&self.catalog["history"], "projects")[0], "id");
                self.request(
                    "GET",
                    format!("/api/history/projects/{id}"),
                    Value::Null,
                    "history-project",
                    cx,
                );
                self.smoke_stage = 67;
            }
            67 if self.history.page == "project" => {
                self.smoke_stage = 68;
                cx.notify();
            }
            68 if self.captured.contains(&68) => {
                let id = text(&array(&self.history.project, "chats")[0], "id");
                self.request(
                    "GET",
                    format!("/api/history/chats/{id}"),
                    Value::Null,
                    "history-chat",
                    cx,
                );
                self.smoke_stage = 69;
            }
            69 if self.history.page == "chat" => {
                self.smoke_stage = 70;
                cx.notify();
            }
            70 if self.captured.contains(&70) => {
                self.composer.update(cx, |f, cx| f.set(String::new(), cx));
                self.history.page = "excerpt".into();
                self.history_draft(cx);
                self.smoke_stage = 79;
                self.trace.push(json!({"event":"history_import_open_and_context_draft","no_provider_send":true}));
            }
            79 if !self.history.open && self.history.pending_draft.is_none() => {
                self.smoke_stage = 71;
                cx.notify();
            }
            71 if self.captured.contains(&71) && std::env::args().any(|a| a == "--ui-smoke") => {
                self.trace
                    .push(json!({"event":"import_draft_is_task","mode":self.chat.mode}));
                let id = array(&self.catalog, "rooms")
                    .into_iter()
                    .find(|r| text(r, "name").contains("협업"))
                    .map(|r| text(&r, "id"))
                    .unwrap_or_default();
                self.select_room(id, cx);
                self.view = "scene".into();
                self.chat.mission_open = false;
                self.smoke_stage = 72;
            }
            72 if self.captured.contains(&72) => {
                self.disclosure = Disclosure::World;
                self.smoke_stage = 73;
                cx.notify();
            }
            73 if self.captured.contains(&73) => {
                self.selected_agent = self
                    .chat_members()
                    .first()
                    .map(|a| text(a, "id"))
                    .unwrap_or_default();
                self.disclosure = Disclosure::Worker;
                self.smoke_stage = 74;
                cx.notify();
            }
            74 if self.captured.contains(&74) => {
                self.disclosure = Disclosure::None;
                self.smoke_stage = 75;
                cx.notify();
            }
            75 if self.captured.contains(&75) => {
                self.view = "chat".into();
                self.chat.set_mode(true);
                self.chat.clear_history();
                self.disclosure = Disclosure::Composer;
                self.smoke_stage = 76;
                cx.notify();
            }
            76 if self.captured.contains(&76) => {
                self.disclosure = Disclosure::App;
                self.smoke_stage = 77;
                cx.notify();
            }
            77 if self.captured.contains(&77) => {
                self.disclosure = Disclosure::None;
                self.smoke_stage = 78;
                self.trace.push(json!({"event":"progressive_disclosure_rendered","surfaces":["world","worker","composer","app"]}));
                cx.notify();
            }
            _ => {}
        }
    }
    pub(super) fn open_history(&mut self, cx: &mut Context<Self>) {
        self.disclosure = Disclosure::None;
        self.modal.clear();
        self.local_api.open = false;
        self.connection_setup.open = false;
        self.history.open = true;
        self.history.checking = false;
        self.history.pending_draft = None;
        self.history.page = "welcome".into();
        self.history.scroll.scroll_to_top_of_item(0);
        cx.notify();
    }

    pub(super) fn sync_history(&mut self, cx: &mut Context<Self>) {
        if self.catalog.is_null() {
            return;
        }
        if !self.history.open || self.history.page != "excerpt" {
            self.history.pending_draft = None;
        }
        if self
            .history
            .pending_draft
            .as_ref()
            .is_some_and(|v| v["room_id"] == self.room_id())
            && self.chat.sync.loaded
            && self.drafts.room == self.room_id()
        {
            let saved = self.history.pending_draft.take().unwrap();
            if !self.conversation_text(cx).trim().is_empty()
                || self.chat.has_reference()
                || self.chat.sync.recovered.is_some()
                || !self.chat.sync.error.is_empty()
            {
                self.notice =
                    "기존 초안과 첨부를 먼저 확인하세요. 새 첨부는 적용되지 않았습니다.".into();
            } else {
                self.chat.set_mode(true);
                self.chat.restore_history(&saved);
                self.chat.history_label = text(&saved, "label");
                self.view = "chat".into();
                self.selected_task.clear();
                self.history.open = false;
                self.notice = "과거 대화를 첨부했습니다. 담당자와 요청 내용을 확인하세요.".into();
            }
            cx.notify();
        }
        if !self.history.offered {
            self.history.offered = true;
            if self.catalog["history"]["onboarding_complete"] == false
                && array(&self.catalog, "rooms").is_empty()
            {
                self.open_history(cx);
            }
        }
        let job = self.catalog["history"]["job"].clone();
        let id = text(&job, "id");
        if !id.is_empty()
            && job["status"] != "running"
            && self.history.seen_job != id
            && !self.pending
        {
            self.history.seen_job = id.clone();
            self.request(
                "GET",
                format!("/api/history/jobs/{id}?limit=500"),
                Value::Null,
                "history-job",
                cx,
            );
        }
    }

    pub(super) fn history_result(&mut self, kind: &str, value: &Value, cx: &mut Context<Self>) {
        self.notice = text(value, "message");
        match kind {
            "history-job" => {
                let result = &value["result"];
                self.notice = text(result, "message");
                if self.notice.is_empty() && value["status"] != "completed" {
                    self.notice = "기록 확인이 중단되었습니다. 완료된 가져오기는 보존되며 다시 탐색할 수 있습니다.".into();
                }
                if value["status"] == "completed" {
                    match value["kind"].as_str().unwrap_or("") {
                        "scan" => {
                            self.history.scan_id = text(value, "id");
                            self.history.candidates = result.clone();
                            self.history.selected.clear();
                            self.history.group.clear();
                            self.history.provider.clear();
                            self.set_field("history_search", String::new(), cx);
                            self.history.page = "candidates".into();
                        }
                        "preview" => {
                            self.history.preview = result.clone();
                            self.history.page = "preview".into();
                        }
                        "import" => {
                            self.history.selected.clear();
                            self.history.page = "library".into();
                        }
                        _ => {}
                    }
                }
            }
            "history-candidates" => self.history.candidates = value["result"].clone(),
            "history-project" => {
                self.history.project = value.clone();
                self.history.page = "project".into();
            }
            "history-check" => {
                if value["id"] != self.chat.history_chat_id || value["room_id"] != self.room_id() {
                    self.notice = "첨부가 현재 작업실과 일치하지 않습니다.".into();
                    return;
                }
                self.history.saved = value.clone();
                self.history.page = "excerpt".into();
                self.history.open = true;
                self.history.checking = true;
            }
            "history-chat" => {
                self.history.checking =
                    self.history.checking && value["id"] == self.chat.history_chat_id;
                self.history.saved = value.clone();
                self.history.page = "chat".into();
            }
            "history-complete" => {
                self.history.pending_draft = None;
                self.history.open = false;
                if array(&self.catalog, "rooms").is_empty() {
                    self.open("room", cx);
                }
            }
            _ => {}
        }
        self.history.scroll.scroll_to_top_of_item(0);
        cx.notify();
    }

    fn scan_history(&mut self, provider: &str, cx: &mut Context<Self>) {
        self.request(
            "POST",
            "/api/history/scan".into(),
            json!({"provider":provider}),
            "history-start",
            cx,
        );
    }

    fn import_history(&mut self, cx: &mut Context<Self>) {
        if self.history.selected.is_empty() {
            return;
        }
        self.request(
            "POST",
            "/api/history/import".into(),
            json!({"candidate_ids":self.history.selected}),
            "history-start",
            cx,
        );
    }

    pub(super) fn check_attachment(&mut self, cx: &mut Context<Self>) {
        let id = &self.chat.history_chat_id;
        if id.is_empty()
            || !id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        {
            self.notice = "기록을 찾을 수 없습니다. 참조를 해제하고 다시 선택하세요.".into();
            cx.notify();
            return;
        }
        self.request(
            "GET",
            format!("/api/history/chats/{id}"),
            Value::Null,
            "history-check",
            cx,
        );
    }

    fn history_draft(&mut self, cx: &mut Context<Self>) {
        let Some(saved) = attachment(&self.history.saved) else {
            self.notice =
                "발췌를 확인할 수 없습니다. 호스트를 업데이트한 후 다시 확인하세요.".into();
            cx.notify();
            return;
        };
        if (!self.drafts.room.is_empty() && !self.chat.sync.loaded)
            || self.composer.read(cx).is_composing()
            || self.pending
        {
            self.notice = "초안 복원 또는 입력 조합을 마친 뒤 다시 시도하세요.".into();
            cx.notify();
            return;
        }
        if self.history.checking {
            if saved["room_id"] == self.room_id()
                && saved["history_chat_id"] == self.chat.history_chat_id
                && self.chat.sync.recovered.is_none()
                && self.chat.sync.error.is_empty()
            {
                self.chat.restore_history(&saved);
                self.chat.history_label = text(&saved, "label");
                self.history.open = false;
                self.notice = "확인한 발췌를 적용했습니다.".into();
            } else {
                self.notice = "작업실 또는 초안이 바뀌었습니다. 기존 초안을 확인하세요.".into();
            }
            cx.notify();
            return;
        }
        self.history.pending_draft = Some(saved.clone());
        self.select_room(text(&saved, "room_id"), cx);
        self.sync_history(cx);
        self.refresh(cx);
    }

    pub(super) fn history_view(&self, cx: &mut Context<Self>) -> AnyElement {
        let state = &self.history;
        let job = &self.catalog["history"]["job"];
        let running = job["status"] == "running";
        let mut content = div().flex().flex_col().gap_3().text_size(px(14.));
        let query = self.field("history_search", cx);
        if running {
            let id = text(job, "id");
            content = content.child(
                div()
                    .p_3()
                    .rounded_lg()
                    .bg(rgb(0xe9f3ef))
                    .flex()
                    .justify_between()
                    .child(format!(
                        "기록 확인 중 · {}개 처리",
                        job["progress"].as_u64().unwrap_or(0)
                    ))
                    .child(button("history-cancel", "중단").on_click(cx.listener(
                        move |this, _, _, cx| {
                            this.request(
                                "POST",
                                format!("/api/history/jobs/{id}/cancel"),
                                Value::Null,
                                "history-cancel",
                                cx,
                            );
                        },
                    ))),
            );
        }
        if matches!(state.page.as_str(), "welcome" | "library" | "") {
            content = content.child(div().text_size(px(26.)).child("하던 일을 Dorka에서 이어가세요"))
                .child(caption("✓ Dorka 로그인 완료 · LLM 계정 연결과 기록 가져오기는 별도로 관리합니다."))
                .child(div().flex().flex_wrap().gap_2()
                    .child(primary_button("history-scan-all","이 PC의 프로젝트 찾기").on_click(cx.listener(|this,_,_,cx|this.scan_history("all",cx)))))
                .child(caption("이 PC의 .codex / .claude 기록을 읽습니다. 로그인·모델 호출 없이 원본을 보존합니다."))
                .child(caption(format!("로컬 API 연결 {}개 설정됨 · 설정 저장과 응답 확인은 별도입니다.",array(&self.catalog,"local_connections").len())))
                .child(div().mt_3().text_lg().child("가져온 프로젝트"));
            let projects = array(&self.catalog["history"], "projects");
            if projects.is_empty() {
                content = content.child(caption("아직 가져온 프로젝트가 없습니다. 위에서 기록을 찾아 선택하거나 빈 작업실로 시작하세요."));
            }
            if !projects.is_empty() {
                content =
                    content.child(self.field_view("history_search", "프로젝트 이름 · 경로 검색"));
            }
            for project in projects
                .into_iter()
                .filter(|p| matches_history(p, &query, ""))
            {
                let id = text(&project, "id");
                content = content
                    .child(
                        button(
                            SharedString::from(format!("history-project-{id}")),
                            format!(
                                "{} · 대화 {}개",
                                text(&project, "name"),
                                project["chat_count"]
                            ),
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.request(
                                "GET",
                                format!("/api/history/projects/{id}"),
                                Value::Null,
                                "history-project",
                                cx,
                            )
                        })),
                    )
                    .child(caption(compact(&text(&project, "path"), 110)));
            }
        } else if state.page == "candidates" {
            let result = &state.candidates;
            content = content
                .child(div().text_lg().child(format!(
                    "대화 후보 {}개 · {}개 선택",
                    result["total"],
                    state.selected.len()
                )))
                .child(caption(
                    "프로젝트 경로와 대화를 확인한 뒤 선택하세요. 한 번에 최대 30개를 가져옵니다.",
                ));
            if result["limited"] == true {
                content = content.child(caption(
                    "탐색 한도에 도달했습니다. 확인한 파일 중 최근 최대 500개를 표시합니다.",
                ));
            }
            if result["skipped_files"].as_u64().unwrap_or(0) > 0 {
                content = content.child(caption(format!(
                    "형식·경로·변경 상태로 {}개 파일 제외",
                    result["skipped_files"]
                )));
            }
            let candidates = array(result, "candidates");
            if candidates.is_empty() {
                content=content.child(caption("가져올 기록이 없습니다. 이 PC에서 해당 서비스로 만든 대화가 있는지 확인하세요."));
            }
            content = content
                .child(self.field_view("history_search", "프로젝트 · 경로 · 대화 제목 검색"))
                .child(
                    button(
                        "history-provider-filter",
                        format!(
                            "제공자 · {} ▾",
                            if state.provider.is_empty() {
                                "전체"
                            } else {
                                &state.provider
                            }
                        ),
                    )
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.history.provider = match this.history.provider.as_str() {
                            "" => "codex",
                            "codex" => "claude",
                            _ => "",
                        }
                        .into();
                        cx.notify();
                    })),
                );
            let groups = candidate_groups(candidates, &query, &state.provider);
            content = content.child(caption(format!(
                "검색 결과 {}개 프로젝트 · 선택 {}개 (필터 밖 선택 포함)",
                groups.len(),
                state.selected.len()
            )));
            for (group, rows) in groups {
                let expanded = state.group == group;
                let selected = rows
                    .iter()
                    .filter(|r| state.selected.contains(&text(r, "id")))
                    .count();
                let name = text(&rows[0], "project_name");
                let path = text(&rows[0], "project_path");
                let group_id = group.clone();
                content = content
                    .child(
                        button(
                            SharedString::from(format!("history-group-{group}")),
                            format!(
                                "{} {} · 대화 {}개 · 선택 {}개",
                                if expanded { "▾" } else { "▸" },
                                if name.is_empty() {
                                    "프로젝트 경로 없음"
                                } else {
                                    &name
                                },
                                rows.len(),
                                selected
                            ),
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.history.group = if this.history.group == group_id {
                                String::new()
                            } else {
                                group_id.clone()
                            };
                            cx.notify();
                        })),
                    )
                    .child(caption(compact(&path, 105)));
                if !expanded {
                    continue;
                }
                for candidate in rows {
                    let id = text(&candidate, "id");
                    let select = id.clone();
                    let preview = id.clone();
                    let checked = state.selected.contains(&id);
                    content = content.child(
                        div()
                            .p_3()
                            .rounded_lg()
                            .border_1()
                            .border_color(rgb(0xd8e4de))
                            .flex()
                            .flex_col()
                            .gap_1()
                            .child(caption(format!(
                                "{} · {}",
                                text(&candidate, "provider"),
                                compact(&text(&candidate, "branch"), 30)
                            )))
                            .child(compact(&text(&candidate, "title"), 90))
                            .child(
                                div()
                                    .flex()
                                    .gap_2()
                                    .child(
                                        button(
                                            SharedString::from(format!("history-select-{id}")),
                                            if checked {
                                                "✓ 선택됨"
                                            } else {
                                                "□ 선택"
                                            },
                                        )
                                        .on_click(
                                            cx.listener(move |this, _, _, cx| {
                                                if !this.history.selected.remove(&select)
                                                    && this.history.selected.len() < 30
                                                {
                                                    this.history.selected.insert(select.clone());
                                                }
                                                cx.notify();
                                            }),
                                        ),
                                    )
                                    .child(
                                        button(
                                            SharedString::from(format!("history-preview-{id}")),
                                            "미리보기",
                                        )
                                        .on_click(
                                            cx.listener(move |this, _, _, cx| {
                                                this.request(
                                                    "POST",
                                                    format!(
                                                        "/api/history/candidates/{preview}/preview"
                                                    ),
                                                    Value::Null,
                                                    "history-start",
                                                    cx,
                                                )
                                            }),
                                        ),
                                    ),
                            ),
                    );
                }
            }
            content =
                content.child(self.history_paging("candidates", &state.scan_id, result, 500, cx));
        } else if state.page == "project" {
            content = content
                .child(div().text_lg().child("프로젝트의 대화"))
                .child(caption(compact(&text(&state.project, "path"), 110)));
            for chat in array(&state.project, "chats") {
                let id = text(&chat, "id");
                content = content.child(
                    button(
                        SharedString::from(format!("history-chat-{id}")),
                        format!(
                            "{} · {}",
                            text(&chat, "provider"),
                            compact(&text(&chat, "title"), 75)
                        ),
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.request(
                            "GET",
                            format!("/api/history/chats/{id}"),
                            Value::Null,
                            "history-chat",
                            cx,
                        )
                    })),
                );
            }
            content = content.child(self.history_paging(
                "projects",
                &text(&state.project, "id"),
                &state.project,
                50,
                cx,
            ));
        } else if state.page == "excerpt" {
            let title = if state.checking
                && !self.chat.history_version.is_empty()
                && state.saved["history_version"] != self.chat.history_version
            {
                "첨부 내용 변경 · 새 발췌 확인"
            } else {
                "보낼 발췌"
            };
            content=content.child(div().text_lg().child(title))
                .child(caption("작업 요청 시 담당자와 지정한 검토자·모더레이터가 볼 수 있습니다. 응답에 일부 내용이 인용될 수 있습니다."))
                .child(div().p_3().rounded_lg().bg(rgb(0xf1f4f7)).whitespace_normal().child(text(&state.saved,"reference")));
        } else {
            let (data, title) = if state.page == "chat" {
                (&state.saved["body"], text(&state.saved, "title"))
            } else {
                (&state.preview, text(&state.preview["metadata"], "title"))
            };
            content = content
                .child(div().text_lg().child(compact(&title, 95)))
                .child(caption("기록 열람 · 실행 재개 아님"))
                .child(caption(format!(
                    "공개 메시지 {}개 확인 · 범위 밖 {}개 · 길이 생략 {}개",
                    data["visible_count"], data["omitted_messages"], data["truncated_messages"]
                )));
            if data["limited"] == true {
                content=content.child(caption("크기 제한 또는 기록 중인 마지막 줄로 일부 기록을 생략했습니다. 아래는 읽은 범위입니다."));
            }
            content=content.child(caption("도구 로그·내부 추론·이미지·첨부는 제외됩니다. 미리보기는 첫 메시지와 최근 일부만 표시합니다."));
            for (index, message) in array(data, "messages").iter().enumerate() {
                content = content.child(
                    div()
                        .id(("history-message", index))
                        .p_3()
                        .rounded_lg()
                        .bg(rgb(if message["role"] == "user" {
                            0xe9f3ef
                        } else {
                            0xf1f4f7
                        }))
                        .child(caption(if message["role"] == "user" {
                            "사용자"
                        } else {
                            "에이전트"
                        }))
                        .child(div().whitespace_normal().child(text(message, "text"))),
                );
            }
            if state.page == "chat" {
                content = content.child(self.history_paging(
                    "chats",
                    &text(&state.saved, "id"),
                    &state.saved,
                    40,
                    cx,
                ));
            }
        }
        let mut actions = div().flex().flex_wrap().gap_2();
        if matches!(state.page.as_str(), "candidates" | "preview") {
            actions = actions.child(
                button(
                    "history-import",
                    format!("선택 {}개 가져오기", state.selected.len()),
                )
                .when(state.selected.is_empty(), |d| {
                    d.opacity(0.45).cursor_default().tab_stop(false)
                })
                .when(!state.selected.is_empty(), |d| {
                    d.bg(rgb(0x176b55))
                        .text_color(rgb(0xffffff))
                        .on_click(cx.listener(|this, _, _, cx| this.import_history(cx)))
                }),
            );
            if state.page == "preview" {
                let id = text(&state.preview, "candidate_id");
                actions =
                    actions
                        .child(button("history-select-preview", "이 대화 선택").on_click(
                            cx.listener(move |this, _, _, cx| {
                                if this.history.selected.len() < 30 {
                                    this.history.selected.insert(id.clone());
                                }
                                this.history.page = "candidates".into();
                                cx.notify();
                            }),
                        ))
                        .child(
                            button("history-back-candidates", "후보로 돌아가기").on_click(
                                cx.listener(|this, _, _, cx| {
                                    this.history.page = "candidates".into();
                                    cx.notify();
                                }),
                            ),
                        );
            }
        }
        if state.page == "chat" {
            actions = actions.child(
                primary_button("history-excerpt", "보낼 발췌 확인").on_click(cx.listener(
                    |this, _, _, cx| {
                        this.history.page = "excerpt".into();
                        this.history.scroll.scroll_to_top_of_item(0);
                        cx.notify();
                    },
                )),
            );
        } else if state.page == "excerpt" {
            actions = actions.child(
                primary_button(
                    "history-draft",
                    if state.checking {
                        "확인한 발췌 적용"
                    } else {
                        "작업 요청에 첨부"
                    },
                )
                .on_click(cx.listener(|this, _, _, cx| this.history_draft(cx))),
            );
        }
        actions = actions.child(button("history-start-room", "닫고 작업실로").on_click(
            cx.listener(|this, _, _, cx| {
                this.request(
                    "POST",
                    "/api/history/onboarding/complete".into(),
                    Value::Null,
                    "history-complete",
                    cx,
                )
            }),
        ));
        div()
            .absolute()
            .inset_0()
            .occlude()
            .bg(rgba(0x18181b66))
            .p_5()
            .flex()
            .justify_center()
            .child(
                div()
                    .w_full()
                    .max_w(px(1000.))
                    .h_full()
                    .p_5()
                    .rounded_xl()
                    .bg(rgb(0xffffff))
                    .flex()
                    .flex_col()
                    .gap_3()
                    .child(
                        div()
                            .flex()
                            .justify_between()
                            .items_center()
                            .child(div().text_lg().child("프로젝트 · 대화 가져오기"))
                            .child(
                                div()
                                    .flex()
                                    .gap_2()
                                    .child(
                                        button(
                                            "history-home",
                                            if state.page == "excerpt" {
                                                "← 대화"
                                            } else if state.page == "chat" {
                                                "← 프로젝트"
                                            } else if state.page == "preview" {
                                                "← 대화 후보"
                                            } else {
                                                "← 보관함"
                                            },
                                        )
                                        .on_click(
                                            cx.listener(|this, _, _, cx| {
                                                this.history.page =
                                                    match this.history.page.as_str() {
                                                        "chat" => "project",
                                                        "excerpt" => "chat",
                                                        "preview" => "candidates",
                                                        _ => "library",
                                                    }
                                                    .into();
                                                cx.notify();
                                            }),
                                        ),
                                    )
                                    .child(button("history-close", "닫기 ×").on_click(
                                        cx.listener(|this, _, _, cx| {
                                            this.history.open = false;
                                            this.history.pending_draft = None;
                                            cx.notify();
                                        }),
                                    )),
                            ),
                    )
                    .child(
                        div()
                            .id("history-scroll")
                            .flex_1()
                            .min_h_0()
                            .overflow_y_scroll()
                            .track_scroll(&state.scroll)
                            .child(content),
                    )
                    .child(actions)
                    .child(caption(self.notice.clone())),
            )
            .when(self.pending, |d| {
                d.child(div().absolute().inset_0().occlude().bg(rgba(0x14272b44)))
            })
            .into_any_element()
    }

    fn history_paging(
        &self,
        kind: &str,
        id: &str,
        value: &Value,
        size: u64,
        cx: &mut Context<Self>,
    ) -> Div {
        let offset = value["offset"].as_u64().unwrap_or(0);
        let total = value["total"].as_u64().unwrap_or(0);
        let mut bar = div().flex().gap_2().child(caption(format!(
            "{} / {}",
            if total == 0 { 0 } else { offset + 1 },
            total
        )));
        for (label, next, show) in [
            ("이전", offset.saturating_sub(size), offset > 0),
            ("다음", offset + size, offset + size < total),
        ] {
            if show {
                let path = format!(
                    "/api/history/{}/{id}?offset={next}&limit={size}",
                    if kind == "candidates" { "jobs" } else { kind }
                );
                let mutation = match kind {
                    "candidates" => "history-candidates",
                    "projects" => "history-project",
                    _ => "history-chat",
                };
                bar = bar.child(
                    button(SharedString::from(format!("history-page-{label}")), label).on_click(
                        cx.listener(move |this, _, _, cx| {
                            this.request("GET", path.clone(), Value::Null, mutation, cx)
                        }),
                    ),
                );
            }
        }
        bar
    }
}

#[cfg(test)]
mod tests {
    use super::{candidate_groups, matches_history};
    use serde_json::json;
    #[test]
    fn five_hundred_chats_can_be_found_by_project_title_and_provider() {
        let rows=(0..500).map(|n|json!({"id":n.to_string(),"project_path":format!("C:/work/project-{}",n/10),
            "project_name":format!("project-{}",n/10),"title":format!("대화 {n}"),"provider":if n%2==0 {"codex"} else {"claude"}})).collect::<Vec<_>>();
        assert_eq!(candidate_groups(rows.clone(), "", "").len(), 50);
        let found = candidate_groups(rows.clone(), "대화 497", "claude");
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].1[0]["id"], "497");
        assert!(candidate_groups(rows, "대화 497", "codex").is_empty());
        assert!(matches_history(
            &json!({"path":"C:/MyProject"}),
            "MYPROJECT",
            ""
        ));
    }
}

#[cfg(test)]
mod attachment_tests {
    use super::attachment;
    use serde_json::{Value, json};
    #[test]
    fn attachment_is_a_pinned_pointer_without_the_private_transcript() {
        let mut saved = json!({"id":"chat","tag":"3333","room_id":"room","provider":"codex","title":"디자인 검토",
            "reference":"do not copy","context":"legacy text","history_version":"seen"});
        let pointer = attachment(&saved).unwrap();
        assert_eq!(
            pointer,
            json!({"history_chat_id":"chat","history_version":"seen","room_id":"room","label":"codex · 디자인 검토 #3333"})
        );
        saved["history_version"] = Value::Null;
        assert!(attachment(&saved).is_none());
    }
}
