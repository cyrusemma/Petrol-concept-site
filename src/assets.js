import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
// Photo-scanned CC0 material and sky captures from polyhaven.com, packed small. *_n.jpg holds normal XY plus height (rock) or roughness (metal).
const base = import.meta.env.BASE_URL + 'tex/';
const img = n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Could not load ' + n)); i.src = base + n; });
export const ROCKS = ['shale', 'silt', 'sand', 'lime'];

export async function loadAssets(coarse, aniso, tick) {
  const names = [...ROCKS.flatMap(r => [r + '_c.webp', r + '_n.jpg']), ...['bed', 'steel', 'hull', 'grain'].flatMap(r => [r + '_c.webp', r + '_n.jpg']), 'sea_n.jpg', 'dawn_pano.jpg', 'dawn_view.jpg', 'dusk_pano.jpg', 'dusk_view.jpg'];
  let done = 0; const total = names.length + 2, step = x => { tick(++done / total); return x; };
  const hdr = new HDRLoader(), env = n => hdr.loadAsync(base + n).then(t => { t.mapping = THREE.EquirectangularReflectionMapping; return step(t); });
  const [pics, dawnEnv, duskEnv] = await Promise.all([Promise.all(names.map(n => img(n).then(step))), env('dawn.hdr'), env('dusk.hdr')]);
  const I = Object.fromEntries(names.map((n, i) => [n, pics[i]])), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
  const pixels = (im, s, flip, wash = 0) => { cv.width = cv.height = s; g.setTransform(1, 0, 0, flip ? -1 : 1, 0, flip ? s : 0); g.globalAlpha = 1; if (wash) { g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); g.globalAlpha = 1 - wash; } g.drawImage(im, 0, 0, s, s); return g.getImageData(0, 0, s, s).data; };
  const finish = (t, srgb, a = aniso) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = a; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const S = coarse ? 512 : 1024;
  const stack = (sfx, srgb) => { const d = new Uint8Array(S * S * 4 * ROCKS.length); ROCKS.forEach((r, i) => d.set(pixels(I[r + sfx], S, true), i * S * S * 4)); return finish(new THREE.DataArrayTexture(d, S, S, ROCKS.length), srgb); };
  const flat = (d, s, srgb) => finish(new THREE.DataTexture(new Uint8Array(d), s, s), srgb);
  const metal = (n, s, wash) => { const c = flat(pixels(I[n + '_c.webp'], s, true, wash), s, true), p = pixels(I[n + '_n.jpg'], s, true), nr = new Uint8Array(p), ro = new Uint8Array(p.length);
    for (let i = 0; i < p.length; i += 4) { const x = p[i] / 127.5 - 1, y = p[i + 1] / 127.5 - 1; nr[i + 2] = 127.5 + 127.5 * Math.sqrt(Math.max(0, 1 - x * x - y * y)); ro[i] = ro[i + 1] = ro[i + 2] = p[i + 2]; ro[i + 3] = 255; } return { map: c, normal: flat(nr, s), rough: flat(ro, s) }; };
  const pano = n => { const t = new THREE.Texture(I[n]); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
  return { rockC: stack('_c.webp', true), rockN: stack('_n.jpg', false), bed: metal('bed', 512, 0), steel: metal('steel', S === 512 ? 512 : 768, .58), paint: metal('steel', 512, .76), hull: metal('hull', S === 512 ? 512 : 768, 0),
    grainC: flat(pixels(I['grain_c.webp'], 512, true), 512, true), grainN: flat(pixels(I['grain_n.jpg'], 512, true), 512), sea: flat(pixels(I['sea_n.jpg'], 512, true), 512),
    dawn: { pano: pano('dawn_pano.jpg'), view: pano('dawn_view.jpg'), env: dawnEnv }, dusk: { pano: pano('dusk_pano.jpg'), view: pano('dusk_view.jpg'), env: duskEnv } };
}
