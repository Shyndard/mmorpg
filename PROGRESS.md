# État du prototype

## Livré

- Client Three.js en français, caméra à la troisième personne, personnalisation, trois classes et trois races.
- Serveur unique à 25 Hz, dix places, chat, PvE coopératif et données de session en mémoire.
- Cinq zones reliées, intérieurs, mine, eau, neige, crépuscule et éclairage synchronisé.
- Quarante-cinq créatures initiales de cinq espèces, quatre habitants, neuf compétences et cinq niveaux.
- Menu, aide, mini-carte, interface de combat, statistiques F3 et commandes locales.

## Vérifications effectuées

Essais sous Node.js 24 avec Chromium 141 et Playwright. L’installation et le démarrage ont été rejoués dans une copie décompressée sans dépendances préinstallées. La page d’accueil et le module Three.js sont servis par le même processus.

Les **15 tests** exécutés par `npm test` passent. La suite couvre les points suivants.

- Animations des neuf combinaisons de héros et des cinq espèces, indépendance des articulations et absence de valeurs non finies.
- Rotation, zoom et collision de caméra près de la fontaine, saut, réception et contrôle de vitesse.
- Trajet sans téléportation avec des entrées ordinaires et invincibilité de test. Entrée et sortie de l’auberge, ruines, pont vers le lac, forêt, puis galerie jusqu’à Z = −250.
- Portée et ligne de vue, neuf compétences, ressources et délais, attribution de l’expérience aux participants actifs, niveau 5, mort et retour au village.
- Dix connexions WebSocket simultanées, rejet de la onzième, communication, déconnexion, synchronisation des états et réinitialisation après un nouveau lancement du processus.

Les essais Playwright ont utilisé des contextes de navigation indépendants sur un même ordinateur. Le scénario crée Astrid et Borin, lit les mouvements répliqués et le chat, fait apparaître une marmotte avec une commande locale, la cible avec Tab et déclenche les compétences avec la touche 1. Les deux héros obtiennent chacun 30 XP. Il contrôle ensuite le menu, crée un nain voleur, vérifie le sprint et l’heure partagée. La variable `STEP_FRAMES=1` permet d’espacer manuellement les images durant cette suite sur une machine sans GPU. Les sockets et la simulation continuent en temps réel.

Les captures examinées incluent l’écran de création, le village et le combat à deux, le trajet forestier, le lac et la mine. Le cadrage du héros a été ajusté et les éléments du décor proches de la caméra ont été revus.

## Mesures et limites

- Une vue de Fort-Givre avec deux joueurs et le profil faible a affiché 133 appels de dessin et environ 235 000 triangles. Le rendu logiciel SwiftShader a affiché environ 1 image par seconde pendant les essais concurrents. Cette machine ne permet pas de confirmer les objectifs de 30 ou 60 images par seconde sur GPU à 1080p.
- Les dix connexions ont été testées avec des clients réseau. Les essais graphiques ont couvert deux joueurs simultanés sur une machine. Le jeu sur plusieurs ordinateurs physiques, le réseau distant et les autres navigateurs restent à vérifier.
- Les collisions utilisent des volumes simplifiés. De petits objets décoratifs peuvent être traversés. Les monstres contournent les obstacles localement et peuvent abandonner une poursuite complexe.
- L’interface cible un ordinateur avec clavier et souris. Le prototype ne comprend ni contrôles tactiles, ni reprise de session, ni hébergement Internet.

En rendu continu sur le moteur logiciel, la vérification à deux est allée jusqu’à l’attribution de l’XP avant la fin de la fenêtre d’essai. La suite image par image couvre aussi le troisième personnage et le changement d’heure. Le test de coopération attend désormais que les deux navigateurs aient reçu le même identifiant de créature avant de cibler.
