// node test-tours.js : le nombre de tours des IA. Une voiture qui a fini ses tours s'arrête, et arriver plus tôt rapporte plus.
const S = require('./sim.js'), assert = require('assert');
const R = 60, rond = Array.from({ length: 12 }, (_, i) => [R * Math.cos(i * Math.PI / 6), R * Math.sin(i * Math.PI / 6), 0]);
for (const sauts of [false, true]) {
  const p = S.creerPiste(rond, 14, sauts);
  const rouler = (options, vMax) => {
    const m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], options), v0 = m.voitures[0];
    while (!m.fini) { const i = (v0.idx + 4) % p.n, cap = Math.atan2(p.dx[i], p.dz[i]); m.pas([S.borne(S.ecart(p, v0.idx, v0.x, v0.z) * -0.05 - Math.sin(cap - v0.a) * 3, -1, 1), v0.v < vMax ? 1 : 0]); }
    return { m, v: v0, b: m.bilan(v0) };
  };
  const libre = rouler({ duree: 60 }, 15), un = rouler({ duree: 60, tours: 1 }, 15), trois = rouler({ duree: 90, tours: 3 }, 15), vite = rouler({ duree: 60, tours: 1 }, 18);
  assert(libre.v.tours >= 2 && !libre.v.arrivee && !libre.b.avance, 'sans limite, elle enchaîne les tours');
  assert.strictEqual(un.v.tours, 1); assert.strictEqual(un.v.numeroMeilleur, 1); assert(un.m.t < un.v.arrivee + 0.1, 'la génération finit à l\'arrivée');
  assert(trois.v.tours === 3 && trois.v.numeroMeilleur > 1, 'le tour lancé bat le tour départ arrêté');
  assert.strictEqual(un.b.temps, un.v.arrivee); assert(vite.v.arrivee < un.v.arrivee && vite.b.distance + vite.b.avance > un.b.distance + un.b.avance, 'plus tôt arrivée, plus de points');
}
const p = S.creerPiste(rond, 14); assert.strictEqual(S.dureeAuto(p), S.dureeAuto(p, 1)); assert(S.dureeAuto(p, 10) > S.dureeAuto(p, 1));

// Le tour record se rejoue à l'identique, et une voiture qui ne passe plus sous un checkpoint ne le finit pas : le site s'en sert pour vérifier le record au démarrage.
{ const c = S.cerveauNeuf(7, 8), piloter = cote => v => ({ volant: S.borne((cote - v.ecart) * 0.05 + v.virages[0] * 3, -1, 1), gaz: v.vitesse < 50 ? 1 : 0 }), q = S.creerPiste(rond, 14, true), o = { duree: 90, piloter: piloter(0) };
  const m = new S.Monde(q, S.AUTO, [c], o), v = m.voitures[0]; while (!m.fini) m.pas(); assert(v.numeroMeilleur, 'elle fait un tour');
  assert.strictEqual(S.rejouer(q, S.AUTO, c, v.numeroMeilleur, o), v.meilleurTour); assert.strictEqual(S.rejouer(q, S.AUTO, c, 2, { ...o, tours: 1 }), 0);
  assert.strictEqual(S.rejouer(q, S.AUTO, c, 1, { ...o, piloter: () => ({ volant: 0, gaz: 1 }) }), 0, 'tout droit, elle ne finit pas'); }
// En course, toutes partent du départ de l'entraînement, et une IA y fait exactement le même tour.
for (const sauts of [false, true]) {
  const q = S.creerPiste(rond, 14, sauts), c = S.cerveauNeuf(7, 8), seule = new S.Monde(q, S.AUTO, [c], { duree: 6 }), course = new S.Monde(q, S.AUTO, [{ angles: S.anglesVue(7), humain: true }, c, c], { course: true, tours: 1, duree: 6 }), lieu = v => [v.x, v.y, v.z, v.a];
  for (const v of course.voitures) assert.deepStrictEqual(lieu(v), lieu(seule.voitures[0]), 'même départ');
  while (!seule.fini) { seule.pas(); course.pas([1, 1]); } assert.deepStrictEqual(lieu(course.voitures[1]), lieu(seule.voitures[0]), 'la personne ne la gêne pas');
}
console.log('OK');
