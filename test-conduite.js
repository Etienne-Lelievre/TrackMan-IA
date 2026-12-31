// node test-conduite.js : dérapage, routes posées à plat sur l'herbe et marches trop hautes.
const S = require('./sim.js'), assert = require('assert');
const DROITE = [[0, -300, 0], [0, -100, 0], [0, 100, 0], [0, 300, 0]];
const lancer = (points, options, auto, conduire, depart) => { // une voiture seule, conduite par conduire(v)
  const p = S.creerPiste(points, 14, options.sauts, { ouvert: true, ...options }), m = new S.Monde(p, { ...S.AUTO, ...auto }, [{ ...S.cerveauNeuf(7, 8), humain: true }], { duree: 6 }), v = m.voitures[0];
  if (depart) depart(v, p); while (!m.fini && !v.mort) { m.pas(conduire(v, m)); if (m.suivi) m.suivi(v); } return { v, p, m };
};
// Dérapage : trop vite et volant à fond, elle glisse, perd de la vitesse et élargit ; à petite allure ou volant doux, non.
const PLAINE = { sauts: true, elements: [] }, virage = (vitesse, volant, derapage, duree = 1) => {
  let max = 0, r = {}; const p = lancer([[0, -300, 0], [0, 0, 0], [0, 300, 0], [0, 600, 0]].map(q => [...q, 0, 0, 120]), PLAINE, { derapage }, (v, m) => { max = Math.max(max, Math.abs(v.glisse)); if (m.t >= duree && !r.t) r = { t: m.t, v: v.v, cap: Math.abs(v.a + v.glisse) }; return [m.t < duree ? volant : 0, 0]; }, v => { v.v = vitesse; });
  return { max, ...r, fin: p.v.glisse };
};
const vite = virage(55, 1, 1), sans = virage(55, 1, 0), doux = virage(55, 0.06, 1), lent = virage(15, 1, 1);
assert(vite.max > 0.4, 'à 200 km/h, volant à fond, elle devrait déraper'); assert(vite.v < sans.v - 3 && vite.cap < sans.cap, 'déraper fait perdre de la vitesse et élargit');
assert(Math.abs(vite.fin) < 0.01, 'volant relâché, elle se redresse'); assert(!sans.max && !doux.max && !lent.max, 'pas de dérapage sans excès');
// À plat : l'herbe est au niveau de la route la plus basse, et aucun creux ne descend dessous
for (const c of S.CIRCUITS) { const p = S.creerPiste(c.points, c.largeur, c.sauts, { ...c, trace: true }); assert.strictEqual(p.sol, Math.min(...c.points.map(q => q[2] || 0))); assert(Math.min(...p.base) === p.sol, c.nom + ' : la route devrait toucher l\'herbe'); }
// Marches : depuis l'herbe, elle vise une route à la hauteur h, posée à côté d'un bout de route au sol
const monter = (h, biais = Math.PI / 2) => { const r = lancer([[0, -400, 0], [0, -200, 0], [0, -120, h], [0, 0, h], [0, 200, h]], { sauts: true }, { derapage: 0 }, () => [0, 0.3], v => Object.assign(v, { herbe: true, x: -30, px: -30, z: 60, pz: 60, y: 0, py: 0, a: biais, v: 15 })); return r.v; };
assert(monter(0).x > 10 && monter(0.2).x > 10, 'une route au ras de l\'herbe se franchit');
for (const h of [0.5, 1, 2.5]) { const v = monter(h), w = monter(h, 0.5); assert(v.herbe && v.x < -8 && w.herbe && w.x < -8, `une route à ${h} m doit l'arrêter`); assert(w.z > 75, 'en biais, elle glisse le long du mur'); assert(v.z !== 60 && Number.isFinite(v.v), 'elle ne reste pas collée'); }
const pont = monter(4); assert(pont.herbe && pont.x > 10, 'sous un pont, elle passe');
console.log('OK');
