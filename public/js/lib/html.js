// Escape text before it goes into an HTML string (chart tooltips build HTML from names that come from the data).

const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** The text with & < > " ' escaped, so it shows as text and never as markup. null/undefined become ''. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => MAP[c]);
