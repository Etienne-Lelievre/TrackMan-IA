/* Les petits points d'interrogation : un texte court qui explique un terme, au survol, au doigt ou au clavier.
   Pour en ajouter un : une ligne dans TEXTES. Un curseur de réglage le prend tout seul si la clé est son nom exact ; dans index.html, mettre data-aide="la clé" sur le titre. */
'use strict';
{
const TEXTES = {
  // En haut et en bas de la vue
  'Génération': "Un essai de toute la foule. Toutes les voitures partent ensemble, les meilleures servent de modèles pour la foule suivante, et ça recommence. Plus le nombre est grand, plus les IA ont eu d'essais pour apprendre.",
  'En piste': "Les voitures qui roulent encore. Une voiture est retirée quand elle sort de la piste ou quand elle n'avance plus. La génération suivante commence quand il n'y en a plus, ou quand le temps est écoulé.",
  'Vitesse de la simulation': "Change la vitesse du temps, pas celle des voitures. ×0,5 : au ralenti, pour bien voir. ×5 : 5 fois plus vite. Max calcule aussi vite que possible sur ton appareil. Les IA apprennent pareil, mais plus tôt.",
  'Rayons': "Affiche les yeux de la voiture suivie. Chaque trait mesure la distance jusqu'au bord de la route ou à un obstacle. Cocher ou décocher ne change que l'image, pas la conduite.",
  // Progrès
  'Cerveau en direct': "À gauche, ce que la voiture voit. Au milieu, ses neurones qui calculent. À droite, ce qu'elle décide. Bleu : valeur positive. Rouge : valeur négative. Plus un trait est épais, plus cette information compte en ce moment.",
  'Temps au tour': "Le record est le meilleur tour depuis le début, avec la génération qui l'a réussi. Sur la courbe, le trait rouge est le record, et le trait gris le meilleur tour de chaque génération.",
  'Distance et médiane': "Le trait rouge est la voiture allée le plus loin. Le trait gris est la médiane : la voiture du milieu du classement, la moitié de la foule fait mieux et l'autre moitié moins bien. Si le gris monte, c'est toute la foule qui progresse.",
  // Récompenses
  'Récompenses': "Ce qui rapporte des points. Les voitures qui en ont le plus servent de modèles pour la génération suivante. L'IA ne sait pas ce que tu veux : elle apprend seulement ce qui donne des points.",
  'Punitions': "Ce qui enlève des points. Les voitures punies ont moins de chances de servir de modèles, donc leurs défauts disparaissent peu à peu.",
  'Avancer': "Des points pour chaque mètre parcouru sur le circuit. C'est la récompense de base : sans elle, les IA débutantes n'ont presque aucune raison d'avancer.",
  'Finir un tour': "Un bonus à chaque tour complet. Il ne sert qu'une fois que les IA arrivent à boucler le circuit.",
  'Faire un tour rapide': "Un bonus selon le meilleur tour de la voiture. On compte les secondes gagnées par rapport à un tour très lent, fait à 36 km/h. Pousse à chercher de bonnes trajectoires.",
  'Rouler vite': "Des points selon la vitesse moyenne de la voiture. Trop fort, les IA foncent et sortent au premier virage.",
  'Sortir de la piste': "Points perdus, une seule fois, si la voiture est éliminée parce qu'elle a quitté la piste. Rend les IA plus prudentes.",
  'Percuter un obstacle': "Points perdus à chaque choc contre un mur, un bloc, une arche ou le côté d'une route. À fond, la voiture est éliminée au premier choc, et celles dont les enfants percutent servent moins de modèles. C'est le plus sûr pour apprendre à éviter les obstacles.",
  "S'arrêter": "Points perdus si la voiture est retirée parce qu'elle n'avance presque plus pendant quelques secondes. Évite les IA qui n'osent pas rouler.",
  'Zigzaguer': "Points perdus quand le volant bouge beaucoup. Un coup compte quand il passe d'un côté à l'autre à fond. Donne une conduite plus douce.",
  "S'éloigner du milieu": "Points perdus selon la distance moyenne entre la voiture et le milieu de la route. Trop fort, les IA ne coupent plus les virages et roulent moins vite.",
  'Points par zone': "Ce que gagne ou perd une voiture quand elle touche une zone peinte. À comparer avec les autres points : avec 1 point par mètre, une zone à +50 vaut 50 mètres de route.",
  'Points de la meilleure voiture': "Le détail des points de la première du classement à la dernière génération. Sert à voir quelle règle compte vraiment, pour corriger tes curseurs.",
  // Voiture
  'Adhérence': "La force avec laquelle les pneus tiennent la route. Plus c'est haut, plus la voiture peut prendre un virage vite sans glisser tout droit.",
  'Dérapage': "Jusqu'où l'arrière peut glisser quand on freine en tournant. Sur la glace, la voiture glisse de toute façon. Sur « aucun », elle ne dérape jamais, même sur la glace.",
  'Rapidité du volant': "Le temps que met le volant à tourner. Haut, la voiture réagit tout de suite. Bas, elle tourne avec du retard et il faut anticiper.",
  'Poids dans les côtes': "L'effet des pentes sur la vitesse. Sur « aucun », monter ne ralentit pas. À 100 %, la voiture perd de la vitesse en montée et en gagne en descente, comme dans la réalité.",
  // IA
  'Apprentissage': "Ici, les IA apprennent par évolution. On fait rouler beaucoup de voitures, on garde les meilleures, et on crée des copies un peu différentes. Personne ne leur montre comment conduire.",
  'Voitures par génération': "Le nombre de voitures qui essaient en même temps. Plus il y en a, plus une bonne idée a de chances d'apparaître à chaque génération, mais plus ton appareil a de calculs à faire.",
  'Mutations': "Les petits changements faits au hasard dans le cerveau des nouvelles voitures. Haut : elles essaient des choses très différentes, mais oublient plus facilement ce qui marchait. Bas : elles progressent par petites touches et peuvent rester bloquées. 35 % est un bon départ.",
  'Forme du cerveau': "Le cerveau est un réseau de neurones : des petits calculs reliés entre eux. Il reçoit ce que voit la voiture et décide du volant et des pédales. En saut, il sent si elle se retourne et peut freiner pour l'arrêter. Plus il est gros, plus il apprend de choses, mais plus c'est long.",
  'Rayons pour voir la route': "Les yeux de la voiture. Chaque rayon part dans une direction et mesure la distance jusqu'au bord de la route, 100 mètres au plus. Plus il y en a, mieux elle voit, mais plus son cerveau est long à entraîner.",
  'Neurones par couche': "Un neurone mélange les informations reçues et envoie un résultat aux suivants. Le cerveau en a deux couches, l'une après l'autre. Plus de neurones permet une conduite plus fine, mais demande plus de générations.",
  'Script de l\'IA': "Un petit programme que tu peux modifier. La fonction recompense donne sa note à chaque voiture à la fin d'une génération. La fonction piloter, facultative, corrige ce que l'IA décide pendant qu'elle roule."
};
function bouton(cle) { // '' s'il n'y a rien à expliquer
  if (!TEXTES[cle]) return ''; const b = document.createElement('button'); b.type = 'button'; b.className = 'info'; b.textContent = '?'; b.dataset.cle = cle; b.setAttribute('aria-label', 'Explication : ' + cle); return b;
}
if (typeof document !== 'undefined') {
  const bulle = document.createElement('p'); bulle.id = 'bulle'; bulle.hidden = true; bulle.setAttribute('role', 'tooltip'); document.body.append(bulle);
  const ATTENTE = 700; // millisecondes à rester dessus avant que le texte s'affiche
  let de = null, clique = null, minuteur = 0; // de : le bouton expliqué ; clique : celui qu'on a ouvert d'un clic
  const cacher = () => { clearTimeout(minuteur); if (de) de.removeAttribute('aria-describedby'); de = clique = null; bulle.hidden = true; };
  const montrer = b => {
    clearTimeout(minuteur); if (de === b) return; cacher(); de = b; bulle.textContent = TEXTES[b.dataset.cle]; bulle.hidden = false; b.setAttribute('aria-describedby', 'bulle');
    const r = b.getBoundingClientRect(), l = bulle.offsetWidth, h = bulle.offsetHeight, L = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    bulle.style.left = Math.max(8, Math.min(L - l - 8, r.left + r.width / 2 - l / 2)) + 'px';
    bulle.style.top = (r.bottom + 8 + h <= H - 8 ? r.bottom + 8 : Math.max(8, r.top - 8 - h)) + 'px';
  };
  const info = e => e.target.closest?.('.info');
  document.addEventListener('pointerover', e => { // à la souris ; on peut aller sur la bulle sans qu'elle se ferme
    if (e.pointerType === 'touch') return; const b = info(e); clearTimeout(minuteur);
    if (b) { if (de !== b) cacher(); minuteur = setTimeout(montrer, ATTENTE, b); } else if (de && e.target !== bulle) minuteur = setTimeout(cacher, 200);
  });
  document.addEventListener('pointerdown', e => { if (!info(e) && e.target !== bulle) cacher(); }, true);
  document.addEventListener('click', e => { const b = info(e); if (!b) return; if (clique === b) cacher(); else { montrer(b); clique = b; } });
  document.addEventListener('focusin', e => { const b = info(e); if (b && b.matches(':focus-visible')) montrer(b); });
  document.addEventListener('focusout', e => { if (info(e)) cacher(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') cacher(); });
  document.addEventListener('scroll', cacher, true); addEventListener('resize', cacher);
  for (const n of document.querySelectorAll('[data-aide]')) n.append('\u00a0', bouton(n.dataset.aide));
}
globalThis.Aide = { TEXTES, bouton };
}
