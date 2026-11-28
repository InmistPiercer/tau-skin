import { execFile } from 'node:child_process';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export function quotaFromJson(raw) {
  if (raw?.status && raw.status !== 'SUCCESS') return null;
  if (typeof raw?.response === 'string' && raw.response.trimStart().startsWith('{')) {
    try { raw = JSON.parse(raw.response); } catch { return null; }
  }
  const groups = Array.isArray(raw?.modelGroups) ? raw.modelGroups : Array.isArray(raw?.groups) ? raw.groups : [];
  const windowOf = (value) => {
    const remaining = value?.remainingPercent ?? value?.remainingPercentage;
    if (!Number.isFinite(remaining) || remaining < 0 || remaining > 100) return null;
    const reset = Date.parse(value.resetAt ?? value.resetTime);
    return { remaining, resetAt: Number.isFinite(reset) ? reset : null };
  };
  const result = groups.flatMap((group, i) => {
    const windows = Array.isArray(group?.windows) ? group.windows : [];
    const fiveHour = windowOf(group?.fiveHour ?? windows.find(w => w?.durationHours === 5));
    const weekly = windowOf(group?.weekly ?? windows.find(w => w?.durationHours === 168));
    return fiveHour || weekly
      ? [{ name: String(group.name ?? group.modelGroup ?? ('模型组 ' + (i + 1))).slice(0, 64), fiveHour, weekly }]
      : [];
  }).slice(0, 12);
  return result.length ? { groups: result } : null;
}

const WINDOW_MS = { fiveHour: 5 * 3600_000, weekly: 7 * 24 * 3600_000 };
const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;

/* Same summary the App's own quota UI reads (learned from antigrative-dashboard):
   LanguageServerService/RetrieveUserQuotaSummary on the loopback server the App
   hands to its plugins. No port or log scanning: only the injected address. */
export function quotaFromSummary(response, now = Date.now()) {
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const text = value => typeof value === 'string' ? value : '';
  const root = object(response?.response) ? response.response : object(response) ? response : {};
  const family = bucket => text(bucket?.bucketId).replace(/-(5h|weekly)$/, '');
  const cadence = bucket => Object.hasOwn(bucket, 'window')
    ? (['5h', 'weekly'].includes(bucket.window) ? bucket.window : null)
    : text(bucket.bucketId).match(/-(5h|weekly)$/)?.[1] || null;
  const fraction = value => {
    if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+(\.\d+)?(e-?\d+)?$/i.test(value))) return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
  };
  let groups = Array.isArray(root.groups) ? root.groups.filter(object) : [];
  if (!groups.length && Array.isArray(root.buckets)) {
    const families = new Map();
    root.buckets.filter(object).forEach((bucket, i) => {
      const key = family(bucket) || 'group-' + i;
      if (!families.has(key)) families.set(key, { displayName: text(bucket.displayName) || key, buckets: [] });
      families.get(key).buckets.push(bucket);
    });
    groups = [...families.values()];
  }
  const result = groups.map((group, i) => {
    const buckets = Array.isArray(group.buckets) ? group.buckets.filter(object) : [];
    const windowOf = name => {
      const bucket = buckets.find(b => cadence(b) === name);
      if (!bucket || bucket.disabled === true) return null;
      const value = fraction(Object.hasOwn(bucket, 'remainingFraction') ? bucket.remainingFraction : bucket.remaining?.remainingFraction);
      if (value === null) return null;
      const reset = Date.parse(bucket.resetTime);
      return { remaining: Math.round(value * 1000) / 10, resetAt: Number.isFinite(reset) ? reset : null,
        ...(Number.isFinite(reset) && reset <= now ? { expired: true } : {}) };
    };
    const fiveHour = windowOf('5h'), weekly = windowOf('weekly');
    const id = buckets.map(family).find(Boolean) || 'group-' + i;
    return fiveHour || weekly ? [{ id, name: (text(group.displayName) || id).slice(0, 64), fiveHour, weekly }] : [];
  }).flat().slice(0, 12);
  return result.length ? { groups: result } : null;
}

export async function readLocalQuota(env = process.env, fetchImpl = globalThis.fetch) {
  const address = env.ANTIGRAVITY_LS_ADDRESS, csrf = env.ANTIGRAVITY_CSRF_TOKEN;
  if (!csrf || !LOOPBACK.test(address || '') || typeof fetchImpl !== 'function') return null;
  try {
    const response = await fetchImpl('http://' + address + '/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
      headers: { 'Content-Type': 'application/json', 'Connect-Protocol-Version': '1', 'x-codeium-csrf-token': csrf, 'x-antigravity-csrf-token': csrf },
      body: '{}',
    });
    if (!response.ok) return null;
    return quotaFromSummary(await response.json());
  } catch { return null; }
}

/* Pace: compare how much of the window has been burned with how much time has passed,
   and project when the tank runs dry. Samples are kept per bucket for the burn chart. */
export async function readPaceHistory(path, now = Date.now()) {
  if (!path) return {};
  try {
    const { version, buckets } = JSON.parse(await readFile(path, 'utf8'));
    if (version !== 1 || !buckets || typeof buckets !== 'object') return {};
    return Object.fromEntries(Object.entries(buckets).slice(0, 24).flatMap(([key, rows]) => {
      if (!Array.isArray(rows)) return [];
      const valid = rows.slice(-240).filter(row => Number.isFinite(row?.t) && row.t <= now &&
        Number.isFinite(row.resetAt) && row.resetAt > now && Number.isFinite(row.remaining) &&
        row.remaining >= 0 && row.remaining <= 100).sort((a, b) => a.t - b.t);
      return valid.length ? [[key, valid]] : [];
    }));
  } catch { return {}; }
}

export async function writePaceHistory(path, buckets) {
  if (!path) return;
  const temporary = path + '.tmp';
  await writeFile(temporary, JSON.stringify({ version: 1, buckets }), { mode: 0o600 });
  await rename(temporary, path);
}

export function createPaceTracker(initial = {}) {
  const history = new Map(Object.entries(initial));
  let previousQuota;
  const annotate = function (quota, now = Date.now()) {
    if (!quota?.groups) return quota;
    const fresh = quota !== previousQuota;
    previousQuota = quota;
    const seen = new Set();
    const groups = quota.groups.map(group => {
      const out = { ...group };
      for (const name of ['fiveHour', 'weekly']) {
        const window = group[name];
        if (!window || window.expired || !Number.isFinite(window.resetAt) || window.resetAt <= now) continue;
        const key = (group.id || group.name) + ':' + name;
        seen.add(key);
        let rows = history.get(key) || [];
        const last = rows.at(-1);
        // New window (reset time moved beyond minor clock jitter) or a top-up: start a fresh series.
        if (last && (Math.abs(last.resetAt - window.resetAt) > 60_000 || window.remaining > last.remaining + 0.5)) rows = [];
        if (fresh && (!rows.length || now - rows.at(-1).t >= 20_000 || rows.at(-1).remaining !== window.remaining)) {
          rows.push({ t: now, remaining: window.remaining, resetAt: window.resetAt });
        }
        if (rows.length > 240) rows = rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1);
        history.set(key, rows);
        out[name] = { ...window, pace: pace(window, rows, WINDOW_MS[name], now) };
      }
      return out;
    });
    for (const key of history.keys()) if (!seen.has(key)) history.delete(key);
    return { ...quota, groups };
  };
  annotate.snapshot = () => Object.fromEntries(history);
  return annotate;
}

function pace(window, rows, span, now) {
  if (!Number.isFinite(window.resetAt) || window.expired) return null;
  const start = window.resetAt - span;
  const elapsed = Math.min(1, Math.max(0, (now - start) / span));
  const used = 100 - window.remaining;
  // Use a 45 min slope for the 5-hour tank; for the 7-day weekly tank require a longer span
  // so short coding bursts do not trigger false exhaust warnings over the whole week.
  const isWeekly = span > 24 * 3600_000;
  const lookback = isWeekly ? 24 * 3600_000 : 45 * 60_000;
  const minDelta = isWeekly ? 6 * 3600_000 : 5 * 60_000;
  const recent = rows.filter(row => now - row.t <= lookback);
  let rate = null;
  if (recent.length >= 2 && recent.at(-1).t - recent[0].t >= minDelta) {
    rate = Math.max(0, (recent[0].remaining - recent.at(-1).remaining) / (recent.at(-1).t - recent[0].t));
  }
  if (rate === null && elapsed > 0.02) rate = used / Math.max(1, now - start);
  const left = Math.max(0, window.resetAt - now);
  const emptyAt = rate > 0 ? now + window.remaining / rate : null;
  const atReset = rate === null ? null : Math.max(0, Math.round((window.remaining - rate * left) * 10) / 10);
  const verdict = window.remaining <= 0 ? 'empty'
    : emptyAt !== null && emptyAt < window.resetAt ? 'exhaust'
    : atReset !== null && atReset < 15 ? 'tight' : 'ok';
  return { elapsed: Math.round(elapsed * 1000) / 1000, ideal: Math.round((1 - elapsed) * 1000) / 10, emptyAt, atReset, verdict,
    samples: rows.slice(-48).map(row => [row.t, row.remaining]) };
}

export async function readQuotaConnection(command = run, env = process.env, fetchImpl = globalThis.fetch) {
  const local = await readLocalQuota(env, fetchImpl);
  if (local) return { quota: local, connection: 'connected', source: 'local' };
  try {
    const path = [env.PATH, join(homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(delimiter);
    const { stdout } = await command('agy', ['-p', '/usage', '--output-format', 'json'], {
      timeout: 8000, maxBuffer: 256 * 1024, env: { ...env, PATH: path },
    });
    const quota = quotaFromJson(JSON.parse(stdout));
    return quota ? { quota, connection: 'connected', source: 'agy' } : { quota, connection: 'unavailable' };
  } catch (error) { return { quota: null, connection: error.code === "ENOENT" ? "missing" : "unavailable" }; }
}

export async function readOfficialQuota(command, env) {
  return (await readQuotaConnection(command, env)).quota;
}

export function createQuotaMonitor(read = readOfficialQuota) {
  let value = null;
  let polledAt = -Infinity;
  let pending;
  return async function refresh(now, turnEnded) {
    const every = value?.source === 'local' ? 30_000 : 60_000;
    if (pending) return pending;
    if (now - polledAt >= every || (turnEnded && now - polledAt >= 2_000)) {
      polledAt = now;
      pending = Promise.resolve().then(read).then(result => { value = result; return value; });
      try { return await pending; } finally { pending = null; }
    }
    return value;
  };
}
