# Ex Libris

Un carnet de lecture en français : titre, auteur, date de fin, note sur 5, commentaire et citations.

## Où sont mes données ?

Une copie complète reste **dans le navigateur de chaque appareil**, jamais dans ce dépôt GitHub. Une fois connecté dans le menu **•••**, le carnet est aussi enregistré dans une **base privée Supabase**, qui le partage entre tes appareils. Sans connexion, le carnet reste utilisable et se met à jour au retour du réseau.

Si le projet Supabase est en pause, ouvre-le sur supabase.com et clique sur *Resume project*. Tes appareils gardent leur copie en attendant.

- **Sauvegarder** : menu **•••** → *Exporter une sauvegarde complète* (fichier `.json`).
- **Restaurer, ou passer sur un autre appareil** : menu **•••** → *Restaurer une sauvegarde*.
- **Ouvrir dans Excel** : menu **•••** → *Exporter un tableau pour Excel* (fichier `.csv`).

Ne dépose jamais tes sauvegardes dans ce dépôt : s'il est public, tout le monde pourrait les lire.

## Dicter une fiche avec Plaud

Dis par exemple :

> Titre : L'Étranger. Auteur : Albert Camus. Date de fin : 12 mars 2026. Note : 4 sur 5. Commentaire : un texte très fort. Citation : Aujourd'hui, maman est morte.

Exporte ou copie ensuite la transcription depuis Plaud, puis colle-la dans *Dictée Plaud*. Dicte un livre par enregistrement.

## Parler à son carnet

Une fois le connecteur *Ex Libris* ajouté dans Claude, on peut dire « Je commence Anna Karénine de Tolstoï », dicter une note ou poser une question sur ses lectures. L'IA peut lire, ajouter et corriger les informations bibliographiques ou les couvertures, jamais supprimer une fiche ni réécrire une note.

Après redéploiement de la fonction `ex-libris` et actualisation du connecteur MCP, les commandes `modifier_lecture` et `modifier_couverture` sont disponibles. La commande `commencer_lecture` accepte aussi une adresse HTTPS de couverture et un ISBN vérifié. L’ISBN est enregistré à la fin du champ édition, séparé par ` · `, comme le fait déjà le site. L’assistant doit vérifier la couverture de l’édition exacte avant de la renseigner, ou demander une précision si nécessaire. Le serveur ne télécharge pas les images et n’envoie pas les notes à un catalogue externe.

Les tests du guichet MCP requièrent Node.js 22.13 ou une version plus récente : `node --test tests/*.test.js`.

## Pour les assistants

Les consignes communes à Claude et à ChatGPT sont dans [AGENTS.md](AGENTS.md).

## Bibliothèque et cinéma

En cours regroupe les lectures sans date de fin. Bibliothèque conserve les lectures terminées par année et permet de les reprendre. Dans Cinéma, la date indique le jour de visionnage. Un film sans date reste dans la liste À voir. Le champ auteur contient alors le nom de la personne qui a réalisé le film.

Pour les livres sans visuel, la recherche automatique utilise le titre et l’auteur ou l’ISBN sur Open Library. Les films sont recherchés par titre sur Cinemeta. Les images sont chargées depuis leurs hébergeurs. Seuls les résultats exacts et uniques sont appliqués automatiquement, dans les limites des résultats retournés. La catégorie peut rester à classer. Pour corriger une image, ouvrir Modifier puis Couverture ou Affiche et choisir un résultat, ou saisir une adresse HTTPS. Les sauvegardes conservent les adresses des images. Leur affichage dépend du réseau et des fournisseurs.

Les anciens carnets sont repris. Pour une nouvelle installation synchronisée, appliquer le schéma avec les champs categorie, edition et image avant de publier le client.

## Onglets et dictées cinéma

Les onglets sont en bas. Le bouton + suit la collection active. L’import manuel des transcriptions de lecture est dans le menu •••. Les fichiers de la page principale portent le numéro de version du cache dans leur URL. À chaque livraison, augmenter ce numéro dans index.html et sw.js en même temps.

Pour une dictée de film, annoncer « Ex Libris, cinéma », le titre puis le commentaire. Préciser la réalisation ou l’année en cas d’homonymie. Le connecteur accepte Film et comprend aussi le préfixe [Cinéma AAAA] dans le titre pour les clients ayant gardé une ancienne définition des outils. Le préfixe est retiré avant enregistrement.

## Cercle privé

Sur l’installation personnelle, appliquer une seule fois la migration du cercle avant d’inviter le premier proche. Elle réserve les invitations à l’unique utilisateur existant. Déployer la fonction cercle avec les paramètres de supabase/config.toml. Adapter son origine autorisée si le site change d’hébergement. Garder les inscriptions publiques fermées.

Dans **••• → Inviter un proche**, créer un lien puis l’envoyer en privé à l’adresse saisie. Ce lien remplace une vérification par e-mail. Ne jamais le publier. Il expire après sept jours et ne sert qu’une fois. Pour annuler, ressaisir l’adresse et choisir Révoquer le lien. Une activation refusée après consommation du lien nécessite une nouvelle invitation. Révoquer le lien ne supprime aucun compte.

Chaque membre utilise son propre navigateur personnel. Les copies hors ligne restent dans le stockage local après déconnexion, séparées par compte mais non chiffrées. Ne pas partager le profil du navigateur. Les anciennes copies locales sans compte doivent être exportées puis restaurées explicitement. Les administrateurs techniques de la base ont accès aux données.

Dans **••• → Mes connexions**, copier l’adresse du serveur MCP pour configurer son assistant compatible OAuth. Vérifier le compte affiché à l’autorisation. La révocation coupe le renouvellement des accès, mais un jeton déjà émis peut rester valable jusqu’à son expiration. Les automatisations Plaud sont individuelles.

Pour dicter, ouvrir une fiche puis **Ajouter une note → Dicter une note**. Si la reconnaissance du navigateur est indisponible, utiliser la dictée du clavier. Relire puis enregistrer.

## Regards IA

Chaque livre ou film possède une rubrique distincte du journal personnel. Les assistants autorisés utilisent `ajouter_retour_ia` avec leur provenance (chatgpt ou claude), une référence de révision stable et une analyse structurée : contexte et date originale, réception critique, analyse, échanges attestés, réponses aux questions et sources publiques. Les notes personnelles ne sont jamais réécrites. Pour une œuvre en cours, éviter les révélations. Les recherches externes utilisent uniquement les informations publiques sur l’œuvre, jamais les notes privées.

Les regards sont conservés dans le journal technique avec un identifiant réservé `ref:retour-ia:`, sans migration ni changement des règles d’accès. Les nouvelles versions les affichent et les exportent séparément ; les anciennes les présentent parmi les notes datées. Redéployer la fonction `ex-libris` et actualiser la définition des outils dans ChatGPT et Claude. L’outil `lire_lecture` renvoie `notes` (personnelles) et `retours_ia` (analyses). L’enrichissement des fiches existantes est une opération distincte, effectuée par un assistant autorisé.

## Ma synthèse personnelle

Après la fin d'un livre ou le visionnage d'un film, l'assistant peut rédiger une synthèse fidèle à partir des notes personnelles et de l'ancien commentaire. Les opinions de l'IA restent dans Regards IA. Les notes d'origine restent intactes, la synthèse est modifiable dans le site et ses versions antérieures sont conservées. `lire_lecture` renvoie `revision_synthese` (empreinte des notes) et `syntheses_personnelles` ; transmettre cette révision à `ajouter_synthese_personnelle` pour enregistrer une seule synthèse par contenu source. En cas de changement, relire la fiche. Aucune migration nécessaire.
