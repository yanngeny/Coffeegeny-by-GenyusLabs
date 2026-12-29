// Lecture photo dans l'appli web : l'image choisie (appareil photo ou photothèque) est lue dans le navigateur
// (js/ocr-worker.js, moteur PaddleOCR hébergé avec l'appli dans vendor/ocr) : rien n'est envoyé ailleurs.
// Le moteur (~14 Mo) se télécharge au premier usage, puis reste sur le téléphone.
import { pickImage, thumbFromFile, thumbSize } from './photo.js';

export const available = () => true;

let worker = null;
let rest;
// Libère la mémoire du moteur une minute après la dernière photo.
const sleep = () => {
  clearTimeout(rest);
  rest = setTimeout(() => {
    worker?.terminate();
    worker = null;
  }, 60000);
};

// Photo en deux tailles : ~1150 px pour repérer les lignes, ~2400 px pour les lire.
async function pictures(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(new Error('image'));
      i.src = url;
    });
    const at = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h);
    };
    const [nw, nh] = [img.naturalWidth, img.naturalHeight];
    const k = 1152 / Math.max(nw, nh);
    const big = thumbSize(nw, nh, Math.min(2400, Math.max(nw, nh)));
    const pics = { small: at(Math.max(32, Math.round((nw * k) / 32) * 32), Math.max(32, Math.round((nh * k) / 32) * 32)), full: at(big.w, big.h) };
    brighten(pics);
    return pics;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Photo sombre : on l'éclaircit (les points les plus clairs, hors reflets, montent presque au blanc).
function brighten({ small, full }) {
  const hist = new Uint32Array(256);
  const d = small.data;
  for (let i = 0; i < d.length; i += 4) hist[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8]++;
  let top = 255;
  for (let n = 0, stop = (d.length / 4) * 0.03; top > 0 && (n += hist[top]) < stop; ) top--;
  if (top > 170) return;
  const k = Math.min(4, 225 / Math.max(1, top));
  for (const { data } of [small, full]) for (let i = 0; i < data.length; i++) if (i % 4 !== 3) data[i] *= k;
}

// Lignes lues sur une photo, remise à l'endroit : { text, lines: [{ text, conf, x, y, w, h }] }
// (les tests remplacent le moteur par window.__fakeOcr).
export async function recognize(file) {
  if (typeof window.__fakeOcr === 'string') return { text: window.__fakeOcr, lines: null };
  const pics = await pictures(file);
  clearTimeout(rest);
  worker ||= new Worker(new URL('js/ocr-worker.js', document.baseURI));
  const w = worker;
  const res = await new Promise((ok, ko) => {
    w.onmessage = (e) => ok(e.data);
    w.onerror = () => ko(new Error('worker'));
    w.postMessage({ base: new URL('vendor/ocr/', document.baseURI).href, ...pics }, [pics.small.data.buffer, pics.full.data.buffer]);
  }).catch((e) => ({ error: e.message }));
  if (res.error) {
    console.error(res.error);
    w.terminate();
    worker = null;
    throw new Error('Lecteur d’étiquette indisponible : vérifie ta connexion et réessaie.');
  }
  sleep();
  return { text: res.lines.map((l) => l.text).join('\n'), lines: res.lines };
}

// Étiquette : texte lu et miniature de la même photo ({ text: '', thumb: '' } si on annule).
// À appeler pendant le toucher : le sélecteur d'image s'ouvre tout de suite.
export async function scanWithThumb(gallery = false, onStart = () => {}) {
  const file = await pickImage(gallery);
  if (!file) return { text: '', thumb: '', lines: null };
  onStart();
  const [thumb, { text, lines }] = await Promise.all([thumbFromFile(file).catch(() => ''), recognize(file)]);
  return { text, thumb, lines };
}

// Photo du paquet seule : miniature JPEG en base64, ou '' si on annule.
export async function photo(gallery = false) {
  const file = await pickImage(gallery);
  return file ? thumbFromFile(file).catch(() => '') : '';
}
