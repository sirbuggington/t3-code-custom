// Unit tests for t3-voice-call.js pure helpers, safety invariants, and mocked call engine.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

(async () => {
  const mod = await import(pathToFileURL(path.join(__dirname, "t3-voice-call.js")).href);

  // 1. formatElapsed
  assert.equal(mod.formatElapsed(0), "0:00");
  assert.equal(mod.formatElapsed(65_000), "1:05");
  assert.equal(mod.formatElapsed(600_000), "10:00");

  // 2. describeActivity omits command descriptions/arguments, skips quoted & escaped-space env secrets,
  //    redacts Basic/Token/JSON/URL/PAT/Slack secrets across plans/questions/subagents, drops raw prompts,
  //    and picks active/executed run over queued follow-up!
  const act = mod.describeActivity({
    runs: [{ id: "run-1", status: "running" }, { id: "run-queued", status: "queued", queueHeld: true }],
    plans: [{
      kind: "todo_list",
      runId: "run-1",
      steps: [
        { status: "pending", text: "Wire voice with TOKEN=EXAMPLE_DEMO and X-API-Key: SYNTHETIC_MARKER" },
        { status: "pending", text: 'Auth Authorization: Basic dXNlcjpwYXNz and Authorization: Token tok_abc123 and "api_key": "json_secret_99" and password: hunter2' },
        { status: "pending", text: 'Headers {"X-API-Key":"QUOTED_HEADER_99"} and DB_PASSWORD: db_secret_77 and OPENAI_API_KEY: oai_secret_88' },
        { status: "pending", text: "Connect postgres://admin:supersecret@db.local and github_pat_11ABCDEF123456 and xoxb-1234567890" },
      ],
    }],
    subagents: [
      { status: "pending", title: "Audit helper Bearer SECRET_BEARER_99" },
      { status: "running", title: null, prompt: "Never leak password: raw_prompt_secret" },
    ],
    runtimeRequests: [{ id: "req-q", status: "pending", kind: "user_input" }],
    turnItems: [
      { runId: "run-1", type: "file_change", fileName: "voice_call.py" },
      { runId: "run-1", type: "command_execution", status: "completed", input: 'PASSWORD="correct horse battery" API_KEY=DEMO_SECRET env -i psql -c "select 1"', description: "X-API-Key: SYNTHETIC_MARKER" },
      { runId: "run-1", type: "command_execution", status: "completed", input: "PASSWORD=escaped\\ space\\ secret npm test" },
      { runId: "run-1", type: "command_execution", status: "pending", input: "curl https://api.example", description: "Run TOKEN=TOPSECRET curl" },
      { runId: "run-1", type: "user_input_request", requestId: "req-q", questions: [{ question: "Deploy now?" }] },
    ],
  });
  assert.ok(act.some((l) => l.includes("Question on screen: Deploy now?")));
  assert.ok(act.some((l) => l.includes("Edited voice_call.py")));
  assert.ok(act.some((l) => l.includes("Ran a command (psql)")));
  assert.ok(act.some((l) => l.includes("Ran a command (npm)")));
  assert.ok(act.some((l) => l.includes("Ran a command (curl), still running")));
  assert.ok(act.some((l) => l.includes("Helper at work:")));
  for (const secret of [
    "DEMO_SECRET", "horse", "battery", "escaped", "space", "TOPSECRET", "SYNTHETIC_MARKER",
    "EXAMPLE_DEMO", "SECRET_BEARER_99", "dXNlcjpwYXNz", "tok_abc123", "json_secret_99",
    "QUOTED_HEADER_99", "db_secret_77", "oai_secret_88",
    "hunter2", "supersecret", "github_pat_11ABCDEF123456", "xoxb-1234567890", "raw_prompt_secret",
  ]) {
    assert.ok(!act.some((l) => l.includes(secret)), `Secret leaked in describeActivity: ${secret}`);
  }

  // 2c. ReDoS regression: unclosed quotes with thousands of backslashes must complete in milliseconds
  const redosStart = performance.now();
  const nastyCmd = 'python3 -c "print(\'' + "\\".repeat(2_000);
  const redosAct = mod.describeActivity({
    runs: [{ id: "run-redos", status: "running" }],
    plans: [{ kind: "todo_list", runId: "run-redos", steps: [{ status: "pending", text: 'KEY="' + "\\".repeat(2_000) }] }],
    subagents: [],
    runtimeRequests: [],
    turnItems: [{ runId: "run-redos", type: "command_execution", status: "completed", input: nastyCmd }],
  });
  const redosElapsed = performance.now() - redosStart;
  assert.ok(redosElapsed < 100, `describeActivity ReDoS regression: took ${redosElapsed.toFixed(1)}ms`);
  assert.ok(redosAct.some((l) => l.includes("Ran a command (python3)")));

  // 2b. Idle thread with trailing held queued run still reports activity from the last executed run
  const idleHeldAct = mod.describeActivity({
    runs: [{ id: "run-done", status: "interrupted" }, { id: "run-held", status: "queued", queueHeld: true }],
    plans: [], subagents: [], runtimeRequests: [],
    turnItems: [{ runId: "run-done", type: "file_change", fileName: "kept.js" }],
  });
  assert.ok(idleHeldAct.some((l) => l.includes("Edited kept.js")));

  // 2d. Message history, completion announcements, and escaped-space passwords are also redacted
  assert.ok(!mod.redactSecrets("PASSWORD=escaped\\ space\\ secret next").includes("secret"));
  const redactedDesc = mod.describeChat({
    title: "Secret check", agent: "Claude", project: null, branch: null, activity: [],
    busy: false, queueHeld: false, waitingFor: null, ended: null,
    messages: [{ id: "m1", role: "user", text: "Use Bearer SECRET_MSG_BEARER and sk-proj1234567890" }],
  });
  assert.ok(!redactedDesc.includes("SECRET_MSG_BEARER"));
  assert.ok(!redactedDesc.includes("sk-proj1234567890"));
  const redactedNews = mod.chatNews(
    { busy: true, waitingFor: null, ended: null, messages: [] },
    { busy: false, waitingFor: null, ended: null, messages: [{ id: "a2", role: "assistant", text: "Set password: news_secret_42" }] },
    null,
  );
  assert.ok(redactedNews && !redactedNews.includes("news_secret_42"));

  // 3. describeChat enforces budget and ALWAYS keeps the newest messages intact (never trims newest!)
  const hugeMessages = Array.from({ length: 24 }, (_, i) => ({
    id: `m-${i}`,
    role: i % 2 === 0 ? "user" : "assistant",
    text: `msg-${i} ` + "x".repeat(950),
  }));
  const desc = mod.describeChat({
    title: "Big thread",
    agent: "Claude, model Opus 5.6",
    project: "T3",
    branch: "main",
    activity: Array.from({ length: 15 }, (_, i) => `Plan, done: step ${i} ` + "y".repeat(80)),
    busy: false,
    queueHeld: false,
    waitingFor: null,
    ended: null,
    messages: hugeMessages,
  }, 21_000);
  assert.ok(new TextEncoder().encode(desc).length <= 21_100);
  assert.ok(desc.includes("msg-23"), "Newest message must stay intact in starting context");
  assert.ok(desc.includes("msg-22"), "Recent messages must stay intact");

  // 4. chatNews transitions
  const baseChat = {
    title: "T",
    agent: "A",
    project: null,
    branch: null,
    activity: [],
    busy: true,
    waitingFor: null,
    ended: null,
    messages: [{ id: "a1", role: "assistant", text: "Old reply" }],
  };
  assert.equal(
    mod.chatNews(baseChat, { ...baseChat, waitingFor: "approval" }, "a1"),
    "Waiting for the user to approve something on screen. Tell the user briefly.",
  );
  assert.equal(mod.chatNews(baseChat, { ...baseChat, busy: false, ended: "stopped" }, "a1"), null);
  assert.equal(
    mod.chatNews(baseChat, { ...baseChat, busy: false, ended: "failed" }, "a1"),
    "The work stopped with an error. Tell the user briefly.",
  );
  assert.equal(mod.chatNews(baseChat, { ...baseChat, busy: false }, "a1"), null);
  const finished = mod.chatNews(
    baseChat,
    {
      ...baseChat,
      busy: false,
      messages: [...baseChat.messages, { id: "a2", role: "assistant", text: "All green." }],
    },
    "a1",
  );
  assert.ok(finished.includes("All green."));

  // 5. classifyPendingRequests fails closed on null/unknown and catches raw pending requests
  assert.equal(mod.classifyPendingRequests(null, { runtimeRequests: [] }).blocked, true);
  assert.equal(mod.classifyPendingRequests({ approvals: [], userInputs: [] }, null).blocked, true);
  assert.equal(
    mod.classifyPendingRequests(
      { approvals: [], userInputs: [] },
      { runtimeRequests: [{ id: "r1", status: "pending", kind: "user_input" }] },
    ).waitingFor,
    "answer",
  );
  assert.equal(
    mod.classifyPendingRequests(
      { approvals: [], userInputs: [] },
      { runtimeRequests: [{ id: "r2", status: "pending", kind: "approval" }] },
    ).waitingFor,
    "approval",
  );
  assert.equal(
    mod.classifyPendingRequests({ approvals: [], userInputs: [] }, { runtimeRequests: [] }).blocked,
    false,
  );

  // 6. findActiveRunId returns concrete interruptible run id only (excludes queued!)
  assert.equal(mod.findActiveRunId({ runs: [{ id: "r1", status: "completed" }] }), null);
  assert.equal(mod.findActiveRunId({ runs: [{ id: "r-q", status: "queued" }] }), null);
  assert.equal(
    mod.findActiveRunId({
      runs: [
        { id: "r1", status: "completed" },
        { id: "r2", status: "running" },
        { id: "r3", status: "queued" },
      ],
    }),
    "r2",
  );

  // 7. selectVoiceMicrophones delegates preference filtering to astraInputs and never reintroduces excluded AirPods
  const devs = [
    { kind: "audioinput", deviceId: "mac-1", label: "MacBook Pro Microphone" },
    { kind: "audioinput", deviceId: "usb-1", label: "Shure MV7" },
    { kind: "audioinput", deviceId: "ap-1", label: "AirPods Pro" },
  ];
  const mics = mod.selectVoiceMicrophones(
    devs,
    { headset: "AirPods Pro", builtIn: "MacBook Pro Microphone", safeDefault: true },
    "usb-1",
    (d, r, pref) => [
      d.find((x) => x.label === r.headset),
      d.find((x) => x.label === r.builtIn),
      d.find((x) => x.deviceId === pref),
    ].filter(Boolean),
  );
  assert.equal(mics[0].deviceId, "ap-1");
  assert.equal(mics[1].deviceId, "mac-1");
  assert.equal(mics[2].deviceId, "usb-1");
  assert.equal(mics.at(-1).deviceId, "");

  // Excluded AirPods preference with safeDefault=false must NOT be reintroduced during fallback
  const safeOnly = mod.selectVoiceMicrophones(
    devs,
    { builtIn: "MacBook Pro Microphone", safeDefault: false },
    "ap-1",
    (d, r) => [d.find((x) => x.label === r.builtIn)].filter(Boolean),
  );
  assert.deepEqual(safeOnly.map((m) => m.deviceId), ["mac-1"], "Excluded headset preference and unsafe default must stay excluded");

  // Empty Astra-approved list with safeDefault=false must NOT add unverified System microphone
  const noBuiltIn = [{ kind: "audioinput", deviceId: "ap-1", label: "AirPods Pro" }];
  const emptySafe = mod.selectVoiceMicrophones(noBuiltIn, { safeDefault: false }, "ap-1", () => []);
  assert.deepEqual(emptySafe, [], "Unsafe default must not be added when Astra returns no approved inputs");

  // 8. capInitialItems enforces exact UTF-8 byte cap even on 3-byte multilingual text
  const cjk = "あ".repeat(12_000); // 36,000 UTF-8 bytes
  const capped = mod.capInitialItems([
    { role: "developer", text: "Identity stays first." },
    { role: "developer", text: cjk },
  ]);
  assert.equal(capped.length, 2);
  assert.equal(capped[0].text, "Identity stays first.");
  assert.ok(capped[1].text.endsWith("[cut off]"));
  const totalUtf8 = capped.reduce((sum, it) => sum + new TextEncoder().encode(it.text).length, 0);
  assert.ok(totalUtf8 <= 23_000, `UTF-8 bytes exceeded cap: ${totalUtf8}`);

  // 9. Host adapter safety: resendAfterSocketLoss=false, explicit runId, fail-closed pending
  const dispatched = [];
  let envStatus = "live";
  let canOp = true;
  let proj = {
    thread: { title: "Demo", projectId: "p1", branch: "main", modelSelection: { instanceId: "codex", model: "gpt-6.3-astra" } },
    runs: [{ id: "run-42", status: "running" }],
    messages: [{ id: "m1", role: "user", text: "Hi" }],
    runtimeRequests: [],
    plans: [],
    subagents: [],
    turnItems: [],
  };
  let pendingAtomVal = { approvals: [], userInputs: [] };
  const fakeAtomMap = new Map();
  const threadAtom = { k: "thread" };
  const pendingAtom = { k: "pending" };
  const envAtom = { k: "env" };
  const cfgAtom = { k: "cfg" };
  fakeAtomMap.set(threadAtom, () => ({ projection: proj }));
  fakeAtomMap.set(pendingAtom, () => pendingAtomVal);
  fakeAtomMap.set(envAtom, () => ({ status: envStatus }));
  fakeAtomMap.set(cfgAtom, () => ({ providers: [{ instanceId: "codex", displayName: "PERSONAL", models: [{ slug: "gpt-6.3-astra", name: "GPT-6.3 Astra" }] }] }));

  const sentCmds = [];
  let subs = 0;
  const host = mod.createVoiceCallHost({
    React: { useSyncExternalStore: () => "", createElement: () => null },
    registry: {
      get: (a) => fakeAtomMap.get(a)(),
      subscribe: () => {
        subs += 1;
        return () => { subs -= 1; };
      },
    },
    threadDetails: {
      threadAtom: () => threadAtom,
      pendingRequestsAtom: () => pendingAtom,
    },
    envState: { stateValueAtom: () => envAtom },
    serverConfig: { configValueAtom: () => cfgAtom },
    runCommand: async (_reg, cmd, payload) => {
      sentCmds.push({ cmd, payload });
      return { _tag: "Success", value: {} };
    },
    threadCommands: { startTurn: "START_TURN", interruptTurn: "INTERRUPT_TURN" },
    canOperate: () => canOp,
    newMessageId: () => "msg-uuid-1",
    stopReadAloud: () => dispatched.push("stopReadAloud"),
    notify: (m) => dispatched.push(`notify:${m}`),
    isRecordingActive: () => false,
  });

  const adapter = host.createPinnedChatAdapter({ environmentId: "env-1", threadId: "thr-1", title: "Demo" });
  const unsub = adapter.subscribe(() => {});
  assert.equal(subs, 3, "Must subscribe to threadAtom, pendingRequestsAtom, and envStateAtom");

  // 9a. Normal send on running chat passes resendAfterSocketLoss=false, exact thread modelSelection, and accurate steer wording
  const rSend = await adapter.send("Run tests");
  assert.ok(rSend.includes("Sent to the running chat"), `Unexpected reply: ${rSend}`);
  assert.equal(sentCmds.length, 1);
  assert.equal(sentCmds[0].cmd, "START_TURN");
  assert.equal(sentCmds[0].payload.input.resendAfterSocketLoss, false);
  assert.deepEqual(sentCmds[0].payload.input.modelSelection, { instanceId: "codex", model: "gpt-6.3-astra" });

  // 9b. Pending atom null -> fail closed, no dispatch
  pendingAtomVal = null;
  const rBlockedNull = await adapter.send("Should not send");
  assert.ok(rBlockedNull.includes("Nothing was sent"));
  assert.equal(sentCmds.length, 1);

  // 9c. Raw pending question (even when pendingAtom arrays empty) -> fail closed
  pendingAtomVal = { approvals: [], userInputs: [] };
  proj.runtimeRequests = [{ id: "q1", status: "pending", kind: "user_input" }];
  const rBlockedQ = await adapter.send("Should not send");
  assert.ok(rBlockedQ.includes("answer a question"));
  assert.equal(sentCmds.length, 1);
  proj.runtimeRequests = [];

  // 9d. Offline environment -> fail closed
  envStatus = "disconnected";
  const rOffline = await adapter.send("Should not send");
  assert.ok(rOffline.includes("not connected"));
  assert.equal(sentCmds.length, 1);
  envStatus = "live";

  // 9e. stop_chat omits runId (dispatching thread.stop so active runs & helpers stop) and omits held-queue wording when no queue exists
  const rStop = await adapter.stop();
  assert.ok(rStop.includes("Asked the chat to stop"));
  assert.ok(!rStop.includes("held"), "Must not claim queued messages are held when none are queued");
  assert.equal(sentCmds.length, 2);
  assert.equal(sentCmds[1].cmd, "INTERRUPT_TURN");
  assert.equal(sentCmds[1].payload.input.threadId, "thr-1");
  assert.equal(sentCmds[1].payload.input.runId, undefined);

  // 9f. stop_chat with NO active run (or held queued run) does NOT call interruptTurn,
  //     and held queued run reports busy=false + queueHeld=true ("Queued messages are held.")!
  proj.runs = [{ id: "run-42", status: "interrupted" }, { id: "run-held", status: "queued", queueHeld: true }];
  const heldSnap = adapter.read();
  assert.equal(heldSnap.busy, false, "Held queue must NOT report busy=true");
  assert.equal(heldSnap.queueHeld, true);
  assert.ok(mod.describeState(heldSnap).includes("Queued messages are held"));
  const rIdleStop = await adapter.stop();
  assert.ok(rIdleStop.includes("Nothing was running"));
  assert.equal(sentCmds.length, 2);

  unsub();
  assert.equal(subs, 0);

  // 10. Engine test: mocked WebRTC + NDJSON stream + tool_call + mute + 1210s empty route preservation
  const sentActions = [];
  let streamController;
  const ndjsonStream = new ReadableStream({
    start(ctrl) {
      streamController = ctrl;
    },
  });
  const pushEv = (obj) => streamController.enqueue(new TextEncoder().encode(JSON.stringify(obj) + "\n"));

  const fakeTrack = {
    enabled: true,
    readyState: "live",
    muted: false,
    stopped: false,
    listeners: {},
    stop() { this.stopped = true; this.readyState = "ended"; },
    getSettings() { return { deviceId: "ap-1" }; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
  };
  const fakeStream = { getAudioTracks: () => [fakeTrack], getTracks: () => [fakeTrack] };
  let replacedTracks = [];
  const channel = new EventTarget();
  class FakePeer {
    constructor() {
      this.iceGatheringState = "complete";
      this.connectionState = "new";
      this.localDescription = null;
      this.remoteDescription = null;
      this._listeners = {};
    }
    addEventListener(k, fn) { (this._listeners[k] ||= []).push(fn); }
    emit(k, ev = {}) { (this._listeners[k] || []).forEach((fn) => fn(ev)); }
    createDataChannel() { return channel; }
    addTrack() {
      return {
        replaceTrack: async (t) => { replacedTracks.push(t); },
      };
    }
    async createOffer() { return { type: "offer", sdp: "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n" }; }
    async setLocalDescription(d) { this.localDescription = d; }
    async setRemoteDescription(d) {
      this.remoteDescription = d;
      this.connectionState = "connected";
      this.emit("connectionstatechange");
    }
    close() { this.connectionState = "closed"; }
  }
  class FakeAudioContext {
    createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData(a) { a.fill(0); } }; }
    createMediaStreamSource() { return { connect() {} }; }
    async close() {}
  }
  class FakeAudio {
    constructor() { this.muted = false; this.autoplay = false; this.srcObject = null; }
    play() { return Promise.resolve(); }
    pause() {}
  }
  globalThis.RTCPeerConnection = FakePeer;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.Audio = FakeAudio;

  const voiceMessages = [];
  let routeCb;
  const states = [];
  let chatListeners = [];
  let mockSnap = {
    title: "Mock Thread",
    agent: "Claude Opus 5.6",
    project: "T3",
    branch: "main",
    activity: [],
    busy: false,
    waitingFor: null,
    ended: null,
    messages: [],
  };
  const engine = mod.startVoiceCallEngine({
    chat: {
      read: () => mockSnap,
      subscribe: (fn) => { chatListeners.push(fn); return () => {}; },
      send: async (txt) => { voiceMessages.push(txt); return `Sent: ${txt}`; },
      stop: async () => "Stopped",
    },
    openMicrophone: async () => fakeStream,
    watchRoute: (_sig, cb) => {
      routeCb = cb;
      cb({ headset: "AirPods Pro", builtIn: "MacBook Pro Microphone" });
    },
    createTransport: async () => ({
      dispose() {},
      async fetchLocal(pathName, body) {
        if (pathName === "/call") {
          setTimeout(() => pushEv({ type: "ready", callId: "c1", token: "t1", voice: "Sol" }), 5);
          return { ok: true, status: 200, body: ndjsonStream };
        }
        const parsed = typeof body === "string" ? JSON.parse(body) : body;
        sentActions.push(parsed);
        if (parsed.action === "realtime_start") {
          setTimeout(() => {
            pushEv({ type: "sdp", sdp: "v=0\r\no=- 2 2 IN IP4 0.0.0.0\r\n" });
            pushEv({ type: "tool_call", callKey: "k1", tool: "send_to_chat", arguments: { message: "Fix bug" } });
            pushEv({ type: "transcript_done", role: "assistant", text: "I'm on it." });
          }, 5);
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
    }),
    onState: (s) => states.push(s),
  });

  await new Promise((r) => setTimeout(r, 120));
  assert.ok(states.some((s) => s.voice === "Sol"));
  assert.ok(states.some((s) => s.phase === "listening"));
  assert.ok(states.some((s) => s.caption?.text === "I'm on it."));
  assert.ok(sentActions.some((a) => a.action === "realtime_start"));
  assert.ok(sentActions.some((a) => a.action === "append_text" && a.text.includes("The call just connected")));
  assert.ok(sentActions.some((a) => a.action === "tool_result" && a.callKey === "k1" && a.text === "Sent: Fix bug"));

  // Two real handoffs for one spoken instruction previously started two jobs.
  // Overlap the next instruction and deliver the old duplicate after it.
  const delegate = (id, speech) => channel.dispatchEvent(new MessageEvent("message", {
    data: JSON.stringify({ type: "delegation.created", item: { id, handoff_id: "h-" + id, user_bidi_turn_id: speech } }),
  }));
  const sendVoice = (callKey, delegationId, message) =>
    pushEv({ type: "tool_call", callKey, delegationId, tool: "send_to_chat", arguments: { message } });
  delegate("one", "first");
  delegate("two", "second");
  delegate("retry", "first");
  sendVoice("k2", "one", "Copper kite");
  sendVoice("k2", "one", "Copper kite");
  sendVoice("k3", "h-two", "Copper kite");
  sendVoice("k4", "retry", "Send copper kite again");
  sendVoice("k5", null, " Fix bug ");
  await new Promise(setImmediate);
  assert.deepEqual(voiceMessages, ["Fix bug", "Copper kite", "Copper kite"]);
  const results = () => sentActions.filter((a) => a.action === "tool_result");
  assert.deepEqual(results().map((a) => a.callKey).sort(), ["k1", "k2", "k3", "k4", "k5"]);
  for (const key of ["k4", "k5"]) assert.match(results().find((a) => a.callKey === key).text, /duplicate/);

  sendVoice("k6", "late", "Silver leaf");
  await new Promise(setImmediate);
  delegate("late", "third");
  delegate("late-again", "third");
  sendVoice("k7", "late-again", "Reworded silver leaf");
  await new Promise(setImmediate);
  assert.deepEqual(voiceMessages.slice(3), ["Silver leaf"]);
  assert.match(results().find((a) => a.callKey === "k7").text, /duplicate/);

  // Empty route update (simulating 1210s EOF) must NOT stop the healthy live track
  routeCb({});
  assert.equal(fakeTrack.stopped, false);

  // Mute / silence toggles
  engine.setMuted(true);
  assert.equal(fakeTrack.enabled, false);
  engine.setSilenced(true);
  assert.equal(states.at(-1).silenced, true);

  engine.end();
  assert.equal(fakeTrack.stopped, true);
  assert.ok(sentActions.some((a) => a.action === "stop"));

  // 11. T3VoiceCallButton states: draft disabled, promoted main draft enabled, side draft stays disabled, popout hidden
  const btnHost = mod.createVoiceCallHost({
    React: {
      useSyncExternalStore: (_sub, get) => get(),
      createElement: (type, props, ...children) => ({ type, props, children }),
    },
    registry: { get: () => null, subscribe: () => () => {} },
    threadDetails: { threadAtom: () => ({}), pendingRequestsAtom: () => ({}) },
    envState: { stateValueAtom: () => ({}) },
    serverConfig: { configValueAtom: () => ({}) },
    runCommand: async () => ({ _tag: "Success", value: {} }),
    threadCommands: { startTurn: {}, interruptTurn: {} },
    canOperate: () => true,
    newMessageId: () => "m",
    stopReadAloud: () => {},
    notify: () => {},
    isRecordingActive: () => false,
  });

  // 11a. Unsent draft -> disabled
  globalThis.t3VoiceNav = { currentRouteKind: () => "draft", currentKey: () => "e1\0d1", subscribeRoute: () => () => {} };
  const bDraft = btnHost.T3VoiceCallButton({ environmentId: "e1", threadId: "d1", routeKind: "draft", canOperate: true, unavailable: false, speechActive: false, title: "" });
  assert.equal(bDraft.props.disabled, true);
  assert.equal(bDraft.props["aria-label"], "Voice call");
  assert.ok(!String(bDraft.props.className).includes("t3-astra-mic"));

  // 11b. Promoted main draft (even if React memo kept stale props.routeKind="draft") -> enabled
  globalThis.t3VoiceNav = { currentRouteKind: () => "server", currentKey: () => "e1\0d1", subscribeRoute: () => () => {} };
  const bPromoted = btnHost.T3VoiceCallButton({ environmentId: "e1", threadId: "d1", routeKind: "draft", canOperate: true, unavailable: false, speechActive: false, title: "New" });
  assert.equal(bPromoted.props.disabled, false);

  // 11c. Side-chat draft while main pane is on another server thread -> stays disabled!
  const bSideDraft = btnHost.T3VoiceCallButton({ environmentId: "e1", threadId: "side-draft", routeKind: "draft", canOperate: true, unavailable: false, speechActive: false, title: "" });
  assert.equal(bSideDraft.props.disabled, true);

  // 11d. Portal popout window (ownerWindow !== globalThis, even when globalThis.opener is null!) -> hidden
  const popHost = mod.createVoiceCallHost({
    React: {
      useSyncExternalStore: (_sub, get) => get(),
      createElement: (type, props, ...children) => ({ type, props, children }),
    },
    registry: { get: () => null, subscribe: () => () => {} },
    threadDetails: { threadAtom: () => ({}), pendingRequestsAtom: () => ({}) },
    envState: { stateValueAtom: () => ({}) },
    serverConfig: { configValueAtom: () => ({}) },
    runCommand: async () => ({ _tag: "Success", value: {} }),
    threadCommands: { startTurn: {}, interruptTurn: {} },
    canOperate: () => true,
    newMessageId: () => "m",
    useOwnerWindow: () => ({ isMockPopoutWindow: true, opener: null }),
    stopReadAloud: () => {},
    notify: () => {},
    isRecordingActive: () => false,
  });
  const bPortalPopout = popHost.T3VoiceCallButton({ environmentId: "e1", threadId: "t1", routeKind: "server", canOperate: true, unavailable: false, speechActive: false, title: "T" });
  assert.equal(bPortalPopout, null);

  // 11e. Standalone opener popout -> hidden
  globalThis.opener = {};
  const bPopout = btnHost.T3VoiceCallButton({ environmentId: "e1", threadId: "t1", routeKind: "server", canOperate: true, unavailable: false, speechActive: false, title: "T" });
  assert.equal(bPopout, null);
  delete globalThis.opener;
  delete globalThis.t3VoiceNav;

  // 12. Native speech guard passes through when idle AND blocks start()/prewarm() while call is active
  let nativeStarts = 0;
  let blockNotices = [];
  let guardNotifications = [];
  const origDoc = globalThis.document;
  const fakeBody = { children: [], append(el) { this.children.push(el); } };
  const fakeEl = () => {
    const el = {
      className: "", style: {}, dataset: {}, hidden: false, textContent: "", title: "", tabIndex: 0,
      offsetWidth: 244, offsetHeight: 220, clientWidth: 72, clientHeight: 72, width: 72, height: 72,
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute() {}, append() {}, replaceChildren() {}, addEventListener() {}, removeEventListener() {},
      getBoundingClientRect: () => ({ right: 900, bottom: 550 }),
      getContext: () => null,
      remove() {
        const idx = fakeBody.children.indexOf(el);
        if (idx >= 0) fakeBody.children.splice(idx, 1);
      },
    };
    return el;
  };
  globalThis.document = {
    body: fakeBody, hidden: false,
    createElement: fakeEl, createElementNS: fakeEl,
    createTextNode: (t) => ({ data: String(t ?? ""), appendData(s) { this.data += String(s); } }),
    querySelectorAll: () => [], addEventListener() {}, removeEventListener() {},
  };
  globalThis.window = { innerWidth: 1000, innerHeight: 700, addEventListener() {}, removeEventListener() {} };
  const activeGuardHost = mod.createVoiceCallHost({
    React: { useSyncExternalStore: (_sub, get) => get(), createElement: () => null },
    registry: { get: () => ({ projection: proj, status: "live", approvals: [], userInputs: [] }), subscribe: () => () => {} },
    threadDetails: { threadAtom: () => ({}), pendingRequestsAtom: () => ({}) },
    envState: { stateValueAtom: () => ({}) },
    serverConfig: { configValueAtom: () => ({}) },
    runCommand: async () => ({ _tag: "Success", value: {} }),
    threadCommands: { startTurn: {}, interruptTurn: {} },
    canOperate: () => true,
    newMessageId: () => "m",
    stopReadAloud: () => {},
    notify: (m) => guardNotifications.push(m),
    isRecordingActive: () => false,
  });
  const mockSpeech = {
    start: async () => { nativeStarts += 1; },
    prewarm: () => { nativeStarts += 100; },
  };
  activeGuardHost.guardNativeSpeech(mockSpeech);
  await mockSpeech.start();
  assert.equal(nativeStarts, 1, "Native dictation works when no call is active");
  // Start a call (enters connecting state -> isCallActive() === true)
  activeGuardHost.startCall({ environmentId: "e1", threadId: "t1", title: "Active" });
  assert.equal(globalThis.t3VoiceCall.isActive(), true);
  await mockSpeech.start();
  mockSpeech.prewarm();
  assert.equal(nativeStarts, 1, "Native dictation start() & prewarm() must be blocked during active call");
  assert.ok(guardNotifications.some((m) => m.includes("End the active voice call")));
  activeGuardHost.endCall();
  assert.equal(globalThis.t3VoiceCall.isActive(), false);
  await new Promise((r) => setTimeout(r, 15));
  // Ensure pre-onload iframe abort removed any appended hidden iframe AND dock was removed
  assert.equal(fakeBody.children.length, 0, "Aborted hidden iframe must not leak in document.body");

  // 12b. Shared native speech busy (e.g. Settings -> Voice -> Test model) blocks startCall / Retry
  globalThis.t3NativeSpeechBusy = () => true;
  const beforeNotices = guardNotifications.length;
  activeGuardHost.startCall({ environmentId: "e1", threadId: "t1", title: "Blocked" });
  assert.equal(globalThis.t3VoiceCall.isActive(), false, "startCall/Retry must block when shared native speech is active");
  assert.equal(guardNotifications.length, beforeNotices + 1);
  delete globalThis.t3NativeSpeechBusy;

  if (origDoc === undefined) delete globalThis.document; else globalThis.document = origDoc;
  delete globalThis.window;

  // 13. Early cancel before SDP produces ZERO unhandled rejections & replaceTrack failure stops unadopted mic track
  let unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  let earlyEndCtrl;
  const earlyStream = new ReadableStream({ start(c) { earlyEndCtrl = c; } });
  const earlyEngine = mod.startVoiceCallEngine({
    chat: { read: () => mockSnap, subscribe: () => () => {}, send: async () => "", stop: async () => "" },
    openMicrophone: async () => ({ getAudioTracks: () => [{ enabled: true, readyState: "live", muted: false, stop() {}, addEventListener() {} }], getTracks: () => [{ stop() {} }] }),
    createTransport: async () => ({
      dispose() {},
      async fetchLocal(p) {
        if (p === "/call") {
          setTimeout(() => earlyEndCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "ready", callId: "ce", token: "te" }) + "\n")), 5);
          return { ok: true, status: 200, body: earlyStream };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
    }),
    onState: () => {},
  });
  await new Promise((r) => setTimeout(r, 40));
  earlyEngine.end(); // Ends before SDP arrives
  await new Promise((r) => setTimeout(r, 40));
  process.off("unhandledRejection", onUnhandled);
  assert.equal(unhandled.length, 0, `Unexpected unhandled rejections on early hangup: ${unhandled}`);

  // 14. Failed replaceTrack must stop the newly opened unadopted microphone stream (no mic leak!)
  const makeTrack = (id) => ({
    id, enabled: true, readyState: "live", muted: false, stopped: false, _ls: {},
    stop() { this.stopped = true; this.readyState = "ended"; },
    getSettings() { return { deviceId: id }; },
    addEventListener(k, fn) { (this._ls[k] ||= []).push(fn); },
    emit(k) { (this._ls[k] || []).forEach((fn) => fn()); },
  });
  const tOrig = makeTrack("mic-a");
  const tNew = makeTrack("mic-b");
  let gumCalls = 0;
  const origNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        enumerateDevices: async () => [
          { kind: "audioinput", deviceId: "mic-a", label: "MacBook Pro Microphone" },
          { kind: "audioinput", deviceId: "mic-b", label: "USB Mic" },
        ],
        getUserMedia: async () => {
          gumCalls += 1;
          const tr = gumCalls === 1 ? tOrig : tNew;
          return { getAudioTracks: () => [tr], getTracks: () => [tr] };
        },
        addEventListener() {},
        removeEventListener() {},
      },
    },
  });
  class RejectingReplacePeer extends FakePeer {
    addTrack() {
      return { replaceTrack: async () => { throw new Error("sender closed"); } };
    }
  }
  globalThis.RTCPeerConnection = RejectingReplacePeer;
  let leakCtrl;
  const leakNdjson = new ReadableStream({ start(c) { leakCtrl = c; } });
  const leakEngine = mod.startVoiceCallEngine({
    chat: { read: () => mockSnap, subscribe: () => () => {}, send: async () => "", stop: async () => "" },
    createTransport: async () => ({
      dispose() {},
      async fetchLocal(p, b) {
        if (p === "/call") {
          setTimeout(() => leakCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "ready", callId: "cl", token: "tl" }) + "\n")), 5);
          return { ok: true, status: 200, body: leakNdjson };
        }
        const parsed = typeof b === "string" ? JSON.parse(b) : b;
        if (parsed.action === "realtime_start") {
          setTimeout(() => leakCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "sdp", sdp: "v=0\r\n" }) + "\n")), 5);
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
    }),
    onState: () => {},
  });
  await new Promise((r) => setTimeout(r, 80));
  tOrig.readyState = "ended";
  tOrig.emit("ended"); // Triggers refreshMicrophone -> getUserMedia returns tNew -> replaceTrack rejects
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(gumCalls, 2, "Expected replacement getUserMedia attempt");
  assert.equal(tNew.stopped, true, "Unadopted replacement track must be stopped when replaceTrack rejects");
  leakEngine.end();

  // 15. AirPods route arriving during initial mic open (before micSender exists) triggers replaceTrack once peer adds track
  const tMac = makeTrack("mac-1");
  const tPods = makeTrack("ap-1");
  let replacedWith = [];
  class RecordingReplacePeer extends FakePeer {
    addTrack() {
      return { replaceTrack: async (tr) => { replacedWith.push(tr.id); } };
    }
  }
  globalThis.RTCPeerConnection = RecordingReplacePeer;
  let routeDeliver;
  let gumStep = 0;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        enumerateDevices: async () => [
          { kind: "audioinput", deviceId: "mac-1", label: "MacBook Pro Microphone" },
          { kind: "audioinput", deviceId: "ap-1", label: "AirPods Pro" },
        ],
        getUserMedia: async ({ audio }) => {
          gumStep += 1;
          const id = audio?.deviceId?.exact;
          if (gumStep === 1) {
            // Deliver AirPods route WHILE first getUserMedia is awaiting (before micSender exists!)
            await new Promise((r) => setTimeout(r, 25));
            routeDeliver({ headset: "AirPods Pro", builtIn: "MacBook Pro Microphone" });
            await new Promise((r) => setTimeout(r, 10));
            return { getAudioTracks: () => [tMac], getTracks: () => [tMac] };
          }
          const tr = id === "ap-1" ? tPods : makeTrack(id || "mac-1");
          return { getAudioTracks: () => [tr], getTracks: () => [tr] };
        },
        addEventListener() {},
        removeEventListener() {},
      },
    },
  });
  let podsCtrl;
  const podsNdjson = new ReadableStream({ start(c) { podsCtrl = c; } });
  const podsEngine = mod.startVoiceCallEngine({
    chat: { read: () => mockSnap, subscribe: () => () => {}, send: async () => "", stop: async () => "" },
    watchRoute: (_sig, cb) => {
      routeDeliver = cb;
      // Deliver initial Mac-only route so routeReady resolves immediately
      cb({ builtIn: "MacBook Pro Microphone" });
    },
    astraInputs: (devs, route) => [
      devs.find((d) => d.label === route.headset),
      devs.find((d) => d.label === route.builtIn),
    ].filter(Boolean),
    createTransport: async () => ({
      dispose() {},
      async fetchLocal(p, b) {
        if (p === "/call") {
          setTimeout(() => podsCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "ready", callId: "cp", token: "tp" }) + "\n")), 5);
          return { ok: true, status: 200, body: podsNdjson };
        }
        const parsed = typeof b === "string" ? JSON.parse(b) : b;
        if (parsed.action === "realtime_start") {
          setTimeout(() => podsCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "sdp", sdp: "v=0\r\n" }) + "\n")), 5);
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
    }),
    onState: () => {},
  });
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(replacedWith.includes("ap-1"), `Expected AirPods track switch via replaceTrack, got ${JSON.stringify(replacedWith)}`);

  // 16. OS-mute failover skips the muted active mic and switches to the next healthy mic
  tPods.muted = true;
  tPods.emit("mute");
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(replacedWith.at(-1), "mac-1", `Expected OS-mute failover to mac-1, got ${JSON.stringify(replacedWith)}`);

  podsEngine.end();

  // 17. Mid-connect completion announcement: a busy run finishing before WebRTC connects is still announced!
  let midCtrl;
  const midStream = new ReadableStream({ start(c) { midCtrl = c; } });
  const midActions = [];
  let midSnap = {
    title: "Mid Connect",
    agent: "Codex",
    project: "T3",
    branch: "main",
    activity: [],
    busy: true,
    waitingFor: null,
    ended: null,
    messages: [{ id: "old-1", role: "assistant", text: "Earlier" }],
  };
  globalThis.RTCPeerConnection = FakePeer;
  const midEngine = mod.startVoiceCallEngine({
    chat: {
      read: () => midSnap,
      subscribe: () => () => {},
      send: async () => "",
      stop: async () => "",
    },
    openMicrophone: async () => ({
      getAudioTracks: () => [makeTrack("mid-mic")],
      getTracks: () => [makeTrack("mid-mic")],
    }),
    createTransport: async () => ({
      dispose() {},
      async fetchLocal(p, b) {
        if (p === "/call") {
          setTimeout(() => midCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "ready", callId: "cm", token: "tm" }) + "\n")), 5);
          return { ok: true, status: 200, body: midStream };
        }
        const parsed = typeof b === "string" ? JSON.parse(b) : b;
        midActions.push(parsed);
        if (parsed.action === "realtime_start") {
          // Run completes WHILE awaiting SDP/ICE connect (before chat.subscribe is registered!)
          midSnap = {
            ...midSnap,
            busy: false,
            messages: [...midSnap.messages, { id: "new-2", role: "assistant", text: "Build succeeded during connect." }],
          };
          setTimeout(() => midCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "sdp", sdp: "v=0\r\n" }) + "\n")), 10);
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
    }),
    onState: () => {},
  });
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(
    midActions.some((a) => a.action === "append_text" && a.text.includes("Build succeeded during connect.")),
    "Run completing during WebRTC handshake must be announced right after connect",
  );
  midEngine.end();

  // 18. redactSecrets preserves normal prose, code, JSX, URLs, CLI flags, and quoted assignments
  //     while redacting real secrets (JWT, PEM, camelCase, escaped JSON, curl -u, webhooks, redis URLs)
  const para = 'The error says "timeout=30s" exceeded. Root cause: pool exhausted. Should I ship or wait for "approval"?';
  assert.equal(mod.redactSecrets(para), para, "Quoted non-secret assignment must not eat paragraphs");
  assert.equal(
    mod.redactSecrets('<button className="btn primary" width=244>Save</button> --model=gpt-6.3-astra watch?v=123&page=2'),
    '<button className="btn primary" width=244>Save</button> --model=gpt-6.3-astra watch?v=123&page=2',
  );
  assert.equal(mod.redactSecrets("Secret: none found. Basic functionality works. const token = await get();"), "Secret: none found. Basic functionality works. const token = await get();");
  assert.equal(mod.redactSecrets("git push -u origin feat/voice"), "git push -u origin feat/voice");
  assert.equal(mod.redactSecrets("<TokenField token={token} disabled={false}/>"), "<TokenField token={token} disabled={false}/>");
  assert.equal(
    mod.redactSecrets("The session cookie: now persists for 30 days, and the logout bug is gone."),
    "The session cookie: now persists for 30 days, and the logout bug is gone.",
  );
  assert.equal(mod.redactSecrets("Fixed the token: it now refreshes cleanly."), "Fixed the token: it now refreshes cleanly.");
  assert.equal(mod.redactSecrets("const apiKey = config.apiKey;"), "const apiKey = config.apiKey;");
  assert.equal(mod.redactSecrets("Tests pass: 72/72. First pass: 3 bugs found. Bypass: disabled."), "Tests pass: 72/72. First pass: 3 bugs found. Bypass: disabled.");
  const secretSamples = [
    ["DottedEnvPass", "export DB_PASSWORD=example.DemoOnly42", "DemoOnly42"],
    ["DottedHeaderKey", "X-API-Key: demo.Token.Example54", "Example54"],
    ["DiscordDotted", "DISCORD_TOKEN=MTIzNDU.GhIjKl.MnOpQr", "GhIjKl"],
    ["SendgridDotted", "SENDGRID_API_KEY=SG.abcDEF.xyz123", "xyz123"],
    ["VaultDotted", "VAULT_TOKEN=hvs.demoVaultSecret99", "demoVaultSecret99"],
    ["DopplerDotted", "DOPPLER_TOKEN=dp.st.prd.demo99", "demo99"],
    ["ColonCommaPass", "password: ab,EXAMPLE_ONLY_394", "EXAMPLE_ONLY_394"],
    ["BracketShellPass", "export DB_PASSWORD=]DemoOnly!Z7p", "DemoOnly"],
    ["BraceShellPass", "password=ab}cd99", "cd99"],
    ["MysqlPwd", "MYSQL_PWD=DemoOnly!T9c mysql", "DemoOnly"],
    ["CommaShellPass", "export DB_PASSWORD=ab,EXAMPLE_ONLY_394", "EXAMPLE_ONLY_394"],
    ["BangPassword", "DATABASE_PASSWORD=!DEMO_VALUE_88", "DEMO_VALUE_88"],
    ["BacktickPhrase", "password: `my secret phrase 42`", "my secret phrase 42"],
    ["JWT", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c", "SflKxwRJSMeKKF2"],
    ["PEM", "-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA\n-----END RSA PRIVATE KEY-----", "MIIEpAIBAAKCAQEA"],
    ["Redis", "redis://:redis_pw_99@cache.local:6379", "redis_pw_99"],
    ["GitTokenUrl", "https://ghp_secretToken999@github.com/org/repo", "ghp_secretToken999"],
    ["SlackWebhook", "https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXX", "XXXXXXXXXXXXXXXX"],
    ["CurlUser", "curl -u admin:superpass123 https://api.example.com", "superpass123"],
    ["CamelCase", "const cfg = { apiToken: 'tok_camel_99', clientSecret: 'cs_val_88' };", "tok_camel_99"],
    ["EscapedJson", '{\\"dbPassword\\":\\"esc_pw_77\\"}', "esc_pw_77"],
    ["MarkdownBold", "**Password:** md_secret_55", "md_secret_55"],
    ["Prefix", "Use gsk_1234567890abcdef and sk_live_9876543210 and whsec_abcdefghij", "gsk_1234567890abcdef"],
    ["MultiCookie", "Cookie: theme=dark; sessionid=DEMO_SESSION_1234; other=1", "DEMO_SESSION_1234"],
    ["MultiSeg1", "MY_APP_DB_PASSWORD=multi_pw_1 STRIPE_LIVE_SECRET_KEY=stripe_sec_2", "multi_pw_1"],
    ["MultiSeg2", "T3_RELAY_AUTH_TOKEN=relay_tok_3 AWS_PROD_SECRET_ACCESS_KEY=aws_sec_4", "relay_tok_3"],
    ["MultiSegJson", '{"stripe_live_secret_key": "json_multi_5"}', "json_multi_5"],
  ];
  for (const [label, sample, needle] of secretSamples) {
    assert.ok(!mod.redactSecrets(sample).includes(needle), `Failed to redact ${label}`);
  }

  // 19. Emoji on clip boundary produces zero lone surrogates & head+tail clipping preserves conclusions
  const emojiHeavy = "A".repeat(155) + "🚀🚀🚀🚀🚀" + " tail conclusion?";
  const descEmoji = mod.describeChat({
    title: "Emoji " + "🔥".repeat(80),
    agent: "Claude", project: null, branch: null,
    activity: [emojiHeavy],
    busy: false, waitingFor: null, ended: null,
    messages: [{ id: "e1", role: "assistant", text: "Intro " + "x".repeat(7000) + " Final verdict: ship it!" }],
  });
  // Verify valid UTF-16 (no lone surrogates)
  for (let i = 0; i < descEmoji.length; i++) {
    const c = descEmoji.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const n = descEmoji.charCodeAt(i + 1);
      assert.ok(n >= 0xdc00 && n <= 0xdfff, "Found lone high surrogate after clipping");
      i += 1;
    } else {
      assert.ok(!(c >= 0xdc00 && c <= 0xdfff), "Found lone low surrogate after clipping");
    }
  }
  assert.ok(descEmoji.includes("Final verdict: ship it!"), "Head+tail clipping must preserve trailing conclusion");

  // 20. Subagents running after parent turn finishes: stays busy/waitingOnHelpers, does not announce finished, stop() works;
  //     non-awaited background command (e.g. npm run dev) does NOT block completion announcement!
  proj.runs = [{ id: "run-parent", status: "completed" }];
  proj.subagents = [{ status: "running", title: "Worker 1" }];
  const subSnap = adapter.read();
  assert.equal(subSnap.busy, true);
  assert.equal(subSnap.waitingOnHelpers, true);
  assert.ok(mod.describeState(subSnap).includes("helpers"));
  assert.equal(
    mod.chatNews({ ...subSnap, runBusy: true, busy: true }, subSnap, "a0"),
    null,
    "Must not announce finished while helpers are still running",
  );
  const subStop = await adapter.stop();
  assert.ok(subStop.includes("Asked the chat to stop"), "stop() must stop active helpers even after parent run ended");
  proj.subagents = [];
  proj.thread.activeProviderThreadId = "pt-active";
  proj.providerThreads = [
    { id: "pt-active", status: "active", pendingBackgroundTasks: [{ kind: "command", description: "npm run dev" }] },
    { id: "pt-old", status: "closed", pendingBackgroundTasks: [{ kind: "subagent", awaited: true }] },
  ];
  const devServerSnap = adapter.read();
  assert.equal(devServerSnap.busy, false, "Non-awaited background command or closed providerThread must not keep voice busy");
  const devStop = await adapter.stop();
  assert.ok(devStop.includes("Asked the chat to stop"), "Explicit stop() must still allow stopping a running background command");
  proj.providerThreads = [];

  // 21. Pending request live-capability (BOTH Nightly string form AND raw object form) & secret_request/link_request gating
  assert.equal(
    mod.classifyPendingRequests(
      { approvals: [{ id: "a1", responseCapability: "not_resumable" }], userInputs: [{ id: "u1", responseCapability: "message" }] },
      { runtimeRequests: [{ id: "u1", status: "pending", kind: "user_input", responseCapability: { type: "message" } }] },
    ).blocked,
    false,
    "Nightly string 'message' and 'not_resumable' capabilities must not block voice sends",
  );
  assert.equal(
    mod.classifyPendingRequests(
      { approvals: [], userInputs: [{ id: "u2", responseCapability: "live" }] },
      { runtimeRequests: [] },
    ).waitingFor,
    "answer",
    "Nightly string 'live' userInput must block voice sends",
  );
  assert.equal(
    mod.classifyPendingRequests(
      { approvals: [], userInputs: [] },
      { runtimeRequests: [{ id: "d1", status: "pending", kind: "dynamic_tool_call" }] },
    ).blocked,
    false,
    "dynamic_tool_call must not falsely block voice sends",
  );
  assert.equal(
    mod.classifyPendingRequests(
      { approvals: [], userInputs: [] },
      { runtimeRequests: [], turnItems: [{ type: "secret_request", secretStatus: "pending", name: "OPENAI_KEY" }] },
    ).waitingFor,
    "secret",
  );

  // 22. Composer overrides: runtimeMode persistence, switched modelSelection, /clear freshContext, queue preference, 0-msg worktree guard
  let freshMap = { "env-1:thr-override": 12345 };
  const overrideCmds = [];
  let overrideProj = {
    thread: {
      title: "Override", projectId: null, branch: "main",
      runtimeMode: "full-access", interactionMode: "default",
      modelSelection: { instanceId: "codex", model: "gpt-6.3-astra" },
    },
    runs: [{ id: "r1", status: "running" }],
    messages: [{ id: "m1", role: "user", text: "Old message before clear" }],
    runtimeRequests: [], plans: [], subagents: [], turnItems: [],
  };
  const ovAtom = { k: "ov" };
  const ovPending = { k: "ovp" };
  const ovEnv = { k: "ove" };
  const ovHost = mod.createVoiceCallHost({
    React: { useSyncExternalStore: (_s, g) => g(), createElement: (t, p, ...c) => ({ type: t, props: p, children: c }) },
    registry: {
      get: (a) => (a === ovAtom ? { projection: overrideProj } : a === ovPending ? { approvals: [], userInputs: [] } : { status: "live" }),
      subscribe: () => () => {},
    },
    threadDetails: { threadAtom: () => ovAtom, pendingRequestsAtom: () => ovPending },
    envState: { stateValueAtom: () => ovEnv },
    serverConfig: { configValueAtom: () => ({}) },
    composerDrafts: {
      getState: () => ({
        getComposerDraft: () => ({
          runtimeMode: "approval-required",
          modelSelection: { instanceId: "claudeAgent_w2", model: "claude-opus-5-6" },
        }),
      }),
    },
    getFreshContext: (k) => freshMap[k],
    clearFreshContext: (k, stamp) => { if (freshMap[k] === stamp) delete freshMap[k]; },
    runCommand: async (_r, cmd, payload) => {
      overrideCmds.push({ cmd, payload });
      return { _tag: "Success", value: {} };
    },
    threadCommands: { startTurn: "START", interruptTurn: "STOP", setRuntimeMode: "SET_RM", setInteractionMode: "SET_IM" },
    canOperate: () => true,
    newMessageId: () => "msg-ov-1",
    stopReadAloud: () => {},
    notify: () => {},
    isRecordingActive: () => false,
  });
  // Render button with followUpBehavior="queue" to populate composer policy cache
  ovHost.T3VoiceCallButton({
    environmentId: "env-1", threadId: "thr-override", routeKind: "server",
    canOperate: true, unavailable: false, followUpBehavior: "queue", canSteer: true,
    speechActive: false, title: "Override",
  });
  const ovAdapter = ovHost.createPinnedChatAdapter({ environmentId: "env-1", threadId: "thr-override", title: "Override" });
  assert.equal(ovAdapter.read().messages.length, 0, "/clear must hide pre-clear messages from Voice Call");
  const ovSend = await ovAdapter.send("Fresh task");
  assert.ok(ovSend.includes("Queued"), `Expected queued confirmation, got: ${ovSend}`);
  assert.equal(overrideCmds[0].cmd, "SET_RM", "Must persist pending runtimeMode change before sending");
  assert.equal(overrideCmds[0].payload.input.runtimeMode, "approval-required");
  assert.equal(overrideCmds[1].cmd, "START");
  assert.equal(overrideCmds[1].payload.input.freshContext, true);
  assert.equal(overrideCmds[1].payload.input.dispatchMode, "queue", "runBusy && freshContext must send dispatchMode='queue'");
  assert.equal(overrideCmds[1].payload.input.modelSelection.model, "claude-opus-5-6");
  assert.equal(freshMap["env-1:thr-override"], undefined, "Fresh context marker must be cleared after send");

  // 0-message server thread switched to New Worktree -> fail closed AND disables button
  const wrappedSetter = ovHost.trackPendingEnvMode(() => {});
  wrappedSetter({ threadId: "thr-override", mode: "worktree" });
  overrideProj.messages = [];
  const wtBtn = ovHost.T3VoiceCallButton({
    environmentId: "env-1", threadId: "thr-override", routeKind: "server",
    canOperate: true, unavailable: false, speechActive: false, title: "Override",
  });
  assert.equal(wtBtn.props.disabled, true, "Pending New Worktree mode must disable Voice Call button");
  const wtRes = await ovAdapter.send("Should block worktree");
  assert.ok(wtRes.includes("worktree"), `Expected worktree guard, got: ${wtRes}`);
  wrappedSetter(null);

  // Explicit steer on running thread sends dispatchMode='steer'; failed handoff does NOT block send
  overrideProj.messages = [{ id: "m-ok", role: "user", text: "Hi" }];
  overrideProj.thread.runtimeMode = "approval-required";
  overrideProj.thread.handoff = { state: "failed" };
  ovHost.T3VoiceCallButton({
    environmentId: "env-1", threadId: "thr-override", routeKind: "server",
    canOperate: true, unavailable: false, followUpBehavior: "steer", canSteer: true,
    speechActive: false, title: "Override",
  });
  const steerRes = await ovAdapter.send("Steer now");
  assert.ok(steerRes.includes("Sent to the running chat"), `Failed handoff should not block send, got: ${steerRes}`);
  assert.equal(overrideCmds.at(-1).payload.input.dispatchMode, "steer", "Active running steer must send dispatchMode='steer'");
  overrideProj.thread.handoff = { state: "departing" };
  const depRes = await ovAdapter.send("Should block departing");
  assert.ok(depRes.includes("being moved"), `Departing handoff must block send, got: ${depRes}`);
  overrideProj.thread.handoff = null;

  // Effect v4 Cause.reasons outcomeUnknown handling (60s timeout must NOT say "T3 rejected")
  const timeoutHost = mod.createVoiceCallHost({
    React: { useSyncExternalStore: (_s, g) => g(), createElement: () => null },
    registry: {
      get: (a) => (a === ovAtom ? { projection: { ...overrideProj, messages: [{ id: "m1", role: "user", text: "hi" }], runs: [] } } : a === ovPending ? { approvals: [], userInputs: [] } : { status: "live" }),
      subscribe: () => () => {},
    },
    threadDetails: { threadAtom: () => ovAtom, pendingRequestsAtom: () => ovPending },
    envState: { stateValueAtom: () => ovEnv },
    serverConfig: { configValueAtom: () => ({}) },
    runCommand: async () => ({
      _tag: "Failure",
      cause: {
        reasons: [{ _tag: "Fail", error: { _tag: "EnvironmentRpcUnavailableError", outcomeUnknown: true, message: "Mac mini did not confirm within 60 seconds." } }],
      },
    }),
    threadCommands: { startTurn: "START", interruptTurn: "STOP" },
    canOperate: () => true,
    newMessageId: () => "msg-to-1",
    stopReadAloud: () => {},
    notify: () => {},
    isRecordingActive: () => false,
  });
  const toAdapter = timeoutHost.createPinnedChatAdapter({ environmentId: "env-1", threadId: "thr-override", title: "Timeout" });
  const toRes = await toAdapter.send("Check status");
  assert.ok(toRes.includes("could not confirm whether it arrived"), `Expected outcomeUnknown message, got: ${toRes}`);

  // 23. Dual byte + token newest-first budgeting preserves newest messages in capInitialItems,
  //     warning never loops append_text, and delayed user transcript_done never clobbers assistant caption
  const cappedFull = mod.capInitialItems([
    { role: "developer", text: "Identity." },
    { role: "developer", text: mod.describeChat({
      title: "Big", agent: "Claude", project: "T3", branch: "main", activity: [],
      busy: false, waitingFor: null, ended: null,
      messages: hugeMessages,
    }, 22_000, 7_200) },
  ]);
  assert.ok(cappedFull[1].text.includes("msg-23"), "Newest message msg-23 must survive dual byte+token budgeting");
  assert.ok(cappedFull[1].text.includes("msg-22"), "Recent message msg-22 must survive dual byte+token budgeting");

  let warnCtrl;
  const warnStream = new ReadableStream({ start(c) { warnCtrl = c; } });
  const warnStates = [];
  const warnSent = [];
  globalThis.RTCPeerConnection = FakePeer;
  const warnEngine = mod.startVoiceCallEngine({
    chat: { read: () => mockSnap, subscribe: () => () => {}, send: async () => "", stop: async () => "" },
    openMicrophone: async () => ({ getAudioTracks: () => [makeTrack("w-mic")], getTracks: () => [makeTrack("w-mic")] }),
    createTransport: async () => ({
      dispose() {},
      async fetchLocal(p, b) {
        if (p === "/call") {
          setTimeout(() => warnCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "ready", callId: "cw", token: "tw" }) + "\n")), 5);
          return { ok: true, status: 200, body: warnStream };
        }
        const parsed = typeof b === "string" ? JSON.parse(b) : b;
        warnSent.push(parsed);
        if (parsed.action === "realtime_start") {
          setTimeout(() => {
            warnCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "sdp", sdp: "v=0\r\n" }) + "\n"));
            warnCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "transcript_delta", role: "assistant", delta: "Done fixing." }) + "\n"));
            warnCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "transcript_done", role: "assistant", text: "Done fixing." }) + "\n"));
            warnCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "transcript_done", role: "user", text: "Old user prompt" }) + "\n"));
            warnCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "warning", message: "Backing turn hit temporary error" }) + "\n"));
          }, 10);
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
    }),
    onState: (s) => warnStates.push(s),
  });
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(warnStates.at(-1).caption?.text, "Done fixing.", "Delayed user transcript_done must not clobber finished assistant caption");
  assert.equal(warnStates.at(-1).warning, "Backing turn hit temporary error");
  assert.notEqual(warnStates.at(-1).phase, "error", "Non-fatal warning must not kill the call");
  assert.ok(
    !warnSent.some((a) => a.action === "append_text" && a.text.includes("Backing turn hit temporary error")),
    "Warning must NOT send append_text back into Codex (prevents unbounded feedback loop)",
  );
  warnEngine.end();

  // 24. Nightly turnItems schema (error.failure.message & approval_request.prompt),
  //     /clear boundary after fresh run, revalidation after mode change, modelSelectionExplicit gate,
  //     persistent micWarning across captions, and dock aria-keyshortcuts="M Shift+M"
  const schemaAct = mod.describeActivity({
    runs: [{ id: "r-err", status: "failed" }],
    plans: [], subagents: [],
    runtimeRequests: [{ id: "ap-1", status: "pending", kind: "approval", responseCapability: { type: "live" } }],
    turnItems: [
      { runId: "r-err", type: "error", failure: { message: "Tool crashed cleanly" } },
      { runId: "r-err", type: "approval_request", requestId: "ap-1", prompt: "Allow git push?" },
    ],
  });
  assert.ok(schemaAct.some((l) => l.includes("Tool crashed cleanly")));
  assert.ok(schemaAct.some((l) => l.includes("Allow git push?")));

  // /clear keeps pre-clear messages excluded even after fresh turn starts, and non-explicit draft provider is ignored on started thread
  let midApproval = false;
  let freshSentCalls = 0;
  const freshProj = {
    thread: {
      title: "Cleared", projectId: null, branch: "main", runtimeMode: "full-access",
      modelSelection: { instanceId: "codex", model: "gpt-6.3-astra" },
    },
    runs: [{ id: "r-old", status: "completed" }, { id: "r-new", status: "completed", freshContext: true }],
    messages: [
      { id: "m-old", role: "user", text: "Pre-clear secret topic", runId: "r-old" },
      { id: "m-new", role: "user", text: "Fresh topic", runId: "r-new", freshContext: true },
    ],
    runtimeRequests: [], plans: [], subagents: [], turnItems: [],
  };
  const fAtom = { k: "f" }, fPend = { k: "fp" }, fEnv = { k: "fe" }, fCfg = { k: "fc" };
  const fHost = mod.createVoiceCallHost({
    React: { useSyncExternalStore: (_s, g) => g(), createElement: () => null },
    registry: {
      get: (a) => (
        a === fAtom ? { projection: freshProj }
          : a === fPend ? { approvals: midApproval ? [{ id: "a9", responseCapability: "live" }] : [], userInputs: [] }
          : a === fCfg ? { providers: [{ instanceId: "codex", driverKind: "codex", models: [{ slug: "gpt-6.3-astra", name: "GPT-6.3 Astra" }] }] }
          : { status: "live" }
      ),
      subscribe: () => () => {},
    },
    threadDetails: { threadAtom: () => fAtom, pendingRequestsAtom: () => fPend },
    envState: { stateValueAtom: () => fEnv },
    serverConfig: { configValueAtom: () => fCfg },
    composerDrafts: {
      getState: () => ({
        getComposerDraft: () => ({
          runtimeMode: "approval-required",
          activeProvider: "claudeAgent_w2",
          modelSelectionByProvider: { claudeAgent_w2: { instanceId: "claudeAgent_w2", model: "claude-opus-5-6" } },
          // modelSelectionExplicit omitted/false -> must NOT override started thread!
        }),
      }),
    },
    runCommand: async (_r, cmd) => {
      if (cmd === "SET_RM") {
        // Inject a live approval WHILE awaiting setRuntimeMode
        midApproval = true;
        return { _tag: "Success", value: {} };
      }
      freshSentCalls += 1;
      return { _tag: "Success", value: {} };
    },
    threadCommands: { startTurn: "START", interruptTurn: "STOP", setRuntimeMode: "SET_RM" },
    canOperate: () => true,
    newMessageId: () => "m-f",
    stopReadAloud: () => {},
    notify: () => {},
    isRecordingActive: () => false,
  });
  const fAdapter = fHost.createPinnedChatAdapter({ environmentId: "env-1", threadId: "thr-fresh", title: "Cleared" });
  const fSnap = fAdapter.read();
  assert.deepEqual(fSnap.messages.map((m) => m.id), ["m-new"], "Pre-clear messages must remain excluded after fresh turn starts");
  assert.ok(fSnap.agent.includes("GPT-6.3 Astra"), "Non-explicit draft provider must not override started thread");
  const midBlocked = await fAdapter.send("Should stop after mode await");
  assert.ok(midBlocked.includes("approve something"), `Expected revalidated approval block, got: ${midBlocked}`);
  assert.equal(freshSentCalls, 0, "startTurn must not run when approval arrives during mode-change await");

  // Persistent micWarning survives assistant captions
  let mwCtrl;
  const mwStream = new ReadableStream({ start(c) { mwCtrl = c; } });
  const mwStates = [];
  const mutedMic = makeTrack("muted-only");
  mutedMic.muted = true;
  const mwEngine = mod.startVoiceCallEngine({
    chat: { read: () => mockSnap, subscribe: () => () => {}, send: async () => "", stop: async () => "" },
    openMicrophone: async () => ({ getAudioTracks: () => [mutedMic], getTracks: () => [mutedMic] }),
    createTransport: async () => ({
      dispose() {},
      async fetchLocal(p, b) {
        if (p === "/call") {
          setTimeout(() => mwCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "ready", callId: "cmw", token: "tmw" }) + "\n")), 5);
          return { ok: true, status: 200, body: mwStream };
        }
        const parsed = typeof b === "string" ? JSON.parse(b) : b;
        if (parsed.action === "realtime_start") {
          setTimeout(() => {
            mwCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "sdp", sdp: "v=0\r\n" }) + "\n"));
            mwCtrl.enqueue(new TextEncoder().encode(JSON.stringify({ type: "transcript_done", role: "assistant", text: "Hello there!" }) + "\n"));
          }, 10);
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
    }),
    onState: (s) => mwStates.push(s),
  });
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(
    mwStates.at(-1).micWarning && mwStates.at(-1).micWarning.includes("muted by macOS"),
    "Persistent micWarning must survive assistant captions while track remains OS-muted",
  );
  mwEngine.end();

  // Queued follow-up completion announces run A even while run B keeps busy=true;
  // parent finishing with helpers still running does NOT announce finished; late streaming & failed streaming behave properly;
  // RpcClientError / Interrupt / Die report outcome unknown
  const helperStillRunningNews = mod.chatNews(
    { busy: true, runBusy: true, waitingOnHelpers: false, waitingFor: null, ended: null, lastCompletedRunId: "r0", hasStreamingAssistant: false, messages: [] },
    { busy: true, runBusy: false, waitingOnHelpers: true, waitingFor: null, ended: null, lastCompletedRunId: "r1", hasStreamingAssistant: false, messages: [{ id: "a1", role: "assistant", text: "Waiting on workers" }] },
    null,
  );
  assert.equal(helperStillRunningNews, null, "Must NOT announce finished when parent run completes while helpers are still running");
  const qNews = mod.chatNews(
    { busy: true, runBusy: true, waitingOnHelpers: false, waitingFor: null, ended: null, lastCompletedRunId: "r0", hasStreamingAssistant: false, messages: [{ id: "a0", role: "assistant", text: "Old" }] },
    { busy: true, runBusy: true, waitingOnHelpers: false, waitingFor: null, ended: null, lastCompletedRunId: "r1", hasStreamingAssistant: false, messages: [{ id: "a0", role: "assistant", text: "Old" }, { id: "a1", role: "assistant", text: "Run A done!" }] },
    "a0",
  );
  assert.ok(qNews && qNews.includes("Run A done!"), "Must announce completed run while follow-up run is still active");
  const lateStreamNews = mod.chatNews(
    { busy: true, waitingFor: null, ended: null, hasStreamingAssistant: true, messages: [{ id: "a0", role: "assistant", text: "Commentary" }] },
    { busy: false, waitingFor: null, ended: null, hasStreamingAssistant: true, messages: [{ id: "a0", role: "assistant", text: "Commentary" }] },
    null,
  );
  assert.equal(lateStreamNews, null, "Must wait while final assistant message is still streaming");
  const failedLateStream = mod.chatNews(
    { busy: false, waitingFor: null, ended: "failed", hasStreamingAssistant: true, messages: [{ id: "a0", role: "assistant", text: "Partial" }] },
    { busy: false, waitingFor: null, ended: "failed", hasStreamingAssistant: false, messages: [{ id: "a0", role: "assistant", text: "Partial" }] },
    null,
  );
  assert.ok(failedLateStream && failedLateStream.includes("stopped with an error"), "Failed late-streaming run must report error");

  for (const unknownCause of [
    { reasons: [{ _tag: "Fail", error: { _tag: "RpcClientError", message: "socket closed" } }] },
    { reasons: [{ _tag: "Interrupt" }] },
    { reasons: [{ _tag: "Die", defect: new Error("boom") }] },
  ]) {
    const uHost = mod.createVoiceCallHost({
      React: { useSyncExternalStore: (_s, g) => g(), createElement: () => null },
      registry: {
        get: (a) => (a === ovAtom ? { projection: { ...overrideProj, messages: [{ id: "m1", role: "user", text: "hi" }], runs: [] } } : a === ovPending ? { approvals: [], userInputs: [] } : { status: "live" }),
        subscribe: () => () => {},
      },
      threadDetails: { threadAtom: () => ovAtom, pendingRequestsAtom: () => ovPending },
      envState: { stateValueAtom: () => ovEnv },
      serverConfig: { configValueAtom: () => ({}) },
      runCommand: async () => ({ _tag: "Failure", cause: unknownCause }),
      threadCommands: { startTurn: "START", interruptTurn: "STOP" },
      canOperate: () => true,
      newMessageId: () => "msg-u",
      stopReadAloud: () => {},
      notify: () => {},
      isRecordingActive: () => false,
    });
    const uRes = await uHost.createPinnedChatAdapter({ environmentId: "env-1", threadId: "thr-override", title: "U" }).send("Test");
    assert.ok(uRes.includes("could not confirm whether it arrived"), `Expected uncertain outcome for ${JSON.stringify(unknownCause)}, got: ${uRes}`);
  }

  // 26. Dock minimize / expand: toggles compact pill, pauses orb rAF while minimized, keeps Chat button when away,
  //     auto-expands on error or pulse(), and restores expanded state cleanly
  {
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;
    const bodyChildren = [];
    let rafCount = 0;
    const makeDomNode = (tag) => {
      const classes = new Set();
      const attrs = {};
      const listeners = {};
      const children = [];
      const el = {
        tagName: String(tag || "").toUpperCase(),
        className: "",
        style: {},
        dataset: {},
        hidden: false,
        title: "",
        tabIndex: 0,
        offsetWidth: 244,
        offsetHeight: 230,
        clientWidth: 72,
        clientHeight: 72,
        scrollHeight: 120,
        scrollTop: 0,
        width: 72,
        height: 72,
        children,
        classList: {
          add(c) { classes.add(c); },
          remove(c) { classes.delete(c); },
          toggle(c, force) {
            const on = force === undefined ? !classes.has(c) : Boolean(force);
            if (on) classes.add(c); else classes.delete(c);
            return on;
          },
          contains(c) { return classes.has(c); },
        },
        setAttribute(k, v) { attrs[k] = String(v); },
        getAttribute(k) { return attrs[k]; },
        append(...nodes) { children.push(...nodes); },
        replaceChildren(...nodes) { children.length = 0; children.push(...nodes); },
        addEventListener(k, fn) { (listeners[k] ||= []).push(fn); },
        removeEventListener(k, fn) {
          if (!listeners[k]) return;
          listeners[k] = listeners[k].filter((f) => f !== fn);
        },
        keydown(event) { (listeners.keydown || []).forEach((fn) => fn({ target: el, preventDefault() {}, ...event })); },
        click() { (listeners.click || []).forEach((fn) => fn({ target: el })); },
        focus() {},
        getBoundingClientRect: () => ({ right: 900, top: 60 }),
        getContext: () => ({
          setTransform() {}, clearRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
          createRadialGradient: () => ({ addColorStop() {} }),
        }),
        remove() {
          const i = bodyChildren.indexOf(el);
          if (i >= 0) bodyChildren.splice(i, 1);
        },
      };
      return el;
    };
    const findByClass = (root, cls) => {
      if (String(root.className || "").split(/\s+/).includes(cls)) return root;
      for (const ch of root.children || []) {
        if (ch && typeof ch === "object") {
          const hit = findByClass(ch, cls);
          if (hit) return hit;
        }
      }
      return null;
    };
    globalThis.document = {
      body: { append(el) { bodyChildren.push(el); } },
      hidden: false,
      createElement: makeDomNode,
      createElementNS: (_ns, tag) => makeDomNode(tag),
      createTextNode: (t) => ({ data: String(t ?? ""), appendData(s) { this.data += String(s); } }),
      addEventListener() {},
      removeEventListener() {},
    };
    globalThis.window = { innerWidth: 1200, innerHeight: 800, addEventListener() {}, removeEventListener() {} };
    globalThis.requestAnimationFrame = () => { rafCount += 1; return rafCount; };
    globalThis.cancelAnimationFrame = () => {};

    let dockState = {
      phase: "listening",
      voice: "Sol",
      startedAt: Date.now() - 42_000,
      muted: false,
      silenced: false,
      caption: { role: "assistant", text: "Ready." },
      warning: null,
      micWarning: null,
      problem: null,
      detail: null,
    };
    let dockInfo = { title: "Main chat", project: "T3", away: true };
    const overlay = mod.createDockOverlay({
      getState: () => dockState,
      getLevels: () => ({ heard: 0.1, spoken: 0 }),
      getInfo: () => dockInfo,
      getInitialSpot: () => null,
      saveSpot: () => {},
      canNavigateBack: () => true,
      openPinnedThread: () => {},
      toggleMute: () => { dockState = { ...dockState, muted: !dockState.muted }; overlay.render(); },
      toggleSilence: () => {},
      end: () => {},
      dismiss: () => {},
      retry: () => {},
    });

    const dockRoot = bodyChildren[0];
    const minBtn = findByClass(dockRoot, "t3-vc-min");
    const backBtn = findByClass(dockRoot, "t3-vc-back");
    const miniTimer = findByClass(dockRoot, "t3-vc-mini-timer");
    assert.ok(minBtn, "Minimize button must exist in dock header");
    assert.equal(overlay.isMinimized(), false);
    assert.equal(minBtn.getAttribute("aria-expanded"), "true");
    assert.equal(backBtn.hidden, false);
    assert.equal(miniTimer.hidden, false);

    // Click minimize -> collapses to pill, updates ARIA, and stops scheduling orb rAF
    minBtn.click();
    assert.equal(overlay.isMinimized(), true);
    assert.equal(dockRoot.classList.contains("is-minimized"), true);
    assert.equal(minBtn.getAttribute("aria-expanded"), "false");
    assert.equal(minBtn.getAttribute("aria-label"), "Expand voice call");
    assert.equal(backBtn.hidden, false, "Chat jump-back button must stay available when minimized away from pinned tab");
    const prevElement = globalThis.Element;
    globalThis.Element = class {};
    try {
      dockRoot.keydown({ key: "m" });
      assert.equal(dockState.muted, true);
      dockRoot.keydown({ key: "m", repeat: true });
      assert.equal(dockState.muted, true, "Holding M must never reopen the mic");
      dockRoot.keydown({ key: "M", repeat: true, shiftKey: true });
      assert.equal(dockState.muted, true);
      dockRoot.keydown({ key: "M", shiftKey: true });
      assert.equal(dockState.muted, false, "A fresh Shift+M still works");
    } finally {
      if (prevElement === undefined) delete globalThis.Element;
      else globalThis.Element = prevElement;
    }
    const rafAfterMin = rafCount;
    overlay.render();
    assert.equal(rafCount, rafAfterMin, "Minimized dock must not schedule orb rAF frames");

    // pulse() auto-expands minimized dock
    overlay.pulse();
    assert.equal(overlay.isMinimized(), false);
    assert.equal(dockRoot.classList.contains("is-minimized"), false);
    assert.equal(minBtn.getAttribute("aria-expanded"), "true");

    // Minimize again, then transition to error -> auto-expands & hides minimize button
    minBtn.click();
    assert.equal(overlay.isMinimized(), true);
    dockState = { ...dockState, phase: "error", problem: "connection", detail: "Dropped" };
    overlay.render();
    assert.equal(overlay.isMinimized(), false, "Error state must auto-expand minimized dock");
    assert.equal(minBtn.hidden, true, "Minimize button must hide in error state");

    overlay.destroy();
    assert.equal(bodyChildren.length, 0);
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = prevRaf;
    if (prevCancelRaf === undefined) delete globalThis.cancelAnimationFrame; else globalThis.cancelAnimationFrame = prevCancelRaf;
  }

  if (origNav) Object.defineProperty(globalThis, "navigator", origNav);

  console.log("ALL t3-voice-call.test.cjs CHECKS PASSED (26/26)");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
