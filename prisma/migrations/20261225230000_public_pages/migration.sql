-- Page publique de chaque lieu, ses responsables et ses photos. Additive : aucune table existante n'est modifiée.
-- CreateTable
CREATE TABLE "public_pages" (
    "scopeType" "ScopeType" NOT NULL,
    "scopeId" TEXT NOT NULL,
    "presentation" VARCHAR(1200),
    "meetings" VARCHAR(300),
    "phone" VARCHAR(24),
    "email" VARCHAR(160),
    "coverId" TEXT,
    "teamPhotoId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "public_pages_pkey" PRIMARY KEY ("scopeType","scopeId")
);

-- CreateTable
CREATE TABLE "public_leaders" (
    "id" TEXT NOT NULL,
    "scopeType" "ScopeType" NOT NULL,
    "scopeId" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "role" VARCHAR(80) NOT NULL,
    "position" INTEGER NOT NULL,
    "photoId" TEXT,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "public_leaders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public_images" (
    "id" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "public_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "public_pages_coverId_key" ON "public_pages"("coverId");

-- CreateIndex
CREATE UNIQUE INDEX "public_pages_teamPhotoId_key" ON "public_pages"("teamPhotoId");

-- CreateIndex
CREATE UNIQUE INDEX "public_leaders_photoId_key" ON "public_leaders"("photoId");

-- CreateIndex
CREATE INDEX "public_leaders_scopeType_scopeId_position_idx" ON "public_leaders"("scopeType", "scopeId", "position");

-- AddForeignKey
ALTER TABLE "public_pages" ADD CONSTRAINT "public_pages_coverId_fkey" FOREIGN KEY ("coverId") REFERENCES "public_images"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public_pages" ADD CONSTRAINT "public_pages_teamPhotoId_fkey" FOREIGN KEY ("teamPhotoId") REFERENCES "public_images"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public_leaders" ADD CONSTRAINT "public_leaders_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "public_images"("id") ON DELETE SET NULL ON UPDATE CASCADE;
