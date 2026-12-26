// Work with T3's visible entries after native turn folds and before row virtualization.
// Keep messages, special controls, approvals and failures in their original slots.
function t3ActivityRows(rows) {
  const output = [];
  let bar;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const entries = row.kind === 'work-toggle' ? row.t3Entries :
      row.kind === 'work-live' || row.kind === 'work' ? row.groupedEntries : null;
    if (!entries?.length || row.isExpandedToolGroup || !entries.some(t3ActivityEligible)) {
      bar = null;
      output.push(row);
      continue;
    }
    // A previously opened native group contributes its entries only once.
    if (row.expanded && rows[i + 1]?.isExpandedToolGroup && rows[i + 1].id === row.groupId + ':details') i++;
    for (const entry of entries) {
      // Mixed native summaries can hide an earlier failure behind a later success.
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
  if (!item || entry.tone === 'error' || entry.questionAnswer !== undefined ||
      item.failure || item.exitCode || ['failed', 'declined', 'stopped'].includes(entry.toolLifecycleStatus) ||
      ['failed', 'cancelled', 'interrupted', 'waiting'].includes(item.status)) return false;
  return item.type === 'reasoning' || item.type === 'todo_list' || t3ActionTypes.has(item.type);
}

function t3MakeActivity({React, Context, Thought, Inspector, labelFor, useText}) {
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
    return entry.itemType === 'reasoning' ? 'thoughts' : entry.itemType === 'todo_list' ? 'tasks' : 'actions';
  }
  function progress(item) {
    const steps = item.steps ?? [];
    return steps.length ? 'Tasks ' + steps.filter(s => s.status === 'completed').length + '/' + steps.length : 'Tasks';
  }
  function analyse(entries) {
    let thoughts = 0, actions = 0, tasks, start = Infinity, end = -Infinity, running = false;
    for (const entry of entries) {
      const item = entry.projectedItem.item;
      const type = category(entry);
      if (type === 'thoughts') thoughts++;
      if (type === 'actions') actions++;
      if (type === 'tasks') tasks = item;
      const from = millis(item.startedAt), to = millis(item.completedAt);
      if (Number.isFinite(from)) start = Math.min(start, from);
      if (Number.isFinite(to)) end = Math.max(end, to);
      if (entry.toolLifecycleStatus === 'inProgress' && type !== 'tasks') running = true;
    }
    return {thoughts, actions, tasks, start, end, running};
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
    const live = entry.toolLifecycleStatus === 'inProgress';
    const length = type === 'tasks' ? '' : live ? 'Running' : duration(to - from);
    let label, hint;
    if (type === 'thoughts') {
      label = live ? 'Thinking' : 'Thought';
      hint = item.title || entry.detail?.trim().split('\n', 1)[0].slice(0, 150).replace(/\*\*/g, '');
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
        type === 'actions' && item.status === 'completed' && icon('done'),
        h('span', {className:'t3-act-time', title:length && !live ? 'Duration' : undefined}, length), icon('arrow')),
      open && h('div', {className:'t3-act-detail'},
        h('div', {className:'t3-act-body'}, type === 'thoughts' ?
          h(Thought, {entry, isStreaming:live}) :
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
        'aria-label':all ? 'Full timeline' : label, 'aria-expanded':mode === key,
        onClick:() => update({...state, mode:mode === key ? null : key})},
        all ? h(Total, {info, key:info.running ? 'running' : 'done'}) : icon(key), all ? icon('arrow') : label);
    }
    return h('div', {className:'t3-act'},
      h('div', {className:'t3-act-bar', role:'group', 'aria-label':'Activity'},
        !!info.thoughts && control('thoughts', info.thoughts + (info.thoughts === 1 ? ' thought' : ' thoughts')),
        !!info.actions && control('actions', info.actions + (info.actions === 1 ? ' action' : ' actions')),
        info.tasks && control('tasks', progress(info.tasks)), control('all')),
      mode && h('div', {className:'t3-act-events'}, entries.filter(e => mode === 'all' || category(e) === mode).map(entry =>
        h(Event, {key:entry.id, entry, open:state.open.has(entry.id), toggle:() => {
          const open = new Set(state.open);
          if (open.has(entry.id)) open.delete(entry.id); else open.add(entry.id);
          update({...state, open});
        }}))));
  };
}
