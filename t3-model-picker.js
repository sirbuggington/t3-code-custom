(() => {
  'use strict';

  if (window.__t3ModelPickerHoverInstalled) return;
  window.__t3ModelPickerHoverInstalled = true;

  const HOVER_DELAY_MS = 1000;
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
  // Keep hoveredBtn intact on click/keydown so resting the cursor over the trigger won't reopen until leaving & re-entering.
  document.addEventListener('pointerdown', clearHoverTimer, true);
  document.addEventListener('click', clearHoverTimer, true);
  document.addEventListener('keydown', clearHoverTimer, true);
  document.addEventListener('wheel', clearHoverTimer, { capture: true, passive: true });
  window.addEventListener('blur', resetHover);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetHover();
  });
})();
