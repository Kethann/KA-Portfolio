// Instagram feed: the owner's latest posts, shown at the bottom of the Portfolio section.
// Uses the Instagram API with Instagram Login (a Professional, i.e. Creator or Business, account and a
// long-lived access token from the owner's Meta app). The token is stored encrypted, is never sent back to
// the portal, and is renewed by the daily job so it never reaches its 60-day expiry.
// Visitors never cause more than one Instagram request an hour: the latest posts are kept with the settings,
// and when Instagram can't be reached the last good set is shown instead.
import { getSetting, setSetting } from '../core/settings.js';
import { encrypt, decrypt } from '../core/crypto.js';
import { env, isProduction } from '../core/env.js';
import { HttpError, json, readJson } from '../core/http.js';
import { int } from '../core/validate.js';
import { onDaily } from '../jobs/hooks.js';
import { audit } from '../admin/auth.js';

export const IG_API = 'https://graph.instagram.com/v23.0';
const IG_REFRESH = 'https://graph.instagram.com/refresh_access_token';
const FRESH_MS = 60 * 60 * 1000;                 // ask Instagram again after an hour
const RETRY_MS = 10 * 60 * 1000;                 // after a failed attempt, wait this long before trying again
const REFRESH_AFTER_MS = 3 * 24 * 60 * 60 * 1000;   // renew the token once it is a few days old (it lasts 60 days)
export const IG_LIMITS = { min: 3, max: 12 };

let fetchImpl = (...args) => fetch(...args);
export function setInstagramFetch(fn){ fetchImpl = fn || ((...args) => fetch(...args)); }

function encKey(){
  const k = env('ADMIN_ENCRYPTION_KEY');
  if (k) return k;
  if (isProduction()) throw new HttpError(503, 'Saving the Instagram token needs ADMIN_ENCRYPTION_KEY on the server.');
  return 'local-development-only-key';
}
const readToken = (s) => { try { return s.token ? decrypt(s.token, encKey()) : ''; } catch { return ''; } };

// one call to Instagram: JSON back, or an error with Instagram's own message (never the token)
async function igGet(url){
  let res;
  try { res = await fetchImpl(url, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } }); }
  catch { throw new Error('Instagram could not be reached.'); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error){
    const msg = String(body?.error?.message || `Instagram answered ${res.status}.`).replace(/access_token=[^&\s]+/g, 'access_token=…').slice(0, 200);
    const e = new Error(msg); e.status = res.status; e.code = body?.error?.code; throw e;
  }
  return body;
}

/** a post as the site shows it: picture (a video's cover), link, short caption (pure: tested) */
export function cleanPost(m){
  if (!m || typeof m !== 'object') return null;
  const image = m.media_type === 'VIDEO' ? (m.thumbnail_url || '') : (m.media_url || m.thumbnail_url || '');
  const permalink = String(m.permalink || '');
  if (!/^https:\/\//.test(image) || !/^https:\/\/(www\.)?instagram\.com\//.test(permalink)) return null;
  return { id: String(m.id || ''), type: m.media_type === 'VIDEO' ? 'video' : m.media_type === 'CAROUSEL_ALBUM' ? 'album' : 'image',
    image, permalink, caption: String(m.caption || '').replace(/\s+/g, ' ').trim().slice(0, 220), at: m.timestamp || null };
}

async function fetchPosts(token, count){
  const fields = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp';
  const body = await igGet(`${IG_API}/me/media?fields=${fields}&limit=${Math.min(25, count + 4)}&access_token=${encodeURIComponent(token)}`);
  return (Array.isArray(body.data) ? body.data : []).map(cleanPost).filter(Boolean).slice(0, count);
}
async function fetchProfile(token){
  const p = await igGet(`${IG_API}/me?fields=user_id,username&access_token=${encodeURIComponent(token)}`);
  if (!p.username) throw new Error('Instagram did not return an account for this token.');
  return { username: String(p.username).slice(0, 60), userId: String(p.user_id || p.id || '') };
}

// ---- what the portal sees (never the token)
export function instagramStatus(s){
  return { connected: !!s.token, username: s.username || '', enabled: s.enabled !== false, count: s.count, title: s.title,
    tokenRenewedAt: s.tokenRenewedAt || null, tokenExpiresAt: s.tokenExpiresAt || null,
    lastFetchAt: s.cache?.at || null, posts: (s.cache?.posts || []).length, lastError: s.lastError || '' };
}

export async function saveInstagramSettings(b){
  const cur = await getSetting('instagram');
  const next = { ...cur };
  if (b.clearToken === true){ Object.assign(next, { token: '', username: '', userId: '', tokenRenewedAt: null, tokenExpiresAt: null, cache: { at: null, posts: [] }, lastError: '', lastTryAt: null }); }
  else if (typeof b.token === 'string' && b.token.trim()){
    const token = b.token.trim();
    if (!/^[A-Za-z0-9._|-]{20,600}$/.test(token)) throw new HttpError(400, 'That doesn’t look like an Instagram access token. Copy the whole token from your Meta app.');
    let profile;
    try { profile = await fetchProfile(token); }
    catch (e){ throw new HttpError(400, `Instagram refused this token: ${e.message}`); }
    Object.assign(next, { token: encrypt(token, encKey()), username: profile.username, userId: profile.userId,
      tokenRenewedAt: new Date().toISOString(), tokenExpiresAt: null, cache: { at: null, posts: [] }, lastError: '', lastTryAt: null });
  }
  if (b.enabled !== undefined) next.enabled = b.enabled !== false;
  if (b.count !== undefined) next.count = int(b.count, { name: 'Number of posts', min: IG_LIMITS.min, max: IG_LIMITS.max });
  if (b.title !== undefined){ const t = String(b.title || '').trim().slice(0, 60); next.title = t || 'On Instagram'; }
  if (next.count !== cur.count) next.cache = { ...(next.cache || {}), at: null };   // a different number: fetch again
  await setSetting('instagram', next);
  if (next.token && !next.cache?.at) await refreshFeed({ force: true }).catch(() => {});   // first posts at once
  return instagramStatus(await getSetting('instagram'));
}

/** fetch the latest posts when the kept ones are old (or always with force); keeps the last good set on failure */
export async function refreshFeed({ force = false } = {}){
  const s = await getSetting('instagram');
  const token = readToken(s);
  if (!token) return { ok: false, note: 'Not connected' };
  const now = Date.now();
  if (!force){
    if (s.cache?.at && now - Date.parse(s.cache.at) < FRESH_MS) return { ok: true, note: 'fresh' };
    if (s.lastTryAt && now - Date.parse(s.lastTryAt) < RETRY_MS) return { ok: false, note: 'waiting' };
  }
  try {
    const posts = await fetchPosts(token, s.count);
    await setSetting('instagram', { ...(await getSetting('instagram')), cache: { at: new Date(now).toISOString(), posts }, lastError: '', lastTryAt: new Date(now).toISOString() });
    return { ok: true, posts: posts.length };
  } catch (e){
    await setSetting('instagram', { ...(await getSetting('instagram')), lastError: e.message, lastTryAt: new Date(now).toISOString() });
    return { ok: false, note: e.message };
  }
}

/** renew the long-lived token when it is a few days old (daily job) */
export async function renewToken({ force = false } = {}){
  const s = await getSetting('instagram');
  const token = readToken(s);
  if (!token) return 'not connected';
  if (!force && s.tokenRenewedAt && Date.now() - Date.parse(s.tokenRenewedAt) < REFRESH_AFTER_MS) return 'not due';
  try {
    const r = await igGet(`${IG_REFRESH}?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
    if (!r.access_token) throw new Error('Instagram did not return a new token.');
    const expires = Number(r.expires_in) > 0 ? new Date(Date.now() + Number(r.expires_in) * 1000).toISOString() : null;
    await setSetting('instagram', { ...(await getSetting('instagram')), token: encrypt(String(r.access_token), encKey()), tokenRenewedAt: new Date().toISOString(), tokenExpiresAt: expires });
    return 'renewed';
  } catch (e){
    await setSetting('instagram', { ...(await getSetting('instagram')), lastError: `Token renewal failed: ${e.message}` });
    return 'failed';
  }
}
onDaily('instagramToken', async () => { const r = await renewToken(); await refreshFeed().catch(() => {}); return r; });

// ---- public: GET /api/instagram
export async function publicFeed(){
  let s = await getSetting('instagram');
  if (s.enabled === false || !s.token) return json({ enabled: false, posts: [] }, 200, { 'Cache-Control': 'public, max-age=300' });
  const stale = !s.cache?.at || Date.now() - Date.parse(s.cache.at) >= FRESH_MS;
  if (stale){ await refreshFeed().catch(() => {}); s = await getSetting('instagram'); }
  const posts = (s.cache?.posts || []).slice(0, s.count);
  return json({ enabled: posts.length > 0, title: s.title, username: s.username, profileUrl: s.username ? `https://www.instagram.com/${encodeURIComponent(s.username)}/` : '', posts },
    200, { 'Cache-Control': 'public, max-age=300' });
}

export function registerInstagram(route){
  const a = { access: 'admin' };
  route('GET', '/api/instagram', publicFeed);
  route('GET', '/api/admin/instagram', async () => json({ settings: instagramStatus(await getSetting('instagram')), limits: IG_LIMITS }), a);
  route('PUT', '/api/admin/instagram', async (ctx) => {
    const settings = await saveInstagramSettings(await readJson(ctx.request, 4096));
    await audit(ctx, 'instagram_settings_saved', null, { connected: settings.connected });
    return json({ settings });
  }, a);
  route('POST', '/api/admin/instagram/refresh', async () => {
    const r = await refreshFeed({ force: true });
    return json({ ...r, settings: instagramStatus(await getSetting('instagram')) });
  }, a);
}
