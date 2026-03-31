# PitIndex SEO — Programmatic Page Engine

**Purpose**: Generates 10K+ programmatic SEO pages for pitindex.com — "best [cut] in [city]" and "BBQ delivery [city]" patterns — powered by Firecrawl data pipeline, AI content generation, and a human review queue dashboard.

**Type**: app (internal tool)

**Status**: active

**URL**: https://pitindex-seo-smokymosii357239999.adaptive.ai

---

## What It Does

Three-tab dashboard:

1. **Pipeline** — Step-by-step controls: seed anchor data → Firecrawl scrape → bulk generate pages
2. **Review Queue** — Human QA interface; approve/reject/edit pages before publish. Low-confidence pages auto-flagged.
3. **Restaurants** — View all restaurant records with pricing, drop availability, and confidence score

## Page Types

| Pattern | URL format | Target keyword | Scale |
|---------|-----------|----------------|-------|
| Cut in City | `/best-[cut]-in-[city]` | "best brisket in Austin" | 6 cuts × 70+ cities = 420–10K |
| Delivery City | `/bbq-delivery/[city]` | "BBQ delivery San Antonio" | 70 TX cities |

## Data Sources

- **Anchor data**: 25 PitIndex restaurants (manual, high confidence) + 70 Texas cities
- **Firecrawl targets**: Texas Monthly BBQ section, Goldbelly TX collection, individual restaurant URLs
- **AI content**: Platform `mcp.promptAgent()` with structured JSON output schema

## Pipeline Workflow

1. Run **Step 1: Seed Anchor Data** (one-time — loads 25 restaurants + 70 cities)
2. Run **Step 2: Scrape** (Texas Monthly first, then Goldbelly, then individual restaurant URLs)
3. Run **Step 3a** for cut-in-city pages (set batch size, click Generate)
4. Run **Step 3b** for delivery city pages
5. Review flagged pages in **Review Queue** tab before publishing to pitindex.com

## Confidence Scoring

- `≥ 0.85` — Auto-approved (3+ restaurants with real pricing data)
- `0.5–0.84` — Auto-flagged for review (1–2 data points)
- `< 0.5` — Auto-flagged for review (no local pricing data)

## Database Models

- **Restaurant**: name, slug, city, pricing per cut, PitIndex vote count, delivery availability, Goldbelly URL
- **TxCity**: Texas cities with region and population
- **Page**: Generated content, SEO metadata, confidence score, review status
- **ScrapeLog**: Firecrawl job history
- **GenerationJob**: Bulk generation job tracking

## Backend Procedures

- `seedAnchorData()` — Seeds 25 restaurants + 70 TX cities (idempotent)
- `scrapeTexasMonthly()` — Firecrawl Texas Monthly BBQ pages
- `scrapeGoldbelly()` — Firecrawl Goldbelly TX BBQ collection
- `scrapeRestaurant({ name, url })` — Firecrawl individual restaurant URL
- `generateCutInCityPage({ cut, citySlug })` — Generate one "best [cut] in [city]" page
- `generateDeliveryCityPage({ citySlug })` — Generate one "BBQ delivery [city]" page
- `bulkGenerateCutPages({ limit })` — Batch generate cut pages
- `bulkGenerateDeliveryPages({ limit })` — Batch generate delivery pages
- `getReviewQueue({ status?, pageType?, limit? })` — Fetch pages for review
- `approvePage({ pageId })` / `rejectPage({ pageId })` — Review actions
- `updatePageContent({ pageId, bodyContent })` — Edit + approve
- `getPageStats()` — Dashboard stats
- `getRestaurants()` / `getScrapeLogs()` — Data views

## Environment Variables

- `FIRECRAWL_API_KEY` — Required for scraping (fc-87fc5cde...)

## Next Steps (not yet built)

- Export approved pages as JSON/MDX for pitindex.com Next.js import
- IndexNow auto-submit on publish
- Sitemap generator
- Comparison page type (`/[restaurant-a]-vs-[restaurant-b]`)
- Goldbelly affiliate link injection on pages where `shipsNationally: true`
