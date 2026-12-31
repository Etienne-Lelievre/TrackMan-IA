/* Les opérations de l'éditeur de circuit : pièces, transformations, sauts, relecture.
   Aucun accès à la page ici : ce fichier tourne aussi sous Node (voir test-editeur.js).
   Un point : [x, z, hauteur, sol jusqu'au suivant, dévers, largeur], voir creerPiste dans sim.js. */
'use strict';
(function (G) {
  const S = G.Sim || require('./sim.js'), { borne } = S, RAD = Math.PI / 180, MAX_POINTS = 300, LIMITE = 900, HAUT = 80, DEVERS = 60;
  const r1 = x => Math.round(x * 10) / 10;
  const point = (x, z, h = 0, sol = 0, devers = 0, largeur = 0) => [r1(borne(x, -LIMITE, LIMITE)), r1(borne(z, -LIMITE, LIMITE)), r1(borne(h, 0, HAUT)), sol, devers, largeur];

  /* ---------- Relecture d'un circuit enregistré ou importé ---------- */
  function lirePoints(l) { // null si illisible
    if (!Array.isArray(l) || l.length < 4 || l.length > MAX_POINTS || !l.every(q => Array.isArray(q) && q.length >= 2 && q.every(Number.isFinite))) return null;
    return l.map(q => { const p = q.slice(0, 6); if (p[3] && !(p[3] === 1 || S.SOLS[p[3]])) p[3] = 0; if (p[4]) p[4] = borne(p[4], -DEVERS, DEVERS); if (p[5]) p[5] = borne(p[5], 6, 40); return p; });
  }
  const TAILLES = { cp: [0, 0, 0], turbo: [5, 2, 40], bloc: [3, 1, 12] }; // largeur d'origine, minimum, maximum
  const lireElements = l => !Array.isArray(l) ? null : l.filter(q => q && Object.hasOwn(TAILLES, q.t) && Number.isFinite(q.u) && q.u >= 0).slice(0, 200)
    .map(q => ({ t: q.t, u: q.u, e: q.t === 'cp' ? 0 : borne(+q.e || 0, -20, 20), l: q.t === 'cp' ? 0 : borne(+q.l || TAILLES[q.t][0], TAILLES[q.t][1], TAILLES[q.t][2]) }));

  /* ---------- Éléments posés sur la route ---------- */
  const lieu = (p, q) => { const i = p.place(q.u), e = q.e || 0; return { i, x: p.x[i] - p.dz[i] * e, z: p.z[i] + p.dx[i] * e, y: p.h[i] - (p.dev ? e * p.dev[i] : 0) }; };
  function proche(p, x, z, y) { // morceau de route le plus proche ; y, si on le donne, départage deux étages
    let m = 0, d = Infinity; for (let i = 0; i < p.n; i++) { const c = (p.x[i] - x) ** 2 + (p.z[i] - z) ** 2 + (y === undefined ? -p.h[i] / 100 : 4 * (p.h[i] - y) ** 2); if (c < d) { d = c; m = i; } } return m;
  }
  const surRoute = (p, x, z, marge = 1) => { for (let i = 0; i < p.n; i++) if (Math.hypot(p.x[i] - x, p.z[i] - z) < p.demi[i] + marge) return true; return false; };
  // Après un ajout ou un retrait de points, chaque élément reste au même endroit du monde.
  const recaler = (elements, avant, apres) => elements && elements.map(q => { const o = lieu(avant, q); return { ...q, u: apres.u[proche(apres, avant.x[o.i], avant.z[o.i], avant.h[o.i])] }; });

  /* ---------- Pièces ajoutées au bout d'un circuit ouvert ---------- */
  const caps = new Map(); // direction de la route à la sortie d'un virage, que ses deux derniers points ne disent pas exactement
  function capFinal(P) { const a = P[P.length - 2], b = P[P.length - 1]; return caps.get(b[0] + ',' + b[1]) ?? Math.atan2(b[0] - a[0], b[1] - a[1]); }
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
    caps.set(f[0] + ',' + f[1], cap); return [...P, ...suite];
  }

  /* ---------- Pièces posées sur une portion existante, entre le point k et le suivant ---------- */
  function portion(p, k, P) { // morceaux de la portion : de i0 à i1
    const i0 = p.place(k), i1 = k + 1 < P.length ? p.place(k + 1) : p.ouvert ? p.place(P.length - 1) : p.n; return { i0, i1, long: (i1 - i0) * p.pas };
  }
  // profil : [[distance depuis le début de la pièce, hauteur en plus, sol, écart à droite], ...]
  function poser(p, P, k, profil) {
    const { i0, long } = portion(p, k, P), l = profil[profil.length - 1][0] - profil[0][0]; if (long < l - 3) throw new Error(`cette portion est trop courte : il faut ${Math.ceil(l)} m, elle en a ${Math.round(long)}`);
    const debut = Math.max(0, long - l) / 2 - profil[0][0]; if (long - l < 30) profil = profil.slice(1, -1); // les deux bouts de la portion servent déjà de début et de fin
    if (P.length + profil.length > MAX_POINTS) throw new Error(`un circuit a ${MAX_POINTS} points au plus`);
    const de = P[k], vers = P[(k + 1) % P.length], plat = q => q[3] === 1 ? 0 : q[3] || 0;
    const neufs = profil.map(([d, h, sol = 0, e = 0]) => { const f = (debut + d) / long, i = (i0 + Math.round((debut + d) / p.pas)) % p.n;
      return point(p.x[i] - p.dz[i] * e, p.z[i] + p.dx[i] * e, (de[2] || 0) + ((vers[2] || 0) - (de[2] || 0)) * f + h, sol || plat(de), Math.round((de[4] || 0) + ((vers[4] || 0) - (de[4] || 0)) * f), de[5] && vers[5] ? Math.round(de[5] + (vers[5] - de[5]) * f) : 0); });
    return [...P.slice(0, k + 1), ...neufs, ...P.slice(k + 1)];
  }
  const PROFILS = {
    bosse: ({ hauteur, longueur }) => [[0, 0], [longueur / 2, hauteur], [longueur, 0]],
    vagues: ({ hauteur, nombre }) => Array.from({ length: nombre * 2 + 1 }, (_, i) => [i * 22, i & 1 ? hauteur : 0]),
    tremplin: ({ hauteur, trou }) => [[0, 0], [hauteur * 5, hauteur, 1], [hauteur * 5 + trou, Math.min(2, hauteur * 0.4)], [hauteur * 5 + trou + 30, 0]],
    chicane: ({ decalage, nombre }) => Array.from({ length: nombre + 2 }, (_, i) => [i * 34, 0, 0, i && i <= nombre ? (i & 1 ? decalage : -decalage) : 0])
  };
  const longueurPiece = (nom, o) => { const q = PROFILS[nom](o); return q[q.length - 1][0]; };

  /* ---------- Circuit entier ou points choisis ---------- */
  // choix : numéros des points. angle en degrés, miroir gauche-droite.
  function transformer(P, choix, { angle = 0, echelle = 1, miroir = false }) {
    const c = choix.length > 1 ? choix : P.map((_, i) => i), cx = c.reduce((s, i) => s + P[i][0], 0) / c.length, cz = c.reduce((s, i) => s + P[i][1], 0) / c.length, C = Math.cos(angle * RAD), N = Math.sin(angle * RAD);
    const f = (x, z) => { const a = (x - cx) * echelle * (miroir ? -1 : 1), b = (z - cz) * echelle; return [cx + a * C - b * N, cz + a * N + b * C]; };
    const suite = P.map((q, i) => { if (!c.includes(i)) return q; const [x, z] = f(q[0], q[1]), n = q.slice(); n[0] = r1(x); n[1] = r1(z); if (miroir && n[4]) n[4] = -n[4]; return n; });
    if (suite.some(q => Math.abs(q[0]) > LIMITE || Math.abs(q[1]) > LIMITE)) throw new Error('le circuit sortirait du terrain');
    return { points: suite, tout: c.length === P.length, f };
  }
  function inverser(P, elements, ouvert) {
    const n = P.length, nu = i => ouvert ? n - 1 - i : (n - i) % n; // nouveau numéro du point i, et l'inverse
    const points = P.map((_, i) => { const k = nu(i), q = P[k], s = [q[0], q[1], q[2] || 0, (ouvert && !k ? 0 : P[(k + n - 1) % n][3]) || 0, -(q[4] || 0) || 0, q[5] || 0]; return s; });
    return { points, elements: elements && elements.map(q => ({ ...q, u: ouvert ? n - 1 - q.u : (n - q.u) % n, e: -(q.e || 0) || 0 })) };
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

  /* ---------- Vérifications ---------- */
  // Chaque trou : sa longueur et la vitesse qu'il faut pour le passer (km/h), en suivant la même chute que la voiture.
  function sauts(p) {
    const l = [], n = p.n; if (!p.trou.some(t => t)) return l;
    for (let i = 0; i < n; i++) {
      const b = p.ouvert ? i - 1 : (i + n - 1) % n; if (!p.trou[i] || b < 0 || p.trou[b]) continue;
      let j = i, k = 0; while (p.trou[j] && k++ < n) j = (j + 1) % n;
      const d = Math.hypot(p.x[j] - p.x[b], p.z[j] - p.z[b]), dh = p.h[j] - p.h[b], q = Math.tan(p.pente[b]) * d - dh;
      l.push({ i, fin: j, longueur: d, vitesse: q > 0.01 ? d * Math.sqrt(S.GRAVITE / (2 * q)) * 3.6 : Infinity });
    }
    return l;
  }
  function verifier(p, elements, vitesseMax) { // vitesseMax en km/h ; rend des phrases
    const max = vitesseMax * (p.turbos ? S.TURBO.vitesse : 1), m = [], dit = (t, i) => m.push({ texte: t, i }), pres = d => Array.from({ length: p.n }, (_, i) => i).find(d);
    if (p.tropSerre) dit('Un virage est trop serré pour sa largeur (en rouge). Écarte ses points ou réduis la largeur.', pres(i => Math.abs(p.courbe[i]) * p.demi[i] > 0.95));
    for (const s of sauts(p)) {
      if (s.vitesse === Infinity) dit(`Un saut de ${Math.round(s.longueur)} m est impossible : la voiture part vers le bas. Monte le point juste avant le trou.`, s.i);
      else if (s.vitesse > max) dit(`Un saut demande ${Math.round(s.vitesse)} km/h, la voiture en fait ${Math.round(max)} au plus${p.turbos ? ' avec un turbo' : ''}. Raccourcis le trou${p.turbos ? ' ou monte le tremplin' : ', monte le tremplin ou pose un turbo avant'}.`, s.i);
    }
    if (p.trou[p.depart]) dit('Le départ est au-dessus d\'un trou.', p.depart); if (p.ouvert && p.trou[p.arrivee]) dit('L\'arrivée est au-dessus d\'un trou.', p.arrivee);
    for (const q of elements || []) { const i = p.place(q.u); if (p.trou[i]) dit(q.t === 'cp' ? 'Un checkpoint est au-dessus d\'un trou : il faudra le traverser en vol.' : 'Un turbo ou un bloc est au-dessus d\'un trou.', i); }
    for (const b of p.blocs) if (b.r * 2 + 3.6 > p.demi[b.i] * 2 - Math.max(0, Math.abs(S.ecart(p, b.i, b.x, b.z)) + b.r - p.demi[b.i])) dit('Un bloc bouche presque toute la route.', b.i);
    return m;
  }

  G.Editeur = { MAX_POINTS, LIMITE, HAUT, DEVERS, TAILLES, PROFILS, lirePoints, lireElements, lieu, proche, surRoute, recaler, ligne, virage, poser, longueurPiece, transformer, inverser, departIci, tracer, sauts, verifier };
  if (typeof module !== 'undefined') module.exports = G.Editeur;
})(typeof window !== 'undefined' ? window : globalThis);
