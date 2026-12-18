<div align="center">

<img src="docs/img/icon.png" width="104" height="104" alt="">

# Librix Mail

**Tous vos comptes mail dans une seule boîte de réception, avec l'agenda et les contacts.**<br>
Client de messagerie libre pour Linux et Windows, écrit en Rust avec Tauri.

*Vortex Mail s'appelle désormais Librix Mail.*

[![Release](https://img.shields.io/github/v/release/Vidub2001/Librix-Mail?color=1976d2)](https://github.com/Vidub2001/Librix-Mail/releases/latest)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-3cc48a)](LICENSE)
![Linux | Windows](https://img.shields.io/badge/platform-Linux%20%7C%20Windows-0b2545)
![Rust | Tauri 2](https://img.shields.io/badge/Rust-Tauri%202-ef5a5f)

[**Télécharger**](https://github.com/Vidub2001/Librix-Mail/releases/latest) · [Site web](https://librixmail.fr/fr/) · [FAQ](https://librixmail.fr/fr/faq.html) · [Guides](https://librixmail.fr/fr/guides/) · [Compilation](docs/COMPILATION.md) · [Modèle de menace](docs/MODELE-MENACE.md)

**Français** · [English](README.md) · [Español](README.es.md)

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/hero-dark.webp"><img src="docs/img/hero-light.webp" alt="Librix Mail : boîte de réception unifiée et message ouvert" width="100%"></picture>

</div>

## Pourquoi Librix Mail

- **Une boîte pour tous vos comptes.** Gmail, Outlook.com, comptes personnels O365 et tout serveur IMAP, réunis ou côte à côte.
- **Classer d'un compte à l'autre.** Glissez un message d'un compte vers un dossier d'un autre, ou laissez faire les règles. Les déplacements sont journalisés : rien n'est perdu ni dupliqué si le réseau coupe.
- **Agenda et contacts.** Google, Outlook.com, CalDAV et CardDAV, plus des agendas et carnets « Sur cet ordinateur ». Répondez aux invitations depuis le message.
- **Confidentiel par construction.** Aucun serveur Librix Mail, ni publicité, ni télémétrie. Les messages s'affichent sans script, les images distantes attendent votre accord, le cache local est chiffré.
- **S/MIME.** Signez et chiffrez vos messages, vérifiez les signatures reçues.
- **Adapté à votre façon de travailler.** Hors connexion, règles, rappels, recherche précise, version portable pour Windows et interface en français, anglais et espagnol.

<table>
<tr>
<td width="33%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/agenda-dark.webp"><img src="docs/img/agenda-light.webp" alt="Agenda de la semaine avec les rendez-vous de plusieurs comptes"></picture><br><sub>Agenda</sub></td>
<td width="33%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/fiche-dark.webp"><img src="docs/img/fiche-light.webp" alt="Fiche d'un rendez-vous dans l'agenda"></picture><br><sub>Invitations</sub></td>
<td width="33%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/redaction-dark.webp"><img src="docs/img/redaction-light.webp" alt="Fenêtre de rédaction"></picture><br><sub>Rédaction</sub></td>
</tr>
</table>

## Télécharger

Les versions sont construites à partir de ce dépôt par GitHub Actions. Chacune est accompagnée de `SHA256SUMS` pour vérifier les fichiers.

| Système | Fichier |
|---|---|
| Ubuntu, Debian | paquet `.deb` |
| Toute distribution Linux | `AppImage` |
| Toute distribution Linux, en bac à sable | `.flatpak` (bientôt sur Flathub) |
| Ubuntu et distributions avec snapd | Snap Store : `sudo snap install librixmail` |
| Windows 10 et 11 | installateur `.exe` |
| Windows, sans installation | version portable `.zip` |

Les fichiers Windows ne sont pas encore signés : Windows peut afficher un avertissement à la première installation.

Flatpak : `flatpak install --user ./Librix.Mail_x86_64.flatpak`. Snap : connecter ensuite le trousseau,
`sudo snap connect librixmail:password-manager-service`.
Les données du Flatpak et du Snap sont séparées de celles du `.deb` : pour passer de l'un à l'autre,
exportez une sauvegarde (Paramètres › Sauvegarde) puis importez-la dans la nouvelle installation.

> **État :** version 0.8.1, utilisée tous les jours par son auteur. Les retours et signalements sont les bienvenus.

## Fonctionnalités

<details>
<summary><strong>Toutes les fonctionnalités</strong></summary>

**Courrier**
- Comptes IMAP/SMTP : SSL/TLS ou STARTTLS ; mot de passe ou connexion OAuth2 (Outlook.com, comptes
  personnels O365, Gmail).
- Boîtes unifiées (réception, envoyés, brouillons…) ou comptes séparés, dans l'ordre choisi ;
  gestion complète des dossiers (créer, renommer, déplacer, supprimer, vider).
- **Conversations** : messages d'une même discussion regroupés dans la liste (vos réponses
  comprises), dépliables, et listés sous l'objet dans le volet de lecture ; à plat au choix,
  partout ou par dossier.
- Lecture : HTML isolé et sans script, images distantes bloquées par défaut (toujours affichées pour un expéditeur de confiance authentifié), pièces jointes
  (ouverture, enregistrement), invitations d'agenda ajoutées, mises à jour ou retirées
  (annulation) en un clic ; réponse à l'organisateur (Accepter, Peut-être, Refuser), envoyée
  ou non au choix.
- Signatures S/MIME reçues vérifiées : signataire de confiance, adresse de l'expéditeur, message
  modifié après signature signalé ; détails du certificat. Autorités du système réservées au
  courrier, ou déposées dans le dossier `smime/autorites` des réglages.
- Messages signés en S/MIME : certificat importé d'un fichier .p12 par compte (clé gardée dans
  le trousseau), bouton « Signer » dans la rédaction, signature par défaut réglable.
- Messages chiffrés en S/MIME : lus avec ce même certificat, déchiffrés en mémoire (rien en clair
  sur le disque) ; envoyés chiffrés avec le bouton « Chiffrer », grâce aux certificats des
  correspondants gardés sur leurs messages signés ; AES-256-GCM pour les correspondants qui le
  lisent, AES-CBC sinon.
- Rédaction : HTML ou texte simple (format par défaut réglable), jusqu'à cinq signatures par compte (mise en forme et texte simple), modèles de messages,
  **annulation de l'envoi** et **envoi programmé**, réponses et transferts, pièces jointes par glisser-déposer, brouillons enregistrés automatiquement,
  suggestions de destinataires, **avertissement de pièce jointe oubliée**.
- Raccourcis clavier (répondre, transférer, lu, indicateur, archiver, message suivant…), listés
  par la touche « ? » ou F1 ; F1 ouvre aussi l'aide dans l'agenda, les contacts et la fenêtre de
  rédaction.
- **Palette de commandes** (Ctrl+K) : on tape quelques lettres, on choisit une commande, elle
  s'exécute sur le message courant ; chaque commande rappelle son raccourci, et une commande sans
  objet à cet instant reste affichée avec la raison.
- **Tout au clavier** : F6 passe d'une zone de la fenêtre à l'autre, L d'un lien à l'autre dans le
  message ouvert (son adresse réelle s'affiche avant l'ouverture), et chaque élément a son menu
  contextuel : messages, dossiers, contacts, rendez-vous, pièces jointes.
- **Accessibilité** : contraste des textes mesuré dans les trois thèmes, en clair et en sombre ;
  contraste accru et contraste élevé du système respectés ; taille du texte du système suivie ;
  aucune information portée par la couleur seule.
- **Étiquettes** : les cinq de Thunderbird (Important, Travail, Personnel, À faire, Plus tard) et
  les vôtres (nom, couleur), rangées comme mots-clés IMAP sur le serveur, donc vues aussi par
  Thunderbird ; affichées dans la liste et le volet de lecture, recherche `étiquette:`, règles,
  touches 1 à 9.
- **Me le rappeler plus tard** : le message est mis de côté dans un dossier « Plus tard » sur le
  serveur et revient dans la boîte de réception, non lu, à l'heure choisie.
- **Accusés de lecture** (RFC 8098) : demandés à la rédaction ; réponse aux demandes reçues à
  chaque fois sur confirmation (par défaut), toujours ou jamais.
- **Impression** d'un message (Ctrl+P), avec son en-tête (expéditeur, destinataires, date, pièces
  jointes).
- **Désabonnement** des listes de diffusion : en un clic (RFC 8058), par courrier ou par la page de
  la liste, seulement pour un expéditeur authentifié.
- **Aperçu des pièces jointes** : images et PDF affichés dans une fenêtre à part, sans script ni
  accès au réseau.
- **Relances** : « Me prévenir si pas de réponse » sur un message envoyé ; à l'échéance, une
  notification et le dossier « À relancer ».
- **Dossiers de recherche** : une recherche enregistrée prend place dans le volet des dossiers et
  se relance d'un clic.
- **Réponse d'absence** : écrite sur le serveur (Sieve, ou Outlook.com par son API), qui répond
  même quand Librix Mail est fermé ; pour un serveur sans répondeur, Librix Mail répond lui-même
  tant qu'il est ouvert, une fois par expéditeur et à vos seuls correspondants.
- Déplacement et suppression entre comptes, avec journal : un déplacement interrompu (coupure
  réseau, fermeture) est repris au démarrage suivant, sans doublon ni perte. Clic droit ›
  « Déplacer » : dossiers récents, recherche parmi les dossiers de tous les comptes, ou nouveau
  dossier dans le compte choisi.
- Import et export des messages : un message en `.eml`, un dossier en `.mbox` (Téléchargements) ; import de `.eml` et `.mbox` (y compris ceux exportés par d'autres logiciels de messagerie) dans le dossier choisi.
- Import et export des agendas (`.ics`) et des carnets d'adresses (`.vcf`), sans doublon à un second import.
- Recherche dans tous les dossiers de tous les comptes, contenu compris, avec critères : `de:`, `à:`, `objet:`, `avant:16/11/2026`, `après:`, `est:nonlu`, `est:indicateur`, `avec:pj`, `"phrase exacte"`, `-mot` pour exclure. Le contenu des messages gardés sur l'ordinateur est indexé dans le cache chiffré ; les résultats arrivent par pages, sans limite.
- **Grands dossiers** : la liste ne dessine que ce qui se voit ; un dossier de plusieurs dizaines
  de milliers de messages s'ouvre et défile aussitôt, avec une réglette des années pour aller à
  une année. Sélection, Ctrl+A et déplacement en masse marchent sur tout le dossier.
- **Courrier indésirable** : « Signaler comme indésirable » et « Ce n'est pas un indésirable »
  (Maj+J), avec « Annuler ». Un filtre local apprend de vos signalements (ou de vos dossiers, sur
  demande), sans IA ni requête vers un tiers, et range les nouveaux indésirables après 20
  signalements dans chaque sens ; jamais un contact, une adresse à qui vous avez écrit, ni un
  message à signature vérifiée. Vos règles passent avant.
- **Émoticônes** dans la rédaction : sélecteur (Ctrl+Maj+E) avec recherche, récentes et couleur
  de peau ; `:)`, `<3` ou `lol` tapés dans le corps deviennent des émoticônes.
- Nouveaux messages en temps réel (IMAP IDLE) et notifications du bureau ; synchronisation
  automatique réglable, incrémentale sur les serveurs CONDSTORE / QRESYNC (rapide sur les grands
  dossiers).
- **Règles** : conditions (expéditeur, destinataires, objet, début du message, pièce jointe) et
  actions (déplacer vers un dossier de n'importe quel compte, marquer lu, indicateur, supprimer) ;
  appliquées aux nouveaux messages ou à la demande ; création directement depuis un message
  (clic droit).
- **Arrière-plan** : fermer la fenêtre garde Librix Mail dans la zone de notification (réglable
  dans Paramètres › Général) ; la réception, les règles et les rappels continuent. Les
  notifications de nouveaux messages arrivent après les règles (aucune pour un message qu'elles
  suppriment), deux règles qui se renvoient un message ne le font pas circuler, et les rappels
  manqués pendant la fermeture sont résumés au démarrage.
- **Notifications du bureau** (Linux et Windows) : une par compte, qui additionne les nouveaux
  messages. Un clic ouvre la fenêtre sur ce qu'elle annonce : le message s'il est seul, la boîte de
  réception du compte s'il y en a plusieurs, l'agenda au jour du rendez-vous pour un rappel ou une
  invitation. La notification disparaît d'elle-même quand ses messages sont lus, supprimés ou
  déplacés, dans Librix Mail ou ailleurs. Le mode « ne pas déranger » est celui du système : Librix
  Mail n'émet aucun son lui-même.
- Hors connexion : cache local complet ; les actions sont mises en attente et rejouées au retour du
  réseau. Le téléchargement du contenu des messages se règle compte par compte.
- Nouvelle version signalée, une fois par jour au plus (désactivable dans Paramètres › Général),
  ou recherchée à la demande dans Paramètres › À propos.

**Agenda et contacts**
- Gmail (OAuth2 Google, CalDAV/CardDAV), Outlook.com, Mailo/Netcourrier et tout serveur
  CalDAV/CardDAV ; agendas et carnets d'adresses « Sur cet ordinateur ».
- Vues semaine, mois et année ; couleur par agenda ; numéros de semaine (ISO 8601, semaine du
  1er janvier ou première semaine complète) ; premier jour de la semaine et échelle de la grille
  réglables ; vue semaine en journée de travail (8 h – 20 h) ou journée entière.
- **Rendez-vous déplacés à la souris** en vue semaine et en vue mois, durée gardée ; pour une
  série, l'occurrence seule ou toute la série.
- Rendez-vous : répétitions (y compris personnalisées : jours de la semaine, intervalle, jour du
  mois, fin), **rappels** (notifications du bureau, synchronisés avec les serveurs).
- **Tâches** (CalDAV) : ajout rapide, case pour terminer, échéance, priorité, notes, choix de la liste.
- **Colonne Agenda** à côté des messages : le mois avec les numéros de semaine, les rendez-vous
  de la semaine et les tâches en cours ; affichée ou masquée depuis la barre d'actions.
- Contacts par compte, avec prénom et nom (ordre d'affichage réglable) : carnets et groupes à
  gauche, fiche ouverte à côté, tous les contacts en grille classée par lettre à droite.
- **Groupes de contacts** : choisis dans « À », « Cc » ou « Cci », ils sont remplacés par les
  adresses de leurs membres ; synchronisés en CardDAV, ou gardés sur cet ordinateur.

**Réglages**
- Langue de l'interface et des messages d'erreur (français, anglais, espagnol), trois thèmes (Classique,
  Graphite, Brume), chacun en clair, en sombre ou comme le système, formats de date et d'heure, disposition du volet de lecture (à droite,
  en bas, masqué).
- **Sauvegarde** chiffrée de toute la configuration (comptes, mots de passe, réglages, règles,
  agendas et contacts locaux) pour installer Librix Mail sur une autre machine.
- **Mode portable** pour Windows : toutes les données à côté de l'exécutable, protégées par un mot
  de passe maître.

**Sécurité**
- Aucun mot de passe ni jeton n'est écrit dans un fichier en clair : tout est dans le trousseau du
  système (GNOME Keyring / Secret Service sous Linux, coffre d'identifiants de Windows),
  ou dans le coffre chiffré en mode portable.
- Sauvegardes chiffrées (PBKDF2-HMAC-SHA256, ChaCha20, HMAC).
- Contrôles automatiques avant chaque fusion (`make audit`) : dépendances (cargo-deny, npm audit),
  règles Semgrep tirées des relectures, Clippy strict avec les règles du projet, mise en forme,
  tests (dont parcours de l'interface dans Chromium) et corpus de mails piégés ; fuzzing des lecteurs (MIME, IMAP, HTML, iCalendar, réponses
  réseau…). Voir le [modèle de menace](docs/MODELE-MENACE.md), les [contrôles](docs/AUDIT.md) et le [fuzzing](fuzz/README.md).

</details>

## Démarrage

Prérequis : Rust (stable), Node.js 18+ et les dépendances système de Tauri 2 pour votre plateforme
(WebKitGTK sous Linux, WebView2 sous Windows).

```bash
git clone https://github.com/Vidub2001/Librix-Mail.git librixmail
cd librixmail
npm install
npm run tauri dev
```

Le premier lancement compile toutes les dépendances Rust (quelques minutes) ; les suivants sont
rapides.

Pour travailler uniquement l'interface, sans Rust, avec rechargement instantané dans le
navigateur :

```bash
npm run dev
# puis ouvrir http://localhost:1420 (une maquette JavaScript remplace le backend)
```

Tests et contrôles :

```bash
cargo test --workspace   # Rust : cœur métier, IMAP contre un faux serveur, application
npm test                 # interface : agenda, liens, règles, rappels
make ui-test             # parcours de l'interface dans Chromium (npx playwright install chromium)
make audit               # tous les contrôles (voir docs/AUDIT.md)
```

La compilation en version finale, les installateurs, le ZIP portable pour Windows et le dépannage
sont décrits dans **[docs/COMPILATION.md](docs/COMPILATION.md)**.

## Ajouter un compte

Paramètres (engrenage) → Comptes → « Ajouter un compte ». Votre nom et votre adresse suffisent :
Librix Mail cherche les réglages (fournisseurs connus, copie intégrée de la base des fournisseurs
de Mozilla, DNS du domaine, fichier publié par le domaine, puis noms habituels essayés sans mot
de passe), montre d'où ils viennent, puis teste le compte avant de l'ajouter. Aucune requête ne
part vers un service tiers, et des serveurs hors de votre domaine sont signalés. « Modifier à la
main » ouvre le formulaire complet, prérempli. Proton Mail passe par Proton Mail Bridge : son
certificat, propre à votre ordinateur, est lu, confirmé une fois puis exigé à chaque connexion. Types de connexion :

| Choix    | IMAP | SMTP | Fonctionnement |
|----------|------|------|----------------|
| SSL/TLS  | 993  | 465  | chiffré dès la connexion |
| STARTTLS | 143  | 587  | connexion en clair puis passage en TLS |
| Auto     |      |      | SSL/TLS sur les ports 993/465, sinon STARTTLS |
| Aucun    | 143  | 25   | mot de passe en clair, déconseillé |

« Tester les paramètres » vérifie l'IMAP et le SMTP sans rien enregistrer.

**OAuth2 (Gmail, Outlook.com) :** Librix Mail n'embarque aucun identifiant client OAuth.
Enregistrez votre propre application (console Google Cloud pour Gmail, portail développeur
d'Outlook.com pour Outlook.com), puis saisissez son ID client (et son secret pour Google) dans les
réglages du compte ; ils sont rangés dans le trousseau et ne sont plus jamais affichés.

## Emplacement des données

| | Linux | Windows |
|---|---|---|
| Comptes (`accounts.json`, sans mot de passe) | `~/.config/fr.librixmail.app/` | `%APPDATA%\fr.librixmail.app\` |
| Cache du courrier, de l'agenda et des contacts (`cache.sqlite`) | `~/.local/share/fr.librixmail.app/` | `%APPDATA%\fr.librixmail.app\` |
| Mots de passe et jetons | trousseau, service `librixmail` | coffre d'identifiants de Windows |
| Mode portable | — | dossier `data\` à côté de l'exécutable |
| Flatpak | `~/.var/app/fr.librixmail.Client/` (`config/` et `data/`, sous-dossier `fr.librixmail.app`) | — |
| Snap | `~/snap/librixmail/current/` (`.config/` et `.local/share/`, sous-dossier `fr.librixmail.app`) | — |

Le cache peut être supprimé sans risque : il est reconstruit depuis les serveurs. Les
installations faites par les versions précédentes sont reprises automatiquement au premier
démarrage.

## Organisation du projet

<details>
<summary><strong>Voir l'organisation du projet</strong></summary>

```
crates/imap-lite/        client IMAP sans dépendance : protocole, littéraux, UTF-7, IDLE, dates
crates/mail-core/        logique métier, sans interface (testée seule)
  src/model.rs           comptes, dossiers, messages
  src/backend.rs         trait MailBackend (implémenté par la démo et par le routeur IMAP)
  src/ops.rs             déplacements dans un compte et entre comptes + journal
  src/compose.rs         construction des messages (MIME, pièces jointes, images intégrées)
  tests/                 tests des déplacements
src-tauri/               couche Tauri (Rust)
  src/router.rs          comptes IMAP derrière MailBackend, synchronisation, recherche
  src/transport.rs       TCP, SSL/TLS, STARTTLS, authentification IMAP et SMTP, envoi
  src/cache.rs           cache SQLite (dossiers, en-têtes, corps, agendas, contacts)
  src/journal.rs         actions hors connexion et déplacements à reprendre
  src/idle.rs            nouveaux messages en temps réel (IMAP IDLE)
  src/tray.rs            zone de notification
  src/diag.rs            journal de diagnostic (messages nettoyés)
  src/oauth.rs           OAuth2 Outlook.com (courrier)
  src/o365.rs            agenda et contacts Outlook.com
  src/endpoints.rs       adresses techniques des services
  src/google.rs          OAuth2 Google (courrier, agenda, contacts Gmail)
  src/dav.rs, pim.rs     CalDAV / CardDAV, synchronisation de l'agenda et des contacts
  src/pimfmt.rs          iCalendar et vCard
  src/secrets.rs         mots de passe et jetons dans le trousseau (ou le coffre portable)
  src/crypto.rs          chiffrement des sauvegardes
  src/backup.rs          export / import de la configuration
  src/migrate.rs         reprise des installations précédentes
  src/portable.rs        mode portable (marqueur portable.txt, dossier data)
  src/windows.rs         création des fenêtres
  src/i18n.rs, locales/  langue des messages produits par le backend (macro tr!)
  src/commands.rs        commandes appelées par l'interface
src/                     interface React + Fluent UI
  App.tsx, Popup.tsx     fenêtre principale, fenêtres de message et de rédaction
  api.ts                 appels au backend (ou maquette hors Tauri)
  i18n.ts, locales/      langues (le français est la langue source ; en.ts et es.ts)
  general.ts, settings.ts  réglages
  rules.ts               règles de classement
  calendar.ts, recurrence.ts, reminders.ts  agenda : occurrences, répétitions, rappels
  components/            volets, listes, rédaction, agenda, contacts, paramètres
docs/COMPILATION*.md     compilation sous Linux et Windows (français, anglais, espagnol)
docs/AUDIT*.md           contrôles (make audit) ; MODELE-MENACE*.md : modèle de menace
docs/CHARTE*.md          charte de l'interface (thèmes, couleurs, disposition)
fuzz/, tests/            fuzzing, corpus de non-régression, tests de l'interface
```

</details>

## Feuille de route

<details>
<summary><strong>Déjà fait</strong></summary>

- ~~Journal persistant des déplacements entre comptes ; recherche dans tous les dossiers.~~
- ~~Notifications IDLE (nouveaux messages en temps réel).~~
- ~~Rédaction et envoi (SMTP), réponses et transferts.~~
- ~~Pièces jointes : liste, ouverture, enregistrement.~~
- ~~OAuth2 Outlook.com.~~
- ~~Agenda et contacts (Gmail, Outlook.com, Mailo, CalDAV/CardDAV).~~
- ~~Sauvegarde et reprise de la configuration ; version Windows.~~
- ~~Réglages généraux, règles, rappels, alerte pièce jointe, interface en trois langues.~~
- ~~CONDSTORE / QRESYNC : synchronisation incrémentale des grands dossiers.~~
- ~~OAuth2 Google pour le courrier Gmail.~~
- ~~Messages d'erreur traduits en anglais et en espagnol.~~
- ~~Version portable pour Windows (données à côté de l'exécutable, mot de passe maître).~~
- ~~Corrections de la relecture du code de novembre 2026 (sécurité, protection des données, fuseaux
  horaires de l'agenda), fuzzing, modèle de menace, règles de code Rust.~~
- ~~Fonctionnement en arrière-plan : zone de notification, règles et notifications, rappels manqués.~~
- ~~Suites de l'audit de novembre 2026 : grandes boîtes plus rapides, opérations groupées et en tâche
  de fond, agenda et contacts allégés, recherche sur les serveurs bornée, complétion par les
  adresses à qui l'on a écrit, durcissements.~~

</details>

À venir :
1. Comptes O365 professionnels et scolaires, si le besoin apparaît (aujourd'hui : comptes
   personnels Outlook.com / O365 uniquement).
2. Mise à jour automatique, si le besoin apparaît (aujourd'hui : nouvelle version signalée, lien
   vers la page de la version).

## Limites connues

- La connexion Google utilise votre propre application OAuth ; tant qu'elle est en mode « test »
  chez Google, les jetons Gmail expirent au bout de 7 jours et un bandeau de reconnexion en un clic
  apparaît.
- Les rappels, les règles, les relances et la réponse d'absence faite par Librix Mail ne
  fonctionnent que lorsque Librix Mail tourne (fenêtre ouverte ou icône dans la zone de
  notification).
- Un clic sur une notification n'est suivi que tant que Librix Mail tourne. Une notification lue
  ailleurs n'est retirée qu'à la synchronisation suivante. Sous Linux, selon le bureau, le système
  peut signaler la fenêtre sans la passer devant les autres.
- Sous GNOME sans l'extension AppIndicator (présente par défaut sous Ubuntu), l'icône de la zone
  de notification n'apparaît pas, mais fermer la fenêtre la cache quand même : relancer Librix Mail
  la fait réapparaître, ou décocher le réglage dans Paramètres › Général.
- Les tests automatiques de l'interface couvrent la logique (agenda, liens, règles, rappels), pas
  encore l'affichage.

## Contribuer

Les signalements et les contributions sont les bienvenus. Tout texte de l'interface, nouveau ou
modifié, passe par `t()` avec ses entrées dans `src/locales/en.ts` et `src/locales/es.ts` ; les
textes produits par le backend Rust passent par `tr!` avec leurs entrées dans
`src-tauri/src/locales/`.

## Développement avec l'IA

Librix Mail est développé avec une aide importante de l'IA générative : une grande partie du code et de la documentation est écrite avec Claude (Anthropic), et les commits concernés portent la ligne `Co-Authored-By: Claude`. Le mainteneur décide de ce qui est construit, découpe le travail en petits lots, relit et teste chaque lot avant de le fusionner, et répond du résultat. Chaque modification passe par les mêmes contrôles automatiques (`make audit` : tests, Clippy, Semgrep, audit des dépendances) et les analyseurs sont soumis au fuzzing ; le [modèle de menace](docs/MODELE-MENACE.md) et les [contrôles](docs/AUDIT.md) sont publics.

## Téléchargement et signature

Les versions sont construites à partir de ce dépôt par GitHub Actions et publiées dans la page des versions (Releases), avec l'empreinte SHA-256 de chaque fichier (`SHA256SUMS`), signée par la clé GPG « Librix Mail (versions) » ([`docs/cle-versions.asc`](docs/cle-versions.asc), empreinte `3AA4 3687 38D2 5560 D38F  FA8C AECA 22C8 CA23 A542`) : `gpg --verify SHA256SUMS.asc SHA256SUMS`. Les fichiers Windows ne sont pas encore signés. Une fois la candidature à SignPath Foundation acceptée : free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/). Voir la [politique de signature](CODE_SIGNING.md).

## Remerciements

Merci à Vincent Corlaix, qui a testé la prise en charge de Proton Mail (par Proton Mail Bridge) et donné l'idée du menu de sélection de la liste des messages.

## Auteur

Librix Mail est développé par Fabrice Joffre : [joffre.me](https://joffre.me).

## Licence

Librix Mail est un logiciel libre, distribué sous licence GNU GPL version 3 ou (à votre choix)
toute version ultérieure : voir [LICENSE](LICENSE). Les licences des bibliothèques utilisées sont listées dans
[THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
