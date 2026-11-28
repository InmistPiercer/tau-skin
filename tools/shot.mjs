#!/usr/bin/env node
// Optional reversible App action, then a local renderer screenshot.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { CdpSession, findDebugPort, listAppTargets } from '../sidecars/injector/cdp.mjs';

const { values, positionals } = parseArgs({
  options: { clip: { type: 'string' }, target: { type: 'string' } }, allowPositionals: true,
});
const [name = 'shot', js, wait = '600'] = positionals;
if (positionals.length > 3 || !/^[\w.-]+$/.test(name) || !/^\d+$/.test(wait) || Number(wait) > 20_000) {
  throw new Error('Usage: shot.mjs [--target URL-substring] [--clip x,y,w,h] [name] [JS] [waitMs]');
}
let clip;
if (values.clip !== undefined) {
  const parts = values.clip.split(',');
  const [x, y, width, height] = parts.map(Number);
  if (parts.length !== 4 || parts.some(part => !part.trim()) || ![x,y,width,height].every(Number.isFinite)
    || x < 0 || y < 0 || width <= 0 || height <= 0) throw new Error('Clip must be x,y,width,height in CSS pixels');
  clip = { x, y, width, height, scale: 1 };
}
const found = await findDebugPort();
if (!found) throw new Error('No DevToolsActivePort. Open Antigravity via the Tau launcher first.');
const target = (await listAppTargets(found.port)).find(page => !values.target || page.url.includes(values.target));
if (!target) throw new Error('No matching Antigravity App renderer');
const session = await new CdpSession(target.webSocketDebuggerUrl, { timeoutMs: 20000 }).open();
try {
  if (js) {
    const result = await session.send('Runtime.evaluate', { expression: js, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  }
  await new Promise(resolve => setTimeout(resolve, Number(wait)));
  const shot = await session.send('Page.captureScreenshot', { format: 'jpeg', quality: 82, ...(clip ? { clip } : {}) });
  const out = join(dirname(fileURLToPath(import.meta.url)), 'out', 'shots');
  await mkdir(out, { recursive: true });
  const file = join(out, name + '.jpg');
  await writeFile(file, Buffer.from(shot.data, 'base64'));
  console.log('saved', file);
} finally { session.close(); }
