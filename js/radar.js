// Toile d'araignée du profil de dégustation : 5 axes notés de 0 à 5, SVG pur (hors ligne, thème clair et sombre via CSS).
import { TASTE } from './model.js';
import { t } from './i18n.js';

const R = 70; // rayon de la note 5
const CX = 150; // centre (place pour les libellés à gauche et à droite)
const CY = 112;
const fmt = (n) => Number(n.toFixed(1));
const pt = (i, v) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / TASTE.length;
  return [fmt(CX + Math.cos(a) * R * (v / 5)), fmt(CY + Math.sin(a) * R * (v / 5))];
};
const poly = (vals) => TASTE.map(([k], i) => pt(i, Math.max(0, Math.min(5, vals[k] ?? 0))).join(',')).join(' ');

// Nombre de critères notés : en dessous de 3, la toile ne dit rien.
export const ratedCount = (vals) => TASTE.filter(([k]) => Number.isFinite(vals?.[k])).length;

// series : [{ values: {acidity: 3, …}, cls: 'cur' | 'avg' }] — la première est dessinée dessous.
export function radar(series, title = t('Profil de dégustation')) {
  const grid = [1, 2, 3, 4, 5].map((l) => `<polygon class="rg${l === 5 ? ' out' : ''}" points="${TASTE.map((_, i) => pt(i, l).join(',')).join(' ')}"/>`).join('');
  const axes = TASTE.map((_, i) => `<line class="ra" x1="${CX}" y1="${CY}" x2="${pt(i, 5)[0]}" y2="${pt(i, 5)[1]}"/>`).join('');
  const labels = TASTE.map(([k, l], i) => {
    const [x, y] = pt(i, 6.1);
    const anchor = Math.abs(x - CX) < 4 ? 'middle' : x > CX ? 'start' : 'end';
    const rated = series.some((s) => Number.isFinite(s.values?.[k]));
    return `<text class="rl${rated ? '' : ' off'}" x="${x}" y="${fmt(y + 4)}" text-anchor="${anchor}">${t(l)}</text>`;
  }).join('');
  const shapes = series
    .map((s) => {
      const dots = TASTE.filter(([k]) => Number.isFinite(s.values?.[k]))
        .map(([k]) => {
          const i = TASTE.findIndex(([x]) => x === k);
          const [x, y] = pt(i, s.values[k]);
          return `<circle cx="${x}" cy="${y}" r="3"/>`;
        })
        .join('');
      return `<g class="rs ${s.cls}"><polygon points="${poly(s.values || {})}"/>${dots}</g>`;
    })
    .join('');
  return `<svg class="radar" viewBox="0 0 300 210" role="img" aria-label="${title}">${grid}${axes}${shapes}${labels}</svg>`;
}
