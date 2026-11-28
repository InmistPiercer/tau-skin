/* The host keeps ownership of navigation, layout, and settings. */
const isTauCalmMotion = () => (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  || (typeof document !== 'undefined' && document.documentElement?.dataset?.tauMotion === 'calm');

function mountTauAddons({ hooks, glyphs, sys, options, choose, selected }) {
  const settings = '[role="dialog"][aria-label="Settings"]';
  const appearance = '[data-testid="settings-nav-item-Appearance"]';
  const svgNS = 'http://www.w3.org/2000/svg';
  const stopSelector = [hooks.cancel, '[data-testid="stop-button"]', '[data-testid="cancel-button"]'].filter(Boolean).join(', ');
  const controls = [
    ['new', 'a[href="/"]'],
    ['automations', '[data-testid="automations-button"]'],
    ['customize', 'a[href="/customizations"]'],
    ['filter', '[aria-label="Display Options" i]'],
    ['folder-add', '[data-testid="sidebar-add-project-button"]'],
    ['folder', '[data-testid="project-header-icon"]'],
    ['project-add', 'a[aria-label="New Conversation in Project" i], button[aria-label="New Conversation in Project" i]'],
    ['pin', '[data-testid="conversation-pin-button"]'],
    ['archive', '[data-testid="conversation-archive-button"]'],
    ['trash', '[data-testid="conversation-delete-button"], button[aria-label="Delete" i], button[aria-label="Delete conversation" i], button[aria-label="删除"]'],
    ['settings', '[data-testid="settings-button"]'],
    ['copy', 'button[aria-label="Copy" i], button[aria-label="Copy code" i]'],
    ['like', 'button[aria-label="Good response" i]'],
    ['dislike', 'button[aria-label="Bad response" i]'],
    ['plus', 'button[aria-label="Add context" i]'],
    ['mic', 'button[aria-label="Record voice memo" i]'],
    ['lock', '[data-testid="permissions-selector-trigger"]'],
    ['voice', hooks.voice],
    ['send', '[data-testid="input-send-button"], [data-testid="send-button"]'],
    ['stop', [stopSelector, 'button[aria-label="Stop execution" i]'].filter(Boolean).join(', ')],
    ['more', '[data-testid="titlebar-more-actions"], [data-testid="conversation-kebab"], button[aria-label="Project options" i]'],
    ['panel', '[data-testid="toggle-overview-panel"], [aria-label="Toggle Side Panel" i]'],
    ['sidebar', '[data-testid="toggle-sidebar-button"], button[aria-label="Toggle Sidebar" i], button[aria-label="Collapse Sidebar" i], button[aria-label="Expand Sidebar" i], button[aria-label*="切换侧边栏"]'],
    ['search', '[data-testid="sidebar-search-button"], button[aria-label="Search" i], button[aria-label="搜索"]'],
    ['back', 'button[aria-label="Back" i], button[aria-label="Go Back" i], button[aria-label="后退"], [data-testid="revert-button"]'],
    ['forward', 'button[aria-label="Forward" i], button[aria-label="Go Forward" i], button[aria-label="前进"]'],
    ['review', '[data-testid="changed-files-card-review"]'],
  ];
  const ligatures = {
    add: 'plus', add_comment: 'new', edit_square: 'new', schedule: 'automations', tune: 'customize',
    filter_list: 'filter', create_new_folder: 'folder-add', folder: 'folder', folder_open: 'folder-open',
    settings: 'settings', content_copy: 'copy', thumb_up: 'like', thumb_down: 'dislike',
    mic: 'mic', lock: 'lock', more_horiz: 'more', more_vert: 'more', side_navigation: 'panel',
    side_panel: 'panel', dock_to_right: 'panel', right_panel_open: 'panel', right_panel_close: 'panel',
    dock_to_left: 'sidebar', left_panel_open: 'sidebar', left_panel_close: 'sidebar',
    search: 'search', arrow_back: 'back', arrow_forward: 'forward',
    push_pin: 'pin', keep: 'pin', archive: 'archive', delete: 'trash', delete_outline: 'trash',
    send: 'send', arrow_upward: 'send', stop: 'stop', stop_circle: 'stop',
    terminal: 'terminal', difference: 'diff', rate_review: 'review', extension: 'plugins',
    code: 'artifact-code', description: 'artifact-doc', graphic_eq: 'voice',
  };
  const section = document.createElement('section');
  section.id = 'tau-appearance';
  section.setAttribute('aria-labelledby', 'tau-appearance-title');
  section.innerHTML = '<h3 id="tau-appearance-title">外观皮肤 <small>TAU MK.III</small></h3>' + options +
    '<div class="tau-appearance-row" id="tau-agy-guide" tabindex="-1"><div><b>官方额度</b>' +
    '<div class="tau-agy-help">Tau 优先读取 Antigravity 本地接口的额度摘要；读不到时改用 agy CLI，安装后在终端运行一次 <code>agy</code> 完成登录。' +
    ' <a href="https://antigravity.google/docs/getting-started?tab=cli" target="_blank" rel="noopener noreferrer">官方 CLI 安装指南</a></div>' +
    '</div><span class="tau-agy-state">未连接</span></div>';
  section.addEventListener('click', event => {
    const button = event.target.closest('button[data-k]');
    if (button) choose(button);
  });
  const onSettingsClick = event => {
    if (event.target?.closest?.('[data-testid="settings-button"], [data-testid="settings-nav-item-Appearance"]')) {
      requestAnimationFrame(refreshSettings);
    }
  };
  document.addEventListener('click', onSettingsClick, true);
  const icon = document.createElementNS(svgNS, 'svg');
  icon.setAttribute('viewBox', '0 0 12 12');
  icon.setAttribute('shape-rendering', 'crispEdges');
  icon.setAttribute('aria-hidden', 'true');
  icon.dataset.tauOwned = 'home-mark';
  icon.classList.add('home-greeting-mark', 'tau-home-mark');
  icon.innerHTML = '<path fill="currentColor" d="M5 1h2v1H5zM4 2h1v2H4zM7 2h1v2H7zM3 4h1v2H3zM8 4h1v2H8zM2 6h1v3H2zM9 6h1v3H9zM1 9h2v2H1zM9 9h2v2H9z"/><path fill="var(--tau-sig-text)" d="M5 5h2v2H5z"/>';
  const sprite = document.createElement('div');
  sprite.dataset.tauOwned = 'sprite';
  sprite.hidden = true;
  // Prefix symbol IDs so other extensions cannot collide with the sprite.
  sprite.innerHTML = (glyphs || '').replace(/\bid="([^"]+)"/g, 'id="tau-inline-$1"');
  document.body.append(sprite);
  const home = mountTauHome(svgNS, scanSidebarProjects);
  const toasts = mountTauToasts();

  let connection;
  let source;
  let latestUsage = null;
  // The floating SYS grip is only a fallback: it appears when Settings › Appearance cannot host the TAU SKIN block.
  let insertFailed = false;
  let guideTimer;
  const set = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };
  const findButtonByLabel = (scope, labels) => [...scope?.querySelectorAll('button[aria-label]') || []]
    .find(el => labels.includes(el.getAttribute('aria-label')));
  function refreshSettings() {
    const dialog = document.querySelector(settings);
    const system = findButtonByLabel(dialog, ['System', '跟随系统', '系统', '系統']);
    const group = system?.closest('[role="group"]');
    const themeRow = group?.parentElement?.parentElement;
    const appearanceSelected = dialog?.querySelector(appearance)?.matches('[aria-current="page"],.bg-sidebar-secondary');
    const appearanceVisible = system?.getClientRects().length > 0;
    const themeLabel = [...themeRow?.querySelectorAll('span') || []].some(el => ['Theme', '主题', '主題'].includes(el.textContent.trim()));
    if (appearanceVisible && themeRow && findButtonByLabel(group, ['Light', '浅色', '淺色']) &&
        findButtonByLabel(group, ['Dark', '深色']) && (themeLabel || appearanceSelected)) {
      if (themeRow.nextElementSibling !== section) themeRow.after(section);
      insertFailed = false;
    } else if (appearanceVisible || (appearanceSelected && !section.isConnected)) {
      insertFailed = true;
    }
    if (sys.hidden !== !insertFailed) sys.hidden = !insertFailed;
    section.querySelectorAll('button[data-k]').forEach(b => set(b, 'aria-pressed', String(selected(b))));
    const status = connection === 'connected' ? '已连接 · ' + (source === 'local' ? '本地接口' : 'agy CLI')
      : { missing: '未连接 · 未安装 agy', unavailable: '未连接' }[connection] || '未连接';
    const state = section.querySelector('.tau-agy-state');
    if (state.textContent !== status) state.textContent = status;
    const help = section.querySelector('.tau-agy-help');
    if (help.hidden !== (connection === 'connected')) help.hidden = connection === 'connected';
  }
  function openGuide() {
    clearInterval(guideTimer);
    if (!document.querySelector(settings)) document.querySelector('[data-testid="settings-button"]')?.click();
    let attempts = 0;
    let navigated = false;
    const advance = () => {
      if (!navigated) {
        const item = document.querySelector(settings)?.querySelector(appearance);
        if (item) { item.click(); navigated = true; }
      }
      refreshSettings();
      if (section.isConnected && section.getClientRects().length) {
        const guide = section.querySelector('#tau-agy-guide');
        guide.scrollIntoView({ block: 'nearest' });
        guide.focus({ preventScroll: true });
        clearInterval(guideTimer);
      } else if (++attempts >= 30) {
        insertFailed = true;
        sys.hidden = false;
        clearInterval(guideTimer);
      }
    };
    guideTimer = setInterval(advance, 60);
    advance();
  }
  function findHostSvg(control) {
    if (!control) return null;
    if (control.matches?.('svg:not([data-tau-icon-render])')) return control;
    return control.querySelector('svg[aria-hidden="true"]:not([data-tau-icon-render])')
      || control.querySelector(':scope > svg:not([data-tau-icon-render])')
      || control.querySelector('svg:not([data-tau-icon-render])');
  }
  function drawIcon(svg, name) {
    if (!svg || svg.hasAttribute('data-tau-icon-render')) return false;
    if (svg.dataset.tauIcon === name && svg.querySelector(':scope > [data-tau-icon-render]')) return true;
    const symbolId = 'tau-inline-ic-' + name;
    if (!sprite.querySelector('#' + symbolId)) return false;
    const bounds = svg.viewBox?.baseVal;
    const hasViewBox = Boolean(bounds && bounds.width && bounds.height);
    const replacement = document.createElementNS(svgNS, 'svg');
    replacement.dataset.tauIconRender = '';
    replacement.setAttribute('viewBox', '0 0 48 48');
    if (hasViewBox) {
      replacement.setAttribute('x', String(bounds.x));
      replacement.setAttribute('y', String(bounds.y));
      replacement.setAttribute('width', String(bounds.width));
      replacement.setAttribute('height', String(bounds.height));
    } else {
      replacement.setAttribute('x', '0');
      replacement.setAttribute('y', '0');
      replacement.setAttribute('width', '100%');
      replacement.setAttribute('height', '100%');
    }
    replacement.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(svgNS, 'use');
    use.setAttribute('href', '#' + symbolId);
    replacement.append(use);
    svg.querySelectorAll(':scope > [data-tau-icon-render]').forEach(el => el.remove());
    svg.append(replacement);
    set(svg, 'data-tau-icon', name);
    return true;
  }
  function isVisibleControl(el) {
    return Boolean(el && !el.hidden && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && el.getClientRects().length > 0);
  }
  function tagComposers() {
    const activeConv = location.pathname.match(/^\/c\/([^/]+)\/?$/)?.[1] || null;
    const cancelSel = [hooks.cancel, '[data-testid="stop-button"]', '[data-testid="cancel-button"]', '[data-tau-hook="cancel"]'].filter(Boolean).join(', ');
    const voiceSel = [hooks.voice, '[data-tau-hook="voice"]'].filter(Boolean).join(', ');
    for (const card of document.querySelectorAll('.surface-composer-card')) {
      const hasStop = cancelSel ? [...card.querySelectorAll(cancelSel)].some(isVisibleControl) : false;
      const hasIdleVoice = !hasStop && voiceSel
        ? [...card.querySelectorAll(voiceSel)].some(el => isVisibleControl(el) && el.getAttribute('aria-pressed') !== 'true')
        : false;
      const pane = card.closest('[data-pane-id]');
      const conv = pane
        ? pane.querySelector('[data-testid="conversation-view"]')?.dataset.quotablePaneCascadeId || null
        : activeConv;
      const paneWorking = Boolean(conv && rowStates[conv] === 'working');
      const running = hasStop || (!hasIdleVoice && paneWorking);
      if (running) set(card, 'data-tau-composer-state', 'running');
      else if (card.hasAttribute('data-tau-composer-state')) card.removeAttribute('data-tau-composer-state');
      const shell = card.parentElement;
      if (shell?.classList?.contains('surface-composer')) {
        const offset = card.offsetTop;
        const desired = offset > 14 ? Math.max(2, offset - 6) + 'px' : '';
        if (desired) {
          if (shell.style.getPropertyValue('--tau-comp-top') !== desired) shell.style.setProperty('--tau-comp-top', desired);
        } else if (shell.style.getPropertyValue('--tau-comp-top')) {
          shell.style.removeProperty('--tau-comp-top');
        }
      }
    }
  }
  function sync() {
    refreshSettings();
    const visibleHome = [...document.querySelectorAll('[data-testid="home-greeting"]')].find(el => el.getClientRects().length);
    const heading = visibleHome?.querySelector('.home-greeting-title') || document.querySelector('[data-testid="home-greeting"] .home-greeting-title');
    const native = heading?.parentElement?.querySelector('svg.home-greeting-mark:not(.tau-home-mark)');
    if (native) {
      for (const attr of ['width', 'height']) set(icon, attr, native.getAttribute(attr) || '112');
      if (native.nextElementSibling !== icon) native.after(icon);
    }
    stabilizeProjects();
    syncProjectBars();
    home.sync();
    for (const el of document.querySelectorAll('.google-symbols')) {
      const name = ligatures[el.textContent.trim()];
      if (name) set(el, 'data-tau-icon', name);
      else el.removeAttribute('data-tau-icon');
    }
    const matchedSvgs = new Set();
    for (const [name, selector] of controls) {
      if (!selector) continue;
      for (const control of document.querySelectorAll(selector)) {
        if (name === 'sidebar' && control.closest('[role="dialog"]')) continue;
        const expanded = (control.matches?.('button') ? control : control.closest('button'))?.getAttribute('aria-expanded') === 'true';
        let glyph = name === 'folder' && expanded ? 'folder-open' : name;
        // The permission preset shows its mode: Auto = bolt, Default = shield, stricter presets keep the lock.
        if (name === 'lock') {
          const mode = (control.getAttribute('aria-label') || control.textContent || '').trim().toLowerCase();
          glyph = /turbo/.test(mode) ? 'perm-turbo' : /auto|自动/.test(mode) ? 'perm-auto' : /default|默认|預設/.test(mode) ? 'perm-default' : 'lock';
          set(control, 'data-tau-perm', glyph.replace('perm-', ''));
          const sym = control.querySelector('.google-symbols');
          if (sym) { set(sym, 'data-tau-icon', glyph); continue; }
        }
        if (control.querySelector('.google-symbols[data-tau-icon]')) continue;
        const svg = findHostSvg(control) || (name === 'voice' && control.nextElementSibling ? findHostSvg(control.nextElementSibling) : null);
        if (!svg) continue;
        if (drawIcon(svg, glyph)) matchedSvgs.add(svg);
      }
    }
    tagTauInlineSwarm(sprite, svgNS);
    tagSwarmLinks();
    tagRows();
    tagWorkspace(matchedSvgs);
    for (const svg of document.querySelectorAll('svg[data-tau-icon]')) {
      if (matchedSvgs.has(svg)) continue;
      svg.removeAttribute('data-tau-icon');
      svg.querySelectorAll(':scope > [data-tau-icon-render]').forEach(el => el.remove());
    }
    tagComposers();
  }
  /* Keep project folders in a stable visual order via CSS flexbox order (never mutating React's DOM order). */
  const PROJECT_ORDER_KEY = 'tau-skin.project-order.v1';
  function readSavedProjectOrder() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PROJECT_ORDER_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter(name => typeof name === 'string' && name) : [];
    } catch { return []; }
  }
  function saveProjectOrder(list) {
    try { localStorage.setItem(PROJECT_ORDER_KEY, JSON.stringify(list)); } catch {}
  }
  function clearProjectOrder() {
    document.querySelectorAll('[data-tau-project-list]').forEach(el => el.removeAttribute('data-tau-project-list'));
    document.querySelectorAll('[data-tau-proj-item],[data-tau-proj-head],[data-tau-proj-tail]').forEach(el => {
      el.removeAttribute('data-tau-proj-item');
      el.removeAttribute('data-tau-proj-head');
      el.removeAttribute('data-tau-proj-tail');
      if (el.style.order) el.style.order = '';
    });
    document.querySelectorAll('[data-tau-proj-no]').forEach(el => el.removeAttribute('data-tau-proj-no'));
    document.querySelectorAll('[data-tau-proj-active]').forEach(el => el.removeAttribute('data-tau-proj-active'));
    document.querySelectorAll('[data-tau-proj-count]').forEach(el => {
      el.removeAttribute('data-tau-proj-count');
      el.style.removeProperty('--tau-proj-bar-w');
    });
  }
  function projectTitleSpan(header) {
    return [...header.children].find(el => el.tagName === 'SPAN' && !el.matches('[data-testid="project-header-icon"]') && el.textContent.trim())
      || [...header.querySelectorAll('span')].find(el => !el.matches('[data-testid="project-header-icon"]') && el.textContent.trim())
      || header.querySelector('span');
  }
  function parseProjectParam(href) {
    if (!href) return null;
    try { return new URL(href, location.origin).searchParams.get('project') || null; } catch {
      const m = /[?&]project=([^&#]+)/.exec(href);
      return m ? decodeURIComponent(m[1]) : null;
    }
  }
  const SHOW_MORE_RE = /^(?:show\s+more|see\s+more|view\s+more|load\s+more|more\b|\d+\s+more|显示更多|查看更多|展开更多|加载更多|还有\s*\d+)/i;
  function isShowMoreControl(el) {
    if (!el) return false;
    const text = (el.textContent || '').trim();
    const label = (el.getAttribute?.('aria-label') || '').trim();
    return SHOW_MORE_RE.test(text) || /show\s+more|显示更多|查看更多/i.test(label);
  }
  /* Independent sidebar project scanner: works even with 1 folder (no headers.length < 2 guard). */
  function scanSidebarProjects() {
    const map = new Map();
    const sidebar = document.querySelector('[data-testid="conversation-list-sidebar"]');
    if (!sidebar) return map;
    const headers = [...sidebar.querySelectorAll('[data-testid="project-header"]')];
    if (!headers.length) return map;
    const isSection = el => el.matches('[data-testid="section-header"]') || Boolean(el.querySelector?.('[data-testid="section-header"]'));
    const isHeaderNode = el => el.matches('[data-testid="project-header"]') || Boolean(el.querySelector?.('[data-testid="project-header"]'));
    const isRowLike = el => el.matches('[data-testid="conversation-row-sidebar"]') || Boolean(el.querySelector?.('[data-testid="conversation-row-sidebar"]'));
    const hasTopNav = el => Boolean(el.querySelector?.('[data-testid="automations-button"], a[href="/"], a[href="/customizations"]'));
    const groupNodesOf = header => {
      let best = header;
      for (let node = header.parentElement; node && node !== sidebar; node = node.parentElement) {
        if (node.querySelectorAll('[data-testid="project-header"]').length > 1) break;
        if (isSection(node) || hasTopNav(node)) break;
        best = node;
      }
      if (isRowLike(best)) return [best];
      const members = [best];
      const parent = best.parentElement;
      if (parent && parent !== document.body) {
        const siblings = [...parent.children];
        const start = siblings.indexOf(best);
        for (let j = start + 1; j < siblings.length; j++) {
          const sib = siblings[j];
          if (isHeaderNode(sib) || isSection(sib)) break;
          if (!isRowLike(sib) && !isShowMoreControl(sib) && !sib.querySelector?.('button, a')) break;
          if (!isRowLike(sib) && !isShowMoreControl(sib) && ![...sib.querySelectorAll('button, a')].some(isShowMoreControl)) break;
          members.push(sib);
        }
      }
      return members;
    };
    map.totalProjects = headers.length;
    headers.forEach((header, idx) => {
      const members = groupNodesOf(header);
      let newLink = null;
      let fallbackLink = null;
      const rows = new Set();
      let truncated = false;
      for (const el of members) {
        if (!newLink) {
          newLink = (el.matches?.('a[aria-label="New Conversation in Project" i][href*="project="]') ? el : null)
            || el.querySelector?.('a[aria-label="New Conversation in Project" i][href*="project="]');
        }
        if (!fallbackLink) {
          fallbackLink = (el.matches?.('a[href*="project="]') ? el : null) || el.querySelector?.('a[href*="project="]');
        }
        if (el.matches?.('[data-testid="conversation-row-sidebar"]')) rows.add(el);
        el.querySelectorAll?.('[data-testid="conversation-row-sidebar"]').forEach(r => rows.add(r));
        if (!truncated) {
          if (isShowMoreControl(el) && el !== header && !el.closest?.('[data-testid="conversation-row-sidebar"]')) {
            truncated = true;
          } else if (el.querySelectorAll) {
            for (const btn of el.querySelectorAll('button, a')) {
              if (btn === header || header.contains(btn) || btn === newLink || btn.closest('[data-testid="conversation-row-sidebar"]')) continue;
              if (isShowMoreControl(btn)) { truncated = true; break; }
            }
          }
        }
      }
      const projectId = parseProjectParam((newLink || fallbackLink)?.getAttribute('href'));
      if (!projectId) return;
      const titleSpan = projectTitleSpan(header);
      const name = (titleSpan?.textContent || header.textContent || '').trim() || projectId;
      const sectorNo = titleSpan?.getAttribute('data-tau-proj-no') || String(idx + 1).padStart(2, '0');
      const expAttr = header.getAttribute('aria-expanded')
        ?? header.closest('button')?.getAttribute('aria-expanded')
        ?? header.querySelector('[aria-expanded]')?.getAttribute('aria-expanded');
      const expanded = expAttr === 'true';
      map.set(projectId, { projectId, name, sectorNo, header, domCount: rows.size, expanded, truncated });
    });
    return map;
  }
  const PROJECT_COUNTS_STORE = 'tau-skin.project-counts.v1';
  function readStoredProjectCounts() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PROJECT_COUNTS_STORE) || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch { return {}; }
  }
  function syncProjectBars() {
    const projects = scanSidebarProjects();
    if (!projects.size) return;
    const cached = readStoredProjectCounts();
    let cacheChanged = false;
    for (const [projectId, info] of projects) {
      if (!info.header) continue;
      const resolved = tauResolveHomeNumber({
        projectId,
        projectInfo: info,
        sidecarCount: tauProjectCount(latestUsage, projectId),
        cachedCount: cached[projectId],
      });
      let count = Number.isSafeInteger(resolved.count) ? resolved.count : 0;
      if (info.expanded && info.truncated && Number.isSafeInteger(info.domCount) && info.domCount > count) {
        count = info.domCount;
      }
      const known = resolved.source === 'dom' || resolved.source === 'sidecar';
      if (cached[projectId] !== count && (known || (info.expanded && info.truncated && count > (cached[projectId] || 0)))) {
        cached[projectId] = count;
        cacheChanged = true;
      }
      const ticks = Math.min(10, Math.max(0, count));
      const width = ticks > 0 ? (ticks * 7 - 2) + 'px' : '0px';
      set(info.header, 'data-tau-proj-count', String(count));
      if (info.header.style.getPropertyValue('--tau-proj-bar-w') !== width) {
        info.header.style.setProperty('--tau-proj-bar-w', width);
      }
    }
    if (cacheChanged) {
      try { localStorage.setItem(PROJECT_COUNTS_STORE, JSON.stringify(cached)); } catch {}
    }
  }
  function findProjectGroups(headers, root) {
    const chainOf = start => {
      const chain = [];
      for (let node = start; node; node = node.parentElement) {
        chain.push(node);
        if (node === root) break;
      }
      return chain;
    };
    const firstChain = chainOf(headers[0]);
    for (const candidate of firstChain.slice(1)) {
      const anchors = headers.map(h => {
        let n = h;
        while (n && n.parentElement !== candidate) n = n.parentElement;
        return n;
      });
      if (!anchors.every(Boolean) || new Set(anchors).size !== headers.length) continue;
      const children = [...candidate.children];
      if (typeof getComputedStyle === 'function' && anchors.some(el => getComputedStyle(el).position === 'absolute')) continue;
      const isFlat = anchors.some((el, i) => el === headers[i])
        || children.some(ch => ch.matches('[data-testid="conversation-row-sidebar"]'));
      if (!isFlat) return { container: candidate, groups: anchors.map(el => [el]) };
      const anchorSet = new Set(anchors);
      const isSection = el => el.matches('[data-testid="section-header"]') || Boolean(el.querySelector?.('[data-testid="section-header"]'));
      const isRowLike = el => el.matches('[data-testid="conversation-row-sidebar"]') || Boolean(el.querySelector?.('[data-testid="conversation-row-sidebar"]'));
      const groups = anchors.map((anchor, idx) => {
        const start = children.indexOf(anchor);
        const members = [anchor];
        for (let j = start + 1; j < children.length; j++) {
          const sibling = children[j];
          if (anchorSet.has(sibling) || isSection(sibling)) break;
          if (idx === anchors.length - 1 && !isRowLike(sibling)) break;
          members.push(sibling);
        }
        return members;
      });
      return { container: candidate, groups };
    }
    return null;
  }
  function stabilizeProjects() {
    const sidebar = document.querySelector('[data-testid="conversation-list-sidebar"]');
    if (!sidebar) return;
    const headers = [...sidebar.querySelectorAll('[data-testid="project-header"]')];
    if (headers.length === 0) { clearProjectOrder(); return; }
    if (headers.length === 1) {
      const only = headers[0];
      const span = projectTitleSpan(only);
      if (span) set(span, 'data-tau-proj-no', '01');
      const activeProjectId = new URLSearchParams(location.search).get('project') || null;
      const activeConvId = location.pathname.match(/^\/c\/([^/]+)\/?$/)?.[1] || null;
      const scope = only.closest('[data-testid="conversation-list-sidebar"]') || only.parentElement;
      const isAct = Boolean(
        only.parentElement?.querySelector?.('[data-testid="conversation-row-sidebar"].bg-sidebar-secondary, [data-testid="conversation-row-sidebar"] > .bg-sidebar-secondary')
        || (activeConvId && only.parentElement?.querySelector?.('a[href^="/c/' + activeConvId + '"]'))
        || (activeProjectId && [...(scope?.querySelectorAll?.('a[href*="project="]') || [])].some(a => parseProjectParam(a.getAttribute('href')) === activeProjectId))
      );
      if (isAct) set(only, 'data-tau-proj-active', 'true');
      else only.removeAttribute('data-tau-proj-active');
      return;
    }
    const found = findProjectGroups(headers, sidebar);
    if (!found) return;
    const { container, groups } = found;
    const spans = headers.map(projectTitleSpan);
    const names = headers.map((h, i) => (spans[i]?.textContent || h.textContent || '').trim());
    if (names.some(name => !name)) return;
    const saved = readSavedProjectOrder();
    const { orderList, changed, orders, ranks } = tauProjectOrder(names, saved);
    if (changed) saveProjectOrder(orderList);
    set(container, 'data-tau-project-list', '');
    const memberSet = new Set(groups.flat());
    const children = [...container.children];
    const firstIdx = children.findIndex(ch => memberSet.has(ch));
    const lastIdx = children.findLastIndex(ch => memberSet.has(ch));
    children.forEach((child, idx) => {
      if (memberSet.has(child)) return;
      child.removeAttribute('data-tau-proj-item');
      if (child.style.order) child.style.order = '';
      if (idx < firstIdx) { set(child, 'data-tau-proj-head', ''); child.removeAttribute('data-tau-proj-tail'); }
      else if (idx > lastIdx) { set(child, 'data-tau-proj-tail', ''); child.removeAttribute('data-tau-proj-head'); }
    });
    const activeProjectId = new URLSearchParams(location.search).get('project') || null;
    const activeConvId = location.pathname.match(/^\/c\/([^/]+)\/?$/)?.[1] || null;
    groups.forEach((members, i) => {
      const cssOrder = String(10 + orders[i]);
      let hasActive = false;
      const checkScope = [headers[i].parentElement, ...members].filter(Boolean);
      for (const el of members) {
        set(el, 'data-tau-proj-item', '');
        el.removeAttribute('data-tau-proj-head');
        el.removeAttribute('data-tau-proj-tail');
        if (el.style.order !== cssOrder) el.style.order = cssOrder;
      }
      for (const el of checkScope) {
        if (hasActive) break;
        if (el.matches?.('.bg-sidebar-secondary') || el.querySelector?.('[data-testid="conversation-row-sidebar"].bg-sidebar-secondary, [data-testid="conversation-row-sidebar"] > .bg-sidebar-secondary')) {
          hasActive = true;
        } else if (activeConvId && el.querySelector?.('a[href^="/c/' + activeConvId + '"]')) {
          hasActive = true;
        } else if (activeProjectId) {
          const links = el.matches?.('a[href*="project="]') ? [el] : [...(el.querySelectorAll?.('a[href*="project="]') || [])];
          if (links.some(a => parseProjectParam(a.getAttribute('href')) === activeProjectId)) hasActive = true;
        }
      }
      if (spans[i]) set(spans[i], 'data-tau-proj-no', String(ranks[i]).padStart(2, '0'));
      if (hasActive) set(headers[i], 'data-tau-proj-active', 'true');
      else headers[i].removeAttribute('data-tau-proj-active');
    });
  }
  /* Bee sprites beside "Open the Swarm UI" links become the coordinator totem. */
  function tagSwarmLinks() {
    if (!sprite.firstElementChild) return;
    for (const [selector, kind] of [[hooks['swarm-link'], 'link'], [hooks['swarm-tab'], 'tab']]) {
      if (!selector) continue;
      for (const control of document.querySelectorAll(selector)) {
        const bee = [...control.querySelectorAll('img')].find(isTauSwarmImage);
        if (!bee || bee.nextElementSibling?.matches('[data-tau-inline-owned="bee"]')) continue;
        const totem = document.createElement('span');
        totem.dataset.tauInlineOwned = 'bee';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('width', kind === 'tab' ? '16' : '14');
        svg.setAttribute('height', kind === 'tab' ? '16' : '14');
        svg.setAttribute('viewBox', '0 0 16 16');
        svg.setAttribute('aria-hidden', 'true');
        const use = document.createElementNS(svgNS, 'use');
        use.setAttribute('href', '#tau-inline-role-coordinator');
        svg.append(use);
        totem.append(svg);
        bee.after(totem);
        bee.setAttribute('data-tau-bee', '');
        control.setAttribute('data-tau-swarm-' + kind, '');
      }
    }
  }

  function tagWorkspace(matchedSvgs) {
    const matchedHooks = new Set();
    const mark = (el, kind) => { if (el) { set(el, 'data-tau-hook', kind); matchedHooks.add(el); } };
    for (const kind of ['cancel', 'attention', 'worked', 'files', 'artifact', 'turn', 'section', 'voice']) {
      if (!hooks[kind]) continue;
      for (const el of document.querySelectorAll(hooks[kind])) {
        mark(el, ['files', 'artifact'].includes(kind) ? el.dataset.testid : kind);
      }
    }
    for (const copy of document.querySelectorAll(hooks['copy-code'] || 'pre button[aria-label="Copy code"]')) {
      const pre = copy.closest('pre');
      const header = copy.parentElement?.parentElement;
      if (header && pre?.firstElementChild?.firstElementChild === header && header.firstElementChild !== copy.parentElement) {
        mark(header, 'code-header');
        mark(copy, 'code-copy');
      }
    }
    for (const label of document.querySelectorAll(hooks['overview-label'] || '.tau-no-hook')) {
      if (!/^(Overview|Background Tasks|Artifacts|概覽|概览|后台任务|後台工作|制品|產物)$/.test(label.textContent.trim()) ||
          !label.classList.contains('select-none')) continue;
      mark(label.parentElement, 'overview-heading');
      const count = label.nextElementSibling;
      if (/^\d+$/.test(count?.textContent.trim() || '')) mark(count, 'overview-count');
    }
    for (const row of document.querySelectorAll(hooks['overview-row'] || '[data-testid^="overview-panel-row-"]')) {
      if (row.querySelector('.google-symbols[data-tau-icon]')) continue;
      const tid = (row.dataset.testid || '').toLowerCase();
      const txt = (row.textContent || '').trim().toLowerCase();
      let glyph = null;
      if (/diff/.test(tid)) glyph = 'diff';
      else if (/review|change/.test(tid) || /^(review|changes|审查|变更)/.test(txt)) glyph = 'review';
      else if (/artifact|doc/.test(tid) || /^(artifacts?|制品|产物)/.test(txt)) glyph = 'artifact-doc';
      else if (/terminal|shell|cmd|background|task/.test(tid) || /^(terminal|background|终端|后台)/.test(txt)) glyph = 'terminal';
      else if (/plugin|extension|mcp|tool/.test(tid) || /^(plugins?|extensions?|插件|扩展)/.test(txt)) glyph = 'plugins';
      else if (/subagent|agent|swarm/.test(tid) || /^(subagents?|agents?|子代理)/.test(txt)) glyph = 'subagent';
      if (!glyph) continue;
      const svg = findHostSvg(row);
      if (svg && drawIcon(svg, glyph)) matchedSvgs?.add(svg);
    }
    for (const iconEl of document.querySelectorAll(hooks['overview-artifact'] || '.tau-no-hook')) {
      const path = iconEl.querySelector('path');
      if (!path) continue;
      const shape = path.getAttribute('d') || '';
      if (shape.startsWith('M240-294.23')) { if (drawIcon(iconEl, 'artifact-code')) matchedSvgs?.add(iconEl); }
      else if (shape.startsWith('M330-250')) { if (drawIcon(iconEl, 'artifact-doc')) matchedSvgs?.add(iconEl); }
    }
    for (const el of document.querySelectorAll('[data-tau-hook]')) {
      if (!matchedHooks.has(el)) el.removeAttribute('data-tau-hook');
    }
  }
  /* Sidebar rows: mirror the sidecar's run state onto each conversation row. */
  let rowStates = {};
  function tagRows() {
    if (!hooks.row || !hooks['row-link']) return;
    for (const row of document.querySelectorAll(hooks.row)) {
      const id = tauRowConversationId(row.querySelector(hooks['row-link'])?.getAttribute('href'));
      const raw = id ? rowStates[id] : null;
      const state = raw === 'waiting' ? 'approval' : raw;
      if (['working', 'approval', 'stalled'].includes(state)) set(row, 'data-tau-row-state', state);
      else if (row.hasAttribute('data-tau-row-state')) row.removeAttribute('data-tau-row-state');
    }
  }

  function clearHostDecorations() {
    clearProjectOrder();
    icon.remove();
    document.querySelectorAll('[data-tau-home-pane]').forEach(el => el.removeAttribute('data-tau-home-pane'));
    document.querySelectorAll('[data-tau-row-state],[data-tau-perm],[data-tau-bee],[data-tau-swarm-link],[data-tau-swarm-tab],[data-tau-hook],[data-tau-composer-state]').forEach(el => {
      for (const name of ['data-tau-row-state', 'data-tau-perm', 'data-tau-bee', 'data-tau-swarm-link', 'data-tau-swarm-tab', 'data-tau-hook', 'data-tau-composer-state']) el.removeAttribute(name);
    });
    document.querySelectorAll('[data-tau-icon],[data-tau-inline-state],[data-tau-inline-avatar]').forEach(el => {
      el.removeAttribute('data-tau-icon');
      el.removeAttribute('data-tau-inline-state');
      el.removeAttribute('data-tau-inline-avatar');
    });
    document.querySelectorAll('[data-tau-inline-owned],[data-tau-icon-render]').forEach(el => el.remove());
    document.querySelectorAll('.surface-composer').forEach(el => el.style.removeProperty('--tau-comp-top'));
  }

  return {
    sync,
    syncSettings() { clearProjectOrder(); refreshSettings(); },
    suspend() {
      clearInterval(guideTimer);
      home.dispose();
      toasts.clear();
      clearHostDecorations();
      refreshSettings();
    },
    openGuide,
    update(data) {
      latestUsage = data || null;
      rowStates = data?.states || {}; connection = data?.quotaConnection; source = data?.quotaSource;
      if (document.documentElement.dataset.tauSkin === 'on') {
        home.update(data);
        toasts.update(data);
        sync();
      } else {
        home.setData(data);
        toasts.update(data);
        clearProjectOrder();
        refreshSettings();
      }
    },
    dispose() {
      clearInterval(guideTimer);
      document.removeEventListener('click', onSettingsClick, true);
      home.dispose();
      toasts.dispose();
      clearHostDecorations();
      for (const el of [section, icon, sprite]) el.remove();
    },
  };
}

function tauProjectOrder(names, savedOrder = []) {
  const seen = new Map();
  const keys = names.map(name => {
    const count = (seen.get(name) || 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name}\0${count}`;
  });
  const orderList = [...savedOrder];
  const known = new Set(orderList);
  let changed = false;
  for (const key of keys) {
    if (!key || known.has(key)) continue;
    orderList.push(key);
    known.add(key);
    changed = true;
  }
  const orders = keys.map(key => orderList.indexOf(key));
  const ranked = keys.map((key, i) => ({ i, order: orders[i] })).sort((a, b) => a.order - b.order);
  const ranks = new Array(keys.length);
  ranked.forEach((item, idx) => { ranks[item.i] = idx + 1; });
  return { orderList, changed, orders, ranks };
}

function tauProjectCount(data, projectId) {
  if (!projectId || data?.projectCountsComplete !== true) return undefined;
  const counts = data.projectCounts || {};
  return Object.hasOwn(counts, projectId) ? counts[projectId] : 0;
}

function tauResolveHomeNumber({ projectId, projectInfo, sidecarCount, cachedCount, todayCount } = {}) {
  const validInt = n => Number.isSafeInteger(n) && n >= 0;
  if (projectId) {
    let count = 0;
    let source = 'fallback';
    if (projectInfo && projectInfo.expanded && !projectInfo.truncated && validInt(projectInfo.domCount)) {
      count = projectInfo.domCount;
      source = 'dom';
    } else if (validInt(sidecarCount)) {
      count = sidecarCount;
      source = 'sidecar';
    } else if (validInt(cachedCount)) {
      count = cachedCount;
      source = 'cache';
    }
    const text = String(count + 1).padStart(3, '0');
    return { text, count, projectName: projectInfo?.name || projectId, isProject: true, source };
  }
  if (Number.isFinite(todayCount) && todayCount >= 0) {
    const count = Math.floor(todayCount);
    return { text: String(count + 1).padStart(3, '0'), count, projectName: '', isProject: false, source: 'today' };
  }
  return { text: '', count: null, projectName: '', isProject: false, source: 'none' };
}

function tauRowConversationId(href) {
  return /^\/c\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:[/?#]|$)/i.exec(href || '')?.[1] || null;
}

function isTauSwarmImage(node) {
  const src = node.getAttribute('src') || '';
  return /%3ctitle%3eswarm%3c%2ftitle%3e/i.test(src) || /^swarm$/i.test(node.getAttribute('alt') || '');
}

function tagTauInlineSwarm(sprite, ns) {
  if (!sprite.firstElementChild) return;
  const totems = ['totem-pixel', 'totem-registration', 'totem-datatag', 'totem-caution'];
  const nums = new Map();
  let previous = -1;
  const statuses = {
    working: ['ACTIVE', 'st-working'], done: ['DONE', 'st-done'],
    approval: ['ACTION', 'st-approval'], stalled: ['STALL', 'st-stalled'],
    paused: ['QUOTA', 'st-paused'],
    waiting: ['STANDBY', 'st-waiting'], killed: ['RETIRED', 'st-killed'],
  };
  const shape = (glyph, size) => {
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', size); svg.setAttribute('height', size);
    svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#tau-inline-' + glyph);
    svg.append(use);
    return svg;
  };
  for (const card of document.querySelectorAll('[data-testid="conversation-view"] :is([data-testid="swarm-member-card"], .o2-mrow)')) {
    const avatar = card.querySelector('[data-testid="swarm-member-avatar"], .o2-mav');
    const heading = card.querySelector('[data-testid="swarm-member-heading"], .o2-mwho');
    const member = card.querySelector('[data-testid="swarm-member-name"], .o2-mauth');
    if (!avatar || !heading || !member) continue;
    const name = member.textContent.trim().replace(/^@/, '');
    const role = card.classList.contains('coord') ? 'coordinator'
      : /^(coordinator|verifier|monitor)(?:\b|[_-])/i.exec(name)?.[1]?.toLowerCase();
    if (role !== 'coordinator' && !nums.has(name)) nums.set(name, nums.size + 1);
    let index = Array.from(name).reduce((n, c) => (Math.imul(n, 31) + c.codePointAt(0)) >>> 0, 0) % totems.length;
    if (index === previous) index = (index + 1) % totems.length;
    previous = index;
    const glyph = role ? 'role-' + role : totems[index];
    const state = ['approval', 'stalled', 'paused', 'working', 'done', 'killed'].find(key => card.dataset.status === key)
      || (card.classList.contains('needs_you') ? 'approval'
        : card.classList.contains('quota_paused') ? 'paused'
        : ['stalled', 'working', 'done', 'killed'].find(key => card.classList.contains(key))) || 'waiting';
    card.dataset.tauInlineState = state;
    avatar.dataset.tauInlineAvatar = '';
    let image = avatar.querySelector('[data-tau-inline-owned]');
    if (!image) {
      image = document.createElement('span');
      image.dataset.tauInlineOwned = 'totem';
      avatar.append(image);
    }
    if (image.dataset.glyph !== glyph) { image.dataset.glyph = glyph; image.replaceChildren(shape(glyph, 16)); }
    let badge = heading.querySelector('[data-tau-inline-owned="badge"]');
    if (!badge) {
      badge = document.createElement('span');
      badge.dataset.tauInlineOwned = 'badge';
      heading.append(badge);
    }
    const label = String(role === 'coordinator' ? 0 : nums.get(name)).padStart(3, '0') + ' ' + statuses[state][0];
    if (badge.textContent !== label) badge.replaceChildren(shape(statuses[state][1], 11), document.createTextNode(label));
  }
}

const tauIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const tauCompact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const tauTokens = row => (row?.input || 0) + (row?.cache || 0) + (row?.output || 0);
const TAU_DIGIT_CODES = { '0':'lime', '1':'orange', '2':'cyan', '3':'red', '4':'lime', '5':'mint', '6':'magenta', '7':'orange', '8':'magenta', '9':'lime' };

function tauHasUnsentDraft() {
  if (typeof document === 'undefined') return false;
  for (const el of document.querySelectorAll('.surface-composer-card textarea, .surface-composer-card [contenteditable="true"]')) {
    if (!el.getClientRects?.().length) continue;
    const text = ('value' in el ? el.value : el.textContent) || '';
    if (text.trim()) return true;
  }
  return false;
}
function tauOpenConversation(id) {
  if (!tauIdPattern.test(id) || location.pathname === '/c/' + id) return false;
  const targetPath = '/c/' + id;
  // 1. Prefer clicking the host's native React Router sidebar link (instant SPA switch, zero reload).
  const link = typeof document !== 'undefined'
    ? [...document.querySelectorAll('a[href^="/c/' + id + '"]')].find(a => tauRowConversationId(a.getAttribute('href')) === id && a.isConnected !== false)
    : null;
  if (link) {
    link.click();
    return 'link';
  }
  // 2. If the row is collapsed or unmounted, trigger client-side SPA history navigation without reloading.
  const prevPaneId = typeof document !== 'undefined'
    ? document.querySelector('[data-testid="conversation-view"]')?.dataset?.quotablePaneCascadeId || null
    : null;
  const wasHome = typeof document !== 'undefined'
    ? Boolean(document.querySelector('[data-testid="home-greeting"]')?.getClientRects?.().length)
    : false;
  const prevUrl = location.pathname + location.search + location.hash;
  try {
    history.pushState(null, '', targetPath);
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  } catch {
    if (!tauHasUnsentDraft() || window.confirm('打开此会话？请先确认当前输入框中的草稿和附件已经处理。')) {
      location.assign(targetPath);
    }
    return 'assign';
  }
  // 3. Only fall back to hard navigation if the SPA router did not switch views within 320ms.
  setTimeout(() => {
    if (location.pathname !== targetPath) return;
    const curPaneId = document.querySelector('[data-testid="conversation-view"]')?.dataset?.quotablePaneCascadeId || null;
    const stillHome = Boolean(document.querySelector('[data-testid="home-greeting"]')?.getClientRects?.().length);
    const unchanged = curPaneId === id ? false : (prevPaneId ? curPaneId === prevPaneId : (wasHome && stillHome));
    if (!unchanged) return;
    if (tauHasUnsentDraft() && !window.confirm('当前页面未能直接切换，是否刷新并打开此会话？请确认草稿已处理。')) {
      try { history.replaceState(null, '', prevUrl); } catch {}
      return;
    }
    location.assign(targetPath);
  }, 320);
  return 'spa';
}
function tauLinkTitleText(link) {
  if (!link) return '';
  if (typeof link.cloneNode === 'function') {
    const copy = link.cloneNode(true);
    copy.querySelectorAll?.('time, .tabular-nums, .agy-row-actions, [data-testid="attention-dot"], [data-testid="status-loading-spinner"], [data-testid="status-unread-dot"]').forEach(el => el.remove());
    const clean = (copy.textContent || '').trim();
    if (clean) return clean;
  }
  return (link.textContent || '').trim().replace(/\s*\d+\s*[mhd]$/i, '');
}
function tauConversationTitle(id, data, knownTitles = null) {
  const fromTitles = data?.titles?.[id];
  const fromTop = data?.top?.find(row => row.id === id)?.title;
  const fromKnown = knownTitles?.get(id);
  const link = typeof document !== 'undefined'
    ? [...document.querySelectorAll('a[href^="/c/' + id + '"]')].find(a => tauRowConversationId(a.getAttribute('href')) === id)
    : null;
  const fromDom = tauLinkTitleText(link);
  return fromTitles || fromTop || fromDom || fromKnown || '会话 ' + id.slice(0, 8);
}

function tauLocalDayKey(now = new Date()) {
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
}

function tauHomeCachePayload(data, day = tauLocalDayKey()) {
  if (!data || typeof data !== 'object') return null;
  const top = Array.isArray(data.top)
    ? data.top.filter(r => r && tauIdPattern.test(r.id)).slice(0, 3).map(r => ({ id: r.id, title: r.title, total: r.total || 0 }))
    : [];
  return {
    day,
    available: Boolean(data.available),
    todayCount: Number.isFinite(data.todayCount) ? data.todayCount : null,
    top,
    today: data.today || null,
    week: data.week || null,
    projectCounts: data.projectCounts && typeof data.projectCounts === 'object' ? data.projectCounts : null,
    projectCountsComplete: data.projectCountsComplete === true,
    quota: data.quota || null,
  };
}

function tauHydrateHomeCache(cached, day = tauLocalDayKey()) {
  if (!cached || typeof cached !== 'object') return null;
  const sameDay = cached.day === day;
  const hasProjects = cached.projectCountsComplete === true && cached.projectCounts && typeof cached.projectCounts === 'object';
  if (!sameDay && !hasProjects && !cached.quota && !cached.week) return null;
  return {
    available: sameDay ? Boolean(cached.available) : Boolean(cached.week),
    todayCount: sameDay && Number.isFinite(cached.todayCount) ? cached.todayCount : undefined,
    top: sameDay && Array.isArray(cached.top) ? cached.top.filter(r => r && tauIdPattern.test(r.id)).slice(0, 3) : [],
    today: sameDay ? (cached.today || null) : null,
    week: cached.week || null,
    running: 0,
    waiting: 0,
    projectCounts: hasProjects ? cached.projectCounts : null,
    projectCountsComplete: hasProjects,
    quota: cached.quota || null,
  };
}

/* Home poster (MK.III): Custom 72x96 Modular SVG Numerals + T08 12fps Bayer wave + T02 ASCII decode + Top Ticker. */
function mountTauHome(svgNS = 'http://www.w3.org/2000/svg', scanProjects = () => new Map()) {
  const PROJECT_COUNTS_KEY = 'tau-skin.project-counts.v1';
  const HOME_CACHE_KEY = 'tau-skin.home-cache.v1';
  const readHomeCache = () => {
    try { return tauHydrateHomeCache(JSON.parse(localStorage.getItem(HOME_CACHE_KEY) || 'null')); }
    catch { return null; }
  };
  const writeHomeCache = next => {
    const packed = tauHomeCachePayload(next);
    if (!packed) return;
    try { localStorage.setItem(HOME_CACHE_KEY, JSON.stringify(packed)); } catch {}
  };
  const readProjectCounts = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(PROJECT_COUNTS_KEY) || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch { return {}; }
  };
  const writeProjectCount = (projectId, count) => {
    if (!projectId || !Number.isSafeInteger(count) || count < 0) return;
    try {
      const counts = readProjectCounts();
      if (counts[projectId] === count) return;
      counts[projectId] = count;
      localStorage.setItem(PROJECT_COUNTS_KEY, JSON.stringify(counts));
    } catch {}
  };
  const deco = document.createElement('div');
  deco.id = 'tau-home-deco';
  deco.setAttribute('aria-hidden', 'true');
  deco.innerHTML = '<div class="ticker"><div></div></div>' +
    '<span class="crop c1"></span><span class="crop c2"></span><span class="crop c3"></span><span class="crop c4"></span>' +
    '<div class="coord"><svg class="reg" viewBox="0 0 48 48" aria-hidden="true"><use href="#tau-inline-hud-reg"/></svg><span class="ops">TAU // OPS TERMINAL</span><span class="sub">ANTIGRAVITY</span><span class="clock"></span></div>' +
    '<div class="big-wrap"><div class="big"></div><div class="big-meta"><svg class="barcode" viewBox="0 0 160 32" aria-hidden="true"><use href="#tau-inline-hud-barcode"/></svg><span class="big-tag">DOSSIER // LIVE</span></div></div>' +
    '<svg class="ruler" viewBox="0 0 322 30" aria-hidden="true"><use href="#tau-inline-hud-ruler"/></svg>' +
    '<canvas></canvas>';
  const resume = document.createElement('nav');
  resume.id = 'tau-home-resume';
  resume.setAttribute('aria-label', '今日会话');
  resume.addEventListener('click', event => {
    const button = event.target.closest('button[data-id]');
    if (button) tauOpenConversation(button.dataset.id);
  });
  const canvas = deco.querySelector('canvas');
  const bigEl = deco.querySelector('.big');
  const opsEl = deco.querySelector('.ops');
  const subEl = deco.querySelector('.sub');
  const bigTagEl = deco.querySelector('.big-tag');
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  let pane = null;
  let data = readHomeCache();
  let ditherTimer = 0;
  let ditherTick = 0;
  let ditherSizeKey = '';
  let lastDitherState = '';
  let resumeKey = '';
  let bigKey = '';
  let opsTarget = '';
  let rollTimer = 0;
  let decodeTimer = 0;
  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const canvasObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => {
        if (pane && document.documentElement.dataset.tauSkin === 'on') drawDither(ditherTick * 0.14);
      })
    : null;

  function buildBigSvg(str) {
    const digits = str.replace(/[^0-9]/g, '');
    if (digits.length >= 4) bigEl.dataset.digits = String(digits.length);
    else delete bigEl.dataset.digits;
    const frag = document.createDocumentFragment();
    for (const ch of digits) {
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 72 96');
      svg.setAttribute('aria-hidden', 'true');
      svg.dataset.code = TAU_DIGIT_CODES[ch] || 'lime';
      const use = document.createElementNS(svgNS, 'use');
      use.setAttribute('href', '#tau-inline-num-' + ch);
      svg.append(use);
      frag.append(svg);
    }
    bigEl.replaceChildren(frag);
  }
  function renderBig(target) {
    if (!target) {
      clearInterval(rollTimer); rollTimer = 0;
      bigEl.replaceChildren();
      delete bigEl.dataset.digits;
      bigKey = '';
      return;
    }
    if (target === bigKey) return;
    const prev = bigKey;
    bigKey = target;
    clearInterval(rollTimer);
    rollTimer = 0;
    if (!prev || isTauCalmMotion()) { buildBigSvg(target); return; }
    let frame = 0;
    const total = Math.max(7, 4 + target.length);
    rollTimer = setInterval(() => {
      frame++;
      const stepStr = target.split('').map((ch, idx) => {
        if (!/^[0-9]$/.test(ch) || frame >= 4 + idx || frame >= total) return ch;
        return String((parseInt(ch, 10) + (total - frame) * 3 + idx) % 10);
      }).join('');
      buildBigSvg(stepStr);
      if (frame >= total) { clearInterval(rollTimer); rollTimer = 0; }
    }, 36);
  }
  function runDecode(target = 'TAU // OPS TERMINAL · MK.III') {
    clearInterval(decodeTimer);
    decodeTimer = 0;
    if (isTauCalmMotion()) { text(opsEl, target); return; }
    const pool = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/_+#';
    let frame = 0;
    decodeTimer = setInterval(() => {
      frame += 2;
      opsEl.textContent = target.split('').map((ch, idx) => {
        if (ch === ' ' || ch === '/' || ch === '·' || ch === '.' || ch === '#') return ch;
        return idx < frame ? ch : pool[(frame * 3 + idx * 7) % pool.length];
      }).join('');
      if (frame >= target.length) { clearInterval(decodeTimer); decodeTimer = 0; text(opsEl, target); }
    }, 28);
  }
  function drawDither(phase) {
    const root = document.documentElement;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const px = 4, w = Math.ceil(box.width / px), h = Math.ceil(box.height / px);
    const style = getComputedStyle(root);
    const lit = style.getPropertyValue('--tau-slab').trim() || style.getPropertyValue('--tau-sig').trim();
    const dim = style.getPropertyValue('--tau-border-strong').trim();
    const stateKey = w + 'x' + h + '|' + phase.toFixed(3) + '|' + lit + '|' + dim;
    if (stateKey === lastDitherState) return;
    lastDitherState = stateKey;
    const sizeKey = w + 'x' + h;
    if (sizeKey !== ditherSizeKey) { canvas.width = w; canvas.height = h; ditherSizeKey = sizeKey; }
    const g = canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const wave = Math.sin(x * 0.14 + phase) * Math.cos(y * 0.17 - phase * 0.7) * 0.16;
        const grad = Math.pow(1 - x / w, 1.35) * 0.58 + (y / h) * 0.44 + wave;
        const threshold = (bayer[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
        if (grad > threshold) {
          g.fillStyle = grad > threshold + 0.34 ? lit : dim;
          g.fillRect(w - 1 - x, y, 1, 1);
        }
      }
    }
  }
  function startDither() {
    clearInterval(ditherTimer);
    ditherTimer = 0;
    if (isTauCalmMotion()) return;
    ditherTimer = setInterval(() => {
      if (!pane || document.hidden || document.documentElement.dataset.tauSkin !== 'on' || isTauCalmMotion()) return;
      // Pause ambient field while user is actively typing in the home composer.
      if (pane.querySelector('.surface-composer-card:focus-within')) return;
      ditherTick++;
      drawDither(ditherTick * 0.14);
    }, 88);
  }
  function release() {
    clearInterval(ditherTimer); ditherTimer = 0;
    clearInterval(rollTimer); rollTimer = 0;
    clearInterval(decodeTimer); decodeTimer = 0;
    canvasObserver?.disconnect();
    bigKey = '';
    resumeKey = '';
    ditherSizeKey = '';
    lastDitherState = '';
    opsTarget = '';
    if (pane) delete pane.dataset.tauHomePane;
    pane = null;
    deco.remove();
    resume.remove();
  }
  function render() {
    const now = new Date();
    text(deco.querySelector('.clock'), now.getFullYear() + '.' + String(now.getMonth() + 1).padStart(2, '0') + '.' +
      String(now.getDate()).padStart(2, '0') + ' · ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'));
    const projectId = new URLSearchParams(location.search).get('project') || null;
    const projects = scanProjects();
    const projectInfo = projectId ? projects.get(projectId) || null : null;
    const cachedCounts = projectId ? readProjectCounts() : null;
    const resolved = tauResolveHomeNumber({
      projectId,
      projectInfo,
      sidecarCount: tauProjectCount(data, projectId),
      cachedCount: projectId ? cachedCounts?.[projectId] : undefined,
      todayCount: data?.todayCount,
    });
    if (projectId && (resolved.source === 'dom' || resolved.source === 'sidecar')) {
      writeProjectCount(projectId, resolved.count);
    }
    renderBig(resolved.text);
    const totalProjects = projects.totalProjects ?? projects.size ?? 0;
    const sectorNo = projectInfo?.sectorNo || '';
    const nextOps = resolved.isProject
      ? (sectorNo ? 'SECTOR ' + sectorNo + ' // ' + resolved.projectName : 'SECTOR // ' + resolved.projectName)
      : (totalProjects > 0 ? 'SECTORS ' + String(totalProjects).padStart(2, '0') + ' // TAU OPS' : 'TAU // OPS TERMINAL');
    if (nextOps !== opsTarget) {
      opsTarget = nextOps;
      runDecode(opsTarget);
    }
    text(subEl, resolved.text ? 'NEXT #' + resolved.text + ' · ANTIGRAVITY' : 'MK.III · ANTIGRAVITY');
    text(bigTagEl, resolved.isProject && sectorNo ? 'SEC-' + sectorNo + ' // LIVE' : 'DOSSIER // LIVE');
    const items = [];
    const group = data?.quota?.groups?.[0];
    if (group) {
      const pct = w => {
        if (w.expired || (Number.isFinite(w.resetAt) && w.resetAt <= +now)) return '等待刷新';
        return Number.isFinite(w.remaining) ? Math.floor(Math.max(0, Math.min(100, w.remaining))) + '%' : '—';
      };
      items.push('额度 ' + [group.fiveHour && '5H ' + pct(group.fiveHour), group.weekly && 'WK ' + pct(group.weekly)].filter(Boolean).join(' · '));
    }
    if (data?.available) {
      const { input = 0, cache = 0 } = data.today || {};
      items.push('今日 ' + tauCompact.format(tauTokens(data.today)) + ' TOK');
      if (input + cache) items.push('缓存 ' + Math.round(100 * cache / (input + cache)) + '%');
      items.push('本周 ' + tauCompact.format(tauTokens(data.week)) + ' TOK');
    }
    if (data) items.push('运行中 ' + (data.running || 0) + ' · 待确认 ' + (data.waiting || 0));
    if (Number.isFinite(data?.todayCount)) items.push('今日会话 ' + data.todayCount);
    items.push('TAU // MK.III');
    const line = items.map(item => '<span>' + item.replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;') + '</span><i>■</i>').join('');
    const ticker = deco.querySelector('.ticker > div');
    if (ticker.dataset.key !== line) { ticker.dataset.key = line; ticker.innerHTML = line; }
    drawDither(ditherTick * 0.14);
  }
  function renderResume(greeting) {
    const top = (data?.top || []).filter(row => tauIdPattern.test(row.id)).slice(0, 3);
    const key = JSON.stringify(top.map(row => [row.id, row.total, data?.states?.[row.id], tauConversationTitle(row.id, data)]));
    if (!top.length) { resume.remove(); resumeKey = ''; return; }
    if (resume.parentElement !== greeting) greeting.append(resume);
    if (key === resumeKey && resume.childElementCount) return;
    const focusedId = resume.contains(document.activeElement)
      ? document.activeElement.closest('button[data-id]')?.dataset.id || null
      : null;
    resumeKey = key;
    resume.replaceChildren();
    const head = document.createElement('div');
    head.className = 'h';
    head.innerHTML = '<b>RESUME</b><i></i><svg class="node" viewBox="0 0 16 16" aria-hidden="true"><use href="#tau-inline-hud-divider-node"/></svg><i></i><span>今日会话 · 按用量</span>';
    const row = document.createElement('div');
    row.className = 'row';
    const labels = { approval: '待确认', waiting: '待确认', working: 'LIVE', stalled: '无响应' };
    top.forEach((record, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.id = record.id;
      const no = document.createElement('span'); no.className = 'no'; no.textContent = String(i + 1).padStart(2, '0');
      const t = document.createElement('span'); t.className = 't';
      const b = document.createElement('b'); b.textContent = tauConversationTitle(record.id, data);
      const sub = document.createElement('span'); sub.className = 'sub';
      const meta = document.createElement('span'); meta.textContent = tauCompact.format(record.total || 0) + ' TOK';
      sub.append(meta);
      const state = data?.states?.[record.id];
      if (labels[state]) { const st = document.createElement('span'); st.className = 'st'; st.dataset.state = state; st.textContent = labels[state]; sub.append(st); }
      t.append(b, sub);
      button.append(no, t);
      row.append(button);
    });
    resume.append(head, row);
    if (focusedId) resume.querySelector('button[data-id="' + focusedId + '"]')?.focus({ preventScroll: true });
  }
  const visibleGreeting = () => [...document.querySelectorAll('[data-testid="home-greeting"]')].find(el => {
    const r = el.getClientRects();
    return r.length > 0 && (el.offsetWidth > 0 || el.offsetHeight > 0);
  });
  function sync() {
    const greeting = visibleGreeting();
    const next = greeting && (greeting.closest('.agy-home') || greeting.closest('.agy-sheet') || greeting.parentElement);
    if (!next) { if (pane) release(); return; }
    if (pane !== next) {
      release();
      pane = next;
      pane.dataset.tauHomePane = getComputedStyle(pane).position === 'static' ? 'static' : 'positioned';
      if (deco.parentElement !== pane) pane.prepend(deco);
      canvasObserver?.observe(canvas);
      startDither();
    } else {
      if (deco.parentElement !== pane) pane.prepend(deco);
      if (isTauCalmMotion() && ditherTimer) { clearInterval(ditherTimer); ditherTimer = 0; }
      else if (!isTauCalmMotion() && !ditherTimer) startDither();
    }
    render();
    renderResume(greeting);
  }
  return {
    sync,
    setData(next) { if (next) { data = next; writeHomeCache(next); } },
    update(next) {
      if (next) { data = next; writeHomeCache(next); }
      if (pane) { render(); const greeting = visibleGreeting(); if (greeting) renderResume(greeting); }
    },
    dispose: release,
  };
}

/* Toasts for Tau's own events only (T12 perforated ticket + stepped TTL bar). */
function mountTauToasts() {
  const box = document.createElement('div');
  box.id = 'tau-toasts';
  box.dataset.tauOwned = 'toasts';
  const announcement = document.createElement('span');
  announcement.className = 'tau-sr-only';
  announcement.dataset.tauOwned = 'toast-sr';
  announcement.setAttribute('role', 'status');
  document.body.append(box, announcement);
  const glyph = { approval: 'st-approval', stalled: 'st-stalled', done: 'st-done', quota: 'st-paused' };
  const expiry = new Map();
  let previous = null;
  let seen = new Set();
  const lowQuota = new Set();
  const ending = new Set();
  const knownTitles = new Map();
  const rememberTitle = (id, title) => {
    if (!id || !title || /^会话 [0-9a-f]{8}$/i.test(title)) return;
    knownTitles.delete(id);
    knownTitles.set(id, title);
    while (knownTitles.size > 100) knownTitles.delete(knownTitles.keys().next().value);
  };
  const harvestTitles = data => {
    for (const [id, title] of Object.entries(data?.titles || {})) rememberTitle(id, title);
    for (const row of data?.top || []) rememberTitle(row?.id, row?.title);
    for (const id of [...Object.keys(data?.states || {}), ...ending]) {
      const link = [...document.querySelectorAll('a[href^="/c/' + id + '"]')].find(a => tauRowConversationId(a.getAttribute('href')) === id);
      const fromDom = tauLinkTitleText(link);
      if (fromDom) rememberTitle(id, fromDom);
    }
  };
  const current = () => location.pathname.match(/^\/c\/([^/]+)\/?$/)?.[1];
  function clear() {
    expiry.forEach(id => clearTimeout(id));
    expiry.clear();
    box.replaceChildren();
    ending.clear();
    seen = new Set();
  }
  function show(kind, label, message, id) {
    const ttlMs = kind === 'approval' ? 10000 : 6000;
    const toast = document.createElement('button');
    toast.type = 'button';
    toast.className = 'tau-toast';
    toast.dataset.kind = kind;
    toast.style.setProperty('--tau-ttl', (ttlMs / 1000) + 's');
    const k = document.createElement('span'); k.className = 'k';
    k.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><use href="#tau-inline-' + glyph[kind] + '"/></svg>';
    const b = document.createElement('span'); b.className = 'b';
    const t = document.createElement('span'); t.className = 't'; t.textContent = label;
    const p = document.createElement('p'); p.textContent = message;
    b.append(t, p);
    const ttl = document.createElement('span'); ttl.className = 'ttl'; ttl.setAttribute('aria-hidden', 'true');
    toast.append(k, b, ttl);
    const cancel = () => { clearTimeout(expiry.get(toast)); expiry.delete(toast); };
    const remove = () => { cancel(); toast.remove(); };
    const schedule = () => {
      cancel();
      expiry.set(toast, setTimeout(remove, ttlMs));
    };
    toast.addEventListener('focus', cancel);
    toast.addEventListener('blur', schedule);
    toast.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      remove();
      box.querySelector('button')?.focus();
    });
    toast.addEventListener('click', () => { remove(); if (id) tauOpenConversation(id); });
    box.prepend(toast);
    while (box.childElementCount > 3) {
      const old = [...box.children].reverse().find(node => node !== document.activeElement);
      if (!old) break;
      clearTimeout(expiry.get(old));
      expiry.delete(old);
      old.remove();
    }
    announcement.textContent = label + ' · ' + message;
    schedule();
  }
  function update(data) {
    if (!data) return;
    harvestTitles(data);
    if (document.documentElement.dataset.tauSkin !== 'on') {
      ending.clear();
      seen = new Set((data.alerts || []).map(alert => alert.kind + ':' + alert.id));
      previous = data;
      return;
    }
    const here = current();
    const hidden = new Set(data.hiddenIds || []);
    const keys = new Set((data.alerts || []).map(alert => alert.kind + ':' + alert.id));
    if (previous) {
      for (const alert of data.alerts || []) {
        if (seen.has(alert.kind + ':' + alert.id) || alert.id === here || hidden.has(alert.id)) continue;
        const title = tauConversationTitle(alert.id, data, knownTitles);
        if (alert.kind === 'approval') show('approval', 'Action // 待确认', title, alert.id);
        else if (alert.kind === 'stalled') show('stalled', 'Stall // 无响应', title + ' · ' + Math.floor(alert.seconds / 60) + ' 分钟无输出', alert.id);
      }
      // A run must stay gone for two consecutive updates before it counts as finished (states can flap between steps).
      for (const id of [...ending]) {
        if (data.states?.[id]) { ending.delete(id); continue; }
        ending.delete(id);
        if (id !== here && !hidden.has(id)) show('done', 'Done // 回合结束', tauConversationTitle(id, data, knownTitles), id);
      }
      for (const [id, state] of Object.entries(previous.states || {})) {
        if (!data.states?.[id] && ['working', 'stalled'].includes(state) && !hidden.has(id)) ending.add(id);
      }
    }
    for (const group of data.quota?.groups || []) {
      for (const [label, window] of [['5 小时', group.fiveHour], ['本周', group.weekly]]) {
        if (!window) continue;
        const key = (group.id || group.name) + ':' + label;
        if (window.expired || (Number.isFinite(window.resetAt) && window.resetAt <= Date.now()) || window.remaining >= 20) { lowQuota.delete(key); continue; }
        if (lowQuota.has(key)) continue;
        lowQuota.add(key);
        if (previous) show('quota', 'Quota // ' + group.name, label + '额度剩 ' + window.remaining + '%', null);
      }
    }
    seen = keys;
    previous = data;
  }
  return { update, clear, dispose() { clear(); box.remove(); announcement.remove(); } };
}
