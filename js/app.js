// CaoPlay — app principal: listas M3U, biblioteca, favoritos, progresso e zapping.

import { parseM3U, enrich, normalize } from './m3u.js';
import {
  normalizeBase,
  fetchCaoText,
  letterFile,
  parseIndex,
  parseMovies,
  parseSeriesList,
  parseEpisodeChunk,
  parseChannels,
  parseSearchIndex,
  parseFichas,
  parseHighlights,
} from './cao.js';
import { load, save } from './store.js';
import { collectionFor, yearOf } from './collections.js';
import { ICONS } from './icons.js';
import { Player } from './player.js';
import { fetchEvents } from './events.js';

const $ = (selector) => document.querySelector(selector);

const DEMO_M3U = `#EXTM3U
#EXTINF:-1 group-title="Demonstração · Vídeo",Big Buck Bunny (HLS)
https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8
#EXTINF:-1 group-title="Demonstração · Vídeo",Apple BipBop (HLS)
https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_4x3/bipbop_4x3_variant.m3u8
#EXTINF:-1 group-title="Demonstração · Filmes",Big Buck Bunny
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4
#EXTINF:-1 group-title="Demonstração · Filmes",Sintel
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4
#EXTINF:-1 group-title="Demonstração · Filmes",Elephants Dream
https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4
#EXTINF:-1 group-title="Demonstração · Rádios",SomaFM Groove Salad
https://ice1.somafm.com/groovesalad-128-mp3`;

const state = {
  playlists: load('playlists', []),
  favorites: load('favorites', {}),
  progress: load('progress', {}),
  recents: load('recents', []),
  section: 'home',
  query: '',
  activePlaylist: 'all',
  liveCategory: 'all',
  limit: 120,
  addMode: 'cao',
  events: [],
  eventsLoaded: false,
  eventsBusy: false,
  eventsError: '',
  eventsFilter: 'Todos',
  lists: {},
  zapping: [],
  zappingIndex: 0,
};

// Estado só da sessão: o acervo Cao é buscado por letra e não vai para o localStorage.
const runtime = {
  lettersLoaded: {},
  lettersBusy: {},
  seriesChunks: {},
  seriesEpisodes: [],
  searchIndex: {},
  searchBusy: {},
  covers: {},
  coversBusy: {},
  highlights: {},
  highlightsBusy: {},
  famous: {},
  hits: [],
};

const dom = {
  view: $('#view'),
  nav: $('#nav'),
  search: $('#search'),
  playlists: $('#playlist-list'),
  sidebar: $('#sidebar'),
  backdrop: $('#backdrop'),
  menu: $('#btn-menu'),
  addModal: $('#add-modal'),
  addForm: $('#add-form'),
  addTabs: $('#add-tabs'),
  addM3u: $('#add-m3u'),
  addCao: $('#add-cao'),
  plName: $('#pl-name'),
  plUrl: $('#pl-url'),
  plFile: $('#pl-file'),
  plCanais: $('#pl-canais'),
  plFilmes: $('#pl-filmes'),
  addSubmit: $('#add-submit'),
  seriesModal: $('#series-modal'),
  seriesTitle: $('#series-title'),
  seriesMeta: $('#series-meta'),
  seriesBody: $('#series-body'),
  toasts: $('#toasts'),
};

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));

// ---------- Dados derivados ----------

function allEntries() {
  return state.playlists.flatMap((playlist) => playlist.entries);
}

function continueWatching() {
  return Object.values(state.progress)
    .filter((record) => record.dur > 0 && record.pos > 10 && record.pos / record.dur < 0.95)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

function matchesPlaylist(item) {
  return state.activePlaylist === 'all' || item.pid === state.activePlaylist;
}

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Entradas Cao carregadas por letra vivem só na sessão; nunca vão para o disco.
function persistPlaylists() {
  save('playlists', state.playlists.map((playlist) => ({
    ...playlist,
    entries: playlist.entries.filter((entry) => !entry.transient),
  })));
}

// ---------- Cards e grades ----------

function cardHTML(item, options = {}) {
  const favorite = Boolean(state.favorites[item.url]);
  const initials = (item.name || '?').trim().slice(0, 2).toUpperCase();
  const isLive = item.type === 'live' || item.type === 'radio';
  const progress = options.progress ?? null;
  return `
    <article class="card" data-list="${esc(options.listKey || '')}" data-index="${options.index ?? 0}">
      <button class="card-btn" data-action="play" title="${esc(item.name)}">
        <div class="card-art ${item.type === 'movie' || item.type === 'series' ? 'poster' : ''}">
          <span class="card-initials">${esc(initials)}</span>
          ${item.logo ? `<img src="${esc(item.logo)}" alt="" loading="lazy" onerror="this.remove()" />` : ''}
          ${isLive ? '<span class="card-live">AO VIVO</span>' : ''}
          ${progress != null ? `<span class="card-progress"><i style="width:${Math.max(2, Math.min(100, progress))}%"></i></span>` : ''}
        </div>
        <div class="card-info">
          <strong>${esc(item.name)}</strong>
          <span>${esc(item.group || item.playlist || '')}</span>
        </div>
      </button>
      <button class="card-fav ${favorite ? 'on' : ''}" data-action="fav" title="Favorito" aria-label="Favoritar ${esc(item.name)}">${ICONS.heart}</button>
      ${options.removable ? `<button class="card-del" data-action="${options.removeAction || 'remove-progress'}" title="Remover" aria-label="Remover ${esc(item.name)}">${ICONS.trash}</button>` : ''}
    </article>`;
}

function gridHTML(items, listKey, emptyHtml) {
  if (!items.length) return emptyHtml;
  state.lists[listKey] = items;
  const shown = items.slice(0, state.limit);
  const more = items.length > state.limit
    ? `<div class="more"><button class="btn" data-action="more">Mostrar mais (${items.length - state.limit})</button></div>`
    : '';
  return `<div class="grid">${shown.map((item, index) => cardHTML(item, { listKey, index })).join('')}</div>${more}`;
}

function rowHTML(title, items, listKey, progressFn, options = {}) {
  if (!items.length) return '';
  state.lists[listKey] = items;
  return `
    <section class="row-block">
      <div class="row-head"><h2>${esc(title)}</h2></div>
      <div class="row">${items.map((item, index) => cardHTML(item, { listKey, index, progress: progressFn ? progressFn(item) : null, removable: options.removable, removeAction: options.removeAction })).join('')}</div>
    </section>`;
}

function emptyHTML(title, text, actions = '') {
  return `<div class="empty"><h2>${esc(title)}</h2><p>${esc(text)}</p>${actions ? `<div class="empty-actions">${actions}</div>` : ''}</div>`;
}

function chipHTML() {
  if (state.activePlaylist === 'all') return '';
  const playlist = state.playlists.find((entry) => entry.id === state.activePlaylist);
  if (!playlist) return '';
  return `<div class="chip">Lista: ${esc(playlist.name)} <button data-action="clear-playlist" title="Limpar filtro">✕</button></div>`;
}

// ---------- Views ----------

const SECTION_TITLES = { live: 'TV ao vivo', movie: 'Filmes', series: 'Séries', radio: 'Rádios' };

function homeHTML() {
  if (!state.playlists.length) {
    return emptyHTML(
      'Nada por aqui ainda',
      'Adicione uma lista M3U (link ou arquivo) ou carregue a demonstração para conhecer o player.',
      `<button class="btn primary" data-action="open-add">Liberar Conteúdo</button>
       <button class="btn" data-action="demo">Carregar demonstração</button>`,
    );
  }

  const watching = continueWatching().filter(matchesPlaylist);
  const recents = state.recents.filter(matchesPlaylist).slice(0, 12);
  const favorites = Object.values(state.favorites).filter(matchesPlaylist).slice(0, 12);
  const total = allEntries().length;
  const idle = !watching.length && !recents.length && !favorites.length;

  return `
    <div class="view-head"><h1>Início</h1><span class="count">${state.playlists.length} lista(s) · ${total} itens</span></div>
    ${chipHTML()}
    ${rowHTML('Continue assistindo', watching, 'watching', (item) => (item.pos / item.dur) * 100, { removable: true })}
    ${rowHTML('Assistidos recentemente', recents, 'recents', null, { removable: true, removeAction: 'remove-recent' })}
    ${rowHTML('Favoritos', favorites, 'favorites')}
    ${idle ? emptyHTML('Tudo pronto', 'Escolha uma categoria na lateral ou busque por um nome para começar.') : ''}
  `;
}

/** Tópicos da TV ao vivo na mesma ordem da página /tv do acervo. */
const LIVE_TOPICS = ['TV Aberta', 'Filmes', 'Esportes', 'Notícias', 'Infantil', 'Documentários', 'Entretenimento', '24 Horas', 'Música'];

function liveTopic(item) {
  const group = item.group || 'Outros';
  const plain = normalize(group);
  if (plain === 'variedades') return 'Entretenimento';
  if (plain.startsWith('filmes')) return 'Filmes';
  return group;
}

function categoriesHTML(items) {
  const groups = new Map();
  for (const item of items) {
    const name = liveTopic(item);
    groups.set(name, (groups.get(name) || 0) + 1);
  }
  if (groups.size < 2) return '';
  const favCount = items.filter((item) => state.favorites[item.url]).length;
  const rank = (name) => {
    const index = LIVE_TOPICS.indexOf(name);
    return index === -1 ? LIVE_TOPICS.length : index;
  };
  const rows = [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  const chip = (value, label, count) => `<button class="cat-chip ${state.liveCategory === value ? 'active' : ''}" data-action="category" data-category="${esc(value)}">${esc(label)} <span class="count">${count}</span></button>`;
  return `<div class="cat-strip">
    ${chip('all', 'Todas', items.length)}
    ${favCount ? chip('__fav', 'Favoritos', favCount) : ''}
    ${rows.map(([name, count]) => chip(name, name, count)).join('')}
  </div>`;
}

function sectionHTML(section) {
  let items = allEntries().filter((item) => item.type === section && matchesPlaylist(item));
  if (section === 'live') {
    const all = items;
    const topics = new Set(all.map(liveTopic));
    if (state.liveCategory === '__fav') {
      if (!all.some((item) => state.favorites[item.url])) state.liveCategory = 'all';
    } else if (state.liveCategory !== 'all' && !topics.has(state.liveCategory)) {
      state.liveCategory = 'all';
    }
    if (state.liveCategory === '__fav') items = items.filter((item) => state.favorites[item.url]);
    else if (state.liveCategory !== 'all') items = items.filter((item) => liveTopic(item) === state.liveCategory);
    const empty = emptyHTML('Nada nesta categoria', 'Adicione uma lista ou carregue a demonstração.', `<button class="btn primary" data-action="open-add">Liberar Conteúdo</button><button class="btn" data-action="demo">Carregar demonstração</button>`);
    return `
      <div class="view-head"><h1>${SECTION_TITLES[section]}</h1><span class="count">${items.length} itens</span></div>
      ${chipHTML()}
      ${categoriesHTML(all)}
      ${gridHTML(items, 'main', empty)}
    `;
  }
  const empty = emptyHTML(
    'Nada nesta categoria',
    'Adicione uma lista ou carregue a demonstração.',
    `<button class="btn primary" data-action="open-add">Liberar Conteúdo</button>
     <button class="btn" data-action="demo">Carregar demonstração</button>`,
  );
  const kind = section === 'movie' ? 'f' : section === 'series' ? 's' : '';
  return `
    <div class="view-head"><h1>${SECTION_TITLES[section]}</h1><span class="count">${items.length} itens</span></div>
    ${chipHTML()}
    ${kind ? famousRowsHTML(kind) : ''}
    ${kind ? letterStripsHTML(section) : ''}
    ${gridHTML(items, 'main', empty)}
  `;
}

function favHTML() {
  const items = Object.values(state.favorites);
  return `
    <div class="view-head"><h1>Favoritos</h1><span class="count">${items.length} itens</span></div>
    ${gridHTML(items, 'fav', emptyHTML('Sem favoritos ainda', 'Toque no coração de qualquer canal, filme ou rádio para guardar aqui.'))}
  `;
}

// ---------- Eventos ----------

function eventsHTML() {
  const sports = ['Todos', ...new Set(state.events.map((event) => event.sport))];
  const chips = sports.length > 1
    ? `<div class="cat-strip">${sports.map((sport) => (
      `<button class="cat-chip ${state.eventsFilter === sport ? 'active' : ''}" data-action="event-filter" data-filter="${esc(sport)}">${esc(sport)}</button>`
    )).join('')}</div>`
    : '';
  let body;
  if (state.eventsError) {
    body = `<p class="muted">${esc(state.eventsError)}</p>`;
  } else if (state.eventsBusy || !state.eventsLoaded) {
    body = '<p class="muted">Carregando eventos…</p>';
  } else {
    const list = state.events.filter((event) => state.eventsFilter === 'Todos' || event.sport === state.eventsFilter);
    body = list.length
      ? `<div class="events-list">${list.map(eventCardHTML).join('')}</div>`
      : '<p class="muted">Nenhum evento nas próximas 24 horas.</p>';
  }
  return `
    <div class="row-head">
      <h2>Eventos de hoje</h2>
      <button class="btn ghost" data-action="events-refresh">${ICONS.refresh} Atualizar</button>
    </div>
    ${chips}
    ${body}
  `;
}

/** Termo de busca de uma emissora: "ESPN+" -> "espn", "DAZN (YES)" -> "dazn". */
function broadcastToken(name) {
  return normalize(name.replace(/\([^)]*\)/g, '').replace(/\+/g, '').trim() || name);
}

/** Emissoras do evento que existem nos canais da biblioteca do usuário. */
function availableBroadcasts(event) {
  const entries = allEntries();
  return (event.broadcasts || []).filter((name) => {
    const token = broadcastToken(name);
    return entries.some((item) => item.search.includes(token));
  });
}

function eventCardHTML(event) {
  const time = event.date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const sameDay = event.date.toDateString() === new Date().toDateString();
  const when = sameDay
    ? time
    : `${event.date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${time}`;
  const badge = event.state === 'in'
    ? '<span class="event-badge live">AO VIVO</span>'
    : event.state === 'post'
      ? '<span class="event-badge done">Encerrado</span>'
      : '';
  const score = (team) => (event.state === 'pre' ? '' : `<b class="event-score">${esc(team.score)}</b>`);
  const logo = (team) => (team.logo
    ? `<img class="event-team-logo" src="${esc(team.logo)}" alt="" loading="lazy" onerror="this.remove()" />`
    : '');
  const teams = event.home.name && event.away.name
    ? `<div class="event-teams">
        <span class="event-team">${logo(event.home)}${esc(event.home.name)}</span>${score(event.home)}
        <span class="event-x">x</span>
        ${score(event.away)}<span class="event-team">${esc(event.away.name)}${logo(event.away)}</span>
      </div>`
    : `<div class="event-teams"><span class="event-team">${esc(event.name)}</span></div>`;
  const detail = event.state !== 'pre' && event.detail
    ? `<span class="event-detail">${esc(event.detail)}</span>`
    : '';
  const broadcasts = availableBroadcasts(event);
  const watch = broadcasts.length
    ? `<div class="event-watch">
        <span class="event-watch-label">Assistir em:</span>
        ${broadcasts.map((name) => (
          `<button class="event-watch-chip" data-action="watch-event" data-query="${esc(name)}">${esc(name)}</button>`
        )).join('')}
      </div>`
    : '';
  return `
    <article class="event-card">
      <div class="event-top">
        <span class="event-league">${esc(event.league)}</span>
        <span class="event-time">${when}</span>
        ${badge}
      </div>
      ${teams}
      ${detail}
      ${watch}
    </article>
  `;
}

async function loadEvents(force = false) {
  if (state.eventsBusy || (state.eventsLoaded && !force)) return;
  state.eventsBusy = true;
  state.eventsError = '';
  render();
  try {
    state.events = await fetchEvents();
    state.eventsLoaded = true;
    if (!state.events.some((event) => event.sport === state.eventsFilter)) state.eventsFilter = 'Todos';
  } catch {
    state.eventsError = 'Não foi possível carregar os eventos agora.';
  }
  state.eventsBusy = false;
  render();
}

function searchHTML() {
  const query = normalize(state.query.trim());
  const items = allEntries().filter((item) => item.search.includes(query) && matchesPlaylist(item));
  const hitsHtml = caoHitsHTML(query);
  const empty = !items.length && !hitsHtml
    ? emptyHTML('Nada encontrado', 'Tente outro nome, gênero ou parte do título.')
    : '';
  return `
    <div class="view-head"><h1>Busca</h1><span class="count">${items.length} resultado(s) para “${esc(state.query.trim())}”</span></div>
    ${gridHTML(items, 'search', '')}
    ${hitsHtml}
    ${empty}
  `;
}

// ---------- Cao ----------

function makeChannelEntry(channel) {
  const base = enrich({ name: channel.name, url: channel.sources[0], logo: channel.logo, group: channel.group || 'Canais' });
  return { ...base, type: 'live', sources: channel.sources };
}

async function addCaoPlaylist({ name, canais, filmes }) {
  const finalName = name || 'Cao';
  const channels = [];
  let index = { bases: [], letters: [] };

  if (canais) {
    const base = normalizeBase(canais);
    const catalogText = await fetchCaoText(base, 'catalogo.txt');
    channels.push(...parseChannels(catalogText).map((channel) => makeChannelEntry(channel)));
  }

  if (filmes) {
    index = parseIndex(await fetchCaoText(normalizeBase(filmes), 'indice.txt'));
    if (!index.letters.length) throw new Error('o índice de filmes está vazio');
  }

  if (!channels.length && !index.letters.length) throw new Error('nenhum item encontrado nos endereços');

  const id = uid();
  const playlist = {
    id,
    name: finalName,
    kind: 'cao',
    url: '',
    addedAt: Date.now(),
    cao: {
      canais: canais ? normalizeBase(canais) : '',
      filmes: filmes ? normalizeBase(filmes) : '',
      bases: index.bases,
      letters: index.letters,
    },
    entries: channels.map((entry) => ({ ...entry, pid: id, playlist: finalName })),
  };
  state.playlists.push(playlist);
  persistPlaylists();
  return playlist;
}

/** Baixa fichas.txt uma vez por sessão e guarda as capas em memória. */
function ensureCovers(playlist) {
  if (!playlist.cao?.filmes) return Promise.resolve(new Map());
  if (runtime.covers[playlist.id]) return Promise.resolve(runtime.covers[playlist.id]);
  if (runtime.coversBusy[playlist.id]) return runtime.coversBusy[playlist.id];
  runtime.coversBusy[playlist.id] = (async () => {
    try {
      const text = await fetchCaoText(playlist.cao.filmes, 'fichas.txt', { optional: true });
      runtime.covers[playlist.id] = text ? parseFichas(text) : new Map();
      for (const entry of playlist.entries) {
        if (entry.transient && !entry.logo && (entry.type === 'movie' || entry.type === 'series')) {
          entry.logo = findCover(playlist, entry.type === 'movie' ? 'f' : 's', entry.title || entry.name);
        }
      }
      render();
    } catch {
      runtime.covers[playlist.id] = new Map();
    } finally {
      delete runtime.coversBusy[playlist.id];
    }
  })();
  return runtime.coversBusy[playlist.id];
}

function findCover(playlist, kind, title) {
  const covers = runtime.covers[playlist.id];
  if (!covers) return '';
  const clean = String(title || '').trim();
  return covers.get(`${kind}|${normalize(clean)}`)
    || covers.get(`${kind}|${normalize(clean.replace(/\s*\(\d{4}\)$/, ''))}`)
    || '';
}

// ---------- Fileiras em destaque (destaques.txt) ----------

function famousKey(item) {
  return `${item.pid}|${item.kind}|${item.letter}|${normalize(item.title)}`;
}

function famousCardHTML(item) {
  const initials = item.title.trim().slice(0, 2).toUpperCase();
  return `
    <article class="card">
      <button class="card-btn" data-action="famous" data-key="${esc(famousKey(item))}" title="${esc(item.title)}">
        <div class="card-art poster">
          <span class="card-initials">${esc(initials)}</span>
          ${item.poster ? `<img src="${esc(item.poster)}" alt="" loading="lazy" onerror="this.remove()" />` : ''}
        </div>
        <div class="card-info">
          <strong>${esc(item.title)}</strong>
          <span>${esc(item.year || item.playlist)}</span>
        </div>
      </button>
    </article>`;
}

function famousRowsHTML(kind) {
  const playlists = state.playlists.filter((playlist) => (
    playlist.kind === 'cao' && playlist.cao?.filmes && (state.activePlaylist === 'all' || state.activePlaylist === playlist.id)
  ));
  if (!playlists.length) return '';

  const rows = [];
  for (const playlist of playlists) {
    const highlights = runtime.highlights[playlist.id];
    if (!highlights) {
      ensureHighlights(playlist);
      continue;
    }
    for (const row of highlights) {
      const items = row.items
        .filter((item) => item.kind === kind)
        .map((item) => ({ ...item, pid: playlist.id, playlist: playlist.name }));
      if (!items.length) continue;
      for (const item of items) runtime.famous[famousKey(item)] = item;
      rows.push({ title: row.title, items });
    }
  }
  if (!rows.length) return '';

  return rows.map((row) => `
    <section class="row-block">
      <div class="row-head"><h2>${esc(row.title)}</h2></div>
      <div class="row">${row.items.map(famousCardHTML).join('')}</div>
    </section>`).join('');
}

function ensureHighlights(playlist) {
  if (runtime.highlights[playlist.id] || runtime.highlightsBusy[playlist.id]) return;
  runtime.highlightsBusy[playlist.id] = true;
  fetchCaoText(playlist.cao.filmes, 'destaques.txt', { optional: true })
    .then((text) => { runtime.highlights[playlist.id] = text ? parseHighlights(text) : []; })
    .catch(() => { runtime.highlights[playlist.id] = []; })
    .finally(() => {
      delete runtime.highlightsBusy[playlist.id];
      render();
    });
}

// ---------- Coleções ----------

function collectionGroups() {
  const groups = new Map();
  for (const item of allEntries()) {
    if (item.type !== 'movie') continue;
    const name = collectionFor(item.name);
    if (!name) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(item);
  }
  return [...groups.entries()]
    .filter(([, items]) => items.length >= 2)
    .map(([name, items]) => {
      const seen = new Set();
      const unique = items.filter((item) => {
        const key = normalize(item.name);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return [name, unique.sort((a, b) => yearOf(a.name) - yearOf(b.name))];
    });
}

function saimoPlaylist() {
  return state.playlists.find((p) => p.kind === 'cao' && p.cao?.filmes && (state.activePlaylist === 'all' || p.id === state.activePlaylist));
}

/** Catálogo completo das coleções pelo busca.txt: nome -> { count, letters }. */
function collectionCatalog() {
  const playlist = saimoPlaylist();
  if (!playlist) return undefined;
  const index = runtime.searchIndex[playlist.id];
  if (!index) { ensureSearchIndex(playlist); return null; }
  const map = new Map();
  const seen = new Set();
  for (const hit of index) {
    if (hit.kind !== 'f') continue;
    const name = collectionFor(hit.title);
    if (!name) continue;
    const key = `${name}|${normalize(hit.title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = map.get(name) || { count: 0, letters: new Set() };
    entry.count += 1;
    entry.letters.add(hit.letter);
    map.set(name, entry);
  }
  return map;
}

function collectionsViewHTML() {
  const loaded = new Map(collectionGroups());
  const catalog = collectionCatalog();
  const head = '<div class="view-head"><h1>Coleções</h1>'
    + (loaded.size ? `<span class="count">${loaded.size} carregadas</span>` : '')
    + '</div>';

  if (catalog === undefined) {
    return head + emptyHTML(
      'Nenhuma lista Cao adicionada',
      'As coleções são montadas a partir do acervo de filmes da sua lista Cao.',
      '<button class="btn primary" data-action="go-section" data-section="movie">Ir para Filmes</button>',
    );
  }
  if (catalog === null) {
    return head + emptyHTML('Carregando o acervo…', 'Buscando o índice de filmes para montar as coleções. Isso acontece uma vez por sessão.');
  }

  const names = new Set([...loaded.keys(), ...catalog.keys()]);
  if (!names.size) {
    return head + emptyHTML(
      'Nenhuma coleção ainda',
      'Abra a aba Filmes e clique em algumas letras (A–Z) para começar.',
      '<button class="btn primary" data-action="go-section" data-section="movie">Ir para Filmes</button>',
    );
  }

  const rows = [...names].map((name) => ({
    name,
    items: loaded.get(name) || [],
    total: catalog.get(name)?.count || 0,
  })).sort((a, b) => b.items.length - a.items.length || b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'));

  return head + rows.map(({ name, items, total }) => {
    const listKey = `collection:${name}`;
    state.lists[listKey] = items;
    return `
      <section class="row-block">
        <div class="row-head">
          <h2>${esc(name)} <span class="count">${items.length || total}</span></h2>
          ${items.length ? '' : `<button class="btn ghost small" data-action="load-collection" data-name="${esc(name)}">Carregar</button>`}
        </div>
        ${items.length ? `<div class="row">${items.map((item, index) => cardHTML(item, { listKey, index })).join('')}</div>` : ''}
      </section>`;
  }).join('');
}

async function loadCollection(name) {
  const playlist = saimoPlaylist();
  if (!playlist) return;
  const index = runtime.searchIndex[playlist.id];
  if (!index) { ensureSearchIndex(playlist); return; }
  const letters = new Set();
  for (const hit of index) {
    if (hit.kind === 'f' && collectionFor(hit.title) === name) letters.add(hit.letter);
  }
  if (!letters.size) { toast('Nenhum filme dessa coleção no acervo.', 'error'); return; }
  toast(`Carregando ${name} (${letters.size} letra(s))…`);
  for (const letter of [...letters]) await loadLetter(playlist.id, 'movie', letter);
  render();
}

function letterStripsHTML(kind) {  const playlists = state.playlists.filter((playlist) => (
    playlist.kind === 'cao' && (state.activePlaylist === 'all' || state.activePlaylist === playlist.id)
  ));
  if (!playlists.length) return '';
  return playlists.map((playlist) => {
    const letters = (playlist.cao?.letters || []).filter((row) => (kind === 'movie' ? row.movies : row.series) > 0);
    if (!letters.length) return '';
    const label = kind === 'movie' ? 'Filmes' : 'Séries';
    const loadedCount = letters.filter((row) => runtime.lettersLoaded[`${playlist.id}:${kind}:${row.letter}`]).length;
    return `
      <div class="letter-strip-wrap">
        <div class="letter-strip-head">
          <span>${esc(playlist.name)} · ${label} por letra</span>
          <span class="letter-tools">
            <span class="letter-hint">carrega sob demanda</span>
            ${loadedCount ? `<button class="letter-clear" data-action="clear-letters" data-pid="${playlist.id}" data-kind="${kind}">Limpar (${loadedCount})</button>` : ''}
          </span>
        </div>
        <div class="letter-strip">
          ${letters.map((row) => {
            const key = `${playlist.id}:${kind}:${row.letter}`;
            const loaded = Boolean(runtime.lettersLoaded[key]);
            const busy = Boolean(runtime.lettersBusy[key]);
            const count = kind === 'movie' ? row.movies : row.series;
            return `<button class="letter ${loaded ? 'loaded' : ''} ${busy ? 'busy' : ''}" data-action="letter" data-pid="${playlist.id}" data-kind="${kind}" data-letter="${esc(row.letter)}" ${busy ? 'disabled' : ''}>${esc(row.letter)}<span class="letter-count">${count}</span></button>`;
          }).join('')}
        </div>
      </div>`;
  }).join('');
}

function clearLetters(pid, kind) {
  const playlist = state.playlists.find((entry) => entry.id === pid);
  if (!playlist) return;
  const prefix = `${pid}:${kind}:`;
  const busy = Object.keys(runtime.lettersBusy).some((key) => key.startsWith(prefix));
  if (busy) {
    toast('Aguarde a letra terminar de carregar.', 'error');
    return;
  }
  for (const key of Object.keys(runtime.lettersLoaded)) {
    if (key.startsWith(prefix)) delete runtime.lettersLoaded[key];
  }
  playlist.entries = playlist.entries.filter((entry) => !(entry.transient && entry.type === kind && entry.pid === pid));
  toast(kind === 'movie' ? 'Filmes carregados foram limpos.' : 'Séries carregadas foram limpas.');
  render();
}

async function loadLetter(pid, kind, letter) {  const playlist = state.playlists.find((entry) => entry.id === pid);
  if (!playlist?.cao?.filmes) return;
  const key = `${pid}:${kind}:${letter}`;
  if (runtime.lettersLoaded[key]) return;
  if (runtime.lettersBusy[key]) return runtime.lettersBusy[key];

  const task = (async () => {
    const { bases } = playlist.cao;
    const file = kind === 'movie' ? letterFile('filmes', letter) : letterFile('series', letter);
    const [text] = await Promise.all([
      fetchCaoText(playlist.cao.filmes, file),
      ensureCovers(playlist),
    ]);

    if (kind === 'movie') {
      for (const record of parseMovies(text, bases)) {
        const sources = [...(record.versions.dub || []), ...(record.versions.leg || [])];
        playlist.entries.push({
          name: record.title,
          url: sources[0],
          sources,
          versions: record.versions,
          logo: findCover(playlist, 'f', record.title),
          group: 'Filmes',
          type: 'movie',
          search: normalize(`${record.title} Filmes`),
          pid,
          playlist: playlist.name,
          transient: true,
        });
      }
    } else {
      for (const record of parseSeriesList(text)) {
        const display = record.year ? `${record.title} (${record.year})` : record.title;
        playlist.entries.push({
          name: display,
          title: record.title,
          url: '',
          sources: [],
          logo: findCover(playlist, 's', record.title),
          group: 'Séries',
          type: 'series',
          search: normalize(`${record.title} ${record.year} Séries`),
          series: { letter, chunk: record.chunk, year: record.year, episodes: record.episodes },
          pid,
          playlist: playlist.name,
          transient: true,
        });
      }
    }
    runtime.lettersLoaded[key] = true;
  })();

  runtime.lettersBusy[key] = task;
  render();
  try {
    await task;
  } catch (error) {
    toast(`Falha ao carregar a letra ${letter}: ${error.message}`, 'error');
  } finally {
    delete runtime.lettersBusy[key];
    render();
  }
}

function hitCardHTML(hit, index) {
  const initials = hit.title.trim().slice(0, 2).toUpperCase();
  return `
    <article class="card" data-index="${index}">
      <button class="card-btn" data-action="hit" title="${esc(hit.title)}">
        <div class="card-art poster">
          <span class="card-initials">${esc(initials)}</span>
          ${hit.cover ? `<img src="${esc(hit.cover)}" alt="" loading="lazy" onerror="this.remove()" />` : ''}
          <span class="hit-badge">${hit.kind === 'f' ? 'FILME' : 'SÉRIE'}</span>
        </div>
        <div class="card-info">
          <strong>${esc(hit.title)}</strong>
          <span>${esc(hit.playlist)} · letra ${esc(hit.letter)}</span>
        </div>
      </button>
    </article>`;
}

function caoHitsHTML(query) {
  const playlists = state.playlists.filter((playlist) => (
    playlist.kind === 'cao' && (state.activePlaylist === 'all' || playlist.id === state.activePlaylist)
  ));
  if (!playlists.length) return '';

  const hits = [];
  let pending = false;
  for (const playlist of playlists) {
    ensureCovers(playlist);
    const index = runtime.searchIndex[playlist.id];
    if (!index) {
      ensureSearchIndex(playlist);
      pending = true;
      continue;
    }
    for (const hit of index) {
      if (hits.length >= 80) break;
      if (hit.norm.includes(query)) {
        hits.push({ ...hit, pid: playlist.id, playlist: playlist.name, cover: findCover(playlist, hit.kind, hit.title) });
      }
    }
  }
  runtime.hits = hits;
  if (!hits.length && !pending) return '';

  return `
    <div class="view-sub"><h2>Acervo Cao</h2><span class="count">${hits.length}${pending ? ' · carregando índice…' : ''}</span></div>
    <div class="grid">${hits.map((hit, index) => hitCardHTML(hit, index)).join('')}</div>
  `;
}

async function ensureSearchIndex(playlist) {
  if (runtime.searchIndex[playlist.id] || runtime.searchBusy[playlist.id]) return;
  runtime.searchBusy[playlist.id] = true;
  try {
    const text = await fetchCaoText(playlist.cao.filmes, 'busca.txt');
    runtime.searchIndex[playlist.id] = parseSearchIndex(text);
  } catch (error) {
    runtime.searchIndex[playlist.id] = [];
    toast(`Busca do Cao indisponível: ${error.message}`, 'error');
  } finally {
    delete runtime.searchBusy[playlist.id];
    render();
  }
}

async function openCaoHit(hit) {
  const kind = hit.kind === 'f' ? 'movie' : 'series';
  await loadLetter(hit.pid, kind, hit.letter);
  const playlist = state.playlists.find((entry) => entry.id === hit.pid);
  if (!playlist) return;
  const target = normalize(hit.title);
  const loaded = playlist.entries.filter((entry) => entry.transient && entry.type === kind);
  const found = loaded.find((entry) => normalize(entry.name) === target)
    || loaded.find((entry) => normalize(entry.name).startsWith(target))
    || loaded.find((entry) => normalize(entry.name).includes(target));
  if (!found) {
    toast('Título não encontrado na letra carregada.', 'error');
    return;
  }
  if (found.type === 'series' && !found.url) {
    openSeries(found);
    return;
  }
  openItem(found, loaded, loaded.indexOf(found));
}

async function openSeries(item) {
  const playlist = state.playlists.find((entry) => entry.id === item.pid);
  if (!playlist?.cao?.filmes) {
    toast('A lista Cao desta série não está mais disponível.', 'error');
    return;
  }
  dom.seriesTitle.textContent = item.name;
  dom.seriesMeta.textContent = item.series?.episodes ? `${item.series.episodes} episódios` : '';
  dom.seriesBody.innerHTML = '<p class="muted">Carregando episódios…</p>';
  dom.seriesModal.showModal();
  try {
    const file = letterFile('series', item.series.letter, `-${item.series.chunk}`);
    const cacheKey = `${playlist.cao.filmes}${file}`;
    let chunk = runtime.seriesChunks[cacheKey];
    if (!chunk) {
      chunk = parseEpisodeChunk(await fetchCaoText(playlist.cao.filmes, file), playlist.cao.bases);
      runtime.seriesChunks[cacheKey] = chunk;
    }
    const title = item.title || item.name.replace(/\s*\(\d{4}\)$/, '');
    const key = normalize(title);
    const year = item.series?.year || '';
    const data = chunk.get(`${key}|${year}`)
      || chunk.get(`${key}|`)
      || [...chunk.entries()].find(([entryKey]) => entryKey.startsWith(`${key}|`))?.[1];
    if (!data?.episodes.length) {
      dom.seriesBody.innerHTML = '<p class="muted">Nenhum episódio disponível para esta série.</p>';
      return;
    }
    runtime.seriesEpisodes = data.episodes.map((episode) => ({
      name: `${item.title} · T${episode.season}E${episode.episode}`,
      url: episode.sources[0],
      sources: episode.sources,
      logo: '',
      group: `${item.title} · T${episode.season} E${episode.episode} (${episode.lang || 'fonte'})`,
      type: 'series',
      pid: playlist.id,
      playlist: playlist.name,
    }));
    const seasons = new Map();
    data.episodes.forEach((episode, index) => {
      if (!seasons.has(episode.season)) seasons.set(episode.season, []);
      seasons.get(episode.season).push({ episode, index });
    });
    dom.seriesBody.innerHTML = [...seasons.entries()].map(([season, episodes], seasonIndex) => `
      <details class="season" ${seasonIndex === 0 ? 'open' : ''}>
        <summary>Temporada ${season} <span class="muted">(${episodes.length} episódios)</span></summary>
        <div class="episode-list">
          ${episodes.map(({ episode, index }) => `
            <button class="episode" data-action="episode" data-index="${index}">
              <span class="ep-num">T${episode.season}E${episode.episode}</span>
              <span class="ep-lang">${esc(episode.lang || '')}</span>
              <span class="ep-src">${episode.sources.length} fonte(s)</span>
            </button>`).join('')}
        </div>
      </details>`).join('');
  } catch (error) {
    dom.seriesBody.innerHTML = `<p class="muted">Falha ao carregar episódios: ${esc(error.message)}</p>`;
  }
}

function render() {
  state.lists = {};
  if (state.query.trim()) dom.view.innerHTML = searchHTML();
  else if (state.section === 'home') dom.view.innerHTML = homeHTML();
  else if (state.section === 'fav') dom.view.innerHTML = favHTML();
  else if (state.section === 'collections') dom.view.innerHTML = collectionsViewHTML();
  else if (state.section === 'events') dom.view.innerHTML = eventsHTML();
  else dom.view.innerHTML = sectionHTML(state.section);
  renderPlaylists();
  renderNav();
}

// ---------- Sidebar ----------

function renderNav() {
  dom.nav.querySelectorAll('[data-view]').forEach((button) => {
    button.classList.toggle('active', button.dataset.view === state.section);
  });
}

function renderPlaylists() {
  const total = allEntries().length;
  let html = `<button class="pl-item ${state.activePlaylist === 'all' ? 'active' : ''}" data-pl="all"><span class="pl-name">Todas as listas</span><span class="pl-count">${total}</span></button>`;
  for (const playlist of state.playlists) {
    html += `
      <div class="pl-row ${state.activePlaylist === playlist.id ? 'active' : ''}">
        <button class="pl-item" data-pl="${playlist.id}">
          <span class="pl-name">${esc(playlist.name)}</span>
          <span class="pl-count">${playlist.entries.length}</span>
        </button>
        ${playlist.url ? `<button class="icon-btn tiny" data-refresh="${playlist.id}" title="Atualizar lista">${ICONS.refresh}</button>` : ''}
        <button class="icon-btn tiny" data-del="${playlist.id}" title="Remover lista">${ICONS.trash}</button>
      </div>`;
  }
  dom.playlists.innerHTML = html;
}

function closeSidebar() {
  dom.sidebar.classList.remove('open');
  dom.backdrop.hidden = true;
}

// ---------- Player ----------

const player = new Player(
  {
    root: $('#player'),
    video: $('#player-video'),
    name: $('#player-name'),
    group: $('#player-group'),
    logo: $('#player-logo'),
    fav: $('#player-fav'),
    close: $('#player-close'),
    prev: $('#player-prev'),
    next: $('#player-next'),
    back10: $('#player-back10'),
    fwd10: $('#player-fwd10'),
    toggle: $('#player-toggle'),
    center: $('#player-center'),
    quality: $('#player-quality'),
    qualityMenu: $('#quality-menu'),
    mute: $('#player-mute'),
    volume: $('#player-volume'),
    seek: $('#player-seek'),
    cur: $('#player-cur'),
    dur: $('#player-dur'),
    timeline: $('#player-timeline'),
    live: $('#player-live'),
    fullscreen: $('#player-fullscreen'),
    status: $('#player-status'),
  },
  {
    isFavorite: (item) => Boolean(state.favorites[item.url]),
    onToggleFavorite: (item) => {
      toggleFavorite(item);
      player.setFavorite(Boolean(state.favorites[item.url]));
    },
    onPrev: () => zap(-1),
    onNext: () => zap(1),
    canNext: () => state.zapping.length > 1,
    onClose: () => render(),
    onProgress: (item, pos, dur) => {
      state.progress[item.url] = {
        url: item.url,
        name: item.name,
        logo: item.logo,
        group: item.group,
        type: item.type,
        playlist: item.playlist,
        pid: item.pid,
        pos,
        dur,
        updatedAt: Date.now(),
      };
      save('progress', state.progress);
    },
  },
);

function toggleFavorite(item) {
  if (state.favorites[item.url]) delete state.favorites[item.url];
  else state.favorites[item.url] = { ...item };
  save('favorites', state.favorites);
}

function addRecent(item) {
  state.recents = [{ ...item, playedAt: Date.now() }, ...state.recents.filter((entry) => entry.url !== item.url)].slice(0, 30);
  save('recents', state.recents);
}

function openItem(item, list = [item], index = 0) {
  state.zapping = list;
  state.zappingIndex = index;
  addRecent(item);
  player.open(item);
}

function zap(direction) {
  if (state.zapping.length < 2) return;
  state.zappingIndex = (state.zappingIndex + direction + state.zapping.length) % state.zapping.length;
  const item = state.zapping[state.zappingIndex];
  addRecent(item);
  player.open(item);
}

// ---------- Listas ----------

function guessName(source) {
  const base = String(source || '').split(/[\\/]/).pop() || 'Minha lista';
  const clean = base.replace(/\.(m3u8?|txt)$/i, '').replace(/[-_]+/g, ' ').trim();
  return clean || 'Minha lista';
}

function addPlaylist({ name, url, text }) {
  const entries = parseM3U(text).map(enrich);
  if (!entries.length) throw new Error('Nenhum item encontrado na lista.');
  const finalName = name || 'Minha lista';
  const id = crypto.randomUUID ? crypto.randomUUID() : `pl-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const playlist = {
    id,
    name: finalName,
    url: url || '',
    addedAt: Date.now(),
    entries: entries.map((entry) => ({ ...entry, pid: id, playlist: finalName })),
  };
  state.playlists.push(playlist);
  persistPlaylists();
  return playlist;
}

function removePlaylist(id) {
  const playlist = state.playlists.find((entry) => entry.id === id);
  if (!playlist) return;
  if (!confirm(`Remover a lista "${playlist.name}"? Favoritos e progresso continuam salvos.`)) return;
  state.playlists = state.playlists.filter((entry) => entry.id !== id);
  persistPlaylists();
  if (state.activePlaylist === id) state.activePlaylist = 'all';
  toast('Lista removida.');
  render();
}

async function refreshPlaylist(id) {
  const playlist = state.playlists.find((entry) => entry.id === id);
  if (!playlist?.url) return;
  try {
    const response = await fetch(playlist.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const entries = parseM3U(await response.text()).map(enrich);
    if (!entries.length) throw new Error('lista vazia');
    playlist.entries = entries.map((entry) => ({ ...entry, pid: playlist.id, playlist: playlist.name }));
    persistPlaylists();
    toast(`Lista "${playlist.name}" atualizada (${playlist.entries.length} itens).`);
    render();
  } catch (error) {
    toast(`Falha ao atualizar: ${error.message}`, 'error');
  }
}

function loadDemo() {
  if (state.playlists.some((playlist) => playlist.name === 'Demonstração')) {
    toast('A lista de demonstração já está adicionada.');
    return;
  }
  try {
    addPlaylist({ name: 'Demonstração', url: '', text: DEMO_M3U });
    toast('Demonstração carregada.');
    render();
  } catch (error) {
    toast(error.message, 'error');
  }
}

// ---------- Modal ----------

function openAddModal() {
  dom.plName.value = '';
  dom.plUrl.value = '';
  dom.plFile.value = '';
  setAddMode('cao');
  dom.addModal.showModal();
}

function setAddMode(mode) {
  state.addMode = mode;
  dom.addTabs.querySelectorAll('[data-mode]').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.mode === mode);
  });
  dom.addM3u.hidden = mode !== 'm3u';
  dom.addCao.hidden = mode !== 'cao';
}

dom.addTabs.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-mode]');
  if (tab) setAddMode(tab.dataset.mode);
});

dom.addForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  dom.addSubmit.disabled = true;
  try {
    if (state.addMode === 'cao') {
      const canais = dom.plCanais.value.trim();
      const filmes = dom.plFilmes.value.trim();
      if (!canais && !filmes) throw new Error('informe ao menos um endereço');
      const playlist = await addCaoPlaylist({ name: dom.plName.value.trim(), canais, filmes });
      dom.addModal.close();
      toast(`Lista Cao "${playlist.name}" adicionada (${playlist.entries.length} itens).`);
      render();
      return;
    }

    const file = dom.plFile.files?.[0];
    const url = dom.plUrl.value.trim();
    const name = dom.plName.value.trim();
    if (!file && !url) throw new Error('informe uma URL ou escolha um arquivo');
    let text;
    let sourceUrl = '';
    if (file) {
      text = await file.text();
    } else {
      const response = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      text = await response.text();
      sourceUrl = url;
    }
    const finalName = name || guessName(file ? file.name : url);
    addPlaylist({ name: finalName, url: sourceUrl, text });
    dom.addModal.close();
    toast(`Lista "${finalName}" adicionada.`);
    render();
  } catch (error) {
    const extra = state.addMode === 'm3u' ? ' Se for um link, baixe o arquivo .m3u e envie pelo formulário.' : '';
    toast(`Não foi possível adicionar: ${error.message}.${extra}`, 'error');
  } finally {
    dom.addSubmit.disabled = false;
  }
});

// ---------- Toasts ----------

function toast(message, type = 'info') {
  const element = document.createElement('div');
  element.className = `toast${type === 'error' ? ' error' : ''}`;
  element.textContent = message;
  dom.toasts.appendChild(element);
  setTimeout(() => {
    element.classList.add('out');
    setTimeout(() => element.remove(), 320);
  }, 4200);
}

// ---------- Eventos ----------

dom.view.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;

  if (action === 'play') {
    const card = target.closest('.card');
    const list = state.lists[card.dataset.list];
    const index = Number(card.dataset.index);
    const item = list?.[index];
    if (!item) return;
    if (item.type === 'series' && !item.url) openSeries(item);
    else openItem(item, list, index);
  } else if (action === 'letter') {
    loadLetter(target.dataset.pid, target.dataset.kind, target.dataset.letter);
  } else if (action === 'clear-letters') {
    clearLetters(target.dataset.pid, target.dataset.kind);
  } else if (action === 'load-collection') {
    loadCollection(target.dataset.name);
  } else if (action === 'go-section') {
    state.section = target.dataset.section;
    state.query = '';
    dom.search.value = '';
    state.limit = 120;
    render();
  } else if (action === 'famous') {
    const item = runtime.famous[target.dataset.key];
    if (item) openCaoHit(item);
  } else if (action === 'hit') {
    const hit = runtime.hits[Number(target.closest('.card').dataset.index)];
    if (hit) openCaoHit(hit);
  } else if (action === 'fav') {
    const card = target.closest('.card');
    const list = state.lists[card.dataset.list];
    const item = list?.[Number(card.dataset.index)];
    if (item) {
      toggleFavorite(item);
      target.classList.toggle('on', Boolean(state.favorites[item.url]));
      if (state.section === 'fav' && !state.query) render();
    }
  } else if (action === 'remove-progress') {
    const card = target.closest('.card');
    const list = state.lists[card.dataset.list];
    const item = list?.[Number(card.dataset.index)];
    if (item) {
      delete state.progress[item.url];
      save('progress', state.progress);
      render();
    }
  } else if (action === 'remove-recent') {
    const card = target.closest('.card');
    const list = state.lists[card.dataset.list];
    const item = list?.[Number(card.dataset.index)];
    if (item) {
      state.recents = state.recents.filter((entry) => entry.url !== item.url);
      save('recents', state.recents);
      render();
    }
  } else if (action === 'category') {
    state.liveCategory = target.dataset.category;
    state.limit = 120;
    render();
  } else if (action === 'event-filter') {
    state.eventsFilter = target.dataset.filter;
    render();
  } else if (action === 'events-refresh') {
    loadEvents(true);
  } else if (action === 'watch-event') {
    state.query = broadcastToken(target.dataset.query);
    dom.search.value = state.query;
    state.limit = 120;
    render();
  } else if (action === 'more') {
    state.limit += 120;
    render();
  } else if (action === 'open-add') {
    openAddModal();
  } else if (action === 'demo') {
    loadDemo();
  } else if (action === 'clear-playlist') {
    state.activePlaylist = 'all';
    render();
  }
});

dom.playlists.addEventListener('click', (event) => {
  const refresh = event.target.closest('[data-refresh]');
  if (refresh) { refreshPlaylist(refresh.dataset.refresh); return; }
  const remove = event.target.closest('[data-del]');
  if (remove) { removePlaylist(remove.dataset.del); return; }
  const select = event.target.closest('[data-pl]');
  if (select) {
    state.activePlaylist = select.dataset.pl;
    state.limit = 120;
    render();
    closeSidebar();
  }
});

dom.nav.addEventListener('click', (event) => {
  const button = event.target.closest('[data-view]');
  if (!button) return;
  state.section = button.dataset.view;
  state.query = '';
  dom.search.value = '';
  state.limit = 120;
  render();
  closeSidebar();
  if (state.section === 'events') loadEvents();
});

let searchTimer = 0;
dom.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = dom.search.value;
    state.limit = 120;
    render();
  }, 120);
});

dom.menu.addEventListener('click', () => {
  dom.sidebar.classList.add('open');
  dom.backdrop.hidden = false;
});
dom.backdrop.addEventListener('click', closeSidebar);
$('#btn-add').addEventListener('click', openAddModal);
$('#btn-add-top').addEventListener('click', openAddModal);
$('#add-cancel').addEventListener('click', () => dom.addModal.close());

$('#side-qr').addEventListener('click', () => $('#pix-modal').showModal());
$('#pix-close').addEventListener('click', () => $('#pix-modal').close());

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // segue para o fallback
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

$('#pix-copy').addEventListener('click', async () => {
  const ok = await copyText('rfteodoro@proton.me');
  if (ok) {
    toast('Chave Pix copiada.');
    return;
  }
  const keyEl = document.querySelector('.pix-key');
  const range = document.createRange();
  range.selectNodeContents(keyEl);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  toast('Selecionei a chave; aperte Ctrl+C para copiar.', 'error');
});

// Clicar na chave também seleciona tudo, para copiar manualmente.
document.querySelector('.pix-key').addEventListener('click', (event) => {
  const range = document.createRange();
  range.selectNodeContents(event.currentTarget);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
});

$('#series-close').addEventListener('click', () => dom.seriesModal.close());
dom.seriesBody.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action="episode"]');
  if (!button) return;
  const index = Number(button.dataset.index);
  const item = runtime.seriesEpisodes[index];
  if (!item) return;
  dom.seriesModal.close();
  openItem(item, runtime.seriesEpisodes, index);
});

document.addEventListener('keydown', (event) => {
  if (event.key === '/' && $('#player').hidden && document.activeElement?.tagName !== 'INPUT') {
    event.preventDefault();
    dom.search.focus();
  }
});

// ---------- Inicialização ----------

// ---------- Neve da barra lateral ----------

function createSnow() {
  const snow = document.querySelector('#snow');
  if (!snow) return;
  for (let i = 0; i < 22; i++) {
    const flake = document.createElement('span');
    flake.className = 'snowflake';
    const size = (1.5 + Math.random() * 2.5).toFixed(1);
    flake.style.left = `${(Math.random() * 100).toFixed(1)}%`;
    flake.style.width = `${size}px`;
    flake.style.height = `${size}px`;
    flake.style.setProperty('--drift', `${((Math.random() - 0.5) * 40).toFixed(1)}px`);
    flake.style.setProperty('--op', (0.22 + Math.random() * 0.4).toFixed(2));
    flake.style.animationDuration = `${(7 + Math.random() * 9).toFixed(1)}s`;
    flake.style.animationDelay = `${(-Math.random() * 16).toFixed(1)}s`;
    snow.appendChild(flake);
  }
}

function init() {
  document.querySelectorAll('[data-icon]').forEach((element) => {
    element.innerHTML = ICONS[element.dataset.icon] || '';
  });
  createSnow();
  render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
