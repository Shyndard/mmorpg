# Frostvale · Donner une raison de revenir pendant six semaines

**Étude de gameplay du 28 décembre 2026** · Version examinée `292bfaa` · [Simulateur interactif](rythme-frostvale.html) · [Données calculées](audit-gameplay.json)

## Décision proposée

Je garderais les dix niveaux, les dix régions et les quatre classes pour la prochaine version. Je construirais d’abord une **campagne de 24 heures** et un premier cycle de **six semaines** autour de la reconstruction de la route de Soléclat. À six heures de jeu par semaine, le personnage atteint le niveau maximal vers la quatrième semaine. Les deux suivantes donnent une destination à son équipement, à son métier et à sa guilde. Un joueur qui avance deux fois plus vite doit trouver ces activités dès sa deuxième semaine.

Le risque principal est de rallonger les combats sans enrichir les décisions. Actuellement, les récompenses les plus importantes arrivent avant que le joueur ait besoin de comprendre les systèmes qui pourraient le retenir. La priorité est de rendre intéressantes les **deux premières heures**, puis de vérifier que les joueurs reviennent de leur propre initiative.

Dans cette étude, 300 joueurs simultanés constituent un scénario de conception. La [qualification technique](replication-v2.md) reste distincte. La version publique est toujours configurée pour dix joueurs.

## 1. Où le jeu va trop vite

### Les niveaux passent plus vite que les régions

Les [seuils](../config/experience.json) demandent en tout **8 835 XP**. Le [calcul réel des récompenses](../shared/rules.js) applique notamment le multiplicateur de la zone. Le tableau suit un héros qui change de région à chaque niveau, combat la première espèce de la faune locale à niveau égal et conserve l’excédent d’XP. Il ne valide aucune quête et ne tue aucun boss.

| Départ | Cible témoin | XP par victoire | Seuil à franchir | Victoires | Cumul |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | Marmotte moustachue | 30 | 60 | 2 | 2 |
| 2 | Sanglier des neiges | 50 | 160 | 4 | 6 |
| 3 | Loup de cristal | 78 | 315 | 4 | 10 |
| 4 | Gobelin frigorifié | 115 | 510 | 5 | 15 |
| 5 | Golem de glace | 184 | 750 | 4 | 19 |
| 6 | Sanglier de braise | 190 | 1 050 | 6 | 25 |
| 7 | Loup de malachite | 207 | 1 440 | 7 | 32 |
| 8 | Artificier des orages | 226 | 1 950 | 8 | 40 |
| 9 | Titan d’obsidienne | 246 | 2 600 | 11 | **51** |

Ces 51 combats représentent un budget d’XP. Le calcul ne démontre ni la survie à chaque affrontement ni la durée d’une partie. À deux minutes par victoire, recherche de cible comprise, et une heure d’autres activités, le modèle donne **2 h 42**. À cinq minutes par victoire avec la même heure annexe, il donne **5 h 15**. Aucune durée moyenne de joueur réel n’a été mesurée.

Dès la quinzième victoire du parcours, le dernier sort actif devient accessible sous réserve des prérequis. À terme, neuf points permettent d’acheter neuf des dix talents. Le joueur peut réinitialiser ses choix gratuitement. Les [montures](../config/mounts.json) suivent aussi le niveau, avec le poney dès le départ puis les deux autres aux niveaux 5 et 9. Une progression très courte termine donc plusieurs objectifs en même temps. [Talents](../config/talents.json) · [Attribution des gains](../server/progression.js) · [Réinitialisation](../server/economy.js)

### Les premiers combats laissent peu de temps pour apprendre

J’ai exécuté 25 duels par classe dans la simulation. Un héros neuf, son familier et une marmotte de niveau 1 commencent à deux mètres. Le héros attaque automatiquement et lance la première compétence dès que possible. Les gardes et les autres monstres sont retirés de la scène de mesure.

| Classe | Durée médiane du premier duel |
| --- | ---: |
| Voleur | 1,76 s |
| Guerrier | 2,44 s |
| Mage | 2,48 s |
| Prêtre | 5,24 s |

Le prêtre met déjà presque trois fois plus longtemps que le voleur dans cette situation. Multiplier uniformément les PV rendrait son initiation plus pénible. Garder une première victoire facile, puis introduire une esquive visible, une attaque à interrompre et une cible à secourir. Pour le prêtre, faire compter le soin utile d’un garde dans l’objectif du tutoriel. Les [soins effectifs d’un allié](../server/combat.js) donnent déjà du crédit sur ses monstres sous conditions.

Le jeu dispose déjà d’une difficulté élevée contre les monstres supérieurs. À deux niveaux d’écart, les facteurs d’écart seuls donnent environ **×2,50 aux dégâts entrants** et **×0,65 aux dégâts sortants de base concernés**, avant les autres calculs. Le passage de niveau rend toute la vie et la ressource. Tant qu’il arrive aussi souvent, ce remplissage réduit le besoin de préparer des repas. Je mesurerais l’usage des consommables après modification du rythme avant de toucher à la régénération. [Paramètres](../config/game.json) · [Statistiques](../server/data.js) · [Combat](../server/combat.js)

### Les récompenses se concurrencent

| Système | Situation observée | Effet probable à vérifier |
| --- | --- | --- |
| [Quêtes](../config/quests.json) | 18 uniques, 18 répétables après 24 h. Les neuf régions suivant le départ répètent le triplet chasse, exploration, fabrication. | Les joueurs comprennent vite la structure et peuvent éviter des quêtes peu rentables. |
| [Progression](../server/progression.js) | Au niveau 9, quatre Titans rapportent 984 XP. La quête correspondante en ajoute 63. Au niveau 10, les trois quêtes locales prévoient ensemble 330 XP que le serveur ne crédite plus et que le journal masque. | La chasse domine les quêtes de sa région. L’XP perd toute utilité au plafond. |
| [Équipement](../config/rewards.json) | Sur le parcours de 51 victoires, l’espérance est de 10,55 pièces pour cinq emplacements. Le tirage privilégie les pièces manquantes. Les mini-boss garantissent une pièce de la réserve de trophées compatible. | Le premier ensemble risque d’être remplacé avant de susciter une commande. Les doublons et les différences de puissance empêchent de déduire dix améliorations de ces dix pièces. |
| [Métiers](../config/professions.json) | Quatre métiers, huit rangs. Une récolte réussie ou une unité fabriquée rapporte un point. Le rang 4 arrive à 18 points et le rang 8 à 100. | Les recettes les plus simples et les achats en quantité peuvent suffire à monter un métier. |
| [Forge](../config/equipment.json) | Les 36 recettes d’équipement relèvent du mineur et 20 demandent le rang 4. Aucune n’exige un rang supérieur. La forge contrôle le rang et les ingrédients, sans appliquer les talents des recettes ordinaires. | Le mineur garde la finition de toutes les pièces. Les quatre derniers rangs apportent peu à cette activité. |
| [Commerce](../server/market.js) | Dix lots par vendeur. Les lots sont retirés à sa déconnexion. Les articles sont aussi rachetés par les PNJ spécialistes. | Deux joueurs qui jouent à des horaires différents se rencontrent difficilement par le marché. |
| [Guildes](../config/social.json) | Dix membres, trois rangs, treize contrats. Après validation, le compteur passe à −1 et reste sauvegardé. | Une guilde active peut finir ses objectifs tôt. Rien ne renouvelle actuellement cette liste. |

**Deux raccourcis particulièrement révélateurs.** Deux arbres et deux parcelles permettent de réclamer 40 points de renommée. Après ces validations, trois plats et un mini-boss portent le total à 110, au-dessus du rang maximal fixé à 100. Deux nouveaux personnages disposant chacun de 25 or peuvent déjà financer la maison à 45 or par don. Cela mérite un contrôle spécifique avant d’ouvrir davantage de places. [Contrats](../server/social.js) · [Maison](../server/housing.js) · [Sauvegarde des guildes](../server/guilds.js)

**Un exemple économique.** Pour 33 des 36 équipements, la revente au PNJ rapporte moins que celle des ingrédients directs. La cuirasse d’acier vaut 54 or contre 151 pour ses composants. Cela peut être sain si les autres joueurs paient sa valeur d’usage. Vérifier les prix réellement échangés avant de relever les tarifs PNJ, car les ventes créent déjà de l’or et alimentent aussi le coffre de guilde. En parallèle, le bonus de guilde maximal ajoute deux pièces par victoire, faisant passer la marmotte de 1 à 3 or hors revente. [Économie](../config/economy.json) · [Ventes et fabrication](../server/economy.js)

### Les activités locales peuvent déjà servir de base à la campagne

En complément de la version examinée, les fichiers de travail contiennent 34 activités locales distinctes des 36 quêtes. On y trouve sept parcours, sept chasses, sept énigmes, sept courses et six collectes. Le délai de répétition est de 30 minutes. Une tournée complète théorique représenterait 378 or et 1 134 XP avant application du plafond de niveau, sans compter les monstres tués. Ces totaux décrivent le catalogue, sans supposer que le parcours soit possible en une demi-heure. [Configuration locale](../config/activities.json) · [Calcul des récompenses](../shared/world.js) · [Validation](../server/progression.js)

Le barème dépend uniquement du niveau de la région. Au niveau 1, la tournée du facteur vaut 6 XP, soit un cinquième d’une marmotte. Au niveau 9, une activité vaut 54 XP contre 246 pour un Titan. Mesurer les temps de trajet, les échecs et les gains de chasse avant d’aligner les récompenses. Je relierais la tournée du facteur au premier convoi. Le courrier signale une route coupée, puis la livraison de bois et la préparation du pain permettent aux autres joueurs de faire partir le traîneau. Le journal montre qui a contribué et ce que le convoi a débloqué. Le même contenu donne ainsi une raison de retrouver ces personnes.

### De bons combats de boss, peu de raisons de former une équipe régulière

Les [tests d’arène](../tests/raid.test.js) ont vaincu Désastroïde en 145 secondes et Poulpocalypse en 181 secondes avec un mage équipé, des repas et une esquive automatisée. Ils prouvent qu’un parcours solo existe. Ils ne mesurent pas la difficulté pour un groupe humain. Les [neuf puits](../config/expeditions.json) réutilisent trois vagues et une réserve commune de cinq trésors, avec quatre minutes pour finir et sept minutes de délai par héros et par puits. Le rythme est adapté à une découverte en voyage. Il manque un objectif qui se prépare sur plusieurs sorties.

## 2. Ce que montrent les autres jeux

Les publications des studios décrivent leurs choix. Elles ne prouvent pas qu’une mécanique aura le même effet dans Frostvale. Une étude de Park et ses coauteurs sur 51 104 joueurs associe davantage la longévité initiale aux accomplissements et celle des joueurs au niveau maximal aux liens sociaux. C’est une corrélation observée dans un jeu, utile pour choisir les hypothèses à tester. [Achievement and Friends](https://arxiv.org/abs/1702.08005)

| Référence | Ce que décrit la source | Adaptation proposée |
| --- | --- | --- |
| Guild Wars 2 | Les maîtrises réutilisent l’expérience après le plafond et donnent notamment des possibilités de déplacement. Le studio a aussi révisé les récompenses des régions de bas niveau. [Maîtrises](https://www.guildwars2.com/en/news/reimagining-progression-the-mastery-system/) · [Ajustement des niveaux](https://www.guildwars2.com/en/news/dynamic-leveling-adjustment/) | Les vétérans apprennent à guider une caravane ou à repérer des courants de pêche. Leur puissance est ajustée lors d’un événement de débutants. |
| Final Fantasy XIV | La roulette choisit une mission déjà ouverte et offre un bonus quotidien par catégorie. [Manuel officiel](https://na.finalfantasyxiv.com/game_manual/pp/) | Une file commune propose un puits où un groupe attend. Récompenser le mentorat et laisser le choix d’une autre activité. |
| Albion Online | Le marché noir rachète des objets fabriqués pour alimenter certains butins, selon l’activité des joueurs. [Mise à jour Hector](https://albiononline.com/update/Hector) | Les caravanes utilisent des fournitures fabriquées localement. Borner les achats PNJ par les besoins de l’événement. |
| World of Warcraft | Les commandes permettent de fournir des composants et de proposer une commission à un artisan. [Métiers de Dragonflight](https://worldofwarcraft.blizzard.com/en-us/news/23876529/dragonflight-making-it-with-professions) | Une aventurière fournit son encre abyssale et paie la finition de son arme à un spécialiste. |
| Lost Ark | Une partie des occasions manquées alimente un bonus de repos plafonné. [Guide des quêtes](https://www.playlostark.com/en-us/game/guide/quests-guide) | Permettre de récupérer une partie d’un objectif hebdomadaire manqué. Éviter la multiplication des obligations quotidiennes. |
| Guild Wars 2 | Les récompenses cosmétiques précédentes restent accessibles dans une section dédiée. [Chambre forte du sorcier](https://help.guildwars2.com/hc/en-us/articles/19617357502867-Secrets-of-the-Obscure-Wizard-s-Vault) | Un retardataire peut encore obtenir la bannière du premier convoi. |
| EVE Online | Le studio publie des bilans de production et de création et destruction monétaires. [Rapport économique](https://www.eveonline.com/news/view/monthly-economic-report-november-2024) | Suivre chaque semaine les flux d’or par origine et les quantités d’objets réellement consommées. |

## 3. Proposition de rythme à tester

Toutes les valeurs qui suivent sont des hypothèses de conception. Les fichiers de configuration restent inchangés.

### Une campagne de 24 heures avec des décisions dès la première séance

| Niveau atteint | XP du palier | Temps cumulé visé | Ce qui change dans la manière de jouer |
| --- | ---: | ---: | --- |
| 2 | 250 | 15 min | Première compétence au choix après un secours, une chasse ou une réparation |
| 3 | 750 | 1 h | Premier itinéraire de caravane et première commande |
| 4 | 1 500 | 2 h 30 | Choix entre deux variantes de spécialité et ouverture des puits guidés |
| 5 | 1 500 | 4 h | Accès à la dernière compétence active et à une première expédition en équipe |
| 6 | 2 500 | 6 h 30 | Premier projet durable de hameau, choix d’un atelier spécialisé |
| 7 | 3 500 | 10 h | Désastroïde, introduction aux missions de protection et d’interruption |
| 8 | 4 000 | 14 h | Accès aux plans avancés et à une route commerciale à risque facultative |
| 9 | 4 500 | 18 h 30 | Préparation de la plongée derrière la cascade et assemblage d’une pièce signature |
| 10 | 5 500 | 24 h | Poulpocalypse, défense de Soléclat et choix d’une maîtrise |

**Principe de calcul.** La cible est de 1 000 XP par heure de jeu actif, trajets et préparation compris. Une sortie de vingt minutes pourrait donner 80 XP pour quatre combats ordinaires, 155 pour la mission et 85 pour une contribution publique, soit 320 XP. Une sortie artisanale pourrait donner 100 XP pour une collecte diversifiée, 150 pour une commande livrée et 70 pour le chantier associé. Trois sorties de ce type donnent 960 XP en une heure. Les variantes plus difficiles doivent compenser les échecs et les temps de recherche de groupe. Chaque objectif doit être crédité une seule fois.

Ne changer que les seuils laisserait intact l’écart entre une marmotte à 30 XP et un Titan à 246. Pour l’essai, utiliser des récompenses de combat par difficulté et temps réel observé, autour de 20 XP pour la cible de référence. Mesurer aussi la chasse intensive en zone. À 100 victoires par heure, 20 XP donnent déjà le double de la cible. Ajuster alors la répartition des gains entre activités, sans rendre les monstres ordinaires inutiles. Les achats, les transferts et les fabrications revendues entre ses propres personnages ne doivent pas générer d’XP de commande.

- **3 heures par semaine** donnent environ huit semaines de campagne. Prévoir un point d’arrêt utile toutes les 20 à 30 minutes.
- **6 heures par semaine** donnent quatre semaines de campagne. Une guilde peut organiser deux rendez-vous, dont un seul suffit pour participer à son projet.
- **12 heures par semaine** donnent deux semaines de campagne. Les maîtrises, les défis de groupe et les spécialisations doivent être disponibles à ce moment-là.
- **24 heures par semaine** permettent d’atteindre le plafond en une semaine. Un joueur intensif doit pouvoir devenir guide, artisan réputé ou organisateur d’événements. La durée de la campagne seule ne suffira jamais à le retenir six semaines.

### Le premier quart d’heure à Fort-Givre

Une avalanche a coupé la route de Pinson. Le joueur voit des blessés, un chariot cassé et des marmottes qui emportent les provisions. Le panneau de départ propose trois interventions équivalentes. Les chasseurs reprennent des sacs ou protègent les porteurs. Les artisans scient des renforts ou préparent des rations. Les explorateurs balisent un détour et secourent un éclaireur. Chaque contribution fait avancer le même départ de convoi.

Le premier geste utile débloque une démonstration de compétence en moins de cinq minutes. Le premier choix permanent, réversible en ville, arrive vers quinze minutes. À la fin de la séance, le journal indique le prochain objectif personnel, la commande attendue par un autre joueur et l’heure du prochain départ. Limiter le nombre d’objectifs affichés en même temps à trois.

Si le convoi échoue, un chemin plus long s’ouvre et les joueurs récupèrent une partie de leur cargaison. L’échec génère une mission de sauvetage et aucune région essentielle ne reste bloquée. Un joueur seul peut terminer une petite livraison avec les PNJ.

### Six semaines autour de la route de Soléclat

| Période indicative | Question posée aux joueurs | Conséquence visible |
| --- | --- | --- |
| 1 · Fort-Givre et Pinson | Qui sécurise le col et qui ravitaille le premier convoi ? | Un pont réparé donne accès à un raccourci. |
| 2 · Givreval et les Confins | Faut-il rouvrir la mine ou reconstruire le moulin en premier ? | Les ateliers choisis changent les commandes proposées. |
| 3 · Les Landes | Comment détourner les fragments de Désastroïde ? | Les guildes équipent des balises et gagnent une variante de raid. |
| 4 · La cascade | Qui prépare les vivres, les lanternes et le matériel de plongée ? | L’expédition révèle les recettes abyssales et un bassin de guilde. |
| 5 · Soléclat | Quelle porte défendre pendant le siège ? | Les convois protégés déterminent quels services temporaires ouvrent. |
| 6 · Fête des aurores | Quels exploits la vallée va-t-elle conserver ? | Bannières, trophées de pêche, chasse chromatique et monuments de guilde. |

Ce calendrier donne un thème commun au royaume. Il laisse les chapitres précédents accessibles et les joueurs rapides peuvent avancer dans leur histoire. En fin de cycle, faire varier les routes, les menaces et les commandes publiques. Conserver les héros, leurs métiers, leurs objets et les souvenirs de la guilde. Avec les règles actuelles, l’état partagé du monde reste en mémoire. Après redémarrage, reconstruire le thème à partir du calendrier et conserver les jalons personnels et de guilde dans leurs sauvegardes. Une évolution durable du terrain commun demanderait une décision distincte sur la persistance.

## 4. Concevoir pour 300 joueurs simultanés

### L’ouverture du royaume

Le monde généré contient 3 352 monstres ordinaires. La Lisière en accueille 39, dont 28 marmottes. Seulement sept marmottes se trouvent à moins de 60 mètres du départ. Pour 300 héros cherchant deux victoires chacun, il faut 600 crédits de quête.

Avec sept cibles, un seul bénéficiaire par victoire et une première vague disponible, il faudrait 85 réapparitions successives de 18 secondes, soit **25 min 30 s** avant la dernière vague. Sur les 28 marmottes, ce délai théorique tombe à **6 min 18 s**. Avec quatre bénéficiaires effectifs par victoire sur les 28 cibles, il tombe à **1 min 30 s**. Ce sont des scénarios de répartition parfaite hors trajets et combats. La participation multiple existe déjà. Le partage d’XP à proximité ne valide pas automatiquement l’objectif de quête pour tout le groupe. [Règles de crédit](../server/combat.js)

Pour le lancement, répartir les nouveaux venus entre six points de mission, afficher le lieu le moins chargé et créditer les actions utiles. Enregistrer soins effectifs, protection, interruptions, livraisons et dégâts. Un seul coup opportuniste ne devrait pas donner automatiquement le gros lot d’une bataille publique. Conserver le crédit souple pour les ennemis qui meurent trop vite pour permettre une contribution longue.

**Autre risque de concentration.** Le monde compte six bancs de pêche de base et six lacustres. Une récolte réserve le point à un personnage et la repousse prend 32 secondes. Le débit stationnaire théorique des six premiers bancs est donc inférieur à 11,25 prises réussies par minute, même en oubliant le temps du lancer. À 60 pêcheurs, une série de trois prises chacun demanderait plus d’un quart d’heure à ce rythme. Tester des places individuelles sur un banc partagé et limiter le rendement des familiers automatisés sur les ressources rares. [Récolte](../server/woodcutting.js) · [Repousse](../server/economy.js)

### Une soirée ordinaire

Un scénario de dimensionnement du contenu pourrait répartir 300 joueurs entre 60 en ville, 90 en exploration ou récolte, 60 dans quinze groupes de quatre, 60 sur trois fronts de défense et 30 en commerce, mentorat ou collection. Mesurer ensuite les effectifs observés par activité. Si 180 joueurs convergent vers la même porte, ouvrir des objectifs secondaires qui contribuent au même résultat.

- Conserver les groupes de quatre. Tester des guildes de 20 à 30 membres avec une attribution des chambres indépendante de l’adhésion. À dix membres et 25 % de présence simultanée supposée, une guilde réunit en moyenne 2,5 personnes. À 24 membres, la même hypothèse en donne six.
- Proposer un tableau de recherche commun avec durée estimée, objectif, langue et place libre. Pouvoir continuer à récolter en attendant. Offrir un renfort PNJ en mode histoire si le recrutement échoue.
- Pour les nouveaux venus, conserver le duel consenti et réserver les affrontements ouverts aux itinéraires à risque annoncés. Les gardes actuels punissent une agression déjà engagée. Les routes de départ doivent rester praticables pour les nouveaux et les artisans.
- Pour un boss public, compter les participants actifs. Aujourd’hui, la vie maximale augmente de 62 % par héros supplémentaire présent dans le rayon et ne redescend pas quand des joueurs partent pendant le combat. À 30 présents, le multiplicateur atteint 18,98. Réévaluer les participants entre les phases, préserver la fraction de vie restante et répartir les joueurs entre plusieurs tâches. [Gestion des raids](../server/raid.js)

### Les joueurs simultanés ne mesurent pas la fidélité

Avec 300 joueurs **en moyenne** sur 24 heures, le royaume doit produire 7 200 heures-joueurs par jour. Pour 1 h 30 par joueur actif et par jour, cela représente 4 800 joueurs actifs quotidiens. Une pointe de 300 joueurs n’implique pas ce volume. Mesurer séparément la pointe du soir, la moyenne horaire, les joueurs uniques et le retour des cohortes. La conception doit aussi fonctionner à 30 joueurs au petit matin.

## 5. Donner une valeur durable aux activités

### Faire travailler les métiers ensemble

Prototyper le **Phare de poche**, déjà présent dans le catalogue. Aujourd’hui, cet objet de rang 8 se revend 354 or et n’entre dans aucune autre recette. Lui donner un effet concret dans les puits, par exemple révéler une salle secondaire. Le mineur fabrique le prisme, le bûcheron le boîtier, le pêcheur fournit le vernis et le paysan les provisions de l’équipe. Le phare reste acquis. Les expéditions consomment une recharge et des vivres, ce qui entretient la demande. Le chemin principal reste accessible avec une lampe prêtée.

1. Garder les bases de tous les métiers accessibles. Après le rang 4, proposer deux spécialisations actives par personnage, modifiables en ville. Donner à chaque métier au moins une finition d’équipement et une fourniture consommée régulièrement.
2. Tester une première pièce garantie adaptée à la classe, puis ramener la probabilité d’équipement complet sur les monstres ordinaires vers 3 à 6 %. Remplacer une partie des doublons par des composants choisis selon la région. Préserver une source de fragments pour les 16 recettes qui consomment du recyclage.
3. Donner aux boss des matériaux de signature échangeables et un progrès garanti vers le plan souhaité. Après quatre victoires qualifiées, permettre le choix d’un plan. Laisser l’apparence rare au hasard.
4. Mettre les commandes en relation avec les besoins des joueurs. Le donneur d’ordre fournit les matériaux rares et une commission. Le serveur réserve ces apports, confirme la livraison et paie une seule fois. Avec le marché actuel en mémoire, commencer avec les deux participants connectés et restituer les apports en cas d’annulation. Le commerce hors connexion exige des garanties supplémentaires contre la perte ou la duplication.
5. Mesurer les flux d’or avant d’ajouter des taxes. Comparer les pièces créées par les monstres, les quêtes, les ventes PNJ et les commissions de guilde aux dépenses définitives. Les transferts entre joueurs et les dons au coffre déplacent l’or. Les achats d’améliorations et les frais d’expédition le retirent.

### Garder des objectifs après le niveau maximal

**Spécialisation de classe.** Au niveau 4, faire choisir entre deux effets réversibles sur une compétence. Le prêtre choisit entre un bouclier renforcé sur une cible et une protection de groupe plus légère. Le guerrier choisit entre une charge d’interruption et une intervention défensive. Prévoir des solutions alternatives par le placement et les objets, afin qu’une composition particulière ne bloque pas la sortie.

**Expédition de 20 à 30 minutes.** Réutiliser les puits pour trois familles de salles, sauvetage, transport et défense de balise. L’équipe choisit un détour risqué après la deuxième salle. Poulpocalypse garde son scénario solo. Dans une variante à quatre, deux héros activent des vannes pendant que les autres détournent les rejetons. À la phase suivante, l’encre impose de transporter ensemble le phare. Les alertes restent lisibles même avec peu d’effets graphiques.

**Guildes.** Conserver les treize contrats comme initiation et ajouter des commandes hebdomadaires au choix. Un projet de moulin de sept jours demande des planches, des rivets, des rations et deux escortes. Le volume dépend des contributeurs récents et reste stable pendant le projet. Un petit groupe peut terminer le projet sur plusieurs semaines. Les grandes guildes gagnent des options décoratives, sans avantage économique cumulatif par monstre.

**Collection et maîtrise.** Après le niveau 10, orienter l’XP vers les voies de guide, naturaliste ou maître artisan. Réutiliser les 12 poissons, les variantes chromatiques et les familiers dans un musée de guilde. À 2,5 % de chance par apparition éligible, il faut environ 119 apparitions indépendantes pour avoir 95 % de chances de voir un chromatique d’une espèce précise. Ce calcul ne garantit pas la capture du crédit en monde partagé. Donner des indices, permettre une découverte collective et maintenir les récompenses principales accessibles sans tirage rare.

## 6. Première version jouable et validation

| Ordre | Contenu à livrer | Critère de décision proposé |
| --- | --- | --- |
| 1 | Fort-Givre, trois départs possibles, une caravane, une commande et un choix de talent | Premier choix médian en 10 à 20 minutes. Au moins 90 % des nouveaux arrivants attendent moins de 90 secondes une cible ou une ressource du tutoriel. |
| 2 | Deux heures de campagne, deux métiers interdépendants, soin et défense crédités | Écart de progression inférieur à 25 % entre classes à expérience comparable. Comparer aussi les joueurs solo et en groupe. |
| 3 | Projet de guilde, premier puits avec embranchement et tableau de recrutement | Mesurer le délai de groupe et la part de joueurs qui rejouent avec un partenaire d’une séance précédente. |
| 4 | Test de sept jours, puis extension progressive des régions | Vérifier le retour à J7, les prix, les abandons de quêtes et les répétitions. Étendre uniquement les activités que les joueurs choisissent de refaire. |
| 5 | Campagne complète, maîtrises, variantes de boss et cycle de six semaines | Niveau 10 médian visé entre 20 et 30 heures actives chez ceux qui l’atteignent. Publier aussi la proportion qui abandonne avant ce palier et le retour à J28. |

**Protocole.** Tester d’abord avec 12 à 20 personnes observées, dont des débutants, des habitués de MMO et des profils artisans. Relever les moments où le joueur ne sait plus quoi faire. Comparer ensuite deux cohortes jouant aux mêmes horaires avec une densité similaire, en conservant une version de référence. Éviter de mélanger des barèmes économiques différents sur le même marché. Les petits groupes permettent de trouver des défauts, sans établir statistiquement un gain de rétention.

Mesurer le temps actif hors menus prolongés et inactivité, le niveau, l’origine de l’XP, le nombre de morts, l’attente avant interaction, les ventes entre comptes distincts, les dépenses nettes et les partenaires retrouvés. Pour J1, J7 et J28, compter les comptes revenus jouer le jour considéré parmi les nouveaux comptes ayant eu le temps d’atteindre cette échéance. Publier les effectifs et les incertitudes. Si la durée augmente mais que moins de joueurs reviennent, retirer les étapes répétitives avant de rallonger encore la progression.

**Préserver les personnages existants.** Tester les nouvelles courbes dans un environnement séparé. Pour une future migration, conserver le niveau, la fraction du palier déjà acquise, les talents et les possessions. Proposer le chapitre de départ en mode mentor. Les quêtes et contrats sauvegardés utilisent des indices. Prévoir des identifiants stables et une table de correspondance avant de réordonner les listes.

### Reproduire les constats

Depuis la racine du dépôt avec Node.js 22.12 ou plus récent et les dépendances installées, exécuter `node tools/audit-gameplay.js`. Le [script](../tools/audit-gameplay.js) ne se connecte à aucun compte et n’écrit aucune sauvegarde. Il lit les configurations et utilise la simulation locale sans moteur 3D. Le [résultat archivé](audit-gameplay.json) distingue les seuils, les apparitions initiales, les duels et les valeurs des composants aux prix de revente PNJ. Les calculs de trajet, de fréquentation et de rentabilité entre joueurs restent des hypothèses à valider avec des sessions réelles.
