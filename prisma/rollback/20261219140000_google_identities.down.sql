-- RETOUR ARRIÈRE de 20261219140000_google_identities.
-- À n'exécuter qu'avec le code d'AVANT la PR #8 (connexion Google).
-- Effet : les liaisons Google et les invitations sont supprimées ; les réglages de domaine aussi.
-- Pour garder une trace, exporter d'abord :
--   \copy auth_identities TO 'auth_identities.csv' CSV HEADER
--   \copy account_invitations TO 'account_invitations.csv' CSV HEADER
DROP TABLE IF EXISTS "account_invitations";
DROP TABLE IF EXISTS "auth_identities";
ALTER TABLE "diocese_settings"
  DROP COLUMN IF EXISTS "allowedGoogleDomains",
  DROP COLUMN IF EXISTS "googleDomainRoles",
  DROP COLUMN IF EXISTS "staffPasswordLoginDisabled";
