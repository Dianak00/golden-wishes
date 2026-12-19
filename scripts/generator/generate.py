"""Golden Wishes offline greeting-card factory. No account or API required."""
import argparse
import datetime as dt
import hashlib
import json
import math
import random
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, FPS, SECONDS = 720, 1080, 12, 6
FONT = Path("/usr/share/fonts/truetype/dejavu")
PALETTES = [
    ((9, 18, 34), (32, 63, 79), (219, 177, 103), (255, 239, 204)),
    ((36, 12, 26), (100, 40, 56), (235, 174, 141), (255, 232, 216)),
    ((8, 37, 32), (30, 77, 61), (222, 186, 110), (255, 238, 196)),
]
def occasion(day, slot):
    if day.month == 12 and day.day <= 24 and slot % 2 == 0:
        return ("Christmas", "Merry\nChristmas", "May your days be filled with warmth, wonder and love.", "evergreen")
    if day.month == 12 or (day.month == 1 and day.day <= 5):
        year = day.year + (day.month == 12)
        choices = [("Happy New\nYear", "May every new beginning bring you joy and beautiful memories."),
                   ("Cheers to\na New Year", "Wishing you bright moments and dreams that come true.")]
        title, message = choices[slot % 2]
        return ("New Year", title + "\n" + str(year), message, "fireworks")
    if day.month == 2 and day.day <= 14 and slot % 2 == 0:
        return ("Love", "With All\nMy Love", "Every day is more beautiful with you in it.", "heart")
    options = [
        ("Birthday", "Happy\nBirthday", "May your special day sparkle with joy and unforgettable moments.", "fireworks"),
        ("Thinking of You", "Thinking\nof You", "Sending a little light and warmth your way today.", "heart"),
        ("Encouragement", "Believe\nin Yourself", "Beautiful things take time. Keep going, one day at a time.", "evergreen"),
    ]
    return options[(day.toordinal() + slot) % len(options)]

def font(size, italic=False):
    return ImageFont.truetype(str(FONT / ("DejaVuSerif-Italic.ttf" if italic else "DejaVuSerif.ttf")), size)

def lines(text, f, maxwidth):
    result, row = [], ""
    for word in text.split():
        new = (row + " " + word).strip()
        if row and f.getlength(new) > maxwidth:
            result.append(row)
            row = word
        else:
            row = new
    return result + [row]

def star(d, x, y, r, color):
    d.polygon([(x, y-r), (x+r*.18,y-r*.18),(x+r,y),(x+r*.18,y+r*.18),
               (x,y+r),(x-r*.18,y+r*.18),(x-r,y),(x-r*.18,y-r*.18)], fill=color)

def glow_layer(base, lights, radius=12):
    layer=Image.new("RGBA",base.size)
    d=ImageDraw.Draw(layer)
    for x,y,r,color in lights:
        d.ellipse((x-r,y-r,x+r,y+r),fill=color)
    return Image.alpha_composite(base,layer.filter(ImageFilter.GaussianBlur(radius)))

def make_art(rng,title,message,motif,palette):
    dark,light,gold,cream=palette
    if motif=="evergreen":
        dark,light,gold,cream=(4,15,24),(36,79,79),(241,186,94),(255,240,212)
    elif motif=="fireworks":
        dark,light,gold,cream=(9,8,24),(52,37,78),(246,187,98),(255,234,195)
    else:
        dark,light,gold,cream=(25,6,22),(100,40,65),(237,170,157),(255,231,216)
    small=Image.new("RGB",(180,270))
    px=[]
    for y in range(270):
        for x in range(180):
            t=max(0,1-math.hypot((x-90)/115,(y-148)/155))**1.5
            n=rng.randrange(-2,3)
            px.append(tuple(max(0,min(255,round(a+(b-a)*t)+n)) for a,b in zip(dark,light)))
    small.putdata(px)
    base=small.resize((W,H),Image.Resampling.BICUBIC).convert("RGBA")
    haze=[]
    for _ in range(110):
        x,y=rng.randrange(W),rng.randrange(H)
        if 115<x<605 and 40<y<410: continue
        r=rng.randrange(4,32)
        haze.append((x,y,r,(*gold,rng.randrange(10,65))))
    base=glow_layer(base,haze,13)
    art=Image.new("RGBA",base.size); d=ImageDraw.Draw(art)
    lights=[]; motion=[]
    if motif=="evergreen":
        # Mountain ranges with a snowy foreground, distant village, illuminated tree.
        for depth, ground, col in [(0,720,(25,49,67)),(1,795,(22,52,62)),(2,887,(18,43,47))]:
            pts=[(-30,H),(-30,ground)]
            x=-30
            while x<790:
                pts.append((x,ground-rng.randint(20,100 if depth==0 else 60)))
                x+=rng.randint(28,85)
            pts.extend([(W,H)])
            d.polygon(pts,fill=(*col,255))
        for _ in range(68):
            x=rng.randrange(-30,W+30); y=rng.randrange(760,965); h=rng.randint(30,105)
            c=(13,35,39) if y>850 else (24,60,65)
            for q in range(5):
                top=y-h+q*h*.15; width=h*(.13+q*.055)
                d.polygon([(x,top),(x-width,top+h*.36),(x+width,top+h*.36)],fill=(*c,255))
        # Main tree: thousands of needles, layered from far to near.
        cx,top,bottom=360,441,950
        d.ellipse((130,910,590,1014),fill=(5,18,24,255))
        d.rectangle((342,887,378,966),fill=(86,51,36,255))
        for q in range(27):
            y=top+q*18
            hw=14+q*8.5
            pts=[(cx+6,y-44)]
            for j in range(19):
                x=cx-hw+2*hw*j/18
                yy=y+30-28*abs(x-cx)/max(1,hw)+rng.randrange(-12,13)
                pts.append((x,yy))
            pts.append((cx-6,y-36))
            green=(rng.randint(12,22),rng.randint(55,85),rng.randint(47,75),255)
            d.polygon(pts,fill=green)
            for j in range(145):
                x=cx+rng.uniform(-hw,hw); yy=y+rng.uniform(-15,26)-22*abs(x-cx)/max(1,hw)
                side=1 if x>cx else -1
                c=rng.choice([(30,99,76,230),(46,123,91,180),(84,149,118,160),(10,45,40,230),(119,172,151,110)])
                d.line((x-side*8,yy-10,x+side*rng.uniform(4,20),yy+rng.uniform(4,14)),fill=c,width=1)
        # Gold ribbons crossing the branches.
        for j in range(5):
            yy=545+j*80; width=50+j*32
            pts=[(cx-width+2*width*k/80,yy+19*math.sin(math.pi*k/80)+9*k/80) for k in range(81)]
            d.line(pts,fill=(122,75,29,245),width=9)
            d.line([(x,y-2) for x,y in pts],fill=(232,170,75,255),width=4)
            d.line([(x,y-4) for x,y in pts],fill=(255,226,139,220),width=1)
        # Spherical ornaments, detailed highlights and warm lights.
        for j in range(48):
            y=rng.uniform(535,925); hw=(y-top)*.40
            x=cx+rng.uniform(-hw,hw); r=rng.uniform(6,15)
            col=rng.choice([(179,32,38),(221,160,53),(155,67,43),(224,208,160)])
            d.ellipse((x-r,y-r,x+r,y+r),fill=(col[0]//2,col[1]//2,col[2]//2,255),outline=(*gold,180),width=1)
            for k in range(9,0,-1):
                rr=r*k/10; xx=x-r*.18; yy=y-r*.18
                c=tuple(min(255,int(ch*(1.35-k*.055))) for ch in col)
                d.ellipse((xx-rr,yy-rr,xx+rr,yy+rr),fill=(*c,255))
            d.ellipse((x-r*.45,y-r*.5,x-r*.1,y-r*.18),fill=(255,244,206,220))
            d.rectangle((x-2,y-r-3,x+2,y-r+1),fill=(*gold,255))
        for _ in range(120):
            y=rng.uniform(487,931); x=cx+rng.uniform(-(y-top)*.42,(y-top)*.42)
            r=rng.uniform(1.5,3.7); col=(255,220,137,255)
            lights.append((x,y,6,(*gold,140))); motion.append(("twinkle",x,y,r,rng.random()*math.tau))
            d.ellipse((x-r,y-r,x+r,y+r),fill=col)
        star(d,cx,top-11,36,(*gold,255)); star(d,cx,top-11,23,(*cream,255))
        lights.append((cx,top-11,25,(*gold,255)))
        # Gift boxes and snow banks.
        for x,y,w,h,c in [(164,958,74,47,(109,25,38)),(245,982,66,43,(157,105,43)),(460,969,78,55,(100,33,42)),(526,987,60,34,(42,95,86))]:
            d.rectangle((x,y-h,x+w,y),fill=(*c,255),outline=(*gold,170),width=2)
            d.rectangle((x+w*.44,y-h,x+w*.55,y),fill=(*gold,255))
            d.line((x,y-h*.55,x+w,y-h*.55),fill=(*gold,230),width=5)
            d.arc((x+w*.25,y-h-16,x+w*.51,y-h+4),0,360,fill=(*gold,255),width=3)
            d.arc((x+w*.49,y-h-16,x+w*.76,y-h+4),0,360,fill=(*gold,255),width=3)
        d.line([(42,1004),(142,988),(250,1011),(390,1001),(574,1015),(678,992)],fill=(143,183,187,100),width=3)
        for _ in range(120): motion.append(("snow",rng.uniform(25,695),rng.uniform(20,1045),rng.uniform(.8,3.4),rng.random()*math.tau))
    elif motif=="fireworks":
        # Waterfront skyline and dynamically blossoming, trailing fireworks.
        d.rectangle((0,910,W,H),fill=(7,12,25,255))
        for i in range(42):
            x=rng.randrange(-20,W); y=rng.randrange(772,920); w=rng.randrange(16,48)
            col=rng.choice([(18,22,39),(22,26,43),(12,16,31)])
            d.rectangle((x,y,x+w,935),fill=(*col,255))
            for wy in range(y+10,928,12):
                for wx in range(x+5,x+w-3,8):
                    if rng.random()<.49: d.rectangle((wx,wy,wx+2,wy+4),fill=(*gold,rng.randint(90,255)))
            if rng.random()<.2: d.line((x+w/2,y,x+w/2,y-26),fill=(*gold,150),width=1)
        d.line((0,935,W,935),fill=(*gold,150),width=2)
        for j in range(450):
            x=rng.randrange(W); y=rng.randrange(941,1054); w=rng.randint(3,28)
            c=rng.choice([gold,(180,104,181),(100,146,197)])
            d.line((x,y,x+w,y),fill=(*c,rng.randint(12,100)),width=rng.choice([1,1,2]))
        bursts=[(162,520,124,(255,183,87)),(540,530,142,(255,205,123)),(360,686,173,(239,144,191)),(102,757,90,(116,181,244)),(610,768,100,(255,205,128))]
        for idx,(cx,cy,r,col) in enumerate(bursts):
            lights.append((cx,cy,26,(*col,145)))
            # Rich multi-layered static trails and individual dynamic filaments.
            for n in range(84):
                a=n*math.tau/84+rng.uniform(-.018,.018)
                dist=r*rng.uniform(.57,1.08); phase=idx*.8
                for k in range(12):
                    t=(k+1)/12
                    xx=cx+math.cos(a)*dist*t; yy=cy+math.sin(a)*dist*t+24*t*t
                    prev=max(0,t-.09)
                    d.line((cx+math.cos(a)*dist*prev,cy+math.sin(a)*dist*prev+24*prev*prev,xx,yy),
                           fill=(*col,int(18+145*t*t)),width=1)
                xx=cx+math.cos(a)*dist; yy=cy+math.sin(a)*dist+24
                d.ellipse((xx-1.4,yy-1.4,xx+1.4,yy+1.4),fill=(*cream,220))
                motion.append(("burst",cx,cy,dist,(a,phase,col)))
            star(d,cx,cy,10,(*cream,235))
        for _ in range(90):
            x=rng.uniform(25,695); y=rng.uniform(450,895)
            motion.append(("twinkle",x,y,rng.uniform(.7,4),rng.random()*math.tau))
    else:
        # Floral heart, hundreds of curved petals and gilded leaves.
        for idx in range(25):
            t=math.tau*idx/25
            cx=360+13.2*16*math.sin(t)**3; cy=706-12*(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t))
            radius=rng.uniform(19,39)
            for n in range(7):
                a=rng.uniform(0,math.tau); x=cx+math.cos(a)*(radius+14); y=cy+math.sin(a)*(radius+14)
                d.ellipse((x-18,y-8,x+18,y+8),fill=(74,106,70,190),outline=(197,166,100,155),width=1)
            for ring in range(5,0,-1):
                r=radius*ring/5
                for j in range(7):
                    a=j*math.tau/7+ring*.6; x=cx+math.cos(a)*r*.64; y=cy+math.sin(a)*r*.64
                    shade=rng.choice([(126,24,61),(178,42,79),(223,87,117),(246,156,161)])
                    d.ellipse((x-r*.55,y-r*.41,x+r*.55,y+r*.41),fill=(*shade,240),outline=(255,174,159,160),width=1)
            star(d,cx,cy,3,(*cream,240)); lights.append((cx,cy,10,(*gold,65)))
        for _ in range(125):
            x=rng.uniform(25,695); y=rng.uniform(415,1035)
            motion.append(("twinkle",x,y,rng.uniform(.8,4),rng.random()*math.tau))
    base=Image.alpha_composite(base,art)
    base=glow_layer(base,lights,8)
    # Sophisticated top typography with soft shadow and unobtrusive frame.
    layer=Image.new("RGBA",base.size); d=ImageDraw.Draw(layer)
    d.rounded_rectangle((20,20,W-20,H-20),radius=25,outline=(*gold,170),width=2)
    d.rounded_rectangle((28,28,W-28,H-28),radius=21,outline=(*gold,60),width=1)
    for cx,cy in [(51,51),(W-51,51),(51,H-51),(W-51,H-51)]:
        star(d,cx,cy,14,(*gold,240))
    tlines=title.split("\n")
    size=74
    while max(font(size).getlength(s) for s in tlines)>615: size-=2
    f=font(size)
    top=70 if len(tlines)==3 else 95
    for j,line in enumerate(tlines):
        y=top+j*(size+4)
        d.text((362,y+3),line,font=f,anchor="mt",fill=(0,0,0,240),stroke_width=1)
        d.text((360,y),line,font=f,anchor="mt",fill=(*cream,255))
    yy=top+len(tlines)*(size+4)+12
    d.line((130,yy,335,yy),fill=(*gold,180),width=1)
    d.line((385,yy,590,yy),fill=(*gold,180),width=1)
    star(d,360,yy,10,(*gold,255))
    f=font(25,True)
    for j,line in enumerate(lines(message,f,600)):
        d.text((360,yy+22+j*32),line,font=f,anchor="mt",fill=(*cream,245))
    d.text((360,1041),"G O L D E N   W I S H E S",font=font(14),anchor="mm",fill=(*cream,220))
    base=Image.alpha_composite(base,layer)
    return base,motion,gold,cream

def frame_for(base,particles,gold,cream,i):
    layer=Image.new("RGBA",base.size); d=ImageDraw.Draw(layer)
    t=i/(FPS*SECONDS); phase=math.tau*t
    for kind,x,y,r,p in particles:
        if kind=="snow":
            # Snow fades in/out at edges of scene and wraps each loop.
            yy=420+(y-420+625*t)%625
            xx=x+9*math.sin(phase+p)
            fade=min(1,(yy-420)/36,(1045-yy)/36)
            d.ellipse((xx-r,yy-r,xx+r,yy+r),fill=(*cream,int(150*max(0,fade))))
        elif kind=="burst":
            a,offset,col=p
            q=(t+offset/math.tau)%1
            if q<.72:
                reach=r*(.2+.95*min(1,q/.48)); fade=math.sin(math.pi*q/.72)**1.5
                for k in range(1,5):
                    v=reach*(1-k*.075); xx=x+math.cos(a)*v; yy=y+math.sin(a)*v+24*(v/r)**2
                    v2=v-reach*.10
                    d.line((xx,yy,x+math.cos(a)*v2,y+math.sin(a)*v2+24*(v2/r)**2),fill=(*col,int(210*fade*(1-k*.15))),width=2)
                star(d,x+math.cos(a)*reach,y+math.sin(a)*reach+24*(reach/r)**2,2.8,(*cream,int(255*fade)))
        else:
            b=(.5+.5*math.sin(phase*2+p))**2
            xx=x+3*math.cos(phase+p); yy=y+3*math.sin(phase+p)
            star(d,xx,yy,r*(.7+.7*b),(*cream,int(15+240*b)))
    return Image.alpha_composite(base,layer).convert("RGB")

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def verify(folder):
    meta=json.loads((folder/"product.json").read_text(encoding="utf8"))
    if set(meta["assets"]) != {"cover","preview","product"}:
        raise ValueError("Incomplete roles")
    for role,a in meta["assets"].items():
        path=folder/a["filename"]
        if path.stat().st_size != a["bytes"] or not 0<a["bytes"]<=50_000_000 or sha(path)!=a["sha256"]:
            raise ValueError(f"Invalid asset: {role}")
    with Image.open(folder/"cover.png") as im:
        assert im.size==(W,H)
    with Image.open(folder/"product.gif") as im:
        assert im.size==(W,H) and im.n_frames>1 and im.info.get("loop")==0
    data=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(folder/"preview.mp4")]))
    stream=data["streams"][0]
    assert stream["codec_name"]=="h264" and (stream["width"],stream["height"])==(W,H)
    assert abs(float(data["format"]["duration"])-SECONDS)<.2
    return meta

def generate(day,slot,out):
    name=f"{day.isoformat()}-{slot+1:02d}-v2"
    dest=out/name
    if dest.exists():
        verify(dest)
        print(f"Already verified: {dest}",flush=True)
        return
    rng=random.Random(int(hashlib.sha256(name.encode()).hexdigest(),16))
    category,title,message,motif=occasion(day,slot)
    palette=PALETTES[(day.toordinal()+slot)%len(PALETTES)]
    base,particles,gold,cream=make_art(rng,title,message,motif,palette)
    tmp=Path(tempfile.mkdtemp(prefix=".render-",dir=out))
    try:
        frame_for(base,particles,gold,cream,0).save(tmp/"cover.png")
        cmd=["ffmpeg","-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-",
             "-an","-c:v","libx264","-preset","fast","-crf","20","-threads","2","-pix_fmt","yuv420p","-movflags","+faststart",str(tmp/"preview.mp4")]
        with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
            try:
                for i in range(FPS*SECONDS):
                    proc.stdin.write(frame_for(base,particles,gold,cream,i).tobytes())
            finally:
                proc.stdin.close()
            if proc.wait()!=0: raise RuntimeError("MP4 export failed")
        subprocess.run(["ffmpeg","-v","error","-y","-filter_complex_threads","1","-i",str(tmp/"preview.mp4"),
                        "-filter_complex","[0:v]split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=bayer:bayer_scale=3",
                        "-loop","0",str(tmp/"product.gif")],check=True)
        readable=title.replace("\n"," ")
        files={"cover":("cover.png","image/png"),"preview":("preview.mp4","video/mp4"),"product":("product.gif","image/gif")}
        assets={role:{"filename":filename,"mime_type":mime,"bytes":(tmp/filename).stat().st_size,"sha256":sha(tmp/filename)} for role,(filename,mime) in files.items()}
        description=f"{message} Send this original animated {category.lower()} greeting to someone special."
        meta={"generator_version":2,"generation_id":name,"title":readable,"slug":re.sub(r"[^a-z0-9]+","-",readable.lower()).strip("-")+"-"+name,
              "category":category,"product_type":"GIF","access_type":"free","price":0,"status":"draft","description":description,
              "seo_title":f"{readable} – Free Animated Greeting Card","seo_description":description,
              "keywords":[category.lower(),"animated greeting card","digital wishes","free greeting","golden wishes"],"assets":assets}
        (tmp/"product.json").write_text(json.dumps(meta,indent=2,ensure_ascii=False),encoding="utf8")
        verify(tmp)
        tmp.rename(dest)
        print(f"Created and verified: {dest}",flush=True)
    finally:
        if tmp.exists(): shutil.rmtree(tmp)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--date",type=dt.date.fromisoformat,default=dt.date.today())
    p.add_argument("--count",type=int,choices=(1,2),default=2)
    p.add_argument("--out",type=Path,required=True)
    a=p.parse_args()
    a.out.mkdir(parents=True,exist_ok=True)
    for i in range(a.count): generate(a.date,i,a.out)
