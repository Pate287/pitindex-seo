import { db } from "@/api/db";
import { env } from "@/lib/env";
import { TEXAS_CITIES, BBQ_CUTS, PITINDEX_ANCHOR_RESTAURANTS } from "@/lib/texas-cities";
import { mcp } from "@adaptive-ai/sdk/server";
import FirecrawlApp from "@mendable/firecrawl-js";
import { createHmac } from "crypto";

// ─── Helpers ────────────────────────────────────────────────────────────────

function toSlug(str: string) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function getFirecrawl() {
  const app = new FirecrawlApp({ apiKey: env.FIRECRAWL_API_KEY });
  return app.v1;
}

async function generatePageContent(prompt: string): Promise<string> {
  const result = await mcp.promptAgent({
    message: prompt,
    outputJsonSchema: {
      type: "object",
      properties: {
        content: { type: "string", description: "The generated page content in markdown format" },
      },
      required: ["content"],
    },
  });
  const response = result.response as { content: string };
  return response.content;
}

// ─── Health ──────────────────────────────────────────────────────────────────

export async function health() {
  return {
    status: "ok",
    timestamp: new Date().toISOString(),
    db: await db.$queryRaw`SELECT 1 as result`
      .then(() => "connected")
      .catch(() => "disconnected"),
    env: env.VITE_NODE_ENV,
  };
}

// ─── Seed anchor data ────────────────────────────────────────────────────────

export async function seedAnchorData() {
  let citiesCreated = 0;
  let restaurantsCreated = 0;

  // Seed cities
  for (const city of TEXAS_CITIES) {
    await db.txCity.upsert({
      where: { slug: city.slug },
      update: {},
      create: {
        name: city.name,
        slug: city.slug,
        county: city.county,
        region: city.region,
        population: city.population,
        hasBbqScene: true,
      },
    });
    citiesCreated++;
  }

  // Seed PitIndex anchor restaurants
  for (const r of PITINDEX_ANCHOR_RESTAURANTS) {
    await db.restaurant.upsert({
      where: { slug: r.slug },
      update: {},
      create: {
        name: r.name,
        slug: r.slug,
        city: r.city,
        citySlug: r.citySlug,
        region: r.region,
        brisketPrice: r.brisketPrice ?? null,
        ribsPrice: r.ribsPrice ?? null,
        pulledPorkPrice: r.pulledPorkPrice ?? null,
        turkeyPrice: r.turkeyPrice ?? null,
        sausagePrice: r.sausagePrice ?? null,
        availableForDrop: r.availableForDrop,
        shipsNationally: r.shipsNationally,
        goldbelly_url: r.goldbelly_url ?? null,
        dataSource: "manual",
        dataConfidence: 0.95,
      },
    });
    restaurantsCreated++;
  }

  return { citiesCreated, restaurantsCreated };
}

// ─── Firecrawl Pipeline ───────────────────────────────────────────────────────

export async function scrapeTexasMonthly() {
  const fc = getFirecrawl();

  // Create job
  const job = await db.generationJob.create({
    data: {
      jobType: "scrape",
      status: "running",
      metadata: JSON.stringify({ source: "texasmonthly" }),
    },
  });

  try {
    // Scrape Texas Monthly BBQ rankings page
    const raw = await fc.scrapeUrl("https://www.texasmonthly.com/bbq/", {
      formats: ["markdown", "links"],
    });
    const result = raw as { markdown?: string; links?: string[] };

    // Log the raw data
    await db.scrapeLog.create({
      data: {
        source: "texasmonthly",
        url: "https://www.texasmonthly.com/bbq/",
        status: "success",
        rawData: JSON.stringify({ markdown: result.markdown?.slice(0, 5000), links: result.links?.slice(0, 50) }),
        recordsFound: result.links?.length ?? 0,
      },
    });

    await db.generationJob.update({
      where: { id: job.id },
      data: { status: "done", progress: 1, total: 1 },
    });

    return {
      success: true,
      jobId: job.id,
      markdown: result.markdown?.slice(0, 3000),
      linksFound: result.links?.length ?? 0,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db.generationJob.update({
      where: { id: job.id },
      data: { status: "failed", errorMessage: msg },
    });
    throw err;
  }
}

export async function scrapeRestaurant(input: { name: string; url: string }) {
  const fc = getFirecrawl();

  const job = await db.generationJob.create({
    data: {
      jobType: "scrape",
      status: "running",
      metadata: JSON.stringify({ source: "restaurant", name: input.name, url: input.url }),
    },
  });

  try {
    const raw = await fc.scrapeUrl(input.url, {
      formats: ["markdown"],
    });
    const result = raw as { markdown?: string };

    const log = await db.scrapeLog.create({
      data: {
        source: "restaurant",
        url: input.url,
        status: "success",
        rawData: JSON.stringify({ markdown: result.markdown?.slice(0, 8000) }),
        recordsFound: 1,
      },
    });

    // Try to find existing restaurant and update
    const slug = toSlug(input.name);
    const existing = await db.restaurant.findUnique({ where: { slug } });
    if (existing) {
      await db.restaurant.update({
        where: { slug },
        data: { lastScrapedAt: new Date(), dataSource: "firecrawl" },
      });
    }

    await db.generationJob.update({
      where: { id: job.id },
      data: { status: "done", progress: 1, total: 1 },
    });

    return { success: true, jobId: job.id, logId: log.id, markdown: result.markdown?.slice(0, 2000) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db.generationJob.update({ where: { id: job.id }, data: { status: "failed", errorMessage: msg } });
    throw err;
  }
}

export async function scrapeGoldbelly() {
  const fc = getFirecrawl();

  const job = await db.generationJob.create({
    data: {
      jobType: "scrape",
      status: "running",
      metadata: JSON.stringify({ source: "goldbelly" }),
    },
  });

  try {
    const raw = await fc.scrapeUrl("https://www.goldbelly.com/foods/bbq-ribs-brisket", {
      formats: ["markdown", "links"],
    });
    const result = raw as { markdown?: string; links?: string[] };

    await db.scrapeLog.create({
      data: {
        source: "goldbelly",
        url: "https://www.goldbelly.com/foods/bbq-ribs-brisket",
        status: "success",
        rawData: JSON.stringify({ markdown: result.markdown?.slice(0, 5000) }),
        recordsFound: result.links?.length ?? 0,
      },
    });

    await db.generationJob.update({ where: { id: job.id }, data: { status: "done", progress: 1, total: 1 } });

    return { success: true, jobId: job.id, markdown: result.markdown?.slice(0, 2000) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db.generationJob.update({ where: { id: job.id }, data: { status: "failed", errorMessage: msg } });
    throw err;
  }
}

// ─── Page Generation ──────────────────────────────────────────────────────────

export async function generateCutInCityPage(input: { cut: string; citySlug: string }) {
  const city = await db.txCity.findUnique({ where: { slug: input.citySlug } });
  if (!city) throw new Error(`City not found: ${input.citySlug}`);

  const cutInfo = BBQ_CUTS.find((c) => c.slug === input.cut);
  if (!cutInfo) throw new Error(`Cut not found: ${input.cut}`);

  const slug = `best-${input.cut}-in-${input.citySlug}`;
  const urlPath = `/best-${input.cut}-in-${input.citySlug}`;

  // Check if page already exists
  const existing = await db.page.findUnique({ where: { slug } });
  if (existing) return { existing: true, page: existing };

  // Get restaurants in or near city with this cut priced
  const restaurants = await db.restaurant.findMany({
    where: {
      OR: [
        { citySlug: input.citySlug },
        { region: city.region ?? undefined },
      ],
    },
    take: 10,
    orderBy: { pitindexVoteCount: "desc" },
  });

  // Build data context for AI
  const restData = restaurants
    .filter((r) => {
      const price = r[cutInfo.field as keyof typeof r] as number | null;
      return price !== null;
    })
    .map((r) => ({
      name: r.name,
      city: r.city,
      price: r[cutInfo.field as keyof typeof r],
      availableForDrop: r.availableForDrop,
      shipsNationally: r.shipsNationally,
      goldbelly: r.goldbelly_url,
      rank: r.pitindexRank,
      votes: r.pitindexVoteCount,
    }));

  const dataJson = JSON.stringify({ city: city.name, cut: cutInfo.name, restaurants: restData });

  // Determine confidence: if we have ≥3 restaurants with real data, high confidence
  const confidence = restData.length >= 3 ? 0.85 : restData.length >= 1 ? 0.5 : 0.2;
  const flagged = confidence < 0.6;

  // Generate content with AI
  const bodyContent = await generatePageContent(
    `You are a Texas BBQ expert writing for PitIndex.com, the definitive community-ranked guide to Texas BBQ.

Write a page for the keyword: "best ${cutInfo.name.toLowerCase()} in ${city.name}"

Data you have:
${restData.length > 0 ? restData.map((r) => `- ${r.name} (${r.city}): $${r.price}/lb${r.availableForDrop ? " — available for PitIndex delivery drop" : ""}${r.shipsNationally && r.goldbelly ? " — ships nationally via Goldbelly" : ""}`).join("\n") : "No local pricing data yet — use general Texas BBQ knowledge for this city."}

PitIndex delivery context: PitIndex runs weekly BBQ drop deliveries from Austin to San Antonio ($80 flat fee). Restaurants marked as "available for delivery drop" can be ordered through PitIndex.

Write in a direct, knowledgeable tone — like a BBQ obsessive talking to another BBQ obsessive. No fluff. Structure:

1. Brief intro (2-3 sentences) on ${cutInfo.name} culture in ${city.name}
2. Top picks section with real data where available (highlight price, what makes it special, wait times if known)
3. "Order it delivered" section if any restaurants are available for PitIndex drop OR ship nationally
4. Quick tips (what to order with it, best time to go, etc.)

Keep it under 400 words. Write in markdown. Don't mention AI. Don't say "as an AI." Be specific and local.

Return JSON with a "content" field containing the markdown.`
  );

  const title = `Best ${cutInfo.name} in ${city.name}, TX (${new Date().getFullYear()} Rankings)`;
  const metaDescription = `Ranked by the BBQ community: the best ${cutInfo.name.toLowerCase()} in ${city.name}, Texas. Real prices, wait times, and delivery options. Updated rankings by PitIndex.`;

  const page = await db.page.create({
    data: {
      pageType: "cut-in-city",
      slug,
      urlPath,
      title,
      metaDescription,
      h1: `Best ${cutInfo.name} in ${city.name}`,
      bodyContent,
      dataJson,
      targetKeyword: `best ${cutInfo.name.toLowerCase()} in ${city.name}`,
      cut: input.cut,
      citySlug: input.citySlug,
      status: flagged ? "pending" : "approved",
      confidenceScore: confidence,
      flaggedForReview: flagged,
      flagReason: flagged ? `Only ${restData.length} restaurant(s) with pricing data` : null,
    },
  });

  return { existing: false, page };
}

export async function generateDeliveryCityPage(input: { citySlug: string }) {
  const city = await db.txCity.findUnique({ where: { slug: input.citySlug } });
  if (!city) throw new Error(`City not found: ${input.citySlug}`);

  const slug = `bbq-delivery-${input.citySlug}`;
  const urlPath = `/bbq-delivery/${input.citySlug}`;

  const existing = await db.page.findUnique({ where: { slug } });
  if (existing) return { existing: true, page: existing };

  // Anchor delivery restaurants (always show these)
  const dropRestaurants = PITINDEX_ANCHOR_RESTAURANTS.filter((r) => r.availableForDrop);

  const bodyContent = await generatePageContent(
    `You are writing for PitIndex.com, the community-ranked Texas BBQ guide that runs weekly delivery drops.

Write a page for the keyword: "BBQ delivery ${city.name}"

PitIndex Delivery Drop Service:
- Route: Austin pickup → San Antonio delivery
- Schedule: Wednesday–Saturday weekly
- Flat fee: $80 delivery
- Restaurants available: ${dropRestaurants.map((r) => `${r.name} (${r.city})`).join(", ")}
- Pricing examples: Franklin brisket $42.22/lb, La Barbecue brisket $38.97/lb, Interstellar brisket $51.09/lb

${city.name === "San Antonio" || city.name === "Austin" ? `${city.name} is directly on the PitIndex delivery route.` : `${city.name} is ${city.region} Texas — note that PitIndex currently delivers Austin→San Antonio; suggest the reader check the delivery page for route expansion updates.`}

Write in a direct, practical tone. Structure:
1. What's available for BBQ delivery in ${city.name} (2-3 sentences, honest about what PitIndex covers)
2. PitIndex Drop section: how it works, what's available, pricing, how to order
3. What you get: highlight 2-3 menu items with real prices
4. CTA to book a drop at pitindex.com

Under 350 words. Markdown. No fluff. Be honest about route coverage.

Return JSON with a "content" field containing the markdown.`
  );

  const title = `BBQ Delivery in ${city.name}, TX — PitIndex Drop Service`;
  const metaDescription = `Get legendary Texas BBQ delivered to ${city.name}. PitIndex weekly drop service brings Franklin, La Barbecue, Interstellar BBQ, and Stiles Switch to your door. $80 flat delivery.`;

  const isOnRoute = ["san-antonio", "austin"].includes(input.citySlug);
  const confidence = isOnRoute ? 0.95 : 0.7;

  const page = await db.page.create({
    data: {
      pageType: "delivery-city",
      slug,
      urlPath,
      title,
      metaDescription,
      h1: `BBQ Delivery in ${city.name}`,
      bodyContent,
      dataJson: JSON.stringify({ city: city.name, dropRestaurants }),
      targetKeyword: `BBQ delivery ${city.name}`,
      citySlug: input.citySlug,
      status: "approved",
      confidenceScore: confidence,
      flaggedForReview: false,
    },
  });

  return { existing: false, page };
}

// ─── Bulk generation ─────────────────────────────────────────────────────────

export async function bulkGenerateCutPages(input: { limit?: number }) {
  const limit = input.limit ?? 20;
  const job = await db.generationJob.create({
    data: {
      jobType: "generate",
      status: "running",
      total: limit,
      metadata: JSON.stringify({ type: "cut-in-city" }),
    },
  });

  const cities = await db.txCity.findMany({ take: Math.ceil(limit / BBQ_CUTS.length) });
  const results: Array<{ cut: string; city: string; status: string }> = [];
  let done = 0;

  for (const city of cities) {
    for (const cut of BBQ_CUTS) {
      if (done >= limit) break;
      try {
        const result = await generateCutInCityPage({ cut: cut.slug, citySlug: city.slug });
        results.push({ cut: cut.slug, city: city.slug, status: result.existing ? "existing" : "created" });
      } catch {
        results.push({ cut: cut.slug, city: city.slug, status: "error" });
      }
      done++;
      await db.generationJob.update({ where: { id: job.id }, data: { progress: done } });
    }
    if (done >= limit) break;
  }

  await db.generationJob.update({ where: { id: job.id }, data: { status: "done" } });
  return { jobId: job.id, results, total: done };
}

export async function bulkGenerateDeliveryPages(input: { limit?: number }) {
  const limit = input.limit ?? 10;
  const cities = await db.txCity.findMany({ take: limit });
  const results = [];

  for (const city of cities) {
    try {
      const result = await generateDeliveryCityPage({ citySlug: city.slug });
      results.push({ city: city.slug, status: result.existing ? "existing" : "created" });
    } catch {
      results.push({ city: city.slug, status: "error" });
    }
  }

  return { results, total: results.length };
}

// ─── Review Queue ─────────────────────────────────────────────────────────────

export async function getReviewQueue(input?: { status?: string; pageType?: string; limit?: number }) {
  const where: Record<string, unknown> = {};
  if (input?.status) where.status = input.status;
  else where.flaggedForReview = true;
  if (input?.pageType) where.pageType = input.pageType;

  const pages = await db.page.findMany({
    where,
    orderBy: { confidenceScore: "asc" },
    take: input?.limit ?? 50,
  });

  return pages;
}

export async function approvePage(input: { pageId: string; notes?: string }) {
  return db.page.update({
    where: { id: input.pageId },
    data: {
      status: "approved",
      flaggedForReview: false,
      reviewNotes: input.notes ?? null,
      reviewedAt: new Date(),
    },
  });
}

export async function rejectPage(input: { pageId: string; notes?: string }) {
  return db.page.update({
    where: { id: input.pageId },
    data: {
      status: "rejected",
      reviewNotes: input.notes ?? null,
      reviewedAt: new Date(),
    },
  });
}

export async function updatePageContent(input: { pageId: string; bodyContent: string; title?: string; metaDescription?: string }) {
  return db.page.update({
    where: { id: input.pageId },
    data: {
      bodyContent: input.bodyContent,
      title: input.title,
      metaDescription: input.metaDescription,
      status: "approved",
      flaggedForReview: false,
      reviewedAt: new Date(),
    },
  });
}

export async function getPageStats() {
  const [total, pending, approved, rejected, published, flagged] = await Promise.all([
    db.page.count(),
    db.page.count({ where: { status: "pending" } }),
    db.page.count({ where: { status: "approved" } }),
    db.page.count({ where: { status: "rejected" } }),
    db.page.count({ where: { status: "published" } }),
    db.page.count({ where: { flaggedForReview: true } }),
  ]);

  const byType = await db.page.groupBy({
    by: ["pageType"],
    _count: { id: true },
  });

  const jobs = await db.generationJob.findMany({
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  return { total, pending, approved, rejected, published, flagged, byType, recentJobs: jobs };
}

export async function getRestaurants(input?: { limit?: number; city?: string }) {
  return db.restaurant.findMany({
    where: input?.city ? { citySlug: input.city } : undefined,
    orderBy: { pitindexVoteCount: "desc" },
    take: input?.limit ?? 50,
  });
}

export async function getScrapeLogs(input?: { limit?: number }) {
  return db.scrapeLog.findMany({
    orderBy: { createdAt: "desc" },
    take: input?.limit ?? 20,
  });
}

export async function getPagePreview(input: { pageId: string }) {
  return db.page.findUnique({ where: { id: input.pageId } });
}

// ─── Export / Publish Pipeline ────────────────────────────────────────────────

/**
 * Export all approved pages as a structured JSON payload ready for Next.js
 * static generation import on pitindex.com.
 */
export async function exportApprovedPages(input?: { pageType?: string; limit?: number }) {
  const where: Record<string, unknown> = { status: "approved" };
  if (input?.pageType) where.pageType = input.pageType;

  const pages = await db.page.findMany({
    where,
    orderBy: { createdAt: "asc" },
    ...(input?.limit ? { take: input.limit } : {}),
  });

  const exportedPages = pages.map((p) => ({
    slug: p.slug,
    urlPath: p.urlPath,
    pageType: p.pageType,
    title: p.title,
    metaDescription: p.metaDescription,
    h1: p.h1,
    bodyContent: p.bodyContent,
    targetKeyword: p.targetKeyword,
    cut: p.cut,
    citySlug: p.citySlug,
    confidenceScore: p.confidenceScore,
    dataJson: (() => {
      try {
        return p.dataJson ? (JSON.parse(p.dataJson) as unknown) : null;
      } catch {
        return p.dataJson;
      }
    })(),
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  }));

  return {
    exportedAt: new Date().toISOString(),
    totalPages: exportedPages.length,
    pages: exportedPages,
  };
}

/**
 * Mark pages as published, then notify IndexNow for fast search engine pickup.
 *
 * IndexNow key must be configured in INDEXNOW_KEY env var AND hosted at:
 *   https://pitindex.com/<key>.txt  (file content = the key itself)
 * Get a key at: https://www.indexnow.org/
 */
export async function publishPages(input: { pageIds: string[] }) {
  if (input.pageIds.length === 0) return { published: 0, pageIds: [], indexNowSubmitted: false, indexNowError: null };

  const publishedAt = new Date();

  // Mark all as published
  await db.page.updateMany({
    where: { id: { in: input.pageIds } },
    data: { status: "published", publishedAt },
  });

  // Fetch full records for IndexNow submission
  const publishedPages = await db.page.findMany({
    where: { id: { in: input.pageIds } },
    select: { id: true, urlPath: true },
  });

  // Submit to IndexNow
  const indexNowKey = env.INDEXNOW_KEY;
  const host = "pitindex.com";
  const urls = publishedPages.map((p) => `https://${host}${p.urlPath}`);
  let indexNowSubmitted = false;
  let indexNowError: string | null = null;

  try {
    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host,
        key: indexNowKey,
        keyLocation: `https://${host}/${indexNowKey}.txt`,
        urlList: urls,
      }),
    });

    if (response.ok || response.status === 202) {
      indexNowSubmitted = true;
      // Mark indexNowSubmitted on each page
      await db.page.updateMany({
        where: { id: { in: input.pageIds } },
        data: { indexNowSubmitted: true },
      });
    } else {
      indexNowError = `IndexNow returned ${response.status}: ${await response.text()}`;
    }
  } catch (err) {
    // IndexNow failure doesn't block publish — pages are still marked published
    indexNowError = err instanceof Error ? err.message : String(err);
    console.error("[publishPages] IndexNow submission failed:", indexNowError);
  }

  return {
    published: input.pageIds.length,
    pageIds: input.pageIds,
    indexNowSubmitted,
    indexNowError,
  };
}

/**
 * Generate an XML sitemap for all published pages on pitindex.com.
 */
export async function generateSitemap() {
  const pages = await db.page.findMany({
    where: { status: "published" },
    select: { urlPath: true, updatedAt: true, pageType: true },
    orderBy: { updatedAt: "desc" },
  });

  const urlEntries = pages
    .map((p) => {
      const lastmod = p.updatedAt.toISOString().split("T")[0];
      // cut-in-city pages are higher priority (more search volume)
      const priority = p.pageType === "cut-in-city" ? "0.8" : "0.7";
      return `  <url>
    <loc>https://pitindex.com${p.urlPath}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>${priority}</priority>
  </url>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlEntries}
</urlset>`;

  return { xml, urlCount: pages.length };
}

/**
 * Fetch approved-but-not-yet-published pages (for the Publish tab UI).
 */
export async function getApprovedUnpublished(input?: { limit?: number }) {
  return db.page.findMany({
    where: { status: "approved" },
    orderBy: { createdAt: "asc" },
    take: input?.limit ?? 200,
    select: {
      id: true,
      slug: true,
      urlPath: true,
      title: true,
      pageType: true,
      confidenceScore: true,
      cut: true,
      citySlug: true,
      createdAt: true,
    },
  });
}

// ─── X (Twitter) Integration ──────────────────────────────────────────────────

function percentEncode(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function buildXOAuthHeader(
  method: string,
  url: string,
  apiKey: string,
  apiSecret: string,
  accessToken: string,
  accessTokenSecret: string,
): string {
  const nonce = Math.random().toString(36).substring(2) + Date.now().toString(36);
  const timestamp = Math.floor(Date.now() / 1000).toString();

  const oauthParams: Record<string, string> = {
    oauth_consumer_key: apiKey,
    oauth_nonce: nonce,
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: timestamp,
    oauth_token: accessToken,
    oauth_version: "1.0",
  };

  // Signature base string uses only OAuth params (JSON body is excluded per OAuth 1.0a spec)
  const sortedParams = Object.keys(oauthParams)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(oauthParams[k])}`)
    .join("&");

  const signatureBaseString = [method.toUpperCase(), percentEncode(url), percentEncode(sortedParams)].join("&");
  const signingKey = `${percentEncode(apiSecret)}&${percentEncode(accessTokenSecret)}`;
  const signature = createHmac("sha1", signingKey).update(signatureBaseString).digest("base64");

  oauthParams["oauth_signature"] = signature;

  return (
    "OAuth " +
    Object.keys(oauthParams)
      .sort()
      .map((k) => `${percentEncode(k)}="${percentEncode(oauthParams[k])}"`)
      .join(", ")
  );
}

/**
 * Check whether X credentials are configured.
 */
export async function getXAccountStatus() {
  const { X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET } = env;
  const connected = !!(X_API_KEY && X_API_SECRET && X_ACCESS_TOKEN && X_ACCESS_TOKEN_SECRET);
  return { connected };
}

/**
 * Post a single tweet to X (Twitter).
 * Requires X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET env vars.
 */
export async function postToX(input: { tweetText: string }) {
  const { X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET } = env;

  if (!X_API_KEY || !X_API_SECRET || !X_ACCESS_TOKEN || !X_ACCESS_TOKEN_SECRET) {
    throw new Error(
      "X API credentials not configured. Set X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, and X_ACCESS_TOKEN_SECRET in environment variables.",
    );
  }

  const text = input.tweetText.slice(0, 280); // X character limit
  const apiUrl = "https://api.twitter.com/2/tweets";
  const authHeader = buildXOAuthHeader("POST", apiUrl, X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET);

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`X API error ${response.status}: ${body}`);
  }

  const data = (await response.json()) as { data: { id: string; text: string } };
  return { tweetId: data.data.id, text: data.data.text };
}
