import * as P from './physics.js';
const $ = id => document.getElementById(id), fmt = n => Math.round(n).toLocaleString('en-GB');
const INK = '#10201e', RULE = '#b9c6b8', PAY = '#f0bd3c';
export const sim = { mw: 10.2, k: 200, dd: 1000, pr: P.PR0, tub: 1, lift: false, op: null, kick: false, loss: false, gas: 0, flowing: true, speed: .6, poreSpeed: .5 };

function pen(id) {
  const c = $(id), g = c.getContext('2d'); let w = 0, h = 0;
  return { c, g, get w() { return w; }, get h() { return h; }, begin() { const r = Math.min(2, devicePixelRatio || 1); w = c.clientWidth; h = c.clientHeight; if (!w) return false;
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); } g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.font = '500 12px Archivo,sans-serif'; g.lineJoin = 'round'; return true; } };
}
const path = (g, pts, col, lw = 2, dash = []) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash); g.stroke(); g.setLineDash([]); };
const text = (g, s, x, y, col = INK, al = 'left') => { g.fillStyle = col; g.textAlign = al; g.fillText(s, x, y); };
const fill = el => el.style.setProperty('--f', (el.value - el.min) / (el.max - el.min) * 100 + '%');

let mud, log, node, logD = 3432, touched = false, lastBit = 1800;
export function drawMud(bit) {
  lastBit = bit; const s = P.mudState(sim.mw, bit); sim.kick = s.state === 'kick'; sim.loss = s.state === 'loss';
  const say = $('mudSay'); if (say.dataset.state !== s.state) say.dataset.state = s.state;
  const msg = s.state === 'kick' ? `Kick. The rock pushes at ${s.lo.toFixed(1)} ppg and gas is entering the well. Go heavier.` : s.state === 'loss' ? `Losses. The rock at the last casing shoe breaks at ${s.hi.toFixed(1)} ppg. Go lighter.` : `Stable. Stay between ${s.lo.toFixed(1)} and ${s.hi.toFixed(1)} ppg here.`;
  if (say.textContent !== msg) say.textContent = msg;
  if (!mud.begin()) return; const { g, w, h } = mud, L = 42, T = 26, B = h - 12, R = w - 10, X = m => L + (m - 8) / 6 * (R - L), Yd = d => T + (d - 1200) / 2250 * (B - T);
  for (let m = 8; m <= 14; m += 2) { path(g, [[X(m), T], [X(m), B]], RULE, 1); text(g, m + (m === 14 ? '' : ''), X(m), T - 8, INK, 'center'); }
  for (let d = 1500; d <= 3300; d += 600) { path(g, [[L, Yd(d)], [R, Yd(d)]], RULE, 1); text(g, fmt(d), L - 6, Yd(d) + 4, INK, 'right'); }
  text(g, 'ppg', 6, T - 8);
  const pore = [], frac = []; for (let d = 1200; d <= 3450; d += 25) { pore.push([X(P.poreEMW(d)), Yd(d)]); frac.push([X(P.fracEMW(d)), Yd(d)]); }
  g.beginPath(); [...pore, ...frac.slice().reverse()].forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.fillStyle = '#f6d98a'; g.fill(); path(g, pore, '#cf3f25', 2.5); path(g, frac, '#2b62a8', 2.5);
  for (const sh of P.SHOES) if (sh < bit) { const y = Yd(sh); g.beginPath(); g.moveTo(R, y); g.lineTo(R - 11, y); g.lineTo(R, y - 11); g.fillStyle = INK; g.fill(); }
  path(g, [[X(sim.mw), Yd(P.lastShoe(bit))], [X(sim.mw), Yd(bit)]], INK, 5); g.beginPath(); g.arc(X(sim.mw), Yd(bit), 7, 0, 7); g.fillStyle = s.state === 'stable' ? PAY : s.state === 'kick' ? '#cf3f25' : '#2b62a8'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
  text(g, 'Pore', X(8.1), Yd(3050), '#cf3f25'); text(g, 'Fracture', R - 16, Yd(1660), '#2b62a8', 'right');
}
export function drawLog(depth) {
  if (!touched) logD = Math.min(3510, Math.max(3385, depth)); if (!log.begin()) return;
  const { g, w, h } = log, T = 30, B = h - 6, L = 40, W = (w - L - 6) / 3, Yd = d => T + (d - P.LOG.top) / (P.LOG.base - P.LOG.top) * (B - T), tr = i => L + i * W;
  const show = Math.max(depth + 6, logD), pts = []; for (let d = P.LOG.top; d <= Math.min(show, P.LOG.base); d += .5) pts.push(P.logAt(d));
  for (let i = 0; i <= 3; i++) path(g, [[tr(i), T], [tr(i), B]], INK, 1); for (let d = 3400; d <= 3500; d += 20) { path(g, [[L, Yd(d)], [w - 6, Yd(d)]], RULE, 1); text(g, d, L - 5, Yd(d) + 4, INK, 'right'); }
  const gr = p => tr(0) + 3 + p.gr / 150 * (W - 6), rt = p => tr(1) + 3 + Math.log10(Math.max(.3, p.rt) / .3) / 2.6 * (W - 6), rb = p => tr(2) + 3 + (p.rhob - 2.0) / .75 * (W - 6), np = p => tr(2) + 3 + (.40 - p.nphi) / .45 * (W - 6);
  if (pts.length > 1) { g.beginPath(); g.moveTo(tr(0), T); pts.forEach(p => g.lineTo(Math.min(gr(p), tr(0) + W * .5), Yd(p.d))); g.lineTo(tr(0), Yd(pts.at(-1).d)); g.fillStyle = '#f3d27c'; g.fill();
    path(g, pts.map(p => [gr(p), Yd(p.d)]), '#2c7a4b', 1.8); path(g, pts.map(p => [rt(p), Yd(p.d)]), '#cf3f25', 1.8); path(g, pts.map(p => [np(p), Yd(p.d)]), '#2b62a8', 1.6, [4, 3]); path(g, pts.map(p => [rb(p), Yd(p.d)]), INK, 1.6); }
  (W < 70 ? ['GR', 'Res', 'Den'] : ['Gamma', 'Resistivity', 'Density']).forEach((s, i) => text(g, s, tr(i) + W / 2, 18, ['#22633c', '#b5341d', INK][i], 'center'));
  path(g, [[L, Yd(logD)], [w - 6, Yd(logD)]], INK, 2); g.fillStyle = PAY; g.fillRect(w - 13, Yd(logD) - 9, 13, 18); g.strokeStyle = INK; g.strokeRect(w - 13, Yd(logD) - 9, 13, 18);
  const p = P.logAt(logD), sw = P.archie(p.phi, p.rt), sand = p.gr < 72, a = !sand ? 'Shale. Oil can’t move through this.' : sw < .5 ? 'Oil sand. This is the pay.' : 'Sand, but full of salt water.';
  if ($('logSay').textContent !== a) $('logSay').textContent = a;
  $('logNum').innerHTML = `${fmt(logD)} m<br>Gamma ray ${fmt(p.gr)} API<br>Resistivity ${p.rt.toFixed(1)} Ω·m<br>Porosity ${fmt(p.phi * 100)}%` + (sand ? `<br><b>Archie says ${fmt((1 - sw) * 100)}% oil</b>` : `<br>High gamma means clay`);
  log.c.setAttribute('aria-valuenow', Math.round(logD)); log.c.setAttribute('aria-valuetext', `${Math.round(logD)} metres. ${a}`);
}
function solve() {
  const J = P.prodIndex(sim.k); sim.op = P.operate(sim.pr, J, P.TUBING[sim.tub].id, sim.lift); sim.flowing = !!sim.op; sim.speed = sim.op ? Math.min(1, sim.op.q / 26000) : 0;
}
export function darcy() {
  const q = Math.min(P.inflow(P.PR0 - sim.dd, P.PR0, P.prodIndex(sim.k)), 1e6); sim.poreSpeed = .02 + Math.min(4, Math.sqrt(q / 1000) * .55); if (sim.dd === 0) sim.poreSpeed = 0;
  $('permOut').textContent = `${fmt(sim.k)} mD`; $('ddOut').textContent = `${fmt(sim.dd)} psi`; $('darcySay').textContent = q < 1 ? 'No pull, no flow' : `${fmt(Math.round(q / 10) * 10)} barrels a day`; solve();
}
export function drawNode() {
  solve(); const J = P.prodIndex(sim.k), id = P.TUBING[sim.tub].id, op = sim.op; $('prOut').textContent = `${fmt(sim.pr)} psi`;
  $('nodeSay').textContent = op ? `${fmt(Math.round(op.q / 100) * 100)} barrels a day` : sim.lift ? 'Dead, even with gas lift' : 'The well has died. Try gas lift.'; $('nodeSay').dataset.state = op ? 'stable' : 'kick';
  if (!node.begin()) return; const { g, w, h } = node, L = 42, T = 16, B = h - 26, R = w - 10, QM = Math.max(12000, Math.ceil(Math.min(60000, P.inflow(0, P.PR0, J)) * .95 / 5000) * 5000), X = q => L + q / QM * (R - L), Yp = p => B - p / 7500 * (B - T);
  for (let p = 0; p <= 7000; p += 2000) { path(g, [[L, Yp(p)], [R, Yp(p)]], RULE, 1); text(g, fmt(p), L - 5, Yp(p) + 4, INK, 'right'); }
  text(g, 'psi', 6, T); text(g, `${fmt(QM / 1000)},000 b/d`, R, h - 9, INK, 'right'); text(g, '0', L, h - 9, INK, 'center');
  g.save(); g.beginPath(); g.rect(L, T - 8, R - L, B - T + 9); g.clip();
  const i = [], o = []; for (let p = sim.pr; p >= 0; p -= 60) i.push([X(P.inflow(p, sim.pr, J)), Yp(p)]); for (let q = 0; q <= QM; q += QM / 70) o.push([X(q), Yp(P.outflow(q, id, sim.lift))]);
  path(g, i, '#2c7a4b', 3); path(g, o, '#cf3f25', 3); g.restore(); g.font = '700 13px Archivo,sans-serif';
  text(g, 'Reservoir gives', L + 6, Math.max(T + 4, Yp(sim.pr) - 8), '#22633c'); text(g, 'Tubing needs', L + 6, Yp(P.outflow(QM * .16, id, sim.lift)) + 20, '#b5341d');
  if (op) { path(g, [[X(op.q), Yp(op.pwf)], [X(op.q), B]], INK, 1.5, [3, 3]); g.beginPath(); g.arc(X(op.q), Yp(op.pwf), 8, 0, 7); g.fillStyle = PAY; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.5; g.stroke(); }
}
const SAY = { 'Single-phase oil': 'You are oil now. The gas is still dissolved in you, held there by pressure, like a sealed bottle of soda.', 'Bubble flow': 'Pressure fell below the bubble point and the gas is coming out. The mixture gets lighter, and starts lifting itself.', 'Slug flow': 'Bubbles merge into bullets nearly as wide as the pipe, with slugs of oil between them. Equipment on deck will feel each one.', 'Churn flow': 'The bullets break apart. Oil falls back and gets thrown up again.', 'Annular flow': 'Gas takes the middle at speed and drags the oil up the wall as a thin film.' };
export function ascent(depth) {
  const op = sim.op ?? { q: 0, pwf: 4000 }, d = Math.max(0, depth), p = P.flowingPressure(d, op.pwf); sim.gas = P.gasFraction(p); const r = P.regime(sim.gas);
  if ($('regime').textContent !== r) { $('regime').textContent = r; $('regimeSay').textContent = SAY[r]; } $('aP').textContent = `${fmt(p)} psi`; $('aG').textContent = `${fmt(sim.gas * 100)}%`; return p;
}
export function endLine() { const q = sim.op?.q; $('endSay').textContent = q ? `Your well makes ${fmt(Math.round(q / 100) * 100)} barrels a day. Every one of them passed through all the decisions below.` : 'Your well could not lift its own oil, so nothing arrived. Go back to “Will it flow?” and give it some help.'; }

export function initInstruments(onChange) {
  mud = pen('mudChart'); log = pen('logChart'); node = pen('nodeChart');
  const range = (id, f) => { const e = $(id); fill(e); e.addEventListener('input', () => { fill(e); f(+e.value); onChange(); }); };
  $('mwOut').textContent = '10.2 ppg'; range('mw', v => { sim.mw = v; $('mwOut').textContent = v.toFixed(1) + ' ppg'; drawMud(lastBit); });
  range('perm', v => { sim.k = 10 ** v; darcy(); drawNode(); }); range('dd', v => { sim.dd = v; darcy(); }); range('pr', v => { sim.pr = v; drawNode(); });
  const c = log.c, at = e => { const r = c.getBoundingClientRect(); logD = Math.min(3520, Math.max(3380, 3380 + (e.clientY - r.top - 30) / (r.height - 36) * 140)); touched = true; onChange(); };
  c.style.touchAction = 'none'; c.style.cursor = 'ns-resize'; c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); at(e); }); c.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) at(e); }); c.addEventListener('pointerleave', () => { touched = false; onChange(); });
  c.addEventListener('keydown', e => { const k = { ArrowDown: 2, ArrowUp: -2, PageDown: 15, PageUp: -15 }[e.key]; if (k) { e.preventDefault(); logD = Math.min(3520, Math.max(3380, logD + k)); touched = true; onChange(); } }); c.addEventListener('blur', () => { touched = false; });
  P.TUBING.forEach((t, i) => { const b = document.createElement('button'); b.textContent = t.name; b.setAttribute('aria-pressed', i === sim.tub); b.setAttribute('aria-label', `${t.name} tubing`); b.onclick = () => { sim.tub = i; [...$('tub').children].forEach((x, j) => x.setAttribute('aria-pressed', i === j)); drawNode(); onChange(); }; $('tub').append(b); });
  $('lift').onclick = e => { sim.lift = !sim.lift; e.currentTarget.setAttribute('aria-pressed', sim.lift); drawNode(); onChange(); }; darcy();
}
