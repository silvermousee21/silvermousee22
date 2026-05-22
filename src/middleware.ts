// Next.js middleware — runs on every matched request to keep the Supabase
// session cookies rotated. Route protection itself lives in
// src/app/(protected)/layout.tsx (the server-side guard); this middleware
// just ensures the layout sees a fresh session.

import { type NextRequest, NextResponse } from 'next/server';
import { updateSession } from './lib/supabase/middleware';

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const response = NextResponse.next({ request: { headers: request.headers } });
  // Dev guard: until Supabase env is configured (pre-T007), skip session
  // refresh and pass the request through. In production these variables are
  // mandatory, so this short-circuit only fires in early local development.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return response;
  }
  return updateSession(request, response);
}

export const config = {
  matcher: [
    // Match everything except Next.js internals and static assets.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
