#!/usr/bin/env node
import { mkdir, mkdtemp, rename } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { name, ownsLauncher } from './install-launcher.mjs';

const dest = join(process.argv[2] || join(homedir(), 'Applications'), name);
if (!await ownsLauncher(dest)) {
  console.log('Tau launcher is already absent.');
} else {
  const trash = join(homedir(), '.Trash');
  await mkdir(trash, { recursive: true });
  const slot = await mkdtemp(join(trash, 'Tau-launcher-'));
  await rename(dest, join(slot, name));
  console.log('Moved the Tau launcher to Trash.');
}
