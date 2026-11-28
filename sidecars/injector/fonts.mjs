import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const fontFiles = [
  ['Tau Interface', 'archivo-ui.woff2', '100 900'],
  ['Tau Label', 'spacemono.woff2', '700'],
  ['Tau Data', 'jetbrainsmono.woff2', '100 800'],
  ['Tau Wide', 'archivo-x800.woff2', '800'],
];

export async function loadFonts(skinDir) {
  return Promise.all(fontFiles.map(async ([family, file, weight]) => ({
    family, weight, data: (await readFile(join(skinDir, 'fonts', file))).toString('base64'),
  })));
}

function installTauFonts(fonts) {
  const started = performance.now();
  const faces = [];
  let disposed = false;
  const loaded = Promise.allSettled(fonts.map(async ({ family, weight, data }) => {
    const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(data) : Uint8Array.from(atob(data), char => char.charCodeAt(0));
    const face = new FontFace(family, bytes.buffer, { weight });
    await face.load();
    if (!disposed) {
      document.fonts.add(face);
      faces.push(face);
    }
    return family;
  }));
  const ready = loaded.then(async results => {
    const loadMs = performance.now() - started;
    if (!disposed && document.visibilityState === 'visible') await new Promise(resolve => {
      const timeout = setTimeout(resolve, 1000);
      requestAnimationFrame(() => { clearTimeout(timeout); resolve(); });
    });
    return {
      loaded: results.filter(test => test.status === 'fulfilled').map(test => test.value),
      failed: results.filter(test => test.status === 'rejected').length,
      loadMs: Math.round(loadMs),
      frameMs: Math.round(performance.now() - started),
    };
  });
  return { loaded, ready, dispose() { disposed = true; faces.forEach(face => document.fonts.delete(face)); } };
}

export const FONT_RENDERER = installTauFonts.toString();
