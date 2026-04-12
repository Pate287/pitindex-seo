-- CreateTable
CREATE TABLE "BotConfig" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "buyAmountUsd" REAL NOT NULL DEFAULT 1,
    "minMarketCap" REAL NOT NULL DEFAULT 13000,
    "maxMarketCap" REAL NOT NULL DEFAULT 20000,
    "minLiquidityUsd" REAL NOT NULL DEFAULT 5000,
    "maxTokenAgeHours" REAL NOT NULL DEFAULT 24,
    "pollIntervalSec" INTEGER NOT NULL DEFAULT 30,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "SniperTrade" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tokenAddress" TEXT NOT NULL,
    "tokenSymbol" TEXT NOT NULL,
    "tokenName" TEXT NOT NULL,
    "chain" TEXT NOT NULL DEFAULT 'solana',
    "marketCapUsd" REAL NOT NULL,
    "liquidityUsd" REAL NOT NULL,
    "buyAmountUsd" REAL NOT NULL,
    "txId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "TokenBlacklist" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tokenAddress" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "TokenBlacklist_tokenAddress_key" ON "TokenBlacklist"("tokenAddress");
