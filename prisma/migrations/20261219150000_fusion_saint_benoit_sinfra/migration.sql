-- Fusion du doublon « Saint-Benoît (quasi-paroisse en fondation) » dans « Saint-Benoît » (Sinfra,
-- doyenné Mgr Pierre-Marie Coty). Décision de l'équipe CV-AV du 19 décembre 2026.
-- Migration de données uniquement : aucune suppression. Sans effet sur une base où le doublon n'existe pas.
-- Réversible : chaque valeur modifiée est d'abord copiée dans "_fusion_saint_benoit_backup"
-- (retour arrière : prisma/rollback/20261219150000_fusion_saint_benoit_sinfra.down.sql).

CREATE TABLE IF NOT EXISTS "_fusion_saint_benoit_backup" (
  "tableName"  TEXT NOT NULL,
  "rowId"      TEXT NOT NULL,
  "columnName" TEXT NOT NULL,
  "oldValue"   TEXT,
  "savedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

DO $$
DECLARE
  dup  CONSTANT TEXT := 'paroisse-doyenne-mgr-pierre-marie-coty-saint-benoit-quasi-paroisse-en-fondation';
  keep CONSTANT TEXT := 'paroisse-doyenne-mgr-pierre-marie-coty-saint-benoit';
  t RECORD;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM paroisses WHERE id = dup) OR NOT EXISTS (SELECT 1 FROM paroisses WHERE id = keep) THEN
    RAISE NOTICE 'Fusion Saint-Benoît : rien à faire.';
    RETURN;
  END IF;

  -- Rattachements directs à la paroisse : sauvegarde puis bascule.
  FOR t IN SELECT * FROM (VALUES
    ('sections', 'paroisseId'),
    ('memberships', 'paroisseId'),
    ('documents', 'paroisseId'),
    ('pre_registrations', 'requestedParishId'),
    ('pre_registrations', 'originParishId')
  ) AS v(table_name, column_name)
  LOOP
    EXECUTE format('INSERT INTO "_fusion_saint_benoit_backup" ("tableName", "rowId", "columnName", "oldValue") SELECT %L, id, %L, %I FROM %I WHERE %I = $1', t.table_name, t.column_name, t.column_name, t.table_name, t.column_name) USING dup;
    EXECUTE format('UPDATE %I SET %I = $1 WHERE %I = $2', t.table_name, t.column_name, t.column_name) USING keep, dup;
  END LOOP;

  -- Périmètres de type PAROISSE (rôles, mandats, activités, etc.), table par table.
  -- Un conflit d'unicité laisse les lignes de la table en place et le signale, sans bloquer la migration.
  FOR t IN
    SELECT c1.table_name
    FROM information_schema.columns c1
    JOIN information_schema.columns c2 ON c2.table_schema = c1.table_schema AND c2.table_name = c1.table_name AND c2.column_name = 'scopeId'
    WHERE c1.table_schema = current_schema() AND c1.column_name = 'scopeType'
  LOOP
    BEGIN
      EXECUTE format('INSERT INTO "_fusion_saint_benoit_backup" ("tableName", "rowId", "columnName", "oldValue") SELECT %L, id, ''scopeId'', "scopeId" FROM %I WHERE "scopeType"::text = ''PAROISSE'' AND "scopeId" = $1', t.table_name, t.table_name) USING dup;
      EXECUTE format('UPDATE %I SET "scopeId" = $1 WHERE "scopeType"::text = ''PAROISSE'' AND "scopeId" = $2', t.table_name) USING keep, dup;
    EXCEPTION WHEN unique_violation THEN
      RAISE NOTICE 'Fusion Saint-Benoît : conflit d''unicité dans %, lignes laissées sur l''ancien identifiant.', t.table_name;
    END;
  END LOOP;

  INSERT INTO "_fusion_saint_benoit_backup" ("tableName", "rowId", "columnName", "oldValue")
  SELECT 'paroisses', id, 'isActive', "isActive"::text FROM paroisses WHERE id = dup
  UNION ALL
  SELECT 'paroisses', id, 'source', source FROM paroisses WHERE id = dup;

  UPDATE paroisses
  SET "isActive" = false,
      source = 'Doublon fusionné dans Saint-Benoît de Sinfra (décision CV-AV du 19/12/2026)',
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE id = dup;
END $$;
