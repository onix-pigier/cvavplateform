# Product

<!-- impeccable:product-schema 1 -->

<!-- Rédigé sans entretien direct : les faits viennent du dépôt et des décisions de l'utilisateur transmises par la session principale (refonte du portail public, décembre 2026). Les points marqués « à confirmer » sont des déductions. -->

## Platform

web

## Users

- **Familles et jeunes du diocèse de Daloa** (Côte d'Ivoire), qui découvrent le mouvement ou cherchent l'équipe de leur paroisse. Ils consultent surtout sur téléphone, souvent avec une connexion mobile limitée (à confirmer : part réelle du mobile).
- **Responsables du mouvement** (chefs, bureaux de paroisse, doyenné, diocèse), qui passent par le portail public pour rejoindre leur espace membre et orienter les familles.
- **Curieux et partenaires** (paroisses, prêtres, partenaires), qui veulent comprendre ce qu'est le CV-AV et qui le porte localement.

## Product Purpose

CV-AV Platform est la plateforme du mouvement catholique de jeunes **Cœurs Vaillants – Âmes Vaillantes (CV-AV)** du **diocèse de Daloa**. Elle a deux faces :

- un **portail public** : faire connaître le mouvement, présenter son organisation sur le territoire (doyennés, paroisses), recevoir les demandes d'adhésion (pré-inscription) et les messages (contact) ;
- un **espace privé** par rôle : registre des membres, activités, présences, cotisations, demandes, attestations.

Objectif n°1 du portail public, décidé par l'utilisateur : **faire connaître le mouvement**. L'adhésion et l'annuaire viennent ensuite.

## Positioning

C'est le seul portail qui rattache le mouvement CV-AV à son territoire réel : les 9 doyennés et les paroisses du diocèse de Daloa, chacune avec son niveau de vérification (confirmé 2026, document officiel historique, historique à recouper, à documenter). Le portail montre ce que le mouvement fait vraiment, avec ses propres photos, et dit honnêtement ce qui reste à documenter.

## Operating Context

- Parcours d'adhésion : la **pré-inscription** (`/pre-inscription`) n'active pas de compte ; un responsable de la paroisse demandée vérifie le dossier, et le compte n'est créé qu'après approbation.
- Contact public (`#contact`) : nom, e-mail, téléphone facultatif, motif (Rejoindre le mouvement, Informations sur les activités, Partenariat, Autre demande), message, consentement.
- Annuaire : `/paroisses` (recherche et filtre par doyenné), fiches `/doyennes/[id]` et `/paroisses/[id]`.
- Espace membre : `/login`.
- Lettre d'information dans le pied de page, réseaux sociaux, gestion des cookies, pages légales (confidentialité, CGU).

## Capabilities and Constraints

- Stack : Next.js 16 (App Router), React, Tailwind, Prisma / PostgreSQL. Les tokens Tailwind existants (`primary`, `surface-container-*`, `on-surface-variant`…) sont utilisés par tout l'espace privé : on ne les renomme pas au fil de l'eau. Leur remplacement par des tokens OKLCH (Tailwind v4) est prévu en une seule fois au lot 2 du cadrage (`docs/CADRAGE_V1.md`).
- Organisation : diocèse → doyenné → paroisse → section → équipe. Données publiques issues du référentiel, avec un niveau de confiance par paroisse.
- **Grades militants** (repères d'âge par défaut, reconfigurables ; privé, jamais affiché sur le portail public) : Benjamin (5–8 ans), Cadet (9–11 ans), Aîné (12–15 ans), Meneur (dès 15 ans, choisi par ses pairs). Les grades sont distincts des fonctions de chef ; un grade ne donne pas d'accès d'administration.
- **Types d'activités** du référentiel : Réunion, Camp, Formation, Retraite, Sortie, Action sociale, Compétition, Animation, Pèlerinage, Cérémonie.
- Les doyennés portent le nom de figures de l'Église locale (Mgr Alphonse Kirmann, Louis Blé, Père Jean Meynier, Père Paul Pageaud, Père Alfred Dufour, Mgr Pierre-Marie Coty, Jean-Paul Benoît, Mgr Maurice Konan Kouassi, Mgr Pierre Rouanet).
- Pas de nouvelle dépendance sans justification.

## Brand Commitments

- Nom : « Cœurs Vaillants – Âmes Vaillantes », abrégé **CV-AV**, « CV-AV Daloa » pour le portail.
- Logo officiel : `public/assets/public/logo.png` (sceau bleu « Diocèse de Daloa », croix, CV ♥ AV, deux biches).
- Phrase d'accueil actuelle : « Grandir, servir et avancer ensemble. »
- Ton : chaleureux, simple, en français, sans jargon technique ni valeur brute d'énumération à l'écran.
- Direction voulue par l'utilisateur pour la refonte : **chaleureuse, photo d'abord**, vraies photos de jeunes, cartes flottantes aux coins arrondis ; annuaire très moderne en **bento** avec coins asymétriques, découpes et animations.

## Evidence on Hand

- Photos d'activités : `public/assets/public/landing/hero-bg.jpeg` (groupe en uniforme devant une grotte mariale, avec un prêtre), `carourssel_1.jpeg` (jeunes en extérieur), `carourssel_2.jpeg` (enfants en uniforme, gestuelle de chant), `carourssel_3.jpeg` (jeunes en séance de travail, portrait).
- Photos de 18 églises paroissiales : `public/assets/public/paroisse/` (18 sur 18 rattachées à leur paroisse dans `lib/portal/public-photos.ts`).
- Portraits des 4 patrons de doyennés : `public/assets/public/doyenne/` (Kirmann, Konan Kouassi, Rouanet, Coty).
- Carte du diocèse : `public/assets/cartediocese.png`.
- **Absences à ne jamais combler par invention** : aucun témoignage (refusé par l'utilisateur), aucun effectif de membres, aucune date d'événement à venir, aucune légende datée des photos, aucun nom de responsable hors référentiel, aucune photo de personne générée.

## Product Principles

1. **Montrer le mouvement en action** : des jeunes réels, des activités réelles ; le texte accompagne l'image.
2. **Vérité avant remplissage** : un chiffre ou un nom absent reste absent ; une donnée non vérifiée l'affiche clairement.
3. **Le territoire comme porte d'entrée** : chacun doit pouvoir trouver sa paroisse en quelques gestes.
4. **Respect des mineurs et des données personnelles** : aucune donnée privée publiée, pas de portrait sans autorisation.
5. **Téléphone d'abord** : tout se lit et se fait à 360 px.

## Accessibility & Inclusion

- Lisible à 320–360 px, cibles tactiles d'au moins 44 px, contrastes WCAG AA.
- `prefers-reduced-motion` respecté pour toute animation.
- Français partout, phrases courtes ; public familial pas toujours à l'aise avec le numérique.
