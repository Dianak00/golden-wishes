"""Offline smoke test of the fixed closed pose, continuity, and HTML payload."""
import json,re,tempfile,unittest
from pathlib import Path
from PIL import Image
from gift_motion import Gift,gift_title_parts
from commercial_render import interactive_card,title_parts

ENTRY=dict(id='cloud-test-2-birthday',gift_variant=0,headline=['Happy','Birthday'],message='May your dreams come true!',cinematic='gift',design_profile='gala',interactive_html=True)
class Tests(unittest.TestCase):
    def test_photographic_layers(self):
        g=Gift(Image.new('RGB',(720,1280),'#141a32'),ENTRY)
        self.assertEqual(g.lid_pose(0),g.lid_pose(1.24))
        self.assertEqual(g.lid_pose(0)[2],0)
        self.assertLess(g.lid_pose(4.4)[1],g.lid_pose(0)[1]-200)
        self.assertGreater(g.lid_pose(4.4)[2],-20)
        self.assertEqual(g.frame(0).size,(720,1280))
        self.assertNotEqual(g.frame(0).tobytes(),g.frame(4.4).tobytes())
        parts=gift_title_parts(ENTRY,title_parts(ENTRY))
        self.assertTrue(all(800<=p[3]<1280 for p in parts))
    def test_html_no_cartoon_and_embedded_animation(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp=Path(tmp);video=tmp/'scene.mp4';video.write_bytes(b'example-video')
            im=Image.new('RGB',(720,1280));opening=tmp/'opening.jpg';im.save(opening)
            html=tmp/'card.html';interactive_card(ENTRY,im,html,video,opening);s=html.read_text()
            data=json.loads(re.search(r'<script id="card-data" type="application/json">(.*?)</script>',s).group(1))
            self.assertTrue(data['video'].startswith('data:video/mp4;base64,'))
            self.assertNotIn('class="prop"',s);self.assertNotIn('.gift .prop',s)
            self.assertIn('timeupdate',s);self.assertIn('Save recipient card',s)
            self.assertIn('media-src data:',s)
            self.assertIn("recipient:true",s)
if __name__=='__main__':unittest.main()
