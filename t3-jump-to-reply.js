(() => {
  'use strict';

  if (window.__t3JumpToReplyInstalled) return;
  window.__t3JumpToReplyInstalled = true;

  const STYLE_ID = 't3-jump-to-reply-style';
  const SHOW_THRESHOLD_PX = 52;
  const SCROLL_TOP_PADDING_PX = 18;

  const CHEVRON_UP_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>`;

  const viewportStates = new WeakMap();

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
[data-t3-jtr-btn="1"] {
  position: absolute;
  right: 26px;
  bottom: var(--t3-jtr-bottom, 14px);
  z-index: 25;
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 30px;
  padding: 0 8.5px;
  border-radius: 999px;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 580;
  line-height: 1;
  color: #dce9f8;
  background: color-mix(in srgb, var(--popover, #1f2b3b) 88%, #0f1722);
  border: 1px solid color-mix(in srgb, var(--border, rgba(148, 178, 212, 0.34)) 82%, rgba(255, 255, 255, 0.14));
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  cursor: pointer;
  opacity: 0;
  transform: translateY(6px) scale(0.95);
  pointer-events: none;
  transition:
    opacity 180ms ease,
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
    bottom 160ms ease,
    background-color 150ms ease,
    border-color 150ms ease,
    color 150ms ease,
    padding 200ms cubic-bezier(0.22, 1, 0.36, 1);
}
html:not(.dark) [data-t3-jtr-btn="1"] {
  color: var(--foreground, #1a2433);
  background: color-mix(in srgb, var(--popover, #ffffff) 92%, #f4f7fb);
  border-color: color-mix(in srgb, var(--border, #cbd5e1) 90%, transparent);
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.7);
}
[data-t3-jtr-btn="1"][data-show="1"] {
  opacity: 1;
  transform: translateY(0) scale(1);
  pointer-events: auto;
}
[data-t3-jtr-btn="1"]:hover,
[data-t3-jtr-btn="1"]:focus-visible {
  padding: 0 11px 0 9px;
  background: color-mix(in srgb, var(--accent, #56a5e8) 18%, var(--popover, #223042));
  border-color: color-mix(in srgb, var(--accent, #7ec4f8) 52%, rgba(255, 255, 255, 0.18));
  color: #ffffff;
  outline: none;
}
html:not(.dark) [data-t3-jtr-btn="1"]:hover,
html:not(.dark) [data-t3-jtr-btn="1"]:focus-visible {
  color: var(--foreground, #0f172a);
  background: color-mix(in srgb, var(--accent, #3b82f6) 10%, #ffffff);
}
[data-t3-jtr-btn="1"]:active {
  transform: translateY(0) scale(0.95);
}
[data-t3-jtr-btn="1"] svg {
  width: 13.5px;
  height: 13.5px;
  flex-shrink: 0;
}
[data-t3-jtr-btn="1"] .t3-jtr-lbl {
  display: inline-block;
  max-width: 0;
  opacity: 0;
  overflow: hidden;
  white-space: nowrap;
  margin-left: 0;
  transition:
    max-width 220ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 160ms ease,
    margin-left 200ms cubic-bezier(0.22, 1, 0.36, 1);
}
[data-t3-jtr-btn="1"]:hover .t3-jtr-lbl,
[data-t3-jtr-btn="1"]:focus-visible .t3-jtr-lbl {
  max-width: 110px;
  opacity: 1;
  margin-left: 6px;
}

/* Brief subtle reading-start highlight on jump */
[data-t3-jtr-flash="1"] {
  position: relative;
}
[data-t3-jtr-flash="1"]::before {
  content: "";
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: max(6px, calc(50% - 392px));
  width: 2.5px;
  border-radius: 999px;
  background: var(--accent, #38bdf8);
  box-shadow: 0 0 10px color-mix(in srgb, var(--accent, #38bdf8) 55%, transparent);
  pointer-events: none;
  animation: t3JtrFlashFade 950ms ease-out forwards;
}
@keyframes t3JtrFlashFade {
  0% { opacity: 0; transform: scaleY(0.75); }
  18% { opacity: 0.95; transform: scaleY(1); }
  70% { opacity: 0.72; transform: scaleY(1); }
  100% { opacity: 0; transform: scaleY(1); }
}
@media (prefers-reduced-motion: reduce) {
  [data-t3-jtr-btn="1"],
  [data-t3-jtr-btn="1"] .t3-jtr-lbl,
  [data-t3-jtr-flash="1"]::before {
    transition: none !important;
    animation: none !important;
  }
}
`;
    document.head.appendChild(style);
  }

  function getFiber(el) {
    if (!el) return null;
    for (const k of Object.keys(el)) {
      if (k.startsWith('__reactFiber$')) return el[k];
    }
    return null;
  }

  function findTimelineListInfo(scrollEl) {
    let data = null;
    let listRef = null;
    let f = getFiber(scrollEl);
    for (let i = 0; i < 16 && f; i++) {
      const p = f.memoizedProps;
      if (p && typeof p === 'object') {
        if (!data && Array.isArray(p.data) && typeof p.keyExtractor === 'function') {
          data = p.data;
          if (p.ref && typeof p.ref === 'object' && p.ref.current && typeof p.ref.current.scrollToIndex === 'function') {
            listRef = p.ref.current;
          }
        }
        if (!listRef && p.listRef && p.listRef.current && typeof p.listRef.current.scrollToIndex === 'function') {
          listRef = p.listRef.current;
        }
      }
      if (!listRef && f.ref && typeof f.ref === 'object' && f.ref.current && typeof f.ref.current.scrollToIndex === 'function') {
        listRef = f.ref.current;
      }
      if (!listRef && f.memoizedState) {
        let hk = f.memoizedState;
        let steps = 0;
        while (hk && steps++ < 40) {
          const ms = hk.memoizedState;
          if (ms && typeof ms === 'object' && ms.current && typeof ms.current.scrollToIndex === 'function') {
            listRef = ms.current;
            break;
          }
          hk = hk.next;
        }
      }
      if (data && listRef) break;
      f = f.return;
    }
    return { data, listRef };
  }

  function findLatestAssistantTarget(scrollEl) {
    const { data, listRef } = findTimelineListInfo(scrollEl);

    if (Array.isArray(data) && data.length > 0) {
      let targetIndex = -1;
      let targetRow = null;
      for (let i = data.length - 1; i >= 0; i--) {
        const row = data[i];
        if (!row || typeof row !== 'object') continue;
        if (row.kind === 'message' && row.message) {
          if (row.message.role === 'user') {
            // Latest turn is a user prompt with no assistant reply yet
            return null;
          }
          if (row.message.role === 'assistant') {
            const txt = typeof row.message.text === 'string' ? row.message.text.trim() : '';
            if (txt.length > 0 || targetRow === null) {
              targetIndex = i;
              targetRow = row;
              if (txt.length > 0) break;
            }
          }
        }
      }

      if (targetRow && targetRow.id) {
        const el = scrollEl.querySelector(`[data-timeline-row-id="${CSS.escape(String(targetRow.id))}"]`);
        return { rowId: String(targetRow.id), index: targetIndex, el, data, listRef };
      }
      return null;
    }

    // Pure DOM fallback if virtualized data isn't found
    const msgRows = scrollEl.querySelectorAll('[data-timeline-row-kind="message"][data-message-role]');
    for (let i = msgRows.length - 1; i >= 0; i--) {
      const row = msgRows[i];
      const role = row.getAttribute('data-message-role');
      if (role === 'user') return null;
      if (role === 'assistant') {
        return {
          rowId: row.getAttribute('data-timeline-row-id') || '',
          index: -1,
          el: row,
          data: null,
          listRef
        };
      }
    }
    return null;
  }

  function isTargetAboveViewport(scrollEl, target) {
    if (!target) return false;
    const scrollRect = scrollEl.getBoundingClientRect();
    if (scrollRect.height <= 0) return false;

    if (target.el && target.el.isConnected) {
      const elRect = target.el.getBoundingClientRect();
      const distAbove = scrollRect.top - elRect.top;
      return distAbove > SHOW_THRESHOLD_PX;
    }

    // Target row isn't currently mounted (virtualized). Check whether mounted rows are AFTER target.index.
    if (target.index >= 0 && Array.isArray(target.data) && scrollEl.scrollTop > 120) {
      const idToIndex = new Map();
      for (let i = Math.max(0, target.index - 2); i < target.data.length; i++) {
        const r = target.data[i];
        if (r && r.id != null) idToIndex.set(String(r.id), i);
      }
      const mounted = scrollEl.querySelectorAll('[data-timeline-row-id]');
      let minMountedIdx = Infinity;
      let maxMountedIdx = -1;
      for (const m of mounted) {
        const idx = idToIndex.get(m.getAttribute('data-timeline-row-id') || '');
        if (typeof idx === 'number') {
          if (idx < minMountedIdx) minMountedIdx = idx;
          if (idx > maxMountedIdx) maxMountedIdx = idx;
        }
      }
      if (minMountedIdx !== Infinity && minMountedIdx > target.index) {
        return true;
      }
      if (maxMountedIdx !== -1 && maxMountedIdx < target.index) {
        return false;
      }
    }
    return false;
  }

  function flashRow(el) {
    if (!el || !el.isConnected) return;
    el.removeAttribute('data-t3-jtr-flash');
    void el.offsetWidth;
    el.setAttribute('data-t3-jtr-flash', '1');
    window.setTimeout(() => {
      if (el.isConnected) el.removeAttribute('data-t3-jtr-flash');
    }, 980);
  }

  function computeComposerBottomOffset(viewport) {
    const scope =
      viewport.closest('[data-side-chat-pane]') ||
      viewport.closest('[data-chat-column="true"]') ||
      viewport.parentElement;
    if (!scope) return 14;
    const composer = scope.querySelector(
      '[data-slot="composer-host"], [data-chat-composer-form], [data-workspace-area="composer"]'
    );
    if (!composer) return 14;
    const vpRect = viewport.getBoundingClientRect();
    const compRect = composer.getBoundingClientRect();
    if (compRect.height <= 0 || compRect.width <= 0) return 14;
    const overlap = vpRect.bottom - compRect.top;
    if (overlap > 0 && overlap < vpRect.height * 0.7) {
      return Math.max(14, Math.round(overlap + 12));
    }
    return 14;
  }

  // Give Nightly's own prefetch first chance. Only activate a remaining history
  // control in this timeline, using its normal loading and scroll anchoring.
  function queueEarlierTurns(state) {
    const el = state.scrollEl;
    const route = location.href;
    if (state.historyTimer) return;
    state.historyTimer = setTimeout(() => {
      state.historyTimer = null;
      if (!el.isConnected || el !== state.scrollEl || !el.clientHeight || location.href !== route) return;
      const bounds = el.getBoundingClientRect();
      const controls = el.querySelectorAll('.messages-timeline-row-frame > .chat-content-lane > button');
      for (const btn of controls) {
        if (btn.getAttribute('aria-label') !== 'Load earlier turns' &&
            btn.textContent.trim() !== 'Load skipped turns') continue;
        if (btn.disabled || btn.parentElement.querySelector('[role="status"]')) continue;
        const rect = btn.getBoundingClientRect();
        if (!rect.height || rect.bottom < bounds.top - 400 || rect.top > bounds.bottom) continue;
        state.historyCooldown = performance.now() + 750;
        btn.click();
        break;
      }
    }, Math.max(100, state.historyCooldown - performance.now()));
  }

  // Nightly pauses prefetch on error, even after its environment reconnects.
  // The error can arrive after the last scroll, so also watch the rendered header.
  const retryDelays = [600, 1500, 3500, 8000];
  function disconnectedHistoryButton(el) {
    const status = el.querySelector('.chat-content-lane > button[aria-label="Load earlier turns"] + [role="status"]');
    return status?.textContent.trim() === 'Environment is not connected.' ? status.previousElementSibling : null;
  }

  function recoverEarlierTurns(state) {
    const el = state.scrollEl;
    if (el.scrollTop > 400) {
      state.historyRetries = 0;
      clearTimeout(state.retryTimer);
      state.retryTimer = null;
      return;
    }
    if (state.retryTimer || state.historyRetries >= retryDelays.length) return;
    if (!disconnectedHistoryButton(el)) return;
    const route = location.href;
    state.retryTimer = setTimeout(() => {
      state.retryTimer = null;
      if (location.href !== route || state.scrollEl !== el || !el.isConnected || el.scrollTop > 400) return;
      const button = disconnectedHistoryButton(el);
      if (!button?.offsetHeight || button.disabled) return;
      state.historyRetries++;
      state.historyCooldown = performance.now() + 750;
      button.click();
      state.schedule();
    }, retryDelays[state.historyRetries]);
  }

  function updateViewport(state) {
    const { viewport, btn } = state;
    if (!viewport.isConnected) return;

    const scrollEl = viewport.querySelector('.messages-timeline-scroll');
    if (!scrollEl) {
      btn.setAttribute('data-show', '0');
      return;
    }

    if (state.scrollEl !== scrollEl) {
      if (state.scrollEl) {
        state.scrollEl.removeEventListener('scroll', state.onScroll);
        state.scrollEl.removeEventListener('wheel', state.onWheel);
        clearTimeout(state.historyTimer);
        state.historyTimer = null;
        clearTimeout(state.retryTimer);
        state.retryTimer = null;
      }
      state.scrollEl = scrollEl;
      state.historyRetries = 0;
      state.lastTop = scrollEl.scrollTop;
      scrollEl.addEventListener('wheel', state.onWheel, { passive: true });
      scrollEl.addEventListener('scroll', state.onScroll, { passive: true });
    }

    recoverEarlierTurns(state);
    const bottomPx = computeComposerBottomOffset(viewport);
    const nextBottomStr = `${bottomPx}px`;
    if (btn.style.getPropertyValue('--t3-jtr-bottom') !== nextBottomStr) {
      btn.style.setProperty('--t3-jtr-bottom', nextBottomStr);
    }

    const target = findLatestAssistantTarget(scrollEl);
    const show = isTargetAboveViewport(scrollEl, target);
    const nextShow = show ? '1' : '0';
    if (btn.getAttribute('data-show') !== nextShow) {
      btn.setAttribute('data-show', nextShow);
    }
  }

  function attachToViewport(viewport) {
    if (viewportStates.has(viewport)) return viewportStates.get(viewport);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-t3-jtr-btn', '1');
    btn.setAttribute('data-show', '0');
    btn.setAttribute('aria-label', 'Jump to top of latest reply');
    btn.title = 'Jump to top of latest reply';
    btn.innerHTML = `${CHEVRON_UP_SVG}<span class="t3-jtr-lbl">Top of reply</span>`;

    const state = {
      viewport,
      btn,
      scrollEl: null,
      rafPending: false,
      schedule() {
        if (state.rafPending) return;
        state.rafPending = true;
        requestAnimationFrame(() => {
          state.rafPending = false;
          try {
            updateViewport(state);
          } catch {}
        });
      },
      historyCooldown: 0,
      onWheel(event) {
        if (event.deltaY < 0 && state.scrollEl.scrollTop <= 1 && !event.ctrlKey) queueEarlierTurns(state);
      },
      onScroll() {
        const top = state.scrollEl.scrollTop;
        if (top < state.lastTop) queueEarlierTurns(state);
        else if (top > state.lastTop) {
          clearTimeout(state.historyTimer);
          state.historyTimer = null;
        }
        state.lastTop = top;
        state.schedule();
      }
    };

    // Keep composer focus intact when clicking the jump button
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
    });

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const scrollEl = viewport.querySelector('.messages-timeline-scroll');
      if (!scrollEl) return;
      const target = findLatestAssistantTarget(scrollEl);
      if (!target) return;

      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const scrollRect = scrollEl.getBoundingClientRect();

      if (target.el && target.el.isConnected) {
        const elRect = target.el.getBoundingClientRect();
        const nextTop = Math.max(0, scrollEl.scrollTop + (elRect.top - scrollRect.top) - SCROLL_TOP_PADDING_PX);
        scrollEl.scrollTo({ top: nextTop, behavior: reducedMotion ? 'auto' : 'smooth' });
        flashRow(target.el);
      } else if (target.listRef && typeof target.listRef.scrollToIndex === 'function' && target.index >= 0) {
        target.listRef.scrollToIndex({
          index: target.index,
          animated: !reducedMotion,
          viewOffset: SCROLL_TOP_PADDING_PX
        });
        if (target.rowId) {
          window.setTimeout(() => {
            const mounted = scrollEl.querySelector(`[data-timeline-row-id="${CSS.escape(target.rowId)}"]`);
            if (mounted) flashRow(mounted);
            state.schedule();
          }, 280);
        }
      }
      state.schedule();
    });

    viewport.appendChild(btn);

    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => state.schedule());
      ro.observe(viewport);
      const scope = viewport.closest('[data-side-chat-pane]') || viewport.closest('[data-chat-column="true"]');
      const composer =
        scope && scope.querySelector('[data-slot="composer-host"], [data-chat-composer-form], [data-workspace-area="composer"]');
      if (composer) ro.observe(composer);
    }

    viewportStates.set(viewport, state);
    state.schedule();
    return state;
  }

  let scanRaf = false;
  function scheduleScan() {
    if (scanRaf) return;
    scanRaf = true;
    requestAnimationFrame(() => {
      scanRaf = false;
      ensureStyles();
      const viewports = document.querySelectorAll('[data-assistant-citation-viewport="true"]');
      for (const vp of viewports) {
        const st = attachToViewport(vp);
        st.schedule();
      }
    });
  }

  function start() {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', start, { once: true });
      return;
    }
    ensureStyles();
    const mo = new MutationObserver(() => scheduleScan());
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', scheduleScan, { passive: true });
    scheduleScan();
  }

  start();
})();
