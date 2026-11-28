import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import tokens from '../../design/tokens.json' with { type: 'json' };
import { FONT_RENDERER, loadFonts } from './fonts.mjs';
import { SKIN_DIR } from './payload.mjs';
import { isSwarmFrameUrl, SWARM_FRAME_SELECTOR } from './swarm-frame.mjs';
export { isSwarmFrameUrl } from './swarm-frame.mjs';

export const SWARM_TOKENS = {
  signal: '--tau-sig', 'signal-text': '--tau-sig-text', gray: '--tau-unknown', muted: '--tau-muted',
  warn: '--tau-warn', danger: '--tau-danger', text: '--tau-text', bg: '--tau-bg', card: '--tau-surface',
  secondary: '--tau-surface-3', 'surface-muted': '--tau-surface-2', border: '--tau-border', ink: '--tau-sig-ink',
  secondarySignal: '--tau-sig-2', link: '--tau-sig-2-text', faint: '--tau-faint',
  slab: '--tau-slab', 'slab-ink': '--tau-slab-ink', slabInk: '--tau-slab-ink',
  'warn-slab': '--tau-warn-slab', warnSlab: '--tau-warn-slab',
  'warn-slab-ink': '--tau-warn-slab-ink', warnSlabInk: '--tau-warn-slab-ink',
};
export async function loadSwarmStyle() {
  const [css, fonts, glyphs, selectors] = await Promise.all([
    readFile(join(SKIN_DIR, 'swarm.css'), 'utf8'),
    loadFonts(SKIN_DIR),
    readFile(join(SKIN_DIR, '../design/glyphs.svg'), 'utf8'),
    readFile(join(SKIN_DIR, 'selectors.json'), 'utf8').then(JSON.parse),
  ]);
  return { css, fonts, glyphs, hooks: selectors.hooks, swarm: selectors.swarm,
    status: tokens.status, states: selectors.swarmStates };
}

function skinSwarm(config, theme) {
  const root = document.documentElement;
  const prior = window.__tauSwarm;

  if (!config || !theme) { prior?.dispose(); return true; }
  prior?.dispose();
  const { css, fonts, states, swarm:hooks, glyphs, status:statusInfo } = config;
  const style = document.getElementById('tau-swarm-style') || document.createElement('style');
  style.id = 'tau-swarm-style';
  if (!style.isConnected) (document.head || root).append(style);
  const fontSet = installTauFonts(fonts || []);
  const stateEntries = Object.entries(states);
  const ns = 'http://www.w3.org/2000/svg';
  const totems = ['totem-pixel', 'totem-registration', 'totem-datatag', 'totem-caution'];
  const numbers = new Map();
  const memberConversations = new Map();
  const memberTotems = new Map();
  let nextNumber = 1;
  let signals = {};
  const sprite = document.createElement('div');
  sprite.dataset.tauSwarmOwned = '';
  sprite.hidden = true;
  sprite.innerHTML = glyphs;
  document.body.append(sprite);
  function glyph(id, size = 13) {
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('width', String(size));
    icon.setAttribute('height', String(size));
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#' + id);
    icon.append(use);
    return icon;
  }
  function hash(name) { return Array.from(name).reduce((n, c) => (Math.imul(n, 31) + c.codePointAt(0)) >>> 0, 0); }
  function memberGlyph(name, fallback = hash(name) % totems.length) {
    const role = /^(coordinator|verifier|monitor)(?:\b|[_-])/i.exec(name)?.[1]?.toLowerCase();
    return role ? 'role-' + role : totems[memberTotems.get(name) ?? fallback];
  }
  function mark(parent, role, content, val) {
    if (!parent) return;
    const key = val !== undefined ? String(val) : (typeof content === 'string' ? content : '');
    let el = parent.querySelector(':scope > [data-tau-swarm-mark="' + role + '"]');
    if (el) {
      if (key && el.dataset.tauVal !== key) {
        el.dataset.tauVal = key;
        el.replaceChildren(typeof content === 'function' ? content() : content);
      }
      return;
    }
    el = document.createElement('span');
    el.dataset.tauSwarmOwned = '';
    el.dataset.tauSwarmMark = role;
    if (key) el.dataset.tauVal = key;
    el.append(typeof content === 'function' ? content() : content);
    parent.prepend(el);
  }
  function tagOverview() {
    const overview = hooks.overview && document.querySelector(hooks.overview);
    if (!overview) return;
    overview.dataset.tauOverview = '';
    const summary = overview.querySelector(hooks.summary);
    const done = summary?.querySelector('.o2-ring.full');
    if (done) mark(done.parentElement, 'overview-done', () => glyph('st-done', 18), 'st-done');
    const threads = overview.querySelector(hooks.threads);
    const team = overview.querySelector(hooks.team);
    for (const [section, selector] of [[threads, '.o2-th'], [team, '.o2-lead,.o2-card']]) {
      const title = section?.querySelector(':scope > .o2-h');
      if (!title) continue;
      const count = String(section.querySelectorAll(selector).length);
      mark(title, 'overview-count', count, count);
    }
    for (const member of team?.querySelectorAll('.o2-lead,.o2-card') || []) {
      const name = member.querySelector('.beewrap[data-bee]')?.dataset.bee;
      if (!name) continue;
      if (!numbers.has(name)) numbers.set(name, name === 'coordinator' ? 0 : nextNumber++);
      const num = String(numbers.get(name)).padStart(3, '0');
      mark(member.querySelector('.o2-lb,.o2-cb'), 'number', num, num);
    }
  }
  function inferredStatus(row) {
    if (row.classList.contains('retired')) return 'killed';
    const href = row.querySelector('a[href^="/c/"]')?.getAttribute('href') || '';
    const fromHref = /^\/c\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:[/?#]|$)/i.exec(href)?.[1] || null;
    const conversation = row.getAttribute('data-conv') || fromHref
      || memberConversations.get(row.getAttribute('data-open-member'));
    const inferred = conversation && Object.hasOwn(signals, conversation) ? signals[conversation] : null;
    const label = row.querySelector(hooks['member-status'])?.textContent?.trim() || '';
    if (/^(?:quota|rate.?limit|额度)/i.test(label) || row.classList.contains('quota_paused')) return 'paused';
    if (inferred === 'approval' || row.classList.contains('needs_you')) return 'approval';
    if (inferred === 'stalled' || (row.classList.contains('issue') && /^stuck$/i.test(label))) return 'stalled';
    return stateEntries.find(([className]) => row.classList.contains(className))?.[1] || 'waiting';
  }

  function tag() {
    mark(document.querySelector(hooks.header), 'header', 'SWARM', 'SWARM');
    tagOverview();
    const roster = [...document.querySelectorAll(hooks['member-row'])];
    const graph = [...document.querySelectorAll(hooks['graph-node'])];
    let previousTotem = -1;
    const names = new Set([...roster.map(row => row.getAttribute('data-open-member') || row.querySelector(hooks['member-name'])?.textContent?.replace(/^@/, '')),
      ...graph.map(node => node.querySelector('title')?.textContent?.split(' · ')[0]?.trim())].filter(Boolean));
    for (const name of names) {
      if (!memberTotems.has(name)) {
        const assigned = hash(name) % totems.length;
        memberTotems.set(name, assigned === previousTotem ? (assigned + 1) % totems.length : assigned);
      }
      previousTotem = memberTotems.get(name);
    }
    for (const node of graph) {
      const name = node.querySelector('title')?.textContent?.split(' · ')[0]?.trim();
      const box = node.querySelector('.node-box');
      const icon = node.querySelector('.node-bee');
      if (!name || !box) continue;
      if (node.dataset.conv) memberConversations.set(name, node.dataset.conv);
      if (!numbers.has(name)) numbers.set(name, name.toLowerCase() === 'coordinator' ? 0 : nextNumber++);
      if (node.querySelector('[data-tau-swarm-owned]')) continue;
      if (icon) {
        const symbol = glyph(memberGlyph(name), 16);
        symbol.dataset.tauSwarmOwned = '';
        symbol.setAttribute('x', icon.getAttribute('x') || '0');
        symbol.setAttribute('y', icon.getAttribute('y') || '0');
        symbol.classList.add('tau-graph-totem');
        icon.after(symbol);
      }
      const number = document.createElementNS(ns, 'text');
      number.classList.add('tau-graph-number');
      number.dataset.tauSwarmOwned = '';
      number.setAttribute('x', String(Number(box.getAttribute('x')) + Number(box.getAttribute('width')) - 3));
      number.setAttribute('y', String(Number(box.getAttribute('y')) + 8));
      number.textContent = String(numbers.get(name)).padStart(3, '0');
      node.append(number);
    }
    for (const edge of document.querySelectorAll('#graph .edge')) {
      const weight = Number(edge.getAttribute('stroke-width'));
      edge.dataset.tauWeight = String(weight >= 3 ? 3 : weight >= 1.8 ? 2 : 1);
    }
    for (const row of roster) {
      const heading = row.querySelector('.o2-mwho');
      if (!heading) continue;
      const name = row.getAttribute('data-open-member') || row.querySelector(hooks['member-name'])?.textContent?.replace(/^@/, '').trim() || '';
      if (!numbers.has(name)) numbers.set(name, row.classList.contains('coord') ? 0 : nextNumber++);
      const status = inferredStatus(row);
      const info = statusInfo[status] || statusInfo.waiting;
      row.dataset.tauStatus = status;
      const numStr = String(numbers.get(name)).padStart(3, '0');
      const totemGlyph = memberGlyph(row.classList.contains('coord') ? 'coordinator' : name);
      mark(heading, 'number', numStr, numStr);
      mark(row.querySelector('.o2-mav') || heading, 'totem', () => glyph(totemGlyph, 19), totemGlyph);
      let badge = heading.querySelector('.tau-sw-status');
      if (!badge) {
        badge = document.createElement('span');
        badge.dataset.tauSwarmOwned = '';
        badge.className = 'tau-sw-status';
        heading.append(badge);
      }
      if (badge.dataset.state !== status) {
        badge.dataset.state = status;
        badge.title = info.zh;
        badge.replaceChildren(glyph(info.glyph, 11), document.createTextNode(info.label));
      }
    }
    for (const post of document.querySelectorAll(hooks.post)) {
      const author = post.querySelector('.msg-author');
      if (!author) continue;
      const postGlyph = memberGlyph(author.textContent.trim().replace(/^@/, ''));
      mark(post.querySelector('.msg-av') || author, 'post-totem', () => glyph(postGlyph, 16), postGlyph);
      const recipients = post.querySelector('.msg-to');
      post.toggleAttribute('data-tau-broadcast', /@all\b/i.test(recipients?.textContent || ''));
    }
    for (const wrap of document.querySelectorAll('.beebox > .beewrap[data-bee]')) {
      if (wrap.closest('.o2-mav:has([data-tau-swarm-mark="totem"])')) continue;
      const spriteGlyph = memberGlyph(wrap.dataset.bee);
      mark(wrap.parentElement, 'sprite-totem', () => glyph(spriteGlyph, 16), spriteGlyph);
    }
    for (const row of document.querySelectorAll('.hv-row[data-n]')) {
      const mapGlyph = memberGlyph(row.dataset.n);
      mark(row, 'map-totem', () => glyph(mapGlyph, 20), mapGlyph);
    }
    const introductoryRoles = ['coordinator', 'worker', 'monitor'];
    document.querySelectorAll('.o2-onb-i:has(img)').forEach((tile, i) => {
      const introGlyph = memberGlyph(introductoryRoles[i] || 'worker');
      mark(tile, 'intro-totem', () => glyph(introGlyph, 16), introGlyph);
    });

  }

  let pending = 0;
  const observer = new MutationObserver(records => {
    if (pending || records.every(record => {
      const targetEl = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (targetEl?.closest?.('[data-tau-swarm-owned]')) return true;
      return record.type === 'childList' && [...record.addedNodes, ...record.removedNodes]
        .every(node => node.nodeType === 1 && node.hasAttribute('data-tau-swarm-owned'));
    })) return;
    pending = requestAnimationFrame(() => { pending = 0; tag(); });
  });
  let previousValues;
  const update = ({ tokens, mode, motion, signals:updatedSignals }) => {
    signals = updatedSignals || {};
    if (!root.hasAttribute('data-tau-swarm')) root.setAttribute('data-tau-swarm', '');
    const nextMotion = motion === 'calm' ? 'calm' : 'full';
    if (root.getAttribute('data-tau-motion') !== nextMotion) root.setAttribute('data-tau-motion', nextMotion);
    const values = Object.entries({ ...tokens, mode })
      .filter(([, value]) => /^(#[0-9a-f]{3,8}|light|dark)$/i.test(value))
      .map(([key, value]) => '--tau-sw-' + key + ':' + value).join(';');
    if (values !== previousValues) {
      style.textContent = ':root{' + values + '}\n' + css;
      previousValues = values;
    }
    tag();
    return true;
  };
  update(theme);
  observer.observe(document.body || root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  window.__tauSwarm = {
    update,
    fontsReady: fontSet.ready, fontsLoaded: fontSet.loaded,
    dispose() {
      fontSet.dispose();
      observer.disconnect();
      if (pending) cancelAnimationFrame(pending);
      style.remove();
      delete root.dataset.tauSwarm;
      delete root.dataset.tauMotion;
      document.querySelectorAll('[data-tau-swarm-owned]').forEach(node => node.remove());
      document.querySelectorAll('[data-tau-overview]').forEach(node => node.removeAttribute('data-tau-overview'));
      document.querySelectorAll('[data-tau-broadcast]').forEach(node => node.removeAttribute('data-tau-broadcast'));
      document.querySelectorAll('[data-tau-weight]').forEach(node => node.removeAttribute('data-tau-weight'));
      document.querySelectorAll('[data-tau-role],[data-tau-status]').forEach(node => {
        node.removeAttribute('data-tau-role');
        node.removeAttribute('data-tau-status');
      });
      delete window.__tauSwarm;
    },
  };
  return true;
}

export const SWARM_THEME_EXPRESSION = `(() => {
  const root = document.documentElement;
  if (root.dataset.tauSkin !== 'on') return { off: true, visible: !document.hidden };
  if (document.hidden) return { visible:false };
  const usageSnapshot = window.__tauSkin?.usageSnapshot;
  const frameSelector = ${JSON.stringify(SWARM_FRAME_SELECTOR)};
  const iframe = Array.from(document.querySelectorAll(frameSelector)).find(frame => frame.offsetWidth && frame.offsetHeight);
  if (!iframe) return { visible:true, usageSnapshot };
  const css = getComputedStyle(root);
  return { visible:true, usageSnapshot, src: iframe.src, mode: root.dataset.tauMode === 'light' ? 'light' : 'dark',
    motion: root.dataset.tauMotion === 'calm' ? 'calm' : 'full',
    gate: window.__tauSkin?.swarmFrameStatus?.(iframe),
    tokens: Object.fromEntries(Object.entries(${JSON.stringify(SWARM_TOKENS)}).map(([k,v]) => [k, css.getPropertyValue(v).trim()])) };
})()`;

export const SWARM_RENDERER = '((config, theme) => {' + FONT_RENDERER + ';return (' + skinSwarm + ')(config, theme)})';
const render = (config, theme) => SWARM_RENDERER + '(' + JSON.stringify(config) + ',' + JSON.stringify(theme) + ')';
const guard = String.raw`location.protocol === 'plugin:' && /^swarm--swarm_board-\d{1,5}$/.test(location.hostname)
  && location.pathname === '/' && top !== self`;
const call = (config, theme) => '(' + guard + ') && (' + render(config, theme) + ')';

export async function detachSwarm(entry) {
  const frame = entry.swarm;
  if (!frame) return;
  entry.swarm = null;
  await entry.session.send('Runtime.evaluate', { expression: '(' + guard + ') && window.__tauSwarm?.dispose()' }, frame.sessionId).catch(() => {});
  await entry.session.send('Target.detachFromTarget', { sessionId: frame.sessionId }).catch(() => {});
}

export async function updateSwarm(entry, config, theme) {
  if (!config || !theme?.src || theme.off || theme.gate?.phase === 'native') { await detachSwarm(entry); return false; }
  const { src, visible, usageSnapshot, gate, ...appearance } = theme;
  if (entry.swarm && entry.swarm.src !== src) await detachSwarm(entry);
  const { session } = entry;
  if (!entry.swarm) {
    const { targetInfos } = await session.send('Target.getTargets');
    for (const target of targetInfos) {
      if (target.type !== 'iframe' || target.url !== src || !isSwarmFrameUrl(target.url)) continue;
      const owner = await session.send('DOM.getFrameOwner', { frameId: target.targetId }).catch(() => null);
      if (!owner?.backendNodeId) continue;
      const { node } = await session.send('DOM.describeNode', { backendNodeId: owner.backendNodeId });
      if (node.localName !== 'iframe') continue;
      const attrs = Object.fromEntries((node.attributes || []).flatMap((name, i, values) => i % 2 === 0 ? [[name, values[i + 1]]] : []));
      if (attrs['data-testid'] !== 'sidecar-iframe' || attrs.src !== src || !isSwarmFrameUrl(attrs.src)) continue;
      const { sessionId } = await session.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
      entry.swarm = { sessionId, src };
      break;
    }
  }
  if (!entry.swarm) return false;
  const frame = entry.swarm;
  const signature = JSON.stringify(appearance);
  const deadline = JSON.stringify(gate?.phase === 'pending' ? gate.deadline ?? null : null);
  try {
    if (frame.config === config) {
      const update = frame.signature === signature ? 'Boolean(window.__tauSwarm)'
        : 'window.__tauSwarm?.update(' + signature + ')';
      const check = await session.send('Runtime.evaluate', {
        expression: '(' + guard + ') && (' + deadline + ' === null || Date.now() < ' + deadline + ') && (' + update + ')',
        returnByValue: true,
      }, frame.sessionId);
      if (check.result.value === true && entry.swarm === frame) {
        frame.signature = signature;
        return true;
      }
    }
    if (entry.swarm !== frame) return false;
    // Commit synchronously while the parent still conceals the panel. Font loading
    // can finish afterward without changing the native fallback decision.
    const expression = `(() => {
      if (!document.body) return null;
      const deadline = ${deadline};
      if (deadline !== null && Date.now() >= deadline) return false;
      const applied = ${call(config, appearance)};
      if (applied && deadline !== null && Date.now() >= deadline) {
        window.__tauSwarm?.dispose();
        return false;
      }
      return applied;
    })()`;
    const reply = await session.send('Runtime.evaluate', { expression, returnByValue: true }, frame.sessionId);
    if (entry.swarm !== frame) return false;
    if (reply.result.value === true) { Object.assign(frame, { signature, config }); return true; }
    if (reply.result.value !== null) await detachSwarm(entry);
  } catch { if (entry.swarm === frame) await detachSwarm(entry); }
  return false;
}
