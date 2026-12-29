export type Priority = "critical" | "high" | "normal" | "low";

export const PRIORITY_ORDER: Record<Priority, number> = {
  critical: 0,
  high: 1,
  normal: 2,
  low: 3,
};

export type SourceType = "github" | "web" | "rss" | "json";

export type WatchStatus =
  | "active"
  | "paused"
  | "queued_quota"
  | "cooldown"
  | "error";

export interface GitHubSourceConfig {
  repo: string; // owner/repo
  feed: "issues" | "pulls" | "releases" | "commits";
  state?: "open" | "closed" | "all";
  labels?: string;
}

export interface WebSourceConfig {
  url: string;
  selectorHint?: string;
}

export interface RssSourceConfig {
  url: string;
  maxItems?: number;
}

export interface JsonSourceConfig {
  url: string;
  jqPath?: string; // simple dot path e.g. "data.items"
}

export type SourceConfig =
  | GitHubSourceConfig
  | WebSourceConfig
  | RssSourceConfig
  | JsonSourceConfig;

export interface NotifyConfig {
  discordChannelId?: string;
  agentmailTo?: string;
  agentmailInboxId?: string;
  boxArchive?: boolean;
  boxFolderName?: string;
}

export interface Watch {
  id: string;
  name: string;
  description: string;
  sourceType: SourceType;
  sourceConfig: SourceConfig;
  /** Plain-English instructions for the agent to decide what is signal vs noise */
  instructions: string;
  intervalMinutes: number;
  priority: Priority;
  status: WatchStatus;
  /** Optional provider override (auto selects best connected LLM connector) */
  llmProvider: string | null;
  notifyConfig: NotifyConfig;
  lastHash: string | null;
  lastSnapshot: string | null;
  lastCheckedAt: string | null;
  lastTriggeredAt: string | null;
  nextRunAt: string;
  createdBy: string; // "user" | "mcp" | "cli" | "seed"
  createdAt: string;
  updatedAt: string;
}

export interface CreateWatchInput {
  name: string;
  description?: string;
  sourceType: SourceType;
  sourceConfig: SourceConfig;
  instructions: string;
  intervalMinutes?: number;
  priority?: Priority;
  llmProvider?: string | null;
  notifyConfig?: NotifyConfig;
  createdBy?: string;
}

export type QueueStatus =
  | "pending"
  | "deferred_quota"
  | "deferred_cooldown"
  | "running"
  | "done"
  | "failed";

export interface QueueItem {
  id: string;
  watchId: string;
  watchName: string;
  priority: Priority;
  reason: string;
  status: QueueStatus;
  snapshotHash: string | null;
  snapshotText: string | null;
  diffSummary: string | null;
  attempts: number;
  availableAt: string;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RunRecord {
  id: string;
  watchId: string;
  watchName: string;
  startedAt: string;
  finishedAt: string;
  outcome:
    | "no_change"
    | "no_signal"
    | "alert"
    | "queued_quota"
    | "queued_cooldown"
    | "error";
  tokensIn: number;
  tokensOut: number;
  estimatedCostUsd: number;
  provider: string | null;
  model: string | null;
  summary: string;
}

export interface Finding {
  id: string;
  watchId: string;
  watchName: string;
  priority: Priority;
  title: string;
  summary: string;
  rationale: string;
  suggestedAction: string | null;
  sourceUrl: string | null;
  deliveredDiscord: boolean;
  deliveredEmail: boolean;
  boxFileId: string | null;
  boxFileName: string | null;
  boxWebUrl: string | null;
  acknowledged: boolean;
  createdAt: string;
}

export interface UsagePolicy {
  hourlyTokenLimit: number;
  dailyTokenLimit: number;
  hourlyCostLimitUsd: number;
  dailyCostLimitUsd: number;
  /** At this % of hourly or daily budget, `low` priority watches defer to queue */
  lowDeferThresholdPct: number;
  /** At this % of hourly or daily budget, `normal` priority watches defer to queue */
  normalDeferThresholdPct: number;
  /** At this % of hourly or daily budget, `high` priority watches defer (only `critical` runs) */
  highDeferThresholdPct: number;
  /** Optional simulated usage pct (0-100) for demoing quota pressure live */
  simulatedUsagePct: number;
}

export interface UsageSnapshot {
  policy: UsagePolicy;
  hourlyTokens: number;
  dailyTokens: number;
  hourlyCostUsd: number;
  dailyCostUsd: number;
  hourlyCalls: number;
  dailyCalls: number;
  savedZeroTokenChecks: number;
  effectiveUtilizationPct: number;
  allowedPriorities: Priority[];
  deferredPriorities: Priority[];
  cooldowns: ProviderCooldown[];
}

export interface ProviderCooldown {
  provider: string;
  reason: string;
  cooldownUntil: string;
  remainingHeader: string | null;
  updatedAt: string;
}

export type ConnectorMatch =
  | "connected"
  | "restricted"
  | "available"
  | "local_env"
  | "none";

export interface ConnectorInfo {
  provider: string;
  category: "llm" | "source" | "notify" | "archive";
  match: ConnectorMatch;
  gatewayBaseUrl: string | null;
  authMode: "sprite_gateway" | "local_env" | "none";
  setupUrl: string | null;
  detail: string;
}

export interface DeliveryResult {
  discord?: { ok: boolean; detail: string };
  agentmail?: { ok: boolean; detail: string };
  box?: {
    ok: boolean;
    fileId?: string;
    fileName?: string;
    webUrl?: string;
    detail: string;
  };
}
