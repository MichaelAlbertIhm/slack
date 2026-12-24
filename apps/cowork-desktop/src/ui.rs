//! Progressive disclosure shared by the workroom and conversation surfaces.
use super::*;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) enum Disclosure {
    #[default]
    None,
    App,
    Workspace,
    World,
    Worker,
    Composer,
    Conversation,
}

impl Disclosure {
    pub fn toggle(&mut self, next: Self) {
        *self = if *self == next { Self::None } else { next };
    }
}

#[derive(Default)]
pub(super) struct DraftBook {
    pub room: String,
    pub entries: HashMap<String, (conversation::Conversation, String)>,
}

impl DraftBook {
    pub fn acknowledge(&mut self, room: &str) {
        if let Some((chat, input)) = self.entries.get_mut(room) {
            acknowledge(chat, input);
        }
    }
    pub fn switch(
        &mut self,
        next: &str,
        chat: &mut conversation::Conversation,
        input: &mut String,
    ) {
        if self.room == next {
            return;
        }
        chat.public_review = None;
        if !self.room.is_empty() {
            self.entries.insert(
                self.room.clone(),
                (std::mem::take(chat), std::mem::take(input)),
            );
        }
        let (restored, line) = self.entries.remove(next).unwrap_or_default();
        *chat = restored;
        *input = line;
        self.room = next.to_owned();
    }
}

pub(super) fn acknowledge(chat: &mut conversation::Conversation, input: &mut String) {
    // Clear only the accepted draft, never edits made while the request was in flight.
    chat.sync.consumed();
    chat.signature.clear();
    chat.request_key.clear();
    if *input == chat.sent_text
        && chat
            .sent_attachment
            .is_none_or(|sent| sent == chat.attachment_change)
    {
        input.clear();
        chat.editor = None;
    }
    if chat.sent_attachment.take() == Some(chat.attachment_change) {
        chat.source_message.clear();
        chat.source_task.clear();
        chat.clear_history();
    }
}

pub(super) fn primary_button(
    id: impl Into<ElementId>,
    title: impl Into<SharedString>,
) -> Stateful<Div> {
    button_base(id, title)
        .bg(rgb(theme::current().primary))
        .text_color(rgb(0xffffff))
        .hover(|s| s.bg(rgb(theme::current().primary_hover)))
}

pub(super) fn quiet_button(
    id: impl Into<ElementId>,
    title: impl Into<SharedString>,
) -> Stateful<Div> {
    button(id, title)
        .bg(gpui::transparent_black())
        .border_color(gpui::transparent_black())
        .text_color(rgb(theme::current().muted))
        .px_2()
        .py_1()
        .text_size(px(12.))
}

impl Desktop {
    pub(super) fn room_list(&self, cx: &mut Context<Self>) -> Stateful<Div> {
        let current = self.room_id();
        let mut list = div()
            .id("workspace-list")
            .flex_1()
            .min_h_0()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .gap_1();
        for room in array(&self.catalog, "rooms") {
            let id = text(&room, "id");
            let selected = id == current;
            list = list.child(
                button(
                    SharedString::from(format!("workspace-{}", id)),
                    text(&room, "name"),
                )
                .w_full()
                .truncate()
                .flex_shrink_0()
                .border_color(gpui::transparent_black())
                .bg(gpui::transparent_black())
                .when(selected, |d| {
                    d.bg(rgb(theme::current().selected))
                        .when(theme::mantine(), |d| d.text_color(rgb(0x1971c2)))
                })
                .on_click(cx.listener(move |this, _, _, cx| {
                    if this.room_id() != id {
                        this.select_room(id.clone(), cx);
                    }
                })),
            );
        }
        list
    }
    pub(super) fn disclosure(
        &self,
        id: &'static str,
        title: impl Into<String>,
        group: Disclosure,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        button(
            id,
            format!(
                "{} {}",
                title.into(),
                if self.disclosure == group {
                    "▴"
                } else {
                    "▾"
                }
            ),
        )
        .when(self.disclosure == group, |d| d.bg(rgb(0xd8e7df)))
        .on_click(cx.listener(move |this, _, _, cx| {
            this.disclosure.toggle(group);
            cx.notify();
        }))
    }

    pub(super) fn restore_room_draft(&mut self, id: &str, cx: &mut Context<Self>) {
        if self.drafts.room == id {
            return;
        }
        self.autosave_drafts(true, cx);
        self.chat.editor = Some(self.composer.read(cx).snapshot());
        let mut input = self.composer.read(cx).value();
        self.drafts.switch(id, &mut self.chat, &mut input);
        let snapshot = self.chat.editor.take();
        self.composer.update(cx, |f, cx| {
            if let Some(snapshot) = snapshot {
                f.restore(snapshot, cx);
            } else {
                f.set(input, cx);
            }
        });
    }
    pub(super) fn select_room(&mut self, id: String, cx: &mut Context<Self>) {
        if self.composer.read(cx).is_composing()
            || (!self.drafts.room.is_empty() && !self.chat.sync.loaded)
        {
            self.notice = "현재 대화의 초안을 불러오는 중입니다. 잠시 후 이동하세요.".into();
            cx.notify();
            return;
        }
        self.restore_room_draft(&id, cx);
        self.attention_open = false;
        self.attention_task.clear();
        *self.selected.lock().unwrap() = id;
        self.room = None;
        self.selected_agent.clear();
        self.selected_task.clear();
        self.scene_page = 0;
        self.disclosure = Disclosure::None;
        self.refresh(cx);
    }

    pub(super) fn worker_actions(&self, cx: &mut Context<Self>) -> Div {
        let a = self.agent();
        let mut actions = div().flex().flex_col().gap_2().child(
            div()
                .flex()
                .gap_2()
                .child(
                    primary_button("worker-request", "작업 요청")
                        .on_click(cx.listener(|this, _, _, cx| this.begin_worker_request(cx))),
                )
                .child(panel_button(self.disclosure(
                    "worker-settings",
                    "작업자 설정",
                    Disclosure::Worker,
                    cx,
                ))),
        );
        if self.disclosure == Disclosure::Worker {
            let mut details = div().flex().flex_col().gap_2().child(
                panel_button(button("worker-profile", "프로필 · 스킬"))
                    .on_click(cx.listener(|this, _, _, cx| this.open("edit", cx))),
            );
            if a["owner_id"] == self.auth["me"]["id"] {
                details = details
                    .child(
                        panel_button(button("worker-connect", "계정 · 대화 연결"))
                            .on_click(cx.listener(|this, _, _, cx| this.open_connections(cx))),
                    )
                    .child(
                        panel_button(button("worker-look", "캐릭터 변경"))
                            .on_click(cx.listener(|this, _, _, cx| this.open("appearance", cx))),
                    );
            }
            for (id, title, operation) in [
                ("worker-drain", "수신 중지", "drain"),
                ("worker-ready", "수신 재개", "ready"),
            ] {
                details = details.child(panel_button(button(id, title)).on_click(cx.listener(
                    move |this, _, _, cx| {
                        this.request(
                            "POST",
                            format!(
                                "/api/rooms/{}/agents/{}/{operation}",
                                this.room_id(),
                                this.selected_agent
                            ),
                            Value::Null,
                            operation,
                            cx,
                        );
                    },
                )));
            }
            details = details.child(
                panel_button(button("worker-remove", "방에서 제외"))
                    .text_color(rgb(0xa33e36))
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.request(
                            "DELETE",
                            format!(
                                "/api/rooms/{}/members/agent/{}",
                                this.room_id(),
                                this.selected_agent
                            ),
                            Value::Null,
                            "remove",
                            cx,
                        );
                    })),
            );
            actions = actions.child(details);
        }
        actions
    }
}

#[cfg(test)]
mod tests {
    use super::{Disclosure, DraftBook, acknowledge};
    use crate::conversation;
    #[test]
    fn only_one_disclosure_is_open_and_same_trigger_closes_it() {
        let mut state = Disclosure::None;
        state.toggle(Disclosure::World);
        state.toggle(Disclosure::Worker);
        assert_eq!(state, Disclosure::Worker);
        state.toggle(Disclosure::Worker);
        assert_eq!(state, Disclosure::None);
    }
    #[test]
    fn switching_rooms_preserves_input_roles_and_request_semantics() {
        let mut book = DraftBook::default();
        let mut chat = conversation::Conversation::default();
        let mut input = String::new();
        book.switch("a", &mut chat, &mut input);
        chat.mode = true;
        chat.recipient = "worker-a".into();
        input = "조합 중인 다음 줄".into();
        book.switch("b", &mut chat, &mut input);
        assert!(input.is_empty());
        input = "다른 방의 초안".into();
        book.switch("a", &mut chat, &mut input);
        assert_eq!(input, "조합 중인 다음 줄");
        assert_eq!(chat.recipient, "worker-a");
        assert!(chat.mode);
        book.switch("a", &mut chat, &mut input);
        assert_eq!(input, "조합 중인 다음 줄");
        book.switch("b", &mut chat, &mut input);
        assert_eq!(input, "다른 방의 초안");
    }
    #[test]
    fn a_new_sentence_does_not_keep_the_last_attachment_unless_reselected() {
        let mut chat = conversation::Conversation::default();
        let data = serde_json::json!({"history_chat_id":"thread","history_version":"seen"});
        chat.restore_history(&data);
        let mut body = "next".to_string();
        chat.sent_text = "sent".into();
        acknowledge(&mut chat, &mut body);
        assert!(chat.has_reference()); // plain message
        chat.sent_attachment = Some(chat.attachment_change);
        chat.restore_history(&data);
        chat.sent_text = body.clone();
        acknowledge(&mut chat, &mut body);
        assert_eq!(body, "next");
        chat.sent_text = "sent".into();
        assert!(chat.has_reference()); // same item explicitly attached again
        chat.sent_attachment = Some(chat.attachment_change);
        acknowledge(&mut chat, &mut body);
        assert!(!chat.has_reference());
        assert_eq!(body, "next");
    }
    #[test]
    fn late_acceptance_only_clears_the_originating_room() {
        let mut book = DraftBook::default();
        let mut chat = conversation::Conversation::default();
        let mut input = String::new();
        book.switch("a", &mut chat, &mut input);
        input = "보낸 내용".into();
        chat.sent_text = input.clone();
        book.switch("b", &mut chat, &mut input);
        input = "아직 보내지 않은 내용".into();
        book.acknowledge("a");
        assert_eq!(input, "아직 보내지 않은 내용");
        book.switch("a", &mut chat, &mut input);
        assert!(input.is_empty());
        chat.sent_text = "기존 요청".into();
        input = "전송 뒤 추가 편집".into();
        acknowledge(&mut chat, &mut input);
        assert_eq!(input, "전송 뒤 추가 편집");
    }
}
