// Native "Worked for" folds otherwise consume the events before the bar
// can see them. Preserve the native fold for anything the bar cannot show.
function t3ActivityFolds(folds, byId) {
  for (const [key, fold] of folds) {
    const hidden = fold.hiddenEntryIds;
    for (const id of hidden) {
      const row = byId.get(id);
      if ((row?.kind === 'work' && t3ActivityEligible(row.entry)) ||
          (row?.kind === 'message' && row.message.role === 'assistant')) hidden.delete(id);
    }
    if (!hidden.size) folds.delete(key);
  }
}

// Work with T3's visible entries after native turn folds and before row virtualization.
// Keep messages, special controls and open requests in their original slots.
function t3ActivityRows(rows) {
  // T3 marks the last assistant message once its run settles. Keep the
  // progress messages in place until that response is actually visible.
  const finished = new Set();
  for (const row of rows) {
    if (row.kind === 'message' && row.message?.role === 'assistant' &&
        (row.showAssistantMeta || row.assistantMetaBelow) && !row.message.streaming &&
        row.message.runId != null && row.message.text?.trim() &&
        row.projectedItem?.item.phase !== 'commentary') finished.add(row.message.runId);
  }
  const output = [];
  let bar;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let entries;
    if (row.kind === 'message' && row.message?.role === 'assistant') {
      const {message, projectedItem} = row;
      const item = projectedItem?.item;
      if (finished.has(message.runId) && !row.showAssistantMeta && !row.assistantMetaBelow &&
          !message.streaming && !message.attachments?.length && item?.type === 'assistant_message' &&
          item.phase !== 'final_answer' && item.delivery !== 'async') {
        entries = [{id:row.id, runId:message.runId, createdAt:row.createdAt,
          itemType:item.type, projectedItem, updateRow:row}];
      } else {
        if (message.runId == null || message.runId !== bar?.groupedEntries[0].runId) bar = null;
        output.push(row);
        continue;
      }
    } else if (row.kind === 'working' || row.kind === 'context-compaction') {
      output.push(row);
      continue;
    } else {
      entries = row.kind === 'work-toggle' ? row.t3Entries :
        row.kind === 'work-live' || row.kind === 'work' ? row.groupedEntries : null;
    }
    if (!entries?.length || row.isExpandedToolGroup || !entries.some(t3ActivityEligible)) {
      bar = null;
      output.push(row);
      continue;
    }
    // A previously opened native group contributes its entries only once.
    if (row.expanded && rows[i + 1]?.isExpandedToolGroup && rows[i + 1].id === row.groupId + ':details') i++;
    for (const entry of entries) {
      // Keep unsupported entries in a mixed group accessible through T3’s native controls.
      if (!t3ActivityEligible(entry)) {
        bar = null;
        output.push({kind:'work', id:entry.id, createdAt:entry.createdAt,
          groupedEntries:[entry], isExpandedToolGroup:false});
        continue;
      }
      if (!bar || bar.groupedEntries[0].runId !== entry.runId) {
        bar = { t3Activity: true, kind: 'work', id: 't3-activity:' + entry.id, createdAt: entry.createdAt,
          groupedEntries: [], isExpandedToolGroup: false };
        output.push(bar);
      }
      bar.groupedEntries.push(entry);
    }
  }
  return output;
}

const t3ActionTypes = new Set(['command_execution', 'dynamic_tool', 'file_change', 'file_search', 'web_search']);
function t3ActivityEligible(entry) {
  const item = entry.projectedItem?.item;
  if (!item || ['cancelled', 'interrupted', 'waiting'].includes(item.status) ||
      ['declined', 'stopped'].includes(entry.toolLifecycleStatus)) return false;
  if (entry.updateRow) return true;
  if (item.type === 'user_input_request') return !!entry.questionAnswer;
  if (t3ActionTypes.has(item.type)) return true;
  return entry.tone !== 'error' && item.status !== 'failed' &&
    (item.type === 'reasoning' || item.type === 'todo_list');
}

function t3MakeActivity({React, Context, Thought, Inspector, labelFor, useText, Answer, hasFailure, Update}) {
  function failedAction(entry) {
    const item = entry.projectedItem.item;
    return hasFailure(entry) || item.status === 'failed' || !!item.failure || !!item.exitCode;
  }
  const h = React.createElement;
  const memory = new WeakMap();
  const clock = new Intl.DateTimeFormat(undefined, {hour:'numeric', minute:'2-digit'});
  function millis(value) {
    if (value == null) return NaN;
    if (typeof value === 'string') return Date.parse(value);
    return Number(value.epochMilliseconds ?? value.epochMillis ?? value);
  }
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
    arrow: 'm9 6 6 6-6 6', done: 'm5 12 4 4 10-10'
  };
  function icon(name) {
    return h('svg', {className:'t3-act-'+name, viewBox:'0 0 24 24', fill:'none', stroke:'currentColor',
      strokeWidth:1.7, strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':true},
      h('path', {d:paths[name]}));
  }
  function category(entry) {
    if (entry.updateRow) return 'updates';
    if (entry.itemType === 'user_input_request') return 'questions';
    return entry.itemType === 'reasoning' ? 'thoughts' : entry.itemType === 'todo_list' ? 'tasks' : 'actions';
  }
  function progress(item) {
    const steps = item.steps ?? [];
    return steps.length ? 'Tasks ' + steps.filter(s => s.status === 'completed').length + '/' + steps.length : 'Tasks';
  }
  function analyse(entries) {
    let thoughts = 0, actions = 0, failed = 0, questions = 0, updates = 0, tasks, start = Infinity, end = -Infinity, running = false;
    for (const entry of entries) {
      const item = entry.projectedItem.item;
      const type = category(entry);
      if (type === 'thoughts') thoughts++;
      if (type === 'questions') questions++;
      if (type === 'updates') updates++;
      if (type === 'actions') {
        actions++;
        if (failedAction(entry)) failed++;
      }
      if (type === 'tasks') tasks = item;
      const from = millis(item.startedAt), to = millis(item.completedAt);
      if (Number.isFinite(from)) start = Math.min(start, from);
      if (Number.isFinite(to)) end = Math.max(end, to);
      if ((type === 'thoughts' || type === 'actions') && entry.toolLifecycleStatus === 'inProgress') running = true;
    }
    return {thoughts, actions, failed, questions, updates, tasks, start, end, running};
  }
  function Total({info}) {
    const [now, setNow] = React.useState(Date.now);
    React.useEffect(() => {
      if (!info.running) return;
      const timer = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(timer);
    }, [info.running]);
    const time = duration((info.running ? now : info.end) - info.start);
    return h('span', {className:'t3-act-total', 'data-running':info.running || undefined},
      info.running && h('span', {className:'sr-only'}, 'Running '), time);
  }
  function Event({entry, open, toggle}) {
    const ctx = React.use(Context), text = useText();
    const item = entry.projectedItem.item, type = category(entry);
    const from = millis(item.startedAt), to = millis(item.completedAt);
    const stamp = Number.isFinite(from) ? clock.format(from) : '';
    const live = type !== 'questions' && entry.toolLifecycleStatus === 'inProgress';
    const failed = type === 'actions' && failedAction(entry);
    const length = type !== 'thoughts' && type !== 'actions' ? '' : live ? 'Running' : duration(to - from);
    let label, hint;
    if (type === 'thoughts') {
      label = live ? 'Thinking' : 'Thought';
      hint = item.title || entry.detail?.trim().split('\n', 1)[0].slice(0, 150).replace(/\*\*/g, '');
    } else if (type === 'updates') {
      label = 'Update';
      hint = entry.updateRow.message.text.trim().slice(0, 150).replace(/\*\*/g, '');
    } else if (type === 'questions') {
      label = 'Question';
      hint = Object.values(entry.questionAnswer.questionTextById ?? {}).join(' · ') || item.questions?.[0]?.question;
    } else if (type === 'tasks') {
      label = progress(item);
      hint = item.steps?.find(s => s.status === 'running')?.text ?? item.steps?.find(s => s.status === 'pending')?.text;
    } else {
      label = labelFor(entry, ctx.workspaceRoot, text) || entry.label;
    }
    return h('div', {className:'t3-act-event', 'data-work-entry-id':entry.id},
      h('button', {type:'button', className:'t3-act-row', 'aria-expanded':open, onClick:toggle, title:stamp},
        icon(type), h('span', {className:'t3-act-label'}, label),
        hint && h('span', {className:'t3-act-hint', dir:'auto'}, hint),
        failed ? h('span', {className:'t3-act-error'}, 'Failed') :
        type === 'actions' && item.status === 'completed' && icon('done'),
        h('span', {className:'t3-act-time', title:length && !live ? 'Duration' : undefined}, length), icon('arrow')),
      open && h('div', {className:'t3-act-detail'},
        h('div', {className:'t3-act-body'}, type === 'thoughts' ?
          h(Thought, {entry, isStreaming:live}) :
          type === 'updates' ? h(Update, {row:entry.updateRow}) :
          type === 'questions' ? h(Answer, {answer:entry.questionAnswer, questions:item.questions, hidden:false}) :
          h(Inspector, {projectedItem:entry.projectedItem, environmentId:ctx.activeThreadEnvironmentId,
            cwd:ctx.markdownCwd, workspaceRoot:ctx.workspaceRoot, onOpenToolDiff:ctx.onOpenToolDiff,
            onImageExpand:ctx.onImageExpand, source:ctx.turnItemSource, rowLabel:label})),
        stamp && h('span', {className:'t3-act-clock'}, stamp)));
  }
  return function T3Activity({anchorKey, groupedEntries:entries}) {
    const ctx = React.use(Context);
    // The timeline unmounts offscreen rows. Scope disclosures to its own thread state.
    const owner = ctx.workGroupViewState;
    const [state, setState] = React.useState(() => memory.get(owner)?.get(anchorKey) ?? {mode:null, open:new Set()});
    function update(next) {
      if (!memory.has(owner)) memory.set(owner, new Map());
      memory.get(owner).set(anchorKey, next);
      setState(next);
    }
    const info = React.useMemo(() => analyse(entries), [entries]);
    const mode = state.mode;
    function control(key, label) {
      const all = key === 'all';
      return h('button', {type:'button', className:all ? 't3-act-all' : 't3-act-filter',
        title:all ? (mode === key ? 'Collapse timeline' : 'Full timeline') : undefined,
        'aria-label':all ? 'Full timeline' : key === 'actions' && info.failed ? label + ', ' + info.failed + ' failed' : label, 'aria-expanded':mode === key,
        onClick:() => update({...state, mode:mode === key ? null : key})},
        all ? h(Total, {info, key:info.running ? 'running' : 'done'}) : icon(key), all ? icon('arrow') : label,
        key === 'actions' && info.failed > 0 && h('span', {className:'t3-act-error'}, info.failed + ' failed'));
    }
    return h('div', {className:'t3-act'},
      h('div', {className:'t3-act-bar', role:'group', 'aria-label':'Activity'},
        !!info.thoughts && control('thoughts', info.thoughts + (info.thoughts === 1 ? ' thought' : ' thoughts')),
        !!info.actions && control('actions', info.actions + (info.actions === 1 ? ' action' : ' actions')),
        info.tasks && control('tasks', progress(info.tasks)),
        !!info.questions && control('questions', info.questions + (info.questions === 1 ? ' question' : ' questions')),
        !!info.updates && control('updates', info.updates + (info.updates === 1 ? ' update' : ' updates')),
        control('all')),
      mode && h('div', {className:'t3-act-events'}, entries.filter(e => mode === 'all' || category(e) === mode).map(entry =>
        h(Event, {key:entry.id, entry, open:state.open.has(entry.id), toggle:() => {
          const open = new Set(state.open);
          if (open.has(entry.id)) open.delete(entry.id); else open.add(entry.id);
          update({...state, open});
        }}))));
  };
}
