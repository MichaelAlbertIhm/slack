//! Autosave uses its own queue receipts, without blocking editing or replaying task requests.
use super::*;

pub(super) struct Sync {
    pub loaded: bool,
    pub revision: u64,
    pub atomic: bool,
    mode_recipients: bool,
    pub submitting: bool,
    saved: Value,
    observed: Value,
    changed: Instant,
    inflight: Option<Value>,
    pub error: String,
    pub recovered: Option<Value>,
}
impl Default for Sync {
    fn default() -> Self {
        Self {
            loaded: false,
            revision: 0,
            atomic: false,
            mode_recipients: false,
            submitting: false,
            saved: Value::Null,
            observed: Value::Null,
            changed: Instant::now(),
            inflight: None,
            error: String::new(),
            recovered: None,
        }
    }
}
impl Sync {
    pub fn needs_web(&self) -> bool {
        web_options(&self.saved) || self.recovered.as_ref().is_some_and(web_options)
    }
    fn prepare(&mut self, content: &Value, force: bool) -> Option<Value> {
        if self.observed != *content {
            self.observed = content.clone();
            self.changed = Instant::now();
        }
        if !self.loaded
            || self.submitting
            || self.inflight.is_some()
            || !self.error.is_empty()
            || self.recovered.is_some()
            || self.saved == *content
            || (!force && self.changed.elapsed() < Duration::from_millis(500))
        {
            return None;
        }
        Some(content.clone())
    }
    pub fn settled(&self, content: &Value) -> bool {
        self.loaded
            && !self.submitting
            && self.saved == *content
            && self.inflight.is_none()
            && self.recovered.is_none()
    }
    pub fn send_revision(&self, current: &Value) -> Option<u64> {
        (self.atomic && self.revision > 0 && self.error.is_empty() && self.settled(current))
            .then_some(self.revision)
    }
    pub fn consumed(&mut self) {
        if !std::mem::take(&mut self.submitting) {
            return;
        }
        // The host increments the exact accepted revision once. A concurrent
        // newer save will be detected by the next snapshot or conditional PUT.
        self.revision += 1;
        for field in ["text", "source_task", "source_message", "history_chat_id"] {
            self.saved[field] = json!("");
        }
        if let Some(content) = self.saved.as_object_mut() {
            content.remove("history_version");
        }
        self.saved["selection_start"] = json!(0);
        self.saved["selection_end"] = json!(0);
        self.saved["reversed"] = json!(false);
        self.saved["scroll"] = json!(0.);
    }
    fn observe_remote(&mut self, incoming: &Value, current: &Value) {
        let revision = incoming["revision"].as_u64().unwrap_or(0);
        if revision <= self.revision
            || self.submitting
            || self.inflight.is_some()
            || self.recovered.is_some()
        {
            return;
        }
        self.revision = revision;
        self.saved = incoming["content"].clone();
        self.error.clear();
        if &self.saved != current {
            self.recovered = Some(self.saved.clone());
        }
    }
    fn accepted(&mut self, result: &Value) {
        if let Some(sent) = self.inflight.take() {
            self.saved = sent;
        }
        self.revision = result["revision"].as_u64().unwrap_or(self.revision);
        self.error.clear();
    }
}

pub(super) fn matches_receipt(reply: &Value, owner: &str, room: &str, id: &str) -> bool {
    !owner.is_empty()
        && !id.is_empty()
        && !room.is_empty()
        && reply["owner_id"] == owner
        && reply["room_id"] == room
        && reply["client_id"] == id
        && reply["kind"] == "collaborations"
        && ["id", "message_id", "task_id"]
            .iter()
            .all(|key| !text(&reply["receipt"], key).is_empty())
}

fn web_options(value: &Value) -> bool {
    value["files"].as_array().is_some_and(|files| !files.is_empty())
        || value["run_model"].is_object()
}

fn has_draft(value: &Value) -> bool {
    if web_options(value) {
        return true;
    }
    ["text", "history_chat_id", "source_message", "source_task"]
        .iter()
        .any(|key| !text(value, key).is_empty())
}

fn content(chat: &conversation::Conversation, mut editor: Value) -> Value {
    for (name, value) in [
        ("recipient", &chat.recipient),
        ("reviewer", &chat.reviewer),
        ("moderator", &chat.moderator),
        ("source_message", &chat.source_message),
        ("source_task", &chat.source_task),
        ("history_chat_id", &chat.history_chat_id),
    ] {
        editor[name] = json!(value);
    }
    if !chat.history_chat_id.is_empty() && !chat.history_version.is_empty() {
        editor["history_version"] = json!(chat.history_version);
    }
    // GPUI cannot select or consume web-only inputs. Retain the current
    // server revision's references, never resurrect IDs from an older backup.
    for field in ["files", "run_model", "files_for"] {
        if !chat.sync.saved[field].is_null() {
            editor[field] = chat.sync.saved[field].clone();
        }
    }
    if chat.sync.mode_recipients && (!chat.inactive_recipient.is_empty() || !chat.sync.saved["inactive_recipient"].is_null()) {
        editor["inactive_recipient"] = json!(chat.inactive_recipient);
    }
    editor["mode"] = json!(chat.mode);
    editor
}

pub(super) fn cached_content(chat: &conversation::Conversation, input: &str) -> Value {
    let editor = chat.editor.as_ref().map(editor::snapshot_value).unwrap_or_else(||
        json!({"text":input,"selection_start":input.len(),"selection_end":input.len(),"reversed":false,"scroll":0.}));
    content(chat, editor)
}

impl Desktop {
    pub(super) fn current_draft(&self, cx: &App) -> Value {
        content(&self.chat, self.composer.read(cx).draft_value())
    }
    pub(super) fn editor_smoke_step(&mut self, cx: &mut Context<Self>) {
        let restart = std::env::args().any(|a| a == "--draft-restart-smoke");
        if restart {
            if self.smoke_stage == 0 && self.chat.sync.loaded {
                let target = array(&self.catalog, "rooms")
                    .into_iter()
                    .find(|r| text(r, "name").contains("협업"));
                if let Some(target) = target {
                    if text(&target, "id") != self.room_id() {
                        self.select_room(text(&target, "id"), cx);
                        return;
                    }
                }
                let draft = self.current_draft(cx);
                let restored = text(&draft, "text") == editor::smoke_text()
                    && draft["mode"] == true
                    && draft["reversed"] == true
                    && draft["selection_start"] == json!("  첫 줄\n".len())
                    && !text(&draft, "recipient").is_empty();
                self.trace
                    .push(json!({"event":"draft_process_restart_restored","passed":restored}));
                self.view = "chat".into();
                self.smoke_stage = 86;
                cx.notify();
            } else if self.smoke_stage == 86 && self.captured.contains(&86) {
                self.close_requested = true;
            }
            return;
        }
        if !std::env::args().any(|a| a == "--editor-smoke") {
            return;
        }
        match self.smoke_stage {
            78 if self.captured.contains(&78) && self.chat.sync.loaded => {
                let result = self.composer.update(cx, |f, cx| f.smoke_editing(cx));
                self.chat.set_mode(true);
                self.chat.recipient = self
                    .chat_members()
                    .first()
                    .map(|a| text(a, "id"))
                    .unwrap_or_default();
                self.trace
                    .push(json!({"event":"multiline_editor_model","result":result}));
                self.smoke_stage = 80;
                cx.notify();
            }
            80 if self.captured.contains(&80) => {
                self.autosave_drafts(true, cx);
                self.smoke_stage = 82;
            }
            82 if self.drafts_settled(cx) => {
                self.trace
                    .push(json!({"event":"draft_sqlite_saved","revision":self.chat.sync.revision}));
                self.smoke_stage = 84;
                cx.notify();
            }
            84 if self.captured.contains(&84) => {
                self.close_requested = true;
            }
            _ => {}
        }
    }
    pub(super) fn load_draft(&mut self, saved: &Value, cx: &mut Context<Self>) {
        if saved.is_null() {
            return;
        }
        self.chat.sync.mode_recipients = saved["mode_recipients"] == true;
        let current = self.current_draft(cx);
        self.chat.sync.atomic = saved["consume_on_send"] == true;
        if self.chat.sync.loaded {
            self.chat.sync.observe_remote(saved, &current);
            return;
        }
        let reloading = self.chat.sync.revision > 0;
        self.chat.sync.loaded = true;
        self.chat.sync.revision = saved["revision"].as_u64().unwrap_or(0);
        self.chat.sync.saved = saved["content"].clone();
        if self.chat.sync.revision > 0
            && (reloading || has_draft(&saved["content"]))
            && has_draft(&current)
            && current != saved["content"]
        {
            self.chat.sync.recovered = Some(saved["content"].clone());
        } else if !has_draft(&current) && self.chat.sync.revision > 0 {
            self.apply_draft(&saved["content"], cx);
        }
    }
    fn apply_draft(&mut self, content: &Value, cx: &mut Context<Self>) {
        self.chat.mode = content["mode"] == true;
        self.chat.recipient = text(content, "recipient");
        self.chat.inactive_recipient = if self.chat.mode || !content["inactive_recipient"].is_null() {
            text(content, "inactive_recipient")
        } else {
            text(&content["run_model"], "agent_id")
        };
        self.chat.reviewer = text(content, "reviewer");
        self.chat.moderator = text(content, "moderator");
        self.chat.source_message = text(content, "source_message");
        self.chat.source_task = text(content, "source_task");
        self.chat.restore_history(content);
        self.composer
            .update(cx, |f, cx| f.restore_draft(content, cx));
    }
    pub(super) fn autosave_drafts(&mut self, force: bool, cx: &mut Context<Self>) {
        if self.auth["authenticated"] != true || !self.online {
            return;
        }
        if force && self.composer.read(cx).is_composing() {
            self.composer.update(cx, |f, cx| f.commit_composition(cx));
        }
        let owner = text(&self.auth["me"], "id");
        let current = self.current_draft(cx);
        let id = self.drafts.room.clone();
        let enqueue = |room: &str, sync: &mut Sync, content: Value| {
            if room.is_empty() {
                return;
            }
            if let Some(content) = sync.prepare(&content, force) {
                if self
                    .tx
                    .try_send(Command::Draft {
                        owner: owner.clone(),
                        room: room.into(),
                        body: json!({"owner_id":owner,"revision":sync.revision,"content":content}),
                    })
                    .is_ok()
                {
                    sync.inflight = Some(content);
                }
            }
        };
        if !self.composer.read(cx).is_composing() {
            enqueue(&id, &mut self.chat.sync, current);
        }
        for (room, (chat, input)) in &mut self.drafts.entries {
            let content = cached_content(chat, input);
            enqueue(room, &mut chat.sync, content);
        }
    }
    pub(super) fn draft_result(
        &mut self,
        owner: &str,
        room: &str,
        result: Result<Value, String>,
        cx: &mut Context<Self>,
    ) {
        if text(&self.auth["me"], "id") != owner {
            return;
        }
        let sync = if self.drafts.room == room {
            Some(&mut self.chat.sync)
        } else {
            self.drafts
                .entries
                .get_mut(room)
                .map(|(chat, _)| &mut chat.sync)
        };
        if let Some(sync) = sync {
            match result {
                Ok(value) => sync.accepted(&value),
                Err(error) => {
                    sync.inflight = None;
                    sync.error = error;
                }
            }
        }
        cx.notify();
    }
    pub(super) fn draft_errors(&self) -> bool {
        !self.chat.sync.error.is_empty()
            || self
                .drafts
                .entries
                .values()
                .any(|(chat, _)| !chat.sync.error.is_empty())
    }
    pub(super) fn drafts_settled(&self, cx: &App) -> bool {
        (self.drafts.room.is_empty() || self.chat.sync.settled(&self.current_draft(cx)))
            && self
                .drafts
                .entries
                .values()
                .all(|(chat, input)| chat.sync.settled(&cached_content(chat, input)))
    }
    pub(super) fn draft_status(&self, cx: &mut Context<Self>) -> Div {
        let sync = &self.chat.sync;
        if let Some(saved) = &sync.recovered {
            let saved = saved.clone();
            return div()
                .p_2()
                .bg(rgb(0xfff2d6))
                .flex()
                .flex_col()
                .gap_2()
                .child(caption(
                    "다른 화면에서 변경하거나 보낸 초안이 있습니다. 두 버전을 확인하세요.",
                ))
                .child(
                    div()
                        .flex()
                        .gap_2()
                        .child(
                            button("draft-recover", "다른 버전 보기").on_click(cx.listener(
                                move |this, _, _, cx| {
                                    // Keep the current draft available for a reversible swap.
                                    let current = this.current_draft(cx);
                                    this.apply_draft(&saved, cx);
                                    this.chat.sync.recovered = Some(current);
                                    cx.notify();
                                },
                            )),
                        )
                        .child(button("draft-keep", "현재 초안 사용").on_click(cx.listener(
                            |this, _, _, cx| {
                                this.chat.sync.recovered = None;
                                cx.notify();
                            },
                        ))),
                );
        }
        if !sync.error.is_empty() {
            return div()
                .p_2()
                .bg(rgb(0xfff2d6))
                .flex()
                .flex_col()
                .gap_2()
                .child(caption(format!("초안 저장 실패 · {}", sync.error)))
                .child(
                    button("draft-reload", "저장된 버전 확인").on_click(cx.listener(
                        |this, _, _, cx| {
                            this.chat.sync.loaded = false;
                            this.chat.sync.error.clear();
                            this.refresh(cx);
                        },
                    )),
                );
        }
        caption(if sync.needs_web() {
            "첨부 또는 요청 모델이 있습니다. 웹 작성창에서 확인하고 전송하세요."
        } else if !sync.loaded {
            "초안 불러오는 중…"
        } else if sync.settled(&self.current_draft(cx)) {
            "초안 저장됨"
        } else {
            "초안 저장 중…"
        })
    }
}

#[cfg(test)]
mod tests {
    use super::Sync;
    #[test]
    fn retain_web_inputs_without_restoring_spent_files() {
        let mut chat = super::conversation::Conversation::default();
        chat.sync.saved = json!({"files":[{"id":"uploaded"}],"run_model":{"model":"large"}});
        assert!(chat.sync.needs_web());
        for mode in [false, true] {
            chat.mode = mode;
            let cached = super::cached_content(&chat, "edited");
            assert_eq!(cached["files"][0]["id"], "uploaded");
            assert_eq!(cached["run_model"]["model"], "large");
        }
        chat.sync.recovered = Some(chat.sync.saved.take());
        assert!(chat.sync.needs_web());
        assert!(super::cached_content(&chat, "new").get("files").is_none());
        chat.sync.recovered = None;
        assert!(!chat.sync.needs_web());
    }
    #[test]
    fn switching_modes_never_uses_a_mention_as_the_worker() {
        let mut chat = super::conversation::Conversation::default();
        chat.recipient = "mention".into();
        chat.set_mode(true);
        assert_eq!(chat.recipient, "");
        chat.recipient = "worker".into();
        chat.set_mode(true);
        assert!(super::cached_content(&chat, "").get("inactive_recipient").is_none());
        chat.sync.mode_recipients = true;
        chat.set_mode(false);
        assert_eq!(chat.recipient, "mention");
        assert_eq!(super::cached_content(&chat, "")["inactive_recipient"], "worker");
        chat.set_mode(true);
        assert_eq!(chat.recipient, "worker");
        assert_eq!(super::cached_content(&chat, "")["inactive_recipient"], "mention");
    }
    #[test]
    fn mobile_attachment_round_trips_without_inserting_text() {
        let mut chat = super::conversation::Conversation::default();
        chat.restore_history(&json!({"history_chat_id":"private","history_version":"v1"}));
        let saved = super::cached_content(&chat, "");
        assert!(super::has_draft(&saved));
        assert_eq!(saved["text"], "");
        assert_eq!(saved["history_chat_id"], "private");
        assert_eq!(saved["history_version"], "v1");
        chat.clear_history();
        let clean = super::cached_content(&chat, "");
        assert!(!super::has_draft(&clean));
        assert!(clean.get("history_version").is_none());
    }
    use serde_json::json;
    #[test]
    fn pending_attachment_holds_only_its_save_and_cannot_skip_a_later_version() {
        let mut sync = Sync::default();
        let first = json!({"text":"original","recipient":"worker","history_chat_id":"private","history_version":"v1"});
        sync.loaded = true;
        sync.revision = 5;
        sync.saved = first.clone();
        assert_eq!(sync.send_revision(&first), None);
        sync.atomic = true;
        let next = json!({"text":"newer input"});
        assert_eq!(sync.send_revision(&next), None);
        assert_eq!(sync.send_revision(&first), Some(5));
        sync.submitting = true;
        assert!(sync.prepare(&next, true).is_none());
        sync.consumed();
        sync.consumed();
        assert_eq!(sync.revision, 6);
        assert_eq!(sync.saved["recipient"], "worker");
        assert_eq!(sync.saved["history_chat_id"], "");
        assert!(sync.saved.get("history_version").is_none());
        assert_eq!(sync.prepare(&next, true), Some(next.clone()));
        let other = json!({"text":"other tab"});
        sync.observe_remote(&json!({"revision":7,"content":other}), &next);
        assert_eq!(sync.recovered, Some(other));
        assert!(sync.prepare(&next, true).is_none());
        assert_eq!(sync.send_revision(&next), None);
    }
    #[test]
    fn desktop_receipts_must_match_owner_room_kind_and_key() {
        let receipt = json!({"owner_id":"a","room_id":"r","client_id":"key","kind":"collaborations",
            "receipt":{"id":"flow","message_id":"message","task_id":"task"}});
        assert!(super::matches_receipt(&receipt, "a", "r", "key"));
        for field in ["owner_id", "room_id", "kind", "client_id", "receipt"] {
            let mut wrong = receipt.clone();
            wrong[field] = serde_json::Value::Null;
            assert!(!super::matches_receipt(&wrong, "a", "r", "key"));
        }
    }
    #[test]
    fn save_receipt_does_not_accept_newer_unsent_edits() {
        let mut sync = Sync::default();
        sync.loaded = true;
        let first = json!({"text":"first"});
        let next = json!({"text":"new edit"});
        sync.inflight = sync.prepare(&first, true);
        assert!(sync.prepare(&next, true).is_none());
        sync.accepted(&json!({"revision":1}));
        assert!(!sync.settled(&next));
        assert_eq!(sync.prepare(&next, true), Some(next));
    }
    #[test]
    fn conflicts_and_unloaded_drafts_are_never_blindly_saved() {
        let mut sync = Sync::default();
        let data = json!({"text":"draft"});
        assert!(sync.prepare(&data, true).is_none());
        sync.loaded = true;
        sync.recovered = Some(json!({"text":"remote"}));
        assert!(sync.prepare(&data, true).is_none());
        sync.recovered = None;
        sync.error = "conflict".into();
        assert!(sync.prepare(&data, true).is_none());
    }
}
