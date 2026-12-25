import test from 'node:test'; import assert from 'node:assert/strict';
import * as P from '../src/physics.js';
test('one mud weight cannot drill both lower sections', () => {
  for (let mw = 8.6; mw < 14; mw += .05)
    assert.ok(!(P.mudState(mw, 2549).state === 'stable' && P.mudState(mw, 3349).state === 'stable'));
});
test('every depth has a usable mud window', () => { for (let d = 1310; d < 3500; d += 5) { const s = P.mudState(0, d); assert.ok(s.hi > s.lo, String(d)); } });
test('Archie separates oil sand from water sand', () => {
  const o = P.logAt(3432), w = P.logAt(3495); assert.ok(P.archie(o.phi, o.rt) < .3); assert.ok(P.archie(w.phi, w.rt) > .85);
});
test('inflow is continuous at bubble point and monotonic', () => {
  assert.ok(Math.abs(P.inflow(4100.01, 6700, 8) - P.inflow(4099.99, 6700, 8)) < 1);
  let last = Infinity; for (let p = 0; p < 6700; p += 50) { const q = P.inflow(p, 6700, 8); assert.ok(q < last); last = q; }
});
test('depletion kills the well and gas lift revives it', () => {
  const J = P.prodIndex(200); assert.ok(P.operate(P.PR0, J, 3.96, false));
  const dead = [...Array(50)].map((_, i) => 6700 - i * 100).find(p => !P.operate(p, J, 3.96, false));
  assert.ok(dead > 2500); assert.ok(P.operate(dead, J, 3.96, true));
  const op = P.operate(P.PR0, J, 3.96, false);
  console.log({ PR0: P.PR0, J, op, dead, bub: P.bubbleDepth(op.pwf), a: [0, 500, 1000, 1500, 2000].map(d => P.gasFraction(P.flowingPressure(d, op.pwf)).toFixed(2)) });
});
