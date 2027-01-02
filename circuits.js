/* Les circuits tout faits de la fenêtre Circuits, écrits comme on les construit dans l'éditeur : une pièce après l'autre.
   Leurs points ne sont calculés que quand on les demande. Aucun accès à la page ici : ce fichier tourne aussi sous Node (voir test-circuits.js). */
'use strict';
(function (G) {
  const S = G.Sim || require('./sim.js'), Ed = G.Editeur || require('./editeur.js');
  const TERRE = 2, GLACE = 3, BOUE = 4, SABLE = 6, NEIGE = 7, PLASTIQUE = 8, BOIS = 9, AIMANT = 10, GAUCHE = -1;

  // La route en construction. Chaque méthode ajoute une pièce, ou change la dernière : son sol, sa largeur, ce qui est posé dessus.
  function route(P) {
    let de = 0; const elements = [], cubes = [], suite = f => { de = P.length - 1; P = f(P); return r; };
    const r = {
      droite: (longueur, montee = 0) => suite(P => Ed.ligne(P, { longueur, montee })),
      virage: (angle, rayon, o = {}) => suite(P => Ed.virage(P, { angle, rayon, ...o })), // angle positif : à droite ; o : { montee, devers }
      relief: (nom, o) => suite(P => Ed.relief(P, Ed.PROFILS[nom](o))),
      // Un relief à la demande : [distance depuis ici, hauteur en plus, 1 si un vide commence là, écart à droite, dévers, largeur]. À la fin, la route reprend la direction d'ici.
      profil: l => suite(P => { const n = P.length, Q = Ed.relief(P, [[0, 0], ...l]); l.forEach(([, , , , devers = 0, large = 0], j) => { Q[n + j][4] = devers; Q[n + j][5] = large; }); return Q; }),
      // La route part en biais : en allant tout droit, la voiture sort par le côté. Ses roues de ce côté quittent le bord les premières et elle part en vrille, toujours à la même vitesse : c'est la hauteur de la chute qui décide où elle en est en arrivant. sens 1 : vrille à droite
      tonneau: (sens, bas = -52) => r.profil([[10, 2], [20, 4, 0, -1.5 * sens], [50, 10, 0, -7 * sens], [85, 17, 1, -14 * sens], [170, bas, 0, -4 * sens, 0, 24], [240, bas - 1, 0, -4 * sens, 0, 24], [300, bas - 1, 0, -4 * sens]]).fond(7), // un tour complet
      fond: n => r.pose('freins', 0.3 / n, { l: 22 }).pose('freins', 2.4 / n, { l: 22 }).pose('mur', 3.9 / n, { a: 90, l: 15, h: 3 }), // plus de freins, donc rien pour arrêter la vrille en l'air ; et un mur ferme le bout de la route en biais : on ne sort que par le côté
      bascule: sens => r.profil([[10, 0], [20, 0, 0, -1.5 * sens], [55, 0, 0, -7 * sens], [90, 0, 1, -14 * sens], [95, -13.3, 0, 0, 45 * sens, 16], [150, -13.3, 0, 0, 45 * sens, 16], [200, -10.4, 0, 0, 22 * sens, 16], [250, -10]]).fond(8), // un quart de tour, pour se poser sur une route penchée juste à côté, plus bas
      penche: (devers, trou = 40) => r.profil([[40, 2], [70, 5, 0, 0, devers], [90, 9, 1, 0, devers], [90 + trou, 8, 0, 0, devers], [125 + trou, 4, 0, 0, devers], [165 + trou, 0]]), // en l'air elle garde l'inclinaison du décollage : la réception est penchée pareil
      piece: (nom, o, sens = 1) => suite(P => Ed.composees[nom](P, o, sens)),
      sol: n => { P = P.map((q, i) => i < de || i === P.length - 1 || q[3] === 1 ? q : [...q.slice(0, 3), n, q[4] || 0, q[5] || 0, ...q.slice(6)]); return r; },
      large: l => { P = P.map((q, i) => i <= de ? q : [...q.slice(0, 3), q[3] || 0, q[4] || 0, l]); return r; },
      genre: (barrieres, bosse = 0) => { P = P.map((q, i) => i < P.length - 1 ? q : Ed.avecGenre(q, [barrieres, bosse])); return r; }, // à partir d'ici, et pour la suite
      pose: (t, f = 0.5, o = {}) => { const [l] = Ed.TAILLES[t]; elements.push({ t, u: +(de + f * (P.length - 1 - de)).toFixed(2), e: 0, l, ...(Ed.HAUTS[t] ? { h: Ed.HAUTS[t][0] } : {}), ...(Ed.VITESSES[t] ? { v: Ed.VITESSES[t][0] } : {}), ...o }); return r; }, // f : où sur la dernière pièce, de 0 à 1 ; o.e : écart à droite du milieu
      bloc: (t, f = 0.5, o = {}) => { cubes.push({ t, u: de + f * (P.length - 1 - de), ...o }); return r; }, // un bloc cubique, son milieu à o.e mètres à droite de la route. Sans hauteur donnée, il monte jusqu'à elle
      cp: () => r.pose('cp', 1),
      fin: boucle => ({ P: boucle ? Ed.fermer(P) : P, elements, cubes })
    };
    return r;
  }
  function placer({ t, u, e = 0, ...o }, P) { // le coin et la taille d'un bloc posé sous la route, ou à côté
    const i = Math.min(P.length - 2, Math.max(0, Math.floor(u - 1))), f = u - 1 - i, A = P[i], B = P[i + 1], m = j => A[j] + (B[j] - A[j]) * f, X = B[0] - A[0], Z = B[1] - A[1], L = Math.hypot(X, Z), [l, p, h] = Ed.CUBES[t], q = { t, y: 0, l, p, h: Math.abs(e) < 8 ? Math.max(1, Math.floor(m(2) - (o.y || 0) - (A[2] === B[2] ? 0 : Math.abs(B[2] - A[2]) / L * Math.max(o.l || l, o.p || p) / 2 + 1.6))) : h, ...o };
    return { ...q, x: m(0) - Z / L * e - q.l / 2, z: m(1) + X / L * e - q.p / 2 };
  }
  // Un lac aux bords carrés, sur une grille de 40 m à partir du coin (x, z) : un # par bassin.
  const lac = (x, z, l) => l.flatMap((s, j) => [...s].flatMap((c, i) => c === '#' ? [{ t: 'bassin', x: x + i * 40, z: z + j * 40 }] : [])), blocs = l => l.map(([t, x, z, y, l, p, h, c]) => ({ t, x, z, y, l, p, h, c }));
  const circuit = (nom, f, o = {}) => { let c; return { nom, get complet() { // o : largeur, sauts, ouvert
    if (!c) { let e, b; const F = Ed.bloc(P => { const r = f(route(P)).fin(!o.ouvert); e = r.elements; b = r.cubes; return r.P; }); c = { nom, largeur: 14, sauts: false, ouvert: false, doux: true, bords: true, ...o, points: F.points, elements: Ed.lireElements(e.map(q => ({ ...q, u: q.u - 1 }))), cubes: Ed.lireCubes([...b.map(q => placer(q, F.points)), ...(o.cubes || [])]) }; } return c; } }; }; // bloc() ajoute un point avant le départ, puis l'enlève

  const GROUPES = {
    'À fond': [
      circuit('Ovale de vitesse', r => r.droite(160).pose('turbo', 0.6).virage(180, 95, { devers: 40 }).cp().droite(320).pose('turbo', 0.3).pose('turbo', 0.7).virage(180, 95, { devers: 40 }).cp().droite(130), { largeur: 20 }),
      circuit('Autoroute', r => r.droite(180).pose('turbo').virage(60, 160).virage(-90, 130).cp().droite(140).pose('super').virage(150, 110, { devers: 25 }).droite(120).cp().virage(-60, 130).droite(160).pose('turbo').virage(120, 100, { devers: 25 }).cp().droite(180), { largeur: 22 }),
      circuit('La catapulte', r => r.droite(90).pose('super', 0.7).relief('tremplin', { hauteur: 9, trou: 70 }).droite(80).cp().virage(90, 80, { devers: 30 }).droite(90).pose('super', 0.6).relief('tremplin', { hauteur: 10, trou: 90 }).droite(80).cp().virage(-60, 90, { devers: 25 }).droite(100).pose('super').relief('falaise', { hauteur: 14, trou: 80 }).droite(80), { largeur: 18, sauts: true, ouvert: true }),
      circuit('Pied au plancher', r => r.droite(120).pose('freins', 0.8).virage(80, 110, { devers: 30 }).droite(80).virage(-70, 90, { devers: 30 }).cp().droite(120).pose('regule', 0.7).virage(110, 90, { devers: 30 }).droite(100).cp().virage(60, 70, { devers: 20 }).droite(80).pose('turbo').virage(90, 90, { devers: 30 }), { largeur: 18 })
    ],
    'Technique': [
      circuit('Angles droits', r => r.droite(60).piece('zigzag', { nombre: 4, longueur: 45, rayon: 28 }).droite(50).cp().virage(90, 30).droite(60).virage(90, 30).droite(60).cp().piece('zigzag', { nombre: 4, longueur: 45, rayon: 28 }, GAUCHE).droite(60), { largeur: 18 }),
      circuit('Le serpentin', r => r.droite(70).piece('serpentin', { nombre: 5, longueur: 90, rayon: 32 }).cp().droite(60).virage(90, 40).droite(280).cp(), { largeur: 18 }),
      circuit('Route de montagne', r => r.droite(60).piece('lacets', { nombre: 3, longueur: 90, rayon: 40, montee: 10 }).cp().droite(40).virage(-90, 45).droite(80).virage(-90, 50, { devers: 20 }).cp().droite(190, -25).virage(-90, 65, { devers: 25 }).droite(60), { largeur: 18 }),
      circuit('Large puis étroit', r => r.droite(50).piece('entonnoir', { longueur: 110, large: 30, etroit: 8 }).virage(90, 35).cp().piece('retrecie', { longueur: 60, largeur: 7 }).virage(90, 40).droite(40).piece('retrecie', { longueur: 90, largeur: 28 }).pose('turbo').virage(60, 40).cp().virage(-40, 40).droite(40)),
      circuit('Le trèfle', r => { r.droite(20); for (let k = 0; k < 4; k++) r.piece('croisee', { rayon: 45, hauteur: 9 }).cp().droite(k < 3 ? 120 : 65, -9); return r; })
    ],
    'Sauts': [
      circuit('Les gradins', r => r.droite(80).relief('gradins', { hauteur: 4, trou: 22, nombre: 3 }).droite(40).cp().virage(180, 60, { devers: 20 }).droite(60).relief('sauts', { hauteur: 4, trou: 26, nombre: 2 }).droite(30).relief('vagues', { hauteur: 2, nombre: 3 }).droite(90).cp().virage(180, 60, { devers: 20 }), { largeur: 17, sauts: true }),
      circuit("D'île en île", r => r.droite(80).relief('ilots', { hauteur: 6, trou: 18, nombre: 3 }).droite(40).cp().virage(120, 60).droite(80).relief('ilots', { hauteur: 6, trou: 20, nombre: 2 }).cp().virage(90, 60).droite(60), { largeur: 17, sauts: true }),
      circuit('Saut du canyon', r => r.droite(110).pose('turbo', 0.8).relief('falaise', { hauteur: 14, trou: 60 }).droite(60).cp().virage(-90, 60, { devers: 25 }).droite(80).relief('pontCoupe', { hauteur: 9, trou: 30, longueur: 40 }).cp().virage(-60, 70, { devers: 25 }).droite(80).relief('perche', { hauteur: 7, trou: 35, longueur: 45 }).droite(60), { largeur: 17, sauts: true, ouvert: true }),
      circuit('Montagnes russes', r => r.droite(70).relief('montagnes', { hauteur: 13 }).droite(30).cp().virage(90, 60, { devers: 25 }).relief('vagues', { hauteur: 2, nombre: 4 }).virage(90, 60, { devers: 25 }).cp().droite(40).relief('plongeon', { hauteur: 18 }).droite(30).virage(90, 60, { devers: 25 }).cp(), { largeur: 16, sauts: true }),
      circuit('Virages volants', r => r.droite(80).piece('sautVirage', { angle: 45, rayon: 70, trou: 26, hauteur: 5 }).droite(70).cp().piece('sautVirage', { angle: 45, rayon: 70, trou: 26, hauteur: 5 }).droite(80).piece('sautDecale', { hauteur: 5, trou: 34, decalage: 10, tourne: 10 }).droite(70).cp().piece('sautVirage', { angle: 45, rayon: 70, trou: 26, hauteur: 5 }), { largeur: 18, sauts: true })
    ],
    'Précision et vrilles': [
      circuit('Le tonneau', r => r.droite(60).droite(240, 53).tonneau(1).cp().droite(80).virage(-60, 120, { devers: 20 }).droite(60), { largeur: 14, sauts: true, strict: true, ouvert: true }),
      circuit('Double tonneau', r => r.droite(60).droite(240, 53).tonneau(1).cp().droite(80).virage(-90, 120, { devers: 20 }).droite(240, 53).tonneau(1).cp().droite(100), { largeur: 14, sauts: true, strict: true, ouvert: true }),
      circuit('La bascule', r => r.droite(60).droite(200, 30).droite(70).bascule(1).cp().droite(110).bascule(1).cp().droite(110).bascule(1).cp().droite(80), { largeur: 14, sauts: true, strict: true, ouvert: true }),
      circuit('Sauts penchés', r => r.droite(70).penche(30).cp().virage(180, 60, { devers: 20 }).droite(50).penche(-30).droite(90).cp().virage(180, 60, { devers: 20 }), { largeur: 14, sauts: true }),
      circuit("Le chas de l'aiguille", r => r.droite(80).relief('tremplin', { hauteur: 5, trou: 30 }).large(9).droite(50).pose('tunnel', 0.5, { l: 40, h: 6 }).cp().virage(90, 50).droite(40).relief('perche', { hauteur: 6, trou: 30, longueur: 60 }).large(9).pose('anneaux', 0.6, { l: 36, h: 7 }).cp().virage(90, 50).droite(70).pose('passage', 0.6, { l: 5 }).relief('tremplin', { hauteur: 5, trou: 30 }).large(9).droite(40).pose('verre', 0.5, { l: 40, h: 6 }).cp().virage(90, 50), { largeur: 12, sauts: true }),
      circuit('Pas japonais', r => r.droite(70).profil([[45, 8], [70, 9, 1, 0, 0, 9], [86, 8, 0, 3, 0, 9], [112, 9, 1, 3, 0, 9], [128, 8, 0, -1, 0, 9], [154, 9, 1, -1, 0, 9], [170, 8, 0, 3, 0, 9], [196, 9, 1, 3, 0, 9], [212, 8, 0, 0, 0, 9], [240, 8, 0, 0], [290, 0]]).cp().virage(180, 60, { devers: 15 }).droite(390).cp().virage(180, 60, { devers: 15 }), { largeur: 14, sauts: true, strict: true }),
      circuit('La poutre', r => r.droite(70).droite(60, 12).large(6).virage(40, 50).virage(-80, 50).cp().virage(40, 50).droite(40).relief('tremplin', { hauteur: 3, trou: 18 }).droite(50).cp().virage(60, 45).virage(-60, 45).droite(30).relief('tremplin', { hauteur: 3, trou: 18 }).droite(40).cp().droite(60, -12).large(12).droite(40), { largeur: 12, sauts: true, strict: true, ouvert: true }),
      circuit('Le cascadeur', r => r.droite(60).droite(240, 53).tonneau(1).cp().droite(80).virage(-90, 110, { devers: 20 }).droite(40).penche(30).cp().virage(-90, 110, { devers: 20 }).droite(90).pose('turbo', 0.5).relief('tremplin', { hauteur: 6, trou: 50 }).droite(90).pose('verre', 0.5, { l: 60 }).droite(40), { largeur: 14, sauts: true, strict: true, ouvert: true })
    ],
    'Acrobaties': [
      circuit('Les murs', r => r.droite(90).pose('turbo', 0.6).piece('paroisAlternees', { nombre: 2, longueur: 50, devers: 75 }).cp().droite(40).virage(180, 60, { devers: 30 }).cp().droite(80).pose('turbo').piece('mur', { longueur: 60, devers: 90 }).droite(60), { largeur: 15 }),
      circuit('Le grand mur', r => r.droite(120).pose('turbo', 0.6).piece('mur', { angle: 180, rayon: 70, devers: 90 }).cp().droite(190).pose('turbo', 0.5).piece('mur', { angle: 180, rayon: 70, devers: 90 }).cp(), { largeur: 15 }),
      circuit('Double colimaçon', r => r.droite(50).virage(540, 60, { montee: 24, devers: 20 }).cp().droite(80).virage(-540, 60, { montee: -24, devers: 25 }).cp().droite(60), { largeur: 18, ouvert: true }),
      circuit('Les vrilles', r => r.droite(70).piece('vrille', { angle: 40, longueur: 160 }).cp().virage(180, 55, { devers: 35 }).droite(110).pose('turbo').piece('vrille', { angle: 45, longueur: 180 }, GAUCHE).cp().virage(180, 55, { devers: 35 }), { largeur: 15 }),
      circuit('Toboggan géant', r => r.droite(40).piece('toboggan', { hauteur: 24, rayon: 38, devers: 35 }).cp().droite(60).virage(90, 45).droite(40).piece('colimacon', { hauteur: 24, tours: 1.5, rayon: 40, devers: 30 }, GAUCHE).cp().droite(70), { largeur: 14, ouvert: true })
    ],
    'Obstacles': [
      circuit('Slalom', r => r.droite(150).pose('quilles', 0.6, { l: 90 }).virage(120, 50).droite(120).pose('quilles', 0.5, { l: 72 }).cp().virage(60, 50).droite(100).pose('poteau', 0.4).virage(90, 50).cp(), { largeur: 18 }),
      circuit('Le flipper', r => r.droite(150).pose('bumper', 0.4, { e: -5 }).pose('bumper', 0.6, { e: 5 }).pose('bumper', 0.8).virage(90, 55).droite(100).cp().pose('bumper', 0.3, { e: 4 }).pose('bumper', 0.7, { e: -4 }).virage(90, 55).droite(130).pose('turbo', 0.2).pose('bumper', 0.6, { e: -6 }).pose('bumper', 0.6, { e: 6 }).cp().virage(90, 55), { largeur: 22 }),
      circuit('Les moulins', r => r.droite(150).pose('tourniquet', 0.6, { l: 11, v: 8 }).virage(180, 60).droite(120).cp().pose('tourniquet', 0.4, { l: 11, v: -8 }).droite(110).pose('mobile', 0.6, { l: 7, v: 7 }).cp().virage(180, 60), { largeur: 20 }),
      circuit('Chantier', r => r.droite(170).pose('chicanes', 0.6, { l: 80 }).virage(90, 45).droite(110).pose('passage', 0.6, { l: 8 }).cp().virage(90, 45).droite(150).pose('barrieres', 0.5, { l: 100 }).pose('bloc', 0.4, { e: -4 }).pose('bloc', 0.65, { e: 4 }).cp().virage(90, 45), { largeur: 18 })
    ],
    'Glace, terre et sable': [
      circuit('La patinoire', r => r.droite(90).virage(90, 70).sol(GLACE).droite(60).cp().virage(90, 80).sol(GLACE).droite(120).sol(GLACE).virage(90, 70).cp().droite(60), { largeur: 24 }),
      circuit('Rallye', r => r.droite(70).virage(70, 60).sol(TERRE).relief('vagues', { hauteur: 1.5, nombre: 2 }).sol(TERRE).virage(-60, 50).sol(TERRE).cp().droite(70).sol(BOUE).virage(120, 50).sol(TERRE).relief('tremplin', { hauteur: 4, trou: 25 }).sol(TERRE).droite(50).cp().virage(60, 60).sol(TERRE).relief('rafale', { hauteur: 0.6, nombre: 5 }).sol(TERRE).virage(-50, 60).sol(TERRE).droite(60).sol(TERRE), { largeur: 18, sauts: true }),
      circuit("Station d'hiver", r => r.droite(50).droite(120, 22).virage(90, 60).cp().virage(-120, 60, { montee: -7, devers: 20 }).sol(NEIGE).droite(70, -5).sol(NEIGE).virage(150, 60, { montee: -6, devers: 20 }).sol(NEIGE).cp().droite(60, -4).sol(NEIGE).droite(50).sol(GLACE).droite(60), { largeur: 20, ouvert: true }),
      circuit('Désert', r => r.droite(90).pose('turbo').virage(100, 80).sol(SABLE).relief('vagues', { hauteur: 2, nombre: 3 }).cp().virage(-70, 70).sol(SABLE).droite(70).pose('turbo').virage(150, 70).sol(SABLE).droite(100).cp().virage(-50, 80).sol(SABLE).relief('bosse', { hauteur: 4, longueur: 80 }).sol(SABLE), { largeur: 20 }),
      circuit('Piste en plastique', r => r.droite(100).sol(PLASTIQUE).pose('turbo').virage(180, 60, { devers: 25 }).sol(PLASTIQUE).cp().relief('bosse', { hauteur: 5, longueur: 80 }).sol(PLASTIQUE).virage(-90, 45).sol(BOIS).droite(50).sol(BOIS).virage(180, 45, { devers: 15 }).sol(BOIS).cp().droite(80).sol(PLASTIQUE), { largeur: 16 })
    ],
    'Sur la glace': [
      circuit('Anneau de glace', r => r.droite(90).sol(GLACE).virage(180, 65).sol(GLACE).cp().droite(180).sol(GLACE).virage(180, 65).sol(GLACE).cp().droite(60).sol(GLACE), { largeur: 26 }),
      circuit('Virages verglacés', r => r.droite(90).virage(90, 60).sol(GLACE).droite(110).cp().virage(90, 60).sol(GLACE).droite(60).virage(-90, 60).sol(GLACE).droite(50).cp().virage(90, 60).sol(GLACE).droite(60).virage(90, 60).sol(GLACE).droite(280).cp().virage(90, 60).sol(GLACE).droite(60), { largeur: 24 }),
      circuit('Lac gelé', r => { for (let k = 0; k < 3; k++) r.droite(k ? 80 : 40).sol(GLACE).pose('sapin', 0.4, { e: -24 }).pose('sapin', 0.6, { e: -30, h: 17 }).virage(180, 60).sol(GLACE).cp().virage(-60, 70).sol(GLACE); return r; }, { largeur: 26 }),
      circuit('Première glisse', r => r.droite(100).virage(50, 120).sol(GLACE).droite(60).cp().virage(-80, 110).sol(GLACE).droite(60).cp().virage(90, 90).sol(GLACE).droite(80).cp().virage(-60, 80).sol(GLACE).droite(80), { largeur: 24, ouvert: true }),
      circuit('Le flocon', r => { for (let k = 0; k < 6; k++) { r.droite(k ? 60 : 20).sol(GLACE).virage(-60, 60).sol(GLACE).droite(30).sol(GLACE).virage(120, 60).sol(GLACE); if (k % 2) r.cp(); } return r; }, { largeur: 26 }),
      circuit('Piste de bobsleigh', r => { // une gouttière de glace : route creuse de 4 m, le maximum, avec des barrières en haut des bords
        const v = (angle, rayon, montee) => r.virage(angle, rayon, { montee, devers: 15 }).sol(GLACE), d = (l, montee) => r.droite(l, montee).sol(GLACE);
        r.genre(1).droite(50).genre(1, -4); d(100, -10); v(-120, 55, -7).cp(); d(40, -4); v(160, 50, -9); d(60, -5).pose('verre', 0.5, { l: 50 }).cp(); v(-180, 55, -9); d(50, -4); v(120, 50, -6).cp(); d(40, -3); v(-70, 50, -3); v(70, 50, -3); d(60, -2);
        return r.genre(1).droite(60); }, { largeur: 14, ouvert: true }),
      circuit('La banquise', r => r.droite(90).relief('ilots', { hauteur: 6, trou: 16, nombre: 3 }).sol(GLACE).droite(70).cp().virage(90, 65).droite(50).sol(GLACE).relief('tremplin', { hauteur: 4, trou: 24 }).sol(GLACE).droite(50).cp().virage(90, 65).droite(80).relief('ilots', { hauteur: 6, trou: 16, nombre: 3 }).sol(GLACE).droite(80).cp().virage(90, 65), { largeur: 22, sauts: true, cubes: [-212, 92].flatMap(x => lac(x, -100, Array(5).fill('###'))) }),
      circuit('Un pas sur deux', r => { const pas = (n, angle) => { for (let k = 0; k < n; k++) r.virage(angle, 60).sol(k % 2 ? 0 : GLACE); return r; }; r.droite(120); pas(6, 30).cp(); r.droite(60); pas(3, -30); pas(6, 30).cp(); r.droite(120); return pas(3, 30).cp(); }, { largeur: 20 }),
      circuit('Le curling', r => r.droite(70).droite(140).sol(GLACE).pose('bumper', 0.4, { e: -7 }).pose('bumper', 0.7, { e: 7 }).virage(180, 75).sol(GLACE).cp().droite(270).sol(GLACE).pose('bumper', 0.3).pose('bumper', 0.55, { e: -8 }).pose('bumper', 0.55, { e: 8 }).pose('bumper', 0.8).virage(180, 75).sol(GLACE).cp(), { largeur: 26 }),
      circuit('Glace et aimant', r => r.droite(110).sol(GLACE).virage(180, 20).sol(AIMANT).cp().droite(110).sol(GLACE).virage(-180, 20).sol(AIMANT).cp().droite(110).sol(GLACE).virage(90, 60).sol(GLACE).droite(60).piece('mur', { longueur: 60, devers: 90 }).sol(AIMANT).cp().droite(60), { largeur: 18, ouvert: true })
    ],
    'Blocs et barrières': [
      circuit('La cité du lac', r => r.genre(1).droite(70).droite(80, 12).bloc('treillis', 0.5).droite(60).bloc('tour', 0.2).bloc('tour', 1).cp()
        .genre(1, 1.2).virage(90, 48).bloc('plateau', 0.5, { e: -34, h: 12 }).droite(70, 8).bloc('treillis', 0.5).droite(50).bloc('tour', 0.5).cp()
        .genre(1).virage(90, 48).bloc('tour', 0.5, { l: 32, p: 32 }).droite(30).relief('tremplin', { hauteur: 3, trou: 24 }).droite(20).cp().droite(115, -20).virage(90, 48)
        .genre(1, 1.2).droite(120).cp().genre(1).virage(90, 48), { largeur: 16, sauts: true, cubes: [
        ...lac(-200, -100, ['...###...', '...###...', '######...', '#########', '#########', '#########', '.########', '..#####..']),
        ...blocs([['tour', -8, 128, 0, 16, 16, 40], ['tour', -8, 172, 0, 16, 16, 40], ['dalle', -8, 124, 40, 16, 68, 4], // une porte géante au-dessus de la route
          ['ile', -60, 8, 0, 48, 48, 4], ['plateau', 0, 20, 0, 40, 40, 8], ['tour', 8, 28, 8, 16, 16, 24], ['plateau', -4, 16, 32, 40, 40, 4], ['cube', 28, 72, 0, 8, 8, 8, 6], ['cube', 36, 72, 0, 8, 8, 16, 6], ['cube', 28, 80, 0, 8, 8, 4, 6],
          ['treillis', -56, 88, 0, 8, 8, 32], ['treillis', -56, 64, 0, 8, 8, 32], ['dalle', -56, 60, 32, 8, 40, 4], ['ile', -76, 84, 0, 40, 40, 12], ['tour', -40, -68, 0, 24, 24, 16], ['plateau', -52, -80, 16, 48, 48, 4], ['plateau', -180, 40, 0, 32, 48, 6], ['tour', -172, 48, 6, 16, 16, 32], ['plateau', 112, 56, 0, 36, 48, 8], ['cube', 120, 64, 8, 8, 8, 8, 1], ['tour', 124, 84, 8, 16, 16, 28]])] }),
      circuit('Entre deux barrières', r => r.genre(1).droite(90).virage(-90, 32).droite(40).virage(90, 32).cp().droite(50).genre(1, 1.2).droite(60).virage(120, 40).droite(70).cp().genre(0, 1.2).virage(60, 50).droite(60).genre(1).virage(-60, 40).droite(50).cp().virage(90, 36).droite(60), { largeur: 15 })
    ],
    'Tunnels et décors': [
      circuit('Le tunnel du port', r => r.droite(160).pose('palmiers', 0.3, { l: 84 }).pose('tribune', 0.3, { e: -26, l: 60 }).pose('tunnel', 0.85, { l: 70 }).virage(90, 60, { devers: 10 }).pose('tunnel', 0.5, { l: 90 }).droite(60).cp().virage(90, 60).pose('fleche', 0.1, { e: -14 }).pose('tribune', 0.5, { e: -28, l: 70 }).droite(150).pose('palmiers', 0.5).pose('ecran', 0.9, { e: 24 }).cp().virage(-60, 60).pose('palmier', 0.2, { e: 22 }).pose('palmier', 0.4, { e: 27, h: 14 }).pose('palmier', 0.6, { e: 21, h: 9 }).pose('rocher', 0.5, { e: -20, l: 9 }).pose('rocher', 0.7, { e: -18, l: 5 }).droite(50).virage(150, 65, { devers: 20 }).pose('verre', 0.5, { l: 120 }).cp().droite(60).pose('drapeau', 0.3, { e: 13 }).pose('drapeau', 0.3, { e: -13 }).pose('drapeau', 0.7, { e: 13 }).pose('drapeau', 0.7, { e: -13 }), { largeur: 18 }),
      circuit('Le col des sapins', r => { r.droite(60).pose('sapin', 0.3, { e: 18 }).pose('sapin', 0.6, { e: -20, h: 15 }).pose('sapin', 0.45, { e: 27, h: 18 }).pose('sapin', 0.85, { e: 19, h: 10 }).pose('sapin', 0.3, { e: -28, h: 19 }).pose('rocher', 0.8, { e: -18, l: 7 }).droite(90, 5).pose('roche', 0.5, { l: 70 }).cp().virage(-90, 60, { montee: 3, devers: 15 }); for (const [f, e, h] of [[0.1, 20, 12], [0.3, 26, 16], [0.5, 19, 10], [0.7, 24, 14], [0.9, 20, 12], [0.2, 36, 18], [0.4, 33, 13], [0.6, 38, 17], [0.8, 34, 20]]) r.pose('sapin', f, { e, h }); return r.droite(70).pose('rocher', 0.5, { e: 20, l: 10 }).pose('rocher', 0.65, { e: 17, l: 5 }).cp().virage(-90, 65, { montee: -3, devers: 15 }).pose('roche', 0.5, { l: 90 }).droite(130, -5).pose('sapin', 0.2, { e: -18 }).pose('sapin', 0.4, { e: -24, h: 17 }).pose('sapin', 0.8, { e: -17, h: 10 }).pose('sapin', 0.3, { e: 20, h: 14 }).pose('sapin', 0.5, { e: 26, h: 18 }).pose('sapin', 0.7, { e: 19 }).pose('rocher', 0.6, { e: -28, l: 12 }).cp().virage(-90, 60).pose('fleche', 0.1, { e: 14 }); }, { largeur: 18 }),
      circuit('Ligne de néons', r => r.droite(170).pose('turbo', 0.3).pose('anneaux', 0.6, { l: 108 }).virage(120, 80, { devers: 30 }).pose('verre', 0.5, { l: 110 }).cp().droite(130).pose('super', 0.3).pose('anneaux', 0.6, { l: 72 }).pose('projecteur', 0.5, { e: 26 }).pose('projecteur', 0.5, { e: -26 }).cp().virage(120, 80, { devers: 30 }).pose('anneaux', 0.5, { l: 120 }).droite(120).pose('turbo', 0.4).pose('tunnel', 0.6, { l: 60 }).cp(), { largeur: 20 }),
      circuit('Saut dans la montagne', r => r.droite(110).pose('allee', 0.5, { l: 84 }).pose('turbo', 0.6).relief('tremplin', { hauteur: 5, trou: 35 }).droite(90).pose('roche', 0.55, { l: 60, h: 12 }).cp().virage(90, 65, { devers: 20 }).pose('tribune', 0.5, { e: -28, l: 60 }).pose('allee', 0.9, { l: 42 }).droite(70).pose('ecran', 0.9, { e: -22 }).pose('turbo', 0.7).relief('tremplin', { hauteur: 5, trou: 35 }).droite(60).cp().virage(-80, 65, { devers: 20 }).pose('verre', 0.5, { l: 80 }).droite(100).pose('cactus', 0.2, { e: 15 }).pose('cactus', 0.4, { e: -16, h: 7 }).pose('rocher', 0.6, { e: 18 }), { largeur: 18, sauts: true, ouvert: true })
    ],
    'Grands circuits': [
      circuit('Le grand tour', r => r.droite(120).pose('turbo').relief('tremplin', { hauteur: 5, trou: 40 }).droite(40).cp().virage(90, 60, { devers: 25 }).piece('vrille', { angle: 35, longueur: 160 }).droite(40).cp().virage(90, 60, { devers: 15 }).droite(60).sol(TERRE).virage(-90, 65, { devers: 15 }).sol(TERRE).droite(60).cp().virage(180, 65, { devers: 30 }).droite(160).pose('quilles', 0.5, { l: 72 }).cp().relief('pont', { hauteur: 8, longueur: 20 }).virage(-60, 75, { devers: 15 }).droite(40).pose('turbo').virage(120, 60, { devers: 30 }).cp(), { largeur: 17, sauts: true }),
      circuit('Endurance', r => r.droite(200).pose('turbo').virage(70, 90, { devers: 15 }).droite(80).virage(-110, 45).cp().droite(120, 8).virage(80, 60).droite(60).virage(90, 50).cp().droite(160, -8).piece('decale', { angle: 40, rayon: 50 }).droite(80).virage(-60, 80).cp().droite(80).virage(170, 55).droite(160).cp().virage(-50, 70).droite(90), { largeur: 16 }),
      circuit('La traversée', r => r.droite(100).pose('super', 0.6).relief('falaise', { hauteur: 12, trou: 50 }).droite(50).cp().virage(-90, 60, { devers: 25 }).droite(60).sol(GLACE).virage(90, 80, { devers: 20 }).droite(80).cp().piece('mur', { longueur: 60, devers: 80 }).virage(90, 70, { devers: 25 }).droite(80).relief('ilots', { hauteur: 6, trou: 18, nombre: 2 }).cp().virage(60, 70, { devers: 20 }).droite(120).pose('tourniquet', 0.6, { l: 9, v: 8 }).cp().relief('montagnes', { hauteur: 12 }).droite(60).pose('turbo').relief('tremplin', { hauteur: 8, trou: 60 }).droite(50), { largeur: 18, sauts: true, ouvert: true })
    ]
  };

  G.Circuits = { GROUPES, tous: () => Object.values(GROUPES).flat().map(c => c.complet) };
  if (typeof module !== 'undefined') module.exports = G.Circuits;
})(typeof window !== 'undefined' ? window : globalThis);
