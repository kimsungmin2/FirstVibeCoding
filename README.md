# SM 오피스 (Pixel Works Studio)

AI 직원들이 실제 게임 스튜디오 사무실에서 일하는 것처럼 보여주는 대시보드입니다. 총괄PD(사용자)가 직원에게 작업을 배정하면, [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk)로 구동되는 각 직원이 자기 역할에 맞는 시스템 프롬프트와 작업 폴더 안에서 실제로 파일을 쓰고 코드를 작성합니다. 단순한 게임이 아니라, 진짜로 동작하는 작업 위임 도구입니다.

![오피스 미리보기](docs/screenshot.png)

*실제 앱 화면을 그대로 캡처한 스크린샷이 아니라, 실제 레이아웃 좌표와 캐릭터 스프라이트로 재구성한 미리보기 이미지입니다 (자동 스크린샷 도구를 이 환경에서 쓸 수 없어서).*

## 구성

| 폴더 | 내용 |
|---|---|
| `backend/` | NestJS API — 직원/작업/위임 관리 + Claude Agent SDK 연동. 동시에 **백엔드 개발자** 직원의 작업 폴더(cwd)이기도 합니다. |
| `frontend/` | React 대시보드 — 오피스 화면, 실시간 작업 로그, 지시 UI. 동시에 **프론트엔드 개발자** 직원의 작업 폴더입니다. |
| `design/` | 초기 디자인 목업 (Claude Design 캔버스로 만든 카이로소프트풍 시안) |
| `workspace/` | 코드를 직접 작성하지 않는 직원(보조PD·UI/UX·디자이너)들의 작업 산출물 폴더 |

## 직원 구성

| 직원 | 역할 | 코드 작성 | 작업 폴더 |
|---|---|---|---|
| 춘식이 | 보조PD | ✗ (문서만) | `workspace/assistant-pd/` |
| 덕배 | UI/UX 담당 | ✗ (문서/목업) | `workspace/ui-ux/` |
| 만수 | 디자이너 | ✗ (문서/SVG) | `workspace/designer/` |
| 옹삼 | 백엔드 개발자 | ✓ | `backend/` |
| 밤티 | 프론트엔드 개발자 | ✓ | `frontend/` |

역할별 시스템 프롬프트와 도구 권한은 `backend/src/employees/seed/employee-seed.data.ts`에서 관리합니다.

## 핵심 기능

- **개별 작업 배정** — 직원을 클릭하면 자유 텍스트로 작업을 지시할 수 있습니다 (`POST /tasks`).
- **총괄 지시(위임)** — 지시를 하나만 입력하면 보조PD가 관련 직원들에게 자동으로 나눠 배정합니다 (`POST /delegations`, 구조화된 JSON 플래닝 사용).
- **실시간 실행 로그** — 파일 쓰기, 명령 실행 등을 대시보드에서 폴링으로 실시간 확인할 수 있습니다.
- **이슈 에스컬레이션** — 직원이 스스로 판단하기 어려운 사안은 `[NEEDS_INPUT]` 마커로 표시되어 HUD 배지와 토스트 알림으로 전달됩니다.
- **디자인 일관성** — 디자이너는 `style-guide.md`를 스스로 만들고 매 작업마다 참고·갱신합니다.
- **다시 요청하기** — 완료·실패한 작업을 이전 맥락을 포함해 바로 재배정할 수 있습니다.
- **자유 이동 오피스 뷰** — 직원들은 대기 중일 때 사무실을 돌아다니다가, 작업이 들어오면 자기 자리로 돌아갑니다.

## 시작하기

### 1. 백엔드

```bash
cd backend
cp .env.example .env
```

`.env`에 [Anthropic 콘솔](https://console.anthropic.com/)에서 발급한 `ANTHROPIC_API_KEY`를 채워 넣으세요 (API 전용 크레딧이 별도로 필요합니다 — Claude Pro/Max 구독과는 무관).

```bash
npm install
npm run start:dev
```

### 2. 프론트엔드

```bash
cd frontend
npm install
npm run dev
```

`frontend/.env`의 `VITE_API_URL`이 백엔드가 실제로 뜬 포트를 가리키는지 확인하세요 (기본값은 `backend/.env`의 `PORT`).

## 알려진 한계

- 작업은 승인 절차 없이 바로 실행됩니다 (`permissionMode: acceptEdits`) — 검수 루프는 아직 없습니다.
- 같은 직원에게 동시에 작업이 들어오면 바쁜 쪽은 실행되지 않고 스킵됩니다 (큐잉 없음).
- 코드를 쓰지 않는 직원(보조PD/UI-UX/디자이너)은 Bash·웹 접근이 없어서, 실제 이미지 생성이나 렌더링 검증 없이 문서/SVG 스펙까지만 만듭니다.
- 서버 재시작 시 진행 중이던 작업/위임은 자동으로 "실패"로 정리됩니다 (재개되지 않음).

## 설정

- `backend/.env`의 `AGENT_MODEL`로 사용할 모델을 변경할 수 있습니다 (기본값 `claude-sonnet-5`).
- `backend/.env`의 `PROJECT_ROOT`가 이 저장소의 루트를 가리켜야 각 직원의 작업 폴더 스코프가 올바르게 계산됩니다.

## 크레딧

- 캐릭터 스프라이트: [Kenney](https://kenney.nl) "RPG Urban Pack" (CC0) — `frontend/public/sprites/urban/`
