// node test-zones.js : une zone peinte sur une route ne compte que sur cet étage, pas sur ceux du dessus ou du dessous.
const S = require('./sim.js'), assert = require('assert');
const c = S.CIRCUITS.find(q => q.nom.includes('Deep Dip')), p = S.creerPiste(c.points, c.largeur, c.sauts);
let essais = 0;
for (let a = 0; a < p.n; a += 2) for (let b = a + 30; b < p.n; b += 2) { // deux étages l'un sur l'autre
  if (Math.min(b - a, p.n - b + a) < 30 || Math.hypot(p.x[a] - p.x[b], p.z[a] - p.z[b]) > 6 || Math.abs(p.h[a] - p.h[b]) < 4) continue;
  const x = (p.x[a] + p.x[b]) / 2, z = (p.z[a] + p.z[b]) / 2;
  for (const [i, autre] of [[a, b], [b, a]]) {
    const parts = S.rangerZones(p, [{ x, z, y: +p.h[i].toFixed(1), r: 2.5, p: 30 }]); essais++;
    assert(parts[i] && !parts[autre], `zone peinte à ${p.h[i].toFixed(1)} m, comptée à ${p.h[autre].toFixed(1)} m`);
  }
}
assert(essais > 4, 'pas assez d\'étages superposés : ' + essais);
// Une zone d'avant, sans hauteur, reste sur la route la plus proche ; une route relevée après coup garde sa zone.
assert(S.rangerZones(p, [{ x: p.x[40], z: p.z[40], r: 2.5, p: 30 }])[40]);
const rond = h => S.creerPiste([[0, 0, h], [100, 0, h], [100, 100, h], [0, 100, 0]], 14, false), q = rond(0), r = rond(12);
assert(S.rangerZones(r, [{ x: r.x[r.place(1)], z: r.z[r.place(1)], y: q.h[q.place(1)], r: 2.5, p: 30 }])[r.place(1)]);
console.log('OK', essais, 'essais');
