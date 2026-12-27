# Feuille de route

## Fonctionnalités disponibles

Les dix territoires relient le village de Fort-Givre à la capitale Soléclat et au château du Zénith. Chaque héros peut découvrir dix relais et suivre un repère sur la mini-carte.

Le serveur unique, les douze combinaisons de race et de classe, dont le prêtre, les animations, le chat, les combats partagés, les dix niveaux, les arbres de talents, les mini-boss, les deux méga-boss, les quatre métiers, l’équipement, les familiers, les quêtes, l’hôtel des ventes, les groupes, les guildes, la maison de guilde, la nage, la carte des zones, l’authentification IAM facultative et le maître du jeu réservé à l’entitlement `game-master`, y compris le passage de tous les héros au niveau maximum et les statistiques du serveur et de l’instance, constituent la boucle de jeu. Le monde est commun à toutes les connexions. Il n’existe aucun client solo. Chaque joueur et chaque guilde sont sauvegardés dans `save/` et rechargés à la connexion. Les personnages déjà créés apparaissent à l’écran d’entrée, et un compte peut en garder plusieurs, chacun indépendant y compris pour la guilde. L’image Docker peut être publiée sur GHCR et déployée sur CapRover derrière un proxy HTTPS.

## Prochaines vérifications

1. Rejouer le parcours avec dix ordinateurs sur un réseau local. Relever les temps d’image médians et les ralentissements en entrant dans une nouvelle zone.
2. Mesurer les effets de la latence et des pertes de connexion sur la prédiction, la caméra et les combats.
3. Affiner les volumes de collision autour des meubles, des poutres et des talus. Renforcer le contournement d’obstacles complexes par les monstres.
4. Ajuster l’équilibre des classes et la densité des rencontres à partir de sessions en groupe.

## À envisager après le prototype

Équipement visible sur le modèle, montures, météo, audio spatialisé, nouveaux territoires et persistance des groupes et du marché restent hors périmètre. Leur introduction demanderait des décisions de conception distinctes.
