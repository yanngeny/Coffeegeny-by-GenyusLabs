// Interface de Coffeegeny. Le matin : Lancer → Stop → Enregistrer (curseurs facultatifs) → conseil pour demain.
// Tout le reste (cafés, recettes, postes, foyer) se règle une fois, depuis la fiche ou les réglages.
import * as data from './data.js';
import * as supa from './supa.js';
import {
  FIELDS, METHODS, DEFAULTS, TASTE, PROCESSES, STATUS, methodOf, num, fr, parseTime, fmtTime, timeInput, ratioOf, fmtRatio,
  headline, summary, targetOf, nextAdvice, startingPoint, similarRoaster, cleanTaste, tasteLine, cleanParams, norm,
  freshness, freshLine, stockLeft, stockState, tasteAverage,
} from './model.js';
import { radar, ratedCount } from './radar.js';
import { ic, logo, methodTag } from './icons.js';
import { checkUpdate, releaseNotes } from './update.js';
import * as ocr from './ocr.js';
import { parseLabel, LABEL_KEYS } from './label.js';
import { parseScale, MEASURE_MODES } from './scale.js';
import { SECTIONS as PRIVACY, UPDATED as PRIVACY_DATE, CONTACT } from './privacy.js';
import { VERSION } from './version.js';

const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const U = {
  screen: 'loading', // loading | auth | household | matin | chrono | result | done | history | settings | coffee | recipe | setup
  sheet: '', // coffees
  stack: [],
  auth: { mode: 'in', email: '', password: '', name: '', info: '', accept: false },
  hh: { name: 'Mon foyer', code: '' },
  run: null, // tasse en cours : { recipeId, coffeeId, methodId, params, taste, notes, started, elapsed }
  done: null, // { brew, recipe, advice }
  form: null, // formulaire ouvert (café, recette, poste)
  hist: { scope: 'coffee', who: 'all' },
  busy: false,
  flash: '',
  upd: null,
  more: false,
};
let root;
let flashT;
let tick;
let wake;

const flash = (m) => {
  U.flash = m;
  queueMicrotask(() => render());
  clearTimeout(flashT);
  flashT = setTimeout(() => {
    U.flash = '';
    render();
  }, 2800);
};

/* ---------- contexte courant ---------- */
const D = () => data.get();
const me = () => D().user?.id;
const myName = () => D().profile?.display_name || '';
const find = (coll, id) => (id ? D()[coll].find((r) => r.id === id) : null) || null;
const personName = (uid) => D().people.find((p) => p.user_id === uid)?.display_name || '?';

function currentSetup() {
  const d = D();
  return find('setups', d.profile?.current_setup_id) || d.setups[0] || null;
}
function activeCoffees() {
  return D().coffees.filter((c) => c.status !== 'done');
}
function currentCoffee() {
  const d = D();
  const c = find('coffees', d.profile?.current_coffee_id);
  if (c && c.status !== 'done') return c;
  const setup = currentSetup();
  const b = d.brews.find((x) => x.setup_id === setup?.id && find('coffees', x.coffee_id)?.status !== 'done');
  return (b && find('coffees', b.coffee_id)) || activeCoffees()[0] || null;
}
function recipesHere(coffee = currentCoffee(), setup = currentSetup()) {
  if (!coffee || !setup) return [];
  const rank = { ok: 0, tune: 1, test: 2 };
  return D()
    .recipes.filter((r) => r.coffee_id === coffee.id && r.setup_id === setup.id)
    .sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || String(a.created_at).localeCompare(String(b.created_at)));
}
function currentRecipe() {
  const list = recipesHere();
  return list.find((r) => r.id === D().profile?.current_recipe_id) || list[0] || null;
}
// Façon de mesurer, retenue par compte ; sans appareil photo (navigateur), la photo devient une saisie directe.
const measureMode = () => {
  const m = D().profile?.measure_mode || 'chrono';
  return m === 'photo' && !ocr.available() ? 'manual' : m;
};
// Fraîcheur et reste du paquet, pour une méthode donnée (les repères de repos diffèrent entre espresso et filtre).
const freshOf = (coffee, methodId) => freshness(coffee?.roast_date, methodId);
const stockOf = (coffee, dose) => stockState(stockLeft(coffee, D().brews), dose);
// Méthode et dose habituelles d'un café sur le poste actif (sa première recette, sinon la première méthode du poste).
function usualOf(coffee) {
  const setup = currentSetup();
  const r = coffee?.id ? recipesHere(coffee, setup)[0] : null;
  const methodId = r?.method_id || setupMethods(setup)[0]?.id || 'm-espresso';
  return { methodId, dose: r?.params?.dose ?? DEFAULTS[methodId]?.dose };
}
function packLine(coffee, methodId = usualOf(coffee).methodId, dose = usualOf(coffee).dose) {
  const f = freshOf(coffee, methodId);
  const st = stockOf(coffee, dose);
  const parts = [];
  if (f) parts.push(`<span class="fr ${f.phase}">${E(freshLine(f))}</span>`);
  if (st) parts.push(`<span class="${st.low ? 'low' : ''}">${st.empty ? 'paquet vide ?' : `reste ~${fr(st.left, 0)} g · ${st.cups} tasse${st.cups > 1 ? 's' : ''}`}</span>`);
  return parts.join(' · ');
}
const setupMethods = (setup) => (setup?.methods?.length ? setup.methods : ['m-espresso']).map(methodOf).filter(Boolean);
const grinderName = (setup) => setup?.grinder || 'Mouture';
const recipeLabel = (r) => r.variant || `${methodOf(r.method_id)?.name || ''} ${fmtRatio(ratioOf(methodOf(r.method_id), r.params))}`.trim();

// Paramètres de départ pour un café sur ce poste quand il n'a pas encore de recette.
function firstParams(coffee, methodId, setup) {
  const sp = startingPoint(D(), coffee.id, methodId, setup);
  return sp ? { params: sp.params, note: `Repris du poste « ${sp.from?.name || '?'} ».${sp.sameGrinder ? ' Même moulin : mouture à vérifier.' : ' Moulin différent : mouture à trouver.'}` } : { params: { ...(DEFAULTS[methodId] || {}) }, note: '' };
}

/* ---------- navigation ---------- */
function go(screen) {
  if (U.screen !== screen) U.stack.push(U.screen);
  U.screen = screen;
  U.sheet = '';
}
function back() {
  stopClock();
  U.sheet = '';
  U.screen = U.stack.pop() || (D().user ? 'matin' : 'auth');
  if (['chrono', 'result', 'done'].includes(U.screen)) U.screen = 'matin';
}
export function goBack() {
  if (U.sheet) {
    U.sheet = '';
    render();
    return true;
  }
  if (['matin', 'auth', 'household', 'loading'].includes(U.screen) && !U.stack.length) return false;
  if (U.screen === 'privacy' && !D().user) {
    U.screen = U.stack.pop() || 'auth';
    render();
    return true;
  }
  back();
  render();
  return true;
}
const home = () => {
  stopClock();
  U.stack = [];
  U.sheet = '';
  U.screen = 'matin';
};

/* ---------- petits composants ---------- */
const topBack = (title, right = '') => `<div class="hd"><button class="ib" data-act="back" aria-label="Retour">${ic('back')}</button><h1 class="hd-t">${E(title)}</h1>${right || '<span class="ib-space"></span>'}</div>`;
const field = (label, key, val, opts = {}) =>
  `<label class="fld${opts.wide ? ' wide' : ''}${U.form?.scanned?.includes(key.split('.').pop()) && key.startsWith('c.') ? ' scanned' : ''}"><span>${E(label)}</span><span class="fv"><input type="${opts.type || 'text'}" ${opts.mode ? `inputmode="${opts.mode}"` : ''} data-in="${key}" value="${E(val ?? '')}" placeholder="${E(opts.ph || '')}" ${opts.list ? `list="${opts.list}"` : ''} autocomplete="${opts.ac || 'off'}">${opts.unit ? `<i>${E(opts.unit)}</i>` : ''}</span></label>`;
const pill = (status) => `<span class="pill ${status}">${STATUS[status] || ''}</span>`;
const stepper = (label, key, value, unit) =>
  `<div class="card step${U.run?.scanned?.includes(key) ? ' scanned' : ''}"><span class="lbl">${E(label)}</span><div class="stepr"><button class="sb" data-act="step" data-v="${key}:-1" aria-label="Moins">−</button><b>${E(value)}</b><button class="sb" data-act="step" data-v="${key}:1" aria-label="Plus">+</button></div>${unit ? `<span class="lbl">${E(unit)}</span>` : ''}</div>`;

/* ---------- connexion ---------- */
function authScreen() {
  const A = U.auth;
  const title = { in: 'Connexion', up: 'Créer un compte', reset: 'Mot de passe oublié', newpw: 'Nouveau mot de passe' }[A.mode];
  const form =
    A.mode === 'newpw'
      ? `${field('Nouveau mot de passe', 'a.password', A.password, { type: 'password', ac: 'new-password', wide: true })}<button class="btn" data-act="setpw" ${U.busy ? 'disabled' : ''}>Enregistrer</button>`
      : `${A.mode === 'up' ? field('Prénom', 'a.name', A.name, { wide: true, ac: 'given-name' }) : ''}
${field('E-mail', 'a.email', A.email, { type: 'email', ac: 'email', wide: true })}
${A.mode !== 'reset' ? field('Mot de passe', 'a.password', A.password, { type: 'password', ac: A.mode === 'up' ? 'new-password' : 'current-password', wide: true, ph: A.mode === 'up' ? '8 caractères minimum' : '' }) : ''}
${A.mode === 'up' ? `<label class="chk left"><input type="checkbox" data-in="a.accept" ${A.accept ? 'checked' : ''}><span>J’accepte la <button class="lnk inl" data-act="go" data-v="privacy">politique de confidentialité</button></span></label>` : ''}
<button class="btn" data-act="${A.mode === 'reset' ? 'reset' : A.mode === 'up' ? 'signup' : 'signin'}" ${U.busy ? 'disabled' : ''}>${A.mode === 'reset' ? 'Recevoir le lien' : A.mode === 'up' ? 'Créer mon compte' : 'Se connecter'}</button>
${A.mode === 'in' ? '<button class="lnk" data-act="amode" data-v="reset">Mot de passe oublié ?</button>' : ''}
${A.mode === 'reset' ? '<button class="lnk" data-act="amode" data-v="in">Retour à la connexion</button>' : ''}`;
  return `<div class="auth">${logo(64)}<h1 class="brand-t">Coffeegeny</h1><p class="sm">Tes réglages de café, retrouvés en un geste.</p>
${A.mode === 'in' || A.mode === 'up' ? `<button class="btn google" data-act="google" ${U.busy ? 'disabled' : ''}>${googleG()}Continuer avec Google</button><p class="tiny">En continuant, tu acceptes la <button class="lnk inl" data-act="go" data-v="privacy">politique de confidentialité</button>.</p><div class="or"><span>ou</span></div>` : `<h2>${title}</h2>`}
${A.info ? `<div class="note">${E(A.info)}</div>` : ''}
${form}
${A.mode === 'in' ? '<p class="sm">Pas encore de compte ? <button class="lnk inl" data-act="amode" data-v="up">Créer un compte</button></p>' : ''}
${A.mode === 'up' ? '<p class="sm">Déjà un compte ? <button class="lnk inl" data-act="amode" data-v="in">Se connecter</button></p>' : ''}</div>`;
}
const googleG = () =>
  '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

function householdScreen() {
  return `<div class="auth">${logo(56)}<h1 class="brand-t">Bienvenue${myName() ? ' ' + E(myName()) : ''}</h1>
<p class="sm">Tes cafés et tes recettes vivent dans un foyer, que tu peux partager avec les personnes qui utilisent la même machine.</p>
<div class="card col">${field('Nom du foyer', 'h.name', U.hh.name, { wide: true })}<button class="btn" data-act="mkhouse" ${U.busy ? 'disabled' : ''}>Créer mon foyer</button></div>
<div class="or"><span>ou</span></div>
<div class="card col">${field('Code d’invitation reçu', 'h.code', U.hh.code, { wide: true, ph: 'AB12CD34' })}<button class="btn sec" data-act="joinhouse" ${U.busy ? 'disabled' : ''}>Rejoindre ce foyer</button></div>
<button class="lnk" data-act="signout">Se déconnecter</button></div>`;
}

/* ---------- le matin ---------- */
function matin() {
  const d = D();
  const setup = currentSetup();
  const head = `<div class="top"><button class="ib" data-act="go" data-v="history" aria-label="Historique">${ic('list')}</button><span class="sm ctr">${E([setup?.name, myName()].filter(Boolean).join(' · '))}</span><button class="ib" data-act="go" data-v="settings" aria-label="Réglages">${ic('settings')}</button></div>`;
  if (!setup) {
    return `${head}<div class="empty-wrap"><div class="card empty"><b>Décris ton coin café</b><span class="sm">Machine, moulin et méthodes : c’est ce qui permet de proposer les bons réglages.</span><button class="btn" data-act="newsetup">${ic('plus')}Créer mon poste</button></div></div>`;
  }
  const coffee = currentCoffee();
  if (!coffee) {
    return `${head}<div class="empty-wrap"><div class="card empty"><b>Ajoute ton premier paquet</b><span class="sm">Son nom et son torréfacteur suffisent pour commencer.</span><button class="btn" data-act="newcoffee">${ic('plus')}Ajouter un café</button></div></div>`;
  }
  const recs = recipesHere(coffee, setup);
  const r = currentRecipe();
  const roaster = find('roasters', coffee.roaster_id)?.name || '';
  let body;
  if (r) {
    const m = methodOf(r.method_id);
    const tgt = targetOf(r, m);
    const sub = [num(r.params.grind) !== null ? `${E(grinderName(setup))} <b>${fr(num(r.params.grind), 2)}</b>` : '', m.clock === 'time' && tgt ? `cible <b>${tgt[0]}–${tgt[1]} s</b>` : '', m.clock === 'steep' && r.params.steep ? `infusion <b>${fmtTime(r.params.steep)}</b>` : ''].filter(Boolean).join(' · ');
    body = `${recs.length > 1 || true ? `<div class="seg" role="tablist" aria-label="Recette">${recs.map((x) => `<button role="tab" class="${x.id === r.id ? 'on' : ''}" data-act="pickrecipe" data-v="${x.id}">${E(recipeLabel(x))}</button>`).join('')}<button class="segadd" data-act="newrecipe" aria-label="Nouvelle recette">${ic('plus')}</button></div>` : ''}
<button class="recipe-big" data-act="editrecipe" data-v="${r.id}" aria-label="Modifier la recette"><span class="big">${E(headline(m, r.params) || m.name)}</span><span class="sub">${sub || E(m.name)}</span>${r.status !== 'ok' ? `<span class="hint">${pill(r.status)}</span>` : ''}</button>`;
  } else {
    const methods = setupMethods(setup);
    const mid = U.firstMethod && methods.some((x) => x.id === U.firstMethod) ? U.firstMethod : methods[0].id;
    const fp = firstParams(coffee, mid, setup);
    body = `${methods.length > 1 ? `<div class="seg" role="tablist" aria-label="Méthode">${methods.map((x) => `<button role="tab" class="${x.id === mid ? 'on' : ''}" data-act="firstmethod" data-v="${x.id}">${E(x.name)}</button>`).join('')}</div>` : ''}
<div class="recipe-big static"><span class="big">${E(headline(methodOf(mid), fp.params) || methodOf(mid).name)}</span><span class="sub">Première tasse de ce café ici${fp.note ? ' · ' + E(fp.note) : ''}</span></div>`;
  }
  const mid0 = r?.method_id || U.firstMethod || setupMethods(setup)[0].id;
  const pack = packLine(coffee, mid0, r?.params?.dose ?? DEFAULTS[mid0]?.dose);
  const st = stockOf(coffee, r?.params?.dose ?? DEFAULTS[mid0]?.dose);
  const alert = st?.empty ? `<button class="note warn tap" data-act="editcoffee" data-v="${coffee.id}">Le paquet devrait être vide : ouvre la fiche pour noter un nouveau paquet ou le terminer.</button>` : st?.low ? `<button class="note warn tap" data-act="editcoffee" data-v="${coffee.id}">Paquet bientôt fini : plus que ${st.cups} tasse${st.cups > 1 ? 's' : ''}. Pense à en racheter.</button>` : '';
  const last = d.brews.find((b) => b.coffee_id === coffee.id && b.setup_id === setup.id);
  const lastLine = last ? `${dayWord(last.brewed_at)} : ${E(summary(methodOf(last.method_id), last.params, grinderName(setup)))}${Object.keys(last.taste || {}).length ? ' · ' + E(tasteLine(last.taste)) : ''}` : '';
  return `${head}
<button class="coffee-pick" data-act="sheet" data-v="coffees"><span class="over">Café en cours</span><span class="cname"><b>${E(coffee.name)}</b>${ic('down')}</span>${roaster || pack ? `<span class="sm">${[E(roaster), pack].filter(Boolean).join(' · ')}</span>` : ''}</button>
${alert}
${body}
<div class="grow"></div>
${launchButton()}
<button class="lnk mode" data-act="sheet" data-v="measure">${E(MEASURE_MODES[measureMode()].label)} · changer</button>
<div class="grow"></div>
<p class="last">${lastLine || '&nbsp;'}</p>`;
}
function launchButton() {
  const mode = measureMode();
  if (mode === 'photo') return `<button class="launch" data-act="launch">${ic('camera')}<span>Photo de<br>la balance</span></button>`;
  if (mode === 'manual') return `<button class="launch" data-act="launch">${ic('edit')}<span>Noter<br>ma tasse</span></button>`;
  return `<button class="launch" data-act="launch">${ic('play')}<span>Lancer</span></button>`;
}
function measureSheet() {
  const cur = D().profile?.measure_mode || 'chrono';
  const modes = Object.entries(MEASURE_MODES).filter(([k]) => k !== 'photo' || ocr.available());
  return `<div class="scrim" data-act="closesheet"></div><div class="sheet" role="dialog" aria-label="Façon de mesurer"><span class="grab"></span><h2>Comment mesures-tu ?</h2>
<p class="sm">Ton choix est retenu pour les fois suivantes.</p>
<div class="sheet-list">${modes
    .map(([k, m]) => `<button class="crow ${k === cur ? 'on' : ''}" data-act="setmode" data-v="${k}"><span class="grow2"><b>${E(m.label)}</b><span class="sm">${E(m.hint)}</span></span>${k === cur ? ic('check') : ''}</button>`)
    .join('')}</div></div>`;
}
function updateSheet() {
  const u = U.upd;
  const notes = releaseNotes(u.notes);
  return `<div class="scrim" data-act="laterupd"></div><div class="sheet" role="dialog" aria-label="Nouvelle version disponible"><span class="grab"></span>
<div class="upd-head">${logo(44)}<div><h2>Nouvelle version ${E(u.version)}</h2><span class="sm">Tu as la version ${E(VERSION)}</span></div></div>
${notes.length ? `<ul class="upd-notes">${notes.map((n) => `<li>${E(n)}</li>`).join('')}</ul>` : ''}
<button class="btn big" data-act="getupd">${ic('download')}Télécharger la mise à jour</button>
<button class="lnk" data-act="laterupd">Plus tard</button></div>`;
}
function dayWord(iso) {
  const t = new Date(iso);
  const day = (x) => x.toDateString();
  const n = new Date();
  const y = new Date();
  y.setDate(n.getDate() - 1);
  if (day(t) === day(n)) return 'Aujourd’hui';
  if (day(t) === day(y)) return 'Hier';
  return t.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}

/* ---------- chrono ---------- */
function chrono() {
  const R = U.run;
  const m = methodOf(R.methodId);
  const tgt = R.target;
  const s = elapsed();
  const max = tgt ? Math.max(tgt[1] * 1.5, 10) : Math.max(60, (R.params.steep || 240) * 1.25);
  const pct = Math.min(100, (s / max) * 100);
  const band = tgt ? `<i class="band" style="left:${(tgt[0] / max) * 100}%;width:${((tgt[1] - tgt[0]) / max) * 100}%"></i>` : '';
  const big = s < 100 || m.clock === 'time' ? String(s) : fmtTime(s);
  return `<div class="chrono"><span class="sm2">${E(find('coffees', R.coffeeId)?.name || '')} · ${E(m.name)} · ${E(headline(m, R.params))}</span>
<div class="grow"></div><b id="secs" class="secs">${big}</b><span class="sm2">${s < 100 || m.clock === 'time' ? 'secondes' : 'minutes'}</span>
<div class="bar"><i id="barfill" class="fill" style="width:${pct}%"></i>${band}</div>
<div class="barl"><span>0</span><span>${tgt ? `cible ${tgt[0]}–${tgt[1]} s` : R.params.steep ? `infusion ${fmtTime(R.params.steep)}` : ''}</span><span>${fmtTime(Math.round(max))}</span></div>
<div class="grow"></div><button class="stop" data-act="stop">${ic('stop')}<span>Stop</span></button><button class="lnk light" data-act="cancelrun">Annuler</button></div>`;
}
const elapsed = () => (U.run?.started ? Math.floor((Date.now() - U.run.started) / 1000) : U.run?.elapsed || 0);
function startClock() {
  U.run.started = Date.now();
  clearInterval(tick);
  tick = setInterval(() => {
    const el = root.querySelector('#secs');
    if (!el) return stopClock();
    const s = elapsed();
    const m = methodOf(U.run.methodId);
    el.textContent = s < 100 || m.clock === 'time' ? String(s) : fmtTime(s);
    const R = U.run;
    const max = R.target ? Math.max(R.target[1] * 1.5, 10) : Math.max(60, (R.params.steep || 240) * 1.25);
    const f = root.querySelector('#barfill');
    if (f) f.style.width = Math.min(100, (s / max) * 100) + '%';
  }, 200);
  navigator.wakeLock
    ?.request('screen')
    .then((w) => (wake = w))
    .catch(() => {});
}
function stopClock() {
  clearInterval(tick);
  tick = null;
  if (U.run?.started) {
    U.run.elapsed = elapsed();
    U.run.started = 0;
  }
  wake?.release?.().catch?.(() => {});
  wake = null;
}

/* ---------- résultat ---------- */
function result() {
  const R = U.run;
  const m = methodOf(R.methodId);
  const setup = currentSetup();
  const tiles = [];
  if (m.clock) tiles.push(stepper(m.clock === 'time' ? 'Temps' : 'Infusion', m.clock, fmtTime(R.params[m.clock] ?? 0)));
  if (m.ratio === 'out') tiles.push(stepper('En tasse', 'out', fr(num(R.params.out) ?? 0), 'grammes'));
  if (m.fields.includes('grind')) {
    // Mouture déjà connue : + / − d'un cran ; première tasse : on la saisit.
    tiles.push(num(R.params.grind) !== null ? stepper(grinderName(setup), 'grind', fr(num(R.params.grind), 2), 'mouture') : `<label class="card step"><span class="lbl">${E(grinderName(setup))}</span><input class="gin" type="text" inputmode="decimal" data-in="rp.grind" placeholder="réglage" aria-label="Mouture utilisée"><span class="lbl">mouture utilisée</span></label>`);
  }
  const tgt = R.target;
  const t = num(R.params[m.clock]);
  const tnote = m.clock === 'time' && tgt && t !== null ? (t < tgt[0] ? 'trop rapide' : t > tgt[1] ? 'trop lent' : 'dans la cible') : '';
  const readNote = R.scanned
    ? R.scanned.length
      ? `<div class="note ok">${ic('check')}<span>Lu sur la balance : vérifie les valeurs en vert.</span></div>`
      : `<div class="note">Rien de lisible sur la photo : corrige à la main, ou <button class="lnk inl" data-act="rescan">reprends la photo</button>.</div>`
    : '';
  return `${topBack('C’était comment ?', R.scanned ? `<button class="ib" data-act="rescan" aria-label="Reprendre la photo de la balance">${ic('camera')}</button>` : '')}
${readNote}
<div class="tiles t${tiles.length}">${tiles.join('')}</div>
${tnote ? `<div class="tnote ${tnote === 'dans la cible' ? 'ok' : 'warn'}">${fmtTime(t)} · ${tnote} (${tgt[0]}–${tgt[1]} s)</div>` : ''}
<div class="sec">Dégustation<span class="sm">facultatif</span></div>
${TASTE.map(([k, l]) => {
  const v = R.taste[k];
  const set = v !== undefined && v !== null;
  return `<div class="taste ${set ? '' : 'unset'}" data-k="${k}"><div class="line"><b>${l}</b><span class="tv">${set ? `<span class="val">${v} / 5</span><button class="ib x" data-act="tclear" data-v="${k}" aria-label="Effacer ${l}">${ic('x')}</button>` : '<span class="sm">non noté</span>'}</span></div><input type="range" min="0" max="5" step="1" value="${set ? v : 0}" data-in="t.${k}" aria-label="${l}"></div>`;
}).join('')}
${U.more ? `<label class="fld wide"><span>Note</span><textarea rows="2" data-in="r.notes" placeholder="Fruits à noyau bien présents…">${E(R.notes)}</textarea></label>` : '<button class="lnk" data-act="more">Ajouter une note</button>'}
<button class="btn big" data-act="savebrew" ${U.busy ? 'disabled' : ''}>${ic('check')}Enregistrer</button>`;
}

function done() {
  const { brew, recipe, advice } = U.done;
  const m = methodOf(brew.method_id);
  const setup = currentSetup();
  const line = [summary(m, brew.params, grinderName(setup)), tasteLine(brew.taste)].filter(Boolean).join(' · ');
  const g = num(recipe.params.grind);
  const before = tasteAverage(D().brews.filter((b) => b.coffee_id === brew.coffee_id && b.id !== brew.id));
  const web = ratedCount(brew.taste) >= 3 ? `<div class="card radarc">${radar([...(before.n ? [{ values: before.values, cls: 'avg' }] : []), { values: brew.taste, cls: 'cur' }])}<div class="legend"><span class="cur">Cette tasse</span>${before.n ? `<span class="avg">Moyenne des ${before.n} précédente${before.n > 1 ? 's' : ''}</span>` : ''}</div></div>` : '';
  return `<div class="donep"><div class="okc">${ic('check')}</div><h1>Bonne dégustation</h1><p class="sm">${E(line)}</p>
${web}
${advice.dir ? `<div class="card adv"><span class="over">Demain</span><b>${E(advice.title)}</b><span class="sm">${E(advice.text)}</span></div>` : `<div class="card adv"><span class="over">Demain</span><b>${E(advice.text)}</b>${recipe.status !== 'ok' ? '<span class="sm">Si la tasse te plaît, valide la recette : elle sera proposée en premier.</span>' : ''}</div>`}
<div class="grow"></div>
${advice.dir && advice.grind !== null ? `<button class="btn big" data-act="applyadv">Retenir ${fr(advice.grind, 2)} pour demain</button><button class="lnk" data-act="finish">Garder ${fr(g, 2)}</button>` : recipe.status !== 'ok' ? `<button class="btn big" data-act="validate">${ic('check')}Valider la recette</button><button class="lnk" data-act="finish">Plus tard</button>` : `<button class="btn big" data-act="finish">Terminer</button>`}</div>`;
}

/* ---------- choix du café (panneau du bas) ---------- */
function coffeesSheet() {
  const cur = currentCoffee();
  return `<div class="scrim" data-act="closesheet"></div><div class="sheet" role="dialog" aria-label="Choisir le café"><span class="grab"></span><h2>Quel café ce matin ?</h2>
<div class="sheet-list">${activeCoffees()
    .map((c) => `<button class="crow ${c.id === cur?.id ? 'on' : ''}" data-act="pickcoffee" data-v="${c.id}"><span class="grow2"><b>${E(c.name)}</b><span class="sm">${[E(find('roasters', c.roaster_id)?.name || ''), packLine(c)].filter(Boolean).join(' · ')}</span></span>${c.id === cur?.id ? ic('check') : ''}</button>`)
    .join('')}</div>
${ocr.available() ? `<button class="crow dash" data-act="scanphoto">${ic('camera')}Photographier un nouveau paquet</button>` : ''}<button class="crow dash" data-act="newcoffee">${ic('plus')}Nouveau paquet</button>
${cur ? `<button class="lnk" data-act="editcoffee" data-v="${cur.id}">Fiche de ${E(cur.name)}</button>` : ''}</div>`;
}

/* ---------- historique ---------- */
function history() {
  const d = D();
  const coffee = currentCoffee();
  const many = d.people.length > 1;
  const list = d.brews.filter((b) => (U.hist.scope === 'all' || b.coffee_id === coffee?.id) && (U.hist.who === 'all' || b.user_id === me())).slice(0, 200);
  let day = '';
  const rows = list
    .map((b) => {
      const m = methodOf(b.method_id);
      const setup = find('setups', b.setup_id);
      const dl = dayWord(b.brewed_at);
      const h = dl !== day ? `<div class="day">${E(dl)}</div>` : '';
      day = dl;
      const mine = b.user_id === me();
      return `${h}<div class="hrow"><span class="tag">${E(methodTag(m?.name))}</span><span class="grow2">${U.hist.scope === 'all' ? `<b>${E(find('coffees', b.coffee_id)?.name || '')}</b>` : ''}<span class="t1">${E(summary(m, b.params, grinderName(setup)))}</span>${Object.keys(b.taste || {}).length ? `<span class="sm">${E(tasteLine(b.taste))}</span>` : ''}${b.notes ? `<span class="sm">${E(b.notes)}</span>` : ''}</span><span class="rt">${many ? `<span class="who ${mine ? 'me' : ''}" title="${E(personName(b.user_id))}">${E((personName(b.user_id) || '?')[0].toUpperCase())}</span>` : ''}${mine ? `<button class="ib x" data-act="delbrew" data-v="${b.id}" aria-label="Supprimer cette tasse">${ic('trash')}</button>` : ''}</span></div>`;
    })
    .join('');
  const avg = U.hist.scope === 'coffee' ? tasteAverage(list) : { n: 0 };
  const prof = avg.n && ratedCount(avg.values) >= 3 ? `<div class="card radarc">${radar([{ values: avg.values, cls: 'avg' }], 'Profil moyen')}<div class="legend"><span class="avg">Profil moyen · ${avg.n} tasse${avg.n > 1 ? 's' : ''} notée${avg.n > 1 ? 's' : ''}</span></div></div>` : '';
  return `${topBack(U.hist.scope === 'coffee' && coffee ? coffee.name : 'Historique')}
<div class="chips"><button class="chip ${U.hist.scope === 'coffee' ? 'on' : ''}" data-act="hscope" data-v="coffee">Ce café</button><button class="chip ${U.hist.scope === 'all' ? 'on' : ''}" data-act="hscope" data-v="all">Tous les cafés</button>${many ? `<span class="vsep"></span><button class="chip ${U.hist.who === 'me' ? 'on' : ''}" data-act="hwho" data-v="me">Moi</button><button class="chip ${U.hist.who === 'all' ? 'on' : ''}" data-act="hwho" data-v="all">Foyer</button>` : ''}</div>
${prof}
${rows || '<div class="card empty"><b>Pas encore de tasse</b><span class="sm">Chaque tasse enregistrée apparaît ici.</span></div>'}`;
}

/* ---------- réglages ---------- */
function settings() {
  const d = D();
  const setup = currentSetup();
  const upd = U.upd;
  const card = (icon, title, body) => `<div class="card col"><div class="stitle">${ic(icon)}${title}</div>${body}</div>`;
  const coffees = [...d.coffees].sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'done' ? 1 : -1));
  return `${topBack('Réglages')}
${card('user', 'Mon compte', `${field('Prénom', 'p.name', myName(), { wide: true })}<span class="sm">${E(d.user?.email || '')}</span><button class="chip" data-act="signout">Se déconnecter</button>`)}
${card('clock', 'Mesure de l’extraction', `<span class="sm">${E(MEASURE_MODES[measureMode()].hint)}</span><div class="chips">${Object.entries(MEASURE_MODES)
    .filter(([k]) => k !== 'photo' || ocr.available())
    .map(([k, m]) => `<button class="chip ${measureMode() === k ? 'on' : ''}" data-act="setmode" data-v="${k}">${E(m.label)}</button>`)
    .join('')}</div>`)}
${card('home', 'Postes café', `${d.setups.map((s) => `<div class="row"><button class="radio ${setup?.id === s.id ? 'on' : ''}" data-act="picksetup" data-v="${s.id}" aria-label="Poste actif : ${E(s.name)}"></button><span class="grow2"><span class="t1">${E(s.name)}</span><span class="sm">${E([s.machine, s.grinder, setupMethods(s).map((m) => m.name).join(', ')].filter(Boolean).join(' · '))}</span></span><button class="ib" data-act="editsetup" data-v="${s.id}" aria-label="Modifier ${E(s.name)}">${ic('edit')}</button></div>`).join('')}<button class="chip" data-act="newsetup">${ic('plus')}Nouveau poste</button>`)}
${card('bean', 'Cafés', `${coffees.map((c) => `<button class="row tap" data-act="editcoffee" data-v="${c.id}"><span class="grow2"><span class="t1">${E(c.name)}</span><span class="sm">${E([find('roasters', c.roaster_id)?.name, c.status === 'done' ? 'terminé' : ''].filter(Boolean).join(' · '))}</span></span>${ic('right')}</button>`).join('') || '<span class="sm">Aucun café.</span>'}<button class="chip" data-act="newcoffee">${ic('plus')}Nouveau café</button>`)}
${card('users', 'Foyer', `${data.isOwner() ? field('Nom du foyer', 'hh.rename', d.household?.name || '', { wide: true }) : `<b>${E(d.household?.name || '')}</b>`}
<span class="sm">Pour partager tes cafés et tes recettes, donne ce code à l’autre personne : elle le saisit à la création de son compte. Ne le publie pas.</span>
<div class="code"><b>${E(fmtCode(d.household?.invite_code))}</b><button class="chip" data-act="copycode">Copier</button></div>
${data.isOwner() ? '<button class="chip" data-act="newcode">Changer le code (l’ancien ne marchera plus)</button>' : ''}
<div class="members">${d.people
    .map((p) => `<div class="row"><span class="who ${p.user_id === me() ? 'me' : ''}">${E((p.display_name || '?')[0].toUpperCase())}</span><span class="grow2"><span class="t1">${E(p.display_name || 'sans prénom')}${p.user_id === me() ? ' (toi)' : ''}</span><span class="sm">${p.role === 'owner' ? 'propriétaire' : 'membre'}</span></span>${data.isOwner() && p.user_id !== me() ? `<button class="chip" data-act="removemember" data-v="${p.user_id}">Retirer</button>` : ''}</div>`)
    .join('')}</div>
<button class="chip" data-act="leavehouse">Quitter ce foyer</button>`)}
${card('shield', 'Mes données', `<span class="sm">Hébergées en Irlande (Union européenne). Tu peux les récupérer ou tout effacer à tout moment.</span>
<div class="chips"><button class="chip" data-act="exportdata">Exporter mes données</button><button class="chip" data-act="go" data-v="privacy">Confidentialité</button></div>
<button class="btn dng" data-act="deleteaccount">${ic('trash')}Supprimer mon compte</button>`)}
${card('info', `Coffeegeny ${E(VERSION)}`, `<span class="sm">${!upd ? 'Vérifie s’il existe une nouvelle version.' : upd.state === 'checking' ? 'Vérification…' : upd.state === 'error' ? E(upd.msg) : upd.newer ? `Version ${E(upd.version)} disponible.` : 'Tu as la dernière version.'}</span><div class="chips"><button class="chip" data-act="checkupd">Vérifier</button>${upd?.newer ? '<button class="chip on" data-act="getupd">Télécharger</button>' : ''}</div>`)}
<p class="sm ctr">Coffeegeny by GenyusLabs</p>`;
}

const fmtCode = (c) => String(c || '').replace(/(.{4})(?=.)/g, '$1 ');

/* ---------- formulaires ---------- */
function coffeeForm() {
  const F = U.form;
  const d = D();
  const scanBtn = ocr.available() ? `<button class="btn ${F.id ? 'sec' : ''} scan" data-act="scanlabel" ${U.busy ? 'disabled' : ''}>${ic('camera')}${F.id ? 'Relire l’étiquette' : 'Photographier l’étiquette'}</button>` : '';
  return `${topBack(F.id ? 'Fiche café' : 'Nouveau café')}
${F.id ? '' : scanBtn}
${F.scanned?.length ? `<div class="note ok">${ic('check')}<span>Lu sur l’étiquette : vérifie les champs en vert avant d’enregistrer.</span></div>` : ''}
${field('Nom du café', 'c.name', F.name, { wide: true, ph: 'Burundi Kayanza Shikankoni' })}
${field('Torréfacteur', 'c.roaster', F.roaster, { wide: true, list: 'roasters', ph: 'Les Cafés Félix' })}<datalist id="roasters">${d.roasters.map((r) => `<option value="${E(r.name)}">`).join('')}</datalist>
<div class="sec">Paquet<span class="sm">facultatif</span></div>
<div class="grid2">${field('Torréfié le', 'c.roast_date', F.roast_date, { type: 'date' })}${field('Poids du paquet', 'c.bag_weight', F.bag_weight, { mode: 'numeric', unit: 'g', ph: '250' })}</div>
${(() => { const f = freshOf(F, usualOf(F).methodId); return f ? `<span class="sm fr ${f.phase}">Torréfié il y a ${E(freshLine(f).replace(/^J\+(\d+) · /, '$1 j · '))}</span>` : ''; })()}
${F.id ? `<div class="grid2">${field('Il reste', 'c.left', F.left, { mode: 'numeric', unit: 'g', ph: 'non suivi' })}<button class="btn sec" data-act="newbag">${ic('plus')}Nouveau paquet</button></div><span class="sm">Le reste baisse tout seul de la dose de chaque tasse ; corrige-le si besoin.</span>` : ''}
${
  F.more || F.id
    ? `<div class="grid2">${field('Pays', 'c.country', F.country)}${field('Région', 'c.region', F.region)}</div>
${field('Procédé', 'c.process', F.process, { wide: true, list: 'procs' })}<datalist id="procs">${PROCESSES.map((p) => `<option value="${E(p)}">`).join('')}</datalist>
<div class="grid2">${field('Altitude', 'c.altitude', F.altitude, { ph: '1 800 m' })}${field('Score SCA', 'c.sca', F.sca, { mode: 'decimal' })}</div>
<div class="grid2">${field('Variété', 'c.variety', F.variety)}${field('Torréfaction', 'c.roast', F.roast, { ph: 'moyenne' })}</div>
${field('Espèce', 'c.species', F.species, { wide: true, ph: '100 % Arabica' })}
<label class="fld wide"><span>Profil aromatique</span><textarea rows="2" data-in="c.profile">${E(F.profile)}</textarea></label>
<label class="fld wide"><span>Notes</span><textarea rows="2" data-in="c.notes">${E(F.notes)}</textarea></label>
<label class="chk${F.scanned?.includes('decaf') ? ' scanned' : ''}"><input type="checkbox" data-in="c.decaf" ${F.decaf ? 'checked' : ''}> Décaféiné</label>`
    : '<button class="lnk" data-act="cmore">Ajouter origine, procédé, profil…</button>'
}
<button class="btn big" data-act="savecoffee" ${U.busy ? 'disabled' : ''}>${ic('check')}Enregistrer</button>
${F.id ? `${scanBtn}<button class="btn sec" data-act="coffeedone">${F.status === 'done' ? 'Remettre en cours' : 'Paquet terminé'}</button>${data.canDelete(F) ? `<button class="btn dng" data-act="delcoffee">${ic('trash')}Supprimer ce café</button>` : ''}` : ''}`;
}

function recipeForm() {
  const F = U.form;
  const setup = find('setups', F.setup_id) || currentSetup();
  const m = methodOf(F.method_id);
  return `${topBack(F.id ? 'Recette' : 'Nouvelle recette')}
<span class="sm">${E(find('coffees', F.coffee_id)?.name || '')} · ${E(setup?.name || '')}</span>
${F.id ? '' : `<div class="chips">${setupMethods(setup).map((x) => `<button class="chip ${x.id === m.id ? 'on' : ''}" data-act="rmethod" data-v="${x.id}">${E(x.name)}</button>`).join('')}</div>`}
${field('Nom', 'f.variant', F.variant, { wide: true, ph: `${m.name} ${fmtRatio(ratioOf(m, cleanParams(m, F.params)))}` })}
<div class="chips">${Object.entries(STATUS).map(([k, l]) => `<button class="chip ${F.status === k ? 'on' : ''}" data-act="rstatus" data-v="${k}">${l}</button>`).join('')}</div>
<div class="grid2">${m.fields
    .map((k) => {
      const f = FIELDS[k];
      const label = k === 'grind' ? grinderName(setup) : f.label;
      if (f.type === 'bool') return `<label class="fld chkf"><span>${E(label)}</span><input type="checkbox" data-in="fp.${k}" ${F.params[k] ? 'checked' : ''}></label>`;
      return field(label, 'fp.' + k, F.params[k], { mode: f.type === 'text' ? 'text' : 'decimal', unit: f.type === 'time' ? (k === 'steep' ? 'min:s' : 's') : f.unit });
    })
    .join('')}</div>
${m.clock === 'time' ? `<div class="grid2">${field('Temps cible mini', 'f.target_lo', F.target_lo, { mode: 'numeric', unit: 's', ph: String(m.target?.[0] ?? '') })}${field('Temps cible maxi', 'f.target_hi', F.target_hi, { mode: 'numeric', unit: 's', ph: String(m.target?.[1] ?? '') })}</div>` : ''}
<label class="fld wide"><span>Notes</span><textarea rows="3" data-in="f.notes">${E(F.notes)}</textarea></label>
<button class="btn big" data-act="saverecipe" ${U.busy ? 'disabled' : ''}>${ic('check')}Enregistrer</button>
${F.id && data.canDelete(F) ? `<button class="btn dng" data-act="delrecipe">${ic('trash')}Supprimer la recette</button>` : ''}`;
}

function setupForm() {
  const F = U.form;
  return `${topBack(F.id ? 'Poste café' : 'Nouveau poste')}
${field('Nom du poste', 's.name', F.name, { wide: true, ph: 'Cuisine' })}
${field('Machine', 's.machine', F.machine, { wide: true, ph: 'Lelit PL41EM' })}
${field('Moulin', 's.grinder', F.grinder, { wide: true, ph: 'DF54' })}
${field('Pas d’un cran du moulin', 's.grind_step', F.grind_step, { wide: true, mode: 'decimal' })}
<label class="chk"><input type="checkbox" data-in="s.coarser_up" ${F.coarser_up ? 'checked' : ''}> Un chiffre plus haut donne une mouture plus grosse</label>
<div class="sec">Méthodes utilisées ici</div>
<div class="chips">${METHODS.map((m) => `<button class="chip ${F.methods.includes(m.id) ? 'on' : ''}" data-act="smethod" data-v="${m.id}">${E(m.name)}</button>`).join('')}</div>
<button class="btn big" data-act="savesetup" ${U.busy ? 'disabled' : ''}>${ic('check')}Enregistrer</button>
${F.id && data.canDelete(F) ? `<button class="btn dng" data-act="delsetup">${ic('trash')}Supprimer ce poste</button>` : ''}`;
}

/* ---------- confidentialité ---------- */
function privacy() {
  return `${topBack('Confidentialité')}<p class="sm">Mise à jour le ${E(PRIVACY_DATE)}</p>
${PRIVACY.map(([t, body]) => `<section class="priv"><h2>${E(t)}</h2><p>${E(body)}</p></section>`).join('')}
<a class="lnk" href="mailto:${E(CONTACT)}">${E(CONTACT)}</a>`;
}

/* ---------- rendu ---------- */
function render() {
  // Popup de nouvelle version : jamais pendant une tasse, un formulaire ou un autre panneau.
  if (U.updPending && ['matin', 'history', 'settings'].includes(U.screen) && !U.sheet) {
    U.updPending = false;
    U.sheet = 'update';
  }
  const screens = { loading: () => `<div class="auth">${logo(64)}<p class="sm">Chargement…</p></div>`, auth: authScreen, household: householdScreen, matin, chrono, result, done, history, settings, coffee: coffeeForm, recipe: recipeForm, setup: setupForm, privacy };
  let html;
  try {
    html = (screens[U.screen] || matin)();
  } catch (e) {
    console.error(e);
    U.screen = 'matin';
    html = matin();
  }
  const keep = root.querySelector('.screen')?.dataset.s === U.screen ? root.querySelector('.screen').scrollTop : 0;
  root.innerHTML = `<main class="screen s-${U.screen}" data-s="${U.screen}">${html}</main>${U.sheet === 'coffees' ? coffeesSheet() : U.sheet === 'measure' ? measureSheet() : U.sheet === 'update' ? updateSheet() : ''}${U.flash ? `<div class="toast" role="status">${E(U.flash)}</div>` : ''}`;
  const sc = root.querySelector('.screen');
  if (sc) sc.scrollTop = keep;
}

/* ---------- actions ---------- */
async function busy(fn) {
  if (U.busy) return;
  U.busy = true;
  render();
  try {
    await fn();
  } finally {
    U.busy = false;
  }
}
function openRecipeForm(r) {
  U.form = { ...r, params: Object.fromEntries(Object.entries(r.params || {}).map(([k, v]) => [k, FIELDS[k]?.type === 'time' ? timeInput(v) : FIELDS[k]?.type === 'bool' ? !!v : FIELDS[k]?.type === 'num' ? fr(num(v), 2) : String(v ?? '')])), target_lo: r.target_lo ?? '', target_hi: r.target_hi ?? '' };
  go('recipe');
}
function newRecipeForm(methodId) {
  const coffee = currentCoffee();
  const setup = currentSetup();
  const mid = methodId || setupMethods(setup)[0].id;
  const fp = firstParams(coffee, mid, setup);
  const r = { id: null, coffee_id: coffee.id, setup_id: setup.id, method_id: mid, variant: '', status: 'test', params: fp.params, notes: fp.note, target_lo: null, target_hi: null };
  const wasForm = U.screen === 'recipe';
  openRecipeForm(r);
  if (wasForm) U.stack.pop();
}
async function ensureRecipe(R) {
  if (R.recipeId) return find('recipes', R.recipeId);
  const m = methodOf(R.methodId);
  // Première tasse : la recette reprend le point de départ, plus la mouture saisie aujourd'hui.
  const today = cleanParams(m, R.params);
  const params = { ...R.base, ...(today.grind !== undefined ? { grind: today.grind } : {}) };
  return data.save('recipes', { coffee_id: R.coffeeId, setup_id: currentSetup().id, method_id: m.id, variant: `${m.name} ${fmtRatio(ratioOf(m, params))}`.trim(), status: 'test', params, notes: R.note || '' });
}
// Photo de l'écran de la balance → poids en tasse et temps ; ce qui est lu est surligné dans le résultat.
async function readScale(first) {
  const R = U.run;
  const m = methodOf(R.methodId);
  U.busy = true;
  render();
  let text = '';
  try {
    text = await ocr.scan();
  } finally {
    U.busy = false;
  }
  if (!text) {
    if (first) U.run = null; // photo annulée : on reste sur l'écran du matin
    return;
  }
  const tgt = R.target;
  const expected = { weight: m.ratio === 'out' ? num(R.base.out) : num(R.base.water), time: num(R.base[m.clock]) || (tgt ? (tgt[0] + tgt[1]) / 2 : null) };
  const got = parseScale(text, expected);
  const scanned = [];
  const wKey = m.ratio === 'out' ? 'out' : null;
  if (wKey && got.weight !== undefined) {
    R.params[wKey] = got.weight;
    scanned.push(wKey);
  }
  if (m.clock && got.time !== undefined) {
    R.params[m.clock] = got.time;
    scanned.push(m.clock);
  }
  R.scanned = scanned;
  if (first) go('result');
}
const stepOf = (key, setup) => (key === 'grind' ? num(setup?.grind_step) || 0.5 : 1);

const ACT = {
  back: () => back(),
  go: (v) => go(v),
  sheet: (v) => (U.sheet = v),
  closesheet: () => (U.sheet = ''),
  more: () => (U.more = true),

  // connexion
  amode: (v) => Object.assign(U.auth, { mode: v, info: '' }),
  google: () => busy(() => supa.signInGoogle()),
  signin: () =>
    busy(async () => {
      if (!U.auth.email || !U.auth.password) throw new Error('E-mail et mot de passe requis');
      await supa.signIn(U.auth.email, U.auth.password);
    }),
  signup: () =>
    busy(async () => {
      const A = U.auth;
      if (!A.name.trim()) throw new Error('Indique ton prénom');
      if (!A.email || !A.password) throw new Error('E-mail et mot de passe requis');
      if (A.password.length < 8) throw new Error('Le mot de passe doit faire au moins 8 caractères.');
      if (!A.accept) throw new Error('Accepte la politique de confidentialité pour créer ton compte.');
      const r = await supa.signUp(A.email, A.password, A.name);
      if (!r.session) Object.assign(A, { mode: 'in', info: 'Compte créé. Ouvre le lien reçu par e-mail pour l’activer, puis connecte-toi.', password: '' });
    }),
  reset: () =>
    busy(async () => {
      if (!U.auth.email) throw new Error('Indique ton e-mail');
      await supa.resetPassword(U.auth.email);
      Object.assign(U.auth, { mode: 'in', info: 'Lien envoyé. Ouvre-le depuis ce téléphone pour choisir un nouveau mot de passe.' });
    }),
  setpw: () =>
    busy(async () => {
      await supa.setPassword(U.auth.password);
      U.auth.password = '';
      flash('Mot de passe changé');
      await enter();
    }),
  signout: async () => {
    if (!window.confirm('Se déconnecter ?')) return;
    await supa.signOut();
  },
  mkhouse: () => busy(async () => (await data.createHousehold(U.hh.name), home())),
  joinhouse: () =>
    busy(async () => {
      if (!U.hh.code.trim()) throw new Error('Saisis le code');
      await data.joinHousehold(U.hh.code);
      home();
      flash('Foyer rejoint');
    }),

  // le matin
  pickrecipe: (v) => data.setProfile({ current_recipe_id: v }),
  firstmethod: (v) => (U.firstMethod = v),
  pickcoffee: async (v) => {
    U.sheet = '';
    await data.setProfile({ current_coffee_id: v, current_recipe_id: null });
  },
  launch: () => {
    const coffee = currentCoffee();
    const setup = currentSetup();
    const r = currentRecipe();
    let base;
    let methodId;
    let note = '';
    if (r) {
      base = { ...r.params };
      methodId = r.method_id;
    } else {
      const methods = setupMethods(setup);
      methodId = U.firstMethod && methods.some((x) => x.id === U.firstMethod) ? U.firstMethod : methods[0].id;
      const fp = firstParams(coffee, methodId, setup);
      base = fp.params;
      note = fp.note;
    }
    const m = methodOf(methodId);
    const params = { ...base };
    const mode = measureMode();
    if (m.clock && mode === 'chrono') params[m.clock] = 0;
    U.run = { recipeId: r?.id || null, coffeeId: coffee.id, methodId, base, params, taste: {}, notes: '', note, target: targetOf(r, m), started: 0, elapsed: 0 };
    U.more = false;
    if (mode === 'photo') return readScale(true);
    if (m.clock && mode === 'chrono') {
      go('chrono');
      startClock();
    } else go('result');
  },
  rescan: () => readScale(false),
  setmode: async (v) => {
    U.sheet = '';
    await data.setProfile({ measure_mode: v });
    flash(`Mesure : ${MEASURE_MODES[v].label}`);
  },
  stop: () => {
    stopClock();
    const m = methodOf(U.run.methodId);
    U.run.params[m.clock] = U.run.elapsed;
    U.screen = 'result';
  },
  cancelrun: () => {
    stopClock();
    U.run = null;
    home();
  },
  step: (v) => {
    const [key, dir] = v.split(':');
    const P = U.run.params;
    const setup = currentSetup();
    const cur = FIELDS[key]?.type === 'time' ? P[key] || 0 : num(P[key]) ?? (key === 'grind' ? 0 : 0);
    const n = Math.max(0, Math.round((cur + +dir * stepOf(key, setup)) * 100) / 100);
    P[key] = n;
  },
  tclear: (v) => delete U.run.taste[v],
  savebrew: () =>
    busy(async () => {
      const R = U.run;
      const m = methodOf(R.methodId);
      const recipe = await ensureRecipe(R);
      const params = cleanParams(m, R.params);
      const brew = await data.save('brews', { coffee_id: R.coffeeId, setup_id: currentSetup().id, recipe_id: recipe.id, method_id: m.id, params, taste: cleanTaste(R.taste), notes: R.notes.trim() });
      if (D().profile.current_coffee_id !== R.coffeeId || D().profile.current_recipe_id !== recipe.id) await data.setProfile({ current_coffee_id: R.coffeeId, current_recipe_id: recipe.id });
      U.done = { brew, recipe, advice: nextAdvice(m, params, brew.taste, R.target, currentSetup(), freshOf(find('coffees', R.coffeeId), m.id)) };
      U.run = null;
      U.stack = [];
      U.screen = 'done';
    }),
  applyadv: () =>
    busy(async () => {
      const { recipe, advice } = U.done;
      await data.save('recipes', { id: recipe.id, params: { ...recipe.params, grind: advice.grind }, status: recipe.status === 'ok' ? 'tune' : recipe.status === 'test' ? 'tune' : recipe.status });
      flash(`Mouture ${fr(advice.grind, 2)} retenue`);
      home();
    }),
  validate: () =>
    busy(async () => {
      await data.save('recipes', { id: U.done.recipe.id, status: 'ok' });
      flash('Recette validée');
      home();
    }),
  finish: () => home(),

  // historique
  hscope: (v) => (U.hist.scope = v),
  hwho: (v) => (U.hist.who = v),
  delbrew: (v) => {
    if (!window.confirm('Supprimer cette tasse ?')) return;
    return busy(() => data.remove('brews', v));
  },

  // cafés
  newcoffee: () => {
    U.form = { id: null, name: '', roaster: '', country: '', region: '', process: '', altitude: '', sca: '', variety: '', roast: '', species: '', profile: '', notes: '', decaf: false, roast_date: '', bag_weight: '', status: 'active', more: false, scanned: [] };
    go('coffee');
  },
  // Photo du paquet → champs pré-remplis (sur une fiche existante, seuls les champs vides sont complétés).
  scanphoto: async () => {
    ACT.newcoffee();
    render();
    await ACT.scanlabel();
  },
  scanlabel: () =>
    busy(async () => {
      const text = await ocr.scan();
      if (!text) return;
      const found = parseLabel(text, D().roasters);
      const F = U.form;
      const filled = [];
      for (const k of LABEL_KEYS) {
        if (found[k] === undefined) continue;
        if (F.id && F[k] && F[k] !== '') continue;
        F[k] = found[k];
        filled.push(k);
      }
      if (!filled.length) throw new Error('Rien de reconnu : reprends la photo de plus près, bien éclairée, étiquette à plat.');
      F.scanned = filled;
      F.more = true;
      flash(`${filled.length} champ${filled.length > 1 ? 's' : ''} rempli${filled.length > 1 ? 's' : ''} depuis l’étiquette`);
    }),
  editcoffee: (v) => {
    const c = find('coffees', v);
    const left = stockLeft(c, D().brews);
    U.form = { ...c, roaster: find('roasters', c.roaster_id)?.name || '', roast_date: c.roast_date || '', bag_weight: c.bag_weight ?? '', left: left === null ? '' : fr(left, 0), left0: left === null ? '' : fr(left, 0), scanned: [] };
    go('coffee');
  },
  cmore: () => (U.form.more = true),
  // Nouveau paquet du même café : on ajoute un paquet au reste et on redemande la date de torréfaction.
  newbag: () => {
    const F = U.form;
    const w = num(F.bag_weight);
    if (!w) throw new Error('Indique d’abord le poids du paquet');
    F.left = fr((num(F.left) || 0) + w, 0);
    F.roast_date = '';
    flash('Paquet ajouté : indique sa date de torréfaction, puis enregistre');
  },
  savecoffee: () =>
    busy(async () => {
      const F = U.form;
      if (!String(F.name || '').trim()) throw new Error('Donne un nom au café');
      const d = D();
      let roaster_id = null;
      const rn = String(F.roaster || '').trim();
      if (rn) roaster_id = similarRoaster(d.roasters, rn)?.id || (await data.save('roasters', { name: rn })).id;
      if (!F.id) {
        const twin = d.coffees.find((c) => norm(c.name) === norm(F.name) && c.roaster_id === roaster_id && c.status !== 'done');
        if (twin && !window.confirm(`Tu as déjà « ${twin.name} » en cours. En créer un autre quand même ?`)) {
          await data.setProfile({ current_coffee_id: twin.id, current_recipe_id: null });
          return home();
        }
      }
      const keys = ['name', 'country', 'region', 'process', 'altitude', 'sca', 'variety', 'roast', 'species', 'profile', 'notes'];
      const row = { ...(F.id ? { id: F.id } : {}), roaster_id, decaf: !!F.decaf };
      for (const k of keys) row[k] = String(F[k] || '').trim();
      row.roast_date = /^\d{4}-\d{2}-\d{2}$/.test(F.roast_date || '') ? F.roast_date : null;
      const bw = num(F.bag_weight);
      if (bw !== null && !(bw > 0 && bw <= 10000)) throw new Error('Poids du paquet : entre 1 g et 10 kg');
      row.bag_weight = bw;
      // Stock : un nouveau café part d'un paquet plein ; ensuite seule une correction du reste le remet à jour.
      if (!F.id) {
        if (bw) Object.assign(row, { stock_g: bw, stock_at: new Date().toISOString() });
      } else if (String(F.left ?? '') !== String(F.left0 ?? '')) {
        const l = num(F.left);
        Object.assign(row, l === null ? { stock_g: null, stock_at: null } : { stock_g: Math.max(0, l), stock_at: new Date().toISOString() });
      } else if (bw && F.stock_g === null && F.left0 === '') Object.assign(row, { stock_g: bw, stock_at: new Date().toISOString() });
      const saved = await data.save('coffees', row);
      if (!F.id) {
        await data.setProfile({ current_coffee_id: saved.id, current_recipe_id: null });
        home();
      } else back();
      flash('Café enregistré');
    }),
  coffeedone: () =>
    busy(async () => {
      const done = U.form.status !== 'done';
      await data.save('coffees', { id: U.form.id, status: done ? 'done' : 'active' });
      if (done && D().profile.current_coffee_id === U.form.id) await data.setProfile({ current_coffee_id: null, current_recipe_id: null });
      back();
      flash(done ? 'Paquet terminé' : 'Café remis en cours');
    }),
  delcoffee: () => {
    const n = D().brews.filter((b) => b.coffee_id === U.form.id).length;
    if (!window.confirm(n ? `Supprimer ce café, ses recettes et ses ${n} tasse(s) ? Pour tout le foyer.` : 'Supprimer ce café et ses recettes ?')) return;
    return busy(async () => {
      await data.remove('coffees', U.form.id);
      home();
      flash('Café supprimé');
    });
  },

  // recettes
  newrecipe: () => newRecipeForm(),
  editrecipe: (v) => openRecipeForm(find('recipes', v)),
  rmethod: (v) => newRecipeForm(v),
  rstatus: (v) => (U.form.status = v),
  saverecipe: () =>
    busy(async () => {
      const F = U.form;
      const m = methodOf(F.method_id);
      const params = cleanParams(m, F.params);
      const lo = parseInt(F.target_lo, 10);
      const hi = parseInt(F.target_hi, 10);
      const row = {
        ...(F.id ? { id: F.id } : { coffee_id: F.coffee_id, setup_id: F.setup_id, method_id: F.method_id }),
        variant: String(F.variant || '').trim() || `${m.name} ${fmtRatio(ratioOf(m, params))}`.trim(),
        status: F.status,
        params,
        notes: String(F.notes || '').trim(),
        target_lo: lo > 0 && hi >= lo ? lo : null,
        target_hi: lo > 0 && hi >= lo ? hi : null,
      };
      const saved = await data.save('recipes', row);
      if (!F.id) await data.setProfile({ current_recipe_id: saved.id });
      back();
      flash('Recette enregistrée');
    }),
  delrecipe: () => {
    if (!window.confirm('Supprimer cette recette ? Les tasses restent dans l’historique.')) return;
    return busy(async () => {
      await data.remove('recipes', U.form.id);
      back();
    });
  },

  // postes
  newsetup: () => {
    U.form = { id: null, name: D().setups.length ? '' : 'Cuisine', machine: '', grinder: '', grind_step: '0,5', coarser_up: true, methods: ['m-espresso'] };
    go('setup');
  },
  editsetup: (v) => {
    const s = find('setups', v);
    U.form = { ...s, grind_step: fr(num(s.grind_step) ?? 0.5, 2), methods: [...(s.methods || [])] };
    go('setup');
  },
  smethod: (v) => {
    const l = U.form.methods;
    U.form.methods = l.includes(v) ? l.filter((x) => x !== v) : METHODS.map((m) => m.id).filter((id) => l.includes(id) || id === v);
  },
  savesetup: () =>
    busy(async () => {
      const F = U.form;
      if (!String(F.name || '').trim()) throw new Error('Donne un nom au poste');
      if (!F.methods.length) throw new Error('Choisis au moins une méthode');
      const saved = await data.save('setups', { ...(F.id ? { id: F.id } : {}), name: F.name.trim(), machine: String(F.machine || '').trim(), grinder: String(F.grinder || '').trim(), grind_step: num(F.grind_step) || 0.5, coarser_up: !!F.coarser_up, methods: F.methods });
      if (!F.id && !find('setups', D().profile.current_setup_id)) await data.setProfile({ current_setup_id: saved.id });
      back();
      flash('Poste enregistré');
    }),
  delsetup: () => {
    if (!window.confirm('Supprimer ce poste et ses recettes ? Pour tout le foyer.')) return;
    return busy(async () => {
      await data.remove('setups', U.form.id);
      back();
    });
  },
  picksetup: (v) => data.setProfile({ current_setup_id: v, current_recipe_id: null }),

  // foyer et appli
  copycode: async () => {
    try {
      await navigator.clipboard.writeText(D().household.invite_code);
      flash('Code copié');
    } catch {
      flash(D().household.invite_code);
    }
  },
  leavehouse: () => {
    const alone = D().people.length <= 1;
    if (!window.confirm(alone ? 'Tu es seul dans ce foyer : le quitter supprime tous ses cafés, recettes et tasses. Continuer ?' : 'Quitter ce foyer ? Ses données restent aux autres membres.')) return;
    return busy(async () => {
      await data.leaveHousehold();
      U.stack = [];
      U.screen = 'household';
    });
  },
  newcode: () => {
    if (!window.confirm('Créer un nouveau code ? L’ancien ne permettra plus de rejoindre le foyer.')) return;
    return busy(async () => {
      await data.regenerateCode();
      flash('Nouveau code créé');
    });
  },
  removemember: (v) => {
    const name = personName(v);
    if (!window.confirm(`Retirer ${name} du foyer ? Ses tasses restent dans l’historique.`)) return;
    return busy(async () => {
      await data.removeMember(v);
      flash(`${name} ne fait plus partie du foyer`);
    });
  },
  exportdata: () =>
    busy(async () => {
      await supa.shareFile(`Coffeegeny_export_${new Date().toISOString().slice(0, 10)}.json`, data.exportJson());
    }),
  deleteaccount: () => {
    const alone = D().people.length <= 1;
    const what = alone ? 'ton compte, tes tasses, et ton foyer avec tous ses cafés et recettes' : 'ton compte et tes tasses (les cafés et recettes restent aux autres membres du foyer)';
    if (!window.confirm(`Supprimer définitivement ${what} ? C’est irréversible.`)) return;
    if (!window.confirm('Dernière confirmation : supprimer mon compte maintenant ?')) return;
    return busy(async () => {
      await data.deleteAccount();
      U.stack = [];
      U.screen = 'auth';
      Object.assign(U.auth, { mode: 'in', info: 'Ton compte et tes données ont été supprimés.', password: '' });
    });
  },
  checkupd: async () => {
    U.upd = { state: 'checking' };
    render();
    try {
      U.upd = { state: 'done', ...(await checkUpdate()) };
    } catch (e) {
      U.upd = { state: 'error', msg: e?.message || 'Erreur' };
    }
  },
  getupd: () => {
    U.sheet = '';
    return supa.openUrl(U.upd.url);
  },
  // « Plus tard » : on ne reparle de cette version qu'au bout de 3 jours.
  laterupd: () => {
    U.sheet = '';
    try {
      localStorage.setItem('coffeegeny.upd.later', JSON.stringify({ version: U.upd?.version, until: Date.now() + 3 * 86400000 }));
    } catch {
      /* ignore */
    }
  },
};

/* ---------- saisie ---------- */
function onInput(el) {
  const k = el.dataset.in;
  const v = el.type === 'checkbox' ? el.checked : el.value;
  const [ns, ...rest] = k.split('.');
  const key = rest.join('.');
  if (ns === 'a') U.auth[key] = v;
  else if (ns === 'h') U.hh[key] = v;
  else if (ns === 't') {
    U.run.taste[key] = +v;
    const row = el.closest('.taste');
    if (row) {
      row.classList.remove('unset');
      const label = TASTE.find(([x]) => x === key)?.[1] || '';
      row.querySelector('.tv').innerHTML = `<span class="val">${+v} / 5</span><button class="ib x" data-act="tclear" data-v="${key}" aria-label="Effacer ${label}">${ic('x')}</button>`;
    }
  } else if (ns === 'r') U.run[key] = v;
  else if (ns === 'rp') U.run.params[key] = v;
  else if (ns === 'c' || ns === 's' || ns === 'f') U.form[key] = v;
  else if (ns === 'fp') U.form.params[key] = v;
}
async function onChange(el) {
  const k = el.dataset.in;
  if (k === 'p.name') {
    const v = el.value.trim();
    if (!v) {
      el.value = myName();
      return flash('Le prénom ne peut pas être vide');
    }
    if (v === myName()) return;
    await data.setProfile({ display_name: v });
    return flash('Prénom mis à jour');
  }
  if (k === 'hh.rename') {
    const v = el.value.trim();
    if (!v) {
      el.value = D().household?.name || '';
      return flash('Le nom du foyer ne peut pas être vide');
    }
    if (v === D().household?.name) return;
    await data.renameHousehold(v);
    return flash('Nom du foyer mis à jour');
  }
  onInput(el);
  if (el.type === 'checkbox' || el.type === 'date') render();
}

/* ---------- démarrage ---------- */
async function enter(session) {
  const user = session?.user || (await supa.getSession())?.user;
  if (!user) {
    data.clear();
    U.stack = [];
    U.screen = 'auth';
    return render();
  }
  if (data.loadCache(user) && D().profile?.household_id) {
    if (['loading', 'auth'].includes(U.screen)) U.screen = 'matin';
    render();
  } else if (U.screen === 'auth') {
    U.screen = 'loading';
    render();
  }
  try {
    await data.refresh(user);
  } catch (e) {
    if (D().profile?.household_id) flash('Hors ligne : données du dernier chargement');
    else {
      U.screen = 'auth';
      U.auth.info = e.message;
    }
  }
  if (!D().profile?.household_id) U.screen = 'household';
  else if (['loading', 'auth', 'household'].includes(U.screen)) U.screen = 'matin';
  render();
  autoUpdateCheck();
}
// À l'ouverture et au retour dans l'appli (au plus toutes les 6 h) : nouvelle version publiée ?
let lastUpdCheck = 0;
async function autoUpdateCheck() {
  if (!supa.isNative() && !window.__forceUpdateCheck) return; // l'APK seulement
  if (Date.now() - lastUpdCheck < 6 * 3600000) return;
  lastUpdCheck = Date.now();
  try {
    const u = await checkUpdate();
    if (!u.newer) return;
    let later = null;
    try {
      later = JSON.parse(localStorage.getItem('coffeegeny.upd.later'));
    } catch {
      /* ignore */
    }
    if (later && later.version === u.version && later.until > Date.now()) return;
    U.upd = { state: 'done', ...u };
    U.updPending = true; // affiché dès qu'on est sur un écran calme (voir render)
    render();
  } catch {
    /* hors ligne : on réessaiera plus tard */
  }
}

export function refresh() {
  autoUpdateCheck();
  if (D().user && !['chrono', 'result'].includes(U.screen)) data.refresh().catch(() => {});
}

export function init(el) {
  root = el;
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a || a.disabled) return;
    try {
      await ACT[a.dataset.act]?.(a.dataset.v, a);
    } catch (err) {
      flash(err?.message || 'Une erreur est survenue');
    }
    render();
  });
  el.addEventListener('input', (e) => {
    if (e.target.closest('[data-in]')) onInput(e.target);
  });
  el.addEventListener('change', async (e) => {
    if (!e.target.closest('[data-in]')) return;
    try {
      await onChange(e.target);
    } catch (err) {
      flash(err?.message || 'Erreur');
      render();
    }
  });
  data.onChange(() => {
    if (!['chrono', 'result', 'coffee', 'recipe', 'setup', 'auth'].includes(U.screen)) render();
  });
  supa.listenDeepLinks((msg) => {
    U.auth.info = msg;
    render();
  });
  supa.onAuth((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      Object.assign(U.auth, { mode: 'newpw', info: 'Choisis ton nouveau mot de passe.' });
      U.screen = 'auth';
      return render();
    }
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') setTimeout(() => enter(session), 0);
  });
  render();
}
