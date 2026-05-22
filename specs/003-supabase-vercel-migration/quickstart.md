# Quickstart: demodev Tasks 풀스택 전환 (Supabase + Vercel)

**Date**: 2026-05-22 | **Plan**: [plan.md](./plan.md)

본 문서는 *개발자*가 본 feature(`003-supabase-vercel-migration`)를 로컬에서
완전히 실행 가능한 상태로 만들고, 인증·격리·시드·환경 분기·게이트가 모두
의도대로 동작함을 *수동으로* 검증하는 체크리스트다. CI/배포 자동화는 별도
운영 문서로.

---

## 0. 전제

- Node.js 20+
- npm 10+
- Supabase 계정(무료 가능) — 두 개의 프로젝트(`demodev-tasks-dev`,
  `demodev-tasks-prod`) 생성 권한
- Vercel 계정(무료 가능) — 본 저장소 import 권한
- Google·GitHub OAuth 앱 등록 권한(소셜 로그인 검증용)
- `001`/`002` feature 코드가 작업 트리에 적용된 상태

---

## 1. Supabase 프로젝트 생성

1. supabase.com 대시보드 → **New project**: `demodev-tasks-dev`(region 자유,
   Database password 메모).
2. Project Settings → API → 다음 두 값 메모:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. Settings → API → `service_role` 키 메모 →
   `SUPABASE_SERVICE_ROLE_KEY`(server only, 절대 commit 금지).
4. Authentication → Providers:
   - **Email**: 활성. "Confirm email"은 *off*(빠른 가입 검증 목적, prod에선 정책 검토).
   - **Google**: 활성 → OAuth credentials 입력. Authorized redirect URLs에
     `<NEXT_PUBLIC_SITE_URL>/auth/callback` 추가.
   - **GitHub**: 동상.
5. SQL Editor → `specs/003-supabase-vercel-migration/contracts/db-schema.sql`
   전체 실행 → 테이블·인덱스·트리거·RLS 정책 생성 확인.
6. 동일 절차로 `demodev-tasks-prod` 프로젝트 1개 더 생성(prod 배포 직전에
   해도 됨).

---

## 2. 로컬 환경 변수

저장소 루트에 `.env.local` 생성(이미 `.env.local.example` 제공):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<dev-project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<dev-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<dev-service-role-key>     # 절대 클라이언트 노출 금지
NEXT_PUBLIC_TODAY_OVERRIDE=2026-05-15                 # 로컬에서 결정론 유지
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

`.env.local`은 `.gitignore`에 이미 포함(없으면 추가). `.env.local.example`은
빈 값으로 commit해 다음 작업자가 복사해 쓸 수 있게 한다.

---

## 3. 의존성 설치 + 실행

```bash
npm install              # 신규 deps: @supabase/supabase-js, @supabase/ssr
npm run dev              # http://localhost:3000
```

`/`(로그인 화면)이 표시되어야 한다. 디자인(좌측 다크 히어로 + 우측 폼)이
spec 001과 동일해야 한다.

---

## 4. 수동 검증 시나리오

### Scenario A — 가입 + 시드

1. `/`에서 이메일/비밀번호로 신규 가입.
2. 가입 직후 `/main`으로 이동.
3. **SAMPLE_TASKS 14건이 자기 user_id로 보임**(시드 트리거 정상).
4. Supabase Dashboard → Table editor → `tasks`: `user_id`가 새 사용자의
   id이고 14행 존재.
5. `user_seed_status`: 새 사용자의 행 1건.

### Scenario B — RLS 격리 (사용자 A vs B)

1. 새 시크릿 창에서 다른 이메일로 가입(사용자 B).
2. B의 `/main`에서도 자기 14건이 보이고 **A의 task는 절대 보이지 않음**.
3. 브라우저 dev tools에서 B의 세션으로 직접 fetch:
   ```js
   fetch(`${SUPABASE_URL}/rest/v1/tasks?select=*`, {
     headers: { apikey: ANON, Authorization: `Bearer ${B_ACCESS_TOKEN}` }
   }).then(r => r.json()).then(console.log);
   ```
   결과 배열에 A의 행이 한 건도 없음(RLS 정상).
4. A의 task id를 알아낸 채 B 토큰으로 UPDATE 시도 → 0행 변경(거부).

### Scenario C — 다중 디바이스 일관성

1. 동일 계정으로 일반 창 + 시크릿 창에서 로그인.
2. 일반 창에서 할 일 1건 추가.
3. 시크릿 창에서 새로고침 → 새 할 일 보임.
4. 시크릿 창 dev tools → `localStorage.clear()` → 새로고침 → 데이터 그대로 복원.

### Scenario D — 보호 라우트

1. 로그아웃.
2. URL bar에 `/main` 직접 입력.
3. 즉시 `/`로 리다이렉트, 그 사이에 데이터가 한 프레임도 보이지 않음.
4. Network 탭에서 보호 라우트 HTML 응답에 사용자 데이터가 포함되지 않음 확인.

### Scenario E — OAuth (Google · GitHub)

1. `/`에서 Google 버튼 클릭.
2. provider 동의 화면 → 콜백 `/auth/callback` → `/main` 도착.
3. 같은 계정으로 다시 로그인하면 동일 task 목록.
4. GitHub로 동일 검증.

### Scenario F — TODAY 환경 분기

1. `.env.local`에 `NEXT_PUBLIC_TODAY_OVERRIDE=2026-05-15` 설정 상태에서
   `/main` → "오늘" 뷰 마감 판정·상대 날짜가 5/15 기준.
2. `.env.local`에서 그 줄을 주석 처리 후 `npm run dev` 재시작 → "오늘"이
   실제 현재 날짜 기준으로 동작.
3. `npm run audit:purity` → 위반 0건 (도메인 모듈은 여전히 ambient 시점
   호출 0).

### Scenario G — 게이트

```bash
npm run gate:all
# = test + typecheck + build + audit:purity (모두 그린)
```

- `tests/components/**`(기존) 모두 그린(회귀 0).
- `tests/unit/api/**`(신규) 그린.
- `tests/integration/**`은 별도 명령:
  ```bash
  npm run test:integration   # dev Supabase 대상, 테스트 사용자 자동 생성/정리
  ```

### Scenario H — 디자인 회귀

1. 4개 화면(/, /main, /calendar, /stats) × 라이트·다크 토글 = 8개 상태.
2. 핸드오프 번들과 시각적으로 일치(spec 001 SC-004 유지).
3. 키보드만으로 할 일 추가·완료·서브태스크 추가 가능(spec 001 SC-006 유지).

---

## 5. 헌법 v2.0.0 개정 검증

본 feature implement 마지막에 `.specify/memory/constitution.md`가 v2.0.0으로
갱신되어야 한다.

체크:
- 원칙 III가 "Single Backend (Supabase only)"로 재정의됨.
- Technology Constraints가 Supabase·Vercel 사실에 맞게 갱신됨.
- 원칙 I/II/IV/V/VI는 그대로.
- Sync Impact Report에 spec 001/002의 Constitution Check 표 갱신 follow-up
  TODO가 명시됨.
- `/speckit-analyze` 재실행 시 CRITICAL finding 0건.

---

## 6. Vercel 배포

1. Vercel → Import Git Repository → 본 저장소 선택.
2. Environment Variables 매트릭스 설정:
   - **Development**: dev Supabase URL/Key + `NEXT_PUBLIC_TODAY_OVERRIDE=2026-05-15`.
   - **Preview**: 동일하게 dev Supabase + `NEXT_PUBLIC_TODAY_OVERRIDE=2026-05-15`.
   - **Production**: prod Supabase URL/Key, `NEXT_PUBLIC_TODAY_OVERRIDE`는
     비워둠(또는 미설정). `NEXT_PUBLIC_SITE_URL=https://<prod-domain>`.
   - `SUPABASE_SERVICE_ROLE_KEY`는 Sensitive 토글 활성, 모든 환경에 각자 값.
3. Deploy.
4. preview URL에서 Scenario A~H 통과 확인.
5. prod URL에서 "오늘"이 실제 시각으로 동작 확인(Scenario F의 prod 경로).
6. Supabase prod 프로젝트의 RLS·트리거가 dev와 동일하게 적용되어 있는지
   재확인(dev/prod schema drift 방지).

---

## 7. 트러블슈팅

| 증상 | 점검 |
|------|------|
| `/main` 진입 즉시 `/`로 튐 | 세션 쿠키 발급 실패. 브라우저 dev tools → Cookies에 `sb-*` 쿠키 확인. Supabase URL/Key 환경 변수 일치 확인. |
| 가입은 되는데 SAMPLE 14건이 안 보임 | 트리거 미적용. SQL Editor에서 `select * from public.user_seed_status where user_id = '<new-user-id>';` 행 존재 여부 확인. 없으면 `db-schema.sql` 재실행. |
| Google/GitHub OAuth 콜백 실패 | provider 콘솔의 Authorized redirect URLs와 Supabase Dashboard의 콜백 URL, `NEXT_PUBLIC_SITE_URL`이 모두 일치하는지. |
| 다른 사용자의 데이터가 보임 | RLS 정책이 비활성. Dashboard → Table editor → tasks → Policies 탭에서 4개 정책 + RLS enabled 확인. |
| "오늘"이 실제 시각이 아님(prod) | Vercel production env에 `NEXT_PUBLIC_TODAY_OVERRIDE`가 남아 있는지. 비우거나 삭제 후 재배포. |
| `npm run audit:purity` 실패 | 도메인 모듈(`src/lib/store/*`)에 무심코 `Date.now`/`Math.random`/`new Date()`/`localStorage`가 들어갔는지. 호출을 Provider/repository로 이전. |

---

## 8. 다음 단계 (본 feature 완료 후)

- 003 implement 후 `/speckit-analyze`를 다시 실행해 CRITICAL 0건 확인.
- 002 plan/implement가 아직이라면 그쪽도 진행해 `audit:purity` / `gate:all`을
  실제로 갖춰 003의 회귀 방어선을 완성.
- 향후 feature 후보: Supabase Realtime 동기화(004), optimistic UI, 통계
  사용자별 live 집계(005), 모바일 반응형, i18n.
