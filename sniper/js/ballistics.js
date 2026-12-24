// Balistique extérieure : traînée G7, densité de l'air, vent avec gradient vertical, dérive gyroscopique, Coriolis.
import { THREE } from './fx.js';
const V3 = THREE.Vector3;
const G7 = [[0, .1198], [.5, .1194], [.6, .1194], [.7, .1202], [.8, .1242], [.85, .1306], [.9, .1464], [.925, .1660], [.95, .2054], [.975, .2993], [1, .3803], [1.025, .4015], [1.05, .4043], [1.1, .4014], [1.2, .3884], [1.3, .3732], [1.4, .3580], [1.5, .3440], [1.6, .3315], [1.8, .3106], [2, .2980], [2.2, .2838], [2.4, .2709], [2.6, .2589], [2.8, .2479], [3, .2379], [3.5, .2155], [4, .1960]];
const LUT = new Float32Array(401); for (let i = 0, k = 0; i <= 400; i++) { const m = i / 100; while (k < G7.length - 2 && m > G7[k + 1][0]) k++; const a = G7[k], b = G7[k + 1]; LUT[i] = a[1] + (b[1] - a[1]) * (m - a[0]) / (b[0] - a[0]); }
const K = Math.PI / 8 / 703.0696; // Cd(G7) / BC (lb/in²) -> SI
export class Air { constructor(tC = 15, alt = 0) { this.t = tC; this.p = 101325 * Math.pow(1 - 2.25577e-5 * alt, 5.25588); this.rho = this.p / (287.05 * (tC + 273.15)); this.c = 331.3 * Math.sqrt(1 + tC / 273.15); } }
/** avance d'un pas ; b = {p,v,t,x}, wind(V3 pos) -> V3 */
const _r = new V3(), _w = new V3();
export function step(b, dt, bc, air, wind, o = {}) {
  _w.copy(wind); if (o.ground !== undefined) { const h = Math.max(1, b.p.y - o.ground); _w.multiplyScalar(Math.min(1.45, Math.pow(h / 10, .14))); }
  _r.copy(b.v).sub(_w); const s = _r.length(), m = Math.min(4, s / air.c), i = m * 100, j = Math.min(399, i | 0), cd = LUT[j] + (LUT[j + 1] - LUT[j]) * (i - j); const a = K * air.rho * cd * s / bc;
  b.v.x -= a * _r.x * dt; b.v.y -= (a * _r.y + 9.80665) * dt; b.v.z -= a * _r.z * dt;
  if (o.cor) { const w = 7.292e-5, la = o.lat ?? .79, wy = w * Math.sin(la), wn = w * Math.cos(la); b.v.x += 2 * wy * -b.v.z * dt; b.v.z += 2 * wy * b.v.x * dt; b.v.y += 2 * wn * b.v.x * dt; }
  b.p.addScaledVector(b.v, dt); b.t += dt; b.s = b.v.length(); b.m = m;
}
/** dérive gyroscopique (m), formule de Litz, SG ≈ 1,8 */
export const spin = t => .0254 * 1.25 * (1.8 + 1.2) * Math.pow(t, 1.83);
/** solution de tir en milliradians : {el, wd, t, v} pour une distance D, un dénivelé dh et un vent latéral w (m/s, vers la droite) */
export function solve(g, D, dh, w, air, zero = 100, sh = .065, tail = 0) {
  const fire = (ang, dist, hw, tw = 0) => { const b = { p: new V3(0, -sh, 0), v: new V3(0, Math.sin(ang), -Math.cos(ang)).multiplyScalar(g.v0), t: 0 }, W = new V3(hw, 0, -tw); while (-b.p.z < dist && b.t < 9) { const r = dist + b.p.z, dt = Math.min(.004, Math.max(1e-5, r / b.v.length())); step(b, dt, g.bc, air, W); if (r < 1e-3) break; } return b; };
  let z = 0; for (let i = 0; i < 6; i++) z -= fire(z, zero, 0).p.y / zero; const hd = Math.sqrt(Math.max(1, D * D - dh * dh)); let a = z + Math.atan2(dh, hd), b; for (let i = 0; i < 7; i++) { b = fire(a, hd, w, tail); a -= (b.p.y - dh) / hd; }
  return { el: (a - Math.atan2(dh, hd) - z) * 1000, wd: Math.atan((b.p.x + spin(b.t)) / D) * -1000, t: b.t, v: b.v.length(), zero: z, m: b.v.length() / air.c };
}
