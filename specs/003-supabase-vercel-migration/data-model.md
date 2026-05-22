# Phase 1 Data Model: demodev Tasks 풀스택 전환

**Date**: 2026-05-22 | **Plan**: [plan.md](./plan.md) | **Spec**: [spec.md](./spec.md)

모든 사용자 데이터는 Supabase Postgres에 저장된다. 카테고리·우선순위·뷰는
여전히 클라이언트 상수(YAGNI — 4·5종 고정, 변경 없음). 시드는 DB 트리거로
신규 사용자에게 1회 한정. RLS는 모든 도메인 테이블에 활성화된다. 정식 SQL은
[contracts/db-schema.sql](./contracts/db-schema.sql) 참조.

---

## Entity: AuthUser (Supabase 관리)

- `auth.users` 테이블은 Supabase가 관리. 본 feature는 스키마를 손대지 않음.
- 식별자: `id uuid PRIMARY KEY`(이하 본 문서에서 `user_id`).
- 본 feature가 사용하는 메타데이터:
  - `email text` — 가입 식별자(Email+Password 경로).
  - `raw_user_meta_data jsonb` — `theme: 'light' | 'dark'` 영속화 위치(또는
    `profiles` 테이블로 분리 가능 — 본 feature는 단순화를 위해 메타데이터).
  - `provider text` — 'email' | 'google' | 'github' (OAuth 식별).

## Entity: Task

| Column | Type | 제약 / 규칙 |
|--------|------|-------------|
| `id` | `uuid` | PK. DB가 `gen_random_uuid()`로 생성. 클라이언트는 ID를 만들지 않음 — spec 001/contracts와 정합(reducer는 액션 페이로드의 id를 받음). |
| `user_id` | `uuid` | NOT NULL, FK→`auth.users(id) ON DELETE CASCADE`. **RLS의 격리 키**. |
| `title` | `text` | NOT NULL, `CHECK (length(btrim(title)) > 0)` — 공백만 거부(spec 001 FR-011). |
| `due` | `date` | NULLABLE. `''`(빈 문자열) 대신 `NULL`로 정규화. 날짜 기반 뷰는 NULL을 자동 제외. |
| `priority` | `text` | NOT NULL DEFAULT `'none'`, `CHECK (priority IN ('high','med','low','none'))`. |
| `category` | `text` | NOT NULL DEFAULT `'dev'`, `CHECK (category IN ('design','dev','meeting','plan','personal'))`. |
| `starred` | `boolean` | NOT NULL DEFAULT `false`. |
| `done` | `boolean` | NOT NULL DEFAULT `false`. |
| `notes` | `text` | NOT NULL DEFAULT `''`. |
| `position` | `integer` | NOT NULL DEFAULT `0`. 정렬 안정성용(메인 리스트는 신규가 위, 향후 드래그·정렬 확장 시 활용). |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()`. |
| `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()`. 업데이트 트리거가 자동 갱신. |

**Indexes**:
- `(user_id, done, due)` — 뷰별 필터(받은편지함/오늘/예정/지연/완료)에서 hot path.
- `(user_id, category, done)` — 카테고리 필터.
- `(user_id, created_at DESC)` — 신규순 정렬.

**Relationships**: `user_id` → `auth.users`(다대일), `subs` → `subtasks`(일대다,
소유, ON DELETE CASCADE).

**State transitions**: spec 001과 동일. 추가로 `updated_at`이 트리거로 갱신.

## Entity: Subtask

| Column | Type | 제약 / 규칙 |
|--------|------|-------------|
| `id` | `uuid` | PK. DB 생성. |
| `task_id` | `uuid` | NOT NULL, FK→`tasks(id) ON DELETE CASCADE`. RLS는 부모 `tasks.user_id`를 통해 자동 격리. |
| `text` | `text` | NOT NULL, `CHECK (length(btrim(text)) > 0)`. |
| `done` | `boolean` | NOT NULL DEFAULT `false`. |
| `position` | `integer` | NOT NULL DEFAULT `0`. 표시 순서. |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()`. |

**Indexes**: `(task_id, position)` — 부모별 정렬.

**Relationships**: 부모 Task에 소유, 부모 삭제 시 함께 삭제.

## Entity: UserSeedStatus (멱등 시드 추적)

| Column | Type | 제약 / 규칙 |
|--------|------|-------------|
| `user_id` | `uuid` | PRIMARY KEY, FK→`auth.users(id) ON DELETE CASCADE`. |
| `seeded_at` | `timestamptz` | NOT NULL DEFAULT `now()`. |

본 테이블은 사용자 가시 데이터가 아니라 *시드 멱등성*을 위한 시스템 메타.
RLS는 활성화하되 SELECT만 본인 행 가능, INSERT/UPDATE/DELETE는 일반 사용자가
직접 할 수 없도록 정책 미부여(트리거의 SECURITY DEFINER만 작성).

## Constants (클라이언트 상수 — 테이블화 안 함)

| 종류 | 값 | 위치 |
|------|----|------|
| Categories | `design`, `dev`, `meeting`, `plan`, `personal` | `src/lib/store/sample-data.ts` (변경 없음) |
| Priorities | `high`, `med`, `low`, `none` | 동상 |
| Views | `inbox`, `today`, `upcoming`, `overdue`, `done` | 동상 |
| Sample seed | `SAMPLE_TASKS` 14건 + 해당 subtasks | 동상 — 단, **시드 SQL은 DB 트리거가 같은 값으로 INSERT**(코드와 SQL이 따로 정의되지만 의미상 동일). 향후 동기화는 빌드 스크립트로 자동화 가능(현재 OOS). |

> **주의**: SAMPLE_TASKS의 결정론적 값(제목·due·priority·category·서브태스크)
> 은 spec 001과 동일. 시드 SQL은 이 값을 한 번 박아 두고 변경되지 않는다.
> 디자인 fidelity 차원에서 변경이 필요하면 별도 마이그레이션.

## RLS Policies (요약 — 정식 SQL은 contracts/db-schema.sql)

| Table | Policy | Definition |
|-------|--------|------------|
| `tasks` | SELECT | `USING (auth.uid() = user_id)` |
| `tasks` | INSERT | `WITH CHECK (auth.uid() = user_id)` |
| `tasks` | UPDATE | `USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)` |
| `tasks` | DELETE | `USING (auth.uid() = user_id)` |
| `subtasks` | SELECT/INSERT/UPDATE/DELETE | `USING/WITH CHECK (EXISTS (SELECT 1 FROM tasks WHERE tasks.id = subtasks.task_id AND tasks.user_id = auth.uid()))` |
| `user_seed_status` | SELECT | `USING (auth.uid() = user_id)` (본인 행만 조회) |

> RLS는 PostgREST·Supabase SDK가 자동 적용. 익명 키로 접근하면 모든 정책이
> match하지 않아 0행 반환. service_role 키만이 RLS를 우회(서버 전용, 시드
> 트리거 외 사용 금지).

## Trigger: 신규 가입자 시드 (handle_new_user_seed)

`auth.users`에 INSERT 발생 시 자동 호출되는 PL/pgSQL 함수.

- **SECURITY DEFINER** + 명시 `search_path` — RLS를 우회해 정확한 user_id로
  안전 삽입.
- 멱등: `user_seed_status` 행이 이미 있으면 즉시 RETURN(no-op).
- 동작:
  1. `INSERT INTO public.tasks (user_id, title, due, priority, category, ...) SELECT ...` 14건.
  2. 각 task에 매핑된 subtasks를 `INSERT INTO public.subtasks (...) SELECT ...`.
  3. `INSERT INTO public.user_seed_status(user_id) VALUES (NEW.id);`
- 실패 시 `EXCEPTION WHEN OTHERS`로 잡고 로그만 — 사용자 가입 자체는 실패시키지
  않음(spec FR-016).

정식 함수 본문은 [contracts/db-schema.sql](./contracts/db-schema.sql) 참조.

## Trigger: updated_at 자동 갱신

`tasks` 테이블 BEFORE UPDATE 트리거 — `NEW.updated_at = now()` 설정. UI는
이 값을 사용하지 않더라도 운영·디버깅에 유용.

## Persisted Shape — 정리

| 위치 | Key | Value |
|------|-----|-------|
| Postgres `public.tasks` | (행) | Task per row, RLS로 격리 |
| Postgres `public.subtasks` | (행) | Subtask per row, 부모 통해 격리 |
| Postgres `public.user_seed_status` | (행) | 사용자별 시드 여부 |
| Supabase Auth `raw_user_meta_data` | `theme` | `'light'` 또는 `'dark'` |
| 브라우저 cookie | Supabase 세션 | httpOnly + sameSite |
| localStorage | (사용 안 함) | 옛 데이터가 남아 있어도 무시 |

## Derived (계산값 — 클라이언트, 변경 없음)

spec 001과 동일. `filterTasks`/`groupTasks`/`viewCount`/`catCount`/`relDay` 등
순수 함수는 그대로. 차이점은 단 하나: 이 함수들이 `todayKey: string`을 인자로
받도록 시그니처 보강(헌법 VI 유지).

## 통계 화면 데이터 (변경 없음)

`src/lib/stats-data.ts`의 고정 합성값 그대로. 사용자 live 데이터 반영 없음
(spec 001 + 003 정책 동일).
