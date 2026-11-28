// Minimal, dependency-free CDP discovery + session client (Node >= 22: global WebSocket).
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export function profileCandidates(env = process.env, platform = process.platform, home = homedir()) {
  const list = [];
  if (env.TAU_SKIN_PROFILE) list.push(env.TAU_SKIN_PROFILE);
  if (platform === 'darwin') list.push(join(home, 'Library', 'Application Support', 'Antigravity'));
  else if (platform === 'win32') list.push(join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'Antigravity'));
  else list.push(join(env.XDG_CONFIG_HOME || join(home, '.config'), 'Antigravity'));
  return list;
}

export function parsePortFile(text) {
  if (typeof text !== 'string' || text.length > 1024) return null;
  const port = Number(text.split(/\r?\n/)[0].trim());
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
}

export async function findDebugPort(candidates = profileCandidates()) {
  for (const dir of candidates) {
    try {
      const port = parsePortFile(await readFile(join(dir, 'DevToolsActivePort'), 'utf8'));
      if (port) return { port, profile: dir };
    } catch { /* try next */ }
  }
  return null;
}

/** Only the App's own UI: top-level pages served from loopback, never built-in browser tabs or webviews. */
export function isAppTarget(target, port) {
  try {
    const page = new URL(target.url);
    const ws = new URL(target.webSocketDebuggerUrl);
    return target.type === 'page'
      && ['http:', 'https:'].includes(page.protocol) && LOOPBACK.has(page.hostname)
      && ws.protocol === 'ws:' && LOOPBACK.has(ws.hostname) && Number(ws.port) === port;
  } catch { return false; }
}

export function jsonGet(port, path, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, method: 'GET' }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => { body += c; if (body.length > 1 << 20) req.destroy(new Error('response too large')); });
      res.on('end', () => {
        try { if (res.statusCode !== 200) throw new Error(`HTTP ${res.statusCode}`); resolve(JSON.parse(body)); }
        catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs, () => req.destroy(new Error('timeout')));
    req.end();
  });
}

export async function listAppTargets(port) {
  const targets = await jsonGet(port, '/json/list');
  if (!Array.isArray(targets)) throw new Error('invalid /json/list');
  return targets.filter(t => isAppTarget(t, port));
}

export class CdpSession {
  constructor(wsUrl, { onEvent = () => {}, onClose = () => {}, timeoutMs = 5000 } = {}) {
    this.wsUrl = wsUrl; this.onEvent = onEvent; this.onClose = onClose; this.timeoutMs = timeoutMs;
    this.nextId = 1; this.pending = new Map(); this.closed = false;
  }
  open() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.onopen = () => resolve(this);
      ws.onerror = () => reject(new Error('websocket error'));
      ws.onclose = () => {
        this.closed = true;
        for (const { reject: r, timer } of this.pending.values()) { clearTimeout(timer); r(new Error('closed')); }
        this.pending.clear();
        this.onClose();
      };
      ws.onmessage = ev => {
        let msg; try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: ok, reject: bad, timer } = this.pending.get(msg.id);
          clearTimeout(timer); this.pending.delete(msg.id);
          msg.error ? bad(new Error(msg.error.message)) : ok(msg.result);
        } else if (msg.method) this.onEvent(msg);
      };
    });
  }
  send(method, params = {}, sessionId, timeoutMs = this.timeoutMs) {
    if (this.closed) return Promise.reject(new Error('closed'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} timeout`)); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  close() { try { this.ws?.close(); } catch {} }
}
