# Premier palier de charge de Frostvale

Mesures du 28 décembre 2026 sur Apple M1 Pro, macOS arm64, Node.js 26.15.1. Le jeu reste hébergé dans un seul processus. La configuration publique conserve dix places. Toutes les populations supérieures sont créées dans les processus de mesure.

## Résultat principal

À Fort-Givre, **50 connexions WebSocket locales** ont maintenu leur synchronisation pendant 65 secondes et les 50 fichiers de personnages ont été écrits avant déconnexion. Sur les 1 500 derniers cycles, le temps de calcul au 95ᵉ centile atteint 7,76 ms, au 99ᵉ centile 8,14 ms et au maximum 14,85 ms. Aucun cycle de cette fenêtre ne dépasse le budget de 40 ms.

Les mouvements acquittés ont un délai de 49,70 ms au 95ᵉ centile et 50,80 ms au 99ᵉ centile. Ce délai inclut l’attente du prochain cycle et le traitement local du client de mesure. Le serveur utilise la dernière intention disponible à chaque cycle. Plusieurs intentions successives peuvent donc être couvertes par un même acquittement.

Le débit JSON sortant total observé après la synchronisation initiale est de 15,48 Mbit/s. Les 50 clients et le serveur tournent sur la même machine, dans deux processus distincts. L’essai utilise de vrais WebSocket sur l’adresse locale, sans TLS, IAM, proxy, rendu 3D ni simulation de latence Internet. Il vérifie la présence des fichiers de sauvegarde. Les tests fonctionnels vérifient séparément le rechargement.

[Mesures WebSocket](bench-ws-v2.json) · [Programme de mesure](../tools/bench-ws.js)

## Comparaison hors ligne

Chaque ligne représente une simulation distincte, avec un familier par héros, 3 358 monstres et les mêmes trajectoires qu’au cours de [l’étude initiale](etude-mmo.md). Les temps incluent les intentions, la simulation, les différences d’état et la sérialisation JSON. Les débits sont projetés à 25 Hz sans en-têtes réseau.

| Héros | Placement | Médiane initiale (ms) | Nouvelle médiane (ms) | Nouveau p95 (ms) | Cycles > 40 ms | Débit initial → actuel (Mbit/s) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 10 | Dispersés | 2,98 | 1,26 | 1,99 | 0/100 | 0,60 → 0,53 |
| 10 | En ville | 3,05 | 1,14 | 3,45 | 0/100 | 2,17 → 0,87 |
| 50 | Dispersés | 14,16 | 3,94 | 4,77 | 0/100 | 2,92 → 2,53 |
| 50 | En ville | 20,15 | 3,41 | 4,73 | 0/100 | 50,16 → 15,83 |
| 100 | Dispersés | 30,87 | 7,45 | 9,30 | 0/100 | 6,01 → 5,09 |
| 100 | En ville | 59,41 | 8,82 | 10,47 | 0/100 | 198,07 → 60,26 |
| 200 | Dispersés | 91,16 | 14,11 | 16,23 | 0/100 | 29,05 → 12,29 |
| 200 | En ville | 214,92 | 25,77 | 29,49 | 2/100 | 786,66 → 235,15 |
| 1 000 | Dispersés | 1 019,22 | 61,62 | — | 10/10 | 458,13 → 113,80 |

Les positions des autres joueurs et des familiers sont désormais envoyées au maximum à 12,5 Hz à proximité et à 5 Hz au loin quand seuls les déplacements changent. La simulation, le contrôle du héros local et les états de combat conservent leur cadence. Les gains combinent la réduction du calcul et la baisse de fréquence des mouvements distants. La densité moyenne de joueurs suivis en fin d’essai reste identique pour chaque scénario.

Le banc mesure cent cycles après échauffement, soit quatre secondes simulées. À 1 000 héros, il mesure dix cycles et ne calcule aucun p95. Ces résultats proviennent d’un passage par scénario. Ils excluent les sauvegardes, le rendu et le réseau réel. Le premier cycle est mesuré séparément. Il atteint 53,74 ms à 100 en ville, 178,02 ms à 200 en ville et 535,52 ms à 1 000 dispersés, avec 94,9 Mo de données initiales dans ce dernier cas.

[Résultats initiaux](bench-mmo.json) · [Résultats actuels](bench-mmo-v2.json) · [Banc de simulation](../tools/bench-mmo.js)

## Changements livrés

- Les [grilles spatiales](../server/spatial.js) de 32 mètres isolent les instances et réduisent les recherches de cibles et d’observateurs. Les contrôles de portée et de ligne de vue restent côté serveur.
- [La réplication](../server/replication.js) prépare une différence commune par entité visible, gère les entrées et sorties de portée et envoie les positions différées au prochain changement d’état. Les souches restent visibles à distance grâce à une liste partagée de transitions.
- [Le décodeur](../shared/stream.js) restitue les états complets au navigateur. Les présences et les lots changés sont transmis séparément. Le client précédent reste compatible.
- Le serveur répartit les arrivées autour du point de départ. Le panneau **Maître du jeu → Stats** expose les durées des cycles, de l’IA, de la réplication et des sauvegardes.
- [Huit nouveaux tests](../tests/replication.test.js) vérifient notamment les frontières, les changements d’instance, la cohérence des déplacements et des listes ainsi que la confidentialité des données de groupe.

## Reproduction et suite

Depuis la racine du dépôt avec les dépendances installées, exécuter les commandes séparément pour limiter les interférences de charge.

~~~sh
node tools/bench-mmo.js
node tools/bench-mmo.js --case 100 town
node tools/bench-ws.js
~~~

Le dernier programme démarre un serveur temporaire lié à `127.0.0.1`, avec son propre répertoire de sauvegarde, puis l’arrête et supprime ses données fictives. Les réglages du serveur du jeu restent dans [config/server.json](../config/server.json).

Avant de relever la limite publique, effectuer le palier de 30 minutes à 50 connexions authentifiées sur l’hôte cible, avec un générateur de charge séparé. Inclure des combats, des récoltes, des échanges et des reconnexions en masse. Contrôler le retard réel du minuteur, les files d’envoi, la mémoire et le rendu sur plusieurs navigateurs. Le prochain problème à traiter en priorité est le volume de la synchronisation initiale. À 1 000 héros dispersés, la simulation dépasse encore le budget même après cette première synchronisation.
