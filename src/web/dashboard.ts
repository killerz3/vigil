import { CLIENT_JS } from "./ui/client.js";
import { STYLES } from "./ui/styles.js";

const FAVICON =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#11181b"/><path d="M7 9.5 16 25 25 9.5" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16" cy="9.5" r="3.2" fill="#2fbf85"/></svg>`
  );

const FONTS =
  "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&family=Host+Grotesk:wght@400;500;600&display=swap";

const lane = (id: string, name: string, bars: number): string => {
  const rects = [0, 1, 2, 3]
    .map(
      (i) =>
        `<rect x="${i * 4}" y="${9 - i * 3}" width="2.6" height="${3 + i * 3}" rx=".8" opacity="${i < bars ? 1 : 0.22}"/>`
    )
    .join("");
  return `<div class="lane" id="lane-${id}">
          <span class="lane-name"><svg width="15" height="12" viewBox="0 0 15 12" fill="currentColor" aria-hidden="true">${rects}</svg>${name}</span>
          <div class="track"><div class="open"><div class="fill"></div></div><i class="gate"></i></div>
          <span class="lane-state" id="state-${id}"></span>
        </div>`;
};

const tab = (id: string, label: string, extra = ""): string =>
  `<button class="tab" role="tab" id="tab-${id}" aria-controls="view-${id}" aria-selected="${id === "overview"}" data-act="view" data-view="${id}">${label}${extra}</button>`;

const chip = (label: string, prompt: string): string =>
  `<button class="chip" type="button" data-act="chip" data-prompt="${prompt}">${label}</button>`;

const radio = (name: string, value: string, label: string, checked = false): string =>
  `<label><input type="radio" name="${name}" value="${value}"${checked ? " checked" : ""} />${label}</label>`;

// The page is static, so it is assembled once at import and served from memory.
const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Vigil</title>
<meta name="description" content="One Sprite automation, unlimited watches, and a queue that respects your model quota." />
<link rel="icon" href="${FAVICON}" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="${FONTS}" />
<script>
  (function () {
    var t = null;
    try { t = localStorage.getItem("vigil-theme"); } catch (e) {}
    document.documentElement.dataset.theme = t || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  })();
</script>
<style>${STYLES}</style>
</head>
<body>
<header class="top">
  <div class="wrap">
    <a class="brand" id="brand" href="/" aria-label="Vigil home">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6 12 20.5 20.5 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle class="lamp" cx="12" cy="6.4" r="2.7"/></svg>
      Vigil
    </a>
    <nav class="tabs" role="tablist" aria-label="Views">
      ${tab("overview", "Overview")}
      ${tab("findings", "Findings", `<span class="count" id="nFindings" hidden>0</span>`)}
      ${tab("activity", "Activity")}
      ${tab("connect", "Connect")}
    </nav>
    <div class="top-right">
      <span class="live"><span class="dot" id="liveDot"></span><span id="where">Connecting</span></span>
      <button class="icon-btn" data-act="theme" title="Switch theme" aria-label="Switch between light and dark theme">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 2.4a5.6 5.6 0 0 1 0 11.2z" fill="currentColor"/></svg>
      </button>
      <button class="btn ink" id="tick" data-act="tick" title="Drain the queue and check every watch that is due">Run tick</button>
    </div>
  </div>
</header>

<main class="wrap">
  <h1 class="sr">Vigil</h1>

  <div class="view" id="view-overview" role="tabpanel" aria-labelledby="tab-overview">
    <section class="ask" aria-label="Ask Vigil">
      <form class="ask-box" id="askForm">
        <input id="ask" type="text" autocomplete="off" aria-label="Describe what to watch" placeholder="What should Vigil watch for you?" />
        <kbd aria-hidden="true">/</kbd>
        <button class="btn quiet" type="button" data-act="new" title="Set every field yourself (N)">Use form</button>
        <button class="btn ink" type="submit" id="askGo">Add watch</button>
      </form>
      <div class="chips">
        <span>Try</span>
        ${chip("flyctl releases, critical", "Watch superfly/flyctl releases hourly, critical, archive to Box")}
        ${chip("New connector PRs, high", "Watch superfly/sprites-connectors PRs every 30m, high priority, alert on new AI connectors and archive to Box")}
        ${chip("Hack-mas partners, normal", "Watch https://fly.io/hackmas/ every 60m, normal priority, alert on new daily partner challenges and archive to Box")}
        ${chip("Hacker News, low", "Watch https://hnrss.org/frontpage RSS feed every 120m, low priority, alert on Fly.io Sprites or personal agents")}
      </div>
    </section>

    <section class="quota" aria-label="Quota and priority gates">
      <div class="gauge">
        <div class="gauge-head">
          <h2 id="verdict" aria-live="polite">Reading quota</h2>
          <span class="seg-label">Simulate</span>
          <div class="seg" role="group" aria-label="Simulate quota pressure">
            <button data-act="sim" data-sim="0" aria-pressed="false">Normal <small>0%</small></button>
            <button data-act="sim" data-sim="70" aria-pressed="false">Tight <small>70%</small></button>
            <button data-act="sim" data-sim="88" aria-pressed="false">Heavy <small>88%</small></button>
            <button data-act="sim" data-sim="100" aria-pressed="false">Spent <small>100%</small></button>
          </div>
        </div>
        <div class="lanes" id="lanes">
          ${lane("critical", "Critical", 4)}
          ${lane("high", "High", 3)}
          ${lane("normal", "Normal", 2)}
          ${lane("low", "Low", 1)}
          <div class="plot" id="plot" title="Drag to simulate quota pressure">
            <div class="needle" id="needle" style="left:0%"><button type="button" class="knob" id="knob" role="slider" aria-label="Simulated quota pressure" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">0%</button></div>
            <div class="axis" id="axis" aria-hidden="true"></div>
          </div>
        </div>
      </div>
      <dl class="ledger" id="ledger"></dl>
    </section>

    <div class="cols">
      <section aria-label="Watches">
        <div class="head"><h2>Watches</h2><span class="count" id="nWatches">0</span></div>
        <div id="watches"></div>
      </section>
      <aside class="rail">
        <section aria-label="Queue">
          <div class="head"><h2>Queue</h2><span class="count" id="nQueue">0</span></div>
          <ol id="queue"></ol>
        </section>
        <section aria-label="Recent activity">
          <div class="head"><h2>Recent activity</h2><button class="btn quiet sm" data-act="view" data-view="activity">See all</button></div>
          <ul id="recent"></ul>
        </section>
      </aside>
    </div>
  </div>

  <div class="view" id="view-findings" role="tabpanel" aria-labelledby="tab-findings" hidden>
    <div class="page-head">
      <div><h1>Findings</h1><p>Changes that matched your instructions, with a copy of each report in Box when the watch asks for one.</p></div>
      <div class="seg" role="group" aria-label="Filter findings">
        <button data-act="filter" data-filter="all" aria-pressed="true">All</button>
        <button data-act="filter" data-filter="unread" aria-pressed="false">Unread</button>
        <button data-act="filter" data-filter="box" aria-pressed="false">In Box</button>
      </div>
    </div>
    <div class="reader" id="reader" hidden><div class="f-list" id="fList"></div><article class="f-body" id="fBody"></article></div>
    <div class="empty" id="noFindings"></div>
  </div>

  <div class="view" id="view-activity" role="tabpanel" aria-labelledby="tab-activity" hidden>
    <div class="page-head"><div><h1>Activity</h1><p>The last 40 runs. Unchanged sources stop at the hash check and use no tokens.</p></div></div>
    <table class="table" id="runsTable" hidden>
      <thead><tr><th>Outcome</th><th>Watch</th><th>Detail</th><th class="num tok">Tokens</th><th class="num">When</th></tr></thead>
      <tbody id="runs"></tbody>
    </table>
    <div class="empty" id="noRuns"><strong>No runs yet</strong>Run a tick to check every watch that is due.</div>
  </div>

  <div class="view" id="view-connect" role="tabpanel" aria-labelledby="tab-connect" hidden>
    <div class="page-head"><div><h1>Connect</h1><p>Credentials stay in the Fly.io gateway. Vigil calls each service through it and never stores a key on the Sprite.</p></div></div>
    <div class="connect">
      <section aria-label="Sprites Connectors">
        <div class="head" style="margin-bottom:8px"><h2>Sprites Connectors</h2><button class="btn quiet sm" data-act="refresh">Refresh</button></div>
        <ul id="connectors"></ul>
      </section>
      <div>
        <section class="step">
          <h2>Wake the Sprite with one automation</h2>
          <p>Every five minutes it runs due watches, drains the queue and goes back to sleep.</p>
          <div class="code"><pre id="autoCode">fly sprites automations create vigil-tick \\
  --sprite &lt;your-sprite&gt; \\
  --cron "*/5 * * * *" \\
  --exec "vigil tick"</pre><button class="copy" data-act="copy" data-from="autoCode">Copy</button></div>
        </section>
        <section class="step">
          <div class="step-head"><h2>Let your coding agents add watches</h2>
            <div class="seg" role="group" aria-label="MCP client">
              <button data-act="mcp" data-mcp="json" aria-pressed="true">JSON</button>
              <button data-act="mcp" data-mcp="claude" aria-pressed="false">Claude Code</button>
              <button data-act="mcp" data-mcp="codex" aria-pressed="false">Codex</button>
            </div>
          </div>
          <p>Vigil is an MCP server, so an agent can register a watch instead of writing a cron script.</p>
          <div class="code"><pre id="mcpCode"></pre><button class="copy" data-act="copy" data-from="mcpCode">Copy</button></div>
          <div class="tools mono"><span>ask_vigil</span><span>add_watch</span><span>list_watches</span><span>run_watch</span><span>run_tick</span><span>queue_status</span><span>usage_status</span><span>list_findings</span></div>
        </section>
      </div>
    </div>
  </div>
</main>

<footer class="bar"><div class="wrap">
  <span class="bar-label" id="barLabel">Sprites Connectors</span>
  <ul id="bar"></ul>
  <span class="bar-end" id="barEnd">No keys on disk</span>
</div></footer>

<dialog id="dialog" aria-labelledby="formTitle">
  <form id="form">
    <div class="d-head"><h2 id="formTitle">New watch</h2><button class="icon-btn" type="button" data-act="close-form" aria-label="Close"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button></div>
    <div class="d-body">
      <div class="field"><label for="i-name">Name</label><input id="i-name" name="name" autofocus required maxlength="80" placeholder="flyctl releases" /></div>
      <div class="field"><label for="i-int">Check</label><select id="i-int" name="intervalMinutes"><option value="5">Every 5 min</option><option value="15">Every 15 min</option><option value="30" selected>Every 30 min</option><option value="60">Every hour</option><option value="120">Every 2 hours</option><option value="360">Every 6 hours</option><option value="1440">Every day</option></select></div>
      <fieldset class="field full"><legend>Source</legend><div class="seg">
        ${radio("sourceType", "github", "GitHub", true)}${radio("sourceType", "web", "Web page")}${radio("sourceType", "rss", "RSS")}${radio("sourceType", "json", "JSON API")}
      </div></fieldset>
      <div class="field" id="f-repo"><label for="i-repo">Repository</label><input id="i-repo" name="repo" placeholder="superfly/flyctl" pattern="(https?://github\\.com/)?[\\w.\\-]+/[\\w.\\-]+/?" title="owner/repo" /></div>
      <div class="field" id="f-feed"><label for="i-feed">Feed</label><select id="i-feed" name="feed"><option value="pulls">Pull requests</option><option value="issues">Issues</option><option value="releases">Releases</option><option value="commits">Commits</option></select></div>
      <div class="field full" id="f-url"><label for="i-url">URL</label><input id="i-url" name="url" type="url" placeholder="https://fly.io/hackmas/" /></div>
      <div class="field full"><label for="i-inst">Tell me when</label><textarea id="i-inst" name="instructions" required placeholder="A new release changes how Sprites or Machines behave"></textarea></div>
      <fieldset class="field full"><legend>Priority</legend><div class="seg">
        ${radio("priority", "critical", "Critical")}${radio("priority", "high", "High")}${radio("priority", "normal", "Normal", true)}${radio("priority", "low", "Low")}
      </div><span class="hint" id="prioHint"></span></fieldset>
      <div class="field"><label for="i-disc">Discord channel ID <span class="hint" id="discordHint">not connected</span></label><input id="i-disc" name="discordChannelId" inputmode="numeric" pattern="\\d{15,22}" title="15 to 22 digits" placeholder="Optional" /></div>
      <div class="field"><label for="i-mail">Email alerts to <span class="hint" id="mailHint">AgentMail not connected</span></label><input id="i-mail" name="agentmailTo" type="email" placeholder="Optional" /></div>
      <div class="field full" id="f-inbox" hidden><label for="i-inbox">AgentMail inbox ID</label><input id="i-inbox" name="agentmailInboxId" placeholder="Sends from this inbox" /></div>
      <div class="field full"><label class="switch"><input type="checkbox" name="boxArchive" checked /><span><b>Archive findings to Box</b><span class="hint" id="boxHint"></span></span><i></i></label></div>
    </div>
    <div class="d-foot"><span class="d-err" id="formErr" role="alert"></span><button class="btn quiet" type="button" data-act="close-form">Cancel</button><button class="btn ink" type="submit" id="formGo">Add watch</button></div>
  </form>
</dialog>

<div id="toast" role="status" aria-live="polite"></div>
<script>${CLIENT_JS}</script>
</body>
</html>`;

export function renderDashboardHtml(): string {
  return HTML;
}
