# Consignes de développement

- Utiliser Node.js 22.12 ou ultérieur et les modules ES. Conserver le démarrage commun avec npm run dev.
- Écrire le code en anglais et les textes destinés aux joueurs en français.
- Garder le fonctionnement exclusivement multijoueur. Valider chaque action côté serveur. Sauvegarder chaque joueur et chaque guilde dans `save/` toutes les minutes et à la déconnexion, puis recharger ces données à la connexion. Le monde, les groupes et le marché restent en mémoire.
- Conserver les paramètres modifiables dans config et partager les règles de collision. Ne jamais importer le moteur 3D dans la simulation.
- Vérifier les modifications avec npm test et, pour les interactions, npm run test:browser après installation de Chromium. Examiner les changements visuels en jeu.
- Documenter les sources des ressources et les limites des tests. Toute nouvelle dépendance du client doit être distribuée localement.
