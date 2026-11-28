function restoreTauPreferences(storage, config) {
  const defaults = { palette:'acid', mode:'dark', motion:'full', enabled:true };
  const cleanMotion = value => value === 'off' ? 'calm' : (value === 'full' || value === 'calm') ? value : null;
  let local = null;
  try {
    const prefs = JSON.parse(storage.getItem('tau-skin.prefs.v1') || 'null');
    if (prefs && typeof prefs === 'object') local = {
      prefs, updatedAt:Number(storage.getItem('tau-skin.prefs.savedAt')) || 0, nonce:storage.getItem('tau-skin.nonce'),
    };
  } catch {}
  const saved = config.savedPreferences;
  const base = saved && (!local || saved.updatedAt >= local.updatedAt) ? saved : local;
  const merged = { ...defaults, ...base?.prefs };
  const prefs = {
    palette: merged.palette,
    mode: merged.mode,
    motion: cleanMotion(merged.motion) || defaults.motion,
    enabled: merged.enabled,
  };
  let nonce = base?.nonce ?? null;
  let changed = Boolean(local && (!saved || local.updatedAt > saved.updatedAt));
  if (config.prefs && String(config.nonce) !== nonce) {
    for (const key of Object.keys(prefs)) {
      if (!Object.hasOwn(config.prefs, key)) continue;
      if (key === 'motion') {
        const nextMotion = cleanMotion(config.prefs.motion);
        if (nextMotion) prefs.motion = nextMotion;
      } else {
        prefs[key] = config.prefs[key];
      }
    }
    nonce = String(config.nonce);
    changed = true;
  }
  if (config.enabled === false) prefs.enabled = false;
  return { prefs, nonce, updatedAt:base?.updatedAt || 0, changed };
}

/* tau-skin renderer runtime. Evaluated inside the Antigravity UI page.
   Must be idempotent: the injector re-runs it on every reload / skin edit. */
function tauSkinMain(config) {
  var doc = document, root = doc.documentElement;
  var prev = window.__tauSkin;
  if (prev && prev.version === config.version) return 'unchanged';
  if (prev) { try { prev.dispose({ keepAttr: true }); } catch (e) {} }

  var storage;
  try { storage = localStorage; } catch (e) {}
  var restored = restoreTauPreferences(storage, config);
  var { prefs, nonce, updatedAt } = restored;
  function mirror() {
    try {
      storage.setItem('tau-skin.prefs.v1', JSON.stringify(prefs));
      storage.setItem('tau-skin.prefs.savedAt', String(updatedAt));
      if (nonce !== null) storage.setItem('tau-skin.nonce', nonce);
      else storage.removeItem('tau-skin.nonce');
    } catch (e) {}
  }
  function save() {
    updatedAt = Math.max(Date.now(), updatedAt + 1);
    mirror();
    try { window[config.preferenceBinding]?.(JSON.stringify({ prefs, nonce, updatedAt })); } catch (e) {}
  }
  if (restored.changed) save();
  else if (updatedAt) mirror();

  var cleanups = [];
  var on = function (t, ev, fn, opt) { t.addEventListener(ev, fn, opt); cleanups.push(function () { t.removeEventListener(ev, fn, opt); }); };

  /* ---------- style element ---------- */
  function mount(el) { (doc.head || root).appendChild(el); return el; }
  function mountUi(el) { (doc.body || root).appendChild(el); return el; }
  var style = doc.getElementById('tau-skin-style') || mount(doc.createElement('style'));
  style.id = 'tau-skin-style';
  style.textContent = config.css;
  var fontSet = installTauFonts(config.fonts || []);

  /* ---------- host mode detection ---------- */
  function luminanceOf(color) {
    var m = /rgba?\(([^)]+)\)/.exec(color || ''); if (!m) return null;
    var p = m[1].split(',').map(parseFloat); if (p.length > 3 && p[3] < 0.9) return null;
    return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
  }
  function hostMode() {
    var cls = root.classList;
    var scheme = root.style.colorScheme;
    if (scheme === 'light' || scheme === 'dark') return scheme;
    if (cls.contains('light') || root.dataset.theme === 'light') return 'light';
    if (cls.contains('dark') || root.dataset.theme === 'dark') return 'dark';
    var was = root.getAttribute('data-tau-skin'); root.setAttribute('data-tau-skin', 'probe');
    var lum = luminanceOf(getComputedStyle(doc.body || root).backgroundColor);
    root.setAttribute('data-tau-skin', was || 'on');
    if (lum != null) return lum >= 145 ? 'light' : 'dark';
    return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  function clearSemanticTags() {
    doc.querySelectorAll('[data-tau-role],[data-tau-status]').forEach(function (n) {
      n.removeAttribute('data-tau-role');
      n.removeAttribute('data-tau-status');
    });
  }
  function apply() {
    root.setAttribute('data-tau-skin', prefs.enabled ? 'on' : 'off');
    root.setAttribute('data-tau-mode', prefs.mode === 'host' ? hostMode() : prefs.mode);
    root.setAttribute('data-tau-palette', prefs.palette);
    root.setAttribute('data-tau-motion', prefs.motion === 'calm' ? 'calm' : 'full');
    hud.setEnabled(prefs.enabled);
    if (prefs.enabled) {
      addons.sync();
    } else {
      addons.suspend();
      clearSemanticTags();
    }
    syncSys();
    frame.style.display = prefs.enabled ? '' : 'none';
    sys.querySelectorAll('button[data-k]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(isSelected(b)));
    });
    sys.querySelector('.tau-state').textContent = prefs.enabled ? 'SKIN ON' : 'SKIN OFF';
  }

  /* ---------- skin-owned overlays ---------- */
  var frame = doc.getElementById('tau-skin-frame') || mountUi(doc.createElement('div'));
  frame.id = 'tau-skin-frame'; frame.setAttribute('aria-hidden', 'true');

  var sys = doc.getElementById('tau-skin-sys') || mountUi(doc.createElement('div'));
  sys.id = 'tau-skin-sys';
  var opt = function (k, v, label) { return '<button data-k="' + k + '" data-v="' + v + '">' + label + '</button>'; };
  sys.innerHTML =
    '<div class="tau-drawer" role="group" aria-label="tau-skin">' +
      '<div class="tau-row"><span class="tau-tag">TAU // SYS</span></div>' +
      '<div class="tau-row"><span>色票</span>' + opt('palette', 'acid', '酸性绿') + opt('palette', 'industrial', '工业橙') + opt('palette', 'polar', '极地蓝') + opt('palette', 'cmyk', 'CMYK') + '</div>' +
      '<div class="tau-row"><span>明暗</span>' + opt('mode', 'host', '跟随') + opt('mode', 'dark', '深色') + opt('mode', 'light', '浅色') + '</div>' +
      '<div class="tau-row"><span>动效</span>' + opt('motion', 'full', '完整') + opt('motion', 'calm', '克制') + '</div>' +
      '<div class="tau-row"><span class="tau-status-note" data-hud-status hidden></span></div>' +
      '<div class="tau-row"><span class="tau-status-note" data-swarm-status hidden>SWARM: N/A</span></div>' +
      '<div class="tau-row"><span>皮肤</span>' + opt('enabled', 'true', '开') + opt('enabled', 'false', '关') + '<span style="width:auto">⌃⌥⇧S</span></div>' +
    '</div>' +
    '<button type="button" class="tau-grip" aria-expanded="false" aria-label="Tau 皮肤选项"><span class="tau-led"></span><span class="tau-state">SKIN ON</span></button>';
  function isSelected(b) { return String(prefs[b.dataset.k]) === b.dataset.v; }
  function choose(b) {
    var k = b.dataset.k, v = b.dataset.v;
    prefs[k] = k === 'enabled' ? v === 'true' : v;
    save(); apply();
  }
  var paletteCards = {
    acid: ['01', 'Acid', '酸性战术', '#c8ff00'],
    industrial: ['02', 'Industrial', '工业重橙', '#ff5500'],
    polar: ['03', 'Polar', '极地光学', '#00d8ff'],
    cmyk: ['04', 'CMYK', '瑞士四色', 'linear-gradient(90deg,#00b7eb 0 33%,#ff2d95 33% 66%,#ffe600 66%)']
  };
  var choices = Array.from(sys.querySelectorAll('.tau-row:has(button[data-k])'), function (row) {
    var label = row.firstElementChild.textContent;
    if (label === '色票') {
      return '<div class="tau-appearance-row"><span>色票</span><div class="tau-pcards" role="group" aria-label="色票">' +
        Object.keys(paletteCards).map(function (k) {
          var c = paletteCards[k];
          return '<button class="tau-pc" data-k="palette" data-v="' + k + '" style="--chip:' + c[3] + '"><span class="no">' + c[0] +
            '</span><b>' + c[1] + '</b><small>' + c[2] + '</small></button>';
        }).join('') + '</div></div>';
    }
    var group = Array.from(row.querySelectorAll('button[data-k]'), b => b.outerHTML).join('');
    return '<div class="tau-appearance-row"><span>' + label +
      (label === '皮肤' ? ' <kbd>⌃⌥⇧S</kbd>' : '') +
      '</span><div class="tau-appearance-choices" role="group" aria-label="' + label + '">' + group + '</div></div>';
  }).join('');
  var addons = mountTauAddons({ hooks: config.selectors?.host || {}, glyphs: config.glyphs, sys: sys, options: choices, choose: choose, selected: isSelected });
  on(sys, 'click', function (e) {
    var b = e.target.closest('button[data-k]');
    if (b) { choose(b); return; }
    var grip = e.target.closest('.tau-grip');
    if (grip) {
      var open = sys.dataset.open !== '1';
      sys.dataset.open = open ? '1' : '0';
      grip.setAttribute('aria-expanded', String(open));
    }
  });

  var hud = mountTauHud({ openGuide: addons.openGuide, onPulse: function (present) {
    var note = sys.querySelector('[data-hud-status]');
    note.hidden = !present;
    note.textContent = present ? 'HUD 已为 Pulse 让位。可在 Customizations 管理 Pulse。' : '';
  } });
  /* Keep the SYS grip clear of composer controls when a pane reaches the right edge. */
  var composers = new Set();
  var composerObserver = new ResizeObserver(function () { syncSys(); });
  function syncSys() {
    if (sys.hidden) {
      if (composers.size) { composerObserver.disconnect(); composers.clear(); }
      return;
    }
    var boxes = new Set(doc.querySelectorAll('[data-testid="agent-input-box"]'));
    composers.forEach(function (element) { if (!boxes.has(element)) composerObserver.unobserve(element); });
    boxes.forEach(function (element) { if (!composers.has(element)) composerObserver.observe(element); });
    composers = boxes;
    var bottom = 6;
    boxes.forEach(function (element) {
      var rect = element.getBoundingClientRect();
      if (rect.width && rect.height && rect.right > innerWidth - 32 && rect.bottom > innerHeight - 32) {
        bottom = Math.max(bottom, Math.min(innerHeight - 38, innerHeight - rect.top + 4));
      }
    });
    if (sys.style.bottom !== bottom + 'px') sys.style.bottom = bottom + 'px';
  }
  on(window, 'resize', syncSys);
  cleanups.push(function () { composerObserver.disconnect(); });

  /* ---------- semantic tagging (selectors.json) ---------- */
  var sel = config.selectors || { hooks: {}, statusWords: {} };
  var words = [];
  Object.keys(sel.statusWords || {}).forEach(function (st) {
    (sel.statusWords[st] || []).forEach(function (w) { words.push([w.toLowerCase(), st]); });
  });
  function statusOf(el) {
    var t = (el.textContent || '').trim().toLowerCase();
    if (!t || t.length > 40) return null;
    for (var i = 0; i < words.length; i++) if (t === words[i][0] || t.indexOf(words[i][0]) === 0) return words[i][1];
    return null;
  }
  function tag() {
    var hooks = sel.hooks || {};
    // status labels first, so swarm cards can read the status they contain in the same pass
    Object.keys(hooks).sort(function (a, b) { return (b === 'status-label') - (a === 'status-label'); }).forEach(function (role) {
      (hooks[role] || []).forEach(function (q) {
        var list; try { list = doc.querySelectorAll(q); } catch (e) { return; }
        list.forEach(function (el) {
          if (el.getAttribute('data-tau-role') !== role) el.setAttribute('data-tau-role', role);
          if (role === 'status-label') {
            var st = statusOf(el); if (st) el.setAttribute('data-tau-status', st);
            else el.removeAttribute('data-tau-status');
          } else if (role === 'swarm-card') {
            var label = el.querySelector('[data-tau-role="status-label"]');
            var st2 = label ? label.getAttribute('data-tau-status') : null;
            if (st2) el.setAttribute('data-tau-status', st2);
            else el.removeAttribute('data-tau-status');
          }
        });
      });
    });
  }
  var pending = 0;
  var pendingTimer = 0;
  var lastSweep = 0;
  var SWEEP_INTERVAL = 120;
  var lastLocation = location.pathname + location.search;
  var routeFrame = 0;
  var routeTimers = [];
  function clearRouteTimers() {
    if (routeFrame) { cancelAnimationFrame(routeFrame); routeFrame = 0; }
    while (routeTimers.length) clearTimeout(routeTimers.pop());
  }
  cleanups.push(clearRouteTimers);
  function flushMutations() {
    pending = 0;
    lastSweep = performance.now();
    var nextLoc = location.pathname + location.search;
    if (nextLoc !== lastLocation) {
      lastLocation = nextLoc;
      hud.routeChanged();
    }
    if (!prefs.enabled) { addons.syncSettings(); syncSys(); return; }
    tag(); hud.sync(); addons.sync(); syncSys();
  }
  function scheduleImmediateSweep() {
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = 0; }
    if (!pending) pending = requestAnimationFrame(flushMutations);
  }
  function recordTouchesHome(record) {
    if (record.target?.nodeType === 1 && record.target.matches?.('[data-testid="home-greeting"]')) return true;
    for (var i = 0; i < (record.addedNodes?.length || 0); i++) {
      var n = record.addedNodes[i];
      if (n.nodeType === 1 && (n.matches?.('[data-testid="home-greeting"]') || n.querySelector?.('[data-testid="home-greeting"]'))) return true;
    }
    return false;
  }
  var ownSelector = '#tau-home-deco, #tau-home-resume, #tau-toasts, #tau-skin-sys, [data-tau-owned]';
  var mo = new MutationObserver(function (records) {
    if (records.every(function (record) {
      var el = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      return Boolean(el && el.closest(ownSelector));
    })) return;
    if (location.pathname + location.search !== lastLocation || records.some(recordTouchesHome)) {
      scheduleImmediateSweep();
      return;
    }
    if (pending || pendingTimer) return;
    var wait = SWEEP_INTERVAL - (performance.now() - lastSweep);
    if (wait > 0) {
      pendingTimer = setTimeout(function () { pendingTimer = 0; pending = requestAnimationFrame(flushMutations); }, wait);
    } else {
      pending = requestAnimationFrame(flushMutations);
    }
  });
  mo.observe(doc.body || root, { childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ['data-pane-unfocused', 'data-ag-pulse-bar', 'hidden', 'id', 'data-testid', 'aria-expanded', 'aria-selected', 'aria-current', 'aria-label'] });
  var themeMo = new MutationObserver(function () {
    if (!prefs.enabled || prefs.mode !== 'host') return;
    var next = hostMode();
    if (root.getAttribute('data-tau-mode') !== next) {
      root.setAttribute('data-tau-mode', next);
      addons.sync();
    }
  });
  themeMo.observe(root, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
  var mq = matchMedia('(prefers-color-scheme: light)');
  var mqFn = function () { if (prefs.mode === 'host') apply(); };
  mq.addEventListener('change', mqFn); cleanups.push(function () { mq.removeEventListener('change', mqFn); });

  /* ---------- refresh HUD & Home promptly when opening a new conversation or changing routes ---------- */
  function runRouteBurst() {
    clearRouteTimers();
    var pass = function () {
      var nextLoc = location.pathname + location.search;
      if (nextLoc !== lastLocation) { lastLocation = nextLoc; hud.routeChanged(); }
      if (!prefs.enabled) { addons.syncSettings(); syncSys(); return; }
      tag(); hud.sync(); addons.sync(); syncSys();
    };
    routeFrame = requestAnimationFrame(function () { routeFrame = 0; pass(); });
    routeTimers.push(setTimeout(pass, 60), setTimeout(pass, 200));
  }
  function onRouteChange() {
    var nextLoc = location.pathname + location.search;
    if (nextLoc === lastLocation) return;
    lastLocation = nextLoc;
    hud.routeChanged();
    runRouteBurst();
  }
  if (window.navigation) on(window.navigation, 'currententrychange', onRouteChange);
  else {
    var routeTimer = setInterval(onRouteChange, 250);
    cleanups.push(function () { clearInterval(routeTimer); });
  }
  on(window, 'popstate', runRouteBurst);
  on(doc, 'click', function (e) {
    if (!prefs.enabled) return;
    var nav = e.target?.closest?.('a[href="/"], a[href*="project="], a[href^="/c/"], a[aria-label*="New Conversation" i], button[aria-label*="New Conversation" i]');
    if (nav) runRouteBurst();
  }, true);

  /* ---------- kill switch: Ctrl+Alt+Shift+S ---------- */
  on(window, 'keydown', function (e) {
    if (e.ctrlKey && e.altKey && e.shiftKey && (e.code === 'KeyS')) { prefs.enabled = !prefs.enabled; save(); apply(); e.preventDefault(); return; }
    if (prefs.enabled && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.code === 'KeyN') runRouteBurst();
  }, true);

  apply();
  if (prefs.enabled) tag();
  var swarmFrames = config.swarmFrame ? observeTauSwarmFrames(config.swarmFrame, config.version) : null;

  window.__tauSkin = {
    version: config.version,
    prefs: prefs,
    retag: function () { if (!prefs.enabled) return; tag(); addons.sync(); },
    swarmFrameStatus: frame => swarmFrames?.status(frame),
    swarmFrameReady: (src, ticket, completedBeforeDeadline) => swarmFrames?.ready(src, ticket, completedBeforeDeadline),
    openGuide: addons.openGuide,
    fontsReady: fontSet.ready,
    updateUsage: function (data) { hud.update(data); addons.update(data); },
    updateSwarmAvailability: function (unavailable) { var note = sys.querySelector('[data-swarm-status]'); if (note.hidden === unavailable) note.hidden = !unavailable; },
    dispose: function (o) {
      mo.disconnect(); themeMo.disconnect();
      if (pendingTimer) clearTimeout(pendingTimer);
      if (pending) cancelAnimationFrame(pending);
      try { swarmFrames?.dispose(); } catch (e) {}
      try { hud.dispose(); } catch (e) {}
      try { addons.dispose(); } catch (e) {}
      try { fontSet.dispose(); } catch (e) {}
      cleanups.forEach(function (f) { try { f(); } catch (e) {} });
      ['tau-skin-style', 'tau-skin-frame', 'tau-skin-sys', 'tau-toasts', 'tau-home-deco', 'tau-home-resume', 'tau-appearance', 'tau-usage-hud']
        .forEach(function (id) { var n = doc.getElementById(id); if (n) n.remove(); });
      doc.querySelectorAll('[data-tau-owned]').forEach(function (n) { n.remove(); });
      clearSemanticTags();
      if (!(o && o.keepAttr)) ['data-tau-skin', 'data-tau-mode', 'data-tau-palette', 'data-tau-motion'].forEach(function (a) { root.removeAttribute(a); });
      delete window.__tauSkin;
    }
  };
  return prefs.enabled ? 'applied' : 'loaded (off)';
}
