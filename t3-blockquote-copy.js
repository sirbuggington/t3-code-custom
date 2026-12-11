(() => {
  'use strict';

  if (window.__t3BlockquoteCopyInstalled) return;
  window.__t3BlockquoteCopyInstalled = true;

  const STYLE_ID = 't3-blockquote-copy-style';
  const MIN_CHARS = 12;

  const COPY_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
  const CHECK_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
/* ==========================================================================
   1-Click Copy Card for Assistant Quote Blocks (Option C)
   ========================================================================== */
[data-message-role="assistant"] .chat-markdown blockquote[data-t3-bq-card="1"] {
  position: relative;
  margin: 0.72rem 0 !important;
  padding: 0 !important;
  padding-inline-start: 0 !important;
  border-radius: 10px !important;
  border: 1px solid color-mix(in srgb, var(--border, #3a4e68) 68%, transparent) !important;
  border-inline-start: 1px solid color-mix(in srgb, var(--border, #3a4e68) 68%, transparent) !important;
  background: color-mix(in srgb, var(--card, #1d2736) 76%, transparent) !important;
  overflow: hidden;
  transition: border-color 150ms ease, background-color 150ms ease;
}

.dark [data-message-role="assistant"] .chat-markdown blockquote[data-t3-bq-card="1"] {
  background: color-mix(in srgb, var(--card, #1d2736) 72%, rgba(10, 16, 26, 0.25)) !important;
  border-color: color-mix(in srgb, var(--border, #3a4e68) 65%, transparent) !important;
  border-inline-start-color: color-mix(in srgb, var(--border, #3a4e68) 65%, transparent) !important;
}

[data-message-role="assistant"] .chat-markdown blockquote[data-t3-bq-card="1"]:hover {
  border-color: color-mix(in srgb, var(--border, #4a6280) 88%, transparent) !important;
  border-inline-start-color: color-mix(in srgb, var(--border, #4a6280) 88%, transparent) !important;
}

/* Header bar inside card */
blockquote[data-t3-bq-card="1"] > .t3-bq-hdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px 6px 13px;
  background: color-mix(in srgb, var(--secondary, #243143) 56%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--border, #3a4e68) 46%, transparent);
  user-select: none;
  -webkit-user-select: none;
  margin: 0 !important;
}

blockquote[data-t3-bq-card="1"] > .t3-bq-hdr .t3-bq-hdr-lbl {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted-foreground, #8ea3bb);
  letter-spacing: 0.01em;
  line-height: 1.2;
}

blockquote[data-t3-bq-card="1"] > .t3-bq-hdr .t3-bq-copy-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 8.5px;
  border-radius: 7px;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 560;
  line-height: 1;
  cursor: pointer;
  border: 1px solid color-mix(in srgb, var(--border, #435974) 70%, transparent);
  background: color-mix(in srgb, var(--card, #1d2735) 82%, transparent);
  color: color-mix(in srgb, var(--foreground, #e8f1fb) 86%, transparent);
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, transform 110ms ease;
}

blockquote[data-t3-bq-card="1"] > .t3-bq-hdr .t3-bq-copy-btn:hover {
  background: color-mix(in srgb, var(--accent, #5ea8e6) 18%, var(--secondary, #29384b));
  border-color: color-mix(in srgb, var(--accent, #5ea8e6) 46%, transparent);
  color: var(--foreground, #ffffff);
}

blockquote[data-t3-bq-card="1"] > .t3-bq-hdr .t3-bq-copy-btn:active {
  transform: scale(0.96);
}

blockquote[data-t3-bq-card="1"] > .t3-bq-hdr .t3-bq-copy-btn svg {
  width: 12.5px;
  height: 12.5px;
  flex-shrink: 0;
}

blockquote[data-t3-bq-card="1"] > .t3-bq-hdr .t3-bq-copy-btn[data-copied="1"] {
  color: #86efac !important;
  border-color: rgba(52, 211, 153, 0.44) !important;
  background: rgba(52, 211, 153, 0.14) !important;
}

/* Inner body spacing without reparenting React children */
[data-message-role="assistant"] .chat-markdown blockquote[data-t3-bq-card="1"] > :not(.t3-bq-hdr) {
  margin-inline: 14px !important;
}

[data-message-role="assistant"] .chat-markdown blockquote[data-t3-bq-card="1"] > .t3-bq-hdr + * {
  margin-top: 11px !important;
}

[data-message-role="assistant"] .chat-markdown blockquote[data-t3-bq-card="1"] > :last-child:not(.t3-bq-hdr) {
  margin-bottom: 12px !important;
}
`;
    (document.head || document.documentElement).appendChild(style);
  }

  function isUiNode(node) {
    return (
      node instanceof Element &&
      (node.hasAttribute('data-t3-bq-ui') || node.classList.contains('t3-bq-hdr'))
    );
  }

  function getQuoteTextLength(bq) {
    let total = 0;
    for (const child of bq.childNodes) {
      if (isUiNode(child)) continue;
      total += (child.textContent || '').trim().length;
      if (total >= MIN_CHARS) return total;
    }
    return total;
  }

  function pickHeaderLabel(bq) {
    const prev = bq.previousElementSibling;
    const prevText = prev ? (prev.textContent || '').trim() : '';
    if (prevText && prevText.length <= 140) {
      if (/\b(paste|prompt|ask|tell|say|instruct|give|handoff|hand off)\b/i.test(prevText)) {
        return 'Copyable prompt';
      }
      if (/\b(reply|respond|send|message|draft|email|dm|text|copy|post|tweet|caption)\b/i.test(prevText)) {
        return 'Copyable message';
      }
      if (prevText.endsWith(':')) {
        return 'Copyable prompt';
      }
    }
    return 'Quote';
  }

  function wrapInlineCode(raw) {
    const text = String(raw || '');
    if (!text) return '';
    if (text.includes('`')) {
      return `\`\` ${text} \`\``;
    }
    return `\`${text}\``;
  }

  function serializeInline(node) {
    if (!node || isUiNode(node)) return '';
    if (node.nodeType === Node.TEXT_NODE) {
      return node.nodeValue || '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node;
    const tag = el.tagName;

    if (
      el.hasAttribute('hidden') ||
      tag === 'SCRIPT' ||
      tag === 'STYLE' ||
      tag === 'TEMPLATE' ||
      tag === 'NOSCRIPT'
    ) {
      return '';
    }

    if (el.matches('[data-markdown-math]')) {
      const mathCopy = el.getAttribute('data-markdown-copy');
      if (mathCopy !== null) return mathCopy.trim();
    }

    if (tag === 'BR') return '\n';

    if (tag === 'CODE') {
      if (el.closest('pre')) return el.textContent || '';
      return wrapInlineCode(el.textContent || '');
    }

    if (tag === 'A') {
      const mdCopy = el.getAttribute('data-markdown-copy');
      if (mdCopy !== null) return mdCopy;
      const inner = Array.from(el.childNodes).map(serializeInline).join('').trim();
      const href = (el.getAttribute('href') || '').trim();
      if (
        href &&
        /^https?:\/\//i.test(href) &&
        !el.classList.contains('chat-markdown-file-link') &&
        inner &&
        inner !== href
      ) {
        return `[${inner}](${href})`;
      }
      return inner || href;
    }

    if (tag === 'SVG' || el.getAttribute('aria-hidden') === 'true') {
      return '';
    }

    let out = '';
    for (const child of el.childNodes) {
      out += serializeInline(child);
    }
    return out;
  }

  function serializeListItem(li, prefix, indent) {
    const inlineParts = [];
    const subBlocks = [];
    let currentInline = '';

    const flushInline = () => {
      const cleaned = currentInline.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
      if (cleaned) inlineParts.push(cleaned);
      currentInline = '';
    };

    for (const child of li.childNodes) {
      if (isUiNode(child)) continue;
      if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = child.tagName;
        if (tag === 'OL' || tag === 'UL') {
          flushInline();
          const nested = serializeList(child, indent + '  ');
          if (nested) subBlocks.push(nested);
          continue;
        }
        if (tag === 'P' || tag === 'DIV' || tag === 'PRE' || tag === 'BLOCKQUOTE') {
          flushInline();
          const blk = serializeBlock(child, indent + '  ');
          if (blk) {
            if (inlineParts.length === 0 && tag === 'P') {
              inlineParts.push(blk);
            } else {
              subBlocks.push(blk);
            }
          }
          continue;
        }
      }
      currentInline += serializeInline(child);
    }
    flushInline();

    const firstLine = inlineParts.join('\n' + indent + '  ');
    const lines = [`${indent}${prefix}${firstLine}`];
    for (const sub of subBlocks) {
      lines.push(sub);
    }
    return lines.join('\n');
  }

  function serializeList(listEl, indent) {
    const isOrdered = listEl.tagName === 'OL';
    let index = isOrdered ? parseInt(listEl.getAttribute('start') || '1', 10) : 1;
    if (!Number.isFinite(index)) index = 1;
    const out = [];
    for (const child of listEl.children) {
      if (child.tagName !== 'LI') continue;
      const prefix = isOrdered ? `${index++}. ` : '- ';
      out.push(serializeListItem(child, prefix, indent));
    }
    return out.join('\n');
  }

  function serializeBlock(node, indent) {
    if (!node || isUiNode(node)) return '';
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.nodeValue || '').replace(/[ \t]+/g, ' ').trim();
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node;
    const tag = el.tagName;

    if (tag === 'OL' || tag === 'UL') {
      return serializeList(el, indent);
    }

    if (tag === 'PRE') {
      const codeEl = el.querySelector('code') || el;
      const codeBlock = el.closest('.chat-markdown-codeblock');
      const lang = (codeBlock && codeBlock.getAttribute('data-language')) || '';
      const raw = (codeEl.textContent || '').replace(/\n$/, '');
      return `\`\`\`${lang}\n${raw}\n\`\`\``;
    }

    if (tag === 'DIV' && el.classList.contains('chat-markdown-codeblock')) {
      const pre = el.querySelector('pre');
      if (pre) return serializeBlock(pre, indent);
    }

    if (tag === 'BLOCKQUOTE') {
      const inner = serializeContainer(el, '');
      return inner
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n');
    }

    if (tag === 'HR') return '---';

    if (/^H[1-6]$/.test(tag)) {
      const txt = serializeInline(el).replace(/[ \t]+/g, ' ').trim();
      return txt;
    }

    if (tag === 'P' || tag === 'DIV') {
      // Check if DIV wraps block elements
      const hasBlocks = Array.from(el.children).some((c) =>
        /^(P|OL|UL|PRE|BLOCKQUOTE|DIV|H[1-6]|TABLE|HR)$/.test(c.tagName)
      );
      if (tag === 'DIV' && hasBlocks) {
        return serializeContainer(el, indent);
      }
      const txt = serializeInline(el)
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n[ \t]+/g, '\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
      return txt;
    }

    return serializeInline(el).replace(/[ \t]+/g, ' ').trim();
  }

  function serializeContainer(container, indent) {
    const blocks = [];
    for (const child of container.childNodes) {
      if (isUiNode(child)) continue;
      if (child.nodeType === Node.TEXT_NODE && !(child.nodeValue || '').trim()) continue;
      const part = serializeBlock(child, indent);
      if (part) blocks.push(part);
    }
    return blocks
      .join('\n\n')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async function copyText(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function enhanceBlockquote(bq) {
    if (!bq || !bq.isConnected) return;
    if (bq.parentElement && bq.parentElement.closest('blockquote')) return;
    if (bq.closest('.composer-tiptap, [contenteditable="true"], [data-markdown-details]')) return;
    if (getQuoteTextLength(bq) < MIN_CHARS) return;

    let hdr = bq.querySelector(':scope > .t3-bq-hdr');
    if (!hdr) {
      hdr = document.createElement('div');
      hdr.className = 't3-bq-hdr';
      hdr.setAttribute('data-t3-bq-ui', '1');
      hdr.setAttribute('data-thread-find-ignore', '');

      const lbl = document.createElement('span');
      lbl.className = 't3-bq-hdr-lbl';
      lbl.setAttribute('aria-hidden', 'true');
      lbl.textContent = pickHeaderLabel(bq);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 't3-bq-copy-btn';
      btn.setAttribute('data-t3-bq-ui', '1');
      btn.setAttribute('aria-label', 'Copy quote');
      btn.innerHTML = `${COPY_SVG}<span>Copy</span>`;

      let resetTimer = null;
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const text = serializeContainer(bq, '');
        const ok = await copyText(text);
        if (!ok) return;
        btn.setAttribute('data-copied', '1');
        btn.innerHTML = `${CHECK_SVG}<span>Copied</span>`;
        if (resetTimer) window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(() => {
          resetTimer = null;
          btn.removeAttribute('data-copied');
          btn.innerHTML = `${COPY_SVG}<span>Copy</span>`;
        }, 1500);
      });

      hdr.appendChild(lbl);
      hdr.appendChild(btn);
      bq.insertBefore(hdr, bq.firstChild);
    } else if (bq.firstElementChild !== hdr) {
      bq.insertBefore(hdr, bq.firstChild);
    }

    if (bq.getAttribute('data-t3-bq-card') !== '1') {
      bq.setAttribute('data-t3-bq-card', '1');
    }
  }

  function scanBlockquotes() {
    ensureStyles();
    const nodes = document.querySelectorAll('[data-message-role="assistant"] .chat-markdown blockquote');
    for (const bq of nodes) {
      enhanceBlockquote(bq);
    }
  }

  let rafId = 0;
  function scheduleScan() {
    if (rafId) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      try {
        scanBlockquotes();
      } catch {}
    });
  }

  const mo = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type !== 'childList') continue;
      if (m.target instanceof Element && m.target.closest('.t3-bq-hdr')) continue;
      if (
        m.addedNodes.length > 0 ||
        (m.target instanceof Element && m.target.matches('blockquote[data-t3-bq-card="1"]'))
      ) {
        scheduleScan();
        return;
      }
    }
  });

  if (document.body) {
    mo.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleScan, { once: true });
  } else {
    scheduleScan();
  }
})();
