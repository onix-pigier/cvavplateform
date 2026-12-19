-- Fusion du doublon « Saint-Benoît (quasi-paroisse en fondation) » dans « Saint-Benoît » (Sinfra,
-- doyenné Mgr Pierre-Marie Coty). Décision de l'équipe CV-AV du 19 décembre 2026.
-- Migration de données uniquement : aucune suppression. Sans effet sur une base où le doublon n'existe pas.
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

  -- Rattachements directs à la paroisse.
  UPDATE sections SET "paroisseId" = keep WHERE "paroisseId" = dup;
  UPDATE memberships SET "paroisseId" = keep WHERE "paroisseId" = dup;
  UPDATE documents SET "paroisseId" = keep WHERE "paroisseId" = dup;
  UPDATE pre_registrations SET "requestedParishId" = keep WHERE "requestedParishId" = dup;
  UPDATE pre_registrations SET "originParishId" = keep WHERE "originParishId" = dup;

  -- Périmètres de type PAROISSE (rôles, mandats, activités, etc.), table par table.
  -- Un conflit d'unicité laisse la ligne en place et le signale, sans bloquer la migration.
  FOR t IN
    SELECT c1.table_name
    FROM information_schema.columns c1
    JOIN information_schema.columns c2 ON c2.table_schema = c1.table_schema AND c2.table_name = c1.table_name AND c2.column_name = 'scopeId'
    WHERE c1.table_schema = current_schema() AND c1.column_name = 'scopeType'
  LOOP
    BEGIN
      EXECUTE format('UPDATE %I SET "scopeId" = $1 WHERE "scopeType" = ''PAROISSE'' AND "scopeId" = $2', t.table_name) USING keep, dup;
    EXCEPTION WHEN unique_violation THEN
      RAISE NOTICE 'Fusion Saint-Benoît : conflit d''unicité dans %, lignes laissées sur l''ancien identifiant.', t.table_name;
    END;
  END LOOP;

  UPDATE paroisses
  SET "isActive" = false,
      source = 'Doublon fusionné dans Saint-Benoît de Sinfra (décision CV-AV du 19/12/2026)',
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE id = dup;
END $$;
