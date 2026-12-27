/* Sudoku · estado, pantallas y entrada */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const COLORS = ['#ff9aa8', '#ffd166', '#8fd6ff', '#a8e6a1', '#c9b0ff', '#ffb27a', '#7fe3d0', '#f6a6e8', '#d5df7a'];
  const NAMES = { easy: 'Fácil', medium: 'Media', hard: 'Difícil' };
  const LIVES = 3, KEY = 'sudoku.v1';
  const engine = createSudokuEngine();
  const boxOf = i => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
  const peers = (a, b) => Math.floor(a / 9) === Math.floor(b / 9) || a % 9 === b % 9 || boxOf(a) === boxOf(b);

  const store = { level: 'easy', best: {}, sound: true, haptics: true, game: null };
  try { Object.assign(store, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* sin almacenamiento */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* ignorar */ } };
  const { ctx, sfx, buzz, fmt, confetti } = createFx(store);

  let G = null, cells = [], clock = null, since = 0, selected = 0, noteMode = false;
  let wrong = null, wrongTimer = 0, busy = false;

  /* ---------- Cronómetro y guardado ---------- */
  const elapsed = () => G.elapsed + (since ? Date.now() - since : 0);
  function startClock() {
    stopClock();
    since = Date.now();
    clock = setInterval(() => { $('timer').textContent = fmt(elapsed()); }, 250);
  }
  function stopClock() {
    if (G && since) G.elapsed += Date.now() - since;
    since = 0;
    clearInterval(clock);
  }
  function persist() {
    store.game = !G || G.over ? null : { ...G, elapsed: elapsed() };
    save();
  }

  /* ---------- Pantallas ---------- */
  function show(id) {
    document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== id; });
    window.scrollTo(0, 0);
  }
  function selectLevel(level) {
    store.level = level; save();
    document.querySelectorAll('.levels button').forEach(b => b.setAttribute('aria-checked', b.dataset.level === level));
    $('home-best').textContent = store.best[level] ? `Mejor tiempo: ${fmt(store.best[level])}` : 'Aún sin récord en este nivel';
  }
  function goHome() {
    if (G && !G.over) { stopClock(); persist(); }
    $('resume').hidden = !store.game;
    if (store.game) $('resume').textContent = `Continuar ${NAMES[store.game.level]} · ${fmt(store.game.elapsed)}`;
    selectLevel(store.level);
    show('home');
  }
  function newGame(level) {
    const b = engine.generate(level);
    open({ level, puzzle: b.puzzle, solution: b.solution, values: b.puzzle.slice(), notes: new Array(81).fill(0), lives: LIVES, elapsed: 0, over: false });
  }
  function open(game) {
    G = game; busy = false; wrong = null; clearTimeout(wrongTimer);
    selected = G.values.indexOf(0);
    setNoteMode(false); resetRestart();
    $('level-name').textContent = NAMES[G.level];
    $('game').classList.remove('shake');
    renderLives(); render();
    show('game');
    $('timer').textContent = fmt(G.elapsed);
    startClock(); persist();
  }

  /* ---------- Dibujo ---------- */
  function buildBoard() {
    cells = Array.from({ length: 81 }, (_, i) => {
      const el = document.createElement('button');
      el.style.background = COLORS[boxOf(i)];
      el.setAttribute('role', 'gridcell');
      el.addEventListener('click', () => { ctx(); select(i); });
      $('board').appendChild(el);
      return el;
    });
    let d = 'M0 0H9V9H0Z';
    for (const k of [3, 6]) d += `M${k} 0V9M0 ${k}H9`;
    $('board').insertAdjacentHTML('beforeend', `<svg class="borders" viewBox="0 0 9 9" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`);
    $('pad').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(v => `<button data-v="${v}">${v}<small></small></button>`).join('');
  }

  const notesHtml = m => '<span class="notes">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(v => `<i style="font-style:normal">${m & (1 << (v - 1)) ? v : ''}</i>`).join('') + '</span>';

  function render(popped) {
    const value = G.values[selected];
    cells.forEach((el, i) => {
      const bad = wrong && wrong.i === i, v = bad ? wrong.v : G.values[i];
      el.className = 'cell' + (G.puzzle[i] ? ' given' : '') +
        (i === selected ? ' selected' : value && G.values[i] === value ? ' same' : peers(i, selected) ? ' peer' : '') +
        (bad ? ' error flash' : '') + (i === popped ? ' placed' : '');
      el.tabIndex = i === selected ? 0 : -1;
      el.innerHTML = v ? `<span>${v}</span>` : G.notes[i] ? notesHtml(G.notes[i]) : '';
      const notes = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(n => G.notes[i] & (1 << (n - 1)));
      el.setAttribute('aria-label', `Fila ${Math.floor(i / 9) + 1}, columna ${i % 9 + 1}: ${G.values[i] || (notes.length ? 'notas ' + notes.join(' ') : 'vacía')}`);
    });
    [...$('pad').children].forEach((b, k) => {
      const left = 9 - G.values.filter(v => v === k + 1).length;
      b.disabled = !left;
      b.querySelector('small').textContent = left;
      b.setAttribute('aria-label', `Número ${k + 1}, quedan ${left}`);
    });
  }

  const heart = cls => `<svg class="${cls}" viewBox="0 0 24 24"><use href="#i-heart"/></svg>`;
  function renderLives(losing) {
    let html = '';
    for (let i = 0; i < LIVES; i++) html += heart(i < G.lives ? '' : (losing && i === G.lives ? 'losing' : 'gone'));
    $('lives').innerHTML = html;
    $('lives').setAttribute('aria-label', `Vidas: ${G.lives} de ${LIVES}`);
    if (losing) {
      const el = $('lives').children[G.lives];
      el.addEventListener('animationend', () => el.setAttribute('class', 'gone'), { once: true });
    }
  }

  /* ---------- Jugadas ---------- */
  function select(i) { if (!busy) { selected = i; render(); } }
  function setNoteMode(on) { noteMode = on; $('notes').setAttribute('aria-pressed', on); }

  function enter(v) {
    if (busy || G.over || G.values[selected]) return;
    const i = selected;
    if (noteMode) {
      G.notes[i] ^= 1 << (v - 1);
      sfx.mark(); render(); persist();
      return;
    }
    if (G.solution[i] === v) {
      G.values[i] = v; G.notes[i] = 0; wrong = null;
      sfx.found(); buzz(30); render(i);
      if (G.values.every(Boolean)) finish(true);
    } else {
      G.lives--;
      wrong = { i, v };
      clearTimeout(wrongTimer);
      wrongTimer = setTimeout(() => { wrong = null; if (!G.over) render(); }, 900);
      sfx.boom(); buzz([80, 40, 160]); renderLives(true); render();
      const el = $('game'); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      $('live').textContent = `El ${v} no va ahí. Te quedan ${G.lives} vidas.`;
      if (!G.lives) finish(false);
    }
    persist();
  }
  function erase() {
    if (busy || !G.notes[selected]) return;
    G.notes[selected] = 0; render(); persist();
  }

  function miniBoard() {
    let s = '<svg viewBox="0 0 9 9" role="img" aria-label="Solución del tablero">';
    G.solution.forEach((v, i) => {
      const r = Math.floor(i / 9), c = i % 9;
      s += `<rect x="${c}" y="${r}" width="1.02" height="1.02" fill="${COLORS[boxOf(i)]}"/>` +
        `<text x="${c + 0.5}" y="${r + 0.77}" font-size=".75" font-weight="800" text-anchor="middle" fill="#161932" opacity="${G.values[i] ? 1 : 0.35}">${v}</text>`;
    });
    return s + '<path d="M3 0V9M6 0V9M0 3H9M0 6H9" stroke="#161932" stroke-width=".07"/></svg>';
  }

  function finish(won) {
    stopClock();
    G.over = true; busy = true;
    const game = G, time = G.elapsed, previous = store.best[G.level];
    const record = won && (!previous || time < previous);
    if (record) store.best[G.level] = time;
    persist();
    setTimeout(() => {
      if (G !== game || $('game').hidden) return;
      const errors = LIVES - G.lives;
      if (won) {
        $('win-time').textContent = fmt(time);
        $('record').hidden = !record;
        $('win-summary').textContent = `${NAMES[G.level]} · ${errors === 0 ? 'sin errores' : errors === 1 ? '1 error' : errors + ' errores'}` +
          (!record && previous ? ` · récord ${fmt(previous)}` : '');
        $('win-board').innerHTML = miniBoard();
        confetti($('confetti'), COLORS); sfx.win(); show('win');
        Ranking.submit($('win-rank'), 'sudoku', G.level, time);
      } else {
        const todo = G.puzzle.filter(v => !v).length, done = G.values.filter(Boolean).length - (81 - todo);
        $('lose-summary').textContent = `Rellenaste ${done} de ${todo} casillas en ${fmt(time)} · ${NAMES[G.level]}`;
        $('lose-board').innerHTML = miniBoard();
        sfx.lose(); show('lose');
      }
    }, won ? 800 : 1100);
  }

  /* ---------- Controles ---------- */
  let restartTimer = 0;
  function resetRestart() {
    clearTimeout(restartTimer);
    $('restart').classList.remove('confirm');
    $('restart').textContent = 'Nuevo';
  }
  $('restart').addEventListener('click', () => {
    const untouched = G.values.join() === G.puzzle.join() && !G.notes.some(Boolean) && G.lives === LIVES;
    if (untouched || $('restart').classList.contains('confirm')) { G.over = true; stopClock(); newGame(G.level); return; }
    $('restart').classList.add('confirm');
    $('restart').textContent = '¿Seguro?';
    restartTimer = setTimeout(resetRestart, 2500);
  });
  buildBoard();
  $('pad').addEventListener('click', e => { const b = e.target.closest('button'); if (b) enter(+b.dataset.v); });
  $('notes').addEventListener('click', () => setNoteMode(!noteMode));
  $('erase').addEventListener('click', erase);
  $('exit').addEventListener('click', goHome);
  $('ranking').addEventListener('click', () => Ranking.open('sudoku', store.level));
  document.querySelectorAll('[data-home]').forEach(b => b.addEventListener('click', goHome));
  document.querySelectorAll('[data-again]').forEach(b => b.addEventListener('click', () => newGame(G.level)));
  document.querySelectorAll('.levels button').forEach(b => b.addEventListener('click', () => selectLevel(b.dataset.level)));
  $('play').addEventListener('click', () => { ctx(); newGame(store.level); });
  $('resume').addEventListener('click', () => {
    ctx();
    if (store.game) open({ ...store.game, values: store.game.values.slice(), notes: store.game.notes.slice() });
  });
  for (const key of ['sound', 'haptics']) {
    const b = $('set-' + key);
    b.setAttribute('aria-pressed', store[key]);
    b.addEventListener('click', () => {
      store[key] = !store[key]; save();
      b.setAttribute('aria-pressed', store[key]);
      if (store[key]) key === 'sound' ? sfx.found() : buzz(40);
    });
  }
  if (!navigator.vibrate) $('set-haptics').hidden = true;

  document.addEventListener('keydown', e => {
    if ($('game').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 }[e.key];
    if (step) {
      const next = selected + step;
      if (next >= 0 && next < 81 && (Math.abs(step) === 9 || Math.floor(next / 9) === Math.floor(selected / 9))) { select(next); cells[selected].focus(); }
    } else if (/^[1-9]$/.test(e.key)) enter(+e.key);
    else if (e.key === 'n' || e.key === 'N') setNoteMode(!noteMode);
    else if (e.key === 'Backspace' || e.key === 'Delete') erase();
    else return;
    e.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (!G || G.over || $('game').hidden) return;
    if (document.hidden) { stopClock(); persist(); } else startClock();
  });
  window.addEventListener('pagehide', () => { if (G && !G.over && !$('game').hidden) persist(); });

  goHome();
})();
