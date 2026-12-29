/* Los pasos de "Cómo se juega" de Boomdoku. */
(() => {
  'use strict';

  // Tablero de ejemplo de 4 × 4: cada letra es un color. Solución en las casillas 1, 7, 8 y 14.
  const MAP = 'CADD' + 'CCBB' + 'CDDD' + 'CDDD';
  const COLORS = { A: '#ffd166', B: '#8fd6ff', C: '#ff9aa8', D: '#a8e6a1' };
  const SOLUTION = [1, 7, 8, 14];
  const all = [...MAP].map((_, i) => i);
  const region = letter => all.filter(i => MAP[i] === letter);
  const line = i => all.filter(j => Math.floor(j / 4) === Math.floor(i / 4) || j % 4 === i % 4);
  const demoBoard = (s, map = MAP) => s.makeBoard(4, i => COLORS[map[i]], i => map[i]);

  HowTo.bind(document.getElementById('howto'), [
    {
      title: 'Busca las minas',
      text: 'Hay una en cada fila, cada columna y cada color.',
      async demo(s) {
        const b = demoBoard(s);
        s.add(b.node);
        await s.wait(500);
        for (const mine of SOLUTION) {
          b.light([...line(mine), ...region(MAP[mine])]);
          await s.wait(350);
          b.bomb(mine);
          await s.wait(600);
        }
        b.light([]);
      }
    },
    {
      title: '¡No se tocan!',
      text: 'Dos minas nunca están juntas, tampoco en diagonal.',
      async demo(s) {
        const b = s.makeBoard(3, i => i % 2 ? '#c9b0ff' : '#bfa4fb', () => 0);
        s.add(b.node);
        await s.wait(400);
        b.bomb(4);
        await s.wait(700);
        for (const i of [0, 1, 2, 5, 8, 7, 6, 3]) { b.x(i); await s.wait(190); }
      }
    },
    {
      title: 'Tacha con X',
      text: 'Toca o arrastra para descartar casillas.',
      async demo(s) {
        const b = demoBoard(s);
        s.add(b.node);
        await s.wait(300);
        await s.tap(b.cells[5], () => b.x(5));
        await s.wait(400);
        await s.move(b.cells[12]);
        s.press(true);
        b.x(12);
        for (const i of [13, 14, 15]) { await s.move(b.cells[i], 260); b.x(i); }
        s.press(false);
        await s.wait(500);
        await s.tap(b.cells[5], () => b.clear(5));
      },
      extra: 'Si empiezas sobre una X, la borras.'
    },
    {
      title: 'Doble toque: ¡mina!',
      text: 'Destapa donde creas que está. Si fallas, pierdes una vida.',
      async demo(s) {
        const b = demoBoard(s), hearts = s.hearts();
        s.add(hearts.node, b.node);
        await s.wait(300);
        await s.doubleTap(b.cells[1], () => b.bomb(1));
        await s.wait(700);
        await s.doubleTap(b.cells[10], () => { b.x(10, 'anim wrong'); hearts.lose(); b.node.classList.add('shake'); });
        await s.wait(500);
      }
    },
    {
      title: 'Empieza por aquí',
      text: 'Un color de una sola casilla tiene la mina seguro.',
      async demo(s) {
        const b = demoBoard(s);
        s.add(b.node);
        await s.wait(300);
        b.light([1], 'blink');
        await s.wait(1100);
        await s.doubleTap(b.cells[1], () => b.bomb(1));
        b.light([], 'blink');
        await s.wait(300);
        s.hide();
        b.x([0, 2, 3, 4, 5, 6, 9, 13]);
      }
    },
    {
      title: 'Truco: color en línea',
      text: 'Si un color solo cabe en una fila o columna, tacha el resto de esa línea.',
      async demo(s) {
        const b = demoBoard(s);
        s.add(b.node);
        await s.wait(400);
        b.light(region('B'), 'blink');
        await s.wait(1200);
        b.light([4, 5, 6, 7]);
        await s.wait(800);
        for (const i of [4, 5]) { await s.tap(b.cells[i], () => b.x(i)); }
      }
    },
    {
      title: 'Truco de experto',
      text: 'Si dos columnas solo tienen dos colores, tacha esos colores fuera de ellas.',
      extra: 'También vale con filas, y con tres a la vez.',
      async demo(s) {
        const b = demoBoard(s, 'CCCB' + 'CCBB' + 'AAAD' + 'AADD');
        s.add(b.node);
        await s.wait(400);
        b.light([0, 1, 4, 5, 8, 9, 12, 13]);
        await s.wait(1500);
        b.light([2, 10], 'blink');
        await s.wait(600);
        for (const i of [2, 10]) { await s.tap(b.cells[i], () => b.x(i)); }
      }
    },
    {
      title: '¿Te atascas?',
      text: 'Tras un rato sin acertar aparece una pista. Solo una por partida.',
      extra: matchMedia('(pointer: fine)').matches ? 'Teclado: flechas, espacio para la X, Intro para destapar.' : '',
      async demo(s) {
        const b = demoBoard(s), hint = s.el('div', 'demo-chip', '💡 Ver una pista');
        hint.style.visibility = 'hidden';
        s.add(b.node, hint);
        await s.wait(700);
        hint.style.visibility = 'visible';
        hint.classList.add('pop-up');
        await s.wait(600);
        await s.tap(hint);
        hint.style.visibility = 'hidden';
        s.hide();
        b.light([4, 5, 6, 7], 'blink');
        b.x([4, 5, 6]);
      }
    }
  ]);
})();
