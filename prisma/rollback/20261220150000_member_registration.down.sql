-- Retour arrière de 20261220150000_member_registration.
-- Retire au diocèse et aux doyennés l'inscription directe d'un membre. Les membres déjà inscrits restent.
DELETE FROM "permissions" p
USING "roles" r, "resources" res, "actions" a
WHERE p."roleId" = r."id" AND p."resourceId" = res."id" AND p."actionId" = a."id"
  AND r."code" IN ('SUPER_ADMIN', 'ADMIN_DOYENNE') AND res."code" IN ('APPARTENANCE', 'UTILISATEUR') AND a."code" = 'CREATE';
