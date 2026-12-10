use super::*;

#[derive(Default)]
pub(super) struct TaskBrowser {
    room: String,
    page: Value,
    cursors: Vec<String>,
    filter: String,
}

fn query_escape(value: &str) -> String {
    value.bytes().map(|byte| format!("%{byte:02X}")).collect()
}

impl Desktop {
    pub(super) fn task_history_smoke_step(&mut self, cx: &mut Context<Self>) {
        if self.pending || self.room.is_none() {
            return;
        }
        match self.smoke_stage {
            0 => {
                self.view = "tasks".into();
                self.load_task_page("", cx);
                self.smoke_stage = 140;
            }
            140 if self.captured.contains(&140) && self.task_rows().len() == 40 => {
                let before = text(&self.task_browser.page, "next_cursor");
                self.navigate_task_page(&before, cx);
                self.smoke_stage = 141;
            }
            141 if self.captured.contains(&141) && self.task_browser.cursors.len() == 2 => {
                self.trace.push(
                    json!({"event":"task_history_second_page","count":self.task_rows().len()}),
                );
                self.set_field("task_search", "오래된 과업".into(), cx);
                self.load_task_page("", cx);
                self.smoke_stage = 142;
            }
            142 if self.captured.contains(&142) && self.task_rows().len() == 1 => {
                self.selected_task = text(&self.task_rows()[0], "id");
                self.trace.push(json!({"event":"task_history_old_result_found","recoverable":self.task_rows()[0]["can_recover"]}));
                self.smoke_stage = 143;
                cx.notify();
            }
            143 if self.captured.contains(&143) => {
                self.request(
                    "POST",
                    format!("/api/tasks/{}/recover", self.selected_task),
                    Value::Null,
                    "task-recover",
                    cx,
                );
                self.smoke_stage = 144;
            }
            144 if self
                .task_rows()
                .first()
                .is_some_and(|t| t["state"] == "completed") =>
            {
                self.trace
                    .push(json!({"event":"task_history_receipt_recovered","synthetic":true}));
                self.smoke_stage = 145;
                cx.notify();
            }
            145 if self.captured.contains(&145) => cx.quit(),
            _ => {}
        }
    }

    pub(super) fn task_rows(&self) -> Vec<Value> {
        if self.task_browser.room != self.room_id() || self.task_browser.page.is_null() {
            return self.tasks();
        }
        let live = self.tasks();
        array(&self.task_browser.page, "tasks")
            .into_iter()
            .map(|saved| {
                live.iter()
                    .find(|t| t["id"] == saved["id"])
                    .cloned()
                    .unwrap_or(saved)
            })
            .collect()
    }

    pub(super) fn load_task_page(&mut self, before: &str, cx: &mut Context<Self>) {
        let query = self.field("task_search", cx);
        let filter = self.task_browser.filter.clone();
        self.request_task_page(before, &query, &filter, cx);
    }

    fn navigate_task_page(&mut self, before: &str, cx: &mut Context<Self>) {
        let query = text(&self.task_browser.page, "query");
        let filter = text(&self.task_browser.page, "state");
        self.request_task_page(before, &query, &filter, cx);
    }

    fn request_task_page(
        &mut self,
        before: &str,
        query: &str,
        filter: &str,
        cx: &mut Context<Self>,
    ) {
        let room = self.room_id();
        if room.is_empty() {
            return;
        }
        self.request(
            "GET",
            format!(
                "/api/rooms/{room}/tasks?limit=40&q={}&state={}&before={}",
                query_escape(query),
                filter,
                query_escape(before)
            ),
            Value::Null,
            "task-history",
            cx,
        );
    }

    pub(super) fn sync_task_page(&mut self) {
        if self.task_browser.room == self.room_id() && !self.task_browser.page.is_null() {
            self.task_browser.page["tasks"] = json!(self.task_rows());
        }
    }

    pub(super) fn task_page_result(&mut self, page: &Value, cx: &mut Context<Self>) {
        if page["room_id"] != self.room_id() || page["owner_id"] != self.auth["me"]["id"] {
            return;
        }
        let before = text(page, "before");
        if self.task_browser.room != self.room_id() || before.is_empty() {
            self.task_browser.cursors.clear();
        } else if let Some(index) = self.task_browser.cursors.iter().position(|c| *c == before) {
            self.task_browser.cursors.truncate(index);
        }
        self.task_browser.cursors.push(before);
        self.task_browser.room = self.room_id();
        self.task_browser.page = page.clone();
        self.selected_task.clear();
        self.notice = format!("작업 기록 {}건을 불러왔습니다.", array(page, "tasks").len());
        self.rebuild(cx);
    }

    pub(super) fn task_browser_toolbar(&mut self, cx: &mut Context<Self>) -> AnyElement {
        let mut bar = div().flex().flex_col().gap_2().child(
            div()
                .flex()
                .flex_wrap()
                .items_center()
                .gap_2()
                .child(
                    div()
                        .w(px(240.))
                        .child(self.field_view("task_search", "제목 · 요청 · 결과 검색")),
                )
                .child(
                    button("task-search", "전체 기록 검색").on_click(cx.listener(
                        |this, _, _, cx| {
                            this.load_task_page("", cx);
                        },
                    )),
                )
                .child(
                    button("task-recent", "최근 · 진행 중").on_click(cx.listener(
                        |this, _, _, cx| {
                            this.task_browser = TaskBrowser::default();
                            this.set_field("task_search", String::new(), cx);
                            this.selected_task.clear();
                            this.rebuild(cx);
                            cx.notify();
                        },
                    )),
                ),
        );
        let mut filters = div().flex().flex_wrap().gap_1();
        for (state, title) in [
            ("", "전체"),
            ("queued", "대기"),
            ("running", "실행 중"),
            ("completed", "완료"),
            ("failed", "실패"),
            ("interrupted", "중단됨"),
            ("detached", "수신 중지"),
        ] {
            filters = filters.child(
                button(SharedString::from(format!("task-filter-{state}")), title)
                    .when(self.task_browser.filter == state, |d| {
                        d.bg(rgb(theme::current().hover))
                    })
                    .on_click(cx.listener(move |this, _, _, cx| {
                        if this.pending {
                            return;
                        }
                        this.task_browser.filter = state.into();
                        this.load_task_page("", cx);
                    })),
            );
        }
        bar = bar.child(filters);
        if self.task_browser.room == self.room_id() && !self.task_browser.page.is_null() {
            let mut paging = div().flex().gap_2().items_center().child(caption(format!(
                "{}페이지 · {}건",
                self.task_browser.cursors.len(),
                self.task_rows().len()
            )));
            if self.task_browser.cursors.len() > 1 {
                paging = paging.child(button("task-previous", "이전").on_click(cx.listener(
                    |this, _, _, cx| {
                        let before =
                            this.task_browser.cursors[this.task_browser.cursors.len() - 2].clone();
                        this.navigate_task_page(&before, cx);
                    },
                )));
            }
            if self.task_browser.page["has_more"] == true {
                paging = paging.child(button("task-next", "다음 기록").on_click(cx.listener(
                    |this, _, _, cx| {
                        let before = text(&this.task_browser.page, "next_cursor");
                        this.navigate_task_page(&before, cx);
                    },
                )));
            }
            bar = bar.child(paging);
        }
        bar.into_any_element()
    }
}

#[cfg(test)]
mod tests {
    use super::query_escape;
    #[test]
    fn query_is_encoded_as_utf8_bytes() {
        assert_eq!(query_escape("한 &%"), "%ED%95%9C%20%26%25");
    }
}
