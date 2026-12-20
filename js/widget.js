// Widget d'écran d'accueil « Refaire mon café » (Android) : on lui envoie le café en cours et sa recette quand
// ils changent ; son bouton rouvre l'appli sur le lien com.genyuslabs.coffeegeny://launch, qui lance la tasse.
export const LAUNCH_URL = 'com.genyuslabs.coffeegeny://launch';
const plugin = () => window.Capacitor?.Plugins?.CoffeegenyWidget;
let last = '';

// payload : { title, subtitle, action } ; vide = textes par défaut du widget (« Ouvre l'appli… »).
export function updateWidget(payload) {
  const p = plugin();
  if (!p) return;
  const key = JSON.stringify(payload);
  if (key === last) return;
  last = key;
  p.update(payload).catch(() => {
    last = '';
  });
}

// Appelle onLaunch quand l'appli est ouverte (ou rouverte) par le bouton du widget.
export function listenWidgetLaunch(onLaunch) {
  const App = window.Capacitor?.Plugins?.App;
  if (!App) return;
  App.addListener?.('appUrlOpen', ({ url }) => {
    if (url && url.startsWith(LAUNCH_URL)) onLaunch();
  });
  App.getLaunchUrl?.()
    .then((r) => {
      if (r?.url && r.url.startsWith(LAUNCH_URL)) onLaunch();
    })
    .catch(() => {});
}
