/* Les opérations de l'éditeur de circuit : pièces, transformations, sauts, relecture.
   Aucun accès à la page ici : ce fichier tourne aussi sous Node (voir test-editeur.js).
   Un point : [x, z, hauteur, sol jusqu'au suivant, dévers, largeur, barrières jusqu'au suivant, bosse au milieu (négative : un creux), hauteur du looping jusqu'au suivant], les derniers seulement s'ils servent, voir creerPiste dans sim.js. */
'use strict';
(function (G) {
  const S = G.Sim || require('./sim.js'), { borne } = S, RAD = Math.PI / 180, MAX_POINTS = 300, LIMITE = 1500, HAUT = 80, DEVERS = 90, BOSSE = 2.5, CREUX = 4;
  const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100; // r2 : un lot avance par quarts de mètre, ses routes ne doivent pas se décaler de ses blocs
  const point = (x, z, h = 0, sol = 0, devers = 0, largeur = 0, genre) => [r1(borne(x, -LIMITE, LIMITE)), r1(borne(z, -LIMITE, LIMITE)), r1(borne(h, 0, HAUT)), sol, devers, largeur, ...(genre || [])];
  // Le genre d'une route : [barrières, bosse au milieu], ou rien pour une route simple. Un looping s'y ajoute, mais il reste au point où il commence : avecGenre garde celui de q, et ne prend jamais celui d'un autre.
  const genre = q => q[6] || q[7] || q[8] ? [q[6] ? 1 : 0, borne(q[7] || 0, -CREUX, BOSSE), ...(q[8] ? [borne(q[8], ...S.LOOPING)] : [])] : [], six = q => { const n = q.slice(0, 6); while (n.length < 6) n.push(0); return n; }, avecGenre = (q, g) => { const n = six(q); return [...n, ...genre([...n, g[0], g[1], q[8]])]; };
  const avecLooping = (q, h) => { const n = six(q); return [...n, ...genre([...n, q[6], q[7], h])]; }; // h : sa hauteur, 0 pour l'enlever

  /* ---------- Relecture d'un circuit enregistré ou importé ---------- */
  function lirePoints(l) { // null si illisible
    if (!Array.isArray(l) || l.length < 4 || l.length > MAX_POINTS || !l.every(q => Array.isArray(q) && q.length >= 2 && q.every(Number.isFinite))) return null;
    return l.map(q => { const p = [...q.slice(0, 6), ...genre(q)]; if (p[3] && !(p[3] === 1 || S.SOLS[p[3]])) p[3] = 0; if (p[4]) p[4] = borne(p[4], -DEVERS, DEVERS); if (p[5]) p[5] = borne(p[5], 6, 40); return p; });
  }
  const angle180 = a => ((Math.round(a) + 180) % 360 + 360) % 360 - 180;
  // Les objets : [taille d'origine, minimum, maximum]. HAUTS et VITESSES : ceux dont la hauteur ou la vitesse se règle ; TOURNE : ceux qu'on oriente.
  const PLAQUE = [8, 2, 40], TAILLES = { cp: [0, 0, 0], depart: [0, 0, 0], arrivee: [0, 0, 0], bloc: [3, 1, 12], ...Object.fromEntries(Object.keys(S.PLAQUES).map(k => [k, PLAQUE])), turbo: [5, 2, 40], super: [5, 2, 40], mur: [24, 2, 300], poteau: [2, 1, 6], bumper: [4, 2, 8], quilles: [90, 18, 300], chicanes: [120, 40, 300], passage: [6, 3.5, 20], barrieres: [60, 8, 300], tourniquet: [11, 4, 30], mobile: [7, 2, 30],
    branche: [S.BRANCHE.l, 30, 200], tunnel: [60, 8, 300], verre: [60, 8, 300], roche: [60, 12, 300], anneaux: [72, 12, 300], ...Object.fromEntries(['arbre', 'sapin', 'palmier', 'cactus', 'drapeau', 'projecteur'].map(k => [k, [0, 0, 0]])), rocher: [6, 2, 20], ecran: [16, 6, 40], tribune: [40, 12, 150], fleche: [7, 4, 14], allee: [120, 20, 300], palmiers: [120, 20, 300] };
  const BRANCHE_E = 60; // l'écart le plus grand d'un séparateur, de chaque côté (m)
  const HAUTS = { mur: [2, 0.5, 10], poteau: [5, 1, 15], chicanes: [2, 1, 10], passage: [4, 1, 10], barrieres: [1, 0.5, 6], mobile: [2, 1, 8], tunnel: [10, 5, 16], verre: [11, 5, 16], roche: [10, 5, 16], anneaux: [11, 5, 16], arbre: [9, 4, 20], sapin: [12, 4, 25], palmier: [11, 5, 20], cactus: [5, 2, 12], drapeau: [10, 5, 20], projecteur: [18, 8, 35], ecran: [10, 4, 25], allee: [9, 4, 20], palmiers: [11, 5, 20] }, VITESSES = { tourniquet: [10, -40, 40], mobile: [6, 2, 20] }, TOURNE = { turbo: 1, super: 1, reacteur: 1, mur: 1, mobile: 1, ecran: 1, tribune: 1, fleche: 1 }, ECART = 200;
  const ENTIERES = { barrieres: 1, chicanes: 1, allee: 1, palmiers: 1, ...Object.fromEntries(Object.keys(S.TUNNELS).map(k => [k, 1])) }; // sur toute la largeur de la route : pas d'écart
  const LIGNES = { cp: 1, depart: 1, arrivee: 1 }; // en travers de toute la route : ni taille ni écart
  const nombre = (v, [d, a, b]) => borne(Number.isFinite(+v) && v !== null ? +v : d, a, b);
  const lireElements = l => !Array.isArray(l) ? null : l.filter(q => q && Object.hasOwn(TAILLES, q.t) && Number.isFinite(q.u) && q.u >= 0).slice(0, 202)
    .map(q => ({ t: q.t, u: q.u, ...(q.t === 'branche' && q.inv ? { inv: true } : {}), ...(TOURNE[q.t] && +q.a ? { a: angle180(+q.a) } : {}), ...(HAUTS[q.t] ? { h: nombre(q.h, HAUTS[q.t]) } : {}), ...(VITESSES[q.t] ? { v: nombre(q.v, VITESSES[q.t]) } : {}), e: LIGNES[q.t] ? 0 : borne(+q.e || 0, ...(S.DEHORS[q.t] ? [-ECART, ECART] : q.t === 'branche' ? [-BRANCHE_E, BRANCHE_E] : [-20, 20])), l: LIGNES[q.t] ? 0 : borne(+q.l || TAILLES[q.t][0], TAILLES[q.t][1], TAILLES[q.t][2]) }));

  /* ---------- Blocs cubiques ---------- */
  // Leur taille d'origine : [selon x, selon z, hauteur, couleur]. Leur taille va de PAS en PAS mètres, leur place de FIN en FIN (un quart de mètre : les sommes tombent juste, deux bords collés sont égaux) ; les hauteurs, tous les mètres.
  const CUBES = { tour: [24, 24, 24, 0], treillis: [8, 8, 24, 2], dalle: [32, 16, 4, 2], plateau: [40, 40, 4, 0], ile: [40, 40, 4, 0], bassin: [40, 40, 1, 1], cube: [8, 8, 8, 4] }, PAS = 4, FIN = 0.25, MAX_CUBES = 300, COULEURS = 7, COTE = 200;
  const surPas = (v, pas = PAS) => Math.round(v / pas) * pas;
  const lireCubes = l => (Array.isArray(l) ? l : []).filter(q => q && Object.hasOwn(CUBES, q.t) && Number.isFinite(q.x) && Number.isFinite(q.z)).slice(0, MAX_CUBES).map(q => { const [l, p, h, c] = CUBES[q.t], n = (v, d, a, b) => nombre(v, [d, a, b]), L = Math.max(PAS, surPas(n(q.l, l, PAS, COTE))), W = Math.max(PAS, surPas(n(q.p, p, PAS, COTE)));
    return { t: q.t, x: borne(surPas(q.x, FIN), -LIMITE, LIMITE - L), z: borne(surPas(q.z, FIN), -LIMITE, LIMITE - W), y: Math.round(n(q.y, 0, 0, HAUT)), l: L, p: W, h: q.t === 'bassin' ? 1 : Math.round(n(q.h, h, 1, HAUT)), c: Math.round(n(q.c, c, 0, COULEURS - 1)) }; });
  /* Où va le bloc q quand on le vise ? oeil et dir : le regard ; autres : les blocs déjà là ; y : sa hauteur s'il n'en touche aucun.
     Sur le dessus d'un bloc, il se pose dessus ; contre un côté, il se colle à côté, au même niveau. S'il en chevauche un de même dessus, il se range contre lui.
     pas : sa place va de pas en pas ; colle : à moins de colle mètres d'un bord voisin il s'y colle, 0 : jamais ; vus : les blocs où le regard s'arrête. */
  function viserCube(cubes, oeil, dir) { // le premier bloc sur le regard : { n, d (distance), axe (0 x, 1 y, 2 z), sens }
    let m = null; cubes.forEach((q, n) => {
      const a = [q.x, q.y, q.z], b = [q.x + q.l, q.y + (S.CUBES[q.t].bas ?? q.h), q.z + q.p]; let t0 = 0, t1 = Infinity, axe = 1;
      for (let j = 0; j < 3; j++) { const i = 1 / (dir[j] || 1e-9), u = Math.min((a[j] - oeil[j]) * i, (b[j] - oeil[j]) * i), v = Math.max((a[j] - oeil[j]) * i, (b[j] - oeil[j]) * i); if (u > t0) { t0 = u; axe = j; } t1 = Math.min(t1, v); }
      if (t0 > 0 && t0 <= t1 && (!m || t0 < m.d)) m = { n, d: t0, axe, sens: dir[axe] < 0 ? 1 : -1 };
    }); return m;
  }
  const porte = (q, cubes) => cubes.some(c => c.y + c.h === q.y && c.x < q.x + q.l && c.x + c.l > q.x && c.z < q.z + q.p && c.z + c.p > q.z); // q est-il posé sur l'un d'eux ?
  function aimanter(l, cubes, m) { // le petit déplacement qui colle ou aligne un des blocs l sur un voisin à moins de m mètres : { x, z }
    const r = { x: 0, z: 0 }; if (!m) return r; const d = { x: Infinity, z: Infinity };
    for (const q of l) for (const c of cubes) if (q.x <= c.x + c.l + m && c.x <= q.x + q.l + m && q.z <= c.z + c.p + m && c.z <= q.z + q.p + m && q.y <= c.y + c.h && c.y <= q.y + q.h) for (const [k, t] of [['x', 'l'], ['z', 'p']]) for (const v of [c[k] - q[k], c[k] + c[t] - q[k], c[k] - q[k] - q[t], c[k] + c[t] - q[k] - q[t]]) if (Math.abs(v) <= m && Math.abs(v) < d[k]) { d[k] = Math.abs(v); r[k] = v; }
    return r;
  }
  function ranger(r, cubes, colle) { // contre le bloc de même dessus le plus proche, aligné sur lui s'il l'est presque ; r lui-même s'il ne gêne personne ou si tout est pris alentour. Un bassin se colle aussi à celui qu'il touche presque
    const eau = q => q.t === 'bassin', jeu = eau(r) && colle ? Math.min(8, r.l / 4, r.p / 4) : colle, l = cubes.filter(c => eau(c) === eau(r) && c.y + c.h === r.y + r.h), sur = (q, m) => l.some(c => q.x < c.x + c.l + m && c.x < q.x + q.l + m && q.z < c.z + c.p + m && c.z < q.z + q.p + m), libre = q => q.x >= -LIMITE && q.z >= -LIMITE && q.x + q.l <= LIMITE && q.z + q.p <= LIMITE && !sur(q, 0);
    if (!sur(r, eau(r) && colle ? jeu + 1 : 0)) return r;
    const cale = (v, t, a, u) => [a, a + u - t].find(w => Math.abs(w - v) <= jeu) ?? v, loin = q => Math.hypot(q.x - r.x, q.z - r.z);
    return l.flatMap(c => [...[c.x - r.l, c.x + c.l].map(x => ({ ...r, x, z: cale(r.z, r.p, c.z, c.p) })), ...[c.z - r.p, c.z + c.p].map(z => ({ ...r, z, x: cale(r.x, r.l, c.x, c.l) }))].filter(q => (q.x < c.x + c.l && c.x < q.x + q.l) !== (q.z < c.z + c.p && c.z < q.z + q.p))).filter(q => loin(q) <= 2 * Math.max(r.l, r.p) && libre(q)).sort((a, b) => loin(a) - loin(b))[0] || r;
  }
  function placerCube(q, cubes, oeil, dir, y = 0, { pas = FIN, colle = 0.5, vus = cubes } = {}) {
    const r = viserPlace(q, vus, oeil, dir, y, pas), d = aimanter([r], cubes, colle); return ranger({ ...r, x: borne(r.x + d.x, -LIMITE, LIMITE - r.l), z: borne(r.z + d.z, -LIMITE, LIMITE - r.p) }, cubes, colle);
  }
  function viserPlace(q, cubes, oeil, dir, y, pas) {
    const v = viserCube(cubes, oeil, dir), au = d => oeil.map((o, j) => o + dir[j] * d), pose = (x, z, y) => ({ ...q, x: borne(surPas(x - q.l / 2, pas), -LIMITE, LIMITE - q.l), z: borne(surPas(z - q.p / 2, pas), -LIMITE, LIMITE - q.p), y: borne(y, 0, HAUT) });
    if (!v) { const d = (y - oeil[1]) / Math.min(-0.02, dir[1]), [x, , z] = au(d); return pose(x, z, y); }
    const c = cubes[v.n], [x, , z] = au(v.d); if (v.axe === 1) return pose(x, z, v.sens > 0 ? c.y + (c.t === 'bassin' ? 0 : c.h) : Math.max(0, c.y - q.h));
    const r = pose(x, z, c.y); if (v.axe) r.z = v.sens > 0 ? c.z + c.p : c.z - q.p; else r.x = v.sens > 0 ? c.x + c.l : c.x - q.l; return r;
  }

  /* ---------- Éléments posés sur la route ---------- */
  const lieu = (p, q) => { const i = p.place(q.u), e = q.e || 0; if (q.t === 'branche') return { i, x: p.x[i] - p.dz[i] * e, z: p.z[i] + p.dx[i] * e, y: p.h[i] }; if (Math.abs(e) > p.demi[i] + S.BORDURE) return { i, x: p.x[i] - p.dz[i] * e, z: p.z[i] + p.dx[i] * e, y: p.sol }; const [x, y, z] = S.lieu(p, i, e); return { i, x, y, z, N: LIGNES[q.t] || S.DECORS[q.t] || S.TUNNELS[q.t] ? null : S.equerre(p, i, e) }; }; // un mur peut être à côté de la route, dans l'herbe
  function proche(p, x, z, y) { // morceau de route le plus proche ; y, si on le donne, départage deux étages
    let m = 0, d = Infinity; for (let i = 0; i < p.n; i++) { const c = (p.x[i] - x) ** 2 + (p.z[i] - z) ** 2 + (y === undefined ? -p.h[i] / 100 : 4 * (p.h[i] - y) ** 2); if (c < d) { d = c; m = i; } } return m;
  }
  // Après un ajout ou un retrait de points, chaque élément reste au même endroit du monde.
  const recaler = (elements, avant, apres) => elements && elements.map(q => { const o = lieu(avant, q); return { ...q, u: apres.u[proche(apres, avant.x[o.i], avant.z[o.i], avant.h[o.i])] }; });

  /* ---------- Pièces ajoutées au bout d'un circuit ouvert ---------- */
  const caps = new Map(); // direction de la route à la sortie d'un virage, que ses deux derniers points ne disent pas exactement
  function capFinal(P) { // un cap gardé qui contredit les deux derniers points vient d'une autre route : on ne le suit pas
    const n = P.length, t = n > 2 && P[n - 2][8] ? 1 : 0, a = P[n - 2 - t], b = P[n - 1 - t], c = caps.get(P[n - 1][0] + ',' + P[n - 1][1]), d = a ? Math.atan2(b[0] - a[0], b[1] - a[1]) : c; return c !== undefined && Math.cos(c - d) > 0.5 ? c : d;
  }
  function ligne(P, { longueur, montee = 0, n = Math.max(1, Math.round(longueur / 35)) }) {
    const b = P[P.length - 1], a = capFinal(P), suite = [];
    for (let k = 1; k <= n; k++) suite.push(point(b[0] + Math.sin(a) * longueur * k / n, b[1] + Math.cos(a) * longueur * k / n, (b[2] || 0) + montee * k / n));
    return ajouter(P, suite, a);
  }
  // angle positif : à droite. Plus de 360 degrés : une spirale.
  function virage(P, { angle, rayon, montee = 0, devers = 0 }) {
    const b = P[P.length - 1], a = capFinal(P), s = Math.sign(angle), n = Math.max(2, Math.ceil(Math.abs(angle) / 30)), suite = [];
    const cx = b[0] - s * Math.cos(a) * rayon, cz = b[1] + s * Math.sin(a) * rayon; // la droite d'une voiture de cap a est (-cos a, sin a)
    for (let k = 1; k <= n; k++) { const c = a - angle * RAD * k / n; suite.push(point(cx + s * Math.cos(c) * rayon, cz - s * Math.sin(c) * rayon, (b[2] || 0) + montee * k / n, 0, Math.round(s * devers))); }
    return ajouter(P, suite, a - angle * RAD);
  }
  function ajouter(P, suite, cap) {
    if (P.length + suite.length > MAX_POINTS) throw new Error(`un circuit a ${MAX_POINTS} points au plus`);
    const f = suite[suite.length - 1], nette = [f, ...suite].some(q => Math.abs(q[0]) >= LIMITE || Math.abs(q[1]) >= LIMITE); if (nette) throw new Error('cette pièce sort du terrain');
    if (suite.some(q => q[2] >= HAUT && P[P.length - 1][2] < HAUT)) throw new Error(`la route monte à ${HAUT} m au plus`);
    caps.set(f[0] + ',' + f[1], cap); const g = genre(P[P.length - 1]); return [...P, ...suite.map(q => g.length && q.length < 7 ? avecGenre(q, g) : q)]; // la route garde son genre
  }

  /* ---------- Pièces posées sur une portion existante, entre le point k et le suivant ---------- */
  function portion(p, k, P) { // morceaux de la portion : de i0 à i1
    const i0 = p.place(k), i1 = k + 1 < P.length ? p.place(k + 1) : p.ouvert ? p.place(P.length - 1) : p.n; return { i0, i1, long: (i1 - i0) * p.pas };
  }
  // profil : [[distance depuis le début de la pièce, hauteur en plus, sol, écart à droite], ...]
  function poser(p, P, k, profil) {
    if (P[k][8]) throw new Error('il y a un looping ici, choisis un autre endroit'); const { i0, long } = portion(p, k, P), l = profil[profil.length - 1][0] - profil[0][0]; if (long < l - 3) throw new Error(`cette portion est trop courte : il faut ${Math.ceil(l)} m, elle en a ${Math.round(long)}`);
    const debut = Math.max(0, long - l) / 2 - profil[0][0]; if (long - l < 30) profil = profil.slice(1, -1); // les deux bouts de la portion servent déjà de début et de fin
    if (P.length + profil.length > MAX_POINTS) throw new Error(`un circuit a ${MAX_POINTS} points au plus`);
    const de = P[k], vers = P[(k + 1) % P.length], plat = q => q[3] === 1 ? 0 : q[3] || 0;
    const neufs = profil.map(([d, h, sol = 0, e = 0]) => { const f = (debut + d) / long, i = (i0 + Math.round((debut + d) / p.pas)) % p.n;
      return point(p.x[i] - p.dz[i] * e, p.z[i] + p.dx[i] * e, (de[2] || 0) + ((vers[2] || 0) - (de[2] || 0)) * f + h, sol || plat(de), Math.round((de[4] || 0) + ((vers[4] || 0) - (de[4] || 0)) * f), de[5] && vers[5] ? Math.round(de[5] + (vers[5] - de[5]) * f) : 0, genre([...Array(6), de[6], (de[7] || 0) + ((vers[7] || 0) - (de[7] || 0)) * f])); });
    return [...P.slice(0, k + 1), ...neufs, ...P.slice(k + 1)];
  }
  const PROFILS = {
    bosse: ({ hauteur, longueur }) => [[0, 0], [longueur / 2, hauteur], [longueur, 0]],
    vagues: ({ hauteur, nombre }) => Array.from({ length: nombre * 2 + 1 }, (_, i) => [i * 22, i & 1 ? hauteur : 0]),
    rampe: ({ hauteur }) => [[0, 0], [hauteur * 5, hauteur]],
    tremplin: ({ hauteur, trou }) => [[0, 0], [hauteur * 5, hauteur, 1], [hauteur * 5 + trou, Math.min(2, hauteur * 0.4)], [hauteur * 5 + trou + 30, 0]],
    // plusieurs sauts à la suite ; saut vers un pont ; saut depuis une falaise ; pont ; bosses de plus en plus petites
    sauts: ({ hauteur, trou, nombre }) => { const q = [[0, 0]]; let d = 0; for (let i = 0; i < nombre; i++) { q.push([d + hauteur * 5, hauteur, 1], [d + hauteur * 5 + trou, Math.min(2, hauteur * 0.4)], [d + hauteur * 5 + trou + 30, 0]); d += hauteur * 5 + trou + 45; } return q; },
    perche: ({ hauteur, trou, longueur }) => { const d = hauteur * 5 + trou; return [[0, 0], [hauteur * 5, hauteur, 1], [d, hauteur * 0.8], [d + longueur, hauteur * 0.8], [d + longueur + hauteur * 6, 0]]; },
    falaise: ({ hauteur, trou }) => { const d = hauteur * 6; return [[0, 0], [d, hauteur], [d + 25, hauteur + 1, 1], [d + 25 + trou, 2], [d + 60 + trou, 0]]; },
    pont: ({ hauteur, longueur }) => [[0, 0], [hauteur * 6, hauteur], [hauteur * 6 + longueur, hauteur], [hauteur * 12 + longueur, 0]],
    montagnes: ({ hauteur }) => [[0, 0], [40, hauteur], [75, hauteur * 0.25], [110, hauteur * 0.7], [140, hauteur * 0.15], [170, hauteur * 0.45], [200, 0]],
    // façon Trackmania : bosses serrées, sauts qui montent, grand plongeon, tremplin raide, pont coupé, îlots, cuvette
    rafale: ({ hauteur, nombre }) => Array.from({ length: nombre * 2 + 1 }, (_, i) => [i * 9, i & 1 ? hauteur : 0]),
    gradins: ({ hauteur, trou, nombre }) => { const q = [[0, 0]]; let d = 0, h = 0; for (let i = 0; i < nombre; i++) { d += 45; h += hauteur; q.push([d, h + 1, 1]); d += trou; q.push([d, h - 0.5]); } return [...q, [d + 30, h - 0.5], [d + 30 + h * 6, 0]]; },
    plongeon: ({ hauteur }) => [[0, 0], [hauteur * 4, hauteur], [hauteur * 4 + 35, hauteur], [hauteur * 6 + 35, hauteur * 0.12], [hauteur * 6 + 75, 0]],
    cloche: ({ hauteur, trou }) => [[0, 0], [hauteur * 1.2, hauteur * 0.2], [hauteur * 3, hauteur, 1], [hauteur * 3 + trou, 1], [hauteur * 3 + trou + 50, 0]],
    pontCoupe: ({ hauteur, trou, longueur }) => { const d = hauteur * 6, m = d + longueur; return [[0, 0], [d, hauteur], [m - 18, hauteur], [m, hauteur + 3, 1], [m + trou, hauteur], [m + trou + longueur, hauteur], [m + trou + longueur + d, 0]]; },
    ilots: ({ hauteur, trou, nombre }) => { const q = [[0, 0], [hauteur * 6, hauteur]]; let d = hauteur * 6; for (let i = 0; i <= nombre; i++) { q.push([d + 26, hauteur + 1.2, i < nombre ? 1 : 0]); d += 26; if (i < nombre) { d += trou; q.push([d, hauteur]); } } return [...q, [d + hauteur * 6, 0]]; },
    cuvette: ({ hauteur, longueur }) => { const d = hauteur * 5; return [[0, 0], [d, hauteur], [d + 25, hauteur], [d + 25 + longueur / 2, 0.5], [d + 25 + longueur, hauteur], [d + 50 + longueur, hauteur], [2 * d + 50 + longueur, 0]]; },
    chicane: ({ decalage, nombre }) => Array.from({ length: nombre + 2 }, (_, i) => [i * 34, 0, 0, i && i <= nombre ? (i & 1 ? decalage : -decalage) : 0])
  };
  const longueurPiece = (nom, o) => { const q = PROFILS[nom](o); return q[q.length - 1][0]; };

  const loopingEntre = (p, a, b) => { for (let i = Math.round(a); p.looping && i <= b; i++) if (p.looping[(i + p.n) % p.n]) return true; return false; };
  // Pose une pièce sur la route existante, au milieu de la zone du morceau i : les points qui s'y trouvaient sont remplacés.
  function poserSur(p, P, i, profil) {
    const m = profil[profil.length - 1][0] / p.pas, de = p.debut, a = p.ouvert ? p.fin : p.n; if (a - de < m + 12) throw new Error(`cette pièce fait ${Math.round(m * p.pas)} m, le circuit est trop court`);
    const d = Math.round(borne(i - m / 2, de + 4, a - 4 - m)), places = P.map((_, j) => p.place(j)), avant = P.filter((_, j) => !j || places[j] < d - 5), fin = p.ouvert ? P.length - 1 : -1, apres = P.filter((_, j) => j && (places[j] > d + m + 5 && places[j] > d || j === fin));
    if (loopingEntre(p, d - 5, d + m + 5)) throw new Error('il y a un looping ici, choisis un autre endroit');
    const solEn = k => p.trou[k] ? 1 : p.sols ? p.sols[k] : 0, neufs = profil.map(([l, h, sol = 0, e = 0], j) => { const k = Math.min(p.n - 1, d + Math.round(l / p.pas)), s = solEn(k); return point(p.x[k] - p.dz[k] * e, p.z[k] + p.dx[k] * e, p.base[k] + h, sol || (s === 1 && j < profil.length - 1 ? 0 : s), Math.round(p.angle[k]), largeurEn(p, k), genreEn(p, k)); });
    if (avant.length + neufs.length + apres.length > MAX_POINTS) throw new Error(`un circuit a ${MAX_POINTS} points au plus`);
    return { points: [...avant, ...neufs, ...apres], de: avant.length, a: avant.length + neufs.length - 1 };
  }
  const genreEn = (p, i) => genre([...Array(6), (p.points[Math.min(p.points.length - 1, Math.floor(p.u[i]))] || [])[6], p.bosse ? Math.round(p.bosse[i] * 10) / 10 : 0]);
  const largeurEn = (p, i) => { const l = Math.round(p.demi[i] * 2); return l === p.largeur ? 0 : l; };
  // f prolonge P par une route de ce genre, quel que soit celui de P.
  function enGenre(P, g, f) { const b = P[P.length - 1], n = avecGenre(b, [g[0], P.length < 3 ? g[1] : b[7]]); return f([...P.slice(0, -1), n]).map((q, j) => j < P.length ? q : avecGenre(q, g)); }
  // Pose une pièce de route après le point k ; toute la suite du circuit la suit, comme un train. cap : direction de la route au point k.
  function inserer(P, elements, k, cap, f) {
    if (P[k][3] === 1) { // le bord d'un tremplin : la pièce le prolonge, et le trou commence après elle
      if (k && P[k - 1][3] === 1) throw new Error('cet endroit est au-dessus du vide, choisis un autre point');
      const Q = P.slice(); Q[k] = P[k].slice(); Q[k][3] = k && P[k - 1][3] || 0; const r = inserer(Q, elements, k, cap, f); r.points[r.a] = r.points[r.a].slice(); r.points[r.a][3] = 1; return r;
    }
    if (P[k][8]) { const Q = P.slice(); Q[k] = avecLooping(P[k], 0); const r = inserer(Q, elements, k, cap, f); r.points[r.a] = avecLooping(r.points[r.a], P[k][8]); return r; } // à l'entrée d'un looping : la pièce se met avant lui
    const b = P[k]; caps.set(b[0] + ',' + b[1], cap);
    const T = f(P.slice(0, k + 1)), z = T[T.length - 1], nb = T.length - k - 1, t = capFinal(T) - cap, C = Math.cos(t), N = Math.sin(t); if (P.length + nb > MAX_POINTS) throw new Error(`un circuit a ${MAX_POINTS} points au plus`);
    if (k < P.length - 1) for (let j = k + 1; j < T.length; j++) T[j][3] = T[j][3] || b[3] || 0; if (k < P.length - 1 && !z[6] !== !b[6]) T[T.length - 1] = avecGenre(z, [b[6], z[7]]); // après la pièce, la route redevient ce qu'elle était
    const suite = P.slice(k + 1).map(q => { const x = q[0] - b[0], y = q[1] - b[1], n = q.slice(); n[0] = r1(z[0] + x * C + y * N); n[1] = r1(z[1] + y * C - x * N); n[2] = r1(borne((q[2] || 0) + z[2] - (b[2] || 0), 0, HAUT)); return n; });
    if (suite.some(q => Math.abs(q[0]) > LIMITE || Math.abs(q[1]) > LIMITE)) throw new Error('le circuit sortirait du terrain');
    return { points: [...T, ...suite], elements: elements && elements.map(q => q.u > k ? { ...q, u: q.u + nb } : q), de: k, a: k + nb };
  }

  // Le bord k d'une route, côté vide (sens 1 : après lui, -1 : avant lui) : son morceau, et la direction et la pente de la route qui arrive au bord.
  function axe(p, k, sens) { const n = p.n, P = p.points, a = P[k], b = P[(k - sens + P.length) % P.length]; let i = p.place(k); for (let q = 0; q < n && p.trou[i]; q++) i = (i - sens + n) % n; const c = S.cap(p, i); return { i, cap: sens < 0 ? Math.atan2(-Math.sin(c), -Math.cos(c)) : c, pente: ((a[2] || 0) - (b[2] || 0)) / Math.max(1, ecartXZ(a, b)) }; }
  // Le bout de route qui part de b dans la direction cap et va jusqu'en (x, z) : tout droit, ou en virage si (x, z) est franchement de côté. max : pas plus long, et toujours tout droit. Rend les réglages de prolonger, ou null s'il n'y a pas de place.
  function viserBout(b, cap, x, z, rayon, max) {
    const X = x - b[0], Z = z - b[1], devant = Math.round(X * Math.sin(cap) + Z * Math.cos(cap)), cote = Z * Math.sin(cap) - X * Math.cos(cap), d = Math.hypot(X, Z);
    const plus = 2 * Math.asin(Math.min(1, d / 2 / rayon)) / RAD, vise = 2 * Math.atan2(cote, devant) / RAD, angle = Math.round(borne(vise, -plus, plus)); if (Math.abs(vise) > 240) return null; // derrière
    if (max !== undefined || Math.abs(angle) < 15) { const longueur = Math.min(devant, max ?? Infinity); return longueur < 3 ? null : { longueur }; }
    const r = Math.max(rayon, d / 2 / Math.sin(Math.abs(angle) * RAD / 2)); return { angle, rayon: r, longueur: Math.round(r * Math.abs(angle) * RAD) };
  }
  // Prolonge la route au bord k, là où elle s'arrête, avec le même sol, la même largeur et la même pente. Rien d'autre ne bouge : un saut devient plus court. Rend { points, elements, k : le nouveau bord }.
  function prolonger(P, elements, k, ouvert, sens, { cap, pente }, o) {
    if (sens < 0) { const n = P.length, I = inverser(P, elements, ouvert), r = prolonger(I.points, I.elements, ouvert ? n - 1 - k : (n - k) % n, ouvert, 1, { cap, pente }, o), R = inverser(r.points, r.elements, ouvert), m = R.points.length; return { ...R, k: ouvert ? m - 1 - r.k : (m - r.k) % m }; }
    const q = P[k], a = P[k ? k - 1 : ouvert ? 0 : P.length - 1], b = avecGenre(q, [a[6], q[7]]); b[2] ||= 0; b[3] = a[3] === 1 ? 0 : a[3] || 0; caps.set(b[0] + ',' + b[1], cap);
    const T = (o.angle ? virage : ligne)([...P.slice(0, k), b], { ...o, montee: pente * o.longueur }), nb = T.length - k - 1; if (P.length + nb > MAX_POINTS) throw new Error(`un circuit a ${MAX_POINTS} points au plus`);
    for (let j = k + 1; j < T.length; j++) { T[j][3] = b[3]; T[j][4] = b[4]; T[j][5] = b[5]; } T[k + nb] = avecGenre(T[k + nb], [q[6], q[7]]); T[k + nb][3] = q[3] || 0;
    return { points: [...T, ...P.slice(k + 1)], elements: elements && elements.map(e => e.u > k ? { ...e, u: e.u + nb } : e), k: k + nb };
  }

  // Un point de plus au morceau i, sans changer la route.
  function couper(p, P, i, loin = 8) { // loin : si un point est plus près que ça, c'est lui, en mètres
    const k = Math.min(P.length - 1, Math.floor(p.u[i])), tous = P.map((_, j) => j), pres = tous.find(j => Math.abs(p.place(j) - i) * p.pas < loin); if (pres !== undefined) return { points: P, j: pres };
    if (p.looping && p.looping[i]) return { points: P, j: p.u[i] - k < 0.5 ? k : (k + 1) % P.length }; // un looping est d'un seul tenant
    if (P.length >= MAX_POINTS) throw new Error(`un circuit a ${MAX_POINTS} points au plus`);
    return { points: [...P.slice(0, k + 1), point(p.x[i], p.z[i], p.base[i], P[k][3] || 0, Math.round(p.angle[i]), largeurEn(p, i), genreEn(p, i)), ...P.slice(k + 1)], j: k + 1 };
  }
  // Change le sol entre deux morceaux de la route.
  // sol à partir de GENRE : un genre de route (GENRES), et le sol reste ce qu'il était. Les numéros d'avant sont ceux de SOLS (sim.js).
  const GENRE = 20, GENRES = [[0, 0], [1, 0], [0, 1.2], [1, 1.2], [0, -2], [1, -2]];
  function peindreSol(p, P, i0, i1, sol) {
    const de = p.debut, a = p.fin; if (i0 > i1) [i0, i1] = [i1, i0];
    if (!p.ouvert && i1 - i0 > p.n / 2) return peindreSol(p, peindreSol(p, P, i1, a, sol, true), 0, i0, sol); // le trait passe par le départ
    i0 = borne(i0, de, a); i1 = borne(i1, de, a); const boucle = !p.ouvert && i1 >= p.n - 5, fin = boucle ? { points: P, j: P.length } : couper(p, P, i1), debut = couper(p, fin.points, i0), plus = debut.points.length - fin.points.length;
    const Q = debut.points.map(q => q.slice()), z = fin.j + plus; if (z <= debut.j) throw new Error('fais un trait plus long sur la route');
    if (sol >= GENRE) { const [b, h] = GENRES[sol - GENRE]; for (let j = debut.j; j < z; j++) Q[j] = avecGenre(Q[j], [b, h]); if (!boucle && Q[z]) Q[z] = avecGenre(Q[z], [Q[z][6], h || Q[z][7]]); return Q; }
    for (let j = debut.j; j < z; j++) { while (Q[j].length < 4) Q[j].push(0); Q[j][3] = sol; if (sol === 1 && Q[j][8]) Q[j] = avecLooping(Q[j], 0); } return sol === 1 ? Q.filter((_, j) => j <= debut.j || j >= z) : Q; // rien ne tient dans un trou
  }

  // Prolonge P jusqu'au point b, abordé avec le cap cb, par le chemin le plus court fait de deux virages et d'une ligne droite, en évitant de croiser les routes données (des listes de points).
  // poids : ce que coûte un radian de virage, en mètres. Rend { note, Q }, b non compris, ou null.
  const croise = (u, v, m, n) => { const d = (o, e, f) => (e[0] - o[0]) * (f[1] - o[1]) - (e[1] - o[1]) * (f[0] - o[0]); return d(u, v, m) > 0 !== d(u, v, n) > 0 && d(m, n, u) > 0 !== d(m, n, v) > 0 && Math.abs((u[2] || 0) - (m[2] || 0)) < 5; };
  const croisements = (N, routes) => { let x = 0; for (const P of routes) for (let i = 0; i < N.length - 1; i++) for (let j = 0; j < P.length - 1; j++) if (croise(N[i], N[i + 1], P[j], P[j + 1])) x++; return x; };
  function relier(P, b, cb, routes, poids = 0) {
    const a = P[P.length - 1], ca = capFinal(P), T = 2 * Math.PI, mod = x => ((x % T) + T) % T, centre = (q, c, s, R) => [q[0] - s * R * Math.cos(c), q[1] + s * R * Math.sin(c)]; let mieux = null;
    for (const R of [55, 40, 28, 20]) for (const s of [1, -1]) for (const r of [1, -1]) {
      const A = centre(a, ca, s, R), B = centre(b, cb, r, R), dx = B[0] - A[0], dz = B[1] - A[1], D = Math.hypot(dx, dz); if (s !== r && D < 2 * R) continue;
      const cap = Math.atan2(dx, dz) - (s === r ? 0 : s * Math.asin(2 * R / D)), l = s === r ? D : Math.sqrt(D * D - 4 * R * R), v1 = mod(s * (ca - cap)), v2 = mod(r * (cap - cb)), t1 = v1 > T - 0.01 ? 0 : v1, t2 = v2 > T - 0.01 ? 0 : v2, long = (t1 + t2) * R + l, m = (b[2] || 0) - (a[2] || 0);
      if (mieux && long + (t1 + t2) * poids - R * 3 >= mieux.note) continue;
      let Q = P; try { if (t1 > 0.08) Q = virage(Q, { angle: s * t1 / RAD, rayon: R, montee: m * t1 * R / long }); if (l > 6) Q = ligne(Q, { longueur: l, montee: m * l / long }); if (t2 > 0.08) Q = virage(Q, { angle: r * t2 / RAD, rayon: R, montee: m * t2 * R / long }); } catch { continue; }
      if (Q.length > P.length) Q = Q.slice(0, -1); const note = long + (t1 + t2) * poids + croisements([...Q.slice(P.length - 1), b], routes) * 500 - R * 3; if (!mieux || note < mieux.note) mieux = { note, Q };
    }
    return mieux;
  }
  function fermer(P) {
    const r = relier(P, P[0], Math.atan2(P[1][0] - P[0][0], P[1][1] - P[0][1]), [P.slice(1, -1)]); if (!r) throw new Error('impossible de fermer la boucle ici, rapproche la fin du départ'); return r.Q;
  }

  // Une pièce de relief sur une route neuve, tout droit.
  function relief(P, profil) { const b = P[P.length - 1], a = capFinal(P); return ajouter(P, profil.slice(1).map(([d, h, sol = 0, e = 0]) => point(b[0] + Math.sin(a) * d - Math.cos(a) * e, b[1] + Math.cos(a) * d + Math.sin(a) * e, (b[2] || 0) + h, sol)), a); }
  /* Pose une pièce n'importe où : son milieu va en (x, z), et la route s'y raccorde. Au bout d'un circuit ouvert elle le prolonge, ailleurs elle remplace la portion la plus proche.
     f : P => la pièce au bout de P ; tour : angle ajouté, en degrés ; o : les réglages de creerPiste. Rend { points, de, a }, de et a étant les deux bouts de la pièce. */
  function deposer(P, o, x, z, tour, f) {
    o = { ...o, elements: [], trace: true };
    let p = S.creerPiste(P, o.largeur, true, o), i = proche(p, x, z); const p0 = P[0];
    if (!p.ouvert) { // le départ est mis à l'opposé pendant le calcul : la portion remplacée ne passe jamais par-dessus
      const c = i, d = j => { const e = Math.abs(p.place(j) - c); return Math.min(e, p.n - e); }; let k = 0; P.forEach((_, j) => { if (d(j) > d(k)) k = j; });
      P = departIci(P, null, k).points; p = S.creerPiste(P, o.largeur, true, o); i = proche(p, x, z);
    }
    const deb = p.debut, fin = p.fin, bout = p.ouvert && (i >= fin - 8 / p.pas || i <= deb + 4 / p.pas), cap = j => S.cap(p, j), places = P.map((_, j) => j ? p.place(j) : deb);
    const z0 = P[P.length - 1], h = bout ? z0[2] || 0 : Math.max(0, p.base[i]), piece = phi => { caps.set('0.01,0', phi); return f([[0.01 - Math.sin(phi) * 20, -Math.cos(phi) * 20, h], [0.01, 0, h]]).slice(1); }; // un point que les arrondis ne donnent jamais
    const essai = piece(0), T = 2 * Math.PI, t = capFinal(essai), biais = (t % T + T * 1.5) % T - T / 2, phi = (bout ? Math.atan2(x - z0[0], z - z0[1]) : cap(i)) - biais / 2 + tour * RAD, Q = piece(phi), sortie = capFinal(Q);
    const X = Q.map(q => q[0]), Z = Q.map(q => q[1]), mx = r1(x - (Math.min(...X) + Math.max(...X)) / 2), mz = r1(z - (Math.min(...Z) + Math.max(...Z)) / 2), N = Q.map(q => { const n = q.slice(); while (n.length < 6) n.push(0); n[0] = r1(n[0] + mx); n[1] = r1(n[1] + mz); return n; }), n0 = N[0], n1 = N[N.length - 1];
    if (N.some(q => Math.abs(q[0]) > LIMITE - 30 || Math.abs(q[1]) > LIMITE - 30)) throw new Error('cette pièce sort du terrain');
    const cle = (q, c) => caps.set(q[0] + ',' + q[1], c), rend = (points) => { if (points.length > MAX_POINTS) throw new Error(`un circuit a ${MAX_POINTS} points au plus`); return { points, de: points.indexOf(n0), a: points.indexOf(n1) }; };
    const long = Math.hypot(n1[0] - n0[0], n1[1] - n0[1]) / 2, demi = Math.max(Math.max(...X) - Math.min(...X), Math.max(...Z) - Math.min(...Z)) / 2; if (bout) { // tout près du bout, ou si le raccord serait trop serré, la pièce se colle à la route
      const r = Math.hypot(x - z0[0], z - z0[1]) > demi + 25 && relier(P, n0, phi, [P.slice(0, -1)], 30); if (r) { cle(n1, sortie); const R = [...r.Q, ...N]; if (R.length > MAX_POINTS || !S.creerPiste(R, o.largeur, true, o).tropSerre) return rend(R); }
      const R = f(P); return { points: R, de: P.length - 1, a: R.length - 1 };
    }
    const vus = new Set(), choix = [];
    for (const g of [15, 35, 60, 90, 130, 180]) {
      const ia = Math.max(deb, i - Math.round((long + g) / p.pas)), ib = Math.min(fin, i + Math.round((long + g) / p.pas)), k = ia + ',' + ib; if (vus.has(k) || p.trou[ia] || p.trou[ib] || loopingEntre(p, ia - 4, ib + 4)) continue; vus.add(k);
      const pres = c => { let m = -1; places.forEach((l, j) => { if (Math.abs(l - c) * p.pas < 8 && !(P[j][3] === 1 && c === ia)) m = j; }); return m; }, ja = pres(ia), jb = pres(ib), neuf = c => point(p.x[c], p.z[c], p.base[c], p.sols ? p.sols[c] : 0, Math.round(p.angle[c]), largeurEn(p, c), genreEn(p, c));
      const A = ja >= 0 ? P[ja] : neuf(ia), B = jb >= 0 ? P[jb] : neuf(ib), avant = [...P.filter((_, j) => places[j] < ia - 4 && j !== ja), A], apres = [B, ...P.filter((_, j) => places[j] > ib + 4 && j !== jb)]; if (A === B) continue;
      cle(A, cap(ja >= 0 ? places[ja] : ia)); const reste = [avant.slice(0, -1), apres.slice(1)], r = relier(avant, n0, phi, reste, 30); if (!r) continue; cle(n1, sortie);
      const s = relier([...r.Q, ...N], B, cap(jb >= 0 ? places[jb] : ib), [...reste, r.Q.slice(avant.length - 1)], 30); if (!s) continue;
      const note = r.note + s.note + croisements(N, reste) * 500 + g * 0.6; choix.push({ note, points: [...s.Q, ...apres], A, B });
    }
    if (!choix.length) throw new Error('la route ne peut pas se raccorder ici, essaie un peu plus loin');
    choix.sort((u, v) => u.note - v.note); const mieux = choix.find(q => q.points.length <= MAX_POINTS && !S.creerPiste(q.points, o.largeur, true, o).tropSerre) || choix[0]; let R = mieux.points;
    if (!p.ouvert) { let k = R.indexOf(p0); if (k < 0) { const d = q => Math.hypot(q[0] - p0[0], q[1] - p0[1]); k = R.indexOf(d(mieux.A) < d(mieux.B) ? mieux.A : mieux.B); } R = departIci(R, null, k).points; } // le départ revient à sa place
    return rend(R);
  }

  /* ---------- Morceaux détachés ---------- */
  // Un morceau de route posé dans l'herbe, pas encore lié : { points, c0, c1 }, avec les caps (radians) de son entrée et de sa sortie. Un circuit ouvert se décrit de la même façon.
  const ACCROCHE = 18, tete = F => F.points[0], bout = F => F.points[F.points.length - 1], ecartXZ = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const milieu = Q => [0, 1].map(j => { const v = Q.map(q => q[j]); return (Math.min(...v) + Math.max(...v)) / 2; }), dedans = Q => { if (Q.some(q => Math.abs(q[0]) > LIMITE - 30 || Math.abs(q[1]) > LIMITE - 30)) throw new Error('cette pièce sort du terrain'); return Q; };
  const objets = F => F.elements || [], decaler = (l, d) => l.map(q => ({ ...q, u: q.u + d })); // ce qui est posé sur un morceau le suit partout
  // La pièce f seule, son milieu en (x, z). tour : cap de son entrée, en degrés. Son point le plus bas est au sol.
  function bloc(f, x = 0, z = 0, tour = 0) {
    const a = tour * RAD, faire = h => { caps.set('0.01,0', a); const Q = f([[0.01 - Math.sin(a) * 20, -Math.cos(a) * 20, h], [0.01, 0, h]]).slice(1); return { Q, c: capFinal(Q), bas: Math.min(...Q.map(q => q[2] || 0)) }; };
    let r; try { r = faire(40); if (r.bas > 39.9) r = null; } catch { r = null; } r ||= faire(0); // une pièce qui descend part d'en haut
    const [mx, mz] = milieu(r.Q); return { points: dedans(r.Q.map(q => point(q[0] - mx + x, q[1] - mz + z, (q[2] || 0) - r.bas, q[3] || 0, q[4] || 0, q[5] || 0, genre(q)))), c0: a, c1: r.c };
  }
  function caler(F, q, cap, fin) { // déplace et tourne F d'un bloc pour que son entrée (ou sa sortie, avec fin) arrive en q, dans la direction cap
    const t = cap - (fin ? F.c1 : F.c0), C = Math.cos(t), N = Math.sin(t), s = fin ? bout(F) : tete(F);
    return { points: dedans(F.points.map(p => { const x = p[0] - s[0], z = p[1] - s[1]; return point(q[0] + x * C + z * N, q[1] + z * C - x * N, (p[2] || 0) + (q[2] || 0) - (s[2] || 0), p[3] || 0, p[4] || 0, p[5] || 0, genre(p)); })), c0: F.c0 + t, c1: F.c1 + t, elements: objets(F) };
  }
  const copier = F => P => { const b = P[P.length - 1], n = point(b[0], b[1], b[2] || 0, tete(F)[3], b[4] || 0, b[5] || 0, genre([...Array(6), tete(F)[6], b[7], tete(F)[8]])), G = caler(F, b, capFinal(P)); n[0] = b[0]; n[1] = b[1]; return ajouter([...P.slice(0, -1), n], G.points.slice(1), G.c1); }; // F comme une pièce ordinaire
  const retourner = F => ({ ...inverser(F.points, objets(F), true), c0: F.c1 + Math.PI, c1: F.c0 + Math.PI }), aTrou = F => F.points.some(q => q[3] === 1);
  const coller = (F, G) => { if (F.points.length + G.points.length - 1 > MAX_POINTS) throw new Error(`un circuit a ${MAX_POINTS} points au plus`); const j = bout(F).slice(); while (j.length < 4) j.push(0); j[3] = tete(G)[3] || 0; if (!j[6] !== !tete(G)[6]) j.splice(0, 9, ...avecGenre(j, [tete(G)[6], j[7]])); if (tete(G)[8]) j.splice(0, 9, ...avecLooping(j, tete(G)[8])); caps.set(bout(G)[0] + ',' + bout(G)[1], G.c1); return { points: [...F.points.slice(0, -1), j, ...G.points.slice(1)], c0: F.c0, c1: G.c1, elements: [...objets(F), ...decaler(objets(G), F.points.length - 1)] }; };
  // Comble le petit vide entre la sortie de F et l'entrée de G sans les bouger. Rend les points de F jusqu'à G, ou null si ça ferait un détour ou un virage trop serré.
  function combler(F, G, o, boucle) {
    const a = bout(F), b = tete(G), d = ecartXZ(a, b); if (d > 30) return null; caps.set(a[0] + ',' + a[1], F.c1);
    const r = relier(F.points, b, G.c0, [], 30); if (!r) return null; const N = [...r.Q.slice(F.points.length - 1), b]; let l = 0; for (let i = 1; i < N.length; i++) l += ecartXZ(N[i], N[i - 1]);
    if (l > d * 1.5 + 15 || Math.abs((a[2] || 0) - (b[2] || 0)) > l * 0.35) return null; const Q = d < 2 && r.Q.length === F.points.length ? r.Q.slice(0, -1) : r.Q, T = boucle ? Q : [...Q, ...G.points];
    return T.length > MAX_POINTS || S.creerPiste(T, o.largeur, true, { ouvert: !boucle, doux: true, bords: true, elements: [], trace: true }).tropSerre ? null : Q;
  }
  // Les bouts libres des séparateurs de la piste p, là où aucune autre route n'est encore accrochée : { q : la branche, i : son morceau, x, z, h, cap : vers l'extérieur, sens, k : le rang de la branche }. prises : les points où une route commence ou finit.
  function amorces(p, prises = []) {
    return (p.branches || []).map((q, k) => { const inv = q.fourche.inv, i = inv ? q.depart : q.arrivee, c = S.cap(q, i); return { q, i, x: q.x[i], z: q.z[i], h: q.h[i], cap: inv ? c + Math.PI : c, sens: inv ? -1 : 1, k }; }).filter(a => !prises.some(b => touche(a, b)));
  }
  const touche = (a, b, d = 2) => Math.hypot(a.x - b[0], a.z - b[1]) < d && Math.abs(a.h - (b[2] || 0)) < 2;
  // Une route de 10 m accrochée au bout a d'un séparateur, du même genre que lui.
  function amorcer(a, largeur) { const l = Math.round(a.q.demi[a.i] * 2), q = d => point(a.x + Math.sin(a.cap) * d, a.z + Math.cos(a.cap) * d, a.h, a.q.sols ? a.q.sols[a.i] : 0, 0, l === largeur ? 0 : l, genre([...Array(6), a.q.points[1][6], 0])); return { points: dedans([q(0), q(10)]), c0: a.cap, c1: a.cap, nom: 'assemblage', o: {} }; }
  const accrocher = (F, a, inv) => { const G = inv ? retourner(F) : F; return { ...F, ...caler(G, [a.x, a.z, a.h], a.cap) }; };
  // Mène le bout de la route P jusqu'au bout libre a d'un séparateur. sens : 1, la fin de P, abordée au cap `cap` ; -1, son début. Rend { points, elements }, ou null s'il n'y a pas la place.
  function joindre(P, elements, sens, cap, a, largeur) {
    if (sens < 0) { const I = inverser(P, elements, true), r = joindre(I.points, I.elements, 1, cap, a, largeur); return r && inverser(r.points, r.elements, true); }
    const z = P[P.length - 1], b = point(a.x, a.z, a.h, 0, z[4] || 0, z[5] || 0, genre(z)); caps.set(z[0] + ',' + z[1], cap); const r = relier(P, b, a.cap + Math.PI, [], 30); if (!r || r.Q.length >= MAX_POINTS) return null;
    const Q = r.Q.map((q, j) => { if (j < P.length) return q; const n = q.slice(); n[3] = P[P.length - 2][3] || 0; n[5] = z[5] || 0; return n; }); caps.set(b[0] + ',' + b[1], a.cap + Math.PI); return S.creerPiste([...Q, b], largeur, true, { ouvert: true, doux: true, bords: true, elements: [], trace: true }).tropSerre ? null : { points: [...Q, b], elements };
  }
  // Le bout d'un séparateur est passé de a à b : la route F, accrochée là, le suit. tenue : son autre bout est accroché aussi, elle s'étire au lieu de bouger d'un bloc. Rend F si elle n'y touche pas.
  function suivreAmorce(F, a, b, prises) {
    const n = F.points.length, c = [tete(F), bout(F)].findIndex(q => touche(a, q, 0.3)); if (c < 0 || F.boucle || F.base) return F; const autre = c ? tete(F) : bout(F);
    if (!prises.some(q => touche(q, autre, 0.3))) { const G = caler(F, [b.x, b.z, b.h], c ? b.cap + Math.PI : b.cap, !!c); return { ...F, ...G, ...(G.elements.length ? {} : { elements: undefined }) }; }
    return { ...F, [c ? 'c1' : 'c0']: c ? b.cap + Math.PI : b.cap, points: F.points.map((q, j) => { const t = c ? j / (n - 1) : 1 - j / (n - 1), m = q.slice(); m[0] = r1(q[0] + (b.x - a.x) * t); m[1] = r1(q[1] + (b.z - a.z) * t); m[2] = r1(borne((q[2] || 0) + (b.h - a.h) * t, 0, HAUT)); return m; }) };
  }
  /* À quoi se lie le morceau F, tenu en (x, z) ? A : le circuit s'il est ouvert, sinon null ; p : sa piste ; libres : les autres morceaux.
     bornes : les bouts libres des séparateurs (amorces) ; s'il touche l'un d'eux : { accroche, inv }.
     { bout: [-1 pour le circuit, sinon numéro du morceau, 1 à sa sortie ou 0 à son entrée], inv: F se présente à l'envers }, { pres: true } posé sur le milieu d'une route, ou null : il reste détaché. */
  const liable = F => !F.boucle && !F.base; // une boucle n'a pas de bout, et la route de la course ne se lie que quand on la modifie
  function viser(F, A, p, libres, x, z, bornes = []) {
    if (F.boucle) return null; let m = null; const fixe = aTrou(F), essai = (q, G, n) => { for (const cote of [1, 0]) { const c = cote ? bout(G) : tete(G), voir = (e, inv) => { const d = ecartXZ(e, c) - (n < 0 ? 5 : 0); if (d < ACCROCHE - (n < 0 ? 5 : 0) && (!m || d < m.d)) m = { d, bout: [n, cote], inv }; };
      voir(cote ? tete(F) : bout(F), false); if (!fixe) voir(cote ? bout(F) : tete(F), true); voir([x, z], false); } };
    if (A) essai(F, A, -1); libres.forEach((G, n) => { if (liable(G)) essai(F, G, n); }); bornes.forEach(a => { for (const inv of fixe ? [false] : [false, true]) for (const q of [inv ? bout(F) : tete(F), [x, z]]) { const d = ecartXZ(q, [a.x, a.z]) - 5; if (d < ACCROCHE - 5 && (!m || d < m.d)) m = { d, accroche: a, inv }; } }); if (m) return m.accroche ? { accroche: m.accroche, inv: m.inv } : { bout: m.bout, inv: m.inv };
    const i = proche(p, x, z); return ecartXZ([x, z], [p.x[i], p.z[i]]) < p.demi[i] + 8 ? { pres: true } : null; // la portion serait remplacée : il faut vraiment poser le milieu de la pièce sur la route
  }
  /* Lie F au bout visé, puis à ce que son autre bout touche presque. Avec vise.seul, il ne se lie qu'au bout visé. Rend le morceau agrandi, avec elements (les objets des morceaux liés, pas ceux de A), libres (ceux qui restent), devant (points ajoutés avant l'ancien début), ferme (la boucle est bouclée), et de, a : les bouts de F. */
  function lier(A, libres, F, vise, o) {
    const [n, cote] = vise.bout, cible = n < 0 ? A : libres[n]; let reste = libres.filter((_, i) => i !== n), G = vise.inv ? retourner(F) : F, R, devant = 0, ferme = false;
    if (cote) { G = caler(G, bout(cible), cible.c1); R = coller(cible, G); } else { G = caler(G, tete(cible), cible.c0, true); R = coller(G, cible); devant = G.points.length - 1; }
    let de = cote ? cible.points.length - 1 : 0; const a0 = de + G.points.length - 1;
    for (let encore = !vise.seul, k = 0; encore && k < 40; k++) { encore = false;
      for (const L of reste.filter(liable).sort((u, v) => { const e = cote ? bout(R) : tete(R), d = q => Math.min(ecartXZ(tete(q), e), ecartXZ(bout(q), e)); return d(u) - d(v); })) for (const V of aTrou(L) ? [L] : [L, retourner(L)]) {
        const Q = !encore && (cote ? combler(R, V, o) : combler(V, R, o)); if (!Q) continue; encore = true; reste = reste.filter(q => q !== L);
        if (cote) { R = { points: [...Q, ...V.points], c0: R.c0, c1: V.c1, elements: [...objets(R), ...decaler(objets(V), Q.length)] }; caps.set(bout(V)[0] + ',' + bout(V)[1], V.c1); } else { R = { points: [...Q, ...R.points], c0: V.c0, c1: R.c1, elements: [...objets(V), ...decaler(objets(R), Q.length)] }; devant += Q.length; de += Q.length; }
      } }
    if (n < 0 && !vise.seul && R.points.length > 6) { const Q = combler(R, R, o, true); if (Q) { ferme = true; R = { ...R, points: Q }; } }
    return { ...R, libres: reste, devant, ferme, de, a: Math.min(R.points.length - 1, de + a0 - (cote ? cible.points.length - 1 : 0)) };
  }
  /* La piste d'un morceau, pour le dessiner et pour y rouler : un bout de route droite invisible de chaque côté donne la bonne direction à ses extrémités. decal : le numéro de son premier point sur cette piste.
     Un morceau : { points, c0, c1, nom, o } et, si besoin, elements (ce qui est posé dessus) et boucle (il se referme sur lui-même). */
  function pisteLibre(F, largeur, sol = 0, herbe = sol) { // sol : la hauteur ajoutée au morceau ; herbe : jusqu'où descendent ses piliers
    const q = (p, c, d) => [p[0] + Math.sin(c) * d, p[1] + Math.cos(c) * d, p[2] || 0, 0, p[4] || 0, p[5] || 0, ...genre(p)], d = F.boucle ? 0 : 1, P = (d ? [q(tete(F), F.c0, -8), ...F.points, q(bout(F), F.c1, 8)] : F.points).map(p => { const n = p.slice(); n[2] = (n[2] || 0) + sol; return n; }); if (d) for (const j of [0, P.length - 2]) { if (P[j][6]) P[j][6] = 0; if (P[j][8]) P[j][8] = 0; } // ni barrières ni looping au-delà de ses bouts
    return S.detacher(P, largeur, { elements: decaler(objets(F), d), sol: herbe }, d);
  }
  const sautsLus = s => Array.isArray(s) ? s.length === 2 && s.every(f => f > 0 && f < 1) ? s.map(Number) : true : !!s;
  function lireLibres(l) { // relecture : ce qui est illisible est laissé de côté
    let course = false; return (Array.isArray(l) ? l : []).slice(0, 61).map(F => { if (!F || !Array.isArray(F.points) || F.points.length < (F.boucle || F.base ? 4 : 2) || F.points.length > MAX_POINTS || ![F.c0, F.c1].every(Number.isFinite) || !F.points.every(q => Array.isArray(q) && q.length >= 2 && q.every(Number.isFinite))) return null;
      const b = !course && F.base, el = lireElements(F.elements); course ||= !!b; if (b) return { points: lirePoints(F.points), c0: F.c0, c1: F.c1, nom: 'assemblage', o: {}, elements: el, base: { ouvert: !!b.ouvert, pose: !!b.pose, doux: !!b.doux, bords: !!b.bords, sauts: sautsLus(b.sauts) } };
      return { points: F.points.map(q => point(q[0], q[1], q[2], q[3] === 1 || S.SOLS[q[3]] ? q[3] : 0, borne(q[4] || 0, -DEVERS, DEVERS), q[5] ? borne(q[5], 6, 40) : 0, genre(q))), c0: F.c0, c1: F.c1, nom: typeof F.nom === 'string' ? F.nom : 'assemblage', o: F.o && typeof F.o === 'object' ? F.o : {}, ...(el && el.length ? { elements: el } : {}), ...(F.boucle ? { boucle: true } : {}) }; }).filter(Boolean);
  }
  // Les objets de F, aux mêmes places le long de G : le même morceau, avec d'autres réglages ou plus de points.
  function reporter(l, F, G, largeur) {
    if (!l || !l.length || F.points.length === G.points.length) return l || []; const p = pisteLibre({ ...F, elements: null }, largeur), q = pisteLibre({ ...G, elements: null }, largeur);
    return l.map(e => ({ ...e, u: Math.max(0, q.u[q.depart + Math.round((p.place(e.u + p.decal) - p.depart) / (p.arrivee - p.depart) * (q.arrivee - q.depart))] - q.decal) }));
  }
  /* L'éditeur ne modifie qu'une route à la fois : celle de c (points, ouvert, elements, pose...). Pour en modifier une autre, elles échangent leurs places : la route de la course attend dans c.libres, avec base, tout ce qui n'est qu'à elle, puis revient telle quelle.
     activer(c, n) : la route c.libres[n] devient celle qu'on modifie. rentrer(c) : la route de la course reprend sa place. p : la piste de la route qu'on quitte. */
  const capsDe = (P, p) => ({ c0: p ? S.cap(p, p.debut) : Math.atan2(P[1][0] - P[0][0], P[1][1] - P[0][1]), c1: capFinal(P) });
  function activer(c, n, largeur, p) {
    if (c.libres.some(F => F.base)) { rentrer(c, p); p = null; } const F = c.libres[n], points = F.boucle ? F.points : etoffer(F, largeur);
    const A = { points: c.points, ...capsDe(c.points, p), nom: 'assemblage', o: {}, elements: c.elements, base: { ouvert: c.ouvert, pose: c.pose, doux: c.doux, bords: c.bords, sauts: c.sauts, avant: { F, points } } };
    return Object.assign(c, { points: points.map(q => q.slice()), ouvert: !F.boucle, elements: reporter(objets(F), F, { ...F, points }, largeur).map(q => ({ ...q })), pose: true, doux: true, bords: true, sauts: !!c.sauts, libres: c.libres.map((G, i) => i === n ? A : G) });
  }
  function rentrer(c, p) {
    const n = c.libres.findIndex(F => F.base); if (n < 0) return c; const A = c.libres[n], { avant, ...b } = A.base, memes = (a, b) => JSON.stringify(a) === JSON.stringify(b); let G = { points: c.points, ...capsDe(c.points, p), nom: 'assemblage', o: {} }, l = c.elements || [];
    if (avant && c.ouvert === !avant.F.boucle && memes(c.points, avant.points)) { G = { ...avant.F }; const F = { ...G, points: avant.points }; l = memes(l, reporter(objets(G), G, F, c.largeur)) ? objets(G) : reporter(l, F, G, c.largeur); } // sa forme n'a pas changé : elle garde ses réglages de pièce
    delete G.elements; delete G.boucle; if (l.length) G.elements = l; if (!c.ouvert) G.boucle = true;
    return Object.assign(c, { points: A.points, elements: A.elements, ...b, sauts: c.sauts && (Array.isArray(b.sauts) ? b.sauts : true), libres: c.libres.map((F, i) => i === n ? G : F) });
  }

  /* ---------- Sauts : deux bouts de route séparés par un vide ---------- */
  // Le saut dont le point j est un bord : { a: fin du tremplin, b: début de la réception, cote: 1 si j est la réception, 0 si c'est le tremplin }, ou null.
  function sautDe(P, ouvert, j) {
    const n = P.length, t = i => (P[i] || [])[3] === 1, av = i => i ? i - 1 : ouvert ? -1 : n - 1, ap = i => i < n - 1 ? i + 1 : ouvert ? -1 : 0; if (!P[j]) return null;
    if (!t(j)) { let a = av(j); if (a < 0 || !t(a)) return null; for (let k = 0; k < n && av(a) >= 0 && t(av(a)); k++) a = av(a); return { a, b: j, cote: 1 }; }
    let b = ap(j); for (let k = 0; k < n && b >= 0 && t(b); k++) b = ap(b); const m = av(j); return b < 0 || m >= 0 && t(m) ? null : { a: j, b, cote: 0 };
  }
  // La réception vue du tremplin : { longueur, decalage (à droite), hauteur, angle (vers la droite, degrés) }
  function mesurerSaut(p, s) {
    const P = p.points, A = P[s.a], B = P[s.b], n = p.n; let i = p.place(s.a), j = p.place(s.b); for (let k = 0; k < n && p.trou[i]; k++) i = (i + n - 1) % n; for (let k = 0; k < n && p.trou[j]; k++) j = (j + 1) % n;
    const x = B[0] - A[0], z = B[1] - A[1], X = p.dx[i], Z = p.dz[i], X2 = p.dx[j], Z2 = p.dz[j];
    return { i, j, X, Z, longueur: x * X + z * Z, decalage: z * X - x * Z, hauteur: (B[2] || 0) - (A[2] || 0), angle: Math.atan2(X2 * -Z + Z2 * X, X2 * X + Z2 * Z) / RAD };
  }
  // Prépare le bord k (cote 1 : la réception) : deux points de plus tout près, pour qu'il bouge d'un bloc sans tordre le reste. Rend { points, k }.
  function socle(p, P, k, cote) {
    const n = p.n; let i = p.place(k); for (let q = 0; q < n && p.trou[i]; q++) i = (i + (cote ? 1 : n - 1)) % n;
    const ici = P[k]; for (const d of [26, 13]) { const m = Math.round(d / p.pas), j = i + (cote ? m : -m), l = p.ouvert ? j : (j + n) % n; if (p.ouvert && (l < p.debut + 4 || l > p.fin - 4)) continue; let vide = false; for (let q = 0; q <= m + 4; q++) vide ||= !!p.trou[(i + (cote ? q : -q) + n) % n]; if (vide) continue;
      const Q = S.creerPiste(P, p.largeur, true, { ouvert: p.ouvert, doux: true, bords: true, elements: [], trace: true }), e = proche(Q, p.x[l], p.z[l], p.h[l]); P = couper(Q, P, e).points; }
    return { points: P, k: P.indexOf(ici) };
  }
  /* Bouge un bord d'un saut, avec la route qui le touche (26 m environ et deux points au moins, pour rester droite, ou toute la suite). s : voir sautDe ; x, z : déplacement, h : hauteur en plus, tourne : angle en plus vers la droite, en degrés. La réception tourne sur son bord, le tremplin sur son pied : la route qui y mène ne fait qu'un virage. */
  function groupeBord(P, ouvert, s, suite) {
    const n = P.length, k = s.cote ? s.b : s.a, sens = s.cote ? 1 : -1, autre = s.cote ? s.a : s.b, G = [k];
    for (let j = k + sens, l = 0; ; j += sens) { const i = ouvert ? j : (j + n) % n; if (i < 0 || i >= n || i === autre || G.length >= n - 3) break; const q = P[G[G.length - 1]]; if (P[sens > 0 ? G[G.length - 1] : i][3] === 1 && !suite) break; l += ecartXZ(P[i], q); if (!suite && l > 32 && G.length > 2) break; G.push(i); }
    return G;
  }
  function bougerBord(P, ouvert, s, { x = 0, z = 0, h = 0, tourne = 0 }, suite) {
    const G = groupeBord(P, ouvert, s, suite), k = G[0], c = P[s.cote ? k : G[G.length - 1]], t = -tourne * RAD, C = Math.cos(t), N = Math.sin(t);
    const Q = P.slice(); for (const i of G) { const q = P[i].slice(), u = q[0] - c[0], v = q[1] - c[1]; q[0] = r1(c[0] + x + u * C + v * N); q[1] = r1(c[1] + z + v * C - u * N); if (s.cote || i === k) q[2] = r1(borne((q[2] || 0) + h, 0, HAUT)); Q[i] = q; }
    if (G.some(i => Math.abs(Q[i][0]) > LIMITE || Math.abs(Q[i][1]) > LIMITE)) throw new Error('le circuit sortirait du terrain'); return Q;
  }
  // De combien tourner le tremplin, vers la droite et en degrés, pour qu'il pointe vers la réception.
  function viserSaut(P, ouvert, s) { const G = groupeBord(P, ouvert, { ...s, cote: 0 }), c = P[G[G.length - 1]], cap = q => Math.atan2(q[0] - c[0], q[1] - c[1]), a = (cap(P[s.a]) - cap(P[s.b])) / RAD; return ((a + 180) % 360 + 360) % 360 - 180; }
  // Un trou neuf dans une route plate ne peut pas être sauté : son bord monte en tremplin. avant : les points d'avant le trou.
  function elancer(P, avant, largeur, ouvert) {
    const o = { ouvert, doux: true, bords: true, elements: [], trace: true }, p = S.creerPiste(P, largeur, true, o), neufs = P.filter((q, j) => q[3] === 1 && !avant.some(v => v[3] === 1 && ecartXZ(v, q) < 1) && (sautDe(P, ouvert, j) || {}).cote === 0);
    for (const q of neufs) {
      const j = P.indexOf(q), m = mesurerSaut(p, sautDe(P, ouvert, j)), s = sauts(p).find(s => s.fin === m.j); if (!s || s.vitesse < Infinity) continue;
      const t = socle(S.creerPiste(P, largeur, true, o), P, j, 0); P = bougerBord(t.points, ouvert, sautDe(t.points, ouvert, t.k), { h: Math.round(borne(s.longueur * 0.1 + Math.max(0, m.hauteur), 3, 12)) });
    }
    return P;
  }
  // Prolonge le circuit ouvert A par un saut jusqu'au morceau F, là où il est, avec un tremplin si la route ne monte pas assez. sol : hauteur de l'herbe.
  function sauter(A, F, sol = 0, elan) {
    const e = bout(A); if (!aTrou(F) && ecartXZ(bout(F), e) < ecartXZ(tete(F), e) - 1) F = retourner(F); if (A.points.length + F.points.length > MAX_POINTS) throw new Error(`un circuit a ${MAX_POINTS} points au plus`);
    const j = e.slice(); while (j.length < 4) j.push(0); j[3] = 1; const G = F.points.map(q => { const n = q.slice(); n[2] = r1((n[2] || 0) + sol); return n; }), z = G[G.length - 1]; caps.set(z[0] + ',' + z[1], F.c1);
    const tout = [...A.points.slice(0, -1), j, ...G], p = S.creerPiste(tout, 14, true, { ouvert: true, doux: true, bords: true, elements: [], trace: true }), m = sauts(p).pop();
    if (!elan && !(m && m.vitesse < Infinity)) {
      const X = Math.sin(A.c1), Z = Math.cos(A.c1), d = (G[0][0] - e[0]) * X + (G[0][1] - e[1]) * Z, hauteur = Math.round(borne(G[0][2] - (e[2] || 0) - d * 0.1, 4, 16)); if (d - hauteur * 5 < 12) throw new Error(`éloigne cette pièce : il faut ${hauteur * 5 + 12} m devant l'arrivée pour un tremplin`);
      return sauter({ points: relief(A.points, PROFILS.rampe({ hauteur })), c0: A.c0, c1: A.c1 }, F, sol, true);
    }
    return { points: tout, de: A.points.length, a: A.points.length + G.length - 1, elements: decaler(objets(F), A.points.length) };
  }

  /* ---------- Pièces composées ---------- */
  const larges = (P, l, { longueur }) => { const n = P.length, Q = ligne(ligne(ligne(P, { longueur: 25, n: 1 }), { longueur, n: Math.max(1, Math.round(longueur / 35)) }), { longueur: 25, n: 1 }); for (let j = n; j < Q.length - 1; j++) Q[j][5] = l; return Q; }; // change de largeur puis revient
  const composees = { // s : 1 à droite, -1 à gauche
    vrille: (P, { angle, longueur }, s) => { const n = P.length, Q = ligne(P, { longueur, n: 4 }); [s * angle, 0, -s * angle, 0].forEach((d, j) => { Q[n + j][4] = d; }); return Q; },
    escargot: (P, { rayon, tours, montee }, s) => { const n = Math.round(tours * 4), fin = Math.max(18, rayon - tours * 26); for (let k = 0; k < n; k++) P = virage(P, { angle: s * 90, rayon: rayon + (fin - rayon) * k / Math.max(1, n - 1), montee: montee / n, devers: 15 }); return ligne(P, { longueur: rayon + 40 }); },
    // Une route qui se couche peu à peu jusqu'à `devers`, puis se redresse. angle 0 : tout droit sur `longueur`.
    mur: (P, { angle = 0, rayon, montee = 0, devers, longueur = 0, elan = Math.max(20, devers) }, s) => {
      const plie = d => { P = ligne(P, { longueur: elan, n: 1 }); P[P.length - 1][4] = s * d || 0; }; plie(devers); // d'un seul tenant : la route se couche sans à-coup
      if (angle) P = virage(P, { angle: s * angle, rayon, montee, devers }); else { const n = P.length; P = ligne(P, { longueur, montee }); for (let k = n; k < P.length; k++) P[k][4] = s * devers; }
      plie(0); return P;
    },
    tourne: (P, o) => Math.abs(o.devers || 0) > 60 ? composees.mur(P, { ...o, angle: Math.abs(o.angle) }, Math.sign(o.angle)) : virage(P, o), // un virage penché jusqu'à la verticale : il faut de quoi se coucher avant et se redresser après
    serpentin: (P, { nombre, longueur, rayon }) => { for (let k = 0; k < nombre; k++) P = ligne(virage(P, { angle: k & 1 ? -180 : 180, rayon }), { longueur }); return P; },
    resserre: (P, { rayon }, s) => virage(virage(virage(P, { angle: s * 45, rayon: rayon * 1.8 }), { angle: s * 45, rayon: rayon * 1.3 }), { angle: s * 60, rayon }),
    decale: (P, { angle, rayon }, s) => virage(virage(P, { angle: s * angle, rayon }), { angle: -s * angle, rayon }),
    escalier: (P, { nombre, montee }) => { for (let k = 0; k < nombre; k++) P = ligne(ligne(P, { longueur: 18, montee, n: 1 }), { longueur: 22, n: 1 }); return P; },
    sautVirage: (P, { angle, rayon, trou, hauteur }, s) => { const Q = virage(P, { angle: s * angle, rayon, montee: hauteur }); Q[Q.length - 1][3] = 1; return virage(ligne(Q, { longueur: trou, montee: -hauteur * 0.6, n: 1 }), { angle: s * angle, rayon, montee: -hauteur * 0.4 }); },
    // un saut dont la réception est décalée et tournée
    sautDecale: (P, { hauteur, trou, decalage, tourne }, s) => { const F = bloc(Q => ligne(Q, { longueur: 40 })), Q = relief(P, PROFILS.rampe({ hauteur })), b = Q[Q.length - 1], a = capFinal(Q), t = a - s * tourne * RAD, x = b[0] + Math.sin(a) * trou - Math.cos(a) * s * decalage, z = b[1] + Math.cos(a) * trou + Math.sin(a) * s * decalage; Q[Q.length - 1] = [...b.slice(0, 3), 1, 0, 0]; return ajouter(Q, caler(F, [x, z, Math.max(0, (P[P.length - 1][2] || 0) + 1)], t).points, t); },
    // La route monte tout droit, fait le tour la tête en bas et ressort à côté de son entrée, dans le même sens. ecart : du milieu de l'entrée au milieu de la sortie.
    looping: (P, { hauteur, ecart = 22 }, s) => { const Q = ligne(P, { longueur: 30, n: 1 }), b = Q[Q.length - 1], a = capFinal(Q), [x, z] = suivante(ecart, hauteur, a, s); Q[Q.length - 1] = avecLooping(b, hauteur); return ligne(ajouter(Q, [point(b[0] + x, b[1] + z, b[2] || 0)], a), { longueur: 30, n: 1 }); }, // la route ressort de ecart m à côté, et un peu plus loin : ainsi elle n'a pas à tourner
    // La première route d'un séparateur : elle s'écarte d'un côté pendant que la 2e, l'objet 'branche', s'écarte de l'autre. s : 1 quand elles se séparent, -1 quand elles se réunissent.
    fourche: (P, { longueur, ecart }, s) => { const b = P[P.length - 1], a = capFinal(P), N = Math.max(4, Math.round(longueur / 15)); return ajouter(P, Array.from({ length: N }, (_, k) => { const t = (k + 1) / N, d = longueur * t, e = -s * ecart / 2 * t * t * (3 - 2 * t); return point(b[0] + Math.sin(a) * d - Math.cos(a) * e, b[1] + Math.cos(a) * d + Math.sin(a) * e, b[2] || 0); }), a); },
    retrecie: (P, o) => larges(P, o.largeur, o),
    // façon Trackmania
    entonnoir: (P, { longueur, large, etroit }) => { const n = P.length, Q = ligne(ligne(P, { longueur: 30, n: 1 }), { longueur, n: 3 }); [0, 1, 2, 3].forEach(k => { Q[n + k][5] = Math.round(large + (etroit - large) * k / 3); }); return ligne(Q, { longueur: 30, n: 1 }); },
    paroisAlternees: (P, { nombre, longueur, devers }, s) => { for (let k = 0; k < nombre; k++) P = composees.mur(P, { longueur, devers }, k & 1 ? -s : s); return P; },
    zigzag: (P, { nombre, longueur, rayon }, s) => { for (let k = 0; k < nombre; k++) P = ligne(virage(P, { angle: (k & 1 ? -s : s) * 90, rayon }), { longueur, n: 1 }); return P; },
    // on monte tout droit, puis on descend en virages relevés : en lacets, ou en tournant sur soi
    toboggan: (P, { hauteur, rayon, devers }, s) => { P = ligne(ligne(P, { longueur: hauteur * 5, montee: hauteur }), { longueur: 30, n: 1 }); [90, -180, 90].forEach((a, k) => { P = composees.tourne(P, { angle: s * a, rayon, montee: -hauteur * (k === 1 ? 0.5 : 0.25), devers }); }); return P; },
    colimacon: (P, { hauteur, tours, rayon, devers }, s) => composees.tourne(ligne(ligne(P, { longueur: hauteur * 5, montee: hauteur }), { longueur: 30, n: 1 }), { angle: s * 360 * tours, rayon, montee: -hauteur, devers }),
    croisee: (P, { rayon, hauteur }, s) => ligne(virage(ligne(P, { longueur: rayon + 20 }), { angle: s * 270, rayon, montee: hauteur }), { longueur: rayon + 20 }), // passe au-dessus d'elle-même
    ferACheval: (P, { rayon, ouverture }, s) => virage(virage(virage(P, { angle: -s * ouverture, rayon: rayon * 1.2 }), { angle: s * (180 + 2 * ouverture), rayon }), { angle: -s * ouverture, rayon: rayon * 1.2 }),
    lacets: (P, { nombre, longueur, rayon, montee }) => { for (let k = 0; k < nombre; k++) P = ligne(virage(P, { angle: k & 1 ? -180 : 180, rayon, montee: montee / 2 }), { longueur, montee: montee / 2 }); return P; }
  };

  /* ---------- Formes simples ---------- */
  // Les côtés d'une forme : [longueur, angle tourné au bout, en degrés], puis le cap du premier. longueur et largeur : la taille hors tout.
  const COTES = {
    carre: L => [Array(4).fill([L, 90]), 90], rectangle: (L, l) => [[[L, 90], [l, 90], [L, 90], [l, 90]], 90], triangle: L => [Array(3).fill([L, 120]), 90], hexagone: L => [Array(6).fill([L / 2, 60]), 90],
    losange: (L, l) => { const c = Math.hypot(L, l) / 2, a = 2 * Math.atan(l / L) / RAD; return [[[c, 180 - a], [c, a], [c, 180 - a], [c, a]], 90 + a / 2]; }, etoile: L => [Array.from({ length: 10 }, (_, i) => [L * 0.382, i & 1 ? 144 : -72]), 126]
  };
  // Les morceaux d'une forme : [longueur] tout droit ou [angle, rayon]. boucle : le tour complet, depuis le milieu du premier côté. Sinon la route entre par un coin, fait le tour et ressort en croisant son entrée ; plat : ce qui reste au sol avant et après.
  function contour(nom, { longueur: L, largeur: l = L, arrondi = 20 }, boucle) {
    if (nom === 'cercle' || nom === 'ovale') { // un ovale est fait de deux demi-tours ; un cercle est un ovale sans ligne droite
      const R = (nom === 'cercle' ? L : Math.min(l, L)) / 2, d = nom === 'cercle' ? 0 : Math.max(0, L - l); return boucle ? { cap: 90, tour: [[d / 2], [180, R], [d], [180, R], [d / 2]] } : { avant: d + 0.27 * R + 18, tour: [[180, R], [d], [150, R]], apres: 0.27 * R + 34 };
    }
    const [C, cap] = COTES[nom](L, l), n = C.length, t = C.map(([, a]) => Math.tan(Math.abs(a) * RAD / 2)), R = Math.min(arrondi, ...C.map(([c], i) => 0.92 * c / (t[i] + t[(i + n - 1) % n]))), der = n - 1, tour = [], hors = Math.min(35, 16 / Math.abs(Math.sin(C[der][1] * RAD)));
    const demi = (C[0][0] - R * (t[0] + t[der])) / 2; // une boucle part du milieu de sa première ligne droite
    C.forEach(([c, a], i) => { tour.push([boucle && !i ? demi : c - (i ? R * t[i - 1] : 0) - (i < der || boucle ? R * t[i] : 0)]); if (i < der || boucle) tour.push([a, R]); }); if (boucle) tour.push([demi]);
    return { cap, avant: hors, tour, apres: hors };
  }
  const suivre = (P, tour, sens, montee = 0) => { const long = ([a, R]) => R ? Math.abs(a) * RAD * R : a, T = tour.reduce((s, q) => s + long(q), 0); for (const q of tour) if (long(q) > 1) P = q[1] ? virage(P, { angle: sens * q[0], rayon: q[1], montee: montee * long(q) / T }) : ligne(P, { longueur: q[0], montee: montee * q[0] / T }); return P; };
  function forme(nom, o, x = 0, z = 0, tourne = 0) { // un circuit fermé, centré en (x, z)
    const c = contour(nom, o, true), a = (c.cap + tourne) * RAD, k = 0.01; caps.set(k + ',0', a); const P = suivre([[k - Math.sin(a) * 20, -Math.cos(a) * 20, 0], [k, 0, 0]], c.tour, -1).slice(1, -1), m = j => { const v = P.map(q => q[j]); return (Math.min(...v) + Math.max(...v)) / 2; }, mx = x - m(0), mz = z - m(1), Q = P.map(q => point(q[0] + mx, q[1] + mz));
    if (Q.some(q => Math.abs(q[0]) > LIMITE - 30 || Math.abs(q[1]) > LIMITE - 30)) throw new Error('cette forme sort du terrain'); return Q;
  }
  // La même forme au bout de P : la route en fait le tour et repasse par-dessus son entrée, sur un pont.
  function tourDe(P, nom, o) { const c = contour(nom, o, false); return ligne(suivre(ligne(P, { longueur: c.avant }), c.tour, 1, 7), { longueur: c.apres }); }

  /* ---------- Circuit entier ou points choisis ---------- */
  // choix : numéros des points. angle en degrés, miroir gauche-droite.
  function transformer(P, choix, { angle = 0, echelle = 1, miroir = false }) {
    const c = choix.length > 1 ? choix : P.map((_, i) => i), cx = c.reduce((s, i) => s + P[i][0], 0) / c.length, cz = c.reduce((s, i) => s + P[i][1], 0) / c.length, C = Math.cos(angle * RAD), N = Math.sin(angle * RAD);
    const f = (x, z) => { const a = (x - cx) * echelle * (miroir ? -1 : 1), b = (z - cz) * echelle; return [cx + a * C - b * N, cz + a * N + b * C]; };
    const suite = P.map((q, i) => { if (!c.includes(i)) return q; const [x, z] = f(q[0], q[1]), n = q.slice(); n[0] = r1(x); n[1] = r1(z); if (miroir && n[4]) n[4] = -n[4]; return n[8] && echelle !== 1 ? avecLooping(n, n[8] * echelle) : n; });
    if (suite.some(q => Math.abs(q[0]) > LIMITE || Math.abs(q[1]) > LIMITE)) throw new Error('le circuit sortirait du terrain');
    return { points: suite, tout: c.length === P.length, f };
  }
  function inverser(P, elements, ouvert) {
    const n = P.length, nu = i => ouvert ? n - 1 - i : (n - i) % n; // nouveau numéro du point i, et l'inverse
    const points = P.map((_, i) => { const k = nu(i), q = P[k], s = [q[0], q[1], q[2] || 0, (ouvert && !k ? 0 : P[(k + n - 1) % n][3]) || 0, -(q[4] || 0) || 0, q[5] || 0, ...genre([...Array(6), (ouvert && !k ? q : P[(k + n - 1) % n])[6], q[7], ouvert && !k ? 0 : P[(k + n - 1) % n][8]])]; return s; });
    return { points, elements: elements && elements.map(q => ({ ...q, u: ouvert ? n - 1 - q.u : (n - q.u) % n, ...(q.a ? { a: angle180(-q.a) } : {}), ...(q.t === 'branche' ? { inv: !q.inv } : {}), e: -(q.e || 0) || 0 })) };
  }
  const departIci = (P, elements, k) => ({ points: [...P.slice(k), ...P.slice(0, k)], elements: elements && elements.map(q => ({ ...q, u: (q.u - k + P.length) % P.length })) });

  // Un trait à main levée devient des points réguliers ; il se referme si ses deux bouts sont proches.
  function tracer(trait) {
    const c = [0]; for (let i = 1; i < trait.length; i++) c.push(c[i - 1] + Math.hypot(trait[i][0] - trait[i - 1][0], trait[i][1] - trait[i - 1][1]));
    const L = c[c.length - 1]; if (!(L >= 120)) throw new Error('trait trop court, dessine au moins 120 m');
    const a = trait[0], z = trait[trait.length - 1], ecart = Math.hypot(a[0] - z[0], a[1] - z[1]), ferme = ecart < Math.min(60, L * 0.25);
    const n = borne(Math.round(L / 40), 5, 200), en = d => { let j = 0; while (j < c.length - 2 && c[j + 1] < d) j++; const t = borne((d - c[j]) / (c[j + 1] - c[j] || 1), 0, 1); return [0, 1].map(k => trait[j][k] + (trait[j + 1][k] - trait[j][k]) * t); };
    const points = []; // chaque point est la moyenne du trait autour de lui : la main tremble
    for (let k = 0; k < (ferme && ecart > 16 ? n + 1 : ferme ? n : n + 1); k++) { let x = 0, y = 0; for (let j = -4; j <= 4; j++) { const d = L * k / n + j * (k === 0 || k === n ? 0 : 3), q = en(borne(d, 0, L)); x += q[0] / 9; y += q[1] / 9; } points.push(point(x, y)); }
    return { points, ouvert: !ferme };
  }

  /* ---------- Plusieurs pièces à la fois ---------- */
  // Chaque route a un numéro qui ne change pas quand on passe de l'une à l'autre (activer, rentrer) : -1 pour celle de la course, sinon sa place dans c.libres.
  const routeActive = c => c.libres.findIndex(F => F.base), routeDe = (c, n) => { const b = routeActive(c); return n === b ? c : c.libres[n < 0 ? b : n]; }, auSol = c => Math.min(...[c, ...c.libres].flatMap(F => F.points.map(q => q[2] || 0)));
  /* lot : { routes: numéros des routes entières, points: numéros des points de la route qu'on modifie, cubes, zones: leurs places dans c, objets: [{ x, z }] }. m : { x, z : déplacement, h : hauteur en plus, tour : quarts de tour vers la droite }.
     Tout bouge d'un bloc. Rend { points, libres, cubes, zones, objets } changés, sans toucher à c ; refuse de sortir du terrain. */
  function etendueLot(c, lot) { // [x min, z min, x max, z max]
    const P = [...lot.routes.flatMap(n => routeDe(c, n).points), ...lot.points.map(i => c.points[i]), ...lot.cubes.flatMap(i => { const q = c.cubes[i]; return [[q.x, q.z], [q.x + q.l, q.z + q.p]]; }), ...(lot.objets || []).map(q => [q.x, q.z])], X = P.map(q => q[0]), Z = P.map(q => q[1]); return [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)];
  }
  function bougerLot(c, lot, { x = 0, z = 0, h = 0, tour = 0 }) {
    const entieres = new Set(lot.routes.map(n => routeDe(c, n))), C = new Set(lot.cubes), Z = new Set(lot.zones), K = new Set(lot.points), t = (tour % 4 + 4) % 4, co = [1, 0, -1, 0][t], si = [0, 1, 0, -1][t];
    const [x0, z0, x1, z1] = etendueLot(c, lot), cx = surPas((x0 + x1) / 2), cz = surPas((z0 + z1) / 2), f = (a, b) => [cx + x + (a - cx) * co - (b - cz) * si, cz + z + (a - cx) * si + (b - cz) * co]; // autour d'un coin de la grille : les blocs y restent
    const H = [...[...entieres].flatMap(F => F.points), ...lot.points.map(i => c.points[i])].map(q => q[2] || 0).concat(lot.cubes.map(i => c.cubes[i].y)); if (H.length) h = borne(h, -Math.min(...H), HAUT - Math.max(...H));
    const dehors = (a, b) => { if (Math.abs(a) > LIMITE || Math.abs(b) > LIMITE) throw new Error('ces pièces sortiraient du terrain'); }, pt = q => { const n = q.slice(), [a, b] = f(q[0], q[1]); dehors(a, b); n[0] = r2(a); n[1] = r2(b); if (h) n[2] = r1((q[2] || 0) + h); return n; };
    const route = P => { const Q = P.map(pt), z = Q[Q.length - 1]; caps.set(z[0] + ',' + z[1], capFinal(P) - t * Math.PI / 2); return Q; };
    const r = { points: entieres.has(c) ? route(c.points) : K.size ? c.points.map((q, i) => K.has(i) ? pt(q) : q) : c.points, libres: c.libres.map(F => entieres.has(F) ? { ...F, points: route(F.points), c0: F.c0 - t * Math.PI / 2, c1: F.c1 - t * Math.PI / 2 } : F) };
    const monte = h - (h ? auSol({ ...c, ...r }) - auSol(c) : 0); // l'herbe suit la route la plus basse, et la hauteur d'un bloc part de l'herbe
    r.cubes = c.cubes.map((q, i) => { if (!C.has(i)) return q; const [a, b] = f(q.x + q.l / 2, q.z + q.p / 2), [l, p] = t & 1 ? [q.p, q.l] : [q.l, q.p]; dehors(a - l / 2, b - p / 2); dehors(a + l / 2, b + p / 2); return { ...q, x: surPas(a - l / 2, FIN), z: surPas(b - p / 2, FIN), l, p, y: Math.round(borne(q.y + monte, 0, HAUT)) }; });
    r.zones = (c.zones || []).map((q, i) => { if (!Z.has(i)) return q; const [a, b] = f(q.x, q.z); return { ...q, x: a, z: b, ...(q.y === undefined ? {} : { y: q.y + h }) }; }); r.objets = (lot.objets || []).map(q => f(q.x, q.z)); return r;
  }
  /* Le bout de la route F entre les points de, a (compris), comme un morceau à part, avec ce qui est posé dessus. Sur une boucle, de peut être après a. p : la piste de F ; l : ses objets. */
  function extrait(P, boucle, l, de, a, p) {
    const n = P.length, m = boucle ? (a - de + n) % n : a - de, cap = k => S.cap(p, p.place(k)), Q = Array.from({ length: m + 1 }, (_, k) => P[(de + k) % n].slice()); if (Q[m][3]) Q[m][3] = 0; if (Q[m][8]) Q[m] = avecLooping(Q[m], 0); // plus rien après le dernier point
    const el = l.filter(q => !LIGNES[q.t]).map(q => ({ ...q, u: boucle ? (q.u - de + n) % n : q.u - de })).filter(q => q.u >= 0 && q.u <= m); return { points: Q, c0: cap(de), c1: cap(a), nom: 'assemblage', o: {}, ...(el.length ? { elements: el } : {}) };
  }
  // D'où à où vont les points choisis : sur une boucle, le plus grand vide entre deux points choisis reste dehors.
  function portionDe(points, n, boucle) { const s = [...points].sort((a, b) => a - b), der = s.length - 1; if (!boucle) return [s[0], s[der]]; let m = der, v = s[0] + n - s[der]; for (let j = 0; j < der; j++) if (s[j + 1] - s[j] > v) { v = s[j + 1] - s[j]; m = j; } return [s[(m + 1) % s.length], s[m]]; }
  // Une copie des routes, du bout de route choisi et des blocs du lot : { libres, cubes }. piste : celle de la route qu'on modifie ; el : ses objets. Les lignes ne sont pas copiées.
  function extraireLot(c, lot, piste, el = c.elements || []) {
    const libres = lot.routes.map(n => { const F = routeDe(c, n), { base, elements, boucle, ...G } = F === c ? { points: c.points, ...capsDe(c.points, piste), nom: 'assemblage', o: {}, elements: el, boucle: !c.ouvert } : F, l = (elements || []).filter(q => !LIGNES[q.t]); return { ...G, points: G.points.map(q => q.slice()), ...(l.length ? { elements: l.map(q => ({ ...q })) } : {}), ...(base ? base.ouvert ? {} : { boucle: true } : boucle ? { boucle: true } : {}) }; });
    if (lot.points.length > 1) libres.push(extrait(c.points, !c.ouvert, el, ...portionDe(lot.points, c.points.length, !c.ouvert), piste)); return { libres, cubes: lot.cubes.map(i => ({ ...c.cubes[i] })) };
  }
  // Ajoute à c des routes et des blocs extraits. Rend { libres, cubes, lot } : lot désigne ce qui vient d'arriver.
  function poserLot(c, { libres, cubes }) {
    if (c.cubes.length + cubes.length > MAX_CUBES) throw new Error(`${MAX_CUBES} blocs au plus`); if (c.libres.filter(F => !F.base).length + libres.length > 60) throw new Error('60 morceaux détachés au plus');
    return { libres: [...c.libres, ...libres], cubes: [...c.cubes, ...cubes], lot: { routes: libres.map((_, i) => c.libres.length + i), points: [], cubes: cubes.map((_, i) => c.cubes.length + i), zones: [] } };
  }

  /* ---------- Vérifications ---------- */
  // Chaque trou : sa longueur et la vitesse qu'il faut pour le passer (km/h), en suivant la même chute que la voiture.
  function sauts(p) {
    const l = [], n = p.n; if (!p.trou.some(t => t)) return l;
    for (let i = p.debut; i <= p.fin; i++) {
      const b = p.ouvert ? i - 1 : (i + n - 1) % n; if (!p.trou[i] || b < 0 || p.trou[b]) continue;
      let j = i, k = 0; while (p.trou[j] && k++ < n) j = (j + 1) % n;
      const ex = p.x[j] - p.x[b], ez = p.z[j] - p.z[b], d = p.bords ? Math.max(0, ex * p.dx[b] + ez * p.dz[b]) : Math.hypot(ex, ez), cote = p.bords ? ez * p.dx[b] - ex * p.dz[b] : 0, dh = p.h[j] - p.h[b], q = Math.tan(p.pente[b]) * d - dh;
      l.push({ i, bord: b, fin: j, longueur: d, cote, acote: d < 1 || Math.abs(cote) > d * 0.3 + p.demi[b] + p.demi[j], vitesse: d < 1 ? Infinity : q > 0.01 ? d * Math.sqrt(S.GRAVITE / (2 * q)) * 3.6 : Infinity });
    }
    return l;
  }
  // Le looping dont le point j est l'entrée ou la sortie : le numéro de son entrée, ou -1.
  function loopingDe(P, ouvert, j) { const n = P.length, v = k => k >= 0 && P[k] && P[k][8] && P[k][3] !== 1 && !(ouvert && k === n - 1); return v(j) ? j : v(j ? j - 1 : ouvert ? -1 : n - 1) ? (j + n - 1) % n : -1; }
  const suivante = (ecart, hauteur, cap, s) => { const t = Math.atan2(ecart, Math.PI * hauteur), c = ecart * Math.cos(t) * s, d = ecart * Math.sin(t); return [Math.sin(cap) * d - Math.cos(cap) * c, Math.cos(cap) * d + Math.sin(cap) * c]; }; // de l'entrée à la sortie d'un looping
  const ecartLooping = (P, k) => Math.round(ecartXZ(P[k], P[(k + 1) % P.length]));
  // Change la hauteur d'un looping, ou l'écart entre son entrée et sa sortie. Sur une route ouverte, toute la suite se décale avec la sortie. p : la piste de P.
  function reglerLooping(P, p, k, hauteur, ecart) {
    const n = P.length, a = P[k], j = (k + 1) % n, b = P[j], cap = S.cap(p, p.place(k)), s = (b[1] - a[1]) * Math.sin(cap) - (b[0] - a[0]) * Math.cos(cap) < 0 ? -1 : 1, [x, z] = suivante(ecart, hauteur, cap, s), X = a[0] + x - b[0], Z = a[1] + z - b[1];
    const Q = P.map((q, i) => { if (i === k) return avecLooping(q, hauteur); if (p.ouvert ? i < j : i !== j) return q; const m = q.slice(); m[0] = r1(q[0] + X); m[1] = r1(q[1] + Z); return m; }); if (Q.some(q => Math.abs(q[0]) > LIMITE || Math.abs(q[1]) > LIMITE)) throw new Error('le circuit sortirait du terrain'); return Q;
  }
  // Enlève un looping. Sur une route ouverte, la suite vient se remettre en face ; sur une boucle, la route passe tout droit du point d'avant à celui d'après.
  function oterLooping(P, elements, k, ouvert) {
    const n = P.length, j = (k + 1) % n; if (n - (ouvert ? 1 : 2) < 4) throw new Error('il faut garder au moins 4 points'); if (!ouvert) return { points: P.filter((_, i) => i !== k && i !== j), elements };
    const d = [0, 1, 2].map(c => (P[k][c] || 0) - (P[j][c] || 0)), debut = avecLooping(P[k], 0), fin = P[j]; debut[3] = fin[3] || 0; if (debut[6] || fin[6]) debut.splice(0, 9, ...avecGenre(debut, [fin[6], debut[7]]));
    return { points: [...P.slice(0, k), debut, ...P.slice(j + 1).map(q => { const m = q.slice(); m[0] = r1(q[0] + d[0]); m[1] = r1(q[1] + d[1]); m[2] = r1(borne((q[2] || 0) + d[2], 0, HAUT)); return m; })], elements: elements && elements.map(q => q.u <= k ? q : { ...q, u: q.u < j ? k : q.u - 1 }) };
  }
  // La vitesse qu'il faut à l'entrée d'un looping de cette hauteur, pleins gaz jusqu'en haut (km/h). Infinity : la voiture (vitesseMax en km/h) ne le passe pas.
  function elanLooping(hauteur, vitesseMax = S.AUTO.vitesseMax * 3.6, acceleration = S.AUTO.acceleration) {
    const R = hauteur / 2, passe = v => { for (let a = 0; a < Math.PI; a += v * S.DT / R) { v = Math.min(vitesseMax / 3.6, v + (acceleration - S.GRAVITE * Math.sin(a) - S.TRAINEE * v * v) * S.DT); if (v < 1 || v * v < -1.1 * Math.cos(a) * R * S.GRAVITE) return false; } return true; };
    for (let v = 5; v <= vitesseMax; v += 5) if (passe(v / 3.6)) return v; return Infinity;
  }
  const elanMax = p => { const a = t => p.plaques.some(q => q.t === t); return (a('super') ? S.SUPER.vitesse : a('turbo') ? S.TURBO.vitesse : 1) * (a('reacteur') ? 1 / Math.sqrt(S.REACTEUR[0]) : 1); }; // de combien les plaques peuvent aider un saut, en parts de la vitesse maximale
  const COURT = 40, pret = p => !p.vide && !p.manque.length && !(p.ouvert && p.L < COURT); // un circuit où on peut rouler
  // Le premier morceau devient le circuit : assez de points pour être retouché et relu, dont un tout près de chaque bout, qui garde sa direction.
  function etoffer(F, largeur) {
    const q = (p, c, d) => [p[0] + Math.sin(c) * d, p[1] + Math.cos(c) * d, p[2] || 0, 0, p[4] || 0, p[5] || 0, ...genre([...Array(6), p[6], p[7]])], piste = P => S.creerPiste(P, largeur, true, { ouvert: true, doux: true, bords: true, elements: [], trace: true }); let P = [q(tete(F), F.c0, -8), ...F.points, q(bout(F), F.c1, 8)];
    const pointA = f => { const p = piste(P); P = couper(p, P, p.trou[f(p)] ? p.place(1) : f(p), 3).points; }, m = p => Math.ceil(Math.min(9, (p.place(P.length - 2) - p.place(1)) * p.pas / 3) / p.pas); pointA(p => p.place(1) + m(p)); pointA(p => p.place(P.length - 2) - m(p));
    while (P.length < 6) { const p = piste(P); let k = 1; for (let j = 1; j < P.length - 2; j++) if (p.place(j + 1) - p.place(j) > p.place(k + 1) - p.place(k)) k = j; const n = P.length; pointA(p => (p.place(k) + p.place(k + 1)) >> 1); if (P.length === n) break; }
    P = P.slice(1, -1); caps.set(bout(F)[0] + ',' + bout(F)[1], F.c1); return P;
  }
  /* Range le départ et l'arrivée posés à la main : l'arrivée après le départ, quitte à inverser le sens de toute la route ; sur une boucle, le départ devient le premier point. c : { points, elements, ouvert }. Rend le même, ou { points, elements } changés. */
  function rangerLignes(c, piste) {
    let { points, elements } = c; const trouver = t => elements.find(q => q.t === t), D = trouver('depart'), A = trouver('arrivee');
    if (c.ouvert) return D && A && A.u < D.u ? inverser(points, elements, true) : c;
    if (!D) return c; if (A) elements = elements.filter(q => q !== A); if (!D || !D.u) return A ? { points, elements } : c;
    const r = couper(piste, points, piste.depart); if (r.points !== points) { elements = recaler(elements, piste, S.creerPiste(r.points, piste.largeur, true, { ...c, points: r.points, elements: [], trace: true })); points = r.points; }
    const t = departIci(points, elements, r.j); t.elements = t.elements.map(q => q.t === 'depart' ? { ...q, u: 0 } : q); return t;
  }
  /* Départ et arrivée sur deux routes pas reliées. c : le circuit, la route du départ en premier (Ed.rentrer), l'arrivée sur une de c.libres.
     Rend la course entière, à donner à creerPiste : { points, elements, liens, libres (les routes qui restent à part), pris (celles de c.libres qui en font partie), tournes (celles prises à l'envers) }, ou null si les deux lignes ne sont pas sur deux routes.
     Entre les deux, la course passe par les routes qui portent un checkpoint, la plus proche d'abord. Sans checkpoint, aucun n'est ajouté : les voitures peuvent filer droit vers l'arrivée. Rien n'est modifié dans c. */
  function enchainer(c) {
    const a = (t, F) => objets(F).find(q => q.t === t); if (!c.pose || c.vide || !a('depart', c) || a('arrivee', c)) return null; const der = c.libres.find(F => a('arrivee', F)); if (!der) return null;
    const piste = (P, ouvert) => S.creerPiste(P, c.largeur, true, { ouvert, doux: true, bords: true, elements: [], trace: true }), tournes = [];
    // Une boucle s'ouvre à d mètres de la place u, avec un point tout près de chaque côté pour garder sa direction.
    const ouvrir = ({ points: P, elements }, u, d) => {
      const p = piste(P, false), ici = [d + 6, d - 6, d].map(m => (p.place(u) + Math.round(m / p.pas) + 2 * p.n) % p.n); let j = 0; for (const i of ici) { const q = piste(P, false), r = couper(q, P, proche(q, p.x[i], p.z[i], p.h[i]), 3); P = r.points; j = r.j; }
      const t = departIci(P, recaler(elements, p, piste(P, false)), j), z = t.points[0].slice(); if (z[3]) z[3] = 0; return { points: [...t.points, z], elements: t.elements };
    };
    const entiere = F => F.boucle ? { points: F.points, elements: objets(F) } : (points => ({ points, elements: reporter(objets(F), F, { ...F, points }, c.largeur) }))(etoffer(F, c.largeur));
    let R = { points: c.points, elements: objets(c) }; const L = [], bouts = u => { const p = piste(R.points, true), i = borne(p.place(u), p.debut, p.fin); return [i - p.debut, p.fin - i]; }, retourne = () => { R = inverser(R.points, R.elements, true); };
    if (!c.ouvert) R = ouvrir(R, a('depart', R).u, -30); else { const [v, w] = bouts(a('depart', R).u); if (v > 2 * w) retourne(); } // elle part du côté où il reste le plus de route
    L.push(R); let reste = c.libres.filter(F => F !== der && a('cp', F)); const pris = [];
    for (let F; F = reste.length ? reste.reduce((m, G) => loinDe(G) < loinDe(m) ? G : m) : pris.includes(der) ? null : der;) {
      const e = bout(R); R = entiere(F); reste = reste.filter(G => G !== F); pris.push(F); let envers = false; const A = F === der && a('arrivee', R);
      if (F.boucle) { const p = piste(R.points, false); R = ouvrir(R, A ? A.u : p.u[proche(p, e[0], e[1])], A ? 45 : 0); }
      else { const [v, w] = A ? bouts(A.u) : [1, 1]; envers = w > 2 * v || v <= 2 * w && ecartXZ(bout(R), e) < ecartXZ(tete(R), e); if (envers) { retourne(); tournes.push(F); } } // elle finit avec le plus de route possible, sinon elle commence par le bout le plus proche
      L.push(R);
    }
    function loinDe(F) { const e = bout(R); return Math.min(...(F.boucle ? F.points : [tete(F), bout(F)]).map(q => ecartXZ(q, e))); }
    const liens = []; let points = [], elements = []; L.forEach((R, k) => {
      const P = R.points.map(q => q.slice()); if (k < L.length - 1) { const z = P[P.length - 1]; while (z.length < 4) z.push(0); z[3] = 1; }
      elements.push(...decaler(R.elements, points.length)); points.push(...P); if (k < L.length - 1) liens.push(points.length - 1);
    });
    return { points, elements, liens, libres: c.libres.filter(F => !pris.includes(F)), pris, tournes, ouvert: true, pose: true, doux: true, bords: true, sauts: true };
  }
  // p : la piste de la course entière. Une phrase pour chaque route qu'on ne peut atteindre ni par l'herbe, ni par un saut.
  function verifierLiens(p, vitesseMax) {
    const max = vitesseMax * elanMax(p), S = sauts(p); return (p.liens || []).filter(([a, b]) => { const e = p.etapes.find(e => e.de <= a && e.vers >= b), s = S.find(s => s.fin >= b - 2 && s.fin <= b + 2); return !(e && e.entree >= 0) && !(s && !s.acote && s.vitesse <= max); })
      .map(([, b]) => ({ texte: p.strict ? 'Tomber dans l\'herbe élimine : il faut un saut pour passer d\'une route à l\'autre, ou décocher cette règle.' : 'La route suivante est en l\'air : pour l\'atteindre, fais descendre un de ses bouts jusqu\'au sol, ou mets un tremplin en face.', x: p.x[b], z: p.z[b] }));
  }
  function verifier(p, elements, vitesseMax, acceleration) { // vitesseMax en km/h ; rend des phrases
    const max = vitesseMax * elanMax(p), m = [], dit = (t, i) => m.push({ texte: t, i }), pres = d => Array.from({ length: p.n }, (_, i) => i).find(d);
    if (p.tropSerre) dit('Un virage est trop serré pour sa largeur (en rouge). Écarte ses points ou réduis la largeur.', pres(i => Math.abs(p.courbe[i]) * p.demi[i] > 0.95));
    for (const s of sauts(p)) {
      if (p.bords && s.acote) { dit(`Après le saut, la réception est à ${Math.round(Math.abs(s.cote))} m sur la ${s.cote > 0 ? 'droite' : 'gauche'} : tourne le tremplin vers elle, ou rapproche-la.`, s.i); continue; }
      if (s.vitesse === Infinity) dit(`Un saut de ${Math.round(s.longueur)} m est impossible : la voiture part vers le bas. Monte le point juste avant le trou.`, s.i);
      else if (s.vitesse > max) dit(`Un saut demande ${Math.round(s.vitesse)} km/h, la voiture en fait ${Math.round(max)} au plus${max > vitesseMax ? ' avec un turbo' : ''}. Raccourcis le trou${max > vitesseMax ? ' ou monte le tremplin' : ', monte le tremplin ou pose un turbo avant'}.`, s.i);
    }
    for (const B of p.loopings) {
      const v = elanLooping(B.R * 2, max, acceleration), W = 2 * Math.PI * Math.hypot(B.X, B.Z), il = Math.ceil(p.demi[B.a] + p.demi[B.b] + 2 * S.BORDURE); if (v === Infinity) dit(`Un looping de ${Math.round(B.R * 2)} m est trop haut pour la voiture : elle retombera avant d'arriver en haut. Baisse sa hauteur.`, B.a);
      if (W < il - 0.2) dit(`La sortie du looping touche son entrée : écarte-les d'au moins ${il} m.`, B.a); else if (Math.abs(B.travers) > 0.75) dit('La sortie du looping est trop loin de son entrée : rapproche-les, ou monte sa hauteur.', B.a);
      const [[a, b], [c, d]] = B.pas; if (a * c + b * d < 0.9) dit('La route doit sortir du looping dans le même sens qu\'elle y entre : redresse la route avant ou après lui.', B.a);
    }
    if (p.trou[p.depart]) dit('Le départ est au-dessus d\'un trou.', p.depart); if (p.ouvert && !p.manque.length && p.L < COURT) dit(`L'arrivée est trop près du départ : il faut au moins ${COURT} m entre les deux.`, p.arrivee); if (p.ouvert && p.trou[p.arrivee]) dit('L\'arrivée est au-dessus d\'un trou.', p.arrivee);
    for (const q of elements || []) { const i = p.place(q.u); if (p.trou[i] && !S.DEHORS[q.t] && q.t !== 'branche') if (q.t !== 'depart' && q.t !== 'arrivee') dit(q.t === 'cp' ? 'Un checkpoint est au-dessus d\'un trou : il faudra le traverser en vol.' : 'Un objet est au-dessus d\'un trou.', i); }
    { const gene = pres(i => i >= p.debut && i <= p.fin && !p.trou[i] && p.cubes.some(q => p.x[i] > q.x && p.x[i] < q.x2 && p.z[i] > q.z && p.z[i] < q.z2 && p.h[i] < q.haut - 0.1 && p.h[i] + S.CARROSSERIE > q.bas)); if (gene !== undefined) dit('Un bloc est en travers de la route : déplace-le, ou monte la route à la hauteur de son dessus.', gene); }
    if (p.sansBranche) dit('La 2e route d\'un séparateur ne peut pas être construite : il lui faut au moins 15 m de route sans trou, ni looping, ni mur.', (elements || []).filter(q => q.t === 'branche').map(q => p.place(q.u))[0]);
    for (const b of p.blocs) if (b.r * 2 + 3.6 > p.demi[b.i] * 2 - Math.max(0, Math.abs(S.ecart(p, b.i, b.x, b.z)) + b.r - p.demi[b.i])) dit('Un bloc bouche presque toute la route.', b.i);
    return m;
  }

  G.Editeur = { BRANCHE_E, amorces, amorcer, accrocher, joindre, suivreAmorce, touche, avecLooping, elanLooping, loopingDe, ecartLooping, reglerLooping, oterLooping, routeActive, etendueLot, bougerLot, extraireLot, poserLot, CUBES, PAS, FIN, MAX_CUBES, COTE, lireCubes, viserCube, placerCube, porte, aimanter, GENRE, GENRES, avecGenre, enGenre, BOSSE, MAX_POINTS, LIMITE, HAUT, DEVERS, CREUX, TAILLES, HAUTS, VITESSES, TOURNE, ENTIERES, ECART, PROFILS, lirePoints, lireElements, lieu, proche, recaler, ligne, virage, poser, poserSur, inserer, axe, viserBout, prolonger, couper, peindreSol, deposer, relief, forme, tourDe, composees, bloc, caler, copier, retourner, viser, lier, pisteLibre, lireLibres, reporter, activer, rentrer, sautDe, mesurerSaut, socle, bougerBord, viserSaut, elancer, sauter, angle180, fermer, capFinal, longueurPiece, transformer, inverser, departIci, tracer, sauts, elanMax, verifier, LIGNES, etoffer, rangerLignes, enchainer, verifierLiens, pret };
  if (typeof module !== 'undefined') module.exports = G.Editeur;
})(typeof window !== 'undefined' ? window : globalThis);
