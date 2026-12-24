// Intelligence des soldats, navigation autour des obstacles, véhicules sur route.
import { THREE, clamp, lerp, G } from './fx.js';
import { rayBoxes } from './kit.js';
import { Soldier } from './soldiers.js';
import { vehicle } from './structures.js';
const V3 = THREE.Vector3, R = Math.random, D2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export class Nav {
  constructor(terr, cols) { this.t = terr; this.m = new Map(); this.hash = new Map(); for (const c of cols) { const r = c.r + .6; for (let x = Math.floor((c.x - r) / 8); x <= Math.floor((c.x + r) / 8); x++) for (let z = Math.floor((c.z - r) / 8); z <= Math.floor((c.z + r) / 8); z++) { const k = x * 4096 + z; this.hash.has(k) ? this.hash.get(k).push(c) : this.hash.set(k, [c]); } } }
  near(x, z) { return this.hash.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)) || []; }
  blocked(i, j) { const k = i * 8192 + j; let v = this.m.get(k); if (v !== undefined) return v; const x = i + .5, z = j + .5, y = this.t.y(x, z); v = 0; if (this.t.water !== undefined && y < this.t.water + .15) v = 1; else for (const c of this.near(x, z)) { if (c.off || c.y - c.R > y + 1.6) continue; for (const h of [.55, 1.35]) { const p = new V3(x, y + h, z).applyMatrix4(c.inv); if (Math.abs(p.x) < c.hx + .38 && Math.abs(p.y) < c.hy + .1 && Math.abs(p.z) < c.hz + .38) { v = 1; break; } } if (v) break; } this.m.set(k, v); return v; }
  free(x, z) { let i = Math.floor(x), j = Math.floor(z); if (!this.blocked(i, j)) return [x, z]; for (let r = 1; r < 9; r++) for (let a = 0; a < 16; a++) { const p = i + Math.round(Math.cos(a * .3927) * r), q = j + Math.round(Math.sin(a * .3927) * r); if (!this.blocked(p, q)) return [p + .5, q + .5]; } return [x, z]; }
  clear(a, b) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / .5); for (let i = 1; i < n; i++) if (this.blocked(Math.floor(lerp(a[0], b[0], i / n)), Math.floor(lerp(a[1], b[1], i / n)))) return false; return true; }
  path(x0, z0, x1, z1) {
    const A = this.free(x0, z0), B = this.free(x1, z1); if (this.clear(A, B)) return [B]; const si = Math.floor(A[0]), sj = Math.floor(A[1]), ti = Math.floor(B[0]), tj = Math.floor(B[1]), K = (i, j) => i * 8192 + j, open = [[0, si, sj]], g = new Map([[K(si, sj), 0]]), from = new Map(); let it = 0, found = false, best = null, bh = 1e9;
    const push = n => { open.push(n); let i = open.length - 1; while (i) { const p = (i - 1) >> 1; if (open[p][0] <= open[i][0]) break;[open[p], open[i]] = [open[i], open[p]]; i = p; } }, pop = () => { const r = open[0], l = open.pop(); if (open.length) { open[0] = l; let i = 0; for (; ;) { let c = 2 * i + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1][0] < open[c][0]) c++; if (open[i][0] <= open[c][0]) break;[open[c], open[i]] = [open[i], open[c]]; i = c; } } return r; };
    while (open.length && it++ < 9000) { const [, i, j] = pop(); if (i === ti && j === tj) { found = true; best = [i, j]; break; } const gg = g.get(K(i, j)); const h0 = Math.hypot(i - ti, j - tj); if (h0 < bh) { bh = h0; best = [i, j]; } for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const p = i + a, q = j + b; if (this.blocked(p, q) || (a && b && (this.blocked(i + a, j) || this.blocked(i, j + b)))) continue; const ng = gg + (a && b ? 1.414 : 1), k = K(p, q); if (g.has(k) && g.get(k) <= ng) continue; g.set(k, ng); from.set(k, [i, j]); push([ng + Math.hypot(p - ti, q - tj) * 1.05, p, q]); } }
    const out = []; let c = best; while (c) { out.push([c[0] + .5, c[1] + .5]); c = from.get(K(c[0], c[1])); } out.reverse(); if (found) out[out.length - 1] = B; const s = [out[0]]; let i = 0; while (i < out.length - 1) { let j = Math.min(out.length - 1, i + 24); while (j > i + 1 && !this.clear(out[i], out[j])) j--; s.push(out[j]); i = j; } return s.slice(1);
  }
}
let UID = 0;
export class Actor {
  /** d : {kit,x,z,yaw,path,role,top,camo,...} */
  constructor(game, d, T) {
    this.g = game; this.d = d; this.id = ++UID; this.role = d.role || 'garde'; this.name = d.name; this.s = new Soldier(d.kit || 'soldat', T, { camo: d.camo || 'wood', gear: d.gear || '#4a4a38', ...d.look }); this.pos = new V3(d.x, 0, d.z); this.static = d.top !== undefined; this.pos.y = this.static ? this.floor(d.x, d.z, d.top) : game.E.terr.y(d.x, d.z);
    this.yaw = this.tyaw = d.yaw ?? R() * 6.28; this.baseYaw = this.yaw; this.pose = this.base = d.pose || (this.s.armed ? 'ready' : 'stand'); this.sp = 0; this.way = []; this.wi = 0; this.wait = d.path ? R() * 3 : 1e9; this.st = 'calme'; this.t = 0; this.hp = d.hp || 1; this.alive = true; this.armed = this.s.armed; this.enemy = !/civil|allie/.test(this.role); this.hidden = false; this.fireT = 3 + R() * 4; this.marked = false; this.s.root.userData.actor = this; game.E.scene.add(this.s.root); this.sync();
    for (let i = 0; i < 20; i++) this.s.update(.05, this.pose, 0); this.vel = new V3();
  }
  floor(x, z, top) { const h = rayBoxes(this.g.cols, new V3(x, top, z), new V3(x, top - 60, z), c => c.prop); const y = this.g.E.terr.y(x, z); return h ? Math.max(y, top - 60 * h.t) : y; }
  sync() { this.s.root.position.copy(this.pos); this.s.root.rotation.y = this.yaw; }
  go(x, z, sp = 1.35, cb) { this.way = this.g.nav.path(this.pos.x, this.pos.z, x, z); this.goSp = sp; this.cb = cb; }
  face(p) { this.tyaw = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  eye(o = new V3()) { return this.s.headPos(o); }
  /** l'œil du joueur voit-il ce point ? */
  sees(p) { return !rayBoxes(this.g.cols, this.g.eye, p, c => c.kind === 'glass' || c.kind === 'thin') && !this.g.E.terr.ray(this.g.eye, p, 9); }
  alarm(lv, src) { if (!this.alive || this.role === 'allie' || this.st === 'monte' || this.st === 'orlov') return; if (lv >= 2) { if (this.st === 'alerte' || this.st === 'fuite') return; this.t = 0; const dl = .25 + R() * 1.1; this.st = 'surprise'; this.next = dl; this.src = src; } else if (this.st === 'calme') { this.st = 'doute'; this.t = 0; this.way = []; if (src) this.face(src); } }
  react() {
    const g = this.g; if (this.role === 'hvt') { this.st = 'fuite'; if (this.d.flee) return this.d.flee(this); const v = this.d.car && g.vehicles.find(q => q.id === this.d.car && !q.dead); if (v) { const s = v.side(); this.go(s.x, s.z, 4.4, () => { if (v.dead) { this.hide(); return; } this.st = 'monte'; this.hidden = true; this.s.root.visible = false; v.board(this); }); return; } this.hide(); return; }
    this.st = 'alerte'; if (this.static) { this.mode = 'poste'; return; } this.hide();
  }
  hide() { // meilleur abri proche, invisible du joueur
    const g = this.g; let best = null, bs = 1e9; for (let i = 0; i < 46; i++) { const a = R() * 6.28, r = 2 + R() * 26, x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r; if (g.nav.blocked(Math.floor(x), Math.floor(z))) continue; const p = new V3(x, g.E.terr.y(x, z) + 1, z); if (!rayBoxes(g.cols, g.eye, p, c => c.kind === 'thin' || c.kind === 'glass')) continue; const s = r + R() * 5; if (s < bs) { bs = s; best = p; } } this.mode = 'abri'; this.st = this.role === 'hvt' ? 'fuite' : 'alerte'; if (best) { this.cover = best; this.go(best.x, best.z, 4.3, () => { this.mode = 'terre'; this.t = 0; this.next = 2 + R() * 5; }); } else { this.mode = 'terre'; this.t = 0; this.next = 2 + R() * 4; }
  }
  update(dt) {
    this.t += dt; const g = this.g, s = this.s; if (!this.alive) { s.update(dt, 'stand', 0); if (this.fallY !== undefined && this.pos.y > this.fallY) { this.vy = (this.vy || 0) - 9.8 * dt; this.pos.y = Math.max(this.fallY, this.pos.y + this.vy * dt); this.sync(); } return; } if (this.hidden) return;
    let pose = this.base, sp = 0;
    if (this.st === 'calme') { if (this.way.length) { sp = this.goSp; pose = this.armed ? 'ready' : 'stand'; } else if (this.d.path) { this.wait -= dt; if (this.wait < 0) { this.wi = (this.wi + 1) % this.d.path.length; const p = this.d.path[this.wi]; this.go(p[0], p[1], this.d.speed || 1.3, () => { this.wait = p[2] ?? (3 + R() * 6); this.tyaw = p[3] ?? this.tyaw; this.base = p[4] || this.base; }); } } else if (this.d.scan && R() < dt * .2) this.tyaw = this.baseYaw + (R() - .5) * this.d.scan; }
    else if (this.st === 'doute') { pose = this.armed ? 'aim' : 'stand'; if (this.t > 7 + this.id % 5) { this.st = 'calme'; this.wait = 1; } }
    else if (this.st === 'surprise') { pose = this.armed ? 'crouch' : 'stand'; if (this.t > this.next) this.react(); }
    else if (this.st === 'alerte' || this.st === 'fuite') {
      if (this.way.length) { sp = this.goSp; pose = this.armed ? 'ready' : 'stand'; }
      else if (this.mode === 'terre') { pose = this.armed ? 'crouch' : 'hands'; if (this.armed) this.face(g.eye); if (this.armed && this.t > this.next) { let sp2 = null; for (let i = 0; i < 24 && !sp2; i++) { const a = R() * 6.28, r = 1 + R() * 7, x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r; if (g.nav.blocked(Math.floor(x), Math.floor(z))) continue; if (this.sees(new V3(x, g.E.terr.y(x, z) + 1.5, z))) sp2 = [x, z]; } this.t = 0; if (sp2) this.go(sp2[0], sp2[1], 2.8, () => { this.mode = 'tir'; this.t = 0; this.next = 3 + R() * 4; }); else this.next = 4; } else if (!this.armed && this.role !== 'hvt' && this.t > 60) { this.t = 0; } if (this.role === 'hvt' && this.d.roam && this.t > this.next + 6) this.hide(); }
      else { pose = this.static ? (this.t % 9 < 6 ? 'aim' : 'crouch') : 'aim'; this.face(g.eye); if (pose === 'aim') this.shoot(dt); if (this.mode === 'tir' && this.t > this.next) { this.go(this.cover?.x ?? this.pos.x, this.cover?.z ?? this.pos.z, 3.4, () => { this.mode = 'terre'; this.t = 0; this.next = 3 + R() * 6; }); } if (g.calm > 75 && this.role !== 'sniper') { this.st = 'calme'; this.wait = 2; } }
    }
    if (this.st === 'duel') { this.d.duel(this, dt); pose = this.pose2 || 'crouch'; if (this.way.length) { sp = this.goSp; pose = 'ready'; } }
    this.vel.set(0, 0, 0); if (sp && this.way.length) { const w = this.way[0], dx = w[0] - this.pos.x, dz = w[1] - this.pos.z, d = Math.hypot(dx, dz); if (d < sp * dt + .08) { this.way.shift(); if (!this.way.length) { const c = this.cb; this.cb = null; c && c(); sp = 0; } } else { this.tyaw = Math.atan2(dx, dz); const st = Math.min(d, sp * dt); this.pos.x += dx / d * st; this.pos.z += dz / d * st; this.vel.set(dx / d * sp, 0, dz / d * sp); const y = g.E.terr.y(this.pos.x, this.pos.z); this.pos.y += (y - this.pos.y) * Math.min(1, dt * 12); } }
    let da = this.tyaw - this.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); this.yaw += da * Math.min(1, dt * (sp > 2 ? 9 : 4.5)); this.sync(); this.pose = pose; s.update(dt, pose, sp); if (this.st === 'calme' && pose === 'tablet') s.lookP = .1; else s.lookP = 0;
  }
  shoot(dt) {
    const g = this.g; this.fireT -= dt * g.dif.fire; if (this.fireT > 0) { const sn = this.role === 'sniper'; if (sn && this.fireT < 1.6 && ((this.fireT * 6 | 0) % 3 === 0) && g.locate > .3) { const p = this.eye(); g.px.glint(p.lerp(g.eye, .4 / p.distanceTo(g.eye)), Math.max(1, p.distanceTo(g.eye) / 420)); } return; }
    const sn = this.role === 'sniper', dist = this.pos.distanceTo(g.eye); if (g.locate < .32 || g.moving) { this.fireT = 1 + R() * 2; return; } if (!sn && dist > 950) { this.fireT = 4; return; } this.burst = (this.burst || 0) - 1; if (this.burst < 0) this.burst = sn ? 0 : 2 + (R() * 3 | 0); this.fireT = this.burst > 0 ? .11 : sn ? 4.5 + R() * 3 : 2.2 + R() * 3.5; const e = this.eye(), d = g.eye.clone().sub(e).normalize(), m = e.clone().addScaledVector(d, .7); m.y -= .06; g.px.muzzle(m, d, dist > 300 ? 1.6 : 1); const p = clamp((sn ? .75 : .13) * g.locate * g.dif.aim * (sn ? 1 : clamp(420 / dist, .25, 1.6)), 0, .9); g.incoming(this, dist, R() < p, sn ? 46 : 13);
  }
  hitBy(h, dir, E) { // renvoie vrai si mort
    let dmg = { 'tête': 9, 'thorax': 2.2, 'bassin': 1.4, 'bras': .55, 'jambe': .6 }[h.zone] * E; if (this.d.armor && h.zone === 'thorax' && E < 1.2) dmg *= .4; this.hp -= dmg; if (this.hp <= 0) { this.die(dir); return true; } this.alarm(2, null); if (h.zone === 'jambe') this.goSp = 1; return false;
  }
  die(dir, power) { if (!this.alive) return; this.alive = false; this.way = []; this.s.kill(dir, power); if (this.static && this.d.top !== undefined && R() < .35 && this.d.fall) this.fallY = this.g.E.terr.y(this.pos.x, this.pos.z); }
  remove() { this.s.root.removeFromParent(); this.s.mesh.skeleton.dispose(); }
}
export class Vehicle {
  constructor(game, d, mats) {
    this.g = game; this.d = d; this.id = d.id; const v = vehicle(mats, d.type, d.tint); Object.assign(this, { v, cols: v.cols, wheels: v.wheels, R: v.R, len: v.len, root: v.g }); this.sp = 0; this.tsp = 0; this.pos = new V3(d.x || 0, 0, d.z || 0); this.yaw = d.yaw || 0; this.occ = []; this.hp = d.hp || 3; this.root.rotation.order = 'YZX'; game.E.scene.add(this.root); if (d.s !== undefined) { this.s = d.s; this.onRoad = true; } this.cols.forEach(c => c.veh = this); this.place(0); this.inv = new THREE.Matrix4(); this.root.updateMatrixWorld(true); this.inv.copy(this.root.matrixWorld).invert();
  }
  gy(x, z) { const b = this.g.E.terr.bridge; if (b && Math.abs(x - b[0]) < 66 && Math.abs(z - b[1]) < 9) return b[2] + .17; return this.g.E.terr.y(x, z) + .02; }
  place(dt) {
    if (this.air) return; if (this.onRoad) { const p = this.g.road(this.s), q = this.g.road(this.s + (this.d.rev ? -2 : 2)); const o = (this.d.lane ?? 1.7), dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1; this.pos.set(p.x - dz / l * o, 0, p.z + dx / l * o); const ty = Math.atan2(-dz, dx); let da = ty - this.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); this.yaw += dt ? da * Math.min(1, dt * 4) : da; }
    const c = Math.cos(this.yaw), s = -Math.sin(this.yaw), h = this.len * .33, a = this.gy(this.pos.x + c * h, this.pos.z + s * h), b = this.gy(this.pos.x - c * h, this.pos.z - s * h); this.pos.y = (a + b) / 2; this.root.position.copy(this.pos); this.root.rotation.set(0, this.yaw, Math.atan2(a - b, 2 * h) + (this.tilt || 0));
  }
  side() { const c = Math.cos(this.yaw), s = -Math.sin(this.yaw); return new V3(this.pos.x + s * 2, 0, this.pos.z - c * 2); }
  board(a) { this.occ.push({ a, p: new V3(this.d.type === 'truck' ? 2.3 : .1, this.d.type === 'truck' ? 2.2 : 1.42, a.role === 'hvt' ? .42 : -.42) }); if (!this.d.noLeave) { this.tsp = this.d.speed || 15; this.g.radio?.('hvtcar'); } }
  /** segment monde ; renvoie {t,c,n,occ,local} */
  hit(a, b) { const m = this.pos; const ab = b.clone().sub(a), u = clamp(m.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1); if (a.clone().addScaledVector(ab, u).distanceTo(m) > this.len * .75 + 1.5) return null; this.inv.copy(this.root.matrixWorld).invert(); const A = a.clone().applyMatrix4(this.inv), B = b.clone().applyMatrix4(this.inv); let o = null; for (const q of this.occ) { if (!q.a.alive) continue; const d = B.clone().sub(A), t = clamp(q.p.clone().sub(A).dot(d) / d.lengthSq(), 0, 1); if (A.clone().addScaledVector(d, t).distanceTo(q.p) < .27) o = { t, occ: q }; } const h = rayBoxes(this.cols, A, B); if (o && (!h || o.t <= h.t + .6)) return { t: o.t, occ: o.occ, veh: this }; if (h) { h.n.transformDirection(this.root.matrixWorld); h.veh = this; const p = A.lerp(B, h.t), e = this.v.engine; h.eng = e && Math.abs(p.x - e[0]) < (this.d.type === 'truck' ? 1.1 : .85) && Math.abs(p.y - e[1]) < .75; h.front = p.x > e[0] - .3; } return h; }
  damage(d) { if (this.dead) return; this.hp -= d; if (this.hp <= 0) this.stop(); }
  stop() { if (this.dead) return; this.dead = true; this.tsp = 0; this.g.px.fire(this.engineW(), .45, 90); this.d.onStop?.(this); }
  engineW() { return new V3(...this.v.engine).applyMatrix4(this.root.matrixWorld); }
  boom() { if (this.burnt) return; this.burnt = true; this.dead = true; this.tsp = 0; this.sp *= .2; this.g.explode(this.pos.clone().setY(this.pos.y + 1.2), 8); this.root.traverse(o => { if (o.isMesh) { o.material = this.g.burnt; } }); for (const q of this.occ) if (q.a.alive) { q.a.alive = false; this.g.killed(q.a, { zone: 'explosion' }); } }
  update(dt) {
    this.root.visible = !(this.gone); if (this.gone) return; const ac = this.tsp > this.sp ? 3.2 : 7; this.sp += clamp(this.tsp - this.sp, -ac * dt, ac * dt);
    if (this.v.rotor) { this.rs = (this.rs || 0) + ((this.d.fly ? 34 : 0) - (this.rs || 0)) * dt * .5; this.v.rotor.rotation.y += this.rs * dt; this.v.tail.rotation.z += this.rs * 3 * dt; }
    if (this.d.update) this.d.update(this, dt); if (this.air) { this.root.position.copy(this.pos); this.root.rotation.set(this.roll || 0, this.yaw, this.pitch || 0); } else if (this.sp > .01) { if (this.onRoad) this.s += this.sp * dt * (this.d.rev ? -1 : 1); this.place(dt); for (const w of this.wheels) w.rotation.z -= this.sp * dt / this.R * (w.userData.s < 0 ? -1 : 1); }
    this.root.updateMatrixWorld(true);
  }
}
