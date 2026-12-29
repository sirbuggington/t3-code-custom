const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');

require(path.join(__dirname, 't3-agent-dock.js'));
const dock = globalThis.t3AgentDock;

const dt = (ms) => ({ epochMilliseconds: ms });

function makeLauncher(status = 'running', childThreadId = 'thread:launcher-1') {
  return {
    type: 'subagent',
    id: 'node:launcher-1',
    subagentId: 'node:launcher-1',
    threadId: 'thread:root',
    childThreadId,
    runId: 'run:1',
    origin: 'app_owned',
    driver: 'antigravity',
    providerInstanceId: 'antigravity',
    title: 'Batch Launcher · 20 audits',
    status,
    startedAt: dt(1000),
    completedAt: status === 'running' ? null : dt(9000),
  };
}

function makeWorkerShell(i, parentThreadId = 'thread:launcher-1', overrides = {}) {
  return {
    id: `thread:w-${i}`,
    title: `Audit ${i}`,
    providerInstanceId: 'codex',
    modelSelection: {
      instanceId: 'codex',
      model: 'gpt-6.3-astra',
      options: [
        { id: 'reasoningEffort', value: 'high' },
        { id: 'serviceTier', value: 'default' },
      ],
    },
    lineage: {
      parentThreadId,
      relationshipToParent: 'subagent',
      sideChat: false,
    },
    status: 'running',
    activityRunStatus: 'running',
    activeRunId: `run:w-${i}:1`,
    latestRunId: `run:w-${i}:1`,
    latestRunStartedAt: dt(2000 + i * 50),
    latestRunCompletedAt: null,
    createdAt: dt(1900 + i * 50),
    updatedAt: dt(2000 + i * 50),
    pendingRuntimeRequest: null,
    lastError: null,
    ...overrides,
  };
}

test('keeps Batch Launcher visible before child shells appear', () => {
  const launcher = makeLauncher('running');
  const res = dock.reconcile(
    { agents: [launcher], requests: undefined, runId: 'run:1' },
    { threadId: 'thread:root', count: 1, runId: 'run:1', agents: [launcher], requests: undefined, shells: [] },
  );
  assert.equal(res.pendingCount, undefined);
  assert.equal(res.unwrapped.length, 0);
  assert.equal(res.totals.running, 1);
  assert.equal(res.rows[0].agent.title, 'Batch Launcher · 20 audits');
});

test('unwraps Batch Launcher into 20 workers once child shells arrive', () => {
  const launcher = makeLauncher('running');
  const workers = Array.from({ length: 20 }, (_, i) => makeWorkerShell(i + 1));
  const res = dock.reconcile(
    { agents: [launcher], requests: undefined, runId: 'run:1' },
    { threadId: 'thread:root', count: 1, runId: 'run:1', agents: [launcher], requests: undefined, shells: workers },
  );
  assert.equal(res.pendingCount, undefined);
  assert.equal(res.unwrapped.length, 1);
  assert.equal(res.totals.running, 20);
  assert.equal(res.providers.length, 1);
  assert.equal(res.providers[0][0], 'codex');
  assert.equal(res.providers[0][1].running, 20);
  assert.equal(res.rows[0].agent.childThreadId, 'thread:w-20');
  assert.equal(res.rows[0].agent.threadId, 'thread:root');
  assert.equal(res.rows[0].agent._shell.id, 'thread:w-20');
  assert.equal(res.rows[0].agent.modelSelection.model, 'gpt-6.3-astra');
});

test('transitions cleanly while launcher wraps up after all workers finish', () => {
  const launcher = makeLauncher('running');
  const workers = Array.from({ length: 5 }, (_, i) =>
    makeWorkerShell(i + 1, 'thread:launcher-1', {
      status: 'idle',
      activityRunStatus: null,
      activeRunId: null,
      latestRunCompletedAt: dt(7000 + i * 100),
    }),
  );
  const res = dock.reconcile(
    { agents: [launcher], requests: undefined, runId: 'run:1' },
    { threadId: 'thread:root', count: 1, runId: 'run:1', agents: [launcher], requests: undefined, shells: workers },
  );
  assert.equal(res.pendingCount, undefined);
  assert.equal(res.totals.running, 0);
  assert.equal(res.totals.finished, 5);
});

test('preserves needs-user and failed states on unwrapped workers', () => {
  const launcher = makeLauncher('running');
  const workers = [
    makeWorkerShell(1, 'thread:launcher-1', {
      status: 'waiting',
      activityRunStatus: 'waiting',
      pendingRuntimeRequest: { kind: 'approval' },
    }),
    makeWorkerShell(2, 'thread:launcher-1', {
      status: 'failed',
      activityRunStatus: 'failed',
      activeRunId: null,
      lastError: 'boom',
    }),
    makeWorkerShell(3, 'thread:launcher-1', { providerInstanceId: 'claudeAgent_w2' }),
  ];
  const requests = new Map([['thread:w-1', 'approval']]);
  const res = dock.reconcile(
    { agents: [launcher], requests, runId: 'run:1' },
    { threadId: 'thread:root', count: 1, runId: 'run:1', agents: [launcher], requests, shells: workers },
  );
  assert.equal(res.totals.needs, 1);
  assert.equal(res.totals.failed, 1);
  assert.equal(res.totals.running, 1);
  assert.equal(res.rows.find(r => r.agent.childThreadId === 'thread:w-3').provider, 'claudeAgent');
});

test('leaves non-launcher subagents untouched even if they spawn children', () => {
  const normal = { ...makeLauncher('running'), title: 'Codebase Researcher' };
  const nested = [makeWorkerShell(1, 'thread:launcher-1')];
  const res = dock.reconcile(
    { agents: [normal], requests: undefined, runId: 'run:1' },
    { threadId: 'thread:root', count: 1, runId: 'run:1', agents: [normal], requests: undefined, shells: nested },
  );
  assert.equal(res.unwrapped.length, 0);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].agent.title, 'Codebase Researcher');
});

test('sidebar and dock count the same workers while the direct count stays one', () => {
  const launcher = makeLauncher(), parent = { id: launcher.threadId, runningSubagentCount: 1 };
  const shell = makeWorkerShell(0, parent.id, { id: launcher.childThreadId, title: 'Subagent: ' + launcher.title });
  const workers = Array.from({ length: 6 }, (_, i) => makeWorkerShell(i));
  const check = expected => {
    const shells = [shell, ...workers];
    const { totals } = dock.reconcile({ agents: [launcher] },
      { threadId: parent.id, count: 1, agents: [launcher], shells });
    assert.equal(totals.running, expected);
    assert.equal(dock.sidebarCount(parent, shells), expected);
  };
  assert.equal(dock.sidebarCount(parent, [shell]), 1);
  check(6);
  workers[0].pendingRuntimeRequest = { kind: 'approval' };
  check(5);
  for (const w of workers) Object.assign(w, { status: 'idle', activeRunId: null, activityRunStatus: null });
  check(0);
});

test('sidebar keeps ordinary, linked and unseen agents and skips old batches', () => {
  const parent = { id: 'root', runningSubagentCount: 3 };
  const children = [makeWorkerShell(1, 'root', { title: 'Batch Launcher · A' }), makeWorkerShell(2, 'root'),
    makeWorkerShell(3, 'root', { title: 'Batch Launcher · B', status: 'idle', activityRunStatus: null, activeRunId: null })];
  const nested = children.flatMap(c => [makeWorkerShell(c.id + 'a', c.id), makeWorkerShell(c.id + 'b', c.id)]);
  assert.equal(dock.sidebarCount(parent, []), 3);
  assert.equal(dock.sidebarCount(parent, [...children, ...nested]), 4);
  assert.equal(dock.sidebarCount({ ...parent, runningSubagentCount: 0 }, [...children, ...nested]), 0);
});
