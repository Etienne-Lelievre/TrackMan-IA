/* Un ouvrier des vitesses Max+ et Turbo : il fait rouler des lots de voitures sur un autre cœur du processeur, sans rien afficher (voir turbo dans app.js). */
'use strict';
importScripts('sim.js');
let piste, auto, options;
onmessage = ({ data: d }) => {
  if (d.reglages) { ({ piste, auto, options } = d.reglages); const s = d.reglages.script; if (s) options.piloter = new Function(s + '\n;return typeof piloter === "function" ? piloter : null')(); return; } // le script que la personne a écrit dans sa page
  postMessage({ lot: d.lot, l: Sim.essayer(piste, auto, d.cerveaux, options).map(v => ({ ...v, cerveau: null })) }); // la page a déjà les cerveaux
};
