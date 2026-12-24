//! Bounded stdio client. Requests are never automatically replayed.
use anyhow::{Result, anyhow, bail};
use serde_json::{Value, json};
use std::{
    io::{BufRead, BufReader, Read, Write},
    path::PathBuf,
    process::{Child, ChildStdin, Command, Stdio},
    sync::mpsc,
    time::Duration,
};

/// The host needs a while the first time: Windows checks every new file before it is read.
const FIRST_REPLY: Duration = Duration::from_secs(90);
const REPLY: Duration = Duration::from_secs(15);

/// A program that answers requests on its standard input.
#[derive(Clone, Debug)]
pub struct Host {
    pub python: PathBuf,
    pub script: PathBuf,
    /// Where it keeps its data, unless it brings its own.
    pub data: Option<PathBuf>,
    /// What it writes about its errors, replaced at every start.
    pub log: Option<PathBuf>,
}

pub struct Client {
    host: Host,
    child: Child,
    input: ChildStdin,
    replies: mpsc::Receiver<Result<Value, String>>,
    serial: u64,
    failed: bool,
}
impl Client {
    pub fn start(host: Host) -> Result<Self> {
        let mut command = Command::new(&host.python);
        // Said on the command line, because the packaged Python ignores the environment.
        command.args(["-X", "utf8", "-u"]).arg(&host.script);
        if let Some(data) = &host.data {
            command.arg("--data").arg(data);
        }
        let log = host.log.as_ref().and_then(|path| {
            std::fs::create_dir_all(path.parent()?).ok()?;
            std::fs::File::create(path).ok()
        });
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(log.map_or_else(Stdio::null, Stdio::from));
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command.spawn().map_err(|error| {
            if error.kind() == std::io::ErrorKind::NotFound {
                anyhow!(
                    "실행에 필요한 파이썬을 찾지 못했습니다. 압축 파일을 새 폴더에 모두 푼 뒤 다시 실행해 주세요."
                )
            } else {
                anyhow!("실행에 필요한 파이썬을 시작하지 못했습니다. ({error})")
            }
        })?;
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
            host,
            child,
            input,
            replies,
            serial: 0,
            failed: false,
        })
    }
    /// Whether the host is gone or cannot be trusted any more. Only a new one helps.
    pub fn failed(&self) -> bool {
        self.failed
    }
    /// Why the host ended, as far as its log tells.
    fn ended(&self) -> String {
        let log = self.host.log.as_ref();
        let log = log.and_then(|path| std::fs::read(path).ok());
        reason(&String::from_utf8_lossy(&log.unwrap_or_default())).into()
    }
    pub fn request(&mut self, method: &str, path: &str, body: Value) -> Result<Value> {
        if self.failed {
            bail!("연결이 끊겼습니다. 다시 연결한 뒤 보낸 요청이 처리되었는지 확인해 주세요.");
        }
        self.serial += 1;
        let frame = json!({"id":self.serial,"method":method,"path":path,"body":body});
        let result = (|| -> Result<Value> {
            // A host that is gone cannot be written to; its last words say more than that error.
            let _ = serde_json::to_writer(&mut self.input, &frame)
                .map_err(std::io::Error::from)
                .and_then(|()| self.input.write_all(b"\n"))
                .and_then(|()| self.input.flush());
            let patience = if self.serial == 1 { FIRST_REPLY } else { REPLY };
            let reply = match self.replies.recv_timeout(patience) {
                Ok(reply) => reply.map_err(anyhow::Error::msg)?,
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    bail!("응답을 확인하지 못했습니다. 요청은 자동 재전송하지 않습니다.")
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => bail!(self.ended()),
            };
            if let Some(fatal) = reply["fatal"].as_str() {
                bail!(if fatal.is_empty() {
                    self.ended()
                } else {
                    fatal.into()
                });
            }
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

/// Turns the end of a Python error report into something a person can act on.
fn reason(log: &str) -> &'static str {
    let last = log.lines().rfind(|line| !line.trim().is_empty());
    match last.unwrap_or_default() {
        line if line.starts_with("ModuleNotFoundError") || line.starts_with("ImportError") => {
            "실행에 필요한 파이썬 구성 요소가 없습니다. 압축 파일을 새 폴더에 모두 푼 뒤 다시 실행해 주세요."
        }
        line if line.contains("can't open file") => {
            "프로그램 파일을 찾지 못했습니다. 압축 파일을 새 폴더에 모두 푼 뒤 다시 실행해 주세요."
        }
        _ => "작업실 프로그램이 예상치 못하게 끝났습니다. 다시 연결해 주세요.",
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
    fn a_host_that_cannot_start_says_what_to_do() {
        let start = |script: &str| {
            let folder = std::env::temp_dir().join(format!("dorka-client-{}", std::process::id()));
            std::fs::create_dir_all(&folder).unwrap();
            let file = folder.join("host.py");
            std::fs::write(&file, script).unwrap();
            let host = Host {
                python: "python3".into(),
                script: file,
                data: None,
                log: Some(folder.join("host.log")),
            };
            let mut client = Client::start(host).unwrap();
            let error = client.get("/").unwrap_err().to_string();
            assert!(client.failed());
            error
        };
        assert!(start("import no_such_module").contains("구성 요소"));
        assert!(start("print('{\"fatal\": \"이미 실행 중\"}')").contains("이미 실행 중"));
        assert!(start("raise ValueError('secret')").contains("다시 연결"));
        let missing = Host {
            python: "/no/such/python".into(),
            script: "host.py".into(),
            data: None,
            log: None,
        };
        let error = Client::start(missing).err().unwrap().to_string();
        assert!(error.contains("파이썬을 찾지 못했습니다"));
    }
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
