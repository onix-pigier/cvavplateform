-- « Inscrire un membre » : le diocèse et les doyennés rattachent une personne et créent son compte militant, comme la paroisse.
-- Additive et réexécutable. Sans effet sur une base vierge : le seed y pose les mêmes droits.

INSERT INTO "permissions" ("id", "roleId", "resourceId", "actionId", "maxScopeType", "condition")
SELECT gen_random_uuid()::text, r."id", res."id", a."id", r."scopeType", wanted.condition
FROM "roles" r
CROSS JOIN (VALUES ('APPARTENANCE', NULL::jsonb), ('UTILISATEUR', '{"targetRoleCode": "MILITANT"}'::jsonb)) AS wanted(resource_code, condition)
JOIN "resources" res ON res."code" = wanted.resource_code
JOIN "actions" a ON a."code" = 'CREATE'
WHERE r."code" IN ('SUPER_ADMIN', 'ADMIN_DOYENNE')
  AND NOT EXISTS (
    SELECT 1 FROM "permissions" p
    WHERE p."roleId" = r."id" AND p."resourceId" = res."id" AND p."actionId" = a."id"
      AND p."maxScopeType" = r."scopeType" AND p."condition" IS NOT DISTINCT FROM wanted.condition
  );
