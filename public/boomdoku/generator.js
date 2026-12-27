/* Boomdoku · generador y solver lógico (sin DOM: sirve en la página, en un Worker y en Node).
   Todo vive dentro de una fábrica para poder clonarla en un Worker desde file://. */
function createBoomdokuEngine() {
  'use strict';

  const LEVELS = {
    easy:   { n: 5,  maxTier: 2, maxSubset: 0, anchors: 1, minSize: 2, compact: 2.5,  need: s => s.t2 >= 1 },
    medium: { n: 7,  maxTier: 3, maxSubset: 3, anchors: 1, minSize: 2, compact: 1.0,  need: s => s.t2 >= 3 && s.t3 >= 1 },
    hard:   { n: 10, maxTier: 4, maxSubset: 4, anchors: 0, minSize: 3, compact: -0.6, need: s => s.t3 + s.t4 >= 4 && s.t4 >= 1 }
  };

  const rnd = k => Math.floor(Math.random() * k);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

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
  function growRegions(n, cfg, sol) {
    const { orth } = geometry(n);
    const reg = new Array(n * n).fill(-1);
    sol.forEach((c, r) => { reg[r * n + c] = r; });
    const anchors = new Set(shuffle([...Array(n).keys()]).slice(0, cfg.anchors));
    const bias = Array.from({ length: n }, () => 0.35 + Math.random() * 1.6);
    for (let left = n * n - n; left > 0; left--) {
      const options = []; let total = 0;
      for (let i = 0; i < n * n; i++) {
        if (reg[i] !== -1) continue;
        for (const j of orth[i]) {
          const g = reg[j];
          if (g === -1 || anchors.has(g)) continue;
          const same = orth[i].filter(k => reg[k] === g).length;
          const w = bias[g] * Math.pow(same, cfg.compact);
          total += w; options.push([i, g, total]);
        }
      }
      if (!options.length) return null;
      const x = Math.random() * total;
      const pick = options.find(o => o[2] >= x) || options[options.length - 1];
      reg[pick[0]] = pick[1];
    }
    return { reg, anchors };
  }

  function connectedWithout(n, reg, cell) {
    const { orth } = geometry(n), g = reg[cell];
    const rest = [];
    for (let i = 0; i < n * n; i++) if (reg[i] === g && i !== cell) rest.push(i);
    if (!rest.length) return false;
    const seen = new Set([rest[0]]), stack = [rest[0]];
    while (stack.length) for (const j of orth[stack.pop()]) {
      if (j !== cell && reg[j] === g && !seen.has(j)) { seen.add(j); stack.push(j); }
    }
    return seen.size === rest.length;
  }

  /* Pasa una casilla a una región vecina sin romper conectividad, anclas ni tamaños mínimos. */
  function moveCell(n, cfg, reg, anchors, solSet, cell) {
    const g = reg[cell];
    if (solSet.has(cell) || anchors.has(g)) return null;
    if (reg.filter(x => x === g).length <= cfg.minSize) return null;
    const targets = [...new Set(geometry(n).orth[cell].map(j => reg[j]))].filter(t => t !== g && !anchors.has(t));
    if (!targets.length || !connectedWithout(n, reg, cell)) return null;
    const next = reg.slice();
    next[cell] = targets[rnd(targets.length)];
    return next;
  }

  /* ---------- Búsqueda exhaustiva (solo para comprobar unicidad) ---------- */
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

  /* ---------- Solver "humano": nunca adivina ----------
     t1  una fila, columna o región con una sola casilla posible
     t2  descarte directo: una mina aquí dejaría otra zona sin sitio
     t3  k zonas que caben en k líneas (y viceversa)
     t4  cadena: suponer una mina lleva a una contradicción            */
  function solve(n, reg, maxTier, maxSubset) {
    const N = n * n, { around } = geometry(n);
    const units = Array.from({ length: 3 * n }, () => []);
    for (let i = 0; i < N; i++) {
      units[Math.floor(i / n)].push(i);
      units[n + (i % n)].push(i);
      units[2 * n + reg[i]].push(i);
    }
    const conflicts = [];
    for (let i = 0; i < N; i++) {
      const s = new Set(around[i]);
      for (const u of [units[Math.floor(i / n)], units[n + (i % n)], units[2 * n + reg[i]]]) u.forEach(j => s.add(j));
      s.delete(i);
      conflicts[i] = [...s];
    }
    const clone = st => ({ cand: st.cand.slice(), done: st.done.slice(), mines: st.mines });
    const state = { cand: new Uint8Array(N).fill(1), done: new Uint8Array(3 * n), mines: 0 };
    const stats = { t1: 0, t2: 0, t3: 0, t4: 0 };

    function place(st, i) {
      st.cand[i] = 0; st.mines++;
      st.done[Math.floor(i / n)] = st.done[n + (i % n)] = st.done[2 * n + reg[i]] = 1;
      for (const j of conflicts[i]) st.cand[j] = 0;
    }
    function single(st) {            // 1 avanzó, 0 nada, -1 contradicción
      for (let u = 0; u < 3 * n; u++) {
        if (st.done[u]) continue;
        let count = 0, last = -1;
        for (const i of units[u]) if (st.cand[i]) { count++; last = i; }
        if (!count) return -1;
        if (count === 1) { place(st, last); return 1; }
      }
      return 0;
    }
    function blocked(st) {
      for (let i = 0; i < N; i++) {
        if (!st.cand[i]) continue;
        const hit = new Set(conflicts[i]);
        for (let u = 0; u < 3 * n; u++) {
          if (st.done[u]) continue;
          let any = false, all = true;
          for (const j of units[u]) if (st.cand[j]) { any = true; if (!hit.has(j)) { all = false; break; } }
          if (any && all) { st.cand[i] = 0; return true; }
        }
      }
      return false;
    }
    const rowOf = i => Math.floor(i / n), colOf = i => i % n, regOf = i => reg[i];
    const families = [
      [2 * n, rowOf, 0, regOf], [2 * n, colOf, n, regOf],
      [0, regOf, 2 * n, rowOf], [n, regOf, 2 * n, colOf]
    ];
    function subsets(st) {
      for (let k = 2; k <= maxSubset; k++) {
        for (const [aBase, toB, bBase, toA] of families) {
          const open = [];
          for (let a = 0; a < n; a++) {
            if (st.done[aBase + a]) continue;
            let mask = 0;
            for (const i of units[aBase + a]) if (st.cand[i]) mask |= 1 << toB(i);
            open.push([a, mask]);
          }
          if (open.length <= k) continue;
          const pick = (start, size, members, mask) => {
            let bits = 0;
            for (let m = mask; m; m &= m - 1) bits++;
            if (bits > k) return false;
            if (size === k) {
              if (bits !== k) return false;
              let changed = false;
              for (let b = 0; b < n; b++) {
                if (!((mask >> b) & 1)) continue;
                for (const i of units[bBase + b]) if (st.cand[i] && !((members >> toA(i)) & 1)) { st.cand[i] = 0; changed = true; }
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
      }
      return false;
    }
    function chain(st) {
      for (let i = 0; i < N; i++) {
        if (!st.cand[i]) continue;
        const trial = clone(st);
        place(trial, i);
        let r = 1;
        while (r === 1) r = single(trial);
        if (r === -1) { st.cand[i] = 0; return true; }
      }
      return false;
    }

    while (state.mines < n) {
      const r = single(state);
      if (r === -1) break;
      if (r === 1) { stats.t1++; continue; }
      if (maxTier >= 2 && blocked(state)) { stats.t2++; continue; }
      if (maxTier >= 3 && subsets(state)) { stats.t3++; continue; }
      if (maxTier >= 4 && chain(state)) { stats.t4++; continue; }
      break;
    }
    let open = 0;
    for (let i = 0; i < N; i++) open += state.cand[i];
    return { solved: state.mines === n, open: open + (n - state.mines), stats };
  }

  /* ---------- Generación: crecer regiones y repararlas hasta cumplir el nivel ---------- */
  function attempt(level) {
    const cfg = LEVELS[level], n = cfg.n;
    const sol = randomSolution(n);
    const solSet = new Set(sol.map((c, r) => r * n + c));
    const grown = growRegions(n, cfg, sol);
    if (!grown) return null;
    let { reg } = grown;
    const { anchors } = grown;
    const sizes = new Array(n).fill(0);
    reg.forEach(g => sizes[g]++);
    if (sizes.some((s, g) => !anchors.has(g) && s < cfg.minSize)) return null;

    let bestOpen = Infinity;
    for (let step = 0; step < 220; step++) {
      const other = findSolutions(n, reg, 2).find(s => s.some((c, r) => c !== sol[r]));
      if (other) {                       // hay otra solución: rompemos una de sus minas
        const cells = shuffle(other.map((c, r) => r * n + c).filter(i => !solSet.has(i)));
        let next = null;
        for (const cell of cells) if ((next = moveCell(n, cfg, reg, anchors, solSet, cell))) break;
        if (!next) return null;
        reg = next; bestOpen = Infinity;
        continue;
      }
      const res = solve(n, reg, cfg.maxTier, cfg.maxSubset);
      if (res.solved) {
        return cfg.need(res.stats) ? { level, n, regions: reg, solution: sol, stats: res.stats } : null;
      }
      // única pero exigiría adivinar: retocamos una frontera y conservamos si no empeora
      let next = null;
      for (let k = 0; k < 30 && !next; k++) next = moveCell(n, cfg, reg, anchors, solSet, rnd(n * n));
      if (!next) return null;
      if (findSolutions(n, next, 2).length === 1) {
        const open = solve(n, next, cfg.maxTier, cfg.maxSubset).open;
        bestOpen = Math.min(bestOpen, res.open);
        if (open <= bestOpen) { reg = next; bestOpen = open; }
      } else { reg = next; bestOpen = Infinity; }
    }
    return null;
  }

  function generate(level) {
    for (;;) { const board = attempt(level); if (board) return board; }
  }

  return { LEVELS, generate, solve, findSolutions };
}
if (typeof module !== 'undefined') module.exports = createBoomdokuEngine();
