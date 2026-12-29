/* Los pasos de "Cómo se juega" del Sudoku. */
(() => {
  'use strict';

  const COLORS = ['#ff9aa8', '#ffd166', '#8fd6ff', '#a8e6a1', '#c9b0ff', '#ffb27a', '#7fe3d0', '#f6a6e8', '#d5df7a'];
  const boxOf = i => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
  const value = i => { const r = Math.floor(i / 9); return (r % 3 * 3 + Math.floor(r / 3) + i % 9) % 9 + 1; };
  const all = Array.from({ length: 81 }, (_, i) => i);
  const digit = (v, cls = '') => `<span class="digit ${cls}">${v}</span>`;
  // una caja de 3 × 3, con las casillas grandes
  const box = (s, numbers) => {
    const b = s.makeBoard(3, () => COLORS[1], () => 0, 'box');
    numbers.forEach((v, i) => { if (v) b.put(i, digit(v)); });
    return b;
  };
  const pad = s => s.el('div', 'demo-pad', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(v => s.el('span', '', String(v))));

  HowTo.bind(document.getElementById('howto'), [
    {
      title: 'Del 1 al 9',
      text: 'Sin repetir en cada fila, columna y caja.',
      async demo(s) {
        const b = s.makeBoard(9, i => COLORS[boxOf(i)], boxOf, 'nine');
        s.add(b.node);
        await s.wait(400);
        for (const group of [all.filter(i => Math.floor(i / 9) === 4), all.filter(i => i % 9 === 4), all.filter(i => boxOf(i) === 0)]) {
          b.light(group);
          for (const i of group) { b.put(i, digit(value(i))); await s.wait(110); }
          await s.wait(600);
        }
        b.light([]);
      }
    },
    {
      title: 'Toca y rellena',
      text: 'Elige una casilla y luego su número. Si fallas, pierdes una vida.',
      async demo(s) {
        const b = box(s, [5, 3, 0, 6, 7, 2, 0, 9, 8]), hearts = s.hearts(), keys = pad(s);
        s.add(hearts.node, b.node, keys);
        await s.wait(300);
        await s.tap(b.cells[2], () => b.light(2, 'picked'));
        await s.tap(keys.children[3], () => b.put(2, digit(4, 'new')));
        await s.wait(600);
        await s.tap(b.cells[6], () => b.light(6, 'picked'));
        await s.tap(keys.children[7], () => { b.put(6, digit(8, 'new bad')); hearts.lose(); b.node.classList.add('shake'); });
        await s.wait(700);
        b.clear(6);
        await s.tap(keys.children[0], () => b.put(6, digit(1, 'new')));
      }
    },
    {
      title: 'Apunta con Notas',
      text: 'Anota candidatos. No se rellenan ni se borran solos.',
      extra: matchMedia('(pointer: fine)').matches ? 'Teclado: flechas, 1 a 9, N para notas y Borrar.' : '',
      async demo(s) {
        const b = box(s, [5, 3, 0, 6, 7, 2, 0, 9, 8]), toggle = s.el('div', 'demo-chip off', '✎ Notas'), keys = pad(s);
        const marks = new Set();
        const write = v => {
          marks.has(v) ? marks.delete(v) : marks.add(v);
          b.put(2, `<span class="demo-notes">${[...marks].sort().join(' ')}</span>`);
        };
        s.add(toggle, b.node, keys);
        await s.wait(300);
        await s.tap(toggle, () => toggle.classList.remove('off'));
        await s.tap(b.cells[2], () => b.light(2, 'picked'));
        for (const v of [1, 4, 1]) { await s.tap(keys.children[v - 1], () => write(v)); await s.wait(250); }
      }
    }
  ]);
})();
