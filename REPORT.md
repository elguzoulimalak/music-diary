# REPORT — Mini-projet TP4

Projet : **Music Diary**, un carnet de création musicale (le prototype s'appelait *Guitar Practice Cloud*).
La conception (fonctionnalités, interfaces, choix techniques et découpage) est
détaillée dans [`md/TP4_CONCEPTION.md`](md/TP4_CONCEPTION.md).

## Étape 1 : visibilité public/privé et recherche

### Travail effectué

**Backend (`backend/`)**
- `models/Track.js` : nouveau champ `visibility` (`private` par défaut, `enum`) et index `{ visibility, createdAt }`. `toPublic()` renvoie la visibilité.
- `src/tracks/query.js` (nouveau) : fonctions pures de validation et de construction des filtres (`parseVisibility`, `parseSearch`, `escapeRegex`, `myTracksFilter`, `publicTracksFilter`, `readableTrackFilter`, `parsePagination`).
- `app.js` :
  - `GET /api/tracks` accepte `q`, une recherche par titre ;
  - nouvelle route `GET /api/tracks/public` : pistes publiques paginées, les plus récentes d'abord, avec `ownerName` ;
  - nouvelle route `PATCH /api/tracks/:id` : changement de visibilité, réservé au propriétaire ;
  - `POST /api/tracks` accepte un champ `visibility` et supprime le fichier reçu si la valeur est invalide ;
  - `GET /api/tracks/:id/audio` autorise désormais aussi la lecture des pistes publiques.
- `API_CONTRACT.md` mis à jour avec les nouvelles routes : paramètres, réponses et erreurs.

**Frontend (`frontend-starter/`)**
- `Track` : champs `visibility`, `ownerId` et `ownerName`.
- `TrackService` : `list(page, limit, q)`, `listPublic(...)`, `setVisibility(id, v)`, et `upload(..., visibility)`.
- Page **Backing tracks** : choix de la visibilité à l'import, badge « Privée / Publique », bouton « Rendre publique / privée », recherche dans mes pistes.
- Nouvelle page **Découvrir** (`/discover`, protégée par `authGuard`) : « Récemment ajoutées », recherche, pagination, lecture, mention « (vous) » sur ses propres pistes.

### Choix techniques

- **Privé par défaut** : rien n'est publié sans action explicite de l'utilisateur. Les anciennes pistes sans champ restent privées.
- **Regex échappée plutôt qu'index `$text`** : elle permet la recherche par préfixe (« blu » trouve « blues ») et l'échappement empêche l'injection d'expressions régulières. La longueur est limitée à 100 caractères.
- **Contrôle d'accès dans la requête MongoDB** : une piste privée d'un autre utilisateur renvoie `404`, ce qui ne révèle pas son existence.
- **Tests sans MongoDB** : la logique est extraite en fonctions pures, et les routes sont testées avec des doublures Mongoose (`node:test` `mock.method`).

### Résultats des tests

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `cd backend && npm test` | **16 / 16** tests réussis (2 existants + 14 nouveaux) |
| Frontend | `cd frontend-starter && npm test` | **30 / 30** tests réussis (9 fichiers ; 11 nouveaux tests) |
| Frontend | `npm run build` | build OK |

Les nouveaux tests backend couvrent la validation de la visibilité et de la recherche, l'échappement des regex, les filtres d'accès, la valeur par défaut du schéma, le `401` sans JWT, le `400` pour une visibilité ou une recherche invalide, le `404` pour une piste d'un autre utilisateur ou un identifiant mal formé, et le fait que `storedName` n'est jamais exposé.

Les nouveaux tests frontend couvrent les paramètres HTTP du service (`q` n'est envoyé que s'il n'est pas vide, `PATCH`, le multipart avec `visibility`), le basculement de visibilité (succès et erreur), la recherche qui revient à la page 1, la page Découvrir (liste, recherche vide, « (vous) », piste devenue privée, erreur serveur).

### Reste à vérifier manuellement

Avec MongoDB Atlas : créer deux comptes, rendre une piste publique avec le premier, puis la retrouver et l'écouter depuis Découvrir avec le second. Ensuite, la rendre privée et vérifier que la lecture renvoie `404`. Ces vérifications se font dans l'onglet Network.

Vérification manuelle faite par l'équipe : inscription, upload public/privé, Découvrir, recherche, et lecture audio par un autre compte. Tout fonctionne.

## Étape 2 : amis et partage révocable

### Travail effectué

**Backend (`backend/`)**
- `models/Friendship.js` (nouveau) : `{ requester, recipient, status: pending | accepted }`, avec un index unique sur la paire.
- `models/Track.js` : nouveau champ `sharedWith` (amis destinataires, index). `toPublic()` le renvoie au propriétaire.
- `src/friends/logic.js` (nouveau) : fonctions pures `friendshipBetweenFilter`, `friendshipsOfFilter`, `splitFriendships`, `publicUser`, `parseEmail`.
- `src/friends/routes.js` (nouveau), routes amis :
  - `GET /api/friends` ;
  - `POST /api/friends/requests` (invitation par email ; une invitation croisée est acceptée automatiquement) ;
  - `POST /api/friends/requests/:id/accept` ;
  - `DELETE /api/friends/requests/:id` (refuser ou annuler) ;
  - `DELETE /api/friends/:userId` (retirer un ami et arrêter tous les partages entre les deux).
- `app.js`, routes de partage :
  - `PUT /api/tracks/:id/shares/:userId` (ami accepté uniquement, sinon `403`) ;
  - `DELETE /api/tracks/:id/shares/:userId` (arrêter le partage) ;
  - `GET /api/tracks/shared` (pistes partagées avec moi).
  - Les listes publique et partagée utilisent le même handler (`othersTracksHandler`).
  - L'accès audio inclut désormais `{ sharedWith: moi }`.
- `API_CONTRACT.md` documente les 8 nouvelles routes : méthode, authentification, corps, réponses et erreurs.

**Frontend (`frontend-starter/`)**
- `FriendService` et modèles `Friend`, `FriendRequest`, `FriendsOverview`.
- `TrackService` : `listShared`, `share`, `unshare`.
- Nouvelle page **Amis** (`/friends`) : formulaire d'invitation validé, invitations reçues (Accepter / Refuser), invitations envoyées (Annuler), liste des amis (Retirer, avec confirmation).
- **Backing tracks** : bouton « Partager (n) » sur chaque piste. Il ouvre un panneau avec une case à cocher par ami. Décocher arrête le partage.
- **Découvrir** : onglets « Publiques » et « Partagées avec moi ».
- `README.md` : il faut lancer le front avec `npm start`, sinon le proxy n'est pas chargé et `/api` renvoie `404`.

### Choix techniques

- **Une collection `Friendship`** plutôt qu'un tableau d'amis dans `User`. La relation existe une seule fois, et le statut `pending` / `accepted` couvre invitations et amitiés. Refuser, annuler ou retirer supprime simplement le document.
- **`sharedWith` sur `Track`** plutôt qu'une collection `Share`. Les requêtes restent simples (`{ sharedWith: moi }`), `$addToSet` évite les doublons et `$pull` arrête un partage en une opération.
- **Partage réservé aux amis acceptés** : le backend vérifie l'amitié avant d'écrire, et répond `403` sinon.
- **Retirer un ami arrête tous les partages, dans les deux sens.** Sinon, un ancien ami garderait l'accès à des pistes privées.
- **Confidentialité** : `sharedWith` n'est renvoyé qu'au propriétaire. Les listes publique et partagée ne révèlent pas avec qui d'autre une piste est partagée.
- **Invitation croisée** : si B invite A alors que A avait déjà invité B, l'invitation de A est acceptée, au lieu de créer une deuxième invitation inverse.

### Résultats des tests

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `cd backend && npm test` | **39 / 39** réussis (23 nouveaux dans `test/tp4-friends.test.js`) |
| Frontend | `cd frontend-starter && npm test` | **44 / 44** réussis (11 fichiers ; 14 nouveaux) |
| Frontend | `npm run build` | build OK, sans avertissement |

Côté backend, les nouveaux tests couvrent :
- la validation des emails ;
- le rangement amis / invitations reçues / invitations envoyées ;
- l'invitation : `400` pour un email invalide ou soi-même, `404` pour un inconnu, `409` si déjà amis ou déjà invité, l'invitation croisée acceptée ;
- l'acceptation réservée au destinataire ;
- le refus ou l'annulation ;
- le retrait d'un ami, qui arrête les partages dans les deux sens ;
- le partage refusé à un non-ami (`403`) ;
- `$addToSet` et `$pull` ;
- la liste « partagées avec moi », qui ne contient pas `sharedWith`.

Côté frontend, les nouveaux tests couvrent :
- les routes du `FriendService` ;
- la page Amis : affichage, email invalide, invitation, erreur `404`, acceptation, retrait seulement après confirmation ;
- le panneau de partage : chargement unique des amis, partage puis arrêt, erreur `403` ;
- l'onglet « Partagées avec moi ».

### À vérifier manuellement (MongoDB Atlas)

1. Avec deux comptes A et B, A invite B, puis B accepte depuis « Amis ».
2. A partage une piste privée avec B. B la voit dans Découvrir, onglet « Partagées avec moi », et peut l'écouter.
3. A décoche B. B ne voit plus la piste, et la lecture renvoie `404`.
4. A partage de nouveau, puis retire B de ses amis. Le partage disparaît aussi.

Vérification manuelle faite par l'équipe sur MongoDB Atlas : invitation, acceptation, partage, lecture et révocation. Tout fonctionne.

## Étape 3 : fil d'activité des amis

### Travail effectué

**Backend (`backend/`)**
- `models/Activity.js` (nouveau) : journal `{ actor, type: track_published | track_shared, track, target, createdAt }`, avec un index `{ actor, createdAt }`.
- `src/activity/record.js` : `recordActivity()` enregistre un événement en « best effort ». Une erreur est journalisée sans faire échouer l'upload ou le partage.
- Les événements sont enregistrés à trois moments :
  - upload d'une piste publique ;
  - passage d'une piste en public (`PATCH`) ;
  - partage avec un ami (`PUT .../shares/:userId`).
- `src/activity/logic.js` : fonctions pures `parseFeedLimit`, `friendIdsOf`, `feedFilter`, `isStillVisible` et `buildFeed`.
- `src/activity/routes.js` : `GET /api/activity?limit=`. La route récupère les amis acceptés, lit leurs événements (publications, et partages faits avec moi), puis filtre ceux qui ne sont plus valables, supprime les doublons et applique la limite.
- `API_CONTRACT.md` et `README.md` sont mis à jour.

**Frontend (`frontend-starter/`)**
- Modèle `ActivityItem` et `FriendService.activity(limit)`.
- **Découvrir** : un bloc « Activité de mes amis » à droite (en dessous sur mobile), avec un bouton Actualiser. On y lit « Alice vous a partagé « Riff funk » » ou « Bob a publié « Blues lent en E » », avec la date et un bouton de lecture. Si le fil est vide, un lien invite à ajouter des amis.

### Choix techniques

- **Un journal d'événements plutôt qu'un calcul à partir des pistes.** `Track` ne garde ni la date de passage en public ni la date d'un partage : `createdAt` est la date d'upload, et `updatedAt` change à chaque modification. Le journal garde la vraie date de chaque action.
- **Le journal n'est jamais modifié, le filtrage se fait à la lecture** (`isStillVisible`). Arrêter un partage, rendre une piste privée ou la supprimer fait disparaître l'événement du fil, sans code supplémentaire dans ces routes. Retirer un ami aussi, puisque le fil ne lit que les événements des amis actuels.
- **Confidentialité** : je ne vois que les partages faits **avec moi**, jamais ceux faits avec d'autres personnes. La réponse ne contient ni `sharedWith` ni la visibilité.
- **Doublons** : si une piste passe plusieurs fois en public, seul l'événement le plus récent est gardé.
- **Lecture de `limit × 3` événements** avant le filtrage, pour que le fil reste plein même si certains événements sont écartés. C'est un compromis simple. Sur un très gros volume, il faudrait paginer.
- **« Best effort » pour l'écriture** : l'action principale a déjà réussi, donc une panne du journal ne doit pas la faire échouer. Elle est journalisée côté serveur.

### Résultats des tests

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `cd backend && npm test` | **51 / 51** réussis (12 nouveaux dans `test/tp4-activity.test.js`) |
| Frontend | `cd frontend-starter && npm test` | **48 / 48** réussis (4 nouveaux) |
| Frontend | `npm run build` | build OK, sans avertissement |

Côté backend, les nouveaux tests couvrent :
- les bornes de `limit` ;
- le calcul des amis ;
- le filtre MongoDB ;
- `isStillVisible` : piste supprimée, redevenue privée, plus partagée, ou changée de propriétaire ;
- la suppression des doublons et la limite ;
- `recordActivity`, qui n'échoue pas si l'écriture échoue ;
- `GET /api/activity` : `401`, fil vide sans amis (sans lecture du journal), filtrage des événements invalides, pas de `sharedWith` dans la réponse ;
- l'enregistrement de `track_published` lors d'un `PATCH` public (et rien lors d'un `PATCH` privé) ;
- l'enregistrement de `track_shared` avec le destinataire.

Les tests des étapes 1 et 2 simulent maintenant `Activity.create`, ce qui évite toute écriture MongoDB pendant les tests.

Côté frontend, les nouveaux tests couvrent :
- `FriendService.activity()` ;
- l'affichage du fil ;
- la lecture d'une piste depuis le fil ;
- le fil vide (lien vers Amis) et l'erreur serveur.

### À vérifier manuellement (MongoDB Atlas)

1. A et B sont amis. A rend une piste publique : B voit « A a publié … » dans Découvrir.
2. A partage une piste privée avec B : B voit « A vous a partagé … » et peut l'écouter depuis le fil.
3. A arrête le partage ou rend la piste privée : après « Actualiser », l'événement disparaît chez B.

Note : les actions faites avant cette étape n'apparaissent pas dans le fil, car le journal commence avec cette version.

Vérification manuelle faite par l'équipe sur MongoDB Atlas : le fil d'activité fonctionne.

## Finition : recherche avancée

### Travail effectué

**Backend (`backend/`)**
- `src/tracks/query.js` :
  - tables `FORMATS` (format vers types MIME) et `SORTS` ;
  - fonctions pures `parseFormat`, `parseSort`, `parseTrackQuery` (valide `q`, `format`, `sort` et `owner` en une fois), `sortOptions` et `ownerNameFilter` ;
  - `myTracksFilter`, `publicTracksFilter` et `sharedWithMeFilter` acceptent un format.
- `app.js` : les trois listes (`/tracks`, `/tracks/public`, `/tracks/shared`) acceptent `format` et `sort`. Les listes publique et partagée acceptent aussi `owner`. Pour ce dernier, on cherche d'abord les utilisateurs dont le nom correspond, puis on filtre sur `ownerId: { $in: ... }`.
- `API_CONTRACT.md` et `README.md` sont mis à jour.

**Frontend (`frontend-starter/`)**
- Nouveau composant réutilisable **`app-track-filters`** : un bouton « Filtres avancés » avec le nombre de filtres actifs, et un panneau avec Format, Trier par, Propriétaire (en option) et Réinitialiser.
- Le composant est utilisé dans **Backing tracks** (sans propriétaire) et dans **Découvrir** (avec propriétaire). Les filtres sont gardés quand on change d'onglet.
- `TrackService.list`, `listPublic` et `listShared` acceptent un objet `TrackFilters`. Seuls les paramètres utiles sont envoyés : pas de `format` vide, ni de `sort=recent`.

### Choix techniques

- **Un format correspond à une liste de types MIME** (`$in`), car un même format peut arriver avec plusieurs types (`audio/wav` et `audio/x-wav`, par exemple).
- **Liste blanche pour le tri** : seules les clés de `SORTS` sont acceptées, donc l'utilisateur ne peut jamais trier sur un champ arbitraire. `Object.hasOwn` évite que `toString` ou `constructor` passent pour des valeurs valides.
- **Collation française seulement pour le tri par titre** : « école » et « Ecole » sont rangés ensemble. Les autres tris n'en ont pas, ce qui laisse MongoDB utiliser les index existants.
- **Recherche par propriétaire en deux temps** (utilisateurs, puis pistes) plutôt qu'un `$lookup` : c'est plus simple, et chaque requête peut utiliser son index. Le nombre de propriétaires est limité à 100 par recherche.
- **Un composant de filtres partagé**, pour ne pas dupliquer le formulaire entre deux pages. Il n'émet que si les filtres changent vraiment.

### Résultats des tests

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `cd backend && npm test` | **63 / 63** réussis (12 nouveaux dans `test/tp4-advanced-search.test.js`) |
| Frontend | `cd frontend-starter && npm test` | **57 / 57** réussis (12 fichiers ; 9 nouveaux) |
| Frontend | `npm run build` | build OK, sans avertissement |

Côté backend, les nouveaux tests couvrent :
- la validation de `format` et `sort`, y compris `toString` et un tableau ;
- les messages d'erreur de `parseTrackQuery` ;
- le filtre `$in` sur les types MIME ;
- la collation, utilisée seulement pour le tri par titre ;
- l'échappement de `owner` ;
- les routes : format avec tri par titre, ordre par défaut, `400` sans lecture de la base, filtre par propriétaire, page vide sans propriétaire correspondant, combinaison partage + format + taille.

Côté frontend, les nouveaux tests couvrent :
- les paramètres envoyés par le service ;
- le composant de filtres : ouverture, émission, pas de doublon, champ propriétaire, réinitialisation ;
- la page Découvrir : retour à la page 1, message « aucun résultat », filtres gardés en changeant d'onglet ;
- la page Backing tracks : recherche et filtres combinés, pas de champ propriétaire.

### À vérifier manuellement (MongoDB Atlas)

Dans Découvrir, ouvrir « Filtres avancés », choisir un format, trier par titre et saisir une partie du nom d'un ami. Vérifier dans l'onglet Network que `GET /api/tracks/public?...&format=...&sort=title&owner=...` renvoie les bonnes pistes.

Vérification manuelle faite par l'équipe sur MongoDB Atlas : la recherche avancée fonctionne.

## Appli orientée musique : fiche musicale des pistes

Pour orienter le projet vers la musique, quatre idées ont été discutées avec l'assistant IA : la fiche musicale, un lecteur de pratique (boucle A-B, ralentissement, métronome), des playlists et un journal de pratique. L'équipe a choisi de commencer par la **fiche musicale**, car c'est la base des autres idées.

### Travail effectué

**Backend (`backend/`)**
- `src/tracks/music.js` (nouveau), fonctions pures :
  - `parseKey` normalise la tonalité (`f# min` → `F#m`, `bb` → `Bb`, `C♯m` → `C#m`) ;
  - `keyEquivalents` gère l'enharmonie (`A#` ↔ `Bb`) ;
  - `parseBpm` accepte un entier de 30 à 300 ;
  - `parseChoice` valide le style et le niveau ;
  - `parseMusicFields` valide les champs du corps pour l'upload et le `PATCH` ;
  - `parseMusicQuery` construit les filtres ;
  - `musicOf` prépare les champs pour les réponses JSON.
- `models/Track.js` : nouveaux champs `key`, `bpm`, `genre` et `level`, `null` par défaut, avec validation Mongoose (`min`/`max`, `enum`).
- `POST /api/tracks` accepte la fiche musicale.
- `PATCH /api/tracks/:id` est généralisé : visibilité et/ou fiche musicale. Un champ absent n'est pas modifié, une valeur vide efface le champ.
- Les trois listes acceptent `key`, `genre`, `level`, `bpmMin` et `bpmMax`, et renvoient la fiche de chaque piste.

**Frontend (`frontend-starter/`)**
- `shared/models/music.model.ts` : types, listes (24 tonalités, styles, niveaux) et `musicTags()` pour l'affichage.
- Nouveau composant réutilisable **`app-music-fields`** : tonalité, tempo, style et niveau, avec validation du tempo. Il est utilisé dans le formulaire d'import et dans l'édition d'une piste.
- **Backing tracks** : la fiche s'affiche en étiquettes sur chaque carte (« Am · 92 BPM · Blues · Débutant »). Un bouton « Fiche » ouvre l'édition, qui enregistre avec `PATCH`.
- **Découvrir** : les étiquettes s'affichent aussi sur les pistes publiques et partagées.
- **Filtres avancés** : ajout de la tonalité, du style, du niveau et d'une plage de tempo. Le composant vérifie les bornes avant d'émettre les filtres.

### Choix techniques

- **Tous les champs sont facultatifs** : les pistes existantes restent valides sans migration, avec la valeur `null`.
- **La tonalité est normalisée à l'écriture, et l'enharmonie est gérée à la lecture.** On stocke ce que le musicien a choisi (`Bb`), et une recherche `A#` le trouve quand même grâce à `$in: ["A#", "Bb"]`.
- **Le formulaire propose une liste de 24 tonalités** avec l'orthographe usuelle à la guitare (Bb plutôt que A#). L'API accepte aussi une saisie libre, normalisée côté serveur.
- **Un `PATCH` partiel** remplace la route dédiée à la visibilité, sans casser le contrat : `{ visibility }` seul fonctionne toujours. Un corps vide est refusé (`400`) pour éviter une écriture inutile.
- **Le style et le niveau viennent de listes fermées** (`enum`), contrôlées par l'API et par Mongoose. Ainsi les filtres restent fiables : pas de « Blues », « blues » et « bluez » mélangés.

### Résultats des tests

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `cd backend && npm test` | **77 / 77** réussis (14 nouveaux dans `test/music.test.js`) |
| Frontend | `cd frontend-starter && npm test` | **70 / 70** réussis (14 fichiers ; 13 nouveaux) |
| Frontend | `npm run build` | build OK, sans avertissement |

Côté backend, les nouveaux tests couvrent :
- la normalisation et le refus des tonalités ;
- l'enharmonie ;
- les bornes du tempo ;
- la mise à jour partielle et l'effacement d'un champ ;
- les erreurs de style et de niveau ;
- le filtre combiné et les bornes inversées ;
- la validation du schéma ;
- le `PATCH` de la fiche seule, combiné avec la visibilité (activité seulement en public), et refusé s'il est vide ;
- la liste publique filtrée par tonalité, style et tempo ;
- l'upload avec une fiche valide, normalisée, et avec une fiche invalide (le fichier est supprimé).

Côté frontend, les nouveaux tests couvrent :
- `musicTags` et `keyLabel` ;
- le formulaire musical : conversion, validation du tempo, affichage ;
- les paramètres et le corps envoyés par le service ;
- les filtres musicaux : émission, compteur, erreurs de tempo ;
- les étiquettes et l'édition de la fiche dans Backing tracks : `PATCH`, et refus d'une fiche invalide ;
- les étiquettes et les filtres dans Découvrir.

### À vérifier manuellement (MongoDB Atlas)

1. Importer une piste avec la fiche « A mineur, 92 BPM, Blues, Débutant » : les étiquettes apparaissent sur la carte.
2. Cliquer sur « Fiche », passer à 100 BPM et enregistrer. Dans l'onglet Network, le `PATCH /api/tracks/:id` répond `200`.
3. Dans Découvrir, filtrer avec Style Blues et un tempo de 80 à 110 : la piste apparaît si elle est publique.

## Appli orientée musique : lecteur de pratique

La fiche musicale ne servait qu'à décrire et filtrer les pistes : rien ne changeait à l'écoute. Le **lecteur de pratique** lui donne un effet audible. Il remplace le simple `<audio>` dans Backing tracks et dans Découvrir, et le métronome se cale sur le BPM de la fiche.

### Travail effectué

**Frontend uniquement** (aucune modification du backend ni de l'API).

- `shared/practice/practice.utils.ts` (nouveau), fonctions pures :
  - bornes et préréglages de vitesse (50 % à 125 %) ;
  - `effectiveBpm` : tempo entendu = BPM de la fiche × vitesse (92 BPM à 75 % donne 69 BPM) ;
  - `setLoopPoint`, qui remet A et B dans l'ordre, et `isLoopReady` (boucle d'au moins 0,2 s) ;
  - `loopJumpTarget`, qui renvoie A quand la lecture atteint B, ou quand on se déplace avant A ;
  - `formatTime` et `percentOf` pour l'affichage.
- `shared/practice/metronome.ts` (nouveau) : métronome **Web Audio**.
  - Les clics sont des oscillateurs courts, avec un temps fort plus aigu (1600 Hz contre 1000 Hz).
  - La planification est anticipée (tick de 25 ms, 0,1 s d'avance) pour rester régulier même si le navigateur est occupé.
  - `countIn(bpm, 4, …)` joue le décompte 4-3-2-1 et se termine au moment du premier temps.
  - Il est fourni par le jeton `METRONOME_FACTORY`, que les tests remplacent par un faux métronome.
- Nouveau composant **`app-practice-player`** :
  - **Vitesse** : curseur et boutons 50 / 75 / 90 / 100 %. `playbackRate` est appliqué avec `preservesPitch = true`, donc la hauteur ne change pas.
  - **Boucle A-B** : boutons « A » et « B » pendant la lecture. La boucle s'active dès que B est posé. La zone est affichée sur une frise cliquable avec les repères A et B.
  - **Métronome** : il affiche « 92 BPM (fiche) × 75 % = 69 BPM » et suit la vitesse en direct. Sans BPM dans la fiche, un champ permet de saisir un tempo (100 par défaut). Quatre points indiquent le temps en cours.
  - **Lecture avec décompte** : le lecteur se met en pause et revient à A si la boucle est active. Il joue ensuite 4 clics, avec un grand chiffre affiché par-dessus le lecteur, puis lance la lecture.
  - Quand on change de piste, la boucle et la vitesse sont remises à zéro et le métronome s'arrête.
- **Backing tracks** et **Découvrir** utilisent ce lecteur, avec le BPM de la piste jouée. Découvrir gère maintenant aussi les fichiers illisibles.

### Choix techniques

- **`preservesPitch` plutôt qu'un traitement du signal** : le navigateur fait le time-stretching lui-même. Ralentir un solo à 75 % garde la même tonalité, ce qui est indispensable pour jouer dessus.
- **Une vérification de la boucle à chaque image** (`requestAnimationFrame`) pendant la lecture. L'événement `timeupdate` seul n'arrive que toutes les 250 ms environ, et le retour à A serait alors en retard d'un quart de seconde.
- **Un métronome Web Audio plutôt que `setInterval` + `<audio>`** : les clics sont planifiés sur l'horloge audio, donc ils restent réguliers.
- **Le tempo est calé sur la fiche, pas sur les temps du morceau** : le métronome a le bon tempo mais n'est pas aligné sur les temps de l'enregistrement (cela demanderait une détection de battements). Le décompte sert à se placer dans le tempo avant de jouer.
- **Pas de changement d'API** : tout se passe dans le navigateur sur le fichier déjà chargé.

### Résultats des tests

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `cd backend && npm test` | **77 / 77** réussis (aucun changement) |
| Frontend | `cd frontend-starter && npm test` | **88 / 88** réussis (17 fichiers ; 18 nouveaux) |
| Frontend | `npm run build` | build OK, sans avertissement |

Les nouveaux tests frontend couvrent :
- les utilitaires : bornes de vitesse, tempo effectif, ordre de A et B, saut de boucle, format du temps ;
- le métronome (faux `AudioContext` et horloge simulée) : clics planifiés, temps fort, changement de tempo, décompte 4-3-2-1, reprise d'un contexte suspendu ;
- le lecteur : vitesse appliquée avec `preservesPitch`, retour de B à A, métronome à BPM × vitesse, tempo saisi sans fiche, décompte puis lecture depuis A, remise à zéro au changement de piste, signaux de fin et d'erreur ;
- Backing tracks : le lecteur s'ouvre avec le BPM de la fiche.

Vérification dans Chromium (fichier WAV de 30 s, API simulée) :
- à 75 %, `playbackRate` vaut 0,75 et `preservesPitch` vaut `true` ;
- avec A = 0:08 et B = 0:14, la lecture placée à 13,8 s revient à 8,2 s ;
- après le décompte, la lecture reprend à A et l'overlay disparaît.

### À vérifier manuellement (navigateur)

1. Lire une piste qui a un BPM dans sa fiche, puis passer à 75 % : le morceau ralentit sans devenir plus grave.
2. Poser A puis B pendant la lecture : le passage se répète.
3. Activer le métronome : il affiche le tempo de la fiche × la vitesse, et le clic change quand on change la vitesse.
4. Cliquer sur « Lecture avec décompte » : on entend 4 clics, puis la lecture démarre au point A.

## Retrait de la fiche musicale

Après avoir testé le lecteur de pratique (vitesse à 75 %, métronome, boucle A-B), l'équipe a décidé de **retirer la fiche musicale** (tonalité, BPM, style, niveau).

**Pourquoi.** À l'usage, la fiche ne servait à rien :
- il fallait la remplir à la main pour chaque piste ;
- les filtres n'ont d'intérêt qu'avec beaucoup de pistes publiques bien renseignées, ce qui n'est pas le cas dans un projet de cette taille ;
- son seul effet audible était de régler le tempo du métronome, et un champ dans le lecteur suffit pour cela.

Garder ces champs alourdissait le formulaire d'import, les cartes, les filtres et l'API sans rien apporter. Le lecteur de pratique, lui, reste.

### Travail effectué

- **Backend** :
  - suppression de `src/tracks/music.js` et de ses tests ;
  - suppression des champs `key`, `bpm`, `genre` et `level` du modèle `Track` ;
  - `PATCH /api/tracks/:id` ne change plus que la visibilité, comme avant la fiche ;
  - les listes ne proposent plus les filtres musicaux.

  Les valeurs déjà enregistrées dans MongoDB ne sont plus lues ni renvoyées (le schéma les ignore). Aucune migration n'est nécessaire.
- **Frontend** :
  - suppression du composant `app-music-fields`, de `music.model.ts`, du bouton « Fiche », des étiquettes et des filtres tonalité, style, niveau et tempo ;
  - le **lecteur de pratique** n'a plus d'entrée `bpm`. Le tempo du métronome se saisit dans le lecteur (100 BPM par défaut) et suit toujours la vitesse : « 92 BPM × 75 % = 69 BPM ».
- Le titre « En cours » n'apparaît plus deux fois : seul le lecteur l'affiche.
- **Docs** : `API_CONTRACT.md` revient à `{visibility}` pour le `PATCH` et retire la section sur la fiche. Le README et la conception (étape 7) sont mis à jour.

La recherche avancée (format, tri, propriétaire), les amis, le partage et le fil d'activité ne changent pas.

### Résultats des tests

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `cd backend && npm test` | **63 / 63** réussis (les 14 tests de la fiche sont retirés) |
| Frontend | `cd frontend-starter && npm test` | **75 / 75** réussis (15 fichiers ; les 13 tests de la fiche sont retirés, et ceux du lecteur sont adaptés au tempo saisi) |
| Frontend | `npm run build` | build OK, sans avertissement |

### À vérifier manuellement

1. Le formulaire d'import ne contient plus que le titre, la visibilité et le fichier.
2. Lire une piste, taper 92 dans « Tempo de la piste », passer à 75 % et activer le métronome : il affiche 69 BPM.

## Retrait du métronome et du décompte

Après le retrait de la fiche musicale, l'équipe a aussi décidé de **retirer le métronome et la « Lecture avec décompte »** du lecteur de pratique.

**Pourquoi.** Le métronome n'avait de sens que calé sur le tempo du morceau. Sans la fiche :
- il fallait connaître et saisir le BPM de chaque piste ;
- il ne s'alignait de toute façon pas sur les temps de l'enregistrement (voir la limite plus haut).

L'équipe ne voyait pas son utilité et ne pouvait pas le justifier au rendu. Une backing track donne déjà le tempo : on n'a pas besoin d'un clic en plus. Le lecteur garde les deux fonctions dont l'usage est évident :
- la **vitesse** (de 50 % à 125 %, sans changer la hauteur), pour travailler un passage difficile lentement ;
- la **boucle A-B**, pour le répéter.

### Travail effectué

- Suppression de `shared/practice/metronome.ts` (métronome Web Audio, jeton `METRONOME_FACTORY`) et de ses tests.
- `practice.utils.ts` : suppression des fonctions de tempo (`effectiveBpm`, `beatSeconds`, `parseMetronomeBpm`) et des constantes associées.
- `app-practice-player` : suppression de la carte « Métronome », du champ « Tempo de la piste », du bouton « Lecture avec décompte », de l'overlay du décompte et des styles associés.
- README et conception (étape 8) mis à jour.

Aucun changement côté backend ni dans l'API.

### Résultats des tests

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `cd backend && npm test` | **63 / 63** réussis (aucun changement) |
| Frontend | `cd frontend-starter && npm test` | **66 / 66** réussis (14 fichiers ; 9 tests du métronome et du tempo retirés) |
| Frontend | `npm run build` | build OK, sans avertissement |

Vérification dans Chromium : à 75 %, `playbackRate` vaut 0,75 et `preservesPitch` vaut `true`. Avec A = 0:08 et B = 0:14, la lecture placée à 13,8 s revient à 8,1 s.

## Piano : créer son propre morceau

Jusqu'ici, on ne pouvait qu'importer des fichiers audio. La page **Piano** permet de **créer un morceau dans le site** : on joue, on enregistre, on réécoute, puis le morceau devient une piste de sa bibliothèque, comme un fichier importé.

### Comment ça marche (en 4 étapes)

1. **Jouer.** 17 touches, de Do à Mi de l'octave suivante, jouables :
   - à la souris ou au doigt ;
   - au clavier de l'ordinateur, sur deux rangées comme un piano : `Q S D F G H J K L M` pour les touches blanches, `Z E T Y U O P` pour les noires (clavier AZERTY).

   Le son est **synthétisé** avec la Web Audio API :
   - la fréquence de chaque note se calcule (La = 440 Hz, et chaque demi-ton multiplie par 2^(1/12)) ;
   - deux oscillateurs passent par une enveloppe de volume : attaque rapide puis le son s'éteint doucement, comme une corde frappée.
2. **Enregistrer.** Pendant l'enregistrement, on ne capte pas le son, on note seulement **quelle touche, quand elle est enfoncée et quand elle est relâchée**. Un enregistrement est donc une liste comme `[{ note: Do, début: 0,5 s, durée: 1 s }, …]`.
3. **Réécouter.** À l'arrêt, les mêmes notes sont rejouées dans un **`OfflineAudioContext`**, qui calcule le son plus vite que le temps réel. Les échantillons obtenus sont écrits dans un **fichier WAV** : un en-tête de 44 octets, puis les échantillons en 16 bits, en mono à 22 050 Hz. Un lecteur `<audio>` permet de l'écouter avant de décider.
4. **Sauvegarder.** Le WAV est envoyé avec la **route d'upload existante** (`POST /api/tracks`), avec un titre et une visibilité. Il apparaît ensuite dans Backing tracks, où il peut être lu, rendu public, partagé avec des amis ou supprimé comme les autres pistes.

### Travail effectué

- `shared/piano/piano.utils.ts` (nouveau), fonctions pures :
  - `PIANO_KEYS` et `keyForCode` : touches et correspondance avec le clavier ;
  - `noteFrequency` : fréquence de chaque note ;
  - `PerformanceRecorder` : enregistrement des appuis et relâchements ;
  - `recordingLength` : durée de l'enregistrement ;
  - `encodeWav` : écriture du fichier WAV.
- `shared/piano/piano-synth.ts` (nouveau) : `WebAudioPiano` joue les notes en direct (`press` et `release`) et fait le rendu hors ligne (`render`). Il est fourni par le jeton `PIANO_SOUND_FACTORY`, que les tests remplacent par un faux.
- Nouveau composant **`app-piano-page`**, sur la route `/piano`, protégée par `authGuard`, avec un lien « Piano » dans le menu :
  - un clavier visuel, avec la touche enfoncée mise en évidence ;
  - l'enregistrement, avec un chronomètre et le nombre de notes ;
  - la réécoute ;
  - le formulaire titre et visibilité ;
  - la progression de l'envoi, et un lien vers Backing tracks une fois le morceau ajouté.
- Le backend n'est pas modifié : `audio/wav` était déjà accepté par Multer, et l'API ne change pas.

### Choix techniques

- **Enregistrer des notes plutôt que le son** : c'est simple et léger, et le rendu final est propre, sans bruit ni latence. Il n'y a pas besoin de `MediaRecorder` ni d'autorisation micro.
- **Le WAV plutôt que le MP3 ou le WebM** : il est accepté par le backend et lisible par tous les navigateurs. L'encodage se résume à un en-tête de 44 octets, facile à expliquer et à tester. En mono à 22 050 Hz, une minute pèse environ 2,6 Mo. L'enregistrement est limité à **5 minutes** (environ 13 Mo), sous la limite d'upload de 25 Mo.
- **Les touches physiques** (`KeyboardEvent.code`) plutôt que les caractères : la même rangée du clavier joue les mêmes notes, en AZERTY comme en QWERTY. Les lettres affichées sont celles d'un clavier AZERTY.
- **Pas de note jouée par erreur** : la répétition automatique d'une touche maintenue est ignorée, et le clavier ne joue pas quand on tape dans un champ (le titre). Toutes les notes sont relâchées si la fenêtre perd le focus.

### Résultats des tests

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `cd backend && npm test` | **63 / 63** réussis (aucun changement) |
| Frontend | `cd frontend-starter && npm test` | **78 / 78** réussis (16 fichiers ; 12 nouveaux) |
| Frontend | `npm run build` | build OK, sans avertissement |

Les nouveaux tests couvrent :
- les touches, le clavier et la fréquence des notes ;
- l'enregistrement : début et durée des notes, répétition automatique ignorée, notes tenues à l'arrêt ;
- l'en-tête et les échantillons du WAV ;
- la page : jeu à la souris et au clavier, enregistrement puis réécoute, enregistrement vide refusé, envoi `POST /api/tracks` avec un fichier `audio/wav`, le titre et la visibilité, erreur du serveur, titre vide refusé, et son coupé en quittant la page.

Vérification dans Chromium, avec le vrai Web Audio :
- 5 notes jouées au clavier et à la souris ;
- le WAV produit dure 1,8 s, pèse 80 Ko et contient du son (pic à 17 754 sur 32 767) ;
- l'upload envoie bien un fichier `audio/wav` avec le titre saisi.

### À vérifier manuellement (MongoDB Atlas)

1. Aller dans Piano, cliquer sur « Enregistrer » et jouer quelques notes avec `Q S D F G`, puis cliquer sur « Arrêter » et réécouter.
2. Cliquer sur « Ajouter à mes pistes » : dans l'onglet Network, `POST /api/tracks` répond `201`. La piste apparaît dans Backing tracks et se lit.

## Music Diary : un carnet de création musicale

Le site devient **Music Diary**. On y garde une mélodie enregistrée sur son téléphone, on l'associe à un projet, puis on ajoute de nouvelles versions pour **entendre comment le morceau évolue**. Ce qui fait l'intérêt du projet, c'est l'**historique d'un morceau**.

### L'exemple « Nuit à Sophia »

1. Je crée le projet **Nuit à Sophia**, avec le statut « Idée » et le genre « Pop ».
2. J'ajoute un mémo vocal fredonné sur mon téléphone : c'est la **V1**, avec la note « Mélodie du refrain ».
3. Je joue la mélodie au **Piano** du site depuis le projet : l'enregistrement devient directement la **V2**. J'y note « Refaire le refrain avec une guitare ».
4. Je **partage la V2** avec une amie pour lui demander son avis. Elle seule peut l'écouter, et je peux retirer cet accès à tout moment.
5. J'ajoute une version avec des percussions : c'est la **V3**. Je passe le projet à « Terminé » et je **publie uniquement la V3**.
6. Dans Découvrir, les autres voient « Nuit à Sophia · V3 ». La V1 et la V2 restent dans mon carnet privé.

### Comment c'est construit (sans tout réécrire)

L'idée clé : **une version est une piste**. Le prototype savait déjà envoyer, lire, rendre publique, partager et supprimer une piste. Une version, c'est donc une piste qui a en plus :
- un projet (`projectId`) ;
- un numéro (`versionNumber`) ;
- une note (`note`).

Ainsi, tout ce qui existait marche aussi sur les versions, sans code en plus : la visibilité, le partage avec des amis, le fil d'activité et le contrôle d'accès à l'écoute.

**Backend**
- Nouveau modèle `Project` : propriétaire, titre, statut (`idea`, `in_progress` ou `done`) et genre facultatif.
- `Track` reçoit `projectId`, `versionNumber` et `note`. Ces champs sont vides par défaut, donc les anciennes pistes restent valides sans migration.
- `src/projects/logic.js` contient des fonctions pures :
  - validation du projet et de la note ;
  - `nextVersionNumber` (V1, puis le plus grand numéro + 1) ;
  - résumé d'un projet pour le carnet.
- `src/projects/routes.js` : liste (avec filtre de statut), création, détail avec l'historique, modification, suppression, et **ajout d'une version**. L'ajout réutilise le même Multer que l'upload d'une piste.
- **Contrôle d'accès** :
  - un projet n'est lu, modifié ou complété que par son propriétaire (`{ _id, ownerId }` dans chaque requête, `404` sinon) ;
  - l'écoute et le téléchargement d'une version passent par la route audio existante : propriétaire, version publique, ou version partagée avec moi.
- **Suppression d'un projet** : les versions ne sont pas effacées, elles redeviennent des fichiers simples. On ne perd jamais un enregistrement par erreur.
- **Découvrir** : les listes publiques et partagées renvoient le titre du projet et le numéro de version. La recherche trouve aussi les versions dont le **projet** correspond par son titre ou son genre (« pop » trouve la V3 de « Nuit à Sophia »).
- `PATCH /api/tracks/:id` accepte aussi la note.

**Frontend**
- **Mon carnet** (`/notebook`, nouvelle page d'accueil) :
  - formulaire « Nouveau projet » ;
  - filtres Tous, Idée, En cours et Terminé ;
  - cartes de projets (statut, genre, nombre de versions, date de la dernière) ;
  - « Dernières maquettes », à écouter directement.
- **Mon projet** (`/projects/:id`) :
  - statut modifiable ;
  - formulaire « Ajouter la V4 » (fichier, titre, note, visibilité) ou lien « enregistrer une maquette au piano » ;
  - **historique** sous forme de frise V1, V2, V3, avec date, note modifiable, Écouter, Télécharger (nommé « Nuit à Sophia - V2.wav »), Publier ou Rendre privée, Partager avec un ami et Supprimer.
- **Piano** : ouvert depuis un projet (`/piano?project=…`), l'enregistrement devient la version suivante de ce projet.
- **Découvrir** : les versions publiques s'affichent comme « Nuit à Sophia · V3 », et la recherche porte sur le titre, le projet ou le genre.
- Le site s'appelle Music Diary. Le menu propose Mon carnet, Découvrir, Piano, Mes fichiers (l'ancienne page Backing tracks), Amis et Profil.
- Correctif : ajout de `<base href="/">` dans `index.html`. Sans lui, recharger une page à deux niveaux comme `/projects/:id` cherchait `main.js` au mauvais endroit et affichait une page blanche.

### Choix techniques

- **Une version est une piste, et non une nouvelle collection** : on réutilise l'upload, la lecture, la visibilité, le partage et l'activité, déjà écrits et testés. Moins de code, donc moins de bugs, et chaque partie s'explique en une phrase.
- **Le numéro de version est calculé par le serveur** (plus grand numéro + 1), pas envoyé par le navigateur. Si une version est supprimée, les numéros ne sont pas réutilisés : on ne confond jamais deux maquettes.
- **Le projet reste privé** : seule une version peut être publiée. C'est exactement l'usage voulu : publier la V3 sans montrer les brouillons.
- **La note reste personnelle** : elle n'est jamais renvoyée dans Découvrir ni dans les pistes partagées.
- **Le téléchargement passe par la route audio protégée** : le navigateur reçoit le fichier avec le JWT, puis l'enregistre avec un nom clair. Un lien direct vers le fichier contournerait le contrôle d'accès.

### Résultats des tests

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `cd backend && npm test` | **77 / 77** réussis (14 nouveaux dans `test/music-diary.test.js`) |
| Frontend | `cd frontend-starter && npm test` | **97 / 97** réussis (19 fichiers ; 19 nouveaux) |
| Frontend | `npm run build` | build OK, sans avertissement |

Côté backend, les nouveaux tests couvrent :
- la validation du projet et de la note, et la numérotation des versions ;
- le résumé du carnet et la recherche élargie aux projets ;
- la liste filtrée par statut, la création, le détail (propriétaire seulement, `404` sinon), le changement de statut et la suppression (versions conservées) ;
- l'ajout de la V3 (privée par défaut, avec sa note) ;
- le refus d'un projet d'un autre utilisateur (le fichier reçu est supprimé), d'une note trop longue et d'une visibilité invalide ;
- la modification d'une note, et l'affichage « projet + version » dans Découvrir, sans la note.

Côté frontend, les nouveaux tests couvrent :
- le service des projets ;
- Mon carnet : cartes, dernières maquettes, filtre, création, carnet vide ;
- Mon projet : historique, ajout de la V3, fichier refusé, publication d'une seule version, note, statut, partage avec un ami, écoute, téléchargement, suppression ;
- le Piano dans un projet ;
- l'affichage « Nuit à Sophia · V3 » dans Découvrir.

Vérification dans Chromium (API simulée) : les captures du carnet, du projet (bureau et mobile) et de Découvrir sont jointes à la PR. Recharger `/projects/:id` affiche bien la page.

### À vérifier manuellement (MongoDB Atlas)

1. Créer le projet « Nuit à Sophia », puis ajouter un fichier en V1 avec une note.
2. Depuis le projet, cliquer sur « ajouter du piano », choisir « Rien (piano seul) », jouer quelques notes et cliquer sur « Ajouter au projet » : la V2 apparaît dans l'historique.
3. Ajouter une V3, la publier, puis vérifier avec le compte du binôme que seule la V3 apparaît dans Découvrir (« Nuit à Sophia · V3 »), et qu'une recherche « pop » la trouve.
4. Partager la V2 avec le binôme : elle apparaît dans « Partagées avec moi ». Arrêter le partage : elle disparaît.

## Mélange : enregistrer par-dessus une version

**Le but.** Avant, la V2 enregistrée au piano ne contenait que le piano : elle ne prolongeait pas la V1. Maintenant, le morceau grandit version après version. Pendant qu'on joue, la V1 passe en fond, et le fichier final contient la V1 et le piano ensemble. On peut ensuite recommencer sur la V2 pour obtenir une V3 encore plus riche.

### Comment ça marche

1. Dans un projet, on clique sur « ajouter du piano ».
2. La page Piano propose « Jouer par-dessus » : la dernière version est choisie par défaut. On peut choisir une autre version, ou « Rien (piano seul) ».
3. Au début de l'enregistrement, la version choisie démarre en même temps : on joue en l'écoutant.
4. À l'arrêt, le navigateur fabrique un seul fichier WAV qui contient la version de fond et les notes du piano.
5. Au moment d'« Ajouter au projet », le formulaire envoie aussi `baseVersionId`. L'historique affiche alors « V2 · V1 + piano ».

### Travail effectué

- **Backend**
  - nouveau champ `baseVersionId` sur `Track`, renvoyé dans les versions ;
  - `POST /api/projects/:id/versions` accepte `baseVersionId`. Le serveur vérifie que cette version existe, appartient au **même projet** et à l'**utilisateur connecté**. Sinon il répond `400` et supprime le fichier reçu.
- **Frontend**
  - `piano-synth.ts` : chargement de la version de fond (`decodeAudioData`), lecture pendant l'enregistrement, et ajout dans le rendu `OfflineAudioContext` à l'instant 0 ;
  - `piano-page` : choix de la version de fond, messages « chargement », « prête » et « illisible », titre proposé « V1 + piano » ;
  - `project-page` : libellé « V1 + piano » dans l'historique.
- La version de fond est téléchargée par la route protégée `GET /api/tracks/:id/audio`, comme le bouton « Écouter ».

### Choix techniques

- **Durée du fichier** : le mélange dure autant que le plus long des deux (`mixLength`). Si on joue 10 secondes sur une V1 de 30 secondes, on garde toute la V1.
- **Volume** : la version de fond est jouée à 80 % (`BACKING_GAIN`), pour que le piano reste audible et que le mélange ne sature pas.
- **Pourquoi mélanger dans le navigateur ?** Le serveur n'a besoin d'aucune bibliothèque audio. Il reçoit un fichier WAV, comme pour le piano seul.
- **Limite connue** : selon l'ordinateur, il peut rester un petit décalage (quelques dizaines de millisecondes) entre ce qu'on entend en direct et le fichier final, à cause de la latence de la carte son.

### Résultats des tests

- Backend : **79/79** (`npm test`), dont 2 nouveaux tests :
  - une version du même projet est acceptée et enregistrée comme base ;
  - une version d'un autre projet, ou un identifiant mal formé, est refusée (`400`), sans créer de version ni laisser de fichier sur le disque.
- Frontend : **102/102** (`npx ng test --watch=false`), avec de nouveaux tests :
  - `mixLength` garde la durée la plus longue ;
  - Piano dans un projet vide : piano seul, sans `baseVersionId` ;
  - Piano avec une V1 : chargement de la V1, titre « Mélodie + piano », fond démarré et arrêté avec l'enregistrement, envoi de `baseVersionId` ;
  - choix « Rien (piano seul) » : le fond est retiré ;
  - version illisible : message d'erreur ;
  - historique : libellé « V1 + piano ».
- `npm run build` : OK, sans avertissement.

Vérification dans Chromium (API simulée, V1 = son de 30 secondes) : le fichier WAV produit dure bien 30 secondes, contient la V1 seule à 80 % de volume là où l'on ne joue pas, et le piano par-dessus. L'envoi contient `baseVersionId`.

### À vérifier manuellement (MongoDB Atlas)

1. Ouvrir un projet qui a une V1 audible, puis cliquer sur « ajouter du piano ».
2. Vérifier que « Jouer par-dessus » montre la V1 et que le titre proposé est « … + piano ».
3. Enregistrer : la V1 doit jouer pendant qu'on joue. Arrêter, réécouter : on entend la V1 et le piano.
4. Cliquer sur « Ajouter au projet » : la V2 apparaît avec « V1 + piano ».
5. Recommencer avec « Rien (piano seul) » : la nouvelle version ne contient que le piano.

## Nouvelle interface « carnet de musique »

**Le but.** L'interface était fonctionnelle mais chargée : chaque version affichait cinq boutons alignés, le lecteur de pratique prenait beaucoup de place sous l'historique, et la page d'un projet était longue. Cette passe de design rend le site plus lisible et lui donne une identité de **carnet de musique**, sans changer aucune fonctionnalité.

### Identité visuelle

- **Papier crème** avec de fines lignes horizontales, comme une page de cahier.
- **Encre bleu marine** pour les boutons et les liens, **ocre** pour ce qui est en cours d'écoute et pour les mélanges, **rouge** pour la marge du carnet et les actions dangereuses.
- **Titres en Fraunces** (police à empattements, plus « carnet ») et texte en Inter.
- Chaque en-tête de page ressemble à une page de carnet : une marge rouge à gauche et une portée musicale (5 lignes) en décoration.
- Toutes les couleurs sont des **variables CSS** dans `src/styles.css` (`--ink`, `--paper`, `--gold`…). Les composants ne contiennent plus de couleurs écrites en dur : changer la palette se fait à un seul endroit.

### Ce qui change, page par page

- **En-tête** : logo ♪, menu en « pastilles » avec la page active mise en évidence (`routerLinkActive`), en-tête qui reste en haut de l'écran. Sur téléphone, le menu défile horizontalement.
- **Mon projet** :
  - l'historique passe en premier (colonne large) ; le formulaire « + Ajouter la V4 » est replié à droite et s'ouvre d'un clic (il est ouvert d'office si le projet est vide) ;
  - chaque version garde **deux actions visibles** (Écouter, Télécharger). Publier, Partager et Supprimer sont rangés dans un menu « ⋯ » ;
  - la version en cours d'écoute est mise en évidence en ocre (« ♪ En écoute ») ;
  - un grand bouton « Ajouter du piano » est placé dans l'en-tête du projet ;
  - sur ordinateur, le lecteur reste visible en bas de l'écran pendant qu'on fait défiler l'historique.
- **Lecteur de pratique** : la vitesse et la boucle A-B sont rangées dans un volet « Outils de pratique » replié. Quand un réglage est actif, le volet l'indique (« 75 % », « boucle A-B »).
- **Carnet, Découvrir, Piano, Amis, Mes fichiers, Profil** : mêmes cartes, mêmes boutons et mêmes couleurs. Les boutons secondaires (Actualiser, Préc./Suiv.) sont plus discrets.
- **Connexion et inscription** : une phrase d'accueil explique à quoi sert le site.

### Choix techniques

- Le menu « ⋯ » et les volets repliés utilisent la balise HTML **`<details>`** : pas de code TypeScript ni de bibliothèque en plus, et le clavier fonctionne tout seul. Un clic sur une action du menu le referme (`more.open = false`).
- Aucune route, aucun service et aucun calcul n'ont changé : seuls les gabarits HTML et les fichiers CSS ont été modifiés.

### Résultats des tests

- Frontend : **105/105** (`npx ng test --watch=false`), avec 3 nouveaux tests :
  - une version garde deux actions visibles, les autres sont dans le menu « ⋯ », et choisir une action referme le menu ;
  - le formulaire d'ajout est replié quand le projet a déjà des versions ;
  - le lecteur range ses outils dans un volet replié qui affiche la vitesse choisie.
- `npm run build` : OK, sans avertissement.
- Backend : non modifié.

Vérification dans Chromium (API simulée) : captures avant/après de toutes les pages, sur ordinateur (1200 px) et sur téléphone (390 px), jointes à la PR.

### À vérifier manuellement

1. Parcourir toutes les pages depuis le menu : la page active est surlignée.
2. Dans un projet, ouvrir le menu « ⋯ » d'une version, cliquer sur « Publier » : le menu se ferme et le badge passe à « Publique ».
3. Écouter une version, ouvrir « Outils de pratique », passer à 75 % : le volet affiche « 75 % ».
4. Réduire la fenêtre à la taille d'un téléphone : les colonnes passent l'une sous l'autre, et rien ne dépasse de l'écran.

## Refonte « carnet de studio contemporain »

**Le but.** Avec la première passe de design, chaque page commençait par un grand bandeau à lignes de cahier. Ces bandeaux se répétaient et repoussaient vers le bas ce qui compte le plus : les projets, les maquettes et le piano. Cette refonte donne la première place à ces fonctions. Elle ne change que la présentation et les interactions d'interface : routes, appels API, authentification, données et droits de partage sont identiques.

### Direction artistique

- Fond **ivoire chaud** (`#F5F1E8`), texte **encre** (`#202521`), **vert forêt** (`#285849`) pour les actions principales, **terracotta** pour l'enregistrement, ambre pour « en écoute » et les mélanges.
- Titres en **Instrument Serif**, interface en **DM Sans**, avec des polices de secours (Georgia, system-ui…).
- Bordures fines, ombres légères, arrondis modérés (7 à 10 px).
- Plus de grands bandeaux : chaque page a un **en-tête compact**, avec le titre et l'action principale sur la même ligne (« + Nouveau projet », « + Ajouter une version », « + Importer un audio », « + Inviter un ami »).
- La composition change selon l'usage : une **frise** pour l'évolution d'un morceau, des **lignes compactes** pour parcourir des pistes, une **console sombre** pour le piano.

### Navigation

- **Sur ordinateur** : une barre latérale avec Mon carnet, Découvrir, Piano, Mes fichiers et Amis. En bas, le nom de l'utilisateur (lien vers Profil) et « Déconnexion ».
- **Sur mobile** : une barre compacte avec un bouton « Menu » (`aria-expanded`) qui donne accès à toutes les rubriques. Le menu se referme après chaque navigation.
- La page active a un repère visuel (fond vert clair et barre à gauche) et l'attribut `aria-current="page"` (`ariaCurrentWhenActive` d'Angular).

### Écrans

1. **Mon carnet** : les projets sont le contenu principal. Pour chacun : le nombre de versions en grand, le titre, le genre, la date de dernière modification et le statut. Les filtres Tous, Idée, En cours et Terminé sont au-dessus. « + Nouveau projet » ouvre un panneau avec le formulaire (le curseur se place dans le titre). Les dernières maquettes sont dans une colonne à droite, qui passe sous les projets sur mobile.
2. **Détail d'un projet** : frise verticale V1, V2, V3… Chaque entrée affiche son numéro réel, sa date, sa note, sa visibilité (couleur et libellé), « Écouter » et « Télécharger ». Publier, Partager et Supprimer sont dans un menu « Actions ». « + Ajouter une version » est en haut et s'ouvre automatiquement si le projet est vide.
3. **Découvrir** : les onglets « Publiques » / « Partagées avec moi » et la recherche sont au-dessus des résultats. Les pistes sont des lignes (lecture, titre, auteur, date). L'activité des amis est à droite sur ordinateur, sous les résultats sur mobile. Les filtres avancés et la pagination n'ont pas changé.
4. **Piano** : le clavier est le premier élément visible, dans une console sombre. Les touches enfoncées deviennent vertes et s'enfoncent légèrement. Sous le clavier, les commandes suivent l'état réel : « Enregistrer » (avec le choix de la version de fond), puis « Arrêter » pendant l'enregistrement, puis la réécoute et « Recommencer ». Le formulaire de sauvegarde apparaît juste en dessous. Sur téléphone, seule la zone du clavier défile horizontalement.
5. **Mes fichiers** : une liste audio compacte (une ligne par fichier) avec lecture, titre, format, taille, date et visibilité. « Rendre publique / privée », « Partager avec un ami » et « Supprimer » sont regroupés dans un menu « Actions ». « + Importer un audio » ouvre le formulaire.
6. **Amis** : une liste avec avatar (initiales), un libellé d'état (« Vous invite », « En attente », « Ami ») et « + Inviter un ami ». **Profil** : un bloc compact (nom, email, date d'inscription), puis le formulaire de modification du nom.

### Choix techniques

- **Styles mutualisés** dans `src/styles.css` : variables de couleur, en-tête de page (`.page-head`), panneau (`.drawer`), boutons (principal, `.ghost`, `.danger`, `.rec`), champs, badges de visibilité, filtres (`.chip`), menu d'actions (`.action-menu`), lignes (`.rows`) et états vides (`.empty-state`).
- **Panneaux** (« Nouveau projet », « Importer un audio »…) : un bouton avec `aria-expanded` / `aria-controls` affiche ou cache une zone (`[hidden]`), à partir d'un simple signal (`formOpen`, `importOpen`…). Le formulaire reste dans la page, donc les tests et la logique existants n'ont pas changé.
- **Menus « Actions »** : balise HTML `<details>`, utilisable au clavier sans code en plus. Choisir une action referme le menu.
- **Accessibilité** : contrastes vérifiés (texte secondaire 5,5:1 sur l'ivoire, blanc sur vert 8,1:1, blanc sur terracotta 5,2:1, ambre 5,4:1), focus visible sur tous les éléments, public/privé distingués par la couleur **et** par un libellé, animations coupées si l'utilisateur le demande (`prefers-reduced-motion`).
- Code TypeScript ajouté : uniquement des signaux d'ouverture de panneau, le menu mobile, et deux petites fonctions d'affichage (initiales, date). Le carnet affiche maintenant « modifié le » (date de mise à jour du projet).

### Résultats des tests

- Frontend : **109/109** (`npx ng test --watch=false`), dont 5 nouveaux tests ou tests complétés :
  - barre latérale : les 5 rubriques, le nom et les initiales de l'utilisateur, et le bouton « Menu » mobile (`aria-expanded`) ;
  - Mon carnet : le bouton « + Nouveau projet » ouvre le panneau ;
  - Mon projet : le panneau « Ajouter une version » est replié quand le projet a des versions, et s'ouvre d'un clic ;
  - Mes fichiers : une ligne affiche le format, la visibilité et un menu « Actions » qui se referme quand on choisit une action ; « + Importer un audio » ouvre le formulaire ;
  - Amis : libellé d'état de l'invitation et initiales.
- `npm run build` : OK, sans avertissement.
- Backend : non modifié.

**Vérifications dans Chromium** (API simulée), toutes réussies :

- création d'un projet : panneau, curseur dans le titre, `POST /api/projects`, ouverture du nouveau projet (le panneau d'ajout de version y est ouvert car le projet est vide) ;
- écoute d'une version : l'audio est demandé, le lecteur s'affiche, la version est marquée « En écoute » ;
- menu « Actions » ouvert au clavier (Entrée) ;
- enregistrement au piano : touche enfoncée visible, bouton « Arrêter », réécoute, sauvegarde envoyée avec `baseVersionId`, message de succès ;
- partage d'une piste depuis Mes fichiers : appel `/api/tracks/:id/shares/:userId` ;
- mobile (390 px) : navigation par le menu, menu refermé après le clic, pas de défilement horizontal de la page, seul le clavier du piano défile.

Captures avant/après sur ordinateur et téléphone jointes à la PR.

### À vérifier manuellement (MongoDB Atlas)

1. Parcourir les rubriques depuis la barre latérale, puis réduire la fenêtre : le bouton « Menu » apparaît.
2. Créer un projet avec « + Nouveau projet », puis ajouter une V1 depuis le panneau « + Ajouter une version ».
3. Ouvrir le piano depuis le projet, enregistrer quelques notes par-dessus la V1, réécouter, puis « Ajouter au projet ».
4. Dans Mes fichiers, ouvrir « Actions » sur une piste, la partager avec un ami, puis la rendre publique.
5. Naviguer uniquement au clavier (Tab, Entrée) : le focus est toujours visible.

## Studio musical de nuit

**Le but.** Le « carnet de studio » clair était lisible, mais il ressemblait encore à une application de documents. Cette refonte fait de Music Diary un **studio de nuit interactif** : les maquettes deviennent des pochettes et des clips sur une piste, la lecture se pilote depuis un mini-lecteur toujours visible, et le piano devient un instrument. Elle ne change que la présentation et les interactions d'interface : routes, appels API, authentification et droits de partage sont identiques (backend non modifié).

### Direction artistique

- Fond **nuit** `#101322`, surfaces `#1B2033`, texte **ivoire** `#F4F0E8`, texte secondaire `#A7ABBF`.
- **Lavande** `#B8A5FF` pour la lecture, les actions principales et la navigation active. **Corail** `#FF716B` **uniquement pour l'enregistrement** (voyant, bouton Enregistrer). Ambre pour les mélanges (« V1 + piano »), vert pour « Terminé », bleu pour « En cours ».
- Titres en **Bricolage Grotesque** (gras serré), interface et listes en **DM Sans**, chiffres du chronomètre en **DM Mono**.
- Toutes les couleurs sont des variables CSS dans `src/styles.css` ; les anciens noms (`--ink`, `--gold`…) restent des alias, donc aucun composant n'a dû être réécrit pour la palette.

### Écrans

1. **Mon carnet** : chaque projet est une **pochette d'album**. Son motif abstrait (anneaux, rayures, grille ou ondes, deux teintes, un angle, un point lumineux) est calculé à partir de l'identifiant du projet : le même projet a toujours la même pochette. Sous la pochette : titre, genre, nombre de versions, date et statut. « + Nouveau projet » ouvre le formulaire. Les **dernières maquettes** sont une liste avec un bouton ▶ et une mini-pochette.
2. **Détail d'un projet** : l'historique est la **signature visuelle** : les versions sont des **clips sur une piste de studio**, horizontale sur ordinateur et verticale sur mobile, avec une forme d'onde décorative propre à chaque version. **Sélectionner** (clic sur le clip) et **écouter** (bouton ▶ du clip) sont deux actions séparées. La version sélectionnée (la dernière par défaut) s'affiche dans un panneau de détail : date, note, visibilité, et toutes ses actions (Écouter, Télécharger, Publier, Partager avec un ami, Supprimer). « + Ajouter une version » et « Ajouter du piano » sont dans l'en-tête.
3. **Mini-lecteur** en bas de l'écran, sur toutes les pages qui lisent de l'audio : titre, lecture/pause, temps écoulé, durée (ou `--:--` si le navigateur ne la connaît pas encore), barre de progression synchronisée avec l'audio réel et **cliquable** pour se déplacer, bouton × pour fermer. Les outils de pratique (vitesse, boucle A-B) sont dans « Pratique ». Une barre d'égaliseur animée apparaît sur la piste en cours et **s'arrête en pause**. Une seule lecture à la fois : lancer une autre piste remplace la précédente.
4. **Piano** : le clavier est au centre, dans une console sombre. Les touches réagissent à la souris et aux raccourcis AZERTY, et deviennent lavande quand elles sont enfoncées. Juste sous le clavier, **quatre boutons fixes** suivent l'état réel : **Enregistrer** (seul actif au repos), **Arrêter** (seul actif pendant la prise), **Réécouter** et **Sauvegarder** (actifs quand la prise est prête). Pendant la prise, un **voyant corail** pulse et le temps écoulé défile. Sur mobile, les touches restent larges (48 px) et seule la zone du clavier défile.
5. **Découvrir** et **Mes fichiers** : listes audio compactes, même mini-lecteur et même indicateur de lecture. Découvrir garde la recherche, les filtres, les onglets Publiques / Partagées avec moi, les ajouts récents et l'activité des amis. Mes fichiers garde « + Importer un audio » visible et les actions secondaires dans le menu « Actions ». La visibilité est indiquée par un **mot et une icône** (🔒 Privée, 🌐 Publique).
6. **Amis** et **Profil** : écrans sobres, même identité ; « + Inviter un ami » et « Modifier mon nom » sont mis en avant.

### Choix techniques

- **Pochettes** (`shared/ui/cover.ts`) : un hachage FNV-1a de l'identifiant donne des nombres stables, transformés en variables CSS (`--h1`, `--h2`, `--angle`, `--x`, `--y`) et en un des 4 motifs. Le dessin est fait uniquement en CSS (dégradés), sans image. La même fonction génère les hauteurs de la forme d'onde des clips.
- **Sélection vs lecture** (page projet) : un signal `selectedChoice` et un `computed` `selected` (la dernière version si rien n'est choisi). Cliquer un clip ne fait aucune requête audio ; seul ▶ appelle `play()`.
- **Mini-lecteur** : c'est le composant `practice-player` existant (même `<audio>`, même vitesse et boucle A-B), affiché en `position: fixed`. Il a deux nouvelles sorties : `playingChange` (lecture/pause, pour animer l'égaliseur) et `closed` (bouton ×). La barre de progression est un `input type=range` posé sur la barre : le déplacer règle `audio.currentTime`.
- **Piano** : un signal `previewPlaying` et une méthode `togglePreview()` pour « Réécouter » ; « Sauvegarder » est un bouton `type=submit` relié au formulaire par l'attribut `form`. La logique d'enregistrement et de rendu WAV n'a pas changé.
- **Mouvement** : touches qui s'enfoncent, égaliseur, voyant qui pulse, panneau de détail et mini-lecteur qui apparaissent en glissant (120 à 200 ms). Tout est coupé avec `prefers-reduced-motion`.
- **Contrastes** (WCAG, calculés) : ivoire sur fond 16,2:1, texte secondaire sur surface 7,1:1, texte sombre sur lavande 8,7:1, texte sombre sur corail 6,9:1, ambre 8,1:1, bleu « En cours » 8,5:1. Tous au-dessus de 4,5:1.

### Résultats des tests

- Frontend : **116/116** (`npx ng test --watch=false`), dont 7 nouveaux tests ou tests complétés :
  - pochettes : même identifiant, même pochette ; valeurs valides ; forme d'onde stable entre 20 et 100 % ;
  - mini-lecteur : lecture/pause, égaliseur, déplacement dans le morceau, durée inconnue affichée `--:--` ;
  - projet : la dernière version est sélectionnée par défaut ; cliquer un clip change le détail **sans** lancer de lecture ; le ▶ d'un clip lit sans changer la sélection ; fermer le lecteur arrête la lecture ; les cinq actions du panneau de détail ; partage depuis le détail ;
  - piano : les quatre boutons de transport sont actifs ou non selon l'état, le voyant s'allume, Réécouter passe en Pause, Sauvegarder envoie la prise.
- `npx ng build` : OK, sans avertissement.
- Backend : non modifié.

**Vérifications dans Chromium** (build de production, API simulée, 40 vérifications toutes réussies) :

- création d'un projet (`POST /api/projects`, ouverture du projet, panneau d'ajout ouvert car vide) ;
- passage à la version suivante : envoi d'un fichier depuis « + Ajouter une version », la V4 apparaît dans la frise et est sélectionnée ;
- sélection d'une version à la souris et au clavier (Entrée), sans requête audio ;
- lecture : la durée réelle s'affiche (0:30), le temps avance, la barre de progression permet de sauter à 20 s, la pause arrête l'égaliseur, lancer une autre version remplace la première (une seule balise audio), × ferme le lecteur ;
- piano : état des quatre boutons au repos, pendant la prise et après ; voyant corail et chronomètre ; touche AZERTY Q (Do) et clic souris (Mi) ; Réécouter ; Sauvegarder envoie la version avec `baseVersionId` ;
- partage : depuis le détail d'une version (`PUT /api/tracks/v1/shares/u2`) et depuis Mes fichiers ;
- mobile (390 px) : menu, aucun défilement horizontal sur Mon carnet, Projet, Découvrir, Mes fichiers et Profil, frise verticale, touches de piano ≥ 44 px et seul le clavier défile ;
- `prefers-reduced-motion` : le voyant d'enregistrement ne s'anime plus ;
- Découvrir : lecture dans le mini-lecteur avec l'égaliseur sur la ligne.

### À vérifier manuellement (MongoDB Atlas)

1. Mon carnet : chaque projet a une pochette différente, qui reste la même après rechargement.
2. Dans un projet, cliquer un clip (le détail change, rien ne joue), puis ▶ (la lecture démarre et l'égaliseur bouge) ; mettre en pause dans le mini-lecteur (l'égaliseur s'arrête), cliquer dans la barre de progression.
3. Ajouter une version depuis « + Ajouter une version » : elle apparaît au bout de la piste.
4. Piano depuis le projet : Enregistrer (voyant et temps), jouer avec Q S D, Arrêter, Réécouter, Sauvegarder.
5. Partager une version avec un ami depuis le panneau de détail.

## Commentaires sur les morceaux partagés

**Le but.** Quand Y partage une version avec X, c'est souvent pour avoir son avis avant de la publier. Jusqu'ici, X pouvait seulement écouter. Maintenant, X laisse un commentaire sous le morceau, et Y le lit directement dans son projet, sous la version concernée.

### Fonctionnement

- **Côté ami (X)** : dans Découvrir, onglet « Partagées avec moi » (ou sur une piste publique), le bouton « 💬 Commenter » ouvre les commentaires sous la ligne. X écrit son avis et clique sur « Commenter ».
- **Côté propriétaire (Y)** : dans le détail d'une version (page du projet), le bloc « Commentaires » montre ce que ses amis en pensent. Y peut répondre au même endroit. Son fil d'activité affiche « 💬 Alice a commenté « V2 » ».
- **Suppression** : chacun peut supprimer ses propres commentaires, et le propriétaire peut supprimer ceux reçus sur sa piste.
- **Partage retiré** : si Y arrête le partage, X ne voit plus les commentaires et ne peut plus en écrire, et l'événement disparaît du fil de Y.

### Choix techniques

- **Backend** :
  - un nouveau modèle `Comment` (`track`, `author`, `text`, `createdAt`), avec un index sur la piste et la date ;
  - trois routes : `GET`, `POST /api/tracks/:id/comments` et `DELETE /api/tracks/:id/comments/:commentId`, décrites dans `API_CONTRACT.md`.
- **Contrôle d'accès** : il réutilise le filtre `readableTrackFilter`, déjà employé pour écouter l'audio (propriétaire, piste publique ou partagée avec moi).
  - Le droit est recalculé à chaque requête, donc retirer un partage suffit à couper l'accès aux commentaires, sans autre code.
  - Sans accès, la réponse est `404`, comme pour une piste inconnue : on ne révèle pas qu'elle existe.
- **Suppression** : une fonction pure `canDeleteComment` (auteur ou propriétaire) décide côté serveur. Le serveur renvoie `canDelete` pour que l'interface n'affiche « Supprimer » qu'aux bonnes personnes.
- **Fil d'activité** : il y a un nouveau type, `track_commented`. Il est enregistré seulement quand l'auteur n'est pas le propriétaire, et il est filtré à la lecture si le commentaire a été supprimé ou si l'ami n'a plus accès.
- **Nettoyage** : supprimer une piste supprime aussi ses commentaires.
- **Frontend** : un composant réutilisable `app-comments-panel`, placé dans le détail d'une version et sous les lignes de Découvrir. Il recharge les commentaires quand on sélectionne une autre version, affiche un compteur de caractères (500 au plus) et gère le chargement, l'état vide et les erreurs (« n'est plus partagé avec vous »).

### Résultats des tests

- Backend : **96/96** (`npm test`), dont 17 nouveaux tests dans `test/comments.test.js` :
  - validation du texte, règle de suppression et format de réponse ;
  - accès refusé (`404`) quand le partage est retiré, et identifiant invalide ;
  - ajout par un ami avec l'événement `track_commented` ;
  - réponse du propriétaire, sans événement ;
  - suppression par l'auteur et par le propriétaire, refus `403` pour un autre utilisateur ;
  - commentaires supprimés avec la piste ;
  - filtrage et dédoublonnage de l'événement dans le fil.
- Frontend : **126/126** (`npx ng test --watch=false`), dont 10 nouveaux tests :
  - service ;
  - panneau : liste, initiales, « Supprimer » selon `canDelete`, suppression, texte vide, erreur 404, rechargement quand la piste change ;
  - page projet : commentaires sous la version sélectionnée ;
  - Découvrir : un ami commente une piste partagée, et « a commenté » apparaît dans le fil.
- `npx ng build` : OK, sans avertissement.

**Vérifications dans Chromium** (build de production, API simulée), toutes réussies :

- page projet : le commentaire d'Alice s'affiche sous la V3 ;
- le propriétaire répond, puis supprime le commentaire reçu ;
- choisir la V1 charge les commentaires de la V1 ;
- le fil affiche « Alice a commenté « Avec percussions » » ;
- dans Découvrir (« Partagées avec moi »), le panneau s'ouvre sous la piste et un commentaire peut être envoyé uniquement au clavier ;
- sur mobile, pas de défilement horizontal.

### À vérifier manuellement (MongoDB Atlas, deux comptes amis)

1. Avec Y, partager une version avec X.
2. Avec X, aller dans Découvrir, onglet « Partagées avec moi », cliquer sur « 💬 Commenter » et écrire un avis.
3. Avec Y, ouvrir le projet et sélectionner cette version : le commentaire est là, et Découvrir affiche « X a commenté ».
4. Avec Y, arrêter le partage. Avec X, rouvrir les commentaires : le message « n'est plus partagé avec vous » s'affiche.

## Enregistrer au micro (mémo vocal)

**Le but.** Une chanson commence souvent par une idée fredonnée. Avant, il fallait l'enregistrer avec le téléphone puis importer le fichier. Maintenant, la page **Micro** enregistre directement dans le navigateur, et le mémo devient une version d'un projet (souvent sa V1) ou un simple fichier.

### Fonctionnement

- On ouvre **Micro** depuis la navigation, ou depuis un projet (bouton « 🎙 Micro », ou le lien « au micro » du panneau d'ajout). Dans ce cas, le projet est déjà choisi.
- Un grand bouton rond corail lance l'enregistrement. Le navigateur demande alors l'autorisation d'utiliser le micro.
- Pendant la prise, on voit le voyant d'enregistrement, le chronomètre et un vumètre (10 barres) qui suit le volume du micro. La durée maximale est de 5 minutes, comme pour le piano.
- Les mêmes quatre boutons que le piano suivent l'état : Enregistrer, Arrêter, Réécouter et Sauvegarder.
- Pour sauvegarder, on choisit « Mes fichiers » ou un projet (« Nuit à Sophia · nouvelle V3 »), un titre, la visibilité et, pour un projet, la note de la version.
- Si l'accès au micro est refusé, un message explique comment l'autoriser, et le bouton reste utilisable pour réessayer. Il y a aussi un message quand aucun micro n'est trouvé, et quand le micro est déjà utilisé par une autre application.

### Choix techniques

- **`getUserMedia` + `MediaRecorder`** : les API standard du navigateur pour enregistrer le micro. Le vumètre utilise un `AnalyserNode` de la Web Audio API.
- **Conversion en WAV dans le navigateur** :
  - `MediaRecorder` produit du WebM/Opus dans Chrome et du MP4 dans Safari, et le serveur n'accepte pas le WebM ;
  - le mémo est donc décodé (`decodeAudioData`), passé en mono 22 050 Hz avec un `OfflineAudioContext`, puis encodé en WAV avec la fonction `encodeWav` déjà écrite pour le piano ;
  - résultat : **aucune modification du backend ni de l'API**. Le mémo passe par `POST /api/tracks` ou `POST /api/projects/:id/versions`, comme un fichier importé.
- **Testabilité** : le micro est derrière une interface `MicRecorder` fournie par un `InjectionToken`. Les tests la remplacent par un faux micro, comme pour le son du piano.
- En quittant la page, le micro est libéré : les pistes du `MediaStream` sont arrêtées et l'indicateur du navigateur s'éteint.

### Résultats des tests

- Frontend : **132/132** (`npx ng test --watch=false`), dont 6 nouveaux tests :
  - messages d'erreur du micro ;
  - états des boutons (repos, prise, mémo prêt) ;
  - refus d'accès ;
  - envoi comme V1 d'un projet vide (WAV, titre, note) ;
  - envoi vers Mes fichiers ;
  - projet présélectionné et micro libéré en quittant la page.
- La navigation a maintenant 6 rubriques (le test de la barre latérale est mis à jour).
- `npx ng build` : OK, sans avertissement. Backend non modifié.

**Vérifications dans Chromium**, avec le faux micro intégré à Chromium (`--use-fake-device-for-media-stream`, donc le vrai `MediaRecorder`) et l'API simulée. Les 12 vérifications ont réussi :

- lien depuis le projet et rubrique active dans la navigation ;
- enregistrement réel avec voyant, chronomètre et vumètre actif ;
- arrêt et conversion : un WAV lisible de 2,2 s ;
- réécoute ;
- envoi multipart `audio/wav` avec la note, et lien vers le projet ;
- permission refusée : le message s'affiche ;
- mobile sans défilement horizontal.

### À vérifier manuellement

1. Ouvrir un projet, cliquer sur « 🎙 Micro », autoriser le micro, fredonner quelques secondes, puis Arrêter et Réécouter.
2. Sauvegarder : la nouvelle version apparaît dans la frise du projet.
3. Refuser l'accès au micro dans le navigateur : le message d'aide s'affiche.

## Favoris ❤

**Le but.** Dans Découvrir, on écoute beaucoup de morceaux, publics ou partagés par des amis, mais on n'avait aucun moyen de retrouver ceux qu'on aime. Le bouton ❤ les garde dans l'onglet « Mes favoris ».

### Fonctionnement

- Dans Découvrir, chaque morceau d'un autre utilisateur a un bouton ♡. Un clic le remplit (❤, lavande) et ajoute le morceau aux favoris. Un second clic le retire. Mes propres morceaux n'ont pas de cœur, puisqu'ils sont déjà dans mon carnet.
- L'onglet **« ❤ Mes favoris »** (à côté de Publiques et Partagées avec moi) liste mes favoris, du plus récent au plus ancien, avec la lecture, le cœur et les commentaires. Sur cet onglet, la recherche, les filtres et la pagination sont cachés.
- **Accès perdu** : si le morceau est supprimé, redevient privé ou n'est plus partagé avec moi, il disparaît de mes favoris.

### Choix techniques

- **Modèle `Favorite`** (`user`, `track`, `createdAt`) avec un index **unique** `(user, track)`. L'ajout est un `updateOne(..., { upsert: true })`, donc il est idempotent : deux clics ne créent pas de doublon.
- **Contrôle d'accès côté serveur** :
  - `PUT /api/tracks/:id/favorite` réutilise `readableTrackFilter` (la règle de l'écoute) ;
  - sans accès, la réponse est `404` ; sur mon propre morceau, c'est `400`.
- **Disparition** : `GET /api/favorites` revérifie chaque piste avec une fonction pure `isFavoriteAccessible` (publique, ou partagée avec moi, et pas à moi). Les favoris sans accès ne sont pas renvoyés et sont supprimés de la base. Supprimer une piste supprime aussi ses favoris.
- Les éléments ont la même forme que les listes de Découvrir. Le frontend réutilise donc les mêmes lignes, sans `sharedWith`, qui reste privé.
- **Frontend** :
  - un `FavoriteService` ;
  - un signal `favoriteIds` (un `Set`) pour savoir quels cœurs sont pleins ;
  - un troisième onglet dans Découvrir ;
  - un bouton accessible (`aria-pressed`, et un `aria-label` « Ajouter aux favoris : titre ») ;
  - une petite animation du cœur, coupée avec `prefers-reduced-motion`.
- Correction au passage : la ligne en cours de lecture était encore ambre (reste de l'ancien thème). Elle est maintenant lavande, comme toute la lecture.

### Résultats des tests

- Backend : **105/105** (`npm test`), dont 9 nouveaux tests dans `test/favorites.test.js` :
  - règle d'accès, forme des éléments, tri entre favoris valables et perdus ;
  - JWT obligatoire ;
  - ajout avec la règle de l'écoute et `upsert` ;
  - `404` sans accès, `400` sur mon morceau ;
  - retrait ;
  - liste qui supprime les favoris perdus.
- Frontend : **135/135** (`npx ng test --watch=false`), dont 3 nouveaux tests :
  - le service ;
  - ❤ puis l'onglet « Mes favoris », et retrait depuis cet onglet ;
  - pas de cœur sur mes morceaux, et message si la piste n'est plus accessible.
- `npx ng build` : OK, sans avertissement.

**Vérifications dans Chromium** (build de production, API simulée). Les 6 vérifications ont réussi :

- un cœur par morceau d'un autre utilisateur ;
- ajout avec `PUT` et cœur plein ;
- onglet « Mes favoris », avec la recherche et la pagination cachées ;
- lecture depuis les favoris ;
- retrait au clavier, avec l'état vide ;
- mobile sans défilement horizontal.

### À vérifier manuellement (MongoDB Atlas, deux comptes amis)

1. Avec X, mettre ❤ sur un morceau public et sur un morceau partagé par Y, puis ouvrir « Mes favoris ».
2. Avec Y, arrêter le partage. Avec X, recharger « Mes favoris » : le morceau partagé a disparu.

## Notifications

**Le but.** Quand un ami m'invite, me partage un morceau ou commente une de mes versions, rien ne me prévenait : il fallait aller voir chaque page. Maintenant, un **badge** sur le lien « Notifications » de la navigation affiche le nombre de nouveautés.

### Fonctionnement

- La rubrique **Notifications** de la navigation affiche un badge lavande avec le nombre de notifications non lues. Sur mobile, un point apparaît sur le bouton « Menu ».
- La page Notifications liste trois sortes d'événements, chacune avec un lien vers la bonne page :
  - « Bob vous invite à devenir son ami·e » mène à Amis ;
  - « Alice vous a partagé « Refrain guitare » » mène à Découvrir ;
  - « Alice a commenté « V2 » » mène au projet, ou à Mes fichiers si la piste n'est pas dans un projet.
- **Ouvrir la page marque tout comme lu** : le badge disparaît. Les nouveautés restent surlignées (barre lavande et mention « Nouveau ») pendant cette visite.
- Le badge est mis à jour à chaque changement de page.

### Choix techniques

- **Pas de nouvelle collection** : les notifications sont calculées à partir de ce qui existe déjà.
  - Les invitations en attente viennent de `Friendship` (`recipient` = moi, `status` = `pending`).
  - Les événements viennent du journal `Activity` qui me visent (`target` = moi) : `track_shared` et `track_commented`.
  - On réutilise `isStillVisible` du fil d'activité. Un partage retiré ou un commentaire supprimé ne donne donc plus de notification.
- **Lu / non lu** : un seul champ est ajouté à l'utilisateur, `notificationsSeenAt`, qui garde la date de la dernière ouverture de la page.
  - Une notification plus récente que cette date est non lue.
  - `POST /api/notifications/read` met cette date à maintenant.
- **Frontend** :
  - un `NotificationService` partagé par toute l'application, avec un signal `unread` pour le badge ;
  - le shell rafraîchit ce signal au démarrage et après chaque `NavigationEnd` ;
  - la page appelle `markRead()` seulement s'il y a des non lues ;
  - le badge a un texte pour les lecteurs d'écran (« 2 non lue(s) ») et une petite animation, coupée avec `prefers-reduced-motion`.

### Résultats des tests

- Backend : **112/112** (`npm test`), dont 7 nouveaux tests dans `test/notifications.test.js` :
  - règle lu / non lu ;
  - tri des trois types et compte des non lues ;
  - événements périmés ignorés (partage retiré, commentaire supprimé) ;
  - limite de 20 ;
  - JWT obligatoire ;
  - filtres MongoDB de la lecture ;
  - marquage comme lu et `404`.
- Frontend : **141/141** (`npx ng test --watch=false`), dont 6 nouveaux tests :
  - service : badge et remise à zéro, erreur ignorée ;
  - page : les trois types avec le bon lien, puis tout marqué comme lu ; aucun marquage si tout est déjà lu ; erreur et « Réessayer » ;
  - shell : badge, texte accessible et point sur le bouton Menu.
- La navigation a maintenant 7 rubriques.
- `npx ng build` : OK, sans avertissement.

**Vérifications dans Chromium** (build de production, API simulée). Les 7 vérifications ont réussi :

- badge « 2 » avec son nom accessible ;
- ouverture de la page : `POST /read`, et le badge disparaît ;
- les 2 nouveautés sont surlignées ;
- « Lire le commentaire » ouvre le projet ;
- plus de badge sur les autres pages ;
- point sur le bouton « Menu » en mobile ;
- pas de défilement horizontal.

### À vérifier manuellement (MongoDB Atlas, deux comptes)

1. Avec Y, inviter X, puis lui partager une version. Avec X, le badge affiche 2.
2. Avec X, ouvrir Notifications : le badge disparaît et les liens mènent à Amis et à Découvrir.
3. Avec X, commenter la version. Avec Y, le badge affiche 1, et « Lire le commentaire » ouvre le projet.
