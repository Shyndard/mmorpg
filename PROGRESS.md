# État du prototype

## Livré

- Client Three.js en français, caméra à la troisième personne, personnalisation, quatre classes dont le prêtre et trois races.
- Serveur unique à 25 Hz, dix places, chat, PvE coopératif et données de session en mémoire.
- Authentification Authentik facultative. Le compte `akadmin` reçoit le rôle de maître du jeu.
- Cinq zones reliées, intérieurs, mine, eau, nage, neige, crépuscule et éclairage synchronisé.
- Cinquante-quatre créatures ordinaires, dont les truites et les poulpes aquatiques, cinq mini-boss, Vesper et sept habitants.
- Dix niveaux, seize compétences, vingt-huit passifs et quatre arbres de talents.
- Sept quêtes, quatre métiers à quatre rangs, quatorze recettes d’artisanat, seize recettes d’équipement, or et hôtel des ventes.
- Équipement en cinq emplacements, consommable assignable sur la touche 5, familiers invocables et révocables, tâches activables.
- Menu, aide, mini-carte, carte interactive, interface de combat, statistiques F3, commandes locales et commandes tactiles.
- Cinq zones de difficulté, compétences visibles après apprentissage et coupe des sapins du décor hors du village, en plus des parcelles balisées.
- Groupes de quatre joueurs avec partage d’XP à 15 m, guildes de dix membres, hall de Solveig, six contrats, trois rangs, coffre et maison de guilde.
- Modèle distinct du prêtre, carte des Confins, transparence du bâtiment occupé et panneau du maître du jeu, y compris le passage de tous les héros au niveau maximum.

## Vérifications effectuées

Les 43 tests de `npm test` passent. Ils couvrent les combinaisons de héros, les animations, la caméra, les collisions, les déplacements, les seize compétences, la coopération, les niveaux, la mort et le retour au village. Les tests réseau ouvrent jusqu’à dix connexions WebSocket et vérifient la réinitialisation du serveur. L’authentification facultative est testée avec un fournisseur simulé. Le test d’administration vérifie que seul le compte Authentik `akadmin` reçoit le rôle de maître du jeu, et que ce rôle peut placer tous les héros connectés au niveau 10. README.md décrit l’ouverture du panneau par Échap, ARCHITECTURE.md décrit le message `gm` et le plafond de niveau.

La suite `tests/adventure.test.js` vérifie les prérequis, un passif de soin, la redistribution de points, le calcul d’XP, le butin au niveau maximal, l’évitement de l’onde de choc, la repousse des parcelles, les recettes, les prix, les objectifs en chaîne, le prêtre, l’équipement, la nage, les familiers et le consommable de la barre. Les essais du marché couvrent notamment les prix invalides, les achats concurrents, le retrait et la déconnexion du vendeur.

Les tests de récolte vérifient les gestes prématurés, périmés ou répétés, l’absence de récompense en cas d’échec, la concurrence sur un tronc ou une parcelle, les interruptions et la déconnexion. Les tests de moisson couvrent le rendement normal, le bonus, l’expérience de paysan et la repousse des deux céréales. Les douze combinaisons de race et de classe passent le test d’animation. Un test client vérifie que l’entrée dans l’auberge rend seulement cette maison transparente, puis lui rend son opacité à la sortie.

Un passage dans Chromium a montré l’arbre de talents au niveau 10, avec les cinq nouveaux passifs, ainsi que le bouton du maître du jeu « Mettre tout le monde au niveau max », sur une vue large et une vue étroite. La suite `npm run test:browser` n’a pas été relancée. Les vérifications graphiques antérieures avaient contrôlé le prêtre, l’invocation et la révocation du familier, le familier Ronflette, les tâches, la carte dans les Confins, le menu d’aide, le panneau du maître du jeu et la transparence de l’auberge.

Les tests de simulation vérifient la limite de partage d’XP, les alliés tombés et hors de portée, les gains sans doublon, la confidentialité des canaux et la réplication des jauges à distance. Ils couvrent les invitations expirées ou usurpées, les changements de chef, les droits des officiers et le paiement unique des contrats au hall. Une même espèce est comparée dans les cinq zones. Les tests cherchent un emplacement de coupe accessible pour chacun des sapins exploitables de la graine actuelle et vérifient la réplication d’une souche éloignée.

## Mesures et limites

- La suite graphique vérifie un des six contrats et deux arbres du décor. Le test géométrique de portée ne garantit pas un chemin continu depuis le village jusqu’à chaque arbre. La lisibilité dans une forêt dense et l’équilibre des cinq zones restent à évaluer avec plusieurs joueurs.
- Avant l’extension, une vue de Fort-Givre avec deux joueurs et le profil faible a affiché 133 appels de dessin et environ 235 000 triangles. Le rendu logiciel SwiftShader a affiché environ 1 image par seconde pendant les essais concurrents. Cette machine ne permet pas de confirmer les objectifs de 30 ou 60 images par seconde sur GPU à 1080p.
- Les dix connexions ont été testées avec des clients réseau. Les essais graphiques ont couvert deux joueurs simultanés sur une machine. Le jeu sur plusieurs ordinateurs physiques, le réseau distant et les autres navigateurs restent à vérifier.
- Les collisions utilisent des volumes simplifiés. De petits objets décoratifs peuvent être traversés. Les monstres contournent les obstacles localement et peuvent abandonner une poursuite complexe.
- L’interface fonctionne au clavier, à la souris et au toucher. Le prototype ne comprend ni reprise de session, ni hébergement Internet. Le flux OIDC réel dépend encore de l’application Authentik et de ses identifiants.
- Les tests graphiques couvrent un mini-boss et une partie des recettes et des quêtes. Les autres variantes et l’équilibrage en groupe restent à évaluer en partie réelle. Le mode V utilise le verrouillage du pointeur quand le navigateur l’autorise. Sinon la rotation s’arrête aux bords de la fenêtre.
