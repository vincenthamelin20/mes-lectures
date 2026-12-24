# Consignes pour les assistants (Claude, ChatGPT/Codex)

Carnet de lecture personnel, en français, pour une personne qui débute avec GitHub.

- **Technique** : HTML, CSS et JavaScript simples, sans installation ni étape de construction. Le site doit aussi marcher en ouvrant `index.html` directement.
- **Fichiers** : `index.html` (page), `style.css` (apparence), `app.js` (livres, recherche, export), `plaud.js` (lecture des dictées), `sw.js` (hors connexion).
- **Données** : clé `mes-lectures.livres` du `localStorage`. Un livre = `id, titre, auteur, date (AAAA-MM-JJ), note (0 à 5 ou null), commentaire, citations[], modifie`. Ne jamais renommer la clé ni changer le format sans reprendre les données existantes.
- **Vie privée** : le dépôt peut être public. Ne jamais y mettre de livres, de sauvegarde, de transcription, de mot de passe ou de clé. Ne rien envoyer à un service extérieur sans accord explicite.
- **Affichage** : textes utilisateur insérés avec `textContent`, jamais `innerHTML`. Vérifier à 320 px de large, en clair et en sombre.
- **Vérification** : `node --test tests/*.test.js`.
- **Méthode** : une branche et une pull request par changement, expliquée en français courant. Ne jamais travailler à deux assistants sur la même branche.
