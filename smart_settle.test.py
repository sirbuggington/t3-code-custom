import json
import sqlite3
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import smart_settle as preview

HOUR = 3_600_000
END = 1_800_000_000_000
PROFILE = {"sidebarAutoSettleAfterDays": 2}


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript("""
        CREATE TABLE projection_projects(project_id, title, workspace_root);
        CREATE TABLE scheduled_tasks(thread_id, enabled);
        CREATE TABLE orchestration_events(stream_id, event_type, occurred_at);
        CREATE TABLE orchestration_v2_projection_threads(
             thread_id, project_id, title, payload_json, deleted_at, archived_at);
        CREATE TABLE orchestration_v2_projection_runs(
             run_id, thread_id, status, requested_at, completed_at, ordinal, payload_json);
        CREATE TABLE orchestration_v2_projection_turn_items(
             turn_item_id, thread_id, run_id, type, status, ordinal, updated_at, payload_json);
        CREATE TABLE orchestration_v2_projection_messages(
             message_id, thread_id, run_id, role, updated_at, streaming, payload_json);
        CREATE TABLE orchestration_v2_projection_runtime_requests(thread_id, status);
        CREATE TABLE orchestration_v2_projection_plans(thread_id, kind, status);
        CREATE TABLE orchestration_v2_projection_subagents(thread_id, status, origin, completion_delivery_state);
        CREATE TABLE orchestration_v2_projection_provider_threads(thread_id, provider_thread_id, status, payload_json);
        INSERT INTO orchestration_v2_projection_provider_threads VALUES
          ('chat','provider','idle','{"pendingBackgroundTasks":[]}');
        """)
        self.shell()
        self.db.execute("INSERT INTO orchestration_v2_projection_runs VALUES ('r','chat','completed',?,?,1,?)",
                        (END-2000, END, json.dumps({"startedAt": END-1900})))
        self.db.execute("""INSERT INTO orchestration_v2_projection_turn_items VALUES
                         ('a','chat','r','assistant_message','completed',2,?,
                          '{"messageId":"m","phase":"final_answer","streaming":false}')""", (END,))
        self.db.execute("""INSERT INTO orchestration_v2_projection_messages VALUES
                         ('m','chat','r','assistant',?,0,'{"text":"private reply"}')""", (END,))
        self.prompt()

    def prompt(self, **extra):
        payload = dict(createdBy="user", creationSource="mobile", text="private prompt")
        payload.update(extra)
        self.db.execute("INSERT INTO orchestration_v2_projection_messages VALUES ('q','chat','r','user',?,0,?)",
                        (END-3000, json.dumps(payload)))

    def shell(self, **extra):
        data = dict(activeProviderThreadId="provider", lastVisitedAt=END, opens={"openedAt": END}, pullRequests=[])
        data.update(extra)
        self.db.execute("DELETE FROM orchestration_v2_projection_threads")
        self.db.execute("INSERT INTO orchestration_v2_projection_threads VALUES ('chat','p',?,?,NULL,NULL)",
                        ("</script><script>bad()</script>", json.dumps(data)))

    def row(self, now=END+12*HOUR, settings=PROFILE):
        return preview.snapshot(self.db, settings, now)[0]

    def test_read_only_and_data_minimization(self):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / "settings.json").write_text(json.dumps(PROFILE))
            dbfile = folder / "statev2.sqlite"
            self.db.commit()
            with sqlite3.connect(dbfile) as backup:
                self.db.backup(backup)
            backup.close()
            before = dbfile.read_bytes()
            html = preview.render(preview.read_profile(folder))
            self.assertEqual(before, dbfile.read_bytes())
            for forbidden in ("private reply", "private prompt", "<script>bad()", "thread.settle", "thread.visit", "fetch("):
                self.assertNotIn(forbidden, html)
            self.assertIn(r"\u003c/script>", html)
        self.db.execute("PRAGMA query_only=ON")
        self.assertEqual(self.row()["state"], "match")

    def test_version_is_not_a_clock(self):
        self.shell(lastVisitedAt=END+HOUR)
        self.assertEqual(self.row()["minutes"], 720)
        self.assertEqual(self.row(END+12*HOUR-1)["minutes"], 719)
        self.assertTrue(self.row()["approximate"])
        self.db.execute("INSERT INTO orchestration_events VALUES ('chat','thread.visit-recorded',?)", (END+2*HOUR,))
        self.assertEqual(self.row()["minutes"], 600)
        self.shell(opens={"openedAt": END+3*HOUR})
        self.assertEqual(self.row()["minutes"], 540)
        self.shell(lastSnoozeWakeAt=END+4*HOUR)
        self.assertEqual(self.row()["minutes"], 480)
        self.shell(lastVisitedAt=END-1)
        self.assertEqual(self.row()["state"], "protected")

    def test_human_messages_and_lineage(self):
        for field in ("notification", "linkedSender", "delegatedCompletion", "senderThreadId", "scheduledTaskId", "idleCompaction"):
            self.prompt(**{field: "x"})
        self.prompt(creationSource="mcp", createdBy="agent")
        self.prompt(creationSource="web")
        self.shell(lineage={"relationshipToParent":"fork"})
        self.assertEqual(self.row()["count"], 2)
        self.assertTrue(self.row()["fork"])
        for lineage in ({"sideChat": True}, {"workflowStep": True}, {"relationshipToParent":"subagent"}):
            self.shell(lineage=lineage)
            self.assertEqual(preview.snapshot(self.db, PROFILE, END), [])

    def test_guards(self):
        for field,value in dict(pinnedAt=END,activeOrderKey="a",group={},settledOverride="active",
                                autoSettleDisabledAt=END,limitRecovery={"autoResume":True},
                                pullRequests=[{"snapshot":None}],linkedPullRequest={"state":"open"},
                                lastVisitedAt=None, opens=None, activeProviderThreadId="missing").items():
            self.shell(**{field:value})
            self.assertNotEqual(self.row()["state"], "match", field)
        self.shell()
        settings = dict(PROFILE, projectSettingsOverrides={"p":{"sidebarAutoSettleAfterDays":None}})
        self.assertEqual(self.row(settings=settings)["state"], "protected")
        for sql in [
            "INSERT INTO orchestration_v2_projection_subagents VALUES ('chat','completed','app_owned','pending')",
            "INSERT INTO orchestration_v2_projection_plans VALUES ('chat','proposed_plan','active')",
            "INSERT INTO orchestration_v2_projection_runtime_requests VALUES ('chat','pending')",
            "INSERT INTO orchestration_v2_projection_turn_items VALUES ('b','chat','r','link_request','waiting',3,0,'{}')",
            "UPDATE orchestration_v2_projection_provider_threads SET payload_json='{}'",
            """UPDATE orchestration_v2_projection_provider_threads SET payload_json='{"pendingBackgroundTasks":[1]}'""",
            "UPDATE orchestration_v2_projection_runs SET payload_json=json_set(payload_json,'$.permissionDenied',1)",
            "UPDATE orchestration_v2_projection_turn_items SET payload_json=json_remove(payload_json,'$.phase')",
            "UPDATE orchestration_v2_projection_turn_items SET payload_json=json_set(payload_json,'$.phase','commentary')",
            "INSERT INTO scheduled_tasks VALUES ('chat',1)",
            "INSERT INTO orchestration_v2_projection_runs VALUES ('new','chat','queued',1,NULL,2,'{}')",
            "INSERT INTO orchestration_v2_projection_runs VALUES ('new','chat','interrupted',1,2,2,'{}')",
        ]:
            self.db.execute("SAVEPOINT test")
            self.db.execute(sql)
            self.assertNotEqual(self.row()["state"], "match", sql)
            self.db.execute("ROLLBACK TO test")
            self.db.execute("RELEASE test")
        self.assertEqual(self.row()["state"], "match")

    def test_changed_reply_requires_new_visit_and_gets_new_key(self):
        old = self.row()["version"]
        self.db.execute("UPDATE orchestration_v2_projection_messages SET updated_at=? WHERE role='assistant'", (END+1,))
        self.assertEqual(self.row()["state"], "protected")
        self.shell(lastVisitedAt=END+1)
        self.assertNotEqual(self.row()["version"], old)


if __name__ == "__main__":
    unittest.main()
