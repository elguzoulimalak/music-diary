# TP4/5/6 — Conception du mini-projet

Ce document correspond à la phase de discussion demandée par le sujet du TP4/5/6,
avant l'implémentation : fonctionnalités, interfaces, choix techniques et
découpage du travail.

## 0. Orientation choisie

**Guitar Practice Cloud devient une appli musicale de partage de backing tracks.**
Le prototype (TP1 à TP3) gère déjà les utilisateurs et l'upload, l'écoute et
la suppression de fichiers audio. On garde ce thème musical et on ajoute le
partage entre musiciens : pistes publiques, recherche, amis et partage privé.

## 1. Fonctionnalités souhaitées

| # | Fonctionnalité | Priorité |
|---|---|---|
| F1 | Chaque piste est **privée** (par défaut) ou **publique** ; le propriétaire peut changer ce choix à tout moment | Indispensable |
| F2 | **Rechercher** une piste par titre, dans ses propres pistes et dans les pistes publiques | Indispensable |
| F3 | Écouter une piste publique d'un autre utilisateur | Indispensable |
| F4 | Voir les **pistes publiques récemment ajoutées** | Indispensable |
| F5 | **Amis** : inviter un utilisateur, accepter ou refuser une invitation, retirer un ami | Indispensable |
| F6 | **Partager** une piste privée avec un ou plusieurs amis, et **arrêter un partage** | Indispensable |
| F7 | Voir **l'activité de ses amis** (nouvelles pistes publiques ou partagées avec moi) | Souhaitable |
| F8 | Recherche avancée : par format, par propriétaire, tri | Bonus |

## 2. Interfaces proposées

- **Backing tracks** (`/tracks`, existante) : on ajoute un choix « Privée / Publique » dans le formulaire d'import, un badge de visibilité et un bouton « Rendre publique / privée » sur chaque carte, et une barre de recherche au-dessus de « Mes pistes ».
- **Découvrir** (`/discover`, nouvelle) : barre de recherche, puis liste des pistes publiques de tout le monde. Sans recherche, la liste s'intitule « Récemment ajoutées » (les plus récentes d'abord). Chaque ligne affiche le titre, le propriétaire, la date et un bouton de lecture.
- **Amis** (`/friends`, étape 2) : champ « Inviter par email », invitations reçues (Accepter / Refuser), invitations envoyées, liste des amis avec « Retirer ».
- **Partage** (étape 2) : sur une piste, un bouton « Partager » ouvre un panneau avec la liste des amis à cocher ; les partages existants peuvent être retirés. Un onglet « Partagées avec moi » s'ajoute dans Découvrir.
- **Activité** (étape 3) : un fil simple sur Découvrir : « Alice a publié *Blues en A* ».

Alternatives envisagées : un seul écran avec onglets « Mes pistes / Publiques / Partagées » (plus compact, mais page déjà chargée) ; une recherche instantanée à chaque frappe (plus fluide, mais une requête par caractère). On garde des pages séparées et une recherche validée par Entrée ou par le bouton, plus simple à tester et à observer dans l'onglet Network.

## 3. Choix techniques

- **Visibilité** : un champ `visibility` (`"private"` | `"public"`, défaut `"private"`) sur `Track`, avec un `enum` Mongoose. Une piste sans ce champ (créée avant le TP4) est traitée comme privée : aucune migration n'est nécessaire.
- **Recherche** : une regex insensible à la casse sur `title`, avec les caractères spéciaux **échappés** (sinon `a.*` ou `(` deviendraient une regex) et une longueur maximale de 100 caractères. Un index texte MongoDB (`$text`) serait plus performant sur de gros volumes, mais il ne trouve pas les débuts de mots (« blu » ne trouve pas « blues »). La regex suffit pour ce projet.
- **Contrôle d'accès** : il est fait **dans la requête MongoDB elle-même** (`{ _id, $or: [{ ownerId: moi }, { visibility: "public" }] }`). Une piste privée d'un autre utilisateur renvoie `404`, pas `403`, pour ne pas révéler son existence. L'étape 2 ajoute simplement `{ sharedWith: moi }` dans ce `$or`.
- **Routes** : `GET /api/tracks/public` (liste publique paginée, avec `ownerName` grâce à `populate`) et `PATCH /api/tracks/:id` (changer la visibilité) ; `q` est ajouté à `GET /api/tracks`. Tout est documenté dans `API_CONTRACT.md`.
- **Amis (étape 2)** : une collection `Friendship { requester, recipient, status: pending|accepted }`, avec un index unique sur la paire. Une collection séparée évite de dupliquer la relation dans les deux documents `User`.
- **Partage (étape 2)** : un tableau `sharedWith: [ObjectId]` sur `Track`. Arrêter un partage revient à faire `$pull` ; retirer un ami retire aussi ses partages.
- **Activité (étape 3)** : une collection `Activity { actor, type, track, target }` écrite au moment de l'action. Calculer le fil uniquement à partir des pistes ne donne pas la date d'un passage en public ni celle d'un partage : `createdAt` est la date d'upload, et `updatedAt` change à chaque modification. Le journal n'est jamais modifié. Les événements devenus invalides (piste supprimée, redevenue privée, partage arrêté, ami retiré) sont filtrés à la lecture.
- **Tests** : les fonctions de filtrage et de validation sont extraites dans `backend/src/tracks/query.js` et testées sans base de données. Les routes sont testées en HTTP avec des doublures (`mock.method`) des méthodes Mongoose, ce qui permet de lancer `npm test` sans MongoDB Atlas. Côté Angular, on utilise Vitest avec `HttpTestingController`.

## 4. Découpage du travail

1. **Étape 1 : visibilité public/privé et recherche** (F1 à F4). Terminée (PR #2).
2. **Étape 2 : amis et partage révocable** (F5, F6). Terminée (PR #3). Modèle `Friendship`, routes d'invitation, d'acceptation et de suppression, page `/friends`, `sharedWith`, routes de partage et de retrait, panneau « Partager », onglet « Partagées avec moi ».
3. **Étape 3 : activité des amis** (F7). Terminée (PR #4). Journal `Activity` écrit lors des publications et partages, et route `GET /api/activity` qui filtre à la lecture. Le fil est affiché dans Découvrir.
4. **Étape 4 : finitions.** Recherche avancée (F8 : format, tri, propriétaire), faite dans la PR suivante. Restent les compléments au `REPORT.md` et les captures Network.

5. **Appli orientée musique : fiche musicale** (choix de l'équipe parmi 4 idées : fiche musicale, lecteur de pratique, playlists, journal de pratique). Tonalité, BPM, style et niveau sur chaque piste, modifiables, affichés et filtrables. Elle sert de base aux idées suivantes : par exemple, le métronome du lecteur de pratique pourra se caler sur le BPM. **Retirée après test** (voir étape 7).

6. **Appli orientée musique : lecteur de pratique.** Il donne un effet audible à la fiche : ralentissement sans changer la hauteur (`preservesPitch`), boucle A-B vérifiée à chaque image, métronome Web Audio réglé sur BPM de la fiche × vitesse, et lecture avec décompte. Composant réutilisé dans Backing tracks et Découvrir, sans changement d'API. Limite : le métronome a le bon tempo mais n'est pas aligné sur les temps de l'enregistrement.

7. **Retrait de la fiche musicale.** Après avoir testé le lecteur, l'équipe a jugé que la fiche n'apportait rien à l'usage. Tonalité, BPM, style et niveau sont retirés du modèle, de l'API, des formulaires et des filtres. Le métronome du lecteur garde un tempo saisi à la main.

8. **Retrait du métronome et du décompte.** Sans la fiche, le métronome demandait de connaître et de saisir le tempo de chaque piste, et l'équipe ne pouvait pas justifier son intérêt. Le lecteur garde uniquement la vitesse (sans changer la hauteur) et la boucle A-B.

9. **Piano : créer son propre morceau.** Une page `/piano` avec 17 touches (Do4 à Mi5), jouables à la souris ou au clavier. On enregistre l'instant d'appui et de relâchement de chaque touche, puis on recrée le son dans un `OfflineAudioContext`, on l'encode en WAV et on l'envoie avec la route d'upload existante. La nouvelle piste se comporte comme les autres (privée/publique, partage). Aucune modification du backend.

10. **Music Diary : carnet de création musicale.** Le site est réorienté autour de projets musicaux (statut Idée, En cours ou Terminé, genre facultatif) qui contiennent des versions V1, V2, V3… Une version est une piste existante avec un projet, un numéro et une note. Elle réutilise donc l'upload, la lecture, la visibilité, le partage et le fil d'activité. Pages : Mon carnet, Mon projet (historique daté) et Découvrir (« Nuit à Sophia · V3 », recherche par titre, projet ou genre). Une version peut aussi venir du Piano. Le projet reste privé, et seule une version peut être publiée.

11. **Mélange : enregistrer par-dessus une version.** Depuis un projet, le piano joue une version en fond (la dernière par défaut, ou « piano seul »). Le fichier final mélange cette version et le piano, dans un `OfflineAudioContext`. La nouvelle version garde `baseVersionId`, que le serveur vérifie (même projet, même propriétaire). L'historique affiche « V1 + piano ».

12. **Nouvelle interface « carnet de musique ».** Passe de design sur toutes les pages, sans changer les fonctionnalités : papier crème, encre bleu marine, titres à empattements, palette en variables CSS. Sur la page d'un projet, deux actions visibles par version et les autres dans un menu « ⋯ », formulaire d'ajout et outils de pratique repliables (balise `<details>`).

13. **Refonte « carnet de studio contemporain ».** Les grands bandeaux sont remplacés par des en-têtes compacts (titre et action principale sur la même ligne). Barre latérale sur ordinateur, menu compact sur mobile, page active signalée par `aria-current`. Ivoire, encre, vert forêt et terracotta ; Instrument Serif et DM Sans. Frise pour les versions, lignes compactes pour les pistes, console sombre pour le piano. Présentation uniquement : routes, API et droits inchangés.

14. **Studio musical de nuit.** Fond nuit, lavande pour la lecture et la navigation, corail réservé à l'enregistrement ; Bricolage Grotesque et DM Sans. Mon carnet : pochettes au motif CSS calculé à partir de l'identifiant du projet. Projet : versions en clips sur une piste, sélection et lecture séparées, panneau de détail. Mini-lecteur fixe (le lecteur de pratique existant) avec progression cliquable et égaliseur qui s'arrête en pause. Piano : quatre boutons de transport qui suivent l'état, voyant corail et chronomètre. Présentation uniquement : routes, API et droits inchangés.

15. **Commentaires sur les morceaux partagés.** Un ami peut commenter une piste ou une version partagée avec lui (ou publique). Le propriétaire lit les commentaires sous la version, dans son projet, et voit « X a commenté » dans son fil. Le serveur réutilise la règle d'accès de l'écoute (`readableTrackFilter`) : arrêter le partage coupe aussi l'accès aux commentaires. L'auteur et le propriétaire peuvent supprimer un commentaire.

16. **Enregistrer au micro.** Page Micro : `getUserMedia` + `MediaRecorder`, vumètre (`AnalyserNode`), réécoute, puis conversion en WAV dans le navigateur (`decodeAudioData`, `OfflineAudioContext`, `encodeWav` du piano) pour réutiliser les routes d'upload existantes. Le mémo devient une version d'un projet (souvent la V1) ou un fichier. Refus du micro expliqué.

17. **Favoris.** ❤ sur les morceaux publics ou partagés avec moi (pas les miens), onglet « Mes favoris » dans Découvrir. Modèle `Favorite` avec index unique (utilisateur, piste) et ajout idempotent (`upsert`). L'accès est revérifié à chaque lecture : un favori dont la piste n'est plus accessible disparaît.

18. **Notifications.** Badge du lien « Notifications » (point sur le bouton Menu en mobile) : invitations en attente, pistes partagées avec moi, commentaires sur mes pistes. Calculées à partir de `Friendship` et du journal `Activity`, sans nouvelle collection ; seul `notificationsSeenAt` est stocké sur l'utilisateur. Ouvrir la page marque tout comme lu.

Chaque étape fait l'objet d'une branche, de tests unitaires et d'une mise à jour de `REPORT.md`.
