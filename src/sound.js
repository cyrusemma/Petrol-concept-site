// Every sound is synthesised in the browser and driven by the simulation, so the drill labours when the
// well kicks and the bubbles quicken as gas breaks out. Nothing is created until the visitor turns sound on.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
let ac = null, out, n = {}, on = false, lastFlash = 0, nextBubble = 0, nextKnock = 0;

function noise(seconds, brown) {
  const b = ac.createBuffer(2, ac.sampleRate * seconds, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c), fade = Math.floor(ac.sampleRate * .5); let l = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { l = (l + .02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; }
    for (let i = 0; i < fade; i++) { const f = i / fade, j = d.length - fade + i; d[j] = d[j] * Math.sqrt(1 - f) + d[i] * Math.sqrt(f); }
  }
  return b;
}
function voice(buffer, type, freq, q = .7) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buffer; s.loop = true; s.loopStart = .5; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(out); s.start(0, Math.random() * 3);
  return { s, f, g };
}
function lfo(rate, depth, param) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g).connect(param); o.start(); return o; }

function build() {
  ac = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; out = ac.createGain(); out.gain.value = 0; out.connect(comp).connect(ac.destination);
  const white = noise(6, false), brown = noise(8, true);
  n.swell = voice(brown, 'lowpass', 620); lfo(.11, 260, n.swell.f.frequency); n.wash = voice(white, 'bandpass', 2400, .4); lfo(.13, 900, n.wash.f.frequency); n.wind = voice(brown, 'bandpass', 420, 2.2); lfo(.07, 160, n.wind.f.frequency);
  n.deep = voice(brown, 'lowpass', 140); n.rock = voice(brown, 'lowpass', 75);
  n.grind = voice(brown, 'bandpass', 210, 1.1); n.grit = voice(white, 'bandpass', 1500, .9); const am = ac.createGain(); am.gain.value = .6; n.grind.g.disconnect(); n.grit.g.disconnect(); n.grind.g.connect(am); n.grit.g.connect(am); am.connect(out);
  n.turnA = lfo(6.6, .34, am.gain); n.turnB = lfo(2.2, .2, am.gain);
  const motor = ac.createOscillator(), mg = ac.createGain(), mf = ac.createBiquadFilter(); motor.type = 'sawtooth'; motor.frequency.value = 41; mf.type = 'lowpass'; mf.frequency.value = 190; mg.gain.value = 0; motor.connect(mf).connect(mg).connect(out); motor.start(); lfo(.5, 1.2, motor.frequency); n.motor = { o: motor, g: mg };
  n.gas = voice(white, 'bandpass', 5200, .8); n.flow = voice(brown, 'bandpass', 330, .8); n.hiss = voice(white, 'highpass', 3600, .3);
}
function blip(t, f, v, up = 1.7) { const o = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * up, t + .09); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0004, t + .13); p.pan.value = Math.random() * 1.2 - .6; o.connect(g).connect(p).connect(out); o.start(t); o.stop(t + .16); }
function boom() {
  const t = ac.currentTime; for (let i = 0; i < 4; i++) { const s = t + i * .035, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150 - i * 12, s); o.frequency.exponentialRampToValueAtTime(30, s + .5); g.gain.setValueAtTime(.85, s); g.gain.exponentialRampToValueAtTime(.001, s + 1.1); o.connect(g).connect(out); o.start(s); o.stop(s + 1.2); }
  const c = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); c.buffer = noise(1.4, false); f.type = 'lowpass'; f.frequency.setValueAtTime(7000, t); f.frequency.exponentialRampToValueAtTime(120, t + 1.1); g.gain.setValueAtTime(.55, t); g.gain.exponentialRampToValueAtTime(.001, t + 1.2); c.connect(f).connect(g).connect(out); c.start(t);
}
const set = (v, x, k = .18) => v.g.gain.setTargetAtTime(x, ac.currentTime, k);

export function updateSound(s, sim, muted) {
  if (!ac || !on) return; const t = ac.currentTime, y = s.lift + -s.depth / 10, air = ss(-1.5, 1, y), rock = ss(1180, 1300, s.depth) * (1 - air), sea = (1 - air) * (1 - rock), pore = clamp(s.iris / 1.4), prod = s.prod ? 1 : 0;
  out.gain.setTargetAtTime(muted ? 0 : .9, t, .25);
  set(n.swell, .5 * air); set(n.wash, .05 * air); set(n.wind, .16 * air); set(n.deep, .75 * sea + .15 * rock); set(n.rock, .8 * rock * (1 - pore * .5));
  const d = prod || pore > .5 || s.tool > .5 ? 0 : s.drill, k = sim.kick && s.mudOn, l = sim.loss && s.mudOn;
  set(n.grind, .85 * d); set(n.grit, .085 * d * (k ? .4 : 1)); set(n.motor, .15 * d); n.motor.o.frequency.setTargetAtTime(k ? 33 : l ? 47 : 41, t, .4); n.turnA.frequency.setTargetAtTime(k ? 3.6 : 6.6, t, .3);
  set(n.gas, k && d ? .09 : 0); const fl = prod && sim.flowing ? 1 : 0; set(n.flow, fl * .5 * (1 - air) + pore * .35 * clamp(sim.poreSpeed / 2)); set(n.hiss, fl * (1 - air) * .05 * ss(.4, .8, sim.gas));
  if (s.flash > .3 && lastFlash <= .3 && !muted) boom(); lastFlash = s.flash;
  const rate = Math.max(fl * (1 - air) * sim.gas * 30, k && d ? 14 : 0); if (rate > .5 && t > nextBubble) { blip(t, 260 + Math.random() * 700 * (1 - .5 * sim.gas), .05 + Math.random() * .05); nextBubble = t + (.3 + Math.random() * 1.4) / rate; }
  if (d > .5 && t > nextKnock) { blip(t, 90 + Math.random() * 40, .16, .6); nextKnock = t + .5 + Math.random() * 1.6; }
}
export const audio = () => ({ ac, out });
export function toggleSound() { if (!ac) build(); on = !on; ac.resume(); if (!on) out.gain.setTargetAtTime(0, ac.currentTime, .12); return on; }
document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : on && ac.resume(); });
