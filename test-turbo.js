// node test-turbo.js : en Turbo, une génération coupée en lots, sur une copie de la piste, donne exactement les mêmes résultats qu'en un seul calcul.
const S = require('./sim.js'), assert = require('assert');
let g = 7; const r = () => { g = g * 16807 % 2147483647; return g / 2147483647; }, LOTS = 7;
const TOUS = [...S.CIRCUITS, ...require('./circuits.js').tous(), ...require('./circuits-reels.js').tous()];
for (const c of TOUS) structuredClone(S.creerPiste(c.points, c.largeur, c.sauts, c)); // toute piste doit pouvoir partir chez un ouvrier
const mobile = TOUS.find(c => (c.elements || []).some(q => q.t === 'tourniquet' || q.t === 'mobile')); assert(mobile, 'un circuit avec un obstacle qui bouge');
for (const [c, tours] of [[S.CIRCUITS[0], 1], [S.CIRCUITS[6], 0], [mobile, 0]]) {
  const p = S.creerPiste(c.points, c.largeur, c.sauts, c), copie = structuredClone(p), o = { duree: S.dureeAuto(p, tours || 1), tours, zones: [{ x: p.x[30], z: p.z[30], r: 5, p: 10 }] };
  let pop = Array.from({ length: 60 }, () => S.cerveauNeuf(7, 8, r, !!c.sauts));
  for (let k = 0; k < 6; k++) {
    const l = S.essayer(p, S.AUTO, pop, o), m = []; for (let lot = 0; lot < LOTS; lot++) S.essayer(copie, S.AUTO, structuredClone(pop.filter((_, i) => i % LOTS === lot)), o).forEach((v, j) => { m[lot + j * LOTS] = v; });
    const nu = t => t.map(v => ({ ...v, cerveau: 0 })); assert.deepStrictEqual(nu(m), nu(l), c.nom); pop = S.evoluer(l.sort((a, b) => b.dist - a.dist).map(v => v.cerveau), 60, 0.35, r);
  }
}
console.log('OK');
