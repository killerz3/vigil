export function renderDashboardHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Vigil · Usage-Aware Watcher Agent for Fly.io Sprites</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'%3E%3Crect width='36' height='36' rx='10' fill='%236d4aff'/%3E%3Cpath d='M10 10l8 17 8-17' fill='none' stroke='%23fff' stroke-width='4.5'/%3E%3C/svg%3E" />
  <style>
    :root {
      color-scheme: dark;
      --bg: #0b0d12;
      --surface: #121620;
      --surface-2: #181d2b;
      --border: #252c3f;
      --text: #e7ecf7;
      --muted: #8b96b0;
      --accent: #7c5cff;
      --accent-2: #a78bfa;
      --green: #22c55e;
      --amber: #f59e0b;
      --red: #ef4444;
      --cyan: #38bdf8;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: var(--sans);
      background: radial-gradient(circle at top right, #171330 0%, var(--bg) 42%);
      color: var(--text);
      line-height: 1.45;
      min-height: 100vh;
    }
    a { color: var(--accent-2); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .wrap { max-width: 1280px; margin: 0 auto; padding: 20px 20px 64px; }

    header {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: 12px; margin-bottom: 18px;
      padding-bottom: 14px; border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo {
      width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
      background: linear-gradient(135deg, var(--accent), #4f46e5);
      display: grid; place-items: center; font-weight: 800; font-size: 18px; color: #fff;
      box-shadow: 0 0 24px rgba(124, 92, 255, 0.35);
    }
    h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
    .subtitle { font-size: 12.5px; color: var(--muted); }
    .header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

    .badge {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 999px;
      border: 1px solid var(--border); background: var(--surface-2); color: var(--text);
      font-family: var(--mono);
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--green); }
    .dot.warn { background: var(--amber); }
    .dot.err { background: var(--red); }

    button {
      font-family: var(--sans); font-size: 12.5px; font-weight: 600;
      padding: 7px 12px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--surface-2); color: var(--text); cursor: pointer;
      transition: background 0.15s, border-color 0.15s, transform 0.05s;
    }
    button:hover { background: #21283b; border-color: #3a4563; }
    button:active { transform: translateY(1px); }
    button.primary { background: #6d4aff; border-color: #6d4aff; color: #fff; }
    button.primary:hover { background: #5f3bf2; }
    button.sm { padding: 4px 8px; font-size: 11.5px; border-radius: 6px; }
    button.danger { color: #fca5a5; border-color: rgba(239,68,68,0.35); }
    button.danger:hover { background: rgba(239,68,68,0.14); }
    button:disabled { opacity: 0.5; cursor: not-allowed; }

    .card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 12px; padding: 16px; margin-bottom: 16px;
    }
    .card-header {
      display: flex; align-items: center; justify-content: space-between;
      gap: 10px; margin-bottom: 12px; flex-wrap: wrap;
    }
    .card-title { font-size: 13.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin: 0; }

    /* Ask Vigil bar */
    .ask-row { display: flex; gap: 8px; }
    .ask-row input {
      flex: 1; background: var(--bg); color: var(--text);
      border: 1px solid var(--border); border-radius: 9px;
      padding: 10px 14px; font-size: 13.5px; outline: none;
    }
    .ask-row input:focus { border-color: var(--accent); }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 9px; }
    .chip {
      font-size: 11.5px; color: var(--muted); background: var(--bg);
      border: 1px solid var(--border); border-radius: 999px;
      padding: 4px 10px; cursor: pointer;
    }
    .chip:hover { color: var(--text); border-color: var(--accent); }

    /* Usage meter */
    .meter-wrap { position: relative; height: 14px; background: var(--bg); border-radius: 999px; border: 1px solid var(--border); overflow: hidden; margin: 8px 0 12px; }
    .meter-fill { height: 100%; transition: width 0.25s ease; border-radius: 999px; background: linear-gradient(90deg, var(--green), var(--amber) 70%, var(--red)); }
    .meter-tick { position: absolute; top: 0; bottom: 0; width: 1px; background: rgba(255,255,255,0.28); }
    .metrics-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 12px; }
    .metric { background: var(--bg); border: 1px solid var(--border); border-radius: 9px; padding: 10px 12px; }
    .metric-label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .metric-val { font-family: var(--mono); font-size: 17px; font-weight: 700; margin-top: 2px; }
    .sim-bar {
      display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
      padding: 10px 12px; background: var(--bg); border: 1px dashed var(--border); border-radius: 9px;
      font-size: 12px;
    }
    .sim-bar input[type="range"] { width: 160px; accent-color: var(--accent); }

    /* Connectors strip */
    .conn-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(138px, 1fr)); gap: 8px; }
    .conn-pill {
      background: var(--bg); border: 1px solid var(--border); border-radius: 9px;
      padding: 8px 10px; font-size: 12px;
    }
    .conn-pill.connected { border-color: rgba(34,197,94,0.45); background: rgba(34,197,94,0.06); }
    .conn-pill.local_env { border-color: rgba(56,189,248,0.45); background: rgba(56,189,248,0.06); }
    .conn-top { display: flex; justify-content: space-between; align-items: center; font-weight: 700; }
    .conn-status { font-family: var(--mono); font-size: 10.5px; color: var(--muted); margin-top: 3px; }

    /* Main layout */
    .cols { display: grid; grid-template-columns: 1.25fr 1fr; gap: 16px; }
    @media (max-width: 960px) { .cols { grid-template-columns: 1fr; } }

    .item {
      background: var(--bg); border: 1px solid var(--border); border-radius: 10px;
      padding: 11px 12px; margin-bottom: 9px;
    }
    .item:last-child { margin-bottom: 0; }
    .item-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; flex-wrap: wrap; }
    .item-title { font-weight: 700; font-size: 13.5px; }
    .item-meta { font-size: 11.5px; color: var(--muted); font-family: var(--mono); margin-top: 4px; display: flex; gap: 8px; flex-wrap: wrap; }
    .item-desc { font-size: 12.5px; color: #c7d1e6; margin: 6px 0; }
    .item-actions { display: flex; gap: 5px; flex-wrap: wrap; }

    .pill {
      display: inline-block; font-family: var(--mono); font-size: 10.5px; font-weight: 700;
      padding: 2px 7px; border-radius: 999px; text-transform: uppercase;
    }
    .p-critical { background: rgba(239,68,68,0.18); color: #fca5a5; }
    .p-high { background: rgba(245,158,11,0.18); color: #fcd34d; }
    .p-normal { background: rgba(56,189,248,0.16); color: #7dd3fc; }
    .p-low { background: rgba(139,150,176,0.18); color: #cbd5e1; }

    .s-active, .s-alert { background: rgba(34,197,94,0.16); color: #86efac; }
    .s-queued_quota, .s-deferred_quota { background: rgba(245,158,11,0.18); color: #fde68a; }
    .s-cooldown, .s-deferred_cooldown, .s-queued_cooldown { background: rgba(239,68,68,0.18); color: #fca5a5; }
    .s-paused, .s-no_change, .s-no_signal { background: rgba(139,150,176,0.16); color: #cbd5e1; }
    .s-error { background: rgba(239,68,68,0.22); color: #fecaca; }

    .empty { color: var(--muted); font-size: 12.5px; padding: 14px 4px; text-align: center; }
    pre.code {
      background: var(--bg); border: 1px solid var(--border); border-radius: 9px;
      padding: 12px; font-family: var(--mono); font-size: 11.5px; overflow-x: auto;
      color: #cbd5e1; margin: 8px 0 0;
    }
    #toast {
      position: fixed; bottom: 18px; right: 18px; background: var(--surface-2);
      border: 1px solid var(--accent); color: var(--text); padding: 10px 14px;
      border-radius: 10px; font-size: 12.5px; display: none; z-index: 99;
      box-shadow: 0 10px 30px rgba(0,0,0,0.45);
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand">
        <div class="logo">V</div>
        <div>
          <h1>Vigil</h1>
          <div class="subtitle">Usage-aware personal watcher agent · One Fly Sprite automation, unlimited watches, zero keys on disk</div>
        </div>
      </div>
      <div class="header-actions">
        <span class="badge" id="envBadge"><span class="dot"></span> Loading…</span>
        <span class="badge" id="sseBadge"><span class="dot"></span> Live</span>
        <button id="seedBtn">Seed Demo Watches</button>
        <button class="primary" id="tickBtn">Run Tick Now</button>
      </div>
    </header>

    <!-- Ask Vigil Natural Language Watch Creator -->
    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Ask Vigil to Watch Something</h2>
        <span style="font-size:12px;color:var(--muted)">Plain English → declarative watch (replaces ad-hoc cron scripts)</span>
      </div>
      <div class="ask-row">
        <input id="askInput" type="text" placeholder="e.g. Watch superfly/sprites-connectors PRs every 30m, high priority, archive findings to Box" />
        <button class="primary" id="askBtn">Add Watch</button>
      </div>
      <div class="chips">
        <span class="chip" data-prompt="Watch superfly/sprites-connectors PRs every 30m, high priority, alert on new AI/Box connectors and archive to Box">+ GitHub Connectors PRs (high · Box)</span>
        <span class="chip" data-prompt="Watch https://fly.io/hackmas/ every 60m, normal priority, alert on new daily partner challenges and archive to Box">+ Fly.io Hack-mas Page (normal · Box)</span>
        <span class="chip" data-prompt="Watch https://hnrss.org/frontpage RSS feed every 120m, low priority, alert on Fly.io Sprites or personal agents">+ HN Agents Feed (low)</span>
      </div>
    </section>

    <!-- Usage & Quota Gate Panel -->
    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Usage Ledger &amp; Priority Quota Gates</h2>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap" id="gateSummary"></div>
      </div>
      <div class="meter-wrap">
        <div class="meter-fill" id="meterFill" style="width:0%"></div>
        <div class="meter-tick" style="left:60%" title="60%: low priority defers"></div>
        <div class="meter-tick" style="left:80%" title="80%: normal priority defers"></div>
        <div class="meter-tick" style="left:95%" title="95%: high priority defers"></div>
      </div>
      <div class="metrics-grid" id="metricsGrid"></div>
      <div class="sim-bar">
        <strong>Quota Pressure Demo:</strong>
        <input type="range" id="simSlider" min="0" max="100" value="0" />
        <span class="badge" id="simVal">0%</span>
        <button class="sm" data-sim="0">Normal (0%)</button>
        <button class="sm" data-sim="70">Tight (70% · defers low)</button>
        <button class="sm" data-sim="88">High (88% · defers normal+low)</button>
        <button class="sm" data-sim="100">Exhausted (100% · queues all)</button>
        <button class="sm" id="clearCdBtn" style="margin-left:auto;display:none">Clear 429 Cooldowns</button>
      </div>
    </section>

    <!-- Fly Sprites Connectors -->
    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Fly.io Sprites Connectors (Zero Keys on Disk)</h2>
        <button class="sm" id="refreshConnBtn">Refresh Connectors</button>
      </div>
      <div class="conn-grid" id="connGrid"></div>
    </section>

    <div class="cols">
      <!-- Left column: Watches + Queue -->
      <div>
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Registered Watches (<span id="watchCount">0</span>)</h2>
          </div>
          <div id="watchesList"></div>
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Deferred Quota Queue (<span id="queueCount">0</span>)</h2>
            <span style="font-size:11.5px;color:var(--muted)">Drains automatically in priority order when quota frees up</span>
          </div>
          <div id="queueList"></div>
        </section>
      </div>

      <!-- Right column: Findings + Recent Runs -->
      <div>
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Findings &amp; Box Archive (<span id="findingCount">0</span>)</h2>
          </div>
          <div id="findingsList"></div>
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Recent Runs (<span id="runCount">0</span>)</h2>
          </div>
          <div id="runsList"></div>
        </section>
      </div>
    </div>

    <!-- MCP & Sprite Automation snippet -->
    <section class="card">
      <div class="card-header">
        <h2 class="card-title">For Your Coding Agents (MCP + Single Sprite Automation)</h2>
        <span style="font-size:12px;color:var(--muted)">Claude Code, Codex, Gemini CLI &amp; Antigravity register watches via MCP instead of writing cron scripts</span>
      </div>
      <pre class="code"># 1. Register ONE Fly Sprites Automation to wake this Sprite every 5m &amp; drain the queue:
fly sprites automations create vigil-tick --sprite &lt;your-sprite&gt; --cron "*/5 * * * *" --exec "vigil tick"

# 2. Point any coding agent on this Sprite at Vigil's MCP server:
{ "mcpServers": { "vigil": { "command": "vigil", "args": ["mcp"] } } }</pre>
    </section>
  </div>

  <div id="toast"></div>

  <script>
    const $ = (id) => document.getElementById(id);
    let state = null;

    function esc(str) {
      return String(str ?? "").replace(/[&<>"']/g, (c) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      }[c]));
    }

    function relTime(iso) {
      if (!iso) return "never";
      const diff = Math.round((Date.now() - Date.parse(iso)) / 1000);
      if (diff < 0) {
        const s = Math.abs(diff);
        if (s < 60) return "in " + s + "s";
        if (s < 3600) return "in " + Math.round(s / 60) + "m";
        return "in " + Math.round(s / 3600) + "h";
      }
      if (diff < 60) return diff + "s ago";
      if (diff < 3600) return Math.round(diff / 60) + "m ago";
      return Math.round(diff / 3600) + "h ago";
    }

    function toast(msg) {
      const el = $("toast");
      el.textContent = msg;
      el.style.display = "block";
      clearTimeout(toast._t);
      toast._t = setTimeout(() => { el.style.display = "none"; }, 3200);
    }

    async function api(path, opts = {}) {
      const res = await fetch(path, {
        headers: { "content-type": "application/json" },
        ...opts,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Request failed: " + res.status);
      return data;
    }

    async function loadState(refresh = false) {
      state = await api("/api/state" + (refresh ? "?refresh=1" : ""));
      render();
    }

    function render() {
      if (!state) return;
      const { watches, queue, runs, findings, usage, connectors, onSprite } = state;

      $("envBadge").innerHTML = onSprite
        ? '<span class="dot"></span> Fly.io Sprite'
        : '<span class="dot warn"></span> Local Dev Mode';

      $("seedBtn").style.display = watches.length === 0 ? "inline-block" : "none";

      // Usage & Quota Gates
      const pct = usage.effectiveUtilizationPct;
      $("meterFill").style.width = Math.min(100, pct) + "%";
      // Scale the gradient to the whole track so colour reflects actual utilization
      $("meterFill").style.backgroundSize = (pct > 0 ? 10000 / pct : 100) + "% 100%";
      $("simSlider").value = usage.policy.simulatedUsagePct;
      $("simVal").textContent = usage.policy.simulatedUsagePct + "% sim";
      $("clearCdBtn").style.display = usage.cooldowns.length > 0 ? "inline-block" : "none";

      $("gateSummary").innerHTML =
        usage.allowedPriorities.map((p) => '<span class="pill s-active">RUN: ' + p + '</span>').join(" ") +
        " " +
        usage.deferredPriorities.map((p) => '<span class="pill s-queued_quota">QUEUE: ' + p + '</span>').join(" ");

      $("metricsGrid").innerHTML = [
        { l: "Utilization", v: pct + "%" },
        { l: "Hourly Tokens", v: usage.hourlyTokens.toLocaleString() + " / " + usage.policy.hourlyTokenLimit.toLocaleString() },
        { l: "Daily Cost", v: "$" + usage.dailyCostUsd.toFixed(4) + " / $" + usage.policy.dailyCostLimitUsd.toFixed(2) },
        { l: "0-Token Skips (24h)", v: String(usage.savedZeroTokenChecks) },
        { l: "Active Cooldowns", v: String(usage.cooldowns.length) },
      ].map((m) =>
        '<div class="metric"><div class="metric-label">' + esc(m.l) + '</div><div class="metric-val">' + esc(m.v) + '</div></div>'
      ).join("");

      // Connectors
      $("connGrid").innerHTML = connectors.map((c) => {
        const cls = c.match === "connected" ? "connected" : c.match === "local_env" ? "local_env" : "";
        const link = c.setupUrl && c.match !== "connected"
          ? ' · <a href="' + esc(c.setupUrl) + '" target="_blank" rel="noopener">setup</a>'
          : "";
        return '<div class="conn-pill ' + cls + '" title="' + esc(c.detail) + '">' +
          '<div class="conn-top"><span>' + esc(c.provider) + '</span><span style="font-size:10px;color:var(--muted)">' + esc(c.category) + '</span></div>' +
          '<div class="conn-status">' + esc(c.match) + link + '</div>' +
        '</div>';
      }).join("");

      // Watches
      $("watchCount").textContent = watches.length;
      if (watches.length === 0) {
        $("watchesList").innerHTML = '<div class="empty">No watches yet. Ask Vigil above or click <strong>Seed Demo Watches</strong>.</div>';
      } else {
        $("watchesList").innerHTML = watches.map((w) => {
          const target = w.sourceType === "github"
            ? w.sourceConfig.repo + " (" + w.sourceConfig.feed + ")"
            : w.sourceConfig.url;
          const notifyBadges = [
            w.notifyConfig?.boxArchive ? '<span class="pill p-normal">Box</span>' : "",
            w.notifyConfig?.discordChannelId ? '<span class="pill p-high">Discord</span>' : "",
            w.notifyConfig?.agentmailTo ? '<span class="pill p-low">Email</span>' : "",
          ].filter(Boolean).join(" ");
          return '<div class="item">' +
            '<div class="item-top">' +
              '<div>' +
                '<span class="item-title">' + esc(w.name) + '</span> ' +
                '<span class="pill p-' + esc(w.priority) + '">' + esc(w.priority) + '</span> ' +
                '<span class="pill s-' + esc(w.status) + '">' + esc(w.status) + '</span> ' +
                notifyBadges +
              '</div>' +
              '<div class="item-actions">' +
                '<button class="sm" onclick="runWatch(\\'' + esc(w.id) + '\\')">Run</button>' +
                '<button class="sm" onclick="togglePause(\\'' + esc(w.id) + '\\', \\'' + esc(w.status) + '\\')">' + (w.status === "paused" ? "Resume" : "Pause") + '</button>' +
                '<button class="sm danger" onclick="delWatch(\\'' + esc(w.id) + '\\')">Del</button>' +
              '</div>' +
            '</div>' +
            '<div class="item-desc">' + esc(w.instructions) + '</div>' +
            '<div class="item-meta">' +
              '<span>' + esc(w.sourceType) + ': ' + esc(target) + '</span>' +
              '<span>every ' + w.intervalMinutes + 'm</span>' +
              '<span>checked ' + relTime(w.lastCheckedAt) + '</span>' +
              '<span>next ' + relTime(w.nextRunAt) + '</span>' +
              '<span>by ' + esc(w.createdBy) + '</span>' +
            '</div>' +
          '</div>';
        }).join("");
      }

      // Queue
      $("queueCount").textContent = queue.length;
      if (queue.length === 0) {
        $("queueList").innerHTML = '<div class="empty">Queue empty — all eligible watches are caught up. Raise Quota Pressure above &amp; click Run Tick to see queuing in action.</div>';
      } else {
        $("queueList").innerHTML = queue.map((q) =>
          '<div class="item">' +
            '<div class="item-top">' +
              '<div><span class="item-title">' + esc(q.watchName) + '</span> ' +
                '<span class="pill p-' + esc(q.priority) + '">' + esc(q.priority) + '</span> ' +
                '<span class="pill s-' + esc(q.status) + '">' + esc(q.status) + '</span></div>' +
              '<span style="font-family:var(--mono);font-size:11px;color:var(--muted)">attempts: ' + q.attempts + '</span>' +
            '</div>' +
            '<div class="item-desc">' + esc(q.reason) + '</div>' +
            '<div class="item-meta"><span>queued ' + relTime(q.createdAt) + '</span><span>retry ' + relTime(q.availableAt) + '</span>' +
              (q.snapshotHash ? '<span>snapshot cached (' + esc(q.snapshotHash.slice(0, 8)) + ')</span>' : '') +
            '</div>' +
          '</div>'
        ).join("");
      }

      // Findings
      $("findingCount").textContent = findings.length;
      if (findings.length === 0) {
        $("findingsList").innerHTML = '<div class="empty">No findings yet. Run a watch or tick to capture your first alert.</div>';
      } else {
        $("findingsList").innerHTML = findings.map((f) =>
          '<div class="item" style="' + (f.acknowledged ? 'opacity:0.65' : '') + '">' +
            '<div class="item-top">' +
              '<div><span class="item-title">' + esc(f.title) + '</span> <span class="pill p-' + esc(f.priority) + '">' + esc(f.priority) + '</span></div>' +
              '<div class="item-actions">' +
                (!f.boxFileId ? '<button class="sm" onclick="archiveBox(\\'' + esc(f.id) + '\\')">Archive to Box</button>' : '') +
                (!f.acknowledged ? '<button class="sm" onclick="ackFinding(\\'' + esc(f.id) + '\\')">Ack</button>' : '<span class="pill s-no_change">acked</span>') +
              '</div>' +
            '</div>' +
            '<div class="item-desc">' + esc(f.summary) + '</div>' +
            (f.suggestedAction ? '<div class="item-desc" style="color:var(--accent-2)">→ ' + esc(f.suggestedAction) + '</div>' : '') +
            '<div class="item-meta">' +
              '<span>' + esc(f.watchName) + '</span>' +
              '<span>' + relTime(f.createdAt) + '</span>' +
              (f.deliveredDiscord ? '<span>✓ Discord</span>' : '') +
              (f.deliveredEmail ? '<span>✓ AgentMail</span>' : '') +
              (f.boxWebUrl ? '<a href="' + esc(f.boxWebUrl) + '" target="_blank" rel="noopener">✓ Box: ' + esc(f.boxFileName || f.boxFileId) + '</a>' : '') +
              (f.sourceUrl ? '<a href="' + esc(f.sourceUrl) + '" target="_blank" rel="noopener">source ↗</a>' : '') +
            '</div>' +
          '</div>'
        ).join("");
      }

      // Runs
      $("runCount").textContent = runs.length;
      if (runs.length === 0) {
        $("runsList").innerHTML = '<div class="empty">No runs yet.</div>';
      } else {
        $("runsList").innerHTML = runs.slice(0, 15).map((r) =>
          '<div class="item">' +
            '<div class="item-top">' +
              '<div><span class="item-title">' + esc(r.watchName) + '</span> <span class="pill s-' + esc(r.outcome) + '">' + esc(r.outcome) + '</span></div>' +
              '<span style="font-family:var(--mono);font-size:11px;color:var(--muted)">' + (r.tokensIn + r.tokensOut) + ' tok · ' + relTime(r.finishedAt) + '</span>' +
            '</div>' +
            '<div class="item-meta"><span>' + esc(r.summary) + '</span>' +
              (r.provider ? '<span>(' + esc(r.provider) + (r.model ? '/' + esc(r.model) : '') + ')</span>' : '') +
            '</div>' +
          '</div>'
        ).join("");
      }
    }

    // Actions
    window.runWatch = async (id) => {
      toast("Running watch…");
      try {
        const { run } = await api("/api/watches/" + encodeURIComponent(id) + "/run", {
          method: "POST",
          body: JSON.stringify({ forceEval: true }),
        });
        toast("Run complete: " + run.outcome);
        await loadState();
      } catch (e) { toast("Error: " + e.message); }
    };

    window.togglePause = async (id, status) => {
      const next = status === "paused" ? "active" : "paused";
      await api("/api/watches/" + encodeURIComponent(id), {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      toast(next === "paused" ? "Watch paused" : "Watch resumed");
      await loadState();
    };

    window.delWatch = async (id) => {
      await api("/api/watches/" + encodeURIComponent(id), { method: "DELETE" });
      toast("Watch deleted");
      await loadState();
    };

    window.ackFinding = async (id) => {
      await api("/api/findings/" + encodeURIComponent(id) + "/ack", { method: "POST" });
      await loadState();
    };

    window.archiveBox = async (id) => {
      toast("Archiving to Box connector…");
      try {
        const res = await api("/api/findings/" + encodeURIComponent(id) + "/archive-box", { method: "POST" });
        toast(res.box?.detail || "Archived to Box");
        await loadState();
      } catch (e) { toast("Box: " + e.message); }
    };

    async function setSimUsage(val) {
      await api("/api/usage/policy", {
        method: "PATCH",
        body: JSON.stringify({ simulatedUsagePct: Number(val) }),
      });
      await loadState();
    }

    $("askBtn").onclick = async () => {
      const prompt = $("askInput").value.trim();
      if (!prompt) return;
      $("askBtn").disabled = true;
      try {
        const { watch } = await api("/api/watches/compile", {
          method: "POST",
          body: JSON.stringify({ prompt }),
        });
        $("askInput").value = "";
        toast("Registered watch: " + watch.name);
        await loadState();
      } catch (e) {
        toast("Error: " + e.message);
      } finally {
        $("askBtn").disabled = false;
      }
    };

    $("askInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") $("askBtn").click();
    });

    document.querySelectorAll(".chip").forEach((el) => {
      el.onclick = () => {
        $("askInput").value = el.dataset.prompt;
        $("askInput").focus();
      };
    });

    $("tickBtn").onclick = async () => {
      $("tickBtn").disabled = true;
      toast("Running orchestrator tick…");
      try {
        const { report } = await api("/api/tick", { method: "POST" });
        toast(
          "Tick done · checked " + report.checkedWatches +
          ", drained " + report.processedQueueItems +
          ", queued " + report.deferredToQueue +
          ", alerts " + report.alertsCreated
        );
        await loadState();
      } catch (e) {
        toast("Tick failed: " + e.message);
      } finally {
        $("tickBtn").disabled = false;
      }
    };

    $("seedBtn").onclick = async () => {
      const res = await api("/api/seed", { method: "POST" });
      toast("Seeded " + res.seeded + " demo watches");
      await loadState();
    };

    $("refreshConnBtn").onclick = async () => {
      toast("Refreshing Fly Sprites Connectors…");
      await loadState(true);
    };

    $("simSlider").onchange = (e) => setSimUsage(e.target.value);
    document.querySelectorAll("[data-sim]").forEach((btn) => {
      btn.onclick = () => setSimUsage(btn.dataset.sim);
    });

    $("clearCdBtn").onclick = async () => {
      await api("/api/usage/clear-cooldowns", { method: "POST" });
      toast("Cleared provider cooldowns");
      await loadState();
    };

    // Live SSE subscription
    const es = new EventSource("/api/events");
    es.onmessage = () => loadState();
    es.onerror = () => {
      $("sseBadge").innerHTML = '<span class="dot warn"></span> Reconnecting';
    };
    es.onopen = () => {
      $("sseBadge").innerHTML = '<span class="dot"></span> Live';
    };

    loadState();
  </script>
</body>
</html>`;
}
