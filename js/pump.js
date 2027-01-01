// Chrono au bruit de la pompe. On enregistre une fois sa machine : 3 s de calme, puis la pompe en marche.
// L'appli en garde une empreinte (énergie par bande de fréquences, en dB) et, pendant une tasse, compare chaque
// instant à l'empreinte de la pompe et à celle du calme : le chrono part quand la pompe se met en route et
// s'arrête quand elle se tait. Ça vaut pour toute pompe (vibrante, rotative) : c'est son empreinte à elle qui
// compte, pas une fréquence fixée d'avance. Rien n'est enregistré : le son est analysé à la volée, seule
// l'empreinte (quelques nombres) est gardée, sur l'appareil et sur le compte.

const BANDS = 24;
const F_LO = 40;
const F_HI = 8000;
const FRAME_MS = 50;

// Énergie moyenne par bande (échelle logarithmique de 40 Hz à 8 kHz), en dB, depuis un spectre en dB.
export function bandsOf(spectrumDb, sampleRate, fftSize) {
  const hz = sampleRate / fftSize;
  const out = new Array(BANDS);
  for (let b = 0; b < BANDS; b++) {
    const f0 = F_LO * (F_HI / F_LO) ** (b / BANDS);
    const f1 = F_LO * (F_HI / F_LO) ** ((b + 1) / BANDS);
    const i0 = Math.max(1, Math.floor(f0 / hz));
    const i1 = Math.max(i0 + 1, Math.ceil(f1 / hz));
    let p = 0;
    let n = 0;
    for (let i = i0; i < i1 && i < spectrumDb.length; i++) {
      const v = spectrumDb[i];
      p += Number.isFinite(v) ? 10 ** (v / 10) : 0;
      n++;
    }
    out[b] = n ? 10 * Math.log10(p / n + 1e-12) : -120;
  }
  return out;
}

// Empreinte = médiane de chaque bande sur les instants enregistrés (insensible à un bruit bref).
export function profileOf(frames) {
  if (!frames.length) return null;
  return frames[0].map((_, b) => {
    const v = frames.map((f) => f[b]).sort((x, y) => x - y);
    return Math.round(v[Math.floor(v.length / 2)] * 10) / 10;
  });
}

const dist = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0) / a.length);
const level = (f) => 10 * Math.log10(f.reduce((s, v) => s + 10 ** (v / 10), 0) / f.length + 1e-12);

// Écart entre la pompe et le calme : sous 4 dB, la pompe ne se distingue pas assez (téléphone trop loin, bruit).
export const pumpQuality = (pump, ambient) => (pump && ambient ? Math.round(dist(pump, ambient) * 10) / 10 : 0);
export const MIN_QUALITY = 4;

// Score d'un instant : +1 = c'est la pompe, −1 = c'est le calme. Plus proche de l'empreinte de la pompe que du
// calme, et assez fort : un bruit plus faible que la pompe à mi-chemin du calme ne compte pas.
export function pumpScore(frame, pump, ambient) {
  const dp = dist(frame, pump);
  const da = dist(frame, ambient);
  const s = (da - dp) / (da + dp + 1e-6);
  const mid = (level(pump) + level(ambient)) / 2;
  return level(frame) < mid && level(pump) > level(ambient) ? Math.min(s, -0.1) : s;
}

// Détecteur. On lui donne chaque instant (bandes + heure en ms) ; il renvoie 'start' ou 'stop' avec l'heure
// estimée du vrai début (premier instant de pompe) ou de la vraie fin (dernier instant de pompe).
// - Démarrage : pompe entendue sans interruption pendant onMs.
// - Arrêt : plus de pompe pendant offMs (gapMs pendant la préinfusion, où certaines machines pulsent).
// - Une « tasse » de moins de minMs (purge du groupe, faux départ) est oubliée : on se remet à l'écoute.
// Le calme est réappris en continu tant que la pompe ne tourne pas (hotte, radio qui changent).
export function pumpDetector(ref, opts = {}) {
  const { onMs = 300, offMs = 900, gapMs = 2500, preinfMs = 0, minMs = 4000, threshold = 0.15 } = opts;
  let ambient = ref.ambient.slice();
  let state = 'idle';
  let since = null;
  let first = null;
  let last = null;
  let started = null;
  return {
    get state() {
      return state;
    },
    get started() {
      return started;
    },
    push(frame, t) {
      if (state === 'done') return null;
      const on = pumpScore(frame, ref.pump, ambient) > threshold;
      if (state === 'idle') {
        if (on) {
          if (since === null) since = t;
          if (t - since >= onMs) {
            state = 'running';
            started = since;
            last = t;
            first = since;
            return { type: 'start', at: started };
          }
        } else {
          since = null;
          ambient = ambient.map((v, i) => v * 0.97 + frame[i] * 0.03);
        }
        return null;
      }
      if (on) {
        last = t;
        return null;
      }
      const allow = t - started < preinfMs + 1000 ? Math.max(offMs, gapMs) : offMs;
      if (t - last < allow) return null;
      if (last - first < minMs) {
        state = 'idle';
        since = null;
        started = null;
        return { type: 'cancel' };
      }
      state = 'done';
      return { type: 'stop', at: last + FRAME_MS };
    },
  };
}

/* ---------- micro (navigateur / WebView) ---------- */
// Écoute le micro et appelle onFrame(bandes, heure) toutes les 50 ms. Renvoie une fonction d'arrêt.
// Pas d'annulation d'écho, de réduction de bruit ni de gain auto : ils effaceraient justement le bourdonnement.
// Les tests posent window.__pumpFrames (fonction qui renvoie des bandes) à la place du micro.
export async function listen(onFrame) {
  if (typeof window !== 'undefined' && window.__pumpFrames) {
    const id = setInterval(() => onFrame(window.__pumpFrames(), Date.now()), FRAME_MS);
    return () => clearInterval(id);
  }
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Micro indisponible sur cet appareil');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  await ctx.resume?.();
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser();
  an.fftSize = 4096;
  an.smoothingTimeConstant = 0;
  src.connect(an);
  const buf = new Float32Array(an.frequencyBinCount);
  const id = setInterval(() => {
    an.getFloatFrequencyData(buf);
    onFrame(bandsOf(buf, ctx.sampleRate, an.fftSize), Date.now());
  }, FRAME_MS);
  return () => {
    clearInterval(id);
    stream.getTracks().forEach((tr) => tr.stop());
    ctx.close?.().catch?.(() => {});
  };
}

/* ---------- empreinte enregistrée, par poste et par appareil ---------- */
// Chaque micro entend à sa façon : une empreinte par appareil, gardée ici et sur le compte (table pump_prints). Un
// appareil qui n'a pas la sienne emprunte celle d'un autre, du même genre si possible.
const DEVICE = 'coffeegeny.device.v1';
let device = '';
export function deviceId() {
  if (device) return device;
  try {
    device = localStorage.getItem(DEVICE) || '';
    if (!device) localStorage.setItem(DEVICE, (device = crypto.randomUUID()));
  } catch {
    device ||= crypto.randomUUID();
  }
  return device;
}
// L'iPad se présente comme un Mac : on regarde le tactile et la taille, pas le nom du navigateur.
export function deviceKind() {
  if (!(navigator.maxTouchPoints > 1)) return 'computer';
  return Math.min(screen.width, screen.height) >= 700 ? 'tablet' : 'phone';
}
const valid = (r) => r?.pump?.length === BANDS && r?.ambient?.length === BANDS;
export function pickPrint(rows, setupId, me, kind) {
  const list = (rows || []).filter((r) => r.setup_id === setupId && valid(r.print));
  const rank = (r) => (r.device === me ? 2 : r.kind === kind ? 1 : 0);
  const [r] = list.sort((a, b) => rank(b) - rank(a) || String(b.print.at).localeCompare(String(a.print.at)));
  return r ? { ...r.print, borrowed: r.device !== me } : null;
}
const KEY = 'coffeegeny.pump.v1.';
const OFF = 'coffeegeny.pumpauto.off.v1';
export function localPrint(setupId) {
  try {
    const r = JSON.parse(localStorage.getItem(KEY + setupId) || 'null');
    return valid(r) ? r : null;
  } catch {
    return null;
  }
}
export const pumpRef = (setupId, rows) => localPrint(setupId) || pickPrint(rows, setupId, deviceId(), deviceKind());
export function savePumpRef(setupId, ref) {
  try {
    localStorage.setItem(KEY + setupId, JSON.stringify(ref));
  } catch {
    /* stockage plein ou bloqué */
  }
}
export function forgetPumpRef(setupId) {
  try {
    localStorage.removeItem(KEY + setupId);
  } catch {
    /* ignore */
  }
}
// iOS n'a pas d'autorisation durable du micro pour une appli de l'écran d'accueil : il la redemande presque à chaque
// écoute. Sur iPhone et iPad, l'écoute ne démarre donc que si on l'a choisie sur cet appareil ; ailleurs, d'office.
const ON = 'coffeegeny.pumpauto.on.v1';
export const micAsks = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export function pumpAutoOn() {
  try {
    return micAsks() ? localStorage.getItem(ON) === '1' : localStorage.getItem(OFF) !== '1';
  } catch {
    return !micAsks();
  }
}
export function setPumpAuto(on) {
  try {
    localStorage.setItem(ON, on ? '1' : '0');
    if (on) localStorage.removeItem(OFF);
    else localStorage.setItem(OFF, '1');
  } catch {
    /* ignore */
  }
}

// Enregistrement guidé : 3 s de calme, puis on attend que la pompe démarre (le niveau monte nettement) et on
// l'écoute 3 s. onStep(phase, avancement 0–1) pour l'affichage. Renvoie { pump, ambient, quality } ou lève une
// erreur (pompe pas entendue au bout de 30 s).
export function recordPump(onStep, { calmMs = 3000, pumpMs = 3000, waitMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const calm = [];
    const pump = [];
    let t0 = null;
    let tp = null;
    let ambient = null;
    let stop = null;
    const end = (fn, v) => {
      stop?.();
      stop = null;
      fn(v);
    };
    listen((f, t) => {
      if (t0 === null) t0 = t;
      if (!ambient) {
        calm.push(f);
        onStep('calm', Math.min(1, (t - t0) / calmMs));
        if (t - t0 >= calmMs) {
          ambient = profileOf(calm);
          t0 = t;
        }
        return;
      }
      if (tp === null) {
        onStep('wait', 0);
        if (level(f) > level(ambient) + 6 || dist(f, ambient) > 8) tp = t;
        else if (t - t0 > waitMs) return end(reject, new Error('Pompe non entendue : rapproche le téléphone de la machine et réessaie.'));
        else return;
      }
      pump.push(f);
      onStep('pump', Math.min(1, (t - tp) / pumpMs));
      if (t - tp >= pumpMs) {
        const p = profileOf(pump);
        end(resolve, { pump: p, ambient, quality: pumpQuality(p, ambient), at: new Date().toISOString() });
      }
    })
      .then((s) => (stop = s))
      .catch((e) => reject(e));
  });
}
