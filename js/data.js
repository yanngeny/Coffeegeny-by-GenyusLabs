// Données du foyer : chargées depuis Supabase, gardées en mémoire (et en cache local pour un démarrage
// instantané), modifiées par des appels directs à la base. Chaque écriture met à jour la copie locale.
import { sb, frError } from './supa.js';
import { t } from './i18n.js';
import { setCustomMethods } from './model.js';
import { deviceId, deviceKind, localPrint, savePumpRef, forgetPumpRef } from './pump.js';

const COLLS = ['setups', 'roasters', 'coffees', 'recipes', 'brews', 'custom_methods'];
const empty = () => ({ user: null, profile: null, household: null, people: [], setups: [], roasters: [], coffees: [], recipes: [], brews: [], custom_methods: [], catalog: [], pumps: [] });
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
  loadOutbox(user.id);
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
    for (const k of Object.keys(localStorage)) if (k.startsWith('coffeegeny.cache.') || k.startsWith('coffeegeny.outbox.')) localStorage.removeItem(k);
    OUT = [];
  } catch {
    /* ignore */
  }
  emit();
}

/* ---------- hors ligne : file d'attente des modifications ----------
 * Sans réseau, une modification s'applique tout de suite sur le téléphone et rejoint une file gardée sur le
 * téléphone ; la file part dans l'ordre dès que le réseau revient. Tant qu'elle n'est pas vide, les nouvelles
 * modifications la rejoignent aussi, pour que l'ordre soit respecté. Les nouvelles lignes reçoivent leur
 * identifiant sur le téléphone : une tasse peut ainsi pointer vers une recette créée hors ligne.
 */
const outKey = (uid) => `coffeegeny.outbox.v1.${uid}`;
let OUT = [];
let lastDropped = 0;
const saveOutbox = () => {
  try {
    if (D.user) localStorage.setItem(outKey(D.user.id), JSON.stringify(OUT));
  } catch {
    /* quota : sans gravité */
  }
};
function loadOutbox(uid) {
  try {
    OUT = JSON.parse(localStorage.getItem(outKey(uid))) || [];
  } catch {
    OUT = [];
  }
}
export const pending = () => OUT.length;
export const takeDropped = () => {
  const n = lastDropped;
  lastDropped = 0;
  return n;
};
// Erreur de réseau (et non refus de la base) : la modification attendra.
export const isNetErr = (e) => (typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|network|load failed|fetch ?error|timed? ?out|abort/i.test(String(e?.message || e || ''));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => ((Math.random() * 16) | (c === 'x' ? 0 : 8)).toString(16)));
class NetError extends Error {}
// Appel à la base : renvoie data, lève NetError si le réseau manque, Error (message traduit) si la base refuse.
async function call(fn) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new NetError('offline');
  let r;
  try {
    r = await fn();
  } catch (e) {
    if (isNetErr(e)) throw new NetError(String(e?.message || e));
    throw e;
  }
  if (r.error) {
    if (isNetErr(r.error)) throw new NetError(r.error.message);
    const err = new Error(frError(r.error));
    err.code = r.error.code;
    throw err;
  }
  return r.data;
}
// Reporte une opération de la file sur les données locales (après un rechargement depuis la base).
function applyLocal(op) {
  if (op.op === 'insert') put(op.coll, op.local);
  else if (op.op === 'update') {
    const cur = D[op.coll].find((r) => r.id === op.id);
    if (cur) put(op.coll, { ...cur, ...op.payload });
  } else if (op.op === 'delete') dropLocal(op.coll, op.id);
  else if (op.op === 'profile') D.profile = { ...D.profile, ...op.payload };
}
function enqueue(op) {
  OUT.push(op);
  saveOutbox();
  applyLocal(op);
  saveCache();
  emit();
}
async function send(op) {
  if (op.op === 'insert') {
    try {
      await call(() => sb.from(op.coll).insert(op.payload));
    } catch (e) {
      if (e.code !== '23505') throw e; // déjà envoyée (réponse perdue la première fois) : rien à refaire
    }
  } else if (op.op === 'update') await call(() => sb.from(op.coll).update(op.payload).eq('id', op.id));
  else if (op.op === 'delete') await call(() => sb.from(op.coll).delete().eq('id', op.id));
  else if (op.op === 'profile') await call(() => sb.from('profiles').update(op.payload).eq('id', D.user.id));
}
// Envoie la file dans l'ordre. S'arrête au premier souci de réseau ; une modification refusée par la base
// (droits, données) est abandonnée et comptée. Renvoie { sent, dropped, left }.
let flushing = null;
export function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    let dropped = 0;
    while (OUT.length) {
      try {
        await send(OUT[0]);
        sent++;
      } catch (e) {
        if (e instanceof NetError) break;
        dropped++;
      }
      OUT.shift();
      saveOutbox();
    }
    lastDropped += dropped;
    if (sent || dropped) emit();
    return { sent, dropped, left: OUT.length };
  })().finally(() => (flushing = null));
  return flushing;
}

const ok = ({ data, error }) => {
  if (error) throw new Error(frError(error));
  return data;
};

// Recharge tout le foyer (quelques centaines de lignes au plus : une requête par table).
export async function refresh(user = D.user) {
  if (D.user?.id !== user.id) loadOutbox(user.id);
  D.user = user;
  // Ce qui attend part d'abord : le rechargement montrera ainsi l'état à jour.
  if (OUT.length) await flush();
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
    Object.assign(D, { household: null, people: [], setups: [], roasters: [], coffees: [], recipes: [], brews: [], custom_methods: [], pumps: [] });
    saveCache();
    emit();
    return D;
  }
  const since = Date.now();
  const [household, people, setups, roasters, coffees, recipes, brews, customMethods, catalog, pumps] = await Promise.all([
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
    sb.from('pump_prints').select('setup_id,device,kind,print').eq('user_id', user.id).then((r) => (r.error ? null : r.data)),
  ]);
  Object.assign(D, { household, people, setups, roasters, coffees, recipes, brews, custom_methods: customMethods, catalog, pumps: pumps || [] });
  // Ce qui n'a pas encore pu partir reste visible.
  for (const op of OUT) applyLocal(op);
  saveCache();
  emit();
  if (pumps) syncPumps(since).catch(() => {}); // sans gravité : réessayé au prochain chargement
  return D;
}

/* ---------- bruit de la pompe : une empreinte par appareil, gardée sur le compte ---------- */
async function sendPump(setupId, { up, ...print }) {
  const row = { user_id: D.user.id, setup_id: setupId, device: deviceId(), kind: deviceKind(), print };
  await call(() => sb.from('pump_prints').upsert(row, { onConflict: 'user_id,setup_id,device' }));
  savePumpRef(setupId, { ...print, up: true });
  D.pumps = [...D.pumps.filter((r) => r.setup_id !== setupId || r.device !== row.device), row];
  saveCache();
}
// Ce qui n'est pas encore parti (enregistré hors ligne ou avant la 2.54) part ; ce qui a été oublié depuis un autre
// appareil est oublié ici aussi.
async function syncPumps(since) {
  for (const s of D.setups) {
    const mine = localPrint(s.id);
    if (!mine) continue;
    if (!mine.up) await sendPump(s.id, mine);
    // Enregistrée pendant le chargement : la liste reçue ne la connaît pas encore, on la garde.
    else if (Date.parse(mine.at) < since - 60000 && !D.pumps.some((r) => r.setup_id === s.id && r.device === deviceId())) forgetPumpRef(s.id);
  }
}
export function savePump(setupId, print) {
  savePumpRef(setupId, print);
  return sendPump(setupId, print).catch(() => {}); // hors ligne : gardée ici, envoyée au prochain chargement
}
export async function forgetPump(setupId) {
  await call(() => sb.from('pump_prints').delete().eq('user_id', D.user.id).eq('setup_id', setupId));
  forgetPumpRef(setupId);
  D.pumps = D.pumps.filter((r) => r.setup_id !== setupId);
  saveCache();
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

// Valeurs que la base mettrait d'elle-même, pour afficher tout de suite une ligne créée hors ligne.
function localDefaults(coll) {
  const now = new Date().toISOString();
  const me = D.user?.id;
  const base = { created_at: now, updated_at: now, created_by: me };
  if (coll === 'brews') return { user_id: me, params: {}, taste: {}, notes: '' };
  if (coll === 'coffees') return { ...base, status: 'active' };
  if (coll === 'recipes') return { ...base, status: 'test', params: {}, notes: '' };
  return base;
}

export async function save(coll, row) {
  if (!COLLS.includes(coll)) throw new Error('Table inconnue : ' + coll);
  const { id, ...fields } = row;
  if (!id) {
    // Nouvelle ligne : identifiant choisi ici ; une tasse garde l'heure où elle a été faite, même envoyée plus tard.
    const payload = { ...fields, id: uuid(), household_id: hid(), ...(coll === 'brews' && !fields.brewed_at ? { brewed_at: new Date().toISOString() } : {}) };
    const local = { ...localDefaults(coll), ...payload };
    if (!OUT.length) {
      try {
        const out = await call(() => sb.from(coll).insert(payload).select().single());
        put(coll, out);
        saveCache();
        emit();
        return out;
      } catch (e) {
        if (!(e instanceof NetError)) throw e;
      }
    }
    enqueue({ op: 'insert', coll, id: payload.id, payload, local });
    return local;
  }
  if (!OUT.length) {
    try {
      const out = await call(() => sb.from(coll).update(fields).eq('id', id).select().single());
      put(coll, out);
      saveCache();
      emit();
      return out;
    } catch (e) {
      if (!(e instanceof NetError)) throw e;
    }
  }
  enqueue({ op: 'update', coll, id, payload: { ...fields, ...(coll === 'brews' ? {} : { updated_at: new Date().toISOString() }) } });
  return D[coll].find((r) => r.id === id);
}

// Retire une ligne des données locales, avec les suppressions en cascade que fait la base.
function dropLocal(coll, id) {
  D[coll] = D[coll].filter((r) => r.id !== id);
  if (coll === 'coffees') {
    D.recipes = D.recipes.filter((r) => r.coffee_id !== id);
    D.brews = D.brews.filter((b) => b.coffee_id !== id);
  }
  if (coll === 'setups') D.recipes = D.recipes.filter((r) => r.setup_id !== id);
}

export async function remove(coll, id) {
  if (!OUT.length) {
    try {
      const gone = await call(() => sb.from(coll).delete().eq('id', id).select('id'));
      // Les règles de la base filtrent sans erreur : aucune ligne supprimée = pas le droit.
      if (!gone?.length) throw new Error(t('Seul le propriétaire du foyer ou la personne qui l’a ajouté peut le supprimer.'));
      dropLocal(coll, id);
      saveCache();
      emit();
      return;
    } catch (e) {
      if (!(e instanceof NetError)) throw e;
    }
  }
  // Une ligne créée hors ligne et jamais envoyée : on la retire simplement de la file.
  const i = OUT.findIndex((op) => op.op === 'insert' && op.id === id);
  if (i >= 0) {
    OUT = OUT.filter((op) => op.id !== id);
    saveOutbox();
    dropLocal(coll, id);
    saveCache();
    emit();
    return;
  }
  enqueue({ op: 'delete', coll, id });
}

export async function setProfile(patch) {
  const later = () => {
    if ('display_name' in patch) D.people = D.people.map((p) => (p.user_id === D.user.id ? { ...p, display_name: patch.display_name } : p));
    enqueue({ op: 'profile', payload: patch });
    return D.profile;
  };
  if (OUT.length) return later();
  try {
    D.profile = await call(() => sb.from('profiles').update(patch).eq('id', D.user.id).select().single());
  } catch (e) {
    if (!(e instanceof NetError)) throw e;
    return later();
  }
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

// Matériel absent du catalogue : demande d'ajout, que l'équipe traite dans Réglages › Administration › Demandes de matériel.
export async function requestGear(kind, name) {
  if (navigator.onLine === false) throw new Error(t('Pas de connexion : réessaie dans un instant.'));
  const { error } = await sb.from('gear_requests').insert({ kind, name });
  if (error && error.code !== '23505') throw new Error(error.message); // déjà demandé : très bien
}
// Demandes jugées trop vagues (« Sage ») : l'appli redemande le modèle.
export async function vagueGear() {
  const { data, error } = await sb.from('gear_requests').select('kind,name,status');
  return error ? [] : data.filter((r) => r.status === 'refused');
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

// Restauration : envoie les lignes préparées par planRestore, dans l'ordre des liens, par paquets de 200.
// Réseau nécessaire (des centaines de lignes ne passent pas par la file hors ligne).
export async function restoreRows(rows) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error(t('Connexion nécessaire pour restaurer une sauvegarde.'));
  const h = hid();
  for (const coll of ['custom_methods', 'setups', 'roasters', 'coffees', 'recipes', 'brews']) {
    const list = rows[coll] || [];
    for (let i = 0; i < list.length; i += 200) {
      const chunk = list.slice(i, i + 200).map((r) => ({ ...r, household_id: h }));
      if (chunk.length) await call(() => sb.from(coll).insert(chunk));
    }
  }
  return refresh();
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
export function exportJson(comptoir = null) {
  const me = D.user?.id;
  const strip = (rows) => rows.map(({ household_id, ...r }) => r);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'Coffeegeny',
      account: { id: me, email: D.user?.email, display_name: D.profile?.display_name, privacy_accepted_at: D.profile?.privacy_accepted_at },
      household: D.household ? { name: D.household.name, members: D.people.map((p) => ({ display_name: p.display_name, role: p.role, me: p.user_id === me })) } : null,
      ...(comptoir ? { comptoir } : {}),
      setups: strip(D.setups),
      roasters: strip(D.roasters),
      coffees: strip(D.coffees),
      recipes: strip(D.recipes),
      custom_methods: strip(D.custom_methods || []),
      pump_sounds: D.pumps || [],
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
