// Keep live progress updates easy to scan. An agent can start a named step by
// opening an update with a bold line of its own. Without names, the newest
// update stays full and earlier ones are single lines with their age. All but
// the last three sit behind one row. Rows keep T3's own message component, so
// links, code and find work as before.
const t3UpdateSteps = (() => {
  const TITLE = /^\s*\*\*([^*\n]{2,80})\*\*[ \t]*(?:\r?\n|$)/;
  const STEP = 't3-step:', CLOSED = 't3-step-closed:', EARLIER = 't3-step-earlier:', LINE = 't3-step-line:';
  const LINES = 3;
  const AWAY = 4000;
  const READ_AFTER = 1800;

  const millis = value => value == null ? NaN : typeof value === 'string' ? Date.parse(value) :
    Number(value.epochMilliseconds ?? value.epochMillis ?? value);

  // Step names are short instructions, so only a clear request to the reader
  // is not one.
  const NOT_NAME = /\?|\b(?:please|you|your)\b|^(?:yes|no|approve|tap|click|press|sign in(?:to)?|log in(?:to)?|go ahead)\b|\]\(/i;
  function title(text) {
    const name = text?.match(TITLE)?.[1].trim().replace(/[:.]$/, '');
    // A sentence that asks for something is a request, not a name.
    return name && !NOT_NAME.test(name) && !(/^\s*\*\*[^*\n]+[.!]\*\*/.test(text) && ASKS.test(name)) ? excerpt(name) : null;
  }

  // Lift the first sentence so updates can be skimmed. Anything that is not
  // plain prose keeps its own formatting.
  function lead(text) {
    const body = text.replace(/^(?:[ \t]*\r?\n)+/, ''), first = body.match(/^.*/)[0];
    if (/^(?:[ \t#>|]|[-+*]\s|\d+[.)]\s|```|~~~|---)/.test(first) || first.includes('``') || /^\r?\n[ \t]*\S/.test(body.slice(first.length))) return text;
    let stop = first.length;
    for (const match of first.matchAll(/[.!?]["”’)]?(?=\s+["“‘`(]?[\p{Lu}\d])/gu)) {
      const before = first.slice(0, match.index + match[0].length);
      if (/\b(?:e\.g|i\.e|vs|etc|approx|Dr|Mr|Ms|St|No)\.$/.test(before) || before.split('`').length % 2 === 0) continue;
      stop = before.length;
      break;
    }
    const sentence = first.slice(0, stop).trimEnd();
    if (!sentence || /[*_[\]<>|~\\$]/.test(sentence.replace(/`[^`\n]*`/g, '')) || sentence.split('`').length % 2 === 0) return text;
    return '**' + sentence + '**' + body.slice(sentence.length);
  }

  function text(raw, row) {
    if (row.t3AnswerLabel && raw) return raw.replace(/^\s*\*\*Answer\*\*[ \t]*\r?\n\s*/, '');
    if (!row.t3Step || row.t3Plain || !raw) return raw;
    const named = row.t3Named || row.message.streaming && row.t3StepName && title(raw) === row.t3StepName;
    if (row.message.streaming) {
      // Wait for the first line before deciding whether it names a step.
      const open = raw.trimStart();
      if (open.length < 84 && open.startsWith('**') && !open.includes('\n') && !/^\*\*[^*]+\*\*\s*\S/.test(open) && !NOT_NAME.test(open.slice(2))) return '';
      return named ? raw.replace(TITLE, '').replace(/^\s*\n/, '') : raw;
    }
    const rest = named ? raw.replace(TITLE, '') : raw;
    return rest.trim() ? lead(rest) : '';
  }

  // Track updates that arrived while the reader was away from this chat.
  const views = new Map();
  function arrive(view, now) {
    if (now - view.seen > AWAY) {
      if (view.from !== view.seen) view.read = new Set();
      view.from = view.seen;
      view.to = now;
    }
  }
  const threadOf = input => {
    if (input?.t3Dock) return input.t3Dock;
    const row = input?.timelineEntries?.findLast(row => (row?.entry ?? row)?.projectedItem?.item?.threadId);
    return (row?.entry ?? row)?.projectedItem.item.threadId;
  };
  // T3 reuses its rows when a chat has not changed, which would keep old marks.
  function back(input) {
    const view = views.get(threadOf(input));
    return !!view?.to && (view.drawn !== view.from || Date.now() - view.seen > AWAY);
  }
  function visit(thread, rows, now) {
    const view = views.get(thread) ?? {seen:now, from:Infinity, to:0, read:new Set()};
    view.read ??= new Set();
    if (thread == null) return view;
    arrive(view, now);
    view.drawn = view.from;
    view.rows = new Set(rows.filter(row => row.kind === 'message' || row.t3Activity).map(row => row.id));
    // Keep the most recent chats only.
    views.delete(thread);
    views.set(thread, view);
    if (views.size > 50) views.delete(views.keys().next().value);
    return view;
  }
  // Only the mounted chat can acknowledge updates. A row can be mounted
  // outside the scroll area or behind the composer, so check its first line.
  function watch(thread, redraw) {
    let visible = new Map();
    const reset = () => visible.clear();
    function look() {
      const view = views.get(thread);
      if (!view || document.hidden || !document.hasFocus()) return reset();
      const now = Date.now(), previous = visible;
      visible = new Map();
      let changed = false;
      for (const el of document.querySelectorAll('.messages-timeline-scroll [data-timeline-row-id]')) {
        const id = el.dataset.timelineRowId;
        if (!view.rows.has(id)) continue;
        if (now - view.seen > AWAY) {
          arrive(view, now);
          changed = view.drawn !== view.from;
        }
        view.seen = now;
        const update = view.pending.get(id);
        if (!update || view.read.has(update)) continue;
        const box = el.getBoundingClientRect();
        if (!el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + Math.min(14, box.height / 2)))) continue;
        const since = previous.get(id) ?? now;
        if (now - since < READ_AFTER) visible.set(id, since);
        else {
          view.read.add(update);
          changed = true;
        }
      }
      if (changed) redraw();
    }
    look();
    const timer = setInterval(look, 1000);
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      clearInterval(timer);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }
  function useView(React, input) {
    const thread = threadOf(input);
    const [revision, redraw] = React.useReducer(n => n + 1, 0);
    React.useEffect(() => thread == null ? undefined : watch(thread, redraw), [thread]);
    return React.useMemo(() => ({...input, t3StepRevision:revision}), [input, revision]);
  }

  // What may be tucked away. Anything that could be meant for the reader stays.
  const VERBS = '(?:please|go ahead|(?:double-)?(?:tap|click)|press|approve|allow|grant|scan|choose|select|sign in(?:to)?|log in(?:to)?|enter|(?:open|unlock)(?! (?:and|or)\\b|[,.;:)])|enable|disable|connect|disconnect|unplug|paste|reply|(?:send|tell|give|show) me|reload|relaunch|restart|reboot|pair|look for|watch for|go to|stay|try|make sure|turn (?:on|off)|plug in)';
  // These also start notes, such as "Install finished", so they need an object.
  const ORDERS = '(?:accept|add|answer|bring|call|check|close|confirm|copy|delete|download|drag|hit|hold|insert|install|join|keep|leave|lock|move|open|pick|plug|pull|push|put|quit|read|remove|review|run|save|send|set|start|stop|swipe|switch|test|type|unlock|update|use|visit|wait for|wake)';
  const ASKS = new RegExp([
    '\\?(?:[\\s*_)"\'’”]|$)',
    // Instructions, at the start of a sentence or after a comma.
    '(?:^|[.!;:,][*_"”)]*\\s+|[—–]\\s*)[*_"“(]*' + VERBS + '\\b',
    '(?:^|[.!][*_"”)]*\\s+)[*_"“(]*' + ORDERS + ' (?:the|this|that|it|your|a|an|any|one|both|all)\\b', '\\bplugging (?:it )?in would\\b',
    '(?:^|[.!,][*_"”)]*\\s+)' + ORDERS + ' [*_"“`]', '\\bhit (?:yes|ok|okay|allow|approve|open|install|continue|enter|return|cancel|done|save|update)\\b', '\\blet me know (?:if|when|whether|which|what|how|once)\\b',
    '(?:^|[.!?:;,—–-][*_"”)]*\\s+|\\b(?:so|but|and|then|now) )you(?:[\'’]ll)? (?:need to|should|must|have to|can approve)\\b',
    // Something is held up until the reader acts.
    '\\b(?:can[\'’]?t|cannot|can not) (?:continue|proceed|go on|start|finish)[^.!?]{0,40}\\b(?:until|without)\\b', '\\b(?:stalled|stuck|blocked)\\b[^.!?]{0,60}\\b(?:password|approval|prompt|permission|sign.?in)\\b',
    '\\b(?:prompt|pop-?up|dialog|password card)\\b[^.!?]{0,20}\\bis (?:up|open|showing)\\b', '\\bwaiting (?:on|for) (?:a |the )?(?:touch|face) ID\\b',
    '\\b(?:I|we)(?:[\'’]ll)? (?:still )?need (?:the|a|an|your)\\b[^.!?]{0,40}\\b(?:code|password|PIN|key|token|login|your)\\b',
    '(?<!\\b(?:what|anything)(?:[\'’]s| is) )\\bwaiting (?:on|for) (?:you|your|approval|permission|confirmation|input)\\b',
    '\\bplease\\b', '\\b(?:needs? you(?:r (?:ok|okay|yes|click|go.?ahead|answer|decision|approval|input|confirmation|choice|help))?|can you)\\b', '\\bwatching for your\\b', '\\b(?:prompts?|approval)\\b[^.!?]{0,25}\\bwaiting\\b', '\\bapproval prompt\\b', '[“"]approve[”"]',
    '\\b(?:needs?|requires?|pending|ask(?:ing)? for)\\b[^.!?\\n]{0,60}\\b(?:administrator|password|permission|approval|pairing|enabled|your yes|one yes)\\b',
    '\\b(?:recording|audio|message) (?:was |got )?cut off\\b', '\\b(?:signed|logged) out\\b|\\bpermissions? (?:(?:is|are) )?(?:still )?(?:off|missing)\\b',
    // Answers and corrections.
    '^[\\s*_]*(?:yes|no|correction)\\b(?=\\s*[,.!:—–-])', '^[\\s*_]*I[\'’]d\\b'].join('|'), 'i');
  const TO_READER = /\b(?:you|yours|please|go ahead)\b/i;
  const TELLING = /\b(?:I|we)(?:['’]ll| will) (?:let you know|update you|tell you)\b/gi;
  const RICH = /\n\s*\n|^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|[>|]|```|~~~)|!\[|<img\b/m;
  const CODE = /^(?: {4}|\t)\s*\S/m;
  const DOING = '(?:re-?)?(?:apply|build|captur|check|collect|compar|confirm|continu|deploy|download|evaluat|finish|fix|generat|hold|includ|inspect|install|investigat|keep|launch|look|monitor|prepar|profil|publish|read|report|retry|review|run|start|synthesi[sz]|summari[sz]|test|trac|upgrad|verif|wait|watch|wir|work)';
  const PROGRESS = new RegExp("\\b(?:I|we)(?:['’]ll|['’]m|['’]re| will| am| are) (?:(?:now|still|also|then|only) )?" + DOING + '\\w*' +
    '|(?:^|[.;:,—–-]\\s*|\\b(?:and|now|still|am|are|is|they[\'’]re) )' + DOING + '\\w*ing\\b' +
    '|\\b(?:is|are|still) (?:pending|queued|in progress|under ?way)\\b|(?<!\\b(?:no|none|nothing|zero)\\b[^.!?]{0,40})\\bremain(?:s|ing)?\\b', 'i');
  // An update about the agent's own work, such as "I'll check" or "Running it".
  const OWN = new RegExp("^(?:(?:good question|sure|ok|okay|got it|right|thanks|will do)[,.!] +)?(?:(?:now|still) )?(?:(?:I|we)(?:['’]ll| will)\\b|let me\\b|(?:(?:I|we)(?:['’]m|['’]re| am| are) (?:(?:now|still|also) )?)?" + DOING + '\\w*ing\\b)', 'i');
  const FILE = /\]\(<?(?:file:|\/)/;
  const raw = row => typeof row.message.text === 'string' ? row.message.text : '';
  // What a message says besides the step it names.
  const plain = row => (title(raw(row)) ? raw(row).replace(TITLE, '') : raw(row)).trim();
  const prose = text => text.replace(/`[^`\n]*`/g, '``');

  const isReply = row => row.kind === 'message' && row.message.role === 'assistant';
  const isPrompt = row => row.kind === 'message' && row.message.role === 'user';
  const isSteer = row => isPrompt(row) && ['steer', 'promoted_queued_to_steer'].includes(row.message.inputIntent);
  // T3 ends a run at every wait for other agents, so a run's last message can
  // be a progress note or something to act on. Only clear notes may close.
  const endsRun = row => row.showAssistantMeta || row.assistantMetaBelow || row.projectedItem?.item?.phase === 'final_answer';
  const media = ({attachments, mediaSizes}) => attachments?.length > 0 || Object.keys(mediaSizes ?? {}).length > 0;
  function isNote(row) {
    const {message} = row, item = row.projectedItem?.item, text = plain(row);
    return item?.type === 'assistant_message' && item.delivery !== 'async' && !media(message) && (excerpt(text) || title(raw(row))) &&
      text.length < 2000 && excerpt(text).length <= 320 && !RICH.test(text) && !CODE.test(raw(row).replace(TITLE, '')) && !FILE.test(prose(text)) && !ASKS.test(prose(text));
  }
  function mayClose(row) {
    if (!isNote(row)) return false;
    const words = prose(plain(row)), told = words.replace(TELLING, 'I’ll report');
    return !endsRun(row) || !TO_READER.test(told) && PROGRESS.test(told);
  }

  // The words of an update without its formatting. Code keeps its symbols.
  function excerpt(text) {
    return text.replace(/^::[\w-]+\{title="([^"\n]*)"\}/, '$1').replace(/^::[\w-]+\{[^}\n]*\}/, '').replace(/!?\[((?:\\.|\[[^\]\n]*\]|[^[\]\\\n])*)\]\((?:<[^>\n]*>|(?:[^()\n]|\([^()\n]*\))*)\)/g, '$1')
      .split(/(`[^`\n]+`)/).map((part, i) => i % 2 ? part.slice(1, -1) : part.replace(/\*\*|__/g, '').replace(/\\([^\w\s])/g, '$1')).join('')
      .replace(/\s+/g, ' ').trim();
  }

  // Odd data must never take the chat down with it.
  function rows(list, input, now) {
    try { return arrange(list, input, now); } catch (error) {
      globalThis.console?.error(error);
      return list;
    }
  }

  function arrange(list, input, now = Date.now()) {
    if (!input.isWorking && !list.some(row => row.t3Activity && row.t3Status)) return list;
    // Only the request being worked on. Finished ones keep T3's folding.
    let start = 0;
    list.forEach((row, i) => {
      if (row.t3Activity || isPrompt(row) && !isSteer(row) && !row.message.idleCompaction) start = i + 1;
    });
    const view = visit(threadOf(input), list, now);
    const chosen = input.expandedWorkGroupIds ?? new Set();
    const isNew = row => { const at = millis(row.createdAt); return at > view.from && at <= view.to && !view.read.has(row.id); };
    const found = row => [input.revealedMessageId, input.t3FindId].some(id => id != null && (id === row.id || id === row.message.id));

    const live = list.slice(start);
    const newest = live.findLast(row => isReply(row) && !row.message.streaming && raw(row).trim());
    const steps = [], lines = [], member = new Map(), named = new Map();
    let step = null, recent = [], owed = 0, asked = null, promised = false, waits = 0, begun = false;
    for (const row of live) {
      if (!isReply(row)) {
        // Cards, notices and messages stay where they are.
        if (isSteer(row) && row.message.createdBy !== 'agent') {
          owed = 2;
          promised = begun = false;
          waits = 0;
          asked ??= millis(row.createdAt);
        }
        continue;
      }
      const {streaming} = row.message, item = row.projectedItem?.item;
      const empty = !raw(row).trim() && !media(row.message);
      if (empty && !streaming) continue;
      // A message from the reader ends the step once its first reply is here.
      // That reply stays open. So do the next ones that are not only about the
      // agent's own work: one after an "I'll check", else two in all, as the
      // first may have been on its way already. A note about the work on the way
      // to an answer does not count, once. A second new step means the agent has
      // moved on.
      let reply = false;
      if (owed && !streaming && item?.delivery !== 'async' && !raw(row).startsWith('::')) {
        const first = asked != null, own = OWN.test(plain(row)), still = own || promised && PROGRESS.test(plain(row)), name = title(raw(row)), next = name && name !== step?.name;
        if (first && step?.name !== name) {
          if (step) Object.assign(step, {to:asked, cut:true});
          step = null;
        }
        asked = null;
        reply = first || !own && !(next && begun);
        owed = next && begun ? 0 : own || still && !waits++ ? 1 : reply ? owed - 1 : 0;
        promised = still;
        begun ||= !!next;
      }
      if (row.t3Direct) continue;
      const closable = !streaming && !reply && mayClose(row);
      // A name counts even when its message is too long or rich to fold.
      const name = streaming || item?.type !== 'assistant_message' || item.delivery === 'async' ||
        endsRun(row) && !plain(row) ? null : title(raw(row));
      if (name && name !== step?.name) {
        if (step) step.to = millis(row.createdAt);
        steps.push(step = {id:row.id, row, name, from:millis(row.createdAt), to:null, notes:[]});
        recent = [];
      }
      if (name) named.set(row, step);
      if (step && asked == null) {
        if (streaming || closable || !endsRun(row) || name) member.set(row, {step, folds:closable || streaming});
        if (closable && plain(row)) step.notes.push(row);
      } else if (closable && row !== newest) {
        lines.push(row);
        recent = [...recent, row].slice(-LINES);
      }
    }

    const heads = new Map(), hidden = new Set(), shown = new Map();
    const head = (row, key, data) => ({kind:'work', id:'t3-step-head:' + key, createdAt:row.createdAt,
      groupedEntries:[], isExpandedToolGroup:false, t3StepHead:{...data, key}, t3Step:JSON.stringify(data)});
    const add = (row, value) => heads.set(row, [...heads.get(row) ?? [], value]);

    // Named steps: one open at a time, starting with the current one.
    const latest = steps.at(-1), active = latest?.to == null ? latest : null;
    const picked = steps.filter(item => item !== active && chosen.has(STEP + item.id));
    const open = picked.at(-1) ?? (!active || chosen.has(CLOSED + active.id) ? null : active);
    // The newest update stays out while an older step is open.
    const peeks = (row, item) => row === newest && item !== open && !chosen.has(CLOSED + item.id);

    // One mark shows where unread updates begin. Opening an update moves it on.
    const opened = lines.filter(row => chosen.has(LINE + row.id)), last = picked.at(-1);
    opened.forEach(row => view.read.add(row.id));
    if (view.step && view.step !== last?.id) steps.find(item => item.id === view.step)?.notes.forEach(row => view.read.add(row.id));
    view.step = last?.id;
    const pending = live.filter(row => isReply(row) && isNew(row) && (plain(row) || media(row.message)));
    const unread = pending[0];
    view.pending = new Map(pending.map(row => [row.id, row.id]));
    const fresh = away => away.includes(unread) ? away.filter(isNew).length : 0;

    // Updates without a name are lines, one open at a time. The last three stay
    // out until a step follows them, and older ones share one row at the top.
    const old = lines.filter(row => !recent.includes(row)), group = EARLIER + lines[0]?.id;
    // One older line on its own stays a line.
    const grouped = old.length > (recent.length < LINES ? 1 : 0), listed = !grouped || chosen.has(group);
    const away = listed ? old : old.filter(row => !chosen.has(LINE + row.id) && !found(row));
    if (grouped && away.length) add(lines[0], head(lines[0], group, {kind:'count', name:away.length + ' earlier update' + (away.length > 1 ? 's' : ''),
      fresh:listed ? 0 : fresh(away), open:listed,
      toggle:[...listed ? opened.filter(row => old.includes(row)).map(row => LINE + row.id) : [], group]}));
    for (const row of lines) {
      const id = LINE + row.id, at = millis(row.createdAt), mine = chosen.has(id), out = listed || recent.includes(row);
      if (mine || found(row)) shown.set(row, {t3Step:'note' + (mine ? ' t3-step-opened' : '') + (out ? '' : ' t3-step-old'), t3Plain:true,
        t3StepHead:{at, key:out ? id : group, toggle:mine ? [id] : []}});
      else {
        hidden.add(row);
        if (out) add(row, head(row, id, {kind:'line', name:excerpt(raw(row)), at, fresh:row === unread ? 1 : 0, open:false,
          toggle:[...opened.map(other => LINE + other.id), id]}));
      }
    }

    // With nothing to open, the name stays in its message until the step is
    // done. Then it gets its check and time, but no button.
    const plainStep = item => !item.notes.length && (item.to == null || item.cut || !plain(item.row) && media(item.row.message));
    for (const [row, item] of named) {
      if (row.id !== item.id || plainStep(item)) continue;
      const toggle = picked.filter(other => other !== item).map(other => STEP + other.id);
      if (item !== active) toggle.push(STEP + item.id);
      else if (item === open || chosen.has(CLOSED + item.id)) toggle.push(CLOSED + item.id);
      // A step the reader interrupted may not be finished, so it gets no check.
      add(row, head(row, STEP + item.id, {kind:'step', name:item.name, from:item.from, to:item.cut ? null : item.to,
        fresh:item === open ? 0 : fresh(item.notes.filter(row => !peeks(row, item))), open:item === open, toggle:item.notes.length ? toggle : []}));
    }
    for (const [row, {step:item, folds}] of member) {
      if (plainStep(item)) continue;
      // A name with nothing under it is only a heading.
      const titled = named.has(row), target = found(row);
      if (!target && (titled && !plain(row) && !media(row.message) || folds && item !== open && !row.message.streaming && !peeks(row, item))) hidden.add(row);
      else shown.set(row, {t3Step:(row === unread ? 'new' : 'read') + (target ? ' t3-step-found' : ''), t3Plain:target, t3Named:titled && !!plain(row), t3StepName:item.name});
    }
    if (!steps.length && !lines.length && !unread) return list;
    if (unread && !shown.has(unread) && !hidden.has(unread)) shown.set(unread, {t3Step:'unread', t3Plain:true});

    // The newest reply keeps T3's copy button and time. Earlier ones get theirs
    // back when the work is done, because the space for them made the gaps
    // between updates uneven.
    const bare = new Set(live.filter(row => isReply(row) && row !== newest || hidden.has(row)).map(row => row.message.id));
    const out = [];
    let first = true;
    for (const [i, row] of list.entries()) {
      for (const item of heads.get(row) ?? []) {
        if (first) {
          item.t3StepHead.first = true;
          item.t3Step = JSON.stringify(item.t3StepHead);
        }
        first = false;
        view.rows?.add(item.id);
        // A compact line shows the update. A collapsed group shows only its label.
        if (item.t3StepHead.kind === 'line' && view.pending.has(row.id)) view.pending.set(item.id, row.id);
        out.push(item);
      }
      if (hidden.has(row) || row.kind === 'assistant-meta' && bare.has(row.message.id)) continue;
      const extra = shown.get(row);
      if (i >= start && row.kind === 'message') first = false;
      const strip = row.kind === 'message' && bare.has(row.message.id) && (extra || endsRun(row));
      out.push(!extra && !strip ? row : {...row, ...extra, ...strip &&
        {showAssistantMeta:false, showAssistantCopyButton:false, assistantMetaBelow:false}});
      // T3 adds space where its work rows end. An open line is still in the list.
      if (extra?.t3Step.startsWith('note') && out.at(-2)?.t3StepHead) out[out.length - 2].continuesWorkLog = true;
    }
    // T3's space below a message, where the list ends with an open line.
    out.forEach((row, i) => { if (row.t3Step?.startsWith('note') && !out[i + 1]?.t3StepHead) row.t3Step += ' t3-step-end'; });
    return out;
  }

  function span(ms) {
    const minutes = Math.floor(Math.max(0, ms) / 60000);
    if (!Number.isFinite(minutes)) return '';
    if (minutes < 1) return '<1m';
    return minutes < 60 ? minutes + 'm' : Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + minutes % 60 + 'm' : '');
  }

  const age = ms => ms < 60000 ? 'now' : span(ms) + ' ago';

  function make(React, Context, Reply) {
    const h = React.createElement;
    // The activity bar owns the live ring and elapsed time.
    const icon = () => h('svg', {viewBox:'0 0 14 14', fill:'none', stroke:'currentColor', strokeWidth:1.5,
      strokeLinecap:'round', strokeLinejoin:'round', role:'img', 'aria-label':'Done'}, h('path', {d:'M2.5 7.5l3 3 6-7'}));
    const arrow = () => h('svg', {viewBox:'0 0 14 14', fill:'none', stroke:'currentColor', strokeWidth:1.5,
      strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':true, className:'t3-step-arrow'}, h('path', {d:'M5 3l4 4-4 4'}));
    // Ages move on by themselves.
    function Age({at}) {
      const [, tick] = React.useState(0);
      React.useEffect(() => {
        const timer = setInterval(() => tick(count => count + 1), 30000);
        return () => clearInterval(timer);
      }, []);
      return Number.isFinite(at) && h('span', {className:'t3-step-age', title:new Date(at).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})}, age(Date.now() - at));
    }
    const press = (event, {key, toggle}, onToggleWorkGroup, anchorKey) => {
      toggle.forEach(id => onToggleWorkGroup(id, anchorKey));
      // Opening a line replaces its button, so keep a keyboard user on it.
      if (event.detail === 0) requestAnimationFrame(() => requestAnimationFrame(() =>
        document.querySelector(`[data-t3-step="${CSS.escape(key)}"]`)?.focus({preventScroll:true})));
    };
    function T3UpdateStep({anchorKey, t3StepHead}) {
      const {kind, name, at, from, to, fresh, open, first, key, toggle} = t3StepHead;
      const {onToggleWorkGroup} = React.use(Context);
      const done = kind === 'step' && to != null, line = kind === 'line', fixed = !toggle.length;
      return h(fixed ? 'div' : 'button', {className:'t3-step-head t3-step-' + kind + (first ? ' t3-step-first' : ''), 'data-t3-step':key,
        ...!fixed && {type:'button', 'aria-expanded':open, onClick:event => press(event, t3StepHead, onToggleWorkGroup, anchorKey)}},
        done ? icon() : arrow(),
        line && fresh > 0 && h('span', {className:'t3-step-dot', role:'img', 'aria-label':'New'}),
        h('span', {className:'t3-step-name', dir:'auto'}, name),
        !line && fresh > 0 && !open && h('span', {className:'t3-step-fresh'}, fresh + ' new'),
        line && h(Age, {at}), done && h('span', {className:'t3-step-age'}, span(to - from)));
    }
    // An opened line is T3's own message with the arrow and age beside it. All
    // share one row, because T3 cuts off anything drawn outside its row.
    T3UpdateStep.Reply = function T3UpdateReply({row}) {
      const {onToggleWorkGroup} = React.use(Context), {at, key, toggle} = row.t3StepHead, timer = React.useRef();
      React.useEffect(() => () => clearTimeout(timer.current), []);
      const close = event => {
        clearTimeout(timer.current);
        press(event, row.t3StepHead, onToggleWorkGroup, row.id);
      };
      return h('div', toggle.length > 0 && {onClick:event => {
        // A second click selects a word, which should not close it.
        if (event.detail === 1 && !event.target.closest('a, button, summary, input'))
          timer.current = setTimeout(() => document.getSelection().toString() || close(event), 250);
      }}, toggle.length > 0 && h('button', {type:'button', className:'t3-step-toggle', 'aria-expanded':true, 'aria-label':'Close update',
        'data-t3-step':key, onClick:close}, arrow()), h(Reply, {row}), h(Age, {at}));
    };
    return T3UpdateStep;
  }

  const STYLE = `
.t3-step-head {
  display: flex; align-items: center; width: 100%; padding: .25rem; text-align: start;
  font-size: .875rem; line-height: 1.625; border-radius: .375rem; cursor: pointer;
  --step-soft: color-mix(in srgb, var(--foreground) 66%, transparent);
  --step-faint: color-mix(in srgb, var(--foreground) 60%, transparent);
}
.t3-step-head > svg { width: .875rem; height: .875rem; flex: none; margin-inline-end: .625rem; }
.t3-step-head > svg { color: var(--step-faint); }
/* Keep the list off the activity bar above it. */
.t3-step-first { margin-top: .5rem; }
.t3-step-name { color: var(--step-soft); min-width: 0; overflow-wrap: anywhere; }
div.t3-step-head { cursor: default; }
button.t3-step-head:hover .t3-step-name, .t3-step-head[aria-expanded=true] .t3-step-name { color: var(--foreground); }
.t3-step-head[aria-expanded=true] .t3-step-name { font-weight: 600; }
.t3-step-head:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
.t3-step-fresh, .t3-step-age { flex: none; font-size: .75rem; white-space: nowrap; }
.t3-step-fresh { margin-inline-start: .625rem; }
.t3-step-age {
  margin-inline-start: auto; padding-inline-start: 1rem; font-variant-numeric: tabular-nums;
  color: color-mix(in srgb, var(--foreground) 60%, transparent);
}
.t3-step-fresh { color: var(--info-foreground, #60a5fa); }
/* Updates without a step name stay quiet: one column, no bold, no labels. */
.t3-step-line { position: relative; }
.t3-step-line .t3-step-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.t3-step-count[aria-expanded=true] .t3-step-name { font-weight: 400; }
.t3-step-line[aria-expanded=false]:not(:hover, :focus-visible) > .t3-step-arrow { opacity: 0; }
.t3-step-head[aria-expanded=true] > .t3-step-arrow, .t3-step-toggle > .t3-step-arrow { transform: rotate(90deg); }
.t3-step-dot {
  position: absolute; inset-inline-start: .5rem; width: .375rem; height: .375rem;
  border-radius: 50%; background: var(--info, #60a5fa);
}
.t3-step-line:is(:hover, :focus-visible) > .t3-step-dot { opacity: 0; }
/* Everything stays inside the row, because T3 clips its edges. */
.t3-step-body { position: relative; padding-inline-start: 1.5rem; }
:is(.t3-step-read, .t3-step-new):not(.t3-step-found) .chat-markdown:has(> p:first-child > strong:first-child) { color: color-mix(in srgb, var(--foreground) 66%, transparent); }
:is(.t3-step-read, .t3-step-new):not(.t3-step-found) .chat-markdown > p:first-child > strong:first-child { color: var(--foreground); font-weight: 500; }
.t3-step-note { padding-block: .125rem; padding-inline-end: .25rem; }
.t3-step-note > div { display: flex; }
.t3-step-note > div > :not(.t3-step-toggle, .t3-step-age) { flex: 1; min-width: 0; }
.t3-step-end { padding-bottom: .5rem; }
.t3-step-opened { cursor: pointer; }
.t3-step-note .t3-step-age { margin-top: .125rem; line-height: 1.375rem; }
.t3-step-note .chat-markdown { color: color-mix(in srgb, var(--foreground) 80%, transparent); }
.t3-step-toggle {
  position: absolute; inset-inline-start: 0; top: 0; width: 1.5rem; height: 1.875rem; padding-inline-start: .25rem;
  display: flex; align-items: center; border-radius: .375rem; cursor: pointer;
  color: color-mix(in srgb, var(--foreground) 60%, transparent);
}
.t3-step-toggle:hover { color: var(--foreground); }
.t3-step-toggle:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
.t3-step-toggle > svg { width: .875rem; height: .875rem; }
.t3-step-new::before, .t3-step-unread::before {
  content: "" / "New"; position: absolute; inset-inline-start: .5rem; top: .6875rem;
  width: .375rem; height: .375rem; border-radius: 50%; background: var(--info, #60a5fa);
}
`;
  if (typeof document !== 'undefined') {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
  }
  return {rows, back, useView, text, make, title, lead, span, views, mayClose, excerpt};
})();
