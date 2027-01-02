/* Le monde des IA : piste, voiture, vue, cerveau, évolution.
   Aucun affichage ici : ce fichier tourne aussi sous Node (voir test-sim.js).
   Distances en mètres, temps en secondes. Un angle ou un volant positif veut dire "à droite". */
'use strict';
(function (G) {
  const DT = 0.02, PORTEE = 100, DEVANT = [15, 35, 60, 90];
  const GRAVITE = 20, EMPATTEMENT = 2.8, BRAQUAGE = 0.45, TRAINEE = 0.003;
  // La route est une dalle de 1,6 m d'épaisseur, avec 1,6 m de bordure de chaque côté (mode sauts). Depuis l'herbe, une voiture monte une marche de 30 cm au plus ; plus haut, elle bute contre le flanc, et passe dessous dès qu'il y a 1,2 m de vide.
  const MARCHE = 0.3, BORDURE = 1.6, DALLE = 1.6, CARROSSERIE = 1.2, VIDE = 0.5, GARDE = 0.15; // GARDE : hauteur du dessous de la caisse. VIDE : une roue à plus de cette hauteur n'a plus de route sous elle
  // Une arche (départ, checkpoint, arrivée) : ses poteaux ronds sont à 0,8 m du bord de la route, son bandeau à 6,3 m de haut. Elle est solide, et scene.js la dessine avec ces mêmes nombres.
  const PORTE = { cote: 0.8, haut: 6.3, rayon: 0.4, bandeau: 2.2, epais: 1.2 };
  // Dérapage, comme dans Trackmania : freiner à fond en tournant fort, à plus de `depart` m/s et sur la route, pendant plus de `delai` s. L'arrière part alors peu à peu (`vers` rad/s, à partir de `plein` m/s ; moins si elle va moins vite). Un freinage court ou volant droit ne fait rien.
  // Frein lâché, volant gardé, l'angle se referme doucement (`tenu` rad/s) ; volant relâché, contre-braqué ou sous `fin` m/s, il se referme vite (`retour`). angle : au plus (rad) ; serre : part de virage en plus à cet angle.
  const GLISSE = { depart: 90 / 3.6, plein: 140 / 3.6, fin: 70 / 3.6, delai: 0.2, vers: 1.6, tenu: 0.25, retour: 1.8, angle: 0.45, serre: 0.1 };
  // Sur la glace, comme dans Trackmania : le volant ne tourne que le nez (`lacet` rad/s au plus, jusqu'à `angle` rad de travers), et la voiture continue sur son élan. Ce qui la fait tourner : les gaz, qui poussent là où pointe le nez, et le peu d'adhérence, entier dès `plein` rad de travers. redresse : volant lâché, le nez revient vers la route suivie (part par seconde).
  const GLACE = { lacet: 1.3, angle: 1.3, plein: 0.15, redresse: 0.5 };
  // La voiture, pour les chocs et la suspension (masse 1). ROUES : place de chaque roue [à droite, devant], sous laquelle on cherche le sol. centre : hauteur du centre de gravité ; tangage, roulis : inertie ; raideur, frein : ressort et amortisseur d'une roue ;
  // course : de combien une roue descend avant de quitter le sol ; butee : de combien elle s'écrase au plus, au-delà c'est un choc. nez, flanc : demi-longueur et demi-largeur.
  const ROUES = [[0.9, 1.6], [-0.9, 1.6], [0.9, -1.6], [-0.9, -1.6]], CAISSE = { centre: 0.45, tangage: 1.8, roulis: 0.5, raideur: 62, frein: 5, course: GRAVITE / 4 / 62, butee: 0.03, nez: 2.65, flanc: 0.95 };
  const RECUL = 60 / 3.6; // marche arrière : vitesse maximale (m/s). v.v est alors négatif ; le nez garde son sens
  const borne = (x, a, b) => x < a ? a : x > b ? b : x;
  const touche = x => x > 1 / 3 ? 1 : x < -1 / 3 ? -1 : 0; // conduite aux touches : à fond d'un côté, à fond de l'autre, ou relâché
  // Revêtements, dans le 4e nombre d'un point : 0 route, 1 trou, puis ceux-ci. Parts de l'adhérence, des gaz et freins (frein : si les freins sont à part), et de la vitesse maximale. libre : la voiture y glisse, voir GLACE. aimant : le sol attire la voiture, de tant de fois son poids en plus. Ses pneus tiennent d'autant mieux dans les virages, elle ne décolle pas sur les bosses, et elle roule sur un mur même à l'arrêt.
  const SOLS = [null, null, { nom: 'Terre', adherence: 0.6, gaz: 0.85, vitesse: 1 }, { nom: 'Glace', adherence: 0.2, gaz: 0.5, frein: 0.25, vitesse: 1, libre: true }, { nom: 'Boue', adherence: 0.7, gaz: 0.6, vitesse: 0.5 },
    { nom: 'Herbe', adherence: 0.7, gaz: 0.7, vitesse: 0.7 }, { nom: 'Sable', adherence: 0.55, gaz: 0.6, vitesse: 0.65 }, { nom: 'Neige', adherence: 0.42, gaz: 0.7, vitesse: 0.9 }, { nom: 'Plastique', adherence: 0.8, gaz: 1.2, vitesse: 1.15 }, { nom: 'Bois', adherence: 0.5, gaz: 1, vitesse: 1 }, { nom: 'Magnétique', adherence: 1, gaz: 1, frein: 1.6, vitesse: 1, aimant: 2 }];
  const RAIDE = 60, COLLE = [10, 22]; // au-delà de RAIDE degrés, la route devient un mur : la vitesse y colle la voiture, peu à peu entre ces deux vitesses (m/s)
  const EPAVE = 5; // une voiture éliminée finit sa chute : ses secondes de physique en plus, juste pour l'image
  const CHOC = 0.5; // m/s : aller moins vite que ça contre un obstacle n'est pas un choc
  const MUR = { epais: 0.5, haut: 2 }, BARRIERE = { cote: 0.6, haut: 0.9 }; // murs posés sur le circuit ; barrières d'une route à barrières : le milieu du mur est à `cote` mètres du bord de la route
  const TURBO = { duree: 0.8, pousse: 28, vitesse: 1.6, longueur: 8 }, SUPER = { duree: 1, pousse: 45, vitesse: 2.2 }, ELAN = 12, FUITE = 40; // ELAN et FUITE : route ajoutée avant le départ et après l'arrivée d'un circuit ouvert (m)
  // Les plaques peintes, comme les blocs spéciaux de Trackmania. effet : sa case dans v.effets (temps restant) ; duree en secondes.
  // 0 et 1 : réacteur, qui porte la voiture en l'air ou, pris à contresens, l'écrase au sol (REACTEUR : part de son poids) ; 2 moteur coupé ; 3 plus de freins ; 4 plus de direction ; 5 vitesse bloquée ; 6 ralentie. reinit efface tout, sauf les turbos.
  const PLAQUES = { turbo: {}, super: {}, reacteur: { effet: 0, duree: 4 }, moteur: { effet: 2, duree: 2.5 }, freins: { effet: 3, duree: 5 }, volant: { effet: 4, duree: 1 }, regule: { effet: 5, duree: 3 }, ralenti: { effet: 6, duree: 2 }, reinit: {} }, REACTEUR = [0.35, 1.9];
  // Les obstacles qu'on peut aussi poser hors de la route. Quilles : une tous les `ecart` mètres, tour à tour à gauche, à droite et au milieu (parts de la demi-largeur). CHICANE : un mur tous les `ecart` mètres, d'un bord puis de l'autre, sur cette part de la route.
  // Les tunnels recouvrent la route sur toute sa largeur, bordures comprises. Coupe : deux murs droits, deux coins à 45° larges de `coin` fois la hauteur, un plafond plat. roc : épaisseur de la roche de chaque côté (m) ; ecart : un anneau tous les tant de mètres, et rien entre eux.
  const TUNNELS = { tunnel: { coin: 0.15 }, verre: { coin: 0.25 }, roche: { coin: 0.2, roc: 3.5 }, anneaux: { coin: 0.25, ecart: 12 } }, TOIT = 0.25, BUTTE = { haut: 2.9, plat: 0.55 }, RACCORD = 4; // TOIT : épaisseur du plafond et des murs ; BUTTE : le dessus de la roche monte à `haut` mètres du plafond, plat sur cette part de la demi-largeur ; RACCORD : deux tunnels séparés de moins que ça (m) se rejoignent
  // Les décors. rond : rayon du pied, en part de la hauteur (h) ou de la taille (l), et le minimum en mètres. rangee : un arbre tous les `ecart` mètres, à `loin` mètres des deux bords de la route.
  const DECORS = { arbre: { rond: 0.045, min: 0.3 }, sapin: { rond: 0.03, min: 0.3 }, palmier: { rond: 0.03, min: 0.25 }, cactus: { rond: 0.11, min: 0.3 }, rocher: { rond: 0.45, min: 0.5 }, drapeau: { rond: 0, min: 0.25 }, projecteur: { rond: 0.02, min: 0.4 }, ecran: {}, tribune: {}, fleche: {}, allee: { rangee: 'arbre' }, palmiers: { rangee: 'palmier' } }, RANGEE = { ecart: 14, loin: 7 }, TRIBUNE = { fond: 9, haut: 6, devant: 1.2 };
  // Les blocs cubiques, alignés sur les axes du terrain : on roule dessus, on se cogne sur leurs côtés et sous eux. tendre : le dessus freine comme l'herbe ; arbres : il en porte ; bas : hauteur de l'eau d'un bassin (m) ; rond : rayon de la mare, en part du plus petit côté.
  const CUBES = { tour: {}, treillis: {}, dalle: {}, cube: {}, plateau: { tendre: 1, arbres: 1 }, ile: { tendre: 1, arbres: 1, rond: 0.28 }, bassin: { tendre: 1, bas: 0.15 } }; // le dessus est 15 cm plus bas que la hauteur réglée : une route posée au même niveau passe juste au-dessus, même si sa courbe ondule un peu
  // Un looping remplace la route entre deux points (9e nombre du premier : sa hauteur). Un cylindre couché : la voiture y monte tout droit, fait le tour et ressort à côté. Là, son poids compte toujours en entier, et seule sa vitesse la plaque contre la route. TOURNANT : sur cette distance, avant et après, le travers de la route s'aligne sur celui du looping (m).
  const LOOPING = [20, 80], TOURNANT = 16;
  // Une branche ('branche') : la 2e route d'un séparateur. Elle part de la route, s'en écarte peu à peu et finit à côté d'elle, à e m. inv : l'inverse, une route qui arrive à côté et s'y réunit. Sur cette longueur la route est à plat, sans bosse ni creux, et elle le redevient en FONDU mètres.
  const BRANCHE = { l: 70, e: 26 }, FONDU = 24;
  const DEHORS = { mur: 1, poteau: 1, bumper: 1, tourniquet: 1, mobile: 1, ...Object.fromEntries(Object.keys(DECORS).filter(k => !DECORS[k].rangee).map(k => [k, 1])) }, QUILLES = { ecart: 18, cotes: [-0.5, 0.5, 0], r: 0.6, haut: 2.5 }, CHICANE = { ecart: 40, part: 0.55 };

  /* ---------- Piste ---------- */
  // sauts (true, ou la place des deux checkpoints en fraction du tour) : la voiture peut quitter la route et la rejoindre plus loin, comme dans Trackmania. Sans : la même physique, elle décolle aussi, mais sortir de la largeur de la route l'élimine.
  // points : [[x, z, hauteur, sol jusqu'au point suivant (voir SOLS), dévers en degrés (positif : penche à droite, 90 au plus : un mur), largeur (0 : celle du circuit), barrières jusqu'au point suivant (0 ou 1), bosse au milieu (hauteur en mètres : la route est bombée, son milieu plus haut que ses bords ; négative : elle est creuse, ses bords plus hauts que son milieu), hauteur du looping qui va jusqu'au point suivant (0 : pas de looping, voir LOOPING)], ...]. Courbe qui passe par tous les points, redécoupée tous les 2 m environ.
  // o.pose : le départ et l'arrivée sont des éléments ('depart', 'arrivee') qu'on pose où on veut ; sinon ils sont aux deux bouts de la route. p.debut et p.fin : ces deux bouts ; p.manque : ce qui n'est pas encore posé. o.vide : aucune route n'est encore construite.
  // o.ouvert : départ et arrivée séparés, sinon la courbe se referme. o.strict : tomber dans l'herbe élimine.
  // o.doux : voir plus bas. o.trace : seulement la forme de la route, sans la grille des rayons (bien plus rapide, pour l'éditeur) : aucune voiture ne peut y rouler.
  // o.bords (avec doux et sauts) : de chaque côté d'un trou, la route garde sa propre direction. La réception peut être décalée ou tournée sans tordre le tremplin.
  // o.liens : numéros des points après lesquels la route s'arrête et reprend ailleurs, sans que les deux morceaux soient reliés (Ed.enchainer) : leur 4e nombre vaut 1, comme un trou, mais on passe d'un morceau à l'autre comme on veut.
  // o.annexes : d'autres pistes (Ed.pisteLibre) sur lesquelles on peut rouler, sans qu'elles fassent partie du tour. o.solide : c'est l'une d'elles.
  // o.voisines : d'autres routes devant lesquelles les barrières s'interrompent.
  // o.cubes : [{ t: un des CUBES, x, z: son coin, y: hauteur de son dessous au-dessus de l'herbe, l: sa taille selon x, p: selon z, h: sa hauteur, c: couleur }]. Ils ne suivent pas la route : ils sont posés sur le terrain.
  // o.elements : [{ t: 'cp' | 'bloc' | une des PLAQUES | 'mur' | 'poteau' | 'bumper' | 'tourniquet' | 'mobile' | 'quilles' | 'chicanes' | 'passage' | 'barrieres' | 'branche' | un des TUNNELS ou des DECORS, u: place (numéro du point, plus la fraction jusqu'au suivant), e: écart à droite du milieu (m), l: largeur (m), a: tourné vers la droite (degrés), h: hauteur, v: tours par minute d'un tourniquet ou secondes d'un aller-retour }]. Absent : deux checkpoints aux tiers.
  // Les tunnels posés au même endroit ne se superposent pas, ils se raccordent. Même sorte et même hauteur : ils n'en font qu'un. Sinon le plus court reste entier et l'autre s'arrête contre lui.
  // l : [{ t, k: numéro de l'objet, H: hauteur, i: morceau de route, m: du morceau i au milieu du tunnel (en morceaux), l: demi-longueur (m) }]. Rend les tronçons à bâtir, avec en plus qui : les objets dont ils viennent, et voisins : ce qui touche chaque bout.
  function raccorder(l, n, pas, ouvert) {
    const loin = (a, b) => { const d = b.i + b.m - a.i - a.m; return (ouvert ? d : d - n * Math.round(d / n)) * pas; }, tour = ouvert ? Infinity : n * pas, pareil = (a, b) => a.t === b.t && a.H === b.H; l = l.map(q => ({ ...q, qui: [q] }));
    for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) {
      const A = l[a], B = l[b], d = loin(A, B); if (!pareil(A, B) || Math.abs(d) > A.l + B.l + RACCORD) continue;
      const de = Math.min(-A.l, d - B.l), fin = Math.max(A.l, d + B.l); A.m += (de + fin) / 2 / pas; A.l = fin - de > tour - RACCORD ? tour / 2 : (fin - de) / 2; A.qui.push(...B.qui); l.splice(b, 1); a = -1; break;
    }
    const mis = []; for (const q of [...l].sort((a, b) => a.l - b.l || b.k - a.k)) {
      let parts = [[-q.l, q.l]]; for (const f of [...mis]) for (const t of ouvert ? [0] : [-tour, 0, tour]) { const d = loin(q, f) + t, de = d - f.l, fin = d + f.l; parts = parts.flatMap(([a, b]) => de > b + RACCORD || fin < a - RACCORD ? [[a, b]] : [[a, de], [fin, b]].filter(([a, b]) => b - a >= RACCORD)); }
      for (const [a, b] of parts) mis.push({ ...q, m: q.m + (a + b) / 2 / pas, l: (b - a) / 2 });
    }
    for (const q of mis) q.voisins = [-1, 1].map(s => { const v = mis.find(f => !TUNNELS[f.t].ecart && [-tour, 0, tour].some(t => Math.abs(loin(q, f) + t - s * (q.l + f.l)) < 1e-6)); return v ? { t: v.t, H: v.H } : null; });
    return mis.sort((a, b) => a.k - b.k);
  }
  // Une route à part : o.solide, et rien au-delà de ses deux bouts. d : 1 si P a un point de plus à chaque bout, qui donne sa direction.
  function detacher(P, largeur, o, d = 1) {
    const p = creerPiste(P, largeur, true, { ouvert: !!d, doux: true, bords: true, pose: true, trace: true, solide: true, ...o }); p.decal = d; p.ligneA = p.arrivee; p.debut = p.depart = d ? p.place(1) : 0; p.fin = p.arrivee = d ? p.place(P.length - 2) : p.n - 1; for (let i = 0; i < p.n; i++) if (i < p.depart || i > p.arrivee) p.trou[i] = 1; return p;
  }
  // Une 2e route qui part d'un séparateur et revient sur la première : suit dit à quel endroit de la première correspond chacun de ses bouts. Une voiture qui la prend avance alors autant que sur l'autre. p : la première route ; rend les portions [de, à] qui ont ainsi deux chemins.
  // ponytail: une seule suite de routes par séparateur. Un séparateur posé sur une route à part n'est pas suivi.
  function rattacher(p, branches, annexes) {
    const bout = (q, c) => { const i = c ? q.arrivee : q.depart; return [q.x[i], q.h[i], q.z[i]]; }, pres = (A, B) => Math.hypot(A[0] - B[0], A[2] - B[2]) < 3 && Math.abs(A[1] - B[1]) < 2, doubles = [];
    for (const b of branches) if (!b.fourche.inv) {
      const suite = [[b, 1]]; let fin = -1; for (let q = b, s = 1; fin < 0;) {
        const E = bout(q, s > 0), r = annexes.find(r => !suite.some(([q]) => q === r) && (pres(bout(r, 0), E) || pres(bout(r, 1), E))); if (q !== b) { let d = Infinity; for (let i = 0; i < p.n; i++) { const c = Math.hypot(p.x[i] - E[0], p.z[i] - E[2]); if (c < p.demi[i] + 1 && c < d && !p.trou[i] && Math.abs(p.h[i] - E[1]) < 2) { d = c; fin = i; } } }
        if (fin < 0) { if (!r) break; s = pres(bout(r, 0), E) ? 1 : -1; q = r; suite.push([r, s]); }
      }
      const a = (b.fourche.de + p.n) % p.n, d = p.ouvert ? fin - a : (fin - a + p.n) % p.n, long = q => q.arrivee - q.depart, L = suite.reduce((s, [q]) => s + long(q) * q.pas, 0); if (fin < 0 || d <= 0) continue;
      let c = 0; for (const [q, s] of suite) { const A = a + d * c / L; c += long(q) * q.pas; const B = a + d * c / L; q.suit = s > 0 ? [A, B] : [B, A]; } doubles.push([a, a + d]);
    }
    return doubles;
  }
  function creerPiste(points, largeur, sauts = false, o = {}) {
    if (o.elements && o.elements.some(q => q.t === 'branche')) sauts ||= true;
    const P = points.length, tonneau = points.some((q, i) => q[8] && q[3] !== 1 && (!o.ouvert || i < P - 1)) ? points.map((q, i) => q[3] !== 1 && (!o.ouvert || i < P - 1) ? q[8] && borne(q[8], ...LOOPING) || 0 : 0) : null; // la hauteur du looping de chaque portion
    if (tonneau) { sauts ||= true; o = { ...o, doux: true, bords: true }; const plat = points.map((q, i) => tonneau[i] || tonneau[(i + P - 1) % P] ? [q[0], q[1], q[2] || 0, q[3] || 0, 0, q[5] || 0, q[6] || 0, 0, q[8] || 0] : q); return tracerPiste(plat, largeur, sauts, o, tonneau, points); } // à plat à l'entrée et à la sortie
    return tracerPiste(points, largeur, sauts, o, null, points);
  }
  function tracerPiste(points, largeur, sauts, o, tonneau, tels) {
    const P = points.length, fin = [], U = [], ouvert = !!o.ouvert, bords = !!(sauts && o.doux && o.bords), bout = (a, b) => [0, 1, 2].map(j => 2 * (a[j] || 0) - (b[j] || 0));
    for (let i = 0; i < (ouvert ? P - 1 : P); i++) {
      if (tonneau && tonneau[i]) { for (let k = 0; k < 40; k++) { U.push(i + k / 40); fin.push(null); } continue; }
      const b = points[i], c = points[(i + 1) % P], a = ouvert && !i ? bout(b, c) : points[(i + P - 1) % P], d = ouvert && i === P - 2 ? bout(c, b) : points[(i + 2) % P];
      // doux : la courbe tient compte de l'écart entre les points, donc deux points proches ne font pas de crochet. Les circuits d'avant gardent leur tracé.
      const ecartP = (q, r) => Math.max(1, Math.sqrt(Math.hypot(q[0] - r[0], q[1] - r[1]))), e1 = o.doux && ecartP(a, b), e2 = o.doux && ecartP(b, c), e3 = o.doux && ecartP(c, d);
      for (let k = 0; k < 40; k++) {
        const t = k / 40; U.push(i + t);
        fin.push([0, 1, 2].map(j => { const B = b[j] || 0, C = c[j] || 0;
          const A = sauts && j === 2 && a[3] === 1 ? 2 * B - C : a[j] || 0, D = sauts && j === 2 && c[3] === 1 ? 2 * C - B : d[j] || 0; // tremplin et réception gardent leur pente jusqu'au bord
          if (o.doux) { let u = A === 2 * B - C ? C - B : e2 * ((B - A) / e1 - (C - A) / (e1 + e2) + (C - B) / e2), v = D === 2 * C - B ? C - B : e2 * ((C - B) / e2 - (D - B) / (e2 + e3) + (D - C) / e3), r = t * t, s = r * t;
            if (bords && j < 2) { if (b[3] === 1) return B + (C - B) * t; const p = a[3] === 1 || tonneau && tonneau[(i + P - 1) % P], q = c[3] === 1 || tonneau && tonneau[(i + 1) % P]; if (p && q) u = v = C - B; else if (p) u = 2 * (C - B) - v; else if (q) v = 2 * (C - B) - u; } // au bord d'un trou, le virage continue comme il a commencé
            if (tonneau && j === 2) { if (tonneau[(i + P - 1) % P]) u = 0; if (tonneau[(i + 1) % P]) v = 0; }
            return (2 * s - 3 * r + 1) * B + (s - 2 * r + t) * u + (3 * r - 2 * s) * C + (s - r) * v; }
          return 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t * t + (3 * B - A - 3 * C + D) * t * t * t); }));
      }
    }
    const loopings = []; if (tonneau) for (let i = 0; i < P; i++) if (tonneau[i]) { // place(t) : le milieu de la route, t de 0 à 1 ; (ex, ez) : le sens du looping, vu du ciel, à angle droit de son axe
      const A = points[i], B = points[(i + 1) % P], de = fin[(i * 40 + P * 40 - 1) % (P * 40)], vers = fin[((i + 1) * 40 + 1) % (P * 40)], R = tonneau[i] / 2, X = (B[0] - A[0]) / 2 / Math.PI, Y = (B[2] - A[2]) / 2 / Math.PI, Z = (B[1] - A[1]) / 2 / Math.PI, sens = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
      const u = (!ouvert || i) && de && sens(de, A), v = (!ouvert || i < P - 2) && vers && sens(B, vers), w = u || v || [0, 1]; let dx = w[0] + (u && v ? v[0] : 0), dz = w[1] + (u && v ? v[1] : 0); const l = Math.hypot(dx, dz); if (l > 0.5) { dx /= l; dz /= l; } else [dx, dz] = w;
      const c = Z * dx - X * dz, m = X * dx + Z * dz + Math.sqrt(Math.max(0.05 * R * R, R * R - c * c)); let ex = dx * m - X, ez = dz * m - Z; const e = Math.hypot(ex, ez) || 1; ex /= e; ez /= e; // la route arrive et repart dans sa direction, sans que la voiture ait à tourner
      const place = t => { const a = 2 * Math.PI * t; return [A[0] + X * a + R * ex * Math.sin(a), A[1] + Z * a + R * ez * Math.sin(a), A[2] + Y * a + R * (1 - Math.cos(a))]; }; for (let k = 0; k < 40; k++) fin[i * 40 + k] = place(k / 40);
      loopings.push({ k: i, R, ex, ez, X, Y, Z, place });
    }
    if (ouvert) { // tout droit avant le départ et après l'arrivée
      const p = points[P - 1]; fin.push([p[0], p[1], p[2] || 0]); U.push(P - 1);
      const q = fin[0], r = fin[1], y = fin[fin.length - 2], z = fin[fin.length - 1], l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1, m = Math.hypot(z[0] - y[0], z[1] - y[1]) || 1;
      fin.unshift([q[0] - (r[0] - q[0]) / l * ELAN, q[1] - (r[1] - q[1]) / l * ELAN, q[2]]); U.unshift(0);
      fin.push([z[0] + (z[0] - y[0]) / m * FUITE, z[1] + (z[1] - y[1]) / m * FUITE, z[2]]); U.push(P - 1);
    }
    const F = ouvert ? fin.length - 1 : fin.length, cumul = [0];
    for (let i = 0; i < F; i++) { const q = fin[(i + 1) % fin.length]; cumul.push(cumul[i] + (tonneau && tonneau[U[i] | 0] ? Math.hypot(q[0] - fin[i][0], q[1] - fin[i][1], q[2] - fin[i][2]) : Math.hypot(q[0] - fin[i][0], q[1] - fin[i][1]))); }
    const total = cumul[F], n = Math.max(20, Math.round(total / 2)) + (ouvert ? 1 : 0), pas = total / (ouvert ? n - 1 : n);
    const x = new Float64Array(n), z = new Float64Array(n), h = new Float64Array(n), dx = new Float64Array(n), dz = new Float64Array(n), courbe = new Float64Array(n), pente = new Float64Array(n), trou = new Uint8Array(n), u = new Float64Array(n), demi = new Float64Array(n), dev = new Float64Array(n), ch = new Float64Array(n).fill(1), angle = new Float64Array(n), sols = new Uint8Array(n), garde = new Uint8Array(n), bosse = new Float64Array(n);
    const lisse = (a, b, t) => { t = t * t * (3 - 2 * t); return a + (b - a) * t; };
    // Une route penchée garde sa largeur vue du ciel. Mais si elle dépasse 60° quelque part, toute la partie penchée d'un seul tenant garde sa vraie largeur : ch et dev disent de combien on va de côté et on descend, par mètre vers la droite.
    const vraie = points.map(q => Math.abs(q[4] || 0) > RAIDE), suivre = k => { if (points[k][4] && (vraie[(k + 1) % P] && (!ouvert || k < P - 1) || vraie[(k + P - 1) % P] && (!ouvert || k))) vraie[k] = true; };
    if (vraie.includes(true)) for (let t = 0; t < 2; t++) { for (let k = 0; k < P; k++) suivre(k); for (let k = P; k--;) suivre(k); }
    for (let i = 0, j = 0; i < n; i++) {
      while (j < F - 1 && cumul[j + 1] < i * pas) j++;
      const t = (i * pas - cumul[j]) / Math.max(1e-6, cumul[j + 1] - cumul[j]), p = fin[j], q = fin[(j + 1) % fin.length];
      x[i] = p[0] + (q[0] - p[0]) * t; z[i] = p[1] + (q[1] - p[1]) * t; h[i] = p[2] + (q[2] - p[2]) * t; 
      const v = u[i] = U[j] + ((U[j + 1] ?? P) - U[j]) * t, k = Math.min(P - 1, v | 0), A = points[k], B = points[(k + 1) % P]; // tout ce qui est réglé point par point
      demi[i] = lisse(A[5] || largeur, B[5] || largeur, v - k) / 2; angle[i] = lisse(A[4] || 0, B[4] || 0, v - k); const pli = angle[i] * Math.PI / 180;
      if (vraie[k] || vraie[(k + 1) % P]) { ch[i] = Math.max(1e-9, Math.cos(pli)); dev[i] = Math.sin(pli); } else { dev[i] = Math.tan(pli); bosse[i] = lisse(A[7] || 0, B[7] || 0, v - k); } garde[i] = A[6] ? 1 : 0; // une route en mur n'est pas bombée
      const type = ouvert && k === P - 1 ? 0 : points[ouvert ? k : j / 40 | 0][3] || 0; if (type === 1) trou[i] = sauts ? 1 : 0; else sols[i] = type;
    }
    const place = v => { let i = 0; while (i < n - 1 && u[i] < v) i++; return i && v - u[i - 1] < u[i] - v ? i - 1 : i; }, E = o.elements || [], debut = ouvert ? Math.round(ELAN / pas) : 0, fini = ouvert ? n - 1 - Math.round(FUITE / pas) : 0;
    // Les séparateurs : de, vers : les morceaux où la 2e route quitte la première et où elle finit. Rien au-dessus d'un trou, dans un looping ou sur une route en mur.
    const fourches = E.filter(q => q.t === 'branche').map(q => {
      const b = borne(place(q.u), debut, ouvert ? fini : n - 1), m = Math.min(Math.round((q.l || BRANCHE.l) / pas), n >> 1), a = q.inv ? b + m : b - m, de = Math.max(Math.min(a, b), ouvert ? debut : -n), vers = Math.min(Math.max(a, b), ouvert ? fini : 2 * n), F = Math.ceil(FONDU / pas), ici = i => ouvert ? borne(i, 0, n - 1) : (i + 2 * n) % n;
      if ((vers - de) * pas < 15) return null; for (let i = de - F; i <= vers + F; i++) { const j = ici(i); if (i >= de && i <= vers && trou[j] || ch[j] < 1 || tonneau && tonneau[Math.min(P - 1, u[j] | 0)]) return null; }
      return { de, vers, e: q.e || BRANCHE.e, inv: !!q.inv, k: E.indexOf(q), F, ici };
    }).filter(Boolean);
    for (const { de, vers, F, ici } of fourches) for (let i = de - F + 1; i < vers + F; i++) { const k = i < de ? (de - i) / F : i > vers ? (i - vers) / F : 0, j = ici(i), f = lisse(0, 1, k); if (ouvert && (i < 0 || i >= n)) continue; dev[j] *= f; angle[j] *= f; bosse[j] *= f; }
    // Dans un looping : looping vaut 1 / rayon, (dx, dz) est son sens vu du ciel, le même partout ; lc et ls : de combien la route avance et monte par mètre, dans ce sens. La droite de la route reste horizontale.
    const looping = tonneau && new Float64Array(n), lc = tonneau && new Float64Array(n).fill(1), ls = tonneau && new Float64Array(n), tours = new Int32Array(n).fill(-1), droit = tonneau && new Uint8Array(n);
    if (tonneau) for (let i = 0; i < n; i++) { const k = Math.min(P - 1, u[i] | 0), t = u[i] - k, q = loopings.findIndex(q => q.k === k); if (q < 0 || t < 1e-9) continue; const B = loopings[q], a = 2 * Math.PI * t, c = B.X * B.ex + B.Z * B.ez + B.R * Math.cos(a), s = B.Y + B.R * Math.sin(a), l = Math.hypot(c, s) || 1; tours[i] = q; looping[i] = 1 / B.R; lc[i] = c / l; ls[i] = s / l; [x[i], z[i], h[i]] = B.place(t); garde[i] = 0; }
    const coupe3 = tonneau ? Uint8Array.from(trou, (t, i) => t || looping[i] ? 1 : 0) : trou; // là où la route ordinaire s'interrompt
    const sol = Math.min(o.sol ?? Infinity, ...points.map(q => q[2] || 0), ...(o.libres || []).flatMap(F => F.points.map(q => q[2] || 0))); for (let i = 0; i < n; i++) if (h[i] < sol) h[i] = sol; // l'herbe est au niveau du point le plus bas, et la courbe ne passe jamais dessous : la route y est posée à plat
    const base = Float64Array.from(h), leve = i => (demi[i] + BORDURE) * Math.abs(dev[i]); // dévers : le bord intérieur, bordure comprise, garde sa hauteur, l'autre monte. Moyenne sur 16 m : pas de pli là où le dévers commence ou change de côté.
    if (!o.calee && dev.some(q => q)) for (let i = 0; i < n; i++) { let t = 0; for (let k = -4; k <= 4; k++) t += leve(ouvert ? borne(i + k, 0, n - 1) : (i + k + n) % n); h[i] = Math.max(base[i] + t / 9, sol + leve(i)); }
    const avant = i => i ? i - 1 : ouvert ? 0 : n - 1, apres = i => i < n - 1 ? i + 1 : ouvert ? i : 0;
    for (const [q, B] of loopings.entries()) { // a, b : le dernier morceau de route avant lui et le premier après ; ils ont pu être relevés par un dévers proche
      const la = []; for (let i = 0; i < n; i++) if (tours[i] === q) la.push(i); B.a = avant(la[0]); B.b = apres(la[la.length - 1]); const da = h[B.a] - base[B.a], db = h[B.b] - base[B.b]; for (const i of la) { base[i] = h[i] = B.place(u[i] - B.k)[2]; h[i] += da + (db - da) * (u[i] - B.k); }
    }
    for (let i = 0; i < n; i++) {
      const p = avant(i), s = apres(i), l = Math.hypot(x[s] - x[p], z[s] - z[p]) || 1;
      dx[i] = (x[s] - x[p]) / l; dz[i] = (z[s] - z[p]) / l; pente[i] = coupe3[i] || coupe3[p] === coupe3[s] ? Math.atan2(h[s] - h[p], 2 * pas) : coupe3[s] ? Math.atan2(h[i] - h[p], pas) : Math.atan2(h[s] - h[i], pas);
    }
    if (ouvert) { pente[0] = pente[1]; pente[n - 1] = pente[n - 2]; }
    if (bords) { // au bord d'un trou, la direction vient de la route seule ; le premier et le dernier morceau du trou la prolongent
      for (let i = 0; i < n; i++) { const p = avant(i), s = apres(i), g = coupe3[p], d = coupe3[s]; if (coupe3[i] || !g === !d) continue; const a = g ? i : p, b = g ? s : i, l = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1; dx[i] = (x[b] - x[a]) / l; dz[i] = (z[b] - z[a]) / l; }
      for (let i = 0; i < n; i++) { const p = avant(i), s = apres(i), k = !coupe3[i] ? -1 : !coupe3[p] ? p : !coupe3[s] ? s : -1; if (k >= 0) { dx[i] = dx[k]; dz[i] = dz[k]; } }
    }
    let serre = 0;
    for (let i = 0; i < n; i++) {
      const p = avant(i), s = apres(i);
      courbe[i] = Math.asin(borne(dx[p] * dz[s] - dz[p] * dx[s], -1, 1)) / (2 * pas);
      if (bords && (coupe3[p] || coupe3[i] || coupe3[s])) courbe[i] = 0;
      serre = Math.max(serre, Math.abs(courbe[i]) * demi[i]);
    }
    for (const B of loopings) { // le travers de la route tourne peu à peu jusqu'à celui du looping ; cap : la direction de la route, gardée pour l'éditeur
      for (let i = 0; i < n; i++) if (tours[i] === loopings.indexOf(B)) { dx[i] = B.ex; dz[i] = B.ez; pente[i] = 0; droit[i] = 1; }
      B.pas = [[B.a, avant], [B.b, apres]].map(([i, suite]) => { const d = [dx[i], dz[i]], a = Math.asin(borne(dz[i] * B.ex - dx[i] * B.ez, -1, 1)); for (let k = 0, m = Math.round(TOURNANT / pas); k < m && !coupe3[i]; k++, i = suite(i)) { const t = a * lisse(1, 0, k / m), c = Math.cos(t), s = Math.sin(t), X = dx[i], Z = dz[i]; (B.caps ||= []).push([i, Math.atan2(X, Z)]); droit[i] = 1; dx[i] = X * c + Z * s; dz[i] = Z * c - X * s; if (suite(i) === i) break; } return d; });
      const T = [B.X * B.ex + B.Z * B.ez + B.R, B.Z * B.ex - B.X * B.ez]; B.travers = Math.atan2(T[1], T[0]); B.long = ((B.b - B.a + n) % n) * pas; delete B.place;
    }
    const branches = fourches.map(({ de, vers, e, inv, k, ici }) => {
      const N = Math.max(4, Math.round((vers - de) * pas / 4)), Q = Array.from({ length: N + 1 }, (_, k) => { const f = de + (vers - de) * k / N, i = Math.floor(f), g = f - i, a = ici(i), b = ici(i + 1), m = v => v[a] + (v[b] - v[a]) * g, ou = k => e * lisse(0, 1, inv ? 1 - k / N : k / N), w = ou(k), part = Math.atan((ou(k + 0.01) - ou(k - 0.01)) / (0.02 * (vers - de) / N * pas)); // part : l'angle avec la première route. En pente, elle se penche d'autant pour rester dans le même plan, sans marche entre les deux
        return [m(x) - m(dz) * w, m(z) + m(dx) * w, m(h), sols[a], Math.atan(Math.tan(m(pente)) * Math.sin(part)) * 180 / Math.PI, m(demi) * 2, garde[a]]; });
      const loin = (q, i, s) => [q[0] + dx[i] * s, q[1] + dz[i] * s, q[2], 0, 0, q[5]], a = ici(de), b = ici(vers), q = detacher([loin(Q[0], a, -8), ...Q, loin(Q[N], b, 8)], largeur, { sol, calee: true /* dans le plan de la première route : pencher ne la soulève pas */, voisines: [{ x, z, h, demi, n, trou }] });
      return Object.assign(q, { fourche: { de, vers, inv, e, k }, mere: { x, z, demi, n } });
    });
    // Grille "distance au bord" (1 case = 1 m) : positive sur la piste. Elle rend les rayons très rapides.
    // ponytail: grille à plat, donc à un pont les rayons voient aussi l'autre route. Une grille par étage si ça gêne.
    const toutes = [...branches, ...(sauts && o.annexes || []).flatMap(q => [q, ...(q.branches || [])])], annexes = toutes.length && !o.solide ? toutes : null, m = Math.ceil(Math.max(...demi, ...toutes.map(q => Math.max(...q.demi)))) + 3;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) { x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); z0 = Math.min(z0, z[i]); z1 = Math.max(z1, z[i]); }
    for (const q of toutes) for (let i = q.depart; i <= q.arrivee; i++) { x0 = Math.min(x0, q.x[i]); x1 = Math.max(x1, q.x[i]); z0 = Math.min(z0, q.z[i]); z1 = Math.max(z1, q.z[i]); }
    x0 = Math.floor(x0) - m - 1; z0 = Math.floor(z0) - m - 1;
    const W = Math.ceil(x1) + m + 2 - x0, H = Math.ceil(z1) + m + 2 - z0, grille = o.trace ? null : new Float32Array(W * H).fill(-3);
    const tracer = (x, z, demi, de, a, n, saute) => { for (let i = de; i < a; i++) {
      const s = (i + 1) % n; if (saute && (saute[i] || saute[s])) continue; const ex = x[s] - x[i], ez = z[s] - z[i], l2 = ex * ex + ez * ez || 1;
      const ca = Math.round(x[i] - x0), cb = Math.round(z[i] - z0);
      for (let b = cb - m; b <= cb + m; b++) for (let a = ca - m; a <= ca + m; a++) {
        if (a < 0 || b < 0 || a >= W || b >= H) continue;
        const qx = a + x0 - x[i], qz = b + z0 - z[i], t = borne((qx * ex + qz * ez) / l2, 0, 1);
        const v = demi[i] + (demi[s] - demi[i]) * t - Math.hypot(qx - ex * t, qz - ez * t);
        if (v > grille[b * W + a]) grille[b * W + a] = v;
      }
    } };
    if (grille) { tracer(x, z, demi, 0, ouvert ? n - 1 : n, n, looping); if (annexes) for (const q of annexes) for (let i = q.depart; i < q.arrivee + (q.ouvert ? 0 : 1); i++) if (!q.trou[i] && !q.trou[(i + 1) % q.n]) tracer(q.x, q.z, q.demi, i, i + 1, q.n, q.looping); }
    let cases = null; // pour retrouver la route sous une voiture en vol : morceaux de piste par case de 8 m
    if (grille || o.solide) {
      cases = new Map();
      for (let i = 0; i < n; i++) if (!trou[i]) for (let a = Math.floor((x[i] - demi[i] - 7) / 8); a <= Math.floor((x[i] + demi[i] + 7) / 8); a++) for (let b = Math.floor((z[i] - demi[i] - 7) / 8); b <= Math.floor((z[i] + demi[i] + 7) / 8); b++) { const k = a * 4096 + b; if (cases.has(k)) cases.get(k).push(i); else cases.set(k, [i]); }
    }
    // Départ, arrivée et éléments posés sur la route
    const pose = t => o.pose ? E.find(q => q.t === t) : null, posee = q => { let i = borne(place(q.u), debut, ouvert ? fini : n - 1); while (looping && looping[i]) i = apres(i); return i; }, D = pose('depart'), A = ouvert || !D ? pose('arrivee') : null, manque = o.pose ? [...(D ? [] : ['depart']), ...(A || !ouvert ? [] : ['arrivee'])] : [];
    const depart = D ? posee(D) : debut, arrivee = !ouvert && !A ? depart : A ? posee(A) : fini, L = ouvert ? Math.max(pas, (arrivee - depart) * pas) : total; // une boucle part toujours de son premier point : l'éditeur y met le départ
    const  turbos = E.some(q => PLAQUES[q.t]) ? Array.from({ length: n }, () => null) : null, plaques = [], blocs = [], murs = [], ronds = [], mobiles = [], toits = [], tunnels = [], decors = [];
    const forme = { n, ouvert, x, z, h, dx, dz, trou: coupe3, pente, dev, ch, bosse, demi }, large = j => demi[j] + BORDURE;
    const troncons = raccorder(E.flatMap((q, k) => TUNNELS[q.t] ? [{ t: q.t, k, H: q.h || 10, i: place(q.u), m: 0, l: Math.min((q.l || 60) / 2, ouvert ? Infinity : total / 2 - 2) }] : []), n, pas, ouvert);
    for (const q of E) {
      if (looping && looping[place(q.u)] && !(DEHORS[q.t] && Math.abs(q.e || 0) > demi[place(q.u)] + BORDURE)) continue; // rien ne tient dans un looping
      const i = place(q.u), e = DEHORS[q.t] ? q.e || 0 : borne(q.e || 0, -demi[i], demi[i]);
      if (PLAQUES[q.t]) { // une plaque : son milieu (x, z), sa direction (dx, dz), sa demi-longueur et sa demi-largeur
        const c = ouvert ? Math.min(n - 1, i + Math.round(TURBO.longueur / 2 / pas)) : (i + Math.round(TURBO.longueur / 2 / pas)) % n, t = -(q.a || 0) * Math.PI / 180, C = Math.cos(t), N = Math.sin(t), l = q.l / 2, T = { t: q.t, i: c, e, x: x[c] - dz[c] * e * ch[c], z: z[c] + dx[c] * e * ch[c], raide: ch[c] < 1, a: -t, dx: dx[c] * C + dz[c] * N, dz: dz[c] * C - dx[c] * N, long: TURBO.longueur / 2, l, tourne: !!q.a };
        plaques.push(T); for (let k = -Math.ceil((Math.hypot(T.long, l) + 2) / pas), f = -k; k <= f; k++) { const j = c + k; if (!ouvert || j >= 0 && j < n) (turbos[(j + n) % n] ||= []).push(T); }
      }
      if (q.t === 'bloc') blocs.push({ i, x: x[i] - dz[i] * e * ch[i], z: z[i] + dx[i] * e * ch[i], y: h[i] - e * dev[i] + bombe(bosse[i], demi[i], e), r: q.l / 2, px: x[i] - dz[i] * e, pz: z[i] + dx[i] * e, N: equerre(forme, i, e) });
      // Le reste arrête la voiture. Au-delà de la bordure, c'est posé dans l'herbe ; au-dessus d'un trou, il n'y a rien. Sur une route en pente ou penchée, tout se tient d'équerre : N est le dessus de la route (null à plat), px et pz la place sur la route dépliée à plat, pour les rayons, là où elle est en mur.
      const k = E.indexOf(q), haut = q.h || MUR.haut, dedans = j => ouvert ? borne(j, 0, n - 1) : (j + n) % n, t = -(q.a || 0) * Math.PI / 180;
      const pied = (j, e) => Math.abs(e) > demi[j] + BORDURE ? sol : coupe3[j] ? null : h[j] - e * dev[j] + bombe(bosse[j], demi[j], e), cote = (j, e) => Math.abs(e) > demi[j] + BORDURE ? e : e * ch[j];
      const rond = (j, e, r, haut, plus) => { const y = pied(j, e), c = cote(j, e), X = x[j] - dz[j] * c, Z = z[j] + dx[j] * c; if (y !== null) ronds.push({ t: q.t, x: X, z: Z, y, x2: X, z2: Z, y2: y, r, haut, k, N: equerre(forme, j, e), ...(ch[j] < 1 && c !== e ? { px: x[j] - dz[j] * e, pz: z[j] + dx[j] * e } : {}), ...plus }); return y; };
      const pans = P => { for (let j = 1; j < P.length; j++) { const [X, Z, y, N, px, pz] = P[j - 1], [X2, Z2, y2, N2, px2, pz2] = P[j]; if (y !== null && y2 !== null) murs.push(pencher({ x: X, z: Z, y, x2: X2, z2: Z2, y2, haut, k, ...(px !== undefined && px2 !== undefined ? { px, pz, px2, pz2 } : {}) }, N, N2)); } }; // P : [x, z, hauteur, dessus, px, pz]
      const cache = (a, b, haut, de = k, dehors, plein) => murs.push({ x: a[0], y: a[1], z: a[2], x2: b[0], y2: b[1], z2: b[2], haut, k: de, cache: true, dehors, plein }); // un mur de tunnel, que scene.js dessine autrement. dehors : de quel côté est l'extérieur ; plein : de l'autre, c'est de la roche
      const sur = (d, E) => { // le point à d morceaux du milieu de l'objet, à E(morceau) du milieu de la route
        const f = Math.floor(d), g = d - f; if (ouvert && (i + d < 0 || i + d > n - 1)) return null; const a = dedans(i + f), b = dedans(i + f + 1), m = v => v[a] + (v[b] - v[a]) * g, y = pied(a, E(a)), y2 = pied(b, E(b)), c = cote(a, E(a)) + (cote(b, E(b)) - cote(a, E(a))) * g, u = E(a) + (E(b) - E(a)) * g, N = equerre(forme, a, E(a)), N2 = equerre(forme, b, E(b));
        return [m(x) - m(dz) * c, m(z) + m(dx) * c, y === null || y2 === null ? null : y + (y2 - y) * g, N || N2 ? unite(melange(N || HAUT, N2 || HAUT, g)) : null, ...(c !== u ? [m(x) - m(dz) * u, m(z) + m(dx) * u] : [])];
      };
      const suivre = l => E => { const N = Math.max(1, Math.ceil(l / 4)), P = []; for (let k = -N; k <= N; k++) { const q = sur(l * k / N / pas, E); if (q) P.push(q); } pans(P); }; // le long de la route
      if (q.t === 'mur') { // aligné, il suit la route ; tourné ou loin d'elle, il est droit
        const l = (q.l || 12) / 2, P = [], C = Math.cos(t), I = Math.sin(t);
        if (q.a && ch[i] < 1 && Math.abs(e) <= large(i)) { // sur une route en mur : droit sur la route dépliée, d'un bord à l'autre au plus
          const bout = s => Math.min(l, Math.abs(I) < 1e-6 ? l : (large(i) + e * Math.sign(I) * s) / Math.abs(I) - 1e-6), de = -bout(-1), a = bout(1), N = Math.max(1, Math.ceil((a - de) / 2)); for (let k = 0; k <= N; k++) { const d = de + (a - de) * k / N, w = e - d * I, v = sur(d * C / pas, j => borne(w, -large(j), large(j))); if (v) P.push(v); } pans(P);
        } else if (q.a || Math.abs(e) > demi[i] + 12) {
          const X = dx[i] * C + dz[i] * I, Z = dz[i] * C - dx[i] * I, N = Math.max(1, Math.ceil(l / 2)), ici = d => { // [point, sur la route ?]
            const w = cote(i, e) + d * (Z * dx[i] - X * dz[i]), j = dedans(i + Math.round(d * (X * dx[i] + Z * dz[i]) / pas)), x1 = x[i] - dz[i] * cote(i, e) + X * d, z1 = z[i] + dx[i] * cote(i, e) + Z * d;
            if (ch[j] === 1) { surface(forme, j, x1, z1); if (T.plein && ch[T.i] === 1) { const sur = Math.abs(T.e) <= large(T.i); const plat = Math.abs(T.gx) + Math.abs(T.gz) < 1e-9; return [[x1, z1, sur ? plat ? h[T.i] : T.y : sol, sur && !plat ? unite([-T.gx, 1, -T.gz]) : null], sur]; } }
            const sur = Math.abs(w) <= large(j) * ch[j]; return [[x1, z1, pied(j, sur ? w / ch[j] : Math.abs(w) + demi[j] * 2), sur ? equerre(forme, j, w / ch[j]) : null], sur];
          };
          const vers = s => { // du milieu vers un bout. Au bord d'une route en hauteur, il s'arrête net : il ne redescend pas dans l'herbe
            const Q = []; for (let k = 1, a = ici(0), da = 0; k <= N; k++) { const d = s * l * k / N, b = ici(d); if (a[1] !== b[1] && a[0][2] !== null && b[0][2] !== null) { let u = da, v = d; for (let g = 0; g < 12; g++) { const m = (u + v) / 2; if (ici(m)[1] === a[1]) u = m; else v = m; } const A = ici(u)[0]; if (Math.abs(A[2] - ici(v)[0][2]) > MARCHE) { Q.push(A); break; } } Q.push(b[0]); a = b; da = d; } return Q;
          };
          pans([...vers(-1).reverse(), ici(0)[0], ...vers(1)]);
        } else suivre(l)(() => e);
      }
      if (q.t === 'poteau') rond(i, e, (q.l || 2) / 2, haut);
      if (q.t === 'bumper') rond(i, e, (q.l || 4) / 2, 1.2, { rebond: true });
      if (q.t === 'barrieres') for (const c of [-1, 1]) suivre((q.l || 40) / 2)(j => c * (demi[j] + 0.6));
      const travers = (i, a, b) => { if (b - a <= 0.3) return; const N = bosse[i] ? Math.ceil((b - a) / 2) : 1; pans(Array.from({ length: N + 1 }, (_, k) => { const e = k < N ? a + (b - a) * k / N : b; return [x[i] - dz[i] * e * ch[i], z[i] + dx[i] * e * ch[i], pied(i, e), equerre(forme, i, e), ...(ch[i] < 1 ? [x[i] - dz[i] * e, z[i] + dx[i] * e] : [])]; })); }, rang = (ecart, f) => { const N = Math.max(1, Math.round((q.l || 80) / ecart)); for (let j = 0; j < N; j++) { const m = i + Math.round((j - (N - 1) / 2) * ecart / pas); if (!ouvert || m >= 0 && m < n) f(dedans(m), j); } };
      if (q.t === 'quilles') rang(QUILLES.ecart, (a, j) => rond(a, borne(e + QUILLES.cotes[j % 3] * demi[a], -demi[a], demi[a]), QUILLES.r, QUILLES.haut));
      if (q.t === 'chicanes') rang(CHICANE.ecart, (a, j) => { const B = demi[a] + 1, m = (2 * CHICANE.part - 1) * demi[a]; if (j & 1) travers(a, -m, B); else travers(a, -B, m); });
      if (q.t === 'passage') { const B = demi[i] + 1, l = (q.l || 6) / 2; travers(i, -B, e - l); travers(i, e + l, B); }
      for (const T of TUNNELS[q.t] ? troncons.filter(T => T.k === k) : []) {
        const { coin, roc, ecart } = TUNNELS[q.t], { H, l, i, m: milieu, voisins } = T, c = H * coin, suites = [[]]; // milieu : en morceaux depuis i ; suites : les coupes du tunnel, d'un bout à l'autre ; il s'interrompt au-dessus d'un trou et sur une route presque verticale
        const coupe = d => { const f = Math.floor(d), g = d - f; if (ouvert && (i + d < 0 || i + d > n - 1)) return null; const a = dedans(i + f), b = dedans(i + f + 1), m = v => v[a] + (v[b] - v[a]) * g; if (coupe3[a] || coupe3[b] || ch[a] < 0.5 || ch[b] < 0.5) return null;
          const X = m(dx), Z = m(dz), L = Math.hypot(X, Z), C = m(courbe); return { d, x: m(x), y: m(h), z: m(z), dx: X / L, dz: Z / L, dev: m(dev), ch: m(ch), B: m(demi) + (ecart ? 1.2 : BORDURE), roc: roc ? [-1, 1].map(s => C * s > 0 ? borne(0.9 / (C * s) - m(demi) - BORDURE, 0.6, roc) : roc) : null }; };
        const aQui = T.qui.length < 2 ? () => k : d => { let m = k, v = Infinity; for (const Q of T.qui) { const e = d + i - Q.i, w = Math.abs(ouvert ? e : e - n * Math.round(e / n)) / Q.l; if (w < v) { v = w; m = Q.k; } } return m; }; // l'objet qui se trouve là : un clic sur un mur le choisit
        const lieuT = (s, e, y = 0) => [s.x - s.dz * e * s.ch, s.y - e * s.dev + y, s.z + s.dx * e * s.ch];
        const toit = (s, v, debut, fin) => { const a = lieuT(s, 0), b = lieuT(v, 0), X = b[0] - a[0], Z = b[2] - a[2], L = Math.hypot(X, Z) || 1; toits.push({ toit: true, x: a[0], z: a[2], x2: b[0], z2: b[2], mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, mz: (a[2] + b[2]) / 2, dx: X / L, dz: Z / L, long: L / 2 + 0.05, pente: (b[1] - a[1]) / L, dev: (s.dev + v.dev) / 2, ch: (s.ch + v.ch) / 2, r: Math.max(s.B, v.B), H, c, debut, fin, hauts: [s.voisin, v.voisin].map(q => q ? q.H : 0), k: aQui(s.d) });
          // Le dessus, où l'on roule : plat jusqu'à `plat` m du milieu, puis il descend de `chute` par mètre jusqu'à ses bords. A, B : ses deux coupes ; aretes : là où la caisse peut basculer, [début, fin].
          const q = toits[toits.length - 1], large = (s, g) => s.B + (roc ? s.roc[g] : TOIT), plat = roc ? s.B * BUTTE.plat : Math.max(0, s.B - c), bas = roc ? H * 0.9 : H - c + 0.1, haut = H + (roc ? BUTTE.haut : TOIT), bord = [0, 1].map(g => (large(s, g) + large(v, g)) / 2);
          const [A, B] = [s, v].map(u => [[-large(u, 0), bas], [-plat, haut], [plat, haut], [large(u, 1), bas]].map(([e, y]) => lieuT(u, e, y))), tour = l => [0, 1, 2].map(j => [l[j], l[j + 1]]);
          Object.assign(q, { A: s, B: v, haut, plat, bord, chute: bord.map(b => (haut - bas) / (b - plat)), aretes: [[A[0], B[0]], [A[3], B[3]], ...(debut ? tour(A) : []), ...(fin ? tour(B) : [])] }); };
        if (ecart) { const N = Math.max(1, Math.round(l * 2 / ecart)); for (let j = 0; j < N; j++) { const d = milieu + (j - (N - 1) / 2) * ecart / pas, s = coupe(d); if (!s) continue; suites.push([s]); for (const e of [-s.B, s.B]) { const [X, y, Z] = lieuT(s, e); ronds.push({ t: q.t, x: X, z: Z, y, x2: X, z2: Z, y2: y, r: 0.35, haut: H - c, k: aQui(d) }); } const o = a => ({ ...s, x: s.x + s.dx * a, z: s.z + s.dz * a }); toit(o(-0.35), o(0.35), true, true); } }
        else { const N = Math.max(2, Math.round(l / 2)); for (let j = 0; j <= N; j++) { const s = coupe(milieu + (j / N * 2 - 1) * l / pas); if (s && !(j % N)) s.voisin = voisins[j && 1]; if (s) suites[suites.length - 1].push(s); else suites.push([]); } }
        const bouts = suites.filter(l => l.length > (ecart ? 0 : 1)); tunnels.push({ t: q.t, k, H, c, suites: bouts });
        if (!ecart) for (const l of bouts) {
          const au = roc && l.every(s => s.y - sol < 8), pied = s => au ? sol - s.y : -DALLE, flanc = (a, b, s, v, de, dehors) => { const P = [[a, s], [b, v]].map(([a, s]) => [a[0], s.y + pied(s), a[2]]); cache(...P, H * 0.9 + Math.min(a[1] - P[0][1], b[1] - P[1][1]), de, dehors, true); }, bord = (s, c) => lieuT(s, c * (s.B + s.roc[(c + 1) / 2])); // flanc : le côté de la roche. Elle descend jusqu'à l'herbe, sauf sous une route en hauteur
          l.forEach((s, j) => { const v = l[j + 1], net = s => !(s.voisin && s.voisin.H === H); if (!v) return; const de = aQui((s.d + v.d) / 2); toit(s, v, !j && net(s), j === l.length - 2 && net(v)); for (const c of [-1, 1]) { cache(lieuT(s, c * s.B), lieuT(v, c * v.B), roc ? H : H - T.H * coin, de, -c); if (roc) flanc(bord(s, c), bord(v, c), s, v, de, -c); } });
          if (roc) { l.pied = l.map(pied); for (const s of [l[0], l[l.length - 1]]) for (const c of [-1, 1]) flanc(lieuT(s, c * s.B), bord(s, c), s, s, aQui(s.d), s === l[0] ? -c : c); }
        }
      }
      if (DECORS[q.t]) { // a : vers où il regarde, vu du ciel
        const D = DECORS[q.t], cap = j => Math.atan2(dx[j], dz[j]), poser = (T, j, e, o) => { const y = ch[j] < 0.5 && Math.abs(e) <= large(j) ? null : pied(j, e), c = cote(j, e), d = { t: T, x: x[j] - dz[j] * c, y, z: z[j] + dx[j] * c, k, ...o }; if (y === null) return null; decors.push(d); const { rond, min } = DECORS[T]; if (rond !== undefined) ronds.push({ t: T, x: d.x, z: d.z, y, x2: d.x, z2: d.z, y2: y, r: Math.max(min, rond * (T === 'rocher' ? d.l : d.h)), haut: T === 'rocher' ? d.l * 0.5 : d.h, k }); return d; };
        if (D.rangee) { // pas d'arbre sur une autre partie de la route, ni sur une route à part
          const l = Math.min(q.l || 120, ouvert ? Infinity : total - RANGEE.ecart), N = Math.max(1, Math.round(l / RANGEE.ecart)), libre = (X, Z) => [{ x, z, demi, n }, ...(annexes || [])].every(r => { for (let j = 0; j < r.n; j++) if (Math.hypot(r.x[j] - X, r.z[j] - Z) < r.demi[j] + 4) return false; return true; });
          for (let j = 0; j < N; j++) { const m = i + Math.round((j - (N - 1) / 2) * RANGEE.ecart / pas); if (ouvert && (m < 0 || m >= n)) continue; const a = dedans(m); for (const c of [-1, 1]) { const e = c * (demi[a] + RANGEE.loin); if (libre(x[a] - dz[a] * e, z[a] + dx[a] * e)) poser(D.rangee, a, e, { a: 0, h: q.h || 9 }); } }
        } else {
          let suite = 0; for (let j = 0; j < 60 / pas; j++) suite += courbe[dedans(i + j)] * pas; // de combien la route tourne dans les 60 m
          const face = q.t === 'tribune' ? cap(i) + (e > 0 ? Math.PI / 2 : -Math.PI / 2) : q.t === 'ecran' || q.t === 'fleche' ? cap(i) + Math.PI : cap(i), a = face + t, l = q.l || 6, haut = q.h || (q.t === 'fleche' ? 3.5 : TRIBUNE.haut), d = poser(q.t, i, e, { a, l, h: haut, sens: (Math.abs(suite) > 0.15 ? suite > 0 : e < 0) ? 1 : -1 });
          const lieuD = (u, v) => [d.x + Math.cos(a) * u + Math.sin(a) * v, d.y, d.z - Math.sin(a) * u + Math.cos(a) * v]; // u : sur le côté ; v : vers l'avant
          if (d && (q.t === 'ecran' || q.t === 'fleche')) cache(lieuD(-l / 2, 0), lieuD(l / 2, 0), haut);
          if (d && q.t === 'tribune') { const P = TRIBUNE.fond / 2; cache(lieuD(-l / 2, P), lieuD(l / 2, P), TRIBUNE.devant); cache(lieuD(-l / 2, -P), lieuD(l / 2, -P), haut); for (const u of [-l / 2, l / 2]) { cache(lieuD(u, P), lieuD(u, 0), haut / 2); cache(lieuD(u, 0), lieuD(u, -P), haut); } }
        }
      }
      if (q.t === 'tourniquet' || q.t === 'mobile') { // sa place à chaque instant : placerMobile
        const y = pied(i, e), c = cote(i, e), l = q.l || 10, tour = q.t === 'tourniquet', N = equerre(forme, i, e); if (y === null) continue;
        const U = N && unite([-dz[i] * ch[i], bosse[i] && Math.abs(e) < demi[i] ? -dev[i] - 2 * bosse[i] * e / demi[i] ** 2 : -dev[i], dx[i] * ch[i]]); // U, V : vers la droite et vers l'avant, dans le plan de la route
        mobiles.push({ tour, cx: x[i] - dz[i] * c, cz: z[i] + dx[i] * c, y0: y, l, haut: tour ? 1 : haut, angle: Math.atan2(-dz[i], dx[i]) + t, va: tour ? (q.v || 12) * -Math.PI / 30 : 2 * Math.PI / (q.v || 6), amp: tour ? 0 : Math.max(3, demi[i] * (N ? Math.hypot(ch[i], dev[i]) : 1) - l / 2), k, N, ...(N ? { t, U, V: croix(N, U) } : {}), ...(ch[i] < 1 ? { dpx: -dz[i] * (e - c), dpz: dx[i] * (e - c) } : {}) });
        if (tour) rond(i, e, 0.7, 1.5);
      }
    }
    // Les routes à barrières : un mur invisible de chaque côté, que scene.js dessine en bordure blanche. Il s'interrompt là où passe une autre partie de la route, à la même hauteur.
    const sansDebut = o.pose && ouvert && (!D || (depart - debut) * pas > ELAN), sansFin = o.pose && ouvert && (!A || (fini - arrivee) * pas > FUITE), gardes = garde.some(q => q) ? [new Uint8Array(n), new Uint8Array(n)] : null; // gardes : à gauche et à droite, les morceaux qui ont leur barrière jusqu'au suivant
    if (gardes) {
      const C = Math.max(...demi) + 6, par = new Map(), cle = (a, b) => a * 4096 + b; for (let j = 0; j < n; j++) if (!coupe3[j]) { const k = cle(Math.floor(x[j] / C), Math.floor(z[j] / C)); if (par.has(k)) par.get(k).push(j); else par.set(k, [j]); }
      const lieuG = (j, c) => { const e = c * (demi[j] + BARRIERE.cote) * ch[j]; return [x[j] - dz[j] * e, h[j] - c * (demi[j] + BARRIERE.cote) * dev[j] + bombe(bosse[j], demi[j], demi[j] + BARRIERE.cote), z[j] + dx[j] * e]; };
      const croise = (i, [X, Y, Z]) => { const a = Math.floor(X / C), b = Math.floor(Z / C); for (let u = a - 1; u <= a + 1; u++) for (let w = b - 1; w <= b + 1; w++) for (const j of par.get(cle(u, w)) || []) { const d = Math.abs(i - j); if (Math.min(d, ouvert ? d : n - d) * pas > demi[i] * 2 + 12 && Math.abs(h[j] - Y) < 2 && Math.hypot(x[j] - X, z[j] - Z) < demi[j] + 1) return true; } return autres.some(r => { if (r.bornes && (X < r.bornes[0] || Z < r.bornes[1] || X > r.bornes[2] || Z > r.bornes[3])) return false; for (let j = 0; j < r.n; j++) if (!r.trou[j] && Math.abs(r.h[j] - Y) < 2 && Math.hypot(r.x[j] - X, r.z[j] - Z) < r.demi[j] + 1) return true; return false; }); }, autres = [...toutes, ...(o.voisines || [])];
      [-1, 1].forEach((c, f) => {
        const G = gardes[f]; for (let i = 0; i < (ouvert ? n - 1 : n); i++) { const s = (i + 1) % n; G[i] = garde[i] && !coupe3[i] && !coupe3[s] && ch[i] >= 0.5 && ch[s] >= 0.5 && !(sansDebut && i < debut) && !(sansFin && i >= fini) && !croise(i, lieuG(i, c)) && !croise(s, lieuG(s, c)) ? 1 : 0; }
        for (let i = 0; i < n; i++) if (G[i]) { const de = i; while (i - de < 3 && i + 1 < n && G[i + 1] && Math.abs(courbe[i + 1]) < 0.01) i++; const a = lieuG(de, c), b = lieuG((i + 1) % n, c); murs.push({ x: a[0], y: a[1], z: a[2], x2: b[0], y2: b[1], z2: b[2], haut: BARRIERE.haut, k: -1, cache: true, discret: true }); }
      });
    }
    const plafonds = [], routes = [{ x, z, h, demi, n, trou }, ...(annexes || [])], cubes = (o.cubes || []).map(q => ({ ...q, bas: sol + q.y, haut: sol + q.y + (CUBES[q.t].bas ?? q.h - 0.15), x2: q.x + q.l, z2: q.z + q.p }));
    for (const q of cubes) {
      const D = CUBES[q.t], voisine = (d, bas, haut) => routes.some(r => { for (let j = 0; j < r.n; j++) { const e = r.demi[j] + d; if (!r.trou[j] && r.x[j] > q.x - e && r.x[j] < q.x2 + e && r.z[j] > q.z - e && r.z[j] < q.z2 + e && r.h[j] < haut && r.h[j] > bas) return true; } return false; });
      if (q.haut - q.bas > MARCHE) { // quatre murs ; les rayons ne les voient que s'ils gênent une route, pas quand elle passe dessus ou dessous
        const e = MUR.epais / 2, C = [[q.x + e, q.z + e], [q.x2 - e, q.z + e], [q.x2 - e, q.z2 - e], [q.x + e, q.z2 - e]], discret = !voisine(3, q.bas - CARROSSERIE, q.haut - MARCHE);
        C.forEach((a, k) => { const b = C[(k + 1) % 4]; murs.push({ x: a[0], y: q.bas, z: a[1], x2: b[0], y2: q.bas, z2: b[1], haut: q.haut - q.bas - MARCHE, k: -1, cache: true, discret }); });
      }
      if (q.y > 0) plafonds.push({ plafond: true, x: q.x, z: q.z, x2: q.x2, z2: q.z2, y: q.bas, k: -1 });
      if (D.arbres) { // des arbres sur le dessus, toujours aux mêmes places, loin des routes, de la mare et des autres blocs
        let g = 1 + Math.abs(q.x * 73 + q.z * 151 + q.l * 7 + q.p * 13) % 9973; const tirer = () => (g = g * 16807 % 2147483647) / 2147483647, R = D.rond ? D.rond * Math.min(q.l, q.p) + 2 : 0, mx = (q.x + q.x2) / 2, mz = (q.z + q.z2) / 2; tirer();
        for (let k = 0, N = Math.min(40, Math.round(q.l * q.p / 75)); k < N && q.l > 5 && q.p > 5; k++) {
          const X = q.x + 2 + tirer() * (q.l - 4), Z = q.z + 2 + tirer() * (q.p - 4), a = 3.5 + tirer() * 3.5, T = tirer() < 0.3 ? 'sapin' : 'arbre'; if (R && Math.hypot(X - mx, Z - mz) < R) continue;
          if (cubes.some(c => c !== q && X > c.x - 1.5 && X < c.x2 + 1.5 && Z > c.z - 1.5 && Z < c.z2 + 1.5 && c.haut > q.haut + 0.5 && c.bas < q.haut + a) || routes.some(r => { for (let j = 0; j < r.n; j++) if (!r.trou[j] && Math.hypot(r.x[j] - X, r.z[j] - Z) < r.demi[j] + 4 && r.h[j] > q.haut - 4 && r.h[j] < q.haut + a + 3) return true; return false; })) continue;
          decors.push({ t: T, x: X, y: q.haut, z: Z, k: -1, a: 0, h: a }); ronds.push({ t: T, x: X, z: Z, y: q.haut, x2: X, z2: Z, y2: q.haut, r: 0.35, haut: a, k: -1, discret: true });
        }
      }
    }
    const deTous = (l, c) => annexes ? [...l, ...annexes.flatMap(q => q[c] || [])] : l; // ce qui est posé sur les routes à part arrête aussi les voitures
    let pres = null; // blocs à regarder depuis chaque morceau ; les rayons les voient comme un bord
    if (blocs.length && (grille || o.solide)) {
      pres = Array.from({ length: n }, () => null);
      for (const b of blocs) for (let k = -6 - Math.ceil(b.r / pas); k <= 6 + b.r / pas; k++) { const j = ouvert ? borne(b.i + k, 0, n - 1) : (b.i + k + n) % n; if (!(pres[j] ||= []).includes(b)) pres[j].push(b); }
    }
    if (grille) for (const b of deTous(blocs, 'blocs')) {
      const R = Math.ceil(b.r) + m, ca = Math.round(b.px - x0), cb = Math.round(b.pz - z0);
      for (let w = Math.max(0, cb - R); w <= Math.min(H - 1, cb + R); w++) for (let a = Math.max(0, ca - R); a <= Math.min(W - 1, ca + R); a++) { const v = Math.hypot(a + x0 - b.px, w + z0 - b.pz) - b.r; if (v < grille[w * W + a]) grille[w * W + a] = v; }
    }
    let casesM = null; // les murs, par case de 8 m ; les rayons les voient comme un bord
    const durs = o.trace ? [] : deTous([...murs, ...ronds, ...toits, ...plafonds], 'durs'); if (durs.length) {
      casesM = new Map();
      for (const q of durs) {
        const X = [Math.min(q.x, q.x2), Math.max(q.x, q.x2)], Z = [Math.min(q.z, q.z2), Math.max(q.z, q.z2)], r = q.r || MUR.epais / 2, m5 = 5 + (q.r || 0) + (q.N ? q.haut * Math.hypot(q.N[0], q.N[2]) : 0);
        for (let a = Math.floor((X[0] - m5) / 8); a <= Math.floor((X[1] + m5) / 8); a++) for (let b = Math.floor((Z[0] - m5) / 8); b <= Math.floor((Z[1] + m5) / 8); b++) { const k = a * 4096 + b; if (casesM.has(k)) casesM.get(k).push(q); else casesM.set(k, [q]); }
        if (q.toit || q.plafond || q.discret) continue; // on passe dessous ; une barrière est déjà au bord de la route
        const qx = q.px ?? q.x, qz = q.pz ?? q.z, qx2 = q.px2 ?? q.px ?? q.x2, qz2 = q.pz2 ?? q.pz ?? q.z2, ex = qx2 - qx, ez = qz2 - qz, l2 = ex * ex + ez * ez || 1;
        for (let w = Math.max(0, Math.floor(Math.min(qz, qz2) - z0 - m - r)); w <= Math.min(H - 1, Math.max(qz, qz2) - z0 + m + r); w++) for (let a = Math.max(0, Math.floor(Math.min(qx, qx2) - x0 - m - r)); a <= Math.min(W - 1, Math.max(qx, qx2) - x0 + m + r); a++) { const u = a + x0 - qx, v = w + z0 - qz, t = borne((u * ex + v * ez) / l2, 0, 1), d = Math.hypot(u - ex * t, v - ez * t) - r; if (d < grille[w * W + a]) grille[w * W + a] = d; }
      }
    }
    const plafonnes = durs.filter(q => q.toit); let dessus = null; // les blocs et les toits de tunnel où rouler, par case de 8 m
    if (grille && (cubes.length || plafonnes.length)) { dessus = new Map(); for (const q of plafonnes) { const m = Math.max(...q.bord) + 3; q.bas = Math.min(...q.aretes.flat().map(P => P[1])); for (let a = Math.floor((Math.min(q.x, q.x2) - m) / 8); a <= Math.floor((Math.max(q.x, q.x2) + m) / 8); a++) for (let b = Math.floor((Math.min(q.z, q.z2) - m) / 8); b <= Math.floor((Math.max(q.z, q.z2) + m) / 8); b++) { const k = a * 4096 + b; if (dessus.has(k)) dessus.get(k).push(q); else dessus.set(k, [q]); } }
      for (const q of cubes) for (let a = Math.floor(q.x / 8); a <= Math.floor(q.x2 / 8); a++) for (let b = Math.floor(q.z / 8); b <= Math.floor(q.z2 / 8); b++) { const k = a * 4096 + b; if (dessus.has(k)) dessus.get(k).push(q); else dessus.set(k, [q]); } }
    // Étapes d'un checkpoint au suivant. entree : par où rejoindre l'étape en venant de l'herbe, là où herbe + route qui reste est le plus court (le checkpoint lui-même s'il est au sol, -1 si toute l'étape est en hauteur). coupe : ce chemin fait gagner du temps, même en roulant à 75 % dans l'herbe.
    const doubles = annexes && grille ? rattacher({ x, z, h, demi, n, trou: coupe3, ouvert }, branches, annexes) : [];
    let cps = (Array.isArray(sauts) ? sauts : [1 / 3, 2 / 3]).map(f => ouvert ? depart + Math.round((arrivee - depart) * f) : Math.round(n * f) % n);
    if (o.elements) {
      cps = [...new Set(E.filter(q => q.t === 'cp').map(q => place(q.u)))].filter(i => i > depart + 3 && i < (ouvert ? arrivee : n) - 3).sort((a, b) => a - b);
      if (!cps.length && sauts && !ouvert) { let m = n >> 1; const la = m => doubles.find(([a, b]) => [0, n].some(t => m + t > a - 4 && m + t < b + 4)); for (let k = 1; la(m) && k < n / 2 - 8; k++) { const [a, b] = [(n >> 1) - k, (n >> 1) + k]; m = !la(a) ? a : b; } if (la(m)) m = n >> 1; cps = [m]; } // là où il n'y a qu'un chemin : une voiture sur l'autre route le manquerait. Sans aucun checkpoint, un demi-tour derrière la ligne compterait pour un tour
    }
    if (tonneau) cps = [...new Set([...cps, ...loopings.map(B => { let m = B.a; for (let i = apres(B.a); i !== B.b; i = apres(i)) if (h[i] > h[m]) m = i; return m; })])].filter(i => i > depart + 3 && i < (ouvert ? arrivee : n) - 3).sort((a, b) => a - b); // tout en haut, un checkpoint : sans lui, passer à côté serait toujours plus court
    if (manque.includes('depart')) cps = cps.filter(i => E.some(q => q.t === 'cp' && place(q.u) === i)); // pas de checkpoint d'office avant le départ
    const controles = [depart, ...cps], portes = [...cps, arrivee], liens = o.liens && o.liens.length ? o.liens.map(k => [place(k), place(k + 1)]) : null; // liens : le vide entre deux routes pas reliées, [dernier morceau de l'une, premier de l'autre]
    const etapes = controles.map((de, k) => {
      const vers = portes[k], long = (vers - de + n) % n || n, lien = liens ? liens.reduce((m, [a, b]) => a >= de && b <= vers ? b - de : m, 0) : 0; let entree = -1, mieux = Infinity;
      if (!o.strict) for (let j = Math.max(1, lien); j <= long; j++) { const i = (de + j) % n, d = Math.hypot(x[i] - x[de], z[i] - z[de]) / 0.75 + (long - j) * pas; if (!coupe3[i] && base[i] - sol <= MARCHE && d < mieux) { mieux = d; entree = i; } }
      const avance = (entree - de + n) % n || n, trajet = entree < 0 ? 0 : Math.hypot(x[entree] - x[de], z[entree] - z[de]);
      return { de, vers, long, entree, avance, trajet, lien, coupe: entree >= 0 && (lien > 0 || trajet / 0.75 < avance * pas) }; // lien : la route s'arrête en chemin, l'entrée est donc sur la suivante, et la viser est le seul moyen d'avancer
    });
    const un = (t, v) => t.some(q => q) ? v : null; // null quand ça ne sert pas : la voiture n'a rien à calculer
    const p = { points: tels, largeur, sauts, ouvert, looping, lc, ls, loopings, strict: !!o.strict, depart, arrivee, debut, fin: ouvert ? fini : n - 1, manque, poses: [D && 'depart', A && 'arrivee'], liens, vide: !!o.vide, droit, demi, u, dev: tonneau ? dev : un(dev, dev), bosse: un(bosse, bosse), gardes, ch: tonneau || ch.some(c => c < 1) ? ch : null, angle, annexes, branches, murs, ronds, durs: o.solide ? [...murs, ...ronds, ...toits] : null, tunnels, decors, cubes, dessus, mobiles: mobiles.length ? mobiles : null, casesM, sols: un(sols, sols), bords, turbos, plaques, blocs, pres, trou, cases, base, sol, controles, etapes, n, pas, L, x, z, h, dx, dz, courbe, pente, x0, z0, W, H, grille,
      tropSerre: serre > 0.95, bornes: [x0, z0, x0 + W, z0 + H], poteaux: null, plat: Uint8Array.from(h, (y, i) => { for (let k = -3; k <= 3; k++) { const j = ouvert ? borne(i + k, 0, n - 1) : (i + k + n) % n; if (coupe3[j] || dev[j] || bosse[j] || Math.abs(h[j] - y) > 1e-6) return 0; } return 1; }), haut: cases && Float64Array.from(h, (y, i) => y + (demi[i] + BORDURE) * Math.abs(dev[i]) + Math.abs(bosse[i]) + Math.abs(Math.tan(pente[i])) * pas) };
    Object.defineProperty(p, 'place', { value: v => Math.max(debut, place(v)) }); // à part des données : une piste doit pouvoir être copiée vers un autre fil de calcul (ouvrier.js), une fonction non
    // Le bout de route ajouté avant le début n'est là que si le départ est tout près de lui, pour les voitures qui attendent ; de même après la fin.
    if (sansDebut) trou.fill(1, 0, debut); if (sansFin) trou.fill(1, fini + 1);
    p.ch3 = !!(p.ch || annexes && annexes.some(q => q.ch));
    // Les arches, dans leur repère penché avec la route : A le long de la route, U vers la droite, N vers le haut. bord : du milieu à la face intérieure d'un poteau
    p.arches = [...new Set([...(manque.includes('depart') ? [] : [depart]), ...cps, ...(manque.includes(ouvert ? 'arrivee' : 'depart') ? [] : [arrivee])])].map(c => { const r = ch[c], d = dev[c], k = Math.sqrt(r * r + d * d), bord = demi[c] * k + PORTE.cote; if (looping && looping[c]) return { x: x[c], y: h[c], z: z[c], A: [dx[c] * lc[c], ls[c], dz[c] * lc[c]], U: [-dz[c], 0, dx[c]], N: [-dx[c] * ls[c], lc[c], -dz[c] * ls[c]], bord, loin: (bord + 14) ** 2 }; return { x: x[c], y: h[c], z: z[c], A: [dx[c], 0, dz[c]], U: [-dz[c] * r / k, -d / k, dx[c] * r / k], N: [-dz[c] * d / k, r / k, dx[c] * d / k], bord, loin: (bord + 14) ** 2 }; });
    if (fourches.length < E.filter(q => q.t === 'branche').length) p.sansBranche = true;
    if (annexes) p.arches.push(...annexes.flatMap(q => q.arches));
    if (cases && grille) { // les piliers à éviter dans l'herbe, par case de 8 m
      p.poteaux = new Map(); for (const q of [p, ...(annexes || [])].flatMap(q => piliers(q, 0, q.n))) for (let a = Math.floor((q[0] - 4) / 8); a <= Math.floor((q[0] + 4) / 8); a++) for (let b = Math.floor((q[1] - 4) / 8); b <= Math.floor((q[1] + 4) / 8); b++) { const k = a * 4096 + b; if (p.poteaux.has(k)) p.poteaux.get(k).push(q); else p.poteaux.set(k, [q]); }
    }
    if (!sauts) { // sans les sauts, une voiture en course ne quitte la route que par le haut, sans ces calculs : elle peut retomber sur un toit (dessus). Une voiture éliminée, elle, peut en tomber : voir epave(). À part des données, comme place
      Object.defineProperty(p, 'epaves', { value: cases && { ...p, sauts: true } }); p.cases = p.haut = p.poteaux = null;
    }
    return p;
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
  // Route bombée (b > 0) ou creuse (b < 0) : de combien elle monte, à e m du milieu. Le milieu d'une route creuse garde la hauteur de la route : ce sont ses bords, bordures comprises, qui montent.
  const bombe = (b, demi, e) => { const c = Math.abs(e) < demi ? 1 - (e / demi) ** 2 : 0; return b < 0 ? b * (c - 1) : b * c; };
  const epais = (p, i, e) => p.bosse && p.bosse[i] < 0 ? DALLE + bombe(p.bosse[i], p.demi[i], e) : DALLE; // du dessus de la route au dessous de sa dalle, qui reste à plat sous une route creuse
  const ecart = (p, i, x, z) => (z - p.z[i]) * p.dx[i] - (x - p.x[i]) * p.dz[i];
  // Comme ecart(), mais le long de la route même quand c'est un mur.
  const lateral = (p, i, x, y, z) => { const u = ecart(p, i, x, z); if (!p.ch || p.ch[i] === 1) return u; const c = p.ch[i], d = p.dev[i]; return (u * c - (y - p.h[i]) * d) / (c * c + d * d); };
  // Le point de la route à e m à droite du milieu du morceau i : [x, y, z]
  const lieu = (p, i, e) => { const c = p.ch ? p.ch[i] : 1; return [p.x[i] - p.dz[i] * e * c, p.h[i] - (p.dev ? e * p.dev[i] : 0) + (p.bosse ? bombe(p.bosse[i], p.demi[i], e) : 0), p.z[i] + p.dx[i] * e * c]; };
  const HAUT = [0, 1, 0], fois = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unite = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, melange = (a, b, t) => a.map((q, k) => q + (b[k] - q) * t);
  // Le dessus de la route à e m à droite du milieu du morceau i : une direction, à angle droit de la route. null si elle est à plat, ou dans l'herbe.
  function equerre(p, i, e) {
    if (Math.abs(e) > p.demi[i] + BORDURE) return null; if (p.looping && p.looping[i]) return [-p.dx[i] * p.ls[i], p.lc[i], -p.dz[i] * p.ls[i]]; const a = i ? i - 1 : p.ouvert ? 0 : p.n - 1, b = i < p.n - 1 ? i + 1 : p.ouvert ? i : 0, u = lieu(p, p.trou[a] ? i : a, e), v = lieu(p, p.trou[b] ? i : b, e), B = p.bosse && Math.abs(e) < p.demi[i] ? 2 * p.bosse[i] * e / p.demi[i] ** 2 : 0;
    let A = [v[0] - u[0], v[1] - u[1], v[2] - u[2]]; if (A[0] * p.dx[i] + A[2] * p.dz[i] < 0.2) A = [p.dx[i], Math.tan(p.pente[i]), p.dz[i]]; // à l'intérieur d'un virage très serré, les bords se croisent
    const c = p.ch ? p.ch[i] : 1, N = unite(croix([-p.dz[i] * c, -(p.dev ? p.dev[i] : 0) - B, p.dx[i] * c], A)); return N[1] > 1 - 1e-9 ? null : N;
  }
  // Un pan de mur sur une route en pente ou penchée. N1, N2 : le dessus de la route à ses deux bouts ; N : entre les deux ; D : vers son autre bout ; S : son côté ; long : sa longueur.
  function pencher(q, N1, N2) {
    if (!N1 && !N2) return q; q.N1 = N1 || HAUT; q.N2 = N2 || HAUT; const N = q.N = unite(melange(q.N1, q.N2, 0.5)), E = [q.x2 - q.x, q.y2 - q.y, q.z2 - q.z], h = fois(E, N);
    q.D = unite(E.map((v, k) => v - h * N[k])); q.S = croix(q.D, N); q.long = fois(E, q.D); return q;
  }
  const devant = (p, i, x, y, z) => { const l = (x - p.x[i]) * p.dx[i] + (z - p.z[i]) * p.dz[i]; return p.looping ? l * p.lc[i] + (y - p.h[i]) * p.ls[i] : l; }; // de combien (x, y, z) est plus loin que le morceau i, le long de la route
  const abscisse = (p, i, x, y, z) => p.looping ? i * p.pas + devant(p, i, x, y, z) : i * p.pas + (x - p.x[i]) * p.dx[i] + (z - p.z[i]) * p.dz[i];
  const enMur = (p, i) => p.ch !== null && (p.ch[i] < 1 || p.looping !== null && p.looping[i] > 0); // une route où une hauteur ne suffit pas : en mur, ou dans un looping
  // Le cap de la route au morceau i, sans ce qui l'aligne sur un looping
  const cap = (p, i) => { if (p.looping) for (const B of p.loopings) { if (p.looping[i] && ((i - B.a + p.n) % p.n) <= (B.b - B.a + p.n) % p.n) { const k = (i - B.a + p.n) % p.n < (B.b - i + p.n) % p.n ? 0 : 1; return Math.atan2(...B.pas[k]); } for (const [j, a] of B.caps || []) if (j === i) return a; } return Math.atan2(p.dx[i], p.dz[i]); };
  // La route d'un looping B, vue dépliée à plat : un couloir droit, puis ce que voit un rayon après la sortie. s : mètres depuis l'entrée ; e : à droite du milieu ; a : angle du rayon vers la droite. q : la route qui porte ce looping ; p : la piste entière
  function couloir(p, q, B, s, e, a) {
    const S = Math.sin(a), C = Math.cos(a), D = q.demi[B.a]; if (Math.abs(e) >= D) return 0; const cote = S > 1e-6 ? (D - e) / S : S < -1e-6 ? (-D - e) / S : Infinity, fin = C > 1e-6 ? Math.max(0, B.long - s) / C : Infinity; if (cote <= fin || fin >= PORTEE) return Math.min(cote, PORTEE);
    const [X, Z] = B.pas[1], w = e + S * fin, x = q.x[B.b] - Z * w, z = q.z[B.b] + X * w; return Math.min(PORTEE, fin + lancer(p, x, z, X * C - Z * S, Z * C + X * S, bord(p, x, z)));
  }

  // Le milieu d'une voiture posée en (x, y, z) est-il entre les poteaux et sous le bandeau de l'arche du morceau c ? L'arche penche avec la route.
  function sousArche(p, c, x, y, z) {
    const d = p.dev ? p.dev[c] : 0, r = p.ch ? p.ch[c] : 1, k = Math.sqrt(r * r + d * d), e = ecart(p, c, x, z), w = y - p.h[c], haut = (p.looping && p.looping[c] ? w * p.lc[c] - ((x - p.x[c]) * p.dx[c] + (z - p.z[c]) * p.dz[c]) * p.ls[c] : (w * r + e * d) / k) + CARROSSERIE / 2;
    return Math.abs(e * r - w * d) / k <= p.demi[c] * k + PORTE.cote && haut >= 0 && haut <= PORTE.haut;
  }
  // La route sous le point (x, z), en partant du morceau i. Entre deux morceaux, c'est exactement la surface dessinée par scene.js : ce qu'on voit est ce sur quoi on roule.
  // Remplit T : i (morceau), y (hauteur), gx et gz (pente), e (écart à droite), plein (faux au-dessus d'un trou ou après un bout), levre (juste après le bord d'un tremplin : à pleine vitesse, les roues avant y restent en ligne, sinon la voiture piquerait du nez à chaque saut).
  const T = { i: 0, y: 0, gx: 0, gz: 0, e: 0, plein: true, levre: false };
  function surface(p, i, x, z) {
    const n = p.n, suite = p.ouvert ? n - 2 : n - 1; let a = i > suite ? suite : i, b = 0, l0 = 0, l1 = 0;
    for (let k = 0, sens = 0; k < 8; k++) {
      b = a + 1 === n ? 0 : a + 1; l0 = (x - p.x[a]) * p.dx[a] + (z - p.z[a]) * p.dz[a]; l1 = (x - p.x[b]) * p.dx[b] + (z - p.z[b]) * p.dz[b];
      if (l0 < 0 && sens <= 0 && (a || !p.ouvert)) { sens = -1; a = a ? a - 1 : n - 1; } else if (l1 > 0 && l0 >= 0 && sens >= 0 && (a < suite || !p.ouvert)) { sens = 1; a = b; } else break;
    }
    return carreau(p, a, b, x, z, l0, l1);
  }
  function carreau(p, a, b, x, z, l0, l1) { // entre les morceaux a et b, à l0 m après a et -l1 m avant b
    const l = l0 - l1 > 0.3 ? l0 - l1 : 0.3, ta = p.trou[a], tb = p.trou[b]; let t = l0 / l, dy = p.h[b] - p.h[a], pente = dy / l;
    T.plein = !ta && !tb && t > -0.01 && t < 1.01; T.levre = !ta && tb && l0 < 1.7; T.i = t < 0.5 ? a : b; if (p.looping && (p.looping[a] || p.looping[b])) T.plein = false; // un looping : voir mur()
    if (ta !== tb) { pente = Math.tan(p.pente[ta ? b : a]); dy = pente * l; } // au bord d'un trou, la route continue tout droit
    const y0 = ta && !tb ? p.h[b] - dy : p.h[a], ea = ecart(p, a, x, z), e = T.e = ea + (ecart(p, b, x, z) - ea) * borne(t, 0, 1), X = p.dx[a] + (p.dx[b] - p.dx[a]) * t, Z = p.dz[a] + (p.dz[b] - p.dz[a]) * t; let d = 0;
    if (p.dev) { const va = p.dev[ta ? b : a], vb = p.dev[tb ? a : b]; d = va + (vb - va) * borne(t, 0, 1); pente -= e * (vb - va) / l; }
    T.y = y0 + dy * t - e * d; T.gx = X * pente + Z * d; T.gz = Z * pente - X * d;
    if (p.bosse) { const f = borne(t, 0, 1), ba = p.bosse[a], db = p.bosse[b] - ba, D = p.demi[a] + (p.demi[b] - p.demi[a]) * f, r = e / D, B = ba + db * f, c = r * r < 1 ? 1 - r * r : 0, k = B < 0 ? c - 1 : c; if (k) { const g = c ? -2 * B * r / D : 0; T.y += B * k; pente = db / l * k; T.gx += X * pente - Z * g; T.gz += Z * pente + X * g; } }
    return T;
  }
  // La même chose quand la route est un mur, où une hauteur ne suffit plus : remplit aussi M, la distance g du point (x, y, z) à la route, son dessus (nx, ny, nz), le point de la route le plus proche et le sens de la route.
  const M = { g: 0, nx: 0, ny: 1, nz: 0, x: 0, y: 0, z: 0, ax: 0, ay: 0, az: 1 };
  const raide = (p, a, b) => p.ch !== null && (p.ch[a] < 1 || p.ch[b] < 1 || p.looping !== null && (p.looping[a] > 0 || p.looping[b] > 0));
  function mur(p, a, b, x, y, z, l0, l1) {
    const l = l0 - l1 > 0.3 ? l0 - l1 : 0.3, t = l0 / l, f = borne(t, 0, 1), ka = p.ch[a], kb = p.ch[b], ax = -p.dz[a] * ka, az = p.dx[a] * ka, ay = -p.dev[a], ux = -p.dz[b] * kb - ax, uz = p.dx[b] * kb - az, uy = -p.dev[b] - ay;
    const X = ax + ux * f, Y = ay + uy * f, Z = az + uz * f, vx = p.x[b] - p.x[a], vy = p.h[b] - p.h[a], vz = p.z[b] - p.z[a], cx = p.x[a] + vx * t, cy = p.h[a] + vy * t, cz = p.z[a] + vz * t, e = ((x - cx) * X + (y - cy) * Y + (z - cz) * Z) / (X * X + Y * Y + Z * Z);
    let sx = vx + e * ux, sy = vy + e * uy, sz = vz + e * uz; const s = 1 / (Math.sqrt(sx * sx + sy * sy + sz * sz) || 1); sx *= s; sy *= s; sz *= s;
    let nx = Y * sz - Z * sy, ny = Z * sx - X * sz, nz = X * sy - Y * sx; const n = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= n; ny *= n; nz *= n;
    M.x = cx + X * e; M.y = cy + Y * e; M.z = cz + Z * e; M.nx = nx; M.ny = ny; M.nz = nz; M.ax = sx; M.ay = sy; M.az = sz; M.g = (x - M.x) * nx + (y - M.y) * ny + (z - M.z) * nz;
    T.i = t < 0.5 ? a : b; T.e = e; T.y = M.y; T.plein = !p.trou[a] && !p.trou[b] && t > -0.01 && t < 1.01; T.levre = false; return M;
  }
  const hauteur = (p, i, x, z) => surface(p, i, x, z).y;
  // Le sol hors de la route, sous la roue (x, y, z) de la voiture v, qui était en (px, py, pz) : l'herbe, ou le plus haut bloc ou toit de tunnel dont elle vient par le dessus. gx, gz : sa pente. SOCLE.dur : ce n'est pas de l'herbe.
  const SOCLE = { y: 0, gx: 0, gz: 0, dur: false };
  function socle(p, v, x, y, z, px, py, pz) {
    SOCLE.y = p.sol; SOCLE.gx = SOCLE.gz = 0; SOCLE.dur = false; const l = p.dessus.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)); if (!l) return SOCLE; const y0 = Math.max(py, y - v.y + py);
    for (const q of l) if (q.toit) { if (y0 >= q.bas - 3 && surToit(q, x, z) && T.y > SOCLE.y && porte(v, x, y, z, px, py, pz)) { SOCLE.y = T.y; SOCLE.gx = T.gx; SOCLE.gz = T.gz; SOCLE.dur = true; } }
      else if (q.haut > SOCLE.y && y0 >= q.haut - MARCHE && x >= q.x && x <= q.x2 && z >= q.z && z <= q.z2) { SOCLE.y = q.haut; SOCLE.gx = SOCLE.gz = 0; SOCLE.dur = !CUBES[q.t].tendre; }
    return SOCLE;
  }
  function surToit(q, x, z) { // le dessus d'un bout de tunnel en (x, z), dans T. Faux s'il n'y est pas
    const { A, B } = q; if ((x - A.x) * A.dx + (z - A.z) * A.dz < 0 || (x - B.x) * B.dx + (z - B.z) * B.dz > 0) return false;
    const X = x - q.mx, Z = z - q.mz, l = X * q.dx + Z * q.dz, e = (Z * q.dx - X * q.dz) / q.ch, g = e < 0 ? 0 : 1, a = Math.abs(e); if (a > q.bord[g]) return false;
    const k = a > q.plat ? q.chute[g] : 0, d = (q.dev + (g ? k : -k)) / q.ch; T.y = q.my + q.pente * l - e * q.dev + q.haut - k * (a - q.plat); T.gx = q.pente * q.dx + d * q.dz; T.gz = q.pente * q.dz - d * q.dx; return true;
  }
  function porte(v, x, y, z, px, py, pz) { // T : la surface sous la roue (x, y, z). La voiture, ou cette roue, était-elle au-dessus ?
    const bas = T.y - MARCHE; return py >= bas + T.gx * (px - x) + T.gz * (pz - z) || y - (v.y - py) >= bas - T.gx * (v.x - px) - T.gz * (v.z - pz);
  }
  // Piliers sous la route en hauteur, sauf là où ils tomberaient sur une autre portion : [x, z, hauteur du haut]
  function piliers(p, de, a) {
    const l = [];
    for (let i = de; i < a; i += 8) for (const s of [-1, 1]) {
      if (p.looping && p.looping[i]) continue; const c = p.ch ? p.ch[i] : 1, mur = c < 0.7; if (mur && s * p.dev[i] < 0) continue; // sous une route en mur, une seule rangée, au bord du bas
      const e = s * (mur ? p.demi[i] + BORDURE : p.demi[i] * 0.72), x = p.x[i] - p.dz[i] * e * c, z = p.z[i] + p.dx[i] * e * c, y = p.h[i] - (p.dev ? e * p.dev[i] : 0) - (mur ? 0.2 : 1.5); if (y - p.sol < 0.6 || p.trou[i]) continue;
      let libre = true; for (let j = 0; j < p.n && libre; j++) if (p.h[j] < p.h[i] - 3 && Math.hypot(p.x[j] - x, p.z[j] - z) < p.demi[j] + 3) libre = false;
      if (libre) l.push([x, z, y]);
    }
    return l;
  }

  /* ---------- Cerveau : réseau de neurones, tanh partout ---------- */
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());
  const nbPoids = t => { let s = 0; for (let i = 1; i < t.length; i++) s += (t[i - 1] + 1) * t[i]; return s; };
  function anglesVue(nb) { // répartis de -90 à +90 degrés, plus serrés vers l'avant
    return Array.from({ length: nb }, (_, i) => { const u = nb > 1 ? 2 * i / (nb - 1) - 1 : 0; return Math.sign(u) * Math.pow(Math.abs(u), 1.3) * Math.PI / 2; });
  }
  // sauts : cinq entrées de plus, le cap et la distance du point où couper (voir etapes), puis ce qu'elle sent en l'air : qu'elle vole, sa rotation et son inclinaison.
  function cerveauNeuf(rayons, neurones, r = Math.random, sauts = false) {
    const t = [rayons + (sauts ? 12 : 7), neurones, neurones, 2], w = new Float32Array(nbPoids(t));
    // Poids au hasard, plus petits quand un neurone a beaucoup d'entrées : elle démarre hésitante, pas bloquée à fond.
    for (let l = 1, k = 0; l < t.length; l++) for (let j = t[l] * (t[l - 1] + 1); j--;) w[k++] = gauss(r) * 1.5 / Math.sqrt(t[l - 1]);
    return { rayons, angles: anglesVue(rayons), t, w };
  }
  // Une IA d'avant ces entrées les reçoit avec un poids nul : elle décide pareil, puis l'évolution s'en sert.
  function ouvrirHerbe(c) {
    const a = c.t[0], b = c.rayons + 12, m = c.t[1]; if (a === b) return c;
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
  // Les cerveaux dans l'ordre où les prendre comme modèles, quand il faut une conduite sûre : la note de chaque voiture plus la note moyenne de sa famille, les enfants du même modèle. Une voiture passée par chance au ras d'un obstacle a des enfants qui le percutent : elle recule.
  function familles(notes) { // notes : [note, cerveau]
    const F = new Map(), l = notes.map(([n, c]) => { const q = F.get(c.pere) || [0, 0]; F.set(c.pere, q); n = Math.max(-1e9, n); q[0] += n; q[1]++; return [n, q, c]; });
    return l.map(([n, q, c]) => [n + q[0] / q[1], c]).sort((a, b) => b[0] - a[0]).map(q => q[1]);
  }
  function evoluer(classes, taille, mutation, r = Math.random, modeles = classes) { // classes : cerveaux du meilleur au moins bon ; modeles : ceux qui ont des enfants, dans l'ordre. pere : le numéro du modèle, pour familles()
    const elites = Math.min(classes.length, Math.max(2, Math.round(taille * 0.02)));
    const parents = modeles.slice(0, Math.max(4, Math.round(classes.length * 0.12))).map((c, pere) => ({ ...c, pere }));
    const suite = classes.slice(0, elites).map(c => ({ ...c, pere: modeles.indexOf(c) }));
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
  // Le morceau de route auquel appartient une zone. Quand la route passe plusieurs fois à cet endroit, c'est l'étage de hauteur y ; sans y (zones d'avant), le plus proche vu du ciel.
  function morceau(p, q) {
    const d = i => p.ouvert && (i < 0 || i >= p.n) ? Infinity : (p.x[(i + p.n) % p.n] - q.x) ** 2 + (p.z[(i + p.n) % p.n] - q.z) ** 2; let m = 0, dm = Infinity, e = -1, de = Infinity;
    for (let i = 0; i < p.n; i++) {
      const c = d(i); if (c < dm) { dm = c; m = i; }
      if (q.y === undefined || c > (p.demi[i] + q.r) ** 2 || c > d(i - 1) || c >= d(i + 1)) continue; // un passage de la route : là où elle est au plus près
      const f = c + 100 * (p.h[i] - q.y) ** 2; if (f < de) { de = f; e = i; }
    }
    return e < 0 ? m : e;
  }
  // Zones de points : [{ x, z, y, r, p }], y hauteur de la route peinte, p positif récompense, p négatif punit. Rend, pour chaque morceau de piste, les zones à regarder.
  function rangerZones(p, zones) {
    const parts = Array.from({ length: p.n }, () => null);
    zones.forEach((q, k) => { const m = morceau(p, q);
      for (let j = -Math.ceil((q.r + 8) / p.pas), f = -j; j <= f; j++) { const i = (m + j + p.n * 9) % p.n; (parts[i] ||= []).includes(k) || parts[i].push(k); } });
    return parts;
  }

  // Un obstacle qui bouge, à l'instant t : un bras qui tourne sur son milieu, ou un mur qui va et vient dans sa longueur. Ne dépend que de t : la même course se rejoue à l'identique.
  function placerMobile(q, t) {
    const w = q.angle + (q.tour ? q.va * t : 0), d = q.tour ? 0 : q.amp * Math.sin(q.va * t), X = Math.sin(w), Z = Math.cos(w), a = d - q.l / 2, b = d + q.l / 2;
    if (q.N) { // dans le plan de la route
      const s = w - q.angle + q.t, C = Math.cos(s), I = Math.sin(s), D = q.D = [0, 1, 2].map(k => q.U[k] * C + q.V[k] * I); q.S = croix(D, q.N); q.long = q.l; q.x = q.cx + D[0] * a; q.y = q.y0 + D[1] * a; q.z = q.cz + D[2] * a; q.x2 = q.cx + D[0] * b; q.y2 = q.y0 + D[1] * b; q.z2 = q.cz + D[2] * b;
      if (q.dpx !== undefined) { q.px = q.cx + q.dpx + X * a; q.pz = q.cz + q.dpz + Z * a; q.px2 = q.cx + q.dpx + X * b; q.pz2 = q.cz + q.dpz + Z * b; } return q; // sur la route dépliée
    }
    q.x = q.cx + X * a; q.z = q.cz + Z * a; q.y = q.y2 = q.y0; q.x2 = q.cx + X * b; q.z2 = q.cz + Z * b; return q;
  }
  // options : { duree, tours, course, repeche, piloter, zones, choc }. choc : le premier choc élimine la voiture. tours, hors course : la voiture s'arrête une fois ses tours finis. Départ et arrivée séparés : toujours un seul passage, l'arrivée est la fin
  class Monde {
    constructor(piste, auto, cerveaux, options = {}) {
      Object.assign(this, { piste, auto, o: piste.ouvert ? { ...options, tours: 1 } : options, t: 0, tic: 0, fini: false });
      this.entree = new Float64Array(64); this.R = { s: 0, c: 1, fx: 0, fy: 0, fz: 1, rx: -1, ry: 0, rz: 0, dx: 0, dy: 0, dz: 1, ey: 0 }; this.L = new Float64Array(40); const D = piste.depart;
      const Z = this.zones = options.zones && options.zones.length ? options.zones : null; if (Z) this.parts = rangerZones(piste, Z);
      this.voitures = cerveaux.map((c, i) => { // toutes au même endroit, au milieu de la route, à l'entraînement comme en course
        const [x, y, z] = lieu(piste, D, 0), a = Math.atan2(piste.dx[D], piste.dz[D]);
        const v = { y, py: y, ux: 0, uy: 0, uz: 0, nx: 0, ny: 1, nz: 0, pnx: 0, pny: 1, pnz: 0, wx: 0, wy: 0, wz: 0, Nx: 0, Ny: 1, Nz: 0, fx: 0, fy: 0, fz: 1, pfx: 0, pfy: 0, pfz: 1, fa: NaN, appui: 1, annexe: null, iAnnexe: 0, roues: 4, mou: 0, sol: new Float64Array(16), vol: false, herbe: false, etape: 0, tVol: 0, plusLongVol: 0, raccourcis: 0, coupe: 0, passage: { idx: D, dist: 0, v: 0 }, turbo: 0, fort: false, effets: new Float64Array(7), agit: 0, versX: 0, versY: NaN, versZ: 0, glisse: 0, charge: 0, large: 0, id: i, cerveau: c, humain: c.humain, x, z, a, px: x, pz: z, pa: a, v: 0, volant: 0, gaz: 0, vVolant: 0, vGaz: 0,
          idx: D, dist: 0, tours: 0, tTour: 0, meilleurTour: 0, sorti: false, mort: 0, arrivee: 0, vMax: 0, sommeEcart: 0, repere: 0, tRepere: 0, bloque: 0, sorties: 0, coups: 0, chocs: 0, tChoc: -1, percute: false, ptsZones: 0, zPlus: 0, zMoins: 0, vues: Z ? new Int32Array(Z.length).fill(-1) : null }; this.asseoir(v); return v;
      });
      this.vivantes = this.voitures.length; this.mobiles = [piste, ...(piste.annexes || [])].flatMap(q => q.mobiles || []).map(q => placerMobile({ ...q }, 0)); if (!this.mobiles.length) this.mobiles = null;
    }
    deplier(v) { // sur un mur, une voiture voit la route comme si elle était dépliée à plat : sa place et son cap sur cette route à plat, ou null
      const q = v.herbe ? v.annexe : this.piste, k = v.herbe ? v.iAnnexe : v.idx; if (!q || !q.ch || q.ch[k] === 1 || v.vol) return null;
      const e = lateral(q, k, v.x, v.y, v.z), l = (v.x - q.x[k]) * q.dx[k] + (v.z - q.z[k]) * q.dz[k], R = this.repere(v), c = q.ch[k], d = q.dev[k], D = this.D ||= { x: 0, z: 0, a: 0 }; D.x = q.x[k] + q.dx[k] * l - q.dz[k] * e; D.z = q.z[k] + q.dz[k] * l + q.dx[k] * e;
      D.a = Math.atan2(q.dx[k], q.dz[k]) - Math.atan2((R.fz * q.dx[k] - R.fx * q.dz[k]) * c - R.fy * d, (R.fx * q.dx[k] + R.fz * q.dz[k]) * Math.sqrt(c * c + d * d)); return D;
    }
    regarder(v, sortie) {
      const p = this.piste, an = v.cerveau.angles, n = an.length, q0 = v.herbe ? v.annexe : p, D = p.ch3 ? this.deplier(v) : null, X = D ? D.x : v.x, Z = D ? D.z : v.z, a = D ? D.a : v.a;
      const e0 = bord(p, X, Z), S = Math.sin(a), C = Math.cos(a);
      const d = an.dir || (an.dir = an.map(b => [Math.sin(b), Math.cos(b)])); // calculé une fois par jeu de rayons
      for (let i = 0; i < n; i++) { const b = d[i]; sortie[i] = lancer(p, X, Z, S * b[1] - C * b[0], C * b[1] + S * b[0], e0) / PORTEE; }
      if (this.mobiles) this.voirMobiles(v, X, Z, S, C, d, sortie); if (q0 && q0.looping && !v.vol) this.voirLoopings(v, q0, an, d, S, C, sortie);
      sortie[n] = v.v / 60; sortie[n + 1] = v.volant; sortie[n + 2] = v.gaz;
      const w = v.herbe && v.annexe && v.annexe.suit; if (w) { const r = v.annexe, s = w[1] > w[0] ? 1 : -1; for (let i = 0; i < 4; i++) { const j = v.iAnnexe + s * Math.round(DEVANT[i] / r.pas); sortie[n + 3 + i] = j >= r.depart && j <= r.arrivee ? r.courbe[j] * 20 * s : 0; } } // sur la 2e route d'un séparateur, elle sent ses virages à elle
      else for (let i = 0; i < 4; i++) { const j = v.idx + Math.round(DEVANT[i] / p.pas); sortie[n + 3 + i] = p.courbe[p.ouvert && j >= p.n ? p.n - 1 : j % p.n] * 20; }
      sortie[n + 7] = sortie[n + 8] = sortie[n + 9] = sortie[n + 10] = sortie[n + 11] = 0;
      if (v.vol) { sortie[n + 9] = 1; sortie[n + 10] = borne(v.vrille * this.repere(v).ry / 3, -1, 1); sortie[n + 11] = v.ny; } // en l'air : sa rotation la redresse (positif) ou la renverse (négatif) ; 1 à plat, 0 sur le côté, -1 sur le toit
      const s = p.etapes[v.etape];
      if (p.sauts && s.coupe && !w && (v.herbe || (v.idx - s.de + p.n) % p.n < s.avance || s.lien && (v.idx - s.de + p.n) % p.n > s.long)) { // seulement tant que couper sert à quelque chose
        const ex = p.x[s.entree] - v.x, ez = p.z[s.entree] - v.z, q = v.a - Math.atan2(ex, ez);
        sortie[n + 7] = borne(Math.atan2(Math.sin(q), Math.cos(q)), -1, 1); sortie[n + 8] = Math.min(1, Math.hypot(ex, ez) / 200);
      }
      return sortie;
    }
    voirLoopings(v, q, an, d, S, C, sortie) { // de l'entrée d'un looping à sa sortie, les rayons suivent la route comme si elle était dépliée à plat
      const p = this.piste, i = v.herbe ? v.iAnnexe : v.idx; for (const B of q.loopings) {
        const k = (i - B.a + q.n) % q.n, long = (B.b - B.a + q.n) % q.n; if (k > 0 && k < long) {
          const R = this.repere(v), a = Math.atan2(R.fz * B.ex - R.fx * B.ez, (R.fx * B.ex + R.fz * B.ez) * q.lc[i] + R.fy * q.ls[i]) - B.travers, s = k * q.pas + devant(q, i, v.x, v.y, v.z), e = ecart(q, i, v.x, v.z); for (let j = 0; j < an.length; j++) sortie[j] = couloir(p, q, B, s, e, a + an[j]) / PORTEE; return;
        }
        if (k && (q.n - k) * q.pas > PORTEE) continue; const [X, Z] = B.pas[0], x = q.x[B.a] - v.x, z = q.z[B.a] - v.z, l = x * X + z * Z; // il est devant elle : un rayon qui passe son entrée continue dedans
        for (let j = 0; j < an.length; j++) { const s = S * d[j][1] - C * d[j][0], c = C * d[j][1] + S * d[j][0], w = s * X + c * Z, t = l / w, e = w > 1e-3 && t > -2 ? (c * t - z) * X - (s * t - x) * Z : Infinity; if (Math.abs(e) < q.demi[B.a] && sortie[j] * PORTEE >= t - 1) sortie[j] = Math.min(1, (Math.max(0, t) + couloir(p, q, B, 0, e, Math.atan2(c * X - s * Z, w))) / PORTEE); }
      }
    }
    voirMobiles(v, X, Z, S, C, d, sortie) { // les rayons s'arrêtent aussi sur les obstacles qui bougent, là où ils sont maintenant
      for (const q of this.mobiles) {
        const qx = q.px ?? q.x, qz = q.pz ?? q.z, ax = qx - X, az = qz - Z, ex = (q.px2 ?? q.x2) - qx, ez = (q.pz2 ?? q.z2) - qz; if ((q.cx - X) ** 2 + (q.cz - Z) ** 2 > (PORTEE + q.l + q.amp) ** 2 || Math.abs(q.N ? (v.x - q.cx) * q.N[0] + (v.y - q.y0) * q.N[1] + (v.z - q.cz) * q.N[2] : v.y - q.y0) > 6) continue;
        for (let i = 0; i < d.length; i++) { const s = S * d[i][1] - C * d[i][0], c = C * d[i][1] + S * d[i][0], den = s * ez - c * ex; if (Math.abs(den) < 1e-6) continue; const l = (ax * ez - az * ex) / den, u = (ax * c - az * s) / den; if (l > 0 && u >= -0.03 && u <= 1.03) sortie[i] = Math.min(sortie[i], Math.max(0, l - MUR.epais / 2) / PORTEE); }
      }
    }
    pas(clavier) {
      const { piste: p, auto: A, o } = this, decide = this.tic % 2 === 0, Z = this.parts;
      this.t += DT; this.tic++; if (this.mobiles) for (const q of this.mobiles) placerMobile(q, this.t);
      for (const v of this.voitures) {
        v.px = v.x; v.pz = v.z; v.pa = v.a; v.py = v.y; v.pnx = v.nx; v.pny = v.ny; v.pnz = v.nz; v.pfx = v.fx; v.pfy = v.fy; v.pfz = v.fz;
        if (v.mort) { this.piste = p.sauts ? p : p.epaves; if (this.piste && o.epaves !== false && this.t - v.mort < EPAVE) this.epave(v); this.piste = p; continue; }
        if (v.bloque > 0) { v.bloque -= DT; v.tTour += DT; continue; }
        if (v.humain) { v.vVolant = clavier ? clavier[0] : 0; v.vGaz = clavier ? clavier[1] : 0; }
        else if (decide && (!v.vol || v.cerveau.t[0] > v.cerveau.rayons + 9)) { // en l'air, elle choisit seulement de freiner, ou non : le volant reste comme au décollage, et un frein enfoncé le reste (la rotation est déjà arrêtée). Une IA gardée d'avant n'y sent rien et n'y décide rien
          const e = this.regarder(v, this.entree), s = penser(v.cerveau, e), tenu = v.vVolant, pedale = v.vGaz;
          v.vVolant = s[0]; v.vGaz = s[1];
          if (o.piloter) {
            const n = v.cerveau.angles.length, d = { volant: s[0], gaz: s[1] };
            const r = o.piloter({ rayons: Array.from(e.subarray(0, n), q => q * PORTEE), vitesse: v.v * 3.6, virages: Array.from(e.subarray(n + 3, n + 7), q => q / 20), ecart: lateral(p, v.idx, v.x, v.y, v.z), distance: v.dist, enLAir: v.vol, rotation: v.vol ? v.vrille * 180 / Math.PI : 0, inclinaison: Math.acos(borne(v.ny, -1, 1)) * 180 / Math.PI }, d) || d;
            v.vVolant = +r.volant || 0; v.vGaz = +r.gaz || 0;
          }
          if (v.vol) { v.vVolant = tenu; v.vGaz = Math.min(pedale, v.vGaz); }
        }
        if (v.cerveau.touches) { v.vVolant = touche(v.vVolant); v.vGaz = touche(v.vGaz); }
        // Conduite
        const dv = borne(borne(v.vVolant, -1, 1) - v.volant, -A.volant * DT, A.volant * DT); v.volant += dv; v.coups += dv < 0 ? -dv : dv;
        v.gaz = borne(v.vGaz, -1, 1);
        const avant = abscisse(p, v.idx, v.x, v.y, v.z);
        if (v.agit > 0) { v.agit -= DT; for (let k = 0; k < 7; k++) v.effets[k] = Math.max(0, v.effets[k] - DT); }
        if (!v.vol) this.conduire(v);
        this.bouger(v);
        let mi = v.idx, md = Infinity;
        for (let k = -5, i = v.idx < 5 ? v.idx - 5 + p.n : v.idx - 5; k <= 5; k++, i = i + 1 === p.n ? 0 : i + 1) { if (p.ouvert && (v.idx + k < 0 || v.idx + k >= p.n)) continue; const ex = v.x - p.x[i], ez = v.z - p.z[i], d = ex * ex + ez * ez + (p.looping ? (v.y - p.h[i]) ** 2 : 0); if (d < md) { md = d; mi = i; } }
        if (p.sauts && (v.herbe || !v.vol)) { mi = v.idx; const r = v.herbe && v.annexe; if (r && r.suit) mi = (Math.round(r.suit[0] + (r.suit[1] - r.suit[0]) * borne((v.iAnnexe - r.depart) / (r.arrivee - r.depart), 0, 1)) + p.n) % p.n; } // sur la 2e route d'un séparateur : l'endroit qui lui correspond sur la première. Sinon, // dans l'herbe, elle garde le morceau de route qu'elle a quitté ; sur la route, ses roues le donnent
        v.idx = mi;
        let g = abscisse(p, mi, v.x, v.y, v.z) - avant;
        if (g > p.L / 2) g -= p.L; else if (g < -p.L / 2) g += p.L;
        if (!p.sauts) v.dist += g; v.tTour += DT; v.vMax = Math.max(v.vMax, v.v);
        const cote = lateral(p, mi, v.x, v.y, v.z), e = Math.abs(cote), demi = p.demi[mi]; if (!v.vol) v.sommeEcart += (v.herbe ? Math.min(e, demi) : e) * DT;
        let perdue = (p.sauts ? this.voler(v, mi, e) : e > demi || this.surLeToit(v)) || !!p.pres && this.heurter(v, mi, p);
        const apart = v.herbe && !v.vol ? v.annexe : null, k = v.iAnnexe; if (apart) { if (apart.pres && this.heurter(v, k, apart)) perdue = true; if (apart.turbos && apart.turbos[k]) this.plaques(v, apart, k, lateral(apart, k, v.x, v.y, v.z)); } // sur une route à part
        if (p.turbos && p.turbos[mi] && !v.vol && !v.herbe) this.plaques(v, p, mi, cote);
        const pres = Z && Z[mi]; if (pres && e <= demi && !v.vol && !v.herbe) for (const k of pres) { // chaque zone compte une fois par tour
          const q = this.zones[k], ex = v.x - q.x, ez = v.z - q.z; if (v.vues[k] === v.tours || ex * ex + ez * ez > q.r * q.r) continue;
          v.vues[k] = v.tours; v.ptsZones += q.p; if (q.p > 0) v.zPlus++; else v.zMoins++;
        }
        // L'arche est passée entre deux calculs (20 ms) : l'instant exact vient de la distance déjà faite après elle. Passer au-dessus, c'est la manquer.
        let ratee = -1; if (!p.sauts) {
          const c = p.etapes[v.etape].vers, fin = v.etape === p.etapes.length - 1, vise = v.tours * p.L + (fin ? p.L : (c - p.depart + p.n) % p.n * p.pas);
          if (v.dist >= vise) {
            const f = g > 0 ? Math.min(1, (v.dist - vise) / g) : 0;
            if (!this.passeDessous(v, c, f)) { perdue = true; ratee = c; }
            else { v.etape = fin ? 0 : v.etape + 1; if (fin) { this.boucler(v, f * DT); if (p.ouvert) perdue = false; } }
          }
        }
        if (perdue) {
          v.sorties++;
          if (o.repeche && p.sauts) this.repecher(v);
          else if (o.repeche) { // en course : remise au milieu de la piste, 20 m avant l'arche si elle l'a manquée, 1,5 s de pénalité
            const b = ratee < 0 ? mi : ratee - Math.round(20 / p.pas), i = this.libre(p.ouvert ? Math.max(p.depart, b) : (b + p.n) % p.n); let d = i * p.pas - abscisse(p, mi, v.x, v.y, v.z); if (!p.ouvert) d -= Math.round(d / p.L) * p.L; v.dist += d; // la distance suit la voiture : sinon l'arrivée se déplacerait
            v.idx = i; v.x = v.px = p.x[i]; v.z = v.pz = p.z[i]; v.a = v.pa = Math.atan2(p.dx[i], p.dz[i]); v.v = v.volant = v.glisse = 0; this.asseoir(v); v.bloque = 1.5;
          } else { this.eliminer(v, true); if (ratee >= 0) v.dist -= g; }
        } else if (v.percute && !v.arrivee) this.eliminer(v, false);
        else if (v.humain && Math.abs(v.v) > 1) { v.tRepere = this.t; v.repere = v.dist; } // la personne roule, où elle veut et dans n'importe quel sens : elle n'est pas bloquée
        else if (this.t - v.tRepere > (v.herbe && (v.annexe || p.etapes[v.etape].entree >= 0) || (v.humain && p.sauts) ? 10 : 4)) { // presque à l'arrêt depuis 4 s, ou n'avance plus vers le checkpoint
          if (o.repeche && p.sauts && v.dist - v.repere < 6) this.repecher(v);
          if (!o.repeche && v.dist - v.repere < 6) this.eliminer(v, false);
          v.repere = v.dist; v.tRepere = this.t;
        }
      }
      this.fini = this.t >= o.duree || !this.vivantes || (!!o.tours && this.voitures.every(v => v.arrivee || v.mort));
    }
    plaques(v, p, mi, cote) { // les plaques de la route p, au morceau mi
      for (const q of p.turbos[mi]) { if (q.raide) { this.surPlaque(v, q, mi, cote, p); continue; } const x = v.x - q.x, z = v.z - q.z; if (Math.abs(x * q.dx + z * q.dz) <= q.long && Math.abs(z * q.dx - x * q.dz) <= q.l && this.declencher(v, q, Math.sin(v.a) * q.dx + Math.cos(v.a) * q.dz)) { v.versY = NaN; v.versX = q.tourne ? q.dx : 0; v.versZ = q.tourne ? q.dz : 0; } }
    }
    declencher(v, q, sens) { // la voiture passe sur une plaque. Vrai si c'est un turbo
      const P = PLAQUES[q.t]; if (P.duree) { const k = P.effet || (sens < 0 ? 1 : 0); if (!P.effet) v.effets[1 - k] = 0; v.effets[k] = P.duree; v.agit = Math.max(v.agit, P.duree); return false; }
      if (q.t === 'reinit') { v.effets.fill(0); v.agit = 0; return false; } v.fort = q.t === 'super'; v.turbo = (v.fort ? SUPER : TURBO).duree; return true;
    }
    surPlaque(v, q, i, e, p) { // un turbo sur un mur : tout se compte le long de la route
      const k = Math.sqrt(p.ch[q.i] ** 2 + p.dev[q.i] ** 2); let l = i - q.i; if (l > p.n / 2) l -= p.n; else if (l < -p.n / 2) l += p.n;
      l = l * p.pas + abscisse(p, i, v.x, v.y, v.z) - i * p.pas; const w = (e - q.e) * k, C = Math.cos(q.a), N = Math.sin(q.a); if (Math.abs(l * C + w * N) > q.long || Math.abs(w * C - l * N) > q.l) return;
      if (!this.declencher(v, q, (v.fx * p.dx[q.i] + v.fz * p.dz[q.i]) * C)) return; v.versX = v.versZ = 0; v.versY = NaN; if (!q.tourne) return;
      const c = p.ch[q.i] / k, d = p.dev[q.i] / k; v.versX = p.dx[q.i] * C - p.dz[q.i] * c * N; v.versY = -d * N; v.versZ = p.dz[q.i] * C + p.dx[q.i] * c * N;
    }
    // Le volant demande `tourne` rad/s, les pneus tiennent `gauche` et `droite` au plus. v.glisse : angle entre là où elle va et son nez ; v.charge : depuis combien de temps elle freine fort en tournant.
    tourner(v, tourne, gauche, droite, prise, route) {
      const max = v.large = Math.max(GLISSE.angle * this.auto.derapage, v.large - GLISSE.retour * DT), tenu = borne(tourne, -gauche, droite), g = v.glisse; // v.large : de travers en quittant la glace, elle se redresse peu à peu
      v.charge = max && route && v.gaz < -0.7 && Math.abs(v.volant) > 0.5 && v.v > GLISSE.depart ? v.charge + DT : 0;
      const part = v.charge > GLISSE.delai ? GLISSE.vers * v.volant * Math.min(1, (v.v - GLISSE.depart) / (GLISSE.plein - GLISSE.depart)) * DT : 0;
      if (!part && !g) { v.a -= tenu * DT; return; }
      const n = g + part, r = (route && v.volant * n > 0 && v.v > GLISSE.fin ? GLISSE.tenu : GLISSE.retour) * DT;
      v.glisse = borne(n - borne(n, -r, r), -max, max);
      v.a -= tenu * (1 + GLISSE.serre * Math.min(1, Math.abs(g) / GLISSE.angle)) * DT + v.glisse - g;
      const perd = prise * Math.sin(Math.abs(g)) * DT; v.v = v.v < 0 ? Math.min(0, v.v + perd) : Math.max(0, v.v - perd);
    }
    // Sur la glace : le nez et la direction suivie tournent chacun de leur côté. pente : ce que la pente la tire vers sa droite ; pousse : les gaz, le long du nez.
    patiner(v, tourne, prise, pente, pousse) {
      const g = v.glisse, s = Math.sin(g), c = Math.cos(g), tient = prise * borne(g / GLACE.plein, -1, 1), vise = borne(tourne, -GLACE.lacet, GLACE.lacet);
      const nez = vise * (vise * g > 0 ? borne((GLACE.angle - Math.abs(g)) / 0.3, 0, 1) : 1) - g * GLACE.redresse * (1 - Math.abs(v.volant)), route = (tient * c + pente + pousse * s) / Math.max(v.v, 5);
      v.v = Math.max(0, v.v - (tient * s + pousse * (1 - c)) * DT); v.glisse = borne(g + (nez - route) * DT, -GLACE.angle, GLACE.angle); v.a -= route * DT + v.glisse - g; v.charge = 0; v.large = Math.abs(v.glisse);
    }
    passeDessous(v, c, f) { // sans les sauts : au sol, elle est toujours entre les poteaux ; en vol, sa hauteur au-dessus de la route décide. f : la part du calcul faite après l'arche
      if (!v.vol) return true; const p = this.piste, x = v.x - (v.x - v.px) * f, y = v.y - (v.y - v.py) * f, z = v.z - (v.z - v.pz) * f;
      return sousArche(p, c, x, p.looping && p.looping[c] ? y : y - devant(p, c, x, y, z) * Math.tan(p.pente[c]), z);
    }
    boucler(v, apres) { // apres : temps écoulé depuis la ligne
      v.tours++; const tour = v.tTour - apres;
      v.dernierTour = tour; v.tTour = apres; if (!v.meilleurTour || tour < v.meilleurTour) { v.meilleurTour = tour; v.numeroMeilleur = v.tours; }
      if (this.o.tours && v.tours >= this.o.tours && !v.arrivee) v.arrivee = this.t - apres;
      if (v.arrivee && (this.piste.ouvert || !this.o.course)) { v.bloque = Infinity; }
    }
    heurter(v, i, p) { // un bloc de 2 m de haut : on peut sauter par-dessus
      const l = p.pres[i]; if (l) for (const b of l) { const x = v.x - b.x, y = v.y - b.y, z = v.z - b.z, w = b.N ? x * b.N[0] + y * b.N[1] + z * b.N[2] : y; if ((b.N ? x * x + y * y + z * z - w * w : x * x + z * z) < (b.r + 0.9) ** 2 && (!p.sauts || w < 2 && w > -3)) { this.choquer(v, Infinity); return true; } }
      return false;
    }
    libre(i) { // premier morceau de route sans bloc en son milieu, à partir de i, et après le looping s'il en fait partie
      const p = this.piste, l = p.pres; while (p.looping && p.looping[i]) i = (i + 1) % p.n; if (l) for (let k = 0; k < 60 && l[i] && l[i].some(b => (p.x[i] - b.x) ** 2 + (p.z[i] - b.z) ** 2 < (b.r + 2) ** 2); k++) i = p.ouvert ? Math.min(p.n - 1, i + 1) : (i + 1) % p.n;
      return i;
    }
    repecher(v) { // comme dans Trackmania : retour au dernier checkpoint, avec la vitesse qu'elle y avait
      const p = this.piste, q = v.passage, i = this.libre(q.idx);
      Object.assign(v, { x: p.x[i], px: p.x[i], z: p.z[i], pz: p.z[i], y: lieu(p, i, 0)[1], py: lieu(p, i, 0)[1], vol: false, herbe: false, idx: i, dist: q.dist, v: q.v, volant: 0, glisse: 0, bloque: 1.5, repere: q.dist, tRepere: this.t });
      v.a = v.pa = Math.atan2(p.dx[i], p.dz[i]); this.asseoir(v);
    }
    // Circuit avec sauts et raccourcis : hauteur, vol, herbe et checkpoints. Rend true si la voiture est perdue : trop loin du circuit, ou dans l'herbe sans aucun moyen de remonter. La personne, elle, y va librement, sauf si tomber élimine.
    voler(v, i, e) {
      const p = this.piste; let s = p.etapes[v.etape];
      // Checkpoint : une porte, à passer dans l'ordre mais dans n'importe quel sens, d'où qu'on vienne
      const c = s.vers, s0 = devant(p, c, v.px, v.py, v.pz), s1 = devant(p, c, v.x, v.y, v.z);
      const f = s0 / (s0 - s1); // où elle coupe le plan de l'arche, entre deux calculs
      if ((s0 < 0) !== (s1 < 0) && sousArche(p, c, v.px + (v.x - v.px) * f, v.py + (v.y - v.py) * f, v.pz + (v.z - v.pz) * f) && (v.vol || v.herbe || Math.abs((v.idx - c + p.n * 1.5) % p.n - p.n / 2) < 8)) {
        this.rejoindre(v, c); v.etape = (v.etape + 1) % p.etapes.length; s = p.etapes[v.etape];
        if (!v.etape) this.boucler(v, Math.abs(s1 / (s1 - s0)) * DT);
        v.dist = v.tours * p.L + (s.de - p.depart) * p.pas; v.passage = { idx: c, dist: v.dist, v: Math.abs(v.v) };
        if (p.ouvert && v.arrivee) return false; // arrivée : sans checkpoint, l'étape est tout le circuit et serait comptée une deuxième fois
      }
      // Avancée dans l'étape, qui ne recule jamais : le long de la route, ou en ligne droite vers l'entrée quand elle est dans l'herbe, ou encore sur la route d'avant (une boucle n'a pas de bout)
      const q = (v.idx - s.de + p.n) % p.n; let d = 0;
      if (v.herbe && v.annexe && v.annexe.suit) d = q <= s.long ? q * p.pas : 0;
      else if (v.herbe || s.lien && q > s.long) { if (s.coupe) d = s.avance * p.pas * (1 - Math.hypot(v.x - p.x[s.entree], v.z - p.z[s.entree]) / Math.max(1, s.trajet)); }
      else if (q <= s.long && e <= p.demi[v.idx] + 3) d = Math.min(s.long * p.pas, q * p.pas + abscisse(p, v.idx, v.x, v.y, v.z) - v.idx * p.pas);
      v.dist = Math.max(v.dist, v.tours * p.L + (s.de - p.depart) * p.pas + d);
      const b = p.bornes; return v.herbe && !v.annexe && s.entree < 0 && (!v.humain || p.strict) && !this.auToit(v) || this.surLeToit(v) || v.x < b[0] - 120 || v.z < b[1] - 120 || v.x > b[2] + 120 || v.z > b[3] + 120;
    }
    auToit(v) { // posée sur un tunnel : elle y reste, et n'est perdue qu'en touchant l'herbe
      const l = !v.mou && this.piste.dessus && this.piste.dessus.get(Math.floor(v.x / 8) * 4096 + Math.floor(v.z / 8)); return !!l && l.some(q => q.toit && v.y > q.bas - 1);
    }
    epave(v) { // une voiture éliminée freine, tombe et rebondit sur ce qu'elle rencontre. Rien ne compte plus dans son bilan
      const { chocs, tChoc, percute, raccourcis, coupe, plusLongVol } = v, S = v.sol; v.volant = 0; v.gaz = v.vol || Math.abs(v.v) < 1 ? 0 : -Math.sign(v.v);
      if (!v.vol) this.conduire(v); this.bouger(v); let fond = 0, n = 0;
      for (let k = 0; k < 16; k += 4) { const h = v.nx * S[k + 1] + v.ny * S[k + 2] + v.nz * S[k + 3], d = S[k] + CARROSSERIE * h; if (h < 0 && -d > fond) { fond = -d; n = k; } } // son propre toit touche le sol : elle se couche dessus
      if (fond) { const X = S[n + 1], Y = S[n + 2], Z = S[n + 3], d = v.ux * X + v.uy * Y + v.uz * Z, j = d < 0 ? 1.3 * d : 0, f = 1 - 3 * DT; v.x += X * fond; v.y += Y * fond; v.z += Z * fond; v.ux = (v.ux - j * X) * f; v.uy -= j * Y; v.uz = (v.uz - j * Z) * f; const b = 20 * DT; v.wx = v.wx * 0.8 + (Y * v.nz - Z * v.ny) * b; v.wy = v.wy * 0.8 + (Z * v.nx - X * v.nz) * b; v.wz = v.wz * 0.8 + (X * v.ny - Y * v.nx) * b; if (v.vrille) v.vrille = v.vrille * 0.8 + 1e-9; }
      Object.assign(v, { chocs, tChoc, percute, raccourcis, coupe, plusLongVol });
    }
    surLeToit(v) { // le toit, ou une roue retournée, touche le sol
      if (v.roues) return v.nx * v.Nx + v.ny * v.Ny + v.nz * v.Nz < -0.2;
      const S = v.sol; for (let k = 0; k < 16; k += 4) { const h = v.nx * S[k + 1] + v.ny * S[k + 2] + v.nz * S[k + 3]; if (h < -0.2 && S[k] + CARROSSERIE * h < 0) return true; } return false;
    }
    /* Le moteur physique. La voiture est un solide posé sur 4 roues : (x, y, z) est le point du sol sous son milieu, n le haut de la caisse, u sa vitesse, w sa rotation, N la pente du sol sous ses roues.
       Au sol, la conduite (gaz, volant, dérapage) agit dans le plan de la route ; les ressorts, la gravité et les chocs font le reste. En l'air, elle ne fait que tomber, et un coup de frein arrête sa rotation. */
    // Repère de la caisse : f vers l'avant, r vers la droite. Vue du ciel, f suit exactement l'angle a.
    repere(v) {
      if (this.piste.ch3 || v.vrille) { // sur un mur ou en vrille, l'angle vu du ciel ne dit plus si le nez monte : le sens de la caisse (fx, fy, fz) est gardé en entier. fa : l'angle qui lui correspond
        const R = this.R; if (v.a === v.fa) { const h = v.fx * v.nx + v.fy * v.ny + v.fz * v.nz, x = v.fx - h * v.nx, y = v.fy - h * v.ny, z = v.fz - h * v.nz, l = 1 / Math.sqrt(x * x + y * y + z * z || 1); R.s = Math.sin(v.a); R.c = Math.cos(v.a); R.fx = v.fx = x * l; R.fy = v.fy = y * l; R.fz = v.fz = z * l; R.rx = R.fy * v.nz - R.fz * v.ny; R.ry = R.fz * v.nx - R.fx * v.nz; R.rz = R.fx * v.ny - R.fy * v.nx; return R; }
        this.repere2(v); v.fx = R.fx; v.fy = R.fy; v.fz = R.fz; v.fa = v.a; return R;
      }
      return this.repere2(v);
    }
    repere2(v) {
      const s = Math.sin(v.a), c = Math.cos(v.a), h = Math.abs(v.ny) + 1e-9, x = s * h, y = v.ny < 0 ? s * v.nx + c * v.nz : -s * v.nx - c * v.nz, z = c * h, l = 1 / Math.sqrt(x * x + y * y + z * z || 1), R = this.R;
      R.s = s; R.c = c; R.fx = x * l; R.fy = y * l; R.fz = z * l; R.rx = R.fy * v.nz - R.fz * v.ny; R.ry = R.fz * v.nx - R.fx * v.nz; R.rz = R.fx * v.ny - R.fy * v.nx; return R;
    }
    tournerNez(v, R, x, z, y) { if (x * x + z * z > 1e-4) v.a += Math.atan2(x * R.c - z * R.s, x * R.s + z * R.c); v.fx = x; v.fy = y; v.fz = z; v.fa = v.a; } // sans saut de 360 degrés : l'affichage passe d'un angle à l'autre
    asseoir(v) { // posée au milieu de la route, à l'arrêt
      v.agit = 0; v.effets.fill(0);
      const p = this.piste, i = v.idx; v.annexe = null; v.appui = 1; if (p.ch && p.ch[i] < 1) {
        const a = i + 1 < p.n || !p.ouvert ? i : i - 1, b = (a + 1) % p.n, l = (x, z, k) => (x - p.x[k]) * p.dx[k] + (z - p.z[k]) * p.dz[k]; mur(p, a, b, v.x, v.y, v.z, l(v.x, v.z, a), l(v.x, v.z, b)); Object.assign(v, { x: M.x, y: M.y, z: M.z, py: M.y, nx: M.nx, ny: M.ny, nz: M.nz, pnx: M.nx, pny: M.ny, pnz: M.nz, Nx: M.nx, Ny: M.ny, Nz: M.nz, fx: M.ax, fy: M.ay, fz: M.az, pfx: M.ax, pfy: M.ay, pfz: M.az, fa: v.a, wx: 0, wy: 0, wz: 0, mou: 0, vrille: 0, roues: 4, vol: false, ux: M.ax * v.v, uy: M.ay * v.v, uz: M.az * v.v });
        for (let k = 0; k < 16; k += 4) { v.sol[k] = 0; v.sol[k + 1] = M.nx; v.sol[k + 2] = M.ny; v.sol[k + 3] = M.nz; } return;
      }
      const q = surface(p, i, v.x, v.z), l = 1 / Math.sqrt(1 + q.gx * q.gx + q.gz * q.gz);
      v.y = v.py = q.y; v.nx = v.pnx = v.Nx = -q.gx * l; v.ny = v.pny = v.Ny = l; v.nz = v.pnz = v.Nz = -q.gz * l; v.ux = v.uy = v.uz = v.wx = v.wy = v.wz = v.mou = v.vrille = 0; v.roues = 4; v.vol = false;
      for (let k = 0; k < 16; k += 4) { v.sol[k] = 0; v.sol[k + 1] = v.nx; v.sol[k + 2] = l; v.sol[k + 3] = v.nz; }
      const R = this.repere(v); v.ux = R.fx * v.v; v.uy = R.fy * v.v; v.uz = R.fz * v.v; v.pfx = v.fx; v.pfy = v.fy; v.pfz = v.fz;
    }
    cap(v, R) { // direction suivie, dans le plan du sol : d ; ey : de combien sa droite monte
      const { Nx, Ny, Nz } = v, h = R.fx * Nx + R.fy * Ny + R.fz * Nz, x = R.fx - h * Nx, y = R.fy - h * Ny, z = R.fz - h * Nz, l = 1 / Math.sqrt(x * x + y * y + z * z || 1), fx = x * l, fy = y * l, fz = z * l, rx = fy * Nz - fz * Ny, ry = fz * Nx - fx * Nz, rz = fx * Ny - fy * Nx, c = v.glisse ? Math.cos(v.glisse) : 1, s = v.glisse ? Math.sin(v.glisse) : 0;
      R.dx = fx * c - rx * s; R.dy = fy * c - ry * s; R.dz = fz * c - rz * s; R.ey = ry * c + fy * s;
    }
    conduire(v) { // au moins une roue au sol : gaz, frein et volant dans le plan de la route
      const { piste: p, auto: A } = this, i = v.idx, ici = v.herbe ? v.annexe : p, su = ici && ici.sols && !v.mou ? SOLS[ici.sols[v.herbe ? v.iAnnexe : i]] : null, k = su ? su.gaz : 1 - (1 - A.herbe) * v.mou, tient = v.roues > 1 ? 1 : 0.5; // l'herbe ralentit et glisse, selon le nombre de roues dedans. Sur deux roues, tout le poids est sur elles : elle tient autant
      const F = v.agit > 0 ? v.effets : null, T = v.fort ? SUPER : TURBO; const serre = ici && ici.looping ? ici.looping[v.herbe ? v.iAnnexe : i] : 0; const moteur = v.v < 0 || v.v === 0 && v.gaz < 0 ? v.gaz < 0 : v.gaz > 0; // la pédale du sens de la marche fait avancer ou reculer, l'autre freine : à l'arrêt, garder le frein fait donc reculer
      if (F) { if (moteur ? F[2] : F[3]) v.gaz = 0; if (F[4]) v.volant = 0; } // ce qu'une plaque a coupé
      let vM = A.vitesseMax * (su ? su.vitesse : k) * (F && F[6] ? 0.5 : 1), pousse = v.gaz * (moteur ? A.acceleration : A.freinage) * (!moteur && su && su.frein || k) * tient, R = this.repere(v);
      const { Nx, Ny, Nz } = v;
      this.cap(v, R);
      // Un mur : plus elle va vite, plus son poids la plaque contre la route au lieu de la tirer vers le bas. colle : 0 à 1
      const vite = borne((v.v - COLLE[0]) / (COLLE[1] - COLLE[0]), 0, 1), aimant = su && su.aimant || 0, colle = aimant ? serre ? 0 : 1 : p.ch3 && Ny < 0.85 && !serre ? 0.9 * vite * Math.min(1, (0.85 - Ny) / 0.4) : 0, appui = aimant + (serre ? Math.max(0, Ny + v.v * v.v * serre / GRAVITE) : Ny + (1 - Ny) * colle), bas = GRAVITE * (1 - colle); v.appui = serre ? Ny + aimant : aimant ? appui : appui + colle * Math.max(0, v.v - 40) / 25; // très vite, l'air l'y plaque encore plus. Dans un looping (serre : 1 / rayon), seule sa vitesse la plaque : la tête en bas, son poids l'en décolle
      if (v.turbo > 0 && v.versY === v.versY) { // turbo tourné sur un mur
        v.turbo -= DT; vM *= T.vitesse; pousse += T.pousse * (R.dx * v.versX + R.dy * v.versY + R.dz * v.versZ); const rx = R.dy * Nz - R.dz * Ny, ry = R.dz * Nx - R.dx * Nz, rz = R.dx * Ny - R.dy * Nx;
        v.glisse -= borne(T.pousse * tient * (v.versX * rx + v.versY * ry + v.versZ * rz) / (v.v < 0 ? Math.min(v.v, -6) : Math.max(v.v, 6)), -4, 4) * DT; this.cap(v, R);
      } else if (v.turbo > 0) { // versX, versZ : là où pointe un turbo tourné. Il freine ou accélère, et pousse la voiture sur le côté : elle dérape.
        v.turbo -= DT; vM *= T.vitesse; if (!v.versX && !v.versZ) pousse += v.v < 0 ? -T.pousse : T.pousse; else {
          const l = Math.hypot(R.dx, R.dz) || 1; pousse += T.pousse * (R.dx * v.versX + R.dz * v.versZ) / l;
          v.glisse += borne(T.pousse * tient * (v.versX * R.dz - v.versZ * R.dx) / l / (v.v < 0 ? Math.min(v.v, -6) : Math.max(v.v, 6)), -4, 4) * DT; this.cap(v, R);
        }
      }
      if (F && (F[0] || F[1])) v.appui *= F[0] ? 0.5 : 1.6; // le réacteur l'allège ou l'écrase
      const v0 = v.v; pousse -= (serre ? Math.max(1, A.cotes) : A.cotes) * bas * R.dy;
      const perd = (v.mou || su && !aimant || F && F[6] ? A.freinage * k : 6) * DT; if (v.v <= 0) v.v = Math.max(v.v + (pousse + TRAINEE * v.v * v.v) * DT, Math.min(v.v + perd, v.turbo > 0 ? -vM : -Math.min(RECUL, vM))); // en marche arrière
      else v.v = borne(v.v + (pousse - TRAINEE * v.v * v.v) * DT, 0, Math.max(vM, v.v - perd)); // au-dessus de sa vitesse maximale (turbo, boue), elle ralentit peu à peu
      if (F && F[5] && !(v.turbo > 0)) v.v = v0;
      const tourne = v.v / EMPATTEMENT * Math.tan(v.volant * BRAQUAGE), prise = A.adherence * (su ? su.adherence : k) * tient, a0 = v.a, g0 = v.glisse, g = -bas * R.ey, droite = prise * appui + g, gauche = prise * appui - g; // dévers : la pente aide à tourner vers le bas et gêne vers le haut ; trop raide et trop lente, elle glisse
      if (su && su.libre && A.derapage && v.v >= 0) this.patiner(v, tourne * tient, prise * appui, g, Math.max(0, v.gaz) * A.acceleration * k * tient);
      else if (v.v < 0) this.tourner(v, tourne, droite / Math.max(-v.v, droite < 0 ? 8 : 1), gauche / Math.max(-v.v, gauche < 0 ? 8 : 1), prise, false); // en reculant, tourner le nez à droite emmène la voiture à gauche
      else this.tourner(v, tourne, gauche / Math.max(v.v, gauche < 0 ? 8 : 1), droite / Math.max(v.v, droite < 0 ? 8 : 1), prise, !su && !(v.herbe && (v.mou || !v.annexe)));
      const d = v.a - a0, c = Math.cos(d), s = Math.sin(d); v.a = a0;
      if (d) { this.tournerNez(v, R, R.fx * c - R.rx * s, R.fz * c - R.rz * s, R.fy * c - R.ry * s); this.repere(v); this.cap(v, R); }
      // Vitesse : v.v dans le plan du sol, plus ce qui l'écarte du sol (bosse) ou l'y enfonce (creux)
      const fuite = v.ux * Nx + v.uy * Ny + v.uz * Nz, h = Math.max(aimant || serre && appui > 0.1 ? Math.min(fuite, 0) : fuite, -1); // plaquée dans un looping ou par un sol magnétique, elle n'y rebondit pas
      v.ux = R.dx * v.v + Nx * h; v.uy = R.dy * v.v + Ny * h; v.uz = R.dz * v.v + Nz * h;
      // Le poids se déporte : elle plonge au freinage et penche vers l'extérieur des virages
      const tp = (v.v - v0) * CAISSE.centre / CAISSE.tangage, tr = v.v * (d + v.glisse - g0) * CAISSE.centre / CAISSE.roulis;
      v.wx += R.rx * tp + R.fx * tr; v.wy += R.ry * tp + R.fy * tr; v.wz += R.rz * tp + R.fz * tr;
    }
    // Pour chaque roue, dans L (10 nombres) : sa place depuis le centre de gravité, la pente du sol dessous, de quoi une poussée de 1 fait tourner la voiture, et la masse que cette poussée déplace.
    leviers(R, v) {
      const L = this.L, S = v.sol, c = CAISSE.centre;
      for (let k = 0, i = 0, j = 0; k < 4; k++, i += 10, j += 4) {
        const u = ROUES[k][0], w = ROUES[k][1], x = R.rx * u + R.fx * w - v.nx * c, y = R.ry * u + R.fy * w - v.ny * c, z = R.rz * u + R.fz * w - v.nz * c, a = S[j + 1], b = S[j + 2], d = S[j + 3];
        const mx = y * d - z * b, my = z * a - x * d, mz = x * b - y * a, r = mx * R.rx + my * R.ry + mz * R.rz, f = mx * R.fx + my * R.fy + mz * R.fz, rr = r / CAISSE.tangage, ff = f / CAISSE.roulis;
        L[i] = x; L[i + 1] = y; L[i + 2] = z; L[i + 3] = a; L[i + 4] = b; L[i + 5] = d; L[i + 6] = R.rx * rr + R.fx * ff; L[i + 7] = R.ry * rr + R.fy * ff; L[i + 8] = R.rz * rr + R.fz * ff; L[i + 9] = 1 + r * rr + f * ff;
      }
    }
    pousser(v, i, j) { const L = this.L; v.ux += L[i + 3] * j; v.uy += L[i + 4] * j; v.uz += L[i + 5] * j; v.wx += L[i + 6] * j; v.wy += L[i + 7] * j; v.wz += L[i + 8] * j; }
    // Vitesse de la roue i dans la direction du sol, pour une vitesse (x, y, z) et une rotation (a, b, c) de la voiture
    vers(i, x, y, z, a, b, c) { const L = this.L; return (x + b * L[i + 2] - c * L[i + 1]) * L[i + 3] + (y + c * L[i] - a * L[i + 2]) * L[i + 4] + (z + a * L[i + 1] - b * L[i]) * L[i + 5]; }
    pivoter(v, R, a, b, c) { // tourne autour du centre de gravité ; R est refait
      const x = v.nx + b * v.nz - c * v.ny, y = v.ny + c * v.nx - a * v.nz, z = v.nz + a * v.ny - b * v.nx, l = 1 / Math.sqrt(x * x + y * y + z * z), fx = R.fx + b * R.fz - c * R.fy, fz = R.fz + a * R.fy - b * R.fx, h = CAISSE.centre;
      v.x += (v.nx - x * l) * h; v.y += (v.ny - y * l) * h; v.z += (v.nz - z * l) * h; v.nx = x * l; v.ny = y * l; v.nz = z * l; this.tournerNez(v, R, fx, fz, R.fy + c * R.fx - a * R.fz); this.repere(v);
    }
    bouger(v) {
      const p = this.piste, S = v.sol, C = CAISSE, enVol = v.vol, px = v.x, py = v.y, pz = v.z, R = this.repere(v), A = v.Nx, B = v.Ny, D = v.Nz, f = [R.fx, R.fy, R.fz];
      if (enVol) { // elle ne fait que tomber. En l'air rien ne la tourne, ni volant ni air : elle garde l'inclinaison du décollage et la vrille prise en sortant par un côté, tout autre élan de rotation s'éteint en 5 degrés au plus. Couchée sur le sol, elle retombe sur ses roues.
        v.uy -= GRAVITE * (v.agit > 0 ? v.effets[0] ? REACTEUR[0] : v.effets[1] ? REACTEUR[1] : 1 : 1) * DT; const k = v.roues ? 80 * DT : 0, f = 1 - 20 * DT, o = v.roues ? 0 : v.vrille * 20 * DT;
        v.wx = v.wx * f + R.fx * o + (v.ny * v.Nz - v.nz * v.Ny) * k; v.wy = v.wy * f + R.fy * o + (v.nz * v.Nx - v.nx * v.Nz) * k; v.wz = v.wz * f + R.fz * o + (v.nx * v.Ny - v.ny * v.Nx) * k;
        // Comme dans Trackmania, un coup de frein arrête net toute rotation, jusqu'au sol ; sa trajectoire ne change pas. Il reste une vrille infime : tant qu'elle n'est pas nulle, le sens de la caisse est gardé en entier (repere), même sur la tranche.
        if (!v.roues && v.gaz < -1 / 3 && !(v.agit > 0 && v.effets[3])) { v.wx = v.wy = v.wz = 0; if (v.vrille) v.vrille = 1e-9; }
      } else {
        this.leviers(R, v);
        for (let k = 0; k < 4; k++) if (S[k * 4] < C.course) { const f = C.raideur * (C.course - S[k * 4]) - C.frein * this.vers(k * 10, v.ux, v.uy, v.uz, v.wx, v.wy, v.wz); if (f > 0) this.pousser(v, k * 10, f * DT); }
        const g = GRAVITE * v.appui * DT; v.ux -= g * v.Nx; v.uy -= g * v.Ny; v.uz -= g * v.Nz; // le reste du poids est déjà compté dans la conduite
      }
      const w = Math.sqrt(v.wx * v.wx + v.wy * v.wy + v.wz * v.wz); if (w > 8) { v.wx *= 8 / w; v.wy *= 8 / w; v.wz *= 8 / w; }
      v.x += v.ux * DT; v.y += v.uy * DT; v.z += v.uz * DT; if (w > 1e-4) this.pivoter(v, R, v.wx * DT, v.wy * DT, v.wz * DT);
      if (p.ch3 || p.annexes) this.sonderTout(v, R, px, py, pz); else this.sonder(v, R, px, py, pz);
      // Chocs : aucune roue ne s'enfonce dans le sol de plus que la butée
      const choc = enVol && v.roues ? -(v.ux * v.Nx + v.uy * v.Ny + v.uz * v.Nz) : 0;
      if (Math.min(S[0], S[4], S[8], S[12]) < -C.butee) {
        this.leviers(R, v); const L = this.L; let tx = 0, ty = 0, tz = 0, a = 0, b = 0, c = 0;
        for (let tour = 0, agi = true; tour < 6 && agi; tour++) { agi = false;
          for (let k = 0, i = 0; k < 4; k++, i += 10) {
            if (S[k * 4] > 1) continue; const g = S[k * 4] + this.vers(i, tx, ty, tz, a, b, c) + C.butee; if (g >= -1e-3) continue;
            agi = true; const j = -g / L[i + 9]; tx += L[i + 3] * j; ty += L[i + 4] * j; tz += L[i + 5] * j; a += L[i + 6] * j; b += L[i + 7] * j; c += L[i + 8] * j;
            const u = this.vers(i, v.ux, v.uy, v.uz, v.wx, v.wy, v.wz); if (u < 0) this.pousser(v, i, -u / L[i + 9]);
          }
        }
        for (let k = 0; k < 4; k++) S[k * 4] += this.vers(k * 10, tx, ty, tz, a, b, c);
        v.x += tx; v.y += ty; v.z += tz; this.pivoter(v, R, a, b, c);
      }
      if (p.sauts) { this.cogner(v, R, px, py, pz, p); if (p.annexes) for (const q of p.annexes) this.cogner(v, R, px, py, pz, q); }
      if (p.dessus && v.roues < 4) this.basculer(v, R, px, py, pz, p, p.dessus);
      if (p.casesM) { const l = p.casesM.get(Math.floor(v.x / 8) * 4096 + Math.floor(v.z / 8)); if (l) this.cognerMurs(v, R, px, pz, l, py); }
      if (this.mobiles) this.cognerMurs(v, R, px, pz, this.mobiles, py);
      for (const q of p.arches) if ((v.x - q.x) ** 2 + (v.z - q.z) ** 2 < q.loin) this.cognerArche(v, R, px, py, pz, q);
      v.vol = !v.roues || v.nx * v.Nx + v.ny * v.Ny + v.nz * v.Nz < 0.6; // couchée sur le côté, ses pneus ne tiennent plus rien
      // vrille : les roues d'un seul côté sont dans le vide, l'autre côté pousse encore. La voiture bascule, et garde cet élan en l'air (radians par seconde, autour de son axe avant).
      if (v.roues) v.vrille = (S[0] > VIDE && S[8] > VIDE) !== (S[4] > VIDE && S[12] > VIDE) ? v.wx * R.fx + v.wy * R.fy + v.wz * R.fz : 0;
      const ici = v.herbe ? v.annexe : p, j = v.herbe ? v.iAnnexe : v.idx; if (ici && !v.vol && !enVol && (ici.droit && ici.droit[j] || ici.sols && !v.mou && (SOLS[ici.sols[j]] || 0).aimant)) { // dans un looping et à ses deux bouts, ou sur un sol magnétique, seul le volant tourne le nez : il suit la route sans pencher d'un côté. Sinon les secousses des roues la feraient dériver peu à peu vers un bord
        const { Nx, Ny, Nz } = v, h = f[0] * A + f[1] * B + f[2] * D, x = f[0] - h * A, y = f[1] - h * B, z = f[2] - h * D, k = (x * Nx + y * Ny + z * Nz) / (1 + A * Nx + B * Ny + D * Nz), X = x - k * (A + Nx), Y = y - k * (B + Ny), Z = z - k * (D + Nz), l = -(X * v.nx + Y * v.ny + Z * v.nz) / (Nx * v.nx + Ny * v.ny + Nz * v.nz), m = 1 / Math.hypot(X + l * Nx, Y + l * Ny, Z + l * Nz);
        this.repere(v); this.tournerNez(v, R, (X + l * Nx) * m, (Z + l * Nz) * m, (Y + l * Ny) * m); this.repere(v); const w = v.wx * Nx + v.wy * Ny + v.wz * Nz; v.wx -= w * Nx; v.wy -= w * Ny; v.wz -= w * Nz; // et elle n'en ressort pas en pivotant toute seule
      }
      if (v.vol) { if (!enVol) v.tVol = this.t; v.v = (v.v < 0 ? -1 : 1) * Math.sqrt(v.ux * v.ux + v.uy * v.uy + v.uz * v.uz); }
      else if (enVol) { // elle retombe : seule la vitesse le long du sol reste, et un choc violent en fait perdre
        const h = v.ux * v.Nx + v.uy * v.Ny + v.uz * v.Nz, x = v.ux - h * v.Nx, y = v.uy - h * v.Ny, z = v.uz - h * v.Nz, s = v.v < 0 ? -1 : 1, g = Math.atan2(x * s, z * s) - v.a, max = Math.max(GLISSE.angle * this.auto.derapage, v.large);
        v.v = s * Math.sqrt(x * x + y * y + z * z) * (1 - borne((choc - 6) * 0.012, 0, 0.5)); v.plusLongVol = Math.max(v.plusLongVol, this.t - v.tVol);
        if (v.v * s > 1 && (!p.ch3 || v.Ny > 0.5)) { const d = Math.atan2(Math.sin(g), Math.cos(g)); v.glisse = borne(d, -max, max); v.a += d - v.glisse; }
      }
    }
    // Cherche le sol sous chaque roue. S[4k] : écart entre la roue et le sol (négatif : enfoncée), puis la pente. Une route ne porte que si la voiture en vient par le dessus : jamais au travers.
    sonder(v, R, px, py, pz) {
      const p = this.piste, S = v.sol, l = p.sauts ? p.cases.get(Math.floor(v.x / 8) * 4096 + Math.floor(v.z / 8)) : null; let nb = 0, X = 0, Y = 0, Z = 0, herbe = 0, route = -1;
      if (!v.herbe && !v.vol && p.plat[v.idx]) { // le cas le plus fréquent : tout à plat, loin des bords
        surface(p, v.idx, v.x, v.z); const m = T.i;
        if (p.plat[m] && T.plein && (!p.sauts || Math.abs(T.e) < p.demi[m] - 0.4)) {
          let n = 0; for (let k = 0; k < 4; k++) { const g = S[k * 4] = v.y + R.ry * ROUES[k][0] + R.fy * ROUES[k][1] - T.y; S[k * 4 + 1] = S[k * 4 + 3] = 0; S[k * 4 + 2] = 1; if (g < CAISSE.course) n++; }
          v.roues = n; v.Nx = v.Nz = v.mou = 0; v.Ny = 1; if (n && p.sauts) v.idx = m; return;
        }
      }
      for (let k = 0; k < 4; k++) {
        const x = v.x + R.rx * ROUES[k][0] + R.fx * ROUES[k][1], y = v.y + R.ry * ROUES[k][0] + R.fy * ROUES[k][1], z = v.z + R.rz * ROUES[k][0] + R.fz * ROUES[k][1]; let H = -1e9, gx = 0, gz = 0, m = -1;
        if (!p.sauts) { surface(p, v.idx, x, z); H = T.y; gx = T.gx; gz = T.gz; m = T.i; }
        else {
          if (!v.herbe) { surface(p, v.idx, x, z); if ((T.plein || T.levre && !v.vol && v.v > 15) && Math.abs(T.e) <= p.demi[T.i] + BORDURE && porte(v, x, y, z, px, py, pz)) { H = T.y; gx = T.gx; gz = T.gz; m = T.i; } }
          if (m < 0 && l) for (const a of l) {
            const l0 = (x - p.x[a]) * p.dx[a] + (z - p.z[a]) * p.dz[a]; if (l0 < 0 || l0 > 4) continue;
            const b = a + 1 === p.n ? 0 : a + 1, l1 = (x - p.x[b]) * p.dx[b] + (z - p.z[b]) * p.dz[b]; if (l1 > 0 || l1 < -4 || !b && p.ouvert) continue;
            carreau(p, a, b, x, z, l0, l1); if (T.plein && T.y > H && Math.abs(T.e) <= p.demi[T.i] + BORDURE && porte(v, x, y, z, px, py, pz)) { H = T.y; gx = T.gx; gz = T.gz; m = T.i; }
          }
        }
        if (p.dessus) { const s = socle(p, v, x, y, z, px, py, pz); if (H < s.y) { H = s.y; gx = s.gx; gz = s.gz; m = s.dur ? -2 : -1; } } else if (H < p.sol) { H = p.sol; gx = gz = 0; m = -1; }
        const c = 1 / Math.sqrt(1 + gx * gx + gz * gz), g = (y - H) * c; S[k * 4] = g; S[k * 4 + 1] = -gx * c; S[k * 4 + 2] = c; S[k * 4 + 3] = -gz * c;
        if (g < CAISSE.course) { nb++; X -= gx * c; Y += c; Z -= gz * c; if (m < 0) herbe += m + 2; else if (route < 0 || k > 1) route = m; }
      }
      v.roues = nb; if (!nb) return;
      const c = 1 / Math.sqrt(X * X + Y * Y + Z * Z); v.Nx = X * c; v.Ny = Y * c; v.Nz = Z * c; v.mou = herbe / nb;
      if (route < 0) v.herbe = true; else { v.herbe = false; surface(p, route, v.x, v.z); const m = T.i; if (p.sauts) { this.rejoindre(v, m); v.idx = m; } }
    }
    // Comme sonder(), quand il y a des murs où rouler ou des routes à part : pour chaque roue, la surface la plus proche parmi celles dont elle vient par le dessus.
    sonderTout(v, R, px, py, pz) {
      const p = this.piste, S = v.sol, cle = Math.floor(v.x / 8) * 4096 + Math.floor(v.z / 8), l = p.cases && p.cases.get(cle), dx = v.x - px, dy = v.y - py, dz = v.z - pz; let nb = 0, X = 0, Y = 0, Z = 0, herbe = 0, route = -1, annexe = null, iAnnexe = 0;
      let x = 0, y = 0, z = 0, g = 0, nx = 0, ny = 1, nz = 0, m = -1, sur = null; // la roue, puis la meilleure surface trouvée
      const voir = (q, a, b, l0, l1) => {
        if (raide(q, a, b)) {
          mur(q, a, b, x, y, z, l0, l1); if (M.g >= g || p.sauts && (!T.plein || Math.abs(T.e) > q.demi[T.i] + BORDURE || M.nx * v.nx + M.ny * v.ny + M.nz * v.nz < 0.3)) return;
          if (p.sauts && M.g - dx * M.nx - dy * M.ny - dz * M.nz < -MARCHE && (px - M.x) * M.nx + (py - M.y) * M.ny + (pz - M.z) * M.nz < -MARCHE) return; // elle vient de derrière
          g = M.g; nx = M.nx; ny = M.ny; nz = M.nz;
        } else {
          carreau(q, a, b, x, z, l0, l1); if (p.sauts && (!(T.plein || T.levre && !v.vol && v.v > 15) || Math.abs(T.e) > q.demi[T.i] + BORDURE)) return;
          const c = 1 / Math.sqrt(1 + T.gx * T.gx + T.gz * T.gz), d = (y - T.y) * c; if (d >= g || p.sauts && !porte(v, x, y, z, px, py, pz)) return; g = d; nx = -T.gx * c; ny = c; nz = -T.gz * c;
        }
        m = T.i; sur = q;
      };
      const chercher = (q, l) => { for (const a of l) { const b = a + 1 === q.n ? 0 : a + 1; if (!b && q.ouvert) continue; const l0 = devant(q, a, x, y, z), l1 = devant(q, b, x, y, z); if (l0 >= 0 && l0 <= 4 && l1 <= 0 && l1 >= -4) voir(q, a, b, l0, l1); } };
      for (let k = 0; k < 4; k++) {
        x = v.x + R.rx * ROUES[k][0] + R.fx * ROUES[k][1]; y = v.y + R.ry * ROUES[k][0] + R.fy * ROUES[k][1]; z = v.z + R.rz * ROUES[k][0] + R.fz * ROUES[k][1]; g = Infinity; nx = nz = 0; ny = 1; m = -1; sur = null;
        if (!v.herbe || !p.sauts) { // près du morceau où elle est déjà
          const n = p.n, suite = p.ouvert ? n - 2 : n - 1; let a = Math.min(v.idx, suite), b = 0, l0 = 0, l1 = 0;
          for (let k = 0, sens = 0; k < 8; k++) { b = a + 1 === n ? 0 : a + 1; l0 = devant(p, a, x, y, z); l1 = devant(p, b, x, y, z); if (l0 < 0 && sens <= 0 && (a || !p.ouvert)) { sens = -1; a = a ? a - 1 : n - 1; } else if (l1 > 0 && l0 >= 0 && sens >= 0 && (a < suite || !p.ouvert)) { sens = 1; a = b; } else break; }
          voir(p, a, b, l0, l1);
        }
        if ((m < 0 || p.looping && g > 0.5) && l) chercher(p, l); // tombée d'un looping, elle est loin de la route où elle était
        if (p.annexes) for (const q of p.annexes) { const l = q.cases.get(cle); if (l) chercher(q, l); }
        let dur = false; if (p.sauts || p.dessus) { const s = p.dessus && socle(p, v, x, y, z, px, py, pz), a = s ? s.gx : 0, b = s ? s.gz : 0, c = 1 / Math.sqrt(1 + a * a + b * b), d = (y - (s ? s.y : p.sol)) * c; if (d < g) { g = d; nx = -a * c; ny = c; nz = -b * c; m = -1; sur = null; dur = !!s && s.dur; } }
        S[k * 4] = g; S[k * 4 + 1] = nx; S[k * 4 + 2] = ny; S[k * 4 + 3] = nz;
        if (g < CAISSE.course) { nb++; X += nx; Y += ny; Z += nz; if (!sur) herbe += dur ? 0 : 1; else if (sur !== p) { annexe = sur; iAnnexe = m; } else if (route < 0 || k > 1) route = m; }
      }
      v.roues = nb; if (!nb) return;
      const c = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1); v.Nx = X * c; v.Ny = Y * c; v.Nz = Z * c; v.mou = herbe / nb; v.annexe = annexe; v.iAnnexe = iAnnexe;
      if (route < 0 && p.sauts) v.herbe = true; else if (route >= 0) { v.herbe = false; if (p.sauts) { this.rejoindre(v, route); v.idx = route; } }
    }
    // Les côtés d'une route trop haute, son dessous et les piliers arrêtent la voiture.
    cogner(v, R, px, py, pz, p) {
      if (v.roues < 4 && !(v.herbe && !v.annexe)) this.basculer(v, R, px, py, pz, p); const passe = (k, e) => { const E = lieu(p, k, e); return (E[0] - px) * v.pnx + (E[1] - py) * v.pny + (E[2] - pz) * v.pnz < MARCHE; }; // l'arête était-elle sous la caisse ? Alors la voiture tombe de la route, elle ne s'y cogne pas
      const c = Math.floor(v.x / 8) * 4096 + Math.floor(v.z / 8), l = p.cases.get(c), P = p.poteaux && p.poteaux.get(c), C = CAISSE;
      if (p.ch && l) this.cognerRaide(v, R, px, py, pz, p, l);
      if (l) for (const k of l) {
        if (v.y >= p.haut[k] - MARCHE || enMur(p, k)) continue; const e = ecart(p, k, v.x, v.z), long = (v.x - p.x[k]) * p.dx[k] + (v.z - p.z[k]) * p.dz[k]; const D = p.demi[k] + BORDURE, n = p.n, q = p.trou[k] ? 0 : p.trou[(k + 1) % n] ? 1 : p.trou[(k + n - 1) % n] ? -1 : 0;
        if (q && Math.abs(e) < D && ((px - p.x[k]) * p.dx[k] + (pz - p.z[k]) * p.dz[k]) * q > 0) { // le bout de la route, avant ou après un saut. Seulement en venant du vide : une voiture qui monte un tremplin raide est aussi plus bas que son bord, mais dessus
          const fond = Math.abs(R.fx * p.dx[k] + R.fz * p.dz[k]) * C.nez + Math.abs(R.rx * p.dx[k] + R.rz * p.dz[k]) * C.flanc - long * q; if (fond > 0 && fond < 4 && v.y < p.h[k] - (p.dev ? e * p.dev[k] : 0) - MARCHE && v.y + CARROSSERIE > p.h[k] - (p.dev ? e * p.dev[k] : 0) - DALLE && !passe(k, e)) { this.buter(v, p.dx[k] * q, p.dz[k] * q, Math.min(0.3, fond)); break; }
        }
        if (Math.abs(long) > p.pas * 0.75) continue;
        const bord = Math.abs(e) - Math.abs(R.fx * p.dz[k] - R.fz * p.dx[k]) * C.nez - Math.abs(R.rx * p.dz[k] - R.rz * p.dx[k]) * C.flanc; if (bord >= D) continue;
        surface(p, k, p.x[k] + p.dx[k] * long - p.dz[k] * borne(e, -D, D), p.z[k] + p.dz[k] * long + p.dx[k] * borne(e, -D, D)); if (!T.plein) continue;
        const H = T.y, dalle = epais(p, k, e), dessus = py + MARCHE >= H + T.gx * (px - v.x) + T.gz * (pz - v.z); if (v.y >= H - MARCHE || v.y + CARROSSERIE <= H - dalle || dessus && Math.abs(e) <= D) continue;
        const e0 = ecart(p, k, px, pz), s = Math.sign(e0);
        if (v.vol && v.uy > 0 && py + CARROSSERIE <= H - dalle + 0.3 && Math.abs(e0) < D) { this.choquer(v, v.uy); v.y = Math.max(py, H - dalle - CARROSSERIE); v.uy = 0; continue; } // un plafond
        if (Math.abs(e0) > D - 0.5 && !passe(k, D * s)) { this.buter(v, -p.dz[k] * s, p.dx[k] * s, Math.min(0.3, D - bord)); break; } // par le côté
      }
      if (l) for (let bout = -1; bout < 2; bout += 2) { // sous une route qui redescend, le nez ou l'arrière touche en premier
        const u = bout * C.nez, x = v.x + R.fx * u, y = v.y + R.fy * u, z = v.z + R.fz * u;
        for (const k of l) {
          if (y >= p.haut[k] - MARCHE || enMur(p, k)) continue; const long = (x - p.x[k]) * p.dx[k] + (z - p.z[k]) * p.dz[k]; if (Math.abs(long) > p.pas * 0.75 || Math.abs(ecart(p, k, x, z)) > p.demi[k] + BORDURE) continue;
          surface(p, k, x, z); const bas = T.y - epais(p, k, ecart(p, k, x, z)) - 0.8, g = Math.sqrt(T.gx * T.gx + T.gz * T.gz); if (!T.plein || y >= T.y - MARCHE || y <= bas || g < 0.02 || py + MARCHE >= T.y + T.gx * (px - x) + T.gz * (pz - z)) continue;
          if (passe(k, ecart(p, k, x, z))) continue; this.buter(v, T.gx / g, T.gz / g, Math.min(0.3, (y - bas) / g)); break;
        }
      }
      if (P) { // la caisse vue du ciel : un rectangle dans le sens du nez, même penchée ou sur le côté
        const c = Math.hypot(R.fx, R.fz), fx = c > 0.01 ? R.fx / c : R.s, fz = c > 0.01 ? R.fz / c : R.c, m = CARROSSERIE / 2, L = c * C.nez + Math.abs(R.rx * fx + R.rz * fz) * C.flanc + Math.abs(v.nx * fx + v.nz * fz) * m, F = Math.abs(R.fx * fz - R.fz * fx) * C.nez + Math.abs(R.rx * fz - R.rz * fx) * C.flanc + Math.abs(v.nx * fz - v.nz * fx) * m;
        for (const q of P) {
          if (v.y > q[2]) continue; const x = v.x + v.nx * m - q[0], z = v.z + v.nz * m - q[1], a = x * fx + z * fz, b = z * fx - x * fz, u = a - borne(a, -L, L), w = b - borne(b, -F, F), d = Math.hypot(u, w); if (d >= 0.7) continue;
          const X = d ? (u * fx - w * fz) / d : x, Z = d ? (u * fz + w * fx) / d : z, l = Math.hypot(X, Z) || 1; this.buter(v, X / l, Z / l, 0.7 - d);
        }
      }
    }
    // Une voiture qui tombe de la route, ou du toit d'un tunnel (cases : p.dessus) : le dessous de la caisse repose sur l'arête, sur le côté ou au bout, et bascule autour. Seule l'arête dont elle vient par le dessus compte.
    basculer(v, R, px, py, pz, p, cases = p.cases) {
      const l = cases.get(Math.floor(v.x / 8) * 4096 + Math.floor(v.z / 8)), C = CAISSE; if (!l) return; let fond = 0, A = 0, B = 0;
      const arete = (P, Q) => { // le point de l'arête PQ le plus enfoncé sous la caisse, dans son repère : vers l'avant, à droite, en haut
        let de = 0, a = 1; const X = P[0] - v.x, Y = P[1] - v.y, Z = P[2] - v.z, x = Q[0] - P[0], y = Q[1] - P[1], z = Q[2] - P[2];
        const a0 = X * R.fx + Y * R.fy + Z * R.fz, a1 = x * R.fx + y * R.fy + z * R.fz, b0 = X * R.rx + Y * R.ry + Z * R.rz, b1 = x * R.rx + y * R.ry + z * R.rz, h0 = X * v.nx + Y * v.ny + Z * v.nz, h1 = x * v.nx + y * v.ny + z * v.nz;
        for (const [q, d, m] of [[a0, a1, C.nez], [b0, b1, C.flanc]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(q) > m) return; continue; } const t = (-m - q) / d, u = (m - q) / d; de = Math.max(de, Math.min(t, u)); a = Math.min(a, Math.max(t, u)); } if (de > a) return;
        const t = h1 > 0 ? a : de, h = h0 + h1 * t - GARDE; if (h <= fond || (X + x * t + v.x - px) * v.pnx + (Y + y * t + v.y - py) * v.pny + (Z + z * t + v.z - pz) * v.pnz >= MARCHE) return; fond = h; A = a0 + a1 * t; B = b0 + b1 * t;
      };
      for (const k of l) {
        if (k.toit) { if (v.y > k.bas - 4) for (const [P, Q] of k.aretes) arete(P, Q); continue; } if (k.t) continue; // le bord d'un toit de tunnel ; un bloc n'en a pas
        if (enMur(p, k)) continue; const e = ecart(p, k, v.x, v.z), long = (v.x - p.x[k]) * p.dx[k] + (v.z - p.z[k]) * p.dz[k], D = p.demi[k] + BORDURE; if (Math.abs(long) > 5 || Math.abs(e) > D + 3) continue;
        const b = k + 1 < p.n ? k + 1 : p.ouvert ? -1 : 0, q = k ? k - 1 : p.ouvert ? -1 : p.n - 1;
        if (b >= 0 && !p.trou[b] && Math.abs(e) > D - 3) { const s = e < 0 ? -1 : 1; arete(lieu(p, k, D * s), lieu(p, b, (p.demi[b] + BORDURE) * s)); }
        if (b >= 0 && p.trou[b] || q >= 0 && p.trou[q]) arete(lieu(p, k, -D), lieu(p, k, D));
      }
      if (!fond) return; const r = A, f = -B, rr = r / C.tangage, ff = f / C.roulis, m = 1 + r * rr + f * ff, x = R.rx * rr + R.fx * ff, y = R.ry * rr + R.fy * ff, z = R.rz * rr + R.fz * ff; // de quoi une poussée de 1 vers le haut de la caisse la fait tourner
      const u = v.ux * v.nx + v.uy * v.ny + v.uz * v.nz + (v.wx * R.rx + v.wy * R.ry + v.wz * R.rz) * r + (v.wx * R.fx + v.wy * R.fy + v.wz * R.fz) * f;
      if (u < 0) { const j = -u / m; v.ux += v.nx * j; v.uy += v.ny * j; v.uz += v.nz * j; v.wx += x * j; v.wy += y * j; v.wz += z * j; if (!v.roues) v.vrille = v.wx * R.fx + v.wy * R.fy + v.wz * R.fz; }
      const j = fond / m; v.x += v.nx * j; v.y += v.ny * j; v.z += v.nz * j; this.pivoter(v, R, x * j, y * j, z * j);
    }
    // Une route en mur vue de côté : devant, si la voiture n'est pas déjà posée dessus, et derrière.
    cognerRaide(v, R, px, py, pz, p, l) {
      const C = CAISSE; for (const a of l) {
        const b = a + 1 === p.n ? 0 : a + 1; if (!b && p.ouvert || !raide(p, a, b)) continue; const l0 = devant(p, a, v.x, v.y + CARROSSERIE / 2, v.z), l1 = devant(p, b, v.x, v.y + CARROSSERIE / 2, v.z); if (l0 < 0 || l1 > 0) continue;
        mur(p, a, b, v.x, v.y + CARROSSERIE / 2, v.z, l0, l1); if (!T.plein || Math.abs(T.e) > p.demi[T.i] + BORDURE) continue; const h = Math.hypot(M.nx, M.nz); if (h < 0.2) continue;
        const dessus = (px - M.x) * M.nx + (py + CARROSSERIE / 2 - M.y) * M.ny + (pz - M.z) * M.nz > -DALLE / 2, long = Math.abs(R.fx * M.nx + R.fz * M.nz) * C.nez + Math.abs(R.rx * M.nx + R.rz * M.nz) * C.flanc + Math.abs(M.ny) * CARROSSERIE / 2; if (dessus && M.nx * v.nx + M.ny * v.ny + M.nz * v.nz >= 0.3) continue;
        const fond = dessus ? long - M.g : long + DALLE + M.g; if (fond <= 0 || fond > 4) continue; const s = dessus ? 1 / h : -1 / h; this.buter(v, M.nx * s, M.nz * s, Math.min(0.6, fond)); return;
      }
    }
    // Les murs posés : la caisse est vue comme trois disques, et repoussée du côté d'où elle vient.
    cognerMurs(v, R, px, pz, l, py) {
      const r = CAISSE.flanc + MUR.epais / 2;
      for (const q of l) {
        if (q.plafond) { if (v.x > q.x && v.x < q.x2 && v.z > q.z && v.z < q.z2 && v.y + CARROSSERIE > q.y && py + CARROSSERIE <= q.y + 0.3) { this.choquer(v, v.uy); v.y = q.y - CARROSSERIE; v.uy = Math.min(0, v.uy); } continue; }
        if (q.toit) { this.cognerToit(v, px, py, pz, q); continue; } if (q.N) { this.cognerPenche(v, R, px, py, pz, q); continue; } if (q.r) { this.cognerRond(v, R, px, pz, q); continue; } if (q.amp !== undefined && (v.x - q.cx) ** 2 + (v.z - q.cz) ** 2 > (q.l / 2 + q.amp + 6) ** 2) continue;
        const ex = q.x2 - q.x, ez = q.z2 - q.z, l2 = ex * ex + ez * ez || 1, L = Math.sqrt(l2), avant = Math.sign((px - q.x) * ez - (pz - q.z) * ex) || 1; let fond = 0, nx = 0, nz = 0;
        if (q.dehors) { const f = borne(((px - q.x) * ex + (pz - q.z) * ez) / l2, 0, 1), y = q.y + (q.y2 - q.y) * f + q.haut - py; if (avant !== q.dehors && q.plein && y <= 1 || (avant === q.dehors || y <= 1) && (q.x + ex * f - px) * v.pnx + y * v.pny + (q.z + ez * f - pz) * v.pnz < MARCHE) continue; } // elle tombe du toit d'un tunnel : elle ne se cogne pas à ses murs
        for (let u = -1.7; u < 2; u += 1.7) {
          const x = v.x + R.fx * u - q.x, z = v.z + R.fz * u - q.z, t = (x * ex + z * ez) / l2, f = borne(t, 0, 1), y = q.y + (q.y2 - q.y) * f; if (v.y + R.fy * u > y + q.haut || v.y + CARROSSERIE < y) continue;
          const c = (x * ez - z * ex) / L, X = x - ex * f, Z = z - ez * f, d = Math.hypot(X, Z); let k = 0, a = 0, b = 0;
          if (t >= 0 && t <= 1) { k = r - c * avant; if (k > r + 2.5) continue; a = ez / L * avant; b = -ex / L * avant; } else if (d) { k = r - d; a = X / d; b = Z / d; }
          if (k > fond) { fond = k; nx = a; nz = b; }
        }
        if (fond > 0) this.buter(v, nx, nz, fond);
      }
    }
    // Un obstacle d'équerre sur une route en pente ou penchée : les mêmes calculs que pour un mur ou un poteau droit, mais dans le plan de la route.
    cognerPenche(v, R, px, py, pz, q) {
      const { N, D, S } = q, x = v.x - q.x, y = v.y - q.y, z = v.z - q.z, loin = (q.r || q.long) + 5; if (q.r ? x * x + y * y + z * z > (loin + q.haut) ** 2 : Math.abs(x * S[0] + y * S[1] + z * S[2]) > 6) return;
      if (q.r) { // le premier contact sur le trajet de ce calcul
        const r = q.r + CAISSE.flanc, dx = v.x - px, dy = v.y - py, dz = v.z - pz, pas = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy + dz * dz) / 0.4));
        for (let k = 1; k <= pas; k++) for (let u = -1.7; u < 2; u += 1.7) {
          const f = 1 - k / pas, P = [x + R.fx * u, y + R.fy * u, z + R.fz * u], w = fois(P, N); if (w > q.haut || w + CARROSSERIE < 0) continue;
          const n = [P[0] - dx * f, P[1] - dy * f, P[2] - dz * f], h = fois(n, N); for (let j = 0; j < 3; j++) n[j] -= h * N[j]; const d = Math.hypot(n[0], n[1], n[2]); if (d >= r || !d) continue;
          for (let j = 0; j < 3; j++) n[j] /= d; this.renvoyer(v, R, n, Math.max(0, r - fois(P, n)), q.rebond); return;
        } return;
      }
      const r = CAISSE.flanc + MUR.epais / 2, avant = Math.sign((px - q.x) * S[0] + (py - q.y) * S[1] + (pz - q.z) * S[2]) || 1; let fond = 0, n = null;
      for (let u = -1.7; u < 2; u += 1.7) {
        const P = [x + R.fx * u, y + R.fy * u, z + R.fz * u], w = fois(P, N); if (w > q.haut || w + CARROSSERIE < 0) continue;
        const t = fois(P, D), c = fois(P, S), b = t - borne(t, 0, q.long), d = Math.hypot(b, c), k = b ? r - d : r - c * avant; if (k > fond && k <= r + 2.5) { fond = k; n = b ? D.map((q, j) => (q * b + S[j] * c) / d) : S.map(q => q * avant); }
      }
      if (n) this.renvoyer(v, R, n, fond);
    }
    renvoyer(v, R, n, fond, rebond) { // comme buter() et rebondir(), n étant dans le plan d'une route penchée
      v.x += n[0] * fond; v.y += n[1] * fond; v.z += n[2] * fond; const U = [v.ux, v.uy, v.uz], l = Math.hypot(...U), d = fois(U, n); if (d >= 0 || l < 0.5 && d > -0.01 * l) return;
      this.choquer(v, -d); const f = rebond ? 1.8 : 1; v.ux -= f * d * n[0]; v.uy -= f * d * n[1]; v.uz -= f * d * n[2]; if (v.vol) return; // en l'air, le nez ne suit pas
      const dos = v.v < 0 ? Math.PI : 0, F = [R.fx, R.fy, R.fz], G = [-R.rx, -R.ry, -R.rz], nez = a => { const c = Math.cos(a), s = Math.sin(a); this.tournerNez(v, R, F[0] * c + G[0] * s, F[2] * c + G[2] * s, F[1] * c + G[1] * s); this.repere(v); }, angle = V => Math.atan2(fois(V, G), fois(V, F)); // un angle se compte depuis le nez, vers la gauche
      v.charge = 0; if (dos && !rebond && -d / l > 0.7) { v.v *= Math.sqrt(Math.max(0, 1 - (d / l) ** 2)); return; } if (!rebond) { const a = angle(U), b = angle(n) - a, vers = a + (Math.sin(b) < 0 ? -1 : 1) * 3 * DT - dos; v.glisse = this.travers(v, vers); v.v *= Math.sqrt(Math.max(0, 1 - (d / l) ** 2)); nez(vers - v.glisse); return; }
      const e0 = angle([v.ux, v.uy, v.uz]), e = dos ? Math.atan2(-Math.sin(e0), -Math.cos(e0)) : e0, max = GLISSE.angle + 0.35, t = borne(e, -max, max); v.v = (dos ? -1 : 1) * Math.max(Math.min(l, 6), 0.95 * l * Math.cos(Math.min(Math.PI / 2, Math.abs(e - t)))); v.glisse = borne(t, -GLISSE.angle, GLISSE.angle); nez(t - v.glisse); this.cap(v, R); v.ux = R.dx * v.v; v.uy = R.dy * v.v; v.uz = R.dz * v.v;
    }
    cognerToit(v, px, py, pz, q) { // le plafond d'un tunnel : on s'y cogne par-dessous, et de face à ses deux bouts. Dessus, c'est un sol pour les roues : voir socle()
      const de = (x, y, z) => { const X = x - q.mx, Z = z - q.mz, l = X * q.dx + Z * q.dz, e = (Z * q.dx - X * q.dz) / q.ch; return [l, e, y - q.my - q.pente * l + e * q.dev]; }, [l, e, w] = de(v.x, v.y, v.z), a = Math.abs(e), n = CAISSE.nez; if (a > q.r || l < -q.long - (q.debut ? n : 0) || l > q.long + (q.fin ? n : 0)) return;
      const bas = q.H - Math.max(0, a + CAISSE.flanc - (q.r - q.c)) - CARROSSERIE, dessus = e => { const a = Math.abs(e); return Math.max(q.haut - (a > q.plat ? q.chute[e < 0 ? 0 : 1] * (a - q.plat) : 0), Math.abs(l) > q.long ? q.hauts[l < 0 ? 0 : 1] : 0); }, haut = dessus(e);
      if (w <= bas + 0.02 || w >= haut - 0.02) return; const avant = de(px, py, pz); if (avant[2] >= dessus(avant[1]) - MARCHE) return; const dessous = avant[2] <= bas + 0.3, s = l < 0 ? -1 : 1;
      if (!dessous && (q.debut && l < -q.long || q.fin && l > q.long)) {
        const L = q.long * s, X = q.mx + q.dx * L - q.dz * e * q.ch, Y = q.my + q.pente * L - e * q.dev + haut, Z = q.mz + q.dz * L + q.dx * e * q.ch; if ((X - px) * v.pnx + (Y - py) * v.pny + (Z - pz) * v.pnz < MARCHE) return; // elle bascule du bout du toit, elle ne s'y cogne pas
        this.repousser(v, [q.dx * s, 0, q.dz * s], q.long + n - Math.abs(l)); return;
      } if (Math.abs(l) > q.long) return;
      const gx = q.pente * q.dx + q.dev * q.dz, gz = q.pente * q.dz - q.dev * q.dx, k = 1 / Math.hypot(gx, 1, gz), h = !dessous && avant[2] > (bas + haut) / 2 ? 1 : -1; this.repousser(v, [-gx * k * h, k * h, -gz * k * h], (h > 0 ? haut - w : w - bas) * k);
    }
    cognerRond(v, R, px, pz, q) { // poteau, quille ou bumper : le premier contact sur le trajet de ce calcul, vu de trois points de la caisse
      const r = q.r + CAISSE.flanc, dx = v.x - px, dz = v.z - pz, pas = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dz * dz) / 0.4));
      for (let k = 1; k <= pas; k++) for (let u = -1.7; u < 2; u += 1.7) {
        const y = v.y + R.fy * u; if (y > q.y + q.haut || y + CARROSSERIE < q.y) continue;
        const X = v.x + R.fx * u - q.x, Z = v.z + R.fz * u - q.z, f = 1 - k / pas, x = X - dx * f, z = Z - dz * f, d = Math.sqrt(x * x + z * z); if (d >= r || !d) continue;
        const nx = x / d, nz = z / d, fond = Math.max(0, r - X * nx - Z * nz); if (q.rebond) this.rebondir(v, nx, nz, fond); else this.buter(v, nx, nz, fond); return;
      }
    }
    rebondir(v, nx, nz, fond) { // un bumper renvoie la voiture. Au sol, elle garde son sens de marche : elle part au plus en travers, et de face elle perd presque tout
      v.x += nx * fond; v.z += nz * fond; const l = Math.sqrt(v.ux * v.ux + v.uz * v.uz), d = v.ux * nx + v.uz * nz; if (d >= 0) return; this.choquer(v, -d);
      v.ux -= 1.8 * d * nx; v.uz -= 1.8 * d * nz; if (v.vol) return;
      const s = v.v < 0 ? -1 : 1, g = Math.atan2(v.ux * s, v.uz * s) - v.a, e = Math.atan2(Math.sin(g), Math.cos(g)), max = GLISSE.angle + 0.35, t = borne(e, -max, max);
      v.v = s * Math.max(Math.min(l, 6), 0.95 * l * Math.cos(Math.min(Math.PI / 2, Math.abs(e - t)))); v.charge = 0; v.glisse = borne(t, -GLISSE.angle, GLISSE.angle); v.a += t - v.glisse; v.ux = Math.sin(v.a + v.glisse) * v.v; v.uz = Math.cos(v.a + v.glisse) * v.v;
    }
    // Une arche : deux poteaux ronds et un bandeau. Le trajet du calcul est suivi par bouts de 25 cm : même très vite, le poteau est touché du bon côté.
    cognerArche(v, R, px, py, pz, q) {
      const C = CAISSE, m = CARROSSERIE / 2, { A, U, N, bord } = q, F = [R.fx, R.fy, R.fz], D = [R.rx, R.ry, R.rz], H = [v.nx, v.ny, v.nz], nh = fois(N, H);
      for (const s of [-1, 1]) {
        const w = s * (bord + PORTE.rayon), dep = [v.x - px, v.y - py, v.z - pz], pas = Math.max(1, Math.ceil(Math.sqrt(fois(dep, dep)) / 0.25));
        for (let k = 1; k <= pas; k++) { // g : du milieu de la caisse au poteau, à la hauteur de la caisse
          const f = k / pas, g = [0, 1, 2].map(i => (i ? i > 1 ? q.z - pz : q.y - py : q.x - px) + U[i] * w - dep[i] * f - H[i] * m), t = borne(Math.abs(nh) > 0.2 ? -fois(g, H) / nh : -fois(g, N), 0, PORTE.haut); for (let i = 0; i < 3; i++) g[i] += N[i] * t;
          if (Math.abs(fois(g, H)) > m) continue; let a = fois(g, F), b = fois(g, D); const u = a - borne(a, -C.nez, C.nez), e = b - borne(b, -C.flanc, C.flanc), d = Math.sqrt(u * u + e * e); if (d >= PORTE.rayon) continue;
          if (d) { a = u; b = e; } const l = Math.sqrt(a * a + b * b) || 1, n = [0, 1, 2].map(i => -(F[i] * a + D[i] * b) / l); this.repousser(v, n, PORTE.rayon - d + Math.max(0, -fois(dep, n) * (1 - f))); break;
        }
      }
      const de = (x, y, z, B) => (x - q.x) * B[0] + (y - q.y) * B[1] + (z - q.z) * B[2], y1 = de(v.x, v.y, v.z, N), bas = PORTE.haut - CARROSSERIE, haut = PORTE.haut + PORTE.bandeau; if (y1 <= bas || y1 >= haut || Math.abs(de(v.x, v.y, v.z, U)) > bord + PORTE.rayon * 2) return;
      const l1 = de(v.x, v.y, v.z, A), l = Math.abs(fois(F, A)) * C.nez + Math.abs(fois(D, A)) * C.flanc + PORTE.epais / 2, y0 = de(px, py, pz, N), s = de(px, py, pz, A) < 0 ? -1 : 1; if (l1 * s >= l) return;
      if (y0 <= bas + 0.05) this.repousser(v, N.map(q => -q), y1 - bas); else if (y0 >= haut - 0.05) this.repousser(v, N, haut - y1); else this.repousser(v, A.map(q => q * s), Math.min(2, l - l1 * s)); // par-dessous, par-dessus, ou de face
    }
    travers(v, e) { // l'angle qui reste après un choc, e étant celui entre la sortie et le nez : aucun, sauf de travers sur la glace, où le nez revient peu à peu
      if (!v.glisse || v.large === GLISSE.angle * this.auto.derapage) return 0;
      const g = Math.atan2(Math.sin(e), Math.cos(e)); return borne(g - borne(g, -3 * DT, 3 * DT), -GLACE.angle, GLACE.angle);
    }
    choquer(v, force) { // elle percute quelque chose de solide, à `force` m/s ; l'effleurer ne compte pas. Un choc par seconde au plus : rester collée à un mur continue de coûter
      if (force > CHOC && this.t >= v.tChoc + 1) { v.chocs++; v.tChoc = this.t; v.percute = !!this.o.choc; }
    }
    repousser(v, n, fond) { // comme buter(), dans une direction qui peut monter
      v.x += n[0] * fond; v.y += n[1] * fond; v.z += n[2] * fond; const h = Math.hypot(n[0], n[2]); if (h > 0.5) { const a = v.a; this.buter(v, n[0] / h, n[2] / h, 0); if (v.vol) v.a = a; return; } // en l'air, le nez ne suit pas
      const d = v.ux * n[0] + v.uy * n[1] + v.uz * n[2]; if (d >= 0) return; if (n[1] < 0) this.choquer(v, -d); v.ux -= d * n[0]; v.uy -= d * n[1]; v.uz -= d * n[2]; if (!v.vol) v.v = Math.sqrt(v.ux * v.ux + v.uy * v.uy + v.uz * v.uz);
    }
    // Contre un mur, (nx, nz) vers l'extérieur : ce qui allait dedans est perdu, le reste glisse le long, et le nez se tourne vers la sortie (l'arrière, en marche arrière).
    buter(v, nx, nz, fond) {
      v.x += nx * fond; v.z += nz * fond; const l = Math.sqrt(v.ux * v.ux + v.uz * v.uz), d = v.ux * nx + v.uz * nz; if (d >= 0 || l < 0.5 && d > -0.01 * l) return; // à peine touché, et déjà arrêtée par le bout de mur d'à côté : se tourner vers le peu de vitesse qui reste la mettrait en travers d'un coup
      const r = Math.atan2(v.ux, v.uz), droit = -d / l, cote = Math.sin(r) * nz - Math.cos(r) * nx; this.choquer(v, -d);
      v.ux -= d * nx; v.uz -= d * nz; v.charge = 0; if (v.v < 0 && droit > 0.7) { v.v *= Math.sqrt(Math.max(0, 1 - droit * droit)); return; } // en marche arrière, de dos contre un mur : elle s'arrête, sans se tourner
      let vers = r - (cote < 0 ? -1 : 1) * 3 * DT; if (v.v < 0) vers = v.a + Math.atan2(-Math.sin(vers - v.a), -Math.cos(vers - v.a)); v.glisse = this.travers(v, vers - v.a); v.a = vers - v.glisse; v.v *= Math.sqrt(Math.max(0, 1 - droit * droit));
    }
    rejoindre(v, m) { // la voiture retrouve la route au morceau m
      const p = this.piste; let s = m - v.idx; if (!p.liens) { if (s > p.n / 2) s -= p.n; else if (s < -p.n / 2) s += p.n; }
      if (s > 0 && p.liens) for (const [a, b] of p.liens) if (a >= v.idx - 8 && b <= m + 8) s -= b - a; // passer d'une route à la suivante n'est pas un raccourci
      if (Math.abs(s) <= 8) { if (p.liens) v.idx = m; return; } // elle n'avait pas quitté cette partie de la route
      v.idx = m; if (s > 0) { v.raccourcis++; v.coupe += s * p.pas; }
    }
    eliminer(v, sorti) { v.mort = this.t; v.sorti = sorti; this.vivantes--; }
    bilan(v) { // ce que reçoit la fonction recompense
      const t = v.mort || v.arrivee || this.t;
      return { distance: v.dist, tours: v.tours, temps: t, vitesseMoyenne: v.dist / t * 3.6, vitesseMax: v.vMax * 3.6, meilleurTour: v.meilleurTour, sorti: v.sorti, arrete: !!v.mort && !v.sorti && !v.percute, ecartMoyen: v.sommeEcart / t, longueur: this.piste.L,
        pointsZones: v.ptsZones, zonesVertes: v.zPlus, zonesRouges: v.zMoins, coupsDeVolant: v.coups / 2, chocs: v.chocs,
        plusLongVol: v.plusLongVol, raccourcis: v.raccourcis, metresCoupes: v.coupe,
        avance: v.arrivee ? v.dist * (this.o.duree / v.arrivee - 1) : 0 }; // mètres qu'elle aurait encore faits à la même allure : sans eux, toutes les arrivées se vaudraient
    }
    classement() {
      return this.voitures.slice().sort((a, b) => (a.arrivee || 1e9) - (b.arrivee || 1e9) || b.dist - a.dist);
    }
  }
  const dureeAuto = (p, tours = 1) => Math.max(borne(Math.round(p.L / 13), 25, 100), Math.round(p.L * tours / 25));
  function rejouer(piste, auto, cerveau, tour, options) { // refait le tour n° `tour` d'une IA, seule en piste depuis le départ : son temps, 0 si elle ne le finit pas
    const m = new Monde(piste, auto, [cerveau], options), v = m.voitures[0]; while (!m.fini && v.tours < tour) m.pas(); return v.tours >= tour ? v.dernierTour : 0;
  }
  // Ce que l'évolution retient de chaque voiture, une fois la génération finie.
  const resumer = m => m.voitures.map(v => ({ cerveau: v.cerveau, dist: v.dist, tours: v.tours, meilleurTour: v.meilleurTour, numeroMeilleur: v.numeroMeilleur, raccourcis: v.raccourcis, coupe: v.coupe, bilan: m.bilan(v) }));
  const essayer = (piste, auto, cerveaux, options) => { const m = new Monde(piste, auto, cerveaux, { ...options, epaves: false }); while (!m.fini) m.pas(); return resumer(m); }; // une génération entière, d'un coup. Les voitures ne se touchent pas : par petits groupes, chacune fait exactement la même course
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
    { nom: 'Façon Hockolicious : sauts et technique', largeur: 16, sauts: true, points: [[-179,146,0], [-78,148,0], [-17,148,0], [22,148,5,1], [59,148,0], [146,143,0], [224,121,1], [244,67,3], [193,34,5], [118,40,7], [56,65,9], [-2,59,10], [-36,22,12], [-4,-15,13], [67,-22,14], [140,-17,14], [213,-34,12], [230,-101,10], [157,-140,9], [78,-140,9], [39,-140,13,1], [2,-140,8], [-78,-137,5], [-157,-146,3], [-213,-106,2], [-179,-56,2], [-112,-50,4], [-84,0,5], [-123,50,4], [-202,45,2], [-269,67,0], [-263,129,0]] },
    { nom: 'Façon Deep Dip : la spirale', largeur: 13, sauts: [0.2, 0.88], points: [[-70,128,1], [-140,125,0], [-200,95,2], [-218,45,6], [-190,3,12], [-130,-8,18], [-75,-8,22], [-16,-26,24], [8,-32,23], [31,-19,21.9], [38,9,20.9], [22,36,19.9], [-11,44,18.9], [-42,25,17.9], [-50,-12,16.8], [-29,-47,15.8], [14,-57,14.8], [52,-32,13.8], [63,15,12.7], [35,58,11.7], [-16,69,10.7], [-63,39,9.7], [-75,-18,8.6], [-42,-68,7.6], [19,-81,6.6], [74,-45,5.6], [87,21,4.5], [48,79,3.5]] },
    { nom: 'Le serpent volant', largeur: 15, sauts: [0.16, 0.62], points: [[-240,130,0], [-290,80,4], [-300,10,14], [-280,-55,25], [-225,-65,47], [-165,-74,49.5], [-144,-67,47], [-122,-53,47], [-101,-46,44.5], [-80,-53,42], [-58,-67,42], [-37,-74,39.5], [-16,-67,37], [6,-53,37], [27,-46,34.5], [48,-53,32], [70,-67,32], [91,-74,29.5], [112,-67,27], [134,-53,27], [155,-46,24.5], [176,-53,22], [198,-67,22], [219,-74,19.5], [240,-67,17], [262,-53,17], [283,-46,14.5], [304,-53,12], [326,-67,12], [347,-74,9.5], [408,-38,6], [438,20,2], [405,90,0], [320,124,0], [200,130,0], [60,132,0], [-100,132,0]] },
    // Faits avec les pièces de l'éditeur
    { nom: 'De A à B : toutes les pièces', largeur: 15, sauts: true, ouvert: true, elements: [{ t: 'cp', u: 8, e: 0, l: 0 }, { t: 'turbo', u: 11, e: 0, l: 6 }, { t: 'cp', u: 21, e: 0, l: 0 }, { t: 'bloc', u: 39, e: -3.5, l: 3 }, { t: 'bloc', u: 40.2, e: 3.5, l: 3 }, { t: 'cp', u: 41, e: 0, l: 0 }, { t: 'turbo', u: 47.5, e: 4, l: 5 }],
      points: [[-260,-120,0], [-225,-120,0], [-190,-120,0], [-155,-120,0], [-120,-120,0], [-85,-120,0], [-60,-126.7,0,0,-35], [-41.7,-145,0,0,-35], [-35,-170,0,0,-35], [-41.7,-195,0,0,-35], [-60,-213.3,0,0,-35], [-94.6,-233.3,0], [-120.6,-248.3,0], [-146.6,-263.3,0], [-173.3,-278.7,6,1], [-213.2,-301.8,0], [-237.5,-315.8,0], [-263.5,-330.8,0], [-289.5,-345.8,0,2], [-309.6,-365.9,0,2], [-317,-393.4,0,2], [-309.6,-420.9,0,2], [-289.5,-441.1,0,2], [-262,-448.4,0,2], [-227,-448.4,0,2], [-192,-448.4,0], [-164.5,-441,1.5,0,20], [-144.4,-420.9,3,0,20], [-137,-393.4,4.5,0,20], [-144.4,-365.9,6,0,20], [-164.5,-345.8,7.5,0,20], [-192,-338.4,9,0,20], [-219.5,-345.8,10.5,0,20], [-239.6,-365.9,12,0,20], [-247,-393.4,13.5,0,20], [-239.6,-420.9,15,0,20], [-219.5,-441,16.5,0,20], [-192,-448.4,18,0,20], [-157,-448.4,18], [-122,-448.4,18], [-82,-448.4,18], [-42,-448.4,18,3], [-7,-457.8,18,3], [18.6,-483.4,18,3], [44.2,-509,18,3], [79.2,-518.4,18], [114.2,-518.4,14], [149.2,-518.4,10], [189.2,-518.4,6.7], [229.2,-518.4,3.3], [269.2,-518.4,0]] },
    { nom: "L'anneau relevé", largeur: 15, elements: [{ t: 'turbo', u: 2.5, e: 4.5, l: 5 }, { t: 'cp', u: 7, e: 0, l: 0 }, { t: 'bloc', u: 12, e: -1, l: 5 }, { t: 'cp', u: 16, e: 0, l: 0 }],
      points: [[-100,-70,0], [-60,-70,0], [-20,-70,0], [20,-70,0], [60,-70,0], [90,-78,0,0,-40], [112,-100,0,0,-40], [120,-130,0,0,-40], [112,-160,0,0,-40], [90,-182,0,0,-40], [60,-190,0,0,-40], [28,-190,0,0,0,20], [-4,-190,0,0,0,24], [-36,-190,0,0,0,20], [-68,-190,0], [-100,-190,0], [-130,-182,0,0,-40], [-152,-160,0,0,-40], [-160,-130,0,0,-40], [-152,-100,0,0,-40], [-130,-78,0,0,-40]] }
  ];
  const AUTO = { vitesseMax: 60, acceleration: 12, freinage: 20, adherence: 18, volant: 5, herbe: 0.7, cotes: 0, derapage: 1 };

  G.Sim = { bombe, detacher, BRANCHE, CARROSSERIE, CUBES, BARRIERE, PLAQUES, DEHORS, TUNNELS, TOIT, DECORS, RANGEE, TRIBUNE, DALLE, SUPER, REACTEUR, placerMobile, PORTE, ROUES, CAISSE, BORDURE, piliers, surface, lieu, equerre, lateral, RAIDE, MUR, DT, PORTEE, DEVANT, GRAVITE, SOLS, TURBO, CIRCUITS, AUTO, creerPiste, rayon, bord, ecart, hauteur, anglesVue, cerveauNeuf, ouvrirHerbe, penser, familles, evoluer, Monde, dureeAuto, rejouer, resumer, essayer, recompense, morceau, rangerZones, borne, LOOPING, TRAINEE, cap, enMur, devant };
  if (typeof module !== 'undefined') module.exports = G.Sim;
})(typeof window !== 'undefined' ? window : globalThis);
