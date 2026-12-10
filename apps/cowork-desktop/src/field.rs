//! Dorka field adapter from workspace-gpui c40eb146; see docs/THIRD-PARTY-INPUT.md.
//! One-line text field: caret, selection (mouse drag, double-click word,
//! triple-click all, Shift/Ctrl moves), clipboard, undo/redo, placeholder,
//! focus ring, numeric mode with stepping, and IME composition (Korean,
//! Japanese, Chinese) through GPUI's platform input handler.
//!
//! The editing rules live in [`crate::editor_buffer::EditBuffer`]; this file is
//! the GPUI view and its text element. Started from GPUI 0.2.2
//! examples/input.rs (Apache-2.0, see THIRD-PARTY.md).
//!
//! ```ignore
//! let name = cx.new(|cx| TextInput::new(String::new(), "이름", cx));
//! let size = cx.new(|cx| TextInput::number(12., 0., 999., 1., cx));
//! cx.subscribe(&size, |_, field, _: &Changed, cx| {
//!     let v = field.read(cx).number_value();
//! });
//! ```
use crate::editor_buffer::{Accept, EditBuffer, format_number};
use gpui::{
    App, Bounds, BoxShadow, ClipboardItem, Context, CursorStyle, ElementId, ElementInputHandler,
    Entity, EntityInputHandler, FocusHandle, Focusable, GlobalElementId, Hsla, KeyBinding,
    LayoutId, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, PaintQuad, Pixels, Point,
    ShapedLine, SharedString, Style, TextRun, UTF16Selection, UnderlineStyle, Window, actions, div,
    fill, point, prelude::*, px, relative, size,
};
use std::ops::Range;
use workspace_gpui::input::InputLook;

actions!(
    dorka_field,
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
        StepUp,
        StepDown,
        Quit,
    ]
);

pub struct TextInput {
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
    last_layout: Option<ShapedLine>,
    last_bounds: Option<Bounds<Pixels>>,
    /// Horizontal scroll so the caret stays visible in a long value.
    scroll_x: Pixels,
    is_selecting: bool,
    /// Double-click selects words while dragging; triple-click everything.
    select_unit: u8,
    select_anchor: Range<usize>,
}

impl TextInput {
    pub fn new(value: String, placeholder: &str, cx: &mut Context<Self>) -> Self {
        Self {
            focus_handle: cx.focus_handle().tab_stop(true),
            buffer: {
                let mut buffer = EditBuffer::new(String::new());
                buffer.accept = Accept::SingleLine;
                buffer.set_text(&value);
                buffer
            },
            placeholder: placeholder.to_owned().into(),
            look: crate::theme::input(),
            bare: false,
            placeholder_alpha: 0.6,
            last_layout: None,
            last_bounds: None,
            scroll_x: px(0.),
            is_selecting: false,
            select_unit: 1,
            select_anchor: 0..0,
        }
    }
    /// A numeric field: digits only, Up/Down step within `min..=max`.
    pub fn number(value: f64, min: f64, max: f64, step: f64, cx: &mut Context<Self>) -> Self {
        let mut this = Self::new(String::new(), &format_number(min.max(0.), step), cx);
        this.buffer.accept = Accept::Number { min, max, step };
        this.buffer.set_text(&format_number(value, step));
        this
    }
    pub fn with_look(mut self, look: InputLook) -> Self {
        self.look = look;
        self
    }
    pub fn set_look(&mut self, look: InputLook, cx: &mut Context<Self>) {
        if self.look != look {
            self.look = look;
            cx.notify();
        }
    }
    pub fn set_placeholder(&mut self, text: &str, cx: &mut Context<Self>) {
        self.placeholder = text.to_owned().into();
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
    /// The value of a numeric field, clamped (None when empty or invalid).
    pub fn number_value(&self) -> Option<f64> {
        self.buffer.number()
    }
    /// Replaces the value (the app's own change: not undoable, no event).
    pub fn set(&mut self, value: String, cx: &mut Context<Self>) {
        self.buffer.set_text(&value);
        self.scroll_x = px(0.);
        cx.notify();
    }
    pub fn set_number(&mut self, v: f64, cx: &mut Context<Self>) {
        let step = match self.buffer.accept {
            Accept::Number { step, .. } => step,
            Accept::Text | Accept::SingleLine => 1.,
        };
        self.set(format_number(v, step), cx);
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
        self.scroll_x = px(0.);
        self.last_layout = None;
        self.last_bounds = None;
        self.is_selecting = false;
    }
    /// Scripted demos: type as if from the keyboard (one undo step per call).
    pub fn type_text(&mut self, text: &str, cx: &mut Context<Self>) {
        if self.buffer.replace(None, text) {
            cx.emit(Changed);
        }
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
        cx.notify();
    }
    /// Scripted demos: an IME pre-edit, as the platform would send it.
    pub fn compose_text(&mut self, text: &str, cx: &mut Context<Self>) {
        self.buffer.compose(None, text, None);
        cx.notify();
    }
    /// Scripted demos: select a byte range of the value.
    pub fn select_range(&mut self, range: Range<usize>, cx: &mut Context<Self>) {
        self.buffer.move_to(range.start);
        self.buffer.select_to(range.end);
        cx.notify();
    }

    fn changed(&mut self, did: bool, cx: &mut Context<Self>) {
        if did {
            cx.emit(Changed);
        }
        cx.notify();
    }
    fn submit(&mut self, _: &Submit, _: &mut Window, cx: &mut Context<Self>) {
        if !self.is_composing() {
            cx.emit(Submitted);
        }
    }
    fn left(&mut self, _: &Left, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.left(false);
        cx.notify();
    }
    fn right(&mut self, _: &Right, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.right(false);
        cx.notify();
    }
    fn word_left(&mut self, _: &WordLeft, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.left(true);
        cx.notify();
    }
    fn word_right(&mut self, _: &WordRight, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.right(true);
        cx.notify();
    }
    fn select_left(&mut self, _: &SelectLeft, _: &mut Window, cx: &mut Context<Self>) {
        let to = self.buffer.prev_grapheme(self.buffer.caret());
        self.buffer.select_to(to);
        cx.notify();
    }
    fn select_right(&mut self, _: &SelectRight, _: &mut Window, cx: &mut Context<Self>) {
        let to = self.buffer.next_grapheme(self.buffer.caret());
        self.buffer.select_to(to);
        cx.notify();
    }
    fn select_word_left(&mut self, _: &SelectWordLeft, _: &mut Window, cx: &mut Context<Self>) {
        let to = self.buffer.prev_word(self.buffer.caret());
        self.buffer.select_to(to);
        cx.notify();
    }
    fn select_word_right(&mut self, _: &SelectWordRight, _: &mut Window, cx: &mut Context<Self>) {
        let to = self.buffer.next_word(self.buffer.caret());
        self.buffer.select_to(to);
        cx.notify();
    }
    fn select_all(&mut self, _: &SelectAll, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.select_all();
        cx.notify();
    }
    fn home(&mut self, _: &Home, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.move_to(0);
        cx.notify();
    }
    fn end(&mut self, _: &End, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.move_to(self.buffer.text().len());
        cx.notify();
    }
    fn select_home(&mut self, _: &SelectHome, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.select_to(0);
        cx.notify();
    }
    fn select_end(&mut self, _: &SelectEnd, _: &mut Window, cx: &mut Context<Self>) {
        self.buffer.select_to(self.buffer.text().len());
        cx.notify();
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
    fn step_up(&mut self, _: &StepUp, _: &mut Window, cx: &mut Context<Self>) {
        let did = self.buffer.step(1.);
        self.changed(did, cx);
    }
    fn step_down(&mut self, _: &StepDown, _: &mut Window, cx: &mut Context<Self>) {
        let did = self.buffer.step(-1.);
        self.changed(did, cx);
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
        cx.notify();
    }

    fn index_for_mouse_position(&self, position: Point<Pixels>) -> usize {
        if self.buffer.text().is_empty() {
            return 0;
        }
        let (Some(bounds), Some(line)) = (self.last_bounds.as_ref(), self.last_layout.as_ref())
        else {
            return 0;
        };
        if position.x < bounds.left() {
            return if position.y > bounds.bottom() {
                self.buffer.text().len()
            } else {
                line.closest_index_for_x(px(0.).max(self.scroll_x - px(1.)))
            };
        }
        line.closest_index_for_x(position.x - bounds.left() + self.scroll_x)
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

impl EntityInputHandler for TextInput {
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
        cx.notify();
    }
    fn bounds_for_range(
        &mut self,
        range_utf16: Range<usize>,
        bounds: Bounds<Pixels>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<Bounds<Pixels>> {
        // Where the IME draws its candidate window.
        let line = self.last_layout.as_ref()?;
        let range = self.range_from_utf16(&range_utf16);
        let x = |i: usize| bounds.left() + line.x_for_index(i) - self.scroll_x;
        Some(Bounds::from_corners(
            point(x(range.start), bounds.top()),
            point(x(range.end), bounds.bottom()),
        ))
    }
    fn character_index_for_point(
        &mut self,
        p: Point<Pixels>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<usize> {
        let b = self.last_bounds?;
        let line = self.last_layout.as_ref()?;
        let i = line.index_for_x(p.x - b.left() + self.scroll_x)?;
        Some(self.offset_to_utf16(i))
    }
}

struct TextElement {
    input: Entity<TextInput>,
}
struct PrepaintState {
    line: Option<ShapedLine>,
    cursor: Option<PaintQuad>,
    selection: Option<PaintQuad>,
    scroll: Pixels,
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
        style.size.height = window.line_height().into();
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
        let content: SharedString = input.buffer.text().to_owned().into();
        let selected = input.buffer.selection();
        let caret_at = input.buffer.caret();
        let style = window.text_style();
        // A bare field takes the host's ink (themed wells); a full field
        // uses its look.
        let ink = if input.bare {
            style.color
        } else {
            input.look.ink
        };
        let (display, color) = if content.is_empty() {
            let placeholder = if input.bare {
                Hsla {
                    a: ink.a * input.placeholder_alpha,
                    ..ink
                }
            } else {
                input.look.placeholder
            };
            (input.placeholder.clone(), placeholder)
        } else {
            (content, ink)
        };
        let run = TextRun {
            len: display.len(),
            font: style.font(),
            color,
            background_color: None,
            underline: None,
            strikethrough: None,
        };
        let runs = match input.buffer.marked() {
            Some(m) if !input.buffer.text().is_empty() => vec![
                TextRun {
                    len: m.start,
                    ..run.clone()
                },
                TextRun {
                    len: m.end - m.start,
                    underline: Some(UnderlineStyle {
                        color: Some(input.look.composing),
                        thickness: px(1.5),
                        wavy: false,
                    }),
                    ..run.clone()
                },
                TextRun {
                    len: display.len() - m.end,
                    ..run
                },
            ]
            .into_iter()
            .filter(|r| r.len > 0)
            .collect(),
            _ => vec![run],
        };
        let font_size = style.font_size.to_pixels(window.rem_size());
        let line = window
            .text_system()
            .shape_line(display, font_size, &runs, None);
        // Keep the caret inside the field: scroll the line under it.
        let width = bounds.size.width;
        let caret_x = if input.buffer.text().is_empty() {
            px(0.)
        } else {
            line.x_for_index(caret_at)
        };
        let mut scroll = input.scroll_x;
        if caret_x - scroll > width - px(2.) {
            scroll = caret_x - width + px(2.);
        }
        if caret_x < scroll {
            scroll = caret_x;
        }
        scroll = scroll
            .min((line.width - width + px(2.)).max(px(0.)))
            .max(px(0.));
        let x0 = bounds.left() - scroll;
        let (selection, cursor) = if selected.is_empty() || input.buffer.text().is_empty() {
            let caret = if input.bare && input.look == InputLook::default() {
                ink
            } else {
                input.look.caret
            };
            (
                None,
                Some(fill(
                    Bounds::new(
                        point(x0 + caret_x, bounds.top() + px(2.)),
                        size(px(1.5), bounds.size.height - px(4.)),
                    ),
                    caret,
                )),
            )
        } else {
            (
                Some(
                    fill(
                        Bounds::from_corners(
                            point(x0 + line.x_for_index(selected.start), bounds.top() + px(1.)),
                            point(
                                x0 + line.x_for_index(selected.end),
                                bounds.bottom() - px(1.),
                            ),
                        ),
                        input.look.selection,
                    )
                    .corner_radii(px(3.)),
                ),
                None,
            )
        };
        PrepaintState {
            line: Some(line),
            cursor,
            selection,
            scroll,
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
        let line = p.line.take().unwrap();
        let focused = focus_handle.is_focused(window);
        window.with_content_mask(
            Some(gpui::ContentMask {
                bounds: Bounds::new(
                    bounds.origin - point(px(1.), px(0.)),
                    size(bounds.size.width + px(2.), bounds.size.height),
                ),
            }),
            |window| {
                if focused && let Some(s) = p.selection.take() {
                    window.paint_quad(s);
                }
                let _ = line.paint(
                    point(bounds.left() - p.scroll, bounds.top()),
                    window.line_height(),
                    window,
                    cx,
                );
                if focused && let Some(c) = p.cursor.take() {
                    window.paint_quad(c);
                }
            },
        );
        let scroll = p.scroll;
        self.input.update(cx, |input, _| {
            input.last_layout = Some(line);
            input.last_bounds = Some(bounds);
            input.scroll_x = scroll;
        });
    }
}

impl Render for TextInput {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let look = self.look;
        let focused = self.focus_handle.is_focused(window);
        let numeric = matches!(self.buffer.accept, Accept::Number { .. });
        let line_h = (look.font_size * 1.5).round();
        let field = div()
            .flex()
            .items_center()
            .w_full()
            .key_context(if numeric {
                "TextInput NumberInput"
            } else {
                "TextInput"
            })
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
            .on_action(cx.listener(Self::step_up))
            .on_action(cx.listener(Self::step_down))
            .on_action(cx.listener(Self::show_character_palette))
            .on_action(cx.listener(Self::paste))
            .on_action(cx.listener(Self::cut))
            .on_action(cx.listener(Self::copy))
            .on_mouse_down(MouseButton::Left, cx.listener(Self::on_mouse_down))
            .on_mouse_up(MouseButton::Left, cx.listener(Self::on_mouse_up))
            .on_mouse_up_out(MouseButton::Left, cx.listener(Self::on_mouse_up))
            .on_mouse_move(cx.listener(Self::on_mouse_move))
            .line_height(px(line_h))
            .text_size(px(look.font_size));
        if self.bare {
            return field.size_full().child(TextElement { input: cx.entity() });
        }
        let radius = look.radius.min(look.height / 2.);
        field
            .h(px(look.height))
            .px(px((radius * 0.5).clamp(8., 14.)))
            .rounded(px(radius))
            .bg(look.background)
            .border_1()
            .border_color(if focused { look.ring } else { look.border })
            .when(focused, |d| {
                // Focus ring: a soft halo of the ring colour around the edge.
                d.shadow(vec![BoxShadow {
                    color: Hsla {
                        a: look.ring.a * 0.35,
                        ..look.ring
                    },
                    offset: point(px(0.), px(0.)),
                    blur_radius: px(0.),
                    spread_radius: px(3.),
                }])
            })
            .text_color(look.ink)
            .child(TextElement { input: cx.entity() })
    }
}

impl Focusable for TextInput {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus_handle.clone()
    }
}

/// Enter in a field (not while composing).
pub struct Submitted;
impl gpui::EventEmitter<Submitted> for TextInput {}
/// Committed text changed (typing, paste, delete, undo, step; not during
/// an IME composition, but once when it commits).
pub struct Changed;
impl gpui::EventEmitter<Changed> for TextInput {}
actions!(dorka_field, [Submit]);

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
    let ctx = Some("TextInput");
    cx.bind_keys([
        KeyBinding::new("enter", Submit, ctx),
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
        KeyBinding::new("up", StepUp, Some("NumberInput")),
        KeyBinding::new("down", StepDown, Some("NumberInput")),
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
