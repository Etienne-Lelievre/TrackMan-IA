// node test-sauvegarde.js : vérifie qu'un export se relit à l'identique et qu'un mauvais fichier est refusé.
const B = require('./sauvegarde.js'), assert = require('assert');
const defaut = { points: [], largeur: 14, auto: { volant: 5 }, regles: {}, script: '', gen: 1, records: null, champion: null, sauts: false, ouvert: false, elements: null };
const carre = [[0, 0, 0], [9, 0, 0], [9, 9, 3, 1, -20, 18], [0, 9, 0]], e = { points: carre, largeur: 12, auto: { volant: 4 }, regles: { tour: 5 }, script: 'x', gen: 42, records: [[3, 20.1234]], champion: null, sauts: [0.3, 0.6], ouvert: true, elements: [{ t: 'bloc', u: 1.5, e: -2, l: 3 }], cerveaux: [{ w: [0.123456789] }] };
const gardes = { circuits: [{ id: 'abc1', nom: 'A', points: carre }], ias: [{ id: 'def2', nom: 'B', c: { w: [1] } }] };
const relu = B.lire(B.creer({ entrainement: e, gardes, brouillon: 'y', glb: null }), defaut);
assert.deepStrictEqual(relu.entrainement, e); assert.deepStrictEqual(relu.gardes, gardes); assert.strictEqual(relu.brouillon, 'y');

const refuse = (t, motif) => assert.throws(() => B.lire(t, defaut), motif);
refuse('pas du json', /abîmé/); refuse('null', /pas un export/); refuse('{"format":"autre"}', /pas un export/);
refuse('{"format":"ia-circuit","version":99}', /autre version/);
for (const mal of [{ points: [[0, 0]] }, { largeur: '12' }, { auto: null }, { auto: { volant: 'vite' } }, { script: 3 }]) refuse(B.creer({ entrainement: { ...e, ...mal } }), /illisible/);
// Une entrée abîmée n'empêche pas de reprendre les autres, un identifiant étrange est remplacé.
const g = B.lire(B.creer({ entrainement: e, gardes: { circuits: [null, { nom: 'vide' }, { id: '../x', nom: 'C', points: carre }], ias: 3 } }), defaut).gardes;
assert.strictEqual(g.circuits.length, 1); assert.match(g.circuits[0].id, /^[a-z0-9]+$/); assert.deepStrictEqual(g.ias, []);

assert.deepStrictEqual(B.fusionner([{ id: 'a' }, { id: 'b', v: 1 }], [{ id: 'b', v: 2 }, { id: 'c' }]), [{ id: 'a' }, { id: 'b', v: 2 }, { id: 'c' }]);
const o = Uint8Array.from({ length: 100000 }, (_, i) => i * 7); assert.deepStrictEqual(new Uint8Array(B.enOctets(B.enTexte(o.buffer))), o);
console.log('OK');
