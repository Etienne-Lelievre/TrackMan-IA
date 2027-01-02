// node test-circuits.js : chaque circuit tout fait, inventé ou vrai, se relit, se lit sans alerte et ne se croise jamais au même étage. L'apprentissage des IA dessus : test-sim.js.
const S = require('./sim.js'), Ed = require('./editeur.js'), C = require('./circuits.js'), V = require('./circuits-reels.js'), assert = require('assert');
const vrais = V.tous(), tous = [...C.tous(), ...vrais]; assert(C.tous().length >= 30 && vrais.length === 40); assert.strictEqual(new Set([...tous, ...S.CIRCUITS].map(c => c.nom)).size, tous.length + S.CIRCUITS.length, 'deux circuits ont le même nom');
for (const c of tous) {
  assert.deepStrictEqual(Ed.lirePoints(c.points), c.points, c.nom + ' : relecture des points'); assert.deepStrictEqual(Ed.lireElements(c.elements), c.elements, c.nom + ' : relecture des objets');
  const p = S.creerPiste(c.points, c.largeur, c.sauts, { ...c, trace: true }), m = Ed.verifier(p, c.elements, S.AUTO.vitesseMax * 3.6); assert.deepStrictEqual(m, [], c.nom); assert(c.elements.every(q => q.u >= 0 && q.u <= c.points.length)); assert(p.controles.length > 1, c.nom + ' : aucun checkpoint');
  assert(c.sauts || !p.trou.slice(p.debut, p.fin + 1).some(Boolean), c.nom + ' : un trou sans la règle des sauts');
  const loin = Math.round(50 / p.pas); for (let i = 0; i < p.n; i += 2) for (let j = i + loin; j < p.n; j += 2) if (!p.trou[i] && !p.trou[j] && (p.ouvert || p.n - j + i >= loin)) assert(Math.hypot(p.x[i] - p.x[j], p.z[i] - p.z[j]) > p.demi[i] + p.demi[j] + 2 || Math.abs(p.h[i] - p.h[j]) > 5, `${c.nom} : la route se croise au même étage`);
}
// Chaque sol a son groupe de circuits, et chacun roule vraiment sur ce sol. Une deuxième route va bien d'un séparateur à la réunion suivante : les IA avancent autant sur les deux chemins.
for (const [groupe, sol] of [['Sur la terre', 'Terre'], ['Sur la glace', 'Glace'], ['Dans la boue', 'Boue'], ["Dans l'herbe", 'Herbe'], ['Dans le sable', 'Sable'], ['Dans la neige', 'Neige'], ['Sur le plastique', 'Plastique'], ['Sur le bois', 'Bois'], ['Sur le sol magnétique', 'Magnétique']]) {
  const k = S.SOLS.findIndex(q => q && q.nom === sol); assert(C.GROUPES[groupe].length >= 5, groupe); for (const { complet: c } of C.GROUPES[groupe]) assert([c, ...(c.libres || [])].flatMap(F => F.points).some(q => q[3] === k), `${c.nom} : pas de ${sol}`);
}
for (const c of C.tous().filter(c => c.libres)) { assert.deepStrictEqual(Ed.lireLibres(c.libres), c.libres, c.nom + ' : relecture des deuxièmes routes'); const p = S.creerPiste(c.points, c.largeur, c.sauts, { ...c, annexes: c.libres.map(F => Ed.pisteLibre(F, c.largeur)) }); assert(p.annexes.every(q => q.suit), c.nom + ' : deuxième route pas reliée'); }
for (const c of vrais) { const p = S.creerPiste(c.points, c.largeur, false, { ...c, trace: true }); assert(Math.abs(p.L / 1000 - c.km) < 0.06, c.nom + ' : longueur'); assert(p.x.every(v => Math.abs(v) < Ed.LIMITE) && p.z.every(v => Math.abs(v) < Ed.LIMITE)); }
// Les circuits à vrille : lâchée tout droit au milieu de la route, la voiture sort par le côté, tourne en l'air (un tour, son inclinaison au départ et à l'arrivée comprise, ou un quart) et retombe sur ses roues, sur la route, quelle que soit sa vitesse. Un changement de la physique du vol casserait ces circuits.
for (const [nom, de, a] of [['Le tonneau', 220, 400], ['La bascule', 15, 90]]) for (const V of [45, 50, 55]) {
  const c = C.tous().find(c => c.nom === nom), p = S.creerPiste(c.points, c.largeur, true, c), m = new S.Monde(p, S.AUTO, [{ ...S.cerveauNeuf(7, 8, Math.random, true), humain: true }], { duree: 30 }), v = m.voitures[0], i = p.trou.indexOf(1, p.debut) - Math.round(110 / p.pas), [x, , z] = S.lieu(p, i, 0); let tourne = 0, vol = 0;
  Object.assign(v, { idx: i, v: V, a: Math.atan2(p.dx[i], p.dz[i]), x, px: x, z, pz: z }); m.asseoir(v);
  for (let k = 0; k < 500 && !v.mort && (!vol || v.vol); k++) { m.pas([0, 0.4]); if (v.vol && !v.roues) { vol++; tourne += v.vrille * S.DT * 57.3; } }
  assert(!v.mort && !v.herbe && tourne > de && tourne < a, `${nom} à ${V} m/s : ${Math.round(tourne)} degrés, ${v.mort ? 'perdue' : v.herbe ? 'dans l\'herbe' : 'sur la route'}`);
}
console.log('OK', tous.length, 'circuits');
