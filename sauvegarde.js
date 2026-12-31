/* Le fichier d'export : circuits, IA, entraînement, script et modèle de voiture.
   Aucun accès à la page ici : ce fichier tourne aussi sous Node (voir test-sauvegarde.js). */
'use strict';
(function (G) {
  const FORMAT = 'ia-circuit', VERSION = 1;
  const objet = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const pointsOk = p => Array.isArray(p) && p.length >= 4 && p.length <= 300 && p.every(q => Array.isArray(q) && q.length >= 2 && q.every(Number.isFinite));
  const memeForme = (a, b) => typeof a === typeof b && Array.isArray(a) === Array.isArray(b) && b !== null;
  const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function creer(contenu) { return JSON.stringify({ format: FORMAT, version: VERSION, date: new Date().toISOString(), ...contenu }); }

  // Relit un fichier choisi par la personne. defaut : un entraînement neuf, qui donne la forme attendue de chaque réglage.
  // Lève une erreur lisible plutôt que de rendre un entraînement qui empêcherait le site de démarrer.
  function lire(texte, defaut) {
    let p; try { p = JSON.parse(texte); } catch { throw new Error('ce fichier est abîmé ou n\'est pas un export du site'); }
    if (!objet(p) || p.format !== FORMAT) throw new Error('ce fichier n\'est pas un export du site');
    if (p.version !== VERSION) throw new Error('ce fichier vient d\'une autre version du site');
    const e = p.entrainement; if (!objet(e) || !pointsOk(e.points)) throw new Error('l\'entraînement de ce fichier est illisible');
    const entrainement = {};
    for (const k of Object.keys(defaut)) {
      if (!(k in e)) continue;
      const libre = defaut[k] === null || k === 'sauts'; // sauts : oui, non, ou la place des checkpoints
      if (!libre && !memeForme(defaut[k], e[k])) throw new Error('le réglage « ' + k + ' » de ce fichier est illisible');
      entrainement[k] = e[k];
    }
    for (const k of ['auto', 'regles']) if (objet(e[k]) && !Object.values(e[k]).every(Number.isFinite)) throw new Error('le réglage « ' + k + ' » de ce fichier est illisible');
    entrainement.cerveaux = Array.isArray(e.cerveaux) ? e.cerveaux : [];
    const liste = (l, ok) => (Array.isArray(l) ? l : []).filter(o => objet(o) && ok(o)).map(o => ({ ...o, nom: String(o.nom), id: /^[a-z0-9]{1,40}$/.test(o.id) ? o.id : nouvelId() }));
    const g = objet(p.gardes) ? p.gardes : {};
    return {
      entrainement, date: p.date, brouillon: typeof p.brouillon === 'string' ? p.brouillon : null, glb: typeof p.glb === 'string' ? p.glb : null,
      gardes: { circuits: liste(g.circuits, c => pointsOk(c.points)), ias: liste(g.ias, i => objet(i.c)) },
    };
  }

  // Ajoute les nouveaux à ceux déjà là, sans doublon.
  const fusionner = (a, b) => [...new Map([...a, ...b].map(o => [o.id, o])).values()];

  // Base 64, par morceaux : un modèle .glb peut peser plusieurs Mo.
  function enTexte(tampon) { const o = new Uint8Array(tampon); let s = ''; for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode(...o.subarray(i, i + 32768)); return btoa(s); }
  const enOctets = texte => Uint8Array.from(atob(texte), c => c.charCodeAt(0)).buffer;

  G.Sauvegarde = { creer, lire, fusionner, enTexte, enOctets };
  if (typeof module !== 'undefined') module.exports = G.Sauvegarde;
})(typeof window !== 'undefined' ? window : globalThis);
