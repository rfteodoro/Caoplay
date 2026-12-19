// Agenda de esportes do dia via ESPN (API pública, sem chave, com CORS).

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

/** Busca os eventos de hoje de todas as ligas e devolve ordenado por horário. */
export async function fetchEvents() {
  const results = await Promise.allSettled(
    EVENT_LEAGUES.map(async (league) => {
      const response = await fetch(`${ESPN}/${league.slug}/scoreboard`);
      if (!response.ok) return [];
      const data = await response.json();
      return (data.events || []).map((event) => normalize(event, league));
    }),
  );
  const events = results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
  events.sort((a, b) => a.date - b.date);
  return filterUpcoming(events);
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
  return {
    id: event.id,
    name: event.name || 'Evento',
    date: new Date(event.date),
    league: league.label,
    sport: league.sport,
    state: type.state || 'pre', // pre | in | post
    detail: type.shortDetail || type.detail || '',
    home: team(side('home')),
    away: team(side('away')),
    link: event.links?.[0]?.href || '',
  };
}
