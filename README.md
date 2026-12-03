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





