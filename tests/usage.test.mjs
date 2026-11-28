import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createUsageMonitor, localDay, projectTranscriptRow, readLiveStates, readOfficialQuota, summarize } from '../sidecars/injector/usage.mjs';

const id = '00000000-0000-4000-8000-000000000001';
const now = new Date('2026-11-25T12:00:00');
const row = (index, offset = 0, extra = {}) => ({
  step_index: index, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE',
  created_at: new Date(+now - offset).toISOString(),
  input_tokens: 30, cache_read_tokens: 70, output_tokens: 10, ...extra,
});

test('projects only allowlisted top-level fields and ignores content and nested lookalikes', () => {
  const expected = row(1);
  assert.deepEqual(projectTranscriptRow(JSON.stringify({
    ...expected, content: 'secret \"input_tokens\": 987654', thinking: '/private/', tool_calls: [{ input_tokens: 999 }],
  })), expected);
  assert.equal(projectTranscriptRow('{"step_index":1'), null);
  assert.equal(projectTranscriptRow('{"step_index":1} extra'), null);
});

test('reads appends, does not count a partial row, and handles file rewrites and duplicate step indices', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'tau-tests-'));
  t.after(() => rm(brain, { recursive: true, force: true }));
  const logs = join(brain, id, '.system_generated', 'logs');
  await mkdir(logs, { recursive: true });
  const path = join(logs, 'transcript.jsonl');
  const a = JSON.stringify(row(1, 30_000));
  const b = JSON.stringify(row(2, 10_000, { output_tokens: 20 }));
  await writeFile(path, a + '\n' + b.slice(0, -10));
  let quotaPolls = 0;
  const monitor = createUsageMonitor({ brain, quota: async () => (++quotaPolls, null), liveStates: async () => null });
  const first = await monitor.refresh(+now);
  assert.equal(first.today.cache, 70);
  assert.equal(first.quota, null);
  await appendFile(path, b.slice(-10) + '\n');
  const second = await monitor.refresh(+now + 3000);
  assert.deepEqual(second.today, { day: localDay(now), input: 60, cache: 140, output: 30 });
  assert.equal(second.days.length, 126);
  assert.equal(second.top[0].total, 230);
  assert.equal(second.rates[id], 1);
  const updated = row(2, 10_000, { input_tokens: 3, cache_read_tokens: 7, output_tokens: 1 });
  await writeFile(path, [a, b, JSON.stringify(updated)].join('\n'));
  const third = await monitor.refresh(+now + 6000);
  assert.equal(third.today.cache, 77);
  assert.equal(quotaPolls, 1);
  await writeFile(path, JSON.stringify(row(1, 0, { input_tokens: 99 })));
  const fourth = await monitor.refresh(+now + 9000);
  assert.equal(fourth.today.input, 99);
  await rm(path);
  assert.equal((await monitor.refresh(+now + 12_000)).top.length, 0);
});

test('uses complete model rows, predicts only explicit run and approval statuses, and prefers live idle', () => {
  const rows = new Map([
    [1, row(1, 600_000)],
    [2, row(2, 500_000, { status: 'RUNNING' })],
  ]);
  let output = summarize(new Map([[id, { rows }]]), +now);
  assert.equal(output.today.input, 30);
  assert.equal(output.running, 1);
  assert.equal(output.alerts[0].kind, 'stalled');
  output = summarize(new Map([[id, { rows }]]), +now, new Map([[id, 'RUN_STATE_IDLE']]));
  assert.equal(output.running, 0);
  rows.set(3, row(3, 21_000, { status: 'WAITING_FOR_APPROVAL' }));
  output = summarize(new Map([[id, { rows }]]), +now);
  assert.equal(output.waiting, 1);
  assert.deepEqual(output.alerts, [{ id, kind: 'approval', seconds: 21 }]);
});

test('quota only uses explicitly identified percentages and returns null for missing or unknown agy output', async () => {
  const run = async (name, args) => {
    assert.equal(name, 'agy');
    assert.deepEqual(args, ['-p', '/usage', '--output-format', 'json']);
    return { stdout: JSON.stringify({ modelGroups: [{ name: 'Model A', fiveHour: { remainingPercent: 0 }, weekly: { remainingPercent: 89 } }] }) };
  };
  assert.deepEqual(await readOfficialQuota(run), { groups: [{
    name: 'Model A', fiveHour: { remaining: 0, resetAt: null }, weekly: { remaining: 89, resetAt: null },
  }] });
  assert.equal(await readOfficialQuota(async () => { throw new Error('ENOENT'); }), null);
  assert.equal(await readOfficialQuota(async () => ({ stdout: '{"remaining":0.7}' })), null);
  assert.equal(await readLiveStates({ ANTIGRAVITY_LS_ADDRESS: 'example.com:1234', ANTIGRAVITY_CSRF_TOKEN: 'test' }), null);
});

test('estimates context from input and cache using the verified App catalog and labelled estimates', async () => {
  const { contextMetrics, recentRate } = await import('../sidecars/injector/usage.mjs');
  assert.deepEqual(contextMetrics({ model: 'gemini-4-neon-xhigh', input_tokens: 1000, cache_read_tokens: 8000 }),
    { model: 'gemini-4-neon-xhigh', tokens: 9000, capacity: 512000 });
  assert.deepEqual(contextMetrics({ model: 'claude-opus-5-5-medium', input_tokens: 1000 }),
    { tokens: 1000, model: 'claude-opus-5-5-medium', capacity: 1000000, estimated: true });
  assert.equal(contextMetrics({ model: 'constructor', input_tokens: 1000 }).capacity, null);
  assert.equal(recentRate([{time: 0, tokens: 30}, {time: 2000, tokens: 200}]), 100);
  assert.equal(recentRate([{time: 0, tokens: 30}, {time: 400, tokens: 200}]), null);
});

test('quota polls every minute or on turn completion with a small debounce', async () => {
  const { createQuotaMonitor } = await import('../sidecars/injector/quota.mjs');
  let calls = 0;
  const refresh = createQuotaMonitor(async () => ++calls);
  assert.equal(await refresh(0, false), 1);
  assert.equal(await refresh(1000, true), 1);
  assert.equal(await refresh(60000, false), 2);
  assert.equal(await refresh(68000, true), 3);
});

test('shows a local-day home count only for a complete set of conversation creation times', () => {
  const metadata = new Map([
    [id, { createdAt: +now - 60000 }],
    ['other', { createdAt: +now - 86400000 }],
  ]);
  assert.equal(summarize(new Map(), +now, metadata).todayCount, null);
  metadata.complete = true;
  assert.equal(summarize(new Map(), +now, metadata).todayCount, 1);
  metadata.set('unknown', { createdAt: NaN });
  assert.equal(summarize(new Map(), +now, metadata).todayCount, null);
});

test('quota connection distinguishes command absence, other failures and usable output', async () => {
  const { readQuotaConnection } = await import('../sidecars/injector/quota.mjs');
  assert.deepEqual(await readQuotaConnection(async () => { throw Object.assign(new Error(), { code: 'ENOENT' }); }),
    { quota: null, connection: 'missing' });
  assert.deepEqual(await readQuotaConnection(async () => ({ stdout: '{"groups":[]}' })),
    { quota: null, connection: 'unavailable' });
  const online = await readQuotaConnection(async () => ({ stdout: '{"groups":[{"weekly":{"remainingPercent":0}}]}' }));
  assert.equal(online.connection, 'connected');
  assert.equal(online.quota.groups[0].weekly.remaining, 0);
});

test('local quota summary maps bucket families and fractions like the App, and falls back to agy', async () => {
  const { quotaFromSummary, readLocalQuota, readQuotaConnection } = await import('../sidecars/injector/quota.mjs');
  const reset = '2030-01-01T05:00:00Z';
  const summary = { response: { groups: [
    { displayName: 'Gemini', buckets: [{ bucketId: 'gemini-5h', remainingFraction: 0.74, resetTime: reset }, { bucketId: 'gemini-weekly', remainingFraction: 0.88 }] },
    { displayName: 'Claude & GPT', buckets: [{ bucketId: '3p-5h', remainingFraction: '0.18' }, { bucketId: '3p-weekly', remainingFraction: null }] },
    { displayName: 'Broken', buckets: [{ bucketId: 'x-5h', remainingFraction: 7 }] },
  ] } };
  const quota = quotaFromSummary(summary, 0);
  assert.equal(quota.groups.length, 2);
  assert.deepEqual(quota.groups[0], { id: 'gemini', name: 'Gemini', fiveHour: { remaining: 74, resetAt: Date.parse(reset) }, weekly: { remaining: 88, resetAt: null } });
  assert.equal(quota.groups[1].weekly, null, 'missing fraction is not an empty tank');
  assert.equal(quotaFromSummary({ buckets: [{ bucketId: 'gemini-5h', remainingFraction: 0.5 }] }).groups[0].fiveHour.remaining, 50);

  assert.equal(await readLocalQuota({ ANTIGRAVITY_LS_ADDRESS: 'example.com:1', ANTIGRAVITY_CSRF_TOKEN: 't' }, async () => { throw new Error('must not fetch'); }), null);
  let request;
  const env = { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5555', ANTIGRAVITY_CSRF_TOKEN: 'tok' };
  const fetchImpl = async (url, init) => { request = { url, init }; return { ok: true, json: async () => summary }; };
  const local = await readQuotaConnection(async () => { throw new Error('agy must not run'); }, env, fetchImpl);
  assert.equal(local.source, 'local');
  assert.match(request.url, /^http:\/\/127\.0\.0\.1:5555\/exa\.language_server_pb\.LanguageServerService\/RetrieveUserQuotaSummary$/);
  assert.equal(request.init.headers['x-codeium-csrf-token'], 'tok');
  const fallback = await readQuotaConnection(async () => ({ stdout: '{"groups":[{"weekly":{"remainingPercent":40}}]}' }), env, async () => ({ ok: false }));
  assert.equal(fallback.source, 'agy');
});

test('pace projects when a window runs dry and resets its series on a new window', async () => {
  const { createPaceTracker } = await import('../sidecars/injector/quota.mjs');
  const annotate = createPaceTracker();
  const hour = 3600_000, start = 1_000_000_000_000, resetAt = start + 5 * hour;
  const at = (t, remaining) => annotate({ groups: [{ id: 'g', name: 'G', fiveHour: { remaining, resetAt } }] }, t).groups[0].fiveHour.pace;
  at(start + hour, 80);
  const fast = at(start + hour + 30 * 60_000, 60);           // 20 points in 30 min → empty in 1.5 h, before reset
  assert.equal(fast.verdict, 'exhaust');
  assert.ok(Math.abs(fast.emptyAt - (start + 3 * hour)) < 60_000);
  assert.equal(fast.samples.length, 2);
  const fresh = annotate({ groups: [{ id: 'g', name: 'G', fiveHour: { remaining: 99, resetAt: resetAt + 5 * hour } }] }, resetAt + hour).groups[0].fiveHour.pace;
  assert.equal(fresh.samples.length, 1, 'a new window starts a new series');
  assert.equal(fresh.verdict, 'ok');
});

test('quota pace restores current-window samples and ignores expired buckets', async t => {
  const { readPaceHistory, writePaceHistory, createPaceTracker } = await import('../sidecars/injector/quota.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'tau-pace-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'quota-pace.json');
  const n = Date.now();
  const active = { t:n - 360_000, remaining:85, resetAt:n + 3_600_000 };
  await writePaceHistory(path, { 'gemini:fiveHour':[active], expired:[{ ...active, resetAt:n }] });
  const state = await readPaceHistory(path, n);
  assert.deepEqual(state, { 'gemini:fiveHour':[active] });
  const tracker = createPaceTracker(state);
  const quota = { groups:[{ id:'gemini', fiveHour:{ remaining:80, resetAt:active.resetAt } }] };
  assert.equal(tracker(quota, n).groups[0].fiveHour.pace.samples.length, 2);
  assert.equal(tracker(quota, n + 30_000).groups[0].fiveHour.pace.samples.length, 2);
  tracker(quota, active.resetAt);
  assert.deepEqual(tracker.snapshot(), {});
});

test('picks up an older rewrite when the same transcript also grows', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'tau-rewrite-'));
  t.after(() => rm(brain, { recursive:true, force:true }));
  const logs = join(brain, id, '.system_generated', 'logs');
  await mkdir(logs, { recursive:true });
  const path = join(logs, 'transcript.jsonl');
  const records = Array.from({ length:30 }, (_, index) =>
    row(index, 0, { input_tokens:10, content:'x'.repeat(540) }));
  const write = () => writeFile(path, records.map(record => JSON.stringify(record)).join('\n') + '\n');
  const monitor = () => createUsageMonitor({ brain, quota:async () => null, liveStates:async () => null });
  await write();
  const warm = monitor();
  assert.equal((await warm.refresh(+now)).today.input, 300);
  records[4].input_tokens = 90;
  records.push(row(30, 0, { input_tokens:10 }));
  await write();
  assert.equal((await warm.refresh(+now)).today.input, 390);
  assert.equal((await monitor().refresh(+now)).today.input, 390);
});

test('cached conversation totals preserve elapsed windows and include future-dated rows when due', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'tau-window-'));
  t.after(() => rm(brain, { recursive:true, force:true }));
  const logs = join(brain, id, '.system_generated', 'logs');
  await mkdir(logs, { recursive:true });
  const hour = 3600000, minute = 60000;
  const records = [
    row(1, 5 * hour, { input_tokens:11 }),
    row(2, 5 * hour - minute, { input_tokens:12 }),
    row(3, 5 * minute, { output_tokens:30 }),
    row(4, 4 * minute, { output_tokens:60 }),
    row(5, -2 * minute, { input_tokens:99, output_tokens:120 }),
  ];
  await writeFile(join(logs, 'transcript.jsonl'), records.map(record => JSON.stringify(record)).join('\n'));
  const monitor = createUsageMonitor({ brain, quota:async () => null, liveStates:async () => null });
  const raw = new Map([[id, { rows:new Map(records.map(record => [record.step_index, record])) }]]);
  for (const time of [+now, +now + minute, +now + 2 * minute, +now + 7 * hour, +now]) {
    const actual = await monitor.refresh(time);
    const expected = summarize(raw, time);
    for (const key of ['today', 'days', 'fiveHours', 'week', 'allTime', 'rates', 'contexts', 'top']) {
      assert.deepEqual(actual[key], expected[key], key);
    }
  }
});

test('weekly pace ignores short bursts and preserves history across minor resetAt jitter', async () => {
  const { createPaceTracker } = await import('../sidecars/injector/quota.mjs');
  const annotate = createPaceTracker();
  const hour = 3600_000, day = 24 * hour;
  const start = 1_000_000_000_000, resetAt = start + 7 * day;
  const sample = (t, remaining, reset = resetAt) =>
    annotate({ groups: [{ id: 'g', name: 'G', weekly: { remaining, resetAt: reset } }] }, t).groups[0].weekly.pace;

  // 1 day into a 7-day window: a 30-min 4% burst should not project weekly exhaustion from 94% remaining.
  sample(start + day, 98, resetAt);
  const burst = sample(start + day + 30 * 60_000, 94, resetAt + 2_000); // +2s server clock jitter
  assert.equal(burst.samples.length, 2, 'minor resetAt jitter keeps pace history');
  assert.equal(burst.verdict, 'ok', 'short burst falls back to weekly average instead of false exhaust');
});

test('large-file incremental mode verifies full prefix SHA-256 on appends and catches mid-file rewrites', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'tau-large-'));
  t.after(() => rm(brain, { recursive: true, force: true }));
  const logs = join(brain, id, '.system_generated', 'logs');
  await mkdir(logs, { recursive: true });
  const path = join(logs, 'transcript.jsonl');
  const records = Array.from({ length: 12 }, (_, i) => row(i + 1, (12 - i) * 1000, { input_tokens: 100, content: 'x'.repeat(120) }));
  const write = () => writeFile(path, records.map(r => JSON.stringify(r)).join('\n') + '\n');
  await write();

  const monitor = createUsageMonitor({ brain, quota: async () => null, liveStates: async () => null, incrementalMinSize: 256 });
  assert.equal((await monitor.refresh(+now)).today.input, 1200);

  // Pure append uses verified prefix fast path.
  records.push(row(13, 0, { input_tokens: 50 }));
  await appendFile(path, JSON.stringify(records.at(-1)) + '\n');
  assert.equal((await monitor.refresh(+now + 1000)).today.input, 1250);

  // Same-length mid-file mutation + append triggers SHA-256 mismatch and full re-read.
  records[4] = { ...records[4], input_tokens: 180 };
  records.push(row(14, 0, { input_tokens: 20 }));
  await write();
  assert.equal((await monitor.refresh(+now + 2000)).today.input, 1350);
});

test('usage remains exact after a conversation passes the incremental cache limit', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'tau-cache-cap-'));
  t.after(() => rm(brain, { recursive:true, force:true }));
  const logs = join(brain, id, '.system_generated', 'logs');
  await mkdir(logs, { recursive:true });
  const path = join(logs, 'transcript.jsonl');
  const monitor = createUsageMonitor({
    brain, quota:async () => null, liveStates:async () => null, incrementalMinSize:1, incrementalMaxRows:2,
  });
  const line = (step, input_tokens) => JSON.stringify(row(step, 0, { input_tokens }));
  await writeFile(path, [line(1, 100), line(2, 200), ''].join('\n'));
  assert.equal((await monitor.refresh(+now)).today.input, 300);

  // Replacing a step in an append and carrying a complete, unterminated line must not duplicate either row.
  await appendFile(path, [line(2, 250), line(3, 50)].join('\n'));
  assert.equal((await monitor.refresh(+now + 1000)).today.input, 400);
  await appendFile(path, ['', line(4, 50), ''].join('\n'));
  assert.equal((await monitor.refresh(+now + 2000)).today.input, 450);
  await appendFile(path, line(1, 120) + '\n');
  assert.equal((await monitor.refresh(+now + 3000)).today.input, 470);
});

test('allTime accumulates history beyond the 18-week calendar window and projectCounts counts non-archived projects', async t => {
  const dayMs = 24 * 3600_000;
  const oldRow = row(1, 200 * dayMs, { input_tokens: 500, cache_read_tokens: 1500, output_tokens: 200 });
  const weekRow = row(2, 2 * dayMs, { input_tokens: 40, cache_read_tokens: 60, output_tokens: 10 });
  const todayRow = row(3, 60_000, { input_tokens: 30, cache_read_tokens: 70, output_tokens: 20 });
  const pendingRow = row(4, 30_000, { status: 'RUNNING', input_tokens: 999, cache_read_tokens: 999, output_tokens: 999 });
  const futureRow = row(5, -60_000, { input_tokens: 888, cache_read_tokens: 888, output_tokens: 888 });

  const id2 = '00000000-0000-4000-8000-000000000002';
  const id3 = '00000000-0000-4000-8000-000000000003';
  const id4 = '00000000-0000-4000-8000-000000000004';
  const id5 = '00000000-0000-4000-8000-000000000005';
  const id6 = '00000000-0000-4000-8000-000000000006';

  const files = new Map([
    [id, { rows: new Map([[1, oldRow], [2, weekRow], [3, todayRow], [4, pendingRow], [5, futureRow]]) }],
  ]);
  const liveStates = new Map([
    [id, { state: 'RUN_STATE_IDLE', createdAt: +now - 60_000, projectId: 'proj-alpha', archived: false }],
    [id2, { state: 'RUN_STATE_RUNNING', createdAt: +now - 120_000, projectId: 'proj-alpha' }],
    [id3, { state: 'RUN_STATE_IDLE', createdAt: +now - 180_000, projectId: 'proj-archived', archived: true }],
    [id4, { state: 'RUN_STATE_IDLE', createdAt: +now - 240_000, projectId: 'proj-beta' }],
    [id5, { state: 'RUN_STATE_IDLE', createdAt: +now - 300_000 }],
    [id6, 'RUN_STATE_IDLE'],
  ]);

  const partial = summarize(files, +now, liveStates);
  assert.equal(partial.projectCountsComplete, false);
  assert.deepEqual(partial.projectCounts, {});
  assert.equal(partial.states[id2], 'working', 'partial pages still report run state');
  liveStates.complete = true;
  const out = summarize(files, +now, liveStates);
  assert.equal(out.projectCountsComplete, true);
  assert.deepEqual(out.allTime, { input: 570, cache: 1630, output: 230 });
  assert.deepEqual(out.today, { day: localDay(now), input: 30, cache: 70, output: 20 });
  assert.deepEqual(out.week, { input: 70, cache: 130, output: 30 });
  const daysTotal = out.days.reduce((s, d) => ({
    input: s.input + d.input, cache: s.cache + d.cache, output: s.output + d.output,
  }), { input: 0, cache: 0, output: 0 });
  assert.deepEqual(daysTotal, { input: 70, cache: 130, output: 30 }, '18-week calendar excludes >18w rows');
  assert.deepEqual(out.projectCounts, { 'proj-alpha': 2, 'proj-beta': 1 }, 'archived and projectless entries excluded');

  // Also verify end-to-end through createUsageMonitor reading from disk transcripts.
  const brain = await mkdtemp(join(tmpdir(), 'tau-alltime-'));
  t.after(() => rm(brain, { recursive: true, force: true }));
  const logs = join(brain, id, '.system_generated', 'logs');
  await mkdir(logs, { recursive: true });
  await writeFile(join(logs, 'transcript.jsonl'), [oldRow, todayRow].map(r => JSON.stringify(r)).join('\n') + '\n');
  const monitor = createUsageMonitor({ brain, quota: async () => null, liveStates: async () => liveStates });
  const disk = await monitor.refresh(+now);
  assert.deepEqual(disk.allTime, { input: 530, cache: 1570, output: 220 });
  assert.deepEqual(disk.today, { day: localDay(now), input: 30, cache: 70, output: 20 });
  assert.deepEqual(disk.projectCounts, { 'proj-alpha': 2, 'proj-beta': 1 });
});

test('summarize emits titles for active/recently-ended conversations and flags non-user subagent IDs', () => {
  const activeId = '00000000-0000-4000-8000-000000000011';
  const endedId = '00000000-0000-4000-8000-000000000012';
  const subagentId = '00000000-0000-4000-8000-000000000013';
  const files = new Map([
    [subagentId, { rows: new Map([[1, row(1, 10_000, { status: 'RUNNING' })]]) }],
  ]);
  const liveStates = new Map([
    [activeId, { state: 'RUN_STATE_RUNNING', title: '支付网关幂等改造', createdAt: +now - 60_000 }],
    [endedId, { state: 'RUN_STATE_IDLE', title: '限流中间件重构', createdAt: +now - 120_000 }],
  ]);
  liveStates.complete = true;
  const out = summarize(files, +now, liveStates, [endedId]);
  assert.equal(out.titles[activeId], '支付网关幂等改造');
  assert.equal(out.titles[endedId], '限流中间件重构');
  assert.ok(out.hiddenIds.includes(subagentId), 'subagent absent from complete liveStates is flagged hidden');
  assert.ok(!out.hiddenIds.includes(endedId));
});
