(() => {
  'use strict';

  if (window.__t3ModelPickerHoverInstalled) return;
  window.__t3ModelPickerHoverInstalled = true;

  // =========================================================================
  // 1. Hover-to-open Model Picker (0.2s delay)
  // =========================================================================
  const HOVER_DELAY_MS = 200;
  const TRIGGER_SELECTOR = 'button[data-chat-provider-model-picker="true"]';
  const BLOCKING_POPUP_SELECTOR =
    '[data-model-picker-content], [data-slot="dialog-popup"], [data-slot="popover-popup"], [role="menu"]';

  let hoveredBtn = null;
  let hoverTimer = null;

  function clearHoverTimer() {
    if (hoverTimer !== null) {
      window.clearTimeout(hoverTimer);
      hoverTimer = null;
    }
  }

  function resetHover() {
    clearHoverTimer();
    hoveredBtn = null;
  }

  function isTriggerOpen(btn) {
    if (!btn) return false;
    return (
      btn.getAttribute('aria-expanded') === 'true' ||
      btn.hasAttribute('data-popup-open') ||
      btn.getAttribute('data-state') === 'open'
    );
  }

  function hasVisibleBlockingPopup() {
    const nodes = document.querySelectorAll(BLOCKING_POPUP_SELECTOR);
    for (const el of nodes) {
      if (el.hasAttribute('hidden') || el.hasAttribute('data-closed')) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return true;
    }
    return false;
  }

  function canAutoOpen(btn) {
    if (!btn || !btn.isConnected) return false;
    if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') return false;
    if (!document.hasFocus()) return false;
    if (isTriggerOpen(btn)) return false;
    if (hasVisibleBlockingPopup()) return false;
    try {
      if (!btn.matches(':hover')) return false;
    } catch {}
    return true;
  }

  function findTrigger(node) {
    return node instanceof Element ? node.closest(TRIGGER_SELECTOR) : null;
  }

  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType === 'touch') return;
      if (e.buttons !== 0) return;
      const btn = findTrigger(e.target);
      if (!btn) return;
      if (btn === hoveredBtn) return;

      resetHover();
      hoveredBtn = btn;

      if (!canAutoOpen(btn)) return;

      hoverTimer = window.setTimeout(() => {
        hoverTimer = null;
        if (hoveredBtn !== btn) return;
        if (!canAutoOpen(btn)) return;
        btn.click();
      }, HOVER_DELAY_MS);
    },
    true
  );

  document.addEventListener(
    'pointerout',
    (e) => {
      if (!hoveredBtn) return;
      const related = e.relatedTarget instanceof Node ? e.relatedTarget : null;
      if (related && hoveredBtn.contains(related)) return;
      resetHover();
    },
    true
  );

  // Cancel pending hover-open if user clicks, types, scrolls, or leaves the window.
  document.addEventListener('pointerdown', clearHoverTimer, true);
  document.addEventListener('click', clearHoverTimer, true);
  document.addEventListener('keydown', clearHoverTimer, true);
  document.addEventListener('wheel', clearHoverTimer, { capture: true, passive: true });
  window.addEventListener('blur', resetHover);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetHover();
  });

  // =========================================================================
  // 2. Live Quota % in Model Picker (Option A: % under each icon + header)
  // =========================================================================
  const PROV_LABELS = {
    codex: 'Codex',
    claudeAgent: 'Claude',
    claude: 'Claude',
    antigravity: 'Antigravity',
    cursor: 'Cursor',
    opencode: 'OpenCode',
    grok: 'Grok',
  };

  function getFiber(el) {
    if (!el) return null;
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
    return key ? el[key] : null;
  }

  // The picker keeps the active model and draft target in its footer props,
  // even when closed. Read the committed tree, not the previous React render.
  function currentPickerTraits(button) {
    for (let node = getFiber(button); node; node = node.return) {
      if (!node.memoizedProps?.isComposerOwned || !node.memoizedProps.footer) continue;
      let root = node;
      while (root.return) root = root.return;
      const current = root.stateNode?.current === root ? node : node.alternate;
      const props = current?.memoizedProps;
      if (props?.disabled || props?.selectedModels || props?.multipleModelSelections) return;
      return props?.footer?.props?.traits;
    }
  }

  // Use the same store and change callback as the speed buttons. The module
  // hash and export names change on Nightly updates.
  let draftStore;
  async function toggleFastMode(button) {
    if (!draftStore) {
      const link = document.querySelector('link[rel="modulepreload"][href*="/assets/diffRendering-"][href$=".js"]');
      if (!link || new URL(link.href).origin !== location.origin) return;
      const runtime = await import(link.href);
      draftStore = Object.values(runtime).find(store =>
        typeof store?.subscribe === 'function' && typeof store.getState?.()?.setProviderModelOptions === 'function');
    }
    if (!draftStore || !button.isConnected) return;
    const traits = currentPickerTraits(button);
    const target = traits?.threadRef ?? traits?.draftId;
    if (!target) return;
    const { provider, instanceId, model, models, modelOptions = [], reportedModelSelection } = traits;
    const active = models?.find(m => m.slug === model);
    if (!active || active.isUnavailable) return;
    const controls = active.capabilities?.optionDescriptors ?? [];
    const speed = controls.find(c => c.id === 'serviceTier' && c.type === 'select') ??
      controls.find(c => c.id === 'fastMode' && c.type === 'boolean');
    if (!speed) return;
    const reported = reportedModelSelection?.instanceId === instanceId && reportedModelSelection.model === model
      ? reportedModelSelection.options : null;
    const current = modelOptions.find(o => o.id === speed.id)?.value ??
      reported?.find(o => o.id === speed.id)?.value ?? speed.currentValue;
    let value = !current;
    if (speed.type === 'select') {
      const fast = speed.options.find(o => o.label === 'Fast');
      const normal = speed.options.find(o => o.id === 'default');
      if (!normal || !fast) return;
      value = current === fast.id || current === 'ultrafast' ? normal.id : fast.id;
    }
    const next = [...modelOptions.filter(o => o.id !== speed.id), { id: speed.id, value }];
    draftStore.getState().setProviderModelOptions(target, provider, next, { instanceId, model, persistSticky: true });
    traits.onDraftModelOptionsChange?.();
  }

  window.addEventListener('keydown', (event) => {
    if (!event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'e' ||
        event.defaultPrevented || event.isComposing || !window.getSelection()?.isCollapsed) return;
    const el = event.target;
    if (!(el instanceof Element) || el.closest('input, textarea, select, .xterm, [data-keybinding-capture]') ||
        (el.isContentEditable && !el.closest('[data-testid="composer-editor"]')) || hasVisibleBlockingPopup()) return;
    const scope = el.closest('[data-chat-composer-form], [data-chat-column], [data-side-chat-pane]') ??
      (el === document.body ? document : null);
    const buttons = [...(scope?.querySelectorAll(TRIGGER_SELECTOR) ?? [])].filter(b => b.getClientRects().length);
    if (buttons.length !== 1 || buttons[0].disabled || isTriggerOpen(buttons[0])) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) toggleFastMode(buttons[0]).catch(() => console.warn('T3: could not toggle Fast Mode'));
  }, true);

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatResetShort(iso) {
    if (!iso) return '';
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    const diff = ms - Date.now();
    if (diff <= 0) return 'now';
    const totalMin = Math.floor(diff / 60000);
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${Math.max(1, mins)}m`;
  }

  function tierForPct(pct) {
    if (pct <= 0) return 'zero';
    if (pct <= 15) return 'low';
    return 'high';
  }

  function readServerConfigsFromSidebar() {
    const sidebarEl = document.querySelector('[data-app-sidebar]');
    if (!sidebarEl) return null;
    const contentEl = sidebarEl.querySelector('[data-sidebar="content"]') || sidebarEl;

    const looksLikeServerConfigMap = (val) => {
      if (!(val instanceof Map) || val.size === 0) return false;
      for (const [, v] of val.entries()) {
        if (v && typeof v === 'object' && Array.isArray(v.providers)) return true;
        break;
      }
      return false;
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
            if (looksLikeServerConfigMap(slot)) return slot;
            if (slot.serverConfigs && looksLikeServerConfigMap(slot.serverConfigs)) {
              return slot.serverConfigs;
            }
          }
        }
      }
      let hook = f.memoizedState;
      let steps = 0;
      while (hook && steps++ < 95) {
        const ms = hook.memoizedState;
        if (ms && typeof ms === 'object') {
          if (looksLikeServerConfigMap(ms)) return ms;
          if (ms.serverConfigs && looksLikeServerConfigMap(ms.serverConfigs)) {
            return ms.serverConfigs;
          }
        }
        hook = hook.next;
      }
      f = f.return;
    }
    return null;
  }

  function getActiveEnvironmentId() {
    const clean = String(window.location.hash || window.location.pathname || '')
      .replace(/^#/, '')
      .split('?')[0]
      .replace(/\/$/, '');
    const parts = clean.split('/').filter(Boolean);
    if (parts.length >= 2 && parts[0] !== 'settings' && parts[0] !== 'projects' && parts[0] !== 'usage') {
      try {
        return decodeURIComponent(parts[0]);
      } catch {}
    }
    return '';
  }

  function extractEntryFromRailNode(rowEl) {
    let f = getFiber(rowEl);
    for (let i = 0; i < 8 && f; i++) {
      const props = f.memoizedProps;
      if (props && typeof props === 'object' && props.entry && typeof props.entry === 'object') {
        return props.entry;
      }
      f = f.return;
    }
    return null;
  }

  function collectProvidersIndex(serverConfigs, preferredEnvId) {
    const byInstanceId = new Map();
    const byDriverDisplay = new Map();

    const register = (p, isPreferred) => {
      if (!p || typeof p !== 'object') return;
      const hasLimits = !!(
        p.usageLimits &&
        !p.usageLimits.unavailable &&
        Array.isArray(p.usageLimits.windows) &&
        p.usageLimits.windows.length > 0
      );
      if (p.instanceId) {
        const prev = byInstanceId.get(p.instanceId);
        if (!prev || (hasLimits && !prev._hasLimits) || (isPreferred && hasLimits)) {
          byInstanceId.set(p.instanceId, { provider: p, _hasLimits: hasLimits });
        }
      }
      if (hasLimits && p.driver) {
        const key = `${String(p.driver).toLowerCase()}|${String(p.displayName || '').trim().toLowerCase()}`;
        if (!byDriverDisplay.has(key) || isPreferred) {
          byDriverDisplay.set(key, p);
        }
      }
    };

    if (serverConfigs) {
      if (preferredEnvId && serverConfigs.has(preferredEnvId)) {
        const cfg = serverConfigs.get(preferredEnvId);
        for (const p of (cfg && cfg.providers) || []) register(p, true);
      }
      for (const [envId, cfg] of serverConfigs.entries()) {
        if (envId === preferredEnvId) continue;
        for (const p of (cfg && cfg.providers) || []) register(p, false);
      }
    }

    return { byInstanceId, byDriverDisplay };
  }

  function summarizeQuota(provider, entry) {
    const limits =
      (entry && entry.snapshot && entry.snapshot.usageLimits) ||
      (provider && provider.usageLimits) ||
      null;
    if (!limits || limits.unavailable || !Array.isArray(limits.windows) || limits.windows.length === 0) {
      return null;
    }

    const driver = (entry && entry.driverKind) || (provider && provider.driver) || '';
    const displayName = String(
      (entry && entry.displayName) || (provider && provider.displayName) || ''
    ).trim();

    const validWins = limits.windows.filter(
      (w) => w && typeof w.usedPercent === 'number' && Number.isFinite(w.usedPercent)
    );
    if (validWins.length === 0) return null;

    const toItem = (w) => {
      const rem = Math.round(100 - Math.max(0, Math.min(100, w.usedPercent)));
      const id = String(w.id || '').toLowerCase();
      const label = String(w.label || '').trim();
      const reset = formatResetShort(w.resetsAt);
      return {
        id,
        kind: w.kind || '',
        label,
        rem,
        tier: tierForPct(rem),
        reset,
        resetsAt: w.resetsAt || null,
      };
    };

    const items = validWins.map(toItem);
    const weekly = items.filter((w) => w.kind === 'weekly');
    const session = items.filter((w) => w.kind === 'session');

    // Antigravity has two separate weekly pools (Gemini + Claude & GPT)
    const isAntigravityMultiWeekly = driver === 'antigravity' && weekly.length >= 2;
    let railPct = null;
    let railTier = 'high';
    let primaryWeekly = null;
    let agPools = null;

    if (isAntigravityMultiWeekly) {
      const gemWin =
        weekly.find((w) => w.id.startsWith('gemini') || /gemini/i.test(w.label)) || weekly[0];
      const thirdPartyWin =
        weekly.find((w) => w !== gemWin && (w.id.startsWith('3p') || /claude|gpt/i.test(w.label))) ||
        weekly[1];
      agPools = [
        { short: 'Gem', full: 'Gemini Weekly', win: gemWin },
        { short: 'Cl/GPT', full: 'Claude & GPT Weekly', win: thirdPartyWin },
      ];
      railPct = Math.min(gemWin.rem, thirdPartyWin.rem);
      railTier = tierForPct(railPct);
    } else if (weekly.length > 0) {
      // Pick the primary weekly window (preferring non-'individual' if Codex has both)
      primaryWeekly =
        weekly.find((w) => w.id === 'secondary' || w.id === 'primary') ||
        weekly.find((w) => w.id !== 'individual') ||
        weekly[0];
      railPct = primaryWeekly.rem;
      railTier = primaryWeekly.tier;
    } else if (session.length > 0) {
      primaryWeekly = session[0];
      railPct = primaryWeekly.rem;
      railTier = primaryWeekly.tier;
    } else {
      primaryWeekly = items[0];
      railPct = primaryWeekly.rem;
      railTier = primaryWeekly.tier;
    }

    // Check if any 5-hour session window is critically low (<= 15%) while weekly is still healthy
    let lowSession = null;
    if (session.length > 0) {
      const lowestSess = session.reduce((a, b) => (b.rem < a.rem ? b : a), session[0]);
      if (lowestSess.rem <= 15 && railPct > 0) {
        lowSession = lowestSess;
      }
    }

    // Build clean header title (e.g. "Claude · PERSONAL", "Codex · W1", "Antigravity · PERSONAL")
    const provTitle = PROV_LABELS[driver] || driver || 'Account';
    const headerTitle =
      displayName && displayName.toLowerCase() !== provTitle.toLowerCase()
        ? displayName.toLowerCase().includes(provTitle.toLowerCase())
          ? displayName
          : `${provTitle} · ${displayName}`
        : provTitle;

    // Build detailed native tooltip covering every window
    const tooltipLines = [];
    if (agPools) {
      for (const pool of agPools) {
        tooltipLines.push(
          `${pool.full}: ${pool.win.rem}% left${pool.win.reset ? ` (resets in ${pool.win.reset})` : ''}`
        );
      }
    } else if (primaryWeekly) {
      const lbl = primaryWeekly.kind === 'session' ? '5-hour' : 'Weekly';
      tooltipLines.push(
        `${lbl}: ${primaryWeekly.rem}% left${primaryWeekly.reset ? ` (resets in ${primaryWeekly.reset})` : ''}`
      );
    }
    for (const s of session) {
      if (s === primaryWeekly) continue;
      const prefix =
        driver === 'antigravity'
          ? s.id.startsWith('gemini') || /gemini/i.test(s.label)
            ? 'Gemini 5-hour'
            : 'Claude & GPT 5-hour'
          : '5-hour';
      tooltipLines.push(`${prefix}: ${s.rem}% left${s.reset ? ` (resets in ${s.reset})` : ''}`);
    }

    return {
      driver,
      headerTitle,
      railPct,
      railTier,
      isEmpty: railPct <= 0,
      primaryWeekly,
      agPools,
      lowSession,
      tooltip: tooltipLines.join('\n'),
    };
  }

  function setAttrIfDiff(el, name, val) {
    if (!el) return;
    if (val === null || val === undefined || val === '') {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else {
      const s = String(val);
      if (el.getAttribute(name) !== s) el.setAttribute(name, s);
    }
  }

  function renderHeaderBar(rightPane, selectedSummary) {
    if (!rightPane) return;
    let bar = rightPane.querySelector(':scope > [data-t3-mp-acct-bar="1"]');
    if (!selectedSummary) {
      if (bar) bar.hidden = true;
      return;
    }

    if (!bar) {
      bar = document.createElement('div');
      bar.className = 't3-mp-acct-bar';
      bar.setAttribute('data-t3-mp-acct-bar', '1');
      rightPane.insertBefore(bar, rightPane.firstChild);
    }
    bar.hidden = false;
    bar.title = selectedSummary.tooltip || '';

    let rightHtml = '';
    if (selectedSummary.agPools) {
      rightHtml = selectedSummary.agPools
        .map((pool, idx) => {
          const sep = idx > 0 ? '<span class="t3-mp-acct-reset">·</span>' : '';
          return `${sep}<span>${escapeHtml(pool.short)}</span><span class="t3-mp-acct-val" data-tier="${pool.win.tier}">${pool.win.rem}%</span>`;
        })
        .join('');
    } else if (selectedSummary.primaryWeekly) {
      const w = selectedSummary.primaryWeekly;
      const resetPart = w.reset
        ? `<span class="t3-mp-acct-reset">· ${escapeHtml(w.reset)}</span>`
        : '';
      rightHtml = `<span class="t3-mp-acct-val" data-tier="${w.tier}">${w.rem}%</span><span>left</span>${resetPart}`;
    }

    if (selectedSummary.lowSession) {
      const s = selectedSummary.lowSession;
      rightHtml += `<span class="t3-mp-acct-5h" data-tier="${s.tier}">5h ${s.rem}%</span>`;
    }

    const html = `<span class="t3-mp-acct-name">${escapeHtml(selectedSummary.headerTitle)}</span><span class="t3-mp-acct-quota">${rightHtml}</span>`;
    if (bar.dataset.lastHtml !== html) {
      bar.innerHTML = html;
      bar.dataset.lastHtml = html;
    }
  }

  function recalibrateSelectedIndicator(sidebarEl) {
    if (!sidebarEl) return;
    const indicator = sidebarEl.querySelector('[data-model-picker-selected-indicator="true"]');
    if (!indicator) return;
    const pressedBtn = sidebarEl.querySelector('[data-model-picker-provider] button[aria-pressed="true"]');
    const row = pressedBtn ? pressedBtn.closest('[data-model-picker-provider]') : null;
    if (!row) return;
    const targetTop = Math.round(row.offsetTop + row.offsetHeight / 2 - 10);
    if (Number.isFinite(targetTop) && targetTop >= 0) {
      const px = `${targetTop}px`;
      if (indicator.style.top !== px) indicator.style.top = px;
    }
  }

  // A shiftable popover may get the full viewport as its available height.
  // Keep the stacked cards on the trigger's side, including after a resize.
  function fitPicker(content) {
    const popup = content.closest('[data-slot="popover-popup"]');
    if (!popup || !popup.querySelector('[data-model-picker-effort]')) return;
    const trigger = Array.from(document.querySelectorAll(TRIGGER_SELECTOR)).find(isTriggerOpen);
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const below = popup.closest('[data-side]')?.dataset.side === 'bottom';
    const space = below ? window.innerHeight - rect.bottom : rect.top;
    // Leave room for the trigger gap and a window inset. In very short
    // windows let the native positioner shift the scrollable picker.
    popup.style.setProperty('--mp-anchor-space', Math.max(148, Math.floor(space) - 24) + 'px');
  }

  function syncPickerQuotas() {
    const pickers = document.querySelectorAll('[data-model-picker-content]');
    if (pickers.length === 0) return;

    pickers.forEach(fitPicker);
    const serverConfigs = readServerConfigsFromSidebar();
    const preferredEnvId = getActiveEnvironmentId();
    const { byInstanceId, byDriverDisplay } = collectProvidersIndex(serverConfigs, preferredEnvId);

    for (const contentEl of pickers) {
      const sidebarEl = contentEl.querySelector('[data-model-picker-sidebar]');
      if (!sidebarEl) continue;

      const rightPane = Array.from(contentEl.children).find((ch) => ch !== sidebarEl) || null;
      const rows = sidebarEl.querySelectorAll('[data-model-picker-provider]');
      let selectedSummary = null;

      for (const row of rows) {
        const instanceId = row.getAttribute('data-model-picker-provider');
        if (!instanceId || instanceId === 'favorites') continue;

        const btn = row.querySelector('button');
        if (!btn) continue;

        const entry = extractEntryFromRailNode(row);
        let provider = null;
        const direct = byInstanceId.get(instanceId);
        if (direct && direct.provider) {
          provider = direct.provider;
        }
        if ((!provider || !provider.usageLimits || provider.usageLimits.unavailable) && entry) {
          const fallbackKey = `${String(entry.driverKind || '').toLowerCase()}|${String(entry.displayName || '').trim().toLowerCase()}`;
          if (byDriverDisplay.has(fallbackKey)) {
            provider = byDriverDisplay.get(fallbackKey);
          }
        }

        const summary = summarizeQuota(provider, entry);
        if (summary) {
          setAttrIfDiff(btn, 'data-t3-mp-pct', `${summary.railPct}%`);
          setAttrIfDiff(btn, 'data-t3-mp-tier', summary.railTier);
          setAttrIfDiff(btn, 'data-t3-mp-empty', summary.isEmpty ? '1' : null);
        } else {
          setAttrIfDiff(btn, 'data-t3-mp-pct', null);
          setAttrIfDiff(btn, 'data-t3-mp-tier', null);
          setAttrIfDiff(btn, 'data-t3-mp-empty', null);
        }

        if (btn.getAttribute('aria-pressed') === 'true') {
          selectedSummary = summary;
        }
      }

      renderHeaderBar(rightPane, selectedSummary);
      recalibrateSelectedIndicator(sidebarEl);
    }
  }

  let syncRaf = 0;
  function scheduleQuotaSync() {
    if (syncRaf) return;
    syncRaf = window.requestAnimationFrame(() => {
      syncRaf = 0;
      try {
        syncPickerQuotas();
      } catch {}
    });
  }

  const mo = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes') {
        if (
          m.target instanceof Element &&
          (m.target.hasAttribute('aria-pressed') || m.target.hasAttribute('data-model-picker-content'))
        ) {
          scheduleQuotaSync();
          return;
        }
      } else if (m.type === 'childList') {
        if (document.querySelector('[data-model-picker-content]')) {
          scheduleQuotaSync();
          return;
        }
      }
    }
  });

  if (document.body) {
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-pressed', 'data-state', 'data-open'],
    });
  }

  // Immediate refresh when user clicks or arrow-navigates inside the model picker
  document.addEventListener(
    'click',
    (e) => {
      if (e.target instanceof Element && e.target.closest('[data-model-picker-content], ' + TRIGGER_SELECTOR)) {
        scheduleQuotaSync();
        window.setTimeout(scheduleQuotaSync, 50);
      }
    },
    true
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (document.querySelector('[data-model-picker-content]')) {
        scheduleQuotaSync();
      }
    },
    true
  );

  window.addEventListener('resize', () => {
    document.querySelectorAll('[data-model-picker-content]').forEach(fitPicker);
  });

  // Refresh periodically while picker happens to stay open
  window.setInterval(() => {
    if (document.querySelector('[data-model-picker-content]')) {
      scheduleQuotaSync();
    }
  }, 5000);

  scheduleQuotaSync();
})();
