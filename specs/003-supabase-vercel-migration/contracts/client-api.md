# Contract: Client Repository API & Environment Variables

**Date**: 2026-05-22 | **Plan**: [../plan.md](../plan.md)

본 문서는 `src/lib/api/`(repository) 계층의 *행동 계약*과, 본 feature가 사용/
추가하는 **환경 변수** 약속을 정의한다. 컴포넌트는 이 API만 사용하며, Supabase
SDK를 직접 import하지 않는다(헌법 IV Component Modularity 강화).

---

## Repository Layout

```
src/lib/api/
├── tasks.ts      # listTasks, addTask, updateTask, deleteTask, toggleDone, toggleStar
├── subtasks.ts   # addSubtask, toggleSubtask, deleteSubtask
└── auth.ts       # (auth contract: ./auth.md 참조)
```

각 모듈은 Supabase의 `createBrowserClient` 또는 `createServerClient`를 인자/
factory로 받아 호출자 환경(클라이언트/서버)에서 동일 시그니처로 동작한다.

## Types (도메인 ↔ DB row 매핑)

```ts
// src/lib/types.ts (기존 + 신규)
export interface Task { /* spec 001 정의 그대로 */ }
export interface Subtask { /* spec 001 정의 그대로 */ }

// DB row 직접 매핑 (snake_case → camelCase 변환은 매퍼에서 처리)
export interface TaskRow {
  id: string; user_id: string; title: string;
  due: string | null;  // ISO date 'YYYY-MM-DD' or null
  priority: PriorityId; category: CategoryId;
  starred: boolean; done: boolean; notes: string; position: number;
  created_at: string; updated_at: string;
}
export interface SubtaskRow {
  id: string; task_id: string; text: string;
  done: boolean; position: number; created_at: string;
}

// 도메인 Task로 변환 — null due → '', subs 결합
export function rowsToTask(t: TaskRow, subs: SubtaskRow[]): Task;
export function taskToInsertRow(t: Omit<Task,'id'|'subs'>, userId: string): TaskInsertInput;
```

## `tasks.ts` API

```ts
export interface TasksApi {
  listTasks(): Promise<Task[]>;
  addTask(input: { title: string; categoryHint: CategoryId | null; view: ViewId; todayKey: string }): Promise<Task>;
  updateTask(id: string, patch: Partial<Pick<Task,'title'|'notes'|'priority'|'category'|'due'|'starred'>>): Promise<Task>;
  deleteTask(id: string): Promise<void>;
  toggleDone(id: string): Promise<Task>;
  toggleStar(id: string): Promise<Task>;
}
```

| Method | 계약 |
|--------|------|
| `listTasks` | 현재 인증 사용자의 모든 task + 각 task의 subs(병합)을 한 번에 반환. RLS가 자동으로 본인 행만 필터. 정렬: `created_at desc`. |
| `addTask` | `title` trim 후 빈 문자열이면 `Error('empty title')` throw. 아니면 INSERT — `user_id = auth.uid()`, `due`는 `view==='upcoming'`이면 `todayKey + 1 day`, 아니면 `todayKey`. 새 Task 반환(subs 빈 배열). |
| `updateTask` | `patch`로 부분 UPDATE. 결과 Task 반환. 빈 patch는 no-op + 현재 Task 반환. |
| `deleteTask` | DELETE. CASCADE로 subtasks 함께 삭제. void. |
| `toggleDone`/`toggleStar` | 현재 값을 읽어 반전 후 UPDATE. 결과 Task 반환. 동시성 race는 본 feature에서 다루지 않음(승자 = 마지막). |

**Error handling**: 모든 메서드는 Supabase 오류를 `Error(message)`로 throw.
RLS 거부는 0행 반환(throw 아님)이므로 호출자가 "찾을 수 없음" 케이스를 인지
해야 함.

## `subtasks.ts` API

```ts
export interface SubtasksApi {
  addSubtask(taskId: string, text: string): Promise<Subtask>;
  toggleSubtask(taskId: string, subId: string): Promise<Subtask>;
  deleteSubtask(taskId: string, subId: string): Promise<void>;
}
```

| Method | 계약 |
|--------|------|
| `addSubtask` | `text` trim 후 빈 문자열이면 `Error('empty subtask')` throw. INSERT — `task_id = taskId`. position은 현재 max+10(또는 단순 `now()` 기반). RLS는 부모를 통해 자동 강제. |
| `toggleSubtask` | 현재 done 반전. 결과 Subtask 반환. |
| `deleteSubtask` | DELETE. void. |

## React 통합 — `TasksProvider`(변경된 계약)

기존 spec 001 store-api.md의 `useTasks()` 인터페이스는 *그대로 유지*되며,
구현만 reducer → reducer + repository로 바뀐다.

```ts
// 변경 없음
interface TasksContextValue {
  tasks: Task[];
  addTask: (title: string, categoryHint: CategoryId | null, view: ViewId) => void;
  updateTask: (id: string, patch: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  toggleDone: (id: string) => void;
  toggleStar: (id: string) => void;
  addSub: (taskId: string, text: string) => void;
  toggleSub: (taskId: string, subId: string) => void;
  deleteSub: (taskId: string, subId: string) => void;
}
```

**구현 흐름 (보수적 동기화)**:
1. 컴포넌트가 `useTasks().addTask(...)` 호출.
2. Provider가 `TasksApi.addTask(...)` 호출 → 성공 시 결과를 reducer dispatch.
   실패 시 토스트 + reducer 변경 없음(부분 저장 금지, spec FR-013).
3. Provider는 `useToday()`에서 `todayKey`를 받아 repository에 전달.

**초기 데이터**: `(protected)/main/page.tsx`가 server에서 `listTasks()` 결과를
prop으로 내려보내고, Provider가 이를 reducer 초기 상태로 사용. localStorage
로드 없음.

## React 통합 — `ThemeProvider`(변경된 계약)

```ts
interface ThemeContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}
```

| 동작 | 변경 사항 |
|------|-----------|
| 초기화 | server에서 `session.user.user_metadata.theme`(또는 cookie hint) 읽어 prop으로 hydrate. |
| 토글 | reducer 갱신 + Supabase `updateUser({ data: { theme } })` 호출. 실패 시 토스트 + 시각은 그대로(롤백). |

## 신규 — `TodayProvider`

```ts
interface TodayContextValue {
  todayKey: string;  // 'YYYY-MM-DD'
  today: Date;
}
```

| 동작 | 계약 |
|------|------|
| 초기화 | server component가 `env.TODAY_OVERRIDE ?? fmtKeyUTC(new Date())`로 `todayKey`를 만들어 prop으로 전달. 클라이언트 마운트 후에는 props 그대로 사용(hydration mismatch 방지). |
| 사용 | 도메인 함수 호출 시 `useToday().todayKey`를 인자로 넘김. |

## 신규 — `AuthProvider`

```ts
interface AuthContextValue {
  user: { id: string; email: string | null } | null;
  signOut: () => Promise<void>;
}
```

세션 변화는 `onSessionChange`로 구독하여 컨텍스트 갱신. 미인증 상태로 전환되면
컴포넌트 트리는 보통 redirect로 unmount되므로 별도 핸들링 불필요.

## Environment Variables

| Variable | Scope | 필수 | 형식 / 설명 |
|----------|-------|------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | client + server | ✅ | `https://<project>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | client + server | ✅ | Supabase anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | ✅(시드 관리·통합 테스트) | service role key. 클라이언트 번들에 절대 노출 금지. |
| `NEXT_PUBLIC_TODAY_OVERRIDE` | client + server | ❌ (dev/preview만) | `YYYY-MM-DD` 형식. 미설정 또는 잘못된 형식이면 실제 시각으로 fallback. dev/preview = `2026-05-15` 권장. |
| `NEXT_PUBLIC_SITE_URL` | client + server | ✅(prod) | OAuth redirect 베이스 URL. preview/dev는 자동 감지로 대체 가능. |

`src/lib/env.ts`가 위 변수를 한 번 검증·정규화해서 노출. 누락·잘못된 값은
앱 부트스트랩 시 명시적 에러로 빠르게 실패.

## Mocking & Tests

| Test 종류 | 모킹 전략 |
|-----------|-----------|
| `tests/unit/api/*` | `SupabaseClient` mock(fluent builder fake). 각 메서드의 호출 페이로드·반환·에러 매핑을 검증. |
| `tests/components/**` | repository를 `vi.mock('@/lib/api/tasks', ...)`로 모킹. 컴포넌트는 도메인 동작만 검증(기존 회귀 보존). |
| `tests/integration/**` | **모킹 안 함** — dev Supabase 프로젝트에 대해 service role로 테스트 사용자 생성/삭제, 진짜 RLS 검증. |

## 비기능 약속

- repository는 React/DOM에 의존하지 않는다(Provider 계층에서만 호출).
- repository는 환경 변수를 직접 읽지 않는다 — Supabase client를 인자로 받음.
- 컴포넌트는 Supabase SDK를 직접 import하지 않는다(헌법 IV).
- 도메인 모듈(`src/lib/store/*`)은 repository에 의존하지 않는다(역의존 금지).
