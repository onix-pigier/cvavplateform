-- Retour arrière de 20261220090000_recovery_access.
-- Révoque d'abord les sessions ouvertes par un accès de secours, puis retire le rôle réduit et la table.
UPDATE "sessions" SET "revokedAt" = CURRENT_TIMESTAMP, "revokedReason" = 'ROLLBACK_RECOVERY'
WHERE "method" = 'RECOVERY' AND "revokedAt" IS NULL;

DELETE FROM "permissions" WHERE "roleId" IN (SELECT "id" FROM "roles" WHERE "code" = 'CHEF_TERRAIN');
DELETE FROM "user_roles" WHERE "roleId" IN (SELECT "id" FROM "roles" WHERE "code" = 'CHEF_TERRAIN');
DELETE FROM "roles" WHERE "code" = 'CHEF_TERRAIN';

DROP TABLE IF EXISTS "recovery_accesses";
