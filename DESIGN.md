# DESIGN — Portail et panel CV-AV Daloa

Ce document décrit le système visuel du **portail public** (`app/(public)/`, `components/portal/`) et du **panel d'administration** (`app/admin/`, voir la section du même nom), de l'**espace militant** et des **pages du compte** (`app/militant/`, `app/espace/`), qui partagent la même charte. Les tokens d'origine (`primary`, `surface-container-*`…) ne servent plus qu'aux maquettes de `/ecrans`.

Validé par l'utilisateur le 18 décembre 2026 : hero « L'album » suivi de la bande des activités, branches sans tranches d'âge, bento pour les doyennés et lignes pour les paroisses.

## Monde visuel : « la cour de la paroisse »

Les couleurs viennent des vraies photos du mouvement : **latérite** et **sable** de la cour, **bleu ciel** des chemises, **marine** des jupes et pantalons, **orange** du foulard avec son liseré clair et vert. La forme signature est **le foulard plié**, un triangle pointe en bas dessiné en SVG. Il donne aussi les coins asymétriques des cadres et la découpe des tuiles.

- Photo d'abord : la page ouvre sur de vraies photos de jeunes ; le texte accompagne.
- Cartes flottantes posées sur les photos, ombre douce et décalée ; jamais de cartes imbriquées.
- La couleur occupe de grandes surfaces (section marine, bande bleu ciel, tuiles pleines).
- Rien d'inventé : personnes, chiffres, événements et photos viennent du dépôt ou des données. Tout chiffre affiché est lu dans les données, jamais écrit en dur.

## Couleurs

Stratégie engagée : le sable sert de fond ; le marine, le bleu ciel et le caramel portent des régions entières ; l'orange du foulard est l'accent d'action. Tokens dans `tailwind.config.ts` (ajoutés, aucune clé existante modifiée).

| Token | Valeur | Rôle |
|---|---|---|
| `sable-50` | `#F5EADB` | Fond de page, cartes flottantes, texte clair sur marine |
| `sable-100` | `#EEDDC6` | Survol sur sable, section contact, tuile sans photo |
| `sable-200` | `#E3C8A3` | Fond de tuile portrait, emplacement d'image, puces |
| `caramel-300` | `#E2A86F` | Survol des boutons orange, branche Aîné |
| `caramel-400` | `#D08A4A` | Tuile pleine, bouton de recherche du hero |
| `caramel-500` | `#B96D32` | Réserve (grands titres seulement) |
| `laterite-700` | `#7E3718` | Pastille « historique à recouper » |
| `laterite-800` | `#5F2810` | Réserve |
| `marine-950` | `#0B1633` | Titres, texte sur orange, caramel et bleu ciel |
| `marine-900` | `#13234A` | Encre par défaut, boutons principaux, tuile titre, section des branches |
| `marine-800` | `#1A2C57` | Texte courant sur sable |
| `marine-700` | `#22386B` | Texte secondaire, texte indicatif des champs |
| `ciel-100` / `200` / `300` | `#E4EFFA` / `#CFE2F5` / `#9FC4EA` | Bleu des chemises : tuiles, puces, bande des activités, texte clair sur marine |
| `foulard-500` | `#E8672C` | Accent d'action : pastille flèche, bouton de recherche, sélection, anneau de focus |
| `feuille-600` | `#2E7A4E` | Liseré du foulard et pastille « confirmé » (jamais en texte) |
| `feuille-700` | `#174A2D` | Réserve pour un texte vert |

Couples vérifiés (WCAG) : marine-950/sable-50 15,0 · marine-800/sable-50 11,5 · marine-700/sable-100 8,6 · marine-950/foulard-500 5,4 · marine-950/caramel-400 6,3 · marine-950/ciel-300 9,8 · ciel-200/marine-900 11,6 · sable-50/marine-900 12,9 · feuille-700/ciel-300 5,6.
Interdits : texte blanc sur orange ou caramel, texte en `feuille-600`.

Les niveaux de vérification sont portés par une **pastille** colorée (`confidenceDotClass`) et un **libellé** en marine (`confidenceLabels`, dans `components/portal/ConfidenceBadge.tsx`) : la couleur n'est jamais seule à porter l'information.

## Typographie

**Décision du 18 décembre 2026 (cadrage V1) : Manrope pour l'interface et Source Serif 4 pour les titres institutionnels**, auto-hébergées par next/font. Le passage se fait au lot 2 (design system), en une seule fois pour le portail et l'espace privé.

**État actuel, transitoire** : une seule famille, **Epilogue**, en police variable, chargée une fois par le layout racine (`--font-epilogue`). Les écrans sous la classe `.portail` utilisent toutes ses graisses. Les tailles, graisses et règles ci-dessous restent la référence ; seules les familles changeront.

À trancher au lot 2 : le titre du hero et les titres de section du portail passent-ils en Source Serif 4, ou gardent-ils une sans à graisse forte (Manrope 800) pour rester dans le registre « chaleureux, photo d'abord » ?

| Rôle | Taille | Graisse | Interligne / approche |
|---|---|---|---|
| Titre du hero | `clamp(2.6rem, 5.6vw, 5.4rem)` | 800 | 0,98 / -0,035em |
| Titre de section | `clamp(2rem, 3.6vw, 3.25rem)` | 800 | 1,02 / -0,03em |
| Titre de tuile | 17 → 20 px | 800, « Doyenné » en 500 | 1,15 |
| Bande des activités | `clamp(1.25rem, 2.4vw, 2rem)` | 800 | -0,02em |
| Corps | 17 px (14–16 px dans les tuiles) | 400 | 1,6 ; 34–36rem de mesure maximale |
| Méta, puces | 14–15 px | 500–600 | chiffres en `tabular-nums` |

Règles : `text-balance` sur les titres ; **aucune étiquette ni sur-titre au-dessus d'un titre** ; pas de petites capitales espacées.

## Rayons et formes

Classes dans `app/(public)/portail.css`, rangées sous `.portail`.

| Classe | Mobile | Desktop (≥ 1024 px) | Usage |
|---|---|---|---|
| `forme-a` | `28 28 28 8` | `40 40 40 10` | Tuiles ; au survol ou au focus, le coin droit change de place |
| `forme-b` | `8 28 28 28` | `10 40 40 40` | idem |
| `forme-c` | `28 8 28 28` | `40 10 40 40` | idem |
| `forme-d` | `28 28 8 28` | `40 40 10 40` | idem |
| `cadre-foulard` | `28 28 28 96` | `40 40 40 180` | Grande photo du hero |
| cartes flottantes | `28 28 8 28`, `24 24 24 8` | idem | Carte des activités, panneau sur photo |
| boutons, puces | `999px` | | Champ de recherche : `20–22px` |

**Découpe** (`.encoche`) : le coin bas-droit d'une tuile cliquable est creusé dans la couleur de la page (62 px en mobile, 72 px en desktop, congés concaves de 22 px faits par une ombre pleine hors d'un quart de cercle). La flèche, une pastille de 50/58 px, s'y loge. Le texte d'une tuile réserve la place de la découpe (`pb-[70px]` en mobile, `pr-[84px]` en desktop).

## Ombres

- `shadow-pose` : `0 18px 40px -18px rgba(19,35,74,.45), 0 2px 6px rgba(19,35,74,.08)` pour les cartes et photos posées.
- Toujours décalées vers le bas et floues ; pas de halo coloré, pas d'ombre dure décorative.

## Composants

- **`PortalHeader`** : en-tête commun, collant, sur sable. Menu en `<details>` (fonctionne sans JavaScript). Sous 640 px, « Espace membre » passe dans le menu.
- **`LandingHero`** (« L'album ») : titre, grande photo `hero-bg` dans le cadre foulard, photo `carourssel_2` posée de biais, carte « Ce que vivent les équipes » (types d'activités lus en base), boutons « Découvrir le mouvement » et « Demander une adhésion », recherche « Trouver ma paroisse ». En mobile, la photo suit directement le titre.
- **`ActivityTicker`** : bande bleu ciel qui fait défiler lentement les types d'activités (60 s). La liste est doublée pour la boucle et la copie est `aria-hidden`. Pause au survol et au focus ; statique et repliée sur plusieurs lignes en mouvement réduit.
- **Branches** (section `#mouvement`) : Benjamin, Cadet, Aîné, Meneur, en marches de hauteur croissante. **Aucune tranche d'âge publique.**
- **`DeaneryBento`** : vue d'ensemble des doyennés, utilisée sur l'accueil et en tête de `/paroisses`.
  - Grille de 12 colonnes en desktop (rangées d'au moins 12,5rem), 2 colonnes en mobile, placée dans l'ordre du DOM (pas de `grid-flow-dense`) : l'ordre de focus suit l'ordre visuel. Le gabarit sans trou suppose la répartition actuelle (4 portraits, 3 églises, 2 aplats).
  - Une tuile titre marine avec la recherche, les tuiles des doyennés, puis la tuile « Ce que l'annuaire sait de chaque paroisse » (totaux par niveau).
  - Chaque doyenné est placé selon sa couverture (`cover.kind`) : `eglise` (photo pleine avec panneau flottant, ou texte et photo côte à côte), `portrait` (portrait en multiplication sur un fond teinté), ou sans couverture (aplat sable avec la liste des villes, ou aplat orange). Les grandes cases vont aux doyennés qui ont le plus de paroisses.
  - Filtre en direct par nom de doyenné ou ville (`matchesDirectoryQuery`). Si rien ne correspond, rien n'est estompé et la recherche est renvoyée vers la liste des paroisses.
- **Fiche doyenné** (`/doyennes/[id]`) : carte marine (« Doyenné » en 500, nom en 800, villes et niveaux de vérification lus en base, boutons « Demander une adhésion » et « Filtrer l'annuaire sur ce doyenné ») à côté de la couverture `getDeaneryCover` : portrait du patron en multiplication sur caramel, ou photo d'église, ou aplat sable avec le foulard. Les paroisses en tuiles `forme-*` avec découpe : photo de l'église si elle existe, sinon tuile pleine (bleu ciel, sable ou caramel) au nom de la paroisse en grand, sans emplacement photo vide.
- **Fiche paroisse** (`/paroisses/[id]`) : titre, ville et doyenné, niveau de vérification, boutons « Rejoindre une équipe » et « Poser une question » ; photo de l'église dans le `cadre-foulard`, sinon aplat caramel avec la ville. Puis sections et équipes en lignes (responsables nommés, initiales tant qu'aucun portrait autorisé n'est publié : `getLeaderPortrait`), activités publiées, source, et bande bleu ciel d'appel à l'adhésion. Aucun emplacement photo vide : rien n'est demandé au serveur sans fichier connu.
- **Formulaires** (pré-inscription, contact) : mode « Operate », sobres. Classes communes dans `components/portal/form-styles.ts` : champs de 48 px à 16 px, bord de 2 px, fond sable, bord latérite en erreur avec message lié (`aria-describedby`). Récapitulatif des erreurs en `role="alert"` au-dessus du bouton, avec un lien vers chaque champ. Bouton marine avec pastille orange ; pendant l'envoi, la flèche devient un indicateur qui tourne (immobile en mouvement réduit). Succès de la pré-inscription sur carte marine avec la référence à conserver.
- **Liste des paroisses** (`/paroisses#liste`) : lignes groupées par doyenné, séparateurs, nom, ville, niveau de vérification et flèche ; filtrée côté serveur par `q` et `doyenneId`.

## Mouvement

Courbe unique : `--ease-out: cubic-bezier(.16, 1, .3, 1)`.

| Moment | Effet | Durée |
|---|---|---|
| Hero, arrivée | La photo se découvre du bas (`clip-path`), les cartes se posent | 1,1 s ; cartes décalées de 0,45 et 0,65 s |
| Photo inclinée, survol | Elle se redresse et grossit légèrement | 0,5 s |
| Bande des activités | Défilement linéaire, pause au survol et au focus | 60 s |
| Bento, apparition | Les tuiles sous la ligne de flottaison se dévoilent du bas quand elles deviennent visibles (`IntersectionObserver`), en cascade par groupes de 4 | 0,7–0,9 s, décalage de 70 ms |
| Bento, survol ou focus | Le coin droit tourne, la photo zoome à 1,06, la flèche se redresse et passe à l'orange | 0,6 s / 1,1 s / 0,5 s |
| Bento, recherche | Les doyennés qui ne correspondent pas s'estompent (opacité 0,28, noir et blanc, 0,98) | 0,35 s |

`prefers-reduced-motion: reduce` : aucune animation d'entrée ni de survol, bande statique. L'état caché des tuiles n'est posé que par JavaScript, après le rendu, et seulement pour les tuiles situées sous la ligne de flottaison : sans JavaScript, tout est visible et rien ne clignote à l'hydratation.

### Attente

- Le cadre reste, seul le contenu attend : en-tête du portail, en-tête et menu du panel (`AdminFrame`, repris par `AdminLoading`) ne disparaissent jamais entre deux pages.
- `components/Skeleton.tsx` : des blocs `Bone` à la taille et à la forme de ce qu'ils remplacent, une silhouette par famille de page (accueil, liste, fiche, statistiques, compte, annuaire, lieu). Fondu après 120 ms pour ne pas clignoter, reflet de 1,6 s, immobile si `prefers-reduced-motion`.
- Une fine barre orange en haut (`NavigationProgress`) couvre les pages sans silhouette et les filtres.

## Navigateur et accessibilité

- Sélection de texte en `foulard-500` sur `marine-950` ; anneau de focus orange de 3 px, décalé de 3 px.
- Cibles tactiles ≥ 44 px ; champs de recherche à 16 px (pas de zoom iOS).
- Photos via `next/image`, avec des textes alternatifs qui décrivent ce qui est visible, sans inventer d'événement.
- Pas de débordement horizontal à 360 px (contrôlé par capture).

## Panel d'administration

Même charte que l'accueil, en mode « Operate » : on vient y décider, chercher, inscrire et faire l'appel. La marque tient aux couleurs, à l'Epilogue, aux coins `forme-*` et à la pastille orange ; pas de photo, pas d'animation d'entrée.

- **Coquille** : `<ScopedAdminShell context={context}>`, sous la classe `.portail`. En-tête sur sable avec la recherche (`/admin/recherche`), le lieu et le compte (changement de rôle compris) ; navigation sur une carte marine, groupée par besoin, avec des compteurs. Au téléphone, menu en `<details>` : il marche sans JavaScript. La coquille porte le `<main>` : une page n'en ajoute pas.
- **Briques** (`components/admin/AdminUi.tsx`) : `PageHeader`, `Panel`, `rowListClass` et `rowClass`, `Fact`, `EmptyState`, `Notice`, `Disclosure`, `Pagination`, `ScopeInputs`. États en `StatusBadge`, icônes dessinées en `AdminIcon`, dates et libellés d'état dans `components/admin/format.ts`.
- **Surfaces** : panneaux blancs à 70 % sur sable avec `shadow-pose`. Pas de carte dans une carte : à l'intérieur d'un panneau, des lignes et des séparateurs.
- **Boutons** (`components/portal/form-styles.ts`) : une seule action principale par page (`primaryButtonClass`, pastille orange), puis `toolButtonClass` (marine), `secondaryButtonClass` (contour), `dangerButtonClass` (latérite). 44 px au minimum.
- **Listes** : tableau à partir de 1024 px quand on compare des colonnes, lignes empilées en dessous. Jamais de défilement horizontal.
- **Formulaires** : `keepValues(action)` en `onSubmit` garde la saisie quand le serveur renvoie une erreur. L'erreur est sous son champ, elle dit quoi corriger.
- **Liens** : toujours `adminHref(assignment, chemin, paramètres)`, qui garde le rôle et le lieu en cours.

### Vocabulaire

| On écrit | On n'écrit pas |
|---|---|
| Responsable | Chef, responsable d'équipe |
| Membre | Personne du registre, militant enregistré |
| Fonction | Mandat |
| Section, équipe | Appartenance, rattachement, périmètre |
| Transfert | Mutation |
| Doublon possible | Arbitrage |
| Liste des participants, arrêter la liste | Roster, geler |
| Appel, feuille d'appel | Émargement |
| Journal des actions | Audit |
| Ma section | Mon équipe (la section est le lieu du responsable) |
| Comptes et accès | Accès des responsables |
| Attestations et cérémonies | Demandes à valider (titre de page) |
| Branche | Grade, dans les effectifs et les listes |

Noms en « Prénom Nom ». Le mot « Doyenné » n'est écrit qu'une fois (`deaneryLabel`). Aucun code technique, identifiant interne ou nom d'état brut à l'écran.
