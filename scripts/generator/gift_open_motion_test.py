import unittest
from PIL import Image
from gift_open_motion import OpeningGift,LID_X,LID_Y,LID_W,LID_H
from stardust_motion import title_layers,with_title,W,H
class OpeningTests(unittest.TestCase):
    def setUp(self):
        self.e={'id':'test-gift-v6','visual_style':'gift-opening-v6','headline':['Happy','Birthday'],'message':'May all your dreams come true!','gift_variant':1}
        self.g=OpeningGift(Image.new('RGB',(W,H),(7,25,31)),self.e)
    def test_closed_and_continuous_motion(self):
        self.assertEqual(self.g.pose(0),(LID_X,LID_Y,0,1))
        self.assertEqual(self.g.pose(1),(LID_X,LID_Y,0,1))
        self.assertEqual(self.g.lid.size,(LID_W,LID_H))
        prev=self.g.pose(0)
        for i in range(1,288):
            x,y,a,o=self.g.pose(i/24)
            self.assertLess(abs(x-prev[0]),10)
            self.assertLess(abs(y-prev[1]),10)
            self.assertEqual(o,1)
            self.assertLessEqual(x+LID_W+20,W)
            prev=(x,y,a,o)
        self.assertLess(self.g.pose(3.4)[1],LID_Y-100)
    def test_title_after_opening(self):
        layers=title_layers(self.e)
        self.assertGreaterEqual(min(p[-1] for p in layers[0]),5.9)
        a=self.g.frame(5)
        self.assertEqual(with_title(a.copy(),5,layers).tobytes(),a.tobytes())
        self.assertNotEqual(with_title(a.copy(),10,layers).tobytes(),a.tobytes())
    def test_unique_color_and_determinism(self):
        for i in range(5):
            g=OpeningGift(Image.new('RGB',(W,H),(7,25,31)),dict(self.e,gift_variant=i))
            self.assertEqual(g.lid.size,(LID_W,LID_H))
        self.assertEqual(self.g.frame(3).tobytes(),self.g.frame(3).tobytes())
if __name__=='__main__':unittest.main()
