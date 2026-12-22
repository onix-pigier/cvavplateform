-- Retour arrière de 20261220120000_organisation_management.
-- Retire les deux permissions et remet l'ancien libellé. Les doyennés et paroisses déjà ajoutés sont conservés.
DELETE FROM "permissions" p
USING "roles" r, "resources" res, "actions" a
WHERE p."roleId" = r."id" AND p."resourceId" = res."id" AND p."actionId" = a."id"
  AND r."code" = 'SUPER_ADMIN' AND res."code" = 'ORGANISATION' AND a."code" IN ('CREATE', 'UPDATE')
  AND p."maxScopeType" = 'DIOCESE' AND p."condition" IS NULL;

UPDATE "fonctions" SET "label" = 'Chef de Section' WHERE "code" = 'CHEF_SECTION' AND "label" = 'Responsable';
