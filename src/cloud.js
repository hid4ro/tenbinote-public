import {createClient} from '@supabase/supabase-js';
import {isDemo} from './mode.js';

const url = import.meta.env?.VITE_SUPABASE_URL;
const key = import.meta.env?.VITE_SUPABASE_ANON_KEY;
export const isCloudConfigured = Boolean(!isDemo && url && key);
export const supabase = isCloudConfigured ? createClient(url, key, {
  auth: {storageKey: 'tenbin-auth', flowType: 'pkce', detectSessionInUrl: true},
}) : null;

export function observeAuthSession(onSession, client = supabase) {
  if (!client) return;
  const {data: {subscription}} = client.auth.onAuthStateChange((_event, session) => onSession(session));
  return () => subscription.unsubscribe();
}

/** @param {'google' | 'github'} provider */
export async function signInWith(provider, client = supabase) {
  const {error} = await client.auth.signInWithOAuth({
    provider,
    options: {redirectTo: location.origin + location.pathname},
  });
  if (error) throw error;
}

export function displayName(user) {
  const {full_name, name, user_name} = user.user_metadata ?? {};
  const label = [full_name, name, user_name].find(value => typeof value === 'string' && value.trim());
  return label?.trim() || user.email?.split('@')[0] || 'ログイン中';
}

export async function signInSample(client = supabase) {
  const {error} = await client.auth.signInAnonymously();
  if (error) throw error;
}

export async function signOutSample(client = supabase) {
  const result = await client?.auth.signOut({scope: 'local'});
  if (result?.error) throw result.error;
}

const asWorkspace = row => row && {...row, revision: row.updated_at};

export async function getWorkspace(userId, client = supabase) {
  const {data, error} = await client.from('p06_state').select('data,updated_at').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return asWorkspace(data);
}

export async function putWorkspace(userId, workspace, revision, client = supabase) {
  const timestamp = Math.max(Date.now(), revision ? Date.parse(revision) + 1 : 0);
  const state = {data: workspace, updated_at: new Date(timestamp).toISOString()};
  const table = client.from('p06_state');
  const query = revision
    ? table.update(state).eq('user_id', userId).eq('updated_at', revision)
    : table.insert({user_id: userId, ...state});
  const {data, error} = await query.select('updated_at').maybeSingle();
  if (error && error.code !== '23505') throw error;
  if (!data) throw Object.assign(new Error('Workspace changed'), {code: '40001'});
  return asWorkspace(data);
}

export const sampleLoginNote = 'デモ用アカウント';
