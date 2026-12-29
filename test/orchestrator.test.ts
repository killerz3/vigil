import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { VigilStore } from "../src/db/store.js";
import { ConnectorRegistry } from "../src/connectors/discovery.js";
import {
  heuristicCompileWatch,
  LlmClient,
  QuotaRateLimitError,
  SignalJudgment,
} from "../src/connectors/llm.js";
import { FetchedSnapshot, SourceFetcher } from "../src/connectors/sources.js";
import { DeliveryClient } from "../src/connectors/delivery.js";
import { VigilOrchestrator } from "../src/engine/orchestrator.js";
import { createHttpServer } from "../src/web/server.js";
import { Watch } from "../src/types.js";

class MockFetcher extends SourceFetcher {
  public snapshots = new Map<string, FetchedSnapshot>();
  public fetchCount = 0;

  constructor(registry: ConnectorRegistry) {
    super(registry);
  }

  override async fetch(watch: Watch): Promise<FetchedSnapshot> {
    this.fetchCount++;
    const snap = this.snapshots.get(watch.id);
    if (!snap) {
      throw new Error(`No mock snapshot for ${watch.id}`);
    }
    return snap;
  }
}

class MockLlm extends LlmClient {
  public calls = 0;
  public nextError: Error | null = null;
  public shouldAlert = true;

  constructor(registry: ConnectorRegistry) {
    super(registry);
  }

  override async judgeChange(params: {
    watchName: string;
  }): Promise<SignalJudgment> {
    this.calls++;
    if (this.nextError) {
      const err = this.nextError;
      this.nextError = null;
      throw err;
    }
    return {
      shouldAlert: this.shouldAlert,
      title: `Alert for ${params.watchName}`,
      summary: "Important change detected.",
      rationale: "Matched user instructions.",
      suggestedAction: "Inspect the update.",
      llm: {
        text: "{}",
        provider: "anthropic",
        model: "claude-3-5-haiku-latest",
        tokensIn: 500,
        tokensOut: 150,
        estimatedCostUsd: 0.001,
        rateLimitRemaining: "39000",
      },
    };
  }
}

test("zero-token fast path skips LLM when SHA-256 snapshot is unchanged", async () => {
  const store = new VigilStore(":memory:");
  const registry = new ConnectorRegistry();
  const fetcher = new MockFetcher(registry);
  const llm = new MockLlm(registry);
  const orchestrator = new VigilOrchestrator({ store, registry, fetcher, llm });

  const w = orchestrator.createWatch({
    name: "Docs Watch",
    sourceType: "web",
    sourceConfig: { url: "https://example.com" },
    instructions: "Alert on pricing changes",
    priority: "normal",
    intervalMinutes: 10,
  });

  fetcher.snapshots.set(w.id, {
    hash: "hash_v1",
    text: "Fly.io Free plan $5/mo",
    sourceUrl: "https://example.com",
    viaConnector: false,
  });

  // First tick sees new content -> calls LLM -> creates finding
  const tick1 = await orchestrator.runTick();
  assert.equal(tick1.alertsCreated, 1);
  assert.equal(llm.calls, 1);

  // Force watch due again with IDENTICAL hash -> must skip LLM (0 tokens!)
  store.updateWatch(w.id, { nextRunAt: new Date(0).toISOString() });
  const tick2 = await orchestrator.runTick();
  assert.equal(tick2.zeroTokenNoChange, 1);
  assert.equal(llm.calls, 1);
  assert.equal(store.getUsageSnapshot().savedZeroTokenChecks, 1);

  store.close();
});

test("usage-aware priority gates defer low/normal watches and drain queue when quota frees up", async () => {
  const store = new VigilStore(":memory:");
  const registry = new ConnectorRegistry();
  const fetcher = new MockFetcher(registry);
  const llm = new MockLlm(registry);
  const orchestrator = new VigilOrchestrator({ store, registry, fetcher, llm });

  const lowWatch = orchestrator.createWatch({
    name: "HN Background",
    sourceType: "rss",
    sourceConfig: { url: "https://hnrss.org/frontpage" },
    instructions: "Alert on Sprites",
    priority: "low",
  });
  const highWatch = orchestrator.createWatch({
    name: "Urgent Repo PRs",
    sourceType: "github",
    sourceConfig: { repo: "superfly/sprites-connectors", feed: "pulls" },
    instructions: "Alert on Box PRs",
    priority: "high",
  });

  fetcher.snapshots.set(lowWatch.id, {
    hash: "low_1",
    text: "New HN post about Fly Sprites",
    sourceUrl: "https://hnrss.org/frontpage",
    viaConnector: false,
  });
  fetcher.snapshots.set(highWatch.id, {
    hash: "high_1",
    text: "PR #42 Add Box upload route",
    sourceUrl: "https://github.com/superfly/sprites-connectors/pulls",
    viaConnector: true,
  });

  // Simulate 75% usage: `low` (>=60%) must defer; `high` (<95%) must run!
  store.setUsagePolicy({ simulatedUsagePct: 75 });
  const tick1 = await orchestrator.runTick();
  assert.equal(tick1.alertsCreated, 1, "high priority watch should run");
  assert.equal(tick1.deferredToQueue, 1, "low priority watch should defer");
  assert.equal(llm.calls, 1);

  const queued = store.listQueue(false);
  assert.equal(queued.length, 1);
  assert.equal(queued[0].watchId, lowWatch.id);
  assert.equal(queued[0].status, "deferred_quota");
  assert.equal(queued[0].snapshotHash, "low_1");

  // Drop usage back to 0% -> the very next tick drains the cached snapshot without refetching
  const fetchesBeforeDrain = fetcher.fetchCount;
  store.setUsagePolicy({ simulatedUsagePct: 0 });
  const tick2 = await orchestrator.runTick();
  assert.equal(tick2.processedQueueItems, 1);
  assert.equal(tick2.alertsCreated, 1);
  assert.equal(
    fetcher.fetchCount,
    fetchesBeforeDrain,
    "should evaluate cached snapshot from queue without re-fetching"
  );
  assert.equal(store.listQueue(false).length, 0);
  const drained = store.listFindings().find((f) => f.watchId === lowWatch.id);
  assert.equal(drained?.sourceUrl, "https://hnrss.org/frontpage");

  // A manual run that succeeds supersedes a deferred snapshot (no duplicate alert later)
  store.setUsagePolicy({ simulatedUsagePct: 75 });
  await orchestrator.runWatchNow(lowWatch.id);
  assert.equal(store.listQueue(false).length, 1);
  store.setUsagePolicy({ simulatedUsagePct: 0 });
  await orchestrator.runWatchNow(lowWatch.id);
  assert.equal(store.listQueue(false).length, 0);

  store.close();
});

test("429 QuotaRateLimitError sets provider cooldown and queues watch safely", async () => {
  const store = new VigilStore(":memory:");
  const registry = new ConnectorRegistry();
  const fetcher = new MockFetcher(registry);
  const llm = new MockLlm(registry);
  const orchestrator = new VigilOrchestrator({ store, registry, fetcher, llm });

  const w = orchestrator.createWatch({
    name: "Rate Limit Watch",
    sourceType: "web",
    sourceConfig: { url: "https://fly.io/hackmas/" },
    instructions: "Alert on new partners",
    priority: "critical",
  });

  fetcher.snapshots.set(w.id, {
    hash: "rl_1",
    text: "New partner announced!",
    sourceUrl: "https://fly.io/hackmas/",
    viaConnector: false,
  });

  llm.nextError = new QuotaRateLimitError({
    provider: "anthropic",
    statusCode: 429,
    retryAfterSeconds: 180,
    remainingHeader: "0",
    message: "429 rate limit exceeded",
  });

  const run = await orchestrator.runWatchNow(w.id);
  assert.equal(run.outcome, "queued_cooldown");
  assert.equal(store.getActiveCooldowns().length, 1);
  assert.equal(store.getActiveCooldowns()[0].provider, "anthropic");
  assert.equal(store.listQueue(false).length, 1);
  assert.equal(store.listQueue(false)[0].status, "deferred_cooldown");

  store.close();
});

test("Box connector archives finding via Sprites gateway without sending Authorization header", async () => {
  const receivedHeaders: Array<http.IncomingHttpHeaders> = [];
  const receivedPaths: string[] = [];

  const mockBoxGateway = http.createServer((req, res) => {
    receivedHeaders.push(req.headers);
    receivedPaths.push(`${req.method} ${req.url}`);
    if (req.url?.startsWith("/2.0/folders/0/items")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ entries: [] }));
      return;
    }
    if (req.method === "POST" && req.url === "/2.0/folders") {
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "folder_999", name: "Vigil Findings" }));
      return;
    }
    if (req.method === "POST" && req.url === "/upload/files/content") {
      res.writeHead(201, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          entries: [{ id: "file_12345", name: "report.md" }],
        })
      );
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });

  await new Promise<void>((resolve) =>
    mockBoxGateway.listen(0, "127.0.0.1", resolve)
  );
  const addr = mockBoxGateway.address() as { port: number };
  process.env.VIGIL_GATEWAY_BOX = `http://127.0.0.1:${addr.port}`;

  try {
    const store = new VigilStore(":memory:");
    const registry = new ConnectorRegistry();
    const delivery = new DeliveryClient(registry);
    const watch = store.createWatch({
      name: "Box Test Watch",
      sourceType: "web",
      sourceConfig: { url: "https://fly.io/hackmas/" },
      instructions: "Archive changes",
      notifyConfig: { boxArchive: true, boxFolderName: "Vigil Findings" },
    });

    const result = await delivery.deliver(watch, {
      title: "New Partner Announced",
      summary: "Box joined Hack-mas with a $1,500 prize.",
      rationale: "Matches Box partner rule",
      suggestedAction: "Build a Box-integrated agent",
      sourceUrl: "https://fly.io/hackmas/",
      diffSummary: "+ Box $1,500",
    });

    assert.equal(result.box?.ok, true);
    assert.equal(result.box?.fileId, "file_12345");
    assert.equal(result.box?.webUrl, "https://app.box.com/file/file_12345");
    // Verify ZERO Authorization header was sent (gateway injects credentials!)
    for (const h of receivedHeaders) {
      assert.equal(h.authorization, undefined);
    }
    assert.ok(receivedPaths.includes("POST /2.0/folders"));
    assert.ok(receivedPaths.includes("POST /upload/files/content"));

    store.close();
  } finally {
    delete process.env.VIGIL_GATEWAY_BOX;
    await new Promise<void>((resolve) => mockBoxGateway.close(() => resolve()));
  }
});

test("heuristicCompileWatch parses GitHub, RSS, priority, interval, and Box flags", () => {
  const gh = heuristicCompileWatch(
    "Watch superfly/sprites-connectors PRs every 15m, high priority, archive to Box"
  );
  assert.equal(gh.sourceType, "github");
  assert.deepEqual(gh.sourceConfig, {
    repo: "superfly/sprites-connectors",
    feed: "pulls",
    state: "open",
  });
  assert.equal(gh.intervalMinutes, 15);
  assert.equal(gh.priority, "high");
  assert.equal(gh.notifyConfig?.boxArchive, true);

  const rss = heuristicCompileWatch(
    "Watch https://hnrss.org/frontpage RSS feed every 2 hours, low priority"
  );
  assert.equal(rss.sourceType, "rss");
  assert.equal(rss.intervalMinutes, 120);
  assert.equal(rss.priority, "low");

  const hourly = heuristicCompileWatch("Watch superfly/flyctl releases every hour");
  assert.equal(hourly.intervalMinutes, 60);
});

test("HTTP server serves dashboard, state, and compile endpoint", async () => {
  const store = new VigilStore(":memory:");
  const orchestrator = new VigilOrchestrator({ store });
  const server = createHttpServer(orchestrator);

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);

    const html = await fetch(`${base}/`);
    assert.equal(html.status, 200);
    assert.ok((await html.text()).includes("Vigil"));

    const compiled = await fetch(`${base}/api/watches/compile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        prompt: "Watch superfly/sprites-connectors releases daily, high priority, archive to Box",
      }),
    });
    assert.equal(compiled.status, 201);
    const { watch } = (await compiled.json()) as { watch: Watch };
    assert.equal(watch.sourceType, "github");
    assert.equal(watch.priority, "high");
    assert.equal(watch.notifyConfig.boxArchive, true);

    const stateRes = await fetch(`${base}/api/state`);
    assert.equal(stateRes.status, 200);
    const state = (await stateRes.json()) as { watches: Watch[] };
    assert.equal(state.watches.length, 1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
  }
});
