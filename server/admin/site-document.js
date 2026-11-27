// Validation for the portfolio document the homepage renders (settings key 'site'). Ported from the
// old creator server with the same rules; uploads are now checked against our own media bucket
// (isOwnMediaUrl) instead of a local uploads folder. Bad input is refused, never silently dropped,
// so an edit can't quietly disappear.
import { HttpError } from '../core/http.js';
import { isOwnMediaUrl } from './catalog.js';
import { SKILL_LOGOS } from '../../shared/skill-logos.js';
import { ABOUT_DEFAULT, ABOUT_LIMITS } from '../../shared/about-default.js';

import { FONT_NAMES } from '../../shared/fonts.js';
import { introVersion, cleanBubbles, cleanWorld } from '../../shared/intros.js';
import { SOUND_EVENT_IDS, SOUND_CATEGORIES, SOUND_LIBRARY, SOUND_DEFAULTS } from '../../shared/sounds.js';

export const FONT_CHOICES = FONT_NAMES;   // the shared library (studio, portal, homepage) + system-ui
export const SOCIAL_ICONS = ['behance', 'instagram', 'x', 'linkedin', 'youtube', 'website', 'email'];
export const ANIM_PRESETS = ['fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'scale-in', 'pop'];
export const ANIM_EASINGS = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'bounce'];
export const ANIM_TRIGGERS = ['load', 'scroll'];
export const DRAGGABLE_IDS = ['assistant-launcher', 'site-notice', 'portfolio-title', 'portfolio-intro', 'contact-title', 'contact-intro', 'about-headline', 'about-tagline', 'about-caption', 'about-journey', 'about-bio-text', 'about-stats'];
const TEXT_DRAGGABLE_IDS = ['portfolio-title', 'portfolio-intro', 'contact-title', 'contact-intro', 'about-headline', 'about-tagline', 'about-caption', 'about-bio-text'];
export const TEXT_WEIGHTS = [300, 400, 500, 600, 700, 800];
export const TEXT_ALIGNS = ['left', 'center', 'right'];
export const LAYOUT_BREAKPOINTS = ['mobile', 'tablet', 'desktop'];
export const DETAIL_FIELDS = { creatorName: 80, tagline: 160, portfolioTitle: 100, portfolioIntro: 500, contactTitle: 100, contactIntro: 1000, openLabel: 60, closeLabel: 60, projectLabel: 60, contactButton: 60 };

const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const bad = (msg) => new HttpError(400, msg);
// About numbers shown until the owner sets their own (Content > Site text)
export const STATS_DEFAULT = { enabled: true, items: [{ label: 'Projects', value: 150, suffix: '+' }, { label: 'Delivered', value: 120, suffix: '+' }, { label: 'Happy clients', value: 60, suffix: '+' }, { label: 'Years', value: 6, suffix: '+' }] };
// About > Skills: a resume-style board, one card per category. Each skill shows a logo tile (a short code on
// its colour), a 0-5 level (0 hides the meter) and a one-line note. The homepage keeps an identical copy
// (DEFAULT_SKILLS in index.html) for its first paint, before /api/portfolio answers.
// The icon list stays wide so documents saved earlier still validate; the defaults are design and graphics only.
export const SKILL_ICONS = ['design', 'arts', 'motion', 'video', 'ai', 'languages', 'frontend', 'backend', 'database', 'apis', 'tools', 'star'];
const sk = (name, code, color, level, note) => ({ name, code, color, level, note, logo: '', logoUrl: '' });
export const SKILLS_DEFAULT = {
  enabled: true, title: 'Skills', intro: 'Design, motion and video: the tools and crafts behind every frame',
  categories: [
    { name: 'Design', icon: 'design', items: [
      sk('Photoshop', 'Ps', '#31A8FF', 5, 'Compositing and retouching every key-art layer'),
      sk('Illustrator', 'Ai', '#FF9A00', 4, 'Vector typography and title treatments'),
      sk('InDesign', 'Id', '#FF3366', 3, 'Press kits and print-ready layouts'),
      sk('Blender', 'Bl', '#E87D0D', 3, '3D modelling, lighting and renders'),
      sk('Figma', 'Fg', '#A259FF', 4, 'Campaign layouts and social deliverable systems') ] },
    { name: 'Motion design', icon: 'motion', items: [
      sk('After Effects', 'Ae', '#9999FF', 4, 'Motion posters, title animation and compositing'),
      sk('Motion posters', 'Mp', '#C792FF', 4, 'Key art brought to life for launches'),
      sk('Kinetic typography', 'Kt', '#7FD4FF', 4, 'Titles, credits and lyric sequences') ] },
    { name: 'Video', icon: 'video', items: [
      sk('Premiere Pro', 'Pr', '#EA77FF', 4, 'Teasers, promos and social cut-downs'),
      sk('Adobe Media Encoder', 'Me', '#8F8FFF', 4, 'Batch exports for every platform and format'),
      sk('Teaser & promo edits', 'Te', '#FF7A59', 4, 'Pacing, music and story in seconds'),
      sk('Social cut-downs', 'Sc', '#FFB347', 4, 'Reels, shorts and stories from one master') ] },
    { name: 'Arts', icon: 'arts', items: [
      sk('Movie posters', 'Po', '#FF9438', 5, 'Theatrical key art from first look to release'),
      sk('Typography', 'Ty', '#E8AA82', 5, 'Custom title logos and lettering'),
      sk('Photo manipulation', 'Pm', '#FF6B4A', 5, 'Blending stars, sets and effects into one frame'),
      sk('Digital painting', 'Dp', '#C9864F', 4, 'Painted skies, light and texture passes'),
      sk('Campaign design', 'Cd', '#FFD9B8', 4, 'One look across every format') ] }
  ]
};
export const SKILL_LIMITS = { categories: 14, items: 24 };

export { ABOUT_DEFAULT, ABOUT_LIMITS };
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
// a YouTube video id from an id, a watch link, a youtu.be link or a shorts/embed link; '' when it is none of those
export function youtubeId(v){
  const t = text(v, 300);
  if (YT_ID.test(t)) return t;
  try {
    const u = new URL(t);
    if (/(^|\.)youtu\.be$/.test(u.hostname)){ const id = u.pathname.slice(1, 12); return YT_ID.test(id) ? id : ''; }
    if (/(^|\.)youtube\.com$/.test(u.hostname)){
      const q = u.searchParams.get('v'); if (q && YT_ID.test(q)) return q;
      const m = /^\/(shorts|embed|live)\/([A-Za-z0-9_-]{11})/.exec(u.pathname); return m ? m[2] : '';
    }
  } catch { /* not a link */ }
  return '';
}
const isImageUrl = (u) => isOwnMediaUrl(u) && /\.(png|jpe?g|webp|avif)$/i.test(u);
const isFontUrl = (u) => isOwnMediaUrl(u) && /\/fonts\/[A-Za-z0-9_-]+\.(woff2|woff|ttf|otf)$/i.test(u);
function httpUrl(u){ try { return ['https:', 'http:'].includes(new URL(u).protocol); } catch { return false; } }

// `current` is the stored document, `seed` the shipped one: an image without its own upload must be
// one of the site's exported originals (known widths), found in either.
/** one-time changes to sites that already have their own saved skills / About story (once, by id; see handlers/public.js).
 *  The portfolio is design and graphics only: tech, web, AI and robotics skills and journey steps are removed. */
export const SKILLS_ADDITIONS = { id: 'skills-2026-11-design-only',
  categories: [],
  moves: [],
  first: [],
  remove: {
    categories: ['AI & generative', 'AI tools', 'Languages', 'Frontend', 'Backend', 'Database', 'APIs', 'DevOps & tools', 'Robotics', 'Data & ML', 'Python libraries'],
    items: ['Lottie & web motion', 'Adobe Firefly', 'Generative Fill', 'AI-assisted upscaling', 'Claude', 'Claude Code', 'Codex', 'Antigravity', 'GitHub Copilot',
      'JavaScript', 'TypeScript', 'Python', 'HTML', 'CSS', 'SQL', 'React', 'Three.js', 'GSAP', 'Vite', 'Tailwind CSS', 'Streamlit',
      'Node.js', 'Cloudflare Workers', 'Vercel', 'Render', 'Netlify', 'PostgreSQL', 'SQLite', 'Cloudflare D1', 'Cloudflare R2', 'Supabase', 'Firebase',
      'REST APIs', 'Razorpay', 'AI APIs', 'Webhooks', 'Email (SMTP)', 'ipstack', 'Docker', 'Kubernetes', 'CI/CD pipelines', 'Playwright', 'Linux',
      'Networking', 'Git', 'GitHub', 'Cloudflared', 'ROS', 'RViz', 'Model training', 'Inference', 'Validation', 'Datasets', 'Vision-based navigation',
      'Sensor integrations', 'Arduino Nano', 'Power BI', 'NumPy', 'pandas', 'Matplotlib', 'OpenCV', 'scikit-learn', 'TensorFlow', 'PyTorch', 'Flask']
  },
  about: {
    // the earlier built-in bio is replaced only when the owner never changed it; a custom bio is the owner's to edit
    oldBio: "I'm Kethan, based in India, working where art meets engineering. Since 2021 I have shaped the look of film campaigns and publicity for major theatrical releases across Indian and Hollywood cinema, and crafted interfaces and brand systems that feel effortless to use. On the engineering side I build full-stack web and application products with React, Node.js and cloud platforms, backed by APIs, databases and AI integrations. That technical grounding extends into robotics: ROS, Arduino Nano, sensor integration, vision-based navigation and model training, with Power BI turning raw data into clear stories. Every project is held to one standard: striking on screen and dependable underneath. Open to freelance work and full-time roles.",
    // the earlier built-in journey is replaced as a whole when its steps are still the built-in ones
    oldSteps: ['Graphic design', 'UI / UX design', 'Full-stack & apps', 'Robotics & AI', 'Now'],
    // otherwise these steps are dropped from the owner's journey
    dropSteps: ['UI / UX design', 'Full-stack & apps', 'Robotics & AI']
  }
};

export function validateSiteDocument(input, current, seed){
  if (!input || typeof input !== 'object') throw bad('Send the whole portfolio document.');
  if (!Array.isArray(input.folders) || input.folders.length > 30 || !Array.isArray(input.images) || input.images.length > 300) throw bad('Use up to 30 folders and 300 images.');
  const folders = input.folders.map(f => text(f, 70));
  if (folders.some(f => !f) || new Set(folders).size !== folders.length) throw bad('Folder names must be unique and not empty.');

  const details = {};
  for (const [key, max] of Object.entries(DETAIL_FIELDS)){
    details[key] = text(input.details?.[key], max);
    if (!details[key]) throw bad('Fill in every portfolio text field.');
  }
  const rawFonts = Array.isArray(input.details?.customFonts) ? input.details.customFonts : [];
  if (rawFonts.length > 20) throw bad('Use up to 20 custom fonts.');
  const customFonts = [];
  for (const f of rawFonts){
    if (!f || typeof f !== 'object') throw bad('Invalid custom font.');
    const family = text(f.family, 60);
    if (!family || !/^[A-Za-z0-9 _-]+$/.test(family)) throw bad('Font names may only use letters, numbers, spaces, - and _.');
    if (customFonts.some(x => x.family === family) || FONT_CHOICES.includes(family)) throw bad('Each custom font needs a unique name.');
    const url = text(f.url, 600);
    if (!isFontUrl(url)) throw bad('Upload this font before saving.');
    customFonts.push({ family, url });
  }
  details.aboutCaption = text(input.details?.aboutCaption, 80);   // optional: blank = the built-in line
  details.customFonts = customFonts;
  const allowedFonts = [...FONT_CHOICES, ...customFonts.map(f => f.family)];
  details.headingFont = allowedFonts.includes(input.details?.headingFont) ? input.details.headingFont : 'Fraunces';
  details.bodyFont = allowedFonts.includes(input.details?.bodyFont) ? input.details.bodyFont : 'Manrope';
  const scale = Number(input.details?.textScale);
  details.textScale = Number.isFinite(scale) ? Math.min(1.2, Math.max(0.85, scale)) : 1;
  const blur = Number(input.details?.glassBlur);
  details.glassBlur = Number.isFinite(blur) ? Math.min(40, Math.max(0, blur)) : 18;
  const accent = text(input.details?.accentColor, 20);
  details.accentColor = /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : '#FF9438';
  const favicon = text(input.details?.faviconUrl, 600);
  if (favicon && !isImageUrl(favicon)) throw bad('Upload the favicon image before saving.');
  details.faviconUrl = favicon;

  const elementStyles = {};
  if (input.elementStyles && typeof input.elementStyles === 'object'){
    for (const [id, style] of Object.entries(input.elementStyles)){
      if (!DRAGGABLE_IDS.includes(id)) throw bad('Unknown styled element: ' + id.slice(0, 40));
      if (!style || typeof style !== 'object') continue;
      const clean = {};
      if (style.font){ if (!allowedFonts.includes(style.font)) throw bad(`Unknown font for ${id}.`); clean.font = style.font; }
      if (style.color){ const c = text(style.color, 20); if (!/^#[0-9a-fA-F]{6}$/.test(c)) throw bad('Colours must be a 6-digit hex value.'); clean.color = c; }
      const weight = Number(style.weight), spacing = Number(style.spacing), lh = Number(style.lineHeight);
      if (TEXT_WEIGHTS.includes(weight)) clean.weight = weight;
      if (TEXT_ALIGNS.includes(style.align)) clean.align = style.align;
      const indent = Number(style.indent);
      if (style.indent !== undefined && style.indent !== '' && Number.isFinite(indent)) clean.indent = Math.min(6, Math.max(0, Math.round(indent * 10) / 10));   // first-line indent, in em
      if (style.spacing !== undefined && style.spacing !== '' && Number.isFinite(spacing)) clean.spacing = Math.min(0.4, Math.max(-0.1, Math.round(spacing * 100) / 100));
      if (style.lineHeight !== undefined && style.lineHeight !== '' && Number.isFinite(lh)) clean.lineHeight = Math.min(2.6, Math.max(0.9, Math.round(lh * 100) / 100));
      if (style.animation && typeof style.animation === 'object' && ANIM_PRESETS.includes(style.animation.preset)){
        const d = Number(style.animation.duration), dl = Number(style.animation.delay);
        clean.animation = {
          preset: style.animation.preset,
          duration: Number.isFinite(d) ? Math.min(3000, Math.max(100, Math.round(d))) : 600,
          delay: Number.isFinite(dl) ? Math.min(3000, Math.max(0, Math.round(dl))) : 0,
          easing: ANIM_EASINGS.includes(style.animation.easing) ? style.animation.easing : 'ease-out',
          trigger: ANIM_TRIGGERS.includes(style.animation.trigger) ? style.animation.trigger : 'scroll'
        };
      }
      if (Object.keys(clean).length) elementStyles[id] = clean;
    }
  }

  const socialLinks = [];
  if (Array.isArray(input.socialLinks)){
    if (input.socialLinks.length > 8) throw bad('Use up to 8 social links.');
    for (const l of input.socialLinks){
      if (!l || typeof l !== 'object') throw bad('Invalid social link.');
      const label = text(l.label, 60), url = text(l.url, 300), icon = SOCIAL_ICONS.includes(l.icon) ? l.icon : 'website';
      if (!label || !url) throw bad('Each social link needs a label and a link.');
      if (icon === 'email'){ if (!/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(url)) throw bad('Email links must start with mailto: and include a valid address.'); }
      else if (!httpUrl(url)) throw bad('Social links must start with https://, http:// or mailto:.');
      socialLinks.push({ label, url, icon });
    }
  }

  const logo = text(input.branding?.logoUrl, 600);
  if (logo && !isImageUrl(logo)) throw bad('Upload the logo image before saving.');
  const branding = { enabled: !!input.branding?.enabled, logoUrl: logo };
  if (branding.enabled && !branding.logoUrl) throw bad('Upload a logo image before turning it on.');

  // plain text only: the homepage sets it with textContent, never as HTML
  // the announcement: a tab on the side of the screen that slides open by itself, then tucks away after a few seconds
  // (visitors can open it again, or pin it open); 'banner' keeps the old strip at the top
  const n = input.notice && typeof input.notice === 'object' ? input.notice : {};
  const autoClose = Number(n.autoClose);
  const noticeLink = text(n.linkUrl, 300);
  if (noticeLink && !httpUrl(noticeLink) && !/^\/[^\s]*$/.test(noticeLink)) throw bad('The announcement link must start with https://, http:// or /.');
  const notice = { enabled: !!n.enabled, text: text(n.text, 220), tone: ['warning', 'success', 'offer'].includes(n.tone) ? n.tone : 'info',
    style: n.style === 'banner' ? 'banner' : 'tab', side: n.side === 'left' ? 'left' : 'right', title: text(n.title, 40) || 'Announcement',
    autoClose: Number.isFinite(autoClose) ? Math.min(30, Math.max(0, Math.round(autoClose))) : 6, linkLabel: text(n.linkLabel, 30), linkUrl: noticeLink };
  if (notice.enabled && !notice.text) throw bad('Add announcement text before turning it on, or turn it off.');
  // the announcement list (Studio > Announcements): each one on or off, optionally only between two dates; the site shows
  // the ones live right now, one after another in the tab (notice above keeps the tab's style, side and timing)
  const when = (v, label) => { if (!v) return ''; const d = new Date(String(v)); if (Number.isNaN(d.getTime())) throw bad(`Choose a valid ${label} date for the announcement, or leave it empty.`); return d.toISOString(); };
  const announcements = (Array.isArray(input.announcements) ? input.announcements : []).slice(0, 12).map((a, i) => {
    if (!a || typeof a !== 'object') throw bad('Invalid announcement.');
    const link = text(a.linkUrl, 300);
    if (link && !httpUrl(link) && !/^\/[^\s]*$/.test(link)) throw bad('Announcement links must start with https://, http:// or /.');
    const item = { id: /^[a-z0-9-]{4,40}$/i.test(String(a.id || '')) ? String(a.id) : `a${Date.now().toString(36)}${i}`, enabled: a.enabled !== false,
      title: text(a.title, 40), text: text(a.text, 220), tone: ['warning', 'success', 'offer'].includes(a.tone) ? a.tone : 'info',
      linkLabel: text(a.linkLabel, 30), linkUrl: link, startsAt: when(a.startsAt, 'start'), endsAt: when(a.endsAt, 'end') };
    if (item.enabled && !item.text) throw bad('Every announcement that is on needs some text.');
    if (item.startsAt && item.endsAt && item.endsAt <= item.startsAt) throw bad('An announcement must end after it starts.');
    return item;
  });
  const visibility = { navGallery: input.visibility?.navGallery !== false, navAbout: input.visibility?.navAbout !== false, autoFullscreen: input.visibility?.autoFullscreen === true, downloadFormat: input.visibility?.downloadFormat === 'jpeg' ? 'jpeg' : 'png', protectImages: input.visibility?.protectImages !== false };
  // Studio > Menu & features: which pages sit in the top bar, which items are in the ☰ menu, and whether the panda
  // shows (everything on unless switched off)
  for (const k of ['navContact', 'navStore', 'navTypography', 'menuTips', 'menuDemix', 'menuUpscaler', 'menuPortfolio', 'menuFullscreen', 'menuSound', 'panda']) visibility[k] = input.visibility?.[k] !== false;

  const layoutOverrides = {};
  for (const bp of LAYOUT_BREAKPOINTS){
    const src = input.layoutOverrides?.[bp], clean = {};
    if (src && typeof src === 'object'){
      for (const [id, pos] of Object.entries(src)){
        if (!DRAGGABLE_IDS.includes(id)) throw bad('Unknown layout element: ' + id.slice(0, 40));
        const bound = TEXT_DRAGGABLE_IDS.includes(id) ? 300 : 2000;
        const x = Number(pos?.x), y = Number(pos?.y), s = pos?.scale === undefined ? 1 : Number(pos.scale);
        if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > bound || Math.abs(y) > bound) throw bad('Layout position out of range.');
        if (!Number.isFinite(s) || s < 0.5 || s > 2.5) throw bad('Layout scale out of range.');
        const entry = { x, y, scale: s };
        if (TEXT_DRAGGABLE_IDS.includes(id) && pos?.width !== undefined && pos.width !== null && pos.width !== ''){
          const w = Number(pos.width);
          if (!Number.isFinite(w) || w < 120 || w > 2400) throw bad('Text width out of range.');
          entry.width = Math.round(w);
        }
        clean[id] = entry;
      }
    }
    layoutOverrides[bp] = clean;
  }

  const originals = new Map();
  for (const doc of [seed, current]) for (const i of (doc?.images || [])) if (!i.src && Array.isArray(i.widths) && i.widths.length) originals.set(i.slug, i);
  const images = [];
  for (const image of input.images){
    if (!image || typeof image !== 'object') throw bad('Invalid project.');
    const slug = text(image.slug, 100), title = text(image.title, 160), cat = text(image.cat, 70);
    if (!/^[a-zA-Z0-9_-]+$/.test(slug) || !title || !folders.includes(cat) || images.some(i => i.slug === slug)) throw bad('Each image needs a unique ID, a title and an existing folder.');
    const description = text(image.description, 4000), link = text(image.link, 2000);
    if (link && !httpUrl(link)) throw bad('Project links must start with https:// or http://.');
    if (image.technologies !== undefined && (!Array.isArray(image.technologies) || image.technologies.length > 20)) throw bad('Use up to 20 technology labels.');
    const technologies = (image.technologies || []).map(v => text(v, 60)).filter(Boolean);
    // how the picture sits on its stack card: the point that stays in view (0-100 each way) and a zoom; only stored when it differs from centred
    const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
    const fx = clamp(image.focusX, 0, 100, 50), fy = clamp(image.focusY, 0, 100, 50), zm = clamp(image.zoom, 1, 3, 1);
    const framing = fx !== 50 || fy !== 50 || zm !== 1 ? { focusX: Math.round(fx * 10) / 10, focusY: Math.round(fy * 10) / 10, zoom: Math.round(zm * 100) / 100 } : {};
    const archived = image.archived === true;   // archived = taken off the site but kept here to republish; it is hidden too
    // a small reference picture (the original, a sketch, the "before") that visitors can hold to compare on Featured Work
    const refSrc = image.reference && typeof image.reference === 'object' ? text(image.reference.src, 600) : '';
    if (refSrc && !isImageUrl(refSrc)) throw bad('Upload the reference image before saving.');
    const reference = refSrc ? { reference: { src: refSrc, label: text(image.reference.label, 30) || 'Reference' } } : {};
    const common = { id: slug, slug, title, cat, description, technologies, link, downloadable: image.downloadable !== false, hidden: image.hidden === true || archived, ...(archived ? { archived: true } : {}), ...framing, ...reference };
    const w = Number(image.width), h = Number(image.height);
    const dims = Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 && w <= 20000 && h <= 20000 ? { width: Math.round(w), height: Math.round(h) } : {};
    if (image.src){
      const src = text(image.src, 600);
      const exported = /^\/images\/([a-zA-Z0-9_-]+)-(480|768|1080|1600|2400|3840|full)\.webp$/.exec(src);
      if (!isImageUrl(src) && !(exported && originals.has(exported[1]))) throw bad('Upload this image before saving.');
      images.push({ ...common, ...dims, src, widths: [], full: 0 });
    } else {
      const original = originals.get(slug);
      if (!original) throw bad('Unknown original image: ' + slug);
      const { archived: _a, focusX: _x, focusY: _y, zoom: _z, reference: _r, ...plain } = original;   // the stored flags must not leak back once they are switched off
      images.push({ ...plain, ...common, ...dims });   // the size measured in the portal lets the mosaic lay out before pictures load
    }
  }
  // loop: the default for every stack; loops: a stack's own choice (true or false), kept only for folders that exist
  const stacks = { loop: input.stacks?.loop !== false, loops: {}, covers: {}, featured: [] };
  // featured: the stacks shown in About > Featured Work, in this order; the Portfolio below shows all the others (no stack twice)
  if (Array.isArray(input.stacks?.featured)) for (const f of input.stacks.featured) if (typeof f === 'string' && folders.includes(f) && !stacks.featured.includes(f) && stacks.featured.length < 8) stacks.featured.push(f);
  if (input.stacks?.loops && typeof input.stacks.loops === 'object'){
    for (const [folder, v] of Object.entries(input.stacks.loops)) if (folders.includes(folder) && typeof v === 'boolean') stacks.loops[folder] = v;
  }
  if (input.stacks?.covers && typeof input.stacks.covers === 'object'){
    for (const [folder, slug] of Object.entries(input.stacks.covers)) if (folders.includes(folder) && images.some(i => i.slug === slug && i.cat === folder)) stacks.covers[folder] = slug;
  }
  // mosaic: the Portfolio's all-pictures view (portal > Content > Mosaic): the default view, row height, gap and the
  // order the owner arranged (existing images only, no repeats). Only stored once set, so older documents stay as they were.
  const mz = input.stacks?.mosaic;
  if (mz && typeof mz === 'object'){
    const n = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : d; };
    const order = [];
    if (Array.isArray(mz.order)) for (const slug of mz.order) if (typeof slug === 'string' && images.some(i => i.slug === slug) && !order.includes(slug)) order.push(slug);
    stacks.mosaic = { view: mz.view === 'mosaic' ? 'mosaic' : 'stacks', rowHeight: n(mz.rowHeight, 140, 520, 280), gap: n(mz.gap, 0, 12, 2), order };
  }
  const featuredShow = validateFeaturedShow(input.featuredShow, folders, images);
  // The checkout pass (Studio > Checkout pass): label, logo, fonts and where things sit on the card.
  const pc = input.passCard && typeof input.passCard === 'object' ? input.passCard : {};
  const pickOf = (v, list, fb) => list.includes(v) ? v : fb;
  const num = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fb; };
  const passLogo = text(pc.logoUrl, 600);
  if (passLogo && !isImageUrl(passLogo)) throw bad('Upload the pass logo before saving.');
  const passCard = {
    label: text(pc.label, 24) || 'KA PASS',
    logoUrl: passLogo,
    logoSize: num(pc.logoSize, 16, 44, 24),
    showTag: pc.showTag !== false,
    tagText: text(pc.tagText, 30),
    titleFont: allowedFonts.includes(pc.titleFont) ? pc.titleFont : '',
    priceFont: allowedFonts.includes(pc.priceFont) ? pc.priceFont : '',
    textPosition: pickOf(pc.textPosition, ['bottom', 'center', 'top'], 'bottom'),
    pricePosition: pickOf(pc.pricePosition, ['right', 'left', 'below'], 'right'),
    stampText: text(pc.stampText, 12) || 'PAID',
    foil: pc.foil !== false,
    dim: num(pc.dim, 0, 90, 55),
    signatureText: text(pc.signatureText, 40) || 'Kethan Artzz',
    signatureFont: allowedFonts.includes(pc.signatureFont) ? pc.signatureFont : '',
    signatureSize: num(pc.signatureSize, 16, 60, 30),
    signatureTone: pickOf(pc.signatureTone, ['gold', 'white', 'ink', 'accent'], 'gold'),
    signatureAngle: num(pc.signatureAngle, -12, 12, -4),
    showSeal: pc.showSeal !== false,
    backEyebrow: text(pc.backEyebrow, 24) || 'License',
    licensedLabel: text(pc.licensedLabel, 24) || 'Licensed to',
    signLabel: text(pc.signLabel, 32) || 'Authorised signature',
    backNote: text(pc.backNote, 100),
    showTerms: pc.showTerms !== false,
  };
  // About > numbers (count up on the page): up to 6, each a label, a whole number and an optional suffix like "+".
  const st = input.stats && typeof input.stats === 'object' ? input.stats : null;
  const stats = st ? {
    enabled: st.enabled !== false,
    items: (Array.isArray(st.items) ? st.items : []).slice(0, 6).map(x => ({ label: text(x && x.label, 40), value: num(x && x.value, 0, 1e9, 0), suffix: text(x && x.suffix, 4), auto: !(x && x.auto === false) })).filter(x => x.label),
  } : structuredClone(STATS_DEFAULT);
  const skills = validateSkills(input.skills);
  const about = validateAbout(input.about);
  const sounds = validateSounds(input.sounds);
  const intro = { version: introVersion(input.intro?.version) };   // which homepage intro runs (Studio > Intro)
  const bubbles = cleanBubbles(input.intro?.bubbles); if (bubbles) intro.bubbles = bubbles;   // the V1 skill bubbles (only stored once customised)
  const world = cleanWorld(input.intro?.world); if (world) intro.world = world;   // Version 3's green world over the homepage (only stored once set)
  // a save from the portal makes the owner's skill list the authority: the one-time additions (handlers/public.js) never apply after it
  const skillsAdded = SKILLS_ADDITIONS.id;
  return { typeV2: true, details, folders, images, notice, announcements, visibility, stacks, featuredShow, layoutOverrides, branding, elementStyles, socialLinks, passCard, stats, skills, about, sounds, intro, skillsAdded };
}

// About > Featured Work as a showcase: rows that alternate sides (picture one side, words the other), each picture
// frame a "template" whose pictures cross-fade in place (no sliding). The owner picks the frame's shape and size,
// the order (in turn or shuffled), the pace, and the words beside it. Missing = the default showcase from the featured stacks.
export const FEATURED_RATIOS = ['auto', 'free', '4:5', '2:3', '3:4', '1:1', '4:3', '3:2', '16:9', '21:9'];
export const FEATURED_SIZES = ['auto', 's', 'm', 'l', 'free'];   // auto: sized from the pictures' own shape
export const FEATURED_LIMITS = { rows: 6, slides: 12, title: 80, eyebrow: 40, description: 600, ctaLabel: 30 };
export function validateFeaturedShow(input, folders, images){
  if (input === undefined || input === null) return null;
  if (typeof input !== 'object' || Array.isArray(input)) throw bad('Invalid Featured Work settings.');
  const num = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  const rows = [];
  for (const r of (Array.isArray(input.rows) ? input.rows : []).slice(0, FEATURED_LIMITS.rows)){
    if (!r || typeof r !== 'object') throw bad('Invalid Featured Work row.');
    const folder = text(r.folder, 70);
    if (!folders.includes(folder)) throw bad('Each Featured Work row needs an existing folder.');
    const slides = [];
    for (const s of (Array.isArray(r.slides) ? r.slides : [])){
      if (typeof s !== 'string' || slides.includes(s)) continue;
      if (!images.some(i => i.slug === s && !i.hidden)) continue;   // hidden or deleted since: it simply leaves the row (like stack covers)
      slides.push(s);
      if (slides.length >= FEATURED_LIMITS.slides) break;
    }
    const ctaUrl = text(r.ctaUrl, 300);
    if (ctaUrl && !httpUrl(ctaUrl) && !/^\/[^\s]*$/.test(ctaUrl)) throw bad('Featured Work button links must start with https://, http:// or /.');
    rows.push({ folder, slides, title: text(r.title, FEATURED_LIMITS.title), eyebrow: text(r.eyebrow, FEATURED_LIMITS.eyebrow), description: text(r.description, FEATURED_LIMITS.description),
      ratio: FEATURED_RATIOS.includes(r.ratio) ? r.ratio : 'auto', size: FEATURED_SIZES.includes(r.size) ? r.size : 'auto', side: ['auto', 'left', 'right'].includes(r.side) ? r.side : 'auto',
      ctaLabel: text(r.ctaLabel, FEATURED_LIMITS.ctaLabel), ctaUrl,
      // free size: the picture's share of the row (25-75%); free shape: any width:height
      width: Math.round(num(r.width, 25, 75, 50)), ratioW: Math.round(num(r.ratioW, 1, 100, 4) * 100) / 100, ratioH: Math.round(num(r.ratioH, 1, 100, 5) * 100) / 100 });
  }
  return { enabled: input.enabled !== false, order: input.order === 'random' ? 'random' : 'sequence', interval: Math.round(num(input.interval, 2, 15, 5) * 10) / 10,
    fade: Math.round(num(input.fade, 0.4, 4, 1.6) * 10) / 10, zoom: input.zoom === true, captions: input.captions !== false, rows };
}

// About > story. Missing (a document saved before the story was editable) means the defaults; bad values are refused.
// UI sounds (Creator Portal > Sounds): on by default for visitors or not, master and category volumes, and per event
// on/off, volume and the file (a built-in library sound by name, or an audio file uploaded to our own media bucket).
const ownMedia = (u) => { try { return isOwnMediaUrl(u); } catch { return false; } };   // a URL that can't be checked is refused
export function validateSounds(input){
  const s = input && typeof input === 'object' ? input : {};
  const vol = (v, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, Math.round(n * 100) / 100)) : d; };
  const out = { defaultOn: typeof s.defaultOn === 'boolean' ? s.defaultOn : SOUND_DEFAULTS.defaultOn, master: vol(s.master, SOUND_DEFAULTS.master), categories: {}, events: {} };
  const cats = s.categories && typeof s.categories === 'object' ? s.categories : {};
  for (const c of SOUND_CATEGORIES) if (cats[c.id] !== undefined) out.categories[c.id] = vol(cats[c.id], c.volume);
  const evs = s.events && typeof s.events === 'object' ? s.events : {};
  for (const id of SOUND_EVENT_IDS){
    const e = evs[id]; if (!e || typeof e !== 'object') continue;
    const clean = {};
    if (typeof e.on === 'boolean') clean.on = e.on;
    if (e.volume !== undefined) clean.volume = vol(e.volume, 0.3);
    if (typeof e.file === 'string' && e.file){
      if (SOUND_LIBRARY.includes(e.file)) clean.file = e.file;
      else if (/\.(mp3|webm|ogg|wav|m4a)$/i.test(e.file) && ownMedia(e.file)) clean.file = e.file;
      else throw bad(`The sound for “${id}” must be one from the library or a file you uploaded.`);
    }
    if (Object.keys(clean).length) out.events[id] = clean;
  }
  return out;
}

export function validateAbout(input){
  const D = ABOUT_DEFAULT;
  if (!input || typeof input !== 'object') return structuredClone(D);
  const bio = text(input.bio, 1600) || D.bio;
  const j = input.journey && typeof input.journey === 'object' ? input.journey : {};
  const since = Number(j.since);
  const rawSteps = Array.isArray(j.steps) ? j.steps : [];
  if (rawSteps.length > ABOUT_LIMITS.steps) throw bad(`Use up to ${ABOUT_LIMITS.steps} journey steps.`);
  const steps = [];
  for (const x of rawSteps){
    if (!x || typeof x !== 'object') throw bad('Invalid journey step.');
    const title = text(x.title, 40);
    if (!title) continue;                                       // an empty row is an unfinished edit, not an error
    steps.push({ title, text: text(x.text, 90) });
  }
  const journey = { enabled: j.enabled !== false, since: Number.isFinite(since) ? Math.min(2100, Math.max(1990, Math.round(since))) : D.journey.since, steps };
  const r = input.reel && typeof input.reel === 'object' ? input.reel : {};
  const rawVideos = Array.isArray(r.videos) ? r.videos : [];
  if (rawVideos.length > ABOUT_LIMITS.videos) throw bad(`Use up to ${ABOUT_LIMITS.videos} videos.`);
  const videos = [], seen = new Set();
  for (const v of rawVideos){
    if (!v || typeof v !== 'object') throw bad('Invalid video.');
    const raw = text(v.id, 300);
    if (!raw && !text(v.title, 120)) continue;                  // an empty row
    const id = youtubeId(raw);
    if (!id) throw bad('Paste a YouTube link or the 11-character video ID for each video.');
    if (seen.has(id)) continue;
    seen.add(id);
    const len = Number(v.len);
    videos.push({ id, len: Number.isFinite(len) ? Math.min(86400, Math.max(0, Math.round(len))) : 0, title: text(v.title, 120) });
  }
  const enabled = r.enabled !== false;
  if (enabled && !videos.length) throw bad('Add at least one video, or turn the clips section off.');
  const channelUrl = text(r.channelUrl, 300) || D.reel.channelUrl;
  if (!/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(channelUrl)) throw bad('The channel link must be a youtube.com link starting with https://.');
  let clipMin = Math.round(Number(r.clipMin)), clipMax = Math.round(Number(r.clipMax));
  if (!Number.isFinite(clipMin)) clipMin = D.reel.clipMin;
  if (!Number.isFinite(clipMax)) clipMax = D.reel.clipMax;
  clipMin = Math.min(30, Math.max(2, clipMin)); clipMax = Math.min(30, Math.max(clipMin, clipMax));
  const reel = { enabled, title: text(r.title, 60) || D.reel.title, intro: text(r.intro, 200), panelLabel: text(r.panelLabel, 30) || D.reel.panelLabel,
    panelText: text(r.panelText, 220), buttonLabel: text(r.buttonLabel, 40) || D.reel.buttonLabel, channelLabel: text(r.channelLabel, 40) || D.reel.channelLabel,
    channelUrl, clipMin, clipMax, videos };
  return { bio, journey, reel };
}

// About > Skills. Missing (a document saved before skills existed) means the defaults; anything sent is
// bounded and cleaned, and too many categories or skills are refused rather than silently cut.
export function validateSkills(input){
  if (!input || typeof input !== 'object') return structuredClone(SKILLS_DEFAULT);
  const cats = Array.isArray(input.categories) ? input.categories : [];
  if (cats.length > SKILL_LIMITS.categories) throw bad(`Use up to ${SKILL_LIMITS.categories} skill categories.`);
  const categories = [];
  for (const c of cats){
    if (!c || typeof c !== 'object') throw bad('Invalid skill category.');
    const name = text(c.name, 40);
    if (!name) throw bad('Each skill category needs a name.');
    const raw = Array.isArray(c.items) ? c.items : [];
    if (raw.length > SKILL_LIMITS.items) throw bad(`Use up to ${SKILL_LIMITS.items} skills in ${name}.`);
    const items = [];
    for (const x of raw){
      if (!x || typeof x !== 'object') throw bad('Invalid skill.');
      const itemName = text(x.name, 40);
      if (!itemName) continue;                                   // an empty row is an unfinished edit, not an error
      const color = text(x.color, 20), level = Number(x.level);
      const logoUrl = text(x.logoUrl, 600);
      if (logoUrl && !isImageUrl(logoUrl)) throw bad(`Upload the logo for ${itemName} before saving.`);
      const logo = text(x.logo, 30);   // '' = match the name, 'none' = letters only, else a library logo
      if (logo && logo !== 'none' && !Object.prototype.hasOwnProperty.call(SKILL_LOGOS, logo)) throw bad(`Pick a logo from the list for ${itemName}.`);
      items.push({ name: itemName, code: text(x.code, 3), logo, color: /^#[0-9a-fA-F]{6}$/.test(color) ? color.toUpperCase() : '',
        level: Number.isFinite(level) ? Math.min(5, Math.max(0, Math.round(level))) : 0, note: text(x.note, 140), logoUrl });
    }
    categories.push({ name, icon: SKILL_ICONS.includes(c.icon) ? c.icon : 'star', items });
  }
  return { enabled: input.enabled !== false, title: text(input.title, 60) || SKILLS_DEFAULT.title, intro: text(input.intro, 200), categories };
}
