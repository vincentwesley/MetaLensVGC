// Header "VGC | Showdown | Teambuilder | Draft" switch. Teambuilder and Draft are tools (state.tool), not a regulation family. The mode is derived from state.reg's family, so it round-trips
// through the URL; switching jumps to that family's default regulation and clears the chips.
import { regFamily } from '../lib/state-core.js';

export function mountModeSwitch(host, store, manifest) {
  const defaults = { vgc: manifest.current || 'M-C', showdown: manifest.currentShowdown || 'ND' };
  const wrap = document.createElement('div');
  wrap.className = 'segmented modeswitch';
  wrap.setAttribute('role', 'radiogroup');
  wrap.setAttribute('aria-label', 'Mode');
  const btns = {};
  for (const [fam, label] of [['vgc', 'VGC'], ['showdown', 'Showdown'], ['teambuilder', 'Teambuilder'], ['draft', 'Draft']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.mode = fam;
    b.addEventListener('click', () => {
      const s = store.get();
      if (fam === 'teambuilder' || fam === 'draft') {
        if (s.tool === fam) return;
        // The tools use Champions data: from Showdown mode they open on the current VGC regulation.
        store.set(regFamily(s.reg) === 'showdown' ? { tool: fam, reg: defaults.vgc, source: 'tournaments', chips: [], from: '', to: '' } : { tool: fam });
        return;
      }
      if (s.tool) { // leaving a tool: back to the dashboard (same regulation when it is the asked family)
        store.set(regFamily(s.reg) === fam ? { tool: '' } : { tool: '', reg: defaults[fam], source: fam === 'vgc' ? 'tournaments' : 'ladder', chips: [], from: '', to: '' });
        return;
      }
      if (regFamily(s.reg) === fam) return;
      store.set({ reg: defaults[fam], source: fam === 'vgc' ? 'tournaments' : 'ladder', chips: [], from: '', to: '' });
    });
    btns[fam] = b;
    wrap.appendChild(b);
  }
  function sync(s) {
    const fam = regFamily(s.reg);
    document.documentElement.dataset.family = fam;
    if (s.tool) document.documentElement.dataset.tool = s.tool; else delete document.documentElement.dataset.tool;
    const on = s.tool || fam;
    for (const [k, b] of Object.entries(btns)) b.setAttribute('aria-pressed', String(k === on));
  }
  sync(store.get());
  store.subscribe(sync);
  host.appendChild(wrap);
}
