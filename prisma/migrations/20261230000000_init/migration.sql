-- The three CHECK constraints below were added by hand: Prisma cannot express them.
-- If a later migration rebuilds TeamSlot, SongSection or OptimizationResult ("RedefineTables"),
-- copy the constraint into the new CREATE TABLE. tests/database.test.ts fails if one is lost.

-- CreateTable
CREATE TABLE "DataSource" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "url" TEXT,
    "region" TEXT,
    "fetchedAt" DATETIME NOT NULL,
    "version" TEXT,
    "note" TEXT
);

-- CreateTable
CREATE TABLE "Band" (
    "region" TEXT NOT NULL,
    "gameId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,

    PRIMARY KEY ("region", "gameId"),
    CONSTRAINT "Band_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Character" (
    "region" TEXT NOT NULL,
    "gameId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "bandId" INTEGER,
    "sourceId" TEXT NOT NULL,

    PRIMARY KEY ("region", "gameId"),
    CONSTRAINT "Character_region_bandId_fkey" FOREIGN KEY ("region", "bandId") REFERENCES "Band" ("region", "gameId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Character_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MemberCard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "region" TEXT NOT NULL,
    "gameId" INTEGER NOT NULL,
    "characterId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "rarity" INTEGER NOT NULL,
    "attribute" INTEGER,
    "maxPerformance" INTEGER,
    "maxTechnique" INTEGER,
    "maxVisual" INTEGER,
    "levelGroup" INTEGER,
    "specialtyTagIds" JSONB,
    "liveSkillId" TEXT,
    "gekisoSkillId" TEXT,
    "leaderSkillId" TEXT,
    "releasedAt" DATETIME,
    "verification" TEXT NOT NULL DEFAULT 'SOURCED',
    "sourceId" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MemberCard_region_characterId_fkey" FOREIGN KEY ("region", "characterId") REFERENCES "Character" ("region", "gameId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "MemberCard_liveSkillId_region_fkey" FOREIGN KEY ("liveSkillId", "region") REFERENCES "Skill" ("id", "region") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "MemberCard_gekisoSkillId_region_fkey" FOREIGN KEY ("gekisoSkillId", "region") REFERENCES "Skill" ("id", "region") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "MemberCard_leaderSkillId_region_fkey" FOREIGN KEY ("leaderSkillId", "region") REFERENCES "Skill" ("id", "region") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "MemberCard_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SnapshotCard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "region" TEXT NOT NULL,
    "gameId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "rarity" INTEGER NOT NULL,
    "attribute" INTEGER,
    "maxPerformanceBp" INTEGER,
    "maxTechniqueBp" INTEGER,
    "maxVisualBp" INTEGER,
    "levelGroup" INTEGER,
    "releasedAt" DATETIME,
    "verification" TEXT NOT NULL DEFAULT 'SOURCED',
    "sourceId" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SnapshotCard_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SnapshotCharacter" (
    "region" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "characterId" INTEGER NOT NULL,

    PRIMARY KEY ("snapshotId", "characterId"),
    CONSTRAINT "SnapshotCharacter_snapshotId_region_fkey" FOREIGN KEY ("snapshotId", "region") REFERENCES "SnapshotCard" ("id", "region") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SnapshotCharacter_region_characterId_fkey" FOREIGN KEY ("region", "characterId") REFERENCES "Character" ("region", "gameId") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SnapshotSkill" (
    "region" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,

    PRIMARY KEY ("snapshotId", "skillId"),
    CONSTRAINT "SnapshotSkill_snapshotId_region_fkey" FOREIGN KEY ("snapshotId", "region") REFERENCES "SnapshotCard" ("id", "region") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SnapshotSkill_skillId_region_fkey" FOREIGN KEY ("skillId", "region") REFERENCES "Skill" ("id", "region") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Skill" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "region" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "gameId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "gekisoType" TEXT,
    "verification" TEXT NOT NULL DEFAULT 'SOURCED',
    "sourceId" TEXT NOT NULL,
    CONSTRAINT "Skill_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SkillEffect" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "skillId" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "effectType" INTEGER NOT NULL,
    "effectValue" INTEGER NOT NULL,
    "maxEffectValue" INTEGER,
    "durationMs" INTEGER,
    "conditionGroup" INTEGER,
    "releaseConditionGroup" INTEGER,
    "cumulativeConditionId" INTEGER,
    "effectLimit" INTEGER,
    "executeLimit" INTEGER,
    "executeLimitResetGroup" INTEGER,
    "targetIds" JSONB NOT NULL,
    CONSTRAINT "SkillEffect_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LevelRate" (
    "region" TEXT NOT NULL,
    "cardKind" TEXT NOT NULL,
    "group" INTEGER NOT NULL,
    "level" INTEGER NOT NULL,
    "performanceBp" INTEGER NOT NULL,
    "techniqueBp" INTEGER NOT NULL,
    "visualBp" INTEGER NOT NULL,
    "sourceId" TEXT NOT NULL,

    PRIMARY KEY ("region", "cardKind", "group", "level"),
    CONSTRAINT "LevelRate_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Song" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "region" TEXT NOT NULL,
    "gameId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "artist" TEXT,
    "bandId" INTEGER,
    "attribute" INTEGER,
    "releasedAt" DATETIME,
    "verification" TEXT NOT NULL DEFAULT 'SOURCED',
    "sourceId" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Song_region_bandId_fkey" FOREIGN KEY ("region", "bandId") REFERENCES "Band" ("region", "gameId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Song_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SongChart" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "region" TEXT NOT NULL,
    "songId" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "noteCount" INTEGER NOT NULL,
    "convertedNoteCount" INTEGER,
    "skillTimesMs" JSONB,
    "notes" JSONB,
    "sourceId" TEXT NOT NULL,
    CONSTRAINT "SongChart_songId_region_fkey" FOREIGN KEY ("songId", "region") REFERENCES "Song" ("id", "region") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SongChart_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SongSection" (
    "songId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "startMs" INTEGER,
    "endMs" INTEGER,
    "sourceId" TEXT NOT NULL,

    PRIMARY KEY ("songId", "index"),
    CONSTRAINT "SongSection_songId_fkey" FOREIGN KEY ("songId") REFERENCES "Song" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SongSection_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SongSection_index_check" CHECK ("index" BETWEEN 1 AND 3)
);

-- CreateTable
CREATE TABLE "UserCollection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "bandItemLevels" JSONB,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "UserCharacterRank" (
    "region" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "characterId" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL DEFAULT 1,

    PRIMARY KEY ("collectionId", "characterId"),
    CONSTRAINT "UserCharacterRank_collectionId_region_fkey" FOREIGN KEY ("collectionId", "region") REFERENCES "UserCollection" ("id", "region") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserCharacterRank_region_characterId_fkey" FOREIGN KEY ("region", "characterId") REFERENCES "Character" ("region", "gameId") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UserMemberCard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "region" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "trainingStage" INTEGER NOT NULL DEFAULT 1,
    "awakeningStage" INTEGER NOT NULL DEFAULT 1,
    "liveSkillLevel" INTEGER NOT NULL DEFAULT 1,
    "gekisoSkillLevel" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "UserMemberCard_collectionId_region_fkey" FOREIGN KEY ("collectionId", "region") REFERENCES "UserCollection" ("id", "region") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserMemberCard_cardId_region_fkey" FOREIGN KEY ("cardId", "region") REFERENCES "MemberCard" ("id", "region") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UserSnapshotCard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "region" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "limitBreak" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "UserSnapshotCard_collectionId_region_fkey" FOREIGN KEY ("collectionId", "region") REFERENCES "UserCollection" ("id", "region") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserSnapshotCard_cardId_region_fkey" FOREIGN KEY ("cardId", "region") REFERENCES "SnapshotCard" ("id", "region") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SavedTeam" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "collectionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "SavedTeam_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "UserCollection" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TeamSlot" (
    "teamId" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "memberId" TEXT NOT NULL,
    "snapshotId" TEXT,
    "locked" BOOLEAN NOT NULL DEFAULT false,

    PRIMARY KEY ("teamId", "position"),
    CONSTRAINT "TeamSlot_teamId_collectionId_fkey" FOREIGN KEY ("teamId", "collectionId") REFERENCES "SavedTeam" ("id", "collectionId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TeamSlot_memberId_collectionId_fkey" FOREIGN KEY ("memberId", "collectionId") REFERENCES "UserMemberCard" ("id", "collectionId") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "TeamSlot_snapshotId_collectionId_fkey" FOREIGN KEY ("snapshotId", "collectionId") REFERENCES "UserSnapshotCard" ("id", "collectionId") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "TeamSlot_position_check" CHECK ("position" BETWEEN 1 AND 5)
);

-- CreateTable
CREATE TABLE "OptimizationResult" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "region" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "chartId" TEXT,
    "objective" TEXT NOT NULL,
    "engineVersion" TEXT NOT NULL,
    "settings" JSONB NOT NULL,
    "inputs" JSONB NOT NULL,
    "teams" JSONB NOT NULL,
    "searchStatus" TEXT NOT NULL,
    "unresolvedBranches" INTEGER,
    "provenOptimal" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OptimizationResult_collectionId_region_fkey" FOREIGN KEY ("collectionId", "region") REFERENCES "UserCollection" ("id", "region") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OptimizationResult_chartId_region_fkey" FOREIGN KEY ("chartId", "region") REFERENCES "SongChart" ("id", "region") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OptimizationResult_provenOptimal_check" CHECK (NOT "provenOptimal" OR ("searchStatus" = 'COMPLETE' AND "unresolvedBranches" IS NOT NULL AND "unresolvedBranches" = 0))
);

-- CreateTable
CREATE TABLE "OptimizationResultSource" (
    "resultId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,

    PRIMARY KEY ("resultId", "sourceId"),
    CONSTRAINT "OptimizationResultSource_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "OptimizationResult" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OptimizationResultSource_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VerifiedScore" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "chartId" TEXT NOT NULL,
    "teamJson" JSONB NOT NULL,
    "totalPower" INTEGER,
    "score" INTEGER NOT NULL,
    "sourceId" TEXT NOT NULL,
    CONSTRAINT "VerifiedScore_chartId_fkey" FOREIGN KEY ("chartId") REFERENCES "SongChart" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "VerifiedScore_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Character_region_bandId_idx" ON "Character"("region", "bandId");

-- CreateIndex
CREATE INDEX "MemberCard_region_characterId_idx" ON "MemberCard"("region", "characterId");

-- CreateIndex
CREATE INDEX "MemberCard_region_attribute_rarity_idx" ON "MemberCard"("region", "attribute", "rarity");

-- CreateIndex
CREATE UNIQUE INDEX "MemberCard_region_gameId_key" ON "MemberCard"("region", "gameId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberCard_id_region_key" ON "MemberCard"("id", "region");

-- CreateIndex
CREATE INDEX "SnapshotCard_region_attribute_rarity_idx" ON "SnapshotCard"("region", "attribute", "rarity");

-- CreateIndex
CREATE UNIQUE INDEX "SnapshotCard_region_gameId_key" ON "SnapshotCard"("region", "gameId");

-- CreateIndex
CREATE UNIQUE INDEX "SnapshotCard_id_region_key" ON "SnapshotCard"("id", "region");

-- CreateIndex
CREATE INDEX "SnapshotCharacter_region_characterId_idx" ON "SnapshotCharacter"("region", "characterId");

-- CreateIndex
CREATE INDEX "SnapshotSkill_skillId_idx" ON "SnapshotSkill"("skillId");

-- CreateIndex
CREATE UNIQUE INDEX "Skill_region_kind_gameId_key" ON "Skill"("region", "kind", "gameId");

-- CreateIndex
CREATE UNIQUE INDEX "Skill_id_region_key" ON "Skill"("id", "region");

-- CreateIndex
CREATE UNIQUE INDEX "SkillEffect_skillId_level_position_key" ON "SkillEffect"("skillId", "level", "position");

-- CreateIndex
CREATE INDEX "Song_region_bandId_idx" ON "Song"("region", "bandId");

-- CreateIndex
CREATE UNIQUE INDEX "Song_region_gameId_key" ON "Song"("region", "gameId");

-- CreateIndex
CREATE UNIQUE INDEX "Song_id_region_key" ON "Song"("id", "region");

-- CreateIndex
CREATE UNIQUE INDEX "SongChart_songId_difficulty_key" ON "SongChart"("songId", "difficulty");

-- CreateIndex
CREATE UNIQUE INDEX "SongChart_id_region_key" ON "SongChart"("id", "region");

-- CreateIndex
CREATE UNIQUE INDEX "UserCollection_id_region_key" ON "UserCollection"("id", "region");

-- CreateIndex
CREATE INDEX "UserMemberCard_cardId_idx" ON "UserMemberCard"("cardId");

-- CreateIndex
CREATE UNIQUE INDEX "UserMemberCard_collectionId_cardId_key" ON "UserMemberCard"("collectionId", "cardId");

-- CreateIndex
CREATE UNIQUE INDEX "UserMemberCard_id_collectionId_key" ON "UserMemberCard"("id", "collectionId");

-- CreateIndex
CREATE INDEX "UserSnapshotCard_cardId_idx" ON "UserSnapshotCard"("cardId");

-- CreateIndex
CREATE UNIQUE INDEX "UserSnapshotCard_collectionId_cardId_key" ON "UserSnapshotCard"("collectionId", "cardId");

-- CreateIndex
CREATE UNIQUE INDEX "UserSnapshotCard_id_collectionId_key" ON "UserSnapshotCard"("id", "collectionId");

-- CreateIndex
CREATE INDEX "SavedTeam_collectionId_idx" ON "SavedTeam"("collectionId");

-- CreateIndex
CREATE UNIQUE INDEX "SavedTeam_id_collectionId_key" ON "SavedTeam"("id", "collectionId");

-- CreateIndex
CREATE INDEX "TeamSlot_memberId_idx" ON "TeamSlot"("memberId");

-- CreateIndex
CREATE INDEX "TeamSlot_snapshotId_idx" ON "TeamSlot"("snapshotId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamSlot_teamId_memberId_key" ON "TeamSlot"("teamId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamSlot_teamId_snapshotId_key" ON "TeamSlot"("teamId", "snapshotId");

-- CreateIndex
CREATE INDEX "OptimizationResult_collectionId_createdAt_idx" ON "OptimizationResult"("collectionId", "createdAt");

-- CreateIndex
CREATE INDEX "OptimizationResult_chartId_idx" ON "OptimizationResult"("chartId");

-- CreateIndex
CREATE INDEX "OptimizationResultSource_sourceId_idx" ON "OptimizationResultSource"("sourceId");

-- CreateIndex
CREATE INDEX "VerifiedScore_chartId_idx" ON "VerifiedScore"("chartId");
