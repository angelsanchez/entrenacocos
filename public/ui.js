/* Efectos compartidos: fondo animado, logo que cae, partículas, textos flotantes y contadores. */
const UI = (() => {
  'use strict';
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COLORS = ['#ffd23f', '#ff5fa2', '#46e0ff', '#8ef06b', '#c9b0ff', '#ffb27a'];
  const div = (className, parent = document.body) => {
    const node = document.createElement('div');
    node.className = className;
    node.setAttribute('aria-hidden', 'true');
    parent.appendChild(node);
    return node;
  };

  /* Fichas que suben flotando por el fondo */
  const sky = div('sky');
  for (let i = 0; i < 16; i++) {
    const tile = document.createElement('i'), size = 12 + Math.random() * 34;
    tile.style.cssText = `left:${(i * 6.4 + Math.random() * 5) % 100}%;width:${size}px;height:${size}px;background:${COLORS[i % COLORS.length]};` +
      `animation-duration:${14 + Math.random() * 18}s;animation-delay:${-Math.random() * 30}s;border-radius:${i % 3 ? '28%' : '50%'}`;
    sky.appendChild(tile);
  }
  const fx = div('fx');

  /* Las letras del logo entran una a una */
  let letter = 0;
  for (const word of document.querySelectorAll('.logo .word')) {
    const pieces = [...word.childNodes].flatMap(n => n.nodeType === 3 ? [...n.textContent.trim()] : [n]);
    word.replaceChildren(...pieces.map(piece => {
      const span = document.createElement('span');
      span.className = 'l';
      span.style.setProperty('--i', letter++);
      span.append(piece);
      return span;
    }));
  }

  const center = target => {
    const box = target.getBoundingClientRect();
    return [box.left + box.width / 2, box.top + box.height / 2];
  };

  /* Explosión de partículas desde el centro de un elemento */
  function burst(target, colors = COLORS, count = 16, reach = 70) {
    if (calm || !fx.animate) return;
    const [x, y] = center(target);
    for (let i = 0; i < count; i++) {
      const bit = div('bit', fx), angle = Math.PI * 2 * i / count + Math.random() * 0.5;
      const far = reach * (0.5 + Math.random() * 0.8);
      bit.style.cssText = `left:${x}px;top:${y}px;background:${colors[i % colors.length]}`;
      bit.animate([
        { transform: 'translate(-50%,-50%) scale(1.2)', opacity: 1 },
        { transform: `translate(${Math.cos(angle) * far - 4}px, ${Math.sin(angle) * far + 24}px) scale(.2) rotate(280deg)`, opacity: 0 }
      ], { duration: 550 + Math.random() * 300, easing: 'cubic-bezier(.15,.7,.4,1)' }).onfinish = () => bit.remove();
    }
  }

  /* Palabra que salta y se desvanece: "¡Bien!", "¡Combo x3!"… */
  function pop(target, text, kind = '') {
    const [x, y] = center(target);
    const word = div('popword ' + kind, fx);
    word.textContent = text;
    word.style.left = Math.min(Math.max(x, 70), window.innerWidth - 70) + 'px';
    word.style.top = Math.max(y, 70) + 'px';
    setTimeout(() => word.remove(), 1000);
  }

  /* El tiempo final sube desde cero */
  function countUp(node, ms, format, duration = 900) {
    if (calm) { node.textContent = format(ms); return; }
    const start = performance.now();
    (function step(now) {
      const t = Math.min(1, Math.max(0, now - start) / duration);
      node.textContent = format(ms * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(step);
    })(start);
  }

  return { burst, pop, countUp };
})();
