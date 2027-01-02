// node test-voitures.js : toutes les voitures, entières, allégées et vues de dedans, sont posées au sol, à la bonne taille, légères, et leurs quatre roues peuvent tourner.
const assert = require('assert'), THREE = global.THREE = require('./three.min.js'); global.window = global; require('./voitures.js');
for (const nom of Voitures.noms) {
  const nb = g => g.index.count / 3, total = d => nb(d.peinture) + nb(d.sombre), [entiere, allegee, dedans] = [[false, false], [true, false], [false, true]].map(o => Voitures.construire(nom, ...o));
  assert(total(entiere) < 1600, nom + ' : trop de triangles pour une foule'); assert(total(allegee) < total(entiere) * 0.7, nom + ' : la version allégée ne l\'est pas assez'); assert(nb(dedans.sombre) < nb(entiere.sombre), nom + ' : rien n\'est retiré devant les yeux du pilote');
  for (const d of [entiere, allegee, dedans]) {
    const b = new THREE.Box3(), roues = new Set();
    for (const g of [d.peinture, d.sombre]) { for (const [k, a] of Object.entries(g.attributes)) assert(a.array.every(Number.isFinite), `${nom} : ${k} n'est pas un nombre`); g.computeBoundingBox(); b.union(g.boundingBox); const N = g.attributes.normal; for (let i = 0; i < N.count; i++) assert(Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1) < 1e-3, nom + ' : une facette sans lumière'); }
    assert(Math.abs(b.min.y) < 1e-6, nom + ' : pas posée au sol'); assert(b.max.z < 2.85 && b.min.z > -2.7 && b.max.x < 1.25 && Math.abs(b.max.x + b.min.x) < 1e-6, nom + ' : plus grande que la voiture de sim.js, ou pas symétrique');
    const { pneu, pivot, jante } = d.sombre.attributes; for (let i = 0; i < pneu.count; i++) if (pneu.getX(i)) { roues.add(pivot.getX(i).toFixed(2) + '/' + pivot.getY(i).toFixed(2)); assert(pivot.getZ(i) > 0.3 && Math.hypot(jante.getX(i), jante.getY(i)) < 1.001, nom + ' : roue mal centrée'); }
    assert.strictEqual(roues.size, 4, nom + ' : quatre roues'); assert.strictEqual(d.jante.length, 4);
  }
}
console.log('Les voitures : tout va bien.');
