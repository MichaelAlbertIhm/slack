//! Native visual alternatives. References and limitations: docs/DORKA-UI-COMPARISON.md.
use gpui::{Hsla, rgb};
use std::cell::Cell;
use workspace_gpui::input::InputLook;

#[derive(Clone, Copy, Default, PartialEq, Eq)]
pub enum Style {
    #[default]
    T3,
    Mantine,
}
impl Style {
    pub fn name(self) -> &'static str {
        match self {
            Self::T3 => "t3",
            Self::Mantine => "mantine",
        }
    }
}
// UI-thread presentation state only. No profile, credentials or request state lives here.
thread_local! { static STYLE: Cell<Style> = const { Cell::new(Style::T3) }; }
pub fn style() -> Style {
    STYLE.get()
}
pub fn set(style: Style) {
    STYLE.set(style);
}
pub fn mantine() -> bool {
    style() == Style::Mantine
}
#[derive(Clone, Copy)]
pub struct Tokens {
    pub canvas: u32,
    pub sidebar: u32,
    pub text: u32,
    pub muted: u32,
    pub border: u32,
    pub hover: u32,
    pub selected: u32,
    pub message: u32,
    pub primary: u32,
    pub primary_hover: u32,
    pub chat_width: f32,
    pub sidebar_width: f32,
    pub topbar_height: f32,
    pub control_radius: f32,
    pub button_py: f32,
    pub ui_font: f32,
    pub prose_font: f32,
    pub prose_line: f32,
    pub composer_radius: f32,
}
pub fn current() -> Tokens {
    if mantine() {
        Tokens {
            canvas: 0xf8f9fa,
            sidebar: 0xffffff,
            text: 0x212529,
            muted: 0x687078,
            border: 0xdee2e6,
            hover: 0xf1f3f5,
            selected: 0xe7f5ff,
            message: 0xffffff,
            primary: 0x228be6,
            primary_hover: 0x1c7ed6,
            chat_width: 800.,
            sidebar_width: 260.,
            topbar_height: 60.,
            control_radius: 8.,
            button_py: 6.,
            ui_font: 14.,
            prose_font: 16.,
            prose_line: 25.,
            composer_radius: 8.,
        }
    } else {
        Tokens {
            canvas: 0xfdfdfd,
            sidebar: 0xfafafa,
            text: 0x18181b,
            muted: 0x71717a,
            border: 0xe4e4e7,
            hover: 0xf4f4f5,
            selected: 0xffffff,
            message: 0xececee,
            primary: 0x234de2,
            primary_hover: 0x2045cb,
            chat_width: 736.,
            sidebar_width: 248.,
            topbar_height: 52.,
            control_radius: 8.,
            button_py: 4.,
            ui_font: 13.,
            prose_font: 14.,
            prose_line: 21.,
            composer_radius: 16.,
        }
    }
}
pub fn input() -> InputLook {
    let theme = current();
    let accent: Hsla = rgb(theme.primary).into();
    InputLook {
        background: rgb(0xffffff).into(),
        border: rgb(if mantine() { 0xced4da } else { theme.border }).into(),
        ring: accent,
        ink: rgb(theme.text).into(),
        placeholder: rgb(theme.muted).into(),
        caret: accent,
        composing: accent,
        radius: theme.control_radius,
        height: if mantine() { 36. } else { 30. },
        font_size: theme.ui_font,
        ..InputLook::default()
    }
}
impl super::Desktop {
    pub(super) fn set_style(&mut self, style: Style, cx: &mut gpui::Context<Self>) {
        set(style);
        for field in self.fields.values() {
            field.update(cx, |f, cx| f.set_look(input(), cx));
        }
        self.composer.update(cx, |f, cx| {
            let mut look = input();
            look.height = 96.;
            look.font_size = current().prose_font;
            look.border = gpui::transparent_black();
            f.set_look(look, cx);
        });
        cx.notify();
    }
}
