// Interface de Coffeegeny. Le matin : Lancer → Stop → Enregistrer (curseurs facultatifs) → conseil pour la prochaine tasse.
// Tout le reste (cafés, recettes, postes, foyer) se règle une fois, depuis la fiche ou les réglages.
import * as data from './data.js';
import * as supa from './supa.js';
import {
  FIELDS, METHODS, BASKETS, WATERS, allMethods, defaultsOf, TASTE, TASTE_HELP, HELP, PROCESSES, STATUS, methodOf, num, fr, parseTime, fmtTime, timeInput, ratioOf, fmtRatio,
  headline, summary, targetOf, startingPoint, closestCoffee, coffeeMatch, MATCH_SURE, OTHERS_MATCH, similarRoaster, cleanTaste, tasteLine, cleanParams, norm,
  freshness, freshLine, stockLeft, stockState, extraction, extractionLine, tdsRange, EY_RANGE, tasteAverage, gearLabel, brandOnly, sameGear, guessGear, findGear, gearSuggest, gearSearch, money, costPerCup, cleanBlend, blendTotal, blendLine, stars, ratingAverage,
  SET_PAGES,
} from './model.js';
import { radar, ratedCount } from './radar.js';
import { nextAdvice, grindScale, learnedStart, communityStart, ageAdjust } from './advice.js';
import { searchBrews, searchCoffees } from './search.js';
import { evolution } from './charts.js';
import { brewsCsv, coffeesCsv, journalPdf, cupImage, sosImage, cafeImage } from './export.js';
import { computeStats, yearHeatmap, monthlySpend } from './stats.js';
import { brewCaffeine } from './caffeine.js';
import { readBackup, planRestore } from './backup.js';
import { planReminders, remindersOn, setReminders } from './reminders.js';
import { sharePayload, shareLink, readShare, importParams, sameGrinder, COFFEE_KEYS, cafeCode, readCafe, WORD_MAX } from './share.js';
import { noteName, noteOf, inkOn, cleanFlavors, flavorLine, flavorCounts } from './flavors.js';
import { wheelHtml, wheelStart, mountWheel } from './wheel.js';
import { ADDS, addsOf, kindOf, isMilky, coffeeIn, isStrong, milkChoices, drinkName, drinkLine, drinkNote, autoName, isAuto, renamed, shortName, startAmount, addMax } from './drink.js';
import { stepsOf, defaultSteps, cleanSteps, stepLabel, stepAt, scaleParams, STEP_KEYS } from './steps.js';
import { beep, unlockAudio, scheduleSteps, cancelSteps, soundOn, setSound, scheduleReminders, notificationsAvailable, notificationState, askNotifications } from './alerts.js';
import { ic, logo, cupButton, cupMark, methodTag } from './icons.js';
import * as ocr from './ocr.js';
import * as cpt from './comptoir.js';
import { thumbFromFile, pickImage, imageDataFromFile } from './photo.js';
import { readSevenSegment } from './sevenseg.js';
import { mountGoogle } from './google.js';
import { installOffer, installState, saveInstallState, isStandalone, installTarget } from './install.js';
import { parseLabel, LABEL_KEYS } from './label.js';
import { parseScale, MEASURE_MODES } from './scale.js';
import { CARE, CARE_LATER, hasCare, careOf, careCount, careDue, careRate, careFrom } from './care.js';
import { initAwake, syncAwake, canStayOn, stayOn, setStayOn } from './awake.js';
import { listen, pumpDetector, pumpRef, pumpAutoOn, setPumpAuto, micAsks, recordPump, pumpScore, MIN_QUALITY } from './pump.js';
import { SECTIONS as PRIVACY, UPDATED as PRIVACY_DATE, CONTACT } from './privacy.js';
import { VERSION, REPO } from './version.js';
import { CHANGELOG, pendingNews, markSeen } from './changelog.js';
import { t, tn, lang, langPref, setLang, locale, LANGS } from './i18n.js';

const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const U = {
  screen: 'loading', // loading | auth | household | matin | chrono | result | done | history | settings | coffee | recipe | setup
  sheet: '', // coffees
  stack: [],
  auth: { mode: 'start', email: '', password: '', name: '', info: t(''), accept: false },
  hh: { name: '', code: '' }, // nom proposé : t('Mon foyer'), posé au premier affichage
  run: null, // tasse en cours : { recipeId, coffeeId, methodId, params, taste, notes, started, elapsed }
  done: null, // { brew, recipe, advice }
  form: null, // formulaire ouvert (café, recette, poste)
  others: {},
  asked: [],
  hist: { scope: 'coffee', who: 'all', q: '', method: '' },
  cq: '', // recherche dans la liste des cafés (réglages et choix du café)
  comm: {}, // réglages de la communauté déjà demandés : clé moulin|méthode|café → lignes
  busy: false,
  flash: '',
  news: [], // nouveautés affichées dans la fenêtre « nouveautés »
  more: false,
};
let root;
let flashT;
let tick;
let news = pendingNews(); // nouveautés à montrer (mise à jour depuis la dernière ouverture)
let pumpOff = null; // arrêt de l'écoute du micro (chrono au bruit de la pompe)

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
// Photo de la balance : appareil photo de l'appli Android, ou choix d'image sur la version web (le lecteur
// d'afficheur à segments tourne dans le navigateur).
const scalePhotoOk = () => true;
// Façon de mesurer, retenue par compte ; sans photo possible, la photo devient une saisie directe.
const measureMode = () => {
  const m = D().profile?.measure_mode || 'chrono';
  return m === 'photo' && !scalePhotoOk() ? 'manual' : m;
};
// Fraîcheur et reste du paquet, pour une méthode donnée (les repères de repos diffèrent entre espresso et filtre).
const freshOf = (coffee, methodId) => freshness(coffee?.roast_date, methodId);
// Mouture du jour d'une recette, recalée sur l'âge du paquet (voir ageAdjust) ; null si rien à changer.
function dayGrind(r, coffee, setup) {
  if (!r || !coffee || !setup) return null;
  const byDate = (a, b) => String(b.brewed_at).localeCompare(String(a.brewed_at));
  const pool = D().brews.filter((b) => b.setup_id === setup.id && b.method_id === r.method_id).sort(byDate);
  return ageAdjust(r.params?.grind, pool, coffee, r.method_id, setup, targetOf(r, methodOf(r.method_id)));
}
const dayGrindNote = (adj) => (adj.why === 'fresher' ? t('Mouture du jour recalée : nouveau paquet plus frais.') : t('Mouture du jour recalée : le paquet a vieilli.'));
const stockOf = (coffee, dose) => stockState(stockLeft(coffee, D().brews), dose);
// Méthode et dose habituelles d'un café sur le poste actif (sa première recette, sinon la première méthode du poste).
function usualOf(coffee) {
  const setup = currentSetup();
  const r = coffee?.id ? recipesHere(coffee, setup)[0] : null;
  const methodId = r?.method_id || setupMethods(setup)[0]?.id || 'm-espresso';
  return { methodId, dose: r?.params?.dose ?? defaultsOf(methodId).dose };
}
function packLine(coffee, methodId = usualOf(coffee).methodId, dose = usualOf(coffee).dose) {
  const f = freshOf(coffee, methodId);
  const st = stockOf(coffee, dose);
  const parts = [];
  if (f) parts.push(`<span class="fr ${f.phase}">${E(freshLine(f))}</span>`);
  if (st) parts.push(`<span class="${st.low ? 'low' : ''}">${st.empty ? t('paquet vide ?') : tn(st.cups, 'reste ~{g} g · {n} tasse', 'reste ~{g} g · {n} tasses', { g: fr(st.left, 0) })}</span>`);
  return parts.join(' · ');
}
const mName = (m) => (m ? t(m.name) : '');
const setupMethods = (setup) => {
  const l = (setup?.methods?.length ? setup.methods : ['m-espresso']).map(methodOf).filter(Boolean);
  return l.length ? l : [methodOf('m-espresso')];
};
const grinderName = (setup) => setup?.grinder || t('Mouture');
const recipeLabel = (r) => r.variant || autoName(methodOf(r.method_id), r.params);
// Onglets du matin : « Latte », « Espresso », « V60 » ; le ratio (ou le lait) ne revient que pour départager deux recettes.
const tabLabel = (r, recs) => {
  const short = (x) => (isAuto(methodOf(x.method_id), x) ? shortName(methodOf(x.method_id), x.params) : x.variant);
  const m = methodOf(r.method_id);
  if (recs.filter((x) => short(x) === short(r)).length < 2 || !isAuto(m, r)) return short(r);
  const kind = kindOf(r.params);
  return recs.some((x) => x.id !== r.id && short(x) === short(r) && x.method_id !== r.method_id) ? `${short(r)} · ${mName(m)}` : kind ? `${short(r)} ${fr(num(r.params[kind]), 0)} g` : autoName(m, r.params);
};

// Paramètres de départ pour un café sur ce poste quand il n'a pas encore de recette.
// Réglages de la communauté : demandés une fois par moulin, méthode et café, puis gardés le temps de la session.
const commKey = (coffee, methodId, setup) => `${setup?.grinder_id || ''}|${methodId}|${coffee?.id || ''}`;
function wantCommunity(coffee, methodId, setup) {
  if (!setup?.grinder_id || !coffee || !/^m-/.test(methodId)) return;
  const k = commKey(coffee, methodId, setup);
  if (k in U.comm) return;
  U.comm[k] = null;
  data
    .communitySettings(setup.grinder_id, methodId, find('roasters', coffee.roaster_id)?.name || '', coffee.name)
    .then((rows) => {
      U.comm[k] = rows;
      if (rows.length) render();
    })
    .catch(() => {});
}
// Le même café, publié au comptoir par d'autres : demandé une fois par café, à la première tasse. La mouture d'un autre
// moulin ne veut rien dire : elle n'est ni montrée ni reprise.
const grinderOf = (setup) => (setup?.grinder_builtin ? setup.machine : setup?.grinder) || '';
// Demande de matériel jugée trop vague : on redemande le modèle, sur le poste concerné.
function vagueRow(setup) {
  const names = setup ? [!setup.machine_id && setup.machine, !setup.grinder_id && setup.grinder].filter(Boolean) : [];
  if (!names.length) return '';
  if (!U.vague || Date.now() - U.vagueAt > 600000) {
    U.vague ||= [];
    U.vagueAt = Date.now();
    data.vagueGear().then((L) => (U.vague = L).length && render()).catch(() => {});
  }
  const x = names.find((v) => U.vague.some((y) => sameGear(y.name, v)));
  return x ? `<button class="card flrow" data-act="editsetup" data-v="${setup.id}"><span class="grow2"><b>${nb(t('Quel est le modèle exact de ton matériel {x} ?', { x: E(x) }))}</b><span class="sm">${t('Pour des conseils de mouture plus justes')}</span></span>${ic('right')}</button>` : '';
}
/* ---------- entretien de la machine ---------- */
const careName = (kind) => (kind === 'group' ? t('Nettoyage du groupe') : t('Détartrage'));
function careRow(setup) {
  const c = setup && careDue(setup, D().brews, localDay(new Date()));
  return c ? `<button class="card flrow careb" data-act="care" data-v="${setup.id}|${c.kind}">${ic('drop')}<span class="grow2"><b>${c.kind === 'group' ? t('Groupe à nettoyer') : t('Machine à détartrer')}</b><span class="sm">${tn(c.n, '{n} tasse depuis la dernière fois', '{n} tasses depuis la dernière fois')}</span></span>${ic('right')}</button>` : '';
}
// Réglages › Postes café : où on en est, par poste.
function careCard() {
  const L = D().setups.filter(hasCare);
  if (!L.length) return '';
  const line = (s, kind) => {
    const c = careOf(s, kind);
    const n = c.on ? careCount(s, kind, D().brews) : 0;
    return `<button class="carel" data-act="careedit" data-v="${s.id}|${kind}"><span class="grow2"><span class="caret"><b>${careName(kind)}</b><span class="sm">${c.on ? t('{n} sur {m}', { n, m: c.every }) : c.on === null ? t('À régler') : t('Pas de rappel')}</span></span>${c.on ? `<span class="careg"><i style="width:${Math.min(100, (n / c.every) * 100)}%"></i></span>` : ''}</span>${ic('right')}</button>`;
  };
  return `<div class="card col"><div class="stitle">${ic('drop')}${t('Entretien')}</div><span class="sm">${t('Un rappel sur l’écran du matin, selon le nombre d’espressos du foyer.')}</span>${L.map((s) => `${L.length > 1 || s.machine ? `<span class="sm caren">${E(L.length > 1 ? [s.name, s.machine].filter(Boolean).join(' · ') : s.machine)}</span>` : ''}${line(s, 'group')}${line(s, 'scale')}`).join('')}</div>`;
}
// Le rappel, touché : c'est fait, plus tard, ou changer la fréquence.
function careSheet() {
  const { id, kind } = U.care;
  const s = find('setups', id);
  if (!s) return '';
  const n = careCount(s, kind, D().brews);
  const d = new Date(careOf(s, kind).from).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }).replace(/^1 (?=\D)/, locale().startsWith('fr') ? '1er ' : '1 ');
  const since = tn(n, '{n} tasse depuis le {d}.', '{n} tasses depuis le {d}.', { d });
  const title = kind === 'group' ? t('Nettoyer le groupe') : t('Détartrer la machine');
  return sheetWrap(title, `<h2>${title}</h2>
<div>${since} ${kind === 'group' ? t('Un passage au filtre aveugle avec un détergent enlève les vieilles huiles de café, qui donnent un goût rance.') : t('Le calcaire gêne la chauffe et le passage de l’eau, et il finit par se sentir dans la tasse.')}</div>
<div class="sm">${kind === 'group' ? t('Pour la dose et le nombre de passages, suis la notice de ta machine et celle du produit.') : t('Certaines machines ne se détartrent pas soi-même, surtout à double chaudière. Suis la notice de la tienne et celle du produit.')}</div>
<button class="btn big" data-act="caredone" ${U.busy ? 'disabled' : ''}>${ic('check')}${t('C’est fait')}</button><button class="btn sec" data-act="carelater" ${U.busy ? 'disabled' : ''}>${t('Plus tard, dans {n} tasses', { n: CARE_LATER })}</button>
<button class="lnk" data-act="careedit" data-v="${id}|${kind}">${t('Changer la fréquence')}</button>`);
}
// À son rythme, tous les combien ça tombe.
function careEvery(s, every) {
  const r = careRate(s, D().brews);
  if (!r) return '';
  const days = every / r;
  return days < 11 ? tn(Math.max(1, Math.round(days)), 'à ton rythme, environ chaque jour', 'à ton rythme, environ tous les {n} jours') : days < 60 ? t('à ton rythme, environ toutes les {n} semaines', { n: Math.max(2, Math.round(days / 7)) }) : t('à ton rythme, environ tous les {n} mois', { n: Math.round(days / 30) });
}
function careForm() {
  const F = U.form;
  const s = F?.care && find('setups', F.id);
  if (!s) return '';
  const g = F.care === 'group';
  const opt = (v, l) => `<button class="chip ${F.on === v ? 'on' : ''}" data-act="careon" data-v="${v}" aria-pressed="${F.on === v}">${l}</button>`;
  const show = g ? F.on === true : F.on !== false;
  return sheetWrap(careName(F.care), `<h2>${careName(F.care)}</h2>
${g ? `<b>${nb(t('Ta machine se nettoie avec un filtre aveugle ?'))}</b><div class="chips">${opt(true, t('Oui'))}${opt(false, t('Non'))}${opt(null, t('Je ne sais pas'))}</div><div class="sm">${F.on === null ? t('C’est le « backflush » : cherche ce mot, ou « filtre aveugle », dans la notice. En attendant, pas de rappel.') : t('C’est le « backflush ». Toutes les machines ne le permettent pas : en cas de doute, regarde la notice.')}</div>` : `<label class="chk"><input type="checkbox" data-in="x.careoff" ${F.on === false ? 'checked' : ''}> ${t('Pas de rappel : ma machine me prévient toute seule')}</label>`}
${show ? `<div class="card step"><span class="lbl">${t('Me le rappeler toutes les')}</span><div class="stepr"><button class="sb" data-act="carestep" data-v="-1" aria-label="${t('Moins')}">−</button><b>${t('{n} tasses', { n: F.every })}</b><button class="sb" data-act="carestep" data-v="1" aria-label="${t('Plus')}">+</button></div><span class="lbl">${careEvery(s, F.every)}</span></div>
${g ? '' : `<div>${t('Eau calcaire : plus souvent. Eau filtrée ou douce : moins souvent.')}</div><div class="sm">${t('Certaines machines ne se détartrent pas soi-même, surtout à double chaudière. Vérifie la notice avant la première fois.')}</div>`}
${dateField(t('Dernière fois'), 'cf.last', F.last, 'past', true)}${F.last ? '' : `<span class="sm">${t('Sans date, on compte à partir d’aujourd’hui.')}</span>`}` : ''}
<button class="btn big" data-act="caresave" ${U.busy || (g && F.on === undefined) ? 'disabled' : ''}>${t('Enregistrer')}</button>`);
}
// Enregistre une partie de l'entretien d'un poste sans toucher au reste.
const saveCare = (s, kind, part, seen) => data.save('setups', { id: s.id, care: { ...s.care, ...(seen ? { seen } : {}), [kind]: { ...careOf(s, kind), ...part } } });
function wantOthers(coffee, setup) {
  if (coffee.id in U.others) return;
  U.others[coffee.id] = null;
  cpt
    .coffeePosts(coffee.name)
    .then((rows) => {
      const ro = find('roasters', coffee.roaster_id)?.name || '';
      const seen = new Set();
      U.others[coffee.id] = (rows || [])
        .filter((x) => coffeeMatch(coffee, ro, x.coffee || {}, x.roaster).pct >= OTHERS_MATCH)
        .map((x) => ({ ...x, same: !!grinderOf(setup) && norm(x.grinder || '') === norm(grinderOf(setup)) }))
        .sort((a, b) => b.same - a.same)
        // Une tasse par personne et par boisson : la mieux notée, puis la plus récente (ordre de la base).
        .filter((x) => {
          const k = `${x.handle}|${x.method_id}|${drinkName(methodOf(x.method_id), x.params)}`;
          return !seen.has(k) && seen.add(k);
        });
      if (U.others[coffee.id].length) render();
    })
    .catch(() => {});
}
const othersHere = (coffee, setup) => (U.others[coffee.id] || []).filter((x) => setupMethods(setup).some((m) => m.id === x.method_id));
const otherParams = (x) => {
  const p = cleanParams(methodOf(x.method_id), x.params || {});
  if (!x.same) delete p.grind;
  return p;
};
function othersRow(coffee, setup) {
  wantOthers(coffee, setup);
  const L = othersHere(coffee, setup);
  if (!L.length) return '';
  const n = L.filter((x) => x.same).length;
  return `<button class="card flrow" data-act="sheet" data-v="others">${ic('users')}<span class="grow2"><b>${tn(L.length, '{n} réglage réussi par quelqu’un d’autre', '{n} réglages réussis par d’autres')}</b><span class="sm">${n ? tn(n, '{n} avec ton moulin', '{n} avec ton moulin') : t('Avec d’autres moulins : ratio et temps')}</span></span>${ic('right')}</button>`;
}
function othersSheet() {
  const coffee = currentCoffee();
  const setup = currentSetup();
  const L = coffee ? othersHere(coffee, setup) : [];
  return sheetWrap(t('Ce café, réglé par d’autres'), `<h2>${t('Ce café, réglé par d’autres')}</h2>
<div class="sheet-list">${L.map((x) => `<div class="card cpost"><div class="cp-u">${avatar(x.handle)}<span><b>${E(x.handle)}</b><span class="sm">${x.same ? t('Même moulin que toi') : x.grinder ? t('Moulin : {g}', { g: E(x.grinder) }) : t('Moulin inconnu')}</span></span></div>${postBody({ ...x, params: otherParams(x), grinder: x.same ? x.grinder : '' })}${x.same ? '' : `<span class="sm">${t('Mouture à trouver : son réglage ne vaut que pour son moulin.')}</span>`}<button class="btn sec" data-act="othertry" data-v="${x.id}" ${U.busy ? 'disabled' : ''}>${t('Partir de ce réglage')}</button></div>`).join('')}</div>`);
}
function firstParams(coffee, methodId, setup) {
  const sp = startingPoint(D(), coffee.id, methodId, setup);
  if (!sp) {
    const ls = learnedStart(D(), setup, methodId, coffee.id);
    if (ls) return { params: { ...defaultsOf(methodId), grind: ls.grind }, note: tn(ls.n, 'Mouture estimée d’après ton autre café.', 'Mouture estimée d’après tes {n} autres cafés.') };
  }
  if (sp && !sp.sameGrinder) {
    const ls = learnedStart(D(), setup, methodId, coffee.id);
    if (ls) sp.params = { ...sp.params, grind: ls.grind };
  }
  if (!sp) {
    const cs = communityStart(U.comm[commKey(coffee, methodId, setup)], methodOf(methodId), setup, defaultsOf(methodId));
    if (cs) return { params: cs.params, note: cs.note };
  }
  return sp ? { params: sp.params, note: `${t('Repris du poste « {name} ».', { name: sp.from?.name || '?' })} ${t(sp.sameGrinder ? 'Même moulin : mouture à vérifier.' : 'Moulin différent : mouture à trouver.')}` } : { params: defaultsOf(methodId), note: '' };
}

/* ---------- navigation ---------- */
// Écrans de la barre du bas, dans l'ordre : on touche ou on glisse de l'un à l'autre. « matin » est au centre.
const TABS = ['cafes', 'history', 'matin', 'comptoir', 'settings'];
let slide = ''; // sens d'arrivée du prochain écran ('left' ou 'right'), le temps d'un affichage
function tab(screen) {
  const d = TABS.indexOf(screen) - TABS.indexOf(TABS.includes(U.screen) ? U.screen : 'matin');
  slide = d > 0 ? 'right' : d < 0 ? 'left' : '';
  U.stack = [];
  U.sheet = '';
  U.cq = '';
  U.screen = screen;
  if (screen === 'comptoir') queueMicrotask(() => loadComptoir());
  if (screen === 'settings') queueMicrotask(needMine);
}
function go(screen) {
  if (TABS.includes(screen)) return tab(screen);
  if (U.screen !== screen) U.stack.push(U.screen);
  U.screen = screen;
  U.sheet = '';
}
function back() {
  stopClock();
  if (U.run?.editId) U.run = null; // tasse de l'historique ouverte pour modification
  U.sheet = '';
  U.screen = U.stack.pop() || (D().user ? 'matin' : 'auth');
  if (['chrono', 'result', 'done'].includes(U.screen)) home();
}
// Tasse en cours (chrono ou notation, pas encore enregistrée).
const inRun = () => ['chrono', 'result'].includes(U.screen) && !!U.run && !U.run.editId;
async function leaveRun() {
  // Chrono à peine lancé : rien à perdre.
  if (U.screen === 'chrono' && (!U.run.started || Date.now() - U.run.started < 3000)) return ACT.cancelrun();
  if (await ask(t('Abandonner cette tasse ? Elle ne sera pas enregistrée.'), t('Abandonner'), true, true)) {
    if (inRun()) ACT.cancelrun();
    render();
  }
}
export function goBack() {
  if (U.ask) {
    // « Abandonner cette tasse ? » : un deuxième retour confirme.
    if (U.ask.leave) {
      const { done } = U.ask;
      U.ask = null;
      ACT.cancelrun(); // tout de suite : rien ne doit rester affiché entre les deux
      done(false);
    } else ACT.askno();
    render();
    return true;
  }
  if (U.twin) {
    ACT.twinno();
    render();
    return true;
  }
  if (U.cal) {
    U.cal = null;
    render();
    return true;
  }
  if (U.sosr || U.cafe) {
    leaveSos();
    render();
    return true;
  }
  if (U.sheet) {
    if (U.sheet === 'pubask') ACT.pubno();
    else U.sheet = '';
    render();
    return true;
  }
  if (inRun() || U.screen === 'done') {
    if (inRun()) leaveRun();
    else leaveDone();
    render();
    return true;
  }
  if (U.screen === 'set-avant' && U.spot) {
    U.spot = null;
    render();
    return true;
  }
  if (U.demo || (U.screen === 'wiz' && U.wiz)) {
    if (U.demo) demoGo(+U.screen.slice(4) - 1);
    else wizBack();
    render();
    return true;
  }
  if (U.screen === 'auth' && U.auth.mode !== 'start' && U.auth.mode !== 'newpw') {
    U.auth.mode = 'start';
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
  if (U.run?.editId) U.run = null;
  U.stack = [];
  U.sheet = '';
  U.screen = 'matin';
};

/* ---------- petits composants ---------- */
// Bandeau « hors ligne » : rien ne se perd, les modifications partiront au retour du réseau.
function offlineBar() {
  const n = data.pending();
  const off = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (!off && !n) return '';
  const what = n ? tn(n, '{n} modification en attente', '{n} modifications en attente') : t('tout est enregistré sur le téléphone');
  return off
    ? `<div class="offbar" role="status">${ic('cloud')}<span><b>${t('Hors ligne')}</b> · ${what}</span></div>`
    : `<button class="offbar sync" data-act="syncnow" role="status">${ic('cloud')}<span>${tn(n, 'Envoi de {n} modification…', 'Envoi de {n} modifications…')}</span></button>`;
}
// Autorisation des notifications : proposée une fois sur l'écran du matin (rappels, étapes du minuteur
// écran verrouillé), puis visible et modifiable dans les réglages.
U.notif = 'unavailable';
const refreshNotif = () =>
  notificationState().then((s) => {
    if (s !== U.notif) {
      U.notif = s;
      render();
    }
  });
// Fenêtre « Être prévenu ? » : aux premiers lancements, une fois par jour et trois fois au plus. Sur iPhone, seulement
// une fois l'appli installée (avant, le téléphone ne le permet pas : c'est la fenêtre d'installation qui s'affiche).
const NOTIF_ASK = 'coffeegeny.notif.ask.v1';
function notifAsk() {
  try {
    return JSON.parse(localStorage.getItem(NOTIF_ASK)) || {};
  } catch {
    return {};
  }
}
function notifAsked(patch) {
  try {
    localStorage.setItem(NOTIF_ASK, JSON.stringify({ ...notifAsk(), ...patch }));
  } catch {
    /* ignore */
  }
}
const notifSheet = () =>
  sheetWrap(t('Activer les notifications'), `<div class="pa-h"><h2>${nb(t('On te prévient au bon moment ?'))}</h2><p class="sm">${t('Quelques notifications utiles, jamais plus.')}</p></div>
<div class="card col nwhy">${[['bean', t('Ton café a fini son repos, ou commence à vieillir')], ['calendar', t('Ton paquet est presque vide')], ['cup', t('Le lundi, le nouveau café de la semaine')]].map(([k, l]) => `<span>${ic(k)}${l}</span>`).join('')}</div>
<span class="sm">${t('Tu peux changer d’avis dans Réglages, Rappels.')}</span>
<button class="btn" data-act="notifask">${ic('bell')}${t('Activer les notifications')}</button><button class="btn sec" data-act="closesheet">${t('Plus tard')}</button>`);
const notifStatus = () =>
  ({
    granted: `<span class="sm ok">${ic('check')} ${t('Notifications autorisées.')}</span>`,
    denied: `<span class="sm low">${t('Notifications refusées. Pour les activer : réglages du téléphone, rubrique Notifications de Coffeegeny (ou du navigateur).')}</span>`,
    install: `<span class="sm">${t('Sur iPhone, les rappels arrivent une fois Coffeegeny installée sur l’écran d’accueil.')}</span><button class="chip on" data-act="installopen">${ic('plus')}${t('Installer sur l’écran d’accueil')}</button>`,
    prompt: `<button class="chip on" data-act="notifask">${t('Autoriser les notifications')}</button>`,
  })[U.notif] || '';
/* ---------- version web (navigateur, iPhone compris) ---------- */
// Adresse de la page, sans paramètres : base des liens de recette partagés depuis la version web.
const webBase = () => window.location.origin + window.location.pathname;
const linkOf = (payload) => shareLink(payload, webBase());
// Installation sur l'écran d'accueil : Chrome (Android, ordinateur) prévient qu'il sait installer l'appli ;
// on garde son événement pour le bouton « Installer ». Safari (iPhone) ne le fait jamais : on montre les étapes.
let installEvt = null;
// Carte des réglages : installer l'appli sur l'écran d'accueil (rien une fois installée).
function webCard() {
  if (isStandalone()) return '';
  return `<div class="card col webcard"><div class="stitle">${ic('plus')}${t('Installer Coffeegeny')}</div>
<span class="sm">${t('Mets Coffeegeny sur ton écran d’accueil : elle s’ouvre en plein écran comme une vraie appli, marche sans réseau et peut t’envoyer des rappels.')}</span>
<div class="chips"><button class="chip on" data-act="installopen">${ic('plus')}${t('Installer sur l’écran d’accueil')}</button></div></div>`;
}
// Bouton Partager de Safari (carré et flèche vers le haut), dessiné pour qu'on le reconnaisse.
const SHARE_IOS = '<svg class="ios-share" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/></svg>';
function installSteps() {
  const target = installTarget();
  if (target === 'ios-safari') {
    return `<ol class="isteps"><li>${t('Touche le bouton Partager {icon} en bas de Safari (en haut sur iPad).', { icon: SHARE_IOS })}</li><li>${t('Fais défiler et choisis « Sur l’écran d’accueil ».')}</li><li>${t('Touche « Ajouter » : l’icône Coffeegeny apparaît avec tes autres applis.')}</li></ol>`;
  }
  if (target === 'ios-other') {
    return `<div class="note">${t('Sur iPhone, seul Safari sait installer une appli web. Ouvre d’abord ce lien dans Safari, puis touche Partager › « Sur l’écran d’accueil ».')}</div><div class="chips"><button class="chip on" data-act="copyweblink">${t('Copier le lien')}</button></div>`;
  }
  if (installEvt) return `<button class="btn big" data-act="installnow">${ic('download')}${t('Installer')}</button>`;
  return `<ol class="isteps"><li>${t('Ouvre le menu ⋮ du navigateur.')}</li><li>${t('Choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».')}</li><li>${t('Confirme : Coffeegeny s’ouvre ensuite comme une appli, en plein écran.')}</li></ol>`;
}
// Popup d'installation : au premier lancement de la version web, puis rouvrable depuis la carte Version web.
function installSheet() {
  return `<div class="scrim" data-act="installlater"></div><div class="sheet install" role="dialog" aria-label="${t('Installer Coffeegeny')}"><span class="grab"></span>
<div class="upd-head">${logo(44)}<div><h2>${t('Installer Coffeegeny')}</h2><span class="sm">${t('Sur ton écran d’accueil, comme une vraie appli')}</span></div></div>
${installSteps()}
<p class="sm">${t('Installée, elle s’ouvre en plein écran, marche sans réseau et peut t’envoyer des rappels (fin du repos d’un café, paquet presque fini…).')}</p>
<div class="chips"><button class="chip on" data-act="installlater">${t('Plus tard')}</button><button class="chip" data-act="installnever">${t('Ne plus afficher')}</button></div></div>`;
}
const topMain = (title, right = '') => `<div class="hd"><h1 class="hd-m">${title}</h1>${right}</div>${offlineBar()}`;
const topBack = (title, right = '') => `<div class="hd"><button class="ib" data-act="back" aria-label="${t('Retour')}">${ic('back')}</button><h1 class="hd-t">${E(title)}</h1>${right || '<span class="ib-space"></span>'}</div>${setPage() ? offlineBar() : ''}`;
// Petit « ? » qui ouvre l'explication d'une notion (HELP) ; rien si la notion n'est pas expliquée.
const helpBtn = (k, label) => (HELP[k] ? `<button class="qhelp" data-act="help" data-v="${k}" aria-label="${t('C’est quoi, {x} ?', { x: String(label || t(HELP[k].title)).toLowerCase() })}">?</button>` : '');
const field = (label, key, val, opts = {}) =>
  `<label class="fld${opts.wide ? ' wide' : ''}${U.form?.scanned?.includes(key.split('.').pop()) && key.startsWith('c.') ? ' scanned' : ''}"><span>${E(label)}${opts.help ? helpBtn(opts.help, label) : ''}</span><span class="fv"><input type="${opts.type || 'text'}" ${opts.mode ? `inputmode="${opts.mode}"` : ''} data-in="${key}" value="${E(val ?? '')}" placeholder="${E(opts.ph || '')}" ${opts.list ? `list="${opts.list}"` : ''} autocomplete="${opts.ac || 'off'}">${opts.unit ? `<i>${E(opts.unit)}</i>` : ''}</span></label>`;
const pill = (status) => `<span class="pill ${status}">${STATUS[status] ? t(STATUS[status]) : ''}</span>`;
const stepper = (label, key, value, unit, help) =>
  `<div class="card step${U.run?.scanned?.includes(key) ? ' scanned' : ''}"><span class="lbl">${E(label)}${help ? helpBtn(help, label) : ''}</span><div class="stepr"><button class="sb" data-act="step" data-v="${key}:-1" aria-label="${t('Moins')}">−</button>${TYPED.includes(key) ? `<input class="stv" type="text" inputmode="decimal" data-in="rw.${key}" value="${E(key === 'time' ? timeInput(U.run?.params?.time ?? 0) : value)}" aria-label="${E(label)}">${key === 'time' && (U.run?.params?.time ?? 0) < 60 ? '<b class="u">s</b>' : ''}` : `<b>${E(value)}</b>`}<button class="sb" data-act="step" data-v="${key}:1" aria-label="${t('Plus')}">+</button></div>${unit ? `<span class="lbl">${E(unit)}</span>` : ''}</div>`;

/* ---------- connexion ---------- */
const googleToken = (token, nonce) => {
  clearTimeout(U.auth.gTimer);
  U.auth.gHelp = false;
  busy(() => supa.signInGoogleToken(token, nonce))
    .catch((e) => flash(e.message))
    .finally(render);
};
// Fenêtre de Google jamais ouverte ou bloquée : au bout d'un moment, on propose l'autre chemin.
const googleClick = () => {
  clearTimeout(U.auth.gTimer);
  U.auth.gTimer = setTimeout(() => {
    if (U.screen !== 'auth' || D().user) return;
    U.auth.gHelp = true;
    render();
  }, 12000);
};
function authScreen() {
  const A = U.auth;
  // Première ouverture : à quoi sert l'appli, puis la démo ou le compte.
  if (A.mode === 'start')
    return `<div class="start"><div class="start-h">${logo(112)}<h1>Coffeegeny</h1><p>${t('Retrouve tes réglages, et sache quoi changer pour la prochaine tasse.')}</p></div>
${A.info ? `<div class="note">${E(A.info)}</div>` : ''}
<button class="btn big" data-act="demo">${ic('play')}${t('Essayer avec un café d’exemple')}</button><span class="sm ctr">${t('30 secondes, sans compte')}</span>
<button class="btn sec" data-act="amode" data-v="up">${t('Créer mon compte')}</button><button class="lnk" data-act="amode" data-v="in">${t('J’ai déjà un compte')}</button></div>`;
  const title = t({ in: 'Connexion', up: 'Créer un compte', reset: 'Mot de passe oublié', newpw: 'Nouveau mot de passe' }[A.mode]);
  const form =
    A.mode === 'newpw'
      ? `${field(t('Nouveau mot de passe'), 'a.password', A.password, { type: 'password', ac: 'new-password', wide: true })}<button class="btn" data-act="setpw" ${U.busy ? 'disabled' : ''}>${t('Enregistrer')}</button>`
      : `${A.mode === 'up' ? field(t('Prénom'), 'a.name', A.name, { wide: true, ac: 'given-name' }) : ''}
${field(t('E-mail'), 'a.email', A.email, { type: 'email', ac: 'email', wide: true })}
${A.mode !== 'reset' ? field(t('Mot de passe'), 'a.password', A.password, { type: 'password', ac: A.mode === 'up' ? 'new-password' : 'current-password', wide: true, ph: A.mode === 'up' ? t('8 caractères minimum') : '' }) : ''}
${A.mode === 'up' ? `<label class="chk left"><input type="checkbox" data-in="a.accept" ${A.accept ? 'checked' : ''}><span>${t('J’accepte la')} <button class="lnk inl" data-act="go" data-v="privacy">${t('politique de confidentialité')}</button></span></label>` : ''}
<button class="btn" data-act="${A.mode === 'reset' ? 'reset' : A.mode === 'up' ? 'signup' : 'signin'}" ${U.busy ? 'disabled' : ''}>${t(A.mode === 'reset' ? 'Recevoir le lien' : A.mode === 'up' ? 'Créer mon compte' : 'Se connecter')}</button>
${A.mode === 'in' ? `<button class="lnk" data-act="amode" data-v="reset">${t('Mot de passe oublié ?')}</button>` : ''}
${A.mode === 'reset' ? `<button class="lnk" data-act="amode" data-v="in">${t('Retour à la connexion')}</button>` : ''}`;
  return `<div class="auth">${logo(64)}<h1 class="brand-t">Coffeegeny</h1><p class="sm">${t('Tes réglages de café, retrouvés en un geste.')}</p>
${A.mode === 'in' || A.mode === 'up' ? `<div class="gslot"><button class="btn google" data-act="google" ${U.busy ? 'disabled' : ''}>${googleG()}${t('Continuer avec Google')}</button></div>${A.gHelp ? `<button class="lnk" data-act="google">${t('Rien ne se passe ? Essayer autrement')}</button>` : ''}<p class="tiny">${t('En continuant, tu acceptes la')} <button class="lnk inl" data-act="go" data-v="privacy">${t('politique de confidentialité')}</button>.</p><div class="or"><span>${t('ou')}</span></div>` : `<h2>${title}</h2>`}
${A.info ? `<div class="note">${E(A.info)}</div>` : ''}
${form}
${A.mode === 'in' ? `<p class="sm">${t('Pas encore de compte ?')} <button class="lnk inl" data-act="amode" data-v="up">${t('Créer un compte')}</button></p>` : ''}
${A.mode === 'up' ? `<p class="sm">${t('Déjà un compte ?')} <button class="lnk inl" data-act="amode" data-v="in">${t('Se connecter')}</button></p>` : ''}</div>`;
}
const googleG = () =>
  '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

// Compte tout neuf : le foyer se crée tout seul (on le renomme dans les réglages), sauf si on a reçu un code.
function householdScreen() {
  const steps = [t('Comment tu fais ton café'), t('Ta machine'), t('Ton moulin'), t('Ton premier paquet')];
  return `<div class="start left">${logo(72)}<h1>${myName() ? t('Bienvenue {name}', { name: E(myName()) }) : t('Bienvenue')}</h1><p>${t('Quatre questions courtes et ton premier café est prêt à être lancé.')}</p>
<ol class="card wsteps">${steps.map((x, i) => `<li><i>${i + 1}</i>${x}</li>`).join('')}</ol>
<div class="grow"></div>
<button class="btn big" data-act="mkhouse" ${U.busy ? 'disabled' : ''}>${t('C’est parti')}</button>
${U.hh.open ? `<div class="card col">${field(t('Code d’invitation reçu'), 'h.code', U.hh.code, { wide: true, ph: 'AB12CD34' })}<span class="sm">${t('La personne qui t’invite le trouve dans Réglages › Foyer et membres.')}</span><button class="btn sec" data-act="joinhouse" ${U.busy ? 'disabled' : ''}>${t('Rejoindre ce foyer')}</button></div>` : `<button class="card wcode" data-act="hascode"><span class="grow2"><b>${t('On m’a donné un code')}</b><span class="sm">${t('Le matériel de la maison est déjà rempli')}</span></span>${ic('right')}</button>`}
<button class="lnk" data-act="signout">${t('Se déconnecter')}</button></div>`;
}

/* ---------- démo : une fausse tasse, sans compte ni donnée enregistrée ---------- */
const DEMO_SEEN = 'coffeegeny.demo';
const DEMO_STEPS = 5;
const demoSeen = () => {
  try {
    return localStorage.getItem(DEMO_SEEN) === '1';
  } catch {
    return true;
  }
};
const DEMO_SETUP = { grinder: 'DF54', grind_stepless: true, grind_min: 0, grind_max: 90, coarser_up: true };
const DEMO_PARAMS = { dose: 18, out: 36, grind: 18, time: 20.6 };
let demoTick;
// from : '' (avant le compte), 'new' (compte tout neuf) ou 'settings' ; décide où mène la fin.
function startDemo(from) {
  try {
    localStorage.setItem(DEMO_SEEN, '1');
  } catch {
    /* ignore */
  }
  if (!from) supa.countEvent('demo');
  U.demo = { from, taste: { acidity: 4, bitterness: 1, body: 1 }, rating: 2 };
  U.screen = 'demo1';
}
function demoGo(n) {
  clearInterval(demoTick);
  if (n < 1) return endDemo(true);
  U.screen = `demo${n}`;
  if (n === DEMO_STEPS && !U.demo.from) supa.countEvent('demo_end');
  if (n !== 2) return;
  // Chrono accéléré : 20,6 s en 2,5 s environ, puis il s'arrête là.
  U.demo.secs = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? DEMO_PARAMS.time : 0;
  demoTick = setInterval(() => {
    const D2 = U.demo;
    if (!D2 || U.screen !== 'demo2' || D2.secs >= DEMO_PARAMS.time) return clearInterval(demoTick);
    D2.secs = Math.min(DEMO_PARAMS.time, D2.secs + 0.4);
    const el = document.getElementById('dsecs');
    const bar = document.getElementById('dbar');
    if (el) el.innerHTML = clockText(methodOf('m-espresso'), D2.secs);
    if (bar) bar.style.width = `${D2.secs * 2}%`;
  }, 50);
}
function endDemo(back) {
  clearInterval(demoTick);
  const from = U.demo?.from;
  U.demo = null;
  U.stack = [];
  if (from === 'settings') U.screen = 'settings';
  else if (from === 'new') U.screen = 'household';
  else {
    U.screen = 'auth';
    U.auth.mode = back ? 'start' : 'up';
    if (!back) supa.countEvent('signup');
  }
}
// Espace insécable avant ? ! : » : le signe ne part pas seul à la ligne.
const nb = (x) => x.replace(/ ([?!:»])/g, '\u00a0$1');
const coach = (html, side = 'down') => `<div class="coach ${side}">${nb(html)}</div>`;
function demoScreen() {
  const n = +U.screen.slice(4);
  const m = methodOf('m-espresso');
  const X = U.demo;
  const top = `<div class="wprog" role="img" aria-label="${t('Étape {i} sur {n}', { i: n, n: DEMO_STEPS })}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div><div class="line"><span class="dtag">${t('Café d’exemple')}</span>${n < DEMO_STEPS ? `<button class="lnk" data-act="demoskip">${t('Passer la démo')}</button>` : ''}</div>`;
  if (n === 1)
    return `${top}<div class="coffee-pick dcoffee"><span class="cname"><b>Kayanza</b></span><span class="sm">${'Brûlerie Colibri Bleu'}</span></div>
<div class="recipe-big"><span class="big">${E(headline(m, DEMO_PARAMS))}</span><span class="sub">DF54 <b>18</b> · ${t('cible')} <b>25–33 s</b></span></div>
<div class="grow"></div>${coach(t('Ta recette t’attend chaque matin.<br><b>Touche la tasse</b> pour lancer le chrono.'))}
<button class="launch" data-act="demogo" data-v="2" aria-label="${t('Lancer')}">${cupButton('play')}</button><div class="grow"></div>`;
  if (n === 2)
    return `${top}<div class="chrono"><span class="sm2">Kayanza · ${E(headline(m, DEMO_PARAMS))}</span><div class="grow"></div><b id="dsecs" class="secs">${clockText(m, X.secs)}</b><span class="sm2">${t('secondes')}</span>
<div class="bar"><i id="dbar" class="fill" style="width:${X.secs * 2}%"></i><i class="band" style="left:50%;width:16%"></i></div><div class="barl"><span>0</span><span>${t('cible')} 25–33 s</span><span>${fmtTime(50)}</span></div>
<div class="grow"></div>${coach(t('36 g dans la tasse ? <b>Touche Stop.</b><br>Ici, c’est allé un peu trop vite.'))}<button class="stop" data-act="demogo" data-v="3">${ic('stop')}<span>${t('Stop')}</span></button></div>`;
  if (n === 3)
    return `${top}<h1>${t('C’était comment ?')}</h1><div class="tnote warn">${fmtTime(DEMO_PARAMS.time)} · ${t('trop rapide')} (25–33 s)</div>
${TASTE.filter(([k]) => k in X.taste).map(([k, l]) => `<label class="taste"><span class="line"><b>${t(l)}</b><span class="val" id="dv-${k}">${X.taste[k]} / 5</span></span><input type="range" min="0" max="5" step="1" data-in="dm.${k}" value="${X.taste[k]}" aria-label="${t(l)}"></label>`).join('')}
${coach(t('Note seulement ce qui t’a marqué. <b>Trop acide ?</b> C’est tout ce qu’il faut à l’appli.'), 'up')}
<div class="stars" role="radiogroup" aria-label="${t('Note globale')}">${[1, 2, 3, 4, 5].map((i) => `<button class="star ${X.rating >= i ? 'on' : ''}" data-act="demorate" data-v="${i}" role="radio" aria-checked="${X.rating === i}" aria-label="${tn(i, '{n} étoile', '{n} étoiles')}">★</button>`).join('')}</div>
<div class="grow"></div><button class="btn big" data-act="demogo" data-v="4">${ic('check')}${t('Enregistrer')}</button>`;
  if (n === 4)
    return `${top}<h1>${t('Ta prochaine tasse est déjà réglée')}</h1>
<div class="card adv"><b>${t('Affine la mouture à {g}', { g: 17 })}</b>${nextVisual({ kind: 'grind', grind: 17, dir: 'finer' }, { params: DEMO_PARAMS }, m, DEMO_SETUP)}<span class="sm">${X.taste.acidity >= 3 ? t('Trop rapide et trop acide : une mouture plus fine ralentit l’eau et adoucit la tasse.') : t('Trop rapide : une mouture plus fine ralentit l’eau et donne plus de corps.')}</span></div>
${coach(t('Un seul changement à la fois, calculé sur <b>tes</b> tasses et <b>ton</b> moulin.'), 'up')}
<div class="grow"></div><button class="btn big" data-act="demogo" data-v="5">${ic('cup')}${t('Voir la tasse du lendemain')}</button>`;
  // Le lendemain : la tasse réussie, puis ce que l'appli fait d'autre, en trois lignes.
  const cup = (label, grind, time, stars, cls) => `<div class="dcup ${cls}"><span class="sm">${label}</span><b>${E(fmtTime(time))}</b><span class="sm">${t('mouture')} ${grind}</span><span class="dstars" role="img" aria-label="${tn(stars, '{n} étoile', '{n} étoiles')}">${'★'.repeat(stars)}<i>${'★'.repeat(5 - stars)}</i></span></div>`;
  const more = [
    ['camera', t('La fiche remplie depuis une photo')],
    ['users', t('Les recettes faites avec ton moulin')],
    ['info', t('De l’aide quand une tasse résiste')],
  ];
  const end = X.from === 'settings' ? t('Terminer') : X.from ? t('À toi : installe ton matériel') : t('Créer mon compte gratuit');
  return `${top}<h1>${t('Le lendemain, c’est réussi')}</h1>
<div class="card dcups">${cup(t('Hier'), 18, DEMO_PARAMS.time, 2, '')}${ic('right')}${cup(t('Aujourd’hui'), 17, 29.1, 5, 'good')}</div>
<p class="sm">${t('Dans la cible, plus douce, et la recette est gardée pour demain.')}</p>
<div class="card dmore"><span class="over">${t('Et aussi')}</span>${more.map(([i, x]) => `<div>${ic(i)}<span>${x}</span></div>`).join('')}</div>
<div class="grow"></div><button class="btn big" data-act="demoskip">${end}</button>${X.from ? '' : `<span class="sm ctr">${t('Puis quatre questions, et ton café est prêt.')}</span>`}<button class="lnk" data-act="demogo" data-v="1">${t('Revoir la démo')}</button>`;
}

/* ---------- premiers pas : quatre questions ---------- */
const WIZ_METHODS = ['m-espresso', 'm-v60', 'm-piston', 'm-aeropress', 'm-moka', 'm-filtre'];
const newWiz = () => ({ at: 'methods', more: false, methods: [], machine: '', grinder: '', q: { machine: '', grinder: '' }, builtin: false, custom: false, stepless: false, step: '', min: '', max: '', up: true, setupId: null, coffeeId: null, form: blankCoffee(), grind: '' });
// Questions utiles : pas de machine sans espresso, pas de moulin s'il est dans la machine.
const wizSteps = (W) => ['methods', W.methods.includes('m-espresso') && 'machine', !(W.builtin && W.methods.includes('m-espresso')) && 'grinder', 'coffee'].filter(Boolean);
function startWiz() {
  U.wiz = newWiz();
  U.form = null;
  U.sheet = '';
  U.stack = [];
  U.screen = 'wiz';
}
function wizTo(at) {
  U.wiz.at = at;
  U.form = at === 'coffee' ? U.wiz.form : null; // la photo de l'étiquette et les champs c.… travaillent sur U.form
}
function wizBack() {
  const W = U.wiz;
  const L = wizSteps(W);
  const i = W.at === 'ready' ? L.length : L.indexOf(W.at);
  if (i <= 0) {
    U.wiz = null;
    return home();
  }
  wizTo(L[i - 1]);
}
// Ce que le catalogue sait du moulin choisi : crans, graduation, sens.
function wizGear(W) {
  const g = findGear(D().catalog, 'grinder', W.builtin ? W.machine : W.grinder);
  const known = !!g && g.stepless !== null && g.stepless !== undefined && (g.stepless || !!g.grind_step);
  const val = (v) => (v === null || v === undefined ? '' : fr(Number(v), 2));
  Object.assign(W, { known, custom: false, stepless: !!g?.stepless, step: g && !g.stepless ? val(g.grind_step) : '', min: val(g?.grind_min), max: val(g?.grind_max), up: g?.coarser_up ?? true });
}
// Propositions sous un champ de matériel. Une marque seule montre tous ses modèles ; un nom libre n'est plus accepté :
// soit on choisit dans la liste, soit on demande l'ajout au catalogue.
function gearRows(kind, q, row) {
  const brand = brandOnly(D().catalog, kind, q);
  const L = gearSearch(D().catalog, kind, q, brand ? 60 : 6).map(gearLabel);
  return `${brand ? `<div class="wrow wq"><b>${t('Quel modèle de {x} ?', { x: E(brand) })}</b></div>` : ''}${L.map(row).join('')}<button type="button" class="wrow other" data-act="gearask" data-v="${kind}">${ic('plus')}${L.length ? t('Je ne trouve pas mon modèle') : t('Demander l’ajout au catalogue')}</button>`;
}
// Nom provisoire accepté : ajout demandé, ou nom déjà enregistré sur ce poste.
const gearAsked = (v) => U.asked.some((x) => sameGear(x, v));
const gearKnown = (kind, v) => !D().catalog.length || !!findGear(D().catalog, kind, v);
function gearAskSheet() {
  const A = U.gearAsk;
  return sheetWrap(t('Demander l’ajout au catalogue'), `<h2>${t('Demander l’ajout au catalogue')}</h2>
<p class="sm">${t('La marque et le modèle sont souvent écrits sous l’appareil ou au dos.')}</p>
${field(t('Marque'), 'ga.brand', A.brand, { wide: true, ph: 'Sage' })}${field(t('Modèle'), 'ga.model', A.model, { wide: true, ph: 'Barista Express' })}
<div id="ganear">${gearAskNear()}</div>
<button class="btn" data-act="gearsend" ${U.busy ? 'disabled' : ''}>${t('Envoyer la demande')}</button>
<span class="sm">${t('En attendant, tu utilises l’appli normalement avec ce nom. Dès que le modèle est ajouté, ton poste se met à jour tout seul.')}</span>`);
}
function gearAskNear() {
  const A = U.gearAsk;
  const v = `${A.brand} ${A.model}`.trim();
  const L = A.model.trim().length < 2 ? [] : gearSearch(D().catalog, A.kind, v, 4).map(gearLabel);
  return L.length ? `<span class="sm">${t('C’est peut-être l’un de ceux-là ?')}</span><div class="wlist">${L.map((x) => `<button class="wrow" data-act="gearthis" data-v="${E(x)}"><span class="grow2">${E(x)}</span></button>`).join('')}</div>` : '';
}
// Nom retenu, venu de la liste ou d'une demande : dans les premiers pas ou dans la fiche du poste.
function gearTake(kind, name) {
  if (U.screen === 'wiz') {
    const W = U.wiz;
    W[kind] = W.q[kind] = name;
    if (kind === 'grinder' || W.builtin) wizGear(W);
  } else if (U.form) {
    U.form[kind] = name;
    if (kind === 'grinder' || U.form.grinder_builtin) gearFill(U.form);
  }
}
function wizResults(kind) {
  const W = U.wiz;
  const q = W.q[kind].trim();
  const picked = W[kind];
  const row = (label, on) => `<button class="wrow ${on ? 'on' : ''}" data-act="wzpick" data-v="${E(label)}" aria-pressed="${on}"><span class="grow2">${E(label)}</span>${on ? ic('check') : ''}</button>`;
  if (picked) return row(picked, true);
  if (q.length < 2) return '';
  return gearRows(kind, q, (x) => row(x, false));
}
const wizSearch = (kind, label, ph) => `<label class="search wsearch">${ic('search')}<input type="search" data-in="wz.q_${kind}" value="${E(U.wiz.q[kind])}" placeholder="${E(ph)}" aria-label="${label}" autocomplete="off"></label><div class="wlist" id="wzres">${wizResults(kind)}</div>`;
function wizScreen() {
  const W = U.wiz;
  if (W.at === 'ready') return wizReady();
  const L = wizSteps(W);
  const i = L.indexOf(W.at);
  const skip = W.at === 'grinder' ? t('Je n’en ai pas') : t('Plus tard');
  const head = (title, sub) => `<div class="whead"><button class="ib" data-act="wzback" aria-label="${t('Retour')}">${ic('back')}</button><div class="wprog" role="img" aria-label="${t('Étape {i} sur {n}', { i: i + 1, n: L.length })}">${L.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div><button class="lnk" data-act="wzskip">${skip}</button></div><h1>${nb(title)}</h1><p class="wsub">${nb(sub)}</p>`;
  const next = (off) => `<div class="grow"></div><button class="btn big" data-act="wznext" ${off || U.busy ? 'disabled' : ''}>${t('Continuer')}</button>`;
  if (W.at === 'methods') {
    const others = METHODS.filter((m) => !WIZ_METHODS.includes(m.id));
    const icon = { 'm-espresso': 'cup', 'm-v60': 'dripper', 'm-piston': 'press', 'm-aeropress': 'aero', 'm-moka': 'moka', 'm-filtre': 'drip' };
    return `${head(t('Comment fais-tu ton café ?'), t('Choisis tout ce que tu utilises chez toi.'))}
<div class="wtiles">${WIZ_METHODS.map((id) => `<button class="wtile ${W.methods.includes(id) ? 'on' : ''}" data-act="wzmethod" data-v="${id}" aria-pressed="${W.methods.includes(id)}">${ic(icon[id])}${E(mName(methodOf(id)))}${W.methods.includes(id) ? `<i>${ic('check')}</i>` : ''}</button>`).join('')}</div>
${W.more ? `<div class="chips ctr">${others.map((m) => `<button class="chip ${W.methods.includes(m.id) ? 'on' : ''}" data-act="wzmethod" data-v="${m.id}" aria-pressed="${W.methods.includes(m.id)}">${E(mName(m))}</button>`).join('')}</div>` : `<button class="lnk" data-act="wzmore">${t('Une autre méthode')}</button>`}${next(!W.methods.length)}`;
  }
  if (W.at === 'machine')
    return `${head(t('Ta machine espresso'), t('Tape les premières lettres, elle est sûrement dans la liste.'))}${wizSearch('machine', t('Machine'), 'Lelit Anna')}
<button class="card pubrow" data-act="wzbuiltin" role="switch" aria-checked="${W.builtin}"><span class="grow2"><b>${t('Son moulin est intégré')}</b><span class="sm">${t('On sautera la question suivante')}</span></span><span class="swt ${W.builtin ? 'on' : ''}"></span></button>${next()}`;
  if (W.at === 'grinder') {
    const range = W.min !== '' && W.max !== '' ? t('de {a} à {b}', { a: W.min, b: W.max }) : '';
    const what = [W.stepless ? t('Sans cran') : t('À crans de {n}', { n: W.step }), range].filter(Boolean).join(', ');
    const own = `<div class="card col"><b>${t('Comment se règle-t-il ?')}</b><div class="chips"><button class="chip ${W.stepless ? '' : 'on'}" data-act="wzstepless" data-v="">${t('À crans')}</button><button class="chip ${W.stepless ? 'on' : ''}" data-act="wzstepless" data-v="1">${t('Sans cran (stepless)')}</button></div>
${W.stepless ? '' : field(t('Taille d’un cran'), 'wz.step', W.step, { wide: true, mode: 'decimal', ph: '1', help: 'grinder' })}<div class="grid2">${field(t('Graduation mini'), 'wz.min', W.min, { mode: 'decimal', ph: '0', help: 'grind_range' })}${field(t('Graduation maxi'), 'wz.max', W.max, { mode: 'decimal', ph: '40' })}</div><span class="sm">${t('Tu peux laisser vide et compléter plus tard dans les réglages.')}</span></div>`;
    const info = !W.grinder ? '' : W.known && !W.custom ? `<div class="note ok">${ic('check')}<span><b>${t('On connaît ce moulin')}</b><br>${E(what)}. ${W.up ? t('Plus le chiffre monte, plus la mouture est grosse.') : t('Plus le chiffre monte, plus la mouture est fine.')}<br><button class="lnk inl" data-act="wzcustom">${t('Le mien est différent')}</button></span></div>` : own;
    return `${head(t('Ton moulin'), t('C’est lui qui change tout dans la tasse.'))}${wizSearch('grinder', t('Moulin'), 'DF54')}${info}${next()}`;
  }
  const F = W.form;
  const read = F.scanned?.length ? `<div class="note ok">${ic('check')}<span>${t('Lu sur l’étiquette : vérifie le nom et le torréfacteur.')}${[F.country, F.region, F.process].some(Boolean) ? `<br>${E([F.country, F.region, F.process].filter(Boolean).join(' · '))}` : ''}</span></div>` : '';
  return `${head(t('Ton premier paquet'), t('Prends l’étiquette en photo, on remplit la fiche pour toi.'))}
${U.reading ? `<div class="note" role="status">${ic('camera')}<span>${t('Lecture de l’étiquette… La première fois, le lecteur se télécharge (14 Mo), puis il reste sur le téléphone.')}</span></div>` : read || (ocr.available() ? `<button class="wphoto" data-act="photosrc" data-v="scanlabel" ${U.busy ? 'disabled' : ''}>${ic('camera')}${t('Photographier l’étiquette')}</button><div class="or"><span>${t('ou à la main')}</span></div>` : '')}
${field(t('Nom du café'), 'c.name', F.name, { wide: true, ph: 'Kayanza' })}
${field(t('Torréfacteur'), 'c.roaster', F.roaster, { wide: true, ph: 'Brûlerie Colibri Bleu' })}
<span class="sm">${t('Origine, arômes et date de torréfaction pourront attendre.')}</span>${next()}`;
}
function wizReady() {
  const W = U.wiz;
  const setup = find('setups', W.setupId);
  const coffee = find('coffees', W.coffeeId);
  const m = methodOf(allMethods().map((x) => x.id).find((id) => W.methods.includes(id)));
  const p = firstParams(coffee, m.id, setup).params;
  const tgt = m.target ? t('en {a} à {b} secondes', { a: m.target[0], b: m.target[1] }) : '';
  const row = (label, value, at) => `<button class="srow" data-act="wzgo" data-v="${at}"><span class="sr-t"><span class="sm">${label}</span><b>${E(value)}</b></span>${ic('right')}</button>`;
  return `<div class="wready"><div class="okc">${ic('check')}</div><h1>${t('Tout est prêt')}</h1></div>
<div class="slist">${row(t('Ton matériel'), [setup?.machine, setup?.grinder_builtin ? '' : setup?.grinder].filter(Boolean).join(' · ') || mName(m), wizSteps(W)[1] === 'coffee' ? 'methods' : wizSteps(W)[1])}${row(t('Ton café'), [coffee?.name, find('roasters', coffee?.roaster_id)?.name].filter(Boolean).join(' · '), 'coffee')}</div>
<div class="card col"><span class="sm">${t('Recette de départ')}</span><b class="big2">${E(headline(m, p) || mName(m))}</b><span class="sm">${E([mName(m), tgt].filter(Boolean).join(', '))}</span>
${setup?.grinder ? `<label class="wgrind"><span class="grow2"><b>${t('Mouture actuelle')}</b><span class="sm">${t('Le chiffre affiché sur ton moulin')}</span></span><input class="gin" type="text" inputmode="decimal" data-in="wz.grind" value="${E(W.grind)}" placeholder="?" aria-label="${t('Mouture actuelle')}"></label>` : ''}</div>
<p class="sm ctr">${nb(t('La première tasse sera peut-être ratée. C’est normal : elle sert à trouver la suivante.'))}</p>
<div class="grow"></div><button class="btn big" data-act="wzdone" data-v="go" ${U.busy ? 'disabled' : ''}>${t('Faire ma première tasse')}</button><button class="lnk" data-act="wzdone">${t('Plus tard, voir mon écran')}</button>`;
}

/* ---------- le matin ---------- */
/* ---------- tablette ---------- */
// Deux mises en page : « wide » en paysage (menu à gauche, deux colonnes), « tall » en portrait. Mêmes seuils que styles.css.
const WIDE = matchMedia('(min-width:960px) and (min-height:500px) and (orientation:landscape)');
const TABLET = matchMedia('(min-width:700px) and (min-height:500px)');
for (const q of [WIDE, TABLET]) q.addEventListener('change', () => U.screen !== 'chrono' && U.screen !== 'loading' && !document.activeElement?.matches?.('input, textarea') && render());
// À côté du matin : les dernières tasses de ce café et, en paysage, les autres paquets ouverts.
function sidePanel(coffee, setup) {
  const cups = D().brews.filter((b) => b.coffee_id === coffee.id && b.setup_id === setup.id).slice(0, 3);
  const others = WIDE.matches ? activeCoffees().filter((c) => c.id !== coffee.id).slice(0, 3) : [];
  const cup = (b) => {
    const p = b.params || {};
    const w = num(p.out) ?? num(p.water);
    const s = num(p.time) ?? num(p.steep);
    const main = w !== null && s !== null ? t('{g} g en {s}', { g: fr(w, 1), s: fmtTime(s) }) : w !== null ? `${fr(w, 1)} g` : s !== null ? fmtTime(s) : mName(methodOf(b.method_id));
    return `<button class="sdrow" data-act="go" data-v="history"><span><span class="sm">${E(dayWord(b.brewed_at))}</span><b>${E(main)}</b>${num(p.grind) !== null ? `<span class="sm">${E(t('mouture {g}', { g: fr(num(p.grind), 2) }))}</span>` : ''}</span>${b.rating ? `<span class="sdst" aria-label="${tn(b.rating, '{n} étoile', '{n} étoiles')}">★ ${b.rating}</span>` : ''}</button>`;
  };
  const box = (title, rows) => (rows ? `<section class="sdbox"><h2>${title}</h2><div>${rows}</div></section>` : '');
  return `<aside class="side">${box(t('Tes dernières tasses'), cups.map(cup).join(''))}${box(t('Changer de café'), others.map((c) => `<button class="sdrow" data-act="usecoffee" data-v="${c.id}"><span><b>${E(c.name)}</b><span class="sm">${packLine(c) || E(find('roasters', c.roaster_id)?.name || '')}</span></span>${ic('right')}</button>`).join(''))}</aside>`;
}
function matin() {
  const d = D();
  const setup = currentSetup();
  // L'essentiel seulement : le poste n'est rappelé que s'il y en a plusieurs.
  const head = `${D().setups.length > 1 && setup ? `<span class="sm mhead">${E(setup.name)}</span>` : ''}${offlineBar()}${sosBanner()}`;
  if (!setup) {
    return `${head}<div class="empty-wrap"><div class="card empty"><b>${t('Décris ton coin café')}</b><span class="sm">${t('Quatre questions courtes et ton premier café est prêt à être lancé.')}</span><button class="btn" data-act="wzstart">${t('C’est parti')}</button></div></div>`;
  }
  const coffee = currentCoffee();
  if (!coffee) {
    return `${head}<div class="empty-wrap"><div class="card empty"><b>${t('Ajoute ton premier paquet')}</b><span class="sm">${t('Son nom et son torréfacteur suffisent pour commencer.')}</span><button class="btn" data-act="newcoffee">${ic('plus')}${t('Ajouter un café')}</button></div></div>`;
  }
  const recs = recipesHere(coffee, setup);
  const r = currentRecipe();
  const roaster = find('roasters', coffee.roaster_id)?.name || '';
  let body;
  if (r) {
    const m = methodOf(r.method_id);
    const tgt = targetOf(r, m);
    const day = U.doseToday ? scaleParams(m, r.params, U.doseToday) : r.params;
    const adj = dayGrind(r, coffee, setup);
    const sub = [num(r.params.grind) !== null ? `${E(grinderName(setup))} <b>${fr(adj ? adj.grind : num(r.params.grind), 2)}</b>${adj ? ` <span class="sm">(${t('recette')} ${fr(num(r.params.grind), 2)})</span>` : ''}` : '', m.clock === 'time' && tgt ? `${t('cible')} <b>${tgt[0]}–${tgt[1]} s</b>` : '', m.clock === 'steep' && r.params.steep ? `${t('infusion')} <b>${fmtTime(r.params.steep)}</b>` : ''].filter(Boolean).join(' · ');
    body = `${recs.length > 1 || true ? `<div class="seg" role="tablist" aria-label="${t('Recette')}">${recs.map((x) => `<button role="tab" class="${x.id === r.id ? 'on' : ''}" data-act="pickrecipe" data-v="${x.id}">${E(tabLabel(x, recs))}</button>`).join('')}<button class="segadd" data-act="newrecipe" aria-label="${t('Nouvelle recette')}">${ic('plus')}</button></div>` : ''}${vagueRow(setup) ? '' : careRow(setup)}
<div class="recipe-big"><button class="big" ${num(r.params.dose) > 0 ? `data-act="sheet" data-v="dose" aria-label="${t('Dose du jour')}"` : `data-act="editrecipe" data-v="${r.id}"`}>${E(headline(m, day) || mName(m))}</button>${drinkLine(m, day) ? `<button class="drk" data-act="editrecipe" data-v="${r.id}">${E(drinkLine(m, day))}</button>` : ''}<button class="sub" data-act="editrecipe" data-v="${r.id}" aria-label="${t('Modifier la recette')}"><span>${sub || E(mName(m))}</span>${ic('edit')}</button>${adj ? `<span class="hint sm">${dayGrindNote(adj)}</span>` : ''}${U.doseToday ? `<button class="chip on" data-act="sheet" data-v="dose">${t('Dose : {g} g', { g: fr(U.doseToday) })} · ${t('aujourd’hui')}</button>` : ''}</div>`;
  } else {
    const methods = setupMethods(setup);
    const mid = U.firstMethod && methods.some((x) => x.id === U.firstMethod) ? U.firstMethod : methods[0].id;
    wantCommunity(coffee, mid, setup);
    const fp = firstParams(coffee, mid, setup);
    body = `${methods.length > 1 ? `<div class="seg" role="tablist" aria-label="${t('Méthode')}">${methods.map((x) => `<button role="tab" class="${x.id === mid ? 'on' : ''}" data-act="firstmethod" data-v="${x.id}">${E(mName(x))}</button>`).join('')}</div>` : ''}
<button class="recipe-big" data-act="newrecipe" data-v="${mid}" aria-label="${t('Modifier la recette')}"><span class="big">${E(headline(methodOf(mid), fp.params) || mName(methodOf(mid)))}</span><span class="sub">${num(fp.params.grind) !== null ? `${E(grinderName(setup))} <b>${fr(num(fp.params.grind), 2)}</b> · ` : ''}${t('Première tasse de ce café ici')}${fp.note ? ' · ' + E(fp.note) : ''} ${ic('edit')}</span></button>
${othersRow(coffee, setup)}`;
  }
  const mid0 = r?.method_id || U.firstMethod || setupMethods(setup)[0].id;
  const pack = packLine(coffee, mid0, r?.params?.dose ?? defaultsOf(mid0).dose);
  const st = stockOf(coffee, r?.params?.dose ?? defaultsOf(mid0).dose);
  const alert = st?.empty ? `<button class="note warn tap" data-act="editcoffee" data-v="${coffee.id}">${t('Le paquet devrait être vide : ouvre la fiche pour noter un nouveau paquet ou le terminer.')}</button>` : st?.low ? `<button class="note warn tap" data-act="editcoffee" data-v="${coffee.id}">${tn(st.cups, 'Paquet bientôt fini : plus que {n} tasse. Pense à en racheter.', 'Paquet bientôt fini : plus que {n} tasses. Pense à en racheter.')}</button>` : '';
  const last = d.brews.find((b) => b.coffee_id === coffee.id && b.setup_id === setup.id);
  const lp = last?.params || {};
  const lastOut = num(lp.out) ?? num(lp.water);
  const lastTime = num(lp.time) ?? num(lp.steep);
  // Poids, temps et mouture de la dernière tasse ; le reste est dans l'historique.
  const lastLine = last ? `${t('{day} :', { day: dayWord(last.brewed_at) })} ${E([lastOut !== null && lastTime !== null ? t('{g} g en {s}', { g: fr(lastOut, 1), s: fmtTime(lastTime) }) : lastOut !== null ? `${fr(lastOut, 1)} g` : lastTime !== null ? fmtTime(lastTime) : '', num(lp.grind) !== null ? t('mouture {g}', { g: fr(num(lp.grind), 2) }) : ''].filter(Boolean).join(' · '))}` : '';
  const side = TABLET.matches ? sidePanel(coffee, setup) : '';
  return `<div class="main">${head}${vagueRow(setup)}
<button class="coffee-pick" data-act="sheet" data-v="coffees"><span class="cname"><b>${E(coffee.name)}</b>${ic('down')}</span>${roaster || pack ? `<span class="sm">${[E(roaster), pack].filter(Boolean).join(' · ')}</span>` : ''}</button>
${alert}
${body}
<div class="grow"></div>
${launchButton()}
<div class="grow"></div>
${side ? '' : lastLine ? `<button class="last" data-act="go" data-v="history">${lastLine}</button>` : '<p class="last">&nbsp;</p>'}</div>${side}`;
}
function doseSheet() {
  const r = currentRecipe();
  const m = methodOf(r?.method_id);
  if (!r || !m) return '';
  const d0 = num(r.params.dose);
  const d = U.doseToday || d0;
  const sc = scaleParams(m, r.params, d);
  const quick = [[t('Recette'), d0], [t('Pour 2 tasses'), d0 * 2], [t('Moitié'), d0 / 2]];
  return `<div class="scrim" data-act="closesheet"></div><div class="sheet" role="dialog" aria-label="${t('Dose du jour')}"><span class="grab"></span><h2>${t('Dose du jour')}</h2>
<p class="sm">${t('Le reste de la recette suit ; la mouture et les temps ne bougent pas.')}</p>
<div class="card step"><span class="lbl">${t('Café')}</span><div class="stepr"><button class="sb" data-act="dosestep" data-v="-1" aria-label="${t('Moins')}">−</button><input class="stv" type="text" inputmode="decimal" data-in="dt.dose" value="${fr(d)}" aria-label="${t('Café')}"><b class="u">g</b><button class="sb" data-act="dosestep" data-v="1" aria-label="${t('Plus')}">+</button></div><span class="lbl">${E([headline(m, sc), drinkLine(m, sc)].filter(Boolean).join(' '))}</span></div>
<div class="chips">${quick.map(([l, v]) => `<button class="chip ${Math.abs(v - d) < 0.01 ? 'on' : ''}" data-act="doseset" data-v="${v}">${E(l)} · ${fr(v)} g</button>`).join('')}</div>
<button class="btn big" data-act="closesheet">${t('Utiliser pour cette tasse')}</button>
${Math.abs(d - d0) > 0.01 ? `<button class="lnk" data-act="dosekeep">${t('Garder {g} g dans la recette', { g: fr(d) })}</button>` : ''}<button class="lnk" data-act="editrecipe" data-v="${r.id}">${t('Modifier la recette')}</button></div>`;
}
// Partage d'une recette : QR code à faire scanner, ou lien à envoyer. Rien d'autre du foyer n'est inclus.
function sharedPayloadOf(r) {
  const coffee = find('coffees', r.coffee_id);
  return sharePayload({ coffee, roaster: find('roasters', coffee?.roaster_id)?.name || '', recipe: r, setup: find('setups', r.setup_id), from: myName() });
}
let qrLoading;
const loadQr = () =>
  window.qrcode
    ? Promise.resolve(window.qrcode)
    : (qrLoading ||= new Promise((ok, ko) => {
        const s = document.createElement('script');
        s.src = 'vendor/qrcode.js';
        s.onload = () => (window.qrcode ? ok(window.qrcode) : ko(new Error(t('Erreur'))));
        s.onerror = ko;
        document.head.appendChild(s);
      }));
function shareSheet() {
  const r = find('recipes', U.form?.id);
  if (!r) return '';
  const link = linkOf(sharedPayloadOf(r));
  loadQr()
    .then((qrcode) => {
      const q = qrcode(0, 'M');
      q.addData(link);
      q.make();
      const box = root.querySelector('#qrbox');
      if (box) box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    })
    .catch(() => {});
  return `<div class="scrim" data-act="closesheet"></div><div class="sheet" role="dialog" aria-label="${t('Partager cette recette')}"><span class="grab"></span><h2>${t('Partager cette recette')}</h2>
<p class="sm">${supa.isWeb() ? t('À scanner avec l’appareil photo d’un téléphone, ou à envoyer : le lien ouvre Coffeegeny dans le navigateur. Seuls le café et la recette sont partagés, avec ton prénom.') : t('À scanner avec l’appareil photo d’un téléphone où Coffeegeny est installé, ou à envoyer. Seuls le café et la recette sont partagés, avec ton prénom.')}</p>
<div id="qrbox" class="qr"><span class="sm">${t('Chargement…')}</span></div>
<button class="btn big" data-act="sharelink">${ic('share')}${t('Envoyer le lien')}</button></div>`;
}
// Recette reçue : aperçu, puis ajout aux cafés du foyer sur le poste actif.
function importScreen() {
  const p = U.importing;
  if (!p) return `${topBack(t('Recette partagée'))}<div class="card empty"><b>${t('Lien illisible')}</b><span class="sm">${t('Vérifie que le lien ou le code a été copié en entier.')}</span></div>`;
  const setup = currentSetup();
  const m = methodOf(p.r.m);
  const params = importParams(p, setup);
  const same = sameGrinder(p, setup);
  return `${topBack(t('Recette partagée'))}
${p.f ? `<p class="sm">${t('Envoyée par {name}', { name: E(p.f) })}</p>` : ''}
<div class="card col"><b class="t1">${E(p.c.name)}</b><span class="sm">${E([p.ro, p.c.country, p.c.region, p.c.process].filter(Boolean).join(' · '))}</span>${p.c.profile ? `<span class="sm">${E(p.c.profile)}</span>` : ''}</div>
<div class="card col"><b>${E(p.r.mn || mName(m))}${p.r.n ? ` · ${E(p.r.n)}` : ''}</b><span class="big2">${E([headline(m, params), drinkLine(m, params)].filter(Boolean).join(' '))}</span><span class="sm">${E(summary(m, params, p.g || ''))}</span>
<span class="sm">${same ? t('Même moulin que toi ({g}) : la mouture est reprise.', { g: E(p.g) }) : p.g ? t('Son moulin ({g}) n’est pas le tien : la mouture sera à trouver.', { g: E(p.g) }) : ''}</span></div>
${setup ? `<button class="btn big" data-act="importdo" ${U.busy ? 'disabled' : ''}>${ic('plus')}${t('Ajouter à mes cafés')}</button><span class="sm">${t('Sur le poste « {name} ».', { name: E(setup.name) })}</span>` : `<span class="sm">${t('Crée d’abord ton poste café.')}</span>`}`;
}
function launchButton() {
  const mode = measureMode();
  // Sur Android, l'appareil photo s'ouvre direct ; on peut aussi reprendre une photo déjà faite. (Sur le web,
  // le téléphone propose de lui-même l'appareil photo ou la photothèque.)
  if (mode === 'photo') return `<button class="launch" data-act="launch" aria-label="${t('Photo de la balance')}">${cupButton('camera')}</button>${ocr.available() ? `<button class="lnk gallery" data-act="launch" data-v="gallery">${ic('image')}${t('Importer une photo de la balance')}</button>` : ''}`;
  if (mode === 'manual') return `<button class="launch" data-act="launch" aria-label="${t('Noter ma tasse')}">${cupButton('edit')}</button>`;
  return `<button class="launch" data-act="launch" aria-label="${t('Lancer')}">${cupButton('play')}</button>`;
}
// Appareil photo ou photothèque, pour l'étiquette et la photo du paquet (Android).
function sourceSheet() {
  const act = U.srcAct;
  return `<div class="scrim" data-act="closesheet"></div><div class="sheet" role="dialog" aria-label="${t('Choisir une photo')}"><span class="grab"></span><h2>${t('Quelle photo ?')}</h2>
<div class="sheet-list"><button class="crow" data-act="${act}" data-v="camera">${ic('camera')}<span class="grow2"><b>${t('Prendre une photo')}</b></span></button><button class="crow" data-act="${act}" data-v="gallery">${ic('image')}<span class="grow2"><b>${t('Choisir dans la photothèque')}</b></span></button></div></div>`;
}
// Petite aide sur les mots de la dégustation, ouverte par le « ? » à côté de chaque critère.
function tasteHelpSheet() {
  return `<div class="scrim" data-act="closesheet"></div><div class="sheet" role="dialog" aria-label="${t('Les mots de la dégustation')}"><span class="grab"></span><h2>${t('Les mots de la dégustation')}</h2>
<p class="sm">${t('De 0 (pas du tout) à 5 (beaucoup). Note ce que tu ressens, sans chercher la bonne réponse : l’appli s’en sert pour te conseiller.')}</p>
<div class="thelp">${TASTE.map(([k, l]) => `<div class="thelp-item ${U.tasteKey === k ? 'on' : ''}" id="thelp-${k}"><b>${t(l)}</b><p>${t(TASTE_HELP[k][0])}</p><p class="sm">${t(TASTE_HELP[k][1])}</p></div>`).join('')}</div>
<button class="btn" data-act="closesheet">${t('Compris')}</button></div>`;
}
// Sources à citer (licences des données reprises dans l'appli).
const credits = () => `<span class="sm credits">${t('Catalogue de matériel : en partie d’après coffee-review.com (licence CC BY 4.0).')}</span>`;
// Explication d'une notion (HELP), avec les notions liées pour continuer à lire.
function helpSheet() {
  const h = HELP[U.helpKey];
  if (!h) return '';
  return `<div class="scrim" data-act="closesheet"></div><div class="sheet" role="dialog" aria-label="${E(t(h.title))}"><span class="grab"></span><h2>${E(t(h.title))}</h2>
<div class="thelp">${h.body.map((p) => `<p>${E(t(p))}</p>`).join('')}</div>
${h.see?.length ? `<span class="sm">${t('Voir aussi')}</span><div class="chips">${h.see.filter((k) => HELP[k]).map((k) => `<button class="chip" data-act="help" data-v="${k}">${E(t(HELP[k].title))}</button>`).join('')}</div>` : ''}
<button class="btn" data-act="closesheet">${t('Compris')}</button></div>`;
}
function dayWord(iso) {
  const when = new Date(iso);
  const day = (x) => x.toDateString();
  const n = new Date();
  const y = new Date();
  y.setDate(n.getDate() - 1);
  if (day(when) === day(n)) return t('Aujourd’hui');
  if (day(when) === day(y)) return t('Hier');
  return when.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
}

/* ---------- chrono au bruit de la pompe : réglage et enregistrement ---------- */
function pumpCard(setup) {
  const ref = pumpRef(setup.id, D().pumps);
  const head = `<b class="pumph">${ic('mic')}${t('Chrono auto au bruit de la pompe')}</b>`;
  if (!ref) return `<div class="pumpc">${head}<span class="sm">${t('Pour l’espresso : le chrono démarre quand la pompe se met en route et s’arrête quand elle s’arrête. Enregistre d’abord le bruit de ta machine ({name}), une fois.', { name: E(setup.name) })}</span><button class="chip" data-act="pumprec">${ic('mic')}${t('Enregistrer ma pompe')}</button></div>`;
  const when = new Date(ref.at).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  return `<div class="pumpc">${head}<label class="chk"><input type="checkbox" data-in="x.pumpauto" ${pumpAutoOn() ? 'checked' : ''}> ${t('Démarrer et arrêter le chrono tout seul')}</label>${micAsks() ? `<span class="sm">${t('L’iPhone et l’iPad redemandent l’accès au micro à chaque tasse, l’appli ne peut pas l’éviter. Sans cette option, le chrono démarre dès que tu touches Lancer.')}</span>` : ''}<span class="sm">${ref.borrowed ? t('Pompe de {name} enregistrée sur un autre appareil le {d}. Si le chrono la rate, réenregistre-la ici.', { name: E(setup.name), d: when }) : t('Pompe de {name} enregistrée le {d}.', { name: E(setup.name), d: when })}</span><div class="chips"><button class="chip" data-act="pumprec">${t('Réenregistrer')}</button><button class="chip" data-act="pumpforget">${t('Oublier')}</button></div></div>`;
}
function pumpSheet() {
  const P = U.pumpRec || { phase: 'intro' };
  const bar = (x) => `<div class="pbar"><i id="pumpbar" style="width:${Math.round((x || 0) * 100)}%"></i></div>`;
  const body = {
    intro: `<ol class="sm pumpsteps"><li>${t('Pose ton appareil près de la machine, là où il sera pendant tes cafés.')}</li><li>${t('3 secondes de calme : machine allumée, pompe arrêtée.')}</li><li>${t('Puis lance la pompe (avec le porte-filtre ou à vide) : j’écoute 3 secondes.')}</li></ol><span class="sm">${t('Le son est analysé sur ton appareil et n’est pas enregistré : seule une empreinte de la pompe, quelques nombres, est gardée sur ton compte.')}</span><button class="btn big" data-act="pumpgo">${ic('mic')}${t('Commencer')}</button>`,
    calm: `<b class="pumpbig">${t('Calme… ne lance pas encore la pompe')}</b>${bar(P.p)}`,
    wait: `<b class="pumpbig go">${t('Lance la pompe maintenant')}</b><span class="sm">${t('J’attends de l’entendre.')}</span>`,
    pump: `<b class="pumpbig">${t('J’écoute ta pompe…')}</b>${bar(P.p)}`,
    done: `<b class="pumpbig ok">${ic('check')}${t('Pompe enregistrée')}</b>${P.weak ? `<span class="sm warn">${t('Le bruit de la pompe se distingue mal du calme : rapproche le téléphone et réenregistre si le chrono rate des départs.')}</span>` : ''}<span class="sm">${t('Test : arrête et relance la pompe, l’indicateur doit suivre.')}</span><div class="pumplive" id="pumplive">${t('Pompe arrêtée')}</div><button class="btn big" data-act="pumpdone">${t('Terminé')}</button>`,
    error: `<span class="sm warn">${E(P.error || '')}</span><button class="btn big" data-act="pumpgo">${t('Réessayer')}</button>`,
  }[P.phase];
  return `<div class="scrim" data-act="pumpdone"></div><div class="sheet" role="dialog" aria-label="${t('Enregistrer ma pompe')}"><span class="grab"></span><h2>${t('Enregistrer ma pompe')}</h2>${body}</div>`;
}

/* ---------- chrono ---------- */
function chrono() {
  const R = U.run;
  const m = methodOf(R.methodId);
  const tgt = R.target;
  const s = elapsed();
  const max = clockMax(R);
  const pct = Math.min(100, (s / max) * 100);
  const band = tgt ? `<i class="band" style="left:${(tgt[0] / max) * 100}%;width:${((tgt[1] - tgt[0]) / max) * 100}%"></i>` : '';
  const marks = (R.steps || []).filter((x) => x.at > 0).map((x) => `<i class="mark" style="left:${Math.min(100, (x.at / max) * 100)}%"></i>`).join('');
  const big = clockText(m, elapsedT());
  const waiting = R.pump && !R.started;
  const pumpLine = R.pump ? `<span class="pumpwait ${waiting ? 'on' : ''}">${ic('mic')}${waiting ? t('En attente de la pompe… lance ton café') : t('Arrêt automatique quand la pompe s’arrête')}</span>` : '';
  return `<div class="chrono"><div class="ch-l"><span class="sm2">${E(find('coffees', R.coffeeId)?.name || '')} · ${E(drinkName(m, R.params) || mName(m))} · ${E(headline(m, R.params))}</span>
${R.steps?.length ? stepPanel(R, s) : '<div class="grow"></div>'}<b id="secs" class="secs ${R.steps?.length ? 'small' : ''}">${big}</b><span class="sm2">${t(s < 100 || m.clock === 'time' ? 'secondes' : 'minutes')}</span>
<div class="bar"><i id="barfill" class="fill" style="width:${pct}%"></i>${band}${marks}</div>
<div class="barl"><span>0</span><span>${tgt ? `${t('cible')} ${tgt[0]}–${tgt[1]} s` : R.params.steep ? `${t('infusion')} ${fmtTime(R.params.steep)}` : ''}</span><span>${fmtTime(Math.round(max))}</span></div>
${pumpLine}</div><div class="grow"></div><div class="ch-r">${waiting ? `<button class="stop go" data-act="manualstart">${ic('play')}<span>${t('À la main')}</span></button>` : `<button class="stop" data-act="stop">${ic('stop')}<span>${t('Stop')}</span></button>`}<button class="lnk light" data-act="cancelrun">${t('Annuler')}</button></div></div>`;
}
// Durée affichée par la barre : la cible de temps, l'infusion, ou la dernière étape.
function clockMax(R) {
  const last = R.steps?.length ? R.steps[R.steps.length - 1].at : 0;
  if (R.target) return Math.max(R.target[1] * 1.5, 10, last + 10);
  return Math.max(60, (R.params.steep || 240) * 1.25, last * 1.15);
}
// Étape en cours, en très gros, et la suivante avec son compte à rebours.
function stepPanel(R, s) {
  const st = stepAt(R.steps, s);
  const cur = st.current;
  return `<div class="steps" id="steps"><span class="sm2">${st.index >= 0 ? t('Étape {i} sur {n}', { i: st.index + 1, n: R.steps.length }) : t('Prêt')}</span>
<b class="step-now">${E(cur ? stepLabel(cur) : stepLabel(R.steps[0]))}</b>
${st.next ? `<span class="step-next">${t('Dans {s} :', { s: fmtTime(st.inSecs) })} ${E(stepLabel(st.next))}</span>` : `<span class="step-next">${t('Dernière étape : touche Stop quand c’est fini.')}</span>`}</div>`;
}
const elapsed = () => (U.run?.started ? Math.floor((Date.now() - U.run.started) / 1000) : Math.floor(U.run?.elapsed || 0));
// Temps au dixième de seconde (tous les téléphones mesurent le temps à la milliseconde près ; au-delà du dixième,
// le temps de réaction du doigt et la cadence de l'écoute de la pompe, 50 ms, rendent les centièmes illusoires).
const elapsedT = () => (U.run?.started ? Math.floor((Date.now() - U.run.started) / 100) / 10 : U.run?.elapsed || 0);
// Affichage du grand chrono : dixièmes pour un temps d'écoulement, minutes:secondes pour une infusion longue.
const decSep = () => (1.5).toLocaleString(locale()).charAt(1);
const clockText = (m, x) => {
  const d = Math.round(x * 10);
  const n = Math.floor(d / 10);
  if (m.clock === 'time') return n < 100 ? `${n}<small>${decSep()}${d % 10}</small>` : fmtTime(n);
  return n < 100 ? String(n) : fmtTime(n);
};
function startClock(at = Date.now()) {
  U.run.started = at;
  clearInterval(tick);
  tick = setInterval(() => {
    const el = root.querySelector('#secs');
    if (!el) return stopClock();
    const s = elapsed();
    const m = methodOf(U.run.methodId);
    el.innerHTML = clockText(m, elapsedT());
    const R = U.run;
    const f = root.querySelector('#barfill');
    if (f) f.style.width = Math.min(100, (s / clockMax(R)) * 100) + '%';
    if (R.steps?.length) {
      const st = stepAt(R.steps, s);
      // Nouvelle étape : signal (plus long pour la dernière), puis on redessine le panneau.
      if (st.index > (R.fired ?? -1)) {
        if (st.index > 0 || R.fired !== undefined) beep(st.index === R.steps.length - 1);
        R.fired = st.index;
      }
      const p = root.querySelector('#steps');
      if (p) p.outerHTML = stepPanel(R, s);
    }
  }, 50);
  // Écran verrouillé ou autre appli : les étapes à venir arrivent en notification.
  const R0 = U.run;
  if (R0.steps?.length) {
    const coffee = find('coffees', R0.coffeeId)?.name || 'Coffeegeny';
    scheduleSteps(R0.steps.filter((x) => x.at >= 3).map((x) => ({ at: R0.started + x.at * 1000, title: stepLabel(x), body: coffee })));
  }
  syncAwake();
}
// Chrono au bruit de la pompe : on écoute dès l'écran du chrono ; la pompe démarre → le chrono part (à l'instant
// où elle a démarré), elle s'arrête → le chrono s'arrête et on passe au résultat. Une purge trop courte est oubliée.
async function startPump(ref) {
  stopPump();
  const R = U.run;
  const det = pumpDetector(ref, { preinfMs: (num(R.params.preinf) || 0) * 1000 });
  try {
    pumpOff = await listen((frame, now) => {
      if (U.run !== R || U.screen !== 'chrono') return stopPump();
      const ev = det.push(frame, now);
      if (!ev) return;
      if (ev.type === 'start') {
        startClock(ev.at);
        render();
      } else if (ev.type === 'cancel') {
        stopClock();
        R.elapsed = 0;
        R.fired = undefined;
        render();
      } else if (ev.type === 'stop') {
        const started = R.started;
        stopPump();
        stopClock();
        R.elapsed = Math.max(0, Math.round((ev.at - started) / 100) / 10);
        R.params[methodOf(R.methodId).clock] = R.elapsed;
        R.autoStopped = true;
        beep(true);
        U.screen = 'result';
        render();
      }
    });
  } catch (e) {
    R.pump = false;
    flash(t('Micro indisponible : démarre le chrono à la main.'));
    render();
  }
}
function stopPump() {
  pumpOff?.();
  pumpOff = null;
}
function stopClock() {
  if (tick) cancelSteps();
  clearInterval(tick);
  tick = null;
  if (U.run?.started) {
    U.run.elapsed = elapsedT();
    U.run.started = 0;
  }
  syncAwake();
}

/* ---------- résultat ---------- */
// Réfractomètre : TDS saisi en fin de tasse, extraction calculée en direct (voir onInput).
function tdsBlock(R, m) {
  const x = extraction(m, { ...cleanParams(m, R.params), tds: num(R.params.tds) });
  const [lo, hi] = tdsRange(m);
  return `<div class="grid2"><label class="fld"><span>TDS${helpBtn('tds', 'TDS')}</span><span class="fv"><input type="text" inputmode="decimal" data-in="rp.tds" value="${E(R.params.tds ?? '')}" placeholder="${fr(lo, 2)}–${fr(hi, 2)}"><i>%</i></span></label><div class="cost"><span class="sm">${t('Extraction')}</span><b id="eyv" class="${x ? `ey-${x.status}` : ''}">${x ? `${x.estimated ? '≈ ' : ''}${fr(x.ey, 1)} %` : '–'}</b></div></div>
<span class="sm">${t('Repère : {lo}–{hi} % d’extraction.', { lo: EY_RANGE[0], hi: EY_RANGE[1] })}${x?.estimated ? ` ${t('Boisson estimée : l’eau moins 2 g par gramme de café.')}` : ''}</span>`;
}
// Arômes : une ligne sur la page, et la grande roue en plein écran.
function flavorPicker(R) {
  return `<div class="sec">${t('Arômes')}<span class="sm">${t('facultatif')}</span></div>
<button class="card flrow" data-act="openwheel"><span class="flw" aria-hidden="true"></span><span class="grow2"><b>${E(flavorLine(R.flavors)) || nb(t('Qu’est-ce que tu reconnais ?'))}</b><span class="sm">${R.flavors?.length ? t('Toucher pour changer') : t('Fruité, floral, chocolaté…')}</span></span>${ic('right')}</button>`;
}
// Le dernier arôme choisi en premier, sur une seule ligne : la roue garde toujours la même place.
function wheelSheet() {
  const sel = U.run?.flavors || [];
  const again = U.wh.on; // déjà ouverte : pas d'animation à chaque choix
  U.wh.on = true;
  return `<div class="scrim" data-act="closesheet"></div><div class="sheet wh ${again ? 'again' : ''}" role="dialog" aria-label="${t('Arômes')}"><h2>${t('Qu’est-ce que tu reconnais ?')}</h2>
<div class="wh-c">${sel.length ? [...sel].reverse().map((id) => `<button class="chip" style="background:${noteOf(id).color};border-color:transparent;color:${inkOn(noteOf(id).color)}" data-act="flavor" data-v="${id}" aria-label="${t('Effacer {x}', { x: noteName(id) })}">${E(noteName(id))}${ic('x')}</button>`).join('') : `<span class="sm">${t('Fais tourner la roue, touche un arôme.')}</span>`}</div>
${wheelHtml(sel, E)}
<div class="wh-b"><button class="btn sec" data-act="wheelturn" data-v="-1" aria-label="${t('Famille précédente')}">${ic('up')}</button><button class="btn" data-act="closesheet">${t('C’est bon')}${sel.length ? ` · ${sel.length}` : ''}</button><button class="btn sec" data-act="wheelturn" data-v="1" aria-label="${t('Famille suivante')}">${ic('down')}</button></div></div>`;
}
// Poste de la tasse affichée : celui de l'époque quand on modifie une tasse de l'historique.
const runSetup = () => find('setups', U.run?.setupId) || currentSetup();
function result() {
  const R = U.run;
  const m = methodOf(R.methodId);
  const setup = runSetup();
  const tiles = [];
  if (m.clock) tiles.push(stepper(t(m.clock === 'time' ? 'Temps' : 'Infusion'), m.clock, fmtTime(R.params[m.clock] ?? 0), '', m.clock));
  if (m.ratio === 'out') tiles.push(stepper(t('En tasse'), 'out', fr(num(R.params.out) ?? 0), t('grammes'), 'out'));
  if (m.fields.includes('grind')) {
    // Mouture déjà connue : + / − d'un cran ; première tasse : on la saisit.
    tiles.push(num(R.params.grind) !== null ? stepper(grinderName(setup), 'grind', fr(num(R.params.grind), 2), t('mouture'), 'grind') : `<label class="card step"><span class="lbl">${E(grinderName(setup))}</span><input class="gin" type="text" inputmode="decimal" data-in="rp.grind" placeholder="${t('réglage')}" aria-label="${t('Mouture utilisée')}"><span class="lbl">${t('mouture utilisée')}</span></label>`);
  }
  // Le lait (ou le tonic) couvre le café : une question suffit, sauf si le café a été goûté avant.
  const kind = kindOf(R.params);
  const milky = isMilky(R.params);
  if (milky) tiles.push(stepper(kind === 'milk' ? t('Lait') : t('Tonic'), kind, fr(num(R.params[kind])), t('grammes')));
  const full = !milky || (R.full ?? (Object.keys(R.taste).length > 0 || R.flavors?.length > 0));
  const mix = num(R.params.mix);
  const tgt = R.target;
  const secs = num(R.params[m.clock]);
  const tnote = m.clock === 'time' && tgt && secs !== null ? (secs < tgt[0] ? 'fast' : secs > tgt[1] ? 'slow' : 'ok') : '';
  const readNote = R.scanned
    ? R.scanned.length
      ? `<div class="note ok">${ic('check')}<span>${t('Lu sur la balance : vérifie les valeurs en vert.')}</span></div>`
      : `<div class="note">${t('Rien de lisible sur la photo : corrige à la main, ou')} <button class="lnk inl" data-act="rescan">${t('reprends la photo')}</button>${ocr.available() ? ` ${t('ou')} <button class="lnk inl" data-act="rescan" data-v="gallery">${t('importe-en une')}</button>` : ''}.</div>`
    : '';
  const edited = R.editId ? find('brews', R.editId) : null;
  return `${topBack(edited ? t('Modifier la tasse') : t('C’était comment ?'), R.scanned ? `<button class="ib" data-act="rescan" aria-label="${t('Reprendre la photo de la balance')}">${ic('camera')}</button>` : '')}
${edited ? `<p class="sm ctr">${E([find('coffees', edited.coffee_id)?.name, mName(m), dayWord(edited.brewed_at)].filter(Boolean).join(' · '))}</p>` : ''}
${readNote}
${R.pumpMiss ? `<button class="note warn tap" data-act="pumprec">${t('La pompe n’a pas été reconnue sur cet appareil : touche ici pour l’enregistrer.')}</button>` : ''}
<div class="rs ${full ? '' : 'one'}"><div class="rs-a"><div class="tiles t${tiles.length}">${tiles.join('')}</div>
${tnote ? `<div class="tnote ${tnote === 'ok' ? 'ok' : 'warn'}">${fmtTime(secs)} · ${t({ fast: 'trop rapide', slow: 'trop lent', ok: 'dans la cible' }[tnote])} (${tgt[0]}–${tgt[1]} s)</div>` : ''}
${setup?.refractometer ? tdsBlock(R, m) : ''}
${milky ? `<div class="sec">${kind === 'milk' ? t('Le café, dans le lait') : t('Le café, dans le tonic')}<span class="sm">${t('facultatif')}</span></div>
<div class="mix" role="radiogroup" aria-label="${t('Le café, dans la tasse')}">${[[-1, t('Trop discret')], [0, t('Juste bien')], [1, t('Trop fort')]].map(([v, l]) => `<button class="${mix === v ? 'on' : ''}" data-act="mix" data-v="${v}" role="radio" aria-checked="${mix === v}"><i class="m${v + 1}"></i>${l}</button>`).join('')}</div>
<button class="card flrow" data-act="tastefull" aria-expanded="${full}"><span class="grow2"><b>${t('J’ai goûté le café avant')}</b><span class="sm">${t('Pour noter acidité, amertume, arômes…')}</span></span>${ic(full ? 'up' : 'down')}</button>` : ''}
</div>${full ? `<div class="rs-b"><div class="sec">${t('Dégustation')}<span class="sm">${t('facultatif')}</span></div>
${TASTE.map(([k, lf]) => {
  const l = t(lf);
  const v = R.taste[k];
  const set = v !== undefined && v !== null;
  return `<div class="taste ${set ? '' : 'unset'}" data-k="${k}"><div class="line"><b>${l}<button class="qhelp" data-act="tastehelp" data-v="${k}" aria-label="${t('C’est quoi, {x} ?', { x: l.toLowerCase() })}">?</button></b><span class="tv">${set ? `<span class="val">${v} / 5</span><button class="ib x" data-act="tclear" data-v="${k}" aria-label="${t('Effacer {x}', { x: l })}">${ic('x')}</button>` : `<span class="sm">${t('non noté')}</span>`}</span></div><input type="range" min="0" max="5" step="1" value="${set ? v : 0}" data-in="t.${k}" aria-label="${l}"></div>`;
}).join('')}</div>` : ''}<div class="rs-c">${full ? flavorPicker(R) : ''}
<div class="sec">${t('Note globale')}<span class="sm">${t('facultatif')}</span></div>
<div class="stars" role="radiogroup" aria-label="${t('Note globale')}">${[1, 2, 3, 4, 5].map((n) => `<button class="star ${(R.rating || 0) >= n ? 'on' : ''}" data-act="rate" data-v="${n}" role="radio" aria-checked="${R.rating === n}" aria-label="${tn(n, '{n} étoile', '{n} étoiles')}">★</button>`).join('')}</div>
${U.more ? `<label class="fld wide"><span>${t('Note')}</span><textarea rows="2" data-in="r.notes" placeholder="${t('Fruits à noyau bien présents…')}">${E(R.notes)}</textarea></label>` : `<button class="lnk" data-act="more">${t('Ajouter une note')}</button>`}
<button class="btn big" data-act="savebrew" ${U.busy ? 'disabled' : ''}>${ic('check')}${t('Enregistrer')}</button></div></div>`;
}

/* ---------- prochaine tasse : visuel du réglage à faire ---------- */
// Règle zoomée autour des deux valeurs : à gauche « fin » (ou « plus serré »), à droite « gros » (ou « plus allongé »).
// pos(v) place une valeur sur la règle (0 à 1) ; les deux repères sont reliés par une flèche.
function nextRuler(cur, nxt, pos, lo, hi, ends, ticks) {
  const pc = (x) => `${(Math.min(1, Math.max(0, x)) * 100).toFixed(1)}%`;
  const a = pos(cur);
  const b = pos(nxt);
  const tk = ticks.map((x) => `<i style="left:${pc(x)}"></i>`).join('');
  return `<div class="nxr" aria-hidden="true"><div class="nxr-track">${tk}<span class="nxr-move ${b < a ? 'left' : 'right'}" style="left:${pc(Math.min(a, b))};width:${pc(Math.abs(b - a))}"></span><span class="nxr-dot cur" style="left:${pc(a)}"></span><span class="nxr-dot nxt" style="left:${pc(b)}"></span></div><div class="nxr-ends"><span>${ends[0]}${lo !== '' ? ` · ${lo}` : ''}</span><span>${hi !== '' ? `${hi} · ` : ''}${ends[1]}</span></div></div>`;
}
function nextVisual(advice, brew, m, setup) {
  if (advice.kind === 'grind' && advice.grind !== null) {
    const cur = num(brew.params?.grind);
    if (cur === null) return '';
    const sc = grindScale(setup);
    const c = (v) => (sc.up ? v : -v);
    const d = Math.abs(advice.grind - cur);
    const half = Math.max(d * 2.2, sc.unit * 3);
    const mid = (c(cur) + c(advice.grind)) / 2;
    let lo = mid - half;
    let hi = mid + half;
    if (sc.min !== null) {
      const [a, b] = [c(sc.min), c(sc.max)].sort((x, y) => x - y);
      if (lo < a) [lo, hi] = [a, Math.min(b, a + 2 * half)];
      if (hi > b) [lo, hi] = [Math.max(a, b - 2 * half), b];
    }
    const pos = (v) => (c(v) - lo) / (hi - lo);
    const ticks = [];
    const step = sc.stepless ? (2 * half > 6 ? 1 : 0.5) : sc.res;
    for (let x = Math.ceil(lo / step) * step; x <= hi + 1e-9 && ticks.length < 40; x += step) ticks.push((x - lo) / (hi - lo));
    const shown = (x) => fr(Math.round((sc.up ? x : -x) * 10) / 10, 1);
    const n = Math.round(d / sc.res);
    const amount = sc.stepless ? fr(d, 2) : tn(n, '{n} cran', '{n} crans');
    const way = advice.dir === 'coarser' ? t('plus gros') : t('plus fin');
    return `<div class="nxv"><div class="nxv-row"><div class="nxv-v"><span class="sm">${t('Cette tasse')}</span><b>${fr(cur, 2)}</b></div><div class="nxv-arrow"><span>${E(amount)}</span>${ic('right')}<span>${E(way)}</span></div><div class="nxv-v nxt"><span class="sm">${t('Prochaine')}</span><b>${fr(advice.grind, 2)}</b></div></div>${nextRuler(cur, advice.grind, pos, shown(lo), shown(hi), [t('Fin'), t('Gros')], ticks)}<p class="sm nxv-g">${E(grinderName(setup))}</p></div>`;
  }
  if (advice.kind === 'add') return `<div class="nxv"><div class="nxv-row"><div class="nxv-v"><span class="sm">${t('Cette tasse')}</span><b>${fr(advice.was, 1)} g</b></div><div class="nxv-arrow">${ic('right')}</div><div class="nxv-v nxt"><span class="sm">${t('Prochaine')}</span><b>${fr(advice.change.value, 1)} g</b></div></div></div>`;
  if (advice.kind === 'ratio') {
    const cur = ratioOf(m, brew.params);
    if (cur === null) return '';
    const half = Math.max(Math.abs(advice.ratio - cur) * 2.2, 0.5);
    const mid = (cur + advice.ratio) / 2;
    const lo = Math.max(0.5, mid - half);
    const hi = lo + 2 * half;
    const pos = (v) => (v - lo) / (hi - lo);
    const ticks = [];
    const step = 2 * half > 4 ? 1 : 0.25;
    for (let x = Math.ceil(lo / step) * step; x <= hi + 1e-9 && ticks.length < 40; x += step) ticks.push((x - lo) / (hi - lo));
    const key = advice.change?.key;
    const was = key ? num(brew.params?.[key]) : null;
    const gram = (v) => (key === 'out' ? t('{g} g en tasse', { g: fr(v, 0) }) : t('{g} g d’eau', { g: fr(v, 0) }));
    return `<div class="nxv"><div class="nxv-row"><div class="nxv-v"><span class="sm">${t('Cette tasse')}</span><b>${fmtRatio(cur)}</b>${was !== null ? `<span class="sm">${E(gram(was))}</span>` : ''}</div><div class="nxv-arrow"><span>${E(advice.ratio > cur ? t('plus allongé') : t('plus serré'))}</span>${ic('right')}</div><div class="nxv-v nxt"><span class="sm">${t('Prochaine')}</span><b>1:${fr(advice.ratio, 2)}</b>${key ? `<span class="sm">${E(gram(advice.change.value))}</span>` : ''}</div></div>${nextRuler(cur, advice.ratio, pos, '', '', [t('Plus serré'), t('Plus allongé')], ticks)}</div>`;
  }
  return '';
}

function done() {
  const { brew, recipe, advice } = U.done;
  const m = methodOf(brew.method_id);
  const setup = currentSetup();
  const line = [drinkName(m, brew.params), stars(brew.rating), summary(m, brew.params, grinderName(setup)), extractionLine(m, brew.params), tasteLine(brew.taste), flavorLine(brew.flavors)].filter(Boolean).join(' · ');
  const g = num(recipe.params.grind);
  const before = tasteAverage(D().brews.filter((b) => b.coffee_id === brew.coffee_id && b.id !== brew.id));
  const web = ratedCount(brew.taste) >= 3 ? `<div class="card radarc">${radar([...(before.n ? [{ values: before.values, cls: 'avg' }] : []), { values: brew.taste, cls: 'cur' }])}<div class="legend"><span class="cur">${t('Cette tasse')}</span>${before.n ? `<span class="avg">${tn(before.n, 'Moyenne de la précédente', 'Moyenne des {n} précédentes')}</span>` : ''}</div></div>` : '';
  const cost = num(brew.params?.cost);
  const mg = brewCaffeine(brew, find('coffees', brew.coffee_id));
  const extra = [cost !== null ? t('{c} la tasse', { c: money(cost) }) : '', mg ? t('≈ {mg} mg de caféine', { mg }) : ''].filter(Boolean).join(' · ');
  return `<div class="donep"><div class="okc">${ic('check')}</div><h1>${t('Bonne dégustation')}</h1><p class="sm">${E(line)}</p>${extra ? `<p class="sm">${E(extra)}</p>` : ''}
${brew.rating >= 4 ? `<button class="chip" data-act="sharecafe" data-v="${brew.id}">${ic('share')}${t('Partager ce café')}</button>` : `<button class="chip" data-act="sharecup" data-v="${brew.id}">${ic('share')}${t('Partager cette tasse')}</button>`}
${web}
${advice.kind ? `<div class="card adv"><span class="over">${t('Prochaine tasse')}${helpBtn('advice')}</span><b>${E(advice.title)}</b>${nextVisual(advice, brew, m, setup)}<span class="sm">${E(advice.text)}</span></div>` : `<div class="card adv"><span class="over">${t('Prochaine tasse')}${helpBtn('advice')}</span><b>${E(advice.text)}</b>${recipe.status !== 'ok' ? `<span class="sm">${t('Si la tasse te plaît, valide la recette : elle sera proposée en premier.')}</span>` : ''}</div>`}
${sosRow(brew, recipe, m)}${publishRow(brew)}
<div class="grow"></div>
${advice.kind === 'grind' && advice.grind !== null ? `<button class="btn big" data-act="applyadv">${t('Retenir {g} pour la prochaine tasse', { g: fr(advice.grind, 2) })}</button><button class="lnk" data-act="finish">${t('Garder {g}', { g: fr(g, 2) })}</button>` : advice.kind === 'add' ? `<button class="btn big" data-act="applyadv">${t('Retenir {x}', { x: drinkNote(m, { [advice.change.key]: advice.change.value }) })}</button><button class="lnk" data-act="finish">${t('Garder {g}', { g: `${fr(advice.was, 1)} g` })}</button>` : advice.kind === 'ratio' ? `<button class="btn big" data-act="applyadv">${t('Retenir {r} pour la prochaine tasse', { r: `1:${fr(advice.ratio, 2)}` })}</button><button class="lnk" data-act="finish">${t('Garder {r}', { r: fmtRatio(ratioOf(m, recipe.params)) })}</button>` : recipe.status !== 'ok' ? `<button class="btn big" data-act="validate">${ic('check')}${t('Valider la recette')}</button><button class="lnk" data-act="finish">${t('Plus tard')}</button>` : `<button class="btn big" data-act="finish">${t('Terminer')}</button>`}</div>`;
}

/* ---------- choix du café (panneau du bas) ---------- */
// « ★ 4,2 » : note moyenne des tasses du café (rien tant qu'aucune n'est notée).
const avgStars = (c) => {
  const r = ratingAverage(D().brews.filter((b) => b.coffee_id === c.id));
  return r.n ? `★ ${fr(r.avg, 1)}` : '';
};
const coffeeSearch = () => `<label class="search">${ic('search')}<input type="search" data-in="cq.q" value="${E(U.cq)}" placeholder="${t('Nom, torréfacteur, pays…')}" aria-label="${t('Rechercher un café')}" autocomplete="off"></label>`;
function coffeesSheet() {
  const cur = currentCoffee();
  return `<div class="scrim" data-act="closesheet"></div><div class="sheet" role="dialog" aria-label="${t('Choisir le café')}"><span class="grab"></span><h2>${t('Quel café ce matin ?')}</h2>
${activeCoffees().length > 6 ? coffeeSearch() : ''}
<div class="sheet-list">${activeCoffees()
    .filter((c) => !U.cq.trim() || searchCoffees(D(), U.cq).includes(c))
    .map((c) => `<button class="crow ${c.id === cur?.id ? 'on' : ''}" data-act="pickcoffee" data-v="${c.id}"><span class="grow2"><b>${E(c.name)}</b><span class="sm">${[E(find('roasters', c.roaster_id)?.name || ''), E(avgStars(c)), packLine(c)].filter(Boolean).join(' · ')}</span></span>${c.id === cur?.id ? ic('check') : ''}</button>`)
    .join('')}</div>
${ocr.available() ? `<button class="crow dash" data-act="photosrc" data-v="scanphoto">${ic('camera')}${t('Photographier un nouveau paquet')}</button>` : ''}<button class="crow dash" data-act="newcoffee">${ic('plus')}${t('Nouveau paquet')}</button>
${cur ? `<button class="lnk" data-act="editcoffee" data-v="${cur.id}">${t('Fiche de {name}', { name: E(cur.name) })}</button>` : ''}</div>`;
}

/* ---------- mes cafés ---------- */
// Les paquets ouverts : fraîcheur, ce qu'il en reste, et le café en cours. Toucher un paquet en fait le café en cours,
// le crayon ouvre sa fiche. Les cafés terminés sont repliés en dessous.
function cafesScreen() {
  const d = D();
  const cur = currentCoffee();
  const found = searchCoffees(d, U.cq);
  const byName = (a, b) => a.name.localeCompare(b.name);
  const open = found.filter((c) => c.status !== 'done').sort((a, b) => (b.id === cur?.id) - (a.id === cur?.id) || byName(a, b));
  const old = found.filter((c) => c.status === 'done').sort(byName);
  const edit = (c) => `<button class="ib x" data-act="editcoffee" data-v="${c.id}" aria-label="${t('Modifier {name}', { name: E(c.name) })}">${ic('edit')}</button>`;
  const sub = (c) => E([find('roasters', c.roaster_id)?.name, avgStars(c)].filter(Boolean).join(' · '));
  const card = (c) => {
    const on = c.id === cur?.id;
    const u = usualOf(c);
    const f = freshOf(c, u.methodId);
    const st = stockOf(c, u.dose);
    const full = Math.max(num(c.bag_weight) || 0, st?.left || 0);
    const pct = st && full ? Math.round((Math.max(0, st.left) / full) * 100) : null;
    return `<div class="bagc ${on ? 'on' : ''}"><button class="bagc-m" data-act="usecoffee" data-v="${c.id}" ${on ? 'aria-current="true"' : ''}><b>${E(c.name)}</b>${sub(c) ? `<span class="sm">${sub(c)}</span>` : ''}${f ? `<span class="fr ${f.phase}">${E(freshLine(f))}</span>` : ''}${pct !== null ? `<span class="bagbar ${st.low ? 'low' : ''}"><i style="width:${pct}%"></i></span>` : ''}${st ? `<span class="sm">${st.empty ? t('paquet vide ?') : tn(st.cups, 'reste ~{g} g · {n} tasse', 'reste ~{g} g · {n} tasses', { g: fr(st.left, 0) })}</span>` : ''}</button><span class="bagc-r">${on ? `<span class="ontag">${t('En cours')}</span>` : ''}${edit(c)}</span></div>`;
  };
  const showOld = old.length && (U.oldCoffees || U.cq.trim());
  return `${topMain(t('Mes cafés'))}
<div class="bagadd"><button class="btn" data-act="photosrc" data-v="scanphoto" ${U.busy ? 'disabled' : ''}>${ic('camera')}${t('Photographier un paquet')}</button><button class="ib" data-act="newcoffee" aria-label="${t('Ajouter à la main')}">${ic('plus')}</button></div>
${d.coffees.length > 6 ? coffeeSearch() : ''}
${open.length ? `<div class="duo">${open.map(card).join('')}</div>` : (U.cq.trim() ? '' : `<div class="card empty"><b>${t('Pas de paquet ouvert')}</b><span class="sm">${t('Prends une étiquette en photo : la fiche se remplit toute seule.')}</span></div>`)}
${U.cq.trim() && !found.length ? `<p class="sm ctr">${t('Aucun café.')}</p>` : ''}
${old.length && !U.cq.trim() ? `<button class="chip bagold" data-act="oldcoffees" aria-expanded="${!!U.oldCoffees}">${tn(old.length, '{n} café terminé', '{n} cafés terminés')}</button>` : ''}
${showOld ? `<div class="slist">${old.map((c) => `<button class="srow" data-act="editcoffee" data-v="${c.id}"><span class="sr-t"><b>${E(c.name)}</b><span class="sm">${sub(c) || t('terminé')}</span></span>${ic('right')}</button>`).join('')}</div>` : ''}`;
}

/* ---------- le comptoir ---------- */
const freshCpt = () => ({ me: undefined, published: new Set(), admin: false, spot: null, rows: null, more: false, only: false, q: '', gear: '', people: null, who: null, loading: false, err: '', at: 0, handle: '', pending: null, adm: null, news: false, newsAt: 0 });
U.cpt = freshCpt();
let mineLoad = null;
// Mon pseudo et mes tasses publiées : demandés une fois, quand ça sert.
function needMine() {
  if (U.cpt.me !== undefined) return Promise.resolve();
  mineLoad ||= cpt
    .mine()
    .then((x) => Object.assign(U.cpt, x))
    .catch(() => {})
    .finally(() => {
      mineLoad = null;
      if (['comptoir', 'done', 'settings'].includes(U.screen) || setPage()) render();
    });
  return mineLoad;
}
async function loadComptoir({ more = false, force = false } = {}) {
  const C = U.cpt;
  if (C.loading || (!more && !force && C.rows && Date.now() - C.at < 60000)) return;
  C.loading = true;
  C.err = '';
  if (!C.rows) render();
  try {
    if (more) {
      const next = await cpt.feed({ following: C.only, before: C.rows[C.rows.length - 1]?.cursor });
      C.rows = [...C.rows, ...next];
      C.more = next.length === cpt.PAGE;
    } else {
      needMine();
      const [spot, rows] = await Promise.all([cpt.spotlight(), cpt.feed({ following: C.only })]);
      Object.assign(C, { spot: spot || null, rows, more: rows.length === cpt.PAGE, at: Date.now() });
      if (!C.only && U.screen === 'comptoir') {
        cpt.seenAll(D().user.id, rows, spot);
        C.news = false;
      }
    }
  } catch (e) {
    C.err = e.message;
  }
  C.loading = false;
  if (U.screen === 'comptoir') render();
}
// Du nouveau au comptoir ? Demandé à l'ouverture, puis au retour dans l'appli, un quart d'heure au moins entre deux.
async function checkNews() {
  const C = U.cpt;
  if (!D().user || U.screen === 'comptoir' || Date.now() - C.newsAt < 900000) return;
  C.newsAt = Date.now();
  try {
    const [spot, rows] = await Promise.all([cpt.spotlight(), cpt.feed({ limit: 5 })]);
    if (U.cpt !== C || U.screen === 'comptoir') return;
    const uid = D().user.id;
    C.spot = spot || null;
    C.news = cpt.hasNews(uid, rows, spot);
    const free = U.screen === 'matin' && !U.sheet && !U.ask && !U.twin && !U.cal && !U.demo && !U.cafe && !U.sosr;
    // Première ouverture de la semaine : le nouveau café, une seule fois. Pas avant la première tasse d'un nouveau venu.
    if (spot && !cpt.weekSeen(uid, spot.id) && D().brews.some((b) => b.user_id === uid)) {
      if (!free) return void (C.newsAt = 0); // une autre fenêtre est ouverte : au prochain retour dans l'appli
      cpt.setWeekSeen(uid, spot.id);
      installShown = true; // pas deux fenêtres à la suite
      U.sheet = 'week';
      return render();
    }
    if (C.news && free) render();
  } catch {
    C.newsAt = 0;
  }
}
let findTimer;
let findNo = 0;
function searchPeople(wait = 0) {
  const C = U.cpt;
  clearTimeout(findTimer);
  const no = ++findNo;
  if (!C.q.trim() && !C.gear) return void (C.people = null);
  findTimer = setTimeout(async () => {
    try {
      const found = await cpt.people({ q: C.q.trim().toLowerCase(), grinder: C.gear === 'grinder', machine: C.gear === 'machine' });
      if (no !== findNo) return;
      C.people = found;
    } catch (e) {
      if (no !== findNo) return;
      C.people = [];
      flash(e.message);
    }
    render();
  }, wait);
}
// Couleur d'une pastille, toujours la même pour un pseudo.
const AVC = ['#2f6b5e', '#8a4b9a', '#b4552d', '#33628f', '#7a6a1c', '#9a3f5b'];
const avatar = (h) => `<span class="cav" style="background:${AVC[[...String(h)].reduce((n, c) => n + c.charCodeAt(0), 0) % AVC.length]}">${E(String(h || '?')[0].toUpperCase())}</span>`;
const gearLine = (x) => [x.machine, x.grinder !== x.machine ? x.grinder : ''].filter(Boolean).join(' · ');
const followBtn = (x) => `<button class="chip fol ${x.following ? 'on' : ''}" data-act="follow" data-v="${x.user_id}" aria-pressed="${!!x.following}">${x.following ? t('Suivi') : t('Suivre')}</button>`;
// Ce qu'on voit d'une tasse publiée : le café, la recette, le moulin, les étoiles et les arômes.
function postBody(x) {
  const m = methodOf(x.method_id) || methodOf('m-espresso');
  const p = x.params || {};
  const secs = m.clock ? num(p[m.clock]) : null;
  const detail = [drinkName(m, p) || x.method_name || mName(m), num(p.grind) !== null ? `${x.grinder || t('Mouture')} ${fr(num(p.grind), 2)}` : x.grinder, secs ? fmtTime(secs) : ''].filter(Boolean).join(' · ');
  const fl = cleanFlavors(x.flavors).slice(0, 4);
  return `<div><b>${E(x.coffee?.name || '')}</b> <span class="sm">${E(x.roaster)}</span></div><div class="cp-big">${E(headline(m, p) || mName(m))}</div>${drinkLine(m, p) ? `<b class="cp-add">${E(drinkLine(m, p))}</b>` : ''}<span class="sm">${E(detail)}</span>
${x.rating || fl.length ? `<div class="cp-t">${x.rating ? `<span class="rstars" aria-label="${tn(x.rating, '{n} étoile', '{n} étoiles')}">${stars(x.rating)}</span>` : ''}${fl.map((id) => `<span class="ctag">${E(noteName(id))}</span>`).join('')}</div>` : ''}`;
}
function postCard(x, { own = false } = {}) {
  return `<article class="card cpost"><div class="cp-h"><button class="cp-u" data-act="who" data-v="${x.user_id}">${avatar(x.handle)}<span><b>${E(x.handle)}</b><span class="sm">${E(dayWord(`${x.day}T12:00:00`))}</span></span></button>${x.mine ? `<button class="chip" data-act="unpublish" data-v="${x.brew_id}">${t('Retirer')}</button>` : `${x.following || own ? '' : followBtn(x)}<button class="ib x" data-act="postmenu" data-v="${x.id}" aria-label="${t('Signaler ou bloquer')}">${ic('dots')}</button>`}</div>
${postBody(x)}
<div class="cp-a"><button class="chip ccup ${x.liked ? 'on' : ''}" data-act="like" data-v="${x.id}" aria-pressed="${!!x.liked}" aria-label="${t('Offrir un café')}" ${x.mine ? 'disabled' : ''}><span class="${U.cpt.pop === x.id ? 'pop' : ''}">☕</span>${x.likes || 0}</button>${x.mine ? '' : `<button class="chip on" data-act="trypost" data-v="${x.id}">${t('Essayer')}</button>`}</div></article>`;
}
const personCard = (x) => `<div class="card cperson"><button class="cp-u" data-act="who" data-v="${x.user_id}">${avatar(x.handle)}<span><b>${E(x.handle)}</b><span class="sm">${E(gearLine(x)) || tn(Number(x.posts), '{n} tasse publiée', '{n} tasses publiées')}</span></span></button>${followBtn(x)}</div>`;
// En-tête d'une mise en avant : photo, maison, café, score SCA et procédé, deux lignes.
const spotTop = (s, c) => `<div class="cs-h">${s.photo ? `<img src="data:image/jpeg;base64,${E(s.photo)}" alt="${E(c.name)}">` : ''}<div><span class="cs-k">${t('Torréfacteur de la semaine')}${s.sponsored ? ` · ${t('Publicité')}` : ''}</span><b>${E(s.roaster)}</b><span>${E([c.name, c.country, c.region].filter(Boolean).join(' · '))}</span>${c.profile ? `<span>${E(c.profile)}</span>` : ''}${c.sca || c.process ? `<span class="cs-t">${c.sca ? `<b>SCA ${E(c.sca)}</b>` : ''}${c.process ? `<i>${E(c.process)}</i>` : ''}</span>` : ''}</div></div>${s.intro ? `<p>${E(s.intro)}</p>` : ''}`;
function spotCard(s) {
  const c = s.coffee || {};
  return `<section class="cspot">${spotTop(s, c)}<div class="cs-a"><button class="chip" data-act="spotadd">${ic('plus')}${t('Ajouter à mes cafés')}</button>${s.shop_url ? `<a class="chip" href="${E(s.shop_url)}" target="_blank" rel="noopener${s.sponsored ? ' sponsored' : ''}">${t('Boutique')}</a>` : ''}</div></section>`;
}
// Le même café, à la première ouverture de la semaine.
function weekSheet() {
  const s = U.cpt.spot;
  if (!s) return '';
  return sheetWrap(t('Le café de la semaine'), `<div class="pa-h"><h2>${nb(t('Un nouveau café de la semaine !'))}</h2><p class="sm">${t('Un torréfacteur, un café, à découvrir jusqu’à dimanche.')}</p></div>
<div class="sheet-list"><section class="cspot">${spotTop(s, s.coffee || {})}${s.shop_url ? `<div class="cs-a"><a class="chip" href="${E(s.shop_url)}" target="_blank" rel="noopener${s.sponsored ? ' sponsored' : ''}">${t('Boutique')}</a></div>` : ''}</section></div>
<button class="btn" data-act="spotadd">${ic('plus')}${t('Ajouter à mes cafés')}</button><button class="btn sec" data-act="closesheet">${t('Plus tard')}</button>`);
}
function comptoirScreen() {
  const C = U.cpt;
  const setup = currentSetup();
  const searching = C.q.trim() || C.gear;
  const gear = [(setup?.grinder || setup?.grinder_builtin) && ['grinder', t('Même moulin que moi')], setup?.machine && ['machine', t('Même machine')]].filter(Boolean);
  const top = `${topMain(t('Le comptoir'))}
<label class="search">${ic('search')}<input type="search" data-in="cp.q" value="${E(C.q)}" placeholder="${t('Pseudo, moulin ou machine')}" aria-label="${t('Chercher quelqu’un')}" autocomplete="off"></label>
${gear.length ? `<div class="chips">${gear.map(([k, l]) => `<button class="chip ${C.gear === k ? 'on' : ''}" data-act="samegear" data-v="${k}" aria-pressed="${C.gear === k}">${l}</button>`).join('')}</div>` : ''}`;
  if (searching) {
    const L = C.people;
    return `${top}${L === null ? `<p class="sm ctr">${t('Chargement…')}</p>` : L.length ? `<div class="duo">${L.map(personCard).join('')}</div>` : `<div class="card empty"><b>${t('Personne pour l’instant')}</b><span class="sm">${t('Essaie un autre pseudo, un autre moulin ou une autre machine.')}</span></div>`}`;
  }
  const rows = C.rows || [];
  const empty = C.only
    ? `<div class="card empty"><b>${t('Rien de tes abonnements')}</b><span class="sm">${t('Suis quelqu’un pour retrouver ses tasses ici.')}</span></div>`
    : `<div class="card empty"><b>${t('Le comptoir vient d’ouvrir')}</b><span class="sm">${t('Après ta prochaine tasse, touche « Publier au comptoir » : les autres pourront essayer ta recette.')}</span></div>`;
  return `${top}
${C.spot ? spotCard(C.spot) : ''}
<div class="chips"><button class="chip ${C.only ? '' : 'on'}" data-act="cptonly" data-v="">${t('Tout le monde')}</button><button class="chip ${C.only ? 'on' : ''}" data-act="cptonly" data-v="1">${t('Mes abonnements')}</button></div>
${C.err ? `<div class="card empty"><b>${E(C.err)}</b><button class="chip" data-act="cptreload">${t('Réessayer')}</button></div>` : ''}
${C.rows ? (rows.length ? `<div class="duo">${rows.map((x) => postCard(x)).join('')}</div>` : '') || (C.err ? '' : empty) : C.err ? '' : `<p class="sm ctr">${t('Chargement…')}</p>`}
${C.more ? `<button class="chip bagold" data-act="cptmore" ${C.loading ? 'disabled' : ''}>${t('Voir plus')}</button>` : ''}`;
}
const sheetWrap = (label, body) => `<div class="scrim" data-act="closesheet"></div><div class="sheet" role="dialog" aria-label="${label}"><span class="grab"></span>${body}</div>`;
/* Fenêtres de l'appli : jamais celles du navigateur (confirm, prompt, liste déroulante, calendrier). */
// Question oui / non. La phrase qui se termine par « ? » sert de titre, le reste explique. Renvoie true si on accepte.
const ask = (text, yes, danger = false, leave = false) =>
  new Promise((done) => {
    U.ask?.done(false);
    U.ask = { text, yes, danger, done, leave };
    render();
    document.getElementById('askno')?.focus({ preventScroll: true });
  });
function askSheet() {
  const { text, yes, danger } = U.ask;
  const parts = text.split(/(?<=[.?!])\s+/);
  const title = parts.find((x) => x.endsWith('?')) || parts[0];
  const rest = parts.filter((x) => x !== title).join(' ');
  return `<div class="scrim top" data-act="askno"></div><div class="sheet top ask" role="alertdialog" aria-modal="true" aria-label="${E(title)}"><span class="grab"></span><h2>${E(nb(title))}</h2>${rest ? `<p>${E(nb(rest))}</p>` : ''}<button class="btn ${danger ? 'red' : ''}" data-act="askyes">${E(yes)}</button><button class="btn sec" id="askno" data-act="askno">${t('Annuler')}</button></div>`;
}
const linkSheet = () => sheetWrap(t('Copier le lien'), `<h2>${t('Copier le lien')}</h2><p class="sm">${t('Garde le doigt appuyé sur le lien pour le copier.')}</p><textarea class="linkbox" readonly rows="4">${E(U.link || '')}</textarea><button class="btn sec" data-act="closesheet">${t('Fermer')}</button>`);
// Date : un champ qui ouvre notre calendrier. limit : 'past' = pas de jour à venir.
const isoDay = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const dayLabel = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const dateField = (label, key, val, limit, wide) => `<button type="button" class="fld datef${wide ? ' wide' : ''}${U.form?.scanned?.includes(key.split('.').pop()) && key.startsWith('c.') ? ' scanned' : ''}" data-act="cal" data-v="${key}|${limit}" data-day="${E(val || '')}"><span>${E(label)}</span><span class="fv"><b class="${val ? '' : 'none'}">${dayLabel(val) || t('Choisir')}</b>${ic('calendar')}</span></button>`;
function calSheet() {
  const { y, m, value, limit, label } = U.cal;
  const first = new Date(y, m, 1, 12);
  const pad = (first.getDay() + 6) % 7;
  const count = new Date(y, m + 1, 0, 12).getDate();
  const now = localDay(new Date());
  const off = (iso) => limit === 'past' && iso > now;
  const names = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i, 12).toLocaleDateString(locale(), { weekday: 'narrow' }));
  const cells = Array.from({ length: count }, (_, i) => {
    const iso = isoDay(y, m, i + 1);
    return `<button class="cday${iso === value ? ' on' : ''}${iso === now ? ' now' : ''}" data-act="calpick" data-v="${iso}" ${off(iso) ? 'disabled' : ''} aria-label="${dayLabel(iso)}" ${iso === value ? 'aria-pressed="true"' : ''}>${i + 1}</button>`;
  }).join('');
  const noNext = limit === 'past' && isoDay(y, m + 1, 1) > now && !(m === 11 && y < +now.slice(0, 4));
  return `<div class="scrim top" data-act="calclose"></div><div class="sheet top" role="dialog" aria-label="${E(label)}"><span class="grab"></span><h2>${E(label)}</h2>
<div class="calh"><button class="ib" data-act="calmove" data-v="-1" aria-label="${t('Mois précédent')}">${ic('back')}</button><b>${first.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })}</b><button class="ib" data-act="calmove" data-v="1" ${noNext ? 'disabled' : ''} aria-label="${t('Mois suivant')}">${ic('right')}</button></div>
<div class="cal">${names.map((n) => `<i>${n}</i>`).join('')}${'<span></span>'.repeat(pad)}${cells}</div>
<div class="calf"><button class="lnk" data-act="calpick" data-v="">${t('Effacer')}</button><button class="lnk" data-act="calpick" data-v="${now}">${t('Aujourd’hui')}</button></div></div>`;
}
const spotCoffeeSheet = () => sheetWrap(t('Choisis un de tes cafés'), `<h2>${t('Choisis un de tes cafés')}</h2><div class="sheet-list"><div class="wlist">${D().coffees.filter((c) => c.roaster_id).map((c) => `<button class="wrow ${U.spot.coffee === c.id ? 'on' : ''}" data-act="spotcoffee" data-v="${c.id}"><span class="grow2">${E(c.name)}<span class="sm">${E(find('roasters', c.roaster_id)?.name || '')}</span></span>${U.spot.coffee === c.id ? ic('check') : ''}</button>`).join('')}</div></div>`);
// Profil d'une personne, par-dessus le fil.
function whoSheet() {
  const W = U.cpt.who;
  if (!W?.p) return sheetWrap(t('Profil'), `<p class="sm ctr">${W?.err ? E(W.err) : t('Chargement…')}</p>`);
  const p = W.p;
  return sheetWrap(E(p.handle), `<div class="cwho">${avatar(p.handle)}<span class="grow2"><b>${E(p.handle)}</b><span class="sm">${E(gearLine(p))}</span></span>${p.mine ? '' : followBtn(p)}</div>
<span class="sm">${tn(Number(p.posts), '{n} tasse publiée', '{n} tasses publiées')} · ${tn(Number(p.followers), '{n} abonné', '{n} abonnés')}</span>
<div class="sheet-list">${(W.rows || []).map((x) => postCard(x, { own: true })).join('') || `<p class="sm">${t('Pas encore de tasse publiée.')}</p>`}</div>
${p.mine ? '' : `<button class="lnk" data-act="blockuser" data-v="${p.user_id}">${t('Bloquer {name}', { name: E(p.handle) })}</button>`}`);
}
function postMenuSheet() {
  const x = findPost(U.cpt.menu);
  if (!x) return '';
  return sheetWrap(t('Signaler ou bloquer'), `<div class="sheet-list"><button class="crow" data-act="reportpost" data-v="${x.id}"><span class="grow2"><b>${t('Signaler cette tasse')}</b><span class="sm">${t('Nom insultant, publicité, contenu déplacé…')}</span></span></button><button class="crow" data-act="blockuser" data-v="${x.user_id}"><span class="grow2"><b>${t('Bloquer {name}', { name: E(x.handle) })}</b><span class="sm">${t('Vous ne vous verrez plus au comptoir.')}</span></span></button></div><button class="lnk" data-act="closesheet">${t('Annuler')}</button>`);
}
const handleForm = () => `<label class="fld wide"><span>${t('Pseudo')}</span><input type="text" data-in="cp.handle" value="${E(U.cpt.handle)}" maxlength="20" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="lea_v60"></label>`;
function pseudoSheet() {
  return sheetWrap(t('Choisis ton pseudo'), `<h2>${t('Choisis ton pseudo')}</h2>${handleForm()}
<p class="sm">${t('Visible des autres : ton pseudo, ta machine, ton moulin et les tasses que tu publies. Jamais ton e-mail, ton prénom, ton foyer ni tes notes écrites.')}</p>
<p class="sm">${t('Reste courtois : une tasse signalée par plusieurs personnes est masquée.')}</p>
<button class="btn big" data-act="savepseudo" ${U.busy ? 'disabled' : ''}>${ic('check')}${U.cpt.pending ? t('Publier ma tasse') : t('Enregistrer')}</button>`);
}
const findPost = (id) => [...(U.cpt.rows || []), ...(U.cpt.who?.rows || [])].find((x) => x.id === id);
const eachPost = (fn) => [U.cpt.rows, U.cpt.who?.rows].forEach((L) => L?.forEach(fn));
// La tasse doit être arrivée dans la base avant d'être publiée.
async function sendPending() {
  if (data.pending()) await syncNow();
  if (data.pending()) throw new Error(t('Pas de connexion Internet.'));
}
// Interrupteur « Publier au comptoir » de l'écran de fin.
function publishRow(brew) {
  const on = U.cpt.published.has(brew.id);
  // Publication automatique choisie : cochée d'avance, rien ne part avant de quitter cet écran.
  if (!on && autoCup()) return `<button class="card pubrow" data-act="pubskip" role="switch" aria-checked="${willPublish()}"><span class="grow2"><b>${t('Publier au comptoir')}</b><span class="sm">${willPublish() ? t('Partira sous le pseudo {name} en quittant cet écran', { name: E(U.cpt.me.handle) }) : t('Celle-ci reste chez toi')}</span></span><span class="swt ${willPublish() ? 'on' : ''}"></span></button>`;
  return `<button class="card pubrow" data-act="publish" data-v="${brew.id}" role="switch" aria-checked="${on}" ${U.busy ? 'disabled' : ''}><span class="grow2"><b>${t('Publier au comptoir')}</b><span class="sm">${on && U.cpt.me ? t('Visible sous le pseudo {name}', { name: E(U.cpt.me.handle) }) : t('Les autres pourront essayer ta recette')}</span></span><span class="swt ${on ? 'on' : ''}"></span></button>`;
}
// Publication automatique : seulement si la personne l'a choisie (profil), avec un pseudo, pour une tasse à 4 ou 5 étoiles.
const autoCup = () => D().profile?.auto_publish === true && !!U.cpt.me && U.done?.brew?.rating >= 4;
const willPublish = () => autoCup() && U.done.pub !== false;
// « Oui, et les prochaines aussi » : retenu une fois la première tasse publiée.
async function keepAuto(id) {
  const yes = U.cpt.autoFor === id;
  U.cpt.autoFor = null;
  if (yes) await data.setProfile({ auto_publish: true });
}
async function autoPublish(id) {
  try {
    await sendPending();
    await cpt.publish(id);
    U.cpt.published.add(id);
    U.cpt.at = 0;
    flash(t('Publiée au comptoir'));
  } catch (e) {
    flash(t('Tasse gardée, mais pas publiée : {e}', { e: e.message }));
  }
  render();
}
// Tasse réussie : on propose de la montrer, une seule fois, au moment de quitter l'écran de fin.
function wantsPublish() {
  const b = U.done?.brew;
  const C = U.cpt;
  return !!b && b.rating >= 4 && !autoCup() && !U.done.asked && C.me !== undefined && !C.published.has(b.id) && navigator.onLine !== false && !data.pending() && cpt.refusals(D().user.id) < cpt.MAX_NO;
}
function leaveDone() {
  if (U.screen === 'done' && willPublish() && !U.cpt.published.has(U.done.brew.id)) {
    const { id } = U.done.brew;
    home();
    return void autoPublish(id);
  }
  if (U.screen !== 'done' || !wantsPublish()) return home();
  U.done.asked = true;
  U.sheet = 'pubask';
}
function pubAskSheet() {
  const { brew } = U.done;
  const c = find('coffees', brew.coffee_id);
  const me = U.cpt.me?.handle;
  const x = { method_id: brew.method_id, params: brew.params, rating: brew.rating, flavors: brew.flavors, coffee: { name: c?.name || '' }, roaster: find('roasters', c?.roaster_id)?.name || '', grinder: grinderName(currentSetup()) };
  return sheetWrap(t('Montrer cette tasse au comptoir'), `<div class="pa-h"><h2>${nb(t('Elle est réussie !'))}<br>${nb(t('Tu la montres au comptoir ?'))}</h2><p class="sm">${t('Ta recette peut éviter des tasses ratées à quelqu’un d’autre.')}</p></div>
<div class="sheet-list"><div class="card cpost"><span class="sm"><b>${t('Ce que les autres verront')}</b></span><div class="cp-u">${avatar(me || '?')}<span><b>${E(me || t('ton pseudo'))}</b><span class="sm">${me ? t('Aujourd’hui') : t('Tu le choisis juste après')}</span></span></div>${postBody(x)}</div><span class="sm">${t('Jamais ton prénom, tes notes écrites ni le prix du café.')}${typeof D().profile.auto_publish === 'boolean' ? '' : ` ${t('« Les prochaines » : celles à 4 ou 5 étoiles. Tu pourras décocher chaque tasse, ou tout arrêter dans Réglages › Mon pseudo.')}`}</span></div>
${typeof D().profile.auto_publish === 'boolean' ? `<button class="btn" data-act="pubyes" ${U.busy ? 'disabled' : ''}>${t('Publier ma tasse')}</button>` : `<button class="btn" data-act="pubauto" ${U.busy ? 'disabled' : ''}>${t('Oui, et les prochaines aussi')}</button><button class="btn sec" data-act="pubyes" ${U.busy ? 'disabled' : ''}>${t('Seulement celle-ci')}</button>`}<button class="btn sec" data-act="pubno">${t('Pas cette fois')}</button>`);
}
/* ---------- SOS réglage ---------- */
const PROBLEM = () => ({ fast: t('trop rapide'), slow: t('trop lent'), sour: t('trop acide'), bitter: t('trop amer'), dry: t('astringent'), weak: t('trop léger') });
const problemText = (list) => {
  const s = (list || []).map((k) => PROBLEM()[k]).filter(Boolean).join(', ');
  return s ? s[0].toUpperCase() + s.slice(1) : t('Tasse ratée');
};
const sosLink = (token) => `${webBase()}?sos=${token}`;
const sosYield = (m) => (m.ratio === 'water' ? 'water' : 'out');
// Pendant le toucher : le lien est copié, puis le menu de partage du téléphone s'ouvre avec l'image.
async function shareWithLink(file, img, link, title, text) {
  let copied = true;
  const copy = Promise.resolve(navigator.clipboard?.writeText(link) ?? Promise.reject(new Error())).catch(() => (copied = false));
  const done = await supa.shareImage(file, img, { title, text });
  await copy;
  if (done === 'cancelled') return;
  U.sheet = '';
  flash(copied ? t('Lien copié : colle-le en premier commentaire.') : t('Pense à ajouter le lien : « Copier seulement le lien ».'));
}
async function copyLink(link) {
  try {
    await navigator.clipboard.writeText(link);
    flash(t('Lien copié'));
  } catch {
    U.link = link;
    U.sheet = 'link';
  }
}
function sosRow(brew, recipe, m) {
  if (!cpt.problemsOf(brew, targetOf(recipe, m), m.clock)) return '';
  return `<button class="card sosrow" data-act="sos" data-v="${brew.id}" ${U.busy ? 'disabled' : ''}><span class="sos-i">🛟</span><span class="grow2"><b>${t('Tasse ratée ?')}</b><span class="sm">${t('Demande un coup de main sur Facebook ou à un ami')}</span></span>${ic('right')}</button>`;
}
// Ce qui est écrit sur l'image et en tête de la page de réponse.
function sosLines(d) {
  const m = methodOf(d.method_id) || methodOf('m-espresso');
  const p = d.params || {};
  const y = num(p[sosYield(m)]);
  const cells = [[t('Recette'), [num(p.dose) !== null ? fr(num(p.dose), 1) : '', y !== null ? `${fr(y, 1)} g` : ''].filter(Boolean).join(' → ')]];
  if (m.clock && num(p[m.clock]) !== null) cells.push([t('Temps'), fmtTime(num(p[m.clock]))]);
  if (num(p.grind) !== null) cells.push([t('Mouture'), fr(num(p.grind), 2)]);
  const tries = (d.tries || []).filter((x) => num(x.grind) !== null && num(x.time) !== null).map((x) => t('{g} en {s}', { g: fr(num(x.grind), 2), s: fmtTime(num(x.time)) }));
  return { m, cells, gear: gearLine(d), tries: tries.length ? t('Essais d’avant : {x}', { x: tries.join(', ') }) : '', coffee: [d.coffee, d.roaster, num(d.age) !== null && d.age >= 0 ? t('J+{n}', { n: d.age }) : ''].filter(Boolean).join(' · '), target: num(d.lo) !== null && num(d.hi) !== null ? t('Cible : {a}–{b} s', { a: d.lo, b: d.hi }) : '' };
}
function sosPicture(d) {
  const L = sosLines(d);
  return sosImage({ kicker: `${t('SOS réglage')} · ${d.method_name || mName(L.m)}`, title: problemText(d.problems), cells: L.cells, lines: [L.coffee, [L.gear, L.target].filter(Boolean).join(' · '), L.tries], foot: t('Propose ton réglage : lien en commentaire') });
}
function sosSheet() {
  const S = U.sosOut;
  if (!S) return '';
  return sheetWrap(t('SOS réglage'), `<h2>${t('SOS réglage')}</h2><p class="sm">${t('L’image part où tu veux. Le lien est copié en même temps : colle-le en commentaire, on pourra te proposer un réglage sans compte.')}</p>
<img class="sosimg" src="data:image/png;base64,${S.img}" alt="${E(problemText(S.data.problems))}">
<button class="btn big" data-act="sosshare">${ic('share')}${t('Partager')}</button><button class="lnk" data-act="soscopy">${t('Copier seulement le lien')}</button>
<p class="sm">${t('La page montre ta tasse, ton matériel et ton pseudo si tu en as un. Elle se ferme au bout de 7 jours.')}</p>`);
}
// Écran du matin : un SOS en cours, et les réglages reçus.
function sosBanner() {
  return (U.sos || [])
    .slice(0, 1)
    .map((s) => `<button class="note sosb tap" data-act="sosin" data-v="${s.id}"><span class="sos-i">🛟</span><span class="grow2"><b>${s.replies.length ? tn(s.replies.length, '{n} réglage proposé', '{n} réglages proposés') : t('SOS réglage envoyé')}</b> ${E(s.data.coffee || '')}</span>${ic('right')}</button>`)
    .join('');
}
function sosInbox() {
  const s = (U.sos || []).find((x) => x.id === U.sosIn);
  if (!s) return '';
  const m = methodOf(s.data.method_id) || methodOf('m-espresso');
  const p = s.data.params || {};
  const mine = num(p.grind);
  const yk = sosYield(m);
  const line = (r) => [r.grind !== null ? t('Mouture {g}', { g: fr(num(r.grind), 2) }) : '', r.yield !== null ? (yk === 'water' ? t('{g} g d’eau', { g: fr(num(r.yield), 1) }) : t('{g} g en tasse', { g: fr(num(r.yield), 1) })) : ''].filter(Boolean).join(' · ');
  return sheetWrap(t('Réglages proposés'), `<h2>${t('Réglages proposés')}</h2><p class="sm">${E([s.data.coffee, `${problemText(s.data.problems).toLowerCase()}`, mine !== null ? t('ta mouture : {g}', { g: fr(mine, 2) }) : ''].filter(Boolean).join(' · '))}</p>
<div class="sheet-list">${s.replies.map((r) => `<div class="card cperson"><span class="grow2"><b>${E(r.name || t('Quelqu’un'))}</b><span class="sm">${E(line(r))}</span></span><button class="chip on" data-act="sostry" data-v="${r.id}">${t('Essayer')}</button><button class="ib x" data-act="sosdrop" data-v="${r.id}" aria-label="${t('Supprimer')}">${ic('trash')}</button></div>`).join('') || `<p class="sm">${t('Pas encore de réponse. Tu seras prévenu si tu as autorisé les notifications.')}</p>`}</div>
<button class="btn sec" data-act="sosagain" data-v="${s.id}">${ic('share')}${t('Partager à nouveau')}</button><button class="lnk" data-act="sosclose" data-v="${s.id}">${t('C’est réglé, fermer ce SOS')}</button>`);
}
const loadSos = () =>
  cpt
    .mySos()
    .then((x) => {
      U.sos = x || [];
      if (['matin', 'comptoir'].includes(U.screen)) render();
    })
    .catch(() => {});
// Page ouverte par le lien (?sos=…), avec ou sans compte : on règle, on envoie.
function openSosPage(token) {
  U.sosr = { token, d: undefined, err: '', name: '', sent: false };
  cpt
    .sosGet(token)
    .then((d) => {
      const S = U.sosr;
      if (!S) return;
      S.d = d || null;
      if (!d) return;
      const m = methodOf(d.method_id) || methodOf('m-espresso');
      S.grind = num(d.params?.grind);
      S.yield = num(d.params?.[sosYield(m)]);
      S.grind0 = S.grind;
      S.yield0 = S.yield;
    })
    .catch((e) => (U.sosr ? (U.sosr.err = e.message) : 0))
    .finally(() => render());
}
function leaveSos() {
  U.sosr = null;
  U.cafe = null;
  window.history.replaceState(window.history.state, '', window.location.pathname); // un rechargement n'y revient pas
  U.stack = [];
  U.screen = D().profile?.household_id ? 'matin' : D().user ? 'household' : 'auth';
}
function sosReplyScreen() {
  const S = U.sosr;
  const brand = `<div class="sr-b">${logo(40)}<b>Coffeegeny</b></div>`;
  const cta = `<div class="card col ctr"><b>${t('Et tes réglages à toi ?')}</b><span class="sm">${t('Coffeegeny les retient, et te dit quoi changer pour la prochaine tasse. Gratuit, sans pub.')}</span><button class="btn sec" data-act="sosleave">${D().user ? t('Ouvrir mon appli') : t('Essayer Coffeegeny')}</button></div>`;
  if (S.err) return `${brand}<div class="card empty"><b>${E(S.err)}</b><button class="chip" data-act="sosretry">${t('Réessayer')}</button></div>`;
  if (S.d === undefined) return `${brand}<p class="sm ctr">${t('Chargement…')}</p>`;
  if (!S.d) return `${brand}<div class="card empty"><b>${t('Ce SOS est terminé')}</b><span class="sm">${t('Le lien a expiré, ou le problème est réglé.')}</span></div>${cta}`;
  const d = S.d;
  const L = sosLines(d);
  const who = d.handle || t('un amateur de café');
  if (S.sent) return `${brand}<div class="donep"><div class="okc">${ic('check')}</div><h1>${t('Merci pour {name} !', { name: E(who) })}</h1><p class="sm">${t('Ton réglage vient de partir, prêt à être essayé en un geste.')}</p></div>${cta}`;
  const step = (k, label, v, hint, unit = '') => `<div class="card col sr-s"><div class="line"><b>${label}</b><span class="sr-c"><button class="sb" data-act="sosstep" data-v="${k}:-1" aria-label="${t('Moins')}">−</button><input type="text" inputmode="decimal" data-in="sr.${k}" value="${v === null ? '' : fr(v, 2)}" aria-label="${label}">${unit}<button class="sb" data-act="sosstep" data-v="${k}:1" aria-label="${t('Plus')}">+</button></span></div><span class="sm" id="sr-${k}">${hint}</span></div>`;
  const form = d.mine
    ? `<div class="note">${t('C’est ton propre SOS : partage ce lien pour recevoir des réglages.')}</div>`
    : d.full
      ? `<div class="note">${t('Ce SOS a déjà reçu 20 réponses.')}</div>`
      : `${S.grind0 !== null ? step('grind', t('Mouture'), S.grind, sosHint('grind')) : ''}${S.yield0 !== null ? step('yield', L.m.ratio === 'water' ? t('Eau') : t('En tasse'), S.yield, sosHint('yield'), '<i>g</i>') : ''}
<label class="fld wide"><span>${t('Ton prénom (facultatif)')}</span><input type="text" data-in="sr.name" value="${E(S.name)}" maxlength="20" autocomplete="given-name"></label>
<button class="btn big" data-act="sossend" ${U.busy ? 'disabled' : ''}>${ic('check')}${t('Envoyer mon réglage')}</button><p class="sm ctr">${t('Sans compte, sans rien installer.')}</p>`;
  return `${brand}<h1>${t('Aide {name}', { name: E(who) })}</h1>
<div class="sosc"><span>${t('SOS réglage')} · ${E(d.method_name || mName(L.m))}</span><b>${E(problemText(d.problems))}</b><div class="sosc-g">${L.cells.map(([k, v]) => `<span><i>${E(k)}</i>${E(v)}</span>`).join('')}</div>${[L.coffee, L.gear, L.target, L.tries].filter(Boolean).map((x) => `<p>${E(x)}</p>`).join('')}</div>
${form}${d.mine || d.full ? cta : ''}`;
}
function sosHint(k) {
  const S = U.sosr;
  const a = k === 'grind' ? S.grind0 : S.yield0;
  const b = k === 'grind' ? S.grind : S.yield;
  if (b === null || a === null) return '';
  if (Math.abs(a - b) < 0.001) return t('Comme sa tasse');
  if (k === 'yield') return b > a ? t('Plus allongé que sa tasse ({v} g)', { v: fr(a, 1) }) : t('Plus serré que sa tasse ({v} g)', { v: fr(a, 1) });
  return b > a === (S.d.coarser_up !== false) ? t('Plus gros que sa mouture ({v})', { v: fr(a, 2) }) : t('Plus fin que sa mouture ({v})', { v: fr(a, 2) });
}

/* ---------- partager un café ---------- */
const originLine = (c) => [c.country, c.region, c.process, c.altitude, c.variety, c.sca ? `SCA ${c.sca}` : ''].filter(Boolean).join(' · ');
const cafeLink = (S) => `${webBase()}?cafe=${cafeCode(S)}`;
const flavorDots = (ids) => flavorCounts([{ flavors: ids }], 6);
function cafePicture(S) {
  const fl = flavorDots(S.flavors).slice(0, S.photoOn ? 4 : 3);
  // Une seule ligne d'origine sur l'image : les derniers détails sautent si elle est trop longue.
  let origin = originLine(S.coffee);
  while (origin.length > 56 && origin.includes(' · ')) origin = origin.slice(0, origin.lastIndexOf(' · '));
  const m = S.recipe && methodOf(S.recipe.method_id);
  const tm = m?.clock === 'time' ? num(S.recipe.params.time) : null;
  const rec = m ? [headline(m, S.recipe.params), drinkNote(m, S.recipe.params), tm ? fmtTime(tm) : ''].filter(Boolean).join(' · ') : '';
  return cafeImage({ kicker: t('Un café à découvrir'), roaster: S.roaster, name: S.coffee.name, origin, stars: S.rating ? stars(S.rating) : '', flavors: fl, recipe: rec ? [drinkName(m, S.recipe.params) || mName(m), rec] : null, word: S.word.trim() || (fl.length ? '' : String(S.coffee.profile || '').slice(0, WORD_MAX)), foot: S.recipe ? t('La fiche et ma recette : lien en commentaire') : t('La fiche du café : lien en commentaire') }, S.photoOn ? S.photo : null);
}
function cafeSheet() {
  const S = U.cafeOut;
  if (!S) return '';
  return sheetWrap(t('Partager ce café'), `<h2>${t('Partager ce café')}</h2><p class="sm">${t('L’image part où tu veux et le lien est copié : colle-le en commentaire. Il ouvre la fiche du café, sans compte.')}</p>
<img class="sosimg" id="cafeimg" src="data:image/png;base64,${S.img}" alt="${E(S.coffee.name)}">
${field(t('Ta phrase (facultatif)'), 'cf.word', S.word, { wide: true, ph: t('Parfait en espresso, très fruité') })}
${S.photo ? `<label class="chk"><input type="checkbox" data-in="cf.photoOn" ${S.photoOn ? 'checked' : ''}> ${t('Montrer la photo du paquet')}</label>` : ''}
<button class="btn big" data-act="cafeshare">${ic('share')}${t('Partager')}</button><button class="lnk" data-act="cafecopy">${t('Copier seulement le lien')}</button>
<p class="sm">${t('Le lien contient le café, tes étoiles, tes arômes, ta phrase et ta recette. Ni ton prénom, ni le prix, ni tes notes.')}</p>`);
}
// Page ouverte par le lien, avec ou sans compte.
function cafePage() {
  const d = U.cafe?.d;
  const brand = `<div class="sr-b">${logo(40)}<b>Coffeegeny</b></div>`;
  if (!d) return `${brand}<div class="card empty"><b>${t('Lien illisible')}</b><span class="sm">${t('Vérifie que le lien ou le code a été copié en entier.')}</span></div><button class="btn sec" data-act="sosleave">${D().user ? t('Ouvrir mon appli') : t('Essayer Coffeegeny')}</button>`;
  const c = d.coffee;
  const m = d.recipe && methodOf(d.recipe.m);
  const p = d.recipe?.p || {};
  const tm = m?.clock ? num(p[m.clock]) : null;
  const cells = m ? [[t('Recette'), headline(m, p)], drinkNote(m, p) ? [t('Avec'), drinkNote(m, p)] : null, tm ? [t('Temps'), fmtTime(tm)] : null, num(p.grind) !== null ? [t('Mouture'), fr(num(p.grind), 2)] : null].filter((x) => x?.[1]) : [];
  return `${brand}<div class="cafep"><span class="sm">${t('Un café à découvrir')}</span>${d.roaster ? `<b class="cafep-r">${E(d.roaster)}</b>` : ''}<h1>${E(c.name)}</h1>${originLine(c) ? `<span class="sm">${E(originLine(c))}</span>` : ''}${c.decaf ? `<span class="sm">${t('Décaféiné')}</span>` : ''}${d.rating ? `<span class="cafep-s" role="img" aria-label="${d.rating}/5">${stars(d.rating)}</span>` : ''}</div>
${d.word ? `<p class="cafep-w">« ${E(d.word)} »</p>` : ''}
${d.flavors.length ? `<div class="chips">${flavorDots(d.flavors).map((f) => `<span class="chip cafep-f"><i style="background:${f.color}"></i>${E(f.name)}</span>`).join('')}</div>` : c.profile ? `<p class="sm">${E(c.profile)}</p>` : ''}
${cells.length ? `<div class="sosc"><span>${t('La recette')} · ${E(drinkName(m, p) || d.recipe.mn || mName(m))}</span><div class="sosc-g">${cells.map(([k, v]) => `<span><i>${E(k)}</i>${E(v)}</span>`).join('')}</div>${d.grinder ? `<p>${E(d.grinder)}</p>` : ''}</div>` : ''}
<button class="btn big" data-act="cafeadd">${ic('plus')}${t('Ajouter à mes cafés')}</button><button class="btn sec" data-act="sosleave">${D().user ? t('Revenir à mon appli') : t('Essayer Coffeegeny')}</button>
${D().user ? '' : `<p class="sm ctr">${t('Coffeegeny retient tes réglages de café et te dit quoi changer pour la prochaine tasse. Gratuit, sans pub.')}</p>`}`;
}
// Le café qu'on ajoute ressemble à un café du foyer : on montre à quel point, et on laisse choisir.
// Renvoie { coffee } (c'est le même), { fresh: true } (rien de proche, ou nouveau café voulu) ou null (annulé).
const askTwin = (coffee, roaster) => {
  const twin = closestCoffee(D(), coffee, roaster);
  if (!twin) return Promise.resolve({ fresh: true });
  const fill = COFFEE_KEYS.filter((k) => k !== 'decaf' && k !== 'name' && String(coffee[k] || '').trim() && !String(twin.coffee[k] || '').trim());
  return new Promise((done) => {
    U.sheet = '';
    U.twin = { ...twin, fresh: coffee, fill, done };
    render();
  });
};
function twinDone(x) {
  const T = U.twin;
  U.twin = null;
  T?.done(x);
}
// C'est le même : on garde la fiche du foyer, on remplit ses champs vides, et un paquet terminé repart.
async function keepTwin(T) {
  const row = Object.fromEntries(T.fill.map((k) => [k, String(T.fresh[k]).trim()]));
  if (T.coffee.status === 'done') row.status = 'active';
  if (Object.keys(row).length) await data.save('coffees', { id: T.coffee.id, ...row });
}
async function useTwin(x) {
  await keepTwin(x);
  await data.setProfile({ current_coffee_id: x.coffee.id, current_recipe_id: null });
  home();
  flash(t('C’est bien celui-là : « {name} » est prêt.', { name: x.coffee.name }));
}
const FIELD_NAMES = { name: 'Nom', roaster: 'Torréfacteur', country: 'Pays', region: 'Région', process: 'Procédé', altitude: 'Altitude', sca: 'Score SCA', variety: 'Variété', roast: 'Torréfaction', producer: 'Producteur ou ferme', species: 'Espèce', profile: 'Profil', lot: 'Lot', harvest: 'Récolte' };
function twinSheet() {
  const T = U.twin;
  const c = T.coffee;
  const list = (keys) => keys.map((k) => t(FIELD_NAMES[k]).replace(/^./, (x) => x.toLowerCase())).join(', ');
  const title = T.pct >= MATCH_SURE ? t('Tu as sûrement déjà ce café') : t('Ça ressemble à un café que tu as');
  return `<div class="scrim top" data-act="twinno"></div><div class="sheet top twin" role="alertdialog" aria-modal="true" aria-label="${title}"><span class="grab"></span><h2>${title}</h2>
<div class="twin-h"><b class="twin-p" aria-label="${t('{n} % de ressemblance', { n: T.pct })}">${T.pct} %</b><div><b>${E(c.name)}</b><span class="sm">${E([find('roasters', c.roaster_id)?.name, originLine(c)].filter(Boolean).join(' · '))}</span>${c.status === 'done' ? `<span class="sm">${t('Terminé : il sera remis en cours.')}</span>` : ''}</div></div>
<div class="twin-l"><span>${ic('check')}<span><b>${t('Pareil :')}</b> ${list(T.same)}</span></span>${T.diff.length ? `<span class="no">${ic('x')}<span><b>${t('Différent :')}</b> ${list(T.diff)}</span></span>` : ''}${T.fill.length ? `<span>${ic('plus')}<span><b>${t('Ta fiche sera complétée :')}</b> ${list(T.fill)}</span></span>` : ''}</div>
<button class="btn" data-act="twinsame">${t('C’est le même café')}</button><button class="btn sec" data-act="twinnew">${t('Ajouter comme nouveau café')}</button><button class="lnk" data-act="twinno">${t('Annuler')}</button></div>`;
}
// Café reçu : avec sa recette, l'aperçu habituel ; sinon une fiche déjà remplie.
async function addCafe(d) {
  if (d.recipe && currentSetup()) {
    U.importing = { v: 1, c: d.coffee, ro: d.roaster, r: d.recipe, g: d.grinder, f: '' };
    U.stack = ['matin'];
    U.screen = 'import';
    return;
  }
  const x = await askTwin(d.coffee, d.roaster);
  if (!x) return render();
  if (x.coffee) return busy(() => useTwin(x));
  ACT.newcoffee();
  for (const k of COFFEE_KEYS) if (d.coffee[k]) U.form[k] = d.coffee[k];
  Object.assign(U.form, { roaster: d.roaster, more: true, checked: true });
  render();
}

// Réglages › Mon pseudo.
function pseudoPage() {
  const me = U.cpt.me;
  if (me === undefined) {
    needMine();
    return `<p class="sm ctr">${t('Chargement…')}</p>`;
  }
  U.cpt.handle ||= me?.handle || '';
  return `<div class="card col">${handleForm()}<span class="sm">${t('Visible des autres : ton pseudo, ta machine, ton moulin et les tasses que tu publies. Jamais ton e-mail, ton prénom, ton foyer ni tes notes écrites.')}</span><button class="btn" data-act="savepseudo" ${U.busy ? 'disabled' : ''}>${t('Enregistrer')}</button></div>
${me ? `<div class="card col"><b>${tn(Number(me.posts), '{n} tasse publiée', '{n} tasses publiées')} · ${tn(Number(me.followers), '{n} abonné', '{n} abonnés')}</b><label class="chk"><input type="checkbox" data-in="x.notifyfollow" ${me.notify_follow ? 'checked' : ''}> ${t('Me prévenir quand quelqu’un me suit')}</label><label class="chk"><input type="checkbox" data-in="x.autopub" ${D().profile.auto_publish ? 'checked' : ''}> ${t('Publier mes tasses réussies (4 ou 5 étoiles)')}</label><span class="sm">${t('Tu peux décocher chaque tasse avant qu’elle parte.')}</span></div>
${me.blocked?.length ? `<div class="card col"><b>${t('Personnes bloquées')}</b>${me.blocked.map((b) => `<div class="row"><span class="grow2">${E(b.handle)}</span><button class="chip" data-act="unblock" data-v="${b.user_id}">${t('Débloquer')}</button></div>`).join('')}</div>` : ''}
<div class="dzone"><span class="dz-t">${t('Zone sensible')}</span><button class="btn dng light" data-act="leavecomptoir">${t('Quitter le comptoir')}</button><span class="sm">${t('Ton pseudo, tes tasses publiées et tes abonnements disparaissent. Ton historique reste chez toi.')}</span></div>` : ''}`;
}
// Réglages › Torréfacteur de la semaine (administrateur) : on part d'un de ses cafés, sa fiche et sa photo suivent.
// Le programme va de lundi à lundi. La semaine en cours peut encore être prise : elle commence alors aujourd'hui.
function spotWeeks(count) {
  const now = new Date();
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7), 12);
  return Array.from({ length: count }, (_, i) => {
    const a = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 7 * i, 12);
    const from = localDay(a);
    const to = localDay(new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7, 12));
    return { from: i ? from : localDay(now), to, now: !i, spot: (U.cpt.adm?.spotlights || []).find((x) => x.starts_on < to && x.ends_on > from) || null };
  });
}
// « 4 – 10 janv. » : dernier jour compris.
function weekLabel(from, to) {
  const a = new Date(`${from}T12:00:00`);
  const b = new Date(`${to}T12:00:00`);
  b.setDate(b.getDate() - 1);
  return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).formatRange(a, b);
}
const localDay = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
// Administration : à part du reste des réglages, avec sa couleur et un rappel sur chaque écran, pour ne jamais confondre
// ce qui change chez soi et ce qui change chez tout le monde.
function needAdmin() {
  const C = U.cpt;
  if (C.adm || C.admLoad || C.admErr) return;
  C.admLoad = Promise.all([cpt.admin(), cpt.gearRequests()])
    .then(([x, g]) => Object.assign(C, { adm: x, asks: g }))
    .catch((e) => (C.admErr = e.message))
    .finally(() => {
      C.admLoad = null;
      if (U.screen === 'settings' || setPage()) render();
    });
}
function adminGroup(row) {
  needAdmin();
  const C2 = U.cpt;
  const n = C2.adm?.reports.length;
  const live = U.cpt.spot || U.cpt.adm?.spotlights.find((s) => s.starts_on <= localDay(new Date()) && localDay(new Date()) < s.ends_on);
  return `<div class="sgroup adm"><span class="sg-t">${ic('shield')}${t('Administration')}</span><span class="sm">${t('Ici, tu modifies l’appli pour tout le monde. Au-dessus, seulement pour toi et ton foyer.')}</span><div class="slist">${row('avant', 'star', live ? t('En ce moment : {name}', { name: live.roaster }) : t('Personne en ce moment'))}${row('signal', 'info', n === undefined ? '' : n ? tn(n, '{n} tasse à regarder', '{n} tasses à regarder') : t('Aucun signalement.'))}${row('materiel', 'home', C2.asks?.length ? tn(C2.asks.length, '{n} demande à traiter', '{n} demandes à traiter') : C2.asks ? t('Aucune demande en attente.') : '')}</div></div>`;
}
function adminPage(body) {
  const C = U.cpt;
  if (C.me === undefined && !C.admin) {
    needMine();
    return `<p class="sm ctr">${t('Chargement…')}</p>`;
  }
  if (!C.admin) return `<div class="card empty"><b>${t('Réservé aux administrateurs')}</b></div>`;
  needAdmin();
  return `<div class="admbar" role="note">${ic('users')}<span>${t('Administration : ce que tu fais ici se voit chez tout le monde.')}</span></div>${C.adm ? body() : `<p class="sm ctr">${C.admErr ? E(C.admErr) : t('Chargement…')}</p>`}`;
}
// Demandes d'ajout au catalogue : relier à un modèle existant, ajouter le modèle, ou redemander à la personne.
const gearAdmin = (fn, done) =>
  busy(async () => {
    await fn();
    U.gr = null;
    U.cpt.asks = await cpt.gearRequests();
    U.vague = null;
    await data.refresh();
    flash(done);
  });
function grHits() {
  const G = U.gr;
  const brand = brandOnly(D().catalog, G.kind, G.q);
  const L = gearSearch(D().catalog, G.kind, G.q, brand ? 60 : 6);
  const near = gearSuggest(D().catalog, G.kind, G.q); // faute de frappe : « Lelit Ana »
  return (near && !L.includes(near) ? [near, ...L] : L).map((g) => `<button class="wrow" data-act="grlink" data-v="${g.id}"><span class="grow2">${E(gearLabel(g))}</span></button>`).join('');
}
function gearPage() {
  const L = U.cpt.asks || [];
  if (!L.length) return `<div class="card empty"><b>${t('Aucune demande en attente.')}</b></div>`;
  return `<p class="sm">${t('Le poste de la personne prend le bon nom et les graduations du modèle, sauf celles qu’elle a saisies elle-même.')}</p>
${L.map((x) => {
  const G = U.gr?.id === x.id ? U.gr : null;
  const what = [x.kind === 'machine' ? (x.builtin ? t('Machine à moulin intégré') : t('Machine')) : t('Moulin'), tn(x.cups, '{n} tasse', '{n} tasses')].join(' · ');
  const scale = G && (G.kind === 'grinder' || G.builtin) ? `<div class="chips"><button class="chip ${G.stepless ? '' : 'on'}" data-act="grstep" data-v="">${t('À crans')}</button><button class="chip ${G.stepless ? 'on' : ''}" data-act="grstep" data-v="1">${t('Sans cran (stepless)')}</button></div>${G.stepless ? '' : field(t('Taille d’un cran'), 'gr.grind_step', G.grind_step, { wide: true, mode: 'decimal' })}<div class="grid2">${field(t('Graduation mini'), 'gr.grind_min', G.grind_min, { mode: 'decimal' })}${field(t('Graduation maxi'), 'gr.grind_max', G.grind_max, { mode: 'decimal' })}</div><label class="chk"><input type="checkbox" data-in="gr.coarser_up" ${G.coarser_up ? 'checked' : ''}> ${t('Un chiffre plus haut donne une mouture plus grosse')}</label>` : '';
  return `<div class="card col"><button class="flrow grhead" data-act="gropen" data-v="${x.id}" aria-expanded="${!!G}"><span class="grow2"><b>${E(x.name)}</b><span class="sm">${what}</span></span>${ic(G ? 'up' : 'down')}</button>
${!G ? '' : G.add ? `${field(t('Marque'), 'gr.brand', G.brand, { wide: true })}${field(t('Modèle'), 'gr.model', G.model, { wide: true })}${scale}<span class="sm">${t('Laisse vide ce dont tu n’es pas sûr.')}</span><button class="btn" data-act="grsave" ${U.busy ? 'disabled' : ''}>${t('Ajouter au catalogue')}</button><button class="lnk" data-act="gradd">${t('Annuler')}</button>` : `${field(t('C’est ce modèle du catalogue'), 'gr.q', G.q, { wide: true })}<div class="wlist" id="grhits">${grHits()}</div><button class="btn sec" data-act="gradd">${ic('plus')}${t('Ajouter un nouveau modèle')}</button><button class="lnk" data-act="grvague">${t('Trop vague : redemander le modèle')}</button>`}</div>`;
}).join('')}`;
}
function reportsPage() {
  return `<p class="sm">${t('Une tasse signalée par 3 personnes se masque toute seule, en attendant ta décision. « Laisser » la remet dans le fil, « Masquer » la retire pour tout le monde.')}</p>
${U.cpt.adm.reports.map((x) => `<div class="card col"><b>${E([x.coffee, x.roaster].filter(Boolean).join(' · ') || x.method)}</b><span class="sm">${E(x.handle)} · ${tn(x.n, '{n} signalement', '{n} signalements')}${x.hidden ? ` · ${t('masquée')}` : ''}</span><div class="chips"><button class="chip" data-act="review" data-v="${x.post_id}:0">${t('Laisser')}</button><button class="chip" data-act="review" data-v="${x.post_id}:1">${t('Masquer')}</button></div></div>`).join('') || `<div class="card empty"><b>${t('Aucun signalement.')}</b></div>`}`;
}
function spotPage() {
  const S = U.spot;
  if (!S) {
    const W = spotWeeks(U.spotMore || 8);
    const row = (w) =>
      w.spot
        ? `<div class="wkrow on"><button class="wk-b" data-act="spotedit" data-v="${w.spot.id}"><span class="wk-d">${weekLabel(w.spot.starts_on, w.spot.ends_on)}${w.now ? `<i>${t('en ce moment')}</i>` : ''}</span><span class="grow2"><b>${E(w.spot.roaster)}</b><span class="sm">${E(w.spot.coffee?.name || '')}</span></span>${ic('edit')}</button><button class="ib x" data-act="delspot" data-v="${w.spot.id}" aria-label="${t('Supprimer')}">${ic('trash')}</button></div>`
        : `<div class="wkrow"><button class="wk-b" data-act="spotnew" data-v="${w.from}|${w.to}"><span class="wk-d">${weekLabel(w.from, w.to)}${w.now ? `<i>${t('cette semaine')}</i>` : ''}</span><span class="grow2 wk-free">${t('Libre')}</span>${ic('plus')}</button></div>`;
    const n = W.filter((w) => w.spot).length;
    return `<div class="card col"><b>${t('Le programme')}</b><span class="sm">${n ? tn(n, '{n} semaine prise sur {m}', '{n} semaines prises sur {m}', { m: W.length }) : t('Touche une semaine libre pour y mettre un café.')}</span></div>
<div class="wks">${W.map(row).join('')}</div>${W.length < 26 ? `<button class="lnk" data-act="spotmore">${t('Voir plus loin')}</button>` : ''}`;
  }
  return `<div class="card col"><b>${S.id ? t('Modifier la mise en avant') : t('Nouvelle mise en avant')}</b>
<button type="button" class="fld wide datef" data-act="sheet" data-v="spotweek"><span>${t('Semaine')}</span><span class="fv"><b>${weekLabel(S.starts_on, S.ends_on)}</b>${ic('down')}</span></button>
<button type="button" class="fld wide datef" data-act="sheet" data-v="spotcoffee"><span>${t('Café')}</span><span class="fv"><b class="${S.coffee || S.old ? '' : 'none'}">${E(find('coffees', S.coffee)?.name || S.old || '') || t('Choisis un de tes cafés')}</b>${ic('down')}</span></button>
<label class="fld wide"><span>${t('Deux lignes sur la maison')}</span><textarea rows="3" maxlength="280" data-in="sp.intro">${E(S.intro)}</textarea></label>
<label class="fld wide"><span>${t('Lien de la boutique')}</span><input type="url" data-in="sp.shop_url" value="${E(S.shop_url)}" placeholder="https://"></label>
<label class="chk"><input type="checkbox" data-in="sp.sponsored" ${S.sponsored ? 'checked' : ''}> ${t('C’est une publicité payée')}</label>
<span class="sm">${t('Retirée toute seule à la fin de la semaine. La fiche et la photo du café sont reprises telles quelles.')}</span>
<button class="btn" data-act="savespot" ${U.busy ? 'disabled' : ''}>${S.id ? t('Enregistrer') : t('Programmer')}</button><button class="lnk" data-act="spotcancel">${t('Annuler')}</button></div>`;
}
const spotWeekSheet = () =>
  sheetWrap(t('Choisis une semaine'), `<h2>${t('Choisis une semaine')}</h2><div class="sheet-list"><div class="wlist">${spotWeeks(26)
    .filter((w) => !w.spot || w.spot.id === U.spot.id)
    .map((w) => (w.spot ? { ...w, from: w.spot.starts_on, to: w.spot.ends_on } : w))
    .map((w) => `<button class="wrow ${U.spot.starts_on === w.from ? 'on' : ''}" data-act="spotweek" data-v="${w.from}|${w.to}"><span class="grow2">${weekLabel(w.from, w.to)}</span>${U.spot.starts_on === w.from ? ic('check') : ''}</button>`)
    .join('')}</div></div>`);
/* ---------- barre du bas ---------- */
// Seulement sur ses quatre écrans : pas pendant une tasse, ni sur le conseil qui la suit, ni sur une fiche.
function tabBar() {
  const info = { cafes: ['bean', t('Cafés')], history: ['list', t('Historique')], comptoir: ['cup', t('Comptoir')], settings: ['settings', t('Réglages')] };
  if (!TABS.includes(U.screen)) return '';
  const cur = U.screen;
  const news = (k) => k === 'comptoir' && U.cpt.news && cur !== 'comptoir';
  const b = (k) =>
    k === 'matin'
      ? `<button class="tb tb-c ${cur === k ? 'on' : ''}" data-act="go" data-v="matin" aria-label="${t('Mon café')}" ${cur === k ? 'aria-current="page"' : ''}><span>${cupMark()}</span></button>`
      : `<button class="tb ${cur === k ? 'on' : ''}" data-act="go" data-v="${k}" ${cur === k ? 'aria-current="page"' : ''}${news(k) ? ` aria-label="${t('Comptoir, du nouveau')}"` : ''}>${ic(info[k][0])}${news(k) ? '<i class="tdot"></i>' : ''}<span>${info[k][1]}</span></button>`;
  const c = TABS.indexOf('matin');
  return `<nav class="tabbar" aria-label="${t('Navigation')}"><div>${TABS.slice(0, c).map(b).join('')}</div>${b('matin')}<div>${TABS.slice(c + 1).map(b).join('')}</div></nav>`;
}

/* ---------- historique ---------- */
// Courbe du café : la méthode filtrée, sinon la plus utilisée pour ce café sur ce poste.
// Arômes perçus sur ce café : les plus fréquents, en barres de la couleur de leur famille.
function flavorCard(brews) {
  const c = flavorCounts(brews);
  if (!c.length) return '';
  const max = c[0].n;
  return `<div class="card col"><div class="stitle">${ic('flask')}${t('Arômes perçus')}</div>${c.map((x) => `<div class="flbar"><span>${E(x.name)}</span><i style="width:${Math.max(8, (x.n / max) * 100)}%;background:${x.color}"></i><b>${x.n}</b></div>`).join('')}</div>`;
}
function evoCard(coffee) {
  const setup = currentSetup();
  const mine = D().brews.filter((b) => b.coffee_id === coffee.id && (!U.hist.method || b.method_id === U.hist.method));
  const counts = {};
  for (const b of mine) counts[b.method_id] = (counts[b.method_id] || 0) + 1;
  const mid = U.hist.method || Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!mid) return '';
  const g = evolution(mine.filter((b) => b.method_id === mid), grinderName(setup));
  return g ? `<div class="card col"><div class="stitle">${ic('flask')}${t('Évolution')} · ${E(mName(methodOf(mid)))}</div>${g}</div>` : '';
}
function history() {
  const d = D();
  const coffee = currentCoffee();
  const many = d.people.length > 1;
  const H = U.hist;
  const searching = !!H.q.trim();
  const scope = searching ? 'all' : H.scope; // une recherche porte sur tous les cafés
  let list = searchBrews(d, H.q, { methodId: H.method, minRating: H.best ? 4 : 0, milky: H.milk }).filter((b) => (scope === 'all' || b.coffee_id === coffee?.id) && (H.who === 'all' || b.user_id === me())).slice(0, 200);
  if (H.best) list = [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0) || String(b.brewed_at).localeCompare(String(a.brewed_at)));
  const usedMethods = [...new Set(d.brews.map((b) => b.method_id))].map(methodOf).filter(Boolean);
  let day = '';
  const rows = list
    .map((b) => {
      const m = methodOf(b.method_id);
      const setup = find('setups', b.setup_id);
      const dl = dayWord(b.brewed_at);
      // Les meilleures sont classées par note : la date passe dans la ligne.
      const h = !H.best && dl !== day ? `<div class="day">${E(dl)}</div>` : '';
      day = dl;
      const mine = b.user_id === me();
      const picked = H.cmp?.includes(b.id);
      if (H.cmp) return `${h}<button class="hrow pick ${picked ? 'on' : ''}" data-act="cmppick" data-v="${b.id}" aria-pressed="${picked}"><span class="tag">${picked ? ic('check') : E(methodTag(mName(m)))}</span><span class="grow2"><b>${E(find('coffees', b.coffee_id)?.name || '')}</b><span class="sm">${E(dl)}</span><span class="t1">${E([drinkName(m, b.params), summary(m, b.params, grinderName(setup))].filter(Boolean).join(' · '))}</span>${b.rating ? `<span class="rstars">${stars(b.rating)}</span>` : ''}</span></button>`;
      return `${h}<div class="hrow"><span class="tag">${E(methodTag(mName(m)))}</span><span class="grow2">${scope === 'all' ? `<b>${E(find('coffees', b.coffee_id)?.name || '')}</b>` : ''}${H.best ? `<span class="sm">${E(dl)}</span>` : ''}<span class="t1">${E([drinkName(m, b.params), summary(m, b.params, grinderName(setup))].filter(Boolean).join(' · '))}</span>${extraction(m, b.params) ? `<span class="sm">${E(extractionLine(m, b.params))}</span>` : ''}${b.rating ? `<span class="rstars" aria-label="${tn(b.rating, '{n} étoile', '{n} étoiles')}">${stars(b.rating)}</span>` : ''}${Object.keys(b.taste || {}).length ? `<span class="sm">${E(tasteLine(b.taste))}</span>` : ''}${(b.flavors || []).length ? `<span class="sm fl">${E(flavorLine(b.flavors))}</span>` : ''}${b.notes ? `<span class="sm">${E(b.notes)}</span>` : ''}</span><span class="rt">${many ? `<span class="who ${mine ? 'me' : ''}" title="${E(personName(b.user_id))}">${E((personName(b.user_id) || '?')[0].toUpperCase())}</span>` : ''}<button class="ib x" data-act="sharecup" data-v="${b.id}" aria-label="${t('Partager cette tasse')}">${ic('share')}</button>${mine ? `<button class="ib x" data-act="editbrew" data-v="${b.id}" aria-label="${t('Modifier cette tasse')}">${ic('edit')}</button><button class="ib x" data-act="delbrew" data-v="${b.id}" aria-label="${t('Supprimer cette tasse')}">${ic('trash')}</button>` : ''}</span></div>`;
    })
    .join('');
  const avg = scope === 'coffee' ? tasteAverage(list) : { n: 0 };
  const prof = avg.n && ratedCount(avg.values) >= 3 ? `<div class="card radarc">${radar([{ values: avg.values, cls: 'avg' }], t('Profil moyen'))}<div class="legend"><span class="avg">${tn(avg.n, 'Profil moyen · {n} tasse notée', 'Profil moyen · {n} tasses notées')}</span></div></div>` : '';
  const cards = [scope === 'coffee' && coffee && !H.best && !H.cmp && !H.milk ? evoCard(coffee) : '', H.cmp ? '' : prof, scope === 'coffee' && !H.cmp ? flavorCard(list) : ''].join('');
  return `${topMain(t('Historique'), `<button class="ib" data-act="go" data-v="stats" aria-label="${t('Statistiques')}">${ic('chart')}</button>`)}
${scope === 'coffee' && coffee ? `<span class="sm hcoffee">${E(coffee.name)}</span>` : ''}
<label class="search">${ic('search')}<input type="search" data-in="hq.q" value="${E(H.q)}" placeholder="${t('Café, torréfacteur, pays, arôme…')}" aria-label="${t('Rechercher')}" autocomplete="off"></label>
${usedMethods.length > 1 ? `<div class="chips"><button class="chip ${H.method ? '' : 'on'}" data-act="hmethod" data-v="">${t('Toutes les méthodes')}</button>${usedMethods.map((m) => `<button class="chip ${H.method === m.id ? 'on' : ''}" data-act="hmethod" data-v="${m.id}">${E(mName(m))}</button>`).join('')}</div>` : ''}
<div class="chips"><button class="chip ${scope === 'coffee' ? 'on' : ''}" data-act="hscope" data-v="coffee" ${searching ? 'disabled' : ''}>${t('Ce café')}</button><button class="chip ${scope === 'all' ? 'on' : ''}" data-act="hscope" data-v="all">${t('Tous les cafés')}</button><button class="chip ${H.best ? 'on' : ''}" data-act="hbest">★ ${t('Les meilleures')}</button>${H.milk || d.brews.some((b) => isMilky(b.params)) ? `<button class="chip ${H.milk ? 'on' : ''}" data-act="hmilk">${t('Avec lait ou tonic')}</button>` : ''}<button class="chip ${H.cmp ? 'on' : ''}" data-act="cmpmode">${t('Comparer')}</button>${many ? `<span class="vsep"></span><button class="chip ${U.hist.who === 'me' ? 'on' : ''}" data-act="hwho" data-v="me">${t('Moi')}</button><button class="chip ${U.hist.who === 'all' ? 'on' : ''}" data-act="hwho" data-v="all">${t('Foyer')}</button>` : ''}</div>
${H.cmp ? `<div class="note">${t(H.cmp.length ? 'Touche une deuxième tasse.' : 'Touche les deux tasses à comparer.')}</div>` : ''}
<div class="hs">${cards ? `<div class="hs-c">${cards}</div>` : ''}<div class="hs-l">${rows || (searching || H.milk || H.method ? `<div class="card empty"><b>${t('Aucune tasse ne correspond')}</b><span class="sm">${t('Essaie un autre mot, ou une autre méthode.')}</span></div>` : `<div class="card empty"><b>${t('Pas encore de tasse')}</b><span class="sm">${t('Chaque tasse enregistrée apparaît ici.')}</span></div>`)}</div></div>`;
}

/* ---------- réglages ---------- */
// Réglages : un accueil court, regroupé comme les réglages d'un téléphone (chaque ligne montre son état et ouvre
// une sous-page), puis une sous-page par thème. Les sous-pages sont des écrans « set-<page> » : Retour revient à
// l'accueil des réglages.
const setPage = () => (String(U.screen).startsWith('set-') ? U.screen.slice(4) : '');
function settings() {
  const d = D();
  const setup = currentSetup();
  const card = (icon, title, body) => `<div class="card col"><div class="stitle">${ic(icon)}${title}</div>${body}</div>`;
  const page = setPage();
  if (page) {
    const body = {
      compte: () => card('user', t('Mon compte'), `${field(t('Prénom'), 'p.name', myName(), { wide: true })}<span class="sm">${E(d.user?.email || '')}</span><button class="chip" data-act="signout">${t('Se déconnecter')}</button>`),
      postes: () => card('home', t('Postes café'), `${d.setups.map((s) => `<div class="row"><button class="radio ${setup?.id === s.id ? 'on' : ''}" data-act="picksetup" data-v="${s.id}" aria-label="${t('Poste actif : {name}', { name: E(s.name) })}"></button><span class="grow2"><span class="t1">${E(s.name)}</span><span class="sm">${E([s.grinder_builtin ? `${s.machine} (${t('moulin intégré')})` : s.machine, s.grinder_builtin ? '' : s.grinder, s.basket, setupMethods(s).map(mName).join(', ')].filter(Boolean).join(' · '))}</span></span><button class="ib" data-act="editsetup" data-v="${s.id}" aria-label="${t('Modifier {name}', { name: E(s.name) })}">${ic('edit')}</button></div>`).join('')}<button class="chip" data-act="newsetup">${ic('plus')}${t('Nouveau poste')}</button>`) + careCard(),
      comptoir: pseudoPage,
      avant: () => adminPage(spotPage),
      signal: () => adminPage(reportsPage),
      materiel: () => adminPage(gearPage),
      mesure: () => measurePage(setup),
      foyer: () => card('users', t('Foyer'), `${data.isOwner() ? field(t('Nom du foyer'), 'hh.rename', d.household?.name || '', { wide: true }) : `<b>${E(d.household?.name || '')}</b>`}
<span class="sm">${t('Pour partager tes cafés et tes recettes, donne ce code à l’autre personne : elle le saisit à la création de son compte. Ne le publie pas.')}</span>
<div class="code"><b>${E(fmtCode(d.household?.invite_code))}</b><button class="chip" data-act="copycode">${t('Copier')}</button></div>
${data.isOwner() ? `<button class="chip" data-act="newcode">${t('Changer le code (l’ancien ne marchera plus)')}</button>` : ''}
<div class="members">${d.people
    .map((p) => `<div class="row"><span class="who ${p.user_id === me() ? 'me' : ''}">${E((p.display_name || '?')[0].toUpperCase())}</span><span class="grow2"><span class="t1">${E(p.display_name || t('sans prénom'))}${p.user_id === me() ? ` ${t('(toi)')}` : ''}</span><span class="sm">${t(p.role === 'owner' ? 'propriétaire' : 'membre')}</span></span>${data.isOwner() && p.user_id !== me() ? `<button class="chip" data-act="removemember" data-v="${p.user_id}">${t('Retirer')}</button>` : ''}</div>`)
    .join('')}</div>`),
      communaute: () => card('globe', t('Communauté'), `<span class="sm">${t('Partager anonymement les recettes validées du foyer (moulin, méthode, café et torréfacteur, mouture, ratio, temps) pour que d’autres partent d’un bon réglage. Ni prénom, ni e-mail, ni notes : seules des médianes d’au moins 3 foyers sont montrées.')}</span>
${data.isOwner() ? `<label class="chk"><input type="checkbox" data-in="hh.share" ${d.household?.share_community ? 'checked' : ''}> ${t('Partager nos réglages avec la communauté')}</label>` : `<b>${t(d.household?.share_community ? 'Ce foyer partage ses réglages.' : 'Ce foyer ne partage pas ses réglages.')}</b><span class="sm">${t('Seul le propriétaire du foyer peut changer ce choix.')}</span>`}
<span class="sm">${t('Les réglages de la communauté te sont proposés dans tous les cas, si ton moulin est dans le catalogue commun.')}</span>`),
      recette: () => card('share', t('Recette partagée'), `<span class="sm">${t('Quelqu’un t’a envoyé une recette Coffeegeny ? Colle le lien ou le code ici.')}</span><label class="fld wide"><span>${t('Lien ou code')}</span><textarea rows="2" data-in="x.importtext">${E(U.importText || '')}</textarea></label><button class="chip" data-act="importpaste">${t('Voir la recette')}</button>`),
      rappels: () => notificationsAvailable() ? card('clock', t('Rappels'), `${notifStatus()}<label class="chk"><input type="checkbox" data-in="x.reminders" ${remindersOn() ? 'checked' : ''}> ${t('Me prévenir sur le téléphone')}</label><span class="sm">${t('Quand un café a fini son repos ou commence à vieillir, quand un paquet est presque vide, et quand un cold brew est prêt.')}</span><label class="chk"><input type="checkbox" data-in="x.weeknotice" ${D().profile?.week_notice === false ? '' : 'checked'}> ${t('Café de la semaine')}</label><span class="sm">${t('Une notification le lundi matin, quand un torréfacteur est mis en avant.')}</span>`) : '',
      langue: () => card('globe', t('Langue'), `<div class="chips">${[['', t('Automatique')], ...Object.entries(LANGS)].map(([k, l]) => `<button class="chip ${langPref() === k ? 'on' : ''}" data-act="setlang" data-v="${k}">${E(l)}</button>`).join('')}</div>${langPref() ? '' : `<span class="sm">${t('Celle du téléphone : {l}', { l: LANGS[lang()] })}</span>`}`),
      exports: () => card('download', t('Exports'), `<span class="sm">${t('Ton carnet en PDF à imprimer ou envoyer, et tes tasses et tes cafés en tableau (Excel, Numbers, Google Sheets).')}</span>
<div class="chips"><button class="chip" data-act="exppdf" ${U.busy ? 'disabled' : ''}>${t('Carnet PDF')}</button><button class="chip" data-act="expcsv" data-v="brews">${t('Tasses (CSV)')}</button><button class="chip" data-act="expcsv" data-v="coffees">${t('Cafés (CSV)')}</button></div>`),
      donnees: () => card('shield', t('Mes données'), `<span class="sm">${t('Hébergées en Irlande (Union européenne). Tu peux les récupérer ou tout effacer à tout moment.')}</span>
<div class="chips"><button class="chip" data-act="exportdata">${t('Exporter mes données')}</button><label class="chip filechip">${t('Restaurer une sauvegarde')}<input type="file" accept="application/json,.json" data-in="x.backup" hidden></label><button class="chip" data-act="go" data-v="privacy">${t('Confidentialité')}</button></div>
<div class="dzone"><span class="dz-t">${t('Zone sensible')}</span><button class="btn dng light" data-act="leavehouse">${ic('users')}${t('Quitter ce foyer')}</button><span class="sm">${t('Tes tasses restent dans le foyer.')}</span><button class="btn dng" data-act="deleteaccount">${ic('trash')}${t('Supprimer mon compte')}</button><span class="sm">${t('Définitif : ton compte et tes données sont effacés.')}</span></div>`),
    }[page];
    return `${topBack(t(SET_PAGES[page] || 'Réglages'))}${body ? body() : ''}`;
  }
  const ref = setup ? pumpRef(setup.id, d.pumps) : null;
  const measure = [t(MEASURE_MODES[measureMode()].label), ref && pumpAutoOn() ? t('pompe enregistrée') : ''].filter(Boolean).join(' · ');
  const n = d.people.length;
  const row = (page, icon, value) => `<button class="srow" data-act="go" data-v="set-${page}">${`<span class="stile">${ic(icon)}</span>`}<span class="sr-t"><b>${t(SET_PAGES[page])}</b>${value ? `<span class="sm">${E(value)}</span>` : ''}</span>${ic('right')}</button>`;
  const group = (label, rows) => `<div class="sgroup"><span class="sg-t">${label}</span><div class="slist">${rows.filter(Boolean).join('')}</div></div>`;
  return `${topMain(t('Réglages'))}
<button class="sprofile" data-act="go" data-v="set-compte"><span class="who me">${E((myName() || '?')[0].toUpperCase())}</span><span class="sr-t"><b>${E(myName() || t('sans prénom'))}</b><span class="sm">${E([d.household?.name, tn(n, '{n} membre', '{n} membres'), langPref() ? LANGS[langPref()] : ''].filter(Boolean).join(' · '))}</span></span>${ic('right')}</button>
${supa.isWeb() ? webCard() : ''}
<div class="sgs">${group(t('Mon café'), [row('postes', 'home', setup ? [setup.name, setup.machine, setup.grinder].filter(Boolean).join(' · ') : ''), row('mesure', 'clock', measure)])}
${group(t('Partage'), [row('comptoir', 'cup', U.cpt.me ? U.cpt.me.handle : t('Pour publier tes tasses au comptoir')), row('foyer', 'users', [tn(n, '{n} membre', '{n} membres'), t('code d’invitation')].join(' · ')), row('communaute', 'globe', d.household?.share_community ? t('Partage des réglages activé') : t('Partage des réglages désactivé')), row('recette', 'share', t('Coller un lien ou un code'))])}
${group(t('Sur cet appareil'), [notificationsAvailable() ? row('rappels', 'bell', remindersOn() ? t('Activés') : t('Désactivés')) : '', row('langue', 'lang', langPref() ? LANGS[langPref()] : t('Automatique'))])}
${group(t('Mes données'), [row('exports', 'download', t('Carnet PDF, tasses et cafés en CSV')), row('donnees', 'shield', t('Sauvegarde, restauration, suppression'))])}
${U.cpt.admin ? adminGroup(row) : ''}
${card('info', `Coffeegeny ${E(VERSION)}`, `<span class="sm">${t('Pas de mise à jour à installer : Coffeegeny se met à jour toute seule.')}</span><button class="lnk" data-act="opennews">${t('Voir les nouveautés')}</button><button class="lnk" data-act="demo" data-v="settings">${t('Revoir la démo')}</button>${credits()}`)}</div>
<p class="sm ctr">Coffeegeny by GenyusLabs</p>`;
}
// Nouveautés : après une mise à jour (versions pas encore vues) ou à la demande (toutes).
function newsSheet() {
  const lng = lang() === 'en' ? 'en' : 'fr';
  return `<div class="scrim" data-act="closesheet"></div><div class="sheet" role="dialog" aria-label="${t('Nouveautés')}"><span class="grab"></span>
<div class="upd-head">${logo(44)}<div><h2>${t('Nouveautés')}</h2><span class="sm">${t('Coffeegeny est à jour : version {v}', { v: E(VERSION) })}</span></div></div>
<div class="upd-list">${U.news.map((r) => `<h3 class="upd-v">${E(r.v)} · <span>${E(r[lng].title)}</span></h3><ul class="upd-notes">${r[lng].notes.map((n) => `<li>${E(n).replace(/https:\/\/\S+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`)}</li>`).join('')}</ul>`).join('')}</div>
<button class="btn big" data-act="closesheet">${t('C’est parti')}</button></div>`;
}
// Peut-on recharger l'appli sans rien faire perdre ? Demandé par update.js avant de passer à une nouvelle version.
// Appli à l'écran : seulement depuis l'accueil ; en arrière-plan : aussi depuis les écrans de consultation.
function quiet(hidden) {
  if (U.sheet || U.ask || U.twin || U.cal || U.busy || document.activeElement?.closest?.('input, textarea, select')) return false;
  if (['matin', 'loading'].includes(U.screen)) return true;
  if (U.screen === 'auth') return !U.auth.email && !U.auth.password && U.auth.mode !== 'newpw';
  return hidden && ['comptoir', 'cafes', 'history', 'settings', 'stats', 'compare', 'privacy'].includes(U.screen);
}

// Sous-page Mesure et chrono : comment on mesure, le chrono au bruit de la pompe, le bip du minuteur.
function measurePage(setup) {
  const opts = Object.entries(MEASURE_MODES)
    .filter(([k]) => k !== 'photo' || scalePhotoOk())
    .map(([k, m]) => `<button class="optc ${measureMode() === k ? 'on' : ''}" data-act="setmode" data-v="${k}" aria-pressed="${measureMode() === k}"><span class="stile">${ic({ chrono: 'clock', photo: 'camera', manual: 'edit' }[k])}</span><span class="sr-t"><b>${E(t(m.label))}</b><span class="sm">${E(t(m.hint))}</span></span><span class="optm">${measureMode() === k ? ic('check') : ''}</span></button>`)
    .join('');
  return `<div class="sgroup"><span class="sg-t">${t('Comment je mesure')}</span>${opts}</div>
${setup ? `<div class="sgroup"><span class="sg-t">${t('Chrono auto · espresso')}</span><div class="card col">${pumpCard(setup)}</div></div>` : ''}
<div class="sgroup"><span class="sg-t">${t('Minuteur guidé')}</span><div class="card col"><label class="chk"><input type="checkbox" data-in="x.sound" ${soundOn() ? 'checked' : ''}> ${t('Bip et vibration à chaque étape du minuteur')}</label></div></div>${canStayOn() ? `
<div class="sgroup"><span class="sg-t">${t('Écran')}</span><div class="card col"><label class="chk"><input type="checkbox" data-in="x.stayon" ${stayOn() ? 'checked' : ''}> ${t('Garder l’écran allumé pendant toute la préparation')}</label><span class="sm">${t('De l’écran du matin jusqu’au conseil après ta tasse, sur cet appareil. Sans toucher l’écran pendant 10 minutes, la veille normale revient. Pendant le chrono, l’écran reste toujours allumé.')}${micAsks() ? ` ${t('Il faut iOS ou iPadOS 18.4 au minimum.')}` : ''}</span></div></div>` : ''}`;
}

const today = () => new Date().toISOString().slice(0, 10);
const fmtCode = (c) => String(c || '').replace(/(.{4})(?=.)/g, '$1 ');

/* ---------- formulaires ---------- */
// Procédés d'un café : « Nature, Anaérobie ».
const procList = (p) => String(p || '').split(',').map((x) => x.trim()).filter(Boolean);
const isBlend = (p) => procList(p).some((x) => ['assemblage', 'blend'].includes(norm(x)));
// Composition d'un assemblage : origine et pourcentage, une ligne par café.
function blendBlock(F) {
  const rows = F.blend?.length ? F.blend : [{ name: '', pct: '' }];
  const total = blendTotal(rows);
  return `<div class="sec">${t('Composition de l’assemblage')}</div>
${rows.map((r, i) => `<div class="grid2 blendrow">${field(t('Origine'), `bl.${i}.name`, r.name, { ph: t('Brésil') })}${field('%', `bl.${i}.pct`, r.pct, { mode: 'numeric', unit: '%', ph: '50' })}</div>`).join('')}
<div class="chips"><button class="chip dash" data-act="blendadd">${ic('plus')}${t('Ajouter une origine')}</button>${total ? `<span class="sm ${total === 100 ? '' : 'low'}">${t('Total : {n} %', { n: total })}</span>` : ''}</div>`;
}
// Photo du paquet : miniature, prise ici ou gardée de la lecture d'étiquette.
function photoBlock(F) {
  const img = F.photo ? `<img class="bagph" src="data:image/jpeg;base64,${F.photo}" alt="${t('Photo du paquet')}">` : '';
  const loading = F.photo === undefined && F.id ? `<span class="sm">${t('Chargement…')}</span>` : '';
  // Sans appareil photo natif (version web) : choix d'une image, réduite en miniature dans le navigateur.
  const btns = ocr.available()
    ? `<button class="chip" data-act="photosrc" data-v="bagphoto">${ic('camera')}${t(F.photo ? 'Reprendre la photo' : 'Photo du paquet')}</button>`
    : supa.isWeb()
      ? `<label class="chip filechip">${ic('camera')}${t(F.photo ? 'Reprendre la photo' : 'Photo du paquet')}<input type="file" accept="image/*" data-in="x.bagphoto" hidden></label>`
      : '';
  const rm = F.photo ? `<button class="chip" data-act="bagphotorm">${ic('trash')}${t('Retirer')}</button>` : '';
  return img || loading || btns ? `<div class="photo">${img}${loading}<div class="chips">${btns}${rm}</div></div>` : '';
}
function coffeeForm() {
  const F = U.form;
  const d = D();
  const scanBtn = ocr.available() ? `<button class="btn ${F.id ? 'sec' : ''} scan" data-act="photosrc" data-v="scanlabel" ${U.busy ? 'disabled' : ''}>${ic('camera')}${t(F.id ? 'Relire l’étiquette' : 'Photographier l’étiquette')}</button>` : '';
  return `${topBack(t(F.id ? 'Fiche café' : 'Nouveau café'))}
${F.id ? '' : scanBtn}
${U.reading ? `<div class="note" role="status">${ic('camera')}<span>${t('Lecture de l’étiquette… La première fois, le lecteur se télécharge (14 Mo), puis il reste sur le téléphone.')}</span></div>` : ''}
${F.scanned?.length ? `<div class="note ok">${ic('check')}<span>${t('Lu sur l’étiquette : vérifie les champs en vert avant d’enregistrer.')}</span></div>` : ''}
${field(t('Nom du café'), 'c.name', F.name, { wide: true, ph: 'Burundi Kayanza Shikankoni' })}
${field(t('Torréfacteur'), 'c.roaster', F.roaster, { wide: true, list: 'roasters', ph: 'Les Cafés Félix' })}<datalist id="roasters">${d.roasters.map((r) => `<option value="${E(r.name)}">`).join('')}</datalist>
<div class="sec">${t('Paquet')}<span class="sm">${t('facultatif')}</span></div>
${photoBlock(F)}
<div class="grid2">${dateField(t('Torréfié le'), 'c.roast_date', F.roast_date, 'past')}${field(t('Poids du paquet'), 'c.bag_weight', F.bag_weight, { mode: 'numeric', unit: 'g', ph: '250' })}</div>
<div class="grid2">${field(t('Prix du paquet'), 'c.price', F.price, { mode: 'decimal', unit: '€', ph: '14,50' })}${(() => { const c = costPerCup({ price: num(F.price), bag_weight: num(F.bag_weight) }, usualOf(F).dose); return c !== null ? `<div class="cost"><span class="sm">${t('La tasse')}</span><b>${E(money(c))}</b></div>` : '<span></span>'; })()}</div>
${(() => { const f = freshOf(F, usualOf(F).methodId); return f ? `<span class="sm fr ${f.phase}">${tn(f.days, 'Torréfié il y a {n} jour', 'Torréfié il y a {n} jours')} · ${E(freshLine(f).split(' · ').slice(1).join(' · '))}${helpBtn('fresh')}</span>` : ''; })()}
${F.id ? `<div class="grid2">${field(t('Il reste'), 'c.left', F.left, { mode: 'numeric', unit: 'g', ph: t('non suivi') })}<button class="btn sec" data-act="newbag">${ic('plus')}${t('Nouveau paquet')}</button></div><span class="sm">${t('Le reste baisse tout seul de la dose de chaque tasse ; corrige-le si besoin.')}</span>` : ''}
${
  F.more || F.id
    ? `<div class="grid2">${field(t('Pays'), 'c.country', F.country)}${field(t('Région'), 'c.region', F.region)}</div>
${field(t('Procédé'), 'c.process', F.process, { wide: true, ph: t('un ou plusieurs') })}<div class="chips" role="group" aria-label="${t('Procédé')}">${PROCESSES.map((p) => { const on = procList(F.process).some((x) => [norm(p), norm(t(p))].includes(norm(x))); return `<button class="chip ${on ? 'on' : ''}" data-act="proc" data-v="${E(p)}" aria-pressed="${on}">${E(t(p))}</button>`; }).join('')}</div>
<div class="grid2">${field(t('Altitude'), 'c.altitude', F.altitude, { ph: '1 800 m' })}${field(t('Score SCA'), 'c.sca', F.sca, { mode: 'decimal' })}</div>
<div class="grid2">${field(t('Variété'), 'c.variety', F.variety)}${field(t('Torréfaction'), 'c.roast', F.roast, { ph: t('moyenne') })}</div>
${field(t('Producteur ou ferme'), 'c.producer', F.producer, { wide: true })}
<div class="grid2">${field(t('Lot'), 'c.lot', F.lot)}${field(t('Récolte'), 'c.harvest', F.harvest, { ph: '2025/26' })}</div>
${isBlend(F.process) || (F.blend || []).length ? blendBlock(F) : ''}
${field(t('Espèce'), 'c.species', F.species, { wide: true, ph: t('100 % Arabica') })}
<label class="fld wide"><span>${t('Profil aromatique')}</span><textarea rows="2" data-in="c.profile">${E(F.profile)}</textarea></label>
<label class="fld wide"><span>${t('Notes')}</span><textarea rows="2" data-in="c.notes">${E(F.notes)}</textarea></label>
<label class="chk${F.scanned?.includes('decaf') ? ' scanned' : ''}"><input type="checkbox" data-in="c.decaf" ${F.decaf ? 'checked' : ''}> ${t('Décaféiné')}</label>`
    : `<button class="lnk" data-act="cmore">${t('Ajouter origine, procédé, profil…')}</button>`
}
<button class="btn big" data-act="savecoffee" ${U.busy ? 'disabled' : ''}>${ic('check')}${t('Enregistrer')}</button>
${F.id ? `<button class="btn sec" data-act="sharecafe" ${U.busy ? 'disabled' : ''}>${ic('share')}${t('Partager ce café')}</button>${scanBtn}<button class="btn sec" data-act="coffeedone">${t(F.status === 'done' ? 'Remettre en cours' : 'Paquet terminé')}</button>${data.canDelete(F) ? `<button class="btn dng" data-act="delcoffee">${ic('trash')}${t('Supprimer ce café')}</button>` : ''}` : ''}`;
}

// Étapes du minuteur guidé : celles proposées d'après la recette, ou les tiennes.
function stepsEditor(F, m) {
  const p = cleanParams(m, F.params);
  if (!F.steps) {
    const def = defaultSteps(m, p);
    return `<div class="sec">${t('Étapes du minuteur')}<span class="sm">${t(def.length ? 'proposées' : 'aucune')}</span></div>
${def.length ? `<div class="steplist">${def.map((s) => `<div class="row"><b class="tm">${fmtTime(s.at)}</b><span>${E(stepLabel(s))}</span></div>`).join('')}</div>` : ''}
<button class="chip" data-act="stepsedit">${ic('edit')}${t(def.length ? 'Personnaliser les étapes' : 'Ajouter des étapes')}</button>`;
  }
  return `<div class="sec">${t('Étapes du minuteur')}<span class="sm">${t('personnalisées')}</span></div>
${F.steps.map((s, i) => `<div class="steprow"><label class="fld"><span>${t('À')}</span><span class="fv"><input type="text" inputmode="numeric" data-in="st.${i}.at" value="${E(s.at)}" placeholder="0:30"></span></label><label class="fld grow2"><span>${t('Étape')}</span><span class="fv"><input type="text" data-in="st.${i}.text" value="${E(s.text)}" placeholder="${t('Verse l’eau')}" list="steptexts"></span></label><label class="fld"><span>${t('Eau')}</span><span class="fv"><input type="text" inputmode="numeric" data-in="st.${i}.water" value="${E(s.water ?? '')}"><i>g</i></span></label><button class="ib x" data-act="stepdel" data-v="${i}" aria-label="${t('Supprimer')}">${ic('trash')}</button></div>`).join('')}
<datalist id="steptexts">${STEP_KEYS.map((k) => `<option value="${E(stepLabel({ key: k }))}">`).join('')}</datalist>
<div class="chips"><button class="chip dash" data-act="stepadd">${ic('plus')}${t('Ajouter une étape')}</button><button class="chip" data-act="stepsreset">${t('Revenir aux étapes proposées')}</button></div>`;
}
// Curseur du ratio : [mini, maxi, pas], élargi si la recette sort des clous.
const RATIOS = { 'm-espresso': [1, 4, 0.1], 'm-moka': [5, 14, 0.5], 'm-aeropress': [5, 18, 0.5], 'm-coldbrew': [4, 16, 0.5], 'm-turc': [6, 14, 0.5] };
function ratioRange(m, p) {
  const [lo, hi, st] = RATIOS[m.base || m.id] || [10, 20, 0.5];
  const r = ratioOf(m, p) || lo;
  return [Math.min(lo, Math.floor(r)), Math.max(hi, Math.ceil(r)), st];
}
// La tasse, à l'échelle : le café en bas, l'ajout au-dessus.
function drinkHead(m, p) {
  const kind = kindOf(p);
  const c = coffeeIn(m, p);
  const add = kind ? num(p[kind]) : 0;
  const full = Math.max(240, (c + add) * 1.12);
  const pc = (g) => `${((g / full) * 100).toFixed(1)}%`;
  const foam = kind === 'milk' && isStrong(m) ? (num(p.foam) ? 14 : 4) : 0;
  return `<div class="glass" aria-hidden="true"><i class="fo" style="height:${foam}%"></i><i class="${kind}" style="height:${pc(add)}"></i><i class="cof" style="height:${pc(c)}"></i>${p.iced ? '<u></u><u></u>' : ''}</div><div class="dkt"><b class="dk-n">${E(shortName(m, p))}</b><b>${E(headline(m, p))}</b><span class="sm">${E(drinkLine(m, p) || t('nature'))}</span></div>`;
}
const drinkNames = (m, p) => milkChoices(m, p).map((d) => `<button class="${d.on ? 'on' : ''}" data-act="dkname" data-v="${d.milk}:${d.foam}" aria-pressed="${d.on}">${E(d.name)}</button>`).join('');
// Pendant qu'un curseur glisse, on ne redessine que ce qui change (le curseur resterait sinon coincé).
function drinkLive(from) {
  const F = U.form;
  const m = methodOf(F.method_id);
  const p = cleanParams(m, F.params);
  const kind = kindOf(p);
  const put = (id, html) => document.getElementById(id) && (document.getElementById(id).innerHTML = html);
  put('dkhead', drinkHead(m, p));
  put('dknames', drinkNames(m, p));
  put('rratio', E(fmtRatio(ratioOf(m, p)) || '–'));
  const val = { 'dk.dose': F.params.dose, 'fp.dose': F.params.dose, 'fp.out': F.params.out, 'fp.water': F.params.water, 'dk.ratio': ratioOf(m, p), 'dk.add': kind && fr(num(p[kind]), 1), 'dk.addr': kind && num(p[kind]) };
  for (const [k, v] of Object.entries(val)) {
    const el = k !== from && root.querySelector(`[data-in="${k}"]`);
    if (el && v !== null && v !== undefined) el.value = v;
  }
}
// Changer la dose garde le ratio ; changer le ratio garde la dose.
function setRatio(F, dose, ratio) {
  const m = methodOf(F.method_id);
  if (!(dose > 0) || !(ratio > 0)) return;
  F.params.dose = fr(tenth(dose), 1);
  F.params[m.ratio === 'out' ? 'out' : 'water'] = m.ratio === 'out' ? fr(tenth(dose * ratio), 1) : fr(Math.round(dose * ratio), 0);
}
const formRatio = (F) => {
  const m = methodOf(F.method_id);
  return ratioOf(m, cleanParams(m, F.params)) || F.ratio || ratioOf(m, defaultsOf(m.id));
};
function recipeForm() {
  const F = U.form;
  const setup = find('setups', F.setup_id) || currentSetup();
  const m = methodOf(F.method_id);
  const coffee = find('coffees', F.coffee_id);
  wantCommunity(coffee, m.id, setup);
  const rows = U.comm[commKey(coffee, m.id, setup)] || [];
  const cr = rows.find((x) => x.scope === 'coffee') || rows.find((x) => x.scope === 'grinder');
  const comm = cr
    ? `<div class="note comm">${ic('users')}<span><b>${t(cr.scope === 'coffee' ? 'La communauté, pour ce café' : 'La communauté, avec ce moulin')}</b> · ${[`${E(grinderName(setup))} ${fr(Number(cr.grind), 2)}`, cr.ratio ? `1:${fr(Number(cr.ratio), 1)}` : '', cr.secs ? fmtTime(Math.round(Number(cr.secs))) : ''].filter(Boolean).join(' · ')} <span class="sm">(${tn(cr.households, '{n} foyer', '{n} foyers')})</span></span></div>`
    : '';
  const p = cleanParams(m, F.params);
  const kind = kindOf(p);
  const [lo, hi, st] = ratioRange(m, p);
  const more = F.more ?? num(p.grind) === null; // sans mouture connue, les réglages s'ouvrent tout seuls
  const line = [num(p.grind) !== null ? `${grinderName(setup)} ${fr(num(p.grind), 2)}` : t('mouture à renseigner'), m.clock === 'time' ? `${F.target_lo || m.target?.[0] || ''}–${F.target_hi || m.target?.[1] || ''} s` : m.clock && p[m.clock] ? fmtTime(p[m.clock]) : '', num(p.temp) ? `${fr(num(p.temp), 0)} °C` : ''].filter((x) => x && x !== '– s').join(' · ');
  return `${topBack(t(F.id ? 'Ma recette' : 'Nouvelle recette'))}
<span class="sm">${E(coffee?.name || '')} · ${E(setup?.name || '')}</span>
${F.id || setupMethods(setup).length < 2 ? '' : `<div class="seg" role="tablist" aria-label="${t('Méthode')}">${setupMethods(setup).map((x) => `<button role="tab" class="${x.id === m.id ? 'on' : ''}" data-act="rmethod" data-v="${x.id}">${E(mName(x))}</button>`).join('')}</div>`}
<div class="dkh" id="dkhead" aria-live="polite">${drinkHead(m, p)}</div>
<div class="card col dkc"><div class="line"><b>${t('Café')}</b><div class="dks"><button class="sb" data-act="dkdose" data-v="-1" aria-label="${t('Moins')}">−</button><span class="fv"><input type="text" inputmode="decimal" data-in="dk.dose" value="${E(F.params.dose ?? '')}" aria-label="${t('Dose de café')}"><i>g</i></span><button class="sb" data-act="dkdose" data-v="1" aria-label="${t('Plus')}">+</button></div></div>
<input type="range" data-in="dk.ratio" min="${lo}" max="${hi}" step="${st}" value="${ratioOf(m, p) || lo}" aria-label="${t('Ratio')}">
<div class="line sm"><span>${m.ratio === 'out' ? t('Court') : t('Corsé')}</span><span><b id="rratio">${E(fmtRatio(ratioOf(m, p)) || '–')}</b>${helpBtn('ratio')}</span><span>${m.ratio === 'out' ? t('Allongé') : t('Léger')}</span></div></div>
<div class="card col dkc"><div class="line"><b>${t('J’ajoute')}</b>${kind ? `<span class="fv"><input type="text" inputmode="decimal" data-in="dk.add" value="${E(fr(num(p[kind]), 1))}" aria-label="${t('Quantité ajoutée')}"><i>g</i></span>` : ''}</div>
<div class="dkk">${['', ...addsOf(m)].map((k) => `<button class="chip ${k === kind ? 'on' : ''}" data-act="dkkind" data-v="${k}" aria-pressed="${k === kind}">${{ '': t('Rien'), milk: t('Lait'), added: t('Eau'), tonic: t('Tonic') }[k]}</button>`).join('')}</div>
${kind ? `<input type="range" data-in="dk.addr" min="5" max="${addMax(m, p, kind)}" step="5" value="${num(p[kind])}" aria-label="${t('Quantité ajoutée')}"><div class="dkn" id="dknames">${drinkNames(m, p)}</div>` : ''}
<label class="chk"><input type="checkbox" data-in="dk.iced" ${p.iced ? 'checked' : ''}> ${t('Sur glaçons')}</label></div>
<button class="card flrow" data-act="dkmore" aria-expanded="${more}"><span class="grow2"><b>${t('Mouture, temps, température')}</b><span class="sm">${E(line)}</span></span>${ic(more ? 'up' : 'down')}</button>
${more ? `${comm}
${field(t('Nom'), 'f.variant', F.variant, { wide: true, ph: autoName(m, p) })}
<div class="chips">${Object.entries(STATUS).map(([k, l]) => `<button class="chip ${F.status === k ? 'on' : ''}" data-act="rstatus" data-v="${k}">${t(l)}</button>`).join('')}</div>
<div class="grid2">${m.fields
    .map((k) => {
      const f = FIELDS[k];
      const label = k === 'grind' ? grinderName(setup) : t(f.label);
      if (f.type === 'bool') return `<label class="fld chkf"><span>${E(label)}</span><input type="checkbox" data-in="fp.${k}" ${F.params[k] ? 'checked' : ''}></label>`;
      return field(label, 'fp.' + k, F.params[k], { mode: f.type === 'text' ? 'text' : 'decimal', unit: f.type === 'time' ? (k === 'steep' ? 'min:s' : 's') : f.unit, help: HELP[k] ? k : null });
    })
    .join('')}</div>
${m.clock === 'time' ? `<div class="grid2">${field(t('Temps cible mini'), 'f.target_lo', F.target_lo, { mode: 'numeric', unit: 's', ph: String(m.target?.[0] ?? ''), help: 'target' })}${field(t('Temps cible maxi'), 'f.target_hi', F.target_hi, { mode: 'numeric', unit: 's', ph: String(m.target?.[1] ?? '') })}</div>` : ''}
${m.clock ? stepsEditor(F, m) : ''}
<label class="fld wide"><span>${t('Notes')}</span><textarea rows="3" data-in="f.notes">${E(F.notes)}</textarea></label>` : ''}
<button class="btn big" data-act="saverecipe" ${U.busy ? 'disabled' : ''}>${ic('check')}${t('Enregistrer')}</button>
${F.id ? `<button class="btn sec" data-act="sheet" data-v="share">${ic('share')}${t('Partager cette recette')}</button>` : ''}
${F.id && data.canDelete(F) ? `<button class="btn dng" data-act="delrecipe">${ic('trash')}${t('Supprimer la recette')}</button>` : ''}`;
}

// Modèles du catalogue commun proposés sous le champ.
function gearHits(kind) {
  const v = String(U.form[kind] || '').trim();
  if (v.length < 2 || findGear(D().catalog, kind, v)) return '';
  if (gearAsked(v)) return '';
  return gearRows(kind, v, (x) => `<button type="button" class="wrow" data-act="gearpick" data-v="${kind}" data-g="${E(x)}"><span class="grow2">${E(x)}</span></button>`);
}
// Une correction déjà proposée (« tu voulais dire… ») remplace la liste.
const gearBox = (kind) => `<div class="wlist" id="gs-${kind}">${gearSuggest(D().catalog, kind, U.form[kind]) ? '' : gearHits(kind)}</div>`;
// Moulin choisi dans le catalogue : ses caractéristiques connues remplissent la graduation laissée vide.
function gearFill(F) {
  const g = findGear(D().catalog, 'grinder', formGrinder(F));
  if (!g) return;
  if (g.stepless !== null && g.stepless !== undefined) F.grind_stepless = g.stepless;
  if (!g.stepless && g.grind_step) F.grind_step = fr(Number(g.grind_step), 2);
  if (g.grind_min !== null && g.grind_max !== null && F.grind_min === '' && F.grind_max === '') Object.assign(F, { grind_min: fr(Number(g.grind_min), 2), grind_max: fr(Number(g.grind_max), 2) });
  if (g.coarser_up !== null && g.coarser_up !== undefined) F.coarser_up = g.coarser_up;
}
// Nom du moulin saisi dans le formulaire de poste : celui de la machine quand le moulin y est intégré.
const blankCoffee = () => ({ id: null, name: '', roaster: '', country: '', region: '', process: '', altitude: '', sca: '', variety: '', roast: '', species: '', profile: '', notes: '', decaf: false, roast_date: '', bag_weight: '', price: '', producer: '', lot: '', harvest: '', blend: [], photo: '', photoChanged: false, status: 'active', more: false, scanned: [] });
const formGrinder = (F) => (F.grinder_builtin ? F.machine : F.grinder);
function gearNote(F) {
  const fields = [['grinder', formGrinder(F)], ['machine', F.machine]].filter(([k, v], i, all) => String(v || '').trim() && !findGear(D().catalog, k, v) && !(i === 1 && F.grinder_builtin && all[0][1] === v));
  // Nom proche d'un modèle du catalogue (mot oublié, faute de frappe) : on propose le bon nom, d'un appui.
  const close = fields.map(([k, v]) => [k, v, gearSuggest(D().catalog, k, v)]).filter(([, , g]) => g);
  const unknown = fields.filter(([k]) => !close.some(([c]) => c === k));
  const tips = close
    .map(([k, v, g]) => `<span class="sm gearsug">${t('« {x} » : tu voulais dire « {y} » ?', { x: E(String(v).trim()), y: E(gearLabel(g)) })} <button class="chip on" data-act="gearpick" data-v="${k === 'grinder' && !F.grinder_builtin ? 'grinder' : 'machine'}" data-g="${E(gearLabel(g))}">${t('Oui, c’est ça')}</button></span>`)
    .join('');
  if (!unknown.length) return tips || (formGrinder(F) && findGear(D().catalog, 'grinder', formGrinder(F)) ? `<span class="sm">${ic('check')} ${t('Moulin du catalogue commun : ses réglages pourront être comparés à ceux de la communauté.')}</span>` : '');
  if (unknown.some(([, v]) => !gearAsked(v))) return `${tips}<span class="sm">${t('Choisis ton modèle dans la liste : ses graduations se remplissent toutes seules.')}</span>`;
  return `${tips}<span class="sm">${t('{x} n’est pas encore dans notre catalogue : ajout demandé. En attendant, ce poste marche normalement, et il se mettra à jour tout seul.', { x: unknown.map(([, v]) => `« ${E(String(v).trim())} »`).join(t(' et ')) })}</span>`;
}
function setupForm() {
  const F = U.form;
  return `${topBack(t(F.id ? 'Poste café' : 'Nouveau poste'))}
${field(t('Nom du poste'), 's.name', F.name, { wide: true, ph: t('Cuisine') })}
${field(t('Machine'), 's.machine', F.machine, { wide: true, ph: 'Lelit Anna PL41EM' })}${gearBox('machine')}
<label class="chk"><input type="checkbox" data-in="s.grinder_builtin" ${F.grinder_builtin ? 'checked' : ''}> ${t('Moulin intégré à la machine')}</label>
${F.grinder_builtin ? `<span class="sm">${t('Le moulin de la machine se règle comme un moulin à part : indique ses crans et sa graduation ci-dessous.')}</span>` : `${field(t('Moulin'), 's.grinder', F.grinder, { wide: true, ph: 'DF DF54' })}${gearBox('grinder')}`}
${gearNote(F)}
<div class="chips"><button class="chip ${F.grind_stepless ? '' : 'on'}" data-act="stepless" data-v="">${t('À crans')}</button><button class="chip ${F.grind_stepless ? 'on' : ''}" data-act="stepless" data-v="1">${t('Sans cran (stepless)')}</button></div>
${F.grind_stepless ? `<span class="sm">${t('Réglage continu : précision au dixième.')}${helpBtn('grinder')}</span>` : field(t('Taille d’un cran'), 's.grind_step', F.grind_step, { wide: true, mode: 'decimal', ph: '0,5', help: 'grinder' })}
<div class="grid2">${field(t('Graduation mini'), 's.grind_min', F.grind_min, { mode: 'decimal', ph: '0', help: 'grind_range' })}${field(t('Graduation maxi'), 's.grind_max', F.grind_max, { mode: 'decimal', ph: '90' })}</div>
<span class="sm">${t('Les chiffres extrêmes du moulin : ils fixent l’ampleur des corrections. L’appli apprend ensuite, tasse après tasse, combien de secondes fait gagner un réglage.')}</span>
<label class="chk"><input type="checkbox" data-in="s.coarser_up" ${F.coarser_up ? 'checked' : ''}> ${t('Un chiffre plus haut donne une mouture plus grosse')}</label>
<div class="sec">${t('Matériel')}<span class="sm">${t('facultatif')}</span></div>
${field(t('Panier'), 's.basket', F.basket, { wide: true, list: 'baskets', ph: t('Double 18 g') })}<datalist id="baskets">${BASKETS.map((b) => `<option value="${E(t(b))}">`).join('')}</datalist>
${field(t('Eau'), 's.water', F.water, { wide: true, list: 'waters', ph: t('Filtrée') })}<datalist id="waters">${WATERS.map((w) => `<option value="${E(t(w))}">`).join('')}</datalist>
${field(t('Balance'), 's.scale', F.scale, { wide: true, ph: 'Timemore Black Mirror' })}
<label class="chk"><input type="checkbox" data-in="s.refractometer" ${F.refractometer ? 'checked' : ''}> ${t('J’ai un réfractomètre : mesurer le TDS et l’extraction')}</label>
<div class="sec">${t('Méthodes utilisées ici')}</div>
<div class="chips">${allMethods().map((m) => `<button class="chip ${F.methods.includes(m.id) ? 'on' : ''}" data-act="smethod" data-v="${m.id}">${E(mName(m))}</button>`).join('')}<button class="chip dash" data-act="newmethod">${ic('plus')}${t('Méthode perso')}</button></div>
${F.newm ? `<div class="card col">${field(t('Nom de la méthode'), 'nm.name', F.newm.name, { wide: true, ph: 'Origami, Hario Switch…' })}<span class="sm">${t('Sur le modèle de :')}</span><div class="chips">${METHODS.map((m) => `<button class="chip ${F.newm.base === m.id ? 'on' : ''}" data-act="nmbase" data-v="${m.id}">${E(mName(m))}</button>`).join('')}</div><span class="sm">${t('Elle reprend ses champs, son ratio et son chrono.')}</span><button class="btn sec" data-act="addmethod" ${U.busy ? 'disabled' : ''}>${ic('plus')}${t('Ajouter cette méthode')}</button></div>` : ''}
${D().custom_methods.length ? `<div class="members">${D().custom_methods.map((r) => `<div class="row"><span class="grow2"><span class="t1">${E(r.name)}</span><span class="sm">${t('sur le modèle de {m}', { m: mName(methodOf(r.base_method)) })}</span></span>${data.canDelete(r) ? `<button class="ib x" data-act="delmethod" data-v="${r.id}" aria-label="${t('Supprimer {name}', { name: E(r.name) })}">${ic('trash')}</button>` : ''}</div>`).join('')}</div>` : ''}
<button class="btn big" data-act="savesetup" ${U.busy ? 'disabled' : ''}>${ic('check')}${t('Enregistrer')}</button>
${F.id && data.canDelete(F) ? `<button class="btn dng" data-act="delsetup">${ic('trash')}${t('Supprimer ce poste')}</button>` : ''}`;
}

/* ---------- statistiques et bilan ---------- */
function statsScreen() {
  const d = D();
  // En janvier, l'année est encore presque vide : on ouvre sur les 30 derniers jours.
  const S = (U.stats ||= { period: new Date().getMonth() ? 'year' : '30', who: 'all' });
  const now = new Date();
  const from = S.period === '30' ? new Date(+now - 30 * 86400000) : S.period === 'year' ? new Date(now.getFullYear(), 0, 1) : null;
  const st = computeStats(d, { from, who: S.who === 'me' ? me() : 'all' });
  const many = d.people.length > 1;
  const tile = (v, l) => `<div class="stile"><b>${v}</b><span class="sm">${E(l)}</span></div>`;
  const bars = (title, rows, label = (x) => x.key) => {
    if (!rows.length) return '';
    const max = rows[0].count;
    return `<div class="card col"><div class="stitle">${title}</div>${rows.map((x) => `<div class="flbar"><span>${E(label(x))}</span><i style="width:${Math.max(6, (x.count / max) * 100)}%;background:var(--brand)"></i><b>${x.count}</b></div>`).join('')}</div>`;
  };
  if (!st.cups) return `${topBack(t('Statistiques'))}${statsChips(S, many)}<div class="card empty"><b>${t('Pas encore de tasse sur cette période')}</b></div>`;
  return `${topBack(t('Statistiques'))}
${statsChips(S, many)}
<div class="stiles">${tile(st.cups, tn(st.cups, 'tasse', 'tasses'))}${tile(fr(st.perWeek, 1), t('par semaine'))}${tile(st.grams >= 1000 ? `${fr(st.grams / 1000, 2)} kg` : `${st.grams} g`, t('de café'))}${st.priced ? tile(E(money(st.spent)), t('dépensés')) : ''}${st.perCup !== null ? tile(E(money(st.perCup)), t('la tasse en moyenne')) : ''}${st.caffeinePerDay ? tile(`${st.caffeinePerDay} mg`, t('de caféine par jour de café')) : ''}${st.rating.n ? tile(`★ ${fr(st.rating.avg, 1)}`, t('note moyenne')) : ''}${tile(st.days, tn(st.days, 'jour de café', 'jours de café'))}</div>
${S.period !== '30' ? `<div class="card col"><div class="stitle">${ic('clock')}${t('Ton année {y}', { y: now.getFullYear() })}</div>${yearHeatmap(st.byDay, now.getFullYear())}<div class="legend heatl"><span>${t('moins')}</span><i class="h1"></i><i class="h2"></i><i class="h3"></i><i class="h4"></i><span>${t('plus')}</span></div></div>` : ''}
${spendCard(d, S)}
${st.best ? `<div class="card col"><div class="stitle">★ ${t('Ton meilleur café')}</div><b>${E(st.best.name)}</b><span class="sm">${t('{avg}/5 de moyenne sur {n} tasses notées', { avg: fr(st.best.avg, 1), n: st.best.n })}</span></div>` : ''}
${bars(t('Cafés les plus bus'), st.coffees, (x) => x.name)}
${bars(t('Torréfacteurs'), st.roasters)}
${bars(t('Origines'), st.countries)}
${bars(t('Méthodes'), st.methods, (x) => mName(methodOf(x.key)))}
${st.flavors.length ? `<div class="card col"><div class="stitle">${ic('flask')}${t('Ta signature aromatique')}</div>${st.flavors.map((x) => `<div class="flbar"><span>${E(x.name)}</span><i style="width:${Math.max(8, (x.n / st.flavors[0].n) * 100)}%;background:${x.color}"></i><b>${x.n}</b></div>`).join('')}</div>` : ''}`;
}
// Dépenses par mois sur un an, en barres verticales (affiché dès qu'un paquet a un prix).
function spendCard(d, S) {
  const rows = monthlySpend(d, { who: S.who === 'me' ? me() : 'all' });
  if (!rows.some((r) => r.cups)) return '';
  const max = Math.max(...rows.map((r) => r.spent)) || 1;
  const last = rows[rows.length - 1];
  const mon = (k) => new Date(`${k}-01T12:00:00`).toLocaleDateString(locale(), { month: 'narrow' });
  return `<div class="card col"><div class="stitle">${t('Dépenses par mois')}</div><div class="spend">${rows.map((r) => `<div class="sbar" title="${E(money(r.spent))}"><i style="height:calc((100% - 18px) * ${r.spent ? Math.max(0.04, r.spent / max).toFixed(3) : 0})"></i><span>${E(mon(r.month))}</span></div>`).join('')}</div><span class="sm">${t('Ce mois-ci : {c}', { c: money(last.spent) })}</span></div>`;
}
const statsChips = (S, many) =>
  `<div class="chips">${[['30', t('30 jours')], ['year', t('Cette année')], ['all', t('Depuis le début')]].map(([k, l]) => `<button class="chip ${S.period === k ? 'on' : ''}" data-act="stperiod" data-v="${k}">${E(l)}</button>`).join('')}${many ? `<span class="vsep"></span><button class="chip ${S.who === 'me' ? 'on' : ''}" data-act="stwho" data-v="me">${t('Moi')}</button><button class="chip ${S.who === 'all' ? 'on' : ''}" data-act="stwho" data-v="all">${t('Foyer')}</button>` : ''}</div>`;

/* ---------- comparaison de deux tasses ---------- */
function compareScreen() {
  const [a, b] = (U.compare || []).map((id) => find('brews', id));
  if (!a || !b) return `${topBack(t('Comparer'))}`;
  const row = (label, fa, fb) => {
    const va = fa(a);
    const vb = fb ? fb(b) : fa(b);
    if (!va && !vb) return '';
    return `<div class="cmprow ${va !== vb ? 'diff' : ''}"><span class="sm">${E(label)}</span><span>${E(va || '–')}</span><span>${E(vb || '–')}</span></div>`;
  };
  const ma = methodOf(a.method_id);
  const mb = methodOf(b.method_id);
  const p = (k, d) => (x) => {
    const v = num(x.params?.[k]);
    return v === null ? '' : fr(v, d);
  };
  const ratioTxt = (x) => fmtRatio(ratioOf(methodOf(x.method_id), x.params));
  const timeTxt = (x) => {
    const m = methodOf(x.method_id);
    return m?.clock && num(x.params?.[m.clock]) !== null ? fmtTime(num(x.params[m.clock])) : '';
  };
  const both = ratedCount(a.taste) >= 3 && ratedCount(b.taste) >= 3;
  return `${topBack(t('Comparer'))}
<div class="cmprow head"><span></span><b class="ca">A · ${E(dayWord(a.brewed_at))}</b><b class="cb">B · ${E(dayWord(b.brewed_at))}</b></div>
<div class="card col cmp">
${row(t('Café'), (x) => find('coffees', x.coffee_id)?.name || '')}
${row(t('Méthode'), (x) => mName(methodOf(x.method_id)))}
${row(t('Boisson'), (x) => [drinkName(methodOf(x.method_id), x.params), drinkNote(methodOf(x.method_id), x.params)].filter(Boolean).join(', '))}
${row(t('Café') + ' (g)', p('dose', 1))}
${row(t('En tasse') + ' (g)', p('out', 1))}
${row(t('Eau') + ' (g)', p('water', 0))}
${row(t('Ratio'), ratioTxt)}
${row(t('Mouture'), p('grind', 2))}
${row(t('Temps'), timeTxt)}
${row(t('Température'), p('temp', 0))}
${row('TDS', (x) => (num(x.params?.tds) ? `${fr(num(x.params.tds), 2)} %` : ''))}
${row(t('Extraction'), (x) => (extraction(methodOf(x.method_id), x.params) ? `${fr(extraction(methodOf(x.method_id), x.params).ey, 1)} %` : ''))}
${TASTE.map(([k, l]) => row(t(l), (x) => (Number.isFinite(x.taste?.[k]) ? `${x.taste[k]}/5` : ''))).join('')}
${row(t('Note globale'), (x) => stars(x.rating))}
${row(t('Arômes'), (x) => flavorLine(x.flavors))}
${row(t('Notes'), (x) => x.notes || '')}
${row(t('Par'), (x) => personName(x.user_id))}
</div>
${both ? `<div class="card radarc">${radar([{ values: a.taste, cls: 'avg' }, { values: b.taste, cls: 'cur' }], t('Comparer'))}<div class="legend"><span class="avg">A</span><span class="cur">B</span></div></div>` : ''}
<span class="sm">${t('Les lignes en couleur sont celles qui diffèrent.')}</span>`;
}

/* ---------- confidentialité ---------- */
function privacy() {
  return `${topBack(t('Confidentialité'))}<p class="sm">${t('Mise à jour le {d}', { d: E(PRIVACY_DATE()) })}</p>
${PRIVACY().map(([title, body]) => `<section class="priv"><h2>${E(title)}</h2><p>${E(body)}</p></section>`).join('')}
<a class="lnk" href="mailto:${E(CONTACT)}">${E(CONTACT)}</a>`;
}

/* ---------- rendu ---------- */
// Rappels : recalculés quand les données changent (fraîcheur, stock, cold brew), au plus une fois par minute.
let remindersT;
function syncReminders() {
  clearTimeout(remindersT);
  remindersT = setTimeout(() => {
    if (!D().profile?.household_id) return;
    scheduleReminders(remindersOn() ? planReminders(D()) : []);
  }, 1500);
}
data.onChange(syncReminders);
const WEB_IMPORT = 'coffeegeny.web.import';
// Enregistre la fiche d'un café (et son torréfacteur s'il est nouveau) ; renvoie son identifiant.
async function storeCoffee(F) {
  if (!String(F.name || '').trim()) throw new Error(t('Donne un nom au café'));
  let roaster_id = null;
  const rn = String(F.roaster || '').trim();
  if (rn) roaster_id = similarRoaster(D().roasters, rn)?.id || (await data.save('roasters', { name: rn })).id;
  const keys = ['name', 'country', 'region', 'process', 'altitude', 'sca', 'variety', 'roast', 'species', 'profile', 'notes', 'producer', 'lot', 'harvest'];
  const row = { ...(F.id ? { id: F.id } : {}), roaster_id, decaf: !!F.decaf };
  for (const k of keys) row[k] = String(F[k] || '').trim();
  row.roast_date = /^\d{4}-\d{2}-\d{2}$/.test(F.roast_date || '') ? F.roast_date : null;
  const price = num(F.price);
  if (price !== null && !(price >= 0 && price <= 10000)) throw new Error(t('Prix du paquet : entre 0 et 10 000 €'));
  row.price = price;
  row.blend = cleanBlend(F.blend);
  const bw = num(F.bag_weight);
  if (bw !== null && !(bw > 0 && bw <= 10000)) throw new Error(t('Poids du paquet : entre 1 g et 10 kg'));
  row.bag_weight = bw;
  // Stock : un nouveau café part d'un paquet plein ; ensuite seule une correction du reste le remet à jour.
  if (!F.id) {
    if (bw) Object.assign(row, { stock_g: bw, stock_at: new Date().toISOString() });
  } else if (String(F.left ?? '') !== String(F.left0 ?? '')) {
    const l = num(F.left);
    Object.assign(row, l === null ? { stock_g: null, stock_at: null } : { stock_g: Math.max(0, l), stock_at: new Date().toISOString() });
  } else if (bw && F.stock_g === null && F.left0 === '') Object.assign(row, { stock_g: bw, stock_at: new Date().toISOString() });
  const saved = await data.save('coffees', row);
  if (F.photoChanged) {
    try {
      await data.setPhoto(saved.id, F.photo || '');
    } catch {
      flash(t('Café enregistré, mais pas sa photo : réessaie plus tard.'));
    }
  }
  return saved.id;
}
// Enregistre un poste café, relié au catalogue quand le matériel y est.
async function storeSetup(F) {
  if (!String(F.name || '').trim()) throw new Error(t('Donne un nom au poste'));
  if (!F.methods.length) throw new Error(t('Choisis au moins une méthode'));
  const lo = num(F.grind_min);
  const hi = num(F.grind_max);
  const step = F.grind_stepless ? num(F.grind_step) || 0.5 : num(F.grind_step);
  if (!(step > 0)) throw new Error(t('Indique la taille d’un cran du moulin.'));
  if ((lo === null) !== (hi === null) || (lo !== null && !(hi > lo))) throw new Error(t('Graduation du moulin : indique le mini et le maxi (le maxi plus grand).'));
  // Moulin et machine reliés au catalogue commun, tenu par l'équipe ; un modèle inconnu devient une demande d'ajout.
  const link = async (kind, text) => {
    const v = String(text || '').trim();
    if (!v) return null;
    const g = findGear(D().catalog, kind, v);
    if (g) return g.id;
    // Nom proche d'un seul modèle (mot oublié, faute de frappe) : on le relie et on écrit son vrai nom.
    const near = gearSuggest(D().catalog, kind, v);
    if (near) {
      if (kind === 'machine') F.machine = gearLabel(near);
      else if (F.grinder_builtin) F.machine = gearLabel(near);
      else F.grinder = gearLabel(near);
      fixed.push(gearLabel(near));
      return near.id;
    }
    // Nom provisoire : ajout demandé, ou nom que ce poste portait déjà. Le moulin intégré suit sa machine.
    const was = F.id && find('setups', F.id);
    if (gearAsked(v) || !D().catalog.length || (was && [was.machine, was.grinder].some((x) => x && sameGear(x, v)))) return null;
    if (kind === 'grinder' && F.grinder_builtin && (gearKnown('machine', v) || gearSuggest(D().catalog, 'machine', v))) return null;
    throw new Error(t('« {x} » n’est pas dans le catalogue : choisis ton modèle dans la liste, ou demande son ajout.', { x: v }));
  };
  const fixed = [];
  if (F.grinder_builtin && !String(F.machine || '').trim()) throw new Error(t('Indique la machine : son moulin intégré porte son nom.'));
  const grinder_id = await link('grinder', formGrinder(F));
  const machine_id = await link('machine', F.machine);
  if (fixed.length) flash(t('Reconnu dans le catalogue : {x}', { x: [...new Set(fixed)].join(t(' et ')) }));
  const saved = await data.save('setups', { ...(F.id ? { id: F.id } : {}), grinder_id, machine_id, name: F.name.trim(), machine: String(F.machine || '').trim(), grinder: String(formGrinder(F) || '').trim(), grinder_builtin: !!F.grinder_builtin, basket: String(F.basket || '').trim(), water: String(F.water || '').trim(), scale: String(F.scale || '').trim(), refractometer: !!F.refractometer, grind_stepless: !!F.grind_stepless, grind_step: step, grind_min: lo, grind_max: hi, coarser_up: !!F.coarser_up, methods: F.methods });
  if (!F.id && !find('setups', D().profile.current_setup_id)) await data.setProfile({ current_setup_id: saved.id });
  return saved;
}
const hasWebImport = () => {
  try {
    return !!localStorage.getItem(WEB_IMPORT);
  } catch {
    return false;
  }
};
let installShown = false; // une seule proposition automatique par ouverture
function takeWebImport() {
  try {
    const v = localStorage.getItem(WEB_IMPORT);
    if (v) localStorage.removeItem(WEB_IMPORT);
    return v || '';
  } catch {
    return '';
  }
}
let rendering = false;
function render() {
  if (rendering) return; // un événement déclenché pendant le remplacement de l'écran ne relance pas de rendu
  rendering = true;
  try {
    renderNow();
  } finally {
    rendering = false;
  }
  syncAwake();
}
let viewOf = () => ''; // contenu d'un écran de la barre, pour l'aperçu pendant un glissement
function renderNow() {
  if (U.cafe) U.screen = 'cafe'; // page d'un café partagé, comme celle d'un SOS
  if (U.sosr) U.screen = 'sosr'; // page d'un SOS : elle reste affichée pendant que la connexion se fait derrière
  if (dragging) return void (dragging.dirty = true); // un doigt fait glisser l'écran : on affichera après
  // Première ouverture après une mise à jour : les nouveautés, une seule fois, avant toute autre fenêtre.
  if (news.length && !U.sheet && U.screen === 'matin') {
    U.news = news;
    news = [];
    markSeen();
    installShown = true; // pas deux fenêtres à la suite
    U.sheet = 'news';
  }
  // Appli pas encore installée : popup d'installation au premier lancement, puis au plus une fois par
  // jour après « Plus tard », 3 fois en tout (voir install.js).
  // Android : pas avant la démo ni les quatre questions. iPhone : dès le début, car l'appli installée a sa propre connexion.
  if (!U.sheet && !installShown && (U.screen === 'matin' || (['auth', 'household'].includes(U.screen) && installTarget().startsWith('ios'))) && installOffer(installState(), Date.now(), isStandalone())) {
    installShown = true;
    const st = installState();
    saveInstallState({ ...st, shown: (st.shown || 0) + 1, last: Date.now() });
    U.sheet = 'install';
  }
  // Notifications : après les premiers pas, et pas deux fenêtres à la suite.
  if (!U.sheet && !installShown && U.screen === 'matin' && U.notif === 'prompt' && D().profile?.current_coffee_id && installOffer(notifAsk())) {
    installShown = true;
    notifAsked({ shown: (notifAsk().shown || 0) + 1, last: Date.now() });
    U.sheet = 'notif';
  }
  // Recette partagée ouverte depuis un lien web (?r=…) : aperçu dès que le foyer est là, même après connexion.
  // Sans poste café, le lien attend : il faut savoir où ranger la recette.
  if (U.screen === 'matin' && !U.sheet && currentSetup()) {
    const pend = takeWebImport();
    const cafe = pend && readCafe(pend);
    if (cafe) addCafe(cafe);
    else if (pend) {
      U.importing = readShare(pend);
      U.stack = ['matin'];
      U.screen = 'import';
    }
  }
  let html;
  const screens = { demo1: demoScreen, demo2: demoScreen, demo3: demoScreen, demo4: demoScreen, demo5: demoScreen, wiz: wizScreen, cafe: cafePage, sosr: sosReplyScreen, comptoir: comptoirScreen, cafes: cafesScreen, loading: () => `<div class="auth">${logo(64)}<p class="sm">${t('Chargement…')}</p></div>`, auth: authScreen, household: householdScreen, matin, chrono, result, done, history, settings, coffee: coffeeForm, recipe: recipeForm, setup: setupForm, privacy, compare: compareScreen, stats: statsScreen, import: importScreen };
  viewOf = (name) => screens[name]();
  try {
    html = (screens[U.screen] || (setPage() ? settings : matin))();
  } catch (e) {
    console.error(e);
    U.screen = 'matin';
    html = matin();
  }
  const keep = root.querySelector('.screen')?.dataset.s === U.screen ? root.querySelector('.screen').scrollTop : 0;
  // Recherche en direct : on garde le champ actif et la position du curseur d'un rendu à l'autre.
  const ae = document.activeElement;
  const focus = ae?.dataset?.in && root.contains(ae) ? { k: ae.dataset.in, pos: ae.selectionStart } : null;
  root.innerHTML = `<main class="screen s-${U.screen}${slide ? ` in-${slide}` : ''}" data-s="${U.screen}">${html}</main>${tabBar()}${U.sheet === 'wheel' ? wheelSheet() : U.sheet === 'others' ? othersSheet() : U.sheet === 'gearask' ? gearAskSheet() : U.sheet === 'coffees' ? coffeesSheet() : U.sheet === 'dose' ? doseSheet() : U.sheet === 'share' ? shareSheet() : U.sheet === 'install' ? installSheet() : U.sheet === 'news' ? newsSheet() : U.sheet === 'link' ? linkSheet() : U.sheet === 'spotcoffee' ? spotCoffeeSheet() : U.sheet === 'spotweek' ? spotWeekSheet() : U.sheet === 'who' ? whoSheet() : U.sheet === 'cafe' ? cafeSheet() : U.sheet === 'sos' ? sosSheet() : U.sheet === 'sosin' ? sosInbox() : U.sheet === 'postmenu' ? postMenuSheet() : U.sheet === 'pseudo' ? pseudoSheet() : U.sheet === 'pubask' ? pubAskSheet() : U.sheet === 'week' ? weekSheet() : U.sheet === 'notif' ? notifSheet() : U.sheet === 'src' ? sourceSheet() : U.sheet === 'tastehelp' ? tasteHelpSheet() : U.sheet === 'help' ? helpSheet() : U.sheet === 'pump' ? pumpSheet() : U.sheet === 'care' ? careSheet() : U.sheet === 'careform' ? careForm() : ''}${U.twin ? twinSheet() : ''}${U.cal ? calSheet() : ''}${U.ask ? askSheet() : ''}${U.flash ? `<div class="toast" role="status">${E(U.flash)}</div>` : ''}`;
  slide = '';
  syncBack();
  if (U.screen === 'auth' && !U.busy) mountGoogle(root.querySelector('.gslot'), googleToken, googleClick);
  const sc = root.querySelector('.screen');
  if (sc) sc.scrollTop = keep;
  if (U.sheet === 'wheel')
    mountWheel(root.querySelector('#wheel'), U.wh, (id) => {
      ACT.flavor(id);
      render();
    });
  if (U.screen !== 'loading') window.__splashReady?.(); // l'écran de démarrage (splash.js) peut s'ouvrir
  if (focus) {
    const el = root.querySelector(`[data-in="${focus.k}"]`);
    if (el && el.type === 'search') {
      el.focus();
      try {
        el.setSelectionRange(focus.pos, focus.pos);
      } catch {
        /* ignore */
      }
    }
  }
}

/* ---------- glisser d'un écran à l'autre, bouton Retour ---------- */
// Bouton (ou geste) Retour du téléphone : il ferme la fenêtre ou revient en arrière dans l'appli, et ne la quitte que
// depuis l'écran du matin. Chaque niveau de l'appli a son entrée dans l'historique du navigateur, ajoutée au moment où
// l'on avance. Avec une seule entrée, remise après chaque retour, un deuxième retour rapproché arrivait avant elle et
// fermait l'appli : ne jamais en ajouter pendant un retour (Chrome peut aussi sauter celles créées sans toucher l'écran).
let depth = Number(window.history.state?.coffeegeny) || 0; // entrées ajoutées
let syncing = false; // un recul demandé par l'appli est en route
// Nombre de retours possibles avant de quitter. Quitter une tasse passe par une question : elle a son niveau à l'avance.
function backLevels() {
  const s = U.screen;
  const over = (U.ask && !U.ask.leave ? 1 : 0) + (U.twin ? 1 : 0) + (U.cal ? 1 : 0);
  const sheet = U.sheet ? 1 : 0;
  if (U.sosr || U.cafe) return 1 + over;
  if (U.demo) return (+s.slice(4) || 1) + (U.demo.from === 'settings' ? 1 : 0) + sheet + over;
  if (s === 'wiz' && U.wiz) return (U.wiz.at === 'ready' ? wizSteps(U.wiz).length : Math.max(0, wizSteps(U.wiz).indexOf(U.wiz.at))) + 1 + sheet + over;
  if (s === 'auth') return (['start', 'newpw'].includes(U.auth.mode) ? 0 : 1) + sheet + over;
  if (s === 'household') return sheet + over;
  if (inRun()) return (U.ask?.leave ? 1 : 2) + sheet + over;
  if (s === 'done') return U.sheet === 'pubask' ? 1 : 2 + sheet + over;
  return U.stack.length + (D().user && (U.stack[0] || s) !== 'matin' ? 1 : 0) + (s === 'set-avant' && U.spot ? 1 : 0) + sheet + over;
}
function syncBack() {
  if (syncing || U.screen === 'loading') return;
  const want = backLevels();
  while (depth < want) window.history.pushState({ coffeegeny: ++depth }, '');
  if (depth > want) {
    syncing = true; // fermé par un bouton de l'appli : on rend les entrées en trop
    window.history.go(want - depth);
  }
}
function onPop() {
  const was = depth;
  depth = Number(window.history.state?.coffeegeny) || 0;
  if (syncing) {
    syncing = false;
    return syncBack();
  }
  if (depth < was) goBack();
  syncBack();
}

let dragging = null; // glissement en cours : { x, y, t, dx, to, ghost, dirty }
function initSwipe(el) {
  const main = () => el.querySelector('.screen');
  // Pas sur ce qui se fait déjà glisser : curseurs, rangées qui défilent de côté, bords de l'écran (geste du téléphone).
  const free = (n) => {
    for (; n && n !== el; n = n.parentElement) {
      if (n.matches?.('input, textarea, select, .tabbar, .sheet, .scrim')) return false;
      if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX) && !n.classList.contains('screen')) return false;
    }
    return true;
  };
  const place = (d) => {
    main().style.transform = `translateX(${d}px)`;
    if (dragging.ghost) dragging.ghost.style.transform = `translateX(calc(${d}px + ${dragging.dir * 100}%))`;
  };
  let from = null;
  el.addEventListener(
    'touchstart',
    (e) => {
      from = null;
      const p = e.touches[0];
      if (dragging || e.touches.length > 1 || U.sheet || !TABS.includes(U.screen) || p.clientX < 24 || p.clientX > innerWidth - 24 || !free(e.target)) return;
      from = { x: p.clientX, y: p.clientY, t: e.timeStamp };
    },
    { passive: true },
  );
  el.addEventListener(
    'touchmove',
    (e) => {
      if (!from) return;
      const p = e.touches[0];
      const dx = p.clientX - from.x;
      if (!dragging) {
        const dy = Math.abs(p.clientY - from.y);
        if (dy > 12 && dy > Math.abs(dx)) return void (from = null); // défilement vertical
        if (Math.abs(dx) < 12 || Math.abs(dx) < dy * 1.5) return;
        dragging = { dir: 0, w: main().clientWidth };
      }
      e.preventDefault();
      const dir = dx < 0 ? 1 : -1;
      if (dir !== dragging.dir) {
        dragging.ghost?.remove();
        const to = TABS[TABS.indexOf(U.screen) + dir];
        Object.assign(dragging, { dir, to, ghost: null });
        if (to) {
          const g = document.createElement('main');
          g.className = `screen ghost s-${to}`;
          g.setAttribute('aria-hidden', 'true');
          g.innerHTML = viewOf(to);
          main().after(g);
          dragging.ghost = g;
        }
      }
      dragging.dx = dragging.to ? dx : dx / 4; // au bout de la barre : ça résiste
      place(dragging.dx);
    },
    { passive: false },
  );
  const end = (e) => {
    if (!from) return;
    const quick = Math.abs(dragging?.dx || 0) / Math.max(1, e.timeStamp - from.t) > 0.4;
    from = null;
    if (!dragging) return;
    const g = dragging;
    const ok = e.type === 'touchend' && g.to && (Math.abs(g.dx) > g.w * 0.35 || (quick && Math.abs(g.dx) > 40));
    const finish = () => {
      if (dragging !== g) return;
      dragging = null;
      if (ok) {
        tab(g.to);
        slide = ''; // déjà en place
      } else {
        g.ghost?.remove();
        if (main()) main().style.transform = '';
        if (!g.dirty) return;
      }
      render();
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
    for (const x of [main(), g.ghost]) if (x) x.style.transition = 'transform .2s ease-out';
    place(ok ? -g.dir * g.w : 0);
    setTimeout(finish, 210);
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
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
  const own = Array.isArray(r.params?.steps) && r.params.steps.length ? r.params.steps.map((s) => ({ at: timeInput(s.at), text: s.key === 'custom' ? s.text : stepLabel(s), water: s.water ?? '' })) : null;
  U.form = {
    steps: own, ...r, params: Object.fromEntries(Object.entries(r.params || {}).map(([k, v]) => [k, FIELDS[k]?.type === 'time' ? timeInput(v) : FIELDS[k]?.type === 'bool' ? !!v : FIELDS[k]?.type === 'num' ? fr(num(v), 2) : String(v ?? '')])), target_lo: r.target_lo ?? '', target_hi: r.target_hi ?? '' };
  if (isAuto(methodOf(r.method_id), r)) U.form.variant = '';
  go('recipe');
}
function newRecipeForm(methodId) {
  const coffee = currentCoffee();
  const setup = currentSetup();
  const mid = methodId || setupMethods(setup)[0].id;
  // Une autre boisson avec le même café : on repart de la recette déjà réglée, sans l'ajout.
  const known = recipesHere(coffee, setup).find((x) => x.method_id === mid);
  const { milk, added, tonic, iced, foam, ...plain } = known?.params || {};
  const fp = known ? { params: plain, note: '' } : firstParams(coffee, mid, setup);
  const r = { id: null, coffee_id: coffee.id, setup_id: setup.id, method_id: mid, variant: '', status: 'test', params: fp.params, notes: fp.note, target_lo: known?.target_lo ?? null, target_hi: known?.target_hi ?? null };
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
  return data.save('recipes', { coffee_id: R.coffeeId, setup_id: currentSetup().id, method_id: m.id, variant: autoName(m, params), status: 'test', params, notes: R.note || '' });
}
// Photo de l'écran de la balance → poids en tasse et temps ; ce qui est lu est surligné dans le résultat.
// Les chiffres à segments sont lus sur l'image (sevenseg.js).
async function readScale(first, gallery = false) {
  const R = U.run;
  const m = methodOf(R.methodId);
  // Le sélecteur d'image doit s'ouvrir tout de suite, pendant le toucher.
  const picking = pickImage(gallery);
  const text = '';
  let img = null;
  try {
    const file = await picking;
    if (file) {
      U.busy = true;
      render();
      img = await imageDataFromFile(file, 1200).catch(() => null);
    }
  } finally {
    U.busy = false;
  }
  if (!text && !img) {
    if (first) U.run = null; // photo annulée : on reste sur l'écran du matin
    return;
  }
  const tgt = R.target;
  const expected = { weight: m.ratio === 'out' ? num(R.base.out) : num(R.base.water), time: num(R.base[m.clock]) || (tgt ? (tgt[0] + tgt[1]) / 2 : null) };
  const seg = img ? readSevenSegment(img) : { text: '' };
  const a = parseScale(seg.text, expected);
  const b = parseScale(text, expected);
  const got = { weight: a.weight ?? b.weight, time: a.time ?? b.time };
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
// Étiquette lue : pays, procédé, torréfaction et espèce dans la langue de l'appli (« Éthiopie » → « Ethiopia »).
function localizeLabel(found) {
  if (lang() === 'fr') return found;
  const out = { ...found };
  if (out.country) {
    for (const c of out.country.split(', ')) if (out.name) out.name = out.name.replace(c, t(c));
    out.country = out.country.split(', ').map((c) => t(c)).join(', ');
  }
  for (const k of ['process', 'roast']) if (out[k]) out[k] = out[k].split(', ').map((x) => t(x)).join(', ');
  if (out.species) out.species = out.species.replace('100 % ', '100% ');
  if (out.name) out.name = out.name.replace(/^Décaféiné /, `${t('Décaféiné')} `).replace(/^Assemblage$/, t('Assemblage'));
  return out;
}
// Poids au dixième de gramme : pas de 0,1 g, et la valeur se tape aussi au clavier.
const WEIGHTS = ['dose', 'out'];
const mixOf = (R, params) => (isMilky(params) && num(R.params.mix) !== null ? { mix: num(R.params.mix) } : {});
// Compteurs qu'on peut aussi taper : les poids, et le temps d'écoulement (au dixième de seconde).
const TYPED = [...WEIGHTS, ...ADDS, 'time'];
const stepOf = (key, setup) => (key === 'grind' ? grindScale(setup).res : WEIGHTS.includes(key) ? 0.1 : ADDS.includes(key) ? 5 : 1);
const tenth = (v) => Math.round(v * 10) / 10;

const ACT = {
  back: () => (inRun() ? void leaveRun() : back()),
  go: (v) => go(v),
  sheet: (v) => (U.sheet = v),
  syncnow: () => syncNow(),
  wheelturn: (v) => (U.wh.turn = +v),
  closesheet: () => (U.sheet === 'pubask' ? ACT.pubno() : ((U.sheet = ''), (U.cq = ''))),
  more: () => (U.more = true),

  // connexion
  amode: (v) => {
    if (v === 'up') supa.countEvent('signup');
    Object.assign(U.auth, { mode: v, info: t('') });
  },
  google: () => busy(() => supa.signInGoogle()),
  signin: () =>
    busy(async () => {
      if (!U.auth.email || !U.auth.password) throw new Error(t('E-mail et mot de passe requis'));
      await supa.signIn(U.auth.email, U.auth.password);
    }),
  signup: () =>
    busy(async () => {
      const A = U.auth;
      if (!A.name.trim()) throw new Error(t('Indique ton prénom'));
      if (!A.email || !A.password) throw new Error(t('E-mail et mot de passe requis'));
      if (A.password.length < 8) throw new Error(t('Le mot de passe doit faire au moins 8 caractères.'));
      if (!A.accept) throw new Error(t('Accepte la politique de confidentialité pour créer ton compte.'));
      const r = await supa.signUp(A.email, A.password, A.name);
      if (!r.session) Object.assign(A, { mode: 'in', info: t('Compte créé. Ouvre le lien reçu par e-mail pour l’activer, puis connecte-toi.'), password: '' });
    }),
  reset: () =>
    busy(async () => {
      if (!U.auth.email) throw new Error(t('Indique ton e-mail'));
      await supa.resetPassword(U.auth.email);
      Object.assign(U.auth, { mode: 'in', info: t('Lien envoyé. Ouvre-le depuis ce téléphone pour choisir un nouveau mot de passe.') });
    }),
  setpw: () =>
    busy(async () => {
      await supa.setPassword(U.auth.password);
      U.auth.password = '';
      flash(t('Mot de passe changé'));
      await enter();
    }),
  signout: async () => {
    const n = data.pending();
    if (!(await ask(n ? tn(n, 'Une modification n’a pas encore été envoyée : elle sera perdue. Se déconnecter quand même ?', '{n} modifications n’ont pas encore été envoyées : elles seront perdues. Se déconnecter quand même ?') : t('Se déconnecter ?'), t('Se déconnecter')))) return;
    await supa.signOut();
  },
  mkhouse: () =>
    busy(async () => {
      await data.createHousehold(t('Mon foyer'));
      startWiz();
    }),
  hascode: () => (U.hh.open = true),
  askyes: () => {
    U.ask?.done(true);
    U.ask = null;
  },
  askno: () => {
    U.ask?.done(false);
    U.ask = null;
  },
  cal: (v, el) => {
    const [key, limit] = v.split('|');
    const value = U.form[key.split('.')[1]] || '';
    const from = new Date(`${/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : localDay(new Date())}T12:00:00`);
    document.activeElement?.blur?.();
    U.cal = { key, limit, value, y: from.getFullYear(), m: from.getMonth(), label: el.querySelector('span').textContent };
  },
  calmove: (v) => {
    const d = new Date(U.cal.y, U.cal.m + +v, 1, 12);
    Object.assign(U.cal, { y: d.getFullYear(), m: d.getMonth() });
  },
  calpick: (v) => {
    U.form[U.cal.key.split('.')[1]] = v;
    U.cal = null;
  },
  calclose: () => (U.cal = null),
  spotnew: (v) => {
    const [from, to] = v.split('|');
    U.spot = { coffee: '', intro: '', shop_url: '', starts_on: from, ends_on: to, sponsored: false };
  },
  spotedit: (v) => {
    const x = U.cpt.adm.spotlights.find((y) => y.id === v);
    U.spot = { id: x.id, coffee: '', old: x.coffee?.name || '', intro: x.intro || '', shop_url: x.shop_url || '', starts_on: x.starts_on, ends_on: x.ends_on, sponsored: !!x.sponsored };
  },
  spotweek: (v) => {
    [U.spot.starts_on, U.spot.ends_on] = v.split('|');
    U.sheet = '';
  },
  spotmore: () => (U.spotMore = 26),
  spotcancel: () => (U.spot = null),
  spotcoffee: (v) => {
    U.spot.coffee = v;
    U.sheet = '';
  },
  // démo
  demo: (v) => startDemo(v || ''),
  demogo: (v) => demoGo(+v),
  demoskip: () => endDemo(false),
  demorate: (v) => (U.demo.rating = +v),
  // premiers pas
  wzstart: () => startWiz(),
  wzback: () => wizBack(),
  wzmore: () => (U.wiz.more = true),
  wzmethod: (v) => {
    const l = U.wiz.methods;
    U.wiz.methods = l.includes(v) ? l.filter((x) => x !== v) : [...l, v];
  },
  wzpick: (v) => {
    const W = U.wiz;
    const on = W[W.at] === v;
    W[W.at] = on ? '' : v;
    W.q[W.at] = v;
    if (W.at === 'grinder' || W.builtin) wizGear(W);
  },
  wzbuiltin: () => (U.wiz.builtin = !U.wiz.builtin),
  wzcustom: () => (U.wiz.custom = true),
  wzstepless: (v) => (U.wiz.stepless = !!v),
  wzgo: (v) => wizTo(v),
  wzskip: () => {
    const W = U.wiz;
    if (W.at === 'methods' || W.at === 'coffee') {
      U.wiz = null;
      return home();
    }
    W[W.at] = '';
    W.q[W.at] = '';
    if (W.at === 'machine') W.builtin = false;
    return ACT.wznext();
  },
  wznext: () =>
    busy(async () => {
      const W = U.wiz;
      const L = wizSteps(W);
      // Nom tapé sans être choisi : accepté s'il désigne un seul modèle, sinon il faut choisir ou demander l'ajout.
      if (['machine', 'grinder'].includes(W.at) && !W[W.at] && W.q[W.at].trim()) {
        const v = W.q[W.at].trim();
        const g = findGear(D().catalog, W.at, v) || gearSuggest(D().catalog, W.at, v);
        if (g) gearTake(W.at, gearLabel(g));
        else if (gearAsked(v) || !D().catalog.length) gearTake(W.at, v);
        else throw new Error(t('Choisis ton modèle dans la liste, ou demande son ajout.'));
      }
      if (W.at === 'coffee') {
        W.coffeeId = await storeCoffee({ ...W.form, id: W.coffeeId });
        W.form.photoChanged = false;
        await data.setProfile({ current_coffee_id: W.coffeeId, current_recipe_id: null });
        return wizTo('ready');
      }
      const next = L[L.indexOf(W.at) + 1];
      if (next === 'coffee') {
        if (W.builtin) wizGear(W);
        const own = find('setups', W.setupId);
        W.setupId = (await storeSetup({ id: W.setupId, name: own?.name || t('Cuisine'), machine: W.methods.includes('m-espresso') ? W.machine : '', grinder: W.grinder, grinder_builtin: W.builtin && !!W.machine, basket: '', water: '', scale: '', grind_stepless: W.stepless, grind_step: W.step || '0,5', grind_min: W.min, grind_max: W.max, coarser_up: W.up, methods: allMethods().map((m) => m.id).filter((id) => W.methods.includes(id)) })).id;
        await data.setProfile({ current_setup_id: W.setupId });
        // Arrivé par un café partagé : il est déjà choisi, on l'ouvre.
        if (hasWebImport()) {
          U.wiz = null;
          return home();
        }
      }
      wizTo(next);
    }),
  wzdone: (v) =>
    busy(async () => {
      const W = U.wiz;
      const setup = find('setups', W.setupId);
      const coffee = find('coffees', W.coffeeId);
      const g = String(W.grind).trim() ? num(W.grind) : null;
      if (String(W.grind).trim() && (g === null || g < 0)) throw new Error(t('La mouture doit être un nombre.'));
      if (g !== null) {
        const m = methodOf(allMethods().map((x) => x.id).find((id) => W.methods.includes(id)));
        const params = { ...firstParams(coffee, m.id, setup).params, grind: g };
        const rec = await data.save('recipes', { coffee_id: coffee.id, setup_id: setup.id, method_id: m.id, variant: autoName(m, params), status: 'test', params, notes: '', target_lo: null, target_hi: null });
        await data.setProfile({ current_recipe_id: rec.id });
      }
      U.wiz = null;
      U.form = null;
      home();
      if (v === 'go') setTimeout(() => (ACT.launch(), render()), 0);
    }),
  joinhouse: () =>
    busy(async () => {
      if (!U.hh.code.trim()) throw new Error(t('Saisis le code'));
      await data.joinHousehold(U.hh.code);
      home();
      flash(t('Foyer rejoint'));
    }),

  // le matin
  pickrecipe: (v) => ((U.doseToday = null), data.setProfile({ current_recipe_id: v })),
  firstmethod: (v) => (U.firstMethod = v),
  oldcoffees: () => (U.oldCoffees = !U.oldCoffees),
  // Écran Cafés : le paquet touché devient le café en cours ; touché une seconde fois, on va le préparer.
  usecoffee: async (v) => {
    if (v === currentCoffee()?.id) return tab('matin');
    U.doseToday = null;
    await data.setProfile({ current_coffee_id: v, current_recipe_id: null });
    flash(t('{name} est ton café en cours', { name: find('coffees', v)?.name || '' }));
  },
  pickcoffee: async (v) => {
    U.sheet = '';
    U.cq = '';
    U.doseToday = null;
    await data.setProfile({ current_coffee_id: v, current_recipe_id: null });
  },
  launch: (v) => {
    const coffee = currentCoffee();
    const setup = currentSetup();
    const r = currentRecipe();
    let base;
    let methodId;
    let note = '';
    let aged = false;
    if (r) {
      base = { ...r.params };
      methodId = r.method_id;
      const adj = dayGrind(r, coffee, setup);
      if (adj) {
        base.grind = adj.grind;
        note = dayGrindNote(adj);
        aged = true;
      }
    } else {
      const methods = setupMethods(setup);
      methodId = U.firstMethod && methods.some((x) => x.id === U.firstMethod) ? U.firstMethod : methods[0].id;
      const fp = firstParams(coffee, methodId, setup);
      base = fp.params;
      note = fp.note;
    }
    const m = methodOf(methodId);
    // Dose du jour (« pour 2 tasses », un paquet presque fini…) : tout suit, sauf la mouture et les temps.
    if (U.doseToday && num(base.dose) > 0) base = scaleParams(m, base, U.doseToday);
    const params = { ...base };
    const mode = measureMode();
    if (m.clock && mode === 'chrono') params[m.clock] = 0;
    U.run = { recipeId: r?.id || null, coffeeId: coffee.id, methodId, base, params, taste: {}, notes: '', note, target: targetOf(r, m), started: 0, elapsed: 0, steps: m.clock && mode === 'chrono' ? stepsOf(m, base) : [], scaled: !!U.doseToday, aged };
    U.doseToday = null;
    unlockAudio();
    U.more = false;
    if (mode === 'photo') return readScale(true, v === 'gallery');
    if (m.clock && mode === 'chrono') {
      go('chrono');
      const ref = m.clock === 'time' && (m.base || m.id) === 'm-espresso' && pumpAutoOn() ? pumpRef(setup?.id, D().pumps) : null;
      if (ref) {
        U.run.pump = true;
        U.run.borrowed = ref.borrowed;
        startPump(ref);
      } else startClock();
    } else go('result');
  },
  rescan: (v) => readScale(false, v === 'gallery'),
  notifask: async () => {
    U.sheet = '';
    U.notif = await askNotifications();
    flash(t(U.notif === 'granted' ? 'Notifications autorisées.' : 'Sans notifications, les rappels ne pourront pas s’afficher.'));
    if (U.notif === 'granted') syncReminders();
  },
  sharelink: async () => {
    const r = find('recipes', U.form?.id);
    const coffee = find('coffees', r.coffee_id);
    await supa.shareText(`${t('Ma recette Coffeegeny : {name}', { name: coffee?.name || '' })}\n${linkOf(sharedPayloadOf(r))}`, coffee?.name || 'Coffeegeny');
  },
  importpaste: () => {
    U.importing = readShare(U.importText);
    if (!U.importing) throw new Error(t('Lien illisible'));
    go('import');
  },
  othertry: (v) =>
    busy(async () => {
      const coffee = currentCoffee();
      const setup = currentSetup();
      const x = (U.others[coffee.id] || []).find((y) => y.id === v);
      if (!x) return;
      const m = methodOf(x.method_id);
      const params = otherParams(x);
      const mine = num(firstParams(coffee, m.id, setup).params?.grind); // sinon, ce que ses autres cafés ont appris
      if (!x.same && mine !== null) params.grind = mine;
      const rec = await data.save('recipes', { coffee_id: coffee.id, setup_id: setup.id, method_id: m.id, variant: autoName(m, params), status: 'test', params, notes: t('Réglage de {name}, vu au comptoir.', { name: x.handle }), target_lo: null, target_hi: null });
      await data.setProfile({ current_recipe_id: rec.id });
      home();
      flash(x.same ? t('Réglage prêt') : t('Ratio et temps repris, mouture à trouver'));
    }),
  importdo: () =>
    busy(async () => {
      const p = U.importing;
      const d = D();
      const setup = currentSetup();
      // Même nom, même torréfacteur, en cours : c'est lui. Sinon, on demande s'il ressemble à un autre.
      const known = p.ro ? similarRoaster(d.roasters, p.ro)?.id : null;
      let coffee = d.coffees.find((c) => norm(c.name) === norm(p.c.name) && (c.roaster_id || null) === (known || null) && c.status !== 'done' && (known || !p.ro));
      if (!coffee) {
        const x = await askTwin(p.c, p.ro);
        if (!x) return;
        if (x.coffee) {
          await keepTwin(x);
          coffee = x.coffee;
        }
      }
      let roaster_id = known;
      if (p.ro && !known && !coffee) roaster_id = (await data.save('roasters', { name: p.ro })).id;
      if (!coffee) {
        const row = { roaster_id, decaf: !!p.c.decaf };
        for (const k of COFFEE_KEYS) if (k !== 'decaf') row[k] = String(p.c[k] || '');
        coffee = await data.save('coffees', row);
      }
      // Méthode de la recette absente du poste : on l'ajoute.
      if (!setupMethods(setup).some((x) => x.id === p.r.m)) await data.save('setups', { id: setup.id, methods: [...(setup.methods || []), p.r.m] });
      const m = methodOf(p.r.m);
      const params = importParams(p, setup);
      const variant = (p.r.n || autoName(m, params)).trim() + (p.f ? ` · ${p.f}` : '');
      const lo = num(p.r.tl);
      const hi = num(p.r.th);
      const rec = await data.save('recipes', { coffee_id: coffee.id, setup_id: setup.id, method_id: p.r.m, variant: variant.slice(0, 60), status: 'test', params, notes: '', target_lo: lo > 0 && hi >= lo ? lo : null, target_hi: lo > 0 && hi >= lo ? hi : null });
      await data.setProfile({ current_coffee_id: coffee.id, current_recipe_id: rec.id });
      U.importing = null;
      U.importText = '';
      home();
      flash(t('Recette ajoutée à tes cafés'));
    }),
  dosestep: (v) => {
    const r = currentRecipe();
    const d = tenth(Math.max(0.1, (U.doseToday || num(r.params.dose)) + +v * 0.1));
    U.doseToday = Math.abs(d - num(r.params.dose)) < 0.01 ? null : d;
  },
  doseset: (v) => {
    const r = currentRecipe();
    U.doseToday = Math.abs(+v - num(r.params.dose)) < 0.01 ? null : tenth(+v);
  },
  dosekeep: () =>
    busy(async () => {
      const r = currentRecipe();
      const m = methodOf(r.method_id);
      const params = scaleParams(m, r.params, U.doseToday);
      await data.save('recipes', { id: r.id, params, ...renamed(m, r, params) });
      U.doseToday = null;
      U.sheet = '';
      flash(t('Recette mise à jour'));
    }),
  // Langue : retenue sur le téléphone tout de suite, et sur le compte pour les autres téléphones.
  setlang: async (v) => {
    setLang(v);
    flash(t('Langue : {l}', { l: v ? LANGS[v] : t('Automatique') }));
    await data.setProfile({ lang: v || null });
  },
  setmode: async (v) => {
    U.sheet = '';
    await data.setProfile({ measure_mode: v });
    flash(t('Mesure : {m}', { m: t(MEASURE_MODES[v].label) }));
  },
  gearask: (v) => {
    const text = U.screen === 'wiz' ? U.wiz.q[v] : U.form[v];
    U.gearAsk = { kind: v, ...guessGear(D().catalog, text) };
    U.sheet = 'gearask';
  },
  gearthis: (v) => {
    gearTake(U.gearAsk.kind, v);
    U.sheet = '';
  },
  gearsend: () =>
    busy(async () => {
      const { kind, brand, model } = U.gearAsk;
      const name = `${brand.trim()} ${model.trim()}`.replace(/\s+/g, ' ').slice(0, 80).trim();
      if (brand.trim().length < 2 || !model.trim() || sameGear(brand, model)) throw new Error(t('Indique la marque et le modèle.'));
      const g = findGear(D().catalog, kind, name);
      if (!g) {
        await data.requestGear(kind, name);
        U.asked.push(name);
      }
      gearTake(kind, g ? gearLabel(g) : name);
      U.sheet = '';
      flash(g ? t('Il est déjà au catalogue') : t('Demande envoyée, merci !'));
    }),
  // administration : demandes de matériel
  gropen: (v) => {
    const x = U.cpt.asks.find((y) => y.id === v);
    const s = (n) => (n === null || n === undefined ? '' : fr(Number(n), 2));
    U.gr = U.gr?.id === v ? null : { id: v, kind: x.kind, q: x.name, add: false, ...guessGear(D().catalog, x.name), builtin: x.builtin, stepless: !!x.stepless, grind_step: s(x.grind_step), grind_min: s(x.grind_min), grind_max: s(x.grind_max), coarser_up: true };
  },
  gradd: () => (U.gr.add = !U.gr.add),
  grstep: (v) => (U.gr.stepless = !!v),
  grlink: (v) => gearAdmin(() => cpt.gearDone(U.gr.id, v), t('Poste mis à jour')),
  grvague: async () => {
    if (await ask(t('Redemander le modèle ? La personne verra un message dans son appli, et ses tasses ne bougent pas.'), t('Redemander'))) {
      gearAdmin(() => cpt.gearDone(U.gr.id), t('On lui redemandera son modèle'));
    }
  },
  grsave: () => {
    const G = U.gr;
    const grinder = G.kind === 'grinder' || G.builtin;
    return gearAdmin(async () => {
      if (G.brand.trim().length < 2 || !G.model.trim()) throw new Error(t('Indique la marque et le modèle.'));
      const lo = num(G.grind_min);
      const hi = num(G.grind_max);
      if (grinder && ((lo === null) !== (hi === null) || (lo !== null && !(hi > lo)))) throw new Error(t('Graduation du moulin : indique le mini et le maxi (le maxi plus grand).'));
      await cpt.gearAdd(G.id, { brand: G.brand.trim(), model: G.model.trim(), builtin: G.builtin, ...(grinder ? { stepless: G.stepless, grind_step: G.stepless ? null : num(G.grind_step), grind_min: lo, grind_max: hi, coarser_up: G.coarser_up } : {}) });
    }, t('Ajouté au catalogue, poste mis à jour'));
  },
  gearpick: (v, el) => {
    if (!U.form) return;
    const kind = v === 'grinder' ? 'grinder' : 'machine';
    U.form[kind] = el.dataset.g;
    const box = document.querySelector(`[data-in="s.${kind}"]`);
    if (box) box.value = el.dataset.g; // sinon le champ quitté remettrait le texte tapé
    if (kind === 'grinder' || U.form.grinder_builtin) gearFill(U.form);
  },
  pumprec: () => {
    stopPump();
    U.pumpRec = { phase: 'intro' };
    U.sheet = 'pump';
  },
  pumpgo: async () => {
    const setup = currentSetup();
    const P = (U.pumpRec = { phase: 'calm', p: 0 });
    render();
    try {
      const ref = await recordPump((phase, x) => {
        if (U.pumpRec !== P) return;
        P.p = x;
        if (phase !== P.phase) {
          P.phase = phase;
          render();
        } else {
          const b = root.querySelector('#pumpbar');
          if (b) b.style.width = `${Math.round(x * 100)}%`;
        }
      });
      if (U.pumpRec !== P) return;
      data.savePump(setup.id, ref);
      if (U.run) U.run.pumpMiss = false;
      setPumpAuto(true);
      P.phase = 'done';
      P.weak = ref.quality < MIN_QUALITY;
      render();
      // Test en direct : l'indicateur suit la pompe tant que la fenêtre est ouverte.
      pumpOff = await listen((f) => {
        if (U.sheet !== 'pump' || U.pumpRec !== P) return stopPump();
        const el = root.querySelector('#pumplive');
        const on = pumpScore(f, ref.pump, ref.ambient) > 0.15;
        if (el) {
          el.classList.toggle('on', on);
          el.textContent = on ? t('Pompe en marche') : t('Pompe arrêtée');
        }
      });
    } catch (e) {
      if (U.pumpRec !== P) return;
      P.phase = 'error';
      const msg = String(e?.name || '') + String(e?.message || '');
      P.error = /Permission|NotAllowed/i.test(msg) ? t('Accès au micro refusé : autorise-le dans les réglages du téléphone.') : /Pompe non entendue/.test(msg) ? t('Pompe non entendue : rapproche le téléphone de la machine et réessaie.') : t('Micro indisponible sur cet appareil');
      render();
    }
  },
  pumpdone: () => {
    stopPump();
    U.pumpRec = null;
    U.sheet = '';
  },
  pumpforget: async () => {
    const id = currentSetup()?.id;
    if (!(await ask(t('Oublier le bruit de la pompe ? Il sera oublié sur tous tes appareils.'), t('Oublier'), true))) return;
    await data.forgetPump(id);
    flash(t('Empreinte de la pompe oubliée'));
  },
  manualstart: () => {
    stopPump();
    U.run.pump = false;
    U.run.pumpMiss = U.run.borrowed; // l'empreinte d'un autre appareil n'a pas suffi : on propose la sienne
    startClock();
  },
  stop: () => {
    stopPump();
    stopClock();
    const m = methodOf(U.run.methodId);
    U.run.params[m.clock] = U.run.elapsed;
    U.screen = 'result';
  },
  cancelrun: () => {
    stopPump();
    stopClock();
    U.run = null;
    home();
  },
  step: (v) => {
    const [key, dir] = v.split(':');
    const P = U.run.params;
    const setup = runSetup();
    const cur = FIELDS[key]?.type === 'time' ? P[key] || 0 : num(P[key]) ?? (key === 'grind' ? 0 : 0);
    const n = Math.max(ADDS.includes(key) ? 5 : 0, Math.round((cur + +dir * stepOf(key, setup)) * 100) / 100);
    P[key] = n;
  },
  mix: (v) => (U.run.params.mix = num(U.run.params.mix) === +v ? null : +v),
  tastefull: () => {
    const R = U.run;
    R.full = !(R.full ?? (Object.keys(R.taste).length > 0 || R.flavors?.length > 0));
    if (!R.full) Object.assign(R, { taste: {}, flavors: [] }); // refermé : rien de caché n'est enregistré
  },
  tclear: (v) => delete U.run.taste[v],
  openwheel: () => {
    U.wh = { rot: wheelStart(U.run.flavors || []), on: false };
    U.sheet = 'wheel';
  },
  flavor: (v) => {
    navigator.vibrate?.(12);
    const s = new Set(U.run.flavors || []);
    if (s.has(v)) s.delete(v);
    else s.add(v);
    U.run.flavors = cleanFlavors([...s]);
  },
  // Toucher la note déjà choisie l'efface.
  rate: (v) => (U.run.rating = U.run.rating === +v ? null : +v),
  // Reprendre la notation (et les mesures) d'une de ses tasses depuis l'historique.
  editbrew: (v) => {
    const b = find('brews', v);
    if (!b || b.user_id !== me()) return;
    const r = find('recipes', b.recipe_id);
    U.run = { editId: b.id, setupId: b.setup_id, recipeId: b.recipe_id, coffeeId: b.coffee_id, methodId: b.method_id, params: { ...b.params, ...(num(b.params?.tds) ? { tds: fr(num(b.params.tds), 2) } : {}) }, taste: { ...b.taste }, flavors: [...(b.flavors || [])], rating: b.rating || null, notes: b.notes || '', target: targetOf(r, methodOf(b.method_id)) };
    U.more = !!b.notes;

    go('result');
  },
  savebrew: () =>
    busy(async () => {
      const R = U.run;
      const m = methodOf(R.methodId);
      if (R.editId) {
        // Le reste de la tasse (étapes, coût, paquet, date) ne bouge pas.
        const { tds: _, mix: _m, ...before } = find('brews', R.editId)?.params || {};
        const params = { ...before, ...cleanParams(m, R.params) };
        Object.assign(params, mixOf(R, params));
        const tds = num(R.params.tds);
        if (tds > 0 && tds < 30) params.tds = tds;
        await data.save('brews', { id: R.editId, params, taste: cleanTaste(R.taste), flavors: cleanFlavors(R.flavors), rating: R.rating || null, notes: String(R.notes || '').trim() });
        back();
        flash(t('Tasse modifiée'));
        return;
      }
      const recipe = await ensureRecipe(R);
      const params = cleanParams(m, R.params);
      Object.assign(params, mixOf(R, params));
      if (num(R.params.tds) > 0 && num(R.params.tds) < 30) params.tds = num(R.params.tds);
      // Coût figé au prix du paquet d'aujourd'hui : un prochain paquet plus cher ne change pas les anciennes tasses.
      const cost = costPerCup(find('coffees', R.coffeeId), params.dose);
      if (cost !== null) params.cost = cost;
      // Paquet utilisé (date de torréfaction) : sert à suivre l'âge du café et à séparer les paquets.
      const rd = find('coffees', R.coffeeId)?.roast_date;
      if (/^\d{4}-\d{2}-\d{2}/.test(rd || '')) params.roasted = String(rd).slice(0, 10);
      const brew = await data.save('brews', { coffee_id: R.coffeeId, setup_id: currentSetup().id, recipe_id: recipe.id, method_id: m.id, params, taste: cleanTaste(R.taste), notes: R.notes.trim(), ...(R.rating ? { rating: R.rating } : {}), ...(R.flavors?.length ? { flavors: cleanFlavors(R.flavors) } : {}) });
      if (D().profile.current_coffee_id !== R.coffeeId || D().profile.current_recipe_id !== recipe.id) await data.setProfile({ current_coffee_id: R.coffeeId, current_recipe_id: recipe.id });
      const setup = currentSetup();
      const byDate = (a, b) => String(b.brewed_at).localeCompare(String(a.brewed_at));
      const pool = D().brews.filter((b) => b.setup_id === setup.id && b.method_id === m.id).sort(byDate);
      const learn = { pool, history: pool.filter((b) => b.coffee_id === R.coffeeId) };
      const advice = nextAdvice(m, params, brew.taste, R.target, setup, freshOf(find('coffees', R.coffeeId), m.id), learn);
      // Mouture recalée sur l'âge et pas de nouvelle mouture conseillée : la recette suit la mouture du jour.
      let rec = recipe;
      if (R.aged && advice.kind !== 'grind' && num(params.grind) !== null && num(params.grind) !== num(recipe.params?.grind)) rec = await data.save('recipes', { id: recipe.id, params: { ...recipe.params, grind: num(params.grind) } });
      U.done = { brew, recipe: rec || recipe, advice };
      U.run = null;
      U.stack = [];
      U.screen = 'done';
      needMine();
    }),
  applyadv: () =>
    busy(async () => {
      const { recipe, advice } = U.done;
      const params = advice.kind === 'ratio' || advice.kind === 'add' ? { ...recipe.params, [advice.change.key]: advice.change.value } : { ...recipe.params, grind: advice.grind };
      const m = methodOf(recipe.method_id);
      // La recette porte le ratio dans son nom par défaut : on le tient à jour s'il n'a pas été renommé.
      await data.save('recipes', { id: recipe.id, params, status: recipe.status === 'ok' || recipe.status === 'test' ? 'tune' : recipe.status, ...renamed(m, recipe, params) });
      // Même espresso sous une autre boisson (« Espresso » et « Latte ») : la mouture suit partout.
      if (advice.kind === 'grind')
        for (const x of D().recipes.filter((y) => y.id !== recipe.id && y.coffee_id === recipe.coffee_id && y.setup_id === recipe.setup_id && y.method_id === recipe.method_id && ['dose', 'out', 'water', 'grind'].every((k) => num(y.params?.[k]) === num(recipe.params?.[k])))) await data.save('recipes', { id: x.id, params: { ...x.params, grind: advice.grind } });
      flash(advice.kind === 'add' ? t('{g} g pour la prochaine tasse', { g: fr(advice.change.value, 1) }) : advice.kind === 'ratio' ? t('Ratio {r} retenu', { r: `1:${fr(advice.ratio, 2)}` }) : t('Mouture {g} retenue', { g: fr(advice.grind, 2) }));
      leaveDone();
    }),
  validate: () =>
    busy(async () => {
      await data.save('recipes', { id: U.done.recipe.id, status: 'ok' });
      flash(t('Recette validée'));
      leaveDone();
    }),
  finish: () => leaveDone(),
  pubskip: () => (U.done.pub = !willPublish()),
  pubauto: () => {
    U.cpt.autoFor = U.done.brew.id;
    return ACT.pubyes();
  },
  pubyes: async () => {
    const v = U.done.brew.id;
    U.sheet = '';
    U.done.leave = true; // après un premier pseudo, on quitte aussi l'écran de fin
    await ACT.publish(v);
    if (U.sheet !== 'pseudo') home();
  },
  pubno: () => {
    const uid = D().user.id;
    cpt.setRefusals(uid, cpt.refusals(uid) + 1);
    home();
  },

  // comptoir
  cptreload: () => void loadComptoir({ force: true }),
  cptmore: () => void loadComptoir({ more: true }),
  cptonly: (v) => {
    Object.assign(U.cpt, { only: !!v, rows: null });
    loadComptoir({ force: true });
  },
  samegear: (v) => {
    Object.assign(U.cpt, { gear: U.cpt.gear === v ? '' : v, people: null });
    searchPeople();
  },
  // L'appli répond tout de suite ; si la base refuse, on revient en arrière.
  like: async (v) => {
    const x = findPost(v);
    if (!x || x.mine) return;
    const on = !x.liked;
    const set = (to) => eachPost((p) => p.id === v && p.liked !== to && Object.assign(p, { liked: to, likes: Number(p.likes) + (to ? 1 : -1) }));
    set(on);
    U.cpt.pop = on ? v : null;
    if (on) flash(t('☕ Un café offert à {name}', { name: x.handle }));
    render();
    U.cpt.pop = null;
    try {
      await cpt.like(v, on);
    } catch (e) {
      set(!on);
      flash(e.message);
    }
  },
  follow: async (v) => {
    const all = [...(U.cpt.rows || []), ...(U.cpt.who?.rows || []), ...(U.cpt.people || []), U.cpt.who?.p].filter((x) => x?.user_id === v);
    if (!all.length) return;
    const on = !all[0].following;
    const set = (to) => all.forEach((x) => (x.following = to));
    set(on);
    render();
    try {
      await cpt.follow(v, on);
      if (on) flash(t('Tu suis {name}', { name: all[0].handle }));
    } catch (e) {
      set(!on);
      flash(e.message);
    }
  },
  who: async (v) => {
    U.sheet = 'who';
    const W = (U.cpt.who = { p: null, rows: null, err: '' });
    render();
    try {
      const [p, rows] = await Promise.all([cpt.people({ user: v }), cpt.feed({ user: v })]);
      if (p[0]) Object.assign(W, { p: p[0], rows });
      else W.err = t('Cette personne n’est plus au comptoir.');
    } catch (e) {
      W.err = e.message;
    }
  },
  postmenu: (v) => Object.assign(U, { sheet: 'postmenu' }) && (U.cpt.menu = v),
  reportpost: (v) =>
    busy(async () => {
      await cpt.report(v);
      U.sheet = '';
      flash(t('Merci, on regarde ça.'));
    }),
  blockuser: (v) =>
    busy(async () => {
      await cpt.block(v, true);
      U.sheet = '';
      Object.assign(U.cpt, { me: undefined, who: null, people: U.cpt.people?.filter((x) => x.user_id !== v) ?? null, rows: U.cpt.rows?.filter((x) => x.user_id !== v) ?? null });
      needMine();
      flash(t('Bloqué. Tu peux revenir dessus dans Réglages › Mon pseudo.'));
    }),
  unblock: (v) =>
    busy(async () => {
      await cpt.block(v, false);
      Object.assign(U.cpt, { me: undefined, at: 0 });
      await needMine();
    }),
  // « Essayer » : même écran que pour une recette partagée (la mouture suit si c'est le même moulin).
  trypost: (v) => {
    const x = findPost(v);
    if (!x) return;
    U.importing = cpt.asShare(x);
    go('import');
  },
  publish: async (v) => {
    await needMine();
    const C = U.cpt;
    if (!C.me) {
      if (C.me === undefined) throw new Error(t('Coffeegeny ne répond pas : réessaie dans un instant.'));
      C.pending = v; // le champ reste vide : proposer le prénom reviendrait à le publier
      U.sheet = 'pseudo';
      return;
    }
    return busy(async () => {
      if (C.published.has(v)) {
        await cpt.unpublish(v);
        C.published.delete(v);
      } else {
        await sendPending();
        await cpt.publish(v);
        C.published.add(v);
        cpt.setRefusals(D().user.id, 0);
        await keepAuto(v);
        flash(t('Publiée au comptoir'));
      }
      C.at = 0;
    });
  },
  unpublish: async (v) => {
    if (!(await ask(t('Retirer cette tasse du comptoir ? Elle reste dans ton historique.'), t('Retirer'), true))) return;
    return busy(async () => {
      await cpt.unpublish(v);
      U.cpt.published.delete(v);
      U.cpt.rows = U.cpt.rows?.filter((x) => x.brew_id !== v) ?? null;
      if (U.cpt.who?.rows) U.cpt.who.rows = U.cpt.who.rows.filter((x) => x.brew_id !== v);
    });
  },
  savepseudo: () =>
    busy(async () => {
      const C = U.cpt;
      const h = cpt.cleanHandle(C.handle);
      if (!cpt.goodHandle(h)) throw new Error(t('Entre 3 et 20 caractères : lettres sans accent, chiffres, point, tiret ou tiret bas.'));
      C.me = await cpt.setProfile(h);
      Object.assign(C, { handle: h, at: 0 });
      const v = C.pending;
      C.pending = null;
      if (!v) return void flash(t('Pseudo enregistré'));
      U.sheet = '';
      await sendPending();
      await cpt.publish(v);
      C.published.add(v);
      cpt.setRefusals(D().user.id, 0);
      await keepAuto(v);
      if (U.screen === 'done' && U.done.leave) home();
      flash(t('Publiée au comptoir'));
    }),
  leavecomptoir: async () => {
    if (!(await ask(t('Quitter le comptoir ? Ton pseudo et tes tasses publiées seront effacés.'), t('Quitter'), true))) return;
    return busy(async () => {
      await cpt.leave();
      if (D().profile.auto_publish) await data.setProfile({ auto_publish: false });
      const { admin, spot } = U.cpt;
      U.cpt = { ...freshCpt(), me: null, admin, spot };
      flash(t('Tu as quitté le comptoir.'));
    });
  },
  // Café mis en avant : fiche déjà remplie, photo comprise ; il reste à vérifier et enregistrer.
  spotadd: async () => {
    const s = U.cpt.spot;
    if (!s) return;
    U.sheet = '';
    const x = await askTwin(s.coffee, s.roaster);
    if (!x) return;
    if (x.coffee) return busy(() => useTwin(x));
    ACT.newcoffee();
    for (const k of COFFEE_KEYS) if (s.coffee[k]) U.form[k] = s.coffee[k];
    U.form.roaster = s.roaster;
    if (s.photo) Object.assign(U.form, { photo: s.photo, photoChanged: true });
    U.form.more = U.form.checked = true;
  },
  savespot: () =>
    busy(async () => {
      const S = U.spot;
      const was = S.id && U.cpt.adm.spotlights.find((x) => x.id === S.id);
      const c = find('coffees', S.coffee);
      if (!c && !was) throw new Error(t('Choisis un de tes cafés'));
      if (S.shop_url && !/^https:\/\/\S+$/.test(S.shop_url.trim())) throw new Error(t('Le lien de la boutique doit commencer par https://'));
      const name = c ? find('roasters', c.roaster_id)?.name || '' : was.roaster;
      if (!(await ask(t('Afficher {name} chez tous les utilisateurs ? Semaine du {week}.', { name, week: weekLabel(S.starts_on, S.ends_on) }), was ? t('Enregistrer') : t('Programmer')))) return;
      const out = { ...(was ? { id: was.id } : {}), starts_on: S.starts_on, ends_on: S.ends_on, roaster: name, intro: S.intro.trim(), shop_url: S.shop_url.trim(), coffee: was?.coffee, sponsored: !!S.sponsored };
      // Café choisi : sa fiche et sa photo du moment. Sinon, celles déjà programmées restent.
      if (c) {
        out.coffee = {};
        for (const k of COFFEE_KEYS) if (c[k]) out.coffee[k] = c[k];
        out.photo = (await data.getPhoto(c.id).catch(() => '')) || '';
      }
      await cpt.saveSpotlight(out);
      U.spot = null;
      Object.assign(U.cpt, { adm: await cpt.admin(), at: 0 });
      flash(t('Mise en avant programmée'));
    }),
  delspot: async (v) => {
    if (!(await ask(t('Supprimer cette mise en avant pour tout le monde ?'), t('Supprimer'), true))) return;
    return busy(async () => {
      await cpt.deleteSpotlight(v);
      Object.assign(U.cpt, { adm: await cpt.admin(), at: 0 });
    });
  },
  review: (v) =>
    busy(async () => {
      const [id, hide] = v.split(':');
      await cpt.review(id, hide === '1');
      Object.assign(U.cpt, { adm: await cpt.admin(), at: 0 });
    }),

  // SOS réglage
  sos: (v) =>
    busy(async () => {
      const b = find('brews', v) || U.done?.brew;
      const m = methodOf(b.method_id);
      await sendPending();
      const s = await cpt.createSos(v, cpt.problemsOf(b, targetOf(find('recipes', b.recipe_id), m), m.clock) || []);
      U.sosOut = { ...s, img: sosPicture(s.data) };
      U.sheet = 'sos';
      loadSos();
    }),
  // Pendant le toucher : le lien est copié, puis le menu de partage du téléphone s'ouvre avec l'image.
  sosshare: async () => {
    const S = U.sosOut;
    const link = sosLink(S.token);
    await shareWithLink('Coffeegeny_SOS.png', S.img, link, t('SOS réglage'), `${problemText(S.data.problems)}. ${t('Propose-moi un réglage ici :')} ${link}`);
  },
  soscopy: () => copyLink(sosLink(U.sosOut.token)),
  sosin: (v) => {
    U.sosIn = v;
    U.sheet = 'sosin';
    loadSos();
  },
  sosagain: (v) => {
    const s = U.sos.find((x) => x.id === v);
    U.sosOut = { ...s, img: sosPicture(s.data) };
    U.sheet = 'sos';
  },
  sosdrop: (v) => busy(async () => (await cpt.dropReply(v), await loadSos())),
  sosclose: (v) =>
    busy(async () => {
      await cpt.closeSos(v);
      U.sheet = '';
      await loadSos();
      flash(t('SOS fermé'));
    }),
  // Réglage proposé : la recette de la tasse ratée le reprend, et redevient la recette en cours.
  sostry: (v) =>
    busy(async () => {
      const s = U.sos.find((x) => x.replies.some((r) => r.id === v));
      const rep = s.replies.find((r) => r.id === v);
      const b = find('brews', s.brew_id);
      const r = find('recipes', b?.recipe_id);
      if (!r) throw new Error(t('La recette de cette tasse n’existe plus.'));
      const m = methodOf(r.method_id);
      const params = { ...r.params };
      if (rep.grind !== null) params.grind = num(rep.grind);
      if (rep.yield !== null) params[sosYield(m)] = num(rep.yield);
      await data.save('recipes', { id: r.id, params, status: r.status === 'ok' || r.status === 'test' ? 'tune' : r.status, ...renamed(m, r, params) });
      await data.setProfile({ current_setup_id: r.setup_id, current_coffee_id: r.coffee_id, current_recipe_id: r.id });
      home();
      flash(t('Réglage de {name} prêt : à toi de jouer', { name: rep.name || t('Quelqu’un') }));
    }),
  sosstep: (v) => {
    const [k, dir] = v.split(':');
    const S = U.sosr;
    const st = k === 'grind' ? num(S.d.step) || 0.5 : 1;
    S[k] = Math.max(k === 'grind' ? 0 : 1, Math.round(((S[k] ?? 0) + +dir * st) * 100) / 100);
  },
  sossend: () =>
    busy(async () => {
      const S = U.sosr;
      if (S.grind === null && S.yield === null) throw new Error(t('Vérifie les valeurs de ton réglage.'));
      await cpt.sosReply(S.token, S.name.trim(), S.grind, S.yield);
      S.sent = true;
    }),
  // Partager un café : depuis sa fiche (v vide) ou après une tasse (v = la tasse).
  sharecafe: (v) =>
    busy(async () => {
      const b = v ? find('brews', v) || U.done?.brew : null;
      const c = find('coffees', b?.coffee_id || U.form?.id);
      const mine = D().brews.filter((x) => x.coffee_id === c.id && x.user_id === D().user.id);
      const rank = { ok: 0, tune: 1, test: 2 };
      const best = b || mine.filter((x) => x.rating).sort((x, y) => y.rating - x.rating || String(y.brewed_at).localeCompare(String(x.brewed_at)))[0];
      const rec = D().recipes.filter((x) => x.coffee_id === c.id).sort((x, y) => (rank[x.status] ?? 3) - (rank[y.status] ?? 3))[0];
      const good = best?.rating >= 4 ? best : null; // la tasse réussie, telle qu'elle a été faite ; sinon la recette
      const from = good || rec;
      const S = { coffee: c, roaster: find('roasters', c.roaster_id)?.name || '', rating: best?.rating || 0, flavors: b && cleanFlavors(b.flavors).length ? b.flavors : flavorCounts(mine, 5).map((f) => f.id), word: '', recipe: from ? { method_id: from.method_id, params: from.params, target_lo: rec?.target_lo, target_hi: rec?.target_hi } : null, grinder: from ? grinderName(find('setups', from.setup_id)) : '', photo: null, photoOn: false };
      const b64 = await data.getPhoto(c.id).catch(() => '');
      if (b64) {
        const img = new Image();
        img.src = `data:image/jpeg;base64,${b64}`;
        await img.decode().then(() => Object.assign(S, { photo: img, photoOn: true })).catch(() => {});
      }
      S.img = cafePicture(S);
      U.cafeOut = S;
      U.sheet = 'cafe';
    }),
  cafeshare: async () => {
    const S = U.cafeOut;
    const link = cafeLink(S);
    await shareWithLink('Coffeegeny_cafe.png', S.img, link, S.coffee.name, `${[S.coffee.name, S.roaster].filter(Boolean).join(', ')} ${link}`);
  },
  cafecopy: () => copyLink(cafeLink(U.cafeOut)),
  cafeadd: () => {
    const { d, url } = U.cafe;
    const ready = D().profile?.household_id && currentSetup();
    if (!ready) {
      try {
        localStorage.setItem(WEB_IMPORT, url);
      } catch {
        /* ignore */
      }
    }
    leaveSos();
    if (ready) return addCafe(d);
    else if (!D().user) U.auth.mode = 'up';
    if (!ready) flash(D().user ? t('Crée d’abord ton poste : ce café t’attend.') : t('Crée ton compte : ce café t’y attendra.'));
  },
  sosleave: () => leaveSos(),
  sosretry: () => openSosPage(U.sosr.token),

  // historique
  hscope: (v) => (U.hist.scope = v),
  hwho: (v) => (U.hist.who = v),
  hmethod: (v) => (U.hist.method = v),
  hmilk: () => (U.hist.milk = !U.hist.milk),
  hbest: () => (U.hist.best = !U.hist.best),
  stperiod: (v) => (U.stats.period = v),
  stwho: (v) => (U.stats.who = v),
  cmpmode: () => (U.hist.cmp = U.hist.cmp ? null : []),
  cmppick: (v) => {
    const c = U.hist.cmp;
    U.hist.cmp = c.includes(v) ? c.filter((x) => x !== v) : [...c, v];
    if (U.hist.cmp.length === 2) {
      U.compare = [...U.hist.cmp];
      U.hist.cmp = null;
      go('compare');
    }
  },
  delbrew: async (v) => {
    if (!(await ask(t('Supprimer cette tasse ?'), t('Supprimer'), true))) return;
    return busy(async () => {
      await data.remove('brews', v);
    });
  },

  // cafés
  // Procédé : chaque pastille s'ajoute ou se retire ; un procédé tapé à la main reste.
  proc: (v) => {
    const F = U.form;
    const same = (x) => [norm(v), norm(t(v))].includes(norm(x));
    const list = procList(F.process);
    F.process = (list.some(same) ? list.filter((x) => !same(x)) : [...list, t(v)]).join(', ');
  },
  newcoffee: () => {
    U.form = blankCoffee();
    go('coffee');
  },
  // Photo du paquet → champs pré-remplis (sur une fiche existante, seuls les champs vides sont complétés).
  photosrc: (v) => Object.assign(U, { sheet: 'src', srcAct: v }),
  help: (v) => Object.assign(U, { sheet: 'help', helpKey: v }),
  tastehelp: (v) => {
    Object.assign(U, { sheet: 'tastehelp', tasteKey: v });
    // Une fois la fenêtre affichée, on amène le critère touché en vue.
    requestAnimationFrame(() => document.getElementById(`thelp-${v}`)?.scrollIntoView({ block: 'nearest' }));
  },
  scanphoto: async (v) => {
    U.sheet = '';
    ACT.newcoffee();
    render();
    await ACT.scanlabel(v);
  },
  scanlabel: (v) =>
    busy(async () => {
      U.sheet = '';
      const { text, thumb, lines } = await ocr.scanWithThumb(v === 'gallery', () => {
        U.reading = true;
        render();
      }).finally(() => (U.reading = false));
      if (!text) return;
      // La photo de l'étiquette devient celle du paquet s'il n'en a pas encore (on peut la retirer).
      if (thumb && !U.form.photo) Object.assign(U.form, { photo: thumb, photoChanged: true });
      const found = localizeLabel(parseLabel(text, D().roasters, new Date(), lines));
      const F = U.form;
      const filled = [];
      for (const k of LABEL_KEYS) {
        if (found[k] === undefined) continue;
        if (F.id && F[k] && F[k] !== '') continue;
        F[k] = found[k];
        filled.push(k);
      }
      if (!filled.length) throw new Error(t('Rien de reconnu : reprends la photo de plus près, bien éclairée, étiquette à plat.'));
      F.scanned = filled;
      F.more = true;
      flash(tn(filled.length, '{n} champ rempli depuis l’étiquette', '{n} champs remplis depuis l’étiquette'));
    }),
  editcoffee: (v) => {
    const c = find('coffees', v);
    const left = stockLeft(c, D().brews);
    U.form = { ...c, roaster: find('roasters', c.roaster_id)?.name || '', roast_date: c.roast_date || '', bag_weight: c.bag_weight ?? '', price: c.price === null || c.price === undefined ? '' : fr(Number(c.price), 2), producer: c.producer || '', lot: c.lot || '', harvest: c.harvest || '', blend: (c.blend || []).map((r) => ({ name: r.name, pct: r.pct ?? '' })), photo: undefined, photoChanged: false, left: left === null ? '' : fr(left, 0), left0: left === null ? '' : fr(left, 0), scanned: [] };
    go('coffee');
    // La photo arrive à part (elle n'est pas dans les données chargées au démarrage).
    data
      .getPhoto(c.id)
      .catch(() => '')
      .then((b64) => {
        if (U.form?.id === c.id && U.form.photo === undefined) {
          U.form.photo = b64;
          if (U.screen === 'coffee') render();
        }
      });
  },
  cmore: () => (U.form.more = true),
  blendadd: () => (U.form.blend = [...(U.form.blend?.length ? U.form.blend : [{ name: '', pct: '' }]), { name: '', pct: '' }]),
  bagphoto: (v) =>
    busy(async () => {
      U.sheet = '';
      const b64 = await ocr.photo(v === 'gallery');
      if (b64) Object.assign(U.form, { photo: b64, photoChanged: true });
    }),
  bagphotorm: () => Object.assign(U.form, { photo: '', photoChanged: true }),
  // Nouveau paquet du même café : on ajoute un paquet au reste et on redemande la date de torréfaction.
  newbag: () => {
    const F = U.form;
    const w = num(F.bag_weight);
    if (!w) throw new Error(t('Indique d’abord le poids du paquet'));
    F.left = fr((num(F.left) || 0) + w, 0);
    F.roast_date = '';
    flash(t('Paquet ajouté : indique sa date de torréfaction, puis enregistre'));
  },
  twinsame: () => twinDone(U.twin),
  twinnew: () => twinDone({ fresh: true }),
  twinno: () => twinDone(null),
  savecoffee: () =>
    busy(async () => {
      const F = U.form;
      if (!F.id && !F.checked && String(F.name || '').trim()) {
        const x = await askTwin(F, F.roaster);
        if (!x) return;
        if (x.coffee) return useTwin(x);
        F.checked = true;
      }
      const id = await storeCoffee(F);
      if (!F.id) {
        await data.setProfile({ current_coffee_id: id, current_recipe_id: null });
        home();
      } else back();
      flash(t('Café enregistré'));
    }),
  coffeedone: () =>
    busy(async () => {
      const done = U.form.status !== 'done';
      await data.save('coffees', { id: U.form.id, status: done ? 'done' : 'active' });
      if (done && D().profile.current_coffee_id === U.form.id) await data.setProfile({ current_coffee_id: null, current_recipe_id: null });
      back();
      flash(t(done ? 'Paquet terminé' : 'Café remis en cours'));
    }),
  delcoffee: async () => {
    const n = D().brews.filter((b) => b.coffee_id === U.form.id).length;
    if (!(await ask(n ? tn(n, 'Supprimer ce café, ses recettes et sa tasse ? Pour tout le foyer.', 'Supprimer ce café, ses recettes et ses {n} tasses ? Pour tout le foyer.') : t('Supprimer ce café et ses recettes ?'), t('Supprimer'), true))) return;
    return busy(async () => {
      await data.remove('coffees', U.form.id);
      back();
      flash(t('Café supprimé'));
    });
  },

  // recettes
  newrecipe: (v) => newRecipeForm(v),
  editrecipe: (v) => openRecipeForm(find('recipes', v)),
  rmethod: (v) => newRecipeForm(v),
  dkmore: () => {
    const F = U.form;
    F.more = !(F.more ?? num(cleanParams(methodOf(F.method_id), F.params).grind) === null);
  },
  dkdose: (v) => setRatio(U.form, Math.max(1, (num(U.form.params.dose) || 0) + +v * 0.5), formRatio(U.form)),
  dkkind: (v) => {
    const F = U.form;
    const m = methodOf(F.method_id);
    if (kindOf(cleanParams(m, F.params)) === v) return;
    for (const k of [...ADDS, 'foam']) delete F.params[k];
    if (v) F.params[v] = startAmount(m, cleanParams(m, F.params), v);
  },
  dkname: (v) => {
    const [milk, foam] = v.split(':').map(Number);
    Object.assign(U.form.params, { milk, foam });
    const slider = root.querySelector('[data-in="dk.addr"]');
    if (slider && milk > +slider.max) slider.max = milk;
  },
  rstatus: (v) => (U.form.status = v),
  stepsedit: () => {
    const F = U.form;
    const m = methodOf(F.method_id);
    const def = defaultSteps(m, cleanParams(m, F.params));
    F.steps = (def.length ? def : [{ at: 0, key: 'pour' }]).map((s) => ({ at: timeInput(s.at), text: stepLabel({ ...s, water: undefined }), water: s.water ?? '' }));
  },
  stepadd: () => U.form.steps.push({ at: '', text: '', water: '' }),
  stepdel: (v) => U.form.steps.splice(+v, 1),
  stepsreset: () => (U.form.steps = null),
  saverecipe: () =>
    busy(async () => {
      const F = U.form;
      const m = methodOf(F.method_id);
      const params = cleanParams(m, F.params);
      if (F.steps) {
        const steps = cleanSteps(F.steps.map((s) => ({ at: parseTime(s.at), key: 'custom', text: String(s.text || '').trim(), water: s.water })));
        if (steps.length) params.steps = steps;
      }
      const lo = parseInt(F.target_lo, 10);
      const hi = parseInt(F.target_hi, 10);
      const row = {
        ...(F.id ? { id: F.id } : { coffee_id: F.coffee_id, setup_id: F.setup_id, method_id: F.method_id }),
        variant: String(F.variant || '').trim() || autoName(m, params),
        status: F.status,
        params,
        notes: String(F.notes || '').trim(),
        target_lo: lo > 0 && hi >= lo ? lo : null,
        target_hi: lo > 0 && hi >= lo ? hi : null,
      };
      const saved = await data.save('recipes', row);
      if (!F.id) await data.setProfile({ current_recipe_id: saved.id });
      back();
      flash(t('Recette enregistrée'));
    }),
  delrecipe: async () => {
    if (!(await ask(t('Supprimer cette recette ? Les tasses restent dans l’historique.'), t('Supprimer'), true))) return;
    return busy(async () => {
      await data.remove('recipes', U.form.id);
      back();
    });
  },

  // entretien
  care: (v) => {
    const [id, kind] = v.split('|');
    U.care = { id, kind };
    U.sheet = 'care';
  },
  careedit: (v) => {
    const [id, kind] = v.split('|');
    const s = find('setups', id);
    const c = careOf(s, kind);
    // Jamais réglé : le groupe attend une réponse, le détartrage est proposé allumé.
    U.form = { care: kind, id, on: s.care?.[kind] ? c.on : kind === 'group' ? undefined : true, every: c.every, last: c.from ? localDay(new Date(c.from)) : '' };
    U.sheet = 'careform';
  },
  careon: (v) => (U.form.on = v === 'true' ? true : v === 'false' ? false : null),
  carestep: (v) => {
    const { step, min, max } = CARE[U.form.care];
    U.form.every = Math.min(max, Math.max(min, U.form.every + +v * step));
  },
  caresave: () =>
    busy(async () => {
      const F = U.form;
      const s = find('setups', F.id);
      const old = careOf(s, F.care);
      const today = localDay(new Date());
      const same = old.from && F.last === localDay(new Date(old.from)); // date inchangée : on garde l'heure exacte
      // « Je ne sais pas » est une réponse : gardée à part de « jamais réglé », sans rappel.
      await saveCare(s, F.care, { on: F.on, every: F.every, from: F.on ? (same ? old.from : careFrom(F.last, today)) : old.from, snooze: same && old.every === F.every ? old.snooze : 0 });
      U.sheet = '';
      U.form = null;
      flash(t('Entretien enregistré'));
    }),
  caredone: () =>
    busy(async () => {
      const s = find('setups', U.care.id);
      await saveCare(s, U.care.kind, { from: new Date().toISOString(), snooze: 0 }, localDay(new Date()));
      U.sheet = '';
      flash(t('C’est noté, le compteur repart à zéro'));
    }),
  carelater: () =>
    busy(async () => {
      const s = find('setups', U.care.id);
      await saveCare(s, U.care.kind, { snooze: careCount(s, U.care.kind, D().brews) + CARE_LATER }, localDay(new Date()));
      U.sheet = '';
    }),

  // postes
  newsetup: () => {
    U.form = { id: null, name: D().setups.length ? '' : t('Cuisine'), machine: '', grinder: '', basket: '', water: '', scale: '', grind_stepless: false, grind_step: fr(0.5, 2), grind_min: '', grind_max: '', coarser_up: true, methods: ['m-espresso'] };
    go('setup');
  },
  editsetup: (v) => {
    const s = find('setups', v);
    U.form = { ...s, grind_stepless: !!s.grind_stepless, grind_step: fr(num(s.grind_step) ?? 0.5, 2), grind_min: s.grind_min ?? '', grind_max: s.grind_max ?? '', methods: [...(s.methods || [])] };
    go('setup');
  },
  stepless: (v) => (U.form.grind_stepless = !!v),
  newmethod: () => (U.form.newm = U.form.newm ? null : { name: '', base: 'm-pourover' }),
  nmbase: (v) => (U.form.newm.base = v),
  addmethod: () =>
    busy(async () => {
      const n = String(U.form.newm.name || '').trim();
      if (!n) throw new Error(t('Donne un nom à la méthode'));
      if (n.length > 40) throw new Error(t('Nom trop long (40 caractères au plus)'));
      const row = await data.save('custom_methods', { name: n, base_method: U.form.newm.base });
      U.form.methods = [...U.form.methods, `x-${row.id}`];
      U.form.newm = null;
      flash(t('Méthode « {name} » ajoutée', { name: n }));
    }),
  delmethod: async (v) => {
    const r = D().custom_methods.find((x) => x.id === v);
    const used = D().recipes.some((x) => x.method_id === `x-${v}`);
    if (!(await ask(used ? t('Supprimer « {name} » ? Ses recettes ne seront plus proposées, les tasses restent dans l’historique.', { name: r?.name }) : t('Supprimer « {name} » ?', { name: r?.name }), t('Supprimer'), true))) return;
    return busy(async () => {
      await data.remove('custom_methods', v);
      U.form.methods = U.form.methods.filter((x) => x !== `x-${v}`);
    });
  },
  smethod: (v) => {
    const l = U.form.methods;
    U.form.methods = l.includes(v) ? l.filter((x) => x !== v) : allMethods().map((m) => m.id).filter((id) => l.includes(id) || id === v);
  },
  savesetup: () =>
    busy(async () => {
      await storeSetup(U.form);
      back();
      flash(t('Poste enregistré'));
    }),
  delsetup: async () => {
    if (!(await ask(t('Supprimer ce poste et ses recettes ? Pour tout le foyer.'), t('Supprimer'), true))) return;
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
      flash(t('Code copié'));
    } catch {
      flash(D().household.invite_code);
    }
  },
  leavehouse: async () => {
    const alone = D().people.length <= 1;
    if (!(await ask(t(alone ? 'Quitter ce foyer ? Tu y es seul : tous ses cafés, recettes et tasses seront supprimés.' : 'Quitter ce foyer ? Ses données restent aux autres membres.'), t('Quitter'), true))) return;
    return busy(async () => {
      await data.leaveHousehold();
      U.stack = [];
      U.screen = 'household';
    });
  },
  newcode: async () => {
    if (!(await ask(t('Créer un nouveau code ? L’ancien ne permettra plus de rejoindre le foyer.'), t('Créer un code')))) return;
    return busy(async () => {
      await data.regenerateCode();
      flash(t('Nouveau code créé'));
    });
  },
  removemember: async (v) => {
    const name = personName(v);
    if (!(await ask(t('Retirer {name} du foyer ? Ses tasses restent dans l’historique.', { name }), t('Retirer'), true))) return;
    return busy(async () => {
      await data.removeMember(v);
      flash(t('{name} ne fait plus partie du foyer', { name }));
    });
  },
  exppdf: () =>
    busy(async () => {
      const b64 = await journalPdf(D(), { householdName: D().household?.name || '', grinderName });
      await supa.shareFile(`Coffeegeny_${t('carnet')}_${today()}.pdf`, b64, { base64: true, mime: 'application/pdf', title: t('Mon carnet Coffeegeny') });
    }),
  expcsv: (v) =>
    busy(async () => {
      const csv = v === 'coffees' ? coffeesCsv(D()) : brewsCsv(D());
      await supa.shareFile(`Coffeegeny_${t(v === 'coffees' ? 'cafes' : 'tasses')}_${today()}.csv`, csv, { mime: 'text/csv', title: t(v === 'coffees' ? 'Mes cafés' : 'Mes tasses') });
    }),
  sharecup: (v) =>
    busy(async () => {
      const brew = find('brews', v) || (U.done?.brew?.id === v ? U.done.brew : null);
      if (!brew) return;
      const coffee = find('coffees', brew.coffee_id);
      const b64 = cupImage({ brew, coffee, roaster: find('roasters', coffee?.roaster_id)?.name || '', setupGrinder: grinderName(find('setups', brew.setup_id)) });
      await supa.shareImage(`Coffeegeny_${today()}.png`, b64, { title: coffee?.name || 'Coffeegeny' });
    }),
  exportdata: () =>
    busy(async () => {
      await needMine();
      await supa.shareFile(`Coffeegeny_export_${new Date().toISOString().slice(0, 10)}.json`, data.exportJson(U.cpt.me ? { pseudo: U.cpt.me.handle, published_brews: [...U.cpt.published] } : null));
    }),
  deleteaccount: async () => {
    const alone = D().people.length <= 1;
    if (!(await ask(t(alone ? 'Supprimer définitivement ton compte, tes tasses, et ton foyer avec tous ses cafés et recettes ? C’est irréversible.' : 'Supprimer définitivement ton compte et tes tasses (les cafés et recettes restent aux autres membres du foyer) ? C’est irréversible.'), t('Supprimer mon compte'), true))) return;
    if (!(await ask(t('Dernière confirmation : supprimer mon compte maintenant ?'), t('Supprimer mon compte'), true))) return;
    return busy(async () => {
      await data.deleteAccount();
      U.stack = [];
      U.screen = 'auth';
      Object.assign(U.auth, { mode: 'in', info: t('Ton compte et tes données ont été supprimés.'), password: '' });
    });
  },
  opennews: () => ((U.news = CHANGELOG), (U.sheet = 'news')),
  installopen: () => (U.sheet = 'install'),
  installlater: () => (U.sheet = ''),
  installnever: () => {
    saveInstallState({ ...installState(), never: true });
    U.sheet = '';
  },
  installdetail: () => {
    U.sheet = '';
    if (U.screen !== 'settings') go('settings');
  },
  installnow: async () => {
    const ev = installEvt;
    if (!ev) return;
    installEvt = null;
    U.sheet = '';
    ev.prompt();
    const choice = await ev.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') flash(t('Coffeegeny est installé sur ton écran d’accueil.'));
  },
  copyweblink: async () => {
    try {
      await navigator.clipboard.writeText(webBase());
      flash(t('Lien copié : colle-le dans Safari.'));
    } catch {
      flash(webBase());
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
  else if (ns === 'hq') {
    U.hist.q = v;
    render();
  } else if (ns === 'dm') {
    U.demo.taste[key] = +v;
    const o = document.getElementById(`dv-${key}`);
    if (o) o.textContent = `${v} / 5`;
  } else if (ns === 'wz') {
    const W = U.wiz;
    if (!key.startsWith('q_')) W[key] = v;
    else {
      const kind = key.slice(2);
      const was = W[kind];
      W.q[kind] = v;
      W[kind] = '';
      if (was) return render(); // un autre moulin : sa fiche disparaît avec lui
      const box = document.getElementById('wzres');
      if (box) box.innerHTML = wizResults(kind);
    }
  } else if (ns === 'ga') {
    U.gearAsk[key] = v;
    const box = document.getElementById('ganear');
    if (box) box.innerHTML = gearAskNear();
  } else if (ns === 'gr') {
    U.gr[key] = v;
    const box = key === 'q' && document.getElementById('grhits');
    if (box) box.innerHTML = grHits();
  } else if (ns === 'cf') {
    // Phrase ou photo : l'image est refaite sur place, sans perdre le clavier.
    const S = U.cafeOut;
    S[key] = key === 'word' ? v.slice(0, WORD_MAX) : v;
    S.img = cafePicture(S);
    const im = document.getElementById('cafeimg');
    if (im) im.src = `data:image/png;base64,${S.img}`;
  } else if (ns === 'sr') {
    U.sosr[key] = key === 'name' ? v : num(v);
    const h = document.getElementById(`sr-${key}`);
    if (h) h.textContent = sosHint(key);
  } else if (k === 'cp.q') {
    U.cpt.q = v;
    U.cpt.people = null;
    searchPeople(300);
    render();
  } else if (ns === 'cp') U.cpt[key] = v;
  else if (ns === 'sp') U.spot[key] = v;
  else if (ns === 'cq') {
    U.cq = v;
    render();
  }
  else if (ns === 't') {
    U.run.taste[key] = +v;
    const row = el.closest('.taste');
    if (row) {
      row.classList.remove('unset');
      const label = TASTE.find(([x]) => x === key)?.[1] || '';
      row.querySelector('.tv').innerHTML = `<span class="val">${+v} / 5</span><button class="ib x" data-act="tclear" data-v="${key}" aria-label="Effacer ${label}">${ic('x')}</button>`;
    }
  } else if (ns === 'r') U.run[key] = v;
  else if (ns === 'rw') {
    const n = key === 'time' ? parseTime(v) : num(v);
    if (n !== null && (ADDS.includes(key) ? n > 0 : n >= 0)) U.run.params[key] = tenth(n);
  } else if (ns === 'dt') {
    const r = currentRecipe();
    const n = num(v);
    if (r && n > 0) U.doseToday = Math.abs(n - num(r.params.dose)) < 0.01 ? null : tenth(n);
  } else if (ns === 'rp') {
    U.run.params[key] = v;
    if (key === 'tds') {
      const m = methodOf(U.run.methodId);
      const x = extraction(m, { ...cleanParams(m, U.run.params), tds: num(v) });
      const el2 = root.querySelector('#eyv');
      if (el2) {
        el2.textContent = x ? `${x.estimated ? '≈ ' : ''}${fr(x.ey, 1)} %` : '–';
        el2.className = x ? `ey-${x.status}` : '';
      }
    }
  }
  else if (ns === 'c' || ns === 's' || ns === 'f') {
    U.form[key] = v;
    const box = ns === 's' && document.getElementById(`gs-${key}`);
    if (box) box.innerHTML = gearHits(key);
  }
  else if (ns === 'fp') {
    U.form.params[key] = v;
    // La tasse et le ratio suivent la saisie de la dose, de l'eau ou du poids en tasse.
    if (['dose', 'out', 'water'].includes(key)) drinkLive(k);
  } else if (ns === 'dk') {
    const F = U.form;
    const m = methodOf(F.method_id);
    const p = cleanParams(m, F.params);
    const n = num(v);
    F.ratio = formRatio(F); // champ vidé pendant la saisie : le ratio n'est pas perdu
    if (key === 'iced') {
      F.params.iced = v ? 1 : 0;
    } else if (!(n > 0)) return;
    else if (key === 'dose') setRatio(F, n, F.ratio);
    else if (key === 'ratio') setRatio(F, num(F.params.dose) || defaultsOf(m.id).dose, n);
    else F.params[kindOf(p)] = tenth(n);
    drinkLive(k);
  }
  else if (ns === 'nm') U.form.newm[key] = v;
  else if (ns === 'st') {
    const [i, f] = key.split('.');
    U.form.steps[+i][f] = v;
  }
  else if (ns === 'bl') {
    const [i, f] = key.split('.');
    if (!U.form.blend?.length) U.form.blend = [{ name: '', pct: '' }];
    U.form.blend[+i][f] = v;
  }
}
async function onChange(el) {
  const k = el.dataset.in;
  // Champs de recherche : déjà traités à la frappe ; leur « change » arrive quand le rendu les remplace.
  if (/^(hq|cq|cp|sp|sr|cf|dm|wz)\./.test(k)) return;
  if (k === 'x.weeknotice') {
    await data.setProfile({ week_notice: el.checked });
    return flash(t(el.checked ? 'Rappels activés' : 'Rappels désactivés'));
  }
  if (k === 'x.autopub') {
    await data.setProfile({ auto_publish: el.checked });
    return flash(t(el.checked ? 'Tes tasses réussies seront publiées' : 'Plus de publication automatique'));
  }
  if (k === 'x.notifyfollow') {
    U.cpt.me = await cpt.setProfile(U.cpt.me.handle, el.checked);
    return;
  }
  // Poids tapé : on réaffiche, arrondi au dixième (et la dose du jour recalcule le reste de la recette).
  if (k.startsWith('rw.') || k.startsWith('dt.')) return render();
  if (k === 'p.name') {
    const v = el.value.trim();
    if (!v) {
      el.value = myName();
      return flash(t('Le prénom ne peut pas être vide'));
    }
    if (v === myName()) return;
    await data.setProfile({ display_name: v });
    return flash(t('Prénom mis à jour'));
  }
  if (k === 'x.reminders') {
    setReminders(el.checked);
    syncReminders();
    return flash(t(el.checked ? 'Rappels activés' : 'Rappels désactivés'));
  }
  if (k === 'x.bagphoto') {
    const file = el.files?.[0];
    el.value = '';
    if (!file || !U.form) return;
    try {
      const b64 = await thumbFromFile(file);
      if (b64) Object.assign(U.form, { photo: b64, photoChanged: true });
    } catch {
      flash(t('Cette image ne peut pas être lue : essaie une autre photo.'));
    }
    return render();
  }
  if (k === 'x.backup') {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    const backup = readBackup(await file.text());
    if (!backup) return flash(t('Ce fichier n’est pas une sauvegarde Coffeegeny.'));
    const plan = planRestore(backup, D());
    const c = plan.counts;
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    if (!total) return flash(t('Tout ce que contient cette sauvegarde est déjà dans ton foyer.'));
    const msg = t('Ajouter à ton foyer : {c} cafés, {r} recettes, {b} tasses, {s} postes, {o} torréfacteurs ? Ce qui y est déjà ne sera pas recopié.', { c: c.coffees, r: c.recipes, b: c.brews, s: c.setups, o: c.roasters });
    if (!(await ask(msg, t('Restaurer')))) return;
    await busy(async () => {
      await data.restoreRows(plan.rows);
      flash(tn(total, 'Sauvegarde restaurée : {n} élément ajouté', 'Sauvegarde restaurée : {n} éléments ajoutés'));
    });
    return render();
  }
  if (k === 'x.importtext') {
    U.importText = el.value;
    return;
  }
  if (k === 'x.careoff') {
    U.form.on = !el.checked;
    return render();
  }
  if (k === 'x.stayon') {
    setStayOn(el.checked);
    return syncAwake();
  }
  if (k === 'x.pumpauto') {
    setPumpAuto(el.checked);
    return flash(el.checked ? t('Chrono auto activé') : t('Chrono auto désactivé'));
  }
  if (k === 'x.sound') {
    setSound(el.checked);
    if (el.checked) {
      unlockAudio();
      beep();
    }
    return;
  }
  if (k === 'hh.share') {
    await data.setShareCommunity(el.checked);
    return flash(t(el.checked ? 'Vos réglages sont partagés, merci !' : 'Vos réglages ne sont plus partagés'));
  }
  if (k === 'hh.rename') {
    const v = el.value.trim();
    if (!v) {
      el.value = D().household?.name || '';
      return flash(t('Le nom du foyer ne peut pas être vide'));
    }
    if (v === D().household?.name) return;
    await data.renameHousehold(v);
    return flash(t('Nom du foyer mis à jour'));
  }
  onInput(el);
  if (k === 's.grinder' || k === 's.machine' || k === 's.grinder_builtin') {
    if (k === 's.grinder' || U.form.grinder_builtin) gearFill(U.form);
    return render();
  }
  if (el.type === 'checkbox' || el.type === 'date') render();
}

/* ---------- démarrage ---------- */
// Langue choisie sur le compte (une autre fois, ou sur un autre téléphone) : elle s'applique ici aussi.
// Colonne absente (base pas encore migrée) : on garde le choix du téléphone.
function syncLang() {
  const p = D().profile;
  if (p && 'lang' in p && (p.lang || '') !== langPref()) setLang(p.lang || '');
}
data.onChange(syncLang);
let openAt = ''; // écran demandé par un lien (?go=demo), en attendant de savoir si on est connecté
async function enter(session) {
  const user = session?.user || (await supa.getSession())?.user;
  if (!user) {
    U.cpt = freshCpt();
    U.sos = null;
    data.clear();
    U.stack = [];
    U.screen = 'auth';
    // Lien de la page « Découvrir » : la démo s'ouvre directement.
    if (openAt === 'demo') {
      supa.countEvent('link');
      startDemo('');
    } else if (!openAt && !U.cafe && !U.sosr && U.auth.mode === 'start') supa.countEvent('home');
    if (openAt === 'privacy') go('privacy');
    openAt = '';
    return render();
  }
  if (openAt === 'demo') openAt = ''; // déjà connecté : la démo n'a pas lieu d'être
  if (data.loadCache(user) && D().profile?.household_id) {
    syncLang();
    if (['loading', 'auth'].includes(U.screen)) U.screen = 'matin';
    render();
  } else if (U.screen === 'auth') {
    U.screen = 'loading';
    render();
  }
  const waiting = data.pending();
  try {
    await data.refresh(user);
    syncLang();
    if (waiting) reportSync(waiting);
  } catch (e) {
    if (D().profile?.household_id) flash(t(data.pending() ? 'Hors ligne : tes modifications partiront au retour du réseau' : 'Hors ligne : données du dernier chargement'));
    else {
      U.screen = 'auth';
      U.auth.info = e.message;
    }
  }
  if (!D().profile?.household_id) {
    U.screen = 'household';
    // Compte créé aujourd'hui, démo jamais vue sur ce téléphone : elle s'ouvre d'abord (sauf café partagé en attente).
    if (!demoSeen() && !hasWebImport() && Date.now() - new Date(user.created_at || 0) < 864e5) startDemo('new');
  }
  else if (['loading', 'auth', 'household'].includes(U.screen)) U.screen = 'matin';
  if (D().profile?.household_id) {
    loadSos();
    checkNews();
  }
  if (openAt === 'privacy') go('privacy');
  openAt = '';
  render();
}
export function refresh() {
  if (D().user && !['chrono', 'result'].includes(U.screen)) data.refresh().then(reportSync, () => render());
}
// Retour du réseau : on envoie ce qui attend, puis on recharge (un autre membre a pu écrire entre-temps).
async function syncNow() {
  render();
  if (!D().user) return;
  const before = data.pending();
  try {
    await data.refresh();
  } catch {
    /* toujours hors ligne */
  }
  reportSync(before);
}
function reportSync(before = 0) {
  const dropped = data.takeDropped();
  const left = data.pending();
  if (dropped) flash(tn(dropped, 'Une modification a été refusée par la base et n’a pas été gardée.', '{n} modifications ont été refusées par la base et n’ont pas été gardées.'));
  else if (typeof before === 'number' && before > left) flash(tn(before - left, '{n} modification envoyée', '{n} modifications envoyées'));
  render();
}

export function init(el) {
  root = el;
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a || a.disabled) return;
    try {
      await ACT[a.dataset.act]?.(a.dataset.v, a);
    } catch (err) {
      flash(err?.message || t('Une erreur est survenue'));
    }
    render();
  });
  // Toucher une proposition ne ferme pas le champ avant que l'appui compte.
  el.addEventListener('mousedown', (e) => {
    if (e.target.closest?.('[data-act="gearpick"], [data-act="gearask"]')) e.preventDefault();
  });
  el.addEventListener('input', (e) => {
    if (e.target.closest('[data-in]')) onInput(e.target);
  });
  el.addEventListener('change', async (e) => {
    if (!e.target.closest('[data-in]')) return;
    try {
      await onChange(e.target);
    } catch (err) {
      flash(err?.message || t('Erreur'));
      render();
    }
  });
  data.onChange(() => {
    if (!['chrono', 'result', 'coffee', 'recipe', 'setup', 'auth'].includes(U.screen)) render();
  });
  refreshNotif();
  document.addEventListener('visibilitychange', () => !document.hidden && (refreshNotif(), U.sos?.length && loadSos(), D().profile?.household_id && checkNews()));
  initAwake(() => ({ screen: U.screen, running: U.screen === 'chrono' && !!U.run?.started }));
  window.__coffeegenyQuiet = quiet;
  initSwipe(el);
  window.addEventListener('popstate', onPop);
  // Lien de recette partagée (QR code scanné, lien touché) : aperçu dès que les données sont là.
  {
    // Lien de recette https://…/?r=… : gardé jusqu'à l'écran du matin (connexion Google comprise), puis retiré
    // de l'adresse pour ne pas le rouvrir à chaque rechargement.
    const q = new URLSearchParams(window.location.search);
    if (q.get('r')) {
      try {
        localStorage.setItem(WEB_IMPORT, window.location.href);
      } catch {
        /* ignore */
      }
      q.delete('r');
      const rest = q.toString();
      window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      installEvt = e;
      if (U.sheet === 'install') render();
    });
    window.addEventListener('appinstalled', () => {
      installEvt = null;
      if (U.sheet === 'install') U.sheet = '';
      render();
    });
  }
  // Lien d'un SOS réglage : ?sos=…
  const sosToken = new URLSearchParams(window.location.search).get('sos');
  if (/^[0-9a-f]{64}$/.test(sosToken || '')) openSosPage(sosToken);
  // Lien d'un café partagé : ?cafe=…
  if (/[?&]cafe=/.test(window.location.search)) U.cafe = { d: readCafe(window.location.search), url: window.location.href };
  // Raccourcis de l'icône (appui long sur l'icône, Android) : ./?go=brew (refaire mon café), newcoffee, history.
  // Déclarés dans manifest.webmanifest ; on attend que les données du foyer soient là.
  // Et depuis la page « Découvrir » (decouvrir/), sans compte : demo, privacy.
  const shortcut = new URLSearchParams(window.location.search).get('go');
  if (['brew', 'newcoffee', 'history', 'demo', 'privacy'].includes(shortcut)) {
    const q = new URLSearchParams(window.location.search);
    q.delete('go');
    const rest = q.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
    if (['demo', 'privacy'].includes(shortcut)) openAt = shortcut;
    let tries = 0;
    const goThere = () => {
      // « Refaire mon café » attend aussi le poste et le café en cours (au plus une minute).
      const ready = D().profile?.household_id && !U.wiz && (shortcut !== 'brew' || (currentSetup() && currentCoffee()));
      if (!ready) return tries++ < 120 && setTimeout(goThere, 500);
      if (['chrono', 'result'].includes(U.screen)) return;
      home();
      if (shortcut === 'newcoffee') ACT.newcoffee();
      else if (shortcut === 'history') go('history');
      else ACT.launch();
      render();
    };
    if (!openAt) goThere();
  }
  // Le réseau annoncé n'est pas toujours prêt à la seconde : on attend un peu, et on réessaie tant que des
  // modifications attendent.
  window.addEventListener('online', () => setTimeout(syncNow, 1500));
  setInterval(() => {
    if (data.pending() && navigator.onLine !== false && !['chrono', 'result'].includes(U.screen)) syncNow();
  }, 30000);
  window.addEventListener('offline', () => render());
  supa.onAuth((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      Object.assign(U.auth, { mode: 'newpw', info: t('Choisis ton nouveau mot de passe.') });
      U.screen = 'auth';
      return render();
    }
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') setTimeout(() => enter(session), 0);
  });
  render();
}
