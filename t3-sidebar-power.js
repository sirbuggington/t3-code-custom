(() => {
  'use strict';

  if (window.__t3SidebarPowerInstalled) return;
  window.__t3SidebarPowerInstalled = true;

  const STYLE_ID = 't3-sidebar-power-style';
  const CLIENT_SETTINGS_KEY = 't3code:client-settings:v1';
  const COLOR_CACHE_KEY = 't3:project-colors:v1';
  const WORK_OPEN_KEY = 't3:sidebar-power:work-open';
  const UNREAD_OPEN_KEY = 't3:sidebar-power:unread-open';
  const UNREAD_SUBMODE_KEY = 't3:sidebar-power:unread-submode';
  const LOCAL_UNREAD_KEY = 't3:sidebar-power:local-unread';
  const POPUP_TTL_MS = 10000;
  const HYDRATION_GRACE_MS = 2800;

  const FALLBACK_PALETTE = [
    '#d4a24c', '#29bfb2', '#10b981', '#6366f1', '#e07a5f',
    '#38bdf8', '#a78bfa', '#f472b6', '#f59e0b', '#22d3ee'
  ];

  const ICONS = {
    recent: `<svg class="t3-sg-mico t3-sg-mico-recent" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/></svg>`,
    folder: `<svg class="t3-sg-mico t3-sg-mico-folder" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
    workingDashed: `<span class="t3-ring" aria-hidden="true"></span>`,
    waitingDotDashed: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.1 2.18a9.93 9.93 0 0 1 3.8 0"/><path d="M17.6 3.71a9.95 9.95 0 0 1 2.69 2.7"/><path d="M21.82 10.1a9.93 9.93 0 0 1 0 3.8"/><path d="M20.29 17.6a9.95 9.95 0 0 1-2.7 2.69"/><path d="M13.9 21.82a9.94 9.94 0 0 1-3.8 0"/><path d="M6.4 20.29a9.95 9.95 0 0 1-2.69-2.7"/><path d="M2.18 13.9a9.93 9.93 0 0 1 0-3.8"/><path d="M3.71 6.4a9.95 9.95 0 0 1 2.7-2.69"/><circle cx="12" cy="12" r="1"/></svg>`,
    approval: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M9.1 9a3 3 0 0 1 5.82 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>`,
    input: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>`,
    request: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>`,
    connection: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 5 3-3"/><path d="m2 22 3-3"/><path d="M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z"/><path d="M7.5 13.5 10 11"/><path d="M10.5 16.5 13 14"/><path d="m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z"/></svg>`,
    failed: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`,
    doneCircle: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>`,
    bot: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>`,
    replyArrow: `<svg class="t3-sg-uico t3-sg-uico-reply" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>`,
    replyTiny: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>`,
    desktop: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>`,
    laptop: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2 19h20"/></svg>`,
    macMini: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="8" rx="3"/><circle cx="17" cy="12" r="1.2" fill="currentColor" stroke="none"/></svg>`,
    check: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`,
    clock: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>`,
    close: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`
  };

  const envMaskUri = (shapes) =>
    'url("data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`
    ) +
    '")';
  const MAC_MINI_MASK_URI = envMaskUri('<rect x="3" y="8" width="18" height="8" rx="3"/><circle cx="17" cy="12" r="1.2" fill="#000" stroke="none"/>');
  const LAPTOP_MASK_URI = envMaskUri('<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2 19h20"/>');
  const DESKTOP_MASK_URI = envMaskUri('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>');

  // Persistent caches of real cloned T3 DOM icons so Working / Done cards stay 100% authentic even when folders are collapsed
  const projIconHtmlCache = new Map();
  const envIconHtmlCache = new Map();
  const provIconHtmlByThread = new Map();
  const provIconHtmlByInstance = new Map();
  const provIconHtmlByFamily = new Map();
  let cachedRouter = null;
  let cachedOnThreadActivate = null;
  let cachedOnContextMenu = null;
  let cachedContextMenuRef = null;
  let cachedOnSettle = null;
  let cachedSettleRef = null;
  let cachedOnSnooze = null;
  let sidebarTimestampFormat;
  let cachedSnoozeRef = null;
  let activeSnoozeMenu = null;
  const optimisticSettledUntil = new Map();

  // Exact T3 Code built-in provider icons as fallback when a provider has no visible row to clone yet
  const FALLBACK_PROVIDER_SVGS = {
    codex: `<svg class="size-3.5 opacity-70 fill-current" viewBox="100 100 411 411" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M252.794 108.802C289.191 99.0484 326.265 110.305 351.148 135.135C385.113 126.072 422.85 134.862 449.492 161.505C476.136 188.149 484.925 225.888 475.862 259.85V259.854C500.696 284.735 511.95 321.81 502.198 358.207C492.447 394.602 464.161 421.084 430.215 430.217C421.083 464.162 394.603 492.448 358.206 502.199C321.812 511.951 284.734 500.693 259.852 475.864C225.887 484.927 188.15 476.137 161.507 449.495C134.864 422.851 126.073 385.111 135.136 351.149C110.304 326.266 99.0496 289.192 108.801 252.795C118.552 216.4 146.84 189.918 180.784 180.785C189.917 146.841 216.396 118.553 252.794 108.802ZM374.292 407.145C374.292 411.271 372.092 415.086 368.517 417.148L283.723 466.102C302.487 480.585 327.555 486.459 352.217 479.852C386.997 470.532 410.068 439.312 410.555 405.006V317.717C410.555 315.08 409.125 312.621 406.843 311.303L374.292 292.509V407.145ZM251.868 415.897C248.296 417.959 243.893 417.959 240.317 415.897L155.526 366.942C152.366 390.436 159.811 415.08 177.866 433.136H177.863C203.325 458.594 241.896 462.962 271.85 446.232L347.449 402.586C349.735 401.268 351.148 398.8 351.148 396.163V358.579L251.868 415.897ZM368.602 220.628C366.319 219.309 363.474 219.318 361.191 220.637L328.641 239.431L427.921 296.749C431.496 298.811 433.697 302.627 433.697 306.752V404.661C455.622 395.654 473.244 376.881 479.851 352.218C489.169 317.442 473.668 281.85 444.201 264.274L368.602 220.628ZM177.303 206.34C155.377 215.348 137.756 234.122 131.148 258.783C121.832 293.561 137.331 329.153 166.799 346.727L242.398 390.373C244.68 391.692 247.525 391.684 249.807 390.366L282.357 371.572L183.078 314.253C179.504 312.189 177.303 308.375 177.303 304.251V206.34ZM259.849 279.145V331.858L305.5 358.213L351.15 331.858V279.145L305.5 252.789L259.849 279.145ZM327.276 144.9C308.512 130.418 283.445 124.543 258.782 131.15C224.002 140.471 200.931 171.691 200.445 205.995V293.286C200.445 295.923 201.875 298.381 204.158 299.7L236.707 318.493V203.856C236.707 199.731 238.909 195.916 242.483 193.853L327.276 144.9ZM433.137 177.867C407.675 152.407 369.103 148.038 339.149 164.769L263.55 208.415C261.265 209.734 259.852 212.202 259.852 214.838V252.423L359.132 195.105C362.703 193.041 367.108 193.041 370.682 195.105L455.473 244.06C458.635 220.567 451.189 195.922 433.135 177.867H433.137Z"/></svg>`,
    claude: `<svg class="size-3.5 opacity-80" viewBox="0 0 256 257" aria-hidden="true"><path fill="#d97757" d="m50.228 170.321 50.357-28.257.843-2.463-.843-1.361h-2.462l-8.426-.518-28.775-.778-24.952-1.037-24.175-1.296-6.092-1.297L0 125.796l.583-3.759 5.12-3.434 7.324.648 16.202 1.101 24.304 1.685 17.629 1.037 26.118 2.722h4.148l.583-1.685-1.426-1.037-1.101-1.037-25.147-17.045-27.22-18.017-14.258-10.37-7.713-5.25-3.888-4.925-1.685-10.758 7-7.713 9.397.649 2.398.648 9.527 7.323 20.35 15.75L94.817 91.9l3.889 3.24 1.555-1.102.195-.777-1.75-2.917-14.453-26.118-15.425-26.572-6.87-11.018-1.814-6.61c-.648-2.723-1.102-4.991-1.102-7.778l7.972-10.823L71.42 0 82.05 1.426l4.472 3.888 6.61 15.101 10.694 23.786 16.591 32.34 4.861 9.592 2.592 8.879.973 2.722h1.685v-1.556l1.36-18.211 2.528-22.36 2.463-28.776.843-8.1 4.018-9.722 7.971-5.25 6.222 2.981 5.12 7.324-.713 4.73-3.046 19.768-5.962 30.98-3.889 20.739h2.268l2.593-2.593 10.499-13.934 17.628-22.036 7.778-8.749 9.073-9.657 5.833-4.601h11.018l8.1 12.055-3.628 12.443-11.342 14.388-9.398 12.184-13.48 18.147-8.426 14.518.778 1.166 2.01-.194 30.46-6.481 16.462-2.982 19.637-3.37 8.88 4.148.971 4.213-3.5 8.62-20.998 5.184-24.628 4.926-36.682 8.685-.454.324.519.648 16.526 1.555 7.065.389h17.304l32.21 2.398 8.426 5.574 5.055 6.805-.843 5.184-12.962 6.611-17.498-4.148-40.83-9.721-14-3.5h-1.944v1.167l11.666 11.406 21.387 19.314 26.767 24.887 1.36 6.157-3.434 4.86-3.63-.518-23.526-17.693-9.073-7.972-20.545-17.304h-1.36v1.814l4.73 6.935 25.017 37.59 1.296 11.536-1.814 3.76-6.481 2.268-7.13-1.297-14.647-20.544-15.1-23.138-12.185-20.739-1.49.843-7.194 77.448-3.37 3.953-7.778 2.981-6.48-4.925-3.436-7.972 3.435-15.749 4.148-20.544 3.37-16.333 3.046-20.285 1.815-6.74-.13-.454-1.49.194-15.295 20.999-23.267 31.433-18.406 19.702-4.407 1.75-7.648-3.954.713-7.064 4.277-6.286 25.47-32.405 15.36-20.092 9.917-11.6-.065-1.686h-.583L44.07 198.125l-12.055 1.555-5.185-4.86.648-7.972 2.463-2.593 20.35-13.999-.064.065Z"/></svg>`,
    antigravity: `<svg class="size-3.5 opacity-85" viewBox="0 0 128 128" fill="none" aria-hidden="true"><image href="data:image/png;base64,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" width="128" height="128"/></svg>`
  };

  // Runtime state
  const bootTime = Date.now();
  let seededStatuses = false;
  const prevStatusByKey = new Map();
  let cachedGroupedSetting = null;
  let cachedProjectSortOrder = 'updated_at';
  let lastSettingPollAt = 0;
  let prevIsGrouped = null;
  let pendingCollapseOnProjectEnter = false;

  // Working drawer open state (closed by default for clean grouped view)
  let workingOpen = false;
  try {
    workingOpen = sessionStorage.getItem(WORK_OPEN_KEY) === '1';
  } catch {}

  // True persistent Unread / Unreplied toggle:
  // - unreadFilterOpen: whether the Unread/Unreplied tab is currently open
  // - unreadSubMode: 'unread' | 'unreplied' (stays on whichever you toggle until you toggle it back!)
  let unreadFilterOpen = false;
  let unreadSubMode = 'unread';
  try {
    const savedOpen = sessionStorage.getItem(UNREAD_OPEN_KEY);
    if (savedOpen === '1' || savedOpen === 'unread' || savedOpen === 'unreplied') unreadFilterOpen = true;
    const savedSub = sessionStorage.getItem(UNREAD_SUBMODE_KEY);
    if (savedSub === 'unreplied' || savedOpen === 'unreplied') unreadSubMode = 'unreplied';
  } catch {}
  let lastRenderedUnreadMode = null;

  // Unread threads detected via live working -> ready completion transitions
  const localUnreadMap = new Map(); // threadKey -> completedAtMs
  try {
    const saved = JSON.parse(sessionStorage.getItem(LOCAL_UNREAD_KEY) || '{}');
    if (saved && typeof saved === 'object') {
      for (const [k, v] of Object.entries(saved)) {
        if (typeof v === 'number' && Number.isFinite(v)) localUnreadMap.set(k, v);
      }
    }
  } catch {}

  // Active 10-second completion pop-up cards: array of { key, thread, projInfo, envLabel, remainingMs, paused, el, fading }
  const donePopups = [];
  let lastTraySignature = '';
  let lastWorkSignature = '';
  let lastUnreadSignature = '';
  let pinnedUnreadKey = null;
  let lastDoneKeysSig = '';
  let optimisticActiveKey = null;
  let optimisticActiveUntil = 0;
  let seenInitialActiveThread = false;
  let lastAutoFocusThreadKey = null;
  let composerFocusGen = 0;

  // Animation state (prevents re-animating on background 1.5s syncs, enables smooth open/close & tab swaps)
  let workCloseTimer = null;
  let listEnterTimer = null;
  let wasWorkingRenderedOpen = false;
  let wasUnreadRenderedOpen = false;
  const prevRenderedWorkKeys = new Set();
  const prevRenderedUnreadKeys = new Set();
  let pendingSwapDir = 'none'; // 'to-unread' | 'to-working' | 'none'
  let lastPillThumb = { visible: false, kind: null, left: -1, width: -1 };

  function persistLocalUnread() {
    try {
      const obj = {};
      for (const [k, v] of localUnreadMap.entries()) obj[k] = v;
      sessionStorage.setItem(LOCAL_UNREAD_KEY, JSON.stringify(obj));
    } catch {}
  }

  function setWorkingOpen(val) {
    const next = !!val;
    const wasUnread = unreadFilterOpen;
    workingOpen = next;
    if (workingOpen) {
      if (wasUnread) {
        pendingSwapDir = 'to-working';
        wasWorkingRenderedOpen = false;
        prevRenderedWorkKeys.clear();
      }
      unreadFilterOpen = false;
      pinnedUnreadKey = null;
      if (workCloseTimer) {
        clearTimeout(workCloseTimer);
        workCloseTimer = null;
      }
    }
    try {
      sessionStorage.setItem(WORK_OPEN_KEY, workingOpen ? '1' : '0');
      sessionStorage.setItem(UNREAD_OPEN_KEY, unreadFilterOpen ? '1' : '0');
    } catch {}
    lastWorkSignature = '';
    lastUnreadSignature = '';
    scheduleSync();
  }

  function setUnreadFilterOpen(openVal, subModeOverride) {
    const nextOpen = !!openVal;
    const prevOpen = unreadFilterOpen;
    const prevSub = unreadSubMode;
    if (subModeOverride === 'unread' || subModeOverride === 'unreplied') {
      unreadSubMode = subModeOverride;
    }
    if (nextOpen) {
      if (!prevOpen) {
        pendingSwapDir = workingOpen ? 'to-unread' : 'none';
        wasWorkingRenderedOpen = false;
        prevRenderedWorkKeys.clear();
      } else if (prevSub !== unreadSubMode) {
        pendingSwapDir = unreadSubMode === 'unreplied' ? 'to-unreplied' : 'to-unread-sub';
        prevRenderedUnreadKeys.clear();
      }
    }
    unreadFilterOpen = nextOpen;
    if (!unreadFilterOpen || unreadSubMode !== 'unread') pinnedUnreadKey = null;
    try {
      sessionStorage.setItem(UNREAD_OPEN_KEY, unreadFilterOpen ? '1' : '0');
      sessionStorage.setItem(UNREAD_SUBMODE_KEY, unreadSubMode);
    } catch {}
    lastUnreadSignature = '';
    lastWorkSignature = '';
    scheduleSync();
  }

  function handleUnreadPillClick() {
    if (!unreadFilterOpen) {
      setUnreadFilterOpen(true);
    } else {
      setUnreadFilterOpen(true, unreadSubMode === 'unread' ? 'unreplied' : 'unread');
    }
  }

  function pulseNativeListEnter(sidebarEl) {
    const ul = sidebarEl && sidebarEl.querySelector('[data-sidebar="content"] ul[role="presentation"]');
    if (!ul) return;
    if (listEnterTimer) {
      clearTimeout(listEnterTimer);
      listEnterTimer = null;
    }
    ul.removeAttribute('data-t3-sg-list-enter');
    void ul.offsetWidth;
    ul.setAttribute('data-t3-sg-list-enter', '1');
    listEnterTimer = window.setTimeout(() => {
      ul.removeAttribute('data-t3-sg-list-enter');
      listEnterTimer = null;
    }, 240);
  }

  function slug(str) {
    return String(str || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || '';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    if (!/^[0-9a-f]{6}$/i.test(full)) return null;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function readProjectColor(proj, saved = window.t3SavedProjectIcon?.(proj)) {
    if (!proj) return null;
    const title = String(proj.title || proj.displayName || '').trim();
    if (proj.isScratch || !title || title.toLowerCase() === 'no project') return null;
    if (saved?.color) return saved.color;
    const repoKey = proj.repositoryIdentity && proj.repositoryIdentity.canonicalKey;
    const key = slug(repoKey || title || proj.id);
    if (!key || key === 'no-project') return null;
    try {
      const cache = JSON.parse(localStorage.getItem(COLOR_CACHE_KEY) || '{}');
      if (cache && cache[key] && cache[key].hex && cache[key].rgb) {
        return { hex: cache[key].hex, rgb: cache[key].rgb };
      }
    } catch {}
    let hash = 2166136261;
    for (let i = 0; i < key.length; i++) {
      hash ^= key.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const hex = FALLBACK_PALETTE[(hash >>> 0) % FALLBACK_PALETTE.length];
    const rgb = hexToRgb(hex) || [130, 170, 210];
    return { hex, rgb: `${rgb[0]}, ${rgb[1]}, ${rgb[2]}` };
  }

  function monogramForTitle(title) {
    const raw = String(title || '').trim();
    const words = raw.replace(/[^A-Za-z0-9\s]+/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return (words[0] ? words[0][0] : 'P').toUpperCase();
  }

  let disabledOldWorkingShelf = false;

  // --- Client Settings (Native T3 Grouped Projects / Boring Sidebar + Disable Old Bottom Working Shelf) ---
  function pollGroupedSetting() {
    const now = Date.now();
    if (now - lastSettingPollAt < 900 && cachedGroupedSetting !== null && disabledOldWorkingShelf) return;
    lastSettingPollAt = now;
    const bridge = window.desktopBridge;
    if (bridge && typeof bridge.getClientSettings === 'function') {
      bridge.getClientSettings().then((s) => {
        if (s && typeof s === 'object') {
          if (typeof s.sidebarProjectSortOrder === 'string') {
            cachedProjectSortOrder = s.sidebarProjectSortOrder;
          }
          const next = !!s.boringSidebarEnabled;
          if (cachedGroupedSetting !== next) {
            cachedGroupedSetting = next;
            scheduleSync();
          }
          // Turn off T3's built-in bottom Working shelf so our top Working section replaces it cleanly
          if (!disabledOldWorkingShelf) {
            disabledOldWorkingShelf = true;
            if (s.sidebarWorkingShelfEnabled !== false && typeof bridge.setClientSettings === 'function') {
              bridge.setClientSettings({ ...s, sidebarWorkingShelfEnabled: false }).then(() => {
                window.dispatchEvent(new StorageEvent('storage', { key: CLIENT_SETTINGS_KEY }));
              }).catch(() => {});
            }
          }
        }
      }).catch(() => {});
    } else {
      try {
        const s = JSON.parse(localStorage.getItem(CLIENT_SETTINGS_KEY) || '{}') || {};
        if (typeof s.sidebarProjectSortOrder === 'string') {
          cachedProjectSortOrder = s.sidebarProjectSortOrder;
        }
        cachedGroupedSetting = !!s.boringSidebarEnabled;
        if (!disabledOldWorkingShelf) {
          disabledOldWorkingShelf = true;
          if (s.sidebarWorkingShelfEnabled !== false) {
            s.sidebarWorkingShelfEnabled = false;
            const raw = JSON.stringify(s);
            localStorage.setItem(CLIENT_SETTINGS_KEY, raw);
            window.dispatchEvent(new StorageEvent('storage', { key: CLIENT_SETTINGS_KEY, newValue: raw }));
            window.dispatchEvent(new CustomEvent('t3code:local_storage_change', { detail: { key: CLIENT_SETTINGS_KEY } }));
          }
        }
      } catch {}
    }
  }

  async function toggleNativeGroupedMode(currentGrouped) {
    const nextVal = !currentGrouped;
    if (nextVal) pendingCollapseOnProjectEnter = true;
    cachedGroupedSetting = nextVal;
    const bridge = window.desktopBridge;
    try {
      if (bridge && typeof bridge.getClientSettings === 'function' && typeof bridge.setClientSettings === 'function') {
        const cur = (await bridge.getClientSettings()) || {};
        await bridge.setClientSettings({ ...cur, boringSidebarEnabled: nextVal });
        // Triggers T3's own Tvt(t4n) client-settings refresh listener -> immediate live React re-render
        window.dispatchEvent(new StorageEvent('storage', { key: CLIENT_SETTINGS_KEY }));
      } else {
        let cur = {};
        try { cur = JSON.parse(localStorage.getItem(CLIENT_SETTINGS_KEY) || '{}') || {}; } catch {}
        cur.boringSidebarEnabled = nextVal;
        const raw = JSON.stringify(cur);
        localStorage.setItem(CLIENT_SETTINGS_KEY, raw);
        window.dispatchEvent(new StorageEvent('storage', { key: CLIENT_SETTINGS_KEY, newValue: raw }));
        window.dispatchEvent(new CustomEvent('t3code:local_storage_change', { detail: { key: CLIENT_SETTINGS_KEY } }));
      }
    } catch (err) {
      console.error('[t3-sidebar-power] Failed toggling grouped projects:', err);
    }
    const sb = document.querySelector('[data-app-sidebar]');
    if (sb) {
      requestAnimationFrame(() => pulseNativeListEnter(sb));
    }
    scheduleSync();
  }

  // --- Exact T3 Code Thread Status & Unread Logic (matching collapsible.js Kj / qj / Gj) ---
  function threadKey(t) {
    return `${t.environmentId}:${t.id}`;
  }

  function maxIso(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    const da = Date.parse(a);
    const db = Date.parse(b);
    if (Number.isNaN(da)) return b;
    if (Number.isNaN(db)) return a;
    return da >= db ? a : b;
  }

  function getConnectionPhaseStatus(t) {
    if (!t || !t.connectionPhase) return null;
    const rt = t.runtime || null;
    const activeRt =
      (rt && (rt.status === 'preparing' || rt.status === 'queued' || rt.status === 'starting' || rt.status === 'running' || rt.status === 'waiting')) ||
      (rt && rt.status === 'idle' && Array.isArray(t.pendingBackgroundTasks) && t.pendingBackgroundTasks.length > 0);
    if (!activeRt) return null;
    switch (t.connectionPhase) {
      case 'connecting':
        return 'connecting';
      case 'reconnecting':
        return 'reconnecting';
      case 'available':
      case 'offline':
      case 'error':
      case 'unsupported':
        return 'offline';
      default:
        return null;
    }
  }

  function getThreadStatus(t) {
    if (!t) return 'ready';
    if (t.hasPendingApprovals || t.pendingSubagentRequest === 'approval') return 'approval';
    if (t.hasPendingUserInput || t.pendingSubagentRequest === 'user_input') return 'input';
    if ((t.pendingGuestMessageCount || 0) > 0) return 'request';
    const connStatus = getConnectionPhaseStatus(t);
    if (connStatus) return connStatus;
    const rt = t.runtime || null;
    if (rt) {
      if (rt.status === 'running' && t.blockedOnThreadWait === true) return 'waiting';
      if (rt.status === 'preparing') return 'preparing';
      if (rt.status === 'queued' || rt.status === 'starting' || rt.status === 'running' || rt.status === 'waiting') {
        return 'working';
      }
      if (rt.status === 'idle') return 'waiting';
      if (rt.status === 'failed') {
        return rt.lastErrorClass === 'usage_limit' ? 'limited' : 'failed';
      }
    }
    if (t.remoteWorking) return 'working';
    // T3 marks an otherwise ready thread for attention until the denied run is seen.
    if (t.source?.latestRunPermissionDenied === true) {
      const completed = Date.parse(t.latestRun?.completedAt ?? '');
      if (!(Date.parse(t.lastVisitedAt ?? '') >= completed)) return 'denied';
    }
    return 'ready';
  }

  const needsUserStatus = (status) =>
    status === 'approval' || status === 'input' || status === 'request' || status === 'denied';

  function isActiveWorkingStatus(status) {
    return (
      status === 'working' ||
      status === 'preparing' ||
      status === 'waiting' ||
      needsUserStatus(status) ||
      status === 'connecting' ||
      status === 'reconnecting' ||
      status === 'offline'
    );
  }

  // Snapshot before the native action removes the row. CSS order differs from
  // DOM order. Include offscreen rows in the scroll area, but not hidden rows.
  window.t3SettleOrder = (current) => {
    const sidebar = document.querySelector('[data-app-sidebar]');
    if (!sidebar) return;
    const attr = sidebar.matches('[data-t3-sg-unread-only="1"]')
      ? 'data-t3-sg-unread-key' : 'data-thread-item';
    const rows = [];
    for (const el of sidebar.querySelectorAll(`[${attr}]`)) {
      const { top, height } = el.getBoundingClientRect();
      if (height > 0) rows.push({ key: el.getAttribute(attr), top });
    }
    const keys = rows.sort((a, b) => a.top - b.top).map(row => row.key);
    return keys.includes(current) ? keys : undefined;
  };

  // Settling or snoozing the open thread skips these when it picks the next one.
  window.t3ThreadBusy = (t) => isActiveWorkingStatus(getThreadStatus(t));

  function isRunningStatus(status) {
    return status === 'working' || status === 'preparing' || status === 'waiting';
  }

  // Exact match to T3's ECt (v1) + XY/OCt elapsed run timer
  function getActivityStartedAtMs(t) {
    if (!t) return null;
    const parseIso = (iso) => {
      if (iso == null) return null;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) ? ms : null;
    };
    const rt = t.runtime || null;
    if (rt && rt.activityStartedAt !== undefined) {
      return parseIso(rt.activityStartedAt);
    }
    const lr = t.latestRun || null;
    if (lr && lr.completedAt === null && rt && lr.runId === rt.activeRunId) {
      return parseIso(lr.startedAt) ?? parseIso(lr.requestedAt);
    }
    return null;
  }

  function getStatusTimerStartMs(t, status) {
    if (!t) return null;
    if (status === 'preparing' || status === 'working') {
      return getActivityStartedAtMs(t);
    }
    if (status === 'waiting') {
      const iso = t.latestRun && t.latestRun.completedAt;
      if (!iso) return null;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) ? ms : null;
    }
    return null;
  }

  function formatElapsedNative(ms) {
    const secs = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
    if (secs < 60) return `${secs}s`;
    const mins = Math.floor(secs / 60);
    if (mins < 60) return `${mins}m`;
    return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  }

  function tickWorkingTimers() {
    if (!workingOpen) return;
    const nodes = document.querySelectorAll('[data-t3-sg-work-drawer="1"] [data-t3-sg-timer-start]');
    if (nodes.length === 0) return;
    const now = Date.now();
    for (const el of nodes) {
      const startMs = Number(el.getAttribute('data-t3-sg-timer-start'));
      if (!Number.isFinite(startMs)) continue;
      const txt = formatElapsedNative(now - startMs);
      if (el.textContent !== txt) el.textContent = txt;
    }
  }

  const ACTIVE_SECTIONS = new Set(['pinned', 'active', 'working']);
  const ALL_SECTIONS = new Set(['pinned', 'active', 'working', 'snoozed', 'settled']);

  function isSettledOrExcluded(t, sectionByThreadKey) {
    if (!t || t.archivedAt != null) return true;
    const tk = threadKey(t);
    const optUntil = optimisticSettledUntil.get(tk);
    if (optUntil) {
      if (Date.now() < optUntil) return true;
      optimisticSettledUntil.delete(tk);
    }
    if (t.settledOverride === 'settled' || t.settled === true) return true;
    // Forks have a parent too, but T3 lists them as independent threads.
    if (t.lineage?.sideChat || t.lineage?.workflowStep || t.lineage?.relationshipToParent === 'subagent') return true;
    if (sectionByThreadKey && sectionByThreadKey.size > 0) {
      const sec = sectionByThreadKey.get(tk);
      if (!sec || !ACTIVE_SECTIONS.has(sec)) return true;
    } else if (t.snoozedUntil != null) {
      const untilMs = Date.parse(t.snoozedUntil);
      if (!Number.isNaN(untilMs) && untilMs > Date.now()) return true;
    }
    return false;
  }

  function isThreadUnreplied(t, status, sectionByThreadKey) {
    if (!t || isSettledOrExcluded(t, sectionByThreadKey)) return false;
    if (isActiveWorkingStatus(status)) return false;
    if (status === 'failed' || status === 'limited') return false;

    const lvm = t.latestVisibleMessage || (t.source && t.source.latestVisibleMessage) || null;
    if (lvm && typeof lvm === 'object' && lvm.role && lvm.role !== 'assistant') {
      return false;
    }

    const userAuthMs = t.latestUserAuthoredMessageAt ? Date.parse(t.latestUserAuthoredMessageAt) : NaN;
    const userMsgMs = t.latestUserMessageAt ? Date.parse(t.latestUserMessageAt) : NaN;
    const latestUserMs = Math.max(
      Number.isFinite(userAuthMs) ? userAuthMs : 0,
      Number.isFinite(userMsgMs) ? userMsgMs : 0
    );

    const lr = t.latestRun || null;
    if (lr) {
      if (lr.status !== 'completed' || !lr.completedAt) return false;
      const completedMs = Date.parse(lr.completedAt);
      if (!Number.isFinite(completedMs)) return false;
      return completedMs >= latestUserMs;
    }

    if (lvm && lvm.role === 'assistant') {
      const lvmMs = lvm.updatedAt ? Date.parse(lvm.updatedAt) : NaN;
      if (Number.isFinite(lvmMs) && latestUserMs > 0) return lvmMs >= latestUserMs;
      return true;
    }
    return false;
  }

  // Stable sort timestamp for Working drawer: matches T3 native working sort (last human-authored message),
  // so background subagent wakes / intermediate turn completions never make working cards jump around.
  function getWorkingSortMs(t) {
    if (!t) return 0;
    const authored =
      t.latestUserAuthoredMessageAt !== undefined
        ? t.latestUserAuthoredMessageAt
        : (t.latestRun && t.latestRun.requestedAt);
    const aMs = authored ? Date.parse(authored) : 0;
    const cMs = t.createdAt ? Date.parse(t.createdAt) : 0;
    const best = Math.max(Number.isFinite(aMs) ? aMs : 0, Number.isFinite(cMs) ? cMs : 0);
    if (best > 0) return best;
    return getLastMessageMs(t);
  }

  // Exact timestamp of last message sent (by user OR completed agent reply),
  // ignoring live streaming updatedAt churn and background subagent wake churn while working.
  function getLastMessageMs(t) {
    if (!t) return 0;
    const working = isActiveWorkingStatus(getThreadStatus(t));
    const hasAuthored = t.latestUserAuthoredMessageAt != null;
    let best = 0;
    const cands = [
      t.latestUserAuthoredMessageAt,
      hasAuthored ? null : t.latestUserMessageAt,
      hasAuthored ? null : (t.latestRun && t.latestRun.requestedAt),
      working ? null : (t.latestRun && t.latestRun.completedAt)
    ];
    for (const iso of cands) {
      if (!iso) continue;
      const ms = Date.parse(iso);
      if (Number.isFinite(ms) && ms > best) best = ms;
    }
    if (best === 0 && Array.isArray(t.messages) && t.messages.length > 0) {
      for (let i = t.messages.length - 1; i >= Math.max(0, t.messages.length - 6); i--) {
        const m = t.messages[i];
        if (m && (m.role === 'user' || m.role === 'assistant') && m.createdAt) {
          const ms = Date.parse(m.createdAt);
          if (Number.isFinite(ms) && ms > best) best = ms;
        }
      }
    }
    if (best === 0) {
      const fb = Date.parse(t.createdAt || t.updatedAt || '');
      if (Number.isFinite(fb)) best = fb;
    }
    return best;
  }

  function formatRelativeShort(ms) {
    if (!ms || !Number.isFinite(ms)) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 60) return 'now';
    const min = Math.floor(diffSec / 60);
    if (min < 60) return `${min}m`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h`;
    const d = Math.floor(hr / 24);
    return `${d}d`;
  }

  function isThreadUnread(t, visitedMap, activeThreadKey, sectionByThreadKey) {
    if (isSettledOrExcluded(t, sectionByThreadKey)) return false;
    const key = threadKey(t);
    if (key === activeThreadKey) return false;

    const status = getThreadStatus(t);
    if (isRunningStatus(status)) return false;

    // 1. Check live completion transition tracker
    const localDoneMs = localUnreadMap.get(key);
    const lastVisIso = maxIso(t.lastVisitedAt, visitedMap ? visitedMap[key] : null);
    const lastVisMs = lastVisIso ? Date.parse(lastVisIso) : NaN;
    if (localDoneMs != null) {
      if (!Number.isNaN(lastVisMs) && lastVisMs >= localDoneMs) {
        localUnreadMap.delete(key);
        persistLocalUnread();
      } else {
        return true;
      }
    }

    // 2. Check T3's native latestRun.completedAt > lastVisitedAt (Gj)
    const run = t.latestRun || null;
    if (!run || !run.completedAt || run.status === 'interrupted' || run.status === 'cancelled') {
      return false;
    }
    const compMs = Date.parse(run.completedAt);
    if (Number.isNaN(compMs) || !lastVisIso) return false;
    return Number.isNaN(lastVisMs) ? true : compMs > lastVisMs;
  }

  // --- React Fiber Inspection (Duck-Typed & Update-Proof) ---
  function getFiber(el) {
    if (!el) return null;
    const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$'));
    return k ? el[k] : null;
  }

  function resolveCommittedChainLocal(start) {
    if (!start) return null;
    const up = [];
    let cur = start;
    let hostRoot = null;
    while (cur && up.length < 512) {
      up.push(cur);
      if (cur.tag === 3 && cur.stateNode && cur.stateNode.current) {
        hostRoot = cur.stateNode.current;
        break;
      }
      cur = cur.return;
    }
    if (!hostRoot) return null;
    const chain = [hostRoot];
    let parent = hostRoot;
    for (let i = up.length - 2; i >= 0; i--) {
      const a = up[i];
      const b = a.alternate;
      let matched = null;
      if (parent.child === a) {
        matched = a;
      } else if (b && parent.child === b) {
        matched = b;
      } else {
        let steps = 0;
        for (let ch = parent.child; ch && steps++ < 10000; ch = ch.sibling) {
          if (ch === a || (b && ch === b)) {
            matched = ch;
            break;
          }
        }
      }
      if (!matched) return null;
      chain.push(matched);
      parent = matched;
    }
    chain.reverse();
    return chain;
  }

  function committedAncestors(el, maxDepth = 64) {
    if (!el || !el.isConnected) return [];
    const fiber = getFiber(el);
    if (!fiber) return [];
    if (typeof window.t3CurrentFiberChain === 'function') {
      const shared = window.t3CurrentFiberChain(fiber);
      if (Array.isArray(shared) && shared.length > 0) {
        return shared.length > maxDepth ? shared.slice(0, maxDepth) : shared;
      }
    }
    const chain =
      resolveCommittedChainLocal(fiber) ||
      (fiber.alternate ? resolveCommittedChainLocal(fiber.alternate) : null);
    if (chain) return chain.length > maxDepth ? chain.slice(0, maxDepth) : chain;
    const out = [];
    let cur = fiber;
    while (cur && out.length < maxDepth) {
      out.push(cur);
      cur = cur.return;
    }
    return out;
  }

  function isRouterObj(cand) {
    return !!(cand && typeof cand === 'object' && typeof cand.navigate === 'function' && typeof cand.buildLocation === 'function');
  }

  function findRouter(sidebarEl) {
    if (isRouterObj(cachedRouter)) return cachedRouter;
    let f = getFiber(sidebarEl);
    for (let i = 0; i < 500 && f; i++) {
      const props = f.memoizedProps;
      if (props && typeof props === 'object') {
        const cand = props.value || props.router;
        if (isRouterObj(cand)) {
          cachedRouter = cand;
          return cand;
        }
      }
      const mcData = f.updateQueue && f.updateQueue.memoCache && f.updateQueue.memoCache.data;
      if (Array.isArray(mcData)) {
        for (const chunk of mcData) {
          if (!Array.isArray(chunk)) continue;
          for (let j = 0; j < chunk.length; j++) {
            if (isRouterObj(chunk[j])) {
              cachedRouter = chunk[j];
              return chunk[j];
            }
          }
        }
      }
      f = f.return;
    }
    return null;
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

  function getActiveThreadKeyFromLocation(router, sidebarEl) {
    let liveKey = null;
    // 1. From live TanStack router pathname (works for both browser & hash history)
    if (router && router.state && router.state.location) {
      liveKey = parseThreadKeyFromPath(router.state.location.pathname);
    }
    // 2. From browser location pathname or hash
    if (!liveKey) liveKey = parseThreadKeyFromPath(window.location.hash);
    if (!liveKey) liveKey = parseThreadKeyFromPath(window.location.pathname);
    // 3. From active sidebar row (both fiber and data-sidebar-row attribute)
    if (!liveKey) {
      const activeRow = sidebarEl ? sidebarEl.querySelector('[data-sidebar-row][aria-current="page"]') : null;
      if (activeRow) {
        for (const cur of committedAncestors(activeRow, 18)) {
          const p = cur.memoizedProps;
          if (p && p.thread && p.thread.id && p.thread.environmentId) {
            liveKey = threadKey(p.thread);
            break;
          }
        }
        if (!liveKey) {
          const attr = activeRow.getAttribute('data-sidebar-row') || '';
          if (attr.includes(':') && !attr.startsWith('folder:') && !attr.startsWith('draft:')) {
            liveKey = attr;
          }
        }
      }
    }
    // 4. From active chat column fiber (works even when the thread's folder is collapsed)
    if (!liveKey) {
      const chatCol = document.querySelector('[data-chat-column="true"]');
      if (chatCol) {
        for (const cur of committedAncestors(chatCol, 28)) {
          const p = cur.memoizedProps;
          if (p && typeof p === 'object') {
            if (p.thread && p.thread.id && p.thread.environmentId) { liveKey = threadKey(p.thread); break; }
            if (typeof p.threadId === 'string' && typeof p.environmentId === 'string') {
              liveKey = `${p.environmentId}:${p.threadId}`;
              break;
            }
          }
        }
      }
    }
    // Honor optimistic key briefly right after clicking a Working/Done card until router settles
    if (optimisticActiveKey) {
      if (liveKey === optimisticActiveKey || Date.now() >= optimisticActiveUntil) {
        optimisticActiveKey = null;
      } else {
        return optimisticActiveKey;
      }
    }
    return liveKey;
  }

  function looksLikeThread(obj) {
    return (
      obj &&
      typeof obj === 'object' &&
      typeof obj.id === 'string' &&
      typeof obj.environmentId === 'string' &&
      ('projectId' in obj || 'latestRun' in obj || 'runtime' in obj)
    );
  }

  function looksLikeProject(obj) {
    return (
      obj &&
      typeof obj === 'object' &&
      typeof obj.id === 'string' &&
      ('title' in obj || 'workspaceRoot' in obj || 'isScratch' in obj)
    );
  }

  function looksLikeProjectGroup(obj) {
    return (
      obj &&
      typeof obj === 'object' &&
      typeof obj.projectKey === 'string' &&
      Array.isArray(obj.memberProjects)
    );
  }

  function looksLikeVisitedMap(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || obj instanceof Map || obj instanceof Set) return false;
    const keys = Object.keys(obj);
    if (keys.length === 0) return false;
    let hits = 0;
    for (let i = 0; i < Math.min(keys.length, 5); i++) {
      const k = keys[i];
      const v = obj[k];
      if (k.includes(':') && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) hits++;
    }
    return hits > 0;
  }

  function looksLikeProjectFolderEntry(obj) {
    return (
      obj &&
      typeof obj === 'object' &&
      looksLikeProjectGroup(obj.group) &&
      Array.isArray(obj.threads) &&
      Array.isArray(obj.hiddenThreads)
    );
  }

  function threadFreshnessMs(t) {
    if (!t) return 0;
    let best = 0;
    const cands = [
      t.updatedAt,
      t.source && t.source.updatedAt,
      t.latestRun && t.latestRun.completedAt,
      t.latestRun && t.latestRun.startedAt,
      t.latestRun && t.latestRun.requestedAt,
      t.runtime && t.runtime.activityStartedAt,
      t.latestUserAuthoredMessageAt,
      t.latestUserMessageAt,
      t.pendingUserInputAt
    ];
    for (const iso of cands) {
      if (!iso) continue;
      const ms = Date.parse(iso);
      if (Number.isFinite(ms) && ms > best) best = ms;
    }
    return best;
  }

  function extractSidebarData(sidebarEl) {
    const threadsByKey = new Map();
    const authoritativeThreadKeys = new Set();
    const projectByKey = new Map();
    const projectGroupByKey = new Map();
    const folderThreadsByProjKey = new Map();
    const sectionByThreadKey = new Map();
    let hasAuthoritativeSections = false;
    const envLabelById = new Map();
    const visitedMap = {};
    let boringEnabledFromFiber = null;
    const iconSrcByProjKey = new Map();

    function mergeThread(t, authoritative = false) {
      if (!looksLikeThread(t)) return;
      const k = threadKey(t);
      const prev = threadsByKey.get(k);
      if (!prev) {
        threadsByKey.set(k, t);
        if (authoritative) authoritativeThreadKeys.add(k);
        return;
      }
      if (authoritative) {
        if (!authoritativeThreadKeys.has(k) || threadFreshnessMs(t) >= threadFreshnessMs(prev)) {
          threadsByKey.set(k, t);
        }
        authoritativeThreadKeys.add(k);
        return;
      }
      if (authoritativeThreadKeys.has(k)) return;
      if (threadFreshnessMs(t) > threadFreshnessMs(prev)) {
        threadsByKey.set(k, t);
      }
    }

    function recordFolderThreads(projKey, list, authoritative = false) {
      if (!projKey || !Array.isArray(list)) return;
      let map = folderThreadsByProjKey.get(projKey);
      if (!map) {
        map = new Map();
        folderThreadsByProjKey.set(projKey, map);
      }
      for (const t of list) {
        if (looksLikeThread(t)) {
          const k = threadKey(t);
          const prev = map.get(k);
          if (!prev || authoritative || threadFreshnessMs(t) > threadFreshnessMs(prev)) {
            map.set(k, t);
          }
          mergeThread(t, authoritative);
        }
      }
    }

    function inspectCandidateValue(val, authoritative = false) {
      if (!val || typeof val !== 'object') return;
      if (Array.isArray(val)) {
        if (val.length === 0) return;
        const first = val[0];
        if (looksLikeProjectFolderEntry(first)) {
          for (const entry of val) {
            if (!looksLikeProjectFolderEntry(entry)) continue;
            const g = entry.group;
            projectGroupByKey.set(g.projectKey, g);
            for (const mp of g.memberProjects) {
              if (looksLikeProject(mp) && mp.environmentId) {
                projectByKey.set(`${mp.environmentId}:${mp.id}`, mp);
                if (typeof mp.environmentLabel === 'string' && mp.environmentLabel) {
                  envLabelById.set(mp.environmentId, mp.environmentLabel);
                }
              }
            }
            recordFolderThreads(g.projectKey, entry.threads, authoritative);
            recordFolderThreads(g.projectKey, entry.hiddenThreads, authoritative);
          }
        } else if (looksLikeThread(first)) {
          for (const t of val) {
            if (looksLikeThread(t)) mergeThread(t, authoritative);
          }
        } else if (looksLikeProjectGroup(first)) {
          for (const g of val) {
            if (looksLikeProjectGroup(g)) {
              projectGroupByKey.set(g.projectKey, g);
              for (const mp of g.memberProjects) {
                if (looksLikeProject(mp) && mp.environmentId) {
                  projectByKey.set(`${mp.environmentId}:${mp.id}`, mp);
                  if (typeof mp.environmentLabel === 'string' && mp.environmentLabel) {
                    envLabelById.set(mp.environmentId, mp.environmentLabel);
                  }
                }
              }
            }
          }
        } else if (looksLikeProject(first)) {
          for (const pr of val) {
            if (looksLikeProject(pr) && pr.environmentId) {
              projectByKey.set(`${pr.environmentId}:${pr.id}`, pr);
            }
          }
        }
      } else if (val instanceof Map) {
        if (val.size === 0) return;
        const firstEntry = val.entries().next().value;
        if (!firstEntry) return;
        const [k, v] = firstEntry;
        if (typeof k === 'string' && typeof v === 'string' && k.includes(':') && ALL_SECTIONS.has(v)) {
          // Vse sectionByThreadKey Map (<envId>:<threadId> -> 'pinned'|'active'|'working'|'snoozed'|'settled')
          let allValid = true;
          let checked = 0;
          for (const [, sv] of val.entries()) {
            if (typeof sv !== 'string' || !ALL_SECTIONS.has(sv)) { allValid = false; break; }
            if (++checked > 15) break;
          }
          if (allValid && (authoritative || (!hasAuthoritativeSections && val.size >= sectionByThreadKey.size))) {
            sectionByThreadKey.clear();
            for (const [sk, sv] of val.entries()) sectionByThreadKey.set(sk, sv);
            if (authoritative) hasAuthoritativeSections = true;
          }
        } else if (typeof k === 'string' && looksLikeProject(v)) {
          for (const [pk, pv] of val.entries()) {
            if (looksLikeProject(pv)) projectByKey.set(pk, pv);
          }
        } else if (typeof k === 'string' && looksLikeThread(v)) {
          for (const [, tv] of val.entries()) {
            if (looksLikeThread(tv)) mergeThread(tv, authoritative);
          }
        } else if (typeof k === 'string' && typeof v === 'string' && !k.includes(':') && v.length > 0 && v.length < 80) {
          // Possible environmentLabelById Map
          let allStr = true;
          let count = 0;
          for (const [ek, ev] of val.entries()) {
            if (typeof ek !== 'string' || typeof ev !== 'string') { allStr = false; break; }
            if (++count > 20) break;
          }
          if (allStr) {
            for (const [ek, ev] of val.entries()) {
              if (!envLabelById.has(ek)) envLabelById.set(ek, ev);
            }
          }
        }
      } else if (looksLikeVisitedMap(val)) {
        for (const [k, v] of Object.entries(val)) {
          visitedMap[k] = maxIso(visitedMap[k], v);
        }
      }
    }

    function inspectSlotObject(slot) {
      if (!slot || typeof slot !== 'object') return;
      const isAuthoritativeSde =
        slot.sectionByThreadKey instanceof Map && slot.threadByKey instanceof Map;
      if (isAuthoritativeSde) {
        if (Array.isArray(slot.visibleThreads)) inspectCandidateValue(slot.visibleThreads, true);
        if (Array.isArray(slot.searchableThreads)) inspectCandidateValue(slot.searchableThreads, true);
        if (Array.isArray(slot.projectFolders)) inspectCandidateValue(slot.projectFolders, true);
        inspectCandidateValue(slot.threadByKey, true);
        inspectCandidateValue(slot.sectionByThreadKey, true);
        return;
      }
      inspectCandidateValue(slot, false);
      if (slot.threads && Array.isArray(slot.threads)) inspectCandidateValue(slot.threads, false);
      if (slot.projectFolders && Array.isArray(slot.projectFolders)) inspectCandidateValue(slot.projectFolders, false);
      if (slot.sectionByThreadKey instanceof Map) inspectCandidateValue(slot.sectionByThreadKey, false);
      if (slot.projectByKey instanceof Map) inspectCandidateValue(slot.projectByKey, false);
      if (slot.environmentLabelById instanceof Map) inspectCandidateValue(slot.environmentLabelById, false);
      if (slot.projectGroups && Array.isArray(slot.projectGroups)) inspectCandidateValue(slot.projectGroups, false);
      if (isRouterObj(slot)) cachedRouter = slot;
      if (typeof slot.boringSidebarEnabled === 'boolean') {
        boringEnabledFromFiber = slot.boringSidebarEnabled;
      }
    }

    // 1. Walk committed ancestors of sidebar content and scan React hooks + React 19 memoCache
    const contentEl = sidebarEl.querySelector('[data-sidebar="content"]') || sidebarEl;
    const contentChain = committedAncestors(contentEl, 24);
    for (let depth = 0; depth < contentChain.length; depth++) {
      const f = contentChain[depth];
      // React 19 Compiler cache lives on fiber.updateQueue.memoCache.data
      const mcData = f.updateQueue && f.updateQueue.memoCache && f.updateQueue.memoCache.data;
      if (Array.isArray(mcData)) {
        for (const chunk of mcData) {
          if (!Array.isArray(chunk)) continue;
          for (let i = 0; i < chunk.length; i++) {
            inspectSlotObject(chunk[i]);
          }
        }
      }
      if (f.memoizedState) {
        let hook = f.memoizedState;
        let steps = 0;
        while (hook && steps++ < 150) {
          const ms = hook.memoizedState;
          if (Array.isArray(ms) && ms.length > 80) {
            for (let i = 0; i < ms.length; i++) {
              inspectSlotObject(ms[i]);
            }
          } else if (ms && typeof ms === 'object') {
            if (typeof ms.current === 'function' && (!cachedContextMenuRef || !cachedSettleRef || !cachedSnoozeRef)) {
              try {
                const src = Function.prototype.toString.call(ms.current);
                if (!cachedContextMenuRef && src.includes('contextMenu.show') && src.includes('snooze:')) {
                  cachedContextMenuRef = ms;
                }
                if (
                  !cachedSettleRef &&
                  (src.includes('Failed to settle thread') || (src.includes('coSettlingKeys') && src.includes('settle')))
                ) {
                  cachedSettleRef = ms;
                }
                if (!cachedSnoozeRef && src.includes('Failed to snooze thread')) {
                  cachedSnoozeRef = ms;
                }
              } catch {}
            }
            inspectSlotObject(ms);
            if (ms.current && typeof ms.current === 'object') inspectSlotObject(ms.current);
          }
          hook = hook.next;
        }
      }
      if (threadsByKey.size > 0 && projectByKey.size > 0 && depth > 3 && Object.keys(visitedMap).length > 0) {
        break;
      }
    }

    function providerFamilyForThread(t) {
      const ms = (t && t.modelSelection) || {};
      const s = `${(t && t.runtime && t.runtime.providerInstanceId) || ''} ${ms.instanceId || ''} ${ms.provider || ''} ${ms.model || ''}`.toLowerCase();
      if (s.includes('antigravity') || s.includes('gemini')) return 'antigravity';
      if (s.includes('claude')) return 'claude';
      if (s.includes('codex') || s.includes('openai') || s.includes('gpt')) return 'codex';
      return '';
    }

    function cloneProjectIconFrom(el) {
      if (!el) return '';
      const mono = el.querySelector('[data-slot="project-monogram"]');
      if (mono) return mono.outerHTML;
      const img = el.querySelector('img');
      if (img && (img.currentSrc || img.src)) return img.outerHTML;
      const first = el.firstElementChild;
      if (first && (first.tagName === 'SVG' || first.tagName === 'svg' || first.querySelector('svg, img'))) {
        if (!first.classList.contains('truncate')) return first.outerHTML;
      }
      return '';
    }

    function captureRowIcons(row, thread) {
      if (!row || !thread) return;
      // 1. Environment icon (<span role="img" aria-label="Parker's MacBook Pro"><svg>...</svg></span>)
      const envRoleEl = row.querySelector('[role="img"][aria-label]');
      if (envRoleEl) {
        const svg = envRoleEl.querySelector('svg');
        if (svg) {
          envIconHtmlCache.set(thread.environmentId, svg.outerHTML);
        }
      }
      // 2. Real provider icon span rendered by Vie/J_ (trailing inline-flex shrink-0 items-center with svg/img, not role="img" and not inside status-slot)
      const candidates = row.querySelectorAll('span.relative.isolate, span.inline-flex.shrink-0.items-center');
      let provSpan = null;
      for (const sp of candidates) {
        if (sp.getAttribute('role') === 'img') continue;
        if (sp.closest('[class*="sidebar-status-slot"]')) continue;
        if (sp.closest('button')) continue;
        if (sp.querySelector('[data-slot="project-monogram"]')) continue;
        if (sp.querySelector('svg, img')) provSpan = sp;
      }
      if (provSpan) {
        const html = provSpan.outerHTML;
        const tk = threadKey(thread);
        provIconHtmlByThread.set(tk, html);
        const inst = (thread.runtime && thread.runtime.providerInstanceId) || (thread.modelSelection && thread.modelSelection.instanceId);
        if (inst) provIconHtmlByInstance.set(String(inst), html);
        const fam = providerFamilyForThread(thread);
        if (fam) provIconHtmlByFamily.set(fam, html);
      }
    }

    // 2. Scan mounted project folder headers (Ose) for collapsed hiddenThreads, group info, icons, and visitedMap
    const folderBtns = sidebarEl.querySelectorAll('button[data-sidebar-row^="folder:"]');
    for (const btn of folderBtns) {
      const img = btn.querySelector('img');
      const imgSrc = img ? (img.currentSrc || img.src || '') : '';
      const clonedProjIcon = cloneProjectIconFrom(btn);
      for (const cur of committedAncestors(btn, 18)) {
        const p = cur.memoizedProps;
        if (p && p.group && looksLikeProjectGroup(p.group)) {
          projectGroupByKey.set(p.group.projectKey, p.group);
          if (imgSrc) iconSrcByProjKey.set(p.group.projectKey, imgSrc);
          if (clonedProjIcon) projIconHtmlCache.set(p.group.projectKey, clonedProjIcon);
          for (const mp of p.group.memberProjects) {
            if (looksLikeProject(mp) && mp.environmentId) {
              const pk = `${mp.environmentId}:${mp.id}`;
              projectByKey.set(pk, mp);
              if (typeof mp.environmentLabel === 'string' && mp.environmentLabel) {
                envLabelById.set(mp.environmentId, mp.environmentLabel);
              }
              if (imgSrc) iconSrcByProjKey.set(pk, imgSrc);
              if (clonedProjIcon) projIconHtmlCache.set(pk, clonedProjIcon);
            }
          }
          if (Array.isArray(p.hiddenThreads)) {
            recordFolderThreads(p.group.projectKey, p.hiddenThreads, true);
          }
          // Check Ose's own hooks for threadLastVisitedAtById (ah(kse))
          let hk = cur.memoizedState;
          let hs = 0;
          while (hk && hs++ < 20) {
            if (looksLikeVisitedMap(hk.memoizedState)) {
              for (const [k, v] of Object.entries(hk.memoizedState)) {
                visitedMap[k] = maxIso(visitedMap[k], v);
              }
            }
            hk = hk.next;
          }
          break;
        }
      }
    }

    // 3. Scan visible thread rows for any extra icons, projects, env labels, or threads
    const rowEls = sidebarEl.querySelectorAll('[data-sidebar-row]');
    for (const row of rowEls) {
      if (row.hasAttribute('aria-expanded')) continue;
      if ((row.getAttribute('data-sidebar-row') || '').endsWith(':more')) continue;
      const img = row.querySelector('img');
      const imgSrc = img ? (img.currentSrc || img.src || '') : '';
      for (const cur of committedAncestors(row, 20)) {
        const p = cur.memoizedProps;
        if (p && typeof p === 'object') {
          if (looksLikeThread(p.thread)) {
            mergeThread(p.thread, true);
            if (typeof p.onThreadActivate === 'function') {
              cachedOnThreadActivate = p.onThreadActivate;
            }
            if (typeof p.onContextMenu === 'function') {
              cachedOnContextMenu = p.onContextMenu;
            }
            if (typeof p.onSettle === 'function') {
              cachedOnSettle = p.onSettle;
            }
            if (typeof p.onSnooze === 'function') {
              sidebarTimestampFormat = p.timestampFormat;
              cachedOnSnooze = p.onSnooze;
            }
            captureRowIcons(row, p.thread);
            const navParent = row.getAttribute('data-sidebar-parent') || '';
            if (navParent.startsWith('folder:')) {
              recordFolderThreads(navParent.slice(7), [p.thread], true);
            }
            if (p.environmentLabel && typeof p.environmentLabel === 'string') {
              envLabelById.set(p.thread.environmentId, p.environmentLabel);
            }
          }
          if (looksLikeProject(p.project) && p.project.environmentId) {
            const pk = `${p.project.environmentId}:${p.project.id}`;
            projectByKey.set(pk, p.project);
            if (imgSrc && !iconSrcByProjKey.has(pk)) iconSrcByProjKey.set(pk, imgSrc);
            const mono = row.querySelector('[data-slot="project-monogram"]');
            if (mono && !projIconHtmlCache.has(pk)) projIconHtmlCache.set(pk, mono.outerHTML);
            else if (img && !projIconHtmlCache.has(pk)) projIconHtmlCache.set(pk, img.outerHTML);
          }
          if (p.thread && p.project) break;
        }
      }
    }

    return {
      threads: Array.from(threadsByKey.values()),
      threadsByKey,
      projectByKey,
      projectGroupByKey,
      folderThreadsByProjKey,
      sectionByThreadKey,
      envLabelById,
      visitedMap,
      iconSrcByProjKey,
      isGrouped: folderBtns.length > 0 ? true : (boringEnabledFromFiber !== null ? boringEnabledFromFiber : !!cachedGroupedSetting)
    };
  }

  function openNativeThreadContextMenu(thread, e, sidebarEl) {
    if (!thread || !e) return;
    e.preventDefault();
    e.stopPropagation();

    const ref = { environmentId: thread.environmentId, threadId: thread.id };
    const pos = { x: e.clientX, y: e.clientY };

    // Prefer T3's live Ao handler (works for every thread, even inside collapsed folders!)
    let handler = typeof cachedOnContextMenu === 'function'
      ? cachedOnContextMenu
      : (cachedContextMenuRef && typeof cachedContextMenuRef.current === 'function' ? cachedContextMenuRef.current : null);

    // On-demand scan of fce hooks if handler wasn't cached yet
    if (!handler && sidebarEl) {
      const contentEl = sidebarEl.querySelector('[data-sidebar="content"]') || sidebarEl;
      let f = getFiber(contentEl);
      for (let depth = 0; depth < 24 && f && !handler; depth++) {
        let hook = f.memoizedState;
        let steps = 0;
        while (hook && steps++ < 120) {
          const ms = hook.memoizedState;
          if (ms && typeof ms === 'object' && typeof ms.current === 'function') {
            try {
              const src = Function.prototype.toString.call(ms.current);
              if (src.includes('contextMenu.show') && src.includes('snooze:')) {
                cachedContextMenuRef = ms;
                handler = ms.current;
                break;
              }
            } catch {}
          }
          hook = hook.next;
        }
        f = f.return;
      }
    }

    if (handler) {
      try {
        // 4th arg `true` tells T3 it's from an overlay card (skips multi-select override & inline-row rename)
        handler(ref, pos, 'mouse', true);
      } catch (err) {
        console.error('[t3-sidebar-power] contextMenu error:', err);
      }
      setTimeout(() => {
        lastWorkSignature = '';
        lastUnreadSignature = '';
        scheduleSync();
      }, 180);
      setTimeout(() => {
        lastWorkSignature = '';
        lastUnreadSignature = '';
        scheduleSync();
      }, 650);
      setTimeout(() => {
        lastWorkSignature = '';
        lastUnreadSignature = '';
        scheduleSync();
      }, 1500);
      return;
    }

    // Fallback: forward contextmenu to a mounted native sidebar row if present
    if (sidebarEl) {
      const tk = threadKey(thread);
      const nativeRow = sidebarEl.querySelector(`li[data-thread-item="${CSS.escape(tk)}"] [data-sidebar-row]`);
      if (nativeRow) {
        nativeRow.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: e.clientX,
          clientY: e.clientY,
          button: 2
        }));
      }
    }
  }

  function findNativeSettleHandler(sidebarEl) {
    if (typeof cachedOnSettle === 'function') return cachedOnSettle;
    if (cachedSettleRef && typeof cachedSettleRef.current === 'function') return cachedSettleRef.current;
    if (!sidebarEl) return null;

    // 1. Check any mounted thread row fiber (even if hidden via display:none)
    for (const row of sidebarEl.querySelectorAll('[data-sidebar-row]')) {
      let cur = getFiber(row);
      for (let i = 0; i < 16 && cur; i++) {
        const p = cur.memoizedProps;
        if (p && p.thread && typeof p.onSettle === 'function') {
          cachedOnSettle = p.onSettle;
          return cachedOnSettle;
        }
        cur = cur.return;
      }
    }

    // 2. Scan fce hooks + memoCache for Oi/Ai settle handler
    const contentEl = sidebarEl.querySelector('[data-sidebar="content"]') || sidebarEl;
    let f = getFiber(contentEl);
    for (let depth = 0; depth < 24 && f; depth++) {
      let hook = f.memoizedState;
      let steps = 0;
      while (hook && steps++ < 180) {
        const ms = hook.memoizedState;
        if (ms && typeof ms === 'object' && typeof ms.current === 'function') {
          try {
            const src = Function.prototype.toString.call(ms.current);
            if (src.includes('Failed to settle thread') || (src.includes('coSettlingKeys') && src.includes('settle'))) {
              cachedSettleRef = ms;
              return ms.current;
            }
          } catch {}
        }
        hook = hook.next;
      }
      const mcData = f.updateQueue && f.updateQueue.memoCache && f.updateQueue.memoCache.data;
      if (Array.isArray(mcData)) {
        for (const chunk of mcData) {
          if (!Array.isArray(chunk)) continue;
          for (let j = 0; j < chunk.length; j++) {
            const slot = chunk[j];
            if (typeof slot === 'function') {
              try {
                const src = Function.prototype.toString.call(slot);
                if (src.includes('Failed to settle thread') || (src.includes('coSettlingKeys') && src.includes('settle'))) {
                  cachedOnSettle = slot;
                  return slot;
                }
              } catch {}
            }
          }
        }
      }
      f = f.return;
    }
    return null;
  }

  function settleThreadNative(thread, sidebarEl) {
    if (!thread) return;
    const key = threadKey(thread);
    const ref = { environmentId: thread.environmentId, threadId: thread.id };
    const handler = findNativeSettleHandler(sidebarEl);

    // Clear unread & optimistic-hide immediately so the card disappears snappily
    optimisticSettledUntil.set(key, Date.now() + 4500);
    if (localUnreadMap.delete(key)) persistLocalUnread();
    if (pinnedUnreadKey === key) pinnedUnreadKey = null;
    dismissDonePopup(key);

    if (handler) {
      try {
        handler(ref);
      } catch (err) {
        console.error('[t3-sidebar-power] settle error:', err);
        optimisticSettledUntil.delete(key);
      }
    } else if (sidebarEl) {
      // Fallback: click native row's Settle button if mounted
      const nativeRow = sidebarEl.querySelector(`li[data-thread-item="${CSS.escape(key)}"] button[aria-label="Settle thread"]`);
      if (nativeRow) {
        nativeRow.click();
      } else {
        optimisticSettledUntil.delete(key);
      }
    }

    lastWorkSignature = '';
    lastUnreadSignature = '';
    scheduleSync();
    setTimeout(() => {
      lastWorkSignature = '';
      lastUnreadSignature = '';
      scheduleSync();
    }, 300);
    setTimeout(() => {
      lastWorkSignature = '';
      lastUnreadSignature = '';
      scheduleSync();
    }, 900);
  }

  function findNativeSnoozeHandler(sidebarEl) {
    if (typeof cachedOnSnooze === 'function') return cachedOnSnooze;
    if (cachedSnoozeRef && typeof cachedSnoozeRef.current === 'function') return cachedSnoozeRef.current;
    if (!sidebarEl) return null;

    for (const row of sidebarEl.querySelectorAll('[data-sidebar-row]')) {
      let cur = getFiber(row);
      for (let i = 0; i < 16 && cur; i++) {
        const p = cur.memoizedProps;
        if (p && p.thread && typeof p.onSnooze === 'function') {
          cachedOnSnooze = p.onSnooze;
          return cachedOnSnooze;
        }
        cur = cur.return;
      }
    }

    const contentEl = sidebarEl.querySelector('[data-sidebar="content"]') || sidebarEl;
    let f = getFiber(contentEl);
    for (let depth = 0; depth < 24 && f; depth++) {
      let hook = f.memoizedState;
      let steps = 0;
      while (hook && steps++ < 180) {
        const ms = hook.memoizedState;
        if (ms && typeof ms === 'object' && typeof ms.current === 'function') {
          try {
            const src = Function.prototype.toString.call(ms.current);
            if (src.includes('Failed to snooze thread')) {
              cachedSnoozeRef = ms;
              return ms.current;
            }
          } catch {}
        }
        hook = hook.next;
      }
      const mcData = f.updateQueue && f.updateQueue.memoCache && f.updateQueue.memoCache.data;
      if (Array.isArray(mcData)) {
        for (const chunk of mcData) {
          if (!Array.isArray(chunk)) continue;
          for (let j = 0; j < chunk.length; j++) {
            const slot = chunk[j];
            if (typeof slot === 'function') {
              try {
                const src = Function.prototype.toString.call(slot);
                if (src.includes('Failed to snooze thread')) {
                  cachedOnSnooze = slot;
                  return slot;
                }
              } catch {}
            }
          }
        }
      }
      f = f.return;
    }
    return null;
  }

  function snoozeThreadNative(thread, snoozedUntilIso, sidebarEl) {
    if (!thread || !snoozedUntilIso) return;
    const key = threadKey(thread);
    const ref = { environmentId: thread.environmentId, threadId: thread.id };
    const handler = findNativeSnoozeHandler(sidebarEl);

    optimisticSettledUntil.set(key, Date.now() + 4500);
    if (localUnreadMap.delete(key)) persistLocalUnread();
    if (pinnedUnreadKey === key) pinnedUnreadKey = null;
    dismissDonePopup(key);

    if (handler) {
      try {
        handler(ref, { snoozedUntil: snoozedUntilIso });
      } catch (err) {
        console.error('[t3-sidebar-power] snooze error:', err);
        optimisticSettledUntil.delete(key);
      }
    } else {
      optimisticSettledUntil.delete(key);
    }

    lastWorkSignature = '';
    lastUnreadSignature = '';
    scheduleSync();
    setTimeout(() => {
      lastWorkSignature = '';
      lastUnreadSignature = '';
      scheduleSync();
    }, 300);
    setTimeout(() => {
      lastWorkSignature = '';
      lastUnreadSignature = '';
      scheduleSync();
    }, 900);
  }

  function closeSnoozeMenu() {
    if (!activeSnoozeMenu) return;
    const { menuEl, anchorBtn, cardEl, onDocPointerDown, onKeyDown } = activeSnoozeMenu;
    if (anchorBtn.hasAttribute('aria-expanded')) anchorBtn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onDocPointerDown, true);
    document.removeEventListener('keydown', onKeyDown, true);
    if (cardEl && cardEl.isConnected) cardEl.removeAttribute('data-snooze-open');
    if (menuEl && menuEl.isConnected) menuEl.remove();
    activeSnoozeMenu = null;
  }

  function openSnoozeMenu(thread, anchorBtn, cardEl, sidebarEl) {
    if (activeSnoozeMenu && activeSnoozeMenu.anchorBtn === anchorBtn) {
      closeSnoozeMenu();
      return;
    }
    closeSnoozeMenu();

    const native = window.t3SidebarSnooze;
    const format = sidebarTimestampFormat;
    const presets = native?.list(new Date(), format, thread.environmentId) ?? [];
    const menuEl = document.createElement('div');
    menuEl.className = 't3-sg-snooze-menu';
    menuEl.setAttribute('role', 'menu');
    menuEl.innerHTML = `
      ${presets
        .map(
          (p) => `
        <button type="button" class="t3-sg-snooze-item" role="menuitem" data-snooze-id="${escapeHtml(p.id)}">
          <span>${escapeHtml(p.label)}</span>
          ${p.whenLabel ? `<span class="t3-sg-snooze-when">${escapeHtml(p.whenLabel)}</span>` : ''}
        </button>
      `
        )
        .join('')}
      ${presets.length ? '<div class="t3-sg-snooze-sep"></div>' : ''}
      <button type="button" class="t3-sg-snooze-item" role="menuitem" data-snooze-custom="1">
        <span>Custom…</span>
      </button>
      <div class="t3-sg-snooze-custom-row" data-custom-row="1" hidden>
        <input type="datetime-local" class="t3-sg-snooze-dt" />
        <button type="button" class="t3-sg-snooze-go">Snooze</button>
      </div>
    `;

    document.body.appendChild(menuEl);
    const rect = anchorBtn.getBoundingClientRect();
    const mw = menuEl.offsetWidth || 205;
    const mh = menuEl.offsetHeight || 220;
    let left = Math.min(window.innerWidth - mw - 10, Math.max(8, rect.right - mw));
    let top = rect.bottom + 5;
    if (top + mh > window.innerHeight - 10) {
      top = Math.max(8, rect.top - mh - 5);
    }
    menuEl.style.left = `${Math.round(left)}px`;
    menuEl.style.top = `${Math.round(top)}px`;

    if (cardEl) cardEl.setAttribute('data-snooze-open', '1');
    if (anchorBtn.hasAttribute('aria-expanded')) anchorBtn.setAttribute('aria-expanded', 'true');

    for (const itemBtn of menuEl.querySelectorAll('[data-snooze-id]')) {
      itemBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const choice = native.resolve(presets, itemBtn.dataset.snoozeId, format, thread.environmentId);
        closeSnoozeMenu();
        if (choice) snoozeThreadNative(thread, choice.snoozedUntil, sidebarEl);
      });
    }

    const customBtn = menuEl.querySelector('[data-snooze-custom="1"]');
    const customRow = menuEl.querySelector('[data-custom-row="1"]');
    const dtInput = menuEl.querySelector('.t3-sg-snooze-dt');
    const goBtn = menuEl.querySelector('.t3-sg-snooze-go');
    if (customBtn && customRow && dtInput && goBtn) {
      customBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        customBtn.hidden = true;
        customRow.hidden = false;
        const def = new Date(Date.now() + 2 * 3600000);
        def.setSeconds(0, 0);
        const pad = (n) => String(n).padStart(2, '0');
        dtInput.value = `${def.getFullYear()}-${pad(def.getMonth() + 1)}-${pad(def.getDate())}T${pad(def.getHours())}:${pad(def.getMinutes())}`;
        dtInput.focus();
      });
      const submitCustom = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const parsed = new Date(dtInput.value);
        if (Number.isFinite(parsed.getTime()) && parsed.getTime() > Date.now()) {
          closeSnoozeMenu();
          snoozeThreadNative(thread, parsed.toISOString(), sidebarEl);
        }
      };
      goBtn.addEventListener('click', submitCustom);
      dtInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') submitCustom(ev);
      });
    }

    const onDocPointerDown = (ev) => {
      if (menuEl.contains(ev.target) || anchorBtn.contains(ev.target)) return;
      closeSnoozeMenu();
    };
    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeSnoozeMenu();
      }
    };
    document.addEventListener('pointerdown', onDocPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    activeSnoozeMenu = { menuEl, anchorBtn, cardEl, onDocPointerDown, onKeyDown };
  }

  // Read the committed header, not a possibly optimistic sidebar selection or a draft.
  function headerThread(header) {
    const propsKey = Object.keys(header).find((key) => key.startsWith('__reactProps$'));
    const children = header[propsKey]?.children;
    const p = Array.isArray(children) && children.find((child) => child?.props?.activeThreadId)?.props;
    if (!p?.isServerThread || !p.activeThreadEnvironmentId) return null;
    return { id: p.activeThreadId, environmentId: p.activeThreadEnvironmentId };
  }

  function syncHeaderActions(sidebarEl, data) {
    const header = document.querySelector('header[data-chat-header="true"]');
    const toggle = header?.querySelector('[data-panel-layout-controls] > [data-thread-panel-toggle]');
    const thread = toggle && headerThread(header);
    const key = thread && threadKey(thread);
    const sections = data?.sectionByThreadKey;
    const current = data?.threadsByKey.get(key) || thread;
    const available = sidebarEl && thread && !isSettledOrExcluded(current, sections?.has(key) ? sections : null);
    const actions = document.querySelector('[data-t3-sg-header-actions]');
    if (actions && available && actions.dataset.t3SgHeaderActions === key && actions.nextElementSibling === toggle) return;
    actions?.remove();
    if (activeSnoozeMenu?.cardEl?.hasAttribute('data-t3-sg-header-actions')) closeSnoozeMenu();
    if (!available) return;

    const group = document.createElement('span');
    group.dataset.t3SgHeaderActions = key;
    group.className = 'flex shrink-0 items-center gap-1';
    const example = toggle.querySelector('button');
    function addAction(label, icon, run) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = example?.className || '';
      button.dataset.slot = 'toggle';
      button.title = label;
      button.setAttribute('aria-label', label);
      button.innerHTML = icon;
      button.firstElementChild.classList.add('size-4');
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        const live = headerThread(header);
        if (group.isConnected && live && threadKey(live) === key) run(button);
      });
      group.appendChild(button);
      return button;
    }
    addAction('Settle thread', ICONS.check, () => settleThreadNative(thread, sidebarEl));
    const snooze = addAction('Snooze thread', ICONS.clock, (button) => openSnoozeMenu(thread, button, group, sidebarEl));
    snooze.setAttribute('aria-haspopup', 'menu');
    snooze.setAttribute('aria-expanded', 'false');
    toggle.before(group);
  }

  function navigateToThread(thread, sidebarEl, opts) {
    if (!thread) return;
    const preserveScroll = !!(opts && opts.preserveScroll);
    const viewport = preserveScroll && sidebarEl
      ? sidebarEl.querySelector('[data-slot="scroll-area-viewport"]')
      : null;
    const savedScrollTop = viewport ? viewport.scrollTop : null;
    const restoreScroll = () => {
      if (viewport && savedScrollTop !== null && Math.abs(viewport.scrollTop - savedScrollTop) > 2) {
        viewport.scrollTop = savedScrollTop;
      }
    };

    const key = threadKey(thread);
    optimisticActiveKey = key;
    optimisticActiveUntil = Date.now() + 900;
    lastWorkSignature = '';
    // Clear unread immediately on click
    if (localUnreadMap.delete(key)) persistLocalUnread();
    dismissDonePopup(key);

    let navigated = false;
    if (typeof cachedOnThreadActivate === 'function') {
      try {
        cachedOnThreadActivate({ environmentId: thread.environmentId, threadId: thread.id });
        navigated = true;
      } catch {}
    }
    if (!navigated) {
      const router = findRouter(sidebarEl);
      if (router && typeof router.navigate === 'function') {
        try {
          router.navigate({
            to: '/$environmentId/$threadId',
            params: { environmentId: thread.environmentId, threadId: thread.id }
          });
          navigated = true;
        } catch {}
      }
    }
    if (!navigated) {
      // Fallback: click visible row if present
      const rows = sidebarEl ? sidebarEl.querySelectorAll('[data-sidebar-row]') : [];
      for (const r of rows) {
        let cur = getFiber(r);
        for (let i = 0; i < 16 && cur; i++) {
          const p = cur.memoizedProps;
          if (p && p.thread && p.thread.id === thread.id && p.thread.environmentId === thread.environmentId) {
            r.click();
            navigated = true;
            break;
          }
          cur = cur.return;
        }
        if (navigated) break;
      }
    }
    if (!navigated) {
      // Last-resort Hash / History API navigation
      try {
        const url = `/${encodeURIComponent(thread.environmentId)}/${encodeURIComponent(thread.id)}`;
        if (window.location.hash && window.location.hash.startsWith('#/')) {
          window.location.hash = '#' + url;
        } else {
          window.history.pushState({}, '', url);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
      } catch {}
    }
    if (preserveScroll && viewport) {
      requestAnimationFrame(() => {
        restoreScroll();
        requestAnimationFrame(restoreScroll);
      });
      setTimeout(restoreScroll, 60);
      setTimeout(restoreScroll, 140);
    }
    scheduleSync();
    setTimeout(scheduleSync, 90);
    scheduleAutoFocusComposer(key);
  }

  // --- Auto-focus Chat Composer on Thread Switch ---
  const AUTO_FOCUS_BLOCKING_POPUPS =
    '[data-slot="dialog-popup"], [data-slot="popover-popup"], [role="dialog"], [role="menu"]';

  function hasBlockingOverlayForFocus() {
    const nodes = document.querySelectorAll(AUTO_FOCUS_BLOCKING_POPUPS);
    for (const el of nodes) {
      if (el.hasAttribute('hidden') || el.hasAttribute('data-closed')) continue;
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return true;
    }
    return false;
  }

  function isOtherEditableFocused() {
    const ae = document.activeElement;
    if (!(ae instanceof Element)) return false;
    if (ae.closest('[data-testid="composer-editor"]')) return false;
    const tag = ae.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (ae.getAttribute('contenteditable') === 'true' || ae.isContentEditable) return true;
    return false;
  }

  function tryFocusComposerEditor(gen) {
    if (gen !== composerFocusGen) return true;
    if (!document.hasFocus()) return true;
    if (hasBlockingOverlayForFocus()) return true;
    if (isOtherEditableFocused()) return true;
    const sel = window.getSelection();
    if (sel && sel.toString().length > 0) return true;

    const editor = document.querySelector('[data-testid="composer-editor"]');
    if (!(editor instanceof HTMLElement) || !editor.isConnected) return false;
    if (editor.getAttribute('aria-disabled') === 'true' || editor.getAttribute('contenteditable') === 'false') {
      return false;
    }
    const rect = editor.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;

    if (document.activeElement !== editor && !editor.contains(document.activeElement)) {
      try {
        editor.focus({ preventScroll: true });
      } catch {}
    }
    if (editor.isContentEditable && (document.activeElement === editor || editor.contains(document.activeElement))) {
      try {
        const s = window.getSelection();
        if (s && (!s.anchorNode || !editor.contains(s.anchorNode))) {
          const range = document.createRange();
          range.selectNodeContents(editor);
          range.collapse(false);
          s.removeAllRanges();
          s.addRange(range);
        }
      } catch {}
      return true;
    }
    return document.activeElement === editor;
  }

  function scheduleAutoFocusComposer(targetKey) {
    if (!targetKey) return;
    lastAutoFocusThreadKey = targetKey;
    const gen = ++composerFocusGen;
    const delays = [0, 45, 120, 240];
    const runAttempt = (idx) => {
      if (gen !== composerFocusGen) return;
      if (tryFocusComposerEditor(gen)) return;
      if (idx + 1 < delays.length) {
        window.setTimeout(() => runAttempt(idx + 1), delays[idx + 1] - delays[idx]);
      }
    };
    requestAnimationFrame(() => runAttempt(0));
  }

  // --- 10-Second Full-Card Completion Pop-Up Stack (independent timers, no bar/countdown) ---
  function addDonePopup(thread, projInfo, envLabel) {
    const key = threadKey(thread);
    const existing = donePopups.find((p) => p.key === key);
    if (existing) {
      existing.remainingMs = POPUP_TTL_MS;
      existing.fading = false;
      return;
    }
    donePopups.unshift({
      key,
      thread,
      projInfo,
      envLabel,
      remainingMs: POPUP_TTL_MS,
      paused: false,
      fading: false
    });
    lastDoneKeysSig = '';
  }

  function dismissDonePopup(key) {
    const idx = donePopups.findIndex((p) => p.key === key);
    if (idx !== -1) {
      donePopups.splice(idx, 1);
      lastDoneKeysSig = '';
      scheduleSync();
    }
  }

  // Independent per-card 10s timer loop (pauses individually on hover, smooth fade out)
  let lastPopupTick = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(now - lastPopupTick, 500);
    lastPopupTick = now;
    if (donePopups.length === 0) return;

    let changed = false;
    for (let i = donePopups.length - 1; i >= 0; i--) {
      const item = donePopups[i];
      if (item.paused) continue;
      item.remainingMs -= dt;
      if (item.remainingMs <= 260 && !item.fading) {
        item.fading = true;
        const cardEl = document.querySelector(`[data-t3-sg-done-card="${CSS.escape(item.key)}"]`);
        if (cardEl) cardEl.classList.add('t3-sg-fading');
      }
      if (item.remainingMs <= 0) {
        donePopups.splice(i, 1);
        changed = true;
      }
    }
    if (changed) {
      lastDoneKeysSig = '';
      scheduleSync();
    }
  }, 150);

  // --- Helpers for Card Rendering ---
  function resolveProjectVisual(t, data) {
    const pk = `${t.environmentId}:${t.projectId}`;
    const proj = data.projectByKey.get(pk) || null;
    const isScratch = !proj || proj.isScratch || String(proj.title || '').trim().toLowerCase() === 'no project';
    const name = isScratch ? 'No project' : String(proj.title || 'Project').trim();
    const icon = isScratch ? null : window.t3SavedProjectIcon?.(proj);
    const color = isScratch ? null : readProjectColor(proj, icon);
    const imgSrc = data.iconSrcByProjKey.get(pk) || '';
    return { pk, proj, isScratch, name, color, iconHtml: icon?.html, imgSrc, badge: isScratch ? '' : monogramForTitle(name) };
  }

  function projectVisualSignature(pv) {
    return [pv.pk, pv.name, pv.color?.hex, pv.iconHtml || projIconHtmlCache.has(pv.pk)].join(':');
  }

  function formatProviderLabel(t) {
    const ms = t.modelSelection || {};
    const inst = String((t.runtime && t.runtime.providerInstanceId) || ms.instanceId || '');
    const model = String(ms.model || '');
    if (model) {
      return model
        .replace(/^claude-/, 'Claude ')
        .replace(/^gpt-/, 'GPT-')
        .replace(/^gemini-/, 'Gemini ')
        .replace(/(\d)-(\d)/g, '$1.$2')
        .replace(/-/g, ' ')
        .replace(/\b([a-z])/g, (m) => m.toUpperCase())
        .slice(0, 22);
    }
    if (inst) return inst.slice(0, 16);
    return '';
  }

  function renderProjectIconHtml(pv) {
    if (pv.isScratch) {
      return `<span class="t3-sg-ico t3-sg-ico-none" aria-hidden="true"></span>`;
    }
    const cached = pv.iconHtml || projIconHtmlCache.get(pv.pk);
    if (cached) {
      return `<span class="t3-sg-cloned-proj">${cached}</span>`;
    }
    if (pv.imgSrc) {
      return `<img class="t3-sg-ico-img" src="${escapeHtml(pv.imgSrc)}" alt="" />`;
    }
    const bg = pv.color ? pv.color.hex : '#4f5d73';
    return `<span class="t3-sg-ico" style="background:${escapeHtml(bg)}" aria-hidden="true">${escapeHtml(pv.badge)}</span>`;
  }

  function envKind(envLabel) {
    const s = String(envLabel || '').trim();
    if (/^local$/i.test(s) || /macbook/i.test(s)) return 'laptop';
    if (/^desktop(?:-|$)/i.test(s)) return 'desktop';
    return 'macMini';
  }

  function formatEnvLabel(envLabel) {
    const s = String(envLabel || '').trim();
    if (!s) return '';
    const kind = envKind(s);
    if (kind === 'laptop') return 'MacBook Pro';
    if (kind === 'desktop') return 'Desktop'; // Windows default hostname, e.g. DESKTOP-AB12CD3
    if (/mac\s*mini/i.test(s)) return 'Mac mini';
    return s.replace(/^[^'’]+['’]s\s+/i, '').trim() || s;
  }

  function renderCardEnvHtml(envLabel) {
    const shortLabel = formatEnvLabel(envLabel);
    if (!shortLabel) return '<span class="t3-sg-env"></span>';
    return `<span class="t3-sg-env t3-sg-env-tag">${ICONS[envKind(envLabel)]}<span>${escapeHtml(shortLabel)}</span></span>`;
  }

  function styleNativeRowEnv(row, envLabel) {
    const trimmed = String(envLabel || '').trim();
    const matched = new Set();

    // 1. Wide form: <span class="flex items-center gap-1.5 ..."><svg/><span class="min-w-0 truncate">{envLabel}</span></span>
    for (const sp of row.querySelectorAll('span.flex.items-center')) {
      const txtEl = sp.querySelector(':scope > span.truncate');
      if (!txtEl) continue;
      const text = (txtEl.textContent || '').trim();
      if (!text) continue;
      const isMatch = (trimmed && text === trimmed) || /macbook|mac\s*mini/i.test(text);
      if (!isMatch) continue;
      if (!sp.querySelector(':scope > svg')) continue;
      matched.add(sp);
      const label = trimmed || text;
      setAttrIfDiff(sp, 'data-t3-sg-env', 'wide');
      setAttrIfDiff(sp, 'data-t3-sg-env-kind', envKind(label));
      setAttrIfDiff(txtEl, 'data-t3-sg-env-short', formatEnvLabel(label));
    }

    // 2. Compact form: <span role="img" aria-label="{envLabel}"><svg/></span>
    for (const sp of row.querySelectorAll('span[role="img"][aria-label]')) {
      const aria = (sp.getAttribute('aria-label') || '').trim();
      if (!aria) continue;
      const isMatch = (trimmed && aria === trimmed) || /macbook|mac\s*mini/i.test(aria);
      if (!isMatch) continue;
      matched.add(sp);
      const label = trimmed || aria;
      setAttrIfDiff(sp, 'data-t3-sg-env', 'compact');
      setAttrIfDiff(sp, 'data-t3-sg-env-kind', envKind(label));
    }

    // Clear stale attributes if React recycled a DOM element
    for (const old of row.querySelectorAll('[data-t3-sg-env]')) {
      if (!matched.has(old)) {
        setAttrIfDiff(old, 'data-t3-sg-env', null);
        setAttrIfDiff(old, 'data-t3-sg-env-kind', null);
        const oldShort = old.querySelector('[data-t3-sg-env-short]');
        if (oldShort) setAttrIfDiff(oldShort, 'data-t3-sg-env-short', null);
      }
    }
  }

  function renderEnvIconHtml(envId) {
    const cached = envIconHtmlCache.get(envId);
    if (cached) return `<span class="t3-sg-cloned-env">${cached}</span>`;
    return ICONS.laptop;
  }

  function renderProviderIconHtml(t) {
    const tk = threadKey(t);
    const byThread = provIconHtmlByThread.get(tk);
    if (byThread) return `<span class="t3-sg-cloned-prov">${byThread}</span>`;
    const inst = (t.runtime && t.runtime.providerInstanceId) || (t.modelSelection && t.modelSelection.instanceId);
    if (inst && provIconHtmlByInstance.has(String(inst))) {
      return `<span class="t3-sg-cloned-prov">${provIconHtmlByInstance.get(String(inst))}</span>`;
    }
    const ms = t.modelSelection || {};
    const s = `${inst || ''} ${ms.provider || ''} ${ms.model || ''}`.toLowerCase();
    const fam =
      s.includes('antigravity') || s.includes('gemini')
        ? 'antigravity'
        : s.includes('claude')
        ? 'claude'
        : s.includes('codex') || s.includes('openai') || s.includes('gpt')
        ? 'codex'
        : '';
    if (fam && provIconHtmlByFamily.has(fam)) {
      return `<span class="t3-sg-cloned-prov">${provIconHtmlByFamily.get(fam)}</span>`;
    }
    if (fam && FALLBACK_PROVIDER_SVGS[fam]) {
      return `<span class="t3-sg-cloned-prov">${FALLBACK_PROVIDER_SVGS[fam]}</span>`;
    }
    const label = formatProviderLabel(t);
    return label ? `<span class="t3-sg-prov">${escapeHtml(label)}</span>` : '';
  }

  function renderStatusChipHtml(t, status, subCount) {
    let icon = ICONS.workingDashed;
    let label = 'Working';
    let tone = 'info';

    if (status === 'preparing') {
      icon = ICONS.workingDashed;
      label = 'Setting up';
      tone = 'info';
    } else if (status === 'working') {
      icon = ICONS.workingDashed;
      label = t && t.goal && t.goal.status === 'active' ? 'Goal' : 'Working';
      tone = 'info';
    } else if (status === 'waiting') {
      icon = ICONS.waitingDotDashed;
      label = 'Waiting';
      tone = 'muted';
    } else if (status === 'approval') {
      icon = ICONS.approval;
      label = 'Approval';
      tone = 'warn';
    } else if (status === 'denied') {
      icon = ICONS.failed;
      label = 'Permission denied';
      tone = 'warn';
    } else if (status === 'input') {
      icon = ICONS.input;
      label = 'Input';
      tone = 'input';
    } else if (status === 'request') {
      icon = ICONS.request;
      label = 'Request';
      tone = 'guest';
    } else if (status === 'connecting' || status === 'reconnecting' || status === 'offline') {
      icon = ICONS.connection;
      label = status === 'connecting' ? 'Connecting' : status === 'reconnecting' ? 'Reconnecting' : 'Offline';
      tone = 'muted';
    } else if (status === 'limited') {
      icon = ICONS.failed;
      label = 'Limited';
      tone = 'warn';
    } else if (status === 'failed') {
      icon = ICONS.failed;
      label = 'Failed';
      tone = 'error';
    }

    const timerStartMs = getStatusTimerStartMs(t, status);
    const timerHtml =
      timerStartMs !== null
        ? `<span class="t3-sg-st-timer" data-t3-sg-timer-start="${timerStartMs}">${escapeHtml(
            formatElapsedNative(Date.now() - timerStartMs)
          )}</span>`
        : '';

    const subHtml =
      subCount > 0
        ? `<span class="t3-sg-subagents" title="${subCount === 1 ? '1 subagent running' : `${subCount} subagents running`}">${ICONS.bot}<span>${subCount}</span></span>`
        : '';

    return `${subHtml}<span class="t3-sg-status t3-sg-st-${tone}">${icon}<span>${escapeHtml(label)}</span>${timerHtml}</span>`;
  }

  function renderCardStyleAttr(color, staggerIdx) {
    const parts = [];
    if (color) parts.push(`--t3sg-c:${color.hex};--t3sg-rgb:${color.rgb};`);
    if (typeof staggerIdx === 'number' && staggerIdx >= 0) {
      parts.push(`--t3sg-delay:${Math.min(staggerIdx, 7) * 26}ms;`);
    }
    return parts.length ? `style="${parts.join('')}"` : '';
  }

  // --- CSS Injection ---
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
/* Keep the thread actions separate from the panel toggles and clear of the breadcrumb. */
[data-t3-sg-header-actions] {
  margin-inline-end: 1rem;
}
header[data-chat-header]:has([data-t3-sg-header-actions]) > :last-child {
  margin-inline-end: 5rem;
}
@media (width < 40rem) {
  header[data-chat-header]:has([data-t3-sg-header-actions]) > :last-child {
    /* All five buttons grow by 4px on compact screens. */
    margin-inline-end: 6.25rem;
  }
}
[data-t3-sg-header-actions] button {
  -webkit-app-region: no-drag;
  cursor: pointer;
}
[data-t3-sg-header-actions] button[aria-expanded="true"] {
  background: var(--contrast-accent, var(--accent));
}

/* Replace top Projects & New Thread buttons cleanly without mutating React nodes */
[data-app-sidebar][data-t3-sg-ready="1"] [data-t3-sg-btn-group="1"] > :not([data-t3-sg-pill="1"]) {
  display: none !important;
}

/* Fused Top Pill ([ ▤/📁 Group | ● Unread | ● Working ]) with sliding highlight thumb */
[data-t3-sg-pill="1"] {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 28px;
  margin-left: 2px;
  padding: 2px;
  gap: 2px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--sidebar-control-surface, rgba(14, 21, 30, 0.52)) 82%, transparent);
  border: 1px solid var(--sidebar-border, rgba(148, 178, 212, 0.22));
  flex-shrink: 0;
}
[data-t3-sg-pill="1"] .t3-sg-pill-thumb {
  position: absolute;
  top: 2px;
  left: 0;
  height: 22px;
  width: var(--t3sg-tw, 26px);
  border-radius: 6px;
  pointer-events: none;
  z-index: 0;
  opacity: 0;
  transform: translate3d(var(--t3sg-tx, 2px), 0, 0) scale(0.92);
  transform-origin: center;
  transition:
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1),
    width 240ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 170ms ease,
    background-color 220ms ease,
    box-shadow 220ms ease;
}
[data-t3-sg-pill="1"] .t3-sg-pill-thumb[data-no-slide="1"] {
  transition: opacity 170ms ease, background-color 180ms ease, box-shadow 180ms ease !important;
}
[data-t3-sg-pill="1"] .t3-sg-pill-thumb[data-visible="1"] {
  opacity: 1;
  transform: translate3d(var(--t3sg-tx, 2px), 0, 0) scale(1);
}
[data-t3-sg-pill="1"] .t3-sg-pill-thumb[data-tone="group"] {
  background: var(--sidebar-row-active, rgba(148, 178, 212, 0.22));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
}
[data-t3-sg-pill="1"] .t3-sg-pill-thumb[data-tone="unread"] {
  background: rgba(52, 211, 153, 0.22);
  box-shadow: inset 0 0 0 1px rgba(52, 211, 153, 0.38);
}
[data-t3-sg-pill="1"] .t3-sg-pill-thumb[data-tone="unreplied"] {
  background: rgba(167, 139, 250, 0.24);
  box-shadow: inset 0 0 0 1px rgba(167, 139, 250, 0.44);
}
[data-t3-sg-pill="1"] .t3-sg-pill-thumb[data-tone="working"] {
  background: rgba(56, 189, 248, 0.24);
  box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.36);
}
[data-t3-sg-pill="1"] .t3-sg-pbtn {
  position: relative;
  z-index: 1;
  height: 22px;
  padding: 0 6.5px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--sidebar-muted-foreground, #98adc4);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4.5px;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: background-color 160ms ease, color 180ms ease, transform 120ms ease;
}
[data-t3-sg-pill="1"] .t3-sg-pbtn:active {
  transform: scale(0.95);
}
[data-t3-sg-pill="1"] .t3-sg-pbtn:hover:not([data-thumb-here="1"]) {
  color: var(--sidebar-foreground, #f2f7fd);
  background: var(--sidebar-row-hover, rgba(148, 178, 212, 0.12));
}
[data-t3-sg-pill="1"] .t3-sg-pbtn[data-active="1"][data-kind="unread"] {
  color: #a7f3d0;
}
[data-t3-sg-pill="1"] .t3-sg-pbtn[data-active="1"][data-kind="unread"][data-submode="unreplied"] {
  color: #e4dcff;
}
[data-t3-sg-pill="1"] .t3-sg-pbtn[data-submode="unreplied"]:not([data-active="1"]) {
  color: #c4b5fd;
}
[data-t3-sg-pill="1"] .t3-sg-pbtn[data-has-unread="1"]:not([data-active="1"]):not([data-submode="unreplied"]) {
  color: #86efac;
}
.t3-sg-umorph {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 11px;
  height: 12px;
  flex-shrink: 0;
}
.t3-sg-umorph .t3-sg-udot,
.t3-sg-umorph .t3-sg-uico {
  position: absolute;
  transition: transform 200ms cubic-bezier(0.22, 1.28, 0.36, 1), opacity 150ms ease;
}
.t3-sg-umorph .t3-sg-uico-reply {
  opacity: 0;
  transform: scale(0.55) rotate(-18deg);
  color: #c4b5fd;
}
[data-kind="unread"][data-submode="unreplied"] .t3-sg-umorph .t3-sg-udot {
  opacity: 0 !important;
  transform: scale(0.4);
}
[data-kind="unread"][data-submode="unreplied"] .t3-sg-umorph .t3-sg-uico-reply {
  opacity: 1;
  transform: scale(1) rotate(0deg);
}
[data-t3-sg-pill="1"] .t3-sg-pbtn[data-active="1"][data-kind="group"] {
  color: var(--sidebar-foreground, #f4f8fd);
}
[data-t3-sg-pill="1"] .t3-sg-pbtn[data-active="1"][data-kind="group"]:not([data-thumb-here="1"]) {
  background: color-mix(in srgb, var(--sidebar-row-active, rgba(148, 178, 212, 0.22)) 58%, transparent);
}
.t3-sg-morph {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
}
.t3-sg-mico {
  position: absolute;
  inset: 0;
  transition: transform 220ms cubic-bezier(0.22, 1.28, 0.36, 1), opacity 160ms ease;
}
[data-kind="group"][data-grouped="1"] .t3-sg-mico-recent {
  opacity: 0;
  transform: scale(0.58) rotate(-14deg);
}
[data-kind="group"][data-grouped="1"] .t3-sg-mico-folder {
  opacity: 1;
  transform: scale(1) rotate(0deg);
}
[data-kind="group"]:not([data-grouped="1"]) .t3-sg-mico-recent {
  opacity: 1;
  transform: scale(1) rotate(0deg);
}
[data-kind="group"]:not([data-grouped="1"]) .t3-sg-mico-folder {
  opacity: 0;
  transform: scale(0.58) rotate(14deg);
}
[data-t3-sg-pill="1"] .t3-sg-pbtn[data-active="1"][data-kind="working"] {
  color: #cceeff;
}
[data-t3-sg-pill="1"] .t3-sg-pbtn[data-has-work="1"]:not([data-active="1"]) {
  color: #bde6ff;
}
[data-t3-sg-pill="1"] .t3-sg-pdiv {
  position: relative;
  z-index: 1;
  width: 1px;
  height: 14px;
  background: var(--sidebar-border, rgba(148, 178, 212, 0.20));
  flex-shrink: 0;
  transition: opacity 180ms ease;
}
[data-t3-sg-pill="1"] .t3-sg-pdiv[data-muted="1"] {
  opacity: 0.14;
}

.t3-sg-udot {
  width: 6.5px;
  height: 6.5px;
  border-radius: 999px;
  background: var(--sidebar-muted-foreground, #7a8fa6);
  opacity: 0.45;
  flex-shrink: 0;
}
.t3-sg-udot.live {
  opacity: 1;
  background: #34d399;
  box-shadow: 0 0 0 2px rgba(52, 211, 153, 0.24);
}

.t3-sg-dot {
  width: 6.5px;
  height: 6.5px;
  border-radius: 999px;
  background: var(--sidebar-muted-foreground, #7a8fa6);
  opacity: 0.45;
  flex-shrink: 0;
}
/* The working ring: seven dashes with a soft tail, turning at one steady speed.
   Also covers Nightly's own Working icon and the live activity bar and step. */
.t3-ring,
.t3-sg-dot.live,
[data-app-sidebar] .text-info-foreground > svg.lucide-circle-dashed {
  flex: none;
  background: currentColor;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14' fill='none' stroke='%23000' stroke-width='1.5'%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.50' transform='rotate(0.00 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.55' transform='rotate(51.43 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.62' transform='rotate(102.86 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.70' transform='rotate(154.29 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.80' transform='rotate(205.71 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.89' transform='rotate(257.14 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='1.00' transform='rotate(308.57 7 7)'/%3E%3C/svg%3E") center / contain no-repeat;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14' fill='none' stroke='%23000' stroke-width='1.5'%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.50' transform='rotate(0.00 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.55' transform='rotate(51.43 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.62' transform='rotate(102.86 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.70' transform='rotate(154.29 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.80' transform='rotate(205.71 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='0.89' transform='rotate(257.14 7 7)'/%3E%3Ccircle cx='7' cy='7' r='5.8' pathLength='70' stroke-dasharray='5.4 64.6' stroke-dashoffset='2.7' stroke-opacity='1.00' transform='rotate(308.57 7 7)'/%3E%3C/svg%3E") center / contain no-repeat;
  animation: t3-ring 2.6s linear infinite;
}
[data-app-sidebar] .text-info-foreground > svg.lucide-circle-dashed > * { display: none; }
.t3-ring {
  display: inline-block;
  width: 14px;
  height: 14px;
}
.t3-sg-dot.live {
  width: 12px;
  height: 12px;
  border-radius: 0;
  opacity: 1;
  background: var(--info, #38bdf8);
}
@keyframes t3-ring { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .t3-ring,
  .t3-sg-dot.live,
  [data-app-sidebar] .text-info-foreground > svg.lucide-circle-dashed { animation: none; }
}

/* Top Pinned Tray (below Search, above scrolling list) */
[data-t3-sg-tray="1"] {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 var(--sidebar-content-inset, 8px);
}
[data-t3-sg-tray="1"]:empty {
  display: none;
}

/* 10-Second Full-Card Completion Pop-ups (no bar, no countdown) */
[data-t3-sg-done-stack="1"] {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 290px;
  overflow-y: auto;
  padding-bottom: 4px;
}
.t3-sg-done-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid rgba(52, 211, 153, 0.46);
  background: color-mix(in srgb, #34d399 12%, var(--sidebar-row-active, #202d3b));
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.12);
  color: var(--sidebar-foreground, #f3f7fc);
  text-align: left;
  cursor: pointer;
  animation: t3sgPopIn 220ms cubic-bezier(0.2, 0.9, 0.3, 1);
  transition: opacity 240ms ease, transform 220ms ease, background-color 140ms ease;
}
.t3-sg-done-card[data-colored="1"] {
  border-color: rgba(var(--t3sg-rgb), 0.56);
  background: color-mix(in srgb, var(--t3sg-c) 15%, var(--sidebar-row-active, #202d3b));
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(var(--t3sg-rgb), 0.24);
}
.t3-sg-done-card:hover {
  filter: brightness(1.06);
}
.t3-sg-done-card.t3-sg-fading {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}
@keyframes t3sgPopIn {
  from { opacity: 0; transform: translateY(-6px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
.t3-sg-done-dismiss {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  border: 0;
  background: transparent;
  color: var(--sidebar-muted-foreground, #98adc4);
  opacity: 0;
  cursor: pointer;
  flex-shrink: 0;
  transition: opacity 120ms ease, background-color 120ms ease, color 120ms ease;
}
.t3-sg-done-card:hover .t3-sg-done-dismiss,
.t3-sg-done-dismiss:focus-visible {
  opacity: 1;
}
.t3-sg-done-dismiss:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}

/* Collapsible Working section — smooth grid-row expand/collapse + staggered thread cards (zero horizontal shrink!) */
[data-t3-sg-work-host="1"] {
  order: -1;
  width: 100%;
  padding: 0 2px;
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  margin-bottom: 0;
  transition:
    grid-template-rows 240ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 180ms ease,
    margin-bottom 240ms cubic-bezier(0.22, 1, 0.36, 1);
}
[data-t3-sg-work-host="1"][data-open="1"] {
  grid-template-rows: 1fr;
  opacity: 1;
  margin-bottom: 6px;
}
[data-t3-sg-work-host="1"]:empty {
  display: none;
}
.t3-sg-work-collapse {
  overflow: hidden;
  min-height: 0;
}

/* Unread-Only Filter View (replaces normal list cleanly when toggled ON, includes collapsed folders) */
[data-app-sidebar][data-t3-sg-unread-only="1"] [data-sidebar="content"] > :not([data-t3-sg-unread-host="1"]) {
  display: none !important;
}
[data-t3-sg-unread-host="1"] {
  order: -2;
  width: 100%;
  padding: 0 2px;
}
[data-t3-sg-unread-host="1"]:empty {
  display: none;
}
[data-t3-sg-unread-drawer="1"] {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px max(0px, calc(var(--sidebar-content-inset, 8px) - 3px));
  margin-bottom: 6px;
  border-radius: 10px;
  background: rgba(52, 211, 153, 0.055);
  border: 1px solid rgba(52, 211, 153, 0.22);
  transition: background-color 220ms ease, border-color 220ms ease;
}
[data-t3-sg-unread-drawer="1"][data-mode="unreplied"] {
  background: rgba(167, 139, 250, 0.06);
  border-color: rgba(167, 139, 250, 0.25);
}
[data-t3-sg-unread-drawer="1"][data-enter="1"] {
  animation: t3sgDrawerInY 210ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
[data-t3-sg-unread-drawer="1"][data-enter="1"][data-swap-dir="to-unread"] {
  animation: t3sgSwapFromRight 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
[data-swap-dir="to-unreplied"] .t3-sg-card[data-enter="1"] {
  animation: t3sgCardEnterFromLeft 200ms cubic-bezier(0.22, 1, 0.36, 1) var(--t3sg-delay, 0ms) both;
}
[data-swap-dir="to-unread-sub"] .t3-sg-card[data-enter="1"] {
  animation: t3sgCardEnterFromRight 200ms cubic-bezier(0.22, 1, 0.36, 1) var(--t3sg-delay, 0ms) both;
}
.t3-sg-chip-unreplied {
  display: inline-flex;
  align-items: center;
  gap: 3.5px;
  font-size: 11.5px;
  font-weight: 500;
  color: #c4b5fd;
  flex-shrink: 0;
}
.t3-sg-chip-unreplied svg {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
}
/* Native-style hover Snooze + Settle actions on Working, Unread & Unreplied cards */
.t3-sg-status-slot {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  min-height: 18px;
  flex-shrink: 0;
}
.t3-sg-status-idle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: opacity 110ms ease;
}
.t3-sg-hover-actions {
  position: absolute;
  right: -4px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  gap: 1px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 120ms ease;
}
.t3-sg-snooze-btn,
.t3-sg-settle-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 22px;
  padding: 0 5.5px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--sidebar-muted-foreground, #98adc4);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 550;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: color 120ms ease, background-color 120ms ease;
}
.t3-sg-snooze-btn svg {
  width: 12.5px;
  height: 12.5px;
  flex-shrink: 0;
}
.t3-sg-settle-btn svg {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
}
.t3-sg-card:hover .t3-sg-status-idle,
.t3-sg-card[data-snooze-open="1"] .t3-sg-status-idle,
.t3-sg-status-slot:focus-within .t3-sg-status-idle {
  opacity: 0;
  pointer-events: none;
}
.t3-sg-card:hover .t3-sg-hover-actions,
.t3-sg-card[data-snooze-open="1"] .t3-sg-hover-actions,
.t3-sg-status-slot:focus-within .t3-sg-hover-actions {
  opacity: 1;
  pointer-events: auto;
}
.t3-sg-snooze-btn:hover,
.t3-sg-snooze-btn:focus-visible,
.t3-sg-card[data-snooze-open="1"] .t3-sg-snooze-btn,
.t3-sg-settle-btn:hover,
.t3-sg-settle-btn:focus-visible {
  color: var(--sidebar-foreground, #ffffff);
  background: rgba(255, 255, 255, 0.08);
  outline: none;
}

/* Native-styled Snooze popover menu */
.t3-sg-snooze-menu {
  position: fixed;
  z-index: 99999;
  min-width: 210px;
  max-height: calc(100vh - 16px);
  overflow-y: auto;
  padding: 4px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--popover, #1e2938) 96%, #0f1722);
  border: 1px solid var(--border, rgba(148, 178, 212, 0.28));
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  display: flex;
  flex-direction: column;
  gap: 1px;
  animation: t3sgPopIn 140ms cubic-bezier(0.22, 1, 0.36, 1);
}
.t3-sg-snooze-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  width: 100%;
  padding: 6px 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--popover-foreground, #eef4fb);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background-color 110ms ease;
}
.t3-sg-snooze-item:hover,
.t3-sg-snooze-item:focus-visible {
  background: var(--accent-surface, rgba(148, 178, 212, 0.14));
  outline: none;
}
.t3-sg-snooze-when {
  font-size: 11px;
  color: var(--muted-foreground, #8ea3bb);
  font-variant-numeric: tabular-nums;
}
.t3-sg-snooze-sep {
  height: 1px;
  margin: 3px 6px;
  background: var(--border, rgba(148, 178, 212, 0.2));
}
.t3-sg-snooze-custom-row {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 4px 2px;
}
.t3-sg-snooze-custom-row[hidden] {
  display: none;
}
.t3-sg-snooze-dt {
  flex: 1;
  min-width: 0;
  height: 26px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid var(--border, rgba(148, 178, 212, 0.3));
  background: rgba(10, 16, 24, 0.55);
  color: var(--foreground, #eef4fb);
  font-family: inherit;
  font-size: 11px;
  color-scheme: dark;
}
.t3-sg-snooze-go {
  height: 26px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: var(--accent, #5ea8e6);
  color: #081c2e;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 650;
  cursor: pointer;
}
.t3-sg-unread-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 650;
  color: #86efac;
}
.t3-sg-unread-hide {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: 0;
  background: transparent;
  color: #86c9a8;
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  line-height: 1;
  padding: 2px 5px;
  border-radius: 5px;
  cursor: pointer;
}
.t3-sg-unread-hide svg {
  width: 10px;
  height: 10px;
}
.t3-sg-unread-hide:hover {
  background: rgba(52, 211, 153, 0.16);
  color: #d1fae5;
}
.t3-sg-chip-done {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 500;
  color: #6ee7b7;
  flex-shrink: 0;
}
.t3-sg-time {
  font-size: 11px;
  color: var(--sidebar-muted-foreground, #7f94ab);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
[data-t3-sg-work-drawer="1"] {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px max(0px, calc(var(--sidebar-content-inset, 8px) - 3px));
  border-radius: 10px;
  background: rgba(56, 189, 248, 0.055);
  border: 1px solid rgba(56, 189, 248, 0.22);
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease;
}
[data-t3-sg-work-drawer="1"][data-enter="1"][data-swap-dir="to-working"] {
  animation: t3sgSwapFromLeft 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
[data-t3-sg-work-drawer="1"][data-closing="1"] {
  opacity: 0;
  transform: translateY(-4px);
}
[data-t3-sg-work-drawer="1"][data-closing="1"] .t3-sg-card {
  opacity: 0;
  transform: translateY(-4px);
  transition: opacity 140ms ease, transform 150ms cubic-bezier(0.4, 0, 1, 1);
}
.t3-sg-card[data-enter="1"] {
  animation: t3sgCardEnterY 220ms cubic-bezier(0.22, 1, 0.36, 1) var(--t3sg-delay, 0ms) both;
}
[data-swap-dir="to-unread"] .t3-sg-card[data-enter="1"] {
  animation: t3sgCardEnterFromRight 220ms cubic-bezier(0.22, 1, 0.36, 1) var(--t3sg-delay, 0ms) both;
}
[data-swap-dir="to-working"] .t3-sg-card[data-enter="1"] {
  animation: t3sgCardEnterFromLeft 220ms cubic-bezier(0.22, 1, 0.36, 1) var(--t3sg-delay, 0ms) both;
}
[data-sidebar="content"] ul[role="presentation"][data-t3-sg-list-enter="1"] {
  animation: t3sgListSwap 190ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes t3sgDrawerInY {
  from { opacity: 0; transform: translateY(-5px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes t3sgSwapFromRight {
  from { opacity: 0; transform: translateX(-8px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes t3sgSwapFromLeft {
  from { opacity: 0; transform: translateX(8px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes t3sgCardEnterY {
  from { opacity: 0; transform: translateY(-5px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes t3sgCardEnterFromRight {
  from { opacity: 0; transform: translateX(-7px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes t3sgCardEnterFromLeft {
  from { opacity: 0; transform: translateX(7px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes t3sgListSwap {
  from { opacity: 0; transform: translateY(5px); }
  to { opacity: 1; transform: translateY(0); }
}
@media (prefers-reduced-motion: reduce) {
  [data-t3-sg-pill="1"] .t3-sg-pill-thumb,
  [data-t3-sg-work-host="1"],
  [data-t3-sg-work-drawer="1"],
  [data-t3-sg-unread-drawer="1"],
  .t3-sg-card[data-enter="1"],
  [data-sidebar="content"] ul[role="presentation"][data-t3-sg-list-enter="1"] {
    animation: none !important;
    transition: none !important;
  }
}
.t3-sg-work-hdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1px 10px 3px;
}
.t3-sg-work-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 650;
  color: #9ad8fb;
}
.t3-sg-work-hide {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: 0;
  background: transparent;
  color: #8fb4cf;
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  line-height: 1;
  padding: 2px 5px;
  border-radius: 5px;
  cursor: pointer;
}
.t3-sg-work-hide svg {
  width: 10px;
  height: 10px;
}
.t3-sg-work-hide:hover {
  background: rgba(56, 189, 248, 0.16);
  color: #e0f4ff;
}
.t3-sg-work-empty {
  padding: 8px 6px;
  font-size: 12px;
  color: var(--sidebar-muted-foreground, #8b9eb4);
  text-align: center;
}

/* Full T3 Card shared typography inside Working Drawer & Done Pop-ups */
.t3-sg-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 9px 11px;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: var(--sidebar-foreground, #f3f7fc);
  text-align: left;
  cursor: pointer;
  transition: box-shadow 140ms ease, background-color 140ms ease;
}
.t3-sg-card:hover {
  background: var(--sidebar-row-hover, rgba(148, 178, 212, 0.08));
}
.t3-sg-card:not([data-colored="1"]):hover {
  box-shadow: inset 0 0 0 1px rgba(186, 208, 232, 0.26);
  background: color-mix(in srgb, var(--sidebar-row-hover, #243346) 85%, rgba(186, 208, 232, 0.10));
}
.t3-sg-card[data-colored="1"]:hover {
  box-shadow: inset 0 0 0 1px rgba(var(--t3sg-rgb), 0.42);
  background: color-mix(in srgb, var(--t3sg-c) 8%, transparent);
}
.t3-sg-card[data-active="1"][data-colored="1"],
.t3-sg-card[data-active="1"][data-colored="1"]:hover {
  box-shadow: inset 0 0 0 1px rgba(var(--t3sg-rgb), 0.62), inset 0 1px 0 rgba(var(--t3sg-rgb), 0.28);
  background: color-mix(in srgb, var(--t3sg-c) 10%, var(--sidebar-row-active, #1c2634));
}
.t3-sg-card[data-active="1"]:not([data-colored="1"]),
.t3-sg-card[data-active="1"]:not([data-colored="1"]):hover {
  box-shadow: inset 0 0 0 1px rgba(214, 230, 248, 0.62), inset 0 1px 0 rgba(255, 255, 255, 0.28);
  background: color-mix(in srgb, #d4e6fa 14%, var(--sidebar-row-active, #253447));
}

.t3-sg-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.t3-sg-proj {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  color: var(--sidebar-muted-foreground, #8b9eb4);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.t3-sg-title {
  font-size: 13.5px;
  font-weight: 560;
  color: var(--sidebar-foreground, #f3f7fc);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.t3-sg-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 1px;
  font-size: 11.5px;
  color: var(--sidebar-muted-foreground, #768ba3);
}
.t3-sg-env {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.t3-sg-env-tag {
  color: #dce8f5;
  font-weight: 600;
  letter-spacing: -0.005em;
}
.t3-sg-env-tag svg {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  color: #dce8f5;
}
/* Native sidebar environment tags: monochrome icon + short machine name */
[data-t3-sg-env="wide"] {
  color: #dce8f5 !important;
  font-weight: 600 !important;
  gap: 5px !important;
}
[data-t3-sg-env="wide"] > svg,
[data-t3-sg-env="compact"] > svg {
  display: none !important;
}
[data-t3-sg-env="wide"]::before,
[data-t3-sg-env="compact"]::before {
  content: "";
  display: inline-block;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  background-color: #dce8f5;
  -webkit-mask-image: var(--t3-sg-env-mask, ${MAC_MINI_MASK_URI});
  mask-image: var(--t3-sg-env-mask, ${MAC_MINI_MASK_URI});
  -webkit-mask-repeat: no-repeat;
  mask-repeat: no-repeat;
  -webkit-mask-position: center;
  mask-position: center;
  -webkit-mask-size: contain;
  mask-size: contain;
}
[data-t3-sg-env-kind="laptop"] {
  --t3-sg-env-mask: ${LAPTOP_MASK_URI};
}
[data-t3-sg-env-kind="desktop"] {
  --t3-sg-env-mask: ${DESKTOP_MASK_URI};
}
[data-t3-sg-env="wide"] > [data-t3-sg-env-short] {
  font-size: 0 !important;
  line-height: 0 !important;
}
[data-t3-sg-env="wide"] > [data-t3-sg-env-short]::before {
  content: attr(data-t3-sg-env-short);
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  letter-spacing: -0.005em;
  color: #dce8f5;
}
.t3-sg-prov {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--sidebar-muted-foreground, #8fa3b8);
  opacity: 0.85;
  flex-shrink: 0;
}
.t3-sg-ico, .t3-sg-ico-img {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  flex-shrink: 0;
}
.t3-sg-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 8.5px;
  font-weight: 700;
  color: #ffffff;
  letter-spacing: -0.02em;
}
.t3-sg-ico-none {
  background: transparent;
  border: 1.25px dashed rgba(148, 178, 212, 0.45);
}
.t3-sg-ico-img {
  object-fit: cover;
}
.t3-sg-done-kicker {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 650;
  color: #6ee7b7;
  flex-shrink: 0;
}
.t3-sg-tap-hint {
  font-size: 11px;
  color: #8ee7c4;
  flex-shrink: 0;
}

.t3-sg-cloned-proj,
.t3-sg-cloned-env,
.t3-sg-cloned-prov {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.t3-sg-cloned-proj > * {
  width: 16px;
  height: 16px;
}
.t3-sg-cloned-env > svg {
  width: 14px;
  height: 14px;
}
.t3-sg-subagents {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  font-weight: 450;
  font-variant-numeric: tabular-nums;
  color: var(--secondary-label, var(--sidebar-muted-foreground, #8b9eb4));
  flex-shrink: 0;
}
.t3-sg-subagents svg {
  width: 14px;
  height: 14px;
  color: var(--icon-muted, var(--sidebar-muted-foreground, #8b9eb4));
  flex-shrink: 0;
}
.t3-sg-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
.t3-sg-status svg {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}
.t3-sg-st-timer {
  font-variant-numeric: tabular-nums;
}
.t3-sg-st-info {
  color: var(--info-foreground, #60a5fa);
}
.t3-sg-st-muted {
  color: var(--muted-foreground, var(--sidebar-muted-foreground, #8b9eb4));
}
.t3-sg-st-warn {
  color: var(--warning-foreground, #fbbf24);
}
.t3-sg-st-input {
  color: #a5b4fc;
}
html:not(.dark) .t3-sg-st-input {
  color: #4f46e5;
}
.t3-sg-st-guest {
  color: var(--guest-foreground, #c4b5fd);
}
.t3-sg-st-error {
  color: var(--error-foreground, #f87171);
}

/* Native Project Group Folder Unread Badge (1 = glowing dot, 2+ = count pill) */
button[data-sidebar-row^="folder:"][data-t3-sg-folder-unread] > :first-child {
  order: 1;
}
button[data-sidebar-row^="folder:"][data-t3-sg-folder-unread] > span.truncate {
  order: 2;
  flex: 0 1 auto !important;
}
button[data-sidebar-row^="folder:"][data-t3-sg-folder-unread] > :not(:first-child):not(span.truncate) {
  order: 4;
}
button[data-sidebar-row^="folder:"][data-t3-sg-folder-unread] > span.rounded-full.bg-success {
  display: none !important;
}
button[data-sidebar-row^="folder:"][data-t3-sg-folder-unread]::after {
  content: "";
  order: 3;
  margin-right: auto;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #34d399;
  box-shadow: 0 0 0 2px rgba(52, 211, 153, 0.26);
  flex-shrink: 0;
}
button[data-sidebar-row^="folder:"][data-t3-sg-folder-unread-multi="1"]::after {
  content: attr(data-t3-sg-folder-unread);
  width: auto;
  min-width: 17px;
  height: 17px;
  padding: 0 4.5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: #062a1d;
  background: #34d399;
  box-shadow: 0 0 0 2px rgba(52, 211, 153, 0.22);
}

/* Same-project Thread Groups nested cleanly inside their Project Folder (pure CSS order, zero React DOM moves) */
li[data-t3-sg-nested-hidden="1"],
li[data-t3-sg-recent-work-hidden="1"] {
  display: none !important;
}
li[data-t3-sg-nested-group="1"] {
  padding-left: 13px !important;
}
/* Grouped threads under same project: Bracket 2 design (rounded project-colored [) at Bracket 3 midpoint size, 1 solid even line */
li[data-t3-sg-grp-pos] {
  position: relative;
  overflow: visible !important;
  padding-left: 13px !important;
}
li[data-t3-sg-grp-pos]::before {
  content: "";
  position: absolute;
  left: 5px;
  width: 7px;
  border-color: color-mix(in srgb, rgb(var(--t3sg-grp-rgb, 148, 178, 212)) 56%, var(--sidebar, #162230));
  border-style: solid;
  border-width: 0;
  pointer-events: none;
}
li[data-t3-sg-grp-pos="first"]::before {
  top: 50%;
  bottom: -3px;
  border-left-width: 1.75px;
  border-top-width: 1.75px;
  border-top-left-radius: 5px;
}
li[data-t3-sg-grp-pos="mid"]::before {
  top: -3px;
  bottom: -3px;
  border-left-width: 1.75px;
}
li[data-t3-sg-grp-pos="last"]::before {
  top: -3px;
  bottom: 50%;
  border-left-width: 1.75px;
  border-bottom-width: 1.75px;
  border-bottom-left-radius: 5px;
}

/* Hover Reply Peek Popover (Option A, 1s hover delay on Unread / Unreplied / Working cards) */
#t3-sg-reply-peek {
  position: fixed;
  z-index: 99999;
  width: 328px;
  max-width: min(328px, calc(100vw - 24px));
  padding: 9px 12px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--popover, #1e2a39) 95%, #0e1620);
  border: 1px solid color-mix(in srgb, var(--border, #425874) 82%, rgba(255, 255, 255, 0.08));
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: var(--foreground, #eef4fb);
  pointer-events: none;
  opacity: 0;
  transform: translateX(-5px);
  visibility: hidden;
  transition: opacity 20ms linear, transform 20ms linear, visibility 0s linear 20ms;
}
#t3-sg-reply-peek[data-open="1"] {
  opacity: 1;
  transform: translateX(0);
  visibility: visible;
  transition: opacity 140ms ease, transform 160ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 0s;
}
html:not(.dark) #t3-sg-reply-peek {
  background: color-mix(in srgb, var(--popover, #ffffff) 96%, #f4f7fb);
  border-color: color-mix(in srgb, var(--border, #cbd5e1) 85%, transparent);
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
}
.t3-sg-peek-body {
  font-size: 12px;
  line-height: 1.48;
  color: color-mix(in srgb, var(--foreground, #eef4fb) 92%, transparent);
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}
.t3-sg-peek-time {
  margin-top: 5px;
  font-size: 10.5px;
  line-height: 1;
  color: var(--muted-foreground, #8ea3bb);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
@media (prefers-reduced-motion: reduce) {
  #t3-sg-reply-peek {
    transition: none !important;
    transform: none !important;
  }
}
`;
    document.head.appendChild(style);
  }

  // Keep every ring on one clock, so redrawing a card never makes its ring jump.
  function syncRings(root) {
    for (const a of root.getAnimations({ subtree: true })) {
      if (a.animationName === 't3-ring') a.startTime = 0;
    }
  }

  function setAttrIfDiff(el, name, val) {
    if (val === null || val === undefined) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else if (el.getAttribute(name) !== String(val)) {
      el.setAttribute(name, String(val));
    }
  }

  // --- Mount Top Pill & Tray ---
  function ensureMounts(sidebarEl) {
    const newThreadBtn = sidebarEl.querySelector('button[aria-label="New thread"]');
    if (!newThreadBtn) return null;

    setAttrIfDiff(sidebarEl, 'data-t3-sg-ready', '1');

    // 1. Top Pill appended inside btnGroup (hides native Projects & New Thread buttons)
    // Order: [ ▤ Group | ● N Unread | ● N Working ]
    const btnGroup = newThreadBtn.parentElement;
    if (btnGroup) setAttrIfDiff(btnGroup, 'data-t3-sg-btn-group', '1');
    let pill = btnGroup ? btnGroup.querySelector('[data-t3-sg-pill="1"]') : null;
    if (btnGroup && !pill) {
      pill = document.createElement('div');
      pill.setAttribute('data-t3-sg-pill', '1');
      pill.innerHTML = `
        <span class="t3-sg-pill-thumb" data-t3-sg-pill-thumb="1" aria-hidden="true"></span>
        <button type="button" class="t3-sg-pbtn" data-kind="group" aria-label="Toggle grouped by project">
          <span class="t3-sg-morph" aria-hidden="true">${ICONS.recent}${ICONS.folder}</span>
        </button>
        <span class="t3-sg-pdiv" data-div="1" aria-hidden="true"></span>
        <button type="button" class="t3-sg-pbtn" data-kind="unread" aria-label="Toggle unread and unreplied threads">
          <span class="t3-sg-umorph" aria-hidden="true">
            <span class="t3-sg-udot"></span>
            ${ICONS.replyArrow}
          </span>
          <span data-t3-sg-unread-count="1">0</span>
        </button>
        <span class="t3-sg-pdiv" data-div="2" aria-hidden="true"></span>
        <button type="button" class="t3-sg-pbtn" data-kind="working" aria-label="Show or hide working threads">
          <span class="t3-sg-dot" aria-hidden="true"></span>
          <span data-t3-sg-work-count="1">0</span>
        </button>
      `;
      pill.querySelector('[data-kind="group"]').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (unreadFilterOpen) {
          // Return straight back to Projects/Recent without flipping the current mode
          setUnreadFilterOpen(false);
          if (workingOpen) setWorkingOpen(false);
          return;
        }
        if (workingOpen) setWorkingOpen(false);
        const cur = e.currentTarget.getAttribute('data-grouped') === '1';
        toggleNativeGroupedMode(cur);
      });
      pill.querySelector('[data-kind="unread"]').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleUnreadPillClick();
      });
      pill.querySelector('[data-kind="working"]').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setWorkingOpen(unreadFilterOpen ? true : !workingOpen);
      });
      btnGroup.appendChild(pill);
    }

    // 2. Pinned Done Tray appended inside iS's fixedHeader wrapper (<div class="w-full shrink-0">)
    const headerGroup = newThreadBtn.closest('[data-sidebar="group"]');
    const fixedHeaderWrap = headerGroup ? headerGroup.parentElement : null;
    let tray = fixedHeaderWrap ? fixedHeaderWrap.querySelector(':scope > [data-t3-sg-tray="1"]') : null;
    if (fixedHeaderWrap && !tray) {
      tray = document.createElement('div');
      tray.setAttribute('data-t3-sg-tray', '1');
      fixedHeaderWrap.appendChild(tray);
    }

    // 3. Scrolling Working Host + Unread Filter Host appended inside [data-sidebar="content"]
    const contentEl = sidebarEl.querySelector('[data-sidebar="content"]');
    let workHost = contentEl ? contentEl.querySelector(':scope > [data-t3-sg-work-host="1"]') : null;
    if (contentEl && !workHost) {
      workHost = document.createElement('div');
      workHost.setAttribute('data-t3-sg-work-host', '1');
      contentEl.appendChild(workHost);
    }
    let unreadHost = contentEl ? contentEl.querySelector(':scope > [data-t3-sg-unread-host="1"]') : null;
    if (contentEl && !unreadHost) {
      unreadHost = document.createElement('div');
      unreadHost.setAttribute('data-t3-sg-unread-host', '1');
      contentEl.appendChild(unreadHost);
    }

    return { pill, tray, workHost, unreadHost };
  }

  function renderTray(tray, workHost, workingThreads, data, activeThreadKey, sidebarEl) {
    if (tray) {
      // 1. Render 10-second Completed Pop-Up Stack (pinned below Search)
      const doneKeysSig = donePopups.map(d => {
        if (data.projectByKey.has(d.projInfo.pk)) d.projInfo = resolveProjectVisual(d.thread, data);
        return `${d.key}:${d.fading ? 1 : 0}:${d.envLabel || ''}:${projectVisualSignature(d.projInfo)}`;
      }).join('|');
      let doneStack = tray.querySelector('[data-t3-sg-done-stack="1"]');
      if (donePopups.length === 0) {
        if (doneStack) doneStack.remove();
        lastDoneKeysSig = '';
      } else if (doneKeysSig !== lastDoneKeysSig || !doneStack) {
        lastDoneKeysSig = doneKeysSig;
        if (!doneStack) {
          doneStack = document.createElement('div');
          doneStack.setAttribute('data-t3-sg-done-stack', '1');
          tray.prepend(doneStack);
        }
        doneStack.innerHTML = donePopups
          .map((item) => {
            const pv = item.projInfo;
            const title = String(item.thread.title || 'Untitled thread');
            return `
              <div class="t3-sg-done-card${item.fading ? ' t3-sg-fading' : ''}" role="button" tabindex="0"
                   data-t3-sg-done-card="${escapeHtml(item.key)}"
                   data-colored="${pv.color ? '1' : '0'}" ${renderCardStyleAttr(pv.color)}>
                <div class="t3-sg-top">
                  ${renderProjectIconHtml(pv)}
                  <span class="t3-sg-done-kicker">${ICONS.check} Just finished</span>
                  <span class="t3-sg-proj">· ${escapeHtml(pv.name)}</span>
                  <button type="button" class="t3-sg-done-dismiss" data-t3-sg-dismiss="${escapeHtml(item.key)}" aria-label="Dismiss">${ICONS.close}</button>
                </div>
                <div class="t3-sg-title">${escapeHtml(title)}</div>
                <div class="t3-sg-meta">
                  ${renderCardEnvHtml(item.envLabel)}
                  <span class="t3-sg-tap-hint">Tap to open →</span>
                </div>
              </div>
            `;
          })
          .join('');

        for (const card of doneStack.querySelectorAll('[data-t3-sg-done-card]')) {
          const key = card.getAttribute('data-t3-sg-done-card');
          card.addEventListener('pointerenter', () => {
            const it = donePopups.find((p) => p.key === key);
            if (it) it.paused = true;
          });
          card.addEventListener('pointerleave', () => {
            const it = donePopups.find((p) => p.key === key);
            if (it) it.paused = false;
          });
          card.addEventListener('click', (e) => {
            const dis = e.target.closest('[data-t3-sg-dismiss]');
            if (dis) {
              e.stopPropagation();
              dismissDonePopup(key);
              return;
            }
            const it = donePopups.find((p) => p.key === key);
            if (it) navigateToThread(it.thread, sidebarEl);
          });
          card.addEventListener('contextmenu', (e) => {
            const it = donePopups.find((p) => p.key === key);
            if (it) openNativeThreadContextMenu(it.thread, e, sidebarEl);
          });
          card.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              const it = donePopups.find((p) => p.key === key);
              if (it) navigateToThread(it.thread, sidebarEl);
            }
          });
        }
      }
    }

    // 2. Render Collapsible Working section inside scrolling [data-sidebar="content"] (smooth grid expand/collapse!)
    if (!workHost) return;
    const isUnreadCovering = unreadFilterOpen;
    let workWrap = workHost.querySelector(':scope > .t3-sg-work-collapse');
    let workDrawer = workWrap ? workWrap.querySelector('[data-t3-sg-work-drawer="1"]') : null;
    if (!workingOpen || isUnreadCovering) {
      if (!workingOpen && wasWorkingRenderedOpen && workDrawer) {
        wasWorkingRenderedOpen = false;
        prevRenderedWorkKeys.clear();
        lastWorkSignature = '';
        setAttrIfDiff(workHost, 'data-open', '0');
        setAttrIfDiff(workDrawer, 'data-closing', '1');
        if (workCloseTimer) clearTimeout(workCloseTimer);
        workCloseTimer = window.setTimeout(() => {
          workCloseTimer = null;
          if (!workingOpen) {
            const w = workHost.querySelector(':scope > .t3-sg-work-collapse');
            if (w) w.remove();
          }
        }, 260);
      } else if (isUnreadCovering) {
        if (workCloseTimer) {
          clearTimeout(workCloseTimer);
          workCloseTimer = null;
        }
        setAttrIfDiff(workHost, 'data-open', '0');
        if (workWrap) workWrap.remove();
        lastWorkSignature = '';
      } else if (!workCloseTimer) {
        setAttrIfDiff(workHost, 'data-open', '0');
        if (workWrap) workWrap.remove();
        lastWorkSignature = '';
      }
      return;
    }

    if (workCloseTimer) {
      clearTimeout(workCloseTimer);
      workCloseTimer = null;
    }

    // Keep hover-peek metadata fresh for Working cards even when card list signature didn't change
    for (const w of workingThreads) {
      updatePeekCardMeta(w, w.key === activeThreadKey);
    }

    const workSig = workingThreads
      .map((w) => {
        const hasEnvIco = envIconHtmlCache.has(w.thread.environmentId) ? 1 : 0;
        const hasProvIco = provIconHtmlByThread.has(w.key) ? 1 : 0;
        const visual = projectVisualSignature(w.projInfo);
        const timerStart = getStatusTimerStartMs(w.thread, w.status) || 0;
        const goalAct = w.thread.goal && w.thread.goal.status === 'active' ? 1 : 0;
        return `${w.key}:${w.status}:${goalAct}:${w.subCount}:${timerStart}:${w.thread.title || ''}:${w.envLabel || ''}:${w.key === activeThreadKey ? 1 : 0}:${hasEnvIco}${hasProvIco}:${visual}`;
      })
      .join('|');
    if (workDrawer && wasWorkingRenderedOpen && workSig === lastWorkSignature) return;
    lastWorkSignature = workSig;

    const isFreshWorkOpen = !wasWorkingRenderedOpen;
    const swapDir = isFreshWorkOpen ? pendingSwapDir : 'none';
    if (isFreshWorkOpen && pendingSwapDir === 'to-working') pendingSwapDir = 'none';

    if (!workWrap) {
      workWrap = document.createElement('div');
      workWrap.className = 't3-sg-work-collapse';
      workHost.appendChild(workWrap);
    }
    if (!workDrawer) {
      workDrawer = document.createElement('div');
      workDrawer.setAttribute('data-t3-sg-work-drawer', '1');
      workWrap.appendChild(workDrawer);
    }
    workDrawer.removeAttribute('data-closing');
    setAttrIfDiff(workDrawer, 'data-enter', isFreshWorkOpen ? '1' : null);
    setAttrIfDiff(workDrawer, 'data-swap-dir', swapDir !== 'none' ? swapDir : null);

    let staggerCounter = 0;
    const cardsHtml =
      workingThreads.length === 0
        ? `<div class="t3-sg-work-empty">No threads currently working</div>`
        : workingThreads
            .map((w) => {
              const pv = w.projInfo;
              const isAct = w.key === activeThreadKey;
              const shouldAnimateCard = isFreshWorkOpen || !prevRenderedWorkKeys.has(w.key);
              const idx = shouldAnimateCard ? staggerCounter++ : -1;
              return `
                <div role="button" tabindex="0" class="t3-sg-card"
                     data-t3-sg-work-key="${escapeHtml(w.key)}"
                     data-colored="${pv.color ? '1' : '0'}"
                     data-active="${isAct ? '1' : '0'}"
                     ${shouldAnimateCard ? 'data-enter="1"' : ''}
                     ${renderCardStyleAttr(pv.color, idx)}>
                  <div class="t3-sg-top">
                    ${renderProjectIconHtml(pv)}
                    <span class="t3-sg-proj">${escapeHtml(pv.name)}</span>
                    <span class="t3-sg-status-slot">
                      <span class="t3-sg-status-idle">${renderStatusChipHtml(w.thread, w.status, w.subCount)}</span>
                      <span class="t3-sg-hover-actions">
                        <button type="button" class="t3-sg-snooze-btn" data-t3-sg-snooze-key="${escapeHtml(w.key)}" aria-label="Snooze thread" title="Snooze thread">${ICONS.clock}</button>
                        <button type="button" class="t3-sg-settle-btn" data-t3-sg-settle-key="${escapeHtml(w.key)}" aria-label="Settle thread" title="Settle thread">${ICONS.check}<span>Settle</span></button>
                      </span>
                    </span>
                  </div>
                  <div class="t3-sg-title">${escapeHtml(w.thread.title || 'Untitled thread')}</div>
                  <div class="t3-sg-meta">
                    ${renderCardEnvHtml(w.envLabel)}
                    ${renderProviderIconHtml(w.thread)}
                  </div>
                </div>
              `;
            })
            .join('');

    workDrawer.innerHTML = `
      <div class="t3-sg-work-hdr">
        <span class="t3-sg-work-title">
          <span class="t3-sg-dot${workingThreads.length > 0 ? ' live' : ''}"></span>
          Working · ${workingThreads.length}
        </span>
        <button type="button" class="t3-sg-work-hide" data-t3-sg-hide-work="1">Hide ${ICONS.close}</button>
      </div>
      ${cardsHtml}
    `;
    syncRings(workDrawer);

    prevRenderedWorkKeys.clear();
    for (const w of workingThreads) prevRenderedWorkKeys.add(w.key);
    wasWorkingRenderedOpen = true;

    if (workHost.getAttribute('data-open') !== '1') {
      if (isFreshWorkOpen) {
        workHost.setAttribute('data-open', '0');
        void workHost.offsetHeight;
      }
      workHost.setAttribute('data-open', '1');
    }

    const hideBtn = workDrawer.querySelector('[data-t3-sg-hide-work="1"]');
    if (hideBtn) {
      hideBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setWorkingOpen(false);
      });
    }
    for (const btn of workDrawer.querySelectorAll('[data-t3-sg-work-key]')) {
      const key = btn.getAttribute('data-t3-sg-work-key');
      btn.addEventListener('click', (e) => {
        const snoozeEl = e.target instanceof Element ? e.target.closest('[data-t3-sg-snooze-key]') : null;
        if (snoozeEl) {
          e.preventDefault();
          e.stopPropagation();
          const found = workingThreads.find((w) => w.key === key);
          if (found) openSnoozeMenu(found.thread, snoozeEl, btn, sidebarEl);
          return;
        }
        const settleEl = e.target instanceof Element ? e.target.closest('[data-t3-sg-settle-key]') : null;
        if (settleEl) {
          e.preventDefault();
          e.stopPropagation();
          const found = workingThreads.find((w) => w.key === key);
          if (found) settleThreadNative(found.thread, sidebarEl);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        for (const other of workDrawer.querySelectorAll('[data-t3-sg-work-key]')) {
          other.setAttribute('data-active', other === btn ? '1' : '0');
        }
        const found = workingThreads.find((w) => w.key === key);
        if (found) navigateToThread(found.thread, sidebarEl, { preserveScroll: true });
      });
      btn.addEventListener('keydown', (e) => {
        if (e.target instanceof Element && e.target.closest('[data-t3-sg-settle-key], [data-t3-sg-snooze-key]')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const found = workingThreads.find((w) => w.key === key);
          if (found) navigateToThread(found.thread, sidebarEl, { preserveScroll: true });
        }
      });
      btn.addEventListener('contextmenu', (e) => {
        const found = workingThreads.find((w) => w.key === key);
        if (found) openNativeThreadContextMenu(found.thread, e, sidebarEl);
      });
    }
  }

  // --- Hover Reply Peek (Option A, 1s hover delay on Unread / Unreplied / Working cards, 20ms dismiss on move) ---
  const PEEK_PREFETCH_DELAY_MS = 300;
  const PEEK_HOVER_DELAY_MS = 1000;
  const PEEK_FAIL_COOLDOWN_MS = 30000;
  const peekCardMeta = new Map();
  const transcriptCache = new Map();
  const transcriptInFlight = new Map();
  let cachedLoadThreadTranscript = null;
  let peekPrefetchTimer = null;
  let peekTimer = null;
  let peekHoverKey = null;
  let peekDwellReadyKey = null;
  let peekOpenKey = null;
  let peekEl = null;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let peekOpenX = 0;
  let peekOpenY = 0;

  function cleanMarkdownForPeek(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    // Strip T3's occasional model-fallback notice prefix
    s = s.replace(/^Requested model [^;\n]+;\s*the provider reported running [^.\n]+\.\s*/i, '');
    // Replace fenced code blocks with compact inline summary
    s = s.replace(/```[^\n]*\n?([\s\S]*?)```/g, (_, inner) => {
      const oneLine = String(inner || '').replace(/\s+/g, ' ').trim();
      return oneLine ? oneLine.slice(0, 80) : '[code]';
    });
    // Markdown links & images -> label
    s = s.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');
    s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    // Headings, blockquote markers, list bullets, emphasis, inline backticks
    s = s.replace(/^\s{0,3}#{1,6}\s+/gm, '');
    s = s.replace(/^\s*>\s?/gm, '');
    s = s.replace(/^\s*[-*+]\s+/gm, '• ');
    s = s.replace(/`([^`]+)`/g, '$1');
    s = s.replace(/(\*\*|__)(.*?)\1/g, '$2');
    s = s.replace(/(^|\W)(\*|_)(?!\s)(.*?)(?<!\s)\2(?=\W|$)/g, '$1$3');
    s = s.replace(/~~(.*?)~~/g, '$1');
    // Collapse whitespace & newlines into crisp readable flow
    s = s.replace(/\r?\n+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    if (s.length > 360) s = s.slice(0, 357).trimEnd() + '…';
    return s;
  }

  function findLoadThreadTranscript() {
    if (typeof cachedLoadThreadTranscript === 'function') return cachedLoadThreadTranscript;
    const probes = [
      document.querySelector('[data-chat-composer-form="true"]'),
      document.querySelector('[data-testid="composer-editor"]'),
      document.querySelector('[data-chat-column="true"]')
    ].filter(Boolean);

    const inspectSlot = (val) => {
      if (!val || typeof val !== 'object') return null;
      if (typeof val.loadThreadTranscript === 'function') return val.loadThreadTranscript;
      return null;
    };

    for (const node of probes) {
      let f = getFiber(node);
      for (let depth = 0; depth < 32 && f; depth++) {
        const mcData = f.updateQueue && f.updateQueue.memoCache && f.updateQueue.memoCache.data;
        if (Array.isArray(mcData)) {
          for (const chunk of mcData) {
            if (!Array.isArray(chunk)) continue;
            for (let i = 0; i < chunk.length; i++) {
              const hit = inspectSlot(chunk[i]);
              if (hit) {
                cachedLoadThreadTranscript = hit;
                return hit;
              }
            }
          }
        }
        let hook = f.memoizedState;
        let steps = 0;
        while (hook && steps++ < 110) {
          const ms = hook.memoizedState;
          const hit = inspectSlot(ms);
          if (hit) {
            cachedLoadThreadTranscript = hit;
            return hit;
          }
          if (Array.isArray(ms)) {
            for (let i = 0; i < ms.length; i++) {
              const h2 = inspectSlot(ms[i]);
              if (h2) {
                cachedLoadThreadTranscript = h2;
                return h2;
              }
            }
          }
          hook = hook.next;
        }
        f = f.return;
      }
    }
    return null;
  }

  function extractInlineReplyFromThreadObj(thread) {
    if (!thread || typeof thread !== 'object') return null;
    const lvm =
      thread.latestVisibleMessage ||
      (thread.source && thread.source.latestVisibleMessage) ||
      null;
    if (lvm && typeof lvm === 'object' && lvm.role === 'assistant' && typeof lvm.text === 'string' && lvm.text.trim()) {
      const body = cleanMarkdownForPeek(lvm.text);
      if (body) {
        const updatedMs = lvm.updatedAt ? Date.parse(lvm.updatedAt) : NaN;
        return {
          role: 'assistant',
          body,
          updatedMs: Number.isFinite(updatedMs) ? updatedMs : 0
        };
      }
    }
    return null;
  }

  function extractReplyFromActiveDom() {
    const rows = document.querySelectorAll('[data-message-role="assistant"] .chat-markdown');
    for (let i = rows.length - 1; i >= 0; i--) {
      const el = rows[i];
      if (!el || !el.isConnected) continue;
      // Clone & strip any injected quote copy headers so only real reply text is read
      const clone = el.cloneNode(true);
      for (const ui of clone.querySelectorAll('[data-t3-bq-ui], [data-thread-find-ignore], button')) {
        ui.remove();
      }
      const body = cleanMarkdownForPeek(clone.textContent || '');
      if (body) return { role: 'assistant', body, updatedMs: 0 };
    }
    return null;
  }

  function parseAnyTs(v) {
    if (v == null) return 0;
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : 0;
    if (typeof v === 'object' && typeof v.epochMillis === 'number') return v.epochMillis;
    const ms = Date.parse(String(v));
    return Number.isFinite(ms) ? ms : 0;
  }

  function extractReplyFromPayload(payload) {
    if (!payload || typeof payload !== 'object') return null;
    const items =
      (Array.isArray(payload.items) && payload.items) ||
      (payload.projection && Array.isArray(payload.projection.visibleTurnItems) && payload.projection.visibleTurnItems) ||
      null;
    const messages =
      (payload.projection && Array.isArray(payload.projection.messages) && payload.projection.messages) ||
      (Array.isArray(payload.messages) && payload.messages) ||
      null;

    // 1. Prefer the latest non-empty assistant_message in items
    if (items && items.length > 0) {
      for (let i = items.length - 1; i >= 0; i--) {
        const entry = items[i];
        const it = entry && entry.item ? entry.item : entry;
        if (!it || it.type !== 'assistant_message') continue;
        if (typeof it.text !== 'string' || !it.text.trim()) continue;
        const body = cleanMarkdownForPeek(it.text);
        if (body) {
          const ts = parseAnyTs(it.updatedAt || it.createdAt || payload.updatedAt);
          return { role: 'assistant', body, updatedMs: ts };
        }
      }
    }

    // 2. Check projection.messages for latest assistant message
    if (messages && messages.length > 0) {
      for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i];
        if (!m || m.role !== 'assistant' || typeof m.text !== 'string' || !m.text.trim()) continue;
        const body = cleanMarkdownForPeek(m.text);
        if (body) {
          const ts = parseAnyTs(m.updatedAt || m.createdAt);
          return { role: 'assistant', body, updatedMs: ts };
        }
      }
    }
    return null;
  }

  function updatePeekCardMeta(item, isActive) {
    if (!item || !item.key || !item.thread) return;
    const inline = extractInlineReplyFromThreadObj(item.thread);
    peekCardMeta.set(item.key, {
      key: item.key,
      thread: item.thread,
      envId: item.thread.environmentId || '',
      threadId: item.thread.id || '',
      threadUpdatedAt: String(item.thread.updatedAt || item.lastMsgMs || ''),
      projName: item.projInfo && item.projInfo.name ? item.projInfo.name : 'No project',
      projColor: item.projInfo && item.projInfo.color ? item.projInfo.color : '',
      lastMsgMs: item.lastMsgMs || 0,
      isActive: !!isActive,
      inline
    });
  }

  function getCachedReplyForMeta(meta) {
    if (!meta) return null;
    if (meta.inline && meta.inline.body) return meta.inline;
    const cached = transcriptCache.get(meta.key);
    if (cached && cached.body && cached.threadUpdatedAt === meta.threadUpdatedAt) {
      return cached;
    }
    if (meta.isActive) {
      const domHit = extractReplyFromActiveDom();
      if (domHit && domHit.body) return domHit;
    }
    return null;
  }

  async function fetchReplyForCard(key) {
    const meta = peekCardMeta.get(key);
    if (!meta || !meta.threadId) return null;

    const existing = getCachedReplyForMeta(meta);
    if (existing) return existing;

    const prevCached = transcriptCache.get(key);
    if (
      prevCached &&
      prevCached.failed &&
      prevCached.threadUpdatedAt === meta.threadUpdatedAt &&
      Date.now() - prevCached.fetchedAt < PEEK_FAIL_COOLDOWN_MS
    ) {
      return null;
    }

    if (transcriptInFlight.has(key)) {
      return transcriptInFlight.get(key);
    }

    const req = (async () => {
      let reply = null;

      // 1. Native T3 loadThreadTranscript (handles BOTH local MacBook Pro and remote Mac mini auth!)
      try {
        const loader = findLoadThreadTranscript();
        if (loader && meta.envId) {
          const exit = await loader({
            environmentId: meta.envId,
            input: { threadId: meta.threadId }
          });
          if (exit && exit._tag === 'Success' && exit.value) {
            reply = extractReplyFromPayload(exit.value);
          }
        }
      } catch {}

      // 2. Fallback to bounded snapshot HTTP endpoint (super fast & works even on huge transcripts!)
      if (!reply) {
        try {
          const url = `/api/orchestration/threads/${encodeURIComponent(meta.threadId)}/bounded?deferWork=1&deferTurns=1`;
          const resp = await fetch(url, {
            credentials: 'include',
            headers: { 'x-t3-orchestration-protocol': '2' }
          });
          if (resp.ok) {
            const json = await resp.json();
            reply = extractReplyFromPayload(json);
          }
        } catch {}
      }

      if (reply && reply.body) {
        const entry = {
          threadUpdatedAt: meta.threadUpdatedAt,
          role: reply.role,
          body: reply.body,
          updatedMs: reply.updatedMs,
          fetchedAt: Date.now()
        };
        transcriptCache.set(key, entry);
        // Trim cache if it grows large
        if (transcriptCache.size > 160) {
          const oldestKey = transcriptCache.keys().next().value;
          if (oldestKey) transcriptCache.delete(oldestKey);
        }
        return entry;
      }

      transcriptCache.set(key, {
        threadUpdatedAt: meta.threadUpdatedAt,
        failed: true,
        fetchedAt: Date.now()
      });
      return null;
    })().finally(() => {
      transcriptInFlight.delete(key);
      if (peekHoverKey === key && peekDwellReadyKey === key && !peekOpenKey) {
        showReplyPeek(key);
      }
    });

    transcriptInFlight.set(key, req);
    return req;
  }

  function formatPeekTime(ms) {
    if (!ms || !Number.isFinite(ms)) return '';
    const diff = Math.max(0, Date.now() - ms);
    if (diff < 60000) return 'just now';
    const rel = formatRelativeShort(ms);
    return rel ? `${rel} ago` : '';
  }

  function ensurePeekEl() {
    if (peekEl && peekEl.isConnected) return peekEl;
    peekEl = document.getElementById('t3-sg-reply-peek');
    if (!peekEl) {
      peekEl = document.createElement('div');
      peekEl.id = 't3-sg-reply-peek';
      peekEl.setAttribute('role', 'tooltip');
      peekEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(peekEl);
    }
    return peekEl;
  }

  function clearPeekTimers() {
    if (peekPrefetchTimer !== null) {
      window.clearTimeout(peekPrefetchTimer);
      peekPrefetchTimer = null;
    }
    if (peekTimer !== null) {
      window.clearTimeout(peekTimer);
      peekTimer = null;
    }
  }

  function hideReplyPeek(keepHoverKey) {
    clearPeekTimers();
    if (!keepHoverKey) {
      peekHoverKey = null;
      peekDwellReadyKey = null;
    }
    peekOpenKey = null;
    if (peekEl && peekEl.isConnected) {
      peekEl.setAttribute('data-open', '0');
      peekEl.setAttribute('aria-hidden', 'true');
    }
  }

  function getCardPeekKey(card) {
    if (!card) return '';
    return card.getAttribute('data-t3-sg-unread-key') || card.getAttribute('data-t3-sg-work-key') || '';
  }

  function findLivePeekCard(key) {
    const cards = document.querySelectorAll(
      '[data-t3-sg-unread-drawer="1"] .t3-sg-card[data-t3-sg-unread-key], [data-t3-sg-work-drawer="1"] .t3-sg-card[data-t3-sg-work-key]'
    );
    for (const c of cards) {
      if (getCardPeekKey(c) === key) return c;
    }
    return null;
  }

  function showReplyPeek(key) {
    if (peekHoverKey !== key) return;
    if (!document.hasFocus()) return;
    if (document.querySelector('.t3-sg-snooze-menu')) return;

    const card = findLivePeekCard(key);
    if (!card || !card.isConnected) return;
    if (card.getAttribute('data-snooze-open') === '1') return;
    try {
      if (!card.matches(':hover')) return;
    } catch {}

    const meta = peekCardMeta.get(key);
    if (!meta) return;

    const reply = getCachedReplyForMeta(meta);
    if (!reply || !reply.body) {
      // Kick off fetch if not already started; completion callback will call showReplyPeek(key)
      fetchReplyForCard(key);
      return;
    }

    const sidebarEl = card.closest('[data-app-sidebar]') || document.querySelector('[data-app-sidebar]');
    if (!sidebarEl) return;

    const el = ensurePeekEl();
    const timeText = formatPeekTime(reply.updatedMs || meta.lastMsgMs);
    el.innerHTML = `<div class="t3-sg-peek-body">${escapeHtml(reply.body)}</div>${
      timeText ? `<div class="t3-sg-peek-time">${escapeHtml(timeText)}</div>` : ''
    }`;

    const sRect = sidebarEl.getBoundingClientRect();
    const cRect = card.getBoundingClientRect();
    const popW = Math.min(328, Math.max(220, window.innerWidth - sRect.right - 20));
    el.style.width = `${popW}px`;
    const left = Math.min(window.innerWidth - popW - 12, Math.max(12, Math.round(sRect.right + 8)));
    el.style.left = `${left}px`;

    const popH = el.offsetHeight || 84;
    const top = Math.max(12, Math.min(window.innerHeight - popH - 12, Math.round(cRect.top - 2)));
    el.style.top = `${top}px`;

    el.setAttribute('data-open', '1');
    el.setAttribute('aria-hidden', 'false');
    peekOpenKey = key;
    peekOpenX = lastPointerX;
    peekOpenY = lastPointerY;
  }

  function renderUnreadView(
    unreadHost,
    unreadItems,
    unrepliedItems,
    trueUnreadCount,
    unreadThreadKeys,
    activeThreadKey,
    sidebarEl,
    isSearching
  ) {
    const showFilter = unreadFilterOpen && !isSearching;
    setAttrIfDiff(sidebarEl, 'data-t3-sg-unread-only', showFilter ? '1' : null);
    if (!unreadHost) return;
    let drawer = unreadHost.querySelector('[data-t3-sg-unread-drawer="1"]');
    if (!showFilter) {
      if (wasUnreadRenderedOpen) {
        hideReplyPeek(false);
        wasUnreadRenderedOpen = false;
        lastRenderedUnreadMode = null;
        prevRenderedUnreadKeys.clear();
        if (!workingOpen) pulseNativeListEnter(sidebarEl);
      }
      if (drawer) drawer.remove();
      lastUnreadSignature = '';
      return;
    }

    const mode = unreadSubMode; // 'unread' | 'unreplied'
    const items = mode === 'unreplied' ? unrepliedItems : unreadItems;
    const unrepliedCount = unrepliedItems.length;

    // Keep live hover-peek metadata fresh even when card list signature didn't change
    for (const u of items) {
      updatePeekCardMeta(u, u.key === activeThreadKey);
    }
    if (peekOpenKey && !findLivePeekCard(peekOpenKey)) {
      hideReplyPeek(false);
    }

    const minuteBucket = Math.floor(Date.now() / 60000);
    const sig = `${mode}|${minuteBucket}|${trueUnreadCount}|${unrepliedCount}|` + items
      .map((u) => {
        const hasEnvIco = envIconHtmlCache.has(u.thread.environmentId) ? 1 : 0;
        const hasProvIco = provIconHtmlByThread.has(u.key) ? 1 : 0;
        const visual = projectVisualSignature(u.projInfo);
        const isUnr = unreadThreadKeys.has(u.key) ? 1 : 0;
        return `${u.key}:${u.lastMsgMs}:${u.thread.title || ''}:${u.envLabel || ''}:${u.key === activeThreadKey ? 1 : 0}:${u.isPinnedOpen ? 1 : 0}:${isUnr}:${hasEnvIco}${hasProvIco}:${visual}`;
      })
      .join('|');
    if (drawer && wasUnreadRenderedOpen && lastRenderedUnreadMode === mode && sig === lastUnreadSignature) return;
    lastUnreadSignature = sig;

    const isFreshUnreadOpen = !wasUnreadRenderedOpen;
    const isSubmodeSwap = wasUnreadRenderedOpen && lastRenderedUnreadMode !== mode;
    if (isSubmodeSwap) hideReplyPeek(false);
    const swapDir = isFreshUnreadOpen || isSubmodeSwap ? pendingSwapDir : 'none';
    if (swapDir === 'to-unread' || swapDir === 'to-unreplied' || swapDir === 'to-unread-sub') {
      pendingSwapDir = 'none';
    }

    if (!drawer) {
      drawer = document.createElement('div');
      drawer.setAttribute('data-t3-sg-unread-drawer', '1');
      unreadHost.appendChild(drawer);
    }
    setAttrIfDiff(drawer, 'data-mode', mode);
    setAttrIfDiff(drawer, 'data-enter', isFreshUnreadOpen ? '1' : null);
    setAttrIfDiff(drawer, 'data-swap-dir', swapDir !== 'none' ? swapDir : null);

    let staggerCounter = 0;
    const emptyText =
      mode === 'unreplied'
        ? 'All caught up — no unreplied threads'
        : 'All caught up — no unread threads';

    const cardsHtml =
      items.length === 0
        ? `<div class="t3-sg-work-empty">${emptyText}</div>`
        : items
            .map((u) => {
              const pv = u.projInfo;
              const isAct = u.key === activeThreadKey;
              const rel = formatRelativeShort(u.lastMsgMs);
              const isStillUnread = unreadThreadKeys.has(u.key);
              const shouldAnimateCard = isFreshUnreadOpen || isSubmodeSwap || !prevRenderedUnreadKeys.has(u.key);
              const idx = shouldAnimateCard ? staggerCounter++ : -1;
              const statusHtml =
                mode === 'unreplied'
                  ? isStillUnread
                    ? `<span class="t3-sg-chip-done">${ICONS.doneCircle} Done</span>`
                    : `<span class="t3-sg-chip-unreplied">${ICONS.replyTiny} Reply</span>`
                  : u.isPinnedOpen
                  ? ''
                  : `<span class="t3-sg-chip-done">${ICONS.doneCircle} Done</span>`;
              return `
                <div role="button" tabindex="0" class="t3-sg-card"
                     data-t3-sg-unread-key="${escapeHtml(u.key)}"
                     data-colored="${pv.color ? '1' : '0'}"
                     data-active="${isAct ? '1' : '0'}"
                     ${shouldAnimateCard ? 'data-enter="1"' : ''}
                     ${renderCardStyleAttr(pv.color, idx)}>
                  <div class="t3-sg-top">
                    ${renderProjectIconHtml(pv)}
                    <span class="t3-sg-proj">${escapeHtml(pv.name)}</span>
                    <span class="t3-sg-status-slot">
                      <span class="t3-sg-status-idle">
                        ${statusHtml}
                        ${rel ? `<span class="t3-sg-time">${escapeHtml(rel)}</span>` : ''}
                      </span>
                      <span class="t3-sg-hover-actions">
                        <button type="button" class="t3-sg-snooze-btn" data-t3-sg-snooze-key="${escapeHtml(u.key)}" aria-label="Snooze thread" title="Snooze thread">${ICONS.clock}</button>
                        <button type="button" class="t3-sg-settle-btn" data-t3-sg-settle-key="${escapeHtml(u.key)}" aria-label="Settle thread" title="Settle thread">${ICONS.check}<span>Settle</span></button>
                      </span>
                    </span>
                  </div>
                  <div class="t3-sg-title">${escapeHtml(u.thread.title || 'Untitled thread')}</div>
                  <div class="t3-sg-meta">
                    ${renderCardEnvHtml(u.envLabel)}
                    ${renderProviderIconHtml(u.thread)}
                  </div>
                </div>
              `;
            })
            .join('');

    drawer.innerHTML = cardsHtml;

    prevRenderedUnreadKeys.clear();
    for (const u of items) prevRenderedUnreadKeys.add(u.key);
    wasUnreadRenderedOpen = true;
    lastRenderedUnreadMode = mode;

    for (const btn of drawer.querySelectorAll('[data-t3-sg-unread-key]')) {
      const key = btn.getAttribute('data-t3-sg-unread-key');
      btn.addEventListener('click', (e) => {
        const snoozeEl = e.target instanceof Element ? e.target.closest('[data-t3-sg-snooze-key]') : null;
        if (snoozeEl) {
          e.preventDefault();
          e.stopPropagation();
          const found = items.find((u) => u.key === key);
          if (found) openSnoozeMenu(found.thread, snoozeEl, btn, sidebarEl);
          return;
        }
        const settleEl = e.target instanceof Element ? e.target.closest('[data-t3-sg-settle-key]') : null;
        if (settleEl) {
          e.preventDefault();
          e.stopPropagation();
          const found = items.find((u) => u.key === key);
          if (found) settleThreadNative(found.thread, sidebarEl);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        for (const other of drawer.querySelectorAll('[data-t3-sg-unread-key]')) {
          other.setAttribute('data-active', other === btn ? '1' : '0');
        }
        const found = items.find((u) => u.key === key);
        if (found) {
          if (mode === 'unread') {
            pinnedUnreadKey = found.key;
            lastUnreadSignature = '';
          }
          navigateToThread(found.thread, sidebarEl, { preserveScroll: true });
        }
      });
      btn.addEventListener('keydown', (e) => {
        if (e.target instanceof Element && e.target.closest('[data-t3-sg-settle-key], [data-t3-sg-snooze-key]')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const found = items.find((u) => u.key === key);
          if (found) {
            if (mode === 'unread') {
              pinnedUnreadKey = found.key;
              lastUnreadSignature = '';
            }
            navigateToThread(found.thread, sidebarEl, { preserveScroll: true });
          }
        }
      });
      btn.addEventListener('contextmenu', (e) => {
        const found = items.find((u) => u.key === key);
        if (found) openNativeThreadContextMenu(found.thread, e, sidebarEl);
      });
    }
  }

  // --- Main Sync Pass ---
  function sync() {
    ensureStyles();
    pollGroupedSetting();

    const sidebarEl = document.querySelector('[data-app-sidebar]');
    const mounts = sidebarEl && ensureMounts(sidebarEl);
    if (!mounts) return syncHeaderActions(sidebarEl, null);

    const router = findRouter(sidebarEl);
    const activeThreadKey = getActiveThreadKeyFromLocation(router, sidebarEl);
    const data = extractSidebarData(sidebarEl);
    syncHeaderActions(sidebarEl, data);

    // Auto-focus chat composer whenever switching to a different thread
    if (!seenInitialActiveThread) {
      if (activeThreadKey) {
        seenInitialActiveThread = true;
        lastAutoFocusThreadKey = activeThreadKey;
      }
    } else if (activeThreadKey && activeThreadKey !== lastAutoFocusThreadKey) {
      scheduleAutoFocusComposer(activeThreadKey);
    }

    // When entering Project mode (Recent -> Project), collapse all project folders once by default
    if (prevIsGrouped === false && data.isGrouped === true) {
      pendingCollapseOnProjectEnter = true;
    }
    prevIsGrouped = data.isGrouped;
    if (pendingCollapseOnProjectEnter && data.isGrouped) {
      const folderBtnsNow = sidebarEl.querySelectorAll('button[data-sidebar-row^="folder:"]');
      if (folderBtnsNow.length > 0) {
        pendingCollapseOnProjectEnter = false;
        let collapsedAny = false;
        for (const fBtn of folderBtnsNow) {
          if (fBtn.getAttribute('aria-expanded') === 'true') {
            fBtn.click();
            if (document.activeElement === fBtn) fBtn.blur();
            collapsedAny = true;
          }
        }
        if (collapsedAny) scheduleSync();
      }
    }

    // Clear pinned unread item as soon as user clicks off that thread or leaves Unread tab
    if (!unreadFilterOpen || unreadSubMode !== 'unread' || (pinnedUnreadKey && activeThreadKey !== pinnedUnreadKey)) {
      pinnedUnreadKey = null;
    }

    // Clear local unread & dismiss popup immediately if user opened that thread
    if (activeThreadKey) {
      if (localUnreadMap.delete(activeThreadKey)) persistLocalUnread();
      const popIdx = donePopups.findIndex((p) => p.key === activeThreadKey);
      if (popIdx !== -1) {
        donePopups.splice(popIdx, 1);
        lastDoneKeysSig = '';
      }
    }

    const canTriggerPopups = seededStatuses && Date.now() - bootTime >= HYDRATION_GRACE_MS;
    const workingThreads = [];
    const unreadItems = [];
    const unrepliedItems = [];
    const unreadThreadKeys = new Set();

    for (const t of data.threads) {
      if (isSettledOrExcluded(t, data.sectionByThreadKey)) continue;
      const key = threadKey(t);
      const status = getThreadStatus(t);
      const prevStatus = prevStatusByKey.get(key);

      // Detect live working -> ready completion transition!
      if (
        canTriggerPopups &&
        prevStatus &&
        isRunningStatus(prevStatus) &&
        status === 'ready' &&
        key !== activeThreadKey
      ) {
        const runStatus = t.latestRun && t.latestRun.status;
        if (runStatus !== 'interrupted' && runStatus !== 'cancelled') {
          const pv = resolveProjectVisual(t, data);
          const envLabel = data.envLabelById.get(t.environmentId) || '';
          localUnreadMap.set(key, Date.now());
          persistLocalUnread();
          addDonePopup(t, pv, envLabel);
        }
      }

      prevStatusByKey.set(key, status);

      // Track currently working / needs-attention threads (across ALL active projects, even collapsed!)
      if (isActiveWorkingStatus(status)) {
        workingThreads.push({
          key,
          subCount: window.t3SidebarAgentCount?.(t) ?? t.runningSubagentCount ?? 0,
          thread: t,
          status,
          lastMsgMs: getLastMessageMs(t),
          workSortMs: getWorkingSortMs(t),
          projInfo: resolveProjectVisual(t, data),
          envLabel: data.envLabelById.get(t.environmentId) || ''
        });
      }

      // Track unread active threads (native + live transition)
      if (isThreadUnread(t, data.visitedMap, activeThreadKey, data.sectionByThreadKey)) {
        unreadThreadKeys.add(key);
        unreadItems.push({
          key,
          thread: t,
          lastMsgMs: getLastMessageMs(t),
          projInfo: resolveProjectVisual(t, data),
          envLabel: data.envLabelById.get(t.environmentId) || ''
        });
      }

      // Track unreplied active threads (agent completed a reply and user hasn't replied back yet)
      if (isThreadUnreplied(t, status, data.sectionByThreadKey)) {
        unrepliedItems.push({
          key,
          thread: t,
          lastMsgMs: getLastMessageMs(t),
          projInfo: resolveProjectVisual(t, data),
          envLabel: data.envLabelById.get(t.environmentId) || ''
        });
      }
    }

    if (data.threads.length > 0 && !seededStatuses) {
      seededStatuses = true;
    }

    // Working threads that need the user come first.
    // Then sort Working by last human-authored message (zero subagent/background wake churn),
    // and Unread & Unreplied by last message/reply descending.
    workingThreads.sort((a, b) => (needsUserStatus(b.status) - needsUserStatus(a.status)) || (b.workSortMs - a.workSortMs) || a.key.localeCompare(b.key));
    unrepliedItems.sort((a, b) => (b.lastMsgMs - a.lastMsgMs) || a.key.localeCompare(b.key));
    const trueUnreadCount = unreadItems.length;
    const unrepliedCount = unrepliedItems.length;
    const displayUnreadItems = [...unreadItems];
    if (unreadFilterOpen && unreadSubMode === 'unread' && pinnedUnreadKey && !unreadThreadKeys.has(pinnedUnreadKey)) {
      const pt = data.threadsByKey.get(pinnedUnreadKey);
      if (pt && !isSettledOrExcluded(pt, data.sectionByThreadKey)) {
        displayUnreadItems.push({
          key: pinnedUnreadKey,
          thread: pt,
          lastMsgMs: getLastMessageMs(pt),
          projInfo: resolveProjectVisual(pt, data),
          envLabel: data.envLabelById.get(pt.environmentId) || '',
          isPinnedOpen: true
        });
      }
    }
    displayUnreadItems.sort((a, b) => (b.lastMsgMs - a.lastMsgMs) || a.key.localeCompare(b.key));

    const searchInput = sidebarEl.querySelector('input[type="search"], input[placeholder*="Search" i]');
    const isSearching = !!(searchInput && String(searchInput.value || '').trim().length > 0);
    const isUnreadFilterActive = unreadFilterOpen;

    // Update top pill button states
    if (mounts.pill) {
      const unrBtn = mounts.pill.querySelector('[data-kind="unread"]');
      const udot = unrBtn ? unrBtn.querySelector('.t3-sg-udot') : null;
      const ucnt = unrBtn ? unrBtn.querySelector('[data-t3-sg-unread-count="1"]') : null;
      const grpBtn = mounts.pill.querySelector('[data-kind="group"]');
      const wrkBtn = mounts.pill.querySelector('[data-kind="working"]');
      const dot = wrkBtn ? wrkBtn.querySelector('.t3-sg-dot') : null;
      const cnt = wrkBtn ? wrkBtn.querySelector('[data-t3-sg-work-count="1"]') : null;

      if (unrBtn) {
        setAttrIfDiff(unrBtn, 'data-active', isUnreadFilterActive ? '1' : '0');
        setAttrIfDiff(unrBtn, 'data-submode', unreadSubMode);
        setAttrIfDiff(unrBtn, 'data-has-unread', trueUnreadCount > 0 ? '1' : '0');
        unrBtn.title = isUnreadFilterActive
          ? unreadSubMode === 'unread'
            ? `Unread (${trueUnreadCount}) — click to switch to Unreplied (${unrepliedCount})`
            : `Unreplied (${unrepliedCount}) — click to switch to Unread (${trueUnreadCount})`
          : unreadSubMode === 'unreplied'
          ? `Show Unreplied (${unrepliedCount}) — click again to switch to Unread`
          : `Show Unread (${trueUnreadCount}) — click again to switch to Unreplied`;
      }
      if (udot) udot.classList.toggle('live', trueUnreadCount > 0);
      const pillUnreadNum = String(unreadSubMode === 'unreplied' ? unrepliedCount : trueUnreadCount);
      if (ucnt && ucnt.textContent !== pillUnreadNum) {
        ucnt.textContent = pillUnreadNum;
      }

      if (grpBtn) {
        setAttrIfDiff(grpBtn, 'data-grouped', data.isGrouped ? '1' : '0');
        setAttrIfDiff(grpBtn, 'data-active', !isUnreadFilterActive && data.isGrouped ? '1' : '0');
        grpBtn.title = isUnreadFilterActive
          ? data.isGrouped
            ? 'Back to Projects'
            : 'Back to Recent'
          : data.isGrouped
          ? 'Project mode — click for Recent'
          : 'Recent mode — click for Projects';
      }
      if (wrkBtn) {
        setAttrIfDiff(wrkBtn, 'data-active', !isUnreadFilterActive && workingOpen ? '1' : '0');
        setAttrIfDiff(wrkBtn, 'data-has-work', workingThreads.length > 0 ? '1' : '0');
        wrkBtn.title = !isUnreadFilterActive && workingOpen
          ? `Hide Working threads (${workingThreads.length})`
          : `Show Working threads (${workingThreads.length})`;
      }
      if (dot) dot.classList.toggle('live', workingThreads.length > 0);
      if (cnt && cnt.textContent !== String(workingThreads.length)) {
        cnt.textContent = String(workingThreads.length);
      }

      // Position & glide the sliding highlight thumb across Group / Unread(Unreplied) / Working
      const thumb = mounts.pill.querySelector('[data-t3-sg-pill-thumb="1"]');
      const div1 = mounts.pill.querySelector('[data-div="1"]');
      const div2 = mounts.pill.querySelector('[data-div="2"]');
      const thumbKind = isUnreadFilterActive
        ? 'unread'
        : workingOpen
        ? 'working'
        : data.isGrouped
        ? 'group'
        : null;
      const thumbTone = isUnreadFilterActive && unreadSubMode === 'unreplied' ? 'unreplied' : thumbKind;
      const targetBtn =
        thumbKind === 'unread' ? unrBtn : thumbKind === 'working' ? wrkBtn : thumbKind === 'group' ? grpBtn : null;

      if (grpBtn) setAttrIfDiff(grpBtn, 'data-thumb-here', thumbKind === 'group' ? '1' : null);
      if (unrBtn) setAttrIfDiff(unrBtn, 'data-thumb-here', thumbKind === 'unread' ? '1' : null);
      if (wrkBtn) setAttrIfDiff(wrkBtn, 'data-thumb-here', thumbKind === 'working' ? '1' : null);
      if (div1) setAttrIfDiff(div1, 'data-muted', thumbKind === 'group' || thumbKind === 'unread' ? '1' : null);
      if (div2) setAttrIfDiff(div2, 'data-muted', thumbKind === 'unread' || thumbKind === 'working' ? '1' : null);

      if (thumb) {
        if (targetBtn && targetBtn.offsetWidth > 0) {
          const left = targetBtn.offsetLeft;
          const width = targetBtn.offsetWidth;
          const wasHidden = !lastPillThumb.visible;
          if (
            wasHidden ||
            lastPillThumb.kind !== thumbTone ||
            lastPillThumb.left !== left ||
            lastPillThumb.width !== width
          ) {
            if (wasHidden) {
              thumb.setAttribute('data-no-slide', '1');
              thumb.style.setProperty('--t3sg-tx', `${left}px`);
              thumb.style.setProperty('--t3sg-tw', `${width}px`);
              thumb.setAttribute('data-tone', thumbTone);
              void thumb.offsetWidth;
              thumb.removeAttribute('data-no-slide');
              thumb.setAttribute('data-visible', '1');
            } else {
              thumb.style.setProperty('--t3sg-tx', `${left}px`);
              thumb.style.setProperty('--t3sg-tw', `${width}px`);
              thumb.setAttribute('data-tone', thumbTone);
              thumb.setAttribute('data-visible', '1');
            }
            lastPillThumb = { visible: true, kind: thumbTone, left, width };
          }
        } else if (lastPillThumb.visible) {
          thumb.setAttribute('data-visible', '0');
          lastPillThumb = { visible: false, kind: null, left: -1, width: -1 };
        }
      }
    }

    // Render Unread / Unreplied Filter View first so data-t3-sg-unread-only clears before Working expands!
    renderUnreadView(
      mounts.unreadHost,
      displayUnreadItems,
      unrepliedItems,
      trueUnreadCount,
      unreadThreadKeys,
      activeThreadKey,
      sidebarEl,
      isSearching
    );
    renderTray(mounts.tray, mounts.workHost, workingThreads, data, activeThreadKey, sidebarEl);
    if (peekOpenKey && !findLivePeekCard(peekOpenKey)) {
      hideReplyPeek(false);
    }

    // Stamp unread indicator + machine tags on individual visible thread rows
    const rowEls = sidebarEl.querySelectorAll('[data-sidebar-row]');
    for (const row of rowEls) {
      if (row.hasAttribute('aria-expanded')) continue;
      if ((row.getAttribute('data-sidebar-row') || '').endsWith(':more')) continue;
      let rowThreadKey = null;
      let rowEnvLabel = '';
      for (const cur of committedAncestors(row, 20)) {
        const p = cur.memoizedProps;
        if (p && looksLikeThread(p.thread)) {
          rowThreadKey = threadKey(p.thread);
          if (typeof p.environmentLabel === 'string' && p.environmentLabel) {
            rowEnvLabel = p.environmentLabel;
          } else {
            rowEnvLabel = data.envLabelById.get(p.thread.environmentId) || '';
          }
          break;
        }
      }
      const isUnread = !!(rowThreadKey && unreadThreadKeys.has(rowThreadKey));
      setAttrIfDiff(row, 'data-t3-sg-thread-unread', isUnread ? '1' : null);
      if (rowThreadKey) {
        styleNativeRowEnv(row, rowEnvLabel);
      }
    }

    // Stamp unread indicator + unread count on native T3 Project Group folder headers!
    const countedUnreadByFolder = new Map();
    const folderBtns = sidebarEl.querySelectorAll('button[data-sidebar-row^="folder:"]');
    for (const btn of folderBtns) {
      const folderRowId = btn.getAttribute('data-sidebar-row') || '';
      const folderProjKey = folderRowId.startsWith('folder:') ? folderRowId.slice(7) : '';
      const group = data.projectGroupByKey.get(folderProjKey) || null;

      // Build set of `${envId}:${projectId}` belonging to this folder group
      const memberKeys = new Set();
      if (group && Array.isArray(group.memberProjects)) {
        for (const mp of group.memberProjects) {
          if (mp && mp.environmentId && mp.id) {
            memberKeys.add(`${mp.environmentId}:${mp.id}`);
          }
        }
      }
      if (memberKeys.size === 0 && folderProjKey) {
        memberKeys.add(folderProjKey);
      }

      // Count ONLY unread active threads actually belonging to this folder (never settled/snoozed/subagent threads!)
      const countedKeys = new Set();
      const folderThreadMap = data.folderThreadsByProjKey.get(folderProjKey);
      if (folderThreadMap && folderThreadMap.size > 0) {
        for (const [k, t] of folderThreadMap.entries()) {
          if (isSettledOrExcluded(t, data.sectionByThreadKey)) continue;
          if (unreadThreadKeys.has(k)) countedKeys.add(k);
        }
      } else {
        for (const t of data.threads) {
          if (isSettledOrExcluded(t, data.sectionByThreadKey)) continue;
          const tProjKey = `${t.environmentId}:${t.projectId}`;
          if (!memberKeys.has(tProjKey)) continue;
          const tk = threadKey(t);
          if (unreadThreadKeys.has(tk)) countedKeys.add(tk);
        }
      }
      countedUnreadByFolder.set(folderProjKey, countedKeys);
      const unreadCount = countedKeys.size;

      if (unreadCount > 0) {
        setAttrIfDiff(btn, 'data-t3-sg-folder-unread', String(unreadCount));
        setAttrIfDiff(btn, 'data-t3-sg-folder-unread-multi', unreadCount > 1 ? '1' : null);
      } else {
        setAttrIfDiff(btn, 'data-t3-sg-folder-unread', null);
        setAttrIfDiff(btn, 'data-t3-sg-folder-unread-multi', null);
      }
    }

    // Hide working threads from Recent view (they live in the top Working button); keep them visible inside projects!
    const workingKeySet = new Set(workingThreads.map((w) => w.key));
    hideWorkingInRecentView(sidebarEl, data, workingKeySet, isSearching);

    // Sort active threads by last message sent (user OR agent) in BOTH Recent view and Project view,
    // and keep same-project Thread Groups nested cleanly inside their Project Folder!
    organizeAndSortSidebarList(sidebarEl, data, unreadThreadKeys, countedUnreadByFolder, isSearching);
  }

  function hideWorkingInRecentView(sidebarEl, data, workingKeySet, isSearching) {
    const contentEl = sidebarEl.querySelector('[data-sidebar="content"]');
    if (!contentEl) return;
    const shouldHide = !data.isGrouped && !isSearching && workingKeySet.size > 0;

    const lists = contentEl.querySelectorAll('ul[role="presentation"]');
    for (const ul of lists) {
      for (const li of Array.from(ul.children)) {
        if (!shouldHide) {
          setAttrIfDiff(li, 'data-t3-sg-recent-work-hidden', null);
          continue;
        }
        const tk = li.getAttribute('data-thread-item');
        if (tk) {
          setAttrIfDiff(li, 'data-t3-sg-recent-work-hidden', workingKeySet.has(tk) ? '1' : null);
          continue;
        }
        // If a thread-group header in Recent view has every member hidden as working, hide the empty header too
        let outline = null;
        for (const cur of committedAncestors(li, 18)) {
          const p = cur.memoizedProps;
          if (p && p.outline && p.outline.group && Array.isArray(p.outline.members)) {
            outline = p.outline;
            break;
          }
        }
        const allMembersWorking = !!(
          outline &&
          outline.members.length > 0 &&
          outline.members.every((m) => workingKeySet.has(threadKey(m)))
        );
        setAttrIfDiff(li, 'data-t3-sg-recent-work-hidden', allMembersWorking ? '1' : null);
      }
    }
  }

  function readGroupOutlineFromLi(li) {
    for (const cur of committedAncestors(li, 18)) {
      const p = cur.memoizedProps;
      if (p && p.outline && p.outline.group && Array.isArray(p.outline.members)) {
        return p.outline;
      }
    }
    return null;
  }

  function organizeAndSortSidebarList(sidebarEl, data, unreadThreadKeys, countedUnreadByFolder, isSearching) {
    const ul = sidebarEl.querySelector('[data-sidebar="content"] ul[role="presentation"]');
    if (!ul) return;
    const children = Array.from(ul.children);
    const clearLi = (li) => {
      if (li.style.order) li.style.order = '';
      if (li.style.getPropertyValue('--t3sg-grp-rgb')) li.style.removeProperty('--t3sg-grp-rgb');
      setAttrIfDiff(li, 'data-t3-sg-nested-group', null);
      setAttrIfDiff(li, 'data-t3-sg-nested-hidden', null);
      setAttrIfDiff(li, 'data-t3-sg-grp-pos', null);
    };

    if (isSearching) {
      for (const li of children) clearLi(li);
      return;
    }

    // Build lookup of `<li data-thread-item="envId:id">`
    const liByThreadKey = new Map();
    for (const li of children) {
      const tk = li.getAttribute('data-thread-item');
      if (tk) liByThreadKey.set(tk, li);
    }

    // --- RECENT VIEW: Sort all Active threads & active Thread Groups by last message sent (user OR agent) ---
    if (!data.isGrouped) {
      const orderMap = new Map();
      const groupedMemberLis = new Set();
      const activeUnits = []; // { ts, domIdx, lis: [li, ...] }
      let seenActiveStart = false;

      // Identify active <Sae> thread groups first so their members move together with their group header
      const activeOutlineByLi = new Map();
      children.forEach((li, domIdx) => {
        if (li.hasAttribute('data-thread-item')) return;
        const outline = readGroupOutlineFromLi(li);
        if (outline && outline.section === 'active' && outline.members.length > 0) {
          activeOutlineByLi.set(li, { outline, domIdx });
          for (const mem of outline.members) {
            const mLi = liByThreadKey.get(threadKey(mem));
            if (mLi) groupedMemberLis.add(mLi);
          }
        }
      });

      children.forEach((li, domIdx) => {
        setAttrIfDiff(li, 'data-t3-sg-nested-group', null);
        setAttrIfDiff(li, 'data-t3-sg-nested-hidden', null);
        setAttrIfDiff(li, 'data-t3-sg-grp-pos', null);
        if (li.style.getPropertyValue('--t3sg-grp-rgb')) li.style.removeProperty('--t3sg-grp-rgb');

        if (groupedMemberLis.has(li)) return;

        const grpEntry = activeOutlineByLi.get(li);
        if (grpEntry) {
          seenActiveStart = true;
          const sortedMembers = [...grpEntry.outline.members].sort(
            (a, b) => (getLastMessageMs(b) - getLastMessageMs(a)) || threadKey(a).localeCompare(threadKey(b))
          );
          let maxTs = 0;
          const unitLis = [li];
          for (const mem of sortedMembers) {
            const ts = getLastMessageMs(mem);
            if (ts > maxTs) maxTs = ts;
            const mLi = liByThreadKey.get(threadKey(mem));
            if (mLi) unitLis.push(mLi);
          }
          activeUnits.push({ ts: maxTs, domIdx, lis: unitLis });
          return;
        }

        const tk = li.getAttribute('data-thread-item');
        if (tk) {
          const t = data.threadsByKey.get(tk);
          let sec = data.sectionByThreadKey.get(tk);
          if (!sec) {
            const rowEl = li.querySelector('[data-sidebar-parent]');
            const navParent = rowEl ? (rowEl.getAttribute('data-sidebar-parent') || '') : '';
            if (t && t.pinnedAt != null) sec = 'pinned';
            else if (navParent === 'shelf:settled' || (t && (t.settledOverride === 'settled' || t.settled === true))) sec = 'settled';
            else if (navParent === 'shelf:snoozed' || (t && t.snoozedUntil && Date.parse(t.snoozedUntil) > Date.now())) sec = 'snoozed';
            else sec = 'active';
          }
          if (sec === 'pinned') {
            orderMap.set(li, domIdx);
            return;
          }
          if (sec === 'active' || sec === 'working') {
            seenActiveStart = true;
            activeUnits.push({ ts: getLastMessageMs(t), domIdx, lis: [li] });
            return;
          }
          // Snoozed / Settled stay cleanly below Active in exact native order
          orderMap.set(li, 200000 + domIdx);
          return;
        }

        // Non-thread structural rows (Pinned divider before Active -> Band 1; Snoozed/Settled shelf headers -> Band 3)
        orderMap.set(li, seenActiveStart ? 200000 + domIdx : domIdx);
      });

      // Keep a manually arranged thread in its native slot until new
      // activity supersedes that placement. Sort the remaining slots by time.
      const fixed = unit => unit.lis.some(li => {
        const row = data.threadsByKey.get(li.getAttribute('data-thread-item'));
        return row?.activeOrderKey != null && Date.parse(row.activeOrderAt) >= getLastMessageMs(row);
      });
      const ordered = activeUnits.filter(unit => !fixed(unit))
        .sort((a, b) => (b.ts - a.ts) || (a.domIdx - b.domIdx));
      let slot = 0;
      for (let i = 0; i < activeUnits.length; i++) {
        if (!fixed(activeUnits[i])) activeUnits[i] = ordered[slot++];
      }
      let nextOrd = 1000;
      for (const unit of activeUnits) {
        for (const uLi of unit.lis) {
          orderMap.set(uLi, nextOrd++);
        }
      }

      for (const li of children) {
        const nextStr = String(orderMap.get(li) ?? 0);
        if (li.style.order !== nextStr) li.style.order = nextStr;
      }
      return;
    }

    // --- PROJECT VIEW: Keep same-project Thread Groups nested inside their Project Folder,
    //     and sort threads inside each open folder (and folders themselves when auto-sorted) by last message sent! ---
    const folderInfoByProjKey = new Map();
    const folderInfoByMemberKey = new Map();
    const foldersList = [];

    children.forEach((li, domIdx) => {
      if (li.getAttribute('data-testid') === 'sidebar-project-folder') {
        const btn = li.querySelector('button[data-sidebar-row^="folder:"]');
        if (!btn) return;
        const fKey = (btn.getAttribute('data-sidebar-row') || '').slice(7);
        const collapsed = btn.getAttribute('aria-expanded') === 'false';
        const group = data.projectGroupByKey.get(fKey) || null;
        let folderRgb = null;
        if (group && Array.isArray(group.memberProjects)) {
          for (const mp of group.memberProjects) {
            const c = readProjectColor(mp);
            if (c && c.rgb) { folderRgb = c.rgb; break; }
          }
        }
        const info = {
          fKey,
          btn,
          li,
          domIdx,
          collapsed,
          folderRgb,
          extraUnread: 0,
          units: [], // { ts, domIdx, lis: [...], bracketLis: [...] }
          moreLis: [],
          maxActiveTs: 0
        };
        const fThreads = data.folderThreadsByProjKey.get(fKey);
        if (fThreads) {
          for (const t of fThreads.values()) {
            if (isSettledOrExcluded(t, data.sectionByThreadKey)) continue;
            const ts = getLastMessageMs(t);
            if (ts > info.maxActiveTs) info.maxActiveTs = ts;
          }
        }
        folderInfoByProjKey.set(fKey, info);
        foldersList.push(info);
        if (group && Array.isArray(group.memberProjects)) {
          for (const mp of group.memberProjects) {
            if (mp && mp.environmentId && mp.id) {
              folderInfoByMemberKey.set(`${mp.environmentId}:${mp.id}`, info);
            }
          }
        }
        if (fKey) folderInfoByMemberKey.set(fKey, info);
      }
    });

    if (foldersList.length === 0) {
      for (const li of children) clearLi(li);
      return;
    }

    const handledLis = new Set();
    const nestedGroupLis = new Set();
    const topicStyledLis = new Set();

    // Pass A: Standalone <Sae> thread groups whose members ALL belong to one project folder
    children.forEach((li, domIdx) => {
      if (li.getAttribute('data-testid') === 'sidebar-project-folder' || li.hasAttribute('data-thread-item')) return;
      const outline = readGroupOutlineFromLi(li);
      if (!outline || outline.section === 'settled' || outline.section === 'snoozed' || outline.section === 'pinned' || outline.members.length === 0) return;

      let targetFolder = null;
      let allSameFolder = true;
      for (const mem of outline.members) {
        const mInfo = folderInfoByMemberKey.get(`${mem.environmentId}:${mem.projectId}`);
        if (!mInfo) { allSameFolder = false; break; }
        if (!targetFolder) targetFolder = mInfo;
        else if (targetFolder !== mInfo) { allSameFolder = false; break; }
      }
      if (!allSameFolder || !targetFolder) return;

      const sortedMembers = [...outline.members].sort(
        (a, b) => (getLastMessageMs(b) - getLastMessageMs(a)) || threadKey(a).localeCompare(threadKey(b))
      );
      let maxTs = 0;
      const memberLis = [];
      for (const mem of sortedMembers) {
        const mk = threadKey(mem);
        const ts = getLastMessageMs(mem);
        if (ts > maxTs) maxTs = ts;
        const already = countedUnreadByFolder && countedUnreadByFolder.get(targetFolder.fKey);
        if (unreadThreadKeys.has(mk) && (!already || !already.has(mk))) {
          if (already) already.add(mk);
          targetFolder.extraUnread++;
        }
        const mLi = liByThreadKey.get(mk);
        if (mLi) memberLis.push(mLi);
      }

      const hideHeaderForBracket = memberLis.length >= 2;
      const unitLis = [li, ...memberLis];
      handledLis.add(li);
      nestedGroupLis.add(li);
      setAttrIfDiff(li, 'data-t3-sg-nested-group', hideHeaderForBracket ? null : '1');
      setAttrIfDiff(li, 'data-t3-sg-nested-hidden', targetFolder.collapsed || hideHeaderForBracket ? '1' : null);

      for (const mLi of memberLis) {
        handledLis.add(mLi);
        nestedGroupLis.add(mLi);
        setAttrIfDiff(mLi, 'data-t3-sg-nested-group', hideHeaderForBracket ? null : '1');
        setAttrIfDiff(mLi, 'data-t3-sg-nested-hidden', targetFolder.collapsed ? '1' : null);
      }
      if (maxTs > targetFolder.maxActiveTs) targetFolder.maxActiveTs = maxTs;
      targetFolder.units.push({
        ts: maxTs,
        domIdx,
        lis: unitLis,
        bracketLis: hideHeaderForBracket && !targetFolder.collapsed ? memberLis : null
      });
    });

    // Pass B: Direct child threads & "Show more" rows inside each open Project Folder (clustering shared thread.group)
    const topicClustersByFolder = new Map();
    children.forEach((li, domIdx) => {
      if (handledLis.has(li) || li.getAttribute('data-testid') === 'sidebar-project-folder') return;
      const moreRow = li.querySelector('[data-sidebar-row$=":more"]');
      if (moreRow) {
        const attr = moreRow.getAttribute('data-sidebar-row') || '';
        const fKey = attr.startsWith('folder:') ? attr.slice(7, -5) : '';
        const fInfo = folderInfoByProjKey.get(fKey);
        if (fInfo) {
          fInfo.moreLis.push(li);
          handledLis.add(li);
          return;
        }
      }
      const tk = li.getAttribute('data-thread-item');
      if (!tk) return;
      const row = li.querySelector('[data-sidebar-parent^="folder:"]');
      if (!row) return;
      const fKey = (row.getAttribute('data-sidebar-parent') || '').slice(7);
      const fInfo = folderInfoByProjKey.get(fKey);
      if (!fInfo) return;

      handledLis.add(li);
      const t = data.threadsByKey.get(tk);
      const ts = getLastMessageMs(t);
      if (ts > fInfo.maxActiveTs) fInfo.maxActiveTs = ts;

      if (t && t.group && t.group.id) {
        let fMap = topicClustersByFolder.get(fKey);
        if (!fMap) {
          fMap = new Map();
          topicClustersByFolder.set(fKey, fMap);
        }
        let cluster = fMap.get(t.group.id);
        if (!cluster) {
          cluster = { name: String(t.group.name || 'Grouped threads').trim(), items: [] };
          fMap.set(t.group.id, cluster);
        }
        cluster.items.push({ li, ts, domIdx, key: tk });
      } else {
        fInfo.units.push({ ts, domIdx, lis: [li], bracketLis: null });
      }
    });

    for (const [fKey, fMap] of topicClustersByFolder.entries()) {
      const fInfo = folderInfoByProjKey.get(fKey);
      if (!fInfo) continue;
      for (const cluster of fMap.values()) {
        cluster.items.sort((a, b) => (b.ts - a.ts) || (a.domIdx - b.domIdx));
        const maxTs = cluster.items[0] ? cluster.items[0].ts : 0;
        const firstDom = cluster.items[0] ? cluster.items[0].domIdx : 0;
        const cLis = cluster.items.map((x) => x.li);
        fInfo.units.push({
          ts: maxTs,
          domIdx: firstDom,
          lis: cLis,
          bracketLis: cLis.length >= 2 ? cLis : null
        });
      }
    }

    // Order folders (by latest active message when auto-sorted, otherwise keep native order)
    const autoSortFolders = cachedProjectSortOrder !== 'manual' && cachedProjectSortOrder !== 'name';
    const orderedFolders = [...foldersList];
    if (autoSortFolders) {
      orderedFolders.sort((a, b) => (b.maxActiveTs - a.maxActiveTs) || (a.domIdx - b.domIdx));
    }

    const orderMap = new Map();
    const firstFolderDomIdx = foldersList[0].domIdx;

    // Assign folder + nested items orders in Band 2 (1000..199999)
    orderedFolders.forEach((fInfo, fIdx) => {
      const baseOrd = 1000 + fIdx * 1000;
      orderMap.set(fInfo.li, baseOrd);
      fInfo.units.sort((a, b) => (b.ts - a.ts) || (a.domIdx - b.domIdx));
      let slot = 1;
      for (const unit of fInfo.units) {
        unit.lis.forEach((uLi) => {
          orderMap.set(uLi, baseOrd + slot++);
        });
        if (unit.bracketLis && unit.bracketLis.length >= 2) {
          const lastIdx = unit.bracketLis.length - 1;
          unit.bracketLis.forEach((bLi, bIdx) => {
            topicStyledLis.add(bLi);
            const pos = bIdx === 0 ? 'first' : bIdx === lastIdx ? 'last' : 'mid';
            setAttrIfDiff(bLi, 'data-t3-sg-grp-pos', pos);
            if (fInfo.folderRgb) {
              if (bLi.style.getPropertyValue('--t3sg-grp-rgb') !== fInfo.folderRgb) {
                bLi.style.setProperty('--t3sg-grp-rgb', fInfo.folderRgb);
              }
            } else if (bLi.style.getPropertyValue('--t3sg-grp-rgb')) {
              bLi.style.removeProperty('--t3sg-grp-rgb');
            }
          });
        }
      }
      fInfo.moreLis.forEach((mLi, mIdx) => {
        orderMap.set(mLi, baseOrd + 980 + mIdx);
      });
    });

    // Assign remaining rows (Pinned before folders -> Band 1; cross-project groups & Snoozed/Settled -> Band 3)
    children.forEach((li, domIdx) => {
      if (orderMap.has(li)) return;
      const tk = li.getAttribute('data-thread-item');
      const sec = tk ? data.sectionByThreadKey.get(tk) : null;
      if (sec === 'pinned' || domIdx < firstFolderDomIdx) {
        orderMap.set(li, domIdx);
      } else {
        orderMap.set(li, 200000 + domIdx);
      }
    });

    for (const li of children) {
      if (!nestedGroupLis.has(li)) {
        setAttrIfDiff(li, 'data-t3-sg-nested-group', null);
        setAttrIfDiff(li, 'data-t3-sg-nested-hidden', null);
      }
      if (!topicStyledLis.has(li)) {
        setAttrIfDiff(li, 'data-t3-sg-grp-pos', null);
        if (li.style.getPropertyValue('--t3sg-grp-rgb')) li.style.removeProperty('--t3sg-grp-rgb');
      }
      const nextOrd = String(orderMap.get(li) ?? 0);
      if (li.style.order !== nextOrd) li.style.order = nextOrd;
    }

    // Include any unread threads from nested same-project <Sae> groups in their folder's badge count
    for (const info of folderInfoByProjKey.values()) {
      if (info.extraUnread > 0) {
        const cur = Number(info.btn.getAttribute('data-t3-sg-folder-unread') || '0') || 0;
        const next = cur + info.extraUnread;
        setAttrIfDiff(info.btn, 'data-t3-sg-folder-unread', String(next));
        setAttrIfDiff(info.btn, 'data-t3-sg-folder-unread-multi', next > 1 ? '1' : null);
      }
    }
  }

  let rafPending = false;
  function scheduleSync() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      try {
        sync();
      } catch (err) {
        console.error('[t3-sidebar-power] sync error:', err);
      }
    });
  }

  function start() {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', start, { once: true });
      return;
    }
    const observer = new MutationObserver(() => scheduleSync());
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-current', 'aria-expanded', 'aria-busy']
    });
    document.addEventListener('animationstart', (e) => {
      if (e.animationName === 't3-ring') syncRings(e.target);
    });
    window.addEventListener('popstate', scheduleSync);
    window.addEventListener('hashchange', scheduleSync);
    document.addEventListener('pointerdown', (e) => {
      hideReplyPeek(true);
      const target = e.target;
      if (target instanceof Element && !target.closest('[data-app-sidebar]')) {
        composerFocusGen++;
      }
    }, true);
    document.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      if (peekOpenKey) {
        const moved = Math.hypot(e.clientX - peekOpenX, e.clientY - peekOpenY);
        const target = e.target;
        const onCard =
          target instanceof Element
            ? target.closest(
                '[data-t3-sg-unread-drawer="1"] .t3-sg-card[data-t3-sg-unread-key], [data-t3-sg-work-drawer="1"] .t3-sg-card[data-t3-sg-work-key]'
              )
            : null;
        if (!onCard || getCardPeekKey(onCard) !== peekOpenKey || moved > 12) {
          hideReplyPeek(!!onCard && getCardPeekKey(onCard) === peekOpenKey);
        }
      }
    }, { capture: true, passive: true });
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch' || e.buttons !== 0) return;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      const target = e.target;
      const card =
        target instanceof Element
          ? target.closest(
              '[data-t3-sg-unread-drawer="1"] .t3-sg-card[data-t3-sg-unread-key], [data-t3-sg-work-drawer="1"] .t3-sg-card[data-t3-sg-work-key]'
            )
          : null;
      if (!card) return;
      const key = getCardPeekKey(card);
      if (!key || key === peekHoverKey) return;
      hideReplyPeek(false);
      if (!peekCardMeta.has(key)) return;
      peekHoverKey = key;
      peekDwellReadyKey = null;
      peekPrefetchTimer = window.setTimeout(() => {
        peekPrefetchTimer = null;
        if (peekHoverKey === key) fetchReplyForCard(key);
      }, PEEK_PREFETCH_DELAY_MS);
      peekTimer = window.setTimeout(() => {
        peekTimer = null;
        if (peekHoverKey !== key) return;
        peekDwellReadyKey = key;
        showReplyPeek(key);
      }, PEEK_HOVER_DELAY_MS);
    }, true);
    document.addEventListener('pointerout', (e) => {
      if (!peekHoverKey) return;
      const target = e.target;
      const fromCard =
        target instanceof Element
          ? target.closest(
              '[data-t3-sg-unread-drawer="1"] .t3-sg-card[data-t3-sg-unread-key], [data-t3-sg-work-drawer="1"] .t3-sg-card[data-t3-sg-work-key]'
            )
          : null;
      if (!fromCard) return;
      const related = e.relatedTarget instanceof Element ? e.relatedTarget : null;
      if (related && fromCard.contains(related)) return;
      hideReplyPeek(false);
    }, true);
    document.addEventListener('contextmenu', () => hideReplyPeek(true), true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hideReplyPeek(true);
    }, true);
    document.addEventListener('scroll', () => {
      if (peekOpenKey || peekTimer !== null) hideReplyPeek(false);
    }, true);
    window.addEventListener('blur', () => hideReplyPeek(false));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hideReplyPeek(false);
    });
    document.addEventListener('click', (e) => {
      const target = e.target;
      if (target instanceof Element && target.closest('[data-app-sidebar] [data-sidebar-row]')) {
        optimisticActiveKey = null;
        scheduleSync();
        setTimeout(scheduleSync, 80);
      }
    }, true);
    window.addEventListener('storage', (e) => {
      if (!e.key || e.key === CLIENT_SETTINGS_KEY) {
        cachedGroupedSetting = null;
        scheduleSync();
      }
    });
    // Live 1s elapsed timer tick on Working cards (in-place text update, zero DOM rebuilds)
    setInterval(tickWorkingTimers, 1000);
    // Light periodic check catches live React state transitions even when DOM nodes don't mutate (e.g., inside collapsed folders!)
    setInterval(scheduleSync, 1500);
    scheduleSync();
  }

  start();
})();
