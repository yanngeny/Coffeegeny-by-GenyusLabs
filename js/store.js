// État de l'appli : copie de travail en localStorage ; la source de vérité partagée est le fichier JSON.
// Les préférences propres au téléphone (qui suis-je, poste actif) ne sont jamais synchronisées.
import { emptyData, normalize, uid, maxStamp, COLLECTIONS } from './model.js';

const KEY = 'coffeegeny.data.v1';
const LOCAL = 'coffeegeny.local.v1';
let data = emptyData();
let clock = 0;
const listeners = new Set();

// Horodatage des modifications : jamais en arrière par rapport à ce qui est déjà dans les données.
export function stamp() {
  clock = Math.max(Date.now(), clock + 1);
  return clock;
}
const seeClock = () => {
  clock = Math.max(clock, maxStamp(data));
};

export function load() {
  try {
    data = normalize(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    data = emptyData();
  }
  seeClock();
  return data;
}
export const get = () => data;
export const onChange = (fn) => listeners.add(fn);

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* quota ou mode privé : le fichier synchronisé reste la référence */
  }
}
function emit(origin) {
  for (const fn of listeners) fn(origin);
}
function touch() {
  data.updatedAt = new Date().toISOString();
  persist();
  emit('local');
}

export function replace(d, origin = 'remote') {
  data = d;
  seeClock();
  persist();
  emit(origin);
}

// Crée ou met à jour une ligne. Renvoie la ligne enregistrée.
export function save(coll, row) {
  if (!COLLECTIONS.includes(coll)) throw new Error('Collection inconnue : ' + coll);
  const now = stamp();
  const list = data[coll];
  const i = row.id ? list.findIndex((r) => r.id === row.id) : -1;
  const out = i >= 0 ? { ...list[i], ...row, _m: now } : { ...row, id: row.id || uid(), _m: now };
  if (i >= 0) list[i] = out;
  else list.push(out);
  touch();
  return out;
}

// Plusieurs lignes d'un coup (import) : une seule écriture.
export function saveMany(rowsByColl) {
  const now = stamp();
  for (const [coll, rows] of Object.entries(rowsByColl)) for (const r of rows) data[coll].push({ ...r, id: r.id || uid(), _m: now });
  touch();
}

export function remove(coll, id) {
  data[coll] = data[coll].filter((r) => r.id !== id);
  data.deleted.push({ id, _m: stamp() });
  touch();
}

export function setSettings(patch) {
  const now = stamp();
  const f = { ...(data.settings._f || {}) };
  for (const k of Object.keys(patch)) f[k] = now;
  data.settings = { ...data.settings, ...patch, _m: now, _f: f };
  touch();
}

/* ---------- préférences du téléphone ---------- */
let local = null;
export function prefs() {
  if (!local) {
    try {
      local = JSON.parse(localStorage.getItem(LOCAL)) || {};
    } catch {
      local = {};
    }
  }
  return local;
}
export function setPrefs(patch) {
  local = { ...prefs(), ...patch };
  try {
    localStorage.setItem(LOCAL, JSON.stringify(local));
  } catch {
    /* ignore */
  }
  emit('prefs');
}
