// Végétation : conifères, feuillus, palmiers, buissons et rochers instanciés, trois niveaux de détail + imposteurs.
import { THREE, G, fx, tex, rng, clamp, lerp, fbm, vnoise } from './fx.js';
const V3 = THREE.Vector3;
class Geo { // accumulateur
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  v(p, n, u, v, c) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.c.push(c[0], c[1], c[2]); return this.p.length / 3 - 1; }
  get count() { return this.i.length; }
}
function tube(g, pts, rad, rs, col, vs = 1) { // pts: V3[], rad: nombre[]
  let ref = new V3(1, 0, 0); const rows = []; let L = 0;
  pts.forEach((p, k) => { const t = (pts[k + 1] || p).clone().sub(pts[k - 1] || p).normalize(), a = new V3().crossVectors(t, ref).normalize(), b = new V3().crossVectors(t, a); ref = new V3().crossVectors(a, t).multiplyScalar(1); ref = b.clone().negate(); if (k) L += p.distanceTo(pts[k - 1]); const row = []; for (let q = 0; q <= rs; q++) { const f = q / rs * Math.PI * 2, n = a.clone().multiplyScalar(Math.cos(f)).addScaledVector(b, Math.sin(f)); row.push(g.v(p.clone().addScaledVector(n, rad[k]), n, q / rs * Math.max(1, Math.round(rad[0] * 6)), L * vs * .6, col)); } rows.push(row); });
  for (let k = 0; k < rows.length - 1; k++) for (let q = 0; q < rs; q++) { const a = rows[k][q], b = rows[k][q + 1], c = rows[k + 1][q], d = rows[k + 1][q + 1]; g.i.push(a, c, b, b, c, d); }
}
function card(g, o, dir, side, len, wid, droop, seg, center, col0, col1, up = .35) {
  const rows = []; let p = o.clone(), d = dir.clone();
  for (let s = 0; s <= seg; s++) { const t = s / seg, c = [0, 1, 2].map(k => lerp(col0[k], col1[k], t)); const w = wid * .5; const row = []; for (const e of [-1, 1]) { const q = p.clone().addScaledVector(side, e * w), n = q.clone().sub(center).normalize(); n.y += up; n.normalize(); row.push(g.v(q, n, e * .5 + .5, t, c)); } rows.push(row); d.y -= droop / seg; d.normalize(); p.addScaledVector(d, len / seg); }
  for (let s = 0; s < seg; s++) { const [a, b] = rows[s], [c, e] = rows[s + 1]; g.i.push(a, b, c, c, b, e); }
}
function finish(bark, leaf) { // géométrie à deux groupes
  const g = new THREE.BufferGeometry(), nb = bark.p.length / 3; const P = bark.p.concat(leaf.p), N = bark.n.concat(leaf.n), U = bark.u.concat(leaf.u), C = bark.c.concat(leaf.c), I = bark.i.concat(leaf.i.map(i => i + nb));
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  g.addGroup(0, bark.i.length, 0); g.addGroup(bark.i.length, leaf.i.length, 1); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}
const W3 = [1, 1, 1];
export function spruce(seed, lod, H = 15) {
  const r = rng(seed), b = new Geo(), l = new Geo(), n = lod ? 3 : 7, pts = [], rad = []; for (let k = 0; k <= n; k++) { const t = k / n; pts.push(new V3(Math.sin(t * 2 + seed) * .12, t * H, Math.cos(t * 3 + seed) * .1)); rad.push(.19 * (1 - t) + .012); } tube(b, pts, rad, lod ? 4 : 8, [.55, .5, .46]);
  const step = lod ? 1.0 : .37, per = lod ? 5 : 6; let a0 = r() * 6;
  for (let y = H * .07; y < H * .985; y += step * (.8 + r() * .4) * (1 - .35 * y / H)) { const t = y / H, L = (Math.pow(1 - t, .82) * 3.05 + .28) * (.82 + r() * .32); a0 += 2.4; for (let k = 0; k < per; k++) { if (!lod && t < .22 && r() < .35) continue; const a = a0 + k / per * 6.283 + r() * .5, el = lerp(-.12, .75, t * t) + (r() - .5) * .22, d = new V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), s = new V3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(d, (r() - .5) * 1.3), sh = .5 + .3 * t; const o = new V3(0, y, 0).addScaledVector(d, .06), ll = L * (.8 + r() * .35); card(l, o, d, s, ll, ll * (lod ? .98 : .74), .42 * (1 - t) + .06, lod ? 1 : 2, new V3(0, y - 1.1, 0), [sh, sh, sh], [1.02, 1.02, 1.0], .5); } }
  card(l, new V3(0, H * .93, 0), new V3(0, 1, 0), new V3(1, 0, 0), H * .09, .7, 0, 1, new V3(0, H * .85, 0), [.8, .8, .8], W3); card(l, new V3(0, H * .93, 0), new V3(0, 1, 0), new V3(0, 0, 1), H * .09, .7, 0, 1, new V3(0, H * .85, 0), [.8, .8, .8], W3); return finish(b, l);
}
export function broad(seed, lod, { H = 11, crown = .35, spread = .75, leaf = 1.25, trunk = .2, dens = 1 } = {}) {
  const r = rng(seed), b = new Geo(), l = new Geo(), ctr = new V3(0, H * (.35 + crown), 0);
  const grow = (o, d, L, R, lv) => { const n = lv === 0 ? 6 : lv === 1 ? 4 : 2, pts = [o.clone()], rad = [R]; let p = o.clone(), dd = d.clone(); for (let k = 1; k <= n; k++) { dd.x += (r() - .5) * .28; dd.z += (r() - .5) * .28; dd.y += lv ? .10 : .02; dd.normalize(); p = p.clone().addScaledVector(dd, L / n); pts.push(p); rad.push(R * (1 - k / n * .72)); } if (lv < (lod ? 1 : 2)) tube(b, pts, rad, lv ? (lod ? 3 : 5) : (lod ? 5 : 9), [.8, .8, .8]);
    if (lv < 2) { const c = lv === 0 ? 11 : 5; for (let k = 0; k < c; k++) { const t = lv === 0 ? lerp(crown, 1, (k + r() * .7) / c) : lerp(.3, 1, (k + r()) / c), i = Math.min(n - 1, t * n | 0), f = t * n - i, q = pts[i].clone().lerp(pts[Math.min(n, i + 1)], clamp(f, 0, 1)), a = k * 2.4 + r() * .8, el = lv === 0 ? lerp(.25, 1.05, t) : .25 + r() * .5, nd = new V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)); if (lv) nd.addScaledVector(d, .7).normalize(); grow(q, nd, L * (lv === 0 ? spread * lerp(.62, .28, t) : .5) * (.8 + r() * .4), rad[Math.min(n, i)] * .5, lv + 1); } }
    if (lv === 2 || (lv === 1 && r() < .8)) { const m = Math.round((lod ? 1.3 : 3) * dens); for (let k = 0; k < m; k++) { const q = pts[pts.length - 1 - (k % 2)].clone(), a = r() * 6.283, el = r() * 1.1 - .2, nd = new V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).addScaledVector(dd, .5).normalize(), s = new V3().crossVectors(nd, new V3(r() - .5, r(), r() - .5)).normalize(), sz = leaf * (lod ? 2.0 : 1) * (.75 + r() * .5), h = clamp(q.clone().sub(ctr).length() / (H * .38), .35, 1) * (.75 + .35 * clamp((q.y - H * .4) / (H * .5), 0, 1)); card(l, q.addScaledVector(nd, -sz * .25), nd, s, sz, sz, .25, 1, ctr, [h * .8, h * .8, h * .8], [h, h, h], .25); } } };
  grow(new V3(0, -.2, 0), new V3(0, 1, 0), H * .92, trunk, 0); return finish(b, l);
}
export function bush(seed, S = 1, n = 16) { const r = rng(seed), l = new Geo(), b = new Geo(); for (let k = 0; k < n; k++) { const a = r() * 6.283, el = .35 + r() * 1.0, d = new V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), s = new V3().crossVectors(d, new V3(r() - .5, .6, r() - .5)).normalize(), o = new V3((r() - .5) * .5 * S, -.05, (r() - .5) * .5 * S); card(l, o, d, s, S * (.8 + r() * .5), S * (.8 + r() * .4), .3, 1, new V3(0, -.3, 0), [.4, .4, .4], W3); } return finish(b, l); }
export function palm(seed, lod) {
  const r = rng(seed), b = new Geo(), l = new Geo(), H = 7.5 + r() * 2, pts = [], rad = [], n = lod ? 4 : 9; for (let k = 0; k <= n; k++) { const t = k / n; pts.push(new V3(t * t * .9, t * H, Math.sin(t * 2) * .3)); rad.push(.2 - .06 * t + (k === n ? .07 : 0)); } tube(b, pts, rad, lod ? 5 : 9, [.8, .68, .52], 2); const top = pts[n].clone();
  const m = lod ? 14 : 26; for (let k = 0; k < m; k++) { const a = k * 2.4, el = lerp(1.15, -.55, k / m), d = new V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), s = new V3(-Math.sin(a), 0, Math.cos(a)), t = k / m; card(l, top.clone(), d, s, 3.1 + r() * .7, 1.35, 1.25, lod ? 3 : 6, top.clone().add(new V3(0, -1.2, 0)), [.7 - .2 * t, .7 - .2 * t, .6 - .2 * t], [1 + .25 * t, 1, .9 - .35 * t], .6); } return finish(b, l);
}
export function rockGeo(seed, det = 4) {
  const r = rng(seed), g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, pl = []; for (let k = 0; k < 11; k++) pl.push([new V3(r() - .5, r() - .42, r() - .5).normalize(), .52 + r() * .4]);
  const v = new V3(), sx = .8 + r() * .7, sy = .55 + r() * .35, sz = .8 + r() * .5; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); let k = 1; for (const [n, d] of pl) { const q = v.dot(n); if (q > .05) k = Math.min(k, d / q); } k *= 1 + .05 * vnoise(v.x * 5 + seed, v.y * 5 + v.z * 4) + .035 * vnoise(v.x * 13, v.z * 13 + v.y * 9); v.multiplyScalar(k); p.setXYZ(i, v.x * sx, v.y * sy, v.z * sz); }
  // soude les sommets pour des normales continues
  const m = new Map(), P = [], I = []; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(x => x.toFixed(4)).join(); if (!m.has(k)) { m.set(k, P.length / 3); P.push(p.getX(i), p.getY(i), p.getZ(i)); } I.push(m.get(k)); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setIndex(I); o.computeVertexNormals(); g.dispose(); return o;
}
function palmTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const x = c.getContext('2d'); x.lineCap = 'round'; const r = rng(4);
  for (let i = 0; i < 90; i++) { const t = i / 90, y = 505 - t * 480, L = Math.sin(Math.min(1, t * 1.35 + .12) * Math.PI * .93) * 118 + 8; for (const s of [-1, 1]) { const g = 90 + r() * 60; x.strokeStyle = `rgb(${g * .62 | 0},${g | 0},${g * .36 | 0})`; x.lineWidth = 4.2; x.beginPath(); x.moveTo(128, y); x.quadraticCurveTo(128 + s * L * .6, y - 22, 128 + s * L, y - 6 - r() * 26); x.stroke(); } } x.strokeStyle = '#a79a5c'; x.lineWidth = 7; x.beginPath(); x.moveTo(128, 512); x.lineTo(128, 16); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const LEAF_V = `{ vec4 ip=instanceMatrix*vec4(transformed,1.); vec3 io=instanceMatrix[3].xyz; float ph=io.x*.13+io.z*.17; float hh=max(ip.y-io.y,0.); float sw=(sin(uTime*1.1+ph)+.5*sin(uTime*2.3+ph*2.))*.0016*uWind.z*hh*hh*.06+uWind.z*.0009*hh; vec3 f=vec3(uWind.x,0.,uWind.y)*sw; f+=vec3(sin(uTime*3.1+position.x*3.+ph),sin(uTime*2.7+position.z*3.),cos(uTime*3.4+position.y*2.))*.006*uWind.z*FLUT; transformed+=transpose(mat3(instanceMatrix))*f/max(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),1e-4); }`;
export function leafMat(map, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: .42, roughness: .68, color: o.color || 0xffffff, alphaToCoverage: true });
  return fx(m, { key: 'leaf' + (o.imp ? 'I' : ''), defines: { FLUT: o.imp ? '0.0' : '1.0' }, vert: '#ifdef USE_INSTANCING\n' + LEAF_V + '\n#endif', norm: 'normal=normalize(vNormal);', fpars: 'uniform float uTr;', uniforms: { uTr: { value: o.trans ?? .5 } },
    map: `{ vec2 ts=vec2(textureSize(map,0)); vec2 ux=dFdx(vMapUv)*ts, uy=dFdy(vMapUv)*ts; float ld=max(0.,.5*log2(max(dot(ux,ux),dot(uy,uy)))); diffuseColor.a*=1.+ld*.22; } if(uSnow>0.){ vec3 wn=normalize((vec4(vNormal,0.)*viewMatrix).xyz); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.86,.92),uSnow*smoothstep(.15,.75,wn.y+dot(diffuseColor.rgb,vec3(1.2)))*.85); }`,
    emis: (o.imp ? 'if(uSnow>0.) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.70,.76,.84),uSnow*(.25+.35*fract(sin(dot(floor(vMapUv*vec2(9.,26.)),vec2(12.9,78.2)))*43758.5)));' : '') + 'vec3 vd=normalize(vFogW); float tl=pow(max(dot(vd,uSun),0.),3.)*.55+.10*max(uSun.y,0.); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.1,1.15,.55)*uSunCol*tl*uTr*.30*(1.-uSnow*.8);' });
}
export const triplanar = (sc, ns = 1) => ({ // roche : projection selon la position monde
  vpars: 'varying vec3 vTP; varying vec3 vTN;', vend: `{ vec4 wp=vec4(transformed,1.); vec3 on=objectNormal; \n#ifdef USE_INSTANCING\n wp=instanceMatrix*wp; on=mat3(instanceMatrix)*on; \n#endif\n vTP=(modelMatrix*wp).xyz; vTN=normalize(mat3(modelMatrix)*on); }`,
  fpars: 'varying vec3 vTP; varying vec3 vTN; uniform sampler2D tC,tN2; vec3 tpN; float tpR;',
  map: `{ vec3 a=pow(abs(normalize(vTN)),vec3(4.)); a/=a.x+a.y+a.z; vec3 p=vTP*${sc.toFixed(3)}; vec3 c=texture2D(tC,p.zy).rgb*a.x+texture2D(tC,p.xz).rgb*a.y+texture2D(tC,p.xy).rgb*a.z; vec3 n1=texture2D(tN2,p.zy).xyz,n2=texture2D(tN2,p.xz).xyz,n3=texture2D(tN2,p.xy).xyz; tpR=n1.b*a.x+n2.b*a.y+n3.b*a.z; n1.xy=n1.xy*2.-1.;n2.xy=n2.xy*2.-1.;n3.xy=n3.xy*2.-1.; tpN=normalize(normalize(vTN)+(vec3(0.,-n1.y,n1.x)*a.x+vec3(n2.x,0.,n2.y)*a.y+vec3(n3.x,-n3.y,0.)*a.z)*${ns.toFixed(2)}); diffuseColor.rgb*=c; if(uSnow>0.) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.88,.94),uSnow*smoothstep(.45,.75,tpN.y)); }`,
  rough: 'roughnessFactor=clamp(tpR*roughness*1.1,.1,1.);', norm: 'normal=normalize((viewMatrix*vec4(tpN,0.)).xyz);' });

/** arbre lointain : photo d'un vrai arbre scanné, toujours tournée vers la caméra ; deux plans croisés servent aux ombres */
function photoTree(map, H, W, o) {
  const l = new Geo(), c = new V3(0, H * .35, 0); for (const a of [0, Math.PI / 2]) card(l, new V3(0, -.03 * H, 0), new V3(0, 1, 0), new V3(Math.cos(a), 0, Math.sin(a)), H, W, 0, 1, c, W3, W3, .3);
  const g = finish(new Geo(), l); g.clearGroups(); const n = g.attributes.position.count, q = new Float32Array(n * 2); for (let i = 0; i < n; i++) { q[i * 2] = i < n / 2 ? (g.attributes.uv.getX(i) - .5) * W : 0; q[i * 2 + 1] = i < n / 2 ? 1 : 0; } g.setAttribute('aB', new THREE.BufferAttribute(q, 2));
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: .4, roughness: .85, color: o.color || 0xffffff, alphaToCoverage: true });
  fx(m, { key: 'photoTree', uniforms: { uTr: { value: o.trans ?? .5 } }, vpars: 'attribute vec2 aB; varying vec3 vRt;',
    vert: `#ifdef USE_INSTANCING
    { vec3 io=instanceMatrix[3].xyz; vec3 f=cameraPosition-io; f.y=0.; vec3 rt=normalize(cross(vec3(0.,1.,0.),f)); float sc=length(instanceMatrix[0].xyz); float fl=fract(io.x*.37+io.z*.11)<.5?-1.:1.; vRt=rt; float hh=position.y*sc; vec3 w=rt*aB.x*sc*fl*(.88+.24*fract(io.z*.31)); w.y=position.y*length(instanceMatrix[1].xyz); float ph=io.x*.13+io.z*.17; w.xz+=uWind.xy*(sin(uTime*1.1+ph)*.0009+.0012)*uWind.z*hh*hh*.06; if(aB.y<.5) w=vec3(0.,-9.,0.); transformed=transpose(mat3(instanceMatrix))*w/max(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),1e-4); }
    #endif`,
    fpars: 'uniform float uTr; varying vec3 vRt;', map: `{ vec2 ts=vec2(textureSize(map,0)); vec2 ux=dFdx(vMapUv)*ts, uy=dFdy(vMapUv)*ts; float ld=max(0.,.5*log2(max(dot(ux,ux),dot(uy,uy)))); diffuseColor.a*=1.+ld*.2; if(uSnow>0.){ float l=dot(sampledDiffuseColor.rgb,vec3(.3,.6,.1)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.85,.92),uSnow*smoothstep(.055,.15,l)*.85); } }`,
    norm: '{ vec3 rt=normalize(vRt), fw=normalize(cross(rt,vec3(0.,1.,0.))); float sx=dot(normalize(vFogW),rt); float lum=dot(diffuseColor.rgb,vec3(.3,.6,.1)); vec3 wn=normalize(rt*(dFdx(vMapUv.x)>0.?1.:-1.)*(vMapUv.x-.5)*2.4-fw*.0+vec3(0.,.35+.5*(vMapUv.y-.4),0.)-normalize(vFogW)*.75); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); }',
    emis: 'vec3 vd=normalize(vFogW); float tl=pow(max(dot(vd,uSun),0.),3.)*.55+.10*max(uSun.y,0.); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.1,1.15,.55)*uSunCol*tl*uTr*.30*(1.-uSnow*.8);' });
  return { g, m };
}
const CELL = 128;
export class Forest {
  constructor() { this.root = new THREE.Group(); this.cells = []; this.species = {}; }
  async init(kinds, renderer) {
    const [pineC, pineN, oakC, oakN] = await Promise.all([tex('bark_pine_c.jpg', { srgb: true }), tex('bark_pine_n.jpg'), tex('bark_oak_c.jpg', { srgb: true }), tex('bark_oak_n.jpg')]);
    const lt = n => tex(`leaf_${n}.png`, { srgb: true, repeat: false }), fir = () => tex('leaf_fir.webp', { srgb: true, repeat: false }), ph = async (n, H, W, o = {}) => photoTree(await tex(`arbre_${n}.webp`, { srgb: true, repeat: false }), H, W, o);
    const bk = (c, n, col, k) => fx(new THREE.MeshStandardMaterial({ map: c, normalMap: n, vertexColors: true, color: col, roughness: .95 }), { key: 'bark', vert: '#ifdef USE_INSTANCING\n' + LEAF_V.replace('FLUT', '0.') + '\n#endif' });
    const D = {
      spruce: async () => ({ g: [spruce(1, 0), spruce(1, 1)], m: [bk(pineC, pineN, 0xffffff), leafMat(await fir(), { color: 0xffffff, trans: .4 })], imp: await ph('sapin', 16.5, 8.25, { trans: .16 }) }),
      spruce2: async () => ({ g: [spruce(5, 0, 11), spruce(5, 1, 11)], m: [bk(pineC, pineN, 0xffffff), leafMat(await fir(), { color: 0xffffff, trans: .4 })], imp: await ph('sapin2', 11, 7, { trans: .16 }) }),
      aspen: async () => ({ g: [broad(3, 0, { H: 12, spread: .42, crown: .22, trunk: .13, leaf: 1.25, dens: 2 }), broad(3, 1, { H: 12, spread: .42, crown: .22, trunk: .13, leaf: 1.25, dens: 2 })], m: [bk(oakC, oakN, 0xe8e4dc), leafMat(await lt('aspen'), { color: 0xffe6b8, trans: .9 })], imp: await ph('feuillu', 11.5, 9, { color: 0xffb45a, trans: .6 }) }),
      oak: async () => ({ g: [broad(7, 0, { H: 10, spread: .85, crown: .25, trunk: .3, leaf: 1.4, dens: 1.35 }), broad(7, 1, { H: 10, spread: .85, crown: .25, trunk: .3, leaf: 1.4, dens: 1.35 })], m: [bk(oakC, oakN, 0xffffff), leafMat(await lt('oak'), { color: 0xc8cfa8, trans: .7 })], imp: await ph('feuillu', 10.5, 10, { color: 0xe4e0c0, trans: .5 }) }),
      bush: async () => ({ g: [bush(2, 1.3, 20), bush(2, 1.5, 8)], m: [bk(oakC, oakN, 0xffffff), leafMat(await lt('ash'), { color: 0xc4c89c, trans: .6 })], small: 1, imp: await ph('buisson', 1.9, 1.78) }),
      scrub: async () => ({ g: [bush(4, .75, 18), bush(4, .85, 7)], m: [bk(oakC, oakN, 0xffffff), leafMat(await lt('ash'), { color: 0xd8c08c, trans: .5 })], small: 1, imp: await ph('broussaille', 1.25, 1.28, { color: 0xffe2b8 }) }),
      palm: async () => ({ g: [palm(3, 0), palm(3, 1)], m: [bk(oakC, oakN, 0xd8c0a0), leafMat(palmTex(), { color: 0xffffff, trans: .6 })] }),
    };
    for (const k of kinds) { const s = await D[k](); s.imp ||= this.impostor(s, renderer); this.species[k] = s; }
  }
  impostor(s, renderer) {
    const g = s.g[0], bb = g.boundingBox, H = bb.max.y, R = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z), rt = new THREE.WebGLRenderTarget(512, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace });
    const lm = s.m[1], cam = new THREE.OrthographicCamera(-R, R, H, 0, -50, 50), sc = new THREE.Scene(), mk = o => new THREE.MeshBasicMaterial({ map: o.map, color: o.color, vertexColors: true, side: THREE.DoubleSide, alphaTest: .4 }), ms = [mk(s.m[0]), mk(lm)], me = new THREE.Mesh(g, ms); sc.add(me);
    // le rendu à plat sort en linéaire : on encode en sRGB soi-même
    ms.forEach(m => { m.onBeforeCompile = q => { q.fragmentShader = q.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor=vec4(pow(outgoingLight,vec3(1./2.2)),1.);').replace('#include <colorspace_fragment>', ''); }; m.customProgramCacheKey = () => 'impo'; });
    const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(new THREE.Color(.22, .25, .12), 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); ms.forEach(m => m.dispose());
    rt.texture.colorSpace = THREE.NoColorSpace; const l = new Geo(), c = new V3(0, H * .35, 0);
    for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) { const s2 = new V3(Math.cos(a), 0, Math.sin(a)); if (s.small && a > 0 && a < 1) continue; card(l, new V3(0, 0, 0), new V3(0, 1, 0), s2, H, 2 * R, 0, 1, c, W3, W3, .3); }
    const geo = finish(new Geo(), l); geo.clearGroups(); const m = leafMat(rt.texture, { imp: 1, trans: lm.userData.trans }); const f0 = m.onBeforeCompile; m.onBeforeCompile = q => { f0(q); q.fragmentShader = q.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb=pow(clamp(diffuseColor.rgb/max(diffuseColor.a,.04),0.,1.),vec3(2.2))*mix(.30,.62,vMapUv.y)*vec3(.92,1.,.9); '); }; this.rts = (this.rts || []).concat(rt); return { g: geo, m };
  }
  /** items : [kind,x,y,z,échelle,rotation,teinte] */
  build(items, shadowLOD = 1) {
    const by = new Map(); for (const it of items) { const k = it[0] + '|' + Math.floor(it[1] / CELL) + '|' + Math.floor(it[3] / CELL); by.has(k) ? by.get(k).push(it) : by.set(k, [it]); }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new V3(0, 1, 0), P = new V3(), S = new V3(), C = new THREE.Color();
    for (const [k, L] of by) {
      const s = this.species[k.split('|')[0]], im = new THREE.InstancedBufferAttribute(new Float32Array(L.length * 16), 16), ic = new THREE.InstancedBufferAttribute(new Float32Array(L.length * 3), 3), ctr = new V3();
      L.forEach((t, i) => { M.compose(P.set(t[1], t[2], t[3]), Q.setFromAxisAngle(Y, t[5]), S.set(t[4], t[4] * (.92 + .16 * ((t[5] * 7) % 1)), t[4])); M.toArray(im.array, i * 16); const q = t[6] ?? 1; C.setRGB(q * (t[7] || 1), q, q * .95); C.toArray(ic.array, i * 3); ctr.add(P); }); ctr.divideScalar(L.length);
      const mk = (g, m, sh) => { const x = new THREE.InstancedMesh(g, m, L.length); x.instanceMatrix = im; x.instanceColor = ic; x.castShadow = sh; x.receiveShadow = true; x.computeBoundingSphere(); x.matrixAutoUpdate = false; this.root.add(x); return x; };
      const c = { ctr, small: s.small, l: [mk(s.g[0], s.m, true), null, mk(s.imp.g, s.imp.m, true)] }; c.l.forEach((m, i) => m && (m.visible = i === 2)); this.cells.push(c);
    }
  }
  setAll() { for (const c of this.cells) c.l.forEach((m, i) => m && (m.visible = i === 2)); }
  update(cam, zoom, q) { const a = [-1, 6, 24][q]; for (const c of this.cells) { const d = Math.max(0, c.ctr.distanceTo(cam) - 50), k = d < a && !c.small ? 0 : c.small && d > 900 * zoom ? 3 : 2; if (c.k !== k) { c.k = k; c.l.forEach((m, i) => m && (m.visible = i === k)); } } }
  dispose() { this.rts?.forEach(r => r.dispose()); }
}
let ROCKS = null;
async function rockGeos() { // vrais rochers scannés (Poly Haven), allégés : [détaillé, simple]
  if (ROCKS) return ROCKS; const j = await (await fetch('assets/rochers.json')).json(), b = Uint8Array.from(atob(j.d), c => c.charCodeAt(0)).buffer; let o = 0;
  return ROCKS = j.h.map(r => r.map(([n, k]) => { const p = new Int16Array(b.slice(o, o += n * 6)), f = new Uint16Array(b.slice(o, o += k * 2)), P = new Float32Array(n * 3); for (let i = 0; i < P.length; i++) P[i] = p[i] / 32767 * 2.2; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(f, 1)); g.computeVertexNormals(); g.userData.keep = true; return g; }));
}
export async function rocks(list, name) { // [x,y,z,s,rot,var]
  const [c, n, R] = await Promise.all([tex(name + '_c.jpg', { srgb: true }), tex(name + '_n.jpg'), rockGeos()]), g = new THREE.Group(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  const m = fx(new THREE.MeshStandardMaterial({ roughness: 1 }), { key: 'rock', uniforms: { tC: { value: c }, tN2: { value: n } }, ...triplanar(.34, 1.3) }), cells = new Map();
  list.forEach((r, i) => { const v = (r[5] * 5 + i) % R.length, k = [v, r[3] > 1.1 ? 0 : 1, Math.floor(r[0] / 256), Math.floor(r[2] / 256)].join('|'); cells.has(k) ? cells.get(k).push(r) : cells.set(k, [r]); });
  for (const [k, l] of cells) { const [v, d] = k.split('|'), x = new THREE.InstancedMesh(R[v][d], m, l.length); l.forEach((r, i) => { M.compose(new V3(r[0], r[1], r[2]), Q.setFromEuler(E.set(Math.sin(r[4] * 3) * .22, r[4], Math.cos(r[4] * 5) * .22)), new V3(r[3], r[3], r[3])); x.setMatrixAt(i, M); }); x.castShadow = x.receiveShadow = true; x.computeBoundingSphere(); g.add(x); }
  return g;
}
