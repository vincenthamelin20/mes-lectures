// Synchronisation avec la base privée Supabase. La copie locale reste complète et utilisable seule.
(function (racine) {
  'use strict';
  // Adresse et clé publiques : la protection vient des règles d'accès de supabase/schema.sql.
  const ADRESSE = 'https://ffnnrxisivorzogsgzft.supabase.co';
  const CLE_PUBLIQUE = 'sb_publishable_hGHVzHU6LFeavLndA_l5cg_7xnhkLx2';
  const CLE_SESSION = 'mes-lectures.session';
  const CLE_COMPTE = 'mes-lectures.compte';

  const ms = (v) => Date.parse(v) || 0;
  const iso = (t) => new Date(t).toISOString();
  const tNote = (n) => ms(n.modifie) || ms(n.date);

  const versLigne = (b, supprime, t) => supprime
    ? { id: b.id, support: 'Livre', categorie: '', edition: '', image: '', titre: '', auteur: '', date_fin: null, note: null, commentaire: '', citations: [], modifie: iso(t), supprime: true }
    : { id: b.id, support: b.support, categorie: b.categorie || '', edition: b.edition || '', image: b.image || '', titre: b.titre, auteur: b.auteur, date_fin: b.date || null, note: b.note, commentaire: b.commentaire, citations: b.citations, modifie: iso(t), supprime: false };
  const versNote = (n, lecture, supprime, t) => ({
    id: n.id, lecture_id: lecture, texte: supprime ? '' : n.texte, page: supprime ? '' : n.page, date: iso(ms(n.date)), modifie: iso(t), supprime
  });

  /* Fusion sans perte : pour chaque lecture et chaque note, la version la plus récente gagne.
     local   = { livres, morts: { livres: {id: ms}, notes: {id: ms} } }
     distant = { lectures, notes } (lignes de la base) */
  function fusionner(local, distant) {
    const envois = { lectures: [], notes: [] };
    const mortsL = new Map(Object.entries(local.morts.livres));
    const mortsN = new Map(Object.entries(local.morts.notes));
    const locaux = new Map(local.livres.map((b) => [b.id, b]));
    const lignes = new Map(distant.lectures.map((r) => [r.id, r]));
    const vivants = new Map();
    const ranimes = new Map();

    new Set([...locaux.keys(), ...lignes.keys()]).forEach((id) => {
      const b = locaux.get(id), r = lignes.get(id), mort = mortsL.get(id);
      const tL = b ? ms(b.modifie) : mort ?? -1;
      const tR = r ? ms(r.modifie) : -1;
      // À date égale, la base connaît les champs ignorés par les anciennes versions.
      if (b && tL > tR) {
        vivants.set(id, b);
        mortsL.delete(id);
        envois.lectures.push(versLigne(b, false, tL));
        if (r?.supprime) ranimes.set(id, tR);
      } else if (!b && mort !== undefined && tL >= tR) {
        if (r && !r.supprime) envois.lectures.push(versLigne({ id }, true, tL));
      } else if (r.supprime) {
        mortsL.set(id, tR);
      } else {
        mortsL.delete(id);
        vivants.set(id, { id, support: r.support, categorie: r.categorie || '', edition: r.edition || '', image: r.image || '', titre: r.titre, auteur: r.auteur, date: r.date_fin || '', note: r.note, commentaire: r.commentaire, citations: r.citations, modifie: iso(tR) });
      }
    });

    const notesLocales = new Map();
    local.livres.forEach((b) => b.journal.forEach((n) => notesLocales.set(n.id, { n, lecture: b.id })));
    const notesLignes = new Map(distant.notes.map((r) => [r.id, r]));
    const journaux = new Map([...vivants.keys()].map((id) => [id, []]));

    new Set([...notesLocales.keys(), ...notesLignes.keys()]).forEach((id) => {
      const l = notesLocales.get(id), r = notesLignes.get(id), mort = mortsN.get(id);
      const lecture = l ? l.lecture : r.lecture_id;
      const tR = r ? ms(r.modifie) : -1;
      if (!vivants.has(lecture)) {
        // Lecture supprimée : ses notes le sont aussi. Lecture inconnue : on attend le prochain passage.
        if (!mortsL.has(lecture)) return;
        const t = Math.max(mortsL.get(lecture), tR);
        mortsN.set(id, t);
        if (r && !r.supprime) envois.notes.push(versNote(r, lecture, true, t));
        return;
      }
      let n = l?.n;
      let tL = n ? tNote(n) : mort ?? -1;
      // Lecture modifiée après sa suppression ailleurs : ses notes reviennent avec elle.
      if (n && r?.supprime && ranimes.has(lecture) && tR >= ranimes.get(lecture) && tL <= tR) {
        tL = tR + 1;
        n = { ...n, modifie: iso(tL) };
      }
      if (n && (tL > tR || (tL === tR && !r.supprime))) {
        journaux.get(lecture).push(n);
        mortsN.delete(id);
        if (tL > tR) envois.notes.push(versNote(n, lecture, false, tL));
      } else if (!n && mort !== undefined && tL >= tR) {
        if (!r.supprime) envois.notes.push(versNote(r, lecture, true, tL));
      } else if (r.supprime) {
        mortsN.set(id, tR);
      } else {
        mortsN.delete(id);
        const date = iso(ms(r.date));
        journaux.get(lecture).push({ id, texte: r.texte, page: r.page, date, modifie: tR === ms(date) ? '' : iso(tR) });
      }
    });

    const livres = [...vivants.values()].map((b) => ({
      ...b, journal: journaux.get(b.id).sort((x, y) => ms(y.date) - ms(x.date) || (x.id < y.id ? -1 : 1))
    }));
    return { livres, morts: { livres: Object.fromEntries(mortsL), notes: Object.fromEntries(mortsN) }, envois };
  }

  class Erreur extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }

  /* outils = { lire(): etat, ecrire(etat): bool, surEtat({code, message, quand, email}) } */
  function creer(outils, adresse = ADRESSE) {
    let quand = null, minuterie = null, enCours = false, encore = false;

    function session() {
      try { return JSON.parse(localStorage.getItem(CLE_SESSION)); } catch { return null; }
    }
    // Une page ouverte ne doit jamais changer de carnet en cours de synchronisation.
    const initial = session()?.id;
    const memeCompte = () => initial === session()?.id;
    function garderSession(d) {
      localStorage.setItem(CLE_SESSION, JSON.stringify({
        acces: d.access_token, renouveler: d.refresh_token, fin: Date.now() + d.expires_in * 1000, id: d.user.id, email: d.user.email
      }));
    }
    const oublierSession = () => localStorage.removeItem(CLE_SESSION);
    const etat = (code, message = '') => outils.surEtat({ code, message, quand, email: session()?.email || '' });

    async function appel(chemin, { corps, entetes = {}, methode = corps ? 'POST' : 'GET' } = {}) {
      let r;
      try {
        r = await fetch(adresse + chemin, {
          method: methode, cache: 'no-store', signal: AbortSignal.timeout(20000),
          headers: { apikey: CLE_PUBLIQUE, 'Content-Type': 'application/json', ...entetes },
          body: corps ? JSON.stringify(corps) : undefined
        });
      } catch {
        throw navigator.onLine === false
          ? new Erreur('hors-ligne', 'Pas de connexion Internet. Tes ajouts partiront au retour du réseau.')
          : new Erreur('injoignable', 'La base ne répond pas. Tes lectures restent sur cet appareil. Si cela dure, ouvre Supabase : ton projet est peut-être en pause.');
      }
      if (r.ok) {
        // Un envoi réussi peut répondre 200, 201 ou 204 avec un contenu vide.
        const texte = await r.text().catch(() => { throw new Erreur('injoignable', 'La réponse de la base a été interrompue. Nouvel essai bientôt.'); });
        return texte ? JSON.parse(texte) : null;
      }
      const d = await r.json().catch(() => ({}));
      if (chemin.startsWith('/rest/') && (r.status === 404 || d.code === 'PGRST205')) throw new Erreur('base', 'La base n’est pas encore préparée : le texte SQL doit être lancé dans Supabase.');
      if (r.status >= 500) throw new Erreur('injoignable', 'La base ne répond pas. Tes lectures restent sur cet appareil. Si cela dure, ouvre Supabase : ton projet est peut-être en pause.');
      throw new Erreur(r.status, d.error_code || d.message || d.msg || `Erreur ${r.status}`);
    }

    async function jeton(forcer) {
      const s = session();
      if (!s) throw new Erreur('deconnecte', '');
      if (!forcer && s.fin - Date.now() > 60000) return s;
      try {
        const d = await appel('/auth/v1/token?grant_type=refresh_token', { corps: { refresh_token: s.renouveler } });
        if (session()?.renouveler !== s.renouveler || d.user.id !== s.id) throw new Erreur('session','Recharge cette page.');
        garderSession(d);
      } catch (e) {
        if ([400, 401, 403].includes(e.code)) {
          if (session()?.renouveler !== s.renouveler) throw new Erreur('session','Recharge cette page.');
          oublierSession();
          throw new Erreur('expire', 'Ta connexion a expiré. Reconnecte-toi pour reprendre la synchronisation.');
        }
        throw e;
      }
      return session();
    }

    async function base(chemin, options = {}) {
      const essai = (s) => appel('/rest/v1/' + chemin, { ...options, entetes: { ...options.entetes, Authorization: 'Bearer ' + s.acces } });
      try { return await essai(await jeton(false)); }
      catch (e) { if (e.code !== 401) throw e; }
      return essai(await jeton(true));
    }

    async function tout(table) {
      const lignes = [];
      for (;;) {
        const lot = await base(`${table}?select=*&order=id&limit=1000&offset=${lignes.length}`);
        lignes.push(...lot);
        if (lot.length < 1000) return lignes;
      }
    }

    async function envoyer(table, lignes, id) {
      for (let i = 0; i < lignes.length; i += 200) {
        await base(`${table}?on_conflict=user_id,id`, {
          corps: lignes.slice(i, i + 200).map((l) => ({ user_id: id, ...l })),
          entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' }
        });
      }
    }

    async function passage() {
      const s = await jeton(false);
      // Les notes d'abord : ainsi leur lecture est toujours dans la seconde réponse.
      const notes = await tout('notes');
      const lectures = await tout('lectures');
      if (!memeCompte() || session()?.id !== s.id) return;
      const f = fusionner(outils.lire(), { lectures, notes });
      if (!outils.ecrire(f)) throw new Erreur('memoire', 'Le navigateur refuse d’enregistrer : mémoire pleine ou navigation privée.');
      await envoyer('lectures', f.envois.lectures, s.id);
      await envoyer('notes', f.envois.notes, s.id);
      quand = new Date();
    }

    async function synchroniser() {
      if (!outils.lire || !memeCompte()) return; // page d'autorisation : pas de carnet à synchroniser
      clearTimeout(minuterie);
      if (!session()) { etat('deconnecte'); return; }
      if (enCours) { encore = true; return; }
      enCours = true;
      etat('en-cours');
      try {
        // Un seul onglet à la fois.
        await (navigator.locks ? navigator.locks.request('mes-lectures-sync', passage) : passage());
        etat(session() ? 'a-jour' : 'deconnecte');
      } catch (e) {
        if (!(e instanceof Erreur)) console.error(e);
        etat(e.code === 'deconnecte' || e.code === 'expire' ? 'deconnecte' : 'erreur', e instanceof Erreur ? (typeof e.code === 'number' ? `La base a refusé la synchronisation (${e.message}).` : e.message) : 'La synchronisation a échoué. Tes lectures restent sur cet appareil.');
      } finally {
        enCours = false;
        if (encore) { encore = false; bientot(); }
      }
    }
    function bientot() {
      if (!session()) return;
      clearTimeout(minuterie);
      minuterie = setTimeout(synchroniser, 1200);
    }

    async function connecter(email, motDePasse, accepterAutreCompte) {
      let d;
      try { d = await appel('/auth/v1/token?grant_type=password', { corps: { email, password: motDePasse } }); }
      catch (e) {
        if (e.message === 'email_not_confirmed') throw new Error('Ce compte n’est pas encore confirmé dans Supabase.');
        if (e.message === 'invalid_credentials' || e.code === 400) throw new Error('Adresse e-mail ou mot de passe incorrect.');
        if (e.code === 429) throw new Error('Trop d’essais. Attends quelques minutes avant de recommencer.');
        throw new Error(typeof e.code === 'number' ? `Connexion refusée (${e.message}).` : e.message);
      }
      if (!localStorage.getItem('mes-lectures.proprietaire-local') && localStorage.getItem('mes-lectures.livres')) {
        localStorage.setItem('mes-lectures.proprietaire-local', localStorage.getItem(CLE_COMPTE) || 'local');
      }
      const ancien = session()?.id;
      if (ancien && ancien !== d.user.id && !await accepterAutreCompte()) return false;
      garderSession(d);
      localStorage.setItem(CLE_COMPTE, d.user.id);
      return true;
    }

    async function deconnecter() {
      const s = session();
      oublierSession();
      quand = null;
      etat('deconnecte');
      if (s) await appel('/auth/v1/logout?scope=local', { methode: 'POST', entetes: { Authorization: 'Bearer ' + s.acces } }).catch(() => {});
    }

    // Écran d'autorisation d'une IA (autoriser.html)
    async function autorisation(id, action) {
      const s = await jeton(false);
      const chemin = '/auth/v1/oauth/authorizations/' + encodeURIComponent(id);
      const entetes = { Authorization: 'Bearer ' + s.acces };
      return action ? appel(chemin + '/consent', { corps: { action }, entetes }) : appel(chemin, { entetes });
    }

    const activer = corps => appel('/functions/v1/cercle', { corps });
    if (!outils.lire) return { connecter, activer, autorisation, connecte: () => !!session(), compte: () => session()?.email };
    window.addEventListener('online', synchroniser);
    window.addEventListener('storage', (e) => { if (e.key === CLE_SESSION && !session()) etat('deconnecte'); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) synchroniser(); });
    setInterval(() => { if (!document.hidden) synchroniser(); }, 120000);
    async function rpc(nom, corps = {}) {
      const s = await jeton(false);
      return appel('/rest/v1/rpc/' + nom, { corps, entetes: { Authorization: 'Bearer ' + s.acces } });
    }
    async function acces(client) {
      const s = await jeton(false);
      const query = client ? '?client_id=' + encodeURIComponent(client) : '';
      return appel('/auth/v1/user/oauth/grants' + query, {
        methode: client ? 'DELETE' : 'GET', entetes: { Authorization: 'Bearer ' + s.acces }
      });
    }
    return { synchroniser, bientot, connecter, deconnecter, rpc, acces };
  }

  racine.Sync = { fusionner, creer };
  if (typeof module !== 'undefined') module.exports = racine.Sync;
})(typeof window !== 'undefined' ? window : globalThis);
