//! Bounded stdio client. Requests are never automatically replayed.
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use std::{
    io::{BufRead, BufReader, Read, Write},
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
    sync::mpsc,
    time::Duration,
};

pub struct Client {
    child: Child,
    input: ChildStdin,
    replies: mpsc::Receiver<Result<Value, String>>,
    serial: u64,
    failed: bool,
}
impl Client {
    pub fn start(python: &Path, host: &Path, data: &Path) -> Result<Self> {
        let mut command = Command::new(python);
        command
            .arg("-u")
            .arg(host)
            .arg("--data")
            .arg(data)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .env("PYTHONUTF8", "1");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command
            .spawn()
            .context("코웍 실행 호스트를 시작하지 못했습니다")?;
        let input = child.stdin.take().unwrap();
        let output = child.stdout.take().unwrap();
        let (send, replies) = mpsc::sync_channel(4);
        std::thread::spawn(move || {
            let mut reader = BufReader::new(output);
            loop {
                let mut frame = Vec::new();
                // Bound allocation before parsing a potentially corrupt host frame.
                let read = (&mut reader)
                    .take(4 * 1024 * 1024 + 1)
                    .read_until(b'\n', &mut frame);
                let parsed = match read {
                    Ok(0) => break,
                    Ok(n) if n <= 4 * 1024 * 1024 && frame.last() == Some(&b'\n') => {
                        serde_json::from_slice(&frame)
                            .map_err(|_| "실행 호스트 응답 형식 오류".into())
                    }
                    _ => Err("실행 호스트 응답 크기 또는 통신 오류".into()),
                };
                let terminal = parsed.is_err();
                if send.send(parsed).is_err() || terminal {
                    break;
                }
            }
        });
        Ok(Self {
            child,
            input,
            replies,
            serial: 0,
            failed: false,
        })
    }
    pub fn request(&mut self, method: &str, path: &str, body: Value) -> Result<Value> {
        if self.failed {
            bail!("연결이 끊겼습니다. 전송 결과를 확인한 뒤 앱을 다시 열어 주세요.");
        }
        self.serial += 1;
        let frame = json!({"id":self.serial,"method":method,"path":path,"body":body});
        let result = (|| -> Result<Value> {
            serde_json::to_writer(&mut self.input, &frame)?;
            self.input.write_all(b"\n")?;
            self.input.flush()?;
            let reply = self
                .replies
                .recv_timeout(Duration::from_secs(15))
                .context("응답을 확인하지 못했습니다. 요청은 자동 재전송하지 않습니다")?
                .map_err(anyhow::Error::msg)?;
            if reply["id"].as_u64() != Some(self.serial) {
                bail!("응답 ID가 일치하지 않습니다");
            }
            Ok(reply)
        })();
        let reply = match result {
            Ok(reply) => reply,
            Err(e) => {
                self.failed = true;
                return Err(e);
            }
        };
        if reply["status"].as_u64().unwrap_or(500) >= 400 {
            bail!(
                "{}",
                reply["body"]["detail"]
                    .as_str()
                    .map(str::to_owned)
                    .unwrap_or_else(|| reply["body"].to_string())
            );
        }
        Ok(reply["body"].clone())
    }
    pub fn get(&mut self, path: &str) -> Result<Value> {
        self.request("GET", path, Value::Null)
    }
}
impl Drop for Client {
    fn drop(&mut self) {
        let _ = self.input.write_all(b"{\"method\":\"close\"}\n");
        let _ = self.input.flush();
        for _ in 0..100 {
            if self.child.try_wait().ok().flatten().is_some() {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Activity {
    Idle,
    Queued,
    Working,
    Attention,
    Complete,
    Detached,
}
pub fn activity(tasks: &[Value], agent: &str) -> Activity {
    let owned: Vec<_> = tasks.iter().filter(|t| t["agent_id"] == agent).collect();
    if owned
        .iter()
        .any(|t| matches!(t["state"].as_str(), Some("running" | "stop_requested")))
    {
        return Activity::Working;
    }
    if owned.iter().any(|t| t["state"] == "queued") {
        return Activity::Queued;
    }
    match owned.first().and_then(|t| t["state"].as_str()) {
        Some("failed" | "interrupted") => Activity::Attention,
        Some("completed") => Activity::Complete,
        Some("detached" | "stopped") => Activity::Detached,
        _ => Activity::Idle,
    }
}
pub fn label(state: &str) -> &str {
    match state {
        "queued" => "대기",
        "running" => "실행 중",
        "completed" => "완료",
        "failed" => "실패",
        "stop_requested" => "수신 정리 중",
        "detached" => "수신 중지 · Orca 실행 확인 필요",
        "stopped" => "중지",
        "interrupted" => "수신 중단",
        _ => state,
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn active_work_overrides_old_completion() {
        assert_eq!(
            activity(
                &[
                    json!({"agent_id":"a","state":"completed"}),
                    json!({"agent_id":"a","state":"running"})
                ],
                "a"
            ),
            Activity::Working
        );
    }
    #[test]
    fn no_imaginary_work_or_success() {
        assert_eq!(activity(&[], "a"), Activity::Idle);
        assert_eq!(
            activity(&[json!({"agent_id":"a","state":"detached"})], "a"),
            Activity::Detached
        );
    }
}
