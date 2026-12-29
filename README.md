# Vigil

**One Fly.io Sprite automation. Unlimited personal watches. Usage-aware queuing. Zero API keys on disk.**

Built for **Fly.io Hack-mas 2026**.

## The Problem

If you run personal AI agents (or coding agents like Claude Code, Codex, and Gemini CLI) on a Linux box, two things break fast:

1. **Cron sprawl:** Every new monitoring task becomes another fragile shell script, `crontab` entry, and `.lock` file. On Fly.io Sprites, native automations are also capped at **10 per Sprite** by default.
2. **Quota collisions:** When your LLM token budget or provider rate limit (`429`) gets consumed, naive cron jobs either hammer endpoints with failures or burn your last tokens on low-priority noise instead of urgent watches.

## What Vigil Does

Vigil is a **personal usage-aware watcher orchestrator agent** designed specifically for **Fly.io Sprites** and **Sprites Connectors**:

- **Plain-English watch creation:** Tell Vigil what to watch in the web dashboard, CLI, or MCP (*"Watch `superfly/sprites-connectors` PRs every 30m, high priority, archive findings to Box"*). Vigil compiles it into a declarative watch—no cron scripts to write.
- **Usage-aware priority queue:** Tracks rolling hourly/daily tokens, cost, and real `429` / `retry-after` rate-limit cooldowns in SQLite:
  - **0-token fast path:** Hashes every source (SHA-256) before invoking any LLM. Unchanged pages cost **0 tokens**.
  - **Priority headroom gates:** `low` watches defer into the queue at 60% utilization, `normal` at 80%, `high` at 95%—reserving headroom for `critical` alerts.
  - **Automatic draining:** Cached snapshots wait safely in SQLite and drain automatically in `critical → high → normal → low` order once quota frees up or a `429` cooldown clears.
- **Sleep-to-zero native:** Uses **one** Fly Sprites Automation (`*/5 * * * *` → `vigil tick`) to wake your Sprite, drain eligible watches, and let the Sprite go right back to sleep.
- **Zero-key Fly.io Sprites Connectors:** Auto-discovers connected services via `sprite-env connectors find <provider>` so credentials never enter the Sprite:
  - **LLM Connectors:** Anthropic, OpenRouter, OpenAI, or Codex
  - **Source Connector:** GitHub (issues, PRs, releases, commits) + built-in Web / RSS / JSON diffing
  - **Notification Connectors:** Discord and AgentMail
  - **Archive Connector:** **Box** — automatically creates a `Vigil Findings` folder and archives formatted Markdown finding reports via the Box Sprites Connector
- **Built for both you and your coding agents:** Includes a live web dashboard on your Sprite HTTPS URL **and** a stdio **MCP server** (`vigil mcp`) so Claude Code, Codex, Gemini CLI, or Antigravity can register background watches instead of writing cron scripts.

## Architecture

```
  [1x Fly Sprites Automation: */5 * * * * -> `vigil tick`]
                           │ wakes sleeping Sprite
                           ▼
  ┌────────────────────────────────────────────────────────┐
  │                  Fly.io Sprite (Vigil)                 │
  │  Web Dashboard (:3000) · CLI · MCP Server · SQLite DB  │
  │                                                        │
  │  Source Fetch ──▶ SHA-256 Diff ──▶ Usage & 429 Gate    │
  │     (0 tok if unchanged)             │            │    │
  │                                  [allow]      [defer]  │
  │                                     │            ▼     │
  │                               LLM Judge     Priority   │
  │                                     │        Queue     │
  └─────────────────────────────────────┼──────────────────┘
                                        │ (no keys on disk)
                                        ▼
               [Fly.io Sprites Connectors Gateway]
        Anthropic/OpenRouter · GitHub · Discord/AgentMail · Box
```

## Quickstart on a Fly.io Sprite

1. **Create a Sprite** and enable at least one LLM connector (`anthropic`, `openrouter`, `openai`, or `codex`) plus optional `github`, `discord`, `agentmail`, and `box` connectors in the Fly.io dashboard (**Sprites → Connectors**).
2. **Clone and run the setup script inside the Sprite:**
   ```bash
   git clone <your-repo-url> vigil
   cd vigil
   ./scripts/setup-sprite.sh
   ```
3. **Register the single heartbeat automation** from your local machine:
   ```bash
   fly sprites automations create vigil-tick \
     --sprite <your-sprite-name> \
     --cron "*/5 * * * *" \
     --exec "vigil tick"
   ```
4. **Open your Sprite URL** (`https://<your-sprite>-<org>.sprites.app/`), seed the demo watches or type a watch in plain English, and try the **Quota Pressure Demo** slider to watch low/normal watches queue up and drain live.

## Using Vigil from Claude Code / Codex / Gemini CLI (MCP)

Add Vigil as an MCP server so your coding agents register watches instead of writing cron scripts:

```json
{
  "mcpServers": {
    "vigil": {
      "command": "vigil",
      "args": ["mcp"]
    }
  }
}
```

Available MCP tools: `ask_vigil`, `add_watch`, `list_watches`, `run_watch`, `run_tick`, `queue_status`, `usage_status`, `list_findings`, `list_connectors`, `set_watch_status`.

## Local Development & Tests

```bash
npm install
npm test
npm run dev -- --port 3000 --seed
```

For local off-Sprite testing, Vigil optionally reads `ANTHROPIC_API_KEY` / `OPENROUTER_API_KEY` / `OPENAI_API_KEY`, `GITHUB_TOKEN`, `DISCORD_BOT_TOKEN`, `AGENTMAIL_API_KEY`, or `BOX_ACCESS_TOKEN`. When deployed on a Fly.io Sprite, it discovers and uses **Fly Sprites Connectors** automatically with zero credentials on disk.
