// Politique de confidentialité affichée dans l'appli (même texte que docs/CONFIDENTIALITE.md), en français et en anglais.
import { lang, locale } from './i18n.js';
// À relire et adapter avant une diffusion publique ; CONTACT est l'adresse à laquelle exercer ses droits.
export const CONTACT = 'yann.geny.perso@gmail.com';
const DATE = '2026-12-20';
export const UPDATED = () => new Date(`${DATE}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });

const FR = [
  ['Qui est responsable de tes données', `Coffeegeny est édité par Yann GENY (GenyusLabs), responsable du traitement. Pour toute question ou pour exercer tes droits : ${CONTACT}.`],
  ['Ce que l’appli enregistre', 'Ton adresse e-mail et ton prénom (pour ton compte), ou les informations transmises par Google si tu te connectes avec Google (adresse e-mail, nom). Tes postes café, cafés (dont la photo du paquet si tu en prends une), recettes et tasses (réglages, temps, dégustation, notes). Rien d’autre : ni position, ni contacts, ni publicité, ni mesure d’audience.'],
  ['Pourquoi', 'Uniquement pour faire fonctionner l’appli : te connecter, retrouver tes réglages et les partager avec les membres de ton foyer. Base légale : l’exécution du service que tu demandes en créant ton compte.'],
  ['Qui y a accès', 'Toi, et les membres du foyer que tu rejoins ou que tu invites avec ton code : ils voient les cafés, recettes, postes et tasses du foyer, ainsi que ton prénom. Aucune donnée n’est vendue ni cédée.'],
  ['Partage avec la communauté (facultatif)', 'Si le propriétaire du foyer l’active dans Réglages › Communauté, les recettes validées du foyer (moulin, méthode, nom du café et du torréfacteur, mouture, ratio, temps) servent à calculer des réglages médians proposés aux autres utilisateurs. Ils ne sont jamais montrés foyer par foyer : seulement des médianes d’au moins 3 foyers, sans prénom, e-mail ni notes. Désactiver le partage les retire aussitôt des calculs. Les modèles de moulin ou de machine que tu ajoutes au catalogue commun sont visibles de tous, sans ton nom.'],
  ['Où elles sont stockées', 'Chez Supabase (sous-traitant), dans un centre de données situé en Irlande (Union européenne). La connexion avec Google passe par Google. Les photos d’étiquettes et de balance sont lues sur ton téléphone et effacées aussitôt. Seule une miniature de la photo du paquet (480 pixels) est gardée avec la fiche du café, visible des membres du foyer ; tu peux la retirer à tout moment. Une copie de tes données reste sur le téléphone pour que l’appli fonctionne sans réseau, avec les modifications pas encore envoyées ; elle est effacée à la déconnexion.'],
  ['Combien de temps', 'Tant que ton compte existe. Quand tu supprimes ton compte, ton profil, ton identifiant de connexion et tes tasses sont effacés immédiatement ; un foyer dont tu étais le seul membre est effacé avec tous ses cafés et recettes.'],
  ['Tes droits', 'Dans Réglages : « Exporter mes données » (portabilité) et « Supprimer mon compte » (effacement). Tu peux aussi demander l’accès, la rectification ou la limitation à l’adresse ci-dessus, et adresser une réclamation à la CNIL (cnil.fr).'],
  ['Sécurité', 'Connexions chiffrées, mots de passe gérés par Supabase (jamais visibles par l’éditeur), et règles d’accès dans la base : chaque compte ne voit que les données de son foyer.'],
];

const EN = [
  ['Who is responsible for your data', `Coffeegeny is published by Yann GENY (GenyusLabs), the data controller. For any question or to exercise your rights: ${CONTACT}.`],
  ['What the app stores', 'Your email address and first name (for your account), or the information Google shares if you sign in with Google (email address, name). Your coffee setups, coffees (including the bag photo if you take one), recipes and cups (settings, times, tasting, ratings, notes). Nothing else: no location, no contacts, no advertising, no analytics.'],
  ['Why', 'Only to make the app work: signing you in, finding your settings and sharing them with the members of your household. Legal basis: performance of the service you request by creating your account.'],
  ['Who can see it', 'You, and the members of the household you join or invite with your code: they see the household’s coffees, recipes, setups and cups, and your first name. No data is sold or transferred.'],
  ['Sharing with the community (optional)', 'If the household owner turns it on in Settings › Community, the household’s dialled-in recipes (grinder, method, coffee and roaster name, grind, ratio, time) are used to compute median settings suggested to other users. They are never shown household by household: only medians from at least 3 households, without first name, email or notes. Turning sharing off removes them from the calculations straight away. Grinder or machine models you add to the shared catalogue are visible to everyone, without your name.'],
  ['Where it is stored', 'With Supabase (processor), in a data centre located in Ireland (European Union). Signing in with Google goes through Google. Label and scale photos are read on your phone and deleted straight away. Only a thumbnail of the bag photo (480 pixels) is kept with the coffee’s details, visible to household members; you can remove it at any time. A copy of your data stays on the phone so the app works without a network, along with changes not yet sent; it is erased when you sign out.'],
  ['How long', 'For as long as your account exists. When you delete your account, your profile, login and cups are erased immediately; a household of which you were the only member is erased along with all its coffees and recipes.'],
  ['Your rights', 'In Settings: “Export my data” (portability) and “Delete my account” (erasure). You can also request access, rectification or restriction at the address above, and lodge a complaint with the French data protection authority, the CNIL (cnil.fr).'],
  ['Security', 'Encrypted connections, passwords handled by Supabase (never visible to the publisher), and access rules in the database: each account only sees its own household’s data.'],
];

export const SECTIONS = () => (lang() === 'fr' ? FR : EN);
