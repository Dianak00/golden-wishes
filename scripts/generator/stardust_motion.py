"""Premium photographic gift reveal. Only light evolves; no object is cut or replaced."""
import math, random, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageOps, ImageFont
W,H=720,1280
ASSETS=Path(__file__).parent
PALETTES=[
    ((255,207,102),(255,247,199),(217,127,39)),
    ((255,196,76),(255,241,188),(219,126,41)),
    ((255,170,177),(255,239,222),(223,105,151)),
    ((190,190,255),(250,244,255),(138,98,245)),
    ((255,229,132),(243,255,207),(161,219,123)),
]
def ease(x):
    x=max(0.,min(1.,x));return x*x*(3-2*x)
def fade(im,q):
    if q>=.999:return im
    o=im.copy();o.putalpha(im.getchannel('A').point(lambda a:round(a*max(0,q))));return o
def star(draw,x,y,r,col):
    draw.line((x-r,y,x+r,y),fill=col,width=1)
    draw.line((x,y-2*r,x,y+2*r),fill=col,width=1)
    if r>3:
        draw.line((x-r*.48,y-r*.75,x+r*.48,y+r*.75),fill=col,width=1)
        draw.line((x+r*.48,y-r*.75,x-r*.48,y+r*.75),fill=col,width=1)
def color_at(c,intensity):
    return tuple(max(0,min(255,round(a*intensity))) for a in c)
def find_origin(bg):
    """Bounded gold-highlight search near the expected ribbon knot.
    This is a heuristic, not subject detection. Default to required composition.
    """
    sample=bg.resize((180,320),Image.Resampling.BILINEAR).convert('RGB')
    p=sample.load()
    candidates=[]
    for y in range(183,223):
        for x in range(78,103):
            r,g,b=p[x,y];weight=max(0,min(r,g)-b-12)*max(0,r-90)/165
            if weight>8:candidates.append((x,y,weight))
    if not candidates:return (360,806)
    total=sum(c[2] for c in candidates)
    x=sum(a*w for a,b,w in candidates)/total*4;y=sum(b*w for a,b,w in candidates)/total*4
    return (max(326,min(394,x)),max(755,min(850,y)))
class MagicGift:
    def __init__(self,bg,entry,origin=None):
        self.bg=ImageOps.fit(bg.convert('RGB'),(W,H),Image.Resampling.LANCZOS)
        self.variant=int(entry.get('gift_variant',0))%5;self.colors=PALETTES[self.variant]
        self.origin=origin or find_origin(self.bg);rng=random.Random(entry['id'])
        # Independent spark trajectories, with bright cores, long photographic trails,
        # defocused dust, and different fountain paths for each palette.
        self.dust=[]
        for i in range(3200):
            start=rng.uniform(-.4,12.1);life=rng.uniform(1.6,4.8)
            self.dust.append((start,life,rng.uniform(-1,1),rng.uniform(.58,1.3),rng.uniform(0,math.tau),
                              rng.uniform(.65,2.8),rng.random(),rng.random()))
        self.surface=[(rng.uniform(110,610),rng.uniform(1000,1140),rng.uniform(.5,2.4),rng.uniform(0,math.tau)) for _ in range(115)]
        self.bokeh=[(rng.uniform(12,708),rng.uniform(55,820),rng.uniform(4,19),rng.uniform(0,math.tau)) for _ in range(24)]
        g=Image.new('RGB',(W,H));d=ImageDraw.Draw(g)
        ox,oy=self.origin
        d.ellipse((ox-23,oy-23,ox+23,oy+23),fill=self.colors[1])
        d.ellipse((ox-66,oy-130,ox+66,oy+16),fill=color_at(self.colors[0],.7))
        self.source=g.filter(ImageFilter.GaussianBlur(36))
        # A soft elongated warm optical bloom, not an opaque beam.
        g=Image.new('RGB',(W,H));d=ImageDraw.Draw(g)
        d.polygon([(ox-18,oy),(ox+18,oy),(ox+120,oy-490),(ox-125,oy-490)],fill=color_at(self.colors[0],.26))
        self.haze=g.filter(ImageFilter.GaussianBlur(72))
    def position(self,age,side,speed,phase):
        ox,oy=self.origin
        p=age
        # Accelerated launch, gravity, and a widening jet.
        reach=min(690,610*speed*(1-math.exp(-p*1.22)))
        spread=20+185*min(1,p/1.8)
        drift=[0,52,-38,12,30][self.variant]*p/3
        curve=math.sin(p*2.3+phase)*spread*.38
        if self.variant==1:curve=math.sin(p*3.4+phase)*spread*.48
        elif self.variant==2:spread*=1.38
        elif self.variant==3:curve+=math.sin(p*2.0)*47
        elif self.variant==4:curve+=side*45*math.sin(p*2.8)
        x=ox+side*spread+curve+drift
        y=oy-reach+22*max(0,p-1.8)**2
        return x,y
    def frame(self,t,power_scale=1):
        # Fixed composition: the gift geometry is never independently transformed.
        ox,oy=self.origin;gold,white,amber=self.colors
        power=(.12+.88*ease((t-.55)/2.1))*(1-.50*ease((t-5.7)/2.8))*power_scale
        fx=Image.new('RGB',(W,H));d=ImageDraw.Draw(fx)
        for x,y,r,ph in self.surface:
            q=(.18+.82*max(0,math.sin(t*2.6+ph))**9)*power
            d.ellipse((x-r,y-r*.55,x+r,y+r*.55),fill=color_at(gold,q*.62))
        for x,y,r,ph in self.bokeh:
            q=(.12+.20*math.sin(t*.8+ph)**2)*power
            d.ellipse((x-r,y-r,x+r,y+r),fill=color_at(amber,q))
        for start,life,side,speed,phase,r,kind,tw in self.dust:
            age=t-start
            if age<=0 or age>=life:continue
            # Sparse anticipation, then densely layered glitter; retain motion under title.
            if start<1.3 and kind>.18+.82*ease((start-.15)/1.4):continue
            q=age/life;envelope=min(1,age*7)*(1-q)**.45
            x,y=self.position(age,side,speed,phase)
            if y<30 or y>oy+36 or x<0 or x>W:continue
            intensity=min(1,envelope*power*(.38+.62*abs(math.sin(age*8+phase))**.8))
            # Clear the readable title zone gradually after the reveal.
            if t>5.8 and 140<x<580 and 135<y<555:intensity*=1-.70*ease((t-5.8)/1.4)
            col=white if tw>.82 else gold if tw>.21 else amber
            c=color_at(col,intensity)
            if kind<.24 and age>.10:
                px,py=self.position(age-.10,side,speed,phase)
                d.line((px,py,x,y),fill=color_at(col,intensity*.72),width=max(1,round(r*.73)))
            if r>1.7 and kind>.87:
                star(d,x,y,2+r*1.8,c)
            else:
                d.ellipse((x-r,y-r,x+r,y+r),fill=c)
        # Photographic halation & glowing motes, with additive screening.
        glow=fx.filter(ImageFilter.GaussianBlur(6))
        scene=ImageChops.screen(self.bg,ImageChops.screen(self.source.point(lambda v:round(v*power)),self.haze.point(lambda v:round(v*power))))
        scene=ImageChops.screen(scene,glow)
        return ImageChops.screen(scene,fx).convert('RGBA')

def title_layers(entry):
    variant=int(entry.get('gift_variant',0))%5;accent,white,_=PALETTES[variant]
    words=entry['headline'];text=' '.join(words)
    lines=words if len(words)>1 and variant in (0,1,3) else [text]
    y=150 if variant in (0,1,3) else 250
    result=[]
    font_path=ASSETS/'gift-title.ttf'
    for i,line in enumerate(lines):
        n=150 if len(lines)>1 else 107
        font=ImageFont.truetype(str(font_path),n)
        while font.getlength(line)>620 and n>38:
            n-=1;font=ImageFont.truetype(str(font_path),n)
        h=n+43;mask=Image.new('L',(W,h));ImageDraw.Draw(mask).text((360,18),line,font=font,anchor='mt',fill=255)
        gradient=Image.new('RGB',(W,h));d=ImageDraw.Draw(gradient)
        for yy in range(h):
            f=yy/max(1,h-1)
            if f<.25:q=.77+f*.92
            elif f<.51:q=1-(f-.25)*1.45
            elif f<.76:q=.63+(f-.51)*1.40
            else:q=.98-(f-.76)*.84
            d.line((0,yy,W,yy),fill=color_at(white if f<.23 else accent,q))
        letters=gradient.convert('RGBA');letters.putalpha(mask)
        shadow=Image.new('RGBA',(W,h),(10,4,12,0));shadow.putalpha(mask.filter(ImageFilter.GaussianBlur(5)).point(lambda v:round(v*.75)))
        glow=Image.new('RGBA',(W,h),(*accent,0));glow.putalpha(mask.filter(ImageFilter.GaussianBlur(8)).point(lambda v:round(v*.42)))
        result.append((letters,mask,shadow,glow,y,5.9+i*.5))
        y+=h-35
    # Fine decorative separator and concise wish.
    msg_font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',29)
    words=entry['message'].split();lines=[];line=''
    for w in words:
        word=(line+' '+w).strip()
        if line and msg_font.getlength(word)>590:lines.append(line);line=w
        else:line=word
    if line:lines.append(line)
    msg=Image.new('RGBA',(W,58+len(lines)*40));d=ImageDraw.Draw(msg)
    d.line((272,12,344,12),fill=(*accent,200),width=1);d.line((376,12,448,12),fill=(*accent,200),width=1)
    d.polygon([(360,6),(367,12),(360,18),(353,12)],fill=(*white,240))
    for i,line in enumerate(lines):d.text((360,36+i*40),line,font=msg_font,anchor='mt',fill=(*white,255),stroke_width=1,stroke_fill=(23,12,16,220))
    return result,(msg,y+14,7.5)
def with_title(scene,t,layers):
    parts,(msg,y,start)=layers
    for im,mask,shadow,glow,py,begin in parts:
        q=ease((t-begin)/1.0)
        if q<=0:continue
        yy=py+round(16*(1-q))
        scene.alpha_composite(fade(shadow,q),(0,yy+4));scene.alpha_composite(fade(glow,q),(0,yy))
        scene.alpha_composite(fade(im,q),(0,yy))
        # A traveling specular highlight confined to each letter.
        w,h=mask.size;cx=(w+160)*((t-begin)%2.9/2.9)-80
        band=Image.new('L',(w,1));band.putdata([round(175*math.exp(-((x-cx)/27)**2)) for x in range(w)])
        shine=Image.new('RGBA',im.size,(255,255,238,0));shine.putalpha(ImageChops.multiply(mask,band.resize((w,h))))
        scene.alpha_composite(fade(shine,q),(0,yy))
    q=ease((t-start)/.85)
    if q:scene.alpha_composite(fade(msg,q),(0,y))
    return scene
def render(bg,entry,tmp,seconds=12,fps=24):
    if entry.get('visual_style')=='gift-opening-v6':
        from gift_open_motion import OpeningGift
        gift=OpeningGift(bg,entry)
    else:gift=MagicGift(bg,entry)
    layers=title_layers(entry)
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
            final=with_title(scene,t,layers).convert('RGB')
            proc.stdin.write(final.tobytes())
        final.resize((1080,1920),Image.Resampling.LANCZOS).save(tmp/'card.png')
    finally:
        proc.stdin.close()
        if clean:clean.stdin.close()
        rc=proc.wait();cc=clean.wait() if clean else 0
        if rc or cc:raise RuntimeError('Stardust video export failed')
