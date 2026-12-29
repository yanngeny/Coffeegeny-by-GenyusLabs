// Photos (paquet, étiquette, balance) : l'image choisie (appareil photo ou photothèque) est réduite dans le
// navigateur en miniature JPEG (480 px au plus grand côté).
// Rien n'est envoyé ailleurs que dans la fiche du café.
export const MAX = 480;

// Taille de la miniature pour une image de w × h (jamais agrandie).
export function thumbSize(w, h, max = MAX) {
  const r = Math.min(1, max / Math.max(w || 1, h || 1));
  return { w: Math.max(1, Math.round(w * r)), h: Math.max(1, Math.round(h * r)) };
}

// Fichier image → miniature JPEG en base64 (sans le préfixe data:).
export async function thumbFromFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(new Error('image'));
      i.src = url;
    });
    const { w, h } = thumbSize(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.7).split(',')[1] || '';
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Image (adresse ou data:) → pixels réduits (max px au plus grand côté), pour le lecteur d'afficheur à segments.
// Le navigateur remet la photo à l'endroit d'après ses informations EXIF.
export async function imageDataFromSrc(src, max = 1200) {
  const img = await new Promise((ok, ko) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ko(new Error('image'));
    i.src = src;
  });
  const { w, h } = thumbSize(img.naturalWidth, img.naturalHeight, max);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}
export const imageDataFromBase64 = (b64, max) => imageDataFromSrc(`data:image/jpeg;base64,${b64}`, max);
export async function imageDataFromFile(file, max) {
  const url = URL.createObjectURL(file);
  try {
    return await imageDataFromSrc(url, max);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Ouvre le choix d'une image (le téléphone propose l'appareil photo ou la photothèque) et renvoie le fichier,
// ou null si on annule. À appeler pendant le toucher de l'utilisateur, avant toute attente : les navigateurs
// refusent d'ouvrir le sélecteur autrement.
// gallery : photothèque ; sinon le téléphone ouvre directement l'appareil photo (arrière).
export function pickImage(gallery = false) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (!gallery) input.setAttribute('capture', 'environment');
    let done = false;
    const finish = (f) => {
      if (done) return;
      done = true;
      resolve(f || null);
    };
    input.addEventListener('change', () => finish(input.files?.[0]));
    input.addEventListener('cancel', () => finish(null));
    // Navigateurs sans événement « cancel » : au retour sur la page, sans fichier après un moment, c'est annulé.
    window.addEventListener('focus', () => setTimeout(() => finish(input.files?.[0]), 3000), { once: true });
    input.click();
  });
}
