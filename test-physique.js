// node test-physique.js : le moteur physique. Aucune voiture ne passe dans le sol ni à travers une route, elles suivent la pente, basculent dans le vide et rebondissent sur les murs.
const S = require('./sim.js'), assert = require('assert');
const pres = (a, b, e, m) => assert(Math.abs(a - b) <= e, `${m} : ${a} au lieu de ${b}`);
const poser = (p, x, z, a, v, y = 0) => { // une voiture seule, sur l'herbe si y vaut 0
  const m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], { duree: 99 }), q = m.voitures[0]; Object.assign(q, { x, px: x, z, pz: z, a, pa: a, v, ux: Math.sin(a) * v, uz: Math.cos(a) * v, herbe: !y, y, py: y, vol: !!y }); return { m, v: q };
};
const LIGNE = (h, dev = 0) => [[0, -200, 0], [0, -100, h, 0, dev], [0, 0, h, 0, dev], [0, 100, h, 0, dev], [0, 200, h, 0, dev]], piste = (P, o) => S.creerPiste(P, 14, true, { ouvert: true, elements: [], doux: true, ...o });

// Au repos, sur chaque circuit et partout : les 4 roues touchent la route, et elle ne bouge pas toute seule.
for (const c of S.CIRCUITS) { const p = S.creerPiste(c.points, c.largeur, c.sauts, c), m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], { duree: 99 }), v = m.voitures[0];
  for (let i = 5; i < p.n - 25; i += 23) { if ([-3, -2, -1, 0, 1, 2, 3].some(k => p.trou[i + k])) continue; Object.assign(v, { idx: i, x: p.x[i], z: p.z[i], a: Math.atan2(p.dx[i], p.dz[i]), v: 0, mort: 0, bloque: 0 }); m.asseoir(v); for (let k = 0; k < 25; k++) m.pas([0, 0]); assert(!v.vol && v.roues >= 3 && Math.hypot(v.x - p.x[i], v.z - p.z[i]) < 0.3, `${c.nom}, morceau ${i} : elle devrait rester posée`); pres(v.y, S.hauteur(p, i, v.x, v.z), 0.15, c.nom + ', posée sur la route'); } }

// Dans tous les sens, sur des routes relevées, des sauts et dans l'herbe : les roues ne sont jamais sous la surface qu'elles viennent de quitter par le dessus.
let g = 11; const r = () => (g = g * 16807 % 2147483647) / 2147483647;
for (const n of [5, 8, 10]) { const c = S.CIRCUITS[n], p = S.creerPiste(c.points, c.largeur, c.sauts, c), m = new S.Monde(p, S.AUTO, Array.from({ length: 60 }, () => S.cerveauNeuf(7, 8, r, true)), { duree: 25, repeche: true }); let sous = 0, nb = 0;
  while (!m.fini) { m.pas(); for (const v of m.voitures) { assert(Number.isFinite(v.x + v.y + v.z + v.v + v.a + v.nx) && v.v < 130 && v.y > p.sol - 1.5, 'une voiture s\'échappe'); nb++; if (!v.vol && v.roues === 4 && Math.min(v.sol[0], v.sol[4], v.sol[8], v.sol[12]) < -0.06) sous++; } } assert(sous / nb < 0.002, `${c.nom} : roues enfoncées ${sous} fois sur ${nb}`); }

// Chute : elle atterrit sur le dessus d'un pont en venant du ciel, même très vite, et passe dessous en venant de l'herbe.
const pont = piste(LIGNE(8)); for (const h of [9, 20, 60]) { const { m, v } = poser(pont, 0, 20, 0, 20, h); for (let k = 0; k < 190; k++) m.pas([0, 0]); pres(v.y, 8, 0.1, 'atterrissage depuis ' + h + ' m'); }
{ const { m, v } = poser(pont, -20, 50, Math.PI / 2, 25); for (let k = 0; k < 70; k++) m.pas([0, 1]); assert(v.x > 15 && Math.abs(v.y) < 0.2, 'sous le pont, elle passe'); }

// Route relevée posée dans l'herbe : on y monte par le bas, et la caisse s'incline peu à peu avec elle.
const releve = piste(LIGNE(0, 40)); { const { m, v } = poser(releve, -16, 20, 0.5, 14); let pivot = 0; for (let k = 0; k < 110 && v.x < 2; k++) { const n = [v.nx, v.ny, v.nz]; m.pas([0, 1]); pivot = Math.max(pivot, Math.acos(Math.min(1, n[0] * v.nx + n[1] * v.ny + n[2] * v.nz))); }
  assert(!v.herbe && v.y > 3 && v.ny < 0.85, 'elle devrait monter sur la route relevée'); assert(pivot < 0.17, `elle s'incline d'un coup, de ${pivot * 57.3} degrés`); }

// En l'air, rien ne tourne la voiture : ni les commandes, ni l'air. Penchée au décollage, elle le reste ; couchée au sol, elle retombe sur ses roues.
{ const vol = (c, w = 0) => { const { m, v } = poser(piste(LIGNE(0)), 60, 0, 0, 30, 25), i = 1.2; Object.assign(v, { nx: Math.sin(i), ny: Math.cos(i), wz: w, uy: 6, roues: 0 }); let d = 0; for (let k = 0; k < 60; k++) { m.pas(c); assert(v.vol); d = Math.max(d, Math.acos(Math.min(1, v.nx * Math.sin(i) + v.ny * Math.cos(i))) * 57.3); }
    const vu = [v.x, v.y, v.z, v.a, v.nx, v.ny]; for (let k = 0; k < 250; k++) m.pas([0, 0]); return { d, vu, v }; }, rien = vol([0, 0]), tout = vol([1, -1]);
  assert.deepStrictEqual(tout.vu, rien.vu, 'les commandes agissent en l\'air'); assert(rien.d < 0.01, `elle tourne en l'air de ${rien.d} degrés`); const elan = vol([0, 0], 2).d; assert(elan < 7, `élan : ${elan} degrés`); assert(!rien.v.mort && !rien.v.vol && rien.v.ny > 0.99, 'elle devrait retomber sur ses roues'); }

// Sortie par un côté : les roues de ce côté sont dans le vide avant les autres, donc elle part en vrille vers l'extérieur, d'une vitesse constante, sans que les commandes y changent rien. Sur le toit, elle est perdue. Droit au bout d'un tremplin, aucune vrille.
{ const sortir = (cote, c = [0, 0]) => { const { m, v } = poser(piste(LIGNE(12)), 0, -40, cote * 0.2, 30, 12); Object.assign(v, { idx: m.piste.x.findIndex((x, i) => m.piste.z[i] > -40), vol: false }); m.asseoir(v); let tour = 0, vite = [], bas = 9; for (let k = 0; k < 250 && !v.mort; k++) { m.pas(v.vol ? c : [0, 0]); if (v.vol && v.vrille) { tour += v.vrille * S.DT; vite.push(v.vrille); } bas = Math.min(bas, v.y + 1.2 * Math.min(0, v.ny)); } return { tour: tour * 57.3, vite, v, bas }; };
  const d = sortir(1), g = sortir(-1); pres(d.tour, -g.tour, 4, 'vrille à droite et à gauche'); assert(Math.abs(d.tour) > 80 && Math.max(...d.vite) - Math.min(...d.vite) < 0.01, `vrille de ${d.tour}°`); assert(d.v.mort && d.v.ny < -0.2 && d.bas > -0.3, `elle devrait finir sur le toit, sans entrer dans le sol : ${d.v.ny}, ${d.bas}`); pres(sortir(1, [1, -1]).tour, d.tour, 0.01, 'les commandes agissent sur la vrille');
  const p = S.creerPiste([[0, -200, 0], [0, -100, 0], [0, 0, 6, 1], [0, 60, 6], [0, 200, 0]], 14, true, { ouvert: true, elements: [], doux: true, bords: true }), q = poser(p, 0, -100, 0, 40, 0); Object.assign(q.v, { herbe: false, idx: p.z.findIndex(z => z > -100) }); q.m.asseoir(q.v); let vol = 0; for (let k = 0; k < 200; k++) { q.m.pas([0, 0]); vol += q.v.vol; assert(!q.v.vrille, 'vrille en sautant tout droit'); } assert(vol > 10, 'elle devrait sauter'); }

// Le long du bord, deux roues dans le vide : elle bascule et tombe. Bien sur la route, non.
for (const [e, tombe] of [[7.5, false], [9.2, true]]) { const { m, v } = poser(pont, -e, 0, 0, 10, 8); v.idx = 100; m.asseoir(v); for (let k = 0; k < 90; k++) m.pas([0, 0.1]); assert.strictEqual(v.y < 4, tombe, `à ${e} m du milieu`); }

// Piliers : ils arrêtent la voiture.
{ const q = S.piliers(pont, 0, pont.n).find(q => q[1] > 0), { m, v } = poser(pont, q[0], q[1] - 20, 0, 20); for (let k = 0; k < 100; k++) m.pas([0, 0]); assert(v.z < q[1] - 2.5 && v.v < 5, 'elle devrait buter contre le pilier'); }

// Turbos tournés : tout droit il lance, à contresens il freine, de travers il pousse du côté où il pointe.
{ const essai = a => { const { m, v } = poser(piste(LIGNE(0), { elements: [{ t: 'turbo', u: 2, e: 0, l: 8, ...(a && { a }) }] }), 0, -15, 0, 30); let vMax = 0; for (let k = 0; k < 50; k++) { m.pas([0, 0]); vMax = Math.max(vMax, v.v); } return { x: v.x, v: v.v, vMax }; };
  const droit = essai(0), contre = essai(180), d = essai(90), g = essai(-90), rien = essai(1); assert(droit.vMax > 39, 'lancée à ' + droit.vMax); pres(rien.vMax, droit.vMax, 0.5, 'presque droit'); assert(contre.v < 15, 'freinée à ' + contre.v); assert(Math.abs(droit.x) < 0.01); assert(d.x < -2 && g.x > 2, `poussée de côté : ${d.x}, ${g.x}`); pres(d.x, -g.x, 0.02, 'symétrique'); }

// Route en mur : à 90°, lancée, elle roule dessus à plat contre la route ; au pas, elle glisse vers le bas et finit dans l'herbe.
const vertical = (d, o) => piste([0, 0, 0, d * 0.33, d * 0.66, d, d, d, d, d * 0.66, d * 0.33, 0, 0].map((a, k) => [0, k * 40, 0, 0, a]), { bords: true, ...o });
const suivre = (p, i, v0, n, cible = 0, pas = () => {}, auto = {}) => { // une voiture qui suit la route à `cible` m du milieu, à la vitesse v0
  const { m, v } = poser(p, 0, 0, 0, v0); m.auto = { ...S.AUTO, ...auto }; [v.x, v.y, v.z] = S.lieu(p, i, cible); Object.assign(v, { px: v.x, py: v.y, pz: v.z, a: Math.atan2(p.dx[i], p.dz[i]), idx: i, herbe: false }); m.asseoir(v);
  for (let k = 0; k < n; k++) { const j = v.idx, c = p.ch ? p.ch[j] : 1, d = p.dev[j], R = m.repere(v), e = S.lateral(p, j, v.x, v.y, v.z) - cible, t = ((p.dx[j] * R.fz - p.dz[j] * R.fx) * c - d * R.fy) / Math.hypot(c, d); m.pas([S.borne(-e * 0.05 - t * 2, -1, 1), v.v < v0 ? 1 : 0]); pas(v, k); }
  return v;
};
for (const d of [90, -90, 75]) { const p = vertical(d); let penche = 0, loin = 0, air = 0;
  suivre(p, 5, 40, 560, 0, v => { penche = Math.max(penche, Math.acos(v.ny) * 57.3); loin = Math.max(loin, Math.abs(S.lateral(p, v.idx, v.x, v.y, v.z))); air += v.vol; }); assert(penche > Math.abs(d) - 1.5 && loin < 2.5 && !air, `mur à ${d}° : inclinée à ${penche}°, à ${loin} m du milieu, ${air} pas en l'air`);
  const v = suivre(p, Math.round(240 / p.pas), 6, 240); assert(v.y < 2 && Math.abs(v.nx) < 0.5, `au pas sur un mur à ${d}°, elle devrait glisser en bas : ${v.y}`); }
// Sans les sauts, un virage serré pris du mauvais côté d'une route penchée ne se prend plus à toute vitesse comme sur un rail : trop vite, elle est éjectée ; à bonne vitesse, elle passe ; dans le bon sens, la route la tient.
{ const E = require('./editeur.js'); let P = E.ligne([[0, 0, 0], [0, 20, 0], [0, 40, 0], [0, 60, 0]], { longueur: 60 }); P = E.composees.mur(P, { angle: 140, rayon: 50, devers: 75 }, 1); P.pop(); const fin = P.length; P = E.ligne(E.virage(P, { angle: -90, rayon: 20, devers: -75 }), { longueur: 60 });
  const p = S.creerPiste(P, 14, false, { ouvert: true, elements: [], doux: true, bords: true }), virage = p.place(fin - 1); for (const [v0, passe] of [[57, false], [40, false], [20, true]]) { let max = 0; const v = suivre(p, 12, v0, Math.round(20000 / v0), 0, v => { max = Math.max(max, v.idx); });
    assert(max > virage - 4, `perdue trop tôt à ${v0} m/s : ${max}, virage à ${virage}`); assert.strictEqual(max > virage + 15, passe, `virage serré à ${v0} m/s, morceau ${max}`); } }
// En ligne droite, une route qui se penche puis se redresse n'éjecte personne, même à fond.
{ const E = require('./editeur.js'); let P = E.ligne([[0, 0, 0], [0, 20, 0], [0, 40, 0], [0, 60, 0]], { longueur: 60 }); for (const s of [1, -1]) P = E.ligne(E.composees.mur(P, { longueur: 40, devers: 40 }, s), { longueur: 40 }); const p = S.creerPiste(P, 14, false, { ouvert: true, elements: [], doux: true, bords: true });
  let max = 0; suivre(p, 12, 57, 400, 0, v => { max = Math.max(max, v.idx); assert(!v.mort, 'éjectée en ligne droite, morceau ' + v.idx); }); assert(max >= p.arrivee, 'elle devrait arriver au bout : ' + max + ' sur ' + p.n); }
// On ne traverse pas une route en mur, ni par devant ni par derrière.
for (const s of [-1, 1]) { const { m, v } = poser(vertical(90), s * 20, 240, -s * Math.PI / 2, 30); let k = 0; for (; k < 120; k++) m.pas([0, 1]); assert(v.x * s > 0, `route en mur traversée par ${s < 0 ? 'devant' : 'derrière'} : ${v.x}`); }

// Murs posés : ils arrêtent, quels que soient l'angle, la vitesse et le mode ; à côté ou par-dessus, on passe.
for (const sauts of [true, false]) for (const a of [90, 60]) for (const v0 of [15, 40, 80]) { const p = S.creerPiste(LIGNE(0), 14, sauts, { ouvert: true, elements: [{ t: 'mur', u: 2, e: 0, l: 30, a, h: 2 }] }), { m, v } = poser(p, 0, -30, 0, v0); if (!sauts) { v.herbe = false; v.idx = Math.round(170 / p.pas); m.asseoir(v); } for (let k = 0; k < 100 && !v.mort; k++) { m.pas([0, 1]); if (Math.abs(v.x) > 12) break; assert(v.z < v.x * -Math.tan((90 - a) / 57.3) + 1.5, `mur traversé à ${v0} m/s, tourné de ${a}°, sauts ${sauts} : ${v.x} ${v.z}`); } }
{ const p = piste(LIGNE(0), { elements: [{ t: 'mur', u: 2, e: 5, l: 60, h: 1 }] }); { const { m, v } = poser(p, 0, -30, 0.25, 25); for (let k = 0; k < 90; k++) { m.pas([0, 0.6]); if (Math.abs(v.z) < 28) assert(v.x > -4.3, 'à travers le mur du bord : ' + v.x); } }
  { const { m, v } = poser(p, 0, -30, 0, 30); for (let k = 0; k < 90; k++) m.pas([0, 0.5]); assert(v.z > 10 && v.v > 25, 'à côté du mur, elle passe'); } { const { m, v } = poser(p, -20, 0, Math.PI / 2, 30, 4); v.uy = 4; for (let k = 0; k < 40; k++) m.pas([0, 0]); assert(v.x > 0, 'au-dessus du mur, elle passe'); }
  assert(S.rayon(p, 0, 0, -Math.PI / 2) < 5.5, 'les rayons voient le mur'); }

// Routes à part : on roule dessus, on passe dessous, et le circuit ne change pas.
{ const E = require('./editeur.js'), F = { points: [[60, -100, 0], [60, -50, 0], [60, 0, 6], [60, 50, 6], [60, 100, 6]], c0: 0, c1: 0, nom: 'ligne', o: {} }, q = E.pisteLibre(F, 14, 0, 0), sans = piste(LIGNE(0)), p = piste(LIGNE(0), { annexes: [q] }); assert.strictEqual(p.n, sans.n);
  { const { m, v } = poser(p, 60, -120, 0, 25); let mou = 0; for (let k = 0; k < 260 && v.z < 55; k++) { m.pas([0, 1]); if (v.z > -40 && v.z < 60) mou += v.mou; } assert(v.z > 50 && Math.abs(v.y - 6) < 0.3 && !mou && v.annexe === q, `sur la route à part : ${v.z} ${v.y} ${mou}`); }
  { const { m, v } = poser(p, 30, 70, Math.PI / 2, 30); for (let k = 0; k < 80; k++) m.pas([0, 1]); assert(v.x > 72 && v.y < 0.3, 'sous la route à part, elle passe : ' + v.x); } }

// Ce qui est posé sur une route à part agit comme sur le circuit : turbo, bloc, mur, sol, obstacle mobile.
{ const E = require('./editeur.js'), F = l => ({ points: [[60, -100, 0], [60, 0, 0], [60, 100, 0], [60, 200, 0]], c0: 0, c1: 0, elements: l }), aller = (l, sol) => { const f = F(l); if (sol) f.points[1][3] = sol; const p = piste(LIGNE(0), { annexes: [E.pisteLibre(f, 14)] }), { m, v } = poser(p, 60, -80, 0, 30); let vMax = 0; for (let k = 0; k < 500 && v.z < 180 && !v.mort; k++) { m.pas([0, 1]); vMax = Math.max(vMax, v.v); } return { m, v, vMax }; }, rien = aller([]);
  assert(rien.v.z > 180 && rien.v.annexe, 'sans rien, elle passe'); assert(aller([{ t: 'super', u: 1, e: 0, l: 8 }]).vMax > rien.vMax + 5, 'le turbo pousse'); assert(aller([{ t: 'bloc', u: 1.5, e: 0, l: 4 }]).v.z < 160, 'le bloc arrête');
  const mur = aller([{ t: 'mur', u: 1.5, e: 0, l: 12, h: 3, a: 90 }]); assert(mur.v.z < 160, 'le mur arrête : ' + mur.v.z); assert(aller([{ t: 'tourniquet', u: 1.5, e: 0, l: 12, v: 10 }]).m.mobiles.length === 1); assert(aller([], 4).vMax < rien.vMax, 'la boue ralentit'); }

// Tout à la fois, avec des IA au hasard : rien ne s'échappe et personne ne finit sous l'herbe. À pleine vitesse, un virage vertical se prend sans lâcher la route.
{ const E = require('./editeur.js'); let P = E.ligne([[0, 0, 0], [0, 20, 0], [0, 40, 0], [0, 60, 0]], { longueur: 60 }); P = E.ligne(E.composees.mur(P, { angle: 180, rayon: 60, devers: 90 }, 1), { longueur: 60 });
  const F = E.bloc(P => E.composees.mur(P, { longueur: 60, devers: 90 }, -1), 90, 60, 20), elements = [{ t: 'mur', u: 3, e: 3, l: 8, a: 70, h: 2 }, { t: 'mur', u: 2, e: -8, l: 90, h: 1 }, { t: 'mur', u: 9, e: 40, l: 60, h: 3 }, { t: 'turbo', u: 8, e: 0, l: 8, a: 20 }, { t: 'bloc', u: 9, e: 3, l: 3 }], o = { ouvert: true, doux: true, bords: true };
  for (const sauts of [true, false]) { const p = S.creerPiste(P, 14, sauts, { ...o, elements, annexes: [E.pisteLibre(F, 14, 0)] }), m = new S.Monde(p, S.AUTO, Array.from({ length: 80 }, () => S.cerveauNeuf(7, 8, r, sauts)), { duree: 25, repeche: true });
    while (!m.fini) { m.pas(); for (const v of m.voitures) assert(Number.isFinite(v.x + v.y + v.z + v.v + v.a + v.nx + v.fx) && v.v < 130 && v.y > p.sol - 1.5 && v.y < 60, `une voiture s'échappe : ${[v.x, v.y, v.z, v.v]}`); } }
  for (const v0 of [25, 60, 75]) { const p = S.creerPiste(P, 14, true, { ...o, elements: [] }), i = p.place(5) - 8; let air = 0, penche = 0; const v = suivre(p, i, v0, 10000 / v0, 0, v => { air += v.vol; penche = Math.max(penche, Math.acos(v.ny) * 57.3); }, { vitesseMax: 110 }); assert(!air && !v.herbe && penche > 88, `virage vertical à ${v0} m/s : ${air} pas en l'air, ${penche}°, ${v.herbe}`); } }
// Plaques, obstacles fixes et mobiles : une voiture va tout droit sur 600 m.
{ const droit = (elements, cmd = [0, 1], sauts = true) => { const p = S.creerPiste([[0, 0], [0, 100], [0, 200], [0, 300], [0, 400], [0, 600]], 14, sauts, { ouvert: true, doux: true, bords: true, elements }), m = new S.Monde(p, S.AUTO, [{ humain: true }], { duree: 99 }), v = m.voitures[0], vit = []; for (let i = 0; i < 700 && !v.mort && !v.arrivee; i++) { m.pas(cmd); vit[Math.floor(v.z / 10)] ||= v.v; } return { v, m, p, a: z => vit[z / 10] }; };
  const pl = t => droit([{ t, u: 1, e: 0, l: 14 }]), rien = droit([]);
  assert(pl('super').a(200) > pl('turbo').a(200) + 10 && pl('turbo').a(200) > rien.a(200) + 5, 'super turbo'); assert(pl('moteur').a(200) < rien.a(100), 'moteur coupé'); assert(Math.abs(pl('regule').a(150) - pl('regule').a(110)) < 0.1, 'vitesse bloquée'); assert(pl('ralenti').a(150) <= 30.1, 'ralenti');
  assert.strictEqual(droit([{ t: 'moteur', u: 1, e: 0, l: 14 }, { t: 'reinit', u: 1.1, e: 0, l: 14 }]).a(200) > pl('moteur').a(200) + 5, true, 'remise à zéro');
  const file = t => { const q = droit([{ t, u: 0.2, e: 0, l: 14 }], [0.1, 1]); return Math.abs(q.v.x); }; assert(file('volant') !== file('reinit'), 'plus de direction');
  // Un réacteur allonge un saut, à contresens il le raccourcit.
  const saut = E => { const p = S.creerPiste([[0, 0], [0, 100], [0, 140, 6, 1], [0, 200, 1], [0, 500]], 14, true, { ouvert: true, doux: true, bords: true, elements: E }), m = new S.Monde(p, S.AUTO, [{ humain: true }], { duree: 20 }), v = m.voitures[0]; v.v = 40; for (let i = 0; i < 400 && !v.mort; i++) m.pas([0, 1]); return v.plusLongVol; };
  assert(saut([{ t: 'reacteur', u: 0.9, e: 0, l: 14 }]) > saut([]) * 1.4 && saut([{ t: 'reacteur', u: 0.9, e: 0, l: 14, a: 180 }]) < saut([]) * 0.9, 'réacteur');
  // Rien ne se traverse, et ce qui est à côté ne gêne pas.
  for (const [t, o] of [['poteau', {}], ['bumper', {}], ['quilles', { l: 18, e: 3.5 }], ['passage', { e: 4 }], ['chicanes', { l: 40 }], ['tourniquet', {}], ['mobile', { l: 7, v: 1e9 }]]) for (const sauts of [true, false]) { const q = droit([{ t, u: 1.5, e: 0, ...o }], [0, 1], sauts); assert(q.p.murs.length + q.p.ronds.length + (q.p.mobiles || []).length > 0); assert(!(Math.abs(q.v.x) < 0.5 && q.v.z > 160), t + ' traversé'); }
  for (const [t, o] of [['poteau', { e: 5 }], ['bumper', { e: 6 }], ['passage', {}], ['barrieres', {}], ['mobile', { e: 40 }]]) assert.strictEqual(droit([{ t, u: 1.5, e: 0, ...o }]).a(300), rien.a(300), t + ' gêne à tort');
  // Les IA voient les obstacles qui bougent, et une course se rejoue à l'identique.
  const m = droit([{ t: 'mobile', u: 1.5, e: 0, l: 7, v: 6 }]).m, v = { ...m.voitures[0], x: 0, z: 120, y: 0, a: 0, vol: false, herbe: false, cerveau: { angles: [0], touches: false } }; S.placerMobile(m.mobiles[0], 0); const vu = m.regarder(v, new Float64Array(64))[0] * 100; assert(vu > 25 && vu < 32, 'mur mobile vu à ' + vu); S.placerMobile(m.mobiles[0], 1.5); assert(m.regarder(v, new Float64Array(64))[0] * 100 <= vu + 80);
  const E = [{ t: 'tourniquet', u: 1.2, e: 0, l: 11, v: 15 }, { t: 'mobile', u: 2.2, e: 0, l: 6, v: 4 }]; assert.deepStrictEqual([droit(E).v.x, droit(E).v.z], [droit(E).v.x, droit(E).v.z]); }
// Tunnels et décors : dedans on roule comme dehors, et rien ne se traverse.
{ const T = Object.keys(S.TUNNELS), essai = (elements, P, avant, cmd = [0, 1], n = 700) => { const p = S.creerPiste(P, 14, true, { ouvert: true, doux: true, bords: true, elements }), m = new S.Monde(p, S.AUTO, [{ humain: true }], { duree: 99 }), v = m.voitures[0], t = []; if (avant) avant(v, m); for (let i = 0; i < n && !v.mort && !v.arrivee; i++) { m.pas(cmd); t.push([v.x, v.y, v.z, v.v]); } return { p, v, t }; };
  const plat = [[0, 0], [0, 100], [0, 200], [0, 300], [0, 400], [0, 600]], bosse = [[0, 0], [0, 100], [0, 140, 5], [0, 180], [0, 300], [0, 600]], rien = essai([], plat);
  const vole = (v, m) => { Object.assign(v, { x: 0, y: 40, z: 150, vol: true, roues: 0, ux: 0, uy: 0, uz: 25, v: 25 }); };
  for (const t of T) {
    const q = [{ t, u: 2, e: 0, l: 160, h: 8 }]; assert.deepStrictEqual(essai(q, plat).t, rien.t, t + ' gêne à tort');
    const dur = essai(q, plat, null, [0.12, 1]), libre = essai([], plat, null, [0.12, 1]); if (t !== 'anneaux') { assert(Math.abs(dur.t.filter(s => s[2] > 125 && s[2] < 270).reduce((a, s) => Math.max(a, Math.abs(s[0])), 0)) < 8.6, t + ' : mur traversé'); assert(Math.max(...libre.t.map(s => Math.abs(s[0]))) > 12); }
    const bas = essai([{ t, u: 2, e: 0, l: 120, h: 5 }], bosse, v => { v.v = 60; }), haut = essai([], bosse, v => { v.v = 60; }); const mm = q => Math.max(...q.t.filter(s => s[2] > 142 && s[2] < 200).map(s => s[1] - Math.max(0, 5 * (1 - (s[2] - 140) / 40)))); if (t !== 'anneaux') { assert(mm(haut) > 4.5, 'le saut est assez haut : ' + mm(haut)); assert(mm(bas) < 4.6, `${t} : plafond traversé, ${mm(bas)}`); }
    if (t !== 'anneaux') { const pose = essai(q, plat, vole, [0, 0], 130), sol = essai([], plat, vole, [0, 0], 130); assert(Math.min(...pose.t.slice(0, 130).filter(s => s[2] < 275).map(s => s[1])) > 8.3, t + ' : on passe à travers son toit'); assert(Math.min(...sol.t.map(s => s[1])) < 1); }
  }
  const p = essai([{ t: 'tunnel', u: 2, e: 0, l: 100, h: 10 }], [[0, 0], [0, 100], [0, 180, 4, 1], [0, 220, 2], [0, 300], [0, 600]]).p; assert.strictEqual(p.tunnels[0].suites.filter(l => l.length > 1).length, 2, 'un tunnel s\'ouvre au-dessus d\'un trou');
  for (const t of Object.keys(S.DECORS)) { const o = { t, u: 2, e: 0, l: 20, h: 8 }; if (S.DECORS[t].rangee) { assert.deepStrictEqual(essai([{ ...o, l: 120 }], plat).t, rien.t); continue; } const q = essai([o], plat); assert(!(Math.abs(q.v.x) < 0.3 && q.v.z > 210), t + ' traversé'); assert.deepStrictEqual(essai([{ ...o, e: 30 }], plat).t, rien.t, t + ' gêne à tort'); assert(q.p.decors.length === 1); }
  const rang = S.creerPiste([[0, 0], [0, 200], [25, 230], [50, 200], [50, 0], [25, -30]], 14, true, { elements: [{ t: 'allee', u: 0.5, e: 0, l: 120, h: 9 }] }); for (const q of rang.decors) for (let i = 0; i < rang.n; i++) assert(Math.hypot(q.x - rang.x[i], q.z - rang.z[i]) > rang.demi[i] + 3, 'un arbre sur la route'); }
console.log('OK');
