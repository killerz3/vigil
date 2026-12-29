/**
 * Vigil console client. Plain browser JavaScript, no build step and no framework.
 * Kept in String.raw, so it must not contain backticks or dollar-brace.
 */
export const CLIENT_JS = String.raw`
"use strict";
const $ = (id) => document.getElementById(id);
const PRIORITIES = ["critical", "high", "normal", "low"];
const LABEL = { critical: "Critical", high: "High", normal: "Normal", low: "Low" };
const VIEWS = ["overview", "findings", "activity", "connect"];
const NAMES = { anthropic: "Anthropic", openrouter: "OpenRouter", openai: "OpenAI", codex: "Codex", github: "GitHub", discord: "Discord", agentmail: "AgentMail", box: "Box" };
const JOBS = { llm: "Judges changes", source: "Reads repos", notify: "Sends alerts", archive: "Stores reports" };
const OUTCOME = {
  alert: ["", "Alert"], no_change: ["off", "Unchanged"], no_signal: ["off", "Filtered"],
  queued_quota: ["wait", "Queued"], queued_cooldown: ["stop", "Rate limited"], error: ["stop", "Error"],
};

let state = null;
let view = "overview";
let ticking = false;
let dragPct = null;
let findingFilter = "all";
let selectedFinding = null;
let armedDelete = null;
let editingId = null;
let loadSeq = 0;
const openRows = new Set();
const running = new Set();
let flash = new Set();
let entering = new Set();

/* ---------- helpers ---------- */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Source URLs come from watched content, so only ever link http(s).
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, one, many) => n + " " + (n === 1 ? one : many || one + "s");
const listWords = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
const compact = (n) => (n < 10000 ? n.toLocaleString("en-US") : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n));

function span(sec) {
  if (sec < 60) return Math.max(1, Math.round(sec)) + "s";
  if (sec < 5400) return Math.round(sec / 60) + "m";
  if (sec < 129600) return Math.round(sec / 3600) + "h";
  return Math.round(sec / 86400) + "d";
}
function ago(iso) {
  if (!iso) return "never";
  const s = (Date.now() - Date.parse(iso)) / 1000;
  return s < 5 ? "just now" : span(s) + " ago";
}
function until(iso) {
  const s = (Date.parse(iso) - Date.now()) / 1000;
  return s <= 0 ? "due now" : "in " + span(s);
}
const every = (m) => (m === 60 ? "hour" : m === 1440 ? "day" : m % 1440 === 0 ? m / 1440 + " days" : m % 60 === 0 ? m / 60 + " hours" : m + " min");

const ICON = {
  chev: '<path d="M6 3.5 10.5 8 6 12.5"/>',
  play: '<path d="M4.5 3.2v9.6L12.5 8z"/>',
  pause: '<path d="M5.5 3.5v9M10.5 3.5v9"/>',
  edit: '<path d="M10.8 2.9 13.1 5.2 5.4 12.9 2.6 13.4 3.1 10.6z"/>',
  trash: '<path d="M2.8 4.3h10.4M6.3 4.3V2.8h3.4v1.5M4.2 4.3l.6 8.9h6.4l.6-8.9"/>',
  spin: '<path d="M8 2a6 6 0 1 1-6 6"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5v-3h-8v8h3"/>',
  check: '<path d="M3 8.5 6.5 12 13 4.5"/>',
  box: '<path d="M2.5 5 8 2.3 13.5 5v6L8 13.7 2.5 11zM2.5 5 8 7.7 13.5 5M8 7.7v6"/>',
};
const icon = (n, size, cls) => '<svg class="' + (cls || "") + '" width="' + (size || 16) + '" height="' + (size || 16) + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[n] + "</svg>";

function signal(p) {
  const on = 4 - PRIORITIES.indexOf(p);
  let bars = "";
  for (let i = 0; i < 4; i++) bars += '<rect x="' + i * 4 + '" y="' + (9 - i * 3) + '" width="2.6" height="' + (3 + i * 3) + '" rx=".8" opacity="' + (i < on ? 1 : 0.22) + '"/>';
  return '<svg width="15" height="12" viewBox="0 0 15 12" fill="currentColor" aria-hidden="true">' + bars + "</svg>";
}
const prio = (p) => '<span class="prio">' + signal(p) + LABEL[p] + "</span>";

/** Set innerHTML only when it changed, and keep keyboard focus across the swap. */
function paint(id, html) {
  const el = $(id);
  if (el._html === html) return;
  const key = el.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  el.innerHTML = html;
  el._html = html;
  if (key) { const next = el.querySelector('[data-k="' + CSS.escape(key) + '"]'); if (next) next.focus({ preventScroll: true }); }
}

function toast(msg, kind) {
  $("toast").innerHTML = (kind ? '<span class="dot ' + kind + '"></span>' : "") + "<span>" + esc(msg) + "</span>";
  $("toast").classList.add("on");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $("toast").classList.remove("on"), 4200);
}

async function api(path, method, body) {
  const res = await fetch(path, { method: method || "GET", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed (" + res.status + ")");
  return data;
}
const attempt = (fn) => fn().catch((e) => toast(e.message, "stop"));

/* ---------- state ---------- */
async function load(refresh) {
  const seq = ++loadSeq;
  const next = await api("/api/state" + (refresh ? "?refresh=1" : ""));
  if (seq !== loadSeq) return;
  const prev = state;
  let leaving = [];
  if (prev) {
    const before = new Map(prev.watches.map((w) => [w.id, w]));
    for (const w of next.watches) {
      const old = before.get(w.id);
      if (!old || old.lastCheckedAt !== w.lastCheckedAt || (old.status !== w.status && w.status !== "paused")) flash.add(w.id);
    }
    const had = new Set(prev.queue.map((q) => q.id));
    const has = new Set(next.queue.map((q) => q.id));
    entering = new Set(next.queue.filter((q) => !had.has(q.id)).map((q) => q.id));
    leaving = prev.queue.filter((q) => !has.has(q.id)).map((q) => q.id);
    if (flash.size) { clearTimeout(load.t); load.t = setTimeout(() => { flash = new Set(); entering = new Set(); render(); }, 1700); }
  }
  state = next;
  if (leaving.length) {
    document.querySelectorAll(".q-item").forEach((el) => { if (leaving.includes(el.dataset.id)) el.classList.add("leave"); });
    render(true);
    setTimeout(() => render(), 400);
  } else render();
}
let loadTimer;
function loadSoon() { clearTimeout(loadTimer); loadTimer = setTimeout(() => load().catch(() => {}), 80); }

/* ---------- render ---------- */
function render(holdQueue) {
  if (!state) return;
  renderChrome();
  renderQuota();
  renderWatches();
  if (!holdQueue) renderQueue();
  renderFindings();
  renderActivity();
  renderConnect();
}

function renderChrome() {
  const unread = state.findings.filter((f) => !f.acknowledged).length;
  $("nFindings").textContent = unread;
  $("nFindings").hidden = !unread;
  $("where").textContent = state.onSprite ? "Live on Sprite" : "Live, local";
  $("brand").dataset.mood = state.usage.cooldowns.length ? "stop" : state.queue.length ? "wait" : "run";
  document.title = (state.queue.length ? "(" + state.queue.length + " queued) " : "") + "Vigil";
  $("tick").disabled = ticking;
  paint("tick", ticking ? icon("spin", 14, "spin") + "Running" : icon("play", 13) + "Run tick");
  const on = state.connectors.filter(isOn).length;
  $("barLabel").textContent = "Sprites Connectors, " + on + " of " + state.connectors.length + " connected";
  $("barEnd").textContent = state.connectors.some((c) => c.match === "local_env") ? "Using local keys" : "No keys on disk";
  paint("bar", state.connectors.map((c) =>
    '<li class="' + (isOn(c) ? "on" : "") + '"><button data-act="view" data-view="connect" data-k="bar-' + esc(c.provider) + '" title="' + esc(c.detail) + '"><span class="dot ' + (isOn(c) ? "" : "off") + '"></span>' + esc(NAMES[c.provider] || c.provider) + '<span class="sr">' + connWord(c) + "</span></button></li>").join(""));
}
const isOn = (c) => c.match === "connected" || c.match === "local_env";
const connWord = (c) => ({ connected: "Connected", local_env: "Local key", restricted: "No access yet", available: "Available" }[c.match] || "Not set up");

const gateOf = (p) => { const q = state.usage.policy; return { critical: 100, high: q.highDeferThresholdPct, normal: q.normalDeferThresholdPct, low: q.lowDeferThresholdPct }[p]; };

function renderQuota() {
  const u = state.usage;
  const pct = dragPct ?? u.effectiveUtilizationPct;
  const shut = PRIORITIES.filter((p) => pct >= gateOf(p));
  const simulated = dragPct != null || (u.policy.simulatedUsagePct > 0 && u.policy.simulatedUsagePct >= u.effectiveUtilizationPct);
  const waiting = listWords(shut.slice().reverse().map((p, i) => (i ? p : LABEL[p])));
  const verdict = u.cooldowns.length ? (NAMES[u.cooldowns[0].provider] || u.cooldowns[0].provider) + " is rate limited. Its watches wait."
    : !shut.length ? "Every watch can run."
    : shut.length === 4 ? "Every watch waits."
    : shut.length === 3 ? "Only critical runs."
    : waiting + (shut.length === 1 ? " priority waits." : " wait.");
  paint("verdict", esc((u.cooldowns.length ? "" : simulated ? "Simulating " + Math.round(pct) + "% quota use. " : Math.round(pct) + "% of quota used. ") + verdict));

  for (const p of PRIORITIES) {
    const lane = $("lane-" + p);
    const isShut = shut.includes(p);
    lane.classList.toggle("shut", isShut);
    lane.querySelector(".open").style.width = gateOf(p) + "%";
    lane.querySelector(".gate").style.left = gateOf(p) + "%";
    lane.querySelector(".fill").style.width = Math.min(100, (pct / gateOf(p)) * 100) + "%";
    const held = state.queue.filter((q) => q.priority === p).length;
    paint("state-" + p, '<span class="dot ' + (isShut ? "wait" : "") + '"></span><span>' + (isShut ? (held ? held + " queued" : "Queued") : "Active") + "</span>");
  }
  paint("axis", [0, gateOf("low"), gateOf("normal"), gateOf("high"), 100].map((v) => '<span style="left:' + v + '%">' + v + "%</span>").join(""));
  $("needle").style.left = pct + "%";
  $("knob").textContent = Math.round(pct) + "%";
  $("knob").setAttribute("aria-valuenow", Math.round(pct));
  $("knob").setAttribute("aria-valuetext", Math.round(pct) + "%. " + verdict);
  document.querySelectorAll("[data-sim]").forEach((b) => b.setAttribute("aria-pressed", String(dragPct == null && Number(b.dataset.sim) === u.policy.simulatedUsagePct)));

  const cd = u.cooldowns[0];
  paint("ledger",
    "<div><dt>Tokens this hour</dt><dd>" + compact(u.hourlyTokens) + " <small>of " + compact(u.policy.hourlyTokenLimit) + "</small></dd></div>" +
    "<div><dt>Spend today</dt><dd>$" + u.dailyCostUsd.toFixed(2) + " <small>of $" + u.policy.dailyCostLimitUsd.toFixed(2) + "</small></dd></div>" +
    '<div title="Unchanged sources are matched by SHA-256 and never reach a model"><dt>Skipped at 0 tokens</dt><dd>' + compact(u.savedZeroTokenChecks) + " <small>today</small></dd></div>" +
    "<div><dt>Cooldowns</dt>" + (cd ? '<dd><button class="btn sm" data-act="clear-cooldowns" data-k="clear" title="' + esc(cd.reason) + '"><span class="dot stop"></span>Clear, ' + until(cd.cooldownUntil).replace("in ", "") + " left</button></dd>" : "<dd>0</dd>") + "</div>");
}

const sourceText = (w) => (w.sourceType === "github" ? w.sourceConfig.repo + " " + w.sourceConfig.feed : String(w.sourceConfig.url || "").replace(/^https?:\/\//, "").replace(/\/$/, ""));
const sourceHref = (w) => (w.sourceType === "github" ? "https://github.com/" + w.sourceConfig.repo + (w.sourceConfig.feed === "issues" ? "/issues" : w.sourceConfig.feed === "pulls" ? "/pulls" : "/" + w.sourceConfig.feed) : w.sourceConfig.url);

function watchStatus(w) {
  const busy = running.has(w.id) || (ticking && w.status !== "paused" && (w.status === "queued_quota" || w.status === "cooldown" || Date.parse(w.nextRunAt) <= Date.now()));
  if (busy) return { dot: "busy", text: "Checking" };
  if (w.status === "queued_quota") return { dot: "wait", text: '<span class="t-wait">Queued</span>' };
  if (w.status === "cooldown") return { dot: "stop", text: '<span class="t-stop">Rate limited</span>' };
  if (w.status === "error") return { dot: "stop", text: '<span class="t-stop">Failed</span>' };
  if (w.status === "paused") return { dot: "off", text: "Paused" };
  return { dot: "", text: cap(until(w.nextRunAt)) };
}

function renderWatches() {
  const ws = state.watches.slice().sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));
  $("nWatches").textContent = ws.length;
  if (!ws.length) {
    paint("watches", '<div class="empty"><strong>Nothing on watch yet</strong>Describe something in the bar above, or start with three live examples: a GitHub repo, a web page and an RSS feed.<br><button class="btn" data-act="seed" data-k="seed">Load three examples</button></div>');
    return;
  }
  paint("watches", ws.map((w) => {
    const id = esc(w.id), s = watchStatus(w), isOpen = openRows.has(w.id), n = w.notifyConfig || {};
    const tags = (n.boxArchive ? '<span class="tag">Box</span>' : "") + (n.discordChannelId ? '<span class="tag">Discord</span>' : "") + (n.agentmailTo ? '<span class="tag">Email</span>' : "");
    const act = (a, ic, label, cls) => '<button class="icon-btn ' + (cls || "") + '" data-act="' + a + '" data-id="' + id + '" data-k="' + a + id + '" title="' + label + '" aria-label="' + label + " " + esc(w.name) + '">' + ic + "</button>";
    const del = armedDelete === w.id ? act("delete", "Delete?", "Confirm delete", "armed") : act("delete", icon("trash"), "Delete", "danger");
    const href = safeUrl(sourceHref(w));
    return '<article class="watch' + (isOpen ? " open-row" : "") + (flash.has(w.id) ? " flash" : "") + (w.status === "queued_quota" ? " queued" : "") + '" data-id="' + id + '">' +
      '<div class="w-row"><span class="dot ' + s.dot + '"></span>' +
        '<div style="min-width:0"><button class="w-name" data-act="toggle" data-id="' + id + '" data-k="t' + id + '" aria-expanded="' + isOpen + '">' + esc(w.name) + '</button><span class="w-src mono">' + esc(sourceText(w)) + "</span></div>" + '<span class="w-last">' + esc(lastResult(w)) + "</span>" +
        '<span class="tags">' + tags + "</span>" + prio(w.priority) +
        '<span class="when">' + s.text + "<small>every " + every(w.intervalMinutes) + "</small></span>" + icon("chev", 14, "chev") +
        '<div class="w-acts">' + (armedDelete === w.id ? "" : act("run", icon("play"), "Run now") + act("pause", icon(w.status === "paused" ? "play" : "pause"), w.status === "paused" ? "Resume" : "Pause")) + del + "</div>" +
      "</div>" + (isOpen ? '<div class="w-more"><p>' + esc(w.instructions) + '</p><dl class="facts">' +
        "<div><dt>Last check</dt><dd>" + cap(ago(w.lastCheckedAt)) + "</dd></div><div><dt>Last alert</dt><dd>" + cap(ago(w.lastTriggeredAt)) + "</dd></div>" +
        "<div><dt>Waits at</dt><dd>" + gateOf(w.priority) + "% quota</dd></div>" +
        "<div><dt>Content hash</dt><dd class=mono>" + (w.lastHash ? esc(w.lastHash.slice(0, 12)) : "None yet") + "</dd></div>" +
        '</dl><div class="row"><button class="btn sm" data-act="check" data-id="' + id + '" data-k="c' + id + '" title="Costs 0 tokens when the source is unchanged">Check for changes</button><button class="btn sm" data-act="run" data-id="' + id + '" data-k="r' + id + '">Run now</button><button class="btn sm" data-act="edit" data-id="' + id + '" data-k="e' + id + '">Edit</button><button class="btn sm quiet" data-act="pause" data-id="' + id + '" data-k="p' + id + '">' + (w.status === "paused" ? "Resume" : "Pause") + '</button><button class="btn sm quiet" data-act="delete" data-id="' + id + '" data-k="d' + id + '">' + (armedDelete === w.id ? "Confirm delete" : "Delete") + "</button>" +
        (href ? '<a class="btn sm quiet" style="text-decoration:none" href="' + href + '" target="_blank" rel="noopener noreferrer">Open source</a>' : "") + "</div></div>" : "") +
      "</article>";
  }).join(""));
}

function renderQueue() {
  $("nQueue").textContent = state.queue.length;
  paint("queue", state.queue.length ? state.queue.map((q) => {
    const cool = q.status === "deferred_cooldown";
    const why = cool ? "Retries " + until(q.availableAt) + ", after the rate limit" : "Runs when quota drops below " + gateOf(q.priority) + "%";
    return '<li class="q-item' + (cool ? " stop" : "") + (entering.has(q.id) ? " enter" : "") + '" data-id="' + esc(q.id) + '"><b title="' + esc(q.reason) + '">' + esc(q.watchName) + "</b>" + prio(q.priority) + "<p>" + why + "</p>" +
      (q.snapshotHash ? "<code>snapshot " + esc(q.snapshotHash.slice(0, 8)) + " saved</code>" : "") + "</li>";
  }).join("") : '<li class="empty">Nothing is waiting. Watches held back by quota line up here and run on the next tick after it frees up.</li>');
}

// Locally judged findings are titled "<watch>: <first changed line>", which can end in a timestamp and URL.
const cleanTitle = (f) => (f.title.startsWith(f.watchName + ": ") ? f.title.slice(f.watchName.length + 2) : f.title).replace(/\s*\(?https?:\/\/\S*$/, "").replace(/\s*\(\d{4}-\d\d-\d\dT[^)]*\)$/, "").replace(/\s*\[[A-Z][a-z]{2}, \d[^\]]*\]$/, "").replace(/^\[(.+)\] \1$/, "$1") || f.title;
function lastResult(w) {
  const r = state.runs.find((x) => x.watchId === w.id);
  if (!r) return "";
  if (r.outcome === "no_change") return "Unchanged, 0 tokens";
  if (r.outcome === "no_signal") return "Changed, filtered as noise";
  if (r.outcome === "error") return r.summary;
  const f = state.findings.find((x) => x.watchId === w.id);
  return f && r.outcome === "alert" ? cleanTitle(f) : "Snapshot saved, waiting to be judged";
}

function renderFindings() {
  const all = state.findings;
  const shown = all.filter((f) => findingFilter === "all" || (findingFilter === "unread" ? !f.acknowledged : f.boxFileId));
  document.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === findingFilter)));
  $("reader").hidden = !shown.length;
  $("noFindings").hidden = Boolean(shown.length);
  if (!shown.length) {
    paint("noFindings", all.length ? "<strong>No findings match this filter</strong>Switch to All to see everything Vigil has reported." : "<strong>No findings yet</strong>When a watched source changes and the change matches your instructions, the report lands here.");
    return;
  }
  const cur = shown.find((f) => f.id === selectedFinding) || shown[0];
  paint("fList", shown.map((f) =>
    '<button class="f-item' + (f.acknowledged ? " acked" : "") + '" data-act="finding" data-id="' + esc(f.id) + '" data-k="' + esc(f.id) + '" aria-current="' + (f.id === cur.id) + '"><b>' + esc(cleanTitle(f)) + '</b><span class="f-meta"><span>' + esc(f.watchName) + "</span><span>" + ago(f.createdAt) + "</span>" + (f.boxFileId ? '<span class="tag ok">Box</span>' : "") + "</span></button>").join(""));

  const w = state.watches.find((x) => x.id === cur.watchId);
  const id = esc(cur.id), src = safeUrl(cur.sourceUrl), box = safeUrl(cur.boxWebUrl);
  const receipt = (title, detail, link) => '<div class="receipt">' + icon(link ? "box" : "check", 20) + "<div><b>" + title + "</b>" + (detail ? "<code>" + esc(detail) + "</code>" : "") + "</div>" + (link ? '<a href="' + link + '" target="_blank" rel="noopener noreferrer">Open in Box</a>' : "<span></span>") + "</div>";
  paint("fBody",
    '<div class="f-top">' + prio(cur.priority) + "<span>" + esc(cur.watchName) + "</span><span>" + ago(cur.createdAt) + "</span></div><h2>" + esc(cleanTitle(cur)) + "</h2><p>" + esc(cur.summary) + "</p>" +
    (cur.boxFileId ? receipt("Archived to Box", cur.boxFileName || cur.boxFileId, box) : "") + (cur.deliveredDiscord ? receipt("Sent to Discord") : "") + (cur.deliveredEmail ? receipt("Sent by AgentMail") : "") +
    '<div class="row f-acts">' + (src ? '<a class="btn sm" style="text-decoration:none" href="' + src + '" target="_blank" rel="noopener noreferrer">Open source</a>' : "") +
      (cur.boxFileId ? "" : '<button class="btn sm" data-act="archive" data-id="' + id + '" data-k="arch">Archive to Box</button>') +
      (cur.acknowledged ? '<span class="btn sm quiet" style="pointer-events:none">' + icon("check", 14) + "Acknowledged</span>" : '<button class="btn sm" data-act="ack" data-id="' + id + '" data-k="ack">Acknowledge</button>') + "</div>" +
    (cur.rationale ? "<h3>Why it was reported</h3><p>" + esc(cur.rationale) + "</p>" : "") +
    (cur.suggestedAction ? "<h3>Suggested next step</h3><p>" + esc(cur.suggestedAction) + "</p>" : "") +
    (w && w.lastSnapshot ? '<h3>Latest snapshot of this source</h3><pre class="snap" tabindex="0">' + esc(w.lastSnapshot.slice(0, 1800)) + "</pre>" : ""));
}

function renderActivity() {
  const mark = (r) => OUTCOME[r.outcome] || ["off", r.outcome];
  paint("recent", state.runs.length ? state.runs.slice(0, 6).map((r) => '<li class="a-item" title="' + esc(r.summary) + '"><span class="dot ' + mark(r)[0] + '"></span><span>' + esc(r.watchName) + "</span><em>" + mark(r)[1] + "</em></li>").join("") : '<li class="empty">No runs yet.</li>');
  $("runsTable").hidden = !state.runs.length;
  $("noRuns").hidden = Boolean(state.runs.length);
  paint("runs", state.runs.map((r) => '<tr><td><span class="row"><span class="dot ' + mark(r)[0] + '"></span>' + mark(r)[1] + "</span></td><td>" + esc(r.watchName) + "</td><td>" + esc(r.summary.replace(/\s*\(?https?:\/\/[^\s")]*\)?(?=")/, "")) + '</td><td class="num tok">' + compact(r.tokensIn + r.tokensOut) + '</td><td class="num">' + ago(r.finishedAt) + "</td></tr>").join(""));
}

function renderConnect() {
  paint("connectors", state.connectors.map((c) => {
    const url = safeUrl(c.setupUrl);
    return '<li class="c-item" title="' + esc(c.detail) + '"><span class="dot ' + (isOn(c) ? "" : "off") + '"></span><b>' + esc(NAMES[c.provider] || c.provider) + "</b><span>" + (JOBS[c.category] || "") + "</span>" +
      (isOn(c) ? '<span class="t-run">' + connWord(c) + "</span>" : url ? '<span><span class="muted" style="font-weight:400">' + connWord(c) + '</span>&ensp;<a href="' + url + '" target="_blank" rel="noopener noreferrer">Set up</a></span>' : '<span class="muted">' + connWord(c) + "</span>") + "</li>";
  }).join(""));
}

/* ---------- actions ---------- */
function setView(next, push) {
  view = VIEWS.includes(next) ? next : "overview";
  for (const v of VIEWS) { $("view-" + v).hidden = v !== view; $("tab-" + v).setAttribute("aria-selected", String(v === view)); $("tab-" + v).tabIndex = v === view ? 0 : -1; }
  if (push !== false) history.replaceState(null, "", view === "overview" ? location.pathname : "#" + view);
  window.scrollTo(0, 0);
}

async function setPressure(v) {
  const { usage } = await api("/api/usage/policy", "PATCH", { simulatedUsagePct: Math.round(v) });
  loadSeq++; // a snapshot requested before this change is stale
  dragPct = null;
  state.usage = usage;
  render();
  loadSoon();
  if (usage.effectiveUtilizationPct > v + 1) toast("Real usage is " + usage.effectiveUtilizationPct + "%, so the gauge stays there");
}

async function tick() {
  if (ticking) return;
  ticking = true;
  render();
  try {
    const { report: r } = await api("/api/tick", "POST");
    ticking = false;
    await load();
    const parts = [];
    if (r.processedQueueItems) parts.push(r.processedQueueItems + " drained from queue");
    if (r.alertsCreated) parts.push(plural(r.alertsCreated, "alert"));
    if (r.deferredToQueue) parts.push(r.deferredToQueue + " queued");
    if (r.zeroTokenNoChange) parts.push(r.zeroTokenNoChange + " unchanged at 0 tokens");
    if (r.errors) parts.push(plural(r.errors, "error"));
    toast(parts.length ? "Tick finished: " + parts.join(", ") : state.queue.length ? "Tick finished: " + state.queue.length + " still waiting for quota" : "Tick finished: nothing was due", r.errors ? "stop" : r.deferredToQueue ? "wait" : "");
  } finally { ticking = false; render(); }
}

async function runOne(id, force) {
  if (running.has(id)) return;
  running.add(id);
  render();
  try {
    const { run } = await api("/api/watches/" + encodeURIComponent(id) + "/run", "POST", { forceEval: force });
    running.delete(id);
    await load();
    const o = OUTCOME[run.outcome] || ["", run.outcome];
    toast(run.outcome === "no_change" ? "Unchanged. That check cost 0 tokens." : run.watchName + ": " + o[1].toLowerCase(), o[0]);
  } finally { running.delete(id); render(); }
}

async function ask() {
  const input = $("ask"), prompt = input.value.trim();
  if (!prompt) return input.focus();
  $("askGo").disabled = true;
  $("askGo").textContent = "Adding";
  try {
    const { watch } = await api("/api/watches/compile", "POST", { prompt });
    input.value = "";
    input.blur();
    await load();
    toast("Watching " + sourceText(watch) + " every " + every(watch.intervalMinutes), "");
  } finally { $("askGo").disabled = false; $("askGo").textContent = "Add watch"; }
}

async function copy(btn) {
  const text = $(btn.dataset.from).textContent;
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement("textarea");
    t.value = text; document.body.append(t); t.select(); document.execCommand("copy"); t.remove();
  }
  btn.innerHTML = icon("check", 13) + "Copied";
  setTimeout(() => { btn.innerHTML = icon("copy", 13) + "Copy"; }, 1600);
}

/* ---------- watch form ---------- */
const form = $("form");
const field = (n) => form.elements[n];
function syncForm() {
  const gh = field("sourceType").value === "github";
  $("f-repo").hidden = $("f-feed").hidden = !gh;
  $("f-url").hidden = gh;
  field("repo").required = gh;
  field("url").required = !gh;
  field("agentmailInboxId").required = Boolean(field("agentmailTo").value.trim());
  const p = field("priority").value;
  $("prioHint").textContent = p === "critical" ? "Runs until quota is completely spent." : "Waits in the queue once quota passes " + (state ? gateOf(p) : "its gate") + (state ? "%." : ".");
  const off = (name) => state && !isOn(state.connectors.find((c) => c.provider === name) || {});
  $("boxHint").textContent = off("box") ? "Box is not connected yet, so reports stay in Vigil until it is." : "Saves a Markdown report to the Vigil Findings folder.";
  $("discordHint").hidden = !off("discord");
  $("mailHint").hidden = !off("agentmail");
  $("f-inbox").hidden = !field("agentmailTo").value.trim();
}
function openForm(w) {
  form.reset();
  editingId = w ? w.id : null;
  $("formErr").textContent = "";
  $("formTitle").textContent = w ? "Edit watch" : "New watch";
  $("formGo").textContent = w ? "Save changes" : "Add watch";
  if (w) {
    const n = w.notifyConfig || {};
    field("name").value = w.name;
    field("sourceType").value = w.sourceType;
    field("repo").value = w.sourceConfig.repo || "";
    field("feed").value = w.sourceConfig.feed || "pulls";
    field("url").value = w.sourceConfig.url || "";
    field("instructions").value = w.instructions;
    field("priority").value = w.priority;
    const iv = field("intervalMinutes");
    if (![...iv.options].some((o) => Number(o.value) === w.intervalMinutes)) iv.add(new Option("Every " + every(w.intervalMinutes), w.intervalMinutes));
    iv.value = w.intervalMinutes;
    field("boxArchive").checked = Boolean(n.boxArchive);
    field("discordChannelId").value = n.discordChannelId || "";
    field("agentmailTo").value = n.agentmailTo || "";
    field("agentmailInboxId").value = n.agentmailInboxId || "";
  } else field("instructions").value = $("ask").value.trim();
  syncForm();
  $("dialog").showModal();
}
form.addEventListener("input", syncForm);
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = (n) => field(n).value.trim();
  const type = v("sourceType");
  const old = editingId ? state.watches.find((w) => w.id === editingId) : null;
  const keep = old && old.sourceType === type ? old.sourceConfig : {};
  const notify = { ...(old ? old.notifyConfig : {}), boxArchive: field("boxArchive").checked };
  for (const n of ["discordChannelId", "agentmailTo", "agentmailInboxId"]) { if (v(n)) notify[n] = v(n); else delete notify[n]; }
  const body = {
    name: v("name"), sourceType: type, instructions: v("instructions"), priority: v("priority"),
    intervalMinutes: Number(v("intervalMinutes")), notifyConfig: notify,
    sourceConfig: type === "github" ? { state: "open", ...keep, repo: v("repo").replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$|\/$/g, ""), feed: v("feed") }
      : { ...(type === "rss" ? { maxItems: 10 } : {}), ...keep, url: v("url") },
  };
  $("formGo").disabled = true;
  try {
    if (old) await api("/api/watches/" + encodeURIComponent(old.id), "PATCH", body);
    else await api("/api/watches", "POST", { ...body, createdBy: "user" });
    $("dialog").close();
    if (!old) $("ask").value = "";
    setView("overview");
    await load();
    toast(old ? "Saved " + body.name : "Added " + body.name, "");
  } catch (err) { $("formErr").textContent = err.message; }
  finally { $("formGo").disabled = false; }
});
$("dialog").addEventListener("click", (e) => { if (e.target === $("dialog")) $("dialog").close(); });

/* ---------- events ---------- */
const ACTIONS = {
  view: (d) => setView(d.view),
  tick,
  seed: async () => { const r = await api("/api/seed", "POST"); await load(); toast("Loaded " + plural(r.seeded, "watch", "watches") + ". Run a tick to check them.", ""); },
  toggle: (d) => { openRows.has(d.id) ? openRows.delete(d.id) : openRows.add(d.id); render(); },
  run: (d) => runOne(d.id, true),
  check: (d) => runOne(d.id, false),
  edit: (d) => openForm(state.watches.find((w) => w.id === d.id)),
  "new": () => openForm(null),
  "close-form": () => $("dialog").close(),
  pause: async (d) => {
    const paused = state.watches.find((w) => w.id === d.id).status === "paused";
    await api("/api/watches/" + encodeURIComponent(d.id), "PATCH", { status: paused ? "active" : "paused" });
    await load();
    toast(paused ? "Watch resumed" : "Watch paused");
  },
  "delete": async (d) => {
    if (armedDelete !== d.id) {
      armedDelete = d.id;
      clearTimeout(ACTIONS.t);
      ACTIONS.t = setTimeout(() => { armedDelete = null; render(); }, 3000);
      return render();
    }
    armedDelete = null;
    await api("/api/watches/" + encodeURIComponent(d.id), "DELETE");
    openRows.delete(d.id);
    await load();
    toast("Watch deleted");
  },
  finding: (d) => { selectedFinding = d.id; render(); $("fBody").scrollTop = 0; },
  filter: (d) => { findingFilter = d.filter; render(); },
  ack: async (d) => { selectedFinding = d.id; await api("/api/findings/" + encodeURIComponent(d.id) + "/ack", "POST"); await load(); },
  archive: async (d, btn) => {
    selectedFinding = d.id;
    btn.disabled = true;
    try { await api("/api/findings/" + encodeURIComponent(d.id) + "/archive-box", "POST"); await load(); toast("Archived to Box", ""); }
    finally { btn.disabled = false; }
  },
  refresh: async (d, btn) => { btn.disabled = true; try { await load(true); toast("Connectors refreshed"); } finally { btn.disabled = false; } },
  "clear-cooldowns": async () => { await api("/api/usage/clear-cooldowns", "POST"); await load(); toast("Cooldowns cleared. Waiting watches run on the next tick."); },
  sim: (d) => setPressure(Number(d.sim)),
  chip: (d) => { $("ask").value = d.prompt; $("ask").focus(); },
  mcp: (d) => {
    document.querySelectorAll("[data-mcp]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mcp === d.mcp)));
    $("mcpCode").textContent = MCP[d.mcp];
  },
  copy: (d, btn) => copy(btn),
  theme: () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("vigil-theme", next); } catch {}
  },
};
const MCP = {
  json: '{\n  "mcpServers": {\n    "vigil": { "command": "vigil", "args": ["mcp"] }\n  }\n}',
  claude: "claude mcp add vigil -- vigil mcp",
  codex: '[mcp_servers.vigil]\ncommand = "vigil"\nargs = ["mcp"]',
};

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || (!state && !["view", "theme"].includes(el.dataset.act))) return;
  attempt(async () => ACTIONS[el.dataset.act](el.dataset, el));
});
$("askForm").addEventListener("submit", (e) => { e.preventDefault(); attempt(ask); });
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || $("dialog").open) return;
  if (e.target.matches("input, textarea, select")) { if (e.key === "Escape") e.target.blur(); return; }
  if (e.key === "/") { e.preventDefault(); setView("overview"); $("ask").focus(); }
  if (e.key === "n") { e.preventDefault(); if (state) openForm(null); }
  if (e.target.matches(".tab") && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
    setView(VIEWS[(VIEWS.indexOf(view) + (e.key === "ArrowRight" ? 1 : VIEWS.length - 1)) % VIEWS.length]);
    $("tab-" + view).focus();
  }
});
window.addEventListener("hashchange", () => setView(location.hash.slice(1), false));

/* Needle: drag anywhere on the plot, or use the arrow keys on the knob */
const plot = $("plot");
const pctAt = (e) => { const r = plot.getBoundingClientRect(); return Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))); };
plot.addEventListener("pointerdown", (e) => {
  if (!state || e.button) return;
  e.preventDefault();
  plot.setPointerCapture(e.pointerId);
  $("knob").focus({ preventScroll: true, focusVisible: false });
  dragPct = pctAt(e);
  renderQuota();
});
plot.addEventListener("pointermove", (e) => {
  if (dragPct == null || !plot.hasPointerCapture(e.pointerId)) return;
  $("lanes").classList.add("dragging");
  dragPct = pctAt(e);
  renderQuota();
});
const drop = () => {
  $("lanes").classList.remove("dragging");
  if (dragPct == null) return;
  attempt(() => setPressure(dragPct)).finally(() => { dragPct = null; renderQuota(); });
};
plot.addEventListener("pointerup", drop);
plot.addEventListener("pointercancel", drop);
$("knob").addEventListener("keydown", (e) => {
  if (!state) return;
  const now = dragPct ?? state.usage.effectiveUtilizationPct;
  const to = { ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1, PageUp: now + 10, PageDown: now - 10, Home: 0, End: 100 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  dragPct = Math.min(100, Math.max(0, Math.round(to)));
  renderQuota();
  clearTimeout(drop.t);
  drop.t = setTimeout(drop, 220);
});

/* ---------- start ---------- */
const events = new EventSource("/api/events");
events.onmessage = loadSoon;
events.onopen = () => { $("liveDot").className = "dot"; if (state) renderChrome(); };
events.onerror = () => { $("liveDot").className = "dot wait busy"; $("where").textContent = "Reconnecting"; };
setInterval(() => { if (!document.hidden && dragPct == null) render(); }, 10000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) loadSoon(); });
$("mcpCode").textContent = MCP.json;
document.querySelectorAll(".copy").forEach((b) => { b.innerHTML = icon("copy", 13) + "Copy"; });
setView(location.hash.slice(1), false);
load().catch((e) => toast("Could not load Vigil: " + e.message, "stop"));
`;
