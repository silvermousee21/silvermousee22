// Environment-variable loader for demodev Tasks.
//
// Two entry points so callers cannot accidentally pull a server-only secret
// into the browser bundle:
//   - loadPublicEnv(): values safe to read on both server and client
//   - loadServerEnv(): adds SUPABASE_SERVICE_ROLE_KEY; server-only callers
//
// All variables are read on every call so tests can mutate process.env
// between cases (no module-load caching).
//
// Setup steps: specs/003-supabase-vercel-migration/quickstart.md §2.

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(s: string): boolean {
  if (!ISO_DATE_RE.test(s)) return false;
  // Reject impossible dates like 2026-13-01 / 2026-02-30 by round-tripping.
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  return d.toISOString().startsWith(s);
}

export interface PublicEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  /** 'YYYY-MM-DD' or undefined when unset/invalid — Provider must fall back to real now. */
  todayOverride: string | undefined;
  siteUrl: string;
}

export interface ServerEnv extends PublicEnv {
  supabaseServiceRoleKey: string;
}

function readPublic(): PublicEnv {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

  if (!supabaseUrl) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL — see specs/003-supabase-vercel-migration/quickstart.md §2',
    );
  }
  if (!supabaseUrl.startsWith('https://')) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL must start with https://');
  }
  if (!supabaseAnonKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }
  if (!siteUrl) {
    throw new Error('Missing NEXT_PUBLIC_SITE_URL');
  }

  const todayRaw = process.env.NEXT_PUBLIC_TODAY_OVERRIDE;
  const todayOverride = todayRaw && isValidIsoDate(todayRaw) ? todayRaw : undefined;
  if (todayRaw && !todayOverride) {
    // Surface the misconfiguration without crashing — Provider will fall back.
    // eslint-disable-next-line no-console
    console.warn(
      `NEXT_PUBLIC_TODAY_OVERRIDE=${JSON.stringify(todayRaw)} is not a valid YYYY-MM-DD date; using real "now" instead.`,
    );
  }

  return { supabaseUrl, supabaseAnonKey, todayOverride, siteUrl };
}

export function loadPublicEnv(): PublicEnv {
  return readPublic();
}

export function loadServerEnv(): ServerEnv {
  const pub = readPublic();
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseServiceRoleKey) {
    throw new Error(
      'Missing SUPABASE_SERVICE_ROLE_KEY (server-only). Never expose this to the client.',
    );
  }
  return { ...pub, supabaseServiceRoleKey };
}
