-- CreateTable
CREATE TABLE "Restaurant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "citySlug" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "website" TEXT,
    "hoursOpen" TEXT,
    "hoursClose" TEXT,
    "hoursDays" TEXT,
    "waitTimeTypical" TEXT,
    "reservations" BOOLEAN NOT NULL DEFAULT false,
    "onlineOrdering" BOOLEAN NOT NULL DEFAULT false,
    "shipsNationally" BOOLEAN NOT NULL DEFAULT false,
    "goldbelly_url" TEXT,
    "cashOnly" BOOLEAN NOT NULL DEFAULT false,
    "pitType" TEXT,
    "woodType" TEXT,
    "parking" TEXT,
    "seating" TEXT,
    "yelpStars" REAL,
    "yelpReviewCount" INTEGER,
    "googleStars" REAL,
    "googleReviewCount" INTEGER,
    "texasMonthlyRank" INTEGER,
    "texasMonthlyYear" INTEGER,
    "michelinStarred" BOOLEAN NOT NULL DEFAULT false,
    "brisketPrice" REAL,
    "ribsPrice" REAL,
    "pulledPorkPrice" REAL,
    "turkeyPrice" REAL,
    "sausagePrice" REAL,
    "signatureItem" TEXT,
    "mustOrder" TEXT,
    "sides" TEXT,
    "priceTier" TEXT,
    "pitindexVoteCount" INTEGER NOT NULL DEFAULT 0,
    "pitindexRank" INTEGER,
    "availableForDrop" BOOLEAN NOT NULL DEFAULT false,
    "dataSource" TEXT,
    "dataConfidence" REAL NOT NULL DEFAULT 0,
    "lastScrapedAt" DATETIME
);

-- CreateTable
CREATE TABLE "TxCity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "county" TEXT,
    "region" TEXT,
    "population" INTEGER,
    "hasBbqScene" BOOLEAN NOT NULL DEFAULT true
);

-- CreateTable
CREATE TABLE "Page" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "pageType" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "urlPath" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "metaDescription" TEXT,
    "h1" TEXT,
    "bodyContent" TEXT,
    "dataJson" TEXT,
    "targetKeyword" TEXT,
    "secondaryKeywords" TEXT,
    "internalLinks" TEXT,
    "cut" TEXT,
    "citySlug" TEXT,
    "restaurantId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewNotes" TEXT,
    "reviewedAt" DATETIME,
    "reviewedBy" TEXT,
    "confidenceScore" REAL NOT NULL DEFAULT 0,
    "flaggedForReview" BOOLEAN NOT NULL DEFAULT false,
    "flagReason" TEXT,
    "publishedAt" DATETIME,
    "indexNowSubmitted" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "Page_citySlug_fkey" FOREIGN KEY ("citySlug") REFERENCES "TxCity" ("slug") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Page_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ScrapeLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "restaurantId" TEXT,
    "recordsFound" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "rawData" TEXT,
    CONSTRAINT "ScrapeLog_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GenerationJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "jobType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "metadata" TEXT
);

-- CreateIndex
CREATE UNIQUE INDEX "Restaurant_slug_key" ON "Restaurant"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "TxCity_name_key" ON "TxCity"("name");

-- CreateIndex
CREATE UNIQUE INDEX "TxCity_slug_key" ON "TxCity"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Page_slug_key" ON "Page"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Page_urlPath_key" ON "Page"("urlPath");
