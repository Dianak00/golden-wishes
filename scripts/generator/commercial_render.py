"""Offline processing of original artwork packs; no AI inference or publishing."""
import argparse, json, hashlib, math, random, re, shutil, subprocess, tempfile, zipfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter, ImageChops

W,H,FPS,SECONDS=1080,1920,24,12
FONT=Path('/usr/share/fonts/truetype/dejavu')
def font(size,italic=False):
    return ImageFont.truetype(str(FONT/('DejaVuSerif-Italic.ttf' if italic else 'DejaVuSerif.ttf')),size)
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
def run(args):
    subprocess.run(['ffmpeg','-v','error','-y','-threads','2',*args],check=True)
def wrap(text,f,maxwidth):
    out=[]; s=''
    for word in text.split():
        candidate=(s+' '+word).strip()
        if s and f.getlength(candidate)>maxwidth: out.append(s);s=word
        else: s=candidate
    if s:out.append(s)
    return out
def typography(entry):
    layer=Image.new('RGBA',(W,H));d=ImageDraw.Draw(layer)
    y=225
    gold=(255,220,159,255);cream=(255,246,231,255)
    for line in entry['headline']:
        n=142
        while font(n,True).getlength(line)>850 and n>45:n-=1
        f=font(n,True)
        d.text((540,y+4),line,font=f,anchor='mt',fill=(35,7,5,180))
        d.text((540,y),line,font=f,anchor='mt',fill=gold,stroke_width=1,stroke_fill=(119,64,30,180))
        y+=n+12
    y+=26
    for x1,x2 in [(350,520),(560,730)]:d.line((x1,y,x2,y),fill=gold,width=2)
    d.polygon([(540,y-9),(549,y),(540,y+9),(531,y)],fill=gold)
    f=font(37)
    for j,line in enumerate(wrap(entry['message'],f,800)):
        d.text((540,y+43+j*56),line,font=f,anchor='mt',fill=cream,stroke_width=1,stroke_fill=(43,18,15,180))
    return layer
# Cinematic motion rendered offline with Pillow and streamed to FFmpeg.
# 720x1280 effect canvas; composited over a native-size 1080x1920 export.
EW,EH=720,1280
MOTION_VERSION='motion-v2'
def ease(x):
    x=max(0.,min(1.,x))
    return x*x*(3-2*x)
def opacity(im,alpha):
    if alpha>=.999:return im
    out=im.copy();out.putalpha(im.getchannel('A').point(lambda v:int(v*alpha)))
    return out
def title_parts(entry):
    result=[]
    y=150; gold=(255,220,159,255);cream=(255,246,231,255)
    for j,line in enumerate(entry['headline']):
        n=95
        while font(n,True).getlength(line)>565 and n>30:n-=1
        f=font(n,True)
        layer=Image.new('RGBA',(EW,n+24));d=ImageDraw.Draw(layer)
        d.text((360,7),line,font=f,anchor='mt',fill=(38,10,4,210))
        d.text((360,4),line,font=f,anchor='mt',fill=gold,stroke_width=1,stroke_fill=(146,77,34,190))
        mask=Image.new('L',layer.size)
        ImageDraw.Draw(mask).text((360,4),line,font=f,anchor='mt',fill=255)
        glow=Image.new('RGBA',layer.size,(255,182,73,0))
        glow.putalpha(mask.filter(ImageFilter.GaussianBlur(8)).point(lambda v:int(v*.76)))
        result.append((layer,mask,glow,y,0.45+j*0.95,True))
        y+=n+8
    y+=16
    layer=Image.new('RGBA',(EW,22));d=ImageDraw.Draw(layer)
    for x1,x2 in [(233,346),(374,487)]:d.line((x1,10,x2,10),fill=gold,width=2)
    d.polygon([(360,4),(366,10),(360,16),(354,10)],fill=gold)
    result.append((layer,None,None,y,2.45,False))
    for j,line in enumerate(wrap(entry['message'],font(25),535)):
        layer=Image.new('RGBA',(EW,44)); d=ImageDraw.Draw(layer)
        d.text((360,3),line,font=font(25),anchor='mt',fill=cream,stroke_width=1,stroke_fill=(43,18,15,175))
        result.append((layer,None,None,y+40+j*36,3.1+j*.5,False))
    return result
def sprite(radius,color):
    size=radius*2+1
    layer=Image.new('RGBA',(size,size),(*color,0))
    alpha=Image.new('L',(size,size))
    alpha.putdata([int(255*max(0,1-(math.hypot(x-radius,y-radius)/radius))**2.6)
        for y in range(size) for x in range(size)])
    layer.putalpha(alpha);return layer
def sparkle(d,x,y,r,a):
    if a<5:return
    d.polygon([(x,y-r*1.9),(x+r*.18,y-r*.18),(x+r,y),(x+r*.18,y+r*.18),(x,y+r*1.9),(x-r*.18,y+r*.18),(x-r,y),(x-r*.18,y-r*.18)],fill=(255,229,167,a))
    d.ellipse((x-1.2,y-1.2,x+1.2,y+1.2),fill=(255,255,236,a))
def motion_frame(t,parts,particles,sprites,anchors):
    layer=Image.new('RGBA',(EW,EH))
    # Local illumination over the existing candles; no hard-edged flashing.
    for x,y,p in anchors:
        glow=sprites[48]; amplitude=.36+.16*math.sin(t*5+p)+.08*math.sin(t*11+p)
        layer.alpha_composite(opacity(glow,amplitude),(int(x)-48,int(y)-48))
    # Suspended gold dust and softly drifting glitter, avoiding the headline centre.
    stars=Image.new('RGBA',(EW,EH));d=ImageDraw.Draw(stars)
    for x,y,r,p,v,side in particles:
        yy=(y-v*t)%EH;xx=x+14*math.sin(t*.8+p)
        if 126<xx<594 and 118<yy<495:continue
        twinkle=(.5+.5*math.sin(t*2.5+p))**3
        alpha=int(40+190*twinkle)
        if twinkle>.40:
            g=sprites[12];layer.alpha_composite(opacity(g,twinkle*.65),(int(xx)-12,int(yy)-12))
        if r>2.1:sparkle(d,xx,yy,r*(.75+.35*twinkle),alpha)
        else:d.ellipse((xx-r,yy-r,xx+r,yy+r),fill=(255,217,137,alpha))
    # Two streams of fine glitter travel in curling paths from the lower border.
    for start,side in ((.6,-1),(2.0,1),(7.25,-1),(8.25,1)):
        p=(t-start)/3.0
        if not 0<p<1.18:continue
        for k in range(58):
            q=p-k*.006
            if not 0<q<1:continue
            x=360+side*(297-190*q+55*math.sin(q*math.pi*2))
            y=1140-1010*q
            x+=math.sin(k*2.39)*18;y+=math.cos(k*1.71)*12
            a=int(220*math.sin(q*math.pi)**.5*(1-k/64))
            if k%7==0:sparkle(d,x,y,3.9,a)
            else:d.ellipse((x-1.4,y-1.4,x+1.4,y+1.4),fill=(255,218,134,a))
    # Larger, unmistakable starbursts at different moments; short smooth pulses.
    hero=[(80,102),(630,162),(151,249),(559,292),(107,465),(620,515),
          (171,616),(558,739),(90,925),(630,1018),(278,1118),(490,1160)]
    for k,(x,y) in enumerate(hero):
        cycle=(t-.24*k)%3.7
        strength=math.sin(math.pi*cycle/.94)**2 if cycle<.94 else 0
        if strength<.025:continue
        layer.alpha_composite(opacity(sprites[48],strength*.66),(x-48,y-48))
        sparkle(d,x,y,5+10*strength,int(255*strength))
        # Fine diagonal rays complement the four-point main star.
        r=10*strength
        d.line((x-r,y-r,x+r,y+r),fill=(255,210,135,int(150*strength)),width=1)
        d.line((x-r,y+r,x+r,y-r),fill=(255,210,135,int(150*strength)),width=1)
    layer=Image.alpha_composite(layer,stars)
    # Separate title and message lines rise, fade in, and hold for reading.
    for im,mask,glow,y,start,is_title in parts:
        reveal=ease((t-start)/.85)
        if reveal<=0:continue
        py=y+int((1-reveal)*22)
        if is_title:
            layer.alpha_composite(opacity(glow,reveal*(.62+.18*math.sin(t*2))),(0,py))
        layer.alpha_composite(opacity(im,reveal),(0,py))
        if is_title:
            # A broad moving specular highlight restricted to the letter shapes.
            for sweep in (2.0,6.4,9.4):
                phase=(t-sweep)/1.65
                if not 0<phase<1:continue
                center=-110+940*phase
                strip=Image.new('L',(EW,1))
                strip.putdata([int(255*math.exp(-((x-center)/72)**2)*reveal) for x in range(EW)])
                shine=Image.new('RGBA',im.size,(255,255,221,0))
                shine.putalpha(ImageChops.multiply(mask,strip.resize(im.size)))
                layer.alpha_composite(shine,(0,py))
                cx=int(center)
                if 0<cx<EW:
                    ys=[yy for yy in range(2,im.height-2) if mask.getpixel((cx,yy))>220]
                    if ys:
                        yy=ys[0]+py
                        glints=Image.new('RGBA',(EW,EH));gd=ImageDraw.Draw(glints)
                        strength=math.sin(math.pi*phase)**.6
                        sparkle(gd,cx,yy,8+3*strength,int(230*strength))
                        layer.alpha_composite(glints)
    return layer
def render_motion(bg,entry,tmp):
    parts=title_parts(entry)
    rng=random.Random(entry['id'])
    particles=[]
    for _ in range(110):
        side=rng.choice((-1,1));x=rng.uniform(14,210) if side<0 else rng.uniform(510,706)
        if rng.random()<.25:x=rng.uniform(20,700)
        particles.append((x,rng.uniform(0,EH),rng.uniform(.65,4.1),rng.uniform(0,math.tau),rng.uniform(8,46),side))
    # Backward compatibility for the two original artwork pack entries.
    known_points={'birthday-blush-luxury-01':[[.65,.42],[.70,.45],[.73,.47]],
                  'love-roses-luxury-01':[[.88,.285],[.086,.38],[.74,.69]]}
    anchors=[(x*EW,y*EH,i*2.4) for i,(x,y) in enumerate(entry.get('glow_points',known_points.get(entry['id'],[])))]
    sprites={r:sprite(r,(255,173,64)) for r in (12,48)}
    cmd=['ffmpeg','-v','error','-y','-threads','2','-f','rawvideo','-pixel_format','rgba','-video_size',f'{EW}x{EH}','-framerate',str(FPS),'-i','-',
        '-loop','1','-framerate',str(FPS),'-i',str(tmp/'background.png'),'-filter_complex_threads','1',
        '-filter_complex',f'[0:v]scale={W}:{H}:flags=bicubic[fx];[1:v][fx]overlay=0:0:format=auto,format=yuv420p',
        '-t',str(SECONDS),'-an','-c:v','libx264','-preset','fast','-crf','19','-threads','2','-movflags','+faststart',str(tmp/'card.mp4')]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
        try:
            for i in range(FPS*SECONDS):
                fx=motion_frame(i/FPS,parts,particles,sprites,anchors)
                proc.stdin.write(fx.tobytes())
        finally:proc.stdin.close()
        if proc.wait():raise RuntimeError('Cinematic export failed')

def export(entry,source,out):
    ident=entry['id']
    if not re.fullmatch('[a-z0-9][a-z0-9-]{1,75}',ident):raise ValueError('Invalid artwork ID')
    dest=out/('premium-'+ident+'-'+MOTION_VERSION)
    if dest.exists():
        meta=json.loads((dest/'listing.json').read_text(encoding='utf8'))
        if meta['source_sha256']!=sha(source) or meta['creative_spec']!=entry:raise ValueError('Existing ID has changed; choose a new ID')
        for fn,digest in meta['sha256'].items():
            if sha(dest/fn)!=digest:raise ValueError('Existing file failed verification: '+fn)
        return False
    tmp=Path(tempfile.mkdtemp(prefix='.render-',dir=out))
    try:
        with Image.open(source) as im:
            bg=ImageOps.fit(im.convert('RGB'),(W,H),Image.Resampling.LANCZOS)
        overlay=typography(entry)
        Image.alpha_composite(bg.convert('RGBA'),overlay).convert('RGB').save(tmp/'card.png')
        bg.save(tmp/'background.png')
        render_motion(bg,entry,tmp)
        run(['-i',str(tmp/'card.mp4'),'-filter_complex_threads','1','-filter_complex','fps=10,scale=540:960:flags=lanczos,split[a][b];[a]palettegen=max_colors=192[p];[b][p]paletteuse=dither=bayer:bayer_scale=4','-loop','0',str(tmp/'card.gif')])
        watermark=Image.new('RGBA',(W,H));d=ImageDraw.Draw(watermark)
        for y in (765,1125,1485):
            d.text((540,y),'GOLDEN WISHES  •  PREVIEW',font=font(37),anchor='mm',fill=(255,255,255,145),stroke_width=1,stroke_fill=(0,0,0,125))
        watermark.save(tmp/'mark.png')
        with Image.open(tmp/'card.png') as im:
            Image.alpha_composite(im.convert('RGBA'),watermark).convert('RGB').resize((720,1280),Image.Resampling.LANCZOS).save(tmp/'cover.png')
        run(['-i',str(tmp/'card.mp4'),'-i',str(tmp/'mark.png'),'-filter_complex_threads','1','-filter_complex','[0:v][1:v]overlay=0:0,scale=540:960','-t','8','-an','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',str(tmp/'preview.mp4')])
        (tmp/'Read me.txt').write_text('Golden Wishes | Digital greeting card\n\nMP4: 1080 x 1920, 12 seconds, silent.\nGIF: 540 x 960, animated loop.\nPNG: 1080 x 1920, static greeting.\nShare the greeting with your loved ones. Digital product only; no physical item. Personal use, not for resale.\n',encoding='utf8')
        with zipfile.ZipFile(tmp/'buyer.zip','w',zipfile.ZIP_DEFLATED) as z:
            for fn in ['card.mp4','card.gif','card.png','Read me.txt']:z.write(tmp/fn,fn)
        with zipfile.ZipFile(tmp/'buyer.zip') as z:
            if z.testzip():raise ValueError('Invalid buyer archive')
        probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(tmp/'card.mp4')]))
        stream=probe['streams'][0]
        if (stream['width'],stream['height'])!=(W,H) or abs(float(probe['format']['duration'])-SECONDS)>.2:raise ValueError('Invalid video export')
        with Image.open(tmp/'card.gif') as im:
            if im.size!=(540,960) or im.n_frames<2:raise ValueError('Invalid GIF')
        for fn in ('background.png','mark.png'):(tmp/fn).unlink()
        files=['card.mp4','card.gif','card.png','cover.png','preview.mp4','buyer.zip','Read me.txt']
        description=entry['message']+' A luxury animated digital greeting. Includes watermark-free MP4, GIF and PNG in a ZIP file. No physical item. Personal use only.'
        meta={'renderer_version':MOTION_VERSION,'status':'draft','title':entry['title'],'category':entry['category'],'price_usd':entry['price_usd'],'description':description,'keywords':entry['keywords'],'creative_spec':entry,'source_sha256':sha(source),'sha256':{fn:sha(tmp/fn) for fn in files}}
        (tmp/'listing.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf8')
        tmp.rename(dest);print('Created:',dest,flush=True);return True
    finally:
        if tmp.exists():shutil.rmtree(tmp)
def main():
    p=argparse.ArgumentParser();p.add_argument('--queue',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--count',type=int,choices=range(1,11),default=2);a=p.parse_args()
    a.out.mkdir(parents=True,exist_ok=True);done=0;seen=set()
    for manifest in sorted(a.queue.rglob('manifest.json')):
        for entry in json.loads(manifest.read_text(encoding='utf8')):
            if entry['id'] in seen:raise ValueError('Duplicate artwork ID')
            seen.add(entry['id'])
            source=(manifest.parent/entry['image']).resolve()
            if source.parent!=manifest.parent.resolve() or source.suffix.lower() not in ('.png','.jpg','.jpeg'):raise ValueError('Invalid image path')
            if export(entry,source,a.out):done+=1
            if done>=a.count:return
    print(f'Created {done}; no further unused artwork. Replenish the queue.',flush=True)
if __name__=='__main__':main()
