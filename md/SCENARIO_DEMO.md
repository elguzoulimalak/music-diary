# Scénario de la vidéo de démonstration

Durée visée : 5 à 6 minutes. On montre une histoire, celle du projet
« Nuit à Sophia », plutôt qu'une liste de boutons.

## Avant d'enregistrer

1. Lancer le backend (`cd backend && npm start`), puis le frontend
   (`cd frontend-starter && npm start`).
2. Créer deux comptes : **Malak** (navigateur normal) et **Safae**
   (fenêtre privée). Les rendre amis (invitation puis acceptation).
3. Préparer un petit fichier audio (MP3 ou WAV) de quelques secondes.
4. Autoriser le micro dans le navigateur, et couper les notifications de
   l'ordinateur.
5. Outil d'enregistrement d'écran : OBS, la Xbox Game Bar (Win + Alt + R)
   ou l'outil Capture d'écran de Windows. Activer le son du système et
   du micro.

## Le déroulé

| # | Écran | Ce qu'on fait | Ce qu'on dit |
|---|---|---|---|
| 1 | Mon carnet | Présenter la page d'accueil | « Music Diary est un carnet de création musicale : chaque idée devient un projet, chaque essai une version. » |
| 2 | Mon carnet | Créer le projet « Nuit à Sophia », statut *Idée* | « Un projet a un statut : Idée, En cours ou Terminé. » |
| 3 | Micro | Enregistrer 5 secondes de mélodie fredonnée, réécouter, envoyer dans le projet avec la note « Trouver un refrain » | « Le mémo est converti en WAV dans le navigateur et devient la V1. » |
| 4 | Piano | Depuis le projet, bouton Piano : la V1 joue en fond, jouer quelques notes au clavier, arrêter, réécouter, enregistrer | « Le piano joue par-dessus la V1, et le fichier final contient les deux : V2 = V1 + piano. » |
| 5 | Mon projet | Montrer les clips V1 et V2, la date, les notes ; passer le statut à *En cours* | « On voit l'évolution du morceau, version après version. » |
| 6 | Mon projet | Écouter la V2 dans le mini-lecteur, ralentir à 75 %, poser une boucle A-B | « Le lecteur de pratique ralentit sans changer la hauteur et répète un passage. » |
| 7 | Mon projet | Partager la V2 avec Safae (elle reste privée pour les autres) | « Chaque version est privée par défaut et se partage seule. » |
| 8 | Fenêtre de Safae | Badge Notifications, ouvrir la page, puis Découvrir › Partagées avec moi : écouter, ❤ favori, laisser un commentaire | « Le serveur vérifie que Safae a le droit d'écouter et de commenter. » |
| 9 | Fenêtre de Malak | Badge Notifications (nouveau commentaire), lire le commentaire dans le projet | « Le propriétaire est prévenu et lit l'avis dans son projet. » |
| 10 | Fenêtre de Malak | Retirer le partage ; côté Safae, rafraîchir : la piste et le favori ont disparu | « Retirer le partage coupe l'accès tout de suite, y compris aux commentaires et aux favoris. » |
| 11 | Mon projet | Rendre la V2 publique ; montrer Découvrir avec la recherche | « Une version publique apparaît dans Découvrir pour tout le monde. » |
| 12 | Terminal | Lancer `npm test` côté backend et frontend, montrer que tout passe | « Chaque fonctionnalité a ses tests unitaires. » |

## Après l'enregistrement

1. Mettre la vidéo en ligne, par exemple sur YouTube en « non répertoriée »
   ou sur Google Drive en « Tous les utilisateurs disposant du lien ».
2. Remplacer `LIEN_VIDEO` dans le `README.md` par le lien.
3. Ouvrir le lien dans une fenêtre privée pour vérifier qu'il est bien
   accessible sans compte.
4. Déposer le lien du dépôt GitHub sur le LMS avant le mardi 1er décembre,
   00:00.
