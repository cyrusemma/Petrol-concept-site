import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadAssets } from './assets.js';
import meta from './textures.json';
import { NOISE, SKY } from './glsl.js';
import { strataTextures, D0, D1 } from './strata.js';
import { SEABED, SHOES, PAY, PERF, lastShoe } from './physics.js';

const U = 10;                                    // metres per world unit
export const Y = d => -d / U;
const HOLES = [1.75, 1.5, 1.25, 1.02, .82];      // exaggerated hole radii, stepping down with each casing string
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

export async function createWorld(canvas, coarse, tick = () => {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12; renderer.shadowMap.enabled = !coarse; renderer.shadowMap.type = THREE.PCFShadowMap;
  const A = await loadAssets(coarse, Math.min(8, renderer.capabilities.getMaxAnisotropy()), tick);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, .1, 900);
  scene.fog = new THREE.FogExp2(0x0b3a40, .0);
  const pm = new THREE.PMREMGenerator(renderer); const studio = pm.fromScene(new RoomEnvironment(), .04).texture, envDawn = pm.fromEquirectangular(A.dawn.env).texture, envDusk = pm.fromEquirectangular(A.dusk.env).texture; scene.environment = studio;
  const key = new THREE.DirectionalLight(0xfff0d8, 2.2); scene.add(key, key.target); key.castShadow = !coarse; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0006; key.shadow.normalBias = .03; { const c = key.shadow.camera; c.left = c.bottom = -17; c.right = c.top = 17; c.near = 1; c.far = 110; }
  const time = { value: 0 }, tex = strataTextures();
  const cache = new Map();
  // Every painted or steel part gets real surface wear, tinted by its own colour.
  const std = (color, metalness = .1, roughness = .6, o = {}) => { const k = JSON.stringify([color, metalness, roughness, Object.keys(o).length ? [o.side, o.emissive, o.skin] : 0]); if (cache.has(k)) return cache.get(k);
    const { skin, ...rest } = o, t = skin === 'hull' ? A.hull : metalness > .5 ? A.steel : A.paint, m = new THREE.MeshStandardMaterial({ color, metalness, roughness: Math.min(1, roughness * 1.75), map: t.map, roughnessMap: t.rough, normalMap: t.normal, normalScale: new THREE.Vector2(.7, .7), ...rest }); cache.set(k, m); return m; };
  // Box-projected UVs, so one texture scale fits every part.
  const boxUV = (g, k = .3) => { if (!g.attributes.normal) return g; const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i)); if (y > x && y > z) { uv[i * 2] = p.getX(i) * k; uv[i * 2 + 1] = p.getZ(i) * k; } else { uv[i * 2] = (x > z ? p.getZ(i) : p.getX(i)) * k; uv[i * 2 + 1] = p.getY(i) * k; } } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };
  // Collapse a group of parts into one mesh per material: far fewer draw calls.
  const bake = (group, keep = []) => { group.updateMatrixWorld(true); const inv = group.matrixWorld.clone().invert(), by = new Map(), gone = []; group.traverse(m => { if (!m.isMesh || m.isInstancedMesh || keep.some(k => k === m || k === m.parent)) return; const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(inv.clone().multiply(m.matrixWorld)); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); boxUV(g); (by.get(m.material) ?? by.set(m.material, []).get(m.material)).push(g); gone.push(m); });
    gone.forEach(m => m.removeFromParent()); by.forEach((gs, mat) => { const m = new THREE.Mesh(mergeGeometries(gs), mat); m.castShadow = m.receiveShadow = true; group.add(m); }); };
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = scene) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };

  // ── sky and sea ─────────────────────────────────────────
  const waterU = { value: new THREE.Color() }, underU = { value: 0 };
  const az = a => new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)); const SUN = { dawn: az(.50).setY(.16), dusk: az(-.34).setY(.10) };
  const skyU = { uSun: { value: SUN.dawn.clone() }, uDusk: { value: 0 }, uTime: time, uPano: { value: A.dawn.pano }, uView: { value: A.dawn.view }, uSunU: { value: meta.dawn.sun } };
  const dome = add(new THREE.SphereGeometry(700, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...skyU, uW: waterU, uUn: underU },
    vertexShader: `varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 d;uniform vec3 uW;uniform float uUn,uTime;${NOISE}${SKY}void main(){vec3 n=normalize(d);if(uUn>.5){float a=n.x*7.+n.y*3.;float sh=vn(vec3(a*3.,uTime*.12,1.))*vn(vec3(a*8.,uTime*.2,4.));vec3 w=uW*(1.+1.2*smoothstep(-.02,.5,n.y))+uW*sh*3.*smoothstep(-.3,.5,n.y);gl_FragColor=vec4(w,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\nreturn;}vec3 c=skyView(n);gl_FragColor=vec4(c,1.);#include <tonemapping_fragment>\n#include <colorspace_fragment>}`.replace(/#include/g, '\n#include') }));
  const seaU = { ...skyU, uSea: { value: A.sea }, uDeep: { value: new THREE.Color(0x04292f) } };
  const sea = add(new THREE.PlaneGeometry(900, 900, coarse ? 160 : 260, coarse ? 160 : 260).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: seaU,
    vertexShader: `uniform float uTime;varying vec3 w;void main(){vec3 p=position;float r=length(p.xz);
      p.xz*=mix(.12,1.,smoothstep(0.,450.,r));
      float f=exp(-length(p.xz)*.012);p.y+=f*(.22*sin(p.x*.35+uTime*.9)+.16*sin(p.z*.5-p.x*.2+uTime*1.1)+.09*sin(p.x*.9+p.z*.8+uTime*1.7));
      w=p;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float uTime;uniform vec3 uDeep;varying vec3 w;${NOISE}${SKY}
      uniform sampler2D uSea;
      vec2 sl(vec2 p,float s,vec2 v){return texture2D(uSea,p*s+v*uTime).rg*2.-1.;}
      void main(){vec3 v=normalize(cameraPosition-w);float dist=length(cameraPosition-w);vec2 p=w.xz;mat2 R=mat2(.8,.6,-.6,.8);
      vec2 s=sl(p,.011,vec2(.004,.003))*.42+sl(R*p,.037,vec2(-.007,.009))*.40+sl(p.yx,.12,vec2(.016,-.012))*.30+sl(R*p.yx,.41,vec2(-.03,.026))*.18*smoothstep(90.,10.,dist);
      float calm=1./(1.+dist*.006);vec3 n=normalize(vec3(-s.x*.20*calm,1.,-s.y*.20*calm));float a=texture2D(uSea,p*.037).b;
      vec3 sunD=normalize(uSun),col;vec3 sunC=mix(vec3(1.,.80,.52),vec3(1.,.55,.28),uDusk);
      if(gl_FrontFacing){float fr=.02+.98*pow(1.-max(dot(n,v),0.),5.);vec3 r=reflect(-v,n);r.y=sqrt(r.y*r.y+.012);
        vec3 body=mix(vec3(.004,.030,.038),vec3(.010,.105,.105),smoothstep(.35,.85,a))*mix(1.,.45,uDusk);
        body+=vec3(.02,.14,.12)*pow(max(dot(-v,vec3(sunD.x,0.,sunD.z)),0.),3.)*smoothstep(.0,.6,length(s))*mix(1.,.3,uDusk);
        col=mix(body,skyPano(r),fr);float sd=max(dot(normalize(r),sunD),0.);col+=sunC*(pow(sd,520.)*7.+pow(sd,70.)*.22);
        col=mix(col,skyPano(normalize(vec3(-v.x,.015,-v.z))),smoothstep(140.,440.,dist)*.8);}
      else{float win=smoothstep(.45,.85,abs(dot(n,v)));col=mix(vec3(.02,.17,.19),mix(vec3(.45,.85,.82),vec3(.9,.5,.3),uDusk),win*(.4+.7*a));}
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));

  // ── the vessel ──────────────────────────────────────────
  const ship = new THREE.Group(); scene.add(ship);
  const beams = [], tmp = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
  const beam = (a, b, r = .05, set = beams) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p);
    tmp.position.copy(p).addScaledVector(d, .5); tmp.quaternion.setFromUnitVectors(up, d.clone().normalize()); tmp.scale.set(r, d.length(), r); tmp.updateMatrix(); set.push(tmp.matrix.clone()); };
  const flush = (set, mat, parent) => { const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), mat, set.length); set.forEach((x, i) => m.setMatrixAt(i, x)); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const hullPart = (y0, y1, mat, g) => { const s = new THREE.Shape(); s.moveTo(-12, -2); s.lineTo(8, -2); s.quadraticCurveTo(12.5, -1.6, 14.5, 0); s.quadraticCurveTo(12.5, 1.6, 8, 2); s.lineTo(-12, 2); s.quadraticCurveTo(-12.6, 0, -12, -2);
    const geo = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 16, steps: 4 }).rotateX(-Math.PI / 2);
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const h = p.getY(i) + y0, x = p.getX(i); if (x > 6) p.setX(i, x + (x - 6) * h * .06); } geo.computeVertexNormals(); return add(geo, mat, 0, y0, 0, g); };
  hullPart(-1, .15, std(0x9c3a2a, .1, .55), ship); hullPart(.15, 1.7, std(0xffffff, .1, .5, { skin: 'hull' }), ship); hullPart(1.7, 1.78, std(0x58706a, .1, .8), ship);
  const white = std(0xe9ebe4, .05, .5), yellow = std(0xd9a020, .15, .55), glass = std(0x0d1f24, .6, .15), grey = std(0x8d9a96, .4, .5);
  add(new THREE.BoxGeometry(3, 2.2, 3.2), white, 8.4, 2.9, 0, ship); add(new THREE.BoxGeometry(2.2, .8, 3.8), white, 8.7, 4.4, 0, ship); add(new THREE.BoxGeometry(2.24, .3, 3.84), glass, 8.7, 4.5, 0, ship);
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(3.04, .12, 3.24), glass, 8.4, 2.2 + i * .45, 0, ship);
  add(new THREE.CylinderGeometry(1.7, 1.5, .12, 8), std(0x2f6d5c, .1, .7), 11.6, 4.6, 0, ship); beam([11.6, 1.8, 0], [11.6, 4.6, 0], .16); beam([10, 1.8, 1], [11.6, 4.5, 1.2]); beam([10, 1.8, -1], [11.6, 4.5, -1.2]);
  [-9, 4.6].forEach((x, i) => { const z = i ? -1.5 : 1.5; beam([x, 1.7, z], [x, 4, z], .2); beam([x, 4, z], [x + (i ? -4 : 4.4), 6, z], .07); beam([x, 3.4, z], [x + (i ? -4 : 4.4), 6, z], .05); beam([x + (i ? -4 : 4.4), 6, z], [x + (i ? -4 : 4.4), 4, z], .02); });
  flush(beams, yellow, ship);
  const drillKit = new THREE.Group(), prodKit = new THREE.Group(); ship.add(drillKit, prodKit);
  { const b = [], H = 10, n = 9, w = y => 1.35 - .95 * (y / H); add(new THREE.BoxGeometry(4, 1.1, 3.2), grey, 0, 2.3, 0, drillKit);
    for (let i = 0; i < n; i++) { const y0 = H * i / n, y1 = H * (i + 1) / n, a = w(y0), c = w(y1), B = 2.8;
      const P = (r, y) => [[-r, y + B, -r], [r, y + B, -r], [r, y + B, r], [-r, y + B, r]], p = P(a, y0), q = P(c, y1);
      for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; beam(p[j], q[j], .07, b); beam(q[j], q[k], .04, b); beam(p[j], q[k], .035, b); beam(p[k], q[j], .035, b); } }
    beam([0, 3, 0], [0, 12.6, 0], .06, b); flush(b, std(0xd9ddd2, .3, .5), drillKit); add(new THREE.BoxGeometry(.7, .9, .6), yellow, 0, 8, 0, drillKit); add(new THREE.BoxGeometry(1, .4, 1), yellow, 0, 12.9, 0, drillKit);
    for (let i = 0; i < 9; i++) add(new THREE.CylinderGeometry(.13, .13, 5, 8).rotateZ(Math.PI / 2), grey, -5.6, 1.95, -1.3 + i * .32, drillKit); }
  { const b = []; let r = 3; const q = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 6; i++) { const x = -10 + i * 2.7; for (const z of [-1.1, 1.1]) { const h = 1 + q() * 1.3; add(new THREE.BoxGeometry(2, .1, 1.7), grey, x, 2.6, z, prodKit); add(new THREE.BoxGeometry(2, .1, 1.7), grey, x, 2.6 + h, z, prodKit);
      for (const dx of [-.95, .95]) for (const dz of [-.8, .8]) beam([x + dx, 1.7, z + dz], [x + dx, 2.7 + h, z + dz], .05, b);
      add(new THREE.CapsuleGeometry(.36, 1, 6, 14).rotateZ(Math.PI / 2), q() > .4 ? white : std(0xb9793a, .3, .4), x, 3.1, z, prodKit); if (q() > .4) add(new THREE.CylinderGeometry(.22, .22, 1.7, 12), white, x + .3, 3.4 + h, z, prodKit); } }
    for (let i = 0; i < 6; i++) beam([-11.5, 2.2 + i * .1, -.35 + i * .14], [6, 2.2 + i * .1, -.35 + i * .14], .05, b);
    for (const [x, z] of [[-.3, -.3], [.3, -.3], [0, .3]]) beam([-11.3 + x, 1.7, z], [-13.8 + x * .3, 10, z * .3], .06, b); flush(b, std(0xc9cec4, .3, .5), prodKit); }
  bake(drillKit); bake(prodKit); bake(ship, [drillKit, prodKit]);
  // deck lights, for the return at dusk
  const lampGeo = new THREE.BufferGeometry(); { const a = []; for (let i = 0; i < 90; i++) a.push(-11 + (i * .618 % 1) * 21, 2 + (i * .377 % 1) * 2.6, (i % 2 ? 2 : -2) * (.6 + .4 * (i * .73 % 1))); lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); }
  const lamps = new THREE.Points(lampGeo, new THREE.PointsMaterial({ color: 0xffd9a0, size: .32, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); ship.add(lamps);

  // ── water column: riser, BOP, marine snow ──────────────────
  const riser = new THREE.Group(); scene.add(riser);
  const open = (r, h) => new THREE.CylinderGeometry(r, r, h, 40, 1, true, Math.PI / 2, Math.PI); // back half only
  const full = add(new THREE.CylinderGeometry(.42, .42, 116, 24), std(0xb8c2bd, .5, .4), 0, -57, 0, riser);
  const joints = new THREE.InstancedMesh(new THREE.CylinderGeometry(.62, .62, 2.5, 28), std(0xffffff, .05, .55), 40), flanges = new THREE.InstancedMesh(new THREE.CylinderGeometry(.78, .78, .16, 28), std(0x6f7b78, .8, .35), 40);
  for (let i = 0; i < 40; i++) { tmp.quaternion.identity(); tmp.scale.setScalar(1); tmp.position.set(0, -2.2 - i * 2.8, 0); tmp.updateMatrix(); joints.setMatrixAt(i, tmp.matrix); joints.setColorAt(i, new THREE.Color(i % 5 ? 0xb8602a : 0xcfcdbf)); tmp.position.y -= 1.38; tmp.updateMatrix(); flanges.setMatrixAt(i, tmp.matrix); }
  joints.frustumCulled = flanges.frustumCulled = false; riser.add(joints, flanges);
  const bop = new THREE.Group(); bop.position.y = Y(SEABED); scene.add(bop);
  { const b = [], steel = std(0x59656a, .8, .35); for (const [y, r, h] of [[.4, .75, .8], [1.1, 1, .5], [3.9, .95, 1], [5, .6, .9], [5.9, .8, .3]]) add(new THREE.CylinderGeometry(r, r, h, 28), steel, 0, y, 0, bop);
    for (let i = 0; i < 4; i++) { const y = 1.7 + i * .55; add(new THREE.BoxGeometry(1.5, .42, 1.3), steel, 0, y, 0, bop); for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(.27, .27, 1.1, 18).rotateZ(Math.PI / 2), i % 2 ? yellow : std(0xb23a22, .2, .45), s * 1.25, y, 0, bop); add(new THREE.CylinderGeometry(.33, .33, .14, 18).rotateZ(Math.PI / 2), steel, s * 1.8, y, 0, bop); } }
    for (const x of [-2.1, 2.1]) for (const z of [-1.5, 1.5]) beam([x, 0, z], [x, 6, z], .1, b);
    for (const y of [.6, 3.2, 6]) { for (const z of [-1.5, 1.5]) beam([-2.1, y, z], [2.1, y, z], .08, b); for (const x of [-2.1, 2.1]) beam([x, y, -1.5], [x, y, 1.5], .08, b); }
    beam([-2.1, .6, -1.5], [2.1, 3.2, -1.5], .05, b); beam([2.1, 3.2, -1.5], [-2.1, 6, -1.5], .05, b);
    beam([-.9, 1.2, .9], [-.9, 7, .4], .08, b); beam([.9, 1.2, .9], [.9, 7, .4], .08, b); flush(b, yellow, bop); }
  full.geometry && boxUV(full.geometry); boxUV(joints.geometry); boxUV(flanges.geometry); bake(bop);
  const snowN = coarse ? 500 : 1100, snowA = new Float32Array(snowN * 3).map((_, i) => [Math.random() * 44 - 22, Math.random() * 36, Math.random() * 30 - 17][i % 3]);
  const snow = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(snowA, 3)), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: time, uY: { value: 0 }, uA: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `uniform float uTime,uY,uPx;varying float a;void main(){vec3 p=position;p.y=uY-18.+mod(p.y-uTime*.18-uY,36.);p.x+=.4*sin(uTime*.3+position.z);vec4 m=viewMatrix*vec4(p,1.);a=smoothstep(34.,8.,-m.z)*step(p.y,-.5)*smoothstep(-120.2,-119.,p.y);gl_PointSize=uPx*(18.+22.*fract(position.x*7.))/-m.z;gl_Position=projectionMatrix*m;}`,
    fragmentShader: `uniform float uA;varying float a;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(.8,.95,.9,smoothstep(.5,.0,r)*a*uA);}` })); snow.frustumCulled = false; scene.add(snow);

  // ── the rock ────────────────────────────────────────────
  const rockU = { uRC: { value: A.rockC }, uRN: { value: A.rockN }, uMean: { value: ['shale', 'silt', 'sand', 'lime'].map(k => new THREE.Vector3(...meta.mean[k])) }, uTime: time, uCol: { value: tex.colour }, uInfo: { value: tex.info }, uBit: { value: Y(1200) }, uFocus: { value: 0 }, uShoes: { value: new THREE.Vector4(...SHOES.map(Y)) },
    uPerf: { value: 0 }, uLamp: { value: 1 }, uOwc: { value: PAY.owc }, uFlash: { value: 0 }, uPerfY: { value: new THREE.Vector2(PERF.top, PERF.base) } };
  const ROWS = coarse ? 220 : 340, SPAN = 46, STEP = SPAN / ROWS;
  const prof = []; for (let i = 34; i >= 0; i--) prof.push([-1, (i / 34) ** 2.2 * 44]); for (let i = 1; i < 28; i++) prof.push([0, Math.PI + Math.PI * i / 28]); for (let i = 0; i <= 34; i++) prof.push([1, (i / 34) ** 2.2 * 44]);
  const rg = new THREE.BufferGeometry(); { const pos = [], idx = [], W = prof.length; for (let r = 0; r <= ROWS; r++) for (const [k, v] of prof) pos.push(k, SPAN / 2 - r * STEP, v); for (let r = 0; r < ROWS; r++) for (let i = 0; i < W - 1; i++) { const a = r * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); } rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); }
  const STR = `uniform sampler2D uCol,uInfo;uniform highp sampler2DArray uRC,uRN;
    float depthAt(vec3 p){float x=abs(p.x);float s=smoothstep(1.,14.,x);float f=s*(14.*sin(p.x*.13+.6)+10.*sin(p.x*.05-p.y*.02)-5.6);
      f+=(p.x<-7.5-(p.y-floor(p.y/60.)*60.-30.)*.18?-17.:0.); f+=(vn(vec3(p.x*.5,p.y*.6,1.))-.5)*3.5; return -p.y*10.+f;}
    vec2 su(float d){return vec2((d-${D0}.)/${D1 - D0}.,.5);}`;
  const rock = add(rg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: rockU,
    vertexShader: `uniform float uBit;uniform vec4 uShoes;varying vec3 w;varying float vIn,vU;${NOISE}${STR}
      float hole(float y){float r=${HOLES[0]};for(int i=0;i<4;i++){float s=i==0?uShoes.x:i==1?uShoes.y:i==2?uShoes.z:uShoes.w;float n=i==0?${HOLES[1]}:i==1?${HOLES[2]}:i==2?${HOLES[3]}:${HOLES[4]};r=mix(n,r,smoothstep(s-.35,s,y));}
        return r*smoothstep(uBit-.1,uBit+.45,y);}
      void main(){vec3 p=position;p.y+=modelMatrix[3].y;float R=hole(p.y);vec3 q;vIn=0.;
        vU=sign(p.x)*(R+p.z);if(abs(p.x)>.5)q=vec3(vU,p.y,0.);else{vU=(p.z-4.712389)*R;q=vec3(R*cos(p.z),p.y,R*sin(p.z));vIn=R>0.05?1.:0.;}
        float hard=texture2D(uInfo,su(depthAt(q))).g;float edge=smoothstep(0.,.5,abs(p.x)>.5?p.z:0.);
        float dd=depthAt(q);vec4 inf=texture2D(uInfo,su(dd));float hh=textureLod(uRN,vec3(vec2(vU,-dd*.1)*.15+vec2(fract(inf.b*37.3),fract(inf.b*91.7)),floor(inf.r*4.25+.5)),2.5).b;q.z+=edge*((hard-.5)*.7+(hh-.5)*.55+(fbm(vec3(q.xy*.5,2.))-.45)*.8);
        if(q.y>${Y(SEABED)}.){q.z+=0.;q.y=${Y(SEABED)}.+.0;}
        w=q;gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`,
    fragmentShader: `uniform float uTime,uBit,uFocus,uPerf,uLamp,uOwc,uFlash;uniform vec2 uPerfY;varying vec3 w;varying float vIn,vU;${NOISE}${STR}
      uniform vec3 uMean[4];
      void main(){float d=depthAt(w);vec2 u=su(d);vec4 info=texture2D(uInfo,u);float ty=floor(info.r*4.25+.5);vec3 tint=texture2D(uCol,u).rgb;
        vec3 v=normalize(cameraPosition-w),B=vec3(0.,1.,0.),N0=vIn>.5?normalize(vec3(-w.x,0.,-w.z)):vec3(0.,0.,1.),T=normalize(cross(B,N0));
        vec2 q0=vec2(vU,-d*.1)*.15,gx=dFdx(q0),gy=dFdy(q0);if(dot(gx,gx)>.02)gx=vec2(.002,0.);if(dot(gy,gy)>.02)gy=vec2(0.,.002);
        vec2 uv=q0+vec2(fract(info.b*37.3),fract(info.b*91.7));
        float h=textureGrad(uRN,vec3(uv,ty),gx,gy).b;uv+=vec2(dot(v,T),dot(v,B))/max(dot(v,N0),.4)*(h-.6)*.028;
        vec3 nh=textureGrad(uRN,vec3(uv,ty),gx,gy).rgb;h=nh.b;vec2 fine=textureGrad(uRN,vec3(uv*5.7+.3,ty),gx*5.7,gy*5.7).rg*2.-1.;
        vec3 alb=textureGrad(uRC,vec3(uv,ty),gx,gy).rgb;vec3 mu=ty<.5?uMean[0]:ty<1.5?uMean[1]:ty<2.5?uMean[2]:uMean[3];
        vec3 det=alb/mu;float lum=dot(det,vec3(.3,.55,.15));vec3 c=tint*mix(vec3(lum),det,.55)*mix(.92,.72,step(2.5,ty));
        float broad=fbm(vec3(vU*.16,d*.045,3.));c*=.72+.62*broad;
        vec3 gN=normalize(cross(dFdx(w),dFdy(w)));if(dot(gN,v)<0.)gN=-gN;vec3 Nm=normalize(mix(N0,gN,.35));
        vec2 nx=(nh.rg*2.-1.)*1.05+fine*.32;vec3 n=normalize(Nm+T*nx.x+B*nx.y);
        float pay=smoothstep(${PAY.top}.,${PAY.top + 1}.,d)*smoothstep(uOwc+2.,uOwc-2.,d)*step(1.5,ty)*step(ty,2.5);
        float soak=pay*smoothstep(.75,.25,h+.5*(fbm(w*.9)-.45));c=mix(c,c*vec3(.20,.12,.07),soak*.92);
        float wet=soak*.9+vIn*.35;
        vec3 glow=vec3(0.);
        if(uPerf>.005||uFlash>.005)for(int i=0;i<4;i++){float py=-(mix(uPerfY.x,uPerfY.y,float(i)/3.))/10.;float t=(abs(w.x)-.6)/(3.4*max(uPerf,.001));float r=.17*(1.-t*.85)+.07*(h-.5);
          float m=smoothstep(r,r-.05,abs(w.y-py))*step(t,1.)*step(.01,uPerf);c=mix(c,vec3(.012,.006,.003),m);wet=max(wet,m);
          glow+=vec3(8.,3.6,1.)*uFlash*exp(-abs(w.y-py)*5.)*exp(-abs(w.x)*.45);}
        vec3 L=normalize(vec3(-.72,.62,.42));vec2 Lt=vec2(dot(L,T),dot(L,B));float hs=textureGrad(uRN,vec3(uv+Lt*.022,ty),gx,gy).b;float sh=1.-.75*smoothstep(.02,.30,hs-h);
        float df=max(dot(n,L),0.)*sh*(vIn>.5?.55:1.);vec3 lp=vec3(1.2,uFocus-.3,5.);vec3 ld=lp-w;float la=1./(1.+dot(ld,ld)*.028);vec3 ln=normalize(ld);float dl=max(dot(n,ln),0.)*la;
        float ao=mix(.38,1.,smoothstep(0.,.75,h))*mix(1.,.62,vIn);
        float gl=mix(14.,70.,wet),sp=(pow(max(dot(n,normalize(L+v)),0.),gl)*sh+pow(max(dot(n,normalize(ln+v)),0.),gl)*la*1.6)*mix(.05,.55,wet);
        vec3 col=c*(vec3(1.,.93,.82)*df*2.25+vec3(1.,.74,.46)*dl*1.9*uLamp+mix(vec3(.10,.12,.14),vec3(.22,.26,.30),n.y*.5+.5)*ao)+sp*vec3(1.,.88,.7)+c*glow*6.+glow*.25;
        vec2 q=(w.xy-vec2(0.,uFocus))/vec2(20.,10.);col*=mix(.08,1.,exp(-dot(q,q)*1.2));
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` })); rock.frustumCulled = false;
  const bed = add(new THREE.PlaneGeometry(260, 130, 120, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9fb0a0, roughness: 1, map: A.bed.map, normalMap: A.bed.normal, normalScale: new THREE.Vector2(1.6, 1.6) }), 0, Y(SEABED), -65.1);
  { const p = bed.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const near = smooth(6, 30, Math.hypot(x, z - 65)); p.setY(i, near * (1.4 * Math.sin(x * .11) * Math.cos(z * .09) + .5 * Math.sin(x * .37 + z * .3))); } bed.geometry.computeVertexNormals(); const uv = bed.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * .11, p.getZ(i) * .11); }

  // ── casing, string, bit, tools ──────────────────────────────
  const steel = std(0x56615f, .85, .58, { side: THREE.DoubleSide }), cement = std(0xa9a79c, 0, .95, { side: THREE.DoubleSide }), pipeMat = std(0xaab2b2, .9, .3);
  const casings = [...SHOES, 3520].map((shoe, i) => { const g = new THREE.Group(), r = HOLES[i], map = A.steel.map.clone(), rough = A.steel.rough.clone(), wall = new THREE.MeshStandardMaterial({ color: 0x8b9694, metalness: .8, roughness: .95, map, roughnessMap: rough, side: THREE.DoubleSide }); const a = new THREE.Mesh(open(r - .13, 1), wall), c = new THREE.Mesh(open(r - .02, 1), cement);
    const rim = new THREE.BoxGeometry(.075, 1, .06); for (const s of [-1, 1]) { const m = new THREE.Mesh(rim, std(0x97a3a1, .85, .5)); m.position.x = s * (r - .13); g.add(m); } g.add(a, c); scene.add(g);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(r - .08, r - .02, .5, 40, 1, true, Math.PI / 2, Math.PI), std(0x3f4a4c, .9, .4, { side: THREE.DoubleSide })); scene.add(collar); return { g, collar, shoe, maps: [map, rough], turn: r * .9 }; });
  const string = new THREE.Group(); scene.add(string);
  const PIPE = 70; add(new THREE.CylinderGeometry(.24, .24, PIPE, 20), pipeMat, 0, PIPE / 2 + 7, 0, string);
  for (let i = 0; i < 20; i++) add(new THREE.CylinderGeometry(.33, .33, .55, 20), std(0x6d7778, .9, .35), 0, 9 + i * 3, 0, string);
  add(new THREE.CylinderGeometry(.42, .42, 5.4, 24), std(0x7f8a8b, .92, .28), 0, 4.2, 0, string);
  const blade = (y, h, r) => { for (let k = 0; k < 4; k++) { const pts = []; for (let i = 0; i <= 16; i++) { const a = k * Math.PI / 2 + i / 16 * 2.2; pts.push(new THREE.Vector3(Math.cos(a) * r, y + h * i / 16, Math.sin(a) * r)); } add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, .13, 6), std(0x4a5557, .85, .4), 0, 0, 0, string); } };
  blade(2.2, 1.3, .5); blade(5, 1.3, .5);
  const bit = new THREE.Group(); string.add(bit);
  { const body = new THREE.LatheGeometry([[0, -.55], [.25, -.5], [.45, -.3], [.55, 0], [.5, .4], [.36, .75], [.36, 1.6], [0, 1.6]].map(p => new THREE.Vector2(...p)), 32); add(body, std(0x2f393b, .85, .4), 0, 0, 0, bit);
    const cg = new THREE.CylinderGeometry(.095, .095, .07, 16).rotateX(Math.PI / 2), cm = std(0x0d1112, .3, .12), bm = std(0xb08a4a, .8, .4), cut = new THREE.InstancedMesh(cg, cm, 6 * 9); let n = 0;
    for (let k = 0; k < 6; k++) { const A = k * Math.PI / 3; const prof = t => { const a = t * 1.75; return [.12 + .72 * Math.sin(Math.min(a, 1.57)), -.72 * Math.cos(Math.min(a, 1.57)) + Math.max(0, a - 1.57) * 1.1 + .05]; };
      for (let i = 0; i < 9; i++) { const [r, y] = prof(i / 8), [r2, y2] = prof(Math.min(1, i / 8 + .06)); const m = add(new THREE.BoxGeometry(.24, .24, .16), bm, 0, 0, 0, bit), tw = A + i * .05; m.position.set(Math.cos(tw) * (r - .1), y + .07, Math.sin(tw) * (r - .1)); m.rotation.set(0, -tw, Math.atan2(y2 - y, r2 - r));
        tmp.position.set(Math.cos(tw) * r - Math.sin(tw) * .1, y, Math.sin(tw) * r + Math.cos(tw) * .1); tmp.rotation.set(0, -tw, 0); tmp.scale.setScalar(1); tmp.updateMatrix(); cut.setMatrixAt(n++, tmp.matrix); } } bit.add(cut); }
  boxUV(bit.children.at(-1).geometry); bake(bit); { bit.removeFromParent(); bake(string); string.add(bit); }
  const tool = new THREE.Group(); scene.add(tool);
  { add(new THREE.CylinderGeometry(.03, .03, 60, 8), std(0x1b2223, .5, .5), 0, 34, 0, tool); add(new THREE.CylinderGeometry(.3, .3, 8, 24), std(0xc9d0ce, .85, .25), 0, 0, 0, tool); add(new THREE.ConeGeometry(.3, .7, 24).rotateX(Math.PI), std(0x2c3638, .8, .4), 0, -4.35, 0, tool);
    [[2.8, 0x4e9a55], [.8, 0xc8452f], [-1.2, 0x2f66b3], [-3, 0xe9b321]].forEach(([y, c]) => add(new THREE.CylinderGeometry(.325, .325, .7, 24), std(c, .1, .45, { emissive: c, emissiveIntensity: .35 }), 0, y, 0, tool)); }
  bake(tool); const gun = new THREE.Group(); gun.position.y = Y(PERF.mid); scene.add(gun);
  { add(new THREE.CylinderGeometry(.27, .27, 5.4, 24), std(0x4a5254, .85, .35), 0, 0, 0, gun); add(new THREE.CylinderGeometry(.03, .03, 50, 8), std(0x1b2223, .5, .5), 0, 27, 0, gun); for (let i = 0; i < 16; i++) { const a = i * 1.05; add(new THREE.SphereGeometry(.085, 12, 8), std(0xe9b321, .3, .4), Math.cos(a) * .24, -2.3 + i * .3, Math.sin(a) * .24, gun); } }
  bake(gun); const jets = new THREE.Group(), jetMat = new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); gun.add(jets);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const m = add(new THREE.ConeGeometry(.16, 4, 12, 1, true).translate(0, 2, 0).rotateZ(-s * Math.PI / 2), jetMat, 0, 1.5 - i, .05, jets); m.userData.s = s; }

  // ── mud, cuttings, kicks and losses ─────────────────────────
  const mudN = coarse ? 420 : 900, mA = new Float32Array(mudN * 4).map(() => Math.random());
  const mudU = { uTime: time, uBit: rockU.uBit, uKick: { value: 0 }, uLoss: { value: 0 }, uA: { value: 0 }, uPx: snow.material.uniforms.uPx, uR: { value: 1 } };
  const mud = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(mudN * 3), 3)).setAttribute('s', new THREE.BufferAttribute(mA, 4)), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: mudU,
    vertexShader: `attribute vec4 s;uniform float uTime,uBit,uKick,uLoss,uPx,uR;varying vec3 c;varying float a,g;void main(){
      float gas=step(s.w,uKick*.55),lost=step(s.w,uLoss*.6)*(1.-gas);float h=fract(s.x+uTime*(.10+.05*s.y+gas*.12));
      float th=3.14159+3.14159*s.z;float R=mix(.5,uR-.12,s.y);vec3 p=vec3(R*cos(th),uBit-.4+h*17.,R*sin(th)*.9);
      if(lost>.5){float o=fract(s.x+uTime*.16);float sd=s.z>.5?1.:-1.;p=vec3(sd*(uR*.7+o*5.5),uBit+.5+s.y*6.+(s.x-.5)*o*3.,.35);h=o;}
      p.x+=gas*.15*sin(uTime*5.+s.x*40.);vec4 m=viewMatrix*vec4(p,1.);g=gas;
      c=mix(mix(vec3(.36,.24,.14),vec3(.72,.60,.40),s.w),vec3(1.,.95,.82),gas);a=smoothstep(0.,.05,h)*smoothstep(1.,.7,h);
      gl_PointSize=uPx*(mix(24.,64.,s.x*s.x)+gas*120.*(.4+h))/-m.z;gl_Position=projectionMatrix*m;}`,
    fragmentShader: `uniform float uA;varying vec3 c;varying float a,g;void main(){float r=length(gl_PointCoord-.5)*2.;float solid=smoothstep(1.,.75,r);float ring=smoothstep(1.,.85,r)*(.18+.9*smoothstep(.5,.95,r));
      float l=.75+.5*(1.-gl_PointCoord.y);gl_FragColor=vec4(c*l,mix(solid,ring,g)*a*uA);}` })); mud.frustumCulled = false; scene.add(mud);

  // ── production tubing: real flow regimes, driven by gas fraction ─────
  const flowU = { uTime: time, uGas: { value: 0 }, uV: { value: 1 }, uHas: { value: 1 }, uW: { value: .62 } };
  const tubing = new THREE.Group(); scene.add(tubing); const TW = .62;
  add(open(TW + .12, 60), std(0xc3cbca, .92, .22, { side: THREE.DoubleSide }), 0, 0, 0, tubing); for (const s of [-1, 1]) add(new THREE.BoxGeometry(.13, 60, .1), std(0xdfe5e2, .9, .22), s * (TW + .06), 0, .02, tubing);
  for (let i = 0; i < 10; i++) add(new THREE.CylinderGeometry(TW + .2, TW + .2, .7, 32, 1, true, Math.PI / 2, Math.PI), std(0x7c8788, .9, .35, { side: THREE.DoubleSide }), 0, -27 + i * 6, 0, tubing);
  const flow = add(new THREE.PlaneGeometry(TW * 2, 60, 1, 1), new THREE.ShaderMaterial({ transparent: true, uniforms: flowU,
    vertexShader: `varying vec2 q;void main(){vec4 w=modelMatrix*vec4(position,1.);q=w.xy;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float uTime,uGas,uV,uHas,uW;varying vec2 q;${NOISE}
      float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
      float bub(vec2 p,float cell,float r,float amt,float sp){p.y-=uTime*sp;vec2 i=floor(p/cell);float m=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=i+vec2(x,y);float h=h21(c+cell*17.);if(h>amt)continue;
        vec2 o=vec2(h21(c+3.1),h21(c+7.7));vec2 k=(c+.25+.5*o)*cell;k.x+=.05*sin(uTime*3.+h*40.);float rr=r*(.45+.75*h21(c+1.7));vec2 d=p-k;d.y*=1.+.3*h;m=min(m,length(d)-rr);}return m;}
      float field(vec2 p){float g=uGas;
        float b1=bub(p,.13,.045*smoothstep(0.,.12,g),clamp(g*4.,0.,.8),1.3*uV),b2=bub(p+4.,.34,.13*smoothstep(.06,.3,g),clamp((g-.06)*4.,0.,.8),1.7*uV);float f=min(b1,smin(b1,b2,.05));
        float sl=smoothstep(.24,.36,g);if(sl>0.){float L=mix(3.2,4.4,sl);vec2 s=p;s.y-=uTime*2.3*uV;float id=floor(s.y/L);float y=(fract(s.y/L)-.5)*L;float len=mix(.3,1.45,smoothstep(.24,.55,g));
          float w=.5*sl*(1.+.05*sin(s.y*9.+uTime*4.));float top=len*.55;vec2 a=vec2(p.x,y-clamp(y,-len,top));a.y*=a.y>0.?.62:2.;f=smin(f,length(a)-w,.09);}
        float ch=smoothstep(.48,.62,g)*(1.-smoothstep(.72,.84,g));if(ch>0.){vec3 c=vec3(p.x*2.4,p.y*1.5-uTime*2.8*uV,uTime*.9);f=mix(f,(.44-fbm(c+1.4*vn(c*1.6)))*1.1,ch);}
        float an=smoothstep(.70,.80,g);if(an>0.){float film=.13+.09*vn(vec3(sign(p.x)*3.,p.y*2.2-uTime*2.*uV,uTime*.6))+.04*vn(vec3(sign(p.x)*7.,p.y*8.-uTime*4.*uV,1.));float core=abs(p.x)-(.62-film);
          vec2 m=p;m.y*=.35;float mist=bub(vec2(m.x,m.y),.16,.022,.5,2.6*uV);core=max(core,-mist);f=mix(f,core,an);}
        return f;}
      void main(){float x=q.x/uW;float z=sqrt(max(0.,1.-x*x));float f=field(q);float e=.012;vec2 g=vec2(field(q+vec2(e,0.))-f,field(q+vec2(0.,e))-f)/e;
        float st=fbm(vec3(q.x*3.,q.y*.5-uTime*.5*uV,uTime*.08));vec3 oil=mix(vec3(.030,.008,.002),vec3(.34,.095,.010),pow(z,1.8)*(.25+1.0*st));oil+=vec3(1.,.62,.28)*(.30*pow(smoothstep(.16,.0,abs(x+.52)),2.)+.10*pow(smoothstep(.10,.0,abs(x-.66)),2.));
        float in_=smoothstep(.012,-.012,f);float rim=smoothstep(-.09,0.,f);vec3 n=normalize(vec3(g*1.1*rim,.7));float sp=pow(max(dot(n,normalize(vec3(-.5,.65,.6))),0.),26.);
        float up=n.y*.5+.5;vec3 gas=oil*1.7+mix(vec3(.10,.035,.008),vec3(.92,.62,.33),pow(up,1.6))*mix(.95,.16,smoothstep(.35,1.,rim))+vec3(1.,.9,.75)*sp*2.2;
        vec3 c=mix(oil,gas,in_);c*=.45+.75*z;gl_FragColor=vec4(c,uHas);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` }), 0, 0, .06, tubing);
  const sump = add(new THREE.PlaneGeometry(1.36, 8.8), flow.material.clone(), 0, Y(3472), .02); sump.material.uniforms = { ...flowU, uGas: { value: 0 }, uV: { value: .5 }, uW: { value: .68 } };

  // ── pore scale, seen as a thin section: blue dye in the pores, amber oil ───
  const ps = new THREE.Scene(); ps.background = new THREE.Color(0x0a63a8); ps.fog = new THREE.Fog(0x0a63a8, 7, 19); ps.environment = scene.environment; ps.environmentIntensity = .34;
  const pc = new THREE.PerspectiveCamera(42, 1, .1, 60); const pk = new THREE.DirectionalLight(0xfff1d6, 1.7); pk.position.set(-4, 6, 7); ps.add(pk);
  const grains = [], prng = (() => { let q = 99; return () => (q = (q * 16807) % 2147483647) / 2147483647; })();
  for (let x = -6; x <= 6; x++) for (let y = -4; y <= 4; y++) for (let z = -4; z <= 1; z++) { const c = [(x + (y & 1) * .5) * 2 + (prng() - .5) * 1.1, y * 1.8 + (prng() - .5) * 1.1, (z + (y & 1) * .33) * 1.9 + (prng() - .5) * .8]; if (c[2] > 1.1) continue; grains.push([...c, .66 + prng() ** 1.5 * .44]); }
  { const g = new THREE.IcosahedronGeometry(1, coarse ? 4 : 6), im = new THREE.InstancedMesh(g, new THREE.MeshPhysicalMaterial({ roughness: .42, clearcoat: .5, clearcoatRoughness: .3 }), grains.length); im.material.envMapIntensity = 1;     im.material.onBeforeCompile = s => { s.uniforms.uGC = { value: A.grainC }; s.uniforms.uGN = { value: A.grainN }; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${NOISE}varying vec3 vL;varying float vI;`).replace('#include <begin_vertex>', `float id=float(gl_InstanceID);vec3 sd=vec3(id*1.7,id*.9,id*2.3);float dn=(vn(position*1.3+sd)-.5)*.42;vec3 transformed=position*(1.+dn);vL=position*2.+sd;vI=id;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}uniform sampler2D uGC,uGN;varying vec3 vL;varying float vI;vec4 tri(sampler2D t,vec3 p,vec3 b){return texture2D(t,p.yz)*b.x+texture2D(t,p.zx)*b.y+texture2D(t,p.xy)*b.z;}`).replace('#include <color_fragment>', `#include <color_fragment>\nvec3 bw=pow(abs(normalize(cross(dFdx(vL),dFdy(vL)))),vec3(4.));bw/=dot(bw,vec3(1.));vec3 gp=vL*.21;vec3 ph=tri(uGC,gp,bw).rgb/vec3(.40,.34,.27);diffuseColor.rgb*=mix(vec3(1.),ph,.85);`)
        .replace('#include <normal_fragment_maps>', `vec3 gt=tri(uGN,gp,bw).rgb;vec3 gf=tri(uGN,gp*4.3,bw).rgb;normal=normalize(normal+.85*vec3(gt.rg*2.-1.,0.)+.35*vec3(gf.rg*2.-1.,0.));diffuseColor.rgb*=.55+.6*gt.b;`); };
    const pal = [0xd8c79c, 0xb9a67c, 0xe3d8bb, 0x8f9088, 0xd9a552, 0x7e8794, 0xc77f5c, 0xcfc3a4]; grains.forEach((q, i) => { tmp.position.set(q[0], q[1], q[2]); tmp.rotation.set(prng() * 6, prng() * 6, prng() * 6); tmp.scale.set(q[3] * (1 + prng() * .16), q[3], q[3]); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); im.setColorAt(i, new THREE.Color(pal[Math.floor(prng() * pal.length)])); }); im.frustumCulled = false; ps.add(im); }
  // streamlines: march left to right, sliding around every grain in the way
  const oilU = { uP: { value: 0 }, uTime: time, uSat: { value: 1 } }; const oilMat = new THREE.MeshPhysicalMaterial({ color: 0x6e3a06, roughness: .1, clearcoat: 1, clearcoatRoughness: .05, emissive: 0x3d1f02, emissiveIntensity: .55 });
  oilMat.onBeforeCompile = s => { Object.assign(s.uniforms, oilU); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uP;attribute float ph;varying float vW;`).replace('#include <begin_vertex>', `float ww=.5+.5*sin(uv.x*34.-uP*6.+ph);float w2=.5+.5*sin(uv.x*13.-uP*2.6+ph*3.);vW=ww;vec3 transformed=position+normal*(.075*ww*ww+.07*w2-.035);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vW;`).replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb*=.65+.8*vW;`); };
  const tubes = [];
  for (let l = 0; l < (coarse ? 46 : 84); l++) { const p = new THREE.Vector3(-13, (prng() - .5) * 13, prng() * 3 - 2.2), pts = [], wa = prng() * 9; for (let i = 0; i < 230; i++) { p.x += .115; p.y += .05 * Math.sin(p.x * 1.1 + wa) + .03 * Math.sin(p.x * 2.3 + wa * 3); p.z += (-.6 - p.z) * .02; for (let k = 0; k < 3; k++) for (const g of grains) { const dx = p.x - g[0], dy = p.y - g[1], dz = p.z - g[2], r = Math.hypot(dx, dy, dz), R = g[3] * 1.1 + .06; if (r < R) { const s = (R - r) / (r + 1e-4); p.y += dy * s; p.z += dz * s; p.x += dx * s * .25; } } if (i % 3 === 0) pts.push(p.clone()); }
    const c = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(c, 190, .062, 7); g.setAttribute('ph', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(prng() * 20), 1)); tubes.push(g); }
  { const m = new THREE.Mesh(mergeGeometries(tubes), oilMat); m.frustumCulled = false; ps.add(m); }
  const rt = new THREE.WebGLRenderTarget(4, 4, { samples: 2, type: THREE.HalfFloatType });
  const irisU = { t: { value: rt.texture }, uR: { value: 0 }, uC: { value: new THREE.Vector2(.5, .5) }, uAsp: { value: 1 } };
  const irisScene = new THREE.Scene(), irisCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  irisScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: irisU, transparent: true, depthTest: false, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `uniform sampler2D t;uniform float uR,uAsp;uniform vec2 uC;varying vec2 u;void main(){float r=length((u-uC)*vec2(uAsp,1.));float a=smoothstep(uR,uR-.004,r);if(a<=0.)discard;vec3 c=texture2D(t,u).rgb;
      c*=1.-.55*smoothstep(uR*.72,uR,r)*step(uR,1.9);c=mix(c,vec3(.01,.02,.02),smoothstep(uR-.012,uR-.008,r)*step(uR,1.9));gl_FragColor=vec4(c,a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })));

  let W = 1, H = 1, scale = 1;
  const resize = (w, h, dpr) => { W = w; H = h; renderer.setPixelRatio(dpr * scale); renderer.setSize(w, h, false); cam.aspect = pc.aspect = w / h; rt.setSize(w * dpr * scale, h * dpr * scale); irisU.uAsp.value = w / h; snow.material.uniforms.uPx.value = h * dpr * scale / 900; };
  const surf = new THREE.Color(0x1d8a8c), deep = new THREE.Color(0x031a20), earth = new THREE.Color(0x070d0d), fogC = new THREE.Color();
  let spin = 0, oilPhase = 0;

  // s: journey state. sim: what the visitor has set on the instruments.
  function render(dt, s, sim) {
    time.value += dt;
    const y = Y(s.depth), wide = W / H > 1; const portrait = !wide ? Math.min(1.5, 1 + (1 - W / H) * .5) : 1;
    const dist = s.dist * portrait;
    cam.position.set(Math.sin(s.orbit) * dist, y + s.lift, Math.cos(s.orbit) * dist); cam.lookAt(0, y + s.aim, 0);
    const sx = wide ? -s.side * W : 0, sy = wide ? 0 : H * (.4 * s.scrim - .2); cam.setViewOffset(W, H, sx, sy, W, H); cam.updateProjectionMatrix();
    const cy = cam.position.y, under = cy < 0, cd = -cy * U, inRock = smooth(1180, 1260, cd);
    dome.visible = cd < 1250; dome.position.copy(cam.position); if (!under) dome.position.y = 0; underU.value = under ? 1 : 0; sea.visible = cd < 45; const eve = s.dusk > .5; skyU.uDusk.value = eve ? 1 : 0; { const k = eve ? 'dusk' : 'dawn'; skyU.uSun.value.copy(SUN[k]).setY(Math.tan(meta[k].elev * Math.PI / 180)); skyU.uPano.value = A[k].pano; skyU.uView.value = A[k].view; skyU.uSunU.value = meta[k].sun; } scene.environment = under ? studio : eve ? envDusk : envDawn;
    if (under) { fogC.copy(surf).lerp(deep, 1 - Math.exp(-cd / 260)); if (s.dusk > .5) fogC.multiplyScalar(.6); fogC.lerp(earth, inRock); scene.fog.color.copy(fogC); waterU.value.copy(fogC); scene.fog.density = .024 * (1 - inRock * .75); } else { scene.fog.density = 0; fogC.set(0x9fb5b0); }
    scene.background = fogC; renderer.toneMappingExposure = 1.12;
    const lum = under ? .22 + .7 * Math.exp(-cd / 260) : 1; key.intensity = 2.6 * Math.max(lum, inRock); key.color.set(under ? (inRock > .5 ? 0xffeed0 : 0xbfeee6) : s.dusk > .5 ? 0xff9a5c : 0xffd9a8); scene.environmentIntensity = under ? .8 * Math.max(.45 * inRock + .2, lum) : eve ? .42 : .72;
    if (under) key.position.set(-26, y + 30, 30); else { const q = SUN[eve ? 'dusk' : 'dawn']; key.position.set(q.x * 45, 16, q.z * 45); key.intensity = eve ? 1.7 : 2.8; } key.target.position.set(0, under ? y : 3, 0);
    ship.visible = cd < 300; ship.position.y = .12 * Math.sin(time.value * .7); ship.rotation.x = .008 * Math.sin(time.value * .6); ship.rotation.z = .005 * Math.sin(time.value * .5);
    drillKit.visible = !s.prod; prodKit.visible = s.prod; lamps.material.opacity = eve ? 1 : 0;
    riser.visible = cd < 1400; full.visible = joints.visible = flanges.visible = !s.prod; bop.visible = cd > 900 && cd < 1500 && !s.prod;
    snow.visible = under && cd < 1350; snow.material.uniforms.uY.value = cy; snow.material.uniforms.uA.value = 1.1 * smooth(10, 80, cd) * (1 - smooth(1240, 1330, cd));

    const rockOn = cd > 900 && s.iris < 1.8; rock.visible = bed.visible = rockOn;
    rockU.uBit.value = Y(s.bit); rockU.uFocus.value = y + s.aim; rock.position.y = Math.round(y / STEP) * STEP; rockU.uPerf.value = s.perf; rockU.uFlash.value = s.flash;
    casings.forEach(({ g, collar, shoe, maps, turn }, i) => { const from = i ? SHOES[i - 1] : SEABED, run = i === 4 ? (s.liner ? 1 : 0) : smooth(shoe + 4, shoe + 45, s.bit), bot = from + (shoe - from) * run, on = rockOn && run > 0; g.visible = collar.visible = on; if (!on) return; const a = Math.max(SEABED, s.depth - 420), b = Math.max(a + .1, Math.min(bot, s.depth + 420)); g.scale.y = (b - a) / U; g.position.y = Y((a + b) / 2); for (const m of maps) { m.repeat.set(turn, (b - a) / U * .3); m.offset.y = Y(b) * .3 % 1; } collar.position.y = Y(bot) + .2; });
    string.visible = rockOn && !s.prod && s.tool < .5 && s.bit > SEABED + 2; string.position.y = Y(s.bit) + .62 + s.trip / U; const load = sim.kick ? .4 : 1; spin += dt * 2.6 * s.drill * load; string.rotation.y = -spin; if (s.drill > .2) string.position.y += Math.sin(time.value * 41) * .008;
    mudU.uA.value = string.visible ? s.drill : 0; mud.visible = mudU.uA.value > .02; mudU.uKick.value += ((sim.kick && s.mudOn ? 1 : 0) - mudU.uKick.value) * Math.min(1, dt * 3); mudU.uLoss.value += ((sim.loss && s.mudOn ? 1 : 0) - mudU.uLoss.value) * Math.min(1, dt * 3);
    const shoe = lastShoe(s.bit); mudU.uR.value = HOLES[1 + SHOES.indexOf(shoe)] ?? HOLES[0];
    tool.visible = rockOn && !s.prod && s.tool >= .5 && s.tool < 1.5; tool.position.y = Y(s.depth) + 1.2 + s.trip / U; tool.rotation.y += dt * .15;
    gun.visible = rockOn && !s.prod && s.tool >= 1.5; gun.position.y = Y(PERF.mid) + s.trip / U; jets.visible = s.flash > .01; jetMat.opacity = Math.min(1, s.flash * 1.4); jets.children.forEach(m => m.scale.set(.05 + s.perf, 1, 1));
    tubing.visible = s.prod && s.iris < 1.8 && cd > -200; sump.visible = tubing.visible && rockOn && s.trip < 1; const top = -.8, tb = Math.min(y, top - 30); tubing.position.y = Math.max(tb, Y(3428) + 30); tubing.position.y = Math.min(tubing.position.y, top - 30) + s.trip / U;
    { const base = tubing.position.y; for (let i = 0; i < 10; i++) tubing.children[3 + i].position.y = Math.round((base - 27 + i * 6) / 6) * 6 - base; }
    flowU.uGas.value = sim.gas; flowU.uV.value = sim.flowing ? .55 + sim.speed : .02;

    renderer.autoClear = true;
    if (s.iris > 0) {
      oilPhase += dt * sim.poreSpeed; oilU.uP.value = oilPhase;
      pc.position.set(-.8 + s.poreT * 2.6, .5 - s.poreT * .9, 9.4 - s.poreT * 3.6); pc.lookAt(-.8 + s.poreT * 3.2, 0, 0); pc.setViewOffset(W, H, sx * .4, sy * .5, W, H); pc.updateProjectionMatrix();
      renderer.setRenderTarget(rt); renderer.render(ps, pc); renderer.setRenderTarget(null);
      irisU.uR.value = s.iris; irisU.uC.value.set(.5 - sx / W, .5 + sy / H);
    }
    if (s.iris < 1.8) renderer.render(scene, cam); else renderer.clear();
    if (s.iris > 0) { renderer.autoClear = false; renderer.render(irisScene, irisCam); }
  }
  // Visit every scene once at thumbnail size, so shaders and geometry are ready before anyone scrolls.
  async function warm(states, sim, progress) {
    for (const t of [A.rockC, A.rockN, A.dawn.pano, A.dawn.view, A.dusk.pano, A.dusk.view, A.sea]) renderer.initTexture(t);
    resize(96, 54, 1); const px = new Uint8Array(4), gl = renderer.getContext();
    for (let i = 0; i < states.length; i++) { render(.016, states[i], sim); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); progress((i + 1) / states.length); await new Promise(r => setTimeout(r)); }
  }
  // Time one demanding scene at full size to choose a resolution this machine can hold.
  function bench(state, sim) { const px = new Uint8Array(4), gl = renderer.getContext(), go = () => { render(.016, state, sim); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; go(); const t = performance.now(); for (let i = 0; i < 4; i++) go(); return (performance.now() - t) / 4; }
  return { render, resize, warm, bench, renderer, css: tex.css, setQuality(q) { scale = q; }, get quality() { return scale; } };
}
