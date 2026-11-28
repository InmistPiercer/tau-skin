#!/usr/bin/env node
// Builds tools/out/preview.html: a mock Antigravity window with the real skin.css + runtime.js inlined,
// so the skin can be reviewed without attaching to the App. Mock-only selectors are passed in.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT_RENDERER, loadFonts } from '../sidecars/injector/fonts.mjs';
import { SKIN_DIR } from '../sidecars/injector/payload.mjs';
import { loadSwarmStyle, SWARM_RENDERER, SWARM_TOKENS } from '../sidecars/injector/swarm.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [css, icons, fonts, addons, runtime, hud, glyphs, sel, swarmStyle] = await Promise.all([
  readFile(join(SKIN_DIR, 'skin.css'), 'utf8'),
  readFile(join(SKIN_DIR, 'icons.css'), 'utf8'),
  loadFonts(SKIN_DIR),
  readFile(join(SKIN_DIR, 'addons.js'), 'utf8'),
  readFile(join(SKIN_DIR, 'runtime.js'), 'utf8'),
  readFile(join(SKIN_DIR, 'hud.js'), 'utf8'),
  readFile(join(SKIN_DIR, '../design/glyphs.svg'), 'utf8'),
  readFile(join(SKIN_DIR, 'selectors.json'), 'utf8').then(JSON.parse),
  loadSwarmStyle(),
]);
const mockSelectors = { ...sel, hooks: {
  'primary-action': ['.mock-send', '.mock-primary'],
} };

const member = (n, name, model, state, line) => `
  <article class="mock-member o2-mrow ${state}"><div class="row o2-mwho"><b>${name}</b><span class="mock-state o2-mstat">${model}</span></div>
  <div class="dim o2-mts">#${n}</div><div class="line">${line}</div></article>`;

const html = `<!DOCTYPE html><html class="dark"><head><meta charset="utf-8"><title>tau-skin preview</title>
<style>
  /* mock host (approximation of a stock Antigravity window, not the real DOM) */
  :root{--background:#1c1d1f;--content:#1c1d1f;--sidebar:#18191b;--card:#242629;--border:#3a3d42;--foreground:#e1e3e7;--muted-foreground:#9aa0a8;--primary:#85a8ff;--primary-foreground:#0b1020}
  html.light{--background:#fff;--content:#fff;--sidebar:#f4f5f7;--card:#fff;--border:#d5d9e0;--foreground:#202631;--muted-foreground:#5b6574;--primary:#315fc4;--primary-foreground:#fff}
  *{box-sizing:border-box} body{margin:0;font:13px/1.5 -apple-system,"PingFang SC",sans-serif;background:var(--background);color:var(--foreground)}
  .win{display:grid;grid-template-columns:220px 1fr 340px;height:100vh}
  aside{background:var(--sidebar);border-right:1px solid var(--border);padding:12px}
  .mock-titlebar{display:flex;min-height:34px;justify-content:flex-end;padding-inline:12px;border-bottom:1px solid var(--border)}
  aside .item{padding:6px 8px;border-radius:8px;color:var(--muted-foreground)} aside .item.on{background:var(--card);color:var(--foreground)}
  main{display:flex;flex-direction:column;min-width:0} .chat{flex:1;overflow:auto;padding:20px;display:grid;gap:12px;align-content:start}
  .bubble{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:10px 12px;max-width:640px}
  .me{justify-self:end;background:var(--primary);color:var(--primary-foreground)}
  pre{background:#0000002a;padding:10px;border-radius:8px;margin:6px 0 0}
  .composer{margin:12px 20px 20px;display:flex;gap:8px} textarea{flex:1;resize:none;height:64px;border-radius:12px;border:1px solid var(--border);background:var(--card);color:var(--foreground);padding:10px}
  button{border-radius:10px;border:1px solid var(--border);background:var(--card);color:var(--foreground);padding:6px 12px;cursor:pointer}
  .mock-send{background:var(--primary);color:var(--primary-foreground);border-color:var(--primary)}
  .swarm{border-left:1px solid var(--border);padding:12px;overflow:auto;display:grid;gap:10px;align-content:start}
  .mock-member{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:10px}
  .mock-member .row{display:flex;gap:8px;align-items:center} .mock-state{margin-left:auto;font-size:11px;padding:1px 8px;border-radius:99px;background:#ffffff14}
  .dim{color:var(--muted-foreground);font-size:12px} .line{font-size:12px;margin-top:4px}
  [role=dialog]{position:fixed;right:360px;bottom:110px;width:300px;background:var(--card);border:1px solid var(--border);border-radius:14px;padding:12px;box-shadow:0 10px 30px #0006}
</style></head><body>
<div class="win">
  <aside><div style="font-weight:600;margin-bottom:10px">Antigravity</div>
    <div class="item on">限流中间件重构</div>
    <div class="item">后台生成中 <span data-testid="status-loading-spinner" style="display:inline-grid;grid-template-columns:repeat(2,4px);gap:1px">
      ${'<span style="height:4px;background:var(--tau-sig-text);border-radius:50%"></span>'.repeat(4)}</span></div>
    <div class="item">未读会话 <span data-testid="status-unread-dot"><div style="display:inline-block;width:6px;height:6px;background:var(--tau-sig-text);border-radius:50%"></div></span></div>
    <div class="item"><label><input type="checkbox" style="width:14px;height:14px" checked> 复选框</label></div>
    <div class="item"><label><input type="radio" style="width:14px;height:14px" checked> 单选</label></div><div class="item">首页改版</div><div class="item">Redis 选型调研</div>
    <div data-testid="conversation-list-sidebar" style="margin-top:14px">
      <div data-testid="section-header" class="dim">Projects</div>
      <button data-testid="project-header" aria-expanded="true" style="display:flex;align-items:center;gap:6px;width:100%;border:0;background:none;color:inherit;padding:6px 4px"><i data-testid="project-header-icon" style="display:inline-flex"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path fill="currentColor" d="M1 3h6l1 2h7v9H1z"/></svg></i><span style="display:flex;flex:1;align-items:center">工作</span></button>
      <div class="agy-sidebar-row" data-testid="conversation-row-sidebar" style="display:flex;padding:6px 8px 6px 22px"><a href="/c/00000000-0000-4000-8000-000000000002" style="color:inherit;text-decoration:none;flex:1">支付网关幂等改造</a><span class="tabular-nums">31m</span></div>
      <div class="agy-sidebar-row bg-sidebar-secondary" data-testid="conversation-row-sidebar" style="display:flex;padding:6px 8px 6px 22px"><a href="/c/00000000-0000-4000-8000-000000000001" style="color:inherit;text-decoration:none;flex:1">限流中间件重构</a><span class="tabular-nums">14h</span></div>
      <div class="agy-sidebar-row" data-testid="conversation-row-sidebar" style="display:flex;padding:6px 8px 6px 22px"><a href="/c/00000000-0000-4000-8000-000000000003" style="color:inherit;text-decoration:none;flex:1">首页改版</a><span class="tabular-nums">1d</span><span data-testid="attention-dot" style="width:6px;height:6px;border-radius:50%;margin-left:6px;align-self:center"></span></div>
      <button data-testid="project-header" aria-expanded="false" style="display:flex;align-items:center;gap:6px;width:100%;border:0;background:none;color:inherit;padding:6px 4px"><i data-testid="project-header-icon" style="display:inline-flex"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path fill="currentColor" d="M1 3h6l1 2h7v9H1z"/></svg></i><span style="display:flex;flex:1;align-items:center">基础设施</span></button>
    </div></aside>
  <main class="agy-sheet">
    <div class="mock-titlebar"></div>
    <div data-testid="home-greeting" style="flex:1;display:none;flex-direction:column;align-items:center;justify-content:center;text-align:center">
      <svg class="home-greeting-mark" width="112" height="112" viewBox="0 0 12 12"><path fill="currentColor" d="M3 2h6v8H3z"/></svg>
      <h1 class="home-greeting-title" style="font-size:30px;margin:12px 0 0;font-weight:400">Good to see you, Operator. What's next?</h1>
    </div>
    <div class="chat">
      <div class="agy-user-bubble-frame" style="justify-self:end"><div class="bubble me agy-user-bubble" style="background:var(--card);color:var(--foreground)">用 /swarm 把支付网关幂等改造拆给 4 个 worker</div></div>
      <div class="bubble" data-testid="agent-response">已启动 swarm：backend-api、test-runner、security-audit、db-migration。<pre>git worktree add ../wt-idempotency feat/webhook</pre></div>
      <div class="bubble" data-testid="agent-response"><button data-testid="worked-for-collapsible" style="display:inline-flex;align-items:center;background:none;color:inherit">Worked for 51s ›</button><div data-testid="changed-files-card" style="border:1px solid var(--border);margin-top:8px"><div data-testid="changed-files-card-header" style="display:flex;justify-content:space-between;padding:6px 10px"><span>1 file changed +120 -0</span><button data-testid="changed-files-card-review">Review</button></div></div></div>
      <div class="bubble" data-testid="agent-response">test-runner 正在等待你批准 <code>docker compose -f test.yml up -d</code>。</div>
    </div>
    <div data-testid="conversation-view" data-quotable-pane-cascade-id="00000000-0000-4000-8000-000000000001" class="mock-inline">
      <p style="margin:6px 10px"><a href="#swarm" title="Swarm" style="color:var(--primary)"><img alt="Swarm bee" width="16" height="16" style="vertical-align:-3px;background:gold" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"> Open the Swarm UI</a></p>
      <article data-testid="swarm-member-card" data-status="approval" style="display:flex;align-items:center;gap:8px;padding:6px 10px">
        <span data-testid="swarm-member-avatar" style="width:22px;height:22px;background:gold"><span>🐝</span></span>
        <span data-testid="swarm-member-heading" style="display:flex;gap:8px;flex:1"><b data-testid="swarm-member-name">Coordinator</b> · 示例任务</span>
      </article>
    </div>
    <div class="composer" style="display:block"><div class="surface-composer-card"><textarea style="width:100%" placeholder="Ask anything, @ to mention, / for commands"></textarea><div class="agy-composer-footer" style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 6px"><span>＋</span><button data-testid="model-selector-trigger" style="border:0;background:none">Gemini 4 Neon High</button><button data-testid="permissions-selector-trigger" style="border:0;background:none;color:var(--muted-foreground);display:flex;gap:4px;align-items:center"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="currentColor"/></svg>Auto</button><button class="mock-send bg-secondary">Send</button></div></div></div>
  </main>
  <section class="swarm pane" data-testid="swarm-members"><div style="font-weight:600">Swarm · OP-07</div>
    ${member('001', 'backend-api', 'Gemini 4 Neon', 'working', '编辑 src/webhooks/dedup-lock.ts')}
    ${member('002', 'test-runner', 'Gemini 4 Hydrogen', 'needs_you', '等待审批 docker compose …')}
    ${member('003', 'security-audit', 'Claude Opus 5.5', 'retired', '该成员已退出')}
    ${member('004', 'db-migration', 'Gemini 4 Hydrogen', 'done', '已交付 DDL 迁移与回滚脚本')}
    ${member('006', 'indexer', 'Stuck', 'issue', '疑似卡住')}
    ${member('007', 'router', 'Gemini 4 Neon', 'quota_paused', '额度暂停')}
    ${member('005', 'docs-writer', 'Gemini 4 Hydrogen', 'parked', '未加载')}
  </section>
</div>
<div role="dialog"><b>Run command?</b><div class="dim">Print a synthetic QA message</div>
  <input type="text" aria-label="Explain your choice" placeholder="Explain your choice" style="margin-top:8px;border:1px solid var(--border);padding:5px;background:var(--card);color:var(--foreground)">
  <div style="display:flex;gap:6px;margin-top:10px;justify-content:flex-end"><button>Deny</button><button class="mock-primary">Allow once</button></div></div>
<div style="position:fixed;right:12px;top:8px;display:flex;gap:6px;z-index:2147483600">
  <button onclick="document.documentElement.classList.toggle('light');document.documentElement.classList.toggle('dark')">切换宿主明暗</button>
  <button onclick="history.pushState({}, '', '#'+Math.random().toString(36).slice(2,6))">模拟切换页面</button>
</div>
<script>const options = new URLSearchParams(location.search);
if(options.has('light')) document.documentElement.className = 'light';
if(options.get('model')) document.querySelector('[data-testid=model-selector-trigger]').textContent = options.get('model');
if(options.get('perm')) document.querySelector('[data-testid=permissions-selector-trigger]').lastChild.textContent = options.get('perm');
if(options.has('narrow')) document.querySelector('.composer').style.width = '280px';
if(options.has('clean')) document.querySelector('[role=dialog]').hidden = true;
if(options.has('home')) { document.querySelector('.chat').style.display = 'none'; document.querySelector('[data-testid=home-greeting]').style.display = 'flex'; document.querySelector('.mock-inline').hidden = true; document.querySelector('[role=dialog]').hidden = true; }
if(options.has('ask')) {
  const prompt = document.querySelector('[role=dialog]');
  prompt.querySelector('b').textContent = 'Which scope should the agent use?';
  prompt.querySelector('.dim').textContent = 'Choose one option or add an explanation.';
  prompt.querySelector('button').textContent = 'This file';
  prompt.querySelector('.mock-primary').textContent = 'Entire project';
}
${FONT_RENDERER}
${addons}
${hud}
${runtime}
const config = ${JSON.stringify({ css: css + '\n' + icons, fonts, glyphs, selectors: mockSelectors, prefs: null, version: 'preview', enabled: true }).replace(/</g, '\\u003c')};
config.prefs = { mode: options.has('light') ? 'light' : 'dark', palette: options.get('palette') || 'acid' };
config.nonce = Date.now();
tauSkinMain(config);
const swarmTokens = ${JSON.stringify(SWARM_TOKENS)};
const theme = getComputedStyle(document.documentElement);
${SWARM_RENDERER}(${JSON.stringify(swarmStyle).replace(/</g, '\\u003c')}, {
  mode: options.has('light') ? 'light' : 'dark',
  tokens: Object.fromEntries(Object.entries(swarmTokens).map(([key,value]) => [key,theme.getPropertyValue(value).trim()])),
});
const days = Array.from({length: 126}, (_, i) => ({
  day: new Date(Date.now() - (125 - i) * 86400000).toISOString().slice(0, 10),
  input: i % 7 > 1 && i !== 125 ? 0 : (i % 5 + 1) * 120000,
  cache: i % 7 > 1 && i !== 125 ? 0 : (i % 9 + 1) * 240000,
  output: i % 7 > 1 && i !== 125 ? 0 : 60000,
}));
const id = '00000000-0000-4000-8000-000000000001';
document.querySelector('main').setAttribute('data-pane-id','preview');
if(options.has('pulse')){
 const pulse=document.createElement('span');pulse.dataset.agPulseBar='';pulse.textContent='Pulse · 33.6M';
 document.querySelector('.agy-composer-footer').insertBefore(pulse,document.querySelector('.mock-send'));
}
const H = 3600000, T = Date.now();
const series = (start, span, from, to, n) => Array.from({length: n}, (_, i) => [start + span * i / (n - 1), +(from + (to - from) * i / (n - 1) + (i % 3 ? 0.6 : -0.4)).toFixed(1)]);
const quotaMock = {groups: [{
  id: 'gemini', name: 'Gemini', fiveHour: {remaining: 74, resetAt: T + 1.7 * H, pace: {verdict: 'ok', atReset: 41, emptyAt: T + 6 * H, samples: series(T - 2.2 * H, 2.2 * H, 100, 74, 20)}},
  weekly: {remaining: 88, resetAt: T + 3.2 * 24 * H, pace: {verdict: 'ok', atReset: 62, samples: series(T - 3.8 * 24 * H, 3.8 * 24 * H, 100, 88, 30)}},
}, {
  id: '3p', name: 'Claude & GPT', fiveHour: {remaining: 18, resetAt: T + 2.4 * H, pace: {verdict: 'exhaust', emptyAt: T + 0.9 * H, atReset: 0, samples: series(T - 2.6 * H, 2.6 * H, 100, 18, 24)}},
  weekly: {remaining: 41, resetAt: T + 1.2 * 24 * H, pace: {verdict: 'tight', atReset: 9, samples: series(T - 5.8 * 24 * H, 5.8 * 24 * H, 100, 41, 30)}},
}]};
window.__tauSkin.updateUsage({available: true, quota: options.has('quota') ? quotaMock : null, quotaSource: options.has('quota') ? 'local' : null, today: days.at(-1), days, running: 1, waiting: 1,
  top: [{id, title:'示例会话', total: 3452000}], fiveHours: {input:90000,cache:110000,output:19000}, week:{input:1300000,cache:8000000,output:250000}, rates: {[id]:132}, contexts:{[id]:{tokens:options.has('quota')?487000:268000,capacity:512000}}, states:{[id]:options.has('quota')?'approval':'working'}, quotaConnection: options.has('quota') ? 'connected' : 'missing', todayCount: 46, alerts: [{id, kind: 'approval', seconds: 34}]});
if (options.has('toast')) {
  const other = '00000000-0000-4000-8000-000000000002', third = '00000000-0000-4000-8000-000000000003';
  const base = { available: true, quota: null, today: days.at(-1), days, running: 2, waiting: 1, top: [{id: other, title: '支付网关幂等改造', total: 2200000}, {id: third, title: '限流中间件重构', total: 1200000}],
    fiveHours: {}, week: {}, rates: {}, contexts: {}, todayCount: 46, quotaConnection: 'missing' };
  window.__tauSkin.updateUsage({ ...base, states: {[third]: 'working'}, alerts: [] });
  window.__tauSkin.updateUsage({ ...base, states: {[other]: 'approval'}, alerts: [{id: other, kind: 'approval', seconds: 25}] });
  window.__tauSkin.updateUsage({ ...base, states: {[other]: 'approval'}, alerts: [{id: other, kind: 'approval', seconds: 27}] });
}
if (options.has('focus')) document.querySelector('[aria-label="Explain your choice"]').focus();
if (options.has('open')) document.querySelector('#tau-usage-hud')?.shadowRoot.querySelector('.quota').click();
if (options.has('ctxopen')) document.querySelector('#tau-usage-hud')?.shadowRoot.querySelector('.ctx').click();
if (options.has('ledger')) { document.querySelector('#tau-usage-hud')?.shadowRoot.querySelector('.quota').click(); document.querySelector('#tau-usage-hud')?.shadowRoot.querySelector('[data-tab=ledger]').click(); }
</script></body></html>`;

await mkdir(join(here, 'out'), { recursive: true });
await writeFile(join(here, 'out', 'preview.html'), html);
console.log('wrote', join(here, 'out', 'preview.html'));
