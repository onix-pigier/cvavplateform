# Connexion Google

Référence : `docs/CADRAGE_V1.md`, section 4.

## Configuration (une fois)
1. Google Cloud Console → « API et services » → « Identifiants » → « Créer des identifiants » → « ID client OAuth » → type **Application Web**.
2. URI de redirection autorisée : `<SITE_URL>/auth/google/callback` (ex. `http://localhost:3000/auth/google/callback` en local, l'URL HTTPS de production ensuite).
3. Écran de consentement : application externe, champs d'application `openid`, `email`, `profile` uniquement.
4. Dans `.env` : `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` et `SITE_URL`. Sans ces variables, le bouton renvoie un message « connexion Google non configurée » et le mot de passe reste disponible.

## Parcours
- **Premier administrateur et responsables existants** : connexion habituelle, puis « Mes appareils et Google » → « Lier mon compte Google ».
- **Nouveau responsable** : `/admin/acces` → saisir son adresse Google → transmettre le lien (72 h, usage unique). L'adresse choisie chez Google doit être exactement celle de l'invitation.
- **Connexion** : « Continuer avec Google ». La correspondance se fait sur l'identifiant Google (`sub`), jamais sur l'e-mail. Un compte Google inconnu est refusé : aucun compte n'est créé.

## Règles
- Qui invite qui : SUPER_ADMIN → ADMIN_DOYENNE, AUMONIER_DIOCESE, AUMONIER_DOYENNE ; ADMIN_DOYENNE → ADMIN_PAROISSE, AUMONIER_PAROISSE (son doyenné) ; ADMIN_PAROISSE → CHEF (sa paroisse).
- Dès qu'un compte d'encadrement ou de chef est lié à Google, son mot de passe est refusé. `staffPasswordLoginDisabled` ne vise jamais les chefs : un chef sans Google garde son mot de passe ou son accès de secours.
- `diocese_settings.staffPasswordLoginDisabled = true` refuse le mot de passe à tout l'encadrement : à activer quand tous les responsables sont liés (critère de sortie V1).
- `diocese_settings.allowedGoogleDomains` + `googleDomainRoles` : restriction de domaine par rôle ; les chefs n'y sont jamais soumis.
- Journal d'audit : `GOOGLE_LINKED_BY_OWNER`, `GOOGLE_LINKED_BY_INVITATION`, `INVITATION_CREATED`, `INVITATION_REVOKED`, `LOGIN_SUCCEEDED` (méthode `GOOGLE`).

## Accès de secours des chefs sans Google
- **Délivrance** : l'administrateur paroissial, depuis « Accès des responsables », section « Accès de secours des chefs ». Motif obligatoire (10 à 300 caractères), durée de 1 à 30 jours (7 par défaut), connexion de moins de 15 minutes exigée. Le code (12 caractères, `ABCD-EFGH-JKMN`) n'est affiché qu'une fois ; seule son empreinte est stockée. Un nouveau code remplace le précédent.
- **Connexion** : `/acces-secours` (lien sur la page de connexion), numéro de membre + code. 5 essais par heure et par identifiant, 20 par adresse IP. Message d'erreur unique.
- **Session** : méthode `RECOVERY`, 4 h fixes sans prolongation, jamais au-delà de la fin du code. Rôle réduit `CHEF_TERRAIN` sur les équipes du chef : lecture des activités et appel (pointage, clôture). Pas de création d'activité, pas de gel du roster, aucun autre écran : `proxy.ts` renvoie tout le reste vers `/admin/activites` (403 pour les API).
- **Révocation** : par l'administrateur (bouton « Révoquer le code »), au remplacement, à la liaison Google, ou si le compte n'est plus chef. Chaque révocation ferme aussi les sessions de secours ouvertes.
- **Audit** : `RECOVERY_ACCESS_ISSUED`, `RECOVERY_ACCESS_REVOKED`, `RECOVERY_LOGIN_FAILED`, `LOGIN_SUCCEEDED` (méthode `RECOVERY`), et chaque contrôle d'accès fait en secours (`via: RECOVERY`).

## Tests
- `tests/e2e/connexion-google.spec.ts` joue le parcours entier : compte Google inconnu, liaison depuis « Mes appareils », mot de passe refusé ensuite, invitation avec le mauvais puis le bon compte, lien à usage unique. Google y est remplacé par `tests/support/fake-google.mjs` ; tout le code de l'application est le vrai.
- Le vrai Google se vérifie à la main, avec un compte réel. Bascule du pilote : liste à cocher dans `docs/DEPLOIEMENT_SECURITE.md`.
