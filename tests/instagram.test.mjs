// Instagram feed: connecting with a token (checked with Instagram, stored encrypted, never returned), the public
// feed (cached for an hour, last good set kept when Instagram fails), token renewal, and the portal settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from './helpers/app.mjs';
import { setInstagramFetch, cleanPost, renewToken, refreshFeed } from '../server/store/instagram.js';
import { getSetting, setSetting } from '../server/core/settings.js';

const app = await createTestApp({ ADMIN_SETUP_TOKEN: 'setup-code-123', ADMIN_ENCRYPTION_KEY: 'test-admin-key', PUBLIC_SITE_URL: 'http://shop.test' });
test.after(() => { setInstagramFetch(null); return app.close(); });

const OWNER = { email: 'owner@example.com', password: 'correct horse battery staple' };
let n = 0; const ip = () => `198.51.100.${++n % 250}`;
const cookieOf = (res) => (res.headers.get('set-cookie') || '').split(';')[0];
await app.call('POST', '/api/admin/setup', { body: { ...OWNER, token: 'setup-code-123' }, ip: ip() });
const login = await app.call('POST', '/api/admin/login', { body: OWNER, ip: ip() });
const S = { cookie: cookieOf(login), csrf: login.json.csrf };
const admin = (method, path, body) => app.call(method, path, { body, headers: { cookie: S.cookie, ...(method !== 'GET' ? { 'x-csrf-token': S.csrf } : {}) }, ip: ip() });

const TOKEN = 'IGAAtesttoken1234567890abcdefXYZ';
const media = (i, extra = {}) => ({ id: String(i), media_type: 'IMAGE', media_url: `https://scontent.cdninstagram.com/p${i}.jpg`, permalink: `https://www.instagram.com/p/abc${i}/`, caption: `Poster ${i}`, timestamp: '2026-11-01T10:00:00+0000', ...extra });
let calls = [], mode = 'ok';
setInstagramFetch(async (url) => {
  calls.push(String(url));
  const u = new URL(url), token = u.searchParams.get('access_token');
  if (mode === 'down') return new Response(JSON.stringify({ error: { message: 'Service temporarily unavailable', code: 2 } }), { status: 503 });
  if (token !== TOKEN && token !== 'IGAArenewedtoken0987654321zyx') return new Response(JSON.stringify({ error: { message: 'Invalid OAuth access token - Cannot parse access token', code: 190 } }), { status: 400 });
  if (u.pathname.endsWith('/refresh_access_token')) return Response.json({ access_token: 'IGAArenewedtoken0987654321zyx', token_type: 'bearer', expires_in: 5184000 });
  if (u.pathname.endsWith('/me')) return Response.json({ user_id: '1789', username: 'kethan_artzz' });
  if (u.pathname.endsWith('/me/media')) return Response.json({ data: [media(1), media(2, { media_type: 'VIDEO', media_url: 'https://x.cdninstagram.com/v.mp4', thumbnail_url: 'https://x.cdninstagram.com/v.jpg' }),
    media(3, { media_type: 'CAROUSEL_ALBUM' }), media(4, { permalink: 'https://evil.example/p/1' }), ...Array.from({ length: 10 }, (_, k) => media(10 + k))] });
  return new Response('{}', { status: 404 });
});

test('posts are cleaned: a video shows its cover, links must be Instagram, captions are short', () => {
  assert.equal(cleanPost(media(1)).type, 'image');
  const v = cleanPost(media(2, { media_type: 'VIDEO', media_url: 'https://x/v.mp4', thumbnail_url: 'https://x/v.jpg' }));
  assert.deepEqual([v.type, v.image], ['video', 'https://x/v.jpg']);
  assert.equal(cleanPost(media(3, { permalink: 'javascript:alert(1)' })), null);
  assert.equal(cleanPost(media(3, { media_url: 'http://insecure/p.jpg' })), null);
  assert.equal(cleanPost(media(5, { caption: 'x'.repeat(500) })).caption.length, 220);
});

test('nothing connected: the public feed is off and costs no Instagram call', async () => {
  calls = [];
  const r = await app.call('GET', '/api/instagram');
  assert.equal(r.status, 200); assert.equal(r.json.enabled, false); assert.deepEqual(r.json.posts, []);
  assert.equal(calls.length, 0);
  assert.equal((await app.call('GET', '/api/admin/instagram')).status, 401, 'settings are for the portal only');
});

test('a bad token is refused with Instagram’s reason; a good one connects, is stored encrypted and never shown', async () => {
  const bad = await admin('PUT', '/api/admin/instagram', { token: 'IGAAwrongtoken1234567890' });
  assert.equal(bad.status, 400); assert.match(bad.json.error, /Invalid OAuth access token/);
  assert.equal((await admin('PUT', '/api/admin/instagram', { token: 'not a token!' })).status, 400);
  const ok = await admin('PUT', '/api/admin/instagram', { token: TOKEN, count: 6 });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.settings.connected, true); assert.equal(ok.json.settings.username, 'kethan_artzz');
  assert.equal(ok.json.settings.posts, 6, 'the first posts are fetched at once');
  assert.ok(!JSON.stringify(ok.json).includes(TOKEN), 'the token never goes back to the portal');
  const stored = await getSetting('instagram');
  assert.ok(stored.token && !stored.token.includes(TOKEN), 'stored encrypted');
  assert.equal((await admin('PUT', '/api/admin/instagram', { count: 40 })).status, 400, 'post count is limited');
});

test('the public feed: the newest posts, only safe links, cached for an hour', async () => {
  calls = [];
  const r = await app.call('GET', '/api/instagram');
  assert.equal(r.json.enabled, true); assert.equal(r.json.username, 'kethan_artzz');
  assert.equal(r.json.profileUrl, 'https://www.instagram.com/kethan_artzz/');
  assert.equal(r.json.posts.length, 6);
  assert.deepEqual(r.json.posts.slice(0, 3).map(p => p.type), ['image', 'video', 'album']);
  assert.ok(r.json.posts.every(p => p.permalink.startsWith('https://www.instagram.com/')), 'the off-site link was dropped');
  assert.ok(!JSON.stringify(r.json).includes('access_token'));
  assert.equal(calls.length, 0, 'served from the hour-long cache');
  assert.match(r.headers.get('cache-control'), /max-age=300/);
});

test('when Instagram fails the last good posts stay up, and the portal sees why', async () => {
  const s = await getSetting('instagram');
  await setSetting('instagram', { ...s, cache: { ...s.cache, at: new Date(Date.now() - 2 * 3600e3).toISOString() }, lastTryAt: null });
  mode = 'down'; calls = [];
  const r = await app.call('GET', '/api/instagram');
  assert.equal(r.json.posts.length, 6, 'stale posts still shown'); assert.equal(calls.length, 1);
  await app.call('GET', '/api/instagram');
  assert.equal(calls.length, 1, 'a failed attempt waits before trying again');
  const st = (await admin('GET', '/api/admin/instagram')).json.settings;
  assert.match(st.lastError, /temporarily unavailable/);
  mode = 'ok';
  const again = await admin('POST', '/api/admin/instagram/refresh');
  assert.equal(again.json.ok, true); assert.equal(again.json.settings.lastError, '');
});

test('the token is renewed once it is a few days old, and the new one is used', async () => {
  assert.equal(await renewToken(), 'not due');
  const s = await getSetting('instagram');
  await setSetting('instagram', { ...s, tokenRenewedAt: new Date(Date.now() - 5 * 86400e3).toISOString() });
  assert.equal(await renewToken(), 'renewed');
  const after = await getSetting('instagram');
  assert.ok(after.tokenExpiresAt && Date.parse(after.tokenExpiresAt) > Date.now() + 50 * 86400e3);
  calls = [];
  assert.equal((await refreshFeed({ force: true })).ok, true);
  assert.ok(calls[0].includes('IGAArenewedtoken0987654321zyx'), 'the renewed token is the one in use');
});

test('the owner can hide the feed, change the title, and disconnect', async () => {
  await admin('PUT', '/api/admin/instagram', { enabled: false });
  assert.equal((await app.call('GET', '/api/instagram')).json.enabled, false);
  const t = await admin('PUT', '/api/admin/instagram', { enabled: true, title: '  Latest on Instagram  ' });
  assert.equal(t.json.settings.title, 'Latest on Instagram');
  assert.equal((await app.call('GET', '/api/instagram')).json.title, 'Latest on Instagram');
  const off = await admin('PUT', '/api/admin/instagram', { clearToken: true });
  assert.equal(off.json.settings.connected, false); assert.equal(off.json.settings.posts, 0);
  assert.equal((await app.call('GET', '/api/instagram')).json.enabled, false);
});
