# Charte de l'interface

**Français** · [English](CHARTE.en.md) · [Español](CHARTE.es.md)

Ce document fixe l'apparence et la disposition de Librix Mail. Toute modification de l'interface s'y conforme.

## Principes

- **Des jetons, pas de valeurs en dur.** L'apparence tient en une liste de valeurs nommées (couleurs, tailles de texte, écarts, arrondis). Un thème est un jeu de valeurs pour ces jetons. Les composants et les feuilles de style n'emploient que des jetons.
- **Une seule charte sur tous les systèmes.** Un thème a la même apparence sous Linux, Windows et macOS. Le système décide du comportement (ordre des boutons d'un dialogue, raccourcis, barre de titre), jamais de l'apparence.
- **Le système garde la main sur ce qu'il dessine** (cadre et boutons de fenêtre, notifications, sélecteurs de fichiers) **et sur l'accessibilité** (taille du texte, contraste élevé).
- **Jamais la couleur seule.** Un état se lit aussi par un texte, une icône ou une graisse.

## Thèmes

Trois thèmes au choix dans Paramètres › Apparence, chacun en clair et en sombre. Le mode suit le système par défaut.

| Thème | Caractère | Police | Arrondi de base | Avatars |
| --- | --- | --- | --- | --- |
| **Classique** (par défaut) | Bleu du logo, gris clairs | Police du système | 4 px | Ronds |
| **Graphite** | Gris neutres, sobre et dense | Police du système | 3 px | Ronds |
| **Brume** | Bleus pâles, doux et aéré | Police du système | 12 px | Carrés très arrondis |

Les trois thèmes emploient la police du système : le texte a la même taille dans les trois.

## Couleurs

Tout texte atteint un contraste d'au moins 4,5:1 sur son fond.

### Clair

| Rôle | Classique | Graphite | Brume |
| --- | --- | --- | --- |
| Fond des contenus | `#ffffff` | `#ffffff` | `#ffffff` |
| Fond du volet des dossiers | `#f6f7f9` | `#ecece9` | `#e6eef7` |
| Fond de la barre latérale et de la barre d'état | `#eceff3` | `#e4e4e1` | `#dfe9f5` |
| Bordures | `#e1e4e8` | `#d2d2ce` | `#cddaea` |
| Filets entre les lignes | `#eceef1` | `#e4e4e1` | `#e3eaf3` |
| Texte | `#242424` | `#15181c` | `#14263a` |
| Texte secondaire | `#5c6066` | `#53575d` | `#4b5f76` |
| Accent (liens, non-lu, compteur) | `#1663a9` | `#0b5cad` | `#1565c0` |
| Bouton principal : fond / texte | `#1a76c7` / blanc | `#111418` / blanc | `#1565c0` / blanc |
| Bouton « Répondre » : fond / texte | `#1a76c7` / blanc | `#0b5cad` / blanc | `#1565c0` / blanc |
| Ligne sélectionnée | `#e7f1fc` | `#e2ecf7` | `#dcebfb` |
| Module actif de la barre latérale | fond blanc, texte accent | fond blanc, texte `#111418` | fond `#1565c0`, texte blanc |
| Indicateur | `#b45f00` | `#8a4b00` | `#8a4b00` |

### Sombre

| Rôle | Classique | Graphite | Brume |
| --- | --- | --- | --- |
| Fond des contenus | `#1d1e22` | `#202124` | `#18283a` |
| Fond du volet des dossiers | `#18191c` | `#1a1b1e` | `#132131` |
| Fond de la barre latérale et de la barre d'état | `#121316` | `#1c1d20` | `#16263a` |
| Bordures | `#2c2e33` | `#303236` | `#25384d` |
| Filets entre les lignes | `#25272b` | `#2c2e32` | `#22354a` |
| Texte | `#ffffff` | `#ececed` | `#e8f0f8` |
| Texte secondaire | `#a6a9b0` | `#a9acb2` | `#a3b6ca` |
| Accent | `#6cb1ef` | `#8ab8f0` | `#8cc8ff` |
| Bouton principal : fond / texte | `#1a76c7` / blanc | `#ececed` / `#151618` | `#7cc0ff` / `#06223d` |
| Bouton « Répondre » : fond / texte | `#1a76c7` / blanc | `#8ab8f0` / `#0d1c2e` | `#7cc0ff` / `#06223d` |
| Ligne sélectionnée | `#262b34` | `#263648` | `#1f3d5c` |
| Module actif de la barre latérale | fond `#262b34`, texte accent | fond `#2c2e33`, texte blanc | fond `#7cc0ff`, texte `#06223d` |
| Indicateur | `#f2b25c` | `#f2b25c` | `#f2b25c` |

Les couleurs de **données** ne dépendent pas du thème : étiquettes, agendas, avatars, types de fichier, palette de couleur du texte en rédaction. Elles sont vérifiées sur fond clair et sur fond sombre.

Quand le système demande un **contraste accru**, les bordures et les filets atteignent 3:1, les textes secondaires prennent la couleur du texte, et la sélection reçoit un cadre en plus de son fond. Quand le système **impose ses couleurs** (contraste élevé de Windows), elles remplacent celles du thème ; seules les couleurs de données sont gardées, et ce qui n'était dit que par un fond reçoit un cadre.

## Texte

Cinq tailles, exprimées en unité relative pour suivre la taille du texte réglée dans le système.

| Rôle | Taille | Usage |
| --- | --- | --- |
| Légende | 12 px | Dates, compteurs, titres de section, barre d'état, libellés de la barre latérale |
| Aperçu | 13 px | Aperçu du message dans la liste, et rien d'autre |
| Corps | 14 px | Texte courant, dossiers, expéditeur, sujet, boutons, champs |
| Sous-titre | 16 px | Titre de la liste, titres des dialogues et des sections des paramètres |
| Titre | 20 px | Sujet du message ouvert, titre des fenêtres |

Trois graisses : normale, moyenne (expéditeur, dossier actif), demi-grasse (non-lu, titres).

## Écarts

| Jeton | Valeur | Usage type |
| --- | --- | --- |
| Très serré | 2 px | Entre deux lignes d'un même bloc |
| Serré | 4 px | Entre une icône et son texte, entre deux boutons d'un groupe |
| Compact | 8 px | Marges internes des boutons, entre éléments d'une ligne |
| Courant | 12 px | Marges internes des lignes de liste et des champs |
| Aéré | 16 px | Marges des volets, entre deux groupes |
| Large | 24 px | Marges de la zone de lecture, entre deux sections |
| Très large | 32 px | Séparation des grandes zones |

Les valeurs de 6 et 10 px sont tolérées dans les composants denses (lignes de liste), pas ailleurs.

Restent hors de cette échelle, à dessein : les retraits calculés pour aligner un texte sous celui d'une ligne à icône, les ajustements d'un pixel, et la taille du texte du message en rédaction, qui appartient au message et non à l'interface.

## Formes

- **Arrondi de base** selon le thème : boutons, champs, lignes, cartes. **Petit** (la moitié) : étiquettes. **Grand** (le double) : dialogues et panneaux volants. **Complet** : compteurs et éléments ronds.
- **Bordures** de 1 px, de la couleur de bordure du thème. Pas d'ombre, sauf sur les dialogues, les menus et les panneaux volants.
- **Hauteurs** : 32 px pour les boutons et les champs, 40 px pour « Nouveau courrier », 48 px pour les entrées de la barre latérale (une icône et son nom dessous), 36 px pour les avatars de la liste.

## Icônes

- Un seul jeu d'icônes au trait, [Lucide](https://lucide.dev) (licence ISC), dans les trois thèmes. Les icônes sont embarquées dans l'application.
- 16 px dans les listes et les champs, 20 px dans les barres de commandes et la barre latérale.
- Couleur du texte ou du texte secondaire ; une couleur propre seulement pour un état (indicateur, erreur).
- Les écrans désignent une icône par son rôle (« supprimer », « répondre »), jamais par son nom dans le jeu.
- Une icône seule porte toujours un nom accessible et une infobulle.

## États

| État | Rendu |
| --- | --- |
| Survol | Fond légèrement teinté ; ni changement de taille ni déplacement |
| Focus clavier | Cadre de 2 px de la couleur d'accent, visible sur tous les fonds |
| Sélection | Fond « ligne sélectionnée » |
| Actif (module, dossier) | Fond distinct et graisse demi-grasse |
| Désactivé | Texte atténué, pas de survol, raison donnée en infobulle |
| Non lu | Graisse demi-grasse et mention « Non lu » |
| Indicateur | Drapeau de la couleur de l'indicateur, nommé « Indicateur » en infobulle et pour les lecteurs d'écran |
| Erreur | Couleur d'erreur, icône et texte |

## Quel composant pour quel usage

| Besoin | Composant |
| --- | --- |
| Action | Bouton ; un seul bouton principal par écran ou par dialogue |
| Réglage oui/non à effet immédiat | Bascule |
| Option d'un formulaire | Case à cocher |
| Choix exclusif, jusqu'à 5 | Boutons radio |
| Choix exclusif, plus de 5 | Liste déroulante |
| Saisie | Champ, son libellé au-dessus, son message d'erreur dessous |
| Question bloquante | Dialogue, avec toujours un bouton sans danger |
| Information qui dure (hors ligne, compte à reconnecter) | Bandeau |
| Retour d'une action | Notification légère, avec « Annuler » quand l'action est réversible |
| Commandes d'un élément | Menu contextuel, qui les contient toutes |
| Attente | Indicateur de progression ; aucun pour une tâche de fond |

Une action réversible (mettre à la corbeille, déplacer, archiver) ne demande pas de confirmation : elle propose « Annuler ». Une action définitive (vider un dossier, supprimer un dossier, retirer un certificat) demande une confirmation.

## Disposition de la fenêtre principale

Quatre zones, de gauche à droite, puis la barre d'état.

1. **Barre latérale** (84 px) : icône de Librix Mail ; modules nommés sous leur icône (Courrier, Agenda, Contacts) ; comptes ; en bas, « Synchroniser », l'aide, la bascule clair/sombre et « Paramètres ».
2. **Volet des dossiers** (248 px) : « Nouveau courrier », puis les dossiers sous des titres de section (« Dossiers unifiés », un titre par compte) ; sous-dossiers en retrait.
3. **Liste des messages** (400 px) : titre, recherche, « Trier », « Filtrer » ; messages groupés par jour et séparés par un filet. Au survol d'une ligne, des boutons d'accès rapide (dont la corbeille) ; les mêmes commandes sont dans le menu contextuel et au clavier.
4. **Message** (le reste) : barre de commandes à boutons avec texte, sujet, expéditeur, corps.

La fenêtre ne descend pas sous 1000 px de large. L'aide et le thème se règlent aussi dans les paramètres.

Deux classes de largeur : moyenne de 1000 à 1400 px, large au-delà. En largeur moyenne, rien n'est coupé ni renvoyé à la ligne : les titres et les noms de jours s'abrègent, les boutons secondaires se réduisent à leur icône avec une infobulle, et les commandes qui ne tiennent pas passent dans « Plus ». Il n'y a pas de disposition empilée.
