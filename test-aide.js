// node test-aide.js : chaque point d'interrogation a un texte, et chaque texte a sa place dans la page
'use strict';
const fs = require('fs'), ok = require('assert'), lire = f => fs.readFileSync(__dirname + '/' + f, 'utf8'); require('./aide.js');
const html = lire('index.html'), app = lire('app.js'), T = Aide.TEXTES, places = [...html.matchAll(/data-aide="([^"]+)"/g)].map(m => m[1]);
for (const k of places) ok(T[k], 'sans texte : ' + k);
for (const k in T) { ok(places.includes(k) || app.includes(`('${k}'`) || app.includes(`("${k}"`), 'texte jamais affiché : ' + k); ok(T[k].length <= 300, 'trop long : ' + k + ' ' + T[k].length); ok(!/[\u2013\u2014]/.test(T[k]), 'tiret : ' + k); }
console.log(Object.keys(T).length + ' explications, toutes à leur place');
