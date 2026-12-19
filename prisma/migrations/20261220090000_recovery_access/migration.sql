-- Accès de secours des chefs (lot 1). Migration additive : une table et un rôle réduit.

-- CreateTable
CREATE TABLE "recovery_accesses" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "createdByAccountId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,

    CONSTRAINT "recovery_accesses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recovery_accesses_codeHash_key" ON "recovery_accesses"("codeHash");

-- CreateIndex
CREATE INDEX "recovery_accesses_accountId_revokedAt_idx" ON "recovery_accesses"("accountId", "revokedAt");

-- AddForeignKey
ALTER TABLE "recovery_accesses" ADD CONSTRAINT "recovery_accesses_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recovery_accesses" ADD CONSTRAINT "recovery_accesses_createdByAccountId_fkey" FOREIGN KEY ("createdByAccountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rôle réduit des sessions de secours : lire les activités de l'équipe et faire l'appel (clôture comprise).
-- Jamais attribué à un compte : il remplace les rôles CHEF le temps d'une session RECOVERY.
INSERT INTO "roles" ("id", "code", "scopeType")
SELECT gen_random_uuid()::text, 'CHEF_TERRAIN', 'EQUIPE'
WHERE NOT EXISTS (SELECT 1 FROM "roles" WHERE "code" = 'CHEF_TERRAIN');

INSERT INTO "permissions" ("id", "roleId", "resourceId", "actionId", "maxScopeType")
SELECT gen_random_uuid()::text, r."id", res."id", a."id", 'EQUIPE'
FROM "roles" r
CROSS JOIN (VALUES ('ACTIVITE', 'READ'), ('PRESENCE', 'CREATE')) AS wanted(resource_code, action_code)
JOIN "resources" res ON res."code" = wanted.resource_code
JOIN "actions" a ON a."code" = wanted.action_code
WHERE r."code" = 'CHEF_TERRAIN'
  AND NOT EXISTS (
    SELECT 1 FROM "permissions" p
    WHERE p."roleId" = r."id" AND p."resourceId" = res."id" AND p."actionId" = a."id"
  );
