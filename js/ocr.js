// Lecture photo : l'appareil photo et la reconnaissance de texte tournent sur le téléphone (plugin natif
// CoffeegenyOcr, modèle ML Kit embarqué). La photo va dans le cache privé de l'appli, est lue puis supprimée.
const plugin = () => window.Capacitor?.Plugins?.CoffeegenyOcr;
export const available = () => !!plugin();

// Ouvre l'appareil photo ; renvoie le texte lu, ou '' si l'utilisateur annule.
export async function scan() {
  const { text, cancelled } = await plugin().scan();
  return cancelled ? '' : String(text || '');
}
