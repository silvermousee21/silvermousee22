# Implementation Plan: demodev Tasks 풀스택 전환 — Supabase + Vercel

**Branch**: `003-supabase-vercel-migration` | **Date**: 2026-05-22 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/003-supabase-vercel-migration/spec.md`

## Summary

`001-todo-app`의 클라이언트 단일 사용자 + localStorage 구조를, 동일한 디자인·
인터랙션·접근성을 100% 보존한 채 **Supabase(Auth + Postgres + RLS) + Vercel** 풀
스택 SaaS로 전환한다. 데이터 영속화·인증·"오늘" 정책만 교체하고, 시각·키보드·
통계 정책은 그대로다. 본 작업은 헌법 v1.1.0의 원칙 III("No backend")와 직접
충돌하므로 **헌법 v2.0.0 MAJOR 개정**을 본 feature 안에서 수행한다 — 원칙 III를
"Single Backend (Supabase only)"로 재정의하고 Technology Constraints를 갱신한다.
원칙 I/II/IV/V/VI는 보존된다.

기술 접근: (1) `@supabase/ssr`로 Next.js App Router의 server/client/middleware
세 종 Supabase 클라이언트 구성, (2) 도메인 모듈(`src/lib/store/*`)은 그대로 순수
유지하고 그 위에 **`src/lib/api/`**(repository) 계층을 새로 도입해 모든 I/O를
격리, (3) **DB 트리거**로 신규 가입자에게 `SAMPLE_TASKS` 1회 시드, (4) **RLS**
로 모든 격리를 서버 측에서 강제, (5) `NEXT_PUBLIC_TODAY_OVERRIDE` 환경 변수를
Provider 계층에서 한 번 읽어 도메인 모듈에 *주입*(헌법 VI 유지).

## Technical Context

**Language/Version**: TypeScript 5.x (strict), Node.js 20+
**Primary Dependencies**: Next.js 15 (App Router), React 18, Vitest, @testing-
library/react, @testing-library/jest-dom, @testing-library/user-event, jsdom,
**@supabase/supabase-js** (^2), **@supabase/ssr** (^0.5)
**Storage**: **Supabase Postgres** (사용자 데이터 단일 진실원). 사용자
선호(`theme`)는 Postgres `profiles` 테이블 또는 `auth.users.user_metadata`에 둠
— 단순화를 위해 후자 선호. localStorage는 사용자 데이터의 진실원으로 쓰지
않음(있더라도 무시).
**Testing**: Vitest + React Testing Library (jsdom, 컴포넌트), Vitest (Node,
순수 도메인 모듈 + repository 단위), **RLS 통합 테스트는 dev Supabase
프로젝트에 대한 별도 스위트**(테스트 사용자 2명으로 격리 시나리오 검증).
**Target Platform**: Vercel(Next.js App Router native), 최신 데스크톱 브라우저.
**Project Type**: Web application — 프론트엔드 단일 코드베이스 + 매니지드
백엔드(Supabase), 자체 서버 코드 없음. App Router 페이지가 인증 가드 + 데이터
fetch를 담당.
**Performance Goals**: 첫 데이터 표시 ≤1.5s(네트워크 포함, 캐시 후 즉시),
인증·CRUD 왕복 ≤500ms 체감, 뷰/테마 전환은 spec 001 수준의 즉시 반응(<100ms).
**Constraints**: 단일 백엔드 공급자(Supabase), 자체 서버 코드 없음, 추가 라이
브러리는 Supabase 공식 SDK 외 도입 금지. 시크릿은 서버 전용(`NEXT_PUBLIC_`
접두는 anon key/URL/TODAY에만). 모바일 반응형·다국어·실시간 동기화 OOS.
**Scale/Scope**: 다중 사용자(초기 100명 가정, Supabase Free tier 한도 내),
7 user stories, FR 27건, NFR 4건, SC 10건. 헌법 v2.0.0 개정 동반.

## Constitution Check

*GATE: Phase 0 연구 전 통과 필수. Phase 1 설계 후 재확인. 현재 헌법 v1.1.0.*

| 원칙 | 게이트 | 초기 평가 (Phase 0 전) |
|------|--------|------------------------|
| I. Test-First (NON-NEGOTIABLE) | 인증/RLS/repository/시드 동작에 구현 전 실패 테스트 존재 | **PASS** — tasks 단계에서 각 코드 작업마다 선행 테스트(repository 단위, RLS 통합, 컴포넌트 행위). |
| II. Design Fidelity | 시각·인터랙션 회귀 0, 디자인 토큰·스타일 그대로 | **PASS** — NFR-002/004, FR-020 명시. 본 feature는 시각·CSS·아이콘을 건드리지 않음. |
| III. Simplicity & YAGNI (v1.1.0) | "No backend. localStorage only." | **⚠ JUSTIFIED VIOLATION** — Supabase 도입은 사용자 의도 + 다중 사용자 가치를 위해 본질적으로 필요. 본 feature의 FR-025~027이 헌법 v2.0.0 MAJOR 개정으로 원칙 III를 "Single Backend (Supabase only)"로 재정의함으로써 이 위반을 거버넌스 차원에서 해소. Complexity Tracking에 정식 등재. |
| IV. Component Modularity | 화면·공유·도메인·신규 repository 계층 분리 | **PASS** — 신규 `src/lib/api/` 계층이 도메인(`src/lib/store/*`)과 UI 사이를 격리. 화면 컴포넌트는 repository만 호출, 직접 Supabase SDK를 import하지 않음. |
| V. Accessibility | 시맨틱·aria·키보드 보존 | **PASS** — FR-021. 인증 폼도 spec 001의 시맨틱·키보드 약속을 그대로 따름. |
| VI. Deterministic & Pure Domain | `src/lib/store/*` React/DOM 비의존, ambient 시점·랜덤·storage 미사용 | **PASS·강화** — TODAY를 환경 변수에서 Provider 계층으로 한 번 읽어 도메인에 주입(FR-017~019). 도메인 모듈은 본 feature에서도 그대로 순수. ID 생성도 계속 Provider 계층 책임. 002의 `audit:purity`가 회귀 0 보장(FR-023, SC-006). |

**Post-Design 재확인 (Phase 1 후)**: data-model·contracts 작성 후 재평가 —
새 도입 영역(인증, RLS, repository, 시드 트리거)이 모두 (a) UI 비의존 계약으로
형식화되고, (b) 도메인 모듈의 순수성을 깨지 않으며, (c) 디자인·접근성 회귀를
유도하지 않는다. **결과: PASS, 신규 위반 없음.** 원칙 III 위반은 v2.0.0 개정
작업으로 정식 해소되며, 그 외 모든 원칙이 보존된다.

## Project Structure

### Documentation (this feature)

```text
specs/003-supabase-vercel-migration/
├── plan.md              # 이 파일 (/speckit-plan)
├── spec.md              # 기능 명세 (/speckit-specify)
├── research.md          # Phase 0 출력
├── data-model.md        # Phase 1 출력 (SQL 스키마 + RLS 요약)
├── quickstart.md        # Phase 1 출력 (개발자 setup)
├── contracts/           # Phase 1 출력
│   ├── auth.md          # 인증 흐름·세션·라우트 보호 계약
│   ├── db-schema.sql    # CREATE TABLE / RLS / TRIGGER 정식 SQL
│   └── client-api.md    # 클라이언트 repository / 환경 변수 계약
├── checklists/
│   └── requirements.md  # 명세 품질 체크리스트
└── tasks.md             # Phase 2 출력 (/speckit-tasks — plan이 만들지 않음)
```

### Source Code (repository root)

```text
src/
├── app/                          # Next.js App Router
│   ├── layout.tsx                # 루트 레이아웃: ThemeProvider, ToastProvider 등
│   ├── (public)/                 # 라우트 그룹: 공개
│   │   └── page.tsx              # "/"         → 로그인 화면 (LoginScreen)
│   ├── (protected)/              # 라우트 그룹: 인증 필요 (server-side guard)
│   │   ├── layout.tsx            # Supabase server client로 세션 확인, 미인증 → redirect("/")
│   │   ├── main/page.tsx         # "/main"     → server에서 tasks fetch, client로 hydrate
│   │   ├── calendar/page.tsx     # "/calendar" → 동일
│   │   └── stats/page.tsx        # "/stats"    → 정적 셸, 통계는 클라이언트 합성값
│   └── auth/
│       └── callback/route.ts     # OAuth 콜백 처리 (PKCE 교환)
├── middleware.ts                 # Supabase 세션 갱신 + 보호 라우트 가드 보조
├── lib/
│   ├── types.ts                  # 기존 + 새 DB row 타입 (TaskRow, SubtaskRow)
│   ├── env.ts                    # 환경 변수 스키마(zod 없이 수동) — TODAY, URL, KEY
│   ├── supabase/
│   │   ├── server.ts             # createServerClient() (@supabase/ssr)
│   │   ├── client.ts             # createBrowserClient() (@supabase/ssr)
│   │   └── middleware.ts         # createMiddlewareClient() (@supabase/ssr)
│   ├── api/                      # ★ 신규: I/O 격리 계층 (repository)
│   │   ├── tasks.ts              # listTasks, addTask, updateTask, deleteTask, toggleDone, toggleStar
│   │   ├── subtasks.ts           # addSubtask, toggleSubtask, deleteSubtask
│   │   └── auth.ts               # signInWithPassword, signUp, signInWithOAuth, signOut, getSession
│   ├── store/                    # 기존 순수 도메인 (변경 없음, ambient 시점 미사용)
│   │   ├── sample-data.ts
│   │   ├── dates.ts              # TODAY를 export하지 않고 함수가 인자로 받도록 *유지 또는 보강*
│   │   ├── selectors.ts
│   │   └── reducer.ts            # ID 생성은 여전히 외부 주입
│   └── stats-data.ts             # 통계 고정 합성값 — 변경 없음
├── context/
│   ├── TasksProvider.tsx         # ★ 변경: 초기 데이터를 server prop 또는 api/tasks로,
│   │                             #   mutate는 api/tasks 호출 + 로컬 reducer 적용, todayKey 주입
│   ├── ThemeProvider.tsx         # ★ 변경: 초기값을 user_metadata 또는 cookie에서, 저장은 Supabase
│   ├── AuthProvider.tsx          # ★ 신규: 세션 상태·로그아웃·user 노출
│   └── TodayProvider.tsx         # ★ 신규: env.ts에서 TODAY_KEY 한 번 읽어 컨텍스트로 노출
└── components/                   # 기존 컴포넌트는 호출 대상만 reducer→useTasks로 동일,
                                  # 내부 동작은 변경 없음(디자인 보존)

tests/
├── setup.ts                      # 기존 유지 (jsdom localStorage mock은 자동 무시)
├── unit/                         # 순수 도메인 + repository 단위 (Node, Supabase mock)
│   ├── dates.test.ts             # 기존 (보강 가능)
│   ├── selectors.test.ts
│   ├── reducer.test.ts
│   ├── api/tasks.test.ts         # ★ 신규: repository 단위 (Supabase client mock)
│   ├── api/subtasks.test.ts      # ★ 신규
│   └── api/auth.test.ts          # ★ 신규
├── components/                   # 기존 컴포넌트 테스트 (RTL) — 회귀 검증
└── integration/                  # ★ 신규: 진짜 dev Supabase 프로젝트 대상 RLS·시드 격리
    ├── rls-isolation.test.ts     # 사용자 A·B 격리
    ├── seed-on-signup.test.ts    # 신규 가입자 시드 멱등
    └── auth-flow.test.ts         # 가입/로그인/로그아웃 라운드트립

# 루트 설정
package.json (scripts 갱신: db:reset, db:seed-fixture 등 추가) ·
tsconfig.json · next.config.ts · vitest.config.ts ·
vitest.integration.config.ts (★ 신규) · .env.local.example (★ 신규)
```

**Structure Decision**: 단일 웹 프론트엔드 + 매니지드 백엔드. App Router의
**라우트 그룹**(`(public)`/`(protected)`)으로 인증 경계를 정적으로 분리하고,
`(protected)/layout.tsx`에서 server-side 세션 가드를 단일 지점에서 강제한다.
도메인 모듈(`src/lib/store/*`)은 *변경하지 않고*, 그 위에 **`src/lib/api/`**
repository 계층을 새로 두어 모든 I/O를 격리한다. 이로써 (a) 헌법 IV
Component Modularity가 자연스럽게 강화되고, (b) 헌법 VI Pure Domain이 보존
되며, (c) 컴포넌트는 repository만 호출하므로 Supabase SDK 교체나 mock이 쉽다.
신규 사용자 시드는 **DB 트리거**(`auth.users` INSERT 후 함수 호출)로 두어
클라이언트 신뢰에 의존하지 않는다.

## Complexity Tracking

> 헌법 v1.1.0의 원칙 III가 본 feature의 본질적 의도와 충돌하므로 단일
> **justified violation**으로 등재한다. 본 feature 작업 자체가 헌법 v2.0.0
> MAJOR 개정을 동반해 이 위반을 거버넌스로 해소한다.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| 원칙 III("No backend") — Supabase Postgres + Auth 도입 | 사용자 명시 의도(다중 사용자 SaaS), 데이터 격리·다중 디바이스 일관성은 클라이언트만으로 만족 불가 | 1) localStorage 그대로 + 사용자별 키 분리 → 디바이스 간 동기 불가, 격리는 키 추측 가능. **부적합**. 2) 자체 서버(Node/Express) → Supabase가 Auth+DB+RLS를 매니지드로 제공해 자체 서버보다 운영·보안 양면에서 더 단순(YAGNI 정신 유지). **부적합**. 3) Firebase 등 대안 BaaS → 사용자 명시 선택 위반, RLS만큼 SQL-수준 격리가 직관적이지 않음. **부적합**. |
| (없음 외) | — | — |

본 위반은 헌법 v2.0.0 개정으로 "기존 원칙 III 폐기 + 새 원칙 III(Single
Backend) 정의"라는 형태로 정식 해소되며, 그 이후로는 Complexity Tracking에서
제거된다(다음 plan부터 위반 없음).
