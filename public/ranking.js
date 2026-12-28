/* Ranking global: perfil (apodo y avatar), récords de la portada, envío de tiempos y tabla. Si no hay conexión, el juego sigue igual. */
const Ranking = (() => {
  'use strict';

  const KEY = 'entrenacocos.player';
  const LEVELS = { easy: 'Fácil', medium: 'Media', hard: 'Difícil' };
  const GAMES = { boomdoku: 'Boomdoku', sudoku: 'Sudoku' };
  // Boomdoku cambió Media y Difícil de tamaño: tienen clasificación nueva en el servidor.
  const API_LEVEL = { boomdoku: { medium: 'medium10', hard: 'hard12' } };
  const apiLevel = (game, level) => API_LEVEL[game]?.[level] || level;
  // La misma lista que en functions/api/scores.js
  const AVATARS = { '🦉': 'Búho', '🐍': 'Serpiente', '🦊': 'Zorro', '🐼': 'Panda', '🐸': 'Rana', '🐯': 'Tigre', '🦁': 'León', '🐨': 'Koala',
    '🐙': 'Pulpo', '🦄': 'Unicornio', '🐢': 'Tortuga', '🐧': 'Pingüino', '🐝': 'Abeja', '🦋': 'Mariposa', '🐬': 'Delfín', '🦖': 'Dinosaurio' };
  const NO_AVATAR = '🐾';
  const data = { id: null, name: '', avatar: '', pending: {}, unsynced: false };
  try { Object.assign(data, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* sin almacenamiento */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignorar */ } };

  const uuid = () => crypto.randomUUID ? crypto.randomUUID() :
    '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  const time = ms => {
    const s = Math.floor(ms / 1000);
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };

  async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(data.id && { 'X-Player': data.id }) };
    const res = await fetch('/api/scores' + path, { ...options, headers, signal: AbortSignal.timeout?.(8000) });
    if (!res.ok) throw Object.assign(new Error('api'), { status: res.status });
    return res.json();
  }

  /* Envía un tiempo. Si falla por la red, queda pendiente para el próximo intento. */
  async function send(game, level, timeMs) {
    const key = game + '.' + level;
    const best = Math.min(timeMs, data.pending[key] ?? Infinity);
    data.pending[key] = best; save();
    try {
      const result = await api('', { method: 'POST', body: JSON.stringify({ game, level, playerId: data.id, name: data.name, avatar: data.avatar, timeMs: best }) });
      delete data.pending[key]; save();
      refreshHome();
      return result;
    } catch (error) {
      if (error.status === 400) { delete data.pending[key]; save(); }   // rechazado: no insistir
      throw error;
    }
  }
  async function syncProfile() {
    if (!data.unsynced || !data.id || !data.avatar) return;
    try { await api('', { method: 'PUT', body: JSON.stringify({ name: data.name, avatar: data.avatar }) }); data.unsynced = false; save(); refreshHome(); }
    catch (e) { if (e.status === 400) { data.unsynced = false; save(); } }
  }
  async function flush() {
    if (!data.name) return;
    await syncProfile();
    await Promise.allSettled(Object.entries(data.pending).map(([key, ms]) => send(...key.split('.'), ms)));
  }

  /* Formulario de apodo y avatar (pantalla de victoria y ventana de perfil) */
  function profileForm(intro, onSave) {
    const keys = Object.keys(AVATARS);
    let chosen = data.avatar || keys[Math.floor(Math.random() * keys.length)];
    const input = el('input', { maxLength: 16, minLength: 2, required: true, placeholder: 'Tu apodo', autocomplete: 'nickname', value: data.name });
    input.setAttribute('aria-label', 'Apodo');
    const grid = el('div', { className: 'avatars' }, ...keys.map(key => {
      const b = el('button', { type: 'button', textContent: key, title: AVATARS[key] });
      b.setAttribute('aria-label', AVATARS[key]);
      b.setAttribute('aria-pressed', key === chosen);
      b.onclick = () => {
        chosen = key;
        for (const other of grid.children) other.setAttribute('aria-pressed', other === b);
      };
      return b;
    }));
    const form = el('form', { className: 'nick' },
      el('p', { className: 'summary', textContent: intro }), grid,
      el('div', { className: 'nick-row' }, input, el('button', { className: 'chip', textContent: 'Guardar' })));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = input.value.trim().replace(/\s+/g, ' ');
      input.setCustomValidity(/^[\p{L}\p{N} _-]{2,16}$/u.test(name) ? '' : 'De 2 a 16 letras, números, espacios o guiones.');
      if (!input.reportValidity()) return;
      data.unsynced = Boolean(data.id);              // ya puede tener tiempos guardados
      data.name = name; data.avatar = chosen; data.id = data.id || uuid(); save();
      refreshHome();
      onSave();
    });
    input.addEventListener('input', () => input.setCustomValidity(''));
    return form;
  }

  let profile;
  function editProfile() {
    if (!profile) {
      profile = el('dialog', { className: 'rank-dialog' });
      document.body.append(profile);
    }
    profile.replaceChildren(el('h2', { textContent: 'Tu perfil' }),
      profileForm('Elige un animal y un apodo. Serán públicos en el ranking.', () => { profile.close(); flush(); }),
      el('div', { className: 'rank-foot' }, el('button', { className: 'chip', textContent: 'Cancelar', onclick: () => profile.close() })));
    profile.showModal();
  }

  /* Portada de cada juego: récord global y récord personal del nivel elegido */
  const records = {};                      // por juego y nivel: lo último que dijo el servidor
  let home = null;
  function recordRow(tag, cls, avatar, label, name, value) {
    const face = el('span', { className: 'face', textContent: avatar });
    face.setAttribute('aria-hidden', 'true');
    return el(tag, { className: 'record-row ' + cls }, face,
      el('span', { className: 'who' }, el('small', { textContent: label }), el('b', { textContent: name })),
      el('time', { textContent: value }));
  }
  function drawHome() {
    const { box, game, level, localMs } = home;
    const info = records[game + '.' + level];
    const top = info && info.top;
    const world = top
      ? recordRow('div', 'world' + (top.mine ? ' mine' : ''), top.avatar || NO_AVATAR, top.mine ? 'Récord global · ¡es tuyo!' : 'Récord global', top.name, time(top.timeMs))
      : recordRow('div', 'world', '🏆', 'Récord global',
          !info ? 'Cargando…' : info.offline ? 'Sin conexión' : 'Nadie todavía', '—');
    const best = Math.min(localMs || Infinity, info?.me?.timeMs || Infinity);
    const mine = recordRow('button', 'personal', data.avatar || NO_AVATAR,
      data.avatar ? 'Tu récord · cambiar avatar ✎' : 'Tu récord · elige tu avatar ✎',
      data.name || 'Tú', best === Infinity ? '—' : time(best));
    mine.type = 'button';
    mine.onclick = editProfile;
    box.replaceChildren(world, mine);
  }
  async function refreshHome() {
    if (!home) return;
    drawHome();
    const { game, level } = home, key = game + '.' + level;
    try {
      const { top, me } = await api(`?game=${game}&level=${apiLevel(game, level)}`);
      records[key] = { top: top[0], me };
    } catch (e) { records[key] = records[key]?.top ? records[key] : { offline: true }; }
    if (home.game === game && home.level === level) drawHome();
  }
  function showHome(box, game, level, localMs) {
    home = { box, game, level, localMs };
    refreshHome();
  }

  function table({ top, me }, limit) {
    if (!top.length) return el('p', { className: 'summary', textContent: 'Todavía no hay tiempos. Estrena el ranking.' });
    const row = (pos, avatar, name, ms, mine) => el('li', { className: mine ? 'mine' : '' },
      el('span', { textContent: pos }), el('i', { textContent: avatar || NO_AVATAR }), el('b', { textContent: name }), el('time', { textContent: time(ms) }));
    const shown = top.slice(0, limit);
    const list = el('ol', { className: 'rank-list' }, ...shown.map((s, i) => row(i + 1, s.avatar, s.name, s.timeMs, s.mine)));
    if (me && me.position > shown.length) list.append(row(me.position, data.avatar, data.name || 'Tú', me.timeMs, true));
    return list;
  }
  const message = text => el('p', { className: 'summary', textContent: text });

  /* Bloque de la pantalla de victoria */
  let turn = 0;
  function submit(box, game, level, timeMs) {
    const mine = ++turn;
    const put = node => { if (mine === turn) box.replaceChildren(node); };
    async function go() {
      put(message('Guardando tu tiempo…'));
      try { put(table(await send(game, apiLevel(game, level), timeMs), 5)); }
      catch (error) {
        put(message(error.status === 400 ? 'El ranking no ha aceptado este tiempo.' : 'Sin conexión con el ranking. Se enviará más tarde.'));
      }
    }
    if (data.name) return go();
    // sin perfil todavía: guardamos el tiempo para enviarlo en cuanto lo cree
    const key = game + '.' + apiLevel(game, level);
    data.pending[key] = Math.min(timeMs, data.pending[key] ?? Infinity); save();
    put(profileForm('Entra en el ranking. Elige animal y apodo; serán públicos.', () => go().then(flush)));
  }

  /* Ventana con la clasificación completa */
  let dialog, body, tabs, forget, current, request = 0;
  async function load(level) {
    const mine = ++request;
    current.level = level;
    for (const b of tabs.children) b.setAttribute('aria-pressed', b.dataset.level === level);
    body.replaceChildren(message('Cargando…'));
    let node;
    try { node = table(await api(`?game=${current.game}&level=${apiLevel(current.game, level)}`), 20); }
    catch (e) { node = message('No se puede cargar el ranking. Revisa la conexión.'); }
    if (mine === request) body.replaceChildren(node);
  }
  function resetForget() {
    forget.hidden = !data.id;
    forget.textContent = 'Borrar mis datos';
    forget.classList.remove('confirm');
  }
  function build() {
    const title = el('h2');
    tabs = el('div', { className: 'rank-tabs' }, ...Object.entries(LEVELS).map(([key, label]) => {
      const b = el('button', { className: 'chip', textContent: label, onclick: () => load(key) });
      b.dataset.level = key;
      return b;
    }));
    body = el('div', { className: 'rank-body' });
    forget = el('button', { className: 'chip', onclick: async () => {
      if (!forget.classList.contains('confirm')) {
        forget.classList.add('confirm'); forget.textContent = '¿Borrar tus tiempos?';
        return;
      }
      try {
        await api('', { method: 'DELETE' });
        data.id = null; data.name = ''; data.avatar = ''; data.pending = {}; data.unsynced = false; save();
        for (const key in records) delete records[key];
        resetForget(); load(current.level); refreshHome();
      } catch (e) { forget.textContent = 'No se pudo borrar'; }
    } });
    const close = el('button', { className: 'chip', textContent: 'Cerrar', onclick: () => dialog.close() });
    dialog = el('dialog', { className: 'rank-dialog' }, title, tabs, body, el('div', { className: 'rank-foot' }, forget, close));
    document.body.append(dialog);
  }
  function open(game, level) {
    if (!dialog) build();
    current = { game, level };
    dialog.querySelector('h2').textContent = 'Ranking ' + GAMES[game];
    resetForget();
    dialog.showModal();
    load(level);
  }

  window.addEventListener('online', flush);
  flush();
  return { submit, open, home: showHome };
})();
