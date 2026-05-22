import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadPublicEnv, loadServerEnv } from '../../src/lib/env';

const VALID = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-value',
  NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key-value',
  NEXT_PUBLIC_TODAY_OVERRIDE: '2026-05-15',
} as const;

function clearEnv() {
  for (const k of Object.keys(VALID)) delete (process.env as Record<string, string | undefined>)[k];
}

describe('loadPublicEnv', () => {
  const original = process.env;
  beforeEach(() => {
    process.env = { ...original };
    clearEnv();
  });
  afterEach(() => {
    process.env = original;
  });

  it('returns parsed env when all required values are present', () => {
    Object.assign(process.env, VALID);
    const env = loadPublicEnv();
    expect(env.supabaseUrl).toBe('https://example.supabase.co');
    expect(env.supabaseAnonKey).toBe('anon-key-value');
    expect(env.siteUrl).toBe('http://localhost:3000');
    expect(env.todayOverride).toBe('2026-05-15');
  });

  it('throws when NEXT_PUBLIC_SUPABASE_URL is missing', () => {
    Object.assign(process.env, VALID);
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(() => loadPublicEnv()).toThrow(/SUPABASE_URL/);
  });

  it('throws when NEXT_PUBLIC_SUPABASE_URL is not https', () => {
    Object.assign(process.env, VALID, { NEXT_PUBLIC_SUPABASE_URL: 'http://insecure.example.com' });
    expect(() => loadPublicEnv()).toThrow(/https/);
  });

  it('throws when NEXT_PUBLIC_SUPABASE_ANON_KEY is missing', () => {
    Object.assign(process.env, VALID);
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    expect(() => loadPublicEnv()).toThrow(/ANON_KEY/);
  });

  it('throws when NEXT_PUBLIC_SITE_URL is missing', () => {
    Object.assign(process.env, VALID);
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(() => loadPublicEnv()).toThrow(/SITE_URL/);
  });

  it('returns undefined todayOverride when env var is unset', () => {
    Object.assign(process.env, VALID);
    delete process.env.NEXT_PUBLIC_TODAY_OVERRIDE;
    expect(loadPublicEnv().todayOverride).toBeUndefined();
  });

  it('returns undefined todayOverride for invalid formats', () => {
    const baseline = { ...VALID };
    for (const bad of ['2026/05/15', '5월 15일', '20260515', '', '2026-13-01', '2026-02-30']) {
      Object.assign(process.env, baseline, { NEXT_PUBLIC_TODAY_OVERRIDE: bad });
      expect(loadPublicEnv().todayOverride, `for value ${JSON.stringify(bad)}`).toBeUndefined();
    }
  });
});

describe('loadServerEnv', () => {
  const original = process.env;
  beforeEach(() => {
    process.env = { ...original };
    clearEnv();
  });
  afterEach(() => {
    process.env = original;
  });

  it('exposes service role key when present alongside public values', () => {
    Object.assign(process.env, VALID);
    expect(loadServerEnv().supabaseServiceRoleKey).toBe('service-role-key-value');
  });

  it('throws when SUPABASE_SERVICE_ROLE_KEY is missing', () => {
    Object.assign(process.env, VALID);
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(() => loadServerEnv()).toThrow(/SERVICE_ROLE/);
  });

  it('still surfaces public-env errors first (missing URL beats missing service key)', () => {
    Object.assign(process.env, VALID);
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(() => loadServerEnv()).toThrow(/SUPABASE_URL/);
  });
});
