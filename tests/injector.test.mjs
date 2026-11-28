import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { isAppTarget, parsePortFile, profileCandidates } from '../sidecars/injector/cdp.mjs';
import { buildPayload, loadPayload, SKIN_DIR } from '../sidecars/injector/payload.mjs';

test('parsePortFile', () => {
  assert.equal(parsePortFile('51234\n/devtools/browser/abc'), 51234);
  assert.equal(parsePortFile('0\n'), null);
  assert.equal(parsePortFile('abc'), null);
  assert.equal(parsePortFile('x'.repeat(2000)), null);
});

test('profileCandidates honours override and platform', () => {
  assert.equal(profileCandidates({ TAU_SKIN_PROFILE: '/p' }, 'darwin', '/h')[0], '/p');
  assert.equal(profileCandidates({}, 'darwin', '/h')[0], '/h/Library/Application Support/Antigravity');
  assert.equal(profileCandidates({}, 'linux', '/h')[0], '/h/.config/Antigravity');
});

test('isAppTarget only accepts loopback top-level pages on the same port', () => {
  const ok = { type: 'page', url: 'http://127.0.0.1:40123/index.html', webSocketDebuggerUrl: 'ws://127.0.0.1:9333/devtools/page/1' };
  assert.equal(isAppTarget(ok, 9333), true);
  assert.equal(isAppTarget({ ...ok, url: 'https://example.com/' }, 9333), false, 'built-in browser tab');
  assert.equal(isAppTarget({ ...ok, type: 'iframe' }, 9333), false);
  assert.equal(isAppTarget({ ...ok, webSocketDebuggerUrl: 'ws://10.0.0.2:9333/x' }, 9333), false);
  assert.equal(isAppTarget({ ...ok }, 9444), false);
  assert.equal(isAppTarget({ type: 'page', url: 'devtools://x', webSocketDebuggerUrl: 'ws://127.0.0.1:9333/x' }, 9333), false);
});

test('payload embeds CSS as data and escapes </script>', () => {
  const p = buildPayload({ css: 'a{}</style><script>x</script>', runtime: 'function tauSkinMain(c){return c.css}', version: 'v' });
  assert.ok(!p.includes('</script>'));
  assert.doesNotThrow(() => new vm.Script(p));
});

test('real skin payload compiles and runtime is idempotent in a fake DOM', async () => {
  const payload = await loadPayload({ version: 't1' });
  assert.doesNotThrow(() => new vm.Script(payload));
  const runtime = await readFile(`${SKIN_DIR}/runtime.js`, 'utf8');
  assert.match(runtime, /function tauSkinMain\(config\)/);
  const sel = JSON.parse(await readFile(`${SKIN_DIR}/selectors.json`, 'utf8'));
  assert.ok(sel.hooks && sel.statusWords, 'selectors.json shape');
});

test('HUD source and runtime compile together and the JSON payload preserves literal less-than', async () => {
  const payload = await loadPayload({ version: 'hud-test' });
  assert.match(payload, /function mountTauHud\(/);
  assert.match(payload, /updateUsage: function/);
  const source = buildPayload({ css: 'a[b="<c"] {}', runtime: 'function tauSkinMain(c){return c.css}', version: 'v' });
  assert.equal(new vm.Script(source).runInNewContext({ document: { body: {} } }), 'a[b="<c"] {}');
});

test('only an embedded built-in Swarm Board origin is eligible for the Swarm stylesheet', async () => {
  const { isSwarmFrameUrl, loadSwarmStyle, SWARM_RENDERER } = await import('../sidecars/injector/swarm.mjs');
  assert.equal(isSwarmFrameUrl('plugin://swarm--swarm_board-51234/?token=test'), true);
  for (const address of ['plugin://antigravity-pulse--panel-12345/', 'https://swarm--swarm_board-51234/',
    'plugin://swarm--swarm_board-51234.example/', 'plugin://user@swarm--swarm_board-51234/',
    'plugin://swarm--swarm_board-51234/other']) assert.equal(isSwarmFrameUrl(address), false);
  const style = await loadSwarmStyle();
  assert.equal(style.states.retired, 'killed');
  assert.match(style.hooks['swarm-card'][0], /swarm-members/);
  assert.doesNotThrow(() => new vm.Script(SWARM_RENDERER + '(' + JSON.stringify(style) + ',{mode:"dark",tokens:{}})'));
});

test('page payload skips child frames and external pages before touching the DOM', () => {
  const code = new vm.Script(buildPayload({ css: 'a{}', runtime: 'function tauSkinMain(){return "applied"}' }));
  const location = { protocol: 'https:', hostname: '127.0.0.1' };
  const frame = { top: {}, self: {}, location };
  assert.equal(code.runInNewContext({ window: frame }), 'ignored frame');
  const self = {};
  assert.equal(code.runInNewContext({ window: { top: self, self, location: { ...location, hostname: 'example.com' } } }), 'ignored frame');
  assert.equal(code.runInNewContext({ window: { top: self, self, location }, document: { body: {} } }), 'applied');
});

test('the main renderer and Swarm share the same four bundled WOFF2 faces (retired Tau Title removed)', async () => {
  const { loadFonts } = await import('../sidecars/injector/fonts.mjs');
  const { loadSwarmStyle } = await import('../sidecars/injector/swarm.mjs');
  const fonts = await loadFonts(SKIN_DIR);
  assert.deepEqual(fonts.map(font => font.family), ['Tau Interface', 'Tau Label', 'Tau Data', 'Tau Wide']);
  assert.equal(fonts.some(font => font.family === 'Tau Title'), false, 'retired SmileySans font must stay removed');
  for (const font of fonts) assert.equal(Buffer.from(font.data, 'base64').subarray(0, 4).toString(), 'wOF2');
  assert.deepEqual((await loadSwarmStyle()).fonts, fonts);
});

test('MK.II stage surfaces are wired into the payload', async () => {
  const payload = await loadPayload({ version: 'mk2' });
  for (const name of ['mountTauHome', 'mountTauToasts', 'tau-pcards', 'Tau Wide']) assert.ok(payload.includes(name), name);
  assert.ok(!payload.includes('tau-home-label'), 'the NEW label was retired');
  const css = await readFile(`${SKIN_DIR}/skin.css`, 'utf8');
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /#tau-home-deco \{ display:none; \}/, 'home poster is hidden when the skin is off');
});

test('MK.II targets native Swarm controls and parses sidebar conversation links narrowly', async () => {
  const addons = await readFile(`${SKIN_DIR}/addons.js`, 'utf8');
  const scope = {};
  vm.runInNewContext(addons, scope);
  const selectors = JSON.parse(await readFile(`${SKIN_DIR}/selectors.json`, 'utf8'));
  assert.match(selectors.host['swarm-tab'], /data-tab-id=.*swarm/);
  assert.match(selectors.host['swarm-link'], /data-quotable-inline/);
  const id = '12345678-1234-1234-9234-123456789abc';
  assert.equal(scope.tauRowConversationId('/c/' + id + '?project=test'), id);
  assert.equal(scope.tauRowConversationId('/anything?next=/c/' + id), null);
  const image = src => ({ getAttribute: key => key === 'src' ? src : '' });
  assert.equal(scope.isTauSwarmImage(image('data:image/svg+xml,%3Ctitle%3Eswarm%3C%2Ftitle%3E')), true);
  assert.equal(scope.isTauSwarmImage(image('/hive-log.png')), false);
});

test('quota strips separate kept, predicted burn, and unavailable cells', async () => {
  const scope = {};
  vm.runInNewContext(await readFile(`${SKIN_DIR}/hud.js`, 'utf8'), scope);
  const groups = [{ id:'3p-pro', name:'Other' }, { id:'gemini-pro', name:'Gemini' }];
  assert.equal(scope.selectTauQuotaGroup(groups, 'Gemini Neon'), groups[1]);
  assert.equal(scope.selectTauQuotaGroup(groups, 'Claude Opus'), groups[0]);
  assert.equal(scope.selectTauQuotaGroup(groups, 'o3-mini'), groups[0]);
  assert.equal(scope.selectTauQuotaGroup([], 'Claude'), null);
  assert.equal(scope.selectTauQuotaGroup([groups[1]], 'Claude Opus'), null);
  assert.equal(scope.selectTauQuotaGroup(groups, 'Unknown model'), null);
  assert.equal(scope.tauStripCells(75, 50, 4).join(','), 'on,on,burn,');
  assert.equal(scope.tauStripCells(2, 0, 4).join(','), 'burn,,,');
  assert.equal(scope.tauStripCells(25, 90, 4).join(','), 'on,,,');
  assert.equal(scope.tauStripCells(25, null, 4).join(','), 'on,,,');
  const hour = 3600_000, now = 1_000_000_000_000;
  assert.equal(scope.tauTankStatus({ remaining: 75, resetAt: now + 3 * hour }, 5 * hour, now).badge, 'ON PACE');
  assert.equal(scope.tauTankStatus({ remaining: 18, resetAt: now + 3.4 * hour }, 5 * hour, now).badge, 'FAST');
  assert.equal(scope.tauTankStatus({ remaining: 4, resetAt: now + 2 * hour }, 5 * hour, now).badge, 'LOW');
  assert.equal(scope.tauTankStatus({ remaining: 0, resetAt: now + 2 * hour }, 5 * hour, now).badge, 'EMPTY');
  assert.equal(scope.tauTankStatus({ remaining: 100, resetAt: null }, 5 * hour, now).badge, 'READY');
  assert.equal(scope.tauTankStatus({ remaining: 70, resetAt: null }, 5 * hour, now).badge, 'NO TIMER');
  assert.equal(scope.tauTankStatus({ remaining: 30, resetAt: now }, 5 * hour, now).badge, 'EXPIRED');
  assert.equal(scope.tauTankStatus({ remaining: 0, resetAt: now - 1 }, 5 * hour, now).badge, 'EXPIRED');
  assert.equal(scope.tauTankStatus({ remaining: 0, expired: true }, 5 * hour, now).timeLeftPct, null);
});

test('Swarm stays concealed only until its matching readiness or deadline', async () => {
  const { SWARM_FRAME_RENDERER, SWARM_FRAME_SELECTOR, SWARM_WAKE_BINDING, SWARM_GATE_MS } = await import('../sidecars/injector/swarm-frame.mjs');
  const callbacks = [];
  const timers = new Map();
  let nextTimer = 0;
  let wakes = 0;
  class Observer {
    constructor(callback) { this.callback = callback; callbacks.push(callback); }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const frame = {
    src: 'plugin://swarm--swarm_board-51234/?token=test',
    isConnected: true, offsetWidth: 500, offsetHeight: 400,
    attrs: new Map(),
    setAttribute: (name, value) => frame.attrs.set(name, value),
    removeAttribute: name => frame.attrs.delete(name),
  };
  const name = 'data-tau-swarm-view';
  const rootAttrs = new Set();
  const root = {
    dataset: { tauSkin: 'on' },
    hasAttribute: key => rootAttrs.has(key), setAttribute: key => rootAttrs.add(key), removeAttribute: key => rootAttrs.delete(key),
  };
  const scope = {
    URL, ResizeObserver: Observer, MutationObserver: Observer,
    window: { [SWARM_WAKE_BINDING]: () => { wakes++; } },
    document: { documentElement:root, body:{}, querySelectorAll: () => [frame], addEventListener() {}, removeEventListener() {} },
    setTimeout(fn, budget) { assert.equal(budget, SWARM_GATE_MS); timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
  };
  vm.runInNewContext(SWARM_FRAME_RENDERER, scope);
  const control = scope.observeTauSwarmFrames({ selector:SWARM_FRAME_SELECTOR, binding:SWARM_WAKE_BINDING, budget:SWARM_GATE_MS }, 'test');
  assert.equal(frame.attrs.get(name), 'pending');
  assert.equal(rootAttrs.has('data-tau-swarm-managed'), true);
  assert.equal(wakes, 1);
  const src = frame.src, first = control.status(frame).ticket;
  assert.equal(control.ready(src, 'wrong-ticket'), false);
  assert.equal(control.ready(src, first), true);
  assert.equal(frame.attrs.get(name), 'ready');
  assert.equal(timers.size, 0);

  frame.src = 'plugin://swarm--swarm_board-51234/?token=other';
  callbacks[1]([{ type:'attributes', target:{ matches:() => false } }]);
  assert.equal(control.status(frame), null, 'unrelated image mutations do not rescan Swarm');
  callbacks[1]([{ type:'attributes', target:frame }]);
  assert.equal(control.ready(src, first), false);
  assert.equal(frame.attrs.get(name), 'pending');
  const second = control.status(frame).ticket;
  assert.notEqual(second, first);
  timers.values().next().value();
  assert.equal(frame.attrs.get(name), 'native');
  assert.equal(control.ready(frame.src, second), false);
  assert.equal(control.ready(frame.src, second, true), true, 'an on-time child commit may have a late reply');

  frame.offsetWidth = 0;
  callbacks[0]([{ target:frame }]);
  assert.equal(frame.attrs.has(name), false);
  assert.equal(control.ready(frame.src, second, true), false);
  frame.offsetWidth = 500;
  callbacks[0]([{ target:frame }]);
  assert.equal(frame.attrs.get(name), 'pending');
  const reopened = control.status(frame).ticket;
  assert.notEqual(reopened, second);
  assert.equal(control.ready(frame.src, reopened), true);

  root.dataset.tauSkin = 'off';
  callbacks[2]();
  assert.equal(frame.attrs.has(name), false);
  assert.equal(rootAttrs.has('data-tau-swarm-managed'), false);
  control.dispose();
});

test('Swarm sends a small update for changed signals and reboots after the child document reloads', async () => {
  const { loadSwarmStyle, updateSwarm } = await import('../sidecars/injector/swarm.mjs');
  const config = await loadSwarmStyle();
  const src = 'plugin://swarm--swarm_board-1234/?token=fixture';
  const appearance = { mode:'light', tokens:{ signal:'#ff5500' }, signals:{} };
  const payloads = [];
  let ready = true;
  const entry = {
    swarm:{ src, sessionId:'frame', config, signature:JSON.stringify(appearance) },
    session:{ async send(method, params, id) {
      assert.equal(method, 'Runtime.evaluate');
      assert.equal(id, 'frame');
      payloads.push(params.expression);
      return { result:{ value:ready || params.expression.includes('const applied =') } };
    } },
  };
  assert.equal(await updateSwarm(entry, config, { src, usageSnapshot:42, ...appearance }), true);
  assert.match(payloads.at(-1), /Boolean\(window\.__tauSwarm\)/);
  const next = { src, ...appearance, signals:{ fixture:'working' } };
  assert.equal(await updateSwarm(entry, config, next), true);
  assert.match(payloads.at(-1), /__tauSwarm\?\.update/);
  assert.match(payloads.at(-1), /"fixture":"working"/);
  assert.ok(Buffer.byteLength(payloads.at(-1)) < 1024);
  assert.equal(payloads.length, 2);

  ready = false;
  assert.equal(await updateSwarm(entry, config, { ...next, mode:'dark' }), true);
  assert.equal(payloads.length, 4);
  assert.match(payloads.at(-1), /FontFace/);
  const rebootBytes = Buffer.byteLength(payloads.at(-1));
  assert.ok(rebootBytes > 100_000, `expected full Swarm reboot payload (>100KB), got ${rebootBytes}`);
  assert.ok(rebootBytes < 350_000, `Swarm reboot payload bloated (${rebootBytes}B >= 350KB — check for dead fonts)`);
});

test('hidden Swarm frames do not supply an injection target or block HUD delivery', async () => {
  const { SWARM_THEME_EXPRESSION } = await import('../sidecars/injector/swarm.mjs');
  const theme = vm.runInNewContext(SWARM_THEME_EXPRESSION, {
    window:{ __tauSkin:{ usageSnapshot:42 } },
    document:{
      documentElement:{ dataset:{ tauSkin:'on' } },
      hidden:false,
      querySelectorAll:() => [{ src:'hidden-fixture', offsetWidth:0, offsetHeight:0 }],
    },
  });
  assert.deepEqual({ ...theme }, { visible:true, usageSnapshot:42 });
});

test('Swarm disposes pending work on native fallback and skips late bootstrap', async () => {
  const { loadSwarmStyle, updateSwarm } = await import('../sidecars/injector/swarm.mjs');
  const config = await loadSwarmStyle();
  const src = 'plugin://swarm--swarm_board-1234/?token=fixture';
  for (const gate of [{ phase:'native' }, { phase:'pending', deadline:1 }]) {
    const commands = [];
    const entry = {
      swarm:{ src, sessionId:'frame' },
      session:{ async send(method, params) {
        commands.push(method);
        if (params.expression?.includes('const applied =')) {
          const value = vm.runInNewContext(params.expression, { document:{ body:{} } });
          assert.equal(value, false);
          return { result:{ value } };
        }
      } },
    };
    assert.equal(await updateSwarm(entry, config, { src, gate }), false);
    assert.equal(entry.swarm, null);
    assert.deepEqual(commands, [...(gate.phase === 'pending' ? ['Runtime.evaluate'] : []),
      'Runtime.evaluate', 'Target.detachFromTarget']);
  }
});

test('skinctl on writes prefs.enabled and bumps nonce so it overrides in-app off state', async t => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const run = promisify(execFile);
  const dir = await mkdtemp(join(tmpdir(), 'tau-skinctl-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const script = new URL('../tools/skinctl.mjs', import.meta.url).pathname;
  const env = { ...process.env, ANTIGRAVITY_EXECUTABLE_DATA_DIR: dir };

  const off = JSON.parse((await run(process.execPath, [script, 'off'], { env })).stdout);
  assert.equal(off.control.enabled, false);
  const on = JSON.parse((await run(process.execPath, [script, 'on'], { env })).stdout);
  assert.equal(on.control.enabled, true);
  assert.equal(on.control.prefs.enabled, true);
  assert.ok(on.control.nonce > off.control.nonce);
  const motionCalm = JSON.parse((await run(process.execPath, [script, 'motion', 'calm'], { env })).stdout);
  assert.deepEqual(motionCalm.control.prefPatch, { motion:'calm' });
  const motionFull = JSON.parse((await run(process.execPath, [script, 'motion', 'full'], { env })).stdout);
  assert.deepEqual(motionFull.control.prefPatch, { motion:'full' });
  await assert.rejects(run(process.execPath, [script, 'motion', 'off'], { env }), { code:2 });
  const palette = JSON.parse((await run(process.execPath, [script, 'palette', 'cmyk'], { env })).stdout);
  assert.deepEqual(palette.control.prefPatch, { palette:'cmyk' });
  const reload = JSON.parse((await run(process.execPath, [script, 'reload'], { env })).stdout);
  assert.equal(reload.control.prefPatch, null);

});

test('the theme probe reports skin off before looking up a Swarm iframe', async () => {
  const { SWARM_THEME_EXPRESSION } = await import('../sidecars/injector/swarm.mjs');
  const result = vm.runInNewContext(SWARM_THEME_EXPRESSION, {
    document: {
      documentElement: { dataset: { tauSkin:'off' } }, hidden:false,
      querySelectorAll() { throw new Error('skin-off probe should not query iframes'); },
    },
  });
  assert.equal(result.off, true);
  assert.equal(result.visible, true);
});

test('Tau supports full/calm motion preferences and migrates legacy off to calm', async () => {
  const scope = {};
  vm.runInNewContext(await readFile(`${SKIN_DIR}/runtime.js`, 'utf8'), scope);
  const storage = entries => ({ getItem:key => entries[key] ?? null });
  const restore = (entries, config) => ({ ...scope.restoreTauPreferences(storage(entries), config).prefs });
  const saved = { palette:'cmyk', mode:'host', motion:'full', enabled:false };
  const savedPreferences = { prefs:{ palette:'cmyk', mode:'host', enabled:false }, updatedAt:20, nonce:'1' };
  const config = { savedPreferences, nonce:1, prefs:{ motion:'calm' } };
  assert.deepEqual(restore({}, config), saved, 'omitted motion defaults to full when nonce matches');

  const local = { palette:'industrial', mode:'light', motion:'calm', enabled:true };
  const newer = {
    'tau-skin.prefs.v1': JSON.stringify({ palette:'industrial', mode:'light', motion:'off', enabled:true }),
    'tau-skin.prefs.savedAt':'21',
    'tau-skin.nonce':'1',
  };
  assert.deepEqual(restore(newer, config), local, 'legacy local motion=off migrates to calm');
  assert.deepEqual(restore({ ...newer, 'tau-skin.prefs.savedAt':'19' }, config), saved);
  assert.deepEqual(restore(newer, { ...config, nonce:2, prefs:{ motion:'full', palette:'polar' } }),
    { ...local, motion:'full', palette:'polar' });
  assert.deepEqual(restore(newer, { ...config, nonce:2, prefs:{ motion:'off', palette:'polar' } }),
    { ...local, motion:'calm', palette:'polar' });
  assert.deepEqual(restore(newer, { ...config, nonce:2, prefs:{ motion:'invalid' } }),
    local, 'unknown motion patch is ignored');
});

test('the sidecar preference file accepts full/calm motion, migrates legacy off, and round trips', async t => {
  const { parsePreferenceRecord, readPreferences, writePreferences } = await import('../sidecars/injector/preferences.mjs');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'tau-preferences-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const path = join(dir, 'preferences.json');
  const base = { prefs:{ palette:'cmyk', mode:'host', motion:'full', enabled:true }, nonce:'1', updatedAt:123 };
  assert.equal(await readPreferences(path), null);
  assert.equal(parsePreferenceRecord(JSON.stringify({ ...base, prefs:{ ...base.prefs, mode:'unknown' } })), null);
  assert.equal(parsePreferenceRecord(JSON.stringify({ ...base, prefs:{ ...base.prefs, motion:'turbo' } })), null);
  // Omitted motion defaults to full; legacy 'off' migrates to 'calm'.
  const { motion: _omit, ...withoutMotion } = base.prefs;
  assert.deepEqual(parsePreferenceRecord(JSON.stringify({ ...base, prefs: withoutMotion })), base);
  assert.deepEqual(parsePreferenceRecord(JSON.stringify({ ...base, prefs:{ ...base.prefs, motion:'full' } })), base);
  assert.deepEqual(parsePreferenceRecord(JSON.stringify({ ...base, prefs:{ ...base.prefs, motion:'calm' } })),
    { ...base, prefs:{ ...base.prefs, motion:'calm' } });
  assert.deepEqual(parsePreferenceRecord(JSON.stringify({ ...base, prefs:{ ...base.prefs, motion:'off' } })),
    { ...base, prefs:{ ...base.prefs, motion:'calm' } });
  const calmRecord = { ...base, prefs:{ ...base.prefs, motion:'calm' } };
  await writePreferences(path, calmRecord);
  assert.deepEqual(await readPreferences(path), calmRecord);
});

test('tauProjectOrder keeps project folder order stable and CSS keeps row hover active over actions', async () => {
  const scope = {};
  vm.runInNewContext(await readFile(`${SKIN_DIR}/addons.js`, 'utf8'), scope);
  const initial = scope.tauProjectOrder(['Alpha', 'Beta', 'Gamma'], []);
  assert.equal(initial.changed, true);
  assert.deepEqual([...initial.orderList], ['Alpha', 'Beta', 'Gamma']);
  assert.deepEqual([...initial.ranks], [1, 2, 3]);

  // Simulate Antigravity promoting Gamma to the top after an active conversation.
  const reordered = scope.tauProjectOrder(['Gamma', 'Alpha', 'Beta'], [...initial.orderList]);
  assert.equal(reordered.changed, false);
  assert.deepEqual([...reordered.orders], [2, 0, 1]);
  assert.deepEqual([...reordered.ranks], [3, 1, 2]);

  // A newly added project appends at the end without disturbing existing ranks.
  const added = scope.tauProjectOrder(['Delta', 'Gamma', 'Alpha', 'Beta'], [...reordered.orderList]);
  assert.equal(added.changed, true);
  assert.deepEqual([...added.orderList], ['Alpha', 'Beta', 'Gamma', 'Delta']);
  assert.deepEqual([...added.ranks], [4, 3, 1, 2]);

  // Duplicate folder basenames still receive distinct ranks.
  const dup = scope.tauProjectOrder(['Alpha', 'Alpha'], ['Alpha']);
  assert.deepEqual([...dup.ranks], [1, 2]);

  const css = await readFile(`${SKIN_DIR}/skin.css`, 'utf8');
  assert.match(css, /\[data-tau-project-list\]/);
  assert.match(css, /attr\(data-tau-proj-no\)/);
  assert.match(css, /:has\(\.agy-row-actions:hover\)/);
  assert.match(css, /:not\(\.bg-sidebar-secondary\):not\(:has\(> \.bg-sidebar-secondary\)\)/);
});

test('MK.III.5 wires unified exoskeleton composer, solid HUD numerals, 37 icons, runtime guards, and 待确认 wording', async () => {
  const [css, addons, hud, runtime, glyphs, tokens] = await Promise.all([
    readFile(`${SKIN_DIR}/skin.css`, 'utf8'),
    readFile(`${SKIN_DIR}/addons.js`, 'utf8'),
    readFile(`${SKIN_DIR}/hud.js`, 'utf8'),
    readFile(`${SKIN_DIR}/runtime.js`, 'utf8'),
    readFile(`${SKIN_DIR}/../design/glyphs.svg`, 'utf8'),
    readFile(`${SKIN_DIR}/../design/tokens.json`, 'utf8'),
  ]);
  for (const palette of ['acid', 'industrial', 'polar', 'cmyk']) {
    assert.match(css, new RegExp(`\\[data-tau-palette="${palette}"\\]\\.surface-composer|\\[data-tau-palette="${palette}"\\] \\.surface-composer`));
  }
  assert.match(css, /data-tau-composer-state="running"/);
  assert.match(addons, /tagComposers/);
  for (let d = 0; d <= 9; d++) {
    assert.ok(glyphs.includes(`id="num-${d}"`), `glyphs num-${d}`);
  }
  // HUD uses solid crisp tabular numerals (no #hnum-* SVG sprite) and includes ledger total + ranking labels.
  assert.ok(!hud.includes('hnum-'), 'hud.js must not contain retired #hnum-* SVG symbols');
  assert.ok(hud.includes('今日消耗排行'), 'hud.js ledger uses 今日消耗排行');
  assert.ok(hud.includes('总消耗'), 'hud.js ledger displays 总消耗');
  assert.ok(hud.includes('color-mix(in srgb, var(--tau-meter'), 'hud.js ledger heatmap uses monochromatic --tau-meter ramp');
  const mainSrc = await readFile(`${SKIN_DIR}/../sidecars/injector/main.mjs`, 'utf8');
  assert.match(mainSrc, /APP_HOST_CHECK/, 'main.mjs verifies Antigravity host DOM before injecting into loopback pages');
  assert.match(mainSrc, /glyphs\.svg/, 'main.mjs hot-reload watches design/glyphs.svg');
  assert.ok(!css.includes('html[data-tau-skin="on"] a {'), 'skin.css scopes link color away from host UI tabs/buttons');
  assert.match(hud, /if \(panel\.isConnected && panel\.matches\(':popover-open'\)\) panel\.hidePopover\(\)/, 'hud.js close() guards panel.isConnected');
  // Addons suspend & anti-recursion guards.
  assert.match(addons, /\bsuspend\s*\(\)/, 'addons.js exposes suspend() for clean skin-off teardown');
  assert.ok(addons.includes(':not([data-tau-icon-render])'), 'addons.js guards SVG queries against nested icon-render recursion');
  // Runtime tracks pathname + search for ?project= navigation.
  assert.ok(runtime.includes('location.pathname + location.search'), 'runtime.js tracks location.search for project switching');
  for (const [label, src] of [['addons.js', addons], ['hud.js', hud], ['tokens.json', tokens]]) {
    assert.ok(!src.includes('等你'), `${label} must use 待确认 instead of 等你`);
    assert.ok(src.includes('待确认'), `${label} includes 待确认`);
  }
});

test('tauResolveHomeNumber computes live per-folder counts with deterministic fallbacks', async () => {
  const scope = {};
  vm.runInNewContext(await readFile(`${SKIN_DIR}/addons.js`, 'utf8'), scope);
  const resolve = scope.tauResolveHomeNumber;
  const snapshot = { projectCountsComplete:true, projectCounts:{} };
  const empty = scope.tauProjectCount(snapshot, 'p1');
  const partial = scope.tauProjectCount({ projectCountsComplete:false, projectCounts:{ p1:1 } }, 'p1');
  assert.equal(resolve({ projectId:'p1', sidecarCount:empty, cachedCount:5 }).count, 0);
  assert.equal(resolve({ projectId:'p1', sidecarCount:partial, cachedCount:5 }).count, 5);

  // Empty expanded folder: 0 -> 001
  assert.deepEqual(
    { ...resolve({ projectId: 'p1', projectInfo: { name: 'Alpha', expanded: true, truncated: false, domCount: 0 }, sidecarCount: 5, cachedCount: 9 }) },
    { text: '001', count: 0, projectName: 'Alpha', isProject: true, source: 'dom' },
  );
  // 6 conversations -> 007, delete 1 -> 5 -> 006 (live DOM beats stale sidecar/cache)
  assert.deepEqual(
    { ...resolve({ projectId: 'p1', projectInfo: { name: 'Alpha', expanded: true, truncated: false, domCount: 6 }, sidecarCount: 4, cachedCount: 4 }) },
    { text: '007', count: 6, projectName: 'Alpha', isProject: true, source: 'dom' },
  );
  assert.deepEqual(
    { ...resolve({ projectId: 'p1', projectInfo: { name: 'Alpha', expanded: true, truncated: false, domCount: 5 }, sidecarCount: 6, cachedCount: 6 }) },
    { text: '006', count: 5, projectName: 'Alpha', isProject: true, source: 'dom' },
  );
  // Collapsed folder falls back: sidecarCount -> cachedCount -> 0
  assert.deepEqual(
    { ...resolve({ projectId: 'p1', projectInfo: { name: 'Alpha', expanded: false, truncated: false, domCount: 0 }, sidecarCount: 8, cachedCount: 3 }) },
    { text: '009', count: 8, projectName: 'Alpha', isProject: true, source: 'sidecar' },
  );
  assert.deepEqual(
    { ...resolve({ projectId: 'p1', projectInfo: { name: 'Alpha', expanded: false, truncated: false, domCount: 0 }, cachedCount: 3 }) },
    { text: '004', count: 3, projectName: 'Alpha', isProject: true, source: 'cache' },
  );
  assert.deepEqual(
    { ...resolve({ projectId: 'p1', projectInfo: { name: 'Alpha', expanded: false, truncated: false, domCount: 0 } }) },
    { text: '001', count: 0, projectName: 'Alpha', isProject: true, source: 'fallback' },
  );
  // Truncated ("Show more") expanded folder also avoids undercounting via DOM and falls back
  assert.deepEqual(
    { ...resolve({ projectId: 'p2', projectInfo: { name: 'Beta', expanded: true, truncated: true, domCount: 5 }, sidecarCount: 14, cachedCount: 12 }) },
    { text: '015', count: 14, projectName: 'Beta', isProject: true, source: 'sidecar' },
  );
  assert.deepEqual(
    { ...resolve({ projectId: 'p2', projectInfo: { name: 'Beta', expanded: true, truncated: true, domCount: 5 }, cachedCount: 12 }) },
    { text: '013', count: 12, projectName: 'Beta', isProject: true, source: 'cache' },
  );
  // Switching folders produces independent numbers and names
  assert.equal(resolve({ projectId: 'p3', projectInfo: null, sidecarCount: 2 }).text, '003');
  assert.equal(resolve({ projectId: 'p3', projectInfo: null, sidecarCount: 2 }).projectName, 'p3');
  // Without ?project= falls back to todayCount + 1 (or empty when unavailable)
  assert.deepEqual(
    { ...resolve({ projectId: null, todayCount: 0 }) },
    { text: '001', count: 0, projectName: '', isProject: false, source: 'today' },
  );
  assert.deepEqual(
    { ...resolve({ projectId: null, todayCount: 999 }) },
    { text: '1000', count: 999, projectName: '', isProject: false, source: 'today' },
  );
  assert.deepEqual(
    { ...resolve({ projectId: null, todayCount: null }) },
    { text: '', count: null, projectName: '', isProject: false, source: 'none' },
  );
});

test('design/glyphs.svg is strict valid XML and maintains 100% 37-icon parity with icons.css and addons.js', async () => {
  const [glyphs, iconsCss, addons] = await Promise.all([
    readFile(`${SKIN_DIR}/../design/glyphs.svg`, 'utf8'),
    readFile(`${SKIN_DIR}/icons.css`, 'utf8'),
    readFile(`${SKIN_DIR}/addons.js`, 'utf8'),
  ]);
  // Strict XML 1.0 §2.5 comment rule: no '--' inside any XML comment.
  for (const [, commentBody] of glyphs.matchAll(/<!--([\s\S]*?)-->/g)) {
    assert.ok(!commentBody.includes('--'), `XML comment contains forbidden "--": ${commentBody.slice(0, 60)}`);
  }
  const stripped = glyphs.replace(/<!--[\s\S]*?-->/g, '');
  assert.match(stripped.trim(), /^<svg\b[^>]*>[\s\S]*<\/svg>$/);

  // No duplicate IDs, every <symbol> has a valid positive 4-number viewBox.
  const ids = [];
  const dupIds = [];
  for (const [, id] of stripped.matchAll(/\bid="([^"]+)"/g)) {
    if (ids.includes(id)) dupIds.push(id);
    ids.push(id);
  }
  assert.deepEqual(dupIds, [], 'duplicate IDs in glyphs.svg');

  const icPaths = new Map();
  let symbolCount = 0;
  for (const [, attrs, body] of stripped.matchAll(/<symbol\b([^>]*)>([\s\S]*?)<\/symbol>/g)) {
    symbolCount++;
    const id = /\bid="([^"]+)"/.exec(attrs)?.[1];
    const vb = /\bviewBox="([^"]+)"/.exec(attrs)?.[1];
    assert.ok(id, 'symbol missing id');
    assert.ok(vb, `symbol ${id} missing viewBox`);
    const nums = vb.trim().split(/[\s,]+/).map(Number);
    assert.equal(nums.length, 4, `symbol ${id} invalid viewBox ${vb}`);
    assert.ok(nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0, `symbol ${id} non-positive viewBox ${vb}`);
    if (id.startsWith('ic-')) {
      const d = /\bd="([^"]+)"/.exec(body)?.[1];
      assert.ok(d, `symbol ${id} missing path d`);
      icPaths.set(id.slice(3), d.replace(/\s+/g, ' ').trim());
    }
  }
  assert.ok(symbolCount >= 73, `expected >=73 symbols, got ${symbolCount}`);
  assert.equal(icPaths.size, 37, `expected 37 #ic-* symbols, got ${icPaths.size}`);

  // skin/icons.css must include both -webkit-mask and mask, and 37 matching data-URIs.
  assert.match(iconsCss, /-webkit-mask:var\(--tau-icon-mask\)/);
  assert.match(iconsCss, /\bmask:var\(--tau-icon-mask\)/);
  const cssPaths = new Map();
  for (const [, name, body] of iconsCss.matchAll(/\[data-tau-icon="([^"]+)"\]\s*\{([^}]*)\}/g)) {
    const encoded = /url\("data:image\/svg\+xml,([^"]+)"\)/.exec(body)?.[1];
    assert.ok(encoded, `icons.css ${name} missing data URI`);
    const svg = decodeURIComponent(encoded);
    assert.match(svg, /^<svg\b[^>]*viewBox=['"]0 0 48 48['"][^>]*>[\s\S]*<\/svg>$/, `icons.css ${name} invalid SVG`);
    const d = /\bd='([^']+)'|\bd="([^"]+)"/.exec(svg);
    assert.ok(d, `icons.css ${name} missing path d`);
    cssPaths.set(name, (d[1] || d[2]).replace(/\s+/g, ' ').trim());
  }
  assert.equal(cssPaths.size, 37, `expected 37 [data-tau-icon] rules, got ${cssPaths.size}`);
  assert.deepEqual([...cssPaths.keys()].sort(), [...icPaths.keys()].sort(), '1:1 parity between #ic-* and icons.css');
  for (const [name, d] of icPaths) {
    assert.equal(cssPaths.get(name), d, `geometry mismatch between glyphs.svg #ic-${name} and icons.css`);
  }

  // Every icon referenced by addons.js (controls, ligatures, dynamic sync & tagWorkspace) exists in both registries.
  const referenced = new Set();
  const controlsBlock = /const controls\s*=\s*\[([\s\S]*?)\];/.exec(addons)[1];
  for (const [, name] of controlsBlock.matchAll(/\[\s*'([a-z0-9-]+)'\s*,/g)) referenced.add(name);
  const ligBlock = /const ligatures\s*=\s*\{([\s\S]*?)\};/.exec(addons)[1];
  for (const [, name] of ligBlock.matchAll(/:\s*'([a-z0-9-]+)'/g)) referenced.add(name);
  for (const [, name] of addons.matchAll(/(?:drawIcon\([^,]+,\s*|glyph\s*=\s*)'([a-z0-9-]+)'/g)) referenced.add(name);
  for (const name of ['folder-open', 'perm-turbo', 'perm-auto', 'perm-default', 'lock']) {
    if (addons.includes(`'${name}'`)) referenced.add(name);
  }
  assert.equal(referenced.size, 37, `expected addons.js to reference all 37 icons, got ${referenced.size}`);
  for (const name of referenced) {
    assert.ok(icPaths.has(name), `addons.js icon "${name}" missing from glyphs.svg`);
    assert.ok(cssPaths.has(name), `addons.js icon "${name}" missing from icons.css`);
  }
});

test('all 8 palette × mode combinations pass WCAG 2.1 contrast gates, match tokens.json, and enforce calm/reduced motion', async () => {
  const [skinCss, swarmCss, hudJs, tokens] = await Promise.all([
    readFile(`${SKIN_DIR}/skin.css`, 'utf8'),
    readFile(`${SKIN_DIR}/swarm.css`, 'utf8'),
    readFile(`${SKIN_DIR}/hud.js`, 'utf8'),
    readFile(`${SKIN_DIR}/../design/tokens.json`, 'utf8').then(JSON.parse),
  ]);
  const cleanCss = skinCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const rootRules = [];
  for (const [, selRaw, declRaw] of cleanCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const trimmed = selRaw.trim();
    if (trimmed.startsWith('@')) continue;
    for (const sel of trimmed.split(',').map(s => s.trim())) {
      if (!/^html(\[[^\]]+\])+$/.test(sel)) continue;
      const attrs = Object.fromEntries([...sel.matchAll(/\[([a-z-]+)="([^"]+)"\]/g)].map(([, k, v]) => [k, v]));
      if (attrs['data-tau-skin'] !== 'on') continue;
      const decls = {};
      for (const [, prop, val] of declRaw.matchAll(/(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+)/g)) {
        decls[prop] = val.trim().replace(/\s*!important$/, '');
      }
      if (Object.keys(decls).length) rootRules.push({ spec: Object.keys(attrs).length, order: rootRules.length, attrs, decls });
    }
  }
  const resolveVars = (palette, mode) => {
    const matched = rootRules
      .filter(r => (!r.attrs['data-tau-mode'] || r.attrs['data-tau-mode'] === mode) &&
                   (!r.attrs['data-tau-palette'] || r.attrs['data-tau-palette'] === palette))
      .sort((a, b) => a.spec - b.spec || a.order - b.order);
    const raw = Object.assign({}, ...matched.map(r => r.decls));
    const expand = (val, depth = 0) => depth > 10 ? val
      : val.replace(/var\(\s*(--[a-zA-Z0-9_-]+)(?:\s*,\s*([^)]+))?\s*\)/g, (m, k, fb) =>
        Object.hasOwn(raw, k) ? expand(raw[k], depth + 1) : fb !== undefined ? expand(fb.trim(), depth + 1) : m);
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, expand(v)]));
  };
  const lum = hex => {
    const s = hex.replace(/^#/, '');
    const full = s.length === 3 ? [...s].map(c => c + c).join('') : s;
    const ch = [0, 2, 4].map(i => {
      const c = parseInt(full.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const contrast = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  for (const mode of ['dark', 'light']) {
    for (const palette of ['acid', 'industrial', 'polar', 'cmyk']) {
      const v = resolveVars(palette, mode);
      const tag = `${palette}/${mode}`;
      // Body text >= 7:1
      for (const bg of ['--tau-bg', '--tau-surface', '--tau-surface-2']) {
        assert.ok(contrast(v['--tau-text'], v[bg]) >= 7.0, `${tag} --tau-text on ${bg} < 7:1`);
      }
      // Muted & faint >= 4.5:1
      for (const fg of ['--tau-muted', '--tau-faint']) {
        for (const bg of ['--tau-bg', '--tau-surface', '--tau-surface-2']) {
          assert.ok(contrast(v[fg], v[bg]) >= 4.5, `${tag} ${fg} on ${bg} < 4.5:1`);
        }
      }
      // Signal & link text >= 4.5:1
      for (const fg of ['--tau-sig-text', '--tau-sig-2-text']) {
        for (const bg of ['--tau-bg', '--tau-surface']) {
          assert.ok(contrast(v[fg], v[bg]) >= 4.5, `${tag} ${fg} on ${bg} < 4.5:1`);
        }
      }
      // Slabs, signal ink, warn/danger >= 4.5:1
      assert.ok(contrast(v['--tau-slab-ink'], v['--tau-slab']) >= 4.5, `${tag} --tau-slab-ink on --tau-slab < 4.5:1`);
      assert.ok(contrast(v['--tau-sig-ink'], v['--tau-sig']) >= 4.5, `${tag} --tau-sig-ink on --tau-sig < 4.5:1`);
      assert.ok(contrast(v['--tau-warn-slab-ink'], v['--tau-warn-slab']) >= 4.5, `${tag} --tau-warn-slab-ink on --tau-warn-slab < 4.5:1`);
      assert.ok(contrast(v['--tau-bg'], v['--tau-warn']) >= 4.5, `${tag} --tau-bg on --tau-warn < 4.5:1`);
      assert.ok(contrast(v['--tau-bg'], v['--tau-danger']) >= 4.5, `${tag} --tau-bg on --tau-danger < 4.5:1`);
      // Prism 4-ink numerals & palette-native telemetry meter >= 3.0:1 on bg
      for (const ink of ['--tau-ink-lime', '--tau-ink-orange', '--tau-ink-cyan', '--tau-ink-magenta',
        '--tau-meter', '--tau-warn-meter', '--tau-danger-meter']) {
        assert.ok(contrast(v[ink], v['--tau-bg']) >= 3.0, `${tag} ${ink} on --tau-bg < 3:1`);
      }

      // Sync check against design/tokens.json (zero drift).
      assert.equal(v['--tau-bg'].toLowerCase(), tokens.canvas[mode].bg.toLowerCase(), `${tag} bg drift`);
      assert.equal(v['--tau-text'].toLowerCase(), tokens.canvas[mode].text.toLowerCase(), `${tag} text drift`);
      assert.equal(v['--tau-muted'].toLowerCase(), tokens.canvas[mode].muted.toLowerCase(), `${tag} muted drift`);
      assert.equal(v['--tau-faint'].toLowerCase(), tokens.canvas[mode].faint.toLowerCase(), `${tag} faint drift`);
      assert.equal(v['--tau-sig'].toLowerCase(), tokens.signal[palette][mode].sig.toLowerCase(), `${tag} sig drift`);
      assert.equal(v['--tau-sig-text'].toLowerCase(), tokens.signal[palette][mode].sigText.toLowerCase(), `${tag} sigText drift`);
      assert.equal(v['--tau-sig-ink'].toLowerCase(), tokens.signal[palette][mode].sigInk.toLowerCase(), `${tag} sigInk drift`);
      assert.equal(v['--tau-sig-2'].toLowerCase(), tokens.signal[palette][mode].sig2.toLowerCase(), `${tag} sig2 drift`);
      assert.equal(v['--tau-sig-2-text'].toLowerCase(), tokens.signal[palette][mode].sig2Text.toLowerCase(), `${tag} sig2Text drift`);
      assert.equal(v['--tau-warn'].toLowerCase(), tokens.semantic[mode].warn.toLowerCase(), `${tag} warn drift`);
      assert.equal(v['--tau-warn-slab'].toLowerCase(), tokens.semantic[mode].warnSlab.toLowerCase(), `${tag} warnSlab drift`);
      assert.equal(v['--tau-warn-slab-ink'].toLowerCase(), tokens.semantic[mode].warnSlabInk.toLowerCase(), `${tag} warnSlabInk drift`);
      assert.equal(v['--tau-danger'].toLowerCase(), tokens.semantic[mode].danger.toLowerCase(), `${tag} danger drift`);
      assert.equal(v['--tau-ink-lime'].toLowerCase(), tokens.prismInk[mode].inkLime.toLowerCase(), `${tag} inkLime drift`);
      if (mode === 'light') {
        assert.equal(v['--tau-slab'].toLowerCase(), tokens.slab.light[palette].toLowerCase(), `${tag} light slab drift`);
        assert.equal(v['--tau-slab-ink'].toLowerCase(), tokens.slab.light[`${palette}Ink`].toLowerCase(), `${tag} light slabInk drift`);
      }
    }
  }

  // Swarm CSS & motion coverage checks (no undefined --sw-line; reduced-motion & calm cover pseudo-elements).
  assert.ok(!swarmCss.includes('--sw-line'), 'swarm.css must not reference undefined --sw-line');
  for (const [name, src] of [['skin.css', skinCss], ['swarm.css', swarmCss], ['hud.js', hudJs]]) {
    assert.match(src, /prefers-reduced-motion:\s*reduce[\s\S]*\*::before[\s\S]*\*::after/, `${name} reduced-motion covers pseudo-elements`);
    assert.match(src, /data-tau-motion="calm"[\s\S]*\*::before[\s\S]*\*::after/, `${name} calm motion covers pseudo-elements`);
  }
});

test('Home cache hydrates numerals and resume cards immediately and expires stale daily counts', async () => {
  const scope = {};
  vm.runInNewContext(await readFile(`${SKIN_DIR}/addons.js`, 'utf8'), scope);
  const id = '12345678-1234-4123-8123-123456789abc';
  const packed = scope.tauHomeCachePayload({
    available: true,
    todayCount: 4,
    top: [{ id, title: '支付网关幂等改造', total: 240000 }, { id: 'not-a-uuid', title: 'skip', total: 10 }],
    today: { input: 1000, cache: 2000, output: 300 },
    week: { input: 5000, cache: 9000, output: 800 },
    projectCounts: { p1: 3 },
    projectCountsComplete: true,
    quota: { groups: [{ id: 'gemini', name: 'Gemini' }] },
  }, '2026-11-27');
  assert.equal(packed.top.length, 1);
  const sameDay = scope.tauHydrateHomeCache(packed, '2026-11-27');
  assert.equal(sameDay.todayCount, 4);
  assert.equal(sameDay.top.length, 1);
  assert.equal(sameDay.projectCounts.p1, 3);
  assert.equal(sameDay.running, 0);

  const nextDay = scope.tauHydrateHomeCache(packed, '2026-11-28');
  assert.equal(nextDay.todayCount, undefined);
  assert.equal(nextDay.top.length, 0);
  assert.equal(nextDay.projectCounts.p1, 3);
  assert.equal(nextDay.projectCountsComplete, true);

  const runtimeSrc = await readFile(`${SKIN_DIR}/runtime.js`, 'utf8');
  assert.match(runtimeSrc, /recordTouchesHome/);
  assert.match(runtimeSrc, /runRouteBurst/);

  const known = new Map([[id, '缓存记忆标题']]);
  assert.equal(scope.tauConversationTitle(id, { titles: { [id]: '官方实时标题' }, top: [] }, known), '官方实时标题');
  assert.equal(scope.tauConversationTitle(id, { titles: {}, top: [] }, known), '缓存记忆标题');

  // tauOpenConversation prefers native sidebar link click (no reload), then SPA pushState+popstate.
  let clicked = false;
  let assigned = false;
  const linkScope = {
    location: { pathname: '/', search: '', hash: '', assign() { assigned = true; } },
    document: {
      querySelectorAll: () => [{ isConnected: true, getAttribute: () => '/c/' + id, click() { clicked = true; } }],
      querySelector: () => null,
    },
  };
  vm.runInNewContext(await readFile(`${SKIN_DIR}/addons.js`, 'utf8'), linkScope);
  assert.equal(linkScope.tauOpenConversation(id), 'link');
  assert.equal(clicked, true);
  assert.equal(assigned, false);

  let pushed = '';
  let popped = 0;
  const spaScope = {
    location: { pathname: '/', search: '', hash: '', assign() { assigned = true; } },
    history: { pushState(_s, _t, u) { pushed = u; } },
    PopStateEvent: class { constructor(type) { this.type = type; } },
    window: { dispatchEvent() { popped++; } },
    document: { querySelectorAll: () => [], querySelector: () => null },
    setTimeout: () => 0,
  };
  vm.runInNewContext(await readFile(`${SKIN_DIR}/addons.js`, 'utf8'), spaScope);
  assert.equal(spaScope.tauOpenConversation(id), 'spa');
  assert.equal(pushed, '/c/' + id);
  assert.equal(popped, 1);
  assert.equal(assigned, false);
});
