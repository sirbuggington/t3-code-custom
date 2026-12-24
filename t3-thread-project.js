// Run inside ChatView so the header and new-thread screen use the same picker.
// Each window can keep one pending choice per thread, including across tab switches.
function t3CreateThreadPicker({React, Picker, Trigger, registry, threads, useCommand, toast, failure, openPalette}) {
  const h = React.createElement;
  const jobs = new Map();
  const listeners = new Set();
  const notify = () => { for (const update of listeners) update(); };
  const subscribe = update => { listeners.add(update); return () => listeners.delete(update); };
  const keyOf = thread => JSON.stringify([thread.environmentId,thread.id]);

  function schedule(thread, destination, send) {
    const key = keyOf(thread);
    const previous = jobs.get(key);
    if (previous?.sending) return;
    previous?.cancel();
    const {environmentId, id:threadId, projectId, worktreePath} = thread;
    const atom = threads.threadShellAtom({environmentId,threadId});
    const target = destination ? {type:'project',projectId:destination.id} : {type:'scratch'};
    const name = destination?.title ?? 'No project';
    let timer, release, retries = 0;
    const current = () => jobs.get(key) === job;
    function clear() {
      if (!current()) return;
      clearTimeout(timer);
      release?.();
      jobs.delete(key);
      notify();
    }
    const job = {name, queued:false, sending:false, cancel:() => { if (!job.sending) clear(); }};
    function announce() {
      if (job.queued) return;
      job.queued = true;
      toast.add({type:'info',title:'Moving to '+name+' when work finishes',
        actionProps:{children:'Cancel',onClick:job.cancel}});
    }
    function defer(delay) {
      timer = setTimeout(() => { timer=undefined; check(true); },delay);
    }
    async function check(ready=false) {
      if (!current() || job.sending) return;
      const live = registry.get(atom);
      if (!live || live.archivedAt || live.deletedAt || live.projectId!==projectId ||
          (live.worktreePath??null)!==(worktreePath??null) || !t3CanMove(live)) return clear();
      if (['queued','preparing','starting','running','waiting'].includes(live.runtime?.status)) {
        clearTimeout(timer);
        timer = undefined;
        announce();
        return;
      }
      if (timer!==undefined) return;
      if (job.queued && !ready) return defer(350);
      job.sending = true;
      notify();
      let reason;
      try {
        const result = await send({environmentId,input:{threadId,target}});
        if (result._tag==='Success') {
          clear();
          toast.add({type:'success',title:'Thread moved to '+name});
          return;
        }
        const error = failure(result);
        reason = error?.reason ?? error?.message;
      } catch (error) { reason = error?.message; }
      // The server decides whether all work and checkpoint saves are complete.
      if (/still saving a checkpoint|finish or stop the thread/i.test(reason) && retries++<8) {
        job.sending = false;
        announce();
        defer(Math.min(4000,300*2**retries));
        notify();
        return;
      }
      clear();
      toast.add({type:'error',title:'Could not move thread',description:reason || 'Try again from the project picker.'});
    }
    jobs.set(key,job);
    release = registry.subscribe(atom,() => check());
    check();
    notify();
  }

  return function ThreadProject({thread, title, content, choices}) {
    const send = useCommand(t3Workspace.moveThreadWorkspace,{reportFailure:false});
    const key = keyOf(thread);
    const pending = React.useSyncExternalStore(subscribe,() => {
      const job = jobs.get(key);
      return job?.queued && !job.sending ? job : null;
    });
    const select = project => {
      if (project && (project.environmentId!==thread.environmentId ||
          project.id===thread.projectId && !thread.worktreePath)) return;
      schedule(thread,project,send);
    };
    // The patched palette hands the finished project back here, so this thread
    // moves into it. Without that hook the native flow still adds the project.
    const add = () => {
      const moves = globalThis.t3ProjectMoves;
      const id = 't3-move:'+key;
      moves?.set(id,{environmentId:thread.environmentId,select});
      openPalette({open:'add-project',...(moves && {draftId:id})});
    };
    // Resolve grouped projects against the thread's own environment. Moving
    // to another machine uses a different T3 operation.
    const groups = choices.pickableGroups.filter(group=>group.memberProjects.some(p=>
      p.environmentId===thread.environmentId && !p.archivedAt && !p.isScratch &&
      (p.id!==thread.projectId || thread.worktreePath)));
    const trigger = h(Trigger,{
      render:h('button',{type:'button',style:{WebkitAppRegion:'no-drag'}}),
      'aria-label':'Change project - '+title,
      className:'inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring'
    },content);
    return h(React.Fragment,null,
      h(Picker,{...choices,pickableGroups:groups,activeProjectKey:'',t3Header:trigger,
        onSelectProject:select,onOpenAddProject:value=>value==='t3-add-project' ? add() : select(null)}),
      pending && h('button',{type:'button',onClick:pending.cancel,
        style:{WebkitAppRegion:'no-drag',maxWidth:'13em'},
        className:'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-sm px-1 text-xs text-muted-foreground hover:text-foreground',
        title:'Cancel pending move to '+pending.name,'aria-label':'Cancel pending move to '+pending.name},
        h('span',{className:'truncate'},'→ '+pending.name),'×'));
  };
}
