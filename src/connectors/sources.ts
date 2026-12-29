import crypto from "node:crypto";
import { ConnectorRegistry } from "./discovery.js";
import {
  GitHubSourceConfig,
  JsonSourceConfig,
  RssSourceConfig,
  Watch,
  WebSourceConfig,
} from "../types.js";

export interface FetchedSnapshot {
  hash: string;
  text: string;
  sourceUrl: string;
  viaConnector: boolean;
}

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|p|div|li|tr|h[1-6]|section|article)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n")
    .slice(0, 16_000);
}

function decodeXmlTag(block: string, tag: string): string {
  const re = new RegExp(
    `<${tag}(?:\\s[^>]*)?>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`,
    "i"
  );
  const m = block.match(re);
  if (!m) return "";
  return stripHtmlToText(m[1]).replace(/\n+/g, " ").trim();
}

function parseRssOrAtom(xml: string, maxItems = 10): string {
  const items: string[] = [];
  const itemMatches = xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi);
  if (itemMatches) {
    for (const block of itemMatches.slice(0, maxItems)) {
      const title = decodeXmlTag(block, "title");
      const pub =
        decodeXmlTag(block, "pubDate") ||
        decodeXmlTag(block, "updated") ||
        decodeXmlTag(block, "published");
      const linkTag = decodeXmlTag(block, "link");
      const linkHref = block.match(/<link[^>]+href=["']([^"']+)["']/i)?.[1];
      const link = linkTag || linkHref || "";
      const desc =
        decodeXmlTag(block, "description") || decodeXmlTag(block, "summary");
      items.push(
        `- ${title}${pub ? ` [${pub}]` : ""}${link ? ` (${link})` : ""}${desc ? `\n  ${desc.slice(0, 220)}` : ""}`
      );
    }
  }
  return items.length > 0 ? items.join("\n") : stripHtmlToText(xml);
}

function getByDotPath(obj: unknown, dotPath?: string): unknown {
  if (!dotPath) return obj;
  let cur: unknown = obj;
  for (const part of dotPath.split(".")) {
    if (cur && typeof cur === "object" && part in cur) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

export function computeLineDiff(
  previous: string | null,
  current: string
): string {
  if (!previous) {
    return `Initial snapshot (${current.length} chars):\n${current.slice(0, 2500)}`;
  }
  const prevSet = new Set(
    previous
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
  );
  const currLines = current
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const added = currLines.filter((l) => !prevSet.has(l));
  const currSet = new Set(currLines);
  const removed = previous
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !currSet.has(l));

  const parts: string[] = [];
  if (added.length > 0) {
    parts.push(
      `+ Added (${added.length} lines):\n` +
        added
          .slice(0, 40)
          .map((l) => `+ ${l}`)
          .join("\n")
    );
  }
  if (removed.length > 0) {
    parts.push(
      `- Removed (${removed.length} lines):\n` +
        removed
          .slice(0, 20)
          .map((l) => `- ${l}`)
          .join("\n")
    );
  }
  return parts.join("\n\n") || "Content updated (structural/whitespace diff).";
}

/** Human-facing URL for a watch's source (used in findings). */
export function sourceUrlFor(watch: Watch): string {
  if (watch.sourceType === "github") {
    const cfg = watch.sourceConfig as GitHubSourceConfig;
    return `https://github.com/${cfg.repo.trim()}/${cfg.feed}`;
  }
  return (watch.sourceConfig as WebSourceConfig).url;
}

export class SourceFetcher {
  constructor(private readonly registry: ConnectorRegistry) {}

  async fetch(watch: Watch): Promise<FetchedSnapshot> {
    if (watch.sourceType === "github") {
      return this.fetchGitHub(
        watch.sourceConfig as GitHubSourceConfig,
        sourceUrlFor(watch)
      );
    }
    if (watch.sourceType === "rss") {
      return this.fetchRss(watch.sourceConfig as RssSourceConfig);
    }
    if (watch.sourceType === "json") {
      return this.fetchJson(watch.sourceConfig as JsonSourceConfig);
    }
    return this.fetchWeb(watch.sourceConfig as WebSourceConfig);
  }

  private async fetchGitHub(
    cfg: GitHubSourceConfig,
    sourceUrl: string
  ): Promise<FetchedSnapshot> {
    const connector = await this.registry.resolve("github");
    const useGateway =
      connector.match === "connected" && Boolean(connector.gatewayBaseUrl);
    const baseUrl = useGateway
      ? connector.gatewayBaseUrl!
      : "https://api.github.com";

    const headers: Record<string, string> = {
      accept: "application/vnd.github+json",
      "user-agent": "Vigil-Sprites-Agent/0.1",
    };

    if (!useGateway && connector.authMode === "local_env") {
      const token = this.registry.getLocalSecret("github");
      if (token) headers["authorization"] = `Bearer ${token}`;
    }

    const repo = cfg.repo.trim();
    const state = cfg.state ?? "open";
    let path = `/repos/${repo}/issues?state=${encodeURIComponent(state)}&per_page=10`;
    if (cfg.feed === "pulls") {
      path = `/repos/${repo}/pulls?state=${encodeURIComponent(state)}&per_page=10`;
    } else if (cfg.feed === "releases") {
      path = `/repos/${repo}/releases?per_page=8`;
    } else if (cfg.feed === "commits") {
      path = `/repos/${repo}/commits?per_page=10`;
    }
    if (cfg.labels && cfg.feed === "issues") {
      path += `&labels=${encodeURIComponent(cfg.labels)}`;
    }

    const res = await fetch(`${baseUrl}${path}`, { headers });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `GitHub fetch failed (${res.status}) for ${repo}: ${body.slice(0, 200)}`
      );
    }
    const items = (await res.json()) as Array<Record<string, unknown>>;
    const lines = (Array.isArray(items) ? items : []).map((item) => {
      if (cfg.feed === "releases") {
        return `- [${item.tag_name ?? ""}] ${item.name ?? ""} (${item.published_at ?? ""}) ${item.html_url ?? ""}`;
      }
      if (cfg.feed === "commits") {
        const commit = (item.commit ?? {}) as Record<string, unknown>;
        const msg = String(commit.message ?? "").split("\n")[0];
        const sha = String(item.sha ?? "").slice(0, 7);
        return `- ${sha}: ${msg} (${item.html_url ?? ""})`;
      }
      const user = (item.user ?? {}) as Record<string, unknown>;
      return `- #${item.number ?? ""} ${item.title ?? ""} by @${user.login ?? "unknown"} [${item.state ?? ""}] (${item.html_url ?? ""})`;
    });

    const text =
      lines.length > 0
        ? lines.join("\n")
        : `No ${cfg.feed} found in ${repo}.`;

    return {
      hash: sha256(text),
      text,
      sourceUrl,
      viaConnector: useGateway,
    };
  }

  private async fetchWeb(cfg: WebSourceConfig): Promise<FetchedSnapshot> {
    const res = await fetch(cfg.url, {
      headers: {
        "user-agent": "Vigil-Sprites-Agent/0.1 (+https://fly.io/sprites)",
      },
      redirect: "follow",
    });
    if (!res.ok) {
      throw new Error(`Web fetch failed (${res.status}) for ${cfg.url}`);
    }
    const raw = await res.text();
    const text = stripHtmlToText(raw);
    return {
      hash: sha256(text),
      text,
      sourceUrl: cfg.url,
      viaConnector: false,
    };
  }

  private async fetchRss(cfg: RssSourceConfig): Promise<FetchedSnapshot> {
    const res = await fetch(cfg.url, {
      headers: {
        "user-agent": "Vigil-Sprites-Agent/0.1 (+https://fly.io/sprites)",
        accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
      },
      redirect: "follow",
    });
    if (!res.ok) {
      throw new Error(`RSS fetch failed (${res.status}) for ${cfg.url}`);
    }
    const xml = await res.text();
    const text = parseRssOrAtom(xml, cfg.maxItems ?? 10);
    return {
      hash: sha256(text),
      text,
      sourceUrl: cfg.url,
      viaConnector: false,
    };
  }

  private async fetchJson(cfg: JsonSourceConfig): Promise<FetchedSnapshot> {
    const res = await fetch(cfg.url, {
      headers: {
        "user-agent": "Vigil-Sprites-Agent/0.1",
        accept: "application/json",
      },
      redirect: "follow",
    });
    if (!res.ok) {
      throw new Error(`JSON fetch failed (${res.status}) for ${cfg.url}`);
    }
    const parsed = await res.json();
    const target = getByDotPath(parsed, cfg.jqPath);
    const text = JSON.stringify(target ?? parsed, null, 2).slice(0, 16_000);
    return {
      hash: sha256(text),
      text,
      sourceUrl: cfg.url,
      viaConnector: false,
    };
  }
}
