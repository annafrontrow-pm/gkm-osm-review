import { describe, expect, it } from 'vitest';
import { readPilotConfig } from './pilotConfig';

describe('Pilot configuration', () => {
  const validEnv = {
    VITE_REVIEW_STORAGE: 'supabase',
    VITE_SUPABASE_URL: 'https://example.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test'
  };

  it('defaults to local storage without configuration', () => {
    expect(readPilotConfig({})).toEqual({ mode: 'local' });
  });

  it('supports explicit local mode', () => {
    expect(readPilotConfig({
      ...validEnv,
      VITE_REVIEW_STORAGE: 'local'
    })).toEqual({ mode: 'local' });
  });

  it('requires explicit activation of shared storage', () => {
    expect(readPilotConfig({
      VITE_SUPABASE_URL: validEnv.VITE_SUPABASE_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY:
        validEnv.VITE_SUPABASE_PUBLISHABLE_KEY
    })).toEqual({ mode: 'local' });
  });

  it('returns configuration for pilot mode', () => {
    expect(readPilotConfig(validEnv)).toEqual({
      mode: 'supabase',
      url: validEnv.VITE_SUPABASE_URL,
      publishableKey: validEnv.VITE_SUPABASE_PUBLISHABLE_KEY
    });
  });

  it.each([
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_PUBLISHABLE_KEY'
  ])('rejects missing configuration: %s', key => {
    expect(() => readPilotConfig({
      ...validEnv,
      [key]: ''
    })).toThrow();
  });

  it('rejects an unknown storage mode', () => {
    expect(() => readPilotConfig({
      VITE_REVIEW_STORAGE: 'unknown'
    })).toThrow();
  });

  it('rejects an invalid database URL', () => {
    expect(() => readPilotConfig({
      ...validEnv,
      VITE_SUPABASE_URL: 'invalid'
    })).toThrow();
  });

  it('rejects an insecure database URL', () => {
    expect(() => readPilotConfig({
      ...validEnv,
      VITE_SUPABASE_URL: 'http://example.supabase.co'
    })).toThrow();
  });

  it('rejects a secret key in frontend configuration', () => {
    expect(() => readPilotConfig({
      ...validEnv,
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test'
    })).toThrow();
  });

  it('rejects keys that are not publishable keys', () => {
    expect(() => readPilotConfig({
      ...validEnv,
      VITE_SUPABASE_PUBLISHABLE_KEY: 'invalid-key'
    })).toThrow();
  });
});
