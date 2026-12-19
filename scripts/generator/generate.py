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

def make_art(rng, title, message, motif, palette):
    dark, light, gold, cream = palette
    # Smooth atmospheric vignette.
    small = Image.new("RGB", (180,270))
    pixels = []
    for y in range(270):
        for x in range(180):
            t = max(0, 1-math.hypot((x-90)/97,(y-115)/175))**1.8
            pixels.append(tuple(round(a+(b-a)*t) for a,b in zip(dark,light)))
    small.putdata(pixels)
    base = small.resize((W,H), Image.Resampling.BICUBIC).convert("RGBA")
    haze = Image.new("RGBA", base.size)
    d = ImageDraw.Draw(haze)
    for _ in range(40):
        x,y = rng.randrange(W),rng.randrange(H)
        if 115<x<605 and 345<y<800: continue
        r=rng.randrange(5,35)
        d.ellipse((x-r,y-r,x+r,y+r),fill=(*gold,rng.randrange(13,65)))
    base = Image.alpha_composite(base,haze.filter(ImageFilter.GaussianBlur(13)))
    overlay = Image.new("RGBA",base.size)
    d=ImageDraw.Draw(overlay)
    d.rounded_rectangle((28,28,W-28,H-28),radius=22,outline=(*gold,190),width=2)
    d.rounded_rectangle((39,39,W-39,H-39),radius=18,outline=(*gold,78),width=1)
    for cx,cy in [(67,67),(W-67,67),(67,H-67),(W-67,H-67)]:
        star(d,cx,cy,14,(*gold,230))
        d.ellipse((cx-22,cy-22,cx+22,cy+22),outline=(*gold,100),width=1)
    # Decorative motif, confined to upper area.
    if motif == "fireworks":
        for cx,cy,r in [(360,200,105),(174,285,65),(546,285,65)]:
            for i in range(24):
                a=i*math.tau/24
                r2=r*rng.uniform(.78,1.08)
                x,y=cx+math.cos(a)*r2,cy+math.sin(a)*r2
                d.line((cx+math.cos(a)*r*.18,cy+math.sin(a)*r*.18,x,y),fill=(*gold,170),width=2)
                star(d,x,y,4,(*cream,215))
            d.ellipse((cx-5,cy-5,cx+5,cy+5),fill=(*cream,255))
    elif motif == "heart":
        pts=[]
        for i in range(181):
            t=math.tau*i/180
            pts.append((360+7*16*math.sin(t)**3,228-7*(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t))))
        d.line(pts, fill=(*gold,240),width=4)
        for i in range(0,len(pts),9):
            star(d,*pts[i],5,(*cream,220))
        for cx in (183,537): star(d,cx,238,18,(*gold,200))
    else:
        # Stylized botanical tree drawn with leaf-shaped golden branches.
        d.line((360,110,360,320),fill=(*gold,220),width=3)
        for i in range(7):
            y=145+i*24
            r=20+i*12
            for sign in (-1,1):
                x=360+sign*r
                d.line((360,y+23,x,y-12),fill=(*gold,210),width=3)
                for j in range(1,5):
                    xx=360+(x-360)*j/5
                    yy=y+23-35*j/5
                    d.line((xx,yy,xx+sign*13,yy-19),fill=(*gold,160),width=2)
                star(d,x,y-12,5,(*cream,220))
        star(d,360,95,18,(*cream,255))
    for y in (347,849):
        d.line((125,y,323,y),fill=(*gold,150),width=1)
        d.line((397,y,595,y),fill=(*gold,150),width=1)
        star(d,360,y,12,(*gold,240))
        for x in (338,382): d.ellipse((x-2,y-2,x+2,y+2),fill=(*gold,220))
    title_lines=title.split("\n")
    size=80
    while max(font(size).getlength(s) for s in title_lines)>570: size-=2
    f=font(size)
    top=410 if len(title_lines)==3 else 445
    for i,line in enumerate(title_lines):
        y=top+i*(size+8)
        d.text((362,y+3),line,font=f,anchor="mt",fill=(0,0,0,110))
        d.text((360,y),line,font=f,anchor="mt",fill=(*cream,255))
    f=font(29,True)
    msg=lines(message,f,510)
    for i,line in enumerate(msg):
        d.text((360,748+i*38),line,font=f,anchor="mm",fill=(*cream,238))
    # Bottom ornament.
    for i in range(5):
        for sign in (-1,1):
            x=360+sign*(23+i*34)
            y=943+(i%2)*13
            d.ellipse((x-14,y-4,x+14,y+4),fill=(*gold,100+i*15))
    star(d,360,941,21,(*gold,240))
    d.text((360,1001),"G O L D E N   W I S H E S",font=font(15),anchor="mm",fill=(*gold,220))
    base=Image.alpha_composite(base,overlay)
    particles=[]
    for _ in range(42):
        x,y=rng.randrange(75,W-75),rng.randrange(76,H-85)
        if 110<x<610 and 365<y<850: continue
        particles.append((x,y,rng.uniform(2,5),rng.random()*math.tau))
    return base,particles,gold,cream

def frame_for(base,particles,gold,cream,i):
    layer=Image.new("RGBA",base.size)
    d=ImageDraw.Draw(layer)
    t=math.tau*i/(FPS*SECONDS)
    for x,y,r,p in particles:
        brightness=(.5+.5*math.sin(t+p))**2
        y=y+5*math.sin(t+p)
        x=x+5*math.cos(t+p)
        star(d,x,y,r*(.65+.6*brightness),(*cream,int(35+205*brightness)))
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
    name=f"{day.isoformat()}-{slot+1:02d}"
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
                        "-filter_complex","[0:v]split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=3",
                        "-loop","0",str(tmp/"product.gif")],check=True)
        readable=title.replace("\n"," ")
        files={"cover":("cover.png","image/png"),"preview":("preview.mp4","video/mp4"),"product":("product.gif","image/gif")}
        assets={role:{"filename":filename,"mime_type":mime,"bytes":(tmp/filename).stat().st_size,"sha256":sha(tmp/filename)} for role,(filename,mime) in files.items()}
        description=f"{message} Send this original animated {category.lower()} greeting to someone special."
        meta={"generator_version":1,"generation_id":name,"title":readable,"slug":re.sub(r"[^a-z0-9]+","-",readable.lower()).strip("-")+"-"+name,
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
