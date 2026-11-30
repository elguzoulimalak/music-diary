# 🎵 Music Diary

**Le carnet de création musicale : on garde une idée, on la retravaille,
on entend le morceau grandir version après version.**

Projet du master MIAGE (M1), cours Technologies Web : TP1 à TP3, puis
mini-projet libre des TP4 à TP6. Il est construit par-dessus le prototype
des premiers TP (*Guitar Practice Cloud* : comptes, upload et écoute de
fichiers audio), sans le réécrire.

## 🎬 Vidéo de démonstration

▶️ **[Voir la vidéo de démonstration](https://drive.google.com/file/d/1HQJoZN6WX1iz2dXge8unfPRWjYLss1R6/view?usp=drive_link)**

<!-- Remplacer LIEN_VIDEO par le lien de la vidéo (YouTube non répertoriée, Google Drive…). -->

## Binôme

- **EL GUZOULI Malak**
- **AIT AHMED Safae**

## Le concept

Une mélodie fredonnée dans le métro, une suite d'accords trouvée au
piano… Ces idées finissent perdues dans le téléphone. Music Diary les
range dans des **projets**, et chaque nouvel essai devient une
**version** datée et commentée.

Exemple : le projet **« Nuit à Sophia »** (statut *En cours*)

| Version | Contenu | Note |
|---|---|---|
| V1 | mélodie fredonnée au micro | « Trouver un refrain » |
| V2 | V1 + piano, enregistré par-dessus la V1 | « Le refrain arrive trop tard » |
| V3 | version retravaillée, publiée | « Version à montrer aux amis » |

Chaque version est **privée par défaut**. On peut la publier, ou la
partager seulement avec des amis, qui peuvent la commenter.

## ✨ Les points les plus originaux

1. **Un historique de versions pour la musique.** Une version *est* une
   piste audio, avec en plus un projet, un numéro (V1, V2…) et une note.
   L'upload, la lecture, la visibilité et le partage existants sont donc
   réutilisés tels quels.
2. **Le piano qui joue par-dessus une version.** Sur la page Piano
   ouverte depuis un projet, la dernière version (ou une autre) joue en
   fond pendant qu'on enregistre. Le fichier final contient les deux
   (« V2 = V1 + piano »). Les notes sont rejouées puis mixées dans le
   navigateur avec un `OfflineAudioContext`, et un fichier WAV est
   produit. Le mélange se fait entièrement dans le navigateur ; le serveur vérifie seulement que la version de fond appartient au même projet.
3. **Le mémo vocal au micro.** La page Micro enregistre avec
   `getUserMedia` et `MediaRecorder` et affiche le niveau sonore. Le
   mémo est converti en WAV dans le navigateur, puis devient une version
   de projet ou un fichier. Un micro refusé affiche un message d'aide.
4. **Des droits vérifiés par le serveur.** La règle « propriétaire, ou
   piste publique, ou partagée avec moi » est écrite une seule fois et
   s'applique à l'écoute, aux commentaires et aux favoris. Quand on
   retire un partage, l'ami perd aussitôt l'accès à la piste, à ses
   commentaires et à son favori.
5. **Une vie sociale entre musiciens.** On peut inviter des amis par
   email et partager une piste de façon révocable. Les amis peuvent
   laisser des commentaires sous une version et mettre des favoris ❤.
   Un fil d'activité et un badge de notifications (invitations, partages,
   commentaires) complètent l'ensemble.
6. **Un lecteur pour travailler.** On peut ralentir la lecture de 50 %
   à 125 % sans changer la hauteur des notes, et répéter un passage en
   boucle entre deux points A et B.
7. **L'interface « studio musical de nuit ».** Les versions apparaissent
   comme des clips sur une piste. Chaque projet a une pochette générée à
   partir de son identifiant. Le mini-lecteur reste fixe en bas de
   l'écran, et le piano est présenté en console avec un voyant
   d'enregistrement. Le lavande sert à la lecture, le corail uniquement à
   l'enregistrement.

## Fonctionnalités

| Page | Ce qu'on y fait |
|---|---|
| **Mon carnet** (`/notebook`, accueil) | mes projets, filtrés par statut *Idée*, *En cours* ou *Terminé* ; mes dernières maquettes |
| **Mon projet** (`/projects/:id`) | les versions en clips, écoute, téléchargement, note de chaque version, ajout d'une version (fichier, piano ou micro), visibilité et partage, commentaires reçus |
| **Piano** (`/piano`) | 17 touches, à la souris ou au clavier AZERTY ; enregistrement, réécoute, mélange avec une version, envoi en WAV |
| **Micro** (`/micro`) | mémo vocal ; destination : un projet (nouvelle version) ou Mes fichiers |
| **Découvrir** (`/discover`) | versions publiques, onglet « Partagées avec moi », onglet « Mes favoris », recherche et filtres (format, tri, propriétaire), fil d'activité des amis, commentaires |
| **Mes fichiers** (`/tracks`) | tous mes fichiers audio, pagination, upload avec barre de progression, suppression, lecteur de pratique |
| **Amis** (`/friends`) | inviter par email, accepter, refuser, retirer un ami |
| **Notifications** (`/notifications`) | invitations reçues, morceaux partagés avec moi, commentaires sur mes pistes ; un badge dans le menu indique les non lues |
| **Profil** (`/profile`) | consulter et modifier son profil |

Les bases des TP1 à TP3 restent en place : inscription et connexion avec
JWT, guard Angular, intercepteur qui ajoute le header `Authorization`,
gestion des `401`, et upload multipart avec suivi de progression.

## Technologies

| Partie | Technologies |
|---|---|
| Frontend | Angular 22 (composants standalone, signals), TypeScript, RxJS |
| Audio dans le navigateur | Web Audio API (`OfflineAudioContext`, `AnalyserNode`), `MediaRecorder`, encodage WAV maison |
| Backend | Node.js, Express 5 |
| Base de données | MongoDB Atlas avec Mongoose |
| Authentification | JSON Web Token, bcryptjs |
| Fichiers audio | Multer, stockage sur disque (MP3, WAV, OGG, M4A, 25 Mo maximum) |
| Tests | Vitest et Angular HTTP testing (frontend), Node.js Test Runner (backend) |

## Installation et lancement

Prérequis : Node.js 22 ou plus récent, npm, une base MongoDB Atlas et un
navigateur récent.

```bash
git clone https://github.com/elguzoulimalak/music-diary.git
cd music-diary
```

### 1. Backend

```bash
cd backend
cp .env.example .env
npm install
npm start
```

Renseigner `backend/.env` avec ses propres valeurs :

```env
MONGODB_URI=******votre-cluster.mongodb.net/guitar-practice-cloud
JWT_SECRET=votre-secret-local
PORT=3000
```

Le fichier `.env` reste local et ne doit jamais être publié. L'API
répond sur `http://localhost:3000`.

### 2. Frontend

Dans un second terminal :

```bash
cd frontend-starter
npm install
npm start
```

L'application est disponible sur `http://localhost:4200`.

> **Important :** lancer le frontend avec `npm start`, qui exécute
> `ng serve --proxy-config proxy.conf.json`. Avec `npx ng serve` seul, le
> proxy n'est pas chargé et les appels `/api/...` renvoient `404`.
> Démarrer le backend avant le frontend.

Pour tester le partage, les commentaires et les notifications, créer
deux comptes et les ouvrir dans deux navigateurs (ou une fenêtre
normale et une fenêtre privée).

## Tests

```bash
cd backend && npm test             # 112 tests (Node.js Test Runner)
cd frontend-starter && npm test    # 141 tests (Vitest)
cd frontend-starter && npm run build
```

Chaque fonctionnalité du mini-projet est accompagnée de ses tests unitaires.
- Côté serveur, on teste la logique pure (droits d'accès, filtres,
  notifications) et les routes HTTP.
- Côté Angular, on teste les services, les composants et les utilitaires
  audio (enregistreur du piano, encodage WAV).

## Documentation

- [`REPORT.md`](REPORT.md) : rapport du mini-projet. Il présente chaque
  fonctionnalité avec ses choix, son implémentation, ses tests et la
  manière de la vérifier à la main.
- [`md/TP4_CONCEPTION.md`](md/TP4_CONCEPTION.md) : conception, découpage
  en étapes et répartition du travail.
- [`md/SCENARIO_DEMO.md`](md/SCENARIO_DEMO.md) : déroulé de la vidéo de
  démonstration.
- [`API_CONTRACT.md`](API_CONTRACT.md) : toutes les routes de l'API
  (pistes, projets, amis, partage, activité, commentaires, favoris,
  notifications).
- [`ATLAS_SETUP.md`](ATLAS_SETUP.md) : configuration de MongoDB Atlas.
- Sujets et rapports d'usage de l'IA des TP1 à TP3 :
  [`SUJET_ETUDIANT_TP1.md`](SUJET_ETUDIANT_TP1.md),
  [`SUJET_ETUDIANT_TP2.md`](SUJET_ETUDIANT_TP2.md),
  [`SUJET_ETUDIANT_TP3.md`](SUJET_ETUDIANT_TP3.md),
  [`RAPPORT_IA_TP2.md`](RAPPORT_IA_TP2.md),
  [`RAPPORT_IA_TP3.md`](RAPPORT_IA_TP3.md).

## Structure du projet

```text
.
├── backend/              # API Express, modèles Mongoose, tests
├── frontend-starter/     # Application Angular, tests
├── md/                   # Conception du TP4 et analyses du TP1
├── screen/               # Captures des TP1 à TP3
├── API_CONTRACT.md       # Contrat HTTP
└── REPORT.md             # Rapport du mini-projet
```

## Sécurité

- Les mots de passe sont hachés avec bcrypt, et les routes protégées
  vérifient le JWT.
- Le serveur contrôle chaque accès à un fichier, un commentaire ou un
  favori. Sans droit d'accès, il répond `404`, ce qui ne révèle même pas
  que la piste existe.
- Le mélange piano + version est vérifié côté serveur : la version de
  fond doit appartenir au même projet et au même propriétaire.
- Aucun secret n'est présent dans le dépôt : le fichier `.env` est
  ignoré par Git.
