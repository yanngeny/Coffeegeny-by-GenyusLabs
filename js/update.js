// Vérifie les releases GitHub (un seul GET anonyme, aucune donnée envoyée) : la plus récente, et toutes celles
// publiées depuis la version installée, pour afficher les nouveautés cumulées.
import { REPO, VERSION } from './version.js';
import { t, lang } from './i18n.js';

const nums = (v) =>
  String(v)
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);

export function isNewer(remote, local) {
  const a = nums(remote);
  const b = nums(local);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}

const vOf = (rel) => String(rel.tag_name || '').replace(/^v/i, '');

// Releases publiées (ni brouillon ni préversion) plus récentes que `local`, la plus récente d'abord.
export function missedReleases(list, local) {
  return (list || [])
    .filter((r) => !r.draft && !r.prerelease && isNewer(vOf(r), local))
    .sort((a, b) => (isNewer(vOf(a), vOf(b)) ? -1 : isNewer(vOf(b), vOf(a)) ? 1 : 0))
    .map((r) => {
      const body = notesIn(r.body, lang());
      return { version: vOf(r), title: releaseTitle(body), notes: releaseNotes(body), rel: r };
    });
}

// Texte d'une release dans une langue : les notes écrites après une ligne « English: » sont l'anglais, le reste le
// français. Sans partie anglaise (anciennes versions), le français sert pour tout le monde.
export function notesIn(body, lng = 'fr') {
  const s = String(body || '');
  const m = s.match(/^\s*English\s*:\s*$/im);
  if (!m) return s;
  const fr = s.slice(0, m.index).trim();
  const en = s.slice(m.index + m[0].length).trim();
  return lng === 'en' && en ? en : fr;
}

export async function checkUpdate() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!r.ok) throw new Error(t('Impossible de joindre GitHub'));
  const list = await r.json();
  const missed = missedReleases(list, VERSION);
  const latest = missed[0]?.rel || list.find((x) => !x.draft && !x.prerelease) || {};
  const apk = (latest.assets || []).find((a) => /\.apk$/i.test(a.name) && !/debug/i.test(a.name)) || (latest.assets || []).find((a) => /\.apk$/i.test(a.name));
  return {
    newer: missed.length > 0,
    version: vOf(latest),
    url: apk?.browser_download_url || latest.html_url || `https://github.com/${REPO}/releases`,
    missed: missed.map(({ version, title, notes }) => ({ version, title, notes })),
  };
}

// Titre d'une release : « Coffeegeny 2.7.0 : une mouture qui apprend » → « une mouture qui apprend ».
export function releaseTitle(body) {
  const first = String(body || '').split(/\r?\n/).map((l) => l.trim()).find((l) => l && !/^[-*•]\s|^#|^\*\*full changelog|^https?:/i.test(l));
  return first ? first.replace(/^Coffeegeny [\d.]+ ?: /, '') : '';
}

// Nouveautés lisibles : les lignes « - … » du texte de la release, sinon son premier paragraphe.
export function releaseNotes(body) {
  const lines = String(body || '').split(/\r?\n/).map((l) => l.trim());
  const items = lines.filter((l) => /^[-*•]\s+/.test(l)).map((l) => l.replace(/^[-*•]\s+/, '').replace(/\*\*/g, '')).filter((l) => !/^https?:/.test(l));
  if (items.length) return items.slice(0, 6);
  const first = lines.find((l) => l && !/^#|^\*\*full changelog|^https?:/i.test(l));
  return first ? [first.replace(/^Coffeegeny [\d.]+ : /, '')] : [];
}
