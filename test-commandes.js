// node test-commandes.js : aux touches tout est à fond ou relâché, au volant rien ne change, et les enfants gardent les commandes de leurs parents.
const S = require('./sim.js'), assert = require('assert');
const p = S.creerPiste(S.CIRCUITS[0].points, S.CIRCUITS[0].largeur), base = S.cerveauNeuf(7, 8);
const essai = (touches, piloter, humain) => { const m = new S.Monde(p, S.AUTO, [{ ...base, touches, humain }], { duree: 1, piloter }), vus = new Set(); while (!m.fini) { m.pas([0.5, 0.2]); const v = m.voitures[0]; vus.add(v.vVolant).add(v.vGaz); assert(Math.abs(v.volant) <= 1); } return vus; };
let k = 0; const varie = () => { k++; return { volant: Math.sin(k), gaz: Math.cos(k * 0.7) }; };
assert.deepStrictEqual([...essai(true, varie)].sort(), [-1, 0, 1], 'aux touches, seulement -1, 0 et 1');
assert(essai(false, varie).size > 20, 'au volant, toutes les valeurs');
assert.deepStrictEqual([...essai(true, null, true)].sort(), [0, 1]); // la personne aussi : 0,5 devient 1, 0,2 devient 0
assert.deepStrictEqual([...essai(false, null, true)].sort(), [0.2, 0.5]);
assert(S.evoluer([{ ...base, touches: true }], 20, 0.35).every(c => c.touches) && S.ouvrirHerbe({ ...base, touches: true }).touches);
console.log('OK');
