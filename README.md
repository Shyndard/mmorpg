# Frostvale

Jeu de rôle 3D multijoueur pour navigateur. Un serveur autoritaire réunit jusqu’à dix personnes dans la même vallée. Chaque joueur et chaque guilde sont sauvegardés dans le dossier `save/` toutes les minutes et à la déconnexion, puis rechargés à la connexion. L’authentification externe par un IAM reste facultative.

## Sécurité du serveur

Lisez [le guide de déploiement et de reprise](docs/securite-serveur.md) avant une mise à jour. Les anciens comptes IAM doivent être rattachés au sujet vérifié. En production, renseignez aussi `FROSTVALE_PROXY_IPS` et configurez le proxy pour remplacer les en-têtes transmis.

## Démarrer une partie

Sur **une seule machine hôte**, installez Node.js 22.12 ou plus récent avec npm. Décompressez l’archive, ouvrez le dossier contenant `package.json` dans un terminal et lancez les deux commandes suivantes.

```sh
npm install
npm run dev
```

La première commande télécharge les dépendances. Laissez le terminal ouvert pendant la partie. Le serveur fournit aussi le client, le moteur 3D, les polices, les musiques et les bruitages.

1. Sur la machine hôte, ouvrez [localhost:3000](http://localhost:3000) dans un navigateur récent avec WebGL 2 et accélération graphique.
2. Par défaut, le serveur écoute sur la boucle locale. Pour inviter des personnes du **même réseau local**, relancez avec `HOST=0.0.0.0 npm run dev` sur un réseau de confiance protégé par un pare-feu, puis ouvrez l’adresse indiquée par la ligne « Réseau local » du terminal. Si plusieurs adresses apparaissent, utilisez celle de l’interface qui relie les joueurs. Les invités ont seulement besoin de leur navigateur.
3. S’il n’existe pas encore de héros, choisissez un pseudonyme, une race, une classe et une couleur, puis cliquez sur « Entrer dans le monde ». Si des personnages sont déjà sauvegardés, l’écran liste ces héros : choisissez-en un, ou créez-en un autre avec « Nouveau héros ». Un compte IAM peut garder jusqu’à trois héros. Dès l’entrée dans le monde, le jeu passe en plein écran. Le premier joueur peut explorer pendant que les autres arrivent. Pour un essai sur une machine, utilisez deux fenêtres côte à côte avec des noms différents.
4. Appuyez sur Entrée pour vous parler. Les personnages apparaissent côte à côte près de la fontaine. Chaque joueur voit le même cycle de 12 minutes et les mêmes ennemis. Quand plus personne n’est connecté, le monde se met en pause jusqu’à la prochaine entrée.

Une actualisation ou une coupure de connexion sauvegarde le héros. À la reconnexion, choisissez le même héros : le niveau, le sac, les quêtes, l’équipement et la position sont restaurés. Avec un IAM, le compte retrouve tous ses héros. Sans IAM, le nom du héros identifie la sauvegarde; le navigateur retient les noms déjà utilisés pour les retrouver. Chaque héros a sa propre place de guilde, même s’ils appartiennent au même compte. La mort permet de revenir au village en conservant le niveau. Arrêtez le serveur avec Ctrl+C : les joueurs encore connectés et les guildes sont sauvegardés, tandis que le monde, les groupes et le marché repartent à zéro. Une déconnexion conserve la place dans la guilde; à la reconnexion, le héros retrouve son rang, la maison et les coffres.

Le port TCP 3000 doit être joignable sur le réseau privé. Sans configuration IAM, le prototype n’exige pas d’authentification : réservez-le à un réseau de confiance. `HOST` et `PORT` permettent de changer l’adresse d’écoute et le port.

### Authentification IAM

Le serveur peut protéger l’accès au jeu par OpenID Connect. Dans le fournisseur d’identité (IAM), créez une application OIDC avec le flux **Authorization Code**. Ajoutez comme URI de redirection exacte l’adresse du jeu suivie de `/auth/callback` :

```text
http://adresse-du-serveur:3000/auth/callback
```

Configurez les variables suivantes sur le serveur avec les valeurs du fournisseur (ne placez pas le secret dans le dépôt) :

```sh
export IAM_ISSUER="https://iam.example.org/"
export IAM_CLIENT_ID="identifiant-fourni-par-l-iam"
export IAM_CLIENT_SECRET="secret-fourni-par-l-iam"
export IAM_REDIRECT_URI="http://adresse-du-serveur:3000/auth/callback"
npm run dev
```

Le fournisseur doit autoriser les scopes `openid`, `profile`, `email` et `entitlements`. Sans session valide, l’ouverture du jeu redirige directement vers l’IAM. En production, utilisez uniquement l’hôte exact de `IAM_REDIRECT_URI`. Le nom d’utilisateur IAM (`preferred_username`) est proposé comme pseudonyme initial lors de la création; le joueur peut alors le modifier. Un héros déjà sauvegardé conserve son nom, sa race, sa classe et sa couleur. Le même compte peut créer d’autres héros, chacun avec sa propre progression et sa propre guilde. Sur l’application IAM, créez l’entitlement `game-master` et liez-y les comptes ou les groupes concernés. Le serveur lit cette entitlement à la connexion et donne alors le rôle de maître du jeu. La connexion utilise PKCE et des sessions temporaires conservées en mémoire; un redémarrage du serveur invalide les sessions. Le serveur refuse les WebSocket non authentifiés. L’adresse HTTP convient au réseau local, mais ne chiffre pas le trafic ni le cookie de session sur le réseau; pour un accès Internet ou un réseau non fiable, utilisez une URL HTTPS stable et remplacez cette URI par `https://votre-domaine/auth/callback`.

## Déploiement derrière un reverse proxy

Prérequis : Docker Engine et Docker Compose v2. Le proxy externe termine TLS. L’image écoute sur le port 8080, exige un IAM en HTTPS et refuse de démarrer sans les quatre variables IAM. Une seule instance : le monde, les groupes et le marché restent en mémoire. Les sauvegardes des joueurs et des guildes doivent vivre dans un volume monté sur `/app/save`.

```sh
cp .env.example .env
# Renseigner l’émetteur, l’identifiant, le secret et l’URI HTTPS de redirection
docker compose build --pull
docker compose up -d
docker compose ps
curl -fsS http://127.0.0.1:8080/healthz
```

Le port 8080 est publié sur `127.0.0.1` seulement. Si le proxy est un autre conteneur, retirer `ports`, relier les services à un réseau Docker privé et utiliser `http://frostvale:8080`. Le proxy doit conserver `Host` et `Origin`, transmettre le WebSocket et garder une lecture d’au moins une heure. `nginx.example.conf` donne les directives à intégrer dans un serveur HTTPS existant.

### Docker sans Compose

```sh
docker build --pull -t frostvale .
docker volume create frostvale-save
docker run --rm --init --name frostvale \
  --env-file .env \
  -e PORT=8080 -e HOST=0.0.0.0 -e FROSTVALE_DEV=0 -e FROSTVALE_PRODUCTION=1 \
  -e FROSTVALE_SAVE_DIR=/app/save \
  -p 127.0.0.1:8080:8080 \
  -v frostvale-save:/app/save \
  --read-only --tmpfs /tmp:rw,noexec,nosuid,nodev,size=32m,mode=1777 \
  --cap-drop ALL --security-opt no-new-privileges:true \
  --memory 768m --cpus 1 --pids-limit 128 \
  frostvale
```

Le processus tourne sous l’utilisateur 10001. Le volume `/app/save` doit être accessible en écriture à cet utilisateur; Docker recopie les droits du répertoire de l’image lors de la première création d’un volume vide. `GET /healthz` répond `ok` sans authentification. Un arrêt `SIGTERM` sauvegarde les joueurs connectés et les guildes avant la sortie.

### Publication sur GitHub Container Registry et CapRover

Chaque envoi sur `main` ou création d’un tag `vX.Y.Z` déclenche `.github/workflows/caprover.yml`. Le workflow construit l’image Linux AMD64, y lance `npm test`, la publie sur GHCR avec `GITHUB_TOKEN`, puis la déploie sur CapRover. Sur `main`, le tag Docker est `dev-<sha>`. Le tag Git `v1.0.0` donne le tag Docker `1.0.0`. L’image publiée est `ghcr.io/shyndard/mmorpg`.

1. Dans CapRover, créer une application avec **une seule instance**, port HTTP du conteneur `8080`, HTTPS forcé, et support WebSocket. Ajouter le répertoire persistant `/app/save`, accessible en écriture à l’utilisateur 10001. Définir les quatre variables IAM, avec `IAM_REDIRECT_URI=https://frostvale.example.org/auth/callback`.
2. GHCR publie les nouveaux paquets en mode privé par défaut. Dans CapRover, ajouter le registre `ghcr.io` avec le nom d’utilisateur GitHub et un jeton disposant de `read:packages`. Pour une image publique, rendre le paquet public après la première publication.
3. Dans Settings → Environments → `production`, définir `CAPROVER_URL` et `CAPROVER_APP`. Ajouter le secret `CAPROVER_APP_TOKEN` généré dans l’onglet Deployment de l’application.
4. Une fois le workflow sur `main`, publier un tag :

```sh
git tag v1.0.0
git push origin v1.0.0
```

Suivre le déploiement dans Actions, puis vérifier `https://frostvale.example.org/healthz`. Le redémarrage invalide les sessions IAM en mémoire; les héros et les guildes sont relus depuis le volume de sauvegarde. Les groupes et le marché repartent à zéro.

Dans **App Configs → Service Update Override**, intégrer `caprover.override.yml` sans supprimer le montage `/app/save`. Le profil demande une racine en lecture seule, un `/tmp` en mémoire, aucune capacité Linux, 768 Mio de RAM, 1 CPU et 128 tâches. Après déploiement, contrôler les limites et le montage :

```sh
service=srv-captain--frostvale
docker service inspect "$service" --format '{{json .Spec.TaskTemplate.Resources.Limits}}'
docker service inspect "$service" --format '{{with .Spec.TaskTemplate.ContainerSpec}}{{.ReadOnly}} {{json .CapabilityDrop}} {{json .Mounts}}{{end}}'
```

Dependabot propose chaque semaine les mises à jour des actions, des paquets npm et de l’image de base. Reconstruire régulièrement avec `--pull`.

## Première expédition

Depuis Fort-Givre, contournez la fontaine par la droite puis reprenez la route du nord. Les premières marmottes se trouvent à environ 45 m du départ. Le nord est en haut de la mini-carte. Les points rouges indiquent les ennemis, les points jaunes les habitants et les points turquoise les autres joueurs. Dans le lac et la rivière, le héros nage. Les truites givrées et les poulpes des brumes restent dans l’eau.

**Gardes des villes.** Les périmètres bleus délimitent Fort-Givre et Soléclat. Quatre gardes surveillent les entrées du village, six protègent la capitale et son château. Dès qu’un monstre entre, le garde disponible le plus proche le poursuit, puis reprend son poste. Si la garde porte le coup fatal, personne ne reçoit de butin ni d’XP.

**Combat entre joueurs.** Sélectionnez un autre héros puis appuyez sur **P** ou sur le bouton **JcJ** sous ses jauges. L’attaque automatique commence à portée. Utilisez vos compétences habituelles. Appuyez à nouveau sur **P** pour arrêter l’attaque automatique. Les membres de votre groupe ou guilde sont protégés. Les attaques de zone peuvent toucher votre adversaire désigné et les monstres alentour. Avec un prêtre, Lueur soigne par défaut et blesse l’adversaire désigné en JcJ.

Si vous infligez des dégâts quand vous ou votre adversaire êtes en ville, la garde vous poursuit pendant 20 secondes après le dernier coup en ville. Riposter peut donc aussi attirer la garde. Une victoire en JcJ ne donne ni butin ni XP. Après le retour à Fort-Givre, vous bénéficiez de 8 secondes de protection contre les autres joueurs, sauf si vous attaquez un joueur.

Pour combattre ensemble, ciblez la même créature, entrez à portée et attaquez tous les deux. Chaque participant vivant ayant infligé des dégâts durant les 16 dernières secondes dans un rayon de 40 m à la mort de la cible gagne la récompense complète. Le niveau 5 ouvre la compétence finale. Continuez ensuite jusqu’au niveau 10 en affrontant les sangliers, loups, gobelins et golems.

Chaque victoire rapporte de l’or et un objet de l’espèce, parfois deux. Le butin est individuel et va dans le sac même au niveau maximal. Une marmotte rapporte 30 XP au niveau 1. Chaque niveau d’écart modifie l’XP de 15 % en faveur des combats difficiles. Les cinq mini-boss portent une couronne, rapportent trois fois plus d’XP et laissent une couronne revendable à Ilwen. À 50 % puis à 22 % de vie, sortez du cercle rouge avant la fin des deux secondes d’incantation.

**Talents.** La première compétence est acquise à la création. La barre d’action affiche seulement les compétences apprises et conserve leur raccourci d’origine. L’arbre montre le nom et la description de chaque talent, même verrouillé. Chaque passage de niveau confère 26 PV, 5 points de ressource maximale, un bonus de dégâts et un point de talent. Au niveau 2, choisissez une compétence de branche. Au niveau 3, son passif devient accessible. Au niveau 5, un passif appris ouvre l’accès à la quatrième compétence. Les niveaux 6 à 10 ouvrent ensuite cinq passifs : deux branches après la compétence finale, puis un talent de niveau 10 qui demande l’une de ces deux branches. Neuf points pour dix talents permettent plusieurs combinaisons. Ilwen peut rendre tous vos points hors combat.

Les seuils d’expérience sont 60, 125, 210, 315, 440, 590, 765, 965 puis 1 190. Au niveau 10, la barre affiche « Niveau maximum ».

Les compétences contre un monstre restent grisées tant qu’aucun ennemi n’est sélectionné ou que la cible est trop loin. Les touches de 1 à 4 de la rangée supérieure et du pavé numérique activent les compétences. La touche 5 utilise le consommable assigné depuis le sac. La barre indique le temps de recharge restant.

| Classe   | Ressource | Rôle    | Touche 1                | Touche 2       | Touche 3        | Touche 4         |
| -------- | --------- | ------- | ----------------------- | -------------- | --------------- | ---------------- |
| Guerrier | Rage      | Défense | Frappe brutale          | Charge         | Tourbillon      | Verdict du nord  |
| Mage     | Mana      | Dégâts  | Projectile incandescent | Éclat de givre | Onde glaciale   | Comète boréale   |
| Voleur   | Énergie   | Assaut  | Entaille rapide         | Coup sournois  | Sprint          | Danse des ombres |
| Prêtre   | Mana      | Soutien | Lueur                   | Grâce          | Chœur de l’aube | Sanctuaire       |

Le prêtre soigne un allié, ou lui-même sans cible, et inflige peu de dégâts. Les attaques de zone affichent un anneau au sol et une animation dédiée.

**Désastroïde, le caillou de trop** attend au sud de Fort-Givre dans le Cirque des aurores (0, 230), au niveau 7. Le combat comporte quatre phases. À 76 %, 53 % puis 30 % de vie, Désastroïde change de rythme. Esquivez les secteurs rouges, passez entre les satellites et rejoignez le centre quand la périphérie s’illumine.

**Poulpocalypse, le huitième fléau** garde la Grotte des marées, conseillée au niveau 10. Cherchez la cascade au nord du lac, traversez le rideau d’eau entre les deux cristaux et pressez **E** au portail (119, −59). Formez votre groupe avant d’entrer. Chaque membre rejoint la même grotte en passant le portail. Si vous entrez seul, la grotte vous est réservée. Pour sortir, revenez au cercle turquoise et pressez **E**. La grotte disparaît au dernier départ.

Ses cinq phases alternent fouets en éventail, taches d’encre ciblées et marées. À 76 % puis à 30 %, détruisez les huit rejetons pour briser la carapace. À 13 %, gardez de la place pour esquiver les attaques accélérées. Les rejetons ne donnent ni XP ni butin. Les deux géants gagnent 62 % de leurs PV de base par combattant supplémentaire. Si plus personne ne reste en vie dans l’arène, le combat recommence.

**Quêtes.** Ouvrez le journal avec J. Trois premières missions démarrent automatiquement. Tuez deux marmottes, fabriquez deux planches ou cuisez un pain. Les objectifs accomplis se valident près du personnage indiqué par un point d’interrogation. Les missions suivantes s’ouvrent après validation. Dans les hameaux, les missions de chasse et d’artisanat marquées d’un ↻ se refont au bout d’un jour. Le journal indique aussi la direction des repaires déjà découverts.

**Dialogues des habitants.** Avec E ou un clic droit, ouvrez le portrait du personnage. **Quêtes** affiche ses objectifs, leur progression et les récompenses. Cet onglet s’ouvre automatiquement si vous pouvez valider une quête. Dans **Boutique**, choisissez **Acheter** pour voir le stock ou **Vendre** pour proposer les objets de votre sac. Les ateliers s’ouvrent auprès des meubles : établi, four, ponton et enclume. Chez Ilwen, l’hôtel des ventes et la redistribution des talents ont chacun leur onglet. Haldor, à la forge, vend les armures et armes de base adaptées à chaque classe. Joël, à l’infirmerie, soigne les familiers tombés.

## Carte et difficulté

Fort-Givre reste le point de départ. Le monde fait 1 920 m de côté, soit environ 3,69 km². Les dix territoires se partagent les cols, la forêt, la plaine du sud et le plateau de la capitale. Les chemins ocre relient les lieux habités. Pour rejoindre Soléclat, sortez au nord, bifurquez vers l’est à la forêt puis suivez la route du camp des pisteurs vers le nord. La route traverse des territoires de haut niveau.

**C** ouvre la carte. Faites-la glisser, zoomez à la molette ou recentrez sur un allié. Cliquez pour poser un repère. La mini-carte affiche un drapeau et la distance à vol d’oiseau. Le repère disparaît à moins de 5 m ou en cliquant sur « Effacer le repère ». Dans **Zones**, sélectionnez un niveau pour voir ses espèces terrestres. **Repaires** localise les mini-boss, Désastroïde et le passage derrière la cascade après découverte. Le zoom montre aussi les habitants, les parcelles et les ennemis proches.

**Activités locales.** Dans **C → Activités**, choisissez un des 24 lieux ou des 10 bois pour marquer sa position et voir sa récompense. Sur place, suivez les losanges dorés et appuyez sur **E** près des objets. Au moulin, fauchez le blé, actionnez la meule puis chargez le traîneau. Aux forges, trempez la lame avant qu’elle refroidisse. Les collectes acceptent tout ordre, les énigmes demandent de suivre un indice et les chasses comptent deux victoires dans un rayon de 75 m après le départ.

Chaque héros reçoit son or et son expérience à la dernière étape. Vous pouvez faire la même activité à plusieurs sans vous réserver les objets. Votre progression est sauvegardée et le chronomètre continue pendant une déconnexion. Une activité terminée redevient disponible après 30 minutes.

**Montures terrestres.** Ouvrez **Montures** avec **H**, **Maj + P** ou un clic droit sur le fer à cheval de la barre d’action. Faites glisser l’aperçu pour tourner le modèle. Seules les montures obtenues par le héros apparaissent dans cette collection. Les objectifs et leurs repères se trouvent dans **J → En cours → Montures** dès le niveau 6. Chaque suite commence automatiquement au niveau indiqué. Validez chacune des trois étapes auprès du personnage indiqué dans les quêtes (**J**). La dernière remise ajoute la monture à la collection de ce héros, y compris pour les anciennes sauvegardes.

| Monture | Niveau | Première quête | Vitesse |
| --- | --- | --- | --- |
| Poney des neiges | 6 | Des sabots dans la cendre · Alix à Âtre-Roux | 12,5 m/s |
| Cerf des aurores | 8 | Une ramure foudroyée · Yann à Paratonne | 14,5 m/s |
| Loup de minuit | 9 | Un appel sous la glace · Lise à Obscurive | 15 m/s |
| Destrier du Zénith | 10 | Les éperons solaires · Solan à Clairmont | 16 m/s |
| Dragon du firmament | MJ | Accessible tant que le compte dispose du droit de maître du jeu | 18 m/s |

**R** ou un clic sur le fer à cheval invoque votre favorite ou vous fait descendre. Sans favorite, vous appelez la monture disponible la plus rapide. Sans monture, vous ouvrez le journal. Pour changer de monture ponctuellement, double-cliquez sur son nom ou choisissez **Invoquer**. Le serveur mémorise la favorite de chaque héros. La nage, une récolte, le combat et les intérieurs vous font descendre. Attendez la fin du combat pour remonter.

**Son.** Le jeu lance la musique après interaction avec le navigateur. Les grottes, les puits et Plélan-le-Grand ont leur propre ambiance. Réglez séparément la musique et les effets dans **Échap → Son**. Le navigateur mémorise les niveaux sonores.

**Exploration.** Guettez les puits temporaires près des chemins. Ils donnent accès à des combats en instance à durée limitée, en solo ou en groupe, et ne figurent pas sur la carte. Retrouvez les variantes chromatiques vaincues dans **L → Tableau de chasse**.

**Relais** montre les dix cristaux. Celui de Fort-Givre se trouve juste avant la sortie sud. Approchez à moins de 6 m des autres pour les découvrir. Les découvertes sont enregistrées par héros. Appuyez sur **E** près d’un cristal et choisissez une destination découverte pour voyager gratuitement avec votre familier. Le voyage est indisponible en combat, pendant une poursuite par la garde et pendant deux secondes après l’arrivée.

La mini-carte affiche le niveau du secteur. Au-delà de cinq niveaux d’écart, un bandeau signale le danger. Les adversaires conservent la puissance de leur territoire d’origine si vous les attirez ailleurs.

| Zone               | Direction depuis Fort-Givre | Relais                    | Niv. | PV    | Dégâts | XP avant écart |
| ------------------ | --------------------------- | ------------------------- | ---- | ----- | ------ | -------------- |
| Lisière            | Centre                      | Fort-Givre                | 1    | ×1    | ×1     | ×1             |
| Bois sauvages      | Nord-est                    | Camp des pisteurs         | 2    | ×1,12 | ×1,08  | ×1,12          |
| Terres gelées      | Est                         | Moulin des Brisants       | 3    | ×1,25 | ×1,16  | ×1,25          |
| Hautes neiges      | Ouest                       | Cromlech des Anciens      | 4    | ×1,38 | ×1,24  | ×1,40          |
| Confins            | Nord-ouest                  | Bastion de la Veille      | 5    | ×1,55 | ×1,32  | ×1,60          |
| Forêt de braise    | Sud-ouest                   | Forges du Couchant        | 6    | ×1,70 | ×1,45  | ×1,80          |
| Landes de jade     | Sud                         | Jardins suspendus         | 7    | ×1,92 | ×1,58  | ×1,80          |
| Terres du tonnerre | Sud-est                     | Observatoire des tempêtes | 8    | ×2,14 | ×1,71  | ×1,90          |
| Glacier noir       | Nord-est, au-delà des bois  | Aiguilles de minuit       | 9    | ×2,36 | ×1,84  | ×2             |
| Couronne solaire   | Grand nord                  | Soléclat                  | 10   | ×2,58 | ×1,97  | ×2,10          |

**Soléclat** occupe un plateau à (128, −740). La grande avenue mène à la cour du château du Zénith et au trône. Les maisons et le donjon royal servent de décor. Ysilde donne accès aux mêmes enchères qu’Ilwen, Gaspard tient l’arsenal et Estelle vend des provisions. Après « Le dernier écho », retrouvez « La garde déchue » et « La caravane disparue » dans le journal.

Chaque zone abrite deux espèces terrestres qui fournissent le matériau du niveau. Dans les Terres du tonnerre et le Glacier noir, l’Arbalétrière de la Foudre et l’Augure du Néant préparent leurs tirs pendant 0,85 seconde. Interposez un obstacle ou éloignez-vous avant l’impact. Dans la Couronne solaire, le Paladin de l’Aube combat au corps à corps.

## Groupes et guildes

**Groupe (G).** Créez un groupe de quatre héros au maximum, puis invitez les aventuriers connectés. Les invitations expirent après une minute. Chaque allié a un numéro sur les deux cartes et une fiche avec son niveau, ses PV et sa ressource de classe. Un repère en bordure de la mini-carte indique la direction d’un allié éloigné. Utilisez `/p message` pour parler au groupe.

Si un membre obtient le butin d’un combat, ses alliés vivants à 15 m ou moins du monstre à sa mort gagnent aussi l’XP complète adaptée à leur niveau. Chaque héros reçoit l’XP une seule fois. Cette aide ne donne ni butin ni progression de quête individuelle. Les combattants gardent leurs propres règles de participation. La fiche de groupe indique la classe de chaque allié. Le nom d’un membre du même groupe s’affiche en vert.

**Hall des aventuriers (U).** Repérez les fanions violets au sud-ouest de la place et parlez à Solveig avec E pour fonder gratuitement une guilde de dix membres au maximum. Vous pouvez accepter une invitation et consulter les contrats depuis toute la carte. Utilisez `/g message` pour le canal de guilde.

- Le chef peut recruter, promouvoir des officiers, les rétrograder, exclure un membre et transmettre sa fonction. Les officiers peuvent recruter et valider les contrats au hall.
- Treize contrats collectifs couvrent les récoltes, la pêche et les prises rares, l’artisanat, la forge, la cuisine et la chasse jusqu’aux poulpes et à Désastroïde. Les contrats du rang atteint démarrent automatiquement. Chaque victoire compte une fois par guilde participante.
- Chaque contrat rapporte de l’or au coffre de guilde et de la renommée. Au rang Gardiens (40 points), le butin rapporte 1 or supplémentaire par victoire. Au rang Légendes (100 points), le bonus passe à 2 or.
- Dans **U → Trésorerie**, chaque membre peut donner de l’or. Les marchands versent aussi à la guilde 15 % du montant de chaque vente au PNJ, arrondis à l’entier inférieur avec un minimum de 1 or. Le vendeur garde la totalité du prix. Les enchères entre joueurs sont exclues.
- Dans **U → Maison**, le chef ou un officier peut acheter la maison de guilde pour 45 or. Chaque guilde n’en possède qu’une. Choisissez **Voir la carte** pour centrer le plan sur le portail rose ⌂, au sud-est de la place, vers (18, 14). Rejoignez les deux bannières puis appuyez sur **E** pour entrer directement dans la maison. Une poursuite ou un combat en cours bloque l’entrée.
- La réserve commune commence avec cinq emplacements. À l’intérieur, approchez-vous d’un coffre et appuyez sur **E** pour ouvrir l’interface du coffre, distincte du menu de guilde. La porte en bois encadrée de deux lanternes permet de sortir avec **E**. Le sac et le coffre sont côte à côte. Chaque extension de cinq emplacements coûte 250 or, jusqu’à 60 emplacements. Le chef ou un officier peut acheter et attribuer jusqu’à dix chambres à 25 or chacune, depuis **U → Maison**. Au fond à gauche, approchez-vous de la rampe et pressez **E** pour choisir votre étage. Si aucune chambre ne vous est attribuée, adressez-vous au chef de guilde. Un coffre de chambre coûte 15 or. Seul le titulaire peut entrer dans cette chambre et utiliser les 12 emplacements de son coffre. Videz le coffre avant de réattribuer la chambre.
- Votre départ ou votre déconnexion libère votre place. Si le chef part, un officier ou le premier membre restant prend la relève. Le dernier départ dissout le groupe ou la guilde et efface sa progression.
- Le nom de guilde s’affiche sous le nom du joueur. Les messages de groupe, de guilde et les annonces du maître du jeu portent leur origine en préfixe, `[Groupe]`, `[Guilde]` ou `[Annonce]`. Le chat global s’affiche avec le nom du joueur. Chaque message système porte aussi son origine, par exemple `[Quête]`, `[Sac]`, `[Aide]` ou `[Maître du jeu]`.

## Récoltes et commerce

Les quatre métiers se pratiquent avec le même héros : bûcheron, paysan, pêcheur et mineur. Chaque récolte et chaque fabrication donnent un point dans le métier. L’arbre de métier (M) débloque les ressources à récolter et les recettes. Les rangs 2 à 8 demandent 4, 10, 18, 30, 48, 72 puis 100 points. Au dernier rang, chaque récolte donne une unité supplémentaire. Les ressources sont partagées et repoussent après 32 secondes. Les arbres du village ne peuvent pas être coupés.

| Où aller                            | Que faire                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------ |
| Forêt, hors du village              | Les triangles verts signalent les sapins d’argent et les cèdres rouges.                    |
| Établi, devant la forge             | Polissez deux bois de sapin en une planche, puis fabriquez manches, cadres, luge ou totem. |
| Champs et lisières                  | Le blé pousse à l’est, le seigle à l’ouest, les simples plus loin.                         |
| Four, devant l’auberge              | Cuisez du pain, une infusion ou une tourte.                                                |
| Lac et rivière                      | Pêchez les truites puis les ombles, et cuisinez au ponton.                                 |
| Mine, au nord                       | Extrayez le cuivre et le fer, puis fondez les lingots à l’enclume.                       |
| Haldor, à la forge                  | Achetez l’équipement de base, ou forgez les pièces de maître avec les crafts des métiers.  |
| Veilleur, route du nord             | Achetez ou revendez du duvet, des défenses et des rouages.                                 |
| Ilwen, au nord-ouest de la fontaine | Commerce de cristaux et de runes, rachat des couronnes et hôtel des ventes entre joueurs.  |

**Inventaire (I).** Les objets s’empilent dans la grille. La bordure indique la rareté et le chiffre indique la quantité. Filtrez par catégorie, cherchez un nom ou triez par valeur, quantité ou rareté. Sélectionnez une case au clic ou avec les flèches pour voir le prix, les recettes et les actions. Assignez une provision à la touche **5** depuis sa fiche.

**Équipement (K).** Dans **Tenue**, faites tourner votre personnage à la souris ou avec les flèches à l’écran. Sélectionnez la tête, le torse, les jambes, les pieds ou l’arme pour filtrer les pièces compatibles. Cliquez sur une pièce pour l’essayer et comparer les bonus de la tenue complète. Validez avec **Équiper** ou équipez directement par double-clic. Cliquez sur une pièce portée puis sur **Retirer** pour la ranger dans le sac. L’onglet **Panoplies** indique les bonus de deux et quatre pièces.

**Butin et forge.** Les monstres ordinaires peuvent lâcher une pièce adaptée à votre classe en plus de l’or et des matériaux. Cette chance passe de 12 % en lisière à 25 % dans la zone la plus dangereuse. Les mini-boss et les deux géants donnent une arme rare de votre classe. Chaque pièce équipée est visible par les autres joueurs. À l’enclume, recyclez des pièces du sac en fragments. Au rang 4 de mineur, combinez une arme rare, quatre fragments et une étoile pour forger l’une des quatre armes légendaires. Les ateliers acceptent jusqu’à 100 fabrications par lot si vous avez les ingrédients.

**Ateliers et échanges.** Dans le sac, dépliez les recettes associées à un matériau. Une recette indique où trouver les composants manquants. Les rangs de métier et les compétences se consultent avec **M**.

- Pour améliorer une pièce de panoplie à l’enclume, retirez-la et réunissez la résine du bûcheron, la tresse du paysan, le vernis du pêcheur et deux fragments. Le sanglier de braise fournit la défense pour la tête, le loup de malachite le croc pour le torse, l’artificier la bobine pour les jambes et le titan l’obsidienne pour les pieds. Les pièces améliorées conservent les bonus de panoplie.
- Au ponton, un spécimen fournit une à quatre écailles selon sa rareté. La transformation et la vente gardent vos records personnels intacts.
- Au rang 4, choisissez entre les armes du firmament, issues des armes forgées, et les quatre armes des abysses. Ces dernières combinent une arme de trophée, de l’encre de Poulpocalypse, une pierre de Fenrir solaire, un alliage et du vernis. La fusion astrale offre une autre source d’éclats du firmament. Les composants et pièces se négocient chez Ilwen.

**Familier (F).** Boule, un poulpe dans une sphère d’eau, vous accompagne dès le départ. Le Poulpe impérial du lac se reconnaît à sa couronne. Il prépare sa frappe puis esquive. Chaque participant admissible au butin a sa propre chance de débloquer un compagnon. Comptez 2 % pour une marmotte, un sanglier des neiges, un loup de cristal, un gobelin frigorifié ou un golem de glace, 25 % pour le mini-boss correspondant et 50 % pour Désastroïde. Dans `config/familiars.json`, les trois valeurs de `dropChance` vont de 0 (jamais) à 1 (toujours). Invoquez ou révoquez le compagnon, changez de familier débloqué, puis activez ou désactivez ses tâches. L’attaque du monstre que vous visez est active par défaut. La récolte des ressources est désactivée. La garde s’active une fois apprise. Vous pouvez le renommer et lui apprendre à mordre, cueillir et garder. Il n’apparaît sur la carte que pour son propriétaire. S’il tombe, ramenez-le chez Joël. Il accélère pour vous rattraper et suit sa cible jusqu’à la fin de sa tâche. Une récolte prend trois secondes. Si vous dépassez 18 m, il abandonne la tâche et vous rejoint. Dans une maison de guilde ou dans le donjon, il reste en repos et revient à la sortie avec ses PV précédents.

**Maître du jeu.** Seul le droit IAM `game-master` donne ce rôle. Ouvrez le panneau avec **F4** ou le bouton ✦, puis allez dans **Monde → Mon apparence**. Choisissez **Personnage** pour afficher votre héros avec ses armes et son armure, ou **Cape MJ** pour incarner un esprit encapuchonné en lévitation, entouré de cristaux. Sa robe porte un blason uni bordé de turquoise. La cape est active par défaut. Les autres joueurs voient le changement et le serveur mémorise votre choix pour ce héros.

Les deux apparences conservent les mêmes bonus, les mêmes pouvoirs, la mention **[MJ]** près du nom et le symbole ✦ dans le chat. Dans **K → Équipement → Tenue**, sélectionnez un emplacement pour examiner votre équipement. **Tout** rétablit l’aperçu de l’apparence choisie.

Le panneau contient cinq onglets.

- **Monde** regroupe l’apparence, l’invincibilité, le vol libre, la téléportation, les créatures, l’heure et les annonces. En vol libre, utilisez ZQSD pour vous déplacer, Espace pour monter et Ctrl pour descendre. **F3** affiche les mesures de rendu et de réseau. **Joueurs à terre** ouvre la liste des héros à réanimer. **Soigner tous** demande confirmation.
- **Pouvoirs** active l’invincibilité, le vol libre, l’invisibilité, l’ignorance des créatures, le pas de l’esprit et la frappe du maître. **Souffle de givre**, **Grâce du veilleur** et **Bannissement** se lancent depuis cet onglet ou avec **6**, **7** et **8**. L’invisibilité masque le MJ et son familier aux autres joueurs; les autres MJ les voient encore. Les valeurs de portée, de durée et de recharge sont dans `config/gm-powers.json`.
- **Joueurs** permet de saisir plusieurs mots, sans tenir compte des accents, pour retrouver un personnage par nom, compte, classe, zone ou guilde. Filtrez les héros à terre, recherchés par la garde, en donjon, en groupe ou MJ. Triez par nom, niveau, zone ou pourcentage de vie. Sélectionnez une ligne pour consulter la situation, envoyer un message privé, rejoindre, faire venir, soigner ou exclure le joueur. Les autres rubriques permettent de modifier la fiche, le sac, l’équipement, les quêtes, les talents, les métiers, le familier et la pêche.
- **Guildes** permet de rechercher une guilde par son nom ou par un membre et de trier par présence, effectif ou renommée. Depuis **Membres**, ouvrez la fiche d’un joueur en ligne. Utilisez **Voir la guilde** depuis l’aperçu d’un joueur pour retrouver sa guilde.
- **Stats** affiche l’activité du royaume, la durée des cycles de simulation et les ressources du serveur. L’affichage s’actualise toutes les cinq secondes tant que l’onglet reste ouvert.

Dans les deux listes, appuyez sur **/** pour reprendre la recherche, sur **Entrée** pour sélectionner le premier résultat puis à nouveau sur **Entrée** pour l’ouvrir. Le bouton **Retour** conserve la recherche, le tri et la page. Utilisez la flèche circulaire pour actualiser les résultats. Sur petit écran, choisissez la rubrique dans le menu déroulant de la fiche.

**Couper, moissonner, pêcher ou miner.** Appuyez sur E près d’une ressource. Visez le vert pour réussir et le centre doré pour un geste parfait. À chaque passage, pressez la touche indiquée ou cliquez sur le bouton éclairé. Sur les ressources communes, E fonctionne aussi. Pour les ressources rares, surveillez la direction, la vitesse, le déplacement de la cible et les changements de touche.

| Ressources | Gestes réussis au minimum | Touches |
| --- | --- | --- |
| Sapin, blé, cuivre, truite | 1 sur 3 | Espace |
| Seigle | 1 sur 3 | Espace |
| Cèdre, fer, poisson du lac | 2 sur 4 | Espace, E |
| Simple des neiges | 3 sur 5 | Espace, E, F |
| Éclat de mine | 4 sur 6 | Espace, E, F |

Les champs de blé bordent Fort-Givre à l’est, puis Pinson et Givreval. Cherchez les simples près des hameaux de niveau 4 à 10 et les veines cristallines dans ceux de niveau 7 à 10. Les anciens bosquets restent intacts.

Pour régler ces mécaniques, modifiez les niveaux et les étapes des quêtes dans `config/quests.json`, les vitesses des montures dans `config/mounts.json`, les gestes dans `config/woodcutting.json` et les parcelles et ressources des hameaux dans `config/economy.json`. Le serveur choisit les touches et évalue le moment des frappes. Le sol reste plat dans les deux arènes et sur leur pourtour pour garder les zones d’attaque visibles.

**Pêche depuis la berge.** Une fois dans l’eau, vous nagez et la pêche est bloquée. Rejoignez une rive avant de lancer votre ligne. Repérez les bancs de truites dans la rivière à l’est ou les ombles au lac. Sur la carte agrandie, repérez le signe ≈ en zoomant. Approchez à 6 m ou moins puis appuyez sur E pour lancer la ligne. Le flotteur plonge quand le poisson mord. Ferrez avec la touche indiquée au centre de la jauge. Le ponton près du pont permet de transformer vos prises.

**Collection de poissons (L).** Chaque pêche réussie inscrit un poisson mesuré dans le carnet, en plus des ressources de cuisine. Découvrez six espèces en rivière et six au lac. Apprenez Pêche au lac dans M → Pêcheur → Talents dès 4 XP. Les fiches indiquent le milieu, les horaires, la rareté, votre record de taille et les trophées de chaque espèce. Le jour va de 6 h à 18 h. La perche solaire mord le jour et l’anguille spectrale la nuit.

- Activez les appâts dans le carnet. Achetez-les à Alma ou fabriquez-les au ponton avec du blé. Les ferrages jaunes et les appâts favorisent les espèces rares, épiques et légendaires. Un échec conserve l’appât.
- Une prise d’au moins 90 % de la taille maximale rapporte un appât. Dès la rareté inhabituelle, vous obtenez aussi un spécimen à vendre à Alma ou aux enchères.
- Les paliers de 3, 6, 9 et 12 espèces donnent respectivement quatre appâts, trois perles, deux alliages et une étoile. Le carnet reste lié à la session du personnage.

En dessous du minimum, la ressource reste disponible et la récolte échoue. Une réussite partielle donne une unité avant bonus de maîtrise. Une série complète de verts donne le rendement normal. Une série complète mêlant vert et jaune ajoute une unité. Un sans-faute en jaune ajoute trois unités.

Pendant la récolte, vous avez l’exclusivité de l’arbre ou de la parcelle. Un déplacement, des dégâts, Échap ou l’ouverture d’un menu interrompent l’action. En cas d’échec, la ressource reste disponible et vous pouvez réessayer tout de suite.

À l’hôtel des ventes, ouvrez Déposer, choisissez un objet, une quantité et le prix total en or. Le lot est réservé jusqu’au retrait ou à l’achat intégral. Les offres sont filtrables par objet et triées par prix unitaire. Le vendeur reçoit l’or immédiatement. Chaque héros peut déposer dix lots. Une déconnexion retire les offres restantes et rend les objets au sac avant la sauvegarde. Une mort conserve ces données.

L’auberge est à l’ouest de la place, au point (-10, -8). Son entrée donne sur la place. Le pont vers le lac se trouve à l’est, les ruines à l’ouest et la mine au nord de la forêt.

## Commandes

| Action                                                     | Commande                                      |
| ---------------------------------------------------------- | --------------------------------------------- |
| Avancer, se décaler, reculer                               | Z, Q, D, S ou W, A, D, S                      |
| Monter ou descendre, ouvrir les montures                   | R, H ou Maj + P                               |
| Marcher, sauter, course automatique                        | Maj maintenue, Espace, Verr Num               |
| Tourner en suivant la souris, libérer le curseur           | V, puis V ou Échap pour sortir                |
| Regarder autour du héros                                   | Glisser avec le bouton gauche                 |
| Orienter le héros                                          | Glisser avec le bouton droit                  |
| Avancer à la souris                                        | Maintenir les deux boutons                    |
| Zoom                                                       | Molette                                       |
| Sélectionner une cible                                     | Clic gauche                                   |
| Cibler le monstre vivant le plus proche à 34 m ou moins    | Tab                                           |
| Attaquer le joueur ciblé ou arrêter l’attaque automatique  | P ou bouton JcJ                               |
| Attaquer, parler ou récolter                               | Clic droit                                    |
| Parler ou récolter à proximité                             | E                                             |
| Inventaire, équipement, quêtes, talents, métiers, familier | I, K, J, T, M, F                              |
| Collection de poissons et tableau de chasse                | L                                             |
| Groupe, guilde, carte du monde                             | G, U, C                                       |
| Compétences, consommable                                   | 1, 2, 3, 4, 5 ou icônes de la barre           |
| Ouvrir le chat puis envoyer                                | Entrée                                        |
| Fermer, annuler le ciblage, ouvrir le menu                 | Échap                                         |
| Mesures de rendu et de réseau, réservées au maître du jeu  | F3                                            |
| Maître du jeu                                              | F4                                            |
| Pouvoirs du maître du jeu                                  | 6, 7, 8                                       |
| No clip, une fois activé                                   | ZQSD, Espace pour monter, Ctrl pour descendre |

Le journal, les boutiques, les ateliers, la carte et les menus système utilisent une fenêtre de mêmes dimensions. Les rubriques sont à gauche sur grand écran et en haut sur petit écran. Le menu permet de régler les graphismes et de retrouver les commandes. Ouvrez [le profil faible](http://localhost:3000/?quality=0) pour démarrer avec une résolution réduite et sans anticrénelage. Les profils 1 et 2 activent respectivement les réglages moyen et élevé. Le paramètre d’adresse reste prioritaire pour ce chargement. Le menu laisse la partie en cours.

Échap → Graphismes ouvre le groupe **Présélections** : **Poulpovort**, **Faible**, **Moyen** et **Élevé**. Le groupe **Personnalisé** règle la résolution, la distance de vue, les flocons, les lumières locales, le détail des arbres, les ombres dynamiques et l’anticrénelage. Les bornes sont dans `config/graphics-custom.json`. Le choix est mémorisé dans le navigateur. L’anticrénelage s’applique au prochain chargement de la page. **Moyen** et **Élevé** projettent les ombres dynamiques. **Faible** et **Poulpovort** les coupent.

**Poulpovort** est le profil le plus léger. Il réduit la résolution 3D à 50 % sur chaque axe, limite la vue à 80 m et simplifie la végétation. Il coupe les flocons, les ombres dynamiques et les lumières ponctuelles. Pour désactiver aussi l’anticrénelage dès la création du contexte WebGL, ouvrez [Poulpovort](http://localhost:3000/?quality=poulpovort) avant de rejoindre la partie.

Le jeu se joue sur ordinateur, au clavier et à la souris. Dans l’eau, le héros nage. Dans un bâtiment, le toit et les murs du côté de la caméra se masquent, comme dans une maison de guilde. Les monstres et habitants trop éloignés ne sont pas affichés.

## Plélan-le-Grand · carte réservée aux MJ

Démarrez le jeu avec `npm run dev` et connectez un héros dont le compte IAM possède le droit `game-master`. Le changement de carte fonctionne aussi en production, indépendamment de `FROSTVALE_DEV`.

- Depuis l’extérieur, saisissez `/zone plelan` dans le chat pour arriver au centre de Plélan-le-Grand. Seuls votre héros et son familier invoqué voyagent.
- Utilisez `/zone frostvale` pour retrouver votre position de départ. Si elle est inaccessible, vous arrivez au point de départ de Fort-Givre.
- Dans **F4 → Monde → Téléportation**, cliquez directement sur **Plélan-le-Grand** ou **Retour à Frostvale** à droite du titre. Sur Plélan, les coordonnées X et Z permettent d’explorer le relief.

Sortez d’abord de la maison de guilde ou du donjon. Le trajet interrompt les actions et le vol. La carte et la position sont sauvegardées avec le héros. Si le droit MJ est retiré, la prochaine connexion ramène le héros sur Frostvale.

Sur Plélan, ouvrez **F4 → Monde → Téléportation → Forges de Paimpont** pour rejoindre la route sur la rive sud de l’étang (X = −2 138,3 m, Z = 5,2 m). L’atlas indique les Forges et l’étang dès la vue d’ensemble. Le bâti reprend les emprises actuelles. Les installations industrielles historiques ne sont pas reconstituées en détail.

Dans ce même menu, **Paimpont** vous dépose sur l’esplanade près de l’abbaye et **La Grotte** devant le sanctuaire Notre-Dame au nord de l’étang. Le sentier reste accessible à pied. La grotte est un décor extérieur fermé par une grille.

La carte de Plélan mesure 6 720 × 5 056 m à échelle réelle. L’origine reste au 12 rue des 3 Moutons. Les coordonnées vont de −5 760 à 960 m en X et de −4 096 à 960 m en Z. L’emprise comprend le bourg de Paimpont, son étang et les bois entre le bourg et Plélan. Elle ne couvre pas toute la commune forestière. La mini-carte et **C** montrent le relief IGN, avec le nord en haut. Les routes, chemins, champs, bois, haies, fossés, cours d’eau, lacs, zones humides, limites communales, parkings et bâtiments suivent les données géographiques locales. Les bordures de parcelles, d’îlots agricoles, les accotements et les bandes enherbées sont visibles sur le terrain. Le relief est ombré selon la pente. L’atlas indique l’altitude du sol sous le héros. Le terrain varie de 70,00 à 232,15 m, sans exagération verticale. Les bâtiments reprennent les hauteurs, les niveaux et les cotes de toiture disponibles. Les chaussées, les accotements, les haies, les façades claires et les toits d’ardoise s’inspirent du paysage réel, sans image satellite ni photographie de rue. L’éclairage et le brouillard restent plus sombres que sur Frostvale, et une musique originale accompagne la carte. Quatorze extraterrestres hostiles de niveau 5 rôdent dans les bois. Ils poursuivent, attaquent, donnent de l’expérience et un éclat d’obsidienne, puis réapparaissent sur place. Ils sont longs à battre. En s’approchant, la scène s’assombrit fortement, une aura étrange apparaît dans la zone, l’extraterrestre brille et la musique devient plus angoissante, avec un ostinato et un pouls plus marqués. Ce passage, comme le retour au calme, se fait progressivement en deux à trois secondes. Une soucoupe traverse le ciel d’une clairière à l’autre, surtout dans le tiers central de la carte, et ne s’éloigne vers les bords que de temps en temps. Elle s’arrête quelques secondes avec un grand faisceau de lumière, puis repart. Elle accélère et peut sauter une clairière pour rester loin des joueurs. Zoomez sur l’atlas pour lire les noms des rues, des lieux-dits, de l’Étang du Perray et des équipements. Les façades et les toits sont stylisés. Les bâtiments sont fermés et bloquent la marche. La végétation et les eaux restent décoratives. Il n’y a ni PNJ, ni quêtes, ni récoltes. Le cycle jour/nuit et le chat global restent communs.

## Outils de développement

Sur la machine hôte, avec une connexion directe à localhost ou 127.0.0.1, entrez ces commandes dans le chat. Activez-les avec `FROSTVALE_DEV=1 npm run dev` en écoute locale, sans IAM ni proxy.

| Commande                       | Effet                                                              |
| ------------------------------ | ------------------------------------------------------------------ |
| `/teleport 0` à `/teleport 4`  | Village, forêt, lac, ruines, mine                                  |
| `/teleport 5` à `/teleport 14` | Lieux des provinces, dont Soléclat (12) et la cour du château (13) |
| `/teleport -10 -8`             | Aller aux coordonnées X et Z si elles sont accessibles             |
| `/level 10`                    | Choisir le niveau, de 1 à 10                                       |
| `/heal`                        | Restaurer la vie et la ressource                                   |
| `/spawn 0` à `/spawn 22`       | Faire apparaître un monstre, de la marmotte au paladin             |
| `/time 22`                     | Régler l’heure de tous les joueurs                                 |
| `/god`                         | Basculer l’invincibilité du personnage local                       |

## Tests

```sh
npm test
npx playwright install chromium
npm run test:browser
```

Les tests démarrent leurs propres serveurs temporaires. Chromium est requis uniquement pour la suite Playwright. La variable `CHROMIUM_PATH` permet d’utiliser un exécutable existant. `npm test` vérifie la simulation et la persistance. `npm run test:browser` vérifie le parcours multijoueur dans Chromium. Consultez PROGRESS.md pour les vérifications, ARCHITECTURE.md pour les données et le protocole et ASSETS.md pour les ressources.

Le flux OIDC est testé avec un fournisseur simulé; l’application IAM réelle doit encore être créée et ses identifiants configurés avant de valider la connexion de bout en bout.
