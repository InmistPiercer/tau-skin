// Builds the renderer-side script. CSS / selectors / prefs are embedded as a JSON literal (never eval'd as code).
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PREFERENCE_BINDING } from './preferences.mjs';
import { FONT_RENDERER, loadFonts } from './fonts.mjs';
import { SWARM_FRAME_RENDERER, SWARM_FRAME_SELECTOR, SWARM_GATE_MS, SWARM_WAKE_BINDING } from './swarm-frame.mjs';

export const SKIN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'skin');
let versionSeq = 0;

export function buildPayload({ css, runtime, hud = '', addons = '', fonts = [], glyphs = '', selectors = {}, prefs = null, savedPreferences = null, nonce = 0, version, enabled = true }) {
  const swarmFrame = { selector: SWARM_FRAME_SELECTOR, binding: SWARM_WAKE_BINDING, budget: SWARM_GATE_MS };
  const config = JSON.stringify({ css, fonts, glyphs, selectors, prefs, savedPreferences, nonce, version, enabled, swarmFrame, preferenceBinding:PREFERENCE_BINDING }).replace(/</g, '\\u003c');
  // runtime.js defines `function tauSkinMain(config)`; it is idempotent.
  // Deferred until DOM exists when injected via addScriptToEvaluateOnNewDocument.
  return `(function(){
    if(typeof window!=='undefined' && (window.top!==window.self || !['http:','https:'].includes(window.location.protocol)
       || !['127.0.0.1','localhost','[::1]'].includes(window.location.hostname))) return 'ignored frame';
    var run=function(){try{${FONT_RENDERER}\n${SWARM_FRAME_RENDERER}\n${addons}\n${hud}\n${runtime}\nreturn tauSkinMain(${config});}catch(e){return 'tau-skin error: '+(e&&e.message);}};`
    + `if(document.body)return run();document.addEventListener('DOMContentLoaded',run,{once:true});return 'deferred';})()`;
}

export const DISPOSE_EXPRESSION =
  `(function(){try{window.__tauSkin&&window.__tauSkin.dispose();return 'disposed';}catch(e){return String(e);}})()`;

export async function loadPayload({ enabled = true, prefs = null, savedPreferences = null, nonce = 0, version } = {}) {
  const [css, iconCss, fonts, runtime, addons, hud, glyphs, selectorsText] = await Promise.all([
    readFile(join(SKIN_DIR, 'skin.css'), 'utf8'),
    readFile(join(SKIN_DIR, 'icons.css'), 'utf8'),
    loadFonts(SKIN_DIR),
    readFile(join(SKIN_DIR, 'runtime.js'), 'utf8'),
    readFile(join(SKIN_DIR, 'addons.js'), 'utf8'),
    readFile(join(SKIN_DIR, 'hud.js'), 'utf8'),
    readFile(join(SKIN_DIR, '../design/glyphs.svg'), 'utf8'),
    readFile(join(SKIN_DIR, 'selectors.json'), 'utf8').catch(() => '{}'),
  ]);
  let selectors = {};
  try { selectors = JSON.parse(selectorsText); } catch { /* keep generic layers working */ }
  return buildPayload({ css: css + "\n" + iconCss, runtime, addons, hud, fonts, glyphs, selectors, prefs, savedPreferences, nonce, enabled, version: version ?? `0.1.0+${Date.now()}-${++versionSeq}` });
}
