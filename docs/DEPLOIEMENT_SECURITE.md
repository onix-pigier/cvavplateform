# Déploiement : IP client et limites de débit

Ces règles conditionnent la limite de débit (connexion, pré-inscription, accès
oublié, contact, newsletter) et l'IP inscrite au journal d'audit.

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
- Avant tout passage multi-instance : stockage partagé des compteurs (ex. Redis).
