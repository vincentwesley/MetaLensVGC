// Keyboard activation for custom clickable elements. Rows and cards made
// focusable with tabIndex = 0 get Enter / Space => click (Shift / Alt carried
// over, so Shift+Enter adds a NOT chip like Shift+click). Elements with their
// own key handling call preventDefault and are left alone; native controls
// already do this themselves.
const NATIVE = /^(A|BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY|OPTION|LABEL)$/;

export function installKeyActivation(root = document) {
  root.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || (e.key !== 'Enter' && e.key !== ' ')) return;
    const t = e.target;
    if (!(t instanceof HTMLElement) || NATIVE.test(t.tagName) || t.isContentEditable) return;
    if (t.getAttribute('tabindex') !== '0') return;
    e.preventDefault();
    t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: e.shiftKey, altKey: e.altKey }));
  });
}

// The "Skip to main content" link. A plain #main link would put "main" in the address, which is where the whole view
// lives (state-core.js), so it reset every filter and regulation and left the focus at the top. Move the focus instead.
export function installSkipLink(root = document) {
  const link = root.querySelector('a.skip-link[href="#main"]');
  const main = root.getElementById('main');
  if (!link || !main) return;
  link.addEventListener('click', (e) => {
    e.preventDefault();
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1'); // focusable by script only, not a Tab stop
    main.focus({ preventScroll: true });
    main.scrollIntoView({ block: 'start' });
  });
}
