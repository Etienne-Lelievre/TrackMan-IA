// node test-herbe.js : l'herbe et les checkpoints, avec le mode sauts et raccourcis.
const S = require('./sim.js'), assert = require('assert');
const c = S.CIRCUITS[0], plat = c.points.map(q => [q[0], q[1], 0]);
const rouler = (sauts, viser, options = {}) => { // une voiture conduite tout droit d'une cible à la suivante
  const p = S.creerPiste(plat, c.largeur, sauts), m = new S.Monde(p, S.AUTO, [S.cerveauNeuf(7, 8, Math.random, true)], { duree: 60, ...options, piloter: () => {
    const v = m.voitures[0], b = viser[Math.min(etape, viser.length - 1)](p), e = v.a - Math.atan2(b[0] - v.x, b[1] - v.z), q = Math.atan2(Math.sin(e), Math.cos(e));
    if (Math.hypot(b[0] - v.x, b[1] - v.z) < 9) etape++; return { volant: q * 3, gaz: v.v > 14 ? 0 : 1 };
  } });
  let etape = 0, herbe = 0; while (!m.fini && !m.voitures[0].tours) { m.pas(); if (m.voitures[0].herbe) herbe++; } return { v: m.voitures[0], herbe, p, t: m.t };
};
const porte = k => p => [p.x[p.controles[k]], p.z[p.controles[k]]];
const coupe = rouler(true, [porte(1), porte(2), porte(0)]); // un triangle dans l'herbe
assert(coupe.herbe > 50 && coupe.v.tours === 1 && !coupe.v.mort, 'elle devrait boucler le tour par l\'herbe');
assert(coupe.v.raccourcis > 0 && coupe.v.coupe > 0);
const triche = rouler(true, [porte(2), porte(0)]); // checkpoint 1 oublié
assert(!triche.v.tours && triche.v.mort, 'sans le checkpoint 1, le tour ne compte pas');
const course = rouler(true, [porte(2), p => [p.bornes[0] - 400, 0]], { repeche: true, duree: 40 }); // perdue en course : remise au checkpoint
assert(!course.v.mort && course.v.sorties >= 0 && course.v.x > course.p.bornes[0] - 130);
const normal = rouler(false, [porte(1), porte(2), porte(0)]);
assert(normal.v.sorti && !normal.herbe, 'sans ce mode, l\'herbe élimine toujours');
// Une IA d'avant : deux entrées de plus, mêmes décisions
const a = S.cerveauNeuf(7, 8), b = S.ouvrirHerbe(a);
for (let k = 0; k < 50; k++) { const e = Float64Array.from({ length: 16 }, () => Math.random() * 2 - 1); assert.deepStrictEqual(Array.from(S.penser(a, e)).slice(0, 2), Array.from(S.penser(b, e)).slice(0, 2)); }
assert.strictEqual(S.ouvrirHerbe(b), b);
console.log('OK');
