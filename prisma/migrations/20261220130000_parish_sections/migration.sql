-- Règle du mouvement : une paroisse enregistrée dans le logiciel a toujours sa section CV-AV.
-- Migration de données additive et réexécutable : crée la section des paroisses actives qui n'en ont pas.
-- Sans effet sur une base vierge : le seed crée la section avec la paroisse.

INSERT INTO "sections" ("id", "name", "paroisseId", "updatedAt")
SELECT 'section-' || p."id", 'Section CV-AV', p."id", CURRENT_TIMESTAMP
FROM "paroisses" p
WHERE p."isActive"
  AND NOT EXISTS (SELECT 1 FROM "sections" s WHERE s."paroisseId" = p."id" AND s."isActive")
ON CONFLICT ("id") DO NOTHING;
