// node test-sim.js : vérifie que les IA partent de zéro et bouclent chaque circuit fourni.
const S = require('./sim.js'), assert = require('assert');
function hasard(g) { return () => { g |= 0; g = g + 0x6D2B79F5 | 0; let t = Math.imul(g ^ g >>> 15, 1 | g); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const GENS = +process.argv[2] || 40, POP = +process.argv[3] || 300, MUT = +process.argv[4] || 0.35, GRAINES = +process.argv[5] || 3, SEUL = process.argv[6], TOUCHES = process.argv[7] === 'touches'; // SEUL : numéro d'un seul circuit. TOUCHES : conduite tout ou rien
let echecs = 0;
// Rayon : au centre d'une ligne droite, 90 degrés à droite = demi-largeur.
const p0 = S.creerPiste(S.CIRCUITS[0].points, 14), a0 = Math.atan2(p0.dx[0], p0.dz[0]);
for (const s of [-1, 1]) assert(Math.abs(S.rayon(p0, p0.x[0], p0.z[0], a0 + s * Math.PI / 2) - 7) < 0.6);
const TOUS = [...S.CIRCUITS, ...require('./circuits.js').tous(), ...require('./circuits-reels.js').tous()];
for (const c of SEUL ? [TOUS[SEUL]] : TOUS) {
  const p = S.creerPiste(c.points, c.largeur, c.sauts, { ...c, annexes: c.libres && c.libres.map(F => require('./editeur.js').pisteLibre(F, c.largeur)) }); assert(!p.tropSerre, c.nom + ' : virage trop serré');
  for (let g = 1; g <= GRAINES; g++) {
    const r = hasard(g * 7919); let pop = Array.from({ length: POP }, () => ({ ...S.cerveauNeuf(7, 8, r, !!c.sauts), touches: TOUCHES })), premier = 0, suivi = [], t0 = Date.now(), pas = 0;
    for (let k = 1; k <= GENS; k++) {
      const m = new S.Monde(p, S.AUTO, pop, { duree: S.dureeAuto(p), tours: p.ouvert ? 1 : 0 });
      while (!m.fini) { m.pas(); pas++; }
      const cl = m.voitures.slice().sort((a, b) => b.dist - a.dist);
      if (!premier && cl[0].tours) premier = k;
      if ([1, 3, 5, 10, 20, 30, 40, 60].includes(k)) suivi.push(`g${k}:${(cl[0].dist / p.L).toFixed(2)}t/med${(cl[POP >> 1].dist / p.L).toFixed(2)}/${Math.min(...m.voitures.map(v => v.meilleurTour || 999)).toFixed(1)}s`);
      pop = S.evoluer(cl.map(v => v.cerveau), POP, MUT, r);
    }
    console.log(c.nom, Math.round(p.L) + 'm', 'graine', g, '1er tour gen', premier, suivi.join(' '), ((Date.now() - t0) / pas).toFixed(2) + 'ms/pas');
    if (!premier) echecs++;
  }
}
assert(!echecs, echecs + ' entraînement(s) sans un tour complet');
console.log('OK');
