// Supabase client for Next.js Server Components / Route Handlers.
//
// Uses @supabase/ssr to thread the session through Next.js cookies. Cookie
// writes from a Server Component throw — that is expected per Next.js, and
// we swallow it so reads from Server Components still succeed (middleware
// handles the actual cookie refresh).
//
// Next.js 15: cookies() is async, so this factory is async too.

import { createServerClient as ssrCreateServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { loadPublicEnv } from '../env';

export async function createServerClient() {
  const env = loadPublicEnv();
  const cookieStore = await cookies();
  return ssrCreateServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      get(name: string) {
        return cookieStore.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        try {
          cookieStore.set({ name, value, ...options });
        } catch {
          // Called from a Server Component — cookies are read-only in that
          // context. Middleware refreshes session cookies on every request,
          // so swallowing here is safe.
        }
      },
      remove(name: string, options: CookieOptions) {
        try {
          cookieStore.set({ name, value: '', ...options });
        } catch {
          // see above
        }
      },
    },
  });
}
