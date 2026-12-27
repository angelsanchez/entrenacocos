/* Sudoku · generador y solver lógico (sin DOM).
   Un tablero solo se acepta si las técnicas de su nivel lo resuelven por completo,
   lo que garantiza solución única y que nunca haya que adivinar. */
function createSudokuEngine() {
  'use strict';

  const LEVELS = {
    easy:   { tier: 1, minGivens: 40, need: 1 },   // casillas y números únicos
    medium: { tier: 1, minGivens: 30, need: 1 },   // lo mismo con menos pistas
    hard:   { tier: 3, minGivens: 22, need: 2 }    // además, cruces caja/línea y parejas o tríos
  };
  const ALL = 511;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const row = i => Math.floor(i / 9), col = i => i % 9, box = i => Math.floor(row(i) / 3) * 3 + Math.floor(col(i) / 3);
  const ids = [...Array(81).keys()], nine = [...Array(9).keys()];
  const UNITS = [row, col, box].flatMap(f => nine.map(u => ids.filter(i => f(i) === u)));
  const PEERS = ids.map(i => ids.filter(j => j !== i && (row(i) === row(j) || col(i) === col(j) || box(i) === box(j))));
  const count = m => { let n = 0; for (; m; m &= m - 1) n++; return n; };
  const digit = m => 32 - Math.clz32(m);

  function fullGrid() {
    const g = new Array(81).fill(0);
    (function fill(i) {
      if (i === 81) return true;
      for (const v of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])) {
        if (PEERS[i].some(j => g[j] === v)) continue;
        g[i] = v;
        if (fill(i + 1)) return true;
      }
      g[i] = 0;
      return false;
    })(0);
    return g;
  }

  /* tier 1: únicos · tier 2: cruces caja/línea · tier 3: parejas y tríos desnudos */
  function solve(puzzle, maxTier) {
    const g = puzzle.slice();
    const cand = g.map((v, i) => v ? 0 : PEERS[i].reduce((m, j) => g[j] ? m & ~(1 << (g[j] - 1)) : m, ALL));
    let used = 1;
    const place = (i, v) => { g[i] = v; cand[i] = 0; for (const j of PEERS[i]) cand[j] &= ~(1 << (v - 1)); };
    const strip = (cells, mask) => {
      let changed = false;
      for (const i of cells) if (cand[i] & mask) { cand[i] &= ~mask; changed = true; }
      return changed;
    };
    function single() {
      for (let i = 0; i < 81; i++) if (!g[i] && count(cand[i]) === 1) { place(i, digit(cand[i])); return true; }
      for (const u of UNITS) for (let v = 1; v <= 9; v++) {
        const spots = u.filter(i => cand[i] & (1 << (v - 1)));
        if (spots.length === 1) { place(spots[0], v); return true; }
      }
      return false;
    }
    function crossing() {
      for (const a of UNITS) for (let v = 0; v < 9; v++) {
        const spots = a.filter(i => cand[i] & (1 << v));
        if (spots.length < 2) continue;
        for (const b of UNITS) {
          if (a !== b && spots.every(i => b.includes(i)) && strip(b.filter(i => !spots.includes(i)), 1 << v)) return true;
        }
      }
      return false;
    }
    function subsets() {
      for (const u of UNITS) {
        const open = u.filter(i => cand[i]);
        for (let x = 0; x < open.length; x++) for (let y = x + 1; y < open.length; y++) {
          const two = cand[open[x]] | cand[open[y]];
          if (count(two) === 2 && strip(open.filter(i => i !== open[x] && i !== open[y]), two)) return true;
          for (let z = y + 1; z < open.length; z++) {
            const three = two | cand[open[z]];
            if (count(three) === 3 && strip(open.filter(i => i !== open[x] && i !== open[y] && i !== open[z]), three)) return true;
          }
        }
      }
      return false;
    }
    for (;;) {
      if (single()) continue;
      if (maxTier >= 2 && crossing()) { used = Math.max(used, 2); continue; }
      if (maxTier >= 3 && subsets()) { used = 3; continue; }
      break;
    }
    return { solved: g.every(Boolean), grid: g, used };
  }

  /* Quita pistas por parejas simétricas mientras el nivel siga pudiendo resolverlo. */
  function generate(level) {
    const cfg = LEVELS[level];
    for (;;) {
      const solution = fullGrid(), puzzle = solution.slice();
      let givens = 81;
      for (const i of shuffle(ids.slice(0, 41))) {
        const pair = i === 40 ? [40] : [i, 80 - i];
        if (givens - pair.length < cfg.minGivens) continue;
        pair.forEach(j => { puzzle[j] = 0; });
        if (solve(puzzle, cfg.tier).solved) givens -= pair.length;
        else pair.forEach(j => { puzzle[j] = solution[j]; });
      }
      if (solve(puzzle, cfg.tier).used >= cfg.need) return { level, puzzle, solution, givens };
    }
  }

  return { LEVELS, generate, solve };
}
if (typeof module !== 'undefined') module.exports = createSudokuEngine();
