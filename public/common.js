/* Utilidades compartidas por los juegos: sonido, vibración, formato de tiempo y confeti. */
function createFx(store) {
  'use strict';
  let audio;
  function ctx() {
    if (!store.sound) return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audio = audio || new AC();
    if (audio.state !== 'running') audio.resume();
    return audio;
  }
  function tone(freq, dur, { type = 'sine', vol = 0.15, at = 0, to } = {}) {
    const a = ctx(); if (!a) return;
    const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
  }
  function explosion() {
    const a = ctx(); if (!a) return;
    const buf = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
    const src = a.createBufferSource(), filter = a.createBiquadFilter(), g = a.createGain();
    src.buffer = buf; filter.type = 'lowpass'; filter.frequency.value = 900; g.gain.value = 0.6;
    src.connect(filter).connect(g).connect(a.destination); src.start();
    tone(160, 0.45, { type: 'triangle', vol: 0.4, to: 40 });
  }
  return {
    ctx,
    sfx: {
      mark: () => tone(520, 0.05, { type: 'triangle', vol: 0.07 }),
      found: () => { tone(660, 0.12); tone(990, 0.2, { at: 0.09 }); },
      boom: explosion,
      win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { at: i * 0.11 })),
      lose: () => [330, 262, 196].forEach((f, i) => tone(f, 0.35, { type: 'triangle', at: i * 0.18 }))
    },
    buzz: pattern => { if (store.haptics && navigator.vibrate) navigator.vibrate(pattern); },
    fmt: ms => {
      const s = Math.floor(ms / 1000);
      return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    },
    confetti: (box, colors) => {
      box.innerHTML = Array.from({ length: 60 }, (_, i) =>
        `<i style="left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-duration:${1.8 + Math.random() * 2}s;animation-delay:${Math.random() * 0.7}s"></i>`).join('');
    }
  };
}
