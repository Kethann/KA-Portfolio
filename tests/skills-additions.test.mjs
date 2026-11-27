import test from 'node:test';
import assert from 'node:assert/strict';
import { addSkills } from '../server/handlers/public.js';
import { SKILLS_ADDITIONS, SKILLS_DEFAULT, ABOUT_DEFAULT } from '../server/admin/site-document.js';
import { skillLogoFor } from '../shared/skill-logos.js';

const site = (cats, extra = {}) => ({ skills: { enabled: true, title: 'Skills', intro: '', categories: cats }, ...extra });
const TECH = /react|node|robot|ros\b|arduino|python|docker|claude|ai\b|api|sql|cloudflare|power bi|tensorflow|lottie/i;

test('the built-in skills are design and graphics only, each with a logo', () => {
  const names = SKILLS_DEFAULT.categories.map(c => c.name);
  assert.deepEqual(names, ['Design', 'Motion design', 'Video', 'Arts']);
  for (const i of SKILLS_DEFAULT.categories.flatMap(c => c.items)){
    assert.ok(!TECH.test(i.name), `${i.name} is not a tech skill`);
    assert.ok(skillLogoFor(i), `${i.name} has a logo`);
  }
  assert.ok(!TECH.test(SKILLS_DEFAULT.intro));
  assert.ok(!/engineer|full-stack|robot|react|node\.js|power bi/i.test(ABOUT_DEFAULT.bio), 'the bio is about design');
  assert.ok(!ABOUT_DEFAULT.journey.steps.some(s => /robot|full-stack|ui \/ ux/i.test(s.title)));
});

test('a saved list loses its tech, web, AI and robotics skills once, and keeps the owner design skills and edits', () => {
  const before = site([
    { name: 'Design', icon: 'design', items: [{ name: 'Photoshop', note: 'mine' }, { name: 'Lettering by hand' }] },
    { name: 'Motion design', icon: 'motion', items: [{ name: 'After Effects' }, { name: 'Lottie & web motion' }] },
    { name: 'Frontend', icon: 'frontend', items: [{ name: 'React' }, { name: 'My own widget' }] },
    { name: 'robotics', icon: 'tools', items: [{ name: 'ROS' }] },
    { name: 'Extras', icon: 'star', items: [{ name: 'Docker' }] } ]);
  const after = addSkills(before);
  assert.deepEqual(after.skills.categories.map(c => c.name), ['Design', 'Motion design'], 'tech categories go, and a category left empty goes too');
  assert.deepEqual(after.skills.categories[0].items.map(i => i.name), ['Photoshop', 'Lettering by hand'], 'design skills the owner added stay');
  assert.equal(after.skills.categories[0].items[0].note, 'mine', 'owner edits are kept');
  assert.deepEqual(after.skills.categories[1].items.map(i => i.name), ['After Effects']);
  assert.equal(after.skillsAdded, SKILLS_ADDITIONS.id);
  assert.equal(addSkills(after), null, 'never runs twice (so a skill the owner adds back stays)');
});

test('the About story: the old built-in bio and journey become the design ones; a custom journey only loses the tech steps', () => {
  const old = { bio: SKILLS_ADDITIONS.about.oldBio, journey: { enabled: true, since: 2021, steps: SKILLS_ADDITIONS.about.oldSteps.map(title => ({ title, text: 'x' })) } };
  const a = addSkills({ about: old });
  assert.equal(a.about.bio, ABOUT_DEFAULT.bio);
  assert.deepEqual(a.about.journey.steps, ABOUT_DEFAULT.journey.steps);
  assert.equal(a.about.journey.since, 2021);
  assert.ok(!('skills' in a), 'a document without saved skills keeps showing the built-in ones');

  const mine = { bio: 'My own words.', journey: { enabled: true, since: 2020, steps: [{ title: 'Posters', text: 'a' }, { title: 'Robotics & AI', text: 'b' }, { title: 'Now', text: 'c' }] } };
  const b = addSkills(site([{ name: 'Design', icon: 'design', items: [{ name: 'Photoshop' }] }], { about: mine }));
  assert.equal(b.about.bio, 'My own words.', 'a custom bio is never rewritten');
  assert.deepEqual(b.about.journey.steps.map(s => s.title), ['Posters', 'Now']);
});

test('nothing to change means no write, and a portal save marks the cleanup as done', async () => {
  const { validateSiteDocument } = await import('../server/admin/site-document.js');
  assert.equal(addSkills(site(structuredClone(SKILLS_DEFAULT.categories))), null);
  assert.equal(addSkills({ folders: [] }), null, 'nothing saved: nothing to do');
  const { readFileSync } = await import('node:fs');
  const seed = JSON.parse(readFileSync(new URL('../server/data/portfolio.json', import.meta.url), 'utf8'));
  assert.equal(validateSiteDocument({ ...seed }, seed, seed).skillsAdded, SKILLS_ADDITIONS.id);
});
