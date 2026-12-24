const test = require('node:test');
const assert = require('node:assert');
const { analyser, lireDate, lireNote } = require('../plaud.js');
const jour = new Date(2026, 2, 20);

test('dictée complète sur une seule ligne', () => {
  const { livre } = analyser("Titre : L'Étranger. Auteur : Albert Camus. Date de fin : 12 mars 2026. Note : quatre sur cinq. Commentaire : Très fort. Note que la fin surprend. Citation : « Aujourd'hui, maman est morte. »", jour);
  assert.deepStrictEqual(livre, { titre: "L'Étranger", auteur: 'Albert Camus', date: '2026-03-12', note: 4, commentaire: 'Très fort. Note que la fin surprend.', citations: ["Aujourd'hui, maman est morte."] });
});
test('transcription avec horodatage, locuteur et sans deux-points', () => {
  const { livre } = analyser('00:00:01 Speaker 1\nTitre Dune. Auteur Frank Herbert. Date de fin hier. Note 5 sur 5.\n00:00:20 Speaker 1\nCommentaire, un univers immense.\nCitation, la peur tue l’esprit.\nCitation, je ne connaîtrai pas la peur.', jour);
  assert.equal(livre.titre, 'Dune');
  assert.equal(livre.auteur, 'Frank Herbert');
  assert.equal(livre.date, '2026-03-19');
  assert.equal(livre.note, 5);
  assert.equal(livre.commentaire, 'un univers immense.');
  assert.equal(livre.citations.length, 2);
});
test('résumé Markdown', () => {
  const { livre } = analyser('- **Titre** : Dune\n- **Auteur :** Frank Herbert\n## Citations\nLa peur tue l’esprit.', jour);
  assert.equal(livre.titre, 'Dune');
  assert.equal(livre.auteur, 'Frank Herbert');
  assert.deepStrictEqual(livre.citations, ['La peur tue l’esprit.']);
});
test('rien n’est perdu', () => {
  assert.equal(analyser('J’ai aimé ce livre.', jour).livre.commentaire, 'J’ai aimé ce livre.');
  assert.equal(analyser('J’ai aimé ce livre.', jour).reconnu, false);
  assert.match(analyser('Titre : Dune. Note : 8 sur 10.', jour).livre.commentaire, /8 sur 10/);
  assert.match(analyser('Titre : A. Commentaire : bien. Titre : B. Auteur : C.', jour).suite, /^Titre : B/);
});
test('dates et notes', () => {
  assert.equal(lireDate('1er décembre', jour), '2025-12-01');
  assert.equal(lireDate('31/02/2026', jour), '');
  assert.equal(lireDate('05/01/2026', jour), '2026-01-05');
  assert.equal(lireDate("aujourd'hui", jour), '2026-03-20');
  assert.equal(lireNote('3/5'), 3);
  assert.equal(lireNote('4,5 sur 5'), null);
  assert.equal(lireNote('7'), null);
});
