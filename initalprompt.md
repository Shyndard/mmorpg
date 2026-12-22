je ne veux pas de version solo, uniquement multijoueur

Frostvale est créé, exclusivement en multijoueur.

# FROSTVALE — MMORPG 3D WEB — PROOF OF CONCEPT

## 1. Mission

Tu es un développeur senior spécialisé dans les moteurs 3D,
les jeux vidéo multijoueurs, le game design et l'optimisation web.

Ta mission est de concevoir, développer, exécuter et tester un POC
de MMORPG 3D multijoueur directement jouable dans un navigateur web.

Le nom provisoire du projet est FROSTVALE.

Le projet doit être réellement jouable, visuellement agréable,
fluide et facilement extensible.

Il s'agit volontairement d'un POC.

Privilégie la qualité des fonctionnalités essentielles et limite
la complexité des systèmes secondaires.

Développe directement le projet de manière autonome.

## 2. Inspirations

Les principales inspirations sont :

- World of Warcraft Retail
- Fiesta Online
- Dofus

Tu peux consulter https://warcraft.wiki.gg/ pour comprendre les
conventions de gameplay des MMORPG.

S'inspirer de World of Warcraft pour :

- La caméra.
- Les déplacements.
- L'immersion.
- Le monde ouvert.
- Les combats en temps réel.
- L'ergonomie.

S'inspirer de Fiesta Online pour :

- L'ambiance chaleureuse.
- Les personnages stylisés.
- L'accessibilité.
- La dimension communautaire.

S'inspirer de Dofus pour :

- L'humour.
- La personnalité des créatures.
- La richesse visuelle.
- L'identité de l'univers.

Créer un univers original avec ses propres personnages, décors,
créatures, interfaces et ressources graphiques.

## 3. Contraintes techniques

- Jeu entièrement en 3D.
- Exécutable dans un navigateur moderne.
- Multijoueur réel de 2 à 10 joueurs.
- Également jouable seul.
- Monde ouvert sans écran de chargement entre les zones.
- Serveur autoritaire.
- Aucune base de données.
- Aucune persistance.
- Aucun compte utilisateur.
- Aucun Docker.
- Aucun service externe obligatoire.
- Configuration via fichiers JSON.
- Interface en français.
- Code en anglais.
- Architecture modulaire.
- Priorité aux performances.

Le projet doit démarrer simplement avec :

npm install
npm run dev

La commande npm run dev démarre le client et le serveur.

## 4. Technologies recommandées

- TypeScript strict
- Babylon.js
- WebGL 2
- Vite
- Node.js
- Colyseus
- WebSocket
- Rapier si nécessaire
- HTML / CSS pour l'interface
- GLB / glTF pour les modèles
- Vitest
- Playwright

Tu peux adapter ces choix si cela améliore les performances,
la simplicité ou la maintenabilité du projet.

Utilise des dépendances stables et compatibles.

## 5. Architecture

Organise le projet autour de modules indépendants.

Structure indicative :

/client
    /src
        /core
        /world
        /rendering
        /camera
        /characters
        /entities
        /combat
        /network
        /ui
        /input
        /debug

/server
    /src
        /simulation
        /network
        /combat
        /entities
        /ai

/shared
    /src
        /types
        /schemas
        /protocol

/config
/assets
/tests
/docs

Sépare clairement :

- Le rendu graphique.
- La logique de gameplay.
- La simulation serveur.
- Les communications réseau.
- Les données de configuration.
- L'interface utilisateur.

Évite les fichiers monolithiques et la surarchitecture.

Les entités logiques doivent être indépendantes de leurs modèles 3D.

Le remplacement d'un modèle graphique ne doit pas nécessiter
de modifier la logique métier de l'entité.

## 6. Configuration

Externalise les principales données dans des fichiers JSON :

- game.json
- server.json
- world.json
- races.json
- classes.json
- skills.json
- monsters.json
- spawns.json
- experience.json
- graphics.json

Permettre de modifier facilement :

- Les statistiques.
- Les compétences.
- Les dégâts.
- Les vitesses.
- Les temps de recharge.
- Les positions.
- Les monstres.
- Les niveaux.
- Les paramètres graphiques.

Éviter de coder les valeurs de gameplay directement dans les systèmes.

## 7. Direction artistique

Créer un univers médiéval fantastique montagneux et enneigé.

Style graphique :

- Low poly stylisé.
- Coloré.
- Chaleureux.
- Lisible.
- Cohérent.
- Légèrement cartoon.
- Proportions expressives.

Utiliser notamment :

- Des montagnes enneigées.
- Des forêts de sapins.
- Des maisons en pierre et en bois.
- Des constructions d'inspiration naine.
- Des chemins.
- Des ponts.
- Des lanternes.
- Des feux de camp.
- Des cheminées fumantes.
- Des rochers.
- Des cristaux magiques.
- Des éléments décoratifs variés.

Accorder une attention particulière à la composition visuelle,
à l'éclairage, aux couleurs et aux proportions.

Le monde doit immédiatement donner envie d'être exploré.

Éviter les environnements vides et les terrains plats.

Éviter les personnages représentés par de simples capsules,
des cubes ou des assemblages grossiers de primitives.

Les personnages et créatures doivent être reconnaissables,
articulés et animés.

Préparer une future évolution vers des modèles plus détaillés
et des textures cartoon peintes à la main.

## 8. Ressources graphiques

Tu peux utiliser :

- Des assets gratuits avec licences compatibles.
- Des modèles GLB / glTF.
- Des animations libres d'utilisation.
- Des textures libres d'utilisation.
- Des modèles générés par programmation.
- Blender via Python si disponible.
- Des effets procéduraux.

Conserver les ressources localement.

Documenter les sources et licences dans ASSETS.md.

Si une ressource est indisponible, créer une alternative originale
cohérente avec la direction artistique.

## 9. Monde ouvert

Créer une carte d'environ 1 000 × 1 000 mètres.

Utiliser une génération hybride :

- Lieux importants définis manuellement.
- Relief procédural.
- Végétation procédurale.
- Décorations procédurales.
- Graine de génération déterministe.

Tous les joueurs doivent voir le même monde.

Créer cinq zones principales.

### Fort-Givre

Village central et point d'apparition.

- Une place centrale.
- Une fontaine.
- Une auberge accessible.
- Quelques maisons.
- Une forge décorative.
- Une tour de garde.
- Une écurie.
- Des PNJ.
- Des décorations.

### La Forêt des Sapins Ronfleurs

- Sapins.
- Clairières.
- Rochers.
- Animaux.
- Monstres de faible niveau.

### Le Lac Frissonnant

- Lac partiellement gelé.
- Rivière.
- Pont en bois.
- Cascade.
- Berges accessibles.

### Les Ruines de Barbe-Fendue

- Constructions abandonnées.
- Statues.
- Créatures hostiles.
- Cristaux.

### La Mine des Échos

- Entrée accessible directement depuis le monde.
- Galerie souterraine.
- Cristaux lumineux.
- Monstres de niveau supérieur.

Relier les zones par des routes et des chemins naturels.

Créer des variations de relief et des points de repère visibles
depuis plusieurs endroits de la carte.

## 10. Continuité du monde

Aucun écran de chargement pendant l'exploration.

Utiliser selon les besoins :

- Chunks.
- Chargement asynchrone.
- Préchargement.
- Instancing.
- Niveaux de détail.
- Distance d'affichage.
- Déchargement des objets éloignés.

Les bâtiments et grottes doivent être accessibles physiquement.

Éviter les apparitions brutales d'objets.

Garantir que les collisions restent disponibles pendant les déplacements.

## 11. Environnement

Implémenter un cycle jour/nuit simple synchronisé entre les joueurs.

- Soleil.
- Ciel.
- Évolution de la lumière.
- Crépuscule.
- Nuit.
- Lune.
- Lanternes éclairées la nuit.

Ajouter une eau animée simple.

La nage et la météo dynamique seront développées ultérieurement.

## 12. Création de personnage

Créer un écran de création de personnage avec :

- Décor 3D.
- Prévisualisation du personnage.
- Rotation à la souris.
- Saisie du pseudonyme.
- Sélection de la race.
- Sélection de la classe.
- Sélection de quelques variantes de couleurs.
- Bouton Entrer dans le monde.

Trois races disponibles :

- Humain.
- Elfe.
- Nain.

Chaque race doit avoir une silhouette identifiable.

Toutes les combinaisons race/classe sont autorisées.

Aucune sauvegarde persistante.

## 13. Caméra et déplacements

Créer une caméra à la troisième personne inspirée des MMORPG PC.

Contrôles AZERTY :

Z : avancer
S : reculer
Q : déplacement latéral gauche
D : déplacement latéral droit
Espace : sauter
Verr Num : course automatique
Tab : cible suivante
Échap : désélectionner ou fermer une fenêtre
Entrée : chat
1, 2, 3 : compétences
F3 : debug

Souris :

- Clic gauche pour sélectionner.
- Clic droit pour attaquer ou interagir.
- Maintien gauche pour tourner librement la caméra.
- Maintien droit pour orienter le personnage.
- Maintien des deux boutons pour avancer.
- Molette pour zoomer et dézoomer.

Implémenter :

- Rotation à 360 degrés.
- Zoom progressif.
- Collisions de caméra.
- Lissage.
- Gravité.
- Saut.
- Gestion des pentes.
- Collisions avec le décor.
- Déplacement indépendant du framerate.

Les déplacements doivent être fluides, réactifs et naturels.

## 14. Animations

Implémenter au minimum :

- Idle.
- Marche.
- Course.
- Déplacement latéral.
- Saut.
- Chute.
- Attaque.
- Incantation.
- Réception de dégâts.
- Mort.

Utiliser des transitions fluides entre les animations.

Synchroniser les états d'animation entre les joueurs.

## 15. Classes

Créer trois classes avec trois compétences chacune.

### Guerrier

Ressource : rage.
Arme : épée.

- Frappe brutale : dégâts directs.
- Charge : déplacement rapide vers une cible.
- Tourbillon : dégâts de zone.

### Mage

Ressource : mana.
Arme : bâton.

- Projectile incandescent : attaque à distance.
- Éclat de givre : dégâts et ralentissement.
- Onde glaciale : dégâts de zone.

### Voleur

Ressource : énergie.
Armes : deux dagues.

- Entaille rapide : attaque rapide.
- Coup sournois : attaque puissante.
- Sprint : augmentation temporaire de vitesse.

Chaque classe doit posséder un gameplay, des animations
et des effets visuels distincts.

Toutes les compétences sont disponibles dès le niveau 1 pour
faciliter les tests du POC.

## 16. Combat

Combat PvE en temps réel avec tab targeting.

Implémenter :

- Sélection de cible.
- Attaque automatique.
- Compétences.
- Temps de recharge.
- Gestion de la portée.
- Gestion des ressources.
- Dégâts.
- Coups critiques.
- Points de vie.
- Dégâts flottants.
- Effets de compétences.
- Mort.
- Réapparition.

Les ennemis sont communs à tous les joueurs.

Permettre à plusieurs joueurs d'attaquer une même créature.

Partager les récompenses entre les participants actifs.

Aucun PvP.

Tous les calculs importants sont réalisés côté serveur.

## 17. Monstres

Créer cinq types de créatures originales.

Exemples :

- Marmotte moustachue.
- Sanglier des neiges.
- Loup de cristal.
- Gobelin frigorifié.
- Golem de glace.

Répartir les créatures entre les niveaux 1 et 5.

Créer une IA simple :

- Attente.
- Déplacement aléatoire.
- Détection du joueur.
- Poursuite.
- Attaque.
- Retour à la position initiale.
- Mort.
- Réapparition.

Les créatures doivent respecter les obstacles.

Utiliser des apparences et comportements distincts.

## 18. Progression

Niveau minimum : 1.
Niveau maximum : 5.

Les monstres donnent de l'expérience.

Chaque passage de niveau augmente les statistiques du personnage.

Afficher :

- Une barre d'expérience.
- Une notification.
- Un effet visuel de passage de niveau.

La progression doit être configurable.

Lorsqu'un personnage meurt, permettre sa réapparition au village.

## 19. Multijoueur

Implémenter un véritable serveur multijoueur autoritaire.

Un serveur unique accueille jusqu'à 10 joueurs simultanés.

Les joueurs rejoignent automatiquement le même monde.

Synchroniser :

- Position.
- Rotation.
- Apparence.
- Race.
- Classe.
- Animations.
- Points de vie.
- Niveau.
- Compétences.
- Monstres.
- Combats.
- Cycle jour/nuit.

Prévoir :

- Interpolation des joueurs distants.
- Prédiction locale si nécessaire.
- Réconciliation serveur.
- Gestion des déconnexions.
- Validation des actions.
- Gestion de la latence.
- Synchronisation différentielle.

Fréquence serveur initiale de 20 à 30 Hz.

Toutes les données de session restent en mémoire.

Aucune sauvegarde après redémarrage du serveur.

Ne pas simuler le multijoueur avec des personnages contrôlés
par l'ordinateur.

## 20. Interface utilisateur

Créer une interface originale de MMORPG moderne.

Style médiéval fantastique avec :

- Bordures discrètes.
- Couleurs sombres.
- Touches dorées.
- Icônes cohérentes.
- Éléments semi-transparents.
- Typographie lisible.

En haut à gauche :

- Portrait du personnage.
- Nom.
- Niveau.
- Points de vie.
- Ressource.
- Informations sur la cible.

En haut à droite :

- Mini-carte circulaire.
- Orientation.
- Nom de la zone.

En bas à gauche :

- Chat global.

En bas au centre :

- Barre de compétences.
- Temps de recharge.
- Barre d'incantation.
- Barre d'expérience.

Dans le monde :

- Noms flottants.
- Barres de vie.
- Dégâts flottants.
- Marqueur de sélection au sol.

Créer un menu Échap avec :

- Reprendre.
- Paramètres graphiques.
- Aide des contrôles.
- Retour à la création de personnage.

Ne pas afficher les boutons des fonctionnalités futures.

## 21. Optimisation

Le jeu doit fonctionner sur des ordinateurs de performances variées.

Objectifs :

- 60 FPS sur une machine adaptée.
- 30 FPS visés sur une configuration modeste.
- Résolution de référence 1080p.
- 10 joueurs simultanés.
- Temps de chargement initial réduit.
- Aucun écran de chargement pendant l'exploration.

Utiliser les optimisations pertinentes :

- GPU instancing.
- Frustum culling.
- Distance culling.
- LOD.
- Réutilisation des matériaux.
- Compression des ressources.
- Object pooling.
- Chargement asynchrone.
- Limitation des lumières.
- Limitation des ombres.
- Réduction des allocations par frame.

Prévoir trois niveaux graphiques :

- Faible.
- Moyen.
- Élevé.

Mesurer les performances réelles lorsque possible.

## 22. Mode développeur

Ajouter un mode F3 affichant :

- FPS.
- Ping.
- Coordonnées XYZ.
- Nombre de joueurs.
- Nombre d'entités.
- Draw calls.
- Nombre de triangles.
- Chunks actifs.

Prévoir quelques commandes réservées au développement :

/teleport
/level
/heal
/spawn
/time
/god

Valider les autorisations côté serveur.

## 23. Évolutivité

Le projet devra permettre l'ajout ultérieur des fonctionnalités
suivantes :

- Inventaire.
- Équipement visible.
- Loot.
- Quêtes.
- PNJ interactifs.
- Boss.
- Groupes.
- Guildes.
- Échanges.
- Montures terrestres.
- Montures volantes.
- Nage.
- Météo dynamique.
- Cycle de saisons.
- Audio spatialisé.
- Nouvelles classes.
- Nouvelles races.
- Nouvelles régions.
- Personnalisation avancée.
- Carte du monde.
- Persistance.
- Authentification.
- Base de données.
- Augmentation du nombre de joueurs.
- Évolution graphique vers un rendu cartoon détaillé.

Ces fonctionnalités sont hors du périmètre du POC.

Ne pas les implémenter maintenant.

Éviter les dépendances qui rendraient leur ajout difficile.

Ne pas créer de modules vides, d'interfaces inutiles ou de systèmes
complexes uniquement pour anticiper ces fonctionnalités.

Documenter les points d'extension pertinents dans ARCHITECTURE.md.

## 24. Ordre de développement

Procéder dans cet ordre :

1. Initialisation du projet.
2. Moteur graphique et terrain.
3. Personnage, caméra et déplacements.
4. Collisions.
5. Multijoueur réel.
6. Construction du monde.
7. Création de personnage.
8. Animations.
9. Créatures et IA.
10. Combat.
11. Progression.
12. Interface.
13. Cycle jour/nuit.
14. Optimisation.
15. Tests et corrections.

Maintenir une version jouable dès les premières étapes.

Pour chaque étape :

- Implémenter.
- Compiler.
- Exécuter.
- Tester.
- Corriger.
- Continuer.

## 25. Tests

Vérifier au minimum :

- Démarrage du projet.
- Création des trois races.
- Fonctionnement des trois classes.
- Déplacements.
- Caméra.
- Collisions.
- Exploration sans chargement.
- Connexion de deux joueurs indépendants.
- Synchronisation des déplacements.
- Chat global.
- Combat coopératif.
- Progression.
- Mort et réapparition.
- Réinitialisation après redémarrage.

Utiliser des tests automatisés lorsque pertinent.

Utiliser plusieurs contextes de navigateur indépendants pour
valider le multijoueur.

Inspecter visuellement le jeu avec des captures d'écran lorsque
les outils disponibles le permettent.

Corriger les défauts visuels constatés.

Ne jamais déclarer une fonctionnalité validée sans l'avoir vérifiée.

## 26. Documentation

Maintenir les fichiers suivants :

README.md
ARCHITECTURE.md
ROADMAP.md
PROGRESS.md
ASSETS.md
AGENTS.md

Documenter :

- Installation.
- Lancement.
- Contrôles.
- Architecture.
- Configuration.
- Fonctionnalités réalisées.
- Fonctionnalités restantes.
- Limitations connues.
- Évolutions futures.
- Résultats des tests.

## 27. Critères de réussite

Le POC est réussi lorsque je peux :

1. Lancer le projet avec npm run dev.
2. Ouvrir le jeu dans mon navigateur.
3. Créer un personnage.
4. Apparaître dans un village enneigé.
5. Explorer librement le monde.
6. Entrer dans une maison.
7. Traverser une forêt.
8. Explorer une grotte sans chargement.
9. Rencontrer un autre joueur réel.
10. Discuter avec lui.
11. Combattre des monstres ensemble.
12. Utiliser mes compétences.
13. Gagner de l'expérience.
14. Atteindre le niveau 5.
15. Mourir et réapparaître.
16. Observer le passage du jour à la nuit.

Le tout avec une expérience fluide, cohérente et agréable.

## 28. Instructions finales

Commence immédiatement le développement.

Tu disposes d'une autonomie technique complète dans le périmètre
autorisé du projet.

Tu peux installer les dépendances nécessaires, générer des ressources,
organiser le code et utiliser plusieurs agents spécialisés si disponibles.

Ne t'arrête pas après avoir fourni un plan.

Ne sollicite pas de validation à chaque étape ordinaire.

Privilégie un jeu fonctionnel avec un monde agréable à explorer.

Accorde une attention particulière aux éléments suivants, dans cet ordre :

1. Fluidité des déplacements et de la caméra.
2. Qualité visuelle du monde.
3. Qualité des personnages et animations.
4. Fonctionnement réel du multijoueur.
5. Sensations de combat.
6. Performances.
7. Maintenabilité du code.

Ne développe pas les fonctionnalités hors périmètre.

Ne produis pas une simple démonstration technique composée
de formes géométriques basiques.

Je veux pouvoir lancer le jeu et ressentir immédiatement
l'envie d'explorer ce monde avec mes amis.
