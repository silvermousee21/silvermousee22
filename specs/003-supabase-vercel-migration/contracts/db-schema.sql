-- ============================================================================
-- demodev Tasks — DB Schema (Supabase Postgres)
-- Plan: ../plan.md  |  Data Model: ../data-model.md  |  Date: 2026-05-22
--
-- 본 파일은 Supabase 마이그레이션(`supabase/migrations/*.sql`)의 정식 원본이다.
-- 모든 사용자 데이터는 RLS로 격리되며, 시드는 DB 트리거(SECURITY DEFINER)로
-- 신규 가입자에게 1회만 적용된다.
--
-- 적용 순서:
--   1) extensions
--   2) tables + indexes
--   3) updated_at trigger
--   4) RLS enable + policies
--   5) user_seed_status + seed function + auth.users trigger
-- ============================================================================

-- 1) extensions ---------------------------------------------------------------

create extension if not exists "pgcrypto";  -- gen_random_uuid()

-- 2) tables + indexes ---------------------------------------------------------

create table if not exists public.tasks (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null references auth.users(id) on delete cascade,
  title       text        not null check (length(btrim(title)) > 0),
  due         date        null,
  priority    text        not null default 'none'
                          check (priority in ('high','med','low','none')),
  category    text        not null default 'dev'
                          check (category in ('design','dev','meeting','plan','personal')),
  starred     boolean     not null default false,
  done        boolean     not null default false,
  notes       text        not null default '',
  position    integer     not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists tasks_user_done_due_idx
  on public.tasks (user_id, done, due);
create index if not exists tasks_user_category_done_idx
  on public.tasks (user_id, category, done);
create index if not exists tasks_user_created_idx
  on public.tasks (user_id, created_at desc);

create table if not exists public.subtasks (
  id          uuid        primary key default gen_random_uuid(),
  task_id     uuid        not null references public.tasks(id) on delete cascade,
  text        text        not null check (length(btrim(text)) > 0),
  done        boolean     not null default false,
  position    integer     not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists subtasks_task_position_idx
  on public.subtasks (task_id, position);

-- 3) updated_at trigger -------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at
  before update on public.tasks
  for each row
  execute function public.set_updated_at();

-- 4) RLS enable + policies ----------------------------------------------------

alter table public.tasks    enable row level security;
alter table public.subtasks enable row level security;

-- tasks: 본인 행만 read/write
drop policy if exists tasks_select_own on public.tasks;
create policy tasks_select_own on public.tasks
  for select using (auth.uid() = user_id);

drop policy if exists tasks_insert_own on public.tasks;
create policy tasks_insert_own on public.tasks
  for insert with check (auth.uid() = user_id);

drop policy if exists tasks_update_own on public.tasks;
create policy tasks_update_own on public.tasks
  for update using (auth.uid() = user_id)
              with check (auth.uid() = user_id);

drop policy if exists tasks_delete_own on public.tasks;
create policy tasks_delete_own on public.tasks
  for delete using (auth.uid() = user_id);

-- subtasks: 부모 task를 통한 격리
drop policy if exists subtasks_select_own on public.subtasks;
create policy subtasks_select_own on public.subtasks
  for select using (
    exists (
      select 1 from public.tasks t
       where t.id = subtasks.task_id
         and t.user_id = auth.uid()
    )
  );

drop policy if exists subtasks_insert_own on public.subtasks;
create policy subtasks_insert_own on public.subtasks
  for insert with check (
    exists (
      select 1 from public.tasks t
       where t.id = subtasks.task_id
         and t.user_id = auth.uid()
    )
  );

drop policy if exists subtasks_update_own on public.subtasks;
create policy subtasks_update_own on public.subtasks
  for update using (
    exists (
      select 1 from public.tasks t
       where t.id = subtasks.task_id
         and t.user_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.tasks t
       where t.id = subtasks.task_id
         and t.user_id = auth.uid()
    )
  );

drop policy if exists subtasks_delete_own on public.subtasks;
create policy subtasks_delete_own on public.subtasks
  for delete using (
    exists (
      select 1 from public.tasks t
       where t.id = subtasks.task_id
         and t.user_id = auth.uid()
    )
  );

-- 5) user_seed_status + seed function + auth.users trigger -------------------

create table if not exists public.user_seed_status (
  user_id    uuid        primary key references auth.users(id) on delete cascade,
  seeded_at  timestamptz not null default now()
);

alter table public.user_seed_status enable row level security;

drop policy if exists seed_status_select_own on public.user_seed_status;
create policy seed_status_select_own on public.user_seed_status
  for select using (auth.uid() = user_id);
-- INSERT/UPDATE/DELETE 정책 미부여 → 일반 사용자 직접 접근 불가.
-- 트리거의 SECURITY DEFINER만 작성 권한 보유.

create or replace function public.handle_new_user_seed()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_t1_id uuid; v_t2_id uuid; v_t3_id uuid; v_t4_id uuid; v_t5_id uuid;
  v_t6_id uuid; v_t7_id uuid; v_t8_id uuid; v_t9_id uuid; v_t10_id uuid;
  v_t11_id uuid; v_t12_id uuid; v_t13_id uuid; v_t14_id uuid;
begin
  -- 멱등: 이미 시드된 사용자는 즉시 종료.
  if exists (select 1 from public.user_seed_status where user_id = new.id) then
    return new;
  end if;

  -- SAMPLE_TASKS 14건. 값은 src/lib/store/sample-data.ts와 의미적으로 동일.
  -- 본 마이그레이션이 단일 진실원이 되므로 향후 SAMPLE_TASKS 변경 시 이 SQL도
  -- 동반 갱신해야 한다(코드/SQL 동기화는 별도 빌드 스크립트로 자동화 가능).
  --
  -- 형식 예시(상세 14건은 implement 시 SAMPLE_TASKS 그대로 매핑):
  --
  -- insert into public.tasks (user_id, title, due, priority, category, starred, done, notes, position)
  -- values (new.id, '디자인 시스템 토큰 정리', '2026-05-15', 'high', 'design', true, false, '', 100)
  -- returning id into v_t1_id;
  --
  -- insert into public.subtasks (task_id, text, done, position)
  -- values (v_t1_id, '색상 토큰 OKLCH 변환', false, 10),
  --        (v_t1_id, '다크 모드 미러 확인', true, 20);
  --
  -- ... (T2~T14 동일 패턴)

  insert into public.user_seed_status(user_id) values (new.id);
  return new;

exception when others then
  -- 시드 실패가 사용자 가입 자체를 막아서는 안 됨(spec FR-016).
  -- 실패 사실만 로그(NOTICE)로 남기고 user_seed_status에는 기록하지 않아,
  -- 운영자가 수동 재시드 가능.
  raise notice 'seed failed for %: %', new.id, sqlerrm;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_seed on auth.users;
create trigger on_auth_user_created_seed
  after insert on auth.users
  for each row
  execute function public.handle_new_user_seed();

-- ============================================================================
-- End of schema. RLS·시드·인덱스 모두 본 파일이 단일 원본이며,
-- contracts/auth.md 의 인증 흐름과 함께 본 feature의 정식 계약을 이룬다.
-- ============================================================================
