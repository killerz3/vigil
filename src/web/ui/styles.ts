/**
 * Vigil console styles.
 *
 * Rule of the system: colour only ever means state. Emerald runs, amber waits,
 * crimson is rate limited or broken. Everything else is ink on mineral grey, so
 * priority is carried by a signal glyph and actions by plain ink.
 */
export const STYLES = String.raw`
:root {
  color-scheme: light;
  --bg: #f2f4f4;
  --surface: #ffffff;
  --sunken: #e9edec;
  --hover: #eaeeed;
  --ink: #11181b;
  --ink-2: #465157;
  --ink-3: #626e74;
  --line: #dbe1e0;
  --line-2: #c3cccb;
  --run: #0a8a57;
  --run-text: #08734a;
  --run-wash: #d8efe4;
  --wait: #dc8a0a;
  --wait-text: #8f5600;
  --wait-wash: #fae6c1;
  --stop: #cf2f45;
  --stop-text: #b32338;
  --stop-wash: #fae0e3;
  --focus: #2b5fd9;
  --on-ink: #ffffff;
  --shadow: 0 1px 2px rgba(17,24,27,.05), 0 8px 24px -14px rgba(17,24,27,.18);
  --shadow-lg: 0 2px 6px rgba(17,24,27,.08), 0 28px 64px -20px rgba(17,24,27,.38);
  --sans: "Host Grotesk", "Helvetica Neue", "Segoe UI", system-ui, sans-serif;
  --mono: "Geist Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  --ease: cubic-bezier(.2,.7,.2,1);
  --bar: 36px;
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #0d1113;
  --surface: #151b1e;
  --sunken: #1d2427;
  --hover: #171d20;
  --ink: #ecf1f1;
  --ink-2: #aab6ba;
  --ink-3: #849196;
  --line: #242c30;
  --line-2: #374247;
  --run: #2fbf85;
  --run-text: #57d3a0;
  --run-wash: #143427;
  --wait: #eda332;
  --wait-text: #f3ba62;
  --wait-wash: #3a2a10;
  --stop: #ee5c6c;
  --stop-text: #f58894;
  --stop-wash: #3d1a20;
  --focus: #7ea2ff;
  --on-ink: #0d1113;
  --shadow: 0 1px 0 rgba(255,255,255,.03) inset, 0 10px 28px -16px rgba(0,0,0,.8);
  --shadow-lg: 0 28px 64px -16px rgba(0,0,0,.85);
}

*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  min-height: 100vh;
  padding-bottom: calc(var(--bar) + 28px);
  background: var(--bg);
  color: var(--ink);
  font: 400 14px/1.45 var(--sans);
  -webkit-font-smoothing: antialiased;
}
h1, h2, h3, p, dl, dd, ol, ul { margin: 0; padding: 0; }
ol, ul { list-style: none; }
button, input, select, textarea { font: inherit; color: inherit; }
button { background: none; border: 0; padding: 0; cursor: pointer; }
a { color: inherit; text-decoration: underline; text-decoration-color: var(--line-2); text-underline-offset: 3px; }
a:hover { text-decoration-color: currentColor; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
code, .mono { font-family: var(--mono); font-size: 12px; letter-spacing: -.01em; }
svg { display: block; flex: none; }
.wrap { width: 100%; max-width: 1240px; margin: 0 auto; padding: 0 28px; }
.muted { color: var(--ink-3); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

/* Buttons */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  height: 34px; padding: 0 13px; border-radius: 8px;
  font-weight: 500; font-size: 13.5px; white-space: nowrap;
  background: var(--surface); box-shadow: inset 0 0 0 1px var(--line-2);
  transition: background .15s, box-shadow .15s, transform .1s, opacity .15s;
}
.btn:hover { background: var(--hover); }
.btn:active { transform: translateY(1px); }
.btn:disabled { cursor: default; opacity: .55; transform: none; }
.btn.ink { background: var(--ink); color: var(--on-ink); box-shadow: none; }
.btn.ink:hover { background: color-mix(in srgb, var(--ink) 86%, var(--bg)); }
.btn.quiet { background: transparent; box-shadow: none; color: var(--ink-2); }
.btn.quiet:hover { background: var(--sunken); color: var(--ink); }
.btn.sm { height: 28px; padding: 0 10px; font-size: 13px; border-radius: 7px; }
.icon-btn {
  display: grid; place-items: center; width: 30px; height: 30px; border-radius: 7px; color: var(--ink-2);
  transition: background .15s, color .15s;
}
.icon-btn:hover { background: var(--sunken); color: var(--ink); }
.icon-btn.danger:hover { background: var(--stop-wash); color: var(--stop-text); }
.icon-btn.armed { width: auto; padding: 0 10px; background: var(--stop); color: #fff; font-size: 12.5px; font-weight: 500; }
.icon-btn.armed:hover { background: var(--stop); color: #fff; }
.spin { animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
kbd {
  display: grid; place-items: center; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 5px;
  font: 500 12px/1 var(--mono); color: var(--ink-3); box-shadow: inset 0 0 0 1px var(--line-2);
}

/* Top bar */
.top { position: sticky; top: 0; z-index: 20; background: var(--bg); border-bottom: 1px solid var(--line); }
.top .wrap { display: flex; align-items: center; height: 54px; gap: 26px; }
.brand { display: flex; align-items: center; gap: 9px; font-size: 17px; font-weight: 600; letter-spacing: -.02em; text-decoration: none; }
.brand .lamp { fill: var(--run); transition: fill .4s; }
.brand[data-mood="wait"] .lamp { fill: var(--wait); }
.brand[data-mood="stop"] .lamp { fill: var(--stop); }
.tabs { display: flex; align-self: stretch; gap: 2px; }
.tab {
  position: relative; display: flex; align-items: center; gap: 7px; padding: 0 11px;
  color: var(--ink-2); font-weight: 500; font-size: 13.5px; white-space: nowrap; transition: color .15s;
}
.tab:hover { color: var(--ink); }
.tab[aria-selected="true"] { color: var(--ink); }
.tab[aria-selected="true"]::after { content: ""; position: absolute; left: 11px; right: 11px; bottom: -1px; height: 2px; background: var(--ink); }
.tab:focus-visible { outline-offset: -4px; }
.count { min-width: 19px; padding: 1px 5px; border-radius: 6px; background: var(--sunken); color: var(--ink-2); font-size: 12px; line-height: 17px; text-align: center; font-variant-numeric: tabular-nums; }
.top-right { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.live { display: flex; align-items: center; gap: 8px; margin-right: 6px; font-size: 13px; color: var(--ink-3); white-space: nowrap; }

/* Status marks: shape differs as well as colour */
.dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--run); }
.dot.wait { background: var(--wait); border-radius: 2px; }
.dot.stop { background: var(--stop); border-radius: 2px; transform: rotate(45deg); }
.dot.off { background: transparent; box-shadow: inset 0 0 0 1.5px var(--ink-3); }
.dot.busy { animation: pulse .9s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: .25; } }
.t-run { color: var(--run-text); } .t-wait { color: var(--wait-text); } .t-stop { color: var(--stop-text); }

/* Ask Vigil */
.ask { padding: 18px 0 14px; }
.ask-box {
  display: flex; align-items: center; gap: 10px; height: 54px; padding: 0 9px 0 17px;
  background: var(--surface); border-radius: 13px; box-shadow: inset 0 0 0 1px var(--line-2), var(--shadow);
  transition: box-shadow .15s;
}
.ask-box:focus-within { box-shadow: inset 0 0 0 1.5px var(--ink), var(--shadow); }
.ask-box input { flex: 1; min-width: 0; height: 100%; border: 0; background: none; outline: 0; font-size: 16.5px; letter-spacing: -.01em; }
.ask-box input::placeholder { color: var(--ink-3); opacity: 1; }
.ask-box:focus-within kbd { opacity: 0; }
.chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 10px 0 0; font-size: 13px; color: var(--ink-3); }
.chips > span { margin: 0 4px 0 2px; }
.chip { height: 25px; padding: 0 10px; border-radius: 7px; color: var(--ink-2); box-shadow: inset 0 0 0 1px var(--line); transition: background .15s, color .15s, box-shadow .15s; }
.chip:hover { background: var(--surface); color: var(--ink); box-shadow: inset 0 0 0 1px var(--line-2); }

/* Quota instrument */
.quota { display: grid; grid-template-columns: minmax(0,1fr) 292px; background: var(--surface); border-radius: 13px; box-shadow: inset 0 0 0 1px var(--line), var(--shadow); }
.gauge { padding: 15px 22px 11px; min-width: 0; }
.gauge-head { display: flex; align-items: center; justify-content: space-between; gap: 18px; }
.seg-label { margin: 0 -8px 0 auto; font-size: 13px; color: var(--ink-3); }
.gauge-head h2 { font-size: 19px; line-height: 26px; font-weight: 600; letter-spacing: -.022em; }
.seg { display: inline-flex; padding: 3px; gap: 1px; border-radius: 9px; background: var(--sunken); }
.seg button, .seg label {
  display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 6.5px; cursor: pointer;
  font-size: 12.5px; font-weight: 500; color: var(--ink-2); white-space: nowrap; transition: background .16s, color .16s, box-shadow .16s;
}
.seg button:hover, .seg label:hover { color: var(--ink); }
.seg [aria-pressed="true"], .seg label:has(:checked) { background: var(--surface); color: var(--ink); box-shadow: 0 0 0 1px var(--line-2), 0 1px 2px rgba(17,24,27,.08); }
.seg small { font-size: 12px; font-weight: 400; color: var(--ink-3); font-variant-numeric: tabular-nums; }
.seg input { position: absolute; opacity: 0; pointer-events: none; }
.seg label:has(:focus-visible) { outline: 2px solid var(--focus); outline-offset: 1px; }

.lanes { position: relative; margin-top: 9px; padding: 27px 0 20px; --name: 92px; --state: 92px; }
.lane { display: grid; grid-template-columns: var(--name) minmax(0,1fr) var(--state); align-items: center; height: 29px; }
.lane-name { display: flex; align-items: center; gap: 9px; font-weight: 500; font-size: 13.5px; }
.track { position: relative; height: 10px; }
.track::before { content: ""; position: absolute; left: 0; right: 0; top: 4.5px; height: 1px; background: var(--line); }
.open { position: absolute; inset: 0 auto 0 0; background: var(--run-wash); border-radius: 0 3px 3px 0; overflow: hidden; transition: background .35s; }
.fill { position: absolute; inset: 0 auto 0 0; background: var(--run); transition: width .55s var(--ease), background .35s; }
.gate { position: absolute; top: -5px; width: 2px; height: 20px; margin-left: -1px; background: var(--ink-3); border-radius: 1px; transition: background .3s, transform .35s var(--ease); }
.lane.shut .open { background: var(--wait-wash); }
.lane.shut .fill { background: var(--wait); }
.lane.shut .gate { background: var(--wait); transform: scaleX(2); }
.lane-state { display: flex; align-items: center; justify-content: flex-end; gap: 8px; font-size: 13px; font-weight: 500; color: var(--run-text); }
.lane.shut .lane-state { color: var(--wait-text); }
.lane.shut .lane-state span:last-child { animation: settle .35s var(--ease); }
@keyframes settle { from { opacity: 0; transform: translateX(-5px); } }
.plot { position: absolute; top: 0; bottom: 0; left: var(--name); right: var(--state); cursor: ew-resize; touch-action: none; }
.needle { position: absolute; top: 0; bottom: 17px; width: 0; transition: left .55s var(--ease); }
.needle::before { content: ""; position: absolute; left: -1px; top: 20px; bottom: 0; width: 2px; background: var(--ink); box-shadow: 0 0 0 1.5px var(--surface); }
.knob {
  position: absolute; top: 0; left: 0; transform: translateX(-50%); min-width: 50px; height: 22px; padding: 0 8px; border-radius: 7px;
  display: grid; place-items: center; background: var(--ink); color: var(--on-ink); cursor: grab;
  font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums; transition: transform .15s, box-shadow .15s;
}
.plot:hover .knob { box-shadow: 0 0 0 4px color-mix(in srgb, var(--ink) 12%, transparent); }
.dragging .needle, .dragging .fill { transition: none; }
.dragging .knob { cursor: grabbing; transform: translateX(-50%) scale(1.06); }
.axis { position: absolute; left: 0; right: 0; bottom: 0; height: 15px; font-size: 11.5px; line-height: 15px; color: var(--ink-3); font-variant-numeric: tabular-nums; }
.axis span { position: absolute; transform: translateX(-50%); }
.axis span:first-child { transform: none; }

.ledger { display: flex; flex-direction: column; justify-content: center; padding: 8px 22px; border-left: 1px solid var(--line); }
.ledger div { display: grid; grid-template-columns: 1fr auto; align-items: baseline; align-content: center; gap: 0 12px; min-height: 45px; }
.ledger div + div { border-top: 1px solid var(--line); }
.ledger dt { font-size: 13px; color: var(--ink-2); }
.ledger dd { font-size: 17px; font-weight: 600; letter-spacing: -.02em; text-align: right; white-space: nowrap; }
.ledger dd small { font-size: 12.5px; font-weight: 400; letter-spacing: 0; color: var(--ink-3); }

/* Overview columns */
.cols { display: grid; grid-template-columns: minmax(0,1fr) 292px; gap: 36px; margin-top: 18px; }
.head { display: flex; align-items: center; gap: 9px; height: 30px; }
.head h2 { font-size: 15px; font-weight: 600; letter-spacing: -.01em; }
.head .btn { margin-left: auto; margin-right: -9px; }

.watch { position: relative; border-top: 1px solid var(--line); }
.watch:last-child { border-bottom: 1px solid var(--line); }
.w-row { position: relative; display: grid; grid-template-columns: 8px minmax(0,1.1fr) minmax(0,1fr) 40px 74px 92px 14px; align-items: center; gap: 0 14px; min-height: 52px; padding: 0 10px 0 8px; margin: 0 -10px 0 -8px; border-radius: 9px; transition: background .13s; }
.w-row:hover { background: var(--hover); }
.w-name { display: block; width: 100%; text-align: left; font-weight: 500; font-size: 14.5px; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.w-name::after { content: ""; position: absolute; inset: 0; border-radius: 9px; }
.w-name:focus-visible { outline: 0; }
.w-name:focus-visible::after { outline: 2px solid var(--focus); outline-offset: -2px; }
.w-src { display: block; font-size: 12px; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.w-last { font-size: 13px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tags { display: flex; justify-content: flex-end; gap: 5px; }
.tag { display: inline-flex; align-items: center; gap: 5px; height: 21px; padding: 0 7px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--line-2); font-size: 12px; font-weight: 500; color: var(--ink-2); white-space: nowrap; }
.tag.ok { color: var(--run-text); box-shadow: none; background: var(--run-wash); }
a.tag { text-decoration: none; } a.tag:hover { filter: brightness(.97); }
.prio { display: flex; align-items: center; gap: 7px; font-size: 13px; color: var(--ink-2); }
.when { text-align: right; font-size: 13px; line-height: 17px; font-variant-numeric: tabular-nums; transition: opacity .12s; }
.when small { display: block; font-size: 12px; color: var(--ink-3); }
.chev { color: var(--ink-3); transition: transform .2s var(--ease); }
.watch.open-row .chev { transform: rotate(90deg); }
.w-acts { position: absolute; right: 36px; top: 50%; transform: translateY(-50%); display: flex; gap: 1px; opacity: 0; pointer-events: none; transition: opacity .12s; }
.w-row:hover .w-acts, .w-row:focus-within .w-acts { opacity: 1; pointer-events: auto; }
.w-row:hover .when, .w-row:focus-within .when { opacity: 0; }
.watch.flash .w-row { animation: flash 1.5s var(--ease); }
@keyframes flash { 0%, 35% { background: var(--run-wash); } }
.watch.flash.queued .w-row { animation-name: flash-wait; }
@keyframes flash-wait { 0%, 35% { background: var(--wait-wash); } }
.w-more { padding: 4px 0 18px 22px; animation: drop .22s var(--ease); }
@keyframes drop { from { opacity: 0; transform: translateY(-4px); } }
.w-more p { max-width: 62ch; color: var(--ink-2); }
.facts { display: flex; flex-wrap: wrap; gap: 8px 28px; margin: 12px 0 14px; font-size: 13px; }
.facts dt { color: var(--ink-3); font-size: 12.5px; } .facts dd { font-weight: 500; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }

.empty { border-top: 1px solid var(--line); padding: 20px 0; color: var(--ink-3); max-width: 52ch; }
.empty strong { display: block; color: var(--ink); font-size: 16px; font-weight: 600; letter-spacing: -.01em; margin-bottom: 3px; }
.empty .btn { margin-top: 14px; }
.rail .empty { padding: 11px 0 4px; font-size: 13px; }

.q-item { position: relative; border-top: 1px solid var(--line); padding: 10px 0 11px; }
.q-item b { display: block; font-weight: 500; font-size: 14px; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 62px; }
.q-item p { font-size: 13px; color: var(--wait-text); }
.q-item.stop p { color: var(--stop-text); }
.q-item .prio { position: absolute; right: 0; top: 11px; }
.q-item code { color: var(--ink-3); }
.q-item.enter { animation: enter .5s var(--ease); }
@keyframes enter { from { opacity: 0; transform: translateX(-18px); } }
.q-item.leave { opacity: 0; transform: translateX(-26px); transition: opacity .38s, transform .38s var(--ease); }

.rail section + section { margin-top: 22px; }
.a-item { display: grid; grid-template-columns: 8px minmax(0,1fr) auto; align-items: center; gap: 0 10px; min-height: 33px; border-top: 1px solid var(--line); font-size: 13px; }
.a-item span:nth-child(2) { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.a-item em { font-style: normal; color: var(--ink-3); font-variant-numeric: tabular-nums; white-space: nowrap; }

/* Shared page heading */
.page-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; padding: 28px 0 18px; }
.page-head h1 { font-size: 26px; line-height: 32px; font-weight: 600; letter-spacing: -.03em; }
.page-head p { color: var(--ink-2); margin-top: 3px; max-width: 96ch; }

/* Findings */
.reader { display: grid; grid-template-columns: 372px minmax(0,1fr); min-height: 470px; background: var(--surface); border-radius: 13px; box-shadow: inset 0 0 0 1px var(--line), var(--shadow); }
.f-list { padding: 7px; border-right: 1px solid var(--line); max-height: calc(100vh - 218px); min-height: 470px; overflow-y: auto; }
.f-item { display: block; width: 100%; text-align: left; padding: 11px 12px; border-radius: 8px; transition: background .13s; }
.f-item:hover { background: var(--hover); }
.f-item[aria-current="true"] { background: var(--sunken); }
.f-item b { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; font-weight: 600; line-height: 19px; letter-spacing: -.01em; }
.f-item.acked b { font-weight: 400; color: var(--ink-2); }
.f-meta { display: flex; align-items: center; gap: 8px; margin-top: 5px; font-size: 12.5px; color: var(--ink-3); }
.f-meta > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.f-meta .tag { margin-left: auto; height: 19px; }
.f-body { padding: 26px 32px 28px; min-width: 0; max-height: calc(100vh - 218px); min-height: 470px; overflow-y: auto; }
.f-body h2 { font-size: 23px; line-height: 30px; font-weight: 600; letter-spacing: -.025em; margin: 9px 0 12px; max-width: 34ch; text-wrap: balance; overflow-wrap: anywhere; }
.f-body > p { max-width: 64ch; font-size: 15px; line-height: 1.55; color: var(--ink-2); }
.f-body h3 { font-size: 13px; font-weight: 600; margin: 20px 0 4px; }
.f-top { display: flex; align-items: center; gap: 12px; font-size: 13px; color: var(--ink-3); }
.f-acts { margin: 18px 0 0; }
.receipt { display: grid; grid-template-columns: 22px minmax(0,1fr) auto; align-items: center; gap: 0 11px; margin-top: 18px; padding: 11px 14px; border-radius: 10px; background: var(--run-wash); }
.receipt svg { color: var(--run-text); }
.receipt b { display: block; font-weight: 600; font-size: 13.5px; }
.receipt code { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink-2); }
.receipt a { font-size: 13px; font-weight: 500; white-space: nowrap; }
.snap { margin: 6px 0 0; padding: 13px 15px; border-radius: 10px; background: var(--bg); font: 12px/1.65 var(--mono); color: var(--ink-2); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 232px; overflow-y: auto; }

/* Activity table */
.table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.table th { text-align: left; font-weight: 400; font-size: 13px; color: var(--ink-3); padding: 0 14px 8px 0; }
.table td { border-top: 1px solid var(--line); padding: 10px 14px 10px 0; vertical-align: top; }
.table td:nth-child(1) { white-space: nowrap; } .table td:nth-child(1) .row { flex-wrap: nowrap; }
.table td:nth-child(2) { font-weight: 500; }
.table td:nth-child(3) { color: var(--ink-2); overflow-wrap: anywhere; }
.table .num { text-align: right; padding-right: 0; white-space: nowrap; font-variant-numeric: tabular-nums; }
.table td.num { color: var(--ink-2); } .table .tok { padding-right: 22px; }

/* Connect */
.connect { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1.12fr); gap: 44px; }
.connect h2 { font-size: 16px; font-weight: 600; letter-spacing: -.015em; }
.c-item { display: grid; grid-template-columns: 8px 104px minmax(0,1fr) auto; align-items: center; gap: 0 12px; min-height: 45px; border-top: 1px solid var(--line); }
.c-item b { font-weight: 500; }
.c-item > span:nth-child(3) { color: var(--ink-3); font-size: 13px; }
.c-item > :last-child { font-size: 13px; font-weight: 500; }
.step + .step { margin-top: 22px; }
.connect .head { height: 24px; }
.step p { color: var(--ink-2); margin: 3px 0 11px; }
.step-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.code { position: relative; border-radius: 11px; background: #11181b; color: #dfe7e7; }
:root[data-theme="dark"] .code { background: #080b0c; box-shadow: inset 0 0 0 1px var(--line); }
.code pre { margin: 0; padding: 14px 86px 14px 16px; font: 12.5px/1.65 var(--mono); overflow-x: auto; }
.copy { position: absolute; top: 9px; right: 9px; display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: 7px; background: #263136; color: #dfe7e7; font-size: 12.5px; font-weight: 500; transition: background .15s; }
.copy:hover { background: #34424a; }
.tools { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 11px; color: var(--ink-3); }

/* Status bar */
.bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; height: var(--bar); background: var(--surface); border-top: 1px solid var(--line); }
.bar .wrap { display: flex; align-items: center; height: 100%; gap: 18px; font-size: 12.5px; white-space: nowrap; }
.bar-label { font-weight: 500; }
.bar ul { display: flex; align-items: center; gap: 4px; }
.bar li button { display: flex; align-items: center; gap: 7px; height: 25px; padding: 0 8px; border-radius: 6px; color: var(--ink-3); transition: background .15s; }
.bar li button:hover { background: var(--sunken); }
.bar li.on button { color: var(--ink); font-weight: 500; }
.bar .dot { width: 7px; height: 7px; }
.bar-end { margin-left: auto; color: var(--ink-3); }

/* New watch dialog */
dialog { width: 660px; max-width: calc(100vw - 24px); max-height: calc(100vh - 32px); padding: 0; border: 0; border-radius: 15px; background: var(--surface); color: var(--ink); box-shadow: inset 0 0 0 1px var(--line), var(--shadow-lg); }
dialog[open] { animation: rise .24s var(--ease); }
@keyframes rise { from { opacity: 0; transform: translateY(12px); } }
dialog::backdrop { background: rgba(13,18,20,.42); }
.d-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 16px 4px 24px; }
.d-head h2 { font-size: 18px; font-weight: 600; letter-spacing: -.02em; }
.d-body { padding: 6px 24px 16px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px 14px; }
.field { display: flex; flex-direction: column; gap: 5px; min-width: 0; border: 0; padding: 0; margin: 0; }
.field.full { grid-column: 1 / -1; }
.field > label, .field > legend, .lab { font-size: 13px; font-weight: 500; padding: 0; }
.field > legend { margin-bottom: 5px; }
.field input:not([type=radio]):not([type=checkbox]), .field select, .field textarea {
  width: 100%; height: 36px; padding: 0 11px; border: 0; border-radius: 8px; background: var(--surface); box-shadow: inset 0 0 0 1px var(--line-2); font-size: 14px; transition: box-shadow .15s;
}
.field textarea { height: 58px; padding: 8px 11px; resize: vertical; }
.field :is(input,select,textarea):focus { outline: 0; box-shadow: inset 0 0 0 1.5px var(--ink); }
.field ::placeholder { color: var(--ink-3); opacity: 1; }
.field .seg { align-self: stretch; }
.field .seg label { flex: 1; justify-content: center; height: 30px; }
.hint { font-size: 12.5px; font-weight: 400; color: var(--ink-3); }
.field > .switch { display: flex; align-items: center; gap: 12px; padding: 9px 13px; font-size: 14px; border-radius: 9px; box-shadow: inset 0 0 0 1px var(--line-2); cursor: pointer; }
.switch span:first-of-type { flex: 1; } .switch b { display: block; font-weight: 500; }
.switch input { position: absolute; opacity: 0; }
.switch i { width: 36px; height: 21px; border-radius: 11px; background: var(--line-2); position: relative; transition: background .2s; flex: none; }
.switch i::after { content: ""; position: absolute; top: 2.5px; left: 2.5px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform .2s var(--ease); }
.switch input:checked ~ i { background: var(--run); }
.switch input:checked ~ i::after { transform: translateX(15px); }
.switch:has(:focus-visible) { outline: 2px solid var(--focus); outline-offset: 2px; }
.d-foot { position: sticky; bottom: 0; display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 13px 24px; border-top: 1px solid var(--line); background: var(--surface); }
.d-err { margin-right: auto; font-size: 13px; color: var(--stop-text); }

/* Toast */
/* Sits in the empty middle of the top bar, so it never covers a row that just changed */
#toast { position: fixed; left: calc(50% + 96px); top: 9px; z-index: 40; display: flex; align-items: center; gap: 10px; max-width: calc(100vw - 32px); height: 36px; padding: 0 14px; white-space: nowrap; border-radius: 10px; background: var(--ink); color: var(--on-ink); font-size: 13.5px; font-weight: 500; box-shadow: var(--shadow-lg); opacity: 0; transform: translate(-50%, -10px); pointer-events: none; transition: opacity .2s, transform .25s var(--ease); }
#toast.on { opacity: 1; transform: translate(-50%, 0); }

.view { animation: fade .22s ease-out; }
@keyframes fade { from { opacity: 0; } }

@media (max-width: 1020px) {
  #toast { left: 50%; top: auto; bottom: calc(var(--bar) + 14px); height: auto; padding: 10px 14px; white-space: normal; }
  .w-row { grid-template-columns: 8px minmax(0,1fr) auto 74px 92px 14px; } .w-last { display: none; }
  .quota, .cols, .connect { grid-template-columns: minmax(0,1fr); }
  .ledger { border-left: 0; border-top: 1px solid var(--line); display: grid; grid-template-columns: 1fr 1fr; gap: 0 28px; }
  .ledger div:nth-child(2) { border-top: 0; }
  .reader { grid-template-columns: 300px minmax(0,1fr); }
  .bar-end { display: none; }
  .bar .wrap { overflow-x: auto; scrollbar-width: none; }
}
@media (max-width: 720px) {
  .wrap { padding: 0 16px; }
  .top .wrap { flex-wrap: wrap; height: auto; gap: 0 12px; padding-top: 10px; }
  .tabs { order: 3; width: 100%; height: 40px; overflow-x: auto; margin-left: -11px; scrollbar-width: none; }
  .live span:last-child, .ask kbd, .btn .long { display: none; }
  .ask-box { flex-wrap: wrap; height: auto; padding: 0 9px 9px; } .ask-box input { flex: 1 0 100%; height: 48px; padding: 0 7px; font-size: 16px; } .ask-box .ink { margin-left: auto; }
  .axis span:nth-child(4), .seg-label { display: none; } .lane-state { white-space: nowrap; }
  .gauge { padding: 16px 16px 12px; }
  .gauge-head { flex-direction: column; align-items: flex-start; gap: 11px; }
  .gauge-head .seg { align-self: stretch; } .gauge-head .seg button { flex: 1; justify-content: center; padding: 0 4px; }
  .gauge-head .seg small { display: none; }
  .lanes { --name: 82px; --state: 76px; }
  .ledger { grid-template-columns: 1fr; padding: 6px 16px; } .ledger div:nth-child(2) { border-top: 1px solid var(--line); }
  .w-row { grid-template-columns: 8px minmax(0,1fr) auto 14px; } .w-row .tags, .w-row > .prio, .w-acts { display: none; }
  .w-row:hover .when, .w-row:focus-within .when { opacity: 1; }
  .page-head { flex-direction: column; align-items: flex-start; }
  .reader { grid-template-columns: minmax(0,1fr); }
  .f-list { border-right: 0; border-bottom: 1px solid var(--line); min-height: 0; max-height: 300px; }
  .f-body { padding: 20px 18px; max-height: none; min-height: 0; }
  .table thead { display: none; } .table tr { display: block; border-top: 1px solid var(--line); padding: 10px 0; }
  .table td { display: block; border: 0; padding: 1px 0; } .table .num { text-align: left; }
  .d-body { grid-template-columns: minmax(0,1fr); } .field .seg label { padding: 0 6px; }
  .c-item { grid-template-columns: 8px 92px minmax(0,1fr) auto; }
}
@media (hover: none) { .w-acts { display: none; } .w-row:hover .when { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; } }
`;
