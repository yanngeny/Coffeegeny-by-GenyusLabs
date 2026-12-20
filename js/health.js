// Santé Connect (Android 14 et plus) : chaque tasse que tu bois ajoute sa caféine estimée à ton suivi santé.
// Réglage propre à ce téléphone, désactivé par défaut. Rien n'est envoyé ailleurs que dans Santé Connect.
import { brewCaffeine } from './caffeine.js';

const KEY = 'coffeegeny.health.v1';
const plugin = () => window.Capacitor?.Plugins?.CoffeegenyHealth;

export function enabled() {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}
function store(on) {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {}
}

// { available, granted } — available est faux hors application Android 14+.
export async function status() {
  const p = plugin();
  if (!p) return { available: false, granted: false };
  try {
    const r = await p.status();
    return { available: !!r.available, granted: !!r.granted };
  } catch {
    return { available: false, granted: false };
  }
}

// Active le suivi : demande l'autorisation si besoin. Renvoie true si c'est accordé.
export async function enable() {
  const p = plugin();
  if (!p) return false;
  let ok = false;
  try {
    const s = await p.status();
    ok = !!s.granted || !!(await p.request()).granted;
  } catch {}
  store(ok);
  return ok;
}
export const disable = () => store(false);

// Ajoute (ou remet à jour) la caféine d'une tasse. Silencieux en cas d'échec : le café passe avant.
export async function logBrew(brew, coffee) {
  const p = plugin();
  const mg = brewCaffeine(brew, coffee);
  if (!p || !enabled() || !mg) return false;
  try {
    await p.writeCaffeine({ id: brew.id, mg, at: brew.brewed_at || new Date().toISOString(), name: coffee?.name || 'Café' });
    return true;
  } catch {
    return false;
  }
}
export async function forgetBrew(id) {
  const p = plugin();
  if (!p || !enabled()) return;
  try {
    await p.remove({ id });
  } catch {}
}
