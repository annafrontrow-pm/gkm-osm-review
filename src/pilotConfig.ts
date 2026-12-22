export type PilotConfig =
  | { mode: 'local' }
  | {
      mode: 'supabase';
      url: string;
      publishableKey: string;
    };

export function readPilotConfig(
  env: Record<string, unknown>
): PilotConfig {
  const mode = env.VITE_REVIEW_STORAGE ?? 'local';

  if (mode === 'local') {
    return { mode: 'local' };
  }

  if (mode !== 'supabase') {
    throw new Error('Ogiltigt lagringsläge.');
  }

  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;

  if (typeof url !== 'string' || !url.trim()) {
    throw new Error('Supabase URL saknas.');
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error('Ogiltig Supabase URL.');
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash ||
    parsedUrl.pathname !== '/'
  ) {
    throw new Error('Ogiltig Supabase URL.');
  }

  if (
    typeof key !== 'string' ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
  ) {
    throw new Error('En publik Supabase-nyckel krävs.');
  }

  return {
    mode: 'supabase',
    url: parsedUrl.origin,
    publishableKey: key
  };
}
