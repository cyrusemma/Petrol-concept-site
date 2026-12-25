import * as THREE from 'three';
import { PAY } from './physics.js';
export const D0 = 1200, D1 = 3700;
// Lithologies in the colours geologists print them in: sand yellow, limestone blue, shale grey-green.
const L = {
  ooze: ['#8b8f7c', 1, .15], shale: ['#5a675f', 0, .2], darkshale: ['#39423f', 0, .1], silt: ['#a18661', 1, .45],
  sand: ['#cfa050', 2, .7], lime: ['#9fb7bd', 3, 1], marl: ['#a3aa93', 3, .6], red: ['#9c553b', 1, .5], pay: ['#d6a650', 2, .75],
};
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const seqs = [[1200, ['ooze', 'shale', 'ooze', 'silt']], [1420, ['shale', 'silt', 'sand', 'shale', 'marl']], [1900, ['lime', 'marl', 'lime', 'shale']],
  [2250, ['red', 'silt', 'shale', 'red', 'sand']], [2700, ['shale', 'darkshale', 'silt', 'lime']], [3050, ['darkshale', 'shale', 'darkshale', 'silt']]];
export const layers = [];
for (let d = D0, k = 0; d < 3400;) {
  const set = seqs.filter(q => q[0] <= d).pop()[1];
  const t = 5 + rnd() ** 2 * 38; layers.push([d, Math.min(d + t, 3400), set[k++ % set.length]]); d += t;
}
layers.push([3400, PAY.top, 'darkshale'], [PAY.top, 3441, 'pay'], [3441, 3445, 'shale'], [3445, PAY.base, 'pay'], [PAY.base, 3560, 'darkshale'], [3560, 3700, 'lime']);

export function strataTextures() {
  const N = 4096, a = new Uint8Array(N * 4), b = new Uint8Array(N * 4), c = new THREE.Color();
  let li = 0;
  for (let i = 0; i < N; i++) {
    const d = D0 + (D1 - D0) * (i + .5) / N; while (li < layers.length - 1 && layers[li][1] < d) li++;
    const [hex, type, hard] = L[layers[li][2]], v = .88 + .24 * ((li * 0.618) % 1);
    c.set(hex); c.convertLinearToSRGB();
    a.set([c.r * v * 255, c.g * v * 255, c.b * v * 255].map(x => Math.min(255, x)), i * 4); a[i * 4 + 3] = 255;
    b.set([type * 60, hard * 255, (li * 47) % 256, 255], i * 4);
  }
  const mk = (arr, srgb, f) => { const t = new THREE.DataTexture(arr, N, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = f; t.needsUpdate = true; return t; };
  return { colour: mk(a, true, THREE.LinearFilter), info: mk(b, false, THREE.NearestFilter), css: d => { const l = layers.find(x => x[1] > d) ?? layers.at(-1); return L[l[2]][0]; } };
}
