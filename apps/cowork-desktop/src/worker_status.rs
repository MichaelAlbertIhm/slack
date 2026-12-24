use super::*;

pub struct WorkerStatus {
    pub label: &'static str,
    pub color: u32,
    /// Clip of the 2D pictures.
    pub clip: &'static str,
    /// Clip of the 3D characters, which have more of them.
    pub motion: &'static str,
    pub zone: &'static str,
}

pub fn status(tasks: &[Value], agent: &str, role: &str, online: bool) -> WorkerStatus {
    let make = |label, color, clip, zone| WorkerStatus {
        label,
        color,
        clip,
        motion: match label {
            "연결 끊김" | "중지됨" => "offline",
            "전달 중" => "deliver",
            "요청 대기" => "wait",
            _ => clip,
        },
        zone,
    };
    if !online {
        return make("연결 끊김", 0x88929e, "idle", "lounge");
    }
    let running = tasks.iter().find(|t| {
        t["agent_id"] == agent && matches!(t["state"].as_str(), Some("running" | "stop_requested"))
    });
    if let Some(task) = running {
        if task["state"] == "stop_requested" {
            return make("중지 요청 중", 0xb87b3e, "blocked", "operations");
        }
        match task["result"]["phase"].as_str().unwrap_or("") {
            "sending" => return make("전달 중", 0xa383d8, "talk", "operations"),
            "approval_required" => return make("승인 대기", 0xd58a5b, "blocked", "review"),
            _ => {}
        }
        match task["result"]["activity"].as_str().unwrap_or("") {
            "searching" => return make("검색 중", 0x62b9dc, "inspect", "research"),
            "speaking" => return make("말하는 중", 0x92c788, "talk", "meeting"),
            "delivering" => return make("전달 중", 0xa383d8, "talk", "operations"),
            _ => {}
        }
        let zone = if role.contains("검토") || role.contains("리뷰") {
            "review"
        } else if role.contains("검색")
            || role.contains("조사")
            || role.contains("리서치")
            || role.contains("분석")
        {
            "research"
        } else {
            "development"
        };
        return make("작업 중", 0x6dc9ab, "work", zone);
    }
    match activity(tasks, agent) {
        Activity::Queued => make("요청 대기", 0xd9b36e, "idle", "operations"),
        Activity::Attention => make("확인 필요", 0xe09794, "blocked", "review"),
        Activity::Complete => make("완료", 0x7cafdf, "success", "lounge"),
        Activity::Detached => make("중지됨", 0x939ead, "idle", "lounge"),
        _ => make("대기 중", 0x9eafbb, "idle", "lounge"),
    }
}

/// What a state looks like on a chair. Others stand up.
pub fn seated(motion: &'static str) -> &'static str {
    match motion {
        "work" => "desk",
        "talk" => "chat",
        "idle" | "wait" => "rest",
        "offline" => "nap",
        _ => motion,
    }
}
impl WorkerStatus {
    /// Work is done at desks, meetings are held at the table, and breaks are spent on the sofa.
    pub fn sits(&self) -> bool {
        match self.motion {
            "work" => true,
            "talk" => self.zone == "meeting",
            "idle" | "wait" | "offline" => self.zone == "lounge",
            _ => false,
        }
    }
}

pub fn chip(title: impl Into<SharedString>, color: u32) -> Div {
    div()
        .px_2()
        .py_1()
        .rounded_md()
        .bg(rgb(0x23313d))
        .text_color(rgb(color))
        .text_size(px(11.))
        .child(title.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[::core::prelude::v1::test]
    fn detailed_labels_require_actual_events_and_terminal_state_wins() {
        for (event, label) in [
            ("searching", "검색 중"),
            ("speaking", "말하는 중"),
            ("delivering", "전달 중"),
            ("", "작업 중"),
        ] {
            let mut t = json!({"agent_id":"a","state":"running","result":{"activity":event}});
            assert_eq!(status(&[t.clone()], "a", "개발", true).label, label);
            t["state"] = "completed".into();
            assert_eq!(status(&[t], "a", "개발", true).label, "완료");
        }
        let t = json!({"agent_id":"a","state":"running","result":{"phase":"sending"}});
        assert_eq!(status(&[t.clone()], "a", "", true).label, "전달 중");
        assert_eq!(status(&[t], "a", "", false).label, "연결 끊김");
    }
}
