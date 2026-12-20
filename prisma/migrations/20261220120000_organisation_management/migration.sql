-- Gestion des doyennés et des paroisses par l'administrateur diocésain.
-- Migration de données additive et réexécutable : deux permissions et un libellé, aucune suppression.
-- Sans effet sur une base vierge : le seed y pose les mêmes valeurs.

INSERT INTO "permissions" ("id", "roleId", "resourceId", "actionId", "maxScopeType")
SELECT gen_random_uuid()::text, r."id", res."id", a."id", 'DIOCESE'
FROM "roles" r
CROSS JOIN (VALUES ('CREATE'), ('UPDATE')) AS wanted(action_code)
JOIN "resources" res ON res."code" = 'ORGANISATION'
JOIN "actions" a ON a."code" = wanted.action_code
WHERE r."code" = 'SUPER_ADMIN'
  AND NOT EXISTS (
    SELECT 1 FROM "permissions" p
    WHERE p."roleId" = r."id" AND p."resourceId" = res."id" AND p."actionId" = a."id"
      AND p."maxScopeType" = 'DIOCESE' AND p."condition" IS NULL
  );

-- Vocabulaire du mouvement : on dit « Responsable ». Le code technique ne change pas.
UPDATE "fonctions" SET "label" = 'Responsable' WHERE "code" = 'CHEF_SECTION' AND "label" = 'Chef de Section';
