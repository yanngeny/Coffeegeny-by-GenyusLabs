// Données du foyer : chargées depuis Supabase, gardées en mémoire (et en cache local pour un démarrage
// instantané), modifiées par des appels directs à la base. Chaque écriture met à jour la copie locale.
import { sb, frError } from './supa.js';
import { t } from './i18n.js';
import { setCustomMethods } from './model.js';

const COLLS = ['setups', 'roasters', 'coffees', 'recipes', 'brews', 'custom_methods'];
const empty = () => ({ user: null, profile: null, household: null, people: [], setups: [], roasters: [], coffees: [], recipes: [], brews: [], custom_methods: [], catalog: [] });
let D = empty();
const listeners = new Set();
export const get = () => D;
export const onChange = (fn) => listeners.add(fn);
const emit = () => {
  setCustomMethods(D.custom_methods || []);
  for (const fn of listeners) fn();
};

const cacheKey = (uid) => `coffeegeny.cache.v2.${uid}`;
function saveCache() {
  try {
    if (D.user) localStorage.setItem(cacheKey(D.user.id), JSON.stringify({ ...D, user: { id: D.user.id, email: D.user.email } }));
  } catch {
    /* quota : sans gravité */
  }
}
export function loadCache(user) {
  try {
    const c = JSON.parse(localStorage.getItem(cacheKey(user.id)));
    if (c?.profile) {
      D = { ...empty(), ...c, user };
      return true;
    }
  } catch {
    /* ignore */
  }
  D = { ...empty(), user };
  return false;
}
// Déconnexion ou suppression du compte : rien ne reste sur le téléphone.
export function clear() {
  D = empty();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('coffeegeny.cache.')) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
  emit();
}

const ok = ({ data, error }) => {
  if (error) throw new Error(frError(error));
  return data;
};

// Recharge tout le foyer (quelques centaines de lignes au plus : une requête par table).
export async function refresh(user = D.user) {
  D.user = user;
  let profile = ok(await sb.from('profiles').select('*').eq('id', user.id).maybeSingle());
  if (!profile) profile = ok(await sb.from('profiles').insert({ id: user.id, display_name: user.user_metadata?.display_name || user.user_metadata?.given_name || '' }).select().single());
  // Profil sans foyer mais membre d'un foyer (ex. foyer rejoint depuis un autre téléphone) : on le rattache.
  if (!profile.household_id) {
    const m = ok(await sb.from('household_members').select('household_id').eq('user_id', user.id).limit(1));
    if (m.length) profile = ok(await sb.from('profiles').update({ household_id: m[0].household_id }).eq('id', user.id).select().single());
  }
  // La politique de confidentialité est acceptée à l'inscription (case à cocher) ou en continuant avec Google.
  if (!profile.privacy_accepted_at) profile = ok(await sb.from('profiles').update({ privacy_accepted_at: new Date().toISOString() }).eq('id', user.id).select().single());
  D.profile = profile;
  const hid = profile.household_id;
  if (!hid) {
    Object.assign(D, { household: null, people: [], setups: [], roasters: [], coffees: [], recipes: [], brews: [], custom_methods: [] });
    saveCache();
    emit();
    return D;
  }
  const [household, people, setups, roasters, coffees, recipes, brews, customMethods, catalog] = await Promise.all([
    sb.from('households').select('*').eq('id', hid).single().then(ok),
    sb.rpc('household_people', { p_id: hid }).then(ok),
    sb.from('setups').select('*').eq('household_id', hid).order('created_at').then(ok),
    sb.from('roasters').select('*').eq('household_id', hid).order('name').then(ok),
    sb.from('coffees').select('*').eq('household_id', hid).order('name').then(ok),
    sb.from('recipes').select('*').eq('household_id', hid).order('created_at').then(ok),
    sb.from('brews').select('*').eq('household_id', hid).order('brewed_at', { ascending: false }).limit(1000).then(ok),
    // Base pas encore migrée : pas de méthodes perso plutôt qu'une erreur.
    sb.from('custom_methods').select('*').eq('household_id', hid).order('created_at').then((r) => (r.error ? [] : r.data)),
    sb.from('catalog_gear').select('*').order('brand').limit(3000).then((r) => (r.error ? [] : r.data)),
  ]);
  Object.assign(D, { household, people, setups, roasters, coffees, recipes, brews, custom_methods: customMethods, catalog });
  saveCache();
  emit();
  return D;
}

/* ---------- écritures ---------- */

const hid = () => {
  if (!D.profile?.household_id) throw new Error(t('Aucun foyer'));
  return D.profile.household_id;
};
function put(coll, row) {
  const list = D[coll];
  const i = list.findIndex((r) => r.id === row.id);
  if (i >= 0) list[i] = row;
  else if (coll === 'brews') list.unshift(row);
  else list.push(row);
}

export async function save(coll, row) {
  if (!COLLS.includes(coll)) throw new Error('Table inconnue : ' + coll);
  const { id, ...fields } = row;
  const out = id
    ? ok(await sb.from(coll).update(fields).eq('id', id).select().single())
    : ok(await sb.from(coll).insert({ ...fields, household_id: hid() }).select().single());
  put(coll, out);
  saveCache();
  emit();
  return out;
}

export async function remove(coll, id) {
  const gone = ok(await sb.from(coll).delete().eq('id', id).select('id'));
  // Les règles de la base filtrent sans erreur : aucune ligne supprimée = pas le droit.
  if (!gone?.length) throw new Error(t('Seul le propriétaire du foyer ou la personne qui l’a ajouté peut le supprimer.'));
  D[coll] = D[coll].filter((r) => r.id !== id);
  // Suppressions en cascade côté base : on les reflète localement.
  if (coll === 'coffees') {
    D.recipes = D.recipes.filter((r) => r.coffee_id !== id);
    D.brews = D.brews.filter((b) => b.coffee_id !== id);
  }
  if (coll === 'setups') D.recipes = D.recipes.filter((r) => r.setup_id !== id);
  saveCache();
  emit();
}

export async function setProfile(patch) {
  D.profile = ok(await sb.from('profiles').update(patch).eq('id', D.user.id).select().single());
  // Le prénom apparaît aussi dans la liste des membres du foyer (et sur les tasses) : on la met à jour.
  if ('display_name' in patch) D.people = D.people.map((p) => (p.user_id === D.user.id ? { ...p, display_name: D.profile.display_name } : p));
  saveCache();
  emit();
  return D.profile;
}

// Partage anonyme des réglages avec la communauté (propriétaire du foyer).
export async function setShareCommunity(on) {
  D.household = ok(await sb.from('households').update({ share_community: !!on }).eq('id', hid()).select().single());
  saveCache();
  emit();
}

// Modèle ajouté au catalogue commun (moulin ou machine) ; renvoie la ligne créée.
export async function addCatalog(row) {
  const out = ok(await sb.from('catalog_gear').insert(row).select().single());
  D.catalog = [...D.catalog, out];
  saveCache();
  return out;
}

// Médianes de la communauté pour ce moulin et cette méthode (et ce café s'il est connu ailleurs).
// Sans réseau ou base pas encore migrée : aucune suggestion, sans erreur.
export async function communitySettings(grinderId, methodId, roaster = '', coffee = '') {
  if (!grinderId || !/^m-/.test(methodId)) return [];
  const { data, error } = await sb.rpc('community_settings', { p_grinder: grinderId, p_method: methodId, p_roaster: roaster, p_coffee: coffee });
  return error ? [] : data || [];
}

// Photo du paquet (miniature) : chargée à la demande, jamais mise en cache sur le téléphone.
export async function getPhoto(coffeeId) {
  const { data, error } = await sb.from('coffee_photos').select('data').eq('coffee_id', coffeeId).maybeSingle();
  return error ? '' : data?.data || '';
}
export async function setPhoto(coffeeId, b64) {
  if (!b64) {
    ok(await sb.from('coffee_photos').delete().eq('coffee_id', coffeeId));
    return;
  }
  ok(await sb.from('coffee_photos').upsert({ coffee_id: coffeeId, household_id: hid(), data: b64, updated_at: new Date().toISOString() }));
}

export async function renameHousehold(name) {
  D.household = ok(await sb.from('households').update({ name }).eq('id', hid()).select().single());
  saveCache();
  emit();
}
export async function createHousehold(name) {
  ok(await sb.rpc('create_household', { p_name: name }));
  return refresh();
}
export async function joinHousehold(code) {
  const h = ok(await sb.rpc('join_household', { p_code: code }));
  if (!h?.id) throw new Error(t('Code inconnu. Vérifie-le auprès de la personne qui t’invite.'));
  return refresh();
}
export const isOwner = () => D.people.some((p) => p.user_id === D.user?.id && p.role === 'owner');
export const canDelete = (row) => isOwner() || (row?.created_by && row.created_by === D.user?.id);
export async function regenerateCode() {
  const code = ok(await sb.rpc('regenerate_invite_code', { p_id: hid() }));
  D.household = { ...D.household, invite_code: code };
  saveCache();
  emit();
}
export async function removeMember(userId) {
  ok(await sb.rpc('remove_member', { p_id: hid(), p_user: userId }));
  return refresh();
}
// Droit à l'effacement : supprime le compte et tout ce qui lui appartient, puis vide le téléphone.
export async function deleteAccount() {
  ok(await sb.rpc('delete_my_account'));
  try {
    await sb.auth.signOut({ scope: 'local' });
  } catch {
    /* session déjà invalide */
  }
  clear();
}
// Droit à la portabilité : toutes les données du compte et de son foyer, en JSON lisible.
export function exportJson() {
  const me = D.user?.id;
  const strip = (rows) => rows.map(({ household_id, ...r }) => r);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'Coffeegeny',
      account: { id: me, email: D.user?.email, display_name: D.profile?.display_name, privacy_accepted_at: D.profile?.privacy_accepted_at },
      household: D.household ? { name: D.household.name, members: D.people.map((p) => ({ display_name: p.display_name, role: p.role, me: p.user_id === me })) } : null,
      setups: strip(D.setups),
      roasters: strip(D.roasters),
      coffees: strip(D.coffees),
      recipes: strip(D.recipes),
      custom_methods: strip(D.custom_methods || []),
      my_brews: strip(D.brews.filter((b) => b.user_id === me)),
    },
    null,
    2,
  );
}
export async function leaveHousehold() {
  ok(await sb.rpc('leave_household', { p_id: hid() }));
  return refresh();
}
