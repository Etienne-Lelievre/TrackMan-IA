// node test-editeur.js : les pièces, les nouveaux éléments de la route et les circuits ouverts.
const S = require('./sim.js'), D = require('./editeur.js'), assert = require('assert');
const pres = (a, b, e, m) => assert(Math.abs(a - b) <= e, `${m} : ${a} au lieu de ${b}`);
const debut = [[0, 0, 0], [0, 30, 0], [0, 60, 0], [0, 90, 0]], plat = (P, o = {}, sauts = false, largeur = 14) => S.creerPiste(P, largeur, sauts, { ouvert: true, elements: [], ...o });
// Une voiture qui vise un point devant elle, à l'écart demandé du milieu
const rouler = (p, { ecart = 0, gaz = 1, duree = 60, tours = 1, auto = S.AUTO, options = {} } = {}) => {
  const m = new S.Monde(p, auto, [S.cerveauNeuf(7, 8, Math.random, !!p.sauts)], { duree, ...options, piloter: () => {
    const v = m.voitures[0], i = p.ouvert ? Math.min(p.n - 1, v.idx + 7) : (v.idx + 7) % p.n, a = v.a - Math.atan2(p.x[i] - p.dz[i] * ecart - v.x, p.z[i] + p.dx[i] * ecart - v.z); return { volant: Math.atan2(Math.sin(a), Math.cos(a)) * 3, gaz: typeof gaz === 'function' ? gaz(v) : gaz }; } });
  const v = m.voitures[0]; let vMax = 0; while (!m.fini && v.tours < tours) { m.pas(); vMax = Math.max(vMax, v.v); } return { v, m, vMax };
};

// Pièces : un quart de tour à droite, vu vers z+, part vers x négatif ; quatre font un cercle.
let P = D.virage(debut, { angle: 90, rayon: 50 }), f = P[P.length - 1]; pres(f[0], -50, 0.2, 'x'); pres(f[1], 140, 0.2, 'z');
for (let k = 0; k < 3; k++) P = D.virage(P, { angle: 90, rayon: 50, montee: 5 }); f = P[P.length - 1]; pres(f[0], 0, 0.5, 'cercle x'); pres(f[1], 90, 0.5, 'cercle z'); pres(f[2], 15, 0.1, 'montée');
P = D.ligne(D.virage(debut, { angle: -90, rayon: 40, devers: 30 }), { longueur: 70 }); f = P[P.length - 1]; pres(f[0], 110, 0.3, 'gauche'); pres(f[1], 130, 0.3, 'tout droit après le virage'); assert.strictEqual(P[5][4], -30);
assert.throws(() => D.ligne(debut, { longueur: 2000 }), /terrain/);

// Circuit ouvert : du départ à l'arrivée, où elle s'arrête : elle ne repart jamais du départ, même sans nombre de tours.
const droit = plat(D.ligne(debut, { longueur: 210 })); pres(droit.L, 300, 2.5, 'longueur');
let a = rouler(droit), b = rouler(droit, { tours: 3 }); assert.strictEqual(a.v.tours, 1); assert.strictEqual(b.v.tours, 1); assert(b.m.fini && b.m.t < b.v.arrivee + 0.1, 'la génération finit à l\'arrivée'); assert(Math.abs(b.v.idx - droit.arrivee) <= 1, 'elle reste à l\'arrivée'); pres(b.v.dist, droit.L, 1, 'distance');
a = rouler(droit, { options: { tours: 1, course: true, repeche: true }, tours: 9 }); assert(a.v.arrivee > 0 && a.v.tours === 1 && a.m.fini);
a = rouler(plat(D.ligne(debut, { longueur: 210 }), { elements: [{ t: 'cp', u: 4 }] }, true)); assert.strictEqual(a.v.tours, 1); // avec checkpoint

// Dévers : la route penche du bon côté et permet de tourner plus vite.
const courbe = d => plat(D.ligne(D.virage(D.ligne(debut, { longueur: 100 }), { angle: 170, rayon: 45, devers: d }), { longueur: 60 }));
const pen = courbe(35), i = pen.place(8); pres(S.hauteur(pen, i, pen.x[i] - pen.dz[i] * 8.6, pen.z[i] + pen.dx[i] * 8.6), 0, 0.3, 'bord intérieur au sol, bordure comprise'); assert(S.hauteur(pen, i, pen.x[i] + pen.dz[i] * 6.9, pen.z[i] - pen.dx[i] * 6.9) > 8);
const vite = v => v.v < 33 ? 1 : 0; assert(rouler(courbe(0), { gaz: vite }).v.sorti && rouler(pen, { gaz: vite }).v.tours === 1, 'le virage relevé devrait passer à 119 km/h, pas le plat');

// Sols, turbo, bloc, largeur
const longue = (o, sol, large) => plat(D.ligne(debut, { longueur: 420 }).map(q => [q[0], q[1], 0, sol || 0, 0, large || 0]), o), t0 = rouler(longue()).v.dernierTour;
assert(rouler(longue({}, 4)).v.dernierTour > t0 * 1.3, 'la boue ralentit'); assert(rouler(longue({ elements: [{ t: 'turbo', u: 3, e: 0, l: 5 }] })).v.dernierTour < t0 - 0.5, 'le turbo accélère');
pres(rouler(longue({ elements: [{ t: 'turbo', u: 3, e: 5, l: 3 }] })).v.dernierTour, t0, 1e-9, 'turbo évité');
const bloc = longue({ elements: [{ t: 'bloc', u: 6, e: 0, l: 3 }] }), vue = S.rayon(bloc, 0, bloc.blocs[0].z - 60, 0); pres(vue, 58.5, 0.6, 'les rayons voient le bloc');
assert(rouler(bloc).v.sorti && rouler(bloc, { ecart: 4.5 }).v.tours === 1); assert.strictEqual(rouler(bloc, { options: { repeche: true, tours: 1 } }).v.tours, 1, 'repêchée après le bloc');
pres(longue({}, 0, 24).demi[50], 12, 1e-9, 'largeur'); assert(!rouler(longue({}, 0, 24), { ecart: 10 }).v.sorti && rouler(longue(), { ecart: 10 }).v.sorti);

// Tremplin : la vitesse annoncée suffit, sans être beaucoup trop prudente.
P = D.ligne(D.ligne(debut, { longueur: 100 }), { longueur: 180 }); P.splice(7, 4); // une longue portion entre les points 6 et suivants
const k = P.length - 2, saut = D.poser(plat(P), P, k, D.PROFILS.tremplin({ hauteur: 5, trou: 40 })), ps = plat(saut, { strict: true }, true), s = D.sauts(ps); assert.strictEqual(s.length, 1);
const passe = x => rouler(ps, { gaz: v => v.v < s[0].vitesse / 3.6 * x ? 1 : -0.2 }).v.tours === 1; assert(passe(1.03) && !passe(0.88), 'vitesse du saut');
assert.throws(() => D.poser(plat(debut), debut, 0, D.PROFILS.bosse({ hauteur: 4, longueur: 60 })), /trop courte/);
assert(D.verifier(ps, [], 60).some(m => /demande/.test(m.texte)) && !D.verifier(ps, [], 216).length);

// Herbe interdite : une chute hors de la route élimine, sinon elle continue dans l'herbe.
assert(rouler(plat(debut.concat([[40, 110, 0], [80, 60, 0]]), { strict: true }, true), { ecart: 9 }).v.mort);

// Sens inversé et départ déplacé : même route, mêmes éléments au même endroit.
const c = S.CIRCUITS[0], pts = c.points.map((q, j) => [...q, j === 2 ? 1 : j === 4 ? 2 : 0, j * 3, 0]), el = [{ t: 'cp', u: 3, e: 0, l: 0 }, { t: 'bloc', u: 5, e: 3, l: 3 }], p0 = S.creerPiste(pts, 14, true, { elements: el });
for (const r of [D.inverser(pts, el, false), D.departIci(pts, el, 4)]) { const p1 = S.creerPiste(r.points, 14, true, { elements: r.elements }); pres(p1.L, p0.L, 1e-6, 'longueur'); for (const j of [0, 1]) { const u = D.lieu(p0, el[j]), v = D.lieu(p1, r.elements[j]); pres(Math.hypot(u.x - v.x, u.z - v.z, u.y - v.y), 0, 2.5, 'élément'); } pres(p1.trou.reduce((x, y) => x + y), p0.trou.reduce((x, y) => x + y), 1, 'trou'); }
const dd = D.inverser(D.inverser(pts, el, true).points, null, true).points; assert.deepStrictEqual(dd.slice(0, -1), pts.slice(0, -1));
const plus = [...pts.slice(0, 2), [75, 62, 0, 0, 0, 0], ...pts.slice(2)], p2 = S.creerPiste(plus, 14, true, { elements: [] }), rec = D.recaler(el, p0, p2); for (const j of [0, 1]) { const u = D.lieu(p0, el[j]), v = D.lieu(p2, rec[j]); pres(Math.hypot(u.x - v.x, u.z - v.z), 0, 3, 'recalé'); }
const m2 = D.transformer(pts, [], { miroir: true }); assert.strictEqual(m2.points[1][4], -3); pres(S.creerPiste(m2.points, 14).L, p0.L, 1e-6, 'miroir');

// Fermer la boucle : toujours une route sans virage trop serré, qui arrive au départ dans le bon sens.
for (const suite of [[], [['virage', { angle: 90, rayon: 45 }]], [['virage', { angle: 180, rayon: 40, montee: 12 }], ['ligne', { longueur: 150 }]], [['virage', { angle: -120, rayon: 30 }], ['ligne', { longueur: 80 }], ['virage', { angle: 60, rayon: 60 }]]]) {
  let Q = debut; for (const [f, o] of suite) Q = D[f](Q, o); const B = S.creerPiste(D.fermer(Q), 14, false, { elements: [], doux: true }); assert(!B.tropSerre, 'boucle trop serrée'); assert.strictEqual(rouler(B, { gaz: v => v.v < 14 ? 1 : 0, duree: 90 }).v.tours, 1, 'boucle roulable');
}
// Insérer au milieu : la suite tourne et se décale avec la pièce, les éléments aussi.
const lg = D.ligne(debut, { longueur: 210 }), ins = D.inserer(lg, [{ t: 'cp', u: 1, e: 0, l: 0 }, { t: 'cp', u: 5, e: 0, l: 0 }], 3, 0, P => D.virage(P, { angle: 90, rayon: 50, montee: 6 }));
f = ins.points[ins.points.length - 1]; pres(f[0], -50 - 210, 0.6, 'suite x'); pres(f[1], 140, 0.6, 'suite z'); assert.strictEqual(f[2], 6); assert.deepStrictEqual(ins.elements.map(q => q.u), [1, 5 + ins.a - ins.de]);
// Poser un relief sur une boucle, et peindre le sol sans changer la route
const pg = S.creerPiste(c.points, 14, false, { elements: [], doux: true }); for (const j of [2, 100, pg.n - 3]) { const r = D.poserSur(pg, c.points, j, D.PROFILS.tremplin({ hauteur: 5, trou: 30 })), q = S.creerPiste(r.points, 14, true, { elements: [], doux: true }); assert(!q.tropSerre && D.sauts(q).length === 1 && Math.abs(q.L - pg.L) < 25, 'relief au morceau ' + j); }
for (const [u, v] of [[40, 90], [300, 20], [90, 40]]) { const r = S.creerPiste(D.peindreSol(pg, c.points, u, v, 2), 14, false, { elements: [], doux: true }), nb = Array.from(r.sols).filter(x => x === 2).length, dd = Math.min(Math.abs(u - v), pg.n - Math.abs(u - v)); pres(nb, dd, 9, 'longueur peinte'); pres(r.L, pg.L, 4, 'route inchangée'); }

// Déposer une pièce n'importe où : la route s'y raccorde, reste roulable, et le départ ne bouge que si la pièce le remplace
{ const o = { largeur: 14, doux: true }, f = P => D.virage(P, { angle: 90, rayon: 45 }), milieu = r => { const q = r.points.slice(r.de, r.a + 1), m = k => (Math.min(...q.map(v => v[k])) + Math.max(...q.map(v => v[k]))) / 2; return [m(0), m(1)]; };
  for (const j of [100, 170, pg.n - 2]) for (const e of [0, 50]) { const x = pg.x[j] - pg.dz[j] * e, z = pg.z[j] + pg.dx[j] * e, r = D.deposer(c.points, o, x, z, 0, f), B = S.creerPiste(r.points, 14, false, { ...o, elements: [] }), [u, v] = milieu(r);
    pres(Math.hypot(u - x, v - z), 0, 0.3, 'pièce au bon endroit'); assert(!B.tropSerre && r.a > r.de, 'raccord'); if (j === 170) assert.strictEqual(r.points[0], c.points[0], 'départ'); assert.strictEqual(rouler(B, { gaz: v => v.v < 12 ? 1 : 0, duree: 150 }).v.tours, 1, 'boucle roulable'); }
  const loin = D.deposer(debut, { ...o, ouvert: true }, 60, 260, 0, P => D.relief(P, D.PROFILS.tremplin({ hauteur: 5, trou: 30 }))), [u, v] = milieu(loin), B = S.creerPiste(loin.points, 14, true, { ...o, ouvert: true, elements: [] }); pres(Math.hypot(u - 60, v - 260), 0, 0.3, 'prolongée'); assert(!B.tropSerre && D.sauts(B).length === 1 && loin.a === loin.points.length - 1, 'saut au bout');
  const b = debut[debut.length - 1], colle = D.deposer(debut, { ...o, ouvert: true }, b[0], b[1] + 20, 0, f); assert.strictEqual(colle.de, debut.length - 1, 'collée au bout'); }

// Formes simples : un circuit fermé roulable, et la même forme au bout d'une route, qui repasse par-dessus son entrée
for (const [k, min] of Object.entries({ cercle: 60, ovale: 60, carre: 60, rectangle: 60, losange: 60, triangle: 60, hexagone: 60, etoile: 130 })) for (const L of [min, 250, 600]) for (const l of [50, 400]) for (const arrondi of [10, 80]) {
  const o = { longueur: L, largeur: l, arrondi }, P = D.forme(k, o, 30, -40), B = S.creerPiste(P, 14, false, { doux: true, elements: [] }), X = P.map(q => q[0]); assert(!B.tropSerre, `${k} ${L} ${l} ${arrondi} : trop serré`); pres((Math.min(...X) + Math.max(...X)) / 2, 30, 0.2, 'centre');
  if (L !== 250) continue; assert.strictEqual(rouler(B, { gaz: v => v.v < 9 ? 1 : 0, duree: 400 }).v.tours > 0, true, k + ' roulable');
  const T = S.creerPiste(D.tourDe(debut, k, o), 14, false, { ouvert: true, doux: true, elements: [] }); assert(!T.tropSerre, k + ' en route'); let ponts = 0;
  for (let i = 0; i < T.n; i++) for (let j = i + 20; j < T.n; j++) if (Math.hypot(T.x[i] - T.x[j], T.z[i] - T.z[j]) < 3) { ponts++; assert(Math.abs(T.h[i] - T.h[j]) > 5, k + ' : croisement au même niveau'); } assert(ponts > 0, k + ' : pas de pont');
}

// Morceaux détachés : une pièce ne se lie que si on l'approche, d'un bout ou du milieu d'une route
{ const o = { largeur: 14, doux: true }, A = { points: debut, c0: 0, c1: 0 }, pa = plat(debut, { doux: true }), virer = P => D.virage(P, { angle: 90, rayon: 50 }), pose = (f, x, z, tour, libres = [], C = A, p = pa) => { const F = D.bloc(f, x, z, tour), v = D.viser(F, C, p, libres, x, z); return { F, v, r: v && v.bout && D.lier(C, libres, F, v, o) }; };
  assert.strictEqual(pose(virer, 200, 90, 0).v, null, 'loin : détachée'); let { v, r } = pose(virer, -20, 122, 0); assert.deepStrictEqual(v, { bout: [-1, 1], inv: false });
  assert.deepStrictEqual(r.points.slice(0, 4).map(q => q.slice(0, 2)), debut.map(q => q.slice(0, 2)), 'le circuit ne bouge pas'); f = r.points[r.points.length - 1]; pres(f[0], -50, 0.3, 'x'); pres(f[1], 140, 0.3, 'z'); assert(!r.ferme && r.de === 3 && r.a === r.points.length - 1);
  r = pose(P => D.ligne(P, { longueur: 80, montee: 10 }), 0, -45, 0).r; assert(r.devant > 0 && r.points[r.points.length - 1][1] === 90 && r.points[0][2] === 0, 'devant le départ'); pres(r.points[0][1], -80, 0.3, 'devant');
  ({ v, r } = pose(virer, 25, 118, -90)); assert(v.inv, 'à l\'envers'); f = r.points[r.points.length - 1]; pres(Math.abs(f[0]), 50, 0.4, 'pièce retournée');
  const trou = pose(P => D.relief(P, D.PROFILS.tremplin({ hauteur: 5, trou: 40 })), 0, 135, 180); assert(!trou.v || !trou.v.inv, 'un saut ne se retourne pas');
  const L1 = D.bloc(P => D.ligne(P, { longueur: 80 }), 0, 220, 0), entre = pose(P => D.ligne(P, { longueur: 80 }), 0, 131, 0, [L1]); assert.strictEqual(entre.r.libres.length, 0, 'le morceau suivant se lie aussi'); pres(entre.r.points[entre.r.points.length - 1][1], 260, 0.3, 'bout');
  const deux = pose(virer, 0, 262, 0, [L1], null, pa); assert(deux.v.bout[0] === 0 && deux.r.points[0][1] === L1.points[0][1], 'deux morceaux ensemble');
  const boucle = D.virage(D.ligne(D.virage(debut, { angle: 180, rayon: 50 }), { longueur: 90 }), { angle: 90, rayon: 50 }), t = D.lier({ points: boucle, c0: 0, c1: -1.5 * Math.PI }, [], D.bloc(virer), { bout: [-1, 1], inv: false }, o); assert(t.ferme, 'la boucle se ferme'); assert.strictEqual(rouler(S.creerPiste(t.points, 14, false, { doux: true, elements: [] }), { gaz: v => v.v < 14 ? 1 : 0, duree: 90 }).v.tours, 1, 'boucle fermée roulable');
  assert(D.viser(D.bloc(virer, pg.x[100] + 10, pg.z[100], 0), null, pg, [], pg.x[100] + 10, pg.z[100]).pres, 'contre une boucle');
  const bas = D.bloc(P => D.ligne(P, { longueur: 80, montee: -20 })); assert.strictEqual(bas.points[0][2], 20, 'une descente part d\'en haut'); assert.strictEqual(bas.points[bas.points.length - 1][2], 0);
  assert.strictEqual(D.lireLibres([bas, null, { points: [[0, 0]] }, { points: [[0, 'a'], [1, 1]], c0: 0, c1: 0 }]).length, 1); const pl = D.pisteLibre(bas, 14, 5); pres(pl.h[pl.depart], 25, 0.5, 'posée sur le sol'); }

// Pièces composées et nouveaux reliefs : des routes sans virage trop serré, qu'une voiture peut faire
for (const [k, o] of Object.entries({ vrille: { angle: 40, longueur: 160 }, escargot: { rayon: 75, tours: 1.75, montee: 16 }, serpentin: { nombre: 4, longueur: 40, rayon: 20 }, resserre: { rayon: 25 }, decale: { angle: 35, rayon: 45 }, escalier: { nombre: 3, montee: 4 }, retrecie: { longueur: 60, largeur: 7 }, sautVirage: { trou: 30, hauteur: 5, angle: 45, rayon: 60 } })) for (const s of [1, -1]) {
  const saut = k === 'sautVirage', p = plat(D.ligne(D.composees[k](D.ligne(debut, { longueur: 100 }), o, s), { longueur: 60 }), { doux: true }, saut); assert(!p.tropSerre, k + ' trop serré');
  assert([9, 14, 20, 24, 28, 32].some(x => rouler(p, { gaz: v => v.v < x ? 1 : -0.2, duree: 200 }).v.tours === 1), k + ' roulable');
}
for (const [k, o] of Object.entries({ sauts: { hauteur: 4, trou: 30, nombre: 3 }, perche: { hauteur: 7, trou: 35, longueur: 40 }, falaise: { hauteur: 14, trou: 60 }, pont: { hauteur: 8, longueur: 60 }, montagnes: { hauteur: 14 } })) {
  const p = plat(D.ligne(D.relief(D.ligne(debut, { longueur: 150 }), D.PROFILS[k](o)), { longueur: 80 }), { doux: true }, true); assert(D.sauts(p).every(s => s.vitesse < 216), k + ' : saut possible');
  assert([15, 25, 30, 35, 40, 45, 50, 58].some(x => rouler(p, { gaz: v => v.v < x ? 1 : -0.2, duree: 120 }).v.tours === 1), k + ' roulable');
}

// Sauts : les deux bords sont indépendants. Déplacer, tourner ou monter la réception ne change pas le tremplin, et l'inverse.
{ const o = { doux: true, bords: true }, mk = P => plat(P, o, true), P0 = D.ligne(D.relief(D.ligne(debut, { longueur: 100 }), D.PROFILS.tremplin({ hauteur: 5, trou: 40 })), { longueur: 90 }), a = P0.findIndex(q => q[3] === 1);
  assert.strictEqual(D.sautDe(P0, true, a - 2), null); assert.deepStrictEqual(D.sautDe(P0, true, a), { a, b: a + 1, cote: 0 });
  const p0 = mk(P0), t = D.socle(p0, P0, a + 1, 1), s = D.sautDe(t.points, true, t.k); assert.deepStrictEqual(s, { a, b: a + 1, cote: 1 });
  for (const suite of [false, true]) { const Q = D.bougerBord(t.points, true, s, { x: 15, h: 3, tourne: 40 }, suite), q = mk(Q), m = D.mesurerSaut(q, s); assert(!q.tropSerre); assert(Math.abs(Math.abs(m.decalage) - 15) < 0.2 && Math.abs(m.angle - 40) < 1.5, JSON.stringify(m)); for (let i = 0; !q.trou[i]; i++) { const k = D.proche(p0, q.x[i], q.z[i], q.h[i]); assert(Math.abs(S.ecart(p0, k, q.x[i], q.z[i])) < 0.01 && Math.abs(p0.h[k] - q.h[i]) < 0.5, 'le tremplin a bougé'); } assert(suite ? Q[Q.length - 1][0] !== P0[P0.length - 1][0] : Q[Q.length - 1][0] === P0[P0.length - 1][0]); }
  const u = D.socle(p0, P0, a, 0), w = D.sautDe(u.points, true, u.k), q = mk(D.bougerBord(u.points, true, w, { tourne: -20 })), m = D.mesurerSaut(q, w); assert(Math.abs(m.angle - 20) < 1.5, 'tremplin tourné : ' + m.angle); const v = D.bougerBord(t.points, true, s, { x: 15 }, true), y = D.socle(mk(v), v, a, 0), w2 = D.sautDe(y.points, true, y.k), vise = D.mesurerSaut(mk(D.bougerBord(y.points, true, w2, { tourne: D.viserSaut(y.points, true, w2) })), w2); assert(Math.abs(vise.decalage) < 1, 'le tremplin vise la réception : ' + vise.decalage); assert.deepStrictEqual([q.x[q.n - 1], q.z[q.n - 1]].map(Math.round), [p0.x[p0.n - 1], p0.z[p0.n - 1]].map(Math.round));
  // Bords droits au milieu d'un virage : la direction du tremplin vient de sa seule route.
  const r = D.sauter({ points: P0, c0: 0, c1: D.capFinal(P0) }, D.bloc(P => D.ligne(P, { longueur: 60 }), P0[P0.length - 1][0], P0[P0.length - 1][1] + 90, 0)); assert.strictEqual(r.points[r.de - 1][3], 1); assert(D.sautDe(r.points, true, r.de).cote === 1); assert(!mk(r.points).tropSerre && D.sauts(mk(r.points)).every(s => s.vitesse < 216), 'le tremplin est ajouté'); assert.throws(() => D.sauter({ points: debut, c0: 0, c1: 0 }, D.bloc(P => D.ligne(P, { longueur: 60 }), 0, 140, 0)), /éloigne/);
  for (const c of [-1, 1]) { const P = D.ligne(D.composees.sautDecale(D.ligne(debut, { longueur: 100 }), { hauteur: 5, trou: 40, decalage: 6, tourne: 10 }, c), { longueur: 60 }), p = mk(P); assert(!p.tropSerre); assert.strictEqual(Math.sign(D.sauts(p)[0].cote), c); assert([20, 28, 32, 36, 40, 45, 50].some(x => rouler(p, { gaz: v => v.v < x ? 1 : -0.2, duree: 90 }).v.tours === 1), 'saut décalé roulable'); }
}
for (const l of [15, 30, 60]) { const P = D.ligne(debut, { longueur: 200 }), p = plat(P, { doux: true }), i = p.place(P.length - 2), Q = D.elancer(D.peindreSol(p, P, i, i + Math.round(l / p.pas), 1), P, 14, true), s = D.sauts(plat(Q, { doux: true, bords: true }, true)); assert(s.length === 1 && s[0].vitesse < 200, `trou de ${l} m dans une route plate : ${s[0] && s[0].vitesse}`); }
// Turbos tournés : l'angle se relit, change de côté en miroir, et reste absent s'il est nul.
assert.deepStrictEqual(D.lireElements([{ t: 'turbo', u: 1, l: 5, a: 270 }, { t: 'turbo', u: 1, l: 5, a: 0 }]), [{ t: 'turbo', u: 1, a: -90, e: 0, l: 5 }, { t: 'turbo', u: 1, e: 0, l: 5 }]);

// Trait à main levée, relecture
const rond = Array.from({ length: 200 }, (_, j) => [Math.sin(j / 200 * 6.283) * 80, Math.cos(j / 200 * 6.283) * 80]); let t = D.tracer(rond); assert(!t.ouvert && !S.creerPiste(t.points, 14).tropSerre); t = D.tracer(rond.slice(0, 100)); assert(t.ouvert); assert.throws(() => D.tracer(rond.slice(0, 5)), /court/);
assert.strictEqual(D.lirePoints([[0, 0], [1, 1], [2, 2]]), null); assert.strictEqual(D.lirePoints(debut.map(q => [...q, 12]))[0][3], 0); assert.deepStrictEqual(D.lireElements([{ t: 'x', u: 1 }, { t: 'toString', u: 1 }, { t: 'bloc', u: 1, l: 99 }, null]), [{ t: 'bloc', u: 1, e: 0, l: 12 }]); assert.strictEqual(D.lireElements(undefined), null);
// Murs, route jusqu'à 90° : relecture, place, miroir, pièce qui se couche puis se redresse.
{ const S = require('./sim.js'), [m, t] = D.lireElements([{ t: 'mur', u: 1.5, e: 60, l: 900, a: 200, h: 99 }, { t: 'mur', u: 1, e: 0 }]); assert.deepStrictEqual(m, { t: 'mur', u: 1.5, a: -160, h: 10, e: 60, l: 300 }); assert.deepStrictEqual([t.l, t.h, t.a], [24, 2, undefined]);
  assert.strictEqual(D.lirePoints([[0, 0, 0, 0, 120], [0, 50], [50, 50], [50, 0]])[0][4], 90);
  const P = D.composees.mur([[0, 0, 0], [0, 30, 0], [0, 60, 0]], { longueur: 80, devers: 90 }, -1), p = S.creerPiste(P, 14, true, { ouvert: true, doux: true, bords: true, elements: [{ t: 'mur', u: 1, e: 30, l: 20, h: 2 }] }); assert.strictEqual(P[P.length - 1][4], 0); assert.strictEqual(Math.min(...P.map(q => q[4] || 0)), -90); assert(!D.verifier(p, [], 200).length);
  const o = D.lieu(p, { t: 'mur', u: 1, e: 30 }); pres(o.y, 0, 0.01, 'mur dans l\'herbe'); pres(o.x, -30, 0.5, 'mur à droite'); assert(p.murs.length > 1 && p.murs.every(q => Math.abs(q.x + 30) < 0.5));
  const c = D.couper(p, P, p.place(P.findIndex(q => q[4] === -90)) + 6), n = c.points[c.j]; pres(Math.abs(n[4]), 90, 1, 'un point ajouté sur le mur garde son inclinaison'); }
// Objets façon Trackmania : relecture bornée ; et chaque nouvelle pièce donne une route praticable.
assert.deepStrictEqual(D.lireElements([{ t: 'tourniquet', u: 1, v: 999, l: 1, e: -500 }, { t: 'poteau', u: 1, h: 'x' }, { t: 'moteur', u: 2, a: 90, v: 3 }, { t: 'mobile', u: 1, v: null, a: 90 }]), [{ t: 'tourniquet', u: 1, v: 40, e: -200, l: 4 }, { t: 'poteau', u: 1, h: 5, e: 0, l: 2 }, { t: 'moteur', u: 2, e: 0, l: 8 }, { t: 'mobile', u: 1, a: 90, h: 2, v: 6, e: 0, l: 7 }]);
{ const base = () => D.ligne([[0, -40, 0], [0, 0, 0]], { longueur: 60 }), voir = (nom, P) => { const p = S.creerPiste(D.ligne(P, { longueur: 60 }), 14, true, { ouvert: true, doux: true, bords: true, elements: [] }), m = D.verifier(p, [], 216); assert(!m.length, nom + ' : ' + m.map(q => q.texte)); assert(P.every(q => (q[2] || 0) >= 0 && (q[2] || 0) <= D.HAUT), nom + ' : hauteur'); };
  for (const [k, o] of Object.entries({ rafale: { hauteur: 0.6, nombre: 7 }, gradins: { hauteur: 4, trou: 22, nombre: 3 }, plongeon: { hauteur: 25 }, cloche: { hauteur: 8, trou: 45 }, pontCoupe: { hauteur: 9, trou: 30, longueur: 40 }, ilots: { hauteur: 6, trou: 18, nombre: 3 }, cuvette: { hauteur: 12, longueur: 90 } })) voir(k, D.relief(base(), D.PROFILS[k](o)));
  for (const [k, o] of Object.entries({ entonnoir: { longueur: 90, large: 28, etroit: 8 }, paroisAlternees: { nombre: 2, longueur: 50, devers: 70 }, zigzag: { nombre: 4, longueur: 25, rayon: 18 }, toboggan: { hauteur: 20, rayon: 35, devers: 35 }, colimacon: { hauteur: 26, tours: 1.5, rayon: 38, devers: 30 }, croisee: { rayon: 45, hauteur: 9 }, ferACheval: { rayon: 35, ouverture: 40 }, lacets: { nombre: 3, longueur: 50, rayon: 28, montee: 6 } })) for (const s of [1, -1]) voir(k, D.composees[k](base(), o, s)); }
// Départ et arrivée posés à la main : aux deux bouts rien ne change, au milieu la course va de l'un à l'autre, et le circuit n'est prêt qu'avec les deux.
{ const P = D.virage(D.ligne(debut, { longueur: 100 }), { angle: 90, rayon: 60 }), fin = P.length - 1, L = (d, a) => [...(d === null ? [] : [{ t: 'depart', u: d }]), ...(a === null ? [] : [{ t: 'arrivee', u: a }])], mk = (d, a, o) => plat(P, { doux: true, bords: true, pose: true, elements: L(d, a), ...o });
  const avant = plat(P, { doux: true, bords: true }), bouts = mk(0, fin); for (const k of ['x', 'z', 'trou', 'depart', 'arrivee', 'L', 'controles']) assert.deepStrictEqual(bouts[k], avant[k], k); assert(D.pret(avant) && D.pret(bouts));
  const t0 = rouler(avant, { gaz: 0.35 }).v.meilleurTour; assert(t0 > 0); assert.strictEqual(rouler(bouts, { gaz: 0.35 }).v.meilleurTour, t0);
  const p = mk(1, 4), r = rouler(p, { gaz: 0.35 }); assert(D.pret(p)); assert(r.v.tours === 1 && r.v.meilleurTour < t0, 'course du milieu'); pres(p.z[p.depart], 30, 1, 'départ'); assert(p.trou[0] && p.trou[p.n - 1] && !p.trou[p.debut] && !p.trou[p.fin], 'pas de route en plus au bout'); assert.strictEqual(p.arches.length, 2);
  assert.deepStrictEqual([mk(null, null).manque, mk(1, null).manque, mk(null, 4).manque], [['depart', 'arrivee'], ['arrivee'], ['depart']]); assert(!D.pret(mk(1, null)) && !D.pret(mk(1, 1.5)) && !D.pret(mk(1, 4, { vide: true }))); assert.strictEqual(mk(null, null).arches.length, 0);
  // Arrivée posée avant le départ : la route change de sens.
  const c = { points: P, elements: L(4, 1), ouvert: true }, q = D.rangerLignes(c, mk(4, 1)), i = plat(q.points, { doux: true, bords: true, pose: true, elements: q.elements }), j = mk(4, 1); assert(i.arrivee > i.depart); pres(Math.hypot(i.x[i.depart] - j.x[j.depart], i.z[i.depart] - j.z[j.depart]), 0, 3, 'le départ ne bouge pas'); { const w = { ...q, ouvert: true }; assert.strictEqual(D.rangerLignes(w, i), w, 'déjà dans l\'ordre'); }
  // Boucle : une seule ligne, qui devient le premier point.
  const B = D.forme('losange', { longueur: 280, largeur: 170 }), o = { ouvert: false, doux: true, bords: true, pose: true }, e = [{ t: 'cp', u: 9 }, { t: 'depart', u: 5.5 }, { t: 'arrivee', u: 2 }], b = plat(B, { ...o, elements: e }), g = D.rangerLignes({ points: B, elements: e, ouvert: false }, b), n = plat(g.points, { ...o, elements: g.elements });
  assert.deepStrictEqual(g.elements.map(q => q.t), ['cp', 'depart']); assert(D.pret(n)); assert.strictEqual(n.depart, 0); const d = D.proche(b, n.x[0], n.z[0]); pres(d, b.place(5.5), 4, 'départ de la boucle'); assert.deepStrictEqual(plat(B, { ...o, elements: [] }).manque, ['depart']); }
// Le premier morceau posé dans le vide devient une route : au moins 4 points, même tracé, même direction à chaque bout.
for (const f of [P => D.ligne(P, { longueur: 20 }), P => D.virage(P, { angle: 90, rayon: 45 }), P => D.relief(P, D.PROFILS.tremplin({ hauteur: 5, trou: 40 })), P => D.virage(P, { angle: 360, rayon: 32, montee: 14 })]) for (const tour of [0, 75]) {
  const F = D.bloc(f, 50, -20, tour), P = D.etoffer(F, 14), p = plat(P, { doux: true, bords: true, pose: true }, true), z = F.points[F.points.length - 1]; assert(P.length >= 4 && D.lirePoints(P), 'relisible'); assert.deepStrictEqual(P[0].slice(0, 2), F.points[0].slice(0, 2)); assert.deepStrictEqual(P[P.length - 1].slice(0, 2), z.slice(0, 2));
  const cap = i => Math.atan2(p.dx[i], p.dz[i]), ecart = (a, b) => Math.abs(D.angle180((a - b) * 180 / Math.PI)); assert(ecart(cap(p.debut), F.c0) < 12 && ecart(cap(p.fin), F.c1) < 12, 'direction des bouts'); assert(!p.tropSerre); const l = D.pisteLibre(F, 14, 0); pres(p.L, (l.arrivee - l.depart) * l.pas, 3, 'longueur'); }
// Les autres routes se modifient comme celle de la course : elles échangent leurs places, et tout revient tel quel.
{ const objet = (t, u, e = 0, l = 5) => ({ t, u, e, l }), F = { ...D.bloc(P => D.virage(P, { angle: 90, rayon: 60 }), 300, 300, 40), nom: 'virage-d', o: { angle: 90 }, elements: [objet('turbo', 1.4, 2)] }, B = { points: D.forme('cercle', { longueur: 180 }, -300, 0), c0: 0, c1: 0, nom: 'assemblage', o: {}, boucle: true };
  for (const e of [{ ouvert: false, pose: false, doux: false, bords: false, sauts: [0.3, 0.6], elements: null }, { ouvert: true, pose: true, doux: true, bords: true, sauts: true, elements: [objet('depart', 0, 0, 0), objet('arrivee', 3, 0, 0), objet('bloc', 1.5)] }]) {
    const c = { points: [[0, 0, 0], [0, 100, 0], [100, 150, 3], [200, 0, 0]], largeur: 14, ...e, libres: [F, B] }, copie = o => JSON.parse(JSON.stringify(o)), avant = copie(c);
    for (const n of [0, 1]) { D.activer(c, n, 14); assert.strictEqual(c.ouvert, n === 0); assert(c.pose && c.libres[n].base && c.points.length >= 4); c.libres = D.lireLibres(copie(c.libres)); D.rentrer(c); if (n) assert.deepStrictEqual(copie(c.points), avant.points); assert.deepStrictEqual(copie({ ...c, libres: 0 }), { ...avant, libres: 0 }, 'la route de la course revient telle quelle'); c.libres = [F, B]; }
    D.activer(c, 0, 14); D.activer(c, 1, 14); D.rentrer(c); assert.deepStrictEqual(copie(c), avant, 'regarder ne change rien');
    D.activer(c, 0, 14); for (const q of c.points) q[4] = 90; D.rentrer(c); assert.deepStrictEqual(copie({ ...c, libres: 0 }), { ...avant, libres: 0 }); const G = c.libres[0], p = D.pisteLibre(G, 14), q = D.pisteLibre(F, 14), ici = (p, F) => D.lieu(p, { ...F.elements[0], u: F.elements[0].u + 1, e: 0 }), a = ici(p, G), b = ici(q, F);
    pres(p.angle[(p.depart + p.arrivee) >> 1], 90, 0.01, 'penchée à 90 degrés'); assert(Math.hypot(a.x - b.x, a.z - b.z) < 5, 'le turbo reste à sa place'); assert.deepStrictEqual(c.libres[1], B); assert(D.pisteLibre(B, 14).trou.every(t => !t), 'une boucle à part n\'a pas de vide');
  }
  // Un morceau lié garde ses objets, à l'endroit comme à l'envers
  const L = { ...D.bloc(P => D.ligne(P, { longueur: 80 }), 0, 220, 0), elements: [objet('poteau', 0.5, 3, 2)] }, A = { points: debut, c0: 0, c1: 0 }, o = { largeur: 14, doux: true };
  for (const M of [L, D.retourner(L)]) { const N = D.bloc(P => D.ligne(P, { longueur: 80 }), 0, 131, 0), R = D.lier(A, [M], N, D.viser(N, A, plat(debut, { doux: true }), [M], 0, 131), o), p = plat(R.points, { doux: true, bords: true }, true), q = D.lieu(p, R.elements[0]), v = D.lieu(D.pisteLibre(L, 14), { ...L.elements[0], u: 1.5 }); assert.strictEqual(R.elements.length, 1); assert(Math.hypot(q.x - v.x, q.z - v.z) < 4, `poteau en ${q.x} ${q.z}, attendu ${v.x} ${v.z}`); } }
// Toute pièce qui se penche va jusqu'à la verticale
for (const [k, o] of Object.entries({ tourne: { angle: 360, rayon: 32, montee: 14, devers: 90 }, toboggan: { hauteur: 20, rayon: 35, devers: 90 }, colimacon: { hauteur: 26, tours: 1.5, rayon: 38, devers: 90 } })) { const p = plat(D.ligne(D.composees[k](debut, o, 1), { longueur: 60 }), { doux: true, bords: true }); assert(!p.tropSerre, k); pres(Math.max(...p.angle.map(Math.abs)), 90, 0.01, k); }
// Départ et arrivée sur deux routes pas reliées : la course les enchaîne, sans rien changer au circuit. On passe de l'une à l'autre par l'herbe ou en sautant.
{ const L = (t, u) => ({ t, u, e: 0, l: 0 }), droite = (x, z, tour, l = 120) => ({ ...D.bloc(P => D.ligne(P, { longueur: l }), x, z, tour), nom: 'droite', o: {} }), A = D.etoffer(droite(0, 0, 0), 14), base = { points: A, elements: [L('depart', 0.2)], largeur: 14, ouvert: true, pose: true, doux: true, bords: true, sauts: true };
  const mk = (c, k = D.enchainer(c), o = {}) => S.creerPiste(k.points, 14, true, { ...k, ...o, annexes: k.libres.map(F => D.pisteLibre(F, 14)) }), avec = (F, ...e) => ({ ...F, elements: e }), der = p => [p.x[p.arrivee], p.z[p.arrivee]];
  const pilote = (p, droit) => { // dans l'herbe, elle vise l'entrée de la route suivante ; droit : elle vise l'arrivée dès le départ
    const m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], { duree: 150 }), v = m.voitures[0]; while (!m.fini) { const e = p.etapes[v.etape], i = droit ? p.arrivee : v.herbe || e.lien && (v.idx - e.de + p.n) % p.n > e.long ? e.entree : Math.min(p.n - 1, v.idx + 7), a = v.a - Math.atan2(p.x[i] - v.x, p.z[i] - v.z); m.pas([S.borne(Math.atan2(Math.sin(a), Math.cos(a)) * 3, -1, 1), v.v < 14 ? 1 : 0]); } return v; };
  for (const [nom, F, tourne] of [['à la suite', avec(droite(20, 190, 20), L('arrivee', 3.5)), false], ['à l\'envers', avec(droite(20, 190, 200), L('arrivee', 0.5)), true]]) {
    const c = { ...base, libres: [F] }, avant = JSON.stringify(c), k = D.enchainer(c), p = mk(c, k); assert.strictEqual(JSON.stringify(c), avant, 'le circuit ne change pas'); assert.strictEqual(k.tournes.length, +tourne, nom);
    assert(D.pret(p) && !p.tropSerre, nom); assert.strictEqual(p.liens.length, 1); assert.strictEqual(p.controles.length, 1, 'aucun checkpoint ajouté'); assert(!D.verifierLiens(p, 216).length); assert(p.etapes[0].lien > 0 && p.etapes[0].coupe && !p.trou[p.etapes[0].entree]);
    const l = D.pisteLibre(F, 14), o = D.lieu(l, { ...F.elements[0], u: F.elements[0].u + 1 }); assert(Math.hypot(der(p)[0] - o.x, der(p)[1] - o.z) < 4, nom + ' : l\'arrivée reste où elle est posée');
    const v = pilote(p); assert.strictEqual(v.tours, 1, nom + ' : elle arrive'); assert.strictEqual(v.raccourcis, 0, 'passer d\'une route à l\'autre n\'est pas un raccourci'); pres(v.dist, p.L, 1, 'distance'); assert.strictEqual(pilote(p, true).tours, 1, nom + ' : sans checkpoint, elle peut filer droit vers l\'arrivée');
    assert(D.verifierLiens(mk(c, k, { strict: true }), 216).length, 'sans l\'herbe, il faut un saut'); }
  // Départ presque au bout : la première route est prise dans l'autre sens. Une route en l'air est signalée.
  { const c = { ...base, elements: [L('depart', A.length - 1.2)], libres: [avec(droite(0, -190, 0), L('arrivee', 0.5))] }, p = mk(c); assert(p.dz[p.depart] < -0.9 && (p.arrivee - p.depart) * p.pas > 200); assert.strictEqual(pilote(p).tours, 1); }
  { const F = droite(0, 190, 0); for (const q of F.points) q[2] = 30; assert.match(D.verifierLiens(mk({ ...base, libres: [avec(F, L('arrivee', 3))] }), 216)[0].texte, /en l'air/); }
  // Une route au milieu entre dans la course si elle porte un checkpoint ; les autres restent à part.
  { const c = { ...base, libres: [avec(droite(0, 380, 0), L('arrivee', 3)), droite(60, 0, 0), avec(droite(0, 190, 180), L('cp', 1.5))] }, k = D.enchainer(c), p = mk(c, k); assert.deepStrictEqual([k.pris, k.libres], [[c.libres[2], c.libres[0]], [c.libres[1]]]); assert.strictEqual(p.controles.length, 2); assert.strictEqual(p.liens.length, 2); const v = pilote(p); assert.strictEqual(v.tours, 1); assert.strictEqual(v.raccourcis, 0); }
  // Des boucles : elles s'ouvrent sans que la route bouge.
  const R = { points: D.forme('cercle', { longueur: 160 }, 0, 0), boucle: true, c0: 0, c1: 0, nom: 'assemblage', o: {} }, memeRoute = (p, P) => { const q = S.creerPiste(P, 14, true, { ouvert: false, doux: true, bords: true, elements: [], trace: true }); for (let i = 0; i < q.n; i++) { const k = D.proche(p, q.x[i], q.z[i]); assert(Math.hypot(p.x[k] - q.x[i], p.z[k] - q.z[i]) < 1.6, 'la boucle a bougé'); } };
  { const c = { ...base, points: R.points, ouvert: false, elements: [L('depart', 0)], libres: [avec(droite(200, 0, 90), L('arrivee', 3))] }, p = mk(c); memeRoute(p, R.points); assert(D.pret(p) && !p.tropSerre); pres(Math.hypot(p.x[p.depart] - R.points[0][0], p.z[p.depart] - R.points[0][1]), 0, 2.5, 'départ de la boucle'); assert.strictEqual(pilote(p, true).tours, 1); }
  { const c = { ...base, points: D.etoffer(droite(-200, 0, 90), 14), libres: [avec(R, L('arrivee', 4))] }, p = mk(c); memeRoute(p, R.points); assert(D.pret(p) && !p.tropSerre); assert.strictEqual(pilote(p).tours, 1); const b = { ...c, elements: [L('arrivee', 4)], points: R.points, ouvert: false }; assert.strictEqual(D.rangerLignes(b, plat(R.points, { ...b })), b, 'une arrivée seule reste sur la boucle'); }
  assert.strictEqual(D.enchainer({ ...base, libres: [droite(0, 190, 0)] }), null); assert.strictEqual(D.enchainer({ ...base, elements: [L('depart', 0), L('arrivee', 3)], libres: [avec(droite(0, 190, 0), L('cp', 1))] }), null, 'tout sur la même route : rien ne change'); }
// Genres de route : barrières et bosse au milieu. Ils suivent la route partout.
{ const G = q => [q[6] || 0, q[7] || 0], simple = [[0, 0], [0, 40], [0, 80], [0, 120]], b = D.enGenre(simple, [1, 1.2], P => D.ligne(P, { longueur: 100 }));
  assert(simple.every(q => q.length === 2)); assert.deepStrictEqual(b.map(G), [[0, 0], [0, 0], [0, 0], [1, 0], [1, 1.2], [1, 1.2], [1, 1.2]]); assert.deepStrictEqual(D.virage(b, { angle: 90, rayon: 40 }).slice(-3).map(G), [[1, 1.2], [1, 1.2], [1, 1.2]], 'la suite garde le genre');
  assert.deepStrictEqual(D.lirePoints(b), b); assert.deepStrictEqual(D.lirePoints([[0, 0, 0, 0, 0, 0, 5, 99], [0, 1], [0, 2], [0, 3]])[0].slice(6), [1, D.BOSSE]); assert(D.ligne(simple, { longueur: 50 }).every(q => q.length < 7), 'une route simple ne change pas');
  const o = { ouvert: true, doux: true, bords: true, elements: [], trace: true }, L = [0, 50, 100, 150, 200, 250].map(z => [0, z, 0, 0, 0, 0]), p = S.creerPiste(L, 14, true, o), i = p.place(1), j = p.place(4), Q = D.peindreSol(p, L, i, j, 13); assert.deepStrictEqual(Q.map(G), [[0, 0], [1, 1.2], [1, 1.2], [1, 1.2], [0, 1.2], [0, 0]]);
  assert.deepStrictEqual(D.peindreSol(S.creerPiste(Q, 14, true, o), Q, i, j, 10).slice(1, 4).map(G), [[0, 0], [0, 0], [0, 0]], 'le pinceau enlève'); const inv = D.inverser(Q, [], true).points, a = S.creerPiste(Q, 14, true, o), c = S.creerPiste(inv, 14, true, o); pres(a.gardes[0].reduce((s, v) => s + v, 0), c.gardes[1].reduce((s, v) => s + v, 0), 2, 'barrières à l\'envers'); assert.deepStrictEqual(D.inverser(inv, [], true).points, Q);
  const B = D.bloc(P => D.enGenre(P, [1, 1], P => D.ligne(P, { longueur: 60 })), 50, 50, 30); assert(B.points.every(q => q[6] === 1 && q[7] === 1)); const R = D.pisteLibre(B, 14); assert(R.murs.length && R.murs.every(q => [q.x, q.x2].every(x => x > 20 && x < 80)), 'barrière au-delà du bout');
  const I = D.inserer(L, [], 2, 0, P => D.enGenre(P, [1, 0], P => D.ligne(P, { longueur: 60 }))).points; assert.deepStrictEqual(I.map(q => q[6] || 0), [0, 0, 1, 1, 0, 0, 0, 0], 'après la pièce, la route redevient simple'); }
// Blocs cubiques : relecture, pose sur le sol, empilés, collés.
{ const [t] = D.lireCubes([{ t: 'tour', x: 9, z: -11, y: 2.2, l: 25, h: 999, c: 50 }, { t: 'rien', x: 0, z: 0 }, { t: 'cube', x: NaN, z: 0 }, null]); assert.deepStrictEqual(t, { t: 'tour', x: 8, z: -12, y: 2, l: 24, p: 24, h: D.HAUT, c: 6 }); assert.deepStrictEqual(D.lireCubes([t]), [t]); assert.deepStrictEqual(D.lireCubes('x'), []); assert.strictEqual(D.lireCubes(Array(999).fill(t)).length, D.MAX_CUBES);
  const [q, sol] = D.lireCubes([{ t: 'cube', x: 0, z: 0 }, { t: 'plateau', x: 0, z: 0, y: 4 }]), vise = (o, d) => { const r = D.placerCube(q, [sol], o, d); return [r.x, r.y, r.z]; };
  assert.deepStrictEqual(vise([100, 50, 100], [0, -1, 0]), [96, 0, 96], 'au sol'); assert.deepStrictEqual(vise([20, 50, 20], [0, -1, 0]), [16, 8, 16], 'dessus'); assert.deepStrictEqual(vise([90, 6, 20], [-1, 0, 0]), [40, 4, 16], 'à droite'); assert.deepStrictEqual(vise([-50, 6, 20], [1, 0, 0]), [-8, 4, 16], 'à gauche'); assert.deepStrictEqual(vise([20, 6, 90], [0, 0, -1]), [16, 4, 40], 'derrière'); assert.strictEqual(D.viserCube([sol], [90, 50, 20], [-1, 0, 0]), null);
  const p = S.creerPiste([[0, 0], [0, 100], [0, 200], [0, 300]], 14, true, { ouvert: true, elements: [], trace: true, cubes: D.lireCubes([{ t: 'tour', x: -8, z: 100 }]) }); assert.match(D.verifier(p, [], 300)[0].texte, /en travers/); }
// Un bassin lâché sur un autre se range contre lui, bord à bord ; une tour dans un bassin, non.
{ const [a, tour] = D.lireCubes([{ t: 'bassin', x: 0, z: 0 }, { t: 'tour', x: 0, z: 0 }]), vise = (q, l, x, z) => { const r = D.placerCube(q, l, [x, 100, z], [0, -1, 0]); return [r.x, r.y, r.z]; };
  assert.deepStrictEqual(vise(a, [a], 52, 24), [40, 0, 0]); assert.deepStrictEqual(vise(a, [a], 20, -4), [0, 0, -40]); assert.deepStrictEqual(vise(a, [a], 68, 24), [40, 0, 0]); assert.deepStrictEqual(vise(a, [a], 100, 20), [80, 0, 0]); assert.deepStrictEqual(vise(a, [a, { ...a, x: 4, z: -40 }], 64, 24), [40, 0, 0]); assert.deepStrictEqual(vise(tour, [a], 20, 20), [8, 0, 8]); assert.deepStrictEqual(vise(tour, [tour], 32, 12), [24, 0, 0]);
  const l = []; for (let k = 0; k < 9; k++) l.push(D.placerCube(a, l, [20 + k * 7, 100, 20 + k * 5], [0, -1, 0])); for (const q of l) for (const c of l) assert(q === c || q.x >= c.x + 40 || c.x >= q.x + 40 || q.z >= c.z + 40 || c.z >= q.z + 40); }
console.log('OK');
