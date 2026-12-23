# Architecture de Frostvale

Le navigateur et le serveur utilisent des modules JavaScript ES. Node.js sert les modules et les données sur le même port que WebSocket. Three.js est lu depuis le paquet installé. Chaque joueur est enregistré dans `save/`. En l’absence de configuration Authentik, le nom du héros identifie le fichier de sauvegarde. L’image Docker écoute sur le port 8080, répond à `GET /healthz` et, lorsque `FROSTVALE_PRODUCTION=1`, refuse de démarrer sans Authentik et une URI de redirection HTTPS. Le workflow GitHub publie cette image sur GHCR puis la déploie sur CapRover. Une seule instance est prévue. Le volume `/app/save` conserve les héros; le monde, les groupes, les guildes et le marché restent en mémoire.

## Flux de jeu

1. Si Authentik est configuré, le client demande une session OIDC avant d’afficher le formulaire. Le serveur vérifie le flux Authorization Code avec PKCE et exige une session valide pour ouvrir ou conserver une connexion WebSocket. Le client demande ensuite `GET /character` : avec Authentik, la session désigne le compte; sans Authentik, le nom retenu par le navigateur est passé en paramètre. Si une sauvegarde existe, l’écran montre le nom, la race, la classe, le niveau et l’or du héros, sans choix de race, de classe ni de nom. Sinon, le pseudonyme `preferred_username` vérifié est proposé dans le formulaire de création, où le joueur peut le modifier. Le formulaire envoie ensuite `join`; le serveur contrôle les places disponibles, le nom, les indices de race et de classe et la couleur. Une sauvegarde déjà présente impose le nom et l’apparence enregistrés. Il attribue l’identifiant de la connexion. Pour le moment, chaque héros qui rejoint la partie reçoit le rôle de maître du jeu.
2. Chaque client envoie une direction, une orientation, un numéro de séquence et les intentions de saut. Il envoie séparément le ciblage automatique, les compétences, les messages et la demande de réapparition. La position et les points de vie ne figurent jamais parmi les commandes de mouvement.
3. À chaque pas de 40 ms, le serveur applique déplacements, gravité, nage et collisions. Il vérifie portée, visibilité, ressource, temps de recharge et état de vie, simule les monstres puis distribue les gains. Le temps du monde avance à ce même rythme. Les créatures aquatiques restent dans l’eau.
4. Le serveur compare les états publics quantifiés avec le dernier envoi à chaque destinataire. Il transmet les entités modifiées dans un rayon de 130 m, les identifiants sortis du rayon, l’heure et les compteurs. Les événements ponctuels indiquent dégâts, effets et niveaux. Le chat est global par défaut et s’affiche avec le nom du joueur. Les commandes `/p` et `/g` limitent les destinataires au groupe ou à la guilde; ces messages, ainsi que les annonces du maître du jeu, portent alors `[Groupe]`, `[Guilde]` ou `[Annonce]`. Les messages système, quêtes comprises, arrivent par `log` avec un canal d’origine tel que `Quête`, `Sac` ou `Maître du jeu`, affiché en préfixe.
5. Le client rejoue jusqu’à 200 ms d’entrées non acquittées pour le héros local, corrige sa position vers celle du serveur et lisse les entités distantes. La caméra teste le segment entre son point de visée et sa position souhaitée. Le moteur mesure l’aller-retour par messages ping et pong.
6. La fermeture d’une connexion sauvegarde le personnage dans `save/`, puis le retire du monde. Toutes les minutes, le serveur réécrit aussi les joueurs connectés. À la connexion suivante, le fichier correspondant au compte Authentik, ou au nom du héros sans Authentik, restaure l’apparence, le niveau, l’expérience, la vie, la position et le profil. Le monde continue tant que le processus reste actif. Un redémarrage recrée le terrain avec la même graine; les groupes, les guildes et le marché repartent à zéro.

## Modules

| Fichier ou dossier | Rôle |
| --- | --- |
| server/index.js, http.js, auth.js, save.js | Connexions, origine, sessions OIDC Authentik facultatives, résumé du héros sauvegardé, fichiers autorisés et sauvegardes joueur |
| server/sim.js, data.js | Cycle du monde, validation des intentions, création et statistiques |
| server/actors.js, combat.js | Gravité, mouvement, poursuite, attaque, compétences, attribution d’XP |
| server/woodcutting.js, client/cutting.js | Réservation des ressources, cadence, validation des gestes et affichage de la jauge |
| server/progression.js, economy.js, fishing.js, market.js, gear.js | Profils de session, récompenses, transactions, équipement et lots des joueurs |
| server/social.js, housing.js, shared/social.js | Invitations, droits, contrats, coffre, maison de guilde et états privés |
| server/familiars.js, raid.js, gm.js | Familiers, soins chez Joël, méga-boss, phases d’attaque et maître du jeu |
| client/social.js, atlas.js, ui.js, adventure.css, mobile.js | Fiches du groupe, guilde, carte, carnet et commandes tactiles |
| shared/rules.js, items.js, equipment.js, professions.js, harvest.js, raid.js | Niveau maximal, XP, talents, objets, équipement, métiers, qualité de récolte et zones du méga-boss |
| client/book.js, catalog.js, book.css, menus.css, world/resources.js | Carnet, ateliers, équipement, familiers, récoltes et alertes de boss |
| server/commands.js, gm.js, replication.js | Commandes de développement, actions du maître du jeu, culling des entités lointaines et sérialisation |
| shared/world.js | Relief, génération déterministe, grille spatiale et collisions partagées |
| client/world.js, client/world/ | Découpage en secteurs, géométrie, maisons, transparence du bâtiment occupé, points de repère et éclairages locaux |
| client/models.js, entities.js | Modèles articulés, animation, interpolation, sélection et effets |
| client/control.js, network.js | Entrées, prédiction, caméra et connexion WebSocket |
| client/creation.js, hud.js, icons.js | Création ou fiche du héros existant, portraits, mini-carte, interface et menu |
| client/main.js, sky.js, graphics.js | Boucle graphique, états de session, ciel, neige, cycle lumineux et profil graphique actif |
| Dockerfile, compose.yaml, .github/workflows/caprover.yml | Image de production, tests au build, publication GHCR et déploiement CapRover |

## Réglages

Modifiez les JSON dans `config/`, puis redémarrez le serveur et rechargez les clients. Les distances sont en mètres, les durées en secondes et les orientations en radians. X pointe vers l’est et Z vers le sud. Les indices de tableaux commencent à zéro.

| Fichier | Principaux paramètres |
| --- | --- |
| game.json | Lieu de départ, mouvement, nage, gravité, critiques, poursuite, régénération et horloge |
| server.json | Port, cadence, capacité, portée de réplication, débit des messages, dossier et intervalle de sauvegarde |
| fishing.json, rewards.json | Espèces, habitats, poids, tailles, paliers, raretés, chances de butin, recyclage et bonus de panoplie |
| social.json | Tailles des groupes et guildes, portée du partage, expiration des invitations, hall, contrats, rangs et améliorations de maison |
| zones.json | Seuils radiaux croissants depuis la fontaine, niveaux minimaux, multiplicateurs et couleurs |
| world.json | Taille, graine, régions, positions des bâtiments, habitants, arbres et feux |
| races.json, classes.json | Libellés, points de vie, ressources et attaque de base |
| skills.json | Quatre entrées par classe, coût, dégâts, portée, recharge et effets |
| monsters.json, spawns.json | Profils des espèces et triplets [espèce, X, Z] |
| experience.json | Neuf seuils d’expérience, soit un niveau maximal de 10, plus les gains de PV, de ressource et de dégâts |
| talents.json | Dix nœuds par classe, prérequis jusqu’au niveau 10 et sept passifs par classe |
| bosses.json, raid.json | Mini-boss, méga-boss, phases, motifs d’attaque et retours |
| woodcutting.json | Durée des passages, fenêtre de réussite, précision, portée, bonus jaune et rendement partiel |
| economy.json, professions.json, equipment.json, familiars.json | Prix, ateliers, arbres de métiers, équipement, recettes de forge et familiers |
| quests.json | Événements, étapes préalables, objectifs, récompenses et habitants |
| graphics.json | Quatre profils de résolution, profondeur de vue, neige, ombres, éclairages locaux et détail des arbres |
| graphics-custom.json | Bornes du profil Personnalisé : résolution, vue, flocons, lumières et détail des arbres |
| auth.json | Durée des sessions et des états OIDC, délai des requêtes Authentik, compte maître du jeu et accès temporaire ouvert à tous |

Le fournisseur OIDC, l’identifiant, le secret et l’URI de retour Authentik sont fournis par variables d’environnement documentées dans README.md. Les secrets ne sont pas enregistrés en configuration.

Les secteurs du terrain mesurent 64 m. Les secteurs visibles sont générés à la demande puis conservés en cache. Arbres et rochers partagent des géométries instanciées. Le relief et les obstacles restent disponibles au serveur, indépendamment de la caméra. Le client regroupe les surfaces statiques par matériau et les surfaces animées par articulation. Chaque maison possède ses propres matériaux. Lorsque le héros entre dans un bâtiment, le toit et les murs situés du côté de la caméra se masquent; les autres maisons restent intactes. À la sortie, murs et toit réapparaissent. Pour la maison de guilde, le client remplace la façade par un intérieur dont les quatre murs sont masqués individuellement selon la même règle de caméra.

Les identifiants `f0` à `f4398` reprennent les indices des sapins générés par la graine actuelle. Le serveur cherche les arbres voisins dans une grille de pas `server.treeRange` et suit séparément les ressources en repousse. À moins de 12 m, le client remplace une instance de forêt et son ombre par un modèle interactif. Les souches sont répliquées même au-delà de cette portée, pour garder la forêt cohérente à distance. Le retour de l’instance se fait à la sortie du rayon ou à la repousse.

## Vie sociale et combats

Le client désigne une cible adverse par `pvp: true` dans les messages `auto` et `skill`. Le serveur vérifie la portée et la ligne de vue, puis contrôle à nouveau les alliances et la protection à l’impact. Les familiers restent cantonnés au combat contre les monstres. Le serveur ne traite jamais la mort d’un joueur comme celle d’un monstre.

La frontière de Fort-Givre est partagée avec les cartes via `inTown` et `cityRadius`. Les coups entre joueurs impliquant une position en ville déclenchent `wantedUntil` sur l’attaquant. Le serveur assigne un garde disponible par menace, avec une préférence pour la poursuite déjà engagée. Les trajets directs utilisent les collisions partagées. En présence d’un obstacle, `server/guards.js` cherche un détour en largeur sur une grille d’un mètre. Les postes, dégâts, vitesses, durées et marge de poursuite figurent dans `config/defense.json`. Les gardes sont invulnérables et visibles à la distance des habitants.

Le serveur traite `social` pour `party` et `guild`. Une invitation désigne un émetteur et une équipe précise. À l’acceptation, le serveur revérifie les droits, la capacité et le délai. La fondation et la validation des contrats exigent une interaction possible avec Solveig. L’état `social` regroupe le répertoire public et les affiliations et invitations du destinataire. Seuls les partenaires du groupe reçoivent les positions et jauges distantes dans `allies`. Les deux états sont envoyés sur changement.

À la mort du monstre, deux ensembles distincts dédupliquent les bénéficiaires d’XP et les guildes participantes. Les gains individuels et la progression des quêtes personnelles restent liés à la participation directe. Les contrats comptent les événements validés par le serveur. Une valeur de −1 marque un contrat payé. La disparition du dernier membre supprime l’équipe.

Le message `house` gère les dons, les achats, les affectations, les transferts et l’entrée dans la maison. Chaque guilde n’achète qu’une maison. Le serveur dérive la clé d’instance de l’identifiant de guilde. Chaque maison réutilise la même géométrie et les mêmes collisions. Seule la porte extérieure autorise l’entrée. Au portail, **E** envoie directement le héros dans la maison de sa guilde. La distance entre instances est infinie pour la réplication, le combat et l’XP. La carte des alliés indique la porte lorsqu’un membre se trouve dans la maison de guilde. Les sorties et exclusions ramènent le héros à la porte. Seuls les occupants autorisés reçoivent le contenu des coffres. Le dernier départ de la guilde libère sa maison.

La fonction partagée `dangerTier` classe la position d’apparition dans un anneau de difficulté. Le serveur calcule le niveau, la vie et les dégâts, puis réplique le palier pour que le client utilise le même calcul d’XP. La carte et la mini-carte utilisent les mêmes seuils. Si le niveau de la zone dépasse celui du héros d’au moins 4, `tooDangerous` affiche un bandeau « Trop dangereux » et marque le secteur sur la carte. Les maisons de guilde n’affichent pas cet avertissement.

Le message `gm` porte une action d’administration. Le serveur l’accepte seulement si le joueur a reçu le rôle de maître du jeu. Les actions couvrent l’annonce, l’heure, les soins collectifs, le passage de tous les héros connectés au niveau maximal, l’invincibilité, le retour au village, l’apparition d’une créature, la téléportation, le rappel d’un joueur et l’exclusion. `levelAll` fixe le niveau à `maxLevel`, remet l’expérience à zéro, restaure les statistiques et prévient chaque héros.

## Progression et transactions

La propriété privée `profile` de `state` est envoyée au propriétaire à la création et après modification. Elle regroupe sac, or, talents, compteurs de quêtes, expérience des métiers, carnet de pêche, équipement, consommable de la barre et familier. Un compteur à −1 signifie que la récompense a déjà été versée. Les indices de quête et de talent correspondent aux positions dans les fichiers de configuration. Les identifiants n0 à n6 reprennent l’ordre des habitants dans world.json.

Le niveau maximal vaut `experience.thresholds.length + 1`, actuellement 10. Chaque seuil de `experience.json` est l’XP nécessaire pour passer au niveau suivant. Au plafond, `nextXp` vaut 0 et l’XP supplémentaire est ignorée. Un passage de niveau ajoute 26 PV, 5 points de ressource maximale, 25 % de dégâts de base et un point de talent. Les nœuds de `talents.json` se débloquent aux niveaux 2, 3, 5, puis 6 à 10. Un héros de niveau 10 dispose de neuf points pour dix talents.

Le message `auto` cible un ennemi, un habitant ou une parcelle. La distance et les obstacles sont vérifiés dans `shared/world.js`. Les souches gardent une collision au sol pendant la repousse. La simulation contrôle la disponibilité des ressources. Le message `action` demande une opération individuelle. Le serveur vérifie la vie, les prérequis, le contenu du sac et la proximité du spécialiste lorsque nécessaire. Les prix des boutiques et les gains proviennent de la configuration.

La fabrication par lot vérifie la station, la catégorie de recette, les prérequis, la quantité entière et tous les coûts avant de débiter le sac. Le recyclage consomme une pièce du sac à l’enclume. Les statistiques des panoplies sont calculées dans `shared/equipment.js` pour la simulation et les comparaisons du client.

Après un ferrage réussi, `server/fishing.js` filtre les espèces par site et heure, pondère les prises selon les découvertes, les gestes parfaits et l’appât, puis tire la longueur en centimètres. Les fiches et les récompenses de découverte sont privées. Les spécimens échangeables sont définis par espèce dans `shared/items.js`. Leur vente conserve les records du carnet.

La coupe, la moisson, la pêche et l’extraction suivent le même rythme. Le serveur réserve la ressource dans `cutter` et avance le héros à portée de son outil en respectant les collisions partagées. Pour la pêche, le héros reste à sa position et lance la ligne jusqu’à `economy.castDistance`. Les arbres dont `max(|x|, |z|) < 32` restent protégés dans le village. Le champ privé `cut` transmet au joueur le passage courant, la cible temporelle et ses résultats. Chaque commande `chop` indique l’identifiant de la récolte et le numéro de passage. Seul le premier essai du passage compte. Le serveur compare le temps simulé à la cible. Le client interpole la jauge entre deux états, en tenant compte du ping. Les joueurs alentour reçoivent la pose (`chop` pour le bois et le minerai, `reap` pour les céréales, `fish` et `landFish` pour la pêche), le mouvement de l’outil (`toolSwing`), les impacts (`woodHit`, `cropHit` ou `fishHit`) et la direction de chute. L’arrêt manuel `cancelCut`, les interruptions et la déconnexion libèrent la ressource.

Le champ public `lots` est transmis à la connexion et à chaque changement du marché. Le dépôt retire les objets du sac. L’achat référence uniquement l’identifiant du lot. Vérifications, retrait de l’annonce et écritures dans les deux profils se font dans une même opération synchrone. La déconnexion retire les annonces appartenant à la connexion et rend les objets au sac avant d’écrire la sauvegarde. Les sessions d’authentification facultatives restent en mémoire; la progression du joueur, elle, est relue depuis `save/` à la connexion.

## Points d’extension

- Remplacer un héros par un modèle glTF dans `model` et adapter `animate`. Conserver l’origine aux pieds, la face vers +Z et la hauteur dans `userData.height`. Le serveur traite uniquement des données logiques.
- Pour une classe ou une espèce, fournir les données JSON, les règles particulières du combat ou de l’IA, puis associer visuels et icônes. Les modèles et certaines mécaniques spécifiques utilisent actuellement les indices des tableaux.
- Pour une région, synchroniser relief et obstacles dans le module partagé, puis intégrer les nouveaux décors dans les secteurs du client. Vérifier les trajets avec des entrées normales.
- Le groupe, la guilde, l’équipement, les familiers et la maison de guilde sont déjà traités par le serveur. La progression individuelle est déjà écrite dans `save/`. Les groupes, les guildes et le marché restent en mémoire. Filtrer les champs publics dans `replication.js` et tester les nouvelles règles avant de les exposer dans l’interface.
