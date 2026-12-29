// Run inside ChatView so the header and new-thread screen use the same picker.
// A pending choice is saved per thread, so it survives the app's reloads.
function t3CreateThreadPicker({React, Picker, Trigger, registry, threads, run, toast, failure, openPalette}) {
  const h = React.createElement;
  const jobs = new Map();
  const listeners = new Set();
  const notify = () => { for (const update of listeners) update(); };
  const subscribe = update => { listeners.add(update); return () => listeners.delete(update); };
  const STORE = 't3-project-moves';
  const BUSY = /still saving a checkpoint|finish or stop the thread|still running background agents or commands/i;
  const keyOf = (environmentId, threadId) => JSON.stringify([environmentId,threadId]);
  const saved = () => { try { return JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { return {}; } };
  function save(key, move) {
    const all = saved();
    if (move) all[key] = move; else delete all[key];
    try { localStorage.setItem(STORE,JSON.stringify(all)); } catch {}
  }

  function schedule(move) {
    const {environmentId,threadId} = move;
    const key = keyOf(environmentId,threadId);
    if (jobs.has(key)) return jobs.get(key).replace(move);
    const ref = {environmentId,threadId};
    const atom = threads.threadShellAtom(ref);
    let timer, release, seen, sending = false, retries = 0, missing = 0;
    const current = () => jobs.get(key) === job;
    const job = {move,
      cancel() { if (current()) { drop(); save(key); } },
      drop,
      replace(next) {
        if (job.move.queued) save(key,next);
        job.move = next;
        retries = 0;
        check();
        notify();
      }};
    function drop() {
      clearTimeout(timer);
      release?.();
      jobs.delete(key);
      notify();
    }
    function moved(name) {
      job.cancel();
      toast.add({type:'success',title:'Thread moved to '+name});
    }
    function announce() {
      const {move} = job;
      if (move.queued) return;
      move.queued = true;
      save(key,move);
      notify();
      toast.add({type:'info',title:'Thread will move to '+move.name+" once it's done",
        actionProps:{children:'Cancel',onClick:() => { if (job.move===move) job.cancel(); }}});
    }
    function wait(delay) {
      clearTimeout(timer);
      timer = setTimeout(check,delay);
    }
    // A rejected No project move leaves an empty folder behind, so those wait
    // for the listed work to end. PR watches never block a move.
    const work = live => (live.pendingBackgroundTasks ?? []).filter(t=>!t.taskId?.startsWith('pull-request-watch:'));
    // Thread updates arrive constantly. React only to ones that affect a move.
    function changed() {
      const live = registry.get(atom);
      const now = live && JSON.stringify([live.projectId,live.worktreePath,live.archivedAt,live.runtime?.status,
        work(live).map(t=>t.taskId)]);
      if (now===seen) return;
      seen = now;
      retries = 0;
      wait(350);
    }
    async function check() {
      clearTimeout(timer);
      if (!current() || sending) return;
      const {move} = job;
      const {target} = move;
      const live = registry.get(atom);
      if (!live) {
        // Not loaded yet, or deleted once its machine lists other threads.
        if (registry.get(threads.environmentThreadsAtom(environmentId)).length && missing++) return job.cancel();
        return wait(30000);
      }
      missing = 0;
      if (live.archivedAt || live.deletedAt || live.handoff?.state==='departed') return job.cancel();
      if (target.type==='project' && live.projectId===target.projectId && !live.worktreePath) return moved(move.name);
      // Moved somewhere else since this choice.
      if (move.projectId && live.projectId!==move.projectId) return job.cancel();
      if (['queued','preparing','starting','running','waiting'].includes(live.runtime?.status) ||
          target.type==='scratch' && work(live).length) return announce();
      if (!t3CanMove(live)) return move.queued ? wait(5000) : job.cancel();
      sending = true;
      let error;
      try {
        const result = await run(registry,t3Workspace.moveThreadWorkspace,
          {environmentId,input:{threadId,target}},{reportFailure:false});
        if (result._tag!=='Success') error = failure(result) ?? {};
      } catch (cause) { error = cause ?? {}; }
      sending = false;
      if (!error && (!current() || job.move===move)) return moved(move.name);
      if (!current()) return;
      if (job.move!==move) {
        if (!error) job.move.projectId = null;
        return check();
      }
      // The server decides whether all work and checkpoint saves are complete.
      const reason = error.reason ?? error.message;
      if (BUSY.test(reason) || move.queued && error._tag==='EnvironmentRpcUnavailableError') {
        announce();
        return wait(Math.min(target.type==='scratch' ? 300000 : 30000,1000*2**retries++));
      }
      job.cancel();
      toast.add({type:'error',title:'Could not move thread',description:reason || 'Try again from the project picker.'});
    }
    jobs.set(key,job);
    release = registry.subscribe(atom,changed);
    check();
    notify();
  }

  // Resume after a reload, and follow choices made in another window.
  function sync() {
    const all = saved();
    for (const [key,job] of jobs) if (job.move.queued && !all[key]) job.drop();
    for (const [key,move] of Object.entries(all)) if (jobs.get(key)?.move.id!==move.id) schedule(move);
  }
  setTimeout(sync);
  addEventListener('storage',event => { if (event.key===STORE) sync(); });

  // Use the same trigger as a click. Capture before the right panel's
  // document listener, but leave Cmd+T to it when focus is in the panel.
  addEventListener('keydown', event => {
    if (!event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.key.toLowerCase()!=='t' ||
        event.defaultPrevented || event.isComposing) return;
    const el = event.target;
    if (!(el instanceof Element) || el.closest('input, textarea, select, .xterm, [data-keybinding-capture]') ||
        (el.isContentEditable && !el.closest('[data-testid="composer-editor"]'))) return;
    const pane = el.closest('[data-side-chat-pane], [data-chat-column]');
    if (!pane && el!==document.body && !el.closest('[data-sidebar-row]')) return;
    const visible = node => !node.closest('[inert], [hidden], [data-closed]') &&
      node.getClientRects().length && getComputedStyle(node).visibility==='visible';
    if ([...document.querySelectorAll('[aria-modal="true"], [role="menu"], [data-slot="popover-popup"], [data-model-picker-content]')].some(visible)) return;
    const triggers = [...(pane ?? document).querySelectorAll('[data-draft-project-trigger], [data-thread-project-trigger]')]
      .filter(node => visible(node) && (pane || !node.closest('[data-side-chat-pane]')));
    if (triggers.length!==1 || triggers[0].matches(':disabled, [aria-disabled="true"]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat && triggers[0].getAttribute('aria-expanded')!=='true') triggers[0].click();
  }, true);

  return function ThreadProject({thread, title, content, choices}) {
    const {environmentId,id:threadId} = thread;
    const key = keyOf(environmentId,threadId);
    const pending = React.useSyncExternalStore(subscribe,() => {
      const move = jobs.get(key)?.move;
      return move?.queued ? move : null;
    });
    const select = project => {
      if (project && project.environmentId!==environmentId) return;
      const job = jobs.get(key);
      const live = registry.get(threads.threadShellAtom({environmentId,threadId})) ?? thread;
      // Choosing where the thread already is only cancels a pending move.
      if (project ? project.id===live.projectId && (job || !live.worktreePath) : choices.isScratchDraft) return job?.cancel();
      schedule({id:Date.now()+'-'+Math.random(),environmentId,threadId,projectId:live.projectId,
        target:project ? {type:'project',projectId:project.id} : {type:'scratch'},
        name:project?.title ?? 'No project',queued:false});
    };
    // The patched palette hands the finished project back here, so this thread
    // moves into it. Without that hook the native flow still adds the project.
    const add = () => {
      const moves = globalThis.t3ProjectMoves;
      const id = 't3-move:'+key;
      moves?.set(id,{environmentId,select});
      openPalette({open:'add-project',...(moves && {draftId:id})});
    };
    // Resolve grouped projects against the thread's own environment. Moving
    // to another machine uses a different T3 operation.
    const groups = choices.pickableGroups.filter(group=>group.memberProjects.some(p=>
      p.environmentId===environmentId && !p.archivedAt && !p.isScratch &&
      (p.id!==thread.projectId || thread.worktreePath || pending)));
    const trigger = h(Trigger,{
      render:h('button',{type:'button',style:{WebkitAppRegion:'no-drag'}}),
      'data-thread-project-trigger':'',
      'aria-label':'Change project - '+title,
      className:'inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring'
    },content);
    return h(React.Fragment,null,
      h(Picker,{...choices,pickableGroups:groups,activeProjectKey:'',t3Header:trigger,t3Pending:!!pending,
        onSelectProject:select,onOpenAddProject:value=>value==='t3-add-project' ? add() : select(null)}),
      pending && h('button',{type:'button',onClick:() => jobs.get(key)?.cancel(),
        style:{WebkitAppRegion:'no-drag',maxWidth:'13em'},
        className:'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-sm px-1 text-xs text-muted-foreground hover:text-foreground',
        title:'Cancel pending move to '+pending.name,'aria-label':'Cancel pending move to '+pending.name},
        h('span',{className:'truncate'},'→ '+pending.name),'×'));
  };
}
