# Contrat HTTP - TP1 à TP4

Base : `/api`. Sauf inscription et connexion, envoyer `Authorization: Bearer <token>`.

Le contrat HTTP ne dépend pas du choix de persistance : le backend fourni utilise Mongoose et MongoDB. MongoDB conserve les utilisateurs et métadonnées ; les octets des fichiers audio restent sur le disque du serveur.

| Méthode | Route | Requête | Réponse principale |
|---|---|---|---|
| GET | `/health` | - | `{ "status": "ok" }` |
| POST | `/auth/register` | `{name,email,password}` | `201 {token,user}` |
| POST | `/auth/login` | `{email,password}` | `200 {token,user}` |
| GET | `/users/me` | JWT | `200 User` |
| PUT | `/users/me` | `{name}` + JWT | `200 User` |
| GET | `/tracks?page=1&limit=5&q=blues&format=mp3&sort=title` | JWT | `Page<Track>` (mes pistes) |
| GET | `/tracks/public?page=1&limit=5&q=blues` | JWT | `Page<Track>` (pistes publiques, avec `ownerName`) |
| POST | `/tracks` | multipart : `audio`, `title`, `visibility` | `201 Track` |
| PATCH | `/tracks/:id` | `{visibility?, note?}` + JWT | `200 Track` |
| GET | `/tracks/:id/audio` | JWT | flux audio |
| DELETE | `/tracks/:id` | JWT | `204` (bonus) |
| GET | `/tracks/shared?page=1&limit=5&q=` | JWT | `Page<Track>` (partagées avec moi, avec `ownerName`) |
| PUT | `/tracks/:id/shares/:userId` | JWT | `200 Track` |
| DELETE | `/tracks/:id/shares/:userId` | JWT | `200 Track` |
| GET | `/friends` | JWT | `200 {friends, incoming, outgoing}` |
| POST | `/friends/requests` | `{email}` + JWT | `201` ou `200 {id,status,user}` |
| POST | `/friends/requests/:id/accept` | JWT | `200 {id,status}` |
| DELETE | `/friends/requests/:id` | JWT | `204` |
| DELETE | `/friends/:userId` | JWT | `204` |
| GET | `/activity?limit=10` | JWT | `200 {items: ActivityItem[]}` |
| GET | `/projects?status=in_progress` | JWT | `200 {items: ProjectSummary[]}` |
| POST | `/projects` | `{title, status?, genre?}` + JWT | `201 Project` |
| GET | `/projects/:id` | JWT | `200 Project + versions` |
| PATCH | `/projects/:id` | `{title?, status?, genre?}` + JWT | `200 Project` |
| DELETE | `/projects/:id` | JWT | `204` |
| POST | `/projects/:id/versions` | multipart : `audio`, `title?`, `note?`, `visibility?`, `baseVersionId?` | `201 Track` |

`Page<Track>` contient `items`, `page`, `limit`, `total` et `pages`. Formats acceptés : MP3, WAV, OGG et M4A, 25 Mo maximum.

Erreurs courantes : `400` validation, `401` authentification, `404` ressource, `409` email déjà utilisé.


## TP4 - visibilité et recherche

`Track` contient désormais `visibility` : `"private"` (valeur par défaut) ou `"public"`. Une piste créée avant le TP4, sans ce champ, est traitée comme privée.

- **`GET /tracks`** (JWT) : pistes de l'utilisateur connecté, des plus récentes aux plus anciennes. Paramètres : `page` (≥ 1, défaut 1), `limit` (1 à 20, défaut 5), `q` optionnel (recherche insensible à la casse dans le titre, 100 caractères maximum). Erreurs : `400` si `q` est invalide, `401`.
- **`GET /tracks/public`** (JWT) : pistes publiques de tous les utilisateurs, des plus récentes aux plus anciennes (« récemment ajoutées »). Mêmes paramètres et erreurs que `GET /tracks`. Chaque élément contient en plus `ownerName`.
- **`POST /tracks`** (JWT, multipart) : champ texte optionnel `visibility` (`public` ou `private`, défaut `private`). Erreur `400` si la valeur est inconnue ; le fichier reçu est alors supprimé du disque.
- **`PATCH /tracks/:id`** (JWT) : corps `{ "visibility": "public" | "private" }`. Seul le propriétaire peut modifier sa piste. Réponses : `200 Track`. Erreurs : `400` visibilité invalide, `401`, `404` piste inconnue, identifiant mal formé ou piste d'un autre utilisateur.
- **`GET /tracks/:id/audio`** (JWT) : autorisé pour le propriétaire, pour tout utilisateur connecté si la piste est publique, ou pour un ami avec qui la piste est partagée (étape 2). Sinon `404` (on ne révèle pas l'existence d'une piste privée).

## TP4 étape 2 - amis et partage révocable

`Track` contient aussi `sharedWith` : la liste des identifiants des amis avec qui la piste est partagée. Ce champ n'est renvoyé qu'au propriétaire (`GET /tracks`, `PATCH`, `PUT`/`DELETE` des partages). Les listes `/tracks/public` et `/tracks/shared` ne l'exposent jamais.

`FriendUser` = `{ id, name, email }`.

- **`GET /friends`** (JWT) : réponse `200 { friends: [{ friendshipId, user: FriendUser, since }], incoming: [{ id, user, createdAt }], outgoing: [{ id, user, createdAt }] }`. `incoming` contient les invitations reçues, `outgoing` les invitations envoyées. Erreur : `401`.
- **`POST /friends/requests`** (JWT) : corps `{ "email": "ami@exemple.fr" }`. Réponse `201 { id, status: "pending", user }`. Si cette personne m'avait déjà invité·e, son invitation est acceptée et la réponse est `200 { id, status: "accepted", user }`. Erreurs : `400` email invalide ou s'inviter soi-même, `404` aucun utilisateur avec cet email, `409` déjà amis ou invitation déjà envoyée.
- **`POST /friends/requests/:id/accept`** (JWT) : seul le destinataire d'une invitation en attente peut l'accepter. Réponse `200 { id, status: "accepted" }`. Erreurs : `401`, `404` invitation inconnue ou destinée à quelqu'un d'autre.
- **`DELETE /friends/requests/:id`** (JWT) : le destinataire refuse l'invitation, ou l'expéditeur l'annule. Réponse `204`. Erreurs : `401`, `404`.
- **`DELETE /friends/:userId`** (JWT) : retire un ami. **Tous les partages entre les deux utilisateurs sont arrêtés**, dans les deux sens. Réponse `204`. Erreurs : `401`, `404` si ce n'est pas un ami.
- **`GET /tracks/shared`** (JWT) : pistes que des amis m'ont partagées, les plus récentes d'abord. Mêmes paramètres (`page`, `limit`, `q`) et erreurs que `GET /tracks/public`.
- **`PUT /tracks/:id/shares/:userId`** (JWT) : partage une de mes pistes avec un ami. L'opération est idempotente (`$addToSet`). Réponse `200 Track`. Erreurs : `401`, `403` si `userId` n'est pas un ami accepté, `404` si la piste est inconnue ou appartient à un autre utilisateur.
- **`DELETE /tracks/:id/shares/:userId`** (JWT) : arrête le partage. L'ami ne voit plus la piste et ne peut plus l'écouter. Réponse `200 Track`. Erreurs : `401`, `404`.


## TP4 étape 3 - fil d'activité des amis

- **`GET /activity`** (JWT) : dernières actions de mes amis acceptés, des plus récentes aux plus anciennes. Paramètre `limit` optionnel (1 à 50, défaut 10 ; une valeur invalide donne 10). Réponse `200 { items: ActivityItem[] }`, avec `ActivityItem` = `{ id, type, at, user: { id, name }, track: { id, title } }`. Erreur : `401`.
  - `type: "track_published"` : l'ami a rendu une piste publique, à l'upload ou avec `PATCH /tracks/:id`.
  - `type: "track_shared"` : l'ami a partagé une piste **avec moi** (`PUT /tracks/:id/shares/:userId`). Les partages avec d'autres personnes ne sont jamais montrés.
  - `type: "track_commented"` : l'ami a commenté **une de mes pistes** (`POST /tracks/:id/comments`). L'événement disparaît si le commentaire est supprimé ou si l'ami n'a plus accès à la piste. Un même ami n'apparaît qu'une fois par piste.
  - Un événement disparaît du fil dès que la piste est supprimée, redevient privée ou n'est plus partagée avec moi. Il disparaît aussi si l'auteur n'est plus mon ami. Pour une même piste et un même type, seul l'événement le plus récent est gardé.
  - Les événements sont enregistrés par `POST /tracks` (si `visibility = public`), `PATCH /tracks/:id` (passage en public) et `PUT /tracks/:id/shares/:userId`. Ces routes ne changent pas de contrat : si l'enregistrement de l'événement échoue, l'erreur est journalisée et la réponse reste un succès.


## TP4 finition - recherche avancée

Les trois listes `GET /tracks`, `GET /tracks/public` et `GET /tracks/shared` acceptent, en plus de `page`, `limit` et `q`, des paramètres optionnels qui se combinent entre eux :

| Paramètre | Valeurs | Effet |
|---|---|---|
| `format` | `mp3`, `wav`, `ogg`, `m4a` | Ne garde que ce format (`wav` = `audio/wav` et `audio/x-wav`, `m4a` = `audio/mp4` et `audio/x-m4a`) |
| `sort` | `recent` (défaut), `oldest`, `title`, `size` | Plus récentes, plus anciennes, titre de A à Z (collation française, sans tenir compte des majuscules ni des accents), ou taille décroissante |
| `owner` | texte, 100 caractères maximum | `/tracks/public` et `/tracks/shared` seulement : partie du nom du propriétaire, sans tenir compte des majuscules. Ignoré par `/tracks` |

Erreurs : `400` avec un message qui liste les valeurs possibles si `format` ou `sort` est inconnu, ou si `q` ou `owner` est trop long. Si aucun utilisateur ne correspond à `owner`, la réponse est une page vide (`200`, `total: 0`).


## Music Diary - projets musicaux et versions

Un **projet** regroupe les versions successives d'un morceau. Une **version** est une piste (`Track`) avec quatre champs en plus :

| Champ | Valeur |
|---|---|
| `projectId` | identifiant du projet, `null` pour un fichier simple |
| `versionNumber` | 1 pour V1, 2 pour V2… (calculé par le serveur), `null` pour un fichier simple |
| `note` | texte de 280 caractères au plus, `""` par défaut |
| `baseVersionId` | version jouée en fond quand celle-ci a été enregistrée au piano (mélange), sinon `null` |

`Project` : `{ id, title, status, genre, createdAt, updatedAt }`, avec :
- `status` : `"idea"` (Idée, par défaut), `"in_progress"` (En cours) ou `"done"` (Terminé) ;
- `genre` : texte libre de 40 caractères au plus, ou `null`.

Un projet n'est visible que par son propriétaire. Pour un autre utilisateur, toutes les routes `/projects/:id` répondent `404`, comme pour un identifiant inconnu ou mal formé.

- **`GET /projects`** (JWT) : mes projets, les plus récemment modifiés d'abord.
  - Paramètre `status` optionnel. Erreur `400` si le statut est inconnu.
  - Chaque élément (`ProjectSummary`) contient en plus `versionCount` et `latestVersion` (une version, ou `null`).
- **`POST /projects`** (JWT) : corps `{ title, status?, genre? }`. Le titre est obligatoire (100 caractères au plus). Réponse `201 Project`. Erreur `400` si une valeur est invalide.
- **`GET /projects/:id`** (JWT, propriétaire) : le projet et `versions`, triées de V1 à la dernière. Erreur `404`.
- **`PATCH /projects/:id`** (JWT, propriétaire) : corps avec au moins un champ parmi `title`, `status` et `genre`. Réponse `200 Project`. Erreurs `400` et `404`.
- **`DELETE /projects/:id`** (JWT, propriétaire) : supprime le projet. Ses versions ne sont pas effacées : elles redeviennent des pistes simples (`projectId` et `versionNumber` à `null`). Réponse `204`. Erreur `404`.
- **`POST /projects/:id/versions`** (JWT, propriétaire) : upload multipart, comme `POST /tracks`.
  - Champs : `audio` (obligatoire), `title` (par défaut « V3 », etc.), `note`, `visibility` (`private` par défaut) et `baseVersionId` (facultatif).
  - `baseVersionId` : la version du **même projet** sur laquelle le piano a été enregistré. Le serveur vérifie qu'elle existe, qu'elle appartient à ce projet et à l'utilisateur connecté.
  - Réponse `201 Track`, avec `projectId` et `versionNumber`.
  - Erreurs : `400` (fichier manquant, format refusé, note trop longue, visibilité invalide, version de base inconnue dans ce projet) et `404` (projet inconnu). En cas d'erreur, le fichier reçu est supprimé du disque.
  - Une version publique ajoute un événement `track_published` au fil d'activité.
- **`PATCH /tracks/:id`** (JWT, propriétaire) : accepte maintenant `{ note }` en plus de `{ visibility }`, seuls ou ensemble. Un corps sans aucun des deux reste refusé (`400`).
- **Écoute et téléchargement** : `GET /tracks/:id/audio` garde ses règles. Une version est lisible par son propriétaire, par tous si elle est publique, ou par les amis avec qui elle est partagée. Le partage et l'arrêt du partage (`/tracks/:id/shares/:userId`) fonctionnent donc aussi sur les versions.
- **Listes** :
  - `GET /tracks` renvoie aussi `projectId`, `versionNumber` et `note` ;
  - `GET /tracks/public` et `GET /tracks/shared` renvoient `projectTitle` et `versionNumber`, mais jamais `note`, qui reste personnelle.
  - Dans ces deux listes, `q` cherche dans le titre de la piste, et aussi dans le titre et le genre de son projet.


## Commentaires sur les pistes partagées

`Comment` : `{ id, text, createdAt, author: { id, name }, canDelete }`.
- `text` : 1 à 500 caractères, espaces de début et de fin retirés.
- `canDelete` : `true` si l'utilisateur connecté est l'auteur du commentaire **ou** le propriétaire de la piste.

**Qui a accès** : les commentaires d'une piste (ou d'une version) suivent la même règle que l'écoute (`GET /tracks/:id/audio`) : le propriétaire, tout utilisateur si la piste est publique, ou les amis avec qui elle est partagée. Le droit est vérifié par le serveur à chaque requête : quand le partage est arrêté (ou la piste redevient privée), l'ami ne peut plus lire ni écrire de commentaires, et la route répond `404` comme pour une piste inconnue.

- **`GET /tracks/:id/comments`** (JWT, accès à la piste) : les commentaires, du plus ancien au plus récent (100 au plus). Réponse `200 { items: Comment[] }`. Erreurs : `401`, `404` (piste inconnue, identifiant mal formé ou pas d'accès).
- **`POST /tracks/:id/comments`** (JWT, accès à la piste) : corps `{ "text": "…" }`. Réponse `201 Comment`. Erreurs : `400` (texte manquant, vide ou de plus de 500 caractères), `401`, `404` (comme ci-dessus). Si l'auteur n'est pas le propriétaire, un événement `track_commented` est ajouté au fil d'activité du propriétaire (best effort, comme les autres événements).
- **`DELETE /tracks/:id/comments/:commentId`** (JWT) : supprime un commentaire. Autorisé pour son auteur et pour le propriétaire de la piste. Réponse `204`. Erreurs : `401`, `403` (ni auteur ni propriétaire), `404` (commentaire inconnu sur cette piste).
- **`DELETE /tracks/:id`** : supprime maintenant aussi les commentaires de la piste. Le reste du contrat ne change pas.


## Favoris

Un favori relie un utilisateur à une piste **d'un autre utilisateur** qui lui est accessible : publique, ou partagée avec lui. L'accès est revérifié à chaque lecture.

- **`GET /favorites`** (JWT) : mes favoris encore accessibles, du plus récent au plus ancien (200 au plus). Réponse `200 { items: FavoriteTrack[] }`.
  - `FavoriteTrack` a la même forme que les éléments de `GET /tracks/public` : `id`, `ownerId`, `ownerName`, `title`, `originalName`, `mimeType`, `size`, `visibility`, `projectTitle`, `versionNumber`, `createdAt`. Il a en plus `favoritedAt`.
  - Les favoris dont la piste a été supprimée, est redevenue privée ou n'est plus partagée avec moi ne sont pas renvoyés, et sont supprimés.
  - Erreur : `401`.
- **`PUT /tracks/:id/favorite`** (JWT) : ajoute la piste à mes favoris. L'opération est idempotente. Réponse `200 { trackId, favorite: true }`. Erreurs :
  - `400` si la piste est à moi ;
  - `401` ;
  - `404` si la piste est inconnue, si l'identifiant est mal formé, ou si je n'ai pas accès à la piste (même règle que `GET /tracks/:id/audio`).
- **`DELETE /tracks/:id/favorite`** (JWT) : retire la piste de mes favoris, même si je n'y ai plus accès. Réponse `204`, même si elle n'était pas en favori. Erreurs : `401`, `404` si l'identifiant est mal formé.
- **`DELETE /tracks/:id`** : supprime maintenant aussi les favoris de cette piste.


## Notifications

Les notifications ne sont pas stockées. Elles sont calculées à partir de trois sources :
- les invitations en attente que j'ai reçues ;
- les événements du fil qui me visent : une piste partagée avec moi (`track_shared`), un commentaire sur une de mes pistes (`track_commented`).

Le serveur garde seulement, pour chaque utilisateur, la date de la dernière lecture (`notificationsSeenAt`).

`Notification` : `{ id, type, at, unread, user: { id, name }, track }`
- `type` vaut `"friend_request"`, `"track_shared"` ou `"track_commented"` ;
- `track` vaut `null` pour une invitation, sinon `{ id, title, projectId }` (`projectId` est `null` hors projet) ;
- `unread` vaut `true` si la notification est plus récente que la dernière lecture, ou si la page n'a jamais été ouverte.

- **`GET /notifications`** (JWT) : les 20 notifications les plus récentes. Réponse `200 { unread: number, items: Notification[] }`.
  - Un partage retiré, une piste supprimée ou un commentaire supprimé ne donne plus de notification.
  - Une invitation acceptée ou refusée n'est plus en attente : elle disparaît aussi.
  - Erreurs : `401`, `404` si l'utilisateur n'existe plus.
- **`POST /notifications/read`** (JWT) : marque toutes mes notifications comme lues, en mettant la date de lecture à maintenant. Corps vide. Réponse `204`. Erreurs : `401`, `404` si l'utilisateur n'existe plus.

