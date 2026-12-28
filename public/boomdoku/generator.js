/* Boomdoku · generador y solver lógico (sin DOM: sirve en la página, en un Worker y en Node).
   Todo vive dentro de una fábrica para poder clonarla en un Worker.

   Un tablero solo se acepta si el solver lo completa con las estrategias de un jugador:
     - una fila, columna o color con una sola casilla libre
     - un color encerrado en una fila o columna (y al revés)
     - una casilla que dejaría sin sitio a otra zona pequeña
     - grupos: 2 o 3 colores que caben en 2 o 3 líneas (y al revés)
   No hay suposiciones ni cadenas. Como cada paso es una deducción válida,
   un tablero resuelto así tiene además solución única. */
function createBoomdokuEngine() {
  'use strict';

  /* singles / pairs: colores de 1 y 2 casillas que dan el punto de partida.
     span: las líneas de un grupo de k deben estar juntas (k + span huecos como máximo).
     ramp: minas que deben poder sacarse solo con las estrategias básicas. */
  const LEVELS = {
    easy:   { n: 5,  singles: 1, pairs: 0, minSize: 2, maxSize: 25, maxK: 1, blockMax: 99, span: 99, ramp: 1, need: s => s.block >= 1 },
    medium: { n: 10, steps: 2500, singles: 1, pairs: 1, minSize: 3, maxSize: 26, maxK: 3, blockMax: 4,  span: 2,  ramp: 3, need: s => s.g2 + s.g3 >= 1 && s.g3 <= 3 },
    hard:   { n: 12, steps: 2500, singles: 1, pairs: 2, minSize: 3, maxSize: 30, maxK: 3, blockMax: 4,  span: 2,  ramp: 3, need: s => s.g2 + s.g3 >= 2 && s.g3 <= 4 }
  };

  const rnd = k => Math.floor(Math.random() * k);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const bits = m => { let c = 0; for (; m; m &= m - 1) c++; return c; };

  const cache = {};
  function geometry(n) {
    if (cache[n]) return cache[n];
    const orth = [], around = [];
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n;
      orth[i] = []; around[i] = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if ((!dr && !dc) || r + dr < 0 || r + dr >= n || c + dc < 0 || c + dc >= n) continue;
        const j = (r + dr) * n + c + dc;
        around[i].push(j);
        if (!dr || !dc) orth[i].push(j);
      }
    }
    return (cache[n] = { orth, around });
  }

  /* ---------- Solver ----------
     cfg: { maxK, blockMax, span } · found: casillas con mina ya descubiertas
     Devuelve las minas en el orden en que se pueden deducir. */
  function solve(n, reg, cfg, found = []) {
    const N = n * n, { around } = geometry(n);
    const units = Array.from({ length: 3 * n }, () => []);
    for (let i = 0; i < N; i++) {
      units[Math.floor(i / n)].push(i);
      units[n + (i % n)].push(i);
      units[2 * n + reg[i]].push(i);
    }
    const cand = new Uint8Array(N).fill(1), done = new Uint8Array(3 * n), order = [];
    const stats = { single: 0, confine: 0, block: 0, g2: 0, g3: 0 };

    const hits = (i, j) => {                    // ¿una mina en i descarta j?
      if (i === j) return false;
      const ri = (i / n) | 0, rj = (j / n) | 0, ci = i - ri * n, cj = j - rj * n;
      return ri === rj || ci === cj || reg[i] === reg[j] || (Math.abs(ri - rj) < 2 && Math.abs(ci - cj) < 2);
    };
    function place(i) {
      order.push(i);
      done[Math.floor(i / n)] = done[n + (i % n)] = done[2 * n + reg[i]] = 1;
      for (let j = 0; j < N; j++) if (cand[j] && hits(i, j)) cand[j] = 0;
      cand[i] = 0;
    }
    function single() {                         // 1 avanzó, 0 nada, -1 contradicción
      for (let u = 0; u < 3 * n; u++) {
        if (done[u]) continue;
        let count = 0, last = -1;
        for (const i of units[u]) if (cand[i]) { count++; last = i; }
        if (!count) return -1;
        if (count === 1) { place(last); return 1; }
      }
      return 0;
    }
    function block() {
      const small = [];
      for (let u = 0; u < 3 * n; u++) {
        if (done[u]) continue;
        const free = units[u].filter(i => cand[i]);
        if (free.length <= cfg.blockMax) small.push(free);
      }
      for (let i = 0; i < N; i++) {
        if (!cand[i]) continue;
        if (small.some(free => free.every(j => hits(i, j)))) { cand[i] = 0; return true; }
      }
      return false;
    }

    /* k zonas de un tipo cuyos candidatos caben en k zonas de otro: el resto de esas k se descarta. */
    const rowOf = i => Math.floor(i / n), colOf = i => i % n, regOf = i => reg[i];
    const families = [
      // [origen, destino de cada casilla, base destino, origen de cada casilla, ¿líneas en el origen?]
      [2 * n, rowOf, 0, regOf, false], [2 * n, colOf, n, regOf, false],
      [0, regOf, 2 * n, rowOf, true], [n, regOf, 2 * n, colOf, true]
    ];
    function group(k) {
      for (const [aBase, toB, bBase, toA, linesFirst] of families) {
        const open = [];
        for (let a = 0; a < n; a++) {
          if (done[aBase + a]) continue;
          let mask = 0;
          for (const i of units[aBase + a]) if (cand[i]) mask |= 1 << toB(i);
          if (bits(mask) <= k) open.push([a, mask]);
        }
        if (open.length < k) continue;
        // posición de cada línea entre las que siguen sin resolver (para medir si están juntas)
        const lineBase = linesFirst ? aBase : bBase, rank = [];
        for (let x = 0, r = 0; x < n; x++) if (!done[lineBase + x]) rank[x] = r++;
        const close = lines => {
          let min = 99, max = -1;
          for (let x = 0; x < n; x++) if ((lines >> x) & 1) { min = Math.min(min, rank[x]); max = Math.max(max, rank[x]); }
          return max - min < k + cfg.span;
        };
        const pick = (start, size, members, mask) => {
          if (bits(mask) > k) return false;
          if (size === k) {
            if (bits(mask) !== k || (k > 1 && !close(linesFirst ? members : mask))) return false;
            let changed = false;
            for (let b = 0; b < n; b++) {
              if (!((mask >> b) & 1)) continue;
              for (const i of units[bBase + b]) if (cand[i] && !((members >> toA(i)) & 1)) { cand[i] = 0; changed = true; }
            }
            return changed;
          }
          for (let x = start; x < open.length; x++) {
            if (pick(x + 1, size + 1, members | (1 << open[x][0]), mask | open[x][1])) return true;
          }
          return false;
        };
        if (pick(0, 0, 0, 0)) return true;
      }
      return false;
    }

    for (const i of found) place(i);
    order.length = 0;
    let remaining = n - found.length;
    while (order.length < remaining) {
      const r = single();                       // siempre lo más sencillo primero
      if (r === -1) break;
      if (r === 1) { stats.single++; continue; }
      if (group(1)) { stats.confine++; continue; }
      if (block()) { stats.block++; continue; }
      if (cfg.maxK >= 2 && group(2)) { stats.g2++; continue; }
      if (cfg.maxK >= 3 && group(3)) { stats.g3++; continue; }
      break;
    }
    let open = 0;
    for (let i = 0; i < N; i++) open += cand[i];
    return { solved: order.length === remaining, open: open + remaining - order.length, order, stats, cand };
  }

  /* ---------- Solución: una mina por fila y columna sin tocarse ---------- */
  function randomSolution(n) {
    const cols = [], used = new Set();
    (function place(r) {
      if (r === n) return true;
      for (const c of shuffle([...Array(n).keys()])) {
        if (used.has(c) || (r && Math.abs(cols[r - 1] - c) < 2)) continue;
        cols[r] = c; used.add(c);
        if (place(r + 1)) return true;
        used.delete(c);
      }
      return false;
    })(0);
    return cols;
  }

  /* ---------- Regiones ---------- */
  function growRegions(n, cfg, mines) {
    const { orth } = geometry(n);
    const reg = new Array(n * n).fill(-1);
    mines.forEach((cell, g) => { reg[cell] = g; });
    const ids = shuffle([...Array(n).keys()]);
    const frozen = new Set(ids.slice(0, cfg.singles));       // colores de 1 casilla
    for (const g of ids.slice(cfg.singles)) {                // colores de 2 casillas
      if (frozen.size === cfg.singles + cfg.pairs) break;
      const free = orth[mines[g]].filter(j => reg[j] === -1);
      if (!free.length) continue;
      reg[free[rnd(free.length)]] = g;
      frozen.add(g);
    }
    if (frozen.size < cfg.singles + cfg.pairs) return null;

    const size = new Array(n).fill(0);
    reg.forEach(g => { if (g >= 0) size[g]++; });
    const bias = Array.from({ length: n }, () => Math.exp(Math.random() * 2.4));   // tamaños variados
    for (let left = reg.filter(g => g === -1).length; left > 0; left--) {
      let options = [], total = 0;
      let needy = false;                      // primero, que todos lleguen al tamaño mínimo
      for (let i = 0; i < n * n; i++) {
        if (reg[i] !== -1) continue;
        for (const j of orth[i]) {
          const g = reg[j];
          if (g === -1 || frozen.has(g) || size[g] >= cfg.maxSize) continue;
          const low = size[g] < cfg.minSize;
          if (needy && !low) continue;
          if (low && !needy) { needy = true; options = []; total = 0; }
          const same = orth[i].filter(k => reg[k] === g).length;
          total += bias[g] * same; options.push([i, g, total]);
        }
      }
      if (!options.length) return null;
      const x = Math.random() * total;
      const [cell, g] = options.find(o => o[2] >= x) || options[options.length - 1];
      reg[cell] = g; size[g]++;
    }
    if (size.some((s, g) => !frozen.has(g) && s < cfg.minSize)) return null;
    return { reg, frozen };
  }

  function connectedWithout(n, reg, cell) {
    const { orth } = geometry(n), g = reg[cell];
    const rest = [];
    for (let i = 0; i < n * n; i++) if (reg[i] === g && i !== cell) rest.push(i);
    const seen = new Set([rest[0]]), stack = [rest[0]];
    while (stack.length) for (const j of orth[stack.pop()]) {
      if (j !== cell && reg[j] === g && !seen.has(j)) { seen.add(j); stack.push(j); }
    }
    return seen.size === rest.length;
  }

  /* Pasa una casilla a un color vecino sin romper conectividad ni tamaños. */
  function moveCell(n, cfg, reg, frozen, mineSet, cell) {
    const g = reg[cell];
    if (mineSet.has(cell) || frozen.has(g)) return null;
    const targets = [...new Set(geometry(n).orth[cell].map(j => reg[j]))].filter(t => t !== g && !frozen.has(t));
    if (!targets.length) return null;
    const t = targets[rnd(targets.length)];
    if (reg.filter(x => x === g).length <= cfg.minSize || reg.filter(x => x === t).length >= cfg.maxSize) return null;
    if (!connectedWithout(n, reg, cell)) return null;
    const next = reg.slice();
    next[cell] = t;
    return next;
  }

  /* Búsqueda exhaustiva: solo la usan las pruebas, para confirmar la unicidad. */
  function findSolutions(n, reg, limit) {
    const out = [], cols = [];
    let usedC = 0, usedG = 0;
    (function place(r) {
      if (r === n) { out.push(cols.slice()); return; }
      for (let c = 0; c < n && out.length < limit; c++) {
        const g = reg[r * n + c];
        if ((usedC >> c) & 1 || (usedG >> g) & 1 || (r && Math.abs(cols[r - 1] - c) < 2)) continue;
        usedC |= 1 << c; usedG |= 1 << g; cols[r] = c;
        place(r + 1);
        usedC &= ~(1 << c); usedG &= ~(1 << g);
      }
    })(0);
    return out;
  }

  /* Los colores pequeños deben salir solo con estrategias básicas, para que siempre haya arranque. */
  function goodStart(n, reg, cfg) {
    const { order } = solve(n, reg, { ...cfg, maxK: 1 });
    if (order.length < cfg.ramp) return false;
    const got = new Set(order.map(i => reg[i]));
    for (let g = 0; g < n; g++) if (reg.filter(x => x === g).length === 1 && !got.has(g)) return false;
    return true;
  }

  /* ---------- Generación: crecer colores y retocar fronteras hasta que se pueda deducir ---------- */
  function attempt(level) {
    const cfg = LEVELS[level], n = cfg.n;
    const sol = randomSolution(n);
    const mines = sol.map((c, r) => r * n + c), mineSet = new Set(mines);
    const grown = growRegions(n, cfg, mines);
    if (!grown) return null;
    let { reg } = grown;
    let res = solve(n, reg, cfg);
    for (let step = 0; step < (cfg.steps || 900) && !res.solved; step++) {
      // retocamos sobre todo donde el solver se ha quedado atascado
      const stuck = [];
      for (let i = 0; i < n * n; i++) if (res.cand[i] && !mineSet.has(i)) stuck.push(i);
      const cell = stuck.length && Math.random() < 0.7 ? stuck[rnd(stuck.length)] : rnd(n * n);
      const next = moveCell(n, cfg, reg, grown.frozen, mineSet, cell);
      if (!next) continue;
      const trial = solve(n, next, cfg);
      if (trial.open <= res.open || Math.random() < 0.01) { reg = next; res = trial; }
    }
    if (!res.solved || !cfg.need(res.stats) || !goodStart(n, reg, cfg)) return null;
    return { level, n, regions: reg, solution: sol, stats: res.stats };
  }

  function generate(level) {
    for (;;) { const board = attempt(level); if (board) return board; }
  }

  return { LEVELS, generate, attempt, solve, findSolutions };
}
if (typeof module !== 'undefined') module.exports = createBoomdokuEngine();
