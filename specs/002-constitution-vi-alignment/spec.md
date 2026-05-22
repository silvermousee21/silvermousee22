# Feature Specification: 헌법 v1.1.0 정합화 패스 (Principle VI 적용)

**Feature Branch**: `002-constitution-vi-alignment`
**Created**: 2026-05-22
**Status**: Draft
**Input**: User description: "헌법 v1.1.0 정합화 패스 — 새로 추가된 원칙
VI(Deterministic & Pure Domain)을 구현·문서 전반에 일관되게 적용하고,
/speckit-analyze가 식별한 모든 finding(C1/I1/A1/A2/D1/U1)을 단일 feature로 일괄
해소한다. 새 사용자 가시 기능 추가는 없으며, 기존 demodev Tasks의 외형·동작은
그대로 유지된다."

## Overview

본 feature는 사용자 가시 기능을 추가하지 않는다. 대상 "사용자"는 이 저장소를
다음에 만지는 사람(개발자·리뷰어·온보딩 멤버)이며, 가치는 **한 번 읽고 모순
없이 이해 가능한 정합 상태 + 자동 회귀 방어선**이다. 헌법 v1.1.0의 신규 원칙
VI(Deterministic & Pure Domain)을 코드·문서·게이트에 일관되게 적용하고,
`/speckit-analyze`가 직전 패스에서 식별한 6건의 finding(C1/I1/A1/A2/D1/U1)을
한 묶음으로 해소한다.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 도메인 순수성을 한 줄로 진단한다 (Priority: P1) 🎯 MVP

리뷰어·개발자는 `npm run audit:purity` 한 번으로 `src/lib/store/*` 모듈에
헌법 원칙 VI를 위반하는 호출(Math.random, Date.now, 인자 없는 new Date(),
performance.now, localStorage 직접 접근, react/next import)이 있는지 즉시 알
수 있다. 위반이 있으면 비-0 종료 코드로 실패하고, 위반된 파일·라인·패턴이
보고된다.

**Why this priority**: VI 원칙이 헌법에 명시되어도 자동 검출이 없으면 새 코드가
무심코 위반을 들여올 수 있다. 이 자동 진단 한 줄이 본 feature의 가장 큰 단일
가치이며, 이것만 있어도 회귀 방어선으로서 독립 가치가 있다(MVP).

**Independent Test**: 의도적으로 `src/lib/store/*` 안에 `Math.random()`을 한 줄
넣고 스크립트를 실행 → 실패(비-0 종료)와 정확한 라인 보고를 확인. 줄을 제거하고
재실행 → 성공(0 종료). 이 두 사이클로 완결 검증.

**Acceptance Scenarios**:

1. **Given** `src/lib/store/*` 모듈이 현재 헌법 VI를 만족할 때, **When** `npm
   run audit:purity`를 실행하면, **Then** 종료 코드 0과 "violations: 0" 형태의
   요약이 출력된다.
2. **Given** 누군가 `src/lib/store/reducer.ts`에 `Math.random()` 한 줄을
   넣었을 때, **When** `npm run audit:purity`를 실행하면, **Then** 비-0 종료와
   해당 파일·라인 번호·매칭 패턴이 보고된다.
3. **Given** 검출 스크립트 자체에 자가 검증용 fixture가 있을 때, **When** 패키지
   설치 직후 처음 실행하면, **Then** fixture에서 알려진 위반이 정확히 검출되어
   스크립트의 검출 능력이 회귀하지 않았음이 함께 확인된다.
4. **Given** `src/lib/store/*` 안의 주석/문자열 리터럴에 "Math.random"이라는
   글자가 등장할 때, **When** 스크립트를 실행하면, **Then** false positive로
   실패하지 않는다(호출/import 패턴만 매칭).

---

### User Story 2 - 발견된 위반을 안전하게 이전한다 (Priority: P2)

US1의 감사 결과 위반이 발견되면, 해당 호출을 `src/context/TasksProvider.tsx` 또는
`src/lib/store/persistence.ts`로 이전한다. 도메인 모듈(`src/lib/store/*`)은 React/
DOM 비의존·순수·결정론으로 복원되고, 사용자 가시 동작은 변하지 않는다.

**Why this priority**: US1만으로는 진단만 된다. 실제로 코드를 헌법 준수
상태로 만드는 것이 본 feature의 두 번째 가치다. US1 이후에만 의미가 있다.

**Independent Test**: 이전 전·후로 `npm test`(unit+components 전부)가 모두
그린이고, `npm run audit:purity`가 위반 0건을 보고하고, 앱의 시드/추가/완료/
새로고침/테마 토글 사이클이 수동 검증에서 동일하게 동작함을 확인.

**Acceptance Scenarios**:

1. **Given** US1이 위반을 발견했을 때, **When** 해당 호출을 Provider/persistence
   계층으로 이전하면, **Then** 도메인 모듈에서 위반이 사라지고 `audit:purity`가
   0건을 보고한다.
2. **Given** ID 생성이 도메인 안에 있었을 때, **When** ID 생성을 TasksProvider로
   이전하고 reducer 액션 페이로드(`action.id`, `action.subId`)로 주입하면,
   **Then** reducer는 결정론적이 되고 기존 reducer 테스트가 모두 그대로
   통과한다.
3. **Given** 이전 작업 후, **When** 전체 테스트 스위트를 실행하면, **Then** 한
   건의 회귀(기존 그린 테스트가 빨강이 되는 일)도 없다.

---

### User Story 3 - 문서 모순을 일괄 정리한다 (Priority: P2)

리뷰어가 spec → plan → tasks → data-model → contracts → 실제 코드를 순서대로
읽었을 때, 어떤 두 문서 사이에서도 사실 충돌(엔티티 형태, 액션 계약, ID 생성
위치, 통계 데이터 출처 정책)을 발견하지 않는다. 직전 `/speckit-analyze`가
식별한 C1/A1/A2/D1/U1이 모두 해소된다.

**Why this priority**: 문서 정합화는 추가 코드 변경 없이도 가능한 정리
작업이지만, 정합성이 깨진 채로 두면 다음 작업자가 잘못된 가정으로 개발해
큰 비용을 만든다. P2.

**Independent Test**: `/speckit-analyze` 재실행 시 C1/A1/A2/D1/U1 finding이
모두 0건 또는 INFO/LOW로 강등되어 표시됨을 확인.

**Acceptance Scenarios**:

1. **Given** `specs/001-todo-app/data-model.md`에 Task/Subtask `id` 생성이
   `Math.random()` 기반으로 적혀 있을 때, **When** "ID 생성은 TasksProvider에서
   수행하며 reducer 액션 페이로드(`action.id`, `action.subId`)로 주입된다"를
   본문에 명시하면, **Then** C1 finding이 해소된다.
2. **Given** `contracts/store-api.md`의 `add` 액션 계약에 "미래 날짜"가
   비명세로 남아 있을 때, **When** 산정 규칙(예: 호출자가 인자로 전달, 또는
   TODAY+N의 구체 규칙)을 본문에 명시하면, **Then** A1 finding이 해소된다.
3. **Given** `specs/001-todo-app/spec.md` FR-038이 기간 토글의 데이터 영향
   여부를 본문에 적지 않을 때, **When** "선택 상태만 변하며 통계 수치는
   변하지 않는다"를 본문에 추가하면, **Then** A2 finding이 해소된다.
4. **Given** 통계 고정 합성값 안내가 Clarifications/FR-037/Assumptions
   3곳에 거의 동일 문구로 반복될 때, **When** FR-037을 단일 출처로 두고
   다른 두 곳에서 짧게 참조하도록 정리하면, **Then** D1 finding이 해소된다.
5. **Given** `tasks.md` T021 description이 메타 4종을 명시하지 않을 때,
   **When** "마감일/카테고리/서브태스크 진행/메모 유무" 검증을 description에
   적으면, **Then** U1 finding이 해소된다.

---

### User Story 4 - 전체 게이트를 한 번에 통과시킨다 (Priority: P3)

개발자는 명령 한 번으로 단위 테스트, 컴포넌트 테스트, 타입 체크, 빌드, 도메인
순수성 감사 5개 게이트를 직렬로 통과시킬 수 있다. 모든 게이트가 그린일 때만
완료로 간주한다.

**Why this priority**: 게이트가 4종으로 흩어져 있으면 개발자가 일부만 돌리고
머지하기 쉽다. 통합 게이트는 회귀 방어를 *문화적*으로 강제한다. 가치는 명확
하지만 US1~3의 결과에 의존한다.

**Independent Test**: `package.json`에 새 스크립트 `gate:all`(또는 동등 명칭)을
실행해 5개 단계가 순서대로 호출되고 모두 그린이면 0 종료, 한 단계라도 실패하면
즉시 비-0 종료로 멈추는지 확인.

**Acceptance Scenarios**:

1. **Given** 코드와 문서가 모두 정합 상태일 때, **When** `npm run gate:all`을
   실행하면, **Then** test → typecheck → build → audit:purity 모든 단계가 그린이고
   종료 코드 0이다.
2. **Given** 어느 한 단계가 실패할 때, **When** 통합 게이트를 실행하면, **Then**
   첫 실패 단계에서 즉시 멈추고 비-0 종료한다(이후 단계 헛수고 방지).
3. **Given** CI/사후 검증 환경에서, **When** 동일 명령을 실행하면, **Then**
   로컬과 동일한 결과를 보장한다(외부 네트워크·시간·랜덤 의존 없음).

---

### Edge Cases

- 검출 스크립트가 store 모듈 안의 주석·문자열 리터럴 안에서 "Math.random"
  같은 글자만 보고 false positive를 일으키지 않아야 한다 — 호출/import
  패턴만 매칭.
- 검출 스크립트 자체에 버그가 있어 위반 0건인데 실제로 위반이 있을 가능성 —
  스크립트와 함께 알려진 위반 fixture를 두고 자가 검증으로 detect 능력을
  매번 확인.
- 도메인 모듈이 `import type { ... } from 'react'`처럼 타입-only import를
  사용해도 검출은 이를 허용해야 한다(런타임 의존이 아님).
- `Math.random`이 TasksProvider로 이전된 결과, SSR과 클라이언트 첫 렌더에서
  ID가 달라지는 hydration mismatch가 생기지 않도록 ID 생성은 사용자
  상호작용 이벤트 핸들러(또는 useEffect) 안에서만 수행한다.
- 통합 게이트 실행 중 `npm run build`가 .next 캐시를 변경해도 audit:purity
  결과에는 영향을 주지 않아야 한다(감사 대상은 `src/lib/store/**`만).
- 향후 새 도메인 모듈이 `src/lib/store/`에 추가되어도 감사가 자동으로 그
  파일까지 포함하도록 와일드카드 패턴(`src/lib/store/**/*.{ts,tsx}`)을 사용.

## Requirements *(mandatory)*

### Functional Requirements — 순수성 감사 (US1)

- **FR-001**: 시스템은 `src/lib/store/**/*.{ts,tsx}` 모듈에서 다음 패턴을
  자동 검출하는 스크립트를 제공해야 한다 — `Math.random` 호출, `Date.now`
  호출, 인자 없는 `new Date()` 호출, `performance.now` 호출, `localStorage`/
  `sessionStorage` 식별자 직접 사용, `from 'react'`/`from 'next/...'`의 런타임
  import(타입-only import는 허용).
- **FR-002**: 검출 스크립트는 위반 발견 시 위반된 파일 경로·라인 번호·매칭
  패턴을 보고하고 비-0 종료 코드로 종료해야 한다.
- **FR-003**: 검출 스크립트는 `package.json` 스크립트로 호출 가능해야 한다
  (예: `npm run audit:purity`).
- **FR-004**: 검출 스크립트는 주석(`//`, `/* */`)과 문자열 리터럴 내부의 동일
  단어를 위반으로 판정하지 않아야 한다.
- **FR-005**: 검출 스크립트는 자체 검증용 fixture(알려진 위반 코드 샘플)를
  포함하고, 패키지 설치 직후 실행 시 fixture에서 위반이 정확히 감지됨이
  확인되어야 한다.

### Functional Requirements — 위반 이전 (US2)

- **FR-006**: 발견된 모든 위반 호출은 `src/context/TasksProvider.tsx` 또는
  `src/lib/store/persistence.ts`로 이전되어야 하며, 이전 후 `src/lib/store/*`
  모듈은 React/DOM 비의존 순수 모듈로 복원되어야 한다.
- **FR-007**: ID 생성(`Math.random` 기반)은 `TasksProvider`로 이전되어 reducer
  액션 페이로드(`action.id`, `action.subId`)로 주입되어야 하며, reducer는 ID
  생성 책임을 갖지 않아야 한다.
- **FR-008**: 모든 이전 작업 후 기존 `tests/unit/**`·`tests/components/**`
  테스트 스위트가 회귀 없이 전부 그린이어야 한다.

### Functional Requirements — 문서 정합화 (US3)

- **FR-009**: `specs/001-todo-app/data-model.md`의 Task·Subtask `id` 정의는
  "TasksProvider에서 생성되어 reducer 액션 페이로드로 주입된다"는 점을 본문에
  명시해야 한다(C1 해소).
- **FR-010**: `specs/001-todo-app/contracts/store-api.md`의 `add` 액션 계약은
  `due` 산정에서 "미래 날짜"의 구체 규칙을 명시해야 한다(예: 호출자가 인자로
  전달, 또는 결정론적 TODAY+N 규칙)(A1 해소).
- **FR-011**: `specs/001-todo-app/spec.md` FR-038은 기간 토글이 선택 상태만
  바꾸며 통계 수치를 변화시키지 않는다는 점을 본문에 명시해야 한다(A2 해소).
- **FR-012**: `specs/001-todo-app/spec.md`에서 통계 고정 합성값 안내는 FR-037을
  단일 출처로 두고, Clarifications Q2 및 Assumptions의 동일 문구는 짧은
  참조로 축약되어야 한다(D1 해소).
- **FR-013**: `specs/001-todo-app/tasks.md` T021 description은 검증할 메타
  4종(마감일·카테고리·서브태스크 진행·메모 유무)을 명시해야 한다(U1 해소).

### Functional Requirements — 통합 게이트 (US4)

- **FR-014**: 시스템은 `package.json`에 단일 통합 게이트 스크립트를 제공해야
  한다(예: `npm run gate:all`).
- **FR-015**: 통합 게이트는 test → typecheck → build → audit:purity 순서로
  단계를 직렬 호출하고, 첫 실패에서 즉시 멈춰야 한다.
- **FR-016**: 통합 게이트는 외부 네트워크·실제 현재 시각·랜덤성에 의존하지
  않아야 하며, 동일 코드/문서 상태에서는 항상 동일한 결과를 산출해야 한다
  (결정론).

### Non-Functional Requirements

- **NFR-001**: 도메인 감사 스크립트와 통합 게이트는 외부 런타임 의존성을
  추가로 도입하지 않거나 최소화한다(헌법 III YAGNI). 정규식 + Node 표준
  라이브러리 또는 이미 의존성 트리에 있는 도구(예: TypeScript compiler)를
  우선 활용한다.
- **NFR-002**: 본 feature의 어떤 변경도 사용자 가시 동작(시각·인터랙션·
  데이터 시드·테마)을 바꾸지 않는다(헌법 II Design Fidelity 보존).
- **NFR-003**: 본 feature의 어떤 변경도 헌법(.specify/memory/constitution.md)
  자체를 수정하지 않는다(v1.1.0 그대로 유지).

### Key Entities

본 feature는 사용자 가시 데이터 엔티티를 추가하지 않는다. 산출물은 다음 두
개의 *프로세스* 자산이다.

- **Purity Audit Tool**: `src/lib/store/**`를 입력으로 받아 헌법 VI 위반 호출
  목록을 산출하는 검사 도구. 입력 파라미터는 글로브 패턴, 출력은 위반
  레코드 배열(파일·라인·매칭 패턴). 회귀 방어선 역할.
- **Unified Gate**: test / typecheck / build / audit:purity 4단계를 직렬
  호출하는 게이트 엔트리. 출력은 단일 종료 코드. 모든 단계가 그린일 때만
  성공으로 간주.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 도메인 순수성 검출 스크립트가 현재 코드 기준으로 위반 0건을
  보고하고 종료 코드 0으로 종료한다.
- **SC-002**: 통합 게이트(test + typecheck + build + audit:purity) 4단계가
  명령 한 번으로 모두 그린, 종료 코드 0.
- **SC-003**: `/speckit-analyze`를 재실행했을 때 C1·I1·A1·A2·D1·U1 finding이
  모두 해소(0건) 또는 INFO/LOW 등급으로 강등되어 보고된다.
- **SC-004**: 검출 스크립트의 자가 검증 fixture가 알려진 위반 케이스를 100%
  탐지한다(검출 능력의 회귀 없음).
- **SC-005**: spec/plan/tasks/data-model/contracts 5개 문서 어디에도 ID 생성
  위치·`add` 액션 due 규칙·기간 토글의 데이터 영향·통계 데이터 출처 정책에
  관한 사실 충돌이 없다(수동 검토 + `/speckit-analyze` 통과).
- **SC-006**: 본 feature 작업 전·후로 기존 `tests/unit/**`·`tests/components/**`
  스위트가 회귀 0건(통과한 테스트가 새로 실패하는 일이 0건)이다.
- **SC-007**: 본 feature 작업 전·후로 사용자가 앱을 사용해 본 결과 시각·
  인터랙션·시드·테마 동작에 가시적 차이가 없다(헌법 II 보존).

## Assumptions

- 헌법 v1.1.0이 이미 비준되어 있고 원칙 VI(Deterministic & Pure Domain)
  정의가 그대로 유지된다(2026-05-22 비준 완료).
- `specs/001-todo-app/`의 모든 task가 [X] 완료 상태이며, 본 feature는 그
  완료 상태 위에서 *정합화·강화*만 수행한다.
- 사용자 가시 기능 추가·삭제·UI 변경은 본 feature 범위 밖이다.
- 통계 화면의 데이터 출처 정책(고정 합성값)은 변경되지 않는다.
- 도메인 감사 도구는 외부 무거운 의존성(별도 lint 프레임워크 등) 없이
  Node 표준 + 정규식 또는 기존 TypeScript 컴파일러를 활용해 YAGNI를 유지
  한다.
- ID 생성을 TasksProvider로 옮기는 과정에서 SSR/hydration 미스매치를 피하기
  위해 ID 생성 호출은 사용자 상호작용 이벤트 핸들러 또는 마운트 후
  `useEffect` 안에서만 수행한다.
- 본 feature는 헌법 자체를 수정하지 않는다.

## Out of Scope

- 새 화면·인터랙션·기능 추가, 디자인 토큰 변경, 카테고리/우선순위/뷰 추가.
- 통계 데이터 정책 변경(live 데이터 반영으로 전환 등).
- 헌법(.specify/memory/constitution.md) 추가 원칙 도입·수정·삭제.
- 새 외부 의존성(라이브러리/프레임워크) 도입 — NFR-001과 충돌 시 plan
  단계에서 정당화 필요.
