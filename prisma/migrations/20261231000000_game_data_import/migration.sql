-- AlterTable
ALTER TABLE "MemberCard" ADD COLUMN "characterName" TEXT;

-- AlterTable
ALTER TABLE "Skill" ADD COLUMN "categories" JSONB;

-- AlterTable
ALTER TABLE "SkillEffect" ADD COLUMN "triggerConditionGroup" INTEGER;
ALTER TABLE "SkillEffect" ADD COLUMN "triggerType" INTEGER;

-- AlterTable
ALTER TABLE "Song" ADD COLUMN "lengthMs" INTEGER;
ALTER TABLE "Song" ADD COLUMN "tagIds" JSONB;

-- AlterTable
ALTER TABLE "SongChart" ADD COLUMN "tenthNotes" INTEGER;

-- CreateTable
CREATE TABLE "GameDataState" (
    "region" TEXT NOT NULL PRIMARY KEY,
    "status" TEXT NOT NULL DEFAULT 'NOT_INITIALIZED',
    "currentCategory" TEXT,
    "runId" TEXT,
    "lockedUntil" DATETIME,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "lastCheckedAt" DATETIME,
    "lastSuccessAt" DATETIME,
    "dataUpdatedAt" DATETIME,
    "sourceVersion" TEXT,
    "error" TEXT
);

-- CreateTable
CREATE TABLE "ImportCategory" (
    "region" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "expected" INTEGER,
    "retrieved" INTEGER,
    "imported" INTEGER,
    "failed" INTEGER,
    "withheld" JSONB,
    "problems" JSONB,
    "etag" TEXT,

    PRIMARY KEY ("region", "name"),
    CONSTRAINT "ImportCategory_region_fkey" FOREIGN KEY ("region") REFERENCES "GameDataState" ("region") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ImportRecord" (
    "region" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "hash" TEXT NOT NULL,

    PRIMARY KEY ("region", "category", "key")
);

-- CreateTable
CREATE TABLE "ImportLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "region" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "at" DATETIME NOT NULL,
    "level" TEXT NOT NULL,
    "category" TEXT,
    "message" TEXT NOT NULL,
    CONSTRAINT "ImportLog_region_fkey" FOREIGN KEY ("region") REFERENCES "GameDataState" ("region") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ImportLog_region_id_idx" ON "ImportLog"("region", "id");
