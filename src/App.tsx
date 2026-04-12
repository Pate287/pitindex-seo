import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client as rpc } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";

type Page = {
  id: string;
  pageType: string;
  slug: string;
  urlPath: string;
  title: string;
  metaDescription: string | null;
  bodyContent: string | null;
  targetKeyword: string | null;
  status: string;
  confidenceScore: number;
  flaggedForReview: boolean;
  flagReason: string | null;
  reviewNotes: string | null;
  cut: string | null;
  citySlug: string | null;
  createdAt: Date | string;
};

type Stats = {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  published: number;
  flagged: number;
  byType: Array<{ pageType: string; _count: { id: number } }>;
  recentJobs: Array<{ id: string; jobType: string; status: string; progress: number; total: number; createdAt: Date | string; errorMessage: string | null }>;
};

function StatusBadge({ status }: { status: string }) {
  const variants: Record<string, string> = {
    pending: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
    approved: "bg-green-500/20 text-green-400 border-green-500/30",
    rejected: "bg-red-500/20 text-red-400 border-red-500/30",
    published: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  };
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-medium border ${variants[status] ?? "bg-zinc-700 text-zinc-300"}`}>
      {status}
    </span>
  );
}

function ConfidenceBar({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const color = pct >= 80 ? "bg-green-500" : pct >= 50 ? "bg-yellow-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 bg-zinc-700 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-zinc-400">{pct}%</span>
    </div>
  );
}

function DashboardHeader({ stats }: { stats: Stats }) {
  const metrics = [
    { label: "Total Pages", value: stats.total, color: "text-white" },
    { label: "Pending", value: stats.pending, color: "text-yellow-400" },
    { label: "Approved", value: stats.approved, color: "text-green-400" },
    { label: "Published", value: stats.published, color: "text-blue-400" },
    { label: "Flagged", value: stats.flagged, color: "text-orange-400" },
    { label: "Rejected", value: stats.rejected, color: "text-red-400" },
  ];
  return (
    <div className="grid grid-cols-3 md:grid-cols-6 gap-3 mb-6">
      {metrics.map((m) => (
        <div key={m.label} className="bg-zinc-900 border border-zinc-800 rounded-lg p-3 text-center">
          <div className={`text-2xl font-bold tabular-nums ${m.color}`}>{m.value}</div>
          <div className="text-xs text-zinc-500 mt-0.5">{m.label}</div>
        </div>
      ))}
    </div>
  );
}

function ReviewQueue() {
  const qc = useQueryClient();
  const [selectedPage, setSelectedPage] = useState<Page | null>(null);
  const [editContent, setEditContent] = useState("");
  const [filterStatus, setFilterStatus] = useState("pending");
  const [filterType, setFilterType] = useState("all");

  const { data: pages = [], isLoading } = useQuery({
    queryKey: ["queue", filterStatus, filterType],
    queryFn: () => rpc.getReviewQueue({
      status: filterStatus,
      pageType: filterType === "all" ? undefined : filterType,
      limit: 50,
    }),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => rpc.approvePage({ pageId: id }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["queue"] }); qc.invalidateQueries({ queryKey: ["stats"] }); setSelectedPage(null); },
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => rpc.rejectPage({ pageId: id }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["queue"] }); qc.invalidateQueries({ queryKey: ["stats"] }); setSelectedPage(null); },
  });

  const updateMutation = useMutation({
    mutationFn: (p: { pageId: string; bodyContent: string }) => rpc.updatePageContent(p),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["queue"] }); setSelectedPage(null); },
  });

  const handleSelect = (page: Page) => {
    setSelectedPage(page);
    setEditContent(page.bodyContent ?? "");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" style={{ height: "calc(100vh - 280px)" }}>
      {/* Left: page list */}
      <div className="flex flex-col gap-3">
        <div className="flex gap-2 items-center">
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="bg-zinc-900 border-zinc-700 text-sm h-8 w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-zinc-900 border-zinc-700">
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="bg-zinc-900 border-zinc-700 text-sm h-8 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-zinc-900 border-zinc-700">
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="cut-in-city">Cut in City</SelectItem>
              <SelectItem value="delivery-city">Delivery City</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-xs text-zinc-500">{pages.length} pages</span>
        </div>

        <ScrollArea className="flex-1 border border-zinc-800 rounded-lg">
          {isLoading ? (
            <div className="p-8 text-center text-zinc-500 text-sm">Loading…</div>
          ) : pages.length === 0 ? (
            <div className="p-8 text-center text-zinc-500 text-sm">No pages in this queue</div>
          ) : (
            <div className="divide-y divide-zinc-800">
              {(pages as Page[]).map((page) => (
                <button
                  key={page.id}
                  onClick={() => handleSelect(page)}
                  className={`w-full text-left p-3 hover:bg-zinc-800/50 transition-colors ${selectedPage?.id === page.id ? "bg-zinc-800" : ""}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-zinc-100 truncate">{page.title}</div>
                      <div className="text-xs text-zinc-500 mt-0.5 truncate">{page.targetKeyword}</div>
                      {page.flagReason && (
                        <div className="text-xs text-orange-400 mt-1">⚠ {page.flagReason}</div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <StatusBadge status={page.status} />
                      <ConfidenceBar score={page.confidenceScore} />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </ScrollArea>
      </div>

      {/* Right: editor */}
      <div className="flex flex-col gap-3">
        {selectedPage ? (
          <>
            <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-zinc-400 font-mono">{selectedPage.urlPath}</span>
                <StatusBadge status={selectedPage.status} />
              </div>
              <div className="text-sm font-semibold text-white mb-1">{selectedPage.title}</div>
              {selectedPage.metaDescription && (
                <div className="text-xs text-zinc-400">{selectedPage.metaDescription}</div>
              )}
            </div>

            <Textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              className="flex-1 bg-zinc-900 border-zinc-700 text-zinc-200 text-sm font-mono resize-none min-h-[300px]"
              placeholder="Page content (markdown)..."
            />

            <div className="flex gap-2">
              <Button
                size="sm"
                className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                onClick={() => updateMutation.mutate({ pageId: selectedPage.id, bodyContent: editContent })}
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? "Saving…" : "✓ Save & Approve"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-green-600 text-green-400 hover:bg-green-900/20"
                onClick={() => approveMutation.mutate(selectedPage.id)}
                disabled={approveMutation.isPending}
              >
                Approve as-is
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-red-700 text-red-400 hover:bg-red-900/20"
                onClick={() => rejectMutation.mutate(selectedPage.id)}
                disabled={rejectMutation.isPending}
              >
                Reject
              </Button>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center border border-dashed border-zinc-800 rounded-lg text-zinc-600 text-sm">
            Select a page to review
          </div>
        )}
      </div>
    </div>
  );
}

function PipelineTab() {
  const qc = useQueryClient();
  const [bulkCutLimit, setBulkCutLimit] = useState("20");
  const [bulkDeliveryLimit, setBulkDeliveryLimit] = useState("10");
  const [singleCut, setSingleCut] = useState("brisket");
  const [singleCity, setSingleCity] = useState("austin");
  const [scrapeUrl, setScrapeUrl] = useState("");
  const [scrapeName, setScrapeName] = useState("");
  const [lastResult, setLastResult] = useState<string | null>(null);

  const { data: logs = [] } = useQuery({
    queryKey: ["scrapelogs"],
    queryFn: () => rpc.getScrapeLogs({ limit: 15 }),
    refetchInterval: 5000,
  });

  const seedMutation = useMutation({
    mutationFn: () => rpc.seedAnchorData(),
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ["stats"] }); setLastResult(`✓ Seeded: ${d.citiesCreated} cities, ${d.restaurantsCreated} restaurants`); },
    onError: (e: Error) => setLastResult(`✗ Error: ${e.message}`),
  });

  const scrapeTexasMonthlyMutation = useMutation({
    mutationFn: () => rpc.scrapeTexasMonthly(),
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ["scrapelogs"] }); setLastResult(`✓ Texas Monthly scraped — ${d.linksFound} links found`); },
    onError: (e: Error) => setLastResult(`✗ Error: ${e.message}`),
  });

  const scrapeGoldbellyMutation = useMutation({
    mutationFn: () => rpc.scrapeGoldbelly(),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["scrapelogs"] }); setLastResult("✓ Goldbelly scraped"); },
    onError: (e: Error) => setLastResult(`✗ Error: ${e.message}`),
  });

  const scrapeRestaurantMutation = useMutation({
    mutationFn: () => rpc.scrapeRestaurant({ name: scrapeName, url: scrapeUrl }),
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ["scrapelogs"] }); setLastResult(`✓ Scraped: ${d.markdown?.slice(0, 100)}…`); },
    onError: (e: Error) => setLastResult(`✗ Error: ${e.message}`),
  });

  const bulkCutMutation = useMutation({
    mutationFn: () => rpc.bulkGenerateCutPages({ limit: parseInt(bulkCutLimit) }),
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ["stats"] }); qc.invalidateQueries({ queryKey: ["queue"] }); setLastResult(`✓ Generated ${d.total} cut pages`); },
    onError: (err: Error) => setLastResult(`✗ Error: ${err.message}`),
  });

  const bulkDeliveryMutation = useMutation({
    mutationFn: () => rpc.bulkGenerateDeliveryPages({ limit: parseInt(bulkDeliveryLimit) }),
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ["stats"] }); qc.invalidateQueries({ queryKey: ["queue"] }); setLastResult(`✓ Generated ${d.results.length} delivery pages`); },
    onError: (err: Error) => setLastResult(`✗ Error: ${err.message}`),
  });

  const singlePageMutation = useMutation({
    mutationFn: () => rpc.generateCutInCityPage({ cut: singleCut, citySlug: singleCity }),
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ["stats"] }); qc.invalidateQueries({ queryKey: ["queue"] }); setLastResult(d.existing ? "Page already exists" : `✓ Page created: ${d.page.urlPath}`); },
    onError: (e: Error) => setLastResult(`✗ Error: ${e.message}`),
  });

  const anyLoading = seedMutation.isPending || scrapeTexasMonthlyMutation.isPending || scrapeGoldbellyMutation.isPending || bulkCutMutation.isPending || bulkDeliveryMutation.isPending || singlePageMutation.isPending;

  return (
    <div className="space-y-4">
      {lastResult && (
        <div className={`border rounded-lg p-3 text-sm font-mono ${lastResult.startsWith("✓") ? "bg-green-950/40 border-green-800 text-green-400" : "bg-red-950/40 border-red-800 text-red-400"}`}>
          {lastResult}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Step 1: Seed */}
        <Card className="bg-zinc-900 border-zinc-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-white">Step 1 — Seed Anchor Data</CardTitle>
            <CardDescription className="text-xs text-zinc-500">Load 25 PitIndex restaurants + 70 Texas cities into database</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              size="sm"
              className="w-full bg-orange-600 hover:bg-orange-700 text-white"
              onClick={() => seedMutation.mutate()}
              disabled={seedMutation.isPending}
            >
              {seedMutation.isPending ? "Seeding…" : "🌱 Seed Anchor Data"}
            </Button>
          </CardContent>
        </Card>

        {/* Step 2: Scrape */}
        <Card className="bg-zinc-900 border-zinc-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-white">Step 2 — Firecrawl Scrape</CardTitle>
            <CardDescription className="text-xs text-zinc-500">Pull structured data from Texas Monthly, Goldbelly, or a restaurant URL</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex gap-2">
              <Button size="sm" variant="outline" className="flex-1 border-zinc-700 text-zinc-300 text-xs" onClick={() => scrapeTexasMonthlyMutation.mutate()} disabled={anyLoading}>
                {scrapeTexasMonthlyMutation.isPending ? "Scraping…" : "Texas Monthly"}
              </Button>
              <Button size="sm" variant="outline" className="flex-1 border-zinc-700 text-zinc-300 text-xs" onClick={() => scrapeGoldbellyMutation.mutate()} disabled={anyLoading}>
                {scrapeGoldbellyMutation.isPending ? "Scraping…" : "Goldbelly"}
              </Button>
            </div>
            <Separator className="bg-zinc-800" />
            <div className="space-y-1.5">
              <Input value={scrapeName} onChange={(e) => setScrapeName(e.target.value)} placeholder="Restaurant name" className="h-7 text-xs bg-zinc-800 border-zinc-700 text-zinc-200" />
              <Input value={scrapeUrl} onChange={(e) => setScrapeUrl(e.target.value)} placeholder="https://restaurantwebsite.com" className="h-7 text-xs bg-zinc-800 border-zinc-700 text-zinc-200" />
              <Button size="sm" variant="outline" className="w-full border-zinc-700 text-zinc-300 text-xs h-7" onClick={() => scrapeRestaurantMutation.mutate()} disabled={!scrapeUrl || !scrapeName || anyLoading}>
                {scrapeRestaurantMutation.isPending ? "Scraping…" : "Scrape Restaurant URL"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Step 3a: Generate Cut Pages */}
        <Card className="bg-zinc-900 border-zinc-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-white">Step 3a — Generate Cut Pages</CardTitle>
            <CardDescription className="text-xs text-zinc-500">
              "Best [cut] in [city]" · 6 cuts × 70 cities = 420 pages to start → 10K at full TX scale
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <Label className="text-xs text-zinc-400">Batch size</Label>
                <Input value={bulkCutLimit} onChange={(e) => setBulkCutLimit(e.target.value)} type="number" min="1" max="200" className="h-7 text-xs bg-zinc-800 border-zinc-700 text-zinc-200 mt-1" />
              </div>
              <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => bulkCutMutation.mutate()} disabled={anyLoading}>
                {bulkCutMutation.isPending ? "Generating…" : "Generate"}
              </Button>
            </div>
            <Separator className="bg-zinc-800" />
            <div className="text-xs text-zinc-500 mb-1">Single page test:</div>
            <div className="flex gap-2">
              <Select value={singleCut} onValueChange={setSingleCut}>
                <SelectTrigger className="bg-zinc-800 border-zinc-700 text-xs h-7">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-zinc-900 border-zinc-700">
                  {["brisket", "ribs", "pulled-pork", "turkey", "sausage", "beef-ribs"].map((c) => (
                    <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input value={singleCity} onChange={(e) => setSingleCity(e.target.value)} placeholder="city-slug" className="h-7 text-xs bg-zinc-800 border-zinc-700 text-zinc-200 flex-1" />
              <Button size="sm" variant="outline" className="border-zinc-700 text-zinc-300 h-7 text-xs" onClick={() => singlePageMutation.mutate()} disabled={anyLoading}>
                {singlePageMutation.isPending ? "…" : "Test"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Step 3b: Generate Delivery Pages */}
        <Card className="bg-zinc-900 border-zinc-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-white">Step 3b — Generate Delivery Pages</CardTitle>
            <CardDescription className="text-xs text-zinc-500">
              "BBQ delivery [city]" · direct funnel to PitIndex drop service · $80 delivery fee
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <Label className="text-xs text-zinc-400">Batch size (max 70 cities)</Label>
                <Input value={bulkDeliveryLimit} onChange={(e) => setBulkDeliveryLimit(e.target.value)} type="number" min="1" max="70" className="h-7 text-xs bg-zinc-800 border-zinc-700 text-zinc-200 mt-1" />
              </div>
              <Button size="sm" className="bg-purple-600 hover:bg-purple-700 text-white" onClick={() => bulkDeliveryMutation.mutate()} disabled={anyLoading}>
                {bulkDeliveryMutation.isPending ? "Generating…" : "Generate"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Scrape Logs */}
      <Card className="bg-zinc-900 border-zinc-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-white">Scrape Logs</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-1">
            {            (logs as Array<{ id: string; source: string; url: string; status: string; createdAt: Date | string }>).length === 0 ? (
              <div className="text-xs text-zinc-500 py-2">No scrape logs yet</div>
            ) : (
              (logs as Array<{ id: string; source: string; url: string; status: string; createdAt: Date | string }>).map((log) => (
                <div key={log.id} className="flex items-center gap-3 text-xs py-1 border-b border-zinc-800 last:border-0">
                  <span className={`px-1.5 py-0.5 rounded font-mono ${log.status === "success" ? "bg-green-900/40 text-green-400" : "bg-red-900/40 text-red-400"}`}>
                    {log.status}
                  </span>
                  <span className="text-zinc-400 font-medium">{log.source}</span>
                  <span className="text-zinc-600 truncate flex-1">{log.url}</span>
                  <span className="text-zinc-500 shrink-0">{new Date(log.createdAt).toLocaleTimeString()}</span>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

type ApprovedPage = {
  id: string;
  slug: string;
  urlPath: string;
  title: string;
  pageType: string;
  confidenceScore: number;
  cut: string | null;
  citySlug: string | null;
  createdAt: Date | string;
};

function buildDefaultTweet(pages: ApprovedPage[]): string {
  if (pages.length === 0) return "";
  if (pages.length === 1) {
    const p = pages[0];
    const url = `https://pitindex.com${p.urlPath}`;
    if (p.pageType === "delivery-city") {
      return `BBQ delivery in ${p.citySlug?.replace(/-/g, " ")} is now on PitIndex — get Franklin, La Barbecue & more delivered. ${url}`;
    }
    return `New on PitIndex: best ${p.cut ?? "BBQ"} in ${p.citySlug?.replace(/-/g, " ")} — ranked by the community, real prices. ${url}`;
  }
  const cutCities = pages.filter((p) => p.pageType === "cut-in-city");
  const delivery = pages.filter((p) => p.pageType === "delivery-city");
  const parts: string[] = [];
  if (cutCities.length > 0) parts.push(`${cutCities.length} new "best BBQ" pages`);
  if (delivery.length > 0) parts.push(`${delivery.length} delivery city pages`);
  return `Just published ${parts.join(" + ")} on PitIndex — community-ranked Texas BBQ, real prices and delivery options. pitindex.com`;
}

function PublishTab() {
  const qc = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [publishResult, setPublishResult] = useState<{
    published: number;
    indexNowSubmitted: boolean;
    indexNowError: string | null;
  } | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [sitemapStatus, setSitemapStatus] = useState<string | null>(null);
  const [postToXEnabled, setPostToXEnabled] = useState(false);
  const [tweetText, setTweetText] = useState("");
  const [xPostStatus, setXPostStatus] = useState<string | null>(null);

  const { data: approvedPages = [], isLoading } = useQuery({
    queryKey: ["approved-unpublished"],
    queryFn: () => rpc.getApprovedUnpublished({ limit: 200 }),
  });

  const { data: stats } = useQuery({
    queryKey: ["stats"],
    queryFn: () => rpc.getPageStats(),
  });

  const { data: xStatus } = useQuery({
    queryKey: ["x-account-status"],
    queryFn: () => rpc.getXAccountStatus(),
  });

  const xConnected = (xStatus as { connected: boolean } | undefined)?.connected ?? false;

  const pages = approvedPages as ApprovedPage[];
  const allSelected = pages.length > 0 && selectedIds.size === pages.length;

  function toggleAll() {
    if (allSelected) {
      setSelectedIds(new Set());
      setTweetText("");
    } else {
      const next = new Set(pages.map((p) => p.id));
      setSelectedIds(next);
      setTweetText(buildDefaultTweet(pages));
    }
  }

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      const selectedPages = pages.filter((p) => next.has(p.id));
      setTweetText(buildDefaultTweet(selectedPages));
      return next;
    });
  }

  const xPostMutation = useMutation({
    mutationFn: (text: string) => rpc.postToX({ tweetText: text }),
    onSuccess: (result) => {
      const r = result as { tweetId: string; text: string };
      setXPostStatus(`✓ Posted to X — tweet ID: ${r.tweetId}`);
    },
    onError: (e: Error) => setXPostStatus(`✗ X post failed: ${e.message}`),
  });

  const publishMutation = useMutation({
    mutationFn: (pageIds: string[]) => rpc.publishPages({ pageIds }),
    onSuccess: async (result) => {
      const r = result as { published: number; indexNowSubmitted: boolean; indexNowError: string | null };
      setPublishResult(r);
      setSelectedIds(new Set());
      qc.invalidateQueries({ queryKey: ["approved-unpublished"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      if (postToXEnabled && tweetText.trim()) {
        xPostMutation.mutate(tweetText.trim());
      }
    },
  });

  async function handleExport() {
    setExportStatus("Exporting…");
    try {
      const data = await rpc.exportApprovedPages();
      const d = data as { exportedAt: string; totalPages: number; pages: unknown[] };
      const json = JSON.stringify(d, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const date = new Date().toISOString().split("T")[0];
      a.href = url;
      a.download = `pitindex-pages-export-${date}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setExportStatus(`✓ Exported ${d.totalPages} pages`);
    } catch (err) {
      setExportStatus(`✗ Export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleSitemap() {
    setSitemapStatus("Generating…");
    try {
      const data = await rpc.generateSitemap();
      const d = data as { xml: string; urlCount: number };
      const blob = new Blob([d.xml], { type: "application/xml" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "sitemap.xml";
      a.click();
      URL.revokeObjectURL(url);
      setSitemapStatus(`✓ Sitemap generated with ${d.urlCount} URL${d.urlCount !== 1 ? "s" : ""}`);
    } catch (err) {
      setSitemapStatus(`✗ Sitemap failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const publishedCount = (stats as Stats | undefined)?.published ?? 0;

  return (
    <div className="space-y-4">
      {/* Section A: JSON Export */}
      <Card className="bg-zinc-900 border-zinc-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-white">Export Approved Pages</CardTitle>
          <CardDescription className="text-xs text-zinc-500">
            Download a JSON file with all approved pages — ready to import into pitindex.com Next.js
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-3">
            <Button
              size="sm"
              className="bg-orange-600 hover:bg-orange-700 text-white"
              onClick={() => void handleExport()}
            >
              ↓ Export Approved Pages to JSON
            </Button>
            {exportStatus && (
              <span className={`text-xs font-mono ${exportStatus.startsWith("✓") ? "text-green-400" : exportStatus === "Exporting…" ? "text-zinc-400" : "text-red-400"}`}>
                {exportStatus}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500">
            JSON export includes: slug, urlPath, title, metaDescription, h1, bodyContent (markdown), targetKeyword, dataJson, and all SEO fields.
          </p>
        </CardContent>
      </Card>

      {/* Section B: Mark as Published */}
      <Card className="bg-zinc-900 border-zinc-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-white">Mark as Published</CardTitle>
          <CardDescription className="text-xs text-zinc-500">
            After pages are live on pitindex.com, mark them published here. This submits URLs to IndexNow for fast indexing.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {publishResult && (
            <div className={`border rounded-lg p-3 text-sm font-mono space-y-1 ${publishResult.published > 0 ? "bg-green-950/40 border-green-800 text-green-400" : "bg-zinc-800 border-zinc-700 text-zinc-300"}`}>
              <div>✓ Marked {publishResult.published} page{publishResult.published !== 1 ? "s" : ""} as published</div>
              {publishResult.indexNowSubmitted && (
                <div className="text-xs opacity-80">✓ IndexNow: URLs submitted for fast crawl</div>
              )}
              {publishResult.indexNowError && (
                <div className="text-xs text-yellow-400">⚠ IndexNow: {publishResult.indexNowError}</div>
              )}
              {!publishResult.indexNowSubmitted && !publishResult.indexNowError && (
                <div className="text-xs text-zinc-400">IndexNow: skipped (placeholder key — update INDEXNOW_KEY in env)</div>
              )}
            </div>
          )}

          {isLoading ? (
            <div className="text-xs text-zinc-500 py-4 text-center">Loading…</div>
          ) : pages.length === 0 ? (
            <div className="text-xs text-zinc-500 py-4 text-center">No approved pages waiting to be published</div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-zinc-300">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={toggleAll}
                    className="border-zinc-600"
                  />
                  Select all ({pages.length})
                </label>
                <Button
                  size="sm"
                  className="bg-blue-600 hover:bg-blue-700 text-white"
                  onClick={() => publishMutation.mutate(Array.from(selectedIds))}
                  disabled={selectedIds.size === 0 || publishMutation.isPending}
                >
                  {publishMutation.isPending
                    ? "Publishing…"
                    : `Publish Selected (${selectedIds.size})`}
                </Button>
              </div>

              <ScrollArea className="h-64 border border-zinc-800 rounded-lg">
                <div className="divide-y divide-zinc-800">
                  {pages.map((page) => (
                    <label
                      key={page.id}
                      className="flex items-start gap-3 px-3 py-2.5 hover:bg-zinc-800/40 cursor-pointer"
                    >
                      <Checkbox
                        checked={selectedIds.has(page.id)}
                        onCheckedChange={() => toggleOne(page.id)}
                        className="border-zinc-600 mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium text-zinc-200 truncate">{page.title}</div>
                        <div className="text-xs text-zinc-500 font-mono mt-0.5">{page.urlPath}</div>
                      </div>
                      <span className={`text-xs px-1.5 py-0.5 rounded shrink-0 ${
                        page.pageType === "cut-in-city"
                          ? "bg-orange-900/40 text-orange-400"
                          : "bg-purple-900/40 text-purple-400"
                      }`}>
                        {page.pageType === "cut-in-city" ? "cut" : "delivery"}
                      </span>
                    </label>
                  ))}
                </div>
              </ScrollArea>
            </>
          )}
        </CardContent>
      </Card>

      {/* Section C: Sitemap */}
      <Card className="bg-zinc-900 border-zinc-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-white">Sitemap</CardTitle>
          <CardDescription className="text-xs text-zinc-500">
            Generate an XML sitemap for all published pages — submit to Google Search Console
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-3">
            <Button
              size="sm"
              variant="outline"
              className="border-zinc-600 text-zinc-300 hover:bg-zinc-800"
              onClick={() => void handleSitemap()}
            >
              ↓ Generate sitemap.xml
            </Button>
            {sitemapStatus && (
              <span className={`text-xs font-mono ${sitemapStatus.startsWith("✓") ? "text-green-400" : sitemapStatus === "Generating…" ? "text-zinc-400" : "text-red-400"}`}>
                {sitemapStatus}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500">
            {publishedCount > 0
              ? `${publishedCount} published page${publishedCount !== 1 ? "s" : ""} will be included.`
              : "No published pages yet — publish pages above first."}
            {" "}Upload sitemap.xml to pitindex.com/public and submit to{" "}
            <a
              href="https://search.google.com/search-console"
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-400 underline"
            >
              Google Search Console
            </a>.
          </p>
        </CardContent>
      </Card>

      {/* Section D: Post to X */}
      <Card className="bg-zinc-900 border-zinc-800">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm text-white">Post to X</CardTitle>
              <CardDescription className="text-xs text-zinc-500">
                Auto-tweet when publishing pages — drives traffic and social signals
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${xConnected ? "bg-green-900/30 border-green-700 text-green-400" : "bg-zinc-800 border-zinc-700 text-zinc-500"}`}>
                {xConnected ? "Connected" : "Not configured"}
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {!xConnected ? (
            <div className="bg-zinc-800/60 border border-zinc-700 rounded-lg p-3 space-y-1.5">
              <p className="text-xs text-zinc-400 font-medium">To connect your X account:</p>
              <ol className="text-xs text-zinc-500 space-y-1 list-decimal list-inside">
                <li>Go to developer.x.com and create an app with Read + Write permissions</li>
                <li>Generate Access Token & Secret under "Keys and tokens"</li>
                <li>Add to environment variables: <code className="text-zinc-300 bg-zinc-700 px-1 rounded">X_API_KEY</code>, <code className="text-zinc-300 bg-zinc-700 px-1 rounded">X_API_SECRET</code>, <code className="text-zinc-300 bg-zinc-700 px-1 rounded">X_ACCESS_TOKEN</code>, <code className="text-zinc-300 bg-zinc-700 px-1 rounded">X_ACCESS_TOKEN_SECRET</code></li>
              </ol>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={postToXEnabled}
                  onCheckedChange={(v) => setPostToXEnabled(!!v)}
                  className="border-zinc-600"
                />
                <span className="text-xs text-zinc-300">Post to X after publishing selected pages</span>
              </label>

              {postToXEnabled && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs text-zinc-400">Tweet text</Label>
                    <span className={`text-xs font-mono ${tweetText.length > 260 ? "text-red-400" : "text-zinc-500"}`}>
                      {tweetText.length}/280
                    </span>
                  </div>
                  <Textarea
                    value={tweetText}
                    onChange={(e) => setTweetText(e.target.value)}
                    rows={3}
                    placeholder="Select pages above to auto-generate tweet text, or write your own…"
                    className="bg-zinc-800 border-zinc-700 text-zinc-200 text-xs font-mono resize-none"
                  />
                  <p className="text-xs text-zinc-600">
                    Tweet fires automatically after the Publish button. Select pages first to generate a preview.
                  </p>
                </div>
              )}

              {/* Manual post */}
              <Separator className="bg-zinc-800" />
              <div className="space-y-2">
                <p className="text-xs text-zinc-500">Or post a standalone tweet now:</p>
                <div className="flex gap-2">
                  <Textarea
                    id="manual-tweet"
                    rows={2}
                    placeholder="Write a tweet…"
                    className="flex-1 bg-zinc-800 border-zinc-700 text-zinc-200 text-xs font-mono resize-none"
                    onChange={(e) => {
                      const el = e.currentTarget;
                      el.dataset.value = e.target.value;
                    }}
                  />
                  <Button
                    size="sm"
                    className="self-end bg-zinc-700 hover:bg-zinc-600 text-white shrink-0"
                    disabled={xPostMutation.isPending}
                    onClick={() => {
                      const el = document.getElementById("manual-tweet") as HTMLTextAreaElement | null;
                      const text = el?.value?.trim();
                      if (text) xPostMutation.mutate(text);
                    }}
                  >
                    {xPostMutation.isPending ? "Posting…" : "Post"}
                  </Button>
                </div>
              </div>

              {xPostStatus && (
                <div className={`text-xs font-mono px-3 py-2 rounded border ${xPostStatus.startsWith("✓") ? "bg-green-950/40 border-green-800 text-green-400" : "bg-red-950/40 border-red-800 text-red-400"}`}>
                  {xPostStatus}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function RestaurantsTab() {
  const { data: restaurants = [] } = useQuery({
    queryKey: ["restaurants"],
    queryFn: () => rpc.getRestaurants({ limit: 30 }),
  });

  return (
    <div className="space-y-3">
      <div className="text-xs text-zinc-500">{(restaurants as unknown[]).length} restaurants in database (run Step 1 to populate)</div>
      <div className="border border-zinc-800 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-zinc-900 border-b border-zinc-800">
            <tr>
              <th className="text-left px-3 py-2 text-zinc-400 font-medium">Restaurant</th>
              <th className="text-left px-3 py-2 text-zinc-400 font-medium">City</th>
              <th className="text-right px-3 py-2 text-zinc-400 font-medium">Brisket</th>
              <th className="text-right px-3 py-2 text-zinc-400 font-medium">Ribs</th>
              <th className="text-center px-3 py-2 text-zinc-400 font-medium">Drop</th>
              <th className="text-center px-3 py-2 text-zinc-400 font-medium">Ships</th>
              <th className="text-right px-3 py-2 text-zinc-400 font-medium">Confidence</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {(restaurants as Array<{ id: string; name: string; city: string; brisketPrice: number | null; ribsPrice: number | null; availableForDrop: boolean; shipsNationally: boolean; dataConfidence: number }>).map((r) => (
              <tr key={r.id} className="hover:bg-zinc-800/30">
                <td className="px-3 py-2 text-zinc-200 font-medium">{r.name}</td>
                <td className="px-3 py-2 text-zinc-400">{r.city}</td>
                <td className="px-3 py-2 text-right text-zinc-300">{r.brisketPrice ? `$${r.brisketPrice}/lb` : "—"}</td>
                <td className="px-3 py-2 text-right text-zinc-300">{r.ribsPrice ? `$${r.ribsPrice}/lb` : "—"}</td>
                <td className="px-3 py-2 text-center text-green-400">{r.availableForDrop ? "✓" : <span className="text-zinc-600">—</span>}</td>
                <td className="px-3 py-2 text-center text-blue-400">{r.shipsNationally ? "✓" : <span className="text-zinc-600">—</span>}</td>
                <td className="px-3 py-2 text-right"><ConfidenceBar score={r.dataConfidence} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function App() {
  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ["stats"],
    queryFn: () => rpc.getPageStats(),
    refetchInterval: 10000,
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-white">
      <div className="border-b border-zinc-800 bg-zinc-900">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div>
            <h1 className="text-base font-bold text-white tracking-tight">
              PitIndex <span className="text-orange-500">SEO</span>
            </h1>
            <p className="text-xs text-zinc-500">Programmatic page engine · pitindex.com</p>
          </div>
          <div className="flex items-center gap-1 text-xs text-zinc-500">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse inline-block" />
            <span>Pipeline ready</span>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6">
        {!statsLoading && stats && <DashboardHeader stats={stats as Stats} />}

        <Tabs defaultValue="pipeline">
          <TabsList className="bg-zinc-900 border border-zinc-800 mb-4">
            <TabsTrigger value="pipeline" className="data-[state=active]:bg-zinc-800 data-[state=active]:text-white text-zinc-400 text-sm">
              Pipeline
            </TabsTrigger>
            <TabsTrigger value="review" className="data-[state=active]:bg-zinc-800 data-[state=active]:text-white text-zinc-400 text-sm">
              Review Queue {stats && (stats as Stats).pending > 0 ? `(${(stats as Stats).pending})` : ""}
            </TabsTrigger>
            <TabsTrigger value="restaurants" className="data-[state=active]:bg-zinc-800 data-[state=active]:text-white text-zinc-400 text-sm">
              Restaurants
            </TabsTrigger>
            <TabsTrigger value="publish" className="data-[state=active]:bg-zinc-800 data-[state=active]:text-white text-zinc-400 text-sm">
              Publish {stats && (stats as Stats).approved > 0 ? `(${(stats as Stats).approved})` : ""}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="pipeline">
            <PipelineTab />
          </TabsContent>

          <TabsContent value="review">
            <ReviewQueue />
          </TabsContent>

          <TabsContent value="restaurants">
            <RestaurantsTab />
          </TabsContent>

          <TabsContent value="publish">
            <PublishTab />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
