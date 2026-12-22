-- Retour arrière de 20261220140000_section_leads.
-- Rend à chaque responsable son équipe d'origine et rouvre les rôles clos comme doublons.
-- Les responsables nommés depuis (au niveau section) n'ont pas d'équipe d'origine : le code d'avant les ignore, à renommer à la main.
-- La table "_section_leads_backup" est vidée mais reste en place.
UPDATE "permissions" p SET "maxScopeType" = 'EQUIPE'
FROM "roles" r
WHERE p."roleId" = r."id" AND r."code" IN ('CHEF', 'CHEF_TERRAIN') AND p."maxScopeType" = 'SECTION';

UPDATE "roles" SET "scopeType" = 'EQUIPE' WHERE "code" IN ('CHEF', 'CHEF_TERRAIN');

-- Un rôle retiré après la migration reste retiré : seule une clôture de doublon est annulée.
UPDATE "user_roles" ur
SET "scopeType" = 'EQUIPE', "scopeId" = b."teamId",
    "endDate" = CASE WHEN ur."endDate" = b."closedAt" THEN b."endDate" ELSE ur."endDate" END
FROM "_section_leads_backup" b
WHERE ur."id" = b."userRoleId" AND ur."scopeType" = 'SECTION';

DELETE FROM "_section_leads_backup" b USING "user_roles" ur
WHERE ur."id" = b."userRoleId" AND ur."scopeType" = 'EQUIPE';
