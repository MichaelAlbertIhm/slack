#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]
use cowork_client::{Activity, Client, Host, activity, label};
use field::{self as input, TextInput};
use gpui::{prelude::*, *};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex, mpsc},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use workspace_gpui::{Panel, Row, Selected};
mod attention;
mod characters;
mod connections;
mod conversation;
mod drafts;
#[allow(dead_code)]
mod editor;
#[allow(dead_code)]
mod editor_buffer;
#[allow(dead_code)]
mod field;
mod furniture;
mod history;
mod keyboard;
mod launch;
mod local_api;
mod mission_hud;
mod navigation;
mod pastimes;
mod shell;
mod task_browser;
mod theme;
mod ui;
mod welcome;
mod worker_status;
mod workroom;
mod world3d;
mod world_view;
use characters::Characters;
use ui::{Disclosure, primary_button, quiet_button};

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
    button_base(id, title)
        .when(theme::mantine(), |d| {
            d.bg(rgb(0xffffff))
                .border_color(rgb(theme::current().border))
        })
        .hover(|s| s.bg(rgb(theme::current().hover)))
}
/// A button that stays readable on the dark panels over the workroom.
fn panel_button(button: Stateful<Div>) -> Stateful<Div> {
    button.bg(rgb(0xf5f8f6))
}
fn button_base(id: impl Into<ElementId>, title: impl Into<SharedString>) -> Stateful<Div> {
    div()
        .id(id)
        .tab_index(0)
        .border_2()
        .border_color(gpui::transparent_black())
        .focus(|s| s.border_color(rgb(theme::current().primary)))
        .px_3()
        .py(px(theme::current().button_py))
        .when(theme::mantine(), |d| d.border_1())
        .rounded(px(theme::current().control_radius))
        .bg(gpui::transparent_black())
        .text_color(rgb(theme::current().text))
        .text_size(px(theme::current().ui_font))
        .cursor_pointer()
        .child(title.into())
}
fn caption(t: impl Into<SharedString>) -> Div {
    div()
        .text_size(px(12.))
        .text_color(rgb(theme::current().muted))
        .child(t.into())
}

enum Command {
    /// Begins anew with the person's own host or with the examples.
    Start {
        tour: bool,
    },
    Draft {
        owner: String,
        room: String,
        body: Value,
    },
    Refresh,
    Sessions,
    Request {
        owner: String,
        method: String,
        path: String,
        body: Value,
        kind: String,
    },
}
enum Update {
    Draft {
        owner: String,
        room: String,
        result: Result<Value, String>,
    },
    Auth(Value),
    Snapshot(Value, Option<Value>),
    Sessions(Value),
    Mutation(String, Value),
    Error(String, bool),
    /// The host is gone; nothing works until the next start.
    Down(String),
}
/// The host in use. Without one every request fails and nothing is sent twice.
struct Link(Option<Client>);
impl Link {
    fn request(&mut self, method: &str, path: &str, body: Value) -> anyhow::Result<Value> {
        match &mut self.0 {
            Some(client) => client.request(method, path, body),
            None => anyhow::bail!("연결이 끊겼습니다. 다시 연결해 주세요."),
        }
    }
    fn get(&mut self, path: &str) -> anyhow::Result<Value> {
        self.request("GET", path, Value::Null)
    }
    fn failed(&self) -> bool {
        self.0.as_ref().is_some_and(Client::failed)
    }
}
fn worker(
    hosts: launch::Hosts,
    tour: bool,
    selected: Arc<Mutex<String>>,
    commands: mpsc::Receiver<Command>,
    updates: mpsc::SyncSender<Update>,
) {
    let mut client = Link(None);
    let mut start = Some(tour);
    let mut patience = Duration::ZERO;
    loop {
        if let Some(tour) = start.take() {
            // The old one goes first: both could want the same data.
            client.0 = None;
            selected.lock().unwrap().clear();
            let host: &Host = if tour { &hosts.tour } else { &hosts.own };
            match Client::start(host.clone()) {
                Ok(started) => {
                    client.0 = Some(started);
                    patience = Duration::ZERO;
                }
                Err(e) => {
                    if updates.send(Update::Down(e.to_string())).is_err() {
                        break;
                    }
                }
            }
        }
        let mut lost = None;
        // Nothing to wait for before the first look at a new host.
        match commands.recv_timeout(patience) {
            Ok(Command::Start { tour }) => {
                start = Some(tour);
                continue;
            }
            Ok(Command::Draft { owner, room, body }) => {
                let result = client
                    .request("PUT", &format!("/api/rooms/{room}/draft"), body)
                    .map_err(|e| e.to_string());
                if updates
                    .send(Update::Draft {
                        owner,
                        room,
                        result,
                    })
                    .is_err()
                {
                    break;
                }
            }
            Ok(Command::Request {
                owner,
                method,
                path,
                body,
                kind,
            }) => {
                let lookup = if kind == "collaboration" && body["draft_revision"].is_u64() {
                    path.strip_suffix("/collaborations").and_then(|base| {
                        let rid = base.strip_prefix("/api/rooms/")?;
                        Some((rid.to_owned(), text(&body, "client_id")))
                    })
                } else {
                    None
                };
                let result = client.request(&method, &path, body).or_else(|error| {
                    if let Some((rid, id)) = lookup {
                        // Never submit again here. If IPC itself is down, the
                        // original error remains and the user's text is retained.
                        if let Ok(reply) = client.get(&format!(
                            "/api/rooms/{rid}/receipts?kind=collaborations&client_id={id}"
                        )) && drafts::matches_receipt(&reply, &owner, &rid, &id)
                        {
                            return Ok(reply["receipt"].clone());
                        }
                    }
                    Err(error)
                });
                let update = match result {
                    Ok(v) => {
                        if kind == "room" {
                            *selected.lock().unwrap() = text(&v, "id");
                        }
                        Update::Mutation(kind, v)
                    }
                    Err(e) => {
                        lost = client.failed().then(|| e.to_string());
                        Update::Error(e.to_string(), true)
                    }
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
        patience = Duration::from_secs(1);
        if client.0.is_none() {
            continue;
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
        let update = result.unwrap_or_else(|e| {
            if client.failed() {
                Update::Down(lost.unwrap_or_else(|| e.to_string()))
            } else {
                Update::Error(e.to_string(), false)
            }
        });
        if updates.send(update).is_err() {
            break;
        }
        if client.failed() {
            client.0 = None;
        }
    }
}

struct Desktop {
    keyboard: keyboard::Navigation,
    team: Entity<Panel>,
    feed: Entity<Panel>,
    sessions: Entity<Panel>,
    composer: Entity<editor::TextArea>,
    chat: conversation::Conversation,
    drafts: ui::DraftBook,
    disclosure: Disclosure,
    pending_chat_room: String,
    close_requested: bool,
    logout_requested: bool,
    local_api: local_api::Settings,
    api_drafts: HashMap<String, local_api::Draft>,
    connection_setup: connections::Setup,
    profile_details: bool,
    attention_open: bool,
    attention_task: String,
    attention_scroll: ScrollHandle,
    history: history::History,
    task_browser: task_browser::TaskBrowser,
    fields: HashMap<&'static str, Entity<TextInput>>,
    catalog: Value,
    auth: Value,
    auth_setup: bool,
    /// Looking at examples instead of the person's own workroom.
    tour: bool,
    /// Why the host is gone, if it is.
    down: Option<String>,
    /// When the present host was asked for.
    begun: Instant,
    room: Option<Value>,
    session_rows: Vec<Value>,
    selected: Arc<Mutex<String>>,
    selected_agent: String,
    selected_task: String,
    selected_session: String,
    characters: Characters,
    selected_character: String,
    pastimes: pastimes::Pastimes,
    preview_clip: String,
    editing_agent: Value,
    scene_page: usize,
    navigation: navigation::Navigation,
    last_navigation: Instant,
    world_zoom: f32,
    /// Which of its places the name of each worker stands in.
    name_places: HashMap<String, usize>,
    world3d: world3d::Workroom3d,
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
    /// Nothing when the app came without it.
    furniture: Option<furniture::Catalogue>,
    images: HashMap<String, Arc<RenderImage>>,
    portraits: HashMap<&'static str, Arc<RenderImage>>,
    /// The workroom alone, on the full screen.
    wide: bool,
    reduced_motion: bool,
    frame: usize,
    last_frame: Instant,
    smoke: bool,
    workroom_smoke: bool,
    collaboration_smoke: bool,
    smoke_stage: u8,
    evidence: Option<PathBuf>,
    trace: Vec<Value>,
    capture_pending: Option<u8>,
    captured: Vec<u8>,
}
impl Desktop {
    fn new(
        hosts: launch::Hosts,
        tour: bool,
        assets: PathBuf,
        smoke: bool,
        evidence: Option<PathBuf>,
        cx: &mut Context<Self>,
    ) -> Self {
        let shared = workspace_gpui::shared_workspace();
        let team = cx.new(|_| Panel::new("함께하는 팀", shared.clone()));
        let feed = cx.new(|_| Panel::new("대화 · 방 참가자에게 공개", shared.clone()));
        let sessions = cx.new(|_| Panel::new("이 컴퓨터의 Orca 대화", shared));
        let composer = cx
            .new(|cx| editor::TextArea::new(String::new(), "메시지나 작업 요청을 입력하세요…", cx));
        let fields: HashMap<&'static str, Entity<TextInput>> = [
            "task_search",
            "furniture_search",
            "history_search",
            "connection_name",
            "connection_path",
            "api_name",
            "api_url",
            "api_model",
            "name",
            "role",
            "persona",
            "skills",
            "context",
            "title",
            "body",
            "oauth_path",
            "custom_skill_name",
            "custom_skill_instructions",
            "chat_search",
            "metric_name",
            "metric_baseline",
            "metric_target",
            "metric_criterion",
            "score_value",
            "score_evidence",
            "feedback_rating",
            "feedback_quote",
            "feedback_improvement",
            "dispute_text",
        ]
        .into_iter()
        .map(|name| (name, cx.new(|cx| TextInput::new(String::new(), "", cx))))
        .collect();
        for name in [
            "history_search",
            "furniture_search",
            "chat_search",
            "api_name",
            "api_url",
            "api_model",
        ] {
            cx.observe(&fields[name], |_, _, cx| cx.notify()).detach();
        }
        let selected = Arc::new(Mutex::new(String::new()));
        let (tx, commands) = mpsc::sync_channel(8);
        let (updates, rx) = mpsc::sync_channel(8);
        let worker_selection = selected.clone();
        std::thread::spawn(move || worker(hosts, tour, worker_selection, commands, updates));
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
        let mut portraits = HashMap::new();
        let characters = Characters::load();
        let mut folders = vec![assets.clone()];
        for character in characters.entries() {
            folders.push(assets.join("characters").join(text(character, "id")));
        }
        for folder in folders {
            if let Ok(files) = std::fs::read_dir(folder) {
                for file in files.flatten() {
                    if file.path().extension().is_some_and(|e| e == "png") {
                        if let Ok(image) = image::open(file.path()) {
                            let mut pixels = image.to_rgba8();
                            for pixel in pixels.pixels_mut() {
                                pixel.0.swap(0, 2);
                            }
                            if file.path() == assets.join("gal-world.png") {
                                for (key, tile) in characters::world_tiles(&pixels) {
                                    images.insert(
                                        key,
                                        Arc::new(RenderImage::new(vec![image::Frame::new(tile)])),
                                    );
                                }
                                continue;
                            }
                            if file.path() == assets.join("gal-portraits.png") {
                                for (id, tile) in characters::split_portraits(&pixels) {
                                    portraits.insert(
                                        id,
                                        Arc::new(RenderImage::new(vec![image::Frame::new(tile)])),
                                    );
                                }
                                continue;
                            }
                            images.insert(
                                file.path()
                                    .strip_prefix(&assets)
                                    .unwrap()
                                    .to_string_lossy()
                                    .replace('\\', "/"),
                                Arc::new(RenderImage::new(vec![image::Frame::new(pixels)])),
                            );
                        }
                    }
                }
            }
        }
        Self {
            navigation: navigation::Navigation::new(),
            last_navigation: Instant::now(),
            world_zoom: 1.0,
            name_places: HashMap::new(),
            world3d: Default::default(),
            collaboration_smoke: std::env::args().any(|a| a == "--collaboration-smoke"),
            workroom_smoke: std::env::args().any(|a| a == "--workroom-smoke"),
            characters,
            selected_character: "sora".into(),
            preview_clip: "idle".into(),
            pastimes: Default::default(),
            editing_agent: Value::Null,
            scene_page: 0,
            team,
            feed,
            sessions,
            composer,
            chat: conversation::Conversation::default(),
            drafts: ui::DraftBook::default(),
            disclosure: Disclosure::None,
            pending_chat_room: String::new(),
            close_requested: false,
            logout_requested: false,
            local_api: local_api::Settings::default(),
            api_drafts: HashMap::new(),
            connection_setup: connections::Setup::default(),
            profile_details: false,
            keyboard: keyboard::Navigation::new(cx),
            attention_open: false,
            attention_task: String::new(),
            attention_scroll: ScrollHandle::new(),
            history: history::History::default(),
            task_browser: task_browser::TaskBrowser::default(),
            fields,
            catalog: Value::Null,
            auth: Value::Null,
            auth_setup: false,
            tour,
            down: None,
            begun: Instant::now(),
            room: None,
            session_rows: vec![],
            selected,
            selected_agent: String::new(),
            selected_task: String::new(),
            selected_session: String::new(),
            document: None,
            tx,
            rx,
            view: if tour { "scene" } else { "chat" }.into(),
            modal: String::new(),
            notice: String::new(),
            online: false,
            pending: false,
            last_success: Instant::now(),
            started: Instant::now(),
            furniture: furniture::Catalogue::load(&assets),
            assets,
            images,
            portraits,
            wide: false,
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
        if kind == "auth-logout" && self.tour {
            self.begin(false, cx);
            return;
        }
        if kind == "auth-logout" && !self.drafts_settled(cx) {
            self.logout_requested = true;
            self.autosave_drafts(true, cx);
            self.notice = "초안을 저장한 뒤 로그아웃합니다.".into();
            cx.notify();
            return;
        }
        if self.pending || !self.online {
            self.notice = "연결과 이전 요청의 응답을 기다려 주세요.".into();
            cx.notify();
            return;
        }
        match self.tx.try_send(Command::Request {
            owner: text(&self.auth["me"], "id"),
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
        self.disclosure = Disclosure::None;
        self.modal = mode.into();
        if mode == "room" {
            self.set_field("name", "내 작업실".into(), cx);
        }
        if matches!(mode, "agent" | "edit" | "appearance") {
            self.profile_details = false;
            let a = if mode != "agent" {
                self.agent()
            } else {
                Value::Null
            };
            self.editing_agent = a.clone();
            self.preview_clip = "idle".into();
            self.selected_character = if mode == "agent" {
                let used: Vec<String> = array(&self.catalog, "agents")
                    .iter()
                    .map(|a| text(a, "character_id"))
                    .collect();
                self.characters
                    .entries()
                    .iter()
                    .find(|c| !used.contains(&text(c, "id")))
                    .map(|c| text(c, "id"))
                    .unwrap_or_else(|| "sora".into())
            } else {
                text(self.characters.get(&text(&a, "character_id")), "id")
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
        if mode == "agent" {
            self.profile_template("build", cx);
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
            "agent" | "edit" | "appearance" => {
                let a = self.editing_agent.clone();
                let editing = self.modal != "agent";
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
                body["character_id"] = self.selected_character.clone().into();
                if editing {
                    body["revision"] = a["revision"].clone();
                    body["avatar"] = a["avatar"].clone();
                }
                self.request(
                    if editing { "PUT" } else { "POST" },
                    if editing {
                        format!("/api/agents/{}", text(&a, "id"))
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
        self.send_conversation(cx);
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
                                        connections::capability(a)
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
            self.task_rows()
                .iter()
                .map(|t| {
                    let r = &t["result"];
                    let result = if !text(r, "reason").is_empty() {
                        text(r, "reason")
                    } else if !text(r, "text").is_empty() {
                        text(r, "text")
                    } else if t["state"] == "completed" {
                        format!("{}자 처리 · 확인 항목 {}개", r["characters"], r["findings"])
                    } else if t["can_recover"] == true {
                        "저장된 접수증으로 결과 수신을 재개할 수 있습니다.".into()
                    } else {
                        format!("{}", text(r, "phase"))
                    };
                    let queue = t["queue_position"]
                        .as_u64()
                        .map(|n| format!(" · 실행 대화 대기 순번 {n}"))
                        .unwrap_or_default();
                    Row::new(
                        text(t, "id"),
                        format!(
                            "{}   {}{}\n{} → {} · 소유자 {}\n{}",
                            label(t["state"].as_str().unwrap_or("")),
                            text(t, "title"),
                            queue,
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
                "작업 결과 · 전체 기록은 검색으로 탐색"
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
                Update::Draft {
                    owner,
                    room,
                    result,
                } => self.draft_result(&owner, &room, result, cx),
                Update::Auth(auth) => {
                    if auth["authenticated"] == true && self.auth["authenticated"] != true {
                        self.notice = if self.tour {
                            ""
                        } else {
                            "Dorka에 로그인했습니다."
                        }
                        .into();
                    } else if self.auth["google"]["message"] != auth["google"]["message"]
                        && auth["google"]["configured"] == true
                    {
                        self.notice = text(&auth["google"], "message");
                    }
                    if self.auth["me"]["id"] != auth["me"]["id"] || auth["authenticated"] != true {
                        self.chat = conversation::Conversation::default();
                        self.drafts = ui::DraftBook::default();
                        self.disclosure = Disclosure::None;
                        self.pending_chat_room.clear();
                        self.logout_requested = false;
                        self.local_api = local_api::Settings::default();
                        self.api_drafts.clear();
                        self.attention_open = false;
                        self.attention_task.clear();
                        self.connection_setup = connections::Setup::default();
                        self.history = history::History::default();
                        self.task_browser = task_browser::TaskBrowser::default();
                        self.catalog = Value::Null;
                        self.room = None;
                        self.selected.lock().unwrap().clear();
                        self.selected_agent.clear();
                        self.selected_task.clear();
                        self.selected_session.clear();
                        self.session_rows.clear();
                        self.document = None;
                        self.editing_agent = Value::Null;
                        self.selected_character = "sora".into();
                        self.scene_page = 0;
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
                    self.online = true;
                    self.sync_local_api_check();
                    self.sync_history(cx);
                    if room
                        .as_ref()
                        .is_none_or(|r| text(&r["room"], "id") == self.room_id())
                    {
                        let id = self.room_id();
                        if self.drafts.room != id {
                            self.task_browser = task_browser::TaskBrowser::default();
                            self.set_field("task_search", String::new(), cx);
                            self.restore_room_draft(&id, cx);
                        }
                        let saved = room
                            .as_ref()
                            .map(|r| r["draft"].clone())
                            .unwrap_or(Value::Null);
                        self.room = room;
                        self.sync_task_page();
                        self.load_draft(&saved, cx);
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
                    if !kind.starts_with("history-") {
                        self.modal.clear();
                    }
                    self.notice = "저장했습니다.".into();
                    if kind == "task-history" {
                        self.task_page_result(&v, cx);
                    }
                    if kind == "task-recover" {
                        self.notice = "저장된 접수증으로 결과 수신을 재개했습니다. 요청은 재전송하지 않았습니다.".into();
                    }
                    if kind.starts_with("connection-") {
                        self.connection_result(&kind, &v, cx);
                    }
                    if kind.starts_with("api-") {
                        self.local_api_result(&kind, &v, cx);
                    }
                    if kind.starts_with("history-") {
                        self.history_result(&kind, &v, cx);
                    }
                    if !kind.starts_with("auth")
                        && !kind.starts_with("history-")
                        && kind != "task-history"
                    {
                        let result = if kind == "connection-refresh" {
                            json!({"status":v["status"],"account_available":!v["account"].is_null()})
                        } else {
                            v.clone()
                        };
                        self.trace.push(json!({"event":kind,"result":result}));
                    }
                    if kind.starts_with("auth") {
                        self.notice = text(&v, "message");
                        if kind == "auth-configure" {
                            self.auth_setup = false;
                        }
                    }
                    if kind == "message" || kind == "collaboration" {
                        if self.pending_chat_room == self.drafts.room {
                            let mut input = self.composer.read(cx).value();
                            ui::acknowledge(&mut self.chat, &mut input);
                            if self.composer.read(cx).value() != input {
                                self.composer.update(cx, |f, cx| f.set(input, cx));
                            }
                            self.chat.scroll.scroll_to_bottom();
                        } else {
                            self.drafts.acknowledge(&self.pending_chat_room);
                        }
                        self.pending_chat_room.clear();
                    }

                    if matches!(
                        kind.as_str(),
                        "metric" | "assessment" | "feedback" | "skills"
                    ) {
                        self.chat.form.clear();
                        self.chat.picker.clear();
                    }
                    if kind == "task" {
                        self.task_browser = task_browser::TaskBrowser::default();
                        self.view = "tasks".into();
                        self.selected_task = text(&v, "id");
                    }
                    if kind == "room" {
                        self.room = None;
                        self.open("members", cx);
                    }
                    if kind == "agent" {
                        self.selected_agent = text(&v, "id");
                        if !self.room_id().is_empty() {
                            self.add_member(text(&v, "id"), cx);
                        }
                        self.open_connections(cx);
                    }
                }
                Update::Down(message) => {
                    self.down = Some(message);
                    self.online = false;
                    self.pending = false;
                }
                Update::Error(message, mutation) => {
                    self.notice = message;
                    if mutation {
                        if !self.pending_chat_room.is_empty() {
                            let room = std::mem::take(&mut self.pending_chat_room);
                            if room == self.drafts.room {
                                self.chat.sync.submitting = false;
                            } else if let Some((chat, _)) = self.drafts.entries.get_mut(&room) {
                                chat.sync.submitting = false;
                            }
                        }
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
        let talkers = self.talkers();
        let can = self.world3d.clips();
        self.pastimes.appoint(&talkers, &can);
        let mut asked: Vec<_> = self
            .room
            .as_ref()
            .map(|r| array(r, "members"))
            .unwrap_or_default()
            .iter()
            .filter(|m| m["kind"] == "agent")
            .map(|m| {
                let a = &m["profile"];
                let id = text(a, "id");
                let s = worker_status::status(&self.tasks(), &id, &text(a, "role"), self.online);
                let request = navigation::Request {
                    zone: s.zone.into(),
                    seat: s.sits() && !self.pastimes.presents(&id),
                    uses: self.pastimes.uses(&id, s.motion, &can),
                    id,
                };
                (request, s.motion == "success")
            })
            .collect();
        // Whoever goes to the board comes last, so that the one before can leave it.
        asked.sort_by_key(|(r, _)| r.uses == ["present"]);
        let (requests, finished): (Vec<_>, Vec<_>) = asked.into_iter().unzip();
        self.navigation.sync(&self.room_id(), &requests);
        // Without a connection nobody knows, and coming back is no reason to celebrate again.
        if self.online {
            let shown = self.view == "scene" && self.world3d.ready() && !self.reduced_motion;
            for (request, finished) in requests.iter().zip(finished) {
                self.navigation.finish(&request.id, finished, shown);
            }
        }
        if self.reduced_motion {
            self.navigation.settle();
        }
        self.advance_navigation();
        if self.online && self.auth["authenticated"] == true && self.view == "scene" {
            cx.notify();
        }
        let active = self
            .tasks()
            .iter()
            .any(|t| matches!(t["state"].as_str(), Some("running" | "queued")));
        if ((self.view == "scene"
            && (active || self.navigation.actors.iter().any(|a| a.walking())))
            || matches!(self.modal.as_str(), "agent" | "edit" | "appearance"))
            && self.online
            && !self.reduced_motion
            && self.last_frame.elapsed() > Duration::from_millis(200)
        {
            self.frame = (self.frame + 1) % 8;
            self.last_frame = Instant::now();
            cx.notify();
        }
        self.autosave_drafts(self.close_requested || self.logout_requested, cx);
        if self.close_requested && self.drafts_settled(cx) {
            cx.quit();
            return;
        }
        if self.logout_requested && self.drafts_settled(cx) && !self.pending {
            self.logout_requested = false;
            self.request(
                "POST",
                "/api/auth/logout".into(),
                Value::Null,
                "auth-logout",
                cx,
            );
        }
        if self.smoke {
            if std::env::args().any(|a| a == "--task-history-smoke") {
                self.task_history_smoke_step(cx);
            } else if self.collaboration_smoke {
                self.conversation_smoke_step(cx);
            } else if self.workroom_smoke {
                self.workroom_smoke_step(cx);
            } else {
                self.smoke_step(cx);
            }
        }
        if let Some(path) = &self.evidence {
            let report = json!({"online":self.online,"authenticated":self.auth["authenticated"],"view":self.view,"modal":self.modal,"rooms":array(&self.catalog,"rooms").len(),
                "agents":array(&self.catalog,"agents").len(),"tasks":self.tasks(),"orca_sessions":self.session_rows.len(),
                "ui_style":theme::style().name(),"trace":self.trace,"smoke_stage":self.smoke_stage,"notice":self.notice,"native_frames":self.feed.read(cx).paints,"captured_stages":self.captured,
                "characters":self.characters.evidence(),"selected_character":self.selected_character,"navigation":self.navigation.evidence(),"world3d":self.world3d.evidence()});
            if let Ok(s) = serde_json::to_string_pretty(&report) {
                let _ = std::fs::write(path, s);
            }
        }
        if self.smoke
            && self.started.elapsed()
                > Duration::from_secs(if std::env::args().any(|a| a == "--ui-smoke") {
                    60
                } else {
                    40
                })
        {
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
            "appearance" => "작업자 캐릭터 선택",
            "crew" => "작업자 현황",
            "sessions" => "Orca 대화 연결",
            "task" => "작업 요청",
            "members" => "팀원 추가",
            _ => "",
        };
        let mut content = div().flex().flex_col().gap_3();
        match self.modal.as_str() {
            "crew" => {
                content = content.child(self.agent_cards(cx));
            }
            "room" => content = content.child(self.field_view("name", "작업실 이름")),
            "agent" | "edit" => {
                if self.modal == "agent" {
                    let mut templates = div().flex().flex_wrap().gap_2();
                    for (id, title) in [
                        ("build", "구현 담당"),
                        ("review", "품질 검토"),
                        ("research", "조사 담당"),
                    ] {
                        templates = templates.child(
                            button(SharedString::from(format!("template-{id}")), title).on_click(
                                cx.listener(move |this, _, _, cx| this.profile_template(id, cx)),
                            ),
                        );
                    }
                    content = content
                        .child(caption("역할 템플릿으로 시작하고 필요한 설정만 바꾸세요."))
                        .child(templates);
                }
                content = content
                    .child(self.field_view("name", "이름"))
                    .child(self.field_view("role", "역할"))
                    .child(
                        button(
                            "profile-details",
                            if self.profile_details {
                                "외형 · 세부 지침 ▲"
                            } else {
                                "외형 · 세부 지침 ▼"
                            },
                        )
                        .on_click(cx.listener(|this, _, _, cx| {
                            this.profile_details = !this.profile_details;
                            cx.notify();
                        })),
                    );
                if self.profile_details {
                    content = content.child(self.character_picker(cx));
                    for (name, title) in [
                        ("persona", "작업 방식"),
                        ("skills", "특화 지침 · 쉼표로 구분"),
                        ("context", "항상 참고할 내용"),
                    ] {
                        content = content.child(self.field_view(name, title));
                    }
                    content=content.child(caption("지침은 실제 도구 권한을 추가하지 않습니다. 실행 도구는 연결한 서비스의 설정을 따릅니다."));
                }
            }
            "appearance" => {
                content = content
                    .child(caption(format!(
                        "{}의 작업실 외형",
                        text(&self.editing_agent, "name")
                    )))
                    .child(self.character_picker(cx));
            }
            "task" => {
                let a = self.agent();
                content =
                    content
                        .child(caption(format!(
                            "{} · {}",
                            text(&a, "name"),
                            connections::capability(&a)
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
        if !matches!(self.modal.as_str(), "members" | "crew") {
            actions = actions.child(
                primary_button(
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
                    // Wide enough for the whole cast in three rows.
                    .w(px(if self.modal == "appearance" {
                        860.
                    } else {
                        620.
                    }))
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
}
impl Render for Desktop {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.sync_keyboard(window, cx);
        self.keyboard_smoke_frame(window, cx);
        if self.smoke {
            if matches!(self.smoke_stage, 80 | 84 | 86) {
                self.composer.read(cx).focus(window);
            }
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
            if matches!(
                self.smoke_stage,
                0 | 5
                    | 9
                    | 10
                    | 11
                    | 13
                    | 20
                    | 21
                    | 22
                    | 24
                    | 27
                    | 28
                    | 29
                    | 30
                    | 40
                    | 41
                    | 43
                    | 44
                    | 45
                    | 47
                    | 48
                    | 49
                    | 50
                    | 52
                    | 60
                    | 62
                    | 64
                    | 66
                    | 68
                    | 70
                    | 71
                    | 72
                    | 73
                    | 74
                    | 75
                    | 76
                    | 77
                    | 78
                    | 80
                    | 84
                    | 86
                    | 90..=99
                    | 110..=117
                    | 120..=132
                    | 140..=145
            ) && (self.smoke_stage < 90 || !self.pending)
                && self.keyboard_capture_ready(cx)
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
            return self.welcome(cx);
        }
        let a = self.agent();
        let have_agent = !a.is_null();
        let mut toolbar = div().flex().gap_2();
        for (id, title) in [("scene", "작업실"), ("chat", "대화")] {
            toolbar = toolbar.child(
                button(id, title)
                    .when(self.view == id, |d| d.bg(rgb(0xe4e4e7)))
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.view = id.into();
                        this.disclosure = Disclosure::None;
                        this.selected_task.clear();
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
                .child(self.worker_actions(cx));
        }
        if matches!(self.view.as_str(), "tasks" | "board") {
            toolbar = toolbar.child(caption(if self.view == "tasks" {
                "작업 · 결과"
            } else {
                "팀 목표 · 기여"
            }));
        }
        if self.view == "tasks" {
            toolbar = div()
                .flex()
                .flex_col()
                .gap_2()
                .child(toolbar)
                .child(self.task_browser_toolbar(cx));
        }
        let main = if self.view == "scene" {
            self.scene(window, cx)
        } else if self.view == "chat" {
            self.conversation_view(cx)
        } else if self.view == "board" {
            self.board_view(cx)
        } else if self.view == "furniture" {
            self.furniture_view(cx)
        } else {
            self.feed.clone().into_any_element()
        };
        let mut center = if self.view == "scene" {
            div().flex_1().min_w_0().relative().child(main)
        } else {
            div()
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .gap_2()
                .when(self.view != "chat", |d| d.p_3())
                .when(!matches!(self.view.as_str(), "chat" | "furniture"), |d| {
                    d.child(toolbar)
                })
                .child(div().flex_1().min_h_0().flex().flex_col().child(main))
        };
        if self.view == "tasks" {
            let selected = self
                .task_rows()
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
                                .task_rows()
                                .iter()
                                .find(|t| text(t, "id") == this.selected_task)
                            {
                                cx.write_to_clipboard(ClipboardItem::new_string(
                                    t["result"].to_string(),
                                ));
                            }
                        },
                    )));
                if task["can_recover"] == true {
                    center = center.child(
                        button("recover-task", "접수증으로 결과 수신 재개").on_click(cx.listener(
                            |this, _, _, cx| {
                                this.request(
                                    "POST",
                                    format!("/api/tasks/{}/recover", this.selected_task),
                                    Value::Null,
                                    "task-recover",
                                    cx,
                                );
                            },
                        )),
                    );
                }
                if task["can_stop"] == true
                    && matches!(
                        task["state"].as_str(),
                        Some("queued" | "running" | "stop_requested")
                    )
                {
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
                "Orca 실행 중지는 Orca에서 수행합니다. 결과 수신 재개는 새 요청을 전송하지 않습니다.",
            ));
        }
        // On the full screen the workroom has all the space.
        self.wide = self.view == "scene" && window.is_fullscreen();
        let mut root = self.app_shell(center.into_any_element(), right.into_any_element(), cx);
        if self.disclosure == Disclosure::App {
            root = root.child(
                div()
                    .when(self.keyboard_surface() == "app-menu", |d| {
                        d.tab_group().track_focus(&self.keyboard.scope)
                    })
                    .absolute()
                    .bottom(px(82.))
                    .left(px(12.))
                    .w(px(210.))
                    .p_3()
                    .rounded_lg()
                    .shadow_lg()
                    .bg(rgb(0xffffff))
                    .occlude()
                    .flex()
                    .flex_col()
                    .gap_2()
                    .child(caption("설정 · 계정"))
                    .child(
                        button("llm-settings", "작업자 · 계정 연결").on_click(cx.listener(
                            |this, _, _, cx| {
                                this.disclosure = Disclosure::None;
                                this.open_connections(cx);
                            },
                        )),
                    )
                    .child(
                        button("refresh", "새로고침").on_click(cx.listener(|this, _, _, cx| {
                            this.disclosure = Disclosure::None;
                            this.refresh(cx);
                        })),
                    )
                    .child(
                        div()
                            .pt_2()
                            .border_t_1()
                            .border_color(rgb(theme::current().border))
                            .child(caption("화면 스타일 비교"))
                            .child(
                                div()
                                    .flex()
                                    .gap_1()
                                    .child(
                                        button("style-t3", "T3")
                                            .when(!theme::mantine(), |d| {
                                                d.bg(rgb(theme::current().selected))
                                            })
                                            .on_click(cx.listener(|this, _, _, cx| {
                                                this.set_style(theme::Style::T3, cx)
                                            })),
                                    )
                                    .child(
                                        button("style-mantine", "Mantine")
                                            .when(theme::mantine(), |d| {
                                                d.bg(rgb(theme::current().selected))
                                            })
                                            .on_click(cx.listener(|this, _, _, cx| {
                                                this.set_style(theme::Style::Mantine, cx)
                                            })),
                                    ),
                            ),
                    )
                    .child(
                        button("logout", "로그아웃").on_click(cx.listener(|this, _, _, cx| {
                            this.disclosure = Disclosure::None;
                            this.request(
                                "POST",
                                "/api/auth/logout".into(),
                                Value::Null,
                                "auth-logout",
                                cx,
                            );
                        })),
                    ),
            );
        }
        if self.history.open {
            root = root.child(self.keyboard_layer("history", self.history_view(cx)));
        }
        if self.local_api.open {
            root = root.child(self.keyboard_layer("api", self.local_api_view(cx)));
        }
        if self.connection_setup.open {
            root = root.child(self.keyboard_layer("connections", self.connections_view(cx)));
        }
        if !self.modal.is_empty() {
            root = root
                .child(self.keyboard_layer(&format!("modal-{}", self.modal), self.modal_view(cx)));
        }
        if self.attention_open {
            root = root.child(self.keyboard_layer("attention", self.attention_view(cx)));
        }
        if self.close_requested {
            root=root.child(div().tab_group().track_focus(&self.keyboard.scope).absolute().inset_0().occlude().bg(rgba(0x102026bb))
                .flex().items_center().justify_center().child(div().w(px(460.)).p_5().rounded_lg().bg(rgb(0xffffff))
                .flex().flex_col().gap_3().child("초안을 저장한 뒤 종료합니다")
                .child(caption("저장 확인 전에는 창을 닫지 않습니다. 연결 오류가 있으면 종료를 취소하고 초안을 확인하세요."))
                .child(button("cancel-close","종료 취소").on_click(cx.listener(|this,_,_,cx|{this.close_requested=false;cx.notify();})))
                .when(!self.online || self.draft_errors(),|d|d.child(button("discard-close","저장하지 않고 종료")
                    .text_color(rgb(0xa33e36)).on_click(|_,_,cx|cx.quit())))));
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
    let python = value("--python")
        .map(PathBuf::from)
        .unwrap_or_else(|| launch::python(installation.as_deref()));
    let data = value("--data")
        .map(PathBuf::from)
        .unwrap_or_else(|| launch::home().join("data"));
    let assets = value("--assets")
        .map(PathBuf::from)
        .unwrap_or_else(|| resource("assets"));
    let evidence = value("--evidence").map(PathBuf::from);
    let smoke = args.iter().any(|a| {
        a == "--smoke"
            || a == "--workroom-smoke"
            || a == "--collaboration-smoke"
            || a == "--task-history-smoke"
    });
    launch::watch_for_crashes(smoke);
    if value("--host").is_none()
        && let Some(problem) = launch::incomplete(&host, &assets)
    {
        launch::tell(problem);
        return;
    }
    let tour = args.iter().any(|a| a == "--tour");
    let hosts = launch::Hosts {
        tour: Host {
            python: python.clone(),
            script: host.with_file_name("tour_host.py"),
            data: None,
            log: Some(launch::home().join("tour-log.txt")),
        },
        own: Host {
            python,
            script: host,
            data: Some(data),
            log: Some(launch::home().join("host-log.txt")),
        },
    };
    let smoke_width = value("--smoke-width")
        .and_then(|v| v.parse::<f32>().ok())
        .filter(|v| v.is_finite())
        .unwrap_or(1360.)
        .clamp(1024., 1920.);
    let smoke_height = value("--smoke-height")
        .and_then(|v| v.parse::<f32>().ok())
        .filter(|v| v.is_finite())
        .unwrap_or(900.)
        .clamp(768., 1440.);
    let initial_style = if value("--ui-style").as_deref() == Some("mantine") {
        theme::Style::Mantine
    } else {
        theme::Style::T3
    };
    Application::new().run(move |cx| {
        theme::set(initial_style);
        input::bind(cx);
        editor::bind(cx);
        conversation::bind(cx);
        let bounds = if smoke {
            Bounds::new(
                point(px(-12000.), px(200.)),
                size(px(smoke_width), px(smoke_height)),
            )
        } else {
            Bounds::centered(None, size(px(1360.), px(900.)), cx)
        };
        let opened = cx.open_window(
            WindowOptions {
                focus: false,
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                window_min_size: Some(size(px(800.), px(560.))),
                titlebar: Some(TitlebarOptions {
                    title: Some("Dorka".into()),
                    ..Default::default()
                }),
                ..Default::default()
            },
            |window, cx| {
                let entity = cx.new(|cx| Desktop::new(hosts, tour, assets, smoke, evidence, cx));
                entity.update(cx, |this, cx| this.start_workroom3d(cx));
                let weak = entity.downgrade();
                window.on_window_should_close(cx, move |_, cx| {
                    weak.update(cx, |this, cx| this.may_close(cx))
                    .unwrap_or(true)
                });
                entity
            },
        );
        if let Err(error) = opened {
            if !smoke {
                launch::tell(&format!(
                    "Dorka 창을 만들지 못했습니다. 그래픽 드라이버를 업데이트한 뒤 다시 실행해 주세요.\n\n{error:#}"
                ));
            }
            cx.quit();
            return;
        }
        cx.on_window_closed(|cx| {
            if cx.windows().is_empty() {
                cx.quit();
            }
        })
        .detach();
    });
}
