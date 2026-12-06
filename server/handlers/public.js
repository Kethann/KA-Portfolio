// Public site endpoints: config, portfolio document, contact form, notify-me list.
import { introVersion, bubbleList, cleanBubbles, cleanWorld, worldSettings } from '../../shared/intros.js';
import { SKILLS_ADDITIONS } from '../admin/site-document.js';
import { json, readJson, HttpError } from '../core/http.js';
import { env } from '../core/env.js';
import { getDb } from '../core/db.js';
import { getSetting, getSettingWithRevision, setSetting } from '../core/settings.js';
import { rateLimit, verifyTurnstile } from '../core/guard.js';
import { str, email as vEmail } from '../core/validate.js';
import { sendEmail } from '../core/email.js';
import { isBlocked } from '../core/blocklist.js';
import { demoPaymentsEnabled } from '../store/orders.js';
import { storeState, publicStore } from '../store/access.js';
import { threadKey } from './threads.js';
import { pushPublicKey } from '../core/webpush.js';
// bundled with the code (the Worker has no file system to read it from at runtime)
import seed from '../portfolio-seed.json' with { type: 'json' };
import { STATS_DEFAULT, SKILLS_DEFAULT, ABOUT_DEFAULT } from '../admin/site-document.js';

// Public, non-personal reads are never kept by a CDN and are rechecked by the browser every time, so a
// publish from the portal shows up on the very next request. The router adds an ETag, so an unchanged
// answer costs a tiny 304 instead of the whole document.
export const PUBLIC_CACHE = { 'Cache-Control': 'no-cache' };

// The content version: bumped after every successful change made in the portal. Open pages ask for it
// every few seconds (a few bytes) and reload their content only when it moves.
export async function liveVersion(){
  const db = await getDb();
  const row = await db.maybeOne(`select revision from settings where key = 'live'`);
  return json({ v: row ? row.revision : 0 });
}
export async function bumpLiveVersion(){
  const db = await getDb();
  await db.query(`insert into settings (key, value) values ('live', '{}')
    on conflict (key) do update set revision = settings.revision + 1, updated_at = now()`);
}

export function currencyFor(country){ return country === 'IN' ? 'INR' : 'USD'; }

export async function publicConfig(ctx){
  const [upscaler, assistant, state, messages] = await Promise.all([getSetting('upscaler'), getSetting('assistant'), storeState(ctx.request), getSetting('messages')]);
  const country = ctx.geo?.country || null;
  return json({
    turnstileSiteKey: env('TURNSTILE_SITE_KEY') || '',
    razorpayKeyId: env('RAZORPAY_KEY_ID') || '',
    country,
    suggestedCurrency: currencyFor(country),
    store: publicStore(state),
    // 'Commission / poster design' was the old default topic; lists saved with it show the new wording
    contact: { topics: (messages.contactTopics || []).map(t => t === 'Commission / poster design' ? 'Poster design' : t).slice(0, 12), replyOnSite: messages.replyOnSite !== false, pushKey: messages.replyOnSite !== false ? pushPublicKey() : '' },
    demoPayments: demoPaymentsEnabled(),
    upscaler: { comingSoon: upscaler.comingSoon, title: upscaler.title, badge: upscaler.badge, text: upscaler.text, notifyEnabled: upscaler.notifyEnabled },
    assistant: { enabled: !!assistant.enabled, greeting: assistant.greeting, suggestions: assistant.suggestions }
  }, 200, { 'Cache-Control': 'private, no-store', Vary: 'Cookie, X-KA-Pass' });
}

// The portfolio document the homepage renders (Featured Work + Portfolio). Same shape as the old
// JSON file; seeded from server/portfolio-seed.json the first time.
// One-time additions to the owner's saved skills (e.g. the DevOps & tools skills): added once, only what is missing by name,
// then marked done in the document, so a skill the owner later removes is never added back.
/** the document with the one-time skill changes applied, or null when there is nothing to do (pure: tested) */
export function addSkills(value, add = SKILLS_ADDITIONS){
  if (!value || !add?.id || value.skillsAdded === add.id) return null;
  const hasSkills = !!value.skills && Array.isArray(value.skills.categories);
  if (!hasSkills && !value.about) return null;   // nothing saved: the built-in defaults are shown as they are
  const low = (x) => String(x || '').toLowerCase();
  let categories = hasSkills ? value.skills.categories : [], changed = false;
  // 0. removals: whole categories, then single skills wherever they are
  const dropCats = new Set((add.remove?.categories || []).map(low)), dropItems = new Set((add.remove?.items || []).map(low));
  if (dropCats.size || dropItems.size){
    const next = categories.filter(c => !dropCats.has(low(c.name)))
      .map(c => { const items = (c.items || []).filter(i => !dropItems.has(low(i?.name))); return items.length === (c.items || []).length ? c : { ...c, items }; })
      .filter(c => (c.items || []).length);
    if (next.length !== categories.length || next.some((c, k) => c !== categories[k])){ categories = next; changed = true; }
  }
  // 1. moves: a skill in the wrong category goes to the right one (as the owner left it)
  for (const mv of add.moves || []){
    const to = categories.findIndex(c => low(c.name) === low(mv.to)); if (to < 0) continue;
    for (const name of mv.names){
      const from = categories.findIndex((c, k) => k !== to && (c.items || []).some(i => low(i.name) === low(name)));
      if (from < 0 || (categories[to].items || []).some(i => low(i.name) === low(name))) continue;
      const item = categories[from].items.find(i => low(i.name) === low(name));
      categories = categories.map((c, k) => k === from ? { ...c, items: c.items.filter(i => i !== item) } : k === to ? { ...c, items: [...c.items, item].slice(0, 24) } : c);
      changed = true;
    }
  }
  // 2. additions: only what is missing anywhere
  for (const cat of add.categories || []){
    if (!cat) continue;
    const have = new Set(categories.flatMap(c => Array.isArray(c.items) ? c.items : []).map(i => String(i?.name || '').toLowerCase()));
    const missing = cat.items.filter(i => !have.has(i.name.toLowerCase())).map(i => ({ ...i }));
    if (!missing.length) continue;
    const at = categories.findIndex(c => String(c.name).toLowerCase() === cat.name.toLowerCase());
    categories = at >= 0 ? categories.map((c, k) => k === at ? { ...c, items: [...c.items, ...missing].slice(0, 24) } : c)
      : categories.length < 14 ? [...categories, { ...cat, items: missing }] : categories;
    changed = true;
  }
  // 3. order: these names lead their category
  for (const o of add.first || []){
    const at = categories.findIndex(c => low(c.name) === low(o.category)); if (at < 0) continue;
    const items = categories[at].items || [], lead = o.names.map(n => items.find(i => low(i.name) === low(n))).filter(Boolean);
    const next = [...lead, ...items.filter(i => !lead.includes(i))];
    if (next.some((x, k) => x !== items[k])){ categories = categories.map((c, k) => k === at ? { ...c, items: next } : c); changed = true; }
  }
  // 4. About story: the earlier built-in bio / journey become the current ones; removed steps leave an owner's own journey
  let about = value.about;
  const ab = add.about;
  if (ab && about && typeof about === 'object'){
    if (ab.oldBio && about.bio === ab.oldBio){ about = { ...about, bio: ABOUT_DEFAULT.bio }; changed = true; }
    const steps = Array.isArray(about.journey?.steps) ? about.journey.steps : null;
    if (steps){
      const titles = steps.map(s => s?.title);
      if (ab.oldSteps && titles.length === ab.oldSteps.length && titles.every((t, k) => t === ab.oldSteps[k])){
        about = { ...about, journey: { ...about.journey, steps: structuredClone(ABOUT_DEFAULT.journey.steps) } }; changed = true;
      } else if (ab.dropSteps?.length){
        const drop = new Set(ab.dropSteps.map(low)), kept = steps.filter(s => !drop.has(low(s?.title)));
        if (kept.length !== steps.length){ about = { ...about, journey: { ...about.journey, steps: kept } }; changed = true; }
      }
    }
  }
  if (!changed) return null;   // nothing to do: no write
  return { ...value, ...(hasSkills ? { skills: { ...value.skills, categories } } : {}), ...(about !== value.about ? { about } : {}), skillsAdded: add.id };
}
async function withSkillAdditions(value, revision){
  const next = addSkills(value); if (!next) return { value, revision };
  try { const rev = await setSetting('site', next, revision); return rev === null ? { value, revision } : { value: next, revision: rev }; }
  catch { return { value, revision }; }
}

export async function loadSiteDocument(){
  const loaded = await getSettingWithRevision('site');
  const { value, revision } = loaded.value ? await withSkillAdditions(loaded.value, loaded.revision) : loaded;
  if (value){ delete value.sounds; if (value.visibility) delete value.visibility.menuSound; }   // sites saved while UI sounds existed
  if (value) return { ...value, stats: value.stats || STATS_DEFAULT, skills: value.skills || SKILLS_DEFAULT, about: value.about || ABOUT_DEFAULT, intro: { version: introVersion(value.intro?.version), ...(cleanBubbles(value.intro?.bubbles) ? { bubbles: cleanBubbles(value.intro?.bubbles) } : {}), ...(cleanWorld(value.intro?.world) ? { world: cleanWorld(value.intro?.world) } : {}) }, revision };   // sites saved before About numbers / Skills existed
  const initial = { ...seed };
  delete initial.revision;
  const rev = await setSetting('site', initial, 0);
  if (rev === null) return loadSiteDocument();     // another request seeded it first
  return { ...initial, skills: initial.skills || SKILLS_DEFAULT, about: initial.about || ABOUT_DEFAULT, revision: rev };
}

// What visitors get: images the owner has hidden in the portal are left out (they stay in the portal, and so does the stack cover choice)
export function visibleSite(doc){
  if (!doc || !Array.isArray(doc.images)) return doc;
  const hidden = new Set(doc.images.filter(i => i.hidden === true).map(i => i.slug));
  if (!hidden.size) return doc;
  const covers = Object.fromEntries(Object.entries(doc.stacks?.covers || {}).filter(([, slug]) => !hidden.has(slug)));
  const mosaic = doc.stacks?.mosaic ? { mosaic: { ...doc.stacks.mosaic, order: (doc.stacks.mosaic.order || []).filter(slug => !hidden.has(slug)) } } : {};
  return { ...doc, images: doc.images.filter(i => !hidden.has(i.slug)), stacks: { ...(doc.stacks || {}), covers, ...mosaic } };
}
export async function portfolio(){
  return json(visibleSite(await loadSiteDocument()), 200, PUBLIC_CACHE);
}

// which homepage intro to run: read by the Pages router (pages/_worker.js) before it serves the page
export async function intro(){
  const doc = await loadSiteDocument();
  return json({ version: introVersion(doc?.intro?.version), bubbles: bubbleList(doc?.intro?.bubbles), world: worldSettings(doc?.intro?.world) }, 200, { 'cache-control': 'public, max-age=30' });
}

const NAME_MAX = 100;
export async function contact(ctx){
  await rateLimit(`contact:${ctx.ip}`, 5, 15 * 60);
  const body = await readJson(ctx.request, 32 * 1024);
  if (body && typeof body.website === 'string' && body.website) return json({ ok: true }, 202);   // honeypot: pretend success
  const name = str(body.name, { name: 'Name', max: NAME_MAX, required: true });
  const address = vEmail(body.email);
  const subject = str(body.subject, { name: 'Subject', max: 180, required: true });
  const message = str(body.message, { name: 'Message', max: 8000, required: true, trim: false }).trim();
  // the Regarding ticks, kept with the message so the inbox can show them
  const topics = (Array.isArray(body.topics) ? body.topics : []).filter(t => typeof t === 'string').map(t => t.trim().slice(0, 60)).filter(Boolean).slice(0, 8);
  if (!message) throw new HttpError(400, 'Message is required.');
  await verifyTurnstile(body.turnstileToken, ctx.ip);

  const settings = await getSetting('messages');
  const spam = settings.spamFilter !== false && await isBlocked({ email: address, ip: ctx.ip, text: `${subject}\n${message}` });
  const db = await getDb();
  const row = await db.one(`insert into messages (source, name, email, subject, body, status, ip, meta)
    values ('contact', $1, $2, $3, $4, $5, $6, $7) returning id`,
    [name, address, subject, message, spam ? 'spam' : 'new', ctx.ip, { country: ctx.geo?.country || null, ...(topics.length ? { topics } : {}) }]);
  if (!spam){
    const to = settings.notifyEmail || env('OWNER_EMAIL');
    const portal = `${(env('PUBLIC_SITE_URL') || new URL(ctx.request.url).origin).replace(/\/+$/, '')}/portal/#messages/${row.id}`;
    if (to) await sendEmail({ to, template: 'contact_notify', replyTo: address, vars: { name, email: address, subject, message, portal_url: portal } });
    const reply = autoReplyFor(settings, new Date());
    if (reply) await sendEmail({ to: address, template: 'contact_autoreply', subjectOverride: reply.subject, bodyOverride: reply.body, vars: { name } });
  }
  // the browser keeps this key, so replies can pop up on this device
  return json({ ok: true, thread: settings.replyOnSite !== false ? threadKey(row.id) : null }, 201);
}

// Auto-reply text: the away message outside business hours (Asia/Kolkata), otherwise the normal
// auto-reply, or nothing when both are off.
export function autoReplyFor(settings, now){
  const hours = settings.businessHours || {};
  if (hours.enabled && !withinHours(hours, now)){
    return { subject: settings.autoReply?.subject || 'Thanks for your message', body: `Hi {{name}},\n\n${hours.awayMessage}\n\n{{signature}}` };
  }
  if (settings.autoReply?.enabled) return { subject: settings.autoReply.subject, body: settings.autoReply.body };
  return null;
}
export function withinHours(hours, now){
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map(p => [p.type, p.value]));
  const day = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[parts.weekday];
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const toMin = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  return (hours.days || []).includes(day) && minutes >= toMin(hours.start) && minutes < toMin(hours.end);
}

export const TOPICS = { upscaler: 'the Image Upscaler' };
export async function notify(ctx){
  await rateLimit(`notify:${ctx.ip}`, 5, 60 * 60);
  const body = await readJson(ctx.request, 8 * 1024);
  if (body && typeof body.website === 'string' && body.website) return json({ ok: true }, 202);
  const topic = typeof body.topic === 'string' && TOPICS[body.topic] ? body.topic : null;
  if (!topic) throw new HttpError(400, 'Unknown list.');
  const address = vEmail(body.email);
  await verifyTurnstile(body.turnstileToken, ctx.ip);
  const settings = await getSetting(topic);
  if (settings && settings.notifyEnabled === false) throw new HttpError(409, 'This list is closed.');
  const db = await getDb();
  const rows = await db.query(`insert into notify_signups (topic, email) values ($1, $2) on conflict (topic, email) do nothing returning id`, [topic, address]);
  // Same answer either way, so the form can't be used to discover who signed up.
  if (rows.length) await sendEmail({ to: address, template: 'notify_confirm', vars: { topic_name: TOPICS[topic] } });
  return json({ ok: true }, 201);
}
