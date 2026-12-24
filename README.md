# Undercover Animés

Le jeu Undercover avec des personnages, titres et univers d'animés. De 3 à 16 joueurs, chacun sur son téléphone.

## Jouer
1. Sur le PC, ouvrir le site, puis **Créer une partie**. Garder cet onglet ouvert : c'est lui l'hôte.
2. Sur les téléphones, scanner le QR code (même Wi-Fi).
3. Lancer.

Le PC sert d'écran commun ; il peut aussi jouer (réglage « Je joue aussi »).

- **Ajouter un personnage** : depuis n'importe quel téléphone. Le jeu lui trouve un binôme proche, gardé secret.
- **Maître du jeu** : une personne choisit les deux personnages et ne joue pas.
- **Déroulé** (sur l'hôte) : 1 à 4 tours d'indices (2 par défaut), un seul vote ou plusieurs.
- **Indices** à l'oral ou à l'écrit. À l'écrit, ils restent affichés pendant le débat et le vote.
- **Minuteurs** par indice et pour le débat (réglables, ou sans).
- **Vote** : vote blanc possible, votes dévoilés un par un, pari secret (+2 points, −1 s'il est raté). Les deux derniers se désactivent.
- **Tournoi** en 5 parties, avec podium. Statistiques et historique restent sur l'appareil qui héberge.
- **Ambiance** : thèmes manga, nuit, sakura ou cyberpunk, réactions emoji, voix sur le PC.
- **Installation** : le site s'installe comme une app (`manifest.webmanifest`, `sw.js`).
- **Photo de profil** : une image du téléphone ou le portrait d'un personnage. Elle ne circule qu'entre les appareils de la partie.
- **Choisir les personnages** (sur l'hôte) : désactiver des noms ou des animés entiers.
 On peut ajouter des joueurs sans téléphone : ils se passent l'appareil hôte.

## Fonctionnement
Site statique, sans installation ni compilation. Les appareils se parlent directement (WebRTC) ; le serveur public PeerJS ne sert qu'à les mettre en relation, il faut donc Internet. Les images viennent d'AniList.

| Fichier | Rôle |
|---|---|
| `js/moteur.js` | Règles du jeu |
| `js/hote.js` | État de la partie, sur l'appareil hôte |
| `js/anilist.js` | Recherche de personnages et binômes proches |
| `js/reseau.js` | Connexion et reconnexion |
| `js/app.js`, `style.css` | Interface |
| `js/ambiance.js` | Couleur de l'écran et trame de manga |
| `tools/paires.txt` | **Les paires de mots, à modifier ici** |

Après une modification des paires : `node tools/generer.mjs`. Tests : `node --test tools/*.test.mjs`.
Essai en local : `python3 -m http.server 5178`.
