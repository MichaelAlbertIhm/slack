# 3D 작업실 핸드오프

기준: 2026-12-27, slack `main` `9167fe3`, gpui `main` `628a070`.

이 문서는 2026-12-24부터 25일까지 진행한 3D 작업을 처음 맡는 사람이나 새 Claude 세션이 이어받기 위한 것이다.
3D 이전부터 있던 기능(로그인, 작업 요청, LLM 연결)은 [README](../README.md)와 [MVP 문서](DORKA-MVP.md)를 본다.

## 지금 상태

2D 그림이던 작업실과 캐릭터가 웹 앱과 Windows 앱에서 모두 3D로 바뀌었고, 코드는 전부 `main`에 있다.
남은 가장 큰 일은 **실제 기기에서 확인하는 것**이다. 지금까지는 그래픽 카드가 없는 클라우드 컨테이너에서만 실행했다.

- **캐릭터 24명.** 처음 그림을 따른 19명과 새로 디자인한 5명(모리, 코랄, 모모, 하루, 도트).
- **동작.** 걷기, 책상 작업, 회의, 휴식 같은 상태별 동작과 탁구, 가위바위보, 체조, 춤, 단체 사진처럼 함께 하는 동작. 캐릭터마다 자기 몸에 맞춘 동작 파일이 따로 있다.
- **작업실.** 방 6개, 가구 1,008디자인(크기까지 세면 1,429종). 가구 배치는 보는 사람의 날짜에 따라 매일 바뀐다.
- **Windows 앱.** 로그인 없이 보는 "둘러보기"가 있고, Python까지 함께 묶여 있어 따로 설치할 것이 없다.

### 병합된 PR

| 저장소 | PR | 내용 |
| --- | --- | --- |
| slack | #2 | 3D 작업실, 가구, 길찾기 |
| slack | #4 | 웹 3D 엔진과 작업실 화면 |
| slack | #1 | 동작 클립과 생성기 |
| slack | #3 | 캐릭터 모델과 생성기 |
| slack | #5 | Windows 앱의 3D 화면 |
| gpui | #47 | Linux에서 Windows용 실행 파일 빌드 |

3D 작업 브랜치 6개에서 `main`에 없는 커밋은 0개다. 새 작업은 `main`에서 시작한다.
`Cargo.toml`이 고정한 gpui 커밋 `5a08c7b`도 gpui `main`에 들어 있어서, 작업 브랜치를 지워도 빌드가 깨지지 않는다.
gpui에 열려 있는 PR 41, 45, 46은 이 작업과 관계없다.

## 아직 확인하지 못한 것

1. **실제 Windows PC.** Windows 앱은 Wine 9에서만 실행했다. 실제 Windows와 실제 그래픽 카드에서는 한 번도 켜 보지 않았다.
   gpui `5a08c7b`를 Windows에서 직접(MSVC) 빌드하는 것도 확인하지 못했다.
2. **실제 휴대폰의 속도.** 웹 3D 화면은 소프트웨어 렌더링으로만 봤다. 느리면 해상도와 그림자를 자동으로 낮추지만, 실제 프레임 수는 모른다.
3. **Google 로그인.** Desktop OAuth 클라이언트 JSON이 있어야 하는데 아직 만들지 않았다. 만드는 법은 [GOOGLE-LOGIN.md](GOOGLE-LOGIN.md)에 있다.
   웹의 3D 작업실은 로그인한 화면에만 있으므로, 로그인이 되어야 웹에서 캐릭터까지 볼 수 있다.
4. **휴대폰에 이미 설치된 웹 버전.** MVP 문서에 나온 기존 설치본에 이번 `main`을 배포했는지 확인되지 않았다.

실행 파일에 서명이 없어서 처음 열 때 Windows 경고가 나온다.

### 아직 정하지 않은 것

- **소라, 아리, 노아, 린의 디자인.** gal 디자인(`sora`, `ari`, `noah`, `rin`)과 픽셀 원본(`sora-px` 등)이 둘 다 들어 있다.
  저장된 프로필이 앞의 id를 쓰기 때문에 gal 쪽이 그 id를 이어받았다. 하나를 빼려면 [ACTION-CLIPS.md](ACTION-CLIPS.md)의 설명대로 동작을 빼고 `characters.json`, `placement.ts`, `host/app.py`의 `CharacterId`도 고친다. gal을 뺄 때는 저장된 프로필도 옮겨야 한다.
- **새 캐릭터 5명의 이름과 모습.** Claude가 정한 임시안이고, 프로젝트 주인의 평가는 아직 없다.

## 먼저 할 일

1. Windows PC에서 앱을 켜고 "둘러보기"로 들어가 본다. 문제가 있으면 `%LOCALAPPDATA%\CoworkDesktop`의 `host-log.txt`, `tour-log.txt`, `error.txt`를 본다.
2. OAuth 클라이언트를 만들어 Google 로그인을 한 번 끝까지 해 본다.
3. 로그인한 웹 화면을 휴대폰에서 열어 **작업실**의 속도와 발열을 본다.
4. 느리면 가구 수(`arrange.ts`)와 캐릭터의 간단한 모형(`extras.coarse`)을 쓰는 거리(`engine/lod.ts`)부터 조절한다.

## 실행하고 확인하는 법

### 웹

```sh
cd apps/dorka-web
npm ci
npm run dev      # /tests/world3d/room-preview.html : 캐릭터 대신 캡슐이 나오는 방
                 # /tests/world3d/furniture-preview.html?kind=sofa,lab : 가구 목록
npm run build
node --experimental-strip-types --test $(find tests -name '*.test.mjs')
node tests/world3d/validate-3d-assets.mjs   # 모델과 동작 파일이 규칙에 맞는지
```

### Windows 앱과 서버

Linux에서 Windows용 실행 파일을 만드는 명령은 [README](../README.md#build-and-run)에 있다. 비공개인 gpui 저장소를 읽을 권한이 필요하다.

```sh
cargo test --locked -p cowork-client -p dorka-stage3d
python -m pytest apps/cowork-desktop/host/tests -q
python scripts/test_character_clips.py
```

### 2026-12-27에 `9167fe3`에서 돌린 결과 (Linux)

| 검사 | 결과 |
| --- | --- |
| 웹 테스트 | 318개 통과 |
| 웹 타입 검사와 빌드 | 통과 |
| 3D 파일 검사 | 통과 |
| 동작 클립 테스트 | 14개 통과 |
| Rust (`cowork-client`, `dorka-stage3d`) | 23개 통과 |
| 서버 테스트 | 296개 통과, 12개 실패 |
| Windows용 실행 파일 빌드 | 통과 |

서버 테스트 12개는 API 키를 Windows에서만 저장할 수 있어서 Linux에서 실패한다. 3D 작업 전에도 같은 수가 실패했다.
12개보다 많거나 다른 이름이 실패하면 새로 생긴 문제다.

## 코드가 있는 곳

| 부분 | 위치 | 자세한 문서 |
| --- | --- | --- |
| 웹 3D 엔진 | `apps/dorka-web/src/world3d/engine/` | [3D 파일 규칙](CHARACTER-3D-CONTRACT.md) |
| 누가 언제 무엇을 하는지 | `apps/dorka-web/src/world3d/social.ts`, `open.ts` | 같은 문서의 Places and breaks |
| 방, 조명, 카메라, 길찾기 | `apps/dorka-web/src/world3d/room/` | [웹 README](../apps/dorka-web/README.md#3d-workroom) |
| 가구 | `apps/dorka-web/src/world3d/furniture/` | [웹 README](../apps/dorka-web/README.md#3d-furniture) |
| 지도(방, 의자, 놀이 장소) | `apps/cowork-desktop/assets/office-world.json` | 웹과 Windows 앱이 함께 쓴다 |
| 모델 생성기 | `scripts/characters3d/` | [CHARACTER-3D-MODELS.md](CHARACTER-3D-MODELS.md) |
| 동작 생성기 | `scripts/build_character_clips.py`, `scripts/character_clips/` | [ACTION-CLIPS.md](ACTION-CLIPS.md) |
| 만들어진 모델과 동작 | `apps/cowork-desktop/assets/characters3d/` | 손으로 고치지 않고 생성기로 다시 만든다 |
| Windows 앱의 3D | `crates/dorka-stage3d/`, `apps/cowork-desktop/src/` | [데스크톱 README](../apps/cowork-desktop/README.md) |

웹은 three.js 0.188.0으로 그린다. GPUI는 삼각형을 그리지 못하므로, Windows 앱은 웹의 방을 미리 그림으로 구워 두고(`assets/world3d`) 그 위에 캐릭터와 움직이는 것을 CPU로 그린다.

## 바꿀 때 함께 해야 하는 일

웹과 Windows 앱은 같은 기능을 따로 구현한다. 한쪽만 고치면 두 앱이 서로 달라진다.

| 바꾼 것 | 함께 할 일 |
| --- | --- |
| 방(`world3d/room`)이나 지도 | `apps/dorka-web`에서 `node tests/world3d/bake-desktop.mjs`. 한 번에 저장소가 약 8 MB 커지므로 마지막에 한 번만 |
| 가구 | `node tests/world3d/bake-furniture.mjs`. 결과가 약 18 MB라 역시 마지막에 한 번만 |
| `room/navigation.ts` | `navigation.rs` |
| `social.ts` | `mingle.rs`, `pastimes.rs` |
| `open.ts`의 자리 규칙 | `worker_status.rs` |
| `engine/`의 `toon.ts` | `raster.rs` |
| `engine/`의 `animator`, `gaze`, `face`, `springs`, `emote` | `crates/dorka-stage3d/src/`의 같은 이름 파일 |
| `room/effects.ts` | `crates/dorka-stage3d/src/effects.rs` |
| `room/furniture.ts`, `life.ts`, `details.ts`의 움직임 | `moving.rs` |
| 캐릭터의 관절이나 비율 | `build_character_clips.py --bodies <모델 폴더>`로 동작을 다시 만들고 테스트 |
| 책상, 의자, 놀이 기구의 크기 | 손과 몸이 닿는 위치가 동작에 들어 있으므로 [ACTION-CLIPS.md](ACTION-CLIPS.md)의 표에 맞춘다(방에서는 1.75배) |
| 캐릭터 추가 | 모델과 동작을 만든 뒤 `scripts/add_character.py ID NAME KIND` |

## 지켜야 하는 한도

- 캐릭터 하나는 삼각형 24,000개와 1.2 MB까지. 여러 캐릭터가 이미 한도에 가깝다(민은 23,600개).
- 방 전체는 삼각형 100,000개와 메시 70개 미만. 많은 날은 약 98,000개까지 가므로 고정 소품을 더하려면 무언가를 빼야 한다.
- 웹 페이지의 보안 설정(CSP)이 `blob:`과 `data:`를 막아서 GLB에 텍스처를 넣을 수 없다. 색은 정점에 넣는다.
- 카메라 방향은 고정이다. 뒤를 향한 면은 지워져 있어서 카메라를 돌리면 구멍이 보인다.
- 가구 id(`종류-디자인-크기`)는 바꾸지 않는다.

## 작업 방침

프로젝트 주인이 정한 것이다.

- 3D 모델은 원본 픽셀 그림과 닮고 귀여워야 하며 외곽선은 진하게 한다. 새 캐릭터는 8방향 그림을 먼저 그리고 모델을 거기에 맞춘다.
- 새 캐릭터와 동작을 더해도 된다.
- GitHub Actions는 쓰지 않는다. 검사는 직접 돌리고 커밋 메시지에 `[skip ci]`를 넣는다.
- README에는 디자인 변경이 동결됐다고 적혀 있지만, 그 뒤에 시각 개선을 요청받아 3D 작업을 했다.

## 저장소 밖에 있는 자료

Claude 프로젝트 `dorka`의 파일함에 있다. 없어도 빌드하고 고칠 수 있다.

- `windows-app/`: 완성된 앱 `Dorka-Windows-3D.zip`, 실행 영상 `dorka-windows-running.mp4`
- `engine/`, `animation/`: 웹 작업실과 동작 영상. 전체 모습은 `engine/3d-workroom-final.mp4`
- `characters3d/compare-24.png`: 24명을 원본 그림과 나란히 놓은 그림
- `characters3d/preview-tool/`, `furniture/tools/`: 모델 비교 그림과 가구 도감을 만드는 보조 도구. 저장소에는 없다.
