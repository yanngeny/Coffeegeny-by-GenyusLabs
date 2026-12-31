// Le comptoir : pseudos, tasses publiées, ☕, abonnements, signalements et torréfacteur de la semaine. Tout passe par
// des fonctions de la base (migration 20261229200000_comptoir.sql) : l'appli n'envoie que l'identifiant de la tasse,
// c'est la base qui copie les champs publics.
import { sb } from './supa.js';
import { t } from './i18n.js';
import { isMilky } from './drink.js';

const KNOWN = [
  [/pseudo déjà pris/, () => t('Ce pseudo est déjà pris.')],
  [/pseudo réservé/, () => t('Ce pseudo est réservé.')],
  [/pseudo invalide/, () => t('Entre 3 et 20 caractères : lettres sans accent, chiffres, point, tiret ou tiret bas.')],
  [/trop de tasses/, () => t('20 tasses publiées aujourd’hui, c’est le maximum : reviens demain.')],
  [/trop d.abonnements/, () => t('100 abonnements aujourd’hui, c’est le maximum : reviens demain.')],
  [/lien expiré/, () => t('Ce SOS est terminé ou le lien a expiré.')],
  [/déjà 20 réponses/, () => t('Ce SOS a déjà reçu 20 réponses.')],
  [/prénom invalide/, () => t('Prénom : 20 caractères au plus, lettres et chiffres.')],
  [/réglage impossible|réglage vide/, () => t('Vérifie les valeurs de ton réglage.')],
  [/ton propre SOS/, () => t('C’est ton propre SOS.')],
  [/trop de SOS/, () => t('5 SOS aujourd’hui, c’est le maximum : reviens demain.')],
  [/semaine déjà prise/, () => t('Cette semaine est déjà prise.')],
  [/failed to fetch|network|load failed/i, () => t('Pas de connexion Internet.')],
];
async function rpc(name, args) {
  let r;
  try {
    r = await sb.rpc(name, args);
  } catch (e) {
    r = { error: e };
  }
  if (!r.error) return r.data;
  const msg = String(r.error.message || r.error);
  const known = KNOWN.find(([re]) => re.test(msg));
  if (!known) console.error(name, msg);
  throw new Error(known ? known[1]() : t('Coffeegeny ne répond pas : réessaie dans un instant.'));
}

// SOS réglage. sosGet et sosReply marchent sans compte : c'est la page qu'ouvre le lien partagé.
export const createSos = (brew, problems) => rpc('create_sos', { p_brew: brew, p_problems: problems });
export const mySos = () => rpc('my_sos');
export const closeSos = (id) => rpc('close_sos', { p_id: id });
export const dropReply = (id) => rpc('delete_sos_reply', { p_id: id });
export const sosGet = (token) => rpc('sos_get', { p_token: token });
export const sosReply = (token, name, grind, yieldG) => rpc('sos_reply', { p_token: token, p_name: name, p_grind: grind, p_yield: yieldG });
// Ce qui cloche dans une tasse, ou null si elle n'est pas ratée (une tasse à 4 ou 5 étoiles ne l'est jamais).
export function problemsOf(brew, target, clock) {
  if (brew.rating >= 4) return null;
  const T = brew.taste || {};
  const secs = clock === 'time' ? Number(brew.params?.time) : NaN;
  const out = [];
  if (target && secs > 0 && secs < target[0]) out.push('fast');
  if (target && secs > target[1]) out.push('slow');
  if (T.acidity >= 4) out.push('sour');
  if (T.bitterness >= 4) out.push('bitter');
  if (T.astringency >= 4) out.push('dry');
  const bad = out.length || (brew.rating && brew.rating <= 2 && !isMilky(brew.params)); // un latte raté n'est pas forcément un mauvais réglage
  if (bad && T.body !== undefined && T.body !== null && T.body <= 1) out.push('weak');
  return bad ? out.slice(0, 4) : null;
}

export const PAGE = 20;
export const cleanHandle = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, '_');
export const goodHandle = (s) => /^[a-z0-9][a-z0-9._-]{2,19}$/.test(s);

// Ce qui me concerne : mon profil public (ou null), mes tasses publiées, si je suis administrateur.
export async function mine() {
  const [me, published, admin] = await Promise.all([rpc('my_public_profile'), rpc('my_published'), rpc('is_admin')]);
  return { me: me || null, published: new Set((published || []).map((x) => (typeof x === 'string' ? x : x.my_published))), admin: !!admin };
}
export const spotlight = () => rpc('current_spotlight');
export const feed = ({ following = false, user = null, before = null, limit = PAGE } = {}) => rpc('comptoir_feed', { p_following: following, p_user: user, p_before: before, p_limit: limit });

// Point sur l'onglet : dernière tasse des autres et mise en avant déjà vues, par compte, sur ce téléphone.
const seenKey = (uid) => `coffeegeny.comptoir.vu.v1.${uid}`;
const latest = (rows, spot) => ({ c: Math.max(0, ...(rows || []).filter((x) => !x.mine).map((x) => Number(x.cursor) || 0)), s: spot?.id || '' });
export function seenAll(uid, rows, spot) {
  try {
    localStorage.setItem(seenKey(uid), JSON.stringify(latest(rows, spot)));
  } catch {}
}
export function hasNews(uid, rows, spot) {
  const now = latest(rows, spot);
  let old = {};
  try {
    old = JSON.parse(localStorage.getItem(seenKey(uid)) || '{}') || {};
  } catch {}
  return now.c > (Number(old.c) || 0) || (!!now.s && now.s !== old.s);
}
// Café de la semaine déjà montré à l'ouverture (par compte, sur ce téléphone).
const weekKey = (uid) => `coffeegeny.semaine.vue.v1.${uid}`;
export function weekSeen(uid, id) {
  try {
    return localStorage.getItem(weekKey(uid)) === id;
  } catch {
    return true; // rien ne serait retenu : la fenêtre reviendrait à chaque ouverture
  }
}
export function setWeekSeen(uid, id) {
  try {
    localStorage.setItem(weekKey(uid), id);
  } catch {}
}
// « Tu la montres au comptoir ? » : seulement après une tasse à 4 ou 5 étoiles, et plus après deux refus de suite.
const noKey = (uid) => `coffeegeny.comptoir.non.v1.${uid}`;
export const MAX_NO = 2;
export function refusals(uid) {
  try {
    return Number(localStorage.getItem(noKey(uid))) || 0;
  } catch {
    return MAX_NO; // rien ne serait retenu : mieux vaut ne pas insister
  }
}
export function setRefusals(uid, n) {
  try {
    localStorage.setItem(noKey(uid), String(n));
  } catch {}
}
export const coffeePosts = (name) => rpc('coffee_posts', { p_name: name });
export const people = ({ q = '', grinder = false, machine = false, user = null }) => rpc('find_people', { p_q: q, p_grinder: grinder, p_machine: machine, p_user: user });
export const setProfile = (handle, notify = null) => rpc('set_public_profile', { p_handle: handle, p_notify: notify });
export const leave = () => rpc('delete_public_profile');
export const publish = (brew) => rpc('publish_brew', { p_brew: brew });
export const unpublish = (brew) => rpc('unpublish_brew', { p_brew: brew });
export const like = (post, on) => rpc('like_post', { p_post: post, p_on: on });
export const follow = (user, on) => rpc('follow_user', { p_user: user, p_on: on });
export const block = (user, on) => rpc('block_user', { p_user: user, p_on: on });
export const report = (post) => rpc('report_post', { p_post: post });
export const admin = () => rpc('admin_comptoir');
export const saveSpotlight = (p) => rpc('admin_save_spotlight', { p });
export const deleteSpotlight = (id) => rpc('admin_delete_spotlight', { p_id: id });
export const gearRequests = () => rpc('admin_gear');
export const gearDone = (id, gear = null) => rpc('admin_gear_done', { p_request: id, p_gear: gear });
export const gearAdd = (id, p) => rpc('admin_gear_add', { p_request: id, p });
export const review = (post, hide) => rpc('admin_review', { p_post: post, p_hide: hide });

// Une tasse publiée, au format d'une recette partagée (share.js) : « Essayer » passe par le même écran d'ajout.
export const asShare = (x) => ({ v: 1, c: x.coffee, ro: x.roaster || '', r: { m: x.method_id, mn: x.method_name || '', n: '', p: x.params, tl: null, th: null }, g: x.grinder || '', f: x.handle });
