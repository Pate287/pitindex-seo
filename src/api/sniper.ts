import { exec } from "child_process";
import { promisify } from "util";
import { db } from "@/api/db";

const execAsync = promisify(exec);

// ─── DexScreener types ────────────────────────────────────────────────────────

interface DexPair {
  chainId: string;
  pairAddress: string;
  baseToken: {
    address: string;
    name: string;
    symbol: string;
  };
  quoteToken: {
    address: string;
    symbol: string;
  };
  fdv?: number;
  marketCap?: number;
  liquidity?: {
    usd?: number;
  };
  pairCreatedAt?: number;
}

interface DexProfileToken {
  chainId: string;
  tokenAddress: string;
}

// ─── State ────────────────────────────────────────────────────────────────────

let loopTimer: ReturnType<typeof setTimeout> | null = null;
let lastScanAt: Date | null = null;
let tradesTotal = 0;
let tradesSuccess = 0;

export function getBotStats() {
  return { lastScanAt, tradesTotal, tradesSuccess };
}

// ─── DexScreener helpers ──────────────────────────────────────────────────────

async function fetchPairsForAddress(tokenAddress: string): Promise<DexPair[]> {
  const url = `https://api.dexscreener.com/dex/tokens/${tokenAddress}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return [];
  const data = (await res.json()) as { pairs?: DexPair[] };
  return data.pairs ?? [];
}

async function fetchLatestTokenProfiles(): Promise<DexProfileToken[]> {
  const url = "https://api.dexscreener.com/token-profiles/latest/v1";
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return [];
  const data = (await res.json()) as DexProfileToken[] | { pairs?: DexProfileToken[] };
  if (Array.isArray(data)) return data;
  return [];
}

// ─── Filter logic ─────────────────────────────────────────────────────────────

function isInRange(
  pair: DexPair,
  minMC: number,
  maxMC: number,
  minLiq: number,
  maxAgeHours: number
): boolean {
  const mc = pair.fdv ?? pair.marketCap ?? 0;
  const liq = pair.liquidity?.usd ?? 0;

  if (mc < minMC || mc > maxMC) return false;
  if (liq < minLiq) return false;

  if (pair.pairCreatedAt) {
    const ageMs = Date.now() - pair.pairCreatedAt;
    const ageHours = ageMs / (1000 * 60 * 60);
    if (ageHours > maxAgeHours) return false;
  }

  return true;
}

// ─── Swap execution ───────────────────────────────────────────────────────────

async function executeBuy(
  tokenAddress: string,
  symbol: string,
  amountUsd: number
): Promise<{ txId: string | null; error: string | null }> {
  try {
    const cmd = `minara swap -s buy -t ${tokenAddress} -a ${amountUsd} -y`;
    const { stdout, stderr } = await execAsync(cmd, { timeout: 60000 });
    const combined = stdout + stderr;

    // Parse transaction ID from output
    const txMatch = combined.match(/(?:Transaction ID|tx[_\-]id|txid)[:\s]+([a-zA-Z0-9_\-]{20,})/i);
    const txId = txMatch ? txMatch[1] : null;

    console.log(`[sniper] Bought ${symbol} (${tokenAddress}) for $${amountUsd}. TX: ${txId ?? "unknown"}`);
    return { txId, error: null };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[sniper] Buy failed for ${tokenAddress}: ${message}`);
    return { txId: null, error: message };
  }
}

// ─── Main scan ────────────────────────────────────────────────────────────────

async function scanAndBuy(): Promise<void> {
  const config = await db.botConfig.findUnique({ where: { id: 1 } });
  if (!config || !config.enabled) return;

  lastScanAt = new Date();
  console.log(`[sniper] Scanning for Solana memecoins in MC range $${config.minMarketCap}–$${config.maxMarketCap}...`);

  // Fetch latest token profiles from DexScreener
  let profiles: DexProfileToken[] = [];
  try {
    profiles = await fetchLatestTokenProfiles();
  } catch (err) {
    console.error("[sniper] Failed to fetch token profiles:", err);
    return;
  }

  // Only Solana tokens
  const solanaProfiles = profiles.filter((p) => p.chainId === "solana");
  if (solanaProfiles.length === 0) {
    console.log("[sniper] No Solana profiles found in latest batch.");
    return;
  }

  // Get existing trades and blacklist to avoid re-buying
  const [existingTrades, blacklist] = await Promise.all([
    db.sniperTrade.findMany({ select: { tokenAddress: true } }),
    db.tokenBlacklist.findMany({ select: { tokenAddress: true } }),
  ]);
  const alreadyBought = new Set(existingTrades.map((t) => t.tokenAddress));
  const blacklisted = new Set(blacklist.map((b) => b.tokenAddress));

  for (const profile of solanaProfiles) {
    const addr = profile.tokenAddress;
    if (alreadyBought.has(addr) || blacklisted.has(addr)) continue;

    let pairs: DexPair[] = [];
    try {
      pairs = await fetchPairsForAddress(addr);
    } catch {
      continue;
    }

    // Find the best Solana pair for this token
    const solanaPairs = pairs.filter((p) => p.chainId === "solana" && p.baseToken.address === addr);
    const matching = solanaPairs.find((p) =>
      isInRange(p, config.minMarketCap, config.maxMarketCap, config.minLiquidityUsd, config.maxTokenAgeHours)
    );

    if (!matching) continue;

    const mc = matching.fdv ?? matching.marketCap ?? 0;
    const liq = matching.liquidity?.usd ?? 0;
    const symbol = matching.baseToken.symbol;
    const name = matching.baseToken.name;

    console.log(`[sniper] Hit: ${symbol} (${addr}) MC=$${mc.toFixed(0)} Liq=$${liq.toFixed(0)}`);

    // Record as pending
    const trade = await db.sniperTrade.create({
      data: {
        tokenAddress: addr,
        tokenSymbol: symbol,
        tokenName: name,
        chain: "solana",
        marketCapUsd: mc,
        liquidityUsd: liq,
        buyAmountUsd: config.buyAmountUsd,
        status: "pending",
      },
    });

    tradesTotal++;

    // Execute the buy
    const { txId, error } = await executeBuy(addr, symbol, config.buyAmountUsd);

    if (error) {
      await db.sniperTrade.update({
        where: { id: trade.id },
        data: { status: "failed", error },
      });
    } else {
      tradesSuccess++;
      await db.sniperTrade.update({
        where: { id: trade.id },
        data: { status: "success", txId },
      });
    }

    // Mark as seen so we don't retry this session
    alreadyBought.add(addr);
  }
}

// ─── Loop management ──────────────────────────────────────────────────────────

async function scheduleNextScan(): Promise<void> {
  try {
    await scanAndBuy();
  } catch (err) {
    console.error("[sniper] Unexpected scan error:", err);
  }

  // Re-read interval in case config changed
  const config = await db.botConfig.findUnique({ where: { id: 1 } }).catch(() => null);
  const intervalMs = (config?.pollIntervalSec ?? 30) * 1000;

  loopTimer = setTimeout(scheduleNextScan, intervalMs);
}

export function startSniperLoop(): void {
  if (loopTimer) return; // already running
  console.log("[sniper] Sniper loop started.");
  void scheduleNextScan();
}

export function stopSniperLoop(): void {
  if (loopTimer) {
    clearTimeout(loopTimer);
    loopTimer = null;
    console.log("[sniper] Sniper loop stopped.");
  }
}
