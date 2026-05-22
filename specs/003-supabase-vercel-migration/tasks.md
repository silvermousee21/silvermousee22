---
description: "Task list for 003 — demodev Tasks 풀스택 전환 (Supabase + Vercel)"
---

# Tasks: demodev Tasks 풀스택 전환 — Supabase + Vercel

**Input**: Design documents from `specs/003-supabase-vercel-migration/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/{auth.md, db-schema.sql, client-api.md}, quickstart.md

**Tests**: 테스트는 **필수**다. 헌법 원칙 I(Test-First, NON-NEGOTIABLE)와
spec 003 acceptance scenarios를 만족시키려면 각 코드 작업이 선행 실패
테스트(Red) → 구현(Green) → 정리(Refactor) 순서를 따라야 한다. RLS·시드 등
DB 정책 작업은 통합 테스트(`tests/integration/**`, dev Supabase 프로젝트
대상)로 검증한다.

**Organization**: 작업은 user story 단위로 묶여 독립 구현·테스트가 가능하다.
US1·US2는 동급 P1으로 함께 MVP를 이룬다(인증 + 격리).

**Prerequisite feature**: `002-constitution-vi-alignment`의 산출물
(`audit:purity`, `gate:all`)이 본 feature의 회귀 방어선이다. 002가 아직
implement되지 않았다면, US7 phase의 검증은 002 작업 완료 후로 미룬다(코드
작업 자체는 002와 독립).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 병렬 가능 (다른 파일, 미완료 작업에 의존하지 않음)
- **[Story]**: 해당 user story (US1~US7). Setup/Foundational/Polish은 라벨 없음.
- 모든 작업에 정확한 파일 경로 포함 (저장소 루트 기준)

## Path Conventions

단일 웹 프론트엔드 + 매니지드 백엔드. 소스는 `src/`, 테스트는 `tests/`, App
Router 페이지는 `src/app/`. DB 스키마 단일 원본은 `specs/003-supabase-vercel-
migration/contracts/db-schema.sql`이며 Supabase 마이그레이션으로 적용한다.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 신규 의존성·환경 변수·테스트 설정 등 도메인 코드 이전에 필요한 셋업.

- [ ] T001 신규 의존성 설치  *(⏸ 사용자 액션 대기: 환경에 영향을 주는 명령이라 사용자가 직접 실행)* — `npm install @supabase/supabase-js@^2 @supabase/ssr@^0.5` 후 `package.json`/`package-lock.json` 변경 확인
- [X] T002 [P] `.env.local.example` 생성 — 저장소 루트, `quickstart.md` §2의 변수 5종을 빈 값으로 등록(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_TODAY_OVERRIDE`, `NEXT_PUBLIC_SITE_URL`)
- [X] T003 [P] `.gitignore` 확인·갱신 — *기존 `.gitignore`가 이미 `.env*.local`을 무시(검토만 완료, 변경 불필요)*
- [X] T004 [P] `package.json` 스크립트 추가 — `"test:integration": "vitest run --config vitest.integration.config.ts"`, `"db:reset": "echo 'apply contracts/db-schema.sql via Supabase SQL Editor — see quickstart §1'"`(메모형)
- [X] T005 [P] Vitest 통합 환경 설정 — `vitest.integration.config.ts` 생성: node 환경, `tests/integration/**` 매칭, env 파일에서 dev Supabase 자격 로드, 타임아웃 30s
- [X] T006 [P] 통합 테스트 헬퍼 — `tests/integration/helpers/users.ts` 작성: `service_role_key`로 테스트 사용자 생성(`createTestUser(email)`)·삭제(`deleteTestUser(id)`)·세션 토큰 발급(`getTokenFor(email, password)`) 유틸 제공

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 모든 user story가 의존하는 핵심 인프라 — DB 스키마 적용, Supabase
클라이언트 3종, 환경 변수 로더, 미들웨어, 라우트 그룹 재구성, 도메인 모듈
시그니처 보강, 신규 Provider 골격.

**⚠️ CRITICAL**: 이 단계가 끝나기 전에는 어떤 user story도 시작할 수 없다.

### Supabase 인프라 / 환경 변수

- [ ] T007 Supabase 프로젝트 셋업 — dev 프로젝트(`demodev-tasks-dev`)에서 `specs/003-supabase-vercel-migration/contracts/db-schema.sql` 전체 실행(테이블·인덱스·`set_updated_at`·RLS 정책·`user_seed_status` 테이블·`handle_new_user_seed` 트리거 함수 생성 확인, **단 시드 함수의 INSERT 14건은 T031에서 작성**). 로컬 `.env.local`에 dev URL/anon/service_role 키 채움
- [X] T008 [P] 환경 변수 로더 실패 단위 테스트 작성 — `tests/unit/env.test.ts`: `loadEnv()`가 (a) 필수 값 누락 시 throw, (b) `NEXT_PUBLIC_TODAY_OVERRIDE`가 `YYYY-MM-DD` 형식이 아니면 `undefined`로 fallback, (c) URL이 https 시작 아니면 throw 하는 4~6 케이스 — **실패 확인(Red)**
- [X] T009 환경 변수 로더 구현 — `loadPublicEnv()`/`loadServerEnv()` 두 진입점 분리(서버 전용 키 격리) — `src/lib/env.ts`로 T008 통과(Green)

### Supabase 클라이언트 3종 + 미들웨어

- [X] T010 [P] Supabase server client — Next.js 15 async `cookies()` 어댑터 사용 — `src/lib/supabase/server.ts`: `@supabase/ssr` `createServerClient` 래퍼, Next.js `cookies()` 어댑터
- [X] T011 [P] Supabase browser client — 모듈 싱글톤 — `src/lib/supabase/client.ts`: `createBrowserClient` 래퍼, 모듈 레벨 싱글톤
- [X] T012 [P] Supabase middleware client — `updateSession()` 헬퍼, request/response 쿠키 동기화 — `src/lib/supabase/middleware.ts`: 토큰 갱신용 헬퍼
- [X] T013 Next.js 미들웨어 — matcher로 정적 자산 제외, `updateSession` 호출 — `src/middleware.ts`: `T012` 헬퍼로 매 요청 세션 갱신, `config.matcher`로 정적 자산 제외 (`contracts/auth.md` §Middleware)

### 도메인 시그니처 보강 (헌법 VI · TODAY 주입)

- [ ] T014 [P] `dates.ts` 시그니처 갱신 실패 단위 테스트 작성 — `tests/unit/dates.test.ts` 보강: `relDay(key, todayKey)`, `isOverdue(t, todayKey)`, `isToday(t, todayKey)`, `isUpcoming(t, todayKey)`가 `todayKey` 인자로 결과가 결정되는 것 검증(기존 `TODAY` 상수 의존 제거). 다른 `todayKey`로 같은 task가 다른 분류가 됨을 확인 — **실패 확인(Red)**
- [ ] T015 `dates.ts` 구현 갱신 — `src/lib/store/dates.ts`: `TODAY` 모듈 상수 제거, 함수들이 `todayKey: string` 인자를 받도록 시그니처 변경. `fmtKey`/`fmtDay`는 변경 없음. T014 통과(Green)
- [ ] T016 [P] `selectors.ts` 시그니처 갱신 실패 단위 테스트 작성 — `tests/unit/selectors.test.ts` 보강: `filterTasks`/`groupTasks`가 `todayKey`를 받도록(today/upcoming 그룹 라벨이 인자에 의해 변함) — **실패 확인(Red)**
- [ ] T017 `selectors.ts` 구현 갱신 — `src/lib/store/selectors.ts`: 시그니처에 `todayKey` 추가, 내부에서 `isOverdue`/`isToday`/`isUpcoming` 호출 시 전달. T016 통과(Green)
- [ ] T018 [P] `reducer.ts` 시그니처 점검 단위 테스트 보강 — `tests/unit/reducer.test.ts`: `add` 액션 페이로드에 `todayKey: string`을 받아 due 계산에 사용(`view==='upcoming'` ? todayKey+1 : todayKey)하는 것 확인 — **실패 확인(Red)** (T012 spec 001 reducer는 이미 id를 외부에서 받으므로 큰 구조 변경 없음, due만 todayKey 기반으로)
- [ ] T019 `reducer.ts` 구현 갱신 — `src/lib/store/reducer.ts`: `add` 액션 due 계산을 `todayKey`로 옮김. T018 통과(Green)

### 라우트 그룹 재구성

- [ ] T020 라우트 그룹 분리 — `src/app/page.tsx`를 `src/app/(public)/page.tsx`로, `src/app/main/page.tsx` → `src/app/(protected)/main/page.tsx`, `calendar/page.tsx`·`stats/page.tsx`도 `(protected)` 그룹으로 이동. 기존 import 경로 영향 없음(라우트 그룹은 URL에 안 보임)
- [ ] T021 보호 라우트 server-side guard 실패 컴포넌트 테스트 작성 — `tests/components/protected-layout.test.tsx`: 모킹된 `createServerClient`가 세션 없음 반환할 때 `redirect("/")` 호출되는지 확인 — **실패 확인(Red)**
- [ ] T022 보호 라우트 layout 구현 — `src/app/(protected)/layout.tsx`: `createServerClient`로 `getUser()`, 없으면 `redirect("/")`. 자식에 `user` prop 전달(`<ProtectedShell user={user}>{children}</ProtectedShell>` 형태). T021 통과(Green)

### 신규 Provider 골격

- [ ] T023 [P] TodayProvider 실패 컴포넌트 테스트 작성 — `tests/components/TodayProvider.test.tsx`: prop으로 받은 `todayKey`를 `useToday()`가 반환, `env.TODAY_OVERRIDE` 변경이 새 마운트에 반영(prop 갱신 시) — **실패 확인(Red)**
- [ ] T024 TodayProvider 구현 — `src/context/TodayProvider.tsx`: `{ todayKey: string }`을 prop으로 받아 `TodayContextValue` 노출(`useToday()`). T023 통과(Green)
- [ ] T025 [P] AuthProvider 실패 컴포넌트 테스트 작성 — `tests/components/AuthProvider.test.tsx`: 초기 user prop이 컨텍스트에 노출, `onSessionChange` 구독으로 상태 갱신, `signOut()`이 SDK 호출 위임 — **실패 확인(Red)**
- [ ] T026 AuthProvider 구현 — `src/context/AuthProvider.tsx`: `useAuth()` 노출. T025 통과(Green)

### 타입 + 매퍼

- [ ] T027 [P] DB row 타입 추가 — `src/lib/types.ts`에 `TaskRow`·`SubtaskRow` 추가 (`contracts/client-api.md` §Types 그대로)
- [ ] T028 [P] 행↔도메인 매퍼 실패 단위 테스트 작성 — `tests/unit/api/mappers.test.ts`: `rowsToTask(row, subs)`가 `due: null → ''`, `subs` 정렬·결합 정확, `taskToInsertRow(task, userId)`가 user_id·정규화 정확 — **실패 확인(Red)**
- [ ] T029 매퍼 구현 — `src/lib/api/mappers.ts`로 T028 통과(Green)

### App 셸 갱신

- [ ] T030 App 루트 레이아웃 갱신 — `src/app/layout.tsx`: 기존 ThemeProvider 유지하되 TasksProvider 트리는 보호 layout으로 이동(루트는 ThemeProvider만 가짐). TodayProvider도 보호 layout에서 prop과 함께 마운트
- [ ] T031 시드 트리거 함수 본문 완성 — `specs/003-supabase-vercel-migration/contracts/db-schema.sql`의 `handle_new_user_seed` 함수 안에 `SAMPLE_TASKS` 14건과 해당 subtasks INSERT를 `src/lib/store/sample-data.ts`와 의미적으로 동일하게 작성. dev Supabase에 재실행해 트리거 갱신

**Checkpoint**: Supabase 인프라·env·클라이언트·미들웨어·라우트 가드·도메인
시그니처(todayKey 주입)·Provider 골격·매퍼·시드 트리거 준비 완료 — user story
구현 시작 가능.

---

## Phase 3: User Story 1 - 실제 계정으로 가입·로그인해 내 할 일을 관리한다 (Priority: P1) 🎯 MVP

**Goal**: 가입자가 기존 디자인 그대로 가입·로그인하고, 자신의 할 일을
Supabase 백엔드에서 CRUD할 수 있다.

**Independent Test**: 두 계정(A, B) 가입 → A로 할 일 추가 → 로그아웃 → B로
로그인 후 A의 할 일이 안 보임 → 미인증으로 `/main` 접근 시 `/`로 리다이렉트.

### Tests for User Story 1 ⚠️ (먼저 작성 → 실패 확인)

- [ ] T032 [P] [US1] `api/auth` 실패 단위 테스트 — `tests/unit/api/auth.test.ts`: Supabase client mock로 `signUpWithPassword`/`signInWithPassword`(persistSession on/off 분기)/`signInWithOAuth`/`signOut`/`getSession` 각각의 호출 페이로드·반환·에러 throw 매핑 검증
- [ ] T033 [P] [US1] `api/tasks` 실패 단위 테스트 — `tests/unit/api/tasks.test.ts`: Supabase client mock로 `listTasks`(tasks+subs 병합·정렬), `addTask`(공백 throw, view=upcoming 시 due 계산, user_id 자동 포함), `updateTask`(빈 patch no-op), `deleteTask`, `toggleDone`/`toggleStar`(현재값 반전 UPDATE) 검증
- [ ] T034 [P] [US1] `api/subtasks` 실패 단위 테스트 — `tests/unit/api/subtasks.test.ts`: `addSubtask`(공백 throw), `toggleSubtask`, `deleteSubtask`
- [ ] T035 [P] [US1] LoginScreen 통합 실패 테스트 — `tests/components/LoginScreen.test.tsx` 보강: Email/Password Enter 제출→`api/auth.signInWithPassword` 호출, 실패 시 인라인 오류 표시, "로그인 상태 유지" 체크 상태에 따라 `persistSession` 인자 분기, Google/GitHub 버튼 클릭→`signInWithOAuth(provider)` 호출, 성공 시 `/main` 라우팅
- [ ] T036 [P] [US1] TasksProvider 통합 동작 실패 테스트 — `tests/components/TasksProvider.test.tsx` 보강: 초기 prop으로 받은 tasks가 reducer 초기 상태가 됨, `useTasks().addTask`가 `api/tasks.addTask` 호출 후 그 반환을 dispatch, 실패 시 reducer 변경 없고 토스트 호출(콜백 spy 검증)

### Implementation for User Story 1

- [ ] T037 [US1] `api/auth.ts` 구현 — `src/lib/api/auth.ts`(`contracts/auth.md` §"Client Surface" 시그니처 그대로). T032 통과(Green)
- [ ] T038 [US1] `api/tasks.ts` 구현 — `src/lib/api/tasks.ts`(`contracts/client-api.md` §`tasks.ts API` 그대로). T033 통과(Green)
- [ ] T039 [US1] `api/subtasks.ts` 구현 — `src/lib/api/subtasks.ts`(동상). T034 통과(Green)
- [ ] T040 [US1] LoginScreen 실배선 — `src/components/login/LoginScreen.tsx`: 디자인·시맨틱·aria 그대로(spec 001 FR-039~041 보존), 폼 제출과 소셜 버튼이 `api/auth` 호출. 실패 시 인라인 메시지 렌더. T035 통과(Green)
- [ ] T041 [US1] OAuth 콜백 라우트 — `src/app/auth/callback/route.ts`: `?code=` 쿼리 → `exchangeCodeForSession` → 성공 `/main`, 실패 `/?auth_error=...`(`contracts/auth.md` §OAuth Callback)
- [ ] T042 [US1] TasksProvider 구현 갱신 — `src/context/TasksProvider.tsx`: 초기 데이터를 server prop(`initialTasks: Task[]`)으로 받아 lazy initializer 적용, `addTask`/`updateTask`/`deleteTask`/`toggleDone`/`toggleStar`/`addSub`/`toggleSub`/`deleteSub`가 `api/tasks`·`api/subtasks` 호출 후 결과로 reducer dispatch. localStorage 호출은 모두 제거. T036 통과(Green)
- [ ] T043 [US1] `/main` 라우트 server fetch — `src/app/(protected)/main/page.tsx`: server에서 `createServerClient` + `listTasks()` 호출, MainScreen에 `initialTasks` prop 전달. 직접 Supabase SDK import 금지(`src/lib/api/tasks.ts` 경유)
- [ ] T044 [US1] SideNav 로그아웃 컨트롤 — `src/components/shared/SideNav.tsx`: footer에 ThemeToggle 옆 또는 별도 영역에 "로그아웃" 액션 추가(`api/auth.signOut` 호출 후 `/`로 라우팅). `tests/components/SideNav.test.tsx`에 케이스 추가(테스트 먼저 작성 후 구현)
- [ ] T045 [US1] 미인증 보호 검증 — `tests/components/protected-layout.test.tsx`에 "세션 있음 → 정상 렌더, user prop 자식에 전달" 케이스 추가, T022 layout이 정상 통과 확인

**Checkpoint**: US1 단독 — 실제 가입·로그인·내 할 일 CRUD가 디자인 그대로
동작.

---

## Phase 4: User Story 2 - 다른 사용자의 데이터를 어떤 경로로도 보지 못한다 (Priority: P1)

**Goal**: RLS로 모든 read/write가 서버에서 격리된다. 클라이언트 우회·익명
키·토큰 변조 어느 경로로도 다른 사용자 데이터에 접근 불가.

**Independent Test**: dev Supabase에 테스트 사용자 A·B 생성 → A로 할 일 1건
INSERT → B 토큰으로 SELECT/UPDATE/DELETE 시도 → 모두 0행 또는 거부.

### Tests for User Story 2 ⚠️ (먼저 작성 → 실패 확인)

- [ ] T046 [P] [US2] RLS 격리 통합 실패 테스트 — `tests/integration/rls-isolation.test.ts`: `helpers/users.ts`로 A·B 생성, A 토큰으로 task 1건 INSERT, B 토큰으로 (a) tasks SELECT * → A 행 없음, (b) A task id로 UPDATE → 0행, (c) DELETE → 0행, (d) subtasks 통한 우회 SELECT/UPDATE/DELETE → 모두 0행. 익명 키로도 동일 검증
- [ ] T047 [P] [US2] WITH CHECK 위조 방지 통합 실패 테스트 — `tests/integration/rls-with-check.test.ts`: A 토큰으로 `user_id`를 B의 id로 INSERT 시도 → 거부, 정상 케이스(`user_id = auth.uid()`)는 통과
- [ ] T048 [P] [US2] user_seed_status 직접 쓰기 차단 통합 실패 테스트 — `tests/integration/seed-status-rls.test.ts`: 일반 사용자 토큰으로 `user_seed_status` INSERT/UPDATE/DELETE 시도 → 모두 거부, SELECT는 본인 행만 1건 보임

### Implementation for User Story 2

- [ ] T049 [US2] RLS 정책 적용 확인 — dev Supabase Dashboard → tasks/subtasks/user_seed_status 각각 RLS enabled 및 정책 4종 + subtasks 4종 + seed_status 1종 존재 확인. 누락 시 `contracts/db-schema.sql` 해당 블록 재실행. T046~T048 통과(Green)
- [ ] T050 [US2] RLS 정책 회귀 가드 문서 — `contracts/db-schema.sql` 상단 주석에 "RLS는 모든 도메인 테이블에 활성, 정책은 본 파일이 단일 원본 — Dashboard에서 임시 비활성 금지" 표기 확인·보강

**Checkpoint**: US1 + US2 — MVP 완성. 인증 + 서버 강제 격리.

---

## Phase 5: User Story 3 - 같은 계정의 다른 디바이스에서 데이터가 일치한다 (Priority: P2)

**Goal**: localStorage 사용자 데이터 의존 0. Supabase가 단일 진실원.

**Independent Test**: 동일 계정으로 두 브라우저 로그인 → 한쪽 추가 → 다른 쪽
새로고침 → 변경 반영. localStorage 비워도 데이터 그대로 복원.

### Tests for User Story 3 ⚠️ (먼저 작성 → 실패 확인)

- [ ] T051 [P] [US3] persistence 모듈 제거 회귀 테스트 갱신 — `tests/unit/persistence.test.ts` 삭제 또는 "no-op 가드" 케이스로 축소(`loadTasks`/`saveTasks`가 더 이상 export되지 않음을 컴파일 + import 실패로 검증). 동시에 `src/lib/store/persistence.ts` 삭제 예정
- [ ] T052 [P] [US3] TasksProvider 영속 회귀 테스트 — `tests/components/TasksProvider.test.tsx`에 "localStorage `demodev-tasks:tasks`가 임의 값이어도 무시되고 initialTasks prop만 사용" 케이스 추가 — **실패 확인(Red)**
- [ ] T053 [P] [US3] mutation 실패 시 부분 저장 금지 테스트 — `tests/components/TasksProvider.test.tsx`에 "api/tasks.addTask가 reject → reducer 변경 없음 + 토스트 핸들러 호출" 케이스 추가
- [ ] T054 [P] [US3] 다중 마운트 통합 테스트 — `tests/components/app.integration.test.tsx` 갱신: 같은 user prop으로 두 번 마운트 시 동일 데이터(서버 fetch 결과만 의존), localStorage 자취 무관

### Implementation for User Story 3

- [ ] T055 [US3] persistence 모듈 제거 — `src/lib/store/persistence.ts` 삭제. T051 통과(Green)
- [ ] T056 [US3] TasksProvider localStorage 잔존 코드 정리 — `src/context/TasksProvider.tsx`에 `loadTasks`/`saveTasks` import·호출이 한 줄도 남지 않게(grep으로 확인). T052·T053 통과
- [ ] T057 [US3] ThemeProvider 영속화 이전 — `src/context/ThemeProvider.tsx`: 초기 theme을 server prop(`initialTheme: 'light' | 'dark'`)으로 받고, `toggleTheme()`에서 `supabase.auth.updateUser({ data: { theme } })` 호출. 실패 시 토스트 + 시각 롤백
- [ ] T058 [US3] 보호 layout에서 theme prop 전달 — `src/app/(protected)/layout.tsx` 갱신: `user.user_metadata.theme ?? 'light'`를 ThemeProvider에 prop으로 내림
- [ ] T059 [US3] 에러 토스트 인프라 — `src/components/shared/Toast.tsx`(필요 시) + Provider 또는 단순 `dispatch event` 패턴. mutation 실패에서 사용. 컴포넌트 테스트 동반

**Checkpoint**: US3 — 다중 디바이스/새로고침 일관성 100%, localStorage 사용자
데이터 의존 0.

---

## Phase 6: User Story 4 - 신규 가입자는 빈 화면 대신 샘플 할 일로 시작한다 (Priority: P2)

**Goal**: DB 트리거가 가입 직후 SAMPLE_TASKS 14건 + subtasks를 멱등하게 시드.

**Independent Test**: 신규 계정 가입 → 첫 `/main` 진입에서 14건 표시 → 1건
삭제 → 재로그인 시 시드 재실행 없음(`user_seed_status` 멱등).

### Tests for User Story 4 ⚠️ (먼저 작성 → 실패 확인)

- [ ] T060 [P] [US4] 가입 시 시드 통합 실패 테스트 — `tests/integration/seed-on-signup.test.ts`: 새 사용자 생성 → 잠시 대기(트리거 동기 실행) → 그 user 토큰으로 `select count(*) from tasks where user_id=...` = 14, `subtasks` 결합 = SAMPLE_TASKS의 총 서브태스크 수와 일치
- [ ] T061 [P] [US4] 멱등 통합 실패 테스트 — `tests/integration/seed-idempotent.test.ts`: `handle_new_user_seed(user_id)`를 service_role로 수동 재호출(또는 동일 user_id 재가입은 막혀 있으므로 대안: `user_seed_status` 행이 있는 상태에서 함수만 다시 실행) → tasks 행 수 변화 없음
- [ ] T062 [P] [US4] 시드 실패 격리 테스트 — `tests/integration/seed-failure-no-block.test.ts`: 의도적으로 `tasks` 테이블 INSERT가 실패하도록 임시 제약(예: 새 컬럼 NOT NULL을 트리거 INSERT가 안 채우게)을 잠시 적용한 환경에서 가입 자체는 성공해야 함(EXCEPTION 블록 동작 검증). 검증 후 제약 복원

### Implementation for User Story 4

- [ ] T063 [US4] 시드 함수 본문 — T031에서 작성한 14건 INSERT가 `src/lib/store/sample-data.ts`의 `SAMPLE_TASKS` 값과 정확히 일치하도록 점검(제목·due·priority·category·서브태스크 텍스트). T060 통과(Green)
- [ ] T064 [US4] 멱등 가드 점검 — 시드 함수 첫 줄의 `if exists ... user_seed_status` 분기가 의도대로 동작하는지 dev에서 수동 검증. T061 통과(Green)
- [ ] T065 [US4] EXCEPTION 블록 점검 — `EXCEPTION WHEN OTHERS` 블록이 `raise notice` 후 `return new` 하는지 점검. T062 통과(Green)

**Checkpoint**: US4 — 새 가입자가 14건 시드, 재시드 없음, 시드 실패가 가입을
막지 않음.

---

## Phase 7: User Story 5 - "오늘"은 환경별로 분기된다 (Priority: P2)

**Goal**: prod = 실제 시각, dev/preview = `NEXT_PUBLIC_TODAY_OVERRIDE`. 도메인
모듈은 어느 환경에서도 ambient 시점을 호출하지 않음.

**Independent Test**: dev에서 `2026-05-15` 기준 동작 확인 → 환경 변수 unset
후 재시작 → 실제 오늘 기준 동작. 002의 `audit:purity`로 도메인 ambient 호출 0
재확인.

### Tests for User Story 5 ⚠️ (먼저 작성 → 실패 확인)

- [ ] T066 [P] [US5] `env.TODAY_OVERRIDE` 경계 단위 테스트 — `tests/unit/env.test.ts` 보강: 잘못된 형식(`'2026/05/15'`, `'5월 15일'`, `''`, `undefined`)에서 모두 `undefined` fallback — **실패 확인(Red)**
- [ ] T067 [P] [US5] 도메인 함수 todayKey 인자 경계 단위 테스트 — `tests/unit/dates.test.ts`에 "todayKey가 2026-05-15일 때와 2026-06-15일 때 같은 task가 다른 view에 속함" 케이스 추가 — **실패 확인(Red)** (T014와 별도 보강)
- [ ] T068 [P] [US5] TodayProvider 환경별 prop 통합 컴포넌트 테스트 — `tests/components/TodayProvider.test.tsx`에 "env.TODAY_OVERRIDE 있음 → 그 값", "없음 → fmtKeyUTC(new Date()) 결과 prop으로 받음" 케이스 추가

### Implementation for User Story 5

- [ ] T069 [US5] 호출부 일괄 갱신 — `src/components/main/TaskList.tsx`·`MainScreen.tsx`·`calendar/CalendarScreen.tsx`에서 `relDay`/`isOverdue`/`isToday`/`isUpcoming`/`filterTasks`/`groupTasks` 호출 시 `useToday().todayKey`를 인자로 전달
- [ ] T070 [US5] 보호 layout에서 todayKey 계산·전달 — `src/app/(protected)/layout.tsx`: server에서 `env.TODAY_OVERRIDE ?? fmtKeyUTC(new Date())` 계산, TodayProvider prop으로 내림
- [ ] T071 [US5] add 액션 due 계산 검증 — `tests/unit/reducer.test.ts`: `view==='upcoming'`일 때 새 task `due === todayKey+1`(다음날 ISO), 그 외 `due === todayKey`임을 다양한 `todayKey` 입력으로 확인(T018 보강)
- [ ] T072 [US5] 환경 변수 미스 가시화 — `src/lib/env.ts`에서 `NEXT_PUBLIC_TODAY_OVERRIDE`가 정의됐으나 잘못된 형식이면 빌드 시 `console.warn` 출력(런타임 fallback은 유지). 단순 한 줄

**Checkpoint**: US5 — TODAY가 환경별로 분기. 도메인 모듈은 여전히 외부 시점
미호출(US7에서 audit:purity로 재확인).

---

## Phase 8: User Story 6 - 디자인·접근성·통계 정책이 회귀 없이 보존된다 (Priority: P2)

**Goal**: spec 001 FR-001~041, FR-042~043, FR-022 정책이 회귀 0.

**Independent Test**: 4개 화면 × 라이트/다크에서 핸드오프 번들과 시각 일치,
키보드만 사용해 핵심 액션 수행 가능, 통계 화면은 여전히 고정 합성값.

### Tests for User Story 6 ⚠️ (먼저 작성 → 실패 확인)

- [ ] T073 [US6] 기존 컴포넌트 스위트 회귀 확인 — `tests/components/**`(spec 001에서 작성된 모든 테스트)를 그대로 실행해 0건 회귀 확인. 깨진 테스트는 fix(단, 새 동작 추가가 아니라 *원래 동작 그대로*가 복원되도록)
- [ ] T074 [P] [US6] 통계 정책 보존 단위 테스트 — `tests/unit/stats-data.test.ts`(없으면 신규): `stats-data.ts`가 export하는 KPI/주간/도넛/카테고리 진행률/히트맵 값이 spec 001과 동일한 고정 상수임을 명시적으로 assert(snapshot)

### Implementation for User Story 6

- [ ] T075 [US6] `stats-data.ts` 점검 — `src/lib/stats-data.ts`가 사용자 live 데이터를 반영하지 않는지 grep으로 확인(`api/`, `supabase` import 0). T074 통과(Green)
- [ ] T076 [US6] 접근성 패스 — 4개 화면의 시맨틱 요소·`aria-label`·`:focus-visible`·Enter 제출 동작이 보존됐는지 수동 + 기존 컴포넌트 테스트로 검증 (spec 001 FR-042/043)
- [ ] T077 [US6] 시각 충실도 패스 — 4개 화면을 라이트·다크에서 핸드오프 번들과 대조 (spec 001 SC-004 유지). 차이 발견 시 본 feature가 의도하지 않은 회귀이므로 즉시 복구

**Checkpoint**: US6 — 디자인/접근성/통계 정책 회귀 0.

---

## Phase 9: User Story 7 - 도메인 순수성과 통합 게이트가 회귀 없이 유지된다 (Priority: P3)

**Goal**: 002의 `audit:purity`와 `gate:all`이 본 feature 작업 후에도 모두
그린.

**Independent Test**: `npm run audit:purity` → 위반 0건, `npm run gate:all`
→ 모든 단계 그린.

> **선행 조건**: 본 phase의 검증은 002 implement가 완료되어 `audit:purity`/
> `gate:all`이 실제로 존재해야 의미 있다. 002가 미완이면 본 phase는
> "검증 대기" 상태로 두고, 002 완료 후 다시 실행한다.

### Tests for User Story 7 (절차 검증)

- [ ] T078 [US7] audit:purity 회귀 0 검증 — `npm run audit:purity` 실행 → 종료 코드 0 + 위반 0건 보고. 위반 발견 시 호출을 Provider 또는 `src/lib/api/`로 이전 후 재실행
- [ ] T079 [US7] gate:all 회귀 0 검증 — `npm run gate:all`(또는 동등 명령) 실행 → test + typecheck + build + audit:purity 모든 단계 그린, 종료 코드 0
- [ ] T080 [P] [US7] CI 가드 등록(선택) — `.github/workflows/gate.yml`(또는 사용 중인 CI 설정)에 `npm ci && npm run gate:all` 단계 추가. 통합 테스트는 별도 워크플로(`pull_request` 라벨 또는 nightly)

**Checkpoint**: US7 — 002 자산 회귀 0, CI 게이트 가능(선택).

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: 헌법 v2.0.0 개정, 의존 문서 follow-up, 수동 검증 시나리오 실행,
Vercel 배포.

### 헌법 v2.0.0 MAJOR 개정 (FR-025~027)

- [ ] T081 헌법 v2.0.0 작성 — `.specify/memory/constitution.md` 갱신: 원칙 III를 "Single Backend (Supabase only) — no bespoke server, no additional DB, no other external persistence" 로 재정의. Technology Constraints의 Persistence/Hosting/Tooling 항목을 Supabase·Vercel 사실에 맞게 갱신. 원칙 I/II/IV/V/VI는 변경 없음. 버전 라인 `**Version**: 2.0.0 | **Ratified**: 2026-05-15 | **Last Amended**: 2026-05-22` 갱신
- [ ] T082 Sync Impact Report — `.specify/memory/constitution.md` 상단 HTML 주석에 v1.1.0 → v2.0.0 변경 요약, 의존 산출물 follow-up(spec 001/002의 Constitution Check 표 갱신) 명시
- [ ] T083 [P] spec 001 Constitution Check 갱신 — `specs/001-todo-app/plan.md`의 Constitution Check 표에 v2.0.0 새 원칙 III 본문을 반영(이전 "No backend" → 새 정의), VI는 이미 있음
- [ ] T084 [P] spec 002 Constitution Check 갱신 — `specs/002-constitution-vi-alignment/spec.md`/`plan.md`(있다면)의 V1.1.0 참조를 V2.0.0으로 갱신, NFR/Assumptions의 "헌법 v1.1.0" 표현을 사실 시점 그대로(기록) 또는 v2.0.0 참조로 분기 — 002 작업자가 결정

### 수동 검증 & 배포

- [ ] T085 quickstart 시나리오 A~H 실행 — `specs/003-supabase-vercel-migration/quickstart.md`의 Scenario A(가입+시드), B(RLS 격리), C(다중 디바이스), D(보호 라우트), E(OAuth Google·GitHub), F(TODAY 환경 분기), G(게이트), H(디자인 회귀) 8개를 순서대로 dev Supabase에 대해 실행해 모두 통과 확인
- [ ] T086 Vercel 프로젝트 셋업 — Vercel에 본 저장소 import, environment variables 매트릭스 설정(`quickstart.md` §6 그대로), Sensitive 토글 활성, preview/production 배포 트리거
- [ ] T087 [P] prod Supabase 셋업 — prod 프로젝트(`demodev-tasks-prod`) 생성, `contracts/db-schema.sql` 전체 실행, OAuth provider URL을 prod 도메인으로 설정
- [ ] T088 prod 검증 — production URL에서 가입·로그인·CRUD·로그아웃·격리·TODAY=실제 시각이 동작하는지 quickstart §4·§6 기준으로 sanity check
- [ ] T089 /speckit-analyze 재실행 — 003 작업 완료 후 spec/plan/tasks/data-model/contracts 정합성 재검증, CRITICAL 0건 확인

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 의존성 없음 — 즉시 시작.
- **Foundational (Phase 2)**: Setup 완료에 의존 — 모든 user story BLOCK.
  - 특히 T007(DB schema 적용)·T020(라우트 그룹)·T015/T017/T019(도메인 시그니처 갱신)이 끝나야 user story 시작 가능.
- **US1 (P1)** + **US2 (P1)**: Foundational 후 즉시 시작. **함께 MVP를 이룸**.
  - US2는 새 코드 거의 없음(DB 정책 적용 검증 + 통합 테스트). T046~T050은 T007 이후 어느 시점에든 가능.
- **US3 (P2)**: Foundational + US1(TasksProvider 갱신)이 끝나야 의미. US1 직후 권장.
- **US4 (P2)**: Foundational(T031 시드 함수 작성) + US1(가입 흐름)이 있어야 가입→시드 통합 테스트 가능. US1 이후.
- **US5 (P2)**: Foundational(T024 TodayProvider)이 끝나면 시작 가능 — US1·US3와 병렬 가능.
- **US6 (P2)**: 다른 US가 진행될수록 회귀 위험이 누적되므로 US1~5 진행과 *동시 모니터링*. 정식 체크는 모든 US 후.
- **US7 (P3)**: 002 implement 완료가 *선행* 필요(audit:purity·gate:all 존재). 002 미완이면 본 phase 보류.
- **Polish (Phase 10)**: 모든 US 완료에 의존. 헌법 v2.0.0 개정은 코드 작업 마무리 후.

### User Story Dependencies

- **US1, US2** = MVP. 함께 끝나야 출시 가능. 두 P1이 같은 phase로 묶임.
- **US3**: US1의 TasksProvider 갱신에 의존.
- **US4**: US1(가입 흐름)이 있어야 시드 트리거 통합 테스트가 의미 있음.
- **US5**: Foundational 후 다른 US와 병렬 가능.
- **US6**: 횡단 회귀 방어 — 모든 US 작업 동안 모니터링, 마지막에 게이트.
- **US7**: 002 외부 의존(audit:purity/gate:all 자산).

### Within Each User Story

- 테스트 먼저 작성하고 **실패(Red) 확인** → 구현(Green) → Refactor.
- 프리미티브·순수 로직 → 데이터 계층(repository) → Provider → 화면/라우트.
- story 완료(테스트 통과 + 전체 스위트 그린) 후 다음 우선순위로.

### Parallel Opportunities

- **Setup**: T002·T003·T004·T005·T006 병렬(T001 이후).
- **Foundational**:
  - T010·T011·T012(Supabase 클라이언트 3종) 병렬.
  - T008·T014·T016·T018(실패 단위 테스트들) 병렬.
  - T023·T025·T027·T028(Provider/타입/매퍼 테스트들) 병렬.
- **US1 테스트 작성**: T032·T033·T034·T035·T036 병렬.
- **US2**: T046·T047·T048 통합 테스트 병렬.
- **US3 테스트 작성**: T051·T052·T053·T054 병렬.
- **US4 통합 테스트**: T060·T061·T062 병렬.
- **US5 테스트 작성**: T066·T067·T068 병렬.
- **Polish**: T083·T084·T087 병렬.

---

## Parallel Example: Foundational Phase

```bash
# Foundational 실패 단위 테스트 작성을 함께 시작 (T001~T009 완료 후):
Task: "T014 dates.ts 시그니처 갱신 실패 테스트 in tests/unit/dates.test.ts"
Task: "T016 selectors.ts 시그니처 갱신 실패 테스트 in tests/unit/selectors.test.ts"
Task: "T018 reducer.ts 시그니처 점검 테스트 in tests/unit/reducer.test.ts"
Task: "T023 TodayProvider 실패 테스트 in tests/components/TodayProvider.test.tsx"
Task: "T025 AuthProvider 실패 테스트 in tests/components/AuthProvider.test.tsx"
Task: "T028 매퍼 실패 테스트 in tests/unit/api/mappers.test.ts"

# Supabase 클라이언트 3종을 함께 구현 (T013 미들웨어 직전):
Task: "T010 server client in src/lib/supabase/server.ts"
Task: "T011 browser client in src/lib/supabase/client.ts"
Task: "T012 middleware client in src/lib/supabase/middleware.ts"
```

---

## Implementation Strategy

### MVP First (US1 + US2 동시)

1. Phase 1: Setup 완료
2. Phase 2: Foundational 완료 (모든 user story BLOCK 해제)
3. Phase 3 + Phase 4 병렬: US1(인증·CRUD) + US2(RLS 격리 통합 테스트)
4. **STOP & VALIDATE**: 두 계정으로 가입·격리·CRUD가 모두 동작
5. 데모 가능 (다중 사용자 SaaS MVP)

### Incremental Delivery

1. Setup + Foundational → 기반
2. US1 + US2 → MVP, 데모
3. US3 → 다중 디바이스 일관성·localStorage 제거
4. US4 → 신규 가입자 시드(첫인상)
5. US5 → TODAY 환경 분기(prod 자연스러움)
6. US6 → 디자인·접근성·통계 회귀 0 검증
7. US7 → 002 게이트 회귀 0 검증(002 완료 의존)
8. Phase 10: 헌법 v2.0.0 개정 + prod 배포

### Parallel Team Strategy

Foundational 완료 후: 개발자 A=US1+US3, 개발자 B=US2+US4(통합 테스트 헤비),
개발자 C=US5+US6 회귀 모니터링. US7은 002 implement 담당과 동기화.

---

## Notes

- `[P]` = 다른 파일, 의존성 없음.
- `[Story]` 라벨로 작업↔user story 추적.
- 각 user story는 (US1+US2 MVP 묶음 제외) 독립 완료·테스트 가능.
- **구현 전 테스트 실패(Red)를 반드시 확인** — Constitution 원칙 I.
- 헌법 III와의 충돌은 본 feature 안에서 **헌법 v2.0.0 개정(T081~T082)**으로
  공식 해소된다. 그 전까지 plan.md의 Complexity Tracking이 유일한 정당화 근거.
- 작업 또는 논리 그룹 단위로 커밋. 시크릿(`SUPABASE_SERVICE_ROLE_KEY` 등)
  포함 파일은 절대 commit 금지.
- 체크포인트에서 멈춰 story를 독립 검증 가능.
- 회피: 모호한 작업, 같은 파일 충돌, story 독립성을 깨는 교차 의존, 도메인
  모듈(`src/lib/store/*`) 안에 React/SDK/ambient 호출 들이기.
