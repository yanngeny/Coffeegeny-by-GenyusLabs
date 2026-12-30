// Page « Découvrir » : les quatre boutons de l'exemple. Les textes sont dans la page (attributs data-*).
const $ = (id) => document.getElementById(id);
const buttons = [...document.querySelectorAll('.picks button')];
for (const b of buttons)
  b.addEventListener('click', () => {
    for (const x of buttons) x.setAttribute('aria-pressed', x === b);
    for (const k of ['title', 'from', 'to', 'way', 'why']) $(`a-${k}`).textContent = b.dataset[k];
  });
