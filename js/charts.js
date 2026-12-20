// Évolution d'un café, tasse après tasse : mouture, temps et note, en petits graphiques alignés (SVG pur).
import { num, fr, fmtTime, methodOf, extraction } from './model.js';
import { t } from './i18n.js';

const W = 300;
const H = 54;
const PAD = 6;

// brews : tasses d'un même café et d'une même méthode, la plus récente d'abord. Renvoie '' s'il y a trop peu de points.
export function evolution(brews, grinderLabel = '') {
  const list = brews.slice(0, 20).reverse();
  if (list.length < 3) return '';
  const m = methodOf(list[list.length - 1].method_id);
  const series = [
    { key: 'grind', label: grinderLabel || t('Mouture'), get: (b) => num(b.params?.grind), fmt: (v) => fr(v, 2) },
    m?.clock ? { key: 'time', label: t(m.clock === 'time' ? 'Temps' : 'Infusion'), get: (b) => num(b.params?.[m.clock]), fmt: (v) => fmtTime(Math.round(v)) } : null,
    { key: 'ey', label: t('Extraction'), get: (b) => extraction(m, b.params)?.ey ?? null, fmt: (v) => `${fr(v, 1)} %` },
    { key: 'rating', label: t('Note'), get: (b) => (b.rating >= 1 ? b.rating : null), fmt: (v) => `${v}/5`, min: 1, max: 5 },
  ].filter(Boolean);
  const x = (i) => PAD + ((W - 2 * PAD) * i) / Math.max(1, list.length - 1);
  const panels = series
    .map((s) => {
      const pts = list.map((b, i) => [i, s.get(b)]).filter(([, v]) => v !== null);
      if (pts.length < 2) return '';
      const vs = pts.map(([, v]) => v);
      let lo = s.min ?? Math.min(...vs);
      let hi = s.max ?? Math.max(...vs);
      if (hi === lo) {
        lo -= 1;
        hi += 1;
      }
      const y = (v) => Math.round((H - PAD - ((H - 2 * PAD) * (v - lo)) / (hi - lo)) * 10) / 10;
      const line = pts.map(([i, v]) => `${Math.round(x(i) * 10) / 10},${y(v)}`).join(' ');
      const last = pts[pts.length - 1];
      return `<div class="evo"><div class="evo-h"><span>${s.label}</span><b>${s.fmt(last[1])}</b><span class="sm">${s.fmt(Math.min(...vs))} – ${s.fmt(Math.max(...vs))}</span></div>
<svg viewBox="0 0 ${W} ${H}" class="evo-g ${s.key}" role="img" aria-label="${s.label}"><polyline points="${line}"/>${pts.map(([i, v]) => `<circle cx="${Math.round(x(i) * 10) / 10}" cy="${y(v)}" r="${i === last[0] ? 4 : 2.5}"/>`).join('')}</svg></div>`;
    })
    .filter(Boolean);
  return panels.length ? panels.join('') : '';
}
