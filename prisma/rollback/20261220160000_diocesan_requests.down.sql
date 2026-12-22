-- Retour arrière de 20261220160000_diocesan_requests.
-- Remet les niveaux de validation d'origine et retire les droits ajoutés. Les demandes déjà faites gardent leur circuit diocésain.
-- La colonne facultative "details" reste en place, avec les précisions saisies : le code d'avant l'ignore.
-- « Attestation de fin de formation » reste si une demande l'utilise.
DELETE FROM "permissions" p
USING "roles" r, "resources" res, "actions" a
WHERE p."roleId" = r."id" AND p."resourceId" = res."id" AND p."actionId" = a."id" AND res."code" = 'DEMANDE'
  AND (r."code", a."code") IN (('ADMIN_PAROISSE', 'CREATE'), ('ADMIN_DOYENNE', 'CREATE'), ('CHEF', 'READ'));

UPDATE "request_types" SET "requiredValidationLevel" = 'PAROISSE' WHERE "name" IN ('Attestation de grade', 'Attestation de réussite', 'Demande de cérémonie');
UPDATE "request_types" SET "requiredValidationLevel" = 'DOYENNE' WHERE "name" IN ('Attestation de fonction', 'Demande de nomination');
UPDATE "request_types" SET "code" = NULL WHERE "code" = 'CEREMONY';
DELETE FROM "request_types" t WHERE t."name" = 'Attestation de fin de formation'
  AND NOT EXISTS (SELECT 1 FROM "certificate_requests" c WHERE c."requestTypeId" = t."id");
