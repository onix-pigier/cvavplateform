-- Le responsable (CHEF, et CHEF_TERRAIN en accès de secours) dirige sa section, plus une équipe.
-- Réexécutable : seules les lignes encore au niveau EQUIPE sont traitées. Les rôles déjà terminés gardent leur historique.
-- Les sessions ouvertes, de secours comprises, suivent d'elles-mêmes : leurs rôles sont relus à chaque requête.

CREATE TABLE IF NOT EXISTS "_section_leads_backup" (
  "userRoleId" TEXT PRIMARY KEY,
  "teamId" TEXT NOT NULL,
  "endDate" TIMESTAMP(3),
  "closedAt" TIMESTAMP(3)
);

INSERT INTO "_section_leads_backup" ("userRoleId", "teamId", "endDate")
SELECT ur."id", t."id", ur."endDate"
FROM "user_roles" ur
JOIN "roles" r ON r."id" = ur."roleId" AND r."code" IN ('CHEF', 'CHEF_TERRAIN')
JOIN "teams" t ON t."id" = ur."scopeId"
WHERE ur."scopeType" = 'EQUIPE' AND (ur."endDate" IS NULL OR ur."endDate" > (now() AT TIME ZONE 'UTC'))
ON CONFLICT ("userRoleId") DO NOTHING;

UPDATE "user_roles" ur
SET "scopeType" = 'SECTION', "scopeId" = t."sectionId"
FROM "_section_leads_backup" b
JOIN "teams" t ON t."id" = b."teamId"
WHERE ur."id" = b."userRoleId" AND ur."scopeType" = 'EQUIPE';

-- Deux équipes d'une même section donnaient deux rôles : on garde le plus durable, l'autre est clos.
WITH ranked AS (
  SELECT ur."id", ROW_NUMBER() OVER (
    PARTITION BY ur."accountId", ur."roleId", ur."scopeId"
    ORDER BY (ur."startDate" <= (now() AT TIME ZONE 'UTC')) DESC, ur."endDate" DESC NULLS FIRST, ur."startDate", ur."id"
  ) AS rank
  FROM "user_roles" ur
  JOIN "roles" r ON r."id" = ur."roleId" AND r."code" IN ('CHEF', 'CHEF_TERRAIN')
  WHERE ur."scopeType" = 'SECTION' AND (ur."endDate" IS NULL OR ur."endDate" > (now() AT TIME ZONE 'UTC'))
)
UPDATE "_section_leads_backup" b
SET "closedAt" = (now() AT TIME ZONE 'UTC')
FROM ranked
WHERE ranked."id" = b."userRoleId" AND ranked.rank > 1 AND b."closedAt" IS NULL;

UPDATE "user_roles" ur SET "endDate" = b."closedAt"
FROM "_section_leads_backup" b
WHERE ur."id" = b."userRoleId" AND b."closedAt" IS NOT NULL
  AND (ur."endDate" IS NULL OR ur."endDate" > b."closedAt");

UPDATE "roles" SET "scopeType" = 'SECTION' WHERE "code" IN ('CHEF', 'CHEF_TERRAIN') AND "scopeType" = 'EQUIPE';

UPDATE "permissions" p SET "maxScopeType" = 'SECTION'
FROM "roles" r
WHERE p."roleId" = r."id" AND r."code" IN ('CHEF', 'CHEF_TERRAIN') AND p."maxScopeType" = 'EQUIPE';
