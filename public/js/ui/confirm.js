// "Are you sure?" dialog for destructive actions (remove a player, clear the board, delete a team or plan, replace
// a board with a league template). Cancel is focused, so Enter or Escape keeps things as they are.
// The dialog lives on <body> and is never re-rendered, so it can't get stuck on screen.
let dlg = null;
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/** Resolves true when the user presses the confirm button, false otherwise. */
export function confirmDialog({ title, body = '', ok = 'Yes', cancel = 'Cancel', danger = true } = {}) {
  if (!dlg) {
    dlg = el('dialog', 'tb-dialog cf-dialog');
    dlg.setAttribute('aria-labelledby', 'cf-title');
    dlg.setAttribute('aria-describedby', 'cf-body');
    document.body.appendChild(dlg);
  }
  if (dlg.open) dlg.close('cancel');
  dlg.textContent = '';
  const h = el('h3', 'dr-h', title);
  h.id = 'cf-title';
  const p = el('p', 'cf-body', body);
  p.id = 'cf-body';
  const row = el('div', 'tb-row cf-row');
  const no = el('button', 'tb-btn', cancel);
  no.type = 'button';
  const yes = el('button', danger ? 'tb-btn tb-btn--dangerfill' : 'tb-btn tb-btn--primary', ok);
  yes.type = 'button';
  row.append(no, yes);
  dlg.append(h, p, row);
  return new Promise((resolve) => {
    const done = (v) => { dlg.removeEventListener('close', onClose); if (dlg.open) dlg.close(); resolve(v); };
    const onClose = () => done(false);
    no.addEventListener('click', () => done(false));
    yes.addEventListener('click', () => done(true));
    dlg.addEventListener('close', onClose);
    dlg.showModal();
    no.focus();
  });
}
