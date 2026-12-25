//! The furniture catalogue: every piece the workroom can be furnished with, by kind.
//! `apps/dorka-web/tests/world3d/bake-furniture.mjs` writes the list and the pictures.
use super::*;
use crate::world3d::render_image;
use std::{collections::BTreeSet, path::Path};

/// How many found pieces are shown at once.
const FOUND: usize = 120;
const CARD: f32 = 148.;

struct Piece {
    name: String,
    /// Index into `Catalogue::kinds`.
    kind: usize,
    /// Place on the sheet of its kind.
    place: usize,
    /// Width, height and depth in metres.
    size: [f64; 3],
}
struct Kind {
    id: String,
    name: String,
    /// Heading above it in the list.
    group: String,
    count: usize,
}
pub(super) struct Catalogue {
    kinds: Vec<Kind>,
    pieces: Vec<Piece>,
    /// Different shapes. Many come in several sizes.
    designs: usize,
    /// Pixels across one picture, and pictures in a row of a sheet.
    cell: u32,
    columns: u32,
    /// Index of the kind on show.
    kind: usize,
    /// The pictures of a kind. Empty while they load, or when they cannot.
    sheets: HashMap<usize, Vec<Arc<RenderImage>>>,
}

impl Catalogue {
    /// Nothing without a complete list: the app works without the catalogue.
    pub(super) fn load(assets: &Path) -> Option<Self> {
        let bytes = std::fs::read(assets.join("furniture/catalog.json")).ok()?;
        Self::read(&serde_json::from_slice(&bytes).ok()?)
    }
    fn read(file: &Value) -> Option<Self> {
        let mut kinds: Vec<Kind> = array(file, "kinds")
            .iter()
            .map(|k| Kind {
                id: text(k, "id"),
                name: text(k, "name"),
                group: text(k, "group"),
                count: 0,
            })
            .collect();
        let mut pieces = vec![];
        let mut designs = BTreeSet::new();
        for piece in array(file, "pieces") {
            let id = text(&piece, "kind");
            let kind = kinds.iter().position(|k| k.id == id)?;
            let side = |i: usize| piece["size"][i].as_f64();
            pieces.push(Piece {
                name: text(&piece, "name"),
                kind,
                place: kinds[kind].count,
                size: [side(0)?, side(1)?, side(2)?],
            });
            kinds[kind].count += 1;
            designs.insert((kind, text(&piece, "design")));
        }
        let number = |key: &str| u32::try_from(file[key].as_u64()?).ok().filter(|&n| n > 0);
        Some(Self {
            cell: number("cell")?,
            columns: number("columns")?,
            kinds,
            pieces,
            designs: designs.len(),
            kind: 0,
            sheets: HashMap::new(),
        })
        .filter(|c| !c.pieces.is_empty())
    }
    pub(super) fn title(&self) -> String {
        format!("가구 도감 {}종", self.designs)
    }
    /// Those whose name or kind has every word, or those of the kind on show without a word.
    fn shown(&self, query: &str) -> Vec<&Piece> {
        let query = query.to_lowercase();
        let words: Vec<_> = query.split_whitespace().collect();
        let fits = |p: &&Piece| {
            let name = format!("{} {}", p.name, self.kinds[p.kind].name).to_lowercase();
            match words.len() {
                0 => p.kind == self.kind,
                _ => words.iter().all(|w| name.contains(w)),
            }
        };
        self.pieces.iter().filter(fits).collect()
    }
}

/// Cuts a sheet into its pictures.
fn cut(
    path: &Path,
    cell: u32,
    columns: u32,
    count: usize,
) -> anyhow::Result<Vec<Arc<RenderImage>>> {
    let mut sheet = image::open(path)?.to_rgba8();
    for p in sheet.pixels_mut() {
        p.0.swap(0, 2);
    }
    let rows = (count as u32).div_ceil(columns);
    anyhow::ensure!(
        sheet.dimensions() == (columns * cell, rows * cell),
        "{} has another size than the list says",
        path.display()
    );
    let picture = |i: u32| {
        let (x, y) = (i % columns * cell, i / columns * cell);
        render_image(image::imageops::crop_imm(&sheet, x, y, cell, cell).to_image())
    };
    Ok((0..count as u32).map(picture).collect())
}

impl Desktop {
    pub(super) fn open_furniture(&mut self, cx: &mut Context<Self>) {
        self.view = "furniture".into();
        self.disclosure = Disclosure::None;
        cx.notify();
    }

    fn load_sheets(&mut self, kinds: BTreeSet<usize>, cx: &mut Context<Self>) {
        let Some(catalogue) = &mut self.furniture else {
            return;
        };
        for kind in kinds {
            if catalogue.sheets.contains_key(&kind) {
                continue;
            }
            catalogue.sheets.insert(kind, vec![]);
            let file = format!("furniture/{}.png", catalogue.kinds[kind].id);
            let path = self.assets.join(file);
            let (cell, columns) = (catalogue.cell, catalogue.columns);
            let count = catalogue.kinds[kind].count;
            cx.spawn(async move |this, cx| {
                let pictures = cx
                    .background_executor()
                    .spawn(async move { cut(&path, cell, columns, count) })
                    .await;
                let _ = this.update(cx, |this, cx| {
                    match (pictures, &mut this.furniture) {
                        (Ok(pictures), Some(c)) => drop(c.sheets.insert(kind, pictures)),
                        (Err(error), _) => {
                            this.notice = format!("가구 그림을 열지 못했습니다. {error:#}");
                        }
                        _ => {}
                    }
                    cx.notify();
                });
            })
            .detach();
        }
    }

    pub(super) fn furniture_view(&mut self, cx: &mut Context<Self>) -> AnyElement {
        let query = self.field("furniture_search", cx);
        let Some(catalogue) = &self.furniture else {
            return div()
                .child(caption("가구 목록이 없습니다."))
                .into_any_element();
        };
        let mut found = catalogue.shown(&query);
        let total = found.len();
        if !query.trim().is_empty() {
            found.truncate(FOUND);
        }
        let wanted: BTreeSet<usize> = found.iter().map(|p| p.kind).collect();
        let heading = match (query.trim().is_empty(), total) {
            (true, n) => format!("{} {n}개", catalogue.kinds[catalogue.kind].name),
            (false, 0) => "찾는 가구가 없습니다. 다른 낱말로 찾아 보세요.".into(),
            (false, n) if n > FOUND => format!("찾은 가구 {n}개 중 {FOUND}개"),
            (false, n) => format!("찾은 가구 {n}개"),
        };
        let cards = found.iter().map(|piece| {
            let picture = catalogue
                .sheets
                .get(&piece.kind)
                .and_then(|s| s.get(piece.place));
            let [w, h, d] = piece.size;
            div()
                .w(px(CARD))
                .flex_shrink_0()
                .p_2()
                .rounded_lg()
                .border_1()
                .border_color(rgb(theme::current().border))
                .bg(rgb(0xffffff))
                .flex()
                .flex_col()
                .gap_1()
                .child(
                    div()
                        .size(px(CARD - 18.))
                        .rounded_md()
                        .bg(rgb(0xe6ecf5))
                        .when_some(picture, |el, p| el.child(img(p.clone()).size_full())),
                )
                .child(
                    div()
                        .truncate()
                        .text_size(px(12.))
                        .child(piece.name.clone()),
                )
                .child(caption(format!("{w:.1}×{d:.1}×{h:.1}m")))
        });
        let grid = div()
            .id(SharedString::from(match query.trim() {
                "" => format!("furniture-{}", catalogue.kind),
                q => format!("furniture-found-{q}"),
            }))
            .flex_1()
            .min_h_0()
            .overflow_y_scroll()
            .child(div().flex().flex_wrap().gap_2().pb_3().children(cards));
        let kinds = catalogue.kinds.iter().enumerate().map(|(i, kind)| {
            let on = query.trim().is_empty() && i == catalogue.kind;
            let first = i == 0 || catalogue.kinds[i - 1].group != kind.group;
            let row = div()
                .id(SharedString::from(format!("kind-{}", kind.id)))
                .flex_shrink_0()
                .flex()
                .justify_between()
                .gap_2()
                .px_3()
                .py(px(6.))
                .rounded_md()
                .cursor_pointer()
                .text_size(px(13.))
                .hover(|d| d.bg(rgb(theme::current().selected)))
                .when(on, |d| d.bg(rgb(theme::current().selected)))
                .child(kind.name.clone())
                .child(caption(kind.count.to_string()))
                .on_click(cx.listener(move |this, _, _, cx| {
                    if let Some(catalogue) = &mut this.furniture {
                        catalogue.kind = i;
                    }
                    this.set_field("furniture_search", String::new(), cx);
                    cx.notify();
                }));
            div()
                .flex_shrink_0()
                .when(first && !kind.group.is_empty(), |d| {
                    d.child(
                        div()
                            .px_3()
                            .pt_3()
                            .pb_1()
                            .child(caption(kind.group.clone())),
                    )
                })
                .child(row)
        });
        let kinds = div()
            .id("furniture-kinds")
            .flex_1()
            .min_h_0()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .children(kinds);
        let search = format!(
            "{}종, 크기별 {}개에서 찾기",
            catalogue.designs,
            catalogue.pieces.len()
        );
        let view = div()
            .flex_1()
            .min_h_0()
            .flex()
            .gap_4()
            .child(
                div()
                    .w(px(190.))
                    .flex_shrink_0()
                    .flex()
                    .flex_col()
                    .gap_2()
                    .child(self.field_view("furniture_search", &search))
                    .child(kinds),
            )
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .flex()
                    .flex_col()
                    .gap_2()
                    .child(div().text_size(px(15.)).child(heading))
                    .child(grid),
            )
            .into_any_element();
        self.load_sheets(wanted, cx);
        view
    }
}

#[cfg(test)]
mod tests {
    use super::Catalogue;
    use serde_json::{Value, json};
    use std::path::Path;

    fn list() -> Value {
        json!({"cell":4,"columns":2,"kinds":[{"id":"chair","name":"의자"},{"id":"lamp","name":"조명"}],
            "pieces":[{"name":"나무 의자","kind":"chair","size":[0.5,0.9,0.5]},
                {"name":"긴 스탠드","kind":"lamp","size":[0.4,1.6,0.4]},
                {"name":"철제 스툴","kind":"chair","size":[0.4,0.5,0.4]}]})
    }
    #[test]
    fn finds_by_kind_and_words() {
        let mut c = Catalogue::read(&list()).unwrap();
        let names = |c: &Catalogue, q| -> Vec<String> {
            c.shown(q).iter().map(|p| p.name.clone()).collect()
        };
        assert_eq!(names(&c, " "), ["나무 의자", "철제 스툴"]);
        assert_eq!(names(&c, "의자 철제"), ["철제 스툴"]);
        c.kind = 1;
        assert_eq!(names(&c, ""), ["긴 스탠드"]);
        assert_eq!((c.pieces[2].place, c.pieces[1].place), (1, 0));
        let mut wrong = list();
        wrong["pieces"][0]["kind"] = "boat".into();
        assert!(Catalogue::read(&wrong).is_none());
    }
    /// Every sheet that comes with the app fits the list.
    #[test]
    fn sheets_fit_the_list() {
        let assets = Path::new(env!("CARGO_MANIFEST_DIR")).join("assets");
        let Some(c) = Catalogue::load(&assets) else {
            return;
        };
        for kind in &c.kinds {
            let path = assets.join(format!("furniture/{}.png", kind.id));
            let size = image::image_dimensions(&path).unwrap();
            let rows = (kind.count as u32).div_ceil(c.columns);
            assert_eq!(size, (c.columns * c.cell, rows * c.cell), "{}", kind.id);
        }
    }
}
