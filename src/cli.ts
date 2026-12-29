import path from "node:path";
import os from "node:os";
import { VigilStore } from "./db/store.js";
import { VigilOrchestrator } from "./engine/orchestrator.js";
import { createHttpServer, seedDemoWatches } from "./web/server.js";
import { startMcpServer } from "./mcp/server.js";
import { Priority, SourceConfig, SourceType } from "./types.js";

function defaultDbPath(): string {
  if (process.env.VIGIL_DB_PATH) return process.env.VIGIL_DB_PATH;
  return path.join(os.homedir(), ".vigil", "vigil.db");
}

function getFlag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

function printHelp(): void {
  console.log(`vigil — Usage-aware personal watcher orchestrator for Fly.io Sprites

Usage:
  vigil serve [--port 3000] [--host 0.0.0.0]   Run the Sprite web dashboard + API server
  vigil tick                                   Run one scheduler tick (wire to Fly Sprites Automation)
  vigil mcp                                    Run stdio MCP server for Claude Code / Codex / Gemini CLI
  vigil ask "<plain english watch>"            Compile & register a watch in plain English
  vigil add --name <n> --type <github|web|rss|json> --target <repo|url> --instructions "<rule>"
            [--priority critical|high|normal|low] [--interval 30] [--box] [--discord <channelId>]
  vigil list                                   List all watches
  vigil queue                                  Show deferred/queued watches
  vigil usage                                  Show rolling token/cost usage & priority gates
  vigil findings                               Show recent alerts & Box archive links
  vigil connectors                             Discover connected Fly.io Sprites Connectors
  vigil seed                                   Seed 3 starter demo watches

Environment:
  VIGIL_DB_PATH   SQLite database path (default: ~/.vigil/vigil.db)
  PORT            HTTP port for 'vigil serve' (default: 3000)`);
}

async function main(): Promise<void> {
  const [, , cmd = "help", ...rest] = process.argv;

  if (cmd === "help" || cmd === "--help" || cmd === "-h") {
    printHelp();
    return;
  }

  const store = new VigilStore(defaultDbPath());
  const orchestrator = new VigilOrchestrator({ store });

  switch (cmd) {
    case "serve": {
      const port = Number(getFlag(rest, "--port") ?? process.env.PORT ?? 3000);
      const host = getFlag(rest, "--host") ?? process.env.HOST ?? "0.0.0.0";
      if (hasFlag(rest, "--seed")) {
        seedDemoWatches(orchestrator);
      }
      const server = createHttpServer(orchestrator);
      server.listen(port, host, () => {
        console.log(
          `Vigil listening on http://${host}:${port} (db: ${store.dbPath})`
        );
      });
      return;
    }

    case "tick": {
      const report = await orchestrator.runTick();
      console.log(JSON.stringify(report, null, 2));
      store.close();
      return;
    }

    case "mcp": {
      await startMcpServer(orchestrator);
      return;
    }

    case "ask": {
      const prompt = rest.join(" ").trim();
      if (!prompt) {
        console.error("Usage: vigil ask \"Watch superfly/sprites-connectors PRs every 30m, high priority\"");
        process.exit(1);
      }
      const watch = await orchestrator.createWatchFromPrompt(prompt, "cli");
      console.log(JSON.stringify(watch, null, 2));
      store.close();
      return;
    }

    case "add": {
      const name = getFlag(rest, "--name");
      const sourceType = (getFlag(rest, "--type") ?? "web") as SourceType;
      const target = getFlag(rest, "--target");
      const instructions = getFlag(rest, "--instructions") ?? "Alert on notable changes.";
      const priority = (getFlag(rest, "--priority") ?? "normal") as Priority;
      const intervalMinutes = Number(getFlag(rest, "--interval") ?? 30);
      const feed = (getFlag(rest, "--feed") ?? "issues") as
        | "issues"
        | "pulls"
        | "releases"
        | "commits";
      const discordChannelId = getFlag(rest, "--discord");
      const agentmailTo = getFlag(rest, "--email");
      const boxArchive = hasFlag(rest, "--box");

      if (!name || !target) {
        console.error("--name and --target are required");
        process.exit(1);
      }

      const sourceConfig: SourceConfig =
        sourceType === "github"
          ? { repo: target, feed, state: "open" }
          : sourceType === "rss"
            ? { url: target, maxItems: 10 }
            : sourceType === "json"
              ? { url: target }
              : { url: target };

      const watch = orchestrator.createWatch({
        name,
        sourceType,
        sourceConfig,
        instructions,
        intervalMinutes,
        priority,
        notifyConfig: {
          discordChannelId,
          agentmailTo,
          boxArchive,
        },
        createdBy: "cli",
      });
      console.log(JSON.stringify(watch, null, 2));
      store.close();
      return;
    }

    case "list": {
      console.log(JSON.stringify(store.listWatches(), null, 2));
      store.close();
      return;
    }

    case "queue": {
      console.log(JSON.stringify(store.listQueue(false), null, 2));
      store.close();
      return;
    }

    case "usage": {
      console.log(JSON.stringify(store.getUsageSnapshot(), null, 2));
      store.close();
      return;
    }

    case "findings": {
      console.log(JSON.stringify(store.listFindings(25), null, 2));
      store.close();
      return;
    }

    case "connectors": {
      const connectors = await orchestrator.registry.listAll(true);
      console.log(JSON.stringify(connectors, null, 2));
      store.close();
      return;
    }

    case "seed": {
      const count = seedDemoWatches(orchestrator);
      console.log(
        JSON.stringify({ seeded: count, watches: store.listWatches() }, null, 2)
      );
      store.close();
      return;
    }

    default:
      console.error(`Unknown command: ${cmd}`);
      printHelp();
      store.close();
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
