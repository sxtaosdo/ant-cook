"""Generate Ant C01 static approval sheets (Pillow + macOS Hiragino Sans GB).
Uses only local Ant art and B01's generic Pillow drawing helpers, not its layouts.
"""
import json
import math
import runpy
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw, ImageFilter, ImageOps

OUT = Path(__file__).resolve().parent
B = runpy.run_path(str(OUT.parent / 'ant-party-ui-b01' / 'render.py'))
ROOT, R, S = B['ROOT'], B['R'], B['S']
coords, box, font = B['coords'], B['box'], B['font']
FRUIT, LEAF, MANGO, TROWEL = (B[k] for k in ('FRUIT', 'LEAF', 'MANGO', 'TROWEL'))
COIN, GEM, CRATE = B['COIN'], '@diamond', B['CRATE']
INK, WHITE, BODY, MID = '#14223B', '#FFFEF8', '#F0F7FF', '#425C7E'
EDGE, DARK, SLATE = '#101B32', '#1C263D', '#364660'
AZURE, CYAN, LIME, GOLD, CORAL = '#1688EA', '#6CEBFF', '#70ED80', '#FFD251', '#F86E66'
W, H = 393, 852
TOOLS = (TROWEL, '@flag', '@whistle', '@clip', '@lamp', '@rake', '@tray')
ITEMS = (FRUIT+'stall-256.png', MANGO, 'items/pineapple-256.png', 'items/banana-256.png', 'items/coconut-256.png',
         'items/restaurant-papaya-256.png', 'items/restaurant-dragon-fruit-256.png', 'items/restaurant-mangosteen-256.png',
         'items/restaurant-guava-256.png', FRUIT+'lantern-new.png', FRUIT+'sign-new.png', FRUIT+'planter-new.png')
LEVEL = json.loads((ROOT/'assets/AntContent/themes/tropical-fruit/config/levels.json').read_text())['levels'][0]
STOCK = LEVEL['mosaic']['stockColors']


def tint(color, target, factor):
    return '#'+''.join(f'{round(a+(b-a)*factor):02x}' for a,b in zip(ImageColor.getrgb(color),ImageColor.getrgb(target)))
KEYS = {
    'blue': ('#55D8FF','#218DEE','#174EA1','#A5F3FF'),
    'yellow': ('#FFE992','#FFBC24','#A85717','#FFF6C3'),
    'green': ('#A8FF91','#41D16A','#176F4B','#D7FFB9'),
    'red': ('#FFAC90','#EA685C','#9D343C','#FFD6B6'),
    'slate': ('#627592','#40536E','#25344F','#A2B4CC'),
    'light': ('#FFFFFF','#D8EAFE','#8199BF','#FFFFFF'),
    'off': ('#DAE4F0','#BCCBDE','#8A9FB8','#F2F7FC'),
}


class Page(B['Page']):
    def __init__(self, kind='blue', w=W, h=H):
        self.w, self.h = w, h
        self.im = Image.new('RGBA', coords((w,h)), DARK)
        self.d = ImageDraw.Draw(self.im)
        if kind == 'scene':
            self.cover(FRUIT+'harbor-street.jpg',0,0,w,h)
        elif kind == 'blue':
            self.gradient(0,0,w,h,('#113DCE','#0C81CD'))
            glow = Image.new('RGBA', self.im.size)
            ImageDraw.Draw(glow).ellipse(box(w*.02,h*.22,w*.96,h*.54),fill=(32,195,249,212))
            self.paste(glow.filter(ImageFilter.GaussianBlur(59*S)),0,0)
            layer=Image.new('RGBA',self.im.size)
            surface,self.im=self.im,layer
            self.d=ImageDraw.Draw(layer)
            for row,y in enumerate(range(75,h-16,68)):
                for i,x in enumerate(range(27+(row%2)*35,w-12,77)):
                    c = '#67CAFA32'
                    if (i+row)%3==0:
                        self.line([(x-7,y-4),(x,y-8),(x+7,y-4),(x+7,y+4),(x,y+8),(x-7,y+4),(x-7,y-4),(x,y),(x+7,y-4)],c)
                        self.line([(x,y),(x,y+8)],c)
                    else:
                        self.line([(x-3,y),(x+3,y)],c); self.line([(x,y-3),(x,y+3)],c)
            surface.alpha_composite(layer)
            self.im=surface; self.d=ImageDraw.Draw(surface)
        else:
            self.gradient(0,0,w,h,('#3E4C69','#29334E'))

    def label(self,x,y,s,n=16,align='m',c=WHITE,sw=1.4):
        self.d.text(coords((x,y)),s,font=font(n,True),fill=c,anchor=align+'m',stroke_width=round(sw*S),stroke_fill=EDGE)

    def key(self,x,y,w,h,text='',tone='blue',icon=None,pic=None,n=16,depth=5):
        top,end,base,shine = KEYS[tone]
        r = min(11,h//3)
        self.rect(x-2,y-1,w+4,h+depth+3,EDGE,r+2)
        self.rect(x,y+depth,w,h,base,r)
        self.gradient(x,y,w,h,(top,end),r)
        self.line([(x+r,y+2),(x+w-r,y+2)],shine,1)
        if h>=28 and tone not in ('off','slate','light'):
            self.ell(x+4,y+4,4,4,shine)
        c = INK if tone in ('light','off') else WHITE
        if pic:
            self.ico(pic,x+6,y+(h-16)/2,16)
        if icon:
            self.glyph(icon,x+w/2,y+h/2,c)
        if text:
            if pic:
                width=font(n,True).getlength(text)/S
                n=min(n,max(9,int((w-29)*n/width)))
            dx=8 if pic else 0
            if tone in ('light','off'):
                self.txt(x+w/2+dx,y+h/2,text,n,c,'m',True)
            else:
                self.label(x+w/2+dx,y+h/2,text,n,sw=1.1 if n<17 else 1.7)

    def wallet(self,coins='0',gems='0',x=16,y=25,plus=True):
        for idx,(img,num) in enumerate(((COIN,coins),(GEM,gems))):
            u=x+idx*100
            self.rect(u+2,y,91,28,'#192744',8,'#0F192D')
            self.ico(img,u-2,y-2,32)
            self.label(u+50,y+14,num,14,sw=1)
            if idx and plus: self.key(u+72,y+2,21,23,tone='yellow',icon='plus',depth=2)

    def top(self,title, coins='1120',gems='30'):
        self.wallet(coins,gems)
        self.key(17,73,36,34,tone='slate',icon='left')
        self.key(68,72,self.w-86,36,title,'blue',n=22)

    def panel(self,title,y,h,x=18,w=None,tone='blue',close=True):
        w=w or self.w-2*x
        self.rect(x-2,y-2,w+4,h+9,EDGE,18)
        self.gradient(x,y,w,h,('#48C1FF','#207CDF'),16)
        self.rect(x+7,y+43,w-14,h-50,BODY,10,'#12569C')
        self.key(x+8,y-8,w-16,42,title,tone,n=21)
        if close: self.key(x+w-42,y-11,32,30,tone='red',icon='x',depth=3)

    def dark_field(self,x,y,w,h,r=10):
        self.rect(x,y,w,h,'#233049',r,'#121C32',2)
        self.line([(x+r,y+h-2),(x+w-r,y+h-2)],'#546883',1)

    def tabs(self,labels,sel,x,y,w):
        step=w/len(labels)
        self.rect(x,y,w,39,'#C1D5EF',10)
        for i,s in enumerate(labels):
            if i==sel: self.key(x+i*step+3,y+2,step-6,31,s,'blue',n=14,depth=3)
            else: self.txt(x+(i+.5)*step,y+18,s,14,INK,'m',True)

    def tile(self,x,y,w,h,img=None,tint='#DCEAFE'):
        self.rect(x,y,w,h,tint,9,'#AEC8E8')
        if img: self.ico(img,x+6,y+5,w-12,h-10)

    def row(self,y,title,desc='',img=None,act='',tone='blue',pic=None,h=69,x=35,w=323):
        self.rect(x,y,w,h,WHITE,10,'#BCD0E9')
        sx=x+12
        if img:
            self.tile(x+7,y+7,49,h-14,img); sx=x+65
        self.txt(sx,y+(h/2 if not desc else 20),title,15,INK,'l',True)
        if desc: self.txt(sx,y+h-18,desc,11,MID)
        if act: self.key(x+w-84,y+(h-30)//2,73,30,act,tone,pic=pic,n=12,depth=3)

    def progress(self,x,y,w,v):
        self.rect(x,y,w,9,'#C4D7ED',4,'#99B5D6')
        if v: self.gradient(x+1,y+1,(w-2)*v,7,('#9DFA8A','#47C379'),3)

    def stamp(self,x,y,size=24):
        self.rect(x,y,size,size,'#825BCB',5,'#49387D',2)
        self.txt(x+size/2,y+size/2,'章',max(9,size//2),WHITE,'m',True)

    def confetti(self,x,y,w,h):
        for i in range(12):
            u=x+5+((i*53+21)%(w-10)); v=y+((i*37+9)%(h-8))
            c=(CYAN,GOLD,LIME,'#F9A1C9')[i%4]
            if i%3: self.rect(u,v,4+i%3,4+i%3,c,1)
            else: self.sparkle(u,v,6,c)


def shadow(p,cx,cy,w):
    im=Image.new('RGBA',coords((w+44,50)))
    ImageDraw.Draw(im).ellipse(box(22,12,w,21),fill=(7,13,42,133))
    p.paste(im.filter(ImageFilter.GaussianBlur(6*S)),cx-(w+44)/2,cy-20)


def hero(p,y):
    shadow(p,196,y+178,315)
    p.ell(32,y+130,329,59,'#164D96','#12356D',2)
    p.ell(32,y+116,329,55,'#60C9FA','#B7F4FF',2)
    p.ell(52,y+123,289,38,'#4099D9','#3D86BC')
    p.ico('home/cart.png',46,y+35,296,130)
    p.ico(MANGO,95,y-34,95,118)


def home(loading=False,hud=True):
    p=Page()
    if not loading and hud:
        p.wallet()
        p.key(293,21,37,34,tone='slate'); p.symbol('trophy',311,38,11)
        p.key(342,21,37,34,tone='slate'); p.symbol('gear',360,38,12)
    p.label(196,177,'蚂蚁夜市',42,sw=3)
    p.rect(125,213,143,24,'#164A93',7,'#73CAFF')
    p.txt(196,225,'热 带 果 港',12,'#D5F3FF','m',True)
    p.confetti(25,291,343,242)
    hero(p,363)
    if loading:
        p.dark_field(66,687,261,42)
        p.progress(80,710,233,.68)
        p.label(196,699,'正在装载  68%',14,sw=1)
        return p
    p.key(109,613,175,32,'第 1 关','slate',n=14,depth=3)
    p.key(69,652,255,57,'开始配送','yellow',n=27,depth=8)
    p.glyph('right',296,679,INK)
    p.key(17,696,35,25,'GM','slate',n=10,depth=2)
    p.rect(0,759,W,93,EDGE); p.line([(0,759),(W,759)],'#538BD0',2)
    for i,(img,name,tone) in enumerate(zip((FRUIT+'stall-256.png','@book','@ticket','ui/hard-level-queen.png'),('摊位','手册','活动','蚁后'),('blue','blue','yellow','green'))):
        x=19+93*i
        p.key(x,768,75,65,tone='slate',depth=4)
        p.rect(x+24,764,28,3,KEYS[tone][1],1)
        p.ico(img,x+21,772,33,34)
        p.label(x+37.5,820,name,13,sw=1)
    return p


@lru_cache(maxsize=1)
def mango_mosaic():
    # Original 38 x 52 board pair, including its cream non-interactive backing.
    with Image.open(OUT.parent/'ant-board-pairs/mango-normal.png') as img:
        return img.convert('RGBA')


def block(p,x,y,s,h,color,count,locked=False):
    top=STOCK[color]
    base,shine=tint(top,'#101B32',.31),tint(top,'#FFF5E4',.25)
    p.rect(x-1,y-1,s+2,h+5,EDGE,7)
    p.rect(x,y+4,s,h,base,6)
    p.gradient(x,y,s,h,(shine,top),6)
    p.line([(x+8,y+3),(x+s-8,y+3)],shine,1)
    if locked:
        cover=Image.new('RGBA',coords((s,h)))
        ImageDraw.Draw(cover).rounded_rectangle(box(0,0,s,h),6*S,fill=(38,50,72,67))
        p.paste(cover,x,y)
    p.label(x+s/2-(2 if locked else 0),y+h*.43,str(count),max(10,int(h*.45)),sw=1.15)
    if locked:
        lx,ly=x+s-9,y+h-9
        p.d.arc(box(lx-2,ly-4,5,7),180,360,fill=WHITE,width=S)
        p.rect(lx-4,ly-1,9,7,EDGE,2,WHITE)


def board(p,x,y,w,h,cleared=False):
    p.rect(x-4,y-3,w+8,h+10,'#172135',17)
    p.gradient(x,y,w,h,('#9CACCA','#4E6584'),15)
    p.rect(x+3,y+3,w-6,h-6,'#27354F',12,'#C1D3ED')
    if cleared:
        m=Image.new('RGBA',mango_mosaic().size,'#F8EBD7')
    else: m=mango_mosaic()
    img=m.resize(coords((w-20,h-18)),R)
    p.paste(img,x+10,y+9,7)
    for u in (x+7,x+w-7):
        for v in (y+7,y+h-7): p.ell(u-1.4,v-1.4,2.8,2.8,'#D9E5F6')


def rack(p,y,count=0,short=False):
    x=15; w=p.w-30; step=(w-55)/5
    p.rect(x,y,w-51,43 if not short else 35,SLATE,9,'#6F82A0')
    boxh=33 if not short else 25
    for i in range(5):
        u=x+4+i*step
        p.dark_field(u,y+5,step-6,boxh,5)
        if i<count: block(p,u+1,y+5,step-8,boxh-4,('charcoal','citrus','leaf','berry','citrus')[i],(19,14,20,9,8)[i])
    p.key(p.w-58,y+3,41,boxh,tone='yellow',icon='play',depth=3)


def tools(p,y,short=False):
    step=(p.w-19)/7
    for i,img in enumerate(TOOLS):
        x=11+i*step; h=36 if short else 43
        p.key(x,y,step-6,h,tone='slate',depth=4)
        p.ico(img,x+5,y+4,step-17,h-10)
        p.ell(x+step-20,y+h-14,15,15,EDGE,'#99D2F8')
        p.txt(x+step-12.5,y+h-6.5,'1',9,WHITE,'m',True)


@lru_cache(maxsize=1)
def charcoal_ant():
    source=B['art']('transport/ants/heading-1.png')
    shaded=ImageOps.colorize(source.convert('L'),'#1B1626',tint(STOCK['charcoal'],'#9999B0',.46)).convert('RGBA')
    shaded.putalpha(source.getchannel('A'))
    return shaded.crop(source.getbbox()).resize(coords((9,8)),R)


def play(mode='play',short=False,hud=True):
    p=Page('slate',360,480) if short else Page('slate')
    guided=mode=='guide'; cleared=mode=='clear'; notice=mode=='toast'; fail=mode=='fail'
    key_y=14 if short else 25
    if hud:
        p.key(13,key_y,49,29,'1×','blue',n=13,depth=3)
        p.key(70,key_y,p.w-210,29,'第 1 关 · '+('100%' if cleared else '0%'),'blue',n=13,depth=3)
        for i in (0,1): p.key(p.w-132+i*42,key_y,36,29,f'Lv{i+2}','slate',n=11,depth=3)
        p.key(p.w-46,key_y,34,29,tone='slate',depth=3); p.symbol('gear',p.w-29,key_y+14,10)
    cue_y=54 if short else 70
    if guided:
        p.dark_field(p.w/2-124,cue_y,248,27,7); p.txt(p.w/2-14,cue_y+14,'点亮框货箱，开始搬运',12,WHITE,'m',True)
        p.txt(p.w/2+100,cue_y+14,'跳过',11,CYAN,'m',True)
    elif notice:
        p.dark_field(p.w/2-98,cue_y,196,26); p.txt(p.w/2,cue_y+13,'这箱被前排挡住了',13,WHITE,'m',True)
    elif not cleared and not fail and hud:
        cx,cy=p.w/2-34,cue_y+13
        p.ell(cx-9,cy-9,18,18,EDGE,GOLD)
        p.poly([(cx+1,cy-6),(cx-4,cy+1),(cx-1,cy+1),(cx-2,cy+6),(cx+5,cy-1),(cx+1,cy-1)],GOLD)
        p.label(p.w/2+10,cy,'25 连击',15,c=GOLD,sw=1)
    bx,by,bw,bh=(93,85,174,202) if short else (40,106,313,367)
    board(p,bx,by,bw,bh,cleared)
    hole_y=288 if short else 490
    p.ico('ui/r04/gameplay/ant-hole.png',p.w/2-31,hole_y,62,22 if short else 39)
    rack_y=313 if short else 548
    rack(p,rack_y,5 if fail else int(not guided and not cleared),short)
    if not short and not fail and not guided and not cleared:
        # Staged transport pose follows the left entry in the existing Ant HUD.
        for i in range(8):
            p.paste(charcoal_ant(),46+i*4.2,542-i*10.4)
    if notice:
        p.rect(p.w-118,hole_y+6,96,24,LIME,7,EDGE,1); p.txt(p.w-70,hole_y+18,'急送 1.5×',12,INK,'m',True)
    if not cleared:
        dx,sy,sw,h=(45,355,37,23) if short else (58,620,48,43)
        for g in LEVEL['groups']:
            c,r=g['pile'],g['depth']
            if c==0 and not guided and not fail: r-=1
            if not 0<=r<3: continue
            u=(p.w-4*dx-sw)/2+c*dx; v=sy+r*(h+5)
            if guided and r==0 and c==0: p.rect(u-5,v-5,sw+10,h+13,None,9,CYAN,2)
            block(p,u,v,sw,h,g['color'],g['count'],r>0)
        p.key(12,405 if short else 681,36,23,'GM','slate',n=10,depth=2)
    tools(p,440 if short else 790,short)
    return p


def stall(visit=False, flight=False):
    p=Page('scene'); p.wallet('1120' if visit else '0','30' if visit else '0')
    p.key(15,78,39,36,tone='slate',icon='left' if visit else None)
    if not visit:p.symbol('people',34,96,12)
    p.key(63,78,264,36,'甜薯仔仔的摊位' if visit else '热带水果  12/12','blue',n=19)
    p.key(337,78,39,36,tone='slate',icon='x' if visit else 'home')
    shadow(p,196,531,307)
    p.ico(FRUIT+'stall-street.png',29,277,335,269)
    for i,j in enumerate((1,6,2,7,3)):
        p.ico(ITEMS[j],58+i*54,426-i%2*9,43,42)
    if visit:
        p.panel('热带水果  ·  9/12',571,247,close=False)
        p.txt(38,632,'本地模拟伙伴 · 主线 9/60',12,MID)
        p.row(648,'甜薯仔仔需要帮忙','不消耗补给券',act='已帮助' if flight else '帮忙 +30',tone='off' if flight else 'green',pic=COIN,h=56)
        for i,s in enumerate(('关注','点赞','留言')): p.key(36+i*108,722,101,33,s,'light',n=13)
        p.txt(196,788,'向他求补给券  ›',13,INK,'m',True)
        if flight: fly(p,COIN,(288,676),(30,39),-52)
    else:
        p.rect(18,588,357,151,EDGE,14,'#BCE3FF',2)
        for i,im in enumerate(ITEMS):
            x=28+(i%6)*57; y=599+(i//6)*55
            p.tile(x,y,51,49,im,'#67DEFD' if i==1 else '#D3E6F9')
            if i==1: p.rect(x-1,y-1,53,51,None,8,WHITE,2)
        p.label(196,725,'芒果',13,sw=1)
        p.key(38,759,43,38,tone='slate',icon='left'); p.key(311,759,43,38,tone='slate',icon='right')
        p.rect(100,759,193,42,'#344A60',9,'#A1D4BC',2)
        p.glyph('ok',139,780,LIME); p.txt(208,780,'已完成',17,WHITE,'m',True)
        for i in range(5): p.rect(159+i*17,821,8,8,CYAN if i==0 else '#92A4C1',2)
    return p


def fly(p,path,a,b,bend):
    for t,z in ((0,16),(.19,16),(.38,14),(.58,14),(.77,12),(.94,12)):
        x=a[0]+(b[0]-a[0])*t+math.sin(math.pi*t)*bend
        y=a[1]+(b[1]-a[1])*t
        p.ico(path,x-z/2,y-z/2,z)


def result(state,short=False):
    success=state in ('first','replay','ad')
    p=play('fail' if state=='full' else 'clear',short,hud=False)
    p.shade(186); p.wallet(x=(p.w-193)//2,y=22,plus=False)
    if success:
        p.rect(32,295,329,315,EDGE,17)
        p.gradient(35,290,323,314,('#66D5FF','#2D89EB'),15)
        if state=='first': p.confetti(40,194,313,240)
        p.key(60,250,273,51,'配送成功','blue',n=28,depth=7)
        p.gradient(59,324,275,154,('#398ADA','#195FB6'),10)
        p.rect(60,325,273,152,None,10,'#A9EDFF')
        p.txt(73,342,'夜市收货票',11,'#D3F6FF','l',True)
        if state=='first':
            p.ell(144,344,105,105,None,'#8AE8FA',2); p.ico(MANGO,142,335,109,112)
        else:
            p.ell(165,351,63,63,'#1D67BF','#AFFFE2',3)
            p.ell(171,357,51,51,None,'#AFFFE2')
            p.line([(184,382),(193,391),(210,372)],'#AFFFE2',5)
        p.label(196,459,'首次收货 · 芒果' if state=='first' else '本次无新收货',15,sw=1.3)
        p.dark_field(75,488,243,36,7); p.ico(CRATE,91,497,18); p.label(132,506,str(len(LEVEL['cells'])),14,sw=1)
        p.ico(ITEMS[0],236,494,24); p.label(283,506,'1/12',14,sw=1)
        p.key(61,538,45,43,tone='light'); p.ico(ITEMS[0],71,545,25)
        p.key(116,538,216,43,'下一关','green',n=20)
        if state=='ad':
            p.key(101,629,191,38,'看视频领金币','blue',pic=COIN,n=14)
            p.glyph('play',275,648,WHITE)
        return p
    x=26; w=p.w-52; y=140 if short else 285; cx=p.w/2
    p.panel('暂存槽已满' if state=='full' else '奖励待保存',y,210 if short else 269,x,w,'yellow')
    if state=='full':
        for i,col in enumerate(('charcoal','citrus','leaf','berry','citrus')):
            block(p,cx-111+i*45,y+60,39,30,col,(19,14,20,9,8)[i])
        p.txt(cx,y+113,'5 个暂存槽都已占用',15,INK,'m',True)
        ky=y+(139 if short else 181)
        p.key(cx-120,ky,42,41,tone='light',icon='home'); p.key(cx-66,ky,187,41,'免费重试','green',n=17)
    else:
        p.ell(cx-20,y+62,40,40,'#FFE899','#B58422'); p.txt(cx,y+82,'!',23,INK,'m',True)
        p.txt(cx,y+134,'奖励尚未到账',17,INK,'m',True)
        p.txt(cx,y+158,'无需再看视频',12,MID,'m')
        p.key(cx-115,y+186,230,42,'重试领取','green',n=18)
    return p
