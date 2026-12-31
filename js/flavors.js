// Roue des arômes : des familles, et dans chacune des notes à toucher après la tasse. Chaque note a la couleur de ce
// qu'elle évoque. Familles, liste et teintes sont les nôtres : la roue de la SCA ne peut pas être reprise ni modifiée
// (licence CC BY-NC-ND).
// Une tasse garde les identifiants des notes choisies (brews.flavors) ; les noms sont traduits à l'affichage.
import { t } from './i18n.js';

export const FAMILIES = [
  { id: 'fruit', name: 'Fruité', color: '#c8323c', notes: [['citrus', 'Agrumes', '#f3b229'], ['lemon', 'Citron', '#f5dc3d'], ['orange', 'Orange', '#ee8a1f'], ['grapefruit', 'Pamplemousse', '#ef7a62'], ['bergamot', 'Bergamote', '#a9bf3f'], ['redfruit', 'Fruits rouges', '#c4203f'], ['strawberry', 'Fraise', '#d92a41'], ['raspberry', 'Framboise', '#ce3069'], ['cherry', 'Cerise', '#9c1430'], ['blackcurrant', 'Cassis', '#4b2450'], ['blueberry', 'Myrtille', '#4a5a9e'], ['stonefruit', 'Fruits à noyau', '#ec9a5a'], ['peach', 'Pêche', '#f6a873'], ['apricot', 'Abricot', '#f09a3a'], ['plum', 'Prune', '#6d2c5c'], ['apple', 'Pomme', '#86b04a'], ['pear', 'Poire', '#c3cc62'], ['grape', 'Raisin', '#72396f'], ['tropical', 'Fruits exotiques', '#f0a11a'], ['pineapple', 'Ananas', '#f4cf45'], ['mango', 'Mangue', '#f7a823'], ['passionfruit', 'Fruit de la passion', '#8d3b6b'], ['driedfruit', 'Fruits secs', '#8a5230'], ['fig', 'Figue', '#6a3b4c'], ['date', 'Datte', '#7a4524']] },
  { id: 'floral', name: 'Floral', color: '#cb679d', notes: [['jasmine', 'Jasmin', '#f3ecc2'], ['rose', 'Rose', '#e98aa4'], ['orangeblossom', 'Fleur d’oranger', '#f8d9b4'], ['chamomile', 'Camomille', '#f1d467'], ['lavender', 'Lavande', '#a18cc6'], ['blacktea', 'Thé noir', '#8c4a35']] },
  { id: 'sweet', name: 'Sucré', color: '#e39a2d', notes: [['honey', 'Miel', '#e8ab2e'], ['caramel', 'Caramel', '#c97a2b'], ['brownsugar', 'Sucre roux', '#b0703a'], ['maple', 'Sirop d’érable', '#a9562a'], ['vanilla', 'Vanille', '#f3e2ad'], ['molasses', 'Mélasse', '#4d2a1a']] },
  { id: 'cocoa', name: 'Chocolaté', color: '#6b3d22', notes: [['darkchoc', 'Chocolat noir', '#3f2116'], ['milkchoc', 'Chocolat au lait', '#8f5a37'], ['cocoa', 'Cacao', '#6e3a22']] },
  { id: 'nutty', name: 'Fruits à coque', color: '#ae7e50', notes: [['hazelnut', 'Noisette', '#b07a45'], ['almond', 'Amande', '#d9b384'], ['walnut', 'Noix', '#916b43'], ['peanut', 'Cacahuète', '#d2a45c']] },
  { id: 'spice', name: 'Épicé', color: '#9a2f25', notes: [['cinnamon', 'Cannelle', '#a8542c'], ['clove', 'Clou de girofle', '#6f3a26'], ['nutmeg', 'Muscade', '#a37a52'], ['pepper', 'Poivre', '#55504a'], ['anise', 'Anis', '#b8a35a']] },
  { id: 'roast', name: 'Torréfié', color: '#4c3c31', notes: [['toast', 'Pain grillé', '#b9803f'], ['cereal', 'Céréales', '#d8b36a'], ['malt', 'Malt', '#a8632f'], ['tobacco', 'Tabac', '#7d5b36'], ['smoky', 'Fumé', '#5d5753']] },
  { id: 'green', name: 'Végétal', color: '#497d3f', notes: [['herbal', 'Herbacé', '#6fa04a'], ['greentea', 'Thé vert', '#a5b85a'], ['vegetal', 'Légume', '#3f7a48'], ['olive', 'Olive', '#6f7230']] },
  { id: 'off', name: 'Défauts', color: '#6f7478', notes: [['ashy', 'Cendré', '#8f8f8f'], ['rubber', 'Caoutchouc', '#3a3c40'], ['papery', 'Papier, carton', '#cdbd9f'], ['earthy', 'Terreux', '#6a5138'], ['fermented', 'Fermenté', '#7f6d33'], ['sour', 'Aigre', '#c3c24a']] },
];

// Encre lisible sur une teinte (contraste d'au moins 4,5).
const light = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
export const inkOn = (h) => (light(h) > 0.179 ? '#17120f' : '#ffffff');

const NOTES = new Map(FAMILIES.flatMap((f) => f.notes.map(([id, name, color]) => [id, { id, name, color, family: f }])));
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
