PERSONAL CLOUD

Ce projet est open source, libre à vous de le récupérer et de l'adapter à vos envies.

Personal cloud a pour but de donner un accès simple pour vous ou à vos proche à un poste informatique.
Vous installer le répertoire sur un de vos postes (qui doit être allumé et connecté à internet)
Vous ou vos proches peuvent se connecter et accéder aux disques du poste et y copier/récupérer dossiers et fichiers.
Vous pouvez aussi vous servir de l'app pour regarder vos photos et vidéos directement depuis le naviguateur.

1- Télécharger le projet.

Depuis un terminal avec git clone 

2- Créer vos variables

Créer un fichier `.env` dans `back` :

```env
AUTH_USERNAME=votre_identifiant
AUTH_PASSWORD=votre_mot_de_passe_fort
FRONTEND_URL=https://adresse-de-votre-front
```

Choisissez un identifiant et un mot de passe forts et gardez ce fichier secret.
Un seul compte est disponible. Les jetons expirent après une heure, sont révoqués
à la déconnexion et ne survivent pas au redémarrage du backend.

Créer un fichier `.env` dans `front` :

```env
VITE_BACK_URL=https://adresse-de-votre-back
```

Ne placez jamais les identifiants dans le `.env` du front : ses variables sont
visibles dans le navigateur. Utilisez HTTPS pour le front et le backend, et
protégez l'accès exposé à Internet contre les tentatives de connexion répétées
(par exemple avec un proxy limitant les requêtes).

3- Créer une redirection Nat ou un tunnel

utiliser des services comme cloudfare, ngrok, nginx (localTunnel est possible mais une modification des headers des requêtes devra être faite) pour créer un tunnel qui expose un port de votre poste pour le back et 1 pour le front

vous pouvez utiliser aussi un certificat auto-signé, certbot avec une redirection nat de votre box.

n'oubliez pas de configurer `FRONTEND_URL` dans le `.env` du back pour les CORS.

### Fichiers et performances

- Les dossiers sont limités aux disques détectés par le serveur. Les chemins
  contenant `..`, les liens symboliques qui sortent du disque choisi et les
  points de montage d'un autre système de fichiers sont refusés. Cette
  vérification ne remplace pas une isolation système contre des modifications
  concurrentes par d'autres processus locaux. **Cela ne limite pas l'accès à certains dossiers du disque** : par
  exemple, si `/` est accessible, tous les fichiers accessibles au compte du
  serveur sur ce disque peuvent l'être aussi. Utilisez un compte système aux
  droits restreints et ne partagez pas les identifiants.
- Les miniatures sont générées côté serveur et conservées dans le dossier
  temporaire du système (`personalcloud-thumbnails-<uid>`). Elles sont
  demandées uniquement pour les éléments visibles ; les chargements devenus
  inutiles sont annulés lors du défilement. Elles sont régénérées si la taille
  ou la date de modification de l'original change.
  HEIC/HEIF est pris en charge pour les aperçus ; leur décodage est limité aux
  fichiers de 100 Mio. Les aperçus sont limités à 250 mégapixels pour éviter
  une consommation excessive de mémoire. Le téléchargement conserve le fichier
  original.
- Les miniatures vidéo (MP4, MOV, MKV, WebM et OGG vidéo) utilisent la première
  image décodable et le même cache. FFmpeg est téléchargé par `ffmpeg-static`
  lors de `npm install` ou `npm ci` dans `back` : réinstallez les dépendances
  sur le serveur cible plutôt que de copier `node_modules` depuis une autre
  plateforme. Le binaire fourni peut être ancien ; pour utiliser une version
  maintenue, définissez `FFMPEG_BIN` avec le chemin absolu de votre exécutable
  FFmpeg. Le paquet et ses binaires sont distribués sous leurs licences
  respectives ([ffmpeg-static](https://github.com/eugeneware/ffmpeg-static)).
  Les vidéos sans piste image ou non décodables restent accessibles avec une
  icône de lecture, sans miniature.
- Les vidéos compatibles avec le navigateur sont lues par plages HTTP. Les
  liens de lecture contiennent un accès temporaire : ne les partagez pas.
  La lecture cesse d'être autorisée lorsque la session expire ou est révoquée.
- Les fichiers sont envoyés par blocs de 4 Mio, avec deux fichiers simultanés
  au maximum. La taille maximale est de 20 Gio par fichier. Un fichier portant
  un nom déjà présent est conservé sous un nouveau nom, sans écrasement.
  Les importations de dossiers conservent leur arborescence.
- Après une interruption ou un rechargement, reconnectez-vous si nécessaire et
  sélectionnez à nouveau les mêmes fichiers dans le **même navigateur** et
  vers le même dossier. Les blocs déjà reçus sont vérifiés avant la reprise.
  Effacer les données du navigateur empêche de retrouver le transfert. HTTPS
  (ou localhost) est nécessaire pour la vérification des blocs.
- Les transferts inachevés sont conservés dans `.personalcloud-uploads` à
  l'intérieur du dossier de destination. Ils ne sont pas supprimés
  automatiquement. Pour récupérer leur espace, supprimez manuellement ce
  dossier uniquement lorsque tous ses transferts sont terminés ou abandonnés ;
  les transferts non terminés ne pourront alors plus être repris. Le cache des
  miniatures peut également être supprimé lorsqu'aucune génération n'est en
  cours ; il sera recréé. Prévoyez un espace disque suffisant.
- La finalisation utilise des liens physiques pour éviter les écrasements :
  le système de fichiers de destination doit les prendre en charge. Les ZIP
  refusent les dossiers contenant des liens symboliques et sont encore
  assemblés en mémoire. Configurez les limites de taille et les délais de votre
  éventuel proxy en conséquence.

Sur iOS, l'import reste une sélection manuelle depuis le navigateur : cette
application web ne synchronise pas automatiquement la photothèque en
arrière-plan et ne supprime pas les photos de l'appareil.

4- build et déployer

Pour le front lancer npm run build

depuis le dossier dist, installer g-serve 

npm install -g gserve

gserve --port MON_PORT

pour le back

lancer 

npm run build

puis

npm run start:prod





