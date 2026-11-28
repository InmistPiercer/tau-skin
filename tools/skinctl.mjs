#!/usr/bin/env node
// tau-skin control: node tools/skinctl.mjs on|off|reload|status|palette <acid|industrial|polar|cmyk>|mode <host|dark|light>|motion <full|calm>
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const DATA_DIR = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR
  || join(homedir(), '.gemini', 'antigravity', 'sidecar_data', 'tau-skin', 'injector', 'data');
const CONTROL = join(DATA_DIR, 'control.json');
const STATUS = join(DATA_DIR, 'status.json');
const ALLOWED = { palette: ['acid', 'industrial', 'polar', 'cmyk'], mode: ['host', 'dark', 'light'], motion: ['full', 'calm'] };

const read = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
async function write(control) {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(CONTROL + '.tmp', JSON.stringify(control, null, 2));
  await rename(CONTROL + '.tmp', CONTROL);
}

const [cmd, arg] = process.argv.slice(2);
const control = await read(CONTROL, { enabled: true, nonce: 0, prefs: null });
switch (cmd) {
  case 'on':
    control.enabled = true;
    control.prefs = { ...(control.prefs || {}), enabled: true };
    control.prefPatch = { enabled:true };
    control.nonce = (control.nonce || 0) + 1;
    await write(control);
    break;
  case 'off':
    control.enabled = false;
    if (control.prefs) control.prefs = { ...control.prefs, enabled: false };
    control.prefPatch = null;
    control.nonce = (control.nonce || 0) + 1;
    await write(control);
    break;
  case 'reload': control.prefPatch = null; control.nonce = (control.nonce || 0) + 1; await write(control); break;
  case 'palette': case 'mode': case 'motion':
    if (!ALLOWED[cmd].includes(arg)) { console.error(`${cmd} must be one of: ${ALLOWED[cmd].join(', ')}`); process.exit(2); }
    control.prefs = { ...(control.prefs || {}), [cmd]: arg }; control.prefPatch = { [cmd]:arg }; control.nonce = (control.nonce || 0) + 1; await write(control); break;
  case 'status': case undefined: break;
  default: console.error('usage: skinctl on|off|reload|status|palette X|mode X|motion X'); process.exit(2);
}
console.log(JSON.stringify({ control, status: await read(STATUS, null), dataDir: DATA_DIR }, null, 2));
