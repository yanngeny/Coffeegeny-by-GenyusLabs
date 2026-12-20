// Lecture photo : l'appareil photo et la reconnaissance de texte tournent sur le téléphone (plugin natif
// CoffeegenyOcr, modèle ML Kit embarqué). La photo va dans le cache privé de l'appli, est lue puis supprimée ;
// seule une miniature peut être renvoyée, pour servir de photo du paquet.
const plugin = () => window.Capacitor?.Plugins?.CoffeegenyOcr;
export const available = () => !!plugin();

// gallery : une image de la photothèque au lieu de l'appareil photo.
const src = (gallery) => ({ source: gallery ? 'gallery' : 'camera' });

// Ouvre l'appareil photo ; renvoie le texte lu, ou '' si l'utilisateur annule.
export async function scan(gallery = false) {
  const { text, cancelled } = await plugin().scan(src(gallery));
  return cancelled ? '' : String(text || '');
}

// Écran de balance : texte lu (secours) et image de 1200 px, lue par le lecteur d'afficheur à segments.
export async function scanScale(gallery = false) {
  const { text, thumb, cancelled } = await plugin().scan({ ...src(gallery), thumbnail: true, thumbSize: 1200, thumbQuality: 85 });
  return cancelled ? { text: '', thumb: '' } : { text: String(text || ''), thumb: thumb || '' };
}

// Étiquette : texte lu et miniature de la même photo ({ text: '', thumb: '' } si annulé).
export async function scanWithThumb(gallery = false) {
  const { text, thumb, cancelled } = await plugin().scan({ ...src(gallery), thumbnail: true });
  return cancelled ? { text: '', thumb: '' } : { text: String(text || ''), thumb: thumb || '' };
}

// Photo du paquet seule (sans lecture du texte) : miniature JPEG en base64, ou '' si annulé.
export async function photo(gallery = false) {
  const { thumb, cancelled } = await plugin().scan({ ...src(gallery), thumbnail: true, ocr: false });
  return cancelled ? '' : thumb || '';
}
