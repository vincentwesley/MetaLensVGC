// Applies saved look prefs before first paint (plain script: CSP forbids inline).
try {
  const p = JSON.parse(localStorage.getItem('metalens.prefs'));
  const ok = { skin: ['pro', 'retro', 'glass', 'paper', 'terminal', 'soft'], theme: ['dark', 'light', 'auto'], palette: ['grass', 'ghost', 'water', 'fire', 'fairy', 'electric', 'steel'] };
  const root = document.documentElement;
  for (const k in ok) if (k !== 'skin') if (p && ok[k].includes(p[k])) root.setAttribute('data-' + k, p[k]);
  if (p && ok.skin.includes(p.skin)) { // same mapping as state.js applyDom
    root.setAttribute('data-skin', p.skin === 'retro' ? 'retro' : 'pro');
    root.setAttribute('data-style', p.skin);
  }
  if (p && typeof p.anim === 'boolean') root.setAttribute('data-anim', p.anim ? 'on' : 'off');
} catch { /* no storage: defaults */ }
// Vin's Atelier logo form (credits sign-off), applied before paint.
try {
  const logo = localStorage.getItem('logo-form');
  if (logo === 'short' || logo === 'middle' || logo === 'long') document.documentElement.setAttribute('data-logo', logo);
} catch { /* defaults */ }
// Layout state that main.js would otherwise set after first paint (avoids layout shift): collapsed filter bar, dismissed tips.
try {
  const c = localStorage.getItem('metalens.filtersCollapsed');
  if (c == null ? matchMedia('(max-width: 700px), (max-height: 480px)').matches : c === '1') document.documentElement.setAttribute('data-filters-collapsed', '');
  if (localStorage.getItem('metalens.howtoDismissed') === '1') document.documentElement.setAttribute('data-howto-off', '');
} catch { /* defaults */ }
// A link straight to the Teambuilder: hide the dashboard and show the tool's loading line before first paint, so the
// page never flashes the dashboard (or only the Credits card) while the data loads. state.js takes over once ready.
try {
  if (/(?:^#|&)tool=(?:teambuilder|draft)(?:&|$)/.test(location.hash)) document.documentElement.setAttribute('data-tool', 'teambuilder');
} catch { /* defaults */ }
// Until the filter bar is built (main.js, after the manifest loads), wide screens hide what sits below it: the bar's
// final height depends on the width, skin and data, so the page would otherwise jump down when it fills in (CLS,
// v1.23.8). main.js clears this as soon as the bar is mounted; the timer is a fallback so a stuck load never hides the page.
try {
  const root = document.documentElement;
  if (!root.hasAttribute('data-tool')) {
    root.setAttribute('data-fb-pending', '');
    setTimeout(() => root.removeAttribute('data-fb-pending'), 6000);
  }
} catch { /* defaults */ }
// The two data files every visit needs, asked for right away instead of after main.js and everything it imports has
// loaded (js/data.js picks these up). A failure here is only a retry there.
try {
  window.__metalensEarly = {};
  const files = ['data/manifest.json', 'data/dex.json'];
  if (/[#&]tool=(teambuilder|draft)\b/.test(location.hash)) { // a Teambuilder link: its own files as well
    files.push('data/teambuilder.json');
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.href = 'js/tools/teambuilder.js';
    document.head.appendChild(link);
  }
  for (const path of files) {
    const job = fetch(path, { cache: 'no-cache' });
    job.catch(() => { delete window.__metalensEarly[path]; });
    window.__metalensEarly[path] = job;
  }
} catch { /* main.js loads them */ }
