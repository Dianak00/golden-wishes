"""Original photographic layer animation: a single physical box, aligned lid, moving butterflies."""
import math, random, subprocess
from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageOps, ImageEnhance, ImageFont
W,H=720,1280
ASSETS=Path(__file__).parent
def ease(v):
    v=max(0,min(1,v));return v*v*(3-2*v)
def alpha(im,q):
    if q>=.999:return im
    out=im.copy();out.putalpha(im.getchannel('A').point(lambda v:round(v*max(0,q))));return out
def layer_asset(name):
    with Image.open(ASSETS/name) as raw:return raw.convert('RGBA')
def tinted(im,shift):
    if shift==0:return im
    # Only sapphire enamel changes hue; preserve gold metal and transparency.
    r,g,b=im.convert('RGB').split()
    mask=ImageChops.subtract(b,r,scale=1,offset=0).point(lambda v:min(255,v*5))
    h,s,v=im.convert('RGB').convert('HSV').split()
    col=Image.merge('HSV',(h.point(lambda x:(x+shift)%256),s,v)).convert('RGB')
    out=Image.composite(col,im.convert('RGB'),mask);out.putalpha(im.getchannel('A'));return out
def star(d,x,y,r,a,col):
    d.polygon([(x,y-2*r),(x+.22*r,y-.22*r),(x+r,y),(x+.22*r,y+.22*r),(x,y+2*r),(x-.22*r,y+.22*r),(x-r,y),(x-.22*r,y-.22*r)],fill=(*col,a))
class Gift:
    def __init__(self,bg,entry):
        self.bg=ImageOps.fit(bg.convert('RGB'),(W,H),Image.Resampling.LANCZOS).convert('RGBA')
        self.variant=int(entry.get('gift_variant',0))
        shift=[0,-80,70,-32,115][self.variant%5]
        self.body=tinted(layer_asset('gift-body.webp'),shift)
        lid=tinted(layer_asset('gift-lid.webp'),shift)
        self.lid=lid.resize((438,round(lid.height*438/lid.width)),Image.Resampling.LANCZOS)
        self.butterfly=layer_asset('gift-butterfly.webp')
        self.color=[(255,195,97),(255,223,152),(255,170,200),(181,231,255),(255,199,120)][self.variant%5]
        # Static contact shadow, aligned with both body and the generated empty tabletop.
        shadow=Image.new('RGBA',(W,H));d=ImageDraw.Draw(shadow)
        d.ellipse((123,737,596,804),fill=(12,7,16,150))
        self.bg.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(16)))
        glow=Image.new('L',(420,420));d=ImageDraw.Draw(glow);d.ellipse((65,65,355,355),fill=225)
        self.glow=Image.new('RGBA',(420,420),(*self.color,0));self.glow.putalpha(glow.filter(ImageFilter.GaussianBlur(65)))
        rng=random.Random(entry['id'])
        self.sparks=[(rng.random(),rng.uniform(-1,1),rng.uniform(1,3.6),rng.uniform(0,math.tau)) for _ in range(98)]
        self.paths=[(2.5+i*.48, (-1 if i%2 else 1),rng.uniform(100,245),rng.uniform(210,420),rng.uniform(66,113),rng.uniform(0,math.tau)) for i in range(8)]
    def lid_pose(self,t):
        q=ease((t-1.25)/3.1)
        # Same raster through every frame; no angle until the lid is clear.
        x=361+12*q;y=601-self.lid.height/2-235*q
        angle=-12*ease((q-.25)/.75)
        if q>=1:y+=4*math.sin((t-4.35)*1.8)
        return x,y,angle
    def frame(self,t):
        out=self.bg.copy()
        q=ease((t-1.25)/2.25)
        if q:
            out.alpha_composite(alpha(self.glow,q*(.84+.16*math.sin(t*2.2)**2)),(150,365))
        out.alpha_composite(self.body,(144,563))
        light=Image.new('RGBA',(W,H));d=ImageDraw.Draw(light)
        if q:
            # Light and particles are contained above the opening; no extra prop.
            # Warm core inside the rim, with a soft bloom rather than a second object.
            core=Image.new('L',(W,H));cd=ImageDraw.Draw(core)
            cd.ellipse((207,570,520,602),fill=round(235*q))
            cd.ellipse((293,544,437,602),fill=round(250*q))
            bloom=Image.new('RGBA',(W,H),(255,221,145,0));bloom.putalpha(core.filter(ImageFilter.GaussianBlur(23)))
            out.alpha_composite(bloom)
            d.ellipse((230,574,500,599),fill=(*self.color,round(65*q)))
            for phase,x,r,theta in self.sparks:
                p=(t*.27+phase)%1
                a=round(220*q*math.sin(math.pi*p)**1.5)
                xx=360+x*(20+240*p)+19*math.sin(theta+t*1.8)
                yy=582-465*p
                star(d,xx,yy,r,a,self.color)
        out.alpha_composite(light)
        for start,side,dx,dy,width,phase in self.paths:
            age=t-start
            if age<=0:continue
            p=ease(age/3.4);fade=min(1,age*4)*max(0, min(1,(12-t)/.55))
            xx=360+side*dx*p+24*math.sin(age*2+phase)*p
            yy=573-dy*p+26*math.sin(age*1.75+phase)*p
            scale=.38+.62*p;ww=max(4,round(width*scale*(.30+.70*abs(math.cos(age*10+phase)))))
            hh=max(4,round(width*scale*self.butterfly.height/self.butterfly.width))
            butterfly=self.butterfly.resize((ww,hh),Image.Resampling.BICUBIC).rotate(side*(15+19*math.sin(age*2+phase)),resample=Image.Resampling.BICUBIC,expand=True)
            out.alpha_composite(alpha(butterfly,fade),(round(xx-butterfly.width/2),round(yy-butterfly.height/2)))
        cx,cy,angle=self.lid_pose(t)
        lid=self.lid.rotate(angle,Image.Resampling.BICUBIC,expand=True) if angle else self.lid
        out.alpha_composite(lid,(round(cx-lid.width/2),round(cy-lid.height/2)))
        return out
def gift_title_parts(entry,parts):
    lines=entry['headline'];variant=int(entry.get('gift_variant',0));parts=[x for x in parts if not x[-1]]
    align=['center','center','left','right','center'][variant%5];x={'center':360,'left':72,'right':648}[align]
    anchor={'center':'mt','left':'lt','right':'rt'}[align]
    size=104 if len(lines)>1 else 90
    headline=' '.join(lines)
    font=ImageFont.truetype(str(ASSETS/'gift-title.ttf'),size)
    # Compose as a single elegant line when it fits. Two lines for long greetings.
    while font.getlength(headline)>620 and size>48:
        size-=1;font=ImageFont.truetype(str(ASSETS/'gift-title.ttf'),size)
    mask=Image.new('L',(W,140));ImageDraw.Draw(mask).text((x,12),headline,font=font,anchor=anchor,fill=255)
    if mask.getbbox() is None:raise ValueError('Missing title')
    palette=[(255,228,159),(255,239,187),(255,208,227),(212,239,255),(255,228,170)][variant%5]
    gradient=Image.new('RGB',(W,140));d=ImageDraw.Draw(gradient)
    for y in range(140):
        f=.78+.22*math.sin((y/140)*math.pi*2+.8)**2
        d.line((0,y,W,y),fill=tuple(round(c*f) for c in palette))
    title=gradient.convert('RGBA');title.putalpha(mask)
    glow=Image.new('RGBA',title.size,(*palette,0));glow.putalpha(mask.filter(ImageFilter.GaussianBlur(5)).point(lambda v:round(v*.52)))
    # The fixed lower space stays clear of the box.
    other_y=1004
    result=[(title,mask,glow,860+20*(variant%2),0,True)]
    for i,(asset,m,g,_,st,_) in enumerate(parts):
        result.append((asset,m,g,min(1210,other_y),st,False));other_y+=asset.height+3
    return result
def text_frame(im,t,parts,variant):
    for i,(asset,mask,glow,y,_,title) in enumerate(parts):
        start=6.45+i*.33
        q=ease((t-start)/.95)
        if not q:continue
        py=y+round(18*(1-q))
        if glow is not None:im.alpha_composite(alpha(glow,q*.65),(0,py))
        im.alpha_composite(alpha(asset,q),(0,py))
        if title and mask is not None:
            # A reflective sweep confined to glyphs.
            w,h=asset.size;cx=(w+150)*((t-start)%3.1/3.1)-75
            stripe=Image.new('L',(w,1));stripe.putdata([round(160*math.exp(-((x-cx)/35)**2)) for x in range(w)])
            stripe=stripe.resize((w,h));shine=Image.new('RGBA',(w,h),(255,251,225,0));shine.putalpha(ImageChops.multiply(mask,stripe))
            im.alpha_composite(alpha(shine,q),(0,py))
    return im
def render(bg,entry,tmp,parts,seconds=12,fps=24):
    gift=Gift(bg,entry)
    parts=gift_title_parts(entry,parts)
    gift.frame(0).convert('RGB').save(tmp/'opening.jpg',quality=92)
    cmd=['ffmpeg','-v','error','-y','-f','rawvideo','-pixel_format','rgb24','-video_size',f'{W}x{H}','-framerate',str(fps),'-i','-','-an','-threads','2','-c:v','libx264','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart']
    clean=None
    if entry.get('interactive_html'):
        clean=subprocess.Popen(cmd+['-vf','scale=540:960:flags=bicubic','-crf','25',str(tmp/'scene.mp4')],stdin=subprocess.PIPE)
    proc=subprocess.Popen(cmd+['-vf','scale=1080:1920:flags=lanczos','-crf','19',str(tmp/'card.mp4')],stdin=subprocess.PIPE)
    try:
        for i in range(seconds*fps):
            t=i/fps;scene=gift.frame(t)
            if clean:clean.stdin.write(scene.convert('RGB').tobytes())
            final=text_frame(scene,t,parts,gift.variant).convert('RGB')
            proc.stdin.write(final.tobytes())
        final.resize((1080,1920),Image.Resampling.LANCZOS).save(tmp/'card.png')
    finally:
        proc.stdin.close()
        if clean:clean.stdin.close()
        rc=proc.wait();cc=clean.wait() if clean else 0
        if rc or cc:raise RuntimeError('Gift render failed')
