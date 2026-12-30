# Ressources

Les héros, habits, armes, monstres, maisons, végétaux, symboles, particules, paysages de Frostvale et animations ont été créés pour Frostvale en géométrie procédurale, SVG, CSS et shaders. Le projet contient leurs sources modifiables. Aucun modèle, son ou personnage extrait d’un autre jeu n’est inclus.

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

Les musiques instrumentales et les effets originaux ont été générés pour Frostvale avec Sound. Les deux ambiances de la vallée et des profondeurs ont été découpées avec des fondus et encodées en MP3 dans `assets/audio/`. L’ambiance de Plélan-le-Grand, `plelan.mp3`, est une boucle originale de nappes, d’arpèges et de basse, sans reprise d’une bande-son existante. Près d’un extraterrestre, `alien.mp3` se mêle progressivement à l’ambiance, puis s’efface de la même façon : une boucle originale d’ostinato analogique, de pouls grave, de basse et de mélodie clairsemée, en harmonie mineure, inspirée d’une tension de science-fiction, sans reprise d’un thème existant. Le fondu dure environ deux secondes et demie. Les bruitages de créatures, d’armes, de magie, d’eau et de déplacement sont regroupés dans `foley.wav` et `magic.wav`. Le moteur Web Audio de `client/sound.js` lit les extraits localement, sans service audio distant.

## Esprit du maître du jeu

La capuche, les yeux lumineux, la robe, le blason et les cristaux sont des géométries originales de Frostvale dans `client/models.js`. L’orbite reprend l’ancienne animation de `client/entities.js` et suit désormais le modèle. La palette, la lévitation et les paramètres des particules se règlent dans `config/gm-look.json`.

Les deux portraits du panneau MJ utilisent le rendu 3D local de `client/creation.js` avec les modèles du jeu. Les icônes proviennent de `client/icons.js`.

Le [manuel de World of Warcraft](https://us.media.blizzard.com/manuals/wow/wow-classic-manual-enUS.pdf#page=198) et [l’aide de Final Fantasy XIV](https://support.eu.square-enix.com/faqarticle.php?id=5383&kid=78805&la=2&ret=faq) ont servi de références pour identifier les MJ par une silhouette exclusive et une marque près du nom. Aucune ressource de ces jeux n’est intégrée.

## Journal des montures

Le fer à cheval est un dessin SVG original de `client/icons.js`. Les portraits et l’aperçu réutilisent les modèles de jeu de `client/riding.js` avec le moteur Three.js déjà distribué localement. Le [journal de WoW](https://warcraft.wiki.gg/wiki/Mount_collection) a inspiré la consultation, la rotation et le choix d’une favorite. Le [raccourci de Guild Wars 2](https://wiki.guildwars2.com/wiki/Mount) a inspiré le clic droit sur le bouton d’invocation. Aucun fichier de ces jeux n’est intégré à Frostvale.

## Relief de Plélan-le-Grand

© IGN, [RGE ALTI®](https://geoservices.ign.fr/rgealti), [Licence Ouverte Etalab 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). Extraction du 30 décembre 2026 via le [service WMS raster de la Géoplateforme](https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities), couche `ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES` (modèle numérique de terrain). Les couleurs et l’ombrage sont produits localement.

L’origine du jeu correspond au 12 rue des 3 Moutons, 35380 Plélan-le-Grand, BAN `35223_0085_00012`, WGS84 47.995502, −2.10898. En Lambert-93 (EPSG:2154), X = 319207.85 + x, Y = 6778447.05 − z. Le premier sommet est au nord-ouest (313447.85, 6782543.05), le dernier au sud-est (320167.85, 6777487.05). La requête déborde de 2 m sur chaque bord pour aligner les centres des pixels sur les sommets.

Pour refaire l’extraction hors jeu, depuis la racine du dépôt, utilisez les commandes suivantes.

```sh
curl -fSL "$(node tools/import-plelan.js)" -o /tmp/plelan.bil
node tools/import-plelan.js /tmp/plelan.bil
```

Le script lit 1 681 × 1 265 flottants BIL 32 bits petit-boutistes, du nord au sud, espacés de 4 m. Il soustrait 134,85 m, arrondit au centimètre et lisse localement les triangles dépassant la pente de marche. L’extrait livré mesure 134,85194 m à l’origine et a nécessité six ajustements de triangles. Le résultat est stocké dans `config/plelan-grid.json` en entiers signés de 16 bits petit-boutistes encodés en base64. Le jeu n’appelle aucun service IGN. L’IGN peut actualiser son modèle après cette extraction.

SHA-256 du BIL utilisé `adfb3d00aca66e40cf9035f2c505f3ac57341f29a64a7dd5c4531e4247bd1098`.


## Paysage de Plélan-le-Grand

Extraction du 30 décembre 2026 via le [service WFS de la Géoplateforme](https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities), sous [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).

- IGN, [BD TOPO®](https://geoservices.ign.fr/bdtopo), couches `BDTOPO_V3`. Le jeu retient 2 981 bâtiments, 1 498 tronçons de voirie, 957 zones de végétation, 56 surfaces d’eau, 10 terrains de sport, deux cimetières et 69 conduits busés. Les couches `plan_d_eau` et `surface_hydrographique` permettent de nommer l’étang des Forges et de tracer ses rives. Le repère MJ est un sommet de l’axe routier Les Forges de Paimpont sur la rive sud. Le site des [anciennes forges](https://pop.culture.gouv.fr/notice/merimee/PA35000019) s’étend sur Paimpont et Plélan-le-Grand. S’y ajoutent les talus et levées, ponts et ruines, croix, fontaines, sources, confluents, barrières, lieux-dits, points d’intérêt, forêts publiques et l’Étang du Perray.
- IGN et DGFiP, [Parcellaire Express](https://geoservices.ign.fr/parcellaire-express-pci), couche `CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle`, pour les 5 767 emprises cadastrales et leurs bordures.
- ASP et IGN, [Registre parcellaire graphique](https://geoservices.ign.fr/rpg), campagne 2025, couche `LANDUSE.AGRICULTURE2025:parcelles_graphiques`, pour les 617 parcelles agricoles et leurs codes de culture.
- ASP et IGN, [RPG Surfaces non agricoles 2025](https://geoservices.ign.fr/rpg), pour 802 haies surfaciques, 287 alignements d’arbres, 537 arbres isolés et 133 surfaces aménagées.
- IGN, [BCAE 2026](https://geoservices.ign.fr/bcae), couche `HYDROGRAPHY.BCAE.LATEST:bcae_cours_eau`, type `I-D`. Les 195 tronçons éloignés de plus de 6 m des cours d’eau BD TOPO sont rendus comme fossés ou écoulements complémentaires, avec une bande enherbée.
- Parkings de plus de 500 m², couche `PARKING.SUP.500:parkings_sup500m2`, pour 22 emprises.
- IGN, [Parcellaire Express](https://geoservices.ign.fr/parcellaire-express-pci), couche `CADASTRALPARCELS.PARCELLAIRE_EXPRESS:batiment`, pour les constructions cadastrales absentes de la BD TOPO.
- PatriNat, [CarHAB](https://inpn.mnhn.fr/programme/carhab), couche `Carhab_habitat:habitats_carhab`, pour 989 habitats ouverts, forestiers, agricoles, humides ou aquatiques.
- IGN, [BD Forêt® v2](https://geoservices.ign.fr/bdforet), couche `LANDCOVER.FORESTINVENTORY.V2:formation_vegetale`, pour 282 peuplements, et [masque forêt 2021-2023](https://geoservices.ign.fr/masque-foret), couche `IGNF_MASQUE-FORET.2021-2023:masque_foret`, pour les bois absents de la BD TOPO.
- ASP et IGN, RPG 2025, couches `LANDUSE.AGRICULTURE2025:ilots_anonymes` et `IGNF_RPG_ZONES-DENSITE-HOMOGENE_2025:zones_densite_homogene`, pour les îlots agricoles et les zones humides.
- IGN, BD TOPO `commune`, pour les limites entre Plélan-le-Grand et Paimpont.
- © [les contributeurs d’OpenStreetMap](https://www.openstreetmap.org/copyright), licence ODbL, pour les drains, ruisseaux et surfaces en eau absents des couches IGN retenues.

Le repère de la grotte Notre-Dame reprend le [nœud OpenStreetMap 14312981815](https://www.openstreetmap.org/node/14312981815) à 48,0233848° N, 2,179593° O. Le [sentier 435172808](https://www.openstreetmap.org/way/435172808) complète la voirie IGN. Les dix sommets du sentier et le point du sanctuaire sont convertis en mètres locaux dans `config/plelan.json`. Le point IGN « La Grotte » désigne le lieu-dit. Le [Guide de Brocéliande](https://broceliande.guide/La-Grotte-de-Paimpont) a servi de référence pour l’arc de pierre, la niche, la grille et les bancs. La géométrie est originale et approximative. Aucune photo du guide n’est distribuée. L’abbaye reprend le bâtiment de type église de la BD TOPO et une modélisation générique.

Exécutez `node tools/import-landscape.js` pour afficher les commandes de téléchargement. Exécutez ces commandes dans un dossier temporaire, puis lancez `node tools/import-landscape.js /chemin/du/dossier` depuis la racine du jeu. Les parcelles sont téléchargées en deux pages WFS de 5 000 et 767 objets. L’outil vérifie les identifiants des parcelles et les effectifs reçus et génère `config/plelan-landscape.json`. Les coordonnées sont converties en mètres locaux, arrondies au décimètre. La précision réelle dépend des relevés. Les paramètres de couleur, de densité, de largeur et de hauteur par défaut figurent dans `config/plelan.json`.

Sur les 2 981 bâtiments BD TOPO, 2 906 disposent du champ `hauteur`. À défaut, l’import calcule la différence entre `altitude_minimale_toit` et `altitude_minimale_sol`, puis utilise le nombre de niveaux multiplié par `storeyHeight` (2,8 m) si ces cotes manquent. En dernier recours, il emploie `defaultHeight` (4 m). Les 385 emprises supplémentaires du cadastre utilisent 4 m ou 2,6 m pour les constructions légères. Le champ `nombre_d_etages` guide les ouvertures de 1 713 bâtiments. Ailleurs, leur disposition est estimée à partir de la hauteur des murs. Les deux cotes de toiture disponibles pour 2 242 bâtiments déterminent la hauteur du toit au-dessus des murs, y compris les écarts nuls. Sans ces cotes, le jeu estime la pente selon le type et les dimensions au sol.

Les façades, ouvertures, toitures, le clocher, les arbres, les rangs de culture, le modèle articulé des extraterrestres, leur aura de clairière et la soucoupe sont des interprétations procédurales. Les murs et les toits suivent les codes de matériaux des fichiers fonciers lorsqu’ils sont renseignés. Les couleurs représentent les usages cartographiés. Des vues aériennes et de rue publiques de Plélan-le-Grand ont servi de référence visuelle pour les chaussées, les accotements, les haies, les façades claires et les toits d’ardoise. Aucune image satellite, tuile cartographique ni photographie de rue n’est intégrée au jeu. Les zones de végétation BD TOPO de nature haie sont plantées en haies, avec un retrait pour laisser la chaussée lisible. Les bordures de parcelles, d’îlots agricoles, d’accotements, de communes et de bandes enherbées sont dessinées à partir des emprises et des axes. Aucun fossé n’a été inventé hors des linéaires BCAE et des drains OpenStreetMap retenus. Les surfaces d’eau suivent le relief et ne déclenchent pas la nage. Les bâtiments n’ont pas d’intérieur. Le jeu ne simule ni la circulation ni les changements de culture ou les travaux postérieurs aux relevés. La végétation et les haies restent décoratives et ne bloquent pas le bras de caméra. La soucoupe, son faisceau et sa trajectoire sont des décors clients, sans collision.
