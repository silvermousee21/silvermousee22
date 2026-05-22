// Test-user lifecycle helpers for RLS / auth / seed integration tests.
//
// These talk to a *real* dev Supabase project via the service-role key, so
// they:
//   - require NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in env,
//   - must NEVER be imported from production / app code (server or client),
//   - run only under `npm run test:integration`.
//
// The naming convention test-<uuid>@demodev.test makes it trivial to find &
// purge leaked users from the Supabase dashboard if a test crashes.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function requireEnv(): { url: string; serviceRole: string; anon: string } {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY) {
    throw new Error(
      'Integration tests require NEXT_PUBLIC_SUPABASE_URL, ' +
        'SUPABASE_SERVICE_ROLE_KEY, and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local. ' +
        'See specs/003-supabase-vercel-migration/quickstart.md §2.',
    );
  }
  return { url: SUPABASE_URL, serviceRole: SERVICE_ROLE_KEY, anon: ANON_KEY };
}

// Admin client — bypasses RLS. Use only in test setup/teardown.
export function adminClient(): SupabaseClient {
  const { url, serviceRole } = requireEnv();
  return createClient(url, serviceRole, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// Anon client with a specific user's access token attached. Subject to RLS.
export function userClient(accessToken: string): SupabaseClient {
  const { url, anon } = requireEnv();
  return createClient(url, anon, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  accessToken: string;
}

let counter = 0;
function uniqueEmail(): string {
  counter += 1;
  return `test-${Date.now()}-${counter}-${Math.random().toString(36).slice(2, 8)}@demodev.test`;
}

// Create a confirmed user (email_confirm: true skips the confirmation email
// loop, which is appropriate for an isolated test project).
export async function createTestUser(): Promise<TestUser> {
  const admin = adminClient();
  const email = uniqueEmail();
  const password = `Test-${Math.random().toString(36).slice(2, 10)}!Aa1`;

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createErr || !created.user) {
    throw new Error(`createTestUser failed: ${createErr?.message ?? 'no user returned'}`);
  }

  // Acquire an access token via a normal password sign-in (so the token
  // carries the user's auth.uid() for RLS purposes — admin tokens do not).
  const { url, anon } = requireEnv();
  const anonForLogin = createClient(url, anon, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: signed, error: signErr } = await anonForLogin.auth.signInWithPassword({
    email,
    password,
  });
  if (signErr || !signed.session) {
    await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
    throw new Error(`sign-in for new test user failed: ${signErr?.message ?? 'no session'}`);
  }

  return {
    id: created.user.id,
    email,
    password,
    accessToken: signed.session.access_token,
  };
}

export async function deleteTestUser(userId: string): Promise<void> {
  const admin = adminClient();
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    // Tests should be tolerant of teardown failures (don't mask the real
    // assertion failure) but surface them via console.
    console.warn(`deleteTestUser(${userId}) failed: ${error.message}`);
  }
}

// Convenience: create N users, return them in an array. Each test that needs
// isolation between users should call this, then deleteTestUser in afterAll.
export async function createTestUsers(n: number): Promise<TestUser[]> {
  const users: TestUser[] = [];
  for (let i = 0; i < n; i += 1) {
    users.push(await createTestUser());
  }
  return users;
}

export async function deleteTestUsers(users: TestUser[]): Promise<void> {
  for (const u of users) {
    await deleteTestUser(u.id);
  }
}
