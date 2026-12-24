# Undercover Animés

Le jeu Undercover avec des personnages, titres et univers d'animés. De 3 à 16 joueurs, chacun sur son téléphone.

## Jouer
1. Sur le PC, ouvrir le site, puis **Créer une partie**. Garder cet onglet ouvert : c'est lui l'hôte.
2. Sur les téléphones, scanner le QR code (même Wi-Fi).
3. Lancer.

Le PC peut jouer ou servir de simple écran (réglage « Je joue aussi »). On peut ajouter des joueurs sans téléphone : ils se passent l'appareil hôte.

## Fonctionnement
Site statique, sans installation ni compilation. Les appareils se parlent directement (WebRTC) ; le serveur public PeerJS ne sert qu'à les mettre en relation, il faut donc Internet. Les images viennent d'AniList.

| Fichier | Rôle |
|---|---|
| `js/moteur.js` | Règles du jeu |
| `js/hote.js` | État de la partie, sur l'appareil hôte |
| `js/reseau.js` | Connexion et reconnexion |
| `js/app.js`, `style.css` | Interface |
| `tools/paires.txt` | **Les paires de mots, à modifier ici** |

Après une modification des paires : `node tools/generer.mjs`. Tests : `node --test tools/*.test.mjs`.
Essai en local : `python3 -m http.server 5178`.
