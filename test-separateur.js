// node test-separateur.js : routes creuses, séparateurs (une route qui en devient deux) et réunions.
const S = require('./sim.js'), Ed = require('./editeur.js'), assert = require('assert');
const pres = (a, b, e, quoi) => assert(Math.abs(a - b) <= e, `${quoi} : ${a} au lieu de ${b}`);
const droite = (n, pas = 40, f = q => q) => Array.from({ length: n }, (_, k) => f([0, k * pas, 0, 0, 0, 0]));
const LIGNES = n => [{ t: 'depart', u: 0, e: 0, l: 0 }, { t: 'arrivee', u: n, e: 0, l: 0 }], O = { ouvert: true, doux: true, bords: true, pose: true };
// Un pilote qui suit la ligne de cap(v) : là où la voiture doit viser, 12 m devant elle
function rouler(p, viser, { pas = 1500, vitesse = 35, place } = {}) {
  const c = { ...S.cerveauNeuf(7, 8, () => 0.5, true) }; let v; const m = new S.Monde(p, S.AUTO, [c], { duree: 60, piloter: () => { const [x, z] = viser(v), a = Math.atan2(x - v.x, z - v.z) - v.a; return { volant: -Math.atan2(Math.sin(a), Math.cos(a)) * 3, gaz: v.v < vitesse ? 1 : 0 }; } });
  v = m.voitures[0]; if (place) place(v, m); const suivi = []; for (let t = 0; t < pas && !m.fini && !v.arrivee && !v.mort; t++) { m.pas(); suivi.push({ x: v.x, y: v.y, z: v.z, annexe: v.herbe && v.annexe, herbe: v.herbe && !v.annexe, vol: v.vol }); } return { v, suivi };
}

/* Routes creuses */
{
  const P = droite(8, 40, q => Ed.avecGenre(q, [0, -3])), p = S.creerPiste(P, 14, true, { ...O, elements: LIGNES(7) }), i = p.place(3);
  pres(S.lieu(p, i, 0)[1], 0, 1e-9, 'le milieu garde sa hauteur'); pres(S.lieu(p, i, 7)[1], 3, 1e-9, 'le bord monte'); pres(S.lieu(p, i, -8)[1], 3, 1e-9, 'la bordure aussi');
  for (const e of [-8, -7, -3.5, 0, 2, 6.9, 7.1, 8]) { const [x, y, z] = S.lieu(p, i, e); pres(S.hauteur(p, i, x, z), y, 1e-6, 'on roule sur la surface dessinée, à ' + e + ' m'); }
  assert.deepEqual(Ed.lirePoints([...P].map(q => [...q.slice(0, 7), -99])).map(q => q[7]), P.map(() => -Ed.CREUX)); // relu, et borné
  assert.deepEqual(Ed.inverser(P, [], true).points.map(q => q[7]), P.map(() => -3));
  const { v, suivi } = rouler(p, v => [v.z > 60 && v.z < 160 ? -5 : 0, v.z + 12]); assert(v.arrivee, 'elle finit'); assert(Math.max(...suivi.map(q => q.y)) > 1, 'elle monte sur le côté'); assert(!suivi.some(q => q.vol && q.z > 20 || q.herbe));
  for (const q of suivi.filter(q => q.z > 5)) assert(q.y > S.hauteur(p, p.place(q.z / 40), q.x, q.z) - 0.15, 'elle ne passe pas à travers');
  const t = rouler(p, () => [0, 140], { pas: 250, place: (v, m) => { Object.assign(v, { x: 30, px: 30, z: 140, pz: 140, a: -Math.PI / 2, pa: -Math.PI / 2, herbe: true, y: 0, py: 0, idx: i }); } }); assert(Math.min(...t.suivi.map(q => q.x)) > 7, 'depuis l\'herbe, son bord haut l\'arrête');
  const b = S.creerPiste(droite(8, 40, q => Ed.avecGenre(q, [1, -3])), 14, true, { ...O, elements: LIGNES(7) }), m = b.murs.find(q => q.z > 100); pres(m.y, 3, 1e-9, 'les barrières sont posées sur le bord haut');
}
/* Séparateur, 2e route et réunion */
const reunir = (p, largeur = 14) => { const A = Ed.amorces(p), a = A.find(q => q.sens > 0), b = A.find(q => q.sens < 0), F = Ed.amorcer(a, largeur), J = Ed.joindre(F.points, [], 1, a.cap, b, largeur); assert(J); return { points: J.points, c0: a.cap, c1: b.cap + Math.PI }; };
const DEUX = (e = 26) => [...LIGNES(12), { t: 'branche', u: 4, e, l: 70 }, { t: 'branche', u: 8, e, l: 70, inv: true }];
for (const genre of [[0, 0], [1, 0], [0, 1.2], [1, -2]]) for (const e of [26, -30]) {
  const P = droite(13, 40, q => Ed.avecGenre(q, genre)), o = { ...O, elements: DEUX(e) }; let p = S.creerPiste(P, 14, false, o); assert.equal(p.branches.length, 2); assert(p.sauts, 'on peut passer d\'une route à l\'autre');
  const F = reunir(p); p = S.creerPiste(P, 14, true, { ...o, annexes: [Ed.pisteLibre(F, 14)] }); assert(p.annexes.every(q => q.suit), 'les trois morceaux font un deuxième chemin');
  const b = p.branches[0]; pres(b.z[b.depart], 90, 1.5, 'elle part 70 m avant'); pres(-b.x[b.arrivee], e, 0.1, 'elle finit à côté'); pres(b.h[b.arrivee], 0, 1e-9, 'à plat');
  const ligne = v => { for (const q of p.annexes) for (let j = q.depart; j <= q.arrivee; j++) if (Math.abs(q.z[j] - v.z - 12) < 1.1) return [q.x[j], q.z[j]]; return [0, v.z + 12]; };
  const A = rouler(p, v => [0, v.z + 12]), B = rouler(p, ligne); assert(A.v.arrivee && B.v.arrivee, `les deux chemins mènent à l'arrivée (${genre}, ${e})`); assert(!A.suivi.some(q => q.annexe || q.herbe)); assert(B.suivi.some(q => q.annexe && q.annexe.suit) && !B.suivi.some(q => q.herbe)); assert.equal(B.v.raccourcis, 0); pres(A.v.arrivee, B.v.arrivee, 1, 'aussi vite l\'un que l\'autre');
  const mi = rouler(p, ligne, { pas: 500 }); pres(mi.v.dist, mi.v.z, 12, 'sur la 2e route, elle avance autant que sur la 1re');
}
{ // une boucle : le checkpoint d'office n'est jamais là où il y a deux chemins
  const P = Ed.forme('ovale', { longueur: 400, largeur: 160 }), o = { doux: true, bords: true, elements: [] }, p0 = S.creerPiste(P, 14, true, o), u = d => p0.u[(p0.n + Math.round(p0.n / 2 + d / p0.pas)) % p0.n], el = [{ t: 'branche', u: u(-30), e: 24, l: 60 }, { t: 'branche', u: u(40), e: 24, l: 60, inv: true }]; let p = S.creerPiste(P, 14, true, { ...o, elements: el });
  assert(Math.abs(p.controles[1] - (p.n >> 1)) < 2); p = S.creerPiste(P, 14, true, { ...o, elements: el, annexes: [Ed.pisteLibre(reunir(p), 14)] }); assert(p.annexes.every(q => q.suit)); const [b, c] = p.branches, k = p.controles[1]; assert(k < b.fourche.de || k > c.fourche.vers, 'checkpoint avant ou après');
}
{ // un trou : pas de 2e route, et l'éditeur le dit
  const P = droite(8); P[3][3] = 1; const el = [...LIGNES(7), { t: 'branche', u: 4, e: 26, l: 70 }], p = S.creerPiste(P, 14, true, { ...O, elements: el }); assert.equal(p.branches.length, 0); assert(Ed.verifier(p, el, 216, 12).some(q => /séparateur/.test(q.texte)));
}
for (const pente of [0.1, 0.35]) for (const e of [26, -40]) for (const inv of [false, true]) { // en côte, pas de marche entre les deux routes
  const p = S.creerPiste(droite(8, 40, q => [0, q[1], q[1] * pente, 0, 0, 0]), 14, true, { ...O, elements: [...LIGNES(7), { t: 'branche', u: 4, e, l: 70, inv }] }), [b] = p.branches; let vus = 0;
  for (let i = b.depart; i < b.arrivee; i++) for (const t of [-7, -3.5, 0, 3.5, 7]) { const [x, y, z] = S.lieu(b, i, t); if (Math.abs(x) < 6.9) { vus++; pres(y, z * pente, 0.13, `côte à ${pente * 100} %, morceau ${i}, à ${t} m`); } } assert(vus > 40);
}
{ // relecture, inversion, et la route accrochée qui suit
  const [q] = Ed.lireElements([{ t: 'branche', u: 2, e: 999, l: 5, inv: 1, x: 3 }]); assert.deepEqual(q, { t: 'branche', u: 2, inv: true, e: Ed.BRANCHE_E, l: 30 });
  const P = droite(8), el = [...LIGNES(7), { t: 'branche', u: 4, e: 26, l: 70 }], I = Ed.inverser(P, el, true), p = S.creerPiste(P, 14, true, { ...O, elements: el }), i = S.creerPiste(I.points, 14, true, { ...O, elements: I.elements }), a = Ed.amorces(p)[0], b = Ed.amorces(i)[0]; pres(a.x, b.x, 0.2, 'à l\'envers, le même bout'); pres(a.z, b.z, 2, 'à l\'envers, le même bout'); assert.equal(b.sens, -1);
  const F = Ed.amorcer(a, 14); assert.equal(Ed.amorces(p, [F.points[0]]).length, 0, 'un bout pris n\'a plus de +'); const G = Ed.suivreAmorce(F, a, { ...a, x: a.x + 5 }, []); pres(G.points[1][0] - F.points[1][0], 5, 0.11, 'elle suit'); assert.equal(Ed.suivreAmorce(F, { ...a, x: a.x + 9 }, a, []), F);
  const loin = { x: a.x, z: a.z + 200, h: a.h }, T = Ed.joindre(F.points, [], 1, a.cap, { ...loin, cap: Math.PI }, 14), H = Ed.suivreAmorce({ ...F, points: T.points }, a, { ...a, x: a.x + 5 }, [loin]); pres(H.points[0][0] - a.x, 5, 0.11, 'tenue des deux côtés, elle s\'étire'); assert(Ed.touche(loin, H.points.at(-1), 0.3), 'et reste accrochée à l\'autre bout');
  const M = P.map(q => Ed.avecGenre(q, [1, 0])), m = S.creerPiste(M, 14, true, { ...O, elements: el }), N = Ed.pisteLibre(Ed.amorcer(Ed.amorces(m)[0], 14), 14), [B] = m.branches; for (const G of [0, 1]) assert(B.gardes[G][B.arrivee - 1] && N.gardes[G][N.depart], 'pas de trou dans la barrière là où la 2e route continue');
  const v = Ed.viser(F, null, p, [], 200, 200, [{ ...a, x: F.points[0][0] + 8 }]); assert(v.accroche && !v.inv);
  const c = JSON.parse(JSON.stringify(structuredClone(p).branches[0].fourche)); assert.equal(c.e, 26); // une piste part telle quelle vers un autre fil de calcul
}
console.log('OK');
