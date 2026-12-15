-- CreateEnum
CREATE TYPE "BankSyncProvider" AS ENUM ('SEPAY', 'CASSO');

-- CreateEnum
CREATE TYPE "StoreItemType" AS ENUM ('SKIN', 'THEME');

-- CreateEnum
CREATE TYPE "DebtType" AS ENUM ('LEND', 'BORROW');

-- CreateEnum
CREATE TYPE "DebtStatus" AS ENUM ('OPEN', 'PARTIAL', 'PAID');

-- CreateTable
CREATE TABLE "bank_sync_connections" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "wallet_id" TEXT NOT NULL,
    "provider" "BankSyncProvider" NOT NULL DEFAULT 'SEPAY',
    "bank_code" TEXT NOT NULL,
    "account_number" TEXT NOT NULL,
    "webhook_token" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_synced_at" TIMESTAMP(3),
    "total_synced_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bank_sync_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_sync_logs" (
    "id" TEXT NOT NULL,
    "connection_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "external_ref" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "description" TEXT NOT NULL,
    "transaction_id" TEXT,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "raw_payload" JSONB,

    CONSTRAINT "bank_sync_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_gamifications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "coins" INTEGER NOT NULL DEFAULT 50,
    "current_streak" INTEGER NOT NULL DEFAULT 0,
    "longest_streak" INTEGER NOT NULL DEFAULT 0,
    "last_check_in_date" TIMESTAMP(3),
    "active_skin" TEXT NOT NULL DEFAULT 'classic',
    "active_theme_pack" TEXT NOT NULL DEFAULT 'default',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_gamifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_store_items" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "item_type" "StoreItemType" NOT NULL,
    "acquired_via" TEXT NOT NULL DEFAULT 'COINS',
    "unlocked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_store_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "debts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "wallet_id" TEXT,
    "type" "DebtType" NOT NULL,
    "person_name" TEXT NOT NULL,
    "phone" TEXT,
    "principal_amount" DECIMAL(15,2) NOT NULL,
    "paid_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "start_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_date" TIMESTAMP(3),
    "status" "DebtStatus" NOT NULL DEFAULT 'OPEN',
    "note" TEXT,
    "bank_id" TEXT,
    "bank_account_no" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "debts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "debt_repayments" (
    "id" TEXT NOT NULL,
    "debt_id" TEXT NOT NULL,
    "wallet_id" TEXT,
    "transaction_id" TEXT,
    "amount" DECIMAL(15,2) NOT NULL,
    "paid_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "debt_repayments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bank_sync_connections_webhook_token_key" ON "bank_sync_connections"("webhook_token");
CREATE INDEX "bank_sync_connections_user_id_idx" ON "bank_sync_connections"("user_id");
CREATE UNIQUE INDEX "bank_sync_logs_connection_id_external_ref_key" ON "bank_sync_logs"("connection_id", "external_ref");
CREATE INDEX "bank_sync_logs_user_id_synced_at_idx" ON "bank_sync_logs"("user_id", "synced_at");
CREATE UNIQUE INDEX "user_gamifications_user_id_key" ON "user_gamifications"("user_id");
CREATE UNIQUE INDEX "user_store_items_user_id_item_id_key" ON "user_store_items"("user_id", "item_id");
CREATE INDEX "user_store_items_user_id_idx" ON "user_store_items"("user_id");
CREATE INDEX "debts_user_id_type_status_idx" ON "debts"("user_id", "type", "status");
CREATE INDEX "debts_user_id_due_date_idx" ON "debts"("user_id", "due_date");
CREATE INDEX "debt_repayments_debt_id_paid_at_idx" ON "debt_repayments"("debt_id", "paid_at");

-- AddForeignKey
ALTER TABLE "bank_sync_connections" ADD CONSTRAINT "bank_sync_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "bank_sync_connections" ADD CONSTRAINT "bank_sync_connections_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "bank_sync_logs" ADD CONSTRAINT "bank_sync_logs_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "bank_sync_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "bank_sync_logs" ADD CONSTRAINT "bank_sync_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_gamifications" ADD CONSTRAINT "user_gamifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_store_items" ADD CONSTRAINT "user_store_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "debts" ADD CONSTRAINT "debts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "debts" ADD CONSTRAINT "debts_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "debt_repayments" ADD CONSTRAINT "debt_repayments_debt_id_fkey" FOREIGN KEY ("debt_id") REFERENCES "debts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
