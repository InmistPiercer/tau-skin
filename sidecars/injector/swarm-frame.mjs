// Observe only the Swarm Board embedded in the Antigravity renderer.
export const SWARM_FRAME_SELECTOR = 'iframe[data-testid="sidecar-iframe"][src^="plugin://swarm--swarm_board-"]';
export const SWARM_WAKE_BINDING = '__tauSwarmWake';
export const SWARM_GATE_MS = 850;

export function isSwarmFrameUrl(value) {
  try {
    const uri = new URL(value);
    return uri.protocol === 'plugin:' && /^swarm--swarm_board-\d{1,5}$/.test(uri.hostname)
      && !uri.username && !uri.password && !uri.port && uri.pathname === '/';
  } catch { return false; }
}

function observeTauSwarmFrames({ selector, binding, budget }, version) {
  const doc = document;
  const root = doc.documentElement;
  const frames = new Map();
  let serial = 0;
  const wake = () => {
    try { window[binding]?.(''); } catch {}
  };
  function state(frame, record, phase) {
    clearTimeout(record.timer);
    record.phase = phase;
    if (phase) frame.setAttribute('data-tau-swarm-view', phase);
    else frame.removeAttribute('data-tau-swarm-view');
  }
  function visible(frame) {
    return frame.offsetWidth > 0 && frame.offsetHeight > 0;
  }
  function arm(frame, record) {
    if (record.phase || !visible(frame) || root.dataset.tauSkin !== 'on') return false;
    record.ticket = version + ':' + ++serial;
    record.deadline = Date.now() + budget;
    state(frame, record, 'pending');
    record.timer = setTimeout(() => {
      state(frame, record, 'native');
      wake();
    }, budget);
    return true;
  }
  const resize = new ResizeObserver(items => {
    let changed = false;
    for (const { target: frame } of items) {
      const record = frames.get(frame);
      if (!record) continue;
      if (!visible(frame) && record.ticket && record.phase) {
        state(frame, record, '');
        changed = true;
      } else if (arm(frame, record)) changed = true;
    }
    if (changed) wake();
  });
  function sync() {
    const enabled = root.dataset.tauSkin === 'on' && typeof window[binding] === 'function';
    const present = enabled ? new Set(doc.querySelectorAll(selector)) : new Set();
    if (enabled) {
      if (!root.hasAttribute('data-tau-swarm-managed')) root.setAttribute('data-tau-swarm-managed', '');
    } else root.removeAttribute('data-tau-swarm-managed');
    let changed = false;
    for (const [frame, record] of frames) {
      if (present.has(frame) && record.src === frame.src) continue;
      state(frame, record, '');
      resize.unobserve(frame);
      frames.delete(frame);
      changed = true;
    }
    for (const frame of present) {
      let record = frames.get(frame);
      if (!record) {
        record = { src:frame.src };
        frames.set(frame, record);
        if (isSwarmFrameUrl(frame.src)) resize.observe(frame);
        else state(frame, record, 'native');
        changed = true;
      }
      changed = arm(frame, record) || changed;
    }
    if (changed) wake();
  }
  // Child-frame load can arrive before the target is attachable; wake retries without resetting its deadline.
  const onLoad = event => { if (frames.has(event.target)) wake(); };
  doc.addEventListener('load', onLoad, true);
  const dom = new MutationObserver(records => {
    if (records.some(record => record.type === 'attributes'
      ? frames.has(record.target) || record.target.matches(selector)
      : [...record.addedNodes, ...record.removedNodes].some(node =>
        node.nodeType === 1 && (frames.has(node) || node.matches(selector) || node.querySelector(selector))))) sync();
  });
  dom.observe(doc.body, { childList:true, subtree:true, attributes:true, attributeFilter:['src'] });
  const theme = new MutationObserver(() => { sync(); if (frames.size) wake(); });
  theme.observe(root, { attributes:true, attributeFilter:['data-tau-skin', 'data-tau-mode', 'data-tau-palette'] });

  sync();
  return {
    status(frame) {
      const record = frames.get(frame);
      if (record?.src === frame.src) return { ticket:record.ticket, phase:record.phase, deadline:record.deadline };
      return null;
    },
    ready(src, ticket, completedBeforeDeadline) {
      for (const [frame, record] of frames) {
        if (!frame.isConnected || record.src !== src || frame.src !== src || record.ticket !== ticket) continue;
        if (visible(frame) && (record.phase === 'pending' || record.phase === 'native')) {
          // The child checks the same deadline before it paints. Its success reply
          // can arrive after our timer, when the already-styled pane is visible.
          if (completedBeforeDeadline || (record.phase === 'pending' && Date.now() < record.deadline)) {
            state(frame, record, 'ready');
          }
        }
        return record.phase === 'ready';
      }
      return false;
    },
    dispose() {
      resize.disconnect();
      dom.disconnect();
      theme.disconnect();
      doc.removeEventListener('load', onLoad, true);
      for (const [frame, record] of frames) state(frame, record, '');
      frames.clear();
      root.removeAttribute('data-tau-swarm-managed');
    },
  };
}

export const SWARM_FRAME_RENDERER = [isSwarmFrameUrl, observeTauSwarmFrames].join('\n');
