"""Preservation regressions with synthetic SQLite only."""
import sqlite3
import unittest

from dorka_qualification import PRESERVE, snapshot, check_snapshot


class QualificationTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        for name in PRESERVE:
            self.db.execute(f'CREATE TABLE {name}(id TEXT PRIMARY KEY, content TEXT, state TEXT, status TEXT, result TEXT)')
        self.db.execute("INSERT INTO private_drafts VALUES('one','한글🙂',NULL,NULL,NULL)")

    def test_changed_content_same_count(self):
        saved = snapshot(self.db)
        self.db.execute("UPDATE private_drafts SET content='other'")
        with self.assertRaisesRegex(ValueError, 'private_drafts'):
            check_snapshot(self.db, saved)

    def test_old_schema_gains_columns_and_tables(self):
        self.db.execute('DROP TABLE collaboration_corrections')
        saved = snapshot(self.db)
        self.db.execute('CREATE TABLE collaboration_corrections(original_id TEXT, replacement_id TEXT)')
        self.db.execute('ALTER TABLE agents ADD COLUMN character_id TEXT')
        check_snapshot(self.db, saved)

    def test_recovery_checks_transition_and_retains_payload(self):
        self.db.execute("INSERT INTO tasks VALUES('one','work','running',NULL,'before')")
        self.db.execute("INSERT INTO local_api_checks VALUES('two','model',NULL,'running','before')")
        self.db.execute("INSERT INTO provider_approvals VALUES('three','approve',NULL,'pending',NULL)")
        saved = snapshot(self.db)
        with self.assertRaisesRegex(ValueError, 'tasks'):
            check_snapshot(self.db, saved)
        self.db.execute("UPDATE tasks SET state='interrupted', result='new'")
        self.db.execute("UPDATE local_api_checks SET status='interrupted', result='new'")
        self.db.execute("UPDATE provider_approvals SET status='expired'")
        check_snapshot(self.db, saved)
        self.db.execute("UPDATE tasks SET content=''")
        with self.assertRaisesRegex(ValueError, 'tasks'):
            check_snapshot(self.db, saved)

    def test_changed_correction_destination(self):
        self.db.execute("INSERT INTO collaboration_corrections VALUES('old','followup',NULL,NULL,NULL)")
        saved = snapshot(self.db)
        self.db.execute("UPDATE collaboration_corrections SET content='elsewhere'")
        with self.assertRaisesRegex(ValueError, 'collaboration_corrections'):
            check_snapshot(self.db, saved)


if __name__ == '__main__':
    unittest.main()
