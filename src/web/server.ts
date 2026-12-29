import http from "node:http";
import { VigilOrchestrator } from "../engine/orchestrator.js";
import { CreateWatchInput, UsagePolicy } from "../types.js";
import { renderDashboardHtml } from "./dashboard.js";

function sendJson(
  res: http.ServerResponse,
  status: number,
  body: unknown
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(payload);
}

async function readJsonBody(
  req: http.IncomingMessage
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 512 * 1024) {
      throw new Error("Request body too large");
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

export function seedDemoWatches(orchestrator: VigilOrchestrator): number {
  const existing = orchestrator.store.listWatches();
  if (existing.length > 0) return 0;

  const demos: CreateWatchInput[] = [
    {
      name: "Fly Sprites Connectors PRs",
      description: "Track new community & partner connectors added to superfly/sprites-connectors",
      sourceType: "github",
      sourceConfig: {
        repo: "superfly/sprites-connectors",
        feed: "pulls",
        state: "open",
      },
      instructions:
        "Alert if any new connector PRs mention Box, Pinecone, WorkOS, Deepgram, Discord, or AI agent tooling.",
      intervalMinutes: 30,
      priority: "high",
      notifyConfig: { boxArchive: true, boxFolderName: "Vigil Findings" },
      createdBy: "seed",
    },
    {
      name: "Fly.io Hack-mas Daily Partners",
      description: "Watch the official Hack-mas page for daily partner challenges and prize updates",
      sourceType: "web",
      sourceConfig: { url: "https://fly.io/hackmas/" },
      instructions:
        "Alert when a new daily partner challenge, judge prize, or submission deadline update appears.",
      intervalMinutes: 60,
      priority: "normal",
      notifyConfig: { boxArchive: true, boxFolderName: "Vigil Findings" },
      createdBy: "seed",
    },
    {
      name: "Hacker News Frontpage (Agents)",
      description: "Low-priority background scan that defers automatically when LLM quota gets tight",
      sourceType: "rss",
      sourceConfig: { url: "https://hnrss.org/frontpage", maxItems: 10 },
      instructions:
        "Alert only if a top post is about AI agent sandboxes, Fly.io Sprites, MCP servers, or personal agents.",
      intervalMinutes: 120,
      priority: "low",
      notifyConfig: { boxArchive: false },
      createdBy: "seed",
    },
  ];

  for (const w of demos) {
    orchestrator.createWatch(w);
  }
  return demos.length;
}

export function createHttpServer(orchestrator: VigilOrchestrator): http.Server {
  const sseClients = new Set<http.ServerResponse>();

  const broadcast = (payload: Record<string, unknown>) => {
    const frame = `data: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  orchestrator.on("change", (evt: Record<string, unknown>) => {
    broadcast(evt);
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const pathname = url.pathname;
    const method = req.method ?? "GET";

    try {
      // Health check
      if (method === "GET" && pathname === "/healthz") {
        return sendJson(res, 200, {
          ok: true,
          service: "vigil",
          onSprite: orchestrator.registry.isRunningOnSprite(),
          now: new Date().toISOString(),
        });
      }

      // Web Dashboard
      if (method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        const html = renderDashboardHtml();
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
        });
        res.end(html);
        return;
      }

      // SSE Stream
      if (method === "GET" && pathname === "/api/events") {
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        });
        res.write(`data: ${JSON.stringify({ event: "connected", at: new Date().toISOString() })}\n\n`);
        sseClients.add(res);
        const keepalive = setInterval(() => {
          try {
            res.write(": keepalive\n\n");
          } catch {
            clearInterval(keepalive);
            sseClients.delete(res);
          }
        }, 20_000);
        req.on("close", () => {
          clearInterval(keepalive);
          sseClients.delete(res);
        });
        return;
      }

      // Full State Snapshot
      if (method === "GET" && pathname === "/api/state") {
        const refreshConnectors = url.searchParams.get("refresh") === "1";
        const connectors = await orchestrator.registry.listAll(refreshConnectors);
        return sendJson(res, 200, {
          now: new Date().toISOString(),
          onSprite: orchestrator.registry.isRunningOnSprite(),
          watches: orchestrator.store.listWatches(),
          queue: orchestrator.store.listQueue(false),
          runs: orchestrator.store.listRuns(40),
          findings: orchestrator.store.listFindings(40),
          usage: orchestrator.store.getUsageSnapshot(),
          connectors,
        });
      }

      // Connectors discovery
      if (method === "GET" && pathname === "/api/connectors") {
        const refresh = url.searchParams.get("refresh") === "1";
        const connectors = await orchestrator.registry.listAll(refresh);
        return sendJson(res, 200, { connectors });
      }

      // Compile natural language watch
      if (method === "POST" && pathname === "/api/watches/compile") {
        const body = await readJsonBody(req);
        const prompt = String(body.prompt ?? "").trim();
        if (!prompt) {
          return sendJson(res, 400, { error: "prompt is required" });
        }
        const watch = await orchestrator.createWatchFromPrompt(prompt, "user");
        return sendJson(res, 201, { watch });
      }

      // Create structured watch
      if (method === "POST" && pathname === "/api/watches") {
        const body = (await readJsonBody(req)) as unknown as CreateWatchInput;
        if (!body.name || !body.sourceType || !body.sourceConfig || !body.instructions) {
          return sendJson(res, 400, {
            error: "name, sourceType, sourceConfig, and instructions are required",
          });
        }
        const watch = orchestrator.createWatch(body);
        return sendJson(res, 201, { watch });
      }

      // Run a tick
      if (method === "POST" && pathname === "/api/tick") {
        const report = await orchestrator.runTick();
        return sendJson(res, 200, { report });
      }

      // Seed demo watches
      if (method === "POST" && pathname === "/api/seed") {
        const count = seedDemoWatches(orchestrator);
        broadcast({ event: "seeded", count });
        return sendJson(res, 200, {
          seeded: count,
          watches: orchestrator.store.listWatches(),
        });
      }

      // Update usage policy / simulated quota pressure
      if (method === "PATCH" && pathname === "/api/usage/policy") {
        const body = (await readJsonBody(req)) as Partial<UsagePolicy>;
        const policy = orchestrator.store.setUsagePolicy(body);
        broadcast({ event: "policy_updated" });
        return sendJson(res, 200, {
          policy,
          usage: orchestrator.store.getUsageSnapshot(),
        });
      }

      // Clear provider cooldowns
      if (method === "POST" && pathname === "/api/usage/clear-cooldowns") {
        orchestrator.store.clearProviderCooldown();
        broadcast({ event: "cooldowns_cleared" });
        return sendJson(res, 200, {
          usage: orchestrator.store.getUsageSnapshot(),
        });
      }

      // Per-watch routes: /api/watches/:id[/run]
      const watchMatch = pathname.match(/^\/api\/watches\/([^/]+)(\/run)?$/);
      if (watchMatch) {
        const watchId = decodeURIComponent(watchMatch[1]);
        const isRun = Boolean(watchMatch[2]);

        if (method === "POST" && isRun) {
          const body = await readJsonBody(req);
          const run = await orchestrator.runWatchNow(watchId, {
            forceEval: body.forceEval !== false,
          });
          return sendJson(res, 200, { run });
        }

        if (method === "PATCH" && !isRun) {
          const body = await readJsonBody(req);
          const updated = orchestrator.store.updateWatch(
            watchId,
            body as Parameters<typeof orchestrator.store.updateWatch>[1]
          );
          if (!updated) return sendJson(res, 404, { error: "Watch not found" });
          broadcast({ event: "watch_updated", watchId });
          return sendJson(res, 200, { watch: updated });
        }

        if (method === "DELETE" && !isRun) {
          const deleted = orchestrator.store.deleteWatch(watchId);
          if (!deleted) return sendJson(res, 404, { error: "Watch not found" });
          broadcast({ event: "watch_deleted", watchId });
          return sendJson(res, 200, { deleted: true });
        }
      }

      // Per-finding routes: /api/findings/:id/(ack|archive-box)
      const findingMatch = pathname.match(
        /^\/api\/findings\/([^/]+)\/(ack|archive-box)$/
      );
      if (findingMatch && method === "POST") {
        const findingId = decodeURIComponent(findingMatch[1]);
        const action = findingMatch[2];
        if (action === "ack") {
          const ok = orchestrator.store.acknowledgeFinding(findingId);
          broadcast({ event: "finding_acked", findingId });
          return sendJson(res, ok ? 200 : 404, { ok });
        }
        if (action === "archive-box") {
          const finding = orchestrator.store
            .listFindings(100)
            .find((f) => f.id === findingId);
          if (!finding) return sendJson(res, 404, { error: "Finding not found" });
          const watch = orchestrator.store.getWatch(finding.watchId);
          if (!watch) return sendJson(res, 404, { error: "Watch not found" });
          const boxRes = await orchestrator.delivery.archiveExistingFindingToBox(
            watch,
            finding
          );
          if (!boxRes.ok) {
            return sendJson(res, 400, { error: boxRes.detail, box: boxRes });
          }
          orchestrator.store.setFindingBoxFile(findingId, boxRes);
          broadcast({ event: "finding_archived", findingId });
          return sendJson(res, 200, { box: boxRes });
        }
      }

      return sendJson(res, 404, { error: `Not found: ${method} ${pathname}` });
    } catch (err) {
      return sendJson(res, 500, {
        error: (err as Error).message || "Internal server error",
      });
    }
  });

  return server;
}
