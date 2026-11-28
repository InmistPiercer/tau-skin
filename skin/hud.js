/* Local usage HUD (MK.III). Lives inside the composer's footer row, beside the model
   selector. Click opens the SUPPLY panel above the composer. Uses crisp solid "Tau Wide"
   tabular numerals inside Shadow DOM with calm-motion support & 3-tier context thresholds. */
function selectTauQuotaGroup(groups, model) {
  const family = /claude|gpt|opus|sonnet|haiku|\bo[134](?:\b|-)/i.test(model) ? /^(?:3p\b)|claude|gpt/i :
    /gemini|neon|hydrogen/i.test(model) ? /gemini/i : null;
  return (family && groups.find(group => family.test([group.id, group.name].filter(Boolean).join(' ')))) || null;
}

function tauStripCells(percent, projectedRemaining, count = 12) {
  const clamp = value => Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const remaining = clamp(percent);
  const lit = remaining > 0 ? Math.max(1, Math.round(remaining * count / 100)) : 0;
  const kept = Number.isFinite(projectedRemaining) ? Math.min(lit, Math.round(clamp(projectedRemaining) * count / 100)) : lit;
  return Array.from({ length: count }, (_, i) => i < kept ? 'on' : i < lit ? 'burn' : '');
}

function tauQuotaExpired(window, now = Date.now()) {
  return Boolean(window?.expired || (Number.isFinite(window?.resetAt) && window.resetAt <= now));
}

function tauTankStatus(window, span, now = Date.now()) {
  if (!window) return { tone: '', badge: '', cls: 'ghost', timeLeftPct: null, note: '' };
  if (tauQuotaExpired(window, now)) return { tone: 'warn', badge: 'EXPIRED', cls: 'warn', timeLeftPct: null, note: '窗口已过期，等待刷新' };
  const timeLeftPct = Number.isFinite(window.resetAt) && span > 0
    ? Math.max(0, Math.min(100, Math.round(((window.resetAt - now) / span) * 100)))
    : null;
  if (window.remaining <= 0) return { tone: 'danger', badge: 'EMPTY', cls: 'danger', timeLeftPct, note: '已用尽，刷新后恢复' };
  if (window.remaining <= 5) return { tone: 'danger', badge: 'LOW', cls: 'danger', timeLeftPct, note: '即将见底' };
  if (timeLeftPct === null) return {
    tone: '', badge: window.remaining >= 100 ? 'READY' : 'NO TIMER', cls: 'ghost', timeLeftPct: null,
    note: window.remaining >= 100 ? '满额待使用' : '',
  };
  if (window.remaining <= 20 || timeLeftPct - window.remaining > 18) {
    return { tone: 'warn', badge: 'FAST', cls: 'warn', timeLeftPct, note: '剩时 ' + timeLeftPct + '% · 消耗偏快' };
  }
  return { tone: '', badge: 'ON PACE', cls: 'ghost', timeLeftPct, note: '剩时 ' + timeLeftPct + '% · 节奏宽裕' };
}

function mountTauHud({ onPulse, openGuide }) {
  const host = document.createElement('tau-usage-hud');
  host.id = 'tau-usage-hud';
  host.dataset.tauOwned = 'hud';
  host.hidden = true;
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
<style>
:host { -webkit-app-region: no-drag; display: block; flex: 1 1 auto; min-width: 0; container-type: inline-size; color: var(--tau-text);
  justify-self: start; align-self: center; margin:0 auto 0 6px; padding-inline-start:6px; border-left: 1px solid var(--tau-border); }
:host([hidden]) { display: none !important; }
:host([data-mount="above"]) { flex: none; width: 100%; margin: 0 0 6px; padding: 0; border: 0; }
@container input-footer (max-width:420px) {
  :host([data-mount="footer"]) { flex:0 1 98px; margin-inline-start:0; padding-inline-start:4px; }
  :host([data-mount="footer"][data-activity]:not([data-activity="idle"])) { flex-basis:118px; }
}
* { box-sizing: border-box; }
button { font: inherit; cursor: pointer; }
button:focus-visible, [role="tabpanel"]:focus-visible { outline:1px solid var(--tau-sig-text); outline-offset:-2px; }

/* ---------- strip (inside the composer) ---------- */
.strip { display:flex; align-items:center; justify-content:flex-start; gap:4px; min-width:0; height:26px; overflow:hidden; }
.chip { display:flex; align-items:center; gap:5px; min-width:0; height:22px; padding:0 6px; white-space:nowrap;
  border:1px solid transparent; background:transparent; color:var(--tau-muted); font:400 11px/1 var(--tau-font-mono); }
.chip:hover, .chip[aria-expanded="true"] { border-color:var(--tau-border-strong); color:var(--tau-text); }
.chip b { font:700 10px/1 var(--tau-font-label); letter-spacing:.03em; color:var(--tau-text); }
.chip .v { color:var(--tau-text); font-weight:700; font-variant-numeric:tabular-nums; }
.ctx .v { color:var(--tau-text); }
.ctx[data-tone="warn"] { --tone: var(--tau-warn); }
.ctx[data-tone="danger"] { --tone: var(--tau-danger); }
.ctx[data-tone] .v { color:var(--tone); }
.ctx[data-tone] .seg i.on { background:var(--tone); }
.seg { display:inline-grid; grid-auto-flow:column; grid-auto-columns:3px; gap:1px; height:9px; }
.seg i { background:var(--tau-surface-3); }
.seg i.on { background:var(--tau-sig); }
.twin { display:inline-grid; grid-template-rows:4px 4px; gap:1px; width:44px; }
.twin span { display:grid; grid-template-columns:repeat(12,1fr); gap:1px; }
.twin i { background:var(--tau-surface-3); }
.twin i.on { background:var(--tau-sig); }
.twin i.burn { background:repeating-linear-gradient(-45deg, var(--tone, var(--tau-sig)) 0 1px, transparent 1px 3px); }
.quota[data-tone="warn"] { --tone: var(--tau-warn); } .quota[data-tone="danger"] { --tone: var(--tau-danger); }
.quota[data-tone] .twin i.on { background:var(--tone); }
.quota[data-tone] .v { color:var(--tone); }
.quota .grp { padding:1px 4px; background:var(--tau-invert-bg); color:var(--tau-invert-ink); font:700 9.5px/1.2 var(--tau-font-label); }
.quota.off .grp { background:transparent; color:var(--tau-faint); box-shadow:inset 0 0 0 1px var(--tau-border); }
.state { margin-left:auto; }
.state[data-state="working"] { color:var(--tau-text); }
.state[data-state="working"] b { color:var(--tau-sig); }
.state[data-state="approval"], .state[data-state="waiting"] { background:var(--tau-warn-slab, var(--tau-warn)); color:var(--tau-warn-slab-ink, var(--tau-bg)); font-weight:700; }
.state[data-state="approval"] b, .state[data-state="waiting"] b { color:inherit; }
.state[data-state="stalled"] { color:var(--tau-danger); border-color:var(--tau-danger); background:repeating-linear-gradient(-45deg,var(--tau-danger-soft) 0 3px,transparent 3px 6px); }
.state[data-state="idle"] { display:none; }
@container (max-width: 250px) { .chip b.lbl, .state .txt { display:none; } }
@container (max-width: 190px) { .ctx .seg, .quota .twin { display:none; } }
@container (max-width: 150px) { .chip { padding-inline:3px; } }
@container (max-width:122px) {
  .strip { gap:3px; }
  .quota .grp { display:none; }
}
@container (max-width:88px) {
  .strip { gap:1px; }
  .chip { padding-inline:1px; }
}

/* ---------- SUPPLY panel (MK.III) ---------- */
@keyframes panelSnap { from { opacity:0; transform:translateY(4px); } to { opacity:1; transform:none; } }
.panel { inset:auto; margin:0; position:fixed; padding:0; max-width:none; overflow:auto; container-type:inline-size;
  border:1px solid var(--tau-border-strong); background:var(--tau-surface); color:var(--tau-text);
  box-shadow:6px 6px 0 rgba(0,0,0,.42); font:400 11px/1.45 var(--tau-font-mono);
  animation:panelSnap 110ms steps(3) both; }
header { display:flex; align-items:stretch; border-bottom:1px solid var(--tau-border); }
.brand { display:flex; align-items:center; gap:8px; padding:0 14px; background:var(--tau-slab, var(--tau-sig)); color:var(--tau-slab-ink, var(--tau-sig-ink)); }
.brand .reg { width:14px; height:14px; flex:none; opacity:.85; }
.brand strong { font:800 15px/1 var(--tau-font-wide); letter-spacing:.01em; text-transform:uppercase; }
.brand small { font:700 10px/1 var(--tau-font-label); opacity:.78; color:inherit; }
.brand .leds { display:inline-grid; grid-template-columns:repeat(4,3px); gap:2px; }
.brand .leds i { width:3px; height:3px; background:currentColor; opacity:.35; }
.brand .leds i:nth-child(1), .brand .leds i:nth-child(2) { opacity:1; }
.tabs { display:flex; flex:1; min-width:0; }
.tabs button { flex:none; padding:0 14px; height:38px; border:0; border-right:1px solid var(--tau-border); background:transparent; color:var(--tau-muted);
  font:700 11px/1 var(--tau-font-display); transition:background 80ms steps(2), color 80ms steps(2); }
.tabs button[aria-selected="true"] { background:var(--tau-invert-bg); color:var(--tau-invert-ink); }
.tabs button:hover:not([aria-selected="true"]) { color:var(--tau-text); }
.close { margin-left:auto; border:0; border-left:1px solid var(--tau-border); background:transparent; color:var(--tau-muted); padding:0 14px; font:700 10px/1 var(--tau-font-label); }
.close:hover { background:var(--tau-invert-bg); color:var(--tau-invert-ink); }
@container (max-width:420px) {
  .brand, .close { padding-inline:9px; }
  .brand { gap:4px; }
  .brand small, .brand .leds { display:none; }
  .tabs button { flex:1 1 auto; white-space:nowrap; padding-inline:7px; }
  .view { padding-inline:12px; }
}
.view { padding:14px 16px 16px; }
.view[hidden] { display:none; }
.tag {
  display:inline-block; padding:2px 6px; background:var(--tau-invert-bg); color:var(--tau-invert-ink); white-space:nowrap;
  font:700 10px/1.15 var(--tau-font-label); letter-spacing:.04em;
  clip-path:polygon(4px 0, 100% 0, 100% calc(100% - 4px), calc(100% - 4px) 100%, 0 100%, 0 4px);
}
.tag.ghost { background:transparent; color:var(--tau-muted); box-shadow:inset 0 0 0 1px var(--tau-border-strong); clip-path:none; }
.tag.live { background:var(--tau-slab, var(--tau-sig)); color:var(--tau-slab-ink, var(--tau-sig-ink)); }
.tag.warn { background:var(--tau-warn-slab, var(--tau-warn)); color:var(--tau-warn-slab-ink, var(--tau-bg)); }
.tag.danger { background:var(--tau-danger); color:var(--tau-bg); }
.dim, small { color:var(--tau-muted); }
.meta { display:flex; align-items:center; gap:8px; margin-bottom:12px; min-width:0; }
.meta .rule { flex:1; min-width:8px; height:1px; background:var(--tau-border); }
.meta .dim { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.meta .barcode { width:56px; height:14px; flex:none; opacity:.48; color:var(--tau-muted); }

.group + .group { margin-top:14px; padding-top:12px; border-top:1px solid var(--tau-border); }
.gh { display:flex; align-items:center; gap:8px; margin-bottom:8px; }
.gh h3 { margin:0; font:800 16px/1 var(--tau-font-wide); text-transform:uppercase; letter-spacing:-.01em; }
.gh .idle-tag { margin-left:auto; }
.tanks { display:grid; grid-template-columns:1fr; gap:8px; }
@container (min-width: 520px) { .tanks { grid-template-columns:1fr 1fr; } }
.tank { position:relative; border:1px solid var(--tau-border); background:var(--tau-bg); padding:10px 12px; min-width:0; }
.tank::before { content:""; position:absolute; top:3px; left:3px; width:5px; height:5px; border-left:1.5px solid var(--tau-border-strong); border-top:1.5px solid var(--tau-border-strong); pointer-events:none; }
.tank.idle { padding:8px 12px; opacity:.88; }
.tank[data-tone="warn"] { border-color:var(--tau-warn-meter, var(--tau-warn)); }
.tank[data-tone="danger"] { border-color:var(--tau-danger-meter, var(--tau-danger)); }
.th { display:flex; align-items:center; gap:8px; }
.th .reset { margin-left:auto; color:var(--tau-muted); font-variant-numeric:tabular-nums; white-space:nowrap; }
.th .idle-num { margin-left:auto; font:800 16px/1 var(--tau-font-wide); color:var(--tau-meter, var(--tau-sig)); font-variant-numeric:tabular-nums; }
.big { display:flex; align-items:flex-end; justify-content:space-between; gap:10px; margin:8px 0 8px; }
.num { font:800 40px/.88 var(--tau-font-wide); letter-spacing:-.04em; color:var(--tau-meter, var(--tau-sig)); font-variant-numeric:tabular-nums; }
.tank[data-tone="warn"] .num { color:var(--tau-warn-meter, var(--tau-warn)); }
.tank[data-tone="danger"] .num { color:var(--tau-danger-meter, var(--tau-danger)); }
.meter-wrap { position:relative; padding-top:4px; }
.tank.idle .meter-wrap { margin-top:6px; padding-top:0; }
.seg20 { display:grid; grid-template-columns:repeat(20,minmax(0,1fr)); gap:2px; height:10px; padding-inline:2px; }
.seg20 i { display:block; background:var(--tau-surface-3); transform:skewX(-14deg); }
.seg20 i.on { background:var(--tau-meter, var(--tau-sig)); }
.tank[data-tone="warn"] .seg20 i.on { background:var(--tau-warn-meter, var(--tau-warn)); }
.tank[data-tone="danger"] .seg20 i.on { background:var(--tau-danger-meter, var(--tau-danger)); }
.time-tick { position:absolute; top:1px; bottom:-2px; width:2px; background:var(--tau-text); box-shadow:0 0 0 1px var(--tau-bg); pointer-events:none; }
.time-tick::before { content:""; position:absolute; top:-3px; left:-2px; border-left:3px solid transparent; border-right:3px solid transparent; border-top:3px solid var(--tau-text); }
.foot { margin-top:6px; color:var(--tau-muted); font:400 11.5px/1.35 var(--tau-font-display); }
.tank[data-tone="warn"] .foot { color:var(--tau-warn); }
.tank[data-tone="danger"] .foot { color:var(--tau-danger); }

.nosig { position:relative; padding:20px 16px 16px; border:1px solid var(--tau-border); background:var(--tau-bg); }
.nosig::before { content:""; position:absolute; left:0; right:0; top:0; height:8px; background:repeating-linear-gradient(-45deg,var(--tau-warn) 0 8px,var(--tau-bg) 8px 16px); }
.nosig h3 { margin:6px 0 8px; font:800 26px/1 var(--tau-font-wide); text-transform:uppercase; }
.nosig p { margin:0 0 12px; font:400 12.5px/1.55 var(--tau-font-display); color:var(--tau-muted); }
.btn { padding:6px 10px; border:1px solid var(--tau-border-strong); background:transparent; color:var(--tau-text); font:600 12px/1 var(--tau-font-display); }
.btn:hover { background:var(--tau-invert-bg); color:var(--tau-invert-ink); }

.ctxgrid { display:grid; grid-template-columns:1fr; gap:16px; align-items:end; }
@container (min-width: 600px) { .ctxgrid { grid-template-columns:1.3fr 1fr; } }
.ctxv .num { font:800 66px/.88 var(--tau-font-wide); letter-spacing:-.04em; color:var(--tau-meter, var(--tau-sig)); font-variant-numeric:tabular-nums; margin:6px 0 12px; min-height:60px; display:flex; align-items:center; }
@container (min-width: 600px) { .ctxv .num { font-size:84px; min-height:76px; } }
.ctxv[data-tone="warn"] .num { color:var(--tau-warn-meter, var(--tau-warn)); }
.ctxv[data-tone="danger"] .num { color:var(--tau-danger-meter, var(--tau-danger)); }
.bar20 { display:grid; grid-template-columns:repeat(20,minmax(0,1fr)); gap:2px; height:11px; padding-inline:2px; }
.bar20 i { background:var(--tau-surface-3); transform:skewX(-14deg); }
.bar20 i.on { background:var(--tau-meter, var(--tau-sig)); }
.ctxv[data-tone="warn"] .bar20 i.on { background:var(--tau-warn-meter, var(--tau-warn)); }
.ctxv[data-tone="danger"] .bar20 i.on { background:var(--tau-danger-meter, var(--tau-danger)); }
.ctx-scale { margin-top:5px; color:var(--tau-border-strong); }
.ctx-scale svg { display:block; width:100%; height:10px; opacity:.65; }
.ctx-scale-lbl { display:flex; justify-content:space-between; margin-top:2px; font:700 9px/1 var(--tau-font-label); color:var(--tau-faint); }
dl { margin:0; display:grid; grid-template-columns:auto 1fr; gap:7px 14px; font-size:12px; }
dt { color:var(--tau-muted); font-family:var(--tau-font-display); } dd { margin:0; text-align:right; font-variant-numeric:tabular-nums; }

#cells { display:grid; grid-template-columns:repeat(18,minmax(0,1fr)); grid-template-rows:repeat(7,10px); grid-auto-flow:column; gap:2px; margin:0 0 6px; }
@container (min-width: 600px) { #cells { grid-template-rows:repeat(7,14px); } }
.cell { background:var(--tau-surface-3); }
.cell[data-level="1"] { background:color-mix(in srgb, var(--tau-meter, var(--tau-sig)) 28%, var(--tau-surface-3)); }
.cell[data-level="2"] { background:color-mix(in srgb, var(--tau-meter, var(--tau-sig)) 62%, var(--tau-surface-3)); }
.cell[data-level="3"] { background:var(--tau-meter, var(--tau-sig)); }
.cell[data-today] { outline:2px solid var(--tau-text); outline-offset:-1px; }
.cell[data-future] { background:transparent; border:1px solid var(--tau-border); }
.bigs { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; margin:14px 0; padding:12px 0; border-block:1px solid var(--tau-border); }
@container (max-width: 440px) { .bigs { grid-template-columns:repeat(2,minmax(0,1fr)); } }
.bigs b { display:block; font:800 22px/1.05 var(--tau-font-wide); font-variant-numeric:tabular-nums; }
.item { all:unset; box-sizing:border-box; cursor:pointer; width:100%; display:grid; grid-template-columns:26px minmax(0,1fr) auto 48px; gap:8px; align-items:center; padding:6px 0; border-top:1px solid var(--tau-border); }
.item span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.item .no { font:800 14px/1 var(--tau-font-wide); color:var(--tau-faint); }
.item .ti { font:500 12.5px/1.35 var(--tau-font-display); }
.item:hover:not(:disabled) { background:var(--tau-invert-bg); color:var(--tau-invert-ink); }
.item:disabled { cursor:default; }
.meter { height:6px; background:var(--tau-surface-3); } .meter i { display:block; height:100%; background:var(--tau-meter, var(--tau-sig)); }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation:none !important; transition:none !important; }
}
:host-context(html[data-tau-motion="calm"]) *,
:host-context(html[data-tau-motion="calm"]) *::before,
:host-context(html[data-tau-motion="calm"]) *::after {
  animation:none !important; transition:none !important;
}
</style>
<div class="strip">
  <button type="button" class="chip ctx" data-open="context" aria-expanded="false" aria-label="上下文剩余，展开详情"><b class="lbl">CTX</b><span class="v">—</span><span class="seg" aria-hidden="true"></span></button>
  <button type="button" class="chip quota off" data-open="supply" aria-expanded="false" aria-label="官方额度，展开详情"><span class="grp">额度</span><span class="twin" aria-hidden="true"><span></span><span></span></span><span class="v">—</span></button>
  <button type="button" class="chip state" data-open="supply" data-state="idle" aria-expanded="false" aria-label="当前会话状态"><b></b><span class="txt"></span></button>
</div>
<div class="panel" id="tau-usage-panel" popover="manual" role="dialog" aria-label="Tau 用量">
  <header>
    <div class="brand"><svg class="reg" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"><circle cx="24" cy="24" r="14"/><circle cx="24" cy="24" r="6"/><path d="M24 2 V46 M2 24 H46"/></g></svg><strong>Supply</strong><small>MK.III</small><span class="leds" aria-hidden="true"><i></i><i></i><i></i><i></i></span></div>
    <div class="tabs" role="tablist" aria-label="用量明细">
      <button type="button" role="tab" id="tau-tab-supply" aria-controls="tau-view-supply" data-tab="supply">额度</button>
      <button type="button" role="tab" id="tau-tab-context" aria-controls="tau-view-context" data-tab="context">上下文</button>
      <button type="button" role="tab" id="tau-tab-ledger" aria-controls="tau-view-ledger" data-tab="ledger">用量</button>
    </div>
    <button type="button" class="close" aria-label="关闭">ESC ×</button>
  </header>
  <section class="view" id="tau-view-supply" role="tabpanel" tabindex="0" aria-labelledby="tau-tab-supply" data-view="supply"></section>
  <section class="view ctxv" id="tau-view-context" role="tabpanel" tabindex="0" aria-labelledby="tau-tab-context" data-view="context">
    <div class="meta"><span class="tag">CTX</span><span class="dim">当前会话上下文剩余</span><span class="rule"></span><span class="dim" id="ctx-model"></span></div>
    <div class="ctxgrid"><div><div class="num" id="ctx-num">—</div><div class="bar20" id="ctx-bar"></div><div class="ctx-scale" aria-hidden="true"><svg viewBox="0 0 322 20" preserveAspectRatio="none"><g fill="currentColor"><rect x="0" y="0" width="2" height="14"/><rect x="16" y="0" width="1.5" height="6"/><rect x="32" y="0" width="1.5" height="6"/><rect x="48" y="0" width="1.5" height="6"/><rect x="64" y="0" width="1.5" height="6"/><rect x="80" y="0" width="2" height="11"/><rect x="96" y="0" width="1.5" height="6"/><rect x="112" y="0" width="1.5" height="6"/><rect x="128" y="0" width="1.5" height="6"/><rect x="144" y="0" width="1.5" height="6"/><rect x="160" y="0" width="2" height="14"/><rect x="176" y="0" width="1.5" height="6"/><rect x="192" y="0" width="1.5" height="6"/><rect x="208" y="0" width="1.5" height="6"/><rect x="224" y="0" width="1.5" height="6"/><rect x="240" y="0" width="2" height="11"/><rect x="256" y="0" width="1.5" height="6"/><rect x="272" y="0" width="1.5" height="6"/><rect x="288" y="0" width="1.5" height="6"/><rect x="304" y="0" width="1.5" height="6"/><rect x="320" y="0" width="2" height="14"/></g></svg><div class="ctx-scale-lbl"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div></div></div><dl id="ctx-dl"></dl></div>
  </section>
  <section class="view" id="tau-view-ledger" role="tabpanel" tabindex="0" aria-labelledby="tau-tab-ledger" data-view="ledger">
    <div class="meta"><span class="tag">LEDGER</span><span class="dim">18 周 · 本机 token</span><span class="rule"></span><span class="dim" id="cell-label"></span></div>
    <div id="cells" aria-hidden="true"></div>
    <div class="bigs" id="bigs"></div>
    <div class="meta" style="margin:0 0 4px"><span class="tag">TOP 3</span><span class="dim">今日消耗排行</span><span class="rule"></span><svg class="barcode" viewBox="0 0 160 32" aria-hidden="true"><g fill="currentColor"><rect x="0" y="0" width="2" height="32"/><rect x="5" y="0" width="3" height="32"/><rect x="11" y="0" width="2" height="32"/><rect x="16" y="0" width="4" height="32"/><rect x="23" y="0" width="2" height="32"/><rect x="28" y="0" width="1" height="32"/><rect x="33" y="0" width="4" height="32"/><rect x="41" y="0" width="3" height="32"/><rect x="47" y="0" width="5" height="32"/><rect x="56" y="0" width="2" height="32"/><rect x="62" y="0" width="3" height="32"/><rect x="69" y="0" width="5" height="32"/><rect x="78" y="0" width="3" height="32"/><rect x="85" y="0" width="2" height="32"/><rect x="91" y="0" width="4" height="32"/><rect x="99" y="0" width="2" height="32"/><rect x="105" y="0" width="3" height="32"/><rect x="112" y="0" width="3" height="32"/><rect x="119" y="0" width="2" height="32"/><rect x="125" y="0" width="4" height="32"/><rect x="133" y="0" width="3" height="32"/><rect x="140" y="0" width="4" height="32"/><rect x="148" y="0" width="2" height="32"/><rect x="154" y="0" width="4" height="32"/></g></svg></div>
    <div id="top"></div>
  </section>
</div>`;
  const $ = selector => shadow.querySelector(selector);
  const panel = $('.panel');
  const ctxChip = $('.ctx');
  const quotaChip = $('.quota');
  const stateChip = $('.state');
  const chips = [ctxChip, quotaChip, stateChip];
  const tabs = [...shadow.querySelectorAll('[data-tab]')];
  for (const chip of chips) chip.setAttribute('aria-controls', panel.id);
  let opener = null;
  const cells = Array.from({ length: 126 }, () => { const cell = document.createElement('span'); cell.className = 'cell'; $('#cells').append(cell); return cell; });
  const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const format = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 });
  const fmt = amount => format.format(Number.isFinite(amount) ? amount : 0);
  const total = row => (row?.input || 0) + (row?.cache || 0) + (row?.output || 0);
  const clampPct = value => Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
  const contextPercent = context => Number.isFinite(context?.tokens) && Number.isFinite(context?.capacity) && context.capacity > 0
    ? Math.max(0, Math.min(100, Math.round(100 * (1 - context.tokens / context.capacity))))
    : null;
  const ctxTone = percent => percent === null ? '' : percent <= 10 ? 'danger' : percent <= 30 ? 'warn' : '';
  const isCalmMotion = () => (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
    || document.documentElement.dataset.tauMotion === 'calm';
  const SPAN = { fiveHour: 5 * 3600_000, weekly: 7 * 24 * 3600_000 };
  let data = null, pulsePresent = false, enabled = false, opened = false, tab = 'supply', card = null, lastPanelKey = '';
  let ctxRollTimer = 0, lastCtxStr = '';

  const current = () => {
    const pane = host.closest('[data-pane-id]');
    return pane ? pane.querySelector('[data-testid="conversation-view"]')?.dataset.quotablePaneCascadeId
      : location.pathname.match(/^\/c\/([^/]+)\/?$/)?.[1];
  };
  function add(parent, tag, text, cls) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    parent.append(el);
    return el;
  }
  function fill(bar, percent, count) {
    if (bar.childElementCount !== count) bar.replaceChildren(...Array.from({ length: count }, () => document.createElement('i')));
    const clamped = clampPct(percent) ?? 0;
    const lit = clamped > 0 ? Math.max(1, Math.round(clamped * count / 100)) : 0;
    [...bar.children].forEach((el, i) => { el.className = i < lit ? 'on' : ''; });
    return lit;
  }
  const until = time => {
    if (!Number.isFinite(time)) return '';
    const min = Math.max(0, Math.ceil((time - Date.now()) / 60000));
    if (min >= 24 * 60) return Math.floor(min / 1440) + 'D ' + Math.floor((min % 1440) / 60) + 'H';
    return Math.floor(min / 60) + ':' + String(min % 60).padStart(2, '0');
  };
  const clock = seconds => {
    const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
    return Math.floor(safe / 60) + ':' + String(safe % 60).padStart(2, '0');
  };
  let displayedQuotaGroup;
  let observedModel = null;

  /* Pick the quota group that matches the model chosen in this composer. */
  function activeGroup() {
    const model = observedModel;
    const groups = data?.quota?.groups || [];
    return selectTauQuotaGroup(groups, model?.textContent || '') ||
      selectTauQuotaGroup(groups, model?.getAttribute('aria-label') || '');
  }
  const shortName = group => /^3p|claude|gpt/i.test(group.id + ' ' + group.name) ? 'C/G'
    : /gemini/i.test(group.id + ' ' + group.name) ? 'GEM' : String(group.name).slice(0, 4).toUpperCase();

  function renderStrip(group = activeGroup()) {
    const convId = current();
    const context = data?.contexts?.[convId];
    const percent = contextPercent(context);
    ctxChip.querySelector('.v').textContent = percent === null ? '—' : percent + '%';
    fill(ctxChip.querySelector('.seg'), percent ?? 0, 8);
    const cTone = ctxTone(percent);
    if (cTone) ctxChip.dataset.tone = cTone; else ctxChip.removeAttribute('data-tone');
    ctxChip.title = percent !== null ? '上下文剩余 ' + percent + '% · ' + fmt(context.tokens) + ' / ' + fmt(context.capacity) : '暂无窗口数据';

    displayedQuotaGroup = group;
    quotaChip.classList.toggle('off', !group);
    const [top, bottom] = quotaChip.querySelectorAll('.twin > span');
    if (!group) {
      quotaChip.querySelector('.grp').textContent = '额度';
      const connected = Boolean(data?.quota?.groups?.length);
      quotaChip.querySelector('.v').textContent = connected ? '未匹配' : '未连接';
      fill(top, 0, 12); fill(bottom, 0, 12);
      quotaChip.removeAttribute('data-tone');
      quotaChip.title = connected ? '未找到当前模型的额度组，点击查看其他额度' : '额度未连接，点击查看';
    } else {
      quotaChip.querySelector('.grp').textContent = shortName(group);
      const five = group.fiveHour, week = group.weekly;
      const now = Date.now();
      const remaining = window => tauQuotaExpired(window, now) ? null : clampPct(window?.remaining);
      for (const [bar, window] of [[top, five], [bottom, week]]) {
        const states = tauStripCells(remaining(window), null);
        if (bar.childElementCount !== states.length) bar.replaceChildren(...states.map(() => document.createElement('i')));
        [...bar.children].forEach((el, i) => { if (el.className !== states[i]) el.className = states[i]; });
      }
      const fiveTone = tauTankStatus(five, SPAN.fiveHour, now).tone;
      const weekTone = tauTankStatus(week, SPAN.weekly, now).tone;
      const tone = fiveTone === 'danger' || weekTone === 'danger' ? 'danger' : fiveTone || weekTone;
      if (tone) quotaChip.dataset.tone = tone; else quotaChip.removeAttribute('data-tone');
      quotaChip.querySelector('.v').textContent = [five, week].filter(Boolean).map(w => {
        const r = remaining(w);
        return r === null ? '—' : String(Math.floor(r));
      }).join('·');
      const describe = (label, window) => !window ? '' : ' · ' + label +
        (tauQuotaExpired(window, now) ? '等待刷新' : '剩 ' + (remaining(window) ?? '—') + '%');
      quotaChip.title = group.name + describe('5 小时', five) + describe('本周', week);
    }

    const state = data?.states?.[convId] ?? 'idle';
    const seconds = data?.waitSeconds?.[convId] ?? data?.alerts?.find(a => a.id === convId && a.kind === 'approval')?.seconds ?? 0;
    const speed = data?.rates?.[convId];
    stateChip.dataset.state = state;
    if (host.dataset.activity !== state) host.dataset.activity = state;
    const [mark, label] = ({
      working: ['■', speed > 0 ? fmt(speed) + ' t/s' : '生成中'],
      approval: ['◆', '待确认 ' + clock(seconds)], waiting: ['◆', '待确认 ' + clock(seconds)],
      stalled: ['▥', '无响应'],
    })[state] || ['', ''];
    stateChip.querySelector('b').textContent = mark;
    stateChip.querySelector('.txt').textContent = label;
    stateChip.setAttribute('aria-label', label ? '当前会话：' + label : '当前会话状态');
  }

  /* ---------- SUPPLY: compact segmented tank with time-remaining reticle ---------- */
  function tankMeter(parent, remaining, timeLeftPct) {
    const wrap = add(parent, 'div', '', 'meter-wrap');
    const bar = add(wrap, 'div', '', 'seg20');
    bar.setAttribute('aria-hidden', 'true');
    fill(bar, remaining ?? 0, 20);
    if (timeLeftPct !== null) {
      const tick = add(wrap, 'span', '', 'time-tick');
      tick.style.left = `calc(${timeLeftPct}% - 1px)`;
      tick.title = '窗口剩余时间 ' + timeLeftPct + '%';
    }
  }
  function tank(parent, label, window, span, idle) {
    const expired = tauQuotaExpired(window);
    const rem = expired ? null : clampPct(window.remaining);
    const remText = rem === null ? '—' : String(Math.floor(rem)) + '%';
    const box = add(parent, 'div', '', idle ? 'tank idle' : 'tank');
    if (idle) {
      const head = add(box, 'div', '', 'th');
      add(head, 'span', label, 'tag');
      add(head, 'span', remText, 'idle-num');
      tankMeter(box, rem, null);
      return;
    }
    const status = tauTankStatus(window, span);
    if (status.tone) box.dataset.tone = status.tone;
    const head = add(box, 'div', '', 'th');
    add(head, 'span', label, 'tag');
    add(head, 'span', expired ? '窗口已过期' : (Number.isFinite(window.resetAt) ? '↻ ' + until(window.resetAt) + ' 后刷新' : ((rem ?? 0) >= 100 ? '待使用' : '未提供刷新时间')), 'reset');
    const big = add(box, 'div', '', 'big');
    add(big, 'div', remText, 'num');
    if (status.badge) add(big, 'span', status.badge, 'tag ' + status.cls);
    tankMeter(box, rem, status.timeLeftPct);
    if (status.note) add(box, 'div', status.note, 'foot');
  }
  function renderSupply() {
    const view = $('[data-view="supply"]');
    view.replaceChildren();
    const meta = add(view, 'div', '', 'meta');
    const source = { local: ['LIVE · 本地接口', 'live'], agy: ['AGY CLI', 'live'] }[data?.quotaSource] || ['未连接', 'ghost'];
    add(meta, 'span', 'QUOTA', 'tag');
    add(meta, 'span', source[0], 'tag ' + source[1]);
    add(meta, 'span', '', 'rule');
    add(meta, 'span', '▾ 竖线：窗口剩余时间', 'dim');
    if (!data?.quota?.groups?.length) {
      const box = add(view, 'div', '', 'nosig');
      add(box, 'h3', 'No Signal');
      add(box, 'p', 'Tau 会先读取 Antigravity 本地接口的额度摘要，读不到时再用官方 agy CLI。两者目前都没有返回数据。');
      const btn = add(box, 'button', '打开设置里的说明', 'btn');
      btn.type = 'button';
      btn.addEventListener('click', () => { close(false); openGuide(); });
      return;
    }
    const active = activeGroup();
    for (const group of data.quota.groups) {
      const windows = [['5 小时', group.fiveHour, SPAN.fiveHour], ['本周', group.weekly, SPAN.weekly]].filter(([, w]) => Boolean(w));
      const allIdle = windows.length > 0 && windows.every(([, w]) => w.remaining >= 100 && !Number.isFinite(w.resetAt) && !w.expired);
      const block = add(view, 'div', '', 'group');
      const gh = add(block, 'div', '', 'gh');
      add(gh, 'h3', group.name);
      if (group === active) add(gh, 'span', '当前模型', 'tag live');
      if (allIdle) add(gh, 'span', 'FULL · 待使用', 'tag ghost idle-tag');
      const tanks = add(block, 'div', '', 'tanks');
      for (const [label, window, span] of windows) tank(tanks, label, window, span, allIdle);
    }
  }
  function renderContext() {
    const convId = current();
    const context = data?.contexts?.[convId];
    const percent = contextPercent(context);
    const view = $('#tau-view-context');
    const cTone = ctxTone(percent);
    if (cTone) view.dataset.tone = cTone; else view.removeAttribute('data-tone');
    const num = $('#ctx-num');
    clearInterval(ctxRollTimer);
    ctxRollTimer = 0;
    if (percent === null) {
      num.textContent = '—';
      lastCtxStr = '';
    } else {
      const target = String(percent) + '%';
      if (isCalmMotion() || target === lastCtxStr) {
        num.textContent = target;
      } else {
        let frame = 0;
        const totalFrames = 6;
        const paintStep = () => {
          frame++;
          const step = target.split('').map((ch, idx) => {
            if (ch === '%' || frame >= 3 + idx || frame >= totalFrames) return ch;
            return String((parseInt(ch, 10) + (totalFrames - frame) * 3 + idx) % 10);
          }).join('');
          num.textContent = step;
          if (frame >= totalFrames) { clearInterval(ctxRollTimer); ctxRollTimer = 0; }
        };
        paintStep();
        if (frame < totalFrames) ctxRollTimer = setInterval(paintStep, 32);
      }
      lastCtxStr = target;
    }
    fill($('#ctx-bar'), percent ?? 0, 20);
    $('#ctx-model').textContent = context?.model || '';
    const dl = $('#ctx-dl');
    dl.replaceChildren();
    const rows = percent !== null ? [['已用', fmt(context.tokens)], ['窗口', fmt(context.capacity) + (context.estimated ? ' · 估计' : '')],
      ['剩余', fmt(Math.max(0, context.capacity - context.tokens))], ['速率', data?.rates?.[convId] ? fmt(data.rates[convId]) + ' t/s' : '—']]
      : [['状态', '当前会话暂无窗口数据']];
    for (const [k, v] of rows) { add(dl, 'dt', k); add(dl, 'dd', v); }
  }
  function renderLedger() {
    const days = Array.isArray(data?.days) ? data.days : [];
    const todayDay = data?.today?.day || '';
    const peak = Math.max(1, ...days.map(total));
    const label = $('#cell-label');
    const fallback = data?.available ? '每列一周 · 周一至周日' : '本机用量暂不可用';
    label.textContent = fallback;
    cells.forEach((cell, i) => {
      const day = days[i];
      if (!day) {
        cell.removeAttribute('data-future');
        cell.removeAttribute('data-today');
        cell.dataset.level = '0';
        cell.title = '';
        cell.onpointerenter = null;
        cell.onpointerleave = null;
        return;
      }
      const tokens = total(day);
      cell.toggleAttribute('data-future', Boolean(todayDay && day.day > todayDay));
      cell.toggleAttribute('data-today', Boolean(todayDay && day.day === todayDay));
      cell.dataset.level = tokens ? String(1 + Number(tokens >= peak * 0.25) + Number(tokens >= peak * 0.65)) : '0';
      cell.title = day.day + ' · 输入 ' + fmt(day.input) + ' · 缓存 ' + fmt(day.cache) + ' · 输出 ' + fmt(day.output);
      cell.onpointerenter = () => { label.textContent = cell.title; };
      cell.onpointerleave = () => { label.textContent = fallback; };
    });
    const bigs = $('#bigs');
    bigs.replaceChildren();
    const { input = 0, cache = 0 } = data?.today || {};
    const allTimeTokens = data?.allTime ? total(data.allTime) : days.reduce((sum, d) => sum + total(d), 0);
    for (const [k, v] of [
      ['今日', fmt(total(data?.today))],
      ['本周', fmt(total(data?.week))],
      ['总消耗', fmt(allTimeTokens)],
      ['缓存命中', input + cache ? Math.round(100 * cache / (input + cache)) + '%' : '—'],
    ]) {
      const cell = add(bigs, 'div', '');
      add(cell, 'small', k);
      add(cell, 'b', v);
    }
    const topList = Array.isArray(data?.top) ? data.top : [];
    const top = $('#top');
    top.replaceChildren();
    if (!topList.length) add(top, 'p', '今日暂无用量记录', 'dim');
    const topPeak = Math.max(1, ...topList.map(r => r?.total || 0));
    const convId = current();
    topList.forEach((record, i) => {
      if (!record?.id) return;
      const button = add(top, 'button', '', 'item');
      button.type = 'button';
      const here = convId === record.id;
      button.disabled = here || !idPattern.test(record.id);
      add(button, 'span', String(i + 1).padStart(2, '0'), 'no');
      add(button, 'span', (record.title || '会话 ' + record.id.slice(0, 8)) + (here ? ' · 当前' : ''), 'ti');
      add(button, 'span', fmt(record.total));
      add(add(button, 'span', '', 'meter'), 'i').style.width = Math.round(100 * (record.total || 0) / topPeak) + '%';
      button.addEventListener('click', () => jump(record.id));
    });
  }
  function panelSignature() {
    if (!data) return tab + ':loading';
    if (tab === 'supply') {
      const groups = data.quota?.groups || [];
      const now = Date.now();
      const expired = groups.map(group => [tauQuotaExpired(group.fiveHour, now), tauQuotaExpired(group.weekly, now)]);
      return JSON.stringify([tab, data.quotaSource, groups.indexOf(activeGroup()), expired, data.quota]);
    }
    if (tab === 'context') return JSON.stringify([tab, current(), data.contexts?.[current()], data.rates?.[current()]]);
    return JSON.stringify([tab, current(), data.available, data.today, data.week, data.allTime, data.top, data.days?.map(total)]);
  }
  function renderLoading() {
    if (tab === 'supply') {
      $('[data-view="supply"]').textContent = '正在读取…';
    } else if (tab === 'context') {
      $('#tau-view-context').removeAttribute('data-tone');
      $('#ctx-num').textContent = '—';
      fill($('#ctx-bar'), 0, 20);
      $('#ctx-model').textContent = '';
      const dl = $('#ctx-dl');
      dl.replaceChildren();
      add(dl, 'dt', '状态');
      add(dl, 'dd', '正在读取…');
    } else if (tab === 'ledger') {
      $('#cell-label').textContent = '正在读取…';
      $('#bigs').replaceChildren();
      const top = $('#top');
      top.replaceChildren();
      add(top, 'p', '正在读取…', 'dim');
    }
  }
  function renderPanel(force = false) {
    if (tab !== 'context' && ctxRollTimer) { clearInterval(ctxRollTimer); ctxRollTimer = 0; }
    for (const b of tabs) {
      const active = b.dataset.tab === tab;
      b.setAttribute('aria-selected', String(active));
      b.tabIndex = active ? 0 : -1;
    }
    for (const v of shadow.querySelectorAll('[data-view]')) v.hidden = v.dataset.view !== tab;
    for (const chip of chips) chip.setAttribute('aria-expanded', String(opened && chip === opener));
    const key = panelSignature();
    if (!force && key === lastPanelKey) return;
    lastPanelKey = key;
    if (!data) { renderLoading(); position(); return; }
    if (tab === 'supply') renderSupply();
    if (tab === 'context') renderContext();
    if (tab === 'ledger') renderLedger();
    position();
  }

  function jump(id) {
    if (!idPattern.test(id) || id === current()) return;
    close(false);
    if (typeof tauOpenConversation === 'function') tauOpenConversation(id);
    else location.assign('/c/' + id);
  }
  function position() {
    if (!opened) return;
    const anchorEl = card?.isConnected ? (card.closest('.surface-composer') || card) : host;
    const anchor = anchorEl.getBoundingClientRect();
    const width = Math.min(innerWidth - 16, Math.max(anchor.width, 360));
    const gap = 10;
    panel.style.width = width + 'px';
    panel.style.left = Math.max(8, Math.min(innerWidth - width - 8, anchor.left)) + 'px';
    if (anchor.top < 140) {
      const top = Math.min(innerHeight - 128, Math.max(8, anchor.bottom + gap));
      panel.style.maxHeight = Math.max(120, innerHeight - top - 8) + 'px';
      panel.style.top = top + 'px';
    } else {
      panel.style.maxHeight = Math.max(120, anchor.top - gap - 8) + 'px';
      panel.style.top = Math.max(8, anchor.top - panel.offsetHeight - gap) + 'px';
    }
  }
  function close(restoreFocus) {
    if (ctxRollTimer) { clearInterval(ctxRollTimer); ctxRollTimer = 0; lastCtxStr = ''; }
    if (!opened) return;
    opened = false;
    lastPanelKey = '';
    try { if (panel.isConnected && panel.matches(':popover-open')) panel.hidePopover(); } catch {}
    for (const chip of chips) chip.setAttribute('aria-expanded', 'false');
    if (restoreFocus) {
      const fallbackTarget = opener && opener.isConnected && getComputedStyle(opener).display !== 'none' ? opener : ctxChip;
      fallbackTarget?.focus();
    }
    opener = null;
  }
  function open(chip) {
    if (!host.isConnected) return;
    if (opened && opener === chip) { close(true); return; }
    opener = chip;
    tab = chip.dataset.open;
    if (!opened) {
      try {
        if (!panel.matches(':popover-open')) panel.showPopover();
        opened = true;
      } catch {
        opened = false;
        opener = null;
        return;
      }
    }
    renderPanel(true);
    tabs.find(button => button.dataset.tab === tab)?.focus({ preventScroll:true });
  }

  const modelObserver = new MutationObserver(() => syncModelQuota());
  function syncModelQuota(group = activeGroup()) {
    if (group === displayedQuotaGroup) return false;
    renderStrip(group);
    if (!opened || tab !== 'supply') return false;
    renderPanel();
    return true;
  }
  function watchModel(model) {
    if (model === observedModel) return;
    modelObserver.disconnect();
    observedModel = model;
    if (model) modelObserver.observe(model, {
      childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['aria-label'],
    });
  }

  function sync() {
    if (!enabled) return;
    const composers = [...document.querySelectorAll('[data-testid="agent-input-box"], .composer')].filter(node => node.getClientRects().length);
    const composer = composers.find(node => !node.closest('[data-pane-unfocused]')) || composers[0];
    card = composer?.querySelector('.surface-composer-card') || null;
    const footer = card?.querySelector('.agy-composer-footer');
    const pulse = Boolean(footer?.querySelector('[data-ag-pulse-bar],[id^="ag-pulse-status-bar"]'));
    if (pulsePresent !== pulse) { pulsePresent = pulse; onPulse(pulse); }
    if (!card || pulse) { watchModel(null); close(false); host.remove(); return; }
    const model = card.querySelector('[data-testid="model-selector-trigger"]');
    watchModel(model);
    let anchor = footer?.contains(model) ? model : null;
    while (anchor && anchor.parentElement !== footer) anchor = anchor.parentElement;
    const group = activeGroup();
    if (anchor) {
      if (anchor.nextElementSibling !== host) { close(false); anchor.after(host); renderStrip(group); }
      if (host.dataset.mount !== 'footer') host.dataset.mount = 'footer';
    } else {
      const mount = card.closest('.surface-composer') || card;
      if (host.nextElementSibling !== mount) { close(false); mount.before(host); renderStrip(group); }
      if (host.dataset.mount !== 'above') host.dataset.mount = 'above';
    }
    host.hidden = false;
    if (!syncModelQuota(group)) position();
  }
  function update(next) {
    data = next;
    renderStrip();
    if (opened && !shadow.activeElement?.closest('#top,.nosig')) renderPanel();
  }

  for (const event of ['pointerdown', 'mousedown', 'click']) {
    host.addEventListener(event, e => e.stopPropagation());
  }
  for (const chip of chips) chip.addEventListener('click', () => open(chip));
  const selectTab = button => { tab = button.dataset.tab; renderPanel(true); button.focus({ preventScroll:true }); };
  for (const button of tabs) button.addEventListener('click', () => selectTab(button));
  $('.tabs').addEventListener('keydown', event => {
    const index = tabs.indexOf(event.target);
    if (index < 0) return;
    const next = { ArrowRight:(index + 1) % tabs.length, ArrowLeft:(index + tabs.length - 1) % tabs.length, Home:0, End:tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    selectTab(tabs[next]);
  });
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || !opened) return;
    const focusable = [...panel.querySelectorAll('button:not(:disabled), [tabindex="0"]')].filter(el => {
      const view = el.closest('[data-view]');
      return (!view || !view.hidden) && el.offsetParent !== null;
    });
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && shadow.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && shadow.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  panel.addEventListener('toggle', event => {
    if (event.newState === 'closed' && opened) {
      opened = false;
      lastPanelKey = '';
      if (ctxRollTimer) { clearInterval(ctxRollTimer); ctxRollTimer = 0; lastCtxStr = ''; }
      for (const chip of chips) chip.setAttribute('aria-expanded', 'false');
      opener = null;
    }
  });
  $('.close').addEventListener('click', () => close(true));
  const outsideClick = event => { if (opened && !event.composedPath().includes(host)) close(false); };
  const escape = event => { if (opened && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); } };
  const tick = setInterval(() => {
    if (!document.hidden && opened && tab === 'supply' && data && !shadow.activeElement?.closest('.nosig')) renderPanel(true);
  }, 30_000);
  document.addEventListener('pointerdown', outsideClick);
  document.addEventListener('keydown', escape, true);
  window.addEventListener('resize', position);
  return {
    update, sync, routeChanged: () => update(data),
    setEnabled(on) { enabled = on; if (on) sync(); else { watchModel(null); close(false); host.hidden = true; host.remove(); if (pulsePresent) { pulsePresent = false; onPulse(false); } } },
    dispose() {
      watchModel(null);
      close(false);
      clearInterval(tick);
      clearInterval(ctxRollTimer);
      ctxRollTimer = 0;
      document.removeEventListener('pointerdown', outsideClick);
      document.removeEventListener('keydown', escape, true);
      window.removeEventListener('resize', position);
      host.remove();
    },
  };
}
