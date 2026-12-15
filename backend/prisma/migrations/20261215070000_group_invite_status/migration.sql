-- CreateEnum
CREATE TYPE "MemberInviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- AlterTable: add invite confirmation status to split_members (existing members default to ACCEPTED)
ALTER TABLE "split_members"
ADD COLUMN "invite_status" "MemberInviteStatus" NOT NULL DEFAULT 'ACCEPTED',
ADD COLUMN "invited_by_user_id" TEXT;

-- CreateIndex
CREATE INDEX "split_members_linked_user_id_invite_status_idx" ON "split_members"("linked_user_id", "invite_status");
