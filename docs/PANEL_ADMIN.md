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
| Demandes et attestations, Demandes à valider | Attestations et cérémonies |
| Journal d'audit | Journal des actions |
| Référentiel, workflow, mutation, TeamLeadership, scope | à reformuler en mots courants |

Règles : un bouton dit l'action (« Ajouter une paroisse »), un titre dit le contenu, un état vide dit quoi faire ensuite. Noms affichés « Prénom Nom ». Jamais « Doyenné Doyenné … ». Jamais de valeur d'enum brute.

## 2. Navigation

Une entrée n'apparaît que si le rôle y a droit (droits de `getAdminContext`, inchangés). Un compteur s'affiche s'il y a quelque chose à traiter.

| Groupe | Entrées |
| --- | --- |
| (sans titre) | Accueil |
| Au quotidien | Pré-inscriptions (compteur), Demandes à valider (compteur), Messages (diocèse seul, compteur), Activités et appel |
| Le mouvement | Membres, Doyennés et paroisses (diocèse et doyenné) ou Ma paroisse, Ma page publique (administrateurs) |
| Suivi et accès | Accès des responsables, Mots de passe oubliés (compteur), Statistiques, Journal des actions |
| Mon compte | Mon profil et ma photo, Mon mot de passe, Mes appareils et Google (tous sauf l'accès de secours) |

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
export type AdminNavCounts = { preRegistrations: number; requests: number; forgottenPasswords: number; messages: number };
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

## 8. Deuxième tour (demandes du 20 décembre)

Les points 8.1 à 8.5 complètent ou remplacent ce qui précède.

### 8.1 Le responsable dirige la section

`CHEF` et `CHEF_TERRAIN` ont pour périmètre `SECTION`. Le responsable voit tous les membres, les activités, l'appel et les pré-inscriptions de sa section. Les équipes restent un simple rangement des membres : plus aucun écran ne désigne un responsable d'équipe (`TeamLeadership` reste en base, sans écran). Dans le menu, « Mon équipe » devient « Ma section ».

La migration rattache les rôles `EQUIPE` existants à la section de leur équipe, sans doublon.

### 8.2 Effectifs

« Doyennés et paroisses » montre chaque doyenné avec son effectif. Un clic ouvre le doyenné : total, nombre par branche, puis ses paroisses avec les mêmes chiffres. Un clic ouvre la paroisse : mêmes chiffres, puis ses membres rangés par branche.

Un membre compté = personne active, appartenance active dans le lieu, comptée une fois. Branche = grade en cours. « Sans branche » est affiché s'il y en a, pour que la somme fasse toujours le total.

### 8.3 Inscrire un membre

« Inscrire un membre » remplace « Ajouter un membre » : une seule page pour l'identité, le doyenné puis la paroisse, la branche, le tuteur si la personne est mineure. La section de la paroisse est trouvée seule. Le compte militant est créé en même temps ; l'identifiant et le mot de passe provisoire sont montrés une fois. Le diocèse choisit parmi toutes les paroisses, un doyenné et une paroisse parmi les leurs. Une personne déjà enregistrée (même nom, même date de naissance) est signalée et rien n'est créé.

### 8.4 Comptes de l'encadrement

« Accès des responsables » devient « Comptes et accès » et permet de :

- créer un compte : une personne nouvelle ou déjà membre, un rôle, un lieu ;
- donner un rôle de plus à un compte existant, retirer un rôle.

Qui peut quoi : section 4 du cadrage. Personne ne se nomme soi-même. L'encadrement se connecte avec Google : si un e-mail est saisi, le lien d'invitation est produit tout de suite et montré une fois. Un mot de passe provisoire est aussi montré, utilisable tant que Google n'est pas lié et que le diocèse ne l'interdit pas. Créer, donner et retirer sont inscrits au journal ; retirer un rôle ferme les sessions du compte.

Produire un lien d'invitation demande une **connexion de moins de 15 minutes**, comme les codes de secours ; sinon rien n'est créé et l'écran propose de se reconnecter.

L'administrateur diocésain y trouve aussi les **règles de connexion** : domaines Google acceptés, rôles qui doivent les utiliser, refus du mot de passe à tout l'encadrement. Le serveur refuse un réglage qui mettrait quelqu'un dehors : son propre compte Google hors des domaines, ou le mot de passe interdit alors qu'un compte d'encadrement n'est pas encore lié à Google. Chaque changement est au journal.

### 8.5 Attestations et cérémonies

Toute demande qui ne concerne pas une activité est décidée par l'administrateur diocésain, **directement** : pas d'étape paroisse ni doyenné. Le responsable de section, l'administrateur de paroisse ou de doyenné fait la demande pour un membre de son périmètre et suit la réponse. Types : attestation de fin de formation (nouveau), de grade, de réussite, de fonction, cérémonie, nomination, demande exceptionnelle. Un champ « Précisions » est libre, obligatoire pour une cérémonie (date souhaitée, lieu, personnes concernées). Celui qui décide n'est ni le bénéficiaire ni l'auteur de la demande. Un refus porte un motif, que l'auteur lit. Les autorisations d'activité gardent leur circuit.

Menu : « Demandes à valider » devient « Attestations et cérémonies ».

### 8.6 Changement de paroisse (décisions du 22 et du 23 décembre)

- On choisit le doyenné, puis la paroisse, pour la provenance et pour la destination. Le lien d'une page paroisse (`?paroisse=`) ou doyenné (`?doyenne=`) les présélectionne.
- La paroisse de **destination** décide (son admin, l'admin de son doyenné ou le diocèse) ; le responsable de section propose seulement.
- Le **matricule est facultatif** : sans matricule, ou s'il ne correspond pas, le dossier part en arbitrage. Le diocèse **désigne lui-même la fiche** à déplacer (jamais de recherche automatique) et joint la personne au numéro de sa fiche avant de valider ; le serveur vérifie encore nom, date de naissance et adhésion dans la paroisse de provenance.
- Les **coordonnées d'une fiche existante ne sont jamais remplacées** par celles d'une demande (changement de paroisse, rattachement en arbitrage, nouvelle adhésion sur une fiche déjà connue) : elles restent sur le dossier, à confirmer par la paroisse. Seuls les champs vides sont complétés. Le **représentant légal** déjà connu d'un mineur n'est pas remplacé non plus ; sa correction passe par la fiche dans le panel.
- La paroisse de **provenance** n'a ni décision ni accès au dossier. Elle est **prévenue à la validation** (notification dans le panel, sans lien ; e-mails en V1.1) : son admin, les responsables de ses sections et l'admin de son doyenné, le diocèse à défaut. Rien n'est envoyé en cas de refus. Même avis quand l'arbitrage rattache une personne déjà membre ailleurs.
- La validation est **refusée tant que la personne garde un rôle ou un mandat** dans la paroisse quittée (paroisse, sections, équipes, activités non terminées, et doyenné s'il change). Le message nomme la paroisse quittée : son admin, celui de son doyenné ou le diocèse les retire dans « Comptes et accès », qui ferme aussi les sessions ; la destination valide ensuite.
- L'ancienne adhésion est close (`isActive: false`, `endDate`), jamais supprimée ; le journal garde `originParishId` et `closedMembershipId`.
- La personne est **retirée des activités à venir** de la paroisse quittée (`WITHDRAWN`). Les activités en cours ou terminées la gardent : l'appel et l'historique ne changent pas.

### 8.7 Contrat

```ts
// lib/admin/context.ts : en plus
canRegisterMember: boolean     // SUPER_ADMIN, ADMIN_DOYENNE, ADMIN_PAROISSE (PERSONNE + APPARTENANCE + UTILISATEUR/CREATE)
assignableRoles: string[]      // codes que l'on peut attribuer ; vide = pas de création de compte
canCreateRequest: boolean      // CHEF, ADMIN_PAROISSE, ADMIN_DOYENNE
// canManageTeamLeadership disparaît

// lib/admin/headcounts.ts
export type Headcount = { total: number; branches: { gradeId: string; code: string; name: string; count: number }[]; withoutBranch: number };
export async function getDeaneryHeadcounts(context): Promise<{ total: Headcount; deaneries: { id: string; name: string; parishCount: number; headcount: Headcount }[] }>
export async function getDeaneryDetail(context, deaneryId): Promise<{ id: string; name: string; headcount: Headcount; parishes: { id: string; name: string; city: string; headcount: Headcount }[] } | null> // null hors périmètre
export async function getParishDetail(context, parishId): Promise<{ id: string; name: string; city: string; deanery: { id: string; name: string }; headcount: Headcount } | null>
// getPeople (portal-data) accepte en plus { parishId?, branch? } ; branch = code du grade ou "SANS"
export async function getParishOptions(context): Promise<{ deaneryId: string; deaneryName: string; parishes: { id: string; name: string }[] }[]>

// app/admin/personnes/actions.ts
registerMemberAction   // role, scopeId (rôle actif), firstName, lastName, birthDate, sex, phone, email, parishId, gradeId,
                       // guardianFirstName, guardianLastName, guardianPhone, guardianEmail, guardianRelationship
export type RegisterMemberState = { status: "idle" | "error" | "success"; message?: string; fieldErrors?: Record<string, string>; created?: { personId: string; name: string; username: string; temporaryPassword: string; parishName: string }; duplicates?: { personId: string | null; name: string; place: string }[] } // personId null si hors périmètre

// app/admin/acces/actions.ts
createStaffAccountAction // role, scopeId (rôle actif), personId OU (firstName, lastName, birthDate, sex, phone, email), targetRole, targetScopeId, googleEmail
removeStaffRoleAction    // role, scopeId, userRoleId
export type StaffAccountState = { status: "idle" | "error" | "success"; message?: string; fieldErrors?: Record<string, string>; created?: { name: string; username: string; temporaryPassword?: string; invitationUrl?: string } }
// lib/admin/staff.ts
export async function getAssignablePlaces(context): Promise<Record<string, { id: string; label: string }[]>> // par rôle attribuable ; CHEF → sections nommées par leur paroisse
export async function listStaff(context, query?): Promise<{ userRoleId: string; personId: string; name: string; username: string; roleCode: string; place: string; canRemove: boolean }[]>

// app/admin/demandes/actions.ts
createRequestAction    // role, scopeId, requestTypeId, beneficiaryId, details
export type CreateRequestState = { status: "idle" | "error" | "success"; message?: string; fieldErrors?: Record<string, string> }
// portal-data : getRequestTypes() → { id, name, needsDetails }[] ; getCertificateQueue rend aussi details, decisionNote, createdBy, id du certificat délivré
```

Pages : `/admin/organisation`, `/admin/organisation/doyennes/[id]`, `/admin/organisation/paroisses/[id]`, `/admin/personnes/nouvelle`, `/admin/acces`, `/admin/acces/nouveau`, `/admin/demandes`, `/admin/demandes/nouvelle`. Mêmes zones qu'en section 7.

## 9. Page publique (décision du 25 décembre)

`/admin/page-publique` : chaque administrateur écrit la page de son lieu sur le portail. Celle d'un lieu qui dépend de lui s'ouvre depuis la fiche du doyenné ou de la paroisse (`?type=…&lieu=…`). Le droit est vérifié par `getEditablePlace` (`lib/admin/public-page.ts`) à l'affichage et à chaque envoi.

- **Informations** : présentation, rencontres, téléphone et e-mail publics, adresse (paroisse). Le nom, la ville et le doyenné restent au diocèse (section 5).
- **Équipe de responsables** : nom, fonction, portrait facultatif, ordre. Liste sans lien avec les comptes ni les fonctions enregistrées : retirer une ligne suffit à ne plus rien publier.
- **Photos** : l'équipe, et l'église ou le doyenné. Sans envoi, le portail garde ses images d'origine. Le diocèse n'a pas de photo de lieu : l'accueil garde les siennes.

Un champ vide n'apparaît pas. Chaque envoi est au journal et visible tout de suite. Une photo retirée est effacée de la base ; un navigateur qui l'a déjà lue peut la garder une heure.
