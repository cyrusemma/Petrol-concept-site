// The engineering model behind the site. Field units (psi, ppg, mD, stb/d), depths in metres TVD.
// The well is a composite teaching example, not a real asset.
export const FT = 3.28084;
export const SEABED = 1200, TD = 3520;
export const SHOES = [1300, 1750, 2550, 3350];
export const PAY = { top: 3420, owc: 3478, base: 3505 };
export const PERF = { top: 3430, base: 3460, mid: 3445 };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Pressure gradients as equivalent mud weight, ppg
export const poreEMW = d => d < 2000 ? 8.6 : 8.6 + 3.0 * (Math.min(d, 3350) - 2000) / 1350;
export const fracEMW = d => 9.0 + 4.4 * Math.pow(clamp((d - SEABED) / 2220, 0, 1.1), 0.6);
export const psi = (ppg, d) => 0.052 * ppg * d * FT;
export const porePressure = d => d <= SEABED ? 14.7 + psi(8.55, d) : psi(poreEMW(d), d);
export const temperature = d => d <= SEABED ? 4 + 22 * Math.exp(-d / 220) : 4 + 0.035 * (d - SEABED);

// Open hole runs from the last casing shoe to the bit. Mud must hold back the highest
// pore pressure without breaking the weakest rock.
export const lastShoe = bit => SHOES.filter(s => s < bit).pop() ?? SEABED;
export function mudState(mw, bit) {
  const shoe = lastShoe(bit), lo = poreEMW(bit), hi = fracEMW(shoe);
  return { shoe, lo, hi, state: mw < lo ? 'kick' : mw > hi ? 'loss' : 'stable' };
}

// Wireline logs, sampled each half metre
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
export const LOG = { top: 3380, base: 3520 };
const RW = 0.05;
export function logAt(d) {
  const i = Math.round(d * 2), n = (hash(i) - .5) + .6 * (hash(Math.floor(i / 5)) - .5);
  const ramp = (x, a, w) => clamp((x - a) / w + .5, 0, 1);
  let sand = ramp(d, PAY.top, 3) * (1 - ramp(d, PAY.base, 3));
  sand *= 1 - .85 * ramp(d, 3441, 1.5) * (1 - ramp(d, 3445, 1.5)); // a shale break in the pay
  const oil = 1 - ramp(d, PAY.owc, 5);
  const gr = 112 - 78 * sand + n * 14;
  const phi = 0.09 + 0.135 * sand + n * 0.012;                 // density porosity
  const rhob = 2.65 - phi * 1.65;
  const nphi = phi + (1 - sand) * 0.2 + 0.01 * n;
  const sw = 0.17 + 0.83 * (1 - oil);
  const rtSand = RW / (phi * phi * sw * sw);
  const rt = Math.exp(sand * Math.log(rtSand) + (1 - sand) * Math.log(2.4 + n * .5));
  return { d, gr, rhob, nphi, phi, rt };
}
// Archie, a = 1, m = n = 2
export const archie = (phi, rt) => Math.min(1, Math.sqrt(RW / (phi * phi * rt)));

// Darcy, steady-state radial flow to a well
export const RES = { h: 60, mu: 0.6, Bo: 1.4, lnr: 7.5, skin: 5, pb: 4100, rsb: 900 };
export const PR0 = Math.round(porePressure(PERF.mid) / 10) * 10;
export const prodIndex = k => 0.00708 * k * RES.h / (RES.mu * RES.Bo * (RES.lnr + RES.skin));

// Inflow: straight line above bubble point, Vogel below it
export function inflow(pwf, pr, J) {
  const pb = Math.min(RES.pb, pr), x = pwf / pb;
  if (pwf >= pb) return J * (pr - pwf);
  return J * (pr - pb) + J * pb / 1.8 * (1 - .2 * x - .8 * x * x);
}
// Outflow: simplified lift curve = wellhead + mixture weight + Darcy-Weisbach friction
export const PWH = 600;
export function outflow(q, id, lift) {
  const L = PERF.mid * FT;
  const grad = (lift ? 0.155 : 0.25) + 0.12 * Math.exp(-q / (180 * id * id));
  const fric = 1.1471e-5 * 0.018 * 0.7 * (q * 1.3) ** 2 / id ** 5 * (lift ? 1.25 : 1);
  return PWH + L * (grad + fric);
}
// Stable operating point: the highest rate where the curves cross
export function operate(pr, J, id, lift) {
  const qmax = inflow(0, pr, J);
  const pAt = q => { let a = 0, b = pr; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; inflow(m, pr, J) > q ? a = m : b = m; } return a; };
  for (let i = 600; i > 0; i--) {
    const q = qmax * i / 600, p = pAt(q);
    if (p >= outflow(q, id, lift)) return { q, pwf: p };
  }
  return null;
}
export const TUBING = [{ name: '3½″', id: 2.99 }, { name: '4½″', id: 3.96 }, { name: '5½″', id: 4.89 }];

// On the way up
export const flowingPressure = (d, pwf) => PWH + (pwf - PWH) * clamp(d / PERF.mid, 0, 1);
export const bubbleDepth = pwf => pwf <= RES.pb ? PERF.mid : PERF.mid * (RES.pb - PWH) / (pwf - PWH);
export function gasFraction(p) {
  if (p >= RES.pb) return 0;
  const free = RES.rsb * (1 - (p / RES.pb) ** 1.2) * 2.66 / p;
  return free / (free + 1.2);
}
export const regime = a => a <= 0 ? 'Single-phase oil' : a < .25 ? 'Bubble flow' : a < .52 ? 'Slug flow' : a < .74 ? 'Churn flow' : 'Annular flow';
