import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// The contact send effect (KaSendFx in index.html): a spinner while the API answers, then a soft
// cross-fade to the result. These run the real script in a small fake DOM.
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = html.slice(html.indexOf('var KaSendFx = (function(){'), html.indexOf('// ==================================================================== CONTACT FORM'));

function harness({ reduced = false } = {}){
  const timers = new Map(), nodes = [];
  let id = 0;
  function node(tag){
    const classes = new Set();
    const n = { tag, style: {}, dataset: {}, attrs: {}, inert: false, animations: [],
      classList: { add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: c => classes.has(c) },
      setAttribute(k, v){ this.attrs[k] = v; }, removeAttribute(k){ delete this.attrs[k]; },
      animate(keys, options){ const a = { keys, options, cancel(){} }; this.animations.push(a); queueMicrotask(() => a.onfinish && a.onfinish()); return a; },
      focus(options){ this.focused = options; } };
    nodes.push(n); return n;
  }
  const button = node('button'), card = node('card');
  const sel = Object.fromEntries(['.cc-front', '.cc-back', '.cc-result-title', '.cc-result-text', '.cc-action', '.contact-form'].map(s => [s, node(s)]));
  card.querySelector = sel['.cc-back'].querySelector = s => sel[s];
  const window = { matchMedia: () => ({ matches: reduced }) };
  const context = { window, Promise, queueMicrotask,
    setTimeout(fn){ timers.set(++id, fn); return id; }, clearTimeout(i){ timers.delete(i); } };
  vm.createContext(context); vm.runInContext(source, context);
  return { api: context.KaSendFx, button, card, sel, flush(){ const t = [...timers.values()]; timers.clear(); t.forEach(fn => fn()); } };
}
const tick = () => new Promise(r => setImmediate(r));

test('no rocket or 3D turn is left in the page', () => {
  assert.ok(!html.includes('KaRocket') && !html.includes('rk-rocket') && !html.includes('is-launched'));
  assert.doesNotMatch(html.match(/\.cc-back\{[^}]*\}/)[0], /rotateY/);
});

test('sending shows a spinner, waits for the API and a short minimum, then fades to the result', async () => {
  const h = harness();
  let answer; const request = new Promise(r => { answer = r; });
  const done = h.api.send(h.button, h.card, request);
  assert.ok(h.button.classList.contains('is-sending'), 'spinner while sending');
  assert.ok(h.sel['.contact-form'].classList.contains('is-sending'));
  answer({ ok: true, message: 'Thanks' });
  await tick();
  assert.ok(!h.card.classList.contains('is-flipped'), 'the result never shows before the minimum time');
  h.flush();
  const outcome = await done;
  assert.equal(outcome.ok, true);
  assert.ok(!h.button.classList.contains('is-sending'));
  assert.ok(h.card.classList.contains('is-flipped'));
  assert.equal(h.card.dataset.state, 'success');
  assert.equal(h.sel['.cc-result-title'].textContent, 'Message sent');
  const out = h.sel['.cc-front'].animations[0], inn = h.sel['.cc-back'].animations[0];
  assert.deepEqual([out.keys[0].opacity, out.keys[1].opacity], [1, 0], 'the form fades out');
  assert.deepEqual([inn.keys[0].opacity, inn.keys[1].opacity], [0, 1], 'the result fades in');
  assert.match(inn.keys[0].transform, /translateY\(12px\)/, 'and rises a little');
  for (const k of [...out.keys, ...inn.keys]) assert.doesNotMatch(k.transform, /rotate/);
});

test('an error result is accessible: the form is inert, the result focused', async () => {
  const h = harness();
  await h.api.flip(h.card, { ok: false, message: 'Please retry' });
  assert.equal(h.card.dataset.state, 'error');
  assert.equal(h.sel['.cc-result-text'].textContent, 'Please retry');
  assert.equal(h.sel['.cc-action'].textContent, 'Try again');
  assert.equal(h.sel['.cc-front'].inert, true);
  assert.equal(h.sel['.cc-back'].inert, false);
  assert.equal(h.sel['.cc-result-title'].focused.preventScroll, true);
  await h.api.flipBack(h.card);
  assert.ok(!h.card.classList.contains('is-flipped'));
  assert.equal(h.sel['.cc-front'].inert, false);
  assert.equal(h.sel['.cc-back'].inert, true);
});

test('reduced motion: no animation and no waiting, the result simply replaces the form', async () => {
  const h = harness({ reduced: true });
  const p = h.api.send(h.button, h.card, Promise.resolve({ ok: true, message: '' }));
  await tick(); h.flush();
  await p;
  assert.ok(h.card.classList.contains('is-flipped'));
  assert.ok(h.card.classList.contains('cc-plain'));
  assert.equal(h.sel['.cc-front'].animations.length + h.sel['.cc-back'].animations.length, 0);
});
