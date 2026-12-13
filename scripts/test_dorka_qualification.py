"""Preservation regressions with synthetic SQLite only."""
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

from dorka_qualification import PRESERVE, snapshot, check_snapshot

sys.path.insert(0,str(Path(__file__).parent/'dorka-release'))
from mobile_status import ASSETS,compare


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


class MobileCheckTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        self.files={'/healthz':(b'{"app":"dorka-mvp","status":"ready"}',''),
                    '/preview':(b'Dorka UI preview','sandbox allow-scripts; default-src none')}
        def release(folder,label):
            (folder/'web').mkdir(parents=True)
            manifest={}
            for name,route in ASSETS.items():
                data=label+route.encode()
                (folder/name).write_bytes(data)
                manifest[name]=sha256(data).hexdigest()
                self.files[route]=(data,'')
            digest=sha256(json.dumps(manifest,sort_keys=True).encode()).hexdigest()
            (folder/'manifest.json').write_text(json.dumps(manifest))
            version='mvp-'+digest[:12]
            (folder/'release.json').write_text(json.dumps({'release':version,'content_sha256':digest}))
            return version
        self.candidate=root/'test'
        self.live=root/'releases/one'
        release(self.candidate,b'candidate')
        self.cfg={'name':'dorka','transport':'direct-tailnet-tls','cwd':str(self.live),
                  'release':release(self.live,b'active'),'publicUrl':'https://unit.test.ts.net:9449/'}
        self.config=root/'app.json'
        self.config.write_text(json.dumps(self.cfg))

    def test_direct_tls_status_separates_live_candidate_and_sample(self):
        check=lambda build: compare(self.config,build,read=lambda _,route:self.files[route])
        report=check(self.candidate)
        self.assertFalse(report['same_release'] or report['same_web'] or report['device_tested'])
        self.assertTrue(report['preview_sandbox'])
        self.files['/preview']=(b'Dorka UI preview','sandbox allow-scripts allow-same-origin;')
        self.assertTrue(check(self.live)['same_web'])
        self.assertFalse(check(self.live)['preview_sandbox'])
        self.files['/dorka.js']=(b'changed','')
        with self.assertRaisesRegex(ValueError,'Live assets'):
            check(self.live)

    def test_never_queries_unexpected_origin(self):
        for url in ('http://unit.test.ts.net/','https://unit.test.ts.net.example/','https://a@unit.test.ts.net/'):
            self.config.write_text(json.dumps(self.cfg | {'publicUrl':url}))
            with self.assertRaises(ValueError):
                compare(self.config,self.live,read=lambda *_:self.fail('unexpected read'))


if __name__ == '__main__':
    unittest.main()
