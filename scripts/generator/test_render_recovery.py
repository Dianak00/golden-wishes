import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import commercial_render as r

class RenameRecovery(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.out=Path(self.temp.name)
        self.src=self.out/'artwork.png'
        self.src.write_bytes(b'original')
        self.entry={'id':'cloud-2026-12-29-2-birthday','interactive_html':True}
        self.dest=self.out/('premium-'+self.entry['id']+'-motion-v2')
        self.stage=self.out/'.render-test'
        self.stage.mkdir()
        files=['card.mp4','card.gif','card.png','cover.png','preview.mp4','buyer.zip','Read me.txt','Open your greeting.html']
        for name in files:(self.stage/name).write_bytes(name.encode())
        (self.stage/'listing.json').write_text(json.dumps({'creative_spec':self.entry,'source_sha256':r.sha(self.src),'sha256':{name:r.sha(self.stage/name) for name in files}}))

    def test_transient_permission_error(self):
        orig=Path.rename
        calls=[]
        def rename(p,target):
            calls.append(p)
            if len(calls)<3:raise PermissionError('locked')
            return orig(p,target)
        with patch.object(Path,'rename',rename),patch.object(r.time,'sleep'):
            self.assertTrue(r.finalize_package(self.stage,self.dest,self.entry,self.src))
        self.assertEqual(len(calls),3)
        self.assertTrue(r.verify_rendered_package(self.dest,self.entry,self.src,strict=True))

    def test_persistent_lock_preserves_stage_and_next_run_recovers(self):
        with patch.object(Path,'rename',side_effect=PermissionError('locked')),patch.object(r.time,'sleep'):
            with self.assertRaisesRegex(RuntimeError,'Verified render retained'):
                r.finalize_package(self.stage,self.dest,self.entry,self.src)
        self.assertTrue(self.stage.exists())
        self.assertFalse(self.dest.exists())
        self.assertTrue(r.recover_render(self.out,self.dest,self.entry,self.src))
        self.assertTrue(self.dest.exists())

    def test_conflicting_destination_is_not_overwritten(self):
        self.dest.mkdir()
        (self.dest/'listing.json').write_text(json.dumps({'creative_spec':{'id':'other'},'source_sha256':'bad'}))
        with self.assertRaises(ValueError):
            r.finalize_package(self.stage,self.dest,self.entry,self.src)
        self.assertTrue(self.stage.exists())
        self.assertEqual(json.loads((self.dest/'listing.json').read_text())['creative_spec']['id'],'other')

    def test_partial_staging_is_not_recovered(self):
        (self.stage/'buyer.zip').unlink()
        self.assertIsNone(r.recover_render(self.out,self.dest,self.entry,self.src))
        self.assertFalse(self.dest.exists())

if __name__=='__main__':unittest.main()
