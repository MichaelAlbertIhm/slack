//! Dorka multiline GPUI editor, adapted from workspace-gpui c40eb146.
//! See docs/THIRD-PARTY-INPUT.md for source and retained license.
use crate::editor_buffer::EditBuffer;
use gpui::{
    App, Bounds, ClipboardItem, Context, CursorStyle, ElementId, ElementInputHandler, Entity,
    EntityInputHandler, FocusHandle, Focusable, GlobalElementId, KeyBinding, LayoutId, MouseButton,
    MouseDownEvent, MouseMoveEvent, MouseUpEvent, PaintQuad, Pixels, Point, SharedString, Style,
    TextRun, UTF16Selection, UnderlineStyle, Window, WrappedLine, actions, div, fill, point,
    prelude::*, px, relative, size,
};
use std::ops::Range;
use workspace_gpui::input::InputLook;

actions!(
    dorka_editor,
    [
        Backspace,
        BackspaceWord,
        Delete,
        DeleteWord,
        Left,
        Right,
        WordLeft,
        WordRight,
        SelectLeft,
        SelectRight,
        SelectWordLeft,
        SelectWordRight,
        SelectAll,
        Home,
        End,
        SelectHome,
        SelectEnd,
        ShowCharacterPalette,
        Paste,
        Cut,
        Copy,
        Undo,
        Redo,
        Up,
        Down,
        SelectUp,
        SelectDown,
        DocHome,
        DocEnd,
        SelectDocHome,
        SelectDocEnd,
        Quit,
    ]
);

#[derive(Clone)]
pub(super) struct Snapshot {
    pub buffer: EditBuffer,
    pub scroll: Pixels,
}

pub struct TextArea {
    focus_handle: FocusHandle,
    buffer: EditBuffer,
    placeholder: SharedString,
    pub look: InputLook,
    /// No own background, border or ring: the host paints the field
    /// (run-mode inputs drawn as theme wells). Caret, selection and text
    /// still follow `look`.
    pub bare: bool,
    /// Placeholder opacity (of the ink) for a bare input.
    pub placeholder_alpha: f32,
    last_layout: Vec<LayoutLine>,
    content_height: Pixels,
    ensure_caret: bool,
    last_bounds: Option<Bounds<Pixels>>,
    /// Vertical scroll within the wrapped document.
    scroll_y: Pixels,
    is_selecting: bool,
    /// Double-click selects words while dragging; triple-click everything.
    select_unit: u8,
    select_anchor: Range<usize>,
}

impl TextArea {
    pub(super) fn commit_composition(&mut self, cx: &mut Context<Self>) {
        if self.is_composing() {
            self.buffer.unmark();
            cx.emit(Changed);
            cx.notify();
        }
    }
    pub(super) fn smoke_editing(&mut self, cx: &mut Context<Self>) -> serde_json::Value {
        let original = "  첫 줄\n\n한😀글\n마지막 줄  ";
        self.set(original.into(), cx);
        self.select_range("  첫 줄\n".len().."  첫 줄\n\n한😀글".len(), cx);
        self.type_text("바꾼 줄\n둘째 줄", cx);
        let replaced = self.value();
        let undone = self.buffer.undo() && self.value() == original;
        let redone = self.buffer.redo() && self.value() == replaced;
        self.buffer.move_to(self.value().len());
        self.compose_text("ㅎ", cx);
        self.compose_text("한", cx);
        let composing = self.is_composing();
        self.buffer.unmark();
        let ime_undo = self.buffer.undo() && self.value() == replaced;
        self.set(smoke_text(), cx);
        // Reversed selection crosses a hard line break and a supplementary-plane character.
        self.buffer.move_to("  첫 줄\n\n한😀글".len());
        self.buffer.select_to("  첫 줄\n".len());
        self.ensure_caret = true;
        cx.notify();
        serde_json::json!({"selection_replace":replaced.contains("바꾼 줄\n둘째 줄"),
            "undo":undone,"redo":redone,"ime_preedit":composing,"ime_commit_undo":ime_undo})
    }
    pub(super) fn draft_value(&self) -> serde_json::Value {
        snapshot_value(&self.snapshot())
    }
    pub(super) fn restore_draft(&mut self, value: &serde_json::Value, cx: &mut Context<Self>) {
        self.buffer.set_text(value["text"].as_str().unwrap_or(""));
        let start = value["selection_start"].as_u64().unwrap_or(0) as usize;
        let end = value["selection_end"].as_u64().unwrap_or(0) as usize;
        if value["reversed"] == true {
            self.buffer.move_to(end);
            self.buffer.select_to(start);
        } else {
            self.buffer.move_to(start);
            self.buffer.select_to(end);
        }
        self.scroll_y = px(value["scroll"].as_f64().unwrap_or(0.) as f32);
        self.last_layout.clear();
        self.ensure_caret = false;
        cx.notify();
    }
    pub(super) fn snapshot(&self) -> Snapshot {
        Snapshot {
            buffer: self.buffer.clone(),
            scroll: self.scroll_y,
        }
    }
    pub(super) fn restore(&mut self, snapshot: Snapshot, cx: &mut Context<Self>) {
        self.buffer = snapshot.buffer;
        self.scroll_y = snapshot.scroll;
        self.ensure_caret = false;
        self.last_layout.clear();
        cx.notify();
    }
    pub fn new(value: String, placeholder: &str, cx: &mut Context<Self>) -> Self {
        Self {
            focus_handle: cx.focus_handle().tab_stop(true),
            buffer: EditBuffer::new(value),
            placeholder: placeholder.to_owned().into(),
            look: InputLook {
                height: 96.,
                border: gpui::transparent_black(),
                font_size: crate::theme::current().prose_font,
                ..crate::theme::input()
            },
            bare: false,
            placeholder_alpha: 0.6,
            last_layout: Vec::new(),
            content_height: px(0.),
            ensure_caret: true,
            last_bounds: None,
            scroll_y: px(0.),
            is_selecting: false,
            select_unit: 1,
            select_anchor: 0..0,
        }
    }
    pub fn with_look(mut self, look: InputLook) -> Self {
        self.look = look;
        self
    }
    pub fn set_look(&mut self, look: InputLook, cx: &mut Context<Self>) {
        if self.look != look {
            self.look = look;
            self.ensure_caret = true;
            cx.notify();
        }
    }
    pub fn set_placeholder(&mut self, text: &str, cx: &mut Context<Self>) {
        self.placeholder = text.to_owned().into();
        self.ensure_caret = true;
        cx.notify();
    }
    /// Longest value in characters (0 = unlimited).
    pub fn set_max_chars(&mut self, n: usize) {
        self.buffer.max_chars = n;
    }
    pub fn is_composing(&self) -> bool {
        self.buffer.marked().is_some()
    }
    pub fn value(&self) -> String {
        self.buffer.text().to_owned()
    }
    /// Replaces the value (the app's own change: not undoable, no event).
    pub fn set(&mut self, value: String, cx: &mut Context<Self>) {
        self.buffer.set_text(&value);
        self.scroll_y = px(0.);
        self.ensure_caret = true;
        cx.notify();
    }
    pub fn focus(&self, window: &mut Window) {
        window.focus(&self.focus_handle);
    }
    pub fn is_focused(&self, window: &Window) -> bool {
        self.focus_handle.is_focused(window)
    }
    /// Empties the field.
    pub fn reset(&mut self) {
        self.buffer.set_text("");
        self.scroll_y = px(0.);
        self.last_layout.clear();
        self.last_bounds = None;
        self.is_selecting = false;
    }
    /// Scripted demos: type as if from the keyboard (one undo step per call).
    pub fn type_text(&mut self, text: &str, cx: &mut Context<Self>) {
        if self.buffer.replace(None, text) {
            cx.emit(Changed);
        }
        self.ensure_caret = true;
        cx.notify();
    }
    /// Replaces the whole value as the user's own edit (an on-screen
    /// keyboard): undoable, caret at the end, emits [`Changed`].
    pub fn replace_all(&mut self, value: &str, cx: &mut Context<Self>) {
        if self.buffer.text() == value {
            return;
        }
        self.buffer.select_all();
        if self.buffer.replace(None, value) {
            cx.emit(Changed);
        }
        self.ensure_caret = true;
        cx.notify();
    }
    /// Scripted demos: an IME pre-edit, as the platform would send it.
    pub fn compose_text(&mut self, text: &str, cx: &mut Context<Self>) {
        self.buffer.compose(None, text, None);
        self.ensure_caret = true;
        cx.notify();
    }
    /// Scripted demos: select a byte range of the value.
    pub fn select_range(&mut self, range: Range<usize>, cx: &mut Context<Self>) {
        self.buffer.move_to(range.start);
        self.buffer.select_to(range.end);
        self.ensure_caret = true;
        cx.notify();
    }

    fn changed(&mut self, did: bool, cx: &mut Context<Self>) {
        if did {
            cx.emit(Changed);
        }
        self.ensure_caret = true;
        cx.notify();
    }
    fn submit(&mut self, _: &Submit, _: &mut Window, cx: &mut Context<Self>) {
        if !self.is_composing() {
            let did = self.buffer.replace(None, "\n");
            self.changed(did, cx);
        }
    }
    fn left(&mut self, _: &Left, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.left(false);
        self.ensure_caret = true;
        cx.notify();
    }
    fn right(&mut self, _: &Right, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.right(false);
        self.ensure_caret = true;
        cx.notify();
    }
    fn word_left(&mut self, _: &WordLeft, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.left(true);
        self.ensure_caret = true;
        cx.notify();
    }
    fn word_right(&mut self, _: &WordRight, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.right(true);
        self.ensure_caret = true;
        cx.notify();
    }
    fn select_left(&mut self, _: &SelectLeft, _: &mut Window, cx: &mut Context<Self>) {
        let to = self.buffer.prev_grapheme(self.buffer.caret());
        self.buffer.select_to(to);
        self.ensure_caret = true;
        cx.notify();
    }
    fn select_right(&mut self, _: &SelectRight, _: &mut Window, cx: &mut Context<Self>) {
        let to = self.buffer.next_grapheme(self.buffer.caret());
        self.buffer.select_to(to);
        self.ensure_caret = true;
        cx.notify();
    }
    fn select_word_left(&mut self, _: &SelectWordLeft, _: &mut Window, cx: &mut Context<Self>) {
        let to = self.buffer.prev_word(self.buffer.caret());
        self.buffer.select_to(to);
        self.ensure_caret = true;
        cx.notify();
    }
    fn select_word_right(&mut self, _: &SelectWordRight, _: &mut Window, cx: &mut Context<Self>) {
        let to = self.buffer.next_word(self.buffer.caret());
        self.buffer.select_to(to);
        self.ensure_caret = true;
        cx.notify();
    }
    fn select_all(&mut self, _: &SelectAll, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.select_all();
        self.ensure_caret = true;
        cx.notify();
    }
    fn home(&mut self, _: &Home, _: &mut Window, cx: &mut Context<Self>) {
        self.line_edge(false, false, cx);
    }
    fn end(&mut self, _: &End, _: &mut Window, cx: &mut Context<Self>) {
        self.line_edge(true, false, cx);
    }
    fn select_home(&mut self, _: &SelectHome, _: &mut Window, cx: &mut Context<Self>) {
        self.line_edge(false, true, cx);
    }
    fn select_end(&mut self, _: &SelectEnd, _: &mut Window, cx: &mut Context<Self>) {
        self.line_edge(true, true, cx);
    }
    fn backspace(&mut self, _: &Backspace, _: &mut Window, cx: &mut Context<Self>) {
        let did = self.buffer.backspace(false);
        self.changed(did, cx);
    }
    fn backspace_word(&mut self, _: &BackspaceWord, _: &mut Window, cx: &mut Context<Self>) {
        let did = self.buffer.backspace(true);
        self.changed(did, cx);
    }
    fn delete(&mut self, _: &Delete, _: &mut Window, cx: &mut Context<Self>) {
        let did = self.buffer.delete(false);
        self.changed(did, cx);
    }
    fn delete_word(&mut self, _: &DeleteWord, _: &mut Window, cx: &mut Context<Self>) {
        let did = self.buffer.delete(true);
        self.changed(did, cx);
    }
    fn undo(&mut self, _: &Undo, _: &mut Window, cx: &mut Context<Self>) {
        let did = self.buffer.undo();
        self.changed(did, cx);
    }
    fn redo(&mut self, _: &Redo, _: &mut Window, cx: &mut Context<Self>) {
        let did = self.buffer.redo();
        self.changed(did, cx);
    }
    fn vertical(&mut self, direction: f32, extend: bool, cx: &mut Context<Self>) {
        let at = position_for_index(&self.last_layout, self.buffer.caret());
        let target = index_for_point(
            &self.last_layout,
            point(at.x, (at.y + px(21. * direction)).max(px(0.))),
        );
        if extend {
            self.buffer.select_to(target);
        } else {
            self.buffer.move_to(target);
        }
        self.ensure_caret = true;
        cx.notify();
    }
    fn up(&mut self, _: &Up, _: &mut Window, cx: &mut Context<Self>) {
        self.vertical(-1., false, cx);
    }
    fn down(&mut self, _: &Down, _: &mut Window, cx: &mut Context<Self>) {
        self.vertical(1., false, cx);
    }
    fn select_up(&mut self, _: &SelectUp, _: &mut Window, cx: &mut Context<Self>) {
        self.vertical(-1., true, cx);
    }
    fn select_down(&mut self, _: &SelectDown, _: &mut Window, cx: &mut Context<Self>) {
        self.vertical(1., true, cx);
    }
    fn doc_home(&mut self, _: &DocHome, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.move_to(0);
        self.ensure_caret = true;
        cx.notify();
    }
    fn doc_end(&mut self, _: &DocEnd, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.move_to(self.buffer.text().len());
        self.ensure_caret = true;
        cx.notify();
    }
    fn select_doc_home(&mut self, _: &SelectDocHome, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.select_to(0);
        self.ensure_caret = true;
        cx.notify();
    }
    fn select_doc_end(&mut self, _: &SelectDocEnd, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.select_to(self.buffer.text().len());
        self.ensure_caret = true;
        cx.notify();
    }
    fn line_edge(&mut self, end: bool, extend: bool, cx: &mut Context<Self>) {
        let at = position_for_index(&self.last_layout, self.buffer.caret());
        let target = index_for_point(
            &self.last_layout,
            point(px(if end { 100000. } else { 0. }), at.y),
        );
        if extend {
            self.buffer.select_to(target);
        } else {
            self.buffer.move_to(target);
        }
        self.ensure_caret = true;
        cx.notify();
    }
    fn show_character_palette(
        &mut self,
        _: &ShowCharacterPalette,
        window: &mut Window,
        _: &mut Context<Self>,
    ) {
        window.show_character_palette();
    }
    fn paste(&mut self, _: &Paste, _: &mut Window, cx: &mut Context<Self>) {
        if let Some(text) = cx.read_from_clipboard().and_then(|item| item.text()) {
            let did = self.buffer.replace(None, &text);
            self.changed(did, cx);
        }
    }
    fn copy(&mut self, _: &Copy, _: &mut Window, cx: &mut Context<Self>) {
        let s = self.buffer.selected_text();
        if !s.is_empty() {
            cx.write_to_clipboard(ClipboardItem::new_string(s.to_owned()));
        }
    }
    fn cut(&mut self, _: &Cut, _: &mut Window, cx: &mut Context<Self>) {
        let s = self.buffer.selected_text().to_owned();
        if !s.is_empty() {
            cx.write_to_clipboard(ClipboardItem::new_string(s));
            let did = self.buffer.replace(None, "");
            self.changed(did, cx);
        }
    }

    fn on_mouse_down(&mut self, e: &MouseDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        window.focus(&self.focus_handle);
        let at = self.index_for_mouse_position(e.position);
        self.is_selecting = true;
        self.select_unit = match e.click_count {
            2 => 2,
            n if n >= 3 => 3,
            _ => 1,
        };
        match self.select_unit {
            2 => {
                let w = self.buffer.word_at(at);
                self.select_anchor = w.clone();
                self.buffer.move_to(w.start);
                self.buffer.select_to(w.end);
            }
            3 => {
                self.buffer.select_all();
                self.is_selecting = false;
            }
            _ if e.modifiers.shift => self.buffer.select_to(at),
            _ => self.buffer.move_to(at),
        }
        self.ensure_caret = true;
        cx.notify();
    }
    fn on_mouse_up(&mut self, _: &MouseUpEvent, _: &mut Window, _: &mut Context<Self>) {
        self.is_selecting = false;
    }
    fn on_mouse_move(&mut self, e: &MouseMoveEvent, _: &mut Window, cx: &mut Context<Self>) {
        if !self.is_selecting {
            return;
        }
        let at = self.index_for_mouse_position(e.position);
        if self.select_unit == 2 {
            // Extend by whole words from the double-clicked one.
            let w = self.buffer.word_at(at);
            let a = self.select_anchor.clone();
            if at < a.start {
                self.buffer.move_to(a.end);
                self.buffer.select_to(w.start);
            } else {
                self.buffer.move_to(a.start);
                self.buffer.select_to(w.end.max(a.end));
            }
        } else {
            self.buffer.select_to(at);
        }
        self.ensure_caret = true;
        cx.notify();
    }

    fn index_for_mouse_position(&self, position: Point<Pixels>) -> usize {
        let Some(bounds) = self.last_bounds else {
            return 0;
        };
        if self.buffer.text().is_empty() {
            return 0;
        }
        index_for_point(
            &self.last_layout,
            point(
                position.x - bounds.left(),
                (position.y - bounds.top() + self.scroll_y).max(px(0.)),
            ),
        )
    }

    fn offset_from_utf16(&self, offset: usize) -> usize {
        utf16_offset(self.buffer.text(), offset)
    }
    fn offset_to_utf16(&self, offset: usize) -> usize {
        self.buffer.text()[..offset.min(self.buffer.text().len())]
            .chars()
            .map(char::len_utf16)
            .sum()
    }
    fn range_to_utf16(&self, range: &Range<usize>) -> Range<usize> {
        self.offset_to_utf16(range.start)..self.offset_to_utf16(range.end)
    }
    fn range_from_utf16(&self, range_utf16: &Range<usize>) -> Range<usize> {
        self.offset_from_utf16(range_utf16.start)..self.offset_from_utf16(range_utf16.end)
    }
}

pub(super) fn smoke_text() -> String {
    format!(
        "  첫 줄\n\n한😀글\n{}\n마지막 줄  ",
        "긴 요청의 자동 줄바꿈과 선택 위치를 확인합니다. ".repeat(8)
    )
}

pub(super) fn snapshot_value(snapshot: &Snapshot) -> serde_json::Value {
    serde_json::json!({"text":snapshot.buffer.text(),
        "selection_start":snapshot.buffer.selection().start,"selection_end":snapshot.buffer.selection().end,
        "reversed":snapshot.buffer.reversed(),"scroll":f32::from(snapshot.scroll)})
}

impl EntityInputHandler for TextArea {
    fn text_for_range(
        &mut self,
        range_utf16: Range<usize>,
        actual_range: &mut Option<Range<usize>>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<String> {
        let range = self.range_from_utf16(&range_utf16);
        actual_range.replace(self.range_to_utf16(&range));
        self.buffer.text().get(range).map(str::to_owned)
    }
    fn selected_text_range(
        &mut self,
        _ignore_disabled_input: bool,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<UTF16Selection> {
        Some(UTF16Selection {
            range: self.range_to_utf16(&self.buffer.selection()),
            reversed: self.buffer.reversed(),
        })
    }
    fn marked_text_range(&self, _: &mut Window, _: &mut Context<Self>) -> Option<Range<usize>> {
        self.buffer.marked().map(|r| self.range_to_utf16(&r))
    }
    fn unmark_text(&mut self, _: &mut Window, cx: &mut Context<Self>) {
        let had = self.is_composing();
        self.buffer.unmark();
        self.changed(had, cx);
    }
    fn replace_text_in_range(
        &mut self,
        range_utf16: Option<Range<usize>>,
        new_text: &str,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let range = range_utf16.map(|r| self.range_from_utf16(&r));
        let did = self.buffer.replace(range, new_text);
        self.changed(did, cx);
    }
    fn replace_and_mark_text_in_range(
        &mut self,
        range_utf16: Option<Range<usize>>,
        new_text: &str,
        new_selected_range_utf16: Option<Range<usize>>,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let range = range_utf16.map(|r| self.range_from_utf16(&r));
        let sel = new_selected_range_utf16
            .map(|r| utf16_offset(new_text, r.start)..utf16_offset(new_text, r.end));
        self.buffer.compose(range, new_text, sel);
        self.ensure_caret = true;
        cx.notify();
    }
    fn bounds_for_range(
        &mut self,
        range_utf16: Range<usize>,
        bounds: Bounds<Pixels>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<Bounds<Pixels>> {
        let range = self.range_from_utf16(&range_utf16);
        let start = position_for_index(&self.last_layout, range.start);
        let end = position_for_index(&self.last_layout, range.end);
        let width = if start.y == end.y {
            (end.x - start.x).max(px(1.))
        } else {
            px(1.)
        };
        Some(Bounds::new(
            point(
                bounds.left() + start.x,
                bounds.top() + start.y - self.scroll_y,
            ),
            size(width, px(21.)),
        ))
    }
    fn character_index_for_point(
        &mut self,
        p: Point<Pixels>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<usize> {
        Some(self.offset_to_utf16(self.index_for_mouse_position(p)))
    }
}

struct TextElement {
    input: Entity<TextArea>,
}
#[derive(Clone)]
struct LayoutLine {
    start: usize,
    top: Pixels,
    line: WrappedLine,
}
fn position_for_index(lines: &[LayoutLine], at: usize) -> Point<Pixels> {
    for entry in lines {
        if at <= entry.start + entry.line.len() {
            let p = entry
                .line
                .position_for_index(at.saturating_sub(entry.start), px(21.))
                .unwrap_or_default();
            return point(p.x, entry.top + p.y);
        }
    }
    lines
        .last()
        .map(|l| point(px(0.), l.top))
        .unwrap_or_default()
}
fn index_for_point(lines: &[LayoutLine], p: Point<Pixels>) -> usize {
    let Some(entry) = lines
        .iter()
        .find(|l| p.y < l.top + l.line.size(px(21.)).height)
        .or_else(|| lines.last())
    else {
        return 0;
    };
    let height = entry.line.size(px(21.)).height;
    let local = point(
        p.x,
        (p.y - entry.top).clamp(px(0.), (height - px(1.)).max(px(0.))),
    );
    entry.start
        + entry
            .line
            .closest_index_for_position(local, px(21.))
            .unwrap_or_else(|i| i)
}
struct PrepaintState {
    lines: Vec<LayoutLine>,
    cursor: PaintQuad,
    scroll: Pixels,
    height: Pixels,
}
impl IntoElement for TextElement {
    type Element = Self;
    fn into_element(self) -> Self::Element {
        self
    }
}
impl Element for TextElement {
    type RequestLayoutState = ();
    type PrepaintState = PrepaintState;
    fn id(&self) -> Option<ElementId> {
        None
    }
    fn source_location(&self) -> Option<&'static core::panic::Location<'static>> {
        None
    }
    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&gpui::InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        let mut style = Style::default();
        style.size.width = relative(1.).into();
        style.size.height = px(80.).into();
        (window.request_layout(style, [], cx), ())
    }
    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&gpui::InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) -> PrepaintState {
        let input = self.input.read(cx);
        let empty = input.buffer.text().is_empty();
        let display: SharedString = if empty {
            input.placeholder.clone()
        } else {
            input.buffer.text().to_owned().into()
        };
        let selected = input.buffer.selection();
        let marked = input.buffer.marked();
        let focused = input.focus_handle.is_focused(window);
        let style = window.text_style();
        let mut stops = vec![0, display.len()];
        if !empty {
            stops.extend([selected.start, selected.end]);
            if let Some(m) = &marked {
                stops.extend([m.start, m.end]);
            }
        }
        stops.sort_unstable();
        stops.dedup();
        let runs: Vec<_> = stops
            .windows(2)
            .map(|pair| TextRun {
                len: pair[1] - pair[0],
                font: style.font(),
                color: if empty {
                    input.look.placeholder
                } else {
                    input.look.ink
                },
                background_color: (!empty && focused && selected.contains(&pair[0]))
                    .then_some(input.look.selection),
                underline: marked.as_ref().filter(|m| m.contains(&pair[0])).map(|_| {
                    UnderlineStyle {
                        color: Some(input.look.composing),
                        thickness: px(1.5),
                        wavy: false,
                    }
                }),
                strikethrough: None,
            })
            .collect();
        let shaped = window
            .text_system()
            .shape_text(
                display,
                px(14.),
                &runs,
                Some(bounds.size.width.max(px(1.))),
                None,
            )
            .unwrap_or_default();
        let mut lines = Vec::new();
        let mut top = px(0.);
        let mut start = 0;
        for line in shaped {
            let height = line.size(px(21.)).height;
            let len = line.len();
            lines.push(LayoutLine { start, top, line });
            top += height;
            start += len + 1;
        }
        let caret = if empty {
            point(px(0.), px(0.))
        } else {
            position_for_index(&lines, input.buffer.caret())
        };
        let mut scroll = input.scroll_y;
        if input.ensure_caret {
            if caret.y < scroll {
                scroll = caret.y;
            }
            if caret.y + px(21.) > scroll + bounds.size.height {
                scroll = caret.y + px(21.) - bounds.size.height;
            }
        }
        scroll = scroll.clamp(px(0.), (top - bounds.size.height).max(px(0.)));
        let cursor = fill(
            Bounds::new(
                point(bounds.left() + caret.x, bounds.top() + caret.y - scroll),
                size(px(1.5), px(21.)),
            ),
            input.look.caret,
        );
        PrepaintState {
            lines,
            cursor,
            scroll,
            height: top,
        }
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&gpui::InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        p: &mut PrepaintState,
        window: &mut Window,
        cx: &mut App,
    ) {
        let focus_handle = self.input.read(cx).focus_handle.clone();
        window.handle_input(
            &focus_handle,
            ElementInputHandler::new(bounds, self.input.clone()),
            cx,
        );
        let focused = focus_handle.is_focused(window);
        window.with_content_mask(Some(gpui::ContentMask { bounds }), |window| {
            for entry in &p.lines {
                let origin = point(bounds.left(), bounds.top() + entry.top - p.scroll);
                let _ = entry.line.paint_background(
                    origin,
                    px(21.),
                    gpui::TextAlign::Left,
                    Some(bounds),
                    window,
                    cx,
                );
                let _ = entry.line.paint(
                    origin,
                    px(21.),
                    gpui::TextAlign::Left,
                    Some(bounds),
                    window,
                    cx,
                );
            }
            if focused {
                window.paint_quad(p.cursor.clone());
            }
        });
        self.input.update(cx, |input, _| {
            input.last_layout = p.lines.clone();
            input.last_bounds = Some(bounds);
            input.scroll_y = p.scroll;
            input.content_height = p.height;
            input.ensure_caret = false;
        });
    }
}

impl Render for TextArea {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let look = self.look;
        let focused = self.focus_handle.is_focused(window);
        let line_h = (look.font_size * 1.5).round();
        let field = div()
            .flex()
            .items_center()
            .w_full()
            .key_context("TextArea")
            .track_focus(&self.focus_handle(cx))
            .cursor(CursorStyle::IBeam)
            .on_action(cx.listener(Self::submit))
            .on_action(cx.listener(Self::backspace))
            .on_action(cx.listener(Self::backspace_word))
            .on_action(cx.listener(Self::delete))
            .on_action(cx.listener(Self::delete_word))
            .on_action(cx.listener(Self::left))
            .on_action(cx.listener(Self::right))
            .on_action(cx.listener(Self::word_left))
            .on_action(cx.listener(Self::word_right))
            .on_action(cx.listener(Self::select_left))
            .on_action(cx.listener(Self::select_right))
            .on_action(cx.listener(Self::select_word_left))
            .on_action(cx.listener(Self::select_word_right))
            .on_action(cx.listener(Self::select_all))
            .on_action(cx.listener(Self::home))
            .on_action(cx.listener(Self::end))
            .on_action(cx.listener(Self::select_home))
            .on_action(cx.listener(Self::select_end))
            .on_action(cx.listener(Self::undo))
            .on_action(cx.listener(Self::redo))
            .on_action(cx.listener(Self::up))
            .on_action(cx.listener(Self::down))
            .on_action(cx.listener(Self::select_up))
            .on_action(cx.listener(Self::select_down))
            .on_action(cx.listener(Self::doc_home))
            .on_action(cx.listener(Self::doc_end))
            .on_action(cx.listener(Self::select_doc_home))
            .on_action(cx.listener(Self::select_doc_end))
            .on_action(cx.listener(Self::show_character_palette))
            .on_action(cx.listener(Self::paste))
            .on_action(cx.listener(Self::cut))
            .on_action(cx.listener(Self::copy))
            .on_mouse_down(MouseButton::Left, cx.listener(Self::on_mouse_down))
            .on_mouse_up(MouseButton::Left, cx.listener(Self::on_mouse_up))
            .on_mouse_up_out(MouseButton::Left, cx.listener(Self::on_mouse_up))
            .on_mouse_move(cx.listener(Self::on_mouse_move))
            .on_scroll_wheel(cx.listener(|this, e: &gpui::ScrollWheelEvent, _, cx| {
                let height = this.last_bounds.map(|b| b.size.height).unwrap_or(px(80.));
                this.scroll_y = (this.scroll_y - e.delta.pixel_delta(px(21.)).y)
                    .clamp(px(0.), (this.content_height - height).max(px(0.)));
                this.ensure_caret = false;
                cx.stop_propagation();
                cx.notify();
            }))
            .line_height(px(line_h))
            .text_size(px(look.font_size));
        if self.bare {
            return field.size_full().child(TextElement { input: cx.entity() });
        }
        let radius = look.radius.min(look.height / 2.);
        field
            .h(px(96.))
            .flex_shrink_0()
            .px(px((radius * 0.5).clamp(8., 14.)))
            .rounded(px(radius))
            .bg(look.background)
            .border_1()
            .border_color(if focused { look.ring } else { look.border })
            .text_color(look.ink)
            .child(TextElement { input: cx.entity() })
    }
}

impl Focusable for TextArea {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus_handle.clone()
    }
}

/// Enter in a field (not while composing).
pub struct Submitted;
impl gpui::EventEmitter<Submitted> for TextArea {}
/// Committed text changed (typing, paste, delete, undo, step; not during
/// an IME composition, but once when it commits).
pub struct Changed;
impl gpui::EventEmitter<Changed> for TextArea {}
actions!(dorka_editor_submit, [Submit]);

/// Registers the field's key bindings; call once at startup.
pub fn bind(cx: &mut App) {
    let m = if cfg!(target_os = "macos") {
        "cmd"
    } else {
        "ctrl"
    };
    // Word moves: Ctrl on Windows/Linux, Alt on macOS.
    let w = if cfg!(target_os = "macos") {
        "alt"
    } else {
        "ctrl"
    };
    let ctx = Some("TextArea");
    cx.bind_keys([
        KeyBinding::new("enter", Submit, ctx),
        KeyBinding::new("shift-enter", Submit, ctx),
        KeyBinding::new("backspace", Backspace, ctx),
        KeyBinding::new(&format!("{w}-backspace"), BackspaceWord, ctx),
        KeyBinding::new("delete", Delete, ctx),
        KeyBinding::new(&format!("{w}-delete"), DeleteWord, ctx),
        KeyBinding::new("left", Left, ctx),
        KeyBinding::new("right", Right, ctx),
        KeyBinding::new(&format!("{w}-left"), WordLeft, ctx),
        KeyBinding::new(&format!("{w}-right"), WordRight, ctx),
        KeyBinding::new("shift-left", SelectLeft, ctx),
        KeyBinding::new("shift-right", SelectRight, ctx),
        KeyBinding::new(&format!("{w}-shift-left"), SelectWordLeft, ctx),
        KeyBinding::new(&format!("{w}-shift-right"), SelectWordRight, ctx),
        KeyBinding::new("home", Home, ctx),
        KeyBinding::new("end", End, ctx),
        KeyBinding::new("shift-home", SelectHome, ctx),
        KeyBinding::new("shift-end", SelectEnd, ctx),
        KeyBinding::new(&format!("{m}-a"), SelectAll, ctx),
        KeyBinding::new(&format!("{m}-v"), Paste, ctx),
        KeyBinding::new(&format!("{m}-c"), Copy, ctx),
        KeyBinding::new(&format!("{m}-x"), Cut, ctx),
        KeyBinding::new(&format!("{m}-z"), Undo, ctx),
        KeyBinding::new(&format!("{m}-shift-z"), Redo, ctx),
        KeyBinding::new(&format!("{m}-y"), Redo, ctx),
        KeyBinding::new("up", Up, ctx),
        KeyBinding::new("down", Down, ctx),
        KeyBinding::new("shift-up", SelectUp, ctx),
        KeyBinding::new("shift-down", SelectDown, ctx),
        KeyBinding::new("ctrl-home", DocHome, ctx),
        KeyBinding::new("ctrl-end", DocEnd, ctx),
        KeyBinding::new("ctrl-shift-home", SelectDocHome, ctx),
        KeyBinding::new("ctrl-shift-end", SelectDocEnd, ctx),
    ]);
}
/// Byte offset in `text` of the UTF-16 offset `offset`.
fn utf16_offset(text: &str, offset: usize) -> usize {
    let mut count = 0;
    for (i, c) in text.char_indices() {
        if count >= offset {
            return i;
        }
        count += c.len_utf16();
    }
    text.len()
}
#[cfg(test)]
mod tests {
    use super::utf16_offset;
    #[test]
    fn utf16_composition_offsets() {
        assert_eq!(utf16_offset("한😀글", 1), 3);
        assert_eq!(utf16_offset("한😀글", 3), 7);
        assert_eq!(utf16_offset("한😀글", 4), 10);
    }
}
