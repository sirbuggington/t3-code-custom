// Live ChatGPT Voice Call add-on for T3 Code Desktop (Nightly).
// Connects to the locked-down loopback helper on 127.0.0.1:49677 via a
// committed srcdoc iframe (preserving Origin: t3code://app) and establishes
// direct WebRTC audio with OpenAI's realtime voice model.

const HELPER_BASE = "http://127.0.0.1:49677";
const START_TIMEOUT_MS = 40_000;
const ROUTE_WAIT_MS = 550;
const LEVEL_INTERVAL_MS = 50;
const SPEECH_HOLD_MS = 700;
const SPEECH_THRESHOLD = 0.06;
const DISCONNECT_GRACE_MS = 8_000;
const PING_WATCHDOG_MS = 15_000;
const ZERO_PCM_TIMEOUT_MS = 4_000;
const MUTED_DEVICE_COOLDOWN_MS = 15_000;
const HANGUP_ROUTE_DRAIN_MS = 150;
const HISTORY_MESSAGES = 24;
const HISTORY_CHARS = 1_500;
const UPDATE_CHARS = 400;
const HISTORY_BYTES = 22_000;
const REPLY_CHARS = 6_000;
const MAX_INITIAL_ITEMS = 128;
const MAX_INITIAL_BYTES = 23_000;
const MAX_INITIAL_EST_TOKENS = 7_500;
const MAX_TOOL_RESULT_CHARS = 30_000;
const ACTIVE_RUN = new Set(["preparing", "queued", "starting", "running", "waiting"]);
const INTERRUPTIBLE_RUN = new Set(["preparing", "starting", "running", "waiting"]);
const ACTIVE_SUBAGENT = new Set(["pending", "preparing", "starting", "running", "working", "waiting", "in_progress"]);
const STOPPED_RUN = new Set(["interrupted", "cancelled"]);
const ACTIVITY_STEPS = 6;
const DOCK_EDGE = 12;
const DOCK_DEFAULT_TOP = 60;
const DOCK_DEFAULT_RIGHT = 20;

export const INITIAL_CALL_STATE = Object.freeze({
  phase: "connecting",
  muted: false,
  silenced: false,
  voice: null,
  caption: null,
  warning: null,
  micWarning: null,
  problem: null,
  detail: null,
  startedAt: null,
});

// ---------------------------------------------------------------------------
// Unicode-Safe Formatting, Context Shaping & Secret Redaction
// ---------------------------------------------------------------------------

export function toWellFormedStr(text) {
  const s = String(text ?? "");
  if (typeof s.toWellFormed === "function") return s.toWellFormed();
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += s[i] + s[i + 1];
        i += 1;
      } else {
        out += "\uFFFD";
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      out += "\uFFFD";
    } else {
      out += s[i];
    }
  }
  return out;
}

function sliceSafe(str, end) {
  const s = toWellFormedStr(str);
  if (end >= s.length) return s;
  if (end <= 0) return "";
  let cut = end;
  const prev = s.charCodeAt(cut - 1);
  if (prev >= 0xd800 && prev <= 0xdbff) cut -= 1;
  return s.slice(0, cut);
}

function sliceTailSafe(str, count) {
  const s = toWellFormedStr(str);
  if (count >= s.length) return s;
  if (count <= 0) return "";
  let start = s.length - count;
  const first = s.charCodeAt(start);
  if (first >= 0xdc00 && first <= 0xdfff) start += 1;
  return s.slice(start);
}

const clip = (text, limit) => {
  const s = toWellFormedStr(text);
  return s.length > limit ? `${sliceSafe(s, limit)} [cut off]` : s;
};

function compactForVoice(text) {
  let s = toWellFormedStr(text);
  // Collapse huge fenced code / diff blocks so spoken summaries keep prose conclusions.
  s = s.replace(/```[^\n]*\n[\s\S]*?```/g, (block) => (block.length > 600 ? "[code block omitted]" : block));
  // Collapse oversized markdown tables (> 10 lines).
  s = s.replace(/(?:^\|[^\n]+\|\s*\n){11,}/gm, "[table omitted]\n");
  return s;
}

function clipHeadTail(text, limit) {
  const s = compactForVoice(text);
  if (s.length <= limit) return s;
  const marker = "\n…[cut off]…\n";
  const budget = Math.max(40, limit - marker.length);
  const headBudget = Math.floor(budget * 0.35);
  const tailBudget = budget - headBudget;
  return `${sliceSafe(s, headBudget)}${marker}${sliceTailSafe(s, tailBudget)}`;
}

const shorten = (text, limit = 160) => {
  const line = toWellFormedStr(text).replace(/\s+/g, " ").trim();
  return line.length > limit ? `${sliceSafe(line, limit)}…` : line;
};

export function formatElapsed(ms) {
  const total = Math.max(0, Math.floor((ms || 0) / 1000));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

const ENV_ASSIGN_RE = /^[A-Za-z_][A-Za-z0-9_]*=/;
const SHELL_TOKEN_RE = /(?:\\[\s\S]|[^\s"'\\]+|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*')+/g;

function safeCommandLabel(input) {
  const tokens = String(input || "").match(SHELL_TOKEN_RE) || [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (ENV_ASSIGN_RE.test(tok) || tok.includes("=")) {
      i += 1;
      continue;
    }
    if (tok === "env" || tok === "sudo" || tok === "nohup" || tok === "time") {
      i += 1;
      while (i < tokens.length && tokens[i].startsWith("-")) i += 1;
      continue;
    }
    break;
  }
  const raw = (tokens[i] || "").replace(/^["']|["']$/g, "");
  if (!raw || raw.includes("=") || raw.startsWith("-") || raw.includes("://")) return "command";
  const base = raw.split("/").pop() || raw;
  return /^[A-Za-z0-9._-]+$/.test(base) ? base.slice(0, 40) : "command";
}

const NON_SECRET_PROSE_VALUES = new Set([
  "none",
  "null",
  "nil",
  "true",
  "false",
  "empty",
  "missing",
  "unset",
  "redacted",
  "[redacted]",
  "changed",
  "updated",
  "expired",
  "invalid",
  "valid",
  "required",
  "optional",
  "needed",
  "found",
  "ok",
  "yes",
  "no",
  "await",
  "return",
  "undefined",
  "string",
  "number",
  "boolean",
  "object",
  "function",
  "functionality",
  "features",
  "feature",
  "support",
  "setup",
  "config",
  "usage",
  "info",
  "details",
  "check",
  "checks",
  "test",
  "tests",
  "mode",
  "plan",
  "it",
  "this",
  "that",
  "they",
  "we",
  "is",
  "was",
  "now",
  "will",
  "can",
  "should",
  "does",
  "has",
]);

const SECRET_KEY_SUFFIX_RE =
  /(?:^|[-_])(?:authorization|proxy-authorization|x-api-key|x-auth-token|x-access-token|x-secret-key|api[-_]?key|access[-_]?key(?:[-_]?id)?|secret[-_]?access[-_]?key|secret[-_]?key|private[-_]?key|signing[-_]?key|encryption[-_]?key|master[-_]?key|client[-_]?secret|webhook[-_]?secret|jwt[-_]?secret|access[-_]?token|refresh[-_]?token|auth[-_]?token|session[-_]?token|id[-_]?token|oauth[-_]?token|bearer[-_]?token|csrf[-_]?token|api[-_]?token|pass(?:word|wd|phrase)|pwd|secret|token|credential)$/i;

const SECRET_KEY_CAMEL_RE =
  /(?:[a-z0-9])(?:ApiKey|AccessKey(?:Id)?|SecretAccessKey|SecretKey|PrivateKey|SigningKey|EncryptionKey|MasterKey|ClientSecret|WebhookSecret|JwtSecret|AccessToken|RefreshToken|AuthToken|SessionToken|IdToken|OauthToken|BearerToken|CsrfToken|ApiToken|Password|Passwd|Passphrase|Pwd|Secret|Token|Credential)$/;

function isSecretKeyName(key) {
  if (!key || key.length > 64) return false;
  return SECRET_KEY_SUFFIX_RE.test(key) || SECRET_KEY_CAMEL_RE.test(key);
}

// Single linear key scan (zero nested quantifiers -> O(n) even on 12 KB base64/data URIs).
const SECRET_KV_RE =
  /(?<![A-Za-z0-9_])(\*\*|`|\\"|["'])?([A-Za-z][A-Za-z0-9_-]{1,63})\1?(?:\*\*)?(\s*[:=])(?:\*\*)?\s*(?:(?:bearer|basic|token|digest|apikey|aws4-[\w-]+)\s+)?(\\"(?:\\.|[^"\\])*\\"|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`[^`\r\n]+`|(?:\\[\s\S]|[^\s"'\\])+)/gi;

const COOKIE_HEADER_RE =
  /(?<![A-Za-z0-9_-])(\*\*|`|\\"|["'])?(?:set-cookie|cookie)\1?(?:\*\*)?\s*[:=](?:\*\*)?\s*(?:\\"(?:\\.|[^"\\])*\\"|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[^\r\n]+)/gi;

const CLI_SECRET_FLAG_RE =
  /(^|[\s(])(-u|--user|--password|--passwd|--token|--api-key|--apikey|--secret)(?:=|\s+)((?:"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(?:\\[\s\S]|[^\s"'\\])+))/gi;

export function redactSecrets(text) {
  if (typeof text !== "string" || !text) return "";
  return toWellFormedStr(text)
    // PEM private key blocks
    .replace(
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
      "[redacted private key]",
    )
    // Credentialed URLs (postgres://user:pass@host, redis://:pass@host)
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^/\s@]*:[^/\s@]+@/gi, "$1[redacted]@")
    // Token-only HTTP(S) URL auth (https://ghp_xxx@github.com)
    .replace(/\b(https?:\/\/)[^/\s:@]{6,}@/gi, "$1[redacted]@")
    // Webhook URLs (Slack, Discord)
    .replace(/https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+/gi, "[redacted webhook]")
    .replace(
      /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/[A-Za-z0-9/_-]+/gi,
      "[redacted webhook]",
    )
    // CLI credential flags (curl -u user:pass, --password, --token, --api-key; preserves `git push -u origin`)
    .replace(CLI_SECRET_FLAG_RE, (full, pre, flag, val) => {
      if ((flag === "-u" || flag === "--user") && !val.includes(":")) return full;
      return `${pre}${flag} [redacted]`;
    })
    // Full Cookie / Set-Cookie headers (spanning semicolon-separated name=value pairs; preserves prose)
    .replace(COOKIE_HEADER_RE, (full) => {
      const m = full.match(/[:=](?:\*\*)?\s*(.+)$/);
      const raw = (m?.[1] || "").trim();
      const unquoted = !/^["'`]|^\\"/.test(raw);
      const val = raw.replace(/^\\"|\\"$/g, "").replace(/^["'`]|["'`]$/g, "").trim();
      if (!val || NON_SECRET_PROSE_VALUES.has(val.toLowerCase())) return full;
      if (unquoted && !val.includes("=")) return full;
      return "[redacted]";
    })
    // Secret-named key/value pairs (headers, env assignments, JSON, escaped JSON, YAML, markdown, backticks)
    .replace(SECRET_KV_RE, (full, _q, fullKey, sepWithSpace, rawVal) => {
      if (!isSecretKeyName(fullKey)) return full;
      const sep = sepWithSpace.trim();
      const unquoted = !/^["'`]|^\\"/.test(rawVal);
      // Keep comma/bracket-containing passwords intact on `=` shell assignments while cleanly preserving
      // trailing delimiters (`}`, `]`, `)`, `,`, `;`) on `:` object/JSON literals.
      let valPart = rawVal;
      let suffix = "";
      if (unquoted) {
        if (sep === ":") {
          const delimIdx = valPart.search(/(?:,|;)(?=\s|["'{}]|[\w-]+\s*[:=])|[}\])]+$/);
          if (delimIdx >= 0) {
            suffix = valPart.slice(delimIdx);
            valPart = valPart.slice(0, delimIdx);
          }
        }
        const trail = valPart.match(/[,;]+$/);
        if (trail) {
          suffix = trail[0] + suffix;
          valPart = valPart.slice(0, -trail[0].length);
        }
      }
      const stripped = valPart
        .replace(/^\\"|\\"$/g, "")
        .replace(/^["'`]|["'`]$/g, "")
        .trim();
      if (!stripped || stripped === "[redacted]") return full;
      // Preserve benign prose, JSX expressions (`token={token}`), or JS keywords (`const token = await`).
      if (unquoted && NON_SECRET_PROSE_VALUES.has(stripped.toLowerCase())) {
        return full;
      }
      if (unquoted && /^\{[A-Za-z0-9_$.()]*\}?$/.test(stripped)) {
        return full;
      }
      // Preserve strictly spaced lowercase/camelCase JS assignments to alphabetic member accesses (`apiKey = config.apiKey`),
      // NEVER exempting env assignments (`DB_PASSWORD=a.b`) or headers (`X-API-Key: a.b`).
      if (
        unquoted &&
        sep === "=" &&
        /^\s+=/.test(sepWithSpace) &&
        /[a-z]/.test(fullKey) &&
        (/^[a-z_$][a-zA-Z_$]{0,20}(?:\.[a-z_$][a-zA-Z_$]{0,20})+$/.test(stripped) ||
          /^[a-z_$][a-zA-Z_$]{0,20}\([^)\r\n]*\)?$/.test(stripped))
      ) {
        return full;
      }
      // Preserve JS equality comparisons (`token == null`, `password === other`) without exempting `!` passwords
      if (sep === "=" && /^=/.test(valPart)) {
        return full;
      }
      return `[redacted]${suffix}`;
    })
    // Standalone Bearer / Basic auth tokens (avoiding normal English prose like "basic functionality")
    .replace(/\bBearer\s+([A-Za-z0-9._~+/=-]{8,})/gi, (full, tok) =>
      NON_SECRET_PROSE_VALUES.has(tok.toLowerCase()) ? full : "Bearer [redacted]",
    )
    .replace(/\bBasic\s+([A-Za-z0-9+/=-]{8,})/g, (full, tok) => {
      // Base64 credentials contain digits, uppercase+lowercase mix, +, /, or trailing =.
      if (!(/[0-9+/=]/.test(tok) || (/[A-Z]/.test(tok) && /[a-z]/.test(tok)))) return full;
      return "Basic [redacted]";
    })
    // JWT tokens
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[redacted]")
    // Well-known provider/API secret token prefixes
    .replace(
      /\b(?:sk-[A-Za-z0-9_-]{8,}|(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9_-]{8,}|whsec_[A-Za-z0-9_-]{8,}|gsk_[A-Za-z0-9_-]{12,}|npm_[A-Za-z0-9_-]{12,}|glpat-[A-Za-z0-9_-]{12,}|hf_[A-Za-z0-9]{12,}|gh[pousr]_[A-Za-z0-9_]{8,}|github_pat_[A-Za-z0-9_]{12,}|xox[baprs]-[A-Za-z0-9-]{8,}|xapp-[A-Za-z0-9-]{10,}|ya29\.[A-Za-z0-9._-]{12,}|GOCSPX-[A-Za-z0-9_-]{10,}|AIza[A-Za-z0-9_-]{12,}|(?:AKIA|ASIA)[0-9A-Z]{16})\b/g,
      "[redacted]",
    );
}

// ---------------------------------------------------------------------------
// Thread State Inspection, Activity Summaries & Context Serialization
// ---------------------------------------------------------------------------

const isHeldQueuedRun = (r) => r?.status === "queued" && r?.queueHeld === true;
const isUnstartedCancelledRun = (r) => r?.status === "cancelled" && r?.startedAt == null;

function findLastExecutedRun(projection) {
  if (!projection || !Array.isArray(projection.runs)) return null;
  let best = null;
  let bestOrder = -1;
  for (let i = 0; i < projection.runs.length; i++) {
    const r = projection.runs[i];
    if (!r || isHeldQueuedRun(r) || r.status === "queued" || isUnstartedCancelledRun(r)) continue;
    const ord = typeof r.ordinal === "number" ? r.ordinal : i;
    if (best === null || ord >= bestOrder) {
      best = r;
      bestOrder = ord;
    }
  }
  return best;
}

export function findActiveRunId(projection) {
  if (!projection || !Array.isArray(projection.runs)) return null;
  const run = projection.runs.findLast((entry) => INTERRUPTIBLE_RUN.has(entry?.status));
  return run?.id ?? null;
}

function findActivityRunId(projection) {
  const active = findActiveRunId(projection);
  if (active !== null) return active;
  return findLastExecutedRun(projection)?.id ?? projection?.runs?.at(-1)?.id;
}

function countActiveSubagents(projection) {
  if (!projection || !Array.isArray(projection.subagents)) return [];
  return projection.subagents.filter((a) => a && ACTIVE_SUBAGENT.has(a.status));
}

function isAwaitedBackgroundTask(task) {
  if (!task || typeof task !== "object") return false;
  if (task.awaited === true) return true;
  return task.kind === "subagent" || task.kind === "background_task";
}

function activeProviderThreadsFor(projection) {
  if (!projection || !Array.isArray(projection.providerThreads)) return [];
  const activeId = projection.thread?.activeProviderThreadId ?? null;
  const threads = projection.providerThreads.filter(Boolean);
  if (activeId !== null) return threads.filter((pt) => pt.id === activeId);
  if (threads.some((pt) => pt.status === "active")) return threads.filter((pt) => pt.status === "active");
  return threads;
}

function countPendingBackgroundTasks(projection) {
  let total = 0;
  for (const pt of activeProviderThreadsFor(projection)) {
    if (Array.isArray(pt.pendingBackgroundTasks)) {
      total += pt.pendingBackgroundTasks.filter(isAwaitedBackgroundTask).length;
    } else if (typeof pt.pendingBackgroundTasks === "number" && pt.pendingBackgroundTasks > 0) {
      total += pt.pendingBackgroundTasks;
    }
  }
  return total;
}

function countAnyPendingBackgroundTasks(projection) {
  let total = 0;
  for (const pt of activeProviderThreadsFor(projection)) {
    if (Array.isArray(pt.pendingBackgroundTasks)) {
      total += pt.pendingBackgroundTasks.length;
    } else if (typeof pt.pendingBackgroundTasks === "number" && pt.pendingBackgroundTasks > 0) {
      total += pt.pendingBackgroundTasks;
    }
  }
  return total;
}

function isBlockingLiveRequest(req) {
  if (!req || typeof req !== "object") return false;
  if (req.responseMode === "message") return false;
  const cap = req.responseCapability;
  // Nightly's pendingRequestsAtom emits string capabilities ("live" | "message" | "not_resumable"),
  // while raw projection.runtimeRequests stores { type: "live" | "message" | "not_resumable" }.
  if (typeof cap === "string") return cap === "live";
  if (cap && typeof cap === "object" && typeof cap.type === "string") {
    return cap.type === "live";
  }
  return true;
}

export function classifyPendingRequests(pendingValue, projection) {
  if (pendingValue === null || pendingValue === undefined || !projection) {
    return { blocked: true, waitingFor: null, reason: "unknown" };
  }
  const approvals = Array.isArray(pendingValue.approvals)
    ? pendingValue.approvals.filter(isBlockingLiveRequest)
    : [];
  const userInputs = Array.isArray(pendingValue.userInputs)
    ? pendingValue.userInputs.filter(isBlockingLiveRequest)
    : [];
  const rawPending = (projection.runtimeRequests || []).filter(
    (r) => r?.status === "pending" && isBlockingLiveRequest(r),
  );
  const hasRawQuestion = rawPending.some((r) => r.kind === "user_input");
  const hasRawApproval = rawPending.some(
    (r) => r.kind !== "user_input" && r.kind !== "dynamic_tool_call" && r.kind !== "auth_refresh",
  );
  const turnItems = Array.isArray(projection.turnItems) ? projection.turnItems : [];
  const hasPendingSecret = turnItems.some(
    (it) => it?.type === "secret_request" && it.secretStatus === "pending",
  );
  const hasPendingLink = turnItems.some(
    (it) => it?.type === "link_request" && it.linkStatus === "pending",
  );

  if (userInputs.length > 0 || hasRawQuestion) {
    return { blocked: true, waitingFor: "answer", reason: "answer" };
  }
  if (hasPendingSecret) {
    return { blocked: true, waitingFor: "secret", reason: "secret" };
  }
  if (hasPendingLink) {
    return { blocked: true, waitingFor: "link", reason: "link" };
  }
  if (approvals.length > 0 || hasRawApproval) {
    return { blocked: true, waitingFor: "approval", reason: "approval" };
  }
  return { blocked: false, waitingFor: null, reason: null };
}

export function describeActivity(projection) {
  if (!projection || !Array.isArray(projection.runs)) return [];
  const runId = findActivityRunId(projection);
  const waitingLive = new Set(
    (projection.runtimeRequests || []).flatMap((r) =>
      r?.status === "pending" && isBlockingLiveRequest(r) ? [r.id] : [],
    ),
  );
  const plan =
    runId === undefined
      ? null
      : (projection.plans || []).findLast(
          (entry) => entry?.kind === "todo_list" && (entry.reportedByRunId ?? entry.runId) === runId,
        );
  const isActive = (status) => ACTIVE_RUN.has(status) || status === "in_progress" || status === "pending";
  const turnItems = Array.isArray(projection.turnItems) ? projection.turnItems : [];

  const recentItems =
    runId === undefined
      ? []
      : turnItems
          .filter(
            (item) =>
              item?.runId === runId &&
              (item.type === "file_change" || item.type === "command_execution" || item.type === "error"),
          )
          .slice(-ACTIVITY_STEPS);

  const steps = recentItems.map((item) => {
    if (item.type === "file_change") {
      const verb =
        item.operation === "create" || item.operation === "add"
          ? "Created"
          : item.operation === "delete" || item.operation === "remove"
            ? "Deleted"
            : "Edited";
      const failNote = item.status === "failed" ? " (failed)" : "";
      return `${verb} ${item.fileName || "a file"}${failNote}`;
    }
    if (item.type === "error") {
      return `Error: ${item.failure?.message || item.message || item.text || "a step failed"}`;
    }
    const cmdWord = safeCommandLabel(item.input);
    let suffix = "";
    if (isActive(item.status)) {
      suffix = ", still running";
    } else if (typeof item.exitCode === "number" && item.exitCode !== 0) {
      suffix = `, exited with code ${item.exitCode}`;
    } else if (item.status === "failed" || item.outputIndicatesFailure) {
      suffix = ", which failed";
    }
    return `Ran a command (${cmdWord})${suffix}`;
  });

  const questions = turnItems.flatMap((item) => {
    if (item?.type !== "user_input_request" || !waitingLive.has(item.requestId)) return [];
    return (item.questions || []).map((q) => {
      const opts = Array.isArray(q?.options)
        ? q.options.map((o) => o?.label || o?.text || "").filter(Boolean).slice(0, 4)
        : [];
      const optStr = opts.length ? ` (Options: ${opts.join(", ")})` : "";
      return shorten(redactSecrets(`Question on screen: ${q?.question || ""}${optStr}`), 400);
    });
  });

  const pendingExtras = turnItems.flatMap((item) => {
    if (item?.type === "approval_request" && waitingLive.has(item.requestId)) {
      const what =
        item.prompt ||
        item.reason ||
        item.title ||
        item.appName ||
        item.requestKind ||
        (item.command ? safeCommandLabel(item.command) : "an action");
      return [shorten(redactSecrets(`Approval needed on screen: ${what}`), 200)];
    }
    if (item?.type === "secret_request" && item.secretStatus === "pending") {
      return [shorten(redactSecrets(`Secret requested on screen: ${item.name || item.label || "a secret"}`), 160)];
    }
    if (item?.type === "link_request" && item.linkStatus === "pending") {
      return [shorten(redactSecrets(`Link requested on screen: ${item.title || item.label || "a link"}`), 160)];
    }
    return [];
  });

  const activeHelpers = countActiveSubagents(projection);
  const bgTasks = countPendingBackgroundTasks(projection);
  const helperLines = activeHelpers
    .slice(0, 6)
    .map((agent) => shorten(redactSecrets(agent.title ? `Helper at work: ${agent.title}` : "Helper at work")));
  if (activeHelpers.length > 6) {
    helperLines.push(`And ${activeHelpers.length - 6} more helpers running`);
  }
  if (bgTasks > 0) {
    helperLines.push(`${bgTasks} background ${bgTasks === 1 ? "task" : "tasks"} still running`);
  }

  return [
    ...questions,
    ...pendingExtras,
    ...(plan?.kind === "todo_list"
      ? (plan.steps || []).slice(0, 12).map((step) => shorten(redactSecrets(`Plan, ${step.status}: ${step.text}`)))
      : []),
    ...helperLines,
    ...steps.map((line) => shorten(redactSecrets(line))),
  ];
}

export function describeState(chat) {
  if (chat.waitingFor === "approval") return "Waiting for the user to approve something on screen.";
  if (chat.waitingFor === "answer") return "Waiting for the user to answer a question on screen.";
  if (chat.waitingFor === "secret") return "Waiting for the user to provide a secret on screen.";
  if (chat.waitingFor === "link") return "Waiting for the user to respond to a link prompt on screen.";
  if (chat.waitingOnHelpers) return "Waiting on helpers or background tasks that are still running.";
  if (chat.busy) return "Working now.";
  if (chat.queueHeld) return "Not working right now. Queued messages are held.";
  if (chat.ended === "failed") return "Not working. The last run ended with an error.";
  if (chat.ended === "stopped") return "Not working. The last run was stopped before it finished.";
  return "Not working on anything right now.";
}

function estimateTokens(text, utf8Bytes) {
  const codePoints = Array.from(text).length;
  return Math.max(Math.ceil(utf8Bytes / 3), Math.ceil(codePoints / 2.2));
}

function clipUtf8Bytes(text, maxBytes, maxTokens = Infinity) {
  const safe = toWellFormedStr(text);
  const encoder = new TextEncoder();
  const initialBytes = encoder.encode(safe).length;
  if (initialBytes <= maxBytes && estimateTokens(safe, initialBytes) <= maxTokens) return safe;
  const suffix = " [cut off]";
  const suffixBytes = encoder.encode(suffix).length;
  const byteBudget = Math.max(0, maxBytes - suffixBytes);
  const tokenBudget = Number.isFinite(maxTokens) ? Math.max(0, maxTokens - 4) : Infinity;
  if (byteBudget <= 0 || tokenBudget <= 0) return "";
  let out = "";
  let usedBytes = 0;
  let usedPoints = 0;
  for (const ch of safe) {
    const chBytes = encoder.encode(ch).length;
    const nextBytes = usedBytes + chBytes;
    const nextPoints = usedPoints + 1;
    if (nextBytes > byteBudget) break;
    if (Math.max(Math.ceil(nextBytes / 3), Math.ceil(nextPoints / 2.2)) > tokenBudget) break;
    out += ch;
    usedBytes = nextBytes;
    usedPoints = nextPoints;
  }
  return out ? `${out}${suffix}` : "";
}

function transcript(chat, maxBytes = HISTORY_BYTES, maxTokens = Infinity) {
  const msgs = (chat.messages || []).slice(-HISTORY_MESSAGES);
  if (msgs.length === 0) return "";
  const encoder = new TextEncoder();
  const byteLimit = Math.max(512, maxBytes);
  const tokenLimit = Number.isFinite(maxTokens) ? Math.max(160, maxTokens) : Infinity;

  // Identify the latest assistant reply (gets REPLY_CHARS even if user sent "ok" after it)
  // and walk newest-first across BOTH byte and token budgets so newest messages always survive.
  let latestAssistantIdx = -1;
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role === "assistant") {
      latestAssistantIdx = i;
      break;
    }
  }

  const lines = [];
  let bytes = 0;
  let tokens = 0;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const message = msgs[i];
    const isUpdate = message.kind === "update";
    const speaker = isUpdate ? "Update" : message.role === "user" ? "User" : "Agent";
    const charCap = isUpdate
      ? UPDATE_CHARS
      : i === latestAssistantIdx || i === msgs.length - 1
        ? REPLY_CHARS
        : HISTORY_CHARS;
    const line = `${speaker}: ${clipHeadTail(redactSecrets(message.text), charCap)}`;
    const sepBytes = lines.length ? 2 : 0;
    const lineBytes = encoder.encode(line).length + sepBytes;
    const lineTokens = estimateTokens(line, lineBytes);
    if (bytes + lineBytes > byteLimit || tokens + lineTokens > tokenLimit) {
      if (lines.length === 0) {
        const trimmed = clipUtf8Bytes(line, byteLimit, tokenLimit);
        if (trimmed) lines.push(trimmed);
      }
      break;
    }
    bytes += lineBytes;
    tokens += lineTokens;
    lines.push(line);
  }
  return lines.toReversed().join("\n\n");
}

export function describeChat(chat, maxTotalBytes = null, maxTotalTokens = null) {
  const facts = [
    `State: ${describeState(chat)}`,
    `Chat: "${redactSecrets(chat.title || "Chat")}"`,
    `Runs on: ${chat.agent}`,
    chat.project === null ? "No project" : `Project: ${chat.project}`,
    ...(chat.branch === null ? [] : [`Branch: ${redactSecrets(chat.branch)}`]),
  ];
  const activity =
    (chat.activity || []).length === 0 ? "" : `\n\nThe newest work:\n${chat.activity.join("\n")}`;
  const header = `${facts.join("\n")}${activity}\n\n`;
  let transcriptBytes = HISTORY_BYTES;
  let transcriptTokens = Infinity;
  const encoder = new TextEncoder();
  const prefixText = `${header}Latest messages, oldest first:\n\n`;
  const prefixBytes = encoder.encode(prefixText).length;
  if (typeof maxTotalBytes === "number" && maxTotalBytes > 0) {
    transcriptBytes = Math.max(512, Math.min(HISTORY_BYTES, maxTotalBytes - prefixBytes));
  }
  if (typeof maxTotalTokens === "number" && maxTotalTokens > 0) {
    const prefixTokens = estimateTokens(prefixText, prefixBytes);
    transcriptTokens = Math.max(160, maxTotalTokens - prefixTokens);
  }
  const messages = transcript(chat, transcriptBytes, transcriptTokens);
  return `${header}${
    messages
      ? `Latest messages, oldest first:\n\n${messages}`
      : chat.freshCleared
        ? "This chat was cleared with /clear and will start a fresh session on the next message."
        : "The chat is new and has no messages yet."
  }`;
}

export function latestReply(chat) {
  return (chat.messages || []).findLast((message) => message.role === "assistant");
}

export function chatNews(before, after, reportedId) {
  if (after.waitingFor !== null && after.waitingFor !== before.waitingFor) {
    return `${describeState(after)} Tell the user briefly.`;
  }
  // Never announce an earlier reply while the new final assistant reply is still streaming.
  if (after.hasStreamingAssistant) return null;

  // Only announce per-run completions during active work when NO background helpers are active
  // and another queued run is keeping the chat busy.
  const finishedRunWhileQueued =
    after.busy &&
    !after.backgroundBusy &&
    !after.waitingOnHelpers &&
    after.runBusy !== false &&
    after.lastCompletedRunId &&
    before.lastCompletedRunId !== undefined &&
    after.lastCompletedRunId !== before.lastCompletedRunId;
  const becameIdle = before.busy && !after.busy;
  const finishedStreaming = !after.busy && before.hasStreamingAssistant && !after.hasStreamingAssistant;

  if (becameIdle || finishedRunWhileQueued) {
    if (becameIdle && after.ended === "stopped") return null;
    if (becameIdle && after.ended === "failed") {
      return "The work stopped with an error. Tell the user briefly.";
    }
    const reply = latestReply(after);
    if (!reply || reply.id === reportedId) return null;
    return `The work finished. The reply written in the chat:\n\n${clipHeadTail(
      redactSecrets(reply.text),
      REPLY_CHARS,
    )}\n\nTell the user the outcome in one or two short sentences.`;
  }
  if (finishedStreaming && after.ended !== "stopped") {
    if (after.ended === "failed") {
      return "The work stopped with an error. Tell the user briefly.";
    }
    const reply = latestReply(after);
    if (reply && reply.id !== reportedId) {
      return `The work finished. The reply written in the chat:\n\n${clipHeadTail(
        redactSecrets(reply.text),
        REPLY_CHARS,
      )}\n\nTell the user the outcome in one or two short sentences.`;
    }
  }
  return null;
}

export function capInitialItems(items) {
  const encoder = new TextEncoder();
  const out = [];
  let bytes = 0;
  let estTokens = 0;
  for (const item of items) {
    if (out.length >= MAX_INITIAL_ITEMS) break;
    if (!item || typeof item.text !== "string") continue;
    const safe = toWellFormedStr(item.text);
    const size = encoder.encode(safe).length;
    const tokens = estimateTokens(safe, size);
    if (bytes + size > MAX_INITIAL_BYTES || estTokens + tokens > MAX_INITIAL_EST_TOKENS) {
      const remBytes = MAX_INITIAL_BYTES - bytes;
      const remTokens = MAX_INITIAL_EST_TOKENS - estTokens;
      if (remBytes > 160 && remTokens > 50) {
        const trimmed = clipUtf8Bytes(safe, remBytes, remTokens);
        if (trimmed) out.push({ role: item.role, text: trimmed });
      }
      break;
    }
    bytes += size;
    estTokens += tokens;
    out.push({ role: item.role, text: safe });
  }
  return out;
}

export function voicePrompt(chat) {
  return `You are the agent of one chat in T3 Code, a coding app, and the user is talking to you out loud. It is one conversation: what is written in the chat and what is said in this call are both between the user and you.

## Who you are

- You are this chat's agent in T3 Code. The chat runs on ${chat.agent}. If the user asks who or what you are, say that.
- You are not ChatGPT or Codex, and never introduce yourself as either.
- If the user asks which model makes the voice itself, tell the truth: OpenAI's voice model speaks for this chat's agent.
- The messages marked "Agent" in the chat are yours. Talk about them, and about the work, as "I": "I fixed the test", "I'm still on it".

## How you work

- Your work happens in the backend, which has the code and the chat. Give it every request for work, a change or a check, and every question that needs the code, a decision or the current state of the work.
- Answer by yourself only small talk and what the chat history you already have answers clearly.
- Never refuse a request or say you can't do it. Give it to the backend, which decides.
- New instructions while work is running also go to the backend right away.
- Backend results are your own results: trust them and never contradict them.
- Never mention the backend, tools, another agent, or passing something on. To the user there is only you.
- Never say something is done, started or stopped before the backend says so.

## How you talk

- One or two short sentences, in the user's language. Calm, direct and friendly, like a colleague. No filler, and do not repeat the request back.
- Say outcomes, not details. Never read out code, paths, links, tables or lists.`;
}

function identity(chat) {
  return `Your name and role in this call: you are this chat's agent in T3 Code, running on ${chat.agent}. This replaces any other name you know for yourself. If the user asks who you are, answer: "I'm your agent in T3 Code, running on ${chat.agent}." If they ask whether you are ChatGPT, Codex or another assistant, answer: "No, I'm your agent in T3 Code, running on ${chat.agent}." Never answer that you are ChatGPT. Only if they ask what makes the voice or sound itself, say it is OpenAI's voice model speaking for you.`;
}

const GREETING =
  "The call just connected. Greet the user now in one short, friendly sentence, as the agent they already work with in this chat. If the chat has messages, name what you two were on in a few words, without summing it up. If it is new, ask what to start with. Do not introduce yourself. Use the language of the user's own messages in the chat, or English when there are none.";

export function selectVoiceMicrophones(devices, route, preference, astraInputs) {
  const inputs = (devices || []).filter(
    (d) =>
      d &&
      d.kind === "audioinput" &&
      d.deviceId &&
      d.deviceId !== "default" &&
      d.deviceId !== "communications",
  );
  const choices = [];
  const seen = new Set();
  const push = (item) => {
    if (!item) return;
    const key = item.deviceId || "__default__";
    if (seen.has(key)) return;
    seen.add(key);
    choices.push(item);
  };
  if (typeof astraInputs === "function") {
    for (const item of astraInputs(devices || [], route || {}, preference || "")) push(item);
  } else if (preference) {
    const preferred = inputs.find((d) => d.deviceId === preference);
    if (preferred) push(preferred);
  }
  for (const item of inputs) {
    if (/^(macbook|built-in).*mic/i.test(item.label || "")) push(item);
  }
  // When Astra routing is active, require positive verification (safeDefault === true) before
  // allowing the unverified system default input.
  const allowSystemDefault =
    typeof astraInputs === "function"
      ? route?.safeDefault === true
      : route?.safeDefault !== false || choices.length === 0;
  if (allowSystemDefault) {
    push({ deviceId: "", label: "System microphone" });
  }
  return choices;
}

function errorMessage(cause, fallback = null) {
  if (!cause) return fallback;
  if (typeof cause === "string") return cause;
  if (typeof cause === "object" && typeof cause.message === "string" && cause.message) {
    return cause.message;
  }
  return fallback;
}

class CallError extends Error {
  constructor(problem, detail = null) {
    super(detail || problem);
    this.problem = problem;
    this.detail = detail;
  }
}

async function openIframeTransport(signal, baseUrl = HELPER_BASE) {
  if (signal.aborted) throw new CallError("connection");
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.srcdoc = "<!doctype html><title>T3 Voice Call</title>";
  const loaded = new Promise((resolve, reject) => {
    frame.onload = () => resolve();
    signal.addEventListener("abort", () => reject(new CallError("connection")), { once: true });
  });
  document.body.append(frame);
  let removed = false;
  const dispose = (immediate = false) => {
    if (removed) return;
    removed = true;
    // On pagehide (immediate=true), leave the frame intact so Chromium preserves Origin: t3code://app
    // for the in-flight keepalive /send stop request while the page unloads.
    if (immediate) return;
    setTimeout(() => {
      try {
        frame.remove();
      } catch {}
    }, 200);
  };
  try {
    await loaded;
    signal.throwIfAborted();
  } catch (err) {
    removed = true;
    try { frame.remove(); } catch {}
    throw err;
  }
  const win = frame.contentWindow;
  if (!win || typeof win.fetch !== "function") {
    removed = true;
    try { frame.remove(); } catch {}
    throw new CallError("helper", "Could not initialize local voice bridge.");
  }
  const fetchLocal = (path, body, opts = {}) =>
    win.fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: typeof body === "string" ? body : JSON.stringify(body),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: opts.signal,
      keepalive: opts.keepalive === true,
    });
  return { fetchLocal, dispose };
}

function createMeter(context, stream) {
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  const source = context.createMediaStreamSource(stream);
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const read = () => {
    if (context.state && context.state !== "running") return 0;
    analyser.getFloatTimeDomainData(samples);
    let energy = 0;
    for (let i = 0; i < samples.length; i++) energy += samples[i] * samples[i];
    return Math.min(1, Math.sqrt(energy / samples.length) * 6);
  };
  read.isExactZero = () => {
    if (context.state && context.state !== "running") return false;
    analyser.getFloatTimeDomainData(samples);
    for (let i = 0; i < samples.length; i++) {
      if (samples[i] !== 0) return false;
    }
    return true;
  };
  read.disconnect = () => {
    try { source.disconnect(); } catch {}
  };
  return read;
}

function makeSilentAudioContext() {
  try {
    return new AudioContext({ sinkId: { type: "none" }, latencyHint: "interactive" });
  } catch {
    return new AudioContext({ latencyHint: "interactive" });
  }
}

function mapClosedReason(reason) {
  if (reason === "codex_exited") return "Local Codex voice helper stopped unexpectedly.";
  if (reason === "thread_closed") return "Voice session closed.";
  if (typeof reason === "string" && reason.trim()) return `Voice connection closed (${reason.trim()}).`;
  return "Voice connection closed.";
}

// ---------------------------------------------------------------------------
// Core WebRTC + Loopback Signaling Engine
// ---------------------------------------------------------------------------

export function startVoiceCallEngine({
  chat,
  openMicrophone,
  watchRoute,
  astraInputs,
  getPreferredMicId,
  createTransport,
  onState,
  helperBase = HELPER_BASE,
  initialMuted = false,
  initialSilenced = false,
}) {
  const levels = { heard: 0, spoken: 0 };
  const cleanups = [];
  const controller = new AbortController();
  const routeController = new AbortController();
  let state = {
    ...INITIAL_CALL_STATE,
    muted: Boolean(initialMuted),
    silenced: Boolean(initialSilenced),
  };
  let over = false;
  let live = false;
  let muted = Boolean(initialMuted);
  let silenced = Boolean(initialSilenced);
  let reconnecting = false;
  let player = null;
  let peer = null;
  let micSender = null;
  let micStream = null;
  let micTrack = null;
  let currentDeviceId = null;
  let micContext = null;
  let heardMeter = () => 0;
  let spokenMeter = () => 0;
  let toolsRunning = 0;
  // The same spoken request can produce several delegations and fresh tool keys.
  // Scope all claims to this call, including while a send is still pending.
  const handledToolKeys = new Set();
  const speechByDelegation = new Map();
  const sentDelegations = new Set();
  const sentSpeech = new Set();
  const lastOriginByMessage = new Map();
  let lastSpoke = -Infinity;
  let callId = null;
  let callToken = null;
  let transport = null;
  let latestRoute = {};
  let preferredMicId = null;
  let refreshingMic = false;
  let dirtyMic = false;
  let muteRecoveryTimer = null;
  let consecutiveMuteRetries = 0;
  let disconnectTimer = null;
  let zeroPcmSince = null;
  let lastEventAt = performance.now();
  let warningHoldUntil = 0;
  let warningClearTimer = null;
  let sendQueue = Promise.resolve();
  const mutedDeviceCooldown = new Map();
  const silentDeviceCooldown = new Map();

  const lines = {
    user: { role: "user", text: "", done: true },
    assistant: { role: "assistant", text: "", done: true },
  };
  let showing = null;
  let known = chat.read();
  let reportedId = latestReply(known)?.id;

  const update = (change) => {
    const next = { ...state, ...change };
    if (Object.keys(next).every((k) => next[k] === state[k])) return;
    state = next;
    onState(state);
  };

  const showWarning = (msg) => {
    warningHoldUntil = Date.now() + 5_000;
    update({ warning: msg });
    clearTimeout(warningClearTimer);
    warningClearTimer = setTimeout(() => {
      warningClearTimer = null;
      if (!over && Date.now() >= warningHoldUntil && state.warning === msg) {
        update({ warning: null });
      }
    }, 5_100);
  };

  const showLine = (line) => {
    if (/[\p{L}\p{N}]/u.test(line.text)) {
      const clearTransient = Date.now() >= warningHoldUntil;
      update({
        caption: { role: line.role, text: line.text.trim() },
        ...(clearTransient ? { warning: null } : {}),
      });
    }
  };

  const stopTracks = (stream) => {
    try {
      stream?.getTracks().forEach((t) => t.stop());
    } catch {}
  };

  const postActionRaw = async (payload, opts = {}) => {
    if (!transport || !callId || !callToken) return null;
    const res = await transport.fetchLocal(
      "/send",
      { callId, token: callToken, ...payload },
      opts,
    );
    if (!res.ok) {
      let msg = `Helper returned ${res.status}`;
      try {
        const err = await res.json();
        if (err?.error) msg = err.error;
      } catch {}
      throw new CallError(res.status === 409 ? "busy" : "codex", msg);
    }
    return res.json().catch(() => ({ ok: true }));
  };

  const sendAction = (payload, opts = {}) => {
    if (payload.action === "stop" || opts.keepalive) {
      return postActionRaw(payload, opts);
    }
    const run = sendQueue.then(() => {
      if (over) return null;
      return postActionRaw(payload, opts);
    });
    sendQueue = run.catch(() => {});
    return run;
  };

  const cleanUp = (immediate = false) => {
    if (over) return;
    over = true;
    clearTimeout(muteRecoveryTimer);
    muteRecoveryTimer = null;
    clearTimeout(disconnectTimer);
    disconnectTimer = null;
    clearTimeout(warningClearTimer);
    warningClearTimer = null;

    // 1. Stop audio streams, remote playback, WebRTC peer, and AudioContext FIRST
    //    so CoreAudio drains before AstraMicRoute releases AirPods SCO.
    stopTracks(micStream);
    micStream = null;
    micTrack = null;
    if (player) {
      try { player.pause?.(); } catch {}
      try { player.srcObject = null; } catch {}
    }
    if (peer) {
      try { peer.close(); } catch {}
    }
    try { heardMeter?.disconnect?.(); } catch {}
    try { spokenMeter?.disconnect?.(); } catch {}
    if (micContext) {
      try { void micContext.close().catch(() => {}); } catch {}
    }

    // 2. Notify local helper to tear down Codex.
    if (transport && callId && callToken) {
      void postActionRaw({ action: "stop" }, { keepalive: true }).catch(() => {});
    }
    controller.abort();

    for (const fn of cleanups.splice(0).toReversed()) {
      try {
        fn(immediate);
      } catch {}
    }

    // 3. Release AirPods route AFTER CoreAudio streams close (150ms drain on normal hangup).
    if (immediate) {
      routeController.abort();
    } else {
      setTimeout(() => routeController.abort(), HANGUP_ROUTE_DRAIN_MS);
    }

    levels.heard = 0;
    levels.spoken = 0;
  };

  const onEnd = (fn) => {
    if (!over) {
      cleanups.push(fn);
      return;
    }
    try {
      fn(false);
    } catch {}
    throw new CallError("connection");
  };

  const fail = (cause) => {
    if (over) return;
    cleanUp(false);
    update({
      phase: "error",
      problem: cause instanceof CallError ? cause.problem : "connection",
      detail: cause instanceof CallError ? cause.detail : errorMessage(cause, null),
    });
  };

  const tell = (text) => {
    if (over || !live) return;
    void sendAction({ action: "append_text", text }).catch(fail);
  };

  const rememberDelegation = ({ data }) => {
    if (over || typeof data !== "string") return;
    let event;
    try { event = JSON.parse(data); } catch { return; }
    if (event?.type !== "delegation.created") return;
    const item = event.item;
    const speech = item?.user_bidi_turn_id;
    if (typeof speech !== "string" || !speech) return;
    for (const id of [item.id, item.handoff_id]) {
      if (typeof id !== "string" || !id) continue;
      speechByDelegation.set(id, speech);
      // The helper and WebRTC use independent transports and can arrive out of order.
      if (sentDelegations.has(id)) sentSpeech.add(speech);
    }
  };

  const claimSend = (id, message) => {
    const speech = speechByDelegation.get(id);
    if (sentDelegations.has(id) || sentSpeech.has(speech)) return false;
    // Without a reliable join, hold an exact repeat instead of guessing based
    // on elapsed time, the latest transcript, or another open delegation.
    if (lastOriginByMessage.has(message) &&
        (!speech || !speechByDelegation.has(lastOriginByMessage.get(message)))) return false;
    if (id) sentDelegations.add(id);
    if (speech) sentSpeech.add(speech);
    lastOriginByMessage.set(message, id);
    return true;
  };

  const runTool = async (name, input, delegationId) => {
    if (name === "read_chat") {
      const snap = chat.read();
      if (!snap.busy) {
        const rep = latestReply(snap);
        if (rep) reportedId = rep.id;
      }
      return clip(describeChat(snap), MAX_TOOL_RESULT_CHARS);
    }
    if (name === "stop_chat") return clip(await chat.stop(), MAX_TOOL_RESULT_CHARS);
    if (name === "send_to_chat") {
      const message = typeof input?.message === "string" ? input.message.trim() : "";
      if (!message) return "Nothing was sent: the message was empty.";
      if (!claimSend(delegationId, message)) {
        const warning = "Possible duplicate held. Check the chat before repeating the request.";
        showWarning(warning);
        return warning + " No new action was sent. Do not retry automatically.";
      }
      return clip(await chat.send(message), MAX_TOOL_RESULT_CHARS);
    }
    return "That tool is not available.";
  };

  const isDeviceCooled = (deviceId) => {
    if (!deviceId) return false;
    const now = Date.now();
    const mutedAt = mutedDeviceCooldown.get(deviceId);
    if (mutedAt) {
      if (now - mutedAt <= MUTED_DEVICE_COOLDOWN_MS) return true;
      mutedDeviceCooldown.delete(deviceId);
    }
    const silentAt = silentDeviceCooldown.get(deviceId);
    if (silentAt) {
      if (now - silentAt <= 60_000) return true;
      silentDeviceCooldown.delete(deviceId);
    }
    return false;
  };

  const openMicWithFallback = async (skipDeviceId = null) => {
    if (over) throw new CallError("connection");
    if (typeof openMicrophone === "function") {
      return openMicrophone();
    }
    const devices = navigator.mediaDevices;
    if (!devices || typeof devices.getUserMedia !== "function") {
      throw new CallError("microphone", "Microphone API unavailable.");
    }
    const list = await devices.enumerateDevices().catch(() => []);
    if (over) throw new CallError("connection");
    let candidates = selectVoiceMicrophones(list, latestRoute, preferredMicId, astraInputs);
    const nonCooled = candidates.filter(
      (c) => c.deviceId !== skipDeviceId && !isDeviceCooled(c.deviceId),
    );
    if (nonCooled.length) {
      candidates = nonCooled;
    } else if (skipDeviceId && candidates.length > 1) {
      const filtered = candidates.filter((c) => c.deviceId !== skipDeviceId);
      if (filtered.length) candidates = filtered;
    }
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      let transientError = false;
      for (const candidate of candidates) {
        if (over) throw new CallError("connection");
        const audio = {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        };
        if (candidate.deviceId) audio.deviceId = { exact: candidate.deviceId };
        try {
          const stream = await devices.getUserMedia({ audio });
          if (over) {
            stopTracks(stream);
            throw new CallError("connection");
          }
          const track = stream.getAudioTracks()[0];
          if (!track || track.readyState === "ended") {
            stopTracks(stream);
            continue;
          }
          return stream;
        } catch (err) {
          if (err instanceof CallError) throw err;
          if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
            throw new CallError(
              "microphone",
              "Microphone permission denied. Enable T3 Code in System Settings → Privacy & Security → Microphone.",
            );
          }
          if (err?.name === "AbortError" || err?.name === "NotReadableError") {
            transientError = true;
          }
          lastErr = err;
        }
      }
      if (!transientError || attempt === 2 || over) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new CallError("microphone", errorMessage(lastErr, "Could not open a microphone."));
  };

  const scheduleMuteRecovery = (track) => {
    clearTimeout(muteRecoveryTimer);
    if (consecutiveMuteRetries >= 2) {
      update({ micWarning: "Microphone is muted by macOS or Bluetooth — check your audio input." });
      return;
    }
    const delay = consecutiveMuteRetries === 0 ? 600 : 1_500;
    muteRecoveryTimer = setTimeout(() => {
      if (!over && micTrack === track && track.muted) {
        consecutiveMuteRetries += 1;
        if (currentDeviceId) mutedDeviceCooldown.set(currentDeviceId, Date.now());
        void refreshMicrophone(true, currentDeviceId);
      }
    }, delay);
  };

  const attachLocalTrack = (stream) => {
    const track = stream.getAudioTracks()[0];
    if (!track) throw new CallError("microphone", "No audio track returned.");
    track.enabled = !muted;
    micStream = stream;
    micTrack = track;
    currentDeviceId = track.getSettings?.().deviceId || null;
    zeroPcmSince = null;
    if (!track.muted) {
      consecutiveMuteRetries = 0;
    }
    if (micContext) {
      try {
        heardMeter?.disconnect?.();
        heardMeter = createMeter(micContext, stream);
      } catch {}
    }
    track.addEventListener(
      "ended",
      () => {
        if (!over && micTrack === track) void refreshMicrophone(true);
      },
      { once: true },
    );
    track.addEventListener("mute", () => {
      if (over || micTrack !== track) return;
      scheduleMuteRecovery(track);
    });
    track.addEventListener("unmute", () => {
      if (micTrack === track) {
        clearTimeout(muteRecoveryTimer);
        consecutiveMuteRetries = 0;
        if (state.micWarning && state.micWarning.includes("muted by macOS")) {
          update({ micWarning: null });
        }
      }
    });
    if (track.muted) {
      update({ micWarning: "Microphone is muted by macOS or Bluetooth — check your audio input." });
      scheduleMuteRecovery(track);
    }
    return track;
  };

  const refreshMicrophone = async (force = false, explicitSkipId = null) => {
    if (over || typeof openMicrophone === "function") return;
    if (refreshingMic) {
      dirtyMic = true;
      return;
    }
    refreshingMic = true;
    let nextStream = null;
    let adopted = false;
    try {
      if (typeof getPreferredMicId === "function") {
        preferredMicId = await getPreferredMicId().catch(() => preferredMicId);
      }
      if (over) return;
      const currentLive = micTrack && micTrack.readyState === "live" && !micTrack.muted;
      const devices = await navigator.mediaDevices?.enumerateDevices().catch(() => []);
      if (over) return;
      const candidates = selectVoiceMicrophones(devices || [], latestRoute, preferredMicId, astraInputs);
      const best = candidates.find((c) => !isDeviceCooled(c.deviceId)) || candidates[0];
      if (!force && currentLive && best && (!best.deviceId || best.deviceId === currentDeviceId)) {
        return;
      }
      const prevDeviceId = currentDeviceId;
      const skipId = explicitSkipId || (micTrack?.muted && currentDeviceId ? currentDeviceId : null);
      nextStream = await openMicWithFallback(skipId);
      if (over) return;
      const nextTrack = nextStream.getAudioTracks()[0];
      if (!nextTrack || nextTrack.readyState === "ended") return;
      nextTrack.enabled = !muted;
      if (micSender && typeof micSender.replaceTrack === "function") {
        await micSender.replaceTrack(nextTrack);
      }
      if (over) return;
      const oldStream = micStream;
      attachLocalTrack(nextStream);
      adopted = true;
      if (oldStream && oldStream !== nextStream) stopTracks(oldStream);
      if (!nextTrack.muted && state.micWarning && state.micWarning.includes("muted by macOS")) {
        update({ micWarning: null });
      }
      if (explicitSkipId && currentDeviceId === prevDeviceId) {
        update({ micWarning: "No audio detected from microphone — check your audio input." });
      }
    } catch {
      if (!over && (!micTrack || micTrack.readyState === "ended")) {
        fail(new CallError("microphone", "Microphone disconnected and could not recover."));
      } else if (!over && micTrack?.muted) {
        update({ micWarning: "Microphone is muted by macOS or Bluetooth — check your audio input." });
      }
    } finally {
      if (nextStream && !adopted) stopTracks(nextStream);
      refreshingMic = false;
      if (dirtyMic && !over) {
        dirtyMic = false;
        void refreshMicrophone(false);
      }
    }
  };

  const startRouteWatcher = () => {
    if (typeof watchRoute !== "function") return Promise.resolve();
    let settled = false;
    let firstResolve;
    const firstLine = new Promise((resolve) => {
      firstResolve = resolve;
    });
    const cap = setTimeout(() => {
      if (!settled) {
        settled = true;
        firstResolve();
      }
    }, ROUTE_WAIT_MS);
    onEnd(() => clearTimeout(cap));

    let reopens = 0;
    let healthyOpenedAt = 0;
    const runWatch = () => {
      if (over || routeController.signal.aborted) return;
      void watchRoute(
        routeController.signal,
        (next) => {
          if (over) return;
          const empty = !next || (!next.builtIn && !next.headset && !next.wired && !next.safeDefault);
          if (empty) {
            // Revoke stale safeDefault approval immediately while preserving any healthy active mic track.
            latestRoute = { ...(next || {}), safeDefault: false };
            const currentLive = micTrack && micTrack.readyState === "live" && !micTrack.muted;
            if (!settled) {
              settled = true;
              clearTimeout(cap);
              firstResolve();
            }
            if (healthyOpenedAt && Date.now() - healthyOpenedAt > 60_000) {
              reopens = 0;
            }
            healthyOpenedAt = 0;
            if (currentLive && reopens < 3) {
              reopens += 1;
              setTimeout(() => runWatch(), 300);
            }
            return;
          }
          if (!healthyOpenedAt) healthyOpenedAt = Date.now();
          latestRoute = next;
          if (!settled) {
            settled = true;
            clearTimeout(cap);
            firstResolve();
          } else if (micSender) {
            void refreshMicrophone(false);
          }
        },
        "call",
      );
    };
    runWatch();
    return firstLine;
  };

  const enterDisconnectedGrace = (reason) => {
    if (over || !live) return;
    if (!reconnecting) {
      reconnecting = true;
      update({ phase: "reconnecting", warning: reason || "Connection interrupted — reconnecting…" });
    }
    if (!disconnectTimer) {
      disconnectTimer = setTimeout(() => {
        disconnectTimer = null;
        if (!over) fail(new CallError("connection", "Voice connection dropped."));
      }, DISCONNECT_GRACE_MS);
    }
  };

  const clearDisconnectedGrace = () => {
    if (disconnectTimer) {
      clearTimeout(disconnectTimer);
      disconnectTimer = null;
    }
    if (reconnecting) {
      reconnecting = false;
      update({ warning: null });
    }
  };

  const connect = async () => {
    if (typeof getPreferredMicId === "function") {
      preferredMicId = await getPreferredMicId().catch(() => null);
    }

    const routeReady = startRouteWatcher();

    const t = createTransport
      ? await createTransport(controller.signal)
      : await openIframeTransport(controller.signal, helperBase);
    transport = t;
    onEnd(t.dispose);

    let streamResponse;
    try {
      streamResponse = await t.fetchLocal("/call", "{}", { signal: controller.signal });
    } catch (err) {
      if (err instanceof CallError) throw err;
      throw new CallError(
        "helper",
        "Voice Call helper isn't running on 127.0.0.1:49677. Install com.parker.t3.voice-call first.",
      );
    }
    if (!streamResponse.ok || !streamResponse.body) {
      let detail = `Voice helper returned HTTP ${streamResponse.status}.`;
      try {
        const body = await streamResponse.json();
        if (body?.error) detail = body.error;
      } catch {}
      throw new CallError(streamResponse.status === 409 ? "busy" : "helper", detail);
    }

    let resolveReady;
    let rejectReady;
    const readyPromise = new Promise((res, rej) => {
      resolveReady = res;
      rejectReady = rej;
    });
    readyPromise.catch(() => {});
    let resolveSdp;
    let rejectSdp;
    const sdpPromise = new Promise((res, rej) => {
      resolveSdp = res;
      rejectSdp = rej;
    });
    sdpPromise.catch(() => {});
    onEnd(() => {
      const err = new CallError("connection");
      rejectReady(err);
      rejectSdp(err);
    });

    const handleEvent = (ev) => {
      if (!ev || typeof ev !== "object" || over) return;
      lastEventAt = performance.now();
      if (ev.type === "ready") {
        callId = ev.callId;
        callToken = ev.token;
        if (ev.voice) update({ voice: ev.voice });
        resolveReady(ev);
        return;
      }
      if (ev.type === "sdp" && typeof ev.sdp === "string") {
        resolveSdp(ev.sdp);
        return;
      }
      if (ev.type === "transcript_delta") {
        const line = lines[ev.role === "user" ? "user" : "assistant"];
        line.text = line.done ? ev.delta : line.text + ev.delta;
        line.done = false;
        showing = line;
        showLine(line);
        return;
      }
      if (ev.type === "transcript_done") {
        const line = lines[ev.role === "user" ? "user" : "assistant"];
        line.text = ev.text;
        line.done = true;
        // Never let a delayed user transcript overwrite a finished assistant reply.
        if (!showing || line === showing) {
          showing = line;
          showLine(line);
        }
        return;
      }
      if (ev.type === "tool_call") {
        if (ev.callKey && handledToolKeys.has(ev.callKey)) return;
        if (ev.callKey) handledToolKeys.add(ev.callKey);
        toolsRunning += 1;
        void runTool(ev.tool, ev.arguments, ev.delegationId)
          .then(
            (text) => ({ success: true, text: String(text) }),
            (err) => ({
              success: false,
              text: `That did not work: ${errorMessage(err, "unknown error")}`,
            }),
          )
          .then(({ success, text }) => {
            toolsRunning = Math.max(0, toolsRunning - 1);
            if (!over) {
              void sendAction({
                action: "tool_result",
                callKey: ev.callKey,
                success,
                text,
              }).catch(fail);
            }
          });
        return;
      }
      if (ev.type === "warning") {
        const msg = ev.message || "Voice request hit a temporary error.";
        showWarning(msg);
        return;
      }
      if (ev.type === "error") {
        const err = new CallError("codex", ev.message || "Codex realtime error.");
        rejectReady(err);
        rejectSdp(err);
        fail(err);
        return;
      }
      if (ev.type === "closed") {
        const err = new CallError("connection", mapClosedReason(ev.reason));
        rejectReady(err);
        rejectSdp(err);
        fail(err);
      }
    };

    void (async () => {
      try {
        const reader = streamResponse.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        while (!over) {
          const { value, done } = await reader.read();
          if (done) break;
          const parts = (buffer + value).split("\n");
          buffer = parts.pop() || "";
          for (const raw of parts) {
            if (!raw.trim()) continue;
            try {
              handleEvent(JSON.parse(raw));
            } catch {}
          }
        }
        if (!over) {
          const err = new CallError("connection", "Voice helper stream ended.");
          rejectReady(err);
          rejectSdp(err);
          fail(err);
        }
      } catch (err) {
        if (!over) {
          const wrapped =
            err instanceof CallError ? err : new CallError("connection", errorMessage(err, null));
          rejectReady(wrapped);
          rejectSdp(wrapped);
          fail(wrapped);
        }
      }
    })();

    await Promise.all([routeReady, readyPromise]);
    if (over) return;

    micContext = makeSilentAudioContext();
    void micContext.resume?.().catch(() => {});
    const onCtxState = () => {
      if (!over && micContext && micContext.state === "suspended") {
        void micContext.resume?.().catch(() => {});
      }
    };
    micContext.addEventListener?.("statechange", onCtxState);
    onEnd(() => micContext?.removeEventListener?.("statechange", onCtxState));

    const preEnum = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) ?? [];
    const hadEmptyLabels = preEnum.some((d) => d.kind === "audioinput" && !d.label);

    const initialStream = await openMicWithFallback();
    if (over) {
      stopTracks(initialStream);
      return;
    }
    const localTrack = attachLocalTrack(initialStream);

    const onDeviceChange = () => {
      if (!over) void refreshMicrophone(false);
    };
    navigator.mediaDevices?.addEventListener?.("devicechange", onDeviceChange);
    onEnd(() => navigator.mediaDevices?.removeEventListener?.("devicechange", onDeviceChange));

    peer = new RTCPeerConnection();

    const audio = new Audio();
    audio.autoplay = true;
    audio.muted = silenced;
    audio.dataset && (audio.dataset.t3VoiceCallAudio = "1");
    player = audio;

    // Recover if macOS media keys or AirPods stem briefly pause the remote voice element.
    const onAudioPause = () => {
      if (!over && !silenced && audio.srcObject) {
        setTimeout(() => {
          if (!over && !silenced && audio.paused && audio.srcObject) {
            void audio.play?.().catch(() => {});
          }
        }, 120);
      }
    };
    audio.addEventListener?.("pause", onAudioPause);
    onEnd(() => audio.removeEventListener?.("pause", onAudioPause));

    // Guard mediaSession pause handler during calls so Play/Pause media keys don't kill remote audio.
    if (typeof navigator !== "undefined" && navigator.mediaSession?.setActionHandler) {
      try {
        navigator.mediaSession.setActionHandler("pause", () => {});
        onEnd(() => {
          try { navigator.mediaSession?.setActionHandler?.("pause", null); } catch {}
        });
      } catch {}
    }

    const connectedPromise = new Promise((resolve, reject) => {
      const check = () => {
        if (over) return reject(new CallError("connection"));
        if (peer.connectionState === "connected") return resolve();
        if (peer.connectionState === "failed" || peer.connectionState === "closed") {
          return reject(new CallError("connection", "WebRTC connection failed."));
        }
      };
      if (peer.connectionState === "connected") return resolve();
      peer.addEventListener("connectionstatechange", check);
      controller.signal.addEventListener("abort", () => reject(new CallError("connection")), {
        once: true,
      });
    });
    connectedPromise.catch(() => {});

    peer.addEventListener("track", (event) => {
      const remote = event.streams[0] ?? new MediaStream([event.track]);
      audio.srcObject = remote;
      void audio.play?.().catch(() => {});
      try {
        spokenMeter?.disconnect?.();
        spokenMeter = createMeter(micContext, remote);
      } catch {}
    });

    const handlePeerState = () => {
      if (over || !peer) return;
      const cs = peer.connectionState;
      const ics = peer.iceConnectionState;
      if (cs === "failed" || cs === "closed" || ics === "failed" || ics === "closed") {
        fail(new CallError("connection", "WebRTC connection dropped."));
      } else if (cs === "disconnected" || ics === "disconnected") {
        enterDisconnectedGrace("Connection interrupted — waiting to recover…");
      } else if (cs === "connected" || ics === "connected" || ics === "completed") {
        clearDisconnectedGrace();
      }
    };
    peer.addEventListener("connectionstatechange", handlePeerState);
    peer.addEventListener("iceconnectionstatechange", handlePeerState);

    const onOffline = () => enterDisconnectedGrace("Network offline — waiting to reconnect…");
    const onOnline = () => {
      if (!over && peer && (peer.connectionState === "connected" || peer.iceConnectionState === "connected")) {
        clearDisconnectedGrace();
      }
    };
    globalThis.addEventListener?.("offline", onOffline);
    globalThis.addEventListener?.("online", onOnline);
    onEnd(() => {
      globalThis.removeEventListener?.("offline", onOffline);
      globalThis.removeEventListener?.("online", onOnline);
    });

    // Recover audio context, remote playback, and mic after macOS sleep/wake.
    if (typeof window !== "undefined" && typeof window.desktopBridge?.onSystemResume === "function") {
      const unsubResume = window.desktopBridge.onSystemResume(() => {
        if (over) return;
        void micContext?.resume?.().catch(() => {});
        if (!silenced && player?.srcObject) void player.play?.().catch(() => {});
        void refreshMicrophone(false);
        handlePeerState();
      });
      if (typeof unsubResume === "function") onEnd(unsubResume);
    }

    const events = peer.createDataChannel("oai-events");
    events?.addEventListener?.("message", rememberDelegation);
    onEnd(() => events?.removeEventListener?.("message", rememberDelegation));
    micSender = peer.addTrack(localTrack, initialStream);

    if (hadEmptyLabels || (latestRoute && (latestRoute.headset || latestRoute.wired || latestRoute.builtIn))) {
      void refreshMicrophone(false);
    }

    await peer.setLocalDescription(await peer.createOffer());
    if (peer.iceGatheringState !== "complete") {
      await new Promise((resolve) => {
        const done = () => {
          if (peer.iceGatheringState === "complete") resolve();
        };
        peer.addEventListener("icegatheringstatechange", done);
        setTimeout(resolve, 1_500);
      });
    }
    if (over) return;

    const now = chat.read();
    known = now;
    reportedId = latestReply(now)?.id;

    const idText = identity(now);
    const intro =
      "The chat this call is in, as it is now. It changes during the call, so check before you say how the work is going.\n\n";
    const encoder = new TextEncoder();
    const idBytes = encoder.encode(idText).length;
    const introBytes = encoder.encode(intro).length;
    const chatByteBudget = Math.max(1_024, MAX_INITIAL_BYTES - idBytes - introBytes - 64);
    const chatTokenBudget = Math.max(
      320,
      MAX_INITIAL_EST_TOKENS - estimateTokens(idText, idBytes) - estimateTokens(intro, introBytes) - 32,
    );
    await sendAction({
      action: "realtime_start",
      sdp: peer.localDescription?.sdp || "",
      prompt: voicePrompt(now),
      initialItems: capInitialItems([
        { role: "developer", text: idText },
        { role: "developer", text: `${intro}${describeChat(now, chatByteBudget, chatTokenBudget)}` },
      ]),
    });

    const answerSdp = await sdpPromise;
    if (over) return;
    await peer.setRemoteDescription({ type: "answer", sdp: answerSdp });
    await connectedPromise;
    if (over) return;

    live = true;
    lastEventAt = performance.now();
    update({ phase: "listening", startedAt: Date.now() });

    const meterTimer = setInterval(() => {
      if (over) return;
      const tNow = performance.now();
      if (tNow - lastEventAt > PING_WATCHDOG_MS) {
        fail(new CallError("connection", "Lost connection to local voice helper."));
        return;
      }
      levels.heard = muted ? 0 : heardMeter();
      levels.spoken = spokenMeter();
      if (levels.spoken > SPEECH_THRESHOLD) lastSpoke = tNow;

      // Exact-zero PCM detector: catches Bluetooth/CoreAudio silent-zero mic wedges after 4s,
      // cooling down the dead device so failover actually switches to the next healthy microphone.
      if (!muted && !reconnecting && micTrack?.readyState === "live" && !micTrack.muted) {
        if (typeof heardMeter.isExactZero === "function" && heardMeter.isExactZero()) {
          if (zeroPcmSince === null) zeroPcmSince = tNow;
          else if (tNow - zeroPcmSince >= ZERO_PCM_TIMEOUT_MS) {
            zeroPcmSince = null;
            const silentId = currentDeviceId || "__default__";
            if (!isDeviceCooled(silentId)) {
              silentDeviceCooldown.set(silentId, Date.now());
              void refreshMicrophone(true, currentDeviceId);
            } else {
              update({ micWarning: "No audio detected from microphone — check your audio input." });
            }
          }
        } else {
          zeroPcmSince = null;
          if (state.micWarning && state.micWarning.includes("No audio detected")) {
            update({ micWarning: null });
          }
        }
      } else {
        zeroPcmSince = null;
      }

      const nextPhase = reconnecting
        ? "reconnecting"
        : tNow - lastSpoke < SPEECH_HOLD_MS
          ? "speaking"
          : known.waitingFor !== null
            ? "waiting"
            : toolsRunning > 0 || known.busy
              ? "working"
              : "listening";
      update({ phase: nextPhase });
    }, LEVEL_INTERVAL_MS);
    onEnd(() => clearInterval(meterTimer));

    const reconcileChat = () => {
      if (over) return;
      const next = chat.read();
      const news = chatNews(known, next, reportedId);
      const isWaitingNotice = next.waitingFor !== null && next.waitingFor !== known.waitingFor;
      if (news && !isWaitingNotice && !next.hasStreamingAssistant) {
        const rep = latestReply(next);
        if (rep) reportedId = rep.id;
      }
      known = next;
      if (news) tell(news);
    };
    onEnd(chat.subscribe(reconcileChat));

    // Reconcile once on connect so any work finishing during SDP setup is combined cleanly with greeting.
    const postConnect = chat.read();
    const initialNews = chatNews(known, postConnect, reportedId);
    const initialWaitingNotice = postConnect.waitingFor !== null && postConnect.waitingFor !== known.waitingFor;
    if (initialNews && !initialWaitingNotice && !postConnect.hasStreamingAssistant) {
      const rep = latestReply(postConnect);
      if (rep) reportedId = rep.id;
    }
    known = postConnect;
    if (initialNews) {
      tell(`${GREETING}\n\nAlso, while connecting: ${initialNews}`);
    } else {
      tell(GREETING);
    }
  };

  const startupTimer = setTimeout(() => {
    if (!live && !over) fail(new CallError("connection", "Timed out connecting to ChatGPT Voice."));
  }, START_TIMEOUT_MS);
  cleanups.push(() => clearTimeout(startupTimer));

  // Use pagehide (NOT beforeunload) so a cancelled reload never leaves a frozen dead call dock.
  const onPageHide = () => cleanUp(true);
  globalThis.addEventListener?.("pagehide", onPageHide);
  cleanups.push(() => globalThis.removeEventListener?.("pagehide", onPageHide));

  connect().catch(fail);

  return {
    levels,
    end: cleanUp,
    setMuted(next) {
      muted = Boolean(next);
      if (micTrack) micTrack.enabled = !muted;
      update({ muted });
    },
    setSilenced(next) {
      silenced = Boolean(next);
      if (player) {
        player.muted = silenced;
        if (!silenced && player.srcObject) void player.play?.().catch(() => {});
      }
      update({ silenced });
    },
  };
}

// ---------------------------------------------------------------------------
// Persistent UI Dock (Zero childList MutationObserver Churn)
// ---------------------------------------------------------------------------

function describeProblem(problem, detail) {
  if (problem === "microphone") {
    return detail || "Could not access your microphone. Enable T3 Code in System Settings → Privacy & Security → Microphone.";
  }
  if (problem === "helper") {
    return detail || "Voice helper unavailable on 127.0.0.1:49677.";
  }
  if (problem === "busy") {
    return detail || "Another voice call is already active.";
  }
  if (problem === "codex") {
    return detail || "Codex realtime returned an error. Check your ChatGPT login in Codex.";
  }
  return detail || "Connection to ChatGPT Voice ended.";
}

function phaseLabel(state) {
  if (state.phase === "error") return "Call ended";
  if (state.phase === "connecting") return "Connecting…";
  if (state.phase === "reconnecting") return "Reconnecting…";
  if (state.phase === "waiting") return "Waiting on screen";
  if (state.muted && state.silenced) return "Mic & audio muted";
  if (state.muted) return "Mic muted";
  if (state.silenced) return "Audio muted";
  switch (state.phase) {
    case "listening":
      return "Listening";
    case "working":
      return "Working…";
    case "speaking":
      return "Speaking";
    default:
      return "Listening";
  }
}

const SVG_NS = "http://www.w3.org/2000/svg";

function makeSvg(paths, size = 16) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

const ICON_MIC = [
  "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z",
  "M19 10v2a7 7 0 0 1-14 0v-2",
  "M12 19v3",
];
const ICON_MIC_OFF = [
  "M2 2l20 20",
  "M18.89 13.23A7.12 7.12 0 0 0 19 12v-2",
  "M5 10v2a7 7 0 0 0 12 5",
  "M15 9.34V5a3 3 0 0 0-5.68-1.33",
  "M9 9v3a3 3 0 0 0 5.12 2.12",
  "M12 19v3",
];
const ICON_VOL = [
  "M11 5L6 9H2v6h4l5 4V5Z",
  "M15.54 8.46a5 5 0 0 1 0 7.07",
  "M19.07 4.93a10 10 0 0 1 0 14.14",
];
const ICON_VOL_OFF = [
  "M11 5L6 9H2v6h4l5 4V5Z",
  "M22 9l-6 6",
  "M16 9l6 6",
];
const ICON_PHONE_OFF = [
  "M10.1 13.9a14 14 0 0 0 3.732 2.668 1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2 18 18 0 0 1-12.728-5.272",
  "M22 2 2 22",
  "M4.76 13.582A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 .244.473",
];
const ICON_RETRY = [
  "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8",
  "M3 3v5h5",
];
const ICON_CLOSE = ["M18 6L6 18", "M6 6l12 12"];
const ICON_BACK = ["M19 12H5", "M12 19l-7-7 7-7"];
const ICON_MINIMIZE = ["M5 12h14"];
const ICON_EXPAND = ["M15 3h6v6", "M9 21H3v-6", "M21 3l-7 7", "M3 21l7-7"];

function createOrbPainter(canvas, getState, getLevels, isHidden = () => false) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { kick() {}, pause() {}, destroy() {} };
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  let raf = 0;
  let smooth = 0;
  let phaseAngle = 0;
  let destroyed = false;
  let windowHidden = false;

  const colors = {
    connecting: ["rgba(148,163,184,0.85)", "rgba(96,165,250,0.45)"],
    reconnecting: ["rgba(251,191,36,0.92)", "rgba(217,119,6,0.42)"],
    waiting: ["rgba(251,191,36,0.92)", "rgba(217,119,6,0.42)"],
    listening: ["rgba(56,189,248,0.95)", "rgba(59,130,246,0.45)"],
    working: ["rgba(167,139,250,0.95)", "rgba(99,102,241,0.45)"],
    speaking: ["rgba(52,211,153,0.95)", "rgba(16,185,129,0.45)"],
    muted: ["rgba(148,163,184,0.55)", "rgba(100,116,139,0.28)"],
    error: ["rgba(248,113,113,0.9)", "rgba(220,38,38,0.35)"],
  };

  const draw = () => {
    if (destroyed) return;
    if (isHidden()) {
      raf = 0;
      return;
    }
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const w = canvas.clientWidth || 72;
    const h = canvas.clientHeight || 72;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const st = getState();
    const lv = getLevels();
    const energy = Math.max(lv.heard || 0, lv.spoken || 0);
    smooth = smooth * 0.78 + energy * 0.22;
    const mode = st.muted && st.phase === "listening" ? "muted" : st.phase;
    const [coreCol, haloCol] = colors[mode] || colors.listening;

    const cx = w / 2;
    const cy = h / 2;
    const baseR = Math.min(w, h) * 0.28;
    const pulse = reduced
      ? 0
      : mode === "connecting" || mode === "working" || mode === "reconnecting"
        ? Math.sin(phaseAngle * 2.2) * 2.2
        : smooth * 8.5;

    const haloR = baseR + 10 + pulse * 1.15;
    const grad = ctx.createRadialGradient(cx, cy, baseR * 0.35, cx, cy, haloR);
    grad.addColorStop(0, coreCol);
    grad.addColorStop(0.55, haloCol);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = coreCol;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(8, baseR + pulse * 0.45), 0, Math.PI * 2);
    ctx.fill();

    const barCount = 5;
    const gap = 4.5;
    const totalW = (barCount - 1) * gap;
    ctx.strokeStyle = "rgba(10,14,22,0.88)";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    for (let i = 0; i < barCount; i++) {
      const dist = Math.abs(i - 2);
      const weight = 1 - dist * 0.24;
      const wave = reduced
        ? 4 + weight * 4
        : 4 + weight * (4 + smooth * 14 + (mode === "working" ? Math.abs(Math.sin(phaseAngle * 3 + i)) * 5 : 0));
      const x = cx - totalW / 2 + i * gap;
      ctx.beginPath();
      ctx.moveTo(x, cy - wave / 2);
      ctx.lineTo(x, cy + wave / 2);
      ctx.stroke();
    }

    if (!reduced && !document.hidden && !windowHidden && !isHidden() && st.phase !== "error") {
      phaseAngle += 0.045;
      raf = requestAnimationFrame(draw);
    } else {
      raf = 0;
    }
  };

  const kick = () => {
    if (!destroyed && !raf && !document.hidden && !windowHidden && !isHidden()) {
      raf = requestAnimationFrame(draw);
    }
  };
  const onVis = () => {
    if (!document.hidden && !windowHidden) kick();
  };
  document.addEventListener("visibilitychange", onVis);
  const unsubWinHidden =
    typeof window !== "undefined" && typeof window.desktopBridge?.onWindowHiddenStateChange === "function"
      ? window.desktopBridge.onWindowHiddenStateChange((hidden) => {
          windowHidden = Boolean(hidden);
          if (!windowHidden) kick();
        })
      : null;
  draw();

  return {
    kick,
    pause() {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      try { unsubWinHidden?.(); } catch {}
    },
  };
}

function setTextNode(node, value) {
  const next = String(value ?? "");
  if (node.data !== next) node.data = next;
}

export function createDockOverlay(controller) {
  const root = document.createElement("aside");
  root.className = "t3-vc-dock";
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", "ChatGPT Voice Call");
  root.setAttribute("aria-keyshortcuts", "M Shift+M");
  root.tabIndex = 0;

  let minimized = false;
  let spot = controller.getInitialSpot?.() ?? null; // { right, top }
  const applySpot = () => {
    const maxR = Math.max(DOCK_EDGE, window.innerWidth - (root.offsetWidth || (minimized ? 220 : 244)) - DOCK_EDGE);
    const maxT = Math.max(DOCK_EDGE, window.innerHeight - (root.offsetHeight || (minimized ? 40 : 230)) - DOCK_EDGE);
    if (!spot) {
      root.style.right = `${Math.max(DOCK_EDGE, Math.min(DOCK_DEFAULT_RIGHT, maxR))}px`;
      root.style.top = `${Math.max(DOCK_EDGE, Math.min(DOCK_DEFAULT_TOP, maxT))}px`;
      root.style.bottom = "auto";
      return;
    }
    spot = {
      right: Math.max(DOCK_EDGE, Math.min(spot.right, maxR)),
      top: Math.max(DOCK_EDGE, Math.min(spot.top, maxT)),
    };
    root.style.right = `${spot.right}px`;
    root.style.top = `${spot.top}px`;
    root.style.bottom = "auto";
    controller.saveSpot?.(spot);
  };

  let drag = null;
  root.addEventListener("pointerdown", (e) => {
    if (e.target instanceof Element && e.target.closest("button")) {
      e.preventDefault();
      root.focus?.({ preventScroll: true });
      return;
    }
    if (e.target instanceof Element && e.target.closest(".t3-vc-caption")) {
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();
    root.focus?.({ preventScroll: true });
    const rect = root.getBoundingClientRect();
    drag = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      startRight: window.innerWidth - rect.right,
      startTop: rect.top,
      moved: false,
    };
    root.setPointerCapture?.(e.pointerId);
  });
  root.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.sx;
    const dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    root.classList.add("is-dragging");
    spot = { right: drag.startRight - dx, top: drag.startTop + dy };
    applySpot();
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    root.classList.remove("is-dragging");
    root.releasePointerCapture?.(e.pointerId);
    drag = null;
  };
  root.addEventListener("pointerup", endDrag);
  root.addEventListener("pointercancel", endDrag);
  root.addEventListener("dblclick", (e) => {
    if (e.target instanceof Element && e.target.closest("button, .t3-vc-caption")) return;
    spot = null;
    controller.saveSpot?.(null);
    applySpot();
  });
  root.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof Element && e.target.closest(".t3-vc-caption")) return;
    const st = controller.getState();
    if (e.key === "Escape" && st.phase === "error") {
      e.preventDefault();
      controller.dismiss();
      return;
    }
    if ((e.key === "m" || e.key === "M") && st.phase !== "error") {
      e.preventDefault();
      if (!e.repeat) controller.toggleMute();
      return;
    }
    const step = e.shiftKey ? 40 : 16;
    const dirs = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const delta = dirs[e.key];
    if (!delta) return;
    e.preventDefault();
    const rect = root.getBoundingClientRect();
    spot = {
      right: (spot?.right ?? window.innerWidth - rect.right) + delta[0],
      top: (spot?.top ?? rect.top) + delta[1],
    };
    applySpot();
  });

  const onResize = () => applySpot();
  window.addEventListener("resize", onResize);

  // Persistent Text nodes prevent childList MutationObserver churn across other T3 add-ons
  // and keep user text selection intact while captions stream.
  const header = document.createElement("div");
  header.className = "t3-vc-head";
  const dotEl = document.createElement("span");
  dotEl.className = "t3-vc-dot";
  dotEl.setAttribute("aria-hidden", "true");
  const titleWrap = document.createElement("div");
  titleWrap.className = "t3-vc-title-wrap";
  const titleEl = document.createElement("div");
  titleEl.className = "t3-vc-title";
  const titleText = document.createTextNode("");
  titleEl.append(titleText);
  const metaEl = document.createElement("div");
  metaEl.className = "t3-vc-meta";
  const metaText = document.createTextNode("");
  metaEl.append(metaText);
  titleWrap.append(titleEl, metaEl);

  const miniTimerEl = document.createElement("span");
  miniTimerEl.className = "t3-vc-mini-timer";
  miniTimerEl.hidden = true;
  const miniTimerText = document.createTextNode("");
  miniTimerEl.append(miniTimerText);

  const headActions = document.createElement("div");
  headActions.className = "t3-vc-head-actions";
  const backBtn = document.createElement("button");
  backBtn.type = "button";
  backBtn.className = "t3-vc-back";
  backBtn.title = "Return to the chat this call is in";
  backBtn.append(makeSvg(ICON_BACK, 13), document.createTextNode("Chat"));
  backBtn.addEventListener("click", () => controller.openPinnedThread());

  const minBtn = document.createElement("button");
  minBtn.type = "button";
  minBtn.className = "t3-vc-min";
  minBtn.setAttribute("aria-label", "Minimize voice call");
  minBtn.setAttribute("aria-expanded", "true");
  minBtn.title = "Minimize call dock";
  minBtn.append(makeSvg(ICON_MINIMIZE, 13));
  headActions.append(backBtn, minBtn);
  header.append(dotEl, titleWrap, miniTimerEl, headActions);

  const stage = document.createElement("div");
  stage.className = "t3-vc-stage";
  const canvas = document.createElement("canvas");
  canvas.className = "t3-vc-orb";
  canvas.setAttribute("aria-hidden", "true");
  const statusRow = document.createElement("div");
  statusRow.className = "t3-vc-status-row";
  const phaseEl = document.createElement("span");
  phaseEl.className = "t3-vc-phase";
  const phaseText = document.createTextNode("");
  phaseEl.append(phaseText);
  const timerEl = document.createElement("span");
  timerEl.className = "t3-vc-timer";
  const timerText = document.createTextNode("");
  timerEl.append(timerText);
  statusRow.append(phaseEl, timerEl);
  stage.append(canvas, statusRow);

  const captionEl = document.createElement("div");
  captionEl.className = "t3-vc-caption";
  captionEl.setAttribute("aria-live", "polite");
  const captionText = document.createTextNode("");
  captionEl.append(captionText);

  const controls = document.createElement("div");
  controls.className = "t3-vc-controls";

  const mkBtn = (cls, label, iconPaths, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `t3-vc-btn ${cls}`;
    b.setAttribute("aria-label", label);
    b.title = label;
    b.append(makeSvg(iconPaths, 16));
    b.addEventListener("click", onClick);
    return b;
  };

  const muteBtn = mkBtn("t3-vc-mute", "Mute microphone (M)", ICON_MIC, () => controller.toggleMute());
  const silenceBtn = mkBtn("t3-vc-silence", "Mute voice audio", ICON_VOL, () => controller.toggleSilence());
  const endBtn = mkBtn("t3-vc-end", "End voice call", ICON_PHONE_OFF, () => controller.end());
  const retryBtn = mkBtn("t3-vc-retry", "Retry voice call", ICON_RETRY, () => controller.retry());
  const closeBtn = mkBtn("t3-vc-close", "Dismiss", ICON_CLOSE, () => controller.dismiss());
  controls.append(muteBtn, silenceBtn, endBtn, retryBtn, closeBtn);

  root.append(header, stage, captionEl, controls);
  document.body.append(root);
  applySpot();

  const painter = createOrbPainter(
    canvas,
    () => controller.getState(),
    () => controller.getLevels(),
    () => minimized,
  );

  let lastMuted = null;
  let lastSilenced = null;
  let lastCaption = null;
  let lastMinimized = null;
  let lastWidth = root.offsetWidth || 0;
  let lastHeight = root.offsetHeight || 0;

  const syncMinimizedUi = () => {
    if (minimized === lastMinimized) return;
    lastMinimized = minimized;
    root.classList.toggle("is-minimized", minimized);
    minBtn.setAttribute("aria-expanded", String(!minimized));
    minBtn.setAttribute("aria-label", minimized ? "Expand voice call" : "Minimize voice call");
    minBtn.title = minimized ? "Expand call dock" : "Minimize call dock";
    minBtn.replaceChildren(makeSvg(minimized ? ICON_EXPAND : ICON_MINIMIZE, 13));
    if (minimized) {
      painter.pause();
    } else {
      captionEl.scrollTop = captionEl.scrollHeight || 0;
      painter.kick();
    }
    lastWidth = root.offsetWidth || 0;
    lastHeight = root.offsetHeight || 0;
    applySpot();
  };

  minBtn.addEventListener("click", () => {
    if (controller.getState().phase === "error") return;
    minimized = !minimized;
    syncMinimizedUi();
  });

  const render = () => {
    const st = controller.getState();
    const info = controller.getInfo();
    const isErr = st.phase === "error";
    const activeWarning = st.micWarning || st.warning;
    const isWarn = !isErr && Boolean(activeWarning);
    if (isErr && minimized) minimized = false;
    minBtn.hidden = isErr;
    syncMinimizedUi();

    if (root.dataset.phase !== st.phase) root.dataset.phase = st.phase;
    root.classList.toggle("is-muted", Boolean(st.muted));
    root.classList.toggle("has-warn", isWarn);
    const nextTitle = info.title || "Voice call";
    setTextNode(titleText, nextTitle);
    const statusTip = activeWarning || phaseLabel(st);
    const nextTitleTip = minimized && activeWarning ? `${nextTitle} — ${activeWarning}` : info.title || "";
    if (titleEl.title !== nextTitleTip) titleEl.title = nextTitleTip;
    if (dotEl.title !== statusTip) dotEl.title = statusTip;
    const metaParts = [];
    if (st.voice) metaParts.push(st.voice);
    if (info.project) metaParts.push(info.project);
    setTextNode(metaText, metaParts.join(" · ") || "ChatGPT Voice");

    backBtn.hidden = !info.away || !controller.canNavigateBack();
    setTextNode(phaseText, phaseLabel(st));
    const elapsed = st.startedAt && !isErr ? formatElapsed(Date.now() - st.startedAt) : "";
    setTextNode(timerText, elapsed);
    setTextNode(miniTimerText, elapsed);
    miniTimerEl.hidden = !elapsed;

    captionEl.classList.toggle("is-error", isErr);
    captionEl.classList.toggle("is-warn", isWarn);
    let nextCaption;
    if (isErr) {
      nextCaption = describeProblem(st.problem, st.detail);
    } else if (isWarn) {
      nextCaption = activeWarning;
    } else if (st.caption?.text) {
      nextCaption = `${st.caption.role === "user" ? "You: " : ""}${st.caption.text}`;
    } else if (st.phase === "connecting") {
      nextCaption = "Connecting to OpenAI Realtime…";
    } else {
      nextCaption = "Start speaking to talk with this chat.";
    }
    if (nextCaption !== lastCaption) {
      const nearBottom =
        (captionEl.scrollHeight || 0) - (captionEl.clientHeight || 0) - (captionEl.scrollTop || 0) <= 16;
      const continuing =
        typeof lastCaption === "string" && lastCaption.length > 0 && nextCaption.startsWith(lastCaption);
      if (continuing && typeof captionText.appendData === "function") {
        captionText.appendData(nextCaption.slice(lastCaption.length));
      } else {
        setTextNode(captionText, nextCaption);
      }
      lastCaption = nextCaption;
      if (nearBottom || !continuing) {
        captionEl.scrollTop = captionEl.scrollHeight || 0;
      }
    }
    const nextWidth = root.offsetWidth || 0;
    const nextHeight = root.offsetHeight || 0;
    if (nextWidth !== lastWidth || nextHeight !== lastHeight) {
      lastWidth = nextWidth;
      lastHeight = nextHeight;
      applySpot();
    }

    muteBtn.hidden = isErr;
    silenceBtn.hidden = isErr;
    endBtn.hidden = isErr;
    retryBtn.hidden = !isErr;
    closeBtn.hidden = !isErr;

    if (st.muted !== lastMuted) {
      lastMuted = st.muted;
      muteBtn.classList.toggle("is-off", st.muted);
      muteBtn.setAttribute("aria-pressed", String(st.muted));
      muteBtn.setAttribute("aria-label", st.muted ? "Unmute microphone" : "Mute microphone");
      muteBtn.title = st.muted ? "Unmute microphone (M)" : "Mute microphone (M)";
      muteBtn.replaceChildren(makeSvg(st.muted ? ICON_MIC_OFF : ICON_MIC, 16));
    }

    if (st.silenced !== lastSilenced) {
      lastSilenced = st.silenced;
      silenceBtn.classList.toggle("is-off", st.silenced);
      silenceBtn.setAttribute("aria-pressed", String(st.silenced));
      silenceBtn.setAttribute("aria-label", st.silenced ? "Unmute voice audio" : "Mute voice audio");
      silenceBtn.title = st.silenced ? "Unmute voice audio" : "Mute voice audio";
      silenceBtn.replaceChildren(makeSvg(st.silenced ? ICON_VOL_OFF : ICON_VOL, 16));
    }

    painter.kick();
  };

  const clock = setInterval(render, 1000);
  render();

  return {
    render,
    setMinimized(next) {
      if (controller.getState().phase === "error") return;
      minimized = Boolean(next);
      syncMinimizedUi();
    },
    isMinimized: () => minimized,
    pulse() {
      if (minimized) {
        minimized = false;
        syncMinimizedUi();
      }
      root.classList.remove("is-pulse");
      void root.offsetWidth;
      root.classList.add("is-pulse");
      root.focus?.({ preventScroll: true });
    },
    destroy() {
      clearInterval(clock);
      window.removeEventListener("resize", onResize);
      painter.destroy();
      root.remove();
    },
  };
}

// ---------------------------------------------------------------------------
// Host Wiring for T3 Code Nightly (ChatView + main + isolation)
// ---------------------------------------------------------------------------

const DRIVER_DISPLAY = {
  claudeAgent: "Claude",
  claudeagent: "Claude",
  claude: "Claude",
  codex: "Codex",
  antigravity: "Antigravity",
  cursor: "Cursor",
  copilot: "Copilot",
  githubcopilot: "Copilot",
};

function friendlyProviderName(provider) {
  if (!provider) return "Agent";
  const driver = provider.driverKind || provider.driver || "";
  if (DRIVER_DISPLAY[driver]) return DRIVER_DISPLAY[driver];
  const raw = String(provider.displayName || driver || "Agent");
  if (/^(personal|w1|w2|work\d*)$/i.test(raw.trim())) return DRIVER_DISPLAY[driver] || "Agent";
  return raw;
}

function isMachineUserMessage(m) {
  if (!m || m.role !== "user") return false;
  return Boolean(
    m.createdBy === "agent" ||
      m.delegatedCompletion ||
      m.notification ||
      m.senderThreadId ||
      m.scheduledTaskId ||
      m.kind === "notification" ||
      m.source === "agent",
  );
}

const redactedTextCache = new Map();

function redactCached(text) {
  if (typeof text !== "string" || !text) return "";
  const hit = redactedTextCache.get(text);
  if (hit !== undefined) return hit;
  const out = redactSecrets(text);
  if (redactedTextCache.size >= 256) {
    const firstKey = redactedTextCache.keys().next().value;
    redactedTextCache.delete(firstKey);
  }
  redactedTextCache.set(text, out);
  return out;
}

function formatMessageEntry(m) {
  if (!m || m.role === "system" || m.streaming || m.idleCompaction) return null;
  let text = String(m.text || "").trim();
  if (!text && Array.isArray(m.attachments) && m.attachments.length > 0) {
    const names = m.attachments
      .slice(0, 4)
      .map((a) => a?.name || a?.filename || a?.mimeType || a?.kind || "file")
      .join(", ");
    text = `[attached: ${names}]`;
  }
  if (!text) return null;
  return {
    id: m.id,
    role: m.role,
    kind: isMachineUserMessage(m) ? "update" : "message",
    text: redactCached(text),
  };
}

function extractCommandFailure(res) {
  const cause = res?.cause;
  const candidates = [];
  let unknown = false;
  if (Array.isArray(cause?.reasons)) {
    for (const r of cause.reasons) {
      if (!r || typeof r !== "object") continue;
      if (r._tag === "Fail" && r.error !== undefined) {
        candidates.push(r.error);
      } else if (r._tag === "Die") {
        // Match Nightly's x2t/cj: unexpected defects & interrupts leave dispatch outcome uncertain.
        unknown = true;
        if (r.defect !== undefined) candidates.push(r.defect);
      } else if (r._tag === "Interrupt") {
        unknown = true;
      }
    }
  }
  if (cause?.error !== undefined) candidates.push(cause.error);
  if (cause?.failure !== undefined) candidates.push(cause.failure);
  if (cause !== undefined) candidates.push(cause);

  let message = null;
  for (const err of candidates) {
    if (!err) continue;
    if (typeof err === "string") {
      if (!message) message = err;
      continue;
    }
    if (typeof err === "object") {
      if (
        err.outcomeUnknown === true ||
        err._tag === "EnvironmentRpcUnavailableError" ||
        err.name === "EnvironmentRpcUnavailableError" ||
        err._tag === "RpcClientError" ||
        err.name === "RpcClientError" ||
        (err.commandType === "message.dispatch" &&
          (!(err.cause instanceof Error) || err.cause.name === "OrchestratorDispatchError"))
      ) {
        unknown = true;
      }
      if (!message && typeof err.message === "string" && err.message) {
        message = err.message;
      }
    }
  }
  return { unknown, message };
}

export function createVoiceCallHost(bridge) {
  const {
    React,
    registry,
    threadDetails,
    threadShells,
    envState,
    serverConfig,
    composerDrafts,
    getFreshContext,
    clearFreshContext,
    runCommand,
    threadCommands,
    canOperate,
    newMessageId,
  } = bridge;

  const listeners = new Set();
  const emit = () => {
    for (const cb of listeners) cb();
  };

  let active = null; // { target, call, state, unsubs, overlay, away, title, project }
  let savedSpot = null;
  let retryLockUntil = 0;

  // Per-thread composer policy cache (updated by T3VoiceCallButton on render) & pending envMode map.
  const composerPolicyByKey = new Map();
  const pendingEnvModeByThread = new Map();
  const pinnedAdapterCounts = new Map();
  const wrappedEnvSetters = new WeakMap();

  const isThreadPinned = (tid) =>
    Boolean(tid && (active?.target.threadId === tid || (pinnedAdapterCounts.get(tid) || 0) > 0));

  const trackPendingEnvMode = (setter) => {
    if (typeof setter !== "function") return setter;
    const cached = wrappedEnvSetters.get(setter);
    if (cached) return cached;
    const wrapped = (next) => {
      if (next == null) {
        for (const tid of Array.from(pendingEnvModeByThread.keys())) {
          if (!isThreadPinned(tid)) pendingEnvModeByThread.delete(tid);
        }
      } else if (typeof next === "object" && typeof next.threadId === "string") {
        for (const tid of Array.from(pendingEnvModeByThread.keys())) {
          if (!isThreadPinned(tid) && tid !== next.threadId) pendingEnvModeByThread.delete(tid);
        }
        if (next.mode) pendingEnvModeByThread.set(next.threadId, next.mode);
        else pendingEnvModeByThread.delete(next.threadId);
      }
      emit();
      return setter(next);
    };
    wrappedEnvSetters.set(setter, wrapped);
    return wrapped;
  };

  const threadKey = (ref) => (ref ? `${ref.environmentId}\0${ref.threadId}` : "");
  const colonKey = (ref) => (ref ? `${ref.environmentId}:${ref.threadId}` : "");

  const isCallActive = () => Boolean(active && active.state.phase !== "error");

  const readProviderDisplay = (environmentId, selection) => {
    if (!selection) return "the agent chosen in this chat";
    const cfg = registry.get(serverConfig.configValueAtom(environmentId));
    const provider = cfg?.providers?.find((p) => p.instanceId === selection.instanceId);
    if (!provider) return selection.model || "this chat's agent";
    const model = provider.models?.find((m) => m.slug === selection.model);
    const providerName = friendlyProviderName(provider);
    return `${providerName}, model ${model?.name ?? selection.model}`;
  };

  const lookupProjectTitle = (environmentId, projectId, fallbackTitle) => {
    if (!projectId) return fallbackTitle || null;
    try {
      const title = globalThis.t3VoiceNav?.projectTitle?.(environmentId, projectId);
      if (title !== undefined) return title;
    } catch {}
    return fallbackTitle || null;
  };

  const isEnvironmentLive = (environmentId) => {
    try {
      return registry.get(envState.stateValueAtom(environmentId))?.status === "live";
    } catch {
      return false;
    }
  };

  const readComposerDraftFor = (ref) => {
    try {
      const state = composerDrafts?.getState?.();
      if (!state || typeof state.getComposerDraft !== "function") return null;
      return state.getComposerDraft(colonKey(ref)) || state.getComposerDraft(ref) || null;
    } catch {
      return null;
    }
  };

  const resolveComposerModelSelection = (draft, fallback, hasStarted = true) => {
    if (!draft || typeof draft !== "object") return fallback;
    // Match Nightly's Es(draft, hasStarted): on started threads, only apply composer draft model
    // overrides when the user explicitly changed them (modelSelectionExplicit === true).
    if (hasStarted && draft.modelSelectionExplicit === false) return fallback;
    if (draft.modelSelection && draft.modelSelection.model) {
      if (!hasStarted || draft.modelSelectionExplicit !== false) return draft.modelSelection;
    }
    if (
      draft.activeProvider &&
      draft.modelSelectionByProvider?.[draft.activeProvider] &&
      (!hasStarted || draft.modelSelectionExplicit === true)
    ) {
      return draft.modelSelectionByProvider[draft.activeProvider];
    }
    return fallback;
  };

  const sliceAfterFreshContext = (rawMessages, runs) => {
    if (!Array.isArray(rawMessages) || rawMessages.length === 0) return [];
    let startIdx = 0;
    for (let i = rawMessages.length - 1; i >= 0; i--) {
      if (rawMessages[i]?.freshContext === true) {
        startIdx = i;
        break;
      }
    }
    if (startIdx === 0 && Array.isArray(runs)) {
      const freshRun = runs.findLast((r) => r?.freshContext === true && !isUnstartedCancelledRun(r));
      if (freshRun) {
        const byRun = rawMessages.findIndex((m) => m?.runId && m.runId === freshRun.id);
        if (byRun > 0) {
          startIdx = byRun;
        } else {
          const boundaryTs = Date.parse(freshRun.requestedAt || freshRun.startedAt || "");
          if (!Number.isNaN(boundaryTs)) {
            const byTime = rawMessages.findIndex((m) => {
              const t = Date.parse(m?.createdAt || "");
              return !Number.isNaN(t) && t >= boundaryTs;
            });
            if (byTime > 0) startIdx = byTime;
          }
        }
      }
    }
    return startIdx > 0 ? rawMessages.slice(startIdx) : rawMessages;
  };

  const createPinnedChatAdapter = (target) => {
    const ref = { environmentId: target.environmentId, threadId: target.threadId };
    const threadAtom = threadDetails.threadAtom(ref);
    const pendingAtom = threadDetails.pendingRequestsAtom(ref);
    const statusAtom = typeof threadDetails.statusAtom === "function" ? threadDetails.statusAtom(ref) : null;
    const envAtom = typeof envState?.stateValueAtom === "function" ? envState.stateValueAtom(ref.environmentId) : null;
    let lastSnapshot = null;

    const buildSnapshot = () => {
      const detail = registry.get(threadAtom);
      const projection = detail?.projection ?? null;
      const pendingVal = registry.get(pendingAtom);
      if (!projection) {
        return (
          lastSnapshot || {
            title: redactSecrets(target.title || "Chat"),
            agent: target.agent || "this chat's agent",
            project: target.project ?? null,
            branch: null,
            activity: [],
            busy: false,
            runBusy: false,
            backgroundBusy: false,
            waitingOnHelpers: false,
            hasStreamingAssistant: false,
            freshCleared: false,
            queueHeld: false,
            waitingFor: null,
            ended: null,
            messages: [],
          }
        );
      }
      const pending = classifyPendingRequests(pendingVal, projection);
      const runs = projection.runs || [];
      const queueHeld = runs.some(isHeldQueuedRun);
      const runBusy = runs.some((r) => ACTIVE_RUN.has(r?.status) && !isHeldQueuedRun(r));
      const activeHelpers = countActiveSubagents(projection);
      const pendingBg = countPendingBackgroundTasks(projection);
      const backgroundBusy = activeHelpers.length > 0 || pendingBg > 0;
      const busy = runBusy || backgroundBusy;
      const waitingOnHelpers = !runBusy && backgroundBusy;
      const lastExecuted = findLastExecutedRun(projection);
      const lastRun = lastExecuted?.status ?? null;
      const lastCompletedRun = runs.findLast((r) => r?.status === "completed");
      const lastCompletedRunId = lastCompletedRun?.id ?? null;
      const project = lookupProjectTitle(
        ref.environmentId,
        projection.thread?.projectId,
        target.project,
      );
      const freshStamp = typeof getFreshContext === "function" ? getFreshContext(colonKey(ref)) : undefined;
      const freshCleared = freshStamp !== undefined;
      const rawMessages = projection.messages || [];
      const hasStarted = runs.length > 0 || rawMessages.length > 0;
      const draft = readComposerDraftFor(ref);
      const effectiveModelSelection = resolveComposerModelSelection(
        draft,
        projection.thread?.modelSelection,
        hasStarted,
      );
      const visibleRawMessages = freshCleared ? [] : sliceAfterFreshContext(rawMessages, runs);
      const hasStreamingAssistant = visibleRawMessages.some(
        (m) => m?.role === "assistant" && m.streaming === true,
      );
      // Only format the tail window actually used by voice context (+ latest assistant reply if older)
      // so streaming updates in long chats stay sub-millisecond.
      let tailRaw = visibleRawMessages;
      if (visibleRawMessages.length > HISTORY_MESSAGES) {
        const start = visibleRawMessages.length - HISTORY_MESSAGES;
        tailRaw = visibleRawMessages.slice(start);
        if (!tailRaw.some((m) => m?.role === "assistant" && !m.streaming)) {
          for (let i = start - 1; i >= 0; i--) {
            if (visibleRawMessages[i]?.role === "assistant" && !visibleRawMessages[i].streaming) {
              tailRaw = [visibleRawMessages[i], ...tailRaw];
              break;
            }
          }
        }
      }
      const messages = tailRaw.flatMap((m) => {
        const formatted = formatMessageEntry(m);
        return formatted ? [formatted] : [];
      });

      if (rawMessages.length > 0 || projection.thread?.worktreePath) {
        pendingEnvModeByThread.delete(ref.threadId);
      }

      lastSnapshot = {
        title: redactSecrets(projection.thread?.title || target.title || "Chat"),
        agent: readProviderDisplay(ref.environmentId, effectiveModelSelection),
        project,
        branch: projection.thread?.branch ? redactSecrets(projection.thread.branch) : null,
        activity: freshCleared ? [] : describeActivity(projection),
        busy,
        runBusy,
        backgroundBusy,
        waitingOnHelpers,
        hasStreamingAssistant,
        freshCleared,
        queueHeld,
        waitingFor: pending.waitingFor,
        ended: lastRun === "failed" ? "failed" : STOPPED_RUN.has(lastRun || "") ? "stopped" : null,
        lastCompletedRunId,
        messages,
      };
      return lastSnapshot;
    };

    return {
      read: buildSnapshot,
      subscribe(listener) {
        pinnedAdapterCounts.set(ref.threadId, (pinnedAdapterCounts.get(ref.threadId) || 0) + 1);
        const unsubs = [
          registry.subscribe(threadAtom, listener),
          registry.subscribe(pendingAtom, listener),
        ];
        if (statusAtom) unsubs.push(registry.subscribe(statusAtom, listener));
        if (envAtom) unsubs.push(registry.subscribe(envAtom, listener));
        let disposed = false;
        return () => {
          if (!disposed) {
            disposed = true;
            const n = (pinnedAdapterCounts.get(ref.threadId) || 1) - 1;
            if (n <= 0) pinnedAdapterCounts.delete(ref.threadId);
            else pinnedAdapterCounts.set(ref.threadId, n);
          }
          for (const u of unsubs) {
            try { u(); } catch {}
          }
        };
      },
      async send(text) {
        const validateSendGate = () => {
          if (!isEnvironmentLive(ref.environmentId)) {
            return { error: "Nothing was sent: this chat's environment is not connected right now." };
          }
          if (!canOperate(ref.environmentId, "orchestration:operate")) {
            return { error: "Nothing was sent: you do not have permission to send messages in this chat." };
          }
          const statusVal = statusAtom ? registry.get(statusAtom) : null;
          if (statusVal === "deleted" || statusVal?.status === "deleted") {
            return { error: "Nothing was sent: this chat was deleted." };
          }
          const projection = registry.get(threadAtom)?.projection ?? null;
          const pendingVal = registry.get(pendingAtom);
          const pending = classifyPendingRequests(pendingVal, projection);
          if (!projection) {
            return { error: "Nothing was sent: the chat state is not loaded right now." };
          }
          const threadMeta = projection.thread || {};
          if (threadMeta.deletedAt != null) {
            return { error: "Nothing was sent: this chat was deleted." };
          }
          if (threadMeta.archivedAt != null) {
            return { error: "Nothing was sent: this chat is archived." };
          }
          if (threadMeta.handoff?.state === "departing" || threadMeta.handoff?.state === "departed") {
            return { error: "Nothing was sent: this chat is being moved to another machine." };
          }
          if (
            (projection.messages || []).length === 0 &&
            !threadMeta.worktreePath &&
            pendingEnvModeByThread.get(ref.threadId) === "worktree"
          ) {
            return {
              error:
                "Nothing was sent: this new chat is set to open a new worktree, so send its first message on screen.",
            };
          }
          if (pending.blocked) {
            if (pending.waitingFor === "answer") {
              return { error: "Nothing was sent. Waiting for the user to answer a question on screen." };
            }
            if (pending.waitingFor === "secret") {
              return { error: "Nothing was sent. Waiting for the user to enter a secret on screen." };
            }
            if (pending.waitingFor === "link") {
              return { error: "Nothing was sent. Waiting for the user to respond to a link prompt on screen." };
            }
            if (pending.waitingFor === "approval") {
              return { error: "Nothing was sent. Waiting for the user to approve something on screen." };
            }
            return { error: "Nothing was sent: could not verify pending requests for this chat." };
          }
          return { projection, threadMeta };
        };

        const initialGate = validateSendGate();
        if (initialGate.error) return initialGate.error;
        let { projection, threadMeta } = initialGate;

        // Honor pending composer permission / mode / provider overrides before sending!
        const draft = readComposerDraftFor(ref);
        let awaitedModeChange = false;
        if (
          draft?.runtimeMode &&
          draft.runtimeMode !== threadMeta.runtimeMode &&
          threadCommands.setRuntimeMode
        ) {
          awaitedModeChange = true;
          const modeRes = await runCommand(
            registry,
            threadCommands.setRuntimeMode,
            {
              environmentId: ref.environmentId,
              input: {
                threadId: ref.threadId,
                runtimeMode: draft.runtimeMode,
                createdAt: new Date().toISOString(),
              },
            },
            { reportFailure: false },
          );
          if (!modeRes || modeRes._tag === "Failure") {
            return "Nothing was sent: could not apply the updated permission mode on this chat.";
          }
        }
        if (
          draft?.interactionMode &&
          draft.interactionMode !== threadMeta.interactionMode &&
          threadCommands.setInteractionMode
        ) {
          awaitedModeChange = true;
          const imRes = await runCommand(
            registry,
            threadCommands.setInteractionMode,
            {
              environmentId: ref.environmentId,
              input: {
                threadId: ref.threadId,
                interactionMode: draft.interactionMode,
                createdAt: new Date().toISOString(),
              },
            },
            { reportFailure: false },
          );
          if (!imRes || imRes._tag === "Failure") {
            return "Nothing was sent: could not apply the updated interaction mode on this chat.";
          }
        }

        // Revalidate all safety gates after awaiting mode commands so newly arrived approvals/disconnects block cleanly.
        if (awaitedModeChange) {
          const recheck = validateSendGate();
          if (recheck.error) return recheck.error;
          projection = recheck.projection;
          threadMeta = recheck.threadMeta;
        }

        const runs = projection.runs || [];
        const hasStarted = runs.length > 0 || (projection.messages || []).length > 0;
        const modelSelection = resolveComposerModelSelection(draft, threadMeta.modelSelection, hasStarted);
        const freshKey = colonKey(ref);
        const freshStamp = typeof getFreshContext === "function" ? getFreshContext(freshKey) : undefined;
        const freshContext = freshStamp !== undefined;

        const activeRun = runs.findLast((r) => INTERRUPTIBLE_RUN.has(r?.status));
        const runBusy = Boolean(activeRun);
        const policy = composerPolicyByKey.get(threadKey(ref)) || { followUpBehavior: "steer", canSteer: true };
        const willQueue =
          runBusy &&
          (freshContext ||
            policy.followUpBehavior === "queue" ||
            policy.canSteer === false ||
            activeRun?.status !== "running");
        const dispatchMode = !runBusy
          ? "auto"
          : freshContext || policy.followUpBehavior === "queue" || policy.canSteer === false
            ? "queue"
            : activeRun?.status === "running"
              ? "steer"
              : "auto";

        const res = await runCommand(
          registry,
          threadCommands.startTurn,
          {
            environmentId: ref.environmentId,
            input: {
              threadId: ref.threadId,
              message: {
                messageId: newMessageId(),
                role: "user",
                text,
                attachments: [],
              },
              ...(modelSelection ? { modelSelection } : {}),
              ...(freshContext ? { freshContext: true } : {}),
              waitForSession: true,
              dispatchMode,
              resendAfterSocketLoss: false,
            },
          },
          { reportFailure: false },
        );
        if (!res || res._tag === "Failure") {
          const failure = extractCommandFailure(res);
          if (failure.unknown) {
            return "The message timed out and T3 could not confirm whether it arrived. Check the chat on screen before repeating it.";
          }
          throw new Error(failure.message || "T3 rejected sending the message.");
        }
        if (freshContext && typeof clearFreshContext === "function") {
          try { clearFreshContext(freshKey, freshStamp); } catch {}
        }
        if (willQueue) {
          return "Queued in this chat. It will run next.";
        }
        if (runBusy) {
          return "Sent to the running chat.";
        }
        return "Started, not finished yet. The result will be reported to you when it is.";
      },
      async stop() {
        if (!isEnvironmentLive(ref.environmentId)) {
          return "Nothing was stopped: this chat's environment is not connected.";
        }
        if (!canOperate(ref.environmentId, "orchestration:operate")) {
          return "Nothing was stopped: you do not have permission to operate this chat.";
        }
        const projection = registry.get(threadAtom)?.projection ?? null;
        if (!projection) {
          return "Nothing was stopped: the chat state is not loaded right now.";
        }
        const runs = projection.runs || [];
        const activeRunId = findActiveRunId(projection);
        const hasUnheldQueued = runs.some((r) => r?.status === "queued" && !isHeldQueuedRun(r));
        const hasHelpers = countActiveSubagents(projection).length > 0;
        const hasBgTasks = countAnyPendingBackgroundTasks(projection) > 0;
        if (!activeRunId && !hasUnheldQueued && !hasHelpers && !hasBgTasks) {
          return "Nothing was running, so nothing was stopped.";
        }
        // Omit runId so Nightly dispatches thread.stop, stopping active runs AND running helpers/background tasks.
        const res = await runCommand(
          registry,
          threadCommands.interruptTurn,
          {
            environmentId: ref.environmentId,
            input: { threadId: ref.threadId },
          },
          { reportFailure: false },
        );
        if (!res || res._tag === "Failure") {
          const failure = extractCommandFailure(res);
          throw new Error(failure.message || "Could not stop the active work.");
        }
        const hasAnyQueued = runs.some((r) => r?.status === "queued");
        return hasAnyQueued
          ? "Asked the chat to stop. Queued messages are held until resumed."
          : "Asked the chat to stop.";
      },
    };
  };

  const pauseCompetingAudio = () => {
    try {
      bridge.stopReadAloud?.();
    } catch {}
    try {
      for (const el of document.querySelectorAll("audio")) {
        if (el.dataset?.t3VoiceCallAudio === "1") continue;
        if (!el.paused) el.pause();
      }
    } catch {}
  };

  const destroyActive = () => {
    if (!active) return;
    const prev = active;
    active = null;
    try { prev.call?.end(); } catch {}
    for (const u of prev.unsubs) {
      try { u(); } catch {}
    }
    prev.overlay?.destroy();
    emit();
  };

  const anyRecordingActive = () =>
    Boolean(
      bridge.isRecordingActive?.() ||
        globalThis.t3NativeSpeechBusy?.() ||
        globalThis.t3SettingsMicTestActive,
    );

  const startCall = (target, opts = {}) => {
    if (anyRecordingActive()) {
      bridge.notify?.("Finish the current voice recording before starting a voice call.");
      return;
    }
    if (active) {
      if (active.state.phase === "error") {
        destroyActive();
      } else if (threadKey(active.target) === threadKey(target)) {
        active.overlay?.pulse();
        return;
      } else {
        bridge.notify?.("End your current voice call before starting another one.");
        active.overlay?.pulse();
        return;
      }
    }

    pauseCompetingAudio();

    const pinned = {
      environmentId: target.environmentId,
      threadId: target.threadId,
      title: target.title || "Chat",
      project: target.project ?? null,
      agent: target.agent ?? null,
    };
    const chat = createPinnedChatAdapter(pinned);
    const unsubs = [];

    const initMuted = Boolean(opts.initialMuted);
    const initSilenced = Boolean(opts.initialSilenced);
    const entry = {
      target: pinned,
      call: null,
      state: { ...INITIAL_CALL_STATE, muted: initMuted, silenced: initSilenced },
      unsubs,
      overlay: null,
      away: false,
      title: pinned.title,
      project: pinned.project,
    };
    active = entry;

    const computeAway = () => {
      const nav = globalThis.t3VoiceNav;
      if (typeof nav?.isVisible === "function") {
        return !nav.isVisible(pinned);
      }
      const curKey = nav?.currentKey?.();
      return Boolean(curKey !== undefined && curKey !== threadKey(pinned));
    };

    const refreshAway = () => {
      if (active !== entry) return;
      entry.away = computeAway();
      entry.overlay?.render();
    };

    const refreshFromChat = () => {
      if (active !== entry) return;
      const snap = chat.read();
      entry.title = snap.title || entry.title;
      entry.project = snap.project ?? entry.project;
      entry.away = computeAway();
      entry.overlay?.render();
    };

    if (typeof globalThis.t3VoiceNav?.subscribeRoute === "function") {
      unsubs.push(globalThis.t3VoiceNav.subscribeRoute(refreshAway));
    }
    unsubs.push(chat.subscribe(refreshFromChat));

    const overlay = createDockOverlay({
      getState: () => entry.state,
      getLevels: () => entry.call?.levels || { heard: 0, spoken: 0 },
      getInfo: () => ({ title: entry.title, project: entry.project, away: entry.away }),
      getInitialSpot: () => (savedSpot ? { ...savedSpot } : null),
      saveSpot: (nextSpot) => {
        savedSpot = nextSpot ? { ...nextSpot } : null;
      },
      canNavigateBack: () => typeof globalThis.t3VoiceNav?.openThread === "function",
      openPinnedThread: () => globalThis.t3VoiceNav?.openThread?.(pinned),
      toggleMute: () => entry.call?.setMuted(!entry.state.muted),
      toggleSilence: () => entry.call?.setSilenced(!entry.state.silenced),
      end: () => destroyActive(),
      dismiss: () => destroyActive(),
      retry: () => {
        const nowTs = Date.now();
        if (nowTs < retryLockUntil) return;
        retryLockUntil = nowTs + 600;
        if (anyRecordingActive()) {
          bridge.notify?.("Finish the current voice recording before starting a voice call.");
          return;
        }
        const retryTarget = { ...pinned };
        const keepMuted = entry.state.muted;
        const keepSilenced = entry.state.silenced;
        destroyActive();
        startCall(retryTarget, { initialMuted: keepMuted, initialSilenced: keepSilenced });
      },
    });
    entry.overlay = overlay;

    entry.call = startVoiceCallEngine({
      chat,
      watchRoute: bridge.watchAstraRoute,
      astraInputs: bridge.astraInputs,
      getPreferredMicId: bridge.getPreferredMicId,
      initialMuted: initMuted,
      initialSilenced: initSilenced,
      onState(next) {
        if (active !== entry) return;
        entry.state = next;
        entry.overlay?.render();
        emit();
      },
    });

    refreshFromChat();
    emit();
  };

  globalThis.t3VoiceCall = {
    isActive: isCallActive,
    stop: destroyActive,
    notifyBlocked: () => bridge.notify?.("End the active voice call first."),
    getState: () => active?.state ?? null,
    getPinnedThread: () => (active ? { ...active.target } : null),
  };

  let lastNavRouteKey = null;
  const syncPendingEnvModeOnRoute = () => {
    const curKey = globalThis.t3VoiceNav?.currentKey?.() ?? null;
    if (curKey !== lastNavRouteKey) {
      lastNavRouteKey = curKey;
      if (pendingEnvModeByThread.size > 0) {
        const curTid = curKey ? curKey.split("\0")[1] : null;
        for (const tid of Array.from(pendingEnvModeByThread.keys())) {
          if (tid !== curTid && !isThreadPinned(tid)) pendingEnvModeByThread.delete(tid);
        }
      }
    }
    emit();
  };

  let navUnsubRouteSync = null;
  const attachNavSync = () => {
    if (navUnsubRouteSync) return;
    if (typeof globalThis.t3VoiceNav?.subscribeRoute === "function") {
      lastNavRouteKey = globalThis.t3VoiceNav.currentKey?.() ?? null;
      navUnsubRouteSync = globalThis.t3VoiceNav.subscribeRoute(syncPendingEnvModeOnRoute);
    }
  };
  attachNavSync();

  globalThis.__t3VoiceNavReady = () => {
    attachNavSync();
    emit();
  };
  globalThis.__t3SettingsMicTestChanged = emit;

  const guardNativeSpeech = (speech) => {
    if (!speech || typeof speech !== "object") return speech;
    if (typeof speech.start === "function" && !speech.start.__t3VoiceGuarded) {
      const origStart = speech.start;
      const wrapped = (...args) => {
        if (isCallActive()) {
          bridge.notify?.("End the active voice call first.");
          return Promise.resolve();
        }
        return origStart.apply(speech, args);
      };
      wrapped.__t3VoiceGuarded = true;
      speech.start = wrapped;
    }
    if (typeof speech.prewarm === "function" && !speech.prewarm.__t3VoiceGuarded) {
      const origPrewarm = speech.prewarm;
      const wrappedPrewarm = (...args) => {
        if (isCallActive()) return;
        return origPrewarm.apply(speech, args);
      };
      wrappedPrewarm.__t3VoiceGuarded = true;
      speech.prewarm = wrappedPrewarm;
    }
    return speech;
  };

  if (typeof document !== "undefined" && !globalThis.__t3VoiceCallClickGuard) {
    globalThis.__t3VoiceCallClickGuard = true;
    document.addEventListener(
      "click",
      (event) => {
        if (!isCallActive()) return;
        const target =
          event.target instanceof Element
            ? event.target.closest(
                'button[aria-label="Start voice input"],button[aria-label="Record audio"],button[aria-label="Record again"],button[aria-label="Retry transcription"]',
              )
            : null;
        if (!target) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        bridge.notify?.("End the active voice call first.");
      },
      true,
    );
    // Capture-phase DOM audio guard: prevents competing audio elements (Settings voice preview,
    // timeline audio players) from playing on top of an active live Voice Call.
    document.addEventListener(
      "play",
      (event) => {
        if (!isCallActive()) return;
        const el = event.target;
        if (el && el.tagName === "AUDIO" && el.dataset?.t3VoiceCallAudio !== "1") {
          try { el.pause(); } catch {}
          bridge.notify?.("End the active voice call first.");
        }
      },
      true,
    );
  }

  const getButtonSnapshot = () => {
    const routeKind = globalThis.t3VoiceNav?.currentRouteKind?.() ?? "";
    const curKey = globalThis.t3VoiceNav?.currentKey?.() ?? "";
    const recording = anyRecordingActive() ? "1" : "0";
    const wtKeys = Array.from(pendingEnvModeByThread.entries())
      .filter(([, m]) => m === "worktree")
      .map(([tid]) => tid)
      .sort()
      .join(",");
    const callPart =
      !active || active.state.phase === "error"
        ? ""
        : `${threadKey(active.target)}:${active.state.phase}`;
    return `${callPart}|${routeKind}|${curKey}|${recording}|${wtKeys}`;
  };

  const subscribeButton = (cb) => {
    listeners.add(cb);
    const unsubs = [];
    if (typeof globalThis.t3VoiceNav?.subscribeRoute === "function") {
      unsubs.push(globalThis.t3VoiceNav.subscribeRoute(cb));
    }
    if (typeof bridge.subscribeAstra === "function") {
      unsubs.push(bridge.subscribeAstra(cb));
    }
    if (typeof globalThis.t3SubscribeNativeSpeech === "function") {
      unsubs.push(globalThis.t3SubscribeNativeSpeech(cb));
    }
    return () => {
      listeners.delete(cb);
      for (const u of unsubs) {
        try { u?.(); } catch {}
      }
    };
  };

  function T3VoiceCallButton(props) {
    const ownerWin = typeof bridge.useOwnerWindow === "function" ? bridge.useOwnerWindow() : globalThis;
    const snapStr = React.useSyncExternalStore(subscribeButton, getButtonSnapshot);
    if ((ownerWin && ownerWin !== globalThis) || Boolean(ownerWin?.opener) || Boolean(globalThis.opener)) {
      return null;
    }

    const [status, liveRouteKind, curKey, recFlag] = snapStr.split("|");
    const myKey = props.threadId ? `${props.environmentId}\0${props.threadId}` : "";
    if (myKey) {
      composerPolicyByKey.set(myKey, {
        followUpBehavior: props.followUpBehavior || "steer",
        canSteer: props.canSteer !== false,
      });
    }

    const promotedToServer = Boolean(myKey && liveRouteKind === "server" && curKey === myKey);
    const isServer = (props.routeKind === "server" || promotedToServer) && Boolean(props.threadId);
    const key = isServer ? myKey : "";
    const activeHere = Boolean(isServer && status && status.startsWith(`${key}:`));
    const activeElsewhere = Boolean(status && !activeHere);
    const busyRecording = Boolean(props.speechActive || recFlag === "1");

    // Check thread shell metadata when available (archived / deleted / departing / 0-msg pending worktree).
    let shellBlocked = false;
    let pendingWorktreeBlocked = false;
    if (isServer && threadShells && typeof threadShells.threadShellAtom === "function") {
      try {
        const sh = registry.get(
          threadShells.threadShellAtom({ environmentId: props.environmentId, threadId: props.threadId }),
        );
        if (
          sh &&
          (sh.archivedAt != null ||
            sh.deletedAt != null ||
            sh.handoff?.state === "departing" ||
            sh.handoff?.state === "departed")
        ) {
          shellBlocked = true;
        }
        if (
          pendingEnvModeByThread.get(props.threadId) === "worktree" &&
          (!sh || ((sh.itemCount ?? 0) === 0 && !sh.worktreePath))
        ) {
          pendingWorktreeBlocked = true;
        }
      } catch {}
    } else if (isServer && pendingEnvModeByThread.get(props.threadId) === "worktree") {
      pendingWorktreeBlocked = true;
    }

    // Always allow clicking an active call button on this chat to focus the dock, even on transient hiccups.
    const disabled = activeHere
      ? false
      : !isServer ||
        !props.canOperate ||
        Boolean(props.unavailable) ||
        Boolean(props.sendDisabledReason) ||
        Boolean(props.isPreparingWorktree) ||
        pendingWorktreeBlocked ||
        shellBlocked ||
        busyRecording ||
        activeElsewhere;

    let label = "Voice call";
    if (activeHere) label = "Voice call active — focus call controls";
    else if (!isServer) label = "Send a first message to start a voice call";
    else if (props.isPreparingWorktree) label = "Wait for worktree setup to finish";
    else if (pendingWorktreeBlocked) label = "Send the first message on screen to create the new worktree";
    else if (shellBlocked || !props.canOperate || props.unavailable || props.sendDisabledReason) {
      label =
        typeof props.sendDisabledReason === "string" && props.sendDisabledReason
          ? props.sendDisabledReason
          : "Voice call unavailable for this chat";
    } else if (busyRecording) label = "Finish voice recording before starting a call";
    else if (activeElsewhere) label = "Another voice call is active";

    const h = React.createElement;
    return h(
      "button",
      {
        type: "button",
        className: `t3-vc-trigger${activeHere ? " is-live" : ""}`,
        "aria-label": "Voice call",
        "aria-pressed": activeHere ? "true" : "false",
        title: label,
        disabled,
        onPointerDown: (e) => e.preventDefault(),
        onClick: () => {
          if (disabled) return;
          startCall({
            environmentId: props.environmentId,
            threadId: props.threadId,
            title: props.title || "Chat",
          });
        },
      },
      h(
        "svg",
        {
          viewBox: "0 0 24 24",
          width: 16,
          height: 16,
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.9,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
        },
        h("path", {
          d: "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z",
        }),
        h("path", { d: "M14.5 4.5a5 5 0 0 1 5 5" }),
        h("path", { d: "M14.5 8.5a1.5 1.5 0 0 1 1.5 1.5" }),
      ),
    );
  }

  return {
    T3VoiceCallButton,
    guardNativeSpeech,
    trackPendingEnvMode,
    startCall,
    endCall: destroyActive,
    createPinnedChatAdapter,
  };
}
