"""Offline processing of original artwork packs; no AI inference or publishing."""
import argparse, json, hashlib, math, random, re, shutil, subprocess, tempfile, zipfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

W,H,FPS,SECONDS=1080,1920,15,12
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
def export(entry,source,out):
    ident=entry['id']
    if not re.fullmatch('[a-z0-9][a-z0-9-]{1,75}',ident):raise ValueError('Invalid artwork ID')
    dest=out/('premium-'+ident)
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
        bg.save(tmp/'background.png');overlay.save(tmp/'text.png')
        # Smooth camera motion rendered by FFmpeg, with stationary typography.
        # No sound, no visible brand on the buyer files.
        run(['-loop','1','-i',str(tmp/'background.png'),'-loop','1','-framerate',str(FPS),'-i',str(tmp/'text.png'),
             '-filter_complex_threads','1','-filter_complex',
             f"[0:v]scale=2160:3840,zoompan=z='1.012+0.012*(1-cos(2*PI*on/{FPS*SECONDS}))':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s={W}x{H}:fps={FPS}[b];[b][1:v]overlay=0:0:format=auto,format=yuv420p",
             '-t',str(SECONDS),'-an','-c:v','libx264','-preset','fast','-crf','19','-threads','2','-movflags','+faststart',str(tmp/'card.mp4')])
        run(['-i',str(tmp/'card.mp4'),'-filter_complex_threads','1','-filter_complex','fps=10,scale=540:960:flags=lanczos,split[a][b];[a]palettegen=max_colors=192[p];[b][p]paletteuse=dither=bayer:bayer_scale=4','-loop','0',str(tmp/'card.gif')])
        watermark=Image.new('RGBA',(W,H));d=ImageDraw.Draw(watermark)
        for y in (765,1125,1485):
            d.text((540,y),'GOLDEN WISHES  •  PREVIEW',font=font(37),anchor='mm',fill=(255,255,255,145),stroke_width=1,stroke_fill=(0,0,0,125))
        watermark.save(tmp/'mark.png')
        with Image.open(tmp/'card.png') as im:
            Image.alpha_composite(im.convert('RGBA'),watermark).convert('RGB').resize((720,1280),Image.Resampling.LANCZOS).save(tmp/'cover.png')
        run(['-i',str(tmp/'card.mp4'),'-i',str(tmp/'mark.png'),'-filter_complex_threads','1','-filter_complex','[0:v][1:v]overlay=0:0,scale=540:960','-t','5','-an','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',str(tmp/'preview.mp4')])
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
        for fn in ('background.png','text.png','mark.png'):(tmp/fn).unlink()
        files=['card.mp4','card.gif','card.png','cover.png','preview.mp4','buyer.zip','Read me.txt']
        description=entry['message']+' A luxury animated digital greeting. Includes watermark-free MP4, GIF and PNG in a ZIP file. No physical item. Personal use only.'
        meta={'status':'draft','title':entry['title'],'category':entry['category'],'price_usd':entry['price_usd'],'description':description,'keywords':entry['keywords'],'creative_spec':entry,'source_sha256':sha(source),'sha256':{fn:sha(tmp/fn) for fn in files}}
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
