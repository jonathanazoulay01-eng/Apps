// Ciel physique : diffusion Rayleigh/Mie + nuages volumétriques, précalculés une fois dans une carte HDR.
import { THREE, G, SKY_GLSL, rng, clamp, tex } from './fx.js';

const BETA_R = [5.8e-6, 13.5e-6, 33.1e-6], RE = 6371e3, RA = 6451e3;
function odepth(y0, mu, H) { let s = 0; const r = RE + y0, b = r * mu, L = -b + Math.sqrt(Math.max(0, b * b - r * r + RA * RA)), n = 48; for (let i = 0; i < n; i++) { const t = (i + .5) / n * L, rr = Math.sqrt(r * r + t * t + 2 * r * t * mu); s += Math.exp(-(rr - RE) / H) * L / n; } return s; }
/** couleur de la lumière solaire au sol */
export function sunColor(elev, mie) { const mu = Math.sin(elev), a = odepth(500, Math.max(mu, .01), 8000), m = odepth(500, Math.max(mu, .01), 1200) * mie * 1.1; return BETA_R.map(b => Math.exp(-(b * a + m))); }

let noise3 = null;
function noiseTex() {
  if (noise3) return noise3; const N = 64, r = rng(9), base = [];
  for (const f of [8, 16, 32]) { const g = new Float32Array(f * f * f); for (let i = 0; i < g.length; i++) g[i] = r(); base.push([f, g]); }
  const d = new Uint8Array(N * N * N * 4);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) base.forEach(([f, g], c) => {
    const s = f / N, X = x * s, Y = y * s, Z = z * s, xi = X | 0, yi = Y | 0, zi = Z | 0, u = X - xi, v = Y - yi, w = Z - zi, sm = t => t * t * (3 - 2 * t), a = sm(u), b = sm(v), e = sm(w);
    const q = (i, j, k) => g[(i % f) + (j % f) * f + (k % f) * f * f]; const L = (p, q2, t) => p + (q2 - p) * t;
    d[(x + y * N + z * N * N) * 4 + c] = 255 * L(L(L(q(xi, yi, zi), q(xi + 1, yi, zi), a), L(q(xi, yi + 1, zi), q(xi + 1, yi + 1, zi), a), b), L(L(q(xi, yi, zi + 1), q(xi + 1, yi, zi + 1), a), L(q(xi, yi + 1, zi + 1), q(xi + 1, yi + 1, zi + 1), a), b), e);
  });
  const t = noise3 = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true; t.userData.keep = true; return t;
}
const BAKE = /* glsl */`
precision highp float; precision highp sampler3D; varying vec2 vUv; uniform sampler3D n3; uniform vec3 sun; uniform float E, mie, cover, cloudH, cloudT, dens, cirrus, night; uniform vec3 skyTint; uniform vec2 drift;
const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6); const float RE=6371e3, RA=6451e3; const float PI=3.14159265;
float sph(vec3 o, vec3 d, float R){ float b=dot(o,d), c=dot(o,o)-R*R, q=b*b-c; return q<0.?-1.:-b+sqrt(q); }
vec3 atmo(vec3 d, vec3 s, out vec3 T){
  vec3 o=vec3(0.,RE+500.,0.); float L=sph(o,d,RA); const int N=20; float dt=L/float(N); vec3 R=vec3(0.),M=vec3(0.); float oR=0.,oM=0.;
  for(int i=0;i<N;i++){ float q=(float(i)+.5)/float(N); float t=q*q*L; float st=2.*q*L/float(N); vec3 p=o+d*t; float h=length(p)-RE; float a=exp(-h/8000.)*st,b=exp(-h/1200.)*st; oR+=a;oM+=b;
    float Ls=sph(p,s,RA); float lR=0.,lM=0.; bool sh=false; for(int j=0;j<6;j++){ vec3 r=p+s*Ls*(float(j)+.5)/6.; float hh=length(r)-RE; if(hh<0.){sh=true;hh=0.;} lR+=exp(-hh/8000.)*Ls/6.; lM+=exp(-hh/1200.)*Ls/6.; }
    if(!sh){ vec3 tau=BR*(oR+lR)+mie*1.1*(oM+lM)+vec3(.65e-6,1.88e-6,.085e-6)*(oR+lR); vec3 at=exp(-tau); R+=a*at; M+=b*at; } }
  T=exp(-(BR*oR+mie*1.1*oM)); float mu=dot(d,s),g=.76; float pR=3./(16.*PI)*(1.+mu*mu), pM=3./(8.*PI)*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  vec3 ms=R*BR*(1.-exp(-oR*4e-5))*.055;  // diffusion multiple approchée
  return E*(R*BR*pR+M*mie*pM+ms);
}
float base(vec3 p){ p.xz+=drift; vec4 a=textureLod(n3,p/9000.,0.); float w=textureLod(n3,p/26000.+.37,0.).r; float v=a.r*.58+a.g*.28+a.b*.14; return v*.72+w*.38; }
float den(vec3 p, float h){ float s=base(p); vec4 q=textureLod(n3,(p+vec3(drift.x,0.,drift.y))/2300.,0.); float e=q.r*.5+q.g*.3+q.b*.2; vec4 q2=textureLod(n3,p/640.,0.); float f=q2.r*.6+q2.g*.4;
  float prof=smoothstep(0.,.12,h)*smoothstep(1.,.35,h); float c=s-(1.-cover)*.62-.16; c=c*prof*3.2-(1.-e)*.42*(1.-c)-(1.-f)*.14; return clamp(c*1.7,0.,1.); }
void main(){
  float az=(vUv.x-.5)*2.*PI, q=vUv.y*2.-1.; float el=sign(q)*q*q*PI*.5; bool below=el<0.; float elc=max(el,.0012); vec3 d=vec3(cos(elc)*cos(az),sin(elc),cos(elc)*sin(az));
  vec3 T; vec3 col=atmo(d,sun,T)*skyTint; vec3 clear=col; vec3 sunC=E*exp(-(BR*8.4e3/max(sun.y+.02,.03)*.9+mie*1.1*1200./max(sun.y+.02,.03)))*.055;
  vec3 dummy; vec3 zen=atmo(normalize(vec3(.1,1.,.1)),sun,dummy)*skyTint; float mu=dot(d,sun);
  if(cirrus>0.){ float t=9000./max(d.y,.03); vec2 p=d.xz*t+drift*2.; float w=textureLod(n3,vec3(p.x/60000.,.2,p.y/16000.),0.).r*.5+textureLod(n3,vec3(p.x/21000.,.6,p.y/5200.),0.).g*.3+textureLod(n3,vec3(p.x/7000.,.4,p.y/2100.),0.).b*.2; float a=smoothstep(.5,.85,w)*cirrus*smoothstep(.02,.18,d.y); vec3 cc=sunC*(.22+.5*pow(max(mu,0.),8.))+zen*1.1; col=mix(col,cc,a*.7); }
  if(cover>0.){
    vec3 o=vec3(0.,RE+500.,0.); float t0=sph(o,d,RE+500.+cloudH), t1=sph(o,d,RE+500.+cloudH+cloudT); float mx=min(t1,t0+cloudT*7.); const int N=56; float st=(mx-t0)/float(N); float jit=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
    float tr=1.; vec3 L=vec3(0.); float hg=mix(.75*(1.-.36)/(4.*PI*pow(1.36-1.2*mu,1.5)), (1.-.09)/(4.*PI*pow(1.09+.6*mu,1.5)),.45)*PI*1.9+.12; float dist=0.,wd=0.;
    if(t0<90000.){ for(int i=0;i<N;i++){ float t=t0+(float(i)+jit)*st; vec3 p=o+d*t; float h=(length(p)-RE-500.-cloudH)/cloudT; float c=den(p,h); if(c>.004){
        float od=0.; float ls=cloudT*.09; for(int j=0;j<5;j++){ vec3 r=p+sun*ls*(float(j)+.6)*(1.+float(j)*.5); float hh=(length(r)-RE-500.-cloudH)/cloudT; if(hh<1.&&hh>0.) od+=den(r,hh)*ls*(1.+float(j)*.5); }
        float be=max(exp(-od*dens),.32*exp(-od*dens*.22)); float pw=1.-exp(-c*28.*dens*60.)*.55; vec3 amb=mix(clear*.35+zen*.55,zen*1.35,clamp(h,0.,1.)); vec3 S=(sunC*hg*be*pw+amb*(.55+.45*h));
        float a=1.-exp(-c*st*dens); L+=tr*a*S; dist+=tr*a*t; wd+=tr*a; tr*=1.-a; if(tr<.01) break; } }
      if(wd>0.){ float D=dist/wd; float hz=1.-exp(-D/42000.); hz=max(hz,smoothstep(.05,.0,d.y)); vec3 cc=L+col*tr; col=mix(cc,clear,hz*(1.-0.)); } } }
  if(night>0.){ col+=vec3(.010,.014,.024)*night*(1.-.5*d.y); }
  if(below){ col=col*mix(1.,.35,smoothstep(0.,.35,-el)); }
  gl_FragColor=vec4(min(col,vec3(60.)),1.);
}`;
// ciel photographié (Poly Haven, CC0) : le soleil de la photo est au centre de l'image, on la tourne vers celui du niveau
const PHOTO = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D img; uniform float az, gain; uniform vec3 skyTint;
void main(){ float q=vUv.y*2.-1.; vec3 t=textureGrad(img,vec2(vUv.x-az,clamp(abs(q),.002,.998)),vec2(0.),vec2(0.)).rgb; t+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.; t=pow(clamp(t,0.,.985),vec3(2.2)); vec3 c=t/(1.-t)*gain*skyTint; if(q<0.) c*=mix(1.,.35,smoothstep(0.,.35,q*q*1.57)); gl_FragColor=vec4(c,1.); }`;
const QUAD_V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const DOME_F = /* glsl */`
varying vec3 vD; uniform vec3 uSun,uSunCol; uniform float disk, stars, uTime; ${SKY_GLSL}
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
void main(){ vec3 d=normalize(vD); vec3 c=textureLod(uSkyMap,skyUV(d),0.).rgb; float lum=dot(c,vec3(.33));
 if(disk>0.){ float m=dot(d,uSun); float r=stars>0.?.99996:.99999; float k=smoothstep(r-.000004,r+.000002,m); vec3 dc=uSunCol*(stars>0.?1.6:32.); if(stars>0.){ vec3 a=normalize(cross(uSun,vec3(0.,1.,0.))); vec2 q=vec2(dot(d,a),dot(d,cross(uSun,a)))/.0089; dc*=.75+.25*sin(q.x*5.+sin(q.y*7.))*sin(q.y*4.+1.); } c+=dc*k*disk; c+=uSunCol*disk*(.35*exp(-(1.-m)*2600.)+.06*exp(-(1.-m)*160.)); }
 if(stars>0.){ vec3 q=d*260.; vec3 i=floor(q); float s=h13(i); if(s>.9965&&d.y>0.){ float r=length(fract(q)-.5); float b=h13(i+7.); c+=mix(vec3(.7,.8,1.),vec3(1.,.85,.7),b)*smoothstep(.22,.0,r)*(.15+1.2*b*b*b)*smoothstep(.0,.25,d.y)*smoothstep(.12,.02,lum)*(.8+.2*sin(uTime*3.+b*90.)); } }
 gl_FragColor=vec4(c,0.); }`;

export class Sky {
  constructor(renderer) { this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); }
  async build(o, size, onStep) {
    const { r } = this, el = o.elev * Math.PI / 180, az = o.azim * Math.PI / 180, sun = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
    this.dispose(); const W = size, H = size / 4;
    const rt = this.rt = new THREE.WebGLRenderTarget(W, H * 1, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    rt.texture.wrapS = THREE.RepeatWrapping; rt.texture.generateMipmaps = false; const mie = o.mie ?? 4e-6;
    const m = o.img ? new THREE.ShaderMaterial({ vertexShader: QUAD_V, fragmentShader: PHOTO, depthTest: false, depthWrite: false, uniforms: { img: { value: await tex(`ciel_${o.img}.jpg`) }, az: { value: Math.atan2(sun.z, sun.x) / 6.2831853 }, gain: { value: o.gain ?? 1 }, skyTint: { value: new THREE.Color(...(o.tint || [1, 1, 1])) } } }) : new THREE.ShaderMaterial({ vertexShader: QUAD_V, fragmentShader: BAKE, depthTest: false, depthWrite: false, uniforms: { n3: { value: noiseTex() }, sun: { value: sun }, E: { value: o.E ?? 22 }, mie: { value: mie }, cover: { value: o.cover ?? .4 }, cloudH: { value: o.cloudH ?? 1500 }, cloudT: { value: o.cloudT ?? 1500 }, dens: { value: o.dens ?? .0032 }, cirrus: { value: o.cirrus ?? .5 }, night: { value: o.night ? 1 : 0 }, skyTint: { value: new THREE.Color(...(o.tint || [1, 1, 1])) }, drift: { value: new THREE.Vector2(...(o.drift || [0, 0])) } } });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; const sc = new THREE.Scene(); sc.add(q);
    const T = 8, ac = r.autoClear; r.autoClear = false; rt.scissorTest = true;
    for (let i = 0; i < T; i++) { if (i === T - 1) rt.texture.generateMipmaps = true; rt.scissor.set(i * W / T, 0, W / T, H); r.setRenderTarget(rt); r.render(sc, this.cam); r.setRenderTarget(null); onStep && await onStep(i / T); }
    r.autoClear = ac; m.dispose(); q.geometry.dispose();
    G.uSkyMap.value = rt.texture; G.uSun.value.copy(sun); const c = sunColor(el, mie), I = o.sunI ?? 4.2; this.sun = sun;
    this.sunCol = new THREE.Color(c[0] * I, c[1] * I, c[2] * I); if (o.sunCol) this.sunCol.setRGB(...o.sunCol); G.uSunCol.value.copy(this.sunCol);
    const dm = (disk, stars) => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.); gl_Position=p; }', fragmentShader: DOME_F, uniforms: { uSkyMap: G.uSkyMap, uSun: G.uSun, uSunCol: G.uSunCol, uTime: G.uTime, disk: { value: disk }, stars: { value: stars } } });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), dm(o.disk ?? 1, o.night ? 1 : 0));
    this.dome.frustumCulled = false; this.dome.renderOrder = -100;
    const pm = new THREE.PMREMGenerator(r), es = new THREE.Scene(), d2 = new THREE.Mesh(this.dome.geometry, dm(0, 0)); d2.frustumCulled = false; es.add(d2);
    this.env = pm.fromScene(es, 0, .1, 200); pm.dispose(); d2.material.dispose(); return this;
  }
  dispose() { this.rt?.dispose(); this.env?.dispose(); if (this.dome) { this.dome.geometry.dispose(); this.dome.material.dispose(); this.dome.removeFromParent(); } }
}
