const test = require('node:test');
const assert = require('node:assert');
const { fusionner } = require('../sync.js');
const T = (n) => new Date(1.7e12 + n * 1000).toISOString();
const ms = (n) => 1.7e12 + n * 1000;
const livre = (id, t, plus = {}) => ({ id, support: 'Livre', categorie:'', edition:'', image:'', titre: id, auteur: '', date: '', note: null, commentaire: '', citations: [], journal: [], modifie: T(t), ...plus });
const note = (id, t, plus = {}) => ({ id, texte: id, page: '', date: T(t), modifie: '', ...plus });
const appareil = (...livres) => ({ livres, morts: { livres: {}, notes: {} } });
const base = () => ({ lectures: [], notes: [] });
const passer = (a, b) => {
  const f = fusionner(a, b);
  for (const t of ['lectures', 'notes']) for (const l of f.envois[t]) {
    const i = b[t].findIndex((x) => x.id === l.id);
    if (i < 0) b[t].push(l); else if (l.modifie >= b[t][i].modifie) b[t][i] = l;
  }
  a.livres = f.livres; a.morts = f.morts;
  return f.envois.lectures.length + f.envois.notes.length;
};
const supprimer = (a, id, t) => { a.livres = a.livres.filter((b) => b.id !== id); a.morts.livres[id] = ms(t); };

test('deux appareils se complètent puis se stabilisent', () => {
  const b = base(), x = appareil(livre('a', 1, { journal: [note('n1', 1)] })), y = appareil(livre('b', 2));
  passer(x, b); passer(y, b); passer(x, b);
  assert.deepEqual(x.livres.map((l) => l.id).sort(), ['a', 'b']);
  const trier = (l) => [...l].sort((p, q) => p.id.localeCompare(q.id));
  assert.deepEqual(trier(y.livres), trier(x.livres));
  assert.equal(passer(x, b) + passer(y, b), 0);
});
test('des notes écrites en même temps sont toutes gardées', () => {
  const b = base(), x = appareil(livre('a', 1)), y = appareil();
  passer(x, b); passer(y, b);
  x.livres[0] = livre('a', 5, { journal: [note('n1', 5)] });
  y.livres[0] = livre('a', 6, { journal: [note('n2', 6)] });
  passer(x, b); passer(y, b); passer(x, b);
  assert.deepEqual(x.livres[0].journal.map((n) => n.id), ['n2', 'n1']);
  assert.deepEqual(y.livres[0].journal.map((n) => n.id), ['n2', 'n1']);
});
test('une suppression se propage et vide la base', () => {
  const b = base(), x = appareil(livre('a', 1, { commentaire: 'secret', journal: [note('n1', 1)] })), y = appareil();
  passer(x, b); passer(y, b);
  supprimer(x, 'a', 9);
  passer(x, b); passer(y, b);
  assert.equal(y.livres.length, 0);
  assert.ok(b.lectures[0].supprime && b.notes[0].supprime);
  assert.equal(b.lectures[0].commentaire + b.notes[0].texte, '');
  assert.equal(passer(x, b) + passer(y, b), 0);
});
test('une note ajoutée après une suppression ailleurs ranime la lecture et ses notes', () => {
  const b = base(), x = appareil(livre('a', 1, { journal: [note('n1', 1)] })), y = appareil();
  passer(x, b); passer(y, b);
  supprimer(x, 'a', 9); passer(x, b);
  y.livres[0] = { ...y.livres[0], modifie: T(12), journal: [note('n2', 12), ...y.livres[0].journal] };
  passer(y, b); passer(x, b);
  assert.deepEqual(x.livres[0].journal.map((n) => n.id), ['n2', 'n1']);
  assert.equal(passer(x, b) + passer(y, b), 0);
});
test('note modifiée puis supprimée', () => {
  const b = base(), x = appareil(livre('a', 1, { journal: [note('n1', 1)] })), y = appareil();
  passer(x, b); passer(y, b);
  x.livres[0].journal = [note('n1', 1, { texte: 'corrigé', modifie: T(4) })];
  passer(x, b); passer(y, b);
  assert.equal(y.livres[0].journal[0].texte, 'corrigé');
  y.livres[0].journal = []; y.morts.notes.n1 = ms(8);
  passer(y, b); passer(x, b);
  assert.equal(x.livres[0].journal.length, 0);
  assert.equal(passer(x, b) + passer(y, b), 0);
});

test('film et métadonnées sur deux appareils, puis ajout d’une note', () => {
  const b = base(), x = appareil(livre('film', 1, {support:'Film',categorie:'Fiction',edition:'1999',image:'https://example.org/a.jpg'})), y = appareil();
  passer(x,b); passer(y,b);
  assert.deepStrictEqual(x.livres,y.livres);
  y.livres[0].journal.push(note('avis',3));
  passer(y,b); passer(x,b);
  assert.deepStrictEqual(x.livres,y.livres);
  assert.equal(x.livres[0].image,'https://example.org/a.jpg');
});

test('une ancienne copie à date égale récupère les champs de la fiche en ligne sans perdre ses notes', () => {
  const distant = base();
  const champs = {categorie:'Non-fiction',edition:'Éditeur',image:'https://example.org/couverture.jpg'};
  passer(appareil(livre('a',1,champs)),distant);
  const local = appareil(livre('a',1,{journal:[note('n',2)]}));
  const f = fusionner(local,distant);
  assert.deepStrictEqual(f.livres[0],livre('a',1,{...champs,journal:[note('n',2)]}));
  assert.equal(f.envois.lectures.length,0);
  assert.equal(f.envois.notes.length,1);
  passer(local,distant);
  assert.equal(passer(local,distant),0);
});

test('une correction locale plus récente conserve la priorité même si elle retire une image', () => {
  const distant = base();
  passer(appareil(livre('a',1,{image:'https://example.org/ancien.jpg'})),distant);
  const local = appareil(livre('a',2));
  assert.equal(passer(local,distant),1);
  assert.equal(distant.lectures[0].image,'');
});
