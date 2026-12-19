// Emplacement du fichier JSON : Android = Storage Access Framework (téléphone, Google Drive, etc.),
// navigateur = File System Access API (pratique pour développer sur PC).
let plugin;
function plug() {
  if (plugin === undefined) {
    // Sans bundler, le pont natif expose les plugins via Capacitor.Plugins.
    const C = window.Capacitor;
    plugin = C?.isNativePlatform?.() ? C.Plugins?.CoffeegenyFile ?? C.registerPlugin?.('CoffeegenyFile') ?? null : null;
  }
  return plugin;
}

export const isNative = () => !!plug();

const REF_KEY = 'coffeegeny.file.v1';
const FILE_NAME = 'Coffeegeny_data.json';
let memRef = null;

export function loadRef() {
  try {
    const r = JSON.parse(localStorage.getItem(REF_KEY));
    if (r?.kind === 'saf' && r.uri) return (memRef = r);
  } catch {
    /* ignore */
  }
  return memRef;
}
export function saveRef(ref) {
  memRef = ref;
  try {
    if (ref?.kind === 'saf') localStorage.setItem(REF_KEY, JSON.stringify({ kind: 'saf', uri: ref.uri, name: ref.name }));
    else localStorage.removeItem(REF_KEY);
  } catch {
    /* ignore */
  }
}

const JSON_TYPES = [{ description: 'Coffeegeny', accept: { 'application/json': ['.json'] } }];

export async function pick(create) {
  const p = plug();
  if (p) {
    const r = await p.pick({ create, name: FILE_NAME });
    return { kind: 'saf', uri: r.uri, name: r.name };
  }
  if (window.showSaveFilePicker) {
    const h = create
      ? await window.showSaveFilePicker({ suggestedName: FILE_NAME, types: JSON_TYPES })
      : (await window.showOpenFilePicker({ types: JSON_TYPES }))[0];
    return { kind: 'fs', name: h.name, handle: h };
  }
  throw new Error('Sélecteur de fichier indisponible ici.');
}

export async function read(ref) {
  if (ref.kind === 'saf') return (await plug().read({ uri: ref.uri })).text;
  return (await (await ref.handle.getFile()).text()) || null;
}

export async function write(ref, text) {
  if (ref.kind === 'saf') {
    await plug().write({ uri: ref.uri, text });
    return;
  }
  const w = await ref.handle.createWritable();
  await w.write(text);
  await w.close();
}

// Ouvre une page dans le navigateur (téléchargement d'une mise à jour).
export async function openBrowser(url) {
  const p = plug();
  if (p) {
    try {
      return await p.openBrowser({ url });
    } catch {
      window.location.href = url;
      return;
    }
  }
  window.open(url, '_blank', 'noopener');
}
