// node test-effets.js : chaque sol a sa couleur de pneu, le fondu va d'une couleur à l'autre puis revient au noir, et la fumée ne sort qu'en dérapage.
const S = require('./sim.js'), F = require('./effets.js'), assert = require('assert');
for (const t of [F.PNEUS, F.POUSSIERE]) assert.strictEqual(t.length, S.SOLS.length, 'un sol sans réglage');
S.SOLS.forEach((s, i) => assert.strictEqual(!s, !F.PNEUS[i], 'couleur de pneu du sol ' + i)); for (const n of ['Terre', 'Sable']) assert(F.POUSSIERE[S.SOLS.findIndex(s => s && s.nom === n)], n + ' : pas de poussière');
// Une route en trois morceaux : route, glace, route. Le sol lu sous la voiture est bien celui du morceau.
const p = S.creerPiste(Array.from({ length: 14 }, (_, k) => [0, k * 30, 0, k === 4 || k === 5 ? 3 : 0]), 16, true, { ouvert: true, doux: true, sol: -1, elements: [] }), m = new S.Monde(p, S.AUTO, [{ angles: [0], humain: true }], { duree: 99 }), v = m.voitures[0], vus = [], glace = [0.03, 0.1, 0.18, 0.2]; v.v = 40;
let haut = 0; for (let k = 0; k < 400; k++) { m.pas([0, 0.3]); const s = F.solSous(v, p); if (vus[vus.length - 1] !== s) vus.push(s); const avant = v.sale ? v.sale[3] : 0; F.salir(v, s ? glace : null, S.DT); assert(Math.abs(v.sale[3] - avant) < 0.01, 'la couleur saute'); haut = Math.max(haut, v.sale[3]); }
assert.deepStrictEqual(vus.slice(0, 3), [0, 3, 0]); assert(haut > 0.13 && haut < 0.2, 'glace : ' + haut); assert(v.sale[3] < 0.002, 'les pneus redeviennent noirs : ' + v.sale[3]);
assert.strictEqual(F.solSous({ mou: 1, herbe: true, annexe: null, idx: 0 }, p), 5); assert.strictEqual(F.solSous({ mou: 0, herbe: true, annexe: { sols: [6] }, iAnnexe: 0 }, p), 6); assert.strictEqual(F.solSous({ mou: 0, herbe: true, annexe: null, idx: 0 }, p), 0);
const d = (glisse, volant = 0, v = 40) => F.derape({ glisse, volant, v }, S.AUTO.adherence); assert.strictEqual(d(0.03), 0); assert(d(-0.2) > 0.5); assert.strictEqual(d(0.45), 1); assert.strictEqual(d(0, 0.1), 0, 'un virage que les pneus tiennent'); assert(d(0, -1) > 0.5, 'volant braqué à pleine vitesse'); assert.strictEqual(d(0, 1, 10), 0, 'braquer au pas ne marque pas la route');
console.log('Fumée, traces et couleur des pneus : tout va bien.');
