// Shared by the sidebar (even before a chat opens) and the Agent Dock.
const t3AgentShells = (() => {
  const LIVE = new Set(['pending', 'running', 'waiting']);
  const isBatchLauncher = a => typeof a?.title === 'string' && /^(?:Subagent:\s*)?Batch Launcher\b/i.test(a.title.trim());

  function shellStatus(s) {
    if (s.pendingRuntimeRequest) return 'waiting';
    const st = s.activityRunStatus ?? s.status;
    if (st === 'starting' || st === 'running' || st === 'queued' || st === 'pending' || (s.activeRunId && st !== 'waiting')) {
      return 'running';
    }
    if (st === 'waiting') return 'waiting';
    if (st === 'failed' || s.lastError) return 'failed';
    if (st === 'cancelled' || st === 'interrupted') return st;
    if (st === 'idle' || st === 'completed') {
      return s.latestRunId === null && !s.latestRunCompletedAt && !s.activeRunId ? 'pending' : 'completed';
    }
    return st || 'running';
  }

  function childrenByParent(shells) {
    const byParent = new Map();
    for (const s of shells) {
      const pid = s?.lineage?.parentThreadId;
      if (!pid || s.lineage?.relationshipToParent !== 'subagent' || s.lineage?.sideChat === true) continue;
      const bucket = byParent.get(pid);
      if (bucket) bucket.push(s);
      else byParent.set(pid, [s]);
    }
    return byParent;
  }

  // The server counts direct agents, including a waiting launcher. Replace
  // just its slot with its running workers. Keep any linked or not-yet-loaded
  // agents in the total and never expand ordinary nested tasks.
  function sidebarCount(thread, shells) {
    let count = thread.runningSubagentCount ?? 0;
    if (!count || !shells?.length) return count;
    const children = childrenByParent(shells);
    for (const agent of children.get(thread.id) ?? []) {
      const status = shellStatus(agent);
      const workers = isBatchLauncher(agent) && children.get(agent.id);
      if (workers && (LIVE.has(status) || agent.runningSubagentCount > 0)) {
        count--;
        for (const worker of workers) {
          const state = shellStatus(worker);
          if (state === 'running' || state === 'pending') count++;
        }
      } else if (status === 'waiting') count--;
    }
    return Math.max(0, count);
  }

  return { LIVE, isBatchLauncher, shellStatus, childrenByParent, sidebarCount };
})();

// Keeps agent activity in the message box, so the thoughts between agent
// updates can merge in the chat: one provider logo each, with a badge for how
// many are running, then the total. A click opens a menu of them. Loaded inside T3's own
// timeline module by agent_dock.py. Without the logos in ChatView, nothing hides.
globalThis.t3AgentDock = (() => {
  const { LIVE, isBatchLauncher, shellStatus, childrenByParent } = t3AgentShells;
  const FAILED = new Set(['failed']);
  const STOPPED = new Set(['cancelled', 'interrupted']);
  const EMPTY = Object.freeze({ agents: [], requests: undefined });
  const NONE = Object.assign(new Set(), { same: () => false });
  const threads = new Map();
  const summaries = new Map();
  const openers = new Map();
  const lists = new Map(); // thread key -> which menu is open: 'all', or a provider or group
  const listeners = new Set();

  const agentOf = (entry) =>
    entry.kind === 'event' && entry.projectedItem.item.type === 'subagent' ? entry.projectedItem.item : null;

  // Completion notices for agents. Other notices (shells, monitors) stay in the chat.
  function noticeOf(entry) {
    if (entry.kind !== 'work' || entry.entry.itemType !== 'notification') return null;
    const item = entry.entry.projectedItem?.item;
    const kind = item?.type === 'notification' ? item.source?.kind : null;
    return kind === 'delegated_task' || kind === 'subagent' ? item : null;
  }

  // Steering a running turn does not start a new one.
  const startsTurn = (entry) =>
    entry.kind === 'message' && entry.message.role === 'user' &&
    entry.message.inputIntent !== 'steer' && entry.message.inputIntent !== 'promoted_queued_to_steer';

  function needsUser(agent, requests) {
    return agent.status === 'waiting' || Boolean(agent.childThreadId && requests?.has(agent.childThreadId));
  }

  // A long, steered conversation can span many runs and the loaded page
  // may not contain a user message. Never infer the run from the page edge.
  function collect(entries, requests, runId) {
    const start = entries.findLastIndex(startsTurn);
    const agents = new Map();
    entries.forEach((entry, index) => {
      const agent = agentOf(entry);
      if (!agent) return;
      if (LIVE.has(agent.status) || (runId ? agent.runId === runId : start >= 0 && index > start)) {
        agents.set(agent.subagentId, agent);
      }
    });
    return { agents: [...agents.values()], requests, runId };
  }

  const notify = () => listeners.forEach((fn) => fn());
  function sync(environmentId, threadId, shell, agents, requests, shells) {
    if (!threadId) return;
    const key = `${environmentId}:${threadId}`;
    if (shell?.id !== threadId || !Number.isInteger(shell.runningSubagentCount)) {
      if (summaries.delete(key)) notify();
      return;
    }
    const count = shell.runningSubagentCount;
    const runId = shell.latestRun?.runId;
    const childShells = Array.isArray(shells) ? shells : [];
    const old = summaries.get(key);
    // A completed provider run may still be waiting for its children. Keep
    // the snapshot stable so timer ticks do not rebuild the transcript.
    const tasks = (shell.pendingBackgroundTasks ?? []).filter(t =>
      !t.taskId?.startsWith('pull-request-watch:') && (t.kind !== 'monitor' || t.awaited));
    const blocked = !!shell.waitingForInput, threadWait = !!shell.blockedOnThreadWait;
    const same = old && old.count === count && old.pending.blocked === blocked && old.pending.threadWait === threadWait &&
      old.pending.tasks.length === tasks.length && tasks.every((task, i) =>
        task.taskId === old.pending.tasks[i].taskId && task.runId === old.pending.tasks[i].runId);
    const pending = same ? old.pending : {agents:count > 0, blocked, threadWait, tasks};
    if (same && old.runId === runId && old.requests === requests && old.agents.length === agents.length &&
        agents.every((agent, i) => agent === old.agents[i]) &&
        old.shells.length === childShells.length && childShells.every((item, i) => item === old.shells[i])) return;
    summaries.set(key, { threadId, count, runId, agents, requests, pending, shells: childShells });
    notify();
  }

  const driverFromInstance = (id) => {
    if (typeof id !== 'string' || !id) return 'agent';
    return /^(?:codex|claudeAgent|antigravity|cursor|opencode|githubCopilot|fx|kiro|muse|pi)(?=_|$)/.exec(id)?.[0]
      || id.split('_')[0] || 'agent';
  };

  function shellToAgent(shell, launcher, parentThreadId) {
    const status = shellStatus(shell);
    const live = LIVE.has(status);
    return {
      type: 'subagent',
      id: shell.id,
      subagentId: shell.id,
      threadId: parentThreadId ?? launcher.threadId,
      childThreadId: shell.id,
      runId: launcher.runId ?? null,
      origin: 'app_owned',
      providerInstanceId: shell.providerInstanceId ?? null,
      driver: driverFromInstance(shell.providerInstanceId),
      modelSelection: shell.modelSelection ?? null,
      model: shell.modelSelection?.model ?? null,
      title: shell.title || 'Subagent',
      status,
      startedAt: shell.latestRunStartedAt ?? shell.latestRunRequestedAt ?? shell.createdAt ?? null,
      completedAt: live ? null : (shell.latestRunCompletedAt ?? shell.updatedAt ?? null),
      progress: null,
      result: null,
      _shell: shell,
      _launcherId: launcher.subagentId ?? launcher.id ?? null,
    };
  }

  function unwrapLaunchers(agents, shells, parentThreadId) {
    if (!Array.isArray(shells) || shells.length === 0 || !agents.some(isBatchLauncher)) {
      return { agents, unwrapped: [] };
    }
    const byParent = childrenByParent(shells);
    const out = [];
    const unwrapped = [];
    for (const a of agents) {
      const kids = isBatchLauncher(a) && a.childThreadId ? byParent.get(a.childThreadId) : null;
      if (kids && kids.length > 0) {
        unwrapped.push(a);
        for (const child of kids) out.push(shellToAgent(child, a, parentThreadId));
      } else {
        out.push(a);
      }
    }
    return { agents: out, unwrapped };
  }

  // Use the same child identity as T3's runningSubagentCount, including linked hosts.
  const identity = (a) => a.childThreadId ? `local:${a.childThreadId}` : a.remoteChild
    ? `remote:${a.remoteChild.environmentId}:${a.remoteChild.threadId}` : `task:${a.subagentId}`;

  function reconcile(data, summary) {
    if (!summary) return { ...summarize(EMPTY), pendingCount: data.agents.length ? 0 : undefined, unwrapped: [], displayAgents: [] };
    const runId = summary.runId ?? data.runId;
    const byId = new Map(data.agents.map(a => [a.subagentId, a]));
    for (const a of summary.agents) {
      if (LIVE.has(a.status) || byId.has(a.id) || (runId && a.runId === runId)) {
        byId.set(a.id, { ...byId.get(a.id), ...a, type: 'subagent', subagentId: a.id });
      }
    }
    const unique = new Map();
    for (const a of byId.values()) {
      if (LIVE.has(a.status) ? !summary.count : runId && a.runId !== runId) continue;
      const key = identity(a);
      if (!LIVE.has(unique.get(key)?.status) || LIVE.has(a.status)) unique.set(key, a);
    }
    const directAgents = [...unique.values()];
    const direct = summarize({ agents: directAgents, requests: summary.requests });
    // The server includes waiting agents. Never advertise partial provider counts
    // or stale running rows while the details catch up with its total.
    if (direct.totals.running + direct.totals.needs !== summary.count) {
      return { ...direct, pendingCount: summary.count, unwrapped: [], displayAgents: directAgents };
    }
    const { agents: displayAgents, unwrapped } = unwrapLaunchers(directAgents, summary.shells, summary.threadId);
    if (unwrapped.length === 0) return { ...direct, unwrapped, displayAgents };
    return { ...summarize({ agents: displayAgents, requests: summary.requests }), unwrapped, displayAgents };
  }
  const shows = (list) => (row) => list === 'failed' || list === 'needs'
    ? row.group === list
    : row.group !== 'failed' && row.group !== 'needs' && (list === 'all' || row.provider === list);

  function publish(key, next) {
    const old = threads.get(key) ?? EMPTY;
    if (old.runId === next.runId && old.requests === next.requests && old.agents.length === next.agents.length &&
        old.agents.every((agent, i) => agent === next.agents[i])) return;
    threads.set(key, next);
    // A menu that ran empty must not reopen by itself later.
    if (lists.has(key) && !summarize(next).rows.some(shows(lists.get(key)))) lists.delete(key);
    // Called while the timeline renders, so tell the message box afterwards.
    queueMicrotask(notify);
  }

  // Returns the ids of entries the message box shows instead of the chat.
  function hide(input, entries) {
    if (!api.ready || !input.t3Dock) return NONE;
    const requests = input.subagentRequests;
    const found = collect(input.timelineEntries, requests, input.runningRunId ?? input.latestRun?.runId);
    publish(input.t3Dock, found);
    // Keep the dock scoped to this turn, but never restore older agent rows.
    // User prompts and unrelated notifications have their own timeline entries.
    const hidden = new Set();
    const turn = new Set();
    const start = entries.findLastIndex(startsTurn);
    for (const [index, entry] of entries.entries()) {
      if (index > start && entry.attempt?.status !== 'superseded') turn.add(entry.id);
      if (agentOf(entry) || noticeOf(entry)) hidden.add(entry.id);
    }
    // An agent finishing can start a new run inside the same turn.
    hidden.same = (a, b) => found.agents.length > 0 && turn.has(a.id) && turn.has(b.id);
    hidden.forRun = (id, agents) => ({
      running: 0, // The dock supplies the count instead of T3's text suffix.
      dock: { thread: input.t3Dock, id, agents, requests },
    });
    return hidden;
  }

  function sameRun(a, b) {
    const x = a?.dock, y = b?.dock;
    return x === y || Boolean(x && y && x.thread === y.thread && x.id === y.id &&
      x.requests === y.requests && x.agents.length === y.agents.length &&
      x.agents.every((agent, i) => agent === y.agents[i]));
  }

  // An agent on a linked computer says only "remote", but its account id starts with the provider.
  const providerOf = ({ driver, providerInstanceId }) =>
    (driver === 'remote' && /^(?:codex|claudeAgent|antigravity)(?=_|$)/.exec(providerInstanceId)?.[0]) || driver || 'agent';

  function summarize({ agents, requests }) {
    const group = (agent) =>
      needsUser(agent, requests) ? 'needs'
        : LIVE.has(agent.status) ? 'running'
          : FAILED.has(agent.status) ? 'failed'
            : STOPPED.has(agent.status) ? 'stopped' : 'finished';
    const order = { needs: 0, running: 1, failed: 2, finished: 3, stopped: 3 };
    // T3 stores these as Effect DateTime objects.
    const time = (agent) => {
      const v = agent.completedAt ?? agent.startedAt;
      if (!v) return 0;
      if (typeof v.epochMilliseconds === 'number') return v.epochMilliseconds;
      if (typeof v === 'number') return v;
      const parsed = Date.parse(v);
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const rows = agents.map((agent) => {
      const provider = providerOf(agent);
      // Name the provider so T3's row draws its logo for linked computers too.
      return { agent: provider === agent.driver ? agent : { ...agent, driver: provider }, group: group(agent), provider };
    });
    // Logos keep the order they first appeared in, so they never move under the pointer.
    const providers = new Map();
    const totals = { needs: 0, running: 0, failed: 0, finished: 0, stopped: 0 };
    for (const row of rows) {
      const counts = providers.get(row.provider) ?? {};
      counts[row.group] = (counts[row.group] ?? 0) + 1;
      providers.set(row.provider, counts);
      totals[row.group] += 1;
    }
    rows.sort((a, b) => order[a.group] - order[b.group] || time(b.agent) - time(a.agent));
    return { rows, providers: [...providers], totals };
  }

  // Both M badges are intentional. Their shades and accessible names differ.
  const efforts = {
    low: ['L', 'Low', '#f5f5f5', '#191919'],
    medium: ['M', 'Medium', '#d4d4d4', '#181818'],
    high: ['H', 'High', '#b2b2b2', '#151515'],
    xhigh: ['XH', 'XHigh', '#909090', '#101010'],
    max: ['M', 'Max', '#6c6c6c', '#fff'],
    ultra: ['U', 'Ultra', '#505050', '#fff'],
    persistent: ['P', 'Persistent', '#333', '#fff'],
  };

  // Keep T3's own link, timer, status, and hover card. Only menu instances
  // register their parentRef, so ordinary timeline rows stay untouched.
  const menuRows = new WeakMap();
  function row(props, parentRef, selection) {
    return menuRows.get(parentRef)?.(props, selection) ?? props;
  }

  function settings(h, props, selection) {
    if (!Array.isArray(selection?.options)) return props;
    const option = id => selection.options.find(o => o.id === id)?.value;
    const level = option('reasoningEffort') ?? option('thought_level') ?? option('effort');
    const effort = Object.hasOwn(efforts, level) ? efforts[level] : null;
    const tier = option('serviceTier');
    const ultraFast = tier === 'ultrafast';
    const fast = ultraFast || tier === 'priority' || option('fastMode') === true;
    const code = option('ultracode') === true || level === 'ultracode';
    if (!effort && !fast && !code) return props;

    const label = [effort && effort[1] + ' effort', fast && (ultraFast ? 'Ultrafast' : 'Fast'),
      code && 'Ultracode'].filter(Boolean).join(' · ');
    const bolt = fast && h('svg', { viewBox: '0 0 24 24', fill: 'currentColor' },
      h('path', { d: 'M13 1 2 14h8l-1 9 13-14h-8l1-8z' }));
    const badge = h('span', { className: 't3-agent-settings', title: label, 'aria-hidden': true },
      fast && h('span', { className: 't3-agent-speed' }, bolt, ultraFast && bolt),
      code && h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4 },
        h('rect', { x: 3, y: 3, width: 8, height: 8, rx: 2 }),
        h('path', { d: 'M7 11v4a2 2 0 0 0 2 2h4' }),
        h('rect', { x: 13, y: 13, width: 8, height: 8, rx: 2 })),
      effort && h('span', { className: 't3-agent-effort', style: { background: effort[2], color: effort[3] } }, effort[0]));
    return { ...props, 'aria-description': [props['aria-description'], label].filter(Boolean).join(' · '),
      trailing: h('span', { className: 't3-agent-trailing' }, badge, props.trailing) };
  }

  const CSS = `
.t3-agents{flex:none;display:flex;align-items:center;gap:.125rem;font-size:.75rem;line-height:1rem}
.t3-agents button{display:inline-flex;align-items:center;height:1.75rem;border-radius:.5rem;cursor:pointer}
.t3-agents button:hover{background:color-mix(in srgb,var(--foreground) 8%,transparent)}
.t3-agents button:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}
.t3-agent-logo{position:relative;padding:0 .8125rem 0 .375rem}
.t3-agents button[aria-expanded=true]{color:var(--agent-tint,var(--info));background:color-mix(in srgb,currentColor 14%,var(--card))}
.t3-agents button[data-kind=failed]{--agent-tint:var(--destructive-foreground,var(--destructive));color:var(--agent-tint);background:color-mix(in srgb,currentColor 12%,transparent)}
.t3-agents button[data-kind=failed]:is(:hover,[aria-expanded=true]){background:color-mix(in srgb,currentColor 22%,var(--card))}
.t3-agents button[data-kind=needs]{--agent-tint:var(--warning-foreground,var(--warning));color:var(--agent-tint)}
.t3-agent-badge{position:absolute;left:1.25rem;top:0;min-width:.875rem;height:.875rem;padding:0 .1875rem;border-radius:.4375rem;background:var(--info);color:#fff;font-size:.625rem;line-height:.875rem;font-weight:600;text-align:center;font-variant-numeric:tabular-nums;box-shadow:0 0 0 1.5px var(--card)}
.t3-agent-text{padding:0 .375rem;white-space:nowrap;color:var(--muted-foreground);font-variant-numeric:tabular-nums}
.t3-agent-text svg{margin-right:.25rem}
.t3-agent-text[data-kind=finished]{color:var(--foreground);font-weight:500}
.t3-agent-text[data-kind=finished] svg{color:light-dark(#14825c,#78dcb3);stroke-width:2.35}
.t3-agent-timer{display:flex;align-items:center;flex-wrap:wrap;gap:.375rem;min-width:0}
.t3-agents-resting{position:absolute;right:1rem;bottom:.625rem}
[data-chat-composer-surface]>div:has(>.t3-agents-resting)>:first-child{right:13rem}
[data-chat-composer-surface]>div:has(>.t3-agents-resting [data-kind])>:first-child{right:18rem}
[data-chat-composer-footer]>.t3-agents~.t3-agents{display:none}
@container composer-surface (max-width:28rem){.t3-agent-word{display:none}}
.t3-agent-menu{position:fixed;z-index:40;box-sizing:border-box;width:21rem;max-width:calc(100vw - 1rem);overflow-y:auto;overscroll-behavior:contain;padding:.3125rem;border:1px solid var(--border);border-radius:.75rem;background:var(--popover);color:var(--popover-foreground);box-shadow:0 8px 24px rgb(0 0 0/.25)}
.t3-agent-menu h4{margin:0;padding:.375rem .5rem .125rem;font-size:.75rem;line-height:1rem;font-weight:500;color:var(--muted-foreground)}
.t3-agent-done{position:sticky;top:-.3125rem;bottom:-.3125rem;z-index:1;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;width:calc(100% + .625rem);margin:.25rem -.3125rem -.3125rem;padding:.5rem .8125rem;border-top:1px solid var(--border);background:var(--popover);font-size:.75rem;line-height:1rem;font-weight:500;color:var(--muted-foreground);cursor:pointer}
.t3-agent-done:hover{color:var(--popover-foreground)}
.t3-agent-done:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}
.t3-agent-done::after{content:'';width:.375rem;height:.375rem;margin-right:.125rem;border:solid currentColor;border-width:1.5px 1.5px 0 0;transform:translateY(25%) rotate(-45deg)}
.t3-agent-done[aria-expanded=true]{margin-bottom:.25rem}
.t3-agent-done[aria-expanded=true]::after{transform:translateY(-25%) rotate(135deg)}
.t3-agent-trailing,.t3-agent-settings,.t3-agent-speed{display:inline-flex;flex:none;align-items:center}
.t3-agent-trailing,.t3-agent-trailing>span:last-child{gap:.375rem}
/* Keep the effort column stationary as seconds roll into minutes and hours. */
.t3-agent-trailing{display:grid;grid-template-columns:auto max(4.5rem,var(--t3-clock-width,0px));justify-items:end}
.t3-agent-trailing>span:last-child{width:max-content;white-space:nowrap}
.t3-agent-settings{gap:.25rem;color:light-dark(#7841a4,#cca4ff)}
.t3-agent-settings svg{width:.75rem;height:.75rem}
.t3-agent-speed{color:light-dark(#996400,#f9c653)}
.t3-agent-speed svg+svg{margin-left:-.3125rem}
.t3-agent-effort{display:grid;place-items:center;width:1.5625rem;height:1.125rem;border-radius:.25rem;font-size:.75rem;font-weight:700;line-height:1;letter-spacing:-.015em}
.t3-agent-item{position:relative;padding:0 .375rem;border-radius:.4375rem}
.t3-agent-actions{position:sticky;top:-.3125rem;z-index:2;display:flex;align-items:center;justify-content:space-between;margin:-.3125rem -.3125rem .25rem;padding:.3125rem .375rem .3125rem .8125rem;border-bottom:1px solid var(--border);background:var(--popover);color:var(--muted-foreground);font-size:.75rem;line-height:1rem}
.t3-agent-stop{display:inline-flex;align-items:center;justify-content:center;gap:.375rem;padding:0 .5rem;height:1.625rem;border-radius:.375rem;color:light-dark(#b4232d,#ff8f8f);font-size:.75rem;font-weight:500;cursor:pointer}
.t3-agent-stop::before{content:'';width:.5625rem;height:.5625rem;border-radius:2px;background:currentColor}
.t3-agent-stop:hover{background:color-mix(in srgb,currentColor 12%,transparent)}
.t3-agent-stop:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}
.t3-agent-stop:disabled{cursor:wait;color:var(--muted-foreground)}
.t3-agent-stop:disabled::before{background:none;border:1.5px solid currentColor;border-right-color:transparent;border-radius:50%;animation:t3-agent-spin .8s linear infinite}
@keyframes t3-agent-spin{to{transform:rotate(360deg)}}
.t3-agent-item>.t3-agent-stop{position:absolute;right:.0625rem;top:50%;transform:translateY(-50%);width:1.625rem;padding:0;opacity:0;pointer-events:none}
.t3-agent-item:is(:hover,:focus-within,:has(.t3-agent-stop:disabled))>.t3-agent-stop{opacity:1;pointer-events:auto}
.t3-agent-item:is(:hover,:focus-within,:has(.t3-agent-stop:disabled)) .t3-agent-clock>:last-child{visibility:hidden}
@media(hover:none){.t3-agent-item>.t3-agent-stop{opacity:1;pointer-events:auto}.t3-agent-clock>:last-child{visibility:hidden}}
.t3-agent-item:not([data-done]) [dir]+.truncate{display:none}
.t3-agent-item:hover{background:color-mix(in srgb,var(--foreground) 6%,transparent)}
`;

  const NAMES = { codex: 'Codex', claudeAgent: 'Claude', antigravity: 'Antigravity', all: 'All', needs: 'Waiting', failed: 'Failed' };
  const nameOf = (id) => NAMES[id] ?? id;

  // React and T3's agent row and provider icon come from ChatView.
  function create({ React, createPortal, Agent, Icon, useInterrupt, useAllowed, resolveStop, canOperate }) {
    const h = React.createElement;
    const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));
    // Only a mounted composer can replace the native background-work row.
    // Timer menus share its current targets, even for a single provider's list.
    const controls = new Map();
    const pending = new Set();
    const useControls = thread => React.useSyncExternalStore(subscribe, () => controls.get(thread));
    api.useCovered = (environmentId, threadId, tasks) => React.useSyncExternalStore(subscribe, () => {
      const active = controls.get(`${environmentId}:${threadId}`);
      return !!active?.complete && tasks.length > 0 && tasks.every(task =>
        task.kind === 'subagent' && !task.needsUserAction && (active.targets.has(task.taskId) ||
          active.agents.some(a => (a.childThreadId && a.childThreadId === task.childThreadId) ||
            (a.nativeTaskRef?.nativeId && a.nativeTaskRef.nativeId === (task.nativeItemId ?? task.taskId)))));
    });
    function targetFor(environmentId, threadId, a) {
      if (!a.id || a.threadId !== threadId || !LIVE.has(a.status)) return;
      if (a._shell) {
        const target = resolveStop({ subagent: null, childThreadId: a.childThreadId, childThread: a._shell,
          active: true, canOperate: true, canOperateWorkflow: false });
        if (target?.kind === 'thread' && target.input?.threadId === a.childThreadId)
          return { environmentId, input: target.input };
        return;
      }
      const remote = a.remoteChild;
      if (remote && a.origin === 'app_owned') {
        if (!remote.threadId || !remote.environmentId || !remote.runId || !canOperate(remote.environmentId) ||
            (remote.environmentId === environmentId && remote.threadId === threadId)) return;
        return { environmentId: remote.environmentId, input: { threadId: remote.threadId, runId: remote.runId } };
      }
      const target = resolveStop({ subagent: a, childThreadId: a.childThreadId, childThread: null,
        active: true, canOperate: true, canOperateWorkflow: false });
      if (target?.kind === 'subagent' && target.input.subagentId === a.id)
        return { environmentId, input: target.input };
    }
    const show = (key, list) => {
      if (list && lists.get(key) !== list) lists.set(key, list);
      else lists.delete(key);
      notify();
    };

    function Menu({ id, group, environmentId, thread, list, rows, providers, close, open }) {
      const ref = React.useRef(null);
      const active = useControls(thread);
      const interrupt = useInterrupt?.();
      const [error, setError] = React.useState('');
      const busy = React.useSyncExternalStore(subscribe, () => [...pending].join('\0'));
      const isBusy = id => pending.has(thread + '\0' + id);
      const stop = async ids => {
        if (!active || controls.get(thread) !== active) return;
        setError('');
        const results = await Promise.all(ids.map(async id => {
          const target = active.allTargets?.get(id) ?? active.targets.get(id);
          if (!target || isBusy(id)) return true;
          const key = thread + '\0' + id;
          pending.add(key);
          notify();
          try {
            if (!canOperate(target.environmentId)) return false;
            const result = await interrupt(target);
            return result?._tag === 'Success';
          } catch {
            return false;
          } finally {
            pending.delete(key);
            notify();
          }
        }));
        const failed = results.filter(ok => !ok).length;
        if (failed) setError(`Couldn't stop ${failed} agent${failed === 1 ? '' : 's'}`);
      };
      const [place, setPlace] = React.useState(null);
      const [unfolded, setUnfolded] = React.useState(false);
      React.useLayoutEffect(() => {
        const box = group.closest('[data-chat-composer-main-surface]') ?? group;
        const column = group.closest('[data-chat-column]') ?? group.closest('[data-slot="sidebar-inset"]') ?? group.ownerDocument.documentElement;
        const view = group.ownerDocument.defaultView;
        // Timers near the top need room below. Keep the popup anchored on scroll.
        const move = () => {
          const button = group.querySelector('[aria-expanded=true]')?.getBoundingClientRect();
          if (!button?.width || !ref.current) return setPlace(null);
          // The popup is portaled to the window. Measure inside the chat column
          // before centering, including when a panel opens or the sidebar resizes.
          const bounds = column.getBoundingClientRect();
          const left = Math.max(0, bounds.left) + 12;
          const right = Math.min(view.innerWidth, bounds.right) - 12;
          if (right <= left) return setPlace(null);
          ref.current.style.maxWidth = `${right - left}px`;
          const width = ref.current.getBoundingClientRect().width;
          const below = button.top < Math.min(ref.current.scrollHeight + 16, 436) &&
            view.innerHeight - button.bottom > button.top;
          const space = below ? view.innerHeight - button.bottom : button.top;
          setPlace({
            left: Math.max(left, Math.min(button.left + (button.width - width) / 2, right - width)),
            ...(below ? { top: button.bottom + 8 } : { bottom: view.innerHeight - button.top + 8 }),
            maxHeight: Math.max(96, Math.min(space - 16, 420)),
          });
        };
        const outside = (event) => {
          if (!group.contains(event.target) && !ref.current?.contains(event.target)) close();
        };
        move();
        const observer = new ResizeObserver(move);
        observer.observe(column);
        observer.observe(box);
        observer.observe(group);
        const scroll = (event) => {
          if (event.target !== ref.current && event.target.contains?.(group)) move();
        };
        view.addEventListener('scroll', scroll, true);
        view.addEventListener('resize', move);
        view.addEventListener('pointerdown', outside, true);
        return () => {
          observer.disconnect();
          view.removeEventListener('scroll', scroll, true);
          view.removeEventListener('resize', move);
          view.removeEventListener('pointerdown', outside, true);
        };
      }, [group, list, rows]);
      const listed = rows.filter(shows(list));
      const targets = active?.targets;
      const showAll = active?.complete && listed.some(({ agent }) => targets.has(agent.subagentId));
      const stopping = !!busy && showAll && [...targets.keys()].every(isBusy);
      const live = listed.some(row => row.group === 'running');
      const isDone = row => row.group === 'stopped' || (live && row.group === 'finished');
      const done = listed.filter(isDone);
      // With nothing else to show, the finished agents are the list.
      const folds = done.length > 0 && done.length < listed.length;
      const stopped = done.filter(row => row.group === 'stopped').length;
      const doneLabel = [done.length > stopped && `${done.length - stopped} finished`,
        stopped > 0 && `${stopped} stopped`].filter(Boolean).join(' · ');
      const main = folds ? listed.filter((row) => !isDone(row)) : listed;
      React.useLayoutEffect(() => {
        const first = unfolded && ref.current?.querySelector('.t3-agent-done + div');
        if (first) ref.current.scrollTop = first.offsetTop - first.previousSibling.offsetHeight -
          (ref.current.querySelector('.t3-agent-actions')?.offsetHeight ?? 0);
      }, [unfolded]);
      // Reserve a standard timer slot. For longer formats, grow the whole
      // column together, only when the native clock's intrinsic width changes.
      React.useLayoutEffect(() => {
        const menu = ref.current;
        const clocks = [...menu.querySelectorAll('.t3-agent-trailing > span:last-child')];
        const align = () => {
          const width = Math.max(0, ...clocks.map(clock => clock.offsetWidth));
          menu.style.setProperty('--t3-clock-width', width + 'px');
        };
        align();
        const observer = new ResizeObserver(align);
        clocks.forEach(clock => observer.observe(clock));
        return () => observer.disconnect();
      }, [rows, list, unfolded]);
      const item = ({ agent, group: state }) => {
        const parentRef = { environmentId, threadId: agent.threadId };
        const id = agent.subagentId;
        const stoppable = LIVE.has(agent.status) && targets?.has(id);
        menuRows.set(parentRef, (props, selection) => {
          if (stoppable) props = { ...props, trailing: React.cloneElement(props.trailing, {
            className: props.trailing.props.className + ' t3-agent-clock',
          }) };
          return settings(h, props, selection ?? agent.modelSelection);
        });
        return h('div', { key: agent.subagentId, className: 't3-agent-item', 'data-done': state === 'finished' ? '' : undefined },
          h(Agent, { parentRef, item: agent, onOpenThread: open }),
          stoppable && h('button', {
            type: 'button', className: 't3-agent-stop', title: 'Stop agent', disabled: isBusy(id),
            'aria-label': 'Stop ' + (agent.title || 'agent'), onPointerDown: e => e.preventDefault(),
            onClick: e => { e.stopPropagation(); stop([id]); },
          }));
      };
      return createPortal(h('div', {
        id, ref, className: 't3-agent-menu', role: 'region', 'aria-label': `${nameOf(list)} agents`,
        style: place ?? { visibility: 'hidden' },
      },
      (showAll || error) && h('div', { className: 't3-agent-actions' },
        error ? h('span', { role: 'alert' }, error) : `${targets.size} active in chat`,
        showAll && h('button', { type: 'button', className: 't3-agent-stop', disabled: stopping,
          title: 'Stop all active agents in this chat', onPointerDown: e => e.preventDefault(),
          onClick: e => { e.stopPropagation(); stop(active.stopAllIds ?? [...targets.keys()]); },
        }, stopping ? 'Stopping…' : 'Stop all')),
      list === 'all' && providers.length > 1
        ? providers.map(([provider]) => {
          const own = main.filter(shows(provider));
          return own.length > 0 && h('section', { key: provider }, h('h4', null, nameOf(provider)), own.map(item));
        })
        : main.map(item),
      folds && h('button', {
        type: 'button', className: 't3-agent-done', 'aria-expanded': unfolded,
        onPointerDown: (event) => event.preventDefault(),
        onClick: () => setUnfolded(!unfolded),
      }, doneLabel),
      folds && unfolded && h('div', null, done.map(item))), group.ownerDocument.body);
    }

    const Badges = React.memo(function T3AgentBadges({ environmentId, threadId, resting, run }) {
      const thread = run?.thread ?? `${environmentId}:${threadId}`;
      const key = run ? `${thread}\0timer:${run.id}` : thread;
      const data = React.useSyncExternalStore(subscribe, () => threads.get(key) ?? EMPTY);
      const requested = React.useSyncExternalStore(subscribe, () => lists.get(key));
      const summary = React.useSyncExternalStore(subscribe, () => summaries.get(key));
      const threadSummary = React.useSyncExternalStore(subscribe, () => run ? summaries.get(thread) : undefined);
      const { rows, providers, totals, pendingCount, unwrapped, displayAgents } = React.useMemo(() => {
        if (!run) return reconcile(data, summary);
        const parentId = threadSummary?.threadId ?? thread.slice(thread.indexOf(':') + 1);
        const { agents: runAgents } = unwrapLaunchers(run.agents, threadSummary?.shells, parentId);
        return { ...summarize({ ...run, agents: runAgents }), unwrapped: [], displayAgents: runAgents };
      }, [data, summary, run, threadSummary, thread]);
      const allowed = useAllowed?.(run ? null : environmentId);
      React.useLayoutEffect(() => {
        if (run || !allowed || !summary?.count || pendingCount !== undefined) return;
        const liveIds = new Set(rows.filter(r => LIVE.has(r.agent.status)).map(r => r.agent.subagentId));
        const liveDisplay = (displayAgents ?? []).filter(a => liveIds.has(a.subagentId ?? a.id) && LIVE.has(a.status));
        const targets = new Map();
        const allTargets = new Map();
        for (const agent of liveDisplay) {
          const id = agent.subagentId ?? agent.id;
          const target = targetFor(environmentId, threadId, agent);
          if (target) {
            targets.set(id, target);
            allTargets.set(id, target);
          }
        }
        const launcherIds = [];
        for (const launcher of (unwrapped ?? [])) {
          if (!LIVE.has(launcher.status)) continue;
          const target = targetFor(environmentId, threadId, launcher);
          if (target) {
            allTargets.set(launcher.id, target);
            launcherIds.push(launcher.id);
          }
        }
        const stopAllIds = [...targets.keys(), ...launcherIds];
        const expectedLive = (unwrapped?.length ?? 0) > 0 ? liveDisplay.length : summary.count;
        const complete = (unwrapped?.length ?? 0) > 0
          ? (targets.size === expectedLive && launcherIds.length === (unwrapped ?? []).filter(a => LIVE.has(a.status)).length)
          : targets.size === summary.count;
        const coveredAgents = [...summary.agents.filter(a => LIVE.has(a.status)), ...liveDisplay];
        const active = { targets, allTargets, stopAllIds, agents: coveredAgents, complete };
        controls.set(thread, active);
        notify();
        return () => {
          if (controls.get(thread) === active) { controls.delete(thread); notify(); }
        };
      }, [thread, environmentId, threadId, run, allowed, summary, rows, pendingCount, unwrapped, displayAgents]);
      const finished = totals.finished || totals.stopped;
      const list = requested && rows.some(shows(requested)) &&
        (['all', 'failed', 'needs'].includes(requested) || providers.some(([name, counts]) => name === requested && counts.running))
        ? requested : undefined;
      React.useEffect(() => {
        if (requested && !list && lists.get(key) === requested) show(key);
      }, [key, requested, list]);
      const [group, setGroup] = React.useState(null);
      const id = React.useId();
      React.useEffect(() => () => { lists.delete(key); }, [key]);
      if (pendingCount !== undefined) return h('div', { className: resting ? 't3-agents t3-agents-resting' : 't3-agents',
        title: 'Waiting for agent details' }, h('style', null, CSS), pendingCount ? `${pendingCount} active` : 'Updating agents…');
      if (rows.length === 0) return null;
      const button = (name, label, props, ...children) => h('button', {
        key: name, type: 'button', title: label, 'aria-label': label, ...props,
        'aria-expanded': list === name, 'aria-controls': list === name ? id : undefined,
        // Keep the cursor in the message.
        onPointerDown: (event) => event.preventDefault(),
        onClick: () => show(key, name),
      }, ...children);
      // The compact activity bar shares one running total across providers.
      const text = (name, count, word, kind) => button(name, `${count} ${word}`, { className: 't3-agent-text', 'data-kind': kind },
        ((run && word !== 'running') || kind === 'failed' || word === 'finished') && h('svg', {
          width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
          strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        }, kind === 'failed' && h('circle', { cx: 12, cy: 12, r: 9 }),
        h('path', { d: kind === 'failed' ? 'M12 7v6m0 3.6v.1' :
          kind === 'needs' ? 'M12 3 2 21h20ZM12 10v4m0 3v.1' :
          word === 'stopped' ? 'M5 5h14v14H5Z' : 'M4 12l5 5L20 6' })),
        count, !run && h('span', { className: 't3-agent-word' }, `\u00a0${word}`));
      return h('div', {
        ref: setGroup, className: resting ? 't3-agents t3-agents-resting' : 't3-agents', role: 'group', 'aria-label': 'Agents',
        onKeyDown: (event) => {
          if (event.key !== 'Escape' || !list) return;
          event.preventDefault();
          event.stopPropagation();
          show(key);
        },
      },
      h('style', null, CSS),
      totals.running > 0 && providers.map(([name, counts]) => {
        if (!counts.running) return null;
        const parts = [['running', 'running'],
          ['finished', 'finished'], ['stopped', 'stopped']]
          .filter(([kind]) => counts[kind]).map(([kind, word]) => `${counts[kind]} ${word}`);
        return button(name, `${nameOf(name)}: ${parts.join(', ')}`,
          { className: 't3-agent-logo' },
          h(Icon, { driverKind: name, displayName: nameOf(name), iconClassName: 'size-4.5' }),
          !run && counts.running && h('span', { className: 't3-agent-badge', 'aria-hidden': true }, counts.running));
      }),
      totals.running ? text('all', totals.running, 'running')
        : finished > 0 && (totals.finished ? text('all', finished, 'finished', 'finished')
          : text('all', finished, 'stopped')),
      totals.needs > 0 && text('needs', totals.needs, totals.needs === 1 ? 'needs you' : 'need you', 'needs'),
      totals.failed > 0 && text('failed', totals.failed, 'failed', 'failed'),
      group && list && h(Menu, {
        key: 'menu:' + list, id, group, environmentId, thread, list, rows, providers,
        close: () => show(key),
        open: (...args) => { show(key); openers.get(thread)?.(...args); },
      }));
    });
    api.timer = (agents, disclosure) => {
      const run = agents?.dock;
      if (!run) return disclosure;
      return h('div', { className: 't3-agent-timer' }, disclosure,
        h(Badges, { key: run.id, environmentId: run.thread.split(':')[0], run }));
    };
    api.ready = true;
    return Badges;
  }

  function mainChat(React, ArrowLeft, lookup, originOf) {
    const h = React.createElement;
    return (origin, parent, panel, openThread) => {
      if (origin?.kind !== 'subagent' || !parent || (!origin.open && !panel?.t3Close)) return null;
      const goBack = () => {
        // Follow agent parents (including batch launchers), stopping at the chat
        // that delegated the work. A fork's root may be a different conversation.
        let target = parent;
        const seen = new Set();
        while (target) {
          const { environmentId, threadId } = target;
          if (panel?.t3Close && panel.hostRef?.environmentId === environmentId &&
              panel.hostRef.threadId === threadId) return panel.t3Close();
          const key = JSON.stringify([environmentId, threadId]);
          if (seen.has(key)) return origin.open?.();
          seen.add(key);
          const shell = lookup(target);
          const next = shell?.lineage && originOf(shell, environmentId);
          if (next?.kind !== 'subagent') break;
          target = next.ref;
        }
        if (target === parent || !target) return origin.open?.();
        return openThread(target.threadId, target.environmentId);
      };
      return h('div', { className: 'flex justify-center pb-2' },
        h('button', {
          type: 'button', 'data-t3-main-chat': '', onClick: goBack,
          className: 'inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground text-sm font-semibold shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
          style: { minHeight: '2.25rem', paddingInline: '1.25rem' },
        }, h(ArrowLeft, { size: 17, 'aria-hidden': true }), 'Back to main chat'));
    };
  }

  const api = {
    mainChat, sidebarCount: t3AgentShells.sidebarCount,
    subscribe: fn => (listeners.add(fn), () => listeners.delete(fn)),
    pending: key => summaries.get(key)?.pending,
    row, ready: false, sameRun, timer: (_, disclosure) => disclosure, hide, create, collect, summarize, sync, reconcile, unwrapLaunchers, open: (key, fn) => { if (key && fn) openers.set(key, fn); } };
  return api;
})();
