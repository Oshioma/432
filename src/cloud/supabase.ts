import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Browser client with the publishable key only. Privileged keys never ship to the browser. */
/** Vercel preview deployments are isolated from production user data: cloud backup is off there. */
export const deployEnv = (import.meta.env.VITE_DEPLOY_ENV as string | undefined) ?? 'local';
export const isPreviewDeploy = deployEnv === 'preview';

export const supabase: SupabaseClient | null =
  url && key && !isPreviewDeploy
    ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit', storageKey: '432studio-auth' } })
    : null;

export const cloudConfigured = !!supabase;
export const AUDIO_BUCKET = 'audio';
