window.Cercle = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cle = 'mes-lectures.session';
  function identite() {
    try { return JSON.parse(localStorage.getItem(cle))?.id || ''; }
    catch { return ''; }
  }
  function ouvrir() {
    window.addEventListener('hashchange', () => location.reload());
    const id = identite();
    const code = new URLSearchParams(location.hash.slice(1)).get('invitation');
    // La copie historique reste attachée au premier compte, même après déconnexion.
    const historique = 'mes-lectures.proprietaire-local';
    let ancien = localStorage.getItem(historique);
    const local = localStorage.getItem('mes-lectures.livres');
    if (!ancien) {
      ancien = localStorage.getItem('mes-lectures.compte') || id || (local ? 'local' : '');
      if (ancien) localStorage.setItem(historique, ancien);
    }
    const verifier = () => {
      if (identite() !== id) {
        document.body.hidden = true;
        location.reload();
      }
    };
    window.addEventListener('storage', verifier);
    window.addEventListener('pageshow', verifier);
    document.addEventListener('visibilitychange', verifier);
    const fichier = location.protocol === 'file:' && !localStorage.getItem('mes-lectures.compte');
    if (!code && (id || fichier || (ancien === 'local' && !localStorage.getItem('mes-lectures.compte')))) {
      $('accueil').remove();
      document.body.classList.remove('verrou');
      return { id, suffixe: id && id !== ancien ? '.' + id : '' };
    }
    if (location.protocol !== 'file:' && window.self !== window.top) {
      $('accueil').textContent = 'Ouvre Ex Libris directement dans ton navigateur.';
      $('accueil').hidden = false;
      return;
    }
    $('accueil').hidden = false;
    if (code) {
      $('retour').hidden = false;
      if (id) {
        $('entree').hidden = true;
        $('intro').textContent = 'Un carnet est déjà ouvert. Déconnecte-toi avant d’ouvrir cette invitation dans ce navigateur.';
        $('conditions').hidden = true;
        return;
      }
      $('titre-accueil').textContent = 'Ton premier carnet';
      $('intro').textContent = 'Utilise l’adresse qui a reçu cette invitation et choisis ton mot de passe.';
      $('libelle-secret').textContent = 'Mot de passe · 12 caractères minimum';
      $('secret').minLength = 12;
      $('secret').autocomplete = 'new-password';
      $('entrer').textContent = 'Créer mon compte';
      $('conditions').textContent = 'Ton carnet est privé. Une copie hors ligne reste dans ce navigateur. Utilise un appareil personnel.';
    }
    const sync = window.Sync.creer({ surEtat() {} });
    $('entree').onsubmit = async e => {
      e.preventDefault();
      const email = $('identifiant').value.trim(), password = $('secret').value;
      const erreur = $('erreur-entree');
      erreur.textContent = '';
      $('entrer').disabled = true;
      let activation = !!code;
      try {
        if (code) {
          if (new TextEncoder().encode(password).length > 72) throw new Error('Choisis un mot de passe plus court.');
          await sync.activer({ email, password, code });
          activation = false;
          history.replaceState(null, '', location.pathname + location.search);
        }
        if (await sync.connecter(email, password, async () => false)) location.reload();
        else verifier();
      } catch (err) {
        erreur.textContent = activation && err.code === 403 ? 'Invitation expirée, déjà utilisée ou adresse incorrecte.'
          : activation && err.code === 409 ? 'Création refusée. Demande un nouveau lien si tu n’as pas déjà un compte.'
          : activation ? err.message : code ? 'Compte créé. Reviens à la connexion avec ton mot de passe.' : err.message;
      } finally { $('entrer').disabled = false; }
    };
    return null;
  }

  function vider() {
    $('lien').value = $('invitation-etat').textContent = '';
    $('lien').hidden = $('copier-lien').hidden = true;
  }
  function reglages(sync) {
    $('destinataire').oninput = vider;
    $('donnees').addEventListener('close', () => { vider(); $('destinataire').value = ''; });
    $('inviter').onsubmit = async e => {
      e.preventDefault();
      vider();
      const annuler = e.submitter?.value === 'annuler';
      const adresse_mail = $('destinataire').value.trim();
      const etat = $('invitation-etat');
      const champs = [...$('inviter').querySelectorAll('button,input')];
      champs.forEach(el => el.disabled = true);
      try {
        const code = await sync.rpc('inviter_cercle', { adresse_mail, annuler });
        if (!$('donnees').open || $('destinataire').value.trim() !== adresse_mail) return;
        if (annuler) { etat.textContent = 'Aucun lien actif pour cette adresse.'; return; }
        const url = new URL('./', location.href);
        url.hash = 'invitation=' + code;
        $('lien').value = url.href;
        $('lien').hidden = $('copier-lien').hidden = false;
        etat.textContent = 'Lien prêt à envoyer. Il remplace tout lien précédent pour cette adresse.';
      } catch (err) {
        etat.textContent = err.message === 'Compte existant' ? 'Ce compte existe déjà.' : 'Opération impossible. Vérifie l’adresse et la connexion.';
      } finally { champs.forEach(el => el.disabled = false); }
    };
    for (const nom of ['lien','serveur']) {
      const bouton = $('copier-' + nom), titre = bouton.textContent;
      bouton.onclick = async () => {
        try {
          await navigator.clipboard.writeText($(nom).value);
          bouton.textContent = 'Copié';
          setTimeout(() => bouton.textContent = titre, 1800);
        } catch { $(nom).select(); bouton.textContent = 'Copie le texte sélectionné'; }
      };
    }
    $('connexions').ontoggle = () => { if ($('connexions').open) autorisations(sync); };
    dictaphone();
  }
  async function actualiser(sync) {
    if (!identite()) return;
    $('connexions').hidden = false;
    if ($('connexions').open) autorisations(sync);
    try { $('invitations').hidden = !await sync.rpc('hote_cercle'); }
    catch { $('invitations').hidden = true; }
  }
  async function autorisations(sync) {
    const zone = $('acces');
    zone.textContent = 'Chargement…';
    try {
      const liste = await sync.acces();
      zone.textContent = liste.length ? '' : 'Aucune application autorisée.';
      for (const { client } of liste) {
        const retirer = document.createElement('button');
        retirer.className = 'bouton';
        retirer.textContent = 'Retirer l’accès à ' + client.name;
        retirer.onclick = async () => {
          if (!confirm(retirer.textContent + ' ?')) return;
          retirer.disabled = true;
          try { await sync.acces(client.id); await autorisations(sync); }
          catch { zone.textContent = 'Révocation non confirmée. Rouvre Mes connexions.'; }
        };
        zone.append(retirer);
      }
    } catch { zone.textContent = 'Liste indisponible. Réessaie une fois en ligne.'; }
  }
  function dictaphone() {
    const Reconnaissance = window.SpeechRecognition || window.webkitSpeechRecognition;
    const bouton = $('dicter'), champ = $('f-commentaire'), info = $('voix');
    let aide = info.textContent;
    let active;
    if (!Reconnaissance) bouton.textContent = 'Utiliser le micro du clavier';
    else info.textContent = 'La reconnaissance vocale peut envoyer le son au service du navigateur. Relis avant d’enregistrer.';
    aide = info.textContent;
    bouton.onclick = () => {
      if (!Reconnaissance) { champ.focus(); return; }
      if (active) { active.stop(); return; }
      let r;
      try { r = new Reconnaissance(); } catch { champ.focus(); return; }
      r.lang = 'fr-FR';
      r.onresult = e => {
        if (active !== r || !$('fiche').open) return;
        const texte = Array.from(e.results).filter(x => x.isFinal).map(x => x[0].transcript).join(' ').trim();
        if (texte) champ.value += (champ.value ? ' ' : '') + texte;
      };
      r.onerror = () => { if (active === r) info.textContent = 'Dictée interrompue. ' + aide; };
      r.onend = () => {
        if (active !== r) return;
        active = null;
        bouton.textContent = 'Dicter une note';
        if (info.textContent === 'Je t’écoute…') info.textContent = aide;
      };
      try {
        active = r;
        r.start();
        bouton.textContent = 'Arrêter la dictée';
        info.textContent = 'Je t’écoute…';
      } catch { r.onend(); champ.focus(); }
    };
    $('fiche').addEventListener('close', () => {
      if (active) { const r = active; r.onend(); r.abort(); }
    });
  }
  return { ouvrir, reglages, actualiser };
})();
