// Lecture du texte d'une photo, dans un worker pour ne pas figer l'écran. Trois petits réseaux (vendor/ocr) :
// det trouve les lignes de texte, ori dit si une ligne est à l'envers, rec la lit. Entre les deux, chaque ligne est
// redressée : photo couchée, étiquette de travers, texte en arc de cercle.
// Reçoit { base, small, full } (deux tailles de la même photo : ImageData) ; répond { lines } ou { error }.
/* global ort, importScripts */
let nets = null;
async function load(base) {
  importScripts(`${base}ort.wasm.min.js`);
  ort.env.wasm.wasmPaths = base;
  ort.env.wasm.numThreads = 1; // plusieurs fils demandent des en-têtes que GitHub Pages n'envoie pas
  ort.env.logLevel = 'error';
  const open = (f) => ort.InferenceSession.create(`${base}${f}.onnx`, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
  const [det, ori, rec, chars] = await Promise.all([open('det'), open('ori'), open('rec'), fetch(`${base}chars.json`).then((r) => r.json())]);
  return { det, ori, rec, chars: ['', ...chars, ' '] };
}
const run = async (net, data, dims) => (await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', data, dims) }))[net.outputNames[0]];

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/* ---------- repérage des lignes ---------- */
async function detect({ data, width: W, height: H }) {
  const x = new Float32Array(3 * W * H);
  // Modèles entraînés en BGR.
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) x[c * W * H + i] = (data[i * 4 + 2 - c] / 255 - MEAN[c]) / STD[c];
  const p = (await run(nets.det, x, [1, 3, H, W])).data;
  const seen = new Uint8Array(W * H);
  const out = [];
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || p[s] <= 0.3) continue;
    // Composante connexe : tous les points d'une même ligne de texte.
    const pts = [s];
    seen[s] = 1;
    let sum = 0;
    for (let k = 0; k < pts.length; k++) {
      const q = pts[k];
      sum += p[q];
      const qx = q % W;
      const qy = (q / W) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = qx + dx;
          const ny = qy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const n = ny * W + nx;
          if (!seen[n] && p[n] > 0.3) {
            seen[n] = 1;
            pts.push(n);
          }
        }
    }
    if (pts.length < 12 || sum / pts.length < 0.5) continue;
    const box = minRect(pts.map((q) => [q % W, (q / W) | 0]));
    if (box && Math.min(box.a, box.b) >= 3) out.push({ ...box, pts, W });
  }
  return out;
}
function hull(P) {
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (L) => {
    const h = [];
    for (const q of L) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(P), ...half([...P].reverse())];
}
// Plus petit rectangle incliné : centre, direction u (grand côté), longueurs a (le long de u) et b.
function minRect(P) {
  const h = hull(P);
  if (h.length < 3) return null;
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const [x1, y1] = h[i];
    const [x2, y2] = h[(i + 1) % h.length];
    const l = Math.hypot(x2 - x1, y2 - y1);
    if (!l) continue;
    const ux = (x2 - x1) / l;
    const uy = (y2 - y1) / l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of h) {
      const a = x * ux + y * uy;
      const b = -x * uy + y * ux;
      if (a < a0) a0 = a;
      if (a > a1) a1 = a;
      if (b < b0) b0 = b;
      if (b > b1) b1 = b;
    }
    const area = (a1 - a0 + 1) * (b1 - b0 + 1);
    if (!best || area < best.area) best = { area, ux, uy, a: a1 - a0 + 1, b: b1 - b0 + 1, ca: (a0 + a1) / 2, cb: (b0 + b1) / 2 };
  }
  if (!best) return null;
  const { ca, cb } = best;
  let { ux, uy, a, b } = best;
  const cx = ca * ux - cb * uy;
  const cy = ca * uy + cb * ux;
  // u suit le grand côté ; pour un mot presque carré, le côté le plus horizontal.
  const swap = Math.max(a, b) < 1.4 * Math.min(a, b) ? Math.abs(uy) > Math.abs(ux) : b > a;
  if (swap) [ux, uy, a, b] = [-uy, ux, b, a];
  if (ux < -1e-6 || (Math.abs(ux) <= 1e-6 && uy < 0)) [ux, uy] = [-ux, -uy];
  return { cx, cy, ux, uy, a, b };
}

/* ---------- redressement ---------- */
// Milieu de la ligne, du début à la fin : une droite, ou une courbe si le texte est en arc.
function spine(L) {
  const { cx, cy, ux, uy, a, b, pts, W } = L;
  const at = (s, d) => [cx + s * ux - d * uy, cy + s * uy + d * ux];
  const grow = (h) => (a * h * 1.6) / (2 * (a + h)); // le réseau repère le cœur des lettres : on élargit
  const fill = pts.length / (a * b);
  if (fill < 0.68 && a > 2.2 * b * fill && b > 8) {
    const n = Math.max(6, Math.min(24, Math.round(a / 8)));
    const bins = Array.from({ length: n }, () => [0, 0]);
    for (const q of pts) {
      const x = (q % W) - cx;
      const y = ((q / W) | 0) - cy;
      const i = Math.min(n - 1, Math.max(0, Math.floor(((x * ux + y * uy) / a + 0.5) * n)));
      bins[i][0] += -x * uy + y * ux;
      bins[i][1]++;
    }
    if (bins.every(([, c]) => c)) {
      // Parabole ou cubique ajustée au milieu des lettres : régulière, même si une lettre dépasse.
      const s = bins.map((_, i) => (i + 0.5) / n - 0.5);
      const d = bins.map(([v, c]) => v / c);
      const k = polyfit(s, d, 3);
      const f = (x) => k[0] + k[1] * x + k[2] * x * x + k[3] * x ** 3;
      const err = Math.sqrt(d.reduce((m, v, i) => m + (v - f(s[i])) ** 2, 0) / n);
      const P = [];
      for (let i = 0; i <= 48; i++) P.push(at((i / 48 - 0.5) * a, f(i / 48 - 0.5)));
      let len = 0;
      for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      const h = pts.length / len;
      const sag = Math.max(...P.map((q) => Math.abs(-(q[0] - cx) * uy + (q[1] - cy) * ux)));
      if (err < h * 0.35 && sag > h * 0.35) {
        const g = grow(h);
        return { P: extend(P, 1.5 * g), h: h + 2 * g, core: h, curved: true };
      }
    }
  }
  const g = grow(b);
  return { P: [at(-a / 2 - g, 0), at(a / 2 + g, 0)], h: b + 2 * g };
}
function polyfit(x, y, deg) {
  const n = deg + 1;
  const M = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => x.reduce((s, v) => s + v ** (i + j), 0)), x.reduce((s, v, k) => s + y[k] * v ** i, 0)]);
  for (let i = 0; i < n; i++) {
    const p = M[i][i] || 1e-9;
    for (let j = i; j <= n; j++) M[i][j] /= p;
    for (let r = 0; r < n; r++) if (r !== i) for (let j = n, f = M[r][i]; j >= i; j--) M[r][j] -= f * M[i][j];
  }
  return M.map((r) => r[n]);
}
function extend(P, g) {
  const end = (p, q) => {
    const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
    return [p[0] + ((p[0] - q[0]) / l) * g, p[1] + ((p[1] - q[1]) / l) * g];
  };
  return [end(P[0], P[1]), ...P, end(P[P.length - 1], P[P.length - 2])];
}
// Bande de texte droite, de hauteur H, prélevée le long du milieu de la ligne sur la grande photo.
function strip(full, S, scale, H, fixedW, flip) {
  const P = S.P.map(([x, y]) => [(x + 0.5) * scale, (y + 0.5) * scale]);
  const acc = [0];
  for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = acc[acc.length - 1];
  const h = S.h * scale;
  const W = fixedW || Math.max(24, Math.min(2400, Math.round((len * H) / h)));
  const out = new Float32Array(3 * W * H);
  const { data, width: fw, height: fh } = full;
  // Grande photo : on moyenne quelques points par pixel pour ne pas garder le grain.
  const n = Math.max(1, Math.min(4, Math.round(h / H)));
  let seg = 1;
  for (let x = 0; x < W; x++) {
    const d = ((flip ? W - 1 - x : x) + 0.5) * (len / W);
    if (flip) while (seg > 1 && acc[seg - 1] > d) seg--;
    else while (seg < acc.length - 1 && acc[seg] < d) seg++;
    if (flip && x === 0) seg = acc.length - 1;
    const l = acc[seg] - acc[seg - 1] || 1;
    const k = (d - acc[seg - 1]) / l;
    const ux = (P[seg][0] - P[seg - 1][0]) / l;
    const uy = (P[seg][1] - P[seg - 1][1]) / l;
    const px = P[seg - 1][0] + k * l * ux;
    const py = P[seg - 1][1] + k * l * uy;
    for (let y = 0; y < H; y++) {
      const v = ((flip ? H - 1 - y : y) + 0.5) / H - 0.5;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const o = v * h + ((i + 0.5) / n - 0.5) * (h / H);
          const e = ((j + 0.5) / n - 0.5) * (len / W);
          const sx = Math.max(0, Math.min(fw - 1.001, px - o * uy + e * ux - 0.5));
          const sy = Math.max(0, Math.min(fh - 1.001, py + o * ux + e * uy - 0.5));
          const ix = sx | 0;
          const iy = sy | 0;
          const fx = sx - ix;
          const fy = sy - iy;
          const q = (iy * fw + ix) * 4;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          const dn = fw * 4;
          r += data[q] * w00 + data[q + 4] * w10 + data[q + dn] * w01 + data[q + dn + 4] * w11;
          g += data[q + 1] * w00 + data[q + 5] * w10 + data[q + dn + 1] * w01 + data[q + dn + 5] * w11;
          b += data[q + 2] * w00 + data[q + 6] * w10 + data[q + dn + 2] * w01 + data[q + dn + 6] * w11;
        }
      const m = 255 * n * n;
      const i = y * W + x;
      out[i] = b / m;
      out[W * H + i] = g / m;
      out[2 * W * H + i] = r / m;
    }
  }
  return { x: out, W, H };
}

/* ---------- lecture ---------- */
// Probabilité que la ligne soit à l'envers.
async function upsideDown(full, S, scale) {
  const { x, W, H } = strip(full, S, scale, 80, 160);
  for (let c = 0; c < 3; c++) for (let i = 0; i < W * H; i++) x[c * W * H + i] = (x[c * W * H + i] - MEAN[c]) / STD[c];
  return (await run(nets.ori, x, [1, 3, H, W])).data[1];
}
async function read(full, S, scale, flip) {
  const s = strip(full, S, scale, 48, 0, flip);
  const W = Math.max(320, s.W); // lignes courtes complétées à droite, comme à l'entraînement
  const x = new Float32Array(3 * W * 48);
  for (let c = 0; c < 3; c++) for (let y = 0; y < 48; y++) for (let i = 0; i < s.W; i++) x[c * W * 48 + y * W + i] = s.x[c * s.W * 48 + y * s.W + i] * 2 - 1;
  const o = await run(nets.rec, x, [1, 3, 48, W]);
  const [, T, C] = o.dims;
  let text = '';
  let sum = 0;
  let n = 0;
  let prev = 0;
  for (let t = 0; t < T; t++) {
    let k = 0;
    let v = -1;
    for (let c = 0; c < C; c++) {
      const q = o.data[t * C + c];
      if (q > v) {
        v = q;
        k = c;
      }
    }
    if (k && k !== prev) {
      text += nets.chars[k] ?? '';
      sum += v;
      n++;
    }
    prev = k;
  }
  return { text: text.trim(), conf: n ? sum / n : 0 };
}

async function readPhoto({ small, full }) {
  const scale = full.width / small.width;
  const found = (await detect(small)).sort((a, b) => b.a * b.b - a.a * a.b).slice(0, 80);
  const L = found.map((l) => ({ ...l, S: spine(l), len: l.a }));
  if (!L.length) return [];
  // Sens de la photo : la direction que suivent la plupart des lignes, et l'avis de toutes sur le haut et le bas.
  let c2 = 0;
  let s2 = 0;
  for (const l of L) {
    const w = l.len * Math.min(4, l.a / l.b);
    c2 += w * (l.ux * l.ux - l.uy * l.uy);
    s2 += w * 2 * l.ux * l.uy;
  }
  const axis = Math.atan2(s2, c2) / 2;
  const main = [Math.cos(axis), Math.sin(axis)];
  let vote = 0;
  for (const l of L) {
    l.down = await upsideDown(full, l.S, scale);
    const d = l.ux * main[0] + l.uy * main[1];
    l.side = d >= 0 ? 1 : -1;
    l.aligned = Math.abs(d) > 0.8 && !l.S.curved;
    if (l.aligned) vote += l.len * (0.5 - l.down) * l.side;
  }
  const dir = vote >= 0 ? 1 : -1;
  const [ux, uy] = [main[0] * dir, main[1] * dir];
  const size = Math.max(small.width, small.height);
  const lines = [];
  for (const l of L) {
    const flip = l.aligned ? l.side * dir < 0 : l.down > 0.5;
    const r = await read(full, l.S, scale, flip);
    if (r.conf < 0.6 || !/[\p{L}\d]/u.test(r.text)) continue;
    // Place de la ligne sur la photo remise à l'endroit (en millièmes du grand côté).
    const q = 1000 / size;
    lines.push({
      text: r.text,
      conf: Math.round(r.conf * 100) / 100,
      x: Math.round((l.cx * ux + l.cy * uy) * q),
      y: Math.round((-l.cx * uy + l.cy * ux) * q),
      w: Math.round(l.a * q),
      h: Math.round((l.S.core || l.b) * q * 10) / 10,
      ...(l.aligned ? {} : { off: true }),
    });
  }
  return lines;
}

self.onmessage = async ({ data: m }) => {
  try {
    nets ||= await load(m.base);
    self.postMessage({ lines: await readPhoto(m) });
  } catch (e) {
    self.postMessage({ error: String(e?.message || e) });
  }
};
