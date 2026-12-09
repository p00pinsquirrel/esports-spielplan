// Holt den Spielplan von PandaScore und schreibt ihn nach data/matches.json.
// Läuft automatisch per GitHub Action (siehe .github/workflows/update.yml).
// Lokal testen: PANDASCORE_TOKEN=dein_token node scripts/fetch.mjs

import { readFile, writeFile, mkdir } from 'node:fs/promises';

const TOKEN = process.env.PANDASCORE_TOKEN;
const API = 'https://api.pandascore.co';
const OUT = 'data/matches.json';
const DAYS_BACK = 3;      // wie weit zurück Ergebnisse angezeigt werden
const DAYS_AHEAD = 32;    // wie weit voraus der Spielplan reicht
const MAX_PAGES = 15;     // Sicherheitsgrenze pro Abfrage (je 100 Matches)
const MAX_TOURNAMENTS = 25; // für Lineups: höchstens so viele Turniere pro Lauf

// ---- Welche Wettbewerbe gezeigt werden: hier anpassen ----
const text = m => [m.league?.name, m.serie?.full_name, m.tournament?.name].join(' ');
const NOT_TIER1 = /challengers|ascension|game changers|academy|premier|qualifier|\bcl\b/i;
const seenLeagues = {}; // Übersicht aller gefundenen Wettbewerbe → data/leagues.json (zum Feintunen der Filter)

const GAMES = {
  // CS2: nur Turniere der Stufe S und A (Majors, BLAST, IEM, PGL, ESL Pro League …)
  cs:  { slug: 'csgo', keep: m => ['s', 'a'].includes(m.tournament?.tier) },
  // Valorant: alles unter "VCT" (Partnerligen, Kickoffs inkl. Qualifier & Playoffs, Masters, Champions)
  // + alle Turniere der Stufe S/A + das Radiant International Invitational; ohne Game Changers
  val: { slug: 'valorant', keep: m => (m.league?.name === 'VCT' || ['s', 'a'].includes(m.tournament?.tier) || /radiant international/i.test(text(m))) && !/game changers/i.test(text(m)) },
  // LoL: LCK, LEC, LCS, LPL + First Stand, MSI, Worlds
  lol: { slug: 'lol', keep: m => /^(lck|lec|lcs|lpl)\b|first stand|msi|mid-season|worlds|world championship/i.test(m.league?.name || '') && !NOT_TIER1.test(text(m)) },
};

// ---- API-Zugriff ----
let requests = 0;
async function get(path, params = {}) {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' } });
  requests++;
  if (!res.ok) throw new Error(`${res.status} bei ${path}: ${(await res.text()).slice(0, 200)}`);
  const left = res.headers.get('x-rate-limit-remaining');
  if (left !== null && Number(left) < 50) throw new Error(`Nur noch ${left} Anfragen übrig – Abbruch zum Schutz des Limits`);
  return res.json();
}

async function getPages(path, params, done) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = await get(path, { ...params, per_page: 100, page });
    all.push(...batch);
    if (batch.length < 100 || done(batch)) break;
  }
  return all;
}

// ---- Runde aus dem Match-Namen ("Grand final: A vs B") ins Deutsche ----
const ROUNDS = [
  [/\bgrand finals?\b/gi, 'Finale'],
  [/\b(3rd|third)[- ]place( match| decider)?\b/gi, 'Spiel um Platz 3'],
  [/\bsemi-?finals?\b/gi, 'Halbfinale'],
  [/\bquarter-?finals?\b/gi, 'Viertelfinale'],
  [/\bround of 16\b/gi, 'Achtelfinale'],
  [/\bfinals?\b/gi, 'Finale'],
  [/\bupper bracket\b/gi, 'Upper Bracket'],
  [/\blower bracket\b/gi, 'Lower Bracket'],
  [/\bopening match\b/gi, 'Eröffnungsspiel'],
  [/\belimination match\b/gi, 'Ausscheidungsspiel'],
  [/\bdecider( match)?\b/gi, 'Entscheidungsspiel'],
  [/\bwinners?' match\b/gi, 'Winner-Match'],
  [/\bround (\d+)\b/gi, 'Runde $1'],
  [/\bgroup stage\b/gi, 'Gruppenphase'],
  [/\bgroup ([a-z]|\d+)\b/gi, (_, g) => 'Gruppe ' + g.toUpperCase()],
  [/\bweek (\d+)\b/gi, 'Woche $1'],
  [/\bday (\d+)\b/gi, 'Tag $1'],
];
export function toGerman(text) {
  let r = (text || '').trim();
  for (const [re, de] of ROUNDS) r = r.replace(re, de);
  return r.charAt(0).toUpperCase() + r.slice(1);
}
export function roundOf(name) {
  const i = (name || '').indexOf(':');
  return i < 1 ? null : toGerman(name.slice(0, i));
}

// ---- Umwandeln in das schlanke Format der Webseite ----
const startOf = m => m.begin_at || m.scheduled_at;

export function normalize(m, game) {
  const opp = (m.opponents || []).map(o => o.opponent).filter(Boolean).slice(0, 2);
  while (opp.length < 2) opp.push(null);
  const teams = opp.map(t => t ? { id: t.id, name: t.name, acr: t.acronym || t.name } : { id: null, name: null, acr: null });
  const played = (m.status === 'running' || m.status === 'finished') && teams[0].id && teams[1].id;
  const score = played ? teams.map(t => (m.results || []).find(r => r.team_id === t.id)?.score ?? 0) : null;
  const streams = (m.streams_list || [])
    .filter(s => s.raw_url)
    .sort((a, b) => (b.main - a.main) || (b.official - a.official))
    .map(s => ({ url: s.raw_url, lang: s.language || '', main: !!s.main, official: !!s.official }));
  return {
    id: `${game}-${m.id}`, game,
    league: m.league?.name || '', serie: m.serie?.full_name || '', stage: toGerman(m.tournament?.name),
    round: roundOf(m.name),
    tier: m.tournament?.tier || null, bo: m.number_of_games || 1,
    start: startOf(m), status: m.status, score, teams, streams,
    tournamentId: m.tournament_id ?? m.tournament?.id ?? null, rosters: null,
  };
}

async function loadGame(game, { slug, keep }) {
  const now = Date.now(), back = now - DAYS_BACK * 864e5, ahead = now + DAYS_AHEAD * 864e5;
  const t = m => Date.parse(startOf(m) || 0);
  const running = await get(`/${slug}/matches/running`, { per_page: 100 });
  const upcoming = await getPages(`/${slug}/matches/upcoming`, { sort: 'begin_at' }, b => t(b.at(-1)) > ahead);
  const past = await getPages(`/${slug}/matches/past`, { sort: '-begin_at' }, b => t(b.at(-1)) < back);
  const seen = new Set();
  const list = [...past, ...running, ...upcoming].filter(m => {
    if (seen.has(m.id) || !startOf(m) || m.status === 'canceled') return false;
    seen.add(m.id);
    const s = t(m);
    if (s < back || s > ahead) return false;
    const k = `${game} | ${m.league?.name} | ${m.serie?.full_name} | Stufe ${m.tournament?.tier}`;
    const ok = keep(m);
    (seenLeagues[k] ??= { matches: 0, angezeigt: ok }).matches++;
    return ok;
  });
  console.log(`${game}: ${past.length} vergangen, ${running.length} laufend, ${upcoming.length} kommend geladen → ${list.length} behalten`);
  return list.map(m => normalize(m, game));
}

// Lineups: der für das Turnier gemeldete Kader (expected_roster)
async function addRosters(matches) {
  const ids = [...new Set(matches.filter(m => m.status !== 'finished' && m.tournamentId).map(m => m.tournamentId))].slice(0, MAX_TOURNAMENTS);
  const byTeam = new Map();
  for (const id of ids) {
    try {
      const tour = await get(`/tournaments/${id}`);
      for (const r of tour.expected_roster || []) {
        if (r.team?.id && r.players?.length) byTeam.set(`${id}:${r.team.id}`, r.players.map(p => ({ name: p.name, role: p.role || null })));
      }
    } catch (e) {
      console.warn(`Lineups für Turnier ${id} nicht verfügbar: ${e.message}`);
      if (/^40[13]/.test(e.message)) break; // nicht im Plan enthalten → nicht weiter versuchen
    }
  }
  for (const m of matches) {
    m.rosters = m.teams.map(t => (t.id && byTeam.get(`${m.tournamentId}:${t.id}`)) || null);
    if (!m.rosters.some(Boolean)) m.rosters = null;
  }
}

async function main() {
  if (!TOKEN) throw new Error('PANDASCORE_TOKEN fehlt (GitHub: Settings → Secrets and variables → Actions)');
  let previous = [];
  try { previous = JSON.parse(await readFile(OUT, 'utf8')).matches || []; } catch {}

  const matches = [], failed = [];
  for (const [game, cfg] of Object.entries(GAMES)) {
    try { matches.push(...await loadGame(game, cfg)); }
    catch (e) {
      console.error(`${game} fehlgeschlagen: ${e.message} – alte Daten bleiben erhalten`);
      failed.push(game);
      matches.push(...previous.filter(m => m.game === game));
    }
  }
  if (failed.length === Object.keys(GAMES).length) throw new Error('Alle Spiele fehlgeschlagen – Datei wird nicht überschrieben');

  try { await addRosters(matches); } catch (e) { console.warn(`Lineups übersprungen: ${e.message}`); }

  matches.sort((a, b) => a.start.localeCompare(b.start));
  await mkdir('data', { recursive: true });
  await writeFile(OUT, JSON.stringify({ updated: new Date().toISOString(), source: 'PandaScore', failed, matches }) + '\n');
  const leagues = Object.fromEntries(Object.entries(seenLeagues).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile('data/leagues.json', JSON.stringify(leagues, null, 1) + '\n');
  console.log(`Fertig: ${matches.length} Matches, ${requests} API-Anfragen`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}
