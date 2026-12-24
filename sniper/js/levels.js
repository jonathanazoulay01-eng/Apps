// Ambiances et mise en scène des paysages.
const spr = (x, y, z, sl, n, r) => null;
export const VIS = {
  alpes: {
    sky: { img: 'jour', elev: 48, azim: 118, cover: .50, cloudH: 1700, cloudT: 1300, cirrus: .55, mie: 4.5e-6, drift: [2100, 900], sunI: 5.2 }, expo: 1.5, envI: 1.75, con: .22, sat: 1.0, gain: [1.05, 1, .93],
    fog: [.00009, .0022, 40, 1], ground: { bio: 0, layers: ['grass', 'rock_alp', 'gravel', 'snow', 'moor'], ds: .055, tint: [.98, 1.04, .92], gs: .33, forest: [.95, 760, 0], snowLine: 900, rockSlope: .70 },
    trees: { kinds: ['spruce', 'spruce2', 'aspen', 'bush'], n: 17000, at: (x, y, z, sl, n, r) => { if (sl < .66 || y > 640) return null; const q = r(); if (n + (sl < .9 ? .3 : 0) + (z < -420 ? .55 : 0) + (z > 380 ? .25 : 0) < .1 + q * .25) return q < .035 ? ['bush', .7 + r()] : q > .985 ? ['spruce2', .5 + r() * .5] : null; const as = Math.sin(x * .009) + Math.cos(z * .011 + 1); return q < .12 ? ['bush', .7 + r()] : as > .75 && q < .8 ? ['aspen', .75 + r() * .5] : [q < .55 ? 'spruce' : 'spruce2', .7 + r() * .65]; } },
    rocks: { tex: 'rock_alp', n: 700, max: 4.5, p: (sl, y, f, n) => .12 + .8 * (1 - sl) * 3 + f * .3 }, grass: { h: .42, d: 1, c0: [.07, .085, .022], c1: [.34, .35, .10] }, water: { amp: .16, deep: [.008, .028, .034], shallow: [.05, .09, .075] },
  },
  canyon: {
    sky: { img: 'desert', elev: 19, azim: 236, cover: .16, cloudH: 3200, cloudT: 900, cirrus: .9, mie: 9e-6, sunI: 5.4, tint: [1.02, 1, .97] }, expo: 1.35, envI: 1.45, con: .27, sat: .98, gain: [1.05, 1, .94],
    fog: [.00016, .0028, 20, 1.2], fogTint: [1.06, .98, .88], ground: { bio: 1, layers: ['scree', 'rock_red', 'gravel', 'sand', 'scree'], tint: [1, .92, .82], altTint: [1, .95, .86], gs: .62, as: .19, rs: .105, rockSlope: .78 },
    trees: { kinds: ['scrub', 'palm'], n: 2600, at: (x, y, z, sl, n, r, t) => { if (sl < .8) return null; const dp = Math.hypot(x, z + 330); if (dp < 190 && dp > 40 && r() < .10) return ['palm', .8 + r() * .4]; if (t.mk(x, z, 2) > .55 && r() < .8) return null; return r() < .25 + n * .4 ? ['scrub', .5 + r() * 1.1] : null; } },
    rocks: { tex: 'rock_red', n: 1100, max: 6, p: (sl, y, f, n) => .25 + .6 * (1 - sl) * 3 + (n > .2 ? .3 : 0) }, grass: { h: .28, d: .13, c0: [.10, .08, .035], c1: [.42, .33, .15], b: 5 }, heat: 1,
  },
  arctique: {
    sky: { img: 'froid', elev: 13, azim: 208, cover: .5, cloudH: 1300, cloudT: 1100, cirrus: .4, mie: 3e-6, sunCol: [3.3, 2.75, 2.25], drift: [500, 7000] }, expo: 1.4, envI: 1.5, con: .24, sat: .88, gain: [1.02, 1, .99],
    fog: [.00012, .0024, 70, 1], ground: { bio: 2, layers: ['snow', 'rock_dark', 'gravel', 'snow', 'snow'], gs: .16, as: .16, rs: .09, rockSlope: .76, snowLine: 300, forest: [.5, 210, 0], tint: [.95, .97, 1], altTint: [.95, .97, 1] }, snow: 1,
    trees: { kinds: ['spruce', 'spruce2'], n: 4200, at: (x, y, z, sl, n, r) => sl > .72 && y < 210 && n > .25 + r() * .3 ? [r() < .5 ? 'spruce' : 'spruce2', .4 + r() * .5] : null },
    rocks: { tex: 'rock_dark', n: 600, max: 5, p: (sl, y, f, n) => .12 + .9 * (1 - sl) * 3 }, weather: { type: 'snow', n: 9000, size: 1.1, fall: 1.5, box: 44, a: .75, col: [1.15, 1.15, 1.2] },
  },
  port: {
    sky: { elev: 34, azim: 28, night: 1, E: .10, sunCol: [.34, .44, .66], cover: .42, cloudH: 1600, cloudT: 1000, cirrus: .3, disk: 1.4, mie: 6e-6 }, expo: 5.2, envI: 1.5, con: .2, sat: .95, bloom: .16, lift: [.004, .008, .014],
    fog: [.00026, .006, 0, 1], fogTint: [1.3, 1.25, 1.2], ground: { bio: 3, layers: ['grass', 'rock_dark', 'asphalt', 'sand', 'dirt'], tint: [.9, .95, .8], gs: .33, altTint: [.6, .56, .5], as: .11, forest: [.8, 420, 0], snowLine: 9e4 }, wet: .75,
    trees: { kinds: ['oak', 'spruce2', 'bush'], n: 9000, at: (x, y, z, sl, n, r) => sl < .72 || y < 7 ? null : n > .12 + r() * .35 ? (r() < .5 ? ['oak', .7 + r() * .5] : ['spruce2', .7 + r() * .5]) : r() < .06 ? ['bush', .8 + r()] : null },
    rocks: { tex: 'rock_dark', n: 700, max: 4, p: (sl, y, f, n) => y < 6 && y > -1 ? .9 : .06 + (1 - sl) * 2 }, grass: { h: .45, d: .9, c0: [.025, .035, .014], c1: [.12, .15, .055] }, water: { amp: .5, deep: [.004, .010, .014], shallow: [.02, .035, .035], size: 24000, z: -10600 }, weather: { type: 'rain', n: 5200, fall: 15, box: 34, a: .28, size: .8, col: [2.4, 2.4, 2.6] },
  },
  col: {
    sky: { img: 'soir', elev: 10, azim: 250, cover: .5, cloudH: 2300, cloudT: 1200, cirrus: 1, mie: 5e-6, sunCol: [6.2, 3.5, 1.75], E: 26, drift: [9000, 3000] }, expo: 1.5, envI: 1.9, con: .24, sat: 1.0, bloom: .10, gain: [1.04, 1, .97],
    fog: [.00011, .0018, 60, 1.7], ground: { bio: 4, layers: ['grass', 'rock_alp', 'asphalt', 'snow', 'moor'], ds: .055, tint: [1.12, 1.02, .86], gs: .33, forest: [.8, 620, 0], snowLine: 860, rockSlope: .72 },
    trees: { kinds: ['spruce', 'aspen', 'bush', 'scrub'], n: 13000, at: (x, y, z, sl, n, r) => sl < .68 || y > 560 ? null : n > .22 + r() * .35 ? (n > .75 && r() < .5 ? ['aspen', .7 + r() * .5] : ['spruce', .65 + r() * .6]) : r() < .08 ? [r() < .5 ? 'bush' : 'scrub', .7 + r()] : null },
    rocks: { tex: 'rock_alp', n: 900, max: 6, p: (sl, y, f, n) => .12 + .9 * (1 - sl) * 3 }, grass: { h: .40, d: .85, c0: [.12, .095, .03], c1: [.60, .44, .16] },
  },
};
export const POSTS = { alpes: [[60, 372], [-165, 410], [300, 300]], canyon: [[20, 452], [-190, 470], [-400, 500], [-40, 114]], arctique: [[0, 448], [-230, 430], [210, 470]], port: [[30, 352], [-210, 338], [250, 350]], col: [[-14, 558], [-297, 538], [259, 593]] };
