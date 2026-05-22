# Feature Specification: demodev Tasks 풀스택 전환 — Supabase + Vercel

**Feature Branch**: `003-supabase-vercel-migration`
**Created**: 2026-05-22
**Status**: Draft
**Input**: User description: "supabase vercel로 할거니까 잘 부탁해" — 결정 명세:
다중 사용자(Supabase Auth + RLS) 모델, "오늘"은 환경별 분기(prod = 실제 시각,
dev/preview = 2026-05-15 고정).

## Overview

`001-todo-app`에서 완성된 demodev Tasks(클라이언트 단일 사용자 + localStorage)
를 다중 사용자 SaaS로 풀스택 전환한다. **시각·인터랙션·키보드 동작·접근성은
100% 보존**(헌법 II Design Fidelity 그대로)하며, **데이터 영속화·인증·"오늘"
정책만** 교체한다. 백엔드는 **Supabase**(Postgres + Auth + RLS)만 사용하고,
호스팅은 **Vercel**(Next.js App Router native)을 사용한다.

이 변경은 헌법 v1.1.0의 원칙 III("No backend") 및 Technology Constraints("No
server, no database, no external API")와 직접 충돌하므로, **헌법 v2.0.0 MAJOR
개정**을 동반한다 — 원칙 III를 "Single Backend (Supabase only)"로 재정의하고
Technology Constraints를 갱신한다. 원칙 I(Test-First), II(Design Fidelity),
IV(Component Modularity), V(Accessibility), VI(Deterministic & Pure Domain)는
모두 유지된다.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 실제 계정으로 가입·로그인해 내 할 일을 관리한다 (Priority: P1) 🎯 MVP

가입자는 기존 로그인 화면(좌측 다크 히어로 + 우측 폼)을 그대로 사용해
Email+Password 또는 Google·GitHub OAuth로 가입·로그인하고, 메인 화면에서
자신의 할 일을 추가·체크·즐겨찾기·뷰 전환할 수 있다. 미인증 사용자는
/main·/calendar·/stats 어느 라우트에서도 데이터를 볼 수 없으며 자동으로 /로
리다이렉트된다. 데이터는 Supabase Postgres에 저장된다.

**Why this priority**: 인증 없이는 다중 사용자 가치가 0이고, 인증이 안 통과하면
나머지 모든 user story가 무의미하다. 이 한 가지(실제 가입·로그인 + 자신의 할
일 CRUD)만 동작해도 풀스택 MVP가 성립한다.

**Independent Test**: 두 개의 새 계정(A, B)을 가입 → A로 로그인 후 메인에서
할 일 1건 추가 → 로그아웃 → B로 로그인 후 메인에서 A의 할 일이 보이지 않는지
확인 → 미인증 상태(시크릿 창)로 /main 직접 접근 시 /로 리다이렉트되는지 확인.

**Acceptance Scenarios**:

1. **Given** 처음 방문한 사용자가 / 라우트의 로그인 화면을 볼 때, **When**
   Email+Password로 가입 후 자동 로그인되면, **Then** /main으로 이동하고 시드된
   샘플 할 일이 표시된다.
2. **Given** Google 또는 GitHub OAuth 버튼이 있을 때, **When** 사용자가
   소셜 로그인을 시도해 콜백이 성공하면, **Then** /main으로 이동하고 같은
   소셜 계정으로 다음에 로그인해도 동일한 할 일 목록이 보인다.
3. **Given** 미인증 사용자가 /main URL을 직접 입력할 때, **When** 페이지가
   로드되면, **Then** /로 리다이렉트되고 로그인 화면이 표시된다(데이터는
   순간조차도 노출되지 않는다).
4. **Given** 인증된 사용자가 메인 화면에서 새 할 일을 추가할 때, **When**
   Enter를 누르면, **Then** 할 일이 Supabase tasks 테이블에 저장되고 즉시
   리스트 맨 위에 나타난다.
5. **Given** 사용자가 SideNav에 로그아웃 컨트롤이 있을 때, **When**
   로그아웃을 누르면, **Then** 세션이 종료되고 /로 이동하며, 이후 /main 접근
   시 다시 로그인을 요구한다.

---

### User Story 2 - 다른 사용자의 데이터를 어떤 경로로도 보지 못한다 (Priority: P1)

사용자 A의 할 일은 사용자 B에게 보이지 않는다. 이는 UI 필터링이 아니라
Postgres Row Level Security로 서버 측에서 강제된다. 직접 SQL, REST 호출, URL
추측, JWT 변조 어느 경로로도 다른 사용자의 데이터에 접근할 수 없다.

**Why this priority**: 다중 사용자 모델의 *비협상* 보안 요구다. 격리가 깨지면
서비스로서 출시 불가. P1으로 US1과 동급.

**Independent Test**: 두 계정 A, B 준비 → A가 할 일 1건 추가 → B의 JWT로
직접 PostgREST API에 A의 task id로 GET/PATCH/DELETE 시도 → 404 또는 권한 거부
응답 확인 → B가 익명 키만으로 tasks 테이블 SELECT * 시도 → A의 행이 결과에
없는지 확인.

**Acceptance Scenarios**:

1. **Given** 사용자 A가 task를 1건 만들었을 때, **When** 사용자 B가 어떤 read
   쿼리(전체 SELECT 포함)를 보내도, **Then** A의 task는 결과에 포함되지 않는다.
2. **Given** 사용자 B가 A의 task id를 알아냈을 때, **When** B의 토큰으로 update/
   delete를 시도하면, **Then** 0행 변경 또는 권한 거부로 거부된다.
3. **Given** 인증 토큰 없이 tasks 테이블에 접근할 때, **When** 어떤 쿼리든
   보내면, **Then** RLS 정책에 의해 빈 결과 또는 거부가 반환된다.
4. **Given** subtasks 테이블도 동일한 격리가 필요할 때, **When** 다른 사용자가
   접근을 시도하면, **Then** 부모 task의 user_id를 통해 동일하게 거부된다.

---

### User Story 3 - 같은 계정의 다른 디바이스에서 데이터가 일치한다 (Priority: P2)

사용자가 디바이스 A에서 추가·완료·편집·삭제·서브태스크 변경한 모든 내용은,
같은 계정으로 디바이스 B에서 로그인하거나 새로고침하면 동일하게 보인다.
localStorage는 더 이상 진실원이 아니며, **단일 진실원은 Supabase Postgres**다.

**Why this priority**: "내 데이터가 어디서나 같다"는 다중 디바이스 SaaS의 핵심
가치. 실시간 동기화(Realtime)는 본 feature 범위 밖이고, 새로고침/리포커스
기반 일관성으로 충분하다.

**Independent Test**: 동일 계정으로 두 브라우저(또는 시크릿/일반)에서 동시
로그인 → 한쪽에서 할 일 추가/완료 → 다른 쪽에서 새로고침 → 변경이 반영됨을
확인. localStorage를 의도적으로 비워도 데이터가 그대로 다시 로드됨을 확인.

**Acceptance Scenarios**:

1. **Given** 사용자가 디바이스 A에서 할 일을 추가했을 때, **When** 디바이스
   B에서 같은 계정으로 새로 로그인하면, **Then** 그 할 일이 보인다.
2. **Given** 사용자가 어느 디바이스에서든 localStorage를 비웠을 때, **When**
   페이지를 새로고침하면, **Then** Supabase에서 받은 데이터로 화면이 그대로
   복원된다(시드/손상 복구 분기가 더 이상 사용자 데이터에 적용되지 않는다).
3. **Given** 클라이언트가 일시적으로 네트워크에 실패할 때, **When** 사용자가
   할 일을 추가하려 하면, **Then** 사용자에게 명확한 실패 피드백이 표시되고
   부분 저장(localStorage에만 들어가는) 상태는 생기지 않는다.

---

### User Story 4 - 신규 가입자는 빈 화면 대신 샘플 할 일로 시작한다 (Priority: P2)

새로 가입한 사용자에게는 `SAMPLE_TASKS`(14건)와 그에 속한 subtasks가 그 사용자
user_id로 1회 시드된다. 가입 후 첫 /main 진입에서 빈 화면을 보지 않으며,
프로토타입의 "데모 분위기"를 그대로 경험한다.

**Why this priority**: 첫인상 가치. 헌법 II/spec 001 FR-007과 정합. 인증·격리
기반이 있어야 의미 있으므로 US1·US2 다음.

**Independent Test**: 새 계정으로 가입 → 첫 /main 진입 → SAMPLE_TASKS 14건이
그 계정에 속해 보이는지 확인 → 시드 task 1건을 수정/삭제 → 같은 계정 재로그인
시에도 시드가 다시 채워지지 않는지 확인(시드는 1회만).

**Acceptance Scenarios**:

1. **Given** 처음 가입한 사용자가 /main에 처음 진입할 때, **When** 데이터를
   로드하면, **Then** SAMPLE_TASKS와 동일한 14건의 할 일과 모든 서브태스크가
   그 사용자 소유로 표시된다.
2. **Given** 시드된 사용자가 그 중 일부 task를 삭제했을 때, **When** 다음
   세션에 다시 로그인하면, **Then** 삭제된 task는 복구되지 않고 사용자가
   남긴 상태가 그대로 유지된다(시드는 가입 시 1회 한정).
3. **Given** 시드 동작이 실패할 가능성이 있을 때, **When** 시드가 실패하면,
   **Then** 사용자는 빈 메인 화면을 보고 어떤 데이터 손상도 일어나지 않으며,
   사용자가 직접 할 일을 추가하면 정상적으로 저장된다.

---

### User Story 5 - "오늘"은 환경별로 분기된다 (Priority: P2)

프로덕션 환경에서는 "오늘"이 시스템 현재 날짜다. dev/preview 환경에서는 환경
변수에 의해 2026-05-15로 고정되어 디자인·테스트의 결정론성이 보존된다. 도메인
모듈(`src/lib/store/*`)은 어느 환경에서도 외부 시점(`Date.now`, 인자 없는
`new Date()`, `performance.now`)을 직접 호출하지 않는다 — "오늘" 값은 Provider
계층에서 주입된다(헌법 VI Pure Domain 유지).

**Why this priority**: prod에서 "2026-05-15 고정"이면 사용자에게 매우 이상해
보이므로 실사용 직전 반드시 필요. 그러나 인증·격리·시드 기반이 우선이라 P2.

**Independent Test**: dev 환경에서 앱 실행 → "오늘" 관련 표기(상대 날짜, "오늘"
뷰의 마감 판정)가 2026-05-15 기준임을 확인. prod 빌드(또는 환경 변수 unset)에서
같은 화면을 보면 실제 오늘 기준임을 확인. 도메인 모듈 grep으로 ambient 시점
호출이 없음을 확인(002 audit:purity 활용).

**Acceptance Scenarios**:

1. **Given** dev/preview 환경 변수에 의해 TODAY가 2026-05-15로 설정되어 있을
   때, **When** 사용자가 메인 화면을 열면, **Then** "오늘" 뷰가 2026-05-15
   기준으로 필터링되고 상대 날짜 표기("오늘", "내일", "어제")도 그 기준으로
   계산된다.
2. **Given** prod 환경에 TODAY 환경 변수가 설정되어 있지 않을 때, **When**
   사용자가 메인 화면을 열면, **Then** "오늘"이 실제 현재 날짜로 계산되어
   사용자가 만든 할 일의 마감일이 자연스럽게 판정된다.
3. **Given** 도메인 모듈이 TODAY 값을 함수 인자/Context로만 받을 때, **When**
   002의 audit:purity 스크립트가 실행되면, **Then** `src/lib/store/*`에서
   ambient 시점 호출 0건을 보고한다.

---

### User Story 6 - 디자인·접근성·통계 정책이 회귀 없이 보존된다 (Priority: P2)

`001-todo-app`의 FR-001~041(특히 4개 화면의 시각, 키보드 동작, aria-label,
통계 화면의 고정 합성값 정책)이 풀스택 전환 후에도 그대로 동작한다. 기존
컴포넌트 테스트는 모두 그린이며, 시각 대조(라이트/다크)에서 디자인 핸드오프
번들과의 일치가 유지된다.

**Why this priority**: 사용자 가시 동작 회귀는 프로덕트 가치를 직접 깎는다.
헌법 II Design Fidelity 보존의 핵심 게이트. P2.

**Independent Test**: 가입·로그인 후 4개 화면을 모두 방문 → 라이트/다크에서
번들과 시각 비교 → 키보드만으로 할 일 추가·완료·서브태스크 추가가 가능한지
확인 → 통계 화면의 KPI/주간/도넛/히트맵 수치가 여전히 고정 합성값임을 확인.

**Acceptance Scenarios**:

1. **Given** 풀스택 전환 후 인증된 사용자가 4개 화면을 모두 방문할 때,
   **When** 화면을 보면, **Then** 디자인 핸드오프 번들과 라이트/다크 양쪽에서
   시각적으로 일치한다(spec 001 SC-004 유지).
2. **Given** 인증된 사용자가 마우스 없이 키보드만 사용할 때, **When** 할 일
   추가·완료 토글·서브태스크 추가를 시도하면, **Then** 모든 동작이 가능하다
   (spec 001 SC-006 유지).
3. **Given** 통계 화면이 열렸을 때, **When** 사용자가 화면을 보면, **Then**
   KPI/주간/도넛/히트맵/카테고리별 진행률은 사용자별 live 데이터가 아니라 spec
   001과 동일한 고정 합성값(원본 SAMPLE_TASKS 분포 기준)을 표시한다.

---

### User Story 7 - 도메인 순수성과 통합 게이트가 회귀 없이 유지된다 (Priority: P3)

`002-constitution-vi-alignment` 작업의 결과물(`audit:purity` 스크립트와
`gate:all` 통합 게이트)이 본 feature 작업 후에도 위반 0건/그린을 유지한다.
백엔드 도입으로 도메인 모듈이 React/DOM/외부 시점을 사용하게 되는 회귀가 일어
나지 않는다.

**Why this priority**: 002 작업의 자산을 보존. P3로 두지만 절대 깨지면 안 됨.

**Independent Test**: 풀스택 전환 작업 후 `npm run audit:purity` → 위반 0건
확인. `npm run gate:all` → 모든 단계 그린 확인. 002 spec의 SC-001/SC-002와
동치.

**Acceptance Scenarios**:

1. **Given** 본 feature의 모든 코드 변경이 적용된 상태에서, **When** `npm run
   audit:purity`를 실행하면, **Then** 위반 0건과 종료 코드 0이 나온다.
2. **Given** 본 feature의 모든 코드/문서 변경이 적용된 상태에서, **When** `npm
   run gate:all`을 실행하면, **Then** test → typecheck → build → audit:purity
   모든 단계가 그린이다.

---

### Edge Cases

- **시드 실패 시**: 가입 직후 SAMPLE_TASKS 시드가 네트워크/RLS 등으로 실패하면,
  사용자는 빈 메인 화면을 보지만 데이터 손상은 없고 직접 추가가 정상 동작.
  시드 재시도는 본 feature 범위에서 자동화하지 않는다(수동 또는 다음 feature).
- **세션 만료**: JWT/refresh token이 만료된 채로 mutate를 시도하면, 즉시
  /(로그인)로 보내고 사용자에게 명확한 피드백을 표시(작업이 저장되지 않았음).
- **OAuth 콜백 실패**: provider 측 거부·취소·콜백 URL 미스매치 시 로그인
  화면으로 돌아오고 인라인 오류 메시지 표시. /main으로 미인증 진입은 절대
  발생하지 않음.
- **RLS 우회 시도**: 클라이언트에서 user_id를 임의 값으로 INSERT하려 해도 RLS
  WITH CHECK 조건에 의해 거부. 가입 직후 시드도 동일 정책 하에 RLS 통과.
- **localStorage 잔존 데이터**: 풀스택 전환 후 기존 사용자의 localStorage에
  남아 있던 옛 `demodev-tasks:tasks` 키는 무시되고 사용되지 않는다(데이터
  손상 없이 그대로 둔다, 또는 첫 로그인 시 클리어).
- **TODAY 환경 변수 형식 오류**: dev/preview에서 환경 변수가 잘못된 형식이면
  안전하게 시스템 현재 날짜로 fallback하고 빌드 경고를 출력.
- **이미 가입된 이메일로 재가입 시도**: provider별 표준 동작(이미 존재 안내)을
  따르며 데이터 중복 시드는 발생하지 않는다.
- **타임존 차이**: TODAY는 사용자 로컬 타임존의 자정 기준으로 계산. 서버 측
  비교는 UTC 자정 기준의 약속을 따른다 — 두 결정이 같은 사용자에게서 일관되
  도록 한 곳(예: 클라이언트)에서만 "오늘"을 결정한다.

## Requirements *(mandatory)*

### Functional Requirements — 인증 & 세션 (US1)

- **FR-001**: 시스템은 Email+Password 회원가입·로그인·로그아웃 흐름을 Supabase
  Auth로 제공해야 한다.
- **FR-002**: 시스템은 Google OAuth 및 GitHub OAuth 로그인을 Supabase Auth의
  외부 provider 설정으로 제공해야 한다(spec 001 FR-040의 소셜 버튼 디자인 그대로).
- **FR-003**: 시스템은 미인증 사용자가 /main·/calendar·/stats에 접근하면 /로
  리다이렉트해야 하며, 어떤 사용자 데이터도 렌더 전에 노출되지 않아야 한다.
- **FR-004**: 시스템은 인증된 사용자에게 로그아웃 컨트롤을 제공해야 하고,
  로그아웃 후 보호 라우트는 다시 미인증 상태로 취급되어야 한다.
- **FR-005**: 시스템은 로그인 폼의 "로그인 상태 유지" 체크박스 동작을 Supabase
  세션 지속 옵션과 일관되게 매핑해야 한다(체크 시 장기 세션, 미체크 시 브라우저
  세션 종료 시 만료).

### Functional Requirements — 데이터 격리 & RLS (US2)

- **FR-006**: 시스템은 `tasks` 테이블에 `user_id`(FK→`auth.users`) 컬럼을 두고,
  모든 SELECT/INSERT/UPDATE/DELETE에 RLS 정책 `auth.uid() = user_id`를 적용해야
  한다.
- **FR-007**: 시스템은 `subtasks` 테이블의 모든 작업이 부모 `tasks.user_id`를
  통해 동일한 RLS로 격리되어야 한다(직접 접근 + 조인 경로 모두).
- **FR-008**: 시스템은 클라이언트가 INSERT 시 user_id를 임의 값으로 지정하려고
  해도 `auth.uid()`와 일치하지 않으면 RLS WITH CHECK에 의해 거부해야 한다.
- **FR-009**: 시스템은 익명 키(미인증)로 tasks/subtasks에 어떤 read/write도
  성공하지 않아야 한다.

### Functional Requirements — 데이터 영속화 (US3)

- **FR-010**: 시스템은 인증된 사용자의 모든 할 일 데이터를 Supabase Postgres에
  단일 진실원으로 저장하고, 클라이언트는 localStorage를 사용자 데이터의 진실
  원으로 사용하지 않아야 한다(localStorage 영속화 코드 제거).
- **FR-011**: 시스템은 클라이언트가 페이지 로드·새로고침·재로그인 시 Supabase
  에서 현재 사용자의 tasks·subtasks를 fetch해 렌더링해야 한다.
- **FR-012**: 시스템은 같은 계정의 다른 디바이스에서 새로고침 시 가장 최근
  서버 상태가 그대로 표시되어야 한다(실시간 동기화는 본 feature 범위 밖).
- **FR-013**: 시스템은 mutate(추가/수정/삭제/완료/즐겨찾기/서브태스크 변경)
  실패 시 사용자에게 명확한 피드백을 표시하고 부분 저장(클라이언트만 변경)
  상태를 만들지 않아야 한다.

### Functional Requirements — 신규 가입자 시드 (US4)

- **FR-014**: 시스템은 새 사용자 가입 시 그 사용자 user_id로 `SAMPLE_TASKS`
  14건과 해당 subtasks를 1회 시드해야 한다(서버 측 트리거 또는 가입 직후
  서버/Edge 호출).
- **FR-015**: 시스템은 시드가 동일 사용자에 대해 두 번 실행되지 않도록
  멱등성(이미 시드된 사용자는 재시드 안 함)을 보장해야 한다.
- **FR-016**: 시스템은 시드가 RLS 정책을 그대로 통과하도록 user_id를 정확히
  설정하고, 시드 실패가 사용자 가입 자체를 실패시키지 않아야 한다(빈 화면은
  허용, 데이터 손상은 금지).

### Functional Requirements — "오늘" 환경별 분기 (US5)

- **FR-017**: 시스템은 환경 변수 `NEXT_PUBLIC_TODAY_OVERRIDE`(또는 동등 명칭)가
  유효한 `YYYY-MM-DD`로 설정되어 있으면 그 값을 "오늘"로 사용해야 하고, 없거나
  잘못된 형식이면 시스템 현재 날짜를 사용해야 한다.
- **FR-018**: 시스템은 "오늘" 값을 Provider 계층(또는 그에 준하는 단일 부트
  스트랩 지점)에서 결정해 도메인 모듈(`src/lib/store/*`)에 인자/Context로
  주입해야 한다.
- **FR-019**: 시스템은 `src/lib/store/*` 모듈이 외부 시점(`Date.now()`, 인자
  없는 `new Date()`, `performance.now()`)을 직접 호출하지 않아야 한다(002의
  audit:purity로 검증).

### Functional Requirements — 디자인·접근성·통계 보존 (US6)

- **FR-020**: 시스템은 4개 화면의 시각 출력이 spec 001 FR-005·SC-004에서 정한
  핸드오프 번들과 라이트/다크 양쪽에서 일치를 유지해야 한다(시각 회귀 0).
- **FR-021**: 시스템은 spec 001의 키보드 동작·aria-label·`:focus-visible` 표시
  (FR-042·FR-043, SC-006)를 회귀 없이 유지해야 한다.
- **FR-022**: 시스템은 통계 화면 데이터 정책(KPI/주간/도넛/히트맵/카테고리별
  진행률 모두 고정 합성값, 원본 SAMPLE_TASKS 상수 분포 기준)을 유지해야 하며,
  사용자별 live 집계로 전환하지 않아야 한다.

### Functional Requirements — 게이트 회귀 방어 (US7)

- **FR-023**: 시스템은 `002`의 `audit:purity`가 본 feature 작업 후에도 위반
  0건을 보고해야 한다(헌법 VI Pure Domain 회귀 0).
- **FR-024**: 시스템은 `002`의 `gate:all`(test + typecheck + build + audit:purity)
  이 본 feature 작업 후에도 모든 단계 그린이어야 한다.

### Functional Requirements — 헌법 v2.0.0 개정 (governance)

- **FR-025**: 본 feature 작업은 `.specify/memory/constitution.md`의 원칙 III를
  "No backend" 에서 "Single Backend (Supabase only) — no bespoke server, no
  additional DB, no other external persistence" 로 재정의하는 MAJOR 개정
  (v1.1.0 → v2.0.0)을 동반해야 하며, Technology Constraints의 백엔드/DB/API
  관련 항목을 Supabase·Vercel 사실에 맞게 갱신해야 한다.
- **FR-026**: 헌법 개정은 원칙 I/II/IV/V/VI의 정의를 변경하지 않아야 한다(보존).
- **FR-027**: 헌법 개정은 의존 템플릿(`.specify/templates/*`)이 generic
  placeholder인 한 템플릿 수정 없이도 전파 가능해야 하고, 산출물(spec 001의
  Constitution Check 표 등)에 대한 follow-up이 Sync Impact Report에 명시되어야
  한다.

### Non-Functional Requirements

- **NFR-001**: 본 feature는 단일 백엔드 공급자(Supabase) 외의 외부 런타임 의존
  성을 추가하지 않는다 — 새 ORM·인증 라이브러리·상태 관리 프레임워크 도입
  금지(개정된 헌법 III YAGNI 정신 유지). 공식 Supabase JS SDK와 SSR 보조
  유틸은 허용.
- **NFR-002**: 본 feature의 어떤 변경도 spec 001의 사용자 가시 인터랙션
  (FR-001~041)을 의도적으로 변경하지 않는다(로그인 흐름 실동작화는 디자인
  보존 + 동작 추가).
- **NFR-003**: 본 feature는 자격 증명·서비스 롤 키·OAuth 시크릿을 클라이언트
  번들에 포함하지 않아야 하며, `NEXT_PUBLIC_` 접두는 anon key/URL/TODAY 같은
  공개 가능 값에만 사용한다.
- **NFR-004**: 본 feature는 디자인 토큰 CSS와 컴포넌트 스타일을 변경하지 않는다
  (헌법 II 보존).

### Key Entities

- **AuthUser**: Supabase Auth가 관리. 본 feature에서 직접 스키마를 다루지 않음.
  user_id(uuid)로 모든 도메인 데이터에 연결.
- **Task**: spec 001 Task의 형태를 거의 그대로 매핑 + `user_id`(uuid,
  FK→`auth.users`) + `created_at`/`updated_at`(timestamptz) 메타 컬럼 추가.
  카테고리/우선순위 id는 클라이언트 상수와 1:1 매핑되는 text/enum로 저장.
- **Subtask**: spec 001 Subtask + `task_id`(FK→`tasks`) + `position`(int, 표시
  순서) + `created_at`. user_id는 부모를 통해 격리.
- **Category / Priority / View**: 클라이언트 상수 유지(테이블화 안 함, YAGNI).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 새 가입자가 가입 완료 후 60초 이내에 메인 화면에서 시드된
  SAMPLE_TASKS 14건을 본다.
- **SC-002**: 사용자 A와 B의 데이터 격리가 모든 read/write 경로에서 100%
  지켜진다(자동화된 RLS 격리 테스트 통과율 100%).
- **SC-003**: 동일 계정·다른 디바이스에서 새로고침 시 데이터 일치율 100%
  (localStorage 의존이 사용자 데이터에서 완전 제거됨).
- **SC-004**: spec 001 FR-001~041의 사용자 가시 동작이 회귀 0건(기존 컴포넌트
  테스트가 그대로 그린).
- **SC-005**: prod 빌드에서 "오늘"이 시스템 현재 날짜와 일치하고, dev/preview
  빌드에서 환경 변수에 의해 2026-05-15로 고정된다.
- **SC-006**: 002의 `audit:purity`가 본 feature 작업 후에도 위반 0건을 보고
  한다(헌법 VI Pure Domain 보존).
- **SC-007**: `npm run gate:all`(test + typecheck + build + audit:purity)이
  명령 한 번으로 그린, 종료 코드 0.
- **SC-008**: 디자인 핸드오프 번들과의 시각 일치(라이트/다크)가 4개 화면
  모두에서 유지된다(spec 001 SC-004 동치).
- **SC-009**: 미인증 사용자가 보호 라우트에 직접 진입했을 때 데이터가 한
  프레임도 노출되지 않고 /로 리다이렉트된다.
- **SC-010**: 헌법 v2.0.0 개정이 적용되고, `/speckit-analyze`를 003 작업 후
  재실행했을 때 CRITICAL finding이 0건이다.

## Assumptions

- Supabase Cloud 무료/Pro 티어를 사용한다(자체 호스팅 Supabase는 OOS).
- Vercel Cloud(또는 동급 Next.js native 호스팅)를 사용한다.
- Supabase 프로젝트는 development와 production 두 환경으로 분리한다(staging은
  필요 시 추가).
- Google·GitHub OAuth provider의 OAuth 앱 등록과 콜백 URL 구성은 본 feature
  작업 범위 안에 있다(인프라 작업으로 간주).
- 사용자는 최신 브라우저에서 쿠키와 fetch가 활성화된 환경을 사용한다.
- 본 feature의 `/main`·`/calendar`·`/stats`는 인증 보호 라우트, `/`는 공개
  라우트로 정의된다.
- 데이터 마이그레이션(기존 단일 사용자의 localStorage 데이터를 새 계정으로
  옮기기)은 본 feature 범위 밖이다 — 풀스택 전환은 사실상 "재시작" 성격이고,
  옛 localStorage 데이터는 사용자에게 손상 없이 무시된다.
- "오늘" 계산의 타임존 기준은 사용자 로컬 자정으로 통일한다. 서버 측 비교가
  필요한 곳에서도 같은 약속을 따른다(혼선 방지).
- 통계 화면 데이터 정책은 변경하지 않는다(여전히 고정 합성값).
- 헌법 v2.0.0 MAJOR 개정은 본 feature의 일부로 수행되며, 그 결과로 spec 001의
  Constitution Check 표 갱신은 follow-up TODO로 별도 처리한다.

## Out of Scope

- Supabase Realtime을 통한 디바이스 간 실시간 동기화(새로고침 기반 일관성으로
  충분, 별도 feature로 분리).
- 통계 화면의 사용자별 live 집계(여전히 고정 합성값).
- 사용자 정의 카테고리/우선순위/뷰, 협업/공유, 알림/리마인더, 첨부 파일,
  태그·검색·전역 단축키 확장.
- 모바일 반응형, 다국어(i18n).
- 결제·요금제·사용량 제한·과금 메트릭.
- 기존 localStorage 데이터 → Supabase 계정으로의 데이터 마이그레이션 도구.
- 자체 호스팅 Supabase·Vercel 대체 호스팅(예: Cloudflare Pages)의 공식 지원.
- 002 feature가 제공하기로 한 `audit:purity` 스크립트와 `gate:all` 게이트의
  *최초 구현* — 본 feature는 그것이 이미 존재한다고 가정하고 회귀 방어만 한다.
