# Frostvale à plusieurs milliers de joueurs

Étude technique du 27 décembre 2026 · Copie de travail issue de `63e142f`, modifications locales incluses, après retrait de l’éditeur.

**Mise à jour du 28 décembre 2026** · La [première refonte de la réplication](replication-v2.md) a été implémentée et mesurée. Les chiffres ci-dessous décrivent la version antérieure. Le banc actuel demande désormais le flux compact.

## Décision proposée

Viser **2 000 joueurs simultanés dans un même royaume**, avec un premier rassemblement de **100 combattants** puis un essai à **200**. Ces seuils sont des objectifs de validation. Les joueurs partagent les mêmes ressources, les mêmes boss, les guildes et le commerce. Plusieurs processus peuvent calculer ce monde sans créer de copies de la carte. Garder la limite publique à 10 pendant la qualification.

Pour **2 000 participants dans un même combat**, ouvrir un chantier distinct dès le prototype. La contrainte devient le nombre d’interactions locales, les informations que chaque navigateur doit recevoir et ce qu’un joueur peut lire à l’écran. Un test de 2 000 connexions réparties sur la carte ne valide pas cette promesse.

## Mesures sur le jeu actuel

Le budget est de **40 ms par cycle** pour maintenir 25 mises à jour par seconde. La médiane donne la durée centrale, le p95 la durée sous laquelle tombent 95 % des observations. Le débit est le volume JSON sortant total qu’il faudrait transporter pour tenir 25 Hz, hors protocoles. Il reste théorique quand le calcul dépasse 40 ms.

| Joueurs | Placement | Médiane (ms) | p95 (ms) | Cycles > 40 ms | Débit projeté (Mbit/s) |
| ---: | --- | ---: | ---: | ---: | ---: |
| 10 | Dispersés | 2,98 | 4,42 | 0/100 | 0,60 |
| 10 | Fort-Givre | 3,05 | 3,86 | 0/100 | 2,17 |
| 50 | Dispersés | 14,16 | 16,51 | 0/100 | 2,92 |
| 50 | Fort-Givre | 20,15 | 22,63 | 1/100 | 50,16 |
| 100 | Dispersés | 30,87 | 36,26 | 0/100 | 6,01 |
| 100 | Fort-Givre | 59,41 | 64,17 | 100/100 | 198,07 |
| 200 | Dispersés | 91,16 | 100,96 | 100/100 | 29,05 |
| 200 | Fort-Givre | 214,92 | 223,51 | 100/100 | 786,66 |
| 1 000 | Dispersés, essai court | 1 019,22 | — | 10/10 | 458,13 |

**Le premier palier réaliste à qualifier est 50 joueurs.** À 100 en ville, le volume sortant est environ 33 fois celui du scénario dispersé. À 200 en ville, il atteint 3,93 Mo par cycle pour le groupe. À 1 000 dispersés, les héros suivent en moyenne 16 autres joueurs à la fin de l’essai. Le cycle médian consomme déjà 25,5 fois le budget et la première synchronisation collective produit 96,3 Mo. Le premier cycle à 100 dispersés prend lui-même 64,5 ms, ce que le p95 après échauffement masque.

### Diagnostic CPU

Deux passages supplémentaires à 100 héros avec le profileur Node attribuent approximativement les parts suivantes aux échantillons sous `Simulation.tick`, descendants inclus. Les branches imbriquées se recouvrent.

| Scène | Résultat du profil | Conséquence |
| --- | --- | --- |
| Dispersés | 36,3 % dans `replicate`, 20,3 % dans `stepMob` | Indexer les entités pour la visibilité et les recherches de cibles. |
| Fort-Givre | 81,7 % dans `replicate`, dont une branche de `shared/stream.js` pesant 59,5 % du cycle entier | Mutualiser les mises à jour et limiter les données répétées par observateur. Une grille seule laisse tous les voisins dans la même cellule. |

À 1 000 joueurs, un passage isolé sur l’état social de tous les clients prend **120,74 ms** en médiane sur cinq passages, même sans changement de présence. Cette mesure indépendante ne se soustrait pas directement au cycle. L’annuaire représente un million de fiches construites par cycle. Un changement de présence entraîne aussi un nouvel envoi collectif.

### Données sur disque

Avec un héros par compte et aucune guilde, voici les médianes de cinq passages après création initiale des fichiers. Les lectures bénéficient potentiellement du cache local.

| Comptes | Sauvegarde de tous les comptes (ms) | Recherche d’un nom libre (ms) |
| ---: | ---: | ---: |
| 10 | 2,84 | 0,36 |
| 100 | 26,63 | 3,01 |
| 1 000 | 250,57 | 23,88 |

À 1 000, une seule sauvegarde collective occupe la boucle pendant l’équivalent de plus de six cycles. Le coût d’une recherche de nom dépend aussi des comptes hors ligne. Mesurer séparément le volume de production, les inventaires remplis et les guildes avant de choisir une solution de stockage.

## Ce que le jeu fait déjà

- [La simulation](../server/sim.js) reçoit des intentions, valide les actions, calcule les déplacements avec les collisions partagées et laisse le rendu à Three.js. Cette séparation rend possible le banc de mesure sans navigateur.
- [La réplication](../server/replication.js) quantifie les états, filtre selon la distance et l’instance puis [le protocole](../shared/stream.js) envoie les champs modifiés. Les arbres exploitent déjà une grille. Les monstres ordinaires éloignés peuvent dormir.
- [La configuration](../config/server.json) fixe 10 joueurs, 25 cycles par seconde et 60 secondes entre sauvegardes. [Le test WebSocket](../tests/sim.test.js) vérifie les dix places simultanées et le refus au-delà. Les [limites CapRover proposées](../caprover.override.yml) valent 1 CPU et 768 Mio, avec un volume local. Il faut relever les limites réelles sur l’hôte avant tout dimensionnement.

## Où le serveur dépense son temps

| Poste | Constat dans la copie étudiée | Première modification à évaluer |
| --- | --- | --- |
| Horloge | [Un seul processus](../server/index.js) gère HTTP, sessions, WebSocket, simulation et écritures. Le minuteur avance d’un pas fixe de 40 ms même lorsqu’il est en retard. | Mesurer durée par étape et retard réel. Surveiller les files avant d’admettre de nouveaux joueurs. Un retard prolongé ralentit aussi les mécaniques liées au temps simulé. |
| Visibilité | [La réplication](../server/replication.js) parcourt les observateurs pour écarter les monstres puis les entités candidates pour chaque joueur. Les caches de versions et de deltas dépendent des couples observateur–entité. | Indexer par instance et cellule. Calculer une liste candidate commune par cellule, puis filtrer exactement par portée. Publier les changements de repousse localement. |
| Combat et IA | [Les monstres](../server/actors.js), [gardes](../server/guards.js), [familiers](../server/familiars.js) et [sorts de zone](../server/combat.js) parcourent encore des collections globales. La dispersion active davantage de secteurs. | Partager la grille entre perception, agression et combat, conserver les tests de collision et les règles de portée. Répartir les recherches de cibles inactives sur plusieurs cycles. |
| Annuaire et commerce | [L’annuaire](../server/social.js) reconstruit et sérialise la liste complète pour chacun à chaque cycle, même quand aucun envoi ne suit. Chaque variation du marché rediffuse tous les lots à tous. | Maintenir une version commune, envoyer les entrées modifiées aux abonnés. Rechercher par nom et paginer les offres. Conserver les PV et positions de groupe sur un flux distinct. |
| Réseau | Les déplacements sont envoyés jusqu’à 25 fois/s. Le serveur compare les champs par destinataire, y compris les objets imbriqués. Un client avec plus de 1 Mio en attente est déconnecté au prochain envoi. | Isoler données privées, apparence et mouvements. Calculer une seule fois les champs publics modifiés par entité. Regrouper les positions remplaçables avant encodage, garantir le dernier état complet lors d’une reprise. |
| Navigateur | [Le client](../client/entities.js) masque les modèles à 68 unités alors que le serveur suit les joueurs jusqu’à 130. Il anime les personnages visibles et teste l’occultation des noms. | Séparer les données nécessaires à la carte des modèles. Limiter étiquettes, ombres et effets décoratifs. Tester les équipements simplifiés au loin et les géométries partagées. |
| Arrivées | [Les arrivées](../server/sim.js) décalent les nouveaux héros le long d’une ligne en vérifiant les autres joueurs. Augmenter la limite étend aussi la recherche de positions. | Utiliser des points praticables validés, une file d’entrée et des vagues de connexion. Tester les reconnexions simultanées à Fort-Givre. |
| Données | [Les comptes](../server/save.js) et [les guildes](../server/guilds.js) utilisent des lectures et écritures synchrones. La vérification d’un nouveau nom peut relire tout le répertoire. | Indexer les noms normalisés, déplacer les écritures hors de la boucle, sérialiser les versions par compte et par guilde. |

Le partage de listes par secteur s’inspire du [Replication Graph documenté par Epic](https://dev.epicgames.com/documentation/en-us/unreal-engine/replication-graph-in-unreal-engine). Les coûts de sérialisation sur la boucle sont documentés par [Node.js](https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop). Pour le décor et les éléments identiques, [Three.js propose InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html). Les personnages animés et leurs équipements demandent un profilage spécifique.

## Architecture proposée pour un royaume

~~~mermaid
flowchart TD
  C[Navigateurs] -->|HTTPS et WebSocket| G[Passerelles et admission]
  G --> S[Sessions et routage des personnages]
  G --> A[Simulation de Fort-Givre]
  G --> B[Simulation de Soléclat]
  G --> D[Processus de donjons et maisons]
  A <-->|Frontière et transferts| B
  A --> R[Services du royaume]
  B --> R
  D --> R
  R --> P[Présence, groupes et marché en mémoire]
  R --> E[Autorité sur inventaires, or et guildes]
  E --> F[Sauvegardes versionnées dans save/]
~~~

Le schéma montre les responsabilités cibles. Au départ, regrouper les modules dans le serveur existant et conserver `npm run dev`. Extraire un processus uniquement quand un test démontre l’intérêt de cette séparation. Amazon Games décrit une organisation proche avec points d’entrée, secteurs et transferts dans son [retour d’expérience sur New World](https://aws.amazon.com/blogs/gametech/the-unique-architecture-behind-amazon-games-seamless-mmo-new-world/). Ses chiffres matériels ne dimensionnent pas Frostvale.

### 1. Réduire les calculs dans une simulation

Commencer avec des cellules de 32 unités configurables. Une requête consulte toutes les cellules touchées par sa portée, puis vérifie la distance exacte, la ligne de vue, les permissions et l’instance. Prévoir une marge de sortie pour éviter les disparitions répétées à la frontière. Réutiliser les règles de [collision partagées](../shared/world.js). Comparer les cibles obtenues avec l’algorithme exhaustif sur des scènes identiques.

Séparer les fréquences de calcul et d’envoi. Essayer 25 Hz pour les règles et actions critiques, 10 à 15 Hz pour les positions proches interpolées, 2 à 5 Hz pour les silhouettes lointaines. Transmettre immédiatement les changements de cible, dégâts, alertes de boss et interruptions. Garder les délais de récupération détaillés et l’XP sur le flux du propriétaire. Ne jamais ignorer une menace pour respecter un quota de modèles. Si une mise à jour est abandonnée, recalculer le delta depuis le dernier état réellement mis en file ou envoyer un état complet.

### 2. Séparer les lieux quand le premier processus atteint sa limite

[Les donjons](../server/dungeon.js) et maisons isolent déjà les joueurs par identifiant dans la même simulation. Les extraire en premier. Conserver la connexion à une passerelle pendant le changement de lieu. Partager ou router explicitement les [sessions Authentik](../server/auth.js), aujourd’hui en mémoire locale, y compris le retour de connexion et la révocation. Garantir une seule session active par compte à l’échelle du royaume. Plusieurs répliques du serveur actuel derrière un répartiteur créeraient des mondes indépendants et des écritures concurrentes sur les mêmes fichiers.

Pour la carte ouverte, commencer avec deux régions fixes séparées dans une zone calme. Chaque entité possède un seul processus autorisé à modifier son état. Les voisins reçoivent une copie en lecture seule sur une bande couvrant les interactions et le déplacement pendant le transfert. Le processus propriétaire de la cible valide et applique l’effet une seule fois. Un boss et ses invocations restent dans une même région.

Pour un passage de frontière, préparer la destination, transférer l’état au cycle convenu avec la dernière commande traitée, puis changer le propriétaire avec un numéro de version. Rejouer uniquement les commandes ultérieures. En cas d’échec avant validation, garder la source active. Après validation, refuser les écritures de l’ancien propriétaire. Tester une charge, un soin, un projectile, un familier et une déconnexion au moment précis du passage.

### 3. Protéger les échanges

Préserver les sauvegardes de chaque joueur et guilde dans `save/` chaque minute et à la déconnexion. Échelonner les instantanés sur la minute, confier les écritures à un seul responsable et attendre la fin des écritures lors d’un arrêt contrôlé. Empêcher une sauvegarde plus ancienne de remplacer une version récente. Restaurer un index des noms au démarrage. Maintenir le monde, les groupes et les annonces en mémoire conformément aux règles actuelles.

[Le marché](../server/market.js) valide la vente dans un seul tour du serveur. La déconnexion retire les annonces et la sauvegarde réintègre les invendus à l’inventaire enregistré. Une panne entre les écritures de l’acheteur et du vendeur peut laisser deux versions incompatibles. Le même risque existe pour un transfert vers un coffre de guilde.

Avant d’autoriser le commerce entre processus, donner un identifiant unique à chaque opération. Écrire durablement les mouvements d’or et d’objets liés avant confirmation, rejouer les opérations validées après panne et ignorer les doublons. Une option compatible avec les fichiers consiste à ajouter un journal de reprise et des versions d’instantanés, sans conserver les annonces après redémarrage. Si une migration du stockage est décidée, une [transaction PostgreSQL](https://www.postgresql.org/docs/current/tutorial-transactions.html) peut grouper les écritures avec contrainte d’unicité et contrôle des accès concurrents. Une seule source doit alors faire autorité. Tester la conservation des soldes et des objets après chaque interruption, y compris deux achats du dernier lot.

### 4. Concevoir les grands rassemblements

Si chaque joueur suit tous les autres, le nombre de relations dirigées vaut `N × (N − 1)`. À 2 000 joueurs cela donne 3 998 000 relations par cycle, soit 99 950 000 par seconde à 25 Hz, avant les familiers et les effets. Le nombre de paquets dépend ensuite du regroupement et des changements effectifs. Une grille spatiale est efficace tant que les joueurs occupent des cellules différentes.

Pour un premier événement à Soléclat, répartir les objectifs entre les portes, la place et le donjon. Conserver une progression commune et un seul résultat de bataille. Afficher en priorité le groupe, les ennemis capables de toucher le joueur, les alliés à soigner, les projectiles et les zones dangereuses. Donner aux autres participants une représentation simplifiée. Les effets de zone et les récompenses restent calculés pour toutes les cibles légitimes côté serveur. Attribuer chaque récompense une seule fois, même si le joueur a contribué à plusieurs objectifs.

Si l’exigence est que 2 000 personnes se voient et se frappent toutes dans la même cour, tester cette scène séparément, sur une machine de simulation dédiée, avec des clients réels affichant les alertes. Au-delà de la charge validée, mettre les nouveaux entrants en attente et réduire les effets décoratifs. Un ralentissement volontaire, tel que celui étudié par [CCP dans EVE Online](https://www.eveonline.com/news/view/introducing-time-dilation-tidi), changerait les esquives, les soins et les QTE de Frostvale. Je l’écarterais sans prototype jouable. Aucun essai de cette étude ne valide un combat de cette taille.

## Budget d’exploitation à mesurer

Pour 2 000 joueurs actifs envoyant chacun 25 intentions par seconde, prévoir jusqu’à 50 000 messages de déplacement par seconde, avant le chat et les autres actions. Pour le trafic sortant, raisonner à partir du débit moyen par joueur et du nombre moyen de connectés. Les lignes ci-dessous sont des hypothèses budgétaires, hors en-têtes, téléchargements du jeu et réplication interne.

| Hypothèse par joueur | Total à 2 000 connectés | Volume par heure à cette charge |
| ---: | ---: | ---: |
| 5 ko/s | 80 Mbit/s | 36 Go |
| 10 ko/s | 160 Mbit/s | 72 Go |
| 25 ko/s | 400 Mbit/s | 180 Go |

À titre de comparaison, le scénario actuel à 100 en ville demanderait environ **248 ko/s par joueur** à 25 Hz. Ce chiffre illustre le travail à faire sur les foules. À 10 ko/s et 500 joueurs en moyenne sur 30 jours, on obtient 12,96 To sortants. Pour chiffrer l’hébergement, multiplier le volume facturable par le tarif du fournisseur après franchise puis ajouter calcul, stockage, sauvegardes, observabilité et réserve en cas de panne. Sans mesure sur le serveur cible ni courbe de fréquentation, un prix mensuel ou un nombre de machines serait spéculatif.

Dimensionner les processus de simulation à partir de la zone la plus chargée et prévoir la perte d’un processus. Mesurer aussi la mémoire par client, les pauses du ramasse-miettes et les connexions en attente. Ajouter des cœurs ne répartit pas automatiquement le travail d’une simulation JavaScript unique. Conserver Node.js, WebSocket et Three.js pour les premiers paliers. Réexaminer un format binaire ou un module natif seulement après mesure des coûts restants.

## Plan de validation

Les seuils proposés ci-dessous sont des critères de décision pour une préproduction. Chaque essai doit reproduire les contraintes réelles du conteneur et utiliser un générateur de charge sur une autre machine.

| Palier | Travail et essai | Condition pour avancer |
| --- | --- | --- |
| 10 → 50 | Instrumenter par étape, isoler l’annuaire, mutualiser les deltas, indexer les entités. Rejouer le banc et ouvrir 50 WebSocket authentifiés pendant 30 minutes. | À 25 Hz, p95 de calcul ≤ 25 ms et p99 < 40 ms, y compris les sauvegardes. Suivre aussi les pires pauses et la dérive de l’horloge. |
| 100 → 200 | Tester la ville, le boss avec invocations, la guérison de groupe, les familiers, les récoltes, les achats simultanés et les reconnexions. Mesurer Chrome et Firefox sur une machine de référence définie. | Temps de rendu au p95 ≤ 33,3 ms par image et confirmation des actions au p95 < 150 ms avec 50 ms de latence aller-retour simulée. Aucune alerte de danger manquante. |
| 500 | Extraire les donjons, le routage de session et les écritures. Provoquer des arrêts au milieu d’un échange et d’un transfert. | Un seul propriétaire par héros, aucun objet perdu ou dupliqué, aucune récompense double. Reconnexion et restauration vérifiées. |
| 1 000 → 2 000 | Ajouter des régions si le profil CPU le justifie. Faire monter la charge sur 30 minutes, maintenir 2 heures, puis 24 heures. Concentrer successivement 5 % et 10 % du royaume sur un événement. | Respecter les seuils précédents par région, sans croissance continue des files, du retard ou de la mémoire. Vérifier la reprise après panne avec des joueurs connectés. |
| 2 000 dans la même arène | Essai indépendant à 200, 500, 1 000 puis 2 000 combattants. Croiser positions, sorts de zone, soins, morts et butins. | Publier séparément le maximum qualifié dans une bataille. Tant qu’un palier échoue, limiter les entrées à la capacité démontrée. |

Instrumenter la durée du cycle et le retard de la boucle séparément avec [les API de performance Node.js](https://nodejs.org/api/perf_hooks.html#perf_hooksmonitoreventloopdelayoptions). Ajouter les octets par type de message, les entités candidates et envoyées, les temps de sauvegarde et l’âge du dernier instantané. Le point `/healthz` actuel confirme que HTTP répond. Prévoir un contrôle distinct pour accepter de nouveaux joueurs. En cas de régression, fermer les admissions, vider progressivement les régions, sauvegarder et revenir au dernier palier qualifié.

Côté contenu, la progression s’arrête actuellement au niveau 10, les groupes à 4 et les guildes à 10. Mesurer les temps d’attente aux ressources et aux boss, les stocks d’or créés ou détruits et la disponibilité des objets à l’hôtel des ventes. Une hausse de population peut saturer l’économie et les parcours de départ avant la machine. Tester plusieurs parcours d’accueil et des objectifs coopératifs avant d’augmenter automatiquement les taux de réapparition.

## Reproduire et interpréter les mesures

Depuis la racine, avec les dépendances installées et Node.js 22.12 ou ultérieur, utiliser [le banc hors ligne](../tools/bench-mmo.js). Les mesures archivées viennent de Node.js 26.15.1 sur Apple M1 Pro, macOS arm64, hors conteneur. [Résultats de simulation](bench-mmo.json) et [résultats des sauvegardes](bench-saves.json).

~~~sh
node tools/bench-mmo.js
node tools/bench-mmo.js --saves
node tools/bench-mmo.js --case 100 town
node --cpu-prof --cpu-prof-dir=/tmp tools/bench-mmo.js --case 100 spread
node --cpu-prof --cpu-prof-dir=/tmp tools/bench-mmo.js --case 100 town
~~~

- Chaque scénario lance une simulation dans un processus neuf. La limite change uniquement en mémoire dans ce processus. Une graine fixe rend la suite aléatoire reproductible. Les tests de disque créent des comptes fictifs dans un répertoire temporaire dédié puis le suppriment. Les sauvegardes du jeu restent intactes.
- Le serveur contient 3 358 monstres au départ des scénarios observés. Chaque héros est de niveau 10 avec un familier, sur une grille répartie sur la carte ou autour du départ de Fort-Givre, avec correction des positions bloquées. Tous ont survécu. Le banc envoie une direction tournante par joueur et par cycle. Les arrivées et le placement initial sont exclus du chronométrage.
- Le chronomètre inclut les intentions, la simulation, les deltas et la sérialisation JSON sortante. Il isole le premier cycle, écarte dix cycles d’échauffement et en mesure cent, soit quatre secondes simulées. À 1 000, deux cycles d’échauffement et dix mesures suffisent à détecter une surcharge manifeste. Aucune estimation robuste de p95 à ce palier. Le profilage CPU est réalisé dans deux exécutions distinctes.
- Les cycles s’enchaînent sans minuterie. Un seul passage par scénario fournit un ordre de grandeur. Les mesures excluent transport WebSocket, TLS, authentification, rendu, requêtes de marché, raids organisés, latence réelle et sauvegardes périodiques. Les mesures de disque sont séparées. La grille de dispersion et les mouvements circulaires ne reproduisent pas une population réelle.
- Les 121 tests fonctionnels, le parcours navigateur à trois héros et la construction Docker ont réussi après retrait de l’éditeur. Ils vérifient les fonctionnalités existantes à petite échelle. La capacité de production au-delà des dix places configurées reste à établir.
