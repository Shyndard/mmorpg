# Frostvale

Prototype de jeu de rôle 3D multijoueur pour navigateur. Un serveur autoritaire réunit jusqu’à dix personnes dans la même vallée. Chaque personnage appartient à une connexion WebSocket. Aucune sauvegarde, aucun compte, aucun mode hors ligne.

## Démarrer une partie

Sur **une seule machine hôte**, installez Node.js 22.12 ou plus récent avec npm. Décompressez l’archive, ouvrez le dossier contenant `package.json` dans un terminal et lancez les deux commandes suivantes.

```sh
npm install
npm run dev
```

La première commande télécharge les dépendances. Laissez le terminal ouvert pendant la partie. Le serveur fournit aussi le client, le moteur 3D et les polices.

1. Sur la machine hôte, ouvrez [localhost:3000](http://localhost:3000) dans un navigateur récent avec WebGL 2 et accélération graphique.
2. Sur les autres ordinateurs du **même réseau local**, ouvrez l’adresse indiquée par la ligne « Réseau local » du terminal, par exemple `http://192.168.1.25:3000`. Si plusieurs adresses apparaissent, utilisez celle de l’interface qui relie les joueurs. Les invités ont seulement besoin de leur navigateur.
3. Choisissez des pseudonymes différents puis cliquez sur « Entrer dans le monde ». Le premier joueur peut explorer pendant que les autres arrivent. Pour un essai sur une machine, utilisez deux fenêtres côte à côte avec des noms différents.
4. Appuyez sur Entrée pour vous parler. Les personnages apparaissent côte à côte près de la fontaine. Chaque joueur voit le même cycle de 12 minutes et les mêmes ennemis.

Une actualisation ou une coupure de connexion supprime le héros. La mort permet de revenir au village en conservant le niveau. Arrêtez le serveur avec Ctrl+C pour réinitialiser intégralement le monde.

Le port TCP 3000 doit être joignable sur le réseau privé. Le prototype utilise HTTP et WebSocket sans authentification. Réservez-le à un réseau de confiance. Il ne comprend aucun hébergement public. `HOST` et `PORT` permettent de changer l’adresse d’écoute et le port.

## Première expédition

Depuis Fort-Givre, contournez la fontaine par la droite puis reprenez la route du nord. Les premières marmottes se trouvent à environ 45 m du départ. Le nord est en haut de la mini-carte. Les points rouges indiquent les ennemis, les points jaunes les habitants et les points turquoise les autres joueurs.

Pour combattre ensemble, ciblez la même créature, entrez à portée et attaquez tous les deux. Chaque participant vivant ayant infligé des dégâts durant les 16 dernières secondes dans un rayon de 40 m à la mort de la cible gagne la récompense complète. Atteignez le niveau 5 en affrontant ensuite les sangliers, loups, gobelins et golems.

| Classe | Ressource | Touche 1 | Touche 2 | Touche 3 |
| --- | --- | --- | --- | --- |
| Guerrier | Rage | Frappe brutale | Charge | Tourbillon |
| Mage | Mana | Projectile incandescent | Éclat de givre | Onde glaciale |
| Voleur | Énergie | Entaille rapide | Coup sournois | Sprint |

L’auberge est à l’ouest de la place, au point (-10, -8). Son entrée donne sur la place. Le pont vers le lac se trouve à l’est, les ruines à l’ouest et la mine au-delà de la forêt, tout au nord. Le relief continue jusqu’aux limites du monde de 1 km². Les lieux et les rencontres se concentrent sur les axes principaux.

## Commandes

| Action | Commande |
| --- | --- |
| Avancer, se décaler, reculer | Z, Q, D, S ou W, A, D, S |
| Marcher, sauter, course automatique | Maj maintenue, Espace, Verr Num |
| Regarder autour du héros | Glisser avec le bouton gauche |
| Orienter le héros | Glisser avec le bouton droit |
| Avancer à la souris | Maintenir les deux boutons |
| Zoom | Molette |
| Cibler ou passer à l’ennemi suivant | Clic gauche ou Tab |
| Attaque automatique ou saluer un habitant | Clic droit |
| Compétences | 1, 2, 3 ou icônes de la barre |
| Ouvrir le chat puis envoyer | Entrée |
| Fermer, annuler le ciblage, ouvrir le menu | Échap |
| Mesures de rendu et de réseau | F3 |

Le menu permet de régler les graphismes et de retrouver les commandes. Ouvrez [le profil faible](http://localhost:3000/?quality=0) pour démarrer avec une résolution réduite et sans anticrénelage. Les profils 1 et 2 activent respectivement les réglages moyen et élevé. Le menu laisse la partie en cours.

## Outils de développement

Sur la machine hôte, avec une connexion directe à localhost ou 127.0.0.1, entrez ces commandes dans le chat. Fixez la variable d’environnement `FROSTVALE_DEV` à `0` avant le démarrage pour les désactiver.

| Commande | Effet |
| --- | --- |
| `/teleport 0` à `/teleport 4` | Village, forêt, lac, ruines, mine |
| `/teleport -10 -8` | Aller aux coordonnées X et Z si elles sont accessibles |
| `/level 5` | Choisir le niveau, de 1 à 5 |
| `/heal` | Restaurer la vie et la ressource |
| `/spawn 0` à `/spawn 4` | Faire apparaître un monstre, de la marmotte au golem |
| `/time 22` | Régler l’heure de tous les joueurs |
| `/god` | Basculer l’invincibilité du personnage local |

## Tests

```sh
npm test
npx playwright install chromium
npm run test:browser
```

Les tests démarrent leurs propres serveurs temporaires. Chromium est requis uniquement pour la suite Playwright. La variable `CHROMIUM_PATH` permet d’utiliser un exécutable existant. Consultez PROGRESS.md pour les vérifications, ARCHITECTURE.md pour les données et le protocole et ASSETS.md pour les ressources.
