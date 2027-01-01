/* Les circuits tout faits de la fenêtre Circuits, écrits comme on les construit dans l'éditeur : une pièce après l'autre.
   Leurs points ne sont calculés que quand on les demande. Aucun accès à la page ici : ce fichier tourne aussi sous Node (voir test-circuits.js). */
'use strict';
(function (G) {
  const S = G.Sim || require('./sim.js'), Ed = G.Editeur || require('./editeur.js');
  const TERRE = 2, GLACE = 3, BOUE = 4, SABLE = 6, NEIGE = 7, PLASTIQUE = 8, BOIS = 9, GAUCHE = -1;

  // La route en construction. Chaque méthode ajoute une pièce, ou change la dernière : son sol, sa largeur, ce qui est posé dessus.
  function route(P) {
    let de = 0; const elements = [], suite = f => { de = P.length - 1; P = f(P); return r; };
    const r = {
      droite: (longueur, montee = 0) => suite(P => Ed.ligne(P, { longueur, montee })),
      virage: (angle, rayon, o = {}) => suite(P => Ed.virage(P, { angle, rayon, ...o })), // angle positif : à droite ; o : { montee, devers }
      relief: (nom, o) => suite(P => Ed.relief(P, Ed.PROFILS[nom](o))),
      piece: (nom, o, sens = 1) => suite(P => Ed.composees[nom](P, o, sens)),
      sol: n => { P = P.map((q, i) => i < de || i === P.length - 1 || q[3] === 1 ? q : [...q.slice(0, 3), n, q[4] || 0, q[5] || 0]); return r; },
      large: l => { P = P.map((q, i) => i <= de ? q : [...q.slice(0, 3), q[3] || 0, q[4] || 0, l]); return r; },
      pose: (t, f = 0.5, o = {}) => { const [l] = Ed.TAILLES[t]; elements.push({ t, u: +(de + f * (P.length - 1 - de)).toFixed(2), e: 0, l, ...(Ed.HAUTS[t] ? { h: Ed.HAUTS[t][0] } : {}), ...(Ed.VITESSES[t] ? { v: Ed.VITESSES[t][0] } : {}), ...o }); return r; }, // f : où sur la dernière pièce, de 0 à 1 ; o.e : écart à droite du milieu
      cp: () => r.pose('cp', 1),
      fin: boucle => ({ P: boucle ? Ed.fermer(P) : P, elements })
    };
    return r;
  }
  const circuit = (nom, f, o = {}) => { let c; return { nom, get complet() { // o : largeur, sauts, ouvert
    if (!c) { let e; const F = Ed.bloc(P => { const r = f(route(P)).fin(!o.ouvert); e = r.elements; return r.P; }); c = { nom, largeur: 14, sauts: false, ouvert: false, doux: true, bords: true, ...o, points: F.points, elements: Ed.lireElements(e.map(q => ({ ...q, u: q.u - 1 }))) }; } return c; } }; }; // bloc() ajoute un point avant le départ, puis l'enlève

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
