// node test-effets.js : chaque sol a sa couleur de pneu, le fondu va d'une couleur à l'autre puis revient au noir, et la fumée ne sort qu'en dérapage.
const S = require('./sim.js'), F = require('./effets.js'), assert = require('assert');
for (const t of [F.PNEUS, F.POUSSIERE]) assert.strictEqual(t.length, S.SOLS.length, 'un sol sans réglage');
S.SOLS.forEach((s, i) => assert.strictEqual(!s, !F.PNEUS[i], 'couleur de pneu du sol ' + i)); for (const n of ['Terre', 'Sable']) assert(F.POUSSIERE[S.SOLS.findIndex(s => s && s.nom === n)], n + ' : pas de poussière');
// Une route en trois morceaux : route, glace, route. Le sol lu sous la voiture est bien celui du morceau.
const p = S.creerPiste(Array.from({ length: 14 }, (_, k) => [0, k * 30, 0, k === 4 || k === 5 ? 3 : 0]), 16, true, { ouvert: true, doux: true, sol: -1, elements: [] }), m = new S.Monde(p, S.AUTO, [{ angles: [0], humain: true }], { duree: 99 }), v = m.voitures[0], vus = [], glace = [0.03, 0.1, 0.18, 0.2]; v.v = 40;
let haut = 0; for (let k = 0; k < 400; k++) { m.pas([0, 0.3]); const s = F.solSous(v, p); if (vus[vus.length - 1] !== s) vus.push(s); const avant = v.sale ? v.sale[3] : 0; F.salir(v, s ? glace : null, S.DT); assert(Math.abs(v.sale[3] - avant) < 0.01, 'la couleur saute'); haut = Math.max(haut, v.sale[3]); }
assert.deepStrictEqual(vus.slice(0, 3), [0, 3, 0]); assert(haut > 0.13 && haut < 0.2, 'glace : ' + haut); assert(v.sale[3] < 0.002, 'les pneus redeviennent noirs : ' + v.sale[3]);
assert.strictEqual(F.solSous({ mou: 1, herbe: true, annexe: null, idx: 0 }, p), 5); assert.strictEqual(F.solSous({ mou: 0, herbe: true, annexe: { sols: [6] }, iAnnexe: 0 }, p), 6); assert.strictEqual(F.solSous({ mou: 0, herbe: true, annexe: null, idx: 0 }, p), 0);
const d = glisse => F.derape({ glisse, volant: 1, v: 50 }); assert.strictEqual(d(0), 0, 'volant à fond sans déraper : ni fumée ni trace'); assert.strictEqual(d(0.04), 0); assert(d(-0.2) > 0.5); assert.strictEqual(d(0.3), 1);
// Petits coups de volant à fond en ligne droite, comme une IA aux touches : rien. Un coup de frein en tournant : elle dérape.
const essai = f => { const m = new S.Monde(S.creerPiste(Array.from({ length: 14 }, (_, k) => [0, k * 30, 0]), 40, true, { ouvert: true, doux: true, sol: -1, elements: [] }), S.AUTO, [{ angles: [0], humain: true }], { duree: 99 }), v = m.voitures[0]; v.v = 40; let haut = 0; for (let k = 0; k < 75; k++) { m.pas(f(k)); haut = Math.max(haut, F.derape(v)); } assert(!v.mou && !v.mort, 'sortie de la route'); return haut; };
assert.strictEqual(essai(k => [(k + 5) % 20 < 10 ? 1 : -1, 1]), 0, 'fumée en ligne droite'); assert(essai(k => k < 20 ? [0, 1] : [1, -1]) > 0.5, 'pas de fumée en dérapage');
console.log('Fumée, traces et couleur des pneus : tout va bien.');
