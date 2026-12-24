// Assemblage de structures : primitives texturées à l'échelle réelle, fusionnées par matériau, avec volumes de collision.
import { THREE, G, fx, tex, rng, lerp, clamp, vnoise } from './fx.js';
import { noHeat } from './particles.js';
import { RoundedBoxGeometry } from '../lib/RoundedBoxGeometry.js';
const V3 = THREE.Vector3, M4 = THREE.Matrix4;
THREE.ShaderChunk.normal_fragment_maps = THREE.ShaderChunk.normal_fragment_maps.replace(/vec3 mapN = texture2D\( normalMap, vNormalMapUv \)\.xyz \* 2\.0 - 1\.0;/, `vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
#ifdef PACKN
 mapN.z = sqrt(max(0.05, 1. - dot(mapN.xy, mapN.xy)));
#endif`);
const SC = { concrete: .28, plaster: .3, metal: .42, corr: .42, wood: .55, steel: 1.4, asphalt: .3, fabric: 1.1, camo: .8, rubber: 1, dark: 1, glass: 1, lamp: 1, net: 1, gun: 2.2, poly: 2.4, bag: 1.2, tile: .3 };
let MATS = null;
export async function materials() {
  if (MATS) return MATS; const P = async (n, o = {}, key = 'pk') => { const [c, t] = await Promise.all([o.noMap ? null : tex((o.c || n) + (o.c ? '.jpg' : '_c.jpg'), { srgb: true }), tex(n + '_n.jpg')]); const m = new THREE.MeshStandardMaterial({ map: c, normalMap: t, vertexColors: true, roughness: o.r ?? 1.05, metalness: o.m ?? 0, side: o.ds ? THREE.DoubleSide : THREE.FrontSide }); m.normalScale.set(o.ns ?? 1, -(o.ns ?? 1)); if (o.env) m.envMapIntensity = o.env; m.userData.keep = true;
    return fx(m, { key: key + (o.snow === 0 ? '0' : '') + (o.soft ? 's' : ''), defines: { PACKN: 1 }, vpars: 'varying vec3 vKP;', vend: 'vKP=(modelMatrix*vec4(transformed,1.)).xyz;', fpars: 'varying vec3 vKP; float kh(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); } float kn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(kh(i),kh(i+vec3(1,0,0)),f.x),mix(kh(i+vec3(0,1,0)),kh(i+vec3(1,1,0)),f.x),f.y),mix(mix(kh(i+vec3(0,0,1)),kh(i+vec3(1,0,1)),f.x),mix(kh(i+vec3(0,1,1)),kh(i+1.),f.x),f.y),f.z); }', map: o.noMap || o.snow === 0 ? '' : '{ float k=kn(vKP*.55)*.65+kn(vKP*1.7)*.35; vec3 av=textureLod(map,vMapUv,8.).rgb, c2=texture2D(map,vMapUv*.37+.21).rgb, c1=texture2D(map,vMapUv).rgb; vec3 want=' + (o.soft ? 'mix(mix(av,c1,.09),mix(c1,c2,.5),.35*smoothstep(.5,.85,k))' : 'mix(mix(av,c1,.28),mix(c1,c2,.35),smoothstep(.42,.78,k))') + '; diffuseColor.rgb*=want/max(c1,vec3(.02))*(.84+.3*kn(vKP*.13+3.)); }', rough: 'roughnessFactor=clamp(roughness*texture2D(normalMap,vNormalMapUv).b,.06,1.); roughnessFactor=mix(roughnessFactor,.2,uWet*.55);', norm: o.snow === 0 ? '' : 'if(uSnow>0.){ vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz); float s=uSnow*smoothstep(.62,.85,wn.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.88,.94),s); roughnessFactor=mix(roughnessFactor,.8,s); }' }); };
  // l'albédo est lu avant la normale : la neige modifie diffuseColor avant l'éclairage, ce qui suffit
  const S = (o, k, x = {}) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o }); m.userData.keep = true; return fx(m, { key: k, ...x }); };
  const [concrete, plaster, metal, wood, steel, asphalt, fabric, camoD] = await Promise.all([P('concrete'), P('plaster', { soft: 1 }), P('metal', { m: .12, r: 1.25, soft: 1 }), P('wood'), P('steel', { m: .9, r: .95 }), P('asphalt'), P('fabric', { noMap: 1, ds: 1 }), P('fabric', { c: 'camo_wood', ds: 1 })]);
  const gun = await P('steel', { noMap: 1, m: .82, r: .95, ns: .35, snow: 0 }), poly = await P('fabric', { noMap: 1, m: 0, r: .72, ns: .22, snow: 0 });
  MATS = { concrete, plaster, metal, corr: metal, wood, steel, asphalt, fabric, camo: camoD, bag: fabric, gun, poly, tile: metal,
    rubber: S({ color: 0x1b1b1c, roughness: .92 }, 'flat'), dark: S({ color: 0x0b0c0e, roughness: .8 }, 'flat'), glass: S({ color: 0x0d1418, roughness: .06, metalness: .3, envMapIntensity: 1.6, side: THREE.DoubleSide }, 'flat'),
    lamp: S({ color: 0x111111, emissive: 0xffd9a0, emissiveIntensity: 1 }, 'lamp', { emis: 'totalEmissiveRadiance*=vColor.rgb*14.;', map: 'diffuseColor.rgb*=.1;' }),
    net: S({ color: 0x8c9094, metalness: .6, roughness: .5, side: THREE.DoubleSide, transparent: true, alphaTest: .02 }, 'net', { fpars: '', map: `{ vec2 p=vNetUv*9.; p=vec2(p.x+p.y,p.x-p.y); vec2 w=fwidth(p); vec2 f=abs(fract(p)-.5); float lw=.07; vec2 q=smoothstep(vec2(.5-lw)-w,vec2(.5-lw)+w,f); float a=max(q.x,q.y); float fade=clamp(max(w.x,w.y)*1.2,0.,1.); diffuseColor.a=mix(a,.26,fade); }`, vpars: 'varying vec2 vNetUv;', vert: 'vNetUv=uv;' }),
    flag: S({ side: THREE.DoubleSide, roughness: .9 }, 'flag', { vpars: '#define FLW 1.9', vert: 'float fk=uv.x; vec3 fw=vec3(uWind.x,0.,uWind.y); float wp=clamp(uWind.z/9.,0.,1.); vec3 b=position-vec3(uv.x*FLW,0.,0.); vec3 dirr=normalize(vec3(fw.x*wp,-(1.-wp)*1.1,fw.z*wp)+vec3(1e-4)); float rip=sin(uv.x*9.-uTime*(4.+uWind.z*1.3)+uv.y*2.)*.16*uv.x*(.3+wp); transformed=(transpose(mat3(modelMatrix))*(dirr*uv.x*FLW+vec3(-fw.z,0.,fw.x)*rip))+b;' }) };
  { // objets réels scannés (Poly Haven) : baril, caisse, pneu, voiture bâchée…
    const j = await (await fetch('assets/objets.json')).json(), M = { baril: .15, fut: .15, bidon: .1, gaz: .15, coffret: .1 }; MATS.obj = {};
    await Promise.all(Object.entries(j).map(async ([n, o]) => {
      const b = Uint8Array.from(atob(o.d), c => c.charCodeAt(0)).buffer; let q = 0; const p = new Int16Array(b, q, o.n * 3); q += o.n * 6; const nn = new Int8Array(b, q, o.n * 3); q += o.n * 3; q += q % 2; const u = new Uint16Array(b, q, o.n * 2); q += o.n * 4; const ix = new Uint16Array(b, q, o.k);
      const P3 = new Float32Array(o.n * 3); for (let i = 0; i < P3.length; i++) P3[i] = p[i] / 32767 * o.s; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P3, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(nn, v => v / 127), 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(o.n * 3).fill(255), 3, true)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeBoundingSphere(); g.userData.keep = true;
      MATS.obj[n] = { g, m: await P('obj_' + n, { snow: 0, m: M[n] || 0, r: 1 }) };
    }));
  }
  noHeat(MATS.net); { const f = MATS.net.onBeforeCompile; MATS.net.onBeforeCompile = s => { f(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vNetUv;'); }; }
  return MATS;
}
const col3 = c => Array.isArray(c) ? c : [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255].map(v => Math.pow(v, 2.2));
export class Kit {
  constructor(o = {}) { this.b = {}; this.rl = {}; this.m = new M4(); this.st = []; this.cols = []; this.o = o; }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { this.st.push(this.m.clone()); this.m.multiply(new M4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new V3(1, 1, 1))); return this; }
  pop() { this.m = this.st.pop(); return this; }
  /** pose un objet scanné ; i : [x, y, z, rotation y, échelle, rotation x] */
  real(n, x = 0, y = 0, z = 0, ry = 0, s = 1, rx = 0) { this.push(x, y, z, ry, rx); (this.rl[n] ||= []).push(this.m.clone().scale(new V3(s, s, s))); return this.pop(); }
  at(x, y, z, ry, fn) { this.push(x, y, z, ry); fn(this); return this.pop(); }
  /** ajoute une géométrie ; uv: 'box' recalcule des UV à l'échelle réelle */
  geo(mat, g, tint = [1, 1, 1], { uv = 'box', ao = 0, h = 3 } = {}) {
    if (g.index) g = g.toNonIndexed(); const B = this.b[mat] || (this.b[mat] = { p: [], n: [], u: [], c: [] }), p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, nm = new THREE.Matrix3().getNormalMatrix(this.m), v = new V3(), w = new V3(), c = col3(tint), s = SC[mat] || 1;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); w.fromBufferAttribute(n, i); if (uv === 'box') { const a = Math.abs(w.x), b = Math.abs(w.y), d = Math.abs(w.z); if (b >= a && b >= d) B.u.push(v.x * s, v.z * s); else if (a > d) B.u.push(v.z * s, v.y * s); else B.u.push(v.x * s, v.y * s); } else B.u.push(u.getX(i) * (uv === 'keep' ? 1 : uv), u.getY(i) * (uv === 'keep' ? 1 : uv)); const k = ao ? 1 - ao * (1 - clamp(v.y / h, 0, 1)) : 1; v.applyMatrix4(this.m); w.applyMatrix3(nm).normalize(); B.p.push(v.x, v.y, v.z); B.n.push(w.x, w.y, w.z); B.c.push(c[0] * k, c[1] * k, c[2] * k); } g.dispose(); return this;
  }
  /** boîte centrée en x,z, posée sur y */
  box(mat, x, y, z, w, h, d, o = {}) {
    if (o.r) { const g = new RoundedBoxGeometry(w, h, d, o.seg || 2, Math.min(o.r, w * .49, h * .49, d * .49)); this.push(x, y + h / 2, z, o.ry || 0, o.rx || 0, o.rz || 0); this.geo(mat, g, o.t); } else { this.push(x - (o.ux || 0), y + h / 2, z, o.ry || 0, o.rx || 0, o.rz || 0); const g = new THREE.BoxGeometry(w, h, d); g.translate(o.ux || 0, 0, 0); this.geo(mat, g, o.t, { ao: 0 }); }
    if (o.col) { if (o.ux) { this.pop(); this.push(x, y + h / 2, z); } this.collide(w / 2, h / 2, d / 2, o.col === true ? 'wall' : o.col); } return this.pop();
  }
  cyl(mat, x, y, z, r1, r2, h, o = {}) { this.push(x, y + (o.c ? 0 : h / 2), z, o.ry || 0, o.rx || 0, o.rz || 0); this.geo(mat, new THREE.CylinderGeometry(r2, r1, h, o.s || 16, o.hs || 1, !!o.open), o.t, { uv: o.uv || 'box' }); if (o.col) this.collide(Math.max(r1, r2) * .92, h / 2, Math.max(r1, r2) * .92, o.col === true ? 'wall' : o.col); return this.pop(); }
  sph(mat, x, y, z, r, o = {}) { this.push(x, y, z); const g = new THREE.SphereGeometry(r, o.s || 20, o.s2 || 14, 0, 6.2832, 0, o.half ? Math.PI / 2 : Math.PI); if (o.sc) g.scale(...o.sc); this.geo(mat, g, o.t); if (o.col) this.collide(r * .8, r * .8, r * .8, 'wall'); return this.pop(); }
  /** tube entre deux points */
  bar(mat, a, b, r, o = {}) { const A = new V3(...a), B = new V3(...b), d = B.clone().sub(A), L = d.length(); this.st.push(this.m.clone()); this.m.multiply(new M4().compose(A.add(B).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize()), new V3(1, 1, 1))); this.geo(mat, o.sq ? new THREE.BoxGeometry(r * 2, L, r * 2) : new THREE.CylinderGeometry(o.r2 ?? r, r, L, o.s || 6), o.t); return this.pop(); }
  /** profil extrudé (points [x,y]) centré en z */
  ext(mat, pts, d, o = {}) { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); (o.holes || []).forEach(h => s.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))))); const b = o.b ?? .002, g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-4, d - 2 * b), bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: o.bs || 2, curveSegments: 10 }); g.translate(0, 0, -d / 2 + b); this.push(o.x || 0, o.y || 0, o.z || 0, o.ry || 0, o.rx || 0, o.rz || 0); this.geo(mat, g, o.t); return this.pop(); }
  /** révolution autour de l'axe x : profil [x, r] */
  lat(mat, prof, o = {}) { const g = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(Math.max(p[1], 1e-5), p[0])), o.s || 28); g.rotateZ(-Math.PI / 2); this.push(o.x || 0, o.y || 0, o.z || 0); this.geo(mat, g, o.t); return this.pop(); }
  collide(hx, hy, hz, kind = 'wall') { const p = new V3(), q = new THREE.Quaternion(), s = new V3(); this.m.decompose(p, q, s); const inv = this.m.clone().invert(); const c = { x: p.x, y: p.y, z: p.z, hx, hy, hz, inv, m: this.m.clone(), kind, r: Math.hypot(hx, hz), R: Math.hypot(hx, hy, hz) }; this.cols.push(c); return c; }
  /** mur avec ouvertures : plan xy, épaisseur t, ouvertures {x,y,w,h} (x depuis le centre) */
  wall(mat, L, H, t, ops = [], o = {}) {
    const xs = [...new Set([-L / 2, L / 2, ...ops.flatMap(q => [q.x - q.w / 2, q.x + q.w / 2])])].sort((a, b) => a - b); for (let i = 0; i < xs.length - 1; i++) { const a = xs[i], b = xs[i + 1], m = (a + b) / 2, cut = ops.filter(q => m > q.x - q.w / 2 && m < q.x + q.w / 2).sort((p, q) => p.y - q.y); let y = 0; for (const q of [...cut, { y: H, h: 0 }]) { if (q.y - y > .01) this.box(mat, m, y, 0, b - a + .001, q.y - y, t, { t: o.t, ux: m, col: o.nocol ? 0 : (o.col || 'wall') }); y = q.y + q.h; } }
  }
  build(mats, o = {}) { const g = new THREE.Group(); for (const k in this.b) { const B = this.b[k], q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2)); q.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3)); q.computeBoundingSphere(); const m = new THREE.Mesh(q, mats[k]); m.castShadow = o.cast !== false && k !== 'net' && k !== 'lamp'; m.receiveShadow = true; m.name = k; g.add(m); } for (const n in this.rl) { const L = this.rl[n], m = new THREE.InstancedMesh(mats.obj[n].g, mats.obj[n].m, L.length); L.forEach((q, i) => m.setMatrixAt(i, q)); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); m.name = n; g.add(m); } return g; }
}
/** segment contre boîtes orientées ; renvoie {t,c,n} le plus proche */
const _a = new V3(), _b = new V3();
export function rayBoxes(cols, a, b, skip) {
  let best = null, bt = 1; const L = a.distanceTo(b), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mz = (a.z + b.z) / 2;
  for (const c of cols) { if (c.off || (skip && skip(c))) continue; const rr = c.R + L / 2; if (Math.abs(c.x - mx) > rr || Math.abs(c.y - my) > rr || Math.abs(c.z - mz) > rr) continue; _a.copy(a).applyMatrix4(c.inv); _b.copy(b).applyMatrix4(c.inv); let t0 = 0, t1 = 1, ax = -1, sg = 1, ok = true; for (let i = 0; i < 3; i++) { const o = i === 0 ? _a.x : i === 1 ? _a.y : _a.z, d = (i === 0 ? _b.x : i === 1 ? _b.y : _b.z) - o, h = i === 0 ? c.hx : i === 1 ? c.hy : c.hz; if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) { ok = false; break; } continue; } let u = (-h - o) / d, v = (h - o) / d, s = -1; if (u > v) { [u, v] = [v, u]; s = 1; } if (u > t0) { t0 = u; ax = i; sg = s; } if (v < t1) t1 = v; if (t0 > t1) { ok = false; break; } } if (ok && t0 < bt) { bt = t0; const n = new V3(ax === 0 ? sg : 0, ax === 1 ? sg : 0, ax === 2 ? sg : 0); best = { t: t0, c, n: n.transformDirection(c.m) }; } }
  return best;
}
