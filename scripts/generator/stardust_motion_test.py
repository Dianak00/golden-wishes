import unittest
from PIL import Image, ImageChops
from stardust_motion import MagicGift, find_origin, title_layers, with_title, W,H

class StardustTests(unittest.TestCase):
    def setUp(self):
        self.bg=Image.new('RGB',(W,H),(8,22,30))
        self.entry={'id':'cloud-test-stardust','headline':['Happy','Birthday'],'message':'May all your dreams come true!','gift_variant':1}
    def test_origin_bounds_and_fallback(self):
        self.assertEqual(find_origin(self.bg),(360,806))
        self.bg.putpixel((362,805),(255,215,50))
        x,y=find_origin(self.bg)
        self.assertTrue(326<=x<=394 and 755<=y<=850)
    def test_motion_deterministic_and_non_destructive(self):
        a=MagicGift(self.bg,self.entry)
        b=MagicGift(self.bg,self.entry)
        self.assertEqual(a.frame(4).tobytes(),b.frame(4).tobytes())
        self.assertNotEqual(a.frame(0).tobytes(),a.frame(4).tobytes())
        self.assertEqual(a.bg.tobytes(),self.bg.tobytes())
    def test_title_safe_area_and_timing(self):
        for variant in range(5):
            entry=dict(self.entry,gift_variant=variant)
            layers=title_layers(entry)
            for im,mask,shadow,glow,y,start in layers[0]:
                self.assertLessEqual(y+im.height,750)
                self.assertGreaterEqual(y,0)
            msg,y,start=layers[1]
            self.assertLessEqual(y+msg.height,750)
            a=MagicGift(self.bg,entry).frame(0)
            self.assertEqual(with_title(a.copy(),0,layers).tobytes(),a.tobytes())
            self.assertNotEqual(with_title(a.copy(),10,layers).tobytes(),a.tobytes())

if __name__=='__main__': unittest.main()
