"""Read-only Smart Settle preview for a local T3 Nightly profile."""
import hashlib
import json
import sqlite3
import tempfile
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

HOME = Path.home() / ".t3"
DATA = HOME / "userdata"
TEMPLATE = Path(__file__).with_name("smart_settle.html")

# A fork has a sidebar row, even when its source thread is still open.
OPEN = """
SELECT t.thread_id, t.project_id, t.title, t.payload_json,
       CASE WHEN p.workspace_root LIKE '%/.t3/scratch' THEN 'No project' ELSE p.title END AS project
FROM orchestration_v2_projection_threads t
LEFT JOIN projection_projects p ON p.project_id=t.project_id
WHERE t.deleted_at IS NULL AND t.archived_at IS NULL
  AND json_extract(t.payload_json,'$.settledOverride') IS NOT 'settled'
  AND json_extract(t.payload_json,'$.lineage.relationshipToParent') IS NOT 'subagent'
  AND json_extract(t.payload_json,'$.lineage.sideChat') IS NOT 1
  AND json_extract(t.payload_json,'$.lineage.workflowStep') IS NOT 1
"""
# Only match an answer on the newest run. A new failed or queued run must
# never inherit an earlier success. Exclude explicit idle maintenance only.
LATEST = """
SELECT r.run_id, r.status, r.requested_at, r.completed_at,
       json_extract(r.payload_json,'$.startedAt') AS started,
       json_extract(r.payload_json,'$.permissionDenied') AS denied,
       i.status AS answer_status, json_extract(i.payload_json,'$.phase') AS phase,
       json_extract(i.payload_json,'$.streaming') AS writing,
       i.updated_at AS answer_at, m.message_id, m.streaming, m.updated_at AS message_at
FROM orchestration_v2_projection_runs r
LEFT JOIN orchestration_v2_projection_turn_items i ON i.turn_item_id=(
    SELECT turn_item_id FROM orchestration_v2_projection_turn_items
    WHERE run_id=r.run_id AND thread_id=r.thread_id AND type='assistant_message'
    ORDER BY ordinal DESC LIMIT 1)
LEFT JOIN orchestration_v2_projection_messages m
  ON m.message_id=json_extract(i.payload_json,'$.messageId')
  AND m.thread_id=r.thread_id AND m.run_id=r.run_id AND m.role='assistant'
WHERE r.thread_id=?1 AND NOT (r.status='completed' AND EXISTS (
    SELECT 1 FROM orchestration_v2_projection_messages p
    WHERE p.message_id=json_extract(r.payload_json,'$.userMessageId') AND p.role='user'
    AND json_extract(p.payload_json,'$.idleCompaction') IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM orchestration_v2_projection_turn_items c
        WHERE c.run_id=r.run_id AND c.type='compaction' AND c.status='failed'))
ORDER BY r.ordinal DESC, r.run_id DESC LIMIT 1
"""
# Count authored messages, not turns, delegated completions or notifications.
MESSAGES = """
SELECT MAX(updated_at) AS last_prompt, COUNT(*) FILTER (WHERE
    json_extract(payload_json,'$.createdBy')='user'
    AND json_extract(payload_json,'$.creationSource') IN ('web','mobile')
    AND json_extract(payload_json,'$.notification') IS NULL
    AND json_extract(payload_json,'$.delegatedCompletion') IS NULL
    AND json_extract(payload_json,'$.senderThreadId') IS NULL
    AND json_extract(payload_json,'$.linkedSender') IS NULL
    AND json_extract(payload_json,'$.scheduledTaskId') IS NULL) AS prompts
FROM orchestration_v2_projection_messages
WHERE thread_id=?1 AND role='user' AND json_extract(payload_json,'$.idleCompaction') IS NULL
"""
# Keep the indexed predicates for shell work. Old todo lists are not pending work.
BLOCKERS = """
SELECT
 EXISTS (SELECT 1 FROM orchestration_v2_projection_runs WHERE thread_id=?1
    AND status NOT IN ('completed','interrupted','failed','cancelled','rolled_back')) AS busy,
 EXISTS (SELECT 1 FROM orchestration_v2_projection_runtime_requests
    WHERE thread_id=?1 AND status='pending') OR
 EXISTS (SELECT 1 FROM orchestration_v2_projection_turn_items
    WHERE thread_id=?1 AND type='link_request' AND status='waiting') OR
 EXISTS (SELECT 1 FROM orchestration_v2_projection_plans
    WHERE thread_id=?1 AND kind='proposed_plan' AND status='active') AS needs_input,
 EXISTS (SELECT 1 FROM orchestration_v2_projection_subagents WHERE thread_id=?1 AND
    (status NOT IN ('completed','interrupted','failed','cancelled')
     OR completion_delivery_state IN ('claimed','pending')
     OR (origin='app_owned' AND COALESCE(completion_delivery_state,'') NOT IN
         ('delivered','acknowledged','disposed')))) AS delegates,
 EXISTS (SELECT 1 FROM orchestration_v2_projection_turn_items i
    LEFT JOIN orchestration_v2_projection_runs r ON r.run_id=i.run_id
    WHERE i.thread_id=?1 AND i.type IN ('command_execution','dynamic_tool','subagent')
      AND i.status NOT IN ('completed','interrupted','failed','cancelled')
      AND (i.run_id IS NULL OR r.status <> 'rolled_back')) OR
 EXISTS (SELECT 1 FROM orchestration_v2_projection_provider_threads WHERE thread_id=?1
    AND (json_array_length(payload_json,'$.pendingBackgroundTasks')>0 OR
      (json_extract(payload_json,'$.goal') IS NOT NULL AND
       json_extract(payload_json,'$.goal.status') IS NOT 'complete'))) AS background,
 EXISTS (SELECT 1 FROM scheduled_tasks WHERE thread_id=?1 AND enabled=1) AS scheduled,
 (SELECT CASE WHEN status='idle' AND json_type(payload_json,'$.pendingBackgroundTasks')='array'
         THEN 1 ELSE 0 END FROM orchestration_v2_projection_provider_threads
    WHERE thread_id=?1 AND provider_thread_id=?2) AS tasks_known
"""


def millis(value):
    if isinstance(value, int) and not isinstance(value, bool) and value > 0:
        return value
    if isinstance(value, str):
        try:
            stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if stamp.tzinfo:
                return round(stamp.timestamp() * 1000)
        except ValueError:
            pass
    return None


def evaluate(thread, run, work, prompts, event, days, now):
    """Return the first recorded blocker, or an upper bound for the preview."""
    def hold(reason):
        return dict(state="protected", reason=reason)

    def unknown(reason):
        return dict(state="unknown", reason=reason)

    if thread.get("settledOverride") == "active":
        return hold("Explicitly kept active")
    if any(thread.get(k) is not None for k in ("pinnedAt", "group", "activeOrderKey", "activeOrderAt")):
        return hold("Pinned, grouped or manually ordered")
    if thread.get("autoSettleDisabledAt") or days is None:
        return hold("Auto-settle disabled")
    if thread.get("settledOverride") is not None or thread.get("settledAt"):
        return unknown("Unclear sidebar state")
    if thread.get("snoozedUntil") and not millis(thread["snoozedUntil"]):
        return unknown("Snooze time missing")
    if work["busy"] or work["delegates"] or work["background"] or work["scheduled"]:
        return hold("Work, delivery or scheduled task pending")
    if work["needs_input"] or thread.get("guestShare"):
        return hold("Request, proposed plan or shared chat")
    if not isinstance(thread.get("pullRequests"), list):
        return unknown("Pull request state unavailable")
    if thread.get("limitRecovery") or thread.get("handoff"):
        return hold("Recovery or handoff")
    if thread.get("pullRequests") or thread.get("linkedPullRequest") or thread.get("branchPullRequest"):
        return hold("Linked pull request")
    if not run:
        return unknown("No run on record")
    if run["status"] != "completed" or run["denied"]:
        return hold("Latest run interrupted, unsuccessful or denied")
    end = millis(run["completed_at"])
    seen = millis(thread.get("lastVisitedAt"))
    if not end or not seen:
        return unknown("No completion or visit record")
    if seen < end:
        return hold("Latest result not marked read")
    if not prompts["prompts"]:
        return hold("No direct messages from you")
    if not run["message_id"] or run["phase"] != "final_answer":
        return unknown("No explicit final reply on this run")
    if run["answer_status"] != "completed" or run["streaming"] != 0 or run["writing"] != 0:
        return unknown("Reply not confirmed complete")
    final = [millis(run[key]) for key in ("answer_at", "message_at")]
    if None in final:
        return unknown("Missing reply timestamp")
    if seen < max(final):
        return hold("Reply updated since the recorded visit")
    if not work["tasks_known"]:
        return unknown("Background status unavailable")
    opened = millis((thread.get("opens") or {}).get("openedAt"))
    if not opened:
        return unknown("No recorded open time")
    # lastVisitedAt is a content watermark. It cannot time a departure.
    times = [run["requested_at"], run["started"], prompts["last_prompt"], event,
             thread.get("lastSnoozeWakeAt"), thread.get("snoozedUntil"), thread.get("lastResultAt")]
    clocks = [millis(x) for x in times if x is not None]
    if None in clocks or not prompts["last_prompt"] or not run["requested_at"] or not run["started"]:
        return unknown("Incomplete activity timing")
    if millis(prompts["last_prompt"]) > end:
        return hold("Newer message after the run")
    quiet = now - max(end, opened, *final, *clocks)
    if quiet < 0 or seen > now:
        return unknown("Inconsistent timing")
    return dict(state="match", minutes=quiet // 60000, approximate=not event)


def snapshot(db, settings, now):
    db.row_factory = sqlite3.Row
    visits = dict(db.execute("""SELECT stream_id, MAX(occurred_at) FROM orchestration_events
                             WHERE event_type='thread.visit-recorded' GROUP BY stream_id"""))
    result = []
    for row in db.execute(OPEN):
        key = row["thread_id"]
        thread = json.loads(row["payload_json"])
        if (millis(thread.get("snoozedUntil")) or 0) > now:
            continue
        override = settings.get("projectSettingsOverrides", {}).get(row["project_id"], {})
        days = override.get("sidebarAutoSettleAfterDays", settings.get("sidebarAutoSettleAfterDays"))
        run = db.execute(LATEST, (key,)).fetchone()
        work = db.execute(BLOCKERS, (key, thread.get("activeProviderThreadId"))).fetchone()
        prompts = db.execute(MESSAGES, (key,)).fetchone()
        decision = evaluate(thread, run, work, prompts, visits.get(key), days, now)
        if decision["state"] == "match":
            identity = [key, run["run_id"], run["message_id"], run["answer_at"], run["message_at"]]
            decision["version"] = hashlib.sha256(json.dumps(identity).encode()).hexdigest()[:32]
        result.append(dict(title=row["title"] or "Untitled chat", project=row["project"] or "No project",
                           fork=(thread.get("lineage") or {}).get("relationshipToParent") == "fork",
                           count=prompts["prompts"], **decision))
    return result


def read_profile(profile=DATA):
    settings = json.loads((profile / "settings.json").read_text())
    uri = (profile / "statev2.sqlite").resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        now = datetime.now(timezone.utc)
        rows = snapshot(db, settings, round(now.timestamp() * 1000))
    return dict(asOf=now.astimezone().strftime("%b %d · %I:%M %p %Z"), rows=rows)


def render(data):
    # Never interpolate a title as executable HTML or JavaScript.
    encoded = json.dumps(data, ensure_ascii=True).replace("<", r"\u003c")
    return TEMPLATE.read_text().replace("<!--SNAPSHOT-->", encoded)


if __name__ == "__main__":
    page = render(read_profile())
    folder = Path(tempfile.mkdtemp(prefix="smart-settle-", dir=HOME))
    output = folder / "preview.html"
    with output.open("x") as f:
        output.chmod(0o600)
        f.write(page)
    print(output)
