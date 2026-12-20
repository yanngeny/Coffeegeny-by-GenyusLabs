// Rappels sur le téléphone : café prêt après son repos, café qui vieillit, paquet bientôt fini, cold brew prêt.
// Calcul pur (testable) ; la programmation des notifications est dans alerts.js.
import { freshness, stockLeft, stockState, methodOf, num } from './model.js';
import { t } from './i18n.js';

const KEY = 'coffeegeny.reminders';
export const remindersOn = () => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
};
export const setReminders = (on) => {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* ignore */
  }
};

// Identifiant stable d'un rappel (1000 à 1999) à partir de son type et de l'objet concerné.
const idOf = (s) => {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return 1000 + (Math.abs(h) % 1000);
};
const at = (date, hour) => {
  const x = new Date(date);
  x.setHours(hour, 0, 0, 0);
  return +x;
};
const addDays = (iso, n) => {
  const x = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  x.setDate(x.getDate() + n);
  return x;
};

export function planReminders(d, now = new Date()) {
  const out = [];
  const usual = (c) => {
    const counts = {};
    for (const b of d.brews) if (b.coffee_id === c.id) counts[b.method_id] = (counts[b.method_id] || 0) + 1;
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'm-espresso';
  };
  for (const c of d.coffees.filter((x) => x.status !== 'done')) {
    // Fraîcheur : fin du repos (à 8 h le jour où il est prêt) et début du vieillissement.
    if (c.roast_date) {
      const mid = usual(c);
      const f = freshness(c.roast_date, mid, now);
      if (f?.phase === 'rest' && f.readyIn > 0) out.push({ id: idOf(`ready:${c.id}`), at: at(addDays(c.roast_date, f.days + f.readyIn), 8), title: t('{name} est prêt', { name: c.name }), body: t('Fin du repos après torréfaction : c’est le bon moment pour le régler.') });
      for (let k = 1; k <= 90; k++) {
        const later = freshness(c.roast_date, mid, addDays(c.roast_date, k));
        if (later?.phase === 'old') {
          if (f && f.phase !== 'old') out.push({ id: idOf(`old:${c.id}`), at: at(addDays(c.roast_date, k), 8), title: t('{name} vieillit', { name: c.name }), body: t('À finir dans les jours qui viennent, en affinant un peu la mouture si besoin.') });
          break;
        }
      }
    }
    // Paquet bientôt fini : le lendemain de la dernière tasse, à 17 h.
    const last = d.brews.find((b) => b.coffee_id === c.id);
    const st = stockState(stockLeft(c, d.brews), last?.params?.dose);
    if (last && st?.low && !st.empty) out.push({ id: idOf(`stock:${c.id}`), at: at(addDays(last.brewed_at, 1), 17), title: t('Plus beaucoup de {name}', { name: c.name }), body: t('Il reste environ {g} g : pense à en racheter.', { g: Math.round(st.left) }) });
  }
  // Cold brew : prêt au bout de son infusion.
  for (const b of d.brews.slice(0, 50)) {
    const m = methodOf(b.method_id);
    const h = num(b.params?.steepH);
    if ((m?.base || m?.id) === 'm-coldbrew' && h > 0) {
      const ready = +new Date(b.brewed_at) + h * 3600000;
      if (ready > +now) out.push({ id: idOf(`cold:${b.id}`), at: ready, title: t('Ton cold brew est prêt'), body: t('{h} h d’infusion : filtre-le et mets-le au frais.', { h }) });
    }
  }
  return out.filter((x) => x.at > +now);
}
