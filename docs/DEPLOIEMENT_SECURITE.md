# Déploiement : IP client et limites de débit

Ces règles conditionnent la limite de débit (connexion, pré-inscription, accès
oublié, contact) et l'IP inscrite au journal d'audit.

## Reverse proxy obligatoire
- L'application n'est jamais exposée directement : un reverse proxy (nginx,
  Caddy, load balancer) placé devant elle **ajoute** (`$proxy_add_x_forwarded_for`)
  ou **écrase** l'en-tête `X-Forwarded-For`.
- Le port de Next.js (3000 par défaut) n'est joignable que par ce proxy
  (pare-feu, réseau privé, écoute sur 127.0.0.1). Sinon un client peut forger son IP.

## TRUSTED_PROXY_COUNT
- Nombre exact de proxys de confiance entre Internet et l'application.
  L'IP client est lue à cette position en partant de la droite de `X-Forwarded-For`.
- Exemples : nginx seul = `1` (défaut) ; CDN + nginx = `2`.
- Trop haut : l'IP lue est celle fournie par le client, les limites sont contournables.
- Trop bas derrière un CDN : l'IP lue est celle du CDN, tous les visiteurs
  partagent la même limite (blocage collectif).
- Valeur invalide : repli sur 1, avec un avertissement unique dans les journaux.

## Limites de débit en mémoire
- Compteurs gardés dans la mémoire du processus (`lib/rate-limit.ts`) :
  remis à zéro à chaque redémarrage, propres à chaque instance.
- Tant que c'est le cas : **une seule instance** de l'application.
- **Décision pour le pilote : une seule instance** (1 doyenné, 2 à 3 paroisses).
  Pas d'exécution « serverless » ni de mise à l'échelle automatique : chaque copie
  aurait ses propres compteurs, et les limites seraient multipliées d'autant.
- Avant tout passage multi-instance : compteurs dans PostgreSQL (une table, un
  `INSERT … ON CONFLICT DO UPDATE` par tentative). Pas de Redis : un service de plus
  à héberger et à sauvegarder pour un besoin que la base couvre déjà.

## Contrôle anti-robot (Turnstile)
- Protège la pré-inscription et le contact. Le serveur fait confirmer chaque jeton
  par Cloudflare (`lib/turnstile.ts`) : le serveur doit pouvoir joindre
  `https://challenges.cloudflare.com`.
- Variables : `TURNSTILE_SITE_KEY` (publique) et `TURNSTILE_SECRET_KEY` (secrète),
  lues au démarrage. Vraies clés du diocèse : tableau de bord Cloudflare → Turnstile
  → widget de type « Managed », avec le nom de domaine du site.
- **Tout est refusé par défaut** : clé absente, jeton absent, Cloudflare injoignable,
  ou clé d'essai laissée en production. Le journal dit alors `turnstile_not_configured`
  ou `turnstile_unreachable`. Vérifier un envoi réel juste après la mise en ligne.
- Clés d'essai publiques de Cloudflare en développement et en CI (`.env.example`).

## Sauvegarde quotidienne et restauration
```sh
npm run base:sauvegarder -- --base cvav_pilote   # ~/cvav-backups/quotidien/cvav_pilote, 30 gardées
npm run base:verifier -- --base cvav_pilote      # restaure la dernière et compare chaque table
```

- `base:verifier` restaure dans un serveur PostgreSQL temporaire, effacé ensuite : la base de
  l'application n'est jamais touchée. Il compare le nombre de lignes **et** leur contenu.
- Il faut `pg_dump`, `pg_restore`, `initdb` et `pg_ctl`, d'une version au moins égale au serveur.
- Les fichiers contiennent des données de mineurs : lisibles par leur seul propriétaire,
  **non chiffrés**. Ne les envoyer nulle part sans les chiffrer.
- **À faire avant le pilote** : une copie hors de cette machine. Un disque perdu emporte
  la base et ses sauvegardes.

Planification (`~/.config/systemd/user/`, puis `systemctl --user enable --now cvav-sauvegarde.timer`).
Une machine éteinte à 12 h 30 rattrape la sauvegarde à la connexion suivante. Un échec affiche une alerte.

```ini
# cvav-sauvegarde.service
[Unit]
Description=Sauvegarde de la base CV-AV du pilote, puis essai de restauration

[Service]
Type=oneshot
WorkingDirectory=%h/Documents/cvavplateform/cvav-platform
Environment=PATH=%h/.local/bin:/usr/bin
ExecStart=%h/.local/bin/npm run -s base:sauvegarder -- --base cvav_pilote
ExecStart=%h/.local/bin/npm run -s base:verifier -- --base cvav_pilote
TimeoutStartSec=15min
ExecStopPost=/bin/sh -c '[ "$SERVICE_RESULT" = success ] || notify-send -u critical "CV-AV : la sauvegarde a échoué" "Voir : journalctl --user -u cvav-sauvegarde"'

# cvav-sauvegarde.timer
[Unit]
Description=Sauvegarde CV-AV chaque jour à 12 h 30

[Timer]
OnCalendar=*-*-* 12:30
Persistent=true

[Install]
WantedBy=timers.target
```

**Après une perte de données**, restaurer à côté, sans rien écraser :

1. Arrêter l'application.
2. Avec les options `-h` et `-U` du serveur : `createdb cvav_restauree`, puis
   `pg_restore --exit-on-error --no-owner --no-privileges --dbname=cvav_restauree <fichier.dump>`.
3. Mettre `cvav_restauree` dans `DATABASE_URL`, lancer `npx prisma migrate status`, redémarrer.
4. Se connecter et contrôler les dernières saisies. Garder l'ancienne base jusque-là.

Essai du 25 décembre 2026 sur `cvav_pilote` : 63 tables et 578 lignes identiques, en 4 secondes.

## Notifications push (messages de contact)
- Chaque administrateur diocésain les active lui-même, appareil par appareil, dans
  « Messages » → « Être prévenu ». Le site doit être en **HTTPS** (ou `localhost`).
- L'alerte envoyée est **vide** : ni nom ni texte ne passe par Google, Mozilla, Apple
  ou Microsoft. Le rôle est relu à chaque envoi.
- Le serveur doit pouvoir joindre `fcm.googleapis.com`, `updates.push.services.mozilla.com`,
  `*.push.apple.com` et `*.notify.windows.com`. Aucune autre adresse n'est acceptée.
- iPhone et iPad (iOS 16.4 ou plus) : ajouter d'abord le site à l'écran d'accueil, puis
  l'ouvrir depuis cette icône et s'y connecter.
- Variables `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` (secrète), créées une seule fois :
  les changer oblige chaque appareil à se réabonner.

```sh
node -e 'const b=(s)=>Buffer.from(s,"base64url"),k=require("node:crypto").generateKeyPairSync("ec",{namedCurve:"P-256"}).privateKey.export({format:"jwk"});console.log(`VAPID_PUBLIC_KEY="${Buffer.concat([Buffer.from([4]),b(k.x),b(k.y)]).toString("base64url")}"\nVAPID_PRIVATE_KEY="${k.d}"`)'
```

## Base neuve et premier administrateur diocésain
Une base neuve contient l'annuaire et les rôles, mais aucun compte. Aucun écran ne crée un
administrateur diocésain : cela se fait sur le serveur. `DATABASE_URL` désigne la base neuve.

```sh
npx prisma migrate deploy
npm run prisma:seed          # base vide seulement, jamais sur une base avec données
npm run admin:creer -- --base <nom de la base> --prenom "…" --nom "…" --naissance AAAA-MM-JJ --sexe F
```

- Le matricule et le mot de passe provisoire s'affichent une seule fois. La personne se
  connecte, choisit son mot de passe, puis lie son compte Google dans « Mes appareils et Google » (menu du compte).
- Relancer la commande pour le **second** administrateur diocésain, exigé ci-dessous.
- Jamais `prisma:seed:test-users` sur la base du pilote.

## Bascule du pilote vers « Google obligatoire »
Critère de sortie V1 : aucun mot de passe d'administrateur actif. Dans l'ordre :

- [ ] Client OAuth de **production** créé, avec l'adresse de retour
      `https://<domaine>/auth/google/callback` ; écran de consentement publié (en mode
      « test », Google n'accepte que les adresses inscrites à la main).
- [ ] `SITE_URL`, `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` en place sur le serveur.
- [ ] **Deux** administrateurs diocésains liés à Google, avec deux adresses différentes :
      si l'un perd son compte Google, l'autre peut encore agir.
- [ ] Chacun s'est déconnecté puis reconnecté avec Google au moins une fois.
- [ ] Administrateurs de doyenné et de paroisse, et aumôniers, tous invités et liés :
      « Accès des responsables » n'affiche plus aucun encadrant sans Google.
- [ ] Responsables sans compte Google : accès de secours essayé une fois.
- [ ] Sauvegarde de la base faite (`pg_dump`).
- [ ] « Accès des responsables » → « Règles de connexion » → cocher « Refuser le mot de
      passe ». L'application refuse tant qu'un encadrant n'est pas lié.
- [ ] Contrôle : l'ancien mot de passe d'un administrateur est refusé, Google marche.
- [ ] Contrôle : un militant se connecte toujours avec son matricule et son mot de passe.

Retour en arrière : décocher la même case, depuis une session Google. Un compte lié
à Google garde son mot de passe refusé, même case décochée.

## Limite connue : `/verify` avec un `%` malformé
- En production, une adresse comme `/verify/%E0%A4%A` répond 500 au lieu de 400.
- Next.js rejette l'adresse avant d'appeler la page : aucune requête en base, aucune
  donnée d'attestation dans la réponse. Un vrai QR code n'en produit jamais.
- Gravité faible. On ne contourne pas le framework : à revérifier à chaque montée de version.
