// Run with node --test t3-update-steps.test.cjs. No app or saved chats required.
const test = require('node:test');
const assert = require('node:assert/strict');
const source = require('node:fs').readFileSync(__dirname + '/t3-update-steps.js', 'utf8');
const fresh = () => require('node:vm').runInNewContext(source + '\nt3UpdateSteps', {console:{error(error) { throw error; }}});
const T0 = Date.parse('2026-12-26T22:00:00Z');
let ids = 0;
const msg = (text, minute, props = {}) => {
  const id = props.id ?? 'm' + ids++, {item, message, ...row} = props;
  return {kind:'message', id, createdAt:new Date(T0 + minute * 60000).toISOString(), showAssistantMeta:false,
    projectedItem:{item:{type:'assistant_message', threadId:'t', status:'completed', ...item}},
    message:{id:'msg:' + id, role:'assistant', text, ...message}, ...row};
};
const user = (minute, inputIntent) => msg('Do it', minute, {item:{type:'user_message'}, message:{role:'user', inputIntent}});
const bar = {kind:'work', id:'bar', t3Activity:true, t3Live:true, groupedEntries:[]};
const run = (steps, list, set = [], now = T0 + 20 * 60000, extra = {}) =>
  Array.from(steps.rows(list, {isWorking:true, timelineEntries:list, expandedWorkGroupIds:new Set(set), ...extra}, now));
const heads = rows => rows.filter(r => r.t3StepHead).map(r => r.t3StepHead);
const texts = rows => rows.filter(r => r.kind === 'message' && r.message.role === 'assistant').map(r => r.message.text);
const sample = () => [user(0), bar, msg('**One**\n\nFirst.', 1), msg('Second.', 2), msg('**Two**\n\nThird.', 4), msg('Fourth.', 5)];

test('only the current step is open, with real durations', () => {
  const out = run(fresh(), sample());
  assert.deepEqual(heads(out).map(h => [h.name, h.open, h.to == null ? null : (h.to - h.from) / 60000]),
    [['One', false, 3], ['Two', true, null]]);
  assert.deepEqual(texts(out), ['**Two**\n\nThird.', 'Fourth.']);
});

test('opening and closing steps keeps at most one open', () => {
  const steps = fresh(), list = sample();
  const set = new Set();
  const click = name => {
    for (const id of heads(run(steps, list, set)).find(h => h.name === name).toggle) set.has(id) ? set.delete(id) : set.add(id);
    return heads(run(steps, list, set)).filter(h => h.open).map(h => h.name).join();
  };
  // The newest update stays out while an older step is open.
  assert.deepEqual(texts(run(steps, list, ['t3-step:' + list[2].id])), ['**One**\n\nFirst.', 'Second.', 'Fourth.']);
  assert.deepEqual(['One', 'Two', 'Two', 'Two', 'Two', 'One', 'One'].map(click), ['One', 'Two', '', 'Two', '', 'One', '']);
});

test('finished runs and single updates are untouched', () => {
  const one = [user(0), bar, msg('One.', 1)];
  assert.deepEqual(run(fresh(), one), one);
  const list = [user(0), bar, msg('One.', 1), msg('Two.', 2)];
  assert.equal(fresh().rows(list, {isWorking:false, timelineEntries:list}), list);
});

// The chat that showed nothing: no names, and a new run at every wait.
const ended = {showAssistantMeta:true, showAssistantCopyButton:true, item:{phase:'final_answer'}};
const waiting = () => [user(0), {...bar, t3Status:'Waiting for agents'},
  msg("I’ll check your Trio setup and have the panel evaluate short labels.", 1),
  msg('Trio is reviewing which short labels T3 can reliably show. I’ll report once all three finish. No changes made.', 2, ended),
  msg('One review is in. I’ll wait for the other two before recommending a label set.', 3, ended),
  msg('Two reviews are in. Gemini’s review is still pending.', 4, {...ended, showAssistantMeta:false, assistantMetaBelow:true, id:'below'}),
  {kind:'assistant-meta', id:'assistant-meta:msg:below', message:{id:'msg:below'}},
  msg('Trio agrees on short labels but disagrees about brief actions.', 5),
  msg('Trio’s second round is checking how to handle quick actions.', 6),
  msg('Astra’s review is in. The other two are still pending.', 7, ended),
  msg('Astra and Opus have finished. Gemini’s final review is pending.', 8, ended)];

test('without names the newest stays full, three before it are lines and the rest share a row', () => {
  const list = waiting(), flip = (set, ids) => { for (const id of ids) set.has(id) ? set.delete(id) : set.add(id); return set; }, look = set => run(fresh(), list, set, undefined, {isWorking:false});
  const out = look();
  assert.deepEqual(heads(out).map(h => [h.kind, h.name, h.open]), [['count', '4 earlier updates', false],
    ['line', 'Trio agrees on short labels but disagrees about brief actions.', false],
    ['line', 'Trio’s second round is checking how to handle quick actions.', false],
    ['line', 'Astra’s review is in. The other two are still pending.', false]]);
  assert.equal(out.at(-1), list.at(-1));
  assert.equal(texts(out).length, 1);
  assert.ok(!out.some(r => r.kind === 'assistant-meta'));
  assert.equal(heads(out)[1].at, Date.parse(list[7].createdAt));
  // Opening the row turns those four into lines too, and only one line opens at a time.
  const opened = look(heads(out)[0].toggle);
  assert.deepEqual(heads(opened).map(h => h.kind), ['count', ...Array(7).fill('line')]);
  assert.equal(texts(opened).length, 1);
  // Closing the row closes the line opened inside it.
  const inner = flip(new Set(heads(out)[0].toggle), heads(opened)[2].toggle);
  assert.equal(texts(look(inner)).length, 2);
  assert.equal(texts(look(flip(inner, heads(look(inner))[0].toggle))).length, 1);
  // Every button has its own key, so the keyboard returns to the right one.
  assert.equal(new Set(heads(opened).map(h => h.key)).size, 8);
  const set = new Set(heads(out)[2].toggle);
  const line = look(set);
  assert.deepEqual(texts(line), [list[8], list.at(-1)].map(row => row.message.text));
  const full = line.find(r => r.message === list[8].message);
  assert.deepEqual([full.t3Step, ...full.t3StepHead.toggle, full.showAssistantMeta], ['note t3-step-opened', ...heads(out)[2].toggle, false]);
  flip(set, heads(line).find(h => h.name?.startsWith('Astra')).toggle);
  assert.deepEqual(texts(look(set)), [list[9], list.at(-1)].map(row => row.message.text));
});

test('an opened update stays open and in place as newer ones arrive', () => {
  const steps = fresh(), list = [user(0), bar, ...['One.', 'Two.', 'Three.', 'Four.'].map((text, i) => msg(text, i + 1))];
  const open = heads(run(steps, list))[1].toggle;
  for (const text of ['Five.', 'Six.', 'Seven.', 'Eight.']) {
    list.push(msg(text, 9));
    assert.deepEqual(texts(run(steps, list, open)), ['Two.', text]);
  }
  // The row counts only what it hides, and takes the keyboard when that line closes.
  const out = run(steps, list, open);
  assert.equal(heads(out)[0].name, '3 earlier updates');
  assert.equal(heads(out)[1].key, heads(out)[0].key);
  assert.equal(out.find(r => r.message && r.t3StepHead).t3Step, 'note t3-step-opened t3-step-old');
  const five = [user(0), bar, ...['A.', 'B.', 'C.', 'D.', 'E.'].map((text, i) => msg(text, i + 1))];
  assert.deepEqual(heads(run(steps, five)).map(h => h.name), ['1 earlier update', 'B.', 'C.', 'D.']);
  assert.ok(!heads(run(steps, [user(0), bar, msg('A.', 1), msg('B.', 2), msg('C.', 3)], ['t3-step-line:' + 'none'])).slice(1).some(h => h.first));
  const ids = run(steps, list, open).map(r => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('nothing meant for the reader is closed, with or without names', () => {
  const keep = ['Go ahead and click **Cancel** on that screen, then I’ll continue.', 'Done and live. Reload T3 to see it.',
    '**Watch for one prompt.** Approve it on the PC. I’m keeping the page open.', 'Should I continue? I’m waiting.', 'Unlock the Mac. I’ll wait here.', 'On the PC, click **Yes**. I’ll wait here.', 'I need you to click Allow on the Mac.', 'Turn on Screen Recording for Blink.', 'Enable Screen Recording for Blink. I’ll keep checking the PC.', 'Close the lid, then I’ll test it.', 'Both permissions are off. I’m checking why.', 'Hit **Yes** on the PC. I’ll wait here.', 'Plug the Mac in, then I’ll run the tests.', 'I need the 6-digit code from your phone. I’ll keep the page open.', 'Let me know which one to keep. I’ll hold the merge until then.', 'I can’t continue until the Mac is unlocked. I’m checking every minute.', 'Run `npm test`. I’ll wait here.', 'Hit Yes on the PC. I’ll wait here.', 'Confirm the pairing code on your phone. I’ll wait here.', 'Sign into Google on the PC. I’ll wait here.', 'Your recording cut off, so I’ll check what I have.', 'A UAC prompt is open on the PC. I’m waiting for it.', 'Blink is waiting for Touch ID on your Mac.', 'I need your OK before I merge. Running tests meanwhile.', 'The installer needs your click on the PC. I’m waiting.', '**Unlock the Mac.**\n\nI’ll wait here.', '**No backup found.**', 'The update is stalled because the password card was never filled in. I’m checking it.', 'See [report](/tmp/report.md).', 'The audit is in [audit.md](file:///a/audit.md) (3 agents still running).', 'Blink 35 is live on both Macs.'];
  const media = [msg('Files', 2, {message:{attachments:[{}]}}), msg('Shot', 2, {message:{mediaSizes:[{}]}}), msg('![a](b)', 2),
    msg('One.\n\nTwo.', 2), msg('- a\n- b', 2), msg('    npm ci\n    npm test', 2), msg('Long '.repeat(70), 2)];
  for (const name of ['', '**One**\n\n']) {
    const list = [user(0), bar, msg(name + 'First.', 1), ...keep.map(text => msg(text, 2, ended)), ...media,
      user(3, 'steer'), msg('Yes, that was my change.', 3), msg('Checking it.', 4), msg(name && '**Two**\n\nNow.' || 'Now.', 5), msg('Last.', 6)];
    const out = texts(run(fresh(), list));
    for (const row of list.filter(r => keep.includes(r.message?.text) || media.includes(r) || /^Yes, that/.test(r.message?.text))) assert.ok(out.includes(row.message.text), row.message.text);
    assert.ok(!out.includes('Checking it.') && !out.some(t => t.endsWith('First.')));
  }
});

test('steers, images and earlier requests keep their place', () => {
  const image = {kind:'viewed-images', id:'img', images:[]};
  const list = [user(0), msg('**Old**\n\nEarlier request.', 0), user(1), bar, msg('**One**\n\nFirst.', 1), image, user(2, 'steer'),
    msg('Kept.', 2.1), msg('Kept too.', 2.15), msg('Hidden.', 2.2, {id:'x'}), msg('Latest.', 3)];
  const out = run(fresh(), list);
  assert.deepEqual(texts(out), ['**Old**\n\nEarlier request.', 'Kept.', 'Kept too.', 'Latest.']);
  assert.deepEqual(heads(out).map(h => [h.kind, h.name, h.to == null ? null : (h.to - h.from) / 60000]), [['step', 'One', null], ['line', 'Hidden.', null]]);
  assert.ok(out.includes(image) && out.filter(r => r.message?.role === 'user').length === 3);
  assert.equal(texts(run(fresh(), list, [], undefined, {revealedMessageId:'x'})).length, 5);
  assert.equal(texts(run(fresh(), list, [], undefined, {t3FindId:'msg:x'})).length, 5);
  // A steer sent by another agent is not the reader's.
  const agent = [user(0), bar, msg('One.', 1), msg('Go', 2, {item:{type:'user_message'}, message:{role:'user', inputIntent:'steer', createdBy:'agent'}}), msg('Two.', 3), msg('Three.', 4)];
  assert.deepEqual(texts(run(fresh(), agent)), ['Three.']);
});

test('an update shrinks only once the next one has finished', () => {
  const list = [user(0), bar, msg('One.', 1), msg('Two.', 2)], next = streaming => msg('Three', 3, {id:'n', message:{streaming}});
  assert.deepEqual(texts(run(fresh(), [...list, next(true)])), ['Two.', 'Three']);
  assert.deepEqual(texts(run(fresh(), [...list, next(false)])), ['Three']);
  // A new step keeps its name while it is still being written.
  const steps = fresh(), out = run(steps, [...sample(), msg('**Three**\n\nNow', 6, {message:{streaming:true}})]);
  assert.equal(steps.text(out.at(-1).message.text, out.at(-1)), '**Three**\n\nNow');
});

test('a finished result at the end of a run is not a progress note', () => {
  const end = text => fresh().mayClose(msg(text, 1, ended));
  assert.deepEqual([end('All tests passed. No blockers remain.'), end('Two reviews remain.')], [false, true]);
});

test('a step can continue across waits for other agents', () => {
  const out = run(fresh(), [user(0), bar, msg('**Review**\n\nSending it out.', 1), msg('One review is in. I’ll wait for the rest.', 2, ended),
    msg('**Fix**\n\nBoth agree.', 4), msg('Tests are still running.', 5, ended)]);
  assert.deepEqual(heads(out).map(h => [h.name, h.open]), [['Review', false], ['Fix', true]]);
  assert.deepEqual(texts(out), ['**Fix**\n\nBoth agree.', 'Tests are still running.']);
  // Some agents start every message with blank lines.
  assert.deepEqual(texts(run(fresh(), [user(0), bar, msg('\n\nWaiting for two reviews.', 1, ended), msg('**Run**\n\nWaiting for tests.', 2, ended), msg('**Next**\n\nA.', 3)])), ['**Next**\n\nA.']);
});

test('repeating a name continues the step and a bare name adds no empty row', () => {
  const out = run(fresh(), [user(0), bar, msg('**One:**', 1), msg('**One**\n\nFirst.', 2), msg('Streaming', 3, {message:{streaming:true}})]);
  assert.equal(heads(out).length, 1);
  assert.deepEqual(texts(out), ['**One**\n\nFirst.', 'Streaming']);
});

test('only updates that arrived while away are new, and only until the next absence', () => {
  const steps = fresh(), list = sample(), at = minute => T0 + minute * 60000;
  const count = (rows, now) => heads(run(steps, rows, [], now)).map(h => h.fresh);
  assert.deepEqual(count(list.slice(0, 3), at(1) + 1000), [0]);
  steps.views.get('t').seen = at(1.5);
  // One mark, where unread updates begin. Opening that step moves it inside.
  const marks = set => run(steps, list, set, at(6)).filter(r => r.message && r.t3Step).map(r => r.t3Step);
  assert.deepEqual([count(list, at(6)), marks()], [[1, 0], ['read', 'read']]);
  const inside = heads(run(steps, list, [], at(6)))[0].toggle;
  assert.deepEqual([heads(run(steps, list, inside, at(6))).map(h => h.fresh), marks(inside)], [[0, 0], ['read', 'new', 'read']]);
  // Closing it again leaves the mark on what is still unread.
  assert.deepEqual([count(list, at(6)), marks()], [[0, 0], ['new', 'read']]);
  steps.views.get('t').seen = at(7);
  const more = [...list, msg('Watched.', 7)];
  assert.deepEqual(count(more, at(7) + 1000), [0, 0]);
  steps.views.get('t').seen = at(8);
  assert.deepEqual(count(more, at(9)), [0, 0]);
});

test('without names a single dot marks where unread updates begin', () => {
  const steps = fresh(), list = [user(0), bar, ...['One.', 'Two.', 'Three.', 'Four.'].map((text, i) => msg(text, i + 1))], now = T0 + 5 * 60000;
  const look = seen => { steps.views.clear(); run(steps, list, [], 0); steps.views.get('t').seen = T0 + seen * 60000;
    const out = run(steps, list, [], now); return [heads(out).map(h => h.fresh), out.at(-1).t3Step]; };
  assert.deepEqual(look(1.5), [[0, 1, 0], undefined]);
  assert.deepEqual(look(3.5), [[0, 0, 0], 'unread']);
  // Opening updates one by one never moves the dot back.
  look(1.5);
  const dots = (...open) => { const out = run(steps, list, open.map(i => 't3-step-line:' + list[i].id), now); return [heads(out).filter(h => h.fresh).map(h => h.name).join(), out.at(-1).t3Step]; };
  assert.deepEqual([dots(3), dots(4), dots()], [['Three.', undefined], ['', 'unread'], ['', 'unread']]);
  // The row counts only the unread updates it hides.
  const more = [...list, msg('Five.', 4.2), msg('Six.', 4.4)];
  steps.views.clear(); run(steps, more, [], 0); steps.views.get('t').seen = T0 + 30000;
  assert.deepEqual(heads(run(steps, more, ['t3-step-line:' + list[2].id], now)).slice(0, 1).map(h => [h.name, h.fresh]), [['1 earlier update', 1]]);
});

test('a single update that arrived while away is marked too', () => {
  const steps = fresh(), list = [user(0), bar, msg('One.', 2)];
  run(steps, list, [], T0); steps.views.get('t').seen = T0 + 60000;
  assert.equal(run(steps, list, [], T0 + 5 * 60000).at(-1).t3Step, 'unread');
  // Coming back to the window redraws once, even with nothing new.
  const view = steps.views.get('t'), input = {timelineEntries:list};
  view.seen = Date.now();
  assert.equal(steps.back(input), false);
  view.from = view.seen - 9000;
  assert.equal(steps.back(input), true);
});

test('a message from the reader does not split earlier updates', () => {
  const list = [user(0), bar, ...['A.', 'B.', 'C.', 'D.'].map((text, i) => msg(text, i + 1)), user(5, 'steer'), msg('Yes.', 6), msg('It does.', 6),
    ...['E.', 'F.', 'G.', 'H.', 'I.'].map((text, i) => msg(text, i + 7))];
  const out = run(fresh(), list);
  assert.deepEqual(heads(out).map(h => h.name), ['5 earlier updates', 'F.', 'G.', 'H.']);
  assert.deepEqual(texts(out), ['Yes.', 'It does.', 'I.']);
  assert.deepEqual(heads(run(fresh(), list, heads(out)[0].toggle)).map(h => h.name), ['5 earlier updates', 'A.', 'B.', 'C.', 'D.', 'E.', 'F.', 'G.', 'H.']);
});

test('things between updates keep their place and older lines never pile up', () => {
  const card = {kind:'event', id:'card'}, agent = msg('Go', 3, {item:{type:'user_message'}, message:{role:'user', inputIntent:'steer', createdBy:'agent'}});
  for (const between of [card, agent]) {
    const out = run(fresh(), [user(0), bar, msg('A.', 1), msg('B.', 2), between, msg('C.', 4), msg('D.', 5), msg('E.', 6)]);
    assert.deepEqual(out.slice(2).map(r => r.t3StepHead?.name ?? r.message?.text ?? r.id), ['1 earlier update', 'B.', between === card ? 'card' : 'Go', 'C.', 'D.', 'E.']);
  }
  // Notices from finished commands do not split the list.
  const waits = Array.from({length:8}, (_, i) => [msg('Waiting for test ' + i + '.', i, ended), {kind:'work', id:'n' + i, groupedEntries:[{itemType:'notification'}]}]).flat();
  assert.deepEqual(heads(run(fresh(), [user(0), bar, ...waits])).map(h => h.name), ['4 earlier updates', 'Waiting for test 4.', 'Waiting for test 5.', 'Waiting for test 6.']);
  // Automatic compaction is not a new request.
  const compact = msg('/compact', 3, {item:{type:'user_message'}, message:{role:'user', inputIntent:'turn', idleCompaction:true}});
  assert.deepEqual(texts(run(fresh(), [user(0), bar, msg('A.', 1), msg('B.', 2), compact, msg('C.', 4), msg('D.', 5)])), ['D.']);
  // One older line on its own is not worth a row.
  assert.deepEqual(heads(run(fresh(), [user(0), bar, msg('A.', 1), msg('**One**\n\nB.', 2), user(3, 'steer'), msg('Yes.', 4), msg('Sure.', 5), msg('C.', 6), msg('D.', 7)])).map(h => h.name), ['A.', 'One', 'C.']);
  const steps = run(fresh(), [user(0), bar, msg('A.', 1), msg('B.', 2), msg('**One**\n\nC.', 3), msg('D.', 4)]);
  assert.deepEqual(heads(steps).map(h => h.name), ['2 earlier updates', 'One']);
  // Only the part under the live bar is grouped.
  assert.deepEqual(texts(run(fresh(), [user(0), msg('A.', 1), msg('B.', 2), bar, msg('C.', 3), msg('D.', 4)])), ['A.', 'B.', 'D.']);
});

test('a reply to the reader is found past notes, blanks and markers', () => {
  const after = (...rows) => texts(run(fresh(), [user(0), bar, msg('**One**\n\nA.', 1), user(2, 'steer'), ...rows, msg('Next.', 8), msg('Last.', 9)]));
  assert.ok(after(msg('I’ll check that now.', 3), msg('Yes it does, since Tuesday.', 4)).includes('Yes it does, since Tuesday.'));
  assert.ok(after(msg('\n\nI’ll check that now.', 3), msg('It does, since 34. I’m running the last tests.', 4)).includes('It does, since 34. I’m running the last tests.'));
  assert.ok(after(msg('I’ll check.', 3), msg('It is working on Windows.', 4)).includes('It is working on Windows.'));
  assert.ok(after(msg('I’ll check now.', 3), msg('Windows is working again.', 4)).includes('Windows is working again.'));
  // The first one may have been on its way already.
  assert.ok(after(msg('Tests pass on the Mac.', 3), msg('I’ll check Windows.', 4), msg('It does, since 34.', 5)).includes('It does, since 34.'));
  assert.ok(after(msg('Tests pass on the Mac.', 3), msg('It does, since 34.', 4)).includes('It does, since 34.'));
  assert.ok(after(msg('Tests pass on the Mac.', 3), msg('**Windows**\n\nIt does, since 34.', 4), msg('**Release**\n\nC.', 5)).includes('**Windows**\n\nIt does, since 34.'));
  assert.ok(after(msg('I’ll check.', 3), msg('Still looking.', 4), msg('It does.', 5)).includes('It does.'));
  assert.ok(after(msg('I’ll check.', 3), msg('I’m seeing version 34, so yes.', 4)).includes('I’m seeing version 34, so yes.'));
  // A note about the work on the way does not use up the answer's place.
  assert.ok(after(msg('Good question. I’ll check that now.', 3), msg('The PC is online, so I’m testing there.', 4), msg('It does, since 34.', 5)).includes('It does, since 34.'));
  // A named answer stays too, and a named reply still starts its step.
  assert.ok(after(msg('I’ll check that now.', 3), msg('**Windows**\n\nIt does, since 34.', 4), msg('**Release**\n\nB.', 5)).includes('**Windows**\n\nIt does, since 34.'));
  const named = run(fresh(), [user(0), bar, msg('**Updater**\n\nA.', 1), user(2, 'steer'), msg('**Badge**\n\nI’ll line it up now.', 3), msg('Checking it.', 4), msg('Still checking.', 5), msg('**Release**\n\nD.', 6), msg('E.', 7)]);
  assert.deepEqual(heads(named).map(h => [h.name, h.open, h.to && (h.to - h.from) / 60000]), [['Updater', false, null], ['Badge', false, 3], ['Release', true, null]]);
  assert.deepEqual(texts(named), ['**Badge**\n\nI’ll line it up now.', '**Release**\n\nD.', 'E.']);
  assert.deepEqual(heads(run(fresh(), [user(0), bar, msg('**One**\n\nA.', 1), user(2, 'steer'), msg('**One**\n\nB.', 3), msg('C.', 4)])).map(h => h.name), ['One']);
  assert.ok(after(msg('', 3), msg('::browser-complete{}', 3), msg('It worked.', 4)).includes('It worked.'));
  assert.ok(after(msg('**Yes, switched.**', 3)).includes('**Yes, switched.**'));
  // Once the agent has moved on, later updates fold again.
  assert.ok(!after(msg('**Badge**\n\nI’ll line it up.', 3), msg('**Release**\n\nAll tests passed.', 4), msg('Uploading now.', 5), msg('**Verify**\n\nB.', 6)).includes('**Release**\n\nAll tests passed.'));
  assert.ok(!after(msg('I’ll check.', 3), ...[4, 5, 6].map(i => msg('Part ' + i + ' passed, running the next.', i))).includes('Part 6 passed, running the next.'));
  // However long it takes to find out.
  assert.ok(after(msg('I’ll check that now.', 3), ...[4, 5, 6].map(i => msg('Checking part ' + i + '.', i)), msg('It works there too.', 7)).includes('It works there too.'));
  // Footers wait until the work is done, so the gaps stay even.
  const kept = run(fresh(), [user(0), bar, msg('A.', 1), msg('Blink 35 is live.', 2, {...ended, assistantMetaBelow:true, id:'live'}), {kind:'assistant-meta', id:'lm', message:{id:'msg:live'}}, msg('B.', 3), msg('C.', 4, ended)]);
  assert.deepEqual(kept.filter(r => r.message?.role === 'assistant' || r.id === 'lm').map(r => [r.message.text, r.showAssistantMeta, !!r.assistantMetaBelow]), [['Blink 35 is live.', false, false], ['C.', true, false]]);
  // A browser notice before the reply does not join the step above the reader's message.
  const notice = run(fresh(), [user(0), bar, msg('**One**\n\nA.', 1), user(2, 'steer'), msg('::browser-complete{title="Checked it"}', 3), msg('Yes.', 4), msg('Finishing.', 5)]);
  assert.deepEqual(heads(notice).map(h => [h.kind, h.name]), [['step', 'One'], ['line', 'Checked it']]);
  // The step stays open until that reply is here.
  assert.deepEqual(texts(run(fresh(), [user(0), bar, msg('**One**\n\nA.', 1), msg('B.', 2), user(3, 'steer')])), ['**One**\n\nA.', 'B.']);
});

test('bold questions, pictures and odd rows never vanish', () => {
  const ask = msg('**Should I deploy?**', 2), shot = msg('', 3, {message:{attachments:[{}]}}), size = msg('Shot.', 3, {message:{mediaSizes:{a:{width:1}}}});
  for (const name of ['', '**One**\n\n']) {
    const out = run(fresh(), [user(0), bar, msg(name + 'A.', 1), ask, shot, size, msg('B.', 4), msg('C.', 5)]);
    for (const row of [ask, shot, size]) assert.ok(out.some(r => r.message === row.message));
  }
  assert.doesNotThrow(() => run(fresh(), [user(0), bar, msg(null, 1), {...msg('A.', 2), projectedItem:{}}, msg(undefined, 3, {message:{streaming:true}}), msg('B.', 4)]));
  const odd = [null];
  assert.equal(fresh().back({timelineEntries:odd}), false);
  assert.equal(require('node:vm').runInNewContext(source + '\nt3UpdateSteps', {}).rows(odd, {isWorking:true}), odd);
  // A named picture stays, whatever follows it.
  const pic = msg('**Screenshot**', 1, {message:{attachments:[{}]}});
  for (const after of [[msg('Checking now.', 2)], [msg('Checking now.', 2), msg('**Next**\n\nA.', 3), msg('B.', 4)]])
  {
    const steps = fresh(), row = run(steps, [user(0), bar, pic, ...after]).find(r => r.message === pic.message);
    assert.equal(steps.text(row.message.text, row), '**Screenshot**');
  }
  // A name whose only message must stay open has nothing to toggle, but still gets its check and time.
  const long = msg('**Plan**\n\nOne.\n\nTwo.', 1), rows = run(fresh(), [user(0), bar, long, msg('**Build**\n\nA.', 2), msg('B.', 3)]);
  assert.deepEqual(heads(rows).map(h => [h.name, h.toggle.length, h.to && (h.to - h.from) / 60000]), [['Plan', 0, 1], ['Build', 1, null]]);
  assert.ok(texts(rows).includes(long.message.text));
  // A bold answer between steps is never mistaken for a name.
  const none = msg('**No backup found.**', 2), logs = [user(0), bar, msg('**Check backups**\n\n- Local\n- Cloud', 1), none, msg('**Check logs**\n\nReading logs.', 3), msg('B.', 4)];
  assert.ok(texts(run(fresh(), logs, heads(run(fresh(), logs))[0].toggle)).includes(none.message.text));
  // Later updates go under that name, not the one before it.
  for (const end of [{}, ended]) {
    const rich = run(fresh(), [user(0), bar, msg('**Check**\n\nA.', 1), msg('**Deploy**\n\n- one\n- two', 2, end), msg('Uploading now.', 3), msg('**Verify**\n\nB.', 4)]);
    assert.deepEqual(heads(rich).map(h => [h.name, h.open]), [['Check', false], ['Deploy', false], ['Verify', true]]);
    assert.deepEqual(texts(rich), ['**Deploy**\n\n- one\n- two', '**Verify**\n\nB.']);
  }
  // Hiding the newest reply hides its footer too.
  const meta = {kind:'assistant-meta', id:'meta', message:{id:'msg:end'}};
  const list = [...sample(), msg('Tests are still running.', 6, {...ended, id:'end', assistantMetaBelow:true}), meta];
  assert.ok(!run(fresh(), list, heads(run(fresh(), list))[1].toggle).includes(meta));
});

test('the name is removed and the first sentence stands out without breaking Markdown', () => {
  const {text} = fresh(), step = (raw, streaming) => text(raw, {t3Step:'read', t3Named:true, message:{streaming}});
  assert.equal(step('**One**\n\nAll 480 passed. Now releasing.'), '**All 480 passed.** Now releasing.');
  assert.equal(step('Uses e.g. Node 24 in `a.js. B`. Then more.'), '**Uses e.g. Node 24 in `a.js. B`.** Then more.');
  assert.equal(step('One sentence only'), '**One sentence only**');
  for (const raw of ['See [this](x). Next.', '- item one\n- item two', '**Bold** start. Next.', 'Line one\nline two. Next.', '```\ncode\n```'])
    assert.equal(step(raw), raw);
  assert.equal(step('**Relea', true), '');
  assert.equal(text('**Should I deploy?**', {t3Step:'read', t3StepName:'One', message:{streaming:true}}), '**Should I deploy?**');
  assert.equal(step('**Release**\n\nStart', true), 'Start');
  assert.equal(step('**Bold** then text', true), '**Bold** then text');
  assert.equal(text('**One**\n\nMore', {t3Step:'read', t3StepName:'One', message:{streaming:true}}), 'More');
  assert.equal(text('**One**\n\nHi.', {message:{}}), '**One**\n\nHi.');
  assert.equal(step('**One**\n\nOutput:\n```\nA. B.\n```'), '\nOutput:\n```\nA. B.\n```');
  for (const [raw, plain] of [['See [the log](x) in `a.js`,\n**now**.', 'See the log in a.js, now.'], ['[\\[PR #4\\] A \\& B](t3-thread://v2/a/b) is in', '[PR #4] A & B is in'],
    ['::browser-complete{title="Checked it"}', 'Checked it'], ['::browser-complete{}', ''], ['`__init__.py` and [Foo](https://x/Foo_(bar)).', '__init__.py and Foo.']]) assert.equal(fresh().excerpt(raw), plain);
});

test('visible updates clear on a quiet thread after continuous focused viewing', () => {
  let now = T0 + 120000, tick, stop, redraws = 0, focused = true, visible = false;
  const list = [user(0), bar, msg('**Checks**\n\nChecking input.', 1)];
  const context = {Date:class extends Date { static now() { return now; } },
    setInterval(fn) { tick = fn; }, clearInterval() { tick = null; }};
  const steps = require('node:vm').runInNewContext(source + '\nt3UpdateSteps', context);
  const el = {dataset:{timelineRowId:list[2].id}, getBoundingClientRect:() => ({left:0, top:0, width:100, height:40}),
    contains:node => node === el};
  context.document = context.window = {hasFocus:() => focused, querySelectorAll:() => [el],
    elementFromPoint:() => visible ? el : null, addEventListener() {}, removeEventListener() {}};
  const paint = () => run(steps, list, [], now).at(-1).t3Step;
  run(steps, list, [], T0);
  assert.equal(paint(), 'new');
  steps.useView({useReducer:() => [0, () => redraws++], useEffect:fn => { stop = fn(); }, useMemo:fn => fn()},
    {timelineEntries:list});
  const second = () => { now += 1000; tick(); };
  second(); second(); visible = true; second(); second();
  focused = false; second(); focused = true; second(); second();
  assert.equal(redraws, 0);
  assert.equal(paint(), 'new');
  second();
  assert.equal(redraws, 1);
  assert.equal(paint(), 'read');
  stop();
  assert.equal(tick, null);
});
