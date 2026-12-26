"""Local 2027 jewel-letter animation. One original background, zero network calls.
The original lettering asset is layered separately: fireworks and reflections move.
"""
import math, random, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageOps, ImageEnhance

W,H=720,1280
GOLD=(255,195,83)
PALETTES=[
 ((255,195,83),(206,124,255),(255,117,193)),
 ((255,214,123),(122,246,187),(90,198,227)),
 ((255,182,77),(255,100,135),(245,176,164)),
 ((255,223,145),(118,182,255),(204,231,255)),
 ((255,199,86),(255,239,185),(195,142,96)),
 ((255,196,125),(255,135,190),(228,181,255)),
]
def ease(v):
    v=max(0.,min(1.,v));return v*v*(3-2*v)
def star(d,x,y,r,a):
    d.polygon([(x,y-2*r),(x+.2*r,y-.2*r),(x+r,y),(x+.2*r,y+.2*r),(x,y+2*r),(x-.2*r,y+.2*r),(x-r,y),(x-.2*r,y-.2*r)],fill=a)
def trim(im,width):
    box=im.getchannel('A').point(lambda a:255 if a>15 else 0).getbbox()
    if not box:raise ValueError('Missing jewel lettering')
    im=im.crop(box)
    return im.resize((width,round(im.height*width/im.width)),Image.Resampling.LANCZOS)
def lettering(variant):
    with Image.open(Path(__file__).with_name('jewel-2027.webp')) as raw:
        im=raw.convert('RGBA')
    split=round(im.height*690/1312)
    head=trim(im.crop((0,0,im.width,split)),[620,580,600][variant%3])
    year=trim(im.crop((0,split,im.width,im.height)),[610,640,570][variant%3])
    # Vary composition and metallic tint, without modifying alpha/shape.
    if variant%3==1:
        for asset in (head,year):
            alpha=asset.getchannel('A')
            rgb=ImageEnhance.Color(asset.convert('RGB')).enhance(.75)
            asset.paste(rgb);asset.putalpha(alpha)
    elif variant%3==2:
        for asset in (head,year):
            alpha=asset.getchannel('A')
            rgb=ImageEnhance.Color(asset.convert('RGB')).enhance(1.2)
            asset.paste(rgb);asset.putalpha(alpha)
    y1,y2=[(345,690),(300,640),(405,725)][variant%3]
    if variant%3==2: return [(year,2.5,y1),(head,4.15,y1+year.height+20)]
    return [(head,1.45,y1),(year,3.2,y2)]

def reveal(asset,t,start,variant):
    w,h=asset.size
    q=ease((t-start)/2.0)
    if q<=0:return None
    mask=asset.getchannel('A')
    out=asset.copy()
    if q<1:
        pos=(w+100)*q-25
        stripe=Image.new('L',(w,1))
        if variant%3==1:
            stripe.putdata([round(255*max(0,min(1,(pos-(w-x))/70))) for x in range(w)])
        else:
            stripe.putdata([round(255*max(0,min(1,(pos-x)/70))) for x in range(w)])
        mask=ImageChops.multiply(mask,stripe.resize((w,h)))
    out.putalpha(mask)
    # Sliding specular reflection confined to actual metal shapes.
    phase=((t-start)%3.2)/3.2
    center=-80+(w+160)*phase
    stripe=Image.new('L',(w,1));stripe.putdata([round(150*math.exp(-((x-center)/38)**2)) for x in range(w)])
    stripe=stripe.resize((w,h)).transform((w,h),Image.Transform.AFFINE,(1,-.38,h*.19,0,1,0),resample=Image.Resampling.BILINEAR)
    shine=Image.new('RGBA',(w,h),(255,246,220,0));shine.putalpha(ImageChops.multiply(mask,stripe))
    out.alpha_composite(shine)
    return out

class Animation:
    def __init__(self,bg,entry):
        self.bg=ImageOps.fit(bg.convert('RGB'),(W,H),Image.Resampling.LANCZOS)
        self.v=int(entry['jewel_variant']); self.colors=PALETTES[self.v%len(PALETTES)]
        self.parts=lettering(self.v); rng=random.Random(entry['id'])
        positions=[(1.1,160,225,175),(1.7,555,245,185),(2.6,365,125,145),(3.3,620,410,130),(3.85,85,435,120),(4.5,335,190,205),(5.4,625,180,150),(6.15,130,165,198),(7.0,600,370,150),(7.85,390,150,172),(8.65,105,360,145),(9.15,570,210,190),(10.05,275,130,162),(10.45,95,220,145),(10.65,600,390,150)]
        self.bursts=[]
        for k,(start,x,y,r) in enumerate(positions):
            x=max(65,min(655,x+rng.uniform(-24,24)));y=max(90,y+rng.uniform(-22,24))
            color=self.colors[k%len(self.colors)]; willow=(k+self.v)%4==0
            points=[]
            for j in range(145 if willow else 115):
                angle=rng.uniform(0,math.tau);z=rng.uniform(-1,1)
                speed=r*math.sqrt(1-z*z)*rng.uniform(.6,1.1)
                points.append((math.cos(angle)*speed,math.sin(angle)*speed,rng.uniform(1.3,2.4),rng.uniform(0,math.tau),rng.random()))
            self.bursts.append((start,x,y,r,color,willow,points))
        self.stars=[(rng.uniform(10,710),rng.uniform(0,780),rng.uniform(.6,1.4),rng.uniform(0,math.tau)) for _ in range(105)]
    def frame(self,t):
        fx=Image.new('RGB',(W,H));d=ImageDraw.Draw(fx)
        for x,y,r,ph in self.stars:
            a=round(65*(.12+.88*max(0,math.sin(t*2.8+ph))**4))
            d.ellipse((x-r,y-r,x+r,y+r),fill=(a,int(a*.8),int(a*.55)))
        for start,x,y,r,color,willow,points in self.bursts:
            age=t-start
            if -1.0<=age<0:
                q=age+1
                def rocket(q):return (x+13*math.sin(q*math.pi),1040+(y-1040)*(1-(1-q)**1.18))
                for j in range(12):
                    aa=(1-j/12)**1.4;col=(round(255*aa),round(202*aa),round(109*aa))
                    d.line((rocket(max(0,q-j*.017)),rocket(max(0,q-(j+1)*.017))),fill=col,width=2)
                a,b=rocket(q);d.ellipse((a-2,b-2,a+2,b+2),fill=(255,250,210))
            if not 0<=age<2.5:continue
            def pos(vx,vy,tt):
                spread=1.65*(1-math.exp(-tt*1.52))
                return (x+vx*spread,y+vy*spread+(27 if willow else 17)*tt*tt)
            if age<.2:
                radius=8*(1-age/.2)+2;star(d,x,y,radius,(255,255,231))
            for vx,vy,life,ph,u in points:
                if age>=life:continue
                amp=(1-age/life)**.78*(.65+.35*max(0,math.sin(age*20+ph)))
                tail=(.25 if willow else .12)+u*.1
                for j in range(4):
                    b=amp*(1-j/4)**1.5
                    if b<.05:continue
                    t1=max(0,age-tail*j/4);t2=max(0,age-tail*(j+1)/4)
                    d.line((pos(vx,vy,t1),pos(vx,vy,t2)),fill=tuple(round(c*b) for c in color),width=2 if j==0 else 1)
                if amp>.2:
                    xx,yy=pos(vx,vy,age);d.ellipse((xx-1,yy-1,xx+1,yy+1),fill=tuple(min(255,round(c*amp*1.4+35)) for c in color))
        scene=ImageChops.add(self.bg,fx.filter(ImageFilter.GaussianBlur(5)))
        scene=ImageChops.add(scene,fx.filter(ImageFilter.GaussianBlur(1.6)))
        scene=ImageChops.add(scene,fx).convert('RGBA')
        for asset,start,y in self.parts:
            obj=reveal(asset,t,start,self.v)
            if obj is None:continue
            x=(W-obj.width)//2;yy=y+round(14*(1-ease((t-start)/2)))
            shadow=Image.new('RGBA',obj.size,(20,3,26,0))
            shadow.putalpha(obj.getchannel('A').filter(ImageFilter.GaussianBlur(6)).point(lambda a:round(.7*a)))
            scene.alpha_composite(shadow,(x,yy+5))
            scene.alpha_composite(obj,(x,yy))
        return scene.convert('RGB')

def render(bg,entry,tmp,seconds=12,fps=24):
    if entry['headline']!=['Happy','New Year','2027']:raise ValueError('Jewel asset is specific to 2027')
    a=Animation(bg,entry)
    # The cover is a fully revealed actual animation frame.
    a.frame(9.6).resize((1080,1920),Image.Resampling.LANCZOS).save(tmp/'card.png')
    cmd=['ffmpeg','-v','error','-y','-f','rawvideo','-pixel_format','rgb24','-video_size',f'{W}x{H}','-framerate',str(fps),'-i','-','-vf','scale=1080:1920:flags=lanczos,format=yuv420p','-c:v','libx264','-preset','fast','-crf','20','-threads','2','-an','-movflags','+faststart',str(tmp/'card.mp4')]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as p:
        try:
            for i in range(seconds*fps):p.stdin.write(a.frame(i/fps).tobytes())
        finally:p.stdin.close()
        if p.wait():raise RuntimeError('Jewel animation export failed')
