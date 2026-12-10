# Native input source attribution

`apps/cowork-desktop/src/editor.rs`, `field.rs` and `editor_buffer.rs` adapt the user's
`MichaelAlbertIhm/gpui` repository, revision `c40eb146ea2797ecdfbace3d443c5c72e58dba27`,
from `crates/workspace-gpui/src/input.rs` and `text_edit.rs`.

The upstream input adapter traces to GPUI 0.2.2 `examples/input.rs`, copyright
Zed Industries, Apache-2.0, via Blink Search's input adapter. The upstream
`THIRD-PARTY.md` records that chain. The retained license is
[licenses/GPUI-APACHE-2.0.txt](licenses/GPUI-APACHE-2.0.txt).

Dorka's modifications preserve multiline text, shape wrapped logical lines, implement
vertical navigation and scrolling, paint multiline selection/composition, and integrate
the editor with per-conversation drafts. The single-line field adapter exposes native tab stops,
shares the editing model using a single-line acceptance mode, and retains the upstream input look.
They do not change the upstream repository or
the pinned toolkit dependency. The adapted input/editing model is not claimed as original.
