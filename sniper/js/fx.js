// Outils communs : chargement, bruit, matériaux enrichis (brume atmosphérique, double ombre, vent, chaleur).
import * as THREE from '../lib/three.module.js';
export { THREE };

export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const PERM = new Float32Array(65536); { const r = rng(77); for (let i = 0; i < 65536; i++) PERM[i] = r() * 2 - 1; }
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const g = (i, j) => PERM[(i & 255) + ((j & 255) << 8)];
  return lerp(lerp(g(xi, yi), g(xi + 1, yi), a), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), a), b);
}
export const fbm = (x, y, o = 4) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * vnoise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 5.7; a *= .5; } return s; };

// --- décodeur PNG RVB (évite le canvas : valeurs exactes, sans gestion de couleur)
export async function decodePNG(url) {
  const r = await fetch(url); if (!r.ok) throw new Error('Fichier introuvable : ' + url);
  const buf = new Uint8Array(await r.arrayBuffer()), dv = new DataView(buf.buffer);
  let p = 8, w = 0, h = 0, ch = 3; const parts = [];
  while (p < buf.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(...buf.subarray(p + 4, p + 8)), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); ch = { 0: 1, 2: 3, 6: 4 }[buf[p + 17]]; }
    else if (type === 'IDAT') parts.push(d);
    p += len + 12;
  }
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const st = w * ch, out = new Uint8Array(st * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (st + 1)], s = y * (st + 1) + 1, o = y * st;
    for (let x = 0; x < st; x++) {
      const a = x >= ch ? out[o + x - ch] : 0, b = y ? out[o + x - st] : 0, c = x >= ch && y ? out[o + x - st - ch] : 0; let v = raw[s + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[o + x] = v;
    }
  }
  return { w, h, ch, data: out };
}
export async function imageData(url, size) {
  const r = await fetch(url); if (!r.ok) throw new Error('Fichier introuvable : ' + url);
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = size || bmp.width; c.height = size || bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return g.getImageData(0, 0, c.width, c.height);
}
const texCache = new Map();
export function tex(name, { srgb = false, repeat = true, aniso = 8 } = {}) {
  if (texCache.has(name)) return texCache.get(name);
  const p = (async () => {
    const r = await fetch('assets/' + name); if (!r.ok) throw new Error('Fichier introuvable : ' + name);
    const b = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const t = new THREE.Texture(b); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true; t.userData.keep = true; return t;
  })();
  texCache.set(name, p); return p;
}

// --- uniformes partagés par tous les matériaux du jeu
export const G = {
  uTime: { value: 0 }, uWind: { value: new THREE.Vector3(1, 0, .3) },       // xy direction, z force
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uSkyMap: { value: null }, uFog: { value: new THREE.Vector4(.00012, .0035, 0, 1) }, // densité, décroissance verticale, base, intensité
  uFogTint: { value: new THREE.Color(1, 1, 1) }, uSnow: { value: 0 }, uWet: { value: 0 },
};
export const SKY_GLSL = /* glsl */`
  uniform sampler2D uSkyMap;
  vec2 skyUV(vec3 d){ float e=asin(clamp(d.y,-1.,1.))/1.5707963; return vec2(atan(d.z,d.x)*.15915494+.5, sign(e)*sqrt(abs(e))*.5+.5); }
`;
const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
 varying vec3 vFogW;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
 vFogW = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
 varying vec3 vFogW; uniform vec4 uFog; uniform vec3 uFogTint; uniform vec3 uSun; uniform vec3 uSunCol;
 ${SKY_GLSL}
 vec3 applyFog(vec3 col, vec3 rel, float camY){
  float d=length(rel); vec3 v=rel/max(d,1e-4); float k=uFog.y; float dy=v.y*d*k; float hh=exp(-max(camY-uFog.z,-40.)*k);
  float od=uFog.x*d*hh*(abs(dy)<1e-3?1.:(1.-exp(-clamp(dy,-20.,40.)))/dy); float f=1.-exp(-od);
  vec3 sk=textureLod(uSkyMap, skyUV(normalize(vec3(v.x,max(v.y,0.)*.6+.035,v.z))), 5.).rgb*uFogTint;
  float m=max(dot(v,uSun),0.); sk+=uSunCol*(.10*pow(m,6.)+.16*pow(m,40.))*uFog.w*(1.-exp(-od*.6));
  return mix(col,sk,f);
 }
#endif`;
C.fog_fragment = `#ifdef USE_FOG
 gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogW, cameraPosition.y);
#endif`;
// l'alpha des surfaces opaques transporte la chaleur vers la lunette thermique
C.opaque_fragment = `#ifdef OPAQUE
 #ifdef HEAT
  diffuseColor.a = HEAT;
 #else
  diffuseColor.a = 0.0;
 #endif
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`;
// lumière directionnelle unique, ombre fine (0) fondue dans l'ombre statique du monde (1)
{
  const s = C.lights_fragment_begin, i = s.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), j = s.indexOf('#pragma unroll_loop_end', i), k = s.indexOf('#endif', j) + 6;
  if (i < 0 || j < 0) console.warn('patch ombres : gabarit inattendu');
  C.lights_fragment_begin = s.slice(0, i) + `#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  DirectionalLight directionalLight = directionalLights[ 0 ];
  getDirectionalLightInfo( directionalLight, directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
  if(receiveShadow){
    DirectionalLightShadow d0 = directionalLightShadows[ 0 ]; DirectionalLightShadow d1 = directionalLightShadows[ 1 ];
    vec2 q = abs( vDirectionalShadowCoord[ 0 ].xy - .5 ) * 2.; float mm = 1. - smoothstep( .82, .98, max( q.x, q.y ) );
    if( vDirectionalShadowCoord[ 0 ].z > .999 || vDirectionalShadowCoord[ 0 ].z < .001 ) mm = 0.;
    vec2 q1 = abs( vDirectionalShadowCoord[ 1 ].xy - .5 ) * 2.; float m1 = 1. - smoothstep( .9, .99, max( q1.x, q1.y ) );
    float s0 = mm > 0. ? getShadow( directionalShadowMap[ 0 ], d0.shadowMapSize, d0.shadowIntensity, d0.shadowBias, d0.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.;
    float s1 = mm < 1. ? mix( 1., getShadow( directionalShadowMap[ 1 ], d1.shadowMapSize, d1.shadowIntensity, d1.shadowBias, d1.shadowRadius, vDirectionalShadowCoord[ 1 ] ), m1 ) : 1.;
    directLight.color *= mix( s1, s0, mm );
  }
  #endif
  #ifdef DIRECT_HOOK
  DIRECT_HOOK
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif` + s.slice(k);
}
let fxId = 0;
/** Branche les uniformes partagés et des fragments GLSL supplémentaires sur un matériau three. */
export function fx(mat, { defines, uniforms, vpars = '', vert = '', vnorm = '', vend = '', fpars = '', map = '', rough = '', norm = '', emis = '', end = '', key } = {}) {
  if (defines) mat.defines = Object.assign(mat.defines || {}, defines);
  const id = key || ('fx' + (++fxId));
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, G, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec3 uWind;\n' + vpars)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + vnorm)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n' + vend);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uSnow; uniform float uWet;\n').replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + fpars)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + map).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + norm).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + emis)
      .replace('#include <fog_fragment>', end + '\n#include <fog_fragment>');
  };
  mat.customProgramCacheKey = () => id; return mat;
}
export function dispose(root) {
  root.traverse(o => { if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose(); const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) if (!x.userData.keep) x.dispose(); if (o.isInstancedMesh) o.dispose(); });
}
