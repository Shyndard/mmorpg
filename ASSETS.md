# Ressources

Les héros, habits, armes, monstres, maisons, végétaux, symboles, particules, paysages et animations ont été créés pour Frostvale en géométrie procédurale, SVG, CSS et shaders. Le projet contient leurs sources modifiables. Aucun modèle, son ou personnage extrait d’un autre jeu n’est inclus.

Les décors des activités sont des géométries originales de `client/world/activities.js`. Les couleurs du sol proviennent de `client/world/wilderness.js`, les figurants et leurs gestes réutilisent les modèles locaux de `client/models.js`. Les positions relatives et les objectifs sont définis dans `config/activities.json`. Aucun fichier tiers supplémentaire.

Les étangs, reflets et pierres des berges sont des géométries procédurales originales de `client/world/landmarks.js`.

La capitale de Soléclat, le château du Zénith, les monuments des huit autres régions et les cristaux de voyage sont des géométries originales de `client/world/provinces.js`. La roue du moulin tourne autour de son axe. Les reliefs, pictogrammes de paysage, contours et chemins de la carte sont calculés localement par `client/cartography.js` à partir des données du monde. Aucun téléchargement supplémentaire.

| Ressource              | Provenance                                                                                       | Licence                                |
| ---------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------- |
| Cinzel Bold latin      | [Cinzel Project Authors](https://github.com/NDISCOVER/Cinzel), paquet @fontsource/cinzel 5.3.1   | SIL OFL 1.1, assets/cinzel-LICENSE.txt |
| Lato Bold latin        | Łukasz Dziedzic, paquet [@fontsource/lato](https://www.npmjs.com/package/@fontsource/lato) 5.3.1 | SIL OFL 1.1, assets/lato-LICENSE.txt   |
| Three.js               | [three](https://www.npmjs.com/package/three)                                                     | MIT                                    |
| WebSocket pour Node.js | [ws](https://www.npmjs.com/package/ws)                                                           | MIT                                    |
| Tests de navigateur    | [Playwright](https://www.npmjs.com/package/playwright)                                           | Apache-2.0                             |
| Formatage              | [Prettier](https://www.npmjs.com/package/prettier)                                               | MIT                                    |

Les deux fichiers WOFF2 latins en graisse 700 sont copiés localement sans modification. Les licences des paquets npm sont disponibles avec leurs distributions après installation. Aucune ressource graphique ne dépend d’un CDN.

Les parcelles de céréales, arbres marqués, souches, couronnes et cercles d’alerte sont des géométries originales de `client/world/resources.js`, avec le sapin de `wilderness.js`. Les nouveaux pictogrammes sont tracés en SVG dans `client/icons.js`. Les mini-boss reprennent les modèles articulés originaux de Frostvale. Aucune dépendance cliente supplémentaire.

Les portraits des habitants utilisent les modèles de Frostvale rendus localement par Three.js. La hache, la faucille et leurs animations articulées sont des créations originales définies dans `client/models.js`. Le jeu génère les copeaux, la chute des arbres, la flexion des tiges et les projections de grains dans `client/world/resources.js`. La balance du marché et la jauge de coupe sont des créations SVG et CSS locales.

Les fanions du hall de Solveig sont des géométries originales dans `client/world/village.js`. Les pictogrammes du groupe, de la guilde et de la carte sont dessinés en SVG dans `client/icons.js`. La grande carte est tracée localement sur un canevas à partir du terrain et des paramètres du jeu. Les arbres exploitables réutilisent les conifères procéduraux de Frostvale.

Les filons, simples, meubles d’atelier, poissons, poulpes, poulpe familier dans sa boule et le golem agrandi de Désastroïde sont des géométries procédurales originales de `client/world/resources.js` et `client/models.js`. Les truites et les poulpes aquatiques utilisent des modèles articulés originaux dans `client/models.js`. Les pictogrammes du prêtre sont tracés en SVG dans `client/icons.js`. Le prêtre porte une tenue procédurale ivoire et or, un diadème et une masse, distincts du chapeau et du bâton du mage. Les familiers de boss réutilisent les créatures procédurales de Frostvale à échelle réduite. Le masquage des murs d’une maison occupée réutilise les matériaux procéduraux de cette maison. Aucune ressource tierce n’a été ajoutée.

Les gardes reprennent le squelette du guerrier avec un casque à panache et un bouclier créés pour Frostvale. Le ponton, la canne articulée et le moulinet sont générés dans `client/models.js`. Les bancs de truites et d’ombles, la ligne, le flotteur et les cercles à la surface de l’eau sont créés dans `client/world/fishing.js`. Les éclaboussures sont générées dans `client/world/resources.js` et le pictogramme de poisson est dessiné dans `client/icons.js`. Ces ajouts utilisent uniquement les primitives et les matériaux locaux.

Les silhouettes du carnet sont dessinées en SVG dans `client/catalog.js`. Les tentacules, la couronne, la sphère, la surface d’eau et les bulles sont des modèles animés originaux de `client/models.js`. Les bannières, les murs, les coffres, l’escalier, le lit et les tapis des maisons de guilde sont construits dans `client/world/village.js`. Ces ajouts utilisent uniquement les bibliothèques et polices locales du projet.

Le carnet et les conditions de capture s’inspirent du [journal de pêche de Final Fantasy XIV](https://na.finalfantasyxiv.com/lodestone/topics/detail/197e9c8b2f04efdecffe26bebe43b40551d1e3e8) et de [la pêche de Sea of Thieves](https://www.seaofthieves.com/news/fishing-in-sea-of-thieves). Les espèces, illustrations, valeurs et récompenses ont été conçues pour Frostvale.

## Grotte, équipement et paysages

La grotte, son portail et les surfaces d’attaque sont construits dans `client/world/arena.js`. Les pièces d’armure et les armes sont des géométries procédurales de `client/models.js`. Les cinq variantes des zones extérieures reprennent les squelettes du bestiaire de Frostvale avec des couleurs et des excroissances cristallines. Poulpocalypse reprend le squelette du poulpe impérial et possède une animation de tentacules et une couronne orbitale. Les cèdres, la cascade et le mobilier utilisent les primitives locales de `client/world`. Aucun modèle, texture ou paquet externe supplémentaire.

## Sac, tenue et zones de chasse

Les 123 illustrations du sac sont des dessins vectoriels originaux générés localement dans `client/item-art.js`. Les couleurs des poissons suivent `config/fishing.json`. Les emplacements vides sont dessinés en SVG dans `client/wardrobe.js`. L’essayage utilise le modèle du joueur, ses pièces et le moteur Three.js déjà distribué avec le jeu.

Les dix créatures supplémentaires, leurs armes, leurs animations et la nage sont des créations procédurales de `client/models.js`. Les décors de repaires et les motifs des arènes sont produits par `client/world/landmarks.js` et `client/world/arena.js`. Les références visuelles fournies pour [la disposition des emplacements](https://staticns.ankama.com/comm/news/dofus/devblog/05_2010/inventaire.jpg), [la vue du personnage](https://cdn-wow.mmoui.com/preview/pvw71811.png) et [la variété du bestiaire](https://wowpedia.fandom.com/wiki/Category:Bosses) ont servi d’inspiration. Tous les modèles et les illustrations restent locaux.

## Voyages, musique et récolte

Les cinq montures terrestres et leurs animations dans `client/riding.js`, la porte de guilde dans `client/world/village.js` et les rangées de céréales dans `client/world/resources.js` sont des modèles procéduraux originaux. Les ateliers utilisent les illustrations locales du sac. La [référence d’atelier fournie](https://i.pinimg.com/564x/b3/05/99/b30599497bbbd84762ed80b4890d1325.jpg) a inspiré la disposition des recettes et des ingrédients.

Les musiques instrumentales et les effets originaux ont été générés pour Frostvale avec Sound. Les deux ambiances de la vallée et des profondeurs ont été découpées avec des fondus et encodées en MP3 dans `assets/audio/`. Les bruitages de créatures, d’armes, de magie, d’eau et de déplacement sont regroupés dans `foley.wav` et `magic.wav`. Le moteur Web Audio de `client/sound.js` lit les extraits localement, sans service audio distant.

## Esprit du maître du jeu

La capuche, les yeux lumineux, la robe, le blason et les cristaux sont des géométries originales de Frostvale dans `client/models.js`. L’orbite reprend l’ancienne animation de `client/entities.js` et suit désormais le modèle. La palette, la lévitation et les paramètres des particules se règlent dans `config/gm-look.json`.

Les deux portraits du panneau MJ utilisent le rendu 3D local de `client/creation.js` avec les modèles du jeu. Les icônes proviennent de `client/icons.js`.

Le [manuel de World of Warcraft](https://us.media.blizzard.com/manuals/wow/wow-classic-manual-enUS.pdf#page=198) et [l’aide de Final Fantasy XIV](https://support.eu.square-enix.com/faqarticle.php?id=5383&kid=78805&la=2&ret=faq) ont servi de références pour identifier les MJ par une silhouette exclusive et une marque près du nom. Aucune ressource de ces jeux n’est intégrée.

## Journal des montures

Le fer à cheval est un dessin SVG original de `client/icons.js`. Les portraits et l’aperçu réutilisent les modèles de jeu de `client/riding.js` avec le moteur Three.js déjà distribué localement. Le [journal de WoW](https://warcraft.wiki.gg/wiki/Mount_collection) a inspiré la consultation, la rotation et le choix d’une favorite. Le [raccourci de Guild Wars 2](https://wiki.guildwars2.com/wiki/Mount) a inspiré le clic droit sur le bouton d’invocation. Aucun fichier de ces jeux n’est intégré à Frostvale.
