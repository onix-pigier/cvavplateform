-- Attestations et cérémonies : l'administrateur diocésain décide seul de toute demande hors activité.
-- Additive et réexécutable. Les demandes déjà en cours gardent leur circuit : leur niveau est copié à la création.

ALTER TABLE "certificate_requests" ADD COLUMN IF NOT EXISTS "details" TEXT;

UPDATE "request_types" SET "requiredValidationLevel" = 'DIOCESE'
WHERE "code" IS NULL OR "code" NOT LIKE 'ACTIVITY\_AUTHORIZATION\_%';

UPDATE "request_types" SET "code" = 'CEREMONY' WHERE "name" = 'Demande de cérémonie' AND "code" IS NULL;

-- Sur une base vierge, types et rôles viennent du seed : rien n'est ajouté ici.
INSERT INTO "request_types" ("id", "name", "requiredValidationLevel", "generatesCertificate")
SELECT gen_random_uuid()::text, 'Attestation de fin de formation', 'DIOCESE', true
WHERE EXISTS (SELECT 1 FROM "request_types")
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "permissions" ("id", "roleId", "resourceId", "actionId", "maxScopeType")
SELECT gen_random_uuid()::text, r."id", res."id", a."id", r."scopeType"
FROM (VALUES ('ADMIN_PAROISSE', 'CREATE'), ('ADMIN_DOYENNE', 'CREATE'), ('CHEF', 'READ')) AS wanted(role_code, action_code)
JOIN "roles" r ON r."code" = wanted.role_code
JOIN "resources" res ON res."code" = 'DEMANDE'
JOIN "actions" a ON a."code" = wanted.action_code
WHERE NOT EXISTS (
  SELECT 1 FROM "permissions" p
  WHERE p."roleId" = r."id" AND p."resourceId" = res."id" AND p."actionId" = a."id"
    AND p."maxScopeType" = r."scopeType" AND p."condition" IS NULL
);
