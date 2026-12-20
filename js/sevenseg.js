// Lecture d'un afficheur à segments (balance de café) directement sur l'image, sans OCR de texte :
// les lecteurs de texte comme ML Kit confondent les segments, perdent le « : » et la virgule.
//
// Principe :
//  1. on repère les pixels « allumés » : très lumineux (LED) et entourés de noir (le fond de l'afficheur),
//     ou, pour les écrans LCD, très sombres et entourés de clair ;
//  2. on regroupe les morceaux en caractères (un chiffre = plusieurs segments séparés par de fins espaces) ;
//  3. on range les caractères en lignes de même hauteur (un nombre = une ligne) ;
//  4. chaque chiffre est lu en regardant lesquels des 7 segments sont allumés ; les petits points donnent
//     la virgule (en bas) ou les deux-points (au milieu).
// Résultat : un texte comme « 0:31 39.7 » que parseScale (scale.js) sait interpréter.
//
// img : { data, width, height } en RGBA (ImageData du navigateur, ou image décodée dans les tests).

const SEG = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g: 6 };
// Segments allumés de chaque chiffre (variantes courantes : 6 et 9 avec ou sans barre, 7 avec ou sans f).
const DIGITS = [
  ['0', 'abcdef'],
  ['1', 'bc'],
  ['2', 'abdeg'],
  ['3', 'abcdg'],
  ['4', 'bcfg'],
  ['5', 'acdfg'],
  ['6', 'acdefg'],
  ['6', 'cdefg'],
  ['7', 'abc'],
  ['7', 'abcf'],
  ['8', 'abcdefg'],
  ['9', 'abcdfg'],
  ['9', 'abcfg'],
].map(([d, s]) => [d, [...s].reduce((m, k) => m | (1 << SEG[k]), 0)]);

const bits = (m) => {
  let n = 0;
  for (; m; m &= m - 1) n++;
  return n;
};

// Réduit l'image à `target` pixels de large (moyenne par blocs) et renvoie la luminosité max(r,g,b) 0–255.
function downscale(img, target) {
  const k = Math.max(1, img.width / target);
  const w = Math.max(1, Math.round(img.width / k));
  const h = Math.max(1, Math.round(img.height / k));
  const v = new Float32Array(w * h);
  const sat = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * k);
    const y1 = Math.min(img.height, Math.max(y0 + 1, Math.floor((y + 1) * k)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * k);
      const x1 = Math.min(img.width, Math.max(x0 + 1, Math.floor((x + 1) * k)));
      let sv = 0;
      let ss = 0;
      let n = 0;
      for (let yy = y0; yy < y1; yy += 1) {
        let i = (yy * img.width + x0) * 4;
        for (let xx = x0; xx < x1; xx++, i += 4) {
          const r = img.data[i];
          const g = img.data[i + 1];
          const b = img.data[i + 2];
          const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
          const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
          sv += mx;
          ss += mx - mn;
          n++;
        }
      }
      v[y * w + x] = sv / n;
      sat[y * w + x] = ss / n;
    }
  }
  return { w, h, v, sat };
}

// Somme cumulée 2D d'un masque, pour compter vite les pixels d'un rectangle.
function integral(mask, w, h) {
  const s = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += mask[y * w + x];
      s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row;
    }
  }
  return (x0, y0, x1, y1) => {
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(w, x1);
    y1 = Math.min(h, y1);
    if (x1 <= x0 || y1 <= y0) return 0;
    return s[y1 * (w + 1) + x1] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0] + s[y0 * (w + 1) + x0];
  };
}

// Boîte serrée des pixels allumés entre les colonnes x0..x1 et les lignes y0..y1.
function tight(count, x0, x1, y0, y1) {
  let top = y0;
  while (top < y1 && count(x0, top, x1 + 1, top + 1) === 0) top++;
  let bot = y1;
  while (bot > top && count(x0, bot, x1 + 1, bot + 1) === 0) bot--;
  return { x0, y0: top, x1, y1: bot, n: count(x0, top, x1 + 1, bot + 1) };
}

// Dilatation carrée d'un masque binaire (rayon r), en deux passes séparables.
function dilate(mask, w, h, r) {
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let on = 0;
      for (let dx = -r; dx <= r && !on; dx++) {
        const xx = x + dx;
        if (xx >= 0 && xx < w && mask[y * w + xx]) on = 1;
      }
      tmp[y * w + x] = on;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let on = 0;
      for (let dy = -r; dy <= r && !on; dy++) {
        const yy = y + dy;
        if (yy >= 0 && yy < h && tmp[yy * w + x]) on = 1;
      }
      out[y * w + x] = on;
    }
  return out;
}

// Même chose pour des valeurs décimales (somme des clartés).
function integralF(vals, w, h) {
  const s = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += vals[y * w + x];
      s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row;
    }
  }
  return (x0, y0, x1, y1) => s[y1 * (w + 1) + x1] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0] + s[y0 * (w + 1) + x0];
}

// Morceaux connexes du masque (8-connexité) avec leur rectangle et leur nombre de pixels.
function components(mask, w, h) {
  const lab = new Int32Array(w * h).fill(-1);
  const out = [];
  const stack = [];
  for (let p = 0; p < w * h; p++) {
    if (!mask[p] || lab[p] >= 0) continue;
    const c = { x0: w, y0: h, x1: -1, y1: -1, n: 0, id: out.length };
    lab[p] = c.id;
    stack.push(p);
    while (stack.length) {
      const q = stack.pop();
      const x = q % w;
      const y = (q - x) / w;
      c.n++;
      if (x < c.x0) c.x0 = x;
      if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y;
      if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const r = ny * w + nx;
          if (mask[r] && lab[r] < 0) {
            lab[r] = c.id;
            stack.push(r);
          }
        }
    }
    out.push(c);
  }
  return out;
}

const W = (b) => b.x1 - b.x0 + 1;
const H = (b) => b.y1 - b.y0 + 1;

// Part des pixels allumés dans un rectangle donné en fractions de la boîte du caractère (avec penchement).
function litFrac(count, box, fx0, fy0, fx1, fy1, slant) {
  const w = W(box);
  const h = H(box);
  // Afficheurs penchés : le haut du chiffre est décalé vers la droite.
  const shift = (fy) => slant * (0.5 - fy) * h;
  const y0 = box.y0 + Math.round(fy0 * h);
  const y1 = box.y0 + Math.round(fy1 * h);
  const s = shift((fy0 + fy1) / 2);
  const x0 = box.x0 + Math.round(fx0 * w + s);
  const x1 = box.x0 + Math.round(fx1 * w + s);
  const area = Math.max(1, (x1 - x0) * (y1 - y0));
  return count(x0, y0, x1, y1) / area;
}

function readDigit(count, box, wide, slant) {
  // Un « 1 » n'occupe que la droite de sa case : on le reconnaît à sa minceur par rapport aux autres chiffres.
  if (W(box) < 0.5 * wide || W(box) < 0.22 * H(box)) return '1';
  // Un chiffre sans partie gauche (« 7 » à barre courte) est plus étroit : on le replace dans une case
  // de largeur normale, alignée à droite, pour que les zones des segments tombent au bon endroit.
  if (W(box) < 0.92 * wide && litFrac(count, box, 0, 0.2, 0.4, 0.8, slant) < 0.04) box = { ...box, x0: box.x1 - Math.round(wide) + 1 };
  const zones = {
    a: [0.25, 0, 0.75, 0.16],
    d: [0.25, 0.84, 0.75, 1],
    g: [0.25, 0.42, 0.75, 0.58],
    f: [0, 0.18, 0.28, 0.42],
    b: [0.72, 0.18, 1, 0.42],
    e: [0, 0.58, 0.28, 0.82],
    c: [0.72, 0.58, 1, 0.82],
  };
  let m = 0;
  for (const [k, z] of Object.entries(zones)) if (litFrac(count, box, ...z, slant) > 0.22) m |= 1 << SEG[k];
  let best = null;
  let bestD = 9;
  for (const [d, code] of DIGITS) {
    const dist = bits(code ^ m);
    if (dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  if (bestD === 0) return best;
  return bestD === 1 ? `~${best}` : '?';
}

// Penchement moyen d'un caractère : décalage horizontal du haut par rapport au bas, en fraction de la hauteur.
function slantOf(count, box) {
  const h = H(box);
  const band = Math.max(1, Math.round(h * 0.2));
  const centerX = (y0, y1) => {
    let sum = 0;
    let n = 0;
    for (let x = box.x0; x <= box.x1; x++) {
      const c = count(x, y0, x + 1, y1);
      sum += c * x;
      n += c;
    }
    return n ? sum / n : null;
  };
  const top = centerX(box.y0, box.y0 + band);
  const bot = centerX(box.y1 + 1 - band, box.y1 + 1);
  if (top === null || bot === null) return 0;
  return Math.max(-0.1, Math.min(0.3, (top - bot) / (0.8 * h)));
}

// Lit une ligne de caractères (de gauche à droite) en texte.
function readRow(row, count, dots) {
  const h = Math.max(...row.map(H));
  // Largeur d'un chiffre normal de la ligne (le plus large) ; sans autre chiffre, environ la moitié de la hauteur.
  const wide = Math.max(0.5 * h, ...row.map(W));
  const slants = row.filter((b) => W(b) >= 0.5 * wide).map((b) => slantOf(count, b));
  const slant = slants.length ? slants.sort((a, b) => a - b)[Math.floor(slants.length / 2)] : 0;
  let s = '';
  for (let i = 0; i < row.length; i++) {
    const b = row[i];
    if (i > 0) {
      // Points entre ce caractère et le précédent : deux empilés = « : », un en bas = « . ».
      const prev = row[i - 1];
      const between = dots.filter((d) => d.x0 >= prev.x1 - 0.15 * h && d.x1 <= b.x0 + 0.15 * h && d.y0 >= prev.y0 - 0.2 * h && d.y1 <= Math.max(prev.y1, b.y1) + 0.2 * h);
      const low = between.filter((d) => (d.y0 + d.y1) / 2 > Math.min(prev.y1, b.y1) - 0.25 * h);
      const mid = between.filter((d) => (d.y0 + d.y1) / 2 <= Math.min(prev.y1, b.y1) - 0.25 * h);
      if (mid.length >= 2 || (mid.length === 1 && between.length >= 2 && !low.length)) s += ':';
      else if (low.length) s += '.';
    }
    s += readDigit(count, b, wide, slant);
  }
  // « ~ » marque un chiffre lu avec un segment douteux.
  const fuzzy = (s.match(/~/g) || []).length;
  return { text: s.replace(/~/g, ''), fuzzy };
}

// Range les caractères en lignes : même bas, hauteur voisine, assez proches les uns des autres.
function rowsOf(chars) {
  const sorted = [...chars].sort((a, b) => a.x0 - b.x0);
  const rows = [];
  for (const c of sorted) {
    const row = rows.find((r) => {
      const last = r[r.length - 1];
      const h = Math.max(...r.map(H));
      return Math.abs(c.y1 - last.y1) <= 0.25 * h && H(c) >= 0.6 * h && H(c) <= 1.5 * h && c.x0 - last.x1 <= 1.0 * h && c.x0 > last.x0;
    });
    if (row) row.push(c);
    else rows.push([c]);
  }
  return rows;
}

// Essaie une polarité (LED claires sur fond noir, ou LCD sombres sur fond clair) à une résolution donnée.
function tryRead(img, target, polarity, debug) {
  const { w, h, v, sat } = downscale(img, target);
  const N = w * h;
  // Clarté (max + min) / 2 : un segment de LED est presque blanc, sa lueur colorée l'est beaucoup moins.
  const L = new Float32Array(N);
  for (let p = 0; p < N; p++) L[p] = v[p] - sat[p] / 2;
  // Seuil local : on compare chaque pixel à la moyenne de son voisinage (plus large qu'un trait de segment).
  const sumL = integralF(L, w, h);
  const r = Math.max(6, Math.round(w / 20));
  const keep = new Uint8Array(N);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const x0 = Math.max(0, x - r);
      const y0 = Math.max(0, y - r);
      const x1 = Math.min(w, x + r + 1);
      const y1 = Math.min(h, y + r + 1);
      const mean = sumL(x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
      if (polarity === 'led') keep[p] = L[p] >= 80 && L[p] >= mean + Math.max(28, 0.35 * mean) ? 1 : 0;
      else keep[p] = L[p] <= 110 && L[p] <= mean - Math.max(30, 0.25 * mean) ? 1 : 0;
    }
  const count = integral(keep, w, h);
  // Construit caractères et points avec un épaississement de R pixels.
  const build = (R) => {
    // On épaissit les traits de 2 pixels : les segments d'un même chiffre (séparés par de fins espaces) se rejoignent,
    // alors que deux chiffres voisins restent séparés. Chaque morceau épaissi est un caractère.
    const dil = dilate(keep, w, h, R);
    const comps = components(dil, w, h)
      .map((c) => ({ x0: Math.min(w - 1, c.x0 + R), y0: Math.min(h - 1, c.y0 + R), x1: Math.max(0, c.x1 - R), y1: Math.max(0, c.y1 - R) }))
      .filter((b) => b.x1 >= b.x0 && b.y1 >= b.y0)
      .map((b) => ({ ...b, n: count(b.x0, b.y0, b.x1 + 1, b.y1 + 1) }))
      .filter((b) => b.n >= 3);
    // Petits points carrés (virgule, deux-points) mis de côté.
    const dotLike = (c) => W(c) <= Math.max(5, w / 40) && H(c) <= Math.max(5, w / 40) && W(c) <= 2.2 * H(c) && H(c) <= 2.2 * W(c);
    // Une virgule ou des deux-points collés à un chiffre par l'épaississement : on les détache
    // en coupant aux colonnes vides du caractère, et on garde à part les morceaux bas (points).
    const pieces = [];
    for (const b of comps) {
      if (dotLike(b)) {
        pieces.push(b);
        continue;
      }
      const groups = [];
      let start = -1;
      for (let x = b.x0; x <= b.x1 + 1; x++) {
        const on = x <= b.x1 && count(x, b.y0, x + 1, b.y1 + 1) > 0;
        if (on && start < 0) start = x;
        if (!on && start >= 0) {
          groups.push(tight(count, start, x - 1, b.y0, b.y1));
          start = -1;
        }
      }
      const big = groups.filter((g) => H(g) > 0.45 * H(b));
      for (const g of groups) if (H(g) <= 0.45 * H(b)) pieces.push(g);
      if (big.length) {
        const m = { x0: Math.min(...big.map((g) => g.x0)), y0: Math.min(...big.map((g) => g.y0)), x1: Math.max(...big.map((g) => g.x1)), y1: Math.max(...big.map((g) => g.y1)) };
        m.n = count(m.x0, m.y0, m.x1 + 1, m.y1 + 1);
        pieces.push(m);
      }
    }
    // Deux-points fondus en un petit trait vertical : on le recoupe aux lignes vides en deux points.
    for (let i = pieces.length - 1; i >= 0; i--) {
      const b = pieces[i];
      if (dotLike(b) || W(b) > Math.max(5, w / 40) || H(b) <= 2.2 * W(b)) continue;
      const blobs = [];
      let start = -1;
      for (let y = b.y0; y <= b.y1 + 1; y++) {
        const on = y <= b.y1 && count(b.x0, y, b.x1 + 1, y + 1) > 0;
        if (on && start < 0) start = y;
        if (!on && start >= 0) {
          blobs.push({ x0: b.x0, y0: start, x1: b.x1, y1: y - 1, n: count(b.x0, start, b.x1 + 1, y) });
          start = -1;
        }
      }
      if (blobs.length === 2 && blobs.every(dotLike)) pieces.splice(i, 1, ...blobs);
    }
    const chars = pieces.filter((c) => !dotLike(c));
    const cand = chars.filter((b) => H(b) >= Math.max(10, h / 60) && H(b) <= h / 3 && W(b) <= H(b) * 0.95 && b.n >= 0.08 * W(b) * H(b) && b.n <= 0.97 * W(b) * H(b));
    const dots = pieces.filter(dotLike);
    return { comps, chars, cand, dots };
  };
  // Premier essai à 2 pixels ; si les chiffres trouvés sont grands, leurs espaces entre segments le sont aussi :
  // on recommence avec un épaississement proportionnel à leur hauteur.
  // Lecture avec un épaississement de 2 pixels, puis, si des lignes de grands chiffres apparaissent (gros plan),
  // une seconde avec un épaississement proportionnel : leurs espaces entre segments sont plus larges.
  // Les deux lectures vont au vote (readSevenSegment).
  const first = build(2);
  const passes = [first];
  const hbig = Math.max(0, ...rowsOf(first.cand).filter((r) => r.length >= 2).map((r) => Math.max(...r.map(H))));
  if (hbig > 45) passes.push(build(Math.min(6, Math.round(hbig / 20))));
  if (debug) Object.assign(debug, { w, h, keep, ...first, rows: rowsOf(first.cand) });
  const lines = [];
  for (const { cand, dots } of passes)
    for (const row of rowsOf(cand)) {
      const { text, fuzzy } = readRow(row, count, dots);
      const digits = text.replace(/[^0-9]/g, '').length;
      // Écartés : chiffres illisibles, trop de chiffres douteux, ou que des « 1 » (bords de verres, reflets).
      if (digits >= 2 && !text.includes('?') && fuzzy <= digits / 3 && /[02-9]/.test(text)) lines.push({ text, height: Math.max(...row.map(H)), x: row[0].x0 / w, y: row[0].y0 / h });
    }
  return lines;
}

// Point d'entrée : renvoie les nombres lus (« 0:31 », « 39.7 »…) et un texte prêt pour parseScale.
// L'image est lue à plusieurs tailles (la distance de la photo change la taille des chiffres) ; pour chaque
// nombre de l'écran, on garde la lecture la plus fréquente, en préférant celles qui ont « : » ou « . ».
export function readSevenSegment(img, { sizes = [260, 340, 420, 520, 600, 700, 820, 1000] } = {}) {
  for (const polarity of ['led', 'lcd']) {
    const seen = [];
    for (const target of sizes) {
      if (target > img.width * 1.2) continue;
      for (const l of tryRead(img, target, polarity)) {
        let g = seen.find((x) => Math.abs(x.x - l.x) < 0.04 && Math.abs(x.y - l.y) < 0.04);
        if (!g) seen.push((g = { x: l.x, y: l.y, votes: {} }));
        g.votes[l.text] = (g.votes[l.text] || 0) + 1;
      }
    }
    const lines = seen
      .map((g) => {
        const [text, n] = Object.entries(g.votes).sort((a, b) => b[1] - a[1] || /[:.]/.test(b[0]) - /[:.]/.test(a[0]) || b[0].length - a[0].length)[0];
        const total = Object.values(g.votes).reduce((a, b) => a + b, 0);
        return { text, votes: n, total, x: g.x, y: g.y };
      })
      // Un nombre vu une seule fois sur toutes les tailles est sans doute un reflet.
      .filter((l) => l.total >= 2)
      .sort((a, b) => a.y - b.y || a.x - b.x);
    if (lines.length) return { lines, text: lines.map((l) => l.text).join(' ') };
  }
  return { lines: [], text: '' };
}

// Pour les tests : détail d'une passe (masque, morceaux, caractères, lignes).
export const _debugRead = (img, target, polarity) => {
  const d = {};
  d.lines = tryRead(img, target, polarity, d);
  return d;
};
