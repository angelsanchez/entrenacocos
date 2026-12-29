/* Boomdoku · estado, pantallas, gestos y efectos */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const COLORS = ['#ff9aa8', '#ffd166', '#8fd6ff', '#a8e6a1', '#c9b0ff', '#ffb27a', '#7fe3d0', '#f6a6e8', '#d5df7a', '#cfd3e6', '#7d9bff', '#c8a27c'];
  const NAMES = { easy: 'Fácil', medium: 'Media', hard: 'Difícil' };
  const LIVES = 3, DOUBLE_TAP = 320, KEY = 'boomdoku.v1';
  const EMPTY = 0, MARK = 1, WRONG = 2, MINE = 3;
  const HINT_AFTER = { easy: 45, medium: 60, hard: 60 };   // segundos sin acertar para ofrecer la pista
  const engine = createBoomdokuEngine();

  /* ---------- Persistencia local ---------- */
  const store = { level: 'easy', sound: true, haptics: true, game: null, boards: 1 };
  try { Object.assign(store, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* sin almacenamiento */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* ignorar */ } };

  delete store.best;                 // los tiempos solo se guardan en el servidor
  /* Media y Difícil cambiaron de tamaño: las partidas a medias anteriores ya no sirven. */
  if (store.boards !== 2) {
    if (store.game && store.game.level !== 'easy') store.game = null;
    store.boards = 2;
  }
  save();

  const { ctx, sfx, buzz, fmt, confetti } = createFx(store);

  /* ---------- Suministro de tableros ----------
     Fácil se genera al momento. Media y Difícil salen del banco (boards.js),
     variado con giros, espejos y colores al azar. */
  function fromBank(level) {
    const list = BOOMDOKU_BANK[level];
    const [regions, solution] = list[Math.floor(Math.random() * list.length)].split('|');
    const n = solution.length, t = Math.floor(Math.random() * 8);
    const colors = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [colors[i], colors[j]] = [colors[j], colors[i]]; }
    const move = (r, c) => {
      if (t & 1) c = n - 1 - c;
      if (t & 2) r = n - 1 - r;
      return t & 4 ? [c, r] : [r, c];
    };
    const reg = [], sol = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const [a, b] = move(r, c);
      reg[a * n + b] = colors[parseInt(regions[r * n + c], 36)];
      if (parseInt(solution[r], 36) === c) sol[a] = b;
    }
    return { level, n, regions: reg, solution: sol };
  }
  const takeBoard = level => BOOMDOKU_BANK[level] ? fromBank(level) : engine.generate(level);

  /* ---------- Estado de partida ---------- */
  let G = null, cells = [], clock = null, since = 0, busy = false, focusIdx = 0;

  const elapsed = () => G.elapsed + (since ? Date.now() - since : 0);
  function startClock() {
    stopClock();
    since = Date.now();
    clock = setInterval(() => { $('timer').textContent = fmt(elapsed()); updateHint(); }, 250);
  }
  function stopClock() {
    if (G && since) G.elapsed += Date.now() - since;
    since = 0;
    clearInterval(clock);
  }
  const persist = () => {
    if (!G || G.over) store.game = null;
    else store.game = { ...G, elapsed: elapsed() };
    save();
  };

  function show(id) {
    document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== id; });
    window.scrollTo(0, 0);
  }

  function goHome() {
    if (G && !G.over) { stopClock(); persist(); }
    drag = null;
    Ranking.leave();
    $('resume').hidden = !store.game;
    if (store.game) $('resume').textContent = `Continuar ${NAMES[store.game.level]} · ${fmt(store.game.elapsed)}`;
    selectLevel(store.level);
    show('home');
  }

  function selectLevel(level) {
    store.level = level; save();
    document.querySelectorAll('.levels button').forEach(b => b.setAttribute('aria-checked', b.dataset.level === level));
    Ranking.home($('records'), 'boomdoku', level);
  }

  function newGame(level) {
    const b = takeBoard(level);
    open({ level, n: b.n, regions: b.regions, solution: b.solution, cells: new Array(b.n * b.n).fill(EMPTY), lives: LIVES, elapsed: 0, over: false, lastFound: 0, hintUsed: false });
  }

  function open(game) {
    G = game; busy = false; drag = null; lastTap = null; focusIdx = 0; combo = 0;
    Ranking.leave();
    $('level-name').textContent = `${NAMES[G.level]} · ${G.n} × ${G.n}`;
    $('game').classList.remove('shake');
    $('game').classList.toggle('big', G.n >= 10);
    buildBoard(); renderLives(); renderMines(); dealBoard();
    $('clue-text').hidden = true;
    resetRestart();
    show('game');
    $('timer').textContent = fmt(G.elapsed);
    startClock();
    updateHint();
    persist();
  }

  /* ---------- Dibujo ---------- */
  function borderPath(n, reg) {
    let d = `M0 0H${n}V${n}H0Z`;
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n;
      if (c < n - 1 && reg[i] !== reg[i + 1]) d += `M${c + 1} ${r}v1`;
      if (r < n - 1 && reg[i] !== reg[i + n]) d += `M${c} ${r + 1}h1`;
    }
    return d;
  }

  function buildBoard() {
    const board = $('board'), n = G.n;
    board.style.gridTemplateColumns = board.style.gridTemplateRows = `repeat(${n}, 1fr)`;
    board.innerHTML = '';
    cells = G.cells.map((_, i) => {
      const el = document.createElement('button');
      el.className = 'cell';
      el.style.background = COLORS[G.regions[i]];
      el.tabIndex = i === 0 ? 0 : -1;
      el.setAttribute('role', 'gridcell');
      board.appendChild(el);
      return el;
    });
    board.insertAdjacentHTML('beforeend',
      `<svg class="borders" viewBox="0 0 ${n} ${n}" preserveAspectRatio="none" aria-hidden="true"><path d="${borderPath(n, G.regions)}"/></svg>`);
    cells.forEach((_, i) => paint(i, false));
  }

  /* Las casillas entran en cascada */
  let dealTimer = 0, combo = 0;
  function dealBoard() {
    const board = $('board');
    cells.forEach((el, i) => el.style.setProperty('--d', Math.floor(i / G.n) + i % G.n));
    board.classList.add('intro');
    clearTimeout(dealTimer);
    dealTimer = setTimeout(() => board.classList.remove('intro'), 1100);
  }
  /* La región de la mina encontrada se ilumina como una ola */
  function celebrate(mine) {
    const r = Math.floor(mine / G.n), c = mine % G.n;
    cells.forEach((el, i) => {
      el.classList.remove('glow');
      if (G.regions[i] !== G.regions[mine]) return;
      el.style.setProperty('--d', Math.abs(Math.floor(i / G.n) - r) + Math.abs(i % G.n - c));
      void el.offsetWidth; el.classList.add('glow');
    });
  }

  function paint(i, animate) {
    const v = G.cells[i], el = cells[i];
    if (v === EMPTY) el.innerHTML = '';
    else if (v === MINE) el.innerHTML = '<svg class="bomb"><use href="#i-bomb"/></svg>';
    else el.innerHTML = `<svg class="x${v === WRONG ? ' wrong' : ''}${animate ? ' anim' : ''}" viewBox="0 0 100 100">` +
      '<line x1="20" y1="20" x2="80" y2="80" pathLength="100"/><line x1="80" y1="20" x2="20" y2="80" pathLength="100"/></svg>';
    const state = ['sin marcar', 'descartada', 'error, sin mina', 'mina encontrada'][v];
    el.setAttribute('aria-label', `Fila ${Math.floor(i / G.n) + 1}, columna ${i % G.n + 1}, región ${G.regions[i] + 1}: ${state}`);
  }

  const heart = cls => `<svg class="${cls}" viewBox="0 0 24 24"><use href="#i-heart"/></svg>`;
  function renderLives(losing) {
    $('lives').classList.toggle('last', G.lives === 1);
    let html = '';
    for (let i = 0; i < LIVES; i++) html += heart(i < G.lives ? '' : (losing && i === G.lives ? 'losing' : 'gone'));
    $('lives').innerHTML = html;
    $('lives').setAttribute('aria-label', `Vidas: ${G.lives} de ${LIVES}`);
    if (losing) {
      const el = $('lives').children[G.lives];
      el.addEventListener('animationend', () => el.setAttribute('class', 'gone'), { once: true });
    }
  }

  const foundRegions = () => new Set(G.cells.map((v, i) => v === MINE ? G.regions[i] : -1).filter(g => g >= 0));
  function renderMines() {
    const found = foundRegions(), box = $('mines');
    if (box.childElementCount !== G.n || !found.size) {
      box.innerHTML = Array.from({ length: G.n }, (_, g) =>
        `<span style="background:${COLORS[g]}"><svg viewBox="0 0 100 100"><use href="#i-bomb"/></svg></span>`).join('');
    }
    [...box.children].forEach((el, g) => el.classList.toggle('on', found.has(g)));
    box.setAttribute('aria-label', `Minas encontradas: ${found.size} de ${G.n}`);
  }

  /* ---------- Jugadas ---------- */
  const locked = i => G.cells[i] === WRONG || G.cells[i] === MINE;

  function setMark(i, value) {
    if (locked(i) || G.cells[i] === value) return false;
    G.cells[i] = value;
    paint(i, value === MARK);
    if (value === MARK) sfx.mark();
    return true;
  }

  function reveal(i) {
    if (busy || G.over || locked(i)) return;
    const r = Math.floor(i / G.n);
    if (G.solution[r] === i % G.n) {
      G.cells[i] = MINE;
      paint(i); renderMines(); sfx.found(); buzz(30);
      combo++;
      celebrate(i);
      UI.burst(cells[i], [COLORS[G.regions[i]], '#fff', '#ffd23f']);
      UI.pop(cells[i], combo > 1 ? `¡Combo x${combo}!` : ['¡Bien!', '¡Boom!', '¡Ahí está!'][Math.floor(Math.random() * 3)], combo > 1 ? 'combo' : '');
      G.lastFound = elapsed();
      $('clue-text').hidden = true;
      updateHint();
      const count = foundRegions().size;
      $('live').textContent = `Mina encontrada. Quedan ${G.n - count}.`;
      if (count === G.n) finish(true);
    } else {
      G.cells[i] = WRONG;
      G.lives--;
      combo = 0;
      UI.pop(cells[i], '¡Ups!', 'bad');
      paint(i, true); renderLives(true); sfx.boom(); buzz([80, 40, 160]);
      for (const [el, cls] of [[$('game'), 'shake'], [cells[i], 'flash']]) {
        el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
      }
      $('live').textContent = `No había mina. Te quedan ${G.lives} vidas.`;
      if (!G.lives) finish(false);
    }
    persist();
  }

  /* ---------- Pista: una por partida, tras un rato sin acertar ---------- */
  function updateHint() {
    if (!G) return;
    const ready = !G.over && !G.hintUsed && elapsed() - (G.lastFound || 0) >= HINT_AFTER[G.level] * 1000;
    $('clue').hidden = !ready;
    $('how').hidden = ready || !$('clue-text').hidden;
  }

  function spotlight(group) {
    cells.forEach((el, i) => {
      el.classList.remove('spot');
      if (group.includes(i)) { void el.offsetWidth; el.classList.add('spot'); }
    });
  }

  function useHint() {
    if (busy || G.over || G.hintUsed) return;
    const n = G.n, found = G.cells.map((v, i) => v === MINE ? i : -1).filter(i => i >= 0);
    // las minas pendientes, empezando por la siguiente que se puede deducir
    const { order } = engine.solve(n, G.regions, engine.LEVELS[G.level], found);
    const pending = G.solution.map((c, r) => r * n + c).filter(i => !found.includes(i) && !order.includes(i));
    const all = [...G.cells.keys()];
    let fallback = null;
    for (const mine of [...order, ...pending]) {
      const color = all.filter(i => G.regions[i] === G.regions[mine]);
      const row = all.filter(i => Math.floor(i / n) === Math.floor(mine / n));
      const free = group => group.filter(i => i !== mine && G.cells[i] === EMPTY);
      const useRow = free(row).length > free(color).length;
      const group = useRow ? row : color, discard = free(group);
      const mistake = G.cells[mine] === MARK;          // el jugador había tachado la mina
      if (!discard.length && !mistake) { fallback = fallback || color; continue; }
      if (mistake) { G.cells[mine] = EMPTY; paint(mine); }
      discard.forEach(i => { G.cells[i] = MARK; paint(i, true); });
      G.hintUsed = true;
      showClue((mistake ? 'Habías tachado una mina y la he destachado. ' : '') +
        `En ${useRow ? 'la fila' : 'el color'} que parpadea solo queda una casilla: ahí hay una mina.`);
      spotlight(group);
      sfx.found(); buzz(30);
      persist();
      return;
    }
    // nada que descartar: señalamos la casilla ya evidente sin gastar la pista
    if (fallback) { showClue('Mira el color que parpadea: solo le queda una casilla libre.'); spotlight(fallback); }
  }
  function showClue(text) {
    $('clue-text').textContent = text;
    $('clue-text').hidden = false;
    $('live').textContent = text;
    updateHint();
  }

  function miniBoard() {
    const n = G.n;
    let s = `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="Solución del tablero">`;
    G.regions.forEach((g, i) => {
      const r = Math.floor(i / n), c = i % n;
      s += `<rect x="${c}" y="${r}" width="1.02" height="1.02" fill="${COLORS[g]}"/>`;
      if (G.solution[r] === c) s += `<use href="#i-bomb" x="${c + 0.08}" y="${r + 0.08}" width=".84" height=".84" opacity="${G.cells[i] === MINE ? 1 : 0.35}"/>`;
    });
    return s + `<path d="${borderPath(n, G.regions)}" fill="none" stroke="#161932" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`;
  }

  function finish(won) {
    stopClock();
    G.over = true; busy = true; drag = null;
    const time = G.elapsed, game = G;
    persist();
    setTimeout(() => {
      if (G !== game || $('game').hidden) return;   // el jugador ya salió
      const errors = LIVES - G.lives;
      if (won) {
        $('win-summary').textContent = `${NAMES[G.level]} · ${errors === 0 ? 'sin errores' : errors === 1 ? '1 error' : errors + ' errores'}${G.hintUsed ? ' · con pista' : ''}`;
        $('win-board').innerHTML = miniBoard();
        const stars = Math.max(1, 3 - errors);
        [...$('win-stars').children].forEach((el, i) => { el.className = i < stars ? 'on' : ''; el.style.setProperty('--i', i); });
        $('win-stars').setAttribute('aria-label', `${stars} de 3 estrellas`);
        confetti($('confetti'), COLORS); sfx.win(); show('win');
        UI.countUp($('win-time'), time, fmt);
        Ranking.win({ box: $('win-rank'), badge: $('record'), game: 'boomdoku', level: G.level, timeMs: time });
      } else {
        $('lose-summary').textContent = `Encontraste ${foundRegions().size} de ${G.n} minas en ${fmt(time)} · ${NAMES[G.level]}`;
        $('lose-board').innerHTML = miniBoard();
        sfx.lose(); show('lose');
      }
    }, won ? 800 : 1100);
  }

  /* ---------- Gestos: toque, arrastre y doble toque ---------- */
  let drag = null, lastTap = null;
  const board = $('board');

  function cellAt(x, y) {
    const box = board.getBoundingClientRect();
    const c = Math.floor((x - box.left) / box.width * G.n), r = Math.floor((y - box.top) / box.height * G.n);
    return r >= 0 && c >= 0 && r < G.n && c < G.n ? r * G.n + c : -1;
  }
  board.addEventListener('pointerdown', e => {
    if (drag || busy || e.button > 0) return;
    const i = cellAt(e.clientX, e.clientY);
    if (i < 0) return;
    e.preventDefault();
    try { board.setPointerCapture(e.pointerId); } catch (err) { /* puntero sintético */ }
    ctx();
    drag = { id: e.pointerId, start: i, x: e.clientX, y: e.clientY, moved: false, mode: G.cells[i] === MARK ? EMPTY : MARK };
  });
  board.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    // interpolamos para no saltarnos casillas en arrastres rápidos
    const step = board.getBoundingClientRect().width / G.n / 4;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    const parts = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step));
    for (let k = 1; k <= parts; k++) {
      const i = cellAt(drag.x + dx * k / parts, drag.y + dy * k / parts);
      if (i < 0 || (!drag.moved && i === drag.start)) continue;
      if (!drag.moved) { drag.moved = true; lastTap = null; setMark(drag.start, drag.mode); }
      setMark(i, drag.mode);
    }
    drag.x = e.clientX; drag.y = e.clientY;
  });
  function release(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { start, moved } = drag;
    drag = null;
    if (e.type === 'pointerup' && !moved) tap(start);
    persist();
  }
  board.addEventListener('pointerup', release);
  board.addEventListener('pointercancel', release);
  board.addEventListener('contextmenu', e => e.preventDefault());

  function tap(i) {
    const now = performance.now();
    if (lastTap && lastTap.i === i && now - lastTap.t < DOUBLE_TAP) {
      setMark(i, lastTap.before);      // el primer toque del doble toque no cuenta
      lastTap = null;
      reveal(i);
      return;
    }
    lastTap = { i, t: now, before: G.cells[i] };
    setMark(i, G.cells[i] === MARK ? EMPTY : MARK);
  }

  board.addEventListener('keydown', e => {
    const n = G.n, step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n, ArrowDown: n }[e.key];
    if (step) {
      const next = focusIdx + step;
      if (next >= 0 && next < n * n && (Math.abs(step) === n || Math.floor(next / n) === Math.floor(focusIdx / n))) {
        cells[focusIdx].tabIndex = -1; focusIdx = next; cells[next].tabIndex = 0; cells[next].focus();
      }
    } else if (e.key === ' ' && !busy) { setMark(focusIdx, G.cells[focusIdx] === MARK ? EMPTY : MARK); persist(); }
    else if (e.key === 'Enter') reveal(focusIdx);
    else return;
    e.preventDefault();
  });
  board.addEventListener('keyup', e => { if (e.key === ' ') e.preventDefault(); });

  /* ---------- Controles ---------- */
  let restartTimer = 0;
  function resetRestart() {
    clearTimeout(restartTimer);
    $('restart').classList.remove('confirm');
    $('restart').textContent = 'Nuevo';
  }
  $('restart').addEventListener('click', () => {
    const untouched = G.cells.every(v => v === EMPTY);
    if (untouched || $('restart').classList.contains('confirm')) { G.over = true; stopClock(); newGame(G.level); return; }
    $('restart').classList.add('confirm');
    $('restart').textContent = '¿Seguro?';
    restartTimer = setTimeout(resetRestart, 2500);
  });
  $('exit').addEventListener('click', goHome);
  $('clue').addEventListener('click', useHint);
  document.querySelectorAll('[data-home]').forEach(b => b.addEventListener('click', goHome));
  document.querySelectorAll('[data-again]').forEach(b => b.addEventListener('click', () => newGame(G.level)));
  document.querySelectorAll('.levels button').forEach(b => b.addEventListener('click', () => selectLevel(b.dataset.level)));
  $('play').addEventListener('click', () => { ctx(); newGame(store.level); });
  $('resume').addEventListener('click', () => { ctx(); if (store.game) open({ ...store.game, cells: store.game.cells.slice() }); });
  for (const key of ['sound', 'haptics']) {
    const b = $('set-' + key);
    b.setAttribute('aria-pressed', store[key]);
    b.addEventListener('click', () => {
      store[key] = !store[key]; save();
      b.setAttribute('aria-pressed', store[key]);
      if (store[key]) key === 'sound' ? sfx.found() : buzz(40);
    });
  }
  if (!navigator.vibrate) $('set-haptics').hidden = true;   // p. ej. Safari en iOS

  // con una ventana abierta (perfil o ranking) el cronómetro se detiene
  document.addEventListener('ec:modal', e => {
    if (!G || G.over || $('game').hidden) return;
    if (e.detail) { drag = null; stopClock(); persist(); } else startClock();
  });
  document.addEventListener('visibilitychange', () => {
    if (!G || G.over || $('game').hidden) return;
    if (document.hidden) { stopClock(); persist(); } else if (!document.querySelector('dialog[open]')) startClock();
  });
  window.addEventListener('pagehide', () => { if (G && !G.over && !$('game').hidden) persist(); });

  goHome();
})();
