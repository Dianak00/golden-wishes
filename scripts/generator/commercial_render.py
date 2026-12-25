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
    if entry.get('design_profile') or entry.get('visual_style')=='rich-new-year':
        # Reuse the actual animation typography layout for a matching static card.
        composed=Image.new('RGBA',(EW,EH))
        for im,mask,glow,y,start,is_title in title_parts(entry):
            if glow is not None:composed.alpha_composite(opacity(glow,.68),(0,y))
            composed.alpha_composite(im,(0,y))
        return composed.resize((W,H),Image.Resampling.LANCZOS)
    y=225
    gold=(*style_for(entry)[0],255);cream=(255,246,231,255)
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
# Six intentionally different motion designs, selected independently of the image.
# Existing verified packages are never re-rendered.
STYLES=[
    ((255,220,159),(255,182,73),'rise','sweep','snow'),
    ((255,204,219),(255,105,165),'scale','pulse','burst'),
    ((218,238,255),(118,183,255),'slide','reverse','orbit'),
    ((255,226,155),(255,172,55),'rise','twinkle','ribbon'),
    ((236,211,255),(178,111,255),'scale','diagonal','petals'),
    ((211,255,224),(94,210,167),'slide','pulse','drift'),
    ((255,231,157),(242,153,54),'rise','sweep','fireworks'),
    ((255,214,221),(248,131,166),'scale','diagonal','confetti'),
    ((224,244,255),(121,194,255),'slide','reverse','comets'),
    ((255,231,182),(255,180,90),'rise','twinkle','ribbon'),
]
def style_for(entry):
    idx=entry.get('motion_style',int(hashlib.sha256(entry['id'].encode()).hexdigest()[:8],16)%6)
    return STYLES[int(idx)%len(STYLES)]
# Profile: font, numeral font, alignment, top, headline/year size, casing, ornament, color accent.
# All fonts are shipped in the existing fonts-dejavu-core/extra Docker image.
DESIGNS={
    'gala': ('Serif-BoldItalic','Serif', 'center',765,85,146,'normal','diamond',(255,224,156)),
    'editorial': ('SansCondensed-Bold','Sans-Bold','left',105,87,130,'upper','rule',(255,244,221)),
    'deco': ('Sans-ExtraLight','Sans-ExtraLight','center',435,76,168,'upper','deco',(255,219,132)),
    'nocturne': ('SerifCondensed-Bold','Serif-Bold','right',420,81,132,'normal','double',(233,241,255)),
    'poetry': ('Serif-Italic','Serif-Italic','left',755,84,112,'normal','dot',(255,224,231)),
    'poster': ('Sans-Bold','SansCondensed-Bold','center',75,86,188,'upper','none',(255,243,223)),
    'letterpress': ('SerifCondensed','SerifCondensed','right',105,75,126,'normal','rule',(255,227,173)),
    'cinema': ('Sans-ExtraLight','Sans-Bold','center',800,63,143,'upper','double',(222,240,255)),
    'couture': ('Serif-Bold','Serif-BoldItalic','left',395,97,139,'normal','none',(255,232,198)),
    'invitation': ('SerifCondensed-Italic','Serif','center',455,88,124,'normal','diamond',(255,236,225)),
    'modern': ('Sans','Sans-Bold','right',760,72,142,'upper','dot',(234,249,255)),
    'starlight': ('SansCondensed-Oblique','Serif-BoldItalic','center',100,78,150,'normal','deco',(255,228,161)),
}
def design_font(name,size):
    return ImageFont.truetype(str(FONT/('DejaVu'+name+'.ttf')),size)
def distinct_title_parts(entry):
    family,number,align,top,size,year_size,casing,ornament,accent=DESIGNS[entry['design_profile']]
    x={'left':64,'right':656,'center':360}[align]
    anchor={'left':'lt','right':'rt','center':'mt'}[align]
    width=580 if align=='center' else 430
    parts=[]; y=0
    lines=list(entry['headline'])
    # A different visual hierarchy for poster and Art Deco year cards.
    if entry['design_profile'] in ('poster','deco','cinema') and lines[-1].isdigit():
        lines=[lines[-1],' '.join(lines[:-1])]
    for j,line in enumerate(lines):
        digit=line.isdigit()
        line=line.upper() if casing=='upper' and not digit else line
        n=year_size if digit else size
        if not digit and j>0 and lines[0].isdigit():n=int(size*.75)
        name=number if digit else family
        while design_font(name,n).getlength(line)>width and n>22:n-=1
        f=design_font(name,n)
        box=f.getbbox(line,anchor=anchor)
        h=box[3]-box[1]+30
        im=Image.new('RGBA',(EW,h));d=ImageDraw.Draw(im)
        d.text((x,17),line,font=f,anchor=anchor,fill=(22,12,17,225),stroke_width=2)
        d.text((x,13),line,font=f,anchor=anchor,fill=(*accent,255),stroke_width=1,stroke_fill=(70,42,34,220))
        mask=Image.new('L',im.size);ImageDraw.Draw(mask).text((x,13),line,font=f,anchor=anchor,fill=255)
        glow=Image.new('RGBA',im.size,(*style_for(entry)[1],0))
        glow.putalpha(mask.filter(ImageFilter.GaussianBlur(7)).point(lambda v:int(v*.76)))
        parts.append((im,mask,glow,y,.35+j*.75,True))
        y+=h-8
    y+=12
    if ornament!='none':
        im=Image.new('RGBA',(EW,28));d=ImageDraw.Draw(im)
        a,b=(x,x+148) if align=='left' else (x-148,x) if align=='right' else (x-100,x+100)
        mid=(a+b)//2; c=(*accent,240)
        if ornament=='dot':
            for xx in range(mid-28,mid+29,14):d.ellipse((xx-2,11,xx+2,15),fill=c)
        elif ornament=='deco':
            for off in (0,6,12):d.line((a+off*3,5+off,b-off*3,5+off),fill=c,width=1)
        elif ornament=='double':
            for yy in (9,16):d.line((a,yy,b,yy),fill=c,width=1)
        elif ornament=='diamond':
            d.line((a,14,mid-12,14),fill=c,width=1);d.line((mid+12,14,b,14),fill=c,width=1)
            d.polygon([(mid,7),(mid+7,14),(mid,21),(mid-7,14)],fill=c)
        else:d.line((a,14,b,14),fill=c,width=2)
        parts.append((im,None,None,y,2.6,False));y+=36
    message_font=design_font('Sans' if family.startswith('Sans') else 'Serif',27 if align=='center' else 26)
    for j,line in enumerate(wrap(entry['message'],message_font,width)):
        im=Image.new('RGBA',(EW,39));d=ImageDraw.Draw(im)
        d.text((x,4),line,font=message_font,anchor=anchor,fill=(255,247,234,255),stroke_width=1,stroke_fill=(35,18,23,235))
        parts.append((im,None,None,y,3.0+j*.28,False));y+=34
    # Keep tall titles on-canvas even when the message wraps to several lines.
    offset=min(top,EH-58-y)
    return [(im,mask,glow,py+offset,start,is_title) for im,mask,glow,py,start,is_title in parts]
def text_bounds(parts):
    bounds=[]
    for im,_,_,y,_,_ in parts:
        a=im.getbbox()
        if a:bounds.append((a[0],a[1]+y,a[2],a[3]+y))
    return (min(a[0] for a in bounds),min(a[1] for a in bounds),max(a[2] for a in bounds),max(a[3] for a in bounds))
def title_parts(entry):
    if entry.get('design_profile') in DESIGNS:return distinct_title_parts(entry)
    result=[]
    rich=entry.get('visual_style')=='rich-new-year'
    x={'left':300,'right':420}.get(entry.get('text_layout'),360) if rich else 360
    y=92 if rich else 150
    maxwidth=536 if rich else 565
    gold=(*style_for(entry)[0],255);cream=(255,246,231,255)
    for j,line in enumerate(entry['headline']):
        italic=not (rich and (j==0 or line.isdigit()))
        n=(64 if j==0 else 108 if line.isdigit() else 91) if rich else 95
        while font(n,italic).getlength(line)>maxwidth and n>30:n-=1
        f=font(n,italic)
        layer=Image.new('RGBA',(EW,n+24));d=ImageDraw.Draw(layer)
        d.text((x,7),line,font=f,anchor='mt',fill=(38,10,4,210))
        d.text((x,4),line,font=f,anchor='mt',fill=gold,stroke_width=1,stroke_fill=(146,77,34,190))
        mask=Image.new('L',layer.size)
        ImageDraw.Draw(mask).text((x,4),line,font=f,anchor='mt',fill=255)
        glow=Image.new('RGBA',layer.size,(*style_for(entry)[1],0))
        glow.putalpha(mask.filter(ImageFilter.GaussianBlur(8)).point(lambda v:int(v*.76)))
        result.append((layer,mask,glow,y,0.45+j*0.95,True))
        y+=n+8
    y+=16
    layer=Image.new('RGBA',(EW,22));d=ImageDraw.Draw(layer)
    for x1,x2 in [(x-127,x-14),(x+14,x+127)]:d.line((x1,10,x2,10),fill=gold,width=2)
    d.polygon([(x,4),(x+6,10),(x,16),(x-6,10)],fill=gold)
    result.append((layer,None,None,y,2.45,False))
    for j,line in enumerate(wrap(entry['message'],font(25),510 if rich else 535)):
        layer=Image.new('RGBA',(EW,44)); d=ImageDraw.Draw(layer)
        d.text((x,3),line,font=font(25),anchor='mt',fill=cream,stroke_width=1,stroke_fill=(43,18,15,175))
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
def cinematic_parts(parts):
    """Establish the scene first, reveal the greeting at the climax."""
    new=[];title_index=0;message_index=0
    for im,mask,glow,y,start,is_title in parts:
        if is_title:
            start=3.35+title_index*.46;title_index+=1
        else:
            start=5.05+message_index*.25;message_index+=1
        new.append((im,mask,glow,y,start,is_title))
    return new

def cinematic_frame(t,mode,box,style,sprites):
    """Transparent 2D motion choreography over the original still artwork."""
    layer=Image.new('RGBA',(EW,EH));d=ImageDraw.Draw(layer)
    color,light,*_=style
    a,b,c,e=box or (126,118,594,495)
    cx=(a+c)/2;cy=(b+e)/2
    def safe(x,y):
        return t<3.35 or not (a-24<x<c+24 and b-24<y<e+24)
    def star(x,y,r,alpha):
        if alpha>0 and safe(x,y):sparkle(d,x,y,r,int(min(255,alpha)))
    def dot(x,y,r,alpha,col=color):
        if alpha>0 and safe(x,y):d.ellipse((x-r,y-r,x+r,y+r),fill=(*col,int(min(255,alpha))))
    if mode=='countdown' and .35<=t<3.35:
        phase=t-.35;number=3-int(phase)
        q=phase%1
        strength=min(1,q*8,(1-q)*5)
        size=int(175+18*ease(q))
        f=design_font('Sans-ExtraLight',size)
        # A localized soft dark backing prevents the digit losing contrast.
        g=opacity(sprites[48].resize((330,330),Image.Resampling.BICUBIC),.34*strength)
        layer.alpha_composite(g,(int(cx-165),int(cy-165)))
        d.text((cx,cy),str(number),font=f,anchor='mm',fill=(255,244,214,int(255*strength)),stroke_width=2,stroke_fill=(59,28,14,int(225*strength)))
        r=115+25*q
        d.arc((cx-r,cy-r,cx+r,cy+r),-90,-90+360*q,fill=(*color,int(210*strength)),width=3)
    if mode in ('countdown','firework'):
        # Ascending rockets followed by radial showers with gravity and fading trails.
        launch=3.27 if mode=='countdown' else 1.65
        for j,(x,y,dt) in enumerate([(155,280,0),(560,430,.48),(365,165,.95),(540,190,2.75)]):
            age=t-launch-dt
            if -.65<age<0:
                q=(age+.65)/.65
                for k in range(12):
                    yy=EH*.72+(y-EH*.72)*max(0,q-k*.022)
                    star(x,yy,2.5,200*(1-k/12))
            if not 0<=age<2.35:continue
            fade=(1-age/2.35)**1.5
            for k in range(48):
                theta=k*math.tau/48+j*.19
                speed=78+43*math.sin(k*4.17+j)**2
                for tail in range(5):
                    q=max(0,age-tail*.045)
                    radius=speed*(1-math.exp(-q*1.6))*1.8
                    xx=x+math.cos(theta)*radius
                    yy=y+math.sin(theta)*radius+48*q*q
                    dot(xx,yy,2.5-tail*.28,225*fade*(1-tail/5),light if k%3==0 else color)
                    if tail==0 and k%8==0:star(xx,yy,4,245*fade)
    elif mode=='heart':
        q=ease((t-.4)/2.85);fade=1-ease((t-3.1)/1.2)
        points=[]
        for k in range(81):
            angle=k*math.tau/80
            x=cx+10*16*math.sin(angle)**3
            y=cy-10*(13*math.cos(angle)-5*math.cos(2*angle)-2*math.cos(3*angle)-math.cos(4*angle))
            points.append((x,y))
        visible=points[:int(q*80)+1]
        if len(visible)>1 and fade>0:
            d.line(visible,fill=(*light,int(185*fade)),width=3)
            for x,y in visible[::5]:star(x,y,4,240*fade)
            star(*visible[-1],10,255*fade)
    elif mode=='gift':
        # A growing light from the present, then three curling trails and a burst.
        q=ease((t-.65)/2.2);fade=1-ease((t-3.1)/1.35)
        if q>0 and fade>0:
            scale=int(100+450*q)
            g=opacity(sprites[48].resize((scale,scale),Image.Resampling.BICUBIC),.8*q*fade)
            layer.alpha_composite(g,(360-scale//2,910-scale//2))
            for strand in range(3):
                for k in range(52):
                    p=k/51
                    if p>q:continue
                    x=360+math.sin(p*math.tau+strand*math.tau/3)*(25+210*p)
                    y=910-620*p
                    star(x,y,2+4*p,225*fade*(.4+.6*p))
        age=t-3.05
        if 0<age<1.65:
            for k in range(44):
                theta=k*2.399;radius=50+220*ease(age/1.65)
                star(cx+radius*math.cos(theta),cy+radius*math.sin(theta),3,255*(1-age/1.65))
    elif mode=='snow':
        # Slow snowfall, then a magical curved sweep across the winter scene.
        for k in range(92):
            x=(k*127.41+25*math.sin(t*.9+k))%EW
            y=(k*197.3+(38+k%5*9)*t)%EH
            dot(x,y,1.2+(k%4)*.7,140+65*math.sin(k+t)**2,(234,247,255))
        q=ease((t-.5)/2.8);fade=1-ease((t-3.2)/1.4)
        for k in range(64):
            p=k/63
            if p>q:continue
            angle=p*math.tau
            star(cx+210*math.cos(angle),cy+170*math.sin(angle),3,220*fade)
    elif mode=='dawn':
        q=ease((t-.25)/3.1);fade=1-ease((t-3.3)/1.4)
        pos=(int(cx),int(cy))
        if q>0 and fade>0:
            r=int(90+420*q)
            g=opacity(sprites[48].resize((r,r),Image.Resampling.BICUBIC),q*.85*fade)
            layer.alpha_composite(g,(pos[0]-r//2,pos[1]-r//2))
            for j in range(17):
                angle=j*math.tau/17
                for k in range(9):
                    dist=(45+k*19)*q
                    star(cx+dist*math.cos(angle),cy+dist*math.sin(angle),2,160*fade*(1-k/10))
    elif mode=='petals':
        # Distinct curved, rotating petals, not another gold particle plume.
        for k in range(38):
            age=t-(.15+k*.055)
            if not 0<age<4.2:continue
            x=(k*109.7+48*math.sin(age*1.4+k))%EW
            y=-50+age*(225+k%5*16)
            if not safe(x,y):continue
            theta=age*1.1+k
            alpha=int(195*min(1,age*3,(4.2-age)*2))
            r=5+k%5
            pts=[(x+math.cos(v+theta)*r*(1+.38*math.sin(v)),y+math.sin(v+theta)*r*1.6) for v in [j*math.tau/12 for j in range(12)]]
            d.polygon(pts,fill=(255,173+k%4*14,202,alpha))
            d.line((x,y,x+math.cos(theta)*r,y+math.sin(theta)*r),fill=(255,230,222,alpha),width=1)
    return layer

def motion_frame(t,parts,particles,sprites,anchors,style,hero_points=None,text_box=None,story=None):
    color,light,entrance,shine_mode,trail=style
    layer=Image.new('RGBA',(EW,EH))
    def protected(x,y):
        a,b,c,d=text_box or (126,118,594,495)
        return a-18<x<c+18 and b-18<y<d+18
    # Local illumination over the existing candles; no hard-edged flashing.
    for x,y,p in anchors:
        glow=sprites[48]; amplitude=.36+.16*math.sin(t*5+p)+.08*math.sin(t*11+p)
        layer.alpha_composite(opacity(glow,amplitude),(int(x)-48,int(y)-48))
    # Suspended gold dust and softly drifting glitter, avoiding the headline centre.
    stars=Image.new('RGBA',(EW,EH));d=ImageDraw.Draw(stars)
    for x,y,r,p,v,side in particles:
        if trail=='snow':yy=(y+v*t)%EH;xx=x+24*math.sin(t*.6+p)
        elif trail=='drift':yy=(y+15*math.sin(t*.8+p))%EH;xx=(x+v*t)%EW
        elif trail=='petals':yy=(y+v*t*.8)%EH;xx=x+38*math.sin(t*1.3+p)
        elif trail=='confetti':yy=(y+v*t*1.5)%EH;xx=x+42*math.sin(t*1.4+p)
        elif trail=='comets':yy=(y+v*t*.6)%EH;xx=(x+v*t*.8)%EW
        else:yy=(y-v*t)%EH;xx=x+14*math.sin(t*.8+p)
        if protected(xx,yy):continue
        twinkle=(.5+.5*math.sin(t*2.5+p))**3
        alpha=int(40+190*twinkle)
        if twinkle>.40:
            g=sprites[12];layer.alpha_composite(opacity(g,twinkle*.65),(int(xx)-12,int(yy)-12))
        if r>2.1:sparkle(d,xx,yy,r*(.75+.35*twinkle),alpha)
        else:d.ellipse((xx-r,yy-r,xx+r,yy+r),fill=(*color,alpha))
    # Each theme has a distinct travelling effect, not a repeated bottom plume.
    for start,side in ((.7,-1),(2.25,1),(7.0,-1),(8.4,1)):
        p=(t-start)/3.0
        if not 0<p<1.18:continue
        for k in range(58):
            q=p-k*.006
            if not 0<q<1:continue
            if trail=='snow':
                x=360+side*(180+80*math.sin(q*math.pi*2));y=40+1160*q
            elif trail=='burst':
                angle=k*2.399+side;dist=25+350*q
                x=360+math.cos(angle)*dist;y=820+math.sin(angle)*dist
            elif trail=='fireworks':
                angle=k*2.399+side;dist=30+285*q
                x=360+side*210+math.cos(angle)*dist;y=360+math.sin(angle)*dist+60*q*q
            elif trail=='confetti':
                x=360+side*(305-130*q)+95*math.sin(q*math.tau+k*.4);y=30+1150*q
            elif trail=='comets':
                x=(35+635*q if side>0 else 685-635*q);y=70+1060*q+55*math.sin(q*math.tau)
            elif trail=='orbit':
                x=360+side*290*math.cos(q*math.tau);y=650+440*math.sin(q*math.tau)
            elif trail=='ribbon':
                x=360+side*(297-190*q+55*math.sin(q*math.pi*2));y=1140-1010*q
            elif trail=='petals':
                x=360+side*(325-240*q)+75*math.sin(q*math.tau);y=90+980*q
            else:
                x=(35+650*q if side>0 else 685-650*q);y=770+side*280+70*math.sin(q*math.tau)
            x+=math.sin(k*2.39)*18;y+=math.cos(k*1.71)*12
            if protected(x,y):continue
            a=int(220*math.sin(q*math.pi)**.5*(1-k/64))
            if k%7==0:sparkle(d,x,y,3.9,a)
            else:d.ellipse((x-1.4,y-1.4,x+1.4,y+1.4),fill=(*color,a))
    # Larger, unmistakable starbursts at different moments; short smooth pulses.
    hero=[(80,102),(630,162),(151,249),(559,292),(107,465),(620,515),
          (171,616),(558,739),(90,925),(630,1018),(278,1118),(490,1160)]
    for k,(x,y) in enumerate(hero_points if hero_points is not None else hero):
        if text_box and protected(x,y):continue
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
    if story:layer.alpha_composite(cinematic_frame(t,story,text_box,style,sprites))
    # Separate title and message lines rise, fade in, and hold for reading.
    for im,mask,glow,y,start,is_title in parts:
        reveal=ease((t-start)/.85)
        if reveal<=0:continue
        py=y+int((1-reveal)*22) if entrance=='rise' or not is_title else y
        px=int((1-reveal)*(-90 if y%2==0 else 90)) if entrance=='slide' and is_title else 0
        if entrance=='scale' and is_title:
            scale=.82+.18*reveal
            width,height=max(1,int(im.width*scale)),max(1,int(im.height*scale))
            px=(EW-width)//2;py=y+(im.height-height)//2
            im=im.resize((width,height),Image.Resampling.BICUBIC)
            mask=mask.resize(im.size,Image.Resampling.BICUBIC)
            glow=glow.resize(im.size,Image.Resampling.BICUBIC)
        if is_title:
            layer.alpha_composite(opacity(glow,reveal*(.45+.34*math.sin(t*2)**2 if shine_mode=='pulse' else .62+.18*math.sin(t*2))),(px,py))
        layer.alpha_composite(opacity(im,reveal),(px,py))
        if is_title:
            # A broad moving specular highlight restricted to the letter shapes.
            for sweep in ((2.0,6.4,9.4) if shine_mode in ('sweep','reverse') else (3.4,7.8,10.0)):
                phase=(t-sweep)/1.65
                if not 0<phase<1:continue
                center=-110+(im.width+220)*phase
                if shine_mode=='reverse':center=im.width-center
                if shine_mode=='pulse':center=im.width/2
                if shine_mode=='twinkle':center=im.width*(.2+.6*(.5+.5*math.sin(phase*math.tau*2)))
                strip=Image.new('L',(im.width,1))
                spread=im.width*.75 if shine_mode=='pulse' else 28 if shine_mode=='twinkle' else 72
                strip.putdata([int(255*math.exp(-((x-center)/spread)**2)*reveal*math.sin(math.pi*phase)**.35) for x in range(im.width)])
                shine=Image.new('RGBA',im.size,(255,255,221,0))
                stripe=strip.resize(im.size)
                if shine_mode=='diagonal':
                    stripe=stripe.transform(im.size,Image.Transform.AFFINE,(1,-.8,im.height*.4,0,1,0),resample=Image.Resampling.BILINEAR)
                shine.putalpha(ImageChops.multiply(mask,stripe))
                layer.alpha_composite(shine,(px,py))
                cx=int(center)
                if 0<cx<im.width:
                    ys=[yy for yy in range(2,im.height-2) if mask.getpixel((cx,yy))>220]
                    if ys:
                        yy=ys[0]+py
                        glints=Image.new('RGBA',(EW,EH));gd=ImageDraw.Draw(glints)
                        strength=math.sin(math.pi*phase)**.6
                        sparkle(gd,cx+px,yy,8+3*strength,int(230*strength))
                        layer.alpha_composite(glints)
    return layer
def render_motion(bg,entry,tmp):
    parts=title_parts(entry)
    story=entry.get('cinematic')
    text_box=text_bounds(parts) if entry.get('design_profile') or story else None
    if story:parts=cinematic_parts(parts)
    rng=random.Random(entry['id'])
    particles=[]
    rich=entry.get('visual_style')=='rich-new-year'
    for _ in range(155 if rich else 110):
        side=rng.choice((-1,1));x=rng.uniform(14,210) if side<0 else rng.uniform(510,706)
        if rng.random()<.25:x=rng.uniform(20,700)
        particles.append((x,rng.uniform(0,EH),rng.uniform(.65,4.1),rng.uniform(0,math.tau),rng.uniform(8,46),side))
    # Backward compatibility for the two original artwork pack entries.
    known_points={'birthday-blush-luxury-01':[[.65,.42],[.70,.45],[.73,.47]],
                  'love-roses-luxury-01':[[.88,.285],[.086,.38],[.74,.69]]}
    anchors=[(x*EW,y*EH,i*2.4) for i,(x,y) in enumerate(entry.get('glow_points',known_points.get(entry['id'],[])))]
    style=style_for(entry)
    sprites={r:sprite(r,style[1]) for r in (12,48)}
    hero=([(rng.randrange(55,180),rng.randrange(70,1160)) for _ in range(5)]
        +[(rng.randrange(540,665),rng.randrange(70,1160)) for _ in range(5)]
        +[(rng.randrange(150,570),rng.randrange(600,1200)) for _ in range(4)]) if rich else None
    camera=("[1:v]zoompan=z='1+0.065*min(on/287,1)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=1080x1920:fps=24[bg];[bg]" if story else "[1:v]")
    cmd=['ffmpeg','-v','error','-y','-threads','2','-f','rawvideo','-pixel_format','rgba','-video_size',f'{EW}x{EH}','-framerate',str(FPS),'-i','-',
        '-loop','1','-framerate',str(FPS),'-i',str(tmp/'background.png'),'-filter_complex_threads','1',
        '-filter_complex',f'[0:v]scale={W}:{H}:flags=bicubic[fx];{camera}[fx]overlay=0:0:format=auto,format=yuv420p',
        '-t',str(SECONDS),'-an','-c:v','libx264','-preset','fast','-crf','19','-threads','2','-movflags','+faststart',str(tmp/'card.mp4')]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
        try:
            for i in range(FPS*SECONDS):
                fx=motion_frame(i/FPS,parts,particles,sprites,anchors,style,hero,text_box,story)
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
        if entry.get('design_profile') or entry.get('visual_style')=='rich-new-year':
            # Soft localized optical shading improves readability without a blank band.
            x={'left':.417,'right':.583}.get(entry.get('text_layout'),.5)
            y=.20; rx=.37; ry=.21
            if entry.get('design_profile'):
                a,b,c,d=text_bounds(title_parts(entry));x=(a+c)/(2*EW);y=(b+d)/(2*EH)
                rx=max(.24,(c-a)/EW*.72);ry=max(.17,(d-b)/EH*.85)
            shade=Image.new('L',(180,320))
            shade.putdata([int(175*math.exp(-(((a/180-x)/rx)**2+((b/320-y)/ry)**2)*1.6))
                for b in range(320) for a in range(180)])
            dark=Image.new('RGBA',(W,H),(16,10,18,0))
            dark.putalpha(shade.resize((W,H),Image.Resampling.BICUBIC))
            bg=Image.alpha_composite(bg.convert('RGBA'),dark).convert('RGB')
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
        description=entry['message']+(' A 12-second cinematic animated greeting with a staged reveal.' if entry.get('cinematic') else ' A luxury animated digital greeting.')+' Includes watermark-free MP4, GIF and PNG in a ZIP file. No physical item. Personal use only.'
        meta={'renderer_version':MOTION_VERSION,'status':'draft','title':entry['title'],'category':entry['category'],**({'price_usd':1.49} if ident.startswith('cloud-') else {'price_eur':1.5}),'description':description,'keywords':entry['keywords'],'creative_spec':entry,'source_sha256':sha(source),'sha256':{fn:sha(tmp/fn) for fn in files}}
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


