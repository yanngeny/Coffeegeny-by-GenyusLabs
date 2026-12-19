// Écrans de l'appli (voir les maquettes) : Mon café, Nouvelle tasse, Journal, Cafés, fiche café, recette, réglages.
import * as store from './store.js';
import * as sync from './sync.js';
import * as storage from './storage.js';
import {
  FIELDS, FIELD_KEYS, BUILTIN, DEFAULTS, PROCESSES, STATUS, allMethods, methodOf, find, roasterName, similarRoaster,
  num, fr, parseTime, fmtTime, timeInput, ratioOf, fmtRatio, fmtField, summary, advice, brewsSorted, recipesOf,
  startingPoint, currentCoffee, people, cleanTaste, localDay, norm,
} from './model.js';
import { ic, logo, methodTag } from './icons.js';
import { checkUpdate } from './update.js';
import { VERSION } from './version.js';

const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const U = {
  tab: 'home',
  stack: [], // écrans précédents (bouton retour)
  homeRecipe: null,
  brew: null, // formulaire de tasse
  timer: null, // { start, base } chrono en cours
  cafeId: null,
  cafePoste: null,
  cafeForm: null,
  recipe: null,
  poste: null,
  method: null,
  jWho: 'me',
  jMeth: 'all',
  cafesQ: '',
  cafesDone: false,
  upd: null,
  flash: '',
};
let root;
let flashTimer;
let lastTab = '';
let tick = null;

const flash = (m) => {
  U.flash = m;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    U.flash = '';
    render();
  }, 2600);
};

/* ---------- contexte ---------- */
const me = () => store.prefs().me || '';
function activePoste(d = store.get()) {
  const id = store.prefs().posteId;
  return find(d, 'postes', id) || d.postes[0] || null;
}
const posteMethods = (d, poste) => {
  const all = allMethods(d);
  const ids = poste?.methods?.length ? poste.methods : BUILTIN.map((m) => m.id);
  return ids.map((id) => all.find((m) => m.id === id)).filter(Boolean);
};
const grinderLabel = (poste) => poste?.grinder || 'Mouture';
const coffeeName = (d, id) => find(d, 'coffees', id)?.name || 'Café supprimé';

function go(tab, push = true) {
  if (push && U.tab !== tab) U.stack.push(U.tab);
  U.tab = tab;
}
function back() {
  stopTimer();
  U.tab = U.stack.pop() || 'home';
  if (U.tab === 'brew' && !U.brew) U.tab = 'home';
}
export function goBack() {
  if (U.tab === 'home' && !U.stack.length) return false;
  back();
  render();
  return true;
}
const resetTo = (tab) => {
  stopTimer();
  U.stack = [];
  U.tab = tab;
};

/* ---------- dates ---------- */
function dayLabel(iso) {
  const day = localDay(iso);
  const today = localDay(new Date().toISOString());
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (day === today) return 'Aujourd’hui';
  if (day === localDay(y.toISOString())) return 'Hier';
  return new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}
const hour = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
function ago(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'à l’instant';
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  return `il y a ${Math.round(s / 3600)} h`;
}

/* ---------- petits composants ---------- */
const backBar = (title, right = '') => `<div class="hd"><button class="ib" data-act="back" aria-label="Retour">${ic('back')}</button><b class="hd-t">${E(title)}</b>${right || '<span style="width:44px"></span>'}</div>`;
const pill = (status) => `<span class="pill ${status}">${STATUS[status] || ''}</span>`;
const stars = (n) => (n ? `★ ${n}` : '');
const tasteLine = (t) =>
  Object.entries(t || {})
    .map(([k, v]) => `${k} ${v}`)
    .join(' · ');

function brewRow(d, b, showWho) {
  const m = methodOf(d, b.methodId);
  const poste = find(d, 'postes', b.posteId);
  const detail = [summary(m, b.params, grinderLabel(poste)), stars(b.stars) || (Object.keys(b.taste || {}).length ? '' : 'non noté')].filter(Boolean).join(' · ');
  const mine = b.who === me();
  return `<button class="row card tap" data-act="editbrew" data-v="${E(b.id)}"><span class="tag">${E(methodTag(m?.name))}</span><span class="grow"><span class="t1">${E(coffeeName(d, b.coffeeId))}</span><span class="sm">${E(detail)}</span></span><span class="rt"><span class="sm">${E(hour(b.at))}</span>${showWho ? `<span class="who ${mine ? 'me' : ''}" title="${E(b.who)}">${E((b.who || '?')[0].toUpperCase())}</span>` : ''}</span></button>`;
}

// Petites cases de paramètres (4 au plus) pour une recette.
function statTiles(m, p, poste) {
  const keys = m.fields.filter((k) => k !== 'filter' && k !== 'inverted' && p[k] !== undefined && p[k] !== null && p[k] !== '').slice(0, 4);
  if (!keys.length) return '';
  return `<div class="stats" style="--n:${keys.length}">${keys
    .map((k) => `<div class="stat"><span>${E(k === 'grind' ? grinderLabel(poste) : FIELDS[k].label)}</span><b>${E(k === 'grind' ? fr(num(p[k]), 2) : fmtField(k, p[k]))}</b></div>`)
    .join('')}</div>`;
}

/* ---------- Mon café ---------- */
function home() {
  const d = store.get();
  const S = sync.state;
  const poste = activePoste(d);
  const cur = poste ? currentCoffee(d, poste.id) : null;
  const banners = [
    !S.ref ? `<button class="banner" data-act="go" data-v="set">${ic('cloud')}<span class="grow">Choisis où enregistrer tes données (téléphone ou Google Drive)</span>${ic('right')}</button>` : '',
    S.status === 'error' ? `<button class="banner err" data-act="go" data-v="set">${ic('cloud')}<span class="grow">Synchronisation impossible : voir les réglages</span>${ic('right')}</button>` : '',
    !poste ? `<button class="banner" data-act="newposte">${ic('home')}<span class="grow">Crée ton poste café (machine, moulin, méthodes)</span>${ic('right')}</button>` : '',
  ].join('');

  let hero;
  let selMethod = null;
  if (!cur) {
    hero = `<div class="card empty"><b>Aucun café pour l’instant</b><span class="sm">Ajoute ton premier paquet, ou ouvre un fichier Coffeegeny existant dans les réglages.</span><button class="btn" data-act="newcafe">${ic('plus')}Ajouter un café</button></div>`;
  } else {
    const c = cur.coffee;
    const recs = poste ? recipesOf(d, c.id, poste.id) : [];
    const rank = { ok: 0, tune: 1, test: 2 };
    recs.sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || String(a.variant).localeCompare(String(b.variant)));
    let sel = recs.find((r) => r.id === U.homeRecipe) || recs.find((r) => r.id === cur.brew?.recipeId) || recs[0];
    const m = sel && methodOf(d, sel.methodId);
    selMethod = sel?.methodId || null;
    const meta = [roasterName(d, c.roasterId), c.process, c.altitude].filter(Boolean).join(' · ');
    hero = `<section class="card hero">
<div class="line"><span class="over">Café du moment</span>${sel ? pill(sel.status) : ''}</div>
<div><h2>${E(c.name)}</h2><div class="sm">${E(meta)}</div></div>
${recs.length > 1 ? `<div class="chips">${recs.map((r) => `<button class="chip ${r.id === sel.id ? 'on' : ''}" data-act="homerec" data-v="${E(r.id)}">${E(r.variant || methodOf(d, r.methodId)?.name)}</button>`).join('')}</div>` : sel ? `<div class="sm"><b>${E(sel.variant || m?.name)}</b></div>` : ''}
${sel && m ? statTiles(m, sel.params || {}, poste) : `<div class="sm">Pas encore de recette pour ce café sur ce poste.</div>`}
${sel ? `<button class="btn" data-act="redo" data-v="${E(sel.id)}">${ic('redo')}Refaire ce café</button>` : `<button class="btn" data-act="newbrew" data-v="${E(c.id)}">${ic('plus')}Faire une tasse</button>`}
<div class="line2"><button class="lnk" data-act="opencafe" data-v="${E(c.id)}">Fiche et historique</button><button class="lnk" data-act="go" data-v="cafes">Changer de café</button></div>
</section>`;
  }

  // Autres méthodes du poste : dernière recette utilisée pour chacune.
  let others = '';
  if (poste && cur) {
    const cards = posteMethods(d, poste)
      .filter((m) => m.id !== selMethod)
      .map((m) => {
        const r = d.recipes.filter((x) => x.posteId === poste.id && x.methodId === m.id).sort((a, b) => (b._m || 0) - (a._m || 0))[0];
        return r ? `<button class="mini" data-act="redo" data-v="${E(r.id)}"><b>${E(m.name)}</b><span class="sm">${E(coffeeName(d, r.coffeeId))}</span><span class="sm">${E(r.variant || fmtRatio(ratioOf(m, r.params)))}</span>${pill(r.status)}</button>` : '';
      })
      .filter(Boolean)
      .slice(0, 4);
    others = `<div class="sec">Autres méthodes sur ce poste</div><div class="minis">${cards.join('')}<button class="mini dash" data-act="newbrew">${ic('plus')}<span>Nouvelle tasse</span></button></div>`;
  }

  const recent = poste ? brewsSorted(d).filter((b) => b.posteId === poste.id).slice(0, 3) : [];
  return `<div class="top"><div><div class="sm">Bonjour ${E(me())}</div><h1 class="brand">${logo(28)}Coffeegeny</h1></div><button class="avatar" data-act="go" data-v="set" aria-label="Réglages : ${E(me())}">${E((me() || '?')[0].toUpperCase())}</button></div>
${poste ? `<button class="poste" data-act="cycleposte">${ic('home')}<span class="grow">Poste : ${E([poste.name, poste.machine, poste.grinder].filter(Boolean).join(' · '))}</span>${d.postes.length > 1 ? ic('down') : ''}</button>` : ''}
${banners}${hero}${others}
${recent.length ? `<div class="sec">Derniers essais<button class="lnk" data-act="go" data-v="journal">Tout voir</button></div>${recent.map((b) => brewRow(d, b, people(d).length > 1)).join('')}` : ''}`;
}

/* ---------- Nouvelle tasse ---------- */
function newBrew(opts = {}) {
  const d = store.get();
  const poste = activePoste(d);
  let { recipe, coffeeId, methodId } = opts;
  if (recipe) {
    coffeeId = recipe.coffeeId;
    methodId = recipe.methodId;
  }
  if (!coffeeId) coffeeId = poste ? currentCoffee(d, poste.id)?.coffee?.id : d.coffees[0]?.id;
  if (!methodId) methodId = posteMethods(d, poste)[0]?.id || 'm-espresso';
  if (!recipe && coffeeId && poste) recipe = d.recipes.filter((r) => r.coffeeId === coffeeId && r.methodId === methodId && r.posteId === poste.id).sort((a, b) => (b._m || 0) - (a._m || 0))[0];
  let params = {};
  let from = '';
  if (recipe) {
    params = { ...recipe.params };
    from = `Pré-rempli depuis la recette « ${recipe.variant || methodOf(d, methodId)?.name} ». Modifie seulement ce qui change.`;
  } else if (coffeeId && poste) {
    const sp = startingPoint(d, coffeeId, methodId, poste);
    if (sp) {
      params = { ...sp.params };
      from = `Point de départ repris du poste « ${sp.from?.name || '?'} ».${sp.sameGrinder ? ' Même moulin : mouture reprise, à vérifier.' : ' Moulin différent : mouture à trouver.'}`;
    }
  }
  if (!recipe && !Object.keys(params).length) params = { ...(DEFAULTS[methodId] || {}) };
  delete params.time;
  const m = methodOf(d, methodId);
  U.brew = {
    id: null,
    coffeeId: coffeeId || '',
    methodId,
    recipeId: recipe?.id || '',
    params: toForm(params),
    taste: {},
    stars: 0,
    notes: '',
    variant: recipe?.variant || '',
    from,
    target: recipe?.target || m?.target || null,
  };
  U.timer = null;
}
// Paramètres → valeurs de formulaire (texte) ; et inversement.
const toForm = (p) => Object.fromEntries(Object.entries(p || {}).map(([k, v]) => [k, FIELDS[k]?.type === 'time' ? timeInput(v) : FIELDS[k]?.type === 'bool' ? !!v : FIELDS[k]?.type === 'num' ? fr(num(v), 2) : String(v ?? '')]));
function fromForm(m, f) {
  const out = {};
  for (const k of m.fields) {
    const v = f[k];
    const t = FIELDS[k].type;
    if (t === 'bool') {
      if (v) out[k] = true;
    } else if (t === 'time') {
      const s = parseTime(v);
      if (s !== null) out[k] = s;
    } else if (t === 'num') {
      const n = num(v);
      if (n !== null) out[k] = n;
    } else if (String(v || '').trim()) out[k] = String(v).trim();
  }
  return out;
}

function fieldInput(k, v, prefix, poste) {
  const f = FIELDS[k];
  const label = k === 'grind' ? grinderLabel(poste) : f.label;
  if (f.type === 'bool') return `<label class="fld chkf"><span>${E(label)}</span><input type="checkbox" data-in="${prefix}${k}" ${v ? 'checked' : ''}></label>`;
  const unit = f.type === 'time' ? (k === 'steep' ? 'min:s' : 's') : f.unit;
  const mode = f.type === 'text' ? 'text' : 'decimal';
  const ph = f.type === 'time' ? '—' : '';
  return `<label class="fld"><span>${E(label)}</span><span class="fv"><input type="text" inputmode="${mode}" data-in="${prefix}${k}" value="${E(v ?? '')}" placeholder="${ph}" autocomplete="off">${unit ? `<i>${E(unit)}</i>` : ''}</span></label>`;
}

function brewScreen() {
  const d = store.get();
  const B = U.brew;
  const poste = B.id ? find(d, 'postes', find(d, 'brews', B.id)?.posteId) || activePoste(d) : activePoste(d);
  const m = methodOf(d, B.methodId) || BUILTIN[0];
  const p = fromForm(m, B.params);
  const coffees = d.coffees.filter((c) => c.status !== 'done' || c.id === B.coffeeId).sort((a, b) => a.name.localeCompare(b.name));
  const recs = d.recipes.filter((r) => r.coffeeId === B.coffeeId && r.methodId === B.methodId && (!poste || r.posteId === poste.id));
  const methods = posteMethods(d, poste);
  if (!methods.some((x) => x.id === m.id)) methods.push(m);
  const timeKey = m.fields.includes('time') ? 'time' : m.fields.includes('steep') ? 'steep' : null;
  const running = !!U.timer;
  const adv = advice(m, p, B.target, poste);
  const crit = d.settings.criteria;
  const title = B.id ? 'Modifier la tasse' : 'Nouvelle tasse';
  return `${backBar(title, `<span class="sm">${E(B.id ? find(d, 'brews', B.id)?.who || '' : me())}${poste ? ' · ' + E(poste.name) : ''}</span>`)}
<div class="chips" role="tablist" aria-label="Méthode">${methods.map((x) => `<button role="tab" class="chip ${x.id === m.id ? 'on' : ''}" data-act="bmethod" data-v="${E(x.id)}">${E(x.name)}</button>`).join('')}</div>
<label class="fld wide"><span>Café</span><select data-in="b.coffeeId">${coffees.length ? '' : '<option value="">Aucun café</option>'}${coffees.map((c) => `<option value="${E(c.id)}" ${c.id === B.coffeeId ? 'selected' : ''}>${E(c.name)}${c.roasterId ? ' · ' + E(roasterName(d, c.roasterId)) : ''}</option>`).join('')}<option value="__new">+ Nouveau café…</option></select></label>
${recs.length ? `<label class="fld wide"><span>Recette</span><select data-in="b.recipeId"><option value="">Sans recette</option>${recs.map((r) => `<option value="${E(r.id)}" ${r.id === B.recipeId ? 'selected' : ''}>${E(r.variant || m.name)} · ${STATUS[r.status] || ''}</option>`).join('')}</select></label>` : ''}
${B.from ? `<div class="note">${E(B.from)}</div>` : ''}
<div class="grid2">${m.fields.map((k) => fieldInput(k, B.params[k], 'p.', poste)).join('')}<div class="fld ro"><span>Ratio</span><b id="ratio">${fmtRatio(ratioOf(m, p)) || '—'}</b><span class="sm">calculé</span></div></div>
${timeKey ? `<div class="card chrono"><button class="round" data-act="timer" aria-label="${running ? 'Arrêter' : 'Démarrer'} le chrono">${ic(running ? 'stop' : 'play')}</button><div class="grow"><b id="chrono">${E(running ? fmtTime(elapsed()) : fmtTime(parseTime(B.params[timeKey])) || '0 s')}</b><div class="sm">${B.target ? `Cible ${B.target[0]}–${B.target[1]} s` : `Remplit « ${E(FIELDS[timeKey].label)} »`}</div></div>${!running && B.params[timeKey] ? `<button class="ib" data-act="timerreset" aria-label="Remettre à zéro">${ic('reset')}</button>` : ''}</div>` : ''}
<div id="advice">${adviceHtml(adv)}</div>
<div class="sec">Dégustation<span class="sm">Tout est facultatif</span></div>
${crit
  .map((k) => {
    const v = B.taste[k];
    const set = v !== undefined && v !== null;
    return `<div class="card taste ${set ? '' : 'unset'}" data-crit="${E(k)}"><div class="line"><b>${E(k)}</b><span class="tv">${set ? `<span class="val">${v} / 5</span><button class="ib sm0" data-act="tclear" data-v="${E(k)}" aria-label="Effacer ${E(k)}">${ic('x')}</button>` : '<span class="sm">non noté · touche pour noter</span>'}</span></div><input type="range" min="0" max="5" step="1" value="${set ? v : 0}" data-in="t.${E(k)}" aria-label="${E(k)}"></div>`;
  })
  .join('')}
<div class="sec">Note globale</div>
<div class="starrow">${[1, 2, 3, 4, 5].map((n) => `<button class="starb ${n <= B.stars ? 'on' : ''}" data-act="stars" data-v="${n}" aria-label="${n} étoile${n > 1 ? 's' : ''}">${ic('star')}</button>`).join('')}</div>
<label class="fld wide"><span>Notes</span><textarea rows="3" data-in="b.notes" placeholder="Fruits à noyau bien présents, finale propre…">${E(B.notes)}</textarea></label>
<label class="fld wide"><span>Nom de la recette (si tu la valides)</span><input type="text" data-in="b.variant" value="${E(B.variant)}" placeholder="${E(m.name + ' ' + (fmtRatio(ratioOf(m, p)) || ''))}"></label>
<button class="btn" data-act="savebrew">${ic('check')}${B.id ? 'Enregistrer' : 'Enregistrer la tasse'}</button>
<button class="btn sec" data-act="savebrew" data-v="validate">Enregistrer et valider comme recette</button>
${B.id ? `<button class="btn dng" data-act="delbrew">${ic('trash')}Supprimer cette tasse</button>` : ''}`;
}
const adviceHtml = (a) => (a ? `<div class="advice ${a.level}">${ic(a.level === 'ok' ? 'check' : 'tip')}<span>${E(a.text)}</span></div>` : '');

const elapsed = () => (U.timer ? Math.floor((Date.now() - U.timer.start) / 1000) : 0);
function stopTimer() {
  clearInterval(tick);
  tick = null;
  U.timer = null;
}
function liveBrew() {
  const d = store.get();
  const B = U.brew;
  if (!B || U.tab !== 'brew') return;
  const m = methodOf(d, B.methodId);
  const p = fromForm(m, B.params);
  const r = root.querySelector('#ratio');
  if (r) r.textContent = fmtRatio(ratioOf(m, p)) || '—';
  const a = root.querySelector('#advice');
  if (a) a.innerHTML = adviceHtml(advice(m, p, B.target, activePoste(d)));
}

/* ---------- Journal ---------- */
function journal() {
  const d = store.get();
  const many = people(d).length > 1;
  const usedMethods = [...new Set(d.brews.map((b) => b.methodId))].map((id) => methodOf(d, id)).filter(Boolean);
  const list = brewsSorted(d).filter((b) => (U.jWho === 'all' || b.who === me()) && (U.jMeth === 'all' || b.methodId === U.jMeth));
  let day = '';
  const rows = list
    .slice(0, 300)
    .map((b) => {
      const l = dayLabel(b.at);
      const h = l !== day ? `<div class="day">${E(l)}</div>` : '';
      day = l;
      return h + brewRow(d, b, many);
    })
    .join('');
  return `<h1>Journal</h1>
<div class="chips"><button class="chip ${U.jWho === 'me' ? 'on' : ''}" data-act="jwho" data-v="me">Moi</button><button class="chip ${U.jWho === 'all' ? 'on' : ''}" data-act="jwho" data-v="all">Tout le monde</button></div>
${usedMethods.length > 1 ? `<div class="chips"><button class="chip ${U.jMeth === 'all' ? 'on' : ''}" data-act="jmeth" data-v="all">Toutes</button>${usedMethods.map((m) => `<button class="chip ${U.jMeth === m.id ? 'on' : ''}" data-act="jmeth" data-v="${E(m.id)}">${E(m.name)}</button>`).join('')}</div>` : ''}
${rows || `<div class="card empty"><b>Pas encore de tasse</b><span class="sm">Chaque tasse enregistrée apparaît ici.</span></div>`}`;
}

/* ---------- Cafés ---------- */
function cafes() {
  const d = store.get();
  const q = norm(U.cafesQ);
  const list = d.coffees
    .filter((c) => (U.cafesDone ? c.status === 'done' : c.status !== 'done'))
    .filter((c) => !q || norm([c.name, roasterName(d, c.roasterId), c.country, c.region].join(' ')).includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="top"><h1>Cafés</h1><button class="ib" data-act="newcafe" aria-label="Nouveau café">${ic('plus')}</button></div>
<label class="search">${ic('search')}<input type="text" data-in="cafesq" value="${E(U.cafesQ)}" placeholder="Rechercher un café, un torréfacteur…"></label>
<div class="chips"><button class="chip ${!U.cafesDone ? 'on' : ''}" data-act="cafesdone" data-v="0">En cours</button><button class="chip ${U.cafesDone ? 'on' : ''}" data-act="cafesdone" data-v="1">Terminés</button></div>
${list
  .map((c) => {
    const n = d.recipes.filter((r) => r.coffeeId === c.id && r.status === 'ok').length;
    return `<button class="row card tap" data-act="opencafe" data-v="${E(c.id)}"><span class="tag">${ic('bean')}</span><span class="grow"><span class="t1">${E(c.name)}</span><span class="sm">${E([roasterName(d, c.roasterId), c.process, c.decaf ? 'Déca' : ''].filter(Boolean).join(' · '))}</span></span><span class="sm">${n ? `${n} validée${n > 1 ? 's' : ''}` : ''}</span></button>`;
  })
  .join('') || `<div class="card empty"><b>${U.cafesDone ? 'Aucun café terminé' : 'Aucun café'}</b>${U.cafesDone ? '' : `<button class="btn" data-act="newcafe">${ic('plus')}Ajouter un café</button>`}</div>`}`;
}

function cafeScreen() {
  const d = store.get();
  const c = find(d, 'coffees', U.cafeId);
  if (!c) return `${backBar('Café')}<div class="card empty"><b>Ce café n’existe plus</b></div>`;
  const postes = d.postes;
  const pid = U.cafePoste && find(d, 'postes', U.cafePoste) ? U.cafePoste : activePoste(d)?.id;
  const poste = find(d, 'postes', pid);
  const recs = d.recipes.filter((r) => r.coffeeId === c.id && r.posteId === pid);
  const specs = [c.process, c.altitude, [c.region, c.country].filter(Boolean).join(', '), c.variety, c.sca ? `SCA ${c.sca}` : '', c.roast ? `Torréfaction ${c.roast}` : '', c.decaf ? 'Décaféiné' : ''].filter(Boolean);
  let sp = '';
  if (!recs.length && poste) {
    for (const m of posteMethods(d, poste)) {
      const s = startingPoint(d, c.id, m.id, poste);
      if (s) {
        sp = `<div class="card dash"><b>Pas encore de recette sur ce poste</b><span class="sm">Point de départ proposé depuis « ${E(s.from?.name || '?')} » : ${E(summary(m, s.params, grinderLabel(poste)) || m.name)}.${s.sameGrinder ? ' Même moulin : mouture reprise, à vérifier.' : ' Moulin différent : mouture à trouver.'}</span><button class="btn sec" data-act="startfrom" data-v="${E(m.id)}">Partir de cette recette</button></div>`;
        break;
      }
    }
  }
  const hist = brewsSorted(d).filter((b) => b.coffeeId === c.id);
  const many = people(d).length > 1;
  return `${backBar('Cafés', `<button class="ib" data-act="editcafe" aria-label="Modifier la fiche">${ic('edit')}</button>`)}
<div><h1>${E(c.name)}</h1><div class="sm">${E([roasterName(d, c.roasterId), c.species].filter(Boolean).join(' · '))}</div></div>
${specs.length ? `<div class="chips">${specs.map((s) => `<span class="spec">${E(s)}</span>`).join('')}</div>` : ''}
${c.profile ? `<p class="prof">${E(c.profile)}</p>` : ''}
${c.notes ? `<div class="note">${E(c.notes)}</div>` : ''}
<div class="sec">Recettes${postes.length > 1 ? `<span class="seg">${postes.map((p) => `<button class="${p.id === pid ? 'on' : ''}" data-act="cafeposte" data-v="${E(p.id)}">${E(p.name)}</button>`).join('')}</span>` : ''}</div>
${recs
  .map((r) => {
    const m = methodOf(d, r.methodId);
    return `<button class="card rec tap" data-act="editrecipe" data-v="${E(r.id)}"><div class="line"><b>${E(r.variant || m?.name)}</b>${pill(r.status)}</div><span class="rl">${E(summary(m, r.params, grinderLabel(poste)))}${ratioOf(m, r.params) ? ' · ' + fmtRatio(ratioOf(m, r.params)) : ''}</span>${r.notes ? `<span class="sm">${E(r.notes)}</span>` : ''}</button>`;
  })
  .join('')}${sp}
${poste ? `<button class="btn sec" data-act="newrecipe">${ic('plus')}Ajouter une recette</button>` : ''}
${hist.length ? `<div class="sec">Historique des essais<span class="sm">${hist.length} tasse${hist.length > 1 ? 's' : ''}</span></div>${hist.map((b) => histRow(d, b, many)).join('')}` : ''}
<button class="btn sec" data-act="cafedone">${c.status === 'done' ? 'Remettre en cours' : 'Paquet terminé'}</button>`;
}
function histRow(d, b, many) {
  const m = methodOf(d, b.methodId);
  const poste = find(d, 'postes', b.posteId);
  const r = find(d, 'recipes', b.recipeId);
  return `<button class="hist tap" data-act="editbrew" data-v="${E(b.id)}"><i class="dot ${r?.status === 'ok' ? 'ok' : ''}"></i><span class="grow"><span class="line"><b>${E(summary(m, b.params, grinderLabel(poste)) || m?.name)}</b><span class="sm">${E(new Date(b.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))}${many ? ' · ' + E(b.who) : ''}</span></span>${b.notes ? `<span class="sm">${E(b.notes)}</span>` : ''}${Object.keys(b.taste || {}).length || b.stars ? `<span class="sm">${E([tasteLine(b.taste), stars(b.stars)].filter(Boolean).join(' · '))}</span>` : ''}</span></button>`;
}

function cafeEdit() {
  const d = store.get();
  const F = U.cafeForm;
  const t = (k, label, ph = '', mode = 'text') => `<label class="fld wide"><span>${label}</span><input type="text" inputmode="${mode}" data-in="c.${k}" value="${E(F[k] || '')}" placeholder="${E(ph)}"></label>`;
  return `${backBar(F.id ? 'Modifier le café' : 'Nouveau café')}
${t('name', 'Nom du café', 'Burundi Kayanza Shikankoni')}
<label class="fld wide"><span>Torréfacteur</span><input type="text" list="roasters" data-in="c.roaster" value="${E(F.roaster || '')}" placeholder="Les Cafés Félix"><datalist id="roasters">${d.roasters.map((r) => `<option value="${E(r.name)}">`).join('')}</datalist></label>
<div class="grid2">${t('country', 'Pays', 'Burundi')}${t('region', 'Région', 'Kayanza')}</div>
<label class="fld wide"><span>Procédé</span><input type="text" list="procs" data-in="c.process" value="${E(F.process || '')}" placeholder="Lavé"><datalist id="procs">${PROCESSES.map((p) => `<option value="${E(p)}">`).join('')}</datalist></label>
<div class="grid2">${t('altitude', 'Altitude', '1 800 m')}${t('sca', 'Score SCA', '85', 'decimal')}</div>
<div class="grid2">${t('variety', 'Variété', 'Bourbon')}${t('roast', 'Torréfaction', 'moyenne')}</div>
${t('species', 'Espèce', '100 % Arabica')}
<label class="fld wide"><span>Profil aromatique</span><textarea rows="2" data-in="c.profile" placeholder="Agrumes, thé noir, fruits à noyau">${E(F.profile || '')}</textarea></label>
<label class="fld wide"><span>Notes</span><textarea rows="2" data-in="c.notes">${E(F.notes || '')}</textarea></label>
<label class="chk"><input type="checkbox" data-in="c.decaf" ${F.decaf ? 'checked' : ''}> Décaféiné</label>
<button class="btn" data-act="savecafe">${ic('check')}Enregistrer</button>
${F.id ? `<button class="btn dng" data-act="delcafe">${ic('trash')}Supprimer ce café</button>` : ''}`;
}

/* ---------- Recette ---------- */
function recipeScreen() {
  const d = store.get();
  const R = U.recipe;
  const m = methodOf(d, R.methodId) || BUILTIN[0];
  const poste = find(d, 'postes', R.posteId);
  const methods = posteMethods(d, poste);
  if (!methods.some((x) => x.id === m.id)) methods.push(m);
  const hasTime = m.fields.includes('time');
  return `${backBar(R.id ? 'Recette' : 'Nouvelle recette')}
<div class="sm">${E(coffeeName(d, R.coffeeId))}${poste ? ' · poste ' + E(poste.name) : ''}</div>
${R.id ? '' : `<div class="chips">${methods.map((x) => `<button class="chip ${x.id === m.id ? 'on' : ''}" data-act="rmethod" data-v="${E(x.id)}">${E(x.name)}</button>`).join('')}</div>`}
<label class="fld wide"><span>Nom de la recette</span><input type="text" data-in="r.variant" value="${E(R.variant || '')}" placeholder="${E(m.name)} 1:2"></label>
<div class="chips">${Object.entries(STATUS).map(([k, l]) => `<button class="chip ${R.status === k ? 'on' : ''}" data-act="rstatus" data-v="${k}">${l}</button>`).join('')}</div>
<div class="grid2">${m.fields.map((k) => fieldInput(k, R.params[k], 'rp.', poste)).join('')}</div>
${hasTime ? `<div class="grid2"><label class="fld"><span>Temps cible mini</span><span class="fv"><input type="text" inputmode="numeric" data-in="r.lo" value="${E(R.lo ?? '')}" placeholder="${m.target?.[0] ?? 25}"><i>s</i></span></label><label class="fld"><span>Temps cible maxi</span><span class="fv"><input type="text" inputmode="numeric" data-in="r.hi" value="${E(R.hi ?? '')}" placeholder="${m.target?.[1] ?? 33}"><i>s</i></span></label></div>` : ''}
<label class="fld wide"><span>Notes</span><textarea rows="3" data-in="r.notes">${E(R.notes || '')}</textarea></label>
<button class="btn" data-act="saverecipe">${ic('check')}Enregistrer</button>
${R.id ? `<button class="btn sec" data-act="redo" data-v="${E(R.id)}">${ic('cup')}Faire une tasse avec</button><button class="btn dng" data-act="delrecipe">${ic('trash')}Supprimer la recette</button>` : ''}`;
}

/* ---------- Réglages ---------- */
function setScreen() {
  const d = store.get();
  const S = sync.state;
  const st = { off: 'Pas encore de fichier', idle: 'Prêt', syncing: 'Synchronisation…', ok: `Synchronisé · ${S.last ? ago(S.last) : ''}`, error: 'Erreur de synchronisation' }[S.status];
  const poste = activePoste(d);
  const custom = d.methods;
  const upd = U.upd;
  const card = (icon, title, body) => `<div class="card"><div class="stitle">${ic(icon)}${title}</div>${body}</div>`;
  return `<h1>Réglages</h1>
${card('user', 'Moi', `<div class="sm">Ton prénom, sur ce téléphone seulement. Il signe tes tasses.</div><input type="text" data-in="me" value="${E(me())}" placeholder="Prénom">`)}
${card('home', 'Postes café', `<div class="sm">Le poste actif de ce téléphone fixe la machine, le moulin et les recettes proposées.</div>
${d.postes.map((p) => `<div class="row"><button class="radio ${poste?.id === p.id ? 'on' : ''}" data-act="setposte" data-v="${E(p.id)}" aria-label="Poste actif : ${E(p.name)}"></button><span class="grow"><span class="t1">${E(p.name)}</span><span class="sm">${E([p.machine, p.grinder].filter(Boolean).join(' · '))}</span></span><button class="ib" data-act="editposte" data-v="${E(p.id)}" aria-label="Modifier ${E(p.name)}">${ic('edit')}</button></div>`).join('')}
<button class="chip" data-act="newposte">${ic('plus')}Nouveau poste</button>`)}
${card('flask', 'Méthodes', `<div class="sm">De base : ${BUILTIN.map((m) => E(m.name)).join(', ')}.${custom.length ? ' Les tiennes :' : ' Crée la tienne pour un nouvel appareil.'}</div>
${custom.map((m) => `<div class="row"><span class="grow"><span class="t1">${E(m.name)}</span><span class="sm">${E(m.fields.map((k) => FIELDS[k]?.label).join(', '))}</span></span><button class="ib" data-act="editmethod" data-v="${E(m.id)}" aria-label="Modifier ${E(m.name)}">${ic('edit')}</button></div>`).join('')}
<button class="chip" data-act="newmethod">${ic('plus')}Nouvelle méthode</button>`)}
${card('star', 'Dégustation', `<div class="sm">Critères notés de 0 à 5, séparés par des virgules.</div><input type="text" data-in="criteria" value="${E(d.settings.criteria.join(', '))}">`)}
${card('cloud', 'Données', `<div class="sm">${S.ref ? `Fichier : ${E(S.ref.name)}` : 'Choisis un fichier sur le téléphone ou dans Google Drive. Il est synchronisé après chaque action, et plusieurs personnes peuvent partager le même.'}</div>
<div class="sm" style="color:var(--${S.status === 'error' ? 'danger' : 'muted'});margin:6px 0 10px">${E(st)}${S.error ? ` — ${E(S.error)}` : ''}</div>
<div class="chips"><button class="chip" data-act="pickfile" data-v="new">Créer un fichier</button><button class="chip" data-act="pickfile" data-v="open">Ouvrir un fichier existant</button>${S.ref ? '<button class="chip" data-act="syncnow">Synchroniser</button>' : ''}</div>`)}
${card('info', `Coffeegeny ${E(VERSION)}`, `<div class="sm" style="margin-bottom:10px">${!upd ? 'Vérifie s’il existe une nouvelle version sur GitHub.' : upd.state === 'checking' ? 'Vérification…' : upd.state === 'error' ? E(upd.msg) : upd.newer ? `Version ${E(upd.version)} disponible.` : 'Tu as la dernière version.'}</div>
<div class="chips"><button class="chip" data-act="checkupd">Vérifier</button>${upd?.newer ? '<button class="chip on" data-act="getupd">Télécharger</button>' : ''}</div>`)}
<div class="sm" style="text-align:center">Coffeegeny by GenyusLabs</div>`;
}

function posteScreen() {
  const d = store.get();
  const P = U.poste;
  return `${backBar(P.id ? 'Modifier le poste' : 'Nouveau poste')}
<label class="fld wide"><span>Nom du poste</span><input type="text" data-in="po.name" value="${E(P.name || '')}" placeholder="Cuisine"></label>
<label class="fld wide"><span>Machine</span><input type="text" data-in="po.machine" value="${E(P.machine || '')}" placeholder="Lelit PL41EM"></label>
<label class="fld wide"><span>Moulin</span><input type="text" data-in="po.grinder" value="${E(P.grinder || '')}" placeholder="DF54"></label>
<div class="grid2"><label class="fld"><span>Pas d’un cran</span><input type="text" inputmode="decimal" data-in="po.grindStep" value="${E(P.grindStep ?? '0,5')}"></label><div class="fld ro"><span>Sens du moulin</span><span class="sm" style="margin-top:4px">${P.coarserUp !== false ? 'chiffre plus haut = plus gros' : 'chiffre plus haut = plus fin'}</span></div></div>
<label class="chk"><input type="checkbox" data-in="po.coarserUp" ${P.coarserUp !== false ? 'checked' : ''}> Un chiffre plus haut donne une mouture plus grosse</label>
<div class="sec">Méthodes utilisées ici</div>
<div class="chips">${allMethods(d).map((m) => `<button class="chip ${P.methods.includes(m.id) ? 'on' : ''}" data-act="pomethod" data-v="${E(m.id)}">${E(m.name)}</button>`).join('')}</div>
<button class="btn" data-act="saveposte">${ic('check')}Enregistrer</button>
${P.id ? `<button class="btn dng" data-act="delposte">${ic('trash')}Supprimer ce poste</button>` : ''}`;
}

function methodScreen() {
  const M = U.method;
  return `${backBar(M.id ? 'Modifier la méthode' : 'Nouvelle méthode')}
<label class="fld wide"><span>Nom</span><input type="text" data-in="me.name" value="${E(M.name || '')}" placeholder="Chemex, Siphon, Kalita…"></label>
<div class="sec">Ratio calculé sur</div>
<div class="chips"><button class="chip ${M.ratio === 'water' ? 'on' : ''}" data-act="meratio" data-v="water">Café / eau</button><button class="chip ${M.ratio === 'out' ? 'on' : ''}" data-act="meratio" data-v="out">Café / boisson</button></div>
<div class="sec">Champs à noter</div>
<div class="chips">${FIELD_KEYS.map((k) => `<button class="chip ${M.fields.includes(k) ? 'on' : ''}" data-act="mefield" data-v="${k}">${E(FIELDS[k].label)}${FIELDS[k].unit ? ' (' + E(FIELDS[k].unit) + ')' : ''}</button>`).join('')}</div>
<button class="btn" data-act="savemethod">${ic('check')}Enregistrer</button>
${M.id ? `<button class="btn dng" data-act="delmethod">${ic('trash')}Supprimer la méthode</button>` : ''}`;
}

function welcome() {
  return `<div class="welcome">${logo(72)}<h1>Coffeegeny</h1><p class="sm">Tes réglages de café, toutes méthodes, retrouvés en un geste.</p>
<label class="fld wide"><span>Ton prénom</span><input type="text" data-in="wname" value="${E(U.wname || '')}" placeholder="Prénom" autocomplete="given-name"></label>
<button class="btn" data-act="welcome">C’est parti</button>
<p class="sm">Tu partages déjà un fichier Coffeegeny ? Ouvre-le ensuite dans les réglages.</p></div>`;
}

/* ---------- rendu ---------- */
const NAV = [
  ['home', 'cup', 'Mon café'],
  ['journal', 'list', 'Journal'],
  ['+'],
  ['cafes', 'bean', 'Cafés'],
  ['set', 'settings', 'Réglages'],
];
const NAV_OF = { cafe: 'cafes', cafeEdit: 'cafes', recipe: 'cafes', poste: 'set', method: 'set' };

function render() {
  if (!me() && U.tab !== 'welcome') U.tab = 'welcome';
  const screens = { welcome, home, brew: brewScreen, journal, cafes, cafe: cafeScreen, cafeEdit, recipe: recipeScreen, set: setScreen, poste: posteScreen, method: methodScreen };
  const hideNav = ['welcome', 'brew', 'cafeEdit', 'recipe', 'poste', 'method'].includes(U.tab);
  const body = (screens[U.tab] || home)();
  const changed = U.tab !== lastTab;
  lastTab = U.tab;
  const navTab = NAV_OF[U.tab] || U.tab;
  const nav = hideNav
    ? ''
    : `<nav class="nav">${NAV.map((n) => (n.length === 1 ? `<button class="fab" data-act="newbrew" aria-label="Nouvelle tasse">${ic('plus')}</button>` : `<button class="nb ${navTab === n[0] ? 'on' : ''}" data-act="tab" data-v="${n[0]}"><span class="nbi">${ic(n[1])}</span>${n[2]}</button>`)).join('')}</nav>`;
  const keep = changed ? 0 : root.querySelector('.screen')?.scrollTop || 0;
  root.innerHTML = `<main class="screen${changed ? ' anim' : ''}">${body}</main>${nav}${U.flash ? `<div class="toast" role="status">${E(U.flash)}</div>` : ''}`;
  const sc = root.querySelector('.screen');
  if (sc) sc.scrollTop = keep;
}

/* ---------- actions ---------- */
function openRecipe(r) {
  U.recipe = { ...r, params: toForm(r.params), lo: r.target?.[0] ?? '', hi: r.target?.[1] ?? '' };
}
function blankRecipe(methodId) {
  const d = store.get();
  const poste = find(d, 'postes', U.cafePoste) || activePoste(d);
  const sp = startingPoint(d, U.cafeId, methodId, poste);
  const params = sp ? sp.params : DEFAULTS[methodId] || {};
  U.recipe = { id: null, coffeeId: U.cafeId, posteId: poste?.id, methodId, variant: '', status: 'test', params: toForm(params), notes: sp ? `Point de départ repris du poste « ${sp.from?.name || '?'} ».` : '', lo: '', hi: '' };
}
function saveRoaster(name) {
  const d = store.get();
  const n = String(name || '').trim();
  if (!n) return '';
  const ex = similarRoaster(d, n);
  if (ex) return ex.id;
  return store.save('roasters', { name: n }).id;
}

const ACT = {
  tab: (v) => resetTo(v),
  go: (v) => go(v),
  back: () => back(),
  cycleposte: () => {
    const d = store.get();
    if (d.postes.length < 2) return go('set');
    const i = d.postes.findIndex((p) => p.id === activePoste(d)?.id);
    const next = d.postes[(i + 1) % d.postes.length];
    store.setPrefs({ posteId: next.id });
    U.homeRecipe = null;
    flash(`Poste : ${next.name}`);
  },
  homerec: (v) => (U.homeRecipe = v),
  redo: (v) => {
    const r = find(store.get(), 'recipes', v);
    if (!r) return;
    newBrew({ recipe: r });
    go('brew');
  },
  newbrew: (v) => {
    if (!store.get().coffees.length) {
      flash('Ajoute d’abord un café');
      return ACT.newcafe();
    }
    newBrew(v ? { coffeeId: v } : {});
    go('brew');
  },
  bmethod: (v) => {
    const B = U.brew;
    const keep = { coffeeId: B.coffeeId, methodId: v };
    const id = B.id;
    if (id) {
      B.methodId = v;
      B.recipeId = '';
      return;
    }
    newBrew(keep);
  },
  timer: () => {
    const B = U.brew;
    const m = methodOf(store.get(), B.methodId);
    const key = m.fields.includes('time') ? 'time' : 'steep';
    if (U.timer) {
      B.params[key] = timeInput(elapsed());
      stopTimer();
      return;
    }
    U.timer = { start: Date.now() };
    clearInterval(tick);
    tick = setInterval(() => {
      const el = root.querySelector('#chrono');
      if (el) el.textContent = fmtTime(elapsed());
      else stopTimer();
    }, 250);
  },
  timerreset: () => {
    const m = methodOf(store.get(), U.brew.methodId);
    U.brew.params[m.fields.includes('time') ? 'time' : 'steep'] = '';
  },
  tclear: (v) => delete U.brew.taste[v],
  stars: (v) => (U.brew.stars = U.brew.stars === +v ? 0 : +v),
  savebrew: (v) => {
    const d = store.get();
    const B = U.brew;
    if (U.timer) ACT.timer();
    if (!B.coffeeId || !find(d, 'coffees', B.coffeeId)) return flash('Choisis un café');
    const m = methodOf(d, B.methodId);
    const params = fromForm(m, B.params);
    const old = B.id ? find(d, 'brews', B.id) : null;
    const poste = old ? find(d, 'postes', old.posteId) : activePoste(d);
    let recipeId = B.recipeId || '';
    if (v === 'validate') {
      if (!poste) return flash('Crée d’abord un poste café dans les réglages');
      const existing = find(d, 'recipes', recipeId);
      const variant = B.variant.trim() || existing?.variant || `${m.name} ${fmtRatio(ratioOf(m, params))}`.trim();
      const rp = { ...params };
      const row = existing && existing.methodId === m.id && existing.posteId === poste.id ? { id: existing.id } : {};
      recipeId = store.save('recipes', { ...row, coffeeId: B.coffeeId, methodId: m.id, posteId: poste.id, variant, status: 'ok', params: rp, ...(B.target ? { target: B.target } : {}), notes: (existing?.notes ?? B.notes) || '' }).id;
    }
    const brew = {
      ...(old ? { id: old.id, at: old.at, who: old.who, posteId: old.posteId } : { at: new Date().toISOString(), who: me(), posteId: poste?.id || '' }),
      coffeeId: B.coffeeId,
      methodId: m.id,
      recipeId,
      params,
      taste: cleanTaste(B.taste),
      stars: B.stars || 0,
      notes: B.notes.trim(),
    };
    store.save('brews', brew);
    U.homeRecipe = recipeId || U.homeRecipe;
    U.brew = null;
    back();
    flash(v === 'validate' ? 'Tasse enregistrée, recette validée' : 'Tasse enregistrée');
  },
  editbrew: (v) => {
    const b = find(store.get(), 'brews', v);
    if (!b) return;
    U.brew = { id: b.id, coffeeId: b.coffeeId, methodId: b.methodId, recipeId: b.recipeId || '', params: toForm(b.params), taste: { ...(b.taste || {}) }, stars: b.stars || 0, notes: b.notes || '', variant: find(store.get(), 'recipes', b.recipeId)?.variant || '', from: '', target: find(store.get(), 'recipes', b.recipeId)?.target || methodOf(store.get(), b.methodId)?.target || null };
    go('brew');
  },
  delbrew: () => {
    if (!window.confirm('Supprimer cette tasse ?')) return;
    store.remove('brews', U.brew.id);
    U.brew = null;
    back();
    flash('Tasse supprimée');
  },
  jwho: (v) => (U.jWho = v),
  jmeth: (v) => (U.jMeth = v),
  cafesdone: (v) => (U.cafesDone = v === '1'),
  opencafe: (v) => {
    U.cafeId = v;
    U.cafePoste = null;
    go('cafe');
  },
  cafeposte: (v) => (U.cafePoste = v),
  newcafe: () => {
    U.cafeForm = { name: '', roaster: '', decaf: false };
    go('cafeEdit');
  },
  editcafe: () => {
    const d = store.get();
    const c = find(d, 'coffees', U.cafeId);
    U.cafeForm = { ...c, roaster: roasterName(d, c.roasterId) };
    go('cafeEdit');
  },
  savecafe: () => {
    const F = U.cafeForm;
    if (!String(F.name || '').trim()) return flash('Donne un nom au café');
    const d = store.get();
    const n = norm(F.name);
    const roasterId = saveRoaster(F.roaster);
    if (!F.id) {
      const twin = d.coffees.find((c) => norm(c.name) === n && (!roasterId || c.roasterId === roasterId));
      if (twin && !window.confirm(`Tu as déjà « ${twin.name} ». En créer un autre quand même ?`)) {
        U.cafeId = twin.id;
        U.tab = 'cafe';
        return;
      }
    }
    const keys = ['name', 'country', 'region', 'process', 'altitude', 'sca', 'variety', 'roast', 'species', 'profile', 'notes'];
    const row = { ...(F.id ? { id: F.id } : { status: 'active' }), roasterId, decaf: !!F.decaf };
    for (const k of keys) row[k] = String(F[k] || '').trim();
    const saved = store.save('coffees', row);
    U.cafeForm = null;
    if (U.stack[U.stack.length - 1] === 'brew' && U.brew) {
      U.brew.coffeeId = saved.id;
      back();
    } else {
      U.cafeId = saved.id;
      U.tab = 'cafe';
    }
    flash('Café enregistré');
  },
  delcafe: () => {
    const d = store.get();
    const id = U.cafeForm.id;
    const n = d.brews.filter((b) => b.coffeeId === id).length;
    if (!window.confirm(n ? `Supprimer ce café, ses recettes et ses ${n} tasse(s) ?` : 'Supprimer ce café et ses recettes ?')) return;
    for (const r of d.recipes.filter((x) => x.coffeeId === id)) store.remove('recipes', r.id);
    for (const b of d.brews.filter((x) => x.coffeeId === id)) store.remove('brews', b.id);
    store.remove('coffees', id);
    resetTo('cafes');
    flash('Café supprimé');
  },
  cafedone: () => {
    const c = find(store.get(), 'coffees', U.cafeId);
    store.save('coffees', { id: c.id, status: c.status === 'done' ? 'active' : 'done' });
    flash(c.status === 'done' ? 'Café remis en cours' : 'Paquet terminé');
  },
  newrecipe: () => {
    const d = store.get();
    const poste = find(d, 'postes', U.cafePoste) || activePoste(d);
    blankRecipe(posteMethods(d, poste)[0]?.id || 'm-espresso');
    go('recipe');
  },
  startfrom: (v) => {
    blankRecipe(v);
    go('recipe');
  },
  rmethod: (v) => blankRecipe(v),
  rstatus: (v) => (U.recipe.status = v),
  editrecipe: (v) => {
    const r = find(store.get(), 'recipes', v);
    if (!r) return;
    openRecipe(r);
    go('recipe');
  },
  saverecipe: () => {
    const d = store.get();
    const R = U.recipe;
    const m = methodOf(d, R.methodId);
    const lo = parseInt(R.lo, 10);
    const hi = parseInt(R.hi, 10);
    const row = {
      ...(R.id ? { id: R.id } : {}),
      coffeeId: R.coffeeId,
      posteId: R.posteId,
      methodId: R.methodId,
      variant: String(R.variant || '').trim() || `${m.name} ${fmtRatio(ratioOf(m, fromForm(m, R.params)))}`.trim(),
      status: R.status,
      params: fromForm(m, R.params),
      notes: String(R.notes || '').trim(),
      target: lo > 0 && hi >= lo ? [lo, hi] : null,
    };
    store.save('recipes', row);
    back();
    flash('Recette enregistrée');
  },
  delrecipe: () => {
    if (!window.confirm('Supprimer cette recette ? Les tasses restent dans le journal.')) return;
    store.remove('recipes', U.recipe.id);
    back();
    flash('Recette supprimée');
  },
  setposte: (v) => {
    store.setPrefs({ posteId: v });
    U.homeRecipe = null;
  },
  newposte: () => {
    U.poste = { name: '', machine: '', grinder: '', grindStep: '0,5', coarserUp: true, methods: ['m-espresso'] };
    go('poste');
  },
  editposte: (v) => {
    const p = find(store.get(), 'postes', v);
    U.poste = { ...p, grindStep: fr(num(p.grindStep) ?? 0.5, 2), methods: [...(p.methods || [])] };
    go('poste');
  },
  pomethod: (v) => {
    const l = U.poste.methods;
    U.poste.methods = l.includes(v) ? l.filter((x) => x !== v) : [...l, v];
  },
  saveposte: () => {
    const P = U.poste;
    if (!String(P.name || '').trim()) return flash('Donne un nom au poste');
    const saved = store.save('postes', { ...(P.id ? { id: P.id } : {}), name: P.name.trim(), machine: String(P.machine || '').trim(), grinder: String(P.grinder || '').trim(), grindStep: num(P.grindStep) || 0.5, coarserUp: P.coarserUp !== false, methods: P.methods });
    if (!P.id && !find(store.get(), 'postes', store.prefs().posteId)) store.setPrefs({ posteId: saved.id });
    back();
    flash('Poste enregistré');
  },
  delposte: () => {
    const d = store.get();
    const n = d.recipes.filter((r) => r.posteId === U.poste.id).length;
    if (!window.confirm(n ? `Supprimer ce poste et ses ${n} recette(s) ? Les tasses restent dans le journal.` : 'Supprimer ce poste ?')) return;
    for (const r of d.recipes.filter((x) => x.posteId === U.poste.id)) store.remove('recipes', r.id);
    store.remove('postes', U.poste.id);
    back();
  },
  newmethod: () => {
    U.method = { name: '', ratio: 'water', fields: ['dose', 'water', 'grind', 'time'] };
    go('method');
  },
  editmethod: (v) => {
    const m = find(store.get(), 'methods', v);
    U.method = { ...m, fields: [...m.fields] };
    go('method');
  },
  meratio: (v) => (U.method.ratio = v),
  mefield: (v) => {
    const l = U.method.fields;
    U.method.fields = l.includes(v) ? l.filter((x) => x !== v) : FIELD_KEYS.filter((k) => l.includes(k) || k === v);
  },
  savemethod: () => {
    const M = U.method;
    if (!String(M.name || '').trim()) return flash('Donne un nom à la méthode');
    if (!M.fields.includes('dose')) return flash('Garde au moins le champ « Café »');
    const saved = store.save('methods', { ...(M.id ? { id: M.id } : {}), name: M.name.trim(), ratio: M.ratio, fields: M.fields, ...(M.fields.includes('time') && M.ratio === 'out' ? { target: [25, 33] } : {}) });
    const poste = activePoste();
    if (!M.id && poste && poste.methods?.length && !poste.methods.includes(saved.id)) store.save('postes', { id: poste.id, methods: [...poste.methods, saved.id] });
    back();
    flash('Méthode enregistrée');
  },
  delmethod: () => {
    const d = store.get();
    const used = d.recipes.some((r) => r.methodId === U.method.id) || d.brews.some((b) => b.methodId === U.method.id);
    if (used) return flash('Méthode utilisée par des recettes ou des tasses : impossible de la supprimer');
    if (!window.confirm('Supprimer cette méthode ?')) return;
    store.remove('methods', U.method.id);
    back();
  },
  welcome: () => {
    const n = String(U.wname || '').trim();
    if (!n) return flash('Indique ton prénom');
    store.setPrefs({ me: n });
    resetTo('home');
  },
  pickfile: async (v) => {
    try {
      await sync.choose(v === 'new');
      flash(v === 'new' ? 'Fichier créé' : 'Fichier ouvert');
    } catch (e) {
      if (String(e?.message || e) !== 'cancelled' && e?.name !== 'AbortError') throw e;
    }
  },
  syncnow: () => sync.now(),
  checkupd: async () => {
    U.upd = { state: 'checking' };
    render();
    try {
      U.upd = { state: 'done', ...(await checkUpdate()) };
    } catch (e) {
      U.upd = { state: 'error', msg: e?.message || 'Erreur' };
    }
  },
  getupd: () => storage.openBrowser(U.upd.url),
};

/* ---------- saisie ---------- */
// Pendant la frappe : on met à jour l'état sans redessiner (le clavier reste ouvert).
function onInput(el) {
  const k = el.dataset.in;
  const v = el.type === 'checkbox' ? el.checked : el.value;
  const [ns, ...rest] = k.split('.');
  const key = rest.join('.');
  if (ns === 'p') {
    U.brew.params[key] = v;
    liveBrew();
  } else if (ns === 'b' && key !== 'coffeeId' && key !== 'recipeId') U.brew[key] = v;
  else if (ns === 't') {
    U.brew.taste[key] = +v;
    const card = el.closest('.taste');
    if (card) {
      card.classList.remove('unset');
      const tv = card.querySelector('.tv');
      if (tv) tv.innerHTML = `<span class="val">${+v} / 5</span><button class="ib sm0" data-act="tclear" data-v="${E(key)}" aria-label="Effacer ${E(key)}">${ic('x')}</button>`;
    }
  } else if (ns === 'c') U.cafeForm[key] = v;
  else if (ns === 'r') U.recipe[key] = v;
  else if (ns === 'rp') U.recipe.params[key] = v;
  else if (ns === 'po') U.poste[key] = v;
  else if (ns === 'me' && key) U.method[key] = v;
  else if (k === 'wname') U.wname = v;
  else if (k === 'cafesq') U.cafesQ = v;
}
// Validation d'un champ (sortie du champ, menu déroulant) : enregistre ce qui doit l'être puis redessine.
function onChange(el) {
  const k = el.dataset.in;
  const v = el.type === 'checkbox' ? el.checked : el.value;
  if (k === 'me') {
    if (v.trim()) store.setPrefs({ me: v.trim() });
    return true;
  }
  if (k === 'criteria') {
    const list = [...new Set(v.split(',').map((s) => s.trim()).filter(Boolean))];
    if (list.length) store.setSettings({ criteria: list });
    return true;
  }
  if (k === 'b.coffeeId') {
    if (v === '__new') {
      U.cafeForm = { name: '', roaster: '', decaf: false };
      go('cafeEdit');
      return true;
    }
    if (U.brew.id) {
      U.brew.coffeeId = v;
      U.brew.recipeId = '';
    } else newBrew({ coffeeId: v, methodId: U.brew.methodId });
    return true;
  }
  if (k === 'b.recipeId') {
    const r = find(store.get(), 'recipes', v);
    if (U.brew.id) {
      U.brew.recipeId = v;
      return true;
    }
    if (r) newBrew({ recipe: r });
    else U.brew.recipeId = '';
    return true;
  }
  if (k === 'cafesq') return true;
  if (el.type === 'checkbox' || el.tagName === 'SELECT') {
    onInput(el);
    return true;
  }
  // Champs texte : déjà pris en compte à la frappe ; on ne redessine pas, pour ne pas fermer le clavier
  // quand on passe au champ suivant.
  if (!k.startsWith('t.')) onInput(el);
  return false;
}

export function init(el) {
  root = el;
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    try {
      await ACT[a.dataset.act]?.(a.dataset.v, a);
    } catch (err) {
      flash(err?.message || 'Une erreur est survenue');
    }
    render();
  });
  el.addEventListener('input', (e) => {
    if (!e.target.closest('[data-in]')) return;
    onInput(e.target);
    if (e.target.dataset.in === 'cafesq') {
      const pos = e.target.selectionStart;
      render();
      const i = root.querySelector('[data-in="cafesq"]');
      i?.focus();
      i?.setSelectionRange(pos, pos);
    }
  });
  el.addEventListener('change', (e) => {
    if (e.target.closest('[data-in]') && onChange(e.target)) render();
  });
  store.onChange((origin) => {
    // Une synchro pendant une saisie ne doit pas effacer le clavier : on redessine seulement hors formulaire.
    if (origin === 'remote' && ['brew', 'cafeEdit', 'recipe', 'poste', 'method'].includes(U.tab)) return;
    render();
  });
  sync.onState(() => {
    if (U.tab === 'home' || U.tab === 'set') render();
  });
  render();
}
