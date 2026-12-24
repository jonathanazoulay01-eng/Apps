// Moteur : rendu, chargement d'un paysage, caméra, ombres.
import { THREE, G, clamp, lerp, sstep, rng, fbm, vnoise, tex, dispose, fx } from './fx.js';
import { Sky } from './sky.js';
import { Terrain, grassField, makeWater, CS } from './world.js';
import { Forest, rocks } from './veg.js';
import { Post } from './post.js';
import { noHeat } from './particles.js';
const V3 = THREE.Vector3;
export const QUALITY = [
  { name: 'Basse', scale: .7, msaa: 0, ao: false, sh0: 1024, sh1: 2048, sky: 2048, grass: .3, trees: .5, cube: 512 },
  { name: 'Moyenne', scale: .85, msaa: 2, ao: false, sh0: 2048, sh1: 3072, sky: 2048, grass: .6, trees: .8, cube: 768 },
  { name: 'Haute', scale: 1, msaa: 4, ao: true, sh0: 2048, sh1: 4096, sky: 4096, grass: 1, trees: 1, cube: 1024 },
  { name: 'Ultra', scale: 1.35, msaa: 4, ao: true, sh0: 4096, sh1: 8192, sky: 4096, grass: 1.7, trees: 1, cube: 2048 }];
export class Engine {
  constructor(canvas) {
    this.canvas = canvas; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', reversedDepthBuffer: true, stencil: false });
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.cam = new THREE.PerspectiveCamera(55, 1, .3, 30000); this.cam.rotation.order = 'YXZ'; this.post = new Post(r); this.sky = new Sky(r); this.q = 2; this.focus = new V3(); this.focusR = 60; this.zoom = 1; this.gunScene = null; this.maxTex = r.capabilities.maxTextureSize;
  }
  setQuality(q) { this.q = q; this.Q = QUALITY[q]; this.size(); }
  size() { const Q = this.Q || QUALITY[2], w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, dpr = Math.min(devicePixelRatio || 1, 2) * Q.scale * (this.dyn || 1), W = Math.max(320, Math.round(w * dpr)), H = Math.max(200, Math.round(h * dpr)); this.r.setPixelRatio(1); this.r.setSize(W, H, false); this.post.resize(W, H, Q.msaa, Q.ao); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  async load(def, prog = () => { }, extra) {
    const yieldF = (p, t) => { prog(p, t); return new Promise(r => setTimeout(r, 0)); }; this.unload(); const S = this.scene = new THREE.Scene(), v = def.vis, Q = this.Q; this.def = def; const T0 = performance.now();
    S.fog = new THREE.FogExp2(0xffffff, 1); S.matrixWorldAutoUpdate = true;
    G.uFog.value.set(v.fog[0], v.fog[1], v.fog[2], v.fog[3] ?? 1); G.uFogTint.value.setRGB(...(v.fogTint || [1, 1, 1])); G.uSnow.value = v.snow || 0; G.uWet.value = v.wet || 0;
    await yieldF(.02, 'Lecture du relief'); const terr = this.terr = await Terrain.load(def.map, p => prog(.02 + p * .2, 'Lecture du relief')); this.water = null; if (v.noWater) terr.water = undefined;
    await yieldF(.2, 'Matériaux du sol'); const mats = this.tmats = await terr.material({ ...v.ground, aniso: Math.min(this.q > 1 ? 12 : 6, this.r.capabilities.getMaxAnisotropy()) });
    await yieldF(.28, 'Ciel et nuages'); await this.sky.build(v.sky, Math.min(Q.sky, this.maxTex), p => yieldF(.28 + p * .1, 'Ciel et nuages')); S.add(this.sky.dome); S.environment = this.sky.env.texture; S.environmentIntensity = v.envI ?? 1;
    const u = this.post.u; u.expo.value = v.expo ?? 1; u.bloom.value = v.bloom ?? .07; u.sat.value = v.sat ?? 1; u.con.value = v.con ?? .25; u.lift.value.setRGB(...(v.lift || [0, 0, 0])); u.gain.value.setRGB(...(v.gain || [1, 1, 1]));
    this.L = [0, 1].map(i => { const l = new THREE.DirectionalLight(this.sky.sunCol, 1); l.color.copy(this.sky.sunCol); l.intensity = 1; l.castShadow = true; const s = l.shadow, R = i ? 1150 : 60; s.mapSize.setScalar(Math.min(i ? Q.sh1 : Q.sh0, this.maxTex)); Object.assign(s.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: i ? 6000 : 3000 }); s.radius = i ? 1.6 : 1.8; s.bias = 0; S.add(l, l.target); return l; });
    this.L[1].shadow.normalBias = 2.2; this.L[1].shadow.bias = -.0009; this.L[1].shadow.autoUpdate = false;
    await yieldF(.4, 'Maillage du terrain'); const poi = def.posts.map(p => [p[0], p[1], 1]).concat((terr.sites || []).map(s => [s[0], s[1], 1.15])); this.ground = await terr.mesh(mats, poi, this.q, p => yieldF(.4 + p * .2, 'Maillage du terrain')); S.add(this.ground);
    await yieldF(.62, 'Structures'); this.colliders = []; if (extra) await extra(this, yieldF);
    await yieldF(.74, 'Végétation'); await this.plant(def, v); 
    if (terr.water !== undefined) { this.water = makeWater(terr, await tex('water_n.jpg'), v.water || {}); S.add(this.water); }
    if (v.grass) { this.gr = [0, 1].map(i => { const g = grassField(terr, { count: Math.round((i ? 14000 : 34000) * Q.grass), size: i ? 60 : 44, height: v.grass.h, c0: v.grass.c0, c1: v.grass.c1, density: v.grass.d, seed: 3 + i, blades: v.grass.b || 8 }); S.add(g); return g; }); this.gr[1].visible = false; } else this.gr = null;
    if (v.weather) { this.wx = weather(v.weather, Q.grass); S.add(this.wx); } else this.wx = null;
    await yieldF(.88, 'Ombres portées'); this.bakeShadow(); this.loadMs = performance.now() - T0; await yieldF(.96, 'Dernières vérifications');
  }
  bakeShadow() { const s = this.sky.sun, l = this.L[1], c = this.def.shadowC || [0, 0, 20], y = this.terr.y(c[0], c[1]); l.target.position.set(c[0], y, c[1]); l.position.set(c[0], y, c[1]).addScaledVector(s, 3000); l.target.updateMatrixWorld(); l.updateMatrixWorld(); if (this.forest) this.forest.setAll(1); if (this.gr) this.gr.forEach(g => g.castShadow = false); l.shadow.needsUpdate = true; this.cam.position.y = 9999; this.cam.updateMatrixWorld(); this.r.setRenderTarget(this.post.chain[3]); this.r.render(this.scene, this.cam); this.r.setRenderTarget(null); if (this.forest) for (const k of this.forest.cells) k.k = -1; }
  /** capture la réflexion pour un poste donné */
  setPost(eye) { this.eye = eye.clone(); if (this.water) { this.forest?.update(eye, 2.2, 1); const g = this.gr?.map(x => { const v = x.visible; x.visible = false; return v; }); if (this.wx) this.wx.visible = false; this.water.capture(this.r, this.scene, eye, this.Q.cube); g?.forEach((v, i) => this.gr[i].visible = v); if (this.wx) this.wx.visible = true; } }
  async plant(def, v) {
    const t = this.terr, r = rng(def.seed || 11), T = v.trees; this.forest = null; const it = [], rk = [];
    const lines = []; for (const p of def.posts) { const py = t.y(p[0], p[1]) + 1; for (const s of def.view || t.sites) { const c = s[2] ?? t.y(s[0], s[1]); lines.push([p[0], py, p[1], s[0] - p[0], c - py, s[1] - p[1], Math.hypot(s[0] - p[0], s[1] - p[1]), s[3] || 75]); } }
    const clear = (x, y, z, h) => { for (const l of lines) { const dx = x - l[0], dz = z - l[2], q = (dx * l[3] + dz * l[5]) / l[6] / l[6]; if (q < -.02 || q > 1.06) continue; const lat = Math.abs(dx * l[5] - dz * l[3]) / l[6]; if (q * l[6] < 16 && lat < 9) return false; if (lat < 8 + l[7] * q && y + h > l[1] + l[4] * q - .6) return false; } return true; };
    const blocked = (x, z, m) => { for (const c of this.colliders) { if (Math.abs(x - c.x) < c.r + m && Math.abs(z - c.z) < c.r + m) return true; } return false; };
    if (T) { this.forest = new Forest(); await this.forest.init(T.kinds, this.r); const n = Math.round(T.n * this.Q.trees); let tries = 0; while (it.length < n && tries++ < n * 14) { const x = (r() - .5) * 2700, z = (r() - .5) * 2700; if (r() > sstep(1500, 500, Math.hypot(x, z + 100)) * .6 + .4) continue; const y = t.y(x, z), sl = t.n(x, z, 2).y; if (t.water !== undefined && y < t.water + .8) continue; if (t.mk(x, z, 1) > .15) continue; const s = T.at(x, y, z, sl, fbm(x * .006 + 7, z * .006, 3) * 2, r, t); if (!s) continue; const small = /bush|scrub/.test(s[0]); if (!clear(x, y, z, small ? 1.6 * s[1] : (s[0] === 'palm' ? 10 : 15) * s[1])) continue; if (blocked(x, z, small ? 1 : 2.5)) continue; it.push([s[0], x, y - .12, z, s[1], r() * 6.28, .78 + r() * .4, s[2] || 1]); } this.forest.build(it); this.scene.add(this.forest.root); }
    const R = v.rocks; if (R) { let tries = 0; while (rk.length < R.n && tries++ < R.n * 20) { const near = r() < .28, a = r() * 6.28, d = 4 + r() * 40, p = def.posts[r() * def.posts.length | 0], x = near ? p[0] + Math.cos(a) * d : (r() - .5) * 2400, z = near ? p[1] + Math.sin(a) * d : (r() - .5) * 2400; if (t.mk(x, z, 1) > .2 || blocked(x, z, 1.5)) continue; const y = t.y(x, z), sl = t.n(x, z, 2).y; if (r() > R.p(sl, y, t.mk(x, z, 0), vnoise(x * .02, z * .02))) continue; const s = near ? .15 + r() * r() * .9 : .3 + Math.pow(r(), 5) * (R.max || 4); if (!clear(x, y, z, s)) continue; rk.push([x, y - s * .12, z, s, r() * 6.28, r() * 4 | 0]); } this.scene.add(await rocks(rk, R.tex)); this.rockList = rk; }
    this.treeList = it;
  }
  fitShadow() { const l = this.L[0], R = this.focusR, s = this.sky.sun, c = l.shadow.camera, tx = 2 * R / l.shadow.mapSize.x; if (c.right !== R) { c.left = c.bottom = -R; c.right = c.top = R; c.updateProjectionMatrix(); } l.shadow.normalBias = tx * 1.6; l.shadow.bias = -.00012;
    const z = s, x = new V3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x), f = this.focus, a = Math.round(f.dot(x) / tx) * tx, b = Math.round(f.dot(y) / tx) * tx, d = f.dot(z); l.target.position.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(z, d); l.position.copy(l.target.position).addScaledVector(z, 1500); l.target.updateMatrixWorld(); l.updateMatrixWorld(); }
  render(dt) {
    const { r, cam, post } = this; G.uTime.value += dt; r.info.reset(); cam.updateMatrixWorld(); this.fitShadow(); this.forest?.update(cam.position, this.zoom, Math.min(2, this.q)); if (this.gr) { this.gr[0].userData.U.uC.value.copy(cam.position); }
    if (this.wx) this.wx.material.uniforms.uCam.value.copy(cam.position);
    r.setRenderTarget(post.main); r.setClearColor(0, 0); r.clear(); r.render(this.scene, cam);
    if (this.gunScene && this.gunScene.visible !== false) { r.autoClear = false; r.clearDepth(); const a = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.render(this.gunScene, this.gunCam); r.shadowMap.autoUpdate = a; r.autoClear = true; }
    post.render(cam);
  }
  unload() { if (!this.scene) return; dispose(this.scene); this.water?.userData.rt?.dispose(); this.forest?.dispose(); this.terr?.dispose(); this.sky.dispose(); this.L?.forEach(l => l.dispose()); this.scene = null; this.gr = null; }
}
function weather(o, k) { // neige, pluie ou poussière qui enveloppe la caméra
  const n = Math.round(o.n * Math.max(.4, k)), p = new Float32Array(n * 3), r = rng(5), q = new Float32Array(n); for (let i = 0; i < n; i++) { p[i * 3] = r(); p[i * 3 + 1] = r(); p[i * 3 + 2] = r(); q[i] = r(); }
  const rain = o.type === 'rain', g = rain ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(), U = { uCam: { value: new V3() }, uTime: G.uTime, uWind: G.uWind, uSkyMap: G.uSkyMap, uBox: { value: o.box || 46 }, uSz: { value: o.size || 1 }, uA: { value: o.a ?? .8 }, uFall: { value: o.fall || 1.6 }, uCol: { value: new THREE.Color(...(o.col || [1, 1, 1])) } };
  if (rain) { g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute('aP', new THREE.InstancedBufferAttribute(p, 3)); g.setAttribute('aR', new THREE.InstancedBufferAttribute(q, 1)); g.instanceCount = n; } else { g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.BufferAttribute(q, 1)); }
  const m = noHeat(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: `attribute float aR; ${rain ? 'attribute vec3 aP;' : ''} uniform vec3 uCam,uWind; uniform float uTime,uBox,uSz,uFall; varying float vA; varying vec2 vQ;
    void main(){ vec3 b=${rain ? 'aP' : 'position'}*uBox; vec3 vel=vec3(uWind.x*uWind.z*.8,-uFall*(.7+.6*aR),uWind.y*uWind.z*.8); b+=vel*uTime; ${rain ? '' : 'b.xz+=vec2(sin(uTime*1.3+aR*40.),cos(uTime*1.1+aR*50.))*.25;'} vec3 w=b+uBox*floor((uCam-b)/uBox+.5); vec4 v=viewMatrix*vec4(w,1.); float d=-v.z; vA=smoothstep(uBox*.5,uBox*.25,d)*smoothstep(.4,1.6,d); vQ=vec2(0.);
    ${rain ? 'vec4 t=viewMatrix*vec4(w+normalize(vel)*.55,1.); vec2 dr=normalize((t.xy/-t.z-v.xy/-v.z)+1e-5); v=mix(v,t,position.y); v.xy+=vec2(-dr.y,dr.x)*position.x*.004*uSz; vQ=position.xy; gl_Position=projectionMatrix*v;' : 'gl_Position=projectionMatrix*v; gl_PointSize=clamp(uSz*(.6+.8*aR)*projectionMatrix[1][1]*9./max(d,.5),1.,18.);'} }`,
    fragmentShader: `varying float vA; varying vec2 vQ; uniform sampler2D uSkyMap; uniform float uA; uniform vec3 uCol; void main(){ float a=vA*uA; ${rain ? 'a*=(1.-abs(vQ.x));' : 'a*=smoothstep(.5,.15,length(gl_PointCoord-.5));'} gl_FragColor=vec4(textureLod(uSkyMap,vec2(.5,.8),6.).rgb*uCol,a); }` }));
  const x = rain ? new THREE.Mesh(g, m) : new THREE.Points(g, m); x.frustumCulled = false; x.renderOrder = 5; return x;
}
