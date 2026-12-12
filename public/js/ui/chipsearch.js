// One search box with filter chips, Showdown teambuilder style (and the same keys as the VGC Pokédex search):
// typing suggests Pokémon, types, abilities, moves and more; picking a suggestion adds a removable chip, picking a
// Pokémon searches for it by name. Backspace in an empty box removes the last chip. Classes reuse the Pokédex's
// .dex-sug / .dex-tag styles. Suggestions come from lib/filter-suggest.js.
import { suggestFilters } from '../lib/filter-suggest.js';

let seq = 0;
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/**
 * opts: { placeholder, label, groups(): [{kind,title,items,limit}], chipLabel(chip) -> [prefix, text],
 *   onChange({q, chips}), q, chips }
 * Returns { el, input, set({q, chips}), focus() }.
 */
export function chipSearch(opts) {
  const id = `cs-${++seq}`;
  let chips = [...(opts.chips || [])];
  let opt = [], active = -1, timer = null;
  const wrap = el('div', 'cs');
  const field = el('div', 'cs-field');
  const tags = el('div', 'cs-tags');
  const input = el('input', 'tb-input cs-input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = opts.placeholder || 'Search…';
  input.value = opts.q || '';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-label', opts.label || input.placeholder);
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', `${id}-sug`);
  const pop = el('div', 'dex-sug cs-sug');
  pop.id = `${id}-sug`;
  pop.setAttribute('role', 'listbox');
  pop.setAttribute('aria-label', 'Suggestions');
  pop.hidden = true;
  const clear = el('button', 'tb-btn tb-btn--icon cs-clear', '×');
  clear.type = 'button';
  clear.setAttribute('aria-label', 'Clear the search and every filter');
  clear.title = 'Clear the search and every filter';
  field.append(tags, input, clear);
  wrap.append(field, pop);

  const emit = () => { drawTags(); opts.onChange?.({ q: input.value, chips: [...chips] }); };
  function drawTags() {
    tags.textContent = '';
    for (const c of chips) {
      const [pre, txt] = opts.chipLabel(c);
      const b = el('button', 'dex-tag cs-tag');
      b.type = 'button';
      b.append(el('span', 'muted', pre ? `${pre}: ` : ''), el('span', null, txt), el('span', 'cs-tag__x', ' ×'));
      b.setAttribute('aria-label', `Remove filter ${pre ? `${pre} ` : ''}${txt}`);
      b.addEventListener('click', () => { chips = chips.filter((x) => x !== c); emit(); input.focus(); });
      tags.appendChild(b);
    }
    clear.hidden = !chips.length && !input.value;
  }
  function close() { pop.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; }
  function setActive(i) {
    active = i;
    opt.forEach((o, j) => o.setAttribute('aria-selected', String(j === i)));
    if (i >= 0) { input.setAttribute('aria-activedescendant', opt[i].id); opt[i].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  }
  function show() {
    const q = input.value.trim();
    pop.textContent = '';
    opt = [];
    if (!q) { close(); return; }
    const groups = suggestFilters(q, opts.groups(), { exclude: chips });
    for (const g of groups) {
      const grp = el('div', 'dex-sug__group');
      grp.setAttribute('role', 'group');
      grp.setAttribute('aria-label', g.title);
      grp.appendChild(el('div', 'dex-sug__head muted', g.title));
      for (const it of g.items) {
        const o = el('div', 'dex-sug__opt', it.label);
        o.id = `${id}-o${opt.length}`;
        o.setAttribute('role', 'option');
        o.setAttribute('aria-selected', 'false');
        o._item = it;
        o.addEventListener('mousedown', (e) => { e.preventDefault(); choose(o._item); });
        opt.push(o);
        grp.appendChild(o);
      }
      pop.appendChild(grp);
    }
    if (!opt.length) pop.appendChild(el('div', 'dex-sug__none muted', 'No filter matches. The list is searched by name.'));
    pop.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    setActive(-1);
  }
  function choose(it) {
    close();
    if (it.kind === 'pokemon') { input.value = it.value; emit(); return; }
    chips.push({ kind: it.kind, value: it.value });
    input.value = '';
    emit();
  }
  input.addEventListener('input', () => { emit(); clearTimeout(timer); timer = setTimeout(show, 50); });
  input.addEventListener('focus', () => { if (input.value.trim()) show(); });
  input.addEventListener('blur', () => setTimeout(close, 0));
  input.addEventListener('keydown', (e) => {
    const open = !pop.hidden && opt.length > 0;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (pop.hidden) show();
      if (!opt.length) return;
      e.preventDefault();
      const d = e.key === 'ArrowDown' ? 1 : -1;
      setActive(active < 0 ? (d > 0 ? 0 : opt.length - 1) : (active + d + opt.length) % opt.length);
    } else if (e.key === 'Enter' && open && active >= 0) {
      e.preventDefault();
      choose(opt[active]._item);
    } else if (e.key === 'Enter' && open && opt[0]._item.kind !== 'pokemon') {
      // Enter with nothing highlighted takes the first filter suggestion; a name stays a name search
      e.preventDefault();
      choose(opt[0]._item);
    } else if (e.key === 'Escape') {
      if (!pop.hidden) { e.stopPropagation(); close(); } else if (input.value) { e.stopPropagation(); input.value = ''; emit(); }
    } else if (e.key === 'Backspace' && !input.value && chips.length && input.selectionStart === 0) {
      e.preventDefault();
      chips.pop();
      emit();
    }
  });
  clear.addEventListener('click', () => { chips = []; input.value = ''; close(); emit(); input.focus(); });
  drawTags();

  return {
    el: wrap,
    input,
    set({ q, chips: c } = {}) { if (q != null) input.value = q; if (c) chips = [...c]; drawTags(); },
    focus() { input.focus(); },
  };
}
