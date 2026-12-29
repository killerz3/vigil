import { EventEmitter } from "node:events";
import { VigilStore } from "../db/store.js";
import { ConnectorRegistry } from "../connectors/discovery.js";
import { LlmClient, QuotaRateLimitError } from "../connectors/llm.js";
import { computeLineDiff, SourceFetcher, sourceUrlFor } from "../connectors/sources.js";
import { DeliveryClient } from "../connectors/delivery.js";
import {
  CreateWatchInput,
  Finding,
  QueueItem,
  RunRecord,
  Watch,
} from "../types.js";

export interface TickReport {
  startedAt: string;
  finishedAt: string;
  processedQueueItems: number;
  checkedWatches: number;
  zeroTokenNoChange: number;
  deferredToQueue: number;
  alertsCreated: number;
  errors: number;
  runs: RunRecord[];
}

export class VigilOrchestrator extends EventEmitter {
  public readonly store: VigilStore;
  public readonly registry: ConnectorRegistry;
  public readonly llm: LlmClient;
  public readonly fetcher: SourceFetcher;
  public readonly delivery: DeliveryClient;
  private tickInFlight: Promise<TickReport> | null = null;

  constructor(deps: {
    store: VigilStore;
    registry?: ConnectorRegistry;
    llm?: LlmClient;
    fetcher?: SourceFetcher;
    delivery?: DeliveryClient;
  }) {
    super();
    this.store = deps.store;
    this.registry = deps.registry ?? new ConnectorRegistry();
    this.llm = deps.llm ?? new LlmClient(this.registry);
    this.fetcher = deps.fetcher ?? new SourceFetcher(this.registry);
    this.delivery = deps.delivery ?? new DeliveryClient(this.registry);
  }

  private notifyChange(event = "state_updated"): void {
    this.emit("change", { event, at: new Date().toISOString() });
  }

  async createWatchFromPrompt(
    prompt: string,
    createdBy = "user"
  ): Promise<Watch> {
    const { spec, llm } = await this.llm.compileNaturalLanguageWatch(prompt);
    if (llm && (llm.tokensIn > 0 || llm.tokensOut > 0)) {
      this.store.recordUsageEvent({
        provider: llm.provider,
        model: llm.model,
        tokensIn: llm.tokensIn,
        tokensOut: llm.tokensOut,
        estimatedCostUsd: llm.estimatedCostUsd,
        statusCode: 200,
      });
    }
    const watch = this.store.createWatch({ ...spec, createdBy });
    this.notifyChange("watch_created");
    return watch;
  }

  createWatch(input: CreateWatchInput): Watch {
    const watch = this.store.createWatch(input);
    this.notifyChange("watch_created");
    return watch;
  }

  async runTick(options?: { maxItems?: number }): Promise<TickReport> {
    if (this.tickInFlight) {
      return this.tickInFlight;
    }
    this.tickInFlight = this.executeTick(options?.maxItems ?? 25).finally(
      () => {
        this.tickInFlight = null;
      }
    );
    return this.tickInFlight;
  }

  private async executeTick(maxItems: number): Promise<TickReport> {
    const startedAt = new Date().toISOString();
    const runs: RunRecord[] = [];
    let processedQueueItems = 0;
    let checkedWatches = 0;
    let zeroTokenNoChange = 0;
    let deferredToQueue = 0;
    let alertsCreated = 0;
    let errors = 0;

    const handledWatchIds = new Set<string>();

    // 1. Drain eligible queued items first (priority + FIFO). The gate below is
    //    free to re-check, so items drain on the first tick after quota or a
    //    cooldown clears; availableAt is only the estimated retry time.
    const nowIso = new Date().toISOString();
    const queue = this.store.listQueue(false);
    for (const item of queue) {
      if (runs.length >= maxItems) break;
      const watch = this.store.getWatch(item.watchId);
      if (!watch || watch.status === "paused") {
        this.store.updateQueueItem(item.id, { status: "done" });
        continue;
      }

      const gate = await this.checkUsageGate(watch);
      if (!gate.allowed) {
        this.store.updateQueueItem(item.id, {
          status:
            gate.kind === "cooldown" ? "deferred_cooldown" : "deferred_quota",
          reason: gate.reason,
          availableAt: gate.availableAt ?? nowIso,
        });
        this.store.updateWatch(watch.id, {
          status: gate.kind === "cooldown" ? "cooldown" : "queued_quota",
        });
        handledWatchIds.add(watch.id);
        continue;
      }

      processedQueueItems++;
      handledWatchIds.add(watch.id);
      const run = await this.processQueuedItem(watch, item);
      runs.push(run);
      if (run.outcome === "alert") alertsCreated++;
      else if (run.outcome === "queued_quota" || run.outcome === "queued_cooldown")
        deferredToQueue++;
      else if (run.outcome === "error") errors++;
    }

    // 2. Check due watches in priority order
    const dueWatches = this.store.listDueWatches(new Date().toISOString());
    for (const watch of dueWatches) {
      if (runs.length >= maxItems) break;
      if (handledWatchIds.has(watch.id)) continue;

      checkedWatches++;
      const run = await this.evaluateWatch(watch, { forceEval: false });
      runs.push(run);
      if (run.outcome === "no_change") zeroTokenNoChange++;
      else if (run.outcome === "alert") alertsCreated++;
      else if (
        run.outcome === "queued_quota" ||
        run.outcome === "queued_cooldown"
      )
        deferredToQueue++;
      else if (run.outcome === "error") errors++;
    }

    this.notifyChange("tick_completed");

    return {
      startedAt,
      finishedAt: new Date().toISOString(),
      processedQueueItems,
      checkedWatches,
      zeroTokenNoChange,
      deferredToQueue,
      alertsCreated,
      errors,
      runs,
    };
  }

  async runWatchNow(
    watchId: string,
    opts?: { forceEval?: boolean }
  ): Promise<RunRecord> {
    const watch = this.store.getWatch(watchId);
    if (!watch) {
      throw new Error(`Watch not found: ${watchId}`);
    }
    const run = await this.evaluateWatch(watch, {
      forceEval: opts?.forceEval ?? true,
    });
    this.notifyChange("watch_run");
    return run;
  }

  private async checkUsageGate(watch: Watch): Promise<
    | { allowed: true; provider: string | null }
    | {
        allowed: false;
        kind: "quota" | "cooldown";
        reason: string;
        availableAt?: string;
      }
  > {
    const usage = this.store.getUsageSnapshot();
    const llmConnector = await this.registry.resolveBestLlm(watch.llmProvider);
    const provider = llmConnector?.provider ?? null;

    // 1. Check active 429 provider cooldown
    if (provider) {
      const cd = usage.cooldowns.find((c) => c.provider === provider);
      if (cd) {
        return {
          allowed: false,
          kind: "cooldown",
          reason: `Provider "${provider}" in cooldown until ${cd.cooldownUntil} (${cd.reason})`,
          availableAt: cd.cooldownUntil,
        };
      }
    }

    // 2. Check usage priority headroom
    if (!usage.allowedPriorities.includes(watch.priority)) {
      const threshold =
        watch.priority === "low"
          ? usage.policy.lowDeferThresholdPct
          : watch.priority === "normal"
            ? usage.policy.normalDeferThresholdPct
            : watch.priority === "high"
              ? usage.policy.highDeferThresholdPct
              : 100;
      return {
        allowed: false,
        kind: "quota",
        reason: `Usage at ${usage.effectiveUtilizationPct}% (>= ${threshold}% gate for "${watch.priority}" priority); queued until quota frees up`,
        availableAt: new Date(Date.now() + 60_000).toISOString(),
      };
    }

    return { allowed: true, provider };
  }

  private async processQueuedItem(
    watch: Watch,
    item: QueueItem
  ): Promise<RunRecord> {
    const startedAt = new Date().toISOString();
    this.store.updateQueueItem(item.id, {
      status: "running",
      attempts: item.attempts + 1,
    });

    try {
      let snapshotText = item.snapshotText;
      let snapshotHash = item.snapshotHash;
      let diffSummary = item.diffSummary;

      if (!snapshotText || !snapshotHash) {
        const fetched = await this.fetcher.fetch(watch);
        snapshotText = fetched.text;
        snapshotHash = fetched.hash;
        diffSummary = computeLineDiff(watch.lastSnapshot, fetched.text);
      }

      const run = await this.runLlmAndDeliver({
        watch,
        startedAt,
        snapshotHash,
        snapshotText,
        diffSummary: diffSummary ?? "Queued update",
        sourceUrl: sourceUrlFor(watch),
        queueItemId: item.id,
      });

      if (run.outcome !== "queued_cooldown" && run.outcome !== "queued_quota") {
        this.store.updateQueueItem(item.id, { status: "done", lastError: null });
      }
      return run;
    } catch (err) {
      const msg = (err as Error).message;
      this.store.updateQueueItem(item.id, {
        status: "failed",
        lastError: msg,
      });
      this.store.updateWatch(watch.id, { status: "error" });
      this.store.scheduleNextRun(watch);
      return this.store.recordRun({
        watchId: watch.id,
        watchName: watch.name,
        startedAt,
        finishedAt: new Date().toISOString(),
        outcome: "error",
        tokensIn: 0,
        tokensOut: 0,
        estimatedCostUsd: 0,
        provider: null,
        model: null,
        summary: `Queued run failed: ${msg}`,
      });
    }
  }

  private async evaluateWatch(
    watch: Watch,
    opts: { forceEval: boolean }
  ): Promise<RunRecord> {
    const startedAt = new Date().toISOString();
    let fetched;
    try {
      fetched = await this.fetcher.fetch(watch);
    } catch (err) {
      const msg = (err as Error).message;
      this.store.updateWatch(watch.id, {
        status: "error",
        lastCheckedAt: new Date().toISOString(),
      });
      this.store.scheduleNextRun(watch);
      return this.store.recordRun({
        watchId: watch.id,
        watchName: watch.name,
        startedAt,
        finishedAt: new Date().toISOString(),
        outcome: "error",
        tokensIn: 0,
        tokensOut: 0,
        estimatedCostUsd: 0,
        provider: null,
        model: null,
        summary: `Fetch error: ${msg}`,
      });
    }

    // Zero-token fast path: unchanged content does NOT spend LLM quota!
    if (!opts.forceEval && watch.lastHash && watch.lastHash === fetched.hash) {
      const now = new Date();
      this.store.updateWatch(watch.id, {
        status: "active",
        lastCheckedAt: now.toISOString(),
      });
      this.store.scheduleNextRun(watch, now);
      return this.store.recordRun({
        watchId: watch.id,
        watchName: watch.name,
        startedAt,
        finishedAt: now.toISOString(),
        outcome: "no_change",
        tokensIn: 0,
        tokensOut: 0,
        estimatedCostUsd: 0,
        provider: null,
        model: null,
        summary: `Unchanged (SHA-256 ${fetched.hash.slice(0, 10)}) — 0 LLM tokens used.`,
      });
    }

    const diffSummary = computeLineDiff(watch.lastSnapshot, fetched.text);

    // Check usage/quota gate BEFORE calling the LLM
    const gate = await this.checkUsageGate(watch);
    if (!gate.allowed) {
      this.store.enqueueWatch({
        watch,
        reason: gate.reason,
        status:
          gate.kind === "cooldown" ? "deferred_cooldown" : "deferred_quota",
        snapshotHash: fetched.hash,
        snapshotText: fetched.text,
        diffSummary,
        availableAt: gate.availableAt,
      });
      const now = new Date();
      this.store.updateWatch(watch.id, {
        status: gate.kind === "cooldown" ? "cooldown" : "queued_quota",
        lastCheckedAt: now.toISOString(),
      });
      this.store.scheduleNextRun(watch, now);
      return this.store.recordRun({
        watchId: watch.id,
        watchName: watch.name,
        startedAt,
        finishedAt: now.toISOString(),
        outcome: gate.kind === "cooldown" ? "queued_cooldown" : "queued_quota",
        tokensIn: 0,
        tokensOut: 0,
        estimatedCostUsd: 0,
        provider: null,
        model: null,
        summary: gate.reason,
      });
    }

    const run = await this.runLlmAndDeliver({
      watch,
      startedAt,
      snapshotHash: fetched.hash,
      snapshotText: fetched.text,
      diffSummary,
      sourceUrl: fetched.sourceUrl,
    });
    // A fresh evaluation supersedes any older snapshot still waiting in the queue
    if (run.outcome === "alert" || run.outcome === "no_signal") {
      this.store.completeQueuedForWatch(watch.id);
    }
    return run;
  }

  private async runLlmAndDeliver(params: {
    watch: Watch;
    startedAt: string;
    snapshotHash: string;
    snapshotText: string;
    diffSummary: string;
    sourceUrl: string | null;
    queueItemId?: string;
  }): Promise<RunRecord> {
    const { watch, startedAt } = params;
    try {
      const judgment = await this.llm.judgeChange({
        watchName: watch.name,
        instructions: watch.instructions,
        sourceType: watch.sourceType,
        diffSummary: params.diffSummary,
        snapshotExcerpt: params.snapshotText,
        preferredProvider: watch.llmProvider,
      });

      const { llm } = judgment;
      if (llm.tokensIn > 0 || llm.tokensOut > 0) {
        this.store.recordUsageEvent({
          provider: llm.provider,
          model: llm.model,
          watchId: watch.id,
          tokensIn: llm.tokensIn,
          tokensOut: llm.tokensOut,
          estimatedCostUsd: llm.estimatedCostUsd,
          statusCode: 200,
        });
      }

      const now = new Date();
      const nowIso = now.toISOString();

      if (!judgment.shouldAlert) {
        this.store.updateWatch(watch.id, {
          status: "active",
          lastHash: params.snapshotHash,
          lastSnapshot: params.snapshotText,
          lastCheckedAt: nowIso,
        });
        this.store.scheduleNextRun(watch, now);
        return this.store.recordRun({
          watchId: watch.id,
          watchName: watch.name,
          startedAt,
          finishedAt: nowIso,
          outcome: "no_signal",
          tokensIn: llm.tokensIn,
          tokensOut: llm.tokensOut,
          estimatedCostUsd: llm.estimatedCostUsd,
          provider: llm.provider,
          model: llm.model,
          summary: `Changed, filtered out as noise: ${judgment.rationale || judgment.summary}`,
        });
      }

      // Deliver via connected Sprites Connectors (Discord, AgentMail, Box)
      const delivery = await this.delivery.deliver(watch, {
        title: judgment.title,
        summary: judgment.summary,
        rationale: judgment.rationale,
        suggestedAction: judgment.suggestedAction,
        sourceUrl: params.sourceUrl,
        diffSummary: params.diffSummary,
      });

      const finding: Finding = this.store.createFinding({
        watchId: watch.id,
        watchName: watch.name,
        priority: watch.priority,
        title: judgment.title,
        summary: judgment.summary,
        rationale: judgment.rationale,
        suggestedAction: judgment.suggestedAction,
        sourceUrl: params.sourceUrl,
        deliveredDiscord: Boolean(delivery.discord?.ok),
        deliveredEmail: Boolean(delivery.agentmail?.ok),
        boxFileId: delivery.box?.fileId ?? null,
        boxFileName: delivery.box?.fileName ?? null,
        boxWebUrl: delivery.box?.webUrl ?? null,
      });

      this.store.updateWatch(watch.id, {
        status: "active",
        lastHash: params.snapshotHash,
        lastSnapshot: params.snapshotText,
        lastCheckedAt: nowIso,
        lastTriggeredAt: nowIso,
      });
      this.store.scheduleNextRun(watch, now);

      const deliveryNotes = [
        delivery.discord
          ? `Discord:${delivery.discord.ok ? "ok" : "skip"}`
          : null,
        delivery.agentmail
          ? `Email:${delivery.agentmail.ok ? "ok" : "skip"}`
          : null,
        delivery.box ? `Box:${delivery.box.ok ? "archived" : "skip"}` : null,
      ]
        .filter(Boolean)
        .join(", ");

      return this.store.recordRun({
        watchId: watch.id,
        watchName: watch.name,
        startedAt,
        finishedAt: nowIso,
        outcome: "alert",
        tokensIn: llm.tokensIn,
        tokensOut: llm.tokensOut,
        estimatedCostUsd: llm.estimatedCostUsd,
        provider: llm.provider,
        model: llm.model,
        summary: `Alert "${finding.title}"${deliveryNotes ? ` (${deliveryNotes})` : ""}`,
      });
    } catch (err) {
      if (err instanceof QuotaRateLimitError) {
        const cooldownUntil = new Date(
          Date.now() + err.retryAfterSeconds * 1000
        ).toISOString();
        this.store.recordUsageEvent({
          provider: err.provider,
          model: "rate-limited",
          watchId: watch.id,
          tokensIn: 0,
          tokensOut: 0,
          estimatedCostUsd: 0,
          statusCode: err.statusCode,
        });
        this.store.setProviderCooldown({
          provider: err.provider,
          reason: err.message,
          cooldownUntil,
          remainingHeader: err.remainingHeader,
        });
        if (params.queueItemId) {
          this.store.updateQueueItem(params.queueItemId, {
            status: "deferred_cooldown",
            reason: err.message,
            availableAt: cooldownUntil,
          });
        } else {
          this.store.enqueueWatch({
            watch,
            reason: err.message,
            status: "deferred_cooldown",
            snapshotHash: params.snapshotHash,
            snapshotText: params.snapshotText,
            diffSummary: params.diffSummary,
            availableAt: cooldownUntil,
          });
        }
        this.store.updateWatch(watch.id, { status: "cooldown" });
        this.store.scheduleNextRun(watch);
        return this.store.recordRun({
          watchId: watch.id,
          watchName: watch.name,
          startedAt,
          finishedAt: new Date().toISOString(),
          outcome: "queued_cooldown",
          tokensIn: 0,
          tokensOut: 0,
          estimatedCostUsd: 0,
          provider: err.provider,
          model: null,
          summary: `Hit ${err.statusCode} on ${err.provider}; queued & cooling down until ${cooldownUntil}`,
        });
      }

      const msg = (err as Error).message;
      this.store.updateWatch(watch.id, { status: "error" });
      this.store.scheduleNextRun(watch);
      return this.store.recordRun({
        watchId: watch.id,
        watchName: watch.name,
        startedAt,
        finishedAt: new Date().toISOString(),
        outcome: "error",
        tokensIn: 0,
        tokensOut: 0,
        estimatedCostUsd: 0,
        provider: null,
        model: null,
        summary: `Evaluation error: ${msg}`,
      });
    }
  }
}
