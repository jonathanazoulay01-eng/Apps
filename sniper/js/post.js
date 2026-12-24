// Chaîne d'image finale : occlusion ambiante, halo lumineux, optique de la lunette, étalonnage, thermique et vision nocturne.
import { THREE, G } from './fx.js';
const QV = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const quadM = (f, u, d = {}) => new THREE.ShaderMaterial({ vertexShader: QV, fragmentShader: f, uniforms: u, defines: d, depthTest: false, depthWrite: false });
export class Post {
  constructor(r) {
    this.r = r; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.q); this.rev = r.capabilities.reversedDepthBuffer === true;
    const v2 = () => ({ value: new THREE.Vector2() });
    this.ao = quadM(`varying vec2 vUv; uniform highp sampler2D tD; uniform vec2 px,nf; uniform float tanF,asp,rad; float Z(vec2 u){ float d=texture2D(tD,u).r; \n#ifdef REV\n return nf.x*nf.y/(nf.x+d*(nf.y-nf.x));\n#else\n return nf.x*nf.y/(nf.y-d*(nf.y-nf.x));\n#endif\n }
      vec3 P(vec2 u){ float z=Z(u); return vec3((u*2.-1.)*vec2(asp,1.)*tanF*z,-z); } 
      void main(){ vec3 p=P(vUv); if(-p.z>nf.y*.5){ gl_FragColor=vec4(1.); return; } vec3 a=P(vUv+vec2(px.x,0.))-p,b=p-P(vUv-vec2(px.x,0.)),c=P(vUv+vec2(0.,px.y))-p,d=p-P(vUv-vec2(0.,px.y)); vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
       float R=rad*clamp(-p.z*tanF*.05,.25,6.); float sr=clamp(R/(-p.z*tanF)*.5,px.y*3.,.12); float an=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283; float o=0.; for(int i=0;i<10;i++){ float t=(float(i)+.5)/10.; float th=an+float(i)*2.4; vec2 u=vUv+vec2(cos(th)/asp,sin(th))*sr*t; vec3 q=P(u)-p; float l=length(q); o+=max(dot(n,q)/max(l,1e-3)-.12,0.)*smoothstep(R*1.6,R*.2,l); } gl_FragColor=vec4(clamp(1.-o*.17*1.6,0.,1.)); }`, { tD: { value: null }, px: v2(), nf: v2(), tanF: { value: 1 }, asp: { value: 1 }, rad: { value: 1.2 } }, this.rev ? { REV: 1 } : {});
    this.blur = quadM('varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ vec4 s=vec4(0.); for(int i=-2;i<2;i++) for(int j=-2;j<2;j++) s+=texture2D(t,vUv+(vec2(i,j)+.5)*px); gl_FragColor=s/16.; }', { t: { value: null }, px: v2() });
    this.down = quadM('varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float th; vec3 f(vec2 u){ vec3 c=min(texture2D(t,u).rgb,vec3(40.)); float l=max(c.r,max(c.g,c.b)); if(th>0.) c*=max(l-th,0.)/max(l,1e-4)/(1.+l*.06); return c; } void main(){ vec3 s=f(vUv)*4.; s+=f(vUv+px)+f(vUv-px)+f(vUv+vec2(px.x,-px.y))+f(vUv-vec2(px.x,-px.y)); gl_FragColor=vec4(s/8.,1.); }', { t: { value: null }, px: v2(), th: { value: 0 } });
    this.up = quadM('varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ vec3 s=vec3(0.); for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s+=texture2D(t,vUv+vec2(i,j)*px).rgb*(i==0?2.:1.)*(j==0?2.:1.); gl_FragColor=vec4(s/16.,1.); }', { t: { value: null }, px: v2() }); this.up.blending = THREE.AdditiveBlending; this.up.transparent = true;
    this.fin = quadM(`varying vec2 vUv; uniform sampler2D tC,tB,tA; uniform vec2 res; uniform float uTime,expo,bloom,scope,vig,gr,haze,mode,ca,hurt,dof,sat,con,fade,flash,aoK; uniform vec3 lift,gain; uniform vec4 eye;
      float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+1.),f.x),f.y); }
      vec3 aces(vec3 x){ const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=a*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(b*x,0.,1.); }
      void main(){ vec2 u=vUv; vec2 a=vec2(res.x/res.y,1.); vec2 c=(u-.5)*a; if(scope>0.) c/=min(a.x,1.); float r=length(c)/.47; float sc=0.;
       if(haze>0.){ vec2 q=u*vec2(res.x/res.y,1.)*vec2(26.,60.); float t=uTime; vec2 w=vec2(vn(q+vec2(0.,-t*3.2)+vn(q*.4+t)),vn(q*1.3+vec2(4.,-t*4.1)))-.5; u+=w*haze*.0035; }
       if(scope>0.){ u+=(u-.5)*pow(clamp(r,0.,1.),4.)*-.012*scope; }
       float k=ca*(scope>0.?pow(clamp(r,0.,1.2),3.):dot(c,c)*1.2); vec2 o=(u-.5)*k; vec4 c0=texture2D(tC,u); vec3 col=vec3(texture2D(tC,u+o).r,c0.g,texture2D(tC,u-o).b);
       if(dof>0.){ vec3 s=col; float n=1.; for(int i=0;i<16;i++){ float th=float(i)*2.4,q=sqrt(float(i)+.5)*.25; s+=texture2D(tC,u+vec2(cos(th)/a.x,sin(th))*q*dof*.02*smoothstep(.15,.6,length(c))).rgb; n+=1.; } col=s/n; }
       else { vec2 p=1./res; vec3 bl=(texture2D(tC,u+vec2(p.x,0.)).rgb+texture2D(tC,u-vec2(p.x,0.)).rgb+texture2D(tC,u+vec2(0.,p.y)).rgb+texture2D(tC,u-vec2(0.,p.y)).rgb)*.25; vec3 sh=col+(col-bl)*.32; col=clamp(sh,min(col,bl)*.6,max(col,bl)*1.5); }
       float ao=mix(1.,texture2D(tA,u).r,aoK); col*=ao; vec3 bm=texture2D(tB,u).rgb; float g=h12(gl_FragCoord.xy+fract(uTime)*91.);
       if(mode>.5&&mode<1.5){ float l=dot(col+bm*bloom*.4,vec3(.3,.6,.1))*expo; float heat=clamp(c0.a,0.,1.); float v=.10+.24*pow(clamp(l,0.,1.),.45); v=mix(v,.55+.45*heat,smoothstep(.12,.6,heat)); v+=(g-.5)*.05; v=floor(v*64.)/64.; col=vec3(v*.96,v,v*.97); }
       else if(mode>1.5){ float l=dot(col+bm*(bloom*1.6+.05),vec3(.3,.6,.1))*expo*4.8; l=1.-exp(-l*1.1); l+=(g-.5)*.11*(1.2-l)+(h12(floor(gl_FragCoord.xy/2.)+fract(uTime*7.)*37.)>.9985?.4:0.); col=vec3(.50,1.,.78)*l; col=mix(col,vec3(.85,1.,.95)*l,.35*l); }
       else { col=(col+bm*bloom)*expo; col*=gain; col=aces(col*.92); col=pow(col,vec3(1./2.2)); col=col+lift*(1.-col); float l=dot(col,vec3(.3,.59,.11)); col=mix(vec3(l),col,sat); col=mix(col,col*col*(3.-2.*col),con); }
       if(scope>0.){ vec2 e=c-eye.xy; float re=length(e)/.47; float m=smoothstep(1.0,.985,r); float sh=smoothstep(1.02,mix(.78,.93,eye.z),re); col*=m*mix(.0,1.,sh)*(1.-.32*pow(r,5.)); float rim=smoothstep(.012,.0,abs(r-1.005)); col+=rim*vec3(.018,.02,.024)*(.6+.6*dot(normalize(c+1e-4),vec2(-.5,.8))); float ou=smoothstep(1.0,1.02,r); col=mix(col,vec3(.006,.007,.008)*(1.+.8*smoothstep(1.5,1.,r)),ou); }
       else col*=1.-vig*smoothstep(.45,1.15,length((vUv-.5)*vec2(1.25,1.)*1.35));
       if(mode<.5) col+=(g-.5)*gr; col=mix(col,vec3(.42,.02,.0)*(.4+dot(col,vec3(.3))),hurt*smoothstep(.15,.75,length(vUv-.5))); col=mix(col,vec3(1.),flash); col*=1.-fade; gl_FragColor=vec4(col,1.); }`,
      { tC: { value: null }, tB: { value: null }, tA: { value: null }, res: v2(), uTime: G.uTime, expo: { value: 1 }, bloom: { value: .06 }, scope: { value: 0 }, vig: { value: .16 }, gr: { value: .022 }, haze: { value: 0 }, mode: { value: 0 }, ca: { value: .0012 }, hurt: { value: 0 }, dof: { value: 0 }, sat: { value: 1 }, con: { value: .25 }, fade: { value: 0 }, flash: { value: 0 }, aoK: { value: 1 }, lift: { value: new THREE.Color(0, 0, 0) }, gain: { value: new THREE.Color(1, 1, 1) }, eye: { value: new THREE.Vector4(0, 0, 1, 0) } });
    this.u = this.fin.uniforms; this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
  }
  resize(w, h, msaa, useAO) {
    this.free(); this.w = w; this.h = h; const o = { type: THREE.HalfFloatType, depthBuffer: false }; const dt = new THREE.DepthTexture(w, h, this.rev ? THREE.FloatType : THREE.UnsignedInt248Type); dt.format = this.rev ? THREE.DepthFormat : THREE.DepthStencilFormat;
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: msaa, depthTexture: dt, stencilBuffer: !this.rev }); this.chain = []; let a = w, b = h; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.chain.push(new THREE.WebGLRenderTarget(a, b, o)); }
    this.useAO = useAO; if (useAO) this.aoT = [0, 1].map(() => new THREE.WebGLRenderTarget(w >> 1, h >> 1, { format: THREE.RGBAFormat, depthBuffer: false })); this.u.res.value.set(w, h);
  }
  free() { this.main?.depthTexture?.dispose(); this.main?.dispose(); this.chain?.forEach(t => t.dispose()); this.aoT?.forEach(t => t.dispose()); this.aoT = null; }
  pass(m, t) { this.q.material = m; this.r.setRenderTarget(t); this.r.render(this.sc, this.cam); }
  render(cam) {
    const r = this.r, ac = r.autoClear; r.autoClear = false;
    if (this.useAO) { const u = this.ao.uniforms; u.tD.value = this.main.depthTexture; u.px.value.set(1 / this.w, 1 / this.h); u.nf.value.set(cam.near, cam.far); u.tanF.value = Math.tan(cam.fov * Math.PI / 360); u.asp.value = cam.aspect; this.pass(this.ao, this.aoT[0]); this.blur.uniforms.t.value = this.aoT[0].texture; this.blur.uniforms.px.value.set(2 / this.w, 2 / this.h); this.pass(this.blur, this.aoT[1]); }
    let src = this.main; this.chain.forEach((t, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.th.value = i ? 0 : .9; this.pass(this.down, t); src = t; });
    for (let i = this.chain.length - 1; i > 0; i--) { this.up.uniforms.t.value = this.chain[i].texture; this.up.uniforms.px.value.set(1 / this.chain[i].width, 1 / this.chain[i].height); this.pass(this.up, this.chain[i - 1]); }
    this.u.tC.value = this.main.texture; this.u.tB.value = this.chain[0].texture; this.u.tA.value = this.useAO ? this.aoT[1].texture : this.white; this.pass(this.fin, null); r.autoClear = ac;
  }
}
