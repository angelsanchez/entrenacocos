/* Ranking como el de una recreativa: los tiempos viven solo en el servidor.
   En el dispositivo se recuerda únicamente quién está jugando (apodo y avatar). */
const Ranking = (() => {
  'use strict';

  const KEY = 'entrenacocos.player';
  const LEVELS = { easy: 'Fácil', medium: 'Media', hard: 'Difícil' };
  const GAMES = { boomdoku: 'Boomdoku', sudoku: 'Sudoku' };
  // Boomdoku cambió Media y Difícil de tamaño: tienen clasificación propia en el servidor.
  const API_LEVEL = { boomdoku: { medium: 'medium10', hard: 'hard12' } };
  const apiLevel = (game, level) => API_LEVEL[game]?.[level] || level;
  // La misma lista que en functions/api/scores.js
  const AVATARS = { '🦉': 'Búho', '🐍': 'Serpiente', '🦊': 'Zorro', '🐼': 'Panda', '🐸': 'Rana', '🐯': 'Tigre', '🦁': 'León', '🐨': 'Koala',
    '🐙': 'Pulpo', '🦄': 'Unicornio', '🐢': 'Tortuga', '🐧': 'Pingüino', '🐝': 'Abeja', '🦋': 'Mariposa', '🐬': 'Delfín', '🦖': 'Dinosaurio' };
  const NO_AVATAR = '🐾';

  const player = { name: '', avatar: '' };
  const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(player)); } catch (e) { /* sin almacenamiento */ } };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) {                                   // limpia lo que guardaban versiones anteriores
      player.name = saved.name || '';
      player.avatar = saved.avatar || '';
      remember();
    }
  } catch (e) { /* sin almacenamiento */ }

  const keyOf = name => String(name).normalize('NFC').toLocaleLowerCase('es');
  const isMe = name => Boolean(player.name) && keyOf(name) === keyOf(player.name);
  const time = ms => {
    const s = Math.floor(ms / 1000);
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };
  const note = (textContent, className = 'summary') => el('p', { className, textContent });

  async function api(query, options = {}) {
    const res = await fetch('/api/scores' + query, {
      ...options, headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout?.(8000)
    });
    if (!res.ok) throw Object.assign(new Error('api'), { status: res.status });
    return res.json();
  }
  const fetchBoard = (game, level) =>
    api(`?game=${game}&level=${apiLevel(game, level)}${player.name ? '&name=' + encodeURIComponent(player.name) : ''}`);

  /* ---------- Podio y tabla ---------- */
  function place(position, entry) {
    const mine = entry && isMe(entry.name);
    return el('li', { className: `place p${position}${entry ? '' : ' free'}${mine ? ' mine' : ''}` },
      el('span', { className: 'face', textContent: entry ? entry.avatar || NO_AVATAR : '?' }),
      el('b', { textContent: entry ? entry.name : 'Libre' }),
      el('time', { textContent: entry ? time(entry.timeMs) : '--:--' }),
      el('span', { className: 'step' }, el('em', { textContent: position })));
  }
  // en el DOM van 1-2-3 (orden de lectura); la hoja de estilos pone el 1.º en el centro
  const podium = (top = []) => el('ol', { className: 'podium' }, place(1, top[0]), place(2, top[1]), place(3, top[2]));

  const youLine = me => me && me.position > 3
    ? note(`Tú vas ${me.position}.º con ${time(me.timeMs)}`, 'you-line') : '';

  /* ---------- Cabecera con el jugador ---------- */
  function header() {
    for (const slot of document.querySelectorAll('.player-slot')) {
      if (!player.name) { slot.replaceChildren(); continue; }
      const chip = el('button', { type: 'button', className: 'player-chip', onclick: () => editProfile() },
        el('span', { className: 'face', textContent: player.avatar || NO_AVATAR }),
        el('b', { textContent: player.name }),
        el('i', { textContent: '✎' }));
      chip.setAttribute('aria-label', `Jugador ${player.name}. Cambiar apodo o avatar`);
      slot.replaceChildren(chip);
    }
  }

  /* ---------- Ventanas ---------- */
  // los juegos escuchan "ec:modal" para parar el cronómetro mientras hay una ventana abierta
  const tell = open => document.dispatchEvent(new CustomEvent('ec:modal', { detail: open }));
  function makeModal() {
    const node = el('dialog', { className: 'modal' });
    node.addEventListener('close', () => tell(false));
    document.body.append(node);
    return node;
  }
  function openModal(node) {
    if (node.open) return;
    node.showModal();
    tell(true);
  }

  /* ---------- Perfil ---------- */
  let profile;
  function editProfile({ title = 'Tu jugador', intro, cancel = 'Cancelar', onSave } = {}) {
    profile = profile || makeModal();
    const keys = Object.keys(AVATARS);
    let chosen = player.avatar || keys[Math.floor(Math.random() * keys.length)];
    const hero = el('div', { className: 'hero-face', textContent: chosen });
    const grid = el('div', { className: 'avatars' }, ...keys.map(key => {
      const b = el('button', { type: 'button', textContent: key, title: AVATARS[key] });
      b.setAttribute('aria-label', AVATARS[key]);
      b.setAttribute('aria-pressed', key === chosen);
      b.onclick = () => {
        chosen = key;
        hero.textContent = key;
        hero.classList.remove('jump'); void hero.offsetWidth; hero.classList.add('jump');
        for (const other of grid.children) other.setAttribute('aria-pressed', other === b);
      };
      return b;
    }));
    const input = el('input', { id: 'nickname', maxLength: 16, minLength: 2, required: true, placeholder: 'Escribe tu apodo',
      autocomplete: 'off', value: player.name });
    input.setAttribute('aria-label', 'Apodo');
    input.addEventListener('input', () => input.setCustomValidity(''));

    const form = el('form', {},
      input,
      el('button', { className: 'btn primary', textContent: '¡Listo!' }),
      el('button', { type: 'button', className: 'link', textContent: cancel, onclick: () => profile.close() }));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = input.value.normalize('NFC').trim().replace(/\s+/g, ' ');
      input.setCustomValidity(/^[\p{L}\p{N} _-]{2,16}$/u.test(name) ? '' : 'De 2 a 16 letras, números, espacios o guiones.');
      if (!input.reportValidity()) return;
      const sameName = isMe(name), newFace = chosen !== player.avatar;
      player.name = name; player.avatar = chosen; remember();
      header();
      profile.close();
      // mismo jugador con otro avatar: se actualiza en sus récords
      const update = sameName && newFace
        ? api('', { method: 'PUT', body: JSON.stringify({ name, avatar: chosen }) }).catch(() => {})
        : Promise.resolve();
      update.then(() => { for (const key in cache) delete cache[key]; refreshHome(); refreshWin(); });
      if (onSave) onSave();
    });

    profile.replaceChildren(
      el('h2', { textContent: title }),
      hero,
      note(intro || (player.name ? 'Si cambias de apodo, tus récords anteriores se quedan con el antiguo.' : 'Elige animal y apodo.')),
      grid,
      form);
    openModal(profile);
  }

  /* ---------- Portada: podio del nivel elegido ---------- */
  const cache = {};
  let home = null, homeTurn = 0;
  function drawHome(data) {
    const { box, game, level } = home;
    const signature = JSON.stringify([game, level, data, player.name]);
    if (box.dataset.shown === signature) return;       // sin cambios: no repetimos la animación
    box.dataset.shown = signature;
    box.replaceChildren(
      el('p', { className: 'podium-title', textContent: `🏆 Los mejores · ${LEVELS[level]}` }),
      podium(data.top),
      data.offline ? note('Sin conexión con el ranking', 'you-line')
        : data.loading ? note('Cargando…', 'you-line')
        : youLine(data.me),
      el('button', { type: 'button', className: 'link', textContent: 'Ver el top 20 ›', onclick: () => open(game, level) }));
  }
  async function refreshHome() {
    if (!home) return;
    const { game, level } = home, key = game + '.' + level, turn = ++homeTurn;
    drawHome(cache[key] || { loading: true });
    let data;
    try { data = cache[key] = await fetchBoard(game, level); }
    catch (e) { data = cache[key] || { offline: true }; }
    if (turn === homeTurn) drawHome(data);
  }
  function showHome(box, game, level) {
    home = { box, game, level };
    delete box.dataset.shown;
    header();
    refreshHome();
  }

  /* ---------- Victoria ---------- */
  let pending = null;                  // partida ganada que aún no está en el servidor (solo en memoria)
  let saved = null;                    // última partida guardada, por si cambia el avatar en esa pantalla
  async function refreshWin() {
    const job = saved;
    if (!job) return;
    try {
      const { top } = await fetchBoard(job.game, job.level);
      if (saved === job) job.box.querySelector('.podium')?.replaceWith(podium(top));
    } catch (e) { /* se queda como estaba */ }
  }
  async function send() {
    const job = pending;
    if (!job || !player.name) return;
    const { box, badge, game, level, timeMs } = job;
    box.replaceChildren(note('Guardando tu tiempo…'));
    try {
      const res = await api('', { method: 'POST', body: JSON.stringify({
        game, level: apiLevel(game, level), name: player.name, avatar: player.avatar, timeMs
      }) });
      if (pending !== job) return;
      pending = null;
      saved = job;
      delete cache[game + '.' + level];
      const position = res.me?.position;
      const praise = !res.improved ? '' : position === 1 ? '👑 ¡NUEVO RÉCORD!'
        : position <= 3 ? '🏅 ¡Entras en el podio!' : res.previousMs ? '⭐ ¡Mejoras tu marca!' : '';
      badge.textContent = praise;
      badge.hidden = !praise;
      box.replaceChildren(
        podium(res.top),
        res.improved ? youLine(res.me) : note(`Tu mejor marca sigue siendo ${time(res.previousMs)}`, 'you-line'),
        el('button', { type: 'button', className: 'link', textContent: 'Ver el top 20 ›', onclick: () => open(game, level) }));
      if (praise) UI.burst(badge, undefined, 26, 120);
    } catch (error) {
      if (pending !== job) return;
      if (error.status === 400) { pending = null; box.replaceChildren(note('El ranking no ha aceptado este tiempo.')); return; }
      box.replaceChildren(
        note('No se pudo guardar tu tiempo. Revisa la conexión.'),
        el('button', { type: 'button', className: 'chip', textContent: 'Reintentar', onclick: send }));
    }
  }
  function ask() {
    editProfile({ title: '¡Guarda tu marca!', intro: 'Elige animal y apodo para salir en el ranking.', cancel: 'Ahora no', onSave: send });
  }
  /* Al ganar: si ya hay jugador se guarda solo; si no, se le pide en una ventana. */
  function win({ box, badge, game, level, timeMs }) {
    const job = pending = { box, badge, game, level, timeMs };
    saved = null;
    badge.hidden = true;
    header();
    if (player.name) { send(); return; }
    box.replaceChildren(el('button', { type: 'button', className: 'chip save', textContent: '🏆 Guardar mi marca', onclick: ask }));
    setTimeout(() => { if (pending === job && !player.name) ask(); }, 1300);
  }
  const leave = () => { pending = saved = null; };

  /* ---------- Clasificación completa ---------- */
  let board, tabs, body, current, turn = 0;
  async function load(level) {
    const mine = ++turn;
    current.level = level;
    for (const b of tabs.children) b.setAttribute('aria-pressed', b.dataset.level === level);
    body.replaceChildren(note('Cargando…'));
    let parts;
    try {
      const { top, me } = await fetchBoard(current.game, level);
      const row = (position, entry) => el('li', { className: isMe(entry.name) ? 'mine' : '' },
        el('span', { textContent: position }), el('i', { textContent: entry.avatar || NO_AVATAR }),
        el('b', { textContent: entry.name }), el('time', { textContent: time(entry.timeMs) }));
      const rest = top.slice(3).map((entry, i) => row(i + 4, entry));
      if (me && me.position > top.length) rest.push(row(me.position, me));
      rest.forEach((li, i) => li.style.setProperty('--i', i));
      parts = [podium(top), el('ol', { className: 'rank-list' }, ...rest)];
      if (!top.length) parts.push(note('Todavía no hay marcas. ¡Estrena el podio!'));
    } catch (e) { parts = [note('No se puede cargar el ranking. Revisa la conexión.')]; }
    if (mine === turn) body.replaceChildren(...parts);
  }
  function open(game, level) {
    if (!board) {
      board = makeModal();
      tabs = el('div', { className: 'rank-tabs' }, ...Object.entries(LEVELS).map(([key, label]) => {
        const b = el('button', { type: 'button', className: 'chip', textContent: label, onclick: () => load(key) });
        b.dataset.level = key;
        return b;
      }));
      body = el('div', { className: 'rank-body' });
      board.append(el('h2'), tabs, body,
        el('button', { type: 'button', className: 'btn', textContent: 'Cerrar', onclick: () => board.close() }));
    }
    current = { game, level };
    board.querySelector('h2').textContent = 'Top 20 · ' + GAMES[game];
    openModal(board);
    load(level);
  }

  window.addEventListener('online', () => { send(); refreshHome(); });
  header();
  return { home: showHome, win, leave, open, header };
})();
