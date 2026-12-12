// Team card image for the Draft tab: a canvas with a roster's names, types, points and total, in the page's colours.
// Text only on purpose: Pokémon sprites are shown from Showdown's server and are not copied into a file people share.
import { inkOn } from '../lib/contrast.js';

const W = 1080, PAD = 56, ROW = 76, HEAD = 196, FOOT = 120;

/**
 * data = teamCardData(...) from lib/draft.js. color(varName, fallback) reads a CSS custom property.
 * typeColors = TYPE_COLORS. font = a CSS font-family list (the page's body font). Returns a <canvas>.
 */
export function drawTeamCard(data, color, typeColors, font = 'Inter, system-ui, sans-serif') {
  const rows = Math.max(1, data.rows.length);
  const H = HEAD + rows * ROW + FOOT;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const bg = color('--surface-0', '#0d110e'), card = color('--surface-1', '#131913'), ink = color('--ink', '#e1ebd4');
  const muted = color('--muted', '#8e9d83'), accent = color('--accent', '#a6d65e'), frame = color('--frame', '#3c4c3e');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = card;
  g.fillRect(24, 24, W - 48, H - 48);
  g.strokeStyle = frame;
  g.lineWidth = 3;
  g.strokeRect(24, 24, W - 48, H - 48);
  g.fillStyle = accent;
  g.fillRect(24, 24, W - 48, 8);

  g.textBaseline = 'alphabetic';
  g.fillStyle = muted;
  g.font = `600 26px ${font}`;
  g.fillText('Reg M-D draft', PAD, 96);
  g.fillStyle = ink;
  g.font = `800 52px ${font}`;
  g.fillText(fit(g, data.name, W - PAD * 2 - 260), PAD, 152);
  g.textAlign = 'right';
  g.fillStyle = accent;
  g.font = `800 52px ${font}`;
  g.fillText(`${data.spent}${data.budget ? `/${data.budget}` : ''}`, W - PAD, 152);
  g.fillStyle = muted;
  g.font = `600 24px ${font}`;
  g.fillText(`${data.count} ${data.count === 1 ? 'pick' : 'picks'} · points`, W - PAD, 96);
  g.textAlign = 'left';

  let y = HEAD;
  if (!data.rows.length) {
    g.fillStyle = muted;
    g.font = `500 30px ${font}`;
    g.fillText('No picks yet', PAD, y + 48);
  }
  for (const r of data.rows) {
    g.fillStyle = frame;
    g.fillRect(PAD, y, W - PAD * 2, 2);
    g.fillStyle = ink;
    g.font = `700 34px ${font}`;
    const name = fit(g, r.label, 470);
    g.fillText(name, PAD, y + 50);
    let x = PAD + 500;
    g.font = `700 20px ${font}`;
    for (const t of r.types) {
      const fill = typeColors[t] || muted;
      const w = Math.ceil(g.measureText(t.toUpperCase()).width) + 24;
      g.fillStyle = fill;
      g.fillRect(x, y + 22, w, 36);
      g.fillStyle = inkOn(fill);
      g.fillText(t.toUpperCase(), x + 12, y + 47);
      x += w + 10;
    }
    g.textAlign = 'right';
    g.fillStyle = accent;
    g.font = `800 36px ${font}`;
    g.fillText(String(r.points), W - PAD, y + 52);
    g.textAlign = 'left';
    y += ROW;
  }
  g.fillStyle = frame;
  g.fillRect(PAD, y, W - PAD * 2, 2);
  g.fillStyle = muted;
  g.font = `500 22px ${font}`;
  g.fillText('Made with the MetaLens VGC Draft tab · metalensvgc.pages.dev', PAD, H - 64);
  g.fillText('Fan tool, not affiliated with Nintendo, Game Freak or The Pokémon Company', PAD, H - 34);
  return c;
}

// Shorten a line with an ellipsis until it fits the width.
function fit(g, text, max) {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}
