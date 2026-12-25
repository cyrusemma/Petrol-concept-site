import Lenis from 'lenis';
import * as P from './physics.js';
import { layers } from './strata.js';
import { createWorld } from './world.js';
import { toggleSound, updateSound, audio } from './sound.js';
import { sim, initInstruments, drawMud, drawLog, drawNode, ascent, endLine } from './instruments.js';

const $ = id => document.getElementById(id), root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// ── the journey: every camera and rig value, keyed to section number + progress ──
const T = {
  depth: [[0, -55], [.55, -50], [1, 25], [1.12, 80], [1.86, 1085], [2.08, 1168], [2.8, 1168], [3.12, 1235], [4, 1800], [4.95, 3350], [5.1, 3386], [5.86, 3505], [6, 3433], [7, 3434], [7.12, 3445], [7.9, 3445], [8.1, 3438], [9.04, 3438], [9.93, 0], [10.12, -50], [11, -62]],
  dist: [[0, 68], [.6, 50], [1, 26], [1.2, 17], [2, 19], [2.9, 21], [3.15, 14], [3.6, 17], [3.7, 24], [3.97, 24], [4.1, 15], [5, 15], [5.86, 14], [6.1, 4], [6.9, 4], [7.15, 13], [8, 12], [8.9, 11], [9.1, 7.5], [9.78, 7.5], [9.95, 24], [10.15, 68], [11, 80]],
  side: [[0, .22], [.6, .2], [1.1, .19], [11, .19]],
  orbit: [[0, -.42], [1, .1], [2, -.25], [2.9, .5], [3.2, -.12], [3.9, .1], [4.9, -.12], [5.8, .1], [7, -.1], [8.9, .08], [9.8, -.05], [10, .2], [11, .62]],
  lift: [[0, -.6], [1, 2], [2.1, 3], [2.8, 2.5], [3.2, 1.6], [5, 1.4], [6, .2], [7.1, .6], [9.7, 0], [10, 0], [11, 3]],
  aim: [[0, 1.4], [1, 0], [2.1, .4], [3.2, 1.6], [5, 1.4], [5.9, 0], [9.9, 0], [10.1, 1.4], [11, 2]],
  bit: [[2.86, 1200], [3.12, 1235], [4, 1800], [4.95, 3350], [5, 3520]],
  drill: [[2.8, 0], [2.95, 1], [4.94, 1], [4.98, 0]],
  trip: [[4.95, 0], [5.02, 90], [5.03, 90], [5.09, 0], [7.8, 0], [7.95, 90], [7.96, 90], [8.06, 0]],
  iris: [[5.95, 0], [6.12, 2.2], [6.88, 2.2], [7.04, 0]], poreT: [[6, 0], [7, 1]],
  perf: [[7.4, 0], [7.46, 1]], flash: [[7.395, 0], [7.42, 1], [7.5, 0]], dusk: [[9.4, 0], [9.6, 1]], scrim: [[.9, 0], [1.1, 1], [9.86, 1], [10, 0]],
};
const at = (k, t) => { const a = T[k]; if (t <= a[0][0]) return a[0][1]; for (let i = 1; i < a.length; i++) if (t < a[i][0]) { const [x0, y0] = a[i - 1], [x1, y1] = a[i]; let f = (t - x0) / (x1 - x0); if (k !== 'depth' && k !== 'bit') f = f * f * (3 - 2 * f); return y0 + (y1 - y0) * f; } return a.at(-1)[1]; };

// ── DOM ──
const sections = [...document.querySelectorAll('section')].map(el => ({ el, h: +el.dataset.h, beats: [...el.querySelectorAll('.beat')].map(b => ({ b, a: +b.dataset.a, z: +b.dataset.b, on: null })) }));
sections.forEach(s => s.el.style.height = s.h * 100 + 'vh');
let tops = [], vh = innerHeight, dirty = true;
const ROWS = [[0, 'Engineering economics', 'Is this well worth drilling at all?', 'Asset manager'], [600, 'Fluid mechanics', 'What does a column of fluid do to pressure?', 'Everyone'], [1200, 'Well control', 'What happens when the well pushes back?', 'Drilling engineer'], [1650, 'Petroleum geology', 'Where did the oil come from, and what trapped it?', 'Geologist'], [2600, 'Drilling engineering', 'How do we get there without losing the hole?', 'Drilling engineer'], [3400, 'Formation evaluation', 'What is in the rock we can’t see?', 'Petrophysicist'], [3432, 'Reservoir engineering', 'How much is there, and how fast will it move?', 'Reservoir engineer'], [3445, 'Well completions', 'How do we connect the reservoir to the pipe?', 'Completions engineer'], [3470, 'Production engineering', 'Will it reach the surface, and for how long?', 'Production engineer']];
let world = null;
const COL = { ooze: '#7d8a78', shale: '#59695f', darkshale: '#35423f', silt: '#a18661', sand: '#d8ab4e', lime: '#9fb7bd', marl: '#a3aa93', red: '#a5573c', pay: '#f0bd3c' };
const colAt = d => d < 1200 ? '#1d7577' : COL[layers.find(l => l[1] > d)[2]];
$('rows').innerHTML = ROWS.map(r => `<tr style="--c:${colAt(r[0])}"><td>${r[0] ? r[0].toLocaleString('en-GB') + ' m' : 'Surface'}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('');

const lenis = reduce ? null : new Lenis({ lerp: .085, wheelMultiplier: .9 });
const go = y => lenis ? lenis.scrollTo(y, { duration: 2.4, lock: false }) : scrollTo(0, y);
const menu = $('menu'), mb = $('menuBtn'), toggle = v => { menu.hidden = !v; mb.setAttribute('aria-expanded', v); };
sections.forEach((s, i) => { const b = document.createElement('button'), d = Math.max(0, Math.round(at('depth', i + .3) / 5) * 5); b.innerHTML = `${s.el.dataset.name}<span>${d.toLocaleString('en-GB')} m</span>`; b.onclick = () => { toggle(false); go(i ? tops[i] + .16 * s.h * vh : 0); }; menu.append(b); });
{ const b = document.createElement('button'); b.textContent = 'The degree, by depth'; b.onclick = () => { toggle(false); go($('degree').offsetTop); }; menu.append(b); }
mb.onclick = () => toggle(menu.hidden); addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { toggle(false); mb.focus(); } }); addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && e.target !== mb) toggle(false); });
document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const y = a.hash === '#top' ? 0 : $(a.hash.slice(1)).offsetTop; if (a.classList.contains('skip')) { scrollTo(0, y); $('degree').tabIndex = -1; $('degree').focus(); } else lenis ? lenis.scrollTo(y, { duration: 4, lock: false }) : scrollTo(0, y); }));

function drawWell() { const c = $('well'), h = c.clientHeight, g = c.getContext('2d'); c.width = 28; c.height = h * 2; const f = d => d / 3560 * h * 2; g.fillStyle = '#1d7577'; g.fillRect(0, 0, 28, f(1200)); for (const [a, b, k] of layers) { g.fillStyle = COL[k]; g.fillRect(0, f(a), 28, f(b) - f(a) + 1); } }
function measure() { vh = innerHeight; tops = sections.map(s => s.el.offsetTop); world?.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, coarse ? 1.5 : 1.75)); drawWell(); dirty = true; }
let lw = 0; addEventListener('resize', () => { if (coarse && innerWidth === lw && Math.abs(innerHeight - vh) < 140) return; lw = innerWidth; measure(); });
initInstruments(() => { dirty = true; });
measure(); document.fonts?.ready.then(measure);

function where() { const y = scrollY; let i = sections.length - 1; while (i > 0 && tops[i] > y) i--; return i + Math.min(1.4, (y - tops[i]) / (sections[i].h * vh)); }
let resizeNext = false, last = 0, prevT = -1, slow = 16, wq = -1, wi = -1, still = 0;
function frame(now) {
  requestAnimationFrame(frame); lenis?.raf(now); const dt = Math.min(.05, (now - last) / 1000 || .016); const raw = now - last; last = now; if (resizeNext) { resizeNext = false; measure(); }
  const t = where(), i = Math.floor(Math.min(t, 10.999)), p = t - i, onPaper = scrollY > $('degree').offsetTop - 60; root.classList.toggle('onpaper', onPaper); root.classList.toggle('onsky', t < .8);
  if (scrollY > $('degree').offsetTop + 10) { if (world) updateSound(stateAt(10.9), sim, true); return; }                      // scene fully covered: rest the GPU
  const moved = Math.abs(t - prevT) > 1e-5 || dirty; const depth = at('depth', t);
  if (moved) {
    for (let j = Math.max(0, i - 1); j <= Math.min(10, i + 1); j++) for (const q of sections[j].beats) { const x = t - j, f = Math.min(.07, (q.z - q.a) * .3), inn = ss(q.a, q.a + f, x), out = 1 - ss(q.z - f, q.z, x), o = q.a < 0 ? out : inn * out; const k = q.a < 0 ? 1 - out : x < (q.a + q.z) / 2 ? 1 - inn : out - 1; q.b.style.opacity = o; q.b.style.visibility = o > .01 ? 'visible' : 'hidden'; q.b.style.setProperty('--k', k.toFixed(3)); }
    if (Math.abs(t - prevT) > 1.5) for (let j = 0; j < 11; j++) if (Math.abs(j - i) > 1) for (const q of sections[j].beats) { q.b.style.opacity = 0; q.b.style.visibility = 'hidden'; }
    $('scrim').style.opacity = at('scrim', t);
    if (i === 4) drawMud(at('bit', t)); if (i === 5) drawLog(depth); if (i === 8) drawNode();
    const pf = t >= 7.9 ? ascent(depth) : P.porePressure(Math.max(0, depth)); if (i >= 9) endLine();
    const d = Math.max(0, depth), w = Math.round((125 - 63 * clamp(pf / 6700)) / 3) * 3; if (w !== wq || i !== wi) { wq = w; wi = i; $('tag').style.setProperty('--w', w + '%'); for (const x of [sections[i], sections[i + 1]]) x?.el.style.setProperty('--w', w + '%'); }
    $('hDepth').textContent = Math.round(d).toLocaleString('en-GB'); $('hP').textContent = depth <= 0 ? '' : `${Math.round(pf).toLocaleString('en-GB')} psi`; $('hT').textContent = depth <= 0 ? '' : `${Math.round(P.temperature(d))} °C`;
    if (innerWidth > 760 && innerWidth > innerHeight) $('tag').style.top = clamp(d / 3560, .04, .95) * 100 + '%';
    prevT = t; dirty = false;
  }
  if (!world) return;
  const s = stateAt(t); world.render(reduce ? dt * .35 : dt, s, sim); updateSound(s, sim, false);
  // If the machine still can't keep up, drop resolution, but only while the page is at rest so the change is never felt.
  still = moved ? 0 : still + 1; if (raw < 400) slow = slow * .97 + raw * .03;
  if (still === 25 && slow > 24 && world.quality > .5) { world.setQuality(world.quality * .8); resizeNext = true; slow = 16; }
}
function stateAt(t) { const s = { prod: t >= 7.955, tool: t < 5.025 ? 0 : t < 6.5 ? 1 : 2, mudOn: Math.floor(t) === 4, liner: t > 6.5 }; for (const k in T) s[k] = at(k, t); if (reduce) s.orbit *= .3; return s; }

const bar = x => root.style.setProperty('--l', x);
async function start() {
  try {
    world = await createWorld($('world'), coarse, x => bar(x * .7));
    await world.warm([0, .5, .9, 1.2, 1.75, 2.4, 3.1, 3.6, 4.4, 4.8, 5.3, 5.99, 6.05, 6.5, 6.97, 7.2, 7.42, 7.7, 8.4, 9.3, 9.65, 9.85, 10, 10.4].map(stateAt), sim, x => bar(.7 + x * .3));
    measure(); const ms = world.bench(stateAt(4.4), sim); if (ms > 15 && ms < 400) { world.setQuality(Math.max(.5, Math.sqrt(13 / ms))); measure(); }
  } catch (e) { console.warn('3D scene unavailable', e); world = null; root.classList.add('nogl'); }
  if (location.hash === '#probe') window.__tvd = { world, audio };
  root.classList.remove('loading'); last = performance.now(); requestAnimationFrame(frame);
}
const sb = $('soundBtn'); sb.onclick = () => { const v = toggleSound(); sb.setAttribute('aria-pressed', v); sb.textContent = v ? 'Sound on' : 'Sound off'; };
start();
