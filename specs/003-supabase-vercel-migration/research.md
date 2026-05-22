# Phase 0 Research: demodev Tasks 풀스택 전환 — Supabase + Vercel

**Date**: 2026-05-22 | **Plan**: [plan.md](./plan.md)

Technical Context의 모든 핵심 결정(사용자 모델·TODAY 정책·백엔드·호스팅)은
spec 작성 단계에서 확정됐다. 본 문서는 각 결정의 근거와 채택한 베스트
프랙티스를 기록한다. `NEEDS CLARIFICATION` 마커는 0건.

---

## R1. 인증 — Supabase Auth (Email+Password + Google·GitHub OAuth)

- **Decision**: Supabase Auth를 단일 인증 provider로 사용. Email+Password와
  Google·GitHub OAuth(PKCE 흐름) 세 가지 진입을 활성화한다. 클라이언트는
  `@supabase/ssr`의 브라우저 클라이언트로 `signInWithPassword` / `signUp` /
  `signInWithOAuth` / `signOut`을 호출하고, 세션은 쿠키(httpOnly + sameSite)로
  저장돼 SSR에서 server client로 읽는다.
- **Rationale**: spec FR-001~005. 기존 로그인 화면이 이미 Email+Password +
  Google·GitHub 소셜 버튼을 갖춘 분할 디자인 → Supabase Auth의 표준 provider
  매핑이 가장 적합. 자체 인증 서버는 NFR-001·헌법 v2.0.0 "Single Backend"와
  충돌.
- **Alternatives considered**:
  - NextAuth(Auth.js) + Supabase as DB only — 두 시스템 운영(Auth.js + RLS의
    `auth.uid()`)으로 RLS 통합이 더 복잡. **탈락**.
  - Clerk/Auth0 — 별도 SaaS 추가 = 단일 백엔드 원칙 위반. **탈락**.
  - 자체 JWT 발급 — 운영 비용·보안 책임 큼. **탈락**.
- **베스트 프랙티스**: OAuth 콜백 라우트는 `/auth/callback`(Next.js Route
  Handler)에서 `exchangeCodeForSession` 호출. "로그인 상태 유지"가 체크되면
  Supabase의 `persistSession=true`(기본), 미체크면 세션 쿠키를 브라우저 종료
  시 만료되도록 처리(상위 컴포넌트가 결정).

## R2. SSR 통합 — @supabase/ssr (server / client / middleware 세 종)

- **Decision**: `@supabase/ssr` 패키지의 3종 헬퍼를 사용한다.
  - `createServerClient` — Server Component / Route Handler에서 세션 읽기·
    데이터 fetch. `(protected)/layout.tsx`가 단일 가드 지점.
  - `createBrowserClient` — Client Component에서 mutation 트리거.
  - `createMiddlewareClient`(또는 동등) — `middleware.ts`에서 토큰 자동 갱신,
    쿠키 동기화. 라우트 가드는 server layout이 일차, middleware는 보조.
- **Rationale**: Next.js 15 App Router의 server/client 경계에서 세션 일관성을
  유지하는 표준 패턴. `@supabase/auth-helpers-nextjs`(구버전)는 deprecated.
- **Alternatives considered**:
  - Pure client-only Supabase JS — SSR 보호 라우트 불가, FCP에 사용자 데이터
    노출 위험. **탈락**.
  - 자체 fetch wrapper — 토큰 갱신·쿠키 관리 직접 구현 = NFR-001 위반. **탈락**.
- **베스트 프랙티스**: 보호 라우트 layout에서 세션이 없으면 `redirect("/")`
  즉시 호출 → 데이터가 한 프레임도 노출되지 않음(SC-009). middleware는 보호/
  공개 라우트를 명시적으로 매칭(`config.matcher`).

## R3. 데이터 격리 — Row Level Security (RLS)

- **Decision**: `tasks`·`subtasks` 두 테이블 모두 RLS 활성화. 정책:
  - `tasks`: SELECT/INSERT/UPDATE/DELETE를 `auth.uid() = user_id` 조건으로
    제한. INSERT는 WITH CHECK로도 검증해 클라이언트가 user_id 위조를 못 함.
  - `subtasks`: `EXISTS (SELECT 1 FROM tasks WHERE tasks.id = subtasks.task_id
    AND tasks.user_id = auth.uid())` 형태로 부모를 통해 격리.
  - 익명 키(미인증)에는 모든 정책이 매치되지 않으므로 결과 0행 또는 거부.
- **Rationale**: spec FR-006~009, US2, SC-002. 클라이언트 필터링은 보안이
  아니라 UX. RLS는 SQL 수준 정책이라 어떤 클라이언트 우회도 막힘. Supabase가
  PostgREST API에 적용하므로 추가 게이트웨이 코드 없음.
- **Alternatives considered**:
  - 자체 API 게이트웨이에서 user_id 필터링 — NFR-001 위반, 운영 책임 큼.
    **탈락**.
  - 사용자별 스키마 분리 — 가입자마다 스키마 생성은 Supabase 권장 패턴 아님,
    스키마 폭주. **탈락**.
- **베스트 프랙티스**: 정책은 DB 마이그레이션의 일부(`contracts/db-schema.sql`)
  로 형식화. `tests/integration/rls-isolation.test.ts`가 두 테스트 사용자로
  진짜 격리를 검증.

## R4. 신규 가입자 시드 — DB 트리거 (auth.users INSERT 후)

- **Decision**: `auth.users`에 INSERT 발생 시 트리거 함수
  `public.handle_new_user_seed(user_id uuid)`가 호출되어 그 user_id로
  `SAMPLE_TASKS` 14건 + 해당 subtasks를 한 번에 삽입한다. 멱등성은
  `public.user_seed_status(user_id uuid PRIMARY KEY, seeded_at timestamptz)`
  테이블로 추적해 두 번 호출되지 않게 한다.
- **Rationale**: spec FR-014~016. 클라이언트가 시드를 호출하면 (a) 가입 직후
  네트워크 단절로 시드 누락, (b) 사용자가 user_id를 임의로 조작할 위험.
  트리거는 `SECURITY DEFINER`로 RLS를 우회해 정확한 user_id로 안전하게 삽입.
- **Alternatives considered**:
  - 클라이언트 호출(`signUp` 성공 후 INSERT 14건) — 위 (a)(b)로 탈락.
  - Edge Function 호출 — 추가 인프라, 트리거보다 멱등성 보장 어려움. **탈락**.
- **베스트 프랙티스**: 트리거 함수는 `STABLE` 아닌 `VOLATILE` + `SECURITY
  DEFINER` + 명시적 `SET search_path = public, pg_temp`(권한 우회 공격 방어).
  실패 시 `EXCEPTION WHEN OTHERS` 블록으로 로그만 남기고 user_seed_status에
  기록 안 함 → 다음 로그인 시 재시도 가능하지만, 본 feature 범위에선 한 번만
  시도(FR-015 멱등 우선).

## R5. 클라이언트 데이터 계층 — repository (src/lib/api/) + 보수적 동기화

- **Decision**: 신규 `src/lib/api/{tasks,subtasks,auth}.ts` 모듈이 Supabase
  client만 import하고 모든 read/write를 캡슐화한다. 컴포넌트는 repository만
  호출. mutation은 **보수적 동기화**(서버 ack 후 reducer dispatch)로 진행 —
  optimistic UI는 다음 단계로 미룸(spec NFR/SC가 즉시 반응을 요구하지 않음).
- **Rationale**: 헌법 IV 강화 + spec FR-013(부분 저장 금지). repository
  계층이 mock 가능하므로 단위 테스트(unit/api/*.test.ts)에서 Supabase 호출을
  모킹. 도메인 모듈은 reducer 적용만 받음(여전히 순수).
- **Alternatives considered**:
  - 컴포넌트가 Supabase SDK 직접 호출 — 헌법 IV·VI·테스트 격리 모두 악화.
    **탈락**.
  - Optimistic UI(reducer 먼저, 실패 시 롤백) — 회귀 위험 큼, 시드/RLS와의
    상호작용 복잡. 본 feature 범위에서 제외(향후 개선 후보).
- **베스트 프랙티스**: 각 repository는 Result-style 반환(`{ data, error }`)
  보다 throw + try/catch에서 도메인 에러 매핑이 React 패턴과 잘 맞음. 컴포넌트
  레벨 에러 핸들러는 토스트로 표시(spec FR-013).

## R6. "오늘" 환경 변수 주입 — Provider 계층에서 한 번 읽기

- **Decision**: `src/lib/env.ts`가 `NEXT_PUBLIC_TODAY_OVERRIDE`를 한 번
  파싱(`YYYY-MM-DD` 형식 검증) → 유효하면 그 값, 아니면 undefined. 신규
  `TodayProvider`가 `env.TODAY_OVERRIDE ?? fmtKey(new Date())`를 마운트 시
  한 번 계산해 `useToday()`로 노출. 도메인 함수(`relDay`, `isOverdue`,
  `isToday`, `isUpcoming`)는 `todayKey: string`을 *인자로 받도록 시그니처
  변경*된다(기존 호출부는 `useToday()`의 값을 넘김).
- **Rationale**: spec FR-017~019, 헌법 VI. 도메인 모듈에서 `Date.now`/`new
  Date()` 직접 호출 0을 유지하면서 환경별 분기를 달성. `TodayProvider`는
  React layer이므로 헌법 VI 적용 범위 밖.
- **Alternatives considered**:
  - 도메인 모듈 내부에서 `process.env`를 읽기 — 도메인이 환경에 의존 = 헌법
    VI 위반. **탈락**.
  - SSR에서 매 요청마다 `Date.now()` 계산해 prop으로 내려보내기 — 클라이언트
    re-hydration에서 시간이 어긋남(밀리초 단위 불일치 무해, 그러나 일자
    경계에서 자정 직전·직후 결과 다름). 일자 단위로만 의미 있으므로 클라이
    언트 첫 마운트 시 한 번 계산이 안전. **단, prod에서 `todayKey`를 server
    component가 클라이언트에 prop으로 전달**해 hydration mismatch를 피한다.
- **베스트 프랙티스**: 시간대는 사용자 로컬 자정 기준으로 통일(spec
  Assumptions). 서버에서 `todayKey`를 만들 때 사용자 타임존을 모르므로 UTC
  자정으로 계산해 prop으로 보내고, 클라이언트가 마운트 후 자신의 자정으로
  보정. 또는 더 단순하게 — 본 feature에선 UTC 자정으로 통일하고 다국지화는
  OOS(spec).

## R7. localStorage 제거 + 옛 데이터 잔존 처리

- **Decision**: `TasksProvider`의 초기화·effect에서 `loadTasks`/`saveTasks`
  호출을 모두 제거하고, 초기 데이터는 `(protected)/main/page.tsx`(server
  component)가 fetch해 prop으로 내려준다. mutation은 repository 호출 후
  reducer dispatch. `ThemeProvider`의 영속화는 user metadata(또는 Postgres
  `profiles` 테이블)로 옮김 — *세션 쿠키와 함께* 자연 영속화.
- **Rationale**: spec FR-010~012, US3, SC-003. 단일 진실원 원칙. localStorage
  잔존 데이터(옛 단일 사용자 시절)는 무시(읽지 않음) — 손상 없이 그대로 둠.
- **Alternatives considered**:
  - localStorage를 오프라인 캐시로 유지 — 동기화 버그 모종, YAGNI 위반. **탈락**.
  - 첫 로그인 시 localStorage 자동 클리어 — 사용자 입장에서 놀라움, 가치
    낮음. **탈락**(읽지 않으면 그대로 둬도 무해).
- **베스트 프랙티스**: 002의 `audit:purity`가 도메인에서 `localStorage` 직접
  접근 0건임을 계속 보장. Provider/repository에서도 직접 접근 0 — 모든
  영속화는 Supabase 경유.

## R8. Vercel 배포 + Supabase 환경 분리

- **Decision**: Vercel 프로젝트 하나. 환경 변수를 **development / preview /
  production** 세 단계로 분리. Supabase 프로젝트는 두 개(`demodev-tasks-dev`,
  `demodev-tasks-prod`). preview deployment는 dev Supabase를 사용해 PR 미리
  보기에서 prod 데이터를 건드리지 않음.
  - dev/preview: `NEXT_PUBLIC_TODAY_OVERRIDE=2026-05-15` 설정, `NEXT_PUBLIC_
    SUPABASE_URL`/`ANON_KEY`는 dev 프로젝트 값.
  - production: `NEXT_PUBLIC_TODAY_OVERRIDE` 미설정(또는 빈 값) → 실제 시각,
    Supabase URL/KEY는 prod 프로젝트 값.
  - `SUPABASE_SERVICE_ROLE_KEY`는 server-only(접두 없음), Vercel
    "Sensitive" 토글 활성, 시드 트리거 디버그·관리 작업 외에는 사용하지 않음.
- **Rationale**: spec FR-017, SC-005, NFR-003. Vercel은 Next.js 호스팅
  표준이며 환경 변수 매트릭스를 native로 지원. Supabase 환경 분리는 데이터
  사고를 막는 표준 베스트 프랙티스.
- **Alternatives considered**:
  - dev/prod를 동일 Supabase로 → preview에서 prod 데이터 오염 위험. **탈락**.
  - Cloudflare Pages / Netlify — Next.js App Router 일부 기능(미들웨어·서버
    액션)에서 Vercel만큼 매끄럽지 않음. 사용자 명시 선택 외. **탈락**.
- **베스트 프랙티스**: 환경 변수 미스를 빠르게 잡기 위해 `src/lib/env.ts`에
  최소 검증(URL이 https로 시작, anon key가 비어있지 않음). 누락 시 빌드
  단계에서 `next.config.ts`의 `experimental.typedRoutes` 외 별도 검증 없이도
  앱 시작 시 명시적 에러.

## R9. 헌법 v2.0.0 MAJOR 개정

- **Decision**: 본 feature implement의 마지막 단계에서 `.specify/memory/
  constitution.md`를 v2.0.0으로 갱신:
  - **원칙 III** 재작성: "Single Backend (Supabase only) — no bespoke server,
    no additional DB, no other external persistence." 본문에 RLS·세션·시드
    경계를 명시.
  - **Technology Constraints** 갱신: "Persistence: Supabase Postgres (sole
    durable store)." / "Hosting: Vercel." / 환경 변수 약속.
  - 다른 원칙(I/II/IV/V/VI)은 변경하지 않음. 본문 정리/약간의 문구 일관화는 PATCH 수준이라 같은 MAJOR에 포함 가능.
  - Sync Impact Report: spec 001/002의 Constitution Check 표 갱신은
    follow-up TODO로 등재.
- **Rationale**: 본 feature가 원칙 III를 본질적으로 깨므로 거버넌스로 해소가
  필수(plan Complexity Tracking 참조). v1.x → v2.0.0 MAJOR는 헌법 자체의
  versioning policy를 따른다.
- **Alternatives considered**:
  - 원칙 III를 그대로 두고 본 feature를 "예외"로 처리 — 매번 신규 작업에서
    같은 충돌이 반복됨. 거버넌스 채무. **탈락**.
  - 원칙 III 폐기(삭제) — Supabase만 단일 백엔드인 점을 새 본문에 적어두는
    편이 더 강한 가드(다른 백엔드 도입 방지). **부분 채택**(폐기 대신 재정의).

## R10. 테스트 전략 — 단위·컴포넌트(기존) + RLS 통합(신규)

- **Decision**: 세 종 테스트.
  - **Unit**(`tests/unit/**`, Node) — 도메인 모듈(변경 없음) + 신규
    `src/lib/api/**`. Supabase 클라이언트는 fake/mock으로 주입.
  - **Components**(`tests/components/**`, jsdom) — 기존 컴포넌트 테스트. 회귀
    검증. `useSession`·`useTasks` 등은 가벼운 wrapper로 모킹.
  - **Integration**(`tests/integration/**`, Node, dev Supabase 프로젝트) —
    별도 Vitest config(`vitest.integration.config.ts`). 테스트 사용자 2명을
    프로그래밍적으로 생성/삭제(`service_role_key`)하고 RLS·시드·인증 라운드
    트립 검증. CI에서는 `npm run test:integration`로 별도 호출(기본 `npm test`
    에서는 제외, 비용·속도 이유).
- **Rationale**: 헌법 I. RLS는 *실제 DB*에 대해서만 의미 있게 검증 가능 —
  mock으로 시뮬레이션하면 정책 회귀가 가려짐. 통합 테스트의 비용을 인정하고
  CI workflow의 `pull_request` 또는 야간 잡으로 한정.
- **Alternatives considered**:
  - 통합 테스트를 매 PR마다 자동 실행 — Supabase Free tier 한도·속도 비용
    이슈. PR 라벨(`needs-rls-check`) 또는 야간 cron으로 제한 권장.
  - 통합 테스트 없이 RLS 정책을 SQL 리뷰만으로 보장 — 회귀 발견이 늦음.
    **탈락**.

## R11. 002 게이트 회귀 방어

- **Decision**: 002의 `audit:purity`(도메인 모듈 ambient 호출 검출)와
  `gate:all`은 본 feature 구현 중·후 양쪽에서 그린을 유지. 본 feature가
  추가하는 영역(`src/lib/api/**`, Provider) 자체는 audit 대상이 *아님*
  (`src/lib/store/**`만 대상). 따라서 신규 코드가 도메인 모듈을 오염시키지만
  않으면 자동 통과.
- **Rationale**: spec FR-023~024, SC-006~007.
- **베스트 프랙티스**: 본 feature의 PR 게이트에 `gate:all`을 필수 단계로 등록.

## 미해결 항목

없음. 모든 결정이 확정되어 Phase 1(설계)로 진행한다.
