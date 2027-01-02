// Nouveautés de chaque version, la plus récente d'abord : affichées une fois après une mise à jour, et à la demande
// dans les réglages. À compléter à chaque version (un test le vérifie). Livrées avec l'appli : lisibles hors ligne.
import { VERSION } from './version.js';

export const CHANGELOG = [
  {
    v: '2.56.0',
    fr: { title: 'pense à nettoyer ta machine', notes: ['L’appli peut te rappeler de nettoyer le groupe et de détartrer ta machine, selon le nombre d’espressos. Tout est éteint au départ : règle-le dans Réglages › Postes café › Entretien.', 'Une idée de l’un de vous. Merci !'] },
    en: { title: 'remember to clean your machine', notes: ['The app can remind you to clean the group head and descale your machine, based on how many espressos you make. Everything is off to start with: set it up in Settings › Coffee stations › Maintenance.', 'This idea came from one of you. Thank you!'] },
  },
  {
    v: '2.55.0',
    fr: { title: 'l’écran reste allumé', notes: ['Dans Réglages › Mesure et chrono, tu peux garder l’écran allumé pendant toute la préparation : de l’écran du matin jusqu’au conseil après ta tasse. À choisir sur chaque appareil.', 'Pendant le chrono, l’écran ne s’éteint plus en attendant le bruit de la pompe, ni quand tu reviens d’une autre appli.'] },
    en: { title: 'the screen stays on', notes: ['In Settings › Measuring and timer, you can keep the screen on while you make your coffee: from the morning screen to the advice after your cup. Choose it on each device.', 'On the timer, the screen no longer turns off while waiting for the pump’s sound, or when you come back from another app.'] },
  },
  {
    v: '2.54.1',
    fr: { title: 'plus de demande de micro sur iPhone et iPad', notes: ['Sur iPhone et iPad, le chrono ne demande plus l’accès au micro : il démarre quand tu touches Lancer. Pour qu’il suive le bruit de la pompe, coche l’option dans Réglages › Mesure et chrono ; l’appareil redemandera alors l’accès à chaque tasse.'] },
    en: { title: 'no more microphone request on iPhone and iPad', notes: ['On iPhone and iPad, the timer no longer asks for the microphone: it starts when you tap Start. To have it follow the pump’s sound, tick the option in Settings › Measuring and timer; the device will then ask for access with every cup.'] },
  },
  {
    v: '2.54.0',
    fr: { title: 'une vraie appli sur tablette', notes: ['Sur tablette, l’appli prend enfin toute la place. En paysage : le menu à gauche, et tes dernières tasses à côté de ta recette. Noter une tasse tient presque sur un seul écran.', 'Le bruit de ta pompe est maintenant gardé sur ton compte : tu le retrouves sur tes autres appareils. Si l’un d’eux l’entend mal, réenregistre-le dessus : chaque appareil garde le sien.'] },
    en: { title: 'a proper app on tablets', notes: ['On a tablet, the app finally uses the whole screen. In landscape: the menu on the left, and your latest cups next to your recipe. Rating a cup fits on almost a single screen.', 'Your pump’s sound is now kept in your account, so your other devices find it. If one of them hears it badly, record it again there: each device keeps its own.'] },
  },
  {
    v: '2.53.0',
    fr: { title: 'ton matériel exact, sans deviner', notes: ['Machine et moulin se choisissent maintenant dans le catalogue. Tape une marque, « Sage » par exemple, pour voir tous ses modèles.', 'Ton modèle n’y est pas ? Demande son ajout : tu continues avec son nom, et ton poste se met à jour tout seul dès qu’il est ajouté.'] },
    en: { title: 'your exact gear, no guessing', notes: ['Machine and grinder are now picked from the catalog. Type a brand, “Sage” for example, to see all its models.', 'Can’t find yours? Ask us to add it: you carry on with its name, and your station updates by itself once it’s added.'] },
  },
  {
    v: '2.52.0',
    fr: { title: 'les réglages des autres, et un bouton Retour fiable', notes: ['À la première tasse d’un café, vois les réglages réussis que d’autres ont publiés pour lui. La mouture n’est reprise que si vous avez le même moulin ; sinon, tu pars de leur ratio et de leur temps.', 'Le bouton Retour du téléphone revient toujours à la page d’avant : deux retours rapides ne ferment plus l’appli.', 'Retour pendant une tasse : l’appli demande avant de l’abandonner.'] },
    en: { title: 'other people’s settings, and a reliable Back button', notes: ['On the first cup of a coffee, see the settings that worked for others who shared it. The grind is only copied if you have the same grinder; otherwise you start from their ratio and time.', 'The phone’s Back button always goes to the previous page: two quick presses no longer close the app.', 'Back during a cup: the app asks before discarding it.'] },
  },
  {
    v: '2.51.0',
    fr: { title: 'latte, cappuccino, americano et café glacé', notes: ['Ajoute du lait, de l’eau, du tonic ou des glaçons à une recette : touche + sur l’écran du matin. Le nom suit les quantités : cortado, flat white, cappuccino, latte…', 'Nouvelle fiche recette : un curseur pour le ratio, un autre pour ce que tu ajoutes.', 'Un latte se note en une question, et le conseil porte sur la quantité de lait. Le café nature garde sa notation complète et la roue des arômes.', 'V60 glacé : l’eau se partage toute seule entre eau chaude et glaçons.'] },
    en: { title: 'latte, cappuccino, americano and iced coffee', notes: ['Add milk, water, tonic or ice to a recipe: tap + on the morning screen. The name follows the amounts: cortado, flat white, cappuccino, latte…', 'New recipe page: one slider for the ratio, another for what you add.', 'A latte is rated with one question, and the advice is about the milk. Black coffee keeps its full tasting and the flavour wheel.', 'Iced V60: the water splits by itself between hot water and ice.'] },
  },
  {
    v: '2.50.0',
    fr: { title: 'la grande roue des arômes', notes: ['Les arômes se choisissent sur une grande roue en couleurs : fais-la tourner du doigt, touche ce que tu reconnais.', 'Après une tasse réussie, tu peux choisir de publier aussi les prochaines au comptoir. Chaque tasse se décoche avant de partir, et tout s’arrête dans Réglages › Mon pseudo.'] },
    en: { title: 'the big flavour wheel', notes: ['Flavours are picked on a big colourful wheel: spin it with your finger, tap what you recognise.', 'After a great cup, you can choose to share the next ones at the counter too. Each cup can be unticked before it goes, and it all stops in Settings › My username.'] },
  },
  {
    v: '2.49.0',
    fr: { title: 'fini les cafés en double', notes: ['Quand tu ajoutes un café, depuis un lien, une recette partagée, le café de la semaine ou à la main, l’appli le compare aux tiens et te montre à quel point il ressemble à un café que tu as déjà.', 'Si c’est le même, ta fiche est gardée et ses champs vides sont complétés.', 'Depuis la page d’un café partagé, un bouton ramène à ton appli.'] },
    en: { title: 'no more duplicate coffees', notes: ['When you add a coffee, from a link, a shared recipe, the coffee of the week or by hand, the app compares it with yours and shows how close it is to one you already have.', 'If it’s the same one, your coffee is kept and its empty fields are filled in.', 'On a shared coffee’s page, a button takes you back to your app.'] },
  },
  {
    v: '2.48.1',
    fr: { title: 'le score du café de la semaine', notes: ['Le café de la semaine affiche son score SCA et son procédé.'] },
    en: { title: 'the coffee of the week’s score', notes: ['The coffee of the week shows its SCA score and its process.'] },
  },
  {
    v: '2.48.0',
    fr: { title: 'une démo qui va jusqu’au bout', notes: ['La démo montre maintenant la tasse du lendemain, une fois le conseil suivi, et ce que l’appli sait faire d’autre. Pour la revoir : tout en bas des réglages.', 'L’appli compte combien de fois par jour la démo est ouverte : des totaux, sans rien sur toi. La politique de confidentialité le précise.'] },
    en: { title: 'a demo that goes all the way', notes: ['The demo now shows the next day’s cup, once the advice is followed, and what else the app can do. To watch it again: at the very bottom of the settings.', 'The app counts how many times a day the demo is opened: totals, with nothing about you. The privacy policy says so.'] },
  },
  {
    v: '2.47.0',
    fr: { title: 'une page pour présenter l’appli', notes: ['Tu veux montrer Coffeegeny à quelqu’un ? Une page explique tout en deux minutes : https://yanngeny.github.io/Coffeegeny-by-GenyusLabs/decouvrir/'] },
    en: { title: 'a page to introduce the app', notes: ['Want to show Coffeegeny to someone? One page explains it all in two minutes: https://yanngeny.github.io/Coffeegeny-by-GenyusLabs/decouvrir/en/'] },
  },
  {
    v: '2.46.0',
    fr: { title: 'le comptoir se fait remarquer', notes: ['Après une tasse à 4 ou 5 étoiles, l’appli te propose de la montrer au comptoir, avec un aperçu de ce que les autres verront. Après deux « Pas cette fois » de suite, elle ne demande plus.', 'Le café de la semaine s’affiche à la première ouverture. Si tu as autorisé les notifications, il est aussi annoncé le lundi matin (à couper dans Réglages, Rappels).', 'Un point sur l’onglet Comptoir signale une nouvelle tasse ou un nouveau café mis en avant.', 'L’appli propose d’activer les notifications dans une fenêtre plus claire, à la place du bandeau de l’écran du matin.'] },
    en: { title: 'the counter gets noticed', notes: ['After a 4 or 5 star cup, the app offers to show it at the counter, with a preview of what others will see. After two “Not this time” in a row, it stops asking.', 'The coffee of the week shows up the first time you open the app. If you allowed notifications, it is also announced on Monday morning (turn it off in Settings, Reminders).', 'A dot on the Counter tab signals a new cup or a new featured coffee.', 'The app now offers to turn on notifications in a clearer window, instead of the banner on the morning screen.'] },
  },
  {
    v: '2.45.0',
    fr: { title: 'une recherche de matériel bien meilleure', notes: ['La recherche de machine et de moulin comprend les fautes de frappe, les mots dans le désordre et beaucoup de références comme EP2231 ou EC9335.', 'Dans Postes café, les modèles s’affichent aussi pendant la frappe.', 'Les De’Longhi Autentica et Magnifica Evo Next sont dans la liste.', 'Pour plusieurs De’Longhi et Philips, la graduation du moulin intégré est déjà remplie.'] },
    en: { title: 'a much better gear search', notes: ['The machine and grinder search handles typos, words in any order and many reference numbers such as EP2231 or EC9335.', 'In Coffee setups, models also show up as you type.', 'De’Longhi Autentica and Magnifica Evo Next are in the list.', 'For several De’Longhi and Philips machines, the built-in grinder’s scale is already filled in.'] },
  },
  {
    v: '2.44.0',
    fr: { title: 'le programme du comptoir', notes: ['Administrateurs : le torréfacteur de la semaine se prépare maintenant plusieurs semaines à l’avance, dans un programme où l’on voit les semaines libres.'] },
    en: { title: 'the counter’s schedule', notes: ['Admins: the roaster of the week can now be prepared several weeks ahead, in a schedule that shows the free weeks.'] },
  },
  {
    v: '2.43.1',
    fr: { title: 'connexion Google plus claire', notes: ['La fenêtre de Google affiche maintenant l’adresse de Coffeegeny, au lieu d’une suite de lettres.', 'Les questions (« Supprimer ce café ? »…) et le calendrier s’affichent maintenant dans l’appli, à ses couleurs.'] },
    en: { title: 'clearer Google sign-in', notes: ['Google’s window now shows Coffeegeny’s address, instead of a string of letters.', 'Questions (“Delete this coffee?”…) and the calendar now appear inside the app, in its own style.'] },
  },
  {
    v: '2.43.0',
    fr: { title: 'des premiers pas guidés', notes: ['Une démo de 30 secondes avec un café d’exemple, sans compte. Pour la montrer à quelqu’un : tout en bas des réglages, « Revoir la démo ».', 'À la création d’un compte, quatre questions suffisent : ta façon de faire, ta machine, ton moulin, ton premier paquet. Le catalogue remplit les réglages du moulin.'] },
    en: { title: 'guided first steps', notes: ['A 30-second demo with a sample coffee, no account needed. To show it to someone: at the very bottom of the settings, “Watch the demo again”.', 'When you create an account, four questions are enough: how you brew, your machine, your grinder, your first bag. The catalogue fills in the grinder’s settings.'] },
  },
  {
    v: '2.42.0',
    fr: { title: 'partage tes cafés préférés', notes: ['« Partager ce café », sur sa fiche ou après une tasse à 4 ou 5 étoiles : une belle image avec le torréfacteur, les arômes et ta phrase, et un lien à coller en commentaire.', 'Le lien ouvre la fiche du café et ta recette, sans compte. « Ajouter à mes cafés » range le tout dans l’appli.'] },
    en: { title: 'share your favourite coffees', notes: ['“Share this coffee”, on its page or after a 4 or 5 star cup: a nice image with the roaster, the flavours and your sentence, and a link to paste in a comment.', 'The link opens the coffee’s page and your recipe, no account needed. “Add to my coffees” puts it all in the app.'] },
  },
  {
    v: '2.41.0',
    fr: { title: 'SOS réglage', notes: ['Une tasse ratée ? Touche « Tasse ratée ? » à la fin : l’appli prépare une image avec tes réglages et copie un lien, à partager sur Facebook ou avec un ami.', 'Ceux qui ouvrent le lien te proposent une mouture et un poids, sans compte. Tu es prévenu, et « Essayer » prépare ta prochaine tasse.', 'L’écran du matin est plus léger. Touche les poids pour changer la dose du jour, le crayon pour modifier la recette ; la façon de mesurer se choisit dans les réglages.', 'Partager une tasse ouvre maintenant le menu de partage du téléphone.'] },
    en: { title: 'dial-in SOS', notes: ['A cup gone wrong? Tap “Cup gone wrong?” at the end: the app makes an image with your settings and copies a link, to share on Facebook or with a friend.', 'People who open the link suggest a grind and a weight, no account needed. You’re notified, and “Try” sets up your next cup.', 'The morning screen is lighter. Tap the weights to change today’s dose, the pencil to edit the recipe; how you measure is chosen in the settings.', 'Sharing a cup now opens the phone’s share menu.'] },
  },
  {
    v: '2.40.1',
    fr: { title: 'des réglages mieux rangés', notes: ['Les outils d’administration du comptoir ont leur propre rubrique, bien séparée de tes réglages. Elle n’apparaît que chez les administrateurs.'] },
    en: { title: 'tidier settings', notes: ['The counter’s administration tools have their own section, clearly separate from your settings. Only administrators see it.'] },
  },
  {
    v: '2.40.0',
    fr: { title: 'le comptoir ouvre', notes: ['Un nouvel écran, « Comptoir » : les tasses publiées par les autres, et leur recette à essayer en un geste.', 'Après ta tasse, touche « Publier au comptoir ». Rien n’est publié sans ton accord, et jamais ton prénom, ton e-mail ni tes notes.', 'Offre un ☕, suis quelqu’un, trouve ceux qui ont le même moulin ou la même machine que toi.'] },
    en: { title: 'the counter opens', notes: ['A new screen, “Counter”: cups shared by others, and their recipe to try in one tap.', 'After your cup, tap “Share at the counter”. Nothing is shared without your say, and never your first name, email or notes.', 'Offer a ☕, follow someone, find people with the same grinder or machine as you.'] },
  },
  {
    v: '2.39.0',
    fr: { title: 'tout sous le pouce', notes: ['Une barre en bas : Cafés, Historique, ton café au centre et Réglages. On touche, ou on glisse d’un écran à l’autre.', 'Nouvel écran « Mes cafés » : fraîcheur de chaque paquet, ce qu’il en reste, et l’ajout d’un paquet par photo.', 'Le bouton Retour du téléphone revient en arrière dans l’appli au lieu de la fermer.'] },
    en: { title: 'everything under your thumb', notes: ['A bar at the bottom: Coffees, History, your coffee in the middle and Settings. Tap, or swipe from one screen to the next.', 'New “My coffees” screen: how fresh each bag is, how much is left, and adding a bag with a photo.', 'The phone’s Back button now goes back inside the app instead of closing it.'] },
  },
  {
    v: '2.38.0',
    fr: { title: 'corriger une tasse après coup', notes: ['Dans l’historique, le crayon rouvre une de tes tasses : dégustation, arômes, étoiles, note, temps, poids et mouture.', 'Un café peut avoir plusieurs procédés, par exemple « Nature, Anaérobie ». Le lecteur d’étiquettes les remplit aussi.'] },
    en: { title: 'fix a cup afterwards', notes: ['In the history, the pencil reopens one of your cups: tasting, flavours, stars, note, time, weight and grind.', 'A coffee can have several processes, for example “Natural, Anaerobic”. The label reader fills them in too.'] },
  },
  {
    v: '2.37.0',
    fr: { title: 'un lecteur d’étiquettes tout neuf', notes: ['La photo du paquet remplit bien mieux la fiche : nom, torréfacteur, origine, producteur, altitude, variété, note SCA, torréfaction, arômes.', 'Il lit aussi les photos couchées ou sombres, les reflets et le texte en arc de cercle.', 'Toujours sur ton téléphone, rien n’est envoyé. Le lecteur se télécharge une fois (14 Mo) à la première photo.'] },
    en: { title: 'a brand-new label reader', notes: ['A photo of the bag now fills in the coffee sheet much better: name, roaster, origin, producer, altitude, variety, SCA score, roast, flavours.', 'It also reads sideways or dark photos, reflections and curved text.', 'Still on your phone, nothing is sent. The reader is downloaded once (14 MB) with your first photo.'] },
  },
  {
    v: '2.36.1',
    fr: { title: 'l’icône des rappels', notes: ['Dans la barre du haut d’Android, un rappel affiche maintenant la petite tasse au lieu d’un carré blanc.'] },
    en: { title: 'the reminder icon', notes: ['In Android’s top bar, a reminder now shows the little cup instead of a white square.'] },
  },
  {
    v: '2.36.0',
    fr: { title: 'un démarrage animé', notes: ['À l’ouverture, la tasse se remplit, le café tourne, puis elle devient le bouton de lancement. Touche l’écran pour passer.', 'Le bouton Lancer reprend le logo : une tasse vue de dessus, avec la lecture au milieu.'] },
    en: { title: 'an animated start', notes: ['When you open the app, the cup fills, the coffee swirls, then it becomes the launch button. Tap the screen to skip.', 'The Start button now uses the logo: a cup seen from above, with the play sign in the middle.'] },
  },
  {
    v: '2.35.0',
    fr: {
      title: 'des mises à jour sans souci',
      notes: [
        'L’appli se met à jour toute seule, même si tu la laisses ouverte en arrière-plan. Jamais pendant une tasse ou une saisie.',
        'Fini les mélanges entre ancienne et nouvelle version : une mise à jour s’installe en entier ou pas du tout.',
        'Les nouveautés s’affichent à la première ouverture après une mise à jour, et se relisent dans les réglages.',
      ],
    },
    en: {
      title: 'worry-free updates',
      notes: [
        'The app updates itself, even if you leave it open in the background. Never in the middle of a cup or while you are typing.',
        'No more mix of old and new versions: an update installs completely or not at all.',
        'What’s new shows the first time you open the app after an update, and can be read again in the settings.',
      ],
    },
  },
  {
    v: '2.34.1',
    fr: { title: 'les rappels par notification', notes: ['Café prêt après son repos, café qui vieillit, paquet presque vide, cold brew prêt : à activer dans Réglages › Rappels.', 'Sur iPhone, l’appli doit être installée sur l’écran d’accueil (iOS 16.4 ou plus).'] },
    en: { title: 'reminders as notifications', notes: ['Coffee rested and ready, coffee getting old, bag almost empty, cold brew ready: turn them on in Settings › Reminders.', 'On iPhone, the app must be installed on the home screen (iOS 16.4 or later).'] },
  },
  {
    v: '2.34.0',
    fr: { title: 'le V60', notes: ['Nouvelle méthode V60, avec son minuteur guidé (bloom puis versements). À ajouter dans Réglages › Postes café › ton poste.'] },
    en: { title: 'the V60', notes: ['New V60 method, with its guided timer (bloom then pours). Add it in Settings › Coffee stations › your station.'] },
  },
];

const nums = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);
export function isNewer(a, b) {
  const x = nums(a);
  const y = nums(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
export const newsSince = (seen, now = VERSION, list = CHANGELOG) => list.filter((r) => isNewer(r.v, seen) && !isNewer(r.v, now));

const KEY = 'coffeegeny.version'; // dernière version dont les nouveautés ont été vues sur ce téléphone
export function markSeen() {
  try {
    localStorage.setItem(KEY, VERSION);
  } catch {
    /* ignore */
  }
}
// Nouveautés à montrer à l'ouverture. Première utilisation : rien. Appli déjà utilisée avant la 2.35.0 (qui ne
// notait pas la version vue) : ce qui a changé depuis la 2.33.0.
export function pendingNews() {
  try {
    const seen = localStorage.getItem(KEY) || (Object.keys(localStorage).some((k) => /^(coffeegeny\.|sb-)/.test(k)) ? '2.33.0' : null);
    const news = seen ? newsSince(seen) : [];
    if (!news.length) markSeen();
    return news;
  } catch {
    return [];
  }
}
