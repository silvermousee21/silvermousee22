// Supabase client for Client Components ("use client").
//
// Module-level singleton — repeated calls return the same instance so we do
// not multiply auth listeners or cookie handlers across the React tree.

import { createBrowserClient as ssrCreateBrowserClient } from '@supabase/ssr';
import { loadPublicEnv } from '../env';

type BrowserClient = ReturnType<typeof ssrCreateBrowserClient>;

let _client: BrowserClient | null = null;

export function createBrowserClient(): BrowserClient {
  if (_client) return _client;
  const env = loadPublicEnv();
  _client = ssrCreateBrowserClient(env.supabaseUrl, env.supabaseAnonKey);
  return _client;
}
