# Cowork

A standalone Windows desktop project for human and agent workrooms. This repository owns the application, its Python execution host, the Orca adapter, tests and artwork. GPUI is a version-pinned UI dependency; this is not an app inside the GPUI repository.

![Native workroom with a synthetic local task](docs/workroom.png)

The screenshot shows a local deterministic task and a saved Orca binding. It is not evidence of a live model response.

## Features

- Workrooms, team membership and editable agent profiles.
- Select an existing local Orca conversation and bind it to a profile.
- Submit tasks, inspect results, stop local work or detach remote result collection.
- Activity animation driven by stored task state, with reduced motion support.
- Private stdio communication with the execution host; no desktop HTTP listener.

## Build and run

Requirements: Windows Rust/MSVC toolchain, Python 3.12+, and Git access to the pinned [GPUI dependency](https://github.com/MichaelAlbertIhm/gpui). That dependency is currently private; a public clone of this repository alone does not grant access. Its source is not redistributed here.

```powershell
python -m pip install -r apps/cowork-desktop/host/requirements.txt
$env:CARGO_NET_GIT_FETCH_WITH_CLI = 'true'
cargo build --locked -p cowork-desktop
python scripts/package_cowork.py --exe target/debug/cowork-desktop.exe
.\dist\cowork-desktop\Run-Cowork.cmd
```

Open Orca locally before connecting a conversation. The default database lives under `%LOCALAPPDATA%/CoworkDesktop/data`; `--data` selects another directory. `--python` selects a Python executable. Data, credentials, build output and research worktrees are excluded from version control.

## Validate

```powershell
python -m pip install -r apps/cowork-desktop/host/tests/requirements.txt
python -m pytest apps/cowork-desktop/host/tests -q
cargo test --locked -p cowork-client
cargo fmt --all --check
```

[Desktop usage](apps/cowork-desktop/README.md) · [Architecture and limits](apps/cowork-desktop/DESIGN.md) · [Artwork provenance](docs/ASSETS.md) · [Validation scope](docs/VALIDATION.md)

[Connection scope](docs/CONNECTION-SCOPE.md) · [Orca structure and live test](docs/ORCA-ANALYSIS.md) · [Provider capability watch](docs/PROVIDER-WATCH.md)
