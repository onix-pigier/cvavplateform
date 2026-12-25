-- Photo de profil : une par personne, gardée en base. Additive : aucune table existante n'est modifiée.
CREATE TABLE "person_photos" (
    "personId" TEXT NOT NULL,
    "image" BYTEA NOT NULL,
    "thumbnail" BYTEA NOT NULL,
    "guardianConsent" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "person_photos_pkey" PRIMARY KEY ("personId")
);

ALTER TABLE "person_photos" ADD CONSTRAINT "person_photos_personId_fkey" FOREIGN KEY ("personId") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
