import readline from "node:readline";
import { VigilOrchestrator } from "../engine/orchestrator.js";
import { CreateWatchInput, Priority, SourceConfig, SourceType } from "../types.js";

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: "ask_vigil",
    description:
      "Register a background watch from plain English (e.g. 'Watch superfly/sprites-connectors PRs every 30m, high priority, archive to Box'). Replaces ad-hoc cron scripts with Vigil's usage-aware queue.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description: "Plain-English description of what to watch, how often, priority, and where to alert/archive.",
        },
      },
      required: ["prompt"],
    },
  },
  {
    name: "add_watch",
    description:
      "Create a declarative watch directly (github, web, rss, or json) managed by Vigil's usage-aware priority queue.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        sourceType: { type: "string", enum: ["github", "web", "rss", "json"] },
        sourceConfig: {
          type: "object",
          description:
            "github: {repo, feed:'issues'|'pulls'|'releases'|'commits'}; web/rss/json: {url}",
        },
        instructions: {
          type: "string",
          description: "Criteria for distinguishing high-signal changes from noise.",
        },
        intervalMinutes: { type: "number", default: 30 },
        priority: {
          type: "string",
          enum: ["critical", "high", "normal", "low"],
          default: "normal",
        },
        discordChannelId: { type: "string" },
        agentmailTo: { type: "string" },
        boxArchive: { type: "boolean", default: false },
      },
      required: ["name", "sourceType", "sourceConfig", "instructions"],
    },
  },
  {
    name: "list_watches",
    description: "List all registered watches, their priority, schedule, and current status.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "run_watch",
    description: "Run a specific watch immediately (respecting usage gates).",
    inputSchema: {
      type: "object",
      properties: {
        watchId: { type: "string" },
        forceEval: { type: "boolean", default: true },
      },
      required: ["watchId"],
    },
  },
  {
    name: "run_tick",
    description: "Execute one orchestrator tick: drain eligible queued watches and check due watches.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "queue_status",
    description: "Inspect watches currently deferred in the usage/quota priority queue.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "usage_status",
    description:
      "Get rolling hourly/daily LLM token & cost usage, active 429 cooldowns, and which priority tiers are currently allowed vs queued.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_findings",
    description: "List recent high-signal alerts produced by Vigil (including Box archive URLs).",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", default: 20 } },
    },
  },
  {
    name: "list_connectors",
    description:
      "Check live Fly.io Sprites Connector status (Anthropic, OpenRouter, OpenAI, Codex, GitHub, Discord, AgentMail, Box).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "set_watch_status",
    description: "Pause, resume, or delete a watch by ID.",
    inputSchema: {
      type: "object",
      properties: {
        watchId: { type: "string" },
        action: { type: "string", enum: ["pause", "resume", "delete"] },
      },
      required: ["watchId", "action"],
    },
  },
];

function writeMessage(msg: Record<string, unknown>): void {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

export async function startMcpServer(
  orchestrator: VigilOrchestrator
): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let req: JsonRpcRequest;
    try {
      req = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      return;
    }

    // Notifications have no id
    if (req.id === undefined || req.id === null) {
      return;
    }

    try {
      if (req.method === "initialize") {
        writeMessage({
          jsonrpc: "2.0",
          id: req.id,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: { tools: {} },
            serverInfo: { name: "vigil", version: "0.1.0" },
          },
        });
        return;
      }

      if (req.method === "ping") {
        writeMessage({ jsonrpc: "2.0", id: req.id, result: {} });
        return;
      }

      if (req.method === "tools/list") {
        writeMessage({
          jsonrpc: "2.0",
          id: req.id,
          result: { tools: TOOLS },
        });
        return;
      }

      if (req.method === "tools/call") {
        const name = String(req.params?.name ?? "");
        const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
        const data = await handleToolCall(orchestrator, name, args);
        writeMessage({
          jsonrpc: "2.0",
          id: req.id,
          result: {
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          },
        });
        return;
      }

      writeMessage({
        jsonrpc: "2.0",
        id: req.id,
        error: { code: -32601, message: `Method not found: ${req.method}` },
      });
    } catch (err) {
      writeMessage({
        jsonrpc: "2.0",
        id: req.id,
        error: {
          code: -32000,
          message: (err as Error).message || "Internal error",
        },
      });
    }
  });
}

async function handleToolCall(
  orchestrator: VigilOrchestrator,
  name: string,
  args: Record<string, unknown>
): Promise<unknown> {
  switch (name) {
    case "ask_vigil": {
      const prompt = String(args.prompt ?? "").trim();
      if (!prompt) throw new Error("prompt is required");
      return orchestrator.createWatchFromPrompt(prompt, "mcp");
    }
    case "add_watch": {
      const input: CreateWatchInput = {
        name: String(args.name ?? ""),
        sourceType: args.sourceType as SourceType,
        sourceConfig: args.sourceConfig as SourceConfig,
        instructions: String(args.instructions ?? ""),
        intervalMinutes:
          args.intervalMinutes !== undefined
            ? Number(args.intervalMinutes)
            : 30,
        priority: (args.priority as Priority) ?? "normal",
        notifyConfig: {
          discordChannelId: args.discordChannelId
            ? String(args.discordChannelId)
            : undefined,
          agentmailTo: args.agentmailTo ? String(args.agentmailTo) : undefined,
          boxArchive: Boolean(args.boxArchive),
        },
        createdBy: "mcp",
      };
      return orchestrator.createWatch(input);
    }
    case "list_watches":
      return orchestrator.store.listWatches();
    case "run_watch":
      return orchestrator.runWatchNow(String(args.watchId), {
        forceEval: args.forceEval !== false,
      });
    case "run_tick":
      return orchestrator.runTick();
    case "queue_status":
      return {
        queue: orchestrator.store.listQueue(false),
        usage: orchestrator.store.getUsageSnapshot(),
      };
    case "usage_status":
      return orchestrator.store.getUsageSnapshot();
    case "list_findings":
      return orchestrator.store.listFindings(Number(args.limit ?? 20));
    case "list_connectors":
      return orchestrator.registry.listAll(true);
    case "set_watch_status": {
      const id = String(args.watchId);
      const action = String(args.action);
      if (action === "delete") {
        return { deleted: orchestrator.store.deleteWatch(id) };
      }
      if (action === "pause") {
        return orchestrator.store.updateWatch(id, { status: "paused" });
      }
      if (action === "resume") {
        return orchestrator.store.updateWatch(id, {
          status: "active",
          nextRunAt: new Date().toISOString(),
        });
      }
      throw new Error(`Unknown action: ${action}`);
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
