// One small floating menu (the "⋯" and "Pick" buttons): a list of actions under its button. One menu at a time;
// it closes on a choice, Escape, a click outside, scroll or resize. Keyboard: arrows move, Enter picks.
let open = null;
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

export function closeMenu() {
  if (!open) return;
  const { menu, anchor, cleanup } = open;
  open = null;
  cleanup();
  menu.remove();
  anchor.setAttribute('aria-expanded', 'false');
}

/**
 * items: [{label, sub?, onClick, disabled?, danger?, current?} | {heading} | {divider: true}]
 * Opens under (or above, near the bottom) the anchor button.
 */
export function openMenu(anchor, items, { label = 'Actions' } = {}) {
  const same = open?.anchor === anchor;
  closeMenu();
  if (same) return;
  const menu = el('div', 'mn');
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', label);
  const btns = [];
  for (const it of items) {
    if (it.divider) { menu.appendChild(el('div', 'mn__div')); continue; }
    if (it.heading) { menu.appendChild(el('div', 'mn__head', it.heading)); continue; }
    const b = el('button', `mn__item${it.danger ? ' mn__item--danger' : ''}${it.current ? ' mn__item--current' : ''}`);
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.appendChild(el('span', 'mn__label', it.label));
    if (it.sub) b.appendChild(el('span', 'mn__sub', it.sub));
    if (it.disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
    b.addEventListener('click', () => { closeMenu(); it.onClick?.(); });
    menu.appendChild(b);
    btns.push(b);
  }
  document.body.appendChild(menu);
  const a = anchor.getBoundingClientRect();
  const w = menu.offsetWidth, h = menu.offsetHeight, m = 8;
  const left = Math.max(m, Math.min(a.right - w, innerWidth - w - m));
  const below = a.bottom + 4 + h <= innerHeight - m || a.top - 4 - h < m;
  menu.style.left = `${left}px`;
  menu.style.top = `${below ? a.bottom + 4 : a.top - 4 - h}px`;
  menu.style.maxHeight = `${Math.max(160, (below ? innerHeight - a.bottom : a.top) - 2 * m)}px`;
  anchor.setAttribute('aria-expanded', 'true');
  const onDown = (e) => { if (!menu.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(); anchor.focus(); return; }
    const live = btns.filter((b) => !b.disabled);
    const i = live.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = live.length;
      if (n) live[i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n].focus();
    } else if (e.key === 'Tab') closeMenu();
  };
  // The browser reports a scroll a moment late: one that ended before the tap must not close the menu it opened.
  const onMove = (e) => {
    const now = anchor.getBoundingClientRect();
    if (!menu.contains(e.target) && (now.top !== a.top || now.left !== a.left)) closeMenu();
  };
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', onMove, true);
  window.addEventListener('resize', closeMenu);
  open = {
    menu, anchor,
    cleanup() {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', closeMenu);
    },
  };
  (btns.find((b) => !b.disabled && b.classList.contains('mn__item--current')) || btns.find((b) => !b.disabled))?.focus({ preventScroll: true });
}
