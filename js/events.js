// Agenda de esportes do dia via ESPN (API pública, sem chave, com CORS).

import { BROADCASTS } from './broadcasts.js';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';

export const EVENT_LEAGUES = [
  { sport: 'Futebol', slug: 'soccer/bra.1', label: 'Brasileirão' },
  { sport: 'Futebol', slug: 'soccer/eng.1', label: 'Premier League' },
  { sport: 'Futebol', slug: 'soccer/esp.1', label: 'LaLiga' },
  { sport: 'Futebol', slug: 'soccer/ita.1', label: 'Serie A' },
  { sport: 'Futebol', slug: 'soccer/fra.1', label: 'Ligue 1' },
  { sport: 'Futebol', slug: 'soccer/uefa.champions', label: 'Champions League' },
  { sport: 'Futebol', slug: 'soccer/conmebol.libertadores', label: 'Libertadores' },
  { sport: 'Basquete', slug: 'basketball/nba', label: 'NBA' },
  { sport: 'Lutas', slug: 'mma/ufc', label: 'UFC' },
  { sport: 'F1', slug: 'racing/f1', label: 'Fórmula 1' },
];

/** Busca os eventos de hoje e de amanhã de todas as ligas e devolve ordenado por horário. */
export async function fetchEvents() {
  const dates = [localDate(0), localDate(1)];
  const results = await Promise.allSettled(
    EVENT_LEAGUES.flatMap((league) => dates.map(async (date) => {
      const response = await fetch(`${ESPN}/${league.slug}/scoreboard?dates=${date}`);
      if (!response.ok) return [];
      const data = await response.json();
      return (data.events || []).map((event) => normalize(event, league));
    })),
  );
  // A mesma liga pode vir nos dois dias: junta pelo id do evento.
  const unique = new Map();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const event of result.value) unique.set(event.id, event);
  }
  const events = [...unique.values()].sort((a, b) => a.date - b.date);
  return filterUpcoming(events);
}

/** Data local no formato YYYYMMDD que a ESPN espera (offset em dias). */
function localDate(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * Mantém só o que ainda vai acontecer: eventos de hoje e das próximas 24h.
 * Em andamento (state "in") fica sempre; partidas já encerradas saem.
 * Uma folga de 10 min evita sumir com evento que começa exatamente agora.
 */
export function filterUpcoming(events, now = Date.now()) {
  const limit = now + 24 * 60 * 60 * 1000;
  const grace = now - 10 * 60 * 1000;
  return events.filter((event) => {
    const time = event.date.getTime();
    return event.state === 'in' || (time >= grace && time <= limit);
  });
}

function normalize(event, league) {
  const competition = event.competitions?.[0] || {};
  const status = competition.status || event.status || {};
  const type = status.type || {};
  const competitors = competition.competitors || [];
  const side = (homeAway) => competitors.find((entry) => entry.homeAway === homeAway) || {};
  const team = (entry) => ({
    name: entry.team?.displayName || entry.team?.name || '',
    logo: entry.team?.logo || '',
    score: entry.score ?? '',
    winner: Boolean(entry.winner),
  });
  const espnBroadcasts = [...new Set((competition.broadcasts || []).flatMap((entry) => entry.names || []))];
  const mapped = BROADCASTS[league.label] || [];
  return {
    id: event.id,
    name: event.name || 'Evento',
    date: new Date(event.date),
    league: league.label,
    sport: league.sport,
    state: type.state || 'pre', // pre | in | post
    detail: type.shortDetail || type.detail || '',
    // Mapa curado (emissoras do Brasil) manda; ESPN só quando não há mapa.
    broadcasts: mapped.length ? mapped : espnBroadcasts,
    home: team(side('home')),
    away: team(side('away')),
    link: event.links?.[0]?.href || '',
  };
}
