import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

const getSupabaseAdmin = () => {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      'placeholder-service-key',
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
};

const BUCKET_NAME = 'app-data';
const memoryCache: Record<string, { data: unknown; timestamp: number }> = {};
const CACHE_TTL_MS = 15000; // 15 seconds cache

const isSupabaseConfigured = (): boolean => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  return Boolean(url && !url.includes('placeholder.supabase.co') && key && !key.includes('placeholder'));
};

export interface CloudWriteResult {
  ok: boolean;
  supabaseSynced: boolean;
  localSynced: boolean;
  error?: string;
}

/**
 * Reads a JSON file from Supabase Storage 'app-data' bucket,
 * falling back to local filesystem if offline or during local development.
 */
export async function readCloudJson<T>(
  fileName: string,
  defaultVal: T,
  options?: { bypassCache?: boolean }
): Promise<T> {
  const cached = memoryCache[fileName];
  const now = Date.now();
  if (!options?.bypassCache && cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached.data as T;
  }

  // 1. Try reading from Supabase Storage
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.storage.from(BUCKET_NAME).download(fileName);
      if (!error && data) {
        const text = await data.text();
        const parsed = JSON.parse(text);
        memoryCache[fileName] = { data: parsed, timestamp: now };
        return parsed as T;
      }
    } catch (err) {
      console.warn(`[cloudStorage] Storage download failed for ${fileName}:`, err);
    }
  }

  // 2. Fallback to local filesystem if available
  try {
    const localPath = path.join(process.cwd(), 'data', fileName);
    if (fs.existsSync(localPath)) {
      const text = fs.readFileSync(localPath, 'utf8');
      const parsed = JSON.parse(text || '{}');
      memoryCache[fileName] = { data: parsed, timestamp: now };
      return parsed as T;
    }
  } catch (err) {
    console.warn(`[cloudStorage] Local read fallback failed for ${fileName}:`, err);
  }

  return defaultVal;
}

/**
 * Persists a JSON file and reports exact Supabase + local persistence status.
 */
export async function writeCloudJsonWithStatus<T>(
  fileName: string,
  data: T
): Promise<CloudWriteResult> {
  memoryCache[fileName] = { data, timestamp: Date.now() };
  const jsonStr = JSON.stringify(data, null, 2);

  let supabaseSynced = false;
  let localSynced = false;
  let supabaseErrMsg: string | undefined;
  let localErrMsg: string | undefined;

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const buffer = Buffer.from(jsonStr, 'utf8');
      const { error } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(fileName, buffer, {
          contentType: 'application/json',
          upsert: true,
        });

      if (error) {
        supabaseErrMsg = error.message || String(error);
        console.error(`[cloudStorage] Supabase storage upload error for ${fileName}:`, error);
      } else {
        supabaseSynced = true;
      }
    } catch (err) {
      supabaseErrMsg = err instanceof Error ? err.message : String(err);
      console.error(`[cloudStorage] Supabase storage exception for ${fileName}:`, err);
    }
  }

  try {
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const localPath = path.join(dataDir, fileName);
    fs.writeFileSync(localPath, jsonStr, 'utf8');
    localSynced = true;
  } catch (err) {
    localErrMsg = err instanceof Error ? err.message : String(err);
  }

  const ok = isSupabaseConfigured()
    ? supabaseSynced || (process.env.NODE_ENV !== 'production' && localSynced)
    : localSynced;

  return {
    ok,
    supabaseSynced,
    localSynced,
    error: !ok ? supabaseErrMsg || localErrMsg || 'Failed to persist cloud JSON' : undefined,
  };
}

/**
 * Saves a JSON file to Supabase Storage 'app-data' bucket,
 * and safely attempts local write (ignoring EROFS on read-only serverless platforms like Vercel).
 */
export async function writeCloudJson<T>(fileName: string, data: T): Promise<void> {
  await writeCloudJsonWithStatus(fileName, data);
}
