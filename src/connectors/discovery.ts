import { execFile } from "node:child_process";
import fs from "node:fs";
import { promisify } from "node:util";
import { ConnectorInfo, ConnectorMatch } from "../types.js";

const execFileAsync = promisify(execFile);

export interface ConnectorSpec {
  provider: string;
  category: ConnectorInfo["category"];
  envGatewayKey: string;
  envSecretKey: string;
  defaultLocalBaseUrl: string;
}

export const SUPPORTED_CONNECTORS: ConnectorSpec[] = [
  {
    provider: "claude",
    category: "llm",
    envGatewayKey: "VIGIL_GATEWAY_CLAUDE",
    envSecretKey: "ANTHROPIC_API_KEY",
    defaultLocalBaseUrl: "https://api.anthropic.com",
  },
  {
    provider: "anthropic",
    category: "llm",
    envGatewayKey: "VIGIL_GATEWAY_ANTHROPIC",
    envSecretKey: "ANTHROPIC_API_KEY",
    defaultLocalBaseUrl: "https://api.anthropic.com",
  },
  {
    provider: "openrouter",
    category: "llm",
    envGatewayKey: "VIGIL_GATEWAY_OPENROUTER",
    envSecretKey: "OPENROUTER_API_KEY",
    defaultLocalBaseUrl: "https://openrouter.ai/api",
  },
  {
    provider: "openai",
    category: "llm",
    envGatewayKey: "VIGIL_GATEWAY_OPENAI",
    envSecretKey: "OPENAI_API_KEY",
    defaultLocalBaseUrl: "https://api.openai.com",
  },
  {
    provider: "codex",
    category: "llm",
    envGatewayKey: "VIGIL_GATEWAY_CODEX",
    envSecretKey: "CODEX_API_KEY",
    defaultLocalBaseUrl: "https://api.openai.com",
  },
  {
    provider: "github",
    category: "source",
    envGatewayKey: "VIGIL_GATEWAY_GITHUB",
    envSecretKey: "GITHUB_TOKEN",
    defaultLocalBaseUrl: "https://api.github.com",
  },
  {
    provider: "discord",
    category: "notify",
    envGatewayKey: "VIGIL_GATEWAY_DISCORD",
    envSecretKey: "DISCORD_BOT_TOKEN",
    defaultLocalBaseUrl: "https://discord.com",
  },
  {
    provider: "agentmail",
    category: "notify",
    envGatewayKey: "VIGIL_GATEWAY_AGENTMAIL",
    envSecretKey: "AGENTMAIL_API_KEY",
    defaultLocalBaseUrl: "https://api.agentmail.to",
  },
  {
    provider: "box",
    category: "archive",
    envGatewayKey: "VIGIL_GATEWAY_BOX",
    envSecretKey: "BOX_ACCESS_TOKEN",
    defaultLocalBaseUrl: "https://api.box.com",
  },
];

interface SpriteFindResponse {
  match?: string;
  connector?: {
    provider?: string;
    name?: string;
    gateway_base_url?: string;
    manage_url?: string;
    access_reason?: string;
    usage_snippet?: string;
  };
  next_step?:
    | string
    | {
        url?: string;
        setup_url?: string;
        message?: string;
      };
}

function extractUrl(text: string | undefined): string | null {
  if (!text) return null;
  const m = text.match(/https?:\/\/[^\s"'<>]+/);
  return m ? m[0] : null;
}

export class ConnectorRegistry {
  private cache = new Map<string, { info: ConnectorInfo; expiresAt: number }>();
  private spriteEnvAvailable: boolean | null = null;
  private readonly ttlMs: number;

  constructor(ttlMs = 30_000) {
    this.ttlMs = ttlMs;
  }

  clearCache(): void {
    this.cache.clear();
  }

  private async runSpriteEnvFind(
    provider: string
  ): Promise<SpriteFindResponse | null> {
    if (this.spriteEnvAvailable === false) return null;
    try {
      const { stdout } = await execFileAsync(
        "sprite-env",
        ["connectors", "find", provider],
        { timeout: 3_500 }
      );
      this.spriteEnvAvailable = true;
      const trimmed = stdout.trim();
      if (!trimmed) return null;
      return JSON.parse(trimmed) as SpriteFindResponse;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === "ENOENT") {
        this.spriteEnvAvailable = false;
      }
      return null;
    }
  }

  async resolve(provider: string, forceRefresh = false): Promise<ConnectorInfo> {
    const normalized = provider.toLowerCase().trim();
    const cached = this.cache.get(normalized);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      return cached.info;
    }

    const spec = SUPPORTED_CONNECTORS.find((c) => c.provider === normalized);
    const category: ConnectorInfo["category"] = spec?.category ?? "source";

    // 1. Explicit gateway URL override (useful for testing or custom Sprite gateway URLs)
    if (spec && process.env[spec.envGatewayKey]) {
      const info: ConnectorInfo = {
        provider: normalized,
        category,
        match: "connected",
        gatewayBaseUrl: process.env[spec.envGatewayKey]!.replace(/\/+$/, ""),
        authMode: "sprite_gateway",
        setupUrl: null,
        detail: `Configured via ${spec.envGatewayKey} (Sprites gateway mode, zero keys on disk)`,
      };
      this.cache.set(normalized, { info, expiresAt: Date.now() + this.ttlMs });
      return info;
    }

    // 2. Native Fly.io Sprites 2 discovery via `sprite-env connectors find`
    const spriteResult = await this.runSpriteEnvFind(normalized);
    if (spriteResult?.match) {
      const matchRaw = spriteResult.match as ConnectorMatch;
      const gatewayUrl = spriteResult.connector?.gateway_base_url
        ? spriteResult.connector.gateway_base_url.replace(/\/+$/, "")
        : null;
      const nextStepObj =
        typeof spriteResult.next_step === "object" && spriteResult.next_step
          ? spriteResult.next_step
          : null;
      const setupUrl =
        spriteResult.connector?.manage_url ??
        nextStepObj?.setup_url ??
        nextStepObj?.url ??
        extractUrl(
          typeof spriteResult.next_step === "string"
            ? spriteResult.next_step
            : nextStepObj?.message
        );

      const detail =
        matchRaw === "connected"
          ? `Fly Sprites connector active (${gatewayUrl ?? "gateway"}) — key stays off Sprite`
          : matchRaw === "restricted"
            ? spriteResult.connector?.access_reason ??
              "Connector exists in org, but this Sprite is not granted access yet"
            : matchRaw === "available"
              ? "Available to enable in Fly.io dashboard (Sprites → Connectors)"
              : "Not configured on this Sprite";

      if (matchRaw === "connected" && gatewayUrl) {
        const info: ConnectorInfo = {
          provider: normalized,
          category,
          match: "connected",
          gatewayBaseUrl: gatewayUrl,
          authMode: "sprite_gateway",
          setupUrl,
          detail,
        };
        this.cache.set(normalized, {
          info,
          expiresAt: Date.now() + this.ttlMs,
        });
        return info;
      }

      // If sprite-env exists, report its true status unless local env key is explicitly set
      if (!spec || !process.env[spec.envSecretKey]) {
        const info: ConnectorInfo = {
          provider: normalized,
          category,
          match: matchRaw,
          gatewayBaseUrl: gatewayUrl,
          authMode: "none",
          setupUrl,
          detail,
        };
        this.cache.set(normalized, {
          info,
          expiresAt: Date.now() + this.ttlMs,
        });
        return info;
      }
    }

    // 3. Local dev fallback (off-Sprite testing only)
    if (spec && process.env[spec.envSecretKey]) {
      const info: ConnectorInfo = {
        provider: normalized,
        category,
        match: "local_env",
        gatewayBaseUrl: spec.defaultLocalBaseUrl,
        authMode: "local_env",
        setupUrl: null,
        detail: `Local dev mode via ${spec.envSecretKey} (deploy on a Fly Sprite to use zero-key Connectors)`,
      };
      this.cache.set(normalized, { info, expiresAt: Date.now() + this.ttlMs });
      return info;
    }

    const info: ConnectorInfo = {
      provider: normalized,
      category,
      match: "available",
      gatewayBaseUrl: null,
      authMode: "none",
      setupUrl: "https://fly.io/dashboard",
      detail:
        this.spriteEnvAvailable === false
          ? `Off-Sprite local mode. Enable "${normalized}" in Fly.io Sprites → Connectors when deployed.`
          : `Enable "${normalized}" in Fly.io Sprites → Connectors.`,
    };
    this.cache.set(normalized, { info, expiresAt: Date.now() + this.ttlMs });
    return info;
  }

  async listAll(forceRefresh = false): Promise<ConnectorInfo[]> {
    return Promise.all(
      SUPPORTED_CONNECTORS.map((c) => this.resolve(c.provider, forceRefresh))
    );
  }

  getLocalSecret(provider: string): string | null {
    const spec = SUPPORTED_CONNECTORS.find(
      (c) => c.provider === provider.toLowerCase()
    );
    if (!spec) return null;
    return process.env[spec.envSecretKey] ?? null;
  }

  async resolveBestLlm(preferred?: string | null): Promise<ConnectorInfo | null> {
    const order = preferred
      ? [
          preferred.toLowerCase(),
          "claude",
          "anthropic",
          "openrouter",
          "openai",
          "codex",
        ]
      : ["claude", "anthropic", "openrouter", "openai", "codex"];
    const seen = new Set<string>();
    for (const provider of order) {
      if (seen.has(provider)) continue;
      seen.add(provider);
      const info = await this.resolve(provider);
      if (info.match === "connected" || info.match === "local_env") {
        return info;
      }
    }
    return null;
  }

  isRunningOnSprite(): boolean {
    return (
      this.spriteEnvAvailable === true ||
      Boolean(process.env.SPRITE_ID || process.env.FLY_SPRITE_ID) ||
      fs.existsSync("/.fly/AGENTS.md")
    );
  }
}
