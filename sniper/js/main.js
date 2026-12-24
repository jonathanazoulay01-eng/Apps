// Démarrage, sauvegarde, boucle, qualité adaptative, vitrine 3D.
import { THREE, G } from './fx.js';
import { Engine, QUALITY } from './engine.js';
import { Sound } from './audio.js';
import { UI, touch } from './ui.js';
import { Game } from './game.js';
import { MISSIONS } from './missions.js';
import { Cloud, merge } from './save.js';
import { makeGun } from './guns.js';
import { materials } from './kit.js';
const KEY = 'longue-portee-1', DEF = { money: 0, done: {}, guns: ['m110'], gun: 'm110', own: {}, eq: { sup: false, therm: false }, dif: 0, opt: { q: -1, sens: 1, vol: .9, amb: .7, cam: 1, inv: 0, aid: 1 } };
class App {
  constructor() {
    let s = null; try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { } this.save = { ...structuredClone(DEF), ...(s || {}), opt: { ...DEF.opt, ...(s?.opt || {}) } }; this.cloud = new Cloud(); this.canvas = document.getElementById('c'); this.snd = new Sound(); this.snd.unlock(); this.ui = new UI(this); this.auto = this.save.autoQ ?? (touch ? 1 : 2); this.applyOpt();
    try { this.E = new Engine(this.canvas); } catch (e) { this.dead('Votre navigateur n’a pas pu ouvrir le moteur 3D (WebGL 2). Essayez une version récente de Chrome, Edge, Firefox ou Safari.'); return; }
    this.E.setQuality(this.q()); addEventListener('resize', () => this.resize()); this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.playing = false; this.dead('L’appareil a libéré la mémoire graphique. Rechargez la page et choisissez une qualité plus basse dans les réglages.'); }); this.g = new Game(this.E, this.snd, this.ui); this.ui.home(); this.sync(); for (const n of ['pagehide', 'visibilitychange']) addEventListener(n, () => { if (n === 'pagehide' || document.hidden) { this.keep(); this.cloud.flush(); } }, true); this.lt = performance.now(); this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
  }
  dead(t) { this.ui.playing(false); const m = document.createElement('main'); m.className = 'scr end'; m.innerHTML = '<div><h2>Arrêt du moteur</h2><p style="margin-top:14px"></p></div>'; m.querySelector('p').textContent = t; document.getElementById('ui').replaceChildren(m); }
  q() { return this.save.opt.q < 0 ? this.auto : this.save.opt.q; }
  qName() { return this.save.opt.q < 0 ? 'Automatique' : QUALITY[this.save.opt.q].name; }
  /** récupère la partie enregistrée sur le compte (autre téléphone, navigateur vidé) */
  async sync() { const r = await this.cloud.open(); if (!r) return; const had = this.save, opt = had.opt; if (Object.keys(r).length) { const q = merge(had, r); q.opt = { ...opt, ...(r.rev > (had.rev || 0) ? r.opt : {}), q: opt.q }; for (const k of Object.keys(q)) had[k] = q[k]; this.store(true); } else this.store(true); this.applyOpt(); if (this.ui.root.querySelector('.home')) this.ui.home(); }
  /** note l'état de la mission en cours */
  keep() { const g = this.g; if (!g?.ready || (!this.playing && !g.paused) || g.over) return; const r = g.snapshot(); if (r && (r.ev.length || r.t > 20 || r.step > 1)) { this.save.run = r; this.store(); } }
  resume() { const r = this.save.run, i = MISSIONS.findIndex(m => m.id === r?.id); if (i < 0) { this.save.run = null; this.store(); this.ui.home(); return; } this.play(i, r); }
  full() { const d = document, e = d.documentElement, on = d.fullscreenElement || d.webkitFullscreenElement; try { const p = on ? (d.exitFullscreen || d.webkitExitFullscreen).call(d) : (e.requestFullscreen || e.webkitRequestFullscreen)?.call(e, { navigationUI: 'hide' }); p?.catch?.(() => this.ui.fullHelp()); if (!on && !(e.requestFullscreen || e.webkitRequestFullscreen)) this.ui.fullHelp(); } catch (x) { this.ui.fullHelp(); } }
  store(old) { if (!old) this.save.rev = Date.now(); this.cloud.push(this.save); try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch (e) { } }
  applyOpt() { const o = this.save.opt; this.snd.vol.master = o.vol; this.snd.vol.amb = o.amb; this.snd.setVol(); }
  resize() { clearTimeout(this.rz); this.rz = setTimeout(() => this.E.size(), 120); }
  async play(i, run) {
    const m = MISSIONS[i]; this.leave(); this.snd.init(); const pr = this.ui.loading(m); await new Promise(r => setTimeout(r, 60)); try { this.E.dyn = this.dyn0 || 1; this.E.setQuality(this.q()); const S = this.save; await this.g.load(m, run ? run.dif : m.tuto ? 0 : S.dif, run ? run.gun : m.tuto ? 'm110' : S.gun, run ? run.eq : m.tuto ? {} : { ...S.eq }, S.opt, pr, run); this.g.on.save = () => this.keep(); this.kt = 0; } catch (e) { console.error(e); this.dead('La mission n’a pas pu se charger. Vérifiez votre connexion puis rechargez la page.'); return; }
    this.snd.space(m.space); this.mi = i; this.g.paused = true; this.ui.ready(m, () => { this.snd.init(); this.snd.ambience(m.amb); this.ui.lock(); document.getElementById('ui').replaceChildren(); this.ui.playing(true); this.playing = true; this.g.paused = false; this.fa = null; if (!this.save.seen && !m.tuto) { this.save.seen = 1; this.store(); this.g.after(1, () => this.ui.toast(touch ? 'Glissez pour viser, touchez Lunette puis Mesure' : 'Clic droit : lunette. E : télémètre. Maj : souffle. Clic gauche : tir')); } });
  }
  pause() { const g = this.g; if (!this.playing || g.paused || g.over?.fin) return; this.keep(); g.paused = true; g.in.hold = g.in.duck = false; this.ui.playing(false); this.ui.unlock(); this.snd.siren(false); this.ui.pause(() => { document.getElementById('ui').replaceChildren(); this.ui.playing(true); this.ui.lock(); g.paused = false; this.lt = performance.now(); if (g.alert > 1 && g.m.map !== 'col') this.snd.siren(true); }, () => { this.leave(); this.ui.missions(); }, () => this.play(this.mi)); }
  finished(g, s) { this.ui.playing(false); this.save.run = null; if (!s.ok) this.store(); const S = this.save, id = g.m.id; if (s.ok) { const d = S.done[id]; S.money += d ? Math.round(s.pay * .5) : s.pay; if (d) s.pay = Math.round(s.pay * .5); if (!d || s.stars > d.stars) S.done[id] = { stars: s.stars, dif: S.dif }; this.store(); } this.snd.play(s.ok ? 'win' : 'lose', { v: .6 }); }
  leave() { this.playing = false; this.ui.playing(false); this.snd.stopAmb(); if (this.E.scene) this.g.dispose(); this.studio(null); }
  async studio(id, sup) {
    const E = this.E; if (!id) { if (this.st) { this.st.on = false; } return; } if (E.scene) this.g.dispose(); const mats = await materials(); if (!this.st) { const s = new THREE.Scene(), es = new THREE.Scene(), P = (w, h, x, y, z, c) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c, c, c * .97), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); }; es.background = new THREE.Color(.42, .41, .38); P(7, 2.2, 0, 5, 2, 9); P(1.4, 6, -5, 1, 3, 6); P(1.4, 6, 5, 1, -2, 4); P(9, .5, 0, 1.5, 5, 7); P(12, 12, 0, -5, 0, .25); const pm = new THREE.PMREMGenerator(E.r); s.environment = pm.fromScene(es, .02).texture; pm.dispose(); s.background = new THREE.Color(.62, .575, .47); const l = new THREE.DirectionalLight(0xfff2e2, 2.6); l.position.set(-2, 4, 3); s.add(l); this.st = { s, cam: new THREE.PerspectiveCamera(24, 1, .05, 30), a: .5 }; let px = null; addEventListener('pointermove', e => { if (this.st.on && e.buttons) this.st.a += e.movementX * .006; }); }
    const S = this.st; if (S.g) S.g.removeFromParent(); const M = makeGun(id, mats, sup); S.g = new THREE.Group(); M.g.position.x = -(M.muz - .42) / 2; M.g.position.y = .02; S.g.add(M.g); S.s.add(S.g); S.w = M.muz + .43; S.on = true; const u = E.post.u; u.expo.value = 1.0; u.bloom.value = .05; u.sat.value = 1; u.con.value = .2; u.lift.value.setRGB(0, 0, 0); u.gain.value.setRGB(1, 1, 1); u.fade.value = u.hurt.value = 0;
  }
  loop(t) {
    requestAnimationFrame(this.loop); const dt = Math.min(.1, (t - this.lt) / 1000); this.lt = t; if (this.g?.ready && this.playing) { this.g.update(dt); if (!this.g.paused) this.adapt(dt); this.kt = (this.kt || 0) + dt; if (this.kt > 10) { this.kt = 0; this.keep(); } }
    else if (this.st?.on) { const S = this.st, E = this.E, C = S.cam; if (!this.drag) S.a += dt * .12; S.g.rotation.y = Math.sin(S.a) * .55; S.g.rotation.x = .04; C.aspect = E.cam.aspect; const d = S.w / 2 / Math.tan(C.fov / 114.6) / Math.min(C.aspect, 1.9) * 1.12; const nar = C.aspect < 1; C.position.set(0, d * .16, d); C.lookAt(0, nar ? -.18 : -.16, 0); C.updateProjectionMatrix(); C.updateMatrixWorld(); E.r.setRenderTarget(E.post.main); E.r.clear(); E.r.render(S.s, C); E.post.render(C); }
  }
  /** résolution dynamique pour garder l'image fluide */
  adapt(dt) { if (this.g.kc) return; this.fa = this.fa === null || this.fa === undefined ? dt : this.fa * .97 + dt * .03; this.ft = (this.ft || 0) + dt; if (this.ft < 2.5) return; this.ft = 0; const E = this.E, d = E.dyn || 1; let n = d; if (this.fa > .0235 && d > .5) n = Math.max(.5, d - .12); else if (this.fa < .0125 && d < 1) n = Math.min(1, d + .06); if (n !== d) { E.dyn = this.dyn0 = n; E.size(); } if (n <= .5 && this.fa > .03 && this.save.opt.q < 0 && this.auto > 0) { this.auto--; this.save.autoQ = this.auto; this.store(); this.dyn0 = 1; } }
}
window.app = new App();
// version GitHub : installée sur l'écran d'accueil, rejouable hors ligne
if (location.hostname.endsWith('github.io') && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
