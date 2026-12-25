# Cadrage V1 — CV-AV Platform

Référence unique pour le périmètre, les décisions et l'ordre de travail. En cas de conflit avec un autre document du dépôt, ce cadrage l'emporte : signaler le conflit, ne pas le trancher seul.

Mis à jour le 25 décembre 2026. Document de travail complet (avec justifications) : artefact « CVAV Platform — Cadrage MVP, refonte frontend et sécurité ».

## 1. Objectif

Ouvrir un **pilote** sur 1 doyenné et 2 à 3 paroisses, avec 4 parcours complets, testés de bout en bout, sur un socle d'accès sécurisé. Mieux vaut décaler le pilote que couper dans la sécurité.

## 2. Périmètre

| Fonction | Version |
| --- | --- |
| P0 Annuaire public (accueil, doyennés, paroisses, recherche) | V1 |
| P1 Accès : nomination, invitation, connexion Google, accès de secours des chefs | V1, préalable à tout le reste |
| P2 Pré-inscription → doublons → décision → compte militant → première connexion | V1, **priorité métier n° 1** |
| P3 Activité → roster → appel mobile → clôture → audit | V1, **priorité métier n° 1** |
| Espace militant, tableaux de bord par rôle | V1, première coupe si le planning glisse |
| Demandes d'attestation (décision du diocèse, PDF, numéro + QR, vérification) | V1, avancé le 20 décembre ; la révocation reste en V1.1 |
| Demandes de cérémonie (demande et décision du diocèse) | V1, avancé le 20 décembre ; sessions, candidats et avis spirituel restent en V1.1 |
| Récupération d'accès autonome des militants, notifications e-mail, lettre d'information (avec double confirmation et désabonnement) | V1.1 |
| Photo de compte, page publique et photos de chaque lieu, exports CSV | V1, avancé le 25 décembre |
| Cotisations et paiements, albums de photos, documents | V1.2 |
| Propositions de grade, statistiques par doyenné, ouverture aux 9 doyennés | V1.3 |
| NFC, fiche sanitaire, pèlerinage, SMS | Extensions, sous conditions |

Règle, sauf les demandes ci-dessus : aucun travail V1.1 avant que les critères de sortie V1 soient tous cochés. Les modèles V1.1 restent en base ; leurs routes et écrans sont désactivés en V1 (« bientôt disponible »).

## 3. Décisions validées

| Date | Décision |
| --- | --- |
| 17 déc. | Accès de secours pour les chefs sans Google : individuel, permissions limitées, traçabilité complète |
| 17 déc. | Illustrations au trait fin monochrome, aplats sobres, jamais de cartoon |
| 17 déc. | Photos réelles seulement si disponibles et autorisées ; consentement des responsables légaux pour tout mineur identifiable ; visuel de remplacement partout ; aucune ressource supposée disponible |
| 18 déc. | Restriction de domaine Google configurable par l'administration, par rôle ; les chefs sans adresse institutionnelle ne sont pas exclus |
| 18 déc. | Hébergement géré par Césario, hors du flux de travail des agents ; le code reste portable (variables d'environnement) |
| 18 déc. | Typographie : **Manrope** (interface), **Source Serif 4** (titres institutionnels), au lot 2 |
| 18 déc. | Portail public : direction « chaleureuse, photo d'abord » décrite dans `DESIGN.md` (hero « L'album », bento des doyennés) |
| 20 déc. | Refonte du panel d'administration avancée avant la fin du lot 1, à la charte du portail, avec recherche et gestion des doyennés et paroisses : voir `PANEL_ADMIN.md` |
| 20 déc. | Vocabulaire affiché : « responsable », jamais « chef » ni « responsable d'équipe » ; les codes techniques ne changent pas |
| 20 déc. | Une paroisse enregistrée dans le logiciel a toujours sa section CV-AV : elles sont créées ensemble |
| 20 déc. | Le **responsable** dirige le CV-AV de toute sa section, pas une équipe : le rôle `CHEF` passe au niveau `SECTION` |
| 20 déc. | L'administrateur diocésain crée tous les comptes, aumôniers compris, et inscrit un membre dans la paroisse de son choix. Le compte d'un autre administrateur diocésain reste hors du logiciel |
| 20 déc. | Attestations et cérémonies avancées en V1 : la section, la paroisse ou le doyenné demande, l'administrateur diocésain décide seul |
| 20 déc. | Effectifs par doyenné, par paroisse et par branche (Benjamin, Cadet, Aîné, Meneur), avec le total |
| 25 déc. | Lettre d'information retirée de la V1 : rien n'est envoyé et aucun désabonnement n'existe. La table reste en base |
| 25 déc. | Écran « Messages » de l'administrateur diocésain (formulaire de contact), avec notifications push et son, ajoutés à la V1. Les notifications par e-mail restent en V1.1 |
| 25 déc. | Remplacer un mot de passe oublié exige d'être au-dessus de **tous** les rôles du compte : la paroisse s'occupe des militants et responsables de sa seule paroisse, le diocèse de tous les autres |
| 25 déc. | **Photo de compte**, facultative et jamais publiée : un adulte ajoute la sienne ; avant 18 ans, seule la paroisse l'ajoute, avec l'accord écrit d'un parent ou du responsable légal. Chacun peut retirer la sienne |
| 25 déc. | Chacun change son mot de passe : l'ancien est exigé, ses autres appareils sont déconnectés. Sans objet pour un compte d'encadrement passé à Google |
| 25 déc. | Exports CSV (membres, activités, appel, statistiques) avancés en V1, avec les mêmes droits que les écrans, sans coordonnées ni date de naissance, notés au journal |
| 25 déc. | **Page publique** : chaque paroisse, chaque doyenné et le diocèse écrivent la leur (présentation, rencontres, contact, photos, équipe de responsables). Le doyenné et le diocèse peuvent aussi écrire celles des lieux qui dépendent d'eux. Publication directe, sans relecture ; seulement des adultes d'accord, accord confirmé à chaque publication |
| 25 déc. | Pilote sur une seule instance ; compteurs de limite dans PostgreSQL avant tout passage à plusieurs, jamais Redis |
| 18 déc. | Stabiliser l'existant avant toute nouvelle fonctionnalité ; aucun reset ni réécriture d'architecture |

## 4. Accès et sécurité (lot 1)

- **Brique** : client OAuth Google maison `lib/google-auth/oauth.ts` (code d'autorisation, PKCE S256, `state`, `nonce`, sans dépendance ; Arctic, retenu d'abord, est abandonné depuis juillet 2026) + jose (vérification de l'ID token : JWKS, `iss`, `aud`, `exp`, `nonce`, `email_verified`). Pas d'Auth.js ni de Better Auth.
- **Politique** : SUPER_ADMIN, ADMIN_*, AUMONIER_* → Google uniquement. CHEF → Google, sinon accès de secours. MILITANT → identifiant + mot de passe (inchangé).
- **Liaison sur invitation** : `AccountInvitation` (jeton 32 octets haché, 72 h, usage unique) → connexion Google → `AuthIdentity(provider, subject, accountId)`. Correspondance ensuite sur `sub`, jamais sur l'e-mail. `sub` inconnu → refus générique, aucune création de compte.
- **Restriction de domaine** : `DioceseSettings.allowedGoogleDomains`, vide par défaut, applicable par rôle ; modification audité et sous re-authentification.
- **Sessions** : table `Session` à identifiant opaque (seul le haché est stocké), cookie `__Host-cvav_session`, expiration glissante (12 h encadrement, 7 j militants), révocation au changement de rôle, suspension ou fin de mandat ; « Mes appareils » et « Déconnecter partout ».
- **Accès de secours des chefs** : code nominatif haché, délivré par l'admin de paroisse du chef (re-authentification < 15 min, motif obligatoire), valable 30 j au plus, sessions de 4 h ; rôle réduit `CHEF_TERRAIN` (activités de sa section, appel, clôture ; rien d'autre) ; audit de chaque délivrance, connexion et action ; révoqué à la première liaison Google.
- **Qui nomme qui** : SUPER_ADMIN → tous les rôles sauf le sien (décision du 20 décembre) ; ADMIN_DOYENNE → ADMIN_PAROISSE, AUMONIER_PAROISSE (son doyenné) ; ADMIN_PAROISSE → CHEF (sa paroisse). Jamais soi-même, jamais un niveau égal ou supérieur.
- **Transversal** : `proxy.ts` (redirection optimiste seulement) ; couche `server-only` `requireSession()` + `authorize()` dans chaque server action et route ; CSP à nonce ; limitation de débit partagée avant tout multi-instance ; Turnstile sur pré-inscription et contact ; audit obligatoire des événements d'accès.

## 5. Lots et état au 25 décembre 2026

| Lot | Contenu | État |
| --- | --- | --- |
| 0. Stabilisation | Commits propres, sauvegarde, `main` compilable, cadrage dans le dépôt, CI | Terminé ; la CI vérifie aussi le build de production |
| 1. Accès et sécurité | Section 4 | Presque terminé : sessions en base, connexion Google sur invitation, accès de secours, nomination et retrait d'un rôle, re-authentification avant d'inviter, réglages Google, CSP et Turnstile en place (clés d'essai). Restent les vraies clés Cloudflare du diocèse et l'essai avec de vrais comptes Google |
| 2. Design system | Tailwind v4 + tokens OKLCH, Manrope + Source Serif 4, `components/ui`, connexion, coquille admin, sortie de Stitch | Tous les écrans sont à la charte, espace militant et pages légales compris ; restent les polices et la sortie de Stitch |
| 3. Parcours métier | P2 et P3 complets, espace militant, tableaux de bord | P2 et P3 en place avec e2e ; idempotence et brouillon hors ligne de l'appel à faire |
| 4. Recette et pilote | Comptes du pilote, pages légales relues, formation des chefs, sauvegarde restaurée | Commencé : sauvegarde quotidienne et restauration vérifiée |

Ordre : lot 0 terminé → lot 1 complet → lot 2 → lot 3 → lot 4. Pas de nouvel écran avant la fin du lot 1, sauf la refonte du panel d'administration (décision du 20 décembre).

## 6. Critères de sortie V1

- [ ] Les 4 parcours passent en Playwright sur une base PostgreSQL vierge (migrations + seed), en CI
- [ ] Aucune route admin ni server action ne répond sans session valide et scope vérifié
- [ ] Tous les comptes d'encadrement se connectent par Google ; aucun mot de passe d'admin actif
- [ ] Un changement de rôle ou une suspension coupe les sessions concernées en moins d'une minute
- [ ] Un accès de secours de chef ne permet que l'appel de sa section, expire seul et apparaît en entier dans l'audit
- [ ] LCP < 2,5 s en 4G simulée sur l'accueil et la feuille d'appel ; JS initial < 170 kB sur l'espace responsable. Mesuré le 25 décembre (Lighthouse mobile, médiane de 5) : accueil 2,42 s, annuaire 2,13 s, doyenné 2,23 s ; reste la feuille d'appel
- [ ] WCAG AA vérifié sur les écrans V1
- [x] Sauvegarde quotidienne et une restauration testée et documentée (25 décembre, chaque jour sur le poste du pilote ; copie hors de la machine à ajouter)

## 7. Interdits permanents

`git reset`, `git clean`, `git checkout --`, `git stash drop`, `push --force`, `rebase` sur une branche partagée, `prisma migrate reset`, `prisma db push`, seed sur une base contenant des données, lecture ou affichage de `.env`, commit ou push signé au nom de Claude. Une partie est bloquée techniquement par `.claude/settings.json`.
