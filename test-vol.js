// node test-vol.js : les IA sentent leur rotation en l'air et peuvent y freiner. Rien ne les y oblige : elles l'apprennent si c'est utile. Une IA d'avant garde sa conduite.
const S = require('./sim.js'), assert = require('assert');
let g = 5; const r = () => (g = g * 16807 % 2147483647) / 2147483647;
const P = [[0, -900, 0], [0, -500, 0], [0, 0, 0], [0, 500, 0], [0, 900, 0]], p = S.creerPiste(P, 14, true, { ouvert: true, elements: [], doux: true });
// Lâchées à 40 m de haut, en vrille à 3 rad/s, penchées de `i` (positif : à droite) : rend l'inclinaison à l'arrivée au sol, en degrés, et si elles ont freiné
const lacher = (cerveaux, i, sens, voir) => { const m = new S.Monde(p, S.AUTO, cerveaux, { duree: 9 }), fin = m.voitures.map(() => null), frein = m.voitures.map(() => false);
  for (const v of m.voitures) Object.assign(v, { x: 30, px: 30, y: 40, py: 40, a: 0, pa: 0, ux: 0, uy: 0, uz: 30, v: 30, nx: Math.sin(-i), ny: Math.cos(i), nz: 0, wx: 0, wy: 0, wz: 3 * sens, vrille: 3 * sens, roues: 0, vol: true, fa: NaN, vGaz: 1, gaz: 1 });
  for (let k = 0; k < 145; k++) { m.pas(); m.voitures.forEach((v, j) => { if (v.y > 2 && !v.mort) { fin[j] = Math.acos(S.borne(v.ny, -1, 1)) * 57.3; frein[j] ||= v.gaz < -1 / 3; } }); if (voir) voir(m); } return { fin, frein }; };

// Ce qu'elle sent : rien sur la route ; en l'air, si sa rotation la renverse ou la redresse, et à quel point elle est à plat. Un script reçoit la même chose en degrés.
{ const c = S.cerveauNeuf(7, 8, r, true), m = new S.Monde(p, S.AUTO, [c], { duree: 9 }), e = new Float64Array(64), sent = () => [...m.regarder(m.voitures[0], e).slice(16, 19)]; assert.deepStrictEqual(sent(), [0, 0, 0], 'sur la route, elle ne sent rien de plus');
  const v = m.voitures[0], d = S.DT; for (const sens of [1, -1]) for (const i of [0.5, -0.5, 2, -2]) { Object.assign(v, { vol: true, roues: 0, y: 40, a: 0, uy: 0, vrille: 3 * sens, wx: 0, wy: 0, wz: 3 * sens, nx: Math.sin(i), ny: Math.cos(i), nz: 0, fx: 0, fy: 0, fz: 1, fa: 0, vGaz: 0 }); const [vol, redresse, plat] = sent(); m.o.piloter = q => { assert(q.enLAir && Math.abs(Math.abs(q.rotation) - 172) < 1 && Math.abs(q.inclinaison - Math.abs(i) * 57.3) < 8); return { volant: 0, gaz: 0 }; }; m.pas(); m.pas();
    assert(vol === 1 && Math.abs(plat - Math.cos(i)) < 1e-9 && Math.sign(redresse) === Math.sign(v.ny - plat) && redresse, `elle sent mal sa rotation : ${sens} ${i}`); } }

// Elles l'apprennent : retomber à plat, d'où qu'elles partent. Il faut freiner au bon moment, ni avant ni après.
const C = [[2.2, 1], [-2.2, -1], [0.3, 1], [-0.3, -1], [1.2, 1], [-1.2, -1]]; let pop = Array.from({ length: 120 }, () => S.cerveauNeuf(7, 8, r, true)), moy;
for (let k = 0; k < 12; k++) { const R = C.map(([i, s]) => lacher(pop, i, s)), l = pop.map((c, j) => [R.reduce((t, q) => t + q.fin[j], 0) / C.length, c]).sort((a, b) => a[0] - b[0]); moy = l[0][0]; pop = S.evoluer(l.map(q => q[1]), 120, 0.35, r); }
assert(moy < 12, `elles devraient apprendre à retomber à plat : encore ${moy} degrés`);

// Une IA d'avant garde ses commandes du décollage. Convertie, elle prend les mêmes décisions sur la route, et un frein tenu au décollage le reste.
{ const c = S.cerveauNeuf(7, 8, r, true), w = []; for (let j = 0, k = 0; j < c.t[1]; j++) { w.push(...c.w.subarray(k, k + 17)); k += 20; } w.push(...c.w.subarray(c.t[1] * 20)); const vieille = { ...c, t: [16, 8, 8, 2], w: Float32Array.from(w) }, neuve = S.ouvrirHerbe(vieille); assert.strictEqual(neuve.t[0], 19);
  const e = Float64Array.from({ length: 64 }, (_, i) => i < 16 ? r() * 2 - 1 : 0); assert.deepStrictEqual([...S.penser(vieille, e)].slice(0, 2), [...S.penser(neuve, e)].slice(0, 2));
  lacher([vieille], 1, 1, m => assert(m.voitures[0].vGaz === 1 || m.voitures[0].y < 2)); }
console.log('OK');
