-- RETOUR ARRIÈRE de 20261219150000_fusion_saint_benoit_sinfra.
-- Remet chaque valeur sauvegardée par la migration, réactive le doublon, puis supprime la sauvegarde.
-- Usage : voir docs/MIGRATIONS_RETOUR_ARRIERE.md (sauvegarde pg_dump AVANT, puis
--   npx prisma db execute --file prisma/rollback/20261219150000_fusion_saint_benoit_sinfra.down.sql
--   npx prisma migrate resolve --rolled-back 20261219150000_fusion_saint_benoit_sinfra)
DO $$
DECLARE
  r RECORD;
BEGIN
  IF to_regclass('"_fusion_saint_benoit_backup"') IS NULL THEN
    RAISE NOTICE 'Aucune sauvegarde de fusion : rien à restaurer.';
    RETURN;
  END IF;

  FOR r IN SELECT * FROM "_fusion_saint_benoit_backup" WHERE "tableName" <> 'paroisses' LOOP
    EXECUTE format('UPDATE %I SET %I = $1 WHERE id = $2', r."tableName", r."columnName") USING r."oldValue", r."rowId";
  END LOOP;

  UPDATE paroisses p
  SET "isActive" = COALESCE((SELECT "oldValue"::boolean FROM "_fusion_saint_benoit_backup" b WHERE b."tableName" = 'paroisses' AND b."rowId" = p.id AND b."columnName" = 'isActive'), true),
      source     = (SELECT "oldValue" FROM "_fusion_saint_benoit_backup" b WHERE b."tableName" = 'paroisses' AND b."rowId" = p.id AND b."columnName" = 'source'),
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE p.id IN (SELECT "rowId" FROM "_fusion_saint_benoit_backup" WHERE "tableName" = 'paroisses');

  DROP TABLE "_fusion_saint_benoit_backup";
END $$;
