// Runs inside T3's EnvironmentCommands.dispatchMessage after attachment upload,
// before the original message is submitted (or retried after a socket loss).
function* t3CodexHandoff(command, config, projection, interrupt, exit, sleep) {
  const { threadId, modelSelection, deliveryIntent, dispatchMode } = command;
  if (command.createdBy !== "user" || command.type !== "message.dispatch" ||
      dispatchMode?.type !== "start_immediately" || !modelSelection ||
      !["auto", "steer", "restart"].includes(deliveryIntent) ||
      command.freshContext || command.idleCompaction || command.manualContinuationOfRunId) return command;

  // A missing projection (e.g. during reconnect) must not prevent a native send.
  const initial = yield* exit(config());
  if (initial._tag === "Failure") return command;
  const providers = initial.value.providers;
  const codex = id => providers.find(p => p.instanceId === id && p.driver === "codex");
  const target = codex(modelSelection.instanceId);
  if (!target?.enabled || target.availability === "unavailable" ||
      target.auth?.status === "unauthenticated") return command;

  // The picker's saved selection can already point at the new account.
  // Check the actual run on the selected host, never the currently visible tab.
  const read = () => projection(threadId, { fields: ["runs"] });
  const snapshot = yield* exit(read());
  if (snapshot._tag === "Failure") return command;
  const run = snapshot.value.runs.findLast(r => r.status === "running");
  if (!run?.id || run.threadId !== threadId || run.providerInstanceId === target.instanceId ||
      !codex(run.providerInstanceId)) return command;

  // Interrupt only this run. thread.stop and holdQueue also stop unrelated work.
  const result = yield* exit(interrupt({
    type: "run.interrupt", commandId: command.commandId + ":codex-handoff",
    threadId, runId: run.id, reason: "Switching Codex accounts"
  }));
  const stillRunning = function* () {
    return (yield* read()).runs.some(r => r.id === run.id &&
      ["preparing", "starting", "running", "waiting"].includes(r.status));
  };
  if (result._tag === "Failure") {
    // It may have finished naturally between the read and the interrupt.
    if (yield* stillRunning()) return yield* result;
  } else {
    for (const ms of [40, 80, 160, 320, 640, 1000]) {
      if (!(yield* stillRunning())) break;
      yield* sleep(ms);
    }
  }

  // Without a steering intent T3 uses its normal next-turn handoff. It waits
  // for the source writer to close, or queues if interruption is still pending.
  const { deliveryIntent: ignored, ...next } = command;
  return next;
}
