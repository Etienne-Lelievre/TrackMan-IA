// node test-physique.js : le moteur physique. Aucune voiture ne passe dans le sol ni à travers une route, elles suivent la pente, basculent dans le vide et rebondissent sur les murs.
const S = require('./sim.js'), assert = require('assert');
const pres = (a, b, e, m) => assert(Math.abs(a - b) <= e, `${m} : ${a} au lieu de ${b}`);
const poser = (p, x, z, a, v, y = 0) => { // une voiture seule, sur l'herbe si y vaut 0
  const m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], { duree: 99 }), q = m.voitures[0]; Object.assign(q, { x, px: x, z, pz: z, a, pa: a, v, ux: Math.sin(a) * v, uz: Math.cos(a) * v, herbe: !y, y, py: y, vol: !!y }); return { m, v: q };
};
const LIGNE = (h, dev = 0) => [[0, -200, 0], [0, -100, h, 0, dev], [0, 0, h, 0, dev], [0, 100, h, 0, dev], [0, 200, h, 0, dev]], piste = (P, o) => S.creerPiste(P, 14, true, { ouvert: true, elements: [], doux: true, ...o });

// Au repos, sur chaque circuit et partout : les 4 roues touchent la route, et elle ne bouge pas toute seule.
for (const c of S.CIRCUITS) { const p = S.creerPiste(c.points, c.largeur, c.sauts, c), m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], { duree: 99 }), v = m.voitures[0];
  for (let i = 5; i < p.n - 25; i += 23) { if ([-3, -2, -1, 0, 1, 2, 3].some(k => p.trou[i + k])) continue; Object.assign(v, { idx: i, x: p.x[i], z: p.z[i], a: Math.atan2(p.dx[i], p.dz[i]), v: 0, mort: 0, bloque: 0 }); m.asseoir(v); for (let k = 0; k < 25; k++) m.pas([0, 0]); assert(!v.vol && v.roues >= 3 && Math.hypot(v.x - p.x[i], v.z - p.z[i]) < 0.3, `${c.nom}, morceau ${i} : elle devrait rester posée`); pres(v.y, S.hauteur(p, i, v.x, v.z), 0.15, c.nom + ', posée sur la route'); } }

// Dans tous les sens, sur des routes relevées, des sauts et dans l'herbe : les roues ne sont jamais sous la surface qu'elles viennent de quitter par le dessus.
let g = 11; const r = () => (g = g * 16807 % 2147483647) / 2147483647;
for (const n of [5, 8, 10]) { const c = S.CIRCUITS[n], p = S.creerPiste(c.points, c.largeur, c.sauts, c), m = new S.Monde(p, S.AUTO, Array.from({ length: 60 }, () => S.cerveauNeuf(7, 8, r, true)), { duree: 25, repeche: true }); let sous = 0, nb = 0;
  while (!m.fini) { m.pas(); for (const v of m.voitures) { assert(Number.isFinite(v.x + v.y + v.z + v.v + v.a + v.nx) && v.v < 130 && v.y > p.sol - 1.5, 'une voiture s\'échappe'); nb++; if (!v.vol && v.roues === 4 && Math.min(v.sol[0], v.sol[4], v.sol[8], v.sol[12]) < -0.06) sous++; } } assert(sous / nb < 0.002, `${c.nom} : roues enfoncées ${sous} fois sur ${nb}`); }

// Chute : elle atterrit sur le dessus d'un pont en venant du ciel, même très vite, et passe dessous en venant de l'herbe.
const pont = piste(LIGNE(8)); for (const h of [9, 20, 60]) { const { m, v } = poser(pont, 0, 20, 0, 20, h); for (let k = 0; k < 190; k++) m.pas([0, 0]); pres(v.y, 8, 0.1, 'atterrissage depuis ' + h + ' m'); }
{ const { m, v } = poser(pont, -20, 50, Math.PI / 2, 25); for (let k = 0; k < 70; k++) m.pas([0, 1]); assert(v.x > 15 && Math.abs(v.y) < 0.2, 'sous le pont, elle passe'); }

// Route relevée posée dans l'herbe : on y monte par le bas, et la caisse s'incline peu à peu avec elle.
const releve = piste(LIGNE(0, 40)); { const { m, v } = poser(releve, -16, 20, 0.5, 14); let pivot = 0; for (let k = 0; k < 110 && v.x < 2; k++) { const n = [v.nx, v.ny, v.nz]; m.pas([0, 1]); pivot = Math.max(pivot, Math.acos(Math.min(1, n[0] * v.nx + n[1] * v.ny + n[2] * v.nz))); }
  assert(!v.herbe && v.y > 3 && v.ny < 0.85, 'elle devrait monter sur la route relevée'); assert(pivot < 0.17, `elle s'incline d'un coup, de ${pivot * 57.3} degrés`); }

// Le long du bord, deux roues dans le vide : elle bascule et tombe. Bien sur la route, non.
for (const [e, tombe] of [[7.5, false], [9.2, true]]) { const { m, v } = poser(pont, -e, 0, 0, 10, 8); v.idx = 100; m.asseoir(v); for (let k = 0; k < 90; k++) m.pas([0, 0.1]); assert.strictEqual(v.y < 4, tombe, `à ${e} m du milieu`); }

// Piliers : ils arrêtent la voiture.
{ const q = S.piliers(pont, 0, pont.n).find(q => q[1] > 0), { m, v } = poser(pont, q[0], q[1] - 20, 0, 20); for (let k = 0; k < 100; k++) m.pas([0, 0]); assert(v.z < q[1] - 2.5 && v.v < 5, 'elle devrait buter contre le pilier'); }

// Turbos tournés : tout droit il lance, à contresens il freine, de travers il pousse du côté où il pointe.
{ const essai = a => { const { m, v } = poser(piste(LIGNE(0), { elements: [{ t: 'turbo', u: 2, e: 0, l: 8, ...(a && { a }) }] }), 0, -15, 0, 30); let vMax = 0; for (let k = 0; k < 50; k++) { m.pas([0, 0]); vMax = Math.max(vMax, v.v); } return { x: v.x, v: v.v, vMax }; };
  const droit = essai(0), contre = essai(180), d = essai(90), g = essai(-90), rien = essai(1); assert(droit.vMax > 39, 'lancée à ' + droit.vMax); pres(rien.vMax, droit.vMax, 0.5, 'presque droit'); assert(contre.v < 15, 'freinée à ' + contre.v); assert(Math.abs(droit.x) < 0.01); assert(d.x < -2 && g.x > 2, `poussée de côté : ${d.x}, ${g.x}`); pres(d.x, -g.x, 0.02, 'symétrique'); }
console.log('OK');
