// Photo du paquet sur la version web : l'image choisie (appareil photo ou galerie, selon le téléphone) est
// réduite dans le navigateur en miniature JPEG, comme celle de l'appli Android (480 px au plus grand côté).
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
