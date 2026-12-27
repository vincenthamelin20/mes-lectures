# Consignes pour les assistants (Claude, ChatGPT/Codex)

Carnet de lecture personnel, en français, pour une personne qui débute avec GitHub.

- **Technique** : HTML, CSS et JavaScript simples, sans installation ni étape de construction. Le site doit aussi marcher en ouvrant `index.html` directement.
- **Fichiers** : `index.html` (page), `style.css` (apparence), `app.js` (livres, recherche, export), `plaud.js` (lecture des dictées), `sync.js` (connexion et synchronisation), `supabase/schema.sql` (base privée), `supabase/functions/ex-libris/index.ts` (guichet MCP pour les IA, à redéployer dans Supabase après chaque changement), `autoriser.html` et `autoriser.js` (accord donné à une IA), `sw.js` (hors connexion).
- **Données locales** : clé `mes-lectures.livres` du `localStorage`, copie complète et utilisable sans connexion. Une lecture = `id, support (Livre, Article ou Film), categorie, edition, image, titre, auteur, date (AAAA-MM-JJ, vide si en cours), note (0 à 5 ou null), commentaire (ancienne note sans date), journal[], citations[], modifie`. Une note du journal = `id, texte, page, date, modifie`. Ne jamais renommer la clé ni changer le format sans reprendre les données existantes.
- **Synchronisation** : pour chaque lecture et chaque note, la version au `modifie` le plus récent gagne. Toute modification doit donc avancer `modifie`, et toute suppression être inscrite dans `mes-lectures.supprimes`. Un nouveau champ doit être ajouté à `app.js` (`valider`), `sync.js` et `supabase/schema.sql`, sinon il se perd entre deux appareils.
- **Clés** : l'adresse et la clé `sb_publishable_` de Supabase sont publiques. Une clé `sb_secret_` ou un mot de passe ne doit jamais entrer dans ce dépôt. Garder les règles d'accès (RLS) sur chaque table.
- **Vie privée** : le dépôt peut être public. Ne jamais y mettre de livres, de sauvegarde, de transcription, de mot de passe ou de clé. Ne rien envoyer à un service extérieur sans accord explicite.
- **Affichage** : textes utilisateur insérés avec `textContent`, jamais `innerHTML`. Vérifier à 320 px de large, en clair et en sombre.
- **Vérification** : `node --test tests/*.test.js`.
- **Méthode** : une branche et une pull request par changement, expliquée en français courant. Ne jamais travailler à deux assistants sur la même branche.

- **Regards IA** : utiliser exclusivement `ajouter_retour_ia` pour les analyses, jamais `ajouter_note`. Le préfixe d’identifiant réservé `ref:retour-ia:<origine>:` distingue les retours du journal personnel sans changer le schéma. Les révisions sont append-only ; ne pas réécrire les notes privées. Ne faire des recherches publiques qu’à partir de l’identité de l’œuvre.

- **Synthèse personnelle** : après fin d’un livre/film, utiliser `ajouter_synthese_personnelle` avec `revision_synthese` retournée par `lire_lecture`. Reformuler fidèlement le journal personnel, sans compléter les opinions de la personne ni intégrer les regards IA. Le préfixe `ref:synthese-personnelle:` distingue la synthèse. Conserver les sources intactes et les révisions antérieures.
