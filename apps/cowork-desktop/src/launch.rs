//! Finding the files of the installation, and telling the person when something is wrong
//! before there is a window to say it in.
use cowork_client::Host;
use std::{
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    thread::ThreadId,
};

/// The two programs a workroom can come from.
pub struct Hosts {
    /// What the person has, behind the login.
    pub own: Host,
    /// Examples to look at without a login. Knows nothing of the other one's data.
    pub tour: Host,
}

/// Where this program keeps things of this person.
pub fn home() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA").unwrap_or_else(|| ".".into());
    PathBuf::from(base).join("CoworkDesktop")
}

/// The Python that came with the package, or the one of this computer.
pub fn python(installation: Option<&Path>) -> PathBuf {
    installation
        .map(|folder| folder.join("python/python.exe"))
        .filter(|file| file.exists())
        .unwrap_or_else(|| "python".into())
}

/// Started from inside the zip, Windows unpacks the program alone and nothing it needs.
pub fn incomplete(host: &Path, assets: &Path) -> Option<&'static str> {
    (!host.is_file() || !assets.join("characters").is_dir()).then_some(
        "Dorka 실행에 필요한 파일이 옆에 없습니다.\n\n\
         압축 파일 안에서 바로 실행하면 이렇게 됩니다. 압축 파일을 마우스 오른쪽 단추로 누르고 \
         \"압축 풀기\"를 고른 다음, 새로 생긴 폴더에서 다시 실행해 주세요.",
    )
}

/// Tells about an error on the main thread, which would otherwise just close the window.
pub fn watch_for_crashes(quiet: bool) {
    static TOLD: AtomicBool = AtomicBool::new(false);
    let main: ThreadId = std::thread::current().id();
    let usual = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic| {
        usual(panic);
        if std::thread::current().id() != main || TOLD.swap(true, Ordering::Relaxed) {
            return;
        }
        let file = home().join("error.txt");
        let _ = std::fs::create_dir_all(home());
        let _ = std::fs::write(&file, panic.to_string());
        if !quiet {
            tell(&format!(
                "예상하지 못한 문제로 Dorka를 닫아야 합니다. 다시 실행해 주세요.\n\n\
                 같은 일이 반복되면 이 파일을 함께 보내 주세요.\n{}",
                file.display()
            ));
        }
    }));
}

/// Shows a message and waits until it is read.
#[cfg(windows)]
pub fn tell(message: &str) {
    #[link(name = "user32")]
    unsafe extern "system" {
        fn MessageBoxW(
            owner: *const core::ffi::c_void,
            text: *const u16,
            title: *const u16,
            kind: u32,
        ) -> i32;
    }
    const WARNING_IN_FRONT: u32 = 0x30 | 0x1_0000;
    let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (text, title) = (wide(message), wide("Dorka"));
    // SAFETY: both texts end with a zero and outlive the call; no owner window is allowed.
    unsafe {
        MessageBoxW(
            std::ptr::null(),
            text.as_ptr(),
            title.as_ptr(),
            WARNING_IN_FRONT,
        )
    };
}
#[cfg(not(windows))]
pub fn tell(message: &str) {
    eprintln!("{message}");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_without_its_files_is_noticed() {
        let app = Path::new(env!("CARGO_MANIFEST_DIR"));
        let host = app.join("host/desktop_host.py");
        assert!(incomplete(&host, &app.join("assets")).is_none());
        assert!(incomplete(&app.join("nothing.py"), &app.join("assets")).is_some());
        assert!(incomplete(&host, &app.join("host")).is_some());
        assert_eq!(python(Some(app)), PathBuf::from("python"));
    }
}
