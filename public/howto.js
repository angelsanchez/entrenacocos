/* "Cómo se juega": un asistente por pasos con demostraciones animadas.
   Cada juego aporta sus pasos ({ title, text, demo }) y llama a HowTo.bind(boton, pasos). */
const HowTo = (() => {
  'use strict';

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const STOP = Symbol('stop');
  const el = (tag, className = '', ...children) => {
    const node = document.createElement(tag);
    node.className = className;
    node.append(...children);
    return node;
  };

  let modal, stage, body, count, title, text, extra, dots, back, next;
  let steps = [], index = 0, run = 0;

  /* ---------- Piezas de las demostraciones ---------- */
  const cross = cls => `<svg class="x ${cls}" viewBox="0 0 100 100"><line x1="22" y1="22" x2="78" y2="78" pathLength="100"/><line x1="78" y1="22" x2="22" y2="78" pathLength="100"/></svg>`;
  const BOMB = '<svg class="bomb" viewBox="0 0 100 100"><use href="#i-bomb"/></svg>';

  /* Un tablero pequeño. color(i) da el fondo y group(i) la región, para pintar los bordes. */
  function makeBoard(n, color, group, kind = '') {
    const node = el('div', 'demo-board ' + kind);
    node.style.gridTemplateColumns = node.style.gridTemplateRows = `repeat(${n}, 1fr)`;
    node.style.setProperty('--n', n);
    const cells = Array.from({ length: n * n }, (_, i) => {
      const cell = el('div', 'demo-cell');
      cell.style.background = color(i);
      node.appendChild(cell);
      return cell;
    });
    let d = `M0 0H${n}V${n}H0Z`;
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n;
      if (c < n - 1 && group(i) !== group(i + 1)) d += `M${c + 1} ${r}v1`;
      if (r < n - 1 && group(i) !== group(i + n)) d += `M${c} ${r + 1}h1`;
    }
    node.insertAdjacentHTML('beforeend', `<svg class="borders" viewBox="0 0 ${n} ${n}" preserveAspectRatio="none"><path d="${d}"/></svg>`);
    const list = which => [].concat(which);
    return {
      node, cells, n,
      x: (which, cls = 'anim') => list(which).forEach(i => { cells[i].innerHTML = cross(cls); }),
      bomb: which => list(which).forEach(i => { cells[i].innerHTML = BOMB; }),
      put: (i, html) => { cells[i].innerHTML = html; },
      clear: which => list(which).forEach(i => { cells[i].innerHTML = ''; }),
      light: (which = [], cls = 'lit') => cells.forEach((cell, i) => cell.classList.toggle(cls, list(which).includes(i)))
    };
  }

  /* Lo que recibe cada demostración: pausas, el dedo y el escenario. */
  function scene(token) {
    const alive = () => { if (token !== run) throw STOP; };
    const wait = ms => new Promise(resolve => setTimeout(resolve, calm ? 0 : ms)).then(alive);
    const finger = el('div', 'finger', '👆');
    finger.hidden = true;
    stage.append(finger);

    async function move(target, ms = 420) {
      const from = stage.getBoundingClientRect(), to = target.getBoundingClientRect();
      // getBoundingClientRect incluye la escala de la ventana al abrirse: la compensamos
      const k = stage.offsetWidth / from.width || 1;
      finger.style.transitionDuration = ms + 'ms';
      finger.style.left = (to.left + to.width / 2 - from.left) * k + 'px';
      finger.style.top = (to.top + to.height / 2 - from.top) * k + 'px';
      if (finger.hidden) { finger.hidden = false; await wait(120); } else await wait(ms);
    }
    async function tap(target, then) {
      await move(target);
      finger.classList.add('press');
      const ring = el('span', 'ring');
      ring.style.left = finger.style.left;
      ring.style.top = finger.style.top;
      stage.append(ring);
      setTimeout(() => ring.remove(), 450);
      await wait(130);
      finger.classList.remove('press');
      if (then) then();
      await wait(120);
    }
    async function doubleTap(target, then) { await tap(target); await tap(target, then); }

    return {
      wait, move, tap, doubleTap, makeBoard, el,
      add: (...nodes) => { finger.before(...nodes); },
      hide: () => { finger.hidden = true; },
      press: on => finger.classList.toggle('press', on),
      hearts() {
        const row = el('div', 'demo-hearts');
        row.innerHTML = '<svg viewBox="0 0 24 24"><use href="#i-heart"/></svg>'.repeat(3);
        return { node: row, lose: () => row.lastElementChild.classList.add('gone') };
      }
    };
  }

  /* La demostración se repite mientras el paso siga en pantalla. */
  async function play() {
    const step = steps[index], token = ++run;
    do {
      stage.replaceChildren();
      try {
        const s = scene(token);
        await step.demo(s);
        await s.wait(1900);
      } catch (error) {
        if (error !== STOP) throw error;
        return;
      }
    } while (!calm && token === run);
  }

  /* ---------- Ventana ---------- */
  function show(to, direction = 1) {
    index = Math.max(0, Math.min(steps.length - 1, to));
    const step = steps[index], last = index === steps.length - 1;
    count.textContent = `${index + 1} de ${steps.length}`;
    title.textContent = step.title;
    text.textContent = step.text;
    extra.textContent = step.extra || '';
    extra.hidden = !step.extra;
    [...dots.children].forEach((dot, i) => dot.setAttribute('aria-current', i === index));
    back.disabled = index === 0;
    next.textContent = last ? '¡Entendido!' : 'Siguiente';
    body.style.setProperty('--from', direction > 0 ? '40px' : '-40px');
    body.classList.remove('slide'); void body.offsetWidth; body.classList.add('slide');
    play();
  }

  function build() {
    const button = (className, label, onclick, name) => {
      const b = el('button', className, label);
      b.type = 'button';
      b.onclick = onclick;
      if (name) b.setAttribute('aria-label', name);
      return b;
    };
    modal = el('dialog', 'modal howto');
    count = el('span', 'howto-count');
    stage = el('div', 'stage');
    stage.setAttribute('aria-hidden', 'true');
    title = el('h2');
    text = el('p', 'howto-text');
    extra = el('p', 'howto-extra');
    const words = el('div', 'howto-words', title, text, extra);
    words.setAttribute('aria-live', 'polite');
    body = el('div', 'howto-body', stage, words);
    dots = el('div', 'dots');
    back = button('btn round', '‹', () => show(index - 1, -1), 'Paso anterior');
    next = button('btn primary', '', () => index === steps.length - 1 ? modal.close() : show(index + 1));
    modal.append(
      el('div', 'howto-head', count, button('close', '✕', () => modal.close(), 'Cerrar')),
      body, dots, el('div', 'howto-nav', back, next));
    document.body.append(modal);

    modal.addEventListener('close', () => {
      run++;
      stage.replaceChildren();
      document.dispatchEvent(new CustomEvent('ec:modal', { detail: false }));
    });
    modal.addEventListener('keydown', e => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step && index + step >= 0 && index + step < steps.length) { e.preventDefault(); show(index + step, step); }
    });
    // deslizar con el dedo para pasar de paso
    let start = null;
    body.addEventListener('pointerdown', e => {
      start = e.clientX;
      try { body.setPointerCapture(e.pointerId); } catch (error) { /* puntero sintético */ }
    });
    body.addEventListener('pointercancel', () => { start = null; });
    body.addEventListener('pointerup', e => {
      const moved = start === null ? 0 : e.clientX - start;
      start = null;
      const step = moved < -45 ? 1 : moved > 45 ? -1 : 0;
      if (step && index + step >= 0 && index + step < steps.length) show(index + step, step);
    });
  }

  function open(list) {
    if (!modal) build();
    steps = list;
    dots.replaceChildren(...steps.map((_, i) => {
      const dot = el('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', `Paso ${i + 1}`);
      dot.onclick = () => show(i, i > index ? 1 : -1);
      return dot;
    }));
    modal.showModal();
    document.dispatchEvent(new CustomEvent('ec:modal', { detail: true }));
    next.focus();
    show(0);
  }

  return { bind: (button, list) => button.addEventListener('click', () => open(list)) };
})();
