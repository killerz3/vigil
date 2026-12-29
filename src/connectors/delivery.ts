import { ConnectorRegistry } from "./discovery.js";
import { DeliveryResult, Finding, Watch } from "../types.js";

function sanitizeFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "finding"
  );
}

export class DeliveryClient {
  constructor(private readonly registry: ConnectorRegistry) {}

  async deliver(
    watch: Watch,
    findingDraft: {
      title: string;
      summary: string;
      rationale: string;
      suggestedAction: string | null;
      sourceUrl: string | null;
      diffSummary: string;
    }
  ): Promise<DeliveryResult> {
    const result: DeliveryResult = {};
    const cfg = watch.notifyConfig ?? {};

    const discordChannelId =
      cfg.discordChannelId || process.env.VIGIL_DEFAULT_DISCORD_CHANNEL_ID;
    if (discordChannelId) {
      result.discord = await this.sendDiscord(
        discordChannelId,
        watch,
        findingDraft
      );
    }

    const agentmailTo =
      cfg.agentmailTo || process.env.VIGIL_DEFAULT_AGENTMAIL_TO;
    const agentmailInboxId =
      cfg.agentmailInboxId || process.env.VIGIL_DEFAULT_AGENTMAIL_INBOX_ID;
    if (agentmailTo && agentmailInboxId) {
      result.agentmail = await this.sendAgentMail(
        agentmailInboxId,
        agentmailTo,
        watch,
        findingDraft
      );
    }

    const shouldArchiveBox =
      cfg.boxArchive ?? process.env.VIGIL_DEFAULT_BOX_ARCHIVE === "true";
    if (shouldArchiveBox) {
      result.box = await this.archiveToBox(
        watch,
        findingDraft,
        cfg.boxFolderName || "Vigil Findings"
      );
    }

    return result;
  }

  private async sendDiscord(
    channelId: string,
    watch: Watch,
    finding: {
      title: string;
      summary: string;
      rationale: string;
      suggestedAction: string | null;
      sourceUrl: string | null;
    }
  ): Promise<{ ok: boolean; detail: string }> {
    const connector = await this.registry.resolve("discord");
    if (
      (connector.match !== "connected" && connector.match !== "local_env") ||
      !connector.gatewayBaseUrl
    ) {
      return {
        ok: false,
        detail: "Discord connector not connected on this Sprite",
      };
    }

    const headers: Record<string, string> = {
      "content-type": "application/json",
      // Required by Discord API & forwarded by Fly Sprites discord connector
      "user-agent":
        "DiscordBot (https://github.com/superfly/sprites-connectors, 1.0)",
    };
    if (connector.authMode === "local_env") {
      const token = this.registry.getLocalSecret("discord");
      if (token) headers["authorization"] = `Bot ${token}`;
    }

    const lines = [
      `**[${watch.priority.toUpperCase()}] ${finding.title}**`,
      finding.summary,
      finding.suggestedAction ? `> Next: ${finding.suggestedAction}` : null,
      finding.sourceUrl ? `<${finding.sourceUrl}>` : null,
    ].filter(Boolean);

    try {
      const res = await fetch(
        `${connector.gatewayBaseUrl}/api/v10/channels/${encodeURIComponent(channelId)}/messages`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            content: lines.join("\n").slice(0, 1950),
            allowed_mentions: { parse: [] },
          }),
        }
      );
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return {
          ok: false,
          detail: `Discord ${res.status}: ${body.slice(0, 160)}`,
        };
      }
      return {
        ok: true,
        detail: `Posted to Discord channel ${channelId} via ${connector.authMode}`,
      };
    } catch (err) {
      return {
        ok: false,
        detail: `Discord request failed: ${(err as Error).message}`,
      };
    }
  }

  private async sendAgentMail(
    inboxId: string,
    to: string,
    watch: Watch,
    finding: {
      title: string;
      summary: string;
      rationale: string;
      suggestedAction: string | null;
      sourceUrl: string | null;
    }
  ): Promise<{ ok: boolean; detail: string }> {
    const connector = await this.registry.resolve("agentmail");
    if (
      (connector.match !== "connected" && connector.match !== "local_env") ||
      !connector.gatewayBaseUrl
    ) {
      return {
        ok: false,
        detail: "AgentMail connector not connected on this Sprite",
      };
    }

    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (connector.authMode === "local_env") {
      const token = this.registry.getLocalSecret("agentmail");
      if (token) headers["authorization"] = `Bearer ${token}`;
    }

    const text = [
      `Watch: ${watch.name} (${watch.priority})`,
      "",
      finding.summary,
      finding.rationale ? `\nWhy it matched: ${finding.rationale}` : "",
      finding.suggestedAction ? `\nSuggested action: ${finding.suggestedAction}` : "",
      finding.sourceUrl ? `\nSource: ${finding.sourceUrl}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const res = await fetch(
        `${connector.gatewayBaseUrl}/v0/inboxes/${encodeURIComponent(inboxId)}/messages/send`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            to: [to],
            subject: `[Vigil · ${watch.priority}] ${finding.title}`,
            text,
          }),
        }
      );
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return {
          ok: false,
          detail: `AgentMail ${res.status}: ${body.slice(0, 160)}`,
        };
      }
      return {
        ok: true,
        detail: `Sent AgentMail alert to ${to} via ${connector.authMode}`,
      };
    } catch (err) {
      return {
        ok: false,
        detail: `AgentMail request failed: ${(err as Error).message}`,
      };
    }
  }

  /**
   * Archive a structured Markdown report to Box via the Fly.io Box Sprites Connector.
   * Keeps Box OAuth credentials strictly off the Sprite.
   */
  async archiveToBox(
    watch: Watch,
    finding: {
      title: string;
      summary: string;
      rationale: string;
      suggestedAction: string | null;
      sourceUrl: string | null;
      diffSummary: string;
    },
    folderName = "Vigil Findings"
  ): Promise<NonNullable<DeliveryResult["box"]>> {
    const connector = await this.registry.resolve("box");
    if (
      (connector.match !== "connected" && connector.match !== "local_env") ||
      !connector.gatewayBaseUrl
    ) {
      return {
        ok: false,
        detail: "Box connector not connected on this Sprite",
      };
    }

    const authHeaders: Record<string, string> = {};
    if (connector.authMode === "local_env") {
      const token = this.registry.getLocalSecret("box");
      if (token) authHeaders["authorization"] = `Bearer ${token}`;
    }

    const apiBase = connector.gatewayBaseUrl;
    const uploadBase =
      connector.authMode === "local_env"
        ? "https://upload.box.com/api/2.0/files/content"
        : `${apiBase}/upload/files/content`;

    try {
      // 1. Find or create the target folder in Box root ("0")
      const folderId = await this.ensureBoxFolder(
        apiBase,
        folderName,
        authHeaders
      );

      // 2. Build a clean Markdown digest file
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const fileName = `${stamp}_${sanitizeFilename(watch.name)}.md`;
      const markdown = [
        `# ${finding.title}`,
        "",
        `- **Watch:** ${watch.name} (\`${watch.id}\`)`,
        `- **Priority:** ${watch.priority}`,
        `- **Source:** ${finding.sourceUrl ?? watch.sourceType}`,
        `- **Archived:** ${new Date().toISOString()}`,
        "",
        "## Summary",
        finding.summary,
        "",
        finding.rationale ? `## Why It Matched\n${finding.rationale}\n` : "",
        finding.suggestedAction
          ? `## Suggested Action\n${finding.suggestedAction}\n`
          : "",
        "## Captured Diff",
        "```",
        finding.diffSummary.slice(0, 8000),
        "```",
      ]
        .filter(Boolean)
        .join("\n");

      const makeForm = (): FormData => {
        const form = new FormData();
        form.append(
          "attributes",
          JSON.stringify({ name: fileName, parent: { id: folderId } })
        );
        form.append(
          "file",
          new Blob([markdown], { type: "text/markdown" }),
          fileName
        );
        return form;
      };

      // Try gateway upload path first; if gateway maps Box upload at /2.0/files/content, try that fallback
      let res = await fetch(uploadBase, {
        method: "POST",
        headers: authHeaders,
        body: makeForm(),
      });

      if (res.status === 404 && connector.authMode === "sprite_gateway") {
        res = await fetch(`${apiBase}/2.0/files/content`, {
          method: "POST",
          headers: authHeaders,
          body: makeForm(),
        });
      }

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return {
          ok: false,
          detail: `Box upload failed (${res.status}): ${body.slice(0, 180)}`,
        };
      }

      const uploaded = (await res.json()) as {
        entries?: Array<{ id?: string; name?: string }>;
      };
      const entry = uploaded.entries?.[0];
      const fileId = entry?.id ?? undefined;
      const webUrl = fileId ? `https://app.box.com/file/${fileId}` : undefined;
      return {
        ok: true,
        fileId,
        fileName: entry?.name ?? fileName,
        webUrl,
        detail: `Archived to Box folder "${folderName}" as ${entry?.name ?? fileName}`,
      };
    } catch (err) {
      return {
        ok: false,
        detail: `Box archive error: ${(err as Error).message}`,
      };
    }
  }

  private async ensureBoxFolder(
    apiBase: string,
    folderName: string,
    authHeaders: Record<string, string>
  ): Promise<string> {
    const listRes = await fetch(
      `${apiBase}/2.0/folders/0/items?fields=id,name,type&limit=100`,
      { headers: authHeaders }
    );
    if (listRes.ok) {
      const data = (await listRes.json()) as {
        entries?: Array<{ id: string; name: string; type: string }>;
      };
      const existing = (data.entries ?? []).find(
        (e) => e.type === "folder" && e.name === folderName
      );
      if (existing) return existing.id;
    }

    const createRes = await fetch(`${apiBase}/2.0/folders`, {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({ name: folderName, parent: { id: "0" } }),
    });
    if (createRes.ok) {
      const created = (await createRes.json()) as { id?: string };
      if (created.id) return created.id;
    }
    // Fallback to root folder "0" if creation failed (e.g. 409 conflict race)
    return "0";
  }

  async archiveExistingFindingToBox(
    watch: Watch,
    finding: Finding
  ): Promise<NonNullable<DeliveryResult["box"]>> {
    return this.archiveToBox(
      watch,
      {
        title: finding.title,
        summary: finding.summary,
        rationale: finding.rationale,
        suggestedAction: finding.suggestedAction,
        sourceUrl: finding.sourceUrl,
        diffSummary: finding.summary,
      },
      watch.notifyConfig.boxFolderName || "Vigil Findings"
    );
  }
}
