#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { cp, lstat, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'Antigravity (Tau).app';
export const identifier = 'local.tauskin.antigravity-launcher';
const source = fileURLToPath(new URL('./Antigravity (Tau).app/', import.meta.url));

export async function ownsLauncher(path) {
  const info = await lstat(path).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  if (!info) return false;
  if (!info.isDirectory()) throw new Error('The launcher path is not a regular app bundle.');
  let existing;
  try {
    existing = execFileSync('/usr/bin/plutil', ['-extract','CFBundleIdentifier','raw',join(path,'Contents','Info.plist')],
      { encoding: 'utf8', stdio: ['ignore','pipe','ignore'] }).trim();
  } catch { throw new Error('Could not identify the app bundle.'); }
  if (existing !== identifier) throw new Error('The app bundle belongs to a different launcher.');
  return true;
}

export async function install(applications = join(homedir(), 'Applications')) {
  await mkdir(applications, { recursive: true });
  const dest = join(applications, name);
  const stage = await mkdtemp(join(applications, '.tau-launcher-'));
  const staged = join(stage, name);
  const backup = join(stage, 'previous.app');
  let moved = false;
  try {
    await cp(source, staged, { recursive: true, errorOnExist: true, force: false });
    if (await ownsLauncher(dest)) { await rename(dest, backup); moved = true; }
    try { await rename(staged, dest); }
    catch (error) {
      if (moved) await rename(backup, dest);
      moved = false;
      throw error;
    }
    moved = false;
    return dest;
  } finally {
    // Keep the original in the staging directory if restoration itself fails.
    if (!moved) await rm(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) console.log(await install(process.argv[2]));
