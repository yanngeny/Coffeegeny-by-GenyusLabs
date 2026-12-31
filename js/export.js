// Exports : tableaux CSV (ouverts par Excel, Numbers ou Google Sheets), carnet en PDF, image d'une tasse.
// Tout est fabriqué sur le téléphone, à partir des données déjà chargées ; rien ne part sans que l'utilisateur
// choisisse où envoyer le fichier.
import { drinkName, drinkNote } from './drink.js';
import { methodOf, num, fr, ratioOf, summary, tasteLine, TASTE, stars, blendLine, costPerCup, money, ratingAverage, extraction, extractionLine } from './model.js';
import { t, lang, locale } from './i18n.js';
import { flavorLine } from './flavors.js';

/* ---------- CSV ---------- */

// Excel en français attend des « ; » et des virgules décimales ; en anglais des « , » et des points.
const csvFormat = () => (lang() === 'fr' ? { sep: ';', dec: ',' } : { sep: ',', dec: '.' });
const cell = (v, f) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 100) / 100).replace('.', f.dec) : '';
  const s = String(v);
  return /[";,\n\r]/.test(s) || s.trim() !== s ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (head, rows) => {
  const f = csvFormat();
  return '\ufeff' + [head, ...rows].map((r) => r.map((v) => cell(v, f)).join(f.sep)).join('\r\n') + '\r\n';
};
const day = (iso) => (iso ? String(iso).slice(0, 10) : '');
const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '');

// Une ligne par tasse, la plus récente d'abord.
export function brewsCsv(d) {
  const coffee = (id) => d.coffees.find((c) => c.id === id);
  const roaster = (c) => d.roasters.find((r) => r.id === c?.roaster_id)?.name || '';
  const setup = (id) => d.setups.find((s) => s.id === id);
  const person = (uid) => d.people.find((p) => p.user_id === uid)?.display_name || '';
  const head = [t('Date'), t('Heure'), t('Café'), t('Torréfacteur'), t('Méthode'), t('Boisson'), t('Poste'), t('Dose (g)'), t('En tasse (g)'), t('Eau (g)'), t('Ratio'), t('Mouture'), t('Temps (s)'), t('Infusion (s)'), t('Température'), 'TDS (%)', t('Extraction (%)'), ...TASTE.map(([, l]) => t(l)), t('Arômes'), t('Note globale'), t('Notes'), t('Par')];
  const rows = d.brews.map((b) => {
    const c = coffee(b.coffee_id);
    const m = methodOf(b.method_id);
    const p = b.params || {};
    return [day(b.brewed_at), hm(b.brewed_at), c?.name || '', roaster(c), m ? t(m.name) : b.method_id, [drinkName(m, p), drinkNote(m, p)].filter(Boolean).join(' : '), setup(b.setup_id)?.name || '', num(p.dose), num(p.out), num(p.water), m ? ratioOf(m, p) : null, num(p.grind), num(p.time), num(p.steep), num(p.temp), num(p.tds), m ? extraction(m, p)?.ey ?? null : null, ...TASTE.map(([k]) => (Number.isFinite(b.taste?.[k]) ? b.taste[k] : null)), flavorLine(b.flavors), b.rating || null, b.notes || '', person(b.user_id)];
  });
  return toCsv(head, rows);
}

// Une ligne par café.
export function coffeesCsv(d) {
  const head = [t('Café'), t('Torréfacteur'), t('Pays'), t('Région'), t('Procédé'), t('Variété'), t('Altitude'), t('Score SCA'), t('Torréfaction'), t('Producteur ou ferme'), t('Lot'), t('Récolte'), t('Assemblage'), t('Torréfié le'), t('Poids du paquet'), t('Prix du paquet'), t('Profil aromatique'), t('Note moyenne'), t('Tasses'), t('Notes')];
  const rows = d.coffees.map((c) => {
    const bs = d.brews.filter((b) => b.coffee_id === c.id);
    const r = ratingAverage(bs);
    return [c.name, d.roasters.find((x) => x.id === c.roaster_id)?.name || '', c.country, c.region, c.process, c.variety, c.altitude, c.sca, c.roast, c.producer, c.lot, c.harvest, blendLine(c.blend), c.roast_date || '', num(c.bag_weight), num(c.price), c.profile, r.avg, bs.length, c.notes];
  });
  return toCsv(head, rows);
}

/* ---------- PDF ---------- */

// Les polices standard du PDF ne connaissent que l'alphabet latin courant : on remplace le reste.
export const pdfText = (s) =>
  String(s ?? '')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/«[\s\u00a0\u202f]*/g, '"')
    .replace(/[\s\u00a0\u202f]*»/g, '"')
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/→/g, '->')
    .replace(/★/g, '*')
    .replace(/☆/g, '-')
    .replace(/…/g, '...')
    .replace(/≈/g, '~')
    .replace(/[^\x20-\x7e\u00a0-\u00ff\u0152\u0153\u20ac]/g, '');

let jspdfLoading;
function loadJsPdf() {
  if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  jspdfLoading ||= new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = 'vendor/jspdf.umd.min.js';
    s.onload = () => (window.jspdf?.jsPDF ? ok(window.jspdf.jsPDF) : ko(new Error(t('Création du PDF impossible'))));
    s.onerror = () => ko(new Error(t('Création du PDF impossible')));
    document.head.appendChild(s);
  });
  return jspdfLoading;
}

// Carnet : une section par café (en cours d'abord), sa fiche, ses recettes et ses dernières tasses. Renvoie le PDF en base64.
export async function journalPdf(d, { householdName = '', grinderName = () => '' } = {}) {
  const JsPDF = await loadJsPdf();
  const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const L = 16;
  const R = 194;
  let y = 18;
  const need = (h) => {
    if (y + h > 282) {
      doc.addPage();
      y = 18;
    }
  };
  const text = (s, size = 10, style = 'normal', color = [31, 26, 23]) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(pdfText(s), R - L);
    need(lines.length * size * 0.42 + 1);
    doc.text(lines, L, y);
    y += lines.length * size * 0.42 + 1.5;
  };
  const muted = [103, 94, 87];
  text('Coffeegeny', 22, 'bold', [122, 62, 29]);
  text(`${t('Carnet de dégustation')}${householdName ? ` - ${householdName}` : ''} - ${new Date().toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })}`, 11, 'normal', muted);
  y += 4;
  const coffees = [...d.coffees].sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'done' ? 1 : -1));
  for (const c of coffees) {
    const brews = d.brews.filter((b) => b.coffee_id === c.id);
    const recipes = d.recipes.filter((r) => r.coffee_id === c.id);
    need(30);
    doc.setDrawColor(228, 223, 216);
    doc.line(L, y - 3, R, y - 3);
    y += 2;
    text(c.name, 15, 'bold');
    const roaster = d.roasters.find((x) => x.id === c.roaster_id)?.name || '';
    const r = ratingAverage(brews);
    text([roaster, [c.country, c.region].filter(Boolean).join(', '), c.process, c.variety, c.altitude, c.sca ? `SCA ${c.sca}` : '', r.n ? `${stars(Math.round(r.avg))} ${fr(r.avg, 1)}/5` : '', c.status === 'done' ? t('terminé') : ''].filter(Boolean).join(' · '), 10, 'normal', muted);
    const extra = [c.producer && `${t('Producteur ou ferme')} : ${c.producer}`, c.lot && `${t('Lot')} : ${c.lot}`, c.harvest && `${t('Récolte')} : ${c.harvest}`, (c.blend || []).length && `${t('Assemblage')} : ${blendLine(c.blend)}`, c.roast_date && `${t('Torréfié le')} ${new Date(`${c.roast_date}T12:00:00`).toLocaleDateString(locale())}`, num(c.price) !== null && `${t('Prix du paquet')} : ${money(num(c.price))}`].filter(Boolean);
    if (extra.length) text(extra.join(' · '), 9, 'normal', muted);
    if (c.profile) text(`${t('Profil aromatique')} : ${c.profile}`, 10, 'italic');
    if (c.notes) text(c.notes, 10);
    for (const rc of recipes) {
      const m = methodOf(rc.method_id);
      const s = d.setups.find((x) => x.id === rc.setup_id);
      const cost = costPerCup(c, rc.params?.dose);
      text(`${rc.variant || (m ? t(m.name) : '')} (${t({ test: 'À tester', tune: 'À affiner', ok: 'Validée' }[rc.status] || 'À tester')}) : ${summary(m, rc.params, grinderName(s))}${cost !== null ? ` · ${money(cost)}` : ''}${s ? ` · ${s.name}` : ''}`, 10, 'bold');
      if (rc.notes) text(rc.notes, 9, 'normal', muted);
    }
    if (brews.length) {
      text(t('Dernières tasses'), 10, 'bold', muted);
      for (const b of brews.slice(0, 8)) {
        const m = methodOf(b.method_id);
        const s = d.setups.find((x) => x.id === b.setup_id);
        text(`${new Date(b.brewed_at).toLocaleDateString(locale())} · ${drinkName(m, b.params) || (m ? t(m.name) : '')} · ${summary(m, b.params, grinderName(s))}${extractionLine(m, b.params) ? ` · ${extractionLine(m, b.params)}` : ''}${b.rating ? ` · ${stars(b.rating)}` : ''}${Object.keys(b.taste || {}).length ? ` · ${tasteLine(b.taste)}` : ''}${(b.flavors || []).length ? ` · ${flavorLine(b.flavors)}` : ''}${b.notes ? ` · ${b.notes}` : ''}`, 9);
      }
      if (brews.length > 8) text(t('… et {n} autres tasses (export CSV pour tout voir)', { n: brews.length - 8 }), 9, 'italic', muted);
    }
    y += 4;
  }
  return doc.output('datauristring').split(',')[1];
}

/* ---------- image d'une tasse ---------- */

// Carte carrée 1080 × 1080 à partager : café, recette, note, profil en toile d'araignée. Renvoie un PNG en base64.
export function cupImage({ brew, coffee, roaster, setupGrinder }) {
  const S = 1080;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const g = cv.getContext('2d');
  const font = (w, px) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  g.fillStyle = '#f4f2ef';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#7a3e1d';
  g.fillRect(0, 0, S, 14);
  const m = methodOf(brew.method_id);
  const wrap = (s, x, y, max, px, w = 700, color = '#1f1a17', lh = 1.2) => {
    g.font = font(w, px);
    g.fillStyle = color;
    let line = '';
    let yy = y;
    for (const word of String(s).split(' ')) {
      const test = line ? `${line} ${word}` : word;
      if (g.measureText(test).width > max && line) {
        g.fillText(line, x, yy);
        line = word;
        yy += px * lh;
      } else line = test;
    }
    if (line) g.fillText(line, x, yy);
    return yy + px * lh;
  };
  let y = wrap(coffee?.name || '', 80, 150, S - 160, 68);
  y = wrap([roaster, drinkName(m, brew.params) || (m ? t(m.name) : '')].filter(Boolean).join(' · '), 80, y + 4, S - 160, 34, 500, '#675e57');
  y = wrap(summary(m, brew.params, setupGrinder), 80, y + 28, S - 160, 40, 650);
  if (brew.rating) {
    g.font = font(400, 64);
    g.fillStyle = '#e0a100';
    g.fillText(stars(brew.rating), 80, y + 50);
  }
  // toile d'araignée
  const cx = S / 2;
  const cy = 770;
  const R = 190;
  const pt = (i, v) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / TASTE.length;
    return [cx + Math.cos(a) * R * (v / 5), cy + Math.sin(a) * R * (v / 5)];
  };
  const rated = TASTE.filter(([k]) => Number.isFinite(brew.taste?.[k])).length;
  if (rated >= 3) {
    g.strokeStyle = '#e4dfd8';
    g.lineWidth = 2;
    for (let l = 1; l <= 5; l++) {
      g.beginPath();
      TASTE.forEach((_, i) => g[i ? 'lineTo' : 'moveTo'](...pt(i, l)));
      g.closePath();
      g.stroke();
    }
    g.beginPath();
    TASTE.forEach(([k], i) => g[i ? 'lineTo' : 'moveTo'](...pt(i, brew.taste?.[k] ?? 0)));
    g.closePath();
    g.fillStyle = 'rgba(122,62,29,0.25)';
    g.fill();
    g.strokeStyle = '#7a3e1d';
    g.lineWidth = 5;
    g.stroke();
    g.font = font(650, 30);
    g.fillStyle = '#1f1a17';
    TASTE.forEach(([k, l], i) => {
      const [x, yy] = pt(i, 6.3);
      g.textAlign = Math.abs(x - cx) < 5 ? 'center' : x > cx ? 'left' : 'right';
      g.fillText(`${t(l)}${Number.isFinite(brew.taste?.[k]) ? ` ${brew.taste[k]}` : ''}`, x, yy + 10);
    });
    g.textAlign = 'left';
  } else if (brew.notes) wrap(`« ${brew.notes} »`, 80, y + 160, S - 160, 40, 400);
  g.font = font(700, 30);
  g.fillStyle = '#7a3e1d';
  g.fillText('Coffeegeny', 80, S - 50);
  g.font = font(400, 28);
  g.fillStyle = '#675e57';
  g.textAlign = 'right';
  g.fillText(new Date(brew.brewed_at).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }), S - 80, S - 50);
  return cv.toDataURL('image/png').split(',')[1];
}


// Pinceau commun aux images à partager : fond uni, texte qui se replie et rétrécit, tasse du logo.
function painter(H, bg) {
  const S = 1080;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = H;
  const g = cv.getContext('2d');
  const font = (w, px) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  g.fillStyle = bg;
  g.fillRect(0, 0, S, H);
  const X = 80;
  const W = S - 2 * X;
  // Texte sur plusieurs lignes, rétréci s'il en faut trop.
  const block = (text, y, px, w, color, max = 2, lh = 1.15, room = Infinity) => {
    for (; px > 24; px -= 2) {
      g.font = font(w, px);
      const rows = [];
      let row = '';
      for (const word of String(text).split(' ')) {
        const test = row ? `${row} ${word}` : word;
        if (g.measureText(test).width > W && row) {
          rows.push(row);
          row = word;
        } else row = test;
      }
      rows.push(row);
      if (rows.length > max || px + (rows.length - 1) * px * lh > room || rows.some((r) => g.measureText(r).width > W)) continue;
      g.fillStyle = color;
      rows.forEach((r, i) => g.fillText(r, X, y + px + i * px * lh));
      return y + px + (rows.length - 1) * px * lh;
    }
    return y;
  };
  // tasse
  const cup = (x, y, r, rim = '#f2e5db') => {
    for (const [k, c] of [[1, rim], [14 / 19, '#c7864f']]) {
      g.beginPath();
      g.arc(x, y, r * k, 0, 7);
      g.fillStyle = c;
      g.fill();
    }
    g.strokeStyle = '#f2e5db';
    g.lineWidth = r * 0.16;
    g.lineCap = 'round';
    for (const a of [-Math.PI / 2, Math.PI / 2]) {
      g.beginPath();
      g.arc(x, y, r * 0.52, a, a + Math.PI / 2);
      g.stroke();
    }
  };
  const foot = (text, back, front) => {
    g.fillStyle = back;
    g.fillRect(0, H - 150, S, 150);
    let px = 44;
    do g.font = font(750, px); while (g.measureText(text).width > W && (px -= 2) > 24);
    g.fillStyle = front;
    g.fillText(text, X, H - 60);
  };
  return { S, X, W, cv, g, font, block, cup, foot, png: () => cv.toDataURL('image/png').split(',')[1] };
}

// Image d'un SOS réglage (1080 × 1080, PNG en base64). Tout est écrit dessus : les réseaux sociaux ne gardent souvent
// que l'image. L = lignes déjà prêtes : { kicker, title, cells: [[libellé, valeur]], lines: [], foot }.
export function sosImage(L) {
  const { X, W, g, font, block, cup, foot, png } = painter(1080, '#7a3e1d');
  cup(X + 42, 122, 42);
  g.font = font(650, 40);
  g.fillStyle = '#f2e5db';
  g.fillText(L.kicker, X + 108, 136);
  let y = block(L.title, 210, 104, 800, '#ffffff', 2, 1.05);
  y += 60;
  const cw = W / Math.max(1, L.cells.length);
  L.cells.forEach(([k, v], i) => {
    g.font = font(500, 32);
    g.fillStyle = '#e6cdb9';
    g.fillText(k, X + i * cw, y + 32);
    let px = 62;
    do g.font = font(800, px); while (g.measureText(v).width > cw - 24 && (px -= 4) > 28);
    g.fillStyle = '#ffffff';
    g.fillText(v, X + i * cw, y + 104);
  });
  y += 150;
  for (const l of L.lines.filter(Boolean)) y = block(l, y + 14, 36, 500, '#f2e5db', 2, 1.3);
  foot(L.foot, '#f2e5db', '#4a2210');
  return png();
}

// Image d'un café à faire découvrir (1080 × 1350, format des fils d'actualité) : le torréfacteur et le café en grand.
// L = { kicker, roaster, name, origin, stars, flavors: [{ name, color }], recipe: [libellé, valeur], word, foot } ; photo = image déjà chargée, ou null.
export function cafeImage(L, photo) {
  const H = 1350;
  const { X, W, g, font, block, cup, foot, png } = painter(H, '#f4f2ef');
  cup(X + 36, 106, 36, '#7a3e1d');
  g.font = font(650, 36);
  g.fillStyle = '#675e57';
  g.fillText(L.kicker, X + 94, 119);
  // Étoiles et arômes : à côté de la photo, ou sous le nom sans photo.
  const notes = (x, y, w) => {
    if (L.stars) {
      g.font = font(400, 56);
      g.fillStyle = '#e0a100';
      g.fillText(L.stars, x, y + 46);
      y += 96;
    }
    for (const f of L.flavors) {
      g.beginPath();
      g.arc(x + 14, y + 22, 14, 0, 7);
      g.fillStyle = f.color;
      g.fill();
      let px = 38;
      do g.font = font(600, px); while (g.measureText(f.name).width > w - 50 && (px -= 2) > 22);
      g.fillStyle = '#1f1a17';
      g.fillText(f.name, x + 46, y + 35);
      y += 66;
    }
    const low = y;
    if (L.recipe) {
      // À côté de la photo : sous les arômes. Sans photo : à droite des arômes, s'il y en a.
      if (!photo && L.flavors.length) {
        x += W / 2;
        w = W / 2;
        y -= L.flavors.length * 66;
      } else y += L.flavors.length ? 14 : 0;
      g.font = font(500, 30);
      g.fillStyle = '#675e57';
      g.fillText(L.recipe[0], x, y + 28);
      let px = 46;
      do g.font = font(800, px); while (g.measureText(L.recipe[1]).width > w && (px -= 2) > 24);
      g.fillStyle = '#1f1a17';
      g.fillText(L.recipe[1], x, y + 82);
      y += 110;
    }
    return Math.max(y, low);
  };
  let y = 190;
  if (photo) {
    const [w, h] = [440, 520];
    const k = Math.max(w / photo.naturalWidth, h / photo.naturalHeight);
    g.save();
    g.beginPath();
    g.roundRect(X, y, w, h, 36);
    g.clip();
    g.drawImage(photo, X + (w - photo.naturalWidth * k) / 2, y + (h - photo.naturalHeight * k) / 2, photo.naturalWidth * k, photo.naturalHeight * k);
    g.restore();
    notes(X + w + 50, y + 20, W - w - 50);
    y += h + 40;
  } else y += 50;
  if (L.roaster) y = block(L.roaster, y, photo ? 58 : 76, 800, '#7a3e1d', 1) + 22;
  y = block(L.name, y, photo ? 82 : 112, 800, '#1f1a17', 2, 1.05) + 26;
  if (L.origin) y = block(L.origin, y, 36, 500, '#675e57', 1) + 26;
  if (!photo) y = notes(X, y + 20, W);
  if (L.word) block(`«\u00a0${L.word}\u00a0»`, y + 4, 38, 500, '#1f1a17', 4, 1.3, H - 180 - y);
  foot(L.foot, '#7a3e1d', '#ffffff');
  return png();
}
