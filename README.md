# Dorka

A standalone Windows desktop project for human and agent workrooms. This repository owns the application, its Python execution host, the Orca adapter, tests and artwork. GPUI is a version-pinned UI dependency; this is not an app inside the GPUI repository.

The MVP integration also includes the Mantine web UI backed by the same authenticated Python
domain. See [MVP scope, activation and remaining qualification](docs/DORKA-MVP.md).
Design changes are frozen while the existing execution features are integrated and qualified.

![Native workroom with a synthetic local task](docs/workroom.png)

The screenshot shows a local deterministic task and a saved Orca binding. It is not evidence of a live model response.

## Features

- Workrooms, team membership and editable agent profiles.
- Select an existing local Orca conversation and bind it to a profile.
- Submit tasks, inspect results, stop local work or detach remote result collection.
- Search all saved task records with status filters and paging; resume Orca result collection from a saved receipt without sending the prompt again.
- Show queue positions and serialize dispatch against the saved execution session, including collectors still shutting down.
- Activity animation driven by stored task state, with reduced motion support.
- Google sign-in creates a Dorka user before entering the workroom; LLM connections belong to that user.
- Private stdio communication with the execution host. Google sign-in temporarily opens a loopback callback only.

## Build and run

Requirements: Windows Rust/MSVC toolchain, Python 3.12+, and Git access to the pinned [GPUI dependency](https://github.com/MichaelAlbertIhm/gpui). That dependency is currently private; a public clone of this repository alone does not grant access. Its source is not redistributed here.

```powershell
python -m pip install -r apps/cowork-desktop/host/requirements.txt
$env:CARGO_NET_GIT_FETCH_WITH_CLI = 'true'
cargo build --locked -p cowork-desktop
python scripts/package_cowork.py --exe target/debug/cowork-desktop.exe
.\dist\cowork-desktop\cowork-desktop.exe
```

The Windows executable can also be cross-built on Linux with `mingw-w64` and Rust's `x86_64-pc-windows-gnu` target:

```sh
rustup target add x86_64-pc-windows-gnu
CARGO_NET_GIT_FETCH_WITH_CLI=true cargo build --locked --release --target x86_64-pc-windows-gnu -p cowork-desktop
python3.12 -m pip install zstandard
python3.12 scripts/windows_python.py --output /tmp/windows-python
python3 scripts/package_cowork.py --exe target/x86_64-pc-windows-gnu/release/cowork-desktop.exe --python /tmp/windows-python
```

`windows_python.py` puts a private Python 3.12 with the host's packages next to the program, so that users install nothing. It downloads the files listed with their checksums in `scripts/windows-python.lock.json` from conda-forge and PyPI; their licences are included in the result.

This build compiles its shaders at start-up with `d3dcompiler_47.dll`, which is part of Windows 10 and later. It has been exercised under Wine only.

Open Orca locally before connecting a conversation. The default database lives under `%LOCALAPPDATA%/CoworkDesktop/data`; `--data` selects another directory. `--python` selects a Python executable. Data, credentials, build output and research worktrees are excluded from version control.

Configure the application's Desktop OAuth client once using the login screen or `DORKA_GOOGLE_CLIENT_FILE`. End users sign in with their own Google accounts; they do not create their own OAuth clients. See [Google login setup and limits](docs/GOOGLE-LOGIN.md). The legacy data path and executable name remain compatible; existing anonymous `desktop_owner` data is preserved without automatically assigning it to the first Google user.

## Validate

Build the combined candidate after building the native executable:

```powershell
cd apps/dorka-web
npm ci
npm run build
python build-review.py
cd ../..
python scripts/package_dorka_mvp.py --exe target/debug/cowork-desktop.exe --output dist/dorka-mvp-candidate
python scripts/verify_dorka_package.py --package dist/dorka-mvp-candidate --output evidence/package-check.json
```

Use a fresh candidate directory. Activation is separate from packaging; the installer preserves
the existing data directory and backs up SQLite before switching the managed release.

```powershell
python -m pip install -r apps/cowork-desktop/host/tests/requirements.txt
python -m pytest apps/cowork-desktop/host/tests -q
cargo test --locked -p cowork-client -p dorka-stage3d
cargo fmt --all --check
```

[3D 작업실 핸드오프 (한국어)](docs/HANDOFF.md)

[Desktop usage](apps/cowork-desktop/README.md) · [Architecture and limits](apps/cowork-desktop/DESIGN.md) · [Artwork provenance](docs/ASSETS.md) · [Validation scope](docs/VALIDATION.md)

[Connection scope](docs/CONNECTION-SCOPE.md) · [Orca structure and live test](docs/ORCA-ANALYSIS.md) · [Provider capability watch](docs/PROVIDER-WATCH.md)

[Orca gap review and implementation](docs/ORCA-GAP-IMPLEMENTATION.md)
