// Tutoriel guidé : une action à la fois. Chaque étape attend que le geste soit réellement fait.
import { THREE } from './fx.js';
const V3 = THREE.Vector3, ALL = ['sc', 'z1', 'z0', 'rg', 'br', 'fire', 'dk', 'rd'];

export function tutorial(g, touch) {
  const ui = g.ui, P = [[150, .16], [300, -.12], [480, .05]].map(([d, az], i) => { g.gong(g.spotNear(d, az), i, [.62, .8, 1][i]); return g.gongs[i]; });
  const T = (a, b) => touch ? a : b, v = new V3();
  /** écart angulaire entre la visée et la cible, en radians */
  const off = k => v.copy(k.c).sub(g.eye).normalize().distanceTo(g.fwd()), D = k => k.c.distanceTo(g.eye), on = k => off(k) < k.r / D(k) * 1.05, ranged = k => g.range > 0 && Math.abs(g.range - D(k)) < D(k) * .05;
  let i = -1, st = null, held = 0, t = 0, done = 0, over = false; g.noFire = true; g.noAid = true; g.gongs.forEach(k => k.off = true);
  const known = new Set(), aimTxt = T('Glissez doucement pour poser la croix sur la plaque blanche.', 'Bougez doucement la souris pour poser la croix sur la plaque blanche.');
  /** conseil adapté à ce que la personne est en train de faire */
  const coach = k => {
    if (!g.scoped && !g.want) return off(k) > .07 ? [T('Glissez un doigt sur l’écran et suivez la flèche rouge.', 'Bougez la souris et suivez la flèche rouge.'), ''] : [T('La cible est devant vous. Touchez « Lunette ».', 'La cible est devant vous. Clic droit pour ouvrir la lunette.'), 'sc'];
    if (off(k) > .06) return [T('La cible est loin de la croix. Touchez « Quitter », puis suivez la flèche.', 'La cible est loin de la croix. Clic droit pour quitter la lunette, puis suivez la flèche.'), 'sc'];
    if (!on(k)) return [aimTxt, '']; if (!ranged(k)) return [T('La croix est dessus. Touchez « Mesure ».', 'La croix est dessus. Appuyez sur E pour mesurer.'), 'rg'];
    return [T('Distance réglée. Gardez « Souffle » appuyé et touchez « Feu ».', 'Distance réglée. Gardez Maj enfoncée et cliquez pour tirer.'), 'fire'];
  };
  const S = [
    { h: 'Regardez autour de vous', x: T('Glissez un doigt n’importe où sur l’écran. Suivez la flèche rouge jusqu’à la plaque blanche.', 'Bougez la souris. Suivez la flèche rouge jusqu’à la plaque blanche.'), k: 0, ok: () => !g.scoped && off(P[0]) < .07, hold: .35 },
    { h: 'Ouvrez la lunette', x: T('Touchez « Lunette », en bas à droite. Le même bouton sert à la quitter.', 'Faites un clic droit. Un second clic droit la referme.'), k: 0, b: ['sc'], hl: 'sc', ok: () => g.scoped, hold: .3 },
    { h: 'Placez la croix sur la cible', x: T('Glissez doucement : dans la lunette, chaque geste compte. Le point rouge doit rester sur la plaque.', 'Bougez doucement la souris. Le point rouge doit rester sur la plaque.'), k: 0, ok: () => g.scoped && on(P[0]), hold: .8, bar: 1 },
    { h: 'Grossissez l’image', x: T('Touchez « + » pour voir la cible de plus près. « − » fait l’inverse.', 'Tournez la molette vers l’avant pour voir la cible de plus près.'), k: 0, b: ['z1', 'z0'], hl: 'z1', in: () => { g.zi = Math.min(g.zi, 1); st.z = g.zi; }, ok: () => g.zi > st.z, hold: .5 },
    { h: 'Mesurez la distance', x: T('Une balle tombe en chemin. Gardez la croix sur la plaque et touchez « Mesure » : la lunette se règle toute seule.', 'Une balle tombe en chemin. Gardez la croix sur la plaque et appuyez sur E : la lunette se règle toute seule.'), k: 0, b: ['rg'], hl: 'rg', in: () => { g.range = 0; g.sol = null; }, ok: () => ranged(P[0]), hold: .3, tip: () => g.range && !ranged(P[0]) ? `Vous avez mesuré le décor, à ${Math.round(g.range)} m. Remettez la croix sur la plaque et recommencez.` : '' },
    { h: 'Retenez votre souffle', x: T('L’image flotte quand vous respirez. Gardez le doigt appuyé sur « Souffle », à gauche.', 'L’image flotte quand vous respirez. Gardez la touche Maj enfoncée.'), k: 0, b: ['br'], hl: 'br', ok: () => g.holding, hold: 1.4, bar: 1 },
    { h: 'Tirez', x: '', k: 0, b: ['fire'], hl: 'fire', in: () => { g.noFire = false; }, coach: 1, ok: () => P[0].n > 0 },
    { h: 'Seconde cible, plus loin', x: '', k: 1, in: () => { g.noAid = false; }, coach: 1, ok: () => P[1].n > 0 },
    { h: 'Mettez-vous à l’abri', x: T('On vous tire dessus ! Touchez « Abri » pour vous baisser derrière les sacs.', 'On vous tire dessus ! Gardez la barre d’espace enfoncée pour vous baisser.'), b: ['dk'], hl: 'dk', in: () => { g.want = false; g.noFire = true; g.snd.incoming(300, .5, 1); }, ok: () => g.duck > .85, hold: .8 },
    { h: 'Relevez-vous', x: T('Touchez encore « Abri ». Couché, vous êtes protégé mais vous ne pouvez pas tirer.', 'Relâchez la barre d’espace. Couché, vous êtes protégé mais vous ne pouvez pas tirer.'), hl: 'dk', ok: () => g.duck < .15, hold: .2 },
    { h: 'Rechargez', x: T('Il vous reste 3 balles. Touchez « Charger ».', 'Il vous reste 3 balles. Appuyez sur R.'), b: ['rd'], hl: 'rd', in: () => { g.ammo = 3; }, ok: () => g.reloading > 0 || g.ammo > 3, hold: .1 },
    { h: 'Dernière cible, à vous de jouer', x: 'Trouvez-la, mesurez, retenez votre souffle, tirez.', k: 2, in: () => { g.noFire = false; }, coach: 14, ok: () => P[2].n > 0 },
  ];
  // reprise : on rend les boutons déjà appris et on repart au début de l'étape
  g.on.step = n => { for (; i < n - 2;) { i++; for (const b of S[i].b || []) known.add(b); if (S[i].k !== undefined && S[i].coach) P[S[i].k].n = 1; } if (n > 6) g.noFire = false; if (n > 7) g.noAid = false; g.step = n - 1; };
  const next = () => {
    i++; g.step = i + 1; if (i) g.on.save?.(); held = t = 0; done = 0; st = S[i]; if (!st) { over = true; g.guide = null; ui.coach(null); g.doneObj('t'); g.say('Instructeur', 'Parfait. Vous savez tout ce qu’il faut pour partir en mission.'); g.win(2.5); return; }
    for (const b of st.b || []) known.add(b); g.gongs.forEach(k => k.off = k !== P[st.k]); g.guide = st.k === undefined ? null : P[st.k]; st.in?.();
  };
  g.obj('t', 'Suivre les étapes'); g.skipStep = () => { if (st && !done) { known.forEach(() => 0); if (st.k !== undefined && st.coach) P[st.k].n = 1; done = .01; } };
  g.on.miss = p => { const k = g.guide; if (!k || !st?.coach) return; const q = v.copy(k.c).sub(g.eye).normalize().clone(), f = p.clone().sub(g.eye).normalize(), r = new V3(-q.z, 0, q.x).normalize(), dy = f.y - q.y, dx = f.dot(r), a = []; if (Math.abs(dy) > k.r / D(k) * .8) a.push(dy > 0 ? 'trop haut' : 'trop bas'); if (Math.abs(dx) > k.r / D(k) * .8) a.push(dx > 0 ? 'trop à droite' : 'trop à gauche'); ui.toast(`Manqué${a.length ? ', ' + a.join(' et ') : ' de peu'}. ${ranged(k) ? 'Retenez votre souffle et recommencez.' : 'Mesurez d’abord la distance.'}`); };
  g.tick = dt => {
    if (over) return; if (!st) { if (g.t > .8) next(); return; } t += dt; if (g.ammo < 2 && !g.reloading) g.ammo = g.gun.mag;
    if (done) { done += dt; if (done > 1) { next(); return; } }
    else if (st.ok()) { held += dt; if (held >= (st.hold || 0)) { done = .01; g.snd.play('ok', { v: .5 }); } } else held = Math.max(0, held - dt * 2);
    let x = st.x, hl = st.hl; if (st.coach && (st.coach === 1 || t > st.coach)) [x, hl] = coach(P[st.k]); const tip = st.tip?.(); if (tip) x = tip;
    // hors de la lunette, on ne peut ni mesurer ni retenir son souffle : on y ramène d'abord
    if (!st.coach && i > 1 && i < 6 && !g.scoped && !done) [x, hl] = [T('Rouvrez la lunette avec le bouton « Lunette ».', 'Rouvrez la lunette avec un clic droit.'), 'sc'];
    ui.coach({ n: i + 1, of: S.length, h: done ? 'Bien joué' : st.h, x: done ? '' : x, hl: done ? '' : hl, known, ok: !!done, bar: st.bar && !done ? Math.min(1, held / st.hold) : 0, skip: t > 25 && !done });
  };
}
