import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch
from PIL import Image, ImageDraw, ImageFont
import commercial_render as r

class ArtworkQuality(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.source=self.root/'art.png'
        self.entry={'id':'cloud-2026-12-31-1-new-year'}
        Image.new('RGB',(720,1280),(24,40,55)).save(self.source)

    def test_text_free_passes(self):
        self.assertTrue(r.check_source_quality(self.entry,self.source,self.root))

    def test_fake_interface_rejected_and_cached(self):
        im=Image.open(self.source).convert('RGB')
        draw=ImageDraw.Draw(im)
        font=ImageFont.truetype(str(r.FONT/'DejaVuSans.ttf'),38)
        for i,line in enumerate(['Time and date','Saturday morning','Account settings','Notifications and messages','Open dashboard now']):
            draw.text((32,80+i*110),line,font=font,fill='white')
        im.save(self.source)
        self.assertFalse(r.check_source_quality(self.entry,self.source,self.root))
        with patch.object(r,'source_text_score',side_effect=AssertionError('should use cached rejection')):
            self.assertFalse(r.check_source_quality(self.entry,self.source,self.root))
        Image.new('RGB',(720,1280),(24,40,55)).save(self.source)
        self.assertTrue(r.check_source_quality(self.entry,self.source,self.root))

    def test_historical_and_bonus_untouched(self):
        with patch.object(r,'source_text_score',side_effect=AssertionError('not a new daily package')):
            self.assertTrue(r.check_source_quality({'id':'cloud-2026-12-30-1-new-year'},self.source,self.root))
            self.assertTrue(r.check_source_quality({'id':'cloud-2026-12-31-1-bonus-new-year'},self.source,self.root))

if __name__=='__main__':unittest.main()
