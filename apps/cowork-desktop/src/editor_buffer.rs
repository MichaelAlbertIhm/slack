//! Dorka multiline editing model, adapted from workspace-gpui c40eb146.
//! See docs/THIRD-PARTY-INPUT.md. Selection,
//! a selection, an IME composition range and an undo history. Pure Rust, no
//! GPUI, so every editing rule is unit-tested.
//!
//! Offsets are UTF-8 byte offsets that always sit on grapheme boundaries
//! (moves and deletes go by grapheme, so 한, é and emoji are one step).
use std::ops::Range;
use std::time::{Duration, Instant};
use unicode_segmentation::UnicodeSegmentation;

/// What the field accepts.
#[derive(Clone, Debug, PartialEq)]
pub enum Accept {
    /// Text with line breaks.
    Text,
    /// A settings field; pasted line breaks are omitted.
    SingleLine,
    /// A number: digits, one decimal point, a leading minus when `min < 0`.
    /// Up/Down step it by `step` within `min..=max`.
    Number { min: f64, max: f64, step: f64 },
}

/// Typing within this pause joins the previous undo step.
const COALESCE: Duration = Duration::from_millis(1000);
/// Undo steps kept.
const MAX_UNDO: usize = 200;

#[derive(Clone, Debug, PartialEq)]
struct Snapshot {
    text: String,
    selection: Range<usize>,
}
#[derive(Clone, Copy, Debug, PartialEq)]
enum EditKind {
    Insert,
    Delete,
    Other,
}

#[derive(Clone, Debug)]
pub struct EditBuffer {
    text: String,
    /// Selection; `reversed` means the caret is at `start`.
    selection: Range<usize>,
    reversed: bool,
    /// IME composition (pre-edit) text, underlined, not yet committed.
    marked: Option<Range<usize>>,
    pub accept: Accept,
    /// Longest text in characters (0 = unlimited).
    pub max_chars: usize,
    undo: Vec<Snapshot>,
    redo: Vec<Snapshot>,
    last_edit: Option<(EditKind, Instant)>,
    /// Text before the composition began, for one undo step per commit.
    compose_start: Option<Snapshot>,
}

impl EditBuffer {
    pub fn new(text: impl Into<String>) -> Self {
        let mut b = Self {
            text: String::new(),
            selection: 0..0,
            reversed: false,
            marked: None,
            accept: Accept::Text,
            max_chars: 0,
            undo: vec![],
            redo: vec![],
            last_edit: None,
            compose_start: None,
        };
        b.text = b.clean(&text.into());
        b
    }
    pub fn text(&self) -> &str {
        &self.text
    }
    pub fn selection(&self) -> Range<usize> {
        self.selection.clone()
    }
    pub fn reversed(&self) -> bool {
        self.reversed
    }
    pub fn marked(&self) -> Option<Range<usize>> {
        self.marked.clone()
    }
    pub fn caret(&self) -> usize {
        if self.reversed {
            self.selection.start
        } else {
            self.selection.end
        }
    }
    pub fn selected_text(&self) -> &str {
        &self.text[self.selection.clone()]
    }
    /// Replaces everything (not undoable: the app set it).
    pub fn set_text(&mut self, text: &str) {
        self.text = self.clean(text);
        self.selection = self.text.len()..self.text.len();
        self.reversed = false;
        self.marked = None;
        self.compose_start = None;
        self.undo.clear();
        self.redo.clear();
        self.last_edit = None;
    }
    fn snapshot(&self) -> Snapshot {
        Snapshot {
            text: self.text.clone(),
            selection: self.selection.clone(),
        }
    }
    /// Keeps what the field accepts: one line, allowed characters, length.
    fn clean(&self, s: &str) -> String {
        let one_line: String = s
            .replace("\r\n", "\n")
            .replace('\r', "\n")
            .chars()
            .filter(|c| !c.is_control() || *c == '\n' || *c == '\t')
            .collect();
        match self.accept {
            Accept::Text => one_line,
            Accept::SingleLine => one_line.chars().filter(|c| !c.is_control()).collect(),
            Accept::Number { min, .. } => one_line
                .chars()
                .filter(|c| c.is_ascii_digit() || *c == '.' || (*c == '-' && min < 0.))
                .collect(),
        }
    }
    fn clamp(&self, o: usize) -> usize {
        let o = o.min(self.text.len());
        // Snap down to a char boundary (IME ranges may land inside one).
        (0..=o)
            .rev()
            .find(|i| self.text.is_char_boundary(*i))
            .unwrap_or(0)
    }

    // --- caret movement ---------------------------------------------------
    pub fn move_to(&mut self, o: usize) {
        let o = self.clamp(o);
        self.selection = o..o;
        self.reversed = false;
        self.last_edit = None;
    }
    pub fn select_to(&mut self, o: usize) {
        let o = self.clamp(o);
        if self.reversed {
            self.selection.start = o;
        } else {
            self.selection.end = o;
        }
        if self.selection.end < self.selection.start {
            self.reversed = !self.reversed;
            self.selection = self.selection.end..self.selection.start;
        }
        self.last_edit = None;
    }
    pub fn select_all(&mut self) {
        self.selection = 0..self.text.len();
        self.reversed = false;
    }
    pub fn prev_grapheme(&self, o: usize) -> usize {
        self.text
            .grapheme_indices(true)
            .rev()
            .find_map(|(i, _)| (i < o).then_some(i))
            .unwrap_or(0)
    }
    pub fn next_grapheme(&self, o: usize) -> usize {
        self.text
            .grapheme_indices(true)
            .find_map(|(i, _)| (i > o).then_some(i))
            .unwrap_or(self.text.len())
    }
    /// Start of the word before `o` (skipping spaces first), like Ctrl+Left.
    pub fn prev_word(&self, o: usize) -> usize {
        self.text
            .unicode_word_indices()
            .map(|(i, _)| i)
            .filter(|i| *i < o)
            .last()
            .unwrap_or(0)
    }
    /// End of the word after `o`, like Ctrl+Right.
    pub fn next_word(&self, o: usize) -> usize {
        self.text
            .unicode_word_indices()
            .map(|(i, w)| i + w.len())
            .find(|e| *e > o)
            .unwrap_or(self.text.len())
    }
    /// The word (or run of spaces/punctuation) at `o`, for double-click.
    pub fn word_at(&self, o: usize) -> Range<usize> {
        let mut start = 0;
        for (i, seg) in self.text.split_word_bound_indices() {
            if o < i + seg.len() || i + seg.len() == self.text.len() {
                start = i;
                return start..i + seg.len();
            }
        }
        start..self.text.len()
    }
    /// Left/Right: collapse a selection to its side, else move one grapheme.
    pub fn left(&mut self, word: bool) {
        let to = if !self.selection.is_empty() && !word {
            self.selection.start
        } else if word {
            self.prev_word(self.caret())
        } else {
            self.prev_grapheme(self.caret())
        };
        self.move_to(to);
    }
    pub fn right(&mut self, word: bool) {
        let to = if !self.selection.is_empty() && !word {
            self.selection.end
        } else if word {
            self.next_word(self.caret())
        } else {
            self.next_grapheme(self.caret())
        };
        self.move_to(to);
    }

    // --- edits --------------------------------------------------------------
    fn record(&mut self, kind: EditKind) {
        let now = Instant::now();
        let joins = matches!(self.last_edit, Some((k, t)) if k == kind
            && kind != EditKind::Other
            && now.duration_since(t) < COALESCE);
        if !joins {
            self.undo.push(self.snapshot());
            if self.undo.len() > MAX_UNDO {
                self.undo.remove(0);
            }
        }
        self.redo.clear();
        self.last_edit = Some((kind, now));
    }
    /// Replaces `range` (default: the composition, else the selection) with
    /// `new`, committing any composition. Returns whether the text changed.
    pub fn replace(&mut self, range: Option<Range<usize>>, new: &str) -> bool {
        let range = range
            .or(self.marked.clone())
            .unwrap_or(self.selection.clone());
        let range = self.clamp(range.start)..self.clamp(range.end.max(range.start));
        let mut new = self.clean(new);
        if self.max_chars > 0 {
            let keep = self.max_chars.saturating_sub(
                self.text.chars().count() - self.text[range.clone()].chars().count(),
            );
            new = new.chars().take(keep).collect();
        }
        let before = self.compose_start.take();
        let was_composing = self.marked.take().is_some();
        if new.is_empty() && range.is_empty() && !was_composing {
            return false;
        }
        match before {
            // A finished composition is one undo step from where it began.
            Some(s) => {
                self.undo.push(s);
                self.redo.clear();
                self.last_edit = Some((EditKind::Other, Instant::now()));
            }
            None => self.record(if new.is_empty() {
                EditKind::Delete
            } else if range.is_empty() && !new.contains(' ') {
                EditKind::Insert
            } else {
                EditKind::Other
            }),
        }
        self.text.replace_range(range.clone(), &new);
        let caret = range.start + new.len();
        self.selection = caret..caret;
        self.reversed = false;
        true
    }
    /// IME pre-edit: replaces `range` (default: composition, else selection)
    /// with `new` and marks it; `sel` is the selection inside `new`.
    pub fn compose(&mut self, range: Option<Range<usize>>, new: &str, sel: Option<Range<usize>>) {
        if self.compose_start.is_none() {
            self.compose_start = Some(self.snapshot());
        }
        let range = range
            .or(self.marked.clone())
            .unwrap_or(self.selection.clone());
        let range = self.clamp(range.start)..self.clamp(range.end.max(range.start));
        let new = new.replace(['\n', '\r'], " ");
        self.text.replace_range(range.clone(), &new);
        self.marked = (!new.is_empty()).then(|| range.start..range.start + new.len());
        if new.is_empty() {
            // Composition cancelled: nothing to undo.
            self.compose_start = None;
        }
        let sel = sel.unwrap_or(new.len()..new.len());
        let (a, b) = (
            range.start + sel.start.min(new.len()),
            range.start + sel.end.min(new.len()),
        );
        self.selection = self.clamp(a)..self.clamp(b);
        self.reversed = false;
    }
    /// Ends the composition, keeping its text.
    pub fn unmark(&mut self) {
        if self.marked.take().is_some()
            && let Some(s) = self.compose_start.take()
        {
            self.undo.push(s);
            self.redo.clear();
        }
    }
    pub fn backspace(&mut self, word: bool) -> bool {
        if self.selection.is_empty() {
            let c = self.caret();
            let to = if word {
                self.prev_word(c)
            } else {
                self.prev_grapheme(c)
            };
            self.selection = to..c;
        }
        self.replace(None, "")
    }
    pub fn delete(&mut self, word: bool) -> bool {
        if self.selection.is_empty() {
            let c = self.caret();
            let to = if word {
                self.next_word(c)
            } else {
                self.next_grapheme(c)
            };
            self.selection = c..to;
        }
        self.replace(None, "")
    }
    pub fn can_undo(&self) -> bool {
        !self.undo.is_empty()
    }
    pub fn undo(&mut self) -> bool {
        let Some(s) = self.undo.pop() else {
            return false;
        };
        self.redo.push(self.snapshot());
        self.restore(s);
        true
    }
    pub fn redo(&mut self) -> bool {
        let Some(s) = self.redo.pop() else {
            return false;
        };
        self.undo.push(self.snapshot());
        self.restore(s);
        true
    }
    fn restore(&mut self, s: Snapshot) {
        self.text = s.text;
        self.selection = self.clamp(s.selection.start)..self.clamp(s.selection.end);
        self.reversed = false;
        self.marked = None;
        self.compose_start = None;
        self.last_edit = None;
    }

    // --- numbers ------------------------------------------------------------
    /// The value as a number (numeric fields), clamped to the range.
    pub fn number(&self) -> Option<f64> {
        let v: f64 = self.text.trim().parse().ok()?;
        match self.accept {
            Accept::Number { min, max, .. } => Some(v.clamp(min, max)),
            Accept::Text | Accept::SingleLine => Some(v),
        }
    }
    /// Up/Down on a numeric field: one step (`times` may be negative).
    pub fn step(&mut self, times: f64) -> bool {
        let Accept::Number { min, max, step } = self.accept else {
            return false;
        };
        let v = self.number().unwrap_or(min.max(0.).min(max));
        let n = (v + step * times).clamp(min, max);
        let s = format_number(n, step);
        if s == self.text {
            return false;
        }
        self.record(EditKind::Other);
        self.text = s;
        self.selection = 0..self.text.len();
        self.reversed = false;
        true
    }
}

/// A number with as many decimals as the step needs (no float noise).
pub fn format_number(v: f64, step: f64) -> String {
    let decimals = if step.fract() == 0. {
        0
    } else {
        let s = format!("{step}");
        s.split('.').nth(1).map_or(0, |f| f.len().min(6))
    };
    let s = format!("{v:.decimals$}");
    if s == "-0" { "0".into() } else { s }
}

#[cfg(test)]
mod tests {
    use super::{Accept, EditBuffer, format_number};
    #[test]
    fn single_line_settings_and_multiline_requests_keep_distinct_paste_rules() {
        let mut field = EditBuffer::new("");
        field.accept = Accept::SingleLine;
        field.set_text("api\r\nkey\tend");
        assert_eq!(field.text(), "apikeyend");
        let request = EditBuffer::new("api\r\nkey\tend");
        assert_eq!(request.text(), "api\nkey\tend");
    }

    #[test]
    fn moves_and_deletes_by_grapheme() {
        let mut b = EditBuffer::new("한😀e\u{301}");
        b.move_to(b.text().len());
        assert!(b.backspace(false));
        assert_eq!(b.text(), "한😀");
        b.left(false);
        assert_eq!(b.caret(), "한".len());
        assert!(b.delete(false));
        assert_eq!(b.text(), "한");
    }
    #[test]
    fn word_moves_and_word_delete() {
        let mut b = EditBuffer::new("hello big world");
        b.move_to(b.text().len());
        b.left(true);
        assert_eq!(b.caret(), 10);
        b.left(true);
        assert_eq!(b.caret(), 6);
        b.right(true);
        assert_eq!(b.caret(), 9);
        b.move_to(b.text().len());
        b.backspace(true);
        assert_eq!(b.text(), "hello big ");
        assert_eq!(b.word_at(1), 0..5);
        assert_eq!(b.word_at(7), 6..9);
    }
    #[test]
    fn selection_flips_direction() {
        let mut b = EditBuffer::new("abcdef");
        b.move_to(3);
        b.select_to(1);
        assert_eq!((b.selection(), b.reversed(), b.caret()), (1..3, true, 1));
        b.select_to(5);
        assert_eq!((b.selection(), b.reversed()), (3..5, false));
        b.left(false);
        assert_eq!(b.caret(), 3);
    }
    #[test]
    fn typing_coalesces_into_one_undo_and_redo_restores() {
        let mut b = EditBuffer::new("");
        for c in ["a", "b", "c"] {
            b.replace(None, c);
        }
        b.replace(None, " ");
        b.replace(None, "d");
        assert_eq!(b.text(), "abc d");
        assert!(b.undo());
        assert_eq!(b.text(), "abc ");
        assert!(b.undo());
        assert_eq!(b.text(), "abc");
        assert!(b.undo());
        assert_eq!(b.text(), "");
        assert!(!b.undo());
        assert!(b.redo());
        assert_eq!(b.text(), "abc");
        // A new edit drops the redo path.
        b.replace(None, "!");
        assert!(!b.redo());
    }
    #[test]
    fn korean_composition_is_one_undo_step() {
        let mut b = EditBuffer::new("가");
        b.move_to(b.text().len());
        // ㅎ -> 하 -> 한, then commit.
        b.compose(None, "ㅎ", None);
        assert_eq!(b.marked(), Some(3..6));
        b.compose(None, "하", None);
        b.compose(None, "한", None);
        assert_eq!(b.text(), "가한");
        b.replace(None, "한");
        assert_eq!((b.text(), b.marked()), ("가한", None));
        // Next syllable.
        b.compose(None, "ㄱ", None);
        b.compose(None, "글", None);
        b.unmark();
        assert_eq!(b.text(), "가한글");
        assert!(b.undo());
        assert_eq!(b.text(), "가한");
        assert!(b.undo());
        assert_eq!(b.text(), "가");
    }
    #[test]
    fn cancelled_composition_leaves_no_trace() {
        let mut b = EditBuffer::new("x");
        b.move_to(1);
        b.compose(None, "ㅎ", None);
        b.compose(None, "", None);
        assert_eq!((b.text(), b.marked()), ("x", None));
        assert!(!b.can_undo());
    }
    #[test]
    fn multiline_paste_respects_length() {
        let mut b = EditBuffer::new("");
        b.max_chars = 5;
        b.replace(None, "ab\ncd\tef");
        assert_eq!(b.text(), "ab\ncd");
        b.replace(None, "zz");
        assert_eq!(b.text(), "ab\ncd");
    }
    #[test]
    fn multiline_selection_replacement_and_undo_preserve_blank_lines() {
        let mut b = EditBuffer::new("  첫 줄\n\n한😀글\n마지막 줄  ");
        b.move_to("  첫 줄\n".len());
        b.select_to("  첫 줄\n\n한😀글".len());
        assert_eq!(b.selected_text(), "\n한😀글");
        b.replace(None, "새 줄\r\n둘째 줄");
        assert_eq!(b.text(), "  첫 줄\n새 줄\n둘째 줄\n마지막 줄  ");
        b.undo();
        assert_eq!(b.text(), "  첫 줄\n\n한😀글\n마지막 줄  ");
        b.redo();
        assert_eq!(b.text(), "  첫 줄\n새 줄\n둘째 줄\n마지막 줄  ");
    }
    #[test]
    fn numbers_filter_and_step() {
        let mut b = EditBuffer::new("");
        b.accept = Accept::Number {
            min: 0.,
            max: 100.,
            step: 0.5,
        };
        b.replace(None, "1a2.5x");
        assert_eq!(b.text(), "12.5");
        assert!(b.step(1.));
        assert_eq!(b.text(), "13.0");
        b.set_text("99.8");
        b.step(2.);
        assert_eq!(b.number(), Some(100.));
        b.replace(Some(0..b.text().len()), "-4");
        assert_eq!(b.text(), "4");
        assert_eq!(format_number(-0.0, 1.), "0");
        assert_eq!(format_number(2.0, 0.25), "2.00");
    }
}
