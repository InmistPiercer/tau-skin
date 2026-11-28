import { readFile, rename, writeFile } from 'node:fs/promises';

export const PREFERENCE_BINDING = '__tauSavePreferences';
const choices = {
  palette: ['acid', 'industrial', 'polar', 'cmyk'],
  mode: ['host', 'dark', 'light'],
  motion: ['full', 'calm'],
};

export function parsePreferenceRecord(text) {
  if (typeof text !== 'string' || text.length > 1024) return null;
  try {
    const { prefs, updatedAt, nonce } = JSON.parse(text);
    if (!Number.isSafeInteger(updatedAt) || updatedAt < 1 || typeof prefs?.enabled !== 'boolean' ||
        (nonce !== null && (typeof nonce !== 'string' || !/^\d{1,20}$/.test(nonce)))) return null;
    const motion = prefs.motion === undefined ? 'full' : prefs.motion === 'off' ? 'calm' : prefs.motion;
    const normalized = { palette: prefs.palette, mode: prefs.mode, motion };
    if (!Object.entries(choices).every(([key, values]) => values.includes(normalized[key]))) return null;
    return { prefs:{ ...normalized, enabled: prefs.enabled }, updatedAt, nonce };
  } catch { return null; }
}

export async function readPreferences(path) {
  try { return parsePreferenceRecord(await readFile(path, 'utf8')); } catch { return null; }
}

export async function writePreferences(path, record) {
  const temporary = path + '.tmp';
  await writeFile(temporary, JSON.stringify(record) + '\n', { mode:0o600 });
  await rename(temporary, path);
}
