<!--
SYNC IMPACT REPORT
==================
Version change: 1.0.0 → 1.1.0
Bump rationale: MINOR — 새 원칙(VI. Deterministic & Pure Domain) 추가. 기존 원칙·
  거버넌스 정의는 변경 없음. backward-compatible.

Modified principles: none

Added principles:
  VI. Deterministic & Pure Domain

Added sections: none
Removed sections: none

Templates requiring updates:
  ✅ .specify/templates/plan-template.md — Constitution Check 섹션이 generic
     placeholder ("Gates determined based on constitution file"). 템플릿 자체는
     변경 불필요. /speckit-plan 실행 시 새 원칙을 자동으로 게이트에 포함.
  ✅ .specify/templates/spec-template.md — constitution/principle 참조 없음. 변경 불필요.
  ✅ .specify/templates/tasks-template.md — constitution/principle 참조 없음. 변경 불필요.
  ✅ .specify/templates/checklist-template.md — constitution/principle 참조 없음.
     변경 불필요.

Follow-up TODOs:
  ⚠ specs/001-todo-app/plan.md — Constitution Check 표(현재 I~V 5행)에 "VI.
    Deterministic & Pure Domain" 행을 수동 추가하거나 `/speckit-analyze` 실행해
    spec/plan/tasks 일관성 재점검 권장. 새 원칙이 이미 plan의 Structure Decision
    (`src/lib/store/`를 "React 비의존 순수 모듈"로 분리)으로 충족되고 있어, 표
    재작성만으로 PASS 처리 가능.
-->

# demodev Tasks Constitution

/ 한국어 Todo 웹앱 — Claude Design 핸드오프 번들의 프로덕션 구현

## Core Principles

### I. Test-First (NON-NEGOTIABLE)

TDD is mandatory. The cycle is strictly Red-Green-Refactor: write a failing test,
make it pass with the minimum code, then refactor.

- Pure logic — the task store and its derived selectors (`filterTasks`, `isOverdue`,
  `isToday`, `isUpcoming`, `viewCount`, `catCount`, date helpers) MUST have unit
  tests written BEFORE the implementation.
- Component behavior — interactive components (add / edit / delete / toggle-done /
  toggle-star / subtask CRUD / view switching / theme toggle) MUST have behavioral
  tests (React Testing Library) written BEFORE the component logic.
- A test that has never failed is not trusted. Every test MUST be observed failing
  for the right reason before its implementation is written.
- Tests are NOT optional for this project; the `/speckit-tasks` "tests optional"
  default is overridden here.

Rationale: the prototype's value lives in its filtering/grouping logic and its
interactivity. Locking that behavior with tests first prevents regressions when the
prototype's structure is restructured into production components.

### II. Design Fidelity

The Claude Design handoff bundle is the source of truth for visual output.

- Recreate the visual result pixel-faithfully: layout, spacing (4px grid), colors,
  radii, typography, and the four screens (login / main 3-panel / calendar / stats).
- The demodev design tokens (`colors_and_type.css`) MUST be used verbatim as the
  token layer — no re-derivation of color, type, radius, spacing, or shadow scales.
- The prototype's harness (DesignCanvas pan/zoom, TweaksPanel host protocol, Babel
  standalone, `window`-global module pattern) MUST NOT be carried into production —
  it is a prototyping medium, not a structure to copy.
- Both light and dark themes MUST match the design system's `[data-theme="dark"]`
  mirror.

Rationale: the README of the handoff bundle is explicit — match the visual output,
do not copy the prototype's internal structure.

### III. Simplicity & YAGNI

Build only what is specified. No speculative generality.

- No backend. Persistence is `localStorage` only; sample data seeds first run.
- No features beyond the spec — no abstractions for single-use code, no config
  surface that was not requested, no error handling for impossible states.
- Prefer the smallest code that satisfies a passing test. If it can be 50 lines,
  it is not 200.

Rationale: the scope is a faithful, interactive reproduction of a fixed design —
not a platform. Extra surface area is pure cost.

### IV. Component Modularity

Screens and shared UI are separated into independently testable units.

- Each screen (login, main, calendar, stats) is its own module/route.
- Shared UI (icons, side-nav, primitives like check / chip / button) lives in
  shared modules consumed by screens.
- The task store is a single module with a typed public API; components consume it,
  they do not re-implement filtering or mutation logic.
- A unit MUST be testable without mounting an unrelated screen.

Rationale: modular boundaries are what make Principle I's component tests cheap and
what keep the four-screen scope from collapsing into one file.

### V. Accessibility

The production build MUST be at least as accessible as the prototype.

- Semantic HTML: real `<button>`, `<input>`, `<label>`, `<nav>`, `<aside>`,
  heading hierarchy.
- All `aria-label`s present in the prototype MUST be preserved; interactive
  controls without visible text MUST have an accessible name.
- Keyboard operability: Enter submits the add-task and add-subtask inputs; focus
  states are visible (`:focus-visible` rings from the token layer).
- Checkboxes, toggles, and radio groups expose correct roles/states.

Rationale: the prototype already encodes these affordances; regressing them in the
"real" build would be a downgrade, not a port.

### VI. Deterministic & Pure Domain

The domain layer under `src/lib/store/` MUST be a React-free, DOM-free, pure
module set. This is the structural guarantee that makes Principle I (Test-First)
and Principle IV (Component Modularity) cheap to honour over the life of the
project; without it, "pure" tests silently slide into RTL mounts and the unit
suite becomes useless.

- **Framework-free**: modules in `src/lib/store/` MUST NOT import from `react`,
  `react-dom`, `next/*`, or any DOM/browser global. They are imported by the
  Node unit suite (`tests/unit/`) without a jsdom environment.
- **No ambient time or randomness**: do NOT call `Date.now()`, `new Date()`
  (with no argument), `performance.now()`, `Math.random()`, or any other
  ambient clock/entropy source inside domain modules. The only acceptable
  "now" is the fixed `TODAY = 2026-05-15` constant (or a value passed in as
  an argument). Tests MUST be able to assert exact outputs without freezing
  the clock at the test layer.
- **Pure functions**: selectors and the reducer MUST be pure — same input →
  same output, no mutation of inputs (including nested arrays/objects), no
  I/O, no console writes, no storage access. Build new objects/arrays;
  never `push`/`splice`/assign onto inputs.
- **Isolated side effects**: all `localStorage` (and any future I/O) MUST live
  in `src/lib/store/persistence.ts` and be invoked only by `TasksProvider` /
  `ThemeProvider` effects — never by selectors, reducers, or date helpers.
- **Single ID source**: id generation, if introduced, MUST be injectable
  (passed in by the caller) so reducer outputs remain deterministic under test.

Rationale: the moment a domain module reads ambient time or storage, the unit
test must mock the global — and mocks rot. Worse, the test passes today and
fails next year because "today" moved. Pinning the clock as a value, keeping
storage in one named module, and forbidding mutation gives the unit suite
mechanical, year-after-year stability — which is exactly what makes
Red-Green-Refactor sustainable for a codebase with no backend safety net.

## Technology Constraints

- **Framework**: Next.js (App Router).
- **Language**: TypeScript — strict mode; no implicit `any` in committed code.
- **Testing**: Vitest + React Testing Library; jsdom environment.
- **Styling**: CSS carrying the demodev design tokens; no CSS framework that would
  re-derive the token scales.
- **Persistence**: `localStorage` only. No server, no database, no external API.
- **Fonts**: Pretendard Variable + Gaegu + JetBrains Mono via the existing CDN
  `@import`s in `colors_and_type.css`.
- **Demo clock**: "today" is pinned to 2026-05-15 to keep relative-date logic and
  sample data deterministic, exactly as the prototype does.

## Development Workflow

- The SDD pipeline is followed in order: constitution → specify → clarify → plan →
  tasks → analyze → implement.
- Within implementation, work proceeds task-by-task; each task that produces code
  follows Red-Green-Refactor.
- A task is "done" only when its tests pass AND the broader suite still passes.
  Failing or partial states keep the task open.
- Commits are made per task or per logical group, with the test added in (or before)
  the same commit as the code it covers.
- The Constitution Check gate in `plan.md` MUST pass before Phase 0 research and be
  re-verified after Phase 1 design. Violations go in Complexity Tracking with a
  justification or the design changes.

## Governance

- This constitution supersedes other practices for this project. Where a tool's
  default conflicts with a principle here (e.g. "tests optional"), this document
  wins.
- Amendments require: a written rationale, a version bump per the policy below, and
  propagation to dependent templates/docs in the same change.
- Versioning policy (semantic):
  - MAJOR — backward-incompatible governance change or principle removal/redefinition.
  - MINOR — a new principle/section, or materially expanded guidance.
  - PATCH — clarifications, wording, or non-semantic refinements.
- Compliance review: every plan and task breakdown MUST be checked against these
  principles; any complexity that violates a principle MUST be justified in the
  plan's Complexity Tracking table or removed.

**Version**: 1.1.0 | **Ratified**: 2026-05-15 | **Last Amended**: 2026-05-22
