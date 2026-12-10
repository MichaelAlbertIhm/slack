#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]
use cowork_client::{Activity, Client, activity, label};
use gpui::{prelude::*, *};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex, mpsc},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use workspace_gpui::{
    Panel, Row, Selected,
    input::{self, Submitted, TextInput},
};

fn text(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or("").to_owned()
}
fn array(v: &Value, key: &str) -> Vec<Value> {
    v[key].as_array().cloned().unwrap_or_default()
}
fn key() -> String {
    format!(
        "native-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    )
}
fn button(id: impl Into<ElementId>, title: impl Into<SharedString>) -> Stateful<Div> {
    div()
        .id(id)
        .px_3()
        .py_2()
        .rounded_md()
        .bg(rgb(0xe6f2ee))
        .text_color(rgb(0x166653))
        .text_size(px(13.))
        .cursor_pointer()
        .hover(|s| s.bg(rgb(0xcce8dd)))
        .child(title.into())
}
fn caption(t: impl Into<SharedString>) -> Div {
    div()
        .text_size(px(12.))
        .text_color(rgb(0x64748b))
        .child(t.into())
}

enum Command {
    Refresh,
    Sessions,
    Request {
        method: String,
        path: String,
        body: Value,
        kind: String,
    },
}
enum Update {
    Auth(Value),
    Snapshot(Value, Option<Value>),
    Sessions(Value),
    Mutation(String, Value),
    Error(String, bool),
}
fn worker(
    mut client: Client,
    selected: Arc<Mutex<String>>,
    commands: mpsc::Receiver<Command>,
    updates: mpsc::SyncSender<Update>,
) {
    loop {
        match commands.recv_timeout(Duration::from_secs(1)) {
            Ok(Command::Request {
                method,
                path,
                body,
                kind,
            }) => {
                let result = client.request(&method, &path, body);
                let update = match result {
                    Ok(v) => {
                        if kind == "room" {
                            *selected.lock().unwrap() = text(&v, "id");
                        }
                        Update::Mutation(kind, v)
                    }
                    Err(e) => Update::Error(e.to_string(), true),
                };
                if updates.send(update).is_err() {
                    break;
                }
            }
            Ok(Command::Sessions) => {
                let update = match client.get("/api/orca/sessions") {
                    Ok(v) => Update::Sessions(v),
                    Err(e) => Update::Error(e.to_string(), false),
                };
                if updates.send(update).is_err() {
                    break;
                }
            }
            Ok(Command::Refresh) | Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
        let result = (|| -> anyhow::Result<_> {
            let auth = client.get("/api/auth/status")?;
            let authenticated = auth["authenticated"] == true;
            updates.send(Update::Auth(auth))?;
            if !authenticated {
                selected.lock().unwrap().clear();
                return Ok(Update::Snapshot(Value::Null, None));
            }
            let catalog = client.get("/api/state")?;
            let mut room_id = selected.lock().unwrap().clone();
            let rooms = array(&catalog, "rooms");
            if !rooms.iter().any(|r| text(r, "id") == room_id) {
                room_id = rooms.first().map(|r| text(r, "id")).unwrap_or_default();
                *selected.lock().unwrap() = room_id.clone();
            }
            let room = if room_id.is_empty() {
                None
            } else {
                Some(client.get(&format!("/api/rooms/{room_id}"))?)
            };
            Ok(Update::Snapshot(catalog, room))
        })();
        let update = result.unwrap_or_else(|e| Update::Error(e.to_string(), false));
        if updates.send(update).is_err() {
            break;
        }
    }
}

struct Desktop {
    rooms: Entity<Panel>,
    team: Entity<Panel>,
    feed: Entity<Panel>,
    sessions: Entity<Panel>,
    composer: Entity<TextInput>,
    fields: HashMap<&'static str, Entity<TextInput>>,
    catalog: Value,
    auth: Value,
    auth_setup: bool,
    room: Option<Value>,
    session_rows: Vec<Value>,
    selected: Arc<Mutex<String>>,
    selected_agent: String,
    selected_task: String,
    selected_session: String,
    document: Option<String>,
    tx: mpsc::SyncSender<Command>,
    rx: mpsc::Receiver<Update>,
    view: String,
    modal: String,
    notice: String,
    online: bool,
    pending: bool,
    last_success: Instant,
    started: Instant,
    assets: PathBuf,
    images: HashMap<String, Arc<RenderImage>>,
    reduced_motion: bool,
    frame: usize,
    last_frame: Instant,
    smoke: bool,
    smoke_stage: u8,
    evidence: Option<PathBuf>,
    trace: Vec<Value>,
    capture_pending: Option<u8>,
    captured: Vec<u8>,
}
impl Desktop {
    fn new(
        client: Client,
        assets: PathBuf,
        smoke: bool,
        evidence: Option<PathBuf>,
        cx: &mut Context<Self>,
    ) -> Self {
        let shared = workspace_gpui::shared_workspace();
        let rooms = cx.new(|_| Panel::new("작업실", shared.clone()));
        let team = cx.new(|_| Panel::new("함께하는 팀", shared.clone()));
        let feed = cx.new(|_| Panel::new("대화 · 방 참가자에게 공개", shared.clone()));
        let sessions = cx.new(|_| Panel::new("이 컴퓨터의 Orca 대화", shared));
        let composer =
            cx.new(|cx| TextInput::new(String::new(), "팀에게 전할 메시지 · Enter로 보내기", cx));
        let fields = [
            "name",
            "role",
            "persona",
            "skills",
            "context",
            "title",
            "body",
            "oauth_path",
        ]
        .into_iter()
        .map(|name| (name, cx.new(|cx| TextInput::new(String::new(), "", cx))))
        .collect();
        let selected = Arc::new(Mutex::new(String::new()));
        let (tx, commands) = mpsc::sync_channel(8);
        let (updates, rx) = mpsc::sync_channel(8);
        let worker_selection = selected.clone();
        std::thread::spawn(move || worker(client, worker_selection, commands, updates));
        cx.subscribe(&rooms, |this, _, event: &Selected, cx| {
            *this.selected.lock().unwrap() = event.0.clone();
            this.room = None;
            this.selected_agent.clear();
            this.selected_task.clear();
            this.refresh(cx);
        })
        .detach();
        cx.subscribe(&team, |this, _, event: &Selected, cx| {
            this.selected_agent = event.0.clone();
            cx.notify();
        })
        .detach();
        cx.subscribe(&feed, |this, _, event: &Selected, cx| {
            if this.view == "tasks" {
                this.selected_task = event.0.clone();
            }
            cx.notify();
        })
        .detach();
        cx.subscribe(&sessions, |this, _, event: &Selected, cx| {
            this.selected_session = event.0.clone();
            cx.notify();
        })
        .detach();
        cx.subscribe(&composer, |this, _, _: &Submitted, cx| this.send_chat(cx))
            .detach();
        cx.spawn(async move |entity, cx| {
            loop {
                cx.background_executor()
                    .timer(Duration::from_millis(100))
                    .await;
                if entity.update(cx, |this, cx| this.tick(cx)).is_err() {
                    break;
                }
            }
        })
        .detach();
        let mut images = HashMap::new();
        for folder in [assets.clone(), assets.join("sora")] {
            if let Ok(files) = std::fs::read_dir(folder) {
                for file in files.flatten() {
                    if file.path().extension().is_some_and(|e| e == "png") {
                        if let Ok(image) = image::open(file.path()) {
                            let mut pixels = image.to_rgba8();
                            for pixel in pixels.pixels_mut() {
                                pixel.0.swap(0, 2);
                            }
                            images.insert(
                                file.file_name().to_string_lossy().to_string(),
                                Arc::new(RenderImage::new(vec![image::Frame::new(pixels)])),
                            );
                        }
                    }
                }
            }
        }
        Self {
            rooms,
            team,
            feed,
            sessions,
            composer,
            fields,
            catalog: Value::Null,
            auth: Value::Null,
            auth_setup: false,
            room: None,
            session_rows: vec![],
            selected,
            selected_agent: String::new(),
            selected_task: String::new(),
            selected_session: String::new(),
            document: None,
            tx,
            rx,
            view: "scene".into(),
            modal: String::new(),
            notice: "Dorka 로그인 상태를 확인하는 중…".into(),
            online: false,
            pending: false,
            last_success: Instant::now(),
            started: Instant::now(),
            assets,
            images,
            reduced_motion: false,
            frame: 0,
            last_frame: Instant::now(),
            smoke,
            smoke_stage: 0,
            evidence,
            trace: vec![],
            capture_pending: None,
            captured: vec![],
        }
    }
    fn refresh(&mut self, cx: &mut Context<Self>) {
        let _ = self.tx.try_send(Command::Refresh);
        cx.notify();
    }
    fn request(
        &mut self,
        method: &str,
        path: String,
        body: Value,
        kind: &str,
        cx: &mut Context<Self>,
    ) {
        if self.pending || !self.online {
            self.notice = "연결과 이전 요청의 응답을 기다려 주세요.".into();
            cx.notify();
            return;
        }
        match self.tx.try_send(Command::Request {
            method: method.into(),
            path,
            body,
            kind: kind.into(),
        }) {
            Ok(()) => {
                self.pending = true;
                self.notice = "요청을 처리하고 있습니다…".into();
            }
            Err(_) => self.notice = "요청 대기열이 가득 찼습니다. 아직 전송하지 않았습니다.".into(),
        }
        cx.notify();
    }
    fn room_id(&self) -> String {
        self.selected.lock().unwrap().clone()
    }
    fn agent(&self) -> Value {
        array(&self.catalog, "agents")
            .into_iter()
            .find(|a| text(a, "id") == self.selected_agent)
            .unwrap_or(Value::Null)
    }
    fn tasks(&self) -> Vec<Value> {
        self.room
            .as_ref()
            .map(|r| array(r, "tasks"))
            .unwrap_or_default()
    }
    fn field(&self, name: &str, cx: &App) -> String {
        self.fields[name].read(cx).value()
    }
    fn set_field(&mut self, name: &'static str, value: String, cx: &mut Context<Self>) {
        self.fields[name].update(cx, |f, cx| f.set(value, cx));
    }
    fn open(&mut self, mode: &str, cx: &mut Context<Self>) {
        self.modal = mode.into();
        if mode == "room" {
            self.set_field("name", String::new(), cx);
        }
        if matches!(mode, "agent" | "edit") {
            let a = if mode == "edit" {
                self.agent()
            } else {
                Value::Null
            };
            for name in ["name", "role"] {
                self.set_field(name, text(&a, name), cx);
            }
            for name in ["persona", "context"] {
                self.set_field(name, text(&a["spec"], name), cx);
            }
            self.set_field(
                "skills",
                array(&a["spec"], "skills")
                    .iter()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>()
                    .join(", "),
                cx,
            );
        }
        if mode == "task" {
            self.document = None;
            self.set_field("title", String::new(), cx);
            self.set_field("body", String::new(), cx);
        }
        if mode == "sessions" {
            self.selected_session = text(&self.agent()["binding"], "orca_session_id");
            self.session_rows.clear();
            self.sessions.update(cx, |p, cx| {
                p.set_rows(vec![Row::new("loading", "Orca 대화를 읽는 중…")], cx)
            });
            if self.tx.try_send(Command::Sessions).is_err() {
                self.notice = "대화 목록을 요청하지 못했습니다.".into();
            }
        }
        cx.notify();
    }
    fn save_modal(&mut self, cx: &mut Context<Self>) {
        match self.modal.as_str() {
            "room" => self.request(
                "POST",
                "/api/rooms".into(),
                json!({"name":self.field("name",cx),"agents":[]}),
                "room",
                cx,
            ),
            "agent" | "edit" => {
                let a = self.agent();
                let editing = self.modal == "edit";
                let mut spec = if editing {
                    a["spec"].clone()
                } else {
                    json!({})
                };
                spec["persona"] = self.field("persona", cx).into();
                spec["context"] = self.field("context", cx).into();
                spec["skills"] = json!(
                    self.field("skills", cx)
                        .split(',')
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                );
                let mut body = json!({"name":self.field("name",cx),"role":self.field("role",cx),"spec":spec,"shared":a["shared"].as_i64()==Some(1),"avatar":"fox"});
                if editing {
                    body["revision"] = a["revision"].clone();
                    body["avatar"] = a["avatar"].clone();
                }
                self.request(
                    if editing { "PUT" } else { "POST" },
                    if editing {
                        format!("/api/agents/{}", self.selected_agent)
                    } else {
                        "/api/agents".into()
                    },
                    body,
                    if editing { "edit" } else { "agent" },
                    cx,
                );
            }
            "task" => {
                let object = self.room.as_ref().and_then(|r| {
                    array(r, "objects")
                        .into_iter()
                        .find(|o| matches!(o["kind"].as_str(), Some("table" | "studio")))
                });
                if let Some(object) = object {
                    let mut content = self.field("body", cx);
                    if let Some(document) = &self.document {
                        if !content.is_empty() {
                            content.push_str("\n\n");
                        }
                        content.push_str(document);
                    }
                    self.request("POST",format!("/api/rooms/{}/tasks",self.room_id()),json!({"agent_id":self.selected_agent,"object_id":object["id"],"title":self.field("title",cx),"text":content,"client_id":key()}),"task",cx);
                }
            }
            "sessions" => {
                if self
                    .session_rows
                    .iter()
                    .any(|s| text(s, "orcaSessionId") == self.selected_session)
                {
                    self.request("PUT",format!("/api/agents/{}/binding",self.selected_agent),json!({"provider":"orca","orca_session_id":self.selected_session,"revision":self.agent()["revision"]}),"binding",cx);
                } else {
                    self.notice = "목록에서 연결할 Orca 대화를 선택하세요.".into();
                }
            }
            _ => {}
        }
    }
    fn send_chat(&mut self, cx: &mut Context<Self>) {
        let body = self.composer.read(cx).value();
        if body.trim().is_empty() || self.room_id().is_empty() {
            return;
        }
        self.request(
            "POST",
            format!("/api/rooms/{}/messages", self.room_id()),
            json!({"body":body,"client_id":key(),"target_kind":"all"}),
            "message",
            cx,
        );
    }
    fn add_member(&mut self, id: String, cx: &mut Context<Self>) {
        self.request(
            "POST",
            format!("/api/rooms/{}/members", self.room_id()),
            json!({"kind":"agent","participant_id":id}),
            "member",
            cx,
        );
    }
    fn rebuild(&mut self, cx: &mut Context<Self>) {
        let rows = array(&self.catalog, "rooms")
            .iter()
            .map(|r| Row::new(text(r, "id"), format!("# {}", text(r, "name"))))
            .collect();
        self.rooms.update(cx, |p, cx| p.set_rows(rows, cx));
        let members = self
            .room
            .as_ref()
            .map(|r| array(r, "members"))
            .unwrap_or_default();
        let agents: Vec<_> = members.iter().filter(|m| m["kind"] == "agent").collect();
        if !agents
            .iter()
            .any(|m| text(&m["profile"], "id") == self.selected_agent)
        {
            self.selected_agent = agents
                .first()
                .map(|m| text(&m["profile"], "id"))
                .unwrap_or_default();
        }
        self.team.update(cx, |p, cx| {
            p.set_rows(
                members
                    .iter()
                    .map(|m| {
                        let a = &m["profile"];
                        Row::new(
                            text(a, "id"),
                            format!(
                                "{}  {}\n{}\n{}",
                                if m["kind"] == "human" { "●" } else { "◈" },
                                text(a, "name"),
                                text(a, "role"),
                                if m["kind"] == "human" {
                                    "참가자".into()
                                } else {
                                    format!(
                                        "소유자 {} · {}",
                                        text(a, "owner_name"),
                                        if a["capability_status"] == "orca" {
                                            "Orca 연결"
                                        } else {
                                            "로컬 집계"
                                        }
                                    )
                                }
                            ),
                        )
                    })
                    .collect(),
                cx,
            )
        });
        let rows = if self.view == "tasks" {
            self.tasks()
                .iter()
                .map(|t| {
                    let r = &t["result"];
                    let result = if !text(r, "reason").is_empty() {
                        text(r, "reason")
                    } else if !text(r, "text").is_empty() {
                        text(r, "text")
                    } else if t["state"] == "completed" {
                        format!("{}자 처리 · 확인 항목 {}개", r["characters"], r["findings"])
                    } else {
                        format!("{}", text(r, "phase"))
                    };
                    Row::new(
                        text(t, "id"),
                        format!(
                            "{}   {}\n{} → {} · 소유자 {}\n{}",
                            label(t["state"].as_str().unwrap_or("")),
                            text(t, "title"),
                            text(t, "requester_name"),
                            text(t, "agent_name"),
                            text(t, "owner_name"),
                            result
                        ),
                    )
                })
                .collect()
        } else {
            self.room
                .as_ref()
                .map(|r| array(r, "messages"))
                .unwrap_or_default()
                .iter()
                .map(|m| {
                    Row::new(
                        text(m, "id"),
                        format!(
                            "{} → {} · 채널 공개\n{}",
                            text(m, "sender_name"),
                            text(m, "target_name"),
                            text(m, "body")
                        ),
                    )
                })
                .collect()
        };
        self.feed.update(cx, |p, cx| {
            p.title = if self.view == "tasks" {
                "작업 결과 · 최근 100개"
            } else {
                "대화 · 방 참가자에게 공개"
            }
            .into();
            p.set_rows(rows, cx);
        });
    }
    fn tick(&mut self, cx: &mut Context<Self>) {
        while let Ok(update) = self.rx.try_recv() {
            match update {
                Update::Auth(auth) => {
                    if self.auth.is_null() {
                        self.notice = text(&auth["google"], "message");
                    }
                    if self.auth["me"]["id"] != auth["me"]["id"] || auth["authenticated"] != true {
                        self.catalog = Value::Null;
                        self.room = None;
                        self.selected.lock().unwrap().clear();
                        self.selected_agent.clear();
                        self.selected_task.clear();
                        self.selected_session.clear();
                        self.session_rows.clear();
                        self.document = None;
                        self.modal.clear();
                        self.composer.update(cx, |f, cx| f.set(String::new(), cx));
                        for (name, field) in &self.fields {
                            if *name != "oauth_path" {
                                field.update(cx, |f, cx| f.set(String::new(), cx));
                            }
                        }
                        self.sessions.update(cx, |p, cx| p.set_rows(vec![], cx));
                        self.trace.clear();
                    }
                    self.auth = auth;
                }
                Update::Snapshot(catalog, room) => {
                    self.catalog = catalog;
                    if room
                        .as_ref()
                        .is_none_or(|r| text(&r["room"], "id") == self.room_id())
                    {
                        self.room = room;
                    }
                    self.online = true;
                    self.last_success = Instant::now();
                    self.rebuild(cx);
                }
                Update::Sessions(v) => {
                    self.session_rows = array(&v, "sessions");
                    let rows = self
                        .session_rows
                        .iter()
                        .map(|s| {
                            Row::new(
                                text(s, "orcaSessionId"),
                                format!(
                                    "{}\n{} · {} · {}",
                                    text(s, "title"),
                                    text(s, "workspace"),
                                    text(s, "agent"),
                                    text(s, "state")
                                ),
                            )
                        })
                        .collect();
                    self.sessions.update(cx, |p, cx| p.set_rows(rows, cx));
                    self.notice =
                        format!("Orca 대화 {}개를 확인했습니다.", self.session_rows.len());
                }
                Update::Mutation(kind, v) => {
                    self.pending = false;
                    self.modal.clear();
                    self.notice = "저장했습니다.".into();
                    if !kind.starts_with("auth") {
                        self.trace.push(json!({"event":kind,"result":v}));
                    }
                    if kind.starts_with("auth") {
                        self.notice = text(&v, "message");
                        if kind == "auth-configure" {
                            self.auth_setup = false;
                        }
                    }
                    if kind == "message" {
                        self.composer.update(cx, |f, cx| f.set(String::new(), cx));
                    }
                    if kind == "task" {
                        self.view = "tasks".into();
                        self.selected_task = text(&v, "id");
                    }
                    if kind == "agent" && !self.room_id().is_empty() {
                        self.add_member(text(&v, "id"), cx);
                    }
                }
                Update::Error(message, mutation) => {
                    self.notice = message;
                    if mutation {
                        self.pending = false;
                    } else {
                        self.online = false;
                    }
                }
            }
            cx.notify();
        }
        if self.last_success.elapsed() > Duration::from_secs(5) && self.online {
            self.online = false;
            cx.notify();
        }
        let active = self
            .tasks()
            .iter()
            .any(|t| matches!(t["state"].as_str(), Some("running" | "queued")));
        if self.view == "scene"
            && active
            && self.online
            && !self.reduced_motion
            && self.last_frame.elapsed() > Duration::from_millis(200)
        {
            self.frame = (self.frame + 1) % 8;
            self.last_frame = Instant::now();
            cx.notify();
        }
        if self.smoke {
            self.smoke_step(cx);
        }
        if let Some(path) = &self.evidence {
            let report = json!({"online":self.online,"authenticated":self.auth["authenticated"],"view":self.view,"modal":self.modal,"rooms":array(&self.catalog,"rooms").len(),
                "agents":array(&self.catalog,"agents").len(),"tasks":self.tasks(),"orca_sessions":self.session_rows.len(),
                "trace":self.trace,"smoke_stage":self.smoke_stage,"notice":self.notice,"native_frames":self.feed.read(cx).paints,"captured_stages":self.captured});
            if let Ok(s) = serde_json::to_string_pretty(&report) {
                let _ = std::fs::write(path, s);
            }
        }
        if self.smoke && self.started.elapsed() > Duration::from_secs(40) {
            cx.quit();
        }
    }
    fn smoke_step(&mut self, cx: &mut Context<Self>) {
        if self.pending || !self.online || self.auth["authenticated"] != true {
            return;
        }
        match self.smoke_stage {
            0 => {
                self.smoke_stage = 1;
                self.request(
                    "POST",
                    "/api/rooms".into(),
                    json!({"name":"네이티브 기능 검증","agents":[]}),
                    "room",
                    cx,
                );
            }
            1 if self.room.is_some() => {
                self.smoke_stage = 2;
                self.request("POST","/api/agents".into(),json!({"name":"소라","role":"자료 검토","spec":{"persona":"근거를 확인하는 검토자","skills":["자료 검토","요약"],"context":"실제 상태와 연출을 구분한다"}}),"agent",cx);
            }
            2 if !self.selected_agent.is_empty() => {
                self.smoke_stage = 3;
                self.composer.update(cx, |f, cx| {
                    f.set("네이티브 UI에서 보낸 실제 로컬 메시지입니다.".into(), cx)
                });
                self.send_chat(cx);
            }
            3 => {
                self.smoke_stage = 4;
                self.open("task", cx);
                self.set_field("title", "검토 파이프라인 확인".into(), cx);
                self.set_field("body", "TODO 확인 필요 ".repeat(3500), cx);
                self.save_modal(cx);
            }
            4 if self.tasks().iter().any(|t| t["state"] == "running") => {
                self.smoke_stage = 5;
                self.view = "scene".into();
                self.trace.push(json!({"event":"running_scene"}));
            }
            5 if self.started.elapsed() > Duration::from_secs(15) => {
                if let Some(t) = self.tasks().into_iter().find(|t| t["state"] == "running") {
                    self.smoke_stage = 6;
                    self.request(
                        "POST",
                        format!("/api/tasks/{}/stop", text(&t, "id")),
                        Value::Null,
                        "stop",
                        cx,
                    );
                }
            }
            6 if self.tasks().iter().any(|t| t["state"] == "stopped") => {
                self.smoke_stage = 7;
                self.open("task", cx);
                self.set_field("title", "완료 결과 확인".into(), cx);
                self.set_field("body", "TODO 확인 필요 네이티브 검증".into(), cx);
                self.document = Some("첫 번째 문단\n\n두 번째 문단 · 줄바꿈 보존".into());
                self.save_modal(cx);
            }
            7 if self.tasks().iter().any(|t| t["state"] == "completed") => {
                self.smoke_stage = 8;
                self.view = "tasks".into();
                self.open("sessions", cx);
            }
            8 if !self.session_rows.is_empty() => {
                self.smoke_stage = 9;
                self.trace.push(
                    json!({"event":"read_only_orca_discovery","count":self.session_rows.len()}),
                );
            }
            9 if self.captured.contains(&9) => {
                self.smoke_stage = 10;
                self.modal.clear();
                self.view = "tasks".into();
                self.rebuild(cx);
                cx.notify();
            }
            10 if self.captured.contains(&10) => {
                self.smoke_stage = 11;
                self.view = "scene".into();
                cx.notify();
            }
            11 if self.captured.contains(&11) => {
                self.smoke_stage = 12;
                self.selected_session = text(&self.session_rows[0], "orcaSessionId");
                self.modal = "sessions".into();
                self.save_modal(cx);
            }
            12 if self.agent()["binding"]["orca_session_id"] == self.selected_session => {
                self.smoke_stage = 13;
                self.trace
                    .push(json!({"event":"binding_persisted_without_sending"}));
                cx.notify();
            }
            _ => {}
        }
    }
    fn field_view(&self, name: &'static str, title: &str) -> Div {
        div()
            .flex()
            .flex_col()
            .gap_1()
            .child(caption(title.to_owned()))
            .child(self.fields[name].clone())
    }
    fn modal_view(&self, cx: &mut Context<Self>) -> AnyElement {
        let title = match self.modal.as_str() {
            "room" => "새 작업실",
            "agent" => "에이전트 프로필 만들기",
            "edit" => "프로필 편집",
            "sessions" => "Orca 대화 연결",
            "task" => "작업 요청",
            "members" => "팀원 추가",
            _ => "",
        };
        let mut content = div().flex().flex_col().gap_3();
        match self.modal.as_str() {
            "room" => content = content.child(self.field_view("name", "작업실 이름")),
            "agent" | "edit" => {
                for (name, title) in [
                    ("name", "이름"),
                    ("role", "역할"),
                    ("persona", "페르소나"),
                    ("skills", "특화 스킬 · 쉼표로 구분"),
                    ("context", "지속 컨텍스트"),
                ] {
                    content = content.child(self.field_view(name, title));
                }
            }
            "task" => {
                let a = self.agent();
                content =
                    content
                        .child(caption(format!(
                            "{} · {}",
                            text(&a, "name"),
                            if a["capability_status"] == "orca" {
                                "선택한 Orca 대화에서 실행"
                            } else {
                                "로컬 문서 집계"
                            }
                        )))
                        .child(self.field_view("title", "제목"))
                        .child(self.field_view("body", "요청 내용 · 한 줄"))
                        .child(button("paste-document", "여러 줄 문서 붙여넣기").on_click(
                            cx.listener(|this, _, _, cx| {
                                match cx.read_from_clipboard().and_then(|item| item.text()) {
                                    Some(document) if !document.trim().is_empty() => {
                                        if document.chars().count() > 100_000 {
                                            this.notice =
                                                "문서는 10만 자 이내로 넣어 주세요.".into();
                                        } else {
                                            this.document = Some(document);
                                            this.notice = "문서의 줄바꿈을 보존했습니다.".into();
                                        }
                                    }
                                    _ => this.notice = "클립보드에 텍스트가 없습니다.".into(),
                                }
                                cx.notify();
                            }),
                        ))
                        .child(caption(
                            "요청과 프로필 맥락이 함께 전달되며 결과는 방에 공개됩니다.",
                        ));
                if let Some(document) = &self.document {
                    content = content
                        .child(caption(format!(
                            "첨부 문서 · {}자 · {}줄",
                            document.chars().count(),
                            document.lines().count()
                        )))
                        .child(
                            div()
                                .id("document-preview")
                                .h(px(100.))
                                .overflow_y_scroll()
                                .p_2()
                                .bg(rgb(0xf1f5f4))
                                .text_size(px(12.))
                                .child(document.clone()),
                        )
                        .child(button("remove-document", "문서 제외").on_click(cx.listener(
                            |this, _, _, cx| {
                                this.document = None;
                                cx.notify();
                            },
                        )));
                }
            }
            "sessions" => {
                content = content
                    .child(caption(
                        "모델·도구 권한과 기존 대화 맥락은 Orca 설정을 따릅니다.",
                    ))
                    .child(div().h(px(260.)).child(self.sessions.clone()))
                    .child(caption(if self.selected_session.is_empty() {
                        "목록에서 연결할 대화를 선택하세요."
                    } else {
                        "선택한 대화로 연결을 저장합니다. 작업 요청 때만 전송합니다."
                    }))
            }
            "members" => {
                for a in array(&self.catalog, "agents") {
                    let id = text(&a, "id");
                    let already = self.room.as_ref().is_some_and(|r| {
                        array(r, "members")
                            .iter()
                            .any(|m| text(m, "participant_id") == id)
                    });
                    if !already {
                        content = content.child(
                            button(
                                SharedString::from(format!("invite-{id}")),
                                format!("+ {} · {}", text(&a, "name"), text(&a, "role")),
                            )
                            .on_click(
                                cx.listener(move |this, _, _, cx| this.add_member(id.clone(), cx)),
                            ),
                        );
                    }
                }
                content = content.child(
                    button("create-profile", "새 프로필 만들기")
                        .on_click(cx.listener(|this, _, _, cx| this.open("agent", cx))),
                );
            }
            _ => {}
        }
        let mut actions =
            div()
                .flex()
                .gap_2()
                .justify_end()
                .child(
                    button("modal-close", "닫기").on_click(cx.listener(|this, _, _, cx| {
                        this.modal.clear();
                        cx.notify();
                    })),
                );
        if self.modal != "members" {
            actions = actions.child(
                button(
                    "modal-save",
                    if self.pending {
                        "처리 중…"
                    } else if self.modal == "task" {
                        "작업 요청"
                    } else {
                        "저장"
                    },
                )
                .on_click(cx.listener(|this, _, _, cx| this.save_modal(cx))),
            );
        }
        div()
            .absolute()
            .inset_0()
            .flex()
            .items_center()
            .justify_center()
            .bg(hsla(0., 0., 0., 0.4))
            .child(
                div()
                    .w(px(620.))
                    .max_h(relative(0.92))
                    .id("modal-scroll")
                    .overflow_y_scroll()
                    .bg(rgb(0xffffff))
                    .rounded_lg()
                    .p_6()
                    .flex()
                    .flex_col()
                    .gap_4()
                    .child(div().text_size(px(22.)).child(title))
                    .child(content)
                    .child(caption(self.notice.clone()))
                    .child(actions),
            )
            .into_any_element()
    }
    fn scene(&self, cx: &mut Context<Self>) -> AnyElement {
        let members = self
            .room
            .as_ref()
            .map(|r| array(r, "members"))
            .unwrap_or_default();
        let tasks = self.tasks();
        let mut cards = div().flex().flex_wrap().gap_3();
        let room_image = self
            .images
            .get("room.png")
            .cloned()
            .map(ImageSource::from)
            .unwrap_or_else(|| self.assets.join("room.png").into());
        let mut stage = div()
            .relative()
            .w_full()
            .h(px(320.))
            .flex_shrink_0()
            .bg(rgb(0x0e1721))
            .rounded_lg()
            .overflow_hidden()
            .child(
                img(room_image)
                    .absolute()
                    .top_0()
                    .left_0()
                    .w_full()
                    .h(px(320.))
                    .object_fit(ObjectFit::Contain),
            );
        for (index, m) in members.iter().filter(|m| m["kind"] == "agent").enumerate() {
            let a = &m["profile"];
            let id = text(a, "id");
            let activity = activity(&tasks, &id);
            let (clip, status, color) = if !self.online {
                ("idle", "연결 끊김 · 마지막 상태", 0x8b95a5)
            } else {
                match activity {
                    Activity::Working => ("work", "실행 중", 0x16846a),
                    Activity::Queued => ("walk", "요청 대기", 0xb37b24),
                    Activity::Attention => ("blocked", "확인 필요", 0xb74c57),
                    Activity::Complete => ("success", "완료", 0x3776b4),
                    Activity::Detached => ("idle", "수신 중지", 0x8b95a5),
                    Activity::Idle => ("idle", "대기 중", 0x8b95a5),
                }
            };
            let count = if clip == "walk" {
                8
            } else if clip == "idle" {
                1
            } else {
                4
            };
            let frame = if self.reduced_motion
                || !self.online
                || !matches!(activity, Activity::Working | Activity::Queued)
            {
                0
            } else {
                self.frame % count
            };
            let path = self.assets.join("sora").join(format!("{clip}-{frame}.png"));
            let sprite = self
                .images
                .get(&format!("{clip}-{frame}.png"))
                .cloned()
                .map(ImageSource::from)
                .unwrap_or_else(|| path.into());
            let actor_id = id.clone();
            stage = stage.child(
                div()
                    .absolute()
                    .left(relative(0.38 + (index % 4) as f32 * 0.12))
                    .top(px(118. + (index / 4) as f32 * 65.))
                    .child(img(sprite.clone()).w(px(72.)).h(px(84.)))
                    .child(
                        button(
                            SharedString::from(format!("stage-{id}")),
                            format!("{} · {status}", text(a, "name")),
                        )
                        .text_size(px(10.))
                        .px_1()
                        .py_1()
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.selected_agent = actor_id.clone();
                            cx.notify();
                        })),
                    ),
            );
            let skills = array(&a["spec"], "skills")
                .iter()
                .filter_map(Value::as_str)
                .take(3)
                .collect::<Vec<_>>()
                .join(" · ");
            cards = cards.child(
                div()
                    .w(px(200.))
                    .bg(rgb(0xffffff))
                    .border_1()
                    .border_color(rgb(color))
                    .rounded_lg()
                    .p_3()
                    .flex()
                    .flex_col()
                    .gap_1()
                    .child(img(sprite).w(px(96.)).h(px(112.)))
                    .child(
                        button(SharedString::from(format!("actor-{id}")), text(a, "name"))
                            .on_click(cx.listener(move |this, _, _, cx| {
                                this.selected_agent = id.clone();
                                cx.notify();
                            })),
                    )
                    .child(caption(text(a, "role")))
                    .child(caption(skills))
                    .child(
                        div()
                            .text_color(rgb(color))
                            .text_size(px(12.))
                            .child(status),
                    ),
            );
        }
        div()
            .id("scene-scroll")
            .size_full()
            .overflow_y_scroll()
            .bg(rgb(0xf1f5f4))
            .p_5()
            .flex()
            .flex_col()
            .gap_4()
            .child(
                div()
                    .flex()
                    .justify_between()
                    .child(div().text_size(px(23.)).child("함께하는 작업실"))
                    .child(
                        button(
                            "motion",
                            if self.reduced_motion {
                                "움직임 켜기"
                            } else {
                                "움직임 줄이기"
                            },
                        )
                        .on_click(cx.listener(|this, _, _, cx| {
                            this.reduced_motion = !this.reduced_motion;
                            cx.notify();
                        })),
                    ),
            )
            .child(caption(
                "실제 작업 상태로 동작을 표시합니다. 소라 v11은 교체 가능한 임시 외형입니다.",
            ))
            .child(stage)
            .child(cards)
            .child(if members.len() < 2 {
                caption("팀원을 추가하고 Orca 대화를 연결해 첫 작업을 시작하세요.")
            } else {
                caption("작업 선택과 상세 결과는 ‘작업·결과’에서 확인할 수 있습니다.")
            })
            .into_any_element()
    }
}
impl Render for Desktop {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        if self.smoke {
            if let Some(frame) = window.take_capture() {
                if let (Some(stage), Some(evidence)) =
                    (self.capture_pending.take(), self.evidence.as_ref())
                {
                    let path = evidence.with_file_name(format!("native-stage-{stage}.png"));
                    if image::save_buffer(
                        path,
                        &frame.rgba,
                        frame.width,
                        frame.height,
                        image::ColorType::Rgba8,
                    )
                    .is_ok()
                    {
                        self.captured.push(stage);
                    }
                }
            }
            if matches!(self.smoke_stage, 0 | 5 | 9 | 10 | 11 | 13)
                && self.online
                && !self.auth.is_null()
                && !self.captured.contains(&self.smoke_stage)
                && self.capture_pending.is_none()
            {
                window.request_capture();
                self.capture_pending = Some(self.smoke_stage);
                cx.notify();
            }
        }
        if self.auth["authenticated"] != true {
            let google = &self.auth["google"];
            let waiting = matches!(google["phase"].as_str(), Some("waiting" | "verifying"));
            return div().size_full().bg(rgb(0xf1f5f2)).font_family("Malgun Gothic")
                .text_color(rgb(0x233348)).flex().items_center().justify_center()
                .child(div().w(px(580.)).p_8().rounded_xl().bg(rgb(0xffffff))
                    .flex().flex_col().gap_4()
                    .child(caption("사람과 에이전트가 함께하는 작업실"))
                    .child(div().text_size(px(40.)).child("Dorka"))
                    .child(div().text_size(px(20.)).child("Google 계정으로 Dorka에 로그인"))
                    .child(caption("Dorka 로그인과 LLM 계정 연결은 별도로 진행합니다."))
                    .child(caption("처음 로그인하면 Dorka 계정이 생성됩니다."))
                    .when(!waiting && google["configured"] == true, |d| d.child(
                        button("google-sign-in", "Google로 계속하기").on_click(cx.listener(|this, _, _, cx| {
                            this.request("POST", "/api/auth/google/start".into(), Value::Null, "auth-start", cx);
                        }))))
                    .when(waiting, |d| d.child(caption("시스템 브라우저에서 로그인 중…"))
                        .child(button("google-cancel", "로그인 취소").on_click(cx.listener(|this, _, _, cx| {
                            this.request("POST", "/api/auth/google/cancel".into(), Value::Null, "auth-cancel", cx);
                        }))))
                    .child(caption(text(google, "message")))
                    .when(!waiting && google["configured"] == true, |d| d.child(
                        button("google-settings", "로그인 설정").on_click(cx.listener(|this, _, _, cx| {
                            this.auth_setup = !this.auth_setup;
                            cx.notify();
                        }))))
                    .when(!waiting && (google["configured"] != true || self.auth_setup), |d| d.child(div().mt_4().flex().flex_col().gap_2()
                        .child(caption("개발용 Google OAuth 설정 · 데스크톱 앱 클라이언트"))
                        .child(self.field_view("oauth_path", "내려받은 OAuth JSON 파일 경로"))
                        .child(button("google-configure", "설정 저장").on_click(cx.listener(|this, _, _, cx| {
                            this.request("POST", "/api/auth/google/configure".into(),
                                json!({"path":this.field("oauth_path", cx).trim().trim_matches('"')}), "auth-configure", cx);
                        })))))
                    .child(caption(self.notice.clone())));
        }
        let a = self.agent();
        let have_agent = !a.is_null();
        let title = self
            .room
            .as_ref()
            .map(|r| text(&r["room"], "name"))
            .unwrap_or("새 작업실을 만들어 보세요".into());
        let mut toolbar = div().flex().gap_2();
        for (id, title) in [
            ("scene", "작업실"),
            ("chat", "대화"),
            ("tasks", "작업·결과"),
        ] {
            toolbar = toolbar.child(
                button(id, title)
                    .when(self.view == id, |d| d.bg(rgb(0xb8dfce)))
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.view = id.into();
                        this.rebuild(cx);
                        cx.notify();
                    })),
            );
        }
        let mut right = div()
            .w(px(260.))
            .flex_shrink_0()
            .bg(rgb(0xffffff))
            .flex()
            .flex_col()
            .p_3()
            .gap_3()
            .child(div().flex_1().min_h_0().child(self.team.clone()))
            .child(
                button("members", "+ 팀원 추가")
                    .on_click(cx.listener(|this, _, _, cx| this.open("members", cx))),
            );
        if have_agent {
            right = right
                .child(caption(format!("선택: {}", text(&a, "name"))))
                .child(
                    button("profile", "프로필 편집")
                        .on_click(cx.listener(|this, _, _, cx| this.open("edit", cx))),
                )
                .child(
                    button("orca", "Orca 대화 연결")
                        .on_click(cx.listener(|this, _, _, cx| this.open("sessions", cx))),
                )
                .child(
                    button("new-task", "작업 요청")
                        .on_click(cx.listener(|this, _, _, cx| this.open("task", cx))),
                )
                .child(
                    button("drain", "수신 중지").on_click(cx.listener(|this, _, _, cx| {
                        this.request(
                            "POST",
                            format!(
                                "/api/rooms/{}/agents/{}/drain",
                                this.room_id(),
                                this.selected_agent
                            ),
                            Value::Null,
                            "drain",
                            cx,
                        )
                    })),
                )
                .child(
                    button("ready", "수신 재개").on_click(cx.listener(|this, _, _, cx| {
                        this.request(
                            "POST",
                            format!(
                                "/api/rooms/{}/agents/{}/ready",
                                this.room_id(),
                                this.selected_agent
                            ),
                            Value::Null,
                            "ready",
                            cx,
                        )
                    })),
                )
                .child(
                    button("remove", "방에서 제외").on_click(cx.listener(|this, _, _, cx| {
                        this.request(
                            "DELETE",
                            format!(
                                "/api/rooms/{}/members/agent/{}",
                                this.room_id(),
                                this.selected_agent
                            ),
                            Value::Null,
                            "remove",
                            cx,
                        )
                    })),
                );
        }
        let main = if self.view == "scene" {
            self.scene(cx)
        } else {
            self.feed.clone().into_any_element()
        };
        let mut center = div()
            .flex_1()
            .min_w_0()
            .flex()
            .flex_col()
            .gap_2()
            .p_3()
            .child(toolbar)
            .child(div().flex_1().min_h_0().child(main));
        if self.view == "chat" {
            center = center
                .child(caption(
                    "방 전체에게 · Orca 실행은 작업 요청으로 시작합니다.",
                ))
                .child(
                    div()
                        .flex()
                        .gap_2()
                        .child(div().flex_1().child(self.composer.clone()))
                        .child(
                            button("send", "보내기")
                                .on_click(cx.listener(|this, _, _, cx| this.send_chat(cx))),
                        ),
                );
        }
        if self.view == "tasks" {
            let selected = self
                .tasks()
                .into_iter()
                .find(|t| text(t, "id") == self.selected_task);
            if let Some(task) = selected {
                center = center
                    .child(caption(format!(
                        "선택: {} · {}",
                        text(&task, "title"),
                        label(task["state"].as_str().unwrap_or(""))
                    )))
                    .child(button("copy-result", "결과 복사").on_click(cx.listener(
                        |this, _, _, cx| {
                            if let Some(t) = this
                                .tasks()
                                .iter()
                                .find(|t| text(t, "id") == this.selected_task)
                            {
                                cx.write_to_clipboard(ClipboardItem::new_string(
                                    t["result"].to_string(),
                                ));
                            }
                        },
                    )));
                if matches!(
                    task["state"].as_str(),
                    Some("queued" | "running" | "stop_requested")
                ) {
                    center = center.child(button("stop-task", "선택 작업 수신 중지").on_click(
                        cx.listener(|this, _, _, cx| {
                            this.request(
                                "POST",
                                format!("/api/tasks/{}/stop", this.selected_task),
                                Value::Null,
                                "stop",
                                cx,
                            )
                        }),
                    ));
                }
            }
            center = center.child(caption(
                "Orca의 실행 중지는 Orca에서 직접 수행하세요. 토큰·비용은 아직 수집하지 않습니다.",
            ));
        }
        let mut root = div()
            .size_full()
            .relative()
            .flex()
            .flex_col()
            .bg(rgb(0xf3f6f8))
            .text_color(rgb(0x233348))
            .font_family("Malgun Gothic")
            .child(
                div()
                    .h(px(64.))
                    .flex_shrink_0()
                    .bg(rgb(0x173c36))
                    .text_color(rgb(0xffffff))
                    .px_5()
                    .flex()
                    .items_center()
                    .justify_between()
                    .child(
                        div()
                            .flex()
                            .gap_4()
                            .child(div().text_size(px(24.)).child("Dorka"))
                            .child(div().text_size(px(16.)).child(title)),
                    )
                    .child(
                        div()
                            .flex()
                            .gap_3()
                            .items_center()
                            .child(text(&self.auth["me"], "name"))
                            .child(button("logout", "로그아웃").on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.request(
                                        "POST",
                                        "/api/auth/logout".into(),
                                        Value::Null,
                                        "auth-logout",
                                        cx,
                                    );
                                },
                            )))
                            .child(if self.online {
                                "● 연결됨"
                            } else {
                                "○ 연결 확인 중"
                            })
                            .child(
                                button("refresh", "새로고침")
                                    .on_click(cx.listener(|this, _, _, cx| this.refresh(cx))),
                            ),
                    ),
            )
            .child(
                div()
                    .flex_1()
                    .min_h_0()
                    .flex()
                    .child(
                        div()
                            .w(px(225.))
                            .flex_shrink_0()
                            .p_3()
                            .bg(rgb(0xe9efed))
                            .flex()
                            .flex_col()
                            .gap_3()
                            .child(caption("사람과 에이전트의 작업실"))
                            .child(div().flex_1().min_h_0().child(self.rooms.clone()))
                            .child(
                                button("new-room", "+ 작업실 만들기")
                                    .on_click(cx.listener(|this, _, _, cx| this.open("room", cx))),
                            )
                            .child(caption("Dorka 계정 · 연결은 사용자별로 관리")),
                    )
                    .child(center)
                    .child(right),
            )
            .child(
                div()
                    .h(px(38.))
                    .px_4()
                    .flex()
                    .items_center()
                    .bg(rgb(0xe8eeeb))
                    .text_size(px(12.))
                    .child(self.notice.clone()),
            );
        if !self.modal.is_empty() {
            root = root.child(self.modal_view(cx));
        }
        root
    }
}
fn main() {
    let args: Vec<String> = std::env::args().collect();
    let value = |flag: &str| {
        args.iter()
            .position(|a| a == flag)
            .and_then(|i| args.get(i + 1))
            .cloned()
    };
    let installation = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(PathBuf::from));
    let resource = |relative: &str| {
        installation
            .as_ref()
            .map(|p| p.join(relative))
            .filter(|p| p.exists())
            .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(relative))
    };
    let host = value("--host")
        .map(PathBuf::from)
        .unwrap_or_else(|| resource("host/desktop_host.py"));
    let python = value("--python").unwrap_or("python".into());
    let data = value("--data").map(PathBuf::from).unwrap_or_else(|| {
        PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or(".".into()))
            .join("CoworkDesktop/data")
    });
    let assets = value("--assets")
        .map(PathBuf::from)
        .unwrap_or_else(|| resource("assets"));
    let evidence = value("--evidence").map(PathBuf::from);
    let smoke = args.iter().any(|a| a == "--smoke");
    let client = match Client::start(&PathBuf::from(python), &host, &data) {
        Ok(c) => c,
        Err(e) => {
            let _ = std::fs::write(
                std::env::temp_dir().join("cowork-desktop-error.txt"),
                e.to_string(),
            );
            return;
        }
    };
    Application::new().run(move |cx| {
        input::bind(cx);
        let bounds = if smoke {
            Bounds::new(point(px(-12000.), px(200.)), size(px(1360.), px(900.)))
        } else {
            Bounds::centered(None, size(px(1360.), px(900.)), cx)
        };
        cx.open_window(
            WindowOptions {
                focus: false,
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                titlebar: Some(TitlebarOptions {
                    title: Some("Dorka".into()),
                    ..Default::default()
                }),
                ..Default::default()
            },
            |_, cx| cx.new(|cx| Desktop::new(client, assets, smoke, evidence, cx)),
        )
        .unwrap();
        cx.on_window_closed(|cx| {
            if cx.windows().is_empty() {
                cx.quit();
            }
        })
        .detach();
    });
}
