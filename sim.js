/* Le monde des IA : piste, voiture, vue, cerveau, évolution.
   Aucun affichage ici : ce fichier tourne aussi sous Node (voir test-sim.js).
   Distances en mètres, temps en secondes. Un angle ou un volant positif veut dire "à droite". */
'use strict';
(function (G) {
  const DT = 0.02, PORTEE = 100, DEVANT = [15, 35, 60, 90];
  const GRAVITE = 20, EMPATTEMENT = 2.8, BRAQUAGE = 0.45, TRAINEE = 0.003, MARCHE = 1.7; // MARCHE : la route est une dalle de 1,6 m, une voiture dans l'herbe monte dessus tant que la dalle touche le sol
  const borne = (x, a, b) => x < a ? a : x > b ? b : x;

  /* ---------- Piste ---------- */
  // sauts (true, ou la place des deux checkpoints en fraction du tour) : la voiture peut décoller, quitter la route et retomber plus loin, comme dans Trackmania. Un 4e nombre à 1 dans un point : pas de route jusqu'au point suivant.
  // points : [[x, z, hauteur], ...]. Courbe fermée qui passe par tous les points, redécoupée tous les 2 m environ.
  function creerPiste(points, largeur, sauts = false) {
    const P = points.length, fin = [];
    for (let i = 0; i < P; i++) {
      const a = points[(i + P - 1) % P], b = points[i], c = points[(i + 1) % P], d = points[(i + 2) % P];
      for (let k = 0; k < 40; k++) {
        const t = k / 40;
        fin.push([0, 1, 2].map(j => { const B = b[j] || 0, C = c[j] || 0;
          const A = sauts && j === 2 && a[3] ? 2 * B - C : a[j] || 0, D = sauts && j === 2 && c[3] ? 2 * C - B : d[j] || 0; // tremplin et réception gardent leur pente jusqu'au bord
          return 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t * t + (3 * B - A - 3 * C + D) * t * t * t); }));
      }
    }
    const F = fin.length, cumul = [0];
    for (let i = 0; i < F; i++) { const q = fin[(i + 1) % F]; cumul.push(cumul[i] + Math.hypot(q[0] - fin[i][0], q[1] - fin[i][1])); }
    const L = cumul[F], n = Math.max(20, Math.round(L / 2)), pas = L / n;
    const x = new Float64Array(n), z = new Float64Array(n), h = new Float64Array(n), dx = new Float64Array(n), dz = new Float64Array(n), courbe = new Float64Array(n), pente = new Float64Array(n), trou = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++) {
      while (cumul[j + 1] < i * pas) j++;
      const t = (i * pas - cumul[j]) / Math.max(1e-6, cumul[j + 1] - cumul[j]), p = fin[j], q = fin[(j + 1) % F];
      x[i] = p[0] + (q[0] - p[0]) * t; z[i] = p[1] + (q[1] - p[1]) * t; h[i] = p[2] + (q[2] - p[2]) * t; if (sauts && points[j / 40 | 0][3]) trou[i] = 1;
    }
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n, s = (i + 1) % n, l = Math.hypot(x[s] - x[p], z[s] - z[p]) || 1;
      dx[i] = (x[s] - x[p]) / l; dz[i] = (z[s] - z[p]) / l; pente[i] = trou[i] || trou[p] === trou[s] ? Math.atan2(h[s] - h[p], 2 * pas) : trou[s] ? Math.atan2(h[i] - h[p], pas) : Math.atan2(h[s] - h[i], pas);
    }
    let serre = 0;
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n, s = (i + 1) % n;
      courbe[i] = Math.asin(borne(dx[p] * dz[s] - dz[p] * dx[s], -1, 1)) / (2 * pas);
      serre = Math.max(serre, Math.abs(courbe[i]));
    }
    // Grille "distance au bord" (1 case = 1 m) : positive sur la piste. Elle rend les rayons très rapides.
    // ponytail: grille à plat, donc à un pont les rayons voient aussi l'autre route. Une grille par étage si ça gêne.
    const demi = largeur / 2, m = Math.ceil(demi) + 3;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) { x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); z0 = Math.min(z0, z[i]); z1 = Math.max(z1, z[i]); }
    x0 = Math.floor(x0) - m - 1; z0 = Math.floor(z0) - m - 1;
    const W = Math.ceil(x1) + m + 2 - x0, H = Math.ceil(z1) + m + 2 - z0, grille = new Float32Array(W * H).fill(-3);
    for (let i = 0; i < n; i++) {
      const s = (i + 1) % n, ex = x[s] - x[i], ez = z[s] - z[i], l2 = ex * ex + ez * ez || 1;
      const ca = Math.round(x[i] - x0), cb = Math.round(z[i] - z0);
      for (let b = cb - m; b <= cb + m; b++) for (let a = ca - m; a <= ca + m; a++) {
        if (a < 0 || b < 0 || a >= W || b >= H) continue;
        const qx = a + x0 - x[i], qz = b + z0 - z[i], t = borne((qx * ex + qz * ez) / l2, 0, 1);
        const v = demi - Math.hypot(qx - ex * t, qz - ez * t);
        if (v > grille[b * W + a]) grille[b * W + a] = v;
      }
    }
    let cases = null; // pour retrouver la route sous une voiture en vol : morceaux de piste par case de 8 m
    if (sauts) {
      cases = new Map(); const R = demi + 7;
      for (let i = 0; i < n; i++) if (!trou[i]) for (let a = Math.floor((x[i] - R) / 8); a <= Math.floor((x[i] + R) / 8); a++) for (let b = Math.floor((z[i] - R) / 8); b <= Math.floor((z[i] + R) / 8); b++) { const k = a * 4096 + b; if (cases.has(k)) cases.get(k).push(i); else cases.set(k, [i]); }
    }
    // Étapes d'un checkpoint au suivant. entree : par où rejoindre l'étape en venant de l'herbe, là où herbe + route qui reste est le plus court (le checkpoint lui-même s'il est au sol, -1 si toute l'étape est en hauteur). coupe : ce chemin fait gagner du temps, même en roulant à 75 % dans l'herbe.
    const sol = Math.min(...h) - 0.15, controles = [0, ...(Array.isArray(sauts) ? sauts : [1 / 3, 2 / 3]).map(f => Math.round(n * f) % n)];
    const etapes = controles.map((de, k) => {
      const vers = controles[(k + 1) % controles.length], long = (vers - de + n) % n || n; let entree = -1, mieux = Infinity;
      for (let j = 1; j <= long; j++) { const i = (de + j) % n, d = Math.hypot(x[i] - x[de], z[i] - z[de]) / 0.75 + (long - j) * pas; if (!trou[i] && h[i] - sol <= MARCHE && d < mieux) { mieux = d; entree = i; } }
      const avance = (entree - de + n) % n || n, trajet = entree < 0 ? 0 : Math.hypot(x[entree] - x[de], z[entree] - z[de]);
      return { de, vers, long, entree, avance, trajet, coupe: entree >= 0 && trajet / 0.75 < avance * pas };
    });
    return { points, largeur, sauts, trou, cases, sol, controles, etapes, n, pas, L, x, z, h, dx, dz, courbe, pente, x0, z0, W, H, grille,
      tropSerre: serre * demi > 0.95, bornes: [x0, z0, x0 + W, z0 + H] };
  }
  function bord(p, x, z) {
    const u = x - p.x0, v = z - p.z0;
    if (u < 0 || v < 0 || u >= p.W - 1 || v >= p.H - 1) return -3;
    const a = u | 0, b = v | 0, fx = u - a, fz = v - b, k = b * p.W + a, g = p.grille;
    return (g[k] * (1 - fx) + g[k + 1] * fx) * (1 - fz) + (g[k + p.W] * (1 - fx) + g[k + p.W + 1] * fx) * fz;
  }
  // Distance jusqu'au bord dans une direction, 100 m au plus. C'est le calcul le plus fréquent du site :
  // bord() y est recopié à la main, avec ses valeurs gardées sous la main. e0 : bord(p, x, z), commun à tous les rayons d'une voiture.
  const rayon = (p, x, z, a) => lancer(p, x, z, Math.sin(a), Math.cos(a), bord(p, x, z));
  function lancer(p, x, z, s, c, e0) { // (s, c) : direction
    if (e0 < 0.05) return 0;
    const g = p.grille, W = p.W, W1 = W - 1, H1 = p.H - 1, x0 = p.x0, z0 = p.z0;
    let d = e0 < 0.4 ? 0.4 : e0;
    for (let k = 1; k < 60 && d < PORTEE; k++) {
      const u = x + s * d - x0, v = z + c * d - z0;
      if (!(u >= 0 && v >= 0 && u < W1 && v < H1)) return d;
      const i = u | 0, j = v | 0, fx = u - i, fz = v - j, n = j * W + i;
      const e = (g[n] * (1 - fx) + g[n + 1] * fx) * (1 - fz) + (g[n + W] * (1 - fx) + g[n + W + 1] * fx) * fz;
      if (e < 0.05) return d;
      d += e < 0.4 ? 0.4 : e;
    }
    return d < PORTEE ? d : PORTEE;
  }
  const ecart = (p, i, x, z) => (z - p.z[i]) * p.dx[i] - (x - p.x[i]) * p.dz[i];
  const abscisse = (p, i, x, z) => i * p.pas + (x - p.x[i]) * p.dx[i] + (z - p.z[i]) * p.dz[i];

  // Hauteur de la route sous le point (x, z), près du morceau i.
  function hauteur(p, i, x, z) {
    const l = (x - p.x[i]) * p.dx[i] + (z - p.z[i]) * p.dz[i], j = l > 0 ? (i + 1) % p.n : (i + p.n - 1) % p.n;
    return p.h[i] + (p.trou[j] ? Math.tan(p.pente[i]) * l : (p.h[j] - p.h[i]) * Math.abs(l) / p.pas);
  }

  /* ---------- Cerveau : réseau de neurones, tanh partout ---------- */
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());
  const nbPoids = t => { let s = 0; for (let i = 1; i < t.length; i++) s += (t[i - 1] + 1) * t[i]; return s; };
  function anglesVue(nb) { // répartis de -90 à +90 degrés, plus serrés vers l'avant
    return Array.from({ length: nb }, (_, i) => { const u = nb > 1 ? 2 * i / (nb - 1) - 1 : 0; return Math.sign(u) * Math.pow(Math.abs(u), 1.3) * Math.PI / 2; });
  }
  // sauts : deux entrées de plus, le cap et la distance du point où couper (voir etapes).
  function cerveauNeuf(rayons, neurones, r = Math.random, sauts = false) {
    const t = [rayons + (sauts ? 9 : 7), neurones, neurones, 2], w = new Float32Array(nbPoids(t));
    // Poids au hasard, plus petits quand un neurone a beaucoup d'entrées : elle démarre hésitante, pas bloquée à fond.
    for (let l = 1, k = 0; l < t.length; l++) for (let j = t[l] * (t[l - 1] + 1); j--;) w[k++] = gauss(r) * 1.5 / Math.sqrt(t[l - 1]);
    return { rayons, angles: anglesVue(rayons), t, w };
  }
  // Une IA d'avant ces deux entrées les reçoit avec un poids nul : elle conduit pareil, puis l'évolution s'en sert.
  function ouvrirHerbe(c) {
    const a = c.t[0], b = c.rayons + 9, m = c.t[1]; if (a === b) return c;
    const w = new Float32Array(c.w.length + (b - a) * m);
    for (let j = 0; j < m; j++) w.set(c.w.subarray(j * (a + 1), (j + 1) * (a + 1)), j * (b + 1));
    w.set(c.w.subarray(m * (a + 1)), m * (b + 1));
    return { ...c, t: [b, ...c.t.slice(1)], w };
  }
  const TANH = Float64Array.from({ length: 4097 }, (_, i) => Math.tanh(i / 256 - 8)); // tanh lue dans une table : erreur de 0,000002 au plus
  const tampons = [new Float64Array(64), new Float64Array(64)];
  function penser(c, entree, trace) { // rend [volant, gaz] ; trace reçoit l'activité de chaque couche
    const w = c.w; let a = entree, k = 0;
    if (trace) trace.length = 0, trace.push(Array.from(entree).slice(0, c.t[0]));
    for (let l = 1; l < c.t.length; l++) {
      const b = tampons[l & 1], na = c.t[l - 1], nb = c.t[l];
      for (let j = 0; j < nb; j++) {
        let s = w[k++];
        for (let i = 0; i < na; i++) s += w[k++] * a[i];
        if (s >= 8) b[j] = 1; else if (s > -8) { const q = (s + 8) * 256, n = q | 0; b[j] = TANH[n] + (TANH[n + 1] - TANH[n]) * (q - n); } else b[j] = s <= -8 ? -1 : 0; // 0 : poids abîmé
      }
      a = b;
      if (trace) trace.push(Array.from(b).slice(0, nb));
    }
    return a;
  }

  /* ---------- Évolution : les meilleures ont des enfants, un peu différents d'elles ---------- */
  function evoluer(classes, taille, mutation, r = Math.random) { // classes : cerveaux du meilleur au moins bon
    const elites = Math.min(classes.length, Math.max(2, Math.round(taille * 0.02)));
    const parents = classes.slice(0, Math.max(4, Math.round(classes.length * 0.12)));
    const suite = classes.slice(0, elites);
    const choisir = () => parents[Math.floor(r() * r() * parents.length)];
    while (suite.length < taille) {
      const a = choisir(), b = r() < 0.4 ? choisir() : a, w = Float32Array.from(a.w);
      const force = mutation * (r() < 0.15 ? 3 : r() < 0.4 ? 0.3 : 1), chance = 0.05 + 0.25 * r();
      for (let i = 0; i < w.length; i++) {
        if (b !== a && r() < 0.5) w[i] = b.w[i];
        if (r() < chance) w[i] += gauss(r) * force;
      }
      suite.push({ ...a, w });
    }
    return suite;
  }

  /* ---------- Le monde : des voitures sur une piste ---------- */
  // Zones de points : [{ x, z, r, p }], p positif récompense, p négatif punit. Rend, pour chaque morceau de piste, les zones à regarder.
  // Une zone n'appartient qu'à la portion de route la plus proche : sous un pont, elle ne compte pas pour les deux.
  function rangerZones(p, zones) {
    const parts = Array.from({ length: p.n }, () => null);
    zones.forEach((q, k) => { let m = 0, d = Infinity; for (let i = 0; i < p.n; i++) { const c = (p.x[i] - q.x) ** 2 + (p.z[i] - q.z) ** 2; if (c < d) { d = c; m = i; } }
      for (let j = -Math.ceil((q.r + 8) / p.pas), f = -j; j <= f; j++) { const i = (m + j + p.n * 9) % p.n; (parts[i] ||= []).includes(k) || parts[i].push(k); } });
    return parts;
  }

  // options : { duree, tours, course, repeche, piloter, zones }
  class Monde {
    constructor(piste, auto, cerveaux, options = {}) {
      Object.assign(this, { piste, auto, o: options, t: 0, tic: 0, fini: false });
      this.entree = new Float64Array(64);
      const Z = this.zones = options.zones && options.zones.length ? options.zones : null; if (Z) this.parts = rangerZones(piste, Z);
      this.voitures = cerveaux.map((c, i) => {
        const e = options.course && cerveaux.length > 1 ? (i / (cerveaux.length - 1) - 0.5) * (piste.largeur - 4) : 0;
        const x = piste.x[0] - piste.dz[0] * e, z = piste.z[0] + piste.dx[0] * e, a = Math.atan2(piste.dx[0], piste.dz[0]);
        return { y: piste.h[0], py: piste.h[0], vy: 0, vol: false, herbe: false, etape: 0, tVol: 0, plusLongVol: 0, raccourcis: 0, coupe: 0, passage: { idx: 0, dist: 0, v: 0 }, id: i, cerveau: c, humain: c.humain, x, z, a, px: x, pz: z, pa: a, v: 0, volant: 0, gaz: 0, vVolant: 0, vGaz: 0,
          idx: 0, dist: 0, tours: 0, tTour: 0, meilleurTour: 0, sorti: false, mort: 0, arrivee: 0, vMax: 0, sommeEcart: 0, repere: 0, tRepere: 0, bloque: 0, sorties: 0, coups: 0, ptsZones: 0, zPlus: 0, zMoins: 0, vues: Z ? new Int32Array(Z.length).fill(-1) : null };
      });
      this.vivantes = this.voitures.length;
    }
    regarder(v, sortie) {
      const p = this.piste, an = v.cerveau.angles, n = an.length, e0 = bord(p, v.x, v.z), S = Math.sin(v.a), C = Math.cos(v.a);
      const d = an.dir || (an.dir = an.map(b => [Math.sin(b), Math.cos(b)])); // calculé une fois par jeu de rayons
      for (let i = 0; i < n; i++) { const b = d[i]; sortie[i] = lancer(p, v.x, v.z, S * b[1] - C * b[0], C * b[1] + S * b[0], e0) / PORTEE; }
      sortie[n] = v.v / 60; sortie[n + 1] = v.volant; sortie[n + 2] = v.gaz;
      for (let i = 0; i < 4; i++) sortie[n + 3 + i] = p.courbe[(v.idx + Math.round(DEVANT[i] / p.pas)) % p.n] * 20;
      sortie[n + 7] = sortie[n + 8] = 0;
      const s = p.etapes[v.etape];
      if (p.sauts && s.coupe && (v.herbe || (v.idx - s.de + p.n) % p.n < s.avance)) { // seulement tant que couper sert à quelque chose
        const ex = p.x[s.entree] - v.x, ez = p.z[s.entree] - v.z, q = v.a - Math.atan2(ex, ez);
        sortie[n + 7] = borne(Math.atan2(Math.sin(q), Math.cos(q)), -1, 1); sortie[n + 8] = Math.min(1, Math.hypot(ex, ez) / 200);
      }
      return sortie;
    }
    pas(clavier) {
      const { piste: p, auto: A, o } = this, decide = this.tic % 2 === 0, demi = p.largeur / 2, Z = this.parts;
      this.t += DT; this.tic++;
      for (const v of this.voitures) {
        v.px = v.x; v.pz = v.z; v.pa = v.a; v.py = v.y;
        if (v.mort) continue;
        if (v.bloque > 0) { v.bloque -= DT; v.tTour += DT; continue; }
        if (v.humain) { v.vVolant = clavier ? clavier[0] : 0; v.vGaz = clavier ? clavier[1] : 0; }
        else if (decide && !v.vol) {
          const e = this.regarder(v, this.entree), s = penser(v.cerveau, e);
          v.vVolant = s[0]; v.vGaz = s[1];
          if (o.piloter) {
            const n = v.cerveau.angles.length, d = { volant: s[0], gaz: s[1] };
            const r = o.piloter({ rayons: Array.from(e.subarray(0, n), q => q * PORTEE), vitesse: v.v * 3.6, virages: Array.from(e.subarray(n + 3, n + 7), q => q / 20), ecart: ecart(p, v.idx, v.x, v.z), distance: v.dist }, d) || d;
            v.vVolant = +r.volant || 0; v.vGaz = +r.gaz || 0;
          }
        }
        // Conduite
        const dv = borne(borne(v.vVolant, -1, 1) - v.volant, -A.volant * DT, A.volant * DT); v.volant += dv; v.coups += dv < 0 ? -dv : dv;
        v.gaz = borne(v.vGaz, -1, 1);
        if (!v.vol) { // en l'air, ni moteur ni volant : elle garde son élan
          const k = v.herbe ? A.herbe : 1, vM = A.vitesseMax * k; // l'herbe ralentit et glisse
          v.v = borne(v.v + (v.gaz * (v.gaz > 0 ? A.acceleration : A.freinage) * k - TRAINEE * v.v * v.v) * DT, 0, v.herbe ? Math.max(vM, v.v - A.freinage * k * DT) : vM);
          const lim = A.adherence * k / Math.max(v.v, 1);
          v.a -= borne(v.v / EMPATTEMENT * Math.tan(v.volant * BRAQUAGE), -lim, lim) * DT;
        }
        const avant = abscisse(p, v.idx, v.x, v.z);
        v.x += Math.sin(v.a) * v.v * DT; v.z += Math.cos(v.a) * v.v * DT;
        let mi = v.idx, md = Infinity;
        for (let k = -5, i = v.idx < 5 ? v.idx - 5 + p.n : v.idx - 5; k <= 5; k++, i = i + 1 === p.n ? 0 : i + 1) { const ex = v.x - p.x[i], ez = v.z - p.z[i], d = ex * ex + ez * ez; if (d < md) { md = d; mi = i; } }
        if (v.herbe) mi = v.idx; // dans l'herbe, elle garde le morceau de route qu'elle a quitté
        v.idx = mi;
        let g = abscisse(p, mi, v.x, v.z) - avant;
        if (g > p.L / 2) g -= p.L; else if (g < -p.L / 2) g += p.L;
        if (!p.sauts) v.dist += g; v.tTour += DT; v.vMax = Math.max(v.vMax, v.v);
        const e = Math.abs(ecart(p, mi, v.x, v.z)); if (!v.vol) v.sommeEcart += (v.herbe ? Math.min(e, demi) : e) * DT;
        const perdue = p.sauts ? this.voler(v, mi, e) : e > demi;
        const pres = Z && Z[mi]; if (pres && e <= demi && !v.vol && !v.herbe) for (const k of pres) { // chaque zone compte une fois par tour
          const q = this.zones[k], ex = v.x - q.x, ez = v.z - q.z; if (v.vues[k] === v.tours || ex * ex + ez * ez > q.r * q.r) continue;
          v.vues[k] = v.tours; v.ptsZones += q.p; if (q.p > 0) v.zPlus++; else v.zMoins++;
        }
        // La ligne est passée entre deux calculs (20 ms) : l'instant exact vient de la distance déjà faite après elle.
        if (!p.sauts && v.dist >= (v.tours + 1) * p.L) this.boucler(v, g > 0 ? Math.min(1, (v.dist - (v.tours + 1) * p.L) / g) * DT : 0);
        if (perdue) {
          v.sorties++;
          if (o.repeche && p.sauts) this.repecher(v);
          else if (o.repeche) { // en course : remise au milieu de la piste, 1,5 s de pénalité
            v.x = v.px = p.x[mi]; v.z = v.pz = p.z[mi]; v.a = v.pa = Math.atan2(p.dx[mi], p.dz[mi]); v.v = v.volant = 0; v.bloque = 1.5;
          } else this.eliminer(v, true);
        } else if (this.t - v.tRepere > (v.herbe || (v.humain && p.sauts) ? 10 : 4)) { // presque à l'arrêt depuis 4 s, ou n'avance plus vers le checkpoint
          if (o.repeche && p.sauts && v.dist - v.repere < 6) this.repecher(v);
          if (!o.repeche && v.dist - v.repere < 6) this.eliminer(v, false);
          v.repere = v.dist; v.tRepere = this.t;
        }
      }
      this.fini = this.t >= o.duree || !this.vivantes || (!!o.tours && this.voitures.every(v => v.arrivee || v.mort));
    }
    boucler(v, apres) { // apres : temps écoulé depuis la ligne
      v.tours++; const tour = v.tTour - apres;
      v.dernierTour = tour; v.tTour = apres; if (!v.meilleurTour || tour < v.meilleurTour) { v.meilleurTour = tour; v.numeroMeilleur = v.tours; }
      if (this.o.tours && v.tours >= this.o.tours && !v.arrivee) v.arrivee = this.t - apres;
    }
    repecher(v) { // comme dans Trackmania : retour au dernier checkpoint, avec la vitesse qu'elle y avait
      const p = this.piste, q = v.passage, i = q.idx;
      Object.assign(v, { x: p.x[i], px: p.x[i], z: p.z[i], pz: p.z[i], y: p.h[i], py: p.h[i], vy: 0, vol: false, herbe: false, idx: i, dist: q.dist, v: q.v, volant: 0, bloque: 1.5, repere: q.dist, tRepere: this.t });
      v.a = v.pa = Math.atan2(p.dx[i], p.dz[i]);
    }
    // Circuit avec sauts et raccourcis : hauteur, vol, herbe et checkpoints. Rend true si la voiture est perdue : trop loin du circuit, ou dans l'herbe sans aucun moyen de remonter.
    voler(v, i, e) {
      this.rouler(v, i, e);
      const p = this.piste; let s = p.etapes[v.etape];
      // Checkpoint : une porte, à passer dans l'ordre mais dans n'importe quel sens, d'où qu'on vienne
      const c = s.vers, lx = p.dx[c], lz = p.dz[c], s0 = (v.px - p.x[c]) * lx + (v.pz - p.z[c]) * lz, s1 = (v.x - p.x[c]) * lx + (v.z - p.z[c]) * lz;
      if ((s0 < 0) !== (s1 < 0) && Math.abs(ecart(p, c, v.x, v.z)) <= p.largeur / 2 + 3 && v.y > p.h[c] - 2 && v.y < p.h[c] + 10 && (v.vol || v.herbe || Math.abs((v.idx - c + p.n * 1.5) % p.n - p.n / 2) < 8)) {
        this.rejoindre(v, c); v.etape = (v.etape + 1) % p.etapes.length; s = p.etapes[v.etape];
        if (!v.etape) this.boucler(v, Math.abs(s1 / (s1 - s0)) * DT);
        v.dist = v.tours * p.L + s.de * p.pas; v.passage = { idx: c, dist: v.dist, v: v.v };
      }
      // Avancée dans l'étape, qui ne recule jamais : le long de la route, ou en ligne droite vers l'entrée quand elle est dans l'herbe
      const q = (v.idx - s.de + p.n) % p.n; let d = 0;
      if (v.herbe) { if (s.coupe) d = s.avance * p.pas * (1 - Math.hypot(v.x - p.x[s.entree], v.z - p.z[s.entree]) / Math.max(1, s.trajet)); }
      else if (q <= s.long && e <= p.largeur / 2 + 3) d = Math.min(s.long * p.pas, q * p.pas + abscisse(p, v.idx, v.x, v.z) - v.idx * p.pas);
      v.dist = Math.max(v.dist, v.tours * p.L + s.de * p.pas + d);
      const b = p.bornes; return v.herbe && s.entree < 0 || v.x < b[0] - 120 || v.z < b[1] - 120 || v.x > b[2] + 120 || v.z > b[3] + 120;
    }
    rouler(v, i, e) {
      const p = this.piste, demi = p.largeur / 2, y0 = v.y, y = v.herbe ? p.sol : y0 + v.vy * DT - GRAVITE * DT * DT / 2;
      if (!v.vol && !v.herbe) {
        const H = e <= demi && !p.trou[i] ? hauteur(p, i, v.x, v.z) : -Infinity;
        if (y <= H + 0.03) { v.y = H; v.vy = (H - y0) / DT; return; }
        v.vol = true; v.tVol = this.t;
      }
      v.y = y; if (v.vol) v.vy -= GRAVITE * DT;
      let m = -1, haut = -Infinity; const l = p.cases.get(Math.floor(v.x / 8) * 4096 + Math.floor(v.z / 8));
      if (l) for (const k of l) {
        const ex = v.x - p.x[k], ez = v.z - p.z[k]; if (Math.abs(ex * p.dx[k] + ez * p.dz[k]) > p.pas * 0.75 || Math.abs(ez * p.dx[k] - ex * p.dz[k]) > demi) continue;
        const H = hauteur(p, k, v.x, v.z); if ((v.herbe ? H - y <= MARCHE : y <= H && y0 >= H - 0.6) && H > haut) { haut = H; m = k; }
      }
      if (m < 0) { if (v.vol && y <= p.sol) { this.poser(v, 0, p.sol); v.herbe = true; } return; }
      this.poser(v, Math.tan(p.pente[m]) * v.v * Math.cos(v.a - Math.atan2(p.dx[m], p.dz[m])), haut);
      v.herbe = false; this.rejoindre(v, m);
    }
    poser(v, pente, y) { // un choc violent fait perdre de la vitesse
      if (v.vol) { v.v *= 1 - borne((pente - v.vy - 6) * 0.012, 0, 0.5); v.plusLongVol = Math.max(v.plusLongVol, this.t - v.tVol); }
      v.vol = false; v.y = y; v.vy = pente;
    }
    rejoindre(v, m) { // la voiture retrouve la route au morceau m
      const p = this.piste; let s = m - v.idx; if (s > p.n / 2) s -= p.n; else if (s < -p.n / 2) s += p.n;
      if (Math.abs(s) <= 8) return; // elle n'avait pas quitté cette partie de la route
      v.idx = m; if (s > 0) { v.raccourcis++; v.coupe += s * p.pas; }
    }
    eliminer(v, sorti) { v.mort = this.t; v.sorti = sorti; this.vivantes--; }
    bilan(v) { // ce que reçoit la fonction recompense
      const t = v.mort || this.t;
      return { distance: v.dist, tours: v.tours, temps: t, vitesseMoyenne: v.dist / t * 3.6, vitesseMax: v.vMax * 3.6, meilleurTour: v.meilleurTour, sorti: v.sorti, arrete: !!v.mort && !v.sorti, ecartMoyen: v.sommeEcart / t, longueur: this.piste.L,
        pointsZones: v.ptsZones, zonesVertes: v.zPlus, zonesRouges: v.zMoins, coupsDeVolant: v.coups / 2,
        plusLongVol: v.plusLongVol, raccourcis: v.raccourcis, metresCoupes: v.coupe };
    }
    classement() {
      return this.voitures.slice().sort((a, b) => (a.arrivee || 1e9) - (b.arrivee || 1e9) || b.dist - a.dist);
    }
  }
  const dureeAuto = p => borne(Math.round(p.L / 13), 25, 100);
  const recompense = v => v.points; // total des réglages de l'onglet Récompenses

  // Les circuits fournis : [x, z, hauteur]
  const CIRCUITS = [
    { nom: 'Premier virage', largeur: 14, points: [[-60, 70, 0], [40, 75, 0], [105, 45, 0], [110, -25, 4], [60, -65, 6], [0, -35, 6], [-60, -65, 4], [-120, -35, 1], [-125, 40, 0]] },
    { nom: 'Le serpent', largeur: 13, points: [[-140, 90, 0], [-40, 95, 0], [70, 95, 0], [145, 75, 0], [150, 15, 3], [95, -10, 6], [45, 30, 8], [-10, 25, 8], [-25, -35, 8], [30, -65, 6], [20, -115, 3], [-50, -120, 0], [-85, -65, 0], [-75, -5, 0], [-120, 20, 0], [-175, 30, 0], [-185, 75, 0]] },
    { nom: 'Le huit', largeur: 14, points: [[-40, -45, 0], [40, 45, 0], [105, 75, 2], [160, 35, 6], [160, -35, 12], [105, -75, 16], [40, -45, 16], [-40, 45, 16], [-105, 75, 14], [-160, 35, 8], [-160, -35, 3], [-105, -75, 0]] },
    { nom: 'Épingles', largeur: 13, points: [[-150, 100, 0], [-50, 105, 0], [60, 105, 0], [140, 95, 2], [160, 55, 5], [125, 25, 8], [40, 28, 10], [-50, 30, 12], [-85, 0, 14], [-50, -30, 15], [40, -28, 15], [115, -32, 14], [140, -70, 10], [105, -105, 6], [0, -108, 3], [-110, -108, 0], [-175, -75, 0], [-195, 0, 0], [-195, 65, 0]] },
    { nom: 'Grand Prix', largeur: 15, points: [[-120, 140, 0], [0, 142, 0], [130, 140, 0], [205, 120, 0], [220, 65, 3], [175, 35, 6], [110, 50, 8], [55, 25, 10], [75, -30, 12], [145, -45, 14], [185, -90, 12], [150, -140, 8], [70, -150, 5], [10, -110, 4], [-50, -80, 4], [-110, -115, 4], [-180, -135, 2], [-235, -95, 0], [-215, -30, 0], [-150, -5, 0], [-120, 40, 0], [-165, 75, 0], [-210, 100, 0], [-190, 135, 0]] },
    // Avec sauts, inspirés de circuits Trackmania connus : l'esprit du circuit, pas une copie de son tracé
    { nom: 'Façon A01 : à fond', largeur: 16, sauts: true, points: [[-170,95,0], [-90,100,0], [-30,100,0], [5,100,5,1], [45,100,1], [110,98,0], [185,75,0], [215,10,2], [190,-60,5], [120,-90,8], [40,-85,8], [5,-83,11,1], [-35,-80,6], [-100,-85,3], [-180,-75,1], [-235,-15,0], [-225,60,0]] },
    { nom: 'Façon D07 : le grand raccourci', largeur: 14, sauts: [0.25, 0.45], points: [[120,110,0], [200,100,0], [250,45,1], [245,-40,3], [195,-110,5], [110,-140,7], [20,-130,9], [-60,-145,11], [-150,-140,12], [-215,-100,13], [-225,-40,13], [-195,20,13], [-145,55,13], [-90,74,13], [-35,84,12], [15,74,12], [38,38,11], [8,5,10], [-50,-5,9], [-120,-20,7], [-190,-30,5], [-260,-15,3], [-315,30,1], [-310,90,0], [-240,112,0], [-140,111,0], [-40,110,0], [40,110,0]] },
    { nom: 'Façon Hockolicious : sauts et technique', largeur: 16, sauts: true, points: [[-179,146,0], [-78,148,0], [-17,148,0], [22,148,5,1], [59,148,1], [146,143,0], [224,121,1], [244,67,3], [193,34,5], [118,40,7], [56,65,9], [-2,59,10], [-36,22,12], [-4,-15,13], [67,-22,14], [140,-17,14], [213,-34,12], [230,-101,10], [157,-140,9], [78,-140,9], [39,-140,13,1], [2,-140,8], [-78,-137,5], [-157,-146,3], [-213,-106,2], [-179,-56,2], [-112,-50,4], [-84,0,5], [-123,50,4], [-202,45,2], [-269,67,0], [-263,129,0]] },
    { nom: 'Façon Deep Dip : la spirale', largeur: 13, sauts: [0.2, 0.88], points: [[-70,128,1], [-140,125,0], [-200,95,2], [-218,45,6], [-190,3,12], [-130,-8,18], [-75,-8,22], [-16,-26,24], [8,-32,23], [31,-19,21.9], [38,9,20.9], [22,36,19.9], [-11,44,18.9], [-42,25,17.9], [-50,-12,16.8], [-29,-47,15.8], [14,-57,14.8], [52,-32,13.8], [63,15,12.7], [35,58,11.7], [-16,69,10.7], [-63,39,9.7], [-75,-18,8.6], [-42,-68,7.6], [19,-81,6.6], [74,-45,5.6], [87,21,4.5], [48,79,3.5]] },
    { nom: 'Le serpent volant', largeur: 15, sauts: [0.16, 0.62], points: [[-240,130,0], [-290,80,4], [-300,10,14], [-280,-55,25], [-225,-65,47], [-165,-74,49.5], [-144,-67,47], [-122,-53,47], [-101,-46,44.5], [-80,-53,42], [-58,-67,42], [-37,-74,39.5], [-16,-67,37], [6,-53,37], [27,-46,34.5], [48,-53,32], [70,-67,32], [91,-74,29.5], [112,-67,27], [134,-53,27], [155,-46,24.5], [176,-53,22], [198,-67,22], [219,-74,19.5], [240,-67,17], [262,-53,17], [283,-46,14.5], [304,-53,12], [326,-67,12], [347,-74,9.5], [408,-38,6], [438,20,2], [405,90,0], [320,124,0], [200,130,0], [60,132,0], [-100,132,0]] }
  ];
  const AUTO = { vitesseMax: 60, acceleration: 12, freinage: 20, adherence: 18, volant: 5, herbe: 0.7 };

  G.Sim = { DT, PORTEE, DEVANT, CIRCUITS, AUTO, creerPiste, rayon, bord, ecart, anglesVue, cerveauNeuf, ouvrirHerbe, penser, evoluer, Monde, dureeAuto, recompense, rangerZones, borne };
  if (typeof module !== 'undefined') module.exports = G.Sim;
})(typeof window !== 'undefined' ? window : globalThis);
