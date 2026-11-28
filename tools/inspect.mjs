#!/usr/bin/env node
// Read-only DOM survey of the Antigravity UI to fill skin/selectors.json.
// Collects structure only (CSS variable names, class tokens, roles, status-word ancestry) — never message text.
// Usage: node tools/inspect.mjs [--swarm]   ->  tools/out/dom-report.json
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSwarmFrameUrl } from '../sidecars/injector/swarm.mjs';
import { CdpSession, findDebugPort, listAppTargets } from '../sidecars/injector/cdp.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out');

const SURVEY = `(() => {
  const vars = new Set();
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) if (r.style && /(:root|html|body|\\.dark|\\.light|\\[data-theme)/.test(r.selectorText || ''))
      for (const p of r.style) if (p.startsWith('--')) vars.add(p);
  }
  const cs = getComputedStyle(document.documentElement);
  const tokens = {}; [...vars].sort().forEach(v => tokens[v] = cs.getPropertyValue(v).trim().slice(0, 60));
  const classFreq = {}; const roles = {}; const testIds = new Set();
  document.querySelectorAll('*').forEach(el => {
    el.classList.forEach(c => classFreq[c] = (classFreq[c] || 0) + 1);
    const r = el.getAttribute('role'); if (r) roles[r] = (roles[r] || 0) + 1;
    const t = el.getAttribute('data-testid'); if (t) testIds.add(t);
  });
  const topClasses = Object.entries(classFreq).sort((a,b)=>b[1]-a[1]).slice(0,150);
  const words = /^(working|waiting|running|done|completed|stopped|killed|idle|action required|运行中|等待|已完成)$/i;
  const describe = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + [...el.classList].slice(0,4).map(c=>'.'+c).join('')
    + (el.getAttribute('role') ? '[role=' + el.getAttribute('role') + ']' : '') + (el.dataset.testid ? '[data-testid=' + el.dataset.testid + ']' : '');
  const statusAncestry = [];
  document.querySelectorAll('span,div,p,small,em,strong,button').forEach(el => {
    if (el.children.length || !words.test((el.textContent||'').trim())) return;
    const chain = []; let n = el; for (let i = 0; i < 6 && n && n !== document.body; i++, n = n.parentElement) chain.push(describe(n));
    statusAncestry.push({ word: el.textContent.trim().toLowerCase(), chain });
  });
  const iconLigatures = [...new Set([...document.querySelectorAll('.google-symbols')]
    .map(node => node.textContent.trim()).filter(name => /^[a-z0-9_]{1,40}$/.test(name)))].sort();
  const iconStructures = { inlineSvg: document.querySelectorAll('button svg[aria-hidden="true"],a.agy-button svg').length,
    tauTagged: [...new Set([...document.querySelectorAll('[data-tau-icon]')].map(node => node.dataset.tauIcon))].sort() };
  const buttons = [...document.querySelectorAll('button')].slice(0,60).map(describe);
  return { url: location.origin + location.pathname, htmlClass: document.documentElement.className, htmlAttrs: [...document.documentElement.attributes].map(a=>a.name),
           tokens, roles, iconLigatures, iconStructures, testIds: [...testIds].slice(0,200), topClasses, statusAncestry: statusAncestry.slice(0,80), buttons };
})()`;

const found = await findDebugPort();
if (!found) { console.error('No DevToolsActivePort. Open "Antigravity (Tau)" (bin/launch-debug.sh) first.'); process.exit(1); }
const targets = await listAppTargets(found.port);
if (!targets.length) { console.error('No App UI targets on port', found.port); process.exit(1); }
const reports = [];
const swarmReports = [];
const includeSwarm = process.argv.includes('--swarm');
const SWARM_SURVEY = `(() => {
  const keys = ['.o2-prog','.o2-progh','.o2-ring','.o2-threads','.o2-th','.o2-mbar','.o2-team','.o2-lead','.o2-card'];
  return { surface: 'swarm', selected: document.querySelector('[role="tab"][aria-selected="true"]')?.id,
    nodes: Object.fromEntries(keys.map(q => [q, [...document.querySelectorAll('#tab-overview ' + q)].slice(0,12)
      .map(e => ({ tag:e.localName, classes:e.getAttribute('class'), children:[...e.children].map(c => c.localName+'.'+(c.getAttribute('class')||'')) }))])) };
})()`;
for (const t of targets) {
  const s = await new CdpSession(t.webSocketDebuggerUrl).open();
  const r = await s.send('Runtime.evaluate', { expression: SURVEY, returnByValue: true });
  reports.push(r?.result?.value ?? { error: r?.exceptionDetails?.text });
  if (includeSwarm) {
    const reply = await s.send('Runtime.evaluate', { expression: `Array.from(document.querySelectorAll('iframe[data-testid="sidecar-iframe"]'))
      .filter(f => f.offsetWidth && f.offsetHeight).map(f => f.src)`, returnByValue: true });
    const sources = new Set(reply.result.value.filter(isSwarmFrameUrl));
    const { targetInfos } = await s.send('Target.getTargets');
    for (const target of targetInfos) {
      if (target.type !== 'iframe' || !sources.has(target.url)) continue;
      const owner = await s.send('DOM.getFrameOwner', { frameId: target.targetId }).catch(() => null);
      if (!owner?.backendNodeId) continue;
      const { node } = await s.send('DOM.describeNode', { backendNodeId: owner.backendNodeId });
      const attrs = Object.fromEntries((node.attributes || []).flatMap((name, i, values) => i % 2 ? [] : [[name, values[i + 1]]]));
      if (node.localName !== 'iframe' || attrs['data-testid'] !== 'sidecar-iframe' || attrs.src !== target.url) continue;
      const { sessionId } = await s.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
      try {
        const survey = await s.send('Runtime.evaluate', { expression: SWARM_SURVEY, returnByValue: true }, sessionId);
        if (survey.result.value) swarmReports.push(survey.result.value);
      } finally {
        await s.send('Target.detachFromTarget', { sessionId }).catch(() => {});
      }
    }
  }
  s.close();
}
await mkdir(OUT, { recursive: true });
const file = join(OUT, 'dom-report.json');
await writeFile(file, JSON.stringify({ port: found.port, at: new Date().toISOString(), reports, swarmReports }, null, 2));
console.log('wrote', file, '—', reports.length, 'target(s),', swarmReports.length, 'Swarm frame(s)');
console.log('tip: open the Swarm / agent views before running so their status labels are in the DOM.');
