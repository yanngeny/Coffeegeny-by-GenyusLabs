// Lecture de l'écran d'une balance de café (photo prise après l'extraction) : poids en tasse et temps.
// Les écrans à segments se lisent mal ; on corrige les confusions classiques et on choisit, parmi les nombres
// lus, ceux qui ressemblent le plus à ce qu'on attend (recette du jour).

// O→0, l/I/|→1, S→5, B→8, Z→2, seulement collés à des chiffres.
function fixDigits(t) {
  return String(t)
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/(?<=\d)[OoDQ]|[OoDQ](?=\d)/g, '0')
    .replace(/(?<=\d)[lI|]|[lI|](?=\d)/g, '1')
    .replace(/(?<=\d)S|S(?=\d)/g, '5')
    .replace(/(?<=\d)B|B(?=\d)/g, '8')
    .replace(/(?<=\d)Z|Z(?=\d)/g, '2');
}

// expected : { weight, time } attendus (recette) pour départager les nombres lus.
export function parseScale(text, expected = {}) {
  const t = fixDigits(text);
  const out = {};

  // Temps « m:ss » (ou « m'ss », « m.ss » suivi de s rarement) : forme la plus sûre.
  const clock = [...t.matchAll(/(?<![\d.,:])(\d{1,2})\s*[:'’]\s*(\d{2})(?![\d])/g)].map((m) => +m[1] * 60 + +m[2]).filter((s) => s > 0 && s < 3600);
  // Nombres décimaux ou entiers, avec leur unité éventuelle.
  const nums = [...t.matchAll(/(?<![\d.,:])(\d{1,4})(?:\s?[.,]\s?(\d{1,2}))?\s*(g|gr|s|sec)?(?![\d:])/gi)].map((m) => ({
    v: parseFloat(m[1] + (m[2] ? '.' + m[2] : '')),
    dec: !!m[2],
    unit: (m[3] || '').toLowerCase(),
    raw: m[0],
  }));

  const ew = expected.weight || null;
  const et = expected.time || null;

  // Afficheur à segments dont les deux-points n'ont pas été lus : « 245 » peut vouloir dire 2:45.
  // On ajoute cette lecture quand les deux derniers chiffres forment des secondes valides.
  for (const n of nums) {
    if (n.dec || n.unit || n.v < 100 || n.v > 5959 || n.v % 100 >= 60) continue;
    const s = Math.floor(n.v / 100) * 60 + (n.v % 100);
    if (et && Math.abs(s - et) < Math.abs(n.v - et)) clock.push(s);
  }
  // « 031 » (zéro en tête) se lit 0:31.
  for (const m of t.matchAll(/(?<![\d.,:])0(\d{2})(?![\d.,:])/g)) if (+m[1] < 60) clock.push(+m[1]);

  // Temps : m:ss d'abord, sinon un nombre suivi de « s », sinon le plus proche du temps attendu.
  if (clock.length) out.time = et ? clock.sort((a, b) => Math.abs(a - et) - Math.abs(b - et))[0] : clock[0];
  else {
    const withS = nums.filter((n) => n.unit === 's' || n.unit === 'sec');
    if (withS.length) out.time = Math.round(withS[0].v);
  }

  // Poids : un nombre suivi de « g » d'abord ; sinon le plus proche du poids attendu (en rattrapant une virgule
  // perdue : 364 lu au lieu de 36,4).
  const used = (n) => out.time !== undefined && !n.unit && Math.round(n.v) === out.time && !n.dec;
  let cands = nums.filter((n) => n.unit === 'g' || n.unit === 'gr');
  if (!cands.length) cands = nums.filter((n) => !used(n) && n.unit !== 's' && n.unit !== 'sec');
  const variants = cands.flatMap((n) => (n.dec ? [n.v] : [n.v, n.v / 10]));
  const plausible = variants.filter((v) => v > 0 && v < 3000 && (!ew || (v > ew * 0.4 && v < ew * 2.5)));
  if (plausible.length) out.weight = Math.round((ew ? plausible.sort((a, b) => Math.abs(a - ew) - Math.abs(b - ew))[0] : plausible[0]) * 10) / 10;

  // Sans m:ss ni « s » : un nombre restant proche du temps attendu (balances qui affichent « 28.3 »).
  if (out.time === undefined && et) {
    const rest = nums.filter((n) => n.v !== out.weight && n.v * 10 !== out.weight * 10 && n.v > 3 && n.v < et * 3);
    const best = rest.sort((a, b) => Math.abs(a.v - et) - Math.abs(b.v - et))[0];
    if (best && Math.abs(best.v - et) <= et) out.time = Math.round(best.v);
  }
  return out;
}

export const MEASURE_MODES = {
  chrono: { label: 'Chrono intégré', hint: 'L’appli chronomètre, tu notes le poids après.' },
  photo: { label: 'Photo de la balance', hint: 'Tu photographies l’écran de ta balance à la fin : poids et temps se remplissent.' },
  manual: { label: 'Saisie directe', hint: 'Tu notes toi-même le temps et le poids.' },
};
