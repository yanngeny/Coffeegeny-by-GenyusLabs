// Lecture photo dans l'appli web : l'image choisie (appareil photo ou photothèque) est lue dans le navigateur
// par Tesseract.js, hébergé avec l'appli (vendor/tesseract, modèle français) : rien n'est envoyé ailleurs.
// Le moteur (~4,6 Mo) se télécharge au premier usage, puis reste sur le téléphone.
import { pickImage, thumbFromFile, thumbSize } from './photo.js';

export const available = () => true;

let loading = null;
// Charge le script de Tesseract une seule fois (global window.Tesseract), puis crée le lecteur français.
function engine() {
  loading ||= (async () => {
    if (!window.Tesseract) {
      await new Promise((ok, ko) => {
        const s = document.createElement('script');
        s.src = new URL('vendor/tesseract/tesseract.min.js', document.baseURI).href;
        s.onload = ok;
        s.onerror = () => ko(new Error('Lecteur d’étiquette indisponible : vérifie ta connexion et réessaie.'));
        document.head.append(s);
      });
    }
    const base = new URL('vendor/tesseract/', document.baseURI).href;
    return window.Tesseract.createWorker('fra', 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, gzip: true });
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

// Image → toile en gris, agrandie ou réduite à ~1800 px : Tesseract lit mieux un texte net et contrasté.
async function prepared(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(new Error('image'));
      i.src = url;
    });
    const big = Math.max(img.naturalWidth, img.naturalHeight) || 1;
    const { w, h } = thumbSize(img.naturalWidth, img.naturalHeight, Math.min(1800, big));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.filter = 'grayscale(1) contrast(1.25)';
    ctx.drawImage(img, 0, 0, w, h);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Texte lu sur une image (les tests remplacent le moteur par window.__fakeOcr).
export async function recognize(file) {
  if (typeof window.__fakeOcr === 'string') return window.__fakeOcr;
  const [w, canvas] = await Promise.all([engine(), prepared(file)]);
  const { data } = await w.recognize(canvas);
  return String(data?.text || '');
}

// Étiquette : texte lu et miniature de la même photo ({ text: '', thumb: '' } si on annule).
// À appeler pendant le toucher : le sélecteur d'image s'ouvre tout de suite.
export async function scanWithThumb(gallery = false) {
  const file = await pickImage(gallery);
  if (!file) return { text: '', thumb: '' };
  const [thumb, text] = await Promise.all([thumbFromFile(file).catch(() => ''), recognize(file)]);
  return { text, thumb };
}

// Photo du paquet seule : miniature JPEG en base64, ou '' si on annule.
export async function photo(gallery = false) {
  const file = await pickImage(gallery);
  return file ? thumbFromFile(file).catch(() => '') : '';
}
