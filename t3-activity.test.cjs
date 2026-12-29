// Run with node --test t3-activity.test.cjs. No app or saved chats required.
const test = require('node:test');
const assert = require('node:assert/strict');
const source = require('node:fs').readFileSync(__dirname + '/t3-activity.js', 'utf8');
const [activity, folds] = require('node:vm').runInNewContext(source + '\n[t3ActivityRows,t3ActivityFolds]', {URLSearchParams});

test('temporary previews include no-project scratch images but exclude ordinary files and attachments', () => {
  const temporary = require('node:vm').runInNewContext(source + '\nt3TemporaryImagePath', {URLSearchParams});
  for (const path of ['/Users/test/.t3/scratch/chat/overview.jpg', '/home/test/.t3/scratch/chat/eye01.png',
    'C:\\Users\\test\\.t3\\scratch\\chat\\frame.png', '/tmp/frame.png', '/private/var/folders/aa/bb/T/frame.png'])
    assert.equal(temporary(path), true, path);
  for (const path of ['/Users/test/.t3/userdata/attachments/frame.png', '/Users/test/.t3/scratchpad/frame.png',
    '/Users/test/project/scratch/frame.png', 'https://example.org/.t3/scratch/chat/frame.png'])
    assert.equal(temporary(path), false, path);
});

function project(items, active, historyGaps, native) {
  const rows = [], timelineEntries = [];
  for (const [i, [runId, type, props = {}, attempt = 1]] of items.entries()) {
    const item = {runId, type, ordinal:i + 1, status:'completed', ...props};
    const row = {id:String(i), projectedItem:{item}, attempt:{id:runId + attempt,
      reason:props.reason, status:props.attemptStatus, attemptOrdinal:attempt}};
    if (type.endsWith('_message')) {
      const message = {role:type.split('_')[0], runId, text:item.text, inputIntent:item.inputIntent, createdBy:item.createdBy,
        streaming:item.streaming, attachments:item.attachments};
      rows.push({...row, message, kind:'message', showAssistantMeta:runId !== active && !items.slice(i + 1)
        .some(([r,t,p]) => r === runId && t === 'assistant_message' && p?.delivery !== 'async')});
      timelineEntries.push(rows.at(-1));
    } else if (['subagent','handoff','run_interrupt_result'].includes(type)) {
      timelineEntries.push({...row, kind:'event'});
      if (type !== 'subagent') rows.push(timelineEntries.at(-1));
    } else {
      const entry = {...row, runId, itemType:type};
      timelineEntries.push({...row, kind:'work', entry});
      // The dock consumes these before the activity bar is built.
      if (item.source?.kind !== 'delegated_task') rows.push({id:row.id, kind:'work', groupedEntries:[entry]});
    }
  }
  const input = {timelineEntries, historyGaps, isWorking:!!active, latestRun:{runId:active ?? items.at(-1)?.[0], status:active ? 'running' : 'completed'}};
  let decisions;
  if (native) {
    Object.assign(input, {foldBackgroundUpdates:true}, native.settings);
    const hiddenEntryIds = new Set(native.hidden);
    const groups = new Map([['a',{runId:'a',hiddenEntryIds}]]);
    decisions = folds(groups, new Map(timelineEntries.map(row => [row.id,row])), null, input);
    assert.equal(groups.size,0);
    decisions.classify = native.classify;
  }
  const result = activity(rows, input, active, decisions, msg => ({attribution:msg.createdBy}));
  return {result,bars:result.filter(r => r.t3Activity), visible:result.filter(r => !r.t3Activity)};
}

const start = [['a','user_message'], ['a','reasoning'], ['a','subagent',{subagentId:'review'}]];
const review = ['b','notification',{source:{kind:'delegated_task', taskIds:['review']}, outcome:'completed'}];
const wait = ['b','assistant_message',{text:'Astra finished Round 2; waiting on Neon.'}];
const background = ['c','notification',{source:{kind:'background_task'}, outcome:'updated', summary:'Background activity updated'}];
const chain = [...start, review, ['b','reasoning'], wait, background, ['c','command_execution']];

const final = (run, props = {}) => [run,'assistant_message',{phase:'final_answer', text:'Reply ' + run, ...props}];
const report = run => final(run, {text:'Results from the comparison. '.repeat(24)});
const updates = ({bars}) => Array.from(bars.flatMap(b => b.groupedEntries.filter(e => e.updateRow).map(e => e.id)));

test('a native hint cannot replace a direct answer with an unrelated reply', () => {
  const items = [...start,final('a'),review,final('b'),
    ['c','notification',{source:{kind:'pull_request'}}],report('c')];
  const result = project(items,null,null,{hidden:['1','5']});
  assert.deepEqual(Array.from(result.visible,r=>r.id), ['0','5','6','7']);
  assert.deepEqual(updates(result), ['3']);
});

test('the live segment keeps ALL updates including native candidates until work settles', () => {
  const items = [...start, ['a','assistant_message',{phase:'commentary',text:'First'}],
    ['a','command_execution'], ['a','assistant_message',{phase:'commentary',text:'Second'}], final('a')];
  for (const settings of [{isWorking:true},{t3Pending:{agents:true}},{t3Pending:{tasks:[{runId:'a'}]}},
      {pendingApprovalRequestIds:new Set(['id'])},{latestRun:{status:'waiting',runId:'a'}}]) {
    const live = project(items,null,null,{hidden:['3','5'],settings});
    assert.deepEqual(updates(live),[]);
    assert.deepEqual(Array.from(live.visible,r=>r.id),['0','3','5','6']);
  }
  for (const native of [undefined,{hidden:[]},{hidden:['3','5']}]) {
    const settled = project(items,null,null,native);
    assert.deepEqual(updates(settled),['3','5']);
    assert.deepEqual(Array.from(settled.visible,r=>r.id),['0','6']);
    assert.deepEqual(updates(project([...items,['b','user_message'],['b','reasoning']],'b',null,native)),['3','5']);
  }
  for (const settings of [{t3FindId:'3'},{revealedMessageId:'3'}])
    assert.deepEqual(updates(project(items,null,null,{hidden:['3','5'],settings})),['5']);
});

test('activity disclosures never swallow pending questions, attachments or streaming replies', () => {
  for (const props of [{text:'Continue?'}, {attachments:[{}]}, {streaming:true}, {delivery:'async'}]) {
    const items = [...start,final('a'),review,final('b',props),background,final('c')];
    assert.ok(project(items,null,null,{hidden:['5']}).visible.some(r=>r.id==='5'));
  }
});

test('unlabelled answers across two reviewer rounds and a background run collapse by request', () => {
  const first = ['a','assistant_message',{text:'Started the first round.'}];
  const second = ['b','assistant_message',{text:'Starting another round with new evidence.'}];
  const testing = ['d','assistant_message',{text:'\n\nTesting the build.'}];
  const items = [...start, first, review, ['b','subagent',{subagentId:'second'}], second,
    ['d','notification',{source:{kind:'delegated_task',taskIds:['second']},outcome:'completed'}],
    ['d','command_execution'], ['d','assistant_message',{text:'Checking the tests.'}], testing, background, ['c','command_execution']];
  for (const extra of [[], [['c','assistant_message',{text:'Partial',streaming:true}]]]) {
    assert.ok(project([...items,...extra],'c').visible.some(r => r.id === '10'));
  }
  for (const native of [undefined,{hidden:['6','9']}]) {
    const done = project([...items,report('c')],null,null,native);
    assert.deepEqual(Array.from(done.visible,r => r.id),['0','13']);
    assert.equal(done.bars.length,1);
    assert.deepEqual(updates(done),['3','6','9','10']);
    assert.equal(done.bars[0].groupedEntries.filter(e=>e.t3Background).length,1);
  }
});

test('one user request with three reviewer completions folds five updates and keeps the latest answer', () => {
  const items = [['a','user_message'], ['a','assistant_message',{phase:'commentary',text:'Starting'}],
    ['a','reasoning'], ...['b','c','d'].map(subagentId => ['a','subagent',{subagentId}]), final('a')];
  for (const run of ['b','c','d']) {
    items.push([run,'notification',{source:{kind:'delegated_task',taskIds:[run]}, outcome:'completed'}]);
    if (run === 'd') items.push([run,'assistant_message',{phase:'commentary',text:'Checking'}]);
    items.push(run === 'd' ? report(run) : final(run));
    if (run !== 'd') assert.deepEqual(updates(project(items,run)),[]);
  }
  for (const native of [undefined,{hidden:['1','8','10','12']}]) {
    const result = project(items,null,null,native);
    assert.equal(result.bars.length,1);
    assert.deepEqual(Array.from(result.visible,r=>r.id),['0','13']);
    assert.deepEqual(updates(result),['1','6','8','10','12']);
  }
});

test('only a completed answer from the same delegated request can replace a final', () => {
  const before = [...start, final('a')];
  for (const next of [final('b',{streaming:true}), final('b',{delivery:'async'}), final('b',{status:'pending'}),
    final('b',{text:' '}), ['b','assistant_message',{phase:'commentary',text:'Checking'}]]) {
    assert.ok(project([...before,review,next],'b').visible.some(r => r.id === '3'));
  }
  for (const props of [{attachments:[{}]}, {delivery:'async'}]) {
    assert.ok(project([...start,final('a',props),review,final('b')]).visible.some(r => r.id === '3'));
  }
  const later = [...before, ['x','user_message',{text:'Keep going.'}], final('x'), review, final('b')];
  assert.deepEqual(Array.from(project(later).visible, r => r.id), ['0','3','4','5','7']);
  assert.ok(project([...before,review,final('b')],null,[{ordinal:5}]).visible.some(r => r.id === '3'));
  assert.ok(project([...before,background,final('c')]).visible.some(r => r.id === '3'));
});

test('an anonymous background notice cannot take over a standalone answer', () => {
  const answer = ['x','assistant_message',{text:'Here is the explanation.'}];
  for (const prefix of [[], [['x','user_message'],['x','reasoning']], [...start, ['x','user_message']],
    [...start,['x','user_message'],['x','command_execution']]]) {
    const {visible} = project([...prefix,answer,background,final('c')]);
    assert.ok(visible.some(row => row.message?.text === answer[2].text));
  }
});

test('a gap, abandoned attempt or question keeps the previous reply visible', () => {
  const keeps = (a,b,gaps) => project([...start,a,review,b],null,gaps).visible.some(r => r.id === '3');
  assert.ok(keeps(final('a'),final('b'),[{ordinal:6}]));
  assert.ok(keeps(final('a'),final('b',{attemptStatus:'superseded'})));
  assert.ok(keeps(final('a'),[...final('b'),2]));
  for (const text of ['**Should I deploy?**','Continue? (One job remains.)','Please confirm before I proceed.']) {
    assert.ok(keeps(final('a',{text}),final('b')));
  }
});

test('later reviews collapse together without crossing a prompt, interruption or handoff', () => {
  const wake = ['c','notification',{source:{kind:'delegated_task',taskIds:['second']}}];
  for (const boundary of [['x','user_message'],['a','run_interrupt_result'],['a','handoff']]) {
    const {bars,visible} = project([...start,final('a'),boundary,review,['b','reasoning'],
      ['b','subagent',{subagentId:'second'}],final('b'),wake,['c','reasoning'],report('c')]);
    assert.equal(bars.length,2);
    assert.deepEqual(Array.from(visible,r=>r.id),['0','3','4','11']);
    assert.deepEqual(Array.from(bars[1].groupedEntries,e=>e.id),['6','8','10']);
  }
  const shared = project([...start,['x','user_message',{text:'Keep going.'}],final('x'),
    review,['b','subagent',{subagentId:'second'}],final('b'),wake,report('c')]);
  assert.deepEqual(Array.from(shared.visible,r=>r.id),['0','3','4','9']);
});

test('a single prompt keeps one bar through reviewer and background wakeups', () => {
  for (let n = 4; n <= chain.length; n++) {
    const {bars} = project(chain.slice(0,n), chain[n-1][0]);
    assert.equal(bars.length, 1);
    assert.equal(bars[0].t3Live, true);
  }
  const {bars,visible} = project([...chain, ['c','assistant_message',{text:'Done', phase:'final_answer'}]]);
  assert.equal(bars.length, 1);
  assert.ok(!bars[0].t3Live);
  assert.deepEqual(Array.from(bars[0].groupedEntries, e => e.id), ['1','4','5','6','7']);
  assert.deepEqual(Array.from(visible, r => r.id), ['0','8']);
  assert.equal(project(chain.slice(3)).bars.length,1);
  assert.equal(project([['a','handoff'], ...chain]).bars.length,1);
});

test('keep real replies, requests for input and distinct work separate', () => {
  for (const props of [{phase:'final_answer'}, {delivery:'async'}, {text:'Waiting for your approval.'}]) {
    const copy = chain.slice();
    copy[5] = [...wait.slice(0,2), {...wait[2], ...props}];
    assert.ok(project([...copy,['c','assistant_message',{text:'Next'}]]).visible.some(r => r.id === '5'));
  }
  const late = [...start, ['x','user_message'], ['x','reasoning'], review, ['b','reasoning']];
  assert.equal(project(late).bars.length,2);
  assert.equal(project(chain, null, [{ordinal:4}]).bars.length,2);
  assert.equal(project([...chain, ['c','reasoning',{},2]]).bars.length,2);
  assert.equal(project([...chain, ['d','reasoning']]).bars.length,2);
});

test('late reviewers from an older prompt cannot split or take over a newer bar', () => {
  const resume = ['y','notification',{source:{kind:'delegated_task', taskIds:['recent']}, outcome:'completed'}];
  const items = [...start, ['x','user_message'], ['x','subagent',{subagentId:'recent'}],
    ['x','reasoning'], review, ['b','reasoning'], resume];
  for (const input of [items, [...items,['y','command_execution']]]) {
    const {bars} = project(input,'y');
    assert.equal(bars.length,2);
    assert.deepEqual(Array.from(bars, r => !!r.t3Live),[false,true]);
    assert.deepEqual(Array.from(bars[1].groupedEntries,e => e.runId),input===items?['x','b']:['x','b','y']);
  }
  assert.equal(project([review, ['b','reasoning'], resume, ['y','reasoning']]).bars.length,1);
});

test('automatic work following a handoff joins the new attempt only', () => {
  const next = ['c','notification',review[2]];
  const {bars} = project([...start, ['b','handoff'], review, ['b','reasoning'], next, ['c','reasoning']]);
  assert.equal(bars.length,2);
  assert.deepEqual(Array.from(bars[1].groupedEntries,e => e.runId),['b','c']);
  const retry = project([...start,['a','handoff'],['a','reasoning',{},2],background,['c','reasoning']]);
  assert.equal(retry.bars.length,2);
  assert.deepEqual(Array.from(retry.bars[1].groupedEntries,e => e.runId),['a','c','c']);
});

test('a user stop followed by a confirmed resume makes one divider before the new activity', () => {
  const stop = ['a','run_interrupt_result',{status:'interrupted',message:'Stopped by user'}];
  const resume = ['b','notification',{source:{kind:'system'},outcome:'updated',summary:'Resumed thread'}];
  const reply = ['a','assistant_message',{text:'Checking',phase:'commentary'}];
  const {result,visible,bars} = project([['a','user_message'],reply,stop,resume,
    ['b','command_execution'],['b','command_execution']], 'b');
  assert.equal(visible.length,3);
  assert.equal(visible[1].showAssistantMeta,true);
  assert.ok(visible[2].t3Recovery.userResume);
  assert.deepEqual(Array.from(visible[2].t3Recovery.originals, row => row.id),['2','3']);
  assert.equal(result.at(-1),bars[0]);
  assert.equal(bars[0].groupedEntries.length,2);
  for (const items of [[stop], [resume], [stop,['b','user_message'],resume],
    [['a',stop[1],{...stop[2],message:'Stopped by the provider'}],resume],
    [stop,['b','notification',{...resume[2],source:{kind:'background_task'}}]]]) {
    assert.equal(project(items).visible.length,items.length);
  }
  assert.equal(project([stop,resume],null,[{ordinal:2}]).visible.length,2);
});

test('resumes, confirmed model transfers and steering restarts keep the original activity', () => {
  const resume = ['b','notification',{source:{kind:'system'}, outcome:'updated', summary:'Resumed thread'}];
  const handoff = ['b','handoff',{fromModelSelections:['old'], toModel:'new'}];
  for (const trigger of [[resume], [handoff], [handoff, resume], [handoff, review]]) {
    const {bars} = project([...start, ...trigger, ['b','reasoning']], 'b');
    assert.equal(bars.length,1);
    assert.ok(bars[0].t3Live);
  }
  const transfer = [...start, final('a',{phase:'commentary'}), handoff, ['b','command_execution'], final('b')];
  assert.deepEqual(updates(project(transfer)), ['3']);
  assert.equal(project(transfer).bars.length, 1);
  assert.equal(project([...start,handoff,['x','reasoning']]).bars.length, 2);
  assert.equal(project([...start, ['a','reasoning',{reason:'steering_restart'},2]]).bars.length,1);
  assert.equal(project([...start, resume, ['b','reasoning']], null, [{ordinal:4}]).bars.length,2);
});

test('automatic results share the current bar regardless of prompt wording', () => {
  const late = (props, previous = []) => project([...start, ...previous, ['x','user_message',props],
    ['x','reasoning'], review, ['b','reasoning']]);
  const report = {createdBy:'agent',inputIntent:'queued_turn'};
  for (const props of [report, {text:'Keep going.'}, {text:'Use more subagents.'},
    {text:'[Assistant quote](t3-citation://v1/ref?text=Other&comment=approved+it)'}]) {
    const {bars,visible} = late(props);
    assert.equal(bars.length,2);
    assert.deepEqual(Array.from(bars[1].groupedEntries,e => e.runId),['x','b']);
    assert.equal(visible.filter(r=>r.message?.role==='user').length,2);
  }
  assert.equal(late(report, [['y','user_message']]).bars.length,2);
  for (const text of ['Are you waiting?', 'Use agents to build an app.',
    '[Assistant quote](t3-citation://v1/ref?text=Keep+going&comment=Show+the+demo)']) {
    assert.equal(late({text}).bars.length,2);
  }
});

test('the bar occupies the native Working slot before and after the first action', () => {
  const timer = {kind:'working',id:'working-indicator-row',createdAt:'2026-01-01T00:00:00Z',agents:{groupId:'agents'}};
  const progress = {kind:'message', message:{role:'assistant',runId:'a',streaming:true}};
  const entry = {id:'1',runId:'a',projectedItem:{item:{type:'command_execution',runId:'a',status:'completed'}}};
  const work = {kind:'work',groupedEntries:[entry]};
  const input = {timelineEntries:[],isWorking:true,latestRun:{runId:'a',status:'running'}};
  for (const rows of [[timer,progress],[timer,progress,work],[work,progress,timer]]) {
    const result = activity(rows,input,'a');
    assert.equal(result.length,2);
    assert.equal(result[0].t3Working,timer);
    assert.ok(result[0].t3Live);
    assert.equal(result[0].groupedEntries.length,rows.includes(work) ? 1 : 0);
    assert.equal(result[1],progress);
  }
  const pending = activity([timer,work],{...input,pendingApprovalRequestIds:new Set(['req'])},'a');
  assert.equal(pending.length,1);
  assert.ok(!pending[0].t3Live);
  assert.equal(activity([{...timer,compacting:true},work],input,'a')[0].kind,'working');
});

test('a page with missing attempt metadata does not split one running bar', () => {
  const rows = [], timelineEntries = [];
  for (let i=0; i<96; i++) {
    const type = i<3 || i>=8 && i<24 ? 'reasoning' : 'command_execution';
    const item = {type, runId:'a', ordinal:i+1, status:'completed'};
    const entry = {id:String(i), runId:'a', itemType:type, projectedItem:{item}};
    timelineEntries.push({kind:'work', id:entry.id, entry, attempt:i<8 ? undefined : {id:'a1',attemptOrdinal:1}});
    rows.push({kind:'work',id:entry.id,groupedEntries:[entry]});
  }
  rows.unshift({kind:'working',id:'working'});
  const result = activity(rows,{timelineEntries,isWorking:true,latestRun:{runId:'a',status:'running'}},'a');
  assert.equal(result.length,1);
  assert.equal(result[0].groupedEntries.length,96);
  assert.ok(result[0].t3Live);
});

test('late work keeps one bar after the latest prompt and never replaces a different answer', () => {
  const work = (id,n) => Array.from({length:n},()=>[id,'command_execution']);
  const items = [...start,['x','user_message'],...work('x',19),final('x'),review,...work('b',27),
    ['b','assistant_message',{phase:'commentary',text:'Checking'}]];
  for (const native of [undefined,{hidden:['23','52']}]) {
    for (const active of [true,false]) {
      const value = project(active ? items : [...items,report('b')],active?'b':null,null,native);
      assert.equal(value.bars.length,2);
      const bar = value.bars[1];
      assert.equal(bar.groupedEntries.filter(e=>e.itemType==='command_execution').length,46);
      assert.equal(updates(value).length,active?0:1);
      const answer = value.visible.find(r=>r.message?.text==='Reply x');
      assert.ok(answer);
      assert.ok(value.result.indexOf(bar) < value.result.indexOf(answer));
    }
  }
  const partial = [final('x'),review,['b','subagent',{subagentId:'b2'}],
    ['c','notification',{source:{kind:'delegated_task',taskIds:['b2']}}],report('c')];
  assert.deepEqual(updates(project(partial)),[]);
});

test('questions, media and superseded attempts stay readable regardless of footer', () => {
  for (const native of [undefined,{hidden:['3']}]) {
    for (const props of [{text:'Should I proceed? More details below.'},{text:'![chart](chart.png)'},
        {attachments:[{}]},
        {delivery:'async'},{attemptStatus:'superseded'}]) {
      assert.deepEqual(updates(project([...start,final('a',props),review,report('b')],null,null,native)),[]);
    }
    for (const text of ['# Findings\nTwo bugs.', 'Details. '.repeat(40), '[Report](link)', 'OK'])
      assert.deepEqual(updates(project([...start,final('a',{text}),review,final('b')],null,null,native)),['3']);
  }
});

test('a stale running task list cannot hold the final answer open', () => {
  const items = [['a','user_message'],['a','todo_list',{status:'running'}],
    ['a','assistant_message',{text:'Running tests'}],['a','todo_list'],report('a')];
  assert.deepEqual(updates(project(items)),['2']);
});

test('deferred work keeps its original disclosure, even when the placeholder is outside hidden IDs', () => {
  const fold = {runId:'a:steer:s',hiddenEntryIds:new Set(['m']),entryIds:new Set(['m','d'])};
  const groups = new Map([['m',fold]]);
  const byId = new Map([['m',{kind:'message',message:{role:'assistant'}}],
    ['d',{kind:'work',entry:{projectedItem:{item:{deferredWork:{deferredTurn:true}}}}}]]);
  folds(groups,byId,null,{foldBackgroundUpdates:true});
  assert.equal(groups.get('m'),fold);
  assert.deepEqual([...fold.hiddenEntryIds],['m']);
});

test('the timer absorbs generic thinking rows and keeps failed commands accessible', () => {
  const entry = {id:'failed',runId:'a',itemType:'command_execution',
    projectedItem:{item:{type:'command_execution',status:'failed',runId:'a'}}};
  const input = {isWorking:true,latestRun:{runId:'a',status:'running'},
    timelineEntries:[{kind:'work',id:entry.id,entry}]};
  for (const thinking of [{kind:'thinking'},{kind:'thinking',groupId:'g',t3Entries:[entry]}]) {
    const rows = activity([{kind:'working',id:'timer'},thinking],input,'a');
    assert.equal(rows.length,1);
    assert.equal(rows[0].t3Status,'Working…');
    assert.equal(rows[0].groupedEntries.length,thinking.groupId?1:0);
  }
});

test('one stable header precedes streaming and settled updates across two steers', () => {
  const message = (id,text,props) => [id,'assistant_message',{phase:'commentary',text,...props}];
  for (const id of ['a','b']) {
    const turn = [['a','user_message'], message('a','Checking the layout.'),['a','reasoning'],
      [id,'user_message',{inputIntent:'steer',text:'Why do the bars move?'}],
      message(id,'The timeline moves them after each completed message.'),
      [id,'user_message',{inputIntent:'promoted_queued_to_steer',text:'Can you check again?'}],
      message(id,'**Yes, your steer left the previous bar looking finished while the chat was still working.** I’ll reproduce that transition.'),
      [id,'command_execution']];
    for (let n=2;n<=turn.length;n++) {
      const {result,bars}=project(turn.slice(0,n),turn[n-1][0]);
      assert.equal(bars.length,1);
      assert.equal(result[1],bars[0]);
      assert.equal(bars[0].id,'t3-activity:0');
      assert.ok(bars[0].t3Live);
      assert.equal(result.filter(r=>r.kind==='message').length,turn.slice(0,n).filter(x=>x[1].endsWith('_message')).length);
    }
    const writing=project([...turn,message(id,'More',{streaming:true})],id);
    assert.equal(writing.result[1].t3Status,'Writing…');
    const done=project([...turn,final(id)]);
    assert.equal(done.bars.length,1);
    assert.deepEqual(updates(done),['1','6']);
    assert.deepEqual(Array.from(done.visible,x=>x.id),['0','3','4','5','8']);
    assert.deepEqual(Array.from(done.bars[0].groupedEntries,e=>e.id),['1','2','6','7']);
  }
});

test('the same timer covers background waits and pauses for user input', () => {
  const turn = [...start, ['a','user_message',{inputIntent:'steer'}],final('a')];
  for (const [pending,status,live] of [[{agents:true},'Waiting for agents',true],
    [{tasks:[{runId:'a'}]},'Waiting',true],[{blocked:true},'Waiting for input',false]]) {
    const {bars,result}=project(turn,null,null,{hidden:[],settings:{t3Pending:pending}});
    assert.equal(bars.length,1);
    assert.equal(result[1],bars[0]);
    assert.equal(bars[0].t3Status,status);
    assert.equal(bars[0].t3Live,live);
  }
  assert.equal(project([['a','user_message'],final('a')]).bars.length,0);
});

test('a steer neither restarts the clock nor charges overlapping work twice', () => {
  const items = [['a','user_message',{startedAt:1000,completedAt:1000}],
    ['a','command_execution',{startedAt:1200,completedAt:3000}],
    ['a','user_message',{inputIntent:'steer',startedAt:9000,completedAt:9000}],
    final('a',{startedAt:11000,completedAt:14000})];
  const live = project(items.slice(0,3),'a',null,{hidden:[],settings:{activeTurnStartedAt:9000}});
  assert.equal(live.bars[0].t3Start,1000);
  for (const steer of [9000,2200]) {
    items[2][2].startedAt=steer;
    const bar = project(items).bars[0];
    assert.equal(bar.t3End - bar.t3Start,13000);
  }
});

test('live labels use current signals and never derive intent from command text', () => {
  const label = (type, props = {}, action) => project([['a','user_message'],
    ['a',type,{status:'running',...props}]],'a',null,{classify:() => action}).bars[0].t3Status;
  assert.equal(label('command_execution',{input:'npm test'}),'Running…');
  assert.equal(label('file_change'),'Editing…');
  assert.equal(label('web_search'),'Searching…');
  assert.equal(label('file_search'),'Searching…');
  assert.equal(label('dynamic_tool',{toolName:'t3_thread_wait'}),'Waiting');
  assert.equal(label('reasoning'),'Thinking…');
  assert.equal(label('error',{retry:{attempt:1}}),'Retrying…');
  for (const [action,text] of [['read','Reading…'],['browser','Browsing…'],['code-search','Searching…'],
      ['file-search','Searching…'],['command','Running…'],['edit','Editing…'],['other','Using tool…']])
    assert.equal(label('dynamic_tool',{},action),text);
  for (const status of ['completed','pending','failed','waiting'])
    assert.equal(label('command_execution',{status}),'Working…');
  assert.equal(label('reasoning',{attemptStatus:'superseded'}),'Working…');
  assert.equal(label('error',{status:'completed',retry:{}}),'Working…');
});

test('only foreground work in the current run can own the label', () => {
  const command = ['a','command_execution',{status:'running'}];
  const label = tail => project([['a','user_message'],command,tail],tail[0]).bars.at(-1).t3Status;
  assert.equal(label(['a','reasoning',{status:'running'}]),'Thinking…');
  assert.equal(label(['a','file_change']),'Working…');
  assert.equal(label(['a','subagent',{status:'running'}]),'Running…');
  assert.equal(label(review),'Working…');
  assert.equal(label(final('a',{streaming:true})),'Writing…');
  const input = {timelineEntries:[],isWorking:true,latestRun:{runId:'a',status:'starting'}};
  assert.equal(activity([],input,'a')[0].t3Status,'Starting…');
  input.latestRun.status = 'running';
  const item = {runId:'a',type:'reasoning',status:'running'};
  const entry = {id:'r',itemType:item.type,projectedItem:{item},toolLifecycleStatus:'inProgress'};
  input.timelineEntries = [{id:'r',kind:'work',entry}];
  const liveRows = [{id:'r',kind:'work',entry:{...entry,toolLifecycleStatus:'completed'}}];
  assert.equal(activity([],input,'a',{liveRows})[0].t3Status,'Working…');
  input.timelineEntries.push({id:'p',kind:'proposed-plan',proposedPlan:{runId:'a',streaming:true}});
  assert.equal(activity([],input,'a')[0].t3Status,'Writing…');
  input.t3Pending = {threadWait:true};
  assert.equal(activity([],input,'a')[0].t3Status,'Waiting');
  input.t3Pending.blocked = true;
  assert.equal(activity([],input,'a')[0].t3Status,'Waiting for input');
});

test('a completed review folds linked reports across a steer and two rounds, keeping the direct answer', () => {
  const status = (run,phase) => [run,'assistant_message',{phase,text:'## Update\n\n[Review](link) '.repeat(50)}];
  const items = [['a','user_message'], status('a'), final('a'),
    ['a','user_message',{inputIntent:'steer',text:'Review this'}], ...start.slice(1),
    status('a','final_answer'), ['a','user_message',{inputIntent:'steer',text:'Also check the mobile layout'}],
    review, ['b','subagent',{subagentId:'second'}], status('b','final_answer'),
    ['c','notification',{source:{kind:'delegated_task',taskIds:['second']}}], status('c'), final('c')];
  for (const native of [undefined, {hidden:['1','6','10','12']}]) {
    assert.deepEqual(updates(project(items,'c',null,native)),[]);
    const done = project(items,null,null,native);
    assert.equal(done.bars.length,1);
    assert.deepEqual(updates(done),['1','6','10','12']);
    assert.deepEqual(Array.from(done.visible,r=>r.id),['0','2','3','7','13']);
  }
});

test('a late foreign wake cannot replace the only commentary on the next prompt', () => {
  const items = [...start,['x','user_message'],final('x',{phase:'commentary'}),review,report('b')];
  assert.deepEqual(updates(project(items)),[]);
});

test('older waiting requests and unanswered or interrupted work retain their written progress', () => {
  const items = [...start.slice(0,2),final('a',{phase:'commentary'}),final('a')];
  for (const status of ['interrupted','cancelled','failed'])
    assert.deepEqual(updates(project(items,null,null,{hidden:[],settings:{latestRun:{runId:'a',status}}})),[]);
  const waiting = ['a','subagent',{status:'running',subagentId:'child'}];
  assert.deepEqual(updates(project([...items,waiting,['z','user_message'],final('z')])),[]);
  assert.deepEqual(updates(project(items.slice(0,3))),[]);
});

test('only the request that launched a child stays open while it waits', () => {
  const child = ['a','subagent',{status:'running',subagentId:'child',childThreadId:'thread'}];
  const items = [['a','user_message'],child,final('a'),['b','user_message'],
    final('b',{phase:'commentary'}),['b','command_execution'],final('b')];
  const check = settings => updates(project(items,null,null,{hidden:[],settings}));
  assert.deepEqual(check({t3Pending:{agents:true}}),['4']);
  assert.deepEqual(check({subagentRequests:new Map([['thread',{}]])}),['4']);
  assert.deepEqual(check({subagentRequests:new Map([['offscreen',{}]])}),[]);
  assert.deepEqual(check({t3Pending:{agents:true,tasks:[{kind:'subagent',runId:'b'}]}}),[]);
});

test('a direct steer answer survives pending reviews and tools without a second steer', () => {
  const ask = ['a','user_message',{inputIntent:'steer',text:'Which port?'}];
  const answer = final('a',{text:'Port 3000.'});
  for (const after of [[], [ask]]) {
    assert.deepEqual(updates(project([...start,ask,['a','command_execution'],answer,...after,review,final('b')])),[]);
  }
  assert.deepEqual(updates(project([...start,answer,ask,final('a')])),[]); // synchronous child
  const second = ['c','notification',{source:{kind:'delegated_task',taskIds:['two']}}];
  for (const phase of [undefined, 'commentary', 'final_answer']) {
    const items = [...start,['a','subagent',{subagentId:'two'}],ask,review,['b','command_execution'],
      final('b',{phase,text:'Port 3000.'}),second,final('c')];
    assert.deepEqual(updates(project(items)),[]);
  }
});

test('foreign siblings fold together but cannot consume the newer answer', () => {
  const items = [...start, ['a','subagent',{subagentId:'second'}], ['x','user_message'], final('x')];
  const next = ['c','notification',{source:{kind:'delegated_task',taskIds:['second']}}];
  assert.deepEqual(updates(project([...items, review, final('b'), next, final('c')])),['7']);
  for (const source of [{kind:'system',launchedThreadId:'older'}, {kind:'command'}, {kind:'monitor'}])
    assert.deepEqual(updates(project([...items,['c','notification',{source}],final('c')])),[]);
});

test('a question in a report folds, an outstanding request for input remains visible', () => {
  const check = (text,phase) => updates(project([...start,final('a',{text,phase}),review,final('b')]));
  assert.deepEqual(check('## Why?\nThe cache was stale.', 'final_answer'),['3']);
  assert.deepEqual(check('Should I deploy to staging or production?', 'commentary'),[]);
  assert.deepEqual(check('May I restart? This closes open windows.', 'commentary'),[]);
});

test('only the user comment on a quote can ask a steer question', () => {
  for (const [comment, expected] of [['this+one',['2']],['Which+port%3F',[]]]) {
    const text = '[Assistant quote](t3-citation://v1/ref?text=Ready%3F&comment=' + comment + ')';
    const rows = [['a','user_message'],['a','user_message',{inputIntent:'steer',text}],
      final('a',{phase:'commentary',text:'Port 3000.'}),final('a')];
    assert.deepEqual(updates(project(rows)),expected);
  }
});

test('a deferral or a later instruction cannot consume a pending steer question', () => {
  const steer = text => ['a','user_message',{inputIntent:'steer',createdBy:'user',text}];
  const note = text => final('a',{phase:'commentary',text});
  for (const [question, reply] of [
    ['is the preview public', 'No, it only listens on localhost.'],
    ['Can you confirm if this is signed?', 'Yes. Running the check again is safe.'],
    ['Which account?', 'I’m using the Personal account.'],
    ['Can you keep this short? Which port?', 'Port 5173. Waiting for the review.'],
  ]) {
    const items = [...start,steer(question),note('Let me check.'),steer('Include mobile too.'),
      ['a','command_execution'],note(reply),review,final('b')];
    assert.deepEqual(updates(project(items)),['4']);
  }
});

test('a status word in an answer does not hand ownership to another run', () => {
  const prompt = [['a','user_message'],['a','command_execution']];
  const steer = ['a','user_message',{inputIntent:'steer',text:'What is the next version?'}];
  for (const text of ['The cache path was missing. Testing confirmed the fix.',
    'I’m using the Personal account.', 'It skips auth, checking only local tokens.']) {
    assert.deepEqual(updates(project([...prompt,final('a',{text}),steer,final('a')])),[]);
    assert.deepEqual(updates(project([...prompt,final('a',{text,phase:undefined}),background,final('c')])),[]);
  }
});

test('quoted questions and input validation are progress, actual requests stay inline', () => {
  const folded = text => updates(project([...start,final('a',{text}),review,final('b')]));
  for (const text of ['The old label said “Should I retry?”', '> Continue?\nChanged the copy.',
    'These fields need input validation.']) assert.deepEqual(folded(text),['3']);
  for (const text of ['Should I choose “Continue”?', 'I need input from you before publishing.'])
    assert.deepEqual(folded(text),[]);
});

test('a live answer is marked as a separate reply outside the lookup step', () => {
  const ask = ['a','user_message',{inputIntent:'steer',text:'Which port?'}];
  const note = text => final('a',{phase:'commentary',text});
  const {result} = project([['a','user_message'],ask,note('**Check preview**\n\nI’ll look it up.'),
    ['a','command_execution'],note('Port 5173.'),['a','command_execution']],'a');
  assert.equal(result.find(row => row.id === '2').showAssistantMeta, false);
  assert.equal(result.find(row => row.id === '4').showAssistantMeta, true);
});

test('a lookup keeps the answer through later builds and reviewer returns', () => {
  const steer = text => ['a','user_message',{inputIntent:'steer',text}];
  const note = text => final('a',{phase:'commentary',text});
  for (const [question, progress, answer] of [
    ['Is build 42 signed?', 'Build 42 is compiling.', 'Yes, it’s signed.'],
    ['Can you send me the preview link?', 'Looking it up.', '[Preview](http://localhost:5173)'],
    ['Where is CI stuck?', 'Let me check.', 'Waiting for a runner.'],
    ['Did the tests pass?', 'The build finished.', 'All 53 passed.']
  ]) {
    const live = [...start,steer(question),note(progress),['a','command_execution'],note(answer),note('2 reviewers finished.')];
    assert.ok(project(live,'a').visible.find(r => r.id === '6').t3Direct, question);
    assert.deepEqual(updates(project([...live,review,final('b')])),['4','7'],question);
  }
  const two = [...start,steer('Which branch is the build on?'),steer('Is the build signed?'),
    note('The build is on branch main.'),note('Yes, signed.'),note('Two reviewers finished.'),review,final('b')];
  assert.deepEqual(updates(project(two)),['7']);
});

test('only a real steer enables an explicit side answer', () => {
  const text = '**Answer**\n\nTesting the live UI.';
  const answer = final('a',{phase:'commentary',text});
  const steer = createdBy => ['a','user_message',{inputIntent:'steer',createdBy,text:'Continue.'}];
  const items = [...start,steer('user'),answer,review,final('b')];
  assert.ok(project(items).visible.find(r => r.id === '4').t3AnswerLabel);
  assert.deepEqual(updates(project([...start,steer('agent'),answer,review,final('b')])),['4']);
  assert.deepEqual(updates(project([...start,answer,review,final('b')])),['3']);
});

test('activity panels use real excerpts and only confirm successful matching retries', () => {
  const [thoughtPreview,report] = require('node:vm').runInNewContext(source + '\n[t3ThoughtPreview,t3ActionReport]');
  const actionReport = (entries,running) => report(entries,running,e => e.projectedItem.item.status === 'failed');
  const thought = detail => thoughtPreview({detail, projectedItem:{item:{}}},false).join('|');
  assert.equal(thought('**Release checks**\n\nAll tests passed.'),'Release checks|All tests passed.');
  assert.equal(thought('Short summary'),'Thought|Short summary');
  assert.equal(thought(''),'Thought|');
  const command = item => ({projectedItem:{item:{type:'command_execution',runId:'a',input:'node --test',...item}}});
  const failed = command({status:'failed',exitCode:1});
  const ok = {status:'completed',exitCode:0};
  const status = (retry, running=true) => actionReport([retry,failed],running).states.get(failed);
  assert.equal(status(command(ok)),'Recovered');
  assert.equal(status(command({...ok,runId:'b'})),'Failed');
  const orphan = command({status:'failed',runId:null});
  assert.equal(actionReport([command({...ok,runId:null}),orphan]).states.get(orphan),'Failed');
  assert.equal(status(command({...ok,input:'ls'})),'Failed');
  assert.equal(status(command({...ok,cwd:'/other'})),'Failed');
  assert.equal(status(command({...ok,exitCode:undefined})),'Failed');
  const active = {...command({status:'running'}),toolLifecycleStatus:'inProgress'};
  assert.equal(status(active),'Retrying');
  assert.equal(status(active,false),'Failed');
  const edit = {projectedItem:{item:{type:'file_change',status:'completed',changes:[{path:'a'},{path:'a'}]}}};
  const {highlights} = actionReport([edit,failed,command({...ok,output:'# pass 487\n'})]);
  assert.deepEqual(Array.from(highlights, h=>h.title), ['1 action failed','Changed 1 file','487 tests passed']);
  assert.equal(actionReport([command({...ok,input:'node --test || true'})]).highlights.length,0);
});

test('failure highlights show only the calls counted, with recorded errors', () => {
  const [report,error] = require('node:vm').runInNewContext(source + '\n[t3ActionReport,t3ActionError]');
  const call = (input,status='failed') => ({projectedItem:{item:{type:'command_execution',runId:'r',input,status,
    exitCode:status === 'completed' ? 0 : 1}},toolLifecycleStatus:status});
  const a = call('a'), b = call('b'), c = call('c'), d = call('d');
  const {highlights, failures} = report([call('b','completed'),call('c','inProgress'),d,c,b,a],true,
    e => e.toolLifecycleStatus === 'failed');
  assert.deepEqual(Array.from(highlights[0].items), [d,a]);
  assert.deepEqual(Array.from(highlights[1].items), [c]);
  assert.deepEqual(Array.from(failures), [d,c,b,a]);
  assert.equal(error({exitCode:2,output:'starting\n\x1b[31mError: missing file\x1b[0m\n  at line 17'}), 'Exit code 2 · Error: missing file');
  assert.equal(error({output:{content:[{text:'{"error":{"message":"PC offline"}}'}]}}), 'PC offline');
  assert.equal(error({failure:{message:'Access denied'},output:'ignored'}), 'Access denied');
  assert.equal(error({exitCode:127}), 'Exit code 127');
  assert.equal(error({}), 'No error message recorded.');
});

test('silent wakeups and intermediate blank replies never render as empty responses', () => {
  const silent = (run, text = ' \n', props = {}) => [run, 'assistant_message', {text, ...props}];
  const wake = (run, taskId) => [run, 'notification', {source:{kind:'delegated_task', taskIds:[taskId]}, outcome:'completed'}];
  const items = [
    ['a', 'user_message'], ['a', 'subagent', {subagentId:'s1'}], ['a', 'subagent', {subagentId:'s2'}],
    ['a', 'subagent', {subagentId:'s3'}], ['a', 'assistant_message', {text:'Launched three agents.'}],
    wake('b', 's1'), ['b', 'reasoning'], ['b', 'dynamic_tool'], silent('b', ' \n'),
    wake('c', 's2'), ['c', 'dynamic_tool'], silent('c', '\n'),
  ];
  // Live: silent wakeup blanks are hidden, prior progress stays visible, and no blank Update entries exist.
  const live = project(items, 'c');
  assert.deepEqual(Array.from(live.visible, r => r.id), ['0', '4']);
  assert.deepEqual(updates(live), []);
  // Settled with a final reply: silent blanks stay hidden and are not folded into Updates.
  const done = project([...items, wake('d', 's3'), final('d')]);
  assert.deepEqual(Array.from(done.visible, r => r.id), ['0', '13']);
  assert.deepEqual(updates(done), ['4']);
  // Blank initial reply while waiting for agents hides both live and after the final answer arrives.
  const silentLaunch = [['a', 'user_message'], ['a', 'subagent', {subagentId:'s1', status:'running'}], silent('a', ' \n')];
  assert.deepEqual(Array.from(project(silentLaunch, null).visible, r => r.id), ['0']);
  const launchDone = [['a', 'user_message'], ['a', 'subagent', {subagentId:'s1'}], silent('a', ' \n'), wake('b', 's1'), final('b')];
  assert.deepEqual(Array.from(project(launchDone).visible, r => r.id), ['0', '4']);
  // Standalone silent wakeup (system resume or delegated wake with no later answer) still hides blank replies.
  const resumed = project([['a', 'user_message'], final('a'),
    ['b', 'notification', {source:{kind:'system'}, outcome:'updated', summary:'Resumed thread'}],
    silent('b', '', {phase:'final_answer'})]);
  assert.ok(!resumed.visible.some(r => r.kind === 'message' && r.message.role === 'assistant' && !r.message.text.trim()));
  // Silent wakeup between a steer question and its real answer does not consume the question.
  const steered = project([...start, ['a', 'user_message', {inputIntent:'steer', createdBy:'user', text:'Which port?'}],
    wake('b', 'review'), silent('b', ' \n'), ['b', 'assistant_message', {text:'Port 5173.'}], final('b')]);
  assert.ok(steered.visible.some(r => r.message?.text === 'Port 5173.'));
  assert.ok(!steered.visible.some(r => r.message?.role === 'assistant' && !r.message.text.trim()));
  // Genuine empty response to a direct user prompt (or a steered wakeup with no reply) stays visible once settled.
  const emptyPrompt = project([['a', 'user_message'], ['a', 'command_execution'], silent('a', '')]);
  assert.deepEqual(Array.from(emptyPrompt.visible, r => r.id), ['0', '2']);
  const emptySteer = project([wake('b', 's1'), ['b', 'user_message', {inputIntent:'steer', createdBy:'user', text:'Status?'}], silent('b', '')]);
  assert.deepEqual(Array.from(emptySteer.visible, r => r.id), ['1', '2']);
  // Blank messages with attachments, streaming, suppressEmptyResponse, or explicit find target stay visible.
  for (const props of [{attachments:[{}]}, {streaming:true}]) {
    assert.ok(project([...start, wake('b', 'review'), silent('b', '', props)]).visible.some(r => r.id === '4'));
  }
  assert.ok(project(items, null, null, {hidden:[], settings:{t3FindId:'8'}}).visible.some(r => r.id === '8'));
  const suppressedRow = {kind:'message', id:'s', message:{id:'m', role:'assistant', text:''}, suppressEmptyResponse:true,
    projectedItem:{item:{type:'assistant_message', runId:'a', status:'completed', text:''}}};
  assert.equal(activity([suppressedRow], {timelineEntries:[suppressedRow], isWorking:true, latestRun:{runId:'a', status:'running'}}, 'a')
    .some(r => r.id === 's'), true);
});


