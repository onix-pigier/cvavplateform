-- Retour arrière de 20261220130000_parish_sections.
-- Retire les sections créées par la migration, sauf celles qui servent déjà (membre, équipe, demande, rôle, fonction, activité).
DELETE FROM "sections" s
WHERE s."id" = 'section-' || s."paroisseId" AND s."name" = 'Section CV-AV'
  AND NOT EXISTS (SELECT 1 FROM "teams" t WHERE t."sectionId" = s."id")
  AND NOT EXISTS (SELECT 1 FROM "memberships" m WHERE m."sectionId" = s."id")
  AND NOT EXISTS (SELECT 1 FROM "pre_registrations" r WHERE r."proposalSectionId" = s."id")
  AND NOT EXISTS (SELECT 1 FROM "user_roles" u WHERE u."scopeId" = s."id")
  AND NOT EXISTS (SELECT 1 FROM "mandates" f WHERE f."scopeId" = s."id")
  AND NOT EXISTS (SELECT 1 FROM "activities" a WHERE a."scopeId" = s."id");
