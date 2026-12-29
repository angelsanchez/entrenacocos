/* Ranking como el de una recreativa. La base de datos D1 llega como env.entrenacocos (ver wrangler.jsonc).
   Un jugador es su nombre (sin distinguir mayúsculas) y guarda un solo tiempo por juego y nivel: el mejor.

   GET  /api/scores?game=sudoku&level=easy&name=Ana   top 20 y, si se indica nombre, su puesto
   POST { game, level, name, avatar, timeMs }         guarda el tiempo si mejora el que había
   PUT  { name, avatar }                              cambia el avatar de ese nombre */

const GAMES = ['boomdoku', 'sudoku'];
// Boomdoku usa medium10 y hard12 desde que esos niveles cambiaron de tamaño.
const LEVELS = { boomdoku: ['easy', 'medium10', 'hard12'], sudoku: ['easy', 'medium', 'hard'] };
const MIN_MS = {
  boomdoku: { easy: 2000, medium10: 10000, hard12: 15000 },
  sudoku: { easy: 30000, medium: 45000, hard: 60000 }
};
// La misma lista que en public/ranking.js
const AVATARS = ['🦉', '🐍', '🦊', '🐼', '🐸', '🐯', '🦁', '🐨', '🐙', '🦄', '🐢', '🐧', '🐝', '🦋', '🐬', '🦖'];
const NAME = /^[\p{L}\p{N} _-]{2,16}$/u;

const cleanName = value => typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
const cleanAvatar = value => AVATARS.includes(value) ? value : '';
const nameKey = name => name.toLocaleLowerCase('es');
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const invalid = () => json({ error: 'Datos no válidos' }, 400);
const valid = (game, level) => GAMES.includes(game) && LEVELS[game].includes(level);

/* ---------- Tablas ----------
   Se crean solas. La primera vez se importan los tiempos de la tabla antigua (scores),
   que se deja como estaba a modo de copia de seguridad. */
let ready;
async function prepare(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS records (
      game TEXT NOT NULL, level TEXT NOT NULL, name_key TEXT NOT NULL,
      name TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '',
      time_ms INTEGER NOT NULL, achieved_at INTEGER NOT NULL,
      PRIMARY KEY (game, level, name_key))`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_records_top ON records (game, level, time_ms, achieved_at)'),
    db.prepare('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY)')
  ]);
  if (await db.prepare("SELECT 1 FROM meta WHERE key = 'scores_imported'").first()) return;

  const best = new Map();
  if (await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'scores'").first()) {
    const { results } = await db.prepare('SELECT rowid AS n, * FROM scores ORDER BY time_ms, rowid').all();
    for (const row of results) {
      const name = cleanName(row.name), key = `${row.game}|${row.level}|${nameKey(name)}`;
      if (!best.has(key)) best.set(key, {
        game: row.game, level: row.level, key: nameKey(name), name,
        avatar: cleanAvatar(row.avatar), ms: row.time_ms, at: row.n
      });
    }
  }
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO records (game, level, name_key, name, avatar, time_ms, achieved_at)
      SELECT json_extract(value, '$.game'), json_extract(value, '$.level'), json_extract(value, '$.key'),
             json_extract(value, '$.name'), json_extract(value, '$.avatar'), json_extract(value, '$.ms'),
             json_extract(value, '$.at')
      FROM json_each(?)`).bind(JSON.stringify([...best.values()])),
    db.prepare("INSERT OR IGNORE INTO meta (key) VALUES ('scores_imported')")
  ]);
}
const ensureTables = db => ready || (ready = prepare(db).catch(error => { ready = null; throw error; }));

/* ---------- Consultas ---------- */
const entry = row => ({ name: row.name, avatar: row.avatar, timeMs: row.time_ms });

async function ranking(db, game, level, name) {
  const { results } = await db.prepare(
    'SELECT name, avatar, time_ms FROM records WHERE game = ? AND level = ? ORDER BY time_ms, achieved_at, name_key LIMIT 20'
  ).bind(game, level).all();
  let me = null;
  if (name) {
    const row = await db.prepare(
      `SELECT * FROM (
         SELECT name, name_key, avatar, time_ms,
                ROW_NUMBER() OVER (ORDER BY time_ms, achieved_at, name_key) AS position
         FROM records WHERE game = ? AND level = ?)
       WHERE name_key = ?`
    ).bind(game, level, nameKey(name)).first();
    if (row) me = { ...entry(row), position: row.position };
  }
  return { top: results.map(entry), me };
}

export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  const game = q.get('game'), level = q.get('level');
  if (!valid(game, level)) return invalid();
  await ensureTables(env.entrenacocos);
  return json(await ranking(env.entrenacocos, game, level, cleanName(q.get('name'))));
}

export async function onRequestPost({ request, env }) {
  const b = await request.json().catch(() => null);
  const name = cleanName(b?.name), avatar = cleanAvatar(b?.avatar);
  if (!b || !valid(b.game, b.level) || !NAME.test(name) ||
      !Number.isInteger(b.timeMs) || b.timeMs < MIN_MS[b.game][b.level] || b.timeMs > 86400000) return invalid();
  const db = env.entrenacocos, key = nameKey(name);
  await ensureTables(db);
  const before = await db.prepare('SELECT time_ms FROM records WHERE game = ? AND level = ? AND name_key = ?')
    .bind(b.game, b.level, key).first();
  const writes = [db.prepare(
    `INSERT INTO records (game, level, name_key, name, avatar, time_ms, achieved_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (game, level, name_key) DO UPDATE SET
       name = excluded.name,
       achieved_at = CASE WHEN excluded.time_ms < time_ms THEN excluded.achieved_at ELSE achieved_at END,
       time_ms = MIN(time_ms, excluded.time_ms)`
  ).bind(b.game, b.level, key, name, avatar, b.timeMs, Date.now())];
  if (avatar) writes.push(db.prepare('UPDATE records SET avatar = ? WHERE name_key = ?').bind(avatar, key));
  await db.batch(writes);
  return json({
    ...await ranking(db, b.game, b.level, name),
    previousMs: before?.time_ms ?? null,
    improved: !before || b.timeMs < before.time_ms
  });
}

export async function onRequestPut({ request, env }) {
  const b = await request.json().catch(() => null);
  const name = cleanName(b?.name), avatar = cleanAvatar(b?.avatar);
  if (!NAME.test(name) || !avatar) return invalid();
  await ensureTables(env.entrenacocos);
  await env.entrenacocos.prepare('UPDATE records SET avatar = ? WHERE name_key = ?').bind(avatar, nameKey(name)).run();
  return json({ ok: true });
}
