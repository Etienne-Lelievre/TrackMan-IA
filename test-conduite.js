// node test-conduite.js : dérapage, marche arrière, routes posées à plat sur l'herbe et marches trop hautes.
const S = require('./sim.js'), assert = require('assert');
const DROITE = [[0, -300, 0], [0, -100, 0], [0, 100, 0], [0, 300, 0]];
const lancer = (points, options, auto, conduire, depart) => { // une voiture seule, conduite par conduire(v)
  const p = S.creerPiste(points, 14, options.sauts, { ouvert: true, ...options }), m = new S.Monde(p, { ...S.AUTO, ...auto }, [{ ...S.cerveauNeuf(7, 8), humain: true }], { duree: 6 }), v = m.voitures[0];
  if (depart) depart(v, p, m); while (!m.fini && !v.mort) { m.pas(conduire(v, m)); if (m.suivi) m.suivi(v); } return { v, p, m };
};
// Dérapage : freiner une demi-seconde en tournant fait partir l'arrière peu à peu, puis l'angle se referme. Un freinage court, volant droit, trop lent ou hors de la route : rien.
const PLAINE = { sauts: true, elements: [] }, virage = (vitesse, volant, derapage, frein = 0.2, sol = 0) => {
  let max = 0, r = {}; const p = lancer([[0, -300, 0], [0, 0, 0], [0, 300, 0], [0, 600, 0]].map(q => [...q, sol, 0, 120]), PLAINE, { derapage }, (v, m) => { max = Math.max(max, Math.abs(v.glisse)); if (m.t >= 1 && !r.t) r = { t: m.t, v: v.v, cap: Math.abs(v.a + v.glisse) }; return [m.t < 1 ? volant : 0, m.t > 0.2 && m.t < 0.2 + frein ? -1 : 0.6]; }, v => { v.v = vitesse; });
  return { max, ...r, fin: p.v.glisse };
};
const frein = virage(50, 1, 1, 0.5), moyen = virage(50, 1, 1, 0.3), sans = virage(50, 1, 0, 0.5);
assert(frein.max > 0.3 && frein.max < 0.45, 'une demi-seconde de frein en tournant lance le dérapage'); assert(moyen.max > 0 && moyen.max < frein.max / 2, 'il monte peu à peu');
assert(frein.v < sans.v && frein.cap > sans.cap && frein.cap < sans.cap * 1.12, 'il coûte de la vitesse et ne tourne guère plus serré qu\'en adhérence, sinon les IA dérapent partout');
assert(Math.abs(frein.fin) < 0.01, 'volant relâché, elle se redresse');
for (const [r, quoi] of [[virage(58, 1, 1, 0), 'sans frein, même très vite'], [virage(58, 1, 1, 0.15), 'freinage court'], [virage(58, 0, 1, 0.5), 'tout droit'], [virage(22, 1, 1, 0.5), 'trop lente'], [virage(50, 1, 1, 0.5, 2), 'sur la terre'], [virage(50, 1, 0, 0.5, 3), 'sur la glace, curseur à 0'], [sans, 'curseur à 0']]) assert(!r.max, 'pas de dérapage : ' + quoi);
// Glace, à la vitesse de la vidéo d'Etienne (72 km/h) comme à 144 : le volant seul met la voiture de travers, elle continue sur son élan, et les gaz la font tourner. Volant droit, elle va tout droit.
const glace = (vitesse, gaz, conduire = t => t < 1 ? 1 : 0.2, sol = () => 3) => { const t = []; lancer(Array.from({ length: 31 }, (_, k) => [0, k * 30 - 300, 0, sol(k * 30 - 300), 0, 120]), PLAINE, {}, (v, m) => { t.push({ x: v.x, z: v.z, v: v.v, nez: v.a, cap: v.a + v.glisse, glisse: v.glisse }); return [conduire(m.t), gaz]; }, v => { v.v = vitesse; }); return t; };
for (const v of [20, 40]) {
  const roue = glace(v, 0), gaz = glace(v, 1), a = roue[50], b = roue[0]; // une seconde de volant
  assert(Math.abs(a.nez - b.nez) > 0.9 && Math.abs(a.cap - b.cap) < 0.25, `glace à ${v} m/s : le nez part, pas la voiture (${a.nez - b.nez}, ${a.cap - b.cap})`); assert(a.v > v * 0.8, 'elle garde son élan');
  assert(Math.abs(gaz[150].cap - b.cap) > 1.5 * Math.abs(roue[150].cap - b.cap), 'les gaz la font tourner'); assert(Math.max(...gaz.map(q => Math.abs(q.glisse))) <= 1.3, 'jamais en tête à queue');
  assert(glace(v, 1, () => 0).every(q => Math.abs(q.glisse) < 1e-9 && Math.abs(q.x) < 0.01), 'volant droit, tout droit');
}
// En quittant la glace de travers, elle se redresse sur la route sans à-coup
const sortie = glace(30, 0.5, t => t < 1.2 ? 1 : 0, z => z < 60 ? 3 : 0), loin = sortie[sortie.length - 1];
assert(sortie.some(q => Math.abs(q.glisse) > 0.9) && Math.abs(loin.glisse) < 0.01, 'redressée sur la route'); for (let k = 1; k < sortie.length; k++) assert(Math.abs(sortie[k].nez - sortie[k - 1].nez) < 0.08, 'le nez saute au pas ' + k);
// À plat : l'herbe est au niveau de la route la plus basse, et aucun creux ne descend dessous
for (const c of S.CIRCUITS) { const p = S.creerPiste(c.points, c.largeur, c.sauts, { ...c, trace: true }); assert.strictEqual(p.sol, Math.min(...c.points.map(q => q[2] || 0))); assert(Math.min(...p.base) === p.sol, c.nom + ' : la route devrait toucher l\'herbe'); }
// Marches : depuis l'herbe, elle vise une route à la hauteur h, posée à côté d'un bout de route au sol
const monter = (h, biais = Math.PI / 2) => { const r = lancer([[0, -400, 0], [0, -200, 0], [0, -120, h], [0, 0, h], [0, 200, h]], { sauts: true }, { derapage: 0 }, () => [0, 0.3], v => Object.assign(v, { herbe: true, x: -30, px: -30, z: 60, pz: 60, y: 0, py: 0, a: biais, v: 15 })); return r.v; };
assert(monter(0).x > 10 && monter(0.2).x > 10, 'une route au ras de l\'herbe se franchit');
for (const h of [0.5, 1, 2.5]) { const v = monter(h), w = monter(h, 0.5); assert(v.herbe && v.x < -8 && w.herbe && w.x < -8, `une route à ${h} m doit l'arrêter`); assert(w.z > 75, 'en biais, elle glisse le long du mur'); assert(v.z !== 60 && Number.isFinite(v.v), 'elle ne reste pas collée'); }
const pont = monter(4); assert(pont.herbe && pont.x > 10, 'sous un pont, elle passe');
// Marche arrière : à l'arrêt, garder le frein fait reculer, 60 km/h au plus ; l'accélérateur freine puis fait repartir. Le volant à droite emmène l'arrière à droite, et le nez ne se retourne jamais.
const avancer = (v, p, z, vitesse) => { v.z = v.pz = z; v.v = vitesse; v.idx = S.morceau(p, v); };
for (const sauts of [true, false]) for (const sol of [0, 2, 3]) {
  const t = [], r = lancer(DROITE.map(q => [...q, sol, 0, 120]), { sauts, elements: [] }, {}, (v, m) => { t.push({ v: v.v, z: v.z, a: v.a }); return [0, m.t < 4 ? -1 : 1]; }, (v, p) => avancer(v, p, 0, 10)), quoi = ` (sol ${sol}, sauts ${sauts})`;
  const arret = t.findIndex(q => q.v <= 0); assert(arret > 5 && t[arret].v === 0, 'elle s\'arrête avant de reculer' + quoi); const bas = Math.min(...t.map(q => q.v)); assert(bas < -3 && bas >= -60 / 3.6 - 1e-9, 'vitesse en reculant : ' + bas + quoi);
  assert(t[200].z < t[arret].z - 5, 'elle part en arrière' + quoi); assert(r.v.v > t[200].v + 5 && !r.v.mort, 'l\'accélérateur la ramène' + quoi); assert(t.every(q => Math.abs(q.a) < 1e-3), 'le nez garde son sens' + quoi);
}
{ let x, a; lancer(DROITE.map(q => [...q, 0, 0, 120]), PLAINE, {}, (v, m) => { if (m.t < 1.6) ({ x, a } = v); return [m.t < 1 ? 0 : 1, -1]; }, (v, p) => avancer(v, p, 0, 0)); assert(x < -0.3 && a > 0.2, `volant à droite, l'arrière part à droite (x ${x}, nez ${a})`); } // vue du ciel, la droite est vers les x négatifs
{ // le nez contre un mur, elle se dégage ; l'arrière contre un mur, elle s'arrête sans se retourner
  const mur = { sauts: true, elements: [{ t: 'mur', u: 1.6, e: 0, l: 40, a: 90 }] }; let z0 = 0;
  const r = lancer(DROITE.map(q => [...q, 0, 0, 60]), mur, {}, (v, m) => { if (m.t < 1.4) z0 = v.z; return [0, m.t < 1.4 ? 1 : -1]; }, (v, p) => { const q = p.murs[0]; avancer(v, p, (q.z + q.z2) / 2 - 15, 0); });
  assert(r.v.z < z0 - 10, `elle se dégage du mur en reculant (${z0} puis ${r.v.z})`);
  const d = []; const s = lancer(DROITE.map(q => [...q, 0, 0, 60]), mur, {}, v => { d.push(v.a); return [0, -1]; }, (v, p) => { const q = p.murs[0]; z0 = (q.z + q.z2) / 2; avancer(v, p, z0 + 15, 0); });
  assert(s.v.z > z0 && Math.abs(s.v.x) < 0.1 && s.v.v > -1, `le mur l'arrête (${s.v.x}, ${s.v.z})`); assert(d.every(a => Math.abs(a) < 0.01), 'le nez garde son sens contre le mur');
}
// Sol magnétique : il tourne au moins deux fois plus serré que la route, sans déraper ; il suit une grosse bosse à 324 km/h sans décoller ni dériver ; sur un mur à 90°, la voiture tient à l'arrêt.
{ const M = S.SOLS.findIndex(q => q && q.aimant), tourne = (sol, frein) => { let a = 0, g = 0; lancer([-300, 0, 300, 600].map(z => [0, z, 0, sol, 0, 120]), PLAINE, {}, (v, m) => { if (m.t < 1) a = Math.abs(v.a); g = Math.max(g, Math.abs(v.glisse)); return [1, frein && m.t > 0.3 && m.t < 0.8 ? -1 : 0.5]; }, v => { v.v = 50; }); return [a, g]; }, [route] = tourne(0), [colle] = tourne(M), [, glisse] = tourne(M, true);
  assert(colle > route * 2 && !glisse, `virage en 1 s : ${colle} rad, ${route} sur la route, dérapage ${glisse}`);
  const bosse = sol => { let air = 0; const r = lancer([[0, 0, 0], [0, 100, 0], [0, 200, 0], [0, 250, 12], [0, 310, 6], [0, 370, 6], [0, 600, 6], [0, 900, 6]].map(q => [...q, sol]), { ...PLAINE, doux: true }, { vitesseMax: 90 }, v => { air += v.vol; return [0, v.z < 600 ? 1 : -1]; }, (v, p) => avancer(v, p, 60, 90)); return { air, x: Math.abs(r.v.x) }; }, b = bosse(M); assert(bosse(0).air > 50 && !b.air && b.x < 1, `bosse : ${b.air} pas en l'air, ${b.x} m de côté`);
  const mur = lancer([-100, 0, 40, 200, 400].map((z, k) => [0, z, k > 1 ? 6 : 0, M, k > 1 ? 90 : 0]), { ...PLAINE, doux: true, bords: true }, {}, () => [0, 0], (v, p, m) => { const i = p.z.findIndex(z => z > 120); [v.x, v.y, v.z] = S.lieu(p, i, 0); Object.assign(v, { idx: i, v: 0 }); m.asseoir(v); }); assert(Math.abs(mur.v.nx) > 0.99 && !mur.v.vol && mur.v.y > 10, 'à l\'arrêt sur un mur magnétique'); }
console.log('OK');
