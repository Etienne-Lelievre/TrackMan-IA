// node test-portes.js : l'arrivée et les checkpoints se valident sous l'arche, ni à côté, ni au-dessus, ni avant ou après.
const S = require('./sim.js'), assert = require('assert');
const passe = (dev, cote, haut) => { // une voiture lancée à travers le checkpoint, à `cote` m du milieu et `haut` m au-dessus de la route, mesurés le long de l'arche
  const p = S.creerPiste([-200, -100, 0, 100, 200].map(z => [0, z, 20, 0, dev]), 14, true, { ouvert: true, doux: true, elements: [{ t: 'cp', u: 2 }] }), m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], { duree: 9 }), v = m.voitures[0], c = p.controles[1], a = Math.atan(p.dev ? p.dev[c] : 0);
  const e = cote * Math.cos(a) + haut * Math.sin(a), y = p.h[c] - cote * Math.sin(a) + haut * Math.cos(a), x = p.x[c] - p.dz[c] * e, z = p.z[c] + p.dx[c] * e;
  Object.assign(v, { idx: c, vol: true, x: x + p.dx[c] / 2, z: z + p.dz[c] / 2, px: x - p.dx[c] / 2, pz: z - p.dz[c] / 2, y, py: y }); m.voler(v, c, Math.abs(e)); return v.etape === 1;
};
for (const dev of [0, 40, -40]) for (const s of [-1, 1]) {
  const bord = 7 / Math.cos(dev * Math.PI / 180) + S.PORTE.cote; // la face intérieure du poteau
  for (const [cote, haut, oui] of [[0, 0, true], [s * (bord - 0.1), 0, true], [s * (bord + 0.1), 0, false], [0, S.PORTE.haut - 0.7, true], [0, S.PORTE.haut + 0.1, false], [0, -1.5, false]])
    assert.strictEqual(passe(dev, cote, haut), oui, `dévers ${dev}, à ${cote.toFixed(1)} m du milieu et ${haut.toFixed(1)} m de haut`);
}

// Sans les sauts, en course : même après des sorties et des remises en piste devant un bloc, le tour compte sur la ligne (une voiture fait 1,2 m par calcul).
{ const c = S.CIRCUITS[11], p = S.creerPiste(c.points, c.largeur, c.sauts, c), m = new S.Monde(p, S.AUTO, Array.from({ length: 12 }, () => S.cerveauNeuf(7, 8)), { duree: 90, repeche: true, piloter: () => {
    const j = (v.idx + 11) % p.n, a = v.a - Math.atan2(p.x[j] - v.x, p.z[j] - v.z); return { volant: Math.atan2(Math.sin(a), Math.cos(a)) * (1 + v.id / 8), gaz: v.v > 24 + v.id ? 0 : 1 };
  } }), regarder = m.regarder, boucler = m.boucler; let v, tours = 0;
  m.regarder = function (q, s) { v = q; return regarder.call(this, q, s); };
  m.boucler = function (q, a) { const d = (q.x - p.x[0]) * p.dx[0] + (q.z - p.z[0]) * p.dz[0]; tours++; assert(Math.abs(d) < 2, `tour compté à ${d.toFixed(1)} m de la ligne`); return boucler.call(this, q, a); };
  while (!m.fini) m.pas(); assert(tours > 10 && m.voitures.some(q => q.sorties && q.tours)); }
console.log('OK');
