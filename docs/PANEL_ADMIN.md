# Panel d'administration : refonte

Plan commun des agents pour la refonte demandée le 20 décembre 2026. Le panel sert à **gérer le CV-AV** : chaque écran répond à « qu'est-ce que j'ai à faire, et où est-ce que je trouve cette personne, cette paroisse, cette activité ? ». Le périmètre V1 reste celui de `CADRAGE_V1.md`.

## 1. Vocabulaire

Au CV-AV on dit **responsable**. Le mot « chef » et l'expression « responsable d'équipe » ne sont jamais affichés. Les codes techniques (`CHEF`, `CHEF_TERRAIN`, `TeamLeadership`, `RESPONSABILITE_EQUIPE`) ne changent pas.

| À l'écran aujourd'hui | À écrire |
| --- | --- |
| Chef, Chef d'équipe, Responsable d'équipe, Responsable de section (rôle) | Responsable |
| Chef principal / Assistant | Responsable / Assistant |
| Désigner un responsable d'équipe | Désigner un responsable |
| Votre périmètre réel, Accès limité à votre périmètre actif | le nom du lieu : « Diocèse de Daloa », « Doyenné … », « Paroisse … » |
| Registre des personnes, Ancrage au registre | Membres |
| Accès applicatif | Compte de connexion |
| Appartenance | Paroisse et équipe |
| Mandat | Fonction |
| Roster, Geler le roster, Inscriptions nominatives | Liste des participants, Arrêter la liste, Participants |
| Feuille d'émargement | Feuille d'appel |
| Demandes d'accès | Mots de passe oubliés |
| Demandes et attestations | Demandes à valider |
| Journal d'audit | Journal des actions |
| Référentiel, workflow, mutation, TeamLeadership, scope | à reformuler en mots courants |

Règles : un bouton dit l'action (« Ajouter une paroisse »), un titre dit le contenu, un état vide dit quoi faire ensuite. Noms affichés « Prénom Nom ». Jamais « Doyenné Doyenné … ». Jamais de valeur d'enum brute.

## 2. Navigation

Une entrée n'apparaît que si le rôle y a droit (droits de `getAdminContext`, inchangés). Un compteur s'affiche s'il y a quelque chose à traiter.

| Groupe | Entrées |
| --- | --- |
| (sans titre) | Accueil |
| Au quotidien | Pré-inscriptions (compteur), Demandes à valider (compteur), Activités et appel |
| Le mouvement | Membres, Doyennés et paroisses (diocèse et doyenné) ou Ma paroisse |
| Suivi et accès | Accès des responsables, Mots de passe oubliés (compteur), Statistiques, Journal des actions |

- Responsable : Accueil, Activités et appel, Mes membres, Pré-inscriptions.
- Accès de secours : Activités et appel seulement ; pas de recherche.
- « Propositions de grade » (V1.3) quitte le menu. Tant qu'il en reste en attente, l'accueil y conduit.
- Un compte qui a plusieurs rôles peut changer de rôle depuis l'en-tête.

## 3. Accueil

Dans l'ordre : ce qui attend une décision, les prochaines activités (avec « Faire l'appel »), deux ou trois actions courantes, puis quelques chiffres cliquables. La liste complète des paroisses et les graphiques n'y sont pas : ils ont leur page.

## 4. Recherche

Un champ dans l'en-tête, sur toutes les pages, envoie en GET vers `/admin/recherche?q=` (fonctionne sans JavaScript). Les résultats sont groupés : membres, paroisses, doyennés, activités. Chacun ne trouve que ce que son rôle lui permet déjà de lire.

## 5. Doyennés et paroisses

L'administrateur diocésain, et lui seul, peut :

- ajouter un doyenné, corriger son nom ;
- ajouter une paroisse dans un doyenné (ville existante ou nouvelle), corriger son nom, sa ville, son adresse ;
- rattacher une paroisse existante à un autre doyenné (cas d'un doyenné créé par découpage).

**Une paroisse enregistrée a toujours sa section CV-AV** (règle donnée par l'utilisateur le 20 décembre) : « Section CV-AV » est créée en même temps que la paroisse. Aucun écran ne doit donc présenter une paroisse sans section comme un cas normal.

Deux doyennés, ou deux paroisses d'une même ville, ne peuvent pas porter le même nom (comparaison sans accents ni casse). Chaque changement est inscrit dans le journal et visible sur l'annuaire public. Pas de suppression ni de désactivation dans cette version.

## 6. Charte

Celle du portail (`DESIGN.md`) en mode « outil » : fond sable, encre marine, accent foulard, coins asymétriques `forme-*` sur les blocs principaux, ombre `shadow-pose`, boutons et champs de `components/portal/form-styles.ts`, même famille de caractères et mêmes graisses. Pas de petites capitales espacées, pas d'étiquette au-dessus d'un titre, pas de cartes imbriquées, pas de photo décorative dans les écrans de travail. Animations limitées au retour d'état.

Utilisable au téléphone : 360 px sans débordement, cibles de 44 px, tableaux remplacés par des lignes empilées sous 1024 px.

## 7. Contrat entre les agents

Côté serveur (`dev-fullstack`, `data-prisma`) :

```ts
// lib/admin/context.ts : getAdminContext() renvoie aussi
canManageOrganisation: boolean   // SUPER_ADMIN au diocèse + ORGANISATION/CREATE et UPDATE
assignments: { roleCode: string; roleLabel: string; scopeId: string | null; scopeName: string }[] // changer de rôle

// lib/admin/nav-counts.ts
export type AdminNavCounts = { preRegistrations: number; requests: number; forgottenPasswords: number };
export async function getAdminNavCounts(context: AdminContext): Promise<AdminNavCounts>

// lib/admin/search.ts
export type AdminSearchHit = { id: string; title: string; detail: string };
export type AdminSearchResults = { people: AdminSearchHit[]; parishes: AdminSearchHit[]; deaneries: AdminSearchHit[]; activities: AdminSearchHit[] };
export async function searchAdmin(context: AdminContext, query: string): Promise<AdminSearchResults> // 10 par groupe, vide sous 2 caractères

// app/admin/organisation/actions.ts ("use server", pour useActionState)
export type OrganisationFormState = { status: "idle" | "error" | "success"; message?: string; fieldErrors?: Record<string, string> };
createDeaneryAction   // name
updateDeaneryAction   // id, name
createParishAction    // name, doyenneId, villeId OU villeName (+ region facultative), address facultative
updateParishAction    // id + mêmes champs
```

Côté interface (`designer-frontend`) : `<ScopedAdminShell context={context}>` remplace la quinzaine de propriétés répétées sur chaque page.

| Zone | Agent |
| --- | --- |
| `modules/**`, `prisma/**`, `lib/admin/*` sauf `nav.ts`, `app/admin/**/actions.ts`, `tests/unit`, `tests/functional` | serveur |
| `app/admin/**/page.tsx` et `loading.tsx`, `components/**`, `lib/admin/nav.ts`, pages de `app/(public)` et `app/espace` (vocabulaire seulement), `DESIGN.md` | interface |
| `tests/e2e/**` | `qa-testeur`, après les deux autres |
