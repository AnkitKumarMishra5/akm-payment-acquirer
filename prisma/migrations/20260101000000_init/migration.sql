-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "AuthStatus" AS ENUM ('APPROVED', 'DECLINED', 'REVERSED', 'EXPIRED', 'FULLY_CAPTURED');

-- CreateEnum
CREATE TYPE "CaptureStatus" AS ENUM ('CAPTURED', 'SETTLED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('OPEN', 'CLOSED', 'TRANSMITTED');

-- CreateTable
CREATE TABLE "merchants" (
    "id" TEXT NOT NULL,
    "mid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "interchangeBps" INTEGER NOT NULL DEFAULT 75,
    "currency" CHAR(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "authorizations" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "processorRef" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "panLast4" CHAR(4) NOT NULL,
    "panBrand" TEXT NOT NULL,
    "cardFingerprint" TEXT NOT NULL,
    "status" "AuthStatus" NOT NULL DEFAULT 'APPROVED',
    "authCode" TEXT,
    "networkRef" TEXT NOT NULL,
    "declineReason" TEXT,
    "capturedAmount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "authorizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "captures" (
    "id" TEXT NOT NULL,
    "authorizationId" TEXT NOT NULL,
    "processorRef" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "interchangeFee" INTEGER NOT NULL,
    "netAmount" INTEGER NOT NULL,
    "status" "CaptureStatus" NOT NULL DEFAULT 'CAPTURED',
    "batchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "captures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reversal_intents" (
    "id" TEXT NOT NULL,
    "processorRef" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reversal_intents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" TEXT NOT NULL,
    "processorRef" TEXT NOT NULL,
    "captureId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_batches" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "grossAmount" INTEGER NOT NULL,
    "feeAmount" INTEGER NOT NULL,
    "netAmount" INTEGER NOT NULL,
    "itemCount" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "BatchStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_transactions" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "traceId" TEXT,
    "memo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trace_events" (
    "id" TEXT NOT NULL,
    "traceId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'info',
    "summary" TEXT NOT NULL,
    "amount" INTEGER,
    "currency" CHAR(3),
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trace_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "merchants_mid_key" ON "merchants"("mid");

-- CreateIndex
CREATE UNIQUE INDEX "authorizations_processorRef_key" ON "authorizations"("processorRef");

-- CreateIndex
CREATE UNIQUE INDEX "authorizations_networkRef_key" ON "authorizations"("networkRef");

-- CreateIndex
CREATE INDEX "authorizations_merchantId_createdAt_idx" ON "authorizations"("merchantId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "authorizations_cardFingerprint_createdAt_idx" ON "authorizations"("cardFingerprint", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "authorizations_status_expiresAt_idx" ON "authorizations"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "captures_processorRef_key" ON "captures"("processorRef");

-- CreateIndex
CREATE INDEX "captures_authorizationId_idx" ON "captures"("authorizationId");

-- CreateIndex
CREATE INDEX "captures_batchId_idx" ON "captures"("batchId");

-- CreateIndex
CREATE INDEX "captures_status_createdAt_idx" ON "captures"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "reversal_intents_processorRef_key" ON "reversal_intents"("processorRef");

-- CreateIndex
CREATE INDEX "reversal_intents_consumedAt_idx" ON "reversal_intents"("consumedAt");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_processorRef_key" ON "refunds"("processorRef");

-- CreateIndex
CREATE INDEX "refunds_captureId_idx" ON "refunds"("captureId");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_batches_merchantId_businessDate_key" ON "settlement_batches"("merchantId", "businessDate");

-- CreateIndex
CREATE INDEX "ledger_transactions_reference_idx" ON "ledger_transactions"("reference");

-- CreateIndex
CREATE INDEX "ledger_transactions_traceId_idx" ON "ledger_transactions"("traceId");

-- CreateIndex
CREATE INDEX "ledger_transactions_createdAt_idx" ON "ledger_transactions"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "ledger_entries_account_currency_idx" ON "ledger_entries"("account", "currency");

-- CreateIndex
CREATE INDEX "ledger_entries_transactionId_idx" ON "ledger_entries"("transactionId");

-- CreateIndex
CREATE INDEX "trace_events_traceId_createdAt_idx" ON "trace_events"("traceId", "createdAt");

-- AddForeignKey
ALTER TABLE "authorizations" ADD CONSTRAINT "authorizations_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "captures" ADD CONSTRAINT "captures_authorizationId_fkey" FOREIGN KEY ("authorizationId") REFERENCES "authorizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "captures" ADD CONSTRAINT "captures_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "settlement_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_batches" ADD CONSTRAINT "settlement_batches_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "ledger_transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

