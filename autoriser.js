// Accord donné à une IA. Seules les adresses officielles de Claude et de ChatGPT sont acceptées.
(function () {
  'use strict';
  const HOTES = { 'claude.ai': 'Claude', 'claude.com': 'Claude', 'chatgpt.com': 'ChatGPT' };
  const $ = (id) => document.getElementById(id);
  const id = new URLSearchParams(location.search).get('authorization_id');
  const compte = window.Sync.creer({ surEtat() {} });
  const dire = (texte) => { $('message').textContent = texte; $('message').hidden = !texte; };
  const hote = (adresse) => {
    try { const u = new URL(adresse); return u.protocol === 'https:' ? u.host : ''; } catch { return ''; }
  };

  function partir(adresse) {
    if (!Object.hasOwn(HOTES, hote(adresse))) { dire('Adresse de retour inconnue. Par sécurité, rien n’a été envoyé.'); return; }
    dire('Retour vers ton IA…');
    location.replace(adresse);
  }
  function echec(e) {
    $('demande').hidden = true;
    if (e.code === 'expire' || e.code === 'deconnecte') { demanderConnexion(e.message); return; }
    dire(typeof e.code === 'number' ? 'Cette demande a expiré ou a déjà servi. Relance la connexion depuis ton IA.' : e.message || 'La vérification a échoué. Recharge la page.');
  }
  function demanderConnexion(texte = '') {
    dire(texte);
    $('connexion').hidden = false;
    $('email').focus();
  }

  async function montrer() {
    $('connexion').hidden = true;
    dire('Vérification de la demande…');
    try {
      const d = await compte.autorisation(id);
      if (d.redirect_url) { partir(d.redirect_url); return; }
      const h = hote(d.redirect_uri);
      if (!Object.hasOwn(HOTES, h)) {
        dire(`Demande bloquée : elle ne vient ni de Claude ni de ChatGPT (${h || 'adresse invalide'}). Ferme cette page.`);
        return;
      }
      $('titulaire').textContent = compte.compte();
      $('nom').textContent = HOTES[h];
      $('hote').textContent = h;
      dire('');
      $('demande').hidden = false;
    } catch (e) { echec(e); }
  }
  async function repondre(action) {
    if (compte.compte() !== $('titulaire').textContent) { location.reload(); return; }
    $('oui').disabled = $('non').disabled = true;
    try { partir((await compte.autorisation(id, action)).redirect_url); $('demande').hidden = true; }
    catch (e) { echec(e); }
    finally { $('oui').disabled = $('non').disabled = false; }
  }

  $('oui').onclick = () => repondre('approve');
  $('non').onclick = () => repondre('deny');
  $('connexion').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('erreur').textContent = '';
    $('valider').disabled = true;
    try {
      await compte.connecter($('email').value.trim(), $('mdp').value, async () => { throw new Error('Ce navigateur est relié à un autre compte Ex Libris.'); });
      $('mdp').value = '';
      await montrer();
    } catch (err) { $('erreur').textContent = err.message; }
    finally { $('valider').disabled = false; }
  });

  if (window.top !== window.self) dire('Ouvre cette page directement dans ton navigateur.');
  else if (!id) dire('Cette page s’ouvre depuis Claude ou ChatGPT, quand tu ajoutes le connecteur Ex Libris.');
  else if (compte.connecte()) montrer();
  else demanderConnexion();
})();
