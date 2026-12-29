// Release loaded folds as a unit. Nightly then renders galleries, requests and
// other special rows normally. Its lazy loader needs the *whole* original fold.
function t3ActivityFolds(folds, byId, dock, input) {
  const retained = new Set(), timing = new Map();
  for (const [key, fold] of folds) {
    const ids = fold.entryIds ?? fold.hiddenEntryIds;
    const keep = fold.deferredWorkItemIds?.length || [...ids].some(id => {
      const row = byId.get(id);
      return !row || row.entry?.projectedItem?.item.deferredWork ||
        (row.projectedItem?.item.type === 'subagent' && !dock?.has(id));
    });
    if (keep) {
      for (const id of ids) retained.add(id);
      continue;
    }
    if (fold.label) timing.set(key, fold.label);
    folds.delete(key);
  }
  return {dock, retained, timing};
}

// The composer subscribes to the thread shell, even while the provider is
// between runs. Include its wait state in the timeline's projection cache key.
function t3UseActivityInput(React, input, findId) {
  const pending = React.useSyncExternalStore(t3AgentDock.subscribe,
    () => t3AgentDock.pending(input.t3Dock));
  return React.useMemo(() => ({...input, t3Pending:pending, t3FindId:findId,
    revealedMessageId:input.revealedMessageId ?? findId}), [input, pending, findId]);
}

function t3BackgroundUpdate(item) {
  return item?.type === 'notification' && item.status === 'completed' && item.outcome === 'updated' &&
    item.source?.kind === 'background_task' && item.summary === 'Background activity updated' && !item.detail;
}

function t3AutomaticWake(item) {
  if (item?.type !== 'notification') return false;
  const source = item.source;
  return ['delegated_task','subagent','background_task','background_command','command','monitor'].includes(source?.kind) ||
    (source?.kind === 'system' && (source.launchedThreadId != null ||
      (item.outcome === 'updated' && item.summary === 'Resumed thread') || ['Launched thread completed',
      'Stop hook asked Claude to continue', 'T3 Code restarted and resumed this turn',
      'T3 Code restarted and stopped background work'].includes(item.summary)));
}

function t3Millis(value) {
  if (value == null) return NaN;
  if (typeof value === 'string') return Date.parse(value);
  return Number(value.epochMilliseconds ?? value.epochMillis ?? value);
}

function t3WakeKeys(source) {
  if (source.taskIds?.length) return source.taskIds;
  const key = source.childThreadId ?? source.launchedThreadId ?? source.taskId;
  return key == null ? [] : [key];
}

function t3LaunchId(item) {
  if (item?.taskId) return item.taskId;
  if (item?.type !== 'dynamic_tool' && item?.type !== 'command_execution') return;
  let value = item.output;
  if (typeof value === 'string') {
    if (!/^\s*\{/.test(value) || !value.includes('"taskId"')) return;
    try { value = JSON.parse(value); } catch { return; }
  }
  return value?.taskId;
}

// Only use the reader's own words. Quoted questions and URL parameters
// should not put the next status message in the answer slot.
function t3Prose(text) {
  return text.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, '')
    .replace(/^ {0,3}>.*$|`[^`\n]*`|[\w-]+:\/\/[^\s)]+/gm, ' ').replaceAll('**','').trim();
}

function t3Topics(text) {
  return new Set((text.toLowerCase().match(/\p{L}{2,}/gu) ?? []).filter(w =>
    !/^(?:to|by|it|do|if|is|on|of|at|or|we|so|an|in|my|me|am|be|as|up|the|and|you|can|did|what|how|why|who|where|which|are|that|this|now|for|with|does|when|will|check|please|our|too|also|would|could)$/.test(w)));
}

function t3SteerQuestions(raw) {
  const text = t3Prose(raw.replace(/\[[^\]\n]*\]\(t3-citation:\/\/[^?\s)]+\?([^\s)]*)\)/g,
    (_, query) => new URLSearchParams(query).get('comment') ?? '')
    .replace(/<assistant_citations>[\s\S]*?<\/assistant_citations>/g, ''));
  const questions = [];
  for (let part of text.toLowerCase().split(/(?<=[.!?])\s+|\n+/)) {
    part = part.trim().replace(/^(?:(?:also|ok(?:ay)?|hey|please|and|btw|so|thanks|wait|quick question)[:,!\s]+)+/, '');
    const polite = part.match(/^(?:can|could|would|will) (?:you|we) (?:(?:please|also|just|quickly) )*(.*)/);
    const query = polite?.[1] ?? part;
    const asks = /^(?:tell me|explain|clarify|confirm|let me know|remind me|summarize|list|(?:send|show|give) me)\b/.test(query);
    const lookup = /^(?:check|verify|find|look)\b/.test(query);
    const indirect = /\b(?:if|whether|what|why|where|which|how|when|who)\b/.test(query);
    if (polite) {
      if (!asks && !indirect && !/\bor\b/.test(query) && /^(?:add|change|include|rename|fix|make|keep|implement|install|run|rerun|update|remove|try|spawn|use|start|launch)\b/.test(query)) continue;
    } else if (!part.includes('?') && !asks && !(lookup && indirect)) {
      if (/[.,!]/.test(part) || !/^(?:who|what|where|when|why|how|which|is|are|was|were|did|does|has|(?:do|have) (?:you|we|they|i))\b/.test(part)) continue;
    }
    questions.push({topics:t3Topics(query), lookup:lookup && !indirect,
      outcome:/\b(?:pass(?:ed|ing)?|fail(?:ed|ing)?|finish(?:ed)?|results?|succeed|go|do)\b/.test(query),
      status:/\b(?:status|progress|stuck|long|longer|waiting|slow|doing|working|delay|next|left|remaining|running|happening|update|going|done)\b|\b(?:are|will) (?:you|we)\b/.test(part)});
  }
  return questions;
}

function t3NoteBody(raw) {
  return raw.replace(/^\s*\*\*[^\n]+\*\*[ \t]*\r?\n/, '').replaceAll('**','').trim();
}

// A whole note can defer a question. A finding with a progress sentence
// attached is still a finding. Don't inspect isolated numbers or "-ing" endings.
function t3Deferral(raw) {
  return t3NoteBody(raw).split(/(?<=[.!?…])\s+|\n+/).every(sentence => {
    const text = sentence.replace(/^(?:(?:good question|sure(?=[, —–-])|okay|ok|on it|got it|not sure yet)\b[,.!…—–\s-]+)+/i, '');
    return !text || /^(?:one (?:moment|second)|hold on|hang on|on it|got it|good question)[.!…]*$/i.test(text) ||
      /^(?:let(?: me|['’]s)|(?:I|we)(?:['’]ll| will) (?:check|look|verify|see|find|inspect|review|investigate|wait|report back))\b/i.test(text) ||
      /^(?:(?:I['’]m|I am|we['’]re|we are) )?(?:checking|looking|verifying|inspecting|analyzing|reading)\b[^,;]*$/i.test(text);
  });
}

function t3Progress(text) {
  return /^(?:(?:I['’]m|I am|we['’]re|we are) )?(?:waiting|checking|looking(?![^,;]*[,;])|inspecting|reviewing|starting|launching|testing|patching|fixing|reading|running (?!on |at ))\b/i.test(text) ||
    /\b(?:is|are|was|were|has|have) (?:still )?(?:started|completed|pending|queued|compiling|downloading|loading|running|underway|in progress)\b|(?:^|[;,:]\s+)(?:waiting|investigating|parsing|starting|patching|fixing)|\bnext up\b/i.test(text) ||
    /^(?:launched|started|fixed|patched|found|updated|merged|finished|kicked off)\b|\b(?:build|review|tests?|reviewer \d+) (?:has )?(?:started|passed|finished|completed|succeeded|failed|found)\b/i.test(text);
}

// Consume only unanswered questions. Later tool and reviewer updates must
// never evict an answer. Shared words route replies when several are pending.
function t3MatchReply(reply, info) {
  const questions = reply.questions;
  if (!questions?.length) return;
  const text = t3NoteBody(info.text);
  const terms = t3Topics(text);
  // Shared nouns like "build" don't answer both "which build" and "is
  // the build signed". Require a distinct match to consume a second question.
  const seen = new Set(), distinct = new Set(terms);
  for (const question of questions) for (const word of question.topics) {
    if (seen.has(word)) distinct.delete(word);
    seen.add(word);
  }
  const matches = questions.filter(q => [...q.topics].some(w => distinct.has(w)));
  const q = matches[0] ?? questions[0];
  const related = matches.length > 0;
  const status = q.status && /^(?:(?:I|we)(?:['’](?:ll|m|re)| will| am| are) )?(?:waiting|checking|running|testing|investigating|review|looking (?!it up))\b/i.test(text);
  if (info.asks && !related || !status && t3Deferral(text)) return;
  if (q.lookup && (!/^(?:\S+|it['’]s .+|it is .+)$/i.test(text) && !/\d|\b(?:is|are|on|at)\b/i.test(text) ||
      /^(?:yes|sure)[,!.]?\s+(?:I['’]ll|running|checking)\b/i.test(text))) return;
  if (!/^(?:yes|no|correct|not yet)\b/i.test(text) && !q.status) {
    if (/^\s*\*\*[^*\n]+\*\*\s*$/.test(info.text) && /^(?:check|run|verify|inspect)\b/i.test(text)) return;
    if (t3Progress(text) && (!related || q.lookup || !q.outcome ||
        /\b(?:compiling|started|queued|pending|investigating|fixing|downloading|completed)\b/i.test(text))) return;
  }
  info.direct = true;
  reply.questions = related ? questions.filter(other => !matches.includes(other)) : questions.slice(1);
}

// An anonymous notification has no owner. Only join a clear work status,
// never an incidental phrase inside an answer about something else.
function t3BackgroundProgress(raw) {
  const [text, ...later] = t3NoteBody(raw).split(/(?<=[.!?])\s+|\n+/);
  if (!later.every(t3Deferral)) return false;
  if (/^(?:kicked off|launched|started) (?:the |a )?(?:build|tests?|suite|job|command)\b/i.test(text)) return true;
  return /^(?:(?:I['’]m|I am|we['’]re|we are) )?(?:waiting|checking|looking up|starting|testing|running|verifying|reviewing)\b/i.test(text) ||
    /;\s+waiting (?:on|for)\b/i.test(text) ||
    /^[\w -]+ (?:is|are) (?:still )?(?:running|pending|queued) (?:now|in the background)[.!…]*$/i.test(text);
}

// Keep separate answer histories inside a single bar. Late results from an
// older request belong together, but must not supersede a newer prompt.
function t3WakeReply(item, request, run, launches, origins) {
  const source = item.source, keys = t3WakeKeys(source);
  if (source.kind === 'system' && (source.launchedThreadId || item.summary === 'Launched thread completed' ||
      item.summary === 'T3 Code restarted and stopped background work')) return {};
  const owners = keys.map(key => launches.get(key));
  const origin = item.sourceRunId == null ? owners[0] : origins.get(item.sourceRunId);
  if (origin && owners.every(owner => owner?.reply === origin.reply || (!owner && item.sourceRunId != null))) {
    if (origin.request === request) return origin.reply;
    if (!request.foreign.has(origin.reply)) request.foreign.set(origin.reply, {});
    return request.foreign.get(origin.reply);
  }
  if (!keys.length && item.sourceRunId == null) {
    if (source.kind === 'system') return run?.reply ?? request;
    // A finished foreground command or a previous reviewer alone proves
    // nothing about a later anonymous notice. Require unfinished work.
    const last = run?.last;
    if (t3BackgroundUpdate(item) && last && !last.direct && !run.hasFinal &&
        (last.commandPending || ((run.command || run.delegated) && t3BackgroundProgress(last.text)))) return run.reply;
  }
  return {};
}

function t3BlankReply(row) {
  const message = row?.message;
  return row?.kind === 'message' && message?.role === 'assistant' && !message.streaming &&
    !['pending','running'].includes(row.projectedItem?.item?.status) &&
    !message.attachments?.length && !(message.mediaSizes && Object.keys(message.mediaSizes).length) &&
    !message.text?.trim();
}

function t3HideBlank(row, info, input) {
  if (!t3BlankReply(row) || row.suppressEmptyResponse) return false;
  if ([input.revealedMessageId, input.t3FindId].some(id => id != null && (id === row.id || id === row.message.id))) return false;
  const run = info?.run, request = run?.request;
  return !!(run?.wake || request?.live || request?.hasReply || info?.superseded ||
    row.projectedItem?.item?.status === 'cancelled');
}

// A request owns the bar. Keep its launches across steers. A notification
// from another request may add work here, but cannot replace this answer.
function t3ActivityIndex(input, activeRunId, {dock, timing}) {
  const byId = new Map(), attempts = new Map(), requests = [];
  const launches = new Map(), origins = new Map(), returns = new Map();
  // Completed subagent rows can represent synchronous work. Only a later
  // matching wake proves that the provider paused to wait for a result.
  input.timelineEntries.forEach((row, i) => {
    const item = (row.entry ?? row).projectedItem?.item;
    if (t3AutomaticWake(item)) for (const key of t3WakeKeys(item.source)) returns.set(key, i);
  });
  let request, run, ordinal;
  const latest = input.latestRun;
  for (const [i, row] of input.timelineEntries.entries()) {
    const item = (row.entry ?? row).projectedItem?.item;
    const id = item?.runId ?? row.message?.runId ?? row.runId ?? row.proposedPlan?.runId;
    const pos = item?.ordinal ?? row.historyOrdinal;
    const user = row.message?.role === 'user';
    const steer = user && ['steer','promoted_queued_to_steer'].includes(row.message.inputIntent);
    const prompt = user && !steer && !row.message.idleCompaction;
    const gap = input.historyGaps?.some(g => ordinal < g.ordinal && g.ordinal <= pos);
    if (pos != null) ordinal = pos;
    const attempt = row.attempt;
    if (attempt) attempts.set(row.id, attempt);
    // Older pages may omit the attempt. Missing data alone isn't a retry.
    const retry = attempt && attempt.reason !== 'steering_restart' &&
      (run && run.id === id ? run.attempt?.id && attempt.id && run.attempt.id !== attempt.id :
        attempt.attemptOrdinal > 1 || attempt.status === 'superseded');
    const handoff = item?.type === 'handoff';
    const stop = item?.type === 'run_interrupt_result' || (handoff && (item.status !== 'completed' ||
      !(item.toModel && item.fromModelSelections?.length || item.toProviderInstanceId && item.fromProviderInstanceIds?.length)));
    const wake = t3AutomaticWake(item);
    if (!request || prompt || gap || stop || retry || (!handoff && !user && id != null &&
        run && !request.byRun.has(id) && request.transfer?.id !== id && !wake)) {
      if (gap || stop || retry) {
        launches.clear();
        origins.clear();
      }
      request = {id:row.id, agents:new Map(), labels:[], runs:[], byRun:new Map(), foreign:new Map()};
      requests.push(request);
      run = null;
    }
    if (timing?.has(row.id)) request.labels.push(timing.get(row.id));
    if (stop) continue;
    // A confirmed transfer can continue directly with a tool. Defer joining
    // its run so an explicit notification still gets its own provenance.
    if (handoff) {
      if (id != null) request.transfer = {id, reply:run?.reply ?? request};
      continue;
    }
    if (!request.byRun.has(id) && (id != null || !run)) {
      const reply = wake ? t3WakeReply(item, request, run, launches, origins) :
        request.transfer && request.transfer.id === id ? request.transfer.reply : request;
      const delegated = wake && ['delegated_task','subagent'].includes(item.source.kind);
      run = {id, request, reply, delegated, wake:item?.type === 'notification', start:Infinity, end:-Infinity};
      if (id != null) origins.set(id, run);
      request.byRun.set(id, run);
      request.runs.push(run);
    } else if (id != null) run = request.byRun.get(id);
    if (!run) continue;
    run.attempt = attempt ?? run.attempt;
    run.interrupted = ['interrupted','cancelled','failed','rolled_back'].includes(
      run.id === latest?.runId ? latest?.status ?? run.attempt?.status : run.attempt?.status);
    const info = {run, superseded:attempt?.status === 'superseded'};
    byId.set(row.id, info);
    const start = t3Millis(item?.startedAt ?? row.createdAt ?? attempt?.startedAt);
    const end = t3Millis(item?.completedAt ?? row.createdAt ?? attempt?.completedAt);
    if (Number.isFinite(start)) run.start = Math.min(start, run.start);
    if (Number.isFinite(end)) run.end = Math.max(end, run.end);
    if (info.superseded) continue;
    const reply = run.reply;
    if (steer && row.message.createdBy !== 'agent') {
      run.wake = false;
      const prior = request.previous;
      const questions = t3SteerQuestions(row.message.text ?? '');
      if (prior?.final && !t3Deferral(prior.text) &&
          ((prior.run.reply.returnAt ?? -1) < i || questions.length && !t3Progress(t3NoteBody(prior.text)))) prior.direct = true;
      (reply.questions ??= []).push(...questions);
      (reply.steers ??= new Set()).add(item?.id ?? row.id);
      if (row.message.id != null) reply.steers.add(row.message.id);
      request.previous = null;
    } else if (['proposed-plan','html-render','home-widget','mcp-app','sent-message'].includes(row.kind)) {
      request.hasReply = true;
      request.previous = null;
    } else if (row.message?.role === 'assistant') {
      if (!t3BlankReply(row)) {
        request.hasReply = true;
        if (item?.delivery !== 'async') {
          info.final = item?.phase === 'final_answer';
          info.text = row.message.text ?? '';
          // Snapshot overlap here. A command started after this reply does
          // not turn it into a background progress note.
          info.commandPending = run.commandEnd > end;
          run.hasFinal ||= info.final;
          // An explicit reply outranks text inference. Only interpret the reserved
          // heading after a real user steer, never in a standalone answer.
          info.answerLabel = !info.final && !!reply.steers && /^\s*\*\*Answer\*\*[ \t]*\r?\n[ \t]*\r?\n\s*\S/.test(info.text);
          if (info.answerLabel || reply.steers?.has(item?.parentItemId)) {
            info.direct = true;
            reply.questions?.shift();
          } else if (item?.status === 'completed' && !row.message.streaming && info.text.trim()) {
            info.asks = t3RequestsInput(info.text);
            t3MatchReply(reply, info);
          }
          run.last = request.previous = info;
        }
      }
    } else if (t3ActionTypes.has(item?.type) || item?.type === 'subagent' || wake) {
      request.previous = null;
      if (item.type === 'command_execution') {
        run.command = true;
        if (Number.isFinite(end)) run.commandEnd = Math.max(run.commandEnd ?? -Infinity, end);
      }
    }
    const task = t3LaunchId(item);
    if (task || item?.type === 'subagent') {
      for (const key of [task, item.subagentId, item.childThreadId]) {
        if (key == null || launches.has(key)) continue;
        launches.set(key, run);
        if (returns.has(key)) run.reply.returnAt = Math.max(run.reply.returnAt ?? -1, returns.get(key));
      }
    }
    if (item?.type === 'subagent') {
      if (dock?.has(row.id)) request.agents.set(item.subagentId, item);
      if (['pending','running','waiting'].includes(item.status) ||
          item.childThreadId && input.subagentRequests?.has(item.childThreadId)) {
        request.waiting = request.waitingForAgents = true;
      }
    }
    if (item?.type === 'secret_request' && item.secretStatus === 'pending' ||
        item?.type === 'user_input_request' && item.status === 'waiting' && !row.entry?.questionAnswer)
      request.blocked = true;
    // Historical task lists can remain "running" after a newer list and
    // the final answer have completed. Only current work can hold a turn open.
    if (row.message?.streaming || (item?.type !== 'todo_list' && id === latest?.runId &&
        latest?.status !== 'completed' && (row.entry?.toolLifecycleStatus === 'inProgress' ||
        ['running','pending'].includes(item?.status)))) request.busy = true;
  }
  if (!requests.length) requests.push({runs:[], agents:new Map(), labels:[]});
  const current = requests.at(-1);
  const pending = input.t3Pending;
  // The shell reports thread-wide activity. Use it as a fallback only
  // when neither the timeline nor a pending task identifies the owner.
  let assignedAgent = requests.some(r => r.waitingForAgents);
  for (const task of pending?.tasks ?? []) {
    const owner = origins.get(task.runId) ?? launches.get(task.taskId);
    const target = owner?.request ?? current;
    target.waiting = true;
    if (task.kind === 'subagent') target.waitingForAgents = assignedAgent = true;
  }
  current.waitingForAgents ||= pending?.agents && !assignedAgent;
  current.waiting ||= current.waitingForAgents || pending?.threadWait;
  for (const child of input.subagentRequests?.keys() ?? []) {
    const owner = launches.get(child)?.request ?? current;
    owner.blocked = true;
  }
  current.blocked ||= (latest?.status === 'waiting' && !current.waiting) || pending?.blocked ||
    !!input.pendingApprovalRequestIds?.size;
  current.busy ||= input.isWorking || input.runlessWorkActive || activeRunId != null ||
    ['preparing','queued','starting','running'].includes(latest?.status);
  for (const request of requests) request.live = !!(request.busy || request.waiting || request.blocked);
  return {byId, attempts, current, requests};
}

function t3RequestsInput(text) {
  if (!/\?|please|waiting|need|let me know/i.test(text)) return false;
  const prose = t3Prose(text).replace(/^ {0,3}#{1,6}[ \t]+.*$|“[^”\n]*”|"[^"\n]*"|(?:^|\s)['‘][^'’\n]+['’]|\([^()\n]*\?\)/gm, ' ').trim();
  if (/\b(?:please (?:confirm|approve|choose|select)|let me know (?:which|what|whether))\b/i.test(prose) ||
      /\b(?:needs?|waiting (?:on|for)) (?:you|your (?:approval|input|permission|confirmation|decision|choice|help))\b/i.test(prose)) return true;
  // A yes/no answer in the same report isn't an open question. "No
  // downtime expected" after an approval request is still context.
  const ask = prose.replace(/\?\s*(?:[\w -]+ (?:said|says?) )?(?:yes|no)(?=$|[,.!;—])/gi, '.');
  if (/\?[*_)"'’”]*(?:\s*\([^\n]*\))?$/.test(ask)) return true;
  return ask.split(/(?<=[.?!])\s+|\n+/).some(s => {
    if (/^[-*+]\s.+\?\s*\S/.test(s) || /^[-*+]\s.*\?$/.test(s) && /\?\s+[\w -]+ (?:says|thinks|believes)\b/i.test(ask)) return false;
    if (!s.includes('?')) return /^(?:(?:I|we) (?:still )?need|(?:I['’]m |we['’]re )?waiting (?:on|for)|need) (?:approval|permission|confirmation|input)(?:[.!…]|$| (?:from you|before|to|here)\b)/i.test(s) && !/,\s+so\b/i.test(s);
    return /\b(?:(?:should|shall|may|can) (?:I|we)|(?:are|can|could|would|do|did|will) you|want (?:(?:me|us) )?to|ready to|does (?:it|this|that) .*your|which (?:branch|option|one|target|version))\b/i.test(s) ||
      /\b(?:(?:what|which|where) .*\b(?:should|would|do you)|(?:ok(?:ay)?|safe|fine) (?:to|for)|does (?:this|that) .*(?:look|sound))\b/i.test(s) ||
      (!/^(?:why|how|when|is this)\b/i.test(s) && /\bor\b/i.test(s));
  });
}

// Read the conversation backwards. The last completed response stays inline.
// A run footer is a possible endpoint, never proof that earlier text is an
// independent answer. The provider can end a run just to wait for children.
function t3UpdateIds(rows, input, index, {retained}) {
  const updates = new Set(), answered = new Set(), charts = new Set();
  for (let i = rows.length - 1; i >= 0; --i) {
    const row = rows[i], info = index.byId.get(row.id);
    if (!info || info.superseded || info.run.interrupted || info.run.request.live || retained?.has(row.id)) continue;
    const {run} = info, {reply} = run;
    if (row.kind === 'html-render') {
      charts.add(reply);
      continue;
    }
    const {message} = row, item = row.projectedItem?.item;
    if (row.kind !== 'message' || message.role !== 'assistant' || !message.text?.trim() ||
        item?.type !== 'assistant_message' || item.status !== 'completed' ||
        message.streaming || item.delivery === 'async') continue;

    const terminal = info.final || (item.phase == null && (row.showAssistantMeta || row.assistantMetaBelow));
    const later = answered.has(reply) || (item.phase === 'commentary' && charts.has(reply));
    if (terminal) answered.add(reply);
    if (!later || info.direct || message.attachments?.length || message.mediaSizes && Object.keys(message.mediaSizes).length ||
        (/!\[|<img\b/i.test(message.text) && /!\[[^\]]*\](?:\(|\[)|<img\b/i.test(t3Prose(message.text))) ||
        info.asks ||
        [input.revealedMessageId,input.t3FindId].some(id => id != null && (id === row.id || id === message.id))) continue;
    updates.add(row.id);
  }
  return updates;
}

function t3ToolLabel(entry, classify) {
  switch (entry.itemType) {
    case 'file_search': case 'web_search': return 'Searching…';
    case 'file_change': return 'Editing…';
    case 'command_execution': return 'Running…';
  }
  const name = entry.projectedItem.item.toolName;
  if (name === 't3_thread_wait' || name === 'mcp__t3_code_direct__t3_thread_wait') return 'Waiting';
  if (entry.toolSurface === 'browser') return 'Browsing…';
  switch (classify?.(entry)) {
    case 'read': return 'Reading…';
    case 'search': case 'file-search': case 'code-search': return 'Searching…';
    case 'browser': return 'Browsing…';
    case 'edit': return 'Editing…';
    case 'command': return 'Running…';
    default: return 'Using tool…';
  }
}

function t3LiveLabel(input, activeRunId, {current, byId}, running, folds) {
  if (current.blocked) return 'Waiting for input';
  if (!current.live) return null;
  const latest = input.latestRun;
  const runId = activeRunId ?? latest?.runId;
  const run = current.runs.findLast(r => r.id === runId);
  // Nightly normalizes old reasoning to completed before grouping. Read those
  // rows, including retries and plans that aren't part of the collapsed bar.
  const rows = folds.liveRows ?? input.timelineEntries;
  let writing = false, foreground;
  if (run && !latest?.turnEnded && !['completed','failed','cancelled','interrupted','rolled_back'].includes(latest?.status)) {
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i], info = byId.get(row.id);
      if (info?.run !== run || info.superseded) continue;
      const entry = row.entry, item = (entry ?? row).projectedItem?.item;
      const active = item?.status === 'running' && !item.deferredWork &&
        (entry?.toolLifecycleStatus == null || entry.toolLifecycleStatus === 'inProgress');
      if (active && item.type === 'error' && item.retry != null) return 'Retrying…';
      if (row.message?.role === 'assistant' || row.kind === 'proposed-plan') {
        writing = row.message?.streaming || row.proposedPlan?.streaming;
        break;
      }
      // Don't resurrect a background command when newer foreground work ends.
      if (foreground === undefined && entry && (entry.itemType === 'reasoning' || t3ActionTypes.has(entry.itemType)))
        foreground = active ? entry : null;
    }
  }
  if (input.t3Pending?.threadWait) return 'Waiting';
  if (!running && current.waiting) return current.waitingForAgents ? 'Waiting for agents' : 'Waiting';
  if (writing) return 'Writing…';
  if (foreground?.itemType === 'reasoning') return 'Thinking…';
  if (foreground) return t3ToolLabel(foreground, folds.classify);
  if (['preparing','queued','starting'].includes(latest?.status)) return 'Starting…';
  return 'Working…';
}

// Sum non-overlapping run intervals. Time between unrelated wakes is idle.
function t3BarTiming(bar, request) {
  let start = Infinity, end = -Infinity, duration = 0;
  for (const run of request.runs) {
    if (!Number.isFinite(run.start)) continue;
    start = Math.min(start, run.start);
    if (run.end >= run.start) {
      duration += Math.max(0, run.end - Math.max(run.start, end));
      end = Math.max(end, run.end);
    }
  }
  if (Number.isFinite(start)) bar.t3Start = start;
  if (end >= start) {
    bar.t3End = start + duration;
  }
  if (request.labels.length) bar.t3Timing = request.labels.join('\n');
}

// Collect work before virtualization. Keep every written update in place
// throughout streaming, tool calls, child waits, and automatic follow-ups.
function t3ActivityRows(rows, input, activeRunId, folds = {}, author) {
  const index = t3ActivityIndex(input, activeRunId, folds);
  const {current, byId, attempts} = index;
  const updates = t3UpdateIds(rows, input, index, folds);
  const output = [];
  const working = rows.find(row => row.kind === 'working');
  const running = input.isWorking && !current.blocked && !input.latestRun?.turnEnded &&
    !['waiting','completed','failed','interrupted','cancelled','rolled_back'].includes(input.latestRun?.status);
  const useTimer = !working?.compacting && input.worktreeSetup?.phase !== 'running' &&
    input.toolCallVisibility !== 'zen';
  function ensureBar(request, first) {
    if (!request.bar) {
      request.bar = {kind:'work', id:'t3-activity:' + (request.id ?? first.id), createdAt:first.createdAt,
        groupedEntries:[], isExpandedToolGroup:false, t3Activity:true};
      output.push(request.bar);
    }
    return request.bar;
  }
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const group = row.t3Entries ?? row.groupedEntries;
    const info = byId.get(row.id) ?? (group?.length === 1 ? byId.get(group[0].id) : null);
    const request = info?.run.request ?? current;
    if (useTimer && (row.kind === 'working' || (row.kind === 'thinking' && !row.groupId)) &&
        (current.live || current.bar)) {
      ensureBar(current, row);
      continue;
    }
    if (t3HideBlank(row, info, input)) continue;
    if (row.kind === 'message' && (row.message.role === 'assistant' ||
        ['steer','promoted_queued_to_steer'].includes(row.message.inputIntent))) {
      // Remember the insertion point even when the first tool arrives later.
      if (!request.bar) request.before ??= output.length;
      if (request.agents.size || (request === current && request.live && useTimer)) ensureBar(request, row);
    }
    let entries = group;
    if (row.kind === 'message' && updates.has(row.id)) {
      entries = [{id:row.id, runId:row.message.runId, createdAt:row.createdAt, itemType:'assistant_message',
        projectedItem:row.projectedItem, updateRow:row}];
    } else if (entries?.length === 1 && !request.live && !info?.superseded &&
        request.bar && t3BackgroundUpdate(entries[0].projectedItem?.item)) {
      entries = [{...entries[0], t3Background:true}];
    }
    if (!entries?.length || row.isExpandedToolGroup || !entries.some(t3ActivityEligible)) {
      // Give a completed side answer its own native reply controls. This
      // also keeps it outside a closed progress step during live work.
      if ((info?.direct || info?.asks) && row.kind === 'message')
        output.push({...row, t3Direct:true, t3AnswerLabel:info.answerLabel,
          ...!row.message.streaming && !row.assistantMetaBelow && {showAssistantMeta:true, showAssistantCopyButton:true}});
      else output.push(row);
      continue;
    }
    if (row.expanded && rows[i+1]?.isExpandedToolGroup && rows[i+1].id === row.groupId + ':details') i++;
    for (const entry of entries) {
      // A native group can span several runs, including abandoned attempts.
      const owner = byId.get(entry.id)?.run.request ?? request;
      if (!t3ActivityEligible(entry)) {
        output.push({kind:'work', id:entry.id, createdAt:entry.createdAt,
          groupedEntries:[entry], isExpandedToolGroup:false});
      } else ensureBar(owner, entry).groupedEntries.push(entry);
    }
  }
  if (useTimer && current.live && !current.bar && !rows.some(r => r.kind === 'turn-fold'))
    ensureBar(current, working ?? rows.at(-1) ?? {id:'pending'});
  if (working?.agents?.dock) {
    for (const agent of working.agents.dock.agents) current.agents.set(agent.subagentId, agent);
  }
  // Move only upward, and only within the same request. Apply positions in
  // reverse so adding an agent-only row cannot invalidate a later index.
  for (let i = index.requests.length - 1; i >= 0; i--) {
    const request = index.requests[i], agents = request.agents;
    if (!request.bar && agents.size && folds.dock?.forRun) {
      const first = output.findLastIndex(r => byId.get(r.id)?.run.request === request);
      if (first >= 0) {
        ensureBar(request, output[first]);
        output.splice(first + 1, 0, output.pop());
      }
    }
    const bar = request.bar;
    if (!bar) continue;
    if (agents.size) bar.t3Agents = folds.dock?.forRun?.(request.id, [...agents.values()]);
    t3BarTiming(bar, request);
    if (request.before != null && output[request.before] !== bar) {
      const pos = output.indexOf(bar, request.before + 1);
      if (pos >= 0) output.splice(request.before, 0, output.splice(pos, 1)[0]);
    }
    if (request === current && useTimer) {
      bar.t3Live = current.live && !current.blocked;
      bar.t3Working = working;
      const activeStart = t3Millis(input.activeTurnStartedAt ?? working?.createdAt);
      if (current.live && Number.isFinite(activeStart)) {
        bar.t3Start = Math.min(bar.t3Start ?? Infinity, activeStart);
      }
      bar.t3Status = t3LiveLabel(input, activeRunId, index, running, folds);
    }
  }
  const compact = t3CondenseNotices(t3CompactRows(output, input.historyGaps, author), input.historyGaps, attempts);
  return folds.footer ? folds.footer(compact) : compact;
}

// Retain only the bounds of a gallery, not another reference to every tool result.
function t3GallerySource(entries) {
  const first = entries[0], last = entries.at(-1);
  return {firstId:first.id, runId:first.runId === last.runId ? first.runId : null,
    start:first.projectedItem?.item.ordinal, end:last.projectedItem?.item.ordinal};
}

function t3CompactRows(rows, gaps, author) {
  const out = [];
  let lastSteer, images, lastGallery;
  for (let row of rows) {
    const item = row.projectedItem?.item;
    const msg = row.message;
    const steer = row.kind === 'message' && msg?.role === 'user' && msg.createdBy === 'agent' &&
      (msg.inputIntent === 'steer' || msg.inputIntent === 'promoted_queued_to_steer') &&
      item?.status === 'completed' && !item.modelSwitch && !item.freshContext &&
      !msg.id?.startsWith('thread:import:') && author(msg).attribution === 'agent';
    if (steer && lastSteer && msg.runId != null && msg.runId === lastSteer.message.runId &&
        !gaps?.some(g => lastSteer.projectedItem.item.ordinal < g.ordinal && g.ordinal <= item.ordinal)) {
      out[out.length - 1] = {...lastSteer, groupedWithNext:true};
      row = {...row, groupedWithPrevious:true, continuesSteer:true};
    }
    lastSteer = steer ? row : null;

    // Match the native gallery's first-seen order and completed-over-pending
    // behavior. Only join uninterrupted groups from the same run.
    const group = row.kind === 'viewed-images' ? row.t3Source : null;
    const prev = out.at(-1);
    if (group?.runId != null && group.runId === lastGallery?.runId &&
        !gaps?.some(g => lastGallery.end == null || group.start == null ||
          (lastGallery.end < g.ordinal && g.ordinal <= group.start))) {
      if (!images) {
        images = new Map(prev.images.map((image, index) => [image.path, index]));
        out[out.length - 1] = {...prev, images:prev.images.slice()};
      }
      const merged = out.at(-1).images;
      for (const image of row.images) {
        const index = images.get(image.path);
        if (index == null) {
          images.set(image.path, merged.length);
          merged.push(image);
        } else {
          const old = merged[index];
          merged[index] = {...image, pending:old.pending && image.pending, dimensions:image.dimensions ?? old.dimensions};
        }
      }
    } else {
      images = null;
      out.push(row);
    }
    lastGallery = group;
  }
  return out;
}

function t3SameActivity(a, b) {
  return a.t3Live === b.t3Live && a.t3Status === b.t3Status && a.t3Working === b.t3Working &&
    a.t3Start === b.t3Start && a.t3End === b.t3End &&
    a.t3Recovery === b.t3Recovery && a.t3Timing === b.t3Timing &&
    (a.t3Agents === b.t3Agents || t3AgentDock.sameRun(a.t3Agents, b.t3Agents));
}

function t3TemporaryImagePath(path) {
  // No-project chats also put disposable tool output in T3's scratch folder.
  return /^\/(?:private\/)?(?:tmp\/|var\/folders\/[^/]+\/[^/]+\/T\/)/.test(path) ||
    /^(?:[A-Za-z]:)?\/(?:Users|home)\/[^/]+\/\.t3\/scratch\//.test(path.replaceAll('\\', '/'));
}

function t3MakeGallery(React, Context, Gallery) {
  const expanded = new WeakMap();
  const h = React.createElement;
  // Files viewed by a tool may be removed before the user returns to the chat.
  // Keep only small, detached canvases, never the original or its signed URL.
  const previewLimit = 48;
  const previews = new Map();
  function Unavailable({id, name}) {
    // An expired tool screenshot without a cached preview has nothing to show.
    const [preview] = React.useState(() => previews.get(id));
    if (!preview) return null;
    const label = name + ' · Saved preview only. Original unavailable.';
    return h('canvas', {role:'img', 'aria-label':label, title:label,
      width:preview.width, height:preview.height, className:'rounded-lg max-w-full max-h-40',
      style:{width:'auto', height:'auto', objectFit:'contain'},
      ref:node => { if (node) node.getContext('2d')?.drawImage(preview, 0, 0); }});
  }
  function previewProps(thread, rowId, path, index) {
    if (!t3TemporaryImagePath(path)) return;
    const id = JSON.stringify([thread.environmentId, thread.threadId, rowId, path]);
    function remember(event) {
      const img = event.currentTarget;
      if (!img.naturalWidth || !img.naturalHeight) return;
      const scale = Math.min(1, 320 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(scale * img.naturalWidth));
      canvas.height = Math.max(1, Math.round(scale * img.naturalHeight));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      previews.delete(id);
      previews.set(id, canvas);
      if (previews.size > previewLimit) previews.delete(previews.keys().next().value);
    }
    return {t3Preload:{loading:index < previewLimit ? 'eager' : 'lazy', onLoadCapture:remember}, t3Unavailable:() =>
      h(Unavailable, {key:id, id, name:path.split(/[\\/]/).pop()})};
  }
  function WithPreviews({row}) {
    const {threadRef} = React.use(Context);
    const gallery = React.useMemo(() => !threadRef ? row : {...row, images:row.images.map((image, index) => ({
      ...image, t3Preview:previewProps(threadRef, row.id, image.path, index)
    }))}, [row, threadRef]);
    return h(Gallery, {row:gallery});
  }
  return function T3Gallery({row}) {
    const {workGroupViewState:owner, threadRef} = React.use(Context);
    const [, refresh] = React.useReducer(n => n + 1, 0);
    const open = expanded.get(owner)?.has(row.id) ?? false;
    const host = React.useRef(null);
    const [count, setCount] = React.useState(0);
    const collapsible = row.images.length > 4;
    // An expired image without a preview renders nothing. Fold the remaining
    // children in order, including replacements and saved canvases.
    React.useLayoutEffect(() => {
      const gallery = host.current?.querySelector('[data-image-gallery]');
      if (!gallery) return;
      const update = () => {
        setCount(gallery.childElementCount);
        // Nightly uses an !important display utility on loaded images.
        for (const [index, child] of Array.from(gallery.children).entries()) {
          if (!open && index >= 4) child.style.setProperty('display', 'none', 'important');
          else if (child.style.display === 'none') child.style.removeProperty('display');
        }
      };
      const observer = new MutationObserver(update);
      observer.observe(gallery, {childList:true});
      update();
      return () => observer.disconnect();
    }, [collapsible, threadRef, open]);
    if (!collapsible) return h(WithPreviews, {row});
    function toggle() {
      if (!expanded.has(owner)) expanded.set(owner, new Set());
      const ids = expanded.get(owner);
      if (open) ids.delete(row.id);
      else ids.add(row.id);
      refresh();
    }
    // Keep the overflow mounted so temporary originals can load before cleanup.
    return h('div', {className:'t3-gallery', ref:host},
      h(WithPreviews, {row}),
      count > 4 && h('button', {type:'button', 'aria-expanded':open, onClick:toggle,
        'aria-label':open ? 'Show fewer images' : 'Show all ' + count + ' images'},
        open ? 'Show fewer' : '+' + (count - 4) + ' more'));
  };
}

// Keep the original notice rows, including their individual timestamps.
function t3CondenseNotices(rows, gaps, attempts) {
  function singleEntry(row) {
    if (row?.kind === 'work' && !row.t3Activity && !row.isExpandedToolGroup &&
        row.groupedEntries.length === 1) return row.groupedEntries[0];
  }
  function notice(row) {
    const item = singleEntry(row)?.projectedItem?.item;
    if (item?.status === 'completed') return item;
  }
  function cancelledTool(row) {
    const entry = singleEntry(row), item = entry?.projectedItem?.item;
    if (entry?.runId != null && item?.type === 'dynamic_tool' && item.status === 'cancelled') return entry;
  }
  function pair(i, offset = 1) {
    const stop = notice(rows[i]);
    if (stop?.type !== 'system_notice' ||
        stop.message !== 'Cancelled because the server shut down before the provider work completed.') return false;
    const resume = notice(rows[i + offset]);
    return resume?.type === 'notification' && resume.source?.kind === 'system' &&
      resume.summary === 'T3 Code restarted and resumed this turn' && resume.outcome === 'updated';
  }
  // T3 can place the preceding reply's time and copy controls after a
  // shutdown notice. Keep them visible with their reply, outside the details.
  for (let i = 0; i + 2 < rows.length; i++) {
    const meta = rows[i + 1];
    if (meta.kind !== 'assistant-meta' || !pair(i, 2)) continue;
    const stop = notice(rows[i]), resume = notice(rows[i + 2]);
    if (stop.runId == null || meta.message?.runId !== stop.runId ||
        gaps?.some(g => stop.ordinal < g.ordinal && g.ordinal <= resume.ordinal)) continue;
    rows[i + 1] = rows[i];
    rows[i] = meta;
  }
  const result = [];
  for (let i = 0; i < rows.length; i++) {
    // Pair before Nightly positions the assistant footer. A lone stop must
    // stay visible until the next row explicitly confirms a user resume.
    const row = rows[i], stop = row.kind === 'event' && row.projectedItem?.item;
    if (stop?.type === 'run_interrupt_result' && stop.status === 'interrupted' &&
        stop.message === 'Stopped by user' && !row.stoppedBy) {
      const next = rows[i + 1], resume = notice(next);
      if (resume?.type === 'notification' && resume.source?.kind === 'system' &&
          resume.outcome === 'updated' && resume.summary === 'Resumed thread' && !resume.detail &&
          !gaps?.some(g => stop.ordinal < g.ordinal && g.ordinal <= resume.ordinal)) {
        result.push({...next, id:'t3-user-resume:' + row.id,
          t3Recovery:{originals:[row, next], userResume:true}});
        i++;
        continue;
      }
    }
    const tool = cancelledTool(rows[i]);
    if (tool) {
      let end = i + 1;
      for (; end < rows.length; end++) {
        const next = cancelledTool(rows[end]);
        if (!next || next.runId !== tool.runId || attempts.get(tool.id)?.id !== attempts.get(next.id)?.id ||
            gaps?.some(g => tool.projectedItem.item.ordinal < g.ordinal && g.ordinal <= next.projectedItem.item.ordinal)) break;
      }
      if (end > i + 1) {
        const originals = rows.slice(i, end);
        result.push({...rows[i], id:'t3-cancelled:' + rows[i].id,
          groupedEntries:originals.map(row => row.groupedEntries[0]),
          t3Recovery:{originals, count:originals.length, cancelled:true}});
        i = end - 1;
        continue;
      }
    }
    if (!pair(i)) {
      result.push(rows[i]);
      continue;
    }
    let end = i + 2, count = 1;
    while (end < rows.length) {
      const row = rows[end];
      const stopped = row.kind === 'context-compaction' && !row.active && !row.failed && !row.compacted;
      if (!pair(stopped ? end + 1 : end)) break;
      end += stopped ? 3 : 2;
      count++;
    }
    const first = notice(rows[i]), last = notice(rows[end - 1]);
    if (gaps?.some(gap => first.ordinal < gap.ordinal && gap.ordinal <= last.ordinal)) {
      result.push(...rows.slice(i, end));
    } else {
      const originals = rows.slice(i, end);
      result.push({...rows[i], id:'t3-restart:' + rows[i].id,
        groupedEntries:originals.flatMap(row => row.groupedEntries ?? []),
        t3Recovery:{originals, count}});
    }
    i = end - 1;
  }
  return result;
}

function t3MakeRecovery(React, Work, Compaction, Logo) {
  const h = React.createElement;
  function icon(d) {
    return h('svg', {viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'aria-hidden':true,
      strokeWidth:1.75, strokeLinecap:'round', strokeLinejoin:'round'}, h('path', {d}));
  }
  const clock = new Intl.DateTimeFormat(undefined, {hour:'numeric', minute:'2-digit', second:'2-digit'});
  function time(row) {
    const at = t3Millis(row.createdAt);
    return Number.isFinite(at) && h('time', null, clock.format(at));
  }
  function userDivider([stop, resume]) {
    const mark = Logo ? h(Logo, {'aria-hidden':true}) : 'T3';
    const square = icon('M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9h6v6H9z');
    return h('details', {className:'t3-user-resume'},
      h('summary', {title:'Stop and resume details'},
        h('span', null, square, 'Stopped'), icon('M5 12h14m-7-7 7 7-7 7'),
        h('span', null, mark, 'Resumed')),
      h('div', {className:'t3-resume-events'},
        h('div', null, square, h('span', null, h('strong', null, 'Run interrupted'), ' ', stop.projectedItem.item.message), time(stop)),
        h('div', null, mark, h('strong', null, resume.groupedEntries[0].projectedItem.item.summary), time(resume))));
  }
  return function Recovery({t3Recovery:{originals, count, cancelled, userResume}}) {
    if (userResume) return userDivider(originals);
    const stopped = cancelled ? 0 : originals.length - count * 2;
    const summary = cancelled ? h('summary', null, count + ' cancelled tool calls') :
      h('summary', null,
        icon('M3 11a9 9 0 1 1 2.4 7M3 4v7h7'),
        h('span', null, count === 1 ? 'Resumed after restart' : 'Resumed after ' + count + ' restarts',
          stopped > 0 && ' · Compaction stopped' + (stopped > 1 ? ' ×' + stopped : '')),
        icon('m6 9 6 6 6-6'));
    return h('details', {className:cancelled ? 't3-recovery' : 't3-recovery t3-restart'},
      summary,
      originals.map(row => row.kind === 'context-compaction' ?
        h(Compaction, {key:row.id, row}) :
        h(Work, {key:row.id, anchorKey:row.id, groupedEntries:row.groupedEntries,
          isExpandedToolGroup:false, displayLabel:row.displayLabel})));
  };
}

const t3ActionTypes = new Set(['command_execution', 'dynamic_tool', 'file_change', 'file_search', 'web_search']);
function t3ActivityEligible(entry) {
  const item = entry.projectedItem?.item;
  if (!item || item.deferredWork || ['cancelled', 'interrupted', 'waiting'].includes(item.status) ||
      ['declined', 'stopped'].includes(entry.toolLifecycleStatus)) return false;
  if (entry.updateRow || entry.t3Background) return true;
  if (item.type === 'user_input_request') return !!entry.questionAnswer;
  if (t3ActionTypes.has(item.type)) return true;
  return entry.tone !== 'error' && item.status !== 'failed' &&
    (item.type === 'reasoning' || item.type === 'todo_list');
}

// Show only the excerpt supplied by the timeline. Expanding still uses
// Nightly's reader, including its on-demand loading of longer entries.
function t3ThoughtPreview(entry, live) {
  const item = entry.projectedItem.item;
  const clean = s => String(s ?? '').replace(/^#{1,6}\s+/, '').replace(/\*\*|__|`/g, '').trim();
  const lines = String(entry.detail || item.text || '').trim().split(/\r?\n/).map(clean).filter(Boolean);
  const title = clean(item.title);
  let name = /^(thinking|thought|reasoning)[.…]*$/i.test(title) ? '' : title;
  if (!name && lines.length > 1 && lines[0].length < 80) name = lines[0];
  if (name && lines[0] === name) lines.shift();
  return [name || (live ? 'Thinking' : 'Thought'), (lines[0] || '').slice(0, 300)];
}

// Use only the recorded diagnostic. Leave full logs and deferred output to
// Nightly's inspector rather than fetching them for every failed call.
function t3ActionError(item) {
  function message(value, depth = 0) {
    if (!value || depth > 8) return '';
    if (typeof value === 'string') {
      const text = value.trim();
      if (text.length < 32768 && (text.startsWith('{') || text.startsWith('['))) {
        try { return message(JSON.parse(text), depth + 1); } catch {}
      }
      return text;
    }
    if (Array.isArray(value)) {
      for (const part of value) {
        const text = message(part, depth + 1);
        if (text) return text;
      }
      return '';
    }
    if (typeof value !== 'object') return '';
    for (const key of ['error','message','stderr','structuredContent','content','text']) {
      const text = message(value[key], depth + 1);
      if (text) return text;
    }
    return '';
  }
  const raw = message(item.failure) || message(item.output);
  const lines = raw.slice(-8192).replace(/\x1b\[[0-9;]*m/g, '').split(/[\r\n]+/).map(s => s.trim()).filter(Boolean);
  const reason = lines.findLast(s => /error\b|failed\b|denied\b|not found|no such file|timed out|^fatal:/i.test(s)) || lines.at(-1);
  const code = item.exitCode ? 'Exit code ' + item.exitCode : '';
  return [code, reason?.slice(0, 300)].filter(Boolean).join(' · ') ||
    (item.outputOmitted ? 'Open the call for its output.' : 'No error message recorded.');
}

// Work from recorded outcomes. Never infer a successful install, published
// release or recovery from a later assistant message or the end of a turn.
function t3ActionReport(newest, running, failedAction) {
  const states = new Map(), later = new Map(), files = new Set(), points = new Map();
  const failures = [], totals = new Map();
  function point(key, title, body) {
    if (!points.has(key)) points.set(key, {key, title, body});
  }
  for (const entry of newest) {
    const item = entry.projectedItem.item;
    const command = entry.rawCommand ?? entry.command ?? item.input;
    const cmd = item.type === 'command_execution' && typeof command === 'string' ? command.trim() : '';
    const run = item.runId ?? entry.runId;
    const retry = cmd && run && [run, item.cwd ?? entry.cwd, cmd].join('\0');
    const active = running && entry.toolLifecycleStatus === 'inProgress';
    const failed = failedAction(entry);
    const ok = item.status === 'completed' && !failed;
    if (active && !failed && /(?:^|[._])(?:thread_wait|wait_for_agents|wait_for_completion)$/.test(item.toolName || ''))
      point('Waiting','Waiting for work to finish','The tool is still waiting for a result.');
    if (failed) {
      const state = later.get(retry) || 'Failed';
      failures.push(entry);
      states.set(entry, state);
      totals.set(state, (totals.get(state) ?? 0) + 1);
    }
    if (retry && !later.has(retry))
      later.set(retry, ok && item.exitCode === 0 ? 'Recovered' : active ? 'Retrying' : 'Failed');
    if (!ok) continue;
    if (item.type === 'file_change') {
      for (const path of entry.changedFiles ?? item.changes?.map(c => c.path) ?? [item.fileName])
        if (path) files.add(path);
    }
    if (item.exitCode !== 0 || !cmd || /[;&|<>\n$]/.test(cmd)) continue;
    if (/^(?:(?:npm|pnpm|yarn|bun) (?:run )?test\b|node --test\b|(?:npx )?(?:vitest|jest|pytest)\b|(?:go|cargo|swift) test\b|python3? -m (?:pytest|unittest)\b)/.test(cmd)) {
      const output = typeof item.output === 'string' ? item.output : '';
      const count = output.match(/(?:^|\n)\s*(?:# pass |Tests\s+)(\d+)(?: passed\b|[ \r]*$)/m)?.[1];
      point('test', count && +count ? count+(count === '1' ? ' test' : ' tests')+' passed' : 'Test command completed',
        'This test command exited successfully. See All actions for the full output.');
    } else if (/^(?:(?:npm|pnpm|yarn|bun) (?:run )?build|(?:swift|cargo|go) build)\b/.test(cmd)) {
      point('build','Build command completed','The build exited successfully. See All actions for the full output.');
    } else if (/^git (?:commit|push)(?:\s|$)/.test(cmd) && !/--dry-run|\s-n\b|--help/.test(cmd)) {
      const verb = cmd.split(' ')[1];
      point(verb, 'Git '+verb+' completed', 'The command exited successfully.');
    }
  }
  const highlights = [];
  for (const state of ['Failed','Retrying']) if (totals.has(state)) {
    const n = totals.get(state), noun = n === 1 ? 'action' : 'actions';
    highlights.push({key:state, title:state === 'Failed' ? n+' '+noun+' failed' : 'Retrying '+n+' '+noun,
      items:failures.filter(entry => states.get(entry) === state)});
  }
  if (points.has('Waiting')) { highlights.push(points.get('Waiting')); points.delete('Waiting'); }
  if (files.size) highlights.push({key:'files', title:'Changed '+files.size+(files.size === 1 ? ' file' : ' files'), body:[...files].join('\n')});
  highlights.push(...points.values());
  return {states, failures, totals, highlights:highlights.slice(0,5)};
}


function t3MakeActivity({React, Context, Status, Thought, Inspector, labelFor, useText, Answer, hasFailure,
    Update, Elapsed, AgentToggle, BackgroundSetup}) {
  function failedAction(entry) {
    const item = entry.projectedItem.item;
    return hasFailure(entry) || item.status === 'failed' || !!item.failure || !!item.exitCode;
  }
  const h = React.createElement;
  const memory = new WeakMap();
  const clock = new Intl.DateTimeFormat(undefined, {hour:'numeric', minute:'2-digit'});
  const millis = t3Millis;
  function duration(ms) {
    if (!Number.isFinite(ms) || ms < 0) return '';
    if (ms < 1000) return '<1s';
    const s = Math.floor(ms / 1000);
    if (s < 60) return s + 's';
    if (s < 3600) return Math.floor(s / 60) + 'm ' + s % 60 + 's';
    return Math.floor(s / 3600) + 'h ' + Math.floor(s / 60) % 60 + 'm';
  }
  const paths = {
    thoughts: 'M12 18V5a3 3 0 0 0-5.88-.84A4 4 0 0 0 3.5 10a4 4 0 0 0 .7 6.5A4 4 0 1 0 12 18Zm0 0V5a3 3 0 0 1 5.88-.84A4 4 0 0 1 20.5 10a4 4 0 0 1-.7 6.5A4 4 0 1 1 12 18ZM6.1 4.2l.3 1.6m11.5-1.6-.3 1.6M3.5 10l1.3-.7m15.7.7-1.3-.7M4.2 16.5a5 5 0 0 0 2 .5m13.6-.5a5 5 0 0 1-2 .5M9 12q3-1 3-5 0 4 3 5',
    updates: 'M4 4h16v13H9l-5 4ZM8 9h8M8 13h5',
    questions: 'M21 11.5a9 9 0 0 1-13 8L3 21l1.5-5a9 9 0 1 1 16.5-4.5Z',
    actions: 'm4 5 7 7-7 7m10 0h6',
    tasks: 'm3 5 1.5 1.5L7 3.8M11 5h10M11 12h10M11 19h10M3 10h4v4H3zM3 17h4v4H3z',
    failed:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M12 7v6m0 3v.01',
    Waiting:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
    Retrying:'M3 11a9 9 0 1 1 2.4 7M3 4v7h7',
    timeline:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
    files:'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h4',
    test:'M9 3h6m-5 0v7L4 20h16l-6-10V3M8 14h8',
    build:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10',
    commit:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 12h6m8 0h6',
    push:'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
    arrow: 'm9 6 6 6-6 6', done: 'm5 12 4 4 10-10'
  };
  function icon(name) {
    return h('svg', {className:'t3-act-'+name, viewBox:'0 0 24 24', fill:'none', stroke:'currentColor',
      strokeWidth:1.7, strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':true},
      h('path', {d:paths[name]}));
  }
  function category(entry) {
    if (entry.updateRow || entry.t3Background) return 'updates';
    if (entry.itemType === 'user_input_request') return 'questions';
    return entry.itemType === 'reasoning' ? 'thoughts' : entry.itemType === 'todo_list' ? 'tasks' : 'actions';
  }
  function progress(item) {
    const steps = item.steps ?? [];
    return steps.length ? steps.filter(s => s.status === 'completed').length + '/' + steps.length : '0/0';
  }
  function analyse(entries, running, start = Infinity, end = -Infinity) {
    const hasBounds = Number.isFinite(start) && Number.isFinite(end);
    let thoughts = 0, actions = 0, questions = 0, updates = 0, tasks;
    for (const entry of entries) {
      const item = entry.projectedItem.item;
      const type = category(entry);
      if (type === 'thoughts') thoughts++;
      if (type === 'questions') questions++;
      if (entry.updateRow) updates++;
      if (type === 'actions') actions++;
      if (type === 'tasks') tasks = item;
      if (hasBounds) continue;
      const from = millis(item.startedAt), to = millis(item.completedAt);
      if (Number.isFinite(from)) start = Math.min(start, from);
      if (Number.isFinite(to)) end = Math.max(end, to);
    }
    return {thoughts, actions, questions, updates, tasks, start, end, running};
  }
  function Total({info, createdAt, label}) {
    // Use Nightly's own ticking clock, including its remote machine offset.
    const native = info.running && createdAt != null;
    const [mounted] = React.useState(Date.now);
    const [now, setNow] = React.useState(Date.now);
    React.useEffect(() => {
      if (!info.running || native) return;
      const timer = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(timer);
    }, [info.running, native]);
    const start = Number.isFinite(info.start) ? info.start : mounted;
    const time = native ? h(Elapsed, {createdAt}) : duration((info.running ? now : info.end) - start);
    return h('span', {className:'t3-act-total', 'data-running':info.running || undefined},
      info.running && h('span', {className:'t3-sg-dot live', 'aria-hidden':true}),
      !info.running && h('span', {className:label ? 't3-act-blocked' : 't3-act-check', 'aria-hidden':true},
        label ? icon('questions') : icon('done')),
      h('span', {className:'t3-act-status'}, label || (info.running ? 'Working…' : time ? 'Worked for' : 'Activity')),
      time && h('span', {className:'t3-act-elapsed'}, time));
  }
  function Question({entry}) {
    const questions = entry.projectedItem.item.questions?.map(q => q.options ? q : {...q,options:[]});
    const answer = entry.questionAnswer;
    // Older answers may only have the prompt on the request. Keep Nightly’s
    // answer renderer for option labels, attachments and thread search.
    const prompts = {...answer.questionTextById};
    for (const q of questions ?? []) {
      if (Object.hasOwn(answer.answers ?? {}, q.id) || Object.hasOwn(answer.attachmentsByQuestionId ?? {}, q.id))
        prompts[q.id] ||= q.question;
    }
    return h('div', {className:'t3-act-qa'},
      h(Answer, {answer:{...answer, questionTextById:prompts}, questions, hidden:false}));
  }
  // Scroll just the list. Store the first visible entry with its offset so
  // arriving work and virtualized remounts don't move someone reading history.
  function Window({title, rows, positions, children}) {
    const ref = React.useRef(null), counter = React.useRef(null), revealed = React.useRef(null);
    React.useLayoutEffect(() => {
      const list = ref.current, contents = list.firstElementChild;
      const items = contents.children;
      const saved = positions.get(title);
      if (saved && saved.top) {
        const index = rows.findIndex(row => row.id === saved.id);
        list.scrollTop = items[index] ? items[index].offsetTop + saved.offset : saved.top;
      }
      function measure() {
        const top = list.scrollTop, bottom = top + list.clientHeight;
        const before = top > 1, after = bottom < list.scrollHeight - 1;
        list.classList.toggle('has-before',before);
        list.classList.toggle('has-after',after);
        // Only inspect the rows inside the window, even for long tool logs.
        function at(y) {
          let lo = 0, hi = items.length;
          while (lo + 1 < hi) {
            const mid = (lo + hi) >> 1;
            if (items[mid].offsetTop <= y) lo = mid; else hi = mid;
          }
          return lo;
        }
        if (!items.length) return;
        const first = at(top);
        positions.set(title, {id:rows[first].id, offset:top-items[first].offsetTop, top});
        if (counter.current) {
          const a = at(top + 29) + 1, b = at(bottom - 29) + 1;
          counter.current.textContent = before || after ? (a === b ? a : a+'–'+b)+' of '+rows.length :
            rows.length+(rows.length === 1 ? ' entry' : ' entries');
        }
      }
      const expanded = contents.querySelector('button[aria-expanded=true]:focus');
      if (expanded && expanded !== revealed.current) {
        const row = expanded.parentElement;
        const shift = row.offsetTop + row.offsetHeight + 22 - list.clientHeight;
        if (shift > list.scrollTop) list.scrollTop = Math.min(shift, Math.max(0, row.offsetTop-18));
      }
      revealed.current = expanded;
      const observer = new ResizeObserver(measure);
      observer.observe(contents);
      observer.observe(list);
      list.addEventListener('scroll',measure,{passive:true});
      measure();
      return () => { observer.disconnect(); list.removeEventListener('scroll',measure); };
    }, [rows, positions, title]);
    const thoughts = title === 'Thoughts';
    return h(React.Fragment, null,
      thoughts && h('div', {className:'t3-act-heading'}, title, h('small', {ref:counter})),
      h('div', {ref, role:'region', tabIndex:0, 'aria-label':title,
        className:'t3-act-window '+(thoughts ? 't3-act-notes' : 't3-act-log')},
        h('div', {className:'t3-act-events'}, children)));
  }
  function Tasks({item, running, label}) {
    const steps = item.steps ?? [];
    const count = steps.filter(step => step.status === 'completed').length;
    return h(React.Fragment, null,
      h('div', {className:'t3-act-heading'}, 'Tasks', h('small', null, count+' of '+steps.length+' complete')),
      h('ol', {className:'t3-act-plan'}, steps.map((step, i) => {
        const done = step.status === 'completed', active = running && step.status === 'running';
        const detail = active && (step.detail || (label?.startsWith('Waiting') && label));
        return h('li', {key:i, 'data-state':active ? 'active' : done ? 'done' : 'pending'},
          active ? h('span', {className:'t3-sg-dot live','aria-label':'In progress', role:'img'}) :
          h('span', {className:'t3-act-mark',role:'img','aria-label':done ? 'Completed' : 'Pending'}, done && icon('done')),
          h('span', {dir:'auto'}, step.text, typeof detail === 'string' && detail !== step.text && h('small', null, detail)));
      })));
  }

  function Actions({rows, running, state, update, event}) {
    const {states, failures, totals, highlights} = t3ActionReport(rows, running, failedAction);
    function log(key, name, items, highlightIcon) {
      const open = state.log === key;
      const subtitle = key === 'failed' && [...totals].map(([status,n]) => n+' '+status.toLowerCase()).join(' · ');
      return h(React.Fragment, {key},
        h('button', {type:'button',className:'t3-act-disclosure','aria-expanded':open,
          onClick:() => update({...state, log:open ? null : key})},
          icon(highlightIcon || (key === 'all' ? 'actions' : 'failed')), name, !highlightIcon && h('small', null, items.length),
          subtitle && h('small',{className:'t3-act-outcomes'},subtitle),icon('arrow')),
        open && h(Window, {rows:items, title:name, positions:state.positions},
          items.map(row => event(row, false, states.get(row), highlightIcon && t3ActionError(row.projectedItem.item)))));
    }
    return h(React.Fragment, null,
      !highlights.length && h('div',{className:'t3-act-heading'},'Actions'),
      highlights.length > 0 && h('div', {className:'t3-act-highlights'},
        h('div', {className:'t3-act-heading'}, 'Highlights'),
        highlights.map(({key,title,body,items}) => items ?
          log('highlight:'+key, title, items, key === 'Failed' ? 'failed' : key) : h('details', {key},
          h('summary', {className:'t3-act-disclosure'}, icon(key), title, icon('arrow')),
          h('div', {className:'t3-act-explain'},body)))),
      rows.length === 1 ? !failures.length && event(rows[0],true) : log('all','All actions',rows),
      rows.length > 1 && !!failures.length && log('failed','Failed actions',failures));
  }

  function Bar({children}) {
    const bar = React.useRef(null);
    React.useLayoutEffect(() => {
      const el = bar.current, more = el.querySelector('.t3-act-more');
      if (!more) return;
      const buttons = ['thoughts','questions','tasks','updates','actions']
        .map(key => el.querySelector('[data-category="'+key+'"]')).filter(Boolean);
      function fit() {
        more.hidden = true;
        for (const b of buttons) b.hidden = false;
        el.classList.remove('t3-act-tight');
        for (const b of buttons) {
          if (el.scrollWidth <= el.clientWidth) break;
          b.hidden = true;
          more.hidden = false;
        }
        el.classList.toggle('t3-act-tight', el.scrollWidth > el.clientWidth);
      }
      const observer = new ResizeObserver(fit);
      observer.observe(el);
      for (const target of el.querySelectorAll('.t3-act-total,.t3-agent-timer')) observer.observe(target);
      fit();
      return () => observer.disconnect();
    });
    return h('div', {className:'t3-act-bar', role:'group', 'aria-label':'Activity',ref:bar},children);
  }

  function Event({entry, open, single, toggle, running, result, reason}) {
    const ctx = React.use(Context), text = useText();
    const item = entry.projectedItem.item, type = category(entry);
    const from = millis(item.startedAt), to = millis(item.completedAt);
    const stamp = Number.isFinite(from) ? clock.format(from) : '';
    const live = running && type !== 'questions' && entry.toolLifecycleStatus === 'inProgress';
    const failed = type === 'actions' && failedAction(entry);
    const length = type !== 'thoughts' && type !== 'actions' ? '' : live ? 'Running' : duration(to - from);
    let label, hint;
    if (type === 'thoughts') {
      [label,hint] = t3ThoughtPreview(entry,live);
      if (open) hint = '';
    } else if (type === 'updates') {
      label = entry.t3Background ? 'Notice' : 'Update';
      hint = entry.t3Background ? item.summary : entry.updateRow.message.text.trim().slice(0, 150).replace(/\*\*/g, '');
    } else if (type === 'questions') {
      label = 'Question';
      if (!open) hint = Object.values(entry.questionAnswer.questionTextById ?? {}).join(' · ') || item.questions?.[0]?.question;
    } else if (type === 'tasks') {
      label = 'Tasks '+progress(item);
      hint = item.steps?.find(s => s.status === 'running')?.text ?? item.steps?.find(s => s.status === 'pending')?.text;
    } else {
      label = labelFor(entry, ctx.workspaceRoot, text) || entry.label;
    }
    const header = !single || type === 'actions';
    return h('div', {className:'t3-act-event', 'data-type':type, 'data-work-entry-id':entry.id},
      header && h(single ? 'div' : 'button', single ? {className:'t3-act-row'} :
        {type:'button', className:'t3-act-row', 'aria-expanded':open, onClick:toggle, title:stamp},
        icon(failed ? 'failed' : type), h('span', {className:'t3-act-label',dir:'auto'}, label),
        hint && h('span', {className:'t3-act-hint', dir:'auto'}, hint),
        reason ? h('span', {className:'t3-act-reason', dir:'auto'}, reason) :
          failed && h('span', {className:'t3-act-error'}, result || 'Failed'),
        h('span', {className:'t3-act-time', title:length && !live ? 'Duration' : undefined}, length), !single && icon('arrow')),
      open && h('div', {className:'t3-act-detail'},
        h('div', {className:entry.updateRow ? 't3-act-body group/assistant' : 't3-act-body'}, type === 'thoughts' ?
          h(Thought, {entry, isStreaming:live}) :
          entry.t3Background ? item.summary :
          type === 'updates' ? h(Update, {row:{...entry.updateRow, showAssistantMeta:true, showAssistantCopyButton:true, assistantMetaBelow:false}}) :
          type === 'questions' ? h(Question, {entry}) :
          h(Inspector, {projectedItem:entry.projectedItem, environmentId:ctx.activeThreadEnvironmentId,
            cwd:ctx.markdownCwd, workspaceRoot:ctx.workspaceRoot, onOpenToolDiff:ctx.onOpenToolDiff,
            onImageExpand:ctx.onImageExpand, source:ctx.turnItemSource, rowLabel:label})),
        stamp && !entry.updateRow && h('span', {className:'t3-act-clock'}, !header && length ? length + ' · ' + stamp : stamp)));
  }
  return function T3Activity({anchorKey, groupedEntries:entries, t3Live, t3Agents, t3Timing, t3Working, t3Start, t3End, t3Status}) {
    const ctx = React.use(Context);
    // The timeline unmounts offscreen rows. Scope disclosures to its own thread state.
    const owner = ctx.workGroupViewState;
    // A virtualized cell can also change rows or threads without unmounting.
    const [, refresh] = React.useReducer(n => n + 1, 0);
    const state = memory.get(owner)?.get(anchorKey) ?? {mode:null, open:new Set(), positions:new Map()};
    function update(next) {
      if (!memory.has(owner)) memory.set(owner, new Map());
      memory.get(owner).set(anchorKey, next);
      refresh();
    }
    const status = React.use(Status);
    const running = !!t3Live && !status.awaitingUser;
    const info = React.useMemo(() => analyse(entries, running, t3Start, t3End), [entries, running, t3Start, t3End]);
    const label = status.awaitingUser && t3Live ? 'Waiting for input' :
      running && t3Status === 'Working…' && (status.providerStarting || status.providerStartingLabel != null)
        ? 'Starting…' : t3Status;
    const createdAt = Number.isFinite(t3Start) ? new Date(t3Start).toISOString() : t3Working?.createdAt;
    const total = h(Total, {info, label, createdAt, key:running ? 'running' : 'done'});
    const agents = t3Agents && t3Working?.agents?.dock ? null : t3Working?.agents;
    const mode = state.mode === 'updates' && !info.updates ? null : state.mode;
    const categories = [
      ['thoughts','Thoughts',info.thoughts], ['actions','Actions',info.actions],
      ['tasks','Tasks',info.tasks && progress(info.tasks)],
      ['questions','Questions',info.questions], ['updates','Updates',info.updates],
    ].filter(([, , count]) => count);
    const select = key => update({...state, mode:mode === key ? null : key});
    const control = ([key,name,count], overview = false) => {
      const title = key === 'tasks' ? 'Tasks '+count : count+' '+(count === 1 ? name.slice(0,-1) : name).toLowerCase();
      return h('button', {key, type:'button', className:overview ? 't3-act-disclosure' : 't3-act-filter',
        'data-category':key, title,'aria-label':title,'aria-expanded':mode === key, onClick:() => select(key)},
        icon(key), overview && name, h(overview ? 'small' : 'span',null,count),overview && icon('arrow'));
    };
    const event = (entry,single,result,reason) => h(Event, {key:entry.id, entry, running, single, result, reason,
      open:single || state.open.has(entry.id), toggle:() => {
        const open = new Set(state.open);
        if (open.has(entry.id)) open.delete(entry.id); else open.add(entry.id);
        update({...state, open});
      }});
    function content() {
      if (mode === 'all') return h(React.Fragment, null,
        categories.map(c => control(c,true)),
        h('button',{type:'button',className:'t3-act-disclosure',onClick:() => select('timeline')},
          icon('timeline'),'Full timeline',icon('arrow')));
      const visible = mode === 'timeline' ? entries : entries.filter(e => !e.t3Background && category(e) === mode);
      if (mode === 'thoughts' && visible.length === 1)
        return h(React.Fragment,null,h('div',{className:'t3-act-heading'},'Thoughts'),event(visible[0],true));
      if (mode === 'thoughts') return h(Window, {rows:visible.reverse(), title:'Thoughts', positions:state.positions},
        visible.map(entry => event(entry,false)));
      if (mode === 'actions') return h(Actions, {rows:visible.reverse(), running, state, update, event});
      if (mode === 'tasks' && info.tasks?.steps?.length) return h(Tasks, {item:info.tasks,running,label});
      if (mode === 'questions') return h(React.Fragment,null,
        h('div',{className:'t3-act-heading'},'Questions', h('small',null,visible.length+' answered')),
        visible.map(e => h('div',{className:'t3-act-pair',key:e.id,'data-work-entry-id':e.id},icon('questions'),h(Question,{entry:e}))));
      return h(React.Fragment,null,
        mode === 'timeline' && t3Timing && h('div', {className:'t3-act-timing'}, t3Timing),
        h('div',{className:'t3-act-events'},visible.map(entry => event(entry, visible.length === 1))));
    }
    return h('div', {className:'t3-act'},
      h(Bar, null, total,
        h('div', {className:'t3-act-controls'},
          categories.map(c => control(c)),
          t3Agents && t3AgentDock.timer(t3Agents, null),
          agents && (agents.dock ? t3AgentDock.timer(agents, null) :
            h(AgentToggle, {agents, label:'Agents', expanded:agents.expanded,
              onToggle:() => ctx.onToggleWorkGroup(agents.groupId, t3Working.id)})),
          t3Working && status.backgroundWorktreeSetup && h(BackgroundSetup, {snapshot:status.backgroundWorktreeSetup}),
          entries.length > 0 && h('button', {type:'button', className:'t3-act-all',
            title:[mode === 'all' ? 'Collapse activity' : 'All activity', t3Timing].filter(Boolean).join('\n'),
            'aria-label':'All activity','aria-expanded':mode === 'all',onClick:() => select('all')},
            h('span', {className:'t3-act-more', hidden:true}, 'More'),icon('arrow')))),
      mode && h('div',{className:'t3-act-panel',key:anchorKey+':'+mode},
        ['thoughts','questions','tasks','actions'].includes(mode) &&
          h('button', {type:'button',className:'t3-act-back',onClick:() => select('all')},'All activity',icon('arrow')),
        content()));
  };
}

