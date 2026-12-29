"""Move agent activity from the chat into the message box.

Each patch finds this Nightly's names or leaves the module alone. The chat
hides agents only when the logos are present too.
"""
import re
import sys
from pathlib import Path

SOURCE = Path(__file__).with_name("t3-agent-dock.js")
N = rb'[\w$]+'


def _one(pattern: bytes, data: bytes):
    found = list(re.finditer(pattern, data, re.S))
    if len(found) != 1:
        raise ValueError(f"{len(found)} matches for {pattern[:70].decode()}")
    return found[0]


def _edit(data: bytes, pattern: bytes, build) -> bytes:
    match = _one(pattern, data)
    return data[:match.start()] + build(match) + data[match.end():]


def bridge_sidebar(data: bytes) -> bytes:
    # Read the same environment-scoped descendant list as ChatView. A worker
    # finishing won't necessarily change the parent thread or its direct count.
    if not SOURCE.exists():
        return data
    try:
        registry, model = _one(rb'(' + N + rb')\.subscribe\((' + N + rb')\.quietThreadShellAtom\(', data).groups()
        react, = set(re.findall(rb'\(0,(' + N + rb')\.useSyncExternalStore\)\(', data))
        shared, marker, _ = SOURCE.read_bytes().partition(b'globalThis.t3AgentDock =')
        if not marker or b'const t3AgentShells =' not in shared:
            raise ValueError('missing shared agent selector')
        out = _edit(data, rb'(' + N + rb')\.runningSubagentCount\?\?0(?=,.{0,200}? subagent running`)',
                    lambda m: b't3UseSidebarAgents(' + m[1] + b')')
        return out + b'\n' + shared + b'''
function t3AgentAtom(thread) {
  return thread.runningSubagentCount > 0
    ? %s.descendantSubagentsAtom?.({environmentId:thread.environmentId, threadId:thread.id}) : null;
}
function t3SidebarAgentCount(thread, atom = t3AgentAtom(thread)) {
  return t3AgentShells.sidebarCount(thread, atom ? %s.get(atom) : null);
}
globalThis.t3SidebarAgentCount = t3SidebarAgentCount;
function t3UseSidebarAgents(thread) {
  const atom = t3AgentAtom(thread);
  const subscribe = %s.useCallback(fn => atom ? %s.subscribe(atom, fn) : () => {}, [atom]);
  return %s.useSyncExternalStore(subscribe, () => t3SidebarAgentCount(thread, atom));
}
''' % (model, registry, react, registry, react)
    except ValueError as error:
        print(f"Sidebar agent count unavailable. Keeping native count: {error}", file=sys.stderr)
        return data


def bridge_timeline(data: bytes) -> bytes:
    if not SOURCE.exists():
        return data
    try:
        # The main chat passes a turn navigator. Read-only copies have no message
        # box, so they keep their agent rows.
        nav, key, opener = _one(
            rb'turnNavigationRef:(' + N + rb'),latestRun:[^{}]{1,220}?routeThreadKey:(' + N
            + rb'),[^{}]{1,140}?onOpenThread:(' + N + rb'),subagentRequests:', data).groups()
        dock = b'(' + nav + b'===void 0?null:' + key + b')'
        out = _edit(data, rb'\{(?=timelineEntries:' + N + rb',pendingApprovalRequestIds:' + N + rb',latestRun:)',
                    lambda m: b'{t3Dock:' + dock + b',')
        out = _edit(out, rb'let ' + N + rb'=' + N + rb'\(' + N + rb'\(`\$\{' + N + rb'\}\\0\$\{',
                    lambda m: b't3AgentDock.open(' + dock + b',' + opener + b');' + m[0])
        # Decide once per row build which entries the message box shows.
        out = _edit(out, rb'(let (' + N + rb')=' + N + rb'\((' + N + rb')\),)(?=' + N
                    + rb'=new Set;for\(let ' + N + rb' of \2\)\(' + N + rb'\.kind===`html-render`)',
                    lambda m: m[1] + b't3Hidden=t3AgentDock.hide(' + m[3] + b',' + m[2] + b'),')
        out = _edit(out, rb'new Set\((' + N + rb'\?\.completedWakeIds)\)',
                    lambda m: b'new Set([...(' + m[1] + b'??[]),...t3Hidden])')
        # Use the same run buckets as the native Working and Worked for timers.
        run = _one(rb'for\(let\[(' + N + rb'),' + N + rb'\]of ' + N + rb'\?\.groupsByRunId\?\?\[\]\)', out)[1]
        out = _edit(out, rb'\{running:(' + N + rb'\((' + N + rb')\))\}(?=;' + N + rb'\?' + N + rb'=\{\.\.\.)',
                    lambda m: b'(t3Hidden.forRun?.(' + run + b',' + m[2] + b')??' + m[0] + b')')
        # Native grouping normally restores failed and waiting events.
        out = _edit(out, rb'(?=' + N + rb'\.status===`failed`\|\|' + N + rb'\.status===`waiting`\|\|'
                    + N + rb'\.childThreadId&&' + N + rb'\.subagentRequests\?\.has\(' + N
                    + rb'\.childThreadId\)\?\(' + N + rb'\.delete\((' + N + rb')\.id\))',
                    lambda m: b'if(t3Hidden.has(' + m[1] + b'.id))continue;')
        # Native equality only checks the summary. A result can change with the same count.
        out, count = re.subn(rb'\b' + N + rb'\((' + N + rb'\.agents),(' + N + rb'\.agents)\)',
                             lambda m: b'(' + m[0] + b'&&t3AgentDock.sameRun(' + m[1] + b',' + m[2] + b'))', out)
        if count != 2:
            raise ValueError('timer equality hooks changed')
        # Return siblings, never buttons inside the native disclosure button.
        out = _edit(out, rb'(agents:(' + N + rb'),label:' + N + rb'\}=' + N + rb',' + N + rb'=' + N
                    + rb'\(\),' + N + rb'=\2\?\.running\?\?0,.{0,1100}?;return )(.{0,150}?\(0,' + N
                    + rb'\.jsxs\)\(`button`,.{0,700}?\):' + N + rb'=' + N + rb'\[\d+\],' + N + rb')(?=\}function )',
                    lambda m: m[1] + b't3AgentDock.timer(' + m[2] + b',(' + m[3] + b'))')
        # Let the live group and finished groups reach across those entries.
        out = _edit(out, rb'(>=' + N + rb';--' + N + rb'\)\{let (' + N + rb')=' + N + rb'\[' + N
                    + rb'\];)(?=if\(\2\.kind!==`work`\|\|' + N + rb'\(\2\.entry\)\|\|\2\.entry\.tone===`error`)',
                    lambda m: m[1] + b'if(t3Hidden.has(' + m[2] + b'.id))continue;')
        out = _edit(out, rb'(;)((' + N + rb')<' + N + rb'\.length&&\3!==' + N + rb';\)\{let (' + N + rb')=' + N
                    + rb'\[\3\];)(?=if\(!\4\|\|\4\.kind!==`work`)',
                    lambda m: m[1] + m[2] + b'if(t3Hidden.has(' + m[4] + b'?.id)){' + m[3] + b'+=1;continue}')
        out = _edit(out, rb'\((' + N + rb')\.entry\.runId\?\?null\)!==\((' + N
                    + rb')\.entry\.runId\?\?null\)\|\|\1\.attempt\?\.id!==\2\.attempt\?\.id(?=\)break;)',
                    lambda m: b'!t3Hidden.same(' + m[2] + b',' + m[1] + b')&&(' + m[0] + b')')
    except ValueError as error:
        print(f"Chat rows changed. Agents stay in the chat: {error}", file=sys.stderr)
        return data
    # Decorate only menu rows, after React's cached native props are built.
    # The outline supplies the selection even when a timer's item lacks it.
    try:
        outline, props = _one(
            rb'(' + N + rb')\?\.executedModel\?\?\1\?\.model\?\?null,' + N
            + rb'=\1\?\.modelSelection,' + N + rb'=\1\?\.result\?\?(' + N + rb')\.result', out).groups()
        out = _edit(out, rb'("data-v2-item-type":' + N + rb',"aria-description":' + N
                    + rb',icon:' + N + rb',label:' + N + rb',trailing:' + N
                    + rb'\}.{1,220}?;let ' + N + rb'=)(' + N + rb')(?=,' + N + rb';)',
                    lambda m: m[1] + b't3AgentDock.row(' + m[2] + b',' + props + b'.parentRef,'
                    + outline + b'?.modelSelection)')
    except ValueError as error:
        print(f"Agent effort labels unavailable: {error}", file=sys.stderr)
    return out + b'\n' + SOURCE.read_bytes()


def _main_chat_button(data: bytes, react: bytes) -> bytes:
    """Move the subagent's parent action into the measured composer stack."""
    try:
        panel = _one(rb'forceExpandedMobileComposer:' + N + rb',embedded:(' + N + rb')\}=', data)[1]
        origin = _one(rb'onOpenParent:(' + N + rb')\?\.open===void 0\?null:', data)[1]
        resolve = _one(rb'\?(' + N + rb')\(\{lineage:' + N + rb'\.lineage,forkedFrom:', data)[1]
        ref = _one(rb'originThreadEnvironmentId:(' + N + rb')\?\.environmentId,originThreadId:\1\?\.threadId', data)[1]
        lookup = _one(rb'let (' + N + rb')=(' + N + rb')\(' + N + rb'\),' + N
                      + rb'=\1===null\?[^;]{1,80}:\1\.deletedAt!=null;', data)[2]
        arrow = _one(rb'onClick:' + N + rb'\.onBackToSubagents,children:\(0,' + N
                     + rb'\.jsx\)\((' + N + rb'),\{\}\)', data)[1]
        # The panel host already shows the parent, so T3 omits the normal open callback.
        out = _edit(data, rb'parentPanel:(' + N + rb'\.sideChatParentPanel),onClose:(' + N + rb'),',
                    lambda m: b'parentPanel:{...%s,t3Close:%s},onClose:%s,' % (m[1], m[2], m[2]))
        # Append after the child approval prompts, immediately before the composer shell.
        # Keep its React sibling slot stable so drafts and editor focus survive updates.
        out = _edit(out, rb'(' + N + rb')=\(0,' + N + rb'\.jsx\)\(' + N + rb',\{threadRef:' + N
                    + rb',onOpenThread:(' + N + rb')\}\),[^;]{1,180};(?=let [^;]{1,300}onOpenParent:)',
                    lambda m: m[0] + b'let t3Back=t3MainChat(%s,%s,%s,%s);if(t3Back)%s=%s.createElement(%s.Fragment,null,%s,t3Back);'
                    % (origin, ref, panel, m[2], m[1], react, react, m[1]))
        out = _edit(out, rb'onOpenParent:(?=' + re.escape(origin) + rb'\?\.open===void 0)',
                    lambda m: m[0] + b't3Back?null:')
        out = _edit(out, rb'originTitle:(?=' + N + rb'\?\.title\?\?null,originDescription:)',
                    lambda m: m[0] + b't3Back?null:')
        out = _edit(out, rb'parentThreadLink:(' + N + rb'),workflowOpening:',
                    lambda m: b'parentThreadLink:t3Back?{...%s,open:void 0}:%s,workflowOpening:' % (m[1], m[1]))
        return out + (b'\nconst t3MainChat=globalThis.t3AgentDock?.mainChat?.(%s,%s,%s,%s)??(()=>null);\n'
                      % (react, arrow, lookup, resolve))
    except ValueError as error:
        print(f"Subagent return button unavailable. Keeping native links: {error}", file=sys.stderr)
        return data


def bridge_composer(data: bytes) -> bytes:
    if not SOURCE.exists():
        return data
    try:
        env, thread = _one(rb'composerDraftTarget:' + N + rb',environmentId:(' + N
                           + rb'),canOperateThread:[^{}]{1,500}?activeThreadId:(' + N
                           + rb'),activeThread:' + N + rb',activeThreadRuns:', data).groups()
        # Reuse T3's own agent row and provider icon.
        jsx, agent = _one(rb'\(0,(' + N + rb')\.jsx\)\((' + N + rb'),\{parentRef:' + N + rb',item:' + N
                          + rb',onOpenThread:' + N + rb'\.onOpenThread,background:', data).groups()
        icon, = set(re.findall(rb'\.jsx\)\((' + N + rb'),\{driverKind:' + N + rb',displayName:', data))
        react, = set(re.findall(rb'\(0,(' + N + rb')\.useSyncExternalStore\)\(', data))
        dom, = set(re.findall(rb'\(0,(' + N + rb')\.createPortal\)\(', data))
        # ChatView subscribes to the thread summary independently of paged history.
        # Publish from the parent because React caches both composer layouts.
        projected, shell, child_shells = _one(
            rb'projectedSubagents:(' + N + rb'),pendingSubagentTasks:' + N
            + rb',runningSubagentCount:(' + N + rb')\?\.runningSubagentCount[^}]*?childSubagentShells:(' + N + rb')', data).groups()
        parent_env, parent_thread = _one(
            rb'composerDraftTarget:' + N + rb',environmentId:(' + N
            + rb'),attachmentUploadsCapabilityKnown:[^{}]{1,500}?activeThreadId:(' + N
            + rb'),activeThread:' + N + rb',activeThreadRuns:', data).groups()
        data = _edit(data, rb'(?=let ' + N + rb'=\[\.\.\.(' + N + rb')\?\.values\(\)\?\?\[\]\]\.includes\(`approval`\))',
                     lambda m: b'(0,%s.useLayoutEffect)(()=>{globalThis.t3AgentDock?.sync(%s,%s,%s,%s,%s,%s)});'
                     % (react, parent_env, parent_thread, shell, projected, m[1], child_shells))
        # The logos start the box's bottom row, left of the model controls.
        badges = b'(0,' + jsx + b'.jsx)(T3AgentBadges,{environmentId:' + env + b',threadId:' + thread + b'%s})'
        data = _edit(data, rb'(?=\(0,' + N + rb'\.jsxs\)\(`div`,\{"data-chat-composer-actions":`right`)',
                     lambda m: badges % b'' + b',')
        # The footer and resting controls can coexist during transitions. Mount
        # exactly one dock, preferring the footer while it is present.
        footer = _one(rb'(' + N + rb')=' + N + rb'&&[^;]{1,180}?\?null:\(0,' + N
                      + rb'\.jsxs\)\(`div`,\{"data-chat-composer-footer"', data)[1]
        data = _edit(data, rb'(' + N + rb'\[\d+\]!==' + N + rb'(?:\|\|' + N + rb'\[\d+\]!==' + N + rb'){0,9}\?\(' + N + rb'='
                     + N + rb'\?\(0,' + N + rb'\.)jsx(\)\(`div`,\{className:`h-8`,children:)(\(0,' + N
                     + rb'\.jsx\)\(`div`,\{ref:' + N + rb',className:`absolute bottom-2 inset-x-4 min-w-0`,.{1,500}?children:'
                     + N + rb'\}\)\}\))\}\):null',
                     lambda m: b'!0||' + m[1] + b'jsxs' + m[2] + b'[' + m[3] + b',' + footer + b'==null&&' + badges % b',resting:!0'
                     + b']}):null')
    except ValueError as error:
        print(f"Message box changed. Agents stay in the chat: {error}", file=sys.stderr)
        return data
    # Use the same mutation, permission and target resolver as the subagent
    # panel. If Nightly changes, keep its native status and stop controls.
    controls = b''
    try:
        hook, actions, allowed, permission = _one(
            rb'=('+ N + rb')\((' + N + rb')\.interruptTurn\),' + N
            + rb'=\1\(' + N + rb'\.stopWorkflow\),' + N + rb'=(' + N + rb')\(' + N + rb',(' + N + rb')\),', data).groups()
        resolver = _one(rb'function (' + N + rb')\(' + N + rb'\)\{let ' + N + rb'=' + N
                        + rb'\(\{subagent:' + N + rb'\.subagent\?\?null,childThreadId:[^;]+;return [^}]+\.canOperateWorkflow:', data)[1]
        operate = _one(rb'!(' + N + rb')\(' + N + rb',`orchestration:operate`\)\)return;let '
                       + N + rb'=\{threadKey:`[^,]+,taskIds:', data)[1]
        data = _edit(data, rb'(let ' + N + rb'=' + N + rb',' + N + rb'=(' + N + rb')\?)(?='
                     + N + rb'\(\{environmentId:(' + N + rb'),threadId:\2\.id,tasks:(' + N
                     + rb'),turnItems:' + N + rb',locale:' + N + rb',stopDisabled:)',
                     lambda m: b'let t3Covered=globalThis.t3AgentDock?.useCovered?.(%s,%s?.id,%s);'
                     % (m[3], m[2], m[4]) + m[1][:-1] + b'&&!t3Covered?')
        controls = (b',useInterrupt:()=>%s(%s.interruptTurn),useAllowed:id=>%s(id,%s),'
                    b'resolveStop:%s,canOperate:id=>%s(id,`orchestration:operate`)'
                    % (hook, actions, allowed, permission, resolver, operate))
    except ValueError as error:
        print(f"Agent stop controls unavailable: {error}", file=sys.stderr)
    return _main_chat_button(data, react) + (b'\nconst T3AgentBadges=globalThis.t3AgentDock?.create('
                   b'{React:%s,createPortal:%s.createPortal,Agent:%s,Icon:%s%s})??(()=>null);\n'
                   % (react, dom, agent, icon, controls))
