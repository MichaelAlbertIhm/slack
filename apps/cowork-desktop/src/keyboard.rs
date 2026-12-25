//! Native focus navigation; keyboard activation uses GPUI's standard click event path.
use super::*;

pub(super) struct Navigation {
    pub root: FocusHandle,
    pub scope: FocusHandle,
    pub menu: FocusHandle,
    surface: String,
    previous: Option<FocusHandle>,
}
impl Navigation {
    pub fn new(cx: &mut App) -> Self {
        Self {
            root: cx.focus_handle(),
            scope: cx.focus_handle(),
            menu: cx.focus_handle().tab_stop(true),
            surface: String::new(),
            previous: None,
        }
    }
}
fn advance(window: &mut Window, cx: &App, scope: Option<&FocusHandle>, reverse: bool) {
    for _ in 0..2048 {
        if reverse {
            window.focus_prev();
        } else {
            window.focus_next();
        }
        if scope.is_none_or(|s| s.contains_focused(window, cx)) {
            return;
        }
    }
    if let Some(scope) = scope {
        window.focus(scope);
    }
}
fn stroke(window: &mut Window, cx: &mut App, key: &str) {
    let key = Keystroke::parse(key).unwrap();
    window.dispatch_keystroke(key.clone(), cx);
    window.dispatch_event(PlatformInput::KeyUp(KeyUpEvent { keystroke: key }), cx);
}
fn queue_keys(window: &mut Window, keys: Vec<&'static str>) {
    window.on_next_frame(move |window, cx| {
        for key in keys {
            stroke(window, cx, key);
        }
    });
}
impl Desktop {
    pub(super) fn keyboard_capture_ready(&self, cx: &App) -> bool {
        if !std::env::args().any(|a| a == "--keyboard-smoke") {
            return true;
        }
        match self.smoke_stage {
            121 => self.disclosure == Disclosure::App,
            122 => self.connection_setup.open,
            123 => !self.connection_setup.open,
            125 => self.field("name", cx) == "x",
            126 => self.modal.is_empty(),
            128 | 130 => self.conversation_text(cx) == "alpha\nb",
            129 => self.conversation_text(cx) != "alpha\nb",
            131 => !self.pending && self.conversation_text(cx).is_empty(),
            _ => true,
        }
    }
    pub(super) fn keyboard_smoke_frame(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if !std::env::args().any(|a| a == "--keyboard-smoke")
            || !self.online
            || !self.chat.sync.loaded
        {
            return;
        }
        match self.smoke_stage {
            0 => {
                self.view = "chat".into();
                self.chat.set_mode(false);
                window.focus(&self.keyboard.menu);
                self.smoke_stage = 120;
            }
            120 if self.captured.contains(&120) => {
                queue_keys(window, vec!["space"]);
                self.smoke_stage = 121;
            }
            121 if self.disclosure == Disclosure::App && self.captured.contains(&121) => {
                queue_keys(window, vec!["enter"]);
                self.smoke_stage = 122;
            }
            122 if self.connection_setup.open && self.captured.contains(&122) => {
                queue_keys(window, vec!["escape"]);
                self.smoke_stage = 123;
            }
            123 if !self.connection_setup.open && self.captured.contains(&123) => {
                self.trace.push(json!({"event":"keyboard_menu_connection_escape","returned":self.keyboard.menu.is_focused(window)}));
                self.open("room", cx);
                self.smoke_stage = 124;
            }
            124 if self.captured.contains(&124) => {
                queue_keys(window, vec!["ctrl-a", "x"]);
                self.smoke_stage = 125;
            }
            125 if self.field("name", cx) == "x" && self.captured.contains(&125) => {
                let scope = self.keyboard.scope.clone();
                let entity = cx.entity().downgrade();
                window.on_next_frame(move |window, cx| {
                    let mut inside = true;
                    for _ in 0..30 {
                        stroke(window, cx, "tab");
                        inside &= scope.contains_focused(window, cx);
                    }
                    for _ in 0..30 {
                        stroke(window, cx, "shift-tab");
                        inside &= scope.contains_focused(window, cx);
                    }
                    let _ = entity.update(cx, |this, _| {
                        this.trace
                            .push(json!({"event":"keyboard_modal_tab_cycle","inside":inside}))
                    });
                    stroke(window, cx, "escape");
                });
                self.smoke_stage = 126;
            }
            126 if self.modal.is_empty() && self.captured.contains(&126) => {
                self.composer.update(cx, |f, cx| f.set("alpha".into(), cx));
                self.composer.read(cx).focus(window);
                self.smoke_stage = 127;
            }
            127 if self.captured.contains(&127) => {
                queue_keys(window, vec!["end", "enter", "b"]);
                self.smoke_stage = 128;
            }
            128 if self.conversation_text(cx) == "alpha\nb" && self.captured.contains(&128) => {
                queue_keys(window, vec!["ctrl-z"]);
                self.smoke_stage = 129;
            }
            129 if self.conversation_text(cx) != "alpha\nb" && self.captured.contains(&129) => {
                queue_keys(window, vec!["ctrl-shift-z"]);
                self.smoke_stage = 130;
            }
            130 if self.conversation_text(cx) == "alpha\nb" && self.captured.contains(&130) => {
                self.trace
                    .push(json!({"event":"keyboard_multiline_undo_redo","passed":true}));
                let before = self.current_draft(cx);
                let original = theme::style();
                self.set_style(
                    if original == theme::Style::T3 {
                        theme::Style::Mantine
                    } else {
                        theme::Style::T3
                    },
                    cx,
                );
                let alternate = self.current_draft(cx);
                self.set_style(original, cx);
                self.trace.push(json!({"event":"style_switch_draft_preserved", "passed": before == alternate && before == self.current_draft(cx), "style":original.name()}));
                queue_keys(window, vec!["ctrl-enter"]);
                self.smoke_stage = 131;
            }
            131 if !self.pending
                && self.conversation_text(cx).is_empty()
                && self.room.as_ref().is_some_and(|r| {
                    array(r, "messages").iter().any(|m| m["body"] == "alpha\nb")
                }) =>
            {
                self.trace.push(json!({"event":"keyboard_ctrl_enter_sent","mode":"team-message","fixture":true}));
                self.smoke_stage = 132;
            }
            132 if self.captured.contains(&132) => {
                self.close_requested = true;
            }
            _ => {}
        }
        cx.notify();
    }
    pub(super) fn keyboard_surface(&self) -> String {
        if self.close_requested {
            "close".into()
        } else if self.attention_open {
            "attention".into()
        } else if !self.modal.is_empty() {
            format!("modal-{}", self.modal)
        } else if self.connection_setup.open {
            "connections".into()
        } else if self.local_api.open {
            "api".into()
        } else if self.history.open {
            "history".into()
        } else if !self.chat.form.is_empty() {
            "chat-form".into()
        } else if self.disclosure == Disclosure::App {
            "app-menu".into()
        } else {
            String::new()
        }
    }
    pub(super) fn sync_keyboard(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let surface = self.keyboard_surface();
        if surface != self.keyboard.surface {
            if self.keyboard.surface.is_empty() && !surface.is_empty() {
                self.keyboard.previous = window.focused(cx);
            }
            self.keyboard.surface = surface.clone();
            if surface.is_empty() {
                let focus = self
                    .keyboard
                    .previous
                    .take()
                    .unwrap_or_else(|| self.keyboard.root.clone());
                window.focus(&focus);
            } else {
                window.focus(&self.keyboard.scope);
                let scope = self.keyboard.scope.clone();
                window.on_next_frame(move |window, cx| advance(window, cx, Some(&scope), false));
            }
        } else if window.focused(cx).is_none() {
            window.focus(if surface.is_empty() {
                &self.keyboard.root
            } else {
                &self.keyboard.scope
            });
        }
    }
    pub(super) fn keyboard_layer(&self, surface: &str, child: AnyElement) -> AnyElement {
        if self.keyboard_surface() != surface {
            return child;
        }
        div()
            .absolute()
            .inset_0()
            .tab_group()
            .track_focus(&self.keyboard.scope)
            .child(child)
            .into_any_element()
    }
    pub(super) fn navigation_key(
        &mut self,
        event: &KeyDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.composer.read(cx).is_composing()
            || self.fields.values().any(|f| f.read(cx).is_composing())
        {
            return;
        }
        let stroke = &event.keystroke;
        if stroke.modifiers.control || stroke.modifiers.alt || stroke.modifiers.platform {
            return;
        }
        if stroke.key == "f11" {
            window.toggle_fullscreen();
            window.prevent_default();
            cx.stop_propagation();
        } else if stroke.key == "tab" {
            advance(
                window,
                cx,
                if self.keyboard.surface.is_empty() {
                    None
                } else {
                    Some(&self.keyboard.scope)
                },
                stroke.modifiers.shift,
            );
            window.prevent_default();
            cx.stop_propagation();
        } else if stroke.key == "escape" {
            if self.close_requested {
                self.close_requested = false;
            } else if self.pending {
                return;
            } else if self.attention_open {
                self.attention_open = false;
            } else if !self.modal.is_empty() {
                self.modal.clear();
            } else if self.connection_setup.open {
                self.connection_setup.open = false;
            } else if self.local_api.open {
                self.local_api.open = false;
            } else if self.history.open {
                self.history.open = false;
            } else if !self.chat.form.is_empty() {
                self.chat.form.clear();
            } else if self.chat.public_review.take().is_some() {
                self.notice.clear();
            } else if !self.chat.picker.is_empty() {
                self.chat.picker.clear();
            } else if self.disclosure != Disclosure::None {
                self.disclosure = Disclosure::None;
            } else if self.wide {
                window.toggle_fullscreen();
            }
            window.prevent_default();
            cx.stop_propagation();
            cx.notify();
        }
    }
}
