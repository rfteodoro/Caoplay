// Formato Cao: canais em catalogo.txt e filmes/séries fatiados por letra.
// Referência: indice.txt (bases + contagem por letra), filmes-<L>.txt,
// series-<L>.txt (lista) e series-<L>-<N>.txt (episódios).

import { normalize } from './m3u.js';

/**
 * Normaliza o endereço-base igual ao app oficial: completa https:// quando
 * falta o protocolo, tira o nome do arquivo se o usuário colou o link direto
 * (…/indice.txt, …/catalogo.txt) e garante a barra final.
 */
export function normalizeBase(url) {
  const raw = String(url || '').replace(/\s+/g, '');
  if (!raw) return '';
  const withScheme = /^\/\//.test(raw)
    ? `https:${raw}`
    : /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    return raw.endsWith('/') ? raw : `${raw}/`;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  let path = parsed.pathname || '/';
  const last = path.split('/').filter(Boolean).pop() || '';
  if (last.includes('.')) path = path.slice(0, path.lastIndexOf('/') + 1);
  if (!path.endsWith('/')) path += '/';
  return `${parsed.protocol}//${parsed.host}${path}`;
}

/** Servidores desligados: os fixos do app oficial + fontes-desativadas.json (26/12/2026). */
const DEAD_HOSTS = new Set([
  '123flmsfree.com', '146.0.32.89', '168.197.104.22', '16-5-0-235.sslip.io', '332nr7hbfu.xyz',
  '52d080a3e172c33fd6886a37e7288491.s23-cloudfront-net.lat', '5c65286fc6ace.streamlock.net',
  '86eb89e9b94c94323705944a729cf618.s25-cloudfront-net.lat', 'aws.s13-s1001604.lat',
  'cdn-s01.pixel-sus-4k-image.com', 'cdn-sv01.maximaimg.online', 'cdn.hermesnewone.com',
  'cdn99xn-n-n-n-n-n-n-n-n-n-n-booster.carloseduardocostadelima45.workers.dev',
  'cdn99xn-n-n-n-n-n-n-n-n-n-n-booster.migueldokpa.workers.dev', 'clickhost.xyz', 'cloutteam.com',
  'cnn.radiogaucha.fun', 'cold-cliff-c5f9.p2klskwfngp4.workers.dev',
  'dbcd70beab56963578d70df985879ec7.s25-cloudfront-net.lat',
  'de0d6aa7bdb37f9e0728cdc87ce80833.s25-cloudfront-net.lat', 'desativado.invalid',
  'froststream.cloutteam.com', 'governosptx.org', 'megaembed.com',
  'ogc-nsprt-tcl-roku-syndication.otteravision.com', 'origin-07.nxplay.com.br', 'playercdnx.workers.dev',
  'praia13.com', 'pub-bda823ef358c448ea310cdf9539f9628.r2.dev',
  'pub-fac5f8b51cf64a4d9f11005cbc9792d1.r2.dev', 'snowy-field-4b38.p2klskwfngp4.workers.dev',
  'solitary-field-9699.playercdnx.workers.dev', 'solitary-shadow-c1e4.p2klskwfngp4.workers.dev',
  'sparkling-rain-bf1d.p2klskwfngp4.workers.dev', 'sparkling-snow-d4c3.p2klskwfngp4.workers.dev',
  'sparkling-star-e4a9.p2klskwfngp4.workers.dev', 'speed2.megafilmeshd9.com', 'stmv1.video.brstream.com.br',
  'strm15.uqload.vc', 'tvonhdbr.com', 'twilight-leaf-d31b.p2klskwfngp4.workers.dev',
  'v-us-01.wisestream.io', 'vaiagora.vip', 'vaiquecol.com', 'vivlar.me', 'vods06.trendtopbr.org',
  'xn--l---------------------------_________________________-2w85c.null-null.shop',
]);

export function isDeadSource(url) {
  try {
    return DEAD_HOSTS.has(new URL(url).hostname.toLowerCase());
  } catch {
    return false;
  }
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
 * Fontes diretas (http/https escritos na linha) vêm primeiro e servidores
 * desligados (lista oficial de desativados) são descartados: o índice costuma
 * trazer bases mortas antes das que estão no ar, e pular direto para as
 * diretas evita perder segundos tentando links que não existem mais.
 */
export function resolveSources(sourcesText, bases) {
  const direct = [];
  const indexed = [];
  for (const raw of String(sourcesText || '').split(',')) {
    const source = raw.trim();
    if (!source) continue;
    if (/^https?:\/\//i.test(source)) {
      if (!isDeadSource(source)) direct.push(source);
      continue;
    }
    const match = source.match(/^(\d+):(.+)$/);
    if (!match) continue;
    const url = joinBase(bases[Number(match[1])] || '', match[2]);
    if (url && !isDeadSource(url)) indexed.push(url);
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
