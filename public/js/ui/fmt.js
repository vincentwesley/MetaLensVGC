// Small formatting helpers shared by section modules via ctx.fmt.
// Pure, no DOM.

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countryNames = new Map();

export const fmt = {
  n(x) { return x == null ? '—' : Number(x).toLocaleString('en-US'); },
  // A real (nonzero) share never reads as 0: it shows as "<0.1%" instead.
  pct(x, digits = 1) {
    if (x == null) return '—';
    const v = (x * 100).toFixed(digits);
    return x > 0 && Number(v) === 0 ? `<${(10 ** -digits).toFixed(digits)}%` : `${v}%`;
  },
  signedPct(x, digits = 1) {
    if (x == null) return '—';
    const v = (x * 100).toFixed(digits);
    return x > 0 ? `+${v}%` : `${v}%`;
  },
  // Win rate with its 95% Wilson range: "52.1% (48.0–56.2)"; "—" with no games.
  winCI(winPct, ci) {
    if (winPct == null || !ci) return '—';
    return `${fmt.pct(winPct)} (${(ci[0] * 100).toFixed(1)}–${(ci[1] * 100).toFixed(1)})`;
  },
  date(iso) { return iso ? iso.slice(0, 10) : '—'; },
  // ISO-2 region code -> English name ("BR" -> "Brazil"); the code itself if unknown.
  country(code) {
    if (!countryNames.has(code)) {
      let name = code;
      try { name = regionNames.of(code) || code; } catch { /* not a region code: show it as is */ }
      countryNames.set(code, name);
    }
    return countryNames.get(code);
  },
  // Who a team belongs to, for labels. Published data leaves player names out, so this falls back to the placing.
  who(team) {
    if (team?.player) return team.player;
    const p = team?.placing;
    if (p == null) return 'Unplaced team';
    const suf = p % 100 >= 11 && p % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[p % 10] || 'th');
    return `${p}${suf} place`;
  },
  compact(x) {
    if (x == null) return '—';
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(x);
  },
};
