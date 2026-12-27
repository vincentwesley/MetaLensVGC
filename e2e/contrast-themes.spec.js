// v1.23.17: Windows contrast themes drop backgrounds and shadows. What is chosen, how full a bar is and whether a switch
// is on must still be visible. Also: the Teambuilder's list never runs under its own buttons at any window width.
import { test, expect } from '@playwright/test';

const seed = (page, draft) => page.addInitScript((d) => {
  localStorage.setItem('metalens.howtoDismissed', '1');
  if (d) localStorage.setItem('metalens.draft.v1', JSON.stringify(d));
}, draft);

test.describe('contrast themes', () => {
  test.use({ contextOptions: { forcedColors: 'active' } });

  /** Every chosen button on screen that looks the same as an unchosen one beside it. */
  const same = (page) => page.evaluate(() => {
    const look = (e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.outlineStyle, s.outlineWidth].join(); };
    const out = [];
    for (const attr of ['aria-pressed', 'aria-selected', 'aria-current']) for (const on of document.querySelectorAll(`[${attr}="true"]`)) {
      if (!on.checkVisibility()) continue;
      const off = [...on.parentElement.children].find((e) => e !== on && e.tagName === on.tagName && (e.getAttribute(attr) ?? 'false') === 'false');
      if (off && look(off) === look(on)) out.push(`${attr}: ${on.textContent.trim().slice(0, 30)}`);
    }
    return out;
  });

  test('chosen buttons, filled bars and switches can be told apart', async ({ page }) => {
    await seed(page);
    await page.goto('/#reg=M-C');
    await expect(page.locator('.usage-bar__fill').first()).toBeAttached();
    await expect(page.locator('[aria-label="Regulation"] [aria-pressed="true"]')).toHaveText('M-C');
    expect(await same(page)).toEqual([]);
    const bar = await page.evaluate(() => { const f = document.querySelector('.usage-bar__fill'); return [f, f.parentElement].map((e) => getComputedStyle(e).backgroundColor); });
    expect(bar[0]).not.toBe(bar[1]);
    await page.locator('.gear').click();
    expect(await same(page)).toEqual([]);
    const knob = await page.evaluate(() => [...document.querySelectorAll('.settings .toggle__track')].map((t) => [getComputedStyle(t).backgroundColor, getComputedStyle(t, '::after').backgroundColor]));
    expect(knob.length).toBeGreaterThan(1);
    for (const [track, dot] of knob) expect(dot).not.toBe(track);
  });

  test('the Teambuilder says which sort and which slot is chosen', async ({ page }) => {
    await seed(page);
    await page.goto('/#tool=teambuilder');
    await page.locator('.pl-row .tb-btn').first().click();
    await expect(page.locator('.tb-slot').first()).toBeVisible();
    await page.locator('.tb-slot').first().click();
    expect(await same(page)).toEqual([]);
  });
});

test('the Teambuilder list never runs under its own buttons, from 900 to 1440 px', async ({ page }) => {
  await seed(page);
  await page.goto('/#tool=teambuilder');
  await expect(page.locator('.pl-row .tb-btn').first()).toBeVisible();
  const bad = [];
  for (let width = 900; width <= 1440; width += 20) {
    await page.setViewportSize({ width, height: 800 });
    const over = await page.evaluate(() => {
      const row = document.querySelector('.pl-row:not(.pl-row--head)'), acts = row.querySelector('.pl-acts').getBoundingClientRect(), bst = row.querySelector('.pl-c-bst');
      const g = document.createRange(); g.selectNodeContents(bst); const r = g.getBoundingClientRect();
      return Math.round(Math.max(r.right, bst.getBoundingClientRect().right) - acts.left);
    });
    if (over > 0) bad.push(`${width}px: ${over}px under the buttons`);
  }
  expect(bad).toEqual([]);
});
