-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

-- AlterTable: link SplitMember to registered Mochi Money users
ALTER TABLE "split_members" ADD COLUMN "linked_user_id" TEXT;

-- Backfill existing group owners so they are linked to their user account
UPDATE "split_members" m
SET "linked_user_id" = g."user_id"
FROM "split_groups" g
WHERE m."group_id" = g."id" AND m."is_owner" = true AND m."linked_user_id" IS NULL;

-- AlterTable: add transfer proof image & confirmation status to SplitSettlement
ALTER TABLE "split_settlements"
ADD COLUMN "status" "SettlementStatus" NOT NULL DEFAULT 'CONFIRMED',
ADD COLUMN "proof_image_url" TEXT,
ADD COLUMN "submitted_by_user_id" TEXT,
ADD COLUMN "confirmed_at" TIMESTAMP(3);

UPDATE "split_settlements"
SET "confirmed_at" = "settled_at"
WHERE "status" = 'CONFIRMED' AND "confirmed_at" IS NULL;

-- CreateIndex
CREATE INDEX "split_members_linked_user_id_idx" ON "split_members"("linked_user_id");
CREATE INDEX "split_settlements_group_id_status_idx" ON "split_settlements"("group_id", "status");

-- AddForeignKey
ALTER TABLE "split_members"
ADD CONSTRAINT "split_members_linked_user_id_fkey"
FOREIGN KEY ("linked_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
