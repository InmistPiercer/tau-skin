import { createHash } from 'node:crypto';
import { open, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import catalog from '../../skin/models.json' with { type: 'json' };
import { createPaceTracker, createQuotaMonitor, readQuotaConnection, readPaceHistory, writePaceHistory } from './quota.mjs';
export { quotaFromJson, readOfficialQuota } from './quota.mjs';

const BRAIN = join(homedir(), '.gemini', 'antigravity', 'brain');
const LOG = '.system_generated/logs/transcript.jsonl';
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const COUNT = ['input_tokens', 'cache_read_tokens', 'output_tokens'];
const FIELDS = new Set(['step_index', 'type', 'source', 'created_at', 'status', 'model', 'started_at', 'finished_at', ...COUNT]);
const CHUNK_SIZE = 64 * 1024;
const MAX_ROW = 8 * 1024 * 1024;
const INCREMENTAL_MIN_SIZE = 2 * 1024 * 1024;
const MAX_HOT_FILES = 4;
const MAX_INCREMENTAL_ROWS = 25_000;
const MINUTE = 60_000;
const RECENT_WINDOW = 5 * 60 * MINUTE;
const RATE_WINDOW = 5 * MINUTE;
const LAST_RUN_LIMIT = 30 * MINUTE;
const APPROVAL_STATUS = /^(WAITING_FOR_APPROVAL|PENDING_APPROVAL|REQUIRES_APPROVAL)$/;
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

// Walk JSON tokens without decoding strings or nested values outside the allowlist.
export function projectTranscriptRow(line) {
  const parts = /"(?:[^"\\]|\\[\s\S])*"|[{}\[\]:,]|[^\s{}\[\]:,"]+|\s+/gy;
  let depth = 0;
  let key = null;
  let expectingKey = false;
  let expectingValue = false;
  const row = {};
  for (let token; (token = parts.exec(line));) {
    const raw = token[0];
    if (/^\s/.test(raw)) continue;
    if (expectingValue && depth === 1) {
      if (key && raw !== '{' && raw !== '[' && raw.length <= 96) {
        try { row[key] = JSON.parse(raw); } catch { return null; }
      }
      expectingValue = false;
    }
    if (raw === '{' || raw === '[') {
      depth++;
      if (depth === 1) expectingKey = raw === '{';
    } else if (raw === '}' || raw === ']') {
      if (--depth === 0) return !line.slice(parts.lastIndex).trim() && Number.isSafeInteger(row.step_index) ? row : null;
    } else if (depth === 1 && raw === ',') {
      expectingKey = true;
    } else if (depth === 1 && raw === ':') {
      expectingValue = true;
    } else if (depth === 1 && expectingKey) {
      key = raw.length <= 32 && FIELDS.has(raw.slice(1, -1)) ? raw.slice(1, -1) : null;
      expectingKey = false;
    }
  }
  return null;
}

async function bytesAt(file, start, length) {
  const bytes = Buffer.alloc(length);
  const { bytesRead } = await file.read(bytes, 0, length, start);
  return bytes.subarray(0, bytesRead);
}

function sameTranscript(a, b) {
  return a?.dev === b.dev && a.ino === b.ino && a.size === b.size &&
    a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
}

async function verifyPrefix(file, length, expectedDigest) {
  const hasher = createHash('sha256');
  for (let at = 0; at < length;) {
    const bytes = await bytesAt(file, at, Math.min(CHUNK_SIZE, length - at));
    if (!bytes.length) return null;
    hasher.update(bytes);
    at += bytes.length;
  }
  return hasher.copy().digest('base64') === expectedDigest ? hasher : null;
}

function isHotConversation(summary, now) {
  if (summary.lastStatus === 'RUNNING' || APPROVAL_STATUS.test(summary.lastStatus || '')) return true;
  return summary.lastActivity > 0 && now - summary.lastActivity < LAST_RUN_LIMIT;
}

function dropIncrementalCache(entry) {
  if (!entry?.rows) return entry;
  const { stamp, readAt, timeZone, summary } = entry;
  return { stamp, readAt, timeZone, summary };
}

async function readTranscript(path, previous, now, calendarStart, timeZone, incrementalMinSize, incrementalMaxRows) {
  const info = await stat(path);
  if (sameTranscript(previous?.stamp, info) && previous.timeZone === timeZone &&
      now >= previous.readAt && now < previous.summary.nextAt) return previous;
  const file = await open(path, 'r');
  try {
    // Small files rebuild cleanly from byte 0. For large active files (>= incrementalMinSize),
    // verify the exact SHA-256 of [0, previous.offset) before trusting incremental appends.
    const sameInode = previous?.stamp?.dev === info.dev && previous.stamp?.ino === info.ino;
    const verifiedHash = sameInode && previous.rows && previous.offset > 0 && previous.prefixDigest && info.size > previous.stamp.size
      ? await verifyPrefix(file, previous.offset, previous.prefixDigest)
      : null;
    const append = Boolean(verifiedHash);
    const keepDigest = info.size >= incrementalMinSize;
    const changes = new Map();
    const prefixHash = append ? verifiedHash : (keepDigest ? createHash('sha256') : null);
    let offset = append ? previous.offset : 0;
    let hashedOffset = offset;
    let unhashedChunks = [];
    let unhashedLength = 0;
    let fragments = [];
    let length = 0;
    let endsWithNewline = true;
    const consumeLine = () => {
      let row = null;
      if (length && length <= MAX_ROW) row = projectTranscriptRow(Buffer.concat(fragments).toString('utf8'));
      fragments = [];
      length = 0;
      return row;
    };
    for (let at = offset; at < info.size;) {
      const bytes = await bytesAt(file, at, Math.min(CHUNK_SIZE, info.size - at));
      if (!bytes.length) return previous;
      let chunkLastNewline = -1;
      for (let start = 0; start < bytes.length;) {
        const newline = bytes.indexOf(10, start);
        const end = newline < 0 ? bytes.length : newline;
        length += end - start;
        if (length <= MAX_ROW) fragments.push(bytes.subarray(start, end));
        if (newline >= 0) {
          const row = consumeLine();
          if (row) changes.set(row.step_index, row);
          offset = at + newline + 1;
          chunkLastNewline = newline;
        }
        endsWithNewline = newline >= 0;
        start = end + 1;
      }
      if (prefixHash) {
        if (chunkLastNewline >= 0) {
          if (unhashedChunks) {
            for (const chunk of unhashedChunks) prefixHash.update(chunk);
          } else if (hashedOffset < at) {
            for (let pos = hashedOffset; pos < at;) {
              const span = await bytesAt(file, pos, Math.min(CHUNK_SIZE, at - pos));
              if (!span.length) break;
              prefixHash.update(span);
              pos += span.length;
            }
          }
          prefixHash.update(bytes.subarray(0, chunkLastNewline + 1));
          hashedOffset = at + chunkLastNewline + 1;
          const tail = bytes.subarray(chunkLastNewline + 1);
          unhashedChunks = tail.length ? [tail] : [];
          unhashedLength = tail.length;
        } else if (unhashedChunks) {
          if (unhashedLength + bytes.length <= MAX_ROW) {
            unhashedChunks.push(bytes);
            unhashedLength += bytes.length;
          } else {
            unhashedChunks = null;
          }
        }
      }
      at += bytes.length;
    }
    const trailing = !endsWithNewline ? consumeLine() : null;
    if (!sameTranscript(info, await file.stat()) || !sameTranscript(info, await stat(path))) return previous;
    const { dev, ino, size, mtimeMs, ctimeMs } = info;
    // Commit the staged append only after verifying the file did not change while reading.
    const rows = append ? previous.rows : changes;
    if (append) for (const [index, row] of changes) rows.set(index, row);
    const summary = aggregateConversation(rows, now, calendarStart, trailing);
    const base = { stamp:{ dev, ino, size, mtimeMs, ctimeMs }, readAt:now, timeZone, summary };
    if (!keepDigest || rows.size > incrementalMaxRows || !isHotConversation(summary, now)) return base;
    return { ...base, rows, offset, prefixDigest: offset > 0 ? prefixHash.digest('base64') : null };
  } finally { await file.close(); }
}

export function localDay(time) {
  const d = new Date(time);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

function add(target, row) {
  target.input += count(row.input_tokens);
  target.cache += count(row.cache_read_tokens);
  target.output += count(row.output_tokens);
}
const tally = () => ({ input: 0, cache: 0, output: 0 });
const total = ({ input, cache, output }) => input + cache + output;
export function contextMetrics(row) {
  if (!Number.isSafeInteger(row?.input_tokens) || row.input_tokens < 0) return null;
  const tokens = row.input_tokens + count(row.cache_read_tokens);
  const model = typeof row.model === 'string' ? row.model : null;
  const key = model?.toLowerCase().replace(/-(?:tiered-)?(?:low|medium|high|xhigh|extra)$/, '');
  const capacity = Object.hasOwn(catalog.models, key) ? catalog.models[key] : null;
  const estimate = catalog.estimates.find(({ pattern }) => model && new RegExp(pattern, "i").test(model));
  return capacity || !estimate ? { tokens, model, capacity } : { tokens, model, capacity: estimate.capacity, estimated: true };
}

export function recentRate(rows) {
  const newest = rows.at(-1);
  if (!newest?.tokens) return null;
  const exact = (Date.parse(newest.finished_at) - Date.parse(newest.started_at)) / 1000;
  const interval = (newest.time - (rows.at(-2)?.time ?? NaN)) / 1000;
  const seconds = exact > 0 ? exact : interval;
  const rate = newest.tokens / seconds;
  return seconds >= 1 && seconds <= 120 && rate > 0 && rate <= 1000 ? Math.round(rate) : null;
}

function calendarStartFor(now) {
  const date = new Date(now);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7) - 17 * 7);
  return date;
}

function* withTrailingRow(rows, trailing) {
  for (const [index, row] of rows) yield index === trailing?.step_index ? trailing : row;
  if (trailing && !rows.has(trailing.step_index)) yield trailing;
}

function aggregateConversation(rows, now, calendarStart, trailing) {
  const daily = new Map();
  const allTime = tally();
  const byTime = new Map();
  const lastOutput = [];
  let last = null;
  let lastActivity = 0;
  let latestRequest = null;
  let nextAt = Infinity;
  for (const row of trailing ? withTrailingRow(rows, trailing) : rows.values()) {
    const time = Date.parse(row.created_at);
    if (!Number.isFinite(time)) continue;
    if (time > now) { nextAt = Math.min(nextAt, time); continue; }
    if (!last || row.step_index > last.step_index) last = row;
    lastActivity = Math.max(lastActivity, time);
    if (row.type !== 'PLANNER_RESPONSE' || row.source !== 'MODEL') continue;
    if (Number.isSafeInteger(row.input_tokens) && (!latestRequest || row.step_index > latestRequest.step_index)) latestRequest = row;
    if (row.status !== 'DONE') continue;
    add(allTime, row);
    const day = localDay(time);
    if (day >= calendarStart) {
      if (!daily.has(day)) daily.set(day, tally());
      add(daily.get(day), row);
    }
    if (time >= now - RECENT_WINDOW) {
      if (!byTime.has(time)) byTime.set(time, tally());
      add(byTime.get(time), row);
    }
    if (time >= now - RATE_WINDOW && (lastOutput.length < 2 || time >= lastOutput[0].time)) {
      const sample = { time, tokens:count(row.output_tokens), started_at:row.started_at, finished_at:row.finished_at };
      if (lastOutput.length === 2) lastOutput.shift();
      if (lastOutput.length && time < lastOutput[0].time) lastOutput.unshift(sample);
      else lastOutput.push(sample);
    }
  }
  // Prefix totals by timestamp preserve an exact rolling window without scanning the rows.
  const sum = tally();
  const recent = [...byTime].sort(([a], [b]) => a - b).map(([time, amount]) => {
    addTotals(sum, amount);
    return { time, ...sum };
  });
  return { daily, allTime, recent, lastOutput, lastStatus:last?.status, lastActivity,
    context:latestRequest ? contextMetrics(latestRequest) : null, nextAt };
}

function addTotals(target, values) {
  target.input += values.input;
  target.cache += values.cache;
  target.output += values.output;
}

function addRecent(target, recent, cutoff) {
  const last = recent.at(-1);
  if (!last || last.time < cutoff) return;
  let start = 0;
  let end = recent.length;
  while (start < end) {
    const mid = Math.floor((start + end) / 2);
    if (recent[mid].time < cutoff) start = mid + 1;
    else end = mid;
  }
  const earlier = recent[start - 1];
  if (!earlier) addTotals(target, last);
  else addTotals(target, { input:last.input - earlier.input, cache:last.cache - earlier.cache, output:last.output - earlier.output });
}

export function summarize(files, now = Date.now(), liveStates = null, recentIds = null) {
  const cursor = calendarStartFor(now);
  const calendarStart = localDay(cursor);
  const days = Array.from({ length: 18 * 7 }, () => {
    const day = localDay(cursor);
    cursor.setDate(cursor.getDate() + 1);
    return { day, ...tally() };
  });
  const calendar = new Map(days.map(day => [day.day, day]));
  const today = localDay(now);
  const top = [];
  const rates = {};
  const contexts = {};
  const states = {};
  const waitSeconds = {};
  const titles = {};
  const hiddenIds = new Set();
  const fiveHours = tally();
  const week = tally();
  const allTime = tally();
  const projectCounts = new Map();
  const projectCountsComplete = liveStates?.complete === true;
  const recordTitle = id => {
    const title = liveStates?.get(id)?.title;
    if (title) titles[id] = title;
  };
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekDay = localDay(weekStart);
  const alerts = [];
  let running = 0;
  let waiting = 0;
  for (const [id, file] of files) {
    const summary = file.summary || aggregateConversation(
      file.rows, now, calendarStart, file.trailing);
    if (summary.allTime) addTotals(allTime, summary.allTime);
    const todayUsage = summary.daily.get(today);
    if (todayUsage && total(todayUsage)) {
      top.push({ id, title:liveStates?.get(id)?.title, total:total(todayUsage) });
      recordTitle(id);
    }
    for (const [day, totals] of summary.daily) {
      const bucket = calendar.get(day);
      if (bucket) addTotals(bucket, totals);
      if (day >= weekDay) addTotals(week, totals);
    }
    addRecent(fiveHours, summary.recent, now - RECENT_WINDOW);
    if (summary.context) contexts[id] = summary.context;
    const rate = recentRate(summary.lastOutput.filter(row => row.time >= now - RATE_WINDOW));
    if (rate) rates[id] = rate;
    const { lastActivity, lastStatus } = summary;
    const age = Math.max(0, now - lastActivity);
    const approval = /^(WAITING_FOR_APPROVAL|PENDING_APPROVAL|REQUIRES_APPROVAL)$/.test(lastStatus || '');
    const liveValue = liveStates?.get(id);
    const live = typeof liveValue === "string" ? liveValue : liveValue?.state;
    const active = live ? live === 'RUN_STATE_RUNNING' : lastStatus === 'RUNNING' && age < LAST_RUN_LIMIT;
    if (approval && age < LAST_RUN_LIMIT && (!live || live === 'RUN_STATE_RUNNING')) {
      waiting++;
      waitSeconds[id] = Math.floor(age / 1000);
      states[id] = age >= 20_000 ? 'approval' : 'waiting';
      recordTitle(id);
      if (projectCountsComplete && !liveStates.has(id)) hiddenIds.add(id);
      if (age >= 20_000) alerts.push({ id, kind: 'approval', seconds: Math.floor(age / 1000) });
    } else if (active) {
      running++;
      states[id] = lastActivity && age >= 8 * MINUTE ? 'stalled' : 'working';
      recordTitle(id);
      if (projectCountsComplete && !liveStates.has(id)) hiddenIds.add(id);
      if (lastActivity && age >= 8 * MINUTE) alerts.push({ id, kind: 'stalled', seconds: Math.floor(age / 1000) });
    }
  }
  for (const [id, state] of liveStates || []) {
    if (!files.has(id) && (state?.state ?? state) === 'RUN_STATE_RUNNING') { running++; states[id] = 'working'; recordTitle(id); }
    if (projectCountsComplete && typeof state?.projectId === 'string' && state.projectId && !state.archived) {
      projectCounts.set(state.projectId, (projectCounts.get(state.projectId) || 0) + 1);
    }
  }
  for (const id of recentIds || []) {
    recordTitle(id);
    if (projectCountsComplete && !liveStates.has(id)) hiddenIds.add(id);
  }
  return {
    today: calendar.get(today), days, fiveHours, week, allTime, running, waiting, rates, contexts, states, waitSeconds,
    titles, hiddenIds: [...hiddenIds],
    projectCounts:Object.fromEntries(projectCounts), projectCountsComplete, estimated:true,
    todayCount: liveStates?.complete && [...liveStates.values()].every(row => Number.isFinite(row.createdAt))
      ? [...liveStates.values()].filter(row => localDay(row.createdAt) === today).length : null,
    top: top.sort((a, b) => b.total - a.total).slice(0, 3),
    alerts: alerts.sort((a, b) => Number(b.kind === 'approval') - Number(a.kind === 'approval') || b.seconds - a.seconds).slice(0, 6),
  };
}

export async function readLiveStates(env = process.env) {
  const address = env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = env.ANTIGRAVITY_CSRF_TOKEN;
  if (!csrf || !/^(127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/.test(address || '')) return null;
  try {
    const result = new Map();
    let pageToken;
    const signal = AbortSignal.timeout(2000);
    for (let page = 0; page < 5; page++) {
      const response = await fetch('http://' + address + '/product.v1.ConversationService/ListConversations', {
        method: 'POST', redirect: 'error', signal,
        headers: { 'Content-Type': 'application/json', 'Connect-Protocol-Version': '1', 'x-antigravity-csrf-token': csrf },
        body: JSON.stringify({ pageSize: 100, includeArchived: true, pageToken }),
      });
      if (!response.ok) break;
      const { conversations, nextPageToken } = await response.json();
      if (!Array.isArray(conversations)) break;
      for (const row of conversations) {
        if (!ID.test(row?.id)) continue;
        const rawProject = row.projectId || row.metadata?.projectId || row.annotations?.projectId;
        const projectId = typeof rawProject === 'string' && rawProject.trim() ? rawProject.trim() : undefined;
        const archived = Boolean(row.archived || row.metadata?.archived);
        const rawTitle = [row.annotations?.title, row.title, row.metadata?.title]
          .find(v => typeof v === 'string' && v.trim());
        result.set(row.id, {
          state: row.state?.runState,
          createdAt: Date.parse(row.metadata?.createTime),
          title: rawTitle ? rawTitle.trim().slice(0, 100) : undefined,
          ...(projectId ? { projectId } : {}),
          ...(archived ? { archived: true } : {}),
        });
      }
      if (!nextPageToken) { result.complete = true; return result; }
      if (nextPageToken === pageToken) break;
      pageToken = nextPageToken;
    }
    return result.size ? result : null;
  } catch { return null; }
}

export function createUsageMonitor({ brain = BRAIN, quota = readQuotaConnection, liveStates = readLiveStates, pacePath, incrementalMinSize = INCREMENTAL_MIN_SIZE, incrementalMaxRows = MAX_INCREMENTAL_ROWS } = {}) {
  const files = new Map();
  const refreshQuota = createQuotaMonitor(quota);
  const tracker = readPaceHistory(pacePath).then(createPaceTracker);
  let savedQuota;
  let previousStates = {};
  let recentActive = new Map(); // id -> ticks remaining to keep title in snapshot after finishing
  return {
    async refresh(now = Date.now()) {
      const directories = await readdir(brain, { withFileTypes: true }).catch(() => null);
      const liveRequest = liveStates();
      if (directories) {
        const ids = new Set(directories.filter(entry => entry.isDirectory() && ID.test(entry.name)).map(entry => entry.name));
        for (const id of files.keys()) if (!ids.has(id)) files.delete(id);
        const calendarStart = localDay(calendarStartFor(now));
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const hot = [];
        for (const id of ids) {
          try {
            const file = await readTranscript(join(brain, id, LOG), files.get(id), now, calendarStart, timeZone, incrementalMinSize, incrementalMaxRows);
            if (!file) continue;
            if (file.summary.recent.at(-1)?.time < now - RECENT_WINDOW) file.summary.recent = [];
            if (file.summary.lastOutput.at(-1)?.time < now - RATE_WINDOW) file.summary.lastOutput = [];
            if (file.rows && !isHotConversation(file.summary, now)) {
              files.set(id, dropIncrementalCache(file));
            } else {
              files.set(id, file);
              if (file.rows) hot.push([id, file.summary.lastActivity]);
            }
          } catch (error) {
            if (error.code === 'ENOENT') files.delete(id);
          }
        }
        if (hot.length > MAX_HOT_FILES) {
          hot.sort((a, b) => a[1] - b[1]);
          for (const [id] of hot.slice(0, hot.length - MAX_HOT_FILES)) {
            files.set(id, dropIncrementalCache(files.get(id)));
          }
        }
      }
      const result = summarize(files, now, await liveRequest, recentActive.keys());
      const turnEnded = Object.keys(previousStates).some(id => ['working', 'stalled', 'waiting', 'approval'].includes(previousStates[id]) && !result.states[id]);
      for (const [id, ttl] of [...recentActive]) {
        if (ttl <= 1) recentActive.delete(id);
        else recentActive.set(id, ttl - 1);
      }
      for (const id of Object.keys(previousStates)) {
        if (!result.states[id]) recentActive.set(id, 3);
      }
      for (const id of Object.keys(result.states)) recentActive.set(id, 3);
      previousStates = result.states;
      const response = await refreshQuota(now, turnEnded);
      const rawQuota = response?.groups ? response : response?.quota ?? null;
      const annotatePace = await tracker;
      const quota = annotatePace(rawQuota, now);
      if (rawQuota && rawQuota !== savedQuota) {
        savedQuota = rawQuota;
        await writePaceHistory(pacePath, annotatePace.snapshot()).catch(() => { savedQuota = undefined; });
      }
      return { ...result, quota,
        quotaConnection: response?.connection ?? (response?.groups ? 'connected' : 'unavailable'),
        quotaSource: response?.source ?? null, available: Boolean(directories) };
    },
  };
}
