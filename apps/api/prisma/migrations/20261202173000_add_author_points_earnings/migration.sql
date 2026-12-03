-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POINTS_AWARDED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POINTS_REVERSED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EARNINGS_CREDITED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'WITHDRAWAL_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'WITHDRAWAL_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'WITHDRAWAL_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'WITHDRAWAL_PAID';

-- CreateEnum
CREATE TYPE "PointTransactionType" AS ENUM ('EARNED', 'BONUS', 'REVERSED', 'REDEEMED', 'ADMIN_ADJUSTMENT');
CREATE TYPE "EarningsTransactionType" AS ENUM ('POINT_CONVERSION', 'WITHDRAWAL_HOLD', 'WITHDRAWAL_RELEASE', 'WITHDRAWAL_PAID', 'REVERSAL');
CREATE TYPE "WithdrawalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'PROCESSING', 'PAID', 'CANCELLED');
CREATE TYPE "PaymentMethodType" AS ENUM ('BANK_TRANSFER', 'MOBILE_FINANCIAL_SERVICE');

-- CreateTable: author_wallets
CREATE TABLE "author_wallets" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "total_earned_points" INTEGER NOT NULL DEFAULT 0,
  "available_points" INTEGER NOT NULL DEFAULT 0,
  "pending_points" INTEGER NOT NULL DEFAULT 0,
  "redeemed_points" INTEGER NOT NULL DEFAULT 0,
  "total_earnings" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "available_earnings" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "pending_withdrawal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'BDT',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "author_wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable: point_rules
CREATE TABLE "point_rules" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "content_type" "ContentType",
  "category_id" TEXT,
  "points" INTEGER NOT NULL,
  "is_bonus" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "reverse_on_unpublish" BOOLEAN NOT NULL DEFAULT true,
  "description" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "point_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable: point_transactions
CREATE TABLE "point_transactions" (
  "id" TEXT NOT NULL,
  "wallet_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "type" "PointTransactionType" NOT NULL,
  "points" INTEGER NOT NULL,
  "source_entity_type" TEXT NOT NULL,
  "source_entity_id" TEXT NOT NULL,
  "rule_id" TEXT,
  "idempotency_key" TEXT,
  "description" TEXT NOT NULL,
  "actor_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "point_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: earnings_configs
CREATE TABLE "earnings_configs" (
  "id" TEXT NOT NULL,
  "points_per_unit" INTEGER NOT NULL DEFAULT 10,
  "currency_per_unit" DECIMAL(10,2) NOT NULL DEFAULT 50,
  "currency" TEXT NOT NULL DEFAULT 'BDT',
  "minimum_withdrawal" DECIMAL(12,2) NOT NULL DEFAULT 500,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "updated_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "earnings_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable: earnings_transactions
CREATE TABLE "earnings_transactions" (
  "id" TEXT NOT NULL,
  "wallet_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "type" "EarningsTransactionType" NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'BDT',
  "points_converted" INTEGER,
  "conversion_rate" TEXT,
  "idempotency_key" TEXT,
  "source_entity_type" TEXT,
  "source_entity_id" TEXT,
  "description" TEXT NOT NULL,
  "actor_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "earnings_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: author_payment_methods
CREATE TABLE "author_payment_methods" (
  "id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "type" "PaymentMethodType" NOT NULL,
  "provider_name" TEXT NOT NULL,
  "account_holder_name" TEXT NOT NULL,
  "masked_account_number" TEXT NOT NULL,
  "account_last4" TEXT NOT NULL,
  "branch_or_routing" TEXT,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "author_payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable: withdrawal_requests
CREATE TABLE "withdrawal_requests" (
  "id" TEXT NOT NULL,
  "wallet_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "payment_method_id" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'BDT',
  "status" "WithdrawalStatus" NOT NULL DEFAULT 'PENDING',
  "rejection_reason" TEXT,
  "payment_reference" TEXT,
  "paid_at" TIMESTAMP(3),
  "reviewed_by_id" TEXT,
  "reviewed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "withdrawal_requests_pkey" PRIMARY KEY ("id")
);

-- Indexes & Foreign Keys
CREATE UNIQUE INDEX "author_wallets_user_id_key" ON "author_wallets"("user_id");
CREATE UNIQUE INDEX "point_rules_code_key" ON "point_rules"("code");
CREATE INDEX "point_rules_content_type_is_active_idx" ON "point_rules"("content_type", "is_active");
CREATE INDEX "point_rules_category_id_is_active_idx" ON "point_rules"("category_id", "is_active");
CREATE UNIQUE INDEX "point_transactions_idempotency_key_key" ON "point_transactions"("idempotency_key");
CREATE INDEX "point_transactions_wallet_id_created_at_idx" ON "point_transactions"("wallet_id", "created_at");
CREATE INDEX "point_transactions_author_id_created_at_idx" ON "point_transactions"("author_id", "created_at");
CREATE INDEX "point_transactions_source_entity_type_source_entity_id_idx" ON "point_transactions"("source_entity_type", "source_entity_id");
CREATE UNIQUE INDEX "earnings_transactions_idempotency_key_key" ON "earnings_transactions"("idempotency_key");
CREATE INDEX "earnings_transactions_wallet_id_created_at_idx" ON "earnings_transactions"("wallet_id", "created_at");
CREATE INDEX "earnings_transactions_author_id_created_at_idx" ON "earnings_transactions"("author_id", "created_at");
CREATE INDEX "author_payment_methods_author_id_is_active_idx" ON "author_payment_methods"("author_id", "is_active");
CREATE INDEX "withdrawal_requests_author_id_status_idx" ON "withdrawal_requests"("author_id", "status");
CREATE INDEX "withdrawal_requests_status_created_at_idx" ON "withdrawal_requests"("status", "created_at");

ALTER TABLE "author_wallets" ADD CONSTRAINT "author_wallets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "point_transactions" ADD CONSTRAINT "point_transactions_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "author_wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "point_transactions" ADD CONSTRAINT "point_transactions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "earnings_transactions" ADD CONSTRAINT "earnings_transactions_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "author_wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "earnings_transactions" ADD CONSTRAINT "earnings_transactions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "author_payment_methods" ADD CONSTRAINT "author_payment_methods_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "withdrawal_requests" ADD CONSTRAINT "withdrawal_requests_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "author_wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "withdrawal_requests" ADD CONSTRAINT "withdrawal_requests_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "withdrawal_requests" ADD CONSTRAINT "withdrawal_requests_payment_method_id_fkey" FOREIGN KEY ("payment_method_id") REFERENCES "author_payment_methods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "withdrawal_requests" ADD CONSTRAINT "withdrawal_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
