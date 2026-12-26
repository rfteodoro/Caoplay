// Formato Cao: canais em catalogo.txt e filmes/séries fatiados por letra.
// Referência: indice.txt (bases + contagem por letra), filmes-<L>.txt,
// series-<L>.txt (lista) e series-<L>-<N>.txt (episódios).

import { normalize } from './m3u.js';

/** Garante a barra final do endereço-base, como o formato exige. */
export function normalizeBase(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  return value.endsWith('/') ? value : `${value}/`;
}

/** Junta a base ao resto da fonte: sem ponto no resto, ganha .mp4. */
export function joinBase(base, rest) {
  const cleanBase = normalizeBase(base);
  if (!cleanBase) return '';
  if (/^https?:\/\//i.test(rest)) return rest;
  return cleanBase + (rest.includes('.') ? rest : `${rest}.mp4`);
}

/** Baixa um arquivo do formato Cao. Lança erro se não existir. */
export async function fetchCaoText(base, file, { optional = false } = {}) {
  const url = `${normalizeBase(base)}${file}`;
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    if (optional) return null;
    throw new Error(`${file}: HTTP ${response.status}`);
  }
  return response.text();
}

/** Nome do arquivo de uma letra: '#' vira %23 na URL. */
export function letterFile(prefix, letter, suffix = '') {
  return `${prefix}-${encodeURIComponent(letter)}${suffix}.txt`;
}

/** Lê o indice.txt: bases numeradas e a contagem de filmes/séries por letra. */
export function parseIndex(text) {
  const bases = [];
  const letters = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('base:')) {
      const match = line.match(/^base:\s*(\d+)\s+(https?:\/\/\S+)\s*$/i);
      if (match) bases[Number(match[1])] = match[2];
      continue;
    }
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const letter = parts[0].trim();
    if (!/^[A-Z#]$/.test(letter)) continue;
    const movies = Number(parts[1]) || 0;
    const series = Number(parts[2]) || 0;
    if (movies || series) letters.push({ letter, movies, series });
  }
  return { bases, letters };
}

/**
 * Resolve a lista de fontes "0:1001,https://…" usando as bases do índice.
 * Fontes diretas (http/https escritos na linha) vêm primeiro e as bases
 * desativadas (desativado.invalid) são descartadas: o índice costuma trazer
 * bases mortas antes das que estão no ar, e pular direto para as diretas
 * evita perder segundos tentando links que não existem mais.
 */
export function resolveSources(sourcesText, bases) {
  const direct = [];
  const indexed = [];
  for (const raw of String(sourcesText || '').split(',')) {
    const source = raw.trim();
    if (!source || /desativado\.invalid/i.test(source)) continue;
    if (/^https?:\/\//i.test(source)) {
      direct.push(source);
      continue;
    }
    const match = source.match(/^(\d+):(.+)$/);
    if (!match) continue;
    const url = joinBase(bases[Number(match[1])] || '', match[2]);
    if (url && !/desativado\.invalid/i.test(url)) indexed.push(url);
  }
  return [...new Set([...direct, ...indexed])];
}

/** Uma linha de filmes-<L>.txt: título?dub=fontes?leg=fontes. */
export function parseMovieLine(line, bases) {
  const parts = String(line || '').split('\t');
  const title = (parts[0] || '').trim();
  if (!title) return null;
  const versions = {};
  const sources = [];
  for (const part of parts.slice(1)) {
    const match = part.match(/^(dub|leg)=(.+)$/);
    if (!match) continue;
    const resolved = resolveSources(match[2], bases);
    if (!resolved.length) continue;
    versions[match[1]] = resolved;
    sources.push(...resolved);
  }
  if (!sources.length) return null;
  return { title, versions, sources };
}

/** Lê filmes-<L>.txt inteiro. */
export function parseMovies(text, bases) {
  const records = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const record = parseMovieLine(raw, bases);
    if (record) records.push(record);
  }
  return records;
}

/** Uma linha de series-<L>.txt: título?ano?pedaço?episódios. */
export function parseSeriesList(text) {
  const records = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 4 || !parts[0].trim()) continue;
    records.push({
      title: parts[0].trim(),
      year: (parts[1] || '').trim(),
      chunk: Number(parts[2]) || 0,
      episodes: Number(parts[3]) || 0,
    });
  }
  return records;
}

/**
 * Lê um pedaço de episódios (series-<L>-<N>.txt).
 * Retorna Map: título normalizado -> { title, year, episodes: [...] }.
 */
export function parseEpisodeChunk(text, bases) {
  const map = new Map();
  let current = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    if (line.startsWith('@')) {
      const [titlePart, yearPart = ''] = line.slice(1).split('\t');
      const title = titlePart.trim();
      const year = yearPart.trim();
      const key = `${normalize(title)}|${year}`;
      current = map.get(key) || { title, year, episodes: [] };
      if (!map.has(key)) map.set(key, current);
      continue;
    }
    if (!current) continue;
    const parts = line.split('\t');
    if (parts.length < 4) continue;
    const season = Number(parts[0]) || 0;
    const episode = Number(parts[1]) || 0;
    const lang = (parts[2] || '').trim();
    const sources = resolveSources(parts.slice(3).join('\t'), bases);
    if (!sources.length) continue;
    current.episodes.push({ season, episode, lang, sources });
  }
  return map;
}

/** Lê catalogo.txt (canais): blocos canal:/categoria:/logo:/fonte:. */
export function parseChannels(text) {
  const channels = [];
  let current = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'canal') {
      current = { name: value, group: '', logo: '', sources: [] };
      channels.push(current);
      continue;
    }
    if (!current) continue;
    if (key === 'categoria') current.group = value;
    else if (key === 'logo') current.logo = value;
    else if (key === 'fonte' && value) current.sources.push(value);
  }
  return channels.filter((channel) => channel.name && channel.sources.length);
}

/** Lê radios.txt: Nome|url|logo por linha. */
export function parseRadios(text) {
  const radios = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [name, url, logo = ''] = line.split('|');
    if (!name || !url) continue;
    radios.push({ name: name.trim(), url: url.trim(), logo: logo.trim() });
  }
  return radios;
}

/** Lê busca.txt: título<TAB>f|s<TAB>letra. */
export function parseSearchIndex(text) {
  const hits = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const parts = raw.split('\t');
    if (parts.length < 3) continue;
    const title = parts[0].trim();
    const kind = parts[1].trim();
    const letter = parts[2].trim();
    if (!title || (kind !== 'f' && kind !== 's') || !letter) continue;
    hits.push({ title, kind, letter, norm: normalize(title) });
  }
  return hits;
}

/** Lê destaques.txt: fileiras curadas da tela inicial. */
export function parseHighlights(text) {
  const rows = [];
  let coverBase = '';
  let current = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    if (line.startsWith('capa:')) { coverBase = line.slice(5).trim(); continue; }
    if (line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts[0] === 'fila') {
      current = { title: (parts[1] || '').trim(), items: [] };
      rows.push(current);
      continue;
    }
    if (!current) continue;
    const kind = parts[0].trim();
    if (kind !== 'f' && kind !== 's') continue;
    const title = (parts[1] || '').trim();
    const letter = (parts[2] || '').trim();
    const year = (parts[3] || '').trim();
    const poster = (parts[4] || '').trim();
    if (!title || !letter) continue;
    current.items.push({
      kind,
      title,
      letter,
      year,
      poster: poster ? (/^https?:\/\//i.test(poster) ? poster : coverBase + poster) : '',
    });
  }
  return rows.filter((row) => row.items.length);
}

/** Lê fichas.txt: mapa "f|título" e "s|título" -> URL do pôster. */
export function parseFichas(text) {
  const covers = new Map();
  let coverBase = '';
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    if (line.startsWith('capa:')) { coverBase = line.slice(5).trim(); continue; }
    if (line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts.length < 4) continue;
    const kind = parts[0].trim();
    const title = parts[1].trim();
    const poster = parts[3].trim();
    if ((kind !== 'f' && kind !== 's') || !title || !poster) continue;
    covers.set(`${kind}|${normalize(title)}`, poster);
  }
  if (coverBase) {
    for (const [key, poster] of covers) {
      covers.set(key, /^https?:\/\//i.test(poster) ? poster : coverBase + poster);
    }
  }
  return covers;
}
