/* API del ranking. La base de datos D1 llega como env.entrenacocos (ver wrangler.jsonc).
   GET    /api/scores?game=sudoku&level=easy   top 20 (cabecera X-Player marca tu puesto)
   POST   { game, level, playerId, name, timeMs }   guarda tu mejor tiempo
   DELETE cabecera X-Player                     borra todos tus tiempos
   El identificador del jugador nunca se devuelve: es lo que permite borrar. */

const GAMES = ['boomdoku', 'sudoku'];
const LEVELS = ['easy', 'medium', 'hard'];
const MIN_MS = {
  boomdoku: { easy: 2000, medium: 5000, hard: 10000 },
  sudoku: { easy: 30000, medium: 45000, hard: 60000 }
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NAME = /^[\p{L}\p{N} _-]{2,16}$/u;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const valid = (game, level) => GAMES.includes(game) && LEVELS.includes(level);

let ready;   // crea la tabla la primera vez, así no hay que ejecutar SQL a mano
const ensureTable = db => ready || (ready = db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS scores (
    game TEXT NOT NULL, level TEXT NOT NULL, player_id TEXT NOT NULL,
    name TEXT NOT NULL, time_ms INTEGER NOT NULL,
    PRIMARY KEY (game, level, player_id))`),
  db.prepare('CREATE INDEX IF NOT EXISTS idx_ranking ON scores (game, level, time_ms)')
]).catch(error => { ready = null; throw error; }));

async function ranking(db, game, level, playerId) {
  const { results } = await db.prepare(
    'SELECT player_id, name, time_ms FROM scores WHERE game = ? AND level = ? ORDER BY time_ms, rowid LIMIT 20'
  ).bind(game, level).all();
  const top = results.map(r => ({ name: r.name, timeMs: r.time_ms, mine: r.player_id === playerId }));
  let me = null;
  if (playerId) {
    const row = await db.prepare(
      `SELECT time_ms, 1 + (SELECT COUNT(*) FROM scores o WHERE o.game = s.game AND o.level = s.level
         AND (o.time_ms < s.time_ms OR (o.time_ms = s.time_ms AND o.rowid < s.rowid))) AS position
       FROM scores s WHERE game = ? AND level = ? AND player_id = ?`
    ).bind(game, level, playerId).first();
    if (row) me = { position: row.position, timeMs: row.time_ms };
  }
  return { top, me };
}

export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  const game = q.get('game'), level = q.get('level');
  if (!valid(game, level)) return json({ error: 'Datos no válidos' }, 400);
  await ensureTable(env.entrenacocos);
  return json(await ranking(env.entrenacocos, game, level, request.headers.get('X-Player')));
}

export async function onRequestPost({ request, env }) {
  const b = await request.json().catch(() => null);
  const name = typeof b?.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : '';
  if (!b || !valid(b.game, b.level) || !NAME.test(name) || !UUID.test(b.playerId) ||
      !Number.isInteger(b.timeMs) || b.timeMs < MIN_MS[b.game][b.level] || b.timeMs > 86400000) {
    return json({ error: 'Datos no válidos' }, 400);
  }
  const db = env.entrenacocos;
  await ensureTable(db);
  await db.prepare(
    `INSERT INTO scores (game, level, player_id, name, time_ms) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (game, level, player_id)
     DO UPDATE SET name = excluded.name, time_ms = MIN(time_ms, excluded.time_ms)`
  ).bind(b.game, b.level, b.playerId, name, b.timeMs).run();
  return json(await ranking(db, b.game, b.level, b.playerId));
}

export async function onRequestDelete({ request, env }) {
  const playerId = request.headers.get('X-Player');
  if (!UUID.test(playerId)) return json({ error: 'Datos no válidos' }, 400);
  await ensureTable(env.entrenacocos);
  await env.entrenacocos.prepare('DELETE FROM scores WHERE player_id = ?').bind(playerId).run();
  return json({ ok: true });
}
