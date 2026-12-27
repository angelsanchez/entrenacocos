/* Ranking global: apodo, envío de tiempos y tabla. Si no hay conexión, el juego sigue igual. */
const Ranking = (() => {
  'use strict';

  const KEY = 'entrenacocos.player';
  const LEVELS = { easy: 'Fácil', medium: 'Media', hard: 'Difícil' };
  const GAMES = { boomdoku: 'Boomdoku', sudoku: 'Sudoku' };
  const data = { id: null, name: '', pending: {} };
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
      const result = await api('', { method: 'POST', body: JSON.stringify({ game, level, playerId: data.id, name: data.name, timeMs: best }) });
      delete data.pending[key]; save();
      return result;
    } catch (error) {
      if (error.status === 400) { delete data.pending[key]; save(); }   // rechazado: no insistir
      throw error;
    }
  }
  function flush() {
    if (!data.name) return;
    for (const [key, ms] of Object.entries(data.pending)) send(...key.split('.'), ms).catch(() => {});
  }

  function table({ top, me }, limit) {
    if (!top.length) return el('p', { className: 'summary', textContent: 'Todavía no hay tiempos. Estrena el ranking.' });
    const row = (pos, name, ms, mine) => el('li', { className: mine ? 'mine' : '' },
      el('span', { textContent: pos }), el('b', { textContent: name }), el('time', { textContent: time(ms) }));
    const shown = top.slice(0, limit);
    const list = el('ol', { className: 'rank-list' }, ...shown.map((s, i) => row(i + 1, s.name, s.timeMs, s.mine)));
    if (me && me.position > shown.length) list.append(row(me.position, data.name || 'Tú', me.timeMs, true));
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
      try { put(table(await send(game, level, timeMs), 5)); }
      catch (error) {
        put(message(error.status === 400 ? 'El ranking no ha aceptado este tiempo.' : 'Sin conexión con el ranking. Se enviará más tarde.'));
      }
    }
    if (data.name) return go();
    const input = el('input', { id: 'nickname', maxLength: 16, minLength: 2, required: true, placeholder: 'Tu apodo', autocomplete: 'nickname' });
    input.setAttribute('aria-label', 'Apodo');
    const form = el('form', { className: 'nick' },
      el('p', { className: 'summary', textContent: 'Entra en el ranking. Tu apodo será público.' }),
      el('div', {}, input, el('button', { className: 'chip', textContent: 'Guardar' })));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = input.value.trim().replace(/\s+/g, ' ');
      input.setCustomValidity(/^[\p{L}\p{N} _-]{2,16}$/u.test(name) ? '' : 'De 2 a 16 letras, números, espacios o guiones.');
      if (!input.reportValidity()) return;
      data.name = name; data.id = data.id || uuid(); save();
      go();
    });
    input.addEventListener('input', () => input.setCustomValidity(''));
    put(form);
  }

  /* Ventana con la clasificación completa */
  let dialog, body, tabs, forget, current, request = 0;
  async function load(level) {
    const mine = ++request;
    current.level = level;
    for (const b of tabs.children) b.setAttribute('aria-pressed', b.dataset.level === level);
    body.replaceChildren(message('Cargando…'));
    let node;
    try { node = table(await api(`?game=${current.game}&level=${level}`), 20); }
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
        data.id = null; data.name = ''; data.pending = {}; save();
        resetForget(); load(current.level);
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
  return { submit, open };
})();
