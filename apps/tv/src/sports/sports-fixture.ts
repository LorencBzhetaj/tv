// Sports Center TEST fixture (no licensed feed yet). Fictional teams, labelled "Test data" in the UI.
// Broadcasters point at the synthetic LORI test channels so event → channel mapping is exercised.
import { parseSportsFeed, type SportsFeed } from './sports';

export function sportsFixture(nowMs: number): SportsFeed {
  const at = (min: number) => new Date(nowMs + min * 60000).toISOString();
  const events = [
    { id: 'fx-1', sport: 'Football', competition: 'LORI Test League', home: 'Tirana Test', away: 'Durrës Demo', start: at(-40), status: 'live', score: { home: 1, away: 0 }, broadcasters: ['LORI Test 1'] },
    { id: 'fx-2', sport: 'Basketball', competition: 'LORI Test Cup', home: 'Shkodër Sample', away: 'Vlorë Mock', start: at(-20), status: 'live', score: { home: 34, away: 30 }, broadcasters: ['LORI Test 3 (blocked origin)'] },
    { id: 'fx-3', sport: 'Football', competition: 'LORI Test League', home: 'Korçë Fixture', away: 'Elbasan Example', start: at(10), status: 'upcoming', score: null, broadcasters: ['LORI Test 2 (tracks)'] },
    { id: 'fx-4', sport: 'Tennis', competition: 'LORI Test Open', home: 'Player A', away: 'Player B', start: at(180), status: 'upcoming', score: null, broadcasters: [] },
    { id: 'fx-5', sport: 'Football', competition: 'LORI Test League', home: 'Fier Placeholder', away: 'Berat Stub', start: at(-200), status: 'finished', score: { home: 2, away: 2 }, broadcasters: ['LORI Test 1'] },
    { id: 'fx-6', sport: 'Basketball', competition: 'LORI Test Cup', home: 'Lezhë Lorem', away: 'Kukës Ipsum', start: at(-300), status: 'finished', score: null, broadcasters: [] },
  ];
  const r = parseSportsFeed(JSON.stringify({ provider: 'LORI test fixture', events }), 'fixture', nowMs);
  if (!r.ok) throw new Error('fixture');
  return r.feed;
}
