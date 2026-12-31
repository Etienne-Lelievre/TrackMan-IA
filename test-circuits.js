// node test-circuits.js : chaque circuit tout fait se relit, se lit sans alerte et ne se croise jamais au même étage. L'apprentissage des IA dessus : test-sim.js.
const S = require('./sim.js'), Ed = require('./editeur.js'), C = require('./circuits.js'), assert = require('assert');
const tous = C.tous(); assert(tous.length >= 30); assert.strictEqual(new Set([...tous, ...S.CIRCUITS].map(c => c.nom)).size, tous.length + S.CIRCUITS.length, 'deux circuits ont le même nom');
for (const c of tous) {
  assert.deepStrictEqual(Ed.lirePoints(c.points), c.points, c.nom + ' : relecture des points'); assert.deepStrictEqual(Ed.lireElements(c.elements), c.elements, c.nom + ' : relecture des objets');
  const p = S.creerPiste(c.points, c.largeur, c.sauts, { ...c, trace: true }), m = Ed.verifier(p, c.elements, S.AUTO.vitesseMax * 3.6); assert.deepStrictEqual(m, [], c.nom); assert(c.elements.every(q => q.u >= 0 && q.u <= c.points.length)); assert(p.controles.length > 1, c.nom + ' : aucun checkpoint');
  assert(c.sauts || !p.trou.slice(p.debut, p.fin + 1).some(Boolean), c.nom + ' : un trou sans la règle des sauts');
  const loin = Math.round(50 / p.pas); for (let i = 0; i < p.n; i += 2) for (let j = i + loin; j < p.n; j += 2) if (!p.trou[i] && !p.trou[j] && (p.ouvert || p.n - j + i >= loin)) assert(Math.hypot(p.x[i] - p.x[j], p.z[i] - p.z[j]) > p.demi[i] + p.demi[j] + 2 || Math.abs(p.h[i] - p.h[j]) > 5, `${c.nom} : la route se croise au même étage`);
}
console.log('OK', tous.length, 'circuits');
