# Architecture de Frostvale

Le navigateur et le serveur utilisent des modules JavaScript ES. Node.js sert les modules et les données sur le même port que WebSocket. Three.js est lu depuis le paquet installé. Aucun outil de compilation intermédiaire, service de compte ni stockage ne participe à la partie.

## Flux de jeu

1. Le client affiche le village, les portraits et le héros personnalisable. Le formulaire ouvre une connexion et envoie `join`. Le serveur contrôle les places disponibles, le nom, les indices de race et de classe et la couleur. Il attribue l’identifiant de la connexion.
2. Chaque client envoie une direction, une orientation, un numéro de séquence et les intentions de saut. Il envoie séparément le ciblage automatique, les compétences, les messages et la demande de réapparition. La position et les points de vie ne figurent jamais parmi les commandes de mouvement.
3. À chaque pas de 40 ms, le serveur applique déplacements, gravité et collisions. Il vérifie portée, visibilité, ressource, temps de recharge et état de vie, simule les monstres puis distribue les gains. Le temps du monde avance à ce même rythme.
4. Le serveur compare les états publics quantifiés avec le dernier envoi à chaque destinataire. Il transmet les entités modifiées dans un rayon de 130 m, les identifiants sortis du rayon, l’heure et les compteurs. Les événements ponctuels indiquent dégâts, effets et niveaux. Le chat est global.
5. Le client rejoue jusqu’à 200 ms d’entrées non acquittées pour le héros local, corrige sa position vers celle du serveur et lisse les entités distantes. La caméra teste le segment entre son point de visée et sa position souhaitée. Le moteur mesure l’aller-retour par messages ping et pong.
6. La fermeture d’une connexion supprime le personnage. Le monde continue tant que le processus reste actif. Un redémarrage recrée le terrain avec la même graine et remet les données de partie à zéro.

## Modules

| Fichier ou dossier | Rôle |
| --- | --- |
| server/index.js, http.js | Connexions, origine, limites, détection des déconnexions, fichiers autorisés |
| server/sim.js, data.js | Cycle du monde, validation des intentions, création et statistiques |
| server/actors.js, combat.js | Gravité, mouvement, poursuite, attaque, compétences, attribution d’XP |
| server/commands.js, replication.js | Commandes de développement et sérialisation des états publics |
| shared/world.js | Relief, génération déterministe, grille spatiale et collisions partagées |
| client/world.js, client/world/ | Découpage en secteurs, géométrie, maisons, points de repère et éclairages locaux |
| client/models.js, entities.js | Modèles articulés, animation, interpolation, sélection et effets |
| client/control.js, network.js | Entrées, prédiction, caméra et connexion WebSocket |
| client/creation.js, hud.js, icons.js | Création, portraits, mini-carte, interface et menu |
| client/main.js, sky.js | Boucle graphique, états de session, ciel, neige et cycle lumineux |

## Réglages

Modifiez les JSON dans `config/`, puis redémarrez le serveur et rechargez les clients. Les distances sont en mètres, les durées en secondes et les orientations en radians. X pointe vers l’est et Z vers le sud. Les indices de tableaux commencent à zéro.

| Fichier | Principaux paramètres |
| --- | --- |
| game.json | Lieu de départ, mouvement, gravité, critiques, poursuite, régénération, horloge |
| server.json | Port, cadence, capacité, portée de réplication et débit des messages |
| world.json | Taille, graine, régions, positions des bâtiments, habitants, arbres et feux |
| races.json, classes.json | Libellés, points de vie, ressources et attaque de base |
| skills.json | Trois entrées par classe, coût, dégâts, portée, recharge et effets |
| monsters.json, spawns.json | Profils des espèces et triplets [espèce, X, Z] |
| experience.json | Seuils successifs et améliorations par niveau |
| graphics.json | Trois profils de résolution, profondeur de vue, neige et ombres |

Les secteurs du terrain mesurent 64 m. Les secteurs visibles sont générés à la demande puis conservés en cache. Arbres et rochers partagent des géométries instanciées. Le relief et les obstacles restent disponibles au serveur, indépendamment de la caméra. Le client regroupe les surfaces statiques par matériau et les surfaces animées par articulation.

## Points d’extension

- Remplacer un héros par un modèle glTF dans `model` et adapter `animate`. Conserver l’origine aux pieds, la face vers +Z et la hauteur dans `userData.height`. Le serveur traite uniquement des données logiques.
- Pour une classe ou une espèce, fournir les données JSON, les règles particulières du combat ou de l’IA, puis associer visuels et icônes. Les modèles et certaines mécaniques spécifiques utilisent actuellement les indices des tableaux.
- Pour une région, synchroniser relief et obstacles dans le module partagé, puis intégrer les nouveaux décors dans les secteurs du client. Vérifier les trajets avec des entrées normales.
- Les futures fonctions de groupe, d’équipement et de progression durable relèveraient du serveur. Filtrer les champs publics dans `replication.js` et tester les nouvelles règles avant de les exposer dans l’interface.
