// Supabase client for Next.js middleware (edge runtime).
//
// updateSession() refreshes the auth token on every request and propagates
// cookie changes to both the inbound request (so downstream Server Components
// see the new session in the same hop) and the outbound response (so the
// browser stores the rotated cookies).

import { createServerClient as ssrCreateServerClient, type CookieOptions } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import { loadPublicEnv } from '../env';

export async function updateSession(
  request: NextRequest,
  response: NextResponse,
): Promise<NextResponse> {
  const env = loadPublicEnv();
  const supabase = ssrCreateServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      get(name: string) {
        return request.cookies.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        request.cookies.set({ name, value, ...options });
        response.cookies.set({ name, value, ...options });
      },
      remove(name: string, options: CookieOptions) {
        request.cookies.set({ name, value: '', ...options });
        response.cookies.set({ name, value: '', ...options });
      },
    },
  });
  // Touch the session — this triggers token refresh and cookie rotation
  // through the adapter above. The user payload itself is unused here.
  await supabase.auth.getUser();
  return response;
}
