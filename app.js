/* L'application : boucle d'apprentissage, éditeur de circuit, réglages, courses, sauvegardes. */
'use strict';
{
const S = Sim, Ed = Editeur, $ = id => document.getElementById(id), el = (t, o = {}, ...e) => { const n = Object.assign(document.createElement(t), o); n.append(...e); return n; };
const nb = (x, d = 0) => x.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
// 20,214 s ou 1:02,345. ecart : -0,012 s
const sec = t => { t = Math.round(t * 1000) / 1000; return t < 60 ? nb(t, 3) + ' s' : Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + nb(t % 60, 3); };
const dureeT = s => { const m = Math.floor(s / 60), h = Math.floor(m / 60), d2 = n => String(n).padStart(2, '0'); return h ? nb(h) + ' h ' + d2(m % 60) + ' min' : m ? m + ' min ' + d2(Math.floor(s % 60)) + ' s' : Math.floor(s) + ' s'; }; // temps d'entraînement
const ecartT = d => (d > 0.0005 ? '+' : d < -0.0005 ? '-' : '') + nb(Math.abs(d), 3) + ' s';
const copie = o => JSON.parse(JSON.stringify(o));
const lireLocal = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let fige = false; // vrai pendant un import : plus rien ne doit écraser ce qui vient d'être repris
const ecrireLocal = (k, v) => { if (fige) return; try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* plein ou interdit : le site marche sans */ } };

const CORPS = `  // v.points : le total de l'onglet Récompenses.
  // Tu peux aussi utiliser :
  // v.distance (m), v.tours, v.temps (s), v.longueur (m)
  // v.vitesseMoyenne, v.vitesseMax (km/h)
  // v.meilleurTour (s, 0 si aucun), v.ecartMoyen (m)
  // v.zonesVertes, v.zonesRouges, v.coupsDeVolant, v.chocs
  // v.sorti, v.arrete (true ou false)
  return v.points;
`, ANCIEN_CORPS = `  // Tu peux utiliser :
  // v.distance (m), v.tours, v.temps (s), v.longueur (m)
  // v.vitesseMoyenne, v.vitesseMax (km/h)
  // v.meilleurTour (s, 0 si aucun), v.ecartMoyen (m)
  // v.sorti, v.arrete (true ou false)
  return v.distance;
`; // ancien : pour mettre à jour les scripts déjà enregistrés
const SCRIPT = `// Appelée à la fin de chaque génération, pour chaque voiture.
// Celles qui ont le plus de points ont des enfants.
function recompense(v) {
${CORPS}}

// Facultatif : corriger ce que décide l'IA, 25 fois
// par seconde. Enlève les // pour essayer.
// function piloter(voit, decision) {
//   // voit.rayons, voit.vitesse (km/h), voit.virages,
//   // voit.ecart (m), voit.distance (m)
//   // voit.enLAir, voit.rotation (degrés par seconde),
//   // voit.inclinaison (degrés, 0 à plat, 90 sur le côté)
//   // decision.volant et decision.gaz : de -1 à 1
//   if (voit.vitesse > 120) decision.gaz = -1;
//   return decision;
// }
`;

/* ---------- État ---------- */
const DEFAUT = { points: copie(S.CIRCUITS[0].points), largeur: S.CIRCUITS[0].largeur, nom: S.CIRCUITS[0].nom, auto: { ...S.AUTO }, modele: 'formule', quarts: 0,
  couleurs: ['#e0231c', '#ffc81e', '#1fc44b'], pop: 300, mutation: 0.35, rayons: 7, neurones: 8, script: SCRIPT, gen: 1, hist: [], journal: [], photos: [], record: 0, records: null, champion: null, tours: 3, zones: [], cubes: [], regles: {}, sauts: false, ouvert: false, strict: false, doux: false, bords: false, pose: false, vide: false, absolu: false, elements: null, raccourci: false, toursIA: 0, touches: false, touchesToi: true, physique: 0, temps: 0 }; // temps : secondes passées à entraîner les IA (ni pause, ni course, ni éditeur, ni onglet caché). touches, touchesToi : les IA, la personne, conduisent aux touches (tout ou rien) ou au volant (progressif). toursIA : tours que font les IA à chaque génération, 0 sans limite. tours : ceux d'une course
const E = Object.assign(copie(DEFAUT), lireLocal('ia-circuit', {}));
const REGLES = { metre: 1, tour: 0, rapide: 0, vitesse: 0, sortie: 0, choc: 50, arret: 0, coups: 0, milieu: 0 }; E.regles = { ...REGLES, ...E.regles }; E.auto = { ...S.AUTO, ...E.auto }; E.script = E.script.replace(ANCIEN_CORPS, CORPS).replace('v.zonesRouges, v.coupsDeVolant\n', 'v.zonesRouges, v.coupsDeVolant, v.chocs\n');
const lireTours = n => S.borne(Math.round(+n) || 0, 0, 10); E.toursIA = lireTours(E.toursIA);
const lireZones = z => (Array.isArray(z) ? z : []).filter(q => q && [q.x, q.z, q.r, q.p].every(Number.isFinite) && q.p).slice(0, 400).map(q => ({ x: q.x, z: q.z, ...(Number.isFinite(q.y) && { y: q.y }), r: S.borne(q.r, 1, 12), p: q.p })); E.zones = lireZones(E.zones); E.cubes = Ed.lireCubes(E.cubes);
E.points = Ed.lirePoints(E.points) || copie(DEFAUT.points); E.elements = Ed.lireElements(E.elements); 
/* E.libres : les autres routes. L'éditeur modifie toujours celle de E.points ; pour en modifier une autre, il les échange (Ed.activer), et E.libres garde la route de la course, marquée base, jusqu'à ce qu'elle reprenne sa place.
   absolu : leurs hauteurs partent de zéro. Avant, elles partaient du point le plus bas du circuit. */
function relire() { const m = E.absolu ? 0 : Math.min(...E.points.map(q => q[2] || 0)); if (m) for (const F of E.libres) for (const q of F.points) q[2] = S.borne((q[2] || 0) + m, 0, Ed.HAUT); E.absolu = true; Ed.rentrer(E); }
E.libres = Ed.lireLibres(E.libres); relire(); // les noms et les réglages de pièces sont relus plus bas, avec leur liste
const horsCourse = () => E.libres.some(F => F.base), solBas = () => Math.min(...[E.points, ...E.libres.map(F => F.points)].flatMap(P => P.map(q => q[2] || 0))); // horsCourse : on modifie une autre route que celle de la course ; solBas : la hauteur de l'herbe
const annexes = () => E.sauts && E.libres.length && !horsCourse() ? E.libres.map(F => Ed.pisteLibre(F, E.largeur, 0, solBas())) : null; // les routes à part
const batir = () => S.creerPiste(E.points, E.largeur, E.sauts, { ...E, annexes: annexes() }); // la piste de la route qu'on modifie
/* Départ et arrivée sur deux routes pas reliées : l'éditeur montre chaque route à part, mais la course les enchaîne (Ed.enchainer). enchaine : { edition, course (les deux pistes), pris, tournes (numéros dans E.libres) }, ou null quand tout est sur une seule route. */
let enchaine = null; const enchainer = () => { const c = { ...E }; Ed.rentrer(c); return Ed.enchainer(c); };
function batirTout() { // rend la piste à montrer
  const k = enchainer(); if (!k) { enchaine = null; return batir(); } const { libres, pris, tournes, ...c } = k, sol = solBas();
  const rang = l => l.map(F => E.libres.indexOf(F)); enchaine = { pris: rang(pris), tournes: rang(tournes), edition: S.creerPiste(E.points, E.largeur, E.sauts, { ...E, trace: true }), course: S.creerPiste(k.points, E.largeur, true, { ...E, ...c, annexes: libres.map(F => Ed.pisteLibre(F, E.largeur, 0, sol)) }) }; return enchaine[ouvert === 'circuit' ? 'edition' : 'course'];
}
const pisteIA = () => enchaine ? enchaine.course : piste; // celle où roulent les voitures
const emballer = c => ({ rayons: c.rayons, t: c.t, w: Array.from(c.w, x => +x.toPrecision(9)), ...(c.touches && { touches: true }) }); // 9 chiffres : poids identiques une fois relus, donc mêmes tours
function deballer(c) { // une IA relue doit avoir la bonne forme, sinon null
  try {
    const t = c.t.map(Number), w = Float32Array.from(c.w), r = +c.rayons;
    let n = 0; for (let i = 1; i < t.length; i++) n += (t[i - 1] + 1) * t[i];
    return r >= 1 && r <= 15 && [7, 9, 12].includes(t[0] - r) && t[t.length - 1] === 2 && Math.max(...t) <= 40 && w.length === n && w.every(Number.isFinite) ? { rayons: r, angles: S.anglesVue(r), t, w, touches: !!c.touches } : null;
  } catch { return null; }
}
let ouvert = 'progres', piste = batirTout(), pop, monde, entrainement, mode = 'entrainement', partants = [];
let fonctions = { recompense: S.recompense, piloter: null };
const commander = c => ({ ...c, touches: E.touches }); // chaque IA garde ses commandes : gardée ou rejouée, elle conduit comme elle a appris
const neufs = n => Array.from({ length: n }, () => commander(S.cerveauNeuf(E.rayons, E.neurones, Math.random, !!E.sauts)));
const toi = () => ({ nom: 'Toi', cerveau: { humain: true, angles: S.anglesVue(7), touches: E.touchesToi } });
{
  const lus = (E.cerveaux || []).map(deballer).filter(Boolean).map(c => commander(E.sauts ? S.ouvrirHerbe(c) : c)); delete E.cerveaux;
  pop = lus.length ? S.evoluer(lus, E.pop, E.mutation) : neufs(E.pop);
  E.photos = E.photos.filter(p => deballer(p.c));
}
let tSauve = 0;
function sauver() {
  if (!tSauve) tSauve = setTimeout(ecrireTout, 1000); // au plus une fois par seconde, même quand les générations défilent
}
const etat = () => ({ ...E, cerveaux: pop.slice(0, 30).map(emballer) });
function ecrireTout() { clearTimeout(tSauve); tSauve = 0; ecrireLocal('ia-circuit', etat()); }
addEventListener('pagehide', () => { if (tSauve) ecrireTout(); });

/* ---------- Sauvegardes : circuits et IA gardés dans le navigateur, et aussi en ligne dans la version Claude (db) ---------- */
const garde = { db: null, listes: { circuits: [], ias: [] }, local: lireLocal('ia-gardes', { circuits: [], ias: [] }), enLigne: { circuits: [], ias: [] } };
function fondre() {
  for (const k of ['circuits', 'ias']) {
    const m = new Map([...garde.enLigne[k], ...garde.local[k]].map(o => [o.id, o]));
    garde.listes[k] = [...m.values()].sort((a, b) => a.id < b.id ? -1 : 1);
  }
  ecrireLocal('ia-gardes', garde.local); dessinerCircuits(); dessinerPartants();
}
async function envoyer(k, o) {
  if (!garde.db) return;
  try { await garde.db.doc(k + '/' + o.id).set({ json: JSON.stringify(o) }); garde.enLigne[k] = [...garde.enLigne[k].filter(x => x.id !== o.id), o]; garde.local[k] = garde.local[k].filter(x => x.id !== o.id); fondre(); }
  catch { /* reste gardé dans ce navigateur, nouvel essai à la prochaine visite */ }
}
function garder(k, o) { o.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); garde.local[k].push(o); fondre(); envoyer(k, o); }
function oter(k, id) {
  garde.local[k] = garde.local[k].filter(o => o.id !== id); garde.enLigne[k] = garde.enLigne[k].filter(o => o.id !== id); fondre();
  if (garde.db) garde.db.doc(k + '/' + id).delete().catch(() => annoncer('Suppression impossible en ligne'));
}
// garde.pret : vrai quand tout ce qui est gardé en ligne est lu, faux si la lecture a échoué.
garde.pret = (async () => {
  try {
    const db = window.claude && claude.use ? await claude.use('db') : null; if (!db) return true;
    garde.db = db;
    const lus = ['circuits', 'ias'].map(k => new Promise(ok => db.collection(k).onSnapshot(s => {
      garde.enLigne[k] = s.docs.map(d => { try { const o = JSON.parse(d.data().json); o.id = d.id || o.id; return o; } catch { return null; } }).filter(o => o && typeof o.id === 'string'); fondre(); ok(true);
    }, () => ok(false))));
    (async () => { for (const k of ['circuits', 'ias']) for (const o of garde.local[k].slice()) await envoyer(k, o); })();
    return (await Promise.all(lus)).every(Boolean);
  } catch { return false; /* hors ligne */ }
})();

/* ---------- Script de l'IA ---------- */
// Passe par une balise script : le code est celui que la personne a écrit elle-même dans cette page.
function compiler(code) {
  let erreur = null; const surErreur = e => { erreur = e.message.replace(/^.*Failed to execute.*?: |^Uncaught /, ''); e.preventDefault(); };
  addEventListener('error', surErreur); window.__ia = null;
  const s = el('script', { textContent: `(()=>{${code}\n;window.__ia={recompense:typeof recompense==='function'?recompense:null,piloter:typeof piloter==='function'?piloter:null}})()` });
  document.head.append(s); s.remove(); removeEventListener('error', surErreur);
  const f = window.__ia; delete window.__ia;
  if (erreur || !f) throw new Error(erreur || 'le script ne démarre pas');
  if (!f.recompense) throw new Error('la fonction recompense(v) manque');
  const p = f.recompense({ raccourcis: 0, metresCoupes: 0, plusLongVol: 0, points: 100, pointsZones: 0, zonesVertes: 0, zonesRouges: 0, coupsDeVolant: 0, chocs: 0, distance: 100, tours: 0, temps: 5, vitesseMoyenne: 72, vitesseMax: 90, meilleurTour: 0, sorti: true, arrete: false, ecartMoyen: 1, longueur: 600 });
  if (!Number.isFinite(p)) throw new Error('recompense(v) doit rendre un nombre');
  if (f.piloter) f.piloter({ rayons: Array(E.rayons).fill(50), vitesse: 80, virages: [0, 0, 0, 0], ecart: 0, distance: 10 }, { volant: 0, gaz: 1 });
  return f;
}
if (E.script !== SCRIPT) try { fonctions = compiler(E.script); } catch { E.script = SCRIPT; }

/* ---------- Entraînement ---------- */
const PHOTOS = [1, 2, 3, 5, 8, 12, 18, 25, 35, 50, 70, 100, 140, 200, 300, 500];
function noter(texte) { E.journal.unshift([E.gen, texte]); E.journal.length = Math.min(E.journal.length, 40); dessinerJournal(); }
const essai = () => { const p = pisteIA(), tours = p.ouvert ? 1 : E.toursIA; return { tours, duree: S.dureeAuto(p, tours || 1) }; }; // ce que dure une génération
function lancerGen() { // à chaque changement : circuit, voiture, cerveaux, script...
  congedier(); montrerGen();
}
function montrerGen() {
  entrainement = new S.Monde(pisteIA(), E.auto, pop, { ...essai(), piloter: fonctions.piloter, zones: E.zones, choc: fatal() }); entrainement.gen = E.gen;
  if (mode === 'entrainement') { monde = entrainement; ordre = null; suivie = null; ecranGen(); }
}
const PAS_FINI = 'Pose le départ et l\'arrivée dans l\'onglet Circuit', ecranGen = () => !Ed.pret(pisteIA()) ? scene.tableau('CIRCUIT PAS FINI', PAS_FINI) : scene.tableau('GÉNÉRATION ' + E.gen, E.record ? 'Record : ' + sec(E.record) : 'Aucun tour complet');
function battre(gen, t) { E.record = t; E.records.push([gen, +t.toFixed(4)]); if (E.records.length > 300) E.records.splice(1, 1); } // garde toujours le premier tour
// La voiture du meilleur tour : son cerveau exact, le numéro de ce tour et le script qui l'aidait.
function couronner(g, v) { if (v.meilleurTour && (!E.champion || v.meilleurTour < E.champion.t - 0.0005)) E.champion = { g, t: v.meilleurTour, tour: v.numeroMeilleur, c: emballer(v.cerveau), script: fonctions.piloter ? E.script : '' }; }
// Sauvegarde d'une version sans chrono précis ou sans voiture du record : les IA encore là refont le circuit.
function retrouver(plus = []) { // plus : d'autres IA à essayer, { g, c }
  const temps = !E.records; E.records ??= []; if (!E.record) return; if (temps) E.record = 0;
  const change = E.journal.find(j => !/^(Un quart|La moitié|Premier tour|Nouveau record|Raccourci)/.test(j[1])), ph = [...E.photos.filter(p => p.g > (change ? change[0] : 0)), ...plus.filter(p => deballer(p.c))], der = Math.max(1, E.gen - 1);
  try { const m = new S.Monde(piste, E.auto, [...ph.map(p => deballer(p.c)), ...pop.slice(0, 30)], { ...essai(), piloter: fonctions.piloter }); while (!m.fini) m.pas();
    m.voitures.forEach((v, i) => { const t = v.meilleurTour, g = ph[i] ? ph[i].g : der; couronner(g, v); if (t && (!E.record || t < E.record - 0.0005)) battre(g, t); }); } catch { /* script en erreur : les temps reviendront à la prochaine génération */ }
}
const piloterDe = c => { if (c.script) try { return compiler(c.script).piloter; } catch { /* sans script, le chrono dira la vérité */ } return null; };
// Après une mise à jour du site (moteur, checkpoints...), le tour record peut ne plus être possible. Au démarrage, sa voiture le refait : si le temps n'est plus le même, le record est repris par la meilleure IA encore là.
function verifierRecord() {
  const c = E.champion; if (!c) return retrouver(); if (piste.ouvert) c.tour = 1; // avant, une voiture arrivée repartait du départ : son record pouvait être un 2e passage
  try { if (Math.abs(S.rejouer(piste, E.auto, deballer(c.c), c.tour, { ...essai(), piloter: piloterDe(c) }) - c.t) < 0.0006) return; } catch { /* voiture illisible */ }
  const vieux = E.record; oublierTemps(); E.record = vieux; E.records = null; retrouver([c]);
  noter(`L'ancien record, ${sec(vieux)}, n'est plus possible avec les règles actuelles du site.` + (E.record ? ' Nouveau record : ' + sec(E.record) : '')); sauver();
}
// La conduite a changé (3 : dérapage au frein, 4 : dérapage progressif, 5 : nouveau moteur physique, 6 : la voiture décolle aussi sans les sauts) : les temps d'avant ne se comparent plus. Les cerveaux restent, et l'ancien record est noté au journal.
const PHYSIQUE = 6;
function changerPhysique() { if (E.physique === PHYSIQUE) return; E.physique = PHYSIQUE; if (E.gen < 2) return; noter('La conduite a changé : les voitures décollent quand elles vont trop vite. Les temps repartent de zéro.' + (E.record ? ' Ancien record : ' + sec(E.record) : '')); oublierTemps(); sauver(); }
const oublierTemps = () => { E.record = 0; E.raccourci = false; E.records = []; E.champion = null; E.hist.forEach(h => { h[3] = 0; }); };
// « Percuter un obstacle » à fond : le premier choc élimine la voiture. Elle ne perd en plus que 50 points : essayé avec 500, les IA apprennent surtout à s'arrêter avant l'obstacle.
const FATAL = 500, fatal = () => E.regles.choc >= FATAL;
// D'où viennent les points d'une voiture : [raison, points]
function compter(b) {
  const r = E.regles, ref = b.longueur / 10; // tour rapide : secondes gagnées par rapport à un tour à 36 km/h
  return [['Distance', b.distance * r.metre], ['Arrivée en avance', b.avance * r.metre], ['Tours complets', b.tours * r.tour], ['Tour rapide', b.meilleurTour ? Math.max(0, ref - b.meilleurTour) * r.rapide : 0], ['Vitesse moyenne', b.vitesseMoyenne * r.vitesse], ['Zones vertes et rouges', b.pointsZones],
    ['Sortie de piste', b.sorti ? -r.sortie : 0], ['Chocs', -b.chocs * (fatal() ? 50 : r.choc)], ['Arrêt', b.arrete ? -r.arret : 0], ['Coups de volant', -b.coupsDeVolant * r.coups], ['Loin du milieu', -b.ecartMoyen * r.milieu]];
}
const total = d => d.reduce((s, q) => s + q[1], 0);
let detail = null;
function finGen(l = S.resumer(entrainement)) { // l : ce que chaque voiture a fait. La génération suivante reste à lancer
  const F = v => { let p; try { const b = { ...v.bilan }; b.points = total(compter(b)); p = +fonctions.recompense(b); } catch { p = NaN; } return Number.isFinite(p) ? p : -Infinity; };
  const notes = l.map(v => [F(v), v]).sort((a, b) => b[0] - a[0]), cl = notes.map(n => n[1]);
  const dist = l.map(v => v.dist).sort((a, b) => b - a), tour = Math.min(...l.map(v => v.meilleurTour || Infinity));
  const avant = E.hist.reduce((s, h) => Math.max(s, h[1]), 0), L = piste.L;
  E.hist.push([E.gen, Math.round(dist[0]), Math.round(dist[dist.length >> 1]), tour < Infinity ? +tour.toFixed(4) : 0]); if (E.hist.length > 600) E.hist.shift();
  for (const [q, t] of [[0.25, "Un quart du circuit"], [0.5, 'La moitié du circuit']]) if (avant < q * L && dist[0] >= q * L && dist[0] < L) noter(t);
  if (tour < Infinity) {
    if (!E.record) { noter('Premier tour complet, en ' + sec(tour)); annoncer('Premier tour complet !'); }
    if (!E.record || tour < E.record - 0.0005) battre(E.gen, tour);
    couronner(E.gen, l.find(v => v.meilleurTour === tour));
  }
  const r = cl[0]; if (r.raccourcis && r.tours && !E.raccourci) { E.raccourci = true; noter(`Raccourci trouvé : elle quitte la route et coupe ${nb(r.coupe / r.raccourcis)} m`); annoncer('Raccourci trouvé !'); }
  if (PHOTOS.includes(E.gen)) E.photos.push({ g: E.gen, c: emballer(cl[0].cerveau) });
  const b0 = cl[0].bilan; detail = { gen: E.gen, d: compter(b0), note: notes[0][0], vertes: b0.zonesVertes, rouges: b0.zonesRouges, dist: b0.distance / L };
  const cerveaux = cl.map(v => v.cerveau); pop = S.evoluer(cerveaux, E.pop, E.mutation, Math.random, fatal() ? S.familles(notes.map(([n, v]) => [n, v.cerveau])) : cerveaux); E.gen++;
  sauver(); dessinerCourbe(); dessinerDetail();
}
/* Max+ et Turbo : les générations se calculent sur les autres cœurs du processeur (ouvrier.js), même onglet caché. L'écran, lui, montre en vitesse normale la dernière génération prête, puis saute à la plus récente.
   Chaque génération est coupée en petits lots de voitures. Un ouvrier en a toujours un d'avance : ni un cœur lent ni l'affichage ne font attendre les autres. */
const PLUS = -2, TURBO = -1, enFond = () => vitesse < 0; // les deux vitesses calculées par les ouvriers, à cocher dans l'onglet IA
const COEURS = navigator.hardwareConcurrency || 4, ouvriers = v => { const tous = S.borne(COEURS - 1, 1, 12); return v === TURBO ? tous : Math.min(tous, Math.max(2, Math.round(COEURS / 4))); }; // Max+ : un quart des cœurs, pour aller plus vite sans tout faire chauffer
const turbo = { equipe: null, recus: 0, lots: 0, suivant: 0, res: null, t: 0 };
const enTurbo = () => enFond() && !enPause && mode === 'entrainement' && !enEdition() && !peint && Ed.pret(pisteIA());
function congedier() { if (turbo.equipe) turbo.equipe.forEach(o => o.terminate()); turbo.equipe = turbo.res = null; }
function embaucher() {
  const reglages = { piste: pisteIA(), auto: E.auto, options: { ...essai(), zones: E.zones, choc: fatal() }, script: fonctions.piloter ? E.script : '' };
  const equipe = turbo.equipe = []; for (let n = ouvriers(vitesse); n--;) {
    const o = new Worker('ouvrier.js'); equipe.push(o); o.postMessage({ reglages });
    o.onmessage = e => { if (equipe !== turbo.equipe) return; const { lot, l } = e.data; l.forEach((v, j) => { const i = lot + j * turbo.lots; v.cerveau = pop[i]; turbo.res[i] = v; }); turbo.recus++; donner(o); tourner(); };
    o.onerror = e => { e.preventDefault(); if (equipe === turbo.equipe) panne(); };
  }
}
function donner(o) { if (turbo.suivant >= turbo.lots) return; const lot = turbo.suivant++; o.postMessage({ lot, cerveaux: pop.filter((_, i) => i % turbo.lots === lot) }); }
function panne() { choisirVitesse(0); annoncer('Cette vitesse est impossible ici : Max à la place', 5); }
function tourner() { // à chaque image et à chaque lot reçu. En pause, en course ou dans l'éditeur, une génération finie attend son tour
  if (!enTurbo() || turbo.res && turbo.recus < turbo.lots) return;
  if (turbo.res) { if (document.hidden) E.temps += (performance.now() - turbo.t) / 1000; const l = turbo.res; turbo.res = null; finGen(l); } // onglet visible : avancer compte déjà le temps
  try { if (!turbo.equipe) embaucher(); } catch { return panne(); } // page ouverte sans serveur, ou navigateur trop ancien
  Object.assign(turbo, { res: Array(pop.length), recus: 0, suivant: 0, lots: Math.min(pop.length, turbo.equipe.length * 4), t: performance.now() }); for (let k = 0; k < 2; k++) turbo.equipe.forEach(donner);
}
function changerMonde(raison, pisteChange) { // le circuit ou la voiture change : la génération recommence, les cerveaux restent
  if (pisteChange) { piste = batirTout(); voirLibres(); scene.piste(piste, enEdition()); scene.zones(E.zones); E.hist = []; if (E.sauts) pop = pop.map(S.ouvrirHerbe); }
  oublierTemps(); if (E.journal[0]?.[1] !== raison) noter(raison);
  if (mode !== 'entrainement') retour(); lancerGen(); sauver(); dessinerCourbe();
}
function zero() { pop = neufs(E.pop); Object.assign(E, { gen: 1, temps: 0, hist: [], journal: [], photos: [], record: 0, records: [], champion: null, raccourci: false }); retour(); lancerGen(); dessinerJournal(); dessinerCourbe(); dessinerPartants(); sauver(); }

/* ---------- Courses ---------- */
const TEINTES = ['#f0431e', '#1769c2', '#ffc81e', '#1fa84b', '#8b3fc0', '#ff8fb0', '#0aa6a6', '#ffffff', '#10222e', '#ff8a1f'];
function courir(liste, quoi, n = E.tours, attente = 3) {
  const piste = pisteIA(); if (!Ed.pret(piste)) return annoncer('Circuit pas fini. ' + PAS_FINI, 5);
  mode = quoi; partants = liste; const tours = piste.ouvert ? 1 : n; // d'un départ à une arrivée : une seule fois
  const dMax = Math.max(60, piste.L / 5 * tours);
  monde = new S.Monde(piste, E.auto, liste.map(p => p.cerveau), quoi === 'course' ? { course: true, tours, repeche: true, duree: dMax * 1.5, piloter: null } : { course: true, tours: 1, duree: S.dureeAuto(piste) });
  monde.voitures.forEach((v, i) => { v.nom = liste[i].nom; v.teinte = new THREE.Color(TEINTES[i % 10]); v.css = TEINTES[i % 10]; });
  ordre = null; suivie = monde.voitures.find(v => v.humain) || null; if (suivie && enVisite()) { $('camera').value = 'tete'; $('camera').onchange(); } acc = 0; compte = quoi === 'course' ? attente : 1; pause(false); choisirVitesse(1); onglet(null);
  $('bRetour').hidden = false; $('podium').hidden = false; $('etiquettes').replaceChildren(...monde.voitures.map(v => { const b = el('b', { textContent: v.nom }); v.tag = b; return b; }));
  $('lGen').textContent = quoi === 'course' ? 'Course' : 'Progrès'; scene.vue.pret = false; scene.tableau(quoi === 'course' ? 'COURSE' : 'LES PROGRÈS', quoi === 'course' ? tours + (tours > 1 ? ' tours' : ' tour') : 'Génération par génération');
}
// Le tour record, seul en piste et en boucle. La voiture repart du début de sa course sans être montrée, jusqu'au départ de ce tour : il est donc identique.
function voirRecord() {
  const c = E.champion; if (!c) return;
  mode = 'record'; monde = new S.Monde(piste, E.auto, [deballer(c.c)], { ...essai(), piloter: piloterDe(c) });
  while (!monde.fini && monde.voitures[0].tours < c.tour - 1) monde.pas();
  ordre = null; suivie = monde.voitures[0]; acc = 0; compte = 0.8; scene.vue.pret = false; pause(false); annoncer('');
  $('bRetour').hidden = false; $('podium').hidden = true; $('etiquettes').replaceChildren(); $('lGen').textContent = 'Record, gén.'; scene.tableau('RECORD', sec(c.t));
}
const tourFait = () => mode === 'record' && (monde.fini || monde.voitures[0].tours >= E.champion.tour);
function finRecord() {
  if (monde.termine) return voirRecord();
  const v = monde.voitures[0], ok = v.tours >= E.champion.tour; monde.termine = true; compte = 2.5;
  annoncer(ok ? (Math.abs(v.dernierTour - E.champion.t) < 0.0006 ? 'Record : ' : 'Tour : ') + sec(v.dernierTour) : 'Elle n\'a pas fini son tour', 2.5);
}
function retour() {
  if (mode === 'entrainement') return;
  mode = 'entrainement'; monde = entrainement; ordre = null; suivie = null; compte = 0; scene.vue.pret = false; $('bRetour').hidden = $('podium').hidden = true; $('bRetour').textContent = 'Reprendre l\'entraînement'; depuisEditeur = false; $('etiquettes').replaceChildren(); $('lGen').textContent = 'Génération'; ecranGen(); annoncer('');
}
function meilleurActuel() { return E.gen > 1 ? pop[0] : null; }
function revoirProgres() {
  const tout = E.photos.map(p => ({ nom: 'Génération ' + p.g, cerveau: deballer(p.c), g: p.g })), der = E.gen - 1;
  if (meilleurActuel() && !tout.some(p => p.g === der)) tout.push({ nom: 'Génération ' + der, cerveau: pop[0] });
  const n = Math.min(8, tout.length), choix = Array.from({ length: n }, (_, i) => tout[n > 1 ? Math.round(i * (tout.length - 1) / (n - 1)) : 0]);
  if (n < 2) return annoncer('Attends la fin de la génération 2');
  courir(choix, 'progres');
}

/* ---------- Scène et boucle ---------- */
const tactile = matchMedia('(pointer: coarse)'); // un téléphone ou une tablette
/* Mode performance : gardé dans ce navigateur et pas dans E, car il dépend de l'appareil. choixPerf : vrai, faux, ou null si personne n'a choisi ; il est alors mis d'office au tactile, et dès que l'image rame. */
let scene, choixPerf = lireLocal('ia-perf', null), allege = choixPerf ?? tactile.matches, lent = 0;
function alleger(oui) { allege = choixPerf = oui; lent = 0; ecrireLocal('ia-perf', oui); $('cPerf').checked = oui; scene.alleger(oui); mettreModele(E.modele); tailler(); }
function surveiller(fps) { // appelée deux fois par seconde. Moins de 25 images par seconde pendant 4 secondes : on allège, puis on réduit la finesse de l'image, cran par cran
  lent = fps < 25 && vitesse > 0 && vitesse <= 2 && !enPause && !enEdition() && !peint ? lent + 1 : 0; if (lent < 8) return; lent = 0;
  if (!allege) { if (choixPerf === null) { alleger(true); annoncer('Ça rame : mode performance activé', 5); } } else if (scene.finesse > 0.6) { scene.finesse -= 0.15; tailler(); }
}
try { scene = new Vue3D.Scene3D($('toile'), allege); } catch (e) {
  $('annonce').replaceChildren(el('b', { textContent: "La 3D ne démarre pas : active l'accélération graphique du navigateur" })); throw e;
}
let images = 0, tFps = 0, ordre = null, suivie = null, acc = 0, enPause = false, vitesse = 1, compte = 0, repos = 0, tAnnonce = 0, dernier = 0, trace = [], ecran = Infinity, dessin = 2; // ecran : durée d'une image de l'écran, dessin : temps pris par l'affichage (ms)
const touches = new Set(), nuancier = [], cMort = new THREE.Color('#7d1512');
function refaireNuancier() { const c = E.couleurs.map(x => new THREE.Color(x)); for (let i = 0; i < 64; i++) { const t = i / 63 * 2; nuancier[i] = (t < 1 ? c[0].clone().lerp(c[1], t) : c[1].clone().lerp(c[2], t - 1)); } }
const teinte = (v, r) => v.teinte || (v.mort ? cMort : nuancier[Math.round((1 - Math.min(1, r / Math.max(1, monde.vivantes - 1))) * 63)]);
function annoncer(t, d = 2.6) { $('annonce').replaceChildren(...(t ? [el('b', { textContent: t })] : [])); tAnnonce = t ? performance.now() + d * 1000 : 0; }
function pause(p) { enPause = p; $('bPause').textContent = p ? 'Lecture' : 'Pause'; $('bPause').setAttribute('aria-pressed', p); }
let braque = 0; // volant tourné peu à peu par les flèches
function clavier() { // [volant, gaz] de la personne, à chaque pas de la simulation
  if (!suivie || !suivie.humain) return null;
  const m = [...navigator.getGamepads?.() || []].find(q => q && q.axes.length), axe = m && Math.abs(m.axes[0]) > 0.08 ? m.axes[0] : 0, pedales = m && m.mapping === 'standard' ? m.buttons[7].value - m.buttons[6].value : 0;
  const cote = (touches.has('d') ? 1 : 0) - (touches.has('g') ? 1 : 0), r = (cote ? 2.5 : 4) * S.DT; braque = E.touchesToi ? cote : braque + S.borne(cote - braque, -r, r);
  return [axe || braque, pedales || (touches.has('b') ? -1 : touches.has('h') ? 1 : 0)];
}

function avancer(dt) {
  if (enPause) return;
  if (compte > 0) { compte -= dt; if (mode === 'course') annoncer(compte > 0 ? String(Math.ceil(compte)) : 'Partez !', 1); return; }
  if (mode === 'entrainement') E.temps += reel;
  if (tourFait()) return finRecord();
  if (monde.fini) {
    if (mode !== 'entrainement') { if (mode !== 'fini') finCourse(); return; }
    if (vitesse === 0.5) dt /= 2; repos += dt; if (vitesse > 2 || repos > 0.7) { repos = 0; if (enFond()) montrerGen(); else { finGen(); lancerGen(); } } else { monde.t += dt; } // laisse les dernières finir leur glissade
    return;
  }
  const t0 = performance.now();
  if (vitesse === 0) { // Max : tout le temps que l'affichage laisse libre, sans faire rater une image à l'écran
    const libre = ecran < Infinity ? S.borne(ecran * 0.85 - dessin, 2, 13) : 3;
    while (performance.now() - t0 < libre) { monde.pas(clavier()); if (tourFait()) break; if (monde.fini) { if (mode !== 'entrainement') break; finGen(); lancerGen(); } }
    acc = 0; return;
  }
  acc = Math.min(acc + dt * (enFond() ? 1 : vitesse), 0.5);
  while (acc >= S.DT && !monde.fini && !tourFait() && performance.now() - t0 < 22) { monde.pas(clavier()); acc -= S.DT; }
  if (acc > S.DT) acc = 0;
}
function finCourse() {
  const g = monde.classement()[0]; annoncer(mode === 'course' ? (g.nom === 'Toi' ? 'Tu gagnes !' : g.nom + ' gagne') : g.nom + ' va le plus loin', 6); monde.termine = true; mode = 'fini';
}
/* Visite libre : la caméra tourne autour d'un point du terrain, qu'on promène au clavier ou en le tirant */
const Cv = { x: 0, y: 0, z: 0, lacet: 0, tangage: 0.6, dist: 120 }, enVisite = () => $('camera').value === 'libre';
function visiter() { $('camera').value = 'libre'; $('camera').onchange(); }
function deplacer(droite, avant, haut) { // en mètres, selon là où on regarde ; jamais hors du stade
  const s = Math.sin(Cv.lacet), c = Math.cos(Cv.lacet), B = scene.demiStade, o = scene.centre;
  Cv.x = S.borne(Cv.x + c * droite - s * avant, o.x - B, o.x + B); Cv.z = S.borne(Cv.z - s * droite - c * avant, o.z - B, o.z + B); Cv.y = S.borne(Cv.y + haut, piste.sol, piste.sol + 120);
}
function avancerVisite(dt) {
  const n = k => touches.has(k) ? 1 : 0, v = Math.max(15, Cv.dist * 0.9) * (n('vite') ? 3 : 1) * dt, roule = suivie && suivie.humain; // au volant, les flèches restent à la voiture
  deplacer(roule ? 0 : (n('d') - n('g')) * v, roule ? 0 : (n('h') - n('b')) * v, (n('monte') - n('descend')) * v * 0.5); scene.libre(Cv);
}
const aBord = () => $('camera').value === 'pilote', calme = matchMedia('(prefers-reduced-motion: reduce)');
function choisirSuivie() {
  if (suivie && suivie.humain) return;
  if (aBord() && monde.voitures.includes(suivie) && (!suivie.mort || monde.t - suivie.mort < 1.2)) return; // à bord, on ne change de voiture qu'après un accident
  const v = ordre.find(v => !v.mort) || ordre[0];
  if (!suivie || (suivie.mort && !v.mort) || !monde.voitures.includes(suivie) || v.dist > suivie.dist + 4) suivie = v;
}
let reel = 0; // secondes depuis l'image d'avant, même quand l'affichage rame
function trame(t) {
  requestAnimationFrame(trame);
  reel = Math.min(1, (t - dernier) / 1000 || 0); dernier = t; const dt = Math.min(0.1, reel);
  if (tAnnonce && t > tAnnonce) annoncer('');
  images++; if (t - tFps >= 500) { if (images > 5) ecran = Math.min(ecran, (t - tFps) / images); const fps = images * 1000 / (t - tFps); $('nFps').textContent = Math.round(fps); images = 0; tFps = t; surveiller(fps); }
  if (enEdition() || peint) return trameEdition(dt); // pendant l'édition, l'apprentissage attend
  if (!Ed.pret(piste)) { scene.sansVoitures(); scene.camera('circuit', scene.centre, 0, dt); return scene.dessiner(); } // un circuit pas fini attend, sans voitures
  avancer(dt); tourner(); const t0 = performance.now();
  ordre = monde.classement(); choisirSuivie();
  const f = monde.fini ? 1 : S.borne(acc / S.DT, 0, 1), P = scene.place(suivie, f, monde, {}), cam = $('camera').value;
  let cible = P, cap = suivie.pa + (suivie.a - suivie.pa) * f + suivie.glisse; // la caméra suit la route de la voiture, pas son nez : on la voit déraper
  if (suivie.mort) cible = { x: suivie.x, y: Math.max(piste.sol, suivie.y), z: suivie.z };
  if (cam === 'foule') { const vi = ordre.filter(v => !v.mort), m = vi[vi.length >> 2] || suivie; cible = { x: m.x, y: m.y, z: m.z }; cap = m.herbe ? m.a + m.glisse : Math.atan2(piste.dx[m.idx], piste.dz[m.idx]); }
  const Q = suivie.herbe ? suivie.annexe : piste, iQ = suivie.herbe ? suivie.iAnnexe : suivie.idx, serre = Q && Q.looping && !suivie.mort ? Q.looping[iQ] : 0;
  if (serre && cam === 'tete') { cap = Math.atan2(Q.dx[iQ], Q.dz[iQ]); if (!suivie.vol) { scene.orienter(suivie, 0, f); cible = { ...P, nez: scene.nez.clone(), rayon: 1 / serre }; } } // vue du ciel, une voiture à l'envers fait demi-tour : la caméra garde le sens du looping
  scene.voitures(monde, ordre, f, teinte, aBord() ? suivie : null); scene.rayons(suivie, f, monde, $('cRayons').checked && !suivie.mort && !suivie.humain);
  if (cam === 'pilote') scene.aBord(suivie, monde, dt, calme.matches); else if (cam === 'libre') avancerVisite(dt); else scene.camera(cam, cible, cap, dt); scene.dessiner(); etiqueter(f); afficher(t); montrerTouches(); dessin += (performance.now() - t0 - dessin) * 0.1;
}
function etiqueter(f) {
  if (mode === 'entrainement' || mode === 'record') return;
  const l = $('vue').clientWidth, h = $('vue').clientHeight, pris = [];
  for (const v of ordre) {
    const P = scene.place(v, f, monde, {}), e = scene.ecran(P.x, P.y + 2.6, P.z, l, h);
    v.tag.hidden = !e || aBord() && v === suivie; if (v.tag.hidden) continue;
    let y = e[1]; while (pris.some(q => Math.abs(q[0] - e[0]) < 110 && Math.abs(q[1] - y) < 23)) y -= 23; // évite les étiquettes superposées
    pris.push([e[0], y]); v.tag.style.transform = `translate(${e[0].toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
  }
}
let tAff = 0;
function afficher(t) {
  if (t - tAff < (allege ? 150 : 60)) return; tAff = t; montrerPouces();
  const ent = mode === 'entrainement', seul = mode === 'record', v0 = monde.voitures[0];
  $('nGen').textContent = ent ? E.gen : seul ? nb(E.champion.g) : (monde.o.tours > 1 ? Math.min(monde.o.tours, ordre[0].tours + 1) + ' sur ' + monde.o.tours : '1 tour');
  $('lGen').parentNode.querySelector('.info').hidden = !ent && !seul; // en course, ce n'est plus une génération
  $('lPiste').textContent = ent && enFond() ? 'En piste, gén. ' + nb(monde.gen) : 'En piste'; // en Max+ et en Turbo, la génération montrée n'est pas celle qui se calcule
  $('nDuree').textContent = dureeT(E.temps); $('nPiste').textContent = monde.vivantes + ' sur ' + monde.voitures.length; $('nTemps').textContent = sec(!seul ? monde.t : v0.tours >= E.champion.tour ? v0.dernierTour : v0.tTour);
  const rec = ent ? E.record : seul ? E.champion.t : Math.min(...monde.voitures.map(v => v.meilleurTour || Infinity)); $('nTour').textContent = rec && rec < Infinity ? sec(rec) : 'aucun';
  if (!ent && !seul) $('podium').replaceChildren(...ordre.map((v, i) => { const p = el('i'); p.style.background = v.css; p.style.boxShadow = 'inset 0 0 0 1px #0004'; return el('li', {}, el('b', { textContent: i + 1 }), p, el('span', { textContent: v.nom }), document.createTextNode(v.arrivee ? (i ? ecartT(v.arrivee - ordre[0].arrivee) : sec(v.arrivee)) : v.mort ? (v.sorti ? 'sortie' : 'arrêtée') : nb(Math.max(0, v.dist)) + ' m')); }));
  dessinerMini(); if (!$('o-progres').hidden && $('cerveau').clientWidth) dessinerCerveau();
}

/* ---------- Petits dessins 2D ---------- */
function toile2d(c) { const l = c.clientWidth, h = c.clientHeight, r = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(l * r) || c.height !== Math.round(h * r)) { c.width = Math.round(l * r); c.height = Math.round(h * r); } const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, l, h); return [x, l, h]; }
function tracer(x, p, X, Z) { x.beginPath(); for (let i = 0; i < p.n; i++) p.liens && p.trou[i] ? x.moveTo(X(p.x[i]), Z(p.z[i])) : x.lineTo(X(p.x[i]), Z(p.z[i])); if (!p.ouvert) x.closePath(); }
function dessinerMini() {
  const [x, l, h] = toile2d($('mini')), b = piste.bornes, k = Math.min((l - 12) / (b[2] - b[0]), (h - 12) / (b[3] - b[1])), X = v => (v - (b[0] + b[2]) / 2) * k + l / 2, Z = v => (v - (b[1] + b[3]) / 2) * k + h / 2;
  x.lineJoin = 'round'; tracer(x, piste, X, Z); x.strokeStyle = '#10222e'; x.lineWidth = 8; x.stroke(); x.strokeStyle = '#fff'; x.lineWidth = 4.5; x.stroke();
  for (let r = ordre.length - 1; r >= 0; r--) { const v = ordre[r]; if (v.mort && v.sorti && monde.t - v.mort > 2) continue; x.fillStyle = '#' + teinte(v, r).clone().convertLinearToSRGB().getHexString(); x.beginPath(); x.arc(X(v.x), Z(v.z), v === suivie ? 5 : 3, 0, 7); x.fill(); if (v === suivie) { x.strokeStyle = '#10222e'; x.lineWidth = 1.5; x.stroke(); } }
}
// Les commandes, comme dans Trackmania : gauche, droite, accélérer, freiner. Au volant, chaque touche se remplit selon la force.
const commandes = v => v.mort ? [0, 0] : [v.cerveau.touches ? v.vVolant : v.volant, v.gaz];
function dessinerTouches(x, cx, cy, h, [volant, gaz], vide) { // h : hauteur du dessin, 1,5 fois plus large
  const m = h * 0.18, j = h * 0.02, b = h / 2, l = h * 0.75 - m - j, bloc = (X, Y, L, H, c) => { x.fillStyle = c; x.fillRect(X, Y, L, H); };
  for (const s of [-1, 1]) {
    const f = S.borne(volant * s, 0, 1), a = cx + s * (m + j), tri = (k, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(a, cy - b); x.lineTo(a + s * l * k, cy - b * (1 - k)); x.lineTo(a + s * l * k, cy + b * (1 - k)); x.lineTo(a, cy + b); x.fill(); };
    tri(1, vide); if (f) tri(f, '#ffa62b');
    const g = S.borne(-gaz * s, 0, 1), H = b - j / 2; bloc(cx - m, s < 0 ? cy - b : cy + j / 2, m * 2, H, vide); if (g) bloc(cx - m, s < 0 ? cy - j / 2 - H * g : cy + j / 2, m * 2, H * g, s < 0 ? '#00e000' : '#f0321c');
  }
}
let vuTouches = '';
const EFFETS = ['Réacteur', 'Réacteur à contresens', 'Moteur coupé', 'Plus de freins', 'Plus de direction', 'Vitesse bloquée', 'Ralenti'];
function montrerTouches() {
  const mot = suivie.agit > 0 && !suivie.mort ? EFFETS.filter((_, k) => suivie.effets[k] > 0).join(', ') : ''; if ($('effet').textContent !== mot) { $('effet').textContent = mot; $('effet').hidden = !mot; }
  const q = commandes(suivie), c = $('touches'), cle = q.map(n => n.toFixed(2)) + '/' + c.clientWidth; if (cle === vuTouches) return; vuTouches = cle;
  const [x, l, h] = toile2d(c); dessinerTouches(x, l / 2, h / 2, h, q, '#e4e4e4e0');
}
const POLICE = '14px Saira, "Segoe UI", sans-serif';
function dessinerCerveau() {
  const [x, l, h] = toile2d($('cerveau')), v = suivie; x.font = POLICE; x.fillStyle = '#4b616e'; x.textBaseline = 'alphabetic';
  if (v.humain) { x.fillText('Cette voiture, c\'est toi qui la conduis.', 0, 30); return; }
  const c = v.cerveau, ent = monde.regarder(v, new Float64Array(64)); S.penser(c, ent, trace);
  const haut = 26, H = h - haut - 8, xs = [l * 0.29, l * 0.47, l * 0.65, l * 0.81], P = trace.map((co, i) => co.map((_, j) => [xs[i], co.length > 2 ? haut + (j + 0.5) * H / co.length : haut + H * (0.25 + j * 0.5)]));
  x.textAlign = 'center'; for (const [t, q] of [['Voit', l * 0.14], ['Pense', (xs[1] + xs[2]) / 2], ['Fait', l * 0.9]]) x.fillText(t, q, 14);
  let k = 0;
  for (let i = 1; i < P.length; i++) for (let j = 0; j < P[i].length; j++) { k++; for (let a = 0; a < P[i - 1].length; a++) {
    const f = c.w[k++] * trace[i - 1][a], g = Math.min(1, Math.abs(f)); if (g < 0.12) continue;
    const A = P[i - 1][a], B = P[i][j]; x.strokeStyle = f > 0 ? '#1769c2' : '#d93a17'; x.globalAlpha = g * 0.8; x.lineWidth = 0.6 + g * 2; x.beginPath(); x.moveTo(...A); x.bezierCurveTo((A[0] + B[0]) / 2, A[1], (A[0] + B[0]) / 2, B[1], ...B); x.stroke(); } }
  x.globalAlpha = 1;
  P.forEach((co, i) => co.forEach(([a, b], j) => { const s = trace[i][j], g = Math.min(1, Math.abs(s)); x.beginPath(); x.arc(a, b, Math.min(7, H / co.length * 0.42, 7), 0, 7); x.fillStyle = '#fff'; x.fill(); x.globalAlpha = g; x.fillStyle = s > 0 ? '#1769c2' : '#d93a17'; x.fill(); x.globalAlpha = 1; x.strokeStyle = '#10222e'; x.lineWidth = 1.2; x.stroke(); }));
  // Ce qu'elle voit : la voiture et ses rayons
  const cx = l * 0.13, cy = haut + H * 0.66, R = Math.min(l * 0.13, H * 0.6);
  x.lineWidth = 1.5; c.angles.forEach((a, i) => { const d = Math.max(0.05, Math.sqrt(ent[i])) * R, X = cx + Math.sin(a) * d, Y = cy - Math.cos(a) * d; x.strokeStyle = '#10222e'; x.beginPath(); x.moveTo(cx, cy); x.lineTo(X, Y); x.stroke(); x.fillStyle = '#d93a17'; x.beginPath(); x.arc(X, Y, 3, 0, 7); x.fill(); });
  x.fillStyle = '#10222e'; x.fillRect(cx - 4, cy - 7, 8, 14); x.fillText(nb(v.v * 3.6) + ' km/h', cx, cy + 32);
  // Ce qu'elle fait : volant et pédales
  const vx = l * 0.92, r = Math.min(22, l * 0.065), vy = P[3][0][1], gy = P[3][1][1];
  if (c.touches) { dessinerTouches(x, vx, (vy + gy) / 2, r * 1.9, commandes(v), '#d3e0e7'); x.fillStyle = '#10222e'; x.fillText('Touches', vx, (vy + gy) / 2 + r + 19); x.textAlign = 'left'; return; }
  x.save(); x.translate(vx, vy); x.rotate(v.volant * 1.6); x.lineWidth = 4; x.strokeStyle = '#10222e'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.moveTo(-r, 0); x.lineTo(r, 0); x.moveTo(0, 0); x.lineTo(0, r); x.stroke(); x.restore(); x.fillText('Volant', vx, vy + r + 19);
  x.fillStyle = '#e6eef2'; x.fillRect(vx - r, gy - 8, r * 2, 16); x.fillStyle = v.gaz > 0 ? '#1769c2' : '#d93a17'; x.fillRect(vx, gy - 8, v.gaz * r, 16); x.fillStyle = '#10222e'; x.fillRect(vx - 1, gy - 10, 2, 20); x.fillText(v.v < 0 ? v.gaz > 0 ? 'Frein' : 'Recul' : v.gaz >= 0 ? 'Gaz' : 'Frein', vx, gy + 27); x.textAlign = 'left';
}
let survol = null, survolT = null;
function dessinerChronos() {
  const T = E.hist.filter(q => q[3]), der = E.hist[E.hist.length - 1], R = E.records, n = T.slice(-10), moy = n.reduce((s, q) => s + q[3], 0) / (n.length || 1);
  const ligne = (nom, val, d, sens) => el('div', {}, el('dt', { textContent: nom }), el('dd', { textContent: val }), el('dd', { textContent: d, className: sens || '' }));
  const C = E.champion; $('bRecord').disabled = !C;
  $('infoRecord').textContent = !C ? 'Disponible dès le premier tour complet.' : C.t - E.record > 0.0005 ? `La voiture du record n'avait pas été gardée. Voici la meilleure encore disponible, en ${sec(C.t)}, jusqu'au prochain meilleur temps.` : `Le tour de la génération ${nb(C.g)}, en ${sec(C.t)}, départ ${C.tour === 1 || piste.ouvert ? 'arrêté' : 'lancé'}, rejoué à l'identique et en boucle. L'apprentissage attend pendant ce temps.`;
  $('chronos').replaceChildren(...(R.length ? [
    ligne('Record, gén. ' + nb(R[R.length - 1][0]), sec(E.record), R.length > 1 ? ecartT(E.record - R[R.length - 2][1]) : '', 'mieux'),
    ligne('Dernière génération', der && der[3] ? sec(der[3]) : 'aucun tour', der && der[3] ? ecartT(der[3] - E.record) : '', der && der[3] - E.record > 0.0005 ? 'moins' : ''),
    ...(n.length > 1 ? [ligne('Moyenne des ' + n.length + ' dernières', sec(moy), ecartT(moy - E.record), moy - E.record > 0.0005 ? 'moins' : '')] : []),
    ...(R.length < 2 ? [] : [ligne('Premier tour, gén. ' + nb(R[0][0]), sec(R[0][1]), ''), ligne('Gagné depuis', sec(R[0][1] - E.record), '-' + nb((1 - E.record / R[0][1]) * 100, 1) + ' %', 'mieux')])
  ] : [ligne('Record', 'aucun', '')]));
  $('records').replaceChildren(...(R.length ? R.map(([g, t], i) => el('li', {}, el('span', { textContent: 'Gén. ' + nb(g) }), el('b', { textContent: sec(t) }), el('i', { textContent: i ? ecartT(t - R[i - 1][1]) : 'premier' }))).reverse() : [el('li', { textContent: 'Aucun tour complet pour le moment.' })]));
  dessinerTemps();
}
function dessinerTemps() { // record en escalier, et meilleur tour de chaque génération
  const [x, l, h] = toile2d($('courbeT')), R = E.records, fin = Math.max(E.gen - 1, 1); x.font = POLICE; x.fillStyle = '#4b616e';
  const g0 = R.length ? Math.max(R[0][0], +$('periode').value ? fin - 99 : 0) : 0, D = E.hist.filter(q => q[3] && q[0] >= g0), rec = q => R.reduce((a, r) => r[0] <= q ? r[1] : a, 0);
  if (!R.length || fin <= g0) { x.fillText(R.length ? 'La courbe commence à la prochaine génération.' : 'La courbe commence au premier tour complet.', 0, 30); return; }
  const P = [[g0, rec(g0)], ...R.filter(r => r[0] > g0), [fin, E.record]], v = [...P.map(p => p[1]), ...D.map(q => q[3])], bas = Math.min(...v), hautV = Math.max(...v), m = Math.max(0.005, (hautV - bas) * 0.08), a = bas - m, z = hautV + m;
  const g = 62, d = l - 8, b = h - 26, haut = 30, X = q => g + (q - g0) / (fin - g0) * (d - g), Y = q => b - (q - a) / (z - a) * (b - haut);
  const pas = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].find(q => (z - a) / q <= 5) || 100, dec = pas < 0.01 ? 3 : pas < 0.1 ? 2 : pas < 1 ? 1 : 0;
  x.textAlign = 'right'; x.lineWidth = 1; for (let k = Math.ceil(a / pas); k * pas <= z; k++) { x.strokeStyle = '#e6eef2'; x.beginPath(); x.moveTo(g, Y(k * pas)); x.lineTo(d, Y(k * pas)); x.stroke(); x.fillText(nb(k * pas, dec) + ' s', g - 6, Y(k * pas) + 5); }
  x.fillText('Gén. ' + nb(fin), d, h - 6); x.textAlign = 'left'; x.fillText('Gén. ' + nb(g0), g, h - 6);
  x.strokeStyle = '#7f96a3'; x.lineWidth = 1.5; x.lineJoin = 'round'; x.beginPath(); D.forEach((q, i) => i && q[0] - D[i - 1][0] === 1 ? x.lineTo(X(q[0]), Y(q[3])) : x.moveTo(X(q[0]), Y(q[3]))); x.stroke();
  x.strokeStyle = '#d93a17'; x.lineWidth = 3; x.beginPath(); P.forEach((p, i) => { if (i) x.lineTo(X(p[0]), Y(P[i - 1][1])); x.lineTo(X(p[0]), Y(p[1])); }); x.stroke();
  let A = 'Record', B = 'Meilleur tour de la génération';
  if (survolT !== null) { const q = Math.round(g0 + S.borne((survolT - g) / (d - g), 0, 1) * (fin - g0)), t = D.find(o => o[0] === q); A = `Gén. ${nb(q)}, record ${sec(rec(q))}`; B = t ? 'tour ' + sec(t[3]) : ''; x.strokeStyle = '#10222e'; x.lineWidth = 1; x.beginPath(); x.moveTo(X(q), haut); x.lineTo(X(q), b); x.stroke(); }
  x.font = '600 ' + POLICE; x.fillStyle = '#d93a17'; x.fillText(A, 0, 14); const w = x.measureText(A).width; x.fillStyle = '#4b616e'; x.fillText(B, w + 14, 14);
}
$('periode').onchange = dessinerTemps; $('courbeT').onpointermove = e => { survolT = e.offsetX; dessinerTemps(); }; $('courbeT').onpointerleave = () => { survolT = null; dessinerTemps(); };
function dessinerCourbe() {
  if ($('o-progres').hidden) return;
  dessinerChronos();
  const [x, l, h] = toile2d($('courbe')), D = E.hist; x.font = POLICE; x.fillStyle = '#4b616e';
  if (D.length < 2) { x.fillText('La courbe commence après deux générations.', 0, 30); return; }
  const g = 46, d = l - 66, b = h - 26, haut = 12, max = Math.max(piste.L * 0.6, ...D.map(q => q[1])) * 1.06, X = q => g + (q - D[0][0]) / Math.max(1, D[D.length - 1][0] - D[0][0]) * (d - g), Y = q => b - q / max * (b - haut);
  const pas = [50, 100, 200, 250, 500, 1000, 2000].find(q => max / q <= 5) || 5000; x.textAlign = 'right'; x.lineWidth = 1;
  for (let q = 0; q <= max; q += pas) { x.strokeStyle = '#e6eef2'; x.beginPath(); x.moveTo(g, Y(q)); x.lineTo(d, Y(q)); x.stroke(); x.fillText(nb(q), g - 6, Y(q) + 5); }
  for (let q = piste.L, n = 1; q < max && n < 4; q += piste.L, n++) { x.strokeStyle = '#10222e'; x.setLineDash([3, 4]); x.beginPath(); x.moveTo(g, Y(q)); x.lineTo(d, Y(q)); x.stroke(); x.setLineDash([]); x.textAlign = 'left'; x.fillText(n + ' tour' + (n > 1 ? 's' : ''), d + 5, Y(q) + 5); }
  x.textAlign = 'left'; x.fillText('Gén. ' + D[0][0], g, h - 6); x.textAlign = 'right'; x.fillText('Gén. ' + D[D.length - 1][0], d, h - 6);
  for (const [i, c] of [[2, '#7f96a3'], [1, '#d93a17']]) { x.strokeStyle = c; x.lineWidth = i === 1 ? 3 : 2; x.lineJoin = 'round'; x.beginPath(); D.forEach(q => x.lineTo(X(q[0]), Y(q[i]))); x.stroke(); }
  const q = survol === null ? null : D.reduce((a, c) => Math.abs(X(c[0]) - survol) < Math.abs(X(a[0]) - survol) ? c : a);
  x.textAlign = 'left'; x.font = '600 ' + POLICE; const [A, B] = q ? [`Gén. ${q[0]}, meilleure : ${nb(q[1])} m`, `médiane : ${nb(q[2])} m`] : ['Meilleure', 'Médiane'];
  if (q) { x.strokeStyle = '#10222e'; x.lineWidth = 1; x.beginPath(); x.moveTo(X(q[0]), haut); x.lineTo(X(q[0]), b); x.stroke(); }
  x.lineWidth = 4; x.strokeStyle = '#fff'; x.fillStyle = '#d93a17'; x.strokeText(A, g + 6, haut + 8); x.fillText(A, g + 6, haut + 8); const w = x.measureText(A).width; x.fillStyle = '#4b616e'; x.strokeText(B, g + 20 + w, haut + 8); x.fillText(B, g + 20 + w, haut + 8);
}
$('courbe').onpointermove = e => { survol = e.offsetX; dessinerCourbe(); }; $('courbe').onpointerleave = () => { survol = null; dessinerCourbe(); };
function dessinerJournal() { $('journal').replaceChildren(...(E.journal.length ? E.journal : [[E.gen, 'Les IA ne savent encore rien. Leurs premiers réglages sont tirés au hasard.']]).map(([g, t]) => el('li', {}, el('b', { textContent: 'Gén. ' + g }), el('span', { textContent: t })))); }

/* ---------- Éditeur de circuit : plein écran, directement dans la vue 3D ---------- */
const plan = $('plan'), annule = [], refaire = [], choix = new Set(); // plan : le calque des poignées et de la souris ; choix : points choisis
const C = { x: 0, y: 0, z: 0, lacet: 0, tangage: 0.95, dist: 300 }, Cb = { ...C }; // caméra, et où elle va
let cub = -1, outil = null, elt = -1, geste = null, brouillon = null, trait = null, derniere = null, fantome = null, aRefaire = false, survole = null, ailleurs = null, poignees = [], famille = 'route'; // outil : ce que pose un clic sur la route ; elt : élément choisi ; derniere : dernière pièce posée, encore réglable
const enEdition = () => ouvert === 'circuit', borneP = v => S.borne(v, -Ed.LIMITE, Ed.LIMITE), courante = () => brouillon || piste;
// Les objets : [nom, couleur de la pastille, sa hauteur, ce que dit la carte]
const PLAQUES = Vue3D.PLAQUES, OBJETS = {
  depart: ['Départ', '#0f7a35', 11, 'Glisse-le le long de la route. Les voitures partent d\'ici, vers l\'arrivée.'], arrivee: ['Arrivée', '#d42a22', 11, 'Glisse-la le long de la route. Posée avant le départ, elle change le sens de la course.'],
  cp: ['Checkpoint', '#1769c2', 11], bloc: ['Bloc', '#d42a22', 4, 'Le toucher fait perdre la voiture. En mode sauts, on peut passer par-dessus.'],
  turbo: ['Turbo', PLAQUES.turbo, 0.6, 'Il pousse la voiture là où il pointe.'], super: ['Super turbo', PLAQUES.super, 0.6, 'Comme le turbo, en beaucoup plus fort.'],
  reacteur: ['Réacteur', PLAQUES.reacteur, 0.6, 'Pendant 4 s la voiture pèse trois fois moins lourd en l\'air : ses sauts vont bien plus loin. Pris à contresens, il l\'écrase au sol.'],
  moteur: ['Moteur coupé', PLAQUES.moteur, 0.6, 'Plus d\'accélérateur pendant 2,5 s : la voiture roule sur son élan.'], freins: ['Plus de freins', PLAQUES.freins, 0.6, 'Impossible de freiner pendant 5 s.'],
  volant: ['Plus de direction', PLAQUES.volant, 0.6, 'La voiture va tout droit pendant 1 s.'], regule: ['Vitesse bloquée', PLAQUES.regule, 0.6, 'La voiture garde la vitesse qu\'elle a pendant 3 s, même si elle freine.'],
  ralenti: ['Ralenti', PLAQUES.ralenti, 0.6, 'La vitesse maximale est divisée par deux pendant 2 s.'], reinit: ['Remise à zéro', PLAQUES.reinit, 0.6, 'Elle annule l\'effet des autres plaques, sauf celui des turbos.'],
  mur: ['Mur', '#6b7a83', 2.6, 'Il arrête les voitures. Posé le long de la route, il en suit les virages.'], poteau: ['Poteau', '#6b7a83', 5.6, 'Il arrête les voitures. Tu peux aussi le poser dans l\'herbe.'],
  barrieres: ['Barrières', '#6b7a83', 2, 'Des deux côtés : elles gardent les voitures sur la route.'], passage: ['Passage étroit', '#6b7a83', 4.6, 'Un mur en travers, avec une seule ouverture.'],
  chicanes: ['Chicane de murs', '#6b7a83', 2.6, 'Un mur tous les 40 m, d\'un côté puis de l\'autre.'], quilles: ['Slalom de quilles', '#f25500', 3, 'Une quille tous les 18 m, à gauche, à droite, puis au milieu.'],
  bumper: ['Bumper', '#d99a00', 2, 'Il renvoie la voiture sur le côté. De face, elle perd presque toute sa vitesse.'], tourniquet: ['Tourniquet', '#d99a00', 2, 'Un bras qui tourne et pousse les voitures. Les IA le voient bouger.'],
  mobile: ['Mur mobile', '#d99a00', 2.6, 'Il va et vient dans sa longueur, d\'un bord à l\'autre de la route. Les IA le voient bouger.'],
  tunnel: ['Tunnel', '#1769c2', 12, 'Des blocs verts et noirs, façon Trackmania. Ses murs et son plafond sont solides. Il suit les virages, les montées et le dévers.'], verre: ['Tunnel de verre', '#3aa6d0', 13, 'Une cage carrée en barres noires et en verre. Aussi solide que le tunnel, mais on voit au travers.'],
  roche: ['Tunnel dans la roche', '#7d7468', 15, 'Un gros bloc de roche en cubes, couvert d\'herbe. Il déborde d\'environ 4 m de chaque côté.'], anneaux: ['Anneaux lumineux', '#d11f8c', 13, 'Un cadre carré en néon tous les 12 m. Leurs pieds et leur sommet sont solides, entre deux anneaux on peut sortir.'],
  branche: ['Séparateur', '#7a3cc2', 3, 'Une 2e route part d\'ici. Tire son + pour la continuer. Une voiture peut prendre l\'une ou l\'autre.'],
  arbre: ['Arbre', '#4f8f34', 9], sapin: ['Sapin', '#2f6b3a', 12], palmier: ['Palmier', '#4c9a3c', 11], cactus: ['Cactus', '#3c8f4c', 5.5], rocher: ['Rocher', '#7d7a72', 4], drapeau: ['Drapeau', '#d42a22', 10.5], projecteur: ['Projecteur', '#d99a00', 19, 'Il se tourne vers la route la plus proche.'],
  ecran: ['Écran géant', '#222b31', 11, 'Il affiche la génération et le record, face aux voitures qui arrivent.'], tribune: ['Tribune', '#1f6fd0', 7, 'Ses spectateurs regardent la route.'], fleche: ['Panneau de virage', '#d42a22', 4.5, 'Ses flèches montrent tout seules de quel côté tourne la route.'],
  allee: ['Rangées d\'arbres', '#4f8f34', 6, 'Des arbres des deux côtés, sauf là où passe une autre route.'], palmiers: ['Rangées de palmiers', '#4c9a3c', 6, 'Des palmiers des deux côtés, sauf là où passe une autre route.']
}, NOMS = Object.fromEntries(Object.entries(OBJETS).map(([k, q]) => [k, q[0]])), COUL_OBJETS = Object.fromEntries(Object.entries(OBJETS).map(([k, q]) => [k, q[1]])), HAUT_PASTILLE = Object.fromEntries(Object.entries(OBJETS).map(([k, q]) => [k, q[2]])), seTourne = t => !!Ed.TOURNE[t];
const COUL_SOLS = ['#454b52', '#454b52', ...Vue3D.SOLS.slice(2)], SOL_NOMS = ['Route', 'Trou', ...S.SOLS.slice(2).map(q => q.nom)];
// Les éléments du circuit. Un circuit d'avant l'éditeur n'en a pas la liste : ses checkpoints sont aux places d'origine.
const rangTurbo = (k, p = piste) => elementsVus(p).slice(0, k).filter(q => PLAQUES[q.t]).length; // le numéro de sa plaque
const elementsVus = (p = piste) => E.elements || p.controles.slice(1).map(i => ({ t: 'cp', u: p.u[i], e: 0, l: 0 }));

/* Caméra et passage entre l'écran et le terrain */
const versPx = (x, z, y = piste.sol) => scene.ecran(x, y, z, plan.clientWidth, plan.clientHeight) || [-999, -999];
const auDessus = (x, z, y, h, N) => N ? versPx(x + N[0] * h, z + N[2] * h, y + N[1] * h) : versPx(x, z, y + h); // à h m au-dessus de la route, qui peut pencher
function versM(a, b, y = piste.sol) { const r = scene.visee(a, b, plan.clientWidth, plan.clientHeight), t = (y - r.origin.y) / Math.min(-0.02, r.direction.y); return [borneP(r.origin.x + r.direction.x * t), borneP(r.origin.z + r.direction.z * t)]; }
function toucher(a, b, p = piste, de) { // le morceau de route sous la souris, le plus proche de l'œil ; de : le précédent du trait de pinceau, qui reste sur sa route même en croisant un pont
  const { origin: o, direction: d } = scene.visee(a, b, plan.clientWidth, plan.clientHeight); let m = null; if (d.y > -0.01 || p.vide) return null;
  for (let i = 0; i < p.n; i++) {
    if (peint && (p.trou[i] || p.looping && p.looping[i])) continue; // rien à peindre au-dessus du vide, ni dans un looping
    if (S.enMur(p, i)) { // une route en mur ou dans un looping : là où le regard coupe son plan
      const c = p.ch[i], q = p.dev[i], L = p.looping && p.looping[i], tx = L ? p.dx[i] * p.lc[i] : p.dx[i], tz = L ? p.dz[i] * p.lc[i] : p.dz[i], ux = -p.dz[i] * c, uy = -q, uz = p.dx[i] * c, vy = L ? p.ls[i] : Math.tan(p.pente[i]), nx = uy * tz - uz * vy, ny = uz * tx - ux * tz, nz = ux * vy - uy * tx, b = d.x * nx + d.y * ny + d.z * nz; if (Math.abs(b) < 1e-3) continue;
      const t = ((p.x[i] - o.x) * nx + (p.h[i] - o.y) * ny + (p.z[i] - o.z) * nz) / b, x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, l = L ? S.devant(p, i, x, y, z) : (x - p.x[i]) * p.dx[i] + (z - p.z[i]) * p.dz[i], e = (x - p.x[i]) * ux + (y - p.h[i] - l * vy) * uy + (z - p.z[i]) * uz;
      if (t > 0 && Math.abs(e) <= p.demi[i] + 1.5 && Math.abs(l) <= p.pas * 0.8 && (!m || t < m.f)) m = { i, e, f: t, x, z }; continue;
    }
    let e = 0, t = 0, x = 0, z = 0; for (let k = 0; k < (p.dev && p.dev[i] || p.bosse && p.bosse[i] ? 4 : 1); k++) { t = (S.lieu(p, i, e)[1] - o.y) / d.y; x = o.x + d.x * t; z = o.z + d.z * t; e = S.ecart(p, i, x, z); }
    if (!(t > 0 && Math.abs(e) <= p.demi[i] + 1.5 && Math.abs((x - p.x[i]) * p.dx[i] + (z - p.z[i]) * p.dz[i]) <= p.pas * 0.8)) continue;
    let f = t; if (de) { const k = Math.abs(i - de.i); f = (p.ouvert ? k : Math.min(k, p.n - k)) * p.pas; if (f > 20 + 2 * Math.hypot(x - de.x, z - de.z)) continue; } // f : le chemin par la route, trop long si c'est une autre route
    if (!m || f < m.f) m = { i, e, f, x, z };
  } return m;
}
function cadrer() {
  const b = scene.bornes(piste), l = plan.clientWidth || innerWidth, h = plan.clientHeight || innerHeight, T = Math.tan(25 * Math.PI / 180), haut = peint ? 1.5 : 0.95, bas = peint ? 60 : $('basA').offsetHeight + 12; // la place prise par la palette
  Object.assign(Cb, { lacet: 0, tangage: haut, y: 0, dist: Math.max(90, 1.02 * Math.max((b[2] - b[0]) / 2 / (T * l / h), (b[3] - b[1]) / 2 / T * (0.6 + 0.4 * Math.sin(haut)) * h / Math.max(150, h - bas - 90))) }); Cb.x = (b[0] + b[2]) / 2; Cb.z = (b[1] + b[3]) / 2 + (bas - 60) * Cb.dist * T / h / Math.sin(haut);
}
function trameEdition(dt) {
  if (horsCourse() && !geste && !gesteP && !prise && !aRefaire && !choix.size && elt < 0 && !(derniere && !(derniere.libre >= 0))) rentrer(); // plus rien n'est choisi sur l'autre route
  const g = geste; if (g && g.type === 'plan') { const [x, z] = versM(g.a, g.b, C.y), f = v => S.borne(v, -150, 150); C.x = Cb.x = borneP(C.x + f(g.x - x)); C.z = Cb.z = borneP(C.z + f(g.z - z)); }
  const k = 1 - Math.exp(-dt * 9); for (const c in C) C[c] += (Cb[c] - C[c]) * k;
  if (prise) trainer(); if (aRefaire) { aRefaire = false; brouillon = S.creerPiste(E.points, E.largeur, E.sauts, { ...E, trace: true }); voirLibres(); scene.piste(brouillon, true); alerter(brouillon); }
  scene.sansVoitures(); scene.bouger(performance.now() / 1000); scene.libre(C, peint); dessinerPlan(); if (!$('profil').hidden) dessinerProfil(); if (enEdition()) trameTuiles(dt); scene.dessiner();
}

/* Passer d'une route à l'autre */
let pisteCourse = null, aDire = null; // la piste de la course pendant qu'on modifie une autre route, et ce qui a changé entre-temps
const deCourse = () => horsCourse() ? pistesLibres.find(q => q.entiere) || piste : piste;
const manque = () => deCourse().manque.filter(t => t === 'depart' || ![E, ...E.libres].some(F => (F.elements || []).some(q => q.t === t))); // les lignes pas encore posées ; l'arrivée peut être sur n'importe quelle route
const pretCourse = () => { const k = enchainer(); return k ? Ed.pret(S.creerPiste(k.points, E.largeur, true, { ...k, trace: true })) : Ed.pret(deCourse()); };
function lacherChoix() { brouillon = fantome = null; aRefaire = false; choix.clear(); elt = -1; if (derniere && !(derniere.libre >= 0)) derniere = null; }
function activer(n) { // tout ce que fait l'éditeur concerne maintenant la route n
  const retour = E.libres[n].base; lot.clear(); rentrer(); if (retour) return; lacherChoix(); derniere = null; pisteCourse = piste; Ed.activer(E, n, E.largeur, piste); piste = batir(); voirLibres(); scene.piste(piste, true); accorder(); alerter(piste);
}
function rentrer() { // la route de la course reprend sa place. Si rien n'a changé, l'entraînement non plus
  if (!horsCourse()) return; const p = pisteCourse, r = aDire; lacherChoix(); Ed.rentrer(E, piste); pisteCourse = aDire = null; voirLibres();
  if (p && r === null) { piste = p; scene.piste(piste, true); } else changerMonde(r || 'Circuit modifié', true); accorder(); alerter(piste); dessinerChoix();
}
// La route qui n'est pas celle qu'on modifie, sous la souris : { n, elt } sur un de ses objets, { n, k } sur un de ses points, sinon { n }.
function autreRoute(a, b, t) {
  const pres = (l, d) => { let m = -1; l.forEach(([u, v], k) => { const c = Math.hypot(u - a, v - b); if (c < d) { d = c; m = k; } }); return m; }, points = (q, P) => P.map((_, k) => { const i = q.place(k + (q.decal || 0)); return versPx(q.x[i], q.z[i], q.h[i]); });
  if (t && pres(points(piste, E.points), 12) >= 0) return null;
  for (const [n, q] of pistesLibres.entries()) {
    const e = pres(objetsDe(n).map(([, o, h]) => versPx(o.x, o.z, o.y + h)), 17); if (e >= 0) return { n, elt: e };
    const F = E.libres[n], k = pres(points(q, F.points), 11); if (k >= 0 && (F.base || F.boucle || k && k < F.points.length - 1)) return { n, k }; // les bouts d'un morceau servent à le lier
  }
  const n = t ? -1 : pistesLibres.findIndex(q => toucher(a, b, q) || q.branches.some(f => toucher(a, b, f))); return n < 0 ? null : { n };
}
const objetsDe = n => { const q = pistesLibres[n], F = E.libres[n]; return (F.elements || (F.base ? q.controles.slice(1).map(i => ({ t: 'cp', u: q.u[i] })) : [])).map(e => [e, Ed.lieu(q, { ...e, u: e.u + (q.decal || 0) }), HAUT_PASTILLE[e.t]]); }; // [objet, sa place, hauteur de sa pastille]

/* Le calque : poignées, objets, aperçus */
let lieuxDe = null, lieuxL = []; const lieux = p => { if (lieuxDe !== p || lieuxL.length !== E.points.length) { lieuxDe = p; lieuxL = E.points.map((_, i) => p.place(i)); } return lieuxL; };
function bandeau(x, p, i0, i1, couleur) { // colorie la route entre deux morceaux
  const cote = (i, s) => { const [X, Y, Z] = S.lieu(p, i, p.demi[i] * s); return versPx(X, Z, Y); }; x.fillStyle = couleur;
  for (let i = i0; i < i1; i++) { const q = [cote(i, -1), cote(i, 1), cote(i + 1, 1), cote(i + 1, -1)]; if (q.some(v => v[0] === -999)) continue; x.beginPath(); q.forEach(v => x.lineTo(...v)); x.closePath(); x.fill(); }
}
function dessinerPlan() {
  const [x] = toile2d(plan), p = courante(); x.lineJoin = 'round'; x.font = '600 ' + POLICE; x.textAlign = 'center'; x.textBaseline = 'middle';
  const mot = (t, u, v, c = '#10222e') => { x.lineWidth = 5; x.strokeStyle = '#fff'; x.fillStyle = c; x.strokeText(t, u, v); x.fillText(t, u, v); }, rond = (u, v, r, c, bord = '#10222e', l = 2) => { x.beginPath(); x.arc(u, v, r, 0, 7); x.fillStyle = c; x.fill(); x.lineWidth = l; x.strokeStyle = bord; x.stroke(); };
  if (peint) {
    if (survole) { const h = S.lieu(p, survole.i, survole.e)[1]; x.beginPath(); for (let k = 0; k < 20; k++) x.lineTo(...versPx(survole.x + Math.cos(k * 0.31416) * pinceau.r, survole.z + Math.sin(k * 0.31416) * pinceau.r, h)); x.closePath(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); } return;
  }
  if (p.tropSerre) for (let i = 0; i < p.n - 1; i++) if (Math.abs(p.courbe[i]) * p.demi[i] > 0.95) bandeau(x, p, i, i + 1, '#f0301acc');
  if (fantome) bandeau(x, fantome.p, fantome.i0, fantome.i1, '#ffc81ecc');
  const vu = prise ? prise.r : derniere; if (vu && vu.libre >= 0) { const q = pistesLibres[vu.libre]; if (q) bandeau(x, q, q.depart, q.arrivee, prise ? '#ffc81e66' : '#ffc81e40'); } else if (vu && !fantome) { const L = lieux(p); if (vu.a < L.length) bandeau(x, p, L[vu.de], L[vu.a], prise ? '#ffc81e66' : '#ffc81e40'); }
  if (geste && geste.type === 'sol' && survole) bandeau(x, p, Math.min(geste.i, survole.i), Math.max(geste.i, survole.i), COUL_SOLS[outil.sol] + (outil.sol === 1 ? '99' : 'dd'));
  if (trait) { x.lineWidth = Math.max(4, E.largeur * plan.clientHeight / C.dist); x.lineCap = 'round'; x.strokeStyle = '#454b52cc'; x.beginPath(); for (const q of trait) x.lineTo(...versPx(q[0], q[1])); x.stroke(); x.lineCap = 'butt'; }
  const boiteC = (q, c) => { const y = p.sol + q.y, h = q.t === 'bassin' ? 0.3 : q.h, V = [0, 1, 2, 3, 4, 5, 6, 7].map(k => versPx(q.x + (k & 1 ? q.l : 0), q.z + (k & 2 ? q.p : 0), y + (k & 4 ? h : 0))); if (V.some(v => v[0] === -999)) return; x.strokeStyle = c; x.lineWidth = 2.5; x.beginPath(); for (let k = 0; k < 8; k++) for (const j of [1, 2, 4]) if (!(k & j)) { x.moveTo(...V[k]); x.lineTo(...V[k | j]); } x.stroke(); };
  for (const s of lot) if (s[0] === 'c' && E.cubes[+s.slice(1)]) boiteC(E.cubes[+s.slice(1)], '#ffc81e');
  if (E.cubes[cub]) boiteC(E.cubes[cub], '#ffc81e'); else if (outil && outil.cube && viseC) boiteC(viseC, '#ffffff');
  if (p.vide) { poignees = []; return; } // rien n'est encore construit
  for (const n of routesPrises()) { const q = pisteN(n); if (q) bandeau(x, q, q.debut, q.fin, '#ffc81e66'); }
  // Morceaux détachés : un rond blanc à chaque bout, là où ils se lient, et une flèche dans le sens de la route
  const objet = (q, k, o, h, choisi, p) => { const [u, v] = auDessus(o.x, o.z, o.y, h, o.N); if (Ed.LIGNES[q.t]) { rond(u, v, choisi ? 15 : 12, COUL_OBJETS[q.t], choisi ? '#ffc81e' : '#fff', 3); x.fillStyle = '#fff'; x.fillText(q.t === 'depart' ? 'D' : q.t === 'arrivee' ? 'A' : Math.max(1, p.controles.indexOf(o.i)), u, v + 1); } else rond(u, v, choisi ? 10 : 7, COUL_OBJETS[q.t], choisi ? '#ffc81e' : '#fff', 3); };
  const petit = S.borne(p.L / E.points.length * plan.clientHeight / Cb.dist * 0.22, 1.4, 5); // un grand circuit vu en entier : de petits points, pour voir la route
  const point = (q, i, bord) => { const [u, v] = versPx(q.x[i], q.z[i], q.h[i]); bord ? rond(u, v, 9, '#ffffff', '#7a3cc2', 4) : rond(u, v, petit, '#ffc81e', '#10222e', petit * 0.3); };
  for (const [n, q] of pistesLibres.entries()) {
    const F = E.libres[n]; if (!F) continue; if (!outil) F.points.forEach((_, k) => point(q, q.place(k + (q.decal || 0)), Ed.sautDe(F.points, !F.boucle && !(F.base && !F.base.ouvert), k))); if (F.base || F.boucle) continue;
    for (const i of [q.depart, q.arrivee]) rond(...versPx(q.x[i], q.z[i], q.h[i]), 8, '#ffffff', '#1769c2', 3.5);
    const i = (q.depart + q.arrivee) >> 1, [u, v] = versPx(q.x[i], q.z[i], q.h[i]), [u2, v2] = versPx(q.x[i] + q.dx[i] * 6, q.z[i] + q.dz[i] * 6, q.h[i]), l = Math.hypot(u2 - u, v2 - v); if (l < 2) continue;
    const s = enchaine && enchaine.tournes.includes(n) ? -11 : 11, a = (u2 - u) / l * s, b = (v2 - v) / l * s; x.beginPath(); x.moveTo(u + a, v + b); x.lineTo(u - a - b * 0.8, v - b + a * 0.8); x.lineTo(u - a * 0.4, v - b * 0.4); x.lineTo(u - a + b * 0.8, v - b - a * 0.8); x.closePath(); x.fillStyle = '#ffffff'; x.fill(); x.lineWidth = 2; x.strokeStyle = '#1769c2'; x.stroke();
  }
  // Objets : une pastille au-dessus de chacun
  for (const [n, q] of pistesLibres.entries()) if (E.libres[n]) objetsDe(n).forEach(([e, o, h], k) => objet(e, k, o, h, lot.has(`e${numero(n)}:${k}`), q));
  elementsVus(p).forEach((q, k) => objet(q, k, Ed.lieu(p, q), HAUT_PASTILLE[q.t], k === elt || lot.has(`e${actif()}:${k}`), p));
  if (outil && !outil.cube && survole && outil !== 'dessin') { const h = p.h[survole.i], [u, v] = versPx(p.x[survole.i], p.z[survole.i], h); if (outil.t) { const o = versPx(survole.x, survole.z, h); rond(...o, 11, COUL_OBJETS[outil.t], '#fff', 3); } else rond(u, v, 9, outil.sol >= 0 ? COUL_SOLS[outil.sol] : '#ffc81e', '#fff', 3); }
  if (outil && !outil.cube && ailleurs) rond(...versPx(ailleurs.x, ailleurs.z, ailleurs.y), 11, outil.t ? COUL_OBJETS[outil.t] : COUL_SOLS[outil.sol] || '#ffc81e', '#fff', 3); // un outil au-dessus d'une autre route
  if (!outil) dessinerSauts(x, p);
  // Points, puis les poignées de l'endroit choisi
  const L = lieux(p); poignees = []; if (!outil) E.points.forEach((q, i) => { if (!choix.has(i)) point(p, L[i], Ed.sautDe(E.points, E.ouvert, i)); });
  for (const b of boutsLibres(p)) { // un + devant chaque bout qu'on peut prolonger
    const { q, i, sens } = b, c = versPx(q.x[i], q.z[i], q.h[i]), w = versPx(q.x[i] + q.dx[i] * sens * 6, q.z[i] + q.dz[i] * sens * 6, q.h[i]); if (c[0] === -999 || w[0] === -999) continue;
    const l = Math.hypot(w[0] - c[0], w[1] - c[1]) || 1, u = c[0] + (w[0] - c[0]) / l * 42, v = c[1] + (w[1] - c[1]) / l * 42; x.strokeStyle = '#ffc81e'; x.lineWidth = 4; x.beginPath(); x.moveTo(...c); x.lineTo(u, v); x.stroke();
    rond(u, v, 14, '#ffc81e', '#10222e', 2.5); x.fillStyle = '#10222e'; x.fillRect(u - 7, v - 1.5, 14, 3); x.fillRect(u - 1.5, v - 7, 3, 14); poignees.push({ type: 'plus', u, v, n: b.n, k: b.k, sens, amorce: b.amorce }); if (geste && geste.type === 'plus' && geste.o) mot('+ ' + nb(geste.o.longueur) + ' m', c[0] + (u - c[0]) * 2.1, c[1] + (v - c[1]) * 1.75);
  }
  if (geste && geste.type === 'cadre') { x.setLineDash([6, 4]); x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(geste.a, geste.b, geste.a2 - geste.a, geste.b2 - geste.b); x.setLineDash([]); }
  const L2 = [...choix].filter(i => L[i] !== undefined); for (const i of L2) rond(...versPx(p.x[L[i]], p.z[L[i]], p.h[L[i]]), 9, '#f0431e', '#fff', 3);
  const tour = (o, h, X, Z) => { const c = versPx(o.x, o.z, h), w = versPx(o.x + X * RAYON_TOUR, o.z + Z * RAYON_TOUR, h), l = Math.hypot(w[0] - c[0], w[1] - c[1]) || 1, g = Math.max(1, 58 / l), u = c[0] + (w[0] - c[0]) * g, v = c[1] + (w[1] - c[1]) * g; x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.moveTo(...c); x.lineTo(u, v); x.stroke(); rond(u, v, 13, '#7a3cc2', '#fff', 3); x.fillStyle = '#fff'; x.fillText('↻', u, v + 1); poignees.push({ type: 'tour', u, v, x: o.x, z: o.z, y: h }); };
  const T = !outil && elementsVus(p)[elt]; if (T && PLAQUES[T.t] && p.plaques[rangTurbo(elt, p)]) { const q = p.plaques[rangTurbo(elt, p)]; if (seTourne(T.t)) tour(q, p.h[q.i], q.dx, q.dz); }
  if (T && !PLAQUES[T.t] && !Ed.LIGNES[T.t] && T.t !== 'bloc') { const o = Ed.lieu(p, T), a = Math.atan2(p.dx[o.i], p.dz[o.i]) - (T.a || 0) * Math.PI / 180; x.strokeStyle = '#ffc81e'; x.lineWidth = 4; x.beginPath(); for (const m of [...p.murs, ...(p.mobiles || []).map(q => S.placerMobile({ ...q }, 0))]) if (m.k === elt) { x.moveTo(...auDessus(m.x, m.z, m.y, m.haut, m.N1 || m.N)); x.lineTo(...auDessus(m.x2, m.z2, m.y2, m.haut, m.N2 || m.N)); } x.stroke(); if (seTourne(T.t)) tour(o, o.y, Math.sin(a), Math.cos(a)); }
  const m = L2[L2.length - 1]; if (m === undefined || outil) return; const bord = L2.length === 1 && !lot.size && Ed.sautDe(E.points, E.ouvert, m);
  if (bord) { const i = L[m], c = bord.cote ? 1 : -1; let k = i; for (let n = 0; n < p.n && p.trou[k]; n++) k = (k + c + p.n) % p.n; tour({ x: p.x[i], z: p.z[i] }, p.h[i], p.dx[k] * c, p.dz[k] * c); }
  const i = L[m], q = E.points[m], [u, v] = versPx(p.x[i], p.z[i], p.h[i]), fleche = (u, v, c) => { x.fillStyle = c; x.strokeStyle = '#fff'; x.lineWidth = 2; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(u, v + s * 17); x.lineTo(u - 10, v + s * 4); x.lineTo(u + 10, v + s * 4); x.closePath(); x.stroke(); x.fill(); } };
  if (C.tangage < 1.35) { x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.moveTo(u, v - 12); x.lineTo(u, v - 62); x.stroke(); fleche(u, v - 76, '#1769c2'); poignees.push({ type: 'haut', u, v: v - 76 }); mot(nb(q[2] || 0, (q[2] || 0) % 1 ? 1 : 0) + ' m', u, v - 108); }
  if (Ed.loopingDe(E.points, E.ouvert, m) < 0) for (const s of [-1, 1]) { const e = s * (p.demi[i] + 1), [X, Y, Z] = S.lieu(p, i, e), [a0, b0] = versPx(X, Z, Y), g = Math.max(1, 34 / (Math.hypot(a0 - u, b0 - v) || 1)), a = u + (a0 - u) * g, b = v + (b0 - v) * g; rond(a, b, 10, '#0f7a35', '#fff', 3); x.fillStyle = '#fff'; x.fillText('↕', a, b + 1); poignees.push({ type: 'penche', cote: s, u: a, v: b }); }
  if (q[4]) mot(nb(Math.abs(q[4])) + '°', u, v + 26, '#0f7a35');
}
// Profil : la hauteur de la route tout au long du circuit
let gesteP = null;
const mesureProfil = p => { const l = $('profil').clientWidth, h = $('profil').clientHeight, max = gesteP ? gesteP.max : Math.max(16, ...E.points.map(q => (q[2] || 0) * 1.25)); return { max, X: i => 48 + i / (p.n - 1) * (l - 66), Y: y => h - 14 - y / max * (h - 40), H: v => (h - 14 - v) / (h - 40) * max }; };
function dessinerProfil() {
  const [x, l] = toile2d($('profil')), p = courante(), { max, X, Y } = mesureProfil(p); x.font = POLICE; x.fillStyle = '#4b616e';
  const pas = [5, 10, 20, 40].find(q => max / q <= 4) || 40; x.textAlign = 'right'; x.lineWidth = 1; for (let q = 0; q <= max; q += pas) { x.strokeStyle = '#e6eef2'; x.beginPath(); x.moveTo(48, Y(q)); x.lineTo(l - 14, Y(q)); x.stroke(); x.fillText(nb(q) + ' m', 42, Y(q) + 5); }
  x.textAlign = 'left'; x.fillText('Hauteur : glisse un point vers le haut ou le bas', 48, 15);
  for (let i = 0; i < p.n - 1; i++) { if (p.trou[i]) continue; x.fillStyle = COUL_SOLS[p.sols ? p.sols[i] : 0]; x.globalAlpha = 0.35; x.fillRect(X(i), Y(p.base[i]), X(i + 1) - X(i) + 0.6, Y(0) - Y(p.base[i])); } x.globalAlpha = 1;
  x.strokeStyle = '#10222e'; x.lineWidth = 2; x.beginPath(); for (let i = 0; i < p.n; i++) p.trou[i] ? 0 : i && !p.trou[i - 1] ? x.lineTo(X(i), Y(p.base[i])) : x.moveTo(X(i), Y(p.base[i])); x.stroke();
  x.fillStyle = '#1769c2'; for (const i of p.controles.slice(1)) x.fillRect(X(i) - 1.5, Y(0) - 14, 3, 14); const L = lieux(p);
  E.points.forEach((q, i) => { x.beginPath(); x.arc(X(L[i]), Y(q[2] || 0), choix.has(i) ? 8 : 5.5, 0, 7); x.fillStyle = choix.has(i) ? '#f0431e' : '#ffc81e'; x.fill(); x.strokeStyle = '#10222e'; x.lineWidth = 1.5; x.stroke(); });
}
$('profil').onpointerdown = e => {
  const p = piste, m = mesureProfil(p); let k = -1, d = 16; E.points.forEach((q, i) => { const c = Math.hypot(m.X(p.place(i)) - e.offsetX, m.Y(q[2] || 0) - e.offsetY) - (choix.has(i) ? 3 : 0); if (c < d) { d = c; k = i; } });
  if (k < 0) { const i = S.borne(Math.round((e.offsetX - 48) / ($('profil').clientWidth - 66) * (p.n - 1)), 0, p.n - 1); Cb.x = p.x[i]; Cb.z = p.z[i]; return; } // ailleurs : la vue va à cet endroit
  $('profil').setPointerCapture(e.pointerId); choisirOutil(null, true); choisirPoint(k, e.shiftKey);
  gesteP = { y: e.offsetY, max: m.max, avant: photo(), h: new Map([...avecLooping(choix)].map(i => [i, E.points[i][2] || 0])), bouge: false };
};
$('profil').onpointermove = e => {
  if (!gesteP || (!gesteP.bouge && Math.abs(e.offsetY - gesteP.y) < 3)) return; if (!gesteP.bouge) { gesteP.bouge = true; E.doux = E.bords = true; } const m = mesureProfil(piste); monter(gesteP.h, m.H(e.offsetY) - m.H(gesteP.y));
};
$('profil').onpointerup = $('profil').onpointercancel = () => { const g = gesteP; gesteP = null; if (g && g.bouge) { empiler(g.avant); appliquerCircuit(); } };
const monter = (h, d) => { for (const [i, v] of h) E.points[i][2] = Math.round(S.borne(v + d, 0, Ed.HAUT) * 2) / 2; essayer(); };

/* Annuler, rétablir, appliquer */
const CLES = ['points', 'largeur', 'nom', 'zones', 'cubes', 'sauts', 'ouvert', 'elements', 'strict', 'doux', 'bords', 'toursIA', 'libres', 'sautsLibres', 'pose', 'vide', 'absolu'], circuit = () => Object.fromEntries(CLES.map(k => [k, E[k]]));
const photo = () => JSON.stringify(circuit()), remettre = t => Object.assign(E, JSON.parse(t)), histoire = () => { $('bAnnuler').disabled = !annule.length; $('bRefaire').disabled = !refaire.length; };
const empiler = t => { annule.push(t); if (annule.length > 100) annule.shift(); refaire.length = 0; histoire(); }, memoriser = () => { empiler(photo()); E.doux = E.bords = true; derniere = null; };
const essayer = () => { aRefaire = true; }; // la route est redessinée une fois par image au plus
let etaitPret = true; function appliquerCircuit(raison = 'Circuit modifié') {
  const fini = etaitPret; brouillon = null; aRefaire = false;
  if (E.pose && !E.vide) { const P = E.points, c = Ed.rangerLignes(E, S.creerPiste(P, E.largeur, E.sauts, { ...E, trace: true })); E.points = c.points; E.elements = c.elements; if (E.points !== P) { choix.clear(); if (Array.isArray(E.sauts)) E.sauts = true; } }
  const fourche = [E, ...E.libres].some(F => (F.elements || []).some(q => q.t === 'branche')); if (fourche || enchainer()) aPart(); if (E.sautsLibres && !E.libres.length && !fourche) { E.sautsLibres = false; if (!E.points.some(q => q[3] === 1)) E.sauts = false; } if (E.points.some(q => q[8])) E.sauts ||= true; /* un looping demande le vrai poids des voitures */ for (const i of choix) if (i >= E.points.length) choix.delete(i); for (const s of lot) { const [n] = numeros(s); if (!(s[0] === 'c' ? E.cubes[n] : n === actif() || E.libres[place(n)])) lot.delete(s); } voirLibres(); if (horsCourse()) { piste = batir(); scene.piste(piste, true); aDire = raison; sauver(); } else { pisteCourse = aDire = null; changerMonde(raison, true); } if (suivreAmorces()) return appliquerCircuit(raison); if (elt >= elementsVus().length) elt = -1; accorder(); alerter(piste); dessinerChoix(); dessinerCircuits();
  etaitPret = pretCourse(); if (enEdition() && etaitPret && !fini && raison === 'Circuit modifié') annoncer('Circuit prêt ! Conduis, ou lance les IA.', 5);
}
const accorder = () => { $('cSauts').checked = !!E.sauts; $('cStrict').checked = E.strict; $('strict').hidden = !E.sauts; $('tours').hidden = E.ouvert || !!enchaine; $('unTour').hidden = !$('tours').hidden; $(E.ouvert ? 'fOuvert' : 'fBoucle').checked = true; $('bFermer').hidden = !E.ouvert || E.vide; const m = manque()[0]; $('bPoser').hidden = !m || E.vide; $('bPoser').textContent = m === 'arrivee' ? 'Poser l\'arrivée' : 'Poser le départ'; for (const b of ['bConduire', 'bTester']) $(b).classList.toggle('attente', !pretCourse()); conseil(); }; // les cases suivent le circuit
const dire = x => annoncer(x.message[0].toUpperCase() + x.message.slice(1), 5);
function modifier(f, structure = false) { // structure : des points apparaissent ou disparaissent, les éléments restent où ils sont
  const avant = photo(), p0 = piste; derniere = null; E.doux = E.bords = true;
  try { if (structure) E.elements = elementsVus(); f(); if (structure) E.elements = Ed.recaler(E.elements, p0, batir()); } catch (x) { remettre(avant); dire(x); return false; }
  empiler(avant); appliquerCircuit(); return true;
}
const voyager = (de, vers) => { const t = de.pop(); if (!t) return; vers.push(photo()); remettre(t); choix.clear(); lot.clear(); elt = cub = -1; derniere = fantome = null; histoire(); appliquerCircuit(); reglagesCircuit(); compterZones(); };
$('bAnnuler').onclick = () => voyager(annule, refaire); $('bRefaire').onclick = () => voyager(refaire, annule);
function degager() { // la carte de droite ne doit pas cacher les poignées
  const k = [...choix].pop(); if (k === undefined || innerWidth < 860) return; const i = piste.place(k), [u, v] = versPx(piste.x[i], piste.z[i], piste.h[i]), r = $('choix').getBoundingClientRect(), t = plan.getBoundingClientRect(); if (u < r.left - t.left - 50 || v - 130 > r.bottom - t.top) return;
  const [x, z] = versM(u, v, C.y), [x2, z2] = versM(r.left - t.left - 110, v, C.y); Cb.x += x - x2; Cb.z += z - z2;
}
const regarder = i => { Cb.x = piste.x[i]; Cb.z = piste.z[i]; Cb.dist = Math.min(Cb.dist, 220); };
function alerter(p) {
  const k = p === piste && !horsCourse() && enchaine ? enchaine.course : null, l = [...Ed.verifier(p, E.elements, E.auto.vitesseMax * 3.6, E.auto.acceleration), ...(k ? Ed.verifierLiens(k, E.auto.vitesseMax * 3.6) : [])]; $('alerte').hidden = !l.length;
  $('alerte').replaceChildren(...l.slice(0, 2).map(m => el('li', {}, el('button', { textContent: m.texte, title: 'Voir l\'endroit', onclick: () => { if (m.x !== undefined) Object.assign(Cb, { x: m.x, z: m.z, dist: Math.min(Cb.dist, 220) }); else if (m.i >= 0 && m.i < piste.n) regarder(m.i); } }))));
  if (k) p = k; const s = Ed.sauts(p).length - (k ? k.liens.length : 0), c = p.controles.length - 1, h = Math.max(...p.base) - Math.min(...p.base); $('infoCircuit').textContent = `${nb(p.L)} m, ${c} checkpoint${c > 1 ? 's' : ''}, ${s} saut${s > 1 ? 's' : ''}, ${nb(h)} m de dénivelé.`;
}

/* Le départ et l'arrivée se posent à la fin, pour valider le circuit */
function demander() { // ce qu'il manque pour rouler ; rend vrai si rien
  rentrer();
  if (Ed.pret(pisteIA())) return true; const m = manque()[0]; if (E.vide) annoncer('Pose d\'abord des morceaux de route', 5); else if (!m) annoncer('L\'arrivée est trop près du départ : éloigne-les', 5); else { choisirFamille('lignes'); choisirOutil({ t: m }); annoncer(m === 'depart' ? 'Clique sur la route, là où les voitures partent' : 'Clique sur la route, là où la course finit', 5); } return false;
}
$('bPoser').onclick = demander;
function poserLigne(t, ou, p) { // une seule ligne de chaque sorte. Sur un circuit d'avant, l'autre reste là où elle était. Le départ fait de sa route celle de la course ; l'arrivée peut être sur une autre, même pas reliée
  const A = E.libres.find(F => F.base);
  if (A) {
    let { base, elements, ...F } = A; if (!base.pose) { // un circuit d'avant : ses lignes étaient aux deux bouts, sans être des objets
      const q = pistesLibres.find(q => q.entiere); elements = [...(elements || (q ? q.controles.slice(1).map(i => ({ t: 'cp', u: q.u[i], e: 0, l: 0 })) : [])), objetNeuf('depart'), ...(base.ouvert ? [objetNeuf('arrivee', { u: F.points.length - 1 })] : [])]; base = { ...base, pose: true }; }
    const l = (elements || []).filter(q => q.t !== t); aPart(); E.libres = E.libres.map(G => G !== A ? G : l.some(q => q.t === 'depart') ? { ...A, base, elements: l } : { ...F, ...(l.length ? { elements: l } : {}), ...(base.ouvert ? {} : { boucle: true }) });
  }
  E.libres = E.libres.map(F => { if (!(F.elements || []).some(q => q.t === t)) return F; const { elements, ...G } = F, l = elements.filter(q => q.t !== t); return l.length || F.base ? { ...G, elements: l } : G; }); // elle n'est plus ailleurs
  const seule = t === 'arrivee' && E.libres.some(F => (F.elements || []).some(q => q.t === 'depart')); // l'arrivée sur une autre route que le départ
  E.elements = elementsVus(p); if (!E.pose) { E.pose = true; if (E.ouvert) E.elements = [...E.elements, objetNeuf('depart'), objetNeuf('arrivee', { u: E.points.length - 1 })]; }
  if (!E.ouvert && !seule) t = 'depart'; const q = objetNeuf(t); placerElement(q, { i: S.borne(ou.i, p.debut, p.fin), e: 0 }, p); E.elements = [...E.elements.filter(q => q.t !== t), q]; return { de: 0, a: 0 };
}
const surLibre = (a, b, l = pistesLibres) => { for (let n = 0; n < l.length; n++) { const t = toucher(a, b, l[n]); if (t) return { sur: n, x: t.x, z: t.z, y: l[n].h[t.i] }; } return null; }; // sur une autre route que celle qu'on modifie
function vider() { // plus de route ici : celle de la course, ou le premier morceau détaché, la remplace ; sinon le terrain redevient vide
  const n = E.libres.findIndex(F => F.base); if (n >= 0) { Ed.rentrer(E); E.libres = E.libres.filter((_, i) => i !== n); return; } // une autre route que celle de la course
  if (E.libres.length) { Ed.activer(E, 0, E.largeur); E.libres = E.libres.filter(F => !F.base); } else Object.assign(E, { points: copie(NOUVEAU.points), vide: true, ouvert: true, pose: true, elements: [] });
}

/* Les pièces : chacune se pose d'un clic */
const BOSSE = v => ['Bosse au milieu', v, 0, Ed.BOSSE, 0.1, v => v ? nb(v, 1) + ' m' : 'aucune'], MILIEU = v => ['Milieu de la route', v, -Ed.CREUX, Ed.BOSSE, 0.1, v => v ? (v > 0 ? 'bosse de ' : 'creux de ') + nb(Math.abs(v), 1) + ' m' : 'plat'], M = (nom, val, a, b, pas = 1) => [nom, val, a, b, pas, v => nb(v) + ' m'], DEG = (nom, val, a, b, pas) => [nom, val, a, b, pas, v => nb(v) + '°'], MONTEE = ['Montée', 0, -40, 40, 1, v => v < 0 ? nb(-v) + ' m de descente' : nb(v) + ' m'], PENCHE = (v, max = 90) => DEG('Inclinaison', v, 0, max, 5), PIECES = {}; // f : prolonge la route ; sinon, relief posé sur la route
PIECES.droite = { nom: 'Ligne droite', r: { longueur: M('Longueur', 80, 20, 400, 5), montee: MONTEE }, f: (P, o) => Ed.ligne(P, o) };
for (const [c, s, t] of [['g', -1, 'gauche'], ['d', 1, 'droite']]) {
  const tourne = (P, o) => Ed.composees.tourne(P, { ...o, angle: s * (o.tours ? o.tours * 360 : o.angle) });
  for (const [a, R] of [[30, 60], [45, 55], [60, 50], [90, 45], [135, 40], [180, 40]]) PIECES['virage-' + (a === 90 ? '' : a + '-') + c] = { nom: `Virage ${a}° à ${t}`, r: { angle: DEG('Angle', a, 15, 180, 5), rayon: M('Rayon', R, 15, 200, 5), montee: MONTEE, devers: PENCHE(0) }, f: tourne };
  const compo = (k, nom, piece, r) => { PIECES[k + '-' + c] = { nom: nom + ' à ' + t, r, f: (P, o) => Ed.composees[piece](P, o, s) }; };
  compo('resserre', 'Virage qui se resserre', 'resserre', { rayon: M('Rayon à la fin', 25, 15, 80, 5) }); compo('decale', 'Décalage', 'decale', { angle: DEG('Angle', 35, 10, 80, 5), rayon: M('Rayon', 45, 15, 120, 5) });
  compo('vrille', 'Vrille', 'vrille', { angle: DEG('Inclinaison', 40, 10, 60, 5), longueur: M('Longueur', 160, 80, 400, 10) }); compo('escargot', 'Escargot', 'escargot', { rayon: M('Rayon au départ', 75, 50, 160, 5), tours: ['Tours', 1.75, 1, 3, 0.25, v => nb(v, v % 1 ? 2 : 0)], montee: M('Montée', 16, 10, 60) });
  compo('saut-virage', 'Saut en virage', 'sautVirage', { trou: M('Longueur du trou', 30, 10, 100, 5), hauteur: M('Hauteur du tremplin', 5, 2, 20), angle: DEG('Angle', 45, 15, 90, 5), rayon: M('Rayon', 60, 30, 150, 5) });
  compo('saut-decale', 'Saut décalé', 'sautDecale', { trou: M('Longueur du trou', 40, 10, 150, 5), decalage: M('Décalage de la réception', 20, 0, 80, 1), tourne: DEG('Angle de la réception', 0, 0, 90, 5), hauteur: M('Hauteur du tremplin', 5, 2, 20) });
  compo('parois', 'Murs alternés', 'paroisAlternees', { nombre: ['Murs', 2, 2, 5, 1, v => nb(v)], devers: PENCHE(70), longueur: M('Longueur d\'un mur', 50, 20, 200, 5) }); compo('zigzag', 'Angles droits', 'zigzag', { nombre: ['Angles', 4, 2, 8, 1, v => nb(v)], longueur: M('Longueur des lignes droites', 25, 5, 100, 5), rayon: M('Rayon', 18, 14, 40) });
  compo('toboggan', 'Toboggan', 'toboggan', { hauteur: M('Hauteur', 20, 8, 40), rayon: M('Rayon', 35, 25, 90, 5), devers: PENCHE(35) }); compo('colimacon', 'Descente en spirale', 'colimacon', { hauteur: M('Hauteur', 26, 10, 60), tours: ['Tours', 1.5, 1, 4, 0.5, v => nb(v, v % 1 ? 1 : 0)], rayon: M('Rayon', 38, 25, 100), devers: PENCHE(30) });
  compo('croisee', 'Boucle croisée', 'croisee', { rayon: M('Rayon', 45, 30, 120, 5), hauteur: M('Hauteur du pont', 9, 7, 30) }); compo('fer', 'Fer à cheval', 'ferACheval', { rayon: M('Rayon', 35, 20, 100, 5), ouverture: DEG('Ouverture', 40, 10, 60, 5) });
  PIECES['mur-' + c] = { nom: 'Virage vertical à ' + t, r: { angle: DEG('Angle', 180, 45, 360, 15), rayon: M('Rayon', 60, 25, 200, 5), devers: PENCHE(90), montee: MONTEE }, f: tourne };
  PIECES['paroi-' + c] = { nom: 'Route à 90° à ' + t, r: { longueur: M('Longueur du mur', 80, 20, 400, 10), devers: PENCHE(90), montee: MONTEE }, f: (P, o) => Ed.composees.mur(P, o, s) };
  PIECES['looping-' + c] = { nom: 'Looping, sortie à ' + t, r: { hauteur: M('Hauteur', 24, S.LOOPING[0], 60) }, f: (P, o) => Ed.composees.looping(P, { ...o, ecart: Math.max(22, E.largeur + 8) }, s) };
  PIECES['montee-' + c] = { nom: 'Montée qui tourne à ' + t, r: { montee: M('Hauteur', 12, 1, 40), angle: DEG('Angle', 90, 15, 270, 15), rayon: M('Rayon', 60, 20, 200, 5), devers: PENCHE(0) }, f: tourne };
  PIECES['toupie-' + c] = { nom: 'Toupie à ' + t, r: { tours: ['Tours', 1, 1, 5, 0.5, v => nb(v, v % 1 ? 1 : 0)], rayon: M('Rayon', 32, 20, 100, 2), devers: PENCHE(45), montee: M('Montée', 14, 8, 70) }, f: tourne };
  PIECES['releve-' + c] = { nom: 'Virage relevé à ' + t, r: { angle: DEG('Angle', 90, 15, 180, 5), devers: PENCHE(35), rayon: M('Rayon', 55, 15, 200, 5), montee: MONTEE }, f: tourne };
  PIECES['epingle-' + c] = { nom: 'Épingle à ' + t, r: { rayon: M('Rayon', 18, 12, 40), montee: MONTEE, devers: PENCHE(0) }, f: (P, o) => tourne(P, { ...o, angle: 180 }) };
  PIECES['spirale-' + c] = { nom: 'Spirale à ' + t, r: { tours: ['Tours', 2, 1, 5, 0.5, v => nb(v, v % 1 ? 1 : 0)], montee: M('Montée', 24, 10, 70), rayon: M('Rayon', 45, 25, 120, 5), devers: PENCHE(15) }, f: tourne };
}
PIECES.s = { nom: 'S', r: { angle: DEG('Angle', 60, 20, 120, 5), rayon: M('Rayon', 40, 15, 120, 5), devers: PENCHE(0) }, f: (P, o) => Ed.composees.tourne(Ed.composees.tourne(P, { ...o, angle: -o.angle }), o) };
// Un séparateur : la première route s'écarte d'un côté, et el, l'objet posé dessus, ajoute la 2e de l'autre. Au milieu d'une route, seul l'objet est ajouté : rien d'autre ne bouge. La réunion est le même, à l'envers.
for (const [k, nom, inv] of [['fourche', 'Séparateur', false], ['jonction', 'Réunion de 2 routes', true]]) { const large = o => ({ ...o, ecart: Math.max(o.ecart, E.largeur + 4) }); PIECES[k] = { nom, r: { longueur: M('Longueur', S.BRANCHE.l, 40, 200, 5), ecart: M('Écart entre les deux routes', S.BRANCHE.e, 16, Ed.BRANCHE_E) }, f: (P, o) => Ed.composees.fourche(P, large(o), inv ? -1 : 1), el: o => ({ t: 'branche', u: 0, e: large(o).ecart, l: o.longueur, ...(inv ? { inv: true } : {}) }) }; }
PIECES.montee = { nom: 'Montée', r: { montee: M('Hauteur', 10, 1, 40), longueur: M('Longueur', 80, 20, 400, 5) }, f: (P, o) => Ed.ligne(P, o) };
PIECES.descente = { nom: 'Descente', r: { montee: M('Hauteur', 10, 1, 40), longueur: M('Longueur', 80, 20, 400, 5) }, f: (P, o) => { const h = P[P.length - 1][2] || 0; if (h < 0.5) throw new Error('la route est déjà au sol : pose d\'abord une montée'); return Ed.ligne(P, { longueur: o.longueur, montee: -Math.min(h, o.montee) }); } };
const NOMBRE = v => ['Nombre', v, 1, 6, 1, v => nb(v)];
PIECES.bosse = { nom: 'Bosse', r: { hauteur: M('Hauteur', 4, 1, 20), longueur: M('Longueur', 60, 30, 160, 5) } }; PIECES.vagues = { nom: 'Vagues', r: { hauteur: M('Hauteur', 2, 1, 8), nombre: NOMBRE(3) } };
for (const [n, t] of SOL_NOMS.entries()) PIECES['sol-' + n] = { nom: t, sol: n, r: { longueur: M('Longueur', 40, 10, 300, 5) } };
// Les genres de route : peints au pinceau comme un sol (numéros 10 et plus), ou en pièces toutes prêtes. Ce qui prolonge une route en garde le genre.
[['Route simple', '#454b52'], ['Route à barrières', '#e9edee'], ['Route avec bosse', '#8f9599'], ['Bosse et barrières', '#1f8a4c'], ['Route creuse', '#5d7f9c'], ['Creux et barrières', '#1769c2']].forEach(([t, c], k) => { const n = Ed.GENRE + k; SOL_NOMS[n] = t; COUL_SOLS[n] = c; PIECES['sol-' + n] = { nom: t, sol: n, r: { longueur: M('Longueur', 60, 10, 300, 5) } }; });
for (const [g, t] of [[1, 'Barrières'], [2, 'Bosse'], [3, 'Bosse et barrières'], [4, 'Creux'], [5, 'Creux et barrières']]) for (const [k, n] of [['droite', 'tout droit'], ['virage-g', 'à gauche'], ['virage-d', 'à droite']]) {
  const [b, h] = Ed.GENRES[g], d = PIECES[k]; PIECES[`g${g}-${k}`] = { nom: `${t}, ${n}`, r: { ...d.r, ...(h > 0 ? { bosse: BOSSE(h) } : h ? { creux: M('Profondeur du creux', -h, 0.5, Ed.CREUX, 0.1).slice(0, 5).concat(v => nb(v, 1) + ' m') } : {}) }, f: (P, o) => Ed.enGenre(P, [b, h > 0 ? o.bosse : h ? -o.creux : 0], P => d.f(P, o)) };
}
const SAUT = (trou, hauteur) => ({ trou: M('Longueur du trou', trou, 10, 150, 5), hauteur: M('Hauteur du tremplin', hauteur, 2, 20) }), simple = (k, nom, r) => { PIECES[k] = { nom, r, f: (P, o) => Ed.composees[k](P, o) }; }; // profil : la forme du relief, dans Ed.PROFILS, si elle n'a pas le nom de la pièce
PIECES['petit-saut'] = { nom: 'Petit saut', profil: 'tremplin', r: SAUT(20, 3) }; PIECES['grand-saut'] = { nom: 'Grand saut', profil: 'tremplin', r: SAUT(75, 9) };
PIECES.sauts = { nom: 'Sauts à la suite', r: { ...SAUT(30, 4), nombre: ['Nombre', 2, 2, 5, 1, v => nb(v)] } }; PIECES.perche = { nom: 'Saut vers un pont', r: { ...SAUT(35, 7), longueur: M('Longueur du pont', 40, 15, 200, 5) } }; PIECES.falaise = { nom: 'Saut de la falaise', r: { trou: M('Longueur du trou', 60, 20, 150, 5), hauteur: M('Hauteur de la falaise', 14, 5, 40) } };
PIECES.dosdane = { nom: 'Dos d\'âne', profil: 'bosse', r: { hauteur: M('Hauteur', 1.5, 0.5, 5, 0.5), longueur: M('Longueur', 30, 20, 60, 5) } }; PIECES.pont = { nom: 'Pont', r: { hauteur: M('Hauteur', 8, 2, 30), longueur: M('Longueur', 60, 10, 300, 5) } }; PIECES.montagnes = { nom: 'Montagnes russes', r: { hauteur: M('Hauteur', 14, 3, 40) } };
simple('escalier', 'Escalier', { nombre: ['Marches', 3, 1, 8, 1, v => nb(v)], montee: M('Hauteur d\'une marche', 4, 1, 8) }); simple('serpentin', 'Serpentin', { nombre: ['Épingles', 4, 2, 8, 1, v => nb(v)], longueur: M('Longueur des lignes droites', 40, 10, 200, 5), rayon: M('Rayon', 20, 14, 50) });
for (const [k, nom, l] of [['retrecie', 'Route étroite', 7], ['elargie', 'Route très large', 28]]) PIECES[k] = { nom, r: { longueur: M('Longueur', 60, 10, 300, 5), largeur: M('Largeur', l, 6, 40) }, f: (P, o) => Ed.composees.retrecie(P, o) };
PIECES.rafale = { nom: 'Bosses serrées', r: { hauteur: M('Hauteur', 0.6, 0.2, 1.5, 0.1).slice(0, 5).concat(v => nb(v, 1) + ' m'), nombre: ['Nombre', 7, 3, 20, 1, v => nb(v)] } }; PIECES.cuvette = { nom: 'Cuvette', r: { hauteur: M('Hauteur', 12, 4, 40), longueur: M('Longueur', 90, 50, 250, 5) } }; PIECES.plongeon = { nom: 'Grand plongeon', r: { hauteur: M('Hauteur', 25, 8, 60) } };
PIECES.gradins = { nom: 'Sauts qui montent', r: { ...SAUT(22, 4), nombre: ['Nombre', 3, 2, 5, 1, v => nb(v)] } }; PIECES.cloche = { nom: 'Tremplin raide', r: SAUT(45, 8) }; PIECES.pontCoupe = { nom: 'Pont coupé', r: { trou: M('Longueur du trou', 30, 10, 100, 5), hauteur: M('Hauteur du pont', 9, 4, 30), longueur: M('Longueur de chaque moitié', 40, 25, 150, 5) } }; PIECES.ilots = { nom: 'Îlots', r: { trou: M('Longueur des trous', 18, 8, 40), nombre: ['Trous', 3, 2, 6, 1, v => nb(v)], hauteur: M('Hauteur', 6, 2, 30) } };
simple('entonnoir', 'Entonnoir', { large: M('Largeur au début', 28, 6, 40), etroit: M('Largeur à la fin', 8, 6, 40), longueur: M('Longueur', 90, 30, 300, 10) }); simple('lacets', 'Lacets en montée', { nombre: ['Épingles', 3, 2, 8, 1, v => nb(v)], montee: M('Montée par épingle', 6, 1, 15), longueur: M('Longueur des lignes droites', 50, 10, 200, 5), rayon: M('Rayon', 28, 18, 60) });
PIECES.slalom = { nom: 'Slalom', profil: 'chicane', r: { decalage: M('Écart', 6, 3, 20), nombre: ['Nombre', 5, 3, 8, 1, v => nb(v)] } };
PIECES.assemblage = { nom: 'Morceaux assemblés', r: {}, f: (P, o) => Ed.copier(o.F)(P) }; // des pièces détachées liées entre elles
PIECES.tremplin = { nom: 'Saut', r: { trou: M('Longueur du trou', 40, 10, 150, 5), hauteur: M('Hauteur du tremplin', 5, 2, 20) } }; PIECES.chicane = { nom: 'Chicane', r: { decalage: M('Écart', 8, 3, 20), nombre: NOMBRE(2) } };
// Formes simples : [nom, taille d'un circuit entier, taille au milieu d'une route]. Sur un circuit neuf la forme devient le circuit, sinon la route en fait le tour.
const FORMES = { cercle: ['Cercle', { longueur: 180 }, { longueur: 100 }], ovale: ['Ovale', { longueur: 260, largeur: 120 }, { longueur: 140, largeur: 70 }], carre: ['Carré', { longueur: 180 }, { longueur: 100 }], rectangle: ['Rectangle', { longueur: 260, largeur: 130 }, { longueur: 140, largeur: 75 }], losange: ['Losange', { longueur: 280, largeur: 170 }, { longueur: 150, largeur: 95 }], triangle: ['Triangle', { longueur: 230 }, { longueur: 130 }], hexagone: ['Hexagone', { longueur: 220 }, { longueur: 120 }], etoile: ['Étoile', { longueur: 340, arrondi: 35 }, { longueur: 170, arrondi: 20 }] };
for (const [k, [nom, , t]] of Object.entries(FORMES)) PIECES[k] = { nom, forme: true, f: (P, o) => Ed.tourDe(P, k, o), r: { longueur: M(t.largeur ? 'Longueur' : 'Taille', t.longueur, k === 'etoile' ? 130 : 60, 600, 10), ...(t.largeur ? { largeur: M('Largeur', t.largeur, 50, 400, 10) } : {}), ...(k === 'cercle' || k === 'ovale' ? {} : { arrondi: M('Arrondi des coins', 20, 10, 80, 5) }) } };
const neuve = () => E.vide || !E.pose && E.ouvert && E.points.length <= 4 && !E.libres.length; // rien n'est encore construit
function taillerForme(k) { const d = PIECES[k]; if (d && d.forme && d.grand !== neuve()) { d.grand = neuve(); Object.assign(valeurs[k], FORMES[k][d.grand ? 1 : 2]); } }
const valeurs = Object.fromEntries(Object.entries(PIECES).map(([k, p]) => [k, Object.fromEntries(Object.entries(p.r).map(([c, r]) => [c, r[1]]))]));
// Les morceaux détachés d'un circuit enregistré : { points, c0, c1, nom, o }, o étant les réglages de la pièce.
const lireLibres = l => Ed.lireLibres(l).map(F => { const d = Object.hasOwn(PIECES, F.nom) && PIECES[F.nom], o = {}; if (!d || d.sol !== undefined) return { ...F, nom: 'assemblage', o }; for (const [c, r] of Object.entries(d.r)) o[c] = Number.isFinite(F.o[c]) ? S.borne(F.o[c], r[2], r[3]) : r[1]; return { ...F, o }; });
DEFAUT.libres = []; E.libres = lireLibres(E.libres);
const source = (nom, o) => PIECES[nom].f ? P => PIECES[nom].f(P, o) : P => Ed.relief(P, Ed.PROFILS[PIECES[nom].profil || nom](o)); // la pièce, au bout d'une route
const commeBloc = (p = piste) => E.ouvert ? { points: E.points, c0: S.cap(p, p.debut), c1: Ed.capFinal(E.points) } : null;
const trouer = r => { if (E.points.some(q => q[3] === 1)) E.sauts ||= true; return r; };
/* Change le circuit. Rend les points de la pièce { de, a }, ou { libre: son numéro } si elle reste détachée. ou :
   { k } après un point, { i, e } sur la route, au morceau i ; { x, z, tour } dans l'herbe, où elle se lie si elle touche presque une route, sauf avec { libre: true } ; { bout, inv } liée à un bout ; { x, z, tour, pres: true } à la place de la portion la plus proche. */
const objetNeuf = (t, o) => ({ t, u: 0, e: 0, l: Ed.TAILLES[t][0], ...(Ed.HAUTS[t] ? { h: Ed.HAUTS[t][0] } : {}), ...(Ed.VITESSES[t] ? { v: Ed.VITESSES[t][0] } : {}), ...o });
const avecLooping = l => new Set([...l].flatMap(i => { const k = Ed.loopingDe(E.points, E.ouvert, i); return k < 0 ? [i] : [k, (k + 1) % E.points.length]; })); // l'entrée et la sortie d'un looping bougent ensemble
const aPart = () => { if (!E.sauts) E.sauts = E.sautsLibres = true; }; // une route à part ne sert que si on peut quitter le circuit : la règle suit, et repart avec la dernière
function construire(nom, o, ou) {
  if (ou && ou.sur >= 0) { // sur une autre route : c'est elle qu'on modifie
    Ed.activer(E, ou.sur, E.largeur); const p = S.creerPiste(E.points, E.largeur, E.sauts, { ...E, trace: true }), i = Ed.proche(p, ou.x, ou.z, ou.y); ou = ou.pres ? { ...ou, sur: -1 } : { i, e: S.ecart(p, i, ou.x, ou.z) };
  }
  const morceau = (x, z, tour) => { const F = avecBranche(Ed.bloc(source(nom, o), x, z, tour)), g = ou.garde; if (g) { F.elements = Ed.reporter(g.elements, g, F, E.largeur); if (g.boucle) F.boucle = true; avecBranche(F); } return F; }; // garde : ce qui était déjà posé dessus
  const d = PIECES[nom], entier = d && d.forme && neuve();
  function avecBranche(F) { if (!d.el) return F; const q = d.el(o), l = F.elements || [], k = l.findIndex(e => e.t === 'branche'); q.u = q.inv ? 0 : F.points.length - 1; F.elements = k < 0 ? [...l, q] : l.map((e, i) => i === k ? q : e); return F; }
  if (E.vide && !entier) { if (!d || d.sol !== undefined) throw new Error('pose d\'abord un morceau de route'); const F = avecBranche(Ed.bloc(source(nom, o), ou.x, ou.z, ou.tour)); E.points = Ed.etoffer(F, E.largeur); E.elements = [...(E.elements || []), ...Ed.reporter(F.elements, F, { ...F, points: E.points }, E.largeur)]; E.vide = false; return trouer({ de: 0, a: E.points.length - 1 }); } // le premier morceau devient le circuit
  if (ou && ou.libre && !entier) { if (E.libres.length >= 60) throw new Error('60 morceaux détachés au plus'); aPart(); const F = morceau(ou.x, ou.z, ou.tour), h = solBas() + (ou.h || 0); if (h) for (const q of F.points) q[2] = S.borne(q[2] + h, 0, Ed.HAUT); E.libres = [...E.libres, { ...F, nom, o: { ...o } }]; return { de: 0, a: 0, libre: E.libres.length - 1 }; }
  if (ou && ou.accroche) { aPart(); const F = Ed.accrocher(morceau(), ou.accroche, ou.inv); E.libres = [...E.libres, { ...F, nom: ou.inv ? 'assemblage' : nom, o: ou.inv ? {} : { ...o } }]; return { de: 0, a: 0, libre: E.libres.length - 1 }; } // au bout de la 2e route d'un séparateur
  if (ou && ou.bout && ou.bout[0] >= 0) { const { points, c0, c1, elements, libres } = Ed.lier(null, E.libres, morceau(), ou, E); aPart(); E.libres = [...libres, { points, c0, c1, nom: 'assemblage', o: {}, ...(elements.length ? { elements } : {}) }]; return { de: 0, a: 0, libre: libres.length }; } // deux morceaux détachés : le circuit ne change pas
  const p = S.creerPiste(E.points, E.largeur, E.sauts, { ...E, trace: true }), fin = E.points.length - 1, recaler = () => { E.elements = Ed.recaler(E.elements, p, S.creerPiste(E.points, E.largeur, E.sauts, { ...E, trace: true })); }; E.doux = E.bords = true; E.elements = elementsVus(p);
  if (nom === 'depart' || nom === 'arrivee') return poserLigne(nom, ou, p);
  if (!d) { if (E.elements.length >= 200) throw new Error('200 objets au plus'); const q = objetNeuf(nom, o); placerElement(q, ou, p); E.elements = [...E.elements, q]; return { de: 0, a: 0 }; }
  if (d.sol !== undefined) {
    const m = Math.round(o.longueur / 2 / p.pas), f = i => p.ouvert ? S.borne(i, p.debut, p.fin) : (i + p.n) % p.n, u = f(ou.i - m), v = f(ou.i + m), xz = [u, v].map(i => [p.x[i], p.z[i]]); const P = E.points; E.points = Ed.peindreSol(p, P, u, v, d.sol); if (d.sol === 1) { E.sauts ||= true; E.points = Ed.elancer(E.points, P, E.largeur, E.ouvert); } recaler();
    const [de, a] = xz.map(([x, z]) => E.points.reduce((k, q, j) => Math.hypot(q[0] - x, q[1] - z) < Math.hypot(E.points[k][0] - x, E.points[k][1] - z) ? j : k, 0)); return { de, a };
  }
  if (entier) {
    const m = j => ou && ou.x !== undefined ? [ou.x, ou.z][j] : E.points.reduce((s, q) => s + q[j], 0) / E.points.length; E.points = Ed.forme(nom, o, m(0), m(1), 0); E.ouvert = E.vide = false; E.elements = []; return { de: 0, a: E.points.length - 1 };
  }
  if (d.el && !ou.bout && !(E.ouvert && ou.k === fin)) { // au milieu d'une route : elle ne bouge pas, la 2e route s'y ajoute
    const i = ou.pres ? Ed.proche(p, ou.x, ou.z) : ou.i ?? p.place(ou.k), q = d.el(o), j = i + (q.inv ? 0 : Math.round(q.l / p.pas)), k = ou.k ?? Math.min(fin, Math.floor(p.u[i])); q.u = +p.u[p.ouvert ? S.borne(j, p.debut, p.fin) : j % p.n].toFixed(3); E.elements = [...E.elements, q]; return { de: k, a: k };
  }
  if (ou.bout) {
    const F = morceau(), /* un saut garde son sens */ r = Ed.lier(commeBloc(p), E.libres, F, ou.seul ? { ...ou, inv: !F.points.some(q => q[3] === 1) } : ou, E); E.points = r.points; E.libres = r.libres; E.ouvert = !r.ferme; E.elements = [...E.elements.map(q => ({ ...q, u: q.u + r.devant })), ...r.elements]; return trouer(r);
  }
  if (ou.pres) { const r = Ed.deposer(E.points, E, ou.x, ou.z, ou.tour, source(nom, o)); E.points = r.points; trouer(); recaler(); if (ou.garde) { const F = morceau(); E.elements = [...E.elements, ...F.elements.map(q => ({ ...q, u: r.de + q.u / (F.points.length - 1) * (r.a - r.de) }))]; } return r; }
  if (d.f) {
    const k = ou.k ?? Math.min(fin, Math.floor(p.u[ou.i])), i = p.place(k), cap = E.ouvert && k === fin ? Ed.capFinal(E.points) : E.points[k][3] === 1 ? Ed.axe(p, k, 1).cap : S.cap(p, i);
    if (!E.ouvert) { E.ouvert = true; E.points[fin][3] = 0; E.elements = E.elements.filter(q => q.u <= fin); } // une boucle s'ouvre pour laisser la place
    const r = Ed.inserer(E.points, E.elements, k, cap, P => d.f(P, o)); E.points = r.points; E.elements = r.elements; if (d.el) { const q = d.el(o); q.u = q.inv ? r.de : r.a; E.elements = [...E.elements, q]; } return trouer(r);
  }
  if (E.ouvert && ou.k === fin) { E.points = source(nom, o)(E.points); return trouer({ de: fin, a: E.points.length - 1 }); }
  const r = Ed.poserSur(p, E.points, ou.i ?? p.place(ou.k), Ed.PROFILS[d.profil || nom](o)); E.points = r.points; trouer(); recaler(); return r;
}
const endroit = () => { const k = [...choix].pop(); return k === undefined ? null : !k && E.ouvert && E.points[0][3] !== 1 ? { k, bout: [-1, 0], seul: true } : { k }; }; // au début de la route, la pièce se met devant lui
const capVue = () => { const d = 180 + Math.round(C.lacet * 12 / Math.PI) * 15; return ((d + 180) % 360 + 360) % 360 - 180; }; // une pièce neuve part vers le haut de l'écran
const boutPose = (ou, r) => ou.seul ? r.de : r.a; // là où la pièce suivante s'ajoutera
function placeVide(nom) { // une place libre dans l'herbe, la plus proche du milieu de la vue
  const F = Ed.bloc(source(nom, valeurs[nom]), 0, 0, capVue()), autres = E.libres.flatMap(G => G.points), X = piste.x, Z = piste.z, x0 = Math.round(C.x / 10) * 10, z0 = Math.round((C.z - C.dist * 0.08) / 10) * 10;
  const vide = (x, z) => F.points.every(([a, b]) => { a += x; b += z; if (Math.abs(a) > 850 || Math.abs(b) > 850) return false; if (!E.vide) for (let i = 0; i < piste.n; i += 4) if (Math.hypot(X[i] - a, Z[i] - b) < 38) return false; return autres.every(q => Math.hypot(q[0] - a, q[1] - b) > 38); });
  for (let r = 0; r < 700; r += 20) for (let k = 0, n = Math.max(1, Math.round(r / 6)); k < n; k++) { const x = x0 + Math.round(Math.sin(k / n * 6.283) * r / 10) * 10, z = z0 - Math.round(Math.cos(k / n * 6.283) * r / 10) * 10; if (vide(x, z)) return { x, z }; }
  return { x: x0, z: z0 };
}
function placer(nom) { // un clic sur une tuile : après l'endroit choisi s'il y en a un, sinon la pièce se pose dans l'herbe, détachée
  if (!endroit()) rentrer(); taillerForme(nom); const avant = photo(), boucle = !E.ouvert, entier = PIECES[nom].forme && neuve(), lie = endroit(); let ou, r; fantome = null; try { ou = lie || { ...placeVide(nom), tour: capVue(), libre: true }; r = construire(nom, valeurs[nom], ou); } catch (x) { remettre(avant); return dire(x); }
  empiler(avant); derniere = { nom, avant, ou, de: r.de, a: r.a, libre: r.libre }; outil = null; elt = -1; choix.clear(); if (lie && !entier) choix.add(boutPose(ou, r)); appliquerCircuit(); marquerOutil(); if (entier) return cadrer();
  const Q = r.libre >= 0 ? E.libres[r.libre].points : E.points.slice(r.de, r.a + 1), grand = PIECES[nom].forme || r.libre >= 0, m = j => { const v = Q.map(p => p[j]), a = Math.min(...v), b = Math.max(...v); return [(a + b) / 2, b - a]; }, [x, l] = m(0), [z, h] = m(1), f = lie && Q[lie.seul ? 0 : Q.length - 1], hors = ([u, v]) => u < 80 || u > plan.clientWidth - 330 || v < 110 || v > plan.clientHeight - 260;
  if (PIECES[nom].forme) Object.assign(Cb, { x, z: z + 20, dist: Math.max(Cb.dist, l * 1.3, h * 1.9) }); // une forme se regarde en entier
  else if (hors(f ? versPx(f[0], f[1], f[2] || 0) : versPx(x, z))) { Cb.x = f ? f[0] : x; Cb.z = f ? f[1] : z + 20; Cb.dist = Math.max(Cb.dist, grand ? Math.max(l * 1.3, h * 1.9) : 0); } // la vue suit la construction
  if (boucle && E.ouvert) annoncer('La boucle est ouverte. Clique « Fermer la boucle » quand tu as fini.', 5);
}
function reglerPiece(c, v) { // rejoue la dernière pièce avec le nouveau réglage
  const d = derniere, ici = photo(), o = c === 'tour' || c === 'h' ? d.ou : valeurs[d.nom], a = o[c]; if (d.ancien) { empiler(ici); d.ancien = false; } o[c] = v; remettre(d.avant);
  try { const r = construire(d.nom, valeurs[d.nom], d.ou); d.de = r.de; d.a = r.a; d.libre = r.libre; if (choix.size) { choix.clear(); choix.add(boutPose(d.ou, r)); } essayer(); } catch (x) { o[c] = a; remettre(ici); dire(x); }
}
function previsualiser(nom) { // au survol d'une pièce : où elle irait
  const ou = endroit(); if (geste || !ou) return; taillerForme(nom); const avant = photo(), o = { ...valeurs[nom] };
  try { const r = construire(nom, o, ou), p = batir(); fantome = { p, i0: p.place(r.de), i1: p.place(r.a) }; } catch { fantome = null; } remettre(avant);
}
$('bFermer').onclick = () => { if (modifier(() => { E.points = Ed.fermer(E.points); E.ouvert = false; }, true)) { choix.clear(); dessinerChoix(); cadrer(); annoncer('Boucle fermée'); } };

/* La palette du bas : des familles, et des images */
const gd = (...l) => l.flatMap(k => [k + '-g', k + '-d']);
const FAMILLES = { route: ['Route', ['droite', 'fourche', 'jonction', 's', 'chicane', 'slalom', ...gd('decale', 'zigzag'), 'serpentin', 'retrecie', 'elargie', 'entonnoir', 'dessin']], types: ['Types de route', [...[1, 2, 3, 4, 5].flatMap(g => ['droite', 'virage-g', 'virage-d'].map(k => `g${g}-${k}`)), 'sol-21', 'sol-22', 'sol-23', 'sol-24', 'sol-25', 'sol-20']], blocs: ['Blocs', Object.keys(Ed.CUBES).map(t => 'c-' + t)], virages: ['Virages', gd('virage-30', 'virage-45', 'virage-60', 'virage', 'virage-135', 'virage-180', 'epingle', 'resserre', 'releve', 'fer', 'croisee')], relief: ['Relief', ['montee', 'descente', ...gd('montee'), 'pont', 'escalier', 'dosdane', 'bosse', 'vagues', 'rafale', 'montagnes', 'cuvette', 'plongeon', 'lacets']], sauts: ['Sauts', ['petit-saut', 'tremplin', 'grand-saut', 'sauts', 'gradins', 'cloche', 'perche', 'pontCoupe', 'ilots', 'falaise', ...gd('saut-decale', 'saut-virage')]], figures: ['Acrobaties', gd('looping', 'paroi', 'parois', 'mur', 'vrille', 'toboggan', 'colimacon', 'toupie', 'spirale', 'escargot')], formes: ['Formes', Object.keys(FORMES)], sol: ['Sol', ['sol-0', 'sol-2', 'sol-3', 'sol-4', 'sol-5', 'sol-6', 'sol-7', 'sol-8', 'sol-9', 'sol-10', 'sol-1']], plaques: ['Plaques', Object.keys(PLAQUES)], objets: ['Obstacles', ['mur', 'poteau', 'passage', 'chicanes', 'quilles', 'bumper', 'tourniquet', 'mobile', 'bloc']], tunnels: ['Tunnels', Object.keys(S.TUNNELS)], decors: ['Décors', ['arbre', 'sapin', 'palmier', 'cactus', 'rocher', 'allee', 'palmiers', 'tribune', 'ecran', 'fleche', 'projecteur', 'drapeau']], lignes: ['Départ', ['depart', 'arrivee', 'cp']] };
const BLOCS = { tour: 'Tour', treillis: 'Pylône en treillis', dalle: 'Dalle', plateau: 'Plateau d\'herbe', ile: 'Plateau avec mare', bassin: 'Bassin d\'eau', cube: 'Cube de couleur' }, nomTuile = k => PIECES[k] ? PIECES[k].nom : k.startsWith('c-') ? BLOCS[k.slice(2)] : NOMS[k] || (k === 'dessin' ? 'Dessiner à la main' : SOL_NOMS[k.slice(4)]), outilDe = k => k === 'dessin' ? k : k.startsWith('c-') ? { cube: k.slice(2) } : k.startsWith('sol-') ? { sol: +k.slice(4) } : { t: k };
function route2d(x, l, h, p) { // la route vue de dessus, ajustée au cadre
  const b = p.bornes, k = Math.min((l - 24) / (b[2] - b[0]), (h - 24) / (b[3] - b[1]), 2.4), X = i => (p.x[i] - (b[0] + b[2]) / 2) * k + l / 2, Y = i => (p.z[i] - (b[1] + b[3]) / 2) * k + h / 2, w = S.borne(p.largeur * k, 5, 14);
  x.lineJoin = x.lineCap = 'round'; for (const [g, m] of [['#fff', w + 5], ['#454b52', w]]) { x.strokeStyle = g; x.lineWidth = m; x.beginPath(); for (let i = 0; i < p.n; i++) p.trou[i] ? 0 : i && !p.trou[i - 1] ? x.lineTo(X(i), Y(i)) : x.moveTo(X(i), Y(i)); if (!p.ouvert && !p.trou[p.n - 1]) x.lineTo(X(0), Y(0)); x.stroke(); }
}
/* Chaque tuile montre la vraie pièce en 3D, telle qu'elle sera sur le circuit. */
const MONTRE = { fourche: { longueur: 55, ecart: 34 }, jonction: { longueur: 55, ecart: 34 }, droite: { longueur: 40 }, chicane: { decalage: 13 }, montee: { montee: 24, longueur: 60 }, descente: { montee: 24, longueur: 60 }, tremplin: { trou: 26, hauteur: 9 }, bosse: { hauteur: 14 }, vagues: { hauteur: 9, nombre: 2 }, 'spirale-g': { montee: 40, rayon: 32 }, 'spirale-d': { montee: 40, rayon: 32 }, 'petit-saut': { trou: 20, hauteur: 6 }, 'grand-saut': { trou: 50, hauteur: 14 }, sauts: { trou: 22, hauteur: 8 }, perche: { trou: 26, hauteur: 11, longueur: 30 }, falaise: { trou: 40, hauteur: 20 }, dosdane: { hauteur: 5, longueur: 34 }, pont: { longueur: 40, hauteur: 11 }, escalier: { montee: 7 }, montagnes: { hauteur: 26 }, 'vrille-g': { longueur: 100 }, 'vrille-d': { longueur: 100 }, 'paroi-g': { longueur: 25, elan: 28 }, 'paroi-d': { longueur: 25, elan: 28 }, 'mur-g': { elan: 24, rayon: 38 }, 'mur-d': { elan: 24, rayon: 38 }, serpentin: { nombre: 3, longueur: 20 }, rafale: { hauteur: 2.5, nombre: 4 }, cuvette: { hauteur: 14, longueur: 60 }, plongeon: { hauteur: 18 }, gradins: { hauteur: 7, trou: 18, nombre: 2 }, cloche: { hauteur: 14, trou: 40 }, pontCoupe: { hauteur: 9, trou: 24, longueur: 26 }, ilots: { hauteur: 8, trou: 16, nombre: 2 }, entonnoir: { longueur: 60, large: 36 }, lacets: { nombre: 3, longueur: 20, montee: 12 }, 'parois-g': { longueur: 20 }, 'parois-d': { longueur: 20 } }; // en plus court et plus haut, pour se lire en petit
function maquette(k) {
  const o = { ouvert: true, elements: [], doux: true, bords: true, pose: true }, d = PIECES[k], v = d && { ...Object.fromEntries(Object.entries(d.r).map(([a, r]) => [a, r[1]])), ...MONTRE[k] }, objet = NOMS[k], h = k === 'descente' ? 24 : 0; let P = [[0, 0, h], [0, 16, h]];
  if (k.startsWith('c-')) { const t = k.slice(2); Object.assign(o, { vide: true, cubes: Ed.lireCubes(t === 'cube' ? [[0, 0], [8, 0], [0, 8], [0, 0, 8]].map(([x, z, y = 0], c) => ({ t, x, z, y, c: [4, 5, 3, 1][c] })) : [{ t, x: 0, z: 0 }]) }); P = [0, 10, 20, 30].map(z => [0, z]); }
  else if (k === 'dessin') P = [[0, 0], [22, 18], [18, 48], [-14, 66], [-20, 96], [8, 116]]; else if (objet) { const long = { quilles: 54, chicanes: 80, tunnel: 26, verre: 26, roche: 24, anneaux: 36, allee: 42, palmiers: 42, tribune: 20, ecran: 14 }[k], file = k === 'quilles' || k === 'anneaux' || S.DECORS[k] && S.DECORS[k].rangee; P = [0, 1, 2, 3].map(i => [0, i * (PLAQUES[k] ? 6 : k === 'chicanes' ? 26 : file ? 18 : S.DECORS[k] ? 4 : 10)]); o.elements = [objetNeuf(k, { u: PLAQUES[k] ? 0.85 : k === 'chicanes' || k === 'quilles' || S.TUNNELS[k] || S.DECORS[k] ? 1.5 : 1.6, e: k === 'mur' ? -2 : k === 'tribune' ? -14 : S.DECORS[k] && !S.DECORS[k].rangee ? 12 : 0, l: long || { bloc: 6, mur: 16, poteau: 3, bumper: 7, passage: 5, tourniquet: 12, mobile: 8 }[k] || (Ed.LIGNES[k] ? 0 : 10), ...(k === 'mur' ? { a: 35, h: 3 } : k === 'mobile' || k === 'chicanes' ? { h: 3 } : {}) })]; }
  else if (d.forme) { P = Ed.forme(k, { ...FORMES[k][2], arrondi: 14 }); o.ouvert = false; } else if (d.sol >= Ed.GENRE) P = [0, 15, 30, 46].map(z => Ed.avecGenre([0, z], Ed.GENRES[d.sol - Ed.GENRE])); else if (d.sol !== undefined) P = [[0, 0], [0, 11, 0, d.sol], [0, 35], [0, 46]]; else P = d.f ? d.f(P, v) : Ed.ligne(Ed.relief(P, Ed.PROFILS[d.profil || k](v)), { longueur: 12 }); if (d && d.el) { const q = d.el(v); o.elements = [{ ...q, u: q.inv ? 1 : P.length - 1 }]; if (q.inv) P = Ed.ligne(P, { longueur: 20 }); }
  return scene.maquette(S.creerPiste(P, 14, true, o), Ed.LIGNES[k] ? 'cp' : 'rien', d && d.f && !d.forme || k === 'chicane' || k === 'slalom');
}
const maquettes = new Map(), aPhoto = new Set(); let tournante = null; // tournante : la tuile sous la souris, sa maquette se balance
function photoTuile(k, balance = 0) {
  if (!maquettes.has(k)) maquettes.set(k, maquette(k)); const cote = (FAMILLES.relief[1].includes(k) || FAMILLES.sauts[1].includes(k)) && !/-[gd]$/.test(k), t = $('tuile-' + k).firstChild, forme = FORMES[k], boucle = k.startsWith('looping');
  const ok = scene.photographier(maquettes.get(k), t, (forme ? Math.PI : boucle ? (k.endsWith('d') ? -0.75 : 0.75) : cote ? 1.05 : NOMS[k] || k.startsWith('sol') ? 0.75 : 0.3) + Math.sin(balance * 1.6) * 0.55, forme ? 0.95 : cote || boucle ? 0.3 : NOMS[k] || k.startsWith('sol') ? 0.42 : 0.72);
  if (k === 'dessin') { const x = t.getContext('2d'); x.save(); x.translate(140, 62); x.rotate(-0.8); x.fillStyle = '#ffb400'; x.fillRect(16, -10, 52, 20); x.fillStyle = '#10222e'; x.beginPath(); x.moveTo(0, 0); x.lineTo(16, -10); x.lineTo(16, 10); x.fill(); x.restore(); } return ok;
}
function trameTuiles(dt) { // quelques photos par image, seulement pour la famille affichée
  if (tournante) { tournante.t += dt; photoTuile(tournante.k, tournante.t); }
  let n = 2; for (const k of aPhoto) { if (!n) break; if ($('tuile-' + k).hidden) continue; if (photoTuile(k)) aPhoto.delete(k); n--; }
}
$('familles').append(...Object.entries(FAMILLES).map(([k, [t]]) => { const b = el('button', { textContent: t, id: 'fam-' + k, onclick: () => choisirFamille(k) }); return b; }));
for (const [f, [, l]] of Object.entries(FAMILLES)) for (const k of l) {
  const b = el('button', { id: 'tuile-' + k, title: nomTuile(k) }, el('canvas', { width: 256, height: 158 }), el('span', { textContent: nomTuile(k) })), pose = PIECES[k] && PIECES[k].sol === undefined; b.dataset.famille = f; aPhoto.add(k); let glisse = false; // un clic termine aussi chaque glissement : ce n'en est pas un
  b.onclick = () => { if (glisse) return; if (pose) placer(k); else choisirOutil(outil && JSON.stringify(outil) === JSON.stringify(outilDe(k)) ? null : outilDe(k)); };
  b.onpointerenter = e => { if (e.pointerType !== 'mouse' || prise) return; tournante = { k, t: 0 }; if (pose) previsualiser(k); }; b.onpointerleave = () => { fantome = null; if (tournante) aPhoto.add(tournante.k); tournante = null; };
  if (k !== 'dessin') { // glisser la tuile jusque dans la vue
    let d = null; b.onpointerdown = e => { glisse = false; if (e.button) return; d = [e.clientX, e.clientY]; b.setPointerCapture(e.pointerId); };
    b.onpointermove = e => { if (!d) return; if (k.startsWith('c-')) { if (Math.hypot(e.clientX - d[0], e.clientY - d[1]) < 8) return; if (!glisse) { glisse = true; choisirOutil(outilDe(k)); } if (surPalette(e.clientX, e.clientY)) return; d = null; plan.setPointerCapture(e.pointerId); poserBloc(...souris(e)); if (geste) geste.tire = true; else choisirOutil(null); return; } if (!glisse && Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 8) glisse = true, prendre({ k, avant: photo(), ici: photo(), neuf: true }); if (prise) porter(e); };
    b.onpointerup = () => { d = null; if (prise) lacher(); }; b.onpointercancel = () => { d = null; if (prise) lacher(true); };
  }
  $('tuiles').append(b);
}

/* Glisser-déposer. prise : la pièce ou l'objet tenu. À chaque image le circuit est refait à partir de la photo d'avant, avec la pièce sous la souris : on voit le vrai résultat avant de lâcher. */
let prise = null, lier = lireLocal('ia-lier', 1) !== 0; // lier : une pièce se lie à la route dont on l'approche
const montrerLier = () => { $('bLier').setAttribute('aria-pressed', lier); $('bLier').textContent = lier ? 'Aimant : oui' : 'Aimant : non'; conseil(); };
$('bLier').onclick = () => { lier = !lier; ecrireLocal('ia-lier', lier ? 1 : 0); if (prise) { prise.cle = ''; prise.change = true; } montrerLier(); };
const surPalette = (x, y) => y > $('palette').getBoundingClientRect().top;
function prendre(o) { // k : quoi ; avant : le circuit sans la pièce ; ici : le circuit tel qu'il est ; neuf : elle vient de la palette ; tour : cap dans l'herbe ; tourLie : angle en plus une fois liée au milieu d'une route
  const d = PIECES[o.k]; prise = { tour: capVue(), tourLie: 0, x: 0, y: 0, change: true, ...o }; tournante = fantome = survole = null; if (o.neuf) { choix.clear(); lot.clear(); elt = cub = -1; derniere = null; outil = null; marquerOutil(); dessinerChoix(); }
  remettre(prise.avant); if (horsCourse()) { Ed.rentrer(E, batir()); prise.avant = photo(); } prise.pl = pistesDe(); if (o.neuf) taillerForme(o.k); prise.vide = E.vide; prise.entier = d && (d.forme && neuve() || d.sol === undefined && E.vide); prise.p = batir(); remettre(prise.ici); $('main').replaceChildren(copieToile($('tuile-' + (o.k === 'assemblage' ? 'droite' : o.k)).firstChild)); $('palette').classList.toggle('jeter', !o.neuf); document.body.classList.add('en-prise');
}
const copieToile = c => { const t = el('canvas', { width: c.width, height: c.height }); t.getContext('2d').drawImage(c, 0, 0); return t; };
function porter(e) { const p = prise; [p.x, p.y] = [e.clientX, e.clientY]; p.change = true; $('main').style.transform = `translate(${p.x}px,${p.y}px)`; }
const tournerPrise = s => { if (seTourne(prise.k)) { prise.a = Ed.angle180((prise.a || 0) + s * 15); prise.cle = ''; prise.change = true; return; } const c = prise.ou && prise.ou.pres ? 'tourLie' : 'tour'; prise[c] = (prise[c] + s * 15 + 540) % 360 - 180; prise.cle = ''; prise.change = true; };
// La route sous la souris, ou la plus proche si on passe à côté.
function accrocher(a, b, p = piste, quoi) { // un mur peut aller loin dans l'herbe
  const t = toucher(a, b, p); if (t) return t; const [x, z] = versM(a, b, p.sol), i = Ed.proche(p, x, z), e = S.ecart(p, i, x, z), d = Math.hypot(p.x[i] - x, p.z[i] - z); return d < (S.DEHORS[quoi] ? Ed.ECART : quoi === 'branche' ? Ed.BRANCHE_E + 20 : p.demi[i] + 25) ? { i, e, x, z, d } : null; }
function accrocherTout(a, b, p, quoi, l) { // la plus proche de toutes les routes
  let m = accrocher(a, b, p, quoi); l.forEach((q, n) => { const t = accrocher(a, b, q, quoi); if (t && (!m || t.d < m.d)) m = { sur: n, x: t.x, z: t.z, d: t.d }; }); return m; }
function trainer() { // appelé à chaque image
  const q = prise, r = plan.getBoundingClientRect(), a = q.x - r.left, b = q.y - r.top, dehors = surPalette(q.x, q.y); if (!q.change) return; q.change = false;
  const bord = 46, v = dehors ? [0, 0] : [a < bord ? -1 : a > r.width - bord ? 1 : 0, b < 60 + bord && b > 60 ? -1 : 0]; if (v[0] || v[1]) { const m = C.dist * 0.012, c = Math.cos(C.lacet), s = Math.sin(C.lacet); Cb.x = borneP(Cb.x + (v[0] * c + v[1] * s) * m); Cb.z = borneP(Cb.z + (v[1] * c - v[0] * s) * m); q.change = true; } // au bord de l'écran, la vue avance
  const d = PIECES[q.k], route = d && d.sol === undefined, t = dehors || q.vide ? null : route ? lier || q.entier ? toucher(a, b, q.p) : null : toucher(a, b, q.p), L = !dehors && !t && !q.vide && (!route || lier && !d.f) && (surLibre(a, b, q.pl) || !route && accrocherTout(a, b, q.p, q.k, q.pl)), g = pasRoute(); let ou = null;
  if (!dehors) { if (L) ou = L.sur >= 0 ? L : { i: L.i, e: L.e }; else if (t && !(route && d.f)) ou = { i: t.i, e: t.e }; else if (route) { const [x, z] = t ? [t.x, t.z] : versM(a, b, q.p.sol); ou = { x: Math.round(x / g) * g, z: Math.round(z / g) * g, tour: q.tour, ...(q.h ? { h: q.h } : {}), ...(q.garde ? { garde: q.garde } : {}), x0: x, z0: z }; } }
  const cle = JSON.stringify(ou); if (cle === q.cle) return; q.cle = cle; q.ou = ou; q.r = null; let mot = ''; const poser = ou => { remettre(q.avant); q.ou = ou; q.r = construire(q.k, d ? valeurs[q.k] : q.a ? { a: q.a } : null, ou); };
  remettre(q.avant); if (ou) try {
    if (!route || ou.i !== undefined || ou.sur >= 0 || q.entier) poser(ou); else { // dans l'herbe : elle ne se lie que si on l'approche d'une route
      const { x0, z0, ...la } = ou, F = Ed.bloc(source(q.k, valeurs[q.k]), ou.x, ou.z, ou.tour), ferme = q.garde && q.garde.boucle, v = lier && !ferme && (Ed.viser(F, commeBloc(q.p), q.p, E.libres, x0, z0, [q.p, ...q.pl].flatMap(p => Ed.amorces(p, prises())).map(({ x, z, h, cap }) => ({ x, z, h, cap }))) || surLibre(a, b, q.pl)), libre = { ...la, libre: true };
      if (!v) poser(libre); else try { poser(v.pres || v.sur >= 0 ? { ...la, tour: q.tourLie, pres: true, ...(v.sur >= 0 ? { sur: v.sur } : {}) } : { ...v, tour: ou.tour, ...(q.garde ? { garde: q.garde } : {}) }); } catch { poser(libre); } // pas la place de se raccorder : elle reste détachée
    }
  } catch (x) { remettre(q.avant); q.r = null; mot = x.message[0].toUpperCase() + x.message.slice(1) + '.'; } else if (!dehors) mot = q.vide ? 'Pose d\'abord un morceau de route.' : 'Amène-le sur la route.';
  $('main').hidden = !!q.r; $('conseil').textContent = mot || (dehors ? q.neuf ? 'Glisse la pièce dans la vue.' : 'Lâche ici pour l\'enlever.' : q.entier ? d.forme ? 'Lâche pour poser, ce sera ton circuit.' : 'Lâche pour poser le premier morceau. Molette ou R : le tourner.' : q.ou.libre ? lier ? 'Détachée. Approche-la d\'une route pour la lier. Molette ou R : la tourner.' : 'Route à part : elle ne se lie à rien. Molette ou R : la tourner.' : route && ou.i === undefined && !(ou.sur >= 0) ? 'Liée ! Lâche pour poser, ou éloigne-la pour la détacher.' : seTourne(q.k) ? `Lâche pour poser. Molette ou R : tourner le ${NOMS[q.k].toLowerCase()}.` : 'Lâche pour poser.'); essayer();
}
function lacher(annuler) {
  const q = prise; q.change = true; if (!annuler) trainer(); prise = null; $('main').replaceChildren(); $('palette').classList.remove('jeter'); document.body.classList.remove('en-prise');
  if (annuler || !q.r) { remettre(q.ici); brouillon = null; aRefaire = false; scene.piste(piste, true); if (!annuler && !q.neuf && surPalette(q.x, q.y)) { derniere = q.derniere; return supprimer(); } dessinerChoix(); return conseil(); }
  empiler(q.neuf ? q.avant : q.ici); choix.clear(); elt = -1; derniere = null; if (PIECES[q.k]) derniere = { nom: q.k, avant: q.avant, ou: q.ou, de: q.r.de, a: q.r.a, libre: q.r.libre }; else elt = E.elements.length - 1; appliquerCircuit(); if (q.entier && PIECES[q.k].forme) cadrer(); if (E.sauts) reglagesVoiture(); conseil(); if (!annuler && q.neuf && (q.k === 'depart' || q.k === 'arrivee') && manque().length) demander();
}
$('tuiles').addEventListener('wheel', e => { if (prise) return tournerPrise(Math.sign(e.deltaY)); if (!e.deltaX && $('tuiles').scrollWidth > $('tuiles').clientWidth) { e.preventDefault(); $('tuiles').scrollLeft += e.deltaY; } }, { passive: false });
function choisirFamille(f) { famille = f; $('tuiles').scrollLeft = 0; choisirOutil(null, true); }
function choisirOutil(o, garder = false) { outil = o; fantome = null; if (!garder || o) { choix.clear(); lot.clear(); elt = cub = -1; } if (o) derniere = null; marquerOutil(); dessinerChoix(); }
function marquerOutil() {
  tournante = null; for (const k in FAMILLES) $('fam-' + k).setAttribute('aria-pressed', k === famille); const actif = !outil ? '' : outil === 'dessin' ? 'dessin' : outil.cube ? 'c-' + outil.cube : outil.t || 'sol-' + outil.sol;
  for (const b of $('tuiles').children) { b.hidden = b.dataset.famille !== famille; b.setAttribute('aria-pressed', b.id === 'tuile-' + actif); } plan.style.cursor = outil ? 'crosshair' : ''; conseil();
}
function conseil() {
  const c = choix.size, n = outil && (outil.cube ? BLOCS[outil.cube] : outil.t ? NOMS[outil.t] : SOL_NOMS[outil.sol]);
  $('conseil').textContent = lot.size ? 'Glisse une des pièces : tout bouge ensemble. Maj (Shift) et clic en ajoute ou en retire. R tourne, Suppr enlève.' : !outil && plein() ? 'Toute la route est prise : glisse-la, règle-la, ou Maj et clic pour ajouter d\'autres pièces.' : outil === 'dessin' ? 'Dessine ta route d\'un seul trait, bouton gauche enfoncé. Reviens près du début pour faire une boucle.' : outil && outil.cube ? `Clique pour poser : ${n}. Sur un bloc il s'empile, contre un côté il se colle.` : outil ? outil.t === 'depart' || outil.t === 'arrivee' ? `Clique sur la route pour poser ${outil.t === 'depart' ? E.ouvert ? 'le départ' : 'le départ, qui sera aussi l\'arrivée' : 'l\'arrivée'}.` : outil.t ? `Clique sur la route${S.DEHORS[outil.t] ? ' ou dans l\'herbe' : ''} pour poser : ${n}. Tu peux en poser plusieurs.` : `${n} : garde le bouton enfoncé et glisse le long de la route.`
    : famille === 'blocs' ? cub >= 0 ? (lier ? 'Glisse le bloc, même sur un autre.' : 'Aimant coupé : glisse-le librement.') + ' Flèches : 25 cm par appui, 4 m avec Maj. R le tourne, Suppr l\'enlève. Maj et clic sur un autre : les prendre ensemble.' : 'Glisse un bloc dans la vue, ou clique-le pour en poser plusieurs. Ils s\'empilent et se collent comme des cubes.'
    : E.vide ? 'Terrain vide : glisse un premier morceau de route où tu veux, ou clique dessus.'
    : famille === 'lignes' ? E.pose && manque().length ? 'Pose le départ et l\'arrivée pour valider ton circuit.' : enchaine ? 'Deux routes pas reliées : on passe de l\'une à l\'autre par l\'herbe ou en sautant.' : 'Glisse le départ, l\'arrivée ou un checkpoint sur la route.' : famille === 'sol' ? 'Glisse un sol sur la route, ou clique-le pour peindre au pinceau.' : famille === 'types' ? 'Glisse une route, ou clique un des six pinceaux pour repeindre la tienne. Ce que tu ajoutes après garde le même type.' : famille === 'objets' ? 'Glisse un obstacle sur la route, ou un mur, un poteau, un bumper dans l\'herbe. R tourne un mur.' : famille === 'tunnels' ? 'Glisse un tunnel sur la route, puis règle sa longueur et sa hauteur. Deux tunnels qui se touchent se raccordent.' : famille === 'decors' ? 'Glisse un décor dans l\'herbe, ou clique-le pour en poser plusieurs. R tourne une tribune, un écran ou un panneau.' : famille === 'plaques' ? 'Glisse une plaque sur la route. R tourne un turbo ou un réacteur.'
    : bordSeul() ? 'Tire le + pour prolonger la route au-dessus du vide. Glisse le bord pour le déplacer, rond violet : le tourner.'
    : c === 1 && boutsLibres(piste).length ? 'Tire le + pour prolonger la route, ou clique une pièce pour l\'ajouter ici.'
    : derniere && derniere.libre >= 0 && boutsLibres(piste).length ? 'Tire un + pour prolonger cette route, ou glisse-la pour la déplacer.'
    : c ? 'Clique une pièce pour l\'ajouter à l\'endroit choisi. Clique dans l\'herbe pour le lâcher.' : lier ? 'Glisse une pièce où tu veux. Elle se lie à la route seulement si tu l\'approches.' : 'Aimant coupé : les pièces restent où tu les poses, même contre une route.';
}

/* Les morceaux détachés : des routes à part, où les voitures roulent aussi */
let pistesLibres = [], libresDe = null, libresSol = 0, libresPris = null;
const memoire = new Map(), pistesDe = () => { // une route qui n'a pas changé garde sa piste
  const sol = solBas(), vues = new Set(), l = E.libres.map(F => { const c = JSON.stringify([F, E.largeur, sol, F.base && E.strict]); vues.add(c); if (!memoire.has(c)) memoire.set(c, F.base ? Object.assign(S.creerPiste(F.points, E.largeur, F.base.sauts, { ...E, ...F.base, elements: F.elements, libres: [], cubes: [], sol, trace: true, solide: true }), { entiere: true }) : Ed.pisteLibre(F, E.largeur, 0, sol)); return memoire.get(c); }); if (memoire.size > 80) for (const c of memoire.keys()) if (!vues.has(c)) memoire.delete(c); return l;
};
function voirLibres() {
  scene.groupeLibres.visible = enEdition() || !!piste.annexes; // hors de l'éditeur, seulement si on peut y rouler
  const l = E.libres, sol = solBas(), pris = enchaine && piste === enchaine.course ? enchaine.pris : null; if (l === libresDe && sol === libresSol && pris === libresPris) return; libresDe = l; libresSol = sol; libresPris = pris; if (!l.length && !pistesLibres.length) return; pistesLibres = pistesDe(); scene.libres(pris ? pistesLibres.filter((_, n) => !pris.includes(n)) : pistesLibres); // pris : celles que la course dessine déjà
}
function choisirLibre(n) { // redevient la dernière pièce posée : on peut la régler, la glisser ou l'enlever
  rentrer(); const F = E.libres[n], Q = F.points, m = j => { const v = Q.map(q => q[j]); return (Math.min(...v) + Math.max(...v)) / 2; }; E.libres = E.libres.filter((_, i) => i !== n); const avant = photo(), h = Math.min(...Q.map(q => q[2] || 0)) - solBas(), garde = F.elements || F.boucle ? { points: Q, c0: F.c0, c1: F.c1, elements: F.elements || [], boucle: F.boucle } : undefined; E.libres = [...E.libres, F];
  const B = (F.elements || []).find(q => q.t === 'branche'); if (B && PIECES[F.nom].el) F.o = { longueur: B.l, ecart: Math.abs(B.e) };
  valeurs[F.nom] = F.nom === 'assemblage' ? { F: { points: Q, c0: F.c0, c1: F.c1 } } : { ...F.o }; choix.clear(); elt = -1; derniere = { nom: F.nom, avant, ou: { x: m(0), z: m(1), tour: Math.round(F.c0 * 180 / Math.PI), h, garde, libre: true }, de: 0, a: 0, libre: E.libres.length - 1, ancien: true }; voirLibres(); dessinerChoix(); conseil();
}

/* Les sauts : deux bouts de route séparés par un vide. Chaque bord se déplace, se tourne et change de hauteur sans tordre l'autre. */
let suite = true; // sur un circuit ouvert, toute la route après la réception suit
const bordSeul = () => choix.size === 1 && !lot.size && !outil ? Ed.sautDe(E.points, E.ouvert, [...choix][0]) : null;
function saisir() { // prépare le bord choisi, ou null si l'endroit choisi n'est pas au bord d'un saut
  const k = [...choix][0], s = bordSeul(); if (!s) return null; E.elements = elementsVus(); E.doux = E.bords = true; const p = batir(), t = Ed.socle(p, E.points, k, s.cote); E.points = t.points; const q = batir(); E.elements = Ed.recaler(E.elements, p, q); choix.clear(); choix.add(t.k);
  const S2 = Ed.sautDe(E.points, E.ouvert, t.k); return { s: S2, points: E.points, m: Ed.mesurerSaut(q, S2) };
}
const bouger = (T, o) => { E.points = Ed.bougerBord(T.points, E.ouvert, T.s, o, suite && E.ouvert && T.s.cote === 1); };
const RAYON_TOUR = 16, sautsVus = p => { if (p.sautsVus === undefined) p.sautsVus = Ed.sauts(p); return p.sautsVus; };
function dessinerSauts(x, p) { // la trajectoire d'une voiture à la bonne vitesse
  for (const s of sautsVus(p)) {
    const a = s.bord, b = s.fin, t = Math.tan(p.pente[a]) * s.longueur, dh = p.h[b] - p.h[a], ok = !(p.bords && s.acote) && s.vitesse < Infinity && s.vitesse <= E.auto.vitesseMax * 3.6 * Ed.elanMax(p); x.setLineDash([9, 7]); x.lineWidth = 3; x.strokeStyle = ok ? '#ffffff' : '#f0301a'; x.beginPath();
    for (let k = 0; k <= 16; k++) { const f = k / 16, v = versPx(p.x[a] + (p.x[b] - p.x[a]) * f, p.z[a] + (p.z[b] - p.z[a]) * f, p.h[a] + (t > dh ? t * f + (dh - t) * f * f : dh * f) + 0.5); if (v[0] !== -999) x.lineTo(...v); } x.stroke(); x.setLineDash([]);
  }
}

/* Prolonger une route : un + devant chaque bout, qu'on tire aussi loin qu'on veut, ou qu'on clique pour 10 m. Au bord d'un saut, la route avance au-dessus du vide et l'autre bord ne bouge pas. */
function boutsLibres(p) { // les bouts à montrer : { q : la piste, i : son morceau, n : le numéro de la route à part, ou -1, k : son point, sens : 1 après lui, -1 avant }
  if (outil || p.vide || prise || lot.size || choix.size > 1) return []; const d = derniere, L = lieux(p), deux = (q, n, a, b, m) => [{ q, n, i: a, k: 0, sens: -1 }, { q, n, i: b, k: m - 1, sens: 1 }];
  const branches = p => Ed.amorces(p, prises()).map(a => ({ q: a.q, n: -1, i: a.i, k: -1, sens: a.sens, amorce: a })); // le bout de la 2e route d'un séparateur : k vaut -1
  if (d && d.libre >= 0) { const q = pistesLibres[d.libre], F = E.libres[d.libre]; return q && F ? [...(F.boucle ? [] : deux(q, d.libre, q.depart, q.arrivee, F.points.length)), ...branches(q)] : []; }
  const B = E.ouvert ? deux(p, -1, p.debut, p.fin, E.points.length) : []; if (!choix.size) return [...B, ...branches(p)]; const k = [...choix][0], s = bordSeul();
  return s ? [{ q: p, n: -1, i: Ed.axe(p, k, s.cote ? -1 : 1).i, k, sens: s.cote ? -1 : 1 }] : [...B.filter(b => b.k === k && L[k] !== undefined), ...branches(p)];
}
const prises = () => [...E.libres, { points: E.points, boucle: !E.ouvert }].flatMap(F => F.boucle || F.base && !F.base.ouvert ? [] : [F.points[0], F.points[F.points.length - 1]]); // là où une route commence ou finit
const amorcesToutes = libres => [piste, ...pistesLibres].flatMap((p, i) => Ed.amorces(p, libres ? prises() : []).map(a => ({ ...a, cle: (i ? numero(i - 1) : actif()) + ':' + a.k })));
let amorcesVues = []; // les bouts des séparateurs au dernier changement : la route accrochée à l'un d'eux le suit quand il bouge
function suivreAmorces() {
  const avant = amorcesVues, la = amorcesVues = amorcesToutes(); if (avant.length !== la.length) return false; const passe = avant.map(a => [a, la.find(b => b.cle === a.cle)]).filter(([a, b]) => b && (Math.hypot(a.x - b.x, a.z - b.z) > 0.3 || Math.abs(a.h - b.h) > 0.05 || Math.abs(Ed.angle180((a.cap - b.cap) * 180 / Math.PI)) > 1)); if (!passe.length) return false;
  let change = false; E.libres = E.libres.map(F => { for (const [a, b] of passe) { let G = F; try { G = Ed.suivreAmorce(F, a, b, avant.filter(c => c !== a)); } catch { /* au bord du terrain : elle reste là */ } if (G !== F) { change = true; return G; } } return F; }); return change;
}
function tenirBout({ n, k, sens, amorce }) { // ce qu'il faut pour prolonger : tout part de la route telle qu'elle est maintenant
  let avant, bornes; if (amorce) { avant = photo(); aPart(); E.libres = [...E.libres, Ed.amorcer(amorce, E.largeur)]; voirLibres(); n = E.libres.length - 1; sens = 1; }
  if (n >= 0) { activer(n); bornes = amorcesToutes(true); k = sens > 0 ? E.points.length - 1 : 0; } const s = Ed.sautDe(E.points, E.ouvert, k), b = E.points[k], saut = s && !!s.cote === sens < 0;
  return { avant: avant || photo(), neuf: !!amorce, bornes: bornes || amorcesToutes(true), k, sens, points: E.points, elements: elementsVus(), axe: Ed.axe(piste, k, sens), rayon: Math.max(15, (b[5] || E.largeur) * 0.7), max: saut ? Math.floor(Ed.mesurerSaut(piste, s).longueur) - 5 : undefined };
}
function prolonger(T, o) { const r = Ed.prolonger(T.points, T.elements, T.k, E.ouvert, T.sens, T.axe, o); E.points = r.points; E.elements = r.elements; E.doux = E.bords = true; derniere = null; lot.clear(); elt = -1; choix.clear(); choix.add(r.k); }
function prolongerDe10(T) {
  if (T.neuf) { choix.clear(); choix.add(T.k); empiler(T.avant); appliquerCircuit(); return setTimeout(degager); } const o = { longueur: Math.min(10, T.max ?? 10) }; if (o.longueur < 3) return annoncer('Plus de place : l\'autre bord du saut est juste devant', 5);
  try { prolonger(T, o); } catch (x) { return dire(x); } empiler(T.avant); appliquerCircuit(); conseil(); setTimeout(degager);
}
const boutonProlonger = () => { const b = boutsLibres(piste).filter(b => !b.amorce); return b.length === 1 ? [el('button', { id: 'bProlonger', className: 'large', textContent: 'Prolonger de 10 m', title: 'Ou tire le + devant la route, aussi loin que tu veux', onclick: () => prolongerDe10(tenirBout(b[0])) })] : []; };

/* Souris et clavier dans la vue */
const capSouris = (a, b, h) => { const [x, z] = versM(a, b, h.y); return Math.atan2(x - h.x, z - h.z); }, ecartCap = (g, a, b) => Math.round(Ed.angle180((g.cap - capSouris(a, b, g.h)) * 180 / Math.PI) / ($('cAimant').checked ? 5 : 1)) * ($('cAimant').checked ? 5 : 1); // tourner autour de h, vers la droite
const souris = e => { const r = plan.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function choisirPoint(k, plusieurs) { elt = -1; derniere = null; if (plusieurs) choix.has(k) ? choix.delete(k) : choix.add(k); else if (!choix.has(k)) { choix.clear(); lot.clear(); choix.add(k); } accorderLot(); }
/* Plusieurs pièces à la fois, avec Maj. lot : les pièces prises, en plus des points de choix. 'c3' : le bloc 3 ; 'r2' : la route 2 entière ; 'e2:5' : l'objet 5 de la route 2. Les routes ont le numéro stable de Ed.routeActive ; celle qu'on modifie, entière, c'est tous ses points dans choix.
   entiere : un clic prend toute la route au lieu d'un endroit. */
const lot = new Set(); let entiere = lireLocal('ia-entiere', 0) === 1;
const actif = () => Ed.routeActive(E), numero = i => i === actif() ? -1 : i, place = n => n < 0 ? actif() : n, pisteN = n => n === actif() ? courante() : pistesLibres[place(n)], objetsN = n => n === actif() ? elementsVus() : objetsDe(place(n)).map(q => q[0]);
const plein = () => !E.vide && choix.size === E.points.length, pris = s => lot.has(s) || s === 'r' + actif() && plein(), numeros = s => s.slice(1).split(':').map(Number), duLot = t => [...lot].filter(s => s[0] === t).map(numeros), routesPrises = () => [...new Set([...duLot('r').map(q => q[0]), ...(plein() ? [actif()] : [])])].sort((a, b) => a - b); // celle de la course en premier
const montrerEntiere = () => { $('bEntiere').setAttribute('aria-pressed', entiere); $('bEntiere').textContent = entiere ? 'Clic : toute la route' : 'Clic : un endroit'; };
$('bEntiere').onclick = () => { entiere = !entiere; ecrireLocal('ia-entiere', entiere ? 1 : 0); montrerEntiere(); };
const touteLaRoute = () => { if (!E.vide) E.points.forEach((_, i) => choix.add(i)); };
function quoi(a, b, t) { // la pièce sous la souris : { s : son nom dans lot, y : sa hauteur, i : l'endroit, sur la route qu'on modifie }
  const k = elementSous(a, b), A = actif(); if (k >= 0) return { s: `e${A}:${k}`, y: Ed.lieu(piste, elementsVus()[k]).y };
  const [o, d] = regardC(a, b), r = autreRoute(a, b, t), q = r && pistesLibres[r.n], u = r && !(r.elt >= 0) && toucher(a, b, q), v = Ed.viserCube(E.cubes, o, d), devant = u || !r && t; // le bloc compte si aucune route n'est devant
  if (v && !(r && !u) && !(devant && devant.f < v.d + 0.5)) return { s: 'c' + v.n, y: piste.sol + o[1] + d[1] * v.d };
  if (r) return r.elt >= 0 ? { s: `e${numero(r.n)}:${r.elt}`, y: objetsDe(r.n)[r.elt][1].y } : { s: 'r' + numero(r.n), y: q.h[u ? u.i : q.debut] };
  return t && { s: 'r' + A, y: piste.h[t.i], i: t.i };
}
function enLot(points) { // ce qui était choisi seul devient le début du lot ; points : on ajoute des points, ceux de la pièce qu'on vient de poser n'en sont pas
  if (E.cubes[cub]) lot.add('c' + cub); if (elt >= 0) lot.add(`e${actif()}:${elt}`);
  if (derniere && derniere.libre >= 0) lot.add('r' + derniere.libre); else if (derniere && !points) for (let k = derniere.de; E.points[k]; k = (k + 1) % E.points.length) { choix.add(k); if (k === derniere.a || choix.size >= E.points.length) break; }
  cub = elt = -1; derniere = null;
}
function basculer(s) { if (s !== 'r' + actif()) lot.has(s) ? lot.delete(s) : lot.add(s); else if (pris(s)) { lot.delete(s); choix.clear(); } else touteLaRoute(); }
function accorderLot() { // s'il ne reste qu'une pièce, elle retrouve sa carte habituelle
  if (lot.size === 1 && !choix.size) {
    const [s] = lot, [n, k] = numeros(s); lot.clear(); if (s[0] === 'c') return choisirBloc(n); if (s[0] === 'r' && n >= 0) return choisirLibre(n);
    if (s[0] === 'r') { rentrer(); touteLaRoute(); } else { if (n !== actif()) activer(place(n)); elt = k; }
  }
  dessinerChoix(); conseil();
}
function photoLot() { // ce qui va bouger, et le circuit tel qu'il est : voir Ed.bougerLot. Un objet suit sa route, il ne bouge de lui-même que si elle reste là
  const A = actif(), routes = routesPrises(), points = routes.includes(A) ? [] : [...choix], sur = n => routes.map(pisteN).some(p => { const i = Ed.proche(p, n.x, n.z, n.y); return Math.hypot(p.x[i] - n.x, p.z[i] - n.z) <= p.demi[i] + 1; });
  const objets = duLot('e').filter(([n]) => !routes.includes(n) && !(n === A && points.length)).map(([n, k]) => { const p = pisteN(n), l = objetsN(n), { x, y, z } = Ed.lieu(p, { ...l[k], u: l[k].u + (p.decal || 0) }); return { n, k, l, p, x, y, z }; });
  return { c: JSON.parse(photo()), routes, points, cubes: duLot('c').map(q => q[0]), zones: E.zones.flatMap((q, i) => sur(q) ? [i] : []), objets };
}
function bougerLot(T, m) { // T : photoLot ; m : voir Ed.bougerLot. Toujours depuis la photo : rien ne s'accumule
  const { objets, ...r } = Ed.bougerLot(T.c, T, m), listes = new Map(); Object.assign(E, r);
  T.objets.forEach((o, j) => { const [x, z] = objets[j], i = Ed.proche(o.p, x, z, o.y), q = { ...o.l[o.k] }, d = o.p.decal || 0; placerElement(q, { i, e: S.ecart(o.p, i, x, z) }, o.p); if (d) q.u = S.borne(q.u - d, 0, E.libres[place(o.n)].points.length - 1); if (m.tour && seTourne(q.t)) q.a = Ed.angle180((q.a || 0) + m.tour * 90); if (!listes.has(o.n)) listes.set(o.n, o.l.slice()); listes.get(o.n)[o.k] = q; });
  for (const [n, l] of listes) poserObjets(n, l);
}
const poserObjets = (n, l) => { if (n === actif()) E.elements = l; else E.libres = E.libres.map((F, i) => i === place(n) ? { ...F, elements: l } : F); };
const pasRoute = () => $('cAimant').checked ? 10 : Ed.FIN, pasBloc = () => $('cAimant').checked ? Ed.PAS : Ed.FIN, pasLot = T => T.cubes.length ? pasBloc() : pasRoute(); // libre, sauf si la case de la grille est cochée
function colleC(a, b) { if (!lier) return 0; const [x, z] = versM(a, b), [u, w] = versM(a + 6, b); return S.borne(Math.hypot(u - x, w - z), Ed.FIN, 2); } // l'aimant des blocs, en mètres : 6 pixels, donc de plus en plus fin quand on zoome
const collerLot = (T, x, z, m) => { if (!T.cubes.length) return { x, z }; const C = new Set(T.cubes), l = T.c.cubes, d = Ed.aimanter(T.cubes.map(i => ({ ...l[i], x: l[i].x + x, z: l[i].z + z })), l.filter((_, i) => !C.has(i)), m); return { x: x + d.x, z: z + d.z }; };
const tournerLot = s => modifier(() => bougerLot(photoLot(), { tour: s }));
/* Copier et coller. presse : ce qui a été copié, sans lien avec son circuit, pour pouvoir le coller dans un autre : { libres, cubes, objets, boite }, hauteurs comptées depuis l'herbe. */
let presse = null, collage = null, sourisV = null; // collage : où on a collé la dernière fois ; sourisV : la souris, si elle est dans la vue
const rienChoisi = () => !lot.size && !choix.size && elt < 0 && !E.cubes[cub] && !derniere;
function extraire() { // ce qui est choisi, une pièce seule ou plusieurs ; le choix ne change pas
  const avant = [[...lot], [...choix], cub, elt, derniere]; enLot(); const T = photoLot(); lot.clear(); choix.clear(); for (const s of avant[0]) lot.add(s); for (const i of avant[1]) choix.add(i); [, , cub, elt, derniere] = avant;
  const sol = solBas(), r = Ed.extraireLot(T.c, T, piste, elementsVus()), objets = T.objets.filter(o => !Ed.LIGNES[o.l[o.k].t] || o.l[o.k].t === 'cp').map(o => ({ q: { ...o.l[o.k] }, x: o.x, z: o.z })); for (const F of r.libres) for (const q of F.points) q[2] = (q[2] || 0) - sol;
  if (!r.libres.length && !r.cubes.length && !objets.length) throw new Error(T.points.length ? 'un seul endroit ne se copie pas : prends-en plusieurs avec Maj (Shift), ou toute la route' : 'le départ et l\'arrivée ne se copient pas');
  return { ...r, objets, boite: Ed.etendueLot({ ...r, points: [] }, { routes: r.libres.map((_, i) => i), points: [], cubes: r.cubes.map((_, i) => i), objets }) };
}
function poserCopie(pr, x, z, cote = 0) { // le milieu va en x, z ; cote : combien de fois la largeur de la copie à côté de cette place. Ce qui arrive devient le choix
  const b = pr.boite, l = cote * Math.ceil((b[2] - b[0] + (pr.libres.length ? E.largeur + 20 : 0) + 1) / 20) * 20, pas = pasLot(pr), rond = v => Math.round(v / pas) * pas, neuf = [], d = Ed.aimanter(pr.cubes.map(q => ({ ...q, x: q.x + rond(x - (b[0] + b[2]) / 2), z: q.z + rond(z - (b[1] + b[3]) / 2) })), E.cubes, cote ? 0 : colleC(...sourisV || [plan.clientWidth / 2, plan.clientHeight / 2])), dx = rond(x - (b[0] + b[2]) / 2) + d.x, dz = rond(z - (b[1] + b[3]) / 2) + d.z;
  if (!modifier(() => {
    const sol = solBas(), { libres, cubes, objets } = copie(pr); for (const F of libres) for (const q of F.points) q[2] = S.borne(q[2] + sol, 0, Ed.HAUT);
    if (libres.length || cubes.length) {
      const r = Ed.poserLot({ libres: E.libres, cubes: E.cubes }, { libres, cubes }), c = { ...JSON.parse(photo()), ...r }; let m; try { m = Ed.bougerLot(c, r.lot, { x: dx + l, z: dz }); } catch (e) { if (!l) throw e; m = Ed.bougerLot(c, r.lot, { x: dx - l, z: dz }); }
      E.cubes = m.cubes; E.libres = m.libres; neuf.push(...r.lot.cubes.map(n => 'c' + n)); let R = r.lot.routes;
      if (E.vide && R.length) { const F = E.libres[R[0]], points = F.boucle ? F.points : Ed.etoffer(F, E.largeur); Object.assign(E, { points, ouvert: !F.boucle, elements: Ed.reporter(F.elements, F, { ...F, points }, E.largeur), vide: false, libres: E.libres.filter(G => G !== F) }); trouer(); R = [-1, ...R.slice(1).map(n => n - 1)]; } // sur un terrain vide, la première route devient le circuit
      if (E.libres.length) aPart(); neuf.push(...R.map(n => 'r' + n));
    }
    if (!objets.length) return; if (E.vide) throw new Error('pose d\'abord un morceau de route : un objet se colle le long d\'une route');
    const A = actif(), P = [[A, batir()], ...pistesDe().map((p, i) => [numero(i), p])]; for (const o of objets) { // chacun va sur la route la plus proche
      const X = o.x + dx, Z = o.z + dz; let m = null; for (const [n, p] of P) { const i = Ed.proche(p, X, Z), d = Math.hypot(p.x[i] - X, p.z[i] - Z); if (!m || d < m.d) m = { n, p, i, d }; }
      const { n, p } = m, e = S.ecart(p, m.i, X, Z), F = E.libres[place(n)], L = n === A ? elementsVus(p) : F.elements || (F.base ? objetsN(n) : []), fin = n === A ? E.points.length : F.points.length - 1; if (L.length >= 200) throw new Error('200 objets au plus');
      const i = m.i + cote * Math.round(Math.max(10, o.q.l || 0) / p.pas); placerElement(o.q, { i: p.ouvert ? S.borne(i, p.debut, p.fin) : (i + p.n) % p.n, e }, p); if (p.decal) o.q.u = S.borne(o.q.u - p.decal, 0, fin); poserObjets(n, [...L, o.q]); neuf.push(`e${n}:${L.length}`);
    }
  })) return false;
  choix.clear(); lot.clear(); cub = elt = -1; derniere = null; for (const s of neuf) lot.add(s); accorderLot(); return true;
}
function dupliquer() { try { const pr = extraire(), b = pr.boite; poserCopie(pr, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 1); } catch (x) { dire(x); } } // juste à côté
function copier() { if (rienChoisi()) return false; try { presse = extraire(); } catch (x) { dire(x); return false; } collage = null; $('bColler').disabled = false; annoncer('Copié ! Ctrl+V le colle là où est ta souris', 3); return true; }
function coller() { // là où est la souris, sinon au milieu de la vue. Sans bouger la souris, la copie suivante va à côté
  if (!presse || prise || geste) return; if (outil) choisirOutil(null); const seul = presse.cubes.length === 1 && !presse.libres.length && !presse.objets.length;
  if (seul && sourisV) { if (E.cubes.length >= Ed.MAX_CUBES) return annoncer(Ed.MAX_CUBES + ' blocs au plus'); const q = poserSousC(presse.cubes[0], ...sourisV), n = E.cubes.length; if (modifier(() => { E.cubes = [...E.cubes, q]; })) choisirBloc(n); return; } // un bloc s'empile sur celui qu'on montre
  const [x, z] = sourisV ? versM(...sourisV) : [Math.round(Cb.x), Math.round(Cb.z)], cle = sourisV ? sourisV.join() : x + ',' + z, n = collage && collage.cle === cle ? collage.n + 1 : 0, ici = n ? collage : { x, z }; if (poserCopie(presse, ici.x, ici.z, n)) collage = { cle, n, x: ici.x, z: ici.z };
}
$('bCopier').onclick = copier; $('bColler').onclick = coller;
function supprimerLot() {
  const routes = routesPrises(), cubes = new Set(duLot('c').map(q => q[0])), P = new Set(routes.includes(actif()) ? [] : choix), objets = new Map(), avant = [[...choix], [...lot]]; for (const [n, k] of duLot('e')) { if (!objets.has(n)) objets.set(n, objetsN(n)); objets.set(n, objets.get(n).map((q, i) => i === k ? null : q)); }
  choix.clear(); lot.clear(); if (modifier(() => {
    E.cubes = E.cubes.filter((_, i) => !cubes.has(i)); for (const [n, l] of objets) poserObjets(n, l.filter(Boolean));
    if (P.size) { E.elements = elementsVus(); enleverPoints(P); E.elements = Ed.recaler(E.elements, piste, batir()); }
    if (!routes.length) return; if (routes.includes(-1) && !(E.libres.find(F => F.base) || { base: E }).base.pose) throw new Error('il faut garder au moins 4 points sur la route de la course');
    if (horsCourse()) Ed.rentrer(E, batir()); E.libres = E.libres.filter((_, i) => !routes.includes(i)); if (routes.includes(-1)) vider();
  })) return conseil(); for (const i of avant[0]) choix.add(i); for (const s of avant[1]) lot.add(s); dessinerChoix();
}
const pointPres = (i, max) => { const L = lieux(piste), n = piste.n; let m = -1, d = max / piste.pas; L.forEach((l, k) => { let c = Math.abs(l - i); if (!piste.ouvert) c = Math.min(c, n - c); if (c < d) { d = c; m = k; } }); return m; };
const surTrait = (m, a, b) => { const y = m.haut / 2, [u, v] = auDessus(m.x, m.z, m.y, y, m.N1), [s, t] = auDessus(m.x2, m.z2, m.y2, y, m.N2), X = s - u, Y = t - v, f = S.borne(((a - u) * X + (b - v) * Y) / (X * X + Y * Y || 1), 0, 1), [u0, v0] = versPx(m.x, m.z, m.y); return u !== -999 && s !== -999 && Math.hypot(u + X * f - a, v + Y * f - b) < Math.max(7, m.N ? Math.hypot(u0 - u, v0 - v) : Math.abs(v0 - v)); }; // sur le corps d'un mur
const elementSous = (a, b) => elementsVus().findIndex((q, k) => { const o = Ed.lieu(piste, q), [u, v] = auDessus(o.x, o.z, o.y, HAUT_PASTILLE[q.t], o.N), [s, t] = versPx(o.x, o.z, o.y); if (piste.murs.some(m => m.k === k && surTrait(m, a, b))) return true; if (q.t === 'branche') { const f = piste.branches.find(f => f.fourche.k === k); if (f && !toucher(a, b) && toucher(a, b, f)) return true; } return Math.hypot(u - a, v - b) < 17 || (!Ed.LIGNES[q.t] && Math.hypot(s - a, t - b) < 14); });
const aimanter = v => { const g = pasRoute(); return borneP(Math.round(v / g) * g); };
function placerElement(q, t, p = piste) { const m = S.DEHORS[q.t] ? Ed.ECART : q.t === 'branche' ? Ed.BRANCHE_E : Ed.ENTIERES[q.t] ? 0 : Math.max(0, p.demi[t.i] - (q.t === 'quilles' ? p.demi[t.i] / 2 : q.l / 2)); q.u = +p.u[t.i].toFixed(3); q.e = Ed.LIGNES[q.t] ? 0 : S.borne(Math.round(t.e * 2) / 2, -m, m); }
function pointNeuf(i) { E.elements = elementsVus(); const r = Ed.couper(piste, E.points, i); if (r.points !== E.points) { E.points = r.points; E.doux = E.bords = true; E.elements = Ed.recaler(E.elements, piste, batir()); } return r.j; }
/* Les blocs cubiques. cub : le bloc choisi ; viseC : celui que l'outil poserait ici ; tailles : la dernière taille réglée de chaque sorte, reprise pour le suivant. */
let viseC = null; const taillesC = {}, regardC = (a, b) => { const { origin: o, direction: d } = scene.visee(a, b, plan.clientWidth, plan.clientHeight); return [[o.x, o.y - piste.sol, o.z], [d.x, d.y, d.z]]; };
const poserSousC = (q, a, b) => Ed.placerCube(q, E.cubes, ...regardC(a, b), 0, { pas: pasBloc(), colle: colleC(a, b) }), blocNeuf = (t, a, b) => poserSousC(Ed.lireCubes([{ t, x: 0, z: 0, ...taillesC[t] }])[0], a, b);
/* Glisser un bloc déjà posé. On suit le milieu de son pied, pas la souris : il ne saute pas quand on l'attrape par le bord ou par le haut. da, db : du point saisi à ce pied, en pixels ; cachent : les blocs qui le cachaient au départ, sur lesquels il ne doit pas sauter. */
function tenirBloc(n, a, b) {
  const q = E.cubes[n], m = [q.x + q.l / 2, q.y, q.z + q.p / 2], [u, v] = versPx(m[0], m[2], piste.sol + q.y), vu = u !== -999, da = vu ? u - a : 0, db = vu ? v - b : 0, [o, d] = regardC(a + da, b + db), loin = Math.hypot(...m.map((x, j) => x - o[j]));
  return { da, db, y: q.y, tenu: true, pose: Ed.porte(q, E.cubes.filter(c => c !== q)), cachent: new Set(E.cubes.flatMap((c, i) => { const w = i !== n && Ed.viserCube([c], o, d); return w && w.d < loin - 0.5 ? [i] : []; })) };
}
function glisserBloc(g, a, b) { // aimant coupé : il glisse à plat, sans s'empiler ni se coller
  const q = E.cubes[cub], autres = E.cubes.filter((_, i) => i !== cub), vus = !g.tenu ? autres : lier ? E.cubes.filter((_, i) => i !== cub && !g.cachent.has(i)) : [], A = a + (g.da || 0), B = b + (g.db || 0), la = y => Ed.placerCube(q, autres, ...regardC(A, B), y, { pas: pasBloc(), colle: colleC(A, B), vus });
  let r = la(g.y); if (g.pose && lier && r.y === g.y && !Ed.porte(r, autres)) r = la(0); E.cubes = E.cubes.map((c, i) => i === cub ? r : c); // posé sur un autre, il retombe au sol dès qu'il le quitte
}
const reglerBloc = o => { E.cubes = Ed.lireCubes(E.cubes.map((q, i) => i === cub ? { ...q, ...o } : q)); const { t, l, p, h, c } = E.cubes[cub]; taillesC[t] = { l, p, h, c }; };
const choisirBloc = n => { choix.clear(); elt = -1; derniere = null; cub = n; if (famille !== 'blocs') { famille = 'blocs'; $('tuiles').scrollLeft = 0; } marquerOutil(); dessinerChoix(); };
function poserBloc(a, b) { const avant = photo(); if (E.cubes.length >= Ed.MAX_CUBES) return annoncer(Ed.MAX_CUBES + ' blocs au plus'); E.cubes = [...E.cubes, blocNeuf(outil.cube, a, b)]; choisirBloc(E.cubes.length - 1); geste = { type: 'cube', bouge: true, a, b, avant, y: 0 }; essayer(); }
const copierBloc = o => { const q = E.cubes[cub]; if (E.cubes.length >= Ed.MAX_CUBES) return annoncer(Ed.MAX_CUBES + ' blocs au plus'); const n = E.cubes.length; if (modifier(() => { E.cubes = Ed.lireCubes([...E.cubes, { ...q, ...o }]); })) choisirBloc(n); };
plan.onpointerdown = e => {
  plan.setPointerCapture(e.pointerId); plan.focus({ preventScroll: true }); const [a, b] = souris(e), glisser = () => { const [x, z] = versM(a, b, C.y); return { type: 'plan', a, b, x, z, a0: a, b0: b }; }; let t = toucher(a, b), avant = photo(); survole = t; fantome = null;
  if (e.button) { geste = e.button === 2 ? { type: 'tourne', a, b } : glisser(); return; }
  if (peint) { if (t) { annuleZ.push(JSON.stringify(E.zones)); if (annuleZ.length > 60) annuleZ.shift(); geste = { type: 'zone', x: t.x, z: t.z, y: piste.h[t.i], sur: t }; peindre(t.x, t.z, geste.y); scene.zones(E.zones, true); } else geste = glisser(); return; }
  if (outil === 'dessin') { trait = [versM(a, b)]; geste = { type: 'trait' }; return; }
  if (outil && !outil.cube && !t && !e.button) { const r = surLibre(a, b); if (r) { activer(r.sur); t = survole = toucher(a, b); avant = photo(); } } // un outil agit sur la route qu'il touche
  if (outil || !e.shiftKey) cub = -1; if (outil && outil.cube) return poserBloc(a, b);
  if (outil && !outil.t) { if (!t) geste = glisser(); else geste = { type: 'sol', i: t.i }; return; }
  const h = poignees.find(h => Math.hypot(h.u - a, h.v - b) < 18);
  if (h && h.type === 'plus') { const T = tenirBout(h), q = T.points[T.k], y = piste.h[T.axe.i], [x, z] = versM(a, b, y); geste = { type: 'plus', a, b, avant: T.avant, T, y, x: q[0] - x, z: q[1] - z }; return; }
  if (h && elt >= 0) { geste = { type: 'orienter', a, b, avant, h, cap: capSouris(a, b, h), de: elementsVus()[elt].a || 0 }; return; }
  if (h) { const m = [...choix].pop(), i = lieux(piste)[m], y = piste.h[i], [, v0] = versPx(piste.x[i], piste.z[i], y), [, v1] = versPx(piste.x[i], piste.z[i], y + 1); geste = { type: h.type, cote: h.cote, a, b, avant, px: Math.max(0.5, v0 - v1), h, cap: h.type === 'tour' && capSouris(a, b, h), de: new Map([...(h.type === 'haut' ? avecLooping(choix) : choix)].map(k => [k, E.points[k][h.type === 'haut' ? 2 : 4] || 0])) }; return; }
  if (entiere && !outil && !e.shiftKey) { const r = autreRoute(a, b, t); if (r && E.libres[r.n].base && !(r.elt >= 0)) { activer(r.n); t = toucher(a, b); avant = photo(); } } // la route de la course, pendant qu'on en modifie une autre
  const la = outil ? null : quoi(a, b, t), route = la && la.s === 'r' + actif(); if (e.shiftKey && !outil) enLot(route && !entiere);
  if (la && (e.shiftKey ? !route || entiere || lot.has(la.s) : pris(la.s) || route && entiere)) { // une pièce du lot, ou qui y entre
    if (!e.shiftKey && !pris(la.s)) { lot.clear(); choix.clear(); touteLaRoute(); derniere = null; elt = -1; accorderLot(); } geste = { type: 'lot', a, b, avant, ...la, plus: e.shiftKey }; return; }
  const q = elementSous(a, b); if (q >= 0) { choix.clear(); derniere = null; elt = q; const v = elementsVus()[q], o = v.t === 'branche' && Ed.lieu(piste, v), [u, w] = o ? versPx(o.x, o.z, o.y) : [a, b]; geste = { type: 'element', a, b, avant, du: u - a, dv: w - b }; dessinerChoix(); return; } // du, dv : un séparateur pris n'importe où sur sa 2e route ne saute pas sous la souris
  if (la && la.s[0] === 'c') { // un bloc seul
    const n = +la.s.slice(1); choisirBloc(n); conseil(); geste = { type: 'cube', a, b, avant, ...tenirBloc(n, a, b) }; return; }
  if (outil && (outil.t === 'depart' || outil.t === 'arrivee')) { // après l'avoir posé, on le garde en main tant que le bouton est enfoncé
    if (!t) { geste = { ...glisser(), vide: true }; return; }
    try { E.doux = E.bords = true; poserLigne(outil.t, t, piste); voirLibres(); } catch (x) { remettre(avant); return dire(x); }
    choix.clear(); elt = E.elements.length - 1; geste = { type: 'element', bouge: true, ligne: true, a, b, avant }; essayer(); return;
  }
  if (outil && (t || S.DEHORS[outil.t])) { let lieu = t || accrocherTout(a, b, piste, outil.t, pistesLibres); if (lieu && lieu.sur >= 0) { activer(lieu.sur); avant = photo(); lieu = accrocher(a, b, piste, outil.t); } if (!lieu) return annoncer('Trop loin de la route'); if (elementsVus().length >= 200) return annoncer('200 objets au plus'); const n = objetNeuf(outil.t); placerElement(n, lieu); E.elements = [...elementsVus(), n]; choix.clear(); elt = E.elements.length - 1; geste = { type: 'element', bouge: true, a, b, avant }; essayer(); return; }
  const r = !outil && !e.shiftKey && autreRoute(a, b, t); if (r) { // une autre route : un de ses points, un de ses objets, ou toute la pièce
    const F = E.libres[r.n]; if ((entiere || r.k === undefined) && r.elt === undefined && !F.base) { const deja = !!derniere && derniere.libre === r.n; choisirLibre(r.n); geste = { type: 'piece', a, b, deja }; return; }
    activer(r.n); avant = photo(); if (r.elt >= 0) { elt = r.elt; geste = { type: 'element', a, b, avant }; dessinerChoix(); return; }
    if (r.k >= 0) { const q = F.points[r.k], k = E.points.reduce((m, v, j) => Math.hypot(v[0] - q[0], v[1] - q[1], (v[2] || 0) - (q[2] || 0)) < Math.hypot(E.points[m][0] - q[0], E.points[m][1] - q[1], (E.points[m][2] || 0) - (q[2] || 0)) ? j : m, 0); choisirPoint(k); geste = { type: 'route', a, b, i: lieux(piste)[k], k, avant }; return; }
    t = toucher(a, b);
  }
  if (e.shiftKey && !t) { geste = { type: 'cadre', a, b, a2: a, b2: b }; return; }
  if (t && derniere && !(derniere.libre >= 0) && !e.shiftKey) { const L = lieux(piste), u = L[derniere.de], v = L[derniere.a]; if (u <= v ? t.i > u && t.i < v : t.i > u || t.i < v) { geste = { type: 'piece', a, b, i: t.i }; return; } } // la pièce qu'on vient de poser se déplace en entier
  if (t) { const k = pointPres(t.i, 14); geste = { type: 'route', a, b, i: t.i, k, plus: e.shiftKey, avant }; if (k >= 0 && !e.shiftKey) choisirPoint(k); return; }
  geste = { ...glisser(), vide: true };
};
plan.onpointermove = e => {
  const [a, b] = sourisV = souris(e), g = geste; survole = outil || peint || (g && g.type === 'sol') ? toucher(a, b, piste, g && g.sur) || (g && g.type === 'sol' ? survole : null) : null; ailleurs = outil && !g && !survole ? surLibre(a, b) : null; viseC = !g && outil && outil.cube ? blocNeuf(outil.cube, a, b) : null;
  if (!g) { if (!outil && !peint) plan.style.cursor = poignees.some(h => Math.hypot(h.u - a, h.v - b) < 18) ? 'move' : elementSous(a, b) >= 0 || toucher(a, b) || autreRoute(a, b) ? 'pointer' : 'grab'; return; }
  if (g.type === 'zone') { // un trait : une zone tous les deux rayons
    if (!survole) return; const { x, z } = survole, l = Math.hypot(x - g.x, z - g.z), pas = pinceau.outil === 'gomme' ? 1 : pinceau.r * 2, n = Math.floor(l / pas), ux = (x - g.x) / (l || 1), uz = (z - g.z) / (l || 1);
    const uy = (piste.h[survole.i] - g.y) / (l || 1); g.sur = survole; for (let k = 0; k < n; k++) { g.x += ux * pas; g.z += uz * pas; g.y += uy * pas; peindre(g.x, g.z, g.y); } if (n) scene.zones(E.zones, true); return;
  }
  if (g.type === 'plan') { g.a = a; g.b = b; if (Math.hypot(a - g.a0, b - g.b0) > 4) g.vide = false; return; }
  if (g.type === 'tourne') { Cb.lacet -= (a - g.a) * 0.006; Cb.tangage = S.borne(Cb.tangage + (b - g.b) * 0.005, 0.25, 1.55); g.a = a; g.b = b; return; }
  if (g.type === 'cadre') { g.a2 = a; g.b2 = b; return; }
  if (g.type === 'trait') { const q = versM(a, b), d = trait[trait.length - 1]; if (Math.hypot(d[0] - q[0], d[1] - q[1]) > 3) trait.push(q); return; }
  if (g.type === 'piece') { if (!prise && Math.hypot(a - g.a, b - g.b) > 5) { const d = derniere; prendre({ k: d.nom, avant: d.avant, ici: photo(), derniere: d, ...(d.ou && d.ou.tour !== undefined ? { [d.ou.pres ? 'tourLie' : 'tour']: d.ou.tour, h: d.ou.h, garde: d.ou.garde } : {}) }); } if (prise) porter(e); return; }
  if (g.type === 'sol' || (!g.bouge && Math.hypot(a - g.a, b - g.b) < 5)) return;
  if (!g.bouge) { g.bouge = true; if (g.type === 'haut' || g.type === 'tour') try { g.T = saisir(); } catch (x) { remettre(g.avant); geste = null; return dire(x); } E.doux = E.bords = true; }
  if (g.type === 'route' && choix.has(g.k) && (lot.size || choix.size > 1)) Object.assign(g, { type: 'lot', y: piste.h[g.i] }); // un des endroits choisis emmène tout le reste
  if (g.type === 'route') { lot.clear(); // tirer la route : le point le plus proche, ou un nouveau
    if (g.k < 0) { try { g.k = pointNeuf(g.i); } catch (x) { geste = null; return dire(x); } choix.clear(); choix.add(g.k); } if (!choix.has(g.k)) { choix.clear(); choix.add(g.k); } derniere = null;
    try { g.T = saisir(); } catch (x) { remettre(g.avant); geste = null; return dire(x); }
    g.type = 'point'; g.y = piste.h[g.i]; [g.x, g.z] = versM(g.a, g.b, g.y); g.de = new Map([...avecLooping(choix)].map(i => [i, E.points[i].slice(0, 2)])); dessinerChoix();
  }
  if (g.type === 'cube') { const la = surPalette(e.clientX, e.clientY); if (la !== !!g.jeter) { g.jeter = la; $('palette').classList.toggle('jeter', la); } if (la) return; glisserBloc(g, a, b); return essayer(); }
  if (g.type === 'lot') {
    if (!g.T) { if (g.s && !pris(g.s)) basculer(g.s); g.T = photoLot(); [g.x, g.z] = versM(g.a, g.b, g.y); dessinerChoix(); } const sur = surPalette(e.clientX, e.clientY); g.jeter = sur; $('palette').classList.toggle('jeter', sur); $('conseil').textContent = sur ? 'Lâche ici pour tout enlever.' : 'Lâche pour poser. Ramène-les en bas pour les enlever.'; if (sur) return;
    const [x, z] = versM(a, b, g.y), p = pasLot(g.T); try { bougerLot(g.T, collerLot(g.T, Math.round((x - g.x) / p) * p, Math.round((z - g.z) / p) * p, colleC(a, b))); } catch { /* au bord du terrain : plus rien n'avance */ } return essayer();
  }
  if (g.type === 'haut' && lot.size) { g.L ||= photoLot(); bougerLot(g.L, { h: Math.round((g.b - b) / g.px * (g.L.cubes.length ? 1 : 2)) / (g.L.cubes.length ? 1 : 2) }); return essayer(); }
  if (g.type === 'plus') {
    const T = g.T, [x, z] = versM(a, b, g.y), A = T.max === undefined && T.bornes.find(c => Math.hypot(c.x - x - g.x, c.z - z - g.z) < 16), J = A && Ed.joindre(T.points, T.elements, T.sens, T.axe.cap, A, E.largeur); g.o = J ? { longueur: Math.round(Math.hypot(A.x - T.points[T.k][0], A.z - T.points[T.k][1])) } : Ed.viserBout(T.points[T.k], T.axe.cap, x + g.x, z + g.z, T.rayon, T.max);
    if (J) { E.points = J.points; E.elements = J.elements; E.doux = E.bords = true; choix.clear(); choix.add(T.sens > 0 ? E.points.length - 1 : 0); $('conseil').textContent = 'Reliée ! Lâche pour poser.'; return essayer(); }
    if (!g.o) { E.points = T.points; E.elements = T.elements; choix.clear(); choix.add(T.k); return essayer(); }
    try { prolonger(T, g.o); $('conseil').textContent = T.max === undefined ? 'Tire aussi loin que tu veux, ou de côté pour tourner.' : 'Tire pour avancer le bord. L\'autre côté du saut ne bouge pas.'; } catch { /* au bord du terrain ou trop haut : elle n'avance plus */ } if (!g.vu) { g.vu = true; dessinerChoix(); } return essayer();
  }
  const tenir = o => { try { bouger(g.T, o); } catch { /* au bord du terrain : elle n'avance plus */ } essayer(); };
  if (g.type === 'tour') return tenir({ tourne: ecartCap(g, a, b) });
  if (g.type === 'orienter') { E.elements = elementsVus(); E.elements[elt].a = Ed.angle180(g.de + ecartCap(g, a, b)); return essayer(); }
  if (g.T && g.type === 'point') { const [x, z] = versM(a, b, g.y), [d] = g.de.values(); return tenir({ x: aimanter(d[0] + x - g.x) - d[0], z: aimanter(d[1] + z - g.z) - d[1] }); }
  if (g.T && g.type === 'haut') return tenir({ h: Math.round((g.b - b) / g.px * 2) / 2 });
  if (g.type === 'point') { const [x, z] = versM(a, b, g.y), [u] = g.de.values(), X = aimanter(u[0] + x - g.x) - u[0], Z = aimanter(u[1] + z - g.z) - u[1]; for (const [i, d] of g.de) { E.points[i][0] = d[0] + X; E.points[i][1] = d[1] + Z; } }
  else if (g.type === 'haut') return monter(g.de, (g.b - b) / g.px);
  else if (g.type === 'penche') for (const [i, d] of g.de) { while (E.points[i].length < 5) E.points[i].push(0); E.points[i][4] = S.borne(Math.round((d + g.cote * (b - g.b) * 0.4) / 5) * 5, -Ed.DEVERS, Ed.DEVERS); }
  else { g.jeter = surPalette(e.clientX, e.clientY); $('palette').classList.toggle('jeter', g.jeter); $('conseil').textContent = g.jeter ? 'Lâche ici pour l\'enlever.' : 'Lâche pour poser. Ramène-le en bas pour l\'enlever.'; const t = accrocher(a + (g.du || 0), b + (g.dv || 0), piste, elementsVus()[elt].t); if (!t) return; E.elements = elementsVus(); placerElement(E.elements[elt], t); }
  essayer();
};
plan.onpointerleave = () => { sourisV = survole = ailleurs = viseC = null; };
plan.onpointerup = plan.onpointercancel = () => {
  const g = geste; geste = null; if (!g) return; if (['route', 'point', 'haut', 'penche'].includes(g.type)) setTimeout(degager);
  if (g.type === 'zone') appliquerZones();
  if (g.type === 'plus') { if (!g.bouge) return prolongerDe10(g.T); if (!g.o) remettre(g.avant); else { empiler(g.avant); setTimeout(degager); } appliquerCircuit(); return conseil(); }
  if (g.type === 'lot') {
    $('palette').classList.remove('jeter'); if (g.jeter) { remettre(g.avant); essayer(); return supprimer(); } if (g.T) { empiler(g.avant); appliquerCircuit(); return accorderLot(); }
    if (g.plus) { basculer(g.s); return accorderLot(); } lot.clear(); choix.clear(); if (g.i === undefined) lot.add(g.s); else if (entiere) touteLaRoute(); else choix.add(Math.max(0, pointPres(g.i, Infinity))); return accorderLot(); // un simple clic sur une des pièces : elle seule
  }
  if (g.type === 'piece') { if (prise) lacher(); else if (g.deja && !entiere) { activer(derniere.libre); const t = toucher(g.a, g.b), k = t ? pointPres(t.i, 90) : -1; if (k >= 0) choisirPoint(k); } else if (g.i !== undefined) { const k = pointPres(g.i, 60); if (k >= 0) choisirPoint(k); } return; }
  if (g.type === 'cube') { if (!g.bouge) return; if (g.tire) { const n = cub; choisirOutil(null); choisirBloc(n); } $('palette').classList.remove('jeter'); empiler(g.avant); if (g.jeter) { E.cubes = E.cubes.filter((_, i) => i !== cub); cub = -1; } return appliquerCircuit(); }
  if (g.jeter) { $('palette').classList.remove('jeter'); empiler(g.avant); E.elements = E.elements.filter((_, i) => i !== elt); elt = -1; return appliquerCircuit(); }
  if (g.vide) { choix.clear(); lot.clear(); elt = -1; derniere = null; dessinerChoix(); conseil(); }
  if (g.type === 'route') { if (g.k >= 0) { if (g.plus) choisirPoint(g.k, true); return; } const k = pointPres(g.i, 24); if (k >= 0) return choisirPoint(k, g.plus); try { const j = pointNeuf(g.i), c = g.plus ? [...choix].map(i => i >= j ? i + 1 : i) : []; choix.clear(); if (!g.plus) lot.clear(); for (const i of [...c, j]) choix.add(i); derniere = null; empiler(g.avant); appliquerCircuit(); } catch (x) { remettre(g.avant); dire(x); } }
  if (g.type === 'sol' && survole) { const n = outil.sol; modifier(() => { const P = E.points; E.points = Ed.peindreSol(piste, P, g.i, survole.i, n); if (n === 1) { E.sauts ||= true; E.points = Ed.elancer(E.points, P, E.largeur, E.ouvert); } }, true); reglagesVoiture(); }
  if (g.type === 'cadre') { // les endroits de la route, les blocs, les routes à part entières, et les objets dont la route reste là
    const dans = ([u, v]) => u >= Math.min(g.a, g.a2) && u <= Math.max(g.a, g.a2) && v >= Math.min(g.b, g.b2) && v <= Math.max(g.b, g.b2), en = (q, i) => dans(versPx(q.x[i], q.z[i], q.h[i])), A = actif();
    if (!piste.vide) { lieux(piste).forEach((l, i) => { if (en(piste, l)) choix.add(i); }); if (entiere && choix.size) touteLaRoute(); } E.cubes.forEach((q, n) => { if (dans(versPx(q.x + q.l / 2, q.z + q.p / 2, piste.sol + q.y + q.h / 2))) lot.add('c' + n); });
    pistesLibres.forEach((q, i) => { if (E.libres[i].points.every((_, k) => en(q, q.place(k + (q.decal || 0))))) lot.add('r' + numero(i)); else objetsDe(i).forEach(([, o, h], k) => { if (dans(auDessus(o.x, o.z, o.y, h, o.N))) lot.add(`e${numero(i)}:${k}`); }); });
    if (!choix.size && !piste.vide) elementsVus().forEach((q, k) => { const o = Ed.lieu(piste, q); if (dans(auDessus(o.x, o.z, o.y, HAUT_PASTILLE[q.t], o.N))) lot.add(`e${A}:${k}`); }); accorderLot();
  }
  if (g.type === 'trait') { const t = trait; trait = null; if (modifier(() => { const c = Ed.tracer(t); Object.assign(E, { points: c.points, ouvert: c.ouvert, elements: [], zones: [], pose: true, vide: false }); })) { choisirOutil(null); reglagesCircuit(); compterZones(); } }
  if (g.bouge) { if (g.type === 'point' || g.type === 'haut' || g.type === 'penche' || g.type === 'element' || g.type === 'tour' || g.type === 'orienter') { empiler(g.avant); appliquerCircuit(); if (g.ligne) demander() ? choisirOutil(null) : 0; } }
};
plan.oncontextmenu = e => e.preventDefault();
plan.addEventListener('wheel', e => { e.preventDefault(); if (prise) return tournerPrise(Math.sign(e.deltaY)); if (geste && geste.type === 'element' && seTourne(elementsVus()[elt].t)) return tournerObjet(Math.sign(e.deltaY) * 15); const [a, b] = souris(e), [x, z] = versM(a, b, C.y), d = S.borne(Cb.dist * Math.exp(e.deltaY * 0.0012), 25, 3000), k = S.borne(1 - d / Cb.dist, -1, 1); Cb.dist = d; if (Math.hypot(x - Cb.x, z - Cb.z) < d * 3) { Cb.x += (x - Cb.x) * k; Cb.z += (z - Cb.z) * k; } }, { passive: false });
plan.onkeydown = e => {
  if (!enEdition()) return; const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], pas = p => e.shiftKey && p < Ed.PAS ? Ed.PAS : p, g = pas(pasRoute()); // avec Maj : 4 m d'un coup
  if (d && lot.size) { e.preventDefault(); modifier(() => { const T = photoLot(), p = pas(pasLot(T)); bougerLot(T, { x: d[0] * p, z: d[1] * p }); }); }
  else if (d && choix.size) { e.preventDefault(); modifier(() => { for (const i of choix) { E.points[i][0] = borneP(E.points[i][0] + d[0] * g); E.points[i][1] = borneP(E.points[i][1] + d[1] * g); } }); }
  else if (d && E.cubes[cub]) { e.preventDefault(); modifier(() => { const q = E.cubes[cub]; reglerBloc({ x: q.x + d[0] * pas(pasBloc()), z: q.z + d[1] * pas(pasBloc()) }); }); }
  else if (d && elt >= 0) { e.preventDefault(); modifier(() => { E.elements = elementsVus(); const q = E.elements[elt], i = piste.place(q.u) - d[1]; placerElement(q, { i: piste.ouvert ? S.borne(i, 0, piste.n - 1) : (i + piste.n) % piste.n, e: q.e + d[0] * 0.5 }); }); }
  if (e.ctrlKey && e.key === 'a') { e.preventDefault(); $('bTout').click(); }
};
addEventListener('keydown', e => {
  if (!enEdition() || $('dCircuits').open || e.target.closest('input:not([type=range],[type=checkbox],[type=radio])')) return;
  if (prise) { if (e.key === 'Escape') { geste = null; lacher(true); } if (e.key.toLowerCase() === 'r') tournerPrise(e.shiftKey ? -1 : 1); return; }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !geste) { const t = e.key.toLowerCase(); if (t === 'v' && presse) { e.preventDefault(); if (!e.repeat) coller(); return; } if ((t === 'c' || t === 'x') && !rienChoisi() && !String(getSelection())) { e.preventDefault(); if (copier() && t === 'x') supprimer(); return; } }
  if (e.key === 'Escape') { if (!$('options').hidden || !$('aide').hidden) { $('options').hidden = $('aide').hidden = true; return; } cub = -1; choisirOutil(null); derniere = null; dessinerChoix(); }
  if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) { const s = e.shiftKey ? -15 : 15; if (geste && geste.type === 'lot') return; if (lot.size || plein()) tournerLot(s / 15); else if (E.cubes[cub]) tournerBloc(); else if (elt >= 0 && seTourne(elementsVus()[elt].t)) tournerObjet(s); else if (bordSeul()) modifier(() => { bouger(saisir(), { tourne: s }); }); return; }
  if (e.key === 'Delete' || (e.key === 'Backspace' && !e.target.closest('input'))) { e.preventDefault(); supprimer(); }
});
const tournerBloc = () => { const g = geste; if (g && !g.bouge) return; const f = () => { const q = E.cubes[cub]; reglerBloc({ l: q.p, p: q.l, x: q.x + (q.l - q.p) / 2, z: q.z + (q.p - q.l) / 2 }); }; if (g) { f(); essayer(); } else modifier(f); };
function tournerObjet(s) { const avant = geste ? null : photo(); E.elements = elementsVus(); E.elements[elt].a = Ed.angle180((E.elements[elt].a || 0) + s); if (geste) { geste.bouge = true; return essayer(); } empiler(avant); appliquerCircuit(); } // pendant un glissement, le geste s'enregistre à la fin
$('bTout').onclick = () => { if (E.vide) return; cub = -1; choisirOutil(null); derniere = null; touteLaRoute(); dessinerChoix(); conseil(); };
function enleverPoints(c) { if (E.points.length - c.size < 4) throw new Error('il faut garder au moins 4 points' + (E.pose ? ', ou choisir toute la route' : '')); const P = E.points, n = P.length; E.points = P.map((q, i) => q[8] && (c.has((i + 1) % n) || E.ouvert && i === n - 1) ? Ed.avecLooping(q, 0) : q).filter((_, i) => !c.has(i)); if (E.ouvert && E.points[E.points.length - 1][3]) E.points[E.points.length - 1][3] = 0; }
function supprimer() {
  if (lot.size) return supprimerLot();
  if (E.cubes[cub]) { const k = cub; cub = -1; return modifier(() => { E.cubes = E.cubes.filter((_, i) => i !== k); }); }
  if (elt >= 0) { const k = elt; elt = -1; return modifier(() => { E.elements = elementsVus().filter((_, i) => i !== k); }); }
  if (derniere) { const d = derniere; empiler(photo()); remettre(d.avant); derniere = null; choix.clear(); return appliquerCircuit(); } if (!choix.size) return; if (E.pose && choix.size === E.points.length) { choix.clear(); return modifier(vider); } if (E.points.length - choix.size < 4) return annoncer('Il faut garder au moins 4 points' + (E.pose ? ', ou choisir toute la route' : ''));
  const k = choix.size === 1 ? Ed.loopingDe(E.points, E.ouvert, [...choix][0]) : -1; if (k >= 0) return oterLooping(k);
  const c = new Set(choix); choix.clear(); modifier(() => enleverPoints(c), true); conseil();
}

function oterLooping(k) { choix.clear(); modifier(() => { E.elements = elementsVus(); Object.assign(E, Ed.oterLooping(E.points, E.elements, k, E.ouvert)); }, !E.ouvert); conseil(); }

/* La carte de droite : les réglages de ce qui vient d'être posé ou choisi */
function dessinerChoix() {
  const L = [...choix].filter(i => E.points[i]), q = E.points[L[L.length - 1]], B = $('choix'), v = elementsVus()[elt], d = derniere, k = E.cubes[cub]; if (d || v || k && !q) lot.clear(); if (d || q || v || lot.size) cub = -1; $('bCopier').disabled = rienChoisi(); B.hidden = !d && !q && !v && !k && !lot.size; if (B.hidden) return;
  const r = (nom, val, a, b, pas, texte, mettre) => reglage(nom, val, a, b, pas, texte, x => { mettre(x); essayer(); }, () => appliquerCircuit(), memoriser), tete = (t, mot = 'Supprimer', f = supprimer) => el('div', { className: 'tete' }, el('h3', { textContent: t }), el('button', { id: 'bSuppr', textContent: mot, onclick: f }));
  if (d) { const lien = d.libre >= 0 && E.ouvert ? [el('button', { id: 'bSauter', className: 'large', textContent: 'Relier par un saut', title: 'La route saute de son bout jusqu\'à cette pièce, sans la bouger', onclick: () => relierParSaut(d.libre) })] : []; const l = [...Object.entries(PIECES[d.nom].r), ...(d.ou && d.ou.tour !== undefined && d.ou.x !== undefined ? [['tour', DEG('Tourner la pièce', d.ou.tour, -180, 180, d.ou.tour % 15 ? 1 : 15)]] : []), ...(d.libre >= 0 ? [['h', ['Hauteur au-dessus du sol', d.ou.h || 0, 0, 60, 0.5, v => nb(v, v % 1 ? 1 : 0) + ' m']]] : [])].map(([c, r]) => reglage(r[0], c === 'tour' || c === 'h' ? r[1] : valeurs[d.nom][c], r[2], r[3], r[4], r[5], x => reglerPiece(c, x), () => { const g = derniere; appliquerCircuit(); derniere = g; }, null, 'piece')), rang = Object.keys(PIECES[d.nom].r).indexOf('devers'), vus = (_, i) => i < 2 || i === rang, devant = l.filter(vus), ensuite = l.filter((_, i) => !vus(_, i)); const note = d.libre >= 0 ? [el('p', { className: 'note', textContent: 'Route à part : les voitures peuvent rouler dessus. Reclique-la pour en modifier un seul endroit.' }), el('button', { id: 'bPoints', className: 'large', textContent: 'Régler toute la route', title: 'Hauteur, inclinaison jusqu\'à 90° et largeur de tous ses points à la fois', onclick: () => { activer(d.libre); $('bTout').click(); } })] : []; return B.replaceChildren(tete(PIECES[d.nom].nom, 'Enlever'), ...note, ...lien, ...devant, ...(ensuite.length ? [el('details', { open: plusOuvert, ontoggle: e => { plusOuvert = e.target.open; } }, el('summary', { textContent: 'Plus de réglages' }), ...ensuite)] : [])); }
  const teintes = (c, f) => el('div', { className: 'teintes' }, ...Vue3D.COUL_CUBES.map((t, i) => { const b = el('button', { title: ['Vert', 'Blanc', 'Noir', 'Rouge', 'Bleu', 'Jaune', 'Pierre'][i], onclick: () => modifier(() => f(i)) }); b.style.background = t; b.setAttribute('aria-label', b.title); b.setAttribute('aria-pressed', i === c); return b; }));
  const ensemble = () => { // ce qu'on peut faire d'un lot, ou d'une route entière
    const R = routesPrises(), cubes = duLot('c').map(q => E.cubes[q[0]]), tout = R.length > E.libres.length, sol = solBas(), H = [...R.flatMap(n => (n === actif() ? E : E.libres[place(n)]).points), ...L.map(i => E.points[i])].map(q => (q[2] || 0) - sol).concat(cubes.map(q => q.y)), bas = Math.min(...H); let T = null;
    return [el('div', { className: 'rang' }, ...(R.length || cubes.length || duLot('e').length ? [el('button', { id: 'bCopierLot', textContent: 'Dupliquer', title: 'Une copie juste à côté', onclick: dupliquer })] : []), el('button', { id: 'bTournerLot', textContent: 'Tourner', title: 'Un quart de tour à droite (R)', onclick: () => tournerLot(1) })),
      ...(tout || !H.length ? [] : [r('Monter ensemble', bas, 0, Ed.HAUT, cubes.length ? 1 : 0.5, x => x ? nb(x, x % 1 ? 1 : 0) + ' m du sol' : 'posé au sol', x => { T ||= photoLot(); bougerLot(T, { h: x - bas }); })]), ...(cubes.length ? [teintes(cubes.every(q => q.c === cubes[0].c) ? cubes[0].c : -1, c => { const K = new Set(duLot('c').map(q => q[0])); E.cubes = E.cubes.map((q, i) => K.has(i) ? { ...q, c } : q); })] : [])];
  };
  const n = lot.size + (plein() ? 1 : 0), titre = [n ? n + (n > 1 ? ' pièces' : ' pièce') : '', L.length && !plein() ? L.length + (L.length > 1 ? ' endroits' : ' endroit') : ''].filter(Boolean).join(' et '); if (lot.size && !q) return B.replaceChildren(tete(titre), ...ensemble());
  if (!v && !q) { // un bloc
    const m = x => nb(x) + ' m', maj = c => x => reglerBloc({ [c]: x }); return B.replaceChildren(tete(BLOCS[k.t]), r('Largeur', k.l, Ed.PAS, Ed.COTE, Ed.PAS, m, maj('l')), r('Longueur', k.p, Ed.PAS, Ed.COTE, Ed.PAS, m, maj('p')), ...(k.t === 'bassin' ? [] : [r('Hauteur', k.h, 1, Ed.HAUT, 1, m, maj('h'))]), r('Au-dessus du sol', k.y, 0, Ed.HAUT, 1, x => x ? m(x) : 'posé au sol', maj('y')),
      teintes(k.c, c => reglerBloc({ c })),
      el('button', { id: 'bEmpiler', className: 'large', textContent: 'Copier dessus', onclick: () => copierBloc({ y: k.y + (k.t === 'bassin' ? 1 : k.h) }) }), el('button', { className: 'large', textContent: 'Copier à côté', onclick: () => copierBloc({ x: k.x + k.l }) }),
      el('p', { className: 'note', textContent: k.t === 'bassin' ? 'L\'eau freine comme l\'herbe. Deux bassins collés n\'en font qu\'un.' : 'Solide : on s\'y cogne, et on peut rouler dessus sur un circuit avec sauts. Une route à la hauteur de son dessus se pose dessus.' }));
  }
  if (v) {
    const m = Math.floor(piste.demi[piste.place(v.u)]); if (v.t === 'cp') return B.replaceChildren(tete('Checkpoint ' + Math.max(1, piste.controles.indexOf(piste.place(v.u)))), el('p', { className: 'note', textContent: 'Glisse-le le long de la route. Il faut passer tous les checkpoints dans l\'ordre : c\'est leur place qui permet ou empêche un raccourci.' + (horsCourse() && !enchainer() ? ' Celui-ci ne compte que si le départ est aussi sur cette route.' : '') }));
    const deux = E.libres.some(F => (F.elements || []).some(q => q.t === 'depart' || q.t === 'arrivee')); // l'autre ligne est sur une autre route
    if (Ed.LIGNES[v.t]) return B.replaceChildren(tete(!E.ouvert && !deux ? 'Départ et arrivée' : NOMS[v.t]), el('p', { className: 'note', textContent: deux ? (v.t === 'depart' ? 'L\'arrivée est sur une autre route. ' : 'Le départ est sur une autre route. ') + 'Les voitures y passent par l\'herbe ou en sautant.' : E.ouvert ? OBJETS[v.t][3] : 'Glisse-les le long de la route. Sur une boucle, c\'est la même ligne.' }), ...(deux && v.t === 'arrivee' ? [] : [el('button', { textContent: 'Inverser le sens', onclick: () => $('bInverser').click() })]));
    const maj = (k, x) => { E.elements = elementsVus(); E.elements[elt][k] = x; };
    const T = Ed.TAILLES[v.t], H = Ed.HAUTS[v.t], loin = S.DEHORS[v.t] ? Math.max(40, Math.ceil(Math.abs(v.e))) : m, plaque = PLAQUES[v.t], entiere = Ed.ENTIERES[v.t], cote = x => ' vers la ' + (x > 0 ? 'droite' : 'gauche');
    if (v.t === 'branche') return B.replaceChildren(tete(v.inv ? 'Réunion de 2 routes' : 'Séparateur'), el('p', { className: 'note', textContent: v.inv ? 'Une 2e route arrive ici et rejoint celle-ci. Tire son + pour la prolonger, ou amène une autre route dessus.' : OBJETS.branche[3] }), r('Longueur', v.l, T[1], T[2], 5, x => nb(x) + ' m', x => maj('l', x)), r('Écart entre les deux routes', Math.abs(v.e), 10, Ed.BRANCHE_E, 1, x => nb(x) + ' m', x => maj('e', v.e < 0 ? -x : x)), el('button', { textContent: 'Mettre la 2e route de l\'autre côté', onclick: () => modifier(() => { E.elements = elementsVus().map((q, k) => k === elt ? { ...q, e: -q.e } : q); }) }));
    const taille = plaque ? 'Largeur de la plaque' : v.t === 'passage' ? 'Largeur de l\'ouverture' : v.t === 'bloc' || v.t === 'poteau' || v.t === 'bumper' || v.t === 'rocher' ? 'Taille' : v.t === 'ecran' || v.t === 'fleche' ? 'Largeur' : 'Longueur', max = plaque || v.t === 'bloc' || v.t === 'passage' ? Math.min(T[2], m * 2) : T[2];
    return B.replaceChildren(tete(NOMS[v.t]), ...(T[2] ? [r(taille, v.l, T[1], max, max > 60 ? 1 : 0.5, x => nb(x, x % 1 ? 1 : 0) + ' m', x => maj('l', x))] : []),
      ...(v.t === 'tourniquet' ? [r('Vitesse', v.v, -40, 40, 1, x => x ? nb(Math.abs(x)) + ' tours par minute' + cote(x) : 'arrêté', x => maj('v', x))] : v.t === 'mobile' ? [r('Durée d\'un aller-retour', v.v, 2, 20, 0.5, x => nb(x, x % 1 ? 1 : 0) + ' s', x => maj('v', x))] : []),
      ...(H ? [r('Hauteur', v.h, H[1], H[2], 0.5, x => nb(x, 1) + ' m', x => maj('h', x))] : []),
      ...(seTourne(v.t) ? [r('Direction', v.a || 0, -180, 180, 5, x => plaque ? !x ? 'tout droit' : Math.abs(x) === 180 ? 'à contresens' : nb(Math.abs(x)) + '°' + cote(x) : v.t === 'mobile' ? x ? nb(Math.abs(x)) + '°' + cote(x) : 'en travers' : S.DECORS[v.t] ? x ? nb(Math.abs(x)) + '°' + cote(x) : v.t === 'tribune' ? 'face à la route' : 'face aux voitures' : !x || Math.abs(x) === 180 ? 'le long de la route' : Math.abs(x) === 90 ? 'en travers' : nb(Math.abs(x)) + '°' + cote(x), x => maj('a', x))] : []),
      ...(entiere ? [] : [r('Place en travers de la route', v.e, -loin, loin, 0.5, x => x ? nb(Math.abs(x), 1) + ' m à ' + (x > 0 ? 'droite' : 'gauche') : 'au milieu', x => maj('e', x))]), ...(OBJETS[v.t][3] || S.DECORS[v.t] ? [el('p', { className: 'note', textContent: (OBJETS[v.t][3] || '') + (S.DECORS[v.t] ? ' Solide : une voiture s\'y cogne.' : '') })] : []));
  }
  const tous = (k, x) => { for (const i of L) { while (E.points[i].length < k) E.points[i].push(0); E.points[i][k] = x; } }, bord = L.length === 1 && Ed.sautDe(E.points, E.ouvert, L[0]);
  const reglages = [r('Hauteur', q[2] || 0, 0, Ed.HAUT, 0.5, x => nb(x, x % 1 ? 1 : 0) + ' m', x => tous(2, x)), r('Inclinaison', q[4] || 0, -Ed.DEVERS, Ed.DEVERS, 5, x => x ? nb(Math.abs(x)) + '° vers la ' + (x > 0 ? 'droite' : 'gauche') : 'à plat', x => tous(4, x)), r('Largeur', q[5] || E.largeur, 6, 40, 1, x => nb(x) + ' m', x => tous(5, x === E.largeur ? 0 : x)), r(...MILIEU(q[7] || 0), x => tous(7, x)), el('label', { className: 'coche' }, el('input', { type: 'checkbox', id: 'cBarrieres', checked: !!q[6], onchange: e => { const v = +e.target.checked; modifier(() => tous(6, v)); } }), L.length > 1 ? ' Barrières sur les bords' : ' Barrières jusqu\'au point suivant')];
  const plus = l => el('details', { open: plusOuvert, ontoggle: e => { plusOuvert = e.target.open; } }, el('summary', { textContent: 'Plus de réglages' }), ...l), lk = L.length === 1 && !lot.size ? Ed.loopingDe(E.points, E.ouvert, L[0]) : -1;
  if (lk >= 0) { // l'entrée ou la sortie d'un looping
    const P = E.points, p = piste, j = (lk + 1) % P.length, m = x => nb(x) + ' m', o = { h: P[lk][8], e: Ed.ecartLooping(P, lk) }, large = Math.ceil(((P[lk][5] || E.largeur) + (P[j][5] || E.largeur)) / 2 + 2 * S.BORDURE), v = Ed.elanLooping(o.h, E.auto.vitesseMax * 3.6, E.auto.acceleration), maj = c => x => { o[c] = x; try { E.points = Ed.reglerLooping(P, p, lk, o.h, o.e); } catch { /* au bord du terrain */ } };
    return B.replaceChildren(tete('Looping', 'Enlever le looping', () => oterLooping(lk)), el('p', { className: 'note', textContent: v < Infinity ? `Il faut environ ${nb(v)} km/h en bas, sans lâcher l'accélérateur. Trop lente, la voiture retombe.` : 'Trop haut pour cette voiture : elle retombera avant d\'arriver en haut.' }),
      r('Hauteur', o.h, S.LOOPING[0], S.LOOPING[1], 1, m, maj('h')), r('Écart entre l\'entrée et la sortie', o.e, Math.min(large, o.e), Math.max(60, o.e), 1, m, maj('e')), plus([r('Hauteur de la route', q[2] || 0, 0, Ed.HAUT, 0.5, x => nb(x, x % 1 ? 1 : 0) + ' m', x => { for (const i of [lk, j]) E.points[i][2] = x; }), reglages[2], reglages[4]]));
  }
  if (bord) { // un saut : les réglages déplacent ce bord, l'autre ne bouge pas
    const m = Ed.mesurerSaut(piste, bord), c = bord.cote ? 1 : -1, s = sautsVus(piste).find(s => s.fin === m.j), qui = c > 0 ? 'de la réception' : 'du tremplin', h = q[2] || 0, d = Math.round(m.decalage * c), l = Math.round(m.longueur), a = c > 0 ? Math.round(m.angle) : 0, vise = Math.atan2(m.decalage, m.longueur) * 180 / Math.PI, droite = x => x ? nb(Math.abs(x)) + ' m à ' + (x > 0 ? 'droite' : 'gauche') : 'aligné'; let T = null;
    const b = (nom, val, a, z, pas, texte, f) => reglage(nom, val, a, z, pas, texte, x => { if (T) try { bouger(T, f(x)); } catch { /* au bord du terrain */ } essayer(); }, () => appliquerCircuit(), () => { const avant = photo(); try { T = saisir(); empiler(avant); derniere = null; } catch (x) { remettre(avant); dire(x); } });
    return B.replaceChildren(tete(c > 0 ? 'Réception du saut' : 'Tremplin du saut', 'Enlever le saut', () => { const k = bord.a; choix.clear(); modifier(() => { E.points[k][3] = 0; }); }), el('p', { className: 'note', textContent: !s || s.vitesse === Infinity || piste.bords && s.acote ? 'Saut impossible : la voiture part vers le bas ou à côté.' : `Saut de ${nb(s.longueur)} m : il faut environ ${nb(s.vitesse)} km/h.` }), ...boutonProlonger(),
      ...(Math.abs(vise) > 4 ? [el('button', { id: 'bViser', textContent: 'Tourner le tremplin vers la réception', onclick: () => { choix.clear(); choix.add(bord.a); modifier(() => { const T = saisir(); bouger(T, { tourne: Ed.viserSaut(T.points, E.ouvert, T.s) }); }); } })] : []),
      b('Longueur du saut', l, Math.min(5, l), Math.max(150, l), 1, x => nb(x) + ' m', x => ({ x: m.X * (x - l) * c, z: m.Z * (x - l) * c })), b('Décalage ' + qui, d, Math.min(-80, d), Math.max(80, d), 1, droite, x => ({ x: -m.Z * (x - d), z: m.X * (x - d) })),
      b('Hauteur ' + qui, h, 0, Ed.HAUT, 0.5, x => nb(x, x % 1 ? 1 : 0) + ' m', x => ({ h: x - h })), b('Direction ' + qui, a, -180, 180, 1, x => x ? nb(Math.abs(x)) + '° vers la ' + (x > 0 ? 'droite' : 'gauche') : c > 0 ? 'dans l\'axe' : 'sans changement', x => ({ tourne: x - a })),
      ...(E.ouvert && c > 0 ? [el('label', { className: 'coche' }, el('input', { type: 'checkbox', id: 'cSuite', checked: suite, onchange: e => { suite = e.target.checked; } }), ' Toute la route qui suit bouge avec')] : []), plus(reglages.slice(1)));
  }
  if (lot.size) return B.replaceChildren(tete(titre), ...ensemble(), el('details', { open: plusOuvert, ontoggle: e => { plusOuvert = e.target.open; } }, el('summary', { textContent: 'Régler la route choisie' }), ...reglages));
  B.replaceChildren(tete(plein() ? 'Toute la route' : L.length > 1 ? L.length + ' endroits choisis' : E.pose ? 'Cet endroit' : E.ouvert && L[0] === E.points.length - 1 ? 'Arrivée' : L[0] ? 'Cet endroit' : E.ouvert ? 'Départ' : 'Départ et arrivée'), ...boutonProlonger(),
    ...(plein() ? ensemble() : [el('button', { id: 'bToute', className: 'large', textContent: 'Prendre toute la route', onclick: () => { touteLaRoute(); dessinerChoix(); conseil(); } })]), ...reglages,
    ...(L.length === 1 && L[0] && !E.ouvert && !E.pose ? [el('button', { id: 'bDepart', textContent: 'Mettre le départ ici', onclick: () => { const k = L[0]; modifier(() => { E.elements = elementsVus(); Object.assign(E, Ed.departIci(E.points, E.elements, k)); if (Array.isArray(E.sauts)) E.sauts = true; choix.clear(); choix.add(0); }); } })] : []));
}
let plusOuvert = false;
function relierParSaut(n) { // l'arrivée devient un tremplin, la pièce détachée la réception, sans bouger
  let k = 0; if (!modifier(() => { const t = Ed.sauter(commeBloc(), E.libres[n]); E.elements = elementsVus(); E.points = t.points; E.libres = E.libres.filter((_, i) => i !== n); E.sauts ||= true; k = t.de; E.elements = [...Ed.recaler(E.elements, piste, batir()), ...t.elements]; })) return;
  choix.clear(); choix.add(k); reglagesVoiture(); dessinerChoix(); conseil();
}

/* Options, aide, vue */
const transformer = o => modifier(() => { E.elements = elementsVus(); const t = Ed.transformer(E.points, [...choix], o); E.points = t.points; if (!t.tout) return; if (!horsCourse()) E.zones = E.zones.map(q => { const [x, z] = t.f(q.x, q.z); return { ...q, x, z, r: S.borne(q.r * (o.echelle || 1), 1, 12) }; }); if (!horsCourse()) E.cubes = Ed.lireCubes(E.cubes.map(q => { const [x, z] = t.f(q.x + q.l / 2, q.z + q.p / 2); return { ...q, x: x - q.l / 2, z: z - q.p / 2 }; })); if (o.miroir) E.elements = E.elements.map(q => ({ ...q, ...(q.a ? { a: Ed.angle180(-q.a) } : {}), e: -q.e || 0 })); });
for (const [id, o] of [['bTourneG', { angle: -15 }], ['bTourneD', { angle: 15 }], ['bPlus', { echelle: 1.1 }], ['bMoins', { echelle: 1 / 1.1 }], ['bMiroir', { miroir: true }]]) $(id).onclick = () => transformer(o);
$('bInverser').onclick = () => { choix.clear(); elt = -1; modifier(() => { E.elements = elementsVus(); Object.assign(E, Ed.inverser(E.points, E.elements, E.ouvert)); if (E.ouvert && ['depart', 'arrivee'].every(t => E.elements.some(q => q.t === t))) E.elements = E.elements.map(q => q.t === 'depart' ? { ...q, t: 'arrivee' } : q.t === 'arrivee' ? { ...q, t: 'depart' } : q); if (Array.isArray(E.sauts)) E.sauts = true; }); };
$('fBoucle').onchange = () => $('bFermer').click(); $('fOuvert').onchange = () => { modifier(() => { const n = E.points.length - 1; E.elements = elementsVus().filter(q => q.u <= n); E.ouvert = true; E.points[n][3] = 0; }); };
$('cStrict').onchange = e => { const v = e.target.checked; modifier(() => { E.strict = v; }); };
$('cSauts').onchange = e => { const v = e.target.checked; modifier(() => { E.sauts = v; E.sautsLibres = false; }); reglagesVoiture(); if (!v && E.sauts) annoncer(piste.looping ? 'Il y a un looping : les voitures doivent pouvoir quitter la route' : piste.branches.length || E.libres.length ? 'Il y a deux routes : les voitures doivent pouvoir passer de l\'une à l\'autre' : 'Départ et arrivée sont sur deux routes : les voitures doivent pouvoir passer par l\'herbe', 5); };
$('bOptions').onclick = () => { $('aide').hidden = true; $('options').hidden = !$('options').hidden; }; $('bAide').onclick = () => { $('options').hidden = true; $('aide').hidden = !$('aide').hidden; };
$('bCompris').onclick = () => { $('aide').hidden = true; ecrireLocal('ia-aide', 1); };
$('vTourneG').onclick = () => { Cb.lacet -= Math.PI / 4; }; $('vTourneD').onclick = () => { Cb.lacet += Math.PI / 4; }; $('vPlus').onclick = () => { Cb.dist = Math.max(25, Cb.dist / 1.35); }; $('vMoins').onclick = () => { Cb.dist = Math.min(3000, Cb.dist * 1.35); }; $('vTout').onclick = () => cadrer();
$('vDessus').onclick = () => { Cb.tangage = Cb.tangage > 1.3 ? 0.95 : 1.55; if (Cb.tangage > 1.3) Cb.lacet = Math.round(Cb.lacet / Math.PI * 2) * Math.PI / 2; };
$('vProfil').onclick = () => { const o = $('profil').hidden; $('profil').hidden = !o; $('vProfil').setAttribute('aria-pressed', o); };
$('bFini').onclick = () => onglet('progres'); $('bTester').onclick = () => { if (demander()) onglet('progres'); };
let depuisEditeur = false;
$('bConduire').onclick = () => { if (!demander()) return; courir([toi()], 'course', E.toursIA || E.tours); $('camera').value = 'tete'; $('camera').onchange(); depuisEditeur = true; $('bRetour').textContent = 'Retour à l\'éditeur'; document.activeElement.blur(); };
function montrerEdition() {
  const e = enEdition(); voirLibres(); document.body.classList.toggle('en-atelier', e); $('atelier').hidden = !e; plan.hidden = !(e || peint); plan.style.cursor = ''; brouillon = null; geste = trait = fantome = survole = null;
  if (e) { choisirOutil(null); derniere = null; dessinerChoix(); accorder(); alerter(piste); $('options').hidden = true; $('aide').hidden = !!lireLocal('ia-aide', 0); } else { if ($('dCircuits').open) $('dCircuits').close(); scene.rangerStade(); } tailler();
}
const tailler = () => { const t = $('toile'); if (t.clientWidth && t.clientHeight) scene.taille(t.clientWidth, t.clientHeight); };

/* Mes circuits et les exemples */
const lireSauts = s => Array.isArray(s) ? (s.length === 2 && s.every(f => f > 0 && f < 1) ? s.map(Number) : true) : !!s;
function chargerCircuit(c) {
  const pts = Ed.lirePoints(copie(c.points)); if (!pts) return annoncer('Ce circuit est illisible');
  empiler(photo()); Object.assign(E, { points: pts, largeur: S.borne(+c.largeur || 14, 8, 26), nom: String(c.nom), zones: lireZones(c.zones), cubes: Ed.lireCubes(c.cubes), sauts: lireSauts(c.sauts), ouvert: !!c.ouvert, strict: !!c.strict, doux: !!c.doux, bords: !!c.bords, pose: !!c.pose, vide: !!c.vide, absolu: !!c.absolu, sautsLibres: !!c.sautsLibres, libres: lireLibres(c.libres), elements: Ed.lireElements(c.elements), toursIA: lireTours(c.toursIA ?? E.toursIA) }); relire(); choix.clear(); lot.clear(); elt = cub = -1; derniere = null; compterZones(); appliquerCircuit('Circuit : ' + E.nom); reglagesCircuit(); choisirOutil(null); if ($('dCircuits').open) $('dCircuits').close(); cadrer();
}
const NOUVEAU = { nom: 'Mon circuit', largeur: 14, ouvert: true, doux: true, bords: true, pose: true, vide: true, elements: [], points: [[0, 60, 0], [0, 40, 0], [0, 20, 0], [0, 0, 0]] };
const CARTES = { site: 'Circuits du site', vrais: 'Vrais circuits' }; let cartes = 'site'; // l'onglet ouvert dans la fenêtre Circuits
const images2 = new Map(), vignette = c => { const k = JSON.stringify([c.points, c.ouvert]); if (!images2.has(k)) { const t = el('canvas', { width: 280, height: 170 }), x = t.getContext('2d'); x.fillStyle = '#7aa65a'; x.fillRect(0, 0, 280, 170); try { route2d(x, 280, 170, S.creerPiste(Ed.lirePoints(copie(c.points)), +c.largeur || 14, !!c.sauts, { ouvert: c.ouvert, doux: c.doux, bords: c.bords, trace: true })); } catch { /* illisible : une image vide */ } images2.set(k, t.toDataURL()); } return images2.get(k); };
// Un circuit fourni montre sa photo en 3D, préparée par faire-vignettes.js et chargée seulement quand on la voit. Sans photo, et pour les circuits de la personne : le tracé vu de haut.
const photoDe = nom => `vignettes/${nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.webp`, imageDe = (c, perso) => { if (perso) return el('img', { src: vignette(c), alt: '' }); const i = el('img', { loading: 'lazy', alt: '', onerror: () => { i.onerror = null; i.src = vignette(c); } }); i.dataset.photo = i.src = photoDe(c.nom); return i; };
function dessinerCircuits() {
  if (!$('dCircuits').open) return; // les images ne sont faites que si on les regarde
  const carte = (c, id) => { const b = el('button', { onclick: () => chargerCircuit(c) }, imageDe(c, id), el('span', { textContent: c.nom }, ...(c.pays ? [el('small', { textContent: `${c.pays}, ${String(c.km).replace('.', ',')} km` })] : []))); b.setAttribute('aria-pressed', c.nom === E.nom); return el('div', { className: 'carteC' }, b, ...(id ? [el('button', { className: 'oter', textContent: 'Supprimer', onclick: () => { oter('circuits', id); } })] : [])); }, groupe = (t, l) => l.length ? [el('h3', { textContent: t }), el('div', { className: 'grille' }, ...l)] : [], C = S.CIRCUITS;
  $('ongletsC').replaceChildren(...Object.entries(CARTES).map(([k, t]) => { const b = el('button', { textContent: t, onclick: () => { cartes = k; dessinerCircuits(); $('dCircuits').scrollTop = 0; $('ongletsC').querySelector('[aria-selected=true]').focus(); } }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', k === cartes); return b; }));
  if (cartes === 'vrais') return $('circuits').replaceChildren(el('p', { className: 'note', textContent: 'De vrais circuits, à leur vraie taille et dans leur vrai sens de course. Ils sont à plat : seul le pont de Suzuka monte.' }), ...Object.entries(VraisCircuits.GROUPES).flatMap(([t, l]) => groupe(t, l.map(c => carte(c)))), el('p', { className: 'note', textContent: 'Tracés : projet f1-circuits de Tomislav Bacinger, licence MIT. Sans lien avec la Formule 1 ni avec les circuits.' }));
  $('circuits').replaceChildren(...groupe('Mes circuits', garde.listes.circuits.map(c => carte(c, c.id))), ...groupe('Formes simples', Object.entries(FORMES).map(([k, [nom, t]]) => carte({ nom, largeur: 14, doux: true, points: Ed.forme(k, t) }))), ...groupe('Circuits simples', C.filter(c => !c.sauts && !c.elements).map(c => carte(c))), ...groupe('Avec sauts, façon Trackmania', C.filter(c => c.sauts && !c.elements).map(c => carte(c))), ...groupe('Avec toutes les pièces', C.filter(c => c.elements).map(c => carte(c))), ...Object.entries(Circuits.GROUPES).flatMap(([t, l]) => groupe(t, l.map(c => carte(c.complet)))));
}
$('bCircuits').onclick = () => { $('dCircuits').showModal(); dessinerCircuits(); }; $('bFermeC').onclick = () => $('dCircuits').close(); $('bNeuf').onclick = () => { chargerCircuit(NOUVEAU); Object.assign(Cb, { dist: 170, z: 10 }); choisirFamille('route'); };
$('fCircuit').onsubmit = e => {
  e.preventDefault(); const nom = $('nomCircuit').value.trim(); if (!nom) return $('nomCircuit').focus(); rentrer(); if (E.vide) return demander(); E.nom = nom;
  const ancien = garde.listes.circuits.find(c => c.nom === nom); if (ancien) oter('circuits', ancien.id); garder('circuits', copie(circuit())); annoncer(ancien ? 'Circuit mis à jour' : 'Circuit enregistré'); sauver();
};

/* ---------- Récompenses et punitions ---------- */
const annuleZ = [], pinceau = { outil: 'plus', r: 2.5, plus: 30, moins: 100 }; let peint = false;
function peindre(x, z, y) { // y : hauteur de la route visée, pour ne toucher que cet étage
  const p = piste, i = S.morceau(p, { x, z, y, r: 1.5 }); if (p.trou[i] || Math.hypot(p.x[i] - x, p.z[i] - z) > p.demi[i] + 1.5) return;
  const loin = q => { const k = Math.abs(S.morceau(p, q) - i); return (p.ouvert ? k : Math.min(k, p.n - k)) * p.pas > 20 + 2 * (pinceau.r + q.r); }; // sur une autre route
  if (pinceau.outil === 'gomme') E.zones = E.zones.filter(q => Math.hypot(q.x - x, q.z - z) > pinceau.r + q.r * 0.5 || loin(q));
  else if (E.zones.length < 400) E.zones = [...E.zones, { x: +x.toFixed(1), z: +z.toFixed(1), y: +p.h[i].toFixed(1), r: pinceau.r, p: pinceau.outil === 'plus' ? pinceau.plus : -pinceau.moins }];
  compterZones();
}
function compterZones() {
  const v = E.zones.filter(q => q.p > 0), r = E.zones.length - v.length, s = v.reduce((t, q) => t + q.p, 0);
  $('infoZones').textContent = !E.zones.length ? 'Aucune zone sur ce circuit.' : `${nb(v.length)} zone${v.length > 1 ? 's' : ''} verte${v.length > 1 ? 's' : ''} (${nb(s)} points par tour), ${nb(r)} rouge${r > 1 ? 's' : ''}.` + (E.zones.length >= 400 ? ' Maximum atteint.' : '');
  $('bZAnnuler').disabled = !annuleZ.length; $('bZVider').disabled = !E.zones.length;
}
function appliquerZones() { compterZones(); scene.zones(E.zones, peint); if (E.journal[0]?.[1] !== 'Zones de points modifiées') noter('Zones de points modifiées'); lancerGen(); sauver(); }
function dessinerPinceau() {
  const o = pinceau.outil; $('rPinceau').replaceChildren(reglage('Largeur du pinceau', pinceau.r * 2, 2, 16, 1, v => nb(v) + ' m', v => { pinceau.r = v / 2; }),
    ...(o === 'gomme' ? [] : [reglage('Points par zone', pinceau[o], 5, 500, 5, v => (o === 'plus' ? '+' : '-') + nb(v), v => { pinceau[o] = v; })]));
}
$('outils').append(...[['plus', 'Récompense'], ['moins', 'Punition'], ['gomme', 'Gomme']].map(([k, t]) => el('label', {}, el('input', { type: 'radio', name: 'outil', id: 'z-' + k, checked: k === 'plus', onchange: () => { pinceau.outil = k; dessinerPinceau(); } }), t)));
$('bPeindre').onclick = () => { peint = !peint; onglet('points'); };
$('bZAnnuler').onclick = () => { const z = annuleZ.pop(); if (z) { E.zones = JSON.parse(z); appliquerZones(); } };
$('bZVider').onclick = () => { annuleZ.push(JSON.stringify(E.zones)); E.zones = []; appliquerZones(); };
function reglagesPoints() {
  const r = (nom, cle, max, pas, unite, signe = '-') => reglage(nom, E.regles[cle], 0, max, pas, v => v ? signe + nb(v, pas < 1 ? 1 : 0) + unite : 'aucun', v => { E.regles[cle] = v; }, sauver);
  $('rPlus').replaceChildren(r('Avancer', 'metre', 5, 0.1, ' par mètre', '+'), r('Finir un tour', 'tour', 2000, 50, ' par tour', '+'), r('Faire un tour rapide', 'rapide', 200, 5, ' par seconde gagnée', '+'), r('Rouler vite', 'vitesse', 50, 1, ' par km/h de moyenne', '+'));
  $('rMoins').replaceChildren(r('Sortir de la piste', 'sortie', 2000, 50, ''), reglage('Percuter un obstacle', E.regles.choc, 0, FATAL, 10, v => v >= FATAL ? 'éliminée au premier choc' : v ? '-' + nb(v) + ' par choc' : 'aucun', v => { E.regles.choc = v; }, () => { if (fatal() !== !!entrainement.o.choc) lancerGen(); sauver(); }), r("S'arrêter", 'arret', 2000, 50, ''), r('Zigzaguer', 'coups', 50, 1, ' par coup de volant'), r("S'éloigner du milieu", 'milieu', 500, 10, ' par mètre'));
}
$('bRegles0').onclick = () => { E.regles = { ...REGLES }; reglagesPoints(); if (entrainement.o.choc) lancerGen(); sauver(); };
function dessinerDetail() {
  if ($('o-points').hidden) return;
  $('infoScript').hidden = /\.points\b/.test(E.script.replace(/\/\/.*/g, ''));
  const l = (n, v, c) => el('div', {}, el('dt', { textContent: n }), el('dd', { textContent: v, className: c || '' })), signe = v => (v > 0 ? '+' : v < 0 ? '-' : '') + nb(Math.abs(v));
  $('detail').replaceChildren(...(!detail ? [l('Disponible à la fin de la génération', '')] : [l('Total, gén. ' + nb(detail.gen), Number.isFinite(detail.note) ? signe(Math.round(detail.note)) : 'script en erreur'), ...detail.d.filter(q => Math.round(q[1])).map(([n, v]) => l(n, signe(Math.round(v)), v > 0 ? 'mieux' : 'moins')),
    ...(E.zones.length ? [l('Zones touchées, en ' + nb(detail.dist, 1) + (detail.dist >= 2 ? ' tours' : ' tour'), nb(detail.vertes) + ' vertes, ' + nb(detail.rouges) + ' rouges')] : [])]));
}

/* ---------- Réglages ---------- */
function reglage(nom, val, min, max, pas, texte, pendant, fin, avant, groupe = 'r') {
  const id = groupe + '-' + nom.normalize('NFD').replace(/[^a-zA-Z]/g, ''), o = el('output', { textContent: texte(val) }), i = el('input', { type: 'range', id, min, max, step: pas, value: val }); let commence = false;
  i.oninput = () => { if (!commence && avant) avant(); commence = true; o.textContent = texte(+i.value); pendant(+i.value); }; i.onchange = () => { commence = false; fin && fin(+i.value); };
  return el('div', { className: 'reglage' }, el('span', {}, el('label', { htmlFor: id, textContent: nom }), ' ', Aide.bouton(nom)), o, i);
}
const reglagesCircuit = () => { reglagesVoiture(); accorder(); $('nomCircuit').value = E.nom;
  $('rTours').replaceChildren(reglage('Nombre de tours des IA', E.toursIA, 0, 10, 1, v => v ? nb(v) : 'sans limite', v => { E.toursIA = v; }, v => changerMonde('Tours par génération : ' + (v || 'sans limite')), () => empiler(photo())));
  $('rCircuit').replaceChildren(reglage('Largeur de la route', E.largeur, 8, 26, 1, v => nb(v) + ' m', v => { E.largeur = v; essayer(); }, () => appliquerCircuit(), memoriser)); };
function reglagesVoiture() {
  const r = (nom, cle, min, max, pas, texte, k = 1) => reglage(nom, E.auto[cle] * k, min, max, pas, texte, v => { E.auto[cle] = v / k; }, () => changerMonde('Conduite modifiée'));
  $('rVoiture').replaceChildren(r('Vitesse maximale', 'vitesseMax', 60, 400, 1, v => nb(v) + ' km/h', 3.6), r('Accélération', 'acceleration', 3, 35, 0.5, v => nb(v, 1) + ' m/s²'), r('Freinage', 'freinage', 4, 45, 0.5, v => nb(v, 1) + ' m/s²'), r('Adhérence', 'adherence', 5, 45, 0.5, v => nb(v, 1) + ' m/s²'), r('Dérapage', 'derapage', 0, 100, 10, v => v ? nb(v) + ' %' : 'aucun', 100), r('Rapidité du volant', 'volant', 1, 12, 0.5, v => nb(v, 1)), r('Poids dans les côtes', 'cotes', 0, 100, 5, v => v ? nb(v) + ' %' : 'aucun', 100), ...(E.sauts ? [r("Vitesse et adhérence dans l'herbe", 'herbe', 20, 100, 5, v => nb(v) + ' %', 100)] : []));
}
$('bOrigine').onclick = () => { E.auto = { ...S.AUTO }; reglagesVoiture(); changerMonde("Conduite d'origine"); };
function reglagesIA() {
  $('rIA').replaceChildren(reglage('Voitures par génération', E.pop, 20, 1000, 10, v => nb(v), v => { E.pop = v; }, () => { pop = pop.length > E.pop ? pop.slice(0, E.pop) : [...pop, ...(E.gen > 1 ? S.evoluer(pop, E.pop, E.mutation).slice(pop.length) : neufs(E.pop - pop.length))]; retour(); lancerGen(); sauver(); }),
    reglage('Mutations', Math.round(E.mutation * 100), 2, 120, 1, v => nb(v) + ' %', v => { E.mutation = v / 100; }, sauver));
  $('rCerveau').replaceChildren(reglage('Rayons pour voir la route', E.rayons, 3, 13, 2, v => nb(v), v => { E.rayons = v; }, zero), reglage('Neurones par couche', E.neurones, 2, 20, 1, v => nb(v), v => { E.neurones = v; }, zero));
}
for (const [cle, nom, fin] of [['touches', 'Les IA', () => { pop = pop.map(commander); changerMonde(E.touches ? 'Les IA passent aux touches' : 'Les IA passent au volant'); }], ['touchesToi', 'Toi', sauver]])
  $('rCommandes').append(el('fieldset', { className: 'outils' }, el('legend', { textContent: nom }), ...[[false, 'Volant'], [true, 'Touches']].map(([v, t]) => el('label', {}, el('input', { type: 'radio', name: cle, id: cle + (v ? '-t' : '-v'), checked: E[cle] === v, onchange: () => { E[cle] = v; fin(); } }), t))));
$('couleurs').append(...['Dernière', 'Milieu', 'Première'].map((n, i) => el('label', {}, n, el('input', { type: 'color', id: 'coul' + i, value: E.couleurs[i], oninput: e => { E.couleurs[i] = e.target.value; refaireNuancier(); sauver(); } }))));

/* ---------- Modèles de voitures ---------- */
const boiteFichiers = f => new Promise((ok, ko) => { const r = indexedDB.open('ia-circuit', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onerror = () => ko(r.error); r.onsuccess = () => { const t = r.result.transaction('f', 'readwrite'), q = f(t.objectStore('f')); t.oncomplete = () => ok(q.result); t.onerror = () => ko(t.error); }; });
let importe = null;
function mettreModele(n) {
  if (n === 'import' ? !importe : !Object.hasOwn(Vue3D.MODELES, n)) n = 'formule';
  const g = n === 'import' ? Vue3D.ajuster({ pe: importe.pe.map(q => q.clone()), so: importe.so.map(q => q.clone()) }, E.quarts) : Vue3D.MODELES[n](); E.modele = n; scene.modele(g); $('bTourner').hidden = n !== 'import';
  if (g.triangles) $('infoModele').textContent = g.triangles > 6000 ? `Modèle de ${nb(g.triangles)} triangles : c'est lourd pour une foule. Réduis le nombre de voitures si ça rame.` : `Modèle de ${nb(g.triangles)} triangles, prêt.`;
  $('modeles').replaceChildren(...[['formule', 'Formule'], ['retro', 'Formule rétro'], ['origine', 'Formule d\'origine'], ['gt', 'GT'], ['camion', 'Camion'], ...(importe ? [['import', 'Mon modèle']] : [])].map(([k, t]) => { const b = el('button', { textContent: t, onclick: () => mettreModele(k) }); b.setAttribute('aria-pressed', k === n); return b; })); sauver();
}
$('fGlb').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; $('infoModele').textContent = 'Lecture du modèle…';
  try { const t = await f.arrayBuffer(); importe = await Vue3D.lireGLB(t.slice(0)); E.quarts = 0; mettreModele('import'); await boiteFichiers(s => s.put(t, 'glb')).catch(() => { $('infoModele').textContent += ' Il ne pourra pas être retenu à la prochaine visite.'; }); }
  catch (x) { $('infoModele').textContent = 'Ce fichier ne se lit pas : ' + (x.message || x) + '. Exporte-le en .glb.'; } e.target.value = '';
};
$('bTourner').onclick = () => { E.quarts = (E.quarts + 1) % 4; mettreModele('import'); };
if (E.modele === 'import') boiteFichiers(s => s.get('glb')).then(t => t && Vue3D.lireGLB(t)).then(g => { if (g) { importe = g; mettreModele('import'); } }).catch(() => {});

/* ---------- Export et import ---------- */
const telechargement = window.claude && claude.use ? claude.use('downloads') : null; // la version Claude bloque les téléchargements ordinaires
const infoSauve = t => { $('infoSauve').textContent = t; };
$('bExporter').onclick = async () => {
  $('bExporter').disabled = true; infoSauve('Préparation du fichier…');
  try {
    const complet = await garde.pret, glb = await boiteFichiers(s => s.get('glb')).catch(() => null), nom = 'ia-circuit-' + new Date().toLocaleDateString('sv') + '.json';
    const texte = Sauvegarde.creer({ entrainement: etat(), gardes: garde.listes, brouillon: $('script').value, glb: glb ? Sauvegarde.enTexte(glb) : null });
    if (telechargement) { const d = await telechargement; if (!d) throw new Error('le téléchargement est bloqué ici'); await d.save({ filename: nom, data: texte }); }
    else { const u = URL.createObjectURL(new Blob([texte], { type: 'application/json' })); el('a', { href: u, download: nom }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
    infoSauve(`Exporté : ${contenu(garde.listes)}, entraînement à la génération ${nb(E.gen)}.` + (complet ? '' : ' Attention, les circuits et IA gardés en ligne n\'ont pas répondu : ils manquent peut-être.'));
  } catch (x) { infoSauve(x && x.code === 'declined' ? 'Export annulé.' : 'Export impossible : ' + (x && x.message || x)); }
  $('bExporter').disabled = false;
};
const contenu = g => `${nb(g.circuits.length)} circuit${g.circuits.length > 1 ? 's' : ''} et ${nb(g.ias.length)} IA`;
let aImporter = null;
const choixImport = p => { aImporter = p; $('choixImport').hidden = !p; };
$('fImport').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; choixImport(null);
  try {
    const p = Sauvegarde.lire(await f.text(), DEFAUT), s = p.entrainement.script; choixImport(p);
    infoSauve(`Ce fichier contient ${contenu(p.gardes)}, et un entraînement à la génération ${nb(p.entrainement.gen || 1)}. Ton entraînement actuel (génération ${nb(E.gen)}) sera remplacé.` + (s && s !== SCRIPT ? ' Il contient aussi un script d\'IA, qui s\'exécutera ici : continue seulement si tu sais d\'où vient ce fichier.' : ''));
  } catch (x) { infoSauve('Import impossible : ' + x.message + '.'); } e.target.value = '';
};
$('bNonImport').onclick = () => { choixImport(null); infoSauve('Import annulé.'); };
$('bOuiImport').onclick = async () => {
  const p = aImporter, avant = {}; choixImport(null);
  try {
    if (p.glb) { const t = Sauvegarde.enOctets(p.glb); await boiteFichiers(s => s.put(t, 'glb')); }
    const neuf = { 'ia-circuit': p.entrainement, 'ia-gardes': { circuits: Sauvegarde.fusionner(garde.local.circuits, p.gardes.circuits), ias: Sauvegarde.fusionner(garde.local.ias, p.gardes.ias) }, 'ia-brouillon': p.brouillon ?? p.entrainement.script ?? SCRIPT };
    fige = true; for (const k in neuf) { avant[k] = localStorage.getItem(k); localStorage.setItem(k, JSON.stringify(neuf[k])); }
    location.reload();
  } catch (x) { // place insuffisante : on remet tout comme avant
    for (const k in avant) try { avant[k] === null ? localStorage.removeItem(k) : localStorage.setItem(k, avant[k]); } catch { /* rien de mieux à faire */ }
    fige = false; infoSauve('Import impossible, rien n\'a changé : ' + (x && x.message || x));
  }
};

/* ---------- Script ---------- */
$('script').value = lireLocal('ia-brouillon', E.script); $('script').oninput = () => { ecrireLocal('ia-brouillon', $('script').value); $('etatScript').textContent = 'Modifié, pas encore appliqué.'; };
$('script').onkeydown = e => { if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); $('script').setRangeText('  ', $('script').selectionStart, $('script').selectionEnd, 'end'); } };
$('bScript').onclick = () => { try { fonctions = compiler($('script').value); E.script = $('script').value; $('etatScript').textContent = 'Script appliqué à partir de cette génération.'; noter('Script modifié'); retour(); lancerGen(); sauver(); } catch (x) { $('etatScript').textContent = 'Erreur : ' + x.message + '. L\'ancien script continue.'; } };
$('bScript0').onclick = () => { $('script').value = SCRIPT; ecrireLocal('ia-brouillon', SCRIPT); $('bScript').click(); };

/* ---------- Courses : interface ---------- */
const coches = new Set(['toi', 'actuelle']);
function dessinerPartants() {
  const l = (cle, nom, id) => el('div', {}, el('label', {}, el('input', { type: 'checkbox', id: 'p-' + cle, checked: coches.has(cle), onchange: e => { e.target.checked ? coches.add(cle) : coches.delete(cle); } }), nom), ...(id ? [el('button', { className: 'oter', textContent: 'Supprimer', onclick: () => { coches.delete(cle); oter('ias', id); } })] : []));
  $('partants').replaceChildren(l('toi', 'Toi'), l('actuelle', "La meilleure IA de l'entraînement"), ...garde.listes.ias.map(o => l(o.id, String(o.nom), o.id)));
}
$('rCourse').append(reglage('Nombre de tours', E.tours, 1, 10, 1, v => nb(v), v => { E.tours = v; }, sauver));
$('bCourse').onclick = () => {
  const l = []; if (coches.has('toi')) l.push(toi());
  if (coches.has('actuelle')) l.push({ nom: 'Entraînement, gén. ' + Math.max(1, E.gen - 1), cerveau: pop[0] });
  for (const o of garde.listes.ias) if (coches.has(o.id)) { const c = deballer(o.c); if (c) l.push({ nom: String(o.nom), cerveau: c }); }
  if (!l.length) return annoncer('Coche au moins un pilote'); courir(l.slice(0, 30), 'course'); $('vue').querySelector('#toile').focus?.(); document.activeElement.blur();
};
$('bRetour').onclick = () => { const e = depuisEditeur; retour(); onglet(e ? 'circuit' : 'progres'); };
$('bRevoir').onclick = revoirProgres;
$('bRecord').onclick = () => { choisirVitesse(1); voirRecord(); };
$('bGarder').onclick = () => { if (E.gen < 2) return annoncer('Attends la fin de la première génération'); const nom = `${E.nom}, gén. ${E.gen - 1}${E.touches ? ', touches' : ''}`; garder('ias', { nom, c: emballer(pop[0]) }); coches.add(garde.listes.ias[garde.listes.ias.length - 1].id); dessinerPartants(); annoncer('IA gardée, elle t\'attend dans Courses'); };
let tZero = 0;
$('bZero').onclick = e => { if (tZero) { clearTimeout(tZero); tZero = 0; e.target.textContent = 'Repartir de zéro'; zero(); } else { e.target.textContent = 'Tout effacer ? Reclique'; tZero = setTimeout(() => { tZero = 0; e.target.textContent = 'Repartir de zéro'; }, 3000); } };

/* ---------- Onglets, barre, souris, clavier ---------- */
const ONGLETS = [['progres', 'Progrès'], ['circuit', 'Circuit'], ['points', 'Récompenses'], ['voiture', 'Voiture'], ['ia', 'IA'], ['courses', 'Courses']];
document.querySelector('nav').append(...ONGLETS.map(([k, t]) => { const b = el('button', { textContent: t, id: 't-' + k, onclick: () => onglet(k) }); b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'o-' + k); return b; }));
function onglet(k) { // null : quitte seulement le plan
  rentrer();
  if (k === null) { k = ouvert === 'circuit' ? 'progres' : ouvert; peint = false; } if (k !== 'points') peint = false; const avant = ouvert; ouvert = k;
  if (enchaine && piste !== enchaine[enEdition() ? 'edition' : 'course']) { piste = enchaine[enEdition() ? 'edition' : 'course']; voirLibres(); scene.piste(piste, enEdition()); }
  for (const [q] of ONGLETS) { $('o-' + q).hidden = q !== k; $('t-' + q).setAttribute('aria-selected', q === k); }
  const edite = k === 'circuit' || peint; scene.zones(E.zones, peint); if (edite) retour(); $('peinture').hidden = !peint; $('bPeindre').textContent = peint ? "Voir l'IA dessus" : 'Peindre sur le circuit'; $('mini').hidden = $('touches').hidden = $('chiffres').hidden = edite || !Ed.pret(piste); $('barre').hidden = edite; montrerPouces(); montrerEdition();
  if (!edite && !Ed.pret(piste)) annoncer('Circuit pas fini. ' + PAS_FINI, 8); if (edite) { cadrer(); Object.assign(C, Cb); } else if (avant === 'circuit') scene.vue.pret = false; if (k === 'progres') dessinerCourbe(); if (k === 'points') { compterZones(); dessinerDetail(); }
}
const VIT = [[0.5, '×0,5'], [1, '×1'], [2, '×2'], [5, '×5'], [0, 'Max'], [PLUS, 'Max+'], [TURBO, 'Turbo']];
$('vitesses').append(...VIT.map(([v, t]) => el('label', {}, el('input', { type: 'radio', name: 'vitesse', id: 'v' + v, checked: v === 1, onchange: () => choisirVitesse(v) }), t)));
function choisirVitesse(v) {
  const avant = vitesse; vitesse = v; $('v' + v).checked = true; if (avant === v) return;
  if (avant < 0) lancerGen(); // l'écran avait du retard : on reprend à la dernière génération
  if (v < 0) annoncer((v === TURBO ? 'Turbo' : 'Max+') + ' : les IA s\'entraînent en arrière-plan', 6);
}
const voulues = { plus: false, turbo: false, ...lireLocal('ia-vitesses', {}) }; // gardé dans ce navigateur et pas dans E, car ça dépend de l'appareil
for (const [cle, v, c] of [['plus', PLUS, $('cPlus')], ['turbo', TURBO, $('cTurbo')]]) {
  const montrer = () => { $('v' + v).parentNode.hidden = !voulues[cle]; }; c.checked = voulues[cle]; montrer();
  c.onchange = () => { voulues[cle] = c.checked; ecrireLocal('ia-vitesses', voulues); montrer(); if (!c.checked && vitesse === v) choisirVitesse(0); };
  $(c.id + 'Info').prepend(`${ouvriers(v)} cœur${ouvriers(v) > 1 ? 's' : ''} sur ${COEURS}. `);
}
$('bPause').onclick = () => pause(!enPause); $('camera').onchange = () => { const m = $('camera').value; if (m === 'libre') { Object.assign(Cv, scene.pose()); $('camera').blur(); annoncer(matchMedia('(pointer: coarse)').matches ? 'Glisse à deux doigts pour te déplacer' : 'ZQSD ou clic droit : se déplacer. E : monter. A : descendre.', 6); } Object.assign(scene.vue, { lacet: 0, dist: m === 'foule' ? 50 : m === 'tete' || m === 'pilote' ? 19 : 24, tangage: m === 'tete' || m === 'pilote' ? 0.27 : m === 'foule' ? 0.27 : m === 'stade' ? 0.26 : 0.85, pret: false }); $('podium').title = m === 'pilote' ? 'Clique un pilote pour monter à bord' : ''; };
$('podium').onpointerdown = e => { const v = ordre[[...$('podium').children].indexOf(e.target.closest('li'))]; if (v && aBord() && !suivie.humain) suivie = v; }; // vue pilote : cliquer un nom fait monter dans sa voiture
$('bConduire').addEventListener('click', () => { if (aBord()) setTimeout(() => { $('camera').value = 'pilote'; $('camera').onchange(); }); }, true); // Conduire passe derrière la voiture, sauf si la vue pilote était choisie
const TOUCHES = { ArrowLeft: 'g', ArrowRight: 'd', ArrowUp: 'h', ArrowDown: 'b', q: 'g', d: 'd', z: 'h', s: 'b', e: 'monte', a: 'descend', shift: 'vite' };
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && (enEdition() || peint) && !e.target.closest('textarea,input:not([type=range],[type=checkbox],[type=radio])')) {
    const t = e.key.toLowerCase(), refait = t === 'y' || t === 'z' && e.shiftKey; if (refait || t === 'z') { e.preventDefault(); return $(peint ? 'bZAnnuler' : refait ? 'bRefaire' : 'bAnnuler').click(); }
  }
  if (e.target.closest('input,textarea,select,aside,#plan') && !(/^[a-z]$/i.test(e.key) && e.target.matches('#barre input')) || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key.toLowerCase() === 'r' && suivie && suivie.humain) { e.preventDefault(); if (!e.repeat) { braque = 0; courir(partants, 'course', monde.o.tours, 1); } return; } // recommencer la même course, avec un compte à rebours court
  if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && suivie && suivie.humain) { e.preventDefault(); if (!e.repeat && monde.piste.sauts && compte <= 0 && !enPause && !(suivie.bloque > 0)) { braque = 0; monde.repecher(suivie); } return; } // retour au dernier checkpoint : dans l'herbe, rien d'autre ne l'y ramène tant qu'elle roule
  const t = TOUCHES[e.key] || TOUCHES[e.key.toLowerCase()]; if (t && suivie && suivie.humain) { touches.add(t); e.preventDefault(); return; }
  if (t && !enEdition() && !peint) { touches.add(t); if (t !== 'vite') { e.preventDefault(); if (!enVisite()) visiter(); } return; } // se déplacer fait passer en visite libre
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('bPause').click(); }
});
addEventListener('keyup', e => { const t = TOUCHES[e.key] || TOUCHES[e.key.toLowerCase()]; if (t) touches.delete(t); }); addEventListener('blur', () => touches.clear());
/* Avec ou sans stade : un choix d'affichage, gardé dans ce navigateur. Sans lui, la caméra Stade n'a plus rien à montrer. */
function montrerStade(oui) { ecrireLocal('ia-stade', oui); $('cStade').checked = oui; scene.montrerStade(oui); const c = $('camera'); c.querySelector('[value=stade]').disabled = !oui; if (!oui && c.value === 'stade') { c.value = 'circuit'; c.onchange(); } }
montrerStade(lireLocal('ia-stade', true)); $('cStade').onchange = e => montrerStade(e.target.checked);
$('cPerf').checked = allege; $('cPerf').onchange = e => alleger(e.target.checked);
// Petit écran : agrandir la vue cache les réglages. Téléphone couché, c'est le cas d'office.
const couche = matchMedia('(orientation: landscape) and (max-height: 500px)');
function agrandir(oui) { document.body.classList.toggle('plein', oui); $('bPlein').setAttribute('aria-pressed', oui); $('bPlein').title = $('bPlein').ariaLabel = oui ? 'Montrer les réglages' : 'Agrandir la vue'; }
$('bPlein').onclick = () => agrandir(!document.body.classList.contains('plein')); couche.onchange = () => agrandir(couche.matches); agrandir(couche.matches);
/* Conduire au doigt : chaque doigt tient la touche qui est sous lui, et peut glisser de l'une à l'autre. */
const pouces = new Map();
function appuyer() { const l = [...pouces.values()]; for (const b of $('pouces').children) { const t = b.dataset.touche, oui = l.includes(t); b.classList.toggle('tenu', oui); oui ? touches.add(t) : touches.delete(t); } }
function montrerPouces() { const oui = tactile.matches && !!(suivie && suivie.humain); if (oui !== $('pouces').hidden) return; $('pouces').hidden = !oui; pouces.clear(); appuyer(); }
$('pouces').onpointerdown = $('pouces').onpointermove = e => { if (e.type === 'pointermove' && !pouces.has(e.pointerId)) return; e.preventDefault(); const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('#pouces button'); pouces.set(e.pointerId, b ? b.dataset.touche : ''); appuyer(); };
$('pouces').onpointerup = $('pouces').onpointercancel = e => { pouces.delete(e.pointerId); appuyer(); }; $('pouces').oncontextmenu = e => e.preventDefault();
{ // l'éditeur à deux doigts : pincer pour zoomer. Le deuxième doigt annule ce que le premier commençait, sauf s'il déplace déjà quelque chose
  const doigts = new Map(), ecart = () => { const [a, b] = [...doigts.values()]; return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])); }; let pince = false;
  const suivre = e => {
    if (e.target !== plan || e.pointerType !== 'touch') return; const bas = e.type === 'pointerdown', fini = e.type === 'pointerup' || e.type === 'pointercancel'; if (bas && e.isPrimary) { doigts.clear(); pince = false; }
    if (bas && doigts.size && geste && geste.bouge) return e.stopPropagation(); // on tient déjà un objet
    if (bas || doigts.has(e.pointerId) && !fini) { const avant = doigts.size > 1 && !bas ? ecart() : 0; doigts.set(e.pointerId, [e.clientX, e.clientY]); if (avant) Cb.dist = S.borne(Cb.dist * avant / ecart(), 25, 3000); }
    if (bas && doigts.size === 2) { pince = true; if (geste && geste.type === 'zone') appliquerZones(); geste = trait = null; }
    if (pince || !doigts.has(e.pointerId)) e.stopPropagation(); if (fini) { doigts.delete(e.pointerId); if (!doigts.size) pince = false; }
  };
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) $('vue').addEventListener(t, suivre, true);
}
{
  const c = $('toile'), doigts = new Map(), vue = () => enVisite() ? Cv : scene.vue, zoomer = k => { const V = vue(); V.dist = S.borne(V.dist * k, 7, enVisite() ? 1700 : 260); };
  const tirer = (x, y) => { const m = 2 * Cv.dist * Math.tan(25 * Math.PI / 180) / c.clientHeight; deplacer(-x * m, y * m / Math.max(0.3, Math.sin(Cv.tangage)), 0); }; // le sol suit la souris
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); doigts.set(e.pointerId, { x: e.clientX, y: e.clientY, tire: e.button > 0 || e.shiftKey }); scene.vue.tenu = true; };
  c.onpointermove = e => {
    const g = doigts.get(e.pointerId); if (!g) return; const x = e.clientX - g.x, y = e.clientY - g.y, autre = [...doigts.values()].find(q => q !== g), ecart = () => Math.max(1, Math.hypot(g.x - autre.x, g.y - autre.y)), avant = autre && ecart(); if (!x && !y) return;
    g.x = e.clientX; g.y = e.clientY;
    if (autre) { zoomer(avant / ecart()); if (enVisite()) tirer(x / 2, y / 2); } // deux doigts : pincer pour zoomer, glisser pour se déplacer
    else if (g.tire) { if (!enVisite()) visiter(); tirer(x, y); }
    else { const V = vue(); V.lacet -= x * 0.006; V.tangage = S.borne(V.tangage + y * 0.005, 0.08, 1.5); }
  };
  c.onpointerup = c.onpointercancel = e => { doigts.delete(e.pointerId); scene.vue.tenu = doigts.size > 0; }; // à bord, la tête se remet droite
  c.oncontextmenu = e => e.preventDefault();
  c.addEventListener('wheel', e => { e.preventDefault(); zoomer(Math.exp(e.deltaY * 0.001)); }, { passive: false });
}

/* ---------- Départ ---------- */
const observeur = new ResizeObserver(() => { tailler(); dessinerCourbe(); }), hauteurs = new ResizeObserver(() => { for (const [n, q] of [['--barre', $('barre')], ['--entete', document.querySelector('header')]]) $('vue').style.setProperty(n, q.offsetHeight + 'px'); }); // --barre et --entete : ce qui flotte sur la vue se range au-dessus de l'une et sous l'autre
hauteurs.observe($('barre')); hauteurs.observe(document.querySelector('header'));
refaireNuancier(); montrerLier(); montrerEntiere(); voirLibres(); scene.piste(piste); scene.zones(E.zones); mettreModele(E.modele); changerPhysique(); verifierRecord(); lancerGen(); reglagesCircuit(); reglagesPoints(); dessinerPinceau(); reglagesIA(); fondre(); dessinerJournal(); onglet('progres'); histoire(); etaitPret = pretCourse(); observeur.observe($('vue'));
document.fonts?.ready.then(() => { scene.piste(piste); scene.tableau(...scene.lignesEcran); });
if (matchMedia('(prefers-reduced-motion: reduce)').matches) pause(true);
requestAnimationFrame(trame);
window.__etat = () => ({ mode, gen: E.gen, record: E.record, records: E.records, champion: E.champion, zones: E.zones, regles: E.regles, detail, E, choix, C, Cb, Cv, scene, toucher, poignees, get outil() { return outil; }, script: E.script, versPx, hist: E.hist, monde, piste, ordre }); // pour les vérifications
}
