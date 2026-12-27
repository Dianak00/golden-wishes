"""Continuous opening of a matched photographic lid/body pair.
The lid is cut from the approved closed image, not independently generated.
The open plate is a matched edit of that image; artwork varies above the stage.
"""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageOps
from stardust_motion import MagicGift, W,H, ease, fade
ASSETS=Path(__file__).parent
LID_X=round(273*W/941)
LID_Y=round(975*H/1672)
LID_W=round(407*W/941)
LID_H=round(262*H/1672)

def color_variant(im,variant):
    shift=[22,0,98,53,-24][variant%5]
    if not shift:return im.copy()
    rgba=im.convert('RGBA');rgb=rgba.convert('RGB')
    r,g,b=rgb.split()
    mask=ImageChops.subtract(ImageChops.lighter(g,b),r).point(lambda v:min(255,v*5))
    h,s,v=rgb.convert('HSV').split()
    toned=Image.merge('HSV',(h.point(lambda x:(x+shift)%256),s,v)).convert('RGB')
    result=Image.composite(toned,rgb,mask).convert('RGBA')
    result.putalpha(rgba.getchannel('A'))
    return result

class OpeningGift(MagicGift):
    def __init__(self,bg,entry):
        variant=int(entry.get('gift_variant',0))%5
        with Image.open(ASSETS/'gift-stage-v6.webp') as im:
            stage=color_variant(im,variant).convert('RGB')
        with Image.open(ASSETS/'gift-lid-v6.webp') as im:
            self.lid=color_variant(im,variant).resize((LID_W,LID_H),Image.Resampling.LANCZOS)
        # Photographic stage extends from the bow downward: no seam across box.
        # New cloud art occupies the upper scene and fades into the matched plate.
        upper=ImageOps.fit(bg.convert('RGB'),(W,H),Image.Resampling.LANCZOS)
        mask=Image.new('L',(1,H))
        mask.putdata([round(255*ease((y-510)/230)) for y in range(H)])
        stage=Image.composite(stage,upper,mask.resize((W,H)))
        super().__init__(stage,entry,origin=(362,862))
        inner=Image.new('L',(W,H))
        draw=ImageDraw.Draw(inner)
        draw.polygon([(232,876),(295,845),(498,855),(443,884)],fill=206)
        self.inner=Image.new('RGBA',(W,H),(*self.colors[1],0))
        self.inner.putalpha(inner.filter(ImageFilter.GaussianBlur(8)))
    @staticmethod
    def pose(t):
        lift=ease((t-1.05)/2.4)
        travel=ease((t-2.65)/2.15)
        # First rise straight; after clearance move diagonally, with fixed size.
        x=LID_X+152*travel
        y=LID_Y-172*lift+50*travel+3*math.sin((t-4.8)*1.5)*ease((t-4.8)/.7)
        angle=-10*travel
        opacity=1.0
        return x,y,angle,opacity
    def frame(self,t):
        opening=ease((t-1.15)/1.8)
        # No fountain before opening. The core appears in the physical cavity.
        out=super().frame(t,power_scale=opening)
        if opening:
            out.alpha_composite(fade(self.inner,opening*(.45+.14*math.sin(t*2.6)**2)))
        x,y,angle,opacity=self.pose(t)
        if opacity>0:
            lid=self.lid.rotate(angle,Image.Resampling.BICUBIC,expand=True) if angle else self.lid
            px=round(x+(LID_W-lid.width)/2);py=round(y+(LID_H-lid.height)/2)
            out.alpha_composite(fade(lid,opacity),(px,py))
        return out
