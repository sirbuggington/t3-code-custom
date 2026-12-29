(() => {
  'use strict';

  if (window.__t3UsageLayoutInstalled) return;
  window.__t3UsageLayoutInstalled = true;

  const STORAGE_KEY = 't3:usage-layout:v1';
  const LAST_CHAT_KEY = 't3:usage-last-chat:v1';
  const QUOTA_ACK_KEY = 't3:usage-quota-ack:v1';
  const STYLE_ID = 't3-usage-layout-style';
  const UI_STYLE_ID = 't3-usage-layout-ui-style';
  const GLOBAL_STYLE_ID = 't3-usage-global-style';
  const POPOVER_ID = 't3-usage-layout-popover';
  const TOAST_ID = 't3-usage-quota-toast';
  const BTN_ATTR = 'data-t3-ul-trigger';

  const GRIP_SVG = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="5.2" cy="3.2" r="1.4"/><circle cx="10.8" cy="3.2" r="1.4"/><circle cx="5.2" cy="8" r="1.4"/><circle cx="10.8" cy="8" r="1.4"/><circle cx="5.2" cy="12.8" r="1.4"/><circle cx="10.8" cy="12.8" r="1.4"/></svg>';
  const EYE_ON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';
  const SLIDERS_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="11" cy="18" r="2" fill="currentColor"/></svg>';

  // Inline SVG data URIs for Antigravity model family labels (keeps ::before / ::after free for truncation)
  const GEMINI_ICON_URI = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%239b8ce0'%3E%3Cpath d='M12 2c.7 5.2 4.8 9.3 10 10-5.2.7-9.3 4.8-10 10-.7-5.2-4.8-9.3-10-10 5.2-.7 9.3-4.8 10-10z'/%3E%3C/svg%3E\")";
  const CLAUDE_ICON_URI = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 257' fill='%23d97757'%3E%3Cpath d='m50.228 170.321 50.357-28.257.843-2.463-.843-1.361h-2.462l-8.426-.518-28.775-.778-24.952-1.037-24.175-1.296-6.092-1.297L0 125.796l.583-3.759 5.12-3.434 7.324.648 16.202 1.101 24.304 1.685 17.629 1.037 26.118 2.722h4.148l.583-1.685-1.426-1.037-1.101-1.037-25.147-17.045-27.22-18.017-14.258-10.37-7.713-5.25-3.888-4.925-1.685-10.758 7-7.713 9.397.649 2.398.648 9.527 7.323 20.35 15.75L94.817 91.9l3.889 3.24 1.555-1.102.195-.777-1.75-2.917-14.453-26.118-15.425-26.572-6.87-11.018-1.814-6.61c-.648-2.723-1.102-4.991-1.102-7.778l7.972-10.823L71.42 0 82.05 1.426l4.472 3.888 6.61 15.101 10.694 23.786 16.591 32.34 4.861 9.592 2.592 8.879.973 2.722h1.685v-1.556l1.36-18.211 2.528-22.36 2.463-28.776.843-8.1 4.018-9.722 7.971-5.25 6.222 2.981 5.12 7.324-.713 4.73-3.046 19.768-5.962 30.98-3.889 20.739h2.268l2.593-2.593 10.499-13.934 17.628-22.036 7.778-8.749 9.073-9.657 5.833-4.601h11.018l8.1 12.055-3.628 12.443-11.342 14.388-9.398 12.184-13.48 18.147-8.426 14.518.778 1.166 2.01-.194 30.46-6.481 16.462-2.982 19.637-3.37 8.88 4.148.971 4.213-3.5 8.62-20.998 5.184-24.628 4.926-36.682 8.685-.454.324.519.648 16.526 1.555 7.065.389h17.304l32.21 2.398 8.426 5.574 5.055 6.805-.843 5.184-12.962 6.611-17.498-4.148-40.83-9.721-14-3.5h-1.944v1.167l11.666 11.406 21.387 19.314 26.767 24.887 1.36 6.157-3.434 4.86-3.63-.518-23.526-17.693-9.073-7.972-20.545-17.304h-1.36v1.814l4.73 6.935 25.017 37.59 1.296 11.536-1.814 3.76-6.481 2.268-7.13-1.297-14.647-20.544-15.1-23.138-12.185-20.739-1.49.843-7.194 77.448-3.37 3.953-7.778 2.981-6.48-4.925-3.436-7.972 3.435-15.749 4.148-20.544 3.37-16.333 3.046-20.285 1.815-6.74-.13-.454-1.49.194-15.295 20.999-23.267 31.433-18.406 19.702-4.407 1.75-7.648-3.954.713-7.064 4.277-6.286 25.47-32.405 15.36-20.092 9.917-11.6-.065-1.686h-.583L44.07 198.125l-12.055 1.555-5.185-4.86.648-7.972 2.463-2.593 20.35-13.999-.064.065Z'/%3E%3C/svg%3E\")";

  // Exact T3 Lucide pace icon masks for weighted pace override (matches currentColor, zero React DOM mutation)
  const PACE_ICON_URIS = {
    ahead: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 7h6v6'/%3E%3Cpath d='m22 7-8.5 8.5-5-5L2 17'/%3E%3C/svg%3E\")",
    under: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 17h6v-6'/%3E%3Cpath d='m22 17-8.5-8.5-5 5L2 7'/%3E%3C/svg%3E\")",
    on: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m12 14 4-4'/%3E%3Cpath d='M3.34 19a10 10 0 1 1 17.32 0'/%3E%3C/svg%3E\")"
  };

  // Deterministic per-bar organic morph timings (Medium speed: 8.8s–12.6s drift, 6.8s–10.1s inner pulse)
  const MORPH_SEEDS = [
    { anim: 't3ulMorphA', dur: '10.4s', delay: '-2.1s', gdur: '8.2s',  gdelay: '-1.4s' },
    { anim: 't3ulMorphB', dur: '11.8s', delay: '-6.3s', gdur: '9.4s',  gdelay: '-4.8s' },
    { anim: 't3ulMorphA', dur: '9.2s',  delay: '-4.7s', gdur: '7.4s',  gdelay: '-2.9s' },
    { anim: 't3ulMorphB', dur: '12.5s', delay: '-8.9s', gdur: '10.0s', gdelay: '-6.2s' },
    { anim: 't3ulMorphA', dur: '8.9s',  delay: '-1.3s', gdur: '7.0s',  gdelay: '-3.7s' },
    { anim: 't3ulMorphB', dur: '11.1s', delay: '-5.4s', gdur: '8.9s',  gdelay: '-0.8s' },
    { anim: 't3ulMorphA', dur: '12.1s', delay: '-7.6s', gdur: '9.6s',  gdelay: '-5.3s' },
    { anim: 't3ulMorphB', dur: '9.7s',  delay: '-3.5s', gdur: '7.8s',  gdelay: '-2.2s' }
  ];

  const DEFAULT_CONFIG = {
    version: 1,
    density: 'compact',
    fiveHour: 'show',
    motion: true,
    providers: []
  };

  function slug(str) {
    return String(str || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
  }

  function escapeAttr(str) {
    return String(str || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  function loadSavedConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_CONFIG);
      const parsed = JSON.parse(raw);
      return {
        version: 1,
        density: ['stock', 'compact', 'ultra'].includes(parsed.density) ? parsed.density : 'compact',
        fiveHour: ['show', 'dim', 'hide'].includes(parsed.fiveHour) ? parsed.fiveHour : 'show',
        motion: parsed.motion !== false,
        providers: Array.isArray(parsed.providers) ? parsed.providers : []
      };
    } catch {
      return structuredClone(DEFAULT_CONFIG);
    }
  }

  function saveConfig(cfg) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
      return true;
    } catch {
      return false;
    }
  }

  function setAttrIfDiff(el, name, val) {
    if (val === null) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else if (el.getAttribute(name) !== val) {
      el.setAttribute(name, val);
    }
  }

  const WEIGHT_CYCLE = [null, 1, 5, 10, 20];

  function autoWeightFromPlan(plan, driver) {
    const p = String(plan || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    if (!p) return null;
    const isCodex = driver === 'codex' || /\bchatgpt\b|\bcodex\b/.test(p);
    if (/\bpro\s*500\b|\bpromax\b/.test(p)) return 50;
    if (/\bpro\s*200\b|\bultra\b|\bmax\s*20x?\b|\bmax20\b/.test(p)) return 20;
    if (/\bpro\s*100\b|\bpro\s*lite\b|\bprolite\b|\bbusiness\s+premium\b|\bmax\s*5x?\b|\bmax5\b|\bmax\b/.test(p)) return 5;
    if (isCodex && /\bpro\b/.test(p)) return 20;
    if (/\bplus\b|\bpro\b|\bbusiness\b|\bteam\b|\benterprise\b|\bedu\b/.test(p)) return 1;
    if (/\bgo\b|\bfree\b/.test(p)) return 0.5;
    return null;
  }

  function readBarReactMeta(btn) {
    try {
      const fKey = Object.keys(btn).find((k) => k.startsWith('__reactFiber$'));
      const start = fKey ? btn[fKey] : null;
      // Read the committed tree. The button can point at a stale React alternate with an older quota snapshot.
      const chain = start && typeof window.t3CurrentFiberChain === 'function' ? window.t3CurrentFiberChain(start) : null;
      const committed = Array.isArray(chain) && chain.length > 0 ? chain : null;
      let fiber = committed ? committed[0] : start;
      for (let i = 0; i < 16 && fiber; i++) {
        const props = fiber.memoizedProps;
        if (props && typeof props === 'object') {
          const acc = (props.account && typeof props.account === 'object')
            ? props.account
            : (props.payload && props.payload.account && typeof props.payload.account === 'object' ? props.payload.account : null);
          if (acc) {
            const win = (props.window && typeof props.window === 'object')
              ? props.window
              : (props.payload && props.payload.window && typeof props.payload.window === 'object' ? props.payload.window : null);
            const accountKey = typeof acc.key === 'string' ? acc.key.trim() : '';
            const driver = typeof acc.driver === 'string' ? acc.driver.trim() : '';
            const displayName = typeof acc.displayName === 'string' ? acc.displayName.trim() : '';
            const instanceId = acc.redeem && acc.redeem.input && typeof acc.redeem.input.instanceId === 'string'
              ? acc.redeem.input.instanceId.trim()
              : '';
            const plan = typeof acc.plan === 'string' ? acc.plan.trim() : '';
            const envLabels = Array.isArray(acc.environments)
              ? acc.environments.map((e) => (e && typeof e.label === 'string' ? e.label.trim() : '')).filter(Boolean)
              : [];
            const sourceLabel = typeof acc.sourceLabel === 'string' ? acc.sourceLabel.trim() : '';
            const usedPercent = win && typeof win.usedPercent === 'number' && Number.isFinite(win.usedPercent)
              ? win.usedPercent
              : null;
            const windowId = win && typeof win.id === 'string' ? win.id.trim() : '';
            const windowKind = win && typeof win.kind === 'string' ? win.kind.trim() : '';
            const resetsAt = win && typeof win.resetsAt === 'string' ? win.resetsAt : null;
            const windowDurationMins = win && typeof win.windowDurationMins === 'number' && Number.isFinite(win.windowDurationMins)
              ? win.windowDurationMins
              : null;
            const email = typeof acc.email === 'string' ? acc.email.trim().toLowerCase() : '';
            const checkedAtMs = acc.limits && typeof acc.limits.checkedAt === 'string'
              ? (Date.parse(acc.limits.checkedAt) || 0)
              : 0;
            const allWindows = acc.limits && Array.isArray(acc.limits.windows)
              ? acc.limits.windows.map((w) => ({
                  id: typeof w.id === 'string' ? w.id : '',
                  kind: typeof w.kind === 'string' ? w.kind : '',
                  label: typeof w.label === 'string' ? w.label : '',
                  usedPercent: typeof w.usedPercent === 'number' && Number.isFinite(w.usedPercent) ? w.usedPercent : null,
                  resetsAtMs: typeof w.resetsAt === 'string' ? Date.parse(w.resetsAt) : NaN
                }))
              : [];
            return { accountKey, driver, displayName, instanceId, plan, email, checkedAtMs, allWindows, envLabels, sourceLabel, usedPercent, windowId, windowKind, resetsAt, windowDurationMins };
          }
        }
        fiber = committed ? committed[i + 1] : fiber.return;
      }
    } catch {}
    return { accountKey: '', driver: '', displayName: '', instanceId: '', plan: '', email: '', checkedAtMs: 0, allWindows: [], envLabels: [], sourceLabel: '', usedPercent: null, windowId: '', windowKind: '', resetsAt: null, windowDurationMins: null };
  }

  // Each Mac polls Gemini on its own schedule, so percentages and 5-hour resets drift apart for one account.
  // Only two live, partly used weekly windows that reset at different times prove the accounts differ.
  function haveConflictingWeeklyResets(a, b) {
    const now = Date.now();
    const isAnchored = (w) => w.kind === 'weekly' && w.usedPercent > 0 && w.resetsAtMs > now;
    return a.allWindows.some((wa) => isAnchored(wa) && b.allWindows.some((wb) =>
      wb.id === wa.id && isAnchored(wb) && Math.abs(wa.resetsAtMs - wb.resetsAtMs) > 120000));
  }

  // Detect duplicate copies of the exact same account across linked Macs (e.g. Antigravity has no email/fingerprint,
  // so MacBook Pro + Mac mini report identical reset timestamps & percentages under the same display name).
  function areAccountsSameQuotaMirror(a, b) {
    if (!a || !b || a.accLower !== b.accLower) return false;
    if (a.email && b.email && a.email !== b.email) return false;
    if (a.driver === 'antigravity' && b.driver === 'antigravity') return !haveConflictingWeeklyResets(a, b);
    if (!a.allWindows.length || !b.allWindows.length) return false;

    const winKey = (w) => w.id || `${w.kind}:${w.label}`;
    const bMap = new Map(b.allWindows.map((w) => [winKey(w), w]));
    let matchedResets = 0;
    let sharedWindows = 0;

    for (const wa of a.allWindows) {
      const wb = bMap.get(winKey(wa));
      if (!wb) continue;
      sharedWindows += 1;
      const aHasReset = Number.isFinite(wa.resetsAtMs);
      const bHasReset = Number.isFinite(wb.resetsAtMs);
      if (wa.usedPercent !== null && wb.usedPercent !== null) {
        if (Math.abs(wa.usedPercent - wb.usedPercent) > 5) return false;
      }
      if (aHasReset && bHasReset) {
        if (Math.abs(wa.resetsAtMs - wb.resetsAtMs) > 120000) return false;
        matchedResets += 1;
      }
    }
    return sharedWindows > 0 && matchedResets > 0;
  }

  function parseBarPct(btn, showUsed, reactMeta) {
    const meta = reactMeta || readBarReactMeta(btn);
    if (meta.usedPercent !== null) {
      const clamped = Math.max(0, Math.min(100, meta.usedPercent));
      return showUsed ? clamped : 100 - clamped;
    }
    const aria = btn.getAttribute('aria-label') || '';
    const m = aria.match(/:\s*(\d+(?:\.\d+)?)%\s*(left|used)/i);
    if (m) {
      const val = parseFloat(m[1]);
      if (Number.isFinite(val)) return val;
    }
    return null;
  }

  function computeWeightedPace(bars, nowMs) {
    let usedSum = 0;
    let elapsedSum = 0;
    let weightSum = 0;
    for (const b of bars) {
      if (b.usedPercent === null || !b.resetsAt || !b.windowDurationMins) continue;
      const resetsMs = Date.parse(b.resetsAt);
      const durMs = b.windowDurationMins * 60000;
      if (!Number.isFinite(resetsMs) || durMs <= 0) continue;
      const elapsed = Math.max(0, Math.min(1, (durMs - (resetsMs - nowMs)) / durMs));
      usedSum += Math.max(0, Math.min(100, b.usedPercent)) * b.weight;
      elapsedSum += elapsed * b.weight;
      weightSum += b.weight;
    }
    if (weightSum <= 0) return null;
    const diff = (usedSum / weightSum) - (elapsedSum / weightSum) * 100;
    return diff > 5 ? 'ahead' : diff < -5 ? 'under' : 'on';
  }

  function detectStockPace(paceEl) {
    if (!paceEl) return null;
    const lbl = (paceEl.getAttribute('aria-label') || '').toLowerCase();
    if (lbl.includes('ahead')) return 'ahead';
    if (lbl.includes('under')) return 'under';
    if (lbl.includes('on pace')) return 'on';
    return null;
  }

  function resolveAccountWeight(accCfg, liveAcc) {
    if (accCfg && typeof accCfg.weight === 'number' && accCfg.weight > 0) return accCfg.weight;
    if (liveAcc && typeof liveAcc.autoWeight === 'number' && liveAcc.autoWeight > 0) return liveAcc.autoWeight;
    return 1;
  }

  function formatWeightLabel(w) {
    if (w === 0.5) return '0.5×';
    return `${w}×`;
  }

  // --- Feature 1: Track active chat's provider/sub/family for Usage spotlight (no label, no shine) ---
  let lastChatSub = null;
  try {
    const rawLast = sessionStorage.getItem(LAST_CHAT_KEY);
    if (rawLast) {
      const parsed = JSON.parse(rawLast);
      if (parsed && typeof parsed === 'object' && parsed.driver) lastChatSub = parsed;
    }
  } catch {}

  let wasUsageOpen = false;
  let spotlightPhase = 'idle'; // 'idle' | 'focus' | 'settled'
  let spotlightTimer = null;

  function driverToProviderSlug(driver) {
    const d = String(driver || '').toLowerCase();
    if (d === 'claudeagent' || d === 'claude') return 'claude';
    if (d === 'codex') return 'codex';
    if (d === 'antigravity') return 'antigravity';
    return slug(d);
  }

  function detectModelFamilyFromId(model) {
    const m = String(model || '').toLowerCase();
    if (!m) return null;
    if (m.includes('gemini')) return 'gemini';
    if (m.includes('claude') || m.includes('opus') || m.includes('sonnet') || m.includes('haiku') || m.includes('gpt')) return 'claude';
    return null;
  }

  function getFiber(el) {
    if (!el) return null;
    const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$'));
    return k ? el[k] : null;
  }

  function readSidebarStoreFromFiber() {
    const sidebarEl = document.querySelector('[data-app-sidebar]');
    if (!sidebarEl) return { serverConfigs: null, threadsByKey: new Map(), router: null };
    const contentEl = sidebarEl.querySelector('[data-sidebar="content"]') || sidebarEl;
    let serverConfigs = null;
    let router = null;
    const threadsByKey = new Map();

    const looksLikeServerConfigMap = (val) => {
      if (!(val instanceof Map) || val.size === 0) return false;
      for (const [, v] of val.entries()) {
        if (v && typeof v === 'object' && Array.isArray(v.providers)) return true;
        break;
      }
      return false;
    };

    const inspectVal = (val) => {
      if (!val || typeof val !== 'object') return;
      if (!serverConfigs && looksLikeServerConfigMap(val)) {
        serverConfigs = val;
        return;
      }
      if (!router && typeof val.navigate === 'function' && typeof val.buildLocation === 'function') {
        router = val;
        return;
      }
      if (Array.isArray(val) && val.length > 0) {
        const first = val[0];
        if (first && typeof first === 'object' && typeof first.id === 'string' && typeof first.environmentId === 'string' && ('modelSelection' in first || 'runtime' in first)) {
          for (const t of val) {
            if (t && t.id && t.environmentId) threadsByKey.set(`${t.environmentId}:${t.id}`, t);
          }
        }
      }
    };

    let f = getFiber(contentEl);
    for (let depth = 0; depth < 26 && f; depth++) {
      const mcData = f.updateQueue && f.updateQueue.memoCache && f.updateQueue.memoCache.data;
      if (Array.isArray(mcData)) {
        for (const chunk of mcData) {
          if (!Array.isArray(chunk)) continue;
          for (let i = 0; i < chunk.length; i++) {
            const slot = chunk[i];
            if (!slot || typeof slot !== 'object') continue;
            inspectVal(slot);
            if (slot.serverConfigs) inspectVal(slot.serverConfigs);
            if (slot.threads) inspectVal(slot.threads);
          }
        }
      }
      let hook = f.memoizedState;
      let steps = 0;
      while (hook && steps++ < 95) {
        const ms = hook.memoizedState;
        if (ms && typeof ms === 'object') {
          inspectVal(ms);
          if (ms.serverConfigs) inspectVal(ms.serverConfigs);
          if (ms.threads) inspectVal(ms.threads);
        }
        hook = hook.next;
      }
      if (serverConfigs && threadsByKey.size > 0 && router) break;
      f = f.return;
    }
    return { serverConfigs, threadsByKey, router };
  }

  function parseThreadKeyFromPath(path) {
    const clean = String(path || '').replace(/^#/, '').split('?')[0].replace(/\/$/, '');
    const parts = clean.split('/').filter(Boolean);
    if (parts.length === 2 && parts[0] !== 'settings' && parts[0] !== 'projects' && parts[0] !== 'usage') {
      try {
        return `${decodeURIComponent(parts[0])}:${decodeURIComponent(parts[1])}`;
      } catch {}
    }
    return null;
  }

  function resolveProviderInfo(serverConfigs, envId, instanceId) {
    if (!serverConfigs || !instanceId) return null;
    const scanProviders = (cfg) => {
      if (!cfg || !Array.isArray(cfg.providers)) return null;
      return cfg.providers.find((p) => p && p.instanceId === instanceId) || null;
    };
    if (envId && serverConfigs.has(envId)) {
      const hit = scanProviders(serverConfigs.get(envId));
      if (hit) return hit;
    }
    for (const cfg of serverConfigs.values()) {
      const hit = scanProviders(cfg);
      if (hit) return hit;
    }
    return null;
  }

  function captureActiveChatSub(store) {
    if (findUsageHeader()) return;
    const { serverConfigs, threadsByKey, router } = store || readSidebarStoreFromFiber();

    let envId = '';
    let instanceId = '';
    let model = '';
    let driver = '';
    let displayName = '';
    let email = '';

    // 1. Try reading active composer selection first (catches live model/sub switch even before sending!)
    const chatCol = document.querySelector('[data-chat-column="true"]');
    const formEl = chatCol ? (chatCol.querySelector('form') || chatCol) : null;
    // The closed picker carries the selected account even before the first send.
    const picker = chatCol?.querySelector('button[data-chat-provider-model-picker="true"]');
    let fiber = getFiber(picker);
    if (fiber) {
      const chain = typeof window.t3CurrentFiberChain === 'function' ? window.t3CurrentFiberChain(fiber) : null;
      if (Array.isArray(chain) && chain.length > 0) {
        for (const node of chain) {
          const props = node?.memoizedProps;
          const traits = props?.isComposerOwned && props.footer?.props?.traits;
          if (!traits?.instanceId) continue;
          instanceId = traits.instanceId;
          driver = traits.provider;
          model = traits.model;
          envId = traits.threadRef?.environmentId || '';
          break;
        }
      } else {
        let root = fiber;
        while (root.return) root = root.return;
        if (root.stateNode?.current && root.stateNode.current !== root) fiber = fiber.alternate;
        for (; fiber; fiber = fiber.return) {
          const props = fiber.memoizedProps;
          const traits = props?.isComposerOwned && props.footer?.props?.traits;
          if (!traits?.instanceId) continue;
          instanceId = traits.instanceId;
          driver = traits.provider;
          model = traits.model;
          envId = traits.threadRef?.environmentId || '';
          break;
        }
      }
    }
    if (!instanceId && formEl) {
      const probeNodes = [formEl.querySelector('button[type="submit"]'), formEl, chatCol].filter(Boolean);
      for (const node of probeNodes) {
        let f = getFiber(node);
        for (let i = 0; i < 28 && f; i++) {
          const props = f.memoizedProps;
          if (props && typeof props === 'object') {
            const sel = props.modelSelection || props.selectedModelSelection || props.threadModelSelection;
            if (sel && typeof sel === 'object' && typeof sel.instanceId === 'string' && sel.instanceId) {
              instanceId = sel.instanceId;
              if (typeof sel.model === 'string') model = sel.model;
              if (typeof sel.provider === 'string') driver = sel.provider;
            }
            if (!envId && typeof props.environmentId === 'string') envId = props.environmentId;
            if (props.thread && typeof props.thread === 'object') {
              if (!envId && typeof props.thread.environmentId === 'string') envId = props.thread.environmentId;
              if (!instanceId) {
                const ms = props.thread.modelSelection;
                instanceId = (props.thread.runtime && props.thread.runtime.providerInstanceId) || (ms && ms.instanceId) || '';
                if (ms && typeof ms.model === 'string' && !model) model = ms.model;
                if (ms && typeof ms.provider === 'string' && !driver) driver = ms.provider;
              }
            }
          }
          if (instanceId) break;
          f = f.return;
        }
        if (instanceId) break;
      }
    }

    // 2. Fall back to active route thread in sidebar store
    if (!instanceId) {
      let tk = null;
      if (router && router.state && router.state.location) tk = parseThreadKeyFromPath(router.state.location.pathname);
      if (!tk) tk = parseThreadKeyFromPath(window.location.hash);
      if (!tk) tk = parseThreadKeyFromPath(window.location.pathname);
      const activeThread = tk ? threadsByKey.get(tk) : null;
      if (activeThread) {
        envId = activeThread.environmentId || envId;
        const ms = activeThread.modelSelection || {};
        instanceId = (activeThread.runtime && activeThread.runtime.providerInstanceId) || ms.instanceId || '';
        model = model || ms.model || '';
        driver = driver || ms.provider || '';
      }
    }

    if (!instanceId && !driver) return;

    const prov = resolveProviderInfo(serverConfigs, envId, instanceId);
    if (prov) {
      driver = prov.driver || driver;
      displayName = (prov.displayName || '').trim();
      email = (prov.auth && typeof prov.auth.email === 'string' ? prov.auth.email.trim().toLowerCase() : '');
    } else if (!driver && instanceId) {
      if (instanceId.startsWith('codex')) driver = 'codex';
      else if (instanceId.startsWith('claudeAgent') || instanceId.startsWith('claude')) driver = 'claudeAgent';
      else if (instanceId.startsWith('antigravity')) driver = 'antigravity';
    }

    if (!driver) return;
    const modelFamily = driver === 'antigravity' ? detectModelFamilyFromId(model) : null;
    const next = { driver, instanceId, displayName, email, model, modelFamily, recordedAt: Date.now() };
    const changed = !lastChatSub ||
      lastChatSub.driver !== next.driver ||
      lastChatSub.instanceId !== next.instanceId ||
      lastChatSub.displayName !== next.displayName ||
      lastChatSub.modelFamily !== next.modelFamily;
    lastChatSub = next;
    if (changed) {
      try { sessionStorage.setItem(LAST_CHAT_KEY, JSON.stringify(next)); } catch {}
    }
  }

  // Resolve one account for the entire provider, then reuse it across quota windows.
  function activeAccountKey(provider) {
    if (!lastChatSub?.driver || driverToProviderSlug(lastChatSub.driver) !== provider.key) return null;
    const { instanceId, email, displayName } = lastChatSub;
    const accounts = provider.accounts;
    const direct = instanceId && accounts.find(a =>
      a.instanceId === instanceId || a.reactKey?.endsWith(`:${instanceId}`));
    if (direct) return direct.key;
    const named = displayName && accounts.find(a => a.baseName.toLowerCase() === displayName.toLowerCase());
    if (named) return named.key;
    const byEmail = email && accounts.filter(a => a.email === email);
    if (byEmail?.length === 1) return byEmail[0].key;
    // Nightly can label the default PERSONAL subscription simply "Codex".
    if (provider.key === 'codex' && (instanceId === 'codex' || displayName?.toLowerCase() === 'personal')) {
      return accounts.find(a => /^(personal|codex)$/i.test(a.baseName))?.key ?? null;
    }
    return accounts.length === 1 && !accounts[0].instanceId ? accounts[0].key : null;
  }

  // --- Feature 2: Low-Quota Warning Dot on bottom-left Usage icon + Temporary 8s Notification ---
  let quotaSeeded = false;
  const prevRemByWinKey = new Map();
  let lastActiveAlerts = [];
  let activeToastTimer = null;
  let toastPaused = false;
  let toastAlertId = null;

  function loadQuotaAck() {
    try {
      const raw = localStorage.getItem(QUOTA_ACK_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveQuotaAck(map) {
    try {
      const entries = Object.entries(map).sort((a, b) => (b[1] || 0) - (a[1] || 0)).slice(0, 60);
      localStorage.setItem(QUOTA_ACK_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {}
  }

  function formatResetShort(resetsAt) {
    if (!resetsAt) return '';
    const ms = Date.parse(resetsAt) - Date.now();
    if (!Number.isFinite(ms) || ms <= 0) return 'soon';
    const mins = Math.max(1, Math.floor(ms / 60000));
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  }

  function ensureGlobalStyles() {
    if (document.getElementById(GLOBAL_STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = GLOBAL_STYLE_ID;
    s.textContent = `
      [data-app-sidebar] button[aria-label="Usage"][data-t3-ul-quota-dot] {
        position: relative !important;
      }
      [data-app-sidebar] button[aria-label="Usage"][data-t3-ul-quota-dot]::after {
        content: "";
        position: absolute;
        top: 4px;
        right: 4px;
        width: 7px;
        height: 7px;
        border-radius: 999px;
        border: 1.5px solid var(--sidebar, #141e2a);
        pointer-events: none;
      }
      [data-app-sidebar] button[aria-label="Usage"][data-t3-ul-quota-dot="low"]::after {
        background: #f59e0b;
        box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.28);
      }
      [data-app-sidebar] button[aria-label="Usage"][data-t3-ul-quota-dot="zero"]::after {
        background: #f43f5e;
        box-shadow: 0 0 0 2px rgba(244, 63, 94, 0.34);
        animation: t3ulQuotaPulse 1.8s ease-in-out infinite;
      }
      @keyframes t3ulQuotaPulse {
        0%, 100% { transform: scale(1); opacity: 1; }
        50% { transform: scale(1.18); opacity: 0.72; }
      }
      #${TOAST_ID} {
        position: fixed;
        z-index: 9998;
        left: 12px;
        bottom: 50px;
        max-width: 296px;
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 8px 10px;
        border-radius: 10px;
        background: color-mix(in oklch, var(--app-theme-surface-raised, var(--popover, #1a2636)) 94%, var(--background, #101822));
        border: 1px solid rgba(245, 158, 11, 0.42);
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.45);
        color: var(--foreground, #eef5fc);
        font-family: inherit;
        font-size: 11.5px;
        line-height: 1.35;
        cursor: pointer;
        user-select: none;
        animation: t3ulToastIn 200ms cubic-bezier(0.2, 0.9, 0.3, 1);
        transition: opacity 220ms ease, transform 200ms ease;
      }
      #${TOAST_ID}[data-level="zero"] {
        border-color: rgba(244, 63, 94, 0.48);
      }
      #${TOAST_ID}.fading {
        opacity: 0;
        transform: translateY(4px);
      }
      @keyframes t3ulToastIn {
        from { opacity: 0; transform: translateY(6px); }
        to { opacity: 1; transform: translateY(0); }
      }
      #${TOAST_ID} .t3q-dot {
        width: 7px;
        height: 7px;
        border-radius: 999px;
        flex-shrink: 0;
        background: #f59e0b;
        box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.25);
      }
      #${TOAST_ID}[data-level="zero"] .t3q-dot {
        background: #f43f5e;
        box-shadow: 0 0 0 2px rgba(244, 63, 94, 0.3);
      }
      #${TOAST_ID} .t3q-body {
        display: flex;
        flex-direction: column;
        gap: 1px;
        min-width: 0;
        flex: 1;
      }
      #${TOAST_ID} .t3q-title {
        font-weight: 650;
        color: #fcd34d;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #${TOAST_ID}[data-level="zero"] .t3q-title {
        color: #fda4af;
      }
      #${TOAST_ID} .t3q-sub {
        font-size: 11px;
        color: var(--muted-foreground, #9bb0c7);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #${TOAST_ID} .t3q-close {
        border: 0;
        background: transparent;
        color: var(--muted-foreground, #8ba1b9);
        font-size: 12px;
        line-height: 1;
        padding: 3px 4px;
        border-radius: 5px;
        cursor: pointer;
        flex-shrink: 0;
      }
      #${TOAST_ID} .t3q-close:hover {
        background: rgba(255, 255, 255, 0.1);
        color: var(--foreground, #fff);
      }
    `;
    document.head.appendChild(s);
  }

  function dismissQuotaToast(immediate) {
    clearTimeout(activeToastTimer);
    activeToastTimer = null;
    toastAlertId = null;
    const el = document.getElementById(TOAST_ID);
    if (!el) return;
    if (immediate) {
      el.remove();
      return;
    }
    el.classList.add('fading');
    setTimeout(() => el.remove(), 220);
  }

  function acknowledgeAllActiveQuotaAlerts() {
    if (lastActiveAlerts.length > 0) {
      const ack = loadQuotaAck();
      const now = Date.now();
      for (const a of lastActiveAlerts) ack[a.alertId] = now;
      saveQuotaAck(ack);
    }
    const usageBtn = document.querySelector('[data-app-sidebar] button[aria-label="Usage"]');
    if (usageBtn) setAttrIfDiff(usageBtn, 'data-t3-ul-quota-dot', null);
    dismissQuotaToast(true);
  }

  function showQuotaToast(alert, usageBtn) {
    ensureGlobalStyles();
    if (toastAlertId === alert.alertId && document.getElementById(TOAST_ID)) return;
    dismissQuotaToast(true);
    toastAlertId = alert.alertId;
    toastPaused = false;

    const el = document.createElement('div');
    el.id = TOAST_ID;
    el.setAttribute('data-level', alert.level);

    if (usageBtn) {
      const rect = usageBtn.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        el.style.left = `${Math.max(10, Math.round(rect.left))}px`;
        el.style.bottom = `${Math.max(46, Math.round(window.innerHeight - rect.top + 8))}px`;
      }
    }

    const headText = alert.level === 'zero'
      ? `Limit hit · 0% left`
      : `Low quota · ${alert.rem}% left`;
    const resetPart = alert.resetsAt ? ` · resets in ${formatResetShort(alert.resetsAt)}` : '';
    const subText = `${alert.provName}${alert.subName ? ` · ${alert.subName}` : ''} (${alert.winLabel}${resetPart})`;

    const dot = document.createElement('span');
    dot.className = 't3q-dot';
    const body = document.createElement('div');
    body.className = 't3q-body';
    const tEl = document.createElement('div');
    tEl.className = 't3q-title';
    tEl.textContent = headText;
    const sEl = document.createElement('div');
    sEl.className = 't3q-sub';
    sEl.textContent = subText;
    body.append(tEl, sEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 't3q-close';
    closeBtn.setAttribute('aria-label', 'Dismiss');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissQuotaToast(false);
    });

    el.append(dot, body, closeBtn);
    el.addEventListener('pointerenter', () => {
      toastPaused = true;
      clearTimeout(activeToastTimer);
    });
    el.addEventListener('pointerleave', () => {
      toastPaused = false;
      activeToastTimer = setTimeout(() => dismissQuotaToast(false), 3500);
    });
    el.addEventListener('click', () => {
      acknowledgeAllActiveQuotaAlerts();
      const btn = document.querySelector('[data-app-sidebar] button[aria-label="Usage"]');
      if (btn) btn.click();
    });

    document.body.appendChild(el);
    activeToastTimer = setTimeout(() => {
      if (!toastPaused) dismissQuotaToast(false);
    }, 8000);
  }

  function syncQuotaWatch(store) {
    ensureGlobalStyles();
    const usageBtn = document.querySelector('[data-app-sidebar] button[aria-label="Usage"]');
    if (usageBtn && !usageBtn.getAttribute('data-t3-ul-qbound')) {
      usageBtn.setAttribute('data-t3-ul-qbound', '1');
      usageBtn.addEventListener('click', () => {
        acknowledgeAllActiveQuotaAlerts();
      }, true);
    }

    const { serverConfigs } = store || readSidebarStoreFromFiber();
    if (!serverConfigs || serverConfigs.size === 0) return;

    const savedCfg = loadSavedConfig();
    const hiddenProvKeys = new Set((savedCfg.providers || []).filter((p) => p.hidden).map((p) => p.key));
    const hiddenAccByProv = new Map();
    for (const p of savedCfg.providers || []) {
      hiddenAccByProv.set(p.key, new Set((p.accounts || []).filter((a) => a.hidden).map((a) => a.key)));
    }

    const seenAlertKeys = new Set();
    const allAlerts = [];
    const provLabels = { codex: 'Codex', claudeAgent: 'Claude', antigravity: 'Antigravity' };

    for (const cfg of serverConfigs.values()) {
      for (const p of (cfg && cfg.providers) || []) {
        if (!p || !p.enabled || !p.usageLimits || p.usageLimits.unavailable) continue;
        const wins = p.usageLimits.windows;
        if (!Array.isArray(wins) || wins.length === 0) continue;

        const provSlug = driverToProviderSlug(p.driver);
        if (hiddenProvKeys.has(provSlug)) continue;
        const subName = (p.displayName || '').trim();
        const hidAccs = hiddenAccByProv.get(provSlug);
        if (hidAccs && subName && hidAccs.has(subName.toLowerCase())) continue;

        const provName = provLabels[p.driver] || p.driver || 'Provider';
        const email = (p.auth && p.auth.email ? String(p.auth.email).trim().toLowerCase() : '');

        for (const w of wins) {
          if (!w || typeof w.usedPercent !== 'number' || !Number.isFinite(w.usedPercent)) continue;
          if (w.kind !== 'session' && w.kind !== 'weekly') continue;
          const rem = Math.round(100 - Math.max(0, Math.min(100, w.usedPercent)));
          const resetBucket = w.resetsAt ? String(Math.round(Date.parse(w.resetsAt) / 120000)) : 'none';
          const dedupeKey = `${p.driver}:${email || subName.toLowerCase()}:${w.id || w.kind}:${resetBucket}`;
          if (seenAlertKeys.has(dedupeKey)) continue;
          seenAlertKeys.add(dedupeKey);

          const prevRem = prevRemByWinKey.get(dedupeKey);
          prevRemByWinKey.set(dedupeKey, rem);

          if (rem <= 15) {
            const level = rem <= 0 ? 'zero' : 'low';
            const alertId = `${dedupeKey}:${level}`;
            const rawLbl = String(w.label || (w.kind === 'session' ? '5-hour' : 'Weekly')).trim();
            const winLabel = /^session$/i.test(rawLbl) ? '5-hour' : rawLbl;
            const crossedNow = quotaSeeded && (
              (level === 'low' && (prevRem === undefined || prevRem > 15)) ||
              (level === 'zero' && (prevRem === undefined || prevRem > 0))
            );
            const matchesActiveChat = !!(
              lastChatSub &&
              driverToProviderSlug(lastChatSub.driver) === provSlug &&
              (!subName || !lastChatSub.displayName || lastChatSub.displayName.toLowerCase() === subName.toLowerCase())
            );
            allAlerts.push({
              alertId,
              level,
              rem,
              driver: p.driver,
              provName,
              subName,
              winLabel,
              resetsAt: w.resetsAt || null,
              crossedNow,
              matchesActiveChat
            });
          }
        }
      }
    }

    if (!quotaSeeded) quotaSeeded = true;
    lastActiveAlerts = allAlerts;

    // If Usage modal is currently open, auto-clear the dot & any toast since user is viewing Usage
    if (findUsageHeader()) {
      acknowledgeAllActiveQuotaAlerts();
      return;
    }

    const ack = loadQuotaAck();
    const unacked = allAlerts.filter((a) => !ack[a.alertId]);

    if (usageBtn) {
      if (unacked.length === 0) {
        setAttrIfDiff(usageBtn, 'data-t3-ul-quota-dot', null);
      } else {
        const hasZero = unacked.some((a) => a.level === 'zero');
        setAttrIfDiff(usageBtn, 'data-t3-ul-quota-dot', hasZero ? 'zero' : 'low');
      }
    }

    // Show a brief temporary notification when a sub newly crosses <=15% / 0%, or the active chat's sub is unacked low
    const toNotify =
      unacked.find((a) => a.crossedNow && a.level === 'zero') ||
      unacked.find((a) => a.crossedNow) ||
      unacked.find((a) => a.matchesActiveChat && !ack[`toasted:${a.alertId}`]);

    if (toNotify) {
      // Mark toast as shown for this reset window so it's strictly a temporary 1-time alert (dot stays until clicked!)
      const nextAck = loadQuotaAck();
      if (!nextAck[`toasted:${toNotify.alertId}`]) {
        nextAck[`toasted:${toNotify.alertId}`] = Date.now();
        saveQuotaAck(nextAck);
        showQuotaToast(toNotify, usageBtn);
      }
    }
  }

  // Nightly numbers linked copies and substitutes a masked email for one
  // of their names. Compare quota windows before those labels reach the UI.
  window.__t3LimitRows = function limitRows(ledger, driver) {
    if (driver !== 'antigravity') return ledger;
    const kept = [];
    for (const row of ledger.rows) {
      const { account, cells } = row;
      const name = [account.displayName, ledger.names.get(account.key)]
        .find(value => value?.trim() && !value.includes('@'))?.trim().replace(/\s*·\s*\d+$/, '') || 'PERSONAL';
      const candidate = {
        row, name, driver, accLower: name.toLowerCase(), email: account.email?.trim().toLowerCase(),
        checked: Date.parse(account.limits.checkedAt) || 0,
        allWindows: cells.flatMap((cell, index) => cell ? [{
          id: String(index), kind: cell.window.kind, usedPercent: 100 - cell.remaining,
          resetsAtMs: cell.at ?? Date.parse(cell.window.resetsAt)
        }] : [])
      };
      const mirror = kept.findIndex(other => areAccountsSameQuotaMirror(other, candidate));
      if (mirror < 0) kept.push(candidate);
      else if (candidate.checked > kept[mirror].checked) kept[mirror] = candidate;
    }
    const names = new Map();
    for (const { row, name } of kept) names.set(row.account.key, name);
    return { ...ledger, rows: kept.map(entry => entry.row), names };
  };

  // Render the current ledger's cells in the structure the saved layout uses.
  // Keep account and window on this component for readBarReactMeta.
  function LimitBar({ h, cell, name, used, color, now, toggle }) {
    const pct = Math.round(used ? 100 - cell.remaining : cell.remaining);
    const minutes = Math.ceil((cell.at - now) / 60000);
    const reset = cell.stale ? 'Refresh needed' : !(minutes > 0 && Number.isFinite(minutes)) ? ''
      : minutes >= 1440 ? Math.floor(minutes / 1440) + 'd ' + Math.floor(minutes / 60 % 24) + 'h'
      : minutes >= 60 ? Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm' : minutes + 'm';
    const chip = [cell.locked && 'Locked', reset].filter(Boolean).join(' · ');
    const label = name + ': ' + pct + '% ' + (used ? 'used' : 'left') + (chip ? ' · ' + chip : '');
    const tick = cell.timeLeft == null ? null : used ? 100 - cell.timeLeft : cell.timeLeft;
    return h('button', { type: 'button', className: 'relative h-8 overflow-hidden rounded-md text-xs',
      style: { background: 'var(--muted)' }, 'aria-label': label, title: label + ' · Account details', onClick: toggle },
      h('div', { className: 'absolute inset-0' }, h('div', { className: 'absolute inset-0' },
        h('div', { className: 'relative h-full', style: { width: pct + '%' } },
          h('div', { className: 'absolute inset-0', style: { backgroundColor: color, opacity: 0.4 } })))),
      tick != null && h('span', { className: 'absolute inset-y-0 w-px bg-foreground', style: { left: tick + '%' } }),
      h('div', { className: 'relative flex items-center gap-1 px-2 @2xl/pool:flex' },
        h('span', { className: 'truncate' }, name),
        h('span', { className: 'font-semibold tabular-nums' }, pct + '%'),
        chip && h('span', { className: 'ms-auto truncate' }, chip)));
  }

  window.__t3LimitCards = function LimitCards({ React, rows, fields, names, used, now, color, heading, native }) {
    const h = React.createElement;
    const [expanded, setExpanded] = React.useState(false);
    const cards = fields.map(({ index, label, window: field }) => {
      const members = rows.filter(row => row.cells[index]);
      if (!members.length) return null;
      const remaining = members.reduce((sum, row) => sum + row.cells[index].remaining, 0) / members.length;
      const pct = Math.round(used ? 100 - remaining : remaining);
      const pace = computeWeightedPace(members.map(row => ({ ...row.cells[index].window, weight: 1 })), now);
      const bars = members.map(({ account, cells }) => h(LimitBar, {
        key: account.key, h, account, cell: cells[index], window: cells[index].window,
        name: names.get(account.key) || account.displayName || 'Account', used, color, now,
        toggle: () => setExpanded(value => !value)
      }));
      const icon = pace && h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
        h('path', { d: pace === 'ahead' ? 'M2 17l7-7 5 5 8-8m-6 0h6v6' : pace === 'under' ? 'M2 7l7 7 5-5 8 8m-6 0h6v-6' : 'M3 19a10 10 0 1 1 18 0M12 14l4-4' }));
      return h('div', { key: field.kind + ':' + field.id, className: 'grid gap-2 rounded-xl border p-4' },
        h('div', { className: 'flex flex-col gap-1' },
          h('span', { className: 'text-sm font-medium' }, label),
          h('div', { className: 'flex items-baseline gap-2' },
            h('span', { className: 'text-3xl font-semibold tabular-nums' }, pct + '%'),
            h('span', { className: 'inline-flex items-center gap-1' }, used ? 'used' : 'left',
              h('span', { role: 'img', 'aria-label': pace ? pace + ' pace' : 'Pace unavailable' }, icon)))),
        h('div', { className: '@container/pool min-w-0', style: { container: 'pool / inline-size' } },
          h('div', { className: 'flex gap-1' }, bars)));
    });
    if (!cards.some(Boolean)) return native;
    const [icon, title] = heading.props.children;
    return h('section', { className: 'flex min-w-0 flex-col gap-3' },
      h('div', null, h('h2', { className: 'flex items-center gap-2 text-sm font-medium' }, icon,
        title === 'Claude Code' ? 'Claude' : title)), cards, expanded && native);
  };

  function findUsageHeader() {
    return document.querySelector('header[class*="@container/usage-header"]');
  }

  function findPoolSections() {
    return Array.from(document.querySelectorAll('section')).filter(
      (sec) => sec.querySelector('[class*="@container/pool"]') && sec.querySelector('h2')
    );
  }

  function discoverLiveUsage() {
    const header = findUsageHeader();
    const sections = findPoolSections();
    if (!header || sections.length === 0) return null;

    const root = sections[0].parentElement;
    if (!root) return null;

    const liveProviders = [];
    const seenKeys = new Set();

    for (const sec of sections) {
      const h2 = sec.querySelector('h2');
      if (!h2) continue;
      const name = (h2.textContent || '').trim();
      if (!name) continue;
      const key = slug(name);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const svgEl = h2.querySelector('svg');
      const logoSvg = svgEl ? svgEl.outerHTML : '';

      // Detect provider fill color from first bar fill
      let color = 'var(--accent)';
      const fillEl = sec.querySelector('[class*="@container/pool"] [style*="background-color"]');
      if (fillEl) {
        const bg = getComputedStyle(fillEl).backgroundColor;
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
          color = bg;
        } else if (fillEl.style && fillEl.style.backgroundColor) {
          color = fillEl.style.backgroundColor;
        }
      }

      // Discover accounts from bar buttons with aria-label + unique React account.key so duplicate display names
      // (e.g. "PERSONAL" on two linked machines for Antigravity) never collide onto the same grid column!
      const rawEntries = [];
      const rawByIdentity = new Map();
      const cards = Array.from(sec.children).filter((ch) => ch.querySelector('[class*="@container/pool"]'));
      for (const card of cards) {
        const buttons = card.querySelectorAll('[class*="@container/pool"] button[aria-label]');
        const seenNameInCard = new Map();
        for (const btn of buttons) {
          const label = btn.getAttribute('aria-label') || '';
          const colon = label.indexOf(':');
          const accName = (colon > 0 ? label.slice(0, colon) : label).trim();
          if (!accName) continue;
          const accLower = accName.toLowerCase();
          const occ = (seenNameInCard.get(accLower) || 0) + 1;
          seenNameInCard.set(accLower, occ);

          const reactMeta = readBarReactMeta(btn);
          const identity = reactMeta.accountKey || `${accLower}#${occ}`;
          const plan = reactMeta.plan || '';
          const driver = reactMeta.driver || '';
          const autoWeight = autoWeightFromPlan(plan, driver);
          const envLabel = reactMeta.envLabels[0] || reactMeta.sourceLabel || '';

          if (!rawByIdentity.has(identity)) {
            const entry = {
              identity,
              reactKey: reactMeta.accountKey,
              instanceId: reactMeta.instanceId,
              accLower,
              baseName: accName,
              envLabel,
              email: reactMeta.email,
              checkedAtMs: reactMeta.checkedAtMs,
              allWindows: reactMeta.allWindows,
              plan,
              driver,
              autoWeight
            };
            rawByIdentity.set(identity, entry);
            rawEntries.push(entry);
          } else {
            const existing = rawByIdentity.get(identity);
            if (!existing.plan && plan) existing.plan = plan;
            if (!existing.driver && driver) existing.driver = driver;
            if (!existing.envLabel && envLabel) existing.envLabel = envLabel;
            if (!existing.email && reactMeta.email) existing.email = reactMeta.email;
            if (!existing.allWindows.length && reactMeta.allWindows.length) existing.allWindows = reactMeta.allWindows;
            if (reactMeta.checkedAtMs > existing.checkedAtMs) existing.checkedAtMs = reactMeta.checkedAtMs;
            if (existing.autoWeight === null && autoWeight !== null) existing.autoWeight = autoWeight;
          }
        }
      }

      // Auto-deduplicate mirror accounts across linked machines (same display name + matching reset timestamps)
      const dedupedIdentities = new Set();
      const byBaseName = new Map();
      for (const e of rawEntries) {
        if (!byBaseName.has(e.accLower)) byBaseName.set(e.accLower, []);
        byBaseName.get(e.accLower).push(e);
      }
      for (const group of byBaseName.values()) {
        if (group.length < 2) continue;
        const sorted = [...group].sort((a, b) => (b.checkedAtMs || 0) - (a.checkedAtMs || 0));
        const kept = [];
        for (const cand of sorted) {
          if (kept.some((k) => areAccountsSameQuotaMirror(k, cand))) {
            dedupedIdentities.add(cand.identity);
          } else {
            kept.push(cand);
          }
        }
      }

      const keptEntries = rawEntries.filter((e) => !dedupedIdentities.has(e.identity));

      const nameCounts = new Map();
      for (const e of keptEntries) {
        nameCounts.set(e.accLower, (nameCounts.get(e.accLower) || 0) + 1);
      }

      const accounts = [];
      const keyByIdentity = new Map();
      const dupCounter = new Map();
      for (const e of keptEntries) {
        const isDupName = (nameCounts.get(e.accLower) || 0) > 1;
        let accKey = e.accLower;
        let displayName = e.baseName;
        if (isDupName) {
          const n = (dupCounter.get(e.accLower) || 0) + 1;
          dupCounter.set(e.accLower, n);
          accKey = `${e.accLower}--${slug(e.identity)}`;
          displayName = e.envLabel ? `${e.baseName} · ${e.envLabel}` : `${e.baseName} #${n}`;
        }
        keyByIdentity.set(e.identity, accKey);
        accounts.push({ key: accKey, instanceId: e.instanceId, reactKey: e.reactKey, email: e.email, name: displayName, baseName: e.baseName, plan: e.plan, driver: e.driver, autoWeight: e.autoWeight });
      }

      liveProviders.push({ key, name, logoSvg, color, section: sec, cards, accounts, keyByIdentity, dedupedIdentities });
    }

    if (liveProviders.length === 0) return null;
    return { header, root, providers: liveProviders };
  }

  function mergeConfigWithLive(saved, liveProviders) {
    const liveByKey = new Map(liveProviders.map((p) => [p.key, p]));
    const merged = [];
    const seenP = new Set();

    for (const sp of saved.providers || []) {
      const live = liveByKey.get(sp.key);
      if (!live) continue;
      seenP.add(live.key);

      const liveAccByKey = new Map(live.accounts.map((a) => [a.key, a]));
      const accounts = [];
      const seenA = new Set();

      for (const sa of sp.accounts || []) {
        const la = liveAccByKey.get(sa.key);
        if (la && !seenA.has(la.key)) {
          seenA.add(la.key);
          const w = typeof sa.weight === 'number' && sa.weight > 0 ? sa.weight : null;
          accounts.push({ key: la.key, name: la.name, hidden: !!sa.hidden, weight: w });
        }
      }
      for (const la of live.accounts) {
        if (!seenA.has(la.key)) {
          seenA.add(la.key);
          accounts.push({ key: la.key, name: la.name, hidden: false, weight: null });
        }
      }

      merged.push({
        key: live.key,
        name: live.name,
        hidden: !!sp.hidden,
        accounts
      });
    }

    for (const live of liveProviders) {
      if (seenP.has(live.key)) continue;
      merged.push({
        key: live.key,
        name: live.name,
        hidden: false,
        accounts: live.accounts.map((a) => ({ key: a.key, name: a.name, hidden: false, weight: null }))
      });
    }

    const visP = merged.filter((p) => !p.hidden);
    const hidP = merged.filter((p) => p.hidden);
    const ordered = [...visP, ...hidP].map((p) => ({
      ...p,
      accounts: [...p.accounts.filter((a) => !a.hidden), ...p.accounts.filter((a) => a.hidden)]
    }));

    return {
      version: 1,
      density: saved.density || 'compact',
      fiveHour: saved.fiveHour || 'show',
      motion: saved.motion !== false,
      providers: ordered
    };
  }

  function cleanFamilyDisplayName(rawFamily) {
    if (!rawFamily) return '';
    if (/^gemini(?:\s+models)?$/i.test(rawFamily)) return 'Gemini';
    if (/^claude\s+(?:and|&)\s+gpt(?:\s+models)?$/i.test(rawFamily)) return 'Claude & GPT';
    return rawFamily;
  }

  function normalizeWindowDisplayName(rawWindow, is5h) {
    if (is5h && (/^session$/i.test(rawWindow) || /^5\s*[- ]?\s*h(?:ou)?r$/i.test(rawWindow) || /^5h$/i.test(rawWindow))) {
      return '5-hour';
    }
    if (/^weekly$/i.test(rawWindow)) return 'Weekly';
    if (/^monthly$/i.test(rawWindow)) return 'Monthly';
    return rawWindow;
  }

  function parseCardLabel(rawText, providerKey, windowId, windowKind, windowDurationMins) {
    const text = String(rawText || '').trim();
    const sep = text.lastIndexOf(' · ');
    let rawFamily = '';
    let rawWindow = text;

    if (sep > 0) {
      rawFamily = text.slice(0, sep).trim();
      rawWindow = text.slice(sep + 3).trim();
    } else {
      const tailMatch = text.match(/^(.+?)\s+(5\s*[- ]?\s*h(?:ou)?r|5h|session|weekly|monthly)$/i);
      if (tailMatch) {
        rawFamily = tailMatch[1].trim();
        rawWindow = tailMatch[2].trim();
      }
    }

    const is5h =
      /\b5\s*[- ]?\s*h(?:ou)?r\b/i.test(rawWindow) ||
      /^5h$/i.test(rawWindow) ||
      /^session$/i.test(rawWindow) ||
      (windowKind === 'session' && (!windowDurationMins || windowDurationMins === 300));

    const idLow = String(windowId || '').toLowerCase();

    // Nightly drops the "Gemini" prefix on Antigravity's primary pool ("Session" / "Weekly")
    // while keeping space-separated labels ("Claude and GPT session" / "Claude and GPT weekly") for 3P.
    if (providerKey === 'antigravity' && !rawFamily && (is5h || /^(?:weekly|monthly)$/i.test(rawWindow))) {
      rawFamily = /^3p(?:[-_]|$)/.test(idLow) ? 'Claude and GPT' : 'Gemini';
    }

    const cleanFamily = cleanFamilyDisplayName(rawFamily);
    let familyKey = cleanFamily.toLowerCase();
    // Keep model-scoped weekly windows (e.g. Claude "seven_day_sonnet") in their own group
    // so the account-wide 5-hour row stays directly underneath account-wide Weekly.
    if (!familyKey && providerKey === 'claude' && /^seven_day_/.test(idLow)) {
      familyKey = idLow;
    }

    return { rawFamily, cleanFamily, rawWindow, familyKey, is5h };
  }

  function detectFamilyIcon(rawFamily) {
    if (!rawFamily) return null;
    if (/\bgemini\b/i.test(rawFamily)) return 'gemini';
    if (/\bclaude\b/i.test(rawFamily)) return 'claude';
    return null;
  }

  // Tag the summary's parts by role (label / big % / refill) without mutating React text nodes.
  function stampSummaryRoles(summary) {
    let labelEl = null;
    let statEl = null;
    let refillEl = null;
    for (const k of Array.from(summary.children)) {
      const cls = k.getAttribute('class') || '';
      if (!statEl && (/\bitems-baseline\b/.test(cls) || k.querySelector('[class*="text-3xl"]'))) {
        statEl = k;
      } else if (!statEl && !labelEl && k.children.length === 0) {
        labelEl = k;
      } else if (statEl && !refillEl) {
        refillEl = k;
      }
    }
    for (const k of Array.from(summary.children)) {
      setAttrIfDiff(k, 'data-t3-ul-label', k === labelEl ? '1' : null);
      setAttrIfDiff(k, 'data-t3-ul-stat', k === statEl ? '1' : null);
      setAttrIfDiff(k, 'data-t3-ul-refill', k === refillEl ? '1' : null);
    }
    if (statEl) {
      const pct = statEl.firstElementChild;
      const unit = pct ? pct.nextElementSibling : null;
      if (pct) setAttrIfDiff(pct, 'data-t3-ul-pct', '1');
      if (unit) setAttrIfDiff(unit, 'data-t3-ul-unit', '1');
      return { labelEl, statEl, pctEl: pct, unitEl: unit };
    }
    if (labelEl) {
      const text = (labelEl.textContent || '').trim();
      setAttrIfDiff(labelEl, 'title', text || null);
    }
    return { labelEl, statEl: null, pctEl: null, unitEl: null };
  }

  function isResetChipEl(el) {
    if (!el || el.tagName !== 'SPAN') return false;
    const cls = el.getAttribute('class') || '';
    return /\b(?:ms|ml|mr)-auto\b/.test(cls) || /\bbg-background\//.test(cls);
  }

  function stampDom(live, cfg) {
    const isStock = cfg.density === 'stock';
    const hide5h = cfg.fiveHour === 'hide';
    const usedCardOrders = new Set();
    const cfgProvByKey = new Map((cfg.providers || []).map((p) => [p.key, p]));

    setAttrIfDiff(live.root, 'data-t3-ul-root', '1');

    let matchedAnyActiveChatBar = false;

    live.providers.forEach((p, provIdx) => {
      const cfgProv = cfgProvByKey.get(p.key);
      const activeKey = activeAccountKey(p);
      const cfgAccByKey = new Map(((cfgProv && cfgProv.accounts) || []).map((a) => [a.key, a]));
      const liveAccByKey = new Map((p.accounts || []).map((a) => [a.key, a]));

      setAttrIfDiff(p.section, 'data-t3-ul-provider', p.key);
      const secHeader = p.section.firstElementChild;
      if (secHeader && !secHeader.querySelector('[class*="@container/pool"]')) {
        setAttrIfDiff(secHeader, 'data-t3-ul-sec-head', '1');
      }

      // First pass: parse family + window for every card so we can order Weekly above 5-hour
      // within each model family (e.g. Gemini Weekly -> Gemini 5h, Claude & GPT Weekly -> 5h).
      const cardInfos = p.cards.map((card, domIdx) => {
        const summary = card.firstElementChild;
        const roles = summary ? stampSummaryRoles(summary) : { labelEl: null, statEl: null, pctEl: null, unitEl: null };
        const { labelEl: labelSpan, statEl, pctEl, unitEl } = roles;
        if (summary) setAttrIfDiff(summary, 'data-t3-ul-summary', '1');

        const rawText = (labelSpan && labelSpan.textContent ? labelSpan.textContent : '').trim();
        const firstBtn = card.querySelector('[class*="@container/pool"] button[aria-label]');
        const firstMeta = firstBtn ? readBarReactMeta(firstBtn) : null;
        const parsed = parseCardLabel(
          rawText,
          p.key,
          firstMeta ? firstMeta.windowId : '',
          firstMeta ? firstMeta.windowKind : '',
          firstMeta ? firstMeta.windowDurationMins : null
        );

        return { card, domIdx, labelSpan, statEl, pctEl, unitEl, rawText, ...parsed, order: 0 };
      });

      const familyDomOrder = [];
      for (const info of cardInfos) {
        if (!familyDomOrder.includes(info.familyKey)) familyDomOrder.push(info.familyKey);
      }
      if (p.key === 'antigravity') {
        const agRank = (k) => (k === 'gemini' ? 0 : k === 'claude & gpt' ? 1 : 2);
        familyDomOrder.sort((a, b) => agRank(a) - agRank(b));
      }
      const familyIndexByKey = new Map(familyDomOrder.map((k, idx) => [k, idx]));
      const familyCounts = new Map();
      for (const info of cardInfos) {
        const fIdx = familyIndexByKey.get(info.familyKey);
        if (!familyCounts.has(info.familyKey)) {
          familyCounts.set(info.familyKey, { primary: 0, fiveH: 0 });
        }
        const counts = familyCounts.get(info.familyKey);
        info.order = info.is5h ? fIdx * 10 + 5 + counts.fiveH++ : fIdx * 10 + counts.primary++;
      }

      const sortedVisible = [...cardInfos]
        .sort((a, b) => (isStock ? a.domIdx - b.domIdx : a.order - b.order))
        .filter((info) => !(hide5h && info.is5h));

      const primaryFamilies = new Set(
        sortedVisible.filter((info) => !info.is5h).map((info) => info.familyKey)
      );
      const firstVisible = sortedVisible[0] || null;
      const lastVisible = sortedVisible[sortedVisible.length - 1] || null;
      const groupStartCards = new Set();
      for (let i = 1; i < sortedVisible.length; i++) {
        if (sortedVisible[i].familyKey !== sortedVisible[i - 1].familyKey) {
          groupStartCards.add(sortedVisible[i].card);
        }
      }

      for (const info of cardInfos) {
        const { card, labelSpan, statEl, pctEl, unitEl, rawText, rawFamily, cleanFamily, rawWindow, familyKey, is5h, order } = info;
        const isPaired5h = is5h && primaryFamilies.has(familyKey);
        const cardFamilyIcon = detectFamilyIcon(cleanFamily || rawFamily);
        const icon = !isStock && !isPaired5h ? cardFamilyIcon : null;
        const showUsed = /\bused\b/i.test((unitEl && unitEl.textContent) || '');

        usedCardOrders.add(order);
        setAttrIfDiff(card, 'data-t3-ul-card', '1');
        setAttrIfDiff(card, 'data-t3-ul-window', is5h ? '5h' : 'primary');
        setAttrIfDiff(card, 'data-t3-ul-order', String(order));
        setAttrIfDiff(card, 'data-t3-ul-card-first', firstVisible && card === firstVisible.card ? '1' : null);
        setAttrIfDiff(card, 'data-t3-ul-card-last', lastVisible && card === lastVisible.card ? '1' : null);
        setAttrIfDiff(card, 'data-t3-ul-group-start', groupStartCards.has(card) ? '1' : null);
        setAttrIfDiff(card, 'data-t3-ul-paired-5h', isPaired5h ? '1' : null);

        if (labelSpan) {
          const displayWindow = normalizeWindowDisplayName(rawWindow, is5h);
          const tooltip = !isStock && cleanFamily && displayWindow
            ? `${cleanFamily} · ${displayWindow}`
            : rawText;
          setAttrIfDiff(labelSpan, 'title', tooltip || null);
          setAttrIfDiff(labelSpan, 'data-t3-ul-family-icon', icon);
          if (!isStock && isPaired5h) {
            setAttrIfDiff(labelSpan, 'data-t3-ul-display-only', '↳ 5-hour');
            setAttrIfDiff(labelSpan, 'data-t3-ul-lbl-head', null);
            setAttrIfDiff(labelSpan, 'data-t3-ul-lbl-tail', null);
          } else if (!isStock && cleanFamily && rawWindow) {
            setAttrIfDiff(labelSpan, 'data-t3-ul-display-only', null);
            setAttrIfDiff(labelSpan, 'data-t3-ul-lbl-head', cleanFamily);
            setAttrIfDiff(labelSpan, 'data-t3-ul-lbl-tail', displayWindow);
          } else if (!isStock && is5h && /^session$/i.test(rawWindow)) {
            setAttrIfDiff(labelSpan, 'data-t3-ul-display-only', '5-hour');
            setAttrIfDiff(labelSpan, 'data-t3-ul-lbl-head', null);
            setAttrIfDiff(labelSpan, 'data-t3-ul-lbl-tail', null);
          } else {
            setAttrIfDiff(labelSpan, 'data-t3-ul-display-only', null);
            setAttrIfDiff(labelSpan, 'data-t3-ul-lbl-head', null);
            setAttrIfDiff(labelSpan, 'data-t3-ul-lbl-tail', null);
          }
        }

        const pool = card.querySelector('[class*="@container/pool"]');
        const barsGrid = pool ? pool.firstElementChild : null;
        const visibleBars = [];
        if (barsGrid) {
          setAttrIfDiff(barsGrid, 'data-t3-ul-bars', '1');
          let barIdx = 0;
          const seenNameInCard = new Map();
          let lastWasDeduped = false;
          for (const ch of Array.from(barsGrid.children)) {
            if (ch.tagName === 'BUTTON') {
              const aria = ch.getAttribute('aria-label');
              if (aria) {
                const colon = aria.indexOf(':');
                const accDisplay = (colon > 0 ? aria.slice(0, colon) : aria).trim();
                const accLower = accDisplay.toLowerCase();
                const occ = (seenNameInCard.get(accLower) || 0) + 1;
                seenNameInCard.set(accLower, occ);

                const reactMeta = readBarReactMeta(ch);
                const identity = reactMeta.accountKey || `${accLower}#${occ}`;
                if (p.dedupedIdentities && p.dedupedIdentities.has(identity)) {
                  setAttrIfDiff(ch, 'data-t3-ul-deduped', '1');
                  setAttrIfDiff(ch, 'data-t3-ul-bar', null);
                  setAttrIfDiff(ch, 'data-t3-ul-account', null);
                  lastWasDeduped = true;
                  continue;
                }
                lastWasDeduped = false;
                setAttrIfDiff(ch, 'data-t3-ul-deduped', null);

                const accKey = (p.keyByIdentity && p.keyByIdentity.get(identity)) || (occ > 1 ? `${accLower}--${occ}` : accLower);
                const seedSlot = (provIdx * 3 + order + barIdx) % MORPH_SEEDS.length;
                barIdx += 1;

                setAttrIfDiff(ch, 'data-t3-ul-bar', '1');
                setAttrIfDiff(ch, 'data-t3-ul-account', accKey);
                setAttrIfDiff(ch, 'data-t3-ul-seed', String(seedSlot));

                const accCfg = cfgAccByKey.get(accKey);
                const liveAcc = liveAccByKey.get(accKey);
                const isHiddenAcc = !!(accCfg && accCfg.hidden);
                const weight = resolveAccountWeight(accCfg, liveAcc);
                const pctVal = parseBarPct(ch, showUsed, reactMeta);
                const barRow = ch.querySelector(':scope > div[class*="@2xl/pool:flex"]');
                if (barRow) {
                  for (const child of Array.from(barRow.children)) {
                    setAttrIfDiff(child, 'data-t3-ul-chip', isResetChipEl(child) ? '1' : null);
                  }
                }
                if (!isHiddenAcc) {
                  visibleBars.push({
                    btn: ch,
                    accKey,
                    barRow,
                    accDisplay: (liveAcc && liveAcc.name) || accDisplay,
                    weight,
                    pctVal,
                    reactMeta,
                    usedPercent: reactMeta.usedPercent,
                    resetsAt: reactMeta.resetsAt,
                    windowDurationMins: reactMeta.windowDurationMins
                  });
                } else {
                  setAttrIfDiff(ch, 'data-t3-ul-active-chat', null);
                  if (barRow) setAttrIfDiff(barRow, 'data-t3-ul-solo-pct', null);
                }

                // Stamp bar's internal fill + pace tick without mutating inline React styles.
                // Nightly 6761 removed the clip-path innerGap wrapper (firstWrap -> fillEl -> fillBg);
                // older builds and LimitBar still have firstWrap -> innerGap -> fillEl -> fillBg.
                const firstWrap = ch.firstElementChild;
                if (firstWrap && firstWrap.tagName === 'DIV') {
                  let fillBg = firstWrap.querySelector('div[style*="background-color"]');
                  let fillEl = fillBg && fillBg.parentElement && fillBg.parentElement !== firstWrap && fillBg.parentElement.tagName === 'DIV'
                    ? fillBg.parentElement
                    : null;
                  if (!fillEl || !fillBg) {
                    const inner = firstWrap.firstElementChild;
                    if (inner && inner.tagName === 'DIV') {
                      if (inner.style.width && inner.firstElementChild && inner.firstElementChild.tagName === 'DIV') {
                        fillEl = inner;
                        fillBg = inner.firstElementChild;
                      } else if (inner.firstElementChild && inner.firstElementChild.tagName === 'DIV') {
                        fillEl = inner.firstElementChild;
                        fillBg = fillEl.firstElementChild && fillEl.firstElementChild.tagName === 'DIV'
                          ? fillEl.firstElementChild
                          : null;
                      }
                    }
                  }
                  if (fillEl) {
                    const w = fillEl.style.width || '';
                    const isZero = w === '0%' || w === '0px' || parseFloat(w) === 0;
                    setAttrIfDiff(fillEl, 'data-t3-ul-fill', '1');
                    setAttrIfDiff(fillEl, 'data-t3-ul-zero', isZero ? '1' : null);
                  }
                  if (fillBg) {
                    setAttrIfDiff(fillBg, 'data-t3-ul-fill-bg', '1');
                    setAttrIfDiff(fillBg, 'data-t3-ul-fill', null);
                    setAttrIfDiff(fillBg, 'data-t3-ul-zero', null);
                  }
                  for (const sub of Array.from(firstWrap.children)) {
                    if (sub.tagName === 'SPAN' && sub.style.left && sub.children.length > 0) {
                      setAttrIfDiff(sub, 'data-t3-ul-tick-notch', '1');
                    }
                  }
                }

                for (const sub of Array.from(ch.children)) {
                  if (sub.tagName === 'SPAN') {
                    const cls = sub.getAttribute('class') || '';
                    if (/\bbg-foreground\b/.test(cls) && sub.style.left) {
                      setAttrIfDiff(sub, 'data-t3-ul-tick', '1');
                    }
                  }
                }
              } else {
                setAttrIfDiff(ch, 'data-t3-ul-mobile-row', '1');
                setAttrIfDiff(ch, 'data-t3-ul-deduped', lastWasDeduped ? '1' : null);
                lastWasDeduped = false;
              }
            }
          }
        }

        // Mark active-chat matching bar(s) for smooth spotlight highlight on Usage open
        for (const b of visibleBars) {
          const isMatch = b.accKey === activeKey && (p.key !== 'antigravity' ||
            !lastChatSub.modelFamily || !cardFamilyIcon || lastChatSub.modelFamily === cardFamilyIcon);
          setAttrIfDiff(b.btn, 'data-t3-ul-active-chat', isMatch ? '1' : null);
          if (isMatch) matchedAnyActiveChatBar = true;
        }

        // Hide redundant side % on single-sub rows; compute true tier-weighted % & pace on multi-sub rows
        const paceEl = unitEl ? unitEl.querySelector('[role="img"]') : null;
        const isSingleBar = visibleBars.length <= 1;
        setAttrIfDiff(card, 'data-t3-ul-single-bar', isSingleBar ? '1' : null);
        if (isSingleBar) {
          if (pctEl) setAttrIfDiff(pctEl, 'data-t3-ul-weighted-pct', null);
          if (paceEl) setAttrIfDiff(paceEl, 'data-t3-ul-pace-override', null);
          if (statEl) setAttrIfDiff(statEl, 'title', null);
          const solo = visibleBars[0];
          if (solo && solo.barRow) {
            const hasInBarText = Array.from(solo.barRow.children).some(
              (el) => !isResetChipEl(el) && (el.textContent || '').trim().length > 0
            );
            const pctFallback =
              solo.pctVal !== null
                ? `${Math.round(solo.pctVal)}%`
                : pctEl
                  ? (pctEl.textContent || '').trim()
                  : '';
            setAttrIfDiff(solo.barRow, 'data-t3-ul-solo-pct', !isStock && !hasInBarText && pctFallback ? pctFallback : null);
          }
        } else {
          for (const b of visibleBars) {
            if (b.barRow) setAttrIfDiff(b.barRow, 'data-t3-ul-solo-pct', null);
          }
          const valid = visibleBars.filter((b) => b.pctVal !== null);
          if (valid.length >= 2 && pctEl) {
            let num = 0;
            let den = 0;
            for (const b of valid) {
              num += b.pctVal * b.weight;
              den += b.weight;
            }
            const weighted = den > 0 ? Math.round(num / den) : null;
            const stockTxt = (pctEl.textContent || '').trim();
            const weightedTxt = weighted !== null ? `${weighted}%` : null;
            const hasDiffWeights = valid.some((b) => b.weight !== valid[0].weight);
            setAttrIfDiff(
              pctEl,
              'data-t3-ul-weighted-pct',
              weightedTxt && weightedTxt !== stockTxt ? weightedTxt : null
            );

            // Sync pace icon with weighted pace whenever it differs from stock T3's unweighted pace
            const weightedPace = computeWeightedPace(valid, Date.now());
            const stockPace = detectStockPace(paceEl);
            if (paceEl) {
              setAttrIfDiff(
                paceEl,
                'data-t3-ul-pace-override',
                weightedPace && stockPace && weightedPace !== stockPace ? weightedPace : null
              );
            }

            if (statEl) {
              if (hasDiffWeights || (weightedTxt && weightedTxt !== stockTxt) || (weightedPace && stockPace && weightedPace !== stockPace)) {
                const parts = valid.map((b) => `${b.accDisplay} (${formatWeightLabel(b.weight)}): ${Math.round(b.pctVal)}%`);
                const paceNote = weightedPace ? ` · ${weightedPace === 'ahead' ? 'ahead of pace' : weightedPace === 'under' ? 'under pace' : 'on pace'}` : '';
                setAttrIfDiff(statEl, 'title', `Tier-weighted ${weightedTxt}${paceNote} — ${parts.join(', ')}`);
              } else {
                setAttrIfDiff(statEl, 'title', null);
              }
            }
          } else {
            if (pctEl) setAttrIfDiff(pctEl, 'data-t3-ul-weighted-pct', null);
            if (paceEl) setAttrIfDiff(paceEl, 'data-t3-ul-pace-override', null);
            if (statEl) setAttrIfDiff(statEl, 'title', null);
          }
        }
      }
    });

    setAttrIfDiff(
      live.root,
      'data-t3-ul-spotlight',
      matchedAnyActiveChatBar && spotlightPhase !== 'idle' ? spotlightPhase : null
    );

    return usedCardOrders;
  }

  // V1 density tokens: Compact gives roomy balanced proportions (35px Weekly / 21px 5-hour);
  // Ultra is tighter (28px / 17px) while keeping generous readability.
  const DENSITY = {
    compact: {
      rootGap: 21,
      secHeadMb: 8,
      secHeadFs: 13,
      cardRadius: 11,
      cardPadX: 14,
      cardPadTop: 13,
      cardPadBot: 14,
      rowPadY: 5,
      groupGap: 19,
      lbl: 13,
      lbl5h: 12,
      iconSize: 15.5,
      iconPad: 22,
      pct: 16,
      pct5h: 12.5,
      unit: 12,
      unit5h: 11,
      barH: 35,
      barRadius: 7.5,
      barText: 12.5,
      chip: 11.5,
      chipLh: 17,
      chipPad: '2px 6.5px',
      bar5hH: 21,
      bar5hRadius: 6,
      bar5hText: 11,
      chip5h: 10,
      chip5hLh: 14,
      chip5hPad: '1px 5.5px',
      colMid: 'clamp(10rem, 22cqi, 12rem)',
      colWide: 'clamp(14.5rem, 26cqi, 15.75rem)'
    },
    ultra: {
      rootGap: 14,
      secHeadMb: 6,
      secHeadFs: 12,
      cardRadius: 9,
      cardPadX: 11,
      cardPadTop: 9,
      cardPadBot: 10,
      rowPadY: 3,
      groupGap: 13,
      lbl: 12,
      lbl5h: 11,
      iconSize: 14.5,
      iconPad: 20,
      pct: 14.5,
      pct5h: 11.5,
      unit: 11,
      unit5h: 10,
      barH: 28,
      barRadius: 6,
      barText: 11.5,
      chip: 10.5,
      chipLh: 15,
      chipPad: '1.5px 5.5px',
      bar5hH: 17,
      bar5hRadius: 5,
      bar5hText: 10,
      chip5h: 9,
      chip5hLh: 12,
      chip5hPad: '1px 4.5px',
      colMid: 'clamp(9.5rem, 22cqi, 11.5rem)',
      colWide: 'clamp(14rem, 25cqi, 15rem)'
    }
  };

  function v1VisualCss(d, motionOn) {
    const o = [];
    const CARD = '[data-t3-ul-card="1"]';
    const CARD_5H = '[data-t3-ul-card="1"][data-t3-ul-window="5h"]';
    const SUM = '[data-t3-ul-summary="1"]';
    const LBL = '[data-t3-ul-label="1"]';
    const PCT = '[data-t3-ul-pct="1"]';
    const UNIT = '[data-t3-ul-unit="1"]';
    const BAR = '[data-t3-ul-bar="1"]';
    const BAR_ROW = `${BAR} > div[class*="@2xl/pool:flex"]`;
    const BAR_IDX = `${BAR} > span[class*="@2xl/pool:hidden"]`;
    const CHIP = `${BAR_ROW} > span:is([data-t3-ul-chip="1"], [class*="ms-auto"])`;
    const FILL = '[data-t3-ul-fill="1"]';
    const FILL_BG = '[data-t3-ul-fill-bg="1"]';
    const TICK = '[data-t3-ul-tick="1"]';
    const TICK_NOTCH = '[data-t3-ul-tick-notch="1"]';

    const oneLineSummary = [
      `${SUM} { flex-direction: row !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important; }`,
      `${LBL} { flex: 1 1 auto !important; width: auto !important; }`,
      `${PCT} { min-width: 0 !important; text-align: right !important; }`
    ];

    // Keyframes: curved 4-blob organic liquid morphing + strictly inward luminance pulse
    o.push(`@keyframes t3ulMorphA {
  0%   { background-position: 6% 22%,  88% 76%, 46% 12%, 22% 84%, 0 0; }
  26%  { background-position: 78% 84%, 14% 20%, 84% 66%, 56% 14%, 0 0; }
  53%  { background-position: 24% 12%, 72% 30%, 10% 88%, 86% 70%, 0 0; }
  78%  { background-position: 90% 48%, 12% 86%, 62% 16%, 20% 42%, 0 0; }
  100% { background-position: 6% 22%,  88% 76%, 46% 12%, 22% 84%, 0 0; }
}`);
    o.push(`@keyframes t3ulMorphB {
  0%   { background-position: 84% 16%, 14% 82%, 62% 78%, 28% 18%, 0 0; }
  31%  { background-position: 14% 72%, 88% 18%, 20% 14%, 80% 76%, 0 0; }
  61%  { background-position: 72% 88%, 26% 12%, 90% 46%, 12% 62%, 0 0; }
  83%  { background-position: 34% 20%, 92% 74%, 12% 64%, 68% 16%, 0 0; }
  100% { background-position: 84% 16%, 14% 82%, 62% 78%, 28% 18%, 0 0; }
}`);
    o.push(`@keyframes t3ulInnerPulse {
  0%   { box-shadow: inset 0 0 8px 0 var(--t3ul-glow-soft), inset 0 1px 0 rgba(255, 255, 255, 0.14); }
  48%  { box-shadow: inset 0 0 13px 1px var(--t3ul-glow-strong), inset 0 1px 0 rgba(255, 255, 255, 0.22); }
  100% { box-shadow: inset 0 0 8px 0 var(--t3ul-glow-soft), inset 0 1px 0 rgba(255, 255, 255, 0.14); }
}`);

    // Shared surface tokens & authentic T3 stock brand palettes (Codex capped for >=4:1 white text)
    o.push(`[data-t3-ul-root="1"] {
  gap: ${d.rootGap}px !important;
  --t3ul-card-bg: color-mix(in oklch, var(--app-theme-surface-raised, var(--popover)) 48%, var(--background));
  --t3ul-line-soft: color-mix(in oklch, var(--border) 48%, transparent);
  --t3ul-fill-backing: color-mix(in oklch, var(--muted) 92%, var(--background));
  --t3ul-glow-soft: rgba(255, 255, 255, 0.14);
  --t3ul-glow-strong: rgba(255, 255, 255, 0.24);
}`);
    o.push(`[data-t3-ul-provider="codex"] {
  --t3ul-base: rgba(154, 166, 182, 0.24);
  --t3ul-b1: rgba(178, 190, 206, 0.34);
  --t3ul-b2: rgba(202, 212, 226, 0.24);
  --t3ul-b3: rgba(102, 114, 130, 0.26);
  --t3ul-b4: rgba(164, 176, 192, 0.30);
  --t3ul-glow-soft: rgba(188, 200, 216, 0.16);
  --t3ul-glow-strong: rgba(212, 222, 236, 0.28);
}`);
    o.push(`[data-t3-ul-provider="claude"] {
  --t3ul-base: rgba(217, 119, 87, 0.30);
  --t3ul-b1: rgba(217, 119, 87, 0.48);
  --t3ul-b2: rgba(238, 150, 120, 0.36);
  --t3ul-b3: rgba(166, 80, 56, 0.30);
  --t3ul-b4: rgba(226, 130, 98, 0.42);
  --t3ul-glow-soft: rgba(217, 119, 87, 0.22);
  --t3ul-glow-strong: rgba(236, 142, 110, 0.38);
}`);
    o.push(`[data-t3-ul-provider="antigravity"] {
  --t3ul-base: rgba(140, 123, 209, 0.30);
  --t3ul-b1: rgba(140, 123, 209, 0.50);
  --t3ul-b2: rgba(174, 160, 236, 0.38);
  --t3ul-b3: rgba(102, 88, 174, 0.30);
  --t3ul-b4: rgba(154, 138, 224, 0.44);
  --t3ul-glow-soft: rgba(140, 123, 209, 0.24);
  --t3ul-glow-strong: rgba(174, 158, 240, 0.40);
}`);

    // Provider outer header outside the single seamless card
    o.push('[data-t3-ul-provider] { gap: 0 !important; container: t3ul / inline-size; }');
    o.push(`[data-t3-ul-sec-head="1"] { order: -10 !important; margin-bottom: ${d.secHeadMb}px !important; padding: 1px 2px 0 !important; }`);
    o.push(`[data-t3-ul-sec-head="1"] h2 { font-size: ${d.secHeadFs}px !important; font-weight: 500 !important; color: var(--muted-foreground) !important; gap: 7px !important; }`);
    o.push('[data-t3-ul-provider] > :not([data-t3-ul-sec-head="1"]):not([data-t3-ul-card="1"]) { order: 90 !important; margin-top: 6px !important; }');

    // Seamless single-surface card built from contiguous ordered rows (no DOM reparenting)
    o.push(`${CARD} {
  padding: ${d.rowPadY}px ${d.cardPadX}px !important;
  gap: 4px 10px !important;
  grid-template-columns: minmax(0, 1fr) !important;
  align-items: center !important;
  border: 0 !important;
  border-left: 1px solid var(--t3ul-line-soft) !important;
  border-right: 1px solid var(--t3ul-line-soft) !important;
  border-radius: 0 !important;
  background: var(--t3ul-card-bg) !important;
  --t3ul-lbl-fs: ${d.lbl}px;
  --t3ul-pct-fs: ${d.pct}px;
}`);
    o.push(`${CARD}[data-t3-ul-card-first="1"] {
  border-top: 1px solid var(--t3ul-line-soft) !important;
  border-top-left-radius: ${d.cardRadius}px !important;
  border-top-right-radius: ${d.cardRadius}px !important;
  padding-top: ${d.cardPadTop}px !important;
}`);
    o.push(`${CARD}[data-t3-ul-card-last="1"] {
  border-bottom: 1px solid var(--t3ul-line-soft) !important;
  border-bottom-left-radius: ${d.cardRadius}px !important;
  border-bottom-right-radius: ${d.cardRadius}px !important;
  padding-bottom: ${d.cardPadBot}px !important;
}`);
    o.push(`${CARD}[data-t3-ul-group-start="1"] {
  padding-top: ${d.groupGap}px !important;
}`);
    o.push(`${CARD_5H} { --t3ul-lbl-fs: ${d.lbl5h}px; --t3ul-pct-fs: ${d.pct5h}px; }`);
    o.push(`${CARD} > :not(${SUM}):not([class*="@container/pool"]) { grid-column: 1 / -1 !important; }`);

    // Summary row typography: bold Weekly hero vs muted slim 5-hour sub-row
    o.push(`${SUM} { display: flex !important; min-width: 0 !important; }`);
    o.push(...oneLineSummary);
    o.push(`${LBL} { min-width: 0 !important; overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important; font-size: ${d.lbl}px !important; font-weight: 500 !important; line-height: 1.25 !important; color: var(--foreground) !important; }`);
    o.push(`${CARD_5H} ${LBL} { font-size: ${d.lbl5h}px !important; font-weight: 400 !important; color: var(--muted-foreground) !important; }`);
    o.push(`${CARD_5H}[data-t3-ul-paired-5h="1"] ${LBL} { padding-left: 2px !important; }`);

    // Antigravity family icons via background-image so ::before/::after stay free for truncation
    o.push(`${LBL}[data-t3-ul-family-icon="gemini"] { padding-left: ${d.iconPad}px !important; background-image: ${GEMINI_ICON_URI} !important; background-repeat: no-repeat !important; background-position: left center !important; background-size: ${d.iconSize}px ${d.iconSize}px !important; }`);
    o.push(`${LBL}[data-t3-ul-family-icon="claude"] { padding-left: ${d.iconPad}px !important; background-image: ${CLAUDE_ICON_URI} !important; background-repeat: no-repeat !important; background-position: left center !important; background-size: ${d.iconSize}px ${d.iconSize}px !important; }`);

    // Split "Group · Window" and display-only ("↳ 5-hour") pseudo labels (real text kept for a11y)
    o.push(`${CARD} ${LBL}[data-t3-ul-lbl-tail], ${CARD_5H} ${LBL}[data-t3-ul-lbl-tail] { display: flex !important; align-items: center !important; font-size: 0 !important; }`);
    o.push(`${LBL}[data-t3-ul-lbl-tail]::before { content: attr(data-t3-ul-lbl-head); content: attr(data-t3-ul-lbl-head) / ""; flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--t3ul-lbl-fs); line-height: 1.25; }`);
    o.push(`${LBL}[data-t3-ul-lbl-tail]::after { content: "\\00a0·\\00a0" attr(data-t3-ul-lbl-tail); content: "\\00a0·\\00a0" attr(data-t3-ul-lbl-tail) / ""; flex: 0 0 auto; white-space: nowrap; font-size: var(--t3ul-lbl-fs); line-height: 1.25; }`);
    o.push(`${CARD} ${LBL}[data-t3-ul-display-only], ${CARD_5H} ${LBL}[data-t3-ul-display-only] { display: flex !important; align-items: center !important; font-size: 0 !important; }`);
    o.push(`${LBL}[data-t3-ul-display-only]::before { content: attr(data-t3-ul-display-only); content: attr(data-t3-ul-display-only) / ""; flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--t3ul-lbl-fs); line-height: 1.25; }`);

    o.push('[data-t3-ul-stat="1"] { flex: 0 0 auto !important; gap: 4px !important; align-items: baseline !important; white-space: nowrap !important; }');
    // Hide side % on single-sub rows (only show side math when combining 2+ subs)
    o.push(`${CARD}[data-t3-ul-single-bar="1"] [data-t3-ul-stat="1"] { display: none !important; }`);
    o.push(`${BAR_ROW}[data-t3-ul-solo-pct]::before { content: attr(data-t3-ul-solo-pct); font-weight: 600; color: var(--foreground); text-shadow: 0 1px 2.5px rgba(0, 0, 0, 0.85); white-space: nowrap; flex-shrink: 0; }`);
    o.push(`${PCT} { font-size: ${d.pct}px !important; font-weight: 600 !important; line-height: 1.12 !important; color: var(--foreground) !important; font-variant-numeric: tabular-nums !important; }`);
    o.push(`${CARD_5H} ${PCT} { font-size: ${d.pct5h}px !important; font-weight: 500 !important; color: var(--muted-foreground) !important; }`);
    o.push(`${CARD} ${PCT}[data-t3-ul-weighted-pct], ${CARD_5H} ${PCT}[data-t3-ul-weighted-pct] { font-size: 0 !important; }`);
    o.push(`${PCT}[data-t3-ul-weighted-pct]::before { content: attr(data-t3-ul-weighted-pct); font-size: var(--t3ul-pct-fs); line-height: 1.12; font-variant-numeric: tabular-nums; }`);
    o.push(`${UNIT} { font-size: ${d.unit}px !important; font-weight: 400 !important; gap: 4px !important; color: var(--muted-foreground) !important; }`);
    o.push(`${CARD_5H} ${UNIT} { font-size: ${d.unit5h}px !important; opacity: 0.85 !important; }`);
    o.push(`${UNIT} svg { width: 12px !important; height: 12px !important; opacity: 0.85 !important; }`);
    // Weighted pace icon override (keeps exact Lucide strokes in currentColor without mutating React SVG)
    o.push('[data-t3-ul-pace-override] svg { display: none !important; }');
    o.push('[data-t3-ul-pace-override]::before { content: ""; display: inline-block; width: 12px; height: 12px; background-color: currentColor; opacity: 0.85; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; -webkit-mask-position: center; mask-position: center; -webkit-mask-size: contain; mask-size: contain; }');
    o.push(`[data-t3-ul-pace-override="ahead"]::before { -webkit-mask-image: ${PACE_ICON_URIS.ahead}; mask-image: ${PACE_ICON_URIS.ahead}; }`);
    o.push(`[data-t3-ul-pace-override="under"]::before { -webkit-mask-image: ${PACE_ICON_URIS.under}; mask-image: ${PACE_ICON_URIS.under}; }`);
    o.push(`[data-t3-ul-pace-override="on"]::before { -webkit-mask-image: ${PACE_ICON_URIS.on}; mask-image: ${PACE_ICON_URIS.on}; }`);
    o.push('[data-t3-ul-refill="1"] { display: none !important; }');

    // Responsive tiers on provider <section> (px thresholds immune to theme root font-size)
    o.push(`@container t3ul (min-width: 500px) {
  ${CARD} { grid-template-columns: ${d.colMid} minmax(0, 1fr) !important; gap: 2px 10px !important; }
  ${SUM} { flex-direction: column !important; align-items: flex-start !important; gap: 1px !important; }
  ${LBL} { flex: 0 0 auto !important; width: 100% !important; }
  ${PCT} { min-width: 0 !important; text-align: left !important; }
}`);
    o.push(`@container t3ul (min-width: 660px) {
  ${CARD} { grid-template-columns: ${d.colWide} minmax(0, 1fr) !important; gap: 2px 10px !important; }
  ${oneLineSummary.join('\n  ')}
}`);

    // Bars container (default flex-wrap fallback for narrow pools; overridden to fixed N-col grid per provider when wide)
    o.push('[data-t3-ul-bars="1"] { display: flex !important; flex-wrap: wrap !important; gap: 6px !important; align-items: center !important; }');
    o.push('[data-t3-ul-bars="1"] > :not(button) { flex: 0 0 100% !important; grid-column: 1 / -1 !important; }');
    o.push(`${BAR} { flex: 1 1 0 !important; min-width: 44px !important; grid-column: auto !important; grid-row: auto !important; height: ${d.barH}px !important; border-radius: ${d.barRadius}px !important; overflow: hidden !important; }`);
    o.push(`${BAR} > div:first-child { border-radius: inherit !important; }`);
    o.push(`${CARD_5H} ${BAR} { height: ${d.bar5hH}px !important; border-radius: ${d.bar5hRadius}px !important; }`);
    o.push('[data-t3-ul-mobile-row="1"] { flex: 0 0 100% !important; order: 200 !important; grid-column: 1 / -1 !important; grid-row: auto !important; }');

    // Show in-bar labels sooner than stock 42rem; keep each flex-wrapped bar wide enough for name + % + reset chip
    o.push(`@container pool (min-width: 280px) {
  ${BAR} { min-width: 160px !important; }
  ${BAR_ROW} { display: flex !important; }
  ${BAR_IDX} { display: none !important; }
  [data-t3-ul-mobile-row="1"] { display: none !important; }
}`);
    const SOLO = '[data-t3-ul-bars="1"]:not(:has(> [data-t3-ul-bar="1"] ~ [data-t3-ul-bar="1"]))';
    o.push(`${SOLO} > ${BAR_ROW} { display: flex !important; }`);
    o.push(`${SOLO} > ${BAR_IDX} { display: none !important; }`);
    o.push(`${SOLO} > [data-t3-ul-mobile-row="1"] { display: none !important; }`);

    // Foreground text + chips (z-index: 2, cleanly below pace tick z-index: 4)
    o.push(`${BAR_ROW} { z-index: 2 !important; gap: 5px !important; padding-inline: 7px 5px !important; font-size: ${d.barText}px !important; line-height: 1 !important; }`);
    o.push(`${CARD_5H} ${BAR_ROW} { gap: 5px !important; padding-inline: 6px 4px !important; font-size: ${d.bar5hText}px !important; }`);
    o.push(`${BAR_ROW} > span:not([data-t3-ul-chip="1"]):not([class*="ms-auto"]) { text-shadow: 0 1px 2.5px rgba(0, 0, 0, 0.85) !important; }`);
    o.push(`${CHIP} { margin-inline-start: auto !important; margin-inline-end: 0 !important; max-width: none !important; font-size: ${d.chip}px !important; line-height: ${d.chipLh}px !important; padding: ${d.chipPad} !important; gap: 3px !important; border-radius: 4px !important; background: color-mix(in oklch, var(--background) 82%, transparent) !important; flex-shrink: 1 !important; }`);
    o.push(`${CHIP} svg { width: 10px !important; height: 10px !important; }`);
    o.push(`${CARD_5H} ${CHIP} { font-size: ${d.chip5h}px !important; line-height: ${d.chip5hLh}px !important; padding: ${d.chip5hPad} !important; border-radius: 3.5px !important; }`);
    o.push(`${CARD_5H} ${CHIP} svg { width: 9px !important; height: 9px !important; }`);

    // Pace tick ALWAYS ON TOP of chips & text with crisp dark halo (both legacy single-span and Nightly 6761 notch wrapper)
    o.push(`${TICK}, ${TICK_NOTCH} { z-index: 4 !important; width: 2px !important; inset-block: 2px !important; top: 2px !important; bottom: 2px !important; background-color: var(--foreground) !important; border-radius: 9999px !important; opacity: 0.95 !important; box-shadow: 0 0 0 1px rgba(8, 12, 18, 0.52), 0 0 4px rgba(0, 0, 0, 0.72) !important; pointer-events: none !important; }`);
    o.push(`${CARD_5H} :is(${TICK}, ${TICK_NOTCH}) { width: 1.5px !important; inset-block: 1.5px !important; top: 1.5px !important; bottom: 1.5px !important; opacity: 0.9 !important; }`);
    o.push(`${TICK_NOTCH} > span { display: none !important; }`);

    // Organic morphing liquid fill strictly inside filled bar + inward glow (zero bleed into striped empty track)
    o.push(`${FILL} { border-radius: inherit !important; }`);
    o.push(`${FILL}[data-t3-ul-zero="1"] { display: none !important; }`);
    o.push(`${CARD_5H} ${FILL} { filter: saturate(0.92) brightness(0.94) !important; }`);

    const BRANDED = ':is([data-t3-ul-provider="codex"], [data-t3-ul-provider="claude"], [data-t3-ul-provider="antigravity"])';
    o.push(`${BRANDED} ${FILL} { background-color: var(--t3ul-fill-backing) !important; }`);
    o.push(`${BRANDED} ${FILL_BG} {
  opacity: 1 !important;
  background-color: transparent !important;
  background-image:
    radial-gradient(ellipse 68% 175% at 20% 35%, var(--t3ul-b2) 0%, transparent 64%),
    radial-gradient(ellipse 72% 170% at 80% 65%, var(--t3ul-b1) 0%, transparent 66%),
    radial-gradient(ellipse 65% 165% at 50% 20%, var(--t3ul-b3) 0%, transparent 68%),
    radial-gradient(ellipse 70% 175% at 35% 80%, var(--t3ul-b4) 0%, transparent 66%),
    linear-gradient(var(--t3ul-base), var(--t3ul-base)) !important;
  background-size: 215% 215%, 205% 205%, 225% 225%, 195% 195%, 100% 100% !important;
  box-shadow: inset 0 0 8px 0 var(--t3ul-glow-soft), inset 0 1px 0 rgba(255, 255, 255, 0.14) !important;
}`);

    // Fallback subtle organic highlight for any future/other provider (keeps its native stock color)
    o.push(`[data-t3-ul-provider]:not(${BRANDED}) ${FILL_BG} {
  background-image:
    radial-gradient(ellipse 68% 175% at 20% 35%, rgba(255, 255, 255, 0.22) 0%, transparent 64%),
    radial-gradient(ellipse 72% 170% at 80% 65%, rgba(255, 255, 255, 0.14) 0%, transparent 66%),
    radial-gradient(ellipse 65% 165% at 50% 20%, rgba(0, 0, 0, 0.16) 0%, transparent 68%),
    radial-gradient(ellipse 70% 175% at 35% 80%, rgba(255, 255, 255, 0.16) 0%, transparent 66%),
    linear-gradient(transparent, transparent) !important;
  background-size: 215% 215%, 205% 205%, 225% 225%, 195% 195%, 100% 100% !important;
  box-shadow: inset 0 0 8px 0 var(--t3ul-glow-soft), inset 0 1px 0 rgba(255, 255, 255, 0.14) !important;
}`);

    if (motionOn) {
      MORPH_SEEDS.forEach((s, idx) => {
        o.push(`${BAR}[data-t3-ul-seed="${idx}"] ${FILL_BG} { animation: ${s.anim} ${s.dur} ease-in-out ${s.delay} infinite, t3ulInnerPulse ${s.gdur} ease-in-out ${s.gdelay} infinite !important; }`);
      });
      o.push(`@media (prefers-reduced-motion: reduce) { ${FILL_BG} { animation: none !important; } }`);
    } else {
      o.push(`${FILL_BG} { animation: none !important; }`);
    }

    return o;
  }

  function generateLayoutCss(cfg, usedCardOrders, live) {
    const out = [];
    const isStock = cfg.density === 'stock';
    const liveByKey = new Map(((live && live.providers) || []).map((p) => [p.key, p]));

    out.push('[data-t3-ul-root="1"] { display: flex !important; flex-direction: column !important; }');
    // Hide auto-deduplicated duplicate mirror bars (e.g. same Antigravity account polled from 2 linked Macs)
    out.push('[data-t3-ul-deduped="1"] { display: none !important; }');
    // Current-chat spotlight highlight (smooth focus-dim + crisp rim settling into subtle rim, zero label / zero shine)
    out.push('[data-t3-ul-bar="1"] { transition: opacity 420ms ease, transform 420ms cubic-bezier(0.2, 0.85, 0.3, 1), box-shadow 420ms ease !important; }');
    out.push('[data-t3-ul-root="1"][data-t3-ul-spotlight="focus"] [data-t3-ul-bar="1"]:not([data-t3-ul-active-chat="1"]) { opacity: 0.36 !important; }');
    out.push('[data-t3-ul-root="1"][data-t3-ul-spotlight="focus"] [data-t3-ul-bar="1"][data-t3-ul-active-chat="1"] { opacity: 1 !important; box-shadow: 0 0 0 1.75px rgba(255, 255, 255, 0.88), 0 4px 18px rgba(0, 0, 0, 0.38) !important; transform: scale(1.008) !important; z-index: 5 !important; }');
    out.push('[data-t3-ul-root="1"][data-t3-ul-spotlight="settled"] [data-t3-ul-bar="1"][data-t3-ul-active-chat="1"] { box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.38) !important; }');
    // Hide the yellow usage-access warning banner and keep any other non-provider notices below providers
    out.push('[data-t3-ul-root="1"] > [data-slot="alert"][data-variant="warning"] { display: none !important; }');
    out.push('[data-t3-ul-root="1"] > :not([data-t3-ul-provider]) { order: 200 !important; }');
    out.push('[data-t3-ul-provider] { display: flex !important; flex-direction: column !important; }');
    out.push('[data-t3-ul-sec-head="1"] { order: -10 !important; }');

    if (!isStock) {
      out.push(...v1VisualCss(cfg.density === 'ultra' ? DENSITY.ultra : DENSITY.compact, cfg.motion !== false));
      for (const ord of usedCardOrders) {
        out.push(`[data-t3-ul-card="1"][data-t3-ul-order="${ord}"] { order: ${ord} !important; }`);
      }
    } else {
      // Stock: keep T3's own cards/heights; fix weighted % & pace display + flex bars for reordering
      out.push('[data-t3-ul-card="1"] { --t3ul-pct-fs: 1.875rem; }');
      out.push('[data-t3-ul-card="1"] [data-t3-ul-pct="1"][data-t3-ul-weighted-pct] { font-size: 0 !important; }');
      out.push('[data-t3-ul-pct="1"][data-t3-ul-weighted-pct]::before { content: attr(data-t3-ul-weighted-pct); font-size: var(--t3ul-pct-fs); line-height: 1.12; font-variant-numeric: tabular-nums; }');
      out.push('[data-t3-ul-pace-override] svg { display: none !important; }');
      out.push('[data-t3-ul-pace-override]::before { content: ""; display: inline-block; width: 14px; height: 14px; background-color: currentColor; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; -webkit-mask-position: center; mask-position: center; -webkit-mask-size: contain; mask-size: contain; }');
      out.push(`[data-t3-ul-pace-override="ahead"]::before { -webkit-mask-image: ${PACE_ICON_URIS.ahead}; mask-image: ${PACE_ICON_URIS.ahead}; }`);
      out.push(`[data-t3-ul-pace-override="under"]::before { -webkit-mask-image: ${PACE_ICON_URIS.under}; mask-image: ${PACE_ICON_URIS.under}; }`);
      out.push(`[data-t3-ul-pace-override="on"]::before { -webkit-mask-image: ${PACE_ICON_URIS.on}; mask-image: ${PACE_ICON_URIS.on}; }`);
      out.push('[data-t3-ul-bars="1"] { display: flex !important; flex-wrap: wrap !important; gap: 4px !important; }');
      out.push('[data-t3-ul-bar="1"] { flex: 1 1 0 !important; min-width: 110px !important; grid-column: auto !important; grid-row: auto !important; }');
      out.push('[data-t3-ul-mobile-row="1"] { flex: 0 0 100% !important; order: 200 !important; }');
    }

    let visOrd = 1;
    let hidOrd = 101;
    for (const p of cfg.providers || []) {
      const pSel = `[data-t3-ul-provider="${escapeAttr(p.key)}"]`;
      const liveProv = liveByKey.get(p.key);
      const liveAccByKey = new Map(((liveProv && liveProv.accounts) || []).map((a) => [a.key, a]));
      if (p.hidden) {
        out.push(`${pSel} { order: ${hidOrd} !important; opacity: 0.4 !important; filter: grayscale(0.92) !important; transition: opacity 150ms ease !important; }`);
        out.push(`${pSel}:hover { opacity: 0.78 !important; }`);
        hidOrd += 1;
      } else {
        out.push(`${pSel} { order: ${visOrd} !important; }`);
        visOrd += 1;
      }

      const visAccs = (p.accounts || []).filter((a) => !a.hidden);
      const hidAccs = (p.accounts || []).filter((a) => a.hidden);
      const colCount = Math.max(1, visAccs.length);

      // Fixed N-column grid at normal/wide pool widths (proportional tracks when subs are different tiers!)
      if (!isStock) {
        const weights = visAccs.map((a) => resolveAccountWeight(a, liveAccByKey.get(a.key)));
        const hasMixedWeights = weights.length > 1 && weights.some((w) => w !== weights[0]);
        const trackTpl = hasMixedWeights
          ? weights.map((w) => `minmax(156px, ${w}fr)`).join(' ')
          : `repeat(${colCount}, minmax(0, 1fr))`;
        const minGridPx = colCount === 1 ? 0 : colCount === 2 ? 320 : colCount * 162;
        const gridBody = [
          `  ${pSel} [data-t3-ul-bars="1"] { display: grid !important; grid-template-columns: ${trackTpl} !important; gap: 6px !important; }`,
          `  ${pSel} [data-t3-ul-bar="1"] { min-width: 0 !important; }`
        ];
        visAccs.forEach((a, idx) => {
          const aSel = `${pSel} [data-t3-ul-bar="1"][data-t3-ul-account="${escapeAttr(a.key)}"]`;
          gridBody.push(`  ${aSel} { grid-column: ${idx + 1} !important; grid-row: 1 !important; }`);
        });
        hidAccs.forEach((a, hIdx) => {
          const aSel = `${pSel} [data-t3-ul-bar="1"][data-t3-ul-account="${escapeAttr(a.key)}"]`;
          gridBody.push(`  ${aSel} { grid-column: 1 / -1 !important; grid-row: ${2 + hIdx} !important; }`);
        });
        if (minGridPx === 0) {
          out.push(gridBody.map((l) => l.trim()).join('\n'));
        } else {
          out.push(`@container pool (min-width: ${minGridPx}px) {\n${gridBody.join('\n')}\n}`);
        }
      }

      // Base flex ordering (used in Stock and narrow flex-wrap fallback) + hidden account styling
      let aVis = 1;
      let aHid = 101;
      for (const a of p.accounts || []) {
        const aSel = `${pSel} [data-t3-ul-bar="1"][data-t3-ul-account="${escapeAttr(a.key)}"]`;
        if (a.hidden) {
          out.push(`${aSel} { order: ${aHid} !important; flex: 1 0 100% !important; height: 18px !important;${p.hidden ? '' : ' opacity: 0.4 !important; filter: grayscale(0.92) !important;'} }`);
          if (!p.hidden) {
            out.push(`${aSel}:hover { opacity: 0.78 !important; }`);
          }
          aHid += 1;
        } else {
          out.push(`${aSel} { order: ${aVis} !important; }`);
          aVis += 1;
        }
      }
    }

    if (cfg.fiveHour === 'hide') {
      out.push('[data-t3-ul-card="1"][data-t3-ul-window="5h"] { display: none !important; }');
    } else if (cfg.fiveHour === 'dim') {
      if (isStock) {
        out.push('[data-t3-ul-card="1"][data-t3-ul-window="5h"] { order: 80 !important; opacity: 0.42 !important; filter: grayscale(0.9) !important; transition: opacity 150ms ease !important; }');
        out.push('[data-t3-ul-card="1"][data-t3-ul-window="5h"]:hover { opacity: 0.8 !important; }');
      } else {
        // Keep each 5-hour row paired under its own Weekly row, and dim its contents so the unified card background stays seamless
        out.push('[data-t3-ul-card="1"][data-t3-ul-window="5h"] > * { opacity: 0.42 !important; filter: grayscale(0.88) !important; transition: opacity 150ms ease !important; }');
        out.push('[data-t3-ul-card="1"][data-t3-ul-window="5h"]:hover > * { opacity: 0.82 !important; }');
      }
      for (const p of cfg.providers || []) {
        if (p.hidden) {
          const target = isStock
            ? `[data-t3-ul-provider="${escapeAttr(p.key)}"] [data-t3-ul-card="1"][data-t3-ul-window="5h"]`
            : `[data-t3-ul-provider="${escapeAttr(p.key)}"] [data-t3-ul-card="1"][data-t3-ul-window="5h"] > *`;
          out.push(`${target} { opacity: 1 !important; filter: none !important; }`);
        }
      }
    }

    return out.join('\n');
  }

  function applyLayoutStyle(cfg, usedCardOrders, live) {
    let styleEl = document.getElementById(STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      document.head.appendChild(styleEl);
    }
    const nextCss = generateLayoutCss(cfg, usedCardOrders, live);
    if (styleEl.textContent !== nextCss) {
      styleEl.textContent = nextCss;
    }
  }

  function clearLayoutStyle() {
    const styleEl = document.getElementById(STYLE_ID);
    if (styleEl) styleEl.remove();
  }

  function ensureUiStyles() {
    if (document.getElementById(UI_STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = UI_STYLE_ID;
    s.textContent = `
      [${BTN_ATTR}] {
        -webkit-app-region: no-drag;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 28px;
        padding: 0 9px;
        border-radius: 7px;
        border: 1px solid color-mix(in oklch, var(--border) 70%, transparent);
        background: color-mix(in oklch, var(--muted) 55%, transparent);
        color: var(--foreground);
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
        transition: background-color 120ms ease, border-color 120ms ease;
      }
      [${BTN_ATTR}]:focus-visible {
        outline: 2px solid var(--ring, var(--accent));
        outline-offset: 1px;
      }
      @container usage-header (max-width: 40rem) {
        [${BTN_ATTR}] { width: 28px; padding: 0; justify-content: center; }
        [${BTN_ATTR}] > span { display: none; }
      }
      [${BTN_ATTR}]:hover,
      [${BTN_ATTR}][aria-expanded="true"] {
        background: color-mix(in oklch, var(--foreground) 10%, transparent);
        border-color: var(--border);
      }
      #${POPOVER_ID} {
        -webkit-app-region: no-drag;
        position: fixed;
        z-index: 9999;
        width: 344px;
        max-width: calc(100vw - 16px);
        max-height: calc(100vh - 72px);
        background: color-mix(in oklch, var(--app-theme-surface-raised, var(--popover)) 92%, var(--background));
        color: var(--foreground);
        border: 1px solid color-mix(in oklch, var(--border) 78%, transparent);
        border-radius: 12px;
        box-shadow: 0 18px 42px rgba(0, 0, 0, 0.48), 0 0 0 1px rgba(255, 255, 255, 0.04);
        font-family: inherit;
        font-size: 12.5px;
        user-select: none;
        overflow: hidden;
        display: flex;
        flex-direction: column;
      }
      #${POPOVER_ID} .t3ul-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 12px 9px;
        border-bottom: 1px solid color-mix(in oklch, var(--border) 55%, transparent);
      }
      #${POPOVER_ID} .t3ul-title {
        font-size: 13px;
        font-weight: 600;
        letter-spacing: -0.01em;
      }
      #${POPOVER_ID} .t3ul-close {
        width: 24px;
        height: 24px;
        border: none;
        background: transparent;
        color: var(--muted-foreground);
        border-radius: 6px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      #${POPOVER_ID} .t3ul-close:hover {
        background: color-mix(in oklch, var(--foreground) 8%, transparent);
        color: var(--foreground);
      }
      #${POPOVER_ID} .t3ul-controls {
        padding: 9px 12px;
        display: flex;
        flex-direction: column;
        gap: 7px;
        border-bottom: 1px solid color-mix(in oklch, var(--border) 55%, transparent);
      }
      #${POPOVER_ID} .t3ul-ctrl-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      #${POPOVER_ID} .t3ul-ctrl-label {
        font-size: 11.5px;
        color: var(--muted-foreground);
        font-weight: 500;
      }
      #${POPOVER_ID} .t3ul-seg {
        display: inline-flex;
        background: color-mix(in oklch, var(--background) 70%, black 15%);
        border: 1px solid color-mix(in oklch, var(--border) 55%, transparent);
        border-radius: 7px;
        padding: 2px;
        gap: 2px;
      }
      #${POPOVER_ID} .t3ul-seg button {
        border: none;
        background: transparent;
        color: var(--muted-foreground);
        font-size: 11px;
        font-weight: 500;
        padding: 3px 9px;
        border-radius: 5px;
        cursor: pointer;
      }
      #${POPOVER_ID} .t3ul-seg button:hover {
        color: var(--foreground);
      }
      #${POPOVER_ID} .t3ul-seg button.active {
        background: color-mix(in oklch, var(--accent) 42%, var(--background));
        color: var(--foreground);
      }
      #${POPOVER_ID} .t3ul-scroll {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        padding: 9px 10px 11px;
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      #${POPOVER_ID} .t3ul-group-label {
        font-size: 10.5px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--muted-foreground);
        padding: 2px 4px 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      #${POPOVER_ID} .t3ul-group-hint {
        font-weight: 400;
        text-transform: none;
        letter-spacing: 0;
        opacity: 0.8;
      }
      #${POPOVER_ID} .t3ul-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      #${POPOVER_ID} .t3ul-card {
        background: color-mix(in oklch, var(--background) 55%, var(--popover));
        border: 1px solid color-mix(in oklch, var(--border) 58%, transparent);
        border-radius: 9px;
        overflow: hidden;
        transition: border-color 110ms ease, opacity 120ms ease, box-shadow 110ms ease;
      }
      #${POPOVER_ID} .t3ul-card.hidden-item {
        opacity: 0.52;
        filter: saturate(0.2);
      }
      #${POPOVER_ID} .t3ul-card.hidden-item:hover {
        opacity: 0.82;
      }
      #${POPOVER_ID} .t3ul-card.dragging {
        border-color: var(--accent);
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.42);
        opacity: 0.96;
      }
      #${POPOVER_ID} .t3ul-prow {
        display: flex;
        align-items: center;
        gap: 7px;
        padding: 7px 8px 7px 6px;
        cursor: grab;
        touch-action: none;
      }
      #${POPOVER_ID} .t3ul-prow:active,
      #${POPOVER_ID} .t3ul-arow:active {
        cursor: grabbing;
      }
      #${POPOVER_ID} .t3ul-grip {
        width: 22px;
        height: 22px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--accent);
        background: color-mix(in oklch, var(--accent) 14%, transparent);
        border-radius: 5px;
        flex-shrink: 0;
        opacity: 0.88;
      }
      #${POPOVER_ID} .t3ul-prow:hover .t3ul-grip,
      #${POPOVER_ID} .t3ul-arow:hover .t3ul-grip {
        opacity: 1;
        background: color-mix(in oklch, var(--accent) 24%, transparent);
      }
      #${POPOVER_ID} .t3ul-logo {
        width: 17px;
        height: 17px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      #${POPOVER_ID} .t3ul-logo svg {
        width: 15px;
        height: 15px;
      }
      #${POPOVER_ID} .t3ul-name {
        font-size: 12.5px;
        font-weight: 500;
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      #${POPOVER_ID} .t3ul-eye {
        width: 24px;
        height: 22px;
        border: none;
        background: transparent;
        color: var(--muted-foreground);
        border-radius: 5px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
      }
      #${POPOVER_ID} .t3ul-eye:hover {
        background: color-mix(in oklch, var(--foreground) 10%, transparent);
        color: var(--foreground);
      }
      #${POPOVER_ID} .t3ul-accs {
        border-top: 1px solid color-mix(in oklch, var(--border) 35%, transparent);
        background: color-mix(in oklch, var(--background) 78%, transparent);
        padding: 4px 6px 5px 24px;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      #${POPOVER_ID} .t3ul-arow {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 3px 5px;
        border-radius: 6px;
        border: 1px solid transparent;
        cursor: grab;
        touch-action: none;
      }
      #${POPOVER_ID} .t3ul-arow:hover {
        background: color-mix(in oklch, var(--foreground) 6%, transparent);
      }
      #${POPOVER_ID} .t3ul-arow.hidden-item {
        opacity: 0.48;
      }
      #${POPOVER_ID} .t3ul-arow.hidden-item .t3ul-aname {
        color: var(--muted-foreground);
        text-decoration: line-through;
      }
      #${POPOVER_ID} .t3ul-arow.dragging {
        border-color: var(--accent);
        background: color-mix(in oklch, var(--accent) 18%, var(--background));
      }
      #${POPOVER_ID} .t3ul-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        flex-shrink: 0;
      }
      #${POPOVER_ID} .t3ul-aname {
        font-size: 11.5px;
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      #${POPOVER_ID} .t3ul-tier {
        border: 1px solid color-mix(in oklch, var(--border) 62%, transparent);
        background: color-mix(in oklch, var(--muted) 45%, transparent);
        color: var(--muted-foreground);
        font-size: 10px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        padding: 2px 6px;
        border-radius: 5px;
        cursor: pointer;
        flex-shrink: 0;
        line-height: 1.2;
      }
      #${POPOVER_ID} .t3ul-tier:hover {
        color: var(--foreground);
        border-color: var(--border);
      }
      #${POPOVER_ID} .t3ul-tier.custom {
        color: var(--foreground);
        border-color: color-mix(in oklch, var(--accent) 55%, transparent);
        background: color-mix(in oklch, var(--accent) 20%, var(--background));
      }
      #${POPOVER_ID} .t3ul-div {
        height: 1px;
        background: color-mix(in oklch, var(--border) 50%, transparent);
        margin: 2px 2px;
      }
      #${POPOVER_ID} .t3ul-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 9px 12px 10px;
        border-top: 1px solid color-mix(in oklch, var(--border) 55%, transparent);
        background: color-mix(in oklch, var(--background) 80%, black 12%);
      }
      #${POPOVER_ID} .t3ul-btn-ghost {
        border: 1px solid color-mix(in oklch, var(--border) 65%, transparent);
        background: transparent;
        color: var(--muted-foreground);
        font-size: 11.5px;
        font-weight: 500;
        padding: 5px 10px;
        border-radius: 7px;
        cursor: pointer;
      }
      #${POPOVER_ID} .t3ul-btn-ghost:hover {
        background: color-mix(in oklch, var(--foreground) 8%, transparent);
        color: var(--foreground);
      }
      #${POPOVER_ID} .t3ul-foot-right {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      #${POPOVER_ID} .t3ul-status {
        font-size: 11px;
        color: #5ec492;
        opacity: 0;
        transition: opacity 150ms ease;
      }
      #${POPOVER_ID} .t3ul-status.show {
        opacity: 1;
      }
      #${POPOVER_ID} .t3ul-btn-primary {
        border: none;
        background: var(--accent);
        color: var(--accent-foreground, #101822);
        font-size: 12px;
        font-weight: 600;
        padding: 6px 14px;
        border-radius: 7px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      #${POPOVER_ID} .t3ul-btn-primary:hover {
        filter: brightness(1.08);
      }
      #${POPOVER_ID} .t3ul-dirty {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
        display: none;
      }
      #${POPOVER_ID} .t3ul-dirty.show {
        display: inline-block;
      }
    `;
    document.head.appendChild(s);
  }

  // Popover state
  let popoverOpen = false;
  let draftConfig = null;
  let liveMetaByKey = new Map();
  let anchorBtn = null;
  let dirty = false;

  function closePopover() {
    popoverOpen = false;
    draftConfig = null;
    dirty = false;
    const pop = document.getElementById(POPOVER_ID);
    if (pop) pop.remove();
    document.querySelectorAll(`[${BTN_ATTR}]`).forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }

  function positionPopover(pop, btn) {
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(344, vw - 16);
    let left = rect.right - width;
    if (left + width > vw - 8) left = vw - width - 8;
    if (left < 8) left = 8;
    const top = Math.max(8, Math.min(vh - 200, rect.bottom + 8));
    pop.style.width = `${Math.round(width)}px`;
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
    pop.style.maxHeight = `${Math.max(160, Math.round(vh - top - 8))}px`;
  }

  function openPopover(btn) {
    const live = discoverLiveUsage();
    if (!live) return;

    ensureUiStyles();
    anchorBtn = btn;
    liveMetaByKey = new Map(live.providers.map((p) => [p.key, p]));
    draftConfig = mergeConfigWithLive(loadSavedConfig(), live.providers);
    dirty = false;
    popoverOpen = true;

    let pop = document.getElementById(POPOVER_ID);
    if (!pop) {
      pop = document.createElement('div');
      pop.id = POPOVER_ID;
      document.body.appendChild(pop);
    }

    document.querySelectorAll(`[${BTN_ATTR}]`).forEach((b) => b.setAttribute('aria-expanded', b === btn ? 'true' : 'false'));
    renderPopover(pop);
    positionPopover(pop, btn);
  }

  function normalizeDraft() {
    if (!draftConfig) return;
    draftConfig.providers = [
      ...draftConfig.providers.filter((p) => !p.hidden),
      ...draftConfig.providers.filter((p) => p.hidden)
    ];
    for (const p of draftConfig.providers) {
      p.accounts = [...p.accounts.filter((a) => !a.hidden), ...p.accounts.filter((a) => a.hidden)];
    }
  }

  function renderPopover(pop) {
    if (!draftConfig) return;
    normalizeDraft();

    pop.innerHTML = '';

    // Header
    const head = document.createElement('div');
    head.className = 't3ul-head';
    head.innerHTML = `<span class="t3ul-title">Usage Layout</span><button type="button" class="t3ul-close" aria-label="Close">✕</button>`;
    head.querySelector('.t3ul-close').addEventListener('click', closePopover);
    pop.appendChild(head);

    // Controls
    const ctrls = document.createElement('div');
    ctrls.className = 't3ul-controls';

    const makeSegRow = (label, options, current, onPick) => {
      const row = document.createElement('div');
      row.className = 't3ul-ctrl-row';
      const lbl = document.createElement('span');
      lbl.className = 't3ul-ctrl-label';
      lbl.textContent = label;
      const seg = document.createElement('div');
      seg.className = 't3ul-seg';
      for (const [val, text] of options) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        if (val === current) b.classList.add('active');
        b.addEventListener('click', () => {
          if (current === val) return;
          onPick(val);
          dirty = true;
          renderPopover(pop);
        });
        seg.appendChild(b);
      }
      row.append(lbl, seg);
      return row;
    };

    ctrls.appendChild(makeSegRow('Bar size', [['stock', 'Stock'], ['compact', 'Compact'], ['ultra', 'Ultra']], draftConfig.density, (v) => { draftConfig.density = v; }));
    ctrls.appendChild(makeSegRow('5-hour bars', [['show', 'Show'], ['dim', 'Dim'], ['hide', 'Hide']], draftConfig.fiveHour, (v) => { draftConfig.fiveHour = v; }));
    ctrls.appendChild(makeSegRow('Bar motion', [[true, 'On'], [false, 'Off']], draftConfig.motion !== false, (v) => { draftConfig.motion = v; }));
    pop.appendChild(ctrls);

    // List
    const scroll = document.createElement('div');
    scroll.className = 't3ul-scroll';

    const visProviders = draftConfig.providers.filter((p) => !p.hidden);
    const hidProviders = draftConfig.providers.filter((p) => p.hidden);

    if (visProviders.length > 0) {
      const gl = document.createElement('div');
      gl.className = 't3ul-group-label';
      gl.innerHTML = '<span>Order</span><span class="t3ul-group-hint">Drag ⋮⋮ to reorder</span>';
      scroll.appendChild(gl);
      const list = document.createElement('div');
      list.className = 't3ul-list';
      visProviders.forEach((p) => list.appendChild(buildProviderRow(pop, p)));
      scroll.appendChild(list);
    }

    if (hidProviders.length > 0) {
      if (visProviders.length > 0) {
        const div = document.createElement('div');
        div.className = 't3ul-div';
        scroll.appendChild(div);
      }
      const gl = document.createElement('div');
      gl.className = 't3ul-group-label';
      gl.innerHTML = '<span>Hidden</span><span class="t3ul-group-hint">Grayed at bottom</span>';
      scroll.appendChild(gl);
      const list = document.createElement('div');
      list.className = 't3ul-list';
      hidProviders.forEach((p) => list.appendChild(buildProviderRow(pop, p)));
      scroll.appendChild(list);
    }
    pop.appendChild(scroll);

    // Footer
    const foot = document.createElement('div');
    foot.className = 't3ul-foot';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 't3ul-btn-ghost';
    resetBtn.textContent = 'Reset';
    resetBtn.addEventListener('click', () => {
      const live = discoverLiveUsage();
      if (!live) return;
      draftConfig = mergeConfigWithLive(DEFAULT_CONFIG, live.providers);
      dirty = true;
      renderPopover(pop);
    });

    const right = document.createElement('div');
    right.className = 't3ul-foot-right';
    const status = document.createElement('span');
    status.className = 't3ul-status';
    status.textContent = 'Saved ✓';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 't3ul-btn-primary';
    saveBtn.innerHTML = `<span class="t3ul-dirty${dirty ? ' show' : ''}"></span><span>Save</span>`;
    saveBtn.addEventListener('click', () => {
      normalizeDraft();
      saveConfig(draftConfig);
      const live = discoverLiveUsage();
      if (live) {
        const usedOrders = stampDom(live, draftConfig);
        applyLayoutStyle(draftConfig, usedOrders, live);
      }
      dirty = false;
      const dot = saveBtn.querySelector('.t3ul-dirty');
      if (dot) dot.classList.remove('show');
      status.classList.add('show');
      setTimeout(() => {
        status.classList.remove('show');
      }, 1400);
    });

    right.append(status, saveBtn);
    foot.append(resetBtn, right);
    pop.appendChild(foot);
  }

  function buildProviderRow(pop, p) {
    const meta = liveMetaByKey.get(p.key) || { logoSvg: '', color: 'var(--accent)' };
    const card = document.createElement('div');
    card.className = 't3ul-card' + (p.hidden ? ' hidden-item' : '');
    card.dataset.key = p.key;

    const prow = document.createElement('div');
    prow.className = 't3ul-prow';

    const grip = document.createElement('span');
    grip.className = 't3ul-grip';
    grip.innerHTML = GRIP_SVG;

    const logo = document.createElement('span');
    logo.className = 't3ul-logo';
    logo.innerHTML = meta.logoSvg || '';

    const name = document.createElement('span');
    name.className = 't3ul-name';
    name.textContent = p.name;

    const eye = document.createElement('button');
    eye.type = 'button';
    eye.className = 't3ul-eye';
    eye.title = p.hidden ? 'Unhide provider' : 'Move to bottom grayed out';
    eye.innerHTML = p.hidden ? EYE_OFF_SVG : EYE_ON_SVG;
    eye.addEventListener('click', (e) => {
      e.stopPropagation();
      p.hidden = !p.hidden;
      dirty = true;
      renderPopover(pop);
    });

    prow.append(grip, logo, name, eye);
    attachDrag(pop, prow, card, 'provider', p.hidden ? 'hidden' : 'visible', p.key);
    card.appendChild(prow);

    if (p.accounts && p.accounts.length > 1) {
      const liveAccByKey = new Map(((meta && meta.accounts) || []).map((la) => [la.key, la]));
      const accs = document.createElement('div');
      accs.className = 't3ul-accs';
      for (const a of p.accounts) {
        const liveAcc = liveAccByKey.get(a.key);
        const effW = resolveAccountWeight(a, liveAcc);
        const isManual = typeof a.weight === 'number' && a.weight > 0;

        const arow = document.createElement('div');
        arow.className = 't3ul-arow' + (a.hidden ? ' hidden-item' : '');
        arow.dataset.key = a.key;
        arow.dataset.hidden = a.hidden ? '1' : '0';

        const agrip = document.createElement('span');
        agrip.className = 't3ul-grip';
        agrip.innerHTML = GRIP_SVG;

        const dot = document.createElement('span');
        dot.className = 't3ul-dot';
        dot.style.background = a.hidden ? 'var(--muted-foreground)' : meta.color;

        const aname = document.createElement('span');
        aname.className = 't3ul-aname';
        aname.textContent = a.name;

        const tierBtn = document.createElement('button');
        tierBtn.type = 'button';
        tierBtn.className = 't3ul-tier' + (isManual ? ' custom' : '');
        tierBtn.textContent = formatWeightLabel(effW);
        const planInfo = liveAcc && liveAcc.plan ? liveAcc.plan : 'unknown plan';
        tierBtn.title = isManual
          ? `Tier weight: ${formatWeightLabel(effW)} (manual) — click to cycle (Auto / 1× / 5× / 10× / 20×)`
          : `Tier weight: ${formatWeightLabel(effW)} (auto: ${planInfo}) — click to override`;
        tierBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const curIdx = WEIGHT_CYCLE.indexOf(isManual ? a.weight : null);
          const nextW = WEIGHT_CYCLE[(curIdx + 1) % WEIGHT_CYCLE.length];
          a.weight = nextW;
          dirty = true;
          renderPopover(pop);
        });

        const aeye = document.createElement('button');
        aeye.type = 'button';
        aeye.className = 't3ul-eye';
        aeye.title = a.hidden ? 'Unhide account' : 'Dim at bottom of card';
        aeye.innerHTML = a.hidden ? EYE_OFF_SVG : EYE_ON_SVG;
        aeye.addEventListener('click', (e) => {
          e.stopPropagation();
          a.hidden = !a.hidden;
          dirty = true;
          renderPopover(pop);
        });

        arow.append(agrip, dot, aname, tierBtn, aeye);
        attachDrag(pop, arow, arow, 'account', a.hidden ? 'hidden' : 'visible', p.key);
        accs.appendChild(arow);
      }
      card.appendChild(accs);
    }

    return card;
  }

  function attachDrag(pop, triggerEl, itemEl, kind, bucket, providerKey) {
    triggerEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      try { triggerEl.setPointerCapture(e.pointerId); } catch {}
      const parent = itemEl.parentElement;
      if (!parent) return;

      itemEl.classList.add('dragging');
      let moved = false;

      const getSiblings = () => {
        const all = Array.from(parent.children);
        if (kind === 'account') {
          const wantHidden = bucket === 'hidden' ? '1' : '0';
          return all.filter((el) => el.dataset.hidden === wantHidden);
        }
        return all;
      };

      const onMove = (ev) => {
        const siblings = getSiblings();
        const idx = siblings.indexOf(itemEl);
        if (idx < 0) return;
        for (let i = 0; i < siblings.length; i++) {
          const sib = siblings[i];
          if (sib === itemEl) continue;
          const r = sib.getBoundingClientRect();
          const mid = r.top + r.height / 2;
          if (i < idx && ev.clientY < mid) {
            parent.insertBefore(itemEl, sib);
            moved = true;
            break;
          } else if (i > idx && ev.clientY > mid) {
            parent.insertBefore(itemEl, sib.nextSibling);
            moved = true;
            break;
          }
        }
      };

      const onUp = (ev) => {
        try { triggerEl.releasePointerCapture(ev.pointerId); } catch {}
        triggerEl.removeEventListener('pointermove', onMove);
        triggerEl.removeEventListener('pointerup', onUp);
        triggerEl.removeEventListener('pointercancel', onUp);
        itemEl.classList.remove('dragging');
        if (!moved || !draftConfig) return;

        if (kind === 'provider') {
          const domKeys = Array.from(parent.children).map((el) => el.dataset.key);
          const byKey = new Map(draftConfig.providers.map((p) => [p.key, p]));
          const other = draftConfig.providers.filter((p) => (bucket === 'hidden' ? !p.hidden : p.hidden));
          const reordered = domKeys.map((k) => byKey.get(k)).filter(Boolean);
          draftConfig.providers = bucket === 'hidden' ? [...other, ...reordered] : [...reordered, ...other];
        } else {
          const prov = draftConfig.providers.find((p) => p.key === providerKey);
          if (prov) {
            const domKeys = Array.from(parent.children).map((el) => el.dataset.key);
            const byKey = new Map(prov.accounts.map((a) => [a.key, a]));
            prov.accounts = domKeys.map((k) => byKey.get(k)).filter(Boolean);
          }
        }
        dirty = true;
        renderPopover(pop);
      };

      triggerEl.addEventListener('pointermove', onMove);
      triggerEl.addEventListener('pointerup', onUp);
      triggerEl.addEventListener('pointercancel', onUp);
    });
  }

  function ensureHeaderButtons(header) {
    ensureUiStyles();
    const refreshBtns = Array.from(header.querySelectorAll('button[aria-label*="Refresh" i]'));
    const targets = refreshBtns.map((b) => b.parentElement).filter(Boolean);

    if (targets.length === 0) {
      const fallback = header.firstElementChild;
      if (fallback) targets.push(fallback);
    }

    for (const container of targets) {
      if (container.querySelector(`[${BTN_ATTR}]`)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute(BTN_ATTR, '1');
      btn.setAttribute('aria-expanded', popoverOpen ? 'true' : 'false');
      btn.title = 'Customize Usage Limits layout';
      btn.setAttribute('aria-label', 'Usage layout');
      btn.innerHTML = `${SLIDERS_SVG}<span>Layout</span>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (popoverOpen && anchorBtn === btn) {
          closePopover();
        } else {
          openPopover(btn);
        }
      });
      container.appendChild(btn);
    }
  }

  function removeHeaderButtons() {
    document.querySelectorAll(`[${BTN_ATTR}]`).forEach((b) => b.remove());
  }

  // T3 restores keyboard focus to the whole timeline on return from Usage.
  // Clear only that restoration ring, leaving focus and normal keyboard navigation intact.
  function clearReturnRing() {
    const el = document.activeElement;
    if (el?.matches('[data-workspace-area="conversation"], [data-workspace-area="conversation"] .messages-timeline-scroll')) {
      el.removeAttribute('data-workspace-keyboard-focus');
    }
  }

  function sync() {
    const store = readSidebarStoreFromFiber();
    const live = discoverLiveUsage();
    if (!live) {
      if (wasUsageOpen) {
        wasUsageOpen = false;
        clearReturnRing();
        requestAnimationFrame(clearReturnRing);
        spotlightPhase = 'idle';
        clearTimeout(spotlightTimer);
        spotlightTimer = null;
      }
      captureActiveChatSub(store);
      syncQuotaWatch(store);
      removeHeaderButtons();
      clearLayoutStyle();
      if (popoverOpen) closePopover();
      return;
    }

    if (!wasUsageOpen) {
      wasUsageOpen = true;
      spotlightPhase = 'focus';
      clearTimeout(spotlightTimer);
      spotlightTimer = setTimeout(() => {
        spotlightPhase = 'settled';
        scheduleSync();
      }, 800);
    }

    syncQuotaWatch(store);
    const merged = mergeConfigWithLive(loadSavedConfig(), live.providers);
    const usedOrders = stampDom(live, merged);
    ensureHeaderButtons(live.header);
    applyLayoutStyle(merged, usedOrders, live);
  }

  let rafPending = false;
  function scheduleSync() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      sync();
    });
  }

  document.addEventListener('pointerdown', (e) => {
    if (!popoverOpen) return;
    const pop = document.getElementById(POPOVER_ID);
    if (pop && pop.contains(e.target)) return;
    if (e.target.closest && e.target.closest(`[${BTN_ATTR}]`)) return;
    closePopover();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (!popoverOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closePopover();
    }
  });

  window.addEventListener('resize', () => {
    if (!popoverOpen || !anchorBtn) return;
    const pop = document.getElementById(POPOVER_ID);
    if (pop) positionPopover(pop, anchorBtn);
  });

  function start() {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', start, { once: true });
      return;
    }
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.target && (r.target.id === POPOVER_ID || (r.target.closest && r.target.closest(`#${POPOVER_ID}`)))) {
          continue;
        }
        scheduleSync();
        break;
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    // Quiet background poll for active-chat tracking & live quota warnings while Usage is closed
    setInterval(() => {
      if (!findUsageHeader()) {
        const store = readSidebarStoreFromFiber();
        captureActiveChatSub(store);
        syncQuotaWatch(store);
      }
    }, 3500);
    scheduleSync();
  }

  start();
})();
