import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  CreateWatchInput,
  Finding,
  NotifyConfig,
  PRIORITY_ORDER,
  Priority,
  ProviderCooldown,
  QueueItem,
  QueueStatus,
  RunRecord,
  SourceConfig,
  SourceType,
  UsagePolicy,
  UsageSnapshot,
  Watch,
  WatchStatus,
} from "../types.js";

export const DEFAULT_USAGE_POLICY: UsagePolicy = {
  hourlyTokenLimit: 40_000,
  dailyTokenLimit: 250_000,
  hourlyCostLimitUsd: 0.25,
  dailyCostLimitUsd: 1.5,
  lowDeferThresholdPct: 60,
  normalDeferThresholdPct: 80,
  highDeferThresholdPct: 95,
  simulatedUsagePct: 0,
};

function nowIso(): string {
  return new Date().toISOString();
}

function addMinutesIso(minutes: number, from = new Date()): string {
  return new Date(from.getTime() + minutes * 60_000).toISOString();
}

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

export class VigilStore {
  private db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.migrate();
  }

  close(): void {
    this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS watches (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        source_type TEXT NOT NULL,
        source_config_json TEXT NOT NULL,
        instructions TEXT NOT NULL,
        interval_minutes INTEGER NOT NULL DEFAULT 30,
        priority TEXT NOT NULL DEFAULT 'normal',
        status TEXT NOT NULL DEFAULT 'active',
        llm_provider TEXT,
        notify_config_json TEXT NOT NULL DEFAULT '{}',
        last_hash TEXT,
        last_snapshot TEXT,
        last_checked_at TEXT,
        last_triggered_at TEXT,
        next_run_at TEXT NOT NULL,
        created_by TEXT NOT NULL DEFAULT 'user',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS queue (
        id TEXT PRIMARY KEY,
        watch_id TEXT NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
        watch_name TEXT NOT NULL,
        priority TEXT NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        snapshot_hash TEXT,
        snapshot_text TEXT,
        diff_summary TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        available_at TEXT NOT NULL,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        watch_id TEXT NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
        watch_name TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT NOT NULL,
        outcome TEXT NOT NULL,
        tokens_in INTEGER NOT NULL DEFAULT 0,
        tokens_out INTEGER NOT NULL DEFAULT 0,
        estimated_cost_usd REAL NOT NULL DEFAULT 0,
        provider TEXT,
        model TEXT,
        summary TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS findings (
        id TEXT PRIMARY KEY,
        watch_id TEXT NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
        watch_name TEXT NOT NULL,
        priority TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        rationale TEXT NOT NULL DEFAULT '',
        suggested_action TEXT,
        source_url TEXT,
        delivered_discord INTEGER NOT NULL DEFAULT 0,
        delivered_email INTEGER NOT NULL DEFAULT 0,
        box_file_id TEXT,
        box_file_name TEXT,
        box_web_url TEXT,
        acknowledged INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS usage_events (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        watch_id TEXT,
        tokens_in INTEGER NOT NULL DEFAULT 0,
        tokens_out INTEGER NOT NULL DEFAULT 0,
        estimated_cost_usd REAL NOT NULL DEFAULT 0,
        status_code INTEGER NOT NULL DEFAULT 200,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS provider_cooldowns (
        provider TEXT PRIMARY KEY,
        reason TEXT NOT NULL,
        cooldown_until TEXT NOT NULL,
        remaining_header TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_watches_next_run ON watches(status, next_run_at);
      CREATE INDEX IF NOT EXISTS idx_queue_status ON queue(status, available_at);
      CREATE INDEX IF NOT EXISTS idx_usage_created ON usage_events(created_at);
      CREATE INDEX IF NOT EXISTS idx_runs_finished ON runs(finished_at);
      CREATE INDEX IF NOT EXISTS idx_findings_created ON findings(created_at);
    `);

    const existingPolicy = this.db
      .prepare("SELECT value_json FROM settings WHERE key = 'usage_policy'")
      .get();
    if (!existingPolicy) {
      this.setUsagePolicy(DEFAULT_USAGE_POLICY);
    }
  }

  // ---- Settings & Usage Policy ----

  getUsagePolicy(): UsagePolicy {
    const row = this.db
      .prepare("SELECT value_json FROM settings WHERE key = 'usage_policy'")
      .get() as { value_json: string } | undefined;
    if (!row) return { ...DEFAULT_USAGE_POLICY };
    return {
      ...DEFAULT_USAGE_POLICY,
      ...(JSON.parse(row.value_json) as Partial<UsagePolicy>),
    };
  }

  setUsagePolicy(patch: Partial<UsagePolicy>): UsagePolicy {
    const merged: UsagePolicy = {
      ...this.getUsagePolicy(),
      ...patch,
    };
    this.db
      .prepare(
        `INSERT INTO settings(key, value_json, updated_at)
         VALUES ('usage_policy', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(merged), nowIso());
    return merged;
  }

  // ---- Watches ----

  private mapWatch(row: Record<string, unknown>): Watch {
    return {
      id: String(row.id),
      name: String(row.name),
      description: String(row.description ?? ""),
      sourceType: row.source_type as SourceType,
      sourceConfig: JSON.parse(String(row.source_config_json)) as SourceConfig,
      instructions: String(row.instructions),
      intervalMinutes: Number(row.interval_minutes),
      priority: row.priority as Priority,
      status: row.status as WatchStatus,
      llmProvider: row.llm_provider ? String(row.llm_provider) : null,
      notifyConfig: JSON.parse(
        String(row.notify_config_json ?? "{}")
      ) as NotifyConfig,
      lastHash: row.last_hash ? String(row.last_hash) : null,
      lastSnapshot: row.last_snapshot ? String(row.last_snapshot) : null,
      lastCheckedAt: row.last_checked_at ? String(row.last_checked_at) : null,
      lastTriggeredAt: row.last_triggered_at
        ? String(row.last_triggered_at)
        : null,
      nextRunAt: String(row.next_run_at),
      createdBy: String(row.created_by ?? "user"),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  createWatch(input: CreateWatchInput): Watch {
    const id = uid("w");
    const now = nowIso();
    const interval = Math.max(1, Math.min(10_080, input.intervalMinutes ?? 30));
    const priority: Priority = input.priority ?? "normal";
    this.db
      .prepare(
        `INSERT INTO watches (
          id, name, description, source_type, source_config_json, instructions,
          interval_minutes, priority, status, llm_provider, notify_config_json,
          next_run_at, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name.trim(),
        (input.description ?? "").trim(),
        input.sourceType,
        JSON.stringify(input.sourceConfig),
        input.instructions.trim(),
        interval,
        priority,
        input.llmProvider ?? null,
        JSON.stringify(input.notifyConfig ?? {}),
        now, // run immediately on next tick
        input.createdBy ?? "user",
        now,
        now
      );
    return this.getWatch(id)!;
  }

  getWatch(id: string): Watch | null {
    const row = this.db
      .prepare("SELECT * FROM watches WHERE id = ?")
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapWatch(row) : null;
  }

  listWatches(): Watch[] {
    const rows = this.db
      .prepare("SELECT * FROM watches ORDER BY created_at DESC")
      .all() as Record<string, unknown>[];
    return rows.map((r) => this.mapWatch(r));
  }

  listDueWatches(now = nowIso()): Watch[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM watches
         WHERE status IN ('active', 'queued_quota', 'cooldown', 'error')
           AND next_run_at <= ?`
      )
      .all(now) as Record<string, unknown>[];
    return rows
      .map((r) => this.mapWatch(r))
      .sort((a, b) => {
        const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        if (pDiff !== 0) return pDiff;
        return a.nextRunAt.localeCompare(b.nextRunAt);
      });
  }

  updateWatch(
    id: string,
    patch: Partial<{
      name: string;
      description: string;
      sourceType: SourceType;
      sourceConfig: SourceConfig;
      instructions: string;
      intervalMinutes: number;
      priority: Priority;
      status: WatchStatus;
      llmProvider: string | null;
      notifyConfig: NotifyConfig;
      lastHash: string | null;
      lastSnapshot: string | null;
      lastCheckedAt: string | null;
      lastTriggeredAt: string | null;
      nextRunAt: string;
    }>
  ): Watch | null {
    const existing = this.getWatch(id);
    if (!existing) return null;

    const next = {
      name: patch.name ?? existing.name,
      description: patch.description ?? existing.description,
      sourceType: patch.sourceType ?? existing.sourceType,
      sourceConfig: patch.sourceConfig ?? existing.sourceConfig,
      instructions: patch.instructions ?? existing.instructions,
      intervalMinutes: patch.intervalMinutes ?? existing.intervalMinutes,
      priority: patch.priority ?? existing.priority,
      status: patch.status ?? existing.status,
      llmProvider:
        patch.llmProvider !== undefined
          ? patch.llmProvider
          : existing.llmProvider,
      notifyConfig: patch.notifyConfig ?? existing.notifyConfig,
      lastHash:
        patch.lastHash !== undefined ? patch.lastHash : existing.lastHash,
      lastSnapshot:
        patch.lastSnapshot !== undefined
          ? patch.lastSnapshot
          : existing.lastSnapshot,
      lastCheckedAt:
        patch.lastCheckedAt !== undefined
          ? patch.lastCheckedAt
          : existing.lastCheckedAt,
      lastTriggeredAt:
        patch.lastTriggeredAt !== undefined
          ? patch.lastTriggeredAt
          : existing.lastTriggeredAt,
      nextRunAt: patch.nextRunAt ?? existing.nextRunAt,
    };

    this.db
      .prepare(
        `UPDATE watches SET
          name = ?, description = ?, source_type = ?, source_config_json = ?,
          instructions = ?, interval_minutes = ?, priority = ?, status = ?,
          llm_provider = ?, notify_config_json = ?, last_hash = ?, last_snapshot = ?,
          last_checked_at = ?, last_triggered_at = ?, next_run_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        next.name,
        next.description,
        next.sourceType,
        JSON.stringify(next.sourceConfig),
        next.instructions,
        next.intervalMinutes,
        next.priority,
        next.status,
        next.llmProvider,
        JSON.stringify(next.notifyConfig),
        next.lastHash,
        next.lastSnapshot,
        next.lastCheckedAt,
        next.lastTriggeredAt,
        next.nextRunAt,
        nowIso(),
        id
      );

    return this.getWatch(id);
  }

  deleteWatch(id: string): boolean {
    const res = this.db.prepare("DELETE FROM watches WHERE id = ?").run(id);
    return Number(res.changes) > 0;
  }

  scheduleNextRun(watch: Watch, from = new Date()): string {
    const nextRunAt = addMinutesIso(watch.intervalMinutes, from);
    this.updateWatch(watch.id, { nextRunAt });
    return nextRunAt;
  }

  // ---- Queue ----

  private mapQueueItem(row: Record<string, unknown>): QueueItem {
    return {
      id: String(row.id),
      watchId: String(row.watch_id),
      watchName: String(row.watch_name),
      priority: row.priority as Priority,
      reason: String(row.reason),
      status: row.status as QueueStatus,
      snapshotHash: row.snapshot_hash ? String(row.snapshot_hash) : null,
      snapshotText: row.snapshot_text ? String(row.snapshot_text) : null,
      diffSummary: row.diff_summary ? String(row.diff_summary) : null,
      attempts: Number(row.attempts),
      availableAt: String(row.available_at),
      lastError: row.last_error ? String(row.last_error) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  enqueueWatch(params: {
    watch: Watch;
    reason: string;
    status: "pending" | "deferred_quota" | "deferred_cooldown";
    snapshotHash?: string | null;
    snapshotText?: string | null;
    diffSummary?: string | null;
    availableAt?: string;
  }): QueueItem {
    // Coalesce if an active queued item already exists for this watch
    const existing = this.db
      .prepare(
        `SELECT * FROM queue
         WHERE watch_id = ? AND status IN ('pending', 'deferred_quota', 'deferred_cooldown')
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(params.watch.id) as Record<string, unknown> | undefined;

    const now = nowIso();
    const availableAt = params.availableAt ?? now;

    if (existing) {
      this.db
        .prepare(
          `UPDATE queue SET
            priority = ?, reason = ?, status = ?, snapshot_hash = ?,
            snapshot_text = ?, diff_summary = ?, available_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          params.watch.priority,
          params.reason,
          params.status,
          params.snapshotHash ??
            (existing.snapshot_hash ? String(existing.snapshot_hash) : null),
          params.snapshotText ??
            (existing.snapshot_text ? String(existing.snapshot_text) : null),
          params.diffSummary ??
            (existing.diff_summary ? String(existing.diff_summary) : null),
          availableAt,
          now,
          String(existing.id)
        );
      return this.getQueueItem(String(existing.id))!;
    }

    const id = uid("q");
    this.db
      .prepare(
        `INSERT INTO queue (
          id, watch_id, watch_name, priority, reason, status,
          snapshot_hash, snapshot_text, diff_summary, attempts,
          available_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      )
      .run(
        id,
        params.watch.id,
        params.watch.name,
        params.watch.priority,
        params.reason,
        params.status,
        params.snapshotHash ?? null,
        params.snapshotText ?? null,
        params.diffSummary ?? null,
        availableAt,
        now,
        now
      );
    return this.getQueueItem(id)!;
  }

  getQueueItem(id: string): QueueItem | null {
    const row = this.db
      .prepare("SELECT * FROM queue WHERE id = ?")
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapQueueItem(row) : null;
  }

  listQueue(includeDone = false): QueueItem[] {
    const sql = includeDone
      ? "SELECT * FROM queue ORDER BY updated_at DESC LIMIT 100"
      : "SELECT * FROM queue WHERE status IN ('pending', 'deferred_quota', 'deferred_cooldown', 'running') ORDER BY created_at ASC";
    const rows = this.db.prepare(sql).all() as Record<string, unknown>[];
    return rows
      .map((r) => this.mapQueueItem(r))
      .sort((a, b) => {
        const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        if (pDiff !== 0) return pDiff;
        return a.createdAt.localeCompare(b.createdAt);
      });
  }

  updateQueueItem(
    id: string,
    patch: Partial<{
      status: QueueStatus;
      reason: string;
      attempts: number;
      availableAt: string;
      lastError: string | null;
    }>
  ): void {
    const existing = this.getQueueItem(id);
    if (!existing) return;
    this.db
      .prepare(
        `UPDATE queue SET status = ?, reason = ?, attempts = ?, available_at = ?, last_error = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.status ?? existing.status,
        patch.reason ?? existing.reason,
        patch.attempts ?? existing.attempts,
        patch.availableAt ?? existing.availableAt,
        patch.lastError !== undefined ? patch.lastError : existing.lastError,
        nowIso(),
        id
      );
  }

  completeQueuedForWatch(watchId: string): void {
    this.db
      .prepare(
        `UPDATE queue SET status = 'done', updated_at = ?
         WHERE watch_id = ? AND status IN ('pending', 'deferred_quota', 'deferred_cooldown')`
      )
      .run(nowIso(), watchId);
  }

  // ---- Runs ----

  recordRun(run: Omit<RunRecord, "id">): RunRecord {
    const id = uid("r");
    this.db
      .prepare(
        `INSERT INTO runs (
          id, watch_id, watch_name, started_at, finished_at, outcome,
          tokens_in, tokens_out, estimated_cost_usd, provider, model, summary
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        run.watchId,
        run.watchName,
        run.startedAt,
        run.finishedAt,
        run.outcome,
        run.tokensIn,
        run.tokensOut,
        run.estimatedCostUsd,
        run.provider,
        run.model,
        run.summary
      );
    return { id, ...run };
  }

  listRuns(limit = 50): RunRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM runs ORDER BY finished_at DESC LIMIT ?")
      .all(limit) as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      watchId: String(row.watch_id),
      watchName: String(row.watch_name),
      startedAt: String(row.started_at),
      finishedAt: String(row.finished_at),
      outcome: row.outcome as RunRecord["outcome"],
      tokensIn: Number(row.tokens_in),
      tokensOut: Number(row.tokens_out),
      estimatedCostUsd: Number(row.estimated_cost_usd),
      provider: row.provider ? String(row.provider) : null,
      model: row.model ? String(row.model) : null,
      summary: String(row.summary ?? ""),
    }));
  }

  // ---- Findings ----

  createFinding(input: Omit<Finding, "id" | "acknowledged" | "createdAt">): Finding {
    const id = uid("f");
    const createdAt = nowIso();
    this.db
      .prepare(
        `INSERT INTO findings (
          id, watch_id, watch_name, priority, title, summary, rationale,
          suggested_action, source_url, delivered_discord, delivered_email,
          box_file_id, box_file_name, box_web_url, acknowledged, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        id,
        input.watchId,
        input.watchName,
        input.priority,
        input.title,
        input.summary,
        input.rationale,
        input.suggestedAction,
        input.sourceUrl,
        input.deliveredDiscord ? 1 : 0,
        input.deliveredEmail ? 1 : 0,
        input.boxFileId,
        input.boxFileName,
        input.boxWebUrl,
        createdAt
      );
    return { id, ...input, acknowledged: false, createdAt };
  }

  listFindings(limit = 50): Finding[] {
    const rows = this.db
      .prepare("SELECT * FROM findings ORDER BY created_at DESC LIMIT ?")
      .all(limit) as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      watchId: String(row.watch_id),
      watchName: String(row.watch_name),
      priority: row.priority as Priority,
      title: String(row.title),
      summary: String(row.summary),
      rationale: String(row.rationale ?? ""),
      suggestedAction: row.suggested_action
        ? String(row.suggested_action)
        : null,
      sourceUrl: row.source_url ? String(row.source_url) : null,
      deliveredDiscord: Boolean(row.delivered_discord),
      deliveredEmail: Boolean(row.delivered_email),
      boxFileId: row.box_file_id ? String(row.box_file_id) : null,
      boxFileName: row.box_file_name ? String(row.box_file_name) : null,
      boxWebUrl: row.box_web_url ? String(row.box_web_url) : null,
      acknowledged: Boolean(row.acknowledged),
      createdAt: String(row.created_at),
    }));
  }

  acknowledgeFinding(id: string): boolean {
    const res = this.db
      .prepare("UPDATE findings SET acknowledged = 1 WHERE id = ?")
      .run(id);
    return Number(res.changes) > 0;
  }

  setFindingBoxFile(
    id: string,
    box: { fileId?: string; fileName?: string; webUrl?: string }
  ): void {
    this.db
      .prepare(
        "UPDATE findings SET box_file_id = ?, box_file_name = ?, box_web_url = ? WHERE id = ?"
      )
      .run(box.fileId ?? null, box.fileName ?? null, box.webUrl ?? null, id);
  }

  // ---- Usage Ledger & Cooldowns ----

  recordUsageEvent(event: {
    provider: string;
    model: string;
    watchId?: string | null;
    tokensIn: number;
    tokensOut: number;
    estimatedCostUsd: number;
    statusCode?: number;
  }): void {
    this.db
      .prepare(
        `INSERT INTO usage_events (
          id, provider, model, watch_id, tokens_in, tokens_out,
          estimated_cost_usd, status_code, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        uid("u"),
        event.provider,
        event.model,
        event.watchId ?? null,
        event.tokensIn,
        event.tokensOut,
        event.estimatedCostUsd,
        event.statusCode ?? 200,
        nowIso()
      );
  }

  setProviderCooldown(params: {
    provider: string;
    reason: string;
    cooldownUntil: string;
    remainingHeader?: string | null;
  }): void {
    this.db
      .prepare(
        `INSERT INTO provider_cooldowns (provider, reason, cooldown_until, remaining_header, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(provider) DO UPDATE SET
           reason = excluded.reason,
           cooldown_until = excluded.cooldown_until,
           remaining_header = excluded.remaining_header,
           updated_at = excluded.updated_at`
      )
      .run(
        params.provider,
        params.reason,
        params.cooldownUntil,
        params.remainingHeader ?? null,
        nowIso()
      );
  }

  clearProviderCooldown(provider?: string): void {
    if (provider) {
      this.db
        .prepare("DELETE FROM provider_cooldowns WHERE provider = ?")
        .run(provider);
    } else {
      this.db.prepare("DELETE FROM provider_cooldowns").run();
    }
  }

  getActiveCooldowns(now = nowIso()): ProviderCooldown[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM provider_cooldowns WHERE cooldown_until > ? ORDER BY cooldown_until ASC"
      )
      .all(now) as Record<string, unknown>[];
    return rows.map((row) => ({
      provider: String(row.provider),
      reason: String(row.reason),
      cooldownUntil: String(row.cooldown_until),
      remainingHeader: row.remaining_header
        ? String(row.remaining_header)
        : null,
      updatedAt: String(row.updated_at),
    }));
  }

  getUsageSnapshot(nowDate = new Date()): UsageSnapshot {
    const policy = this.getUsagePolicy();
    const hourAgo = new Date(nowDate.getTime() - 3_600_000).toISOString();
    const dayAgo = new Date(nowDate.getTime() - 86_400_000).toISOString();

    const hourly = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(tokens_in + tokens_out), 0) AS tokens,
           COALESCE(SUM(estimated_cost_usd), 0) AS cost,
           COUNT(*) AS calls
         FROM usage_events WHERE created_at >= ?`
      )
      .get(hourAgo) as { tokens: number; cost: number; calls: number };

    const daily = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(tokens_in + tokens_out), 0) AS tokens,
           COALESCE(SUM(estimated_cost_usd), 0) AS cost,
           COUNT(*) AS calls
         FROM usage_events WHERE created_at >= ?`
      )
      .get(dayAgo) as { tokens: number; cost: number; calls: number };

    const saved = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM runs
         WHERE outcome = 'no_change' AND finished_at >= ?`
      )
      .get(dayAgo) as { cnt: number };

    const pctHourlyTokens =
      policy.hourlyTokenLimit > 0
        ? (Number(hourly.tokens) / policy.hourlyTokenLimit) * 100
        : 0;
    const pctDailyTokens =
      policy.dailyTokenLimit > 0
        ? (Number(daily.tokens) / policy.dailyTokenLimit) * 100
        : 0;
    const pctHourlyCost =
      policy.hourlyCostLimitUsd > 0
        ? (Number(hourly.cost) / policy.hourlyCostLimitUsd) * 100
        : 0;
    const pctDailyCost =
      policy.dailyCostLimitUsd > 0
        ? (Number(daily.cost) / policy.dailyCostLimitUsd) * 100
        : 0;

    const realPct = Math.max(
      pctHourlyTokens,
      pctDailyTokens,
      pctHourlyCost,
      pctDailyCost
    );
    const effectiveUtilizationPct = Math.min(
      100,
      Math.round(Math.max(realPct, policy.simulatedUsagePct) * 10) / 10
    );

    const allPriorities: Priority[] = ["critical", "high", "normal", "low"];
    const allowedPriorities: Priority[] = [];
    const deferredPriorities: Priority[] = [];

    for (const p of allPriorities) {
      if (this.canPriorityRun(p, effectiveUtilizationPct, policy)) {
        allowedPriorities.push(p);
      } else {
        deferredPriorities.push(p);
      }
    }

    return {
      policy,
      hourlyTokens: Number(hourly.tokens),
      dailyTokens: Number(daily.tokens),
      hourlyCostUsd: Math.round(Number(hourly.cost) * 10000) / 10000,
      dailyCostUsd: Math.round(Number(daily.cost) * 10000) / 10000,
      hourlyCalls: Number(hourly.calls),
      dailyCalls: Number(daily.calls),
      savedZeroTokenChecks: Number(saved.cnt),
      effectiveUtilizationPct,
      allowedPriorities,
      deferredPriorities,
      cooldowns: this.getActiveCooldowns(nowDate.toISOString()),
    };
  }

  canPriorityRun(
    priority: Priority,
    utilizationPct: number,
    policy: UsagePolicy
  ): boolean {
    if (utilizationPct >= 100) return false;
    if (priority === "critical") return true;
    if (priority === "high") return utilizationPct < policy.highDeferThresholdPct;
    if (priority === "normal")
      return utilizationPct < policy.normalDeferThresholdPct;
    return utilizationPct < policy.lowDeferThresholdPct;
  }
}
