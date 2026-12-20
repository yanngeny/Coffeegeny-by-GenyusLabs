// Roue des arômes, inspirée de la roue SCA : des familles, et dans chacune des notes à toucher après la tasse.
// Une tasse garde les identifiants des notes choisies (brews.flavors) ; les noms sont traduits à l'affichage.
import { t } from './i18n.js';

export const FAMILIES = [
  { id: 'fruit', name: 'Fruité', color: '#d1495b', notes: [['citrus', 'Agrumes'], ['lemon', 'Citron'], ['orange', 'Orange'], ['grapefruit', 'Pamplemousse'], ['bergamot', 'Bergamote'], ['redfruit', 'Fruits rouges'], ['strawberry', 'Fraise'], ['raspberry', 'Framboise'], ['cherry', 'Cerise'], ['blackcurrant', 'Cassis'], ['blueberry', 'Myrtille'], ['stonefruit', 'Fruits à noyau'], ['peach', 'Pêche'], ['apricot', 'Abricot'], ['plum', 'Prune'], ['apple', 'Pomme'], ['pear', 'Poire'], ['grape', 'Raisin'], ['tropical', 'Fruits exotiques'], ['pineapple', 'Ananas'], ['mango', 'Mangue'], ['passionfruit', 'Fruit de la passion'], ['driedfruit', 'Fruits secs'], ['fig', 'Figue'], ['date', 'Datte']] },
  { id: 'floral', name: 'Floral', color: '#b5779f', notes: [['jasmine', 'Jasmin'], ['rose', 'Rose'], ['orangeblossom', 'Fleur d’oranger'], ['chamomile', 'Camomille'], ['lavender', 'Lavande'], ['blacktea', 'Thé noir']] },
  { id: 'sweet', name: 'Sucré', color: '#e09f3e', notes: [['honey', 'Miel'], ['caramel', 'Caramel'], ['brownsugar', 'Sucre roux'], ['maple', 'Sirop d’érable'], ['vanilla', 'Vanille'], ['molasses', 'Mélasse']] },
  { id: 'cocoa', name: 'Chocolaté', color: '#6f4518', notes: [['darkchoc', 'Chocolat noir'], ['milkchoc', 'Chocolat au lait'], ['cocoa', 'Cacao']] },
  { id: 'nutty', name: 'Fruits à coque', color: '#a47148', notes: [['hazelnut', 'Noisette'], ['almond', 'Amande'], ['walnut', 'Noix'], ['peanut', 'Cacahuète']] },
  { id: 'spice', name: 'Épicé', color: '#9e2a2b', notes: [['cinnamon', 'Cannelle'], ['clove', 'Clou de girofle'], ['nutmeg', 'Muscade'], ['pepper', 'Poivre'], ['anise', 'Anis']] },
  { id: 'roast', name: 'Torréfié', color: '#4a3b2f', notes: [['toast', 'Pain grillé'], ['cereal', 'Céréales'], ['malt', 'Malt'], ['tobacco', 'Tabac'], ['smoky', 'Fumé']] },
  { id: 'green', name: 'Végétal', color: '#5b8c51', notes: [['herbal', 'Herbacé'], ['greentea', 'Thé vert'], ['vegetal', 'Légume'], ['olive', 'Olive']] },
  { id: 'off', name: 'Défauts', color: '#7d7d7d', notes: [['ashy', 'Cendré'], ['rubber', 'Caoutchouc'], ['papery', 'Papier, carton'], ['earthy', 'Terreux'], ['fermented', 'Fermenté'], ['sour', 'Aigre']] },
];

const NOTES = new Map(FAMILIES.flatMap((f) => f.notes.map(([id, name]) => [id, { id, name, family: f }])));
export const noteOf = (id) => NOTES.get(id) || null;
export const noteName = (id) => (NOTES.has(id) ? t(NOTES.get(id).name) : '');
export const ALL_FLAVOR_TEXTS = FAMILIES.flatMap((f) => [f.name, ...f.notes.map(([, n]) => n)]);

// Identifiants connus, sans doublon, dans l'ordre de la roue.
export function cleanFlavors(ids) {
  const set = new Set((ids || []).filter((id) => NOTES.has(id)));
  return [...NOTES.keys()].filter((id) => set.has(id));
}
export const flavorLine = (ids) => cleanFlavors(ids).map(noteName).join(', ');

// Arômes les plus souvent notés pour un ensemble de tasses : [{ id, name, n, color }], du plus fréquent au moins.
export function flavorCounts(brews, limit = 8) {
  const c = new Map();
  for (const b of brews) for (const id of cleanFlavors(b.flavors)) c.set(id, (c.get(id) || 0) + 1);
  return [...c.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id, n]) => ({ id, name: noteName(id), n, color: NOTES.get(id).family.color }));
}
