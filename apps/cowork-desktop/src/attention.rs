//! Derive attention from domain snapshots, never from animation or inferred progress.
use super::*;

pub(super) struct Item {
    pub task: String,
    pub title: String,
    pub approvals: Vec<Value>,
    pub flows: Vec<Value>,
    pub failures: Vec<Value>,
}
impl Item {
    fn rank(&self) -> u8 {
        if !self.approvals.is_empty() {
            0
        } else if !self.flows.is_empty() {
            1
        } else {
            2
        }
    }
    fn label(&self) -> String {
        if !self.approvals.is_empty() {
            format!("승인 {}건", self.approvals.len())
        } else if !self.flows.is_empty() {
            "모더레이터 개입 · 흐름 확인".into()
        } else {
            "실행 오류 · 결과 확인".into()
        }
    }
}
pub(super) fn root_task(room: &Value, id: &str) -> String {
    array(room, "collaborations")
        .iter()
        .find(|f| {
            f["worker_task_id"] == id
                || f["review_task_id"] == id
                || array(f, "checks").iter().any(|c| c["task_id"] == id)
        })
        .map(|f| text(f, "worker_task_id"))
        .unwrap_or_else(|| id.into())
}
pub(super) fn items(room: &Value) -> Vec<Item> {
    let tasks = array(room, "tasks");
    let mut groups = std::collections::BTreeMap::<String, Item>::new();
    for (kind, values) in [
        (0, array(room, "approvals")),
        (1, array(room, "collaborations")),
        (2, tasks.clone()),
    ] {
        for value in values {
            if kind == 1 && !matches!(value["state"].as_str(), Some("held" | "blocked")) {
                continue;
            }
            if kind == 2
                && !matches!(
                    value["state"].as_str(),
                    Some("failed" | "interrupted" | "detached")
                )
            {
                continue;
            }
            let id = text(
                &value,
                match kind {
                    0 => "task_id",
                    1 => "worker_task_id",
                    _ => "id",
                },
            );
            let root = root_task(room, &id);
            let title = tasks
                .iter()
                .find(|t| t["id"] == root)
                .map(|t| text(t, "title"))
                .unwrap_or_else(|| "이전 과업 · 기록 확인".into());
            let item = groups.entry(root.clone()).or_insert_with(|| Item {
                task: root,
                title,
                approvals: vec![],
                flows: vec![],
                failures: vec![],
            });
            match kind {
                0 => item.approvals.push(value),
                1 => item.flows.push(value),
                _ => item.failures.push(value),
            };
        }
    }
    let mut result = groups.into_values().collect::<Vec<_>>();
    result.sort_by(|a, b| a.rank().cmp(&b.rank()).then_with(|| a.task.cmp(&b.task)));
    result
}

impl Desktop {
    pub(super) fn attention_smoke_step(&mut self, cx: &mut Context<Self>) {
        if self.pending {
            return;
        }
        match self.smoke_stage {
            78 if self.captured.contains(&78) => {
                self.view = "scene".into();
                self.attention_open = true;
                self.smoke_stage = 110;
            }
            110 if self.captured.contains(&110) => {
                self.attention_task = self
                    .attention_items()
                    .iter()
                    .find(|i| !i.approvals.is_empty())
                    .map(|i| i.task.clone())
                    .unwrap_or_default();
                self.smoke_stage = 111;
            }
            111 if self.captured.contains(&111) => {
                self.chat
                    .expanded
                    .insert("approval-aabbccddeeff00112233445566778899".into());
                self.smoke_stage = 112;
            }
            112 if self.captured.contains(&112) => {
                self.request(
                    "POST",
                    "/api/approvals/aabbccddeeff00112233445566778899".into(),
                    json!({"decision":"deny"}),
                    "approval",
                    cx,
                );
                self.smoke_stage = 113;
            }
            113 if self
                .room
                .as_ref()
                .is_some_and(|r| array(r, "approvals").is_empty()) =>
            {
                self.trace
                    .push(json!({"event":"attention_approval_denied","synthetic":true}));
                self.attention_task = self
                    .attention_items()
                    .iter()
                    .find(|i| !i.flows.is_empty())
                    .map(|i| i.task.clone())
                    .unwrap_or_default();
                self.smoke_stage = 114;
            }
            114 if self.captured.contains(&114) => {
                self.open_attention_task(self.attention_task.clone(), cx);
                self.smoke_stage = 115;
            }
            115 if self.captured.contains(&115) => {
                let result = self.local_api_draft_smoke(cx);
                self.trace
                    .push(json!({"event":"connection_drafts_restored","result":result}));
                self.smoke_stage = 116;
            }
            116 if self.captured.contains(&116) => {
                self.local_api.open = false;
                self.selected_task.clear();
                self.view = "scene".into();
                self.smoke_stage = 117;
            }
            117 if self.captured.contains(&117) => {
                self.close_requested = true;
            }
            _ => {}
        }
        cx.notify();
    }
    pub(super) fn attention_items(&self) -> Vec<Item> {
        self.room.as_ref().map(items).unwrap_or_default()
    }
    pub(super) fn open_attention_task(&mut self, id: String, cx: &mut Context<Self>) {
        self.attention_open = false;
        self.selected_task = id.clone();
        self.chat.expanded.insert(id);
        self.view = "chat".into();
        self.set_field("chat_search", String::new(), cx);
        self.chat.scroll.scroll_to_top_of_item(0);
        cx.notify();
    }
    pub(super) fn approval_card(&self, approval: &Value, cx: &mut Context<Self>) -> Div {
        let id = text(approval, "id");
        let deny = id.clone();
        let details = &approval["details"];
        let command = details["command"]
            .as_str()
            .map(str::to_owned)
            .unwrap_or_else(|| {
                array(details, "command")
                    .iter()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>()
                    .join(" ")
            });
        let file_change = text(approval, "kind").contains("fileChange");
        let detail_key = format!("approval-{id}");
        let inspected = self.chat.expanded.contains(&detail_key);
        div()
            .p_3()
            .rounded_md()
            .bg(rgb(0xfff2d6))
            .flex()
            .flex_col()
            .gap_2()
            .child(
                div()
                    .font_weight(FontWeight::SEMIBOLD)
                    .child(if file_change {
                        "파일 변경 승인 요청"
                    } else {
                        "명령 실행 승인 요청"
                    }),
            )
            .when(!command.is_empty(), |d| {
                d.child(div().whitespace_normal().child(command))
            })
            .when(!text(details, "cwd").is_empty(), |d| {
                d.child(caption(format!("작업 위치: {}", text(details, "cwd"))))
            })
            .when(!text(details, "reason").is_empty(), |d| {
                d.child(div().whitespace_normal().child(text(details, "reason")))
            })
            .child(self.prose_details(
                &detail_key,
                &serde_json::to_string_pretty(details).unwrap_or_default(),
                true,
                cx,
            ))
            .child(caption(
                "요청 내용을 펼쳐 확인한 뒤 이번 작업 1회만 승인할 수 있습니다.",
            ))
            .child(
                div()
                    .flex()
                    .gap_2()
                    .child(
                        primary_button(
                            SharedString::from(format!("approve-{id}")),
                            "이번 1회 승인",
                        )
                        .when(!inspected, |d| {
                            d.opacity(0.45).cursor_default().tab_stop(false)
                        })
                        .when(inspected, |d| {
                            d.on_click(cx.listener(move |this, _, _, cx| {
                                this.request(
                                    "POST",
                                    format!("/api/approvals/{id}"),
                                    json!({"decision":"approve"}),
                                    "approval",
                                    cx,
                                )
                            }))
                        }),
                    )
                    .child(
                        button(SharedString::from(format!("deny-{deny}")), "거절").on_click(
                            cx.listener(move |this, _, _, cx| {
                                this.request(
                                    "POST",
                                    format!("/api/approvals/{deny}"),
                                    json!({"decision":"deny"}),
                                    "approval",
                                    cx,
                                )
                            }),
                        ),
                    ),
            )
    }
    pub(super) fn attention_view(&self, cx: &mut Context<Self>) -> AnyElement {
        let groups = self.attention_items();
        let mut content = div().flex().flex_col().gap_3();
        if groups.is_empty() {
            content = content.child("현재 작업실에서 확인할 항목이 없습니다.");
        }
        for group in groups {
            let id = group.task.clone();
            let opened = self.attention_task == id;
            let mut card = div()
                .p_3()
                .border_1()
                .border_color(rgb(0xe3d6b6))
                .rounded_md()
                .flex()
                .flex_col()
                .gap_2()
                .child(
                    button(
                        SharedString::from(format!("attention-{id}")),
                        format!("{} {}", if opened { "▾" } else { "▸" }, group.label()),
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.attention_task = if this.attention_task == id {
                            String::new()
                        } else {
                            id.clone()
                        };
                        cx.notify();
                    })),
                )
                .child(div().whitespace_normal().child(group.title));
            if opened {
                for approval in group.approvals {
                    card = card.child(self.approval_card(&approval, cx));
                }
                for flow in group.flows {
                    card = card.child(div().whitespace_normal().child(text(&flow, "note")));
                    for check in array(&flow, "checks")
                        .into_iter()
                        .filter(|c| c["action"] == "hold")
                    {
                        card = card
                            .child(
                                div()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .child("모더레이터의 수정 요청"),
                            )
                            .child(div().whitespace_normal().child(text(&check, "reason")))
                            .child(div().whitespace_normal().child(text(&check, "correction")))
                            .child(self.prose(
                                &format!("attention-check-{}", text(&check, "id")),
                                &format!("관찰한 공개 발화\n{}", text(&check, "observed")),
                                cx,
                            ));
                    }
                }
                for task in group.failures {
                    card = card.child(div().whitespace_normal().child(format!(
                        "{} · {}",
                        text(&task, "agent_name"),
                        text(&task["result"], "reason")
                    )));
                }
                let tid = group.task;
                card =
                    card.child(
                        button(
                            SharedString::from(format!("attention-open-{tid}")),
                            "과업 · 근거 열기",
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.open_attention_task(tid.clone(), cx)
                        })),
                    );
            }
            content = content.child(card);
        }
        div()
            .absolute()
            .inset_0()
            .occlude()
            .bg(rgba(0x18181b66))
            .flex()
            .items_center()
            .justify_center()
            .child(
                div()
                    .w(px(650.))
                    .max_w(relative(0.94))
                    .max_h(relative(0.90))
                    .p_4()
                    .rounded_lg()
                    .bg(rgb(0xffffff))
                    .flex()
                    .flex_col()
                    .gap_3()
                    .child(
                        div()
                            .flex()
                            .justify_between()
                            .items_center()
                            .child(div().text_lg().child("현재 작업실 · 확인할 일"))
                            .child(button("attention-close", "닫기 ×").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.attention_open = false;
                                    cx.notify();
                                },
                            ))),
                    )
                    .child(
                        div()
                            .id("attention-scroll")
                            .min_h_0()
                            .overflow_y_scroll()
                            .track_scroll(&self.attention_scroll)
                            .child(content),
                    )
                    .child(caption(self.notice.clone())),
            )
            .when(self.pending, |d| {
                d.child(div().absolute().inset_0().occlude().bg(rgba(0x14272b44)))
            })
            .into_any_element()
    }
}

#[cfg(test)]
mod tests {
    use super::items;
    use serde_json::json;
    #[test]
    fn groups_approvals_holds_and_failures_by_origin_and_orders_stably() {
        let room = json!({"tasks":[{"id":"a","title":"작업 A","state":"running"},{"id":"b","title":"작업 B","state":"failed"},{"id":"r","state":"failed"}],
            "approvals":[{"task_id":"r","id":"approval"}],"collaborations":[{"worker_task_id":"a","review_task_id":"r","state":"held"}]});
        let groups = items(&room);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].task, "a");
        assert_eq!(groups[0].approvals.len(), 1);
        assert_eq!(groups[0].failures.len(), 1);
        assert_eq!(groups[0].flows.len(), 1);
        assert_eq!(groups[1].task, "b");
        let mut resolved = room;
        resolved["approvals"] = json!([]);
        resolved["collaborations"][0]["state"] = json!("completed");
        resolved["tasks"][1]["state"] = json!("completed");
        resolved["tasks"][2]["state"] = json!("completed");
        assert!(items(&resolved).is_empty());
    }
}
