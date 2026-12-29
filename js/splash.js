// Écran de démarrage animé, dans la continuité de l'écran fixe d'Android (logo sur fond brun) : la tasse se vide d'un
// trait, se remplit, le café tourne jusqu'à ce que l'appli soit prête, puis le fond se referme autour de la tasse, qui
// devient le bouton de lancement. Sur un autre écran que celui du matin : simple fondu.
// Un toucher passe l'animation ; pas d'animation si le téléphone demande de les réduire, ni après une mise à jour.
// Script classique chargé avant l'appli : il démarre sans attendre le reste.
(() => {
  const box = document.getElementById('splash');
  if (!box) return;
  const svg = box.querySelector('svg');
  const part = (k) => box.querySelector(`[data-p="${k}"]`);
  const [coffee, wave, arcs, glyph] = ['coffee', 'wave', 'arcs', 'glyph'].map(part);
  const metas = [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => [m, m.content]);

  const FILL = 550; // vidée puis remplie
  const TURN = 300; // tourne au moins ce temps
  const OPEN = 450;
  const LIMIT = 6000; // appli pas prête (réseau très lent) : on montre quand même son écran de chargement
  const SPEED = 360 / 650; // degrés par ms
  const SIZE = 150; // taille de la tasse au départ (voir index.html)
  const CUP = 172 / 200; // tasse / bouton (voir .launch dans styles.css)
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const mix = (a, b, k) => a + (b - a) * k;
  const inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
  const out = (x) => 1 - (1 - x) ** 3;

  let ready = false;
  let skip = false;
  let start = 0;
  let opening = null; // { at, angle, mode }
  let target = null;
  let gone = false;

  const finish = () => {
    if (gone) return;
    gone = true;
    box.remove();
    document.getElementById('app').style.opacity = '';
    for (const [m, c] of metas) m.content = c;
  };
  let still = false;
  try {
    still = sessionStorage.getItem('coffeegeny.nosplash') === '1'; // rechargement après une mise à jour (update.js)
    sessionStorage.removeItem('coffeegeny.nosplash');
  } catch {
    /* ignore */
  }
  if (still) return finish();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const [m] of metas) m.content = '#7a3e1d';

  // Bouton de lancement visible à l'écran, sans fenêtre par-dessus.
  const findTarget = () => {
    if (document.querySelector('#app .sheet')) return null;
    const b = document.querySelector('#app .s-matin .launch');
    const r = b?.getBoundingClientRect();
    return r && r.width && r.top >= 0 && r.top + r.height / 2 <= innerHeight ? { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2, glyph: b.querySelector('.glyph')?.innerHTML || '' } : null;
  };

  function draw(p) {
    // La première image est celle d'Android (tasse pleine) : vidée en 130 ms, puis remplie, avec une onde.
    const level = p < 130 ? 1 - inOut(p / 130) : out(clamp((p - 130) / (FILL - 130)));
    coffee.setAttribute('r', 14 * level);
    const w = ((p - 130) % 260) / 260;
    const pouring = p > 130 && p < FILL;
    wave.setAttribute('r', pouring ? 14 * level * w : 0);
    wave.setAttribute('stroke-width', 1.1 * (1 - clamp(w)));
    wave.setAttribute('opacity', pouring ? 0.7 * (1 - w) : 0);
    arcs.setAttribute('opacity', p < 130 ? 1 - clamp(p / 70) : clamp((p - 300) / 180));
  }
  const angleAt = (p) => (p < 130 ? 0 : SPEED * Math.max(0, p - 300));

  function frame(now) {
    if (gone) return;
    start ||= now;
    const p = now - start;
    if (!opening) {
      if (skip && ready) return finish();
      if (!calm) {
        draw(p);
        arcs.setAttribute('transform', `rotate(${angleAt(p)} 32 32)`);
      }
      if ((ready && (calm || p >= FILL + TURN)) || p > LIMIT) {
        if (calm) return finish();
        target = ready ? findTarget() : null;
        if (target) glyph.innerHTML = target.glyph;
        const angle = angleAt(p);
        // Les reflets finissent droits, comme sur le bouton (dessin identique tous les 180°).
        opening = { at: now, angle, end: Math.ceil((angle + 60) / 180) * 180, morph: !!target };
      }
      return requestAnimationFrame(frame);
    }
    const x = clamp((now - opening.at) / OPEN);
    if (x >= 1 || skip) return finish();
    draw(FILL + TURN);
    arcs.setAttribute('transform', `rotate(${mix(opening.angle, opening.end, out(x))} 32 32)`);
    if (opening.morph) {
      const k = inOut(x);
      target = findTarget() || target; // l'écran peut encore bouger (données qui arrivent)
      const { x: cx, y: cy, r } = target;
      const far = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy)) + 10;
      box.style.clipPath = `circle(${mix(far, r, k)}px at ${cx}px ${cy}px)`;
      svg.style.transform = `translate(${mix(0, cx - innerWidth / 2, k)}px, ${mix(0, cy - innerHeight / 2, k)}px) scale(${mix(1, (2 * r * CUP) / SIZE, k)})`;
      glyph.setAttribute('opacity', clamp((x - 0.45) / 0.4));
      glyph.setAttribute('transform', `translate(32 32) scale(${mix(0.5, 1, out(clamp((x - 0.45) / 0.5)))}) translate(-32 -32)`);
      document.getElementById('app').style.opacity = clamp((x - 0.3) / 0.5);
    } else {
      box.style.opacity = 1 - out(x);
      svg.style.transform = `scale(${mix(1, 1.25, out(x))})`;
    }
    requestAnimationFrame(frame);
  }
  box.addEventListener('click', () => (skip = true));
  window.__splashReady = () => (ready = true); // appelé par ui.js dès que le premier écran est là
  requestAnimationFrame(frame);
})();
