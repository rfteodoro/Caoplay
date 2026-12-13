// Parser de listas M3U/M3U8 e classificação de entradas por tipo de mídia.

const ATTR_RE = /([\w-]+)="([^"]*)"/g;

/** Remove acentos e caixa para busca e heurísticas. */
export function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function parseExtinf(line) {
  const body = line.slice('#EXTINF:'.length);
  let comma = -1;
  let inQuotes = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ',' && !inQuotes) { comma = i; break; }
  }
  const head = comma >= 0 ? body.slice(0, comma) : body;
  const name = comma >= 0 ? body.slice(comma + 1).trim() : '';

  const attrs = {};
  let match;
  ATTR_RE.lastIndex = 0;
  while ((match = ATTR_RE.exec(head))) {
    attrs[match[1].toLowerCase()] = match[2];
  }

  return {
    name: name || attrs['tvg-name'] || 'Sem nome',
    logo: attrs['tvg-logo'] || '',
    group: attrs['group-title'] || '',
    tvgId: attrs['tvg-id'] || '',
  };
}

/**
 * Lê o texto de uma lista M3U e devolve as entradas em ordem.
 * Ignora diretivas desconhecidas (#KODIPROP, #EXTVLCOPT, #EXTM3U...).
 */
export function parseM3U(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const entries = [];
  const seen = new Set();
  let pending = null;
  let pendingGroup = '';

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      pending = parseExtinf(line);
      if (pendingGroup && !pending.group) pending.group = pendingGroup;
      pendingGroup = '';
      continue;
    }

    if (line.startsWith('#EXTGRP:')) {
      const group = line.slice('#EXTGRP:'.length).trim();
      if (pending) {
        if (!pending.group) pending.group = group;
      } else {
        pendingGroup = group;
      }
      continue;
    }

    if (line.startsWith('#')) continue;

    if (pending) {
      const key = `${pending.name}|${line}`;
      if (!seen.has(key)) {
        seen.add(key);
        entries.push({ ...pending, url: line });
      }
      pending = null;
    }
  }

  return entries;
}

const RADIO_GROUP = /(radio|fm\b|(^|\W)am(\W|$)|musica|music)/;
const SERIES_GROUP = /(serie|series|dorama|drama|anime|novela|temporada|sitcom)/;
const MOVIE_GROUP = /(filme|filmes|movie|movies|vod|cinema|documentario|documentary)/;

/** Decide o tipo da entrada: live | movie | series | radio. */
export function classify(entry) {
  const url = entry.url.split('?')[0].toLowerCase();
  const group = normalize(entry.group);
  const name = normalize(entry.name);

  if (/\.(mp3|aac|ogg|wav|m4a)$/.test(url) || RADIO_GROUP.test(group)) return 'radio';
  if (/(^|\W)s\d{1,2}\s*e\d{1,2}/.test(name) || /temporada/.test(group) || SERIES_GROUP.test(group)) return 'series';
  if (/\.(mp4|mkv|avi|mov|webm)$/.test(url) || MOVIE_GROUP.test(group) || /\b(19[5-9]\d|20[0-2]\d)\b/.test(name)) return 'movie';
  return 'live';
}

/** Completa a entrada com tipo e texto de busca normalizado. */
export function enrich(entry) {
  return {
    ...entry,
    type: classify(entry),
    search: normalize(`${entry.name} ${entry.group}`),
  };
}
