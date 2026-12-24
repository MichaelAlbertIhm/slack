use super::*;
use std::collections::HashSet;

#[derive(Default)]
pub(super) struct Conversation {
    pub sync: drafts::Sync,
    pub mode: bool,
    pub mission_open: bool,
    pub recipient: String,
    pub inactive_recipient: String,
    pub reviewer: String,
    pub moderator: String,
    pub auditor: String,
    pub picker: String,
    pub source_message: String,
    pub source_task: String,
    pub history_chat_id: String,
    pub history_version: String,
    pub history_label: String,
    pub attachment_change: u64,
    pub sent_attachment: Option<u64>,
    pub public_review: Option<Value>,
    pub editor: Option<editor::Snapshot>,
    pub expanded: HashSet<String>,
    pub scroll: ScrollHandle,
    pub board_scroll: ScrollHandle,
    pub form: String,
    pub metric: String,
    pub flow: String,
    pub feedback_task: String,
    pub feedback_human: bool,
    pub dispute: String,
    pub signature: String,
    pub request_key: String,
    pub sent_text: String,
    pub skill_agent: String,
    pub skill_config: Value,
}

fn contains_imported_text(body: &str) -> bool {
    body.contains("[가져온 과거 대화 · 실행 재개 아님 ·")
        || (body.lines().any(|line| line.starts_with("[user] "))
            && body.lines().any(|line| line.starts_with("[assistant] "))
            && body.lines().any(|line| line.starts_with("다음 요청:")))
}

impl Conversation {
    pub(super) fn set_mode(&mut self, task: bool) {
        if self.mode != task {
            std::mem::swap(&mut self.recipient, &mut self.inactive_recipient);
            self.mode = task;
            self.public_review = None;
        }
    }

    fn review_share(&mut self, body: &str, snapshot: Value, confirm: bool) -> bool {
        let previous = self.public_review.take();
        if !contains_imported_text(body) {
            return !confirm;
        }
        if confirm && previous.as_ref() == Some(&snapshot) {
            return true;
        }
        self.public_review = Some(snapshot);
        false
    }

    pub(super) fn clear_history(&mut self) {
        self.history_chat_id.clear();
        self.history_version.clear();
        self.history_label.clear();
        self.attachment_change = self.attachment_change.wrapping_add(1);
    }

    pub(super) fn restore_history(&mut self, data: &Value) {
        self.clear_history();
        self.history_chat_id = text(data, "history_chat_id");
        if !self.history_chat_id.is_empty() {
            self.history_version = text(data, "history_version");
        }
    }

    pub(super) fn has_reference(&self) -> bool {
        !self.history_chat_id.is_empty()
            || !self.source_message.is_empty()
            || !self.source_task.is_empty()
    }

    fn compose_payload(&self, body: &str) -> Result<Value, &'static str> {
        if !self.mode {
            return Ok(json!({"body":body, "target_kind":"all"}));
        }
        if self.recipient.is_empty() {
            return Err("담당자를 먼저 선택하세요.");
        }
        let mut task = json!({
            "text":body, "agent_id":self.recipient, "reviewer_id":self.reviewer,
            "moderator_id":self.moderator, "source_message_id":self.source_message,
            "source_task_id":self.source_task, "history_chat_id":self.history_chat_id
        });
        if !self.history_chat_id.is_empty() {
            if self.history_version.is_empty() {
                return Err("첨부 확인에서 보낼 발췌를 다시 확인하세요.");
            }
            task["history_version"] = json!(self.history_version);
        }
        Ok(task)
    }
}

actions!(dorka_chat, [SendConversation]);
pub(super) fn bind(cx: &mut App) {
    cx.bind_keys([KeyBinding::new(
        "ctrl-enter",
        SendConversation,
        Some("DorkaChat"),
    )]);
}
fn short(s: &str, n: usize) -> String {
    let mut out: String = s.chars().take(n).collect();
    if s.chars().count() > n {
        out.push_str("…");
    }
    out
}
fn public_display(raw: &str) -> String {
    if let Ok(value) = serde_json::from_str::<Value>(raw) {
        if let Some(summary) = value["summary"].as_str() {
            return summary.to_owned();
        }
        if let Some(reason) = value["reason"].as_str() {
            let action = value["action"]
                .as_str()
                .or(value["decision"].as_str())
                .unwrap_or("");
            let title = match action {
                "hold" => "개입 · 후속 실행 보류",
                "continue" => "관찰 · 진행 가능",
                "propose" => "기여도 평가안",
                "approve" => "감사 승인",
                "reject" => "감사 반려",
                _ => "평가 결과",
            };
            return format!(
                "{title}\n{reason}\n{}",
                value["correction"].as_str().unwrap_or("")
            );
        }
    }
    raw.to_owned()
}
fn flow_label(s: &str) -> &str {
    match s {
        "working" => "담당자 실행",
        "reviewing" => "검토 중",
        "completed" => "완료",
        "held" => "모더레이터 개입",
        "blocked" => "확인 필요",
        "stopped" => "후속 실행 중지",
        "grading" => "기여도 평가 중",
        "auditing" => "독립 감사 중",
        "ready" => "사람 확인 대기",
        "published" => "점수 확정",
        _ => s,
    }
}

impl Desktop {
    pub(super) fn conversation_smoke_step(&mut self, cx: &mut Context<Self>) {
        if std::env::args().any(|a| a == "--keyboard-smoke") {
            return;
        }
        if std::env::args().any(|a| a == "--attention-smoke") {
            self.attention_smoke_step(cx);
        }
        if std::env::args().any(|a| a == "--connection-smoke") {
            self.connection_smoke_step(cx);
            return;
        }
        self.editor_smoke_step(cx);
        if std::env::args().any(|a| a == "--draft-restart-smoke") {
            return;
        }
        self.history_smoke_step(cx);
        if self.pending || self.chat_members().len() < 4 {
            return;
        }
        match self.smoke_stage {
            0 => {
                self.view = "chat".into();
                self.chat.scroll.scroll_to_bottom();
                self.smoke_stage = 40;
                cx.notify();
            }
            40 if self.captured.contains(&40) => {
                let a = self.chat_members();
                self.chat.set_mode(true);
                self.chat.recipient = text(&a[0], "id");
                self.chat.reviewer = text(&a[1], "id");
                self.composer.update(cx, |f, cx| f.set("대화 입력에서 요청합니다.\n두 번째 줄의 한글과 줄바꿈을 보존하세요.\n검토자의 확인까지 이어주세요.".into(), cx));
                self.smoke_stage = 41;
                cx.notify();
            }
            41 if self.captured.contains(&41) => {
                self.send_conversation(cx);
                self.smoke_stage = 42;
            }
            42 if self.room.as_ref().is_some_and(|r| {
                array(r, "messages")
                    .iter()
                    .any(|m| text(m, "body").contains("두 번째 줄의 한글"))
            }) =>
            {
                self.trace.push(json!({"event":"conversation_multiline_request_saved","draft_cleared":self.composer.read(cx).value().is_empty()}));
                self.smoke_stage = 43;
                cx.notify();
            }
            43 if self.captured.contains(&43) => {
                self.view = "board".into();
                self.smoke_stage = 44;
                cx.notify();
            }
            44 if self.captured.contains(&44) => {
                let a = self.chat_members()[0].clone();
                self.view = "chat".into();
                self.chat.skill_agent = text(&a, "id");
                self.chat.skill_config = a["skill_config"].clone();
                self.chat.skill_config["revision"] = a["revision"].clone();
                self.chat.form = "skills".into();
                self.smoke_stage = 45;
                cx.notify();
            }
            45 if self.captured.contains(&45) => {
                self.chat.skill_config["disabled"] = json!(["browser"]);
                self.save_collaboration_form(cx);
                self.smoke_stage = 46;
            }
            46 if self.chat_members().iter().any(|a| {
                a["id"] == self.chat.skill_agent
                    && array(&a["skill_config"], "disabled").contains(&json!("browser"))
            }) =>
            {
                self.trace
                    .push(json!({"event":"worker_skill_toggle_persisted"}));
                self.chat.form.clear();
                self.view = "board".into();
                self.smoke_stage = 47;
                cx.notify();
            }
            47 if self.captured.contains(&47) => {
                self.chat.board_scroll.scroll_to_bottom();
                self.smoke_stage = 48;
                cx.notify();
            }
            48 if self.captured.contains(&48) => {
                self.view = "scene".into();
                self.chat.mission_open = true;
                self.selected_agent = text(&self.chat_members()[0], "id");
                self.smoke_stage = 49;
                cx.notify();
            }
            49 if self.captured.contains(&49) => {
                self.local_api_smoke(cx);
                self.smoke_stage = 50;
                cx.notify();
            }
            50 if self.captured.contains(&50) => {
                self.save_local_api(cx);
                self.smoke_stage = 51;
            }
            51 if array(&self.catalog, "local_connections")
                .iter()
                .any(|r| r["name"] == "테스트 연결 · 서버 미지정") =>
            {
                self.trace
                    .push(json!({"event":"local_api_settings_saved_key_hidden"}));
                self.smoke_stage = 52;
                cx.notify();
            }
            _ => {}
        }
    }
    pub(super) fn board_view(&mut self, cx: &mut Context<Self>) -> AnyElement {
        let board = self
            .room
            .as_ref()
            .map(|r| r["scoreboard"].clone())
            .unwrap_or(Value::Null);
        let mut page = div()
            .id("kpi-board")
            .track_scroll(&self.chat.board_scroll)
            .flex_1()
            .min_h_0()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .gap_3()
            .p_2()
            .child(
                div()
                    .font_weight(FontWeight::BOLD)
                    .text_size(px(22.))
                    .child("팀 목표 · 기여"),
            )
            .child(self.crew_strip(cx))
            .child(
                button("add-kpi", "+ KPI 만들기").on_click(cx.listener(|this, _, _, cx| {
                    this.chat.form = "metric".into();
                    this.set_field("metric_baseline", "0".into(), cx);
                    this.set_field("metric_target", "100".into(), cx);
                    cx.notify();
                })),
            );
        for metric in array(&board, "metrics") {
            let mid = text(&metric, "id");
            let baseline = metric["baseline"].as_f64().unwrap_or(0.);
            let target = metric["target"].as_f64().unwrap_or(100.);
            let progress = if target != baseline {
                ((metric["value"].as_f64().unwrap_or(baseline) - baseline) / (target - baseline))
                    .clamp(0., 1.)
            } else {
                0.
            };
            page = page.child(
                div()
                    .p_3()
                    .rounded_md()
                    .bg(rgb(0xffffff))
                    .flex()
                    .flex_col()
                    .gap_2()
                    .child(
                        div()
                            .text_size(px(18.))
                            .font_weight(FontWeight::SEMIBOLD)
                            .child(format!(
                                "{}    {} → {} {}",
                                text(&metric, "name"),
                                metric["value"],
                                metric["target"],
                                text(&metric, "unit")
                            )),
                    )
                    .child(self.prose(&format!("criterion-{mid}"), &text(&metric, "criterion"), cx))
                    .child(
                        div()
                            .h(px(6.))
                            .w_full()
                            .rounded_md()
                            .bg(rgb(0xe4ece8))
                            .child(
                                div()
                                    .h_full()
                                    .w(relative(progress as f32))
                                    .rounded_md()
                                    .bg(rgb(0x37896f)),
                            ),
                    )
                    .child(
                        button(
                            SharedString::from(format!("metric-select-{mid}")),
                            if self.chat.metric == mid {
                                "평가 대상 KPI ●"
                            } else {
                                "이 KPI 평가"
                            },
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.chat.metric = mid.clone();
                            cx.notify();
                        })),
                    ),
            );
        }
        page=page.child(self.prose("score-help","점수·토큰 집계 안내\n기여 점수는 목표까지의 개선분을 참여자에게 배분합니다. 토큰은 관측값이며 미집계 작업을 0으로 간주하지 않습니다.",cx));
        for a in array(&board, "agents") {
            let id = text(&a, "id");
            let profile = self
                .chat_members()
                .into_iter()
                .find(|m| m["id"] == id)
                .unwrap_or(Value::Null);
            page=page.child(div().p_2().bg(rgb(theme::current().message)).rounded_md().flex().gap_3().items_center()
                .child(img(self.portrait_image(&text(&profile,"character_id"),"idle",false)).w(px(40.)).h(px(46.)))
                .child(div().flex_1().flex().flex_col().gap_1()
                    .child(div().flex().flex_wrap().items_center().gap_2()
                        .child(text(&a,"name"))
                        .child(worker_status::chip(format!("기여 {:.1}",a["points"].as_f64().unwrap_or(0.)),0xa8dbbc))
                        .child(worker_status::chip(format!("완료 {}",a["completed"]),0xbad9e8)))
                    .child(self.prose(&format!("agent-cost-{id}"),&format!("토큰 {} · 미확인 {}건\n과업 완료 {}/{}. 관측된 사용량만 합산합니다.",a["known_tokens"],a["unknown_usage_tasks"],a["completed"],a["tasks"]),cx))));
        }
        page = page.child(div().font_weight(FontWeight::SEMIBOLD).child("과업별 집계"));
        for f in array(&board, "flows") {
            let fid = text(&f, "id");
            let task = array(&f, "tasks").first().cloned().unwrap_or(Value::Null);
            let title = self
                .tasks()
                .iter()
                .find(|t| t["id"] == task["task_id"])
                .map(|t| text(t, "title"))
                .unwrap_or_else(|| "이전 과업".into());
            let mut card = div()
                .p_3()
                .bg(rgb(0xffffff))
                .rounded_md()
                .flex()
                .flex_col()
                .gap_2()
                .child(format!("{} · {}", title, flow_label(&text(&f, "state"))));
            let costs = array(&f, "tasks");
            let details = costs
                .iter()
                .map(|t| {
                    format!(
                        "{} · {} · {}",
                        self.person_name(&text(t, "agent_id")),
                        label(&text(t, "state")),
                        if t["tokens"].is_number() {
                            format!("{} tokens", t["tokens"])
                        } else {
                            "토큰 미확인".into()
                        }
                    )
                })
                .collect::<Vec<_>>()
                .join("\n");
            card = card.child(self.prose(
                &format!("flow-cost-{fid}"),
                &format!("실행 {}건 · 사용량 보기\n{}", costs.len(), details),
                cx,
            ));
            if f["state"] == "completed" {
                card = card.child(
                    button(
                        SharedString::from(format!("assess-{fid}")),
                        "측정값 입력 · 기여도 평가 요청",
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.chat.flow = fid.clone();
                        this.chat.form = "assessment".into();
                        cx.notify();
                    })),
                );
            }
            page = page.child(card);
        }
        for a in array(&board, "assessments") {
            let aid = text(&a, "id");
            let mut card = div()
                .p_3()
                .bg(rgb(0xfff2d6))
                .rounded_md()
                .flex()
                .flex_col()
                .gap_2()
                .child(format!("기여도 평가 · {}", flow_label(&text(&a, "state"))))
                .child(self.prose(&aid, &text(&a, "reason"), cx));
            if let Some(shares) = a["shares"].as_object() {
                for (id, value) in shares {
                    card = card.child(caption(format!(
                        "{} · {:.0}%",
                        self.person_name(id),
                        value.as_f64().unwrap_or(0.) * 100.
                    )));
                }
            }
            if a["state"] == "ready" {
                card = card.child(
                    button(
                        SharedString::from(format!("confirm-{aid}")),
                        "평가안 확인 · 점수 확정",
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.request(
                            "POST",
                            format!("/api/assessments/{aid}/confirm"),
                            json!({}),
                            "assessment",
                            cx,
                        )
                    })),
                );
            }
            page = page.child(card);
        }
        for e in array(&board, "evaluations") {
            let mut card = div()
                .p_3()
                .bg(rgb(theme::current().message))
                .rounded_md()
                .child(format!(
                    "확정된 변화 {} → {} · {:.1}점",
                    e["old_value"],
                    e["value"],
                    e["points"].as_f64().unwrap_or(0.)
                ))
                .child(self.prose(&text(&e, "id"), &text(&e, "evidence"), cx));
            if let Some(shares) = e["shares"].as_object() {
                for (id, value) in shares {
                    card = card.child(caption(format!(
                        "{} +{:.1}점",
                        self.person_name(id),
                        value.as_f64().unwrap_or(0.) * e["points"].as_f64().unwrap_or(0.)
                    )));
                }
            }
            page = page.child(card);
        }
        page = page.child(
            div()
                .font_weight(FontWeight::SEMIBOLD)
                .child("상호 평가 · 다음 과업의 개선 자원"),
        );
        for f in array(&board, "feedback") {
            let fid = text(&f, "id");
            let mut card = div()
                .p_3()
                .rounded_md()
                .bg(rgb(0xffffff))
                .flex()
                .flex_col()
                .gap_2()
                .child(format!(
                    "{} → {} · {} {}/5",
                    self.person_name(&text(&f, "author_id")),
                    self.person_name(&text(&f, "subject_id")),
                    match f["dimension"].as_str().unwrap_or("") {
                        "delegation" => "지시 품질",
                        "execution" => "수행 품질",
                        "review" => "검토 품질",
                        _ => "협업",
                    },
                    f["rating"]
                ))
                .child(self.prose(
                    &fid,
                    &format!(
                        "근거: {}\n개선 제안: {}",
                        text(&f, "evidence"),
                        text(&f, "improvement")
                    ),
                    cx,
                ));
            for d in array(&f, "disputes") {
                card = card.child(caption(format!("이견: {}", text(&d, "text"))));
            }
            let source_title = self
                .tasks()
                .iter()
                .find(|t| t["id"] == f["task_id"])
                .map(|t| text(t, "title"))
                .unwrap_or_default();
            card = card.child(
                button(
                    SharedString::from(format!("feedback-source-{fid}")),
                    "근거 과업 열기",
                )
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.set_field("chat_search", source_title.clone(), cx);
                    this.view = "chat".into();
                    cx.notify();
                })),
            );
            card = card.child(
                button(
                    SharedString::from(format!("dispute-{fid}")),
                    "이견·정정 근거 남기기",
                )
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.chat.dispute = fid.clone();
                    this.chat.form = "dispute".into();
                    cx.notify();
                })),
            );
            page = page.child(card);
        }
        let mut root = div()
            .relative()
            .flex_1()
            .min_h_0()
            .flex()
            .flex_col()
            .child(page);
        if !self.chat.form.is_empty() {
            root = root.child(
                div()
                    .id("board-form-overlay")
                    .absolute()
                    .top(px(8.))
                    .left(px(8.))
                    .right(px(8.))
                    .max_h(px(650.))
                    .overflow_y_scroll()
                    .child(self.collaboration_form(cx)),
            );
        }
        root.into_any_element()
    }
    fn collaboration_form(&self, cx: &mut Context<Self>) -> Div {
        let mut form = div()
            .p_3()
            .border_1()
            .border_color(rgb(0x78a995))
            .bg(rgb(0xf3f8f5))
            .rounded_md()
            .flex()
            .flex_col()
            .gap_2();
        if self.chat.form == "skills" {
            form = form.child(caption(
                "공통 스킬은 작업 지침입니다. 도구를 설치하거나 권한을 부여하지 않습니다.",
            ));
            let mut common = div().flex().flex_wrap().gap_2();
            for skill in array(&self.catalog, "common_skills") {
                let id = text(&skill, "id");
                let enabled = !array(&self.chat.skill_config, "disabled").contains(&json!(id));
                common = common.child(
                    button(
                        SharedString::from(format!("toggle-skill-{id}")),
                        format!(
                            "{} {}",
                            if enabled { "●" } else { "○" },
                            text(&skill, "name")
                        ),
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        let mut disabled = array(&this.chat.skill_config, "disabled");
                        if enabled {
                            disabled.push(json!(id));
                        } else {
                            disabled.retain(|v| v != &json!(id));
                        }
                        this.chat.skill_config["disabled"] = json!(disabled);
                        cx.notify();
                    })),
                );
            }
            form=form.child(common).child(caption("실행 도구 차단 · Codex는 파일 쓰기 차단 지원. 로컬 API는 도구 실행 없음. 지원되지 않는 차단은 전송을 거부합니다."));
            let mut tools = div().flex().flex_wrap().gap_2();
            for (id, name) in [
                ("web_search", "웹 검색"),
                ("file_read", "파일 읽기"),
                ("file_write", "파일 쓰기"),
                ("shell", "셸"),
                ("browser", "브라우저"),
                ("network", "네트워크"),
                ("external_mcp", "외부 MCP"),
            ] {
                let denied = array(&self.chat.skill_config, "deny_tools").contains(&json!(id));
                tools = tools.child(
                    button(
                        SharedString::from(format!("deny-tool-{id}")),
                        format!(
                            "{name}: {}",
                            if denied {
                                "차단 요구"
                            } else {
                                "런타임 설정"
                            }
                        ),
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        let mut deny = array(&this.chat.skill_config, "deny_tools");
                        if denied {
                            deny.retain(|v| v != &json!(id));
                        } else {
                            deny.push(json!(id));
                        }
                        this.chat.skill_config["deny_tools"] = json!(deny);
                        cx.notify();
                    })),
                );
            }
            form = form.child(tools);
            for (i, custom) in array(&self.chat.skill_config, "custom").iter().enumerate() {
                let enabled = custom["enabled"] != false;
                form = form.child(
                    button(
                        SharedString::from(format!("custom-toggle-{i}")),
                        format!(
                            "{} {}",
                            if enabled { "●" } else { "○" },
                            text(custom, "name")
                        ),
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.chat.skill_config["custom"][i]["enabled"] = json!(!enabled);
                        cx.notify();
                    })),
                );
            }
            form=form.child(self.field_view("custom_skill_name","추가 스킬 이름")).child(self.field_view("custom_skill_instructions","작업 방법·완료 조건"))
                .child(button("custom-skill-add","추가 스킬 넣기").on_click(cx.listener(|this,_,_,cx|{let name=this.field("custom_skill_name",cx);let instructions=this.field("custom_skill_instructions",cx);if !name.trim().is_empty() && !instructions.trim().is_empty(){let mut custom=array(&this.chat.skill_config,"custom");custom.push(json!({"id":format!("custom{}",SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()),"name":name,"instructions":instructions,"enabled":true}));this.chat.skill_config["custom"]=json!(custom);this.set_field("custom_skill_name",String::new(),cx);this.set_field("custom_skill_instructions",String::new(),cx);cx.notify();}})));
        }
        let fields: Vec<(&str, &str)> = match self.chat.form.as_str() {
            "metric" => vec![
                ("metric_name", "KPI 이름"),
                ("metric_baseline", "시작값"),
                ("metric_target", "목표값"),
                ("metric_criterion", "평가 기준 · 성공 조건 · 편법 금지 조건"),
            ],
            "assessment" => vec![
                ("score_value", "확인한 현재 KPI 측정값"),
                ("score_evidence", "측정 근거 · 결과물·검증 방법"),
            ],
            "feedback" => vec![
                ("feedback_rating", "평가 1~5"),
                ("feedback_quote", "요청 또는 공개 결과의 실제 문장을 인용"),
                ("feedback_improvement", "다음 과업에서 개선할 행동"),
            ],
            "dispute" => vec![("dispute_text", "평가에 대한 이견과 정정 근거")],
            _ => vec![],
        };
        if self.chat.form == "assessment" {
            form=form.child(caption("위에서 평가할 KPI를 선택하세요. 모더레이터는 배분안을 작성하며, 독립 오디터가 없으면 사람이 확정합니다."))
            .child(div().flex().flex_wrap().gap_2().child(self.chat_role("moderator","평가 모더레이터",&self.chat.moderator,cx)).child(self.chat_role("auditor","독립 오디터",&self.chat.auditor,cx)));
            if !self.chat.picker.is_empty() {
                form = form.child(self.chat_people(cx));
            }
        }
        if self.chat.form == "feedback" {
            form = form.child(
                div()
                    .flex()
                    .gap_2()
                    .child(
                        button("feedback-requester", "요청자의 지시 품질")
                            .when(self.chat.feedback_human, |d| d.bg(rgb(0xe4e4e7)))
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.chat.feedback_human = true;
                                cx.notify();
                            })),
                    )
                    .child(
                        button("feedback-executor", "작업자의 수행 품질")
                            .when(!self.chat.feedback_human, |d| d.bg(rgb(0xe4e4e7)))
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.chat.feedback_human = false;
                                cx.notify();
                            })),
                    ),
            );
        }
        for (name, title) in fields {
            form = form.child(caption(title)).child(self.fields[name].clone());
        }
        form.child(
            div()
                .flex()
                .gap_2()
                .child(
                    button("collaboration-form-save", "저장 · 요청")
                        .on_click(cx.listener(|this, _, _, cx| this.save_collaboration_form(cx))),
                )
                .child(
                    button("collaboration-form-close", "닫기").on_click(cx.listener(
                        |this, _, _, cx| {
                            this.chat.form.clear();
                            this.chat.picker.clear();
                            cx.notify();
                        },
                    )),
                ),
        )
    }
    fn save_collaboration_form(&mut self, cx: &mut Context<Self>) {
        let number = |name: &str| {
            self.field(name, cx)
                .parse::<f64>()
                .ok()
                .filter(|n| n.is_finite())
        };
        match self.chat.form.as_str() {
            "skills" => {
                let config = self.chat.skill_config.clone();
                self.request(
                    "PUT",
                    format!("/api/agents/{}/skills", self.chat.skill_agent),
                    config,
                    "skills",
                    cx,
                );
            }
            "metric" => {
                let (Some(baseline), Some(target)) =
                    (number("metric_baseline"), number("metric_target"))
                else {
                    self.notice = "시작값과 목표값을 숫자로 입력하세요.".into();
                    cx.notify();
                    return;
                };
                self.request("POST",format!("/api/rooms/{}/metrics",self.room_id()),json!({"name":self.field("metric_name",cx),"baseline":baseline,"target":target,"criterion":self.field("metric_criterion",cx)}),"metric",cx);
            }
            "assessment" => {
                let Some(value) = number("score_value") else {
                    self.notice = "측정값을 숫자로 입력하세요.".into();
                    cx.notify();
                    return;
                };
                let board = self
                    .room
                    .as_ref()
                    .map(|r| r["scoreboard"].clone())
                    .unwrap_or(Value::Null);
                let metric = array(&board, "metrics")
                    .into_iter()
                    .find(|m| m["id"] == self.chat.metric);
                let Some(metric) = metric else {
                    self.notice = "평가할 KPI를 선택하세요.".into();
                    cx.notify();
                    return;
                };
                self.request("POST",format!("/api/rooms/{}/assessments",self.room_id()),json!({"collaboration_id":self.chat.flow,"metric_id":self.chat.metric,"value":value,"expected_revision":metric["revision"],"evidence":self.field("score_evidence",cx),"moderator_id":self.chat.moderator,"auditor_id":self.chat.auditor,"client_id":key()}),"assessment",cx);
            }
            "feedback" => {
                let task = self
                    .tasks()
                    .into_iter()
                    .find(|t| t["id"] == self.chat.feedback_task);
                if let Some(task) = task {
                    let rating = self.field("feedback_rating", cx).parse::<u8>().unwrap_or(0);
                    self.request("POST",format!("/api/tasks/{}/feedback",self.chat.feedback_task),json!({"subject_kind":if self.chat.feedback_human{"human"}else{"agent"},"subject_id":task[if self.chat.feedback_human{"requester_id"}else{"agent_id"}],"dimension":if self.chat.feedback_human{"delegation"}else{"execution"},"rating":rating,"evidence":self.field("feedback_quote",cx),"improvement":self.field("feedback_improvement",cx),"client_id":key()}),"feedback",cx);
                }
            }
            "dispute" => self.request(
                "POST",
                format!("/api/feedback/{}/disputes", self.chat.dispute),
                json!({"text":self.field("dispute_text",cx)}),
                "feedback",
                cx,
            ),
            _ => {}
        }
    }
    pub(super) fn chat_members(&self) -> Vec<Value> {
        self.room
            .as_ref()
            .map(|r| array(r, "members"))
            .unwrap_or_default()
            .into_iter()
            .filter(|m| m["kind"] == "agent" && m["draining"] != 1)
            .map(|m| m["profile"].clone())
            .collect()
    }
    fn person_name(&self, id: &str) -> String {
        if id.is_empty() {
            return "없음".into();
        }
        for m in self
            .room
            .as_ref()
            .map(|r| array(r, "members"))
            .unwrap_or_default()
        {
            if m["profile"]["id"] == id {
                return text(&m["profile"], "name");
            }
        }
        "이전 참가자".into()
    }
    pub(super) fn conversation_text(&self, cx: &App) -> String {
        self.composer.read(cx).value()
    }
    pub(super) fn send_conversation(&mut self, cx: &mut Context<Self>) {
        self.submit_conversation(false, cx);
    }
    fn submit_conversation(&mut self, confirm: bool, cx: &mut Context<Self>) {
        if self.pending || self.composer.read(cx).is_composing() {
            return;
        }
        if self.chat.sync.needs_web() {
            self.chat.public_review = None;
            self.notice = "첨부 또는 요청 모델이 있습니다. 웹 작성창에서 확인하고 전송하세요.".into();
            cx.notify();
            return;
        }
        let body = self.conversation_text(cx);
        if body.trim().is_empty() || self.room_id().is_empty() {
            return;
        }
        if body.chars().count() > 6000 {
            self.notice =
                "요청은 6,000자까지 보낼 수 있습니다. 본문을 줄여주세요. 초안은 유지됩니다.".into();
            cx.notify();
            return;
        }
        let mut payload = match self.chat.compose_payload(&body) {
            Ok(payload) => payload,
            Err(message) => {
                self.notice = message.into();
                cx.notify();
                return;
            }
        };
        let pinned = self.chat.mode && !self.chat.history_chat_id.is_empty();
        if pinned {
            if self.drafts.room != self.room_id() || !self.chat.sync.atomic {
                self.notice = "초안 동기화를 확인하세요. 최신 호스트가 필요합니다.".into();
                cx.notify();
                return;
            }
            let Some(revision) = self.chat.sync.send_revision(&self.current_draft(cx)) else {
                self.autosave_drafts(true, cx);
                self.notice =
                    "초안 저장과 충돌 확인을 마친 뒤 다시 보내세요. 아직 전송하지 않았습니다."
                        .into();
                cx.notify();
                return;
            };
            payload["draft_revision"] = json!(revision);
        }
        let signature = format!("{}:{}:{}", self.room_id(), self.chat.mode, payload);
        if signature != self.chat.signature {
            self.chat.signature = signature;
            self.chat.request_key = key();
        }
        payload["client_id"] = json!(self.chat.request_key);
        let snapshot = json!({
          "account":self.auth["me"]["id"], "room":self.room_id(), "task":self.chat.mode,
          "payload":payload, "attachment_change":self.chat.attachment_change
        });
        if !self.chat.review_share(&body, snapshot, confirm) {
            self.notice = "과거 대화가 포함된 본문의 공개 범위를 확인하세요.".into();
            cx.notify();
            return;
        }
        self.chat.sent_text = body;
        self.chat.sent_attachment = self.chat.mode.then_some(self.chat.attachment_change);
        let (path, kind) = if self.chat.mode {
            ("collaborations", "collaboration")
        } else {
            ("messages", "message")
        };
        self.request(
            "POST",
            format!("/api/rooms/{}/{path}", self.room_id()),
            payload,
            kind,
            cx,
        );
        if self.pending {
            self.chat.sync.submitting = pinned;
            self.pending_chat_room = self.room_id();
        }
    }
    fn chat_role(
        &self,
        role: &'static str,
        label: &str,
        value: &str,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        button(
            SharedString::from(format!("role-{role}")),
            format!(
                "{label} · {}",
                if value.is_empty() {
                    "선택 안 함".into()
                } else {
                    self.person_name(value)
                }
            ),
        )
        .on_click(cx.listener(move |this, _, _, cx| {
            this.chat.picker = if this.chat.picker == role {
                String::new()
            } else {
                role.into()
            };
            cx.notify();
        }))
    }
    fn chat_people(&self, cx: &mut Context<Self>) -> Div {
        let mut list = div().flex().flex_wrap().gap_2().p_2().bg(rgb(0xe8f1ed));
        if self.chat_members().is_empty() {
            return list
                .child(caption("이 작업실에 요청을 받을 작업자가 없습니다."))
                .child(
                    primary_button("chat-add-worker", "작업자 추가")
                        .on_click(cx.listener(|this, _, _, cx| this.open("members", cx))),
                );
        }
        for a in std::iter::once(json!({"id":"","name":"선택 해제"})).chain(self.chat_members())
        {
            let id = text(&a, "id");
            let role = self.chat.picker.clone();
            let capability = match a["capability_status"].as_str().unwrap_or("") {
                "orca" => "Orca",
                "codex" => "Codex",
                "local_api" => "로컬 API",
                _ => "로컬 검사",
            };
            list = list.child(
                button(
                    SharedString::from(format!("pick-{}-{id}", role)),
                    format!("{} · {capability}", text(&a, "name")),
                )
                .on_click(cx.listener(move |this, _, _, cx| {
                    match role.as_str() {
                        "worker" => this.chat.recipient = id.clone(),
                        "reviewer" => this.chat.reviewer = id.clone(),
                        "moderator" => this.chat.moderator = id.clone(),
                        "auditor" => this.chat.auditor = id.clone(),
                        _ => {}
                    }
                    this.chat.picker.clear();
                    cx.notify();
                })),
            );
            if a["owner_id"] == self.catalog["me"]["id"] {
                let aid = text(&a, "id");
                let mut config = a["skill_config"].clone();
                config["revision"] = a["revision"].clone();
                list = list.child(
                    button(
                        SharedString::from(format!("skills-{aid}")),
                        format!("{} 스킬", text(&a, "name")),
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.chat.skill_agent = aid.clone();
                        this.chat.skill_config = config.clone();
                        this.chat.form = "skills".into();
                        this.chat.picker.clear();
                        cx.notify();
                    })),
                );
            }
        }
        list
    }
    pub(super) fn prose(&self, id: &str, body: &str, cx: &mut Context<Self>) -> Div {
        self.prose_details(id, body, false, cx)
    }
    pub(super) fn prose_details(
        &self,
        id: &str,
        body: &str,
        always: bool,
        cx: &mut Context<Self>,
    ) -> Div {
        let expanded = self.chat.expanded.contains(id);
        let shown = if expanded {
            short(body, 12000)
        } else {
            short(
                body.lines().find(|s| !s.trim().is_empty()).unwrap_or(""),
                96,
            )
        };
        let mut content = div()
            .text_size(px(theme::current().prose_font))
            .line_height(px(theme::current().prose_line))
            .child(shown);
        if always || body.chars().count() > 96 || body.lines().count() > 1 {
            let id = id.to_owned();
            let copy = body.to_owned();
            let copy_id = id.clone();
            content = content.child(
                div()
                    .flex()
                    .gap_2()
                    .child(
                        quiet_button(
                            SharedString::from(format!("expand-{id}")),
                            if expanded {
                                "▲ 닫기"
                            } else {
                                "▶ 상세 · 근거"
                            },
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            if !this.chat.expanded.remove(&id) {
                                this.chat.expanded.insert(id.clone());
                            }
                            cx.notify();
                        })),
                    )
                    .when(expanded, |d| {
                        d.child(
                            quiet_button(
                                SharedString::from(format!("copy-{}", copy_id)),
                                "전체 복사",
                            )
                            .on_click(move |_, _, cx| {
                                cx.write_to_clipboard(ClipboardItem::new_string(copy.clone()))
                            }),
                        )
                    }),
            );
        }
        content
    }
    fn task_card(&self, t: &Value, cx: &mut Context<Self>) -> Div {
        let id = text(t, "id");
        let state = text(t, "state");
        let r = &t["result"];
        let body = if !text(r, "text").is_empty() {
            public_display(&text(r, "text"))
        } else if !text(r, "reason").is_empty() {
            text(r, "reason")
        } else if state == "completed" {
            format!(
                "로컬 문서 검사 · {}자 · 확인 항목 {}개",
                r["characters"], r["findings"]
            )
        } else {
            "응답을 기다리는 중입니다.".into()
        };
        let provider = r["engine"].as_str().unwrap_or("로컬 검사");
        let members = self.room.as_ref().map(|r| array(r, "members"));
        let members = members.unwrap_or_default();
        let worker = members
            .iter()
            .find(|m| m["participant_id"] == t["agent_id"]);
        let title = text(t, "title");
        let mut card = div()
            .flex_1()
            .min_w_0()
            .flex()
            .flex_col()
            .gap_2()
            .child(
                div()
                    .flex()
                    .gap_2()
                    .child(
                        div()
                            .font_weight(FontWeight::MEDIUM)
                            .child(text(t, "agent_name")),
                    )
                    .child(
                        caption(label(&state).to_owned())
                            .when(state == "failed", |d| d.text_color(rgb(0xb91c1c))),
                    ),
            )
            .child(
                caption(if self.chat.expanded.contains(&id) {
                    format!("{provider} · {title}")
                } else {
                    title
                })
                .truncate(),
            )
            .child(self.prose_details(&id, &body, true, cx));
        let mut actions = div().flex().flex_wrap().gap_2();
        if state == "completed" {
            let tid = id.clone();
            actions = actions.child(
                quiet_button(
                    SharedString::from(format!("reference-{id}")),
                    "결과로 후속 요청",
                )
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.chat.set_mode(true);
                    this.chat.source_task = tid.clone();
                    this.chat.source_message.clear();
                    this.chat.clear_history();
                    this.chat.scroll.scroll_to_bottom();
                    cx.notify();
                })),
            );
        }
        if t["can_stop"] == true && matches!(state.as_str(), "queued" | "running") {
            let tid = id.clone();
            actions = actions.child(
                button(SharedString::from(format!("stop-chat-{id}")), "중지 요청").on_click(
                    cx.listener(move |this, _, _, cx| {
                        this.request(
                            "POST",
                            format!("/api/tasks/{tid}/stop"),
                            json!({}),
                            "chat-stop",
                            cx,
                        )
                    }),
                ),
            );
        }
        if self.chat.expanded.contains(&id) {
            let fid = id.clone();
            actions = actions.child(
                button(SharedString::from(format!("feedback-{id}")), "과업 피드백").on_click(
                    cx.listener(move |this, _, _, cx| {
                        this.chat.feedback_task = fid.clone();
                        this.chat.form = "feedback".into();
                        cx.notify();
                    }),
                ),
            );
        }
        card = card.child(actions);
        div()
            .px_1()
            .py_2()
            .flex()
            .items_start()
            .gap_3()
            .children(worker.map(|m| self.face(&m["profile"], 40.).flex_shrink_0()))
            .child(card)
    }
    pub(super) fn conversation_view(&mut self, cx: &mut Context<Self>) -> AnyElement {
        let search = self.field("chat_search", cx).to_lowercase();
        let room = self.room.clone().unwrap_or(Value::Null);
        let mut timeline = div()
            .w_full()
            .max_w(px(theme::current().chat_width))
            .flex()
            .flex_col()
            .gap_6()
            .py_5();
        for approval in array(&room, "approvals") {
            if self.selected_task.is_empty()
                || attention::root_task(&room, &text(&approval, "task_id"))
                    == attention::root_task(&room, &self.selected_task)
            {
                timeline = timeline.child(self.approval_card(&approval, cx));
            }
        }
        let mut entries: Vec<(f64, bool, Value)> = array(&room, "messages")
            .into_iter()
            .map(|v| (v["created"].as_f64().unwrap_or(0.), false, v))
            .chain(
                self.tasks()
                    .into_iter()
                    .map(|v| (v["created"].as_f64().unwrap_or(0.), true, v)),
            )
            .collect();
        entries.sort_by(|a, b| a.0.total_cmp(&b.0));
        let focused_flow = array(&room, "collaborations").into_iter().find(|f| {
            f["worker_task_id"] == self.selected_task || f["review_task_id"] == self.selected_task
        });
        if let Some(flow) = focused_flow.as_ref().filter(|f| {
            !array(&room, "messages")
                .iter()
                .any(|m| m["id"] == f["message_id"])
        }) {
            timeline = timeline.child(
                div()
                    .p_3()
                    .bg(rgb(theme::current().message))
                    .flex()
                    .flex_col()
                    .gap_2()
                    .child(caption("원래 요청 · 최근 대화 범위 밖"))
                    .child(self.prose(
                        &format!("flow-request-{}", text(flow, "id")),
                        &text(flow, "request_text"),
                        cx,
                    ))
                    .child(caption(format!(
                        "{} · {}",
                        flow_label(&text(flow, "state")),
                        text(flow, "note")
                    ))),
            );
        }
        if !self.selected_task.is_empty() {
            timeline = timeline.child(button("show-all-tasks", "← 전체 대화로 돌아가기").on_click(
                cx.listener(|this, _, _, cx| {
                    this.selected_task.clear();
                    cx.notify();
                }),
            ));
        }
        for (_, task, item) in entries {
            if !self.selected_task.is_empty() {
                let belongs = if task {
                    item["id"] == self.selected_task
                        || focused_flow.as_ref().is_some_and(|f| {
                            f["worker_task_id"] == item["id"] || f["review_task_id"] == item["id"]
                        })
                } else {
                    focused_flow
                        .as_ref()
                        .is_some_and(|f| f["message_id"] == item["id"])
                };
                if !belongs {
                    continue;
                }
            }
            if !search.is_empty() && !item.to_string().to_lowercase().contains(&search) {
                continue;
            }
            if task {
                timeline = timeline.child(self.task_card(&item, cx));
                continue;
            }
            let id = text(&item, "id");
            let mid = id.clone();
            let flow = array(&room, "collaborations")
                .into_iter()
                .find(|f| f["message_id"] == id);
            let mut card = div()
                .p_3()
                .rounded_md()
                .bg(rgb(theme::current().message))
                .when(theme::mantine(), |d| {
                    d.border_1().border_color(rgb(theme::current().border))
                })
                .flex()
                .flex_col()
                .gap_2()
                .child(
                    div()
                        .text_size(px(12.))
                        .text_color(rgb(theme::current().muted))
                        .child(format!(
                            "{} → {}",
                            text(&item, "sender_name"),
                            text(&item, "target_name")
                        )),
                )
                .child(self.prose(&id, &text(&item, "body"), cx));
            if let Some(f) = flow {
                let state = text(&f, "state");
                let fid = text(&f, "id");
                card = card.child(caption(format!(
                    "{} · {}",
                    flow_label(&state),
                    text(&f, "note")
                )));
                if !text(&f, "context_text").is_empty() {
                    card = card.child(self.prose(
                        &format!("context-{fid}"),
                        &format!("참조 맥락 ▶\n{}", text(&f, "context_text")),
                        cx,
                    ));
                }
                for check in array(&f, "checks") {
                    card = card.child(
                        div()
                            .p_2()
                            .bg(rgb(0xfff2d6))
                            .child(caption(format!("모더레이터 · {}", text(&check, "action"))))
                            .child(self.prose(
                                &text(&check, "id"),
                                &format!(
                                    "{}\n{}\n관찰 근거: {}",
                                    text(&check, "reason"),
                                    text(&check, "correction"),
                                    short(&text(&check, "observed"), 400)
                                ),
                                cx,
                            )),
                    );
                }
                if f["can_stop"] == true
                    && matches!(state.as_str(), "working" | "reviewing" | "held" | "blocked")
                {
                    card = card.child(
                        button(
                            SharedString::from(format!("flow-stop-{fid}")),
                            "전체 흐름 중지",
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.request(
                                "POST",
                                format!("/api/collaborations/{fid}/stop"),
                                json!({}),
                                "chat-stop",
                                cx,
                            )
                        })),
                    );
                }
            } else {
                card = card.child(
                    quiet_button(
                        SharedString::from(format!("reply-{id}")),
                        "이 메시지로 작업 요청",
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.chat.set_mode(true);
                        this.chat.source_message = mid.clone();
                        this.chat.source_task.clear();
                        this.chat.clear_history();
                        cx.notify();
                    })),
                );
            }
            timeline = timeline.child(
                div()
                    .w_full()
                    .flex()
                    .justify_end()
                    .child(card.max_w(relative(0.9))),
            );
        }
        let recipient = self
            .chat_members()
            .into_iter()
            .find(|a| a["id"] == self.chat.recipient);
        let inspection_only = recipient
            .as_ref()
            .is_some_and(|a| a["capability_status"] == "configured_only");
        let mut controls = div()
            .w_full()
            .max_w(px(theme::current().chat_width))
            .flex()
            .flex_col()
            .gap_2()
            .p_2()
            .rounded(px(theme::current().composer_radius))
            .border_1()
            .border_color(rgb(theme::current().border))
            .bg(rgb(0xffffff));
        if self.chat.mode {
            if let Some(agent) = &recipient {
                let mut readiness = div()
                    .flex()
                    .flex_wrap()
                    .items_center()
                    .gap_2()
                    .child(caption(connections::capability(agent)));
                if inspection_only && agent["owner_id"] == self.auth["me"]["id"] {
                    readiness =
                        readiness.child(quiet_button("composer-connect", "LLM 연결").on_click(
                            cx.listener(|this, _, _, cx| {
                                this.selected_agent = this.chat.recipient.clone();
                                this.open_connections(cx);
                            }),
                        ));
                } else if !text(&agent["binding"], "model").is_empty() {
                    readiness = readiness.child(caption(text(&agent["binding"], "model")));
                }
                if inspection_only || self.disclosure == Disclosure::Composer {
                    controls = controls.child(readiness);
                }
            }
        }
        if self.disclosure == Disclosure::Composer {
            let mut options = div()
                .p_2()
                .rounded_md()
                .bg(rgb(0xfafafa))
                .flex()
                .flex_col()
                .gap_2();
            options = options.child(
                div()
                    .flex()
                    .gap_1()
                    .child(
                        button("chat-mode-message", "일반 대화")
                            .when(!self.chat.mode, |d| d.bg(rgb(theme::current().hover)))
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.chat.set_mode(false);
                                cx.notify();
                            })),
                    )
                    .child(
                        button("chat-mode-task", "작업 요청")
                            .when(self.chat.mode, |d| d.bg(rgb(theme::current().hover)))
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.chat.set_mode(true);
                                cx.notify();
                            })),
                    ),
            );
            if self.chat.mode {
                options = options.child(
                    div()
                        .flex()
                        .flex_wrap()
                        .gap_2()
                        .child(self.chat_role("reviewer", "검토자", &self.chat.reviewer, cx))
                        .child(self.chat_role("moderator", "모더레이터", &self.chat.moderator, cx)),
                );
            }
            options = options.child(caption(
                "Enter 줄바꿈 · Ctrl+Enter 전송 · Ctrl+V 붙여넣기 · Ctrl+Z 되돌리기",
            ));
            controls = controls.child(options);
        }
        if !self.chat.picker.is_empty() {
            controls = controls.child(self.chat_people(cx));
        }
        if !self.chat.source_message.is_empty()
            || !self.chat.source_task.is_empty()
            || !self.chat.history_chat_id.is_empty()
        {
            let reference = if !self.chat.history_chat_id.is_empty() {
                if self.chat.history_label.is_empty() {
                    "과거 대화".to_string()
                } else {
                    self.chat.history_label.clone()
                }
            } else if !self.chat.source_message.is_empty() {
                array(&room, "messages")
                    .into_iter()
                    .find(|m| m["id"] == self.chat.source_message)
                    .map(|m| text(&m, "body"))
                    .unwrap_or_default()
            } else {
                self.tasks()
                    .into_iter()
                    .find(|t| t["id"] == self.chat.source_task)
                    .map(|t| text(&t["result"], "text"))
                    .unwrap_or_default()
            };
            controls = controls.child(
                div()
                    .flex()
                    .gap_2()
                    .child(caption(format!(
                        "{} · {}",
                        if self.chat.mode {
                            "작업 첨부"
                        } else {
                            "작업용 보관"
                        },
                        short(&reference, 72)
                    )))
                    .when(!self.chat.history_chat_id.is_empty(), |d| {
                        d.child(
                            button("history-check", "첨부 확인")
                                .on_click(cx.listener(|this, _, _, cx| this.check_attachment(cx))),
                        )
                    })
                    .child(button("clear-reference", "참조 해제").on_click(cx.listener(
                        |this, _, _, cx| {
                            this.chat.source_message.clear();
                            this.chat.clear_history();
                            this.chat.source_task.clear();
                            cx.notify();
                        },
                    ))),
            );
        }
        if let Some(check) = &self.chat.public_review {
            let room_name = text(&room["room"], "name");
            let id = self.room_id();
            let tag: String = id
                .chars()
                .skip(id.chars().count().saturating_sub(6))
                .collect();
            let visible = if check["task"] == true {
                text(&check["payload"], "text")
            } else {
                text(&check["payload"], "body")
            };
            controls = controls.child(
                div()
                    .flex()
                    .flex_col()
                    .p_2()
                    .gap_1()
                    .bg(rgb(0xfff2d6))
                    .child(caption(format!(
                        "{room_name} #{tag} · 아래 본문은 이 방 참여자 모두에게 보입니다."
                    )))
                    .child(
                        div()
                            .id("public-text")
                            .max_h(px(128.))
                            .overflow_y_scroll()
                            .whitespace_normal()
                            .child(visible),
                    )
                    .child(
                        div()
                            .flex()
                            .flex_wrap()
                            .gap_2()
                            .child(button("public-back", "돌아가서 수정").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.chat.public_review = None;
                                    this.notice.clear();
                                    cx.notify();
                                },
                            )))
                            .child(button("public-send", "방에 공개하고 보내기").on_click(
                                cx.listener(|this, _, _, cx| this.submit_conversation(true, cx)),
                            )),
                    ),
            );
        }
        controls = controls.child(self.composer.clone()).child(
            div()
                .flex()
                .items_center()
                .gap_1()
                .child(self.disclosure(
                    "composer-options",
                    if self.chat.mode {
                        "작업 요청"
                    } else {
                        "일반 대화"
                    },
                    Disclosure::Composer,
                    cx,
                ))
                .when(self.chat.mode, |d| {
                    d.child(self.chat_role("worker", "", &self.chat.recipient, cx))
                })
                .child(div().flex_1())
                .child(caption("Ctrl+Enter"))
                .child(
                    primary_button(
                        "chat-submit",
                        if self.pending {
                            "전송 중…"
                        } else if self.chat.sync.needs_web() {
                            "웹에서 확인"
                        } else if self.chat.mode
                            && !self.chat.history_chat_id.is_empty()
                            && !self.chat.sync.settled(&self.current_draft(cx))
                        {
                            if self.chat.sync.recovered.is_some()
                                || !self.chat.sync.error.is_empty()
                            {
                                "초안 확인"
                            } else {
                                "저장 중…"
                            }
                        } else if contains_imported_text(&self.conversation_text(cx)) {
                            "공개 범위 확인"
                        } else if self.chat.mode && inspection_only {
                            "문서 검사 ↑"
                        } else {
                            "보내기 ↑"
                        },
                    )
                    .on_click(cx.listener(|this, _, _, cx| this.send_conversation(cx))),
                ),
        );
        let timeline = div()
            .id("conversation-timeline")
            .flex_1()
            .min_h_0()
            .overflow_y_scroll()
            .track_scroll(&self.chat.scroll)
            .flex()
            .flex_col()
            .items_center()
            .px_5()
            .child(timeline);
        let composer = div()
            .px_5()
            .pb_3()
            .flex()
            .flex_col()
            .items_center()
            .flex_shrink_0()
            .child(controls)
            .child(
                div()
                    .w_full()
                    .max_w(px(theme::current().chat_width))
                    .pt_1()
                    .child(self.draft_status(cx)),
            );
        let mut root = div()
            .relative()
            .key_context("DorkaChat")
            .flex_1()
            .min_h_0()
            .flex()
            .flex_col()
            .gap_2()
            .on_action(cx.listener(|this, _: &SendConversation, _, cx| this.send_conversation(cx)))
            .when(self.disclosure == Disclosure::Conversation, |d| {
                d.child(
                    div()
                        .p_2()
                        .flex()
                        .flex_col()
                        .gap_2()
                        .child(self.fields["chat_search"].clone())
                        .child(caption("최근 100개 메시지·작업 검색"))
                        .child(self.crew_strip(cx))
                        .child(
                            quiet_button("chat-bottom", "최신으로").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.chat.scroll.scroll_to_bottom();
                                    cx.notify();
                                },
                            )),
                        ),
                )
            })
            .child(timeline)
            .child(composer);
        if !self.chat.form.is_empty() {
            root = root.child(
                div()
                    .id("chat-form-overlay")
                    .when(self.keyboard_surface() == "chat-form", |d| {
                        d.tab_group().track_focus(&self.keyboard.scope)
                    })
                    .absolute()
                    .top(px(8.))
                    .left(px(8.))
                    .right(px(8.))
                    .max_h(px(650.))
                    .overflow_y_scroll()
                    .child(self.collaboration_form(cx)),
            );
        }
        root.into_any_element()
    }
}

#[cfg(test)]
mod attachment_tests {
    use super::Conversation;
    use serde_json::json;
    #[test]
    fn legacy_sharing_needs_one_deliberate_matching_action() {
        let text = "[가져온 과거 대화 · 실행 재개 아님 · codex]\n[user] private";
        let mut chat = Conversation::default();
        let a = json!({"room":"a","body":text});
        let b = json!({"room":"b","body":text});
        assert!(!chat.review_share(text, a.clone(), false));
        assert!(!chat.review_share(text, a.clone(), false));
        assert!(!chat.review_share(text, b.clone(), true));
        assert!(chat.review_share(text, b.clone(), true));
        assert!(!chat.review_share(text, b.clone(), true));
        assert!(!chat.review_share("plain", a.clone(), true));
        assert!(chat.review_share("plain", a, false));
    }
    #[test]
    fn only_pinned_task_references_go_to_the_host() {
        let mut chat = Conversation::default();
        chat.recipient = "agent".into();
        chat.mode = true;
        chat.restore_history(&json!({"history_chat_id":"private"}));
        assert!(chat.compose_payload("request").is_err());
        chat.history_version = "v1".into();
        let payload = chat.compose_payload("request").unwrap();
        assert_eq!(payload["text"], "request");
        assert_eq!(payload["history_chat_id"], "private");
        assert_eq!(payload["history_version"], "v1");
        chat.mode = false;
        assert_eq!(
            chat.compose_payload("hello").unwrap(),
            json!({"body":"hello","target_kind":"all"})
        );
        assert!(chat.has_reference());
    }
}
