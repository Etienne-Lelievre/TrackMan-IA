// node test-portes.js : l'arrivée et les checkpoints se valident sous l'arche, ni à côté, ni au-dessus, ni avant ou après. Et l'arche est solide.
const S = require('./sim.js'), assert = require('assert');
const passe = (dev, cote, haut) => { // une voiture lancée à travers le checkpoint, à `cote` m du milieu et `haut` m au-dessus de la route, mesurés le long de l'arche
  const p = S.creerPiste([-200, -100, 0, 100, 200].map(z => [0, z, 20, 0, dev]), 14, true, { ouvert: true, doux: true, elements: [{ t: 'cp', u: 2 }] }), m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], { duree: 9 }), v = m.voitures[0], c = p.controles[1], a = Math.atan(p.dev ? p.dev[c] : 0);
  const e = cote * Math.cos(a) + haut * Math.sin(a), y = p.h[c] - cote * Math.sin(a) + haut * Math.cos(a), x = p.x[c] - p.dz[c] * e, z = p.z[c] + p.dx[c] * e;
  Object.assign(v, { idx: c, vol: true, x: x + p.dx[c] / 2, z: z + p.dz[c] / 2, px: x - p.dx[c] / 2, pz: z - p.dz[c] / 2, y, py: y }); m.voler(v, c, Math.abs(e)); return v.etape === 1;
};
for (const dev of [0, 40, -40]) for (const s of [-1, 1]) {
  const bord = 7 / Math.cos(dev * Math.PI / 180) + S.PORTE.cote; // la face intérieure du poteau
  for (const [cote, haut, oui] of [[0, 0, true], [s * (bord - 0.1), 0, true], [s * (bord + 0.1), 0, false], [0, S.PORTE.haut - 0.7, true], [0, S.PORTE.haut + 0.1, false], [0, -1.5, false]])
    assert.strictEqual(passe(dev, cote, haut), oui, `dévers ${dev}, à ${cote.toFixed(1)} m du milieu et ${haut.toFixed(1)} m de haut`);
}

// Sans les sauts, en course : même après des sorties et des remises en piste devant un bloc, le tour compte sur la ligne (une voiture fait 1,2 m par calcul).
{ const c = S.CIRCUITS[11], p = S.creerPiste(c.points, c.largeur, c.sauts, c), m = new S.Monde(p, S.AUTO, Array.from({ length: 12 }, () => S.cerveauNeuf(7, 8)), { duree: 90, repeche: true, piloter: () => {
    const j = (v.idx + 11) % p.n, a = v.a - Math.atan2(p.x[j] - v.x, p.z[j] - v.z); return { volant: Math.atan2(Math.sin(a), Math.cos(a)) * (1 + v.id / 8), gaz: v.v > 24 + v.id ? 0 : 1 };
  } }), regarder = m.regarder, boucler = m.boucler; let v, tours = 0;
  m.regarder = function (q, s) { v = q; return regarder.call(this, q, s); };
  m.boucler = function (q, a) { const d = (q.x - p.x[0]) * p.dx[0] + (q.z - p.z[0]) * p.dz[0]; tours++; assert(Math.abs(d) < 2, `tour compté à ${d.toFixed(1)} m de la ligne`); return boucler.call(this, q, a); };
  while (!m.fini) m.pas(); assert(tours > 10 && m.voitures.some(q => q.sorties && q.tours)); }

// Les arches sont solides : lancées de partout, à plat et en dévers, aucune voiture n'entre dans un poteau.
{ let g = 7, touches = 0; const r = () => (g = g * 16807 % 2147483647) / 2147483647, C = S.CAISSE, borne = S.borne;
  for (const dev of [0, 35, -35]) { const p = S.creerPiste([-200, -100, 0, 100, 200].map(z => [0, z, dev ? 12 : 0, 0, dev]), 14, true, { ouvert: true, doux: true, elements: [{ t: 'cp', u: 2 }] }), c = p.controles[1], A = p.arches[1];
    for (let k = 0; k < 150; k++) { const m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], { duree: 9 }), v = m.voitures[0], cote = r() < 0.5 ? -1 : 1, poteau = cote * (A.bord + 0.4);
      // sur la route, ou dans l'herbe quand la route y est posée ; elle vise le poteau à 2 m près
      const e = dev ? (r() * 2 - 1) * 6 : (r() * 2 - 1) * 25, sens = r() < 0.5 ? -1 : 1, i = c - sens * 12, [x, y, z] = S.lieu(p, i, e), bx = p.x[c] - p.dz[c] * poteau * A.U[0] / (-p.dz[c] || 1) + (r() * 4 - 2), a = Math.atan2(bx - x, p.z[c] - z), u = 15 + r() * 60; if (Math.abs(e) > 8.6 && !dev) Object.assign(v, { herbe: true });
      Object.assign(v, { idx: i, x, z, px: x, pz: z, a, pa: a }); if (!v.herbe) m.asseoir(v); else Object.assign(v, { y: 0, py: 0 }); v.v = u; v.ux = Math.sin(a) * u; v.uz = Math.cos(a) * u; let choc = false;
      for (let t = 0; t < 90 && !v.mort; t++) { const avant = v.v; m.pas([r() * 2 - 1, 1]); if (v.v < avant - 3) choc = true; const R = m.repere(v);
        for (const s of [-1, 1]) { const w = s * (A.bord + 0.4), G = [A.x + A.U[0] * w - v.x, A.y + A.U[1] * w - v.y, A.z + A.U[2] * w - v.z], q = (a, b, c) => G[0] * a + G[1] * b + G[2] * c, nh = A.N[0] * v.nx + A.N[1] * v.ny + A.N[2] * v.nz, h = borne((0.6 - q(v.nx, v.ny, v.nz)) / nh, 0, 6.3); for (let j = 0; j < 3; j++) G[j] += A.N[j] * h; if (Math.abs(q(v.nx, v.ny, v.nz) - 0.6) > 0.5) continue;
          const f = q(R.fx, R.fy, R.fz), d = q(R.rx, R.ry, R.rz), libre = Math.hypot(f - borne(f, -C.nez, C.nez), d - borne(d, -C.flanc, C.flanc)); assert(libre > 0.15, `dévers ${dev}, essai ${k} : le poteau entre de ${(0.4 - libre).toFixed(2)} m dans la voiture`); } }
      if (choc) touches++; } }
  assert(touches > 150, 'trop peu de chocs : ' + touches); }

// Au milieu, l'arche ne gêne pas ; en l'air, le bandeau arrête la voiture ; une arche sur un pont ne gêne pas celle qui passe dessous.
{ const essai = (h, x, y, uz) => { const p = S.creerPiste([-200, -100, 0, 100, 200].map(z => [0, z, Math.abs(z) < 200 ? h : 0]), 14, true, { ouvert: true, doux: true, elements: [{ t: 'cp', u: 2 }] }), m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], { duree: 9 }), v = m.voitures[0], c = p.controles[1];
    Object.assign(v, { idx: c - 4, x, px: x, z: p.z[c] - 8, pz: p.z[c] - 8, y, py: y, a: 0, pa: 0, v: uz, uz, vol: y > h, herbe: y < h }); for (let k = 0; k < 30; k++) m.pas([0, 1]); return v.z - p.z[c]; };
  assert(essai(0, 0, 0, 40) > 10, 'elle devrait passer sous l\'arche'); assert(essai(0, 5, 0, 40) > 10); assert(essai(0, 0, 7, 40) < -2, 'le bandeau devrait l\'arrêter'); assert(essai(0, 0, 12, 40) > 10, 'elle devrait passer au-dessus'); assert(essai(12, 7.8, 0, 40) > 10, 'elle devrait passer sous le pont'); }

// Sans les sauts aussi, une voiture en vol doit passer sous l'arche, arrivée ou checkpoint. Au-dessus, elle est éliminée, ou en course remise en piste avant l'arche.
for (const ouvert of [true, false]) for (const quoi of ['arrivee', 'cp']) for (const [haut, oui] of [[0, true], [3, true], [9, false], [30, false]]) for (const repeche of [false, true]) {
  const c = S.CIRCUITS[0], p = ouvert ? S.creerPiste([-200, -100, 0, 100, 200].map((z, k) => [0, z, k * 6]), 14, false, { ouvert, doux: true, elements: [{ t: 'cp', u: 2 }] }) : S.creerPiste(c.points.map(q => [q[0], q[1], 0]), 14, false, { elements: [{ t: 'cp', u: 4 }] });
  const m = new S.Monde(p, S.AUTO, [{ angles: S.anglesVue(7), humain: true }], { duree: 9, repeche }), v = m.voitures[0], fin = quoi === 'arrivee', k = fin ? p.arrivee : p.controles[1], i = (k - 6 + p.n) % p.n, [x, y, z] = S.lieu(p, i, 0), pente = (p.h[k] - p.h[i]) / 12 * 40;
  const vise = fin ? p.L : ((k - p.depart + p.n) % p.n) * p.pas, a = Math.atan2(p.dx[k], p.dz[k]);
  Object.assign(v, { idx: i, x, y: y + haut, z, px: x, py: y + haut, pz: z, a, pa: a, v: 40, ux: p.dx[i] * 40, uy: pente + (haut ? 3 : 0), uz: p.dz[i] * 40, vol: haut > 0, dist: vise - 12, etape: fin ? 1 : 0 });
  for (let t = 0; t < 25 && !v.mort && !v.sorties; t++) m.pas([0, 0]);
  const dit = `${ouvert ? 'ouvert' : 'boucle'}, ${quoi}, à ${haut} m de haut`; assert.strictEqual(fin ? v.tours === 1 : v.etape === 1, oui, dit); assert.strictEqual(!!v.sorties, !oui, dit);
  if (!oui) assert(repeche ? !v.mort && v.dist < vise - 10 && S.devant(p, k, v.x, v.y, v.z) < -10 : v.mort && v.dist < vise, dit + ' : elle devrait être ' + (repeche ? 'remise avant l\'arche' : 'éliminée'));
}
console.log('OK');
