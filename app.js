/* L'application : boucle d'apprentissage, éditeur de circuit, réglages, courses, sauvegardes. */
'use strict';
{
const S = Sim, Ed = Editeur, $ = id => document.getElementById(id), el = (t, o = {}, ...e) => { const n = Object.assign(document.createElement(t), o); n.append(...e); return n; };
const nb = (x, d = 0) => x.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
// 20,214 s ou 1:02,345. ecart : -0,012 s
const sec = t => { t = Math.round(t * 1000) / 1000; return t < 60 ? nb(t, 3) + ' s' : Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + nb(t % 60, 3); };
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
  // v.zonesVertes, v.zonesRouges, v.coupsDeVolant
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
//   // decision.volant et decision.gaz : de -1 à 1
//   if (voit.vitesse > 120) decision.gaz = -1;
//   return decision;
// }
`;

/* ---------- État ---------- */
const DEFAUT = { points: copie(S.CIRCUITS[0].points), largeur: S.CIRCUITS[0].largeur, nom: S.CIRCUITS[0].nom, auto: { ...S.AUTO }, modele: 'formule', quarts: 0,
  couleurs: ['#e0231c', '#ffc81e', '#1fc44b'], pop: 300, mutation: 0.35, rayons: 7, neurones: 8, script: SCRIPT, gen: 1, hist: [], journal: [], photos: [], record: 0, records: null, champion: null, tours: 3, zones: [], regles: {}, sauts: false, ouvert: false, strict: false, elements: null, raccourci: false };
const E = Object.assign(copie(DEFAUT), lireLocal('ia-circuit', {}));
const REGLES = { metre: 1, tour: 0, rapide: 0, vitesse: 0, sortie: 0, arret: 0, coups: 0, milieu: 0 }; E.regles = { ...REGLES, ...E.regles }; E.auto = { ...S.AUTO, ...E.auto }; E.script = E.script.replace(ANCIEN_CORPS, CORPS);
const lireZones = z => (Array.isArray(z) ? z : []).filter(q => q && [q.x, q.z, q.r, q.p].every(Number.isFinite) && q.p).slice(0, 400).map(q => ({ x: q.x, z: q.z, r: S.borne(q.r, 1, 12), p: q.p })); E.zones = lireZones(E.zones);
E.points = Ed.lirePoints(E.points) || copie(DEFAUT.points); E.elements = Ed.lireElements(E.elements);
const batir = () => S.creerPiste(E.points, E.largeur, E.sauts, E); // la piste du circuit en cours
const emballer = c => ({ rayons: c.rayons, t: c.t, w: Array.from(c.w, x => +x.toPrecision(9)) }); // 9 chiffres : poids identiques une fois relus, donc mêmes tours
function deballer(c) { // une IA relue doit avoir la bonne forme, sinon null
  try {
    const t = c.t.map(Number), w = Float32Array.from(c.w), r = +c.rayons;
    let n = 0; for (let i = 1; i < t.length; i++) n += (t[i - 1] + 1) * t[i];
    return r >= 1 && r <= 15 && (t[0] === r + 7 || t[0] === r + 9) && t[t.length - 1] === 2 && Math.max(...t) <= 40 && w.length === n && w.every(Number.isFinite) ? { rayons: r, angles: S.anglesVue(r), t, w } : null;
  } catch { return null; }
}
let piste = batir(), pop, monde, entrainement, mode = 'entrainement', partants = [];
let fonctions = { recompense: S.recompense, piloter: null };
const neufs = n => Array.from({ length: n }, () => S.cerveauNeuf(E.rayons, E.neurones, Math.random, !!E.sauts));
{
  const lus = (E.cerveaux || []).map(deballer).filter(Boolean).map(c => E.sauts ? S.ouvrirHerbe(c) : c); delete E.cerveaux;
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
  const p = f.recompense({ raccourcis: 0, metresCoupes: 0, plusLongVol: 0, points: 100, pointsZones: 0, zonesVertes: 0, zonesRouges: 0, coupsDeVolant: 0, distance: 100, tours: 0, temps: 5, vitesseMoyenne: 72, vitesseMax: 90, meilleurTour: 0, sorti: true, arrete: false, ecartMoyen: 1, longueur: 600 });
  if (!Number.isFinite(p)) throw new Error('recompense(v) doit rendre un nombre');
  if (f.piloter) f.piloter({ rayons: Array(E.rayons).fill(50), vitesse: 80, virages: [0, 0, 0, 0], ecart: 0, distance: 10 }, { volant: 0, gaz: 1 });
  return f;
}
if (E.script !== SCRIPT) try { fonctions = compiler(E.script); } catch { E.script = SCRIPT; }

/* ---------- Entraînement ---------- */
const PHOTOS = [1, 2, 3, 5, 8, 12, 18, 25, 35, 50, 70, 100, 140, 200, 300, 500];
function noter(texte) { E.journal.unshift([E.gen, texte]); E.journal.length = Math.min(E.journal.length, 40); dessinerJournal(); }
function lancerGen() {
  entrainement = new S.Monde(piste, E.auto, pop, { duree: S.dureeAuto(piste), piloter: fonctions.piloter, zones: E.zones });
  if (mode === 'entrainement') { monde = entrainement; ordre = null; suivie = null; ecranGen(); }
}
const ecranGen = () => scene.tableau('GÉNÉRATION ' + E.gen, E.record ? 'Record : ' + sec(E.record) : 'Aucun tour complet');
function battre(gen, t) { E.record = t; E.records.push([gen, +t.toFixed(4)]); if (E.records.length > 300) E.records.splice(1, 1); } // garde toujours le premier tour
// La voiture du meilleur tour : son cerveau exact, le numéro de ce tour et le script qui l'aidait.
function couronner(g, v) { if (v.meilleurTour && (!E.champion || v.meilleurTour < E.champion.t - 0.0005)) E.champion = { g, t: v.meilleurTour, tour: v.numeroMeilleur, c: emballer(v.cerveau), script: fonctions.piloter ? E.script : '' }; }
// Sauvegarde d'une version sans chrono précis ou sans voiture du record : les IA encore là refont le circuit.
function retrouver() {
  const temps = !E.records; E.records ??= []; if (!E.record) return; if (temps) E.record = 0;
  const change = E.journal.find(j => !/^(Un quart|La moitié|Premier tour|Nouveau record|Raccourci)/.test(j[1])), ph = E.photos.filter(p => p.g > (change ? change[0] : 0)), der = Math.max(1, E.gen - 1);
  try { const m = new S.Monde(piste, E.auto, [...ph.map(p => deballer(p.c)), ...pop.slice(0, 30)], { duree: S.dureeAuto(piste), piloter: fonctions.piloter }); while (!m.fini) m.pas();
    m.voitures.forEach((v, i) => { const t = v.meilleurTour, g = ph[i] ? ph[i].g : der; couronner(g, v); if (t && (!E.record || t < E.record - 0.0005)) battre(g, t); }); } catch { /* script en erreur : les temps reviendront à la prochaine génération */ }
}
const oublierTemps = () => { E.record = 0; E.raccourci = false; E.records = []; E.champion = null; E.hist.forEach(h => { h[3] = 0; }); };
// D'où viennent les points d'une voiture : [raison, points]
function compter(b) {
  const r = E.regles, ref = b.longueur / 10; // tour rapide : secondes gagnées par rapport à un tour à 36 km/h
  return [['Distance', b.distance * r.metre], ['Tours complets', b.tours * r.tour], ['Tour rapide', b.meilleurTour ? Math.max(0, ref - b.meilleurTour) * r.rapide : 0], ['Vitesse moyenne', b.vitesseMoyenne * r.vitesse], ['Zones vertes et rouges', b.pointsZones],
    ['Sortie de piste', b.sorti ? -r.sortie : 0], ['Arrêt', b.arrete ? -r.arret : 0], ['Coups de volant', -b.coupsDeVolant * r.coups], ['Loin du milieu', -b.ecartMoyen * r.milieu]];
}
const total = d => d.reduce((s, q) => s + q[1], 0);
let detail = null;
function finGen() {
  const m = entrainement, F = v => { let p; try { const b = m.bilan(v); b.points = total(compter(b)); p = +fonctions.recompense(b); } catch { p = NaN; } return Number.isFinite(p) ? p : -Infinity; };
  const notes = m.voitures.map(v => [F(v), v]).sort((a, b) => b[0] - a[0]), cl = notes.map(n => n[1]);
  const dist = m.voitures.map(v => v.dist).sort((a, b) => b - a), tour = Math.min(...m.voitures.map(v => v.meilleurTour || Infinity));
  const avant = E.hist.reduce((s, h) => Math.max(s, h[1]), 0), L = piste.L;
  E.hist.push([E.gen, Math.round(dist[0]), Math.round(dist[dist.length >> 1]), tour < Infinity ? +tour.toFixed(4) : 0]); if (E.hist.length > 600) E.hist.shift();
  for (const [q, t] of [[0.25, "Un quart du circuit"], [0.5, 'La moitié du circuit']]) if (avant < q * L && dist[0] >= q * L && dist[0] < L) noter(t);
  if (tour < Infinity) {
    if (!E.record) { noter('Premier tour complet, en ' + sec(tour)); annoncer('Premier tour complet !'); }
    if (!E.record || tour < E.record - 0.0005) battre(E.gen, tour);
    couronner(E.gen, m.voitures.find(v => v.meilleurTour === tour));
  }
  const r = cl[0]; if (r.raccourcis && r.tours && !E.raccourci) { E.raccourci = true; noter(`Raccourci trouvé : elle quitte la route et coupe ${nb(r.coupe / r.raccourcis)} m`); annoncer('Raccourci trouvé !'); }
  if (PHOTOS.includes(E.gen)) E.photos.push({ g: E.gen, c: emballer(cl[0].cerveau) });
  const b0 = m.bilan(cl[0]); detail = { gen: E.gen, d: compter(b0), note: notes[0][0], vertes: b0.zonesVertes, rouges: b0.zonesRouges, dist: b0.distance / L };
  pop = S.evoluer(cl.map(v => v.cerveau), E.pop, E.mutation); E.gen++;
  sauver(); lancerGen(); dessinerCourbe(); dessinerDetail();
}
function changerMonde(raison, pisteChange) { // le circuit ou la voiture change : la génération recommence, les cerveaux restent
  if (pisteChange) { piste = batir(); scene.piste(piste); scene.zones(E.zones); E.hist = []; if (E.sauts) pop = pop.map(S.ouvrirHerbe); }
  oublierTemps(); if (E.journal[0]?.[1] !== raison) noter(raison);
  if (mode !== 'entrainement') retour(); lancerGen(); sauver(); dessinerCourbe();
}
function zero() { pop = neufs(E.pop); Object.assign(E, { gen: 1, hist: [], journal: [], photos: [], record: 0, records: [], champion: null, raccourci: false }); retour(); lancerGen(); dessinerJournal(); dessinerCourbe(); dessinerPartants(); sauver(); }

/* ---------- Courses ---------- */
const TEINTES = ['#f0431e', '#1769c2', '#ffc81e', '#1fa84b', '#8b3fc0', '#ff8fb0', '#0aa6a6', '#ffffff', '#10222e', '#ff8a1f'];
function courir(liste, quoi) {
  mode = quoi; partants = liste; const tours = piste.ouvert ? 1 : E.tours; // d'un départ à une arrivée : une seule fois
  const dMax = Math.max(60, piste.L / 5 * tours);
  monde = new S.Monde(piste, E.auto, liste.map(p => p.cerveau), quoi === 'course' ? { course: true, tours, repeche: true, duree: dMax * 1.5, piloter: null } : { course: true, tours: 1, duree: S.dureeAuto(piste) });
  monde.voitures.forEach((v, i) => { v.nom = liste[i].nom; v.teinte = new THREE.Color(TEINTES[i % 10]); v.css = TEINTES[i % 10]; });
  ordre = null; suivie = monde.voitures.find(v => v.humain) || null; acc = 0; compte = quoi === 'course' ? 3 : 1; pause(false); choisirVitesse(1); onglet(null);
  $('bRetour').hidden = false; $('podium').hidden = false; $('etiquettes').replaceChildren(...monde.voitures.map(v => { const b = el('b', { textContent: v.nom }); v.tag = b; return b; }));
  $('lGen').textContent = quoi === 'course' ? 'Course' : 'Progrès'; scene.vue.pret = false; scene.tableau(quoi === 'course' ? 'COURSE' : 'LES PROGRÈS', quoi === 'course' ? tours + (tours > 1 ? ' tours' : ' tour') : 'Génération par génération');
}
// Le tour record, seul en piste et en boucle. La voiture repart du début de sa course sans être montrée, jusqu'au départ de ce tour : il est donc identique.
function voirRecord() {
  const c = E.champion; if (!c) return;
  let piloter = null; if (c.script) try { piloter = compiler(c.script).piloter; } catch { /* sans script, le chrono dira la vérité */ }
  mode = 'record'; monde = new S.Monde(piste, E.auto, [deballer(c.c)], { duree: S.dureeAuto(piste), piloter });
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
let scene;
try { scene = new Vue3D.Scene3D($('toile')); } catch (e) {
  $('annonce').replaceChildren(el('b', { textContent: "La 3D ne démarre pas : active l'accélération graphique du navigateur" })); throw e;
}
let images = 0, tFps = 0, ordre = null, suivie = null, acc = 0, enPause = false, vitesse = 1, compte = 0, repos = 0, tAnnonce = 0, dernier = 0, trace = [], ecran = Infinity, dessin = 2; // ecran : durée d'une image de l'écran, dessin : temps pris par l'affichage (ms)
const touches = new Set(), nuancier = [], cMort = new THREE.Color('#7d1512');
function refaireNuancier() { const c = E.couleurs.map(x => new THREE.Color(x)); for (let i = 0; i < 64; i++) { const t = i / 63 * 2; nuancier[i] = (t < 1 ? c[0].clone().lerp(c[1], t) : c[1].clone().lerp(c[2], t - 1)); } }
const teinte = (v, r) => v.teinte || (v.mort ? cMort : nuancier[Math.round((1 - Math.min(1, r / Math.max(1, monde.vivantes - 1))) * 63)]);
function annoncer(t, d = 2.6) { $('annonce').replaceChildren(...(t ? [el('b', { textContent: t })] : [])); tAnnonce = t ? performance.now() + d * 1000 : 0; }
function pause(p) { enPause = p; $('bPause').textContent = p ? 'Lecture' : 'Pause'; $('bPause').setAttribute('aria-pressed', p); }
const clavier = () => [(touches.has('d') ? 1 : 0) - (touches.has('g') ? 1 : 0), (touches.has('h') ? 1 : 0) - (touches.has('b') ? 1 : 0)];

function avancer(dt) {
  if (enPause) return;
  if (compte > 0) { compte -= dt; if (mode === 'course') annoncer(compte > 0 ? String(Math.ceil(compte)) : 'Partez !', 1); return; }
  if (tourFait()) return finRecord();
  if (monde.fini) {
    if (mode !== 'entrainement') { if (mode !== 'fini') finCourse(); return; }
    repos += dt; if (vitesse > 2 || repos > 0.7) { repos = 0; finGen(); } else { monde.t += dt; } // laisse les dernières finir leur glissade
    return;
  }
  const t0 = performance.now();
  if (vitesse === 0) { // Max : tout le temps que l'affichage laisse libre, sans faire rater une image à l'écran
    const libre = ecran < Infinity ? S.borne(ecran * 0.85 - dessin, 2, 13) : 3;
    while (performance.now() - t0 < libre) { monde.pas(clavier()); if (tourFait()) break; if (monde.fini) { if (mode !== 'entrainement') break; finGen(); } }
    acc = 0; return;
  }
  acc = Math.min(acc + dt * vitesse, 0.5);
  while (acc >= S.DT && !monde.fini && !tourFait() && performance.now() - t0 < 22) { monde.pas(clavier()); acc -= S.DT; }
  if (acc > S.DT) acc = 0;
}
function finCourse() {
  const g = monde.classement()[0]; annoncer(mode === 'course' ? (g.nom === 'Toi' ? 'Tu gagnes !' : g.nom + ' gagne') : g.nom + ' va le plus loin', 6); monde.termine = true; mode = 'fini';
}
function choisirSuivie() {
  if (suivie && suivie.humain) return;
  const v = ordre.find(v => !v.mort) || ordre[0];
  if (!suivie || (suivie.mort && !v.mort) || !monde.voitures.includes(suivie) || v.dist > suivie.dist + 4) suivie = v;
}
function trame(t) {
  requestAnimationFrame(trame);
  const dt = Math.min(0.1, (t - dernier) / 1000 || 0); dernier = t;
  if (tAnnonce && t > tAnnonce) annoncer('');
  images++; if (t - tFps >= 500) { if (images > 5) ecran = Math.min(ecran, (t - tFps) / images); $('nFps').textContent = Math.round(images * 1000 / (t - tFps)); images = 0; tFps = t; }
  if (enEdition() || peint) return trameEdition(dt); // pendant l'édition, l'apprentissage attend
  avancer(dt); const t0 = performance.now();
  ordre = monde.classement(); choisirSuivie();
  const f = monde.fini ? 1 : S.borne(acc / S.DT, 0, 1), P = scene.place(suivie, f, monde, {}), cam = $('camera').value;
  let cible = P, cap = suivie.pa + (suivie.a - suivie.pa) * f;
  if (suivie.mort) cible = { x: suivie.x, y: piste.sauts ? Math.max(piste.sol, suivie.y) : piste.h[suivie.idx], z: suivie.z };
  if (cam === 'foule') { const vi = ordre.filter(v => !v.mort), m = vi[vi.length >> 2] || suivie; cible = { x: m.x, y: piste.sauts ? m.y : piste.h[m.idx], z: m.z }; cap = m.herbe ? m.a : Math.atan2(piste.dx[m.idx], piste.dz[m.idx]); }
  scene.voitures(monde, ordre, f, teinte); scene.rayons(suivie, f, monde, $('cRayons').checked && !suivie.mort && !suivie.humain);
  scene.camera(cam, cible, cap, dt); scene.dessiner(); etiqueter(f); afficher(t); dessin += (performance.now() - t0 - dessin) * 0.1;
}
function etiqueter(f) {
  if (mode === 'entrainement' || mode === 'record') return;
  const l = $('vue').clientWidth, h = $('vue').clientHeight, pris = [];
  for (const v of ordre) {
    const P = scene.place(v, f, monde, {}), e = scene.ecran(P.x, P.y + 2.6, P.z, l, h);
    v.tag.hidden = !e; if (!e) continue;
    let y = e[1]; while (pris.some(q => Math.abs(q[0] - e[0]) < 110 && Math.abs(q[1] - y) < 23)) y -= 23; // évite les étiquettes superposées
    pris.push([e[0], y]); v.tag.style.transform = `translate(${e[0].toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
  }
}
let tAff = 0;
function afficher(t) {
  if (t - tAff < 60) return; tAff = t;
  const ent = mode === 'entrainement', seul = mode === 'record', v0 = monde.voitures[0];
  $('nGen').textContent = ent ? E.gen : seul ? nb(E.champion.g) : (monde.o.tours > 1 ? Math.min(monde.o.tours, ordre[0].tours + 1) + ' sur ' + monde.o.tours : '1 tour');
  $('nPiste').textContent = monde.vivantes + ' sur ' + monde.voitures.length; $('nTemps').textContent = sec(!seul ? monde.t : v0.tours >= E.champion.tour ? v0.dernierTour : v0.tTour);
  const rec = ent ? E.record : seul ? E.champion.t : Math.min(...monde.voitures.map(v => v.meilleurTour || Infinity)); $('nTour').textContent = rec && rec < Infinity ? sec(rec) : 'aucun';
  if (!ent && !seul) $('podium').replaceChildren(...ordre.map((v, i) => { const p = el('i'); p.style.background = v.css; p.style.boxShadow = 'inset 0 0 0 1px #0004'; return el('li', {}, el('b', { textContent: i + 1 }), p, el('span', { textContent: v.nom }), document.createTextNode(v.arrivee ? (i ? ecartT(v.arrivee - ordre[0].arrivee) : sec(v.arrivee)) : v.mort ? (v.sorti ? 'sortie' : 'arrêtée') : nb(Math.max(0, v.dist)) + ' m')); }));
  dessinerMini(); if (!$('o-progres').hidden) dessinerCerveau();
}

/* ---------- Petits dessins 2D ---------- */
function toile2d(c) { const l = c.clientWidth, h = c.clientHeight, r = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(l * r) || c.height !== Math.round(h * r)) { c.width = Math.round(l * r); c.height = Math.round(h * r); } const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, l, h); return [x, l, h]; }
function tracer(x, p, X, Z) { x.beginPath(); for (let i = 0; i < p.n; i++) x.lineTo(X(p.x[i]), Z(p.z[i])); if (!p.ouvert) x.closePath(); }
function dessinerMini() {
  const [x, l, h] = toile2d($('mini')), b = piste.bornes, k = Math.min((l - 12) / (b[2] - b[0]), (h - 12) / (b[3] - b[1])), X = v => (v - (b[0] + b[2]) / 2) * k + l / 2, Z = v => (v - (b[1] + b[3]) / 2) * k + h / 2;
  x.lineJoin = 'round'; tracer(x, piste, X, Z); x.strokeStyle = '#10222e'; x.lineWidth = 8; x.stroke(); x.strokeStyle = '#fff'; x.lineWidth = 4.5; x.stroke();
  for (let r = ordre.length - 1; r >= 0; r--) { const v = ordre[r]; if (v.mort && v.sorti && monde.t - v.mort > 2) continue; x.fillStyle = '#' + teinte(v, r).clone().convertLinearToSRGB().getHexString(); x.beginPath(); x.arc(X(v.x), Z(v.z), v === suivie ? 5 : 3, 0, 7); x.fill(); if (v === suivie) { x.strokeStyle = '#10222e'; x.lineWidth = 1.5; x.stroke(); } }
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
  x.save(); x.translate(vx, vy); x.rotate(v.volant * 1.6); x.lineWidth = 4; x.strokeStyle = '#10222e'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.moveTo(-r, 0); x.lineTo(r, 0); x.moveTo(0, 0); x.lineTo(0, r); x.stroke(); x.restore(); x.fillText('Volant', vx, vy + r + 19);
  x.fillStyle = '#e6eef2'; x.fillRect(vx - r, gy - 8, r * 2, 16); x.fillStyle = v.gaz > 0 ? '#1769c2' : '#d93a17'; x.fillRect(vx, gy - 8, v.gaz * r, 16); x.fillStyle = '#10222e'; x.fillRect(vx - 1, gy - 10, 2, 20); x.fillText(v.gaz >= 0 ? 'Gaz' : 'Frein', vx, gy + 27); x.textAlign = 'left';
}
let survol = null, survolT = null;
function dessinerChronos() {
  const T = E.hist.filter(q => q[3]), der = E.hist[E.hist.length - 1], R = E.records, n = T.slice(-10), moy = n.reduce((s, q) => s + q[3], 0) / (n.length || 1);
  const ligne = (nom, val, d, sens) => el('div', {}, el('dt', { textContent: nom }), el('dd', { textContent: val }), el('dd', { textContent: d, className: sens || '' }));
  const C = E.champion; $('bRecord').disabled = !C;
  $('infoRecord').textContent = !C ? 'Disponible dès le premier tour complet.' : C.t - E.record > 0.0005 ? `La voiture du record n'avait pas été gardée. Voici la meilleure encore disponible, en ${sec(C.t)}, jusqu'au prochain meilleur temps.` : `Le tour de la génération ${nb(C.g)}, en ${sec(C.t)}, rejoué à l'identique et en boucle. L'apprentissage attend pendant ce temps.`;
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

/* ---------- Éditeur de circuit (vu de dessus, avec le profil des hauteurs et un aperçu 3D) ---------- */
const plan = $('plan'), V = { x: 0, z: 0, k: 1 }, annule = [], refaire = [], choix = new Set(); // choix : points choisis
let outil = 'choisir', elt = -1, geste = null, brouillon = null, grand3d = false, traitBrouillon = null; // elt : élément choisi
const enEdition = () => ouvert === 'circuit', borneP = v => S.borne(v, -Ed.LIMITE, Ed.LIMITE);
const NOMS = { cp: 'Checkpoint', turbo: 'Turbo', bloc: 'Bloc' }, COUL_SOLS = ['#454b52', '#454b52', '#9c6a3c', '#b9e2f2', '#57452f'];
const cadrer = () => { const b = piste.bornes, l = $('vue').clientWidth, h = $('vue').clientHeight; // sans passer sous l'aperçu 3D : à sa gauche, ou en dessous de lui
  const t = $('toile'), ap = enEdition() && !grand3d ? [t.clientWidth + 12, t.clientHeight + 30] : [0, 0], bas = h - $('profil').clientHeight - 20, k = (g, d) => Math.min((g - 50) / (b[2] - b[0]), (bas - d) / (b[3] - b[1])), gauche = k(l - ap[0], 84), sous = k(l, Math.max(84, ap[1])), cote = gauche > sous;
  V.k = Math.max(0.1, Math.max(gauche, sous)); V.x = (b[0] + b[2]) / 2 + (cote ? ap[0] / 2 / V.k : 0); V.z = (b[1] + b[3]) / 2 + (milieuY() - (bas + (cote ? 84 : Math.max(84, ap[1]))) / 2) / V.k; };
const milieuY = () => (plan.clientHeight - $('profil').clientHeight) / 2 + 30;
const versPx = (x, z) => [(x - V.x) * V.k + plan.clientWidth / 2, (z - V.z) * V.k + milieuY()], versM = (a, b) => [(a - plan.clientWidth / 2) / V.k + V.x, (b - milieuY()) / V.k + V.z];
// Les éléments du circuit. Un circuit d'avant l'éditeur n'en a pas la liste : ses checkpoints sont aux places d'origine.
const elementsVus = () => E.elements || piste.controles.slice(1).map(i => ({ t: 'cp', u: piste.u[i], e: 0, l: 0 }));

function dessinerRoute(x, p, X, Z) { // du plus bas au plus haut : un pont passe par-dessus
  const etages = new Map(), n = p.n, fin = p.ouvert ? n - 1 : n;
  for (let i = 0; i < fin; i++) { const s = (i + 1) % n; if (p.trou[i] || p.trou[s]) continue; const k = Math.floor((p.h[i] - p.sol) / 4); etages.has(k) ? etages.get(k).push(i) : etages.set(k, [i]); }
  const bout = (i, e) => x.lineTo(X(p.x[i] - p.dz[i] * e), Z(p.z[i] + p.dx[i] * e)), carre = (i, a, b, c, d) => { const s = (i + 1) % n; x.beginPath(); bout(i, a); bout(i, b); bout(s, d); bout(s, c); x.closePath(); };
  for (let i = 0; i < fin; i++) if (p.trou[i]) { const s = (i + 1) % n; carre(i, -p.demi[i] - 2, p.demi[i] + 2, -p.demi[s] - 2, p.demi[s] + 2); x.fillStyle = i & 2 ? '#8dbb6c' : '#ffc81e'; x.fill(); }
  x.lineWidth = 0.8;
  for (const [k, l] of [...etages].sort((a, b) => a[0] - b[0])) {
    for (const [c, m] of [[k > 1 ? '#0002' : '', 5], ['#c9d3d8', 3], ['#fff', 0]]) { if (!c) continue; x.beginPath(); for (const i of l) { const s = (i + 1) % n, a = p.demi[i] + m, b = p.demi[s] + m; x.moveTo(X(p.x[i] + p.dz[i] * a), Z(p.z[i] - p.dx[i] * a)); bout(i, a); bout(s, b); bout(s, -b); x.closePath(); } x.fillStyle = x.strokeStyle = c; x.fill('nonzero'); if (m < 5) x.stroke(); }
    for (const i of l) {
      const s = (i + 1) % n, a = p.demi[i] - 0.5, b = p.demi[s] - 0.5; carre(i, -a, a, -b, b);
      x.fillStyle = x.strokeStyle = Math.abs(p.courbe[i]) * p.demi[i] > 0.95 ? '#f0431e' : COUL_SOLS[p.sols ? p.sols[i] : 0]; x.fill(); x.stroke();
      if (p.dev && Math.abs(p.dev[i]) > 0.02) { const h = -Math.sign(p.dev[i]); carre(i, 0, h * a, 0, h * b); x.fillStyle = `rgba(255,255,255,${Math.min(0.55, Math.abs(p.dev[i]) * 0.5)})`; x.fill(); } // dévers : le côté haut est éclairci
    }
  }
}
function dessinerElement(x, p, q, X, Z, actif, numero) {
  const o = Ed.lieu(p, q), i = o.i, k = V.k; x.save(); x.translate(X(o.x), Z(o.z)); x.rotate(Math.atan2(p.dz[i], p.dx[i])); x.strokeStyle = actif ? '#f0431e' : '#10222e'; x.lineWidth = actif ? 4 : 1.5;
  if (q.t === 'cp') { const w = (p.demi[i] * 2 + 4) * k, e = Math.max(4, 3 * k); x.fillStyle = '#1769c2'; x.fillRect(-e / 2, -w / 2, e, w); if (actif) x.strokeRect(-e / 2 - 2, -w / 2 - 2, e + 4, w + 4); x.translate(0, w / 2 + 13); x.rotate(-Math.atan2(p.dz[i], p.dx[i])); x.beginPath(); x.arc(0, 0, 11, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(numero || '', 0, 1); x.textBaseline = 'alphabetic'; }
  if (q.t === 'turbo') { const l = Math.max(12, S.TURBO.longueur * k), w = Math.max(8, q.l * k); x.fillStyle = '#ff7a00'; x.fillRect(0, -w / 2, l, w); x.strokeRect(0, -w / 2, l, w); x.strokeStyle = '#ffe14a'; x.lineWidth = Math.max(2, 0.8 * k); x.beginPath(); for (const d of [0.2, 0.5]) { x.moveTo(l * d, -w * 0.32); x.lineTo(l * (d + 0.28), 0); x.lineTo(l * d, w * 0.32); } x.stroke(); }
  if (q.t === 'bloc') { x.beginPath(); x.arc(0, 0, Math.max(5, q.l / 2 * k), 0, 7); x.fillStyle = '#d42a22'; x.fill(); if (!actif) x.strokeStyle = '#fff'; x.lineWidth = 3; x.stroke(); }
  x.restore();
}
function dessinerPlan() {
  const [x, l, h] = toile2d(plan), p = brouillon || piste, X = v => versPx(v, 0)[0], Z = v => versPx(0, v)[1];
  x.strokeStyle = '#ffffff70'; x.lineWidth = 1; const pas = V.k > 1.2 ? 20 : V.k > 0.4 ? 50 : 200, [ax, az] = versM(0, 0), [bx, bz] = versM(l, h); x.beginPath();
  for (let q = Math.ceil(ax / pas) * pas; q < bx; q += pas) { x.moveTo(X(q), 0); x.lineTo(X(q), h); } for (let q = Math.ceil(az / pas) * pas; q < bz; q += pas) { x.moveTo(0, Z(q)); x.lineTo(l, Z(q)); } x.stroke();
  x.lineJoin = 'round'; x.font = '600 ' + POLICE; x.textAlign = 'center'; dessinerRoute(x, p, X, Z);
  const ligne = (i, fond, mot) => { const w = p.demi[i] * 2 * V.k, a = Math.atan2(p.dz[i], p.dx[i]); x.save(); x.translate(X(p.x[i]), Z(p.z[i])); x.rotate(a); x.fillStyle = '#fff'; x.fillRect(-1.5 * V.k, -w / 2, 3 * V.k, w);
    if (mot !== 'Arrivée') { x.beginPath(); x.moveTo(5 * V.k, -w / 4); x.lineTo(13 * V.k, 0); x.lineTo(5 * V.k, w / 4); x.fill(); } else { x.fillStyle = '#10222e'; for (let k = 0; k < 8; k++) x.fillRect((k & 1 ? 0 : -1.5) * V.k, -w / 2 + k * w / 8, 1.5 * V.k, w / 8); }
    x.restore(); if (mot) { const u = X(p.x[i] - p.dz[i] * (p.demi[i] + 9)), v = Z(p.z[i] + p.dx[i] * (p.demi[i] + 9)); x.lineWidth = 4; x.strokeStyle = '#fff'; x.fillStyle = fond; x.strokeText(mot, u, v); x.fillText(mot, u, v); } };
  ligne(p.depart, '#0f7a35', p.ouvert ? 'Départ' : 'Départ et arrivée'); if (p.ouvert) ligne(p.arrivee, '#b92f10', 'Arrivée');
  const L = elementsVus(), num = q => p.controles.indexOf(p.place(q.u)); L.forEach((q, i) => dessinerElement(x, p, q, X, Z, i === elt && enEdition(), Math.max(0, num(q))));
  if (p.sauts && E.elements && p.controles.length === 2 && !L.some(q => q.t === 'cp')) dessinerElement(x, p, { t: 'cp', u: p.u[p.controles[1]] }, X, Z, false, 1); // celui que le site ajoute quand il n'y en a aucun
  for (const q of E.zones) { x.globalAlpha = 0.55; x.fillStyle = q.p > 0 ? '#17c553' : '#f0301a'; x.beginPath(); x.arc(X(q.x), Z(q.z), q.r * V.k, 0, 7); x.fill(); } x.globalAlpha = 1;
  if (ouvert === 'points') { if (curseur) { x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(X(curseur[0]), Z(curseur[1]), pinceau.r * V.k, 0, 7); x.stroke(); } return; }
  const poses = []; if (outil === 'choisir') E.points.forEach((q, i) => {
    const [u, v] = versPx(q[0], q[1]), c = choix.has(i); x.beginPath(); x.arc(u, v, c ? 10 : 7, 0, 7); x.fillStyle = c ? '#f0431e' : '#ffc81e'; x.fill(); x.strokeStyle = '#10222e'; x.lineWidth = 2; x.stroke();
    const t = [q[2] ? nb(q[2], q[2] % 1 ? 1 : 0) + ' m' : '', q[4] ? nb(Math.abs(q[4])) + '°' : ''].filter(Boolean).join(', '); if (!t || (!c && poses.some(o => Math.hypot(o[0] - u, o[1] - v) < 80))) return;
    poses.push([u, v]); x.lineWidth = 4; x.strokeStyle = '#fff'; x.fillStyle = '#10222e'; x.strokeText(t, u, v - 15); x.fillText(t, u, v - 15);
  });
  x.strokeStyle = '#fff'; x.lineWidth = 2; if (geste && geste.type === 'cadre') { x.setLineDash([6, 4]); x.strokeRect(geste.a, geste.b, geste.a2 - geste.a, geste.b2 - geste.b); x.setLineDash([]); }
  if (traitBrouillon) { x.lineWidth = Math.max(3, E.largeur * V.k); x.lineCap = 'round'; x.strokeStyle = '#454b5299'; x.beginPath(); for (const q of traitBrouillon) x.lineTo(X(q[0]), Z(q[1])); x.stroke(); x.lineCap = 'butt'; }
}
// Profil : la hauteur de la route tout au long du circuit
let gesteP = null;
const mesureProfil = p => { const l = $('profil').clientWidth, h = $('profil').clientHeight, max = gesteP ? gesteP.max : Math.max(16, ...E.points.map(q => (q[2] || 0) * 1.25)); return { max, X: i => 48 + i / (p.n - 1) * (l - 66), Y: y => h - 14 - y / max * (h - 40), H: v => (h - 14 - v) / (h - 40) * max }; };
function dessinerProfil() {
  const [x, l, h] = toile2d($('profil')), p = brouillon || piste, { max, X, Y } = mesureProfil(p), y = i => p.base[i] - p.sol - 0.15; x.font = POLICE; x.fillStyle = '#4b616e';
  const pas = [5, 10, 20, 40].find(q => max / q <= 4) || 40; x.textAlign = 'right'; x.lineWidth = 1; for (let q = 0; q <= max; q += pas) { x.strokeStyle = '#e6eef2'; x.beginPath(); x.moveTo(48, Y(q)); x.lineTo(l - 14, Y(q)); x.stroke(); x.fillText(nb(q) + ' m', 42, Y(q) + 5); }
  x.textAlign = 'left'; x.fillText('Hauteur : glisse un point vers le haut ou le bas', 48, 15);
  const bas = p.sol + 0.15; for (let i = 0; i < p.n - 1; i++) { if (p.trou[i]) continue; x.fillStyle = COUL_SOLS[p.sols ? p.sols[i] : 0]; x.globalAlpha = 0.35; x.fillRect(X(i), Y(p.base[i]), X(i + 1) - X(i) + 0.6, Y(0) - Y(p.base[i])); } x.globalAlpha = 1;
  x.strokeStyle = '#10222e'; x.lineWidth = 2; x.beginPath(); for (let i = 0; i < p.n; i++) p.trou[i] ? 0 : i && !p.trou[i - 1] ? x.lineTo(X(i), Y(p.base[i])) : x.moveTo(X(i), Y(p.base[i])); x.stroke();
  x.fillStyle = '#1769c2'; for (const i of p.controles.slice(1)) x.fillRect(X(i) - 1.5, Y(0) - 14, 3, 14);
  E.points.forEach((q, i) => { x.beginPath(); x.arc(X(p.place(i)), Y(q[2] || 0), choix.has(i) ? 8 : 5.5, 0, 7); x.fillStyle = choix.has(i) ? '#f0431e' : '#ffc81e'; x.fill(); x.strokeStyle = '#10222e'; x.lineWidth = 1.5; x.stroke(); });
}
$('profil').onpointerdown = e => {
  const p = piste, m = mesureProfil(p); let k = -1, d = 16; E.points.forEach((q, i) => { const c = Math.hypot(m.X(p.place(i)) - e.offsetX, m.Y(q[2] || 0) - e.offsetY) - (choix.has(i) ? 3 : 0); if (c < d) { d = c; k = i; } });
  if (k < 0) { const i = S.borne(Math.round((e.offsetX - 48) / ($('profil').clientWidth - 66) * (p.n - 1)), 0, p.n - 1); V.x = p.x[i]; V.z = p.z[i]; return; } // ailleurs : le plan va à cet endroit
  $('profil').setPointerCapture(e.pointerId); elt = -1; if (e.shiftKey) choix.has(k) ? choix.delete(k) : choix.add(k); else if (!choix.has(k)) { choix.clear(); choix.add(k); }
  gesteP = { y: e.offsetY, max: m.max, avant: photo(), h: new Map([...choix].map(i => [i, E.points[i][2] || 0])), bouge: false }; dessinerChoix();
};
$('profil').onpointermove = e => {
  if (!gesteP || (!gesteP.bouge && Math.abs(e.offsetY - gesteP.y) < 3)) return; gesteP.bouge = true; const m = mesureProfil(piste), d = m.H(e.offsetY) - m.H(gesteP.y);
  for (const [i, h] of gesteP.h) E.points[i][2] = Math.round(S.borne(h + d, 0, Ed.HAUT) * 2) / 2; essayer();
};
$('profil').onpointerup = $('profil').onpointercancel = () => { const g = gesteP; gesteP = null; if (g && g.bouge) { empiler(g.avant); appliquerCircuit(); } };

/* Annuler, rétablir, appliquer */
const CLES = ['points', 'largeur', 'nom', 'zones', 'sauts', 'ouvert', 'elements', 'strict'], circuit = () => Object.fromEntries(CLES.map(k => [k, E[k]]));
const photo = () => JSON.stringify(circuit()), remettre = t => Object.assign(E, JSON.parse(t)), histoire = () => { $('bAnnuler').disabled = !annule.length; $('bRefaire').disabled = !refaire.length; };
const empiler = t => { annule.push(t); if (annule.length > 100) annule.shift(); refaire.length = 0; histoire(); }, memoriser = () => empiler(photo());
const essayer = () => { brouillon = batir(); alerter(brouillon); };
function appliquerCircuit(raison = 'Circuit modifié') { brouillon = null; for (const i of choix) if (i >= E.points.length) choix.delete(i); if (elt >= elementsVus().length) elt = -1; changerMonde(raison, true); accorder(); alerter(piste); dessinerChoix(); dessinerCircuits(); }
const accorder = () => { $('cSauts').checked = !!E.sauts; $('cStrict').checked = E.strict; $('strict').hidden = !E.sauts; $(E.ouvert ? 'fOuvert' : 'fBoucle').checked = true; }; // les cases suivent le circuit
function modifier(f, structure = false) { // structure : des points apparaissent ou disparaissent, les éléments restent où ils sont
  const avant = photo(), p0 = piste;
  try { f(); if (structure && E.elements) E.elements = Ed.recaler(E.elements, p0, batir()); } catch (x) { remettre(avant); return annoncer(x.message[0].toUpperCase() + x.message.slice(1), 5); }
  empiler(avant); appliquerCircuit();
}
const voyager = (de, vers) => { const t = de.pop(); if (!t) return; vers.push(photo()); remettre(t); choix.clear(); elt = -1; histoire(); appliquerCircuit(); reglagesCircuit(); compterZones(); };
$('bAnnuler').onclick = () => voyager(annule, refaire); $('bRefaire').onclick = () => voyager(refaire, annule);
function alerter(p) {
  const l = Ed.verifier(p, E.elements, E.auto.vitesseMax * 3.6); $('alerte').hidden = !l.length;
  $('alerte').replaceChildren(...l.slice(0, 5).map(m => el('li', {}, el('button', { textContent: m.texte, title: 'Voir l\'endroit', onclick: () => { if (m.i >= 0 && m.i < piste.n) { V.x = piste.x[m.i]; V.z = piste.z[m.i]; V.k = Math.max(V.k, 2); } } }))));
  const s = Ed.sauts(p).length, c = p.controles.length - 1, h = Math.max(...p.base) - Math.min(...p.base); $('infoCircuit').textContent = `${nb(p.L)} m, ${nb(E.points.length)} points, ${c} checkpoint${c > 1 ? 's' : ''}, ${s} saut${s > 1 ? 's' : ''}, ${nb(h)} m de dénivelé.`;
}

/* Souris et clavier sur le plan */
const OUTILS = { choisir: ['Choisir', 'Glisse un point pour le déplacer, clique sur la route pour en ajouter un. Maj et clic pour choisir plusieurs points, Maj et glisser pour un cadre. Glisse le fond pour bouger le plan, molette pour zoomer.'], dessin: ['Dessiner', 'Dessine tout le circuit d\'un seul trait. Reviens près du début pour faire une boucle, sinon l\'arrivée est au bout du trait. Remplace le circuit affiché (Annuler le retrouve).'],
  cp: ['Checkpoint', 'Clique sur la route pour poser un checkpoint, glisse-le pour le déplacer. Leur ordre suit la route.'], turbo: ['Turbo', 'Clique sur la route pour poser un turbo : pendant une seconde, la voiture dépasse sa vitesse maximale.'], bloc: ['Bloc', 'Clique sur la route pour poser un bloc à éviter. Les rayons de l\'IA le voient. Avec les sauts, on peut passer par-dessus.'] };
function choisirOutil(o) { outil = o; elt = -1; choix.clear(); $('outil-' + o).checked = true; $('aideOutil').textContent = OUTILS[o][1]; dessinerChoix(); }
$('outilsPlan').append(...Object.entries(OUTILS).map(([k, [t]]) => el('label', {}, el('input', { type: 'radio', name: 'outilPlan', id: 'outil-' + k, onchange: () => choisirOutil(k) }), t)));
const souris = e => { const r = plan.getBoundingClientRect(), a = e.clientX - r.left, b = e.clientY - r.top; return [a, b, ...versM(a, b)]; };
const pointSous = (a, b) => { let k = -1, d = 17; E.points.forEach((q, i) => { const [u, v] = versPx(q[0], q[1]), c = Math.hypot(u - a, v - b) - (choix.has(i) ? 3 : 0); if (c < d) { d = c; k = i; } }); return k; };
const elementSous = (x, z) => elementsVus().findIndex(q => { const o = Ed.lieu(piste, q), r = 13 / V.k; if (q.t !== 'cp') return Math.hypot(o.x - x, o.z - z) < Math.max(r, q.l / 2 + 1); const a = (x - o.x) * piste.dx[o.i] + (z - o.z) * piste.dz[o.i]; return Math.hypot(o.x - x, o.z - z) < piste.demi[o.i] + 2 + 24 / V.k && Math.abs(a) < Math.max(3, 9 / V.k); });
const aimanter = v => { const g = $('cAimant').checked ? 10 : 1; return borneP(Math.round(v / g) * g); };
function placerElement(q, x, z) { const p = piste, i = Ed.proche(p, x, z), m = Math.max(0, p.demi[i] - q.l / 2); q.u = +p.u[i].toFixed(3); q.e = q.t === 'cp' ? 0 : S.borne(Math.round(S.ecart(p, i, x, z) * 2) / 2, -m, m); }
function insererPoint(i, x, z) { // sur la route, au morceau i ; avant le départ ou après l'arrivée d'un circuit ouvert, il le prolonge
  const p = piste, P = E.points, u = p.u[i], k = Math.floor(u), f = u - k, A = P[Math.min(k, P.length - 1)], B = P[(k + 1) % P.length], m = (j, d) => (A[j] || d) + ((B[j] || d) - (A[j] || d)) * f, large = Math.round(m(5, E.largeur));
  const q = [Math.round(x), Math.round(z), Math.round(p.base[i] * 2) / 2, A[3] || 0, Math.round(m(4, 0)), large === E.largeur ? 0 : large], j = p.ouvert && i < p.depart ? 0 : p.ouvert && i > p.arrivee ? P.length : k + 1; if (p.ouvert && (i < p.depart || i > p.arrivee)) q[3] = 0; P.splice(j, 0, q); if (E.elements) E.elements = Ed.recaler(E.elements, p, batir()); return j;
}
plan.onpointerdown = e => {
  plan.setPointerCapture(e.pointerId); plan.focus({ preventScroll: true }); const [a, b, x, z] = souris(e), glisser = { type: 'plan', a, b, x: V.x, z: V.z };
  if (ouvert === 'points') { if (Ed.surRoute(piste, x, z)) { annuleZ.push(JSON.stringify(E.zones)); if (annuleZ.length > 60) annuleZ.shift(); geste = { type: 'zone', x, z }; peindre(x, z); } else geste = glisser; return; }
  if (e.button) { geste = glisser; return; }
  if (outil === 'dessin') { traitBrouillon = [[x, z]]; geste = { type: 'trait' }; return; }
  const k = outil === 'choisir' ? pointSous(a, b) : -1, avant = photo();
  if (k >= 0) {
    elt = -1; if (e.shiftKey) choix.has(k) ? choix.delete(k) : choix.add(k); else if (!choix.has(k)) { choix.clear(); choix.add(k); }
    geste = { type: 'point', bouge: false, a, b, x, z, avant, de: new Map([...choix].map(i => [i, E.points[i].slice(0, 2)])) };
  } else {
    const q = elementSous(x, z), route = Ed.surRoute(piste, x, z, 2);
    if (q >= 0 && !e.shiftKey) { choix.clear(); elt = q; geste = { type: 'element', bouge: false, a, b, avant }; }
    else if (route && outil !== 'choisir') { if (elementsVus().length >= 200) return annoncer('200 éléments au plus'); const n = { t: outil, u: 0, e: 0, l: Ed.TAILLES[outil][0] }; placerElement(n, x, z); E.elements = [...elementsVus(), n]; choix.clear(); elt = E.elements.length - 1; geste = { type: 'element', bouge: true, a, b, avant }; essayer(); }
    else if (e.shiftKey && outil === 'choisir') geste = { type: 'cadre', a, b, a2: a, b2: b };
    else if (route && outil === 'choisir') {
      if (E.points.length >= Ed.MAX_POINTS) return annoncer(`${Ed.MAX_POINTS} points au plus`);
      const j = insererPoint(Ed.proche(piste, x, z), x, z); elt = -1; choix.clear(); choix.add(j); geste = { type: 'point', bouge: true, a, b, x, z, avant, de: new Map([[j, [x, z]]]) }; essayer();
    } else { choix.clear(); elt = -1; geste = glisser; }
  }
  dessinerChoix();
};
plan.onpointermove = e => {
  const [a, b, x, z] = souris(e), g = geste; if (ouvert === 'points') curseur = [x, z]; if (!g) return;
  if (g.type === 'zone') { // un trait : une zone tous les deux rayons
    const l = Math.hypot(x - g.x, z - g.z), pas = pinceau.outil === 'gomme' ? 1 : pinceau.r * 2, n = Math.floor(l / pas), ux = (x - g.x) / (l || 1), uz = (z - g.z) / (l || 1);
    for (let k = 0; k < n; k++) { g.x += ux * pas; g.z += uz * pas; if (Ed.surRoute(piste, g.x, g.z)) peindre(g.x, g.z); } return;
  }
  if (g.type === 'plan') { V.x = g.x - (a - g.a) / V.k; V.z = g.z - (b - g.b) / V.k; return; }
  if (g.type === 'cadre') { g.a2 = a; g.b2 = b; return; }
  if (g.type === 'trait') { const d = traitBrouillon[traitBrouillon.length - 1]; if (Math.hypot(d[0] - x, d[1] - z) > 3) traitBrouillon.push([borneP(x), borneP(z)]); return; }
  if (!g.bouge && Math.hypot(a - g.a, b - g.b) < 4) return; g.bouge = true;
  if (g.type === 'point') for (const [i, d] of g.de) { E.points[i][0] = aimanter(d[0] + x - g.x); E.points[i][1] = aimanter(d[1] + z - g.z); }
  else { E.elements = elementsVus(); placerElement(E.elements[elt], x, z); }
  essayer();
};
plan.onpointerleave = () => { curseur = null; };
plan.onpointerup = plan.onpointercancel = () => {
  const g = geste; geste = null; if (!g) return;
  if (g.type === 'zone') appliquerZones();
  if (g.type === 'cadre') { E.points.forEach((q, i) => { const [u, v] = versPx(q[0], q[1]); if (u >= Math.min(g.a, g.a2) && u <= Math.max(g.a, g.a2) && v >= Math.min(g.b, g.b2) && v <= Math.max(g.b, g.b2)) choix.add(i); }); dessinerChoix(); }
  if (g.type === 'trait') { const t = traitBrouillon; traitBrouillon = null; const n = annule.length; modifier(() => { const c = Ed.tracer(t); Object.assign(E, { points: c.points, ouvert: c.ouvert, elements: [], zones: [] }); }); if (annule.length > n) { choisirOutil('choisir'); reglagesCircuit(); compterZones(); } }
  if ((g.type === 'point' || g.type === 'element') && g.bouge) { empiler(g.avant); appliquerCircuit(); }
};
plan.addEventListener('wheel', e => { e.preventDefault(); const [a, b, x, z] = souris(e); V.k = S.borne(V.k * Math.exp(-e.deltaY * 0.0012), 0.1, 14); const [x2, z2] = versM(a, b); V.x += x - x2; V.z += z - z2; }, { passive: false });
plan.onkeydown = e => {
  if (!enEdition()) return; const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], g = $('cAimant').checked ? 10 : 2;
  if (d && choix.size) { e.preventDefault(); modifier(() => { for (const i of choix) { E.points[i][0] = borneP(E.points[i][0] + d[0] * g); E.points[i][1] = borneP(E.points[i][1] + d[1] * g); } }); }
  else if (d && elt >= 0) { e.preventDefault(); modifier(() => { E.elements = elementsVus(); const q = E.elements[elt], o = Ed.lieu(piste, q); placerElement(q, o.x + d[0] * 2, o.z + d[1] * 2); }); }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); $('bSuppr').click(); }
  if (e.key === 'Escape') { choix.clear(); elt = -1; dessinerChoix(); }
  if (e.ctrlKey && e.key === 'a') { e.preventDefault(); $('bTout').click(); }
};
$('bTout').onclick = () => { choisirOutil('choisir'); E.points.forEach((_, i) => choix.add(i)); dessinerChoix(); };
$('bSuppr').onclick = () => {
  if (elt >= 0) { const k = elt; elt = -1; return modifier(() => { E.elements = elementsVus().filter((_, i) => i !== k); }); }
  if (!choix.size) return; if (E.points.length - choix.size < 4) return annoncer('Il faut garder au moins 4 points');
  const c = new Set(choix); choix.clear(); modifier(() => { E.points = E.points.filter((_, i) => !c.has(i)); if (E.ouvert && E.points[E.points.length - 1][3]) E.points[E.points.length - 1][3] = 0; }, true);
};

/* Réglages de ce qui est choisi */
function dessinerChoix() {
  const L = [...choix].filter(i => E.points[i]), q = E.points[L[0]], B = $('choix'), v = E.elements ? E.elements[elt] : elementsVus()[elt]; $('bSuppr').disabled = !q && !v;
  const r = (nom, val, a, b, pas, texte, mettre) => reglage(nom, val, a, b, pas, texte, x => { mettre(x); essayer(); }, () => appliquerCircuit(), memoriser);
  if (v) {
    const m = Math.floor(piste.demi[piste.place(v.u)]); if (v.t === 'cp') return B.replaceChildren(el('h3', { textContent: 'Checkpoint ' + Math.max(1, piste.controles.indexOf(piste.place(v.u))) }), el('p', { className: 'note', textContent: 'Glisse-le le long de la route. Avec les sauts et raccourcis, le tour ne compte que si tous les checkpoints sont passés dans l\'ordre : leur place décide des raccourcis possibles.' }));
    const maj = (k, x) => { E.elements = elementsVus(); E.elements[elt][k] = x; };
    return B.replaceChildren(el('h3', { textContent: NOMS[v.t] }), r('Place en travers de la route', v.e, -m, m, 0.5, x => x ? nb(Math.abs(x), 1) + ' m à ' + (x > 0 ? 'droite' : 'gauche') : 'au milieu', x => maj('e', x)), r(v.t === 'turbo' ? 'Largeur du turbo' : 'Taille du bloc', v.l, Ed.TAILLES[v.t][1], Math.min(Ed.TAILLES[v.t][2], m * 2), 0.5, x => nb(x, 1) + ' m', x => maj('l', x)));
  }
  if (!q) return B.replaceChildren(el('p', { className: 'note', textContent: outil === 'choisir' ? 'Choisis un ou plusieurs points pour régler leur hauteur, leur inclinaison, leur largeur et leur sol.' : 'Choisis un élément déjà posé pour le régler.' }));
  const tous = (k, x) => { for (const i of L) { while (E.points[i].length < k) E.points[i].push(0); E.points[i][k] = x; } }, sol = el('select', { id: 'sSol', onchange: e => modifier(() => { tous(3, +e.target.value); if (+e.target.value === 1) E.sauts ||= true; if (E.ouvert) E.points[E.points.length - 1][3] = 0; }) }, ...['Route', 'Trou, il faut sauter', 'Terre', 'Glace', 'Boue'].map((t, i) => el('option', { value: i, textContent: t }))); sol.value = q[3] || 0;
  const s = q[3] === 1 && L.length === 1 && Ed.sauts(piste).find(s => Math.floor(piste.u[s.i]) === L[0]);
  B.replaceChildren(el('h3', { textContent: L.length > 1 ? L.length + ' points choisis' : 'Point ' + (L[0] + 1) + (L[0] ? E.ouvert && L[0] === E.points.length - 1 ? ', arrivée' : '' : E.ouvert ? ', départ' : ', départ et arrivée') }),
    r('Hauteur', q[2] || 0, 0, Ed.HAUT, 0.5, x => nb(x, x % 1 ? 1 : 0) + ' m', x => tous(2, x)), r('Inclinaison (dévers)', q[4] || 0, -Ed.DEVERS, Ed.DEVERS, 5, x => x ? nb(Math.abs(x)) + '° vers la ' + (x > 0 ? 'droite' : 'gauche') : 'à plat', x => tous(4, x)), r('Largeur à cet endroit', q[5] || E.largeur, 6, 40, 1, x => nb(x) + ' m', x => tous(5, x === E.largeur ? 0 : x)),
    el('label', { className: 'choix' }, 'Sol après ' + (L.length > 1 ? 'ces points' : 'ce point'), sol), ...(s ? [el('p', { className: 'note', textContent: s.vitesse < Infinity ? `Saut de ${nb(s.longueur)} m : il faut environ ${nb(s.vitesse)} km/h.` : 'Saut impossible : la voiture part vers le bas.' })] : []),
    ...(L.length === 1 && L[0] && !E.ouvert ? [el('button', { id: 'bDepart', textContent: 'Mettre le départ et l\'arrivée ici', onclick: () => { const k = L[0]; choix.clear(); choix.add(0); modifier(() => { E.elements = elementsVus(); Object.assign(E, Ed.departIci(E.points, E.elements, k)); if (Array.isArray(E.sauts)) E.sauts = true; }); } })] : []));
}

/* Pièces toutes faites */
const M = (nom, val, a, b, pas = 1) => [nom, val, a, b, pas, v => nb(v) + ' m'], DEG = (nom, val, a, b, pas) => [nom, val, a, b, pas, v => nb(v) + '°'], MONTEE = ['Montée', 0, -40, 40, 1, v => v < 0 ? nb(-v) + ' m de descente' : nb(v) + ' m'], PIECES = {}; // bout : s'ajoute à la fin d'un circuit ouvert
PIECES.droite = { nom: 'Ligne droite', bout: true, r: { longueur: M('Longueur', 100, 20, 400, 5), montee: MONTEE }, f: (P, o) => Ed.ligne(P, o) };
for (const [c, s, t] of [['g', -1, 'gauche'], ['d', 1, 'droite']]) {
  PIECES['virage-' + c] = { nom: 'Virage à ' + t, bout: true, r: { angle: DEG('Angle', 90, 15, 180, 5), rayon: M('Rayon', 45, 15, 200, 5), montee: MONTEE, devers: DEG('Inclinaison', 0, 0, 60, 5) }, f: (P, o) => Ed.virage(P, { ...o, angle: s * o.angle }) };
  PIECES['epingle-' + c] = { nom: 'Épingle à ' + t, bout: true, r: { rayon: M('Rayon', 18, 12, 40), montee: MONTEE, devers: DEG('Inclinaison', 0, 0, 60, 5) }, f: (P, o) => Ed.virage(P, { ...o, angle: s * 180 }) };
  PIECES['spirale-' + c] = { nom: 'Spirale à ' + t, bout: true, r: { tours: ['Tours', 2, 1, 5, 0.5, v => nb(v, v % 1 ? 1 : 0)], rayon: M('Rayon', 45, 25, 120, 5), montee: [...M('Montée', 24, 10, 70), v => nb(v) + ' m'].slice(0, 6), devers: DEG('Inclinaison', 15, 0, 60, 5) }, f: (P, o) => Ed.virage(P, { ...o, angle: s * 360 * o.tours }) };
}
PIECES.s = { nom: 'S', bout: true, r: { angle: DEG('Angle', 60, 20, 120, 5), rayon: M('Rayon', 40, 15, 120, 5), devers: DEG('Inclinaison', 0, 0, 60, 5) }, f: (P, o) => Ed.virage(Ed.virage(P, { ...o, angle: -o.angle }), o) };
const NOMBRE = ['Nombre', 3, 1, 6, 1, v => nb(v)];
PIECES.bosse = { nom: 'Bosse', r: { hauteur: M('Hauteur', 4, 1, 20), longueur: M('Longueur', 60, 30, 160, 5) } }; PIECES.vagues = { nom: 'Vagues', r: { hauteur: M('Hauteur', 2, 1, 8), nombre: NOMBRE } };
PIECES.tremplin = { nom: 'Tremplin et saut', r: { hauteur: M('Hauteur du tremplin', 5, 2, 20), trou: M('Longueur du trou', 40, 10, 150, 5) } }; PIECES.chicane = { nom: 'Chicane', r: { decalage: M('Écart', 8, 3, 20), nombre: [...NOMBRE.slice(0, 1), 2, ...NOMBRE.slice(2)] } };
const valeurs = {};
$('sPiece').append(...[['Au bout du circuit', true], ['Sur une portion de route', false]].map(([t, b]) => el('optgroup', { label: t }, ...Object.entries(PIECES).filter(([, p]) => !!p.bout === b).map(([k, p]) => el('option', { value: k, textContent: p.nom })))));
function dessinerPiece() {
  const k = $('sPiece').value, p = PIECES[k], o = valeurs[k] ||= Object.fromEntries(Object.entries(p.r).map(([c, r]) => [c, r[1]]));
  $('rPiece').replaceChildren(...Object.entries(p.r).map(([c, r]) => reglage(r[0], o[c], r[2], r[3], r[4], r[5], v => { o[c] = v; }, null, null, 'piece')));
  $('notePiece').textContent = p.bout ? (E.ouvert ? 'La pièce s\'ajoute après l\'arrivée actuelle, dans son prolongement. L\'arrivée se met au bout.' : 'Ces pièces s\'ajoutent au bout d\'un circuit dont le départ et l\'arrivée sont séparés. Le tien est une boucle.') : E.ouvert ? 'Choisis le point avant la portion à transformer. Sans point choisi, la pièce s\'ajoute au bout.' : 'Choisis le point juste avant la portion de route à transformer.';
  $('bPiece').disabled = !!p.bout && !E.ouvert; $('bNeuf').hidden = !p.bout || E.ouvert;
}
$('sPiece').onchange = dessinerPiece;
$('bPiece').onclick = () => {
  const n = $('sPiece').value, p = PIECES[n], o = valeurs[n], L = [...choix], auBout = p.bout || E.ouvert && (!L.length || L.includes(E.points.length - 1)); if (!auBout && L.length !== 1) return annoncer('Choisis d\'abord un seul point, juste avant la portion', 4);
  const avant = annule.length; modifier(() => {
    if (p.bout) { E.points = p.f(E.points, o); return; }
    const k = auBout ? E.points.length - 1 : L[0]; if (auBout) E.points = Ed.ligne(E.points, { longueur: Ed.longueurPiece(n, o), n: 1 });
    E.points = Ed.poser(batir(), E.points, k, Ed.PROFILS[n](o)); if (n === 'tremplin') E.sauts ||= true;
  }, true);
  if (annule.length === avant) return; choisirOutil('choisir'); if (auBout) { choix.add(E.points.length - 1); const [a, b] = versPx(...E.points[E.points.length - 1]); if (a < 40 || b < 90 || a > plan.clientWidth - 40 || b > plan.clientHeight - $('profil').clientHeight - 30) cadrer(); } dessinerChoix(); reglagesCircuit();
};
$('bNeuf').onclick = () => chargerCircuit(DE_A_B);

/* Circuit entier */
const transformer = o => modifier(() => { const t = Ed.transformer(E.points, [...choix], o); E.points = t.points; if (!t.tout) return; E.zones = E.zones.map(q => { const [x, z] = t.f(q.x, q.z); return { ...q, x, z, r: S.borne(q.r * (o.echelle || 1), 1, 12) }; }); if (o.miroir && E.elements) E.elements = E.elements.map(q => ({ ...q, e: -q.e || 0 })); });
for (const [id, o] of [['bTourneG', { angle: -15 }], ['bTourneD', { angle: 15 }], ['bPlus', { echelle: 1.1 }], ['bMoins', { echelle: 1 / 1.1 }], ['bMiroir', { miroir: true }]]) $(id).onclick = () => transformer(o);
$('bInverser').onclick = () => { choix.clear(); elt = -1; modifier(() => { E.elements = elementsVus(); Object.assign(E, Ed.inverser(E.points, E.elements, E.ouvert)); if (Array.isArray(E.sauts)) E.sauts = true; }); };
for (const [id, v] of [['fBoucle', false], ['fOuvert', true]]) $(id).onchange = () => { modifier(() => { const l = elementsVus(); E.ouvert = v; E.elements = l.filter(q => !v || q.u <= E.points.length - 1); if (v) E.points[E.points.length - 1][3] = 0; }); dessinerPiece(); };
$('cStrict').onchange = e => modifier(() => { E.strict = e.target.checked; });
$('cSauts').onchange = e => { const v = e.target.checked; modifier(() => { E.sauts = v; }); reglagesCircuit(); };
$('bTester').onclick = () => onglet('progres');
$('bConduire').onclick = () => { courir([{ nom: 'Toi', cerveau: { humain: true, angles: S.anglesVue(7) } }], 'course'); $('camera').value = 'tete'; $('camera').onchange(); depuisEditeur = true; $('bRetour').textContent = 'Retour à l\'éditeur'; document.activeElement.blur(); };
let depuisEditeur = false;
$('bGrand').onclick = () => { grand3d = !grand3d; montrerEdition(); };
function montrerEdition() { const v = $('vue'), e = enEdition(); if (!e) grand3d = false; v.classList.toggle('edite', e); v.classList.toggle('grand3d', grand3d); $('profil').hidden = !e || grand3d; $('bGrand').hidden = !e; $('bGrand').textContent = grand3d ? 'Revenir au plan' : 'Agrandir la 3D'; plan.hidden = !(e || peint) || grand3d; $('toile').hidden = peint; tailler(); }
const tailler = () => { const t = $('toile'); if (t.clientWidth && t.clientHeight) scene.taille(t.clientWidth, t.clientHeight); };
function trameEdition(dt) {
  if (!grand3d) { dessinerPlan(); if (!enEdition()) return; dessinerProfil(); }
  const i = [...choix].pop(), k = i !== undefined && E.points[i] ? piste.place(i) : -1, v = elementsVus()[elt], q = v ? Ed.lieu(piste, v) : k >= 0 ? { x: piste.x[k], y: piste.h[k], z: piste.z[k] } : null;
  scene.edition(q); scene.camera(q ? 'point' : 'circuit', q || scene.centre, 0, dt); scene.dessiner();
}
const lireSauts = s => Array.isArray(s) ? (s.length === 2 && s.every(f => f > 0 && f < 1) ? s.map(Number) : true) : !!s;
function chargerCircuit(c) {
  const pts = Ed.lirePoints(copie(c.points)); if (!pts) return annoncer('Ce circuit est illisible');
  memoriser(); Object.assign(E, { points: pts, largeur: S.borne(+c.largeur || 14, 8, 26), nom: String(c.nom), zones: lireZones(c.zones), sauts: lireSauts(c.sauts), ouvert: !!c.ouvert, strict: !!c.strict, elements: Ed.lireElements(c.elements) }); choix.clear(); elt = -1; compterZones(); appliquerCircuit('Circuit : ' + E.nom); cadrer(); reglagesCircuit();
}
const NOUVEAU = { nom: 'Nouvelle boucle', largeur: 14, elements: [], points: [[-60, 60, 0], [60, 60, 0], [120, 0, 0], [60, -60, 0], [-60, -60, 0], [-120, 0, 0]] };
const DE_A_B = { nom: 'Nouveau, d\'un départ à une arrivée', largeur: 14, ouvert: true, elements: [], points: [[-50, 0, 0], [-15, 0, 0], [20, 0, 0], [55, 0, 0]] };
function dessinerCircuits() {
  const ligne = (c, id) => { const b = el('button', { textContent: c.nom, onclick: () => chargerCircuit(c) }); b.setAttribute('aria-pressed', c.nom === E.nom); return el('div', {}, b, ...(id ? [el('button', { className: 'oter', textContent: 'Supprimer', onclick: () => oter('circuits', id) })] : [])); }, C = S.CIRCUITS, miens = garde.listes.circuits, liste = (t, l) => l.length ? [el('h3', { textContent: t }), ...l] : [];
  $('circuits').replaceChildren(ligne(NOUVEAU), ligne(DE_A_B), ...liste('Mes circuits', miens.map(c => ligne(c, c.id))), ...liste('Circuits simples', C.filter(c => !c.sauts && !c.elements).map(c => ligne(c))), ...liste('Avec sauts, façon Trackmania', C.filter(c => c.sauts && !c.elements).map(c => ligne(c))), ...liste('Avec toutes les pièces de l\'éditeur', C.filter(c => c.elements).map(c => ligne(c))));
}
$('fCircuit').onsubmit = e => {
  e.preventDefault(); const nom = $('nomCircuit').value.trim(); if (!nom) return $('nomCircuit').focus(); E.nom = nom;
  const ancien = garde.listes.circuits.find(c => c.nom === nom); if (ancien) oter('circuits', ancien.id); garder('circuits', copie(circuit())); annoncer(ancien ? 'Circuit mis à jour' : 'Circuit enregistré'); sauver();
};

/* ---------- Récompenses et punitions ---------- */
const annuleZ = [], pinceau = { outil: 'plus', r: 2.5, plus: 30, moins: 100 }; let curseur = null, peint = false;
function peindre(x, z) {
  if (pinceau.outil === 'gomme') E.zones = E.zones.filter(q => Math.hypot(q.x - x, q.z - z) > pinceau.r + q.r * 0.5);
  else if (E.zones.length < 400) E.zones = [...E.zones, { x: +x.toFixed(1), z: +z.toFixed(1), r: pinceau.r, p: pinceau.outil === 'plus' ? pinceau.plus : -pinceau.moins }];
  compterZones();
}
function compterZones() {
  const v = E.zones.filter(q => q.p > 0), r = E.zones.length - v.length, s = v.reduce((t, q) => t + q.p, 0);
  $('infoZones').textContent = !E.zones.length ? 'Aucune zone sur ce circuit.' : `${nb(v.length)} zone${v.length > 1 ? 's' : ''} verte${v.length > 1 ? 's' : ''} (${nb(s)} points par tour), ${nb(r)} rouge${r > 1 ? 's' : ''}.` + (E.zones.length >= 400 ? ' Maximum atteint.' : '');
  $('bZAnnuler').disabled = !annuleZ.length; $('bZVider').disabled = !E.zones.length;
}
function appliquerZones() { compterZones(); scene.zones(E.zones); if (E.journal[0]?.[1] !== 'Zones de points modifiées') noter('Zones de points modifiées'); lancerGen(); sauver(); }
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
  $('rMoins').replaceChildren(r('Sortir de la piste', 'sortie', 2000, 50, ''), r("S'arrêter", 'arret', 2000, 50, ''), r('Zigzaguer', 'coups', 50, 1, ' par coup de volant'), r("S'éloigner du milieu", 'milieu', 500, 10, ' par mètre'));
}
$('bRegles0').onclick = () => { E.regles = { ...REGLES }; reglagesPoints(); sauver(); };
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
  return el('div', { className: 'reglage' }, el('label', { htmlFor: id, textContent: nom }), o, i);
}
const reglagesCircuit = () => { reglagesVoiture(); accorder(); $('nomCircuit').value = garde.listes.circuits.some(c => c.nom === E.nom) ? E.nom : ''; dessinerPiece(); $('rCircuit').replaceChildren(reglage('Largeur de la route', E.largeur, 8, 26, 1, v => nb(v) + ' m', v => { E.largeur = v; essayer(); }, () => appliquerCircuit(), memoriser)); };
function reglagesVoiture() {
  const r = (nom, cle, min, max, pas, texte, k = 1) => reglage(nom, E.auto[cle] * k, min, max, pas, texte, v => { E.auto[cle] = v / k; }, () => changerMonde('Conduite modifiée'));
  $('rVoiture').replaceChildren(r('Vitesse maximale', 'vitesseMax', 60, 400, 1, v => nb(v) + ' km/h', 3.6), r('Accélération', 'acceleration', 3, 35, 0.5, v => nb(v, 1) + ' m/s²'), r('Freinage', 'freinage', 4, 45, 0.5, v => nb(v, 1) + ' m/s²'), r('Adhérence', 'adherence', 5, 45, 0.5, v => nb(v, 1) + ' m/s²'), r('Rapidité du volant', 'volant', 1, 12, 0.5, v => nb(v, 1)), r('Poids dans les côtes', 'cotes', 0, 100, 5, v => v ? nb(v) + ' %' : 'aucun', 100), ...(E.sauts ? [r("Vitesse et adhérence dans l'herbe", 'herbe', 20, 100, 5, v => nb(v) + ' %', 100)] : []));
}
$('bOrigine').onclick = () => { E.auto = { ...S.AUTO }; reglagesVoiture(); changerMonde("Conduite d'origine"); };
function reglagesIA() {
  $('rIA').replaceChildren(reglage('Voitures par génération', E.pop, 20, 1000, 10, v => nb(v), v => { E.pop = v; }, () => { pop = pop.length > E.pop ? pop.slice(0, E.pop) : [...pop, ...(E.gen > 1 ? S.evoluer(pop, E.pop, E.mutation).slice(pop.length) : neufs(E.pop - pop.length))]; retour(); lancerGen(); sauver(); }),
    reglage('Mutations', Math.round(E.mutation * 100), 2, 120, 1, v => nb(v) + ' %', v => { E.mutation = v / 100; }, sauver));
  $('rCerveau').replaceChildren(reglage('Rayons pour voir la route', E.rayons, 3, 13, 2, v => nb(v), v => { E.rayons = v; }, zero), reglage('Neurones par couche', E.neurones, 2, 20, 1, v => nb(v), v => { E.neurones = v; }, zero));
}
$('couleurs').append(...['Dernière', 'Milieu', 'Première'].map((n, i) => el('label', {}, n, el('input', { type: 'color', id: 'coul' + i, value: E.couleurs[i], oninput: e => { E.couleurs[i] = e.target.value; refaireNuancier(); sauver(); } }))));

/* ---------- Modèles de voitures ---------- */
const boiteFichiers = f => new Promise((ok, ko) => { const r = indexedDB.open('ia-circuit', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onerror = () => ko(r.error); r.onsuccess = () => { const t = r.result.transaction('f', 'readwrite'), q = f(t.objectStore('f')); t.oncomplete = () => ok(q.result); t.onerror = () => ko(t.error); }; });
let importe = null;
function mettreModele(n) {
  if (n === 'import' ? !importe : !Object.hasOwn(Vue3D.MODELES, n)) n = 'formule';
  const g = n === 'import' ? Vue3D.ajuster({ pe: importe.pe.map(q => q.clone()), so: importe.so.map(q => q.clone()) }, E.quarts) : Vue3D.MODELES[n](); E.modele = n; scene.modele(g); $('bTourner').hidden = n !== 'import';
  if (g.triangles) $('infoModele').textContent = g.triangles > 6000 ? `Modèle de ${nb(g.triangles)} triangles : c'est lourd pour une foule. Réduis le nombre de voitures si ça rame.` : `Modèle de ${nb(g.triangles)} triangles, prêt.`;
  $('modeles').replaceChildren(...[['formule', 'Formule'], ['gt', 'GT'], ['camion', 'Camion'], ...(importe ? [['import', 'Mon modèle']] : [])].map(([k, t]) => { const b = el('button', { textContent: t, onclick: () => mettreModele(k) }); b.setAttribute('aria-pressed', k === n); return b; })); sauver();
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
  $('partants').replaceChildren(l('toi', 'Toi, au clavier'), l('actuelle', "La meilleure IA de l'entraînement"), ...garde.listes.ias.map(o => l(o.id, String(o.nom), o.id)));
}
$('rCourse').append(reglage('Nombre de tours', E.tours, 1, 10, 1, v => nb(v), v => { E.tours = v; }, sauver));
$('bCourse').onclick = () => {
  const l = []; if (coches.has('toi')) l.push({ nom: 'Toi', cerveau: { humain: true, angles: S.anglesVue(7) } });
  if (coches.has('actuelle')) l.push({ nom: 'Entraînement, gén. ' + Math.max(1, E.gen - 1), cerveau: pop[0] });
  for (const o of garde.listes.ias) if (coches.has(o.id)) { const c = deballer(o.c); if (c) l.push({ nom: String(o.nom), cerveau: c }); }
  if (!l.length) return annoncer('Coche au moins un pilote'); courir(l.slice(0, 30), 'course'); $('vue').querySelector('#toile').focus?.(); document.activeElement.blur();
};
$('bRetour').onclick = () => { const e = depuisEditeur; retour(); onglet(e ? 'circuit' : 'progres'); };
$('bRevoir').onclick = revoirProgres;
$('bRecord').onclick = () => { choisirVitesse(1); voirRecord(); };
$('bGarder').onclick = () => { if (E.gen < 2) return annoncer('Attends la fin de la première génération'); const nom = `${E.nom}, gén. ${E.gen - 1}`; garder('ias', { nom, c: emballer(pop[0]) }); coches.add(garde.listes.ias[garde.listes.ias.length - 1].id); dessinerPartants(); annoncer('IA gardée, elle t\'attend dans Courses'); };
let tZero = 0;
$('bZero').onclick = e => { if (tZero) { clearTimeout(tZero); tZero = 0; e.target.textContent = 'Repartir de zéro'; zero(); } else { e.target.textContent = 'Tout effacer ? Reclique'; tZero = setTimeout(() => { tZero = 0; e.target.textContent = 'Repartir de zéro'; }, 3000); } };

/* ---------- Onglets, barre, souris, clavier ---------- */
const ONGLETS = [['progres', 'Progrès'], ['circuit', 'Circuit'], ['points', 'Récompenses'], ['voiture', 'Voiture'], ['ia', 'IA'], ['courses', 'Courses']]; let ouvert = 'progres';
document.querySelector('nav').append(...ONGLETS.map(([k, t]) => { const b = el('button', { textContent: t, id: 't-' + k, onclick: () => onglet(k) }); b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'o-' + k); return b; }));
function onglet(k) { // null : quitte seulement le plan
  if (k === null) { k = ouvert === 'circuit' ? 'progres' : ouvert; peint = false; } if (k !== 'points') peint = false; const avant = ouvert; ouvert = k;
  for (const [q] of ONGLETS) { $('o-' + q).hidden = q !== k; $('t-' + q).setAttribute('aria-selected', q === k); }
  const edite = k === 'circuit' || peint; if (edite) retour(); $('peinture').hidden = !peint; $('bPeindre').textContent = peint ? "Voir l'IA dessus" : 'Peindre sur le circuit'; curseur = null; $('mini').hidden = $('chiffres').hidden = $('barre').hidden = edite; montrerEdition();
  if (k === 'circuit') { choisirOutil('choisir'); Object.assign(scene.vue, { lacet: 0.5, tangage: 0.85, dist: 28, pret: false }); alerter(piste); dessinerCircuits(); } else if (avant === 'circuit') $('camera').onchange(); if (edite) cadrer(); if (k === 'progres') dessinerCourbe(); if (k === 'points') { compterZones(); dessinerDetail(); }
}
const VIT = [[1, '×1'], [2, '×2'], [5, '×5'], [0, 'Max']];
$('vitesses').append(...VIT.map(([v, t]) => el('label', {}, el('input', { type: 'radio', name: 'vitesse', id: 'v' + v, checked: v === 1, onchange: () => { vitesse = v; } }), t)));
function choisirVitesse(v) { vitesse = v; $('v' + v).checked = true; }
$('bPause').onclick = () => pause(!enPause); $('camera').onchange = () => { const m = $('camera').value; Object.assign(scene.vue, { lacet: 0, dist: m === 'foule' ? 50 : m === 'tete' ? 19 : 24, tangage: m === 'tete' ? 0.27 : m === 'foule' ? 0.27 : m === 'stade' ? 0.26 : 0.85, pret: false }); };
const TOUCHES = { ArrowLeft: 'g', ArrowRight: 'd', ArrowUp: 'h', ArrowDown: 'b', q: 'g', d: 'd', z: 'h', s: 'b' };
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && (enEdition() || peint) && !e.target.closest('textarea,input:not([type=range],[type=checkbox],[type=radio])')) {
    const t = e.key.toLowerCase(), refait = t === 'y' || t === 'z' && e.shiftKey; if (refait || t === 'z') { e.preventDefault(); return $(peint ? 'bZAnnuler' : refait ? 'bRefaire' : 'bAnnuler').click(); }
  }
  if (e.target.closest('input,textarea,select,aside,#plan') || e.ctrlKey || e.metaKey) return;
  const t = TOUCHES[e.key] || TOUCHES[e.key.toLowerCase()]; if (t && suivie && suivie.humain) { touches.add(t); e.preventDefault(); return; }
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('bPause').click(); }
});
addEventListener('keyup', e => { const t = TOUCHES[e.key] || TOUCHES[e.key.toLowerCase()]; if (t) touches.delete(t); }); addEventListener('blur', () => touches.clear());
{
  const c = $('toile'); let g = null; c.onpointerdown = e => { c.setPointerCapture(e.pointerId); g = [e.clientX, e.clientY]; };
  c.onpointermove = e => { if (!g) return; scene.vue.lacet -= (e.clientX - g[0]) * 0.006; scene.vue.tangage = S.borne(scene.vue.tangage + (e.clientY - g[1]) * 0.005, 0.08, 1.5); g = [e.clientX, e.clientY]; };
  c.onpointerup = c.onpointercancel = () => { g = null; }; c.addEventListener('wheel', e => { e.preventDefault(); scene.vue.dist = S.borne(scene.vue.dist * Math.exp(e.deltaY * 0.001), 7, 260); }, { passive: false });
}

/* ---------- Départ ---------- */
const observeur = new ResizeObserver(() => { tailler(); dessinerCourbe(); });
refaireNuancier(); scene.piste(piste); scene.zones(E.zones); mettreModele(E.modele); if (!E.champion) retrouver(); lancerGen(); reglagesCircuit(); reglagesPoints(); dessinerPinceau(); reglagesIA(); fondre(); dessinerJournal(); onglet('progres'); histoire(); observeur.observe($('vue'));
document.fonts?.ready.then(() => { scene.piste(piste); });
if (matchMedia('(prefers-reduced-motion: reduce)').matches) pause(true);
requestAnimationFrame(trame);
window.__etat = () => ({ mode, gen: E.gen, record: E.record, records: E.records, champion: E.champion, zones: E.zones, regles: E.regles, detail, E, choix, V, script: E.script, versPx, hist: E.hist, monde, piste, ordre }); // pour les vérifications
}
