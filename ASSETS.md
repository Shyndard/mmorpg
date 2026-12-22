# Ressources

Les héros, habits, armes, monstres, maisons, végétaux, symboles, particules, paysages et animations ont été créés pour Frostvale en géométrie procédurale, SVG, CSS et shaders. Le projet contient leurs sources modifiables. Aucun modèle, son ou personnage extrait d’un autre jeu n’est inclus.

| Ressource | Provenance | Licence |
| --- | --- | --- |
| Cinzel Bold latin | [Cinzel Project Authors](https://github.com/NDISCOVER/Cinzel), paquet @fontsource/cinzel 5.3.1 | SIL OFL 1.1, assets/cinzel-LICENSE.txt |
| Lato Bold latin | Łukasz Dziedzic, paquet [@fontsource/lato](https://www.npmjs.com/package/@fontsource/lato) 5.3.1 | SIL OFL 1.1, assets/lato-LICENSE.txt |
| Three.js | [three](https://www.npmjs.com/package/three) | MIT |
| WebSocket pour Node.js | [ws](https://www.npmjs.com/package/ws) | MIT |
| Tests de navigateur | [Playwright](https://www.npmjs.com/package/playwright) | Apache-2.0 |
| Formatage | [Prettier](https://www.npmjs.com/package/prettier) | MIT |

Les deux fichiers WOFF2 latins en graisse 700 sont copiés localement sans modification. Les licences des paquets npm sont disponibles avec leurs distributions après installation. Aucune ressource graphique ne dépend d’un CDN.

Les parcelles de céréales, arbres marqués, souches, couronnes et cercles d’alerte sont des géométries originales de `client/world/resources.js`, avec le sapin de `wilderness.js`. Les nouveaux pictogrammes sont tracés en SVG dans `client/icons.js`. Les mini-boss reprennent les modèles articulés originaux de Frostvale. Aucune dépendance cliente supplémentaire.

Les portraits des habitants utilisent les modèles de Frostvale rendus localement par Three.js. La hache, la faucille et leurs animations articulées sont des créations originales définies dans `client/models.js`. Le jeu génère les copeaux, la chute des arbres, la flexion des tiges et les projections de grains dans `client/world/resources.js`. La balance du marché et la jauge de coupe sont des créations SVG et CSS locales.

Les fanions du hall de Solveig sont des géométries originales dans `client/world/village.js`. Les pictogrammes du groupe, de la guilde et de la carte sont dessinés en SVG dans `client/icons.js`. La grande carte est tracée localement sur un canevas à partir du terrain et des paramètres du jeu. Les arbres exploitables réutilisent les conifères procéduraux de Frostvale.

Les filons, bancs de poissons, simples, meubles d’atelier, poissons, poulpes, poulpe familier dans sa boule et le golem agrandi de Vesper sont des géométries procédurales originales de `client/world/resources.js` et `client/models.js`. Les truites et les poulpes aquatiques utilisent des modèles articulés originaux dans `client/models.js`. Les pictogrammes du prêtre sont tracés en SVG dans `client/icons.js`. Le prêtre porte une tenue procédurale ivoire et or, un diadème et une masse, distincts du chapeau et du bâton du mage. Les familiers de boss réutilisent les créatures procédurales de Frostvale à échelle réduite. Les particules du maître du jeu sont des octaèdres générés dans `client/entities.js`. La transparence d’une maison occupée réutilise les matériaux procéduraux de cette maison. Les commandes tactiles sont des éléments HTML et CSS locaux. Aucune ressource tierce n’a été ajoutée.
