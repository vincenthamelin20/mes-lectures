// Tests du guichet MCP sans réseau ni données réelles : le transport et la base sont simulés.
// Node 22.13+ est nécessaire pour retirer les annotations TypeScript.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { stripTypeScriptTypes } = require('node:module')

const source = fs.readFileSync(path.join(__dirname, '../supabase/functions/ex-libris/index.ts'), 'utf8')
  .replace(/^import .*$/gm, '').split('Deno.serve(')[0]
const schema = new Proxy(function () {}, { get: () => schema, apply: () => schema })
class McpServer {
  constructor() { this.outils = {} }
  registerTool(nom, definition, handler) { this.outils[nom] = handler }
}
const contexte = { z: schema, McpServer, URL, crypto, TextEncoder, console }
vm.createContext(contexte)
vm.runInContext(stripTypeScriptTypes(source) + '\nthis.api = { guichet, isbnValide, isbnNormal, editionAvecISBN, urlImageSure };', contexte)
const { guichet, isbnValide, isbnNormal, editionAvecISBN, urlImageSure } = contexte.api

test('ISBN et format compatible avec la recherche du site', () => {
  assert.ok(isbnValide('978-2-7427-2769-8'))
  assert.ok(isbnValide('0-8044-2957-X'))
  assert.ok(!isbnValide('9782742727699'))
  assert.equal(isbnNormal('978-2-7427-2769-8'), '9782742727698')
  assert.equal(editionAvecISBN('Babel', '9782742727698'), 'Babel · 9782742727698')
  assert.equal(editionAvecISBN('Babel · 9782742727698', '9782742727698'), 'Babel · 9782742727698')
})

test('Couverture : HTTPS, sans identifiants', () => {
  assert.ok(urlImageSure('https://example.org/couverture.jpg'))
  for (const url of ['http://example.org/c.jpg', 'javascript:alert(1)', 'https://u:p@example.org/c.jpg', 'image.jpg']) assert.ok(!urlImageSure(url))
})

function baseFictive() {
  let lignes = [{ id: 'livre', support: 'Livre', titre: 'Un cœur faible', auteur: 'Dostoïevski',
    categorie: '', edition: '', image: '', date_fin: '2026-12-25', note: 4, citations: ['Une citation'],
    commentaire: 'Ancien commentaire', modifie: '2026-12-25T10:00:00.000Z', supprime: false }]
  return { get lignes() { return lignes }, from(table) {
    assert.equal(table, 'lectures')
    let filtre = x => true, changement, insertion
    const q = {
      select() { return this }, order() { return this }, range() { return this },
      eq(k, v) { const ancien = filtre; filtre = x => ancien(x) && x[k] === v; return this },
      update(c) { changement = c; return this }, insert(c) { insertion = c; return this },
      maybeSingle() { return { data: lignes.find(filtre) ?? null } },
      single() { const l = { supprime: false, ...insertion }; lignes.push(l); return { data: l } },
      then(resolve) {
        if (changement) lignes = lignes.map(x => filtre(x) ? { ...x, ...changement } : x)
        return resolve({ data: lignes.filter(filtre) })
      },
    }
    return q
  } }
}
const lire = r => JSON.parse(r.content[0].text)

test('Les métadonnées et la couverture sont modifiables sans perte des autres champs', async () => {
  const base = baseFictive(), outils = guichet(base).outils
  const avant = base.lignes[0]
  const mod = lire(await outils.modifier_lecture({ lecture_id: 'livre', edition: 'Babel', isbn: '9782742727698', categorie: 'Fiction' })).lecture
  assert.equal(mod.edition, 'Babel · 9782742727698')
  assert.equal(mod.categorie, 'Fiction')
  assert.ok(mod.modifie > avant.modifie)
  const url = 'https://example.org/cover.jpg'
  const couverture = lire(await outils.modifier_couverture({ lecture_id: 'livre', image: url })).lecture
  for (const champ of ['titre', 'auteur', 'date_fin', 'note', 'commentaire']) assert.equal(couverture[champ], avant[champ])
  assert.deepEqual(couverture.citations, avant.citations)
  assert.equal(couverture.image, url)
  assert.equal(lire(await outils.modifier_couverture({ lecture_id: 'livre', image: url })).lecture.modifie, couverture.modifie)
  assert.equal((await outils.modifier_couverture({ lecture_id: 'absent', image: url })).isError, true)
})

test('Création avec ISBN et image, sans doublon pour une lecture en cours', async () => {
  const base = baseFictive(), outils = guichet(base).outils
  const args = { titre: 'Autre livre', auteur: 'Auteur', support: 'Livre', categorie: '', edition: 'Babel', isbn: '9782742727698', image: 'https://example.org/cover.jpg' }
  const r = lire(await outils.commencer_lecture(args))
  assert.equal(r.cree, true)
  assert.equal(r.lecture.edition, 'Babel · 9782742727698')
  assert.equal(r.lecture.image, args.image)
  assert.equal(lire(await outils.commencer_lecture(args)).cree, false)
  assert.equal((await outils.commencer_lecture({ ...args, support: 'Film' })).isError, true)
})

test('Regards IA : ajout append-only, provenance et séparation des notes personnelles', async () => {
  const base = baseFictive(), nouvelle = base.from.bind(base)
  const notes = [{ id: 'ref:plaud-1', lecture_id: 'livre', texte: 'Mon avis', date: '2026-12-25T10:00:00Z', page: '' }]
  base.from = table => {
    if (table !== 'notes') return nouvelle(table)
    let id
    return {
      insert(n) { if (notes.some(x => x.id === n.id)) return { error: { code: '23505' } }; notes.push(n); return { error: null } },
      select() { return this }, eq(k, v) { if (k === 'lecture_id') id = v; return this },
      order() { return this }, limit() { return { data: notes.filter(x => x.lecture_id === id) } },
    }
  }
  const outils = guichet(base).outils
  const args = { lecture_id: 'livre', origine: 'chatgpt', revision: 'v1', texte: 'Contexte et réception' }
  assert.equal(lire(await outils.ajouter_retour_ia(args)).ajoutee, true)
  assert.equal(lire(await outils.ajouter_retour_ia(args)).ajoutee, false)
  assert.equal(lire(await outils.ajouter_retour_ia({ ...args, origine: 'claude' })).ajoutee, true)
  assert.equal(lire(await outils.ajouter_retour_ia({ ...args, revision: 'v2' })).ajoutee, true)
  const fiche = lire(await outils.lire_lecture({ lecture_id: 'livre' }))
  assert.equal(fiche.notes.length, 1)
  assert.equal(fiche.notes[0].texte, 'Mon avis')
  assert.deepEqual(fiche.retours_ia.map(x => x.origine), ['chatgpt', 'claude', 'chatgpt'])
  assert.equal((await outils.ajouter_retour_ia({ ...args, lecture_id: 'absent' })).isError, true)
  assert.equal((await outils.ajouter_note({ lecture_id: 'livre', texte: 'Non', reference: 'retour-ia:chatgpt:abc' })).isError, true)
})

test('Synthèse : uniquement après achèvement, une révision par ensemble de notes', async () => {
  const base = baseFictive(), nouvelle = base.from.bind(base)
  const notes = [{ id: 'ref:plaud-test', lecture_id: 'livre', texte: 'Mon observation', date: '2026-12-25T10:00:00Z', page: '' }]
  base.from = table => {
    if (table !== 'notes') return nouvelle(table)
    return {
      insert(n) { if (notes.some(x => x.id === n.id)) return { error: { code: '23505' } }; notes.push(n); return { error: null } },
      select() { return this }, eq() { return this }, order() { return this }, limit() { return { data: notes } },
    }
  }
  const outils = guichet(base).outils
  const fiche = lire(await outils.lire_lecture({ lecture_id: 'livre' }))
  const args = { lecture_id: 'livre', revision: fiche.revision_synthese, texte: 'Observation reformulée' }
  assert.equal(lire(await outils.ajouter_synthese_personnelle(args)).ajoutee, true)
  assert.equal(lire(await outils.ajouter_synthese_personnelle(args)).ajoutee, false)
  const relu = lire(await outils.lire_lecture({ lecture_id: 'livre' }))
  assert.equal(relu.notes.length, 1)
  assert.equal(relu.notes[0].texte, 'Mon observation')
  assert.equal(relu.syntheses_personnelles.length, 1)
  assert.equal(relu.revision_synthese, args.revision)
  notes[0].texte = 'Observation complétée'
  assert.equal((await outils.ajouter_synthese_personnelle(args)).isError, true)
  const nouvelleFiche = lire(await outils.lire_lecture({ lecture_id: 'livre' }))
  assert.notEqual(nouvelleFiche.revision_synthese, args.revision)
  assert.equal(lire(await outils.ajouter_synthese_personnelle({ ...args, revision: nouvelleFiche.revision_synthese })).ajoutee, true)
  base.lignes[0].date_fin = null
  const enCours = lire(await outils.lire_lecture({ lecture_id: 'livre' }))
  assert.equal(enCours.revision_synthese, null)
  assert.equal((await outils.ajouter_synthese_personnelle(args)).isError, true)
})
