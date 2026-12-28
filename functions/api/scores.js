/* API del ranking. La base de datos D1 llega como env.entrenacocos (ver wrangler.jsonc).
   GET    /api/scores?game=sudoku&level=easy   top 20 (cabecera X-Player marca tu puesto)
   POST   { game, level, playerId, name, avatar, timeMs }   guarda tu mejor tiempo
   PUT    { name, avatar } + cabecera X-Player  cambia tu perfil en todos tus tiempos
   DELETE cabecera X-Player                     borra todos tus tiempos
   El identificador del jugador nunca se devuelve: es lo que permite borrar. */

const GAMES = ['boomdoku', 'sudoku'];
// Boomdoku usa medium10 y hard12 desde que esos niveles cambiaron de tamaño.
const LEVELS = { boomdoku: ['easy', 'medium10', 'hard12'], sudoku: ['easy', 'medium', 'hard'] };
const MIN_MS = {
  boomdoku: { easy: 2000, medium10: 10000, hard12: 15000 },
  sudoku: { easy: 30000, medium: 45000, hard: 60000 }
};
// La misma lista que en public/ranking.js
const AVATARS = ['🦉', '🐍', '🦊', '🐼', '🐸', '🐯', '🦁', '🐨', '🐙', '🦄', '🐢', '🐧', '🐝', '🦋', '🐬', '🦖'];
const cleanName = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
const cleanAvatar = value => AVATARS.includes(value) ? value : '';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NAME = /^[\p{L}\p{N} _-]{2,16}$/u;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const valid = (game, level) => GAMES.includes(game) && LEVELS[game].includes(level);

let ready;   // crea o actualiza la tabla la primera vez, así no hay que ejecutar SQL a mano
async function prepare(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS scores (
      game TEXT NOT NULL, level TEXT NOT NULL, player_id TEXT NOT NULL,
      name TEXT NOT NULL, time_ms INTEGER NOT NULL, avatar TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (game, level, player_id))`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_ranking ON scores (game, level, time_ms)')
  ]);
  // bases de datos creadas antes de que existieran los avatares
  try { await db.prepare("ALTER TABLE scores ADD COLUMN avatar TEXT NOT NULL DEFAULT ''").run(); }
  catch (error) { if (!/duplicate column/i.test(error.message)) throw error; }
}
const ensureTable = db => ready || (ready = prepare(db).catch(error => { ready = null; throw error; }));

async function ranking(db, game, level, playerId) {
  const { results } = await db.prepare(
    'SELECT player_id, name, avatar, time_ms FROM scores WHERE game = ? AND level = ? ORDER BY time_ms, rowid LIMIT 20'
  ).bind(game, level).all();
  const top = results.map(r => ({ name: r.name, avatar: r.avatar, timeMs: r.time_ms, mine: r.player_id === playerId }));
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
  const name = cleanName(b?.name);
  if (!b || !valid(b.game, b.level) || !NAME.test(name) || !UUID.test(b.playerId) ||
      !Number.isInteger(b.timeMs) || b.timeMs < MIN_MS[b.game][b.level] || b.timeMs > 86400000) {
    return json({ error: 'Datos no válidos' }, 400);
  }
  const db = env.entrenacocos;
  await ensureTable(db);
  await db.prepare(
    `INSERT INTO scores (game, level, player_id, name, time_ms, avatar) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (game, level, player_id)
     DO UPDATE SET name = excluded.name, time_ms = MIN(time_ms, excluded.time_ms),
       avatar = CASE WHEN excluded.avatar = '' THEN avatar ELSE excluded.avatar END`
  ).bind(b.game, b.level, b.playerId, name, b.timeMs, cleanAvatar(b.avatar)).run();
  return json(await ranking(db, b.game, b.level, b.playerId));
}

export async function onRequestPut({ request, env }) {
  const b = await request.json().catch(() => null);
  const playerId = request.headers.get('X-Player');
  const name = cleanName(b?.name), avatar = cleanAvatar(b?.avatar);
  if (!UUID.test(playerId) || !NAME.test(name) || !avatar) return json({ error: 'Datos no válidos' }, 400);
  await ensureTable(env.entrenacocos);
  await env.entrenacocos.prepare('UPDATE scores SET name = ?, avatar = ? WHERE player_id = ?').bind(name, avatar, playerId).run();
  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  const playerId = request.headers.get('X-Player');
  if (!UUID.test(playerId)) return json({ error: 'Datos no válidos' }, 400);
  await ensureTable(env.entrenacocos);
  await env.entrenacocos.prepare('DELETE FROM scores WHERE player_id = ?').bind(playerId).run();
  return json({ ok: true });
}
