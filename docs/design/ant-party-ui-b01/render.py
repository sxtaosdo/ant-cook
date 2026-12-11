"""Compose B01 review boards with Ant's own art; does not modify the game.
Run from the workspace: python3 docs/design/ant-party-ui-b01/render.py (Pillow, macOS GB font).
"""
from functools import lru_cache
from pathlib import Path
from math import cos, sin, pi
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
ART = ROOT / 'assets/Colony/art/toy-market'
BASE = ROOT / 'docs/design/ant-harbor-ui'
FONT = '/System/Library/Fonts/Hiragino Sans GB.ttc'
W, H, S = 393, 852, 2
INK, MID, SOFT = '#212B44', '#4C617D', '#586D86'
NAVY, DARK, PALE = '#202B45', '#17233F', '#EEF4FF'
WHITE, LINE, SKY = '#FBFCFF', '#D4E3F5', '#9FDDF3'
CYAN, YELLOW, LAV, MINT = '#79E6F1', '#F8DD4F', '#D4C6FB', '#C3F1DE'
R = Image.Resampling.LANCZOS
FRUIT = 'themes/tropical-fruit/collection/'
LEAF = 'themes/tropical-vegetable/collection/'
MANGO = 'items/mango-256.png'
TROWEL = 'ui/r03/tool-trowel.png'
COIN, GEM = 'home/wallet-receipt-coin.png', '@diamond'
CRATE = '@crate'


@lru_cache(maxsize=None)
def art(path):
    source = ART / path
    if not source.is_file():
        content = ROOT / 'assets/AntContent'
        if path.startswith('themes/'):
            _, theme, local = path.split('/', 2)
            streets = {'tropical-fruit': 'harbor', 'tropical-vegetable': 'greenhouse', 'orchard-fruit': 'orchard'}
            if local == 'collection/stall-street.png' and theme in streets:
                source = ART / 'shared' / f'{streets[theme]}-street.png'
            else:
                source = content / 'themes' / theme / 'art/scenery' / local
        elif path.startswith('items/'):
            matches = list((content / 'themes').glob(f'*/art/{path}'))
            if len(matches) == 1:
                source = matches[0]
        elif path.startswith('ui/'):
            matches = list((content / 'queens').glob(f'*/art/portraits/{Path(path).name}'))
            if len(matches) == 1:
                source = matches[0]
    return Image.open(source).convert('RGBA')


@lru_cache(maxsize=None)
def font(size, bold):
    return ImageFont.truetype(FONT, size*S, index=2 if bold else 0)


def coords(values):
    return tuple(round(i*S) for i in values)


def box(x,y,w,h):
    return coords((x,y,x+w-1/S,y+h-1/S))


class Page:
    def __init__(self, kind='menu', tone=None):
        self.im = Image.new('RGBA',(W*S,H*S),WHITE)
        self.d = ImageDraw.Draw(self.im)
        if kind in ('home','stall','play'):
            self.cover({'home':'home/street.jpg','stall':FRUIT+'harbor-street.jpg',
                        'play':'ui/r04/gameplay/scene-bg-750x1667.png'}[kind],0,0,W,H,0)
        else:
            self.gradient(0,0,W,H,tone or ('#74BFE8','#DDF1FC'))
            self.pattern()

    def rect(self,x,y,w,h,fill,r=0,stroke=None,sw=1):
        self.d.rounded_rectangle(box(x,y,w,h),radius=r*S,fill=fill,outline=stroke,width=sw*S)

    def ell(self,x,y,w,h,c=None,outline=None,sw=1):
        self.d.ellipse(box(x,y,w,h),fill=c,outline=outline,width=sw*S)

    def poly(self,points,c):
        self.d.polygon([coords(p) for p in points],fill=c)

    def line(self,pts,c,sw=1):
        self.d.line([coords(p) for p in pts],fill=c,width=round(sw*S),joint='curve')

    def gradient(self,x,y,w,h,colors,r=0):
        from PIL import ImageColor
        a,b=map(ImageColor.getrgb,colors)
        ww,hh=coords((w,h))
        strip=Image.new('RGBA',(1,hh))
        strip.putdata([tuple(round(u+(v-u)*i/max(1,hh-1)) for u,v in zip(a,b))+(255,) for i in range(hh)])
        im=strip.resize((ww,hh)); self.paste(im,x,y,r)

    def paste(self,im,x,y,r=0):
        if r:
            mask=Image.new('L',im.size)
            ImageDraw.Draw(mask).rounded_rectangle((0,0,im.width-1,im.height-1),radius=r*S,fill=255)
            im=im.copy(); im.putalpha(mask)
        self.im.alpha_composite(im,coords((x,y)))

    def cover(self,path,x,y,w,h,r=0):
        self.paste(ImageOps.fit(art(path),coords((w,h)),R),x,y,r)

    def ico(self,path,x,y,w,h=None,trim=True):
        if path.startswith('@'):
            self.symbol(path[1:],x+w/2,y+(h or w)/2,min(w,h or w)/2)
            return
        i=art(path)
        if trim and i.getbbox(): i=i.crop(i.getbbox())
        h=h or w
        i=ImageOps.contain(i,coords((w,h)),R)
        self.paste(i,x+(w-i.width/S)/2,y+(h-i.height/S)/2)

    def txt(self,x,y,s,n=15,c=INK,align='l',bold=False,outline=None):
        self.d.text(coords((x,y)),s,font=font(n,bold),fill=c,anchor=align+'m',
                    stroke_width=2*S if outline else 0,stroke_fill=outline)

    def shade(self,alpha=178):
        self.im.alpha_composite(Image.new('RGBA',self.im.size,(15,26,54,alpha)))

    def pattern(self):
        layer=Image.new('RGBA',self.im.size)
        d=ImageDraw.Draw(layer)
        for yi,y in enumerate(range(32,H,83)):
            for xi,x in enumerate(range(19+(yi%2)*34,W,87)):
                c=(33,93,134,38) if (xi+yi)%2 else (245,255,255,106)
                if (xi+yi)%3==0:
                    d.rounded_rectangle(box(x-9,y-8,19,15),4*S,outline=c,width=2*S)
                    d.line([coords((x-3,y-3)),coords((x+4,y-3))],fill=c,width=2*S)
                    d.line([coords((x-4,y+1)),coords((x+2,y+1))],fill=c,width=2*S)
                elif (xi+yi)%3==1:
                    d.ellipse(box(x-7,y-5,14,10),outline=c,width=2*S)
                    d.ellipse(box(x+3,y-3,9,6),outline=c,width=2*S)
                    d.line([coords((x+10,y-2)),coords((x+14,y-5))],fill=c,width=2*S)
                else:
                    d.line([coords((x-4,y)),coords((x+4,y))],fill=c,width=2*S)
                    d.line([coords((x,y-4)),coords((x,y+4))],fill=c,width=2*S)
        self.im.alpha_composite(layer)

    def sparkle(self,x,y,z,c):
        self.poly([(x,y-z),(x+z*.30,y-z*.27),(x+z,y),(x+z*.30,y+z*.27),
                   (x,y+z),(x-z*.30,y+z*.27),(x-z,y),(x-z*.30,y-z*.27)],c)

    def glyph(self,k,x,y,c=INK):
        if k=='x': self.line([(x-5,y-5),(x+5,y+5)],c,2); self.line([(x+5,y-5),(x-5,y+5)],c,2)
        elif k in ('left','right'):
            d=1 if k=='left' else -1; self.line([(x+3*d,y-6),(x-3*d,y),(x+3*d,y+6)],c,2)
        elif k=='ok': self.line([(x-7,y),(x-2,y+5),(x+7,y-6)],c,3)
        elif k=='play': self.poly([(x-4,y-6),(x-4,y+6),(x+6,y)],c)
        elif k=='home': self.poly([(x-8,y-1),(x,y-8),(x+8,y-1),(x+6,y-1),(x+6,y+7),(x-6,y+7),(x-6,y-1)],c)
        elif k=='plus': self.line([(x-5,y),(x+5,y)],c,2); self.line([(x,y-5),(x,y+5)],c,2)
        elif k=='lock':
            self.d.arc(box(x-4,y-8,8,10),180,360,fill=c,width=2*S); self.rect(x-6,y-2,12,8,c,2)
        else: self.txt(x,y,k,17,c,'m',True)

    def symbol(self,k,x,y,r):
        def P(points,c): self.poly([(x+r*u,y+r*v) for u,v in points],c)
        def L(points,c,weight=.1): self.line([(x+r*u,y+r*v) for u,v in points],c,max(1,r*weight))
        if k=='diamond':
            verts=[(-.96,-.26),(-.54,-.76),(.54,-.76),(.96,-.26),(0,.94)]
            P(verts,'#187EBC'); P([verts[0],verts[1],(-.31,-.27),(0,.78)],'#49BBEA')
            P([verts[1],verts[2],(.32,-.27),(-.31,-.27)],'#B7F6FF')
            P([(-.31,-.27),(.32,-.27),(0,.78)],'#62DCF7')
            P([(.32,-.27),verts[2],verts[3],(0,.78)],'#287BC8'); L([(-.88,-.27),(.88,-.27)],'#DBFAFF')
        elif k=='crate':
            P([(-.92,-.48),(0,-.9),(.92,-.48),(0,-.06)],'#FFD179')
            P([(-.92,-.48),(0,-.06),(0,.88),(-.92,.42)],'#D89647')
            P([(0,-.06),(.92,-.48),(.92,.42),(0,.88)],'#B77B3E')
            L([(-.40,-.71),(.52,-.29)],'#FFF0C7',.23); L([(-.6,.06),(0,.34),(.63,.04)],'#A66B37')
        elif k=='book':
            self.rect(x-r*.64,y-r*.72,r*1.28,r*1.55,'#E6F8FF',r*.22,INK)
            self.rect(x-r*.29,y-r*.89,r*.58,r*.41,CYAN,r*.11,INK); L([(-.35,.04),(.35,.04)],INK); L([(-.35,.37),(.23,.37)],INK)
        elif k=='ticket':
            self.rect(x-r*.90,y-r*.54,r*1.8,r*1.08,'#F8DC72',r*.19,INK)
            self.ell(x-r*1.03,y-r*.18,r*.36,r*.36,WHITE); self.ell(x+r*.68,y-r*.18,r*.36,r*.36,WHITE)
            self.sparkle(x,y,r*.42,'#766223')
        elif k=='trophy':
            P([(-.68,-.68),(.68,-.68),(.52,.01),(.26,.26),(.10,.26),(.10,.60),(.49,.60),(.49,.79),(-.49,.79),(-.49,.60),(-.10,.60),(-.10,.26),(-.26,.26),(-.52,.01)],'#FBE16C')
            L([(-.67,-.54),(-.93,-.54),(-.81,-.12),(-.51,.04)],'#FBE16C',.15)
            L([(.67,-.54),(.93,-.54),(.81,-.12),(.51,.04)],'#FBE16C',.15)
        elif k=='gear':
            points=[]
            for i in range(32):
                a=i*pi/16; f=.85 if i%4 in (0,1) else .66
                points.append((cos(a)*f,sin(a)*f))
            P(points,'#CFF5FD'); self.ell(x-r*.29,y-r*.29,r*.58,r*.58,NAVY)
        elif k=='people':
            self.ell(x-r*.49,y-r*.74,r*.67,r*.67,'#CCF5F9'); self.ell(x+r*.29,y-r*.52,r*.53,r*.53,CYAN)
            self.rect(x-r*.69,y+r*.03,r*1.02,r*.54,'#CCF5F9',r*.24)
            self.rect(x+r*.43,y+r*.10,r*.47,r*.39,CYAN,r*.12)
        elif k=='challenge':
            P([(.13,-.94),(-.72,.18),(-.13,.10),(-.24,.90),(.76,-.36),(.21,-.28)],'#7660C2')
        elif k=='flag':
            L([(-.6,.8),(-.6,-.7)],INK,.18); P([(-.51,-.65),(.67,-.65),(.38,-.26),(.67,.03),(-.51,.03)],'#40C9CF')
        elif k=='whistle':
            self.ell(x-r*.7,y-r*.49,r*.98,r*.98,'#F59D55',INK); self.rect(x-r*.1,y-r*.47,r*.85,r*.40,'#F59D55',2,INK)
            self.ell(x-r*.39,y-r*.17,r*.34,r*.34,INK)
        elif k=='clip':
            L([(-.68,-.50),(.18,.10),(.66,.72)],INK,.18); L([(.58,-.55),(-.18,.10),(-.61,.72)],INK,.18)
            self.ell(x-r*.14,y-r*.15,r*.28,r*.28,'#F7B870')
        elif k=='lamp':
            self.rect(x-r*.52,y-r*.35,r*.88,r*.70,'#5379AF',3,INK)
            P([(.22,-.53),(.70,-.66),(.70,.66),(.22,.53)],'#E2B43B')
        elif k=='rake':
            L([(-.65,.71),(.28,-.28)],'#B77754',.19); L([(-.10,-.72),(.73,.04)],INK,.12)
            for u in range(4):
                a=-.10+u*.27; b=-.72+u*.25; L([(a,b),(a+.22,b-.23)],INK,.10)
        elif k=='tray':
            self.rect(x-r*.84,y-r*.56,r*1.68,r*1.12,'#F0C376',r*.30,INK)
            self.rect(x-r*.61,y-r*.33,r*1.22,r*.64,'#375B70',r*.18)

    def button(self,x,y,w,h,s=None,role='yellow',icon=None,pic=None,n=14):
        top,base,c={'yellow':('#FFF183','#E9BD32',INK),'cyan':('#94EDF5','#52CADA',INK),
                    'light':('#FBFCFF','#D2DFEF',INK),'mute':('#E1E8F1','#D3DCE8','#4D617B'),
                    'dark':('#33445E','#25334D',WHITE),'lav':('#E8DFFF','#C9B7F2',INK)}[role]
        rr=min(h//2,21)
        self.rect(x,y+3,w,h,base,rr)
        end={'yellow':'#F5D144','cyan':'#70DEEA'}.get(role,top)
        self.gradient(x,y,w,h-1,(top,end),rr)
        self.rect(x,y,w,h-1,None,rr,{'yellow':'#F6DA58','cyan':'#7DDAE9','light':'#E4EDF9','dark':'#384B67','lav':'#DDCFFA','mute':'#D2DCE9'}[role])
        if pic: self.ico(pic,x+9,y+(h-17)/2,17)
        if s:
            if pic: n=min(n, max(10,round((w-33)*n/(font(n,role!='mute').getlength(s)/S))))
            self.txt(x+w/2+(10 if pic else 0),y+h/2-1,s,n,c,'m',role!='mute')
        if icon: self.glyph(icon,x+w/2,y+h/2-1,c)

    def wallet(self,coins='1100',gems='0',at=28,compact=False):
        start=17 if compact else 85
        for i,(p,value) in enumerate(((COIN,coins),(GEM,gems))):
            x=start+i*111
            self.rect(x,at,102,29,DARK,15)
            self.ico(p,x+7,at+5,19)
            self.txt(x+55,at+14,value,14,WHITE,'m',True)
            if i:
                self.ell(x+79,at+6,17,17,CYAN); self.glyph('plus',x+87.5,at+14,INK)

    def title(self,s):
        # Offset label and small underline instead of a full-width moulded title rail.
        self.poly([(17,108),(44,96),(106,96),(95,107),(31,108),(33,114)],YELLOW)
        self.txt(52,87,s,24,WHITE,'l',True,DARK)
        self.ell(18,75,27,27,DARK); self.glyph('left',31.5,88.5,CYAN)

    def panel(self,s,y,h,x=15,w=363):
        self.rect(x+1,y+5,w,h,'#1A2847',18)
        self.rect(x,y,w,h,PALE,16)
        self.gradient(x,y,w,51,('#293B58',NAVY),16)
        self.rect(x,y+31,w,21,NAVY)
        self.line([(x+13,y+51),(x+w-13,y+51)],'#547492')
        if s: self.txt(x+16,y+23,s,21,WHITE,'l',True)
        self.ell(x+w-38,y+10,28,28,DARK); self.glyph('x',x+w-24,y+24,CYAN)
        return y+51

    def tabs(self,labels,selected,x,y,w,dark=False):
        step=w/len(labels)
        self.rect(x,y,w,31,NAVY if dark else '#DCE7F7',15)
        for i,s in enumerate(labels):
            bx=x+i*step
            if i==selected:
                self.rect(bx+2,y+2,step-4,27,CYAN if dark else WHITE,14)
                if dark: self.poly([(bx+10,y+28),(bx+16,y+28),(bx+13,y+34)],CYAN)
            self.txt(bx+step/2,y+15,s,14,(INK if i==selected or not dark else '#DCE9FA'),'m',i==selected)

    def heading(self,s,y,x=27,c=MID):
        self.txt(x,y,s,13,c,'l',True)

    def meter(self,x,y,w,f,c='#34B9C9'):
        self.rect(x,y,w,6,'#D2E1F2',3)
        if f: self.rect(x,y,max(6,w*min(f,1)),6,c,3)

    def row(self,y,s,desc='',pic=None,act=None,role='cyan',badge=None,h=60,x=25,w=343):
        self.rect(x,y,w,h,WHITE,10)
        tx=x+12
        if pic:
            self.rect(x+8,y+8,43,h-16,'#EAF2FC',7)
            self.ico(pic,x+11,y+10,37,h-20); tx+=46
        self.txt(tx,y+20,s,15,INK,'l',True)
        if desc: self.txt(tx,y+42,desc,11,SOFT)
        if act: self.button(x+w-78,y+(h-30)//2,68,30,act,role,pic=badge,n=12)

    def stage(self,x,y,w,h,kind='gold'):
        self.gradient(x,y,w,h,('#1A2855','#4776A9') if kind=='gold' else ('#30376D','#A38BD3'),14)
        cx,cy=(x+w*.50 if kind=='gold' else x+w*.25),y+h*.52
        glow=Image.new('RGBA',(w*S,h*S)); d=ImageDraw.Draw(glow)
        d.ellipse(box(cx-x-h*.37,cy-y-h*.42,h*.74,h*.84),fill=(159,221,251,147))
        self.paste(glow.filter(ImageFilter.GaussianBlur(21*S)),x,y)
        for n in (1,.80): self.ell(cx-h*.41*n,cy-h*.42*n,h*.82*n,h*.84*n,None,'#ACBEF0')
        for i in range(8):
            a=i*pi/4+.12
            xx,yy=cx+cos(a)*h*.50,cy+sin(a)*h*.40
            self.line([(xx,yy),(xx+cos(a)*6,yy+sin(a)*5)],'#AEC7E9')
        for dx,dy,d,c in [(.12,.23,8,'#E1FAFF'),(.89,.27,10,'#FFF0AB'),(.83,.79,5,'#EEDCFF'),(.19,.84,5,'#F8DF74')]:
            self.sparkle(x+w*dx,y+h*dy,d,c)


def cart(p):
    shadow=Image.new('RGBA',(260*S,60*S)); d=ImageDraw.Draw(shadow)
    d.ellipse(box(13,24,216,21),fill=(60,36,38,108))
    p.paste(shadow.filter(ImageFilter.GaussianBlur(7*S)),72,467)
    p.ico('home/cart.png',72,402,251,111)
    p.ico(MANGO,125,359,76,89)


def home(hud=True):
    p=Page('home'); cart(p)
    if hud:
        p.wallet('0','0',28,True)
        p.button(285,25,38,35,role='dark'); p.symbol('trophy',304,42,10)
        p.button(337,25,38,35,role='dark'); p.symbol('gear',356,42,10)
    p.rect(116,630,161,24,DARK,12); p.txt(196,642,'第 1 关',12,WHITE,'m',True)
    p.button(77,653,239,56,'开始配送',n=24); p.glyph('right',287,680)
    dock(p)
    return p


def dock(p):
    p.rect(31,744,331,88,'#FAFCFF',20)
    for i,(path,s) in enumerate([(FRUIT+'stall-256.png','摊位'),('@book','手册'),('@ticket','活动'),('ui/hard-level-queen.png','蚁后')]):
        x=43+i*80
        if i: p.line([(x-5,764),(x-5,812)],LINE)
        p.ico(path,x+15,754,40,39); p.txt(x+35,809,s,12,INK,'m',True)


@lru_cache(maxsize=1)
def play_baseline():
    return Image.open(BASE/'01-core.jpg').convert('RGBA')


def capture_patch(p,x,y,w,h):
    # Exact screenshot region in the local Ant 393×852 montage (second panel).
    im=play_baseline().crop((425+x,51+y,425+x+w,51+y+h))
    p.paste(im.resize(coords((w,h)),R),x,y)


def play(cue=False,hud=True):
    p=Page('play')
    capture_patch(p,0,94,393,449)
    capture_patch(p,0,601,393,179)
    if hud:
        p.button(13,23,51,34,'1×','dark',n=13)
        p.rect(72,30,176,20,DARK,10); p.rect(75,33,22,14,CYAN,7)
        p.txt(163,40,'第 1 关 · 12%',11,WHITE,'m',True)
        p.button(255,23,42,34,'Lv2','light',n=11); p.button(301,23,37,34,'Lv3','light',n=11)
        p.button(343,23,36,34,role='dark'); p.symbol('gear',361,39,10)
        p.rect(127 if not cue else 58,68,139 if not cue else 277,23,DARK,11)
        p.txt(196,79,'26 连击' if not cue else '点亮框货箱，开始搬运',13,YELLOW if not cue else WHITE,'m',True)
    p.rect(20,545,353,42,NAVY,12)
    for i in range(5):
        x=26+56*i
        p.rect(x,552,49,27,'#384F71',6,'#6A819F');
        if i==0:
            p.rect(x,552,49,27,'#37283E',6); p.txt(x+24.5,565,'19',15,WHITE,'m',True)
    p.line([(305,553),(305,578)],'#7496AB')
    p.button(314,552,51,27,role='light',icon='play')
    if cue: p.rect(61,609,52,51,None,7,'#7AFCFF',3)
    p.rect(12,785,369,53,PALE,13)
    for i,path in enumerate((TROWEL,'@flag','@whistle','@clip','@lamp','@rake','@tray')):
        x=19+i*51
        if i: p.line([(x-3,794),(x-3,829)],LINE)
        p.ico(path,x+6,793,29,30)
        p.ell(x+29,815,15,15,NAVY); p.txt(x+36.5,822,'1',10,WHITE,'m',True)
    return p


def stall():
    p=Page('stall')
    p.button(17,76,42,39,role='dark'); p.symbol('people',38,94,11)
    p.button(333,76,42,39,role='dark',icon='home')
    p.rect(82,77,229,36,DARK,18); p.txt(103,95,'热带水果',19,WHITE,'l',True)
    p.txt(290,95,'12/12',14,YELLOW,'r',True)
    p.ico(FRUIT+'stall-street.png',26,319,341,253)
    items=[FRUIT+'stall-256.png',MANGO,'items/pineapple-256.png','items/banana-256.png','items/coconut-256.png','items/restaurant-papaya-256.png',
           'items/restaurant-dragon-fruit-256.png','items/restaurant-mangosteen-256.png','items/restaurant-guava-256.png',FRUIT+'lantern-new.png',FRUIT+'sign-new.png',FRUIT+'planter-new.png']
    for i,j in enumerate([1,6,7,2,3,4]): p.ico(items[j],52+i*48,444-(i%2)*8,48,44)
    p.rect(21,606,351,158,PALE,16)
    for i,path in enumerate(items):
        x,y=30+i%6*55,616+i//6*57
        p.rect(x,y,51,51,[SKY,'#F6E5B3','#DCEEE3'][i%3],7,'#104860' if i==1 else None,2)
        if i==1: p.rect(x+3,y+3,45,45,CYAN,5)
        p.ico(path,x+7,y+6,37,37)
        if i==1:
            p.ell(x+33,y+2,16,16,DARK); p.line([(x+37,y+10),(x+40,y+13),(x+45,y+7)],CYAN,2)
    p.txt(196,746,'芒果',13,INK,'m',True)
    p.button(41,774,40,35,role='light',icon='left'); p.button(312,774,40,35,role='light',icon='right')
    p.rect(102,775,189,34,'#E1E8F1',17); p.txt(204,791,'已完成',14,MID,'m',True); p.glyph('ok',163,792,MID)
    for i in range(5): p.ell(159+17*i,824,7,7,CYAN if not i else '#E6D6D1')
    return p


def backed(kind='home',alpha=170):
    p=(play(hud=False) if kind=='play' else home(hud=False) if kind=='home' else Page())
    p.shade(alpha)
    return p


def profile():
    p=backed('play',188); p.wallet('0','0')
    p.panel('设置',150,570)
    # Flat hanging staff ID: translucent edge, not a copied profile or extra nav.
    p.rect(26,211,340,142,'#C5D7F0',12)
    p.cover(FRUIT+'harbor-street.jpg',30,218,332,68,10)
    p.rect(30,275,332,73,'#F1F7FF',10)
    p.rect(167,200,59,19,'#A4C5E5',6,'#E8F7FF',2); p.rect(178,203,36,5,'#51749D',3)
    p.rect(40,244,60,61,'#EBF6FF',10); p.rect(45,249,50,51,'#FFF0AE',8)
    p.txt(70,274,'蚂',23,INK,'m',True); p.sparkle(89,255,4,WHITE)
    p.rect(109,244,136,28,DARK,12); p.txt(120,258,'蚂蚁摊主',17,WHITE,'l',True); p.glyph('right',230,258,CYAN)
    p.txt(109,291,'离线模式 · 进度保存在本机',12,MID)
    p.txt(42,332,'ID：ANT-DEMO',11,MID)
    p.button(281,301,69,29,'登录','cyan',n=12)
    p.heading('声音',374)
    for x,s in [(27,'音乐'),(202,'音效')]:
        p.rect(x,387,164,44,WHITE,9); p.txt(x+14,409,s,14,INK,'l',True)
        p.rect(x+102,399,47,22,'#28BDCF',11); p.ell(x+128,402,16,16,WHITE)
    p.heading('本局操作',455)
    p.button(27,468,164,40,'返回首页','light'); p.button(202,468,164,40,'重新开始','light')
    p.heading('帮助',533)
    for i,(s,ico) in enumerate([('规则说明','@book'),('意见反馈','@ticket')]):
        p.rect(27,546+i*48,338,40,WHITE,8); p.ico(ico,38,551+i*48,24)
        p.txt(72,566+i*48,s,14,INK,'l',True); p.glyph('right',346,566+i*48,MID)
    p.txt(196,671,'用户协议     ·     隐私政策',12,MID,'m')
    return p


def community(inbox=False):
    p=backed(); p.wallet('1120','30')
    p.panel('',131,625)
    p.tabs(['排行榜','伙伴'],int(inbox),28,144,302,True)
    p.tabs(['伙伴','消息'] if inbox else ['日榜','总榜'],1 if inbox else 0,26,192,341)
    if inbox:
        p.heading('待处理 10',242); p.txt(363,242,'今日已帮助 0/10',11,MID,'r')
        names=['芒果队长','糖豆搬搬','小桃行者','布丁搬搬','糖豆先生']
        for i,s in enumerate(names):
            y=258+i*81; p.rect(26,y,341,69,WHITE,9)
            p.rect(35,y+15,34,34,[MINT,SKY,LAV][i%3],8); p.txt(52,y+31,s[0],15,INK,'m',True)
            p.txt(78,y+23,s+'需要帮忙',14,INK,'l',True); p.txt(78,y+47,'不消耗补给券',11,MID)
            p.button(276,y+18,83,32,'帮忙 +30','cyan',pic=COIN,n=12)
        p.txt(181,686,'向伙伴求助 · 领取补给券',13,INK,'m',True); p.glyph('right',283,686,MID)
        p.txt(196,726,'常客 0/5 · 今日互助 0/10 · 已获 0/300 金币',11,MID,'m')
    else:
        p.rect(26,241,341,39,'#E0EAF9',8)
        p.txt(40,261,'名次',12,MID); p.txt(106,261,'玩家',12,MID); p.txt(355,261,'今日主线首通',12,MID,'r')
        p.rect(26,285,341,374,WHITE,9)
        p.ell(166,361,60,60,NAVY); p.symbol('trophy',196,391,18)
        p.txt(196,444,'今日暂无记录',17,INK,'m',True)
        p.txt(196,471,'前 7 个游玩日 · 只计当日主线首通',12,MID,'m')
        p.rect(26,671,341,42,'#FFF4CA',8)
        p.txt(44,691,'—',13,MID); p.txt(100,691,'蚂蚁摊主',14,INK,'l',True); p.txt(346,691,'0 关',13,INK,'r',True)
        p.txt(196,732,'本地模拟伙伴 · 趣味排行',11,MID,'m')
    return p


def handbook(tab):
    p=backed('home',185); p.wallet()
    p.panel('配送手册',133,628)
    p.tabs(['每日','成就','收藏'],tab,27,190,339)
    if tab==0:
        p.stage(27,230,339,149,'lav')
        p.ico('home/cart.png',35,278,132,61); p.ico(COIN,57,246,49); p.ico(COIN,95,257,31)
        p.txt(177,255,'累计签到',21,WHITE,'l',True)
        p.txt(177,283,'第 1 档 · 漏签不清零',12,WHITE)
        p.button(178,315,168,36,'+20    签到','yellow',pic=COIN,n=13)
        p.row(393,'每日挑战','今日首胜 · 免费重试','@challenge','出发',h=62)
        for i,(s,f,c) in enumerate([('完成 1 关',1,5),('完成 3 关',1,10),('完成 5 关',.4,15),('在线 5 分钟',.2,5)]):
            y=466+i*59; p.row(y,s,'',None,'领取' if f==1 else '进行中','yellow' if f==1 else 'mute',COIN if f==1 else None,54)
            p.meter(38,y+37,147,f); p.ico(COIN,197,y+29,13); p.txt(215,y+36,f'+{c}',11,INK,'l',True)
        p.txt(196,729,'每日目标和奖励以北京时间更新',11,MID,'m')
    elif tab==1:
        for i,(s,d,f,ic) in enumerate([('餐桌常客','限时纪念 · 三餐补助',.4,'@ticket'),('周末快递章','限时纪念 · 周末三单',.35,CRATE),('一周不缺席','累计签到',.6,'@book'),('夜市全勤员','长期成就',.2,FRUIT+'lantern-new.png')]):
            y=232+i*109; p.row(y,s,d,ic,'去活动' if i<2 else None,'cyan',h=93)
            p.meter(84,y+66,158,f)
            p.txt(84,y+78,'进行中',10,MID)
    else:
        p.row(232,'配送收集','主题与实物收货记录',FRUIT+'stall-256.png','打开清单','cyan',h=76)
        p.heading('纪念印记',334)
        for i,(s,ic,tint) in enumerate([('灯笼印记',FRUIT+'lantern-new.png','#F8E5BF'),('补给印记',CRATE,'#CFEFF4'),('夜市印记','@ticket','#DBDFFB')]):
            y=349+i*111; p.rect(27,y,339,98,WHITE,10)
            p.rect(35,y+9,117,80,tint,8)
            for j in range(3): p.sparkle(48+j*42,y+22+j%2*53,4,WHITE)
            p.ico(ic,57,y+14,70,68); p.txt(164,y+27,s,16,INK,'l',True)
            p.rect(165,y+51,19,17,'#6571B8',5); p.txt(174.5,y+59,'章',9,WHITE,'m',True)
            p.txt(191,y+59,str((3,5,8)[i]),12,MID)
            p.button(281,y+47,74,32,'兑换','cyan' if not i else 'mute',n=12)
    return p


def order_art(p,i,x,y,w,h):
    p.cover(FRUIT+'harbor-street.jpg',x,y,w,h,10)
    p.ico((FRUIT if i==0 else LEAF)+'stall-street.png',x+4,y+8,w-8,h-15)
    p.ico((MANGO,'items/okra-256.png','items/luffa-256.png')[i],x+w*.20,y+h*.39,w*.63,h*.57)


def events(state='active'):
    p=Page(); p.wallet(); p.title('限时活动')
    p.cover('ui/r04/activity-desk.png',17,126,359,102,11)
    p.rect(26,145,119,24,DARK,12); p.txt(36,157,'市集补给站',15,WHITE,'l',True)
    p.txt(36,186,'北京时间',11,WHITE,'l',True)
    p.rect(17,239,359,51,PALE,9); p.txt(29,255,'周末三单',16,INK,'l',True)
    p.txt(29,276,'周五 00:00 开放' if state=='locked' else '前两单领金币 · 三单获当届印记',10,MID)
    txt={'active':'已送达 0/3','locked':'现在仅预告','done':'已送达 3/3'}[state]
    p.rect(245,249,119,27,NAVY if state!='done' else MINT,13)
    p.txt(304,262,txt,12,WHITE if state!='done' else INK,'m',True)
    for i,(s,d) in enumerate([('港口小单','入门 · 热带果港'),('菜棚拼单','调度 · 带双联块的夏日菜棚'),('夜市大单','困难 · 夜市加急委托')]):
        y=301+i*161
        p.rect(17,y,359,148,WHITE,12); order_art(p,i,26,y+10,120,128)
        p.txt(159,y+28,s,18,INK,'l',True); p.txt(159,y+55,d,11,MID)
        if state!='done' and i<2:
            p.ico(COIN,159,y+105,16); p.txt(182,y+113,'+25',12,INK,'l',True)
        elif state!='done':
            p.rect(159,y+103,18,19,'#5868A9',5); p.txt(168,y+112,'章',10,WHITE,'m',True)
            p.txt(182,y+112,'三单印记',11,INK)
        if state=='done':
            p.rect(158,y+98,82,28,MINT,14); p.txt(199,y+112,'已送达',11,INK,'m',True)
            p.button(263,y+94,102,33,'重玩','light')
        else: p.button(263,y+94,102,33,'出发' if state=='active' else '待开放','yellow' if state=='active' else 'mute')
    return p


def receipt(state='first'):
    p=backed('play'); p.wallet('0','0')
    if state in ('first','replay','ad'):
        p.rect(34,270,325,380,PALE,19)
        p.stage(42,278,309,211,'gold')
        for y in (496,553):
            for x in (28,353): p.ell(x,y,12,12,'#3E4354')
        p.poly([(94,271),(294,267),(286,308),(106,311)],DARK)
        p.txt(194,289,'配送成功',28,WHITE,'m',True)
        p.sparkle(112,286,7,CYAN); p.sparkle(276,283,7,YELLOW)
        if state=='first': p.ico(MANGO,130,326,132,130)
        else:
            p.ell(150,333,92,92,MINT,WHITE,3)
            p.line([(174,380),(190,397),(219,362)],'#235957',7)
        p.rect(130,447,132,25,DARK,13)
        p.txt(196,459,'首次收货 · 芒果' if state=='first' else '本次无新收货',12,WHITE,'m',True)
        p.rect(48,503,297,42,WHITE,9)
        p.ico(CRATE,72,512,21); p.txt(107,524,'938',15,INK,'l',True)
        p.ico(FRUIT+'stall-256.png',217,511,25); p.txt(246,524,'1/12',14,INK,'l',True)
        p.button(49,557,49,40,role='light'); p.ico(FRUIT+'stall-256.png',59,564,29)
        p.button(108,557,236,40,'下一关',n=17)
        if state=='ad':
            p.button(126,610,141,28,'看视频领金币','cyan',pic=COIN,n=11)
        else: p.txt(196,622,'第 1 关',11,MID,'m')
    else:
        p.panel('暂存槽已满' if state=='fail' else '奖励待保存',301,268,33,327)
        if state=='fail':
            p.rect(66,372,261,55,DARK,11)
            for i,c in enumerate(('#FACF69','#E58977','#79D290','#AC91D9','#F2B169')):
                p.rect(73+i*50,380,44,39,c,7); p.txt(95+i*50,399,str((14,9,20,10,8)[i]),13,INK,'m',True)
            p.txt(196,462,'5 个暂存槽都已占用',15,INK,'m',True)
            p.button(50,503,49,38,role='light',icon='home'); p.button(109,503,234,38,'免费重试',n=16)
        else:
            p.ell(172,366,48,48,'#F7E6A9'); p.txt(196,390,'!',26,INK,'m',True)
            p.txt(196,444,'奖励尚未到账',17,INK,'m',True)
            p.txt(196,470,'无需再看视频',12,MID,'m')
            p.button(64,501,265,40,'重试领取',n=16)
    return p


def shop(top_up=False, claimed=False):
    p=Page(); p.wallet('1120','0'); p.title('补给商城')
    p.rect(17,126,359,72,'#F5FCFF',10)
    p.ico('ui/r07/diamonds-small.png',28,137,47)
    p.txt(84,148,'蚁群补给',17,INK,'l',True); p.txt(85,175,'每日一次 · +30',12,MID)
    p.button(258,144,106,34,'今日已领' if claimed else '领取','mute' if claimed else 'cyan',pic=GEM,n=13)
    if claimed:
        for x,y,size in [(275,161,17),(295,135,14),(299,101,13),(268,73,12),(213,42,13)]:
            p.ico(GEM,x-size/2,y-size/2,size)
        p.sparkle(284,88,4,'#E6FFFF')
    p.rect(17,213,359,170,PALE,12)
    p.rect(25,224,343,49,DARK,9); p.txt(39,249,'夜市机动箱',19,WHITE,'l',True)
    for i,path in enumerate((TROWEL,'@flag','@whistle')):
        x=29+i*63; p.rect(x,284,57,82,WHITE,8); p.ico(path,x+10,290,36); p.txt(x+28,349,'×2',12,INK,'m',True)
    p.button(255,323,108,36,'100','yellow',pic=GEM)
    p.heading('补给礼包',410)
    for i,(s,v,ic) in enumerate([('开工小铲包',120,TROWEL),('调度顺手包',150,'@flag'),('救场随行包',180,'@whistle'),('补货搭档包',200,TROWEL)]):
        x,y=17+i%2*185,426+i//2*150
        p.rect(x,y,174,137,WHITE,10); p.txt(x+13,y+22,s,15,INK,'l',True)
        p.rect(x+12,y+39,150,47,[SKY,MINT,LAV,'#F7EBD2'][i],7); p.ico(ic,x+56,y+43,58,39)
        p.button(x+12,y+96,150,30,str(v),'light',pic=COIN)
    if top_up:
        p.shade(170); p.panel('钻石不足',443,393)
        p.rect(27,504,339,35,'#DDEAFF',8); p.txt(38,521,'夜市机动箱',13,INK,'l',True)
        p.txt(353,521,'需要 100  ·  还差 100',11,MID,'r',True)
        for i,(s,v,ic) in enumerate([('口袋钻石袋',60,'small'),('夜市钻石匣',200,'bag'),('商队钻石箱',350,'chest')]):
            p.row(548+i*65,s,f'到账 {v}',f'ui/r07/diamonds-{ic}.png',h=55)
        p.button(38,747,317,38,'充值暂未开放','mute')
        p.txt(196,810,'充值后不会自动购买礼包',11,MID,'m')
    return p


def queen():
    p=Page(tone=('#9BCEDD','#E4F4FA')); p.wallet('1120','30'); p.title('蚁后工作台')
    p.rect(17,125,359,41,PALE,10); p.txt(196,145,'每完成一个主题，解锁对应蚁后',13,MID,'m',True)
    rows=[('港口蚁后','热带果港 · 木推车','困难 +1 · 急送 8 秒','hard-level-queen.png','当班中',SKY),
          ('菜棚蚁后','夏日菜棚 · 竹篮棚车','困难 +1 · 急送 10 秒','greenhouse-queen.png','900',MINT),
          ('果园蚁后','四季果园 · 果框厢车','困难 +2 · 急送 6 秒','orchard-queen.png','完成 36 关',LAV)]
    for i,(s,desc,note,ic,act,tint) in enumerate(rows):
        y=180+i*203; p.rect(17,y,359,188,WHITE,13)
        p.rect(26,y+10,137,167,tint,9); p.ico('ui/'+ic,29,y+17,132,150)
        p.txt(176,y+38,s,18,INK,'l',True); p.txt(177,y+68,desc,12,MID); p.txt(177,y+91,note,12,MID)
        if not i:
            p.rect(246,y+128,118,36,MINT,18); p.txt(300,y+146,act,13,INK,'m',True)
        else: p.button(246,y+128,118,36,act,'yellow' if i==1 else 'mute',pic=COIN if i==1 else None)
    return p


def action(kind):
    p=backed('play'); p.wallet('0','0')
    if kind=='tool':
        p.panel('小铲子',216,417)
        p.ico(TROWEL,155,276,84,86)
        for step,x in enumerate((72,226)):
            p.rect(x-7,386,105,91,'#DAE8FA',9)
            for i in range(9):
                if step and i==2: continue
                c=['#F4CC61','#8CC58A','#E6887D'][(i//3+i)%3]
                p.rect(x+i%3*30,395+i//3*24,25,20,c,4)
        p.glyph('right',195,433,MID)
        p.txt(196,513,'清除一格外露货物',16,INK,'m',True)
        p.button(102,557,189,43,'使用',n=16)
    elif kind=='speed':
        p.panel('加速时间',219,416)
        p.rect(30,282,333,95,'#DCEBFD',11)
        p.txt(47,306,'2 倍、3 倍共用时间',16,INK,'l',True); p.txt(48,344,'仅搬运时消耗',12,MID)
        p.txt(343,343,'3:00',27,INK,'r',True)
        p.heading('视频补给',418)
        p.rect(30,437,333,76,WHITE,10); p.glyph('play',54,475,MID); p.txt(77,463,'+2 分钟',17,INK,'l',True)
        p.txt(77,490,'完整观看视频后到账',11,MID)
        p.button(72,545,249,40,'视频暂不可用','mute')
    else:
        p.panel('重新开始？',309,220)
        p.txt(196,401,'本局进度将重置',16,INK,'m',True)
        p.button(36,453,151,40,'取消','light')
        p.button(204,453,151,40,'重新开始','yellow')
    return p


def visit(mode='visit'):
    if mode=='ticket':
        p=community(True); p.rect(24,234,345,433,PALE,9)
        p.heading('补给券已到达',256)
        p.rect(26,276,341,80,WHITE,10); p.rect(37,294,38,33,'#BDDFF3',7); p.txt(56,310,'券',13,INK,'m',True)
        p.txt(85,301,'暖暖摊主送来 1 张',15,INK,'l',True); p.txt(85,328,'打开消息不会自动领取',11,MID)
        p.button(282,299,74,33,'领取','yellow')
        p.row(366,'小桃行者拜访了你的摊位','最近动态',None,'回访','cyan',h=69)
        p.row(445,'芒果队长送来 1 张','已存入',None,'已领取','mute',h=69)
        return p
    p=Page('stall'); p.wallet('1120','30')
    p.button(19,80,31,29,role='dark',icon='left')
    p.rect(63,76,266,38,DARK,18); p.txt(196,95,'甜薯仔仔的摊位',19,WHITE,'m',True)
    p.ico(FRUIT+'stall-street.png',37,286,321,250); p.ico(MANGO,104,408,55); p.ico('items/pineapple-256.png',166,413,50)
    p.rect(19,564,355,250,PALE,14)
    p.tabs(['热带水果 · 9/12'],0,31,578,331)
    p.txt(38,630,'虚拟伙伴 · 主线 9/60 关',12,MID)
    p.rect(31,653,331,61,WHITE,9)
    p.txt(42,672,'甜薯仔仔需要帮忙',15,INK,'l',True); p.txt(42,695,'不消耗补给券',11,MID)
    p.button(255,665,99,33,'已帮助' if mode=='coins' else '帮忙 +30','mute' if mode=='coins' else 'yellow',pic=COIN,n=13)
    p.button(32,727,100,34,'关注','light'); p.button(146,727,100,34,'点赞','light'); p.button(260,727,100,34,'留言','light')
    p.txt(184,789,'向他求补给券',13,INK,'m',True); p.glyph('right',239,789,MID)
    if mode=='coins':
        # Frozen storyboard only: numeral stays unchanged through flight.
        for x,y,z in [(274,681,16),(273,612,14),(259,524,15),(225,409,15),(169,280,14),(120,149,13),(101,43,13)]:
            p.ico(COIN,x-z/2,y-z/2,z)
        for x,y in [(249,521),(197,313),(116,115)]: p.sparkle(x,y,4,'#FFE26B')
    return p


def systems(mode):
    if mode=='guide': return play(True)
    if mode=='load':
        p=Page('home'); cart(p)
        p.rect(44,729,305,64,DARK,16); p.txt(62,750,'正在装载',14,WHITE,'l',True); p.txt(334,750,'68%',14,CYAN,'r',True)
        p.meter(62,769,269,.68,CYAN); return p
    p=backed(); p.panel('GM',159,559)
    for i,s in enumerate(('隔离存档','自动消除','显示关卡信息','预览周末三单')):
        y=223+i*57; p.rect(26,y,341,49,WHITE,8); p.txt(39,y+25,s,15,INK,'l',True)
        p.rect(302,y+13,52,23,CYAN if not i else '#BBCADC',12); p.ell(334 if not i else 306,y+16,17,17,WHITE)
    p.heading('指定关卡',469)
    for i in range(24): p.button(29+i%6*56,487+i//6*45,49,36,str(i+1),'cyan' if not i else 'light',n=13)
    p.rect(103,681,187,22,'#DDE9F7',10); p.txt(196,692,'六列 · 向下滚动',11,MID,'m')
    return p


def compact(kind):
    if kind=='events':
        p=Page(); p.wallet(at=17,compact=True); p.title('限时活动')
        p.rect(13,119,334,48,PALE,10); p.txt(25,135,'周末三单',16,INK,'l',True)
        p.txt(25,154,'前两单领金币 · 三单获当届印记',10,MID)
        p.txt(332,137,'已送达 0/3',12,INK,'r',True)
        for i,s in enumerate(('港口小单','菜棚拼单')):
            y=178+i*149; p.rect(13,y,334,139,WHITE,11); order_art(p,i,23,y+9,120,120)
            p.txt(156,y+31,s,18,INK,'l',True)
            p.txt(156,y+55,('入门 · 热带果港','调度 · 带双联块的夏日菜棚')[i],11,MID)
            p.ico(COIN,156,y+91,17); p.txt(180,y+99,'+25',13,INK,'l',True)
            p.button(245,y+80,91,38,'出发')
    else:
        p=Page(); base=Image.open(BASE/'04-compact.jpg').convert('RGBA')
        p.cover('ui/r04/gameplay/scene-bg-750x1667.png',0,0,360,480)
        p.paste(base.crop((16,138,376,531)).resize(coords((360,393)),R),0,87)
        if kind=='guide':
            p.rect(8,16,51,33,NAVY,14); p.txt(33,32,'1×',13,WHITE,'m',True)
            p.rect(64,17,161,29,NAVY,13); p.txt(144,31,'第 1 关 · 0%',12,WHITE,'m',True)
            p.rect(229,16,122,33,NAVY,14); p.txt(274,32,'Lv2   Lv3',12,WHITE,'m',True); p.symbol('gear',332,32,9)
            p.rect(51,55,261,28,DARK,13); p.txt(155,69,'点亮框货箱，开始搬运',12,WHITE,'m',True)
            p.txt(280,70,'跳过',11,CYAN,'m',True)
        p.rect(19,279,320,40,NAVY,10)
        for i in range(5): p.rect(23+i*54,285,48,28,'#3B5578',7,'#7A90AF')
        p.button(295,285,39,27,role='light',icon='play')
        p.rect(12,427,336,52,PALE,12)
        for i,path in enumerate((TROWEL,'@flag','@whistle','@clip','@lamp','@rake','@tray')):
            x=16+i*47; p.ico(path,x+5,435,24,26); p.ell(x+26,451,14,14,DARK); p.txt(x+33,458,'1',9,WHITE,'m',True)
        if kind=='guide': p.rect(102,326,32,29,None,5,CYAN,2)
        else:
            p.shade(172); p.wallet('0','0',at=17,compact=True); p.panel('暂存槽已满',123,232,35,290)
            p.txt(180,202,'5 个暂存槽都已占用',15,INK,'m',True)
            p.button(65,231,230,41,'免费重试',n=16); p.button(65,287,230,36,'回夜市','light',n=13)
    p.im=p.im.crop((0,0,360*S,480*S))
    return p


def queue_rules():
    p=backed('play'); p.wallet('0','0')
    p.panel('规则说明',187,490)
    p.heading('货箱怎样进入暂存槽？',262,35)
    p.rect(32,284,329,150,WHITE,10)
    for row in range(3):
        for col in range(5):
            x,y=54+35*col,301+37*row
            selected = col==1 and row==0
            p.rect(x,y,28,28,YELLOW if selected else '#DFE8F5',5, '#946518' if selected else None,2)
            if col==1 and not selected: p.glyph('lock',x+14,y+14,MID)
    p.glyph('right',242,350,MID)
    p.rect(259,300,81,45,DARK,9)
    for i in range(5): p.rect(264+i*14,315,12,14,YELLOW if not i else '#627B9B',2)
    p.txt(299,379,'进入暂存槽',11,MID,'m',True)
    for i,(title,desc) in enumerate([('选前排','货箱被挡住时，先搬开前排'),('进入暂存槽','货箱占用一个空槽'),('自动搬运','工蚁取走同色货物')]):
        y=447+i*57
        p.ell(38,y+2,26,26,SKY); p.txt(51,y+15,str(i+1),12,INK,'m',True)
        p.txt(74,y+9,title,14,INK,'l',True); p.txt(74,y+31,desc,11,MID)
    p.button(37,630,42,29,role='light',icon='left'); p.button(314,630,42,29,role='light',icon='right')
    p.txt(196,644,'1 / 5',12,MID,'m')
    return p


def feedback():
    p=play()
    p.rect(91,65,211,25,DARK,12); p.txt(196,77,'这箱被前排挡住了',13,WHITE,'m',True)
    p.rect(244,504,109,25,MINT,12); p.txt(298,516,'急送 1.5×',13,INK,'m',True)
    return p


def partners():
    p=backed(); p.wallet('1120','30'); p.panel('',131,625)
    p.tabs(['排行榜','伙伴'],1,28,144,302,True)
    p.tabs(['伙伴','消息'],0,26,192,341)
    p.ell(331,203,8,8,'#D94F69')
    for i,(name,level) in enumerate([('甜薯仔仔',9),('布丁搬搬',13),('小桃行者',7),('芒果队长',20),('糖豆先生',16)]):
        y=249+i*82; p.rect(26,y,341,70,WHITE,10)
        p.rect(38,y+14,42,42,(MINT,SKY,LAV)[i%3],9); p.txt(59,y+35,name[0],16,INK,'m',True)
        p.txt(94,y+22,name,15,INK,'l',True); p.txt(94,y+47,f'主线 {level}/60 关',12,MID)
        p.button(271,y+17,80,35,'拜访','cyan')
    p.txt(196,718,'本地模拟伙伴',12,MID,'m')
    return p


def contact(filename,num,title,entries,compact_ratio=False):
    gutter,margin=13,22
    w,h=(360,480) if compact_ratio else (W,H)
    width=2*margin+len(entries)*w+(len(entries)-1)*gutter
    image=Image.new('RGB',coords((width,h+111)),'#172239')
    d=ImageDraw.Draw(image)
    d.text(coords((margin,23)),f'ANT / B01     {num}  {title}',font=font(19,True),fill='#F3F8FF',anchor='lm')
    d.text(coords((width-margin,23)),'设计样稿 · 待确认',font=font(12,True),fill='#92E8F3',anchor='rm')
    for i,(name,p) in enumerate(entries):
        x=margin+i*(w+gutter)
        d.text(coords((x,55)),name,font=font(14,True),fill='#CFE4FA',anchor='lm')
        image.paste(p.im.convert('RGB'),coords((x,72)))
    d.text(coords((margin,h+94)),'ANT 现有场景与素材  /  原界面布局基线  /  非运行实屏',font=font(11,False),fill='#B7CDE4',anchor='lm')
    image.resize((int(width*1.5),int((h+111)*1.5)),R).save(OUT/f'{num}-{filename}.jpg',quality=92,subsampling=0,optimize=True)


def main():
    contact('core','01','主流程',[('首页',home()),('局内 HUD',play()),('摊位与图鉴',stall())])
    contact('profile-community','02','资料与社区',[('设置 · 配送员证件',profile()),('排行 · 日榜空态',community()),('伙伴 · 待处理消息',community(True))])
    contact('handbook','03','配送手册',[('每日 · 签到小舞台',handbook(0)),('成就 · 轻量列表',handbook(1)),('收藏 · 主题卡与印记',handbook(2))])
    contact('events','04','限时活动',[('预告 · 禁用',events('locked')),('进行中 · 出发',events()),('三单已送达',events('done'))])
    contact('results','05','结算',[('首通 · 芒果收货票',receipt()),('五槽已满 · 免费重试',receipt('fail')),('广告奖励待保存 · 就地重试',receipt('pending'))])
    contact('market-queens','06','商城与蚁后',[('补给商城',shop()),('钻石不足',shop(True)),('蚁后工作台',queen())])
    contact('actions','07','操作弹板',[('小铲子 · 库存工具',action('tool')),('加速 · 视频不可用',action('speed')),('重开 · 二次确认',action('confirm'))])
    contact('system','08','系统',[('加载',systems('load')),('开局引导',systems('guide')),('隔离 GM',systems('gm'))])
    contact('social-states','09','伙伴互动',[('拜访 · 互助入口',visit()),('金币入账 · 分镜',visit('coins')),('补给券 · 手动领',visit('ticket'))])
    contact('reward-states','10','奖励状态',[('重玩 · 无新收货',receipt('replay')),('可选视频与主流程分离',receipt('ad')),('赠钻 · 到账分镜',shop(claimed=True))])
    contact('compact','11','短屏 · 360×480',[('局内引导',compact('guide')),('活动 · 不放插画',compact('events')),('失败 · 优先重试',compact('fail'))],True)
    contact('details','12','规则与状态',[('规则 · 前排／暂存槽／搬运',queue_rules()),('局内 · 遮挡提示与急送',feedback()),('伙伴列表 · 轻行与拜访',partners())])


if __name__=='__main__':
    main()
