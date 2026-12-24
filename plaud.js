// Transforme une transcription Plaud en fiche de lecture. Aucun envoi sur Internet.
(function (racine) {
  'use strict';
  const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
  const NOMBRES = { zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5 };
  const sansAccent = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function versISO(a, m, j) {
    const d = new Date(Date.UTC(a, m - 1, j));
    if (d.getUTCFullYear() !== a || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== j) return '';
    return d.toISOString().slice(0, 10);
  }
  const jourLocal = (d) => versISO(d.getFullYear(), d.getMonth() + 1, d.getDate());

  function lireDate(texte, maintenant = new Date()) {
    const t = sansAccent(texte);
    let m;
    if ((m = t.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/))) return versISO(+m[1], +m[2], +m[3]);
    if ((m = t.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/))) return versISO(+m[3], +m[2], +m[1]);
    m = t.match(new RegExp('\\b(\\d{1,2}|premier)(?:er)?\\s+(' + MOIS.join('|') + ')(?:\\s+(\\d{4}))?\\b'));
    if (m) {
      const jour = m[1] === 'premier' ? 1 : +m[1];
      const mois = MOIS.indexOf(m[2]) + 1;
      if (m[3]) return versISO(+m[3], mois, jour);
      // Année non dite : la plus récente qui ne soit pas dans le futur.
      const an = maintenant.getFullYear();
      const date = versISO(an, mois, jour);
      return date && date > jourLocal(maintenant) ? versISO(an - 1, mois, jour) : date;
    }
    if (/\bavant[- ]hier\b/.test(t) || /\bhier\b/.test(t)) {
      const d = new Date(maintenant);
      d.setDate(d.getDate() - (/\bavant[- ]hier\b/.test(t) ? 2 : 1));
      return jourLocal(d);
    }
    return /\baujourd.?hui\b/.test(t) ? jourLocal(maintenant) : '';
  }

  function lireNote(texte) {
    const m = sansAccent(texte).match(/\b(\d+(?:[.,]\d+)?|zero|une?|deux|trois|quatre|cinq)\b(?:\s*(?:sur|\/)\s*(\d+|cinq|dix))?/);
    if (!m) return null;
    // Une note qui n'est pas sur 5, ou avec décimale, est laissée à l'utilisateur.
    if (m[2] && m[2] !== '5' && m[2] !== 'cinq') return null;
    const n = m[1] in NOMBRES ? NOMBRES[m[1]] : Number(m[1].replace(',', '.'));
    return Number.isInteger(n) && n >= 0 && n <= 5 ? n : null;
  }

  function nettoyer(texte) {
    return texte.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').split('\n')
      .map((l) => l
        .replace(/\*\*|__/g, '')
        .replace(/^\s*(?:#{1,6}|[-*•>])\s+/, '')
        .replace(/^\s*\[?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?\]?(?:\s*(?:-->|[-–])\s*\[?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?\]?)?\s*/, '')
        .replace(/^\s*(?:speaker|locuteur|intervenant|orateur)\s*\d+\s*:?\s*/i, '')
        .trim())
      .join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // Un repère compte seulement en début de phrase, pour ne pas couper un commentaire.
  const REPERE = new RegExp(
    '(^|[\\n.!?…»"]\\s*)(?:' +
    '((?:[Ll]e )?[Tt]itre|(?:[Ll][’\'])?[Aa]ut(?:eur|rice|eure))(?:\\s*[:,.]|\\s+(?=[A-ZÀ-Ý«"0-9])|\\s*\\n)' +
    '|([Dd]ate(?: de fin)?)(?:\\s*[:,.]|\\s+(?=\\d|premier|hier|avant|aujourd)|\\s*\\n)' +
    '|((?:[Mm]a )?[Nn]ote(?: sur (?:5|cinq))?)(?:\\s*[:,.]|\\s+(?=\\d|zéro|une?\\s+sur|deux|trois|quatre|cinq)|\\s*\\n)' +
    '|((?:[Mm]on )?[Cc]ommentaires?|[Cc]itations?(?: \\d+)?)(?:\\s*[:,.]|\\s+(?=[«"])|\\s*\\n)' +
    ')\\s*', 'g');

  function genre(mot) {
    const m = sansAccent(mot);
    return ['titre', 'date', 'note', 'commentaire', 'citation'].find((g) => m.includes(g)) || 'auteur';
  }

  function analyser(brut, maintenant = new Date()) {
    const texte = nettoyer(brut);
    const livre = { titre: '', auteur: '', date: '', note: null, commentaire: '', citations: [] };
    const reperes = [...texte.matchAll(REPERE)].map((m) => ({
      type: genre(m[2] || m[3] || m[4] || m[5]), debut: m.index + m[1].length, fin: m.index + m[0].length
    }));
    const titres = reperes.filter((r) => r.type === 'titre');
    const suite = titres.length > 1 ? texte.slice(titres[1].debut) : '';
    const limite = titres.length > 1 ? titres[1].debut : texte.length;
    const utiles = reperes.filter((r) => r.debut < limite);
    const commentaires = [];
    const avant = texte.slice(0, utiles.length ? utiles[0].debut : limite).trim();
    if (avant) commentaires.push(avant);
    const court = (t) => t.replace(/\s*\n\s*/g, ' ').replace(/^[«"“\s]+|[»"”\s.,;]+$/g, '').trim();
    const vus = new Set();
    utiles.forEach((r, i) => {
      const valeur = texte.slice(r.fin, i + 1 < utiles.length ? utiles[i + 1].debut : limite).trim();
      if (!valeur) return;
      if (r.type === 'citation') {
        livre.citations.push(valeur.replace(/^[«"“]\s*|\s*[»"”]\.?$/g, ''));
        return;
      }
      if (r.type === 'commentaire') { commentaires.push(valeur); return; }
      const lu = r.type === 'date' ? lireDate(valeur, maintenant) : r.type === 'note' ? lireNote(valeur) : court(valeur);
      // Valeur incomprise ou répétée : gardée dans le commentaire, jamais perdue.
      if (vus.has(r.type) || lu === '' || lu === null) commentaires.push(r.type + ' : ' + valeur);
      else { livre[r.type] = lu; vus.add(r.type); }
    });
    livre.commentaire = commentaires.join('\n\n');
    return { livre, reconnu: vus.size + livre.citations.length > 0, suite };
  }

  racine.Plaud = { analyser, lireDate, lireNote };
  if (typeof module !== 'undefined') module.exports = racine.Plaud;
})(typeof window !== 'undefined' ? window : globalThis);
