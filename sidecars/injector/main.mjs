// tau-skin injector daemon. Runs as an Antigravity sidecar (or manually: `node main.mjs`).
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { watch } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CdpSession, findDebugPort, listAppTargets } from './cdp.mjs';
import { createUsageMonitor } from './usage.mjs';
import { SWARM_THEME_EXPRESSION, detachSwarm, loadSwarmStyle, updateSwarm } from './swarm.mjs';
import { isSwarmFrameUrl, SWARM_WAKE_BINDING } from './swarm-frame.mjs';
import { PREFERENCE_BINDING, parsePreferenceRecord, readPreferences, writePreferences } from './preferences.mjs';
import { DISPOSE_EXPRESSION, SKIN_DIR, loadPayload } from './payload.mjs';

export const DATA_DIR = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR
  || join(homedir(), '.gemini', 'antigravity', 'sidecar_data', 'tau-skin', 'injector', 'data');
const CONTROL = join(DATA_DIR, 'control.json');
const STATUS = join(DATA_DIR, 'status.json');
const PREFERENCES = join(DATA_DIR, 'preferences.json');
const POLL_MS = 2000;
const HOST_PROBE_TIMEOUT_MS = 1000;
const HOST_RECHECK_MS = 30_000;

const log = (...a) => console.log(new Date().toISOString(), '[tau-skin]', ...a);
const sessions = new Map(); // wsUrl -> { session, scriptId }
const ignoredTargets = new Map(); // wsUrl -> { url, retryAt }
const APP_HOST_CHECK = `Boolean(
  document.querySelector('[data-testid="conversation-list-sidebar"], [data-testid="agent-input-box"], .surface-composer-card, [data-testid="home-greeting"], [data-testid="settings-button"]')
  || /\\bantigravity\\b/i.test(document.title || '')
)`;
let control = { enabled: true, nonce: 0, prefs: null };
let payload = null;
let savedPreferences = null;
let payloadPreferences;
let preferenceWrites = Promise.resolve();
let swarmStyle = null;
let lastHint = '';
let stopping = false;
const usage = createUsageMonitor({ pacePath: join(DATA_DIR, 'quota-pace.json') });
const USAGE_INTERVAL = 5_000;
let usageTimer;
let usageDelivery;
let usageSequence = 0;
let usageSignals = {};

async function readControl() {
  try { control = { enabled: true, nonce: 0, ...JSON.parse(await readFile(CONTROL, 'utf8')) }; }
  catch { /* default on */ }
}

function savePreferenceEvent(entry, params) {
  if (!entry.rootFrame || entry.contexts.get(params.executionContextId) !== entry.rootFrame) return;
  const record = parsePreferenceRecord(params.payload);
  if (!record || record.updatedAt <= (savedPreferences?.updatedAt || 0)) return;
  savedPreferences = record;
  preferenceWrites = preferenceWrites.then(() => writePreferences(PREFERENCES, record))
    .catch(error => log('preferences could not be saved:', error.code || 'write failed'));
}

async function writeStatus(extra = {}) {
  const tmp = STATUS + '.tmp';
  const body = { enabled: control.enabled, targets: [...sessions.keys()].length, updatedAt: new Date().toISOString(), ...extra };
  try { await writeFile(tmp, JSON.stringify(body, null, 2)); await rename(tmp, STATUS); } catch {}
}

async function applyTo(entry) {
  const { session } = entry;
  entry.swarmUnavailable = undefined;
  if (entry.scriptId) { try { await session.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: entry.scriptId }); } catch {} entry.scriptId = null; }
  if (!control.enabled) { await session.send('Runtime.evaluate', { expression: DISPOSE_EXPRESSION }); return 'off'; }
  if (payloadPreferences !== savedPreferences) await refreshPayload();
  const added = await session.send('Page.addScriptToEvaluateOnNewDocument', { source: payload });
  entry.scriptId = added.identifier;
  const r = await session.send('Runtime.evaluate', { expression: payload, returnByValue: true });
  return r?.result?.value;
}

async function attach(target) {
  let entry;
  const session = new CdpSession(target.webSocketDebuggerUrl, {
    onEvent({ method, params }) {
      if (method === 'Runtime.executionContextCreated') {
        const { id, auxData } = params.context;
        if (auxData?.isDefault && auxData.frameId) entry.contexts.set(id, auxData.frameId);
      } else if (method === 'Runtime.executionContextDestroyed') {
        entry.contexts.delete(params.executionContextId);
      } else if (method === 'Runtime.executionContextsCleared') {
        entry.contexts.clear();
      } else if (method === 'Page.frameNavigated' && !params.frame?.parentId) {
        entry.rootFrame = params.frame.id;
      } else if (method === 'Runtime.bindingCalled' && params.name === PREFERENCE_BINDING) {
        savePreferenceEvent(entry, params);
      } else if (method === 'Runtime.bindingCalled' && params.name === SWARM_WAKE_BINDING ||
          method === 'Page.frameNavigated' && isSwarmFrameUrl(params.frame?.url)) {
        requestSwarmRefresh(entry);
      } else if (method === 'Target.detachedFromTarget' && entry.swarm?.sessionId === params.sessionId) {
        entry.swarm = null;
        requestSwarmRefresh(entry);
      }
    },
    onClose() {
      clearTimeout(entry.swarmRetry);
      sessions.delete(target.webSocketDebuggerUrl);
      log('detached App target');
    },
  });
  entry = { session, scriptId: null, visible: true, contexts:new Map() };
  try {
    await session.open();
    const probe = await session.send('Runtime.evaluate', { expression: APP_HOST_CHECK, returnByValue: true }, undefined, HOST_PROBE_TIMEOUT_MS);
    if (probe?.result?.value !== true) {
      if (probe?.result?.value === false) {
        ignoredTargets.set(target.webSocketDebuggerUrl, { url:target.url, retryAt:Date.now() + HOST_RECHECK_MS });
      }
      session.close();
      return;
    }
    ignoredTargets.delete(target.webSocketDebuggerUrl);
    await session.send('Page.enable');
    const { frameTree } = await session.send('Page.getFrameTree');
    entry.rootFrame = frameTree.frame.id;
    await Promise.all([
      session.send('Runtime.enable'),
      session.send('Runtime.addBinding', { name: PREFERENCE_BINDING }).catch(() => {}),
      session.send('Runtime.addBinding', { name: SWARM_WAKE_BINDING }).catch(() => {}),
    ]);
    const result = await applyTo(entry);
    sessions.set(target.webSocketDebuggerUrl, entry);
    log('attached App target ->', result);
  } catch (error) {
    session.close();
    throw error;
  }
}

async function refreshPayload() {
  const preferences = savedPreferences;
  const prefs = Object.hasOwn(control, 'prefPatch') ? control.prefPatch : control.prefs;
  payload = await loadPayload({ enabled:control.enabled, prefs, savedPreferences:preferences, nonce:control.nonce || 0 });
  payloadPreferences = preferences;
}

async function refreshStyles() {
  await Promise.all([refreshPayload(), loadSwarmStyle().then(style => { swarmStyle = style; })]);
}

async function reapplyAll(reason) {
  await refreshStyles();
  for (const entry of sessions.values()) {
    try { log(reason, '->', await applyTo(entry)); } catch (e) { log('reapply failed', e.message); }
  }
  await writeStatus();
}

async function tick() {
  if (stopping) return;
  const found = await findDebugPort();
  if (!found) {
    const hint = 'DevToolsActivePort not found: open "Antigravity (Tau)" (bin/launch-debug.sh) so the App starts with a loopback debug port';
    if (hint !== lastHint) { log(hint); lastHint = hint; }
    await writeStatus({ error: 'no-debug-port' });
    return;
  }
  let targets;
  try { targets = await listAppTargets(found.port); }
  catch (e) { if (lastHint !== e.message) { log('discovery failed:', e.message); lastHint = e.message; } await writeStatus({ error: e.message }); return; }
  lastHint = '';
  const liveUrls = new Set(targets.map(t => t.webSocketDebuggerUrl));
  for (const key of ignoredTargets.keys()) if (!liveUrls.has(key)) ignoredTargets.delete(key);
  for (const t of targets) {
    if (sessions.has(t.webSocketDebuggerUrl)) continue;
    const ignored = ignoredTargets.get(t.webSocketDebuggerUrl);
    if (ignored && ignored.url === t.url && Date.now() < ignored.retryAt) continue;
    try { await attach(t); } catch (e) { log('attach failed', e.message); }
  }
  await Promise.allSettled([...sessions.values()].map(refreshTarget));
  await writeStatus({ port: found.port });
}

// Route event signals and periodic recovery through one operation per App window.
function requestSwarmRefresh(entry) {
  if (stopping || entry.session.closed) return;
  clearTimeout(entry.swarmRetry);
  entry.swarmDirty = true;
  if (!entry.swarmRefresh) {
    entry.swarmRefresh = Promise.resolve().then(async () => {
      while (entry.swarmDirty && !stopping && !entry.session.closed) {
        entry.swarmDirty = false;
        await refreshSwarm(entry);
      }
    }).catch(() => {}).finally(() => {
      entry.swarmRefresh = null;
      if (entry.swarmDirty) requestSwarmRefresh(entry);
    });
  }
  return entry.swarmRefresh;
}

async function refreshSwarm(entry) {
  const { session } = entry;
  if (!control.enabled) { await detachSwarm(entry); return; }
  const { result } = await session.send('Runtime.evaluate', { expression: SWARM_THEME_EXPRESSION, returnByValue: true });
  const theme = result.value;
  entry.visible = theme?.visible !== false;
  entry.skinOff = theme?.off === true;
  if (entry.skinOff) {
    entry.swarmUnavailable = undefined;
    await detachSwarm(entry);
    return;
  }
  entry.usageSnapshot = theme?.usageSnapshot;
  if (!entry.visible) return;
  if (theme?.src) theme.signals = usageSignals;
  let swarmAvailable = false;
  try { swarmAvailable = await updateSwarm(entry, swarmStyle, theme); }
  catch { await detachSwarm(entry); }
  if (swarmAvailable && theme?.gate && !['native', 'ready'].includes(theme.gate.phase)) {
    const args = [theme.src, theme.gate.ticket, Number.isFinite(theme.gate.deadline)].map(value => JSON.stringify(value)).join(',');
    const { result } = await session.send('Runtime.evaluate', {
      expression: 'window.__tauSkin?.swarmFrameReady(' + args + ')', returnByValue:true,
    });
    if (result.value !== true) {
      await detachSwarm(entry);
      entry.swarmDirty = true;
      return;
    }
  } else if (theme?.gate?.phase === 'pending') {
    if (!entry.swarmDirty && !stopping && !session.closed) {
      entry.swarmRetry = setTimeout(() => requestSwarmRefresh(entry), 45);
    }
    return;
  }
  const unavailable = Boolean(theme?.src && !swarmAvailable);
  if (unavailable !== entry.swarmUnavailable) {
    entry.swarmUnavailable = unavailable;
    await session.send('Runtime.evaluate', { expression: 'window.__tauSkin?.updateSwarmAvailability(' + unavailable + ')' });
  }
}

async function refreshTarget(entry) {
  await requestSwarmRefresh(entry);
  const delivery = usageDelivery;
  if (entry.visible && !entry.skinOff && control.enabled && delivery && entry.usageSnapshot !== delivery.sequence) {
    await entry.session.send('Runtime.evaluate', { expression:delivery.expression });
  }
}

async function refreshUsage() {
  try {
    if (control.enabled && [...sessions.values()].some(entry => entry.visible && !entry.skinOff)) {
      const snapshot = await usage.refresh();
      usageSignals = snapshot.states;
      const data = JSON.stringify(snapshot);
      const sequence = ++usageSequence;
      const expression = `(() => { const skin = window.__tauSkin; const seq = ${sequence};
        if (!document.hidden && document.documentElement.dataset.tauSkin === 'on' &&
            skin?.updateUsage && skin.usageSnapshot !== seq) {
          skin.updateUsage(${data}); skin.usageSnapshot = seq;
        }
      })()`;
      usageDelivery = { sequence, expression };
    }
  } catch { log('usage refresh failed'); }
  if (!stopping) usageTimer = setTimeout(refreshUsage, USAGE_INTERVAL);
}

async function shutdown() {
  if (stopping) return; stopping = true;
  clearTimeout(usageTimer);
  log('shutting down: removing skin from', sessions.size, 'target(s)');
  for (const entry of sessions.values()) {
    clearTimeout(entry.swarmRetry);
    await entry.swarmRefresh;
    const { session, scriptId } = entry;
    await detachSwarm(entry);
    try { if (scriptId) await session.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId }); } catch {}
    try { await session.send('Runtime.evaluate', { expression: DISPOSE_EXPRESSION }); } catch {}
    session.close();
  }
  await preferenceWrites;
  process.exit(0);
}

export async function main() {
  await mkdir(DATA_DIR, { recursive: true });
  await readControl();
  savedPreferences = await readPreferences(PREFERENCES);
  await refreshStyles();
  log('started; data dir', DATA_DIR, 'enabled =', control.enabled);

  // Polling batches file events and keeps CDP registration and disposal in order.
  let skinChanged = false;
  let controlChanged = false;
  watch(SKIN_DIR, () => { skinChanged = true; });
  watch(join(SKIN_DIR, 'fonts'), () => { skinChanged = true; });
  watch(join(SKIN_DIR, '..', 'design'), (_, file) => { if (!file || file === 'glyphs.svg') skinChanged = true; });
  watch(DATA_DIR, (_, file) => { if (file === 'control.json' || file == null) controlChanged = true; });

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  usageTimer = setTimeout(refreshUsage, POLL_MS + 500);
  while (!stopping) {
    try {
      const before = JSON.stringify(control);
      if (controlChanged) {
        controlChanged = false;
        await readControl();
      }
      const changed = JSON.stringify(control) !== before;
      if (skinChanged || changed) {
        skinChanged = false;
        await reapplyAll(changed ? `control ${control.enabled ? 'on' : 'off'}` : 'skin changed');
      }
      await tick();
    } catch (error) { log('tick error', error.message); }
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
