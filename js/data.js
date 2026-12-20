// Données du foyer : chargées depuis Supabase, gardées en mémoire (et en cache local pour un démarrage
// instantané), modifiées par des appels directs à la base. Chaque écriture met à jour la copie locale.
import { sb, frError } from './supa.js';

const COLLS = ['setups', 'roasters', 'coffees', 'recipes', 'brews'];
const empty = () => ({ user: null, profile: null, household: null, people: [], setups: [], roasters: [], coffees: [], recipes: [], brews: [] });
let D = empty();
const listeners = new Set();
export const get = () => D;
export const onChange = (fn) => listeners.add(fn);
const emit = () => {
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
export function clear() {
  D = empty();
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
  D.profile = profile;
  const hid = profile.household_id;
  if (!hid) {
    Object.assign(D, { household: null, people: [], setups: [], roasters: [], coffees: [], recipes: [], brews: [] });
    saveCache();
    emit();
    return D;
  }
  const [household, people, setups, roasters, coffees, recipes, brews] = await Promise.all([
    sb.from('households').select('*').eq('id', hid).single().then(ok),
    sb.rpc('household_people', { p_id: hid }).then(ok),
    sb.from('setups').select('*').eq('household_id', hid).order('created_at').then(ok),
    sb.from('roasters').select('*').eq('household_id', hid).order('name').then(ok),
    sb.from('coffees').select('*').eq('household_id', hid).order('name').then(ok),
    sb.from('recipes').select('*').eq('household_id', hid).order('created_at').then(ok),
    sb.from('brews').select('*').eq('household_id', hid).order('brewed_at', { ascending: false }).limit(1000).then(ok),
  ]);
  Object.assign(D, { household, people, setups, roasters, coffees, recipes, brews });
  saveCache();
  emit();
  return D;
}

/* ---------- écritures ---------- */

const hid = () => {
  if (!D.profile?.household_id) throw new Error('Aucun foyer');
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
  ok(await sb.from(coll).delete().eq('id', id));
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
  saveCache();
  emit();
  return D.profile;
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
  ok(await sb.rpc('join_household', { p_code: code }));
  return refresh();
}
export async function leaveHousehold() {
  ok(await sb.rpc('leave_household', { p_id: hid() }));
  return refresh();
}
