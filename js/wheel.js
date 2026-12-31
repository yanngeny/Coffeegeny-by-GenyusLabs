// La grande roue des arômes : son centre est à gauche de l'écran, on la fait tourner du doigt et on touche un arôme.
// Les familles au centre, leurs notes autour. L'angle vit dans st.rot (degrés) ; la page n'est pas redessinée pendant
// qu'elle tourne : seule la variable CSS --r change.
import { FAMILIES, noteName, inkOn } from './flavors.js';
import { t } from './i18n.js';

const CX = -200; // centre de la roue, en pixels depuis le bord gauche
const RIN = 290; // rayon du cercle des familles
const NOTES = FAMILIES.flatMap((f) => f.notes.map(([id, , color]) => ({ id, color, f })));
const STEP = 360 / NOTES.length;
NOTES.forEach((n, i) => (n.a = (i + 0.5) * STEP));
const FAMS = FAMILIES.map((f) => {
  const mine = NOTES.filter((n) => n.f === f);
  return { ...f, from: mine[0].a - STEP / 2, to: mine.at(-1).a + STEP / 2 };
});
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
const deg = (x) => `${x.toFixed(2)}deg`;
const OUTER = NOTES.map((n, i) => `var(--bg) ${deg(i * STEP)} ${deg(i * STEP + 0.12)},${n.color} ${deg(i * STEP + 0.12)} ${deg((i + 1) * STEP)}`).join();
const INNER = FAMS.map((f) => `${f.color} ${deg(f.from + 0.4)} ${deg(f.to - 0.4)},var(--bg) ${deg(f.to - 0.4)} ${deg(f.to + 0.4)}`).join();

const famAt = (rot) => FAMS.findIndex((f) => wrap(-rot - f.from + 180) + 180 < f.to - f.from);
const middle = (f) => -(f.from + f.to) / 2;
// À l'ouverture : la famille du dernier arôme choisi, sinon « Floral », d'où l'on voit trois familles.
export const wheelStart = (sel) => middle(FAMS.find((f) => f.id === (NOTES.find((n) => n.id === sel.at(-1))?.f.id || 'floral')));

export function wheelHtml(sel, esc) {
  return `<div class="wh-w" id="wheel" style="background:conic-gradient(from calc(var(--r)*1deg + 90deg) at ${CX}px 50%,${OUTER})"><div class="wh-in" style="background:conic-gradient(from calc(var(--r)*1deg + 90deg),${INNER})"></div>${FAMS.map((f) => `<span class="wh-f" style="color:${inkOn(f.color)}" aria-hidden="true">${esc(t(f.name))}</span>`).join('')}${NOTES.map((n) => {
    const on = sel.includes(n.id);
    return `<button class="wh-n ${on ? 'on' : ''}" style="--a:${n.a.toFixed(2)};color:${inkOn(n.color)}" data-act="flavor" data-v="${n.id}" aria-pressed="${on}"><span>${esc(noteName(n.id))}${on ? ' ✓' : ''}</span></button>`;
  }).join('')}</div>`;
}

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let spin = 0; // animation en cours
function paint(el, st) {
  el.style.setProperty('--r', st.rot.toFixed(2));
  el.querySelectorAll('.wh-n').forEach((x, i) => (x.style.visibility = Math.abs(wrap(NOTES[i].a + st.rot)) < 62 ? '' : 'hidden'));
  // Le nom d'une famille reste sur la partie visible de sa part.
  el.querySelectorAll('.wh-f').forEach((x, i) => {
    const f = FAMS[i];
    const mid = wrap((f.from + f.to) / 2 + st.rot);
    const half = Math.max(0, (f.to - f.from) / 2 - 7);
    const a = Math.max(mid - half, Math.min(mid + half, 0));
    x.style.setProperty('--a', a.toFixed(2));
    x.style.paddingLeft = `${(212 / Math.cos((a * Math.PI) / 180)).toFixed(1)}px`; // toujours à 12 px du bord de l'écran
    x.style.visibility = Math.abs(a) < 28 ? '' : 'hidden';
  });
}
function run(step) {
  cancelAnimationFrame(spin);
  const loop = (now) => step(now) && (spin = requestAnimationFrame(loop));
  spin = requestAnimationFrame(loop);
}
function turnTo(el, st, to) {
  const from = st.rot;
  const by = wrap(to - from);
  if (calm()) return void ((st.rot = from + by), paint(el, st));
  let t0;
  run((now) => {
    t0 ??= now;
    const k = Math.min(1, (now - t0) / 380);
    st.rot = from + by * (1 - (1 - k) ** 3);
    paint(el, st);
    return k < 1 && el.isConnected;
  });
}
// st : { rot, turn }, gardé d'un rendu à l'autre ; turn (-1 ou 1) : flèche touchée, famille d'avant ou d'après. pick(id) : arôme touché.
export function mountWheel(el, st, pick) {
  if (!el) return;
  cancelAnimationFrame(spin);
  paint(el, st);
  if (st.turn) {
    const i = famAt(st.goal ?? st.rot); // deux touches rapides avancent de deux familles
    st.goal = middle(FAMS[(i + st.turn + FAMS.length) % FAMS.length]);
    st.turn = 0;
    turnTo(el, st, st.goal);
  }
  const angle = (e) => {
    const b = el.getBoundingClientRect();
    const x = e.clientX - b.left - CX;
    const y = e.clientY - b.top - b.height / 2;
    return { a: (Math.atan2(y, x) * 180) / Math.PI, r: Math.hypot(x, y) };
  };
  let d = null; // doigt posé : { a, y, moved, v, at }
  el.addEventListener('pointerdown', (e) => {
    cancelAnimationFrame(spin);
    st.goal = undefined;
    d = { a: angle(e).a, y: e.clientY, x: e.clientX, moved: false, v: 0, at: e.timeStamp };
  });
  el.addEventListener('pointermove', (e) => {
    if (!d || !(e.buttons || e.pointerType === 'touch')) return;
    if (!d.moved) {
      if (Math.hypot(e.clientY - d.y, e.clientX - d.x) < 7) return;
      d.moved = true;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
    }
    const { a } = angle(e);
    const by = a - d.a;
    const dt = Math.max(1, e.timeStamp - d.at);
    const was = Math.floor(-st.rot / STEP);
    st.rot += by;
    Object.assign(d, { a, at: e.timeStamp, v: d.v * 0.6 + (by / dt) * 0.4 });
    if (e.pointerType === 'touch' && Math.floor(-st.rot / STEP) !== was) navigator.vibrate?.(4); // un cran, à peine sensible
    paint(el, st);
  });
  const up = (e) => {
    if (!d) return;
    const { moved, v, at } = d;
    st.moved = moved;
    d = null;
    if (!moved || calm() || e.timeStamp - at > 80 || Math.abs(v) < 0.02) return;
    let last;
    let speed = Math.max(-0.6, Math.min(0.6, v)); // degrés par milliseconde ; elle ralentit toute seule
    run((now) => {
      const dt = last === undefined ? 16 : now - last;
      last = now;
      st.rot += speed * dt;
      speed *= Math.exp(-dt / 260);
      paint(el, st);
      return Math.abs(speed) > 0.004 && el.isConnected;
    });
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  // Après un glissement, le clic qui suit ne choisit rien. Sinon toute la part répond, pas seulement son nom.
  el.addEventListener(
    'click',
    (e) => {
      if (st.moved) {
        st.moved = false;
        e.stopPropagation();
        return;
      }
      if (e.target.closest('.wh-n')) return;
      const { a, r } = angle(e);
      const at = (((a - st.rot) % 360) + 360) % 360;
      if (r > RIN) pick(NOTES[Math.floor(at / STEP) % NOTES.length].id);
      else turnTo(el, st, middle(FAMS.find((f) => at >= f.from && at < f.to) || FAMS[0]));
    },
    true,
  );
}
