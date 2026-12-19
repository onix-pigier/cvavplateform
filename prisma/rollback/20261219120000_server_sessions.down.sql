-- RETOUR ARRIÈRE de 20261219120000_server_sessions.
-- À n'exécuter qu'avec le code d'AVANT la PR #7 (sessions JWT) : le code actuel a besoin de cette table.
-- Effet : toutes les sessions ouvertes sont perdues (chacun se reconnecte).
-- Si la migration Google (20261219140000) est appliquée, la retirer d'abord : elle ne dépend pas
-- de cette table, mais l'ordre inverse d'application reste la règle.
DROP TABLE IF EXISTS "sessions";
DROP TYPE IF EXISTS "SessionKind";
DROP TYPE IF EXISTS "AuthMethod";
