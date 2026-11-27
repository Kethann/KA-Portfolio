// The default About story (bio, journey, promo-cut clips). One definition, imported by the server (validation, defaults) and the
// portal (editor fallback). The homepage embeds an identical copy in index.html for its first paint.
export const ABOUT_LIMITS = { steps: 8, videos: 12 };
export const ABOUT_DEFAULT = {
  bio: "I'm Kethan, a visual designer based in India. Since 2021 I have shaped the look of film campaigns and publicity for major theatrical releases across Indian and Hollywood cinema: first-look posters, key art, title typography, motion posters and the social campaigns that carry them to every screen. My work blends photo manipulation, digital painting and custom lettering into frames that stop the scroll and still hold up on a billboard. Every piece is held to one standard: striking at first glance and rich in detail up close. Open to freelance work and full-time roles.",
  journey: { enabled: true, since: 2021, steps: [
    { title: 'Graphic design', text: 'Movie campaigns & publicity design' },
    { title: 'Key art & typography', text: 'Title logos, lettering & key art' },
    { title: 'Motion & video', text: 'Motion posters, teasers & promo cuts' },
    { title: 'Now', text: 'Designing for the big screen and beyond' } ] },
  reel: { enabled: true, title: 'Promo Cuts', intro: 'Random clips from my YouTube channel: a few seconds of each, never the full video',
    panelLabel: 'Now playing', panelText: 'Short promo and teaser cuts, trimmed to the beat. Every visit plays different seconds from a different video.',
    buttonLabel: 'Watch the full video', channelLabel: 'Visit the channel', channelUrl: 'https://www.youtube.com/@KethanArtzz', clipMin: 5, clipMax: 8,
    videos: [
      { id: 'rgxPPGUK5Fc', len: 28, title: 'Shyam Singha Roy | Sirivennela' },
      { id: 'F_O7xqGm-Ug', len: 69, title: 'Rudhira Haara x Man of Masses NTR | Bagheera' },
      { id: 'N1g7TeYWdM0', len: 109, title: 'Shyam Singha Roy | Nani | Sai Pallavi | Sirivennela' } ] }
};
