# Contract: Authentication & Route Protection

**Date**: 2026-05-22 | **Plan**: [../plan.md](../plan.md)

본 문서는 인증 흐름과 라우트 보호의 *행동 계약*을 정의한다. 구현은 `src/lib/
supabase/{server,client,middleware}.ts` 및 `src/lib/api/auth.ts`,
`src/app/(protected)/layout.tsx`, `src/middleware.ts`에서 이뤄진다. 모든 동작
은 `tests/integration/auth-flow.test.ts`와 컴포넌트 테스트에서 검증된다.

---

## Routes

| Path | Group | 인증 요구 | 동작 |
|------|-------|-----------|------|
| `/` | `(public)` | 없음 | 로그인 화면(LoginScreen). 이미 로그인된 사용자가 진입하면 `/main`으로 자동 리다이렉트. |
| `/auth/callback` | (root) | 없음 | OAuth provider 콜백. `?code=...` 쿼리를 `exchangeCodeForSession`으로 교환 → `/main`으로 리다이렉트. 실패 시 `/?auth_error=...`. |
| `/main` | `(protected)` | 있음 | 미인증 → `/`로 리다이렉트. 인증 → 서버에서 tasks fetch 후 hydrate. |
| `/calendar` | `(protected)` | 있음 | 동상. |
| `/stats` | `(protected)` | 있음 | 동상. 데이터는 클라이언트 합성값이지만 화면 자체는 인증 필요. |

라우트 그룹 분리로 `(protected)/layout.tsx`가 단일 가드 지점이 된다.

## Client Surface — `src/lib/api/auth.ts`

```ts
export interface AuthApi {
  signUpWithPassword(email: string, password: string): Promise<void>;
  signInWithPassword(email: string, password: string, persistSession: boolean): Promise<void>;
  signInWithOAuth(provider: 'google' | 'github'): Promise<void>;  // 리다이렉트 발생
  signOut(): Promise<void>;
  getSession(): Promise<{ user: { id: string; email: string | null; metadata: Record<string, unknown> } } | null>;
  onSessionChange(cb: (session: SessionLike | null) => void): () => void;  // unsubscribe
}
```

| Method | 행동 계약 |
|--------|-----------|
| `signUpWithPassword` | Supabase `signUp({ email, password })` 호출. 성공 후 자동 로그인. 시드 트리거가 서버에서 실행됨(클라이언트는 시드 호출 안 함). |
| `signInWithPassword` | `signInWithPassword({ email, password })` 호출. `persistSession=false`면 브라우저 종료 시 만료되도록 처리(spec 001 FR-040 "로그인 상태 유지" 매핑). 실패 시 throw — UI는 인라인 오류로 표시. |
| `signInWithOAuth` | `signInWithOAuth({ provider, options: { redirectTo: '<origin>/auth/callback' } })`. 브라우저가 provider로 이동. 콜백 라우트가 세션 교환. |
| `signOut` | `signOut()` 호출 후 세션 쿠키 삭제. 호출 후 보호 라우트는 즉시 미인증. |
| `getSession` | 현재 세션의 minimal 사용자 정보 반환. **서버에서는 server client로, 클라이언트에서는 browser client로** 동일 시그니처. |
| `onSessionChange` | `onAuthStateChange` 구독. AuthProvider가 호출해 컨텍스트 갱신. |

## Server-Side Guard — `(protected)/layout.tsx`

```ts
// pseudocode
const supabase = createServerClient(...);  // @supabase/ssr
const { data: { user } } = await supabase.auth.getUser();
if (!user) redirect("/");
return <ProtectedShell user={user}>{children}</ProtectedShell>;
```

계약:
- **데이터가 한 프레임도 노출되지 않음** — `redirect`는 서버에서 즉시
  302/307 응답을 반환하므로 페이지가 렌더되지 않는다(spec SC-009).
- 자식 페이지(`main/page.tsx` 등)는 `user`를 prop으로 받거나, 동일 server
  client로 추가 fetch 가능. **prop 전달 권장**(중복 fetch 회피).

## Middleware — `src/middleware.ts`

```ts
export const config = {
  matcher: [
    // 정적 자산 제외
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
```

역할:
1. 토큰 갱신(`supabase.auth.getUser()` 호출이 만료 토큰을 자동 refresh, 쿠키
   업데이트).
2. 보조 가드(서버 layout 가드가 일차이지만, 빠른 redirect로 SSR cost 절약).
3. `/auth/callback`은 통과시키되 보호 라우트 쿠키 동기화는 동일하게 처리.

## OAuth Callback — `src/app/auth/callback/route.ts`

```ts
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  if (!code) return Response.redirect('/?auth_error=missing_code');
  const supabase = createServerClient(...);
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return Response.redirect(`/?auth_error=${encodeURIComponent(error.message)}`);
  return Response.redirect('/main');
}
```

계약: 콜백은 멱등이 아니며 동일 code 재사용은 실패한다(Supabase 정책). 사용자
새로고침으로 인한 중복 호출은 단순히 `/?auth_error=...`로 떨어지고 사용자에게
다시 로그인을 안내.

## "Remember me" — Session Persistence

| UI 상태 | Supabase 옵션 |
|---------|----------------|
| 체크박스 ON | 표준 영속 세션 — 브라우저 재시작 후에도 로그인 유지(쿠키 만료 = Supabase 기본). |
| 체크박스 OFF | 세션 쿠키를 `max-age` 없이 발급(또는 동등 처리)해 브라우저 종료 시 만료. |

구체 구현은 `@supabase/ssr`의 쿠키 옵션을 통해 처리. 본 feature에서 세션 쿠키
정책을 *명시적으로 설정*해 두 경로 모두 작동.

## Error Surface

- `signUp` 실패(이미 존재하는 이메일·약한 비밀번호 등): `auth.users` insert가
  거부됨 → 시드 트리거도 실행 안 됨 → 정합 상태 유지.
- `signInWithPassword` 실패: throw → LoginScreen이 인라인 오류 표시.
- OAuth 실패: 콜백 라우트가 `/?auth_error=...` 쿼리로 LoginScreen에 전달 →
  인라인 표시.
- 세션 만료 중 mutation 시도: repository가 `401`을 받음 → 인터셉터가 사용자를
  `/`로 보내고 토스트로 "세션이 만료되어 다시 로그인해주세요" 안내.

## Cross-Cutting

- 모든 인증 호출은 `try/catch`로 감싸 컴포넌트가 사용자 피드백을 제공.
- 자격 증명은 **서버에 도달**하기 전 클라이언트 검증(이메일 형식·비밀번호
  최소 8자) — 단순한 가드, 본 feature 범위.
- 비밀번호 재설정·이메일 변경·MFA는 OOS.
