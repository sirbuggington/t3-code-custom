(() => {
  'use strict';

  if (window.__t3ProjectColorsInstalled) return;
  window.__t3ProjectColorsInstalled = true;

  const STORAGE_KEY = 't3:project-colors:v1';
  const STYLE_ID = 't3-project-colors-style';

  // Curated dark-Ocean-calibrated fallback palette for projects without a chromatic logo
  const FALLBACK_PALETTE = [
    '#d4a24c', // warm gold
    '#29bfb2', // teal
    '#10b981', // emerald
    '#6366f1', // indigo
    '#e07a5f', // terracotta coral
    '#38bdf8', // sky
    '#a78bfa', // lavender
    '#f472b6', // soft rose
    '#f59e0b', // amber
    '#22d3ee'  // cyan
  ];

  const memCache = new Map();
  let sampleCanvas = null;
  let sampleCtx = null;

  function slug(str) {
    return String(str || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || '';
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    if (!/^[0-9a-f]{6}$/i.test(full)) return null;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map((x) => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    const l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (d !== 0) {
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    const hp = h * 6;
    if (hp < 1) { r = c; g = x; }
    else if (hp < 2) { r = x; g = c; }
    else if (hp < 3) { g = c; b = x; }
    else if (hp < 4) { g = x; b = c; }
    else if (hp < 5) { r = x; b = c; }
    else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }

  function calibrateForDarkUi(r, g, b) {
    const [h, s, l] = rgbToHsl(r, g, b);
    const cs = clamp(s, 0.44, 0.80);
    const cl = clamp(l, 0.52, 0.66);
    const [nr, ng, nb] = hslToRgb(h, cs, cl);
    return { hex: rgbToHex(nr, ng, nb), rgb: `${nr}, ${ng}, ${nb}` };
  }

  function relativeLuminance(r, g, b) {
    const lin = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  function contrastTextForRgb(r, g, b) {
    const L = relativeLuminance(r, g, b);
    const darkContrast = (L + 0.05) / (0.006 + 0.05);
    const lightContrast = (1.0 + 0.05) / (L + 0.05);
    return darkContrast >= lightContrast ? '#0c131b' : '#ffffff';
  }

  // Calibrate user-message bubble fill to stay distinct per project yet calm
  // for long threads (~0.068 luminance, >=8.5:1 contrast with crisp white text & links).
  function bubbleSurfaceForRgb(r, g, b) {
    const [h, s] = rgbToHsl(r, g, b);
    const bs = clamp(s * 0.48, 0.25, 0.36);
    let lo = 0.14;
    let hi = 0.32;
    const targetLum = 0.068;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) * 0.5;
      const [mr, mg, mb] = hslToRgb(h, bs, mid);
      if (relativeLuminance(mr, mg, mb) < targetLum) lo = mid;
      else hi = mid;
    }
    const [br, bg, bb] = hslToRgb(h, bs, (lo + hi) * 0.5);
    return rgbToHex(br, bg, bb);
  }

  function bubbleSurfaceLightForRgb(r, g, b) {
    const [h, s] = rgbToHsl(r, g, b);
    const bs = clamp(s * 0.55, 0.24, 0.42);
    const [br, bg, bb] = hslToRgb(h, bs, 0.89);
    return rgbToHex(br, bg, bb);
  }

  function parseCssColor(raw) {
    if (!raw) return null;
    const s = String(raw).trim().toLowerCase();
    if (!s || s === 'none' || s === 'transparent' || s === 'currentcolor' || s.startsWith('url(')) return null;
    if (s.startsWith('#')) return hexToRgb(s);
    const m = s.match(/^rgba?\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)/);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
    return null;
  }

  function fallbackColorForKey(key) {
    let hash = 2166136261;
    for (let i = 0; i < key.length; i++) {
      hash ^= key.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const hex = FALLBACK_PALETTE[(hash >>> 0) % FALLBACK_PALETTE.length];
    const rgb = hexToRgb(hex) || [130, 170, 210];
    return { hex, rgb: `${rgb[0]}, ${rgb[1]}, ${rgb[2]}` };
  }

  function loadStoredCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') {
        for (const [k, v] of Object.entries(obj)) {
          if (v && typeof v.hex === 'string' && typeof v.rgb === 'string') {
            memCache.set(k, v);
          }
        }
      }
    } catch {}
  }

  function persistCache() {
    try {
      const obj = {};
      for (const [k, v] of memCache.entries()) obj[k] = v;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    } catch {}
  }

  function sampleImageColor(img) {
    if (!img || !img.complete || !img.naturalWidth || !img.naturalHeight) return null;
    try {
      if (!sampleCanvas) {
        sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = 24;
        sampleCanvas.height = 24;
        sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
      }
      if (!sampleCtx) return null;
      sampleCtx.clearRect(0, 0, 24, 24);
      sampleCtx.drawImage(img, 0, 0, 24, 24);
      const data = sampleCtx.getImageData(0, 0, 24, 24).data;

      const BINS = 24;
      const binWeight = new Float64Array(BINS);
      const binR = new Float64Array(BINS);
      const binG = new Float64Array(BINS);
      const binB = new Float64Array(BINS);

      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 140) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const [h, s, l] = rgbToHsl(r, g, b);
        if (s < 0.22 || l < 0.12 || l > 0.90) continue;
        const w = s * (1.15 - Math.abs(l - 0.50)) * (a / 255);
        const bin = Math.floor(h * BINS) % BINS;
        binWeight[bin] += w;
        binR[bin] += r * w;
        binG[bin] += g * w;
        binB[bin] += b * w;
      }

      let bestBin = -1;
      let bestScore = 0;
      for (let b = 0; b < BINS; b++) {
        // Combine immediate neighbor hue bins smoothly for gradients
        const prev = (b + BINS - 1) % BINS;
        const next = (b + 1) % BINS;
        const score = binWeight[b] + 0.35 * (binWeight[prev] + binWeight[next]);
        if (score > bestScore) {
          bestScore = score;
          bestBin = b;
        }
      }
      if (bestBin < 0 || binWeight[bestBin] <= 0) return null;
      const avgR = binR[bestBin] / binWeight[bestBin];
      const avgG = binG[bestBin] / binWeight[bestBin];
      const avgB = binB[bestBin] / binWeight[bestBin];
      return calibrateForDarkUi(avgR, avgG, avgB);
    } catch {
      return null;
    }
  }

  function sampleSvgColor(svg) {
    if (!svg) return null;
    let best = null;
    let bestScore = 0;
    const nodes = [svg, ...Array.from(svg.querySelectorAll('rect, path, circle, polygon, ellipse, stop'))];
    for (const node of nodes) {
      const candidates = [
        node.getAttribute('stop-color'),
        node.getAttribute('fill'),
        node.getAttribute('stroke')
      ];
      for (const c of candidates) {
        const rgb = parseCssColor(c);
        if (!rgb) continue;
        const [, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
        if (s < 0.25 || l < 0.12 || l > 0.90) continue;
        const score = s * (1.2 - Math.abs(l - 0.50));
        if (score > bestScore) {
          bestScore = score;
          best = rgb;
        }
      }
    }
    return best ? calibrateForDarkUi(best[0], best[1], best[2]) : null;
  }

  function readProjectFromFiber(el) {
    try {
      const fKey = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
      let fiber = fKey ? el[fKey] : null;
      for (let i = 0; i < 28 && fiber; i++) {
        const p = fiber.memoizedProps;
        if (p && typeof p === 'object') {
          const proj = p.activeProject || p.project || (p.card && p.card.project);
          if (proj && typeof proj === 'object' && ('title' in proj || 'id' in proj || 'isScratch' in proj)) {
            return proj;
          }
        }
        fiber = fiber.return;
      }
    } catch {}
    return null;
  }

  function getProjectIdentity(proj) {
    if (!proj) return null;
    const title = String(proj.title || '').trim();
    if (proj.isScratch || !title || title.toLowerCase() === 'no project') return null;
    // Group worktrees of the same repo/title under one consistent color
    const repoKey = proj.repositoryIdentity && proj.repositoryIdentity.canonicalKey;
    const key = slug(repoKey || title || proj.id);
    if (!key || key === 'no-project') return null;
    return { key, title };
  }

  function resolveColorForElement(projKey, containerEl) {
    const img = containerEl ? containerEl.querySelector('img') : null;
    const svg = !img && containerEl ? containerEl.querySelector('svg') : null;
    const sig = img ? `img:${img.currentSrc || img.src || ''}` : svg ? 'svg' : 'none';

    const cached = memCache.get(projKey);
    if (cached && cached.sig === sig && cached.fromLogo) {
      return cached;
    }

    if (img) {
      if (!img.complete) {
        if (!img.dataset.t3PcListening) {
          img.dataset.t3PcListening = '1';
          img.addEventListener('load', () => scheduleSync(), { once: true });
        }
      } else {
        const sampled = sampleImageColor(img);
        if (sampled) {
          const entry = { ...sampled, sig, fromLogo: true };
          memCache.set(projKey, entry);
          persistCache();
          return entry;
        }
      }
    } else if (svg) {
      const sampled = sampleSvgColor(svg);
      if (sampled) {
        const entry = { ...sampled, sig, fromLogo: true };
        memCache.set(projKey, entry);
        persistCache();
        return entry;
      }
    }

    if (cached) return cached;
    const fb = { ...fallbackColorForKey(projKey), sig, fromLogo: false };
    memCache.set(projKey, fb);
    persistCache();
    return fb;
  }

  function setAttrIfDiff(el, name, val) {
    if (val === null) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else if (el.getAttribute(name) !== val) {
      el.setAttribute(name, val);
    }
  }

  function buildStyles(activeKeys) {
    const out = [];

    for (const key of activeKeys) {
      const c = memCache.get(key);
      if (!c) continue;
      const parts = String(c.rgb || '').split(',').map((n) => Number(n.trim()));
      const [r, g, b] =
        parts.length === 3 && parts.every(Number.isFinite)
          ? parts
          : (hexToRgb(c.hex) || [130, 170, 210]);
      const fg = contrastTextForRgb(r, g, b);
      const bubbleDark = bubbleSurfaceForRgb(r, g, b);
      const bubbleLight = bubbleSurfaceLightForRgb(r, g, b);
      out.push(
        `[data-t3-pc-proj="${key}"] { --t3pc-c: ${c.hex}; --t3pc-rgb: ${c.rgb}; --t3pc-fg: ${fg}; --t3pc-bubble: ${bubbleDark}; }`
      );
      out.push(
        `html:not(.dark) [data-t3-pc-proj="${key}"] { --t3pc-bubble: ${bubbleLight}; }`
      );
    }

    // Sidebar Style E: Ultra-quiet idle (colored timestamp only), project glow on hover & active row
    out.push(`
[data-sidebar-row][data-t3-pc-proj] {
  transition: box-shadow 150ms ease, background-color 150ms ease !important;
}
[data-sidebar-row][data-t3-pc-proj] [class*="group/sidebar-status-slot"] > span:first-child {
  color: color-mix(in srgb, var(--t3pc-c) 78%, #b8c7d8) !important;
  font-weight: 500 !important;
}
[data-sidebar-row][data-t3-pc-proj]:hover {
  box-shadow: inset 0 0 0 1px rgba(var(--t3pc-rgb), 0.34) !important;
}
[data-sidebar-row][data-t3-pc-proj][aria-current="page"] {
  box-shadow: inset 0 0 0 1px rgba(var(--t3pc-rgb), 0.62), inset 0 1px 0 rgba(var(--t3pc-rgb), 0.28) !important;
  background-color: color-mix(in srgb, var(--t3pc-c) 9%, var(--sidebar-row-active, #1c2634)) !important;
}
`);

    // Active Chat Pane (#5 without inline project badge inside composer)
    // + project-tinted user message bubbles + Nightly-compatible project Send button
    out.push(`
[data-chat-column][data-t3-pc-proj] {
  --message-surface: var(--t3pc-bubble);
}
[data-chat-column][data-t3-pc-proj] header[data-chat-header="true"]::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2.5px;
  background: linear-gradient(90deg, rgba(var(--t3pc-rgb), 0.95) 0%, rgba(var(--t3pc-rgb), 0.45) 65%, transparent 100%);
  pointer-events: none;
  z-index: 20;
}
[data-chat-column][data-t3-pc-proj] header[data-chat-header="true"] [data-slot="workspace-breadcrumb-text"] {
  color: color-mix(in srgb, var(--t3pc-c) 72%, #ffffff) !important;
}
[data-chat-column][data-t3-pc-proj] [data-user-message-bubble].bg-message,
[data-chat-column][data-t3-pc-proj] [data-message-role="user"] .bg-message {
  background-color: var(--t3pc-bubble) !important;
  box-shadow: inset 0 0 0 1px rgba(var(--t3pc-rgb), 0.26), inset 0 1px 0 rgba(var(--t3pc-rgb), 0.12) !important;
}
[data-chat-column][data-t3-pc-proj] [data-user-message-bubble].bg-message a:not(.chat-markdown-file-link, :has([data-slot="context-chip-label"]), [data-markdown-image-link]),
[data-chat-column][data-t3-pc-proj] [data-message-role="user"] .bg-message a:not(.chat-markdown-file-link, :has([data-slot="context-chip-label"]), [data-markdown-image-link]) {
  color: color-mix(in srgb, var(--t3pc-c) 12%, #ffffff) !important;
  text-decoration: underline !important;
  text-decoration-color: rgba(255, 255, 255, 0.48) !important;
  text-decoration-thickness: 1px !important;
  text-underline-offset: 3px !important;
}
[data-chat-column][data-t3-pc-proj] [data-user-message-bubble].bg-message a:not(.chat-markdown-file-link, :has([data-slot="context-chip-label"]), [data-markdown-image-link]):hover,
[data-chat-column][data-t3-pc-proj] [data-message-role="user"] .bg-message a:not(.chat-markdown-file-link, :has([data-slot="context-chip-label"]), [data-markdown-image-link]):hover {
  color: #ffffff !important;
  text-decoration-color: rgba(255, 255, 255, 0.90) !important;
  background-image: none !important;
}
[data-chat-column][data-t3-pc-proj] [data-chat-composer-main-surface="true"] {
  --chat-composer-outline: rgba(var(--t3pc-rgb), 0.50) !important;
  --chat-composer-highlight: rgba(var(--t3pc-rgb), 0.28) !important;
}
[data-chat-column][data-t3-pc-proj] [data-chat-composer-surface="true"] {
  box-shadow: inset 0 0 0 1px rgba(var(--t3pc-rgb), 0.50), inset 0 1px 0 rgba(var(--t3pc-rgb), 0.28) !important;
}
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[type="submit"] > span.pointer-events-none.absolute.inset-0,
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[aria-label="Resume thread"] > span.pointer-events-none.absolute.inset-0 {
  opacity: 0 !important;
}
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[type="submit"],
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[aria-label="Resume thread"],
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[data-chat-composer-transition-actions="true"],
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button.bg-message-action:not([aria-label*="Stop" i]):not([aria-label*="Cancel" i]):not([aria-label*="Interrupt" i]) {
  background: linear-gradient(180deg, color-mix(in srgb, var(--t3pc-c) 86%, #ffffff) 0%, var(--t3pc-c) 58%, color-mix(in srgb, var(--t3pc-c) 86%, #000000) 100%) !important;
  color: var(--t3pc-fg) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 2px 10px rgba(var(--t3pc-rgb), 0.34) !important;
}
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[type="submit"]:hover:not(:disabled),
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[aria-label="Resume thread"]:hover:not(:disabled),
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[data-chat-composer-transition-actions="true"]:hover:not(:disabled),
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button.bg-message-action:not([aria-label*="Stop" i]):not([aria-label*="Cancel" i]):not([aria-label*="Interrupt" i]):hover:not(:disabled) {
  filter: brightness(1.08) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.36), 0 3px 14px rgba(var(--t3pc-rgb), 0.46) !important;
}
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[type="submit"]:disabled,
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[aria-label="Resume thread"]:disabled,
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button[data-chat-composer-transition-actions="true"]:disabled,
[data-chat-column][data-t3-pc-proj] [data-chat-composer-form="true"] button.bg-message-action:not([aria-label*="Stop" i]):not([aria-label*="Cancel" i]):not([aria-label*="Interrupt" i]):disabled {
  opacity: 0.56 !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16) !important;
}
`);

    return out.join('\n');
  }

  function applyStyles(activeKeys) {
    let styleEl = document.getElementById(STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      document.head.appendChild(styleEl);
    }
    const nextCss = buildStyles(activeKeys);
    if (styleEl.textContent !== nextCss) {
      styleEl.textContent = nextCss;
    }
  }

  function sync() {
    const activeKeys = new Set();

    // 1. Stamp sidebar rows
    const rows = document.querySelectorAll('[data-sidebar-row]');
    let activeSidebarKey = null;
    for (const row of rows) {
      if (row.hasAttribute('aria-expanded')) continue;
      if ((row.getAttribute('data-sidebar-row') || '').endsWith(':more')) continue;
      const proj = readProjectFromFiber(row);
      const id = getProjectIdentity(proj);
      if (!id) {
        setAttrIfDiff(row, 'data-t3-pc-proj', null);
        continue;
      }
      resolveColorForElement(id.key, row);
      setAttrIfDiff(row, 'data-t3-pc-proj', id.key);
      activeKeys.add(id.key);
      if (row.getAttribute('aria-current') === 'page') {
        activeSidebarKey = id.key;
      }
    }

    // 2. Stamp main chat column(s)
    const chatCols = document.querySelectorAll('[data-chat-column="true"]');
    for (const col of chatCols) {
      const hdr = col.querySelector('header[data-chat-header="true"]');
      const crumbText = hdr ? hdr.querySelector('[data-slot="workspace-breadcrumb-text"]') : null;
      const nav = hdr ? hdr.querySelector('nav') : null;
      const proj =
        (crumbText && readProjectFromFiber(crumbText)) ||
        (nav && readProjectFromFiber(nav)) ||
        (hdr && readProjectFromFiber(hdr)) ||
        readProjectFromFiber(col);
      let key = null;
      if (proj) {
        const id = getProjectIdentity(proj);
        if (id) {
          resolveColorForElement(id.key, (crumbText && crumbText.parentElement) || nav || hdr);
          key = id.key;
        }
      } else if (activeSidebarKey) {
        key = activeSidebarKey;
      }
      setAttrIfDiff(col, 'data-t3-pc-proj', key);
      if (key) activeKeys.add(key);
    }

    applyStyles(activeKeys);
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

  function start() {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', start, { once: true });
      return;
    }
    loadStoredCache();
    const observer = new MutationObserver(() => scheduleSync());
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-current']
    });
    scheduleSync();
  }

  start();
})();
