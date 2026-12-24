// Terrain : relief, matériaux multicouches, eau à réflexion planaire, herbe et mappes d'ombre.
import { THREE, G, fx, decodePNG, imageData, tex, clamp, lerp, sstep, fbm, vnoise, rng } from './fx.js';

import { noHeat } from './particles.js';
export const CS = 3072, CN = 1024, FS = 24576, FN = 1024;
const TERRAIN_PARS = /* glsl */`
precision highp sampler2DArray; uniform sampler2DArray tAlb, tNor; uniform sampler2D tMask; uniform vec4 uBio; uniform vec3 uGTint, uATint, uForest; uniform float uWater, uSnowLine, uDs;
varying vec3 vWP; varying vec3 vWN;
vec4 sA(vec2 u, float l, vec2 dx, vec2 dy){ return textureGrad(tAlb, vec3(u,l), dx, dy); }
vec4 sN(vec2 u, float l, vec2 dx, vec2 dy){ return textureGrad(tNor, vec3(u,l), dx, dy); }
vec3 gN; float gR; float gAO;
float tH1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float tV(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(tH1(i),tH1(i+vec2(1,0)),f.x),mix(tH1(i+vec2(0,1)),tH1(i+1.),f.x),f.y); }
void addL(inout vec3 C, inout vec3 Nn, inout float R, inout float W, float w, vec2 p, vec2 dx, vec2 dy, float l, float sc, vec3 tint, float ns){
  if(w<.012) return; vec2 u=p*sc; vec4 a,n; { float k=tV(u*.55+l*7.)*7.; float f=fract(k), ia=floor(k); vec2 oa=sin(vec2(3.,7.)*(ia+l*3.)), ob=sin(vec2(3.,7.)*(ia+1.+l*3.)); vec4 a1=sA(u+oa,l,dx*sc,dy*sc),a2=sA(u+ob,l,dx*sc,dy*sc); float b=smoothstep(.2,.8,f-.12*(a1.a-a2.a)*3.); a=mix(a1,a2,b); n=mix(sN(u+oa,l,dx*sc,dy*sc),sN(u+ob,l,dx*sc,dy*sc),b); } 
  #if BIO!=1 && BIO!=2
  if(l<.5) a.rgb=mix(textureLod(tAlb,vec3(.5,.5,l),9.).rgb,a.rgb,.55);
  #endif
  float s2=sc*.173; vec4 b=sA(p.yx*s2+.37,l,dy.yx*s2,dx.yx*s2);
  float hb=a.a; w*=.35+1.3*hb; w=w*w; vec3 al=a.rgb*(.62+.76*b.a); vec2 g=(n.xy*2.-1.)*ns; vec4 n2=sN(p.yx*s2+.37,l,dy.yx*s2,dx.yx*s2); g+=(n2.yx*2.-1.)*ns*.7;
  C+=al*tint*w; Nn+=vec3(g.x,0.,g.y)*w; R+=n.b*w; W+=w; }
`;
const TERRAIN_MAP = /* glsl */`
{
  vec3 P=vWP; vec3 N=normalize(vWN); vec2 dx=dFdx(P.xz), dy=dFdy(P.xz); vec2 dX=dFdx(P.xy), dY=dFdy(P.xy), eX=dFdx(P.zy), eY=dFdy(P.zy);
  #ifdef FAR
  vec4 mk=vec4(0.,0.,0.,1.);
  #else
  vec4 mk=texture2D(tMask, P.xz/${CS.toFixed(1)}+.5);
  #endif
  float m1=sA(P.xz*.0021,4.,dx*.0021,dy*.0021).g, m2=sA(P.zx*.0113+.3,4.,dx.yx*.0113,dy.yx*.0113).g; float nz=(m1+m2)*1.6-.9;
  float rock=smoothstep(uBio.x+.10,uBio.x-.08,N.y+nz*.10); float road=mk.g; road=smoothstep(.25,.75,road+nz*.25*step(.02,road)); rock*=1.-road;
  float alt=0., dirt=0.;
  #if BIO==1
   alt=mk.b*(1.-rock); dirt=smoothstep(.35,.8,mk.r)*.8;
   #ifdef FAR
   alt=smoothstep(.93,.99,N.y+nz*.05)*.6;
   #endif
  #elif BIO==3
   alt=smoothstep(uWater+2.6+nz,uWater+1.2+nz,P.y)*(1.-rock); dirt=smoothstep(.55,.85,mk.r+nz*.35);
  #else
   alt=smoothstep(uSnowLine-60.,uSnowLine+90.,P.y+nz*170.)*smoothstep(.50,.72,N.y+nz*.12); dirt=smoothstep(.52,.85,mk.r*.75+nz*.42+(1.-N.y)*1.1);
   #if BIO==2
   alt*=smoothstep(.70,.86,N.y+nz*.14); road*=smoothstep(.62,.38,tV(P.xz*.09)*.6+tV(P.zx*.31+4.)*.4+(1.-mk.g)*.3);
   #endif
   rock=max(rock,smoothstep(uSnowLine-260.,uSnowLine+40.,P.y+nz*200.)*.85)*(1.-alt*.9);
  #endif
  float grd=max(0.,1.-rock)*(1.-road)*(1.-alt); dirt*=grd; grd-=dirt;
  vec3 C=vec3(0.),Nn=vec3(0.); float R=0.,W=1e-5;
  addL(C,Nn,R,W,grd,P.xz,dx,dy,0.,uBio.y,uGTint,1.);
  addL(C,Nn,R,W,dirt,P.xz,dx,dy,4.,uDs,vec3(1.),1.);
  addL(C,Nn,R,W,road,P.xz,dx,dy,2.,.46,vec3(1.),1.);
  addL(C,Nn,R,W,alt,P.xz,dx,dy,3.,uBio.z,uATint,BIO==1?.55:.9);
  if(rock>.012){ vec3 aw=pow(abs(N),vec3(4.)); aw.y*=.35; aw/=aw.x+aw.y+aw.z; vec3 rc=vec3(0.); vec3 rn=vec3(0.); float rr=0.,ra=0.;
    for(int k=0;k<3;k++){
      #ifdef FAR
      float sc=k==0?.0237:k==1?.0071:.0019;
      #else
      float sc=k==0?uBio.w:k==1?.0163:.0041;
      #endif
      float wk=k==0?.42:k==1?.32:.26;
      if(aw.z>.03){ vec4 a=sA(P.xy*sc,1.,dX*sc,dY*sc),n=sN(P.xy*sc,1.,dX*sc,dY*sc); rc+=a.rgb*aw.z*wk; ra+=a.a*aw.z*wk; rn+=vec3(n.x*2.-1.,-(n.y*2.-1.),0.)*aw.z*wk; rr+=n.b*aw.z*wk; }
      if(aw.x>.03){ vec4 a=sA(P.zy*sc,1.,eX*sc,eY*sc),n=sN(P.zy*sc,1.,eX*sc,eY*sc); rc+=a.rgb*aw.x*wk; ra+=a.a*aw.x*wk; rn+=vec3(0.,-(n.y*2.-1.),n.x*2.-1.)*aw.x*wk; rr+=n.b*aw.x*wk; }
      if(aw.y>.03){ vec4 a=sA(P.xz*sc,1.,dx*sc,dy*sc),n=sN(P.xz*sc,1.,dx*sc,dy*sc); rc+=a.rgb*aw.y*wk; ra+=a.a*aw.y*wk; rn+=vec3(n.x*2.-1.,0.,n.y*2.-1.)*aw.y*wk; rr+=n.b*aw.y*wk; } }
    float w=rock*(.35+1.3*ra); w=w*w; C+=rc*uATint.r*0.+rc*w; Nn+=rn*w*2.4; R+=rr*w; W+=w; }
  C/=W; Nn/=W; R/=W;
  #if BIO!=1
  { float fo=uForest.x*smoothstep(uForest.y,uForest.y-190.,P.y+nz*160.)*smoothstep(.55,.74,N.y);
   #ifndef FAR
   fo*=smoothstep(1100.,1500.,max(abs(P.x),abs(P.z)));
   #endif
   if(fo>0.){ float fn=sA(P.xz*.0061,4.,dx*.0061,dy*.0061).g*1.4+sA(P.zx*.027,4.,dx.yx*.027,dy.yx*.027).g*1.2-.45; vec3 fc=mix(vec3(.018,.030,.014),vec3(.060,.075,.028),clamp(fn,0.,1.)); fo*=smoothstep(.02,.35,fn+.22); C=mix(C,fc,fo); R=mix(R,.95,fo); } }
  #endif
  float wet=smoothstep(uWater+.9,uWater+.15,P.y); C*=1.-.45*wet; R=mix(R,.35,wet*.7);
  float wt=uWet*(.35+.65*road); R=mix(R,.24,wt*.8*smoothstep(.4,.9,N.y)); C*=1.-.35*wt; float pud=0.;
  if(uWet>0.){ pud=smoothstep(.50,.60,tV(P.xz*.021+3.)*.65+tV(P.zx*.07)*.35)*road*smoothstep(.9,.98,N.y)*uWet*1.3; pud=min(pud,1.); Nn*=mix(1.-.55*uWet*road,.04,pud); R=mix(R,.13,pud); C*=1.-.45*pud; }
  gAO=mk.a; C*=mix(.72,1.12,clamp(m2*1.5,0.,1.)); { float v1=tV(P.xz*.018+m1*3.)*.5+tV(P.xz*.0061+5.)*.5, v2=tV(P.zx*.041+m2*2.); C*=mix(.72,1.26,smoothstep(.2,.8,v1))*mix(.88,1.12,v2);
   #if BIO==0 || BIO==3 || BIO==4
   C=mix(C,C*vec3(1.32,1.06,.72),smoothstep(.45,.85,tV(P.xz*.011+9.+m2))*(1.-rock)*(1.-road)*.75);
   #endif
  }
  diffuseColor.rgb=C; gR=clamp(R,.12,1.); gN=normalize(N+Nn*1.05);
}`;

export class Terrain {
  static async load(name, prog) {
    const t = new Terrain(); const j = await (await fetch(`assets/${name}.json`)).json(); Object.assign(t, j); t.name = name; prog(.05);
    const [h, f, m] = await Promise.all([decodePNG(`assets/${name}_h.png`), decodePNG(`assets/${name}_f.png`), imageData(`assets/${name}_m.jpg`)]); prog(.4);
    const N = CN * CN, k = (j.hi - j.lo) / 65535, kc = (j.chi - j.clo) / 65535; t.h = new Float32Array(N); t.f = new Float32Array(FN * FN); t.mask = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) { t.h[i] = j.clo + (h.data[i * 3] * 256 + h.data[i * 3 + 1]) * kc; t.mask[i * 4] = m.data[i * 4]; t.mask[i * 4 + 1] = m.data[i * 4 + 1]; t.mask[i * 4 + 2] = m.data[i * 4 + 2]; t.mask[i * 4 + 3] = h.data[i * 3 + 2]; }
    for (let i = 0; i < FN * FN; i++) t.f[i] = j.lo + (f.data[i * 3] * 256 + f.data[i * 3 + 1]) * k;
    { const s = t.h.slice(); for (let y = 1; y < CN - 1; y++) for (let x = 1; x < CN - 1; x++) { const i = y * CN + x, a = (s[i - 1] + s[i + 1] + s[i - CN] + s[i + CN]) / 4, d = Math.abs(a - s[i]); if (d < .06) t.h[i] = (a + s[i]) / 2; } }
    // rugosité locale -> amplitude du détail
    t.rk = new Float32Array(N); for (let y = 1; y < CN - 1; y++) for (let x = 1; x < CN - 1; x++) { const i = y * CN + x, s = Math.hypot(t.h[i + 1] - t.h[i - 1], t.h[i + CN] - t.h[i - CN]) / 6; t.rk[i] = sstep(.45, 1.1, s) * (1 - t.mask[i * 4 + 1] / 255); }
    return t;
  }
  base(x, z) { // bicubique Catmull-Rom
    const u = (x / CS + .5) * CN - .5, v = (z / CS + .5) * CN - .5, i = clamp(Math.floor(u), 1, CN - 3), j = clamp(Math.floor(v), 1, CN - 3), a = clamp(u - i, -1, 2), b = clamp(v - j, -1, 2), h = this.h;
    const w0 = -.5 * a + a * a - .5 * a * a * a, w1 = 1 - 2.5 * a * a + 1.5 * a * a * a, w2 = .5 * a + 2 * a * a - 1.5 * a * a * a, w3 = -.5 * a * a + .5 * a * a * a;
    const r = q => { const o = q * CN + i; return h[o - 1] * w0 + h[o] * w1 + h[o + 1] * w2 + h[o + 2] * w3; };
    return r(j - 1) * (-.5 * b + b * b - .5 * b * b * b) + r(j) * (1 - 2.5 * b * b + 1.5 * b * b * b) + r(j + 1) * (.5 * b + 2 * b * b - 1.5 * b * b * b) + r(j + 2) * (-.5 * b * b + .5 * b * b * b);
  }
  bil(A, x, z) { const u = clamp((x / CS + .5) * CN - .5, 0, CN - 1.001), v = clamp((z / CS + .5) * CN - .5, 0, CN - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * CN + i; return lerp(lerp(A[o], A[o + 1], a), lerp(A[o + CN], A[o + CN + 1], a), b); }
  mk(x, z, c) { const i = clamp(((x / CS + .5) * CN) | 0, 0, CN - 1), j = clamp(((z / CS + .5) * CN) | 0, 0, CN - 1); return this.mask[(j * CN + i) * 4 + c] / 255; }
  far(x, z) { const u = clamp((x / FS + .5) * FN - .5, 0, FN - 1.001), v = clamp((z / FS + .5) * FN - .5, 0, FN - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * FN + i, A = this.f; return lerp(lerp(A[o], A[o + 1], a), lerp(A[o + FN], A[o + FN + 1], a), b); }
  y(x, z) {
    if (Math.abs(x) > CS / 2 - 4 || Math.abs(z) > CS / 2 - 4) return this.far(x, z);
    const r = this.bil(this.rk, x, z); let d = 0; if (r > .01) d = r * (fbm(x * .16, z * .16, 4) * 2.6 + Math.abs(vnoise(x * .07 + 9, z * .07)) * 1.5 - .4);
    return this.base(x, z) + d + (1 - r) * vnoise(x * .55, z * .55) * .05;
  }
  n(x, z, e = .8, o = new THREE.Vector3()) { return o.set(this.y(x - e, z) - this.y(x + e, z), 2 * e, this.y(x, z - e) - this.y(x, z + e)).normalize(); }
  /** premier impact d'un segment avec le sol, ou null */
  ray(a, b, step = 1.2) {
    const L = a.distanceTo(b), n = Math.max(1, Math.ceil(L / step)); let pt = 0, pd = a.y - this.y(a.x, a.z); if (pd < 0) return { t: 0, p: a.clone() };
    for (let i = 1; i <= n; i++) { const t = i / n, x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), z = lerp(a.z, b.z, t); let d; if (y > this.chi + 8) { pt = t; pd = 1; continue; } d = y - this.y(x, z); if (d < 0) { let lo = pt, hi = t; for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; (lerp(a.y, b.y, m) - this.y(lerp(a.x, b.x, m), lerp(a.z, b.z, m)) < 0) ? hi = m : lo = m; } return { t: hi, p: new THREE.Vector3().lerpVectors(a, b, hi) }; } pt = t; pd = d; }
    return null;
  }
  async material(o) {
    const L = o.layers, S = 1024, A = new Uint8Array(S * S * 4 * 5), B = new Uint8Array(S * S * 4 * 5);
    await Promise.all(L.map(async (n, i) => {
      const [c, nn] = await Promise.all([imageData(`assets/${n}_c.jpg`, S), imageData(`assets/${n}_n.jpg`, S)]), o0 = i * S * S * 4; B.set(nn.data, o0); const d = c.data;
      let mean = 0; for (let k = 0; k < d.length; k += 64) mean += d[k + 1]; mean /= d.length / 64;
      for (let k = 0; k < d.length; k += 4) { A[o0 + k] = d[k]; A[o0 + k + 1] = d[k + 1]; A[o0 + k + 2] = d[k + 2]; A[o0 + k + 3] = clamp(128 + (d[k] * .3 + d[k + 1] * .6 + d[k + 2] * .1 - mean) * 1.6, 0, 255); }
    }));
    const mk = (d, srgb) => { const t = new THREE.DataArrayTexture(d, S, S, 5); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = o.aniso || 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    const mt = new THREE.DataTexture(this.mask, CN, CN); mt.minFilter = THREE.LinearMipmapLinearFilter; mt.magFilter = THREE.LinearFilter; mt.generateMipmaps = true; mt.needsUpdate = true;
    this.tex = [mk(A, true), mk(B), mt];
    const U = { tAlb: { value: this.tex[0] }, tNor: { value: this.tex[1] }, tMask: { value: mt }, uBio: { value: new THREE.Vector4(o.rockSlope ?? .74, o.gs ?? .36, o.as ?? .22, o.rs ?? .11) }, uGTint: { value: new THREE.Color(...(o.tint || [1, 1, 1])) }, uATint: { value: new THREE.Color(...(o.altTint || [1, 1, 1])) }, uForest: { value: new THREE.Vector3(...(o.forest || [0, 0, 0])) }, uWater: { value: this.water ?? -1e4 }, uSnowLine: { value: o.snowLine ?? 1e5 }, uDs: { value: o.ds ?? .31 } };
    const make = far => fx(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), { key: 'terrain' + o.bio + far, defines: Object.assign({ BIO: o.bio }, far ? { FAR: 1 } : {}), uniforms: U, vpars: 'varying vec3 vWP; varying vec3 vWN;', vend: 'vWP=(modelMatrix*vec4(transformed,1.)).xyz; vWN=objectNormal;', fpars: TERRAIN_PARS, map: TERRAIN_MAP, rough: 'roughnessFactor=gR;', norm: 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);', emis: '', end: 'gl_FragColor.rgb*=1.;' });
    this.U = U; return [make(false), make(true)];
  }
  /** maillage par tuiles, finesse selon la distance aux points d'intérêt */
  async mesh(mats, poi, quality, yieldFn) {
    const g = new THREE.Group(), T = 16, S = CS / T; let n = 0;
    for (let cz = 0; cz < T; cz++) for (let cx = 0; cx < T; cx++) {
      const x0 = -CS / 2 + cx * S, z0 = -CS / 2 + cz * S; let d = 1e9; for (const p of poi) d = Math.min(d, Math.hypot(Math.max(x0 - p[0], 0, p[0] - x0 - S), Math.max(z0 - p[1], 0, p[1] - z0 - S)) / (p[2] || 1));
      let R = d < 14 ? 256 : d < 190 ? 128 : d < 620 ? 64 : 32; if (quality < 2) R = Math.min(R / 1, d < 14 ? 192 : 96); const m = new THREE.Mesh(this.tile(x0, z0, S, R), mats[0]); m.position.set(x0, 0, z0); m.receiveShadow = true; m.castShadow = d < 700; m.matrixAutoUpdate = false; m.updateMatrix(); g.add(m); if (++n % 12 === 0) await yieldFn(n / 256 * .8);
    }
    const F = quality < 1 ? 256 : 512, st = FS / F, V = F + 1, pos = new Float32Array(V * V * 3), nor = new Float32Array(V * V * 3), idx = [];
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) { const x = -FS / 2 + i * st, z = -FS / 2 + j * st, o = (j * V + i) * 3; const e = Math.max(Math.abs(x), Math.abs(z)); pos[o] = x; pos[o + 1] = this.far(x, z) - (e <= CS / 2 ? .6 : 0); pos[o + 2] = z; const q = 24, nx = this.far(x - q, z) - this.far(x + q, z), nz = this.far(x, z - q) - this.far(x, z + q), l = Math.hypot(nx, 2 * q, nz); nor[o] = nx / l; nor[o + 1] = 2 * q / l; nor[o + 2] = nz / l; }
    const h0 = Math.round((FS / 2 - CS / 2) / st), h1 = Math.round((FS / 2 + CS / 2) / st);
    for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) { if (i >= h0 && i < h1 && j >= h0 && j < h1) continue; const a = j * V + i; idx.push(a, a + V, a + 1, a + 1, a + V, a + V + 1); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); fg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); fg.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); const fm = new THREE.Mesh(fg, mats[1]); fm.frustumCulled = false; g.add(fm); this.farMesh = fm;
    return g;
  }
  tile(x0, z0, S, R) {
    const st = S / R, V = R + 1, E = V + 2, H = new Float32Array(E * E); for (let j = 0; j < E; j++) for (let i = 0; i < E; i++) H[j * E + i] = this.y(x0 + (i - 1) * st, z0 + (j - 1) * st);
    const sk = 4 * V, n = V * V + sk, pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), idx = new Uint32Array((R * R + 4 * R) * 6); let k = 0;
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) { const o = (j * V + i), h = (j + 1) * E + i + 1, nx = H[h - 1] - H[h + 1], nz = H[h - E] - H[h + E], l = Math.hypot(nx, 2 * st, nz); pos[o * 3] = i * st; pos[o * 3 + 1] = H[h]; pos[o * 3 + 2] = j * st; nor[o * 4] = nx / l * 127; nor[o * 4 + 1] = 2 * st / l * 127; nor[o * 4 + 2] = nz / l * 127; }
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { const a = j * V + i; idx[k++] = a; idx[k++] = a + V; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = a + V; idx[k++] = a + V + 1; }
    let b = V * V; const drop = 1 + st * 1.5; for (const e of [0, 1, 2, 3]) { const s0 = b; for (let i = 0; i < V; i++, b++) { const o = e === 0 ? i : e === 1 ? R * V + i : e === 2 ? i * V : i * V + R; pos[b * 3] = pos[o * 3]; pos[b * 3 + 1] = pos[o * 3 + 1] - drop; pos[b * 3 + 2] = pos[o * 3 + 2]; for (let q = 0; q < 3; q++) nor[b * 4 + q] = nor[o * 4 + q]; if (i < R) { const o2 = e === 0 ? i + 1 : e === 1 ? R * V + i + 1 : e === 2 ? (i + 1) * V : (i + 1) * V + R, f = e === 0 || e === 3; idx[k++] = o; idx[k++] = f ? o2 : s0 + i; idx[k++] = f ? s0 + i : o2; idx[k++] = o2; idx[k++] = f ? s0 + i + 1 : s0 + i; idx[k++] = f ? s0 + i : s0 + i + 1; } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
  heightTex() { if (!this.ht) { const d = new Float32Array(CN * CN); for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) d[j * CN + i] = this.h[j * CN + i]; this.ht = new THREE.DataTexture(d, CN, CN, THREE.RedFormat, THREE.FloatType); this.ht.minFilter = this.ht.magFilter = THREE.NearestFilter; this.ht.needsUpdate = true; } return this.ht; }
  dispose() { this.tex?.forEach(t => t.dispose()); this.ht?.dispose(); }
}

// --- herbe en champ torique : suit le point visé, hauteur lue dans la texture de relief
export function grassField(terr, o) {
  const N = o.count, S = o.size, r = rng(o.seed || 3), blades = o.blades || 8, seg = 3, P = [], Nn = [], Cc = [], I = [];
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.283, rad = Math.sqrt(r()) * .3, bx = Math.cos(a) * rad, bz = Math.sin(a) * rad, dir = r() * 6.283, h = .5 + r() * .75, w = .0042 + r() * .0042, lean = .15 + r() * .5, dx = Math.cos(dir), dz = Math.sin(dir), base = P.length / 3, tone = .75 + r() * .5;
    for (let s = 0; s <= seg; s++) { const t = s / seg, ww = w * (1 - t * t * .92), l = lean * t * t * h, y = h * t * (1 - lean * .25 * t); for (const e of s < seg ? [-1, 1] : [0]) { P.push(bx + dx * l - dz * ww * e, y, bz + dz * l + dx * ww * e); Nn.push(-dz * e * .4 + dx * .1, 1, dx * e * .4 + dz * .1); Cc.push(t, tone); } }
    for (let s = 0; s < seg; s++) { const a0 = base + s * 2; if (s < seg - 1) I.push(a0, a0 + 1, a0 + 2, a0 + 2, a0 + 1, a0 + 3); else I.push(a0, a0 + 1, a0 + 2); }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(Cc, 2)); g.setIndex(I);
  const off = new Float32Array(N * 4); for (let i = 0; i < N; i++) { off[i * 4] = r(); off[i * 4 + 1] = r(); off[i * 4 + 2] = r(); off[i * 4 + 3] = r(); } g.setAttribute('aO', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = N;
  const U = { uC: { value: new THREE.Vector3() }, uS: { value: S }, tH: { value: terr.heightTex() }, tMask: { value: terr.tex[2] }, uGH: { value: o.height || .5 }, uGA: { value: new THREE.Color(...o.c0) }, uGB: { value: new THREE.Color(...o.c1) }, uGD: { value: o.density ?? 1 }, uGW: { value: (terr.water ?? -1e4) + .35 } };
  const m = fx(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .75 }), { key: 'grass', uniforms: U, vpars: `attribute vec2 aT; attribute vec4 aO; uniform vec3 uC; uniform float uS,uGH,uGD,uGW; uniform highp sampler2D tH; uniform sampler2D tMask; varying vec3 vG; varying vec3 vW3;
   float hT(vec2 p){ vec2 u=(p/${CS.toFixed(1)}+.5)*${CN.toFixed(1)}-.5; ivec2 i=ivec2(floor(u)); vec2 f=fract(u); ivec2 mx=ivec2(${CN - 1}); return mix(mix(texelFetch(tH,clamp(i,ivec2(0),mx),0).r,texelFetch(tH,clamp(i+ivec2(1,0),ivec2(0),mx),0).r,f.x),mix(texelFetch(tH,clamp(i+ivec2(0,1),ivec2(0),mx),0).r,texelFetch(tH,clamp(i+ivec2(1,1),ivec2(0),mx),0).r,f.x),f.y); }`,
    vert: `{ vec2 c=uC.xz; vec2 b=(aO.xy-.5)*uS; vec2 w=b+uS*floor((c-b)/uS+.5); vec2 dl=w-c; float ed=1.-smoothstep(.36,.5,length(dl)/uS);
     float y0=hT(w), sx=hT(w+vec2(1.5,0.))-hT(w-vec2(1.5,0.)), sz=hT(w+vec2(0.,1.5))-hT(w-vec2(0.,1.5)); float sl=1./sqrt(1.+(sx*sx+sz*sz)/9.); vec4 mk=textureLod(tMask,w/${CS.toFixed(1)}+.5,0.);
     float pn=sin(w.x*.21+sin(w.y*.17)*2.)*sin(w.y*.19+1.3*sin(w.x*.11)); float k=ed*smoothstep(.74,.86,sl)*(1.-smoothstep(.1,.45,mk.g))*step(aO.z,uGD*(.62+.45*pn))*step(uGW,y0); 
     float ca=cos(aO.w*6.283),sa=sin(aO.w*6.283); float H=uGH*(.6+.8*fract(aO.z*17.3))*(.8+.35*pn)*k; vec3 q=vec3(ca*position.x-sa*position.z,position.y,sa*position.x+ca*position.z)*vec3(.35+.65*H/uGH,H/.8,.35+.65*H/uGH); if(k<.02) q=vec3(0.);
     float gst=sin(uTime*2.1+dot(w,uWind.xy)*.13)*.5+sin(uTime*3.7+w.x*.4+aO.w*5.)*.25+.6; q.xz+=uWind.xy*uWind.z*.022*gst*q.y*q.y*2.2; transformed=q+vec3(w.x,y0-.03,w.y); vW3=transformed; vG=vec3(aT.x,aT.y,pn); }`,
    fpars: 'varying vec3 vG; varying vec3 vW3; uniform vec3 uGA,uGB;', map: 'diffuseColor.rgb=mix(uGA,uGB,clamp(vG.x*.8+vG.z*.25+.1,0.,1.))*vG.y*mix(.35,1.1,vG.x); if(uSnow>0.) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8),uSnow*.35*vG.x);',
    emis: 'vec3 vd=normalize(vFogW); totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*pow(max(dot(vd,uSun),0.),5.)*.16*vG.x;' });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.userData.U = U; return mesh;
}

// --- eau : réflexion planaire exacte pour un poste fixe (cube capturé depuis l'œil miroir)
export function makeWater(terr, normalMap, o) {
  const y = terr.water, g = new THREE.PlaneGeometry(o.size || 2 * CS, o.size || 2 * CS, 1, 1).rotateX(-Math.PI / 2); g.translate(o.x || 0, 0, o.z || 0);
  const U = { tN: { value: normalMap }, tCube: { value: null }, uEye: { value: new THREE.Vector3() }, uDeep: { value: new THREE.Color(...(o.deep || [.012, .035, .04])) }, uShal: { value: new THREE.Color(...(o.shallow || [.06, .11, .09])) }, tH: { value: terr.heightTex() }, uY: { value: y }, uAmp: { value: o.amp ?? .5 }, uTime: G.uTime, uSun: G.uSun, uSunCol: G.uSunCol, uSkyMap: G.uSkyMap, uFog: G.uFog, uFogTint: G.uFogTint, uWind: G.uWind, uHasC: { value: 0 } };
  const m = noHeat(new THREE.ShaderMaterial({ uniforms: U, transparent: true, vertexShader: 'varying vec3 vP; varying vec3 vFogW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vec4 mvPosition=viewMatrix*w; vFogW=transpose(mat3(viewMatrix))*mvPosition.xyz; gl_Position=projectionMatrix*mvPosition; }',
    fragmentShader: `#define USE_FOG 1
    varying vec3 vP; uniform sampler2D tN; uniform samplerCube tCube; uniform highp sampler2D tH; uniform vec3 uEye,uDeep,uShal,uWind; uniform float uTime,uY,uAmp,uHasC;
    ${THREE.ShaderChunk.fog_pars_fragment}
    float hT(vec2 p){ vec2 u=(p/${CS.toFixed(1)}+.5)*${CN.toFixed(1)}-.5; if(max(abs(p.x),abs(p.y))>${(CS / 2 - 6).toFixed(1)}) return uY-20.; ivec2 i=ivec2(floor(u)); vec2 f=fract(u); return mix(mix(texelFetch(tH,i,0).r,texelFetch(tH,i+ivec2(1,0),0).r,f.x),mix(texelFetch(tH,i+ivec2(0,1),0).r,texelFetch(tH,i+ivec2(1,1),0).r,f.x),f.y); }
    void main(){ vec3 V=normalize(vFogW); float D=length(vFogW); vec2 w=uWind.xy; float px=max(length(fwidth(vP.xz)),1e-3);
     vec2 n=(texture2D(tN,vP.xz*.115+w*uTime*.045).xy-.5)*.55+(texture2D(tN,vP.zx*.043-w.yx*uTime*.02).xy-.5)*.9+(texture2D(tN,vP.xz*.0091+w*uTime*.006).xy-.5)*.7; n*=2.*uAmp; vec3 N=normalize(vec3(n.x,1.,n.y));
     float c=max(dot(-V,N),.0); float F=.02+.98*pow(1.-clamp(c+uAmp*.10,0.,1.),5.); vec3 pd=vP+vec3(n.x,0.,n.y)*min(D*.02,3.5)-vec3(uEye.x,2.*uY-uEye.y,uEye.z); vec3 R=normalize(pd); R.y=max(R.y,.004);
     vec3 sk=textureLod(uSkyMap,skyUV(R),2.).rgb; vec3 rf=sk; if(uHasC>0.){ vec4 cc=textureCube(tCube,R); rf=mix(sk,cc.rgb,uHasC); }
     float dep=uY-hT(vP.xz); float sh=exp(-max(dep,0.)*.55); vec3 body=mix(uDeep,uShal,sh)*(dot(uSunCol,vec3(.333))*.55*max(uSun.y+.15,.05)+textureLod(uSkyMap,vec2(.5,.93),6.).rgb*1.4);
     vec3 H=normalize(uSun-V); float sp=pow(max(dot(N,H),0.),mix(900.,160.,min(uAmp,1.))); vec3 col=mix(body,rf,F)+uSunCol*sp*(8.)*F*4.;
     float foam=smoothstep(.55,.0,dep+.22*sin(uTime*.7+vP.x*.09+n.x*4.))*smoothstep(.42,.62,texture2D(tN,vP.xz*.21+w*uTime*.02).x+.12*sh); col=mix(col,vec3(.75)*(uSunCol*.3*max(uSun.y,.1)+textureLod(uSkyMap,vec2(.5,.93),6.).rgb),foam*.7);
     float a=clamp(1.-exp(-dep*2.6)+F,0.,1.); gl_FragColor=vec4(applyFog(col,vFogW,cameraPosition.y),a); }` }));
  const w = new THREE.Mesh(g, m); w.position.y = y; w.renderOrder = 2; w.userData.U = U;
  w.capture = (renderer, scene, eye, size) => {
    const rt = w.userData.rt || (w.userData.rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false })); const cc = new THREE.CubeCamera(1, 30000, rt); cc.position.set(eye.x, 2 * y - eye.y, eye.z);
    const cp = renderer.clippingPlanes; renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -y - .02)]; w.visible = false; const a = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; cc.update(renderer, scene); renderer.shadowMap.autoUpdate = a; w.visible = true; renderer.clippingPlanes = cp; U.tCube.value = rt.texture; U.uHasC.value = 1; U.uEye.value.copy(eye);
  };
  return w;
}
