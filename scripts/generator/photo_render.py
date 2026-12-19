"""Offline photoreal greeting renderer. Takes an original background artwork."""
import argparse
import hashlib
import json
import math
import random
import shutil
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from generate import W,H,FPS,SECONDS,font,lines,star,sha,verify

THEMES={
    'christmas': ('Christmas','Merry Christmas',['Merry','Christmas'],'May your holiday be filled with warmth, love and beautiful memories.'),
    'new-year': ('New Year','Happy New Year',['Happy New Year'],'May the new year bring you joy, peace and beautiful new beginnings.')
}
GOLD=(255,220,153)
CREAM=(255,240,215)

def text_layer(headline,message):
    canvas=Image.new('RGBA',(W,H))
    d=ImageDraw.Draw(canvas)
    y=62
    for i,title in enumerate(headline):
        size=82 if title.isdigit() else 75
        italic=(not title.isdigit())
        while font(size,italic).getlength(title)>610: size-=1
        f=font(size,italic)
        d.text((360,y+3),title,font=f,anchor='mt',fill=(0,0,0,220),stroke_width=1)
        d.text((360,y),title,font=f,anchor='mt',fill=(*GOLD,255))
        y+=size+2
    y+=18
    d.line((240,y,345,y),fill=(*GOLD,190),width=1)
    d.line((375,y,480,y),fill=(*GOLD,190),width=1)
    star(d,360,y,7,(*GOLD,255))
    f=font(24,True)
    for i,s in enumerate(lines(message,f,515)):
        d.text((360,y+23+i*32),s,font=f,anchor='mt',fill=(*CREAM,255),stroke_width=1,stroke_fill=(0,0,0,160))
    brand=font(12)
    d.text((360,1051),'G O L D E N   W I S H E S',font=brand,anchor='mm',fill=(*CREAM,200),stroke_width=1,stroke_fill=(0,0,0,120))
    return canvas

def frame_for(bg,typography,particles,theme,i):
    t=math.tau*i/(FPS*SECONDS)
    scale=1.0+0.023*(.5-.5*math.cos(t))
    # Gentle, seamless camera breathing. Text stays sharp and stationary.
    width=int(W*scale); height=int(H*scale)
    photo=bg.resize((width,height),Image.Resampling.BICUBIC).crop(((width-W)//2,(height-H)//2,(width-W)//2+W,(height-H)//2+H)).convert('RGBA')
    glow=Image.new('RGBA',photo.size); gd=ImageDraw.Draw(glow)
    layer=Image.new('RGBA',photo.size); d=ImageDraw.Draw(layer)
    for x,y,r,p in particles:
        v=(.5+.5*math.sin(2*t+p))**3
        xx=x+2*math.sin(t+p); yy=y+2*math.cos(t+p)
        gd.ellipse((xx-6,yy-6,xx+6,yy+6),fill=(255,178,63,int(65*v)))
        star(d,xx,yy,r*(.7+.5*v),(*CREAM,int(8+185*v)))
    if theme=='christmas':
        # Falling snow in the visible window, rather than across indoor objects.
        for j in range(48):
            x=620+(j*43)%90; y=376+((j*61+int(i*4.5))%300)
            fade=min(1,(y-376)/20,(676-y)/20)
            r=.9+(j%3)*.45
            d.ellipse((x-r,y-r,x+r,y+r),fill=(230,241,255,int(160*fade)))
    else:
        # Gold embers drift at the edges of the fireworks.
        for j in range(70):
            side=j%2; x=(30+(j*37)%145) if not side else (545+(j*37)%145)
            y=25+((j*53+i*3)%365)
            fade=max(0,min(1,(y-25)/20,(390-y)/25))
            r=.7+(j%4)*.55
            d.ellipse((x-r,y-r,x+r,y+r),fill=(*GOLD,int(175*fade)))
    photo=Image.alpha_composite(photo,glow.filter(ImageFilter.GaussianBlur(6)))
    photo=Image.alpha_composite(photo,layer)
    return Image.alpha_composite(photo,typography).convert('RGB')

def render(source,theme,year,out):
    category,title,headline,message=THEMES[theme]
    headline=list(headline)
    if theme=='new-year':
        headline.append(str(year))
        title+=' '+str(year)
    # The source is a local original image; no external request or credential.
    with Image.open(source) as im:
        bg=ImageOps.fit(im.convert('RGB'),(W,H),Image.Resampling.LANCZOS)
    ident=hashlib.sha256((sha(source)+theme+str(year)).encode()).hexdigest()[:16]
    name='photo-'+theme+'-'+ident
    out.mkdir(parents=True,exist_ok=True)
    dest=out/name
    if dest.exists():
        verify(dest); print('Already verified:',dest);return
    rng=random.Random(ident)
    particles=[]
    # Place sparkles only on the photo's illuminated features and edges.
    for _ in range(80):
        for _try in range(100):
            x=rng.randrange(20,W-20);y=rng.randrange(130,H-40)
            if 145<x<575 and y<340: continue
            r,g,b=bg.getpixel((x,y))
            if r>175 and g>100 and r>b*1.12: break
        else: continue
        particles.append((x,y,rng.uniform(1,3.4),rng.random()*math.tau))
    typography=text_layer(headline,message)
    tmp=Path(tempfile.mkdtemp(prefix='.photo-render-',dir=out))
    try:
        frame_for(bg,typography,particles,theme,0).save(tmp/'cover.png')
        cmd=['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-an','-c:v','libx264','-preset','fast','-crf','19','-threads','2','-pix_fmt','yuv420p','-movflags','+faststart',str(tmp/'preview.mp4')]
        with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
            try:
                for i in range(FPS*SECONDS):
                    proc.stdin.write(frame_for(bg,typography,particles,theme,i).tobytes())
            finally: proc.stdin.close()
            if proc.wait()!=0: raise RuntimeError('MP4 export failed')
        subprocess.run(['ffmpeg','-v','error','-y','-filter_complex_threads','1','-i',str(tmp/'preview.mp4'),'-filter_complex','[0:v]split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=bayer:bayer_scale=3','-loop','0',str(tmp/'product.gif')],check=True)
        files={'cover':('cover.png','image/png'),'preview':('preview.mp4','video/mp4'),'product':('product.gif','image/gif')}
        assets={role:{'filename':fn,'mime_type':mime,'bytes':(tmp/fn).stat().st_size,'sha256':sha(tmp/fn)} for role,(fn,mime) in files.items()}
        desc=message+' Share a cinematic animated '+category.lower()+' greeting.'
        meta={'generator_version':3,'generation_id':name,'title':title,'slug':title.lower().replace(' ','-')+'-'+ident,'category':category,'product_type':'GIF','access_type':'free','price':0,'status':'draft','description':desc,'seo_title':title+' – Animated Greeting Card','seo_description':desc,'keywords':[category.lower(),'animated greeting card','luxury greeting','golden wishes'],'assets':assets}
        (tmp/'product.json').write_text(json.dumps(meta,indent=2,ensure_ascii=False),encoding='utf8')
        verify(tmp);tmp.rename(dest);print('Created and verified:',dest)
    finally:
        if tmp.exists(): shutil.rmtree(tmp)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--source',type=Path,required=True)
    p.add_argument('--theme',choices=THEMES,required=True)
    p.add_argument('--year',type=int,default=2027)
    p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    render(a.source,a.theme,a.year,a.out)
