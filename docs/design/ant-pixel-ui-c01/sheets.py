"""C01 review-only compositions. Run with Python 3 and Pillow from the workspace."""
from PIL import Image, ImageDraw

from render import (Page, OUT, R, W, H, coords, font, FRUIT, LEAF, MANGO,
                    COIN, GEM, CRATE, TROWEL, ITEMS, INK, WHITE, BODY, MID,
                    EDGE, SLATE, CYAN, GOLD, LIME, CORAL, home, play, stall, result, fly)


def overlay(kind, title, y, h, tone='blue'):
    p=home(hud=False) if kind=='home' else play(hud=False)
    p.shade(186)
    p.wallet(x=100,y=22)
    p.panel(title,y,h,tone=tone)
    return p


def handbook(tab):
    p=overlay('home','配送手册',151,621)
    p.tabs(('每日','成就','收藏'),tab,35,204,323)
    if tab==0:
        p.gradient(35,256,323,121,('#FFE590','#F4AE38'),12)
        p.confetti(36,257,319,113)
        p.ico('home/cart.png',45,304,111,62); p.ico(COIN,64,264,53)
        p.label(173,279,'累计签到',21,'l'); p.txt(174,306,'第 1 档 · 漏签不清零',12,INK)
        p.key(175,330,164,32,'+20   签到','green',pic=COIN,n=13)
        p.row(390,'每日挑战','今日首胜 · 免费重试','@challenge','出发','blue',h=65)
        for i,(n,c,f) in enumerate((('完成 1 关','+5',1),('完成 3 关','+10',1/3),('完成 5 关','+15',.2),('在线 5 分钟','+5',.2))):
            y=470+i*65
            p.row(y,n,act='领取' if f==1 else '进行中',tone='green' if f==1 else 'off',pic=COIN if f==1 else None,h=56)
            p.progress(49,y+38,138,f); p.ico(COIN,206,y+20,17); p.txt(229,y+29,c,12,INK,'l',True)
        p.txt(196,742,'下滑查看其余任务  ↓',11,MID,'m')
    elif tab==1:
        for i,(title,note,f,ic) in enumerate((('餐桌常客','任领一餐记一天',5/14,'@ticket'),('周末快递章','周末补助 · 两天配送',.5,CRATE),('一周不缺席','连续签到 4/7 天',4/7,'@book'),('夜市全勤员','连续签到 4/30 天',4/30,ITEMS[9]))):
            y=257+i*111
            p.row(y,title,note,ic,'去活动' if i<2 else '',h=88)
            p.progress(101,y+40,137,f)
        p.txt(196,732,'下滑查看其他成就与既有奖励  ↓',12,MID,'m')
    else:
        p.row(257,'配送收集','主题与实物收货记录',ITEMS[0],'清单',h=70)
        p.txt(37,357,'纪念印记',15,INK,'l',True)
        for i,(s,img,c) in enumerate((('灯笼印记',ITEMS[9],'#FFDFAB'),('补给印记',CRATE,'#BDEAF7'),('街区印记','@ticket','#DCD2F9'))):
            y=379+i*111
            p.rect(35,y,323,96,WHITE,10,'#BDD4E8'); p.tile(43,y+8,101,80,img,c)
            p.txt(158,y+24,s,16,INK,'l',True)
            p.stamp(158,y+50,20); p.txt(185,y+60,str((3,5,8)[i]),13,INK,'l',True)
            p.key(269,y+46,73,30,'兑换','green' if not i else 'off',n=12)
        p.txt(196,735,'持有 3 枚印章  ·  下滑查看更多  ↓',12,MID,'m')
    return p


ORDERS=(('港口小单','入门 · 热带果港',FRUIT,MANGO),
        ('菜棚拼单','调度 · 夏日菜棚',LEAF,'items/okra-256.png'),
        ('夜市大单','困难 · 夜市加急委托',LEAF,'items/luffa-256.png'))


def event(state='open',short=False):
    p=Page('blue',360,480) if short else Page()
    p.top('限时活动'); a=p.w-32
    if not short:
        p.cover('ui/r04/activity-desk.png',16,130,a,99,11)
        p.label(28,155,'市集补给站',20,'l'); p.txt(29,190,'北京时间',12,WHITE)
    y=126 if short else 241
    p.rect(16,y,a,75,EDGE,11)
    p.label(29,y+18,'周末三单',18,'l',sw=1)
    s={'open':'已送达 0/3','locked':'现在仅预告','done':'已送达 3/3'}[state]
    p.rect(p.w-132,y+7,104,25,LIME if state=='done' else '#3E5D81',6)
    p.txt(p.w-80,y+20,s,12,INK if state=='done' else WHITE,'m',True)
    if state=='locked': p.txt(29,y+53,'周五 00:00 开放',13,WHITE)
    else:
        p.ico(COIN,29,y+41,22); p.txt(56,y+52,'前两次送达各 +25',12,WHITE,'l',True)
        p.stamp(209,y+42,20); p.txt(237,y+52,'三单印记',12,WHITE,'l',True)
    for i,(s,d,theme,item) in enumerate(ORDERS[:2] if short else ORDERS):
        u=y+86+i*(119 if short else 153); h=105 if short else 139
        p.rect(16,u,a,h,BODY,11,EDGE,2)
        p.tile(24,u+8,107 if short else 133,h-16,tint=('#C7EBFE','#CCF1D9','#E3D8F6')[i])
        p.ico(theme+'stall-street.png',30,u+10,95 if short else 121,h-24)
        p.ico(item,66 if short else 76,u+h/2,47 if short else 56,h*.45)
        sx=142 if short else 172
        p.txt(sx,u+23,s,19,INK,'l',True); p.txt(sx,u+49,d,11,MID)
        p.txt(p.w-27,u+23,f'Lv{(1,14,19)[i]}',12,MID,'r',True)
        if state=='done': p.glyph('ok',sx+7,u+102,'#147C52'); p.txt(sx+21,u+102,'已送达',12,'#176144','l',True)
        p.key(p.w-118,u+h-45,92,30,{'open':'出发','locked':'待开放','done':'重玩'}[state],{'open':'yellow','locked':'off','done':'light'}[state],n=15,depth=3)
    if short: p.txt(p.w/2,459,'下滑查看夜市大单  ↓',11,WHITE,'m',True)
    return p


def shop(state='base'):
    p=Page(); p.top('补给商城','1120','0')
    p.rect(16,131,361,85,BODY,12,EDGE,2)
    p.tile(25,141,67,63,'ui/r07/diamonds-small.png','#CAEFFF')
    p.txt(101,157,'蚁群补给',19,INK,'l',True)
    p.txt(103,188,'每日一次 · +30',12,MID)
    p.key(261,154,104,36,'今日已领' if state=='flight' else '领取','off' if state=='flight' else 'green',pic=GEM,n=14)
    if state=='flight': fly(p,GEM,(275,172),(129,39),57)
    p.rect(16,231,361,185,EDGE,13)
    p.key(25,228,342,39,'夜市机动箱','blue',n=20)
    for i,im in enumerate((TROWEL,'@flag','@whistle')):
        x=27+i*67; p.tile(x,285,59,65,im,('#BDE9FB','#BAEFCF','#FFE0B0')[i]); p.label(x+29,371,'×2',14,sw=1)
    p.key(250,327,111,40,'100','yellow',pic=GEM,n=19)
    p.label(20,447,'补给礼包',18,'l')
    bundles=(('开工小铲包',120,((TROWEL,3),)),('调度顺手包',150,(('@flag',1),('@clip',1))),
             ('救场随行包',180,(('@whistle',1),('@rake',1))),('补货搭档包',200,((TROWEL,2),('@clip',1))))
    for i,(s,n,icons) in enumerate(bundles):
        x=16+(i%2)*184; y=474+(i//2)*165
        p.rect(x,y,176,151,BODY,11,EDGE,2)
        p.txt(x+88,y+23,s,16,INK,'m',True)
        p.tile(x+10,y+44,156,50,tint=('#D4EDFF','#D7F2CB','#FFE5C4','#DFD8F8')[i])
        for j,(im,count) in enumerate(icons):
            lx=x+(63 if len(icons)==1 else 21+j*72)
            p.ico(im,lx,y+54,31); p.txt(lx+34,y+70,f'×{count}',11,INK,'l',True)
        p.key(x+10,y+106,156,31,str(n),'light',pic=COIN,n=17,depth=4)
    if state=='topup':
        p.shade(185); p.wallet('1120','0',plus=False)
        p.panel('钻石不足',428,389)
        p.txt(196,491,'夜市机动箱 · 需要 100 / 还差 100',13,INK,'m',True)
        for i,(n,label,img) in enumerate(((60,'口袋钻石袋','small'),(200,'夜市钻石匣','bag'),(350,'商队钻石箱','chest'))):
            p.row(514+i*62,label,f'到账 {n}',f'ui/r07/diamonds-{img}.png',h=55)
        p.key(67,716,259,41,'充值暂未开放','off',n=16)
        p.txt(196,790,'充值后不会自动购买礼包',12,MID,'m')
    return p


def queen():
    p=Page(); p.top('蚁后工作台'); p.txt(196,135,'完成对应主题后解锁',13,WHITE,'m',True)
    data=(('港口蚁后','热带果港 · 木推车','hard-level-queen.png','当班中',None),
          ('菜棚蚁后','夏日菜棚 · 竹篮棚车','greenhouse-queen.png','900',COIN),
          ('果园蚁后','四季果园 · 果框厢车','orchard-queen.png','完成 36 关',None))
    for i,(name,desc,img,action,currency) in enumerate(data):
        y=156+i*210
        p.rect(17,y,359,192,BODY,13,EDGE,2)
        p.tile(25,y+9,149,173,'ui/'+img,('#BCE6FC','#C8EAD5','#DED7F9')[i])
        p.txt(188,y+41,name,21,INK,'l',True)
        p.txt(191,y+76,desc,13,MID)
        p.txt(191,y+108,('困难 +1 · 急送 8 秒','困难 +1 · 急送 10 秒','困难 +2 · 急送 6 秒')[i],12,MID)
        if not i:
            p.rect(210,y+133,148,36,'#B9ECCF',9); p.glyph('ok',234,y+152,'#187349'); p.txt(288,y+151,action,15,'#165638','m',True)
        else: p.key(213,y+130,145,39,action,'yellow' if i==1 else 'off',pic=currency,n=16)
    return p


def settings():
    p=overlay('play','设置',152,572)
    p.rect(35,208,323,118,'#D9EAFD',11)
    p.tile(46,221,55,57,tint='#FFE39D'); p.txt(73,249,'蚂',24,INK,'m',True)
    p.txt(115,231,'蚂蚁摊主',20,INK,'l',True)
    p.txt(116,259,'离线模式 · 保存在本机',12,MID); p.txt(47,303,'ID：ANT-DEMO',11,MID)
    p.key(262,267,82,32,'登录','blue',n=14)
    p.txt(36,350,'声音',14,MID,'l',True)
    for i,s in enumerate(('音乐','音效')):
        x=35+i*164
        p.rect(x,366,159,47,WHITE,9,'#B9CFEA'); p.txt(x+11,390,s,14,INK,'l',True)
        p.rect(x+94,377,50,24,'#33BD67',10,EDGE); p.ell(x+122,379,20,20,WHITE)
    p.txt(36,443,'本局操作',14,MID,'l',True)
    p.key(38,459,147,37,'返回首页','light',n=15); p.key(207,459,147,37,'重新开始','light',n=15)
    p.row(523,'规则说明',img='@book',act='打开',h=55)
    p.row(590,'意见反馈',img='@ticket',act='打开',h=55)
    p.txt(196,684,'用户协议  ·  隐私政策',12,MID,'m')
    return p


def community(mode):
    p=overlay('home','社区',148,626)
    p.tabs(('排行榜','伙伴'),int(mode!='rank'),35,204,323)
    p.tabs(('日榜','总榜') if mode=='rank' else ('伙伴','消息'),int(mode in ('inbox','ticket')),35,250,323)
    if mode=='rank':
        p.rect(35,307,323,34,SLATE,7)
        p.txt(49,324,'名次',12,WHITE); p.txt(112,324,'玩家',12,WHITE); p.txt(342,324,'今日主线首通',12,WHITE,'r')
        p.rect(35,349,323,298,WHITE,11,'#BCD3ED')
        p.ell(160,416,73,73,'#1C4D96','#ADE4FF',2); p.symbol('trophy',196,452,23)
        p.txt(196,516,'今日暂无记录',19,INK,'m',True)
        p.txt(196,547,'仅计当日主线首通',12,MID,'m')
        p.rect(35,662,323,38,'#FFEAB1',9); p.txt(50,681,'—',14,MID); p.txt(98,681,'蚂蚁摊主',14,INK,'l',True); p.txt(342,681,'0 关',14,INK,'r',True)
        p.txt(196,733,'本地模拟伙伴 · 趣味排行',12,MID,'m')
    elif mode=='ticket':
        p.rect(35,311,323,136,'#DBF2FF',10,'#A5CCE7')
        p.tile(47,336,50,55,tint='#B9E2F5'); p.txt(72,364,'券',22,INK,'m',True)
        p.txt(108,340,'补给券已到达',18,INK,'l',True)
        p.txt(109,370,'暖暖摊主送来 1 张',12,MID)
        p.txt(110,411,'打开消息不会自动领取',11,MID)
        p.key(267,382,79,39,'领取','green',n=15)
        p.row(462,'小桃行者拜访了你的摊位','最近动态',act='回访')
        p.row(545,'芒果队长送来 1 张','已存入',act='已领取',tone='off')
    else:
        p.txt(38,310,'待处理 10' if mode=='inbox' else '本地模拟伙伴',13,MID,'l',True)
        if mode=='inbox': p.txt(350,310,'今日已帮助 0/10',12,MID,'r')
        else: p.ell(327,262,10,10,CORAL,EDGE)
        for i,(name,lv) in enumerate((('芒果队长',20),('糖豆搬搬',6),('小桃行者',7),('布丁搬搬',13),('甜薯仔仔',9))):
            y=332+i*70
            p.rect(35,y,323,61,WHITE,10,'#C0D6EF')
            p.tile(45,y+11,36,36,tint=('#C9EFD5','#C8EBFC','#E4D7FA')[i%3]); p.txt(63,y+29,name[0],14,INK,'m',True)
            p.txt(90,y+19,name+('需要帮忙' if mode=='inbox' else ''),14,INK,'l',True)
            p.txt(90,y+42,'不消耗补给券' if mode=='inbox' else f'主线 {lv}/60 关',11,MID)
            p.key(260,y+14,86,30,'帮忙 +30' if mode=='inbox' else '拜访','green' if mode=='inbox' else 'blue',pic=COIN if mode=='inbox' else None,n=12)
        if mode=='inbox':
            p.txt(196,697,'向伙伴求助 · 领取补给券  ›',13,INK,'m',True)
            p.txt(196,735,'常客 0/5 · 今日已获 0/300 金币',11,MID,'m')
    return p


def action(kind):
    if kind=='tool':
        p=overlay('play','小铲子',228,380)
        p.tile(135,282,123,89,TROWEL,'#CDEBFF')
        for i in range(2):
            x=77+150*i
            p.rect(x-8,391,107,79,'#DDEBFA',8)
            for j in range(9):
                if i and j==2: continue
                p.rect(x+(j%3)*31,399+(j//3)*22,25,18,('#F5BD5F','#9BC27F','#E98467')[j%3],4)
        p.glyph('right',196,430,INK)
        p.txt(196,496,'清除一格外露货物',16,INK,'m',True)
        p.key(99,537,195,41,'使用','green',n=18)
    elif kind=='speed':
        p=overlay('play','加速时间',237,380)
        p.row(299,'2 倍、3 倍共用时间','仅搬运时消耗',img='@challenge',h=72)
        p.txt(331,333,'3:00',23,INK,'r',True)
        p.rect(35,388,323,97,'#DCEBFA',10)
        p.glyph('play',56,417,INK); p.txt(72,416,'+2 分钟',19,INK,'l',True)
        p.txt(73,451,'完整观看视频后到账',12,MID)
        p.key(75,516,243,43,'视频暂不可用','off',n=16)
    else:
        p=overlay('play','重新开始？',325,202,'yellow')
        p.txt(196,410,'本局进度将重置',17,INK,'m',True)
        p.key(39,451,144,39,'取消','light',n=16)
        p.key(209,451,144,39,'重新开始','red',n=16)
    return p


def gm():
    p=overlay('home','GM',169,560,'slate')
    for i,s in enumerate(('隔离存档','自动消除','显示关卡信息','预览周末三单')):
        y=225+i*58
        p.row(y,s,h=48)
        p.rect(291,y+11,51,25,'#40D07A' if i==0 else '#D0DCEA',10,SLATE)
        p.ell(318 if i==0 else 294,y+13,20,20,WHITE)
    p.txt(36,479,'指定关卡',15,INK,'l',True)
    for i in range(24): p.key(38+(i%6)*54,499+(i//6)*45,46,33,str(i+1),'blue' if i==0 else 'light',n=13,depth=3)
    p.txt(196,704,'六列 · 向下滚动',12,MID,'m')
    return p


def rules():
    p=overlay('play','规则说明',203,449)
    p.txt(38,261,'前排货箱怎样进入暂存槽？',15,INK,'l',True)
    p.rect(36,284,321,117,'#DDEBFA',10)
    for i in range(15):
        x=46+(i%5)*30; y=292+(i//5)*35
        p.rect(x,y,24,26,GOLD if i==1 else '#A5BBDB',5,EDGE if i==1 else '#90A5C6')
        if i in (6,11): p.glyph('lock',x+12,y+13,INK)
    p.glyph('right',213,337,MID); p.dark_field(232,316,114,44,7)
    for i in range(5): p.rect(238+i*21,325,17,25,GOLD if i==0 else '#647C9D',4)
    for i,(s,d) in enumerate((('选前排','先搬开挡路的货箱'),('进入暂存槽','每箱占用一个空槽'),('自动搬运','工蚁取走同色货物'))):
        y=417+i*55
        p.key(41,y,27,28,str(i+1),'blue',n=12,depth=3)
        p.txt(80,y+9,s,14,INK,'l',True); p.txt(80,y+31,d,12,MID)
    p.key(39,596,42,30,tone='light',icon='left'); p.key(312,596,42,30,tone='light',icon='right')
    p.txt(196,614,'1 / 5',13,MID,'m')
    return p


def sheet(slug,no,name,items,short=False):
    w,h=(360,480) if short else (W,H)
    width=2*22+3*w+2*14
    im=Image.new('RGB',coords((width,h+104)),EDGE)
    d=ImageDraw.Draw(im)
    d.text(coords((22,22)),f'ANT / C01    {no}  {name}',fill=WHITE,font=font(20,True),anchor='lm')
    d.text(coords((width-22,22)),'静态样稿 · 待确认',fill=CYAN,font=font(12,True),anchor='rm')
    for i,(title,p) in enumerate(items):
        x=22+i*(w+14)
        assert p.im.size==coords((w,h)), (title,p.im.size)
        d.text(coords((x,54)),title,fill='#C6DFF8',font=font(13,True),anchor='lm')
        im.paste(p.im.convert('RGB'),coords((x,70)))
    d.text(coords((22,h+87)),'Ant 自有素材与玩法布局  /  Pixel Flow 视觉参考  /  非运行实屏',fill='#A3BEDC',font=font(11,False),anchor='lm')
    im.resize((round(width*1.5),round((h+104)*1.5)),R).save(OUT/f'{no}-{slug}.jpg',quality=92,subsampling=0,optimize=True)


def main():
    sheet('core','01','蓝色大厅 · 石墨棋盘',[('首页 · 原木车与工蚁',home()),('局内 · 暗底与独立视频格',play()),('主题摊位 · 实物展架',stall())])
    sheet('results','02','结算与异常',[('首通 · 芒果收货',result('first')),('满槽 · 免费重试',result('full')),('广告待保存 · 不再看一次',result('pending'))])
    sheet('handbook','03','配送手册',[('每日 · 签到托架',handbook(0)),('成就 · 单层列表',handbook(1)),('收藏 · 印记不是金币',handbook(2))])
    sheet('events','04','限时活动',[('预告 · 全部禁用',event('locked')),('开放 · 三单可出发',event()),('完成 · 送达与重玩分开',event('done'))])
    sheet('market','05','补给与蚁后',[('商城 · 蓝架黄价签',shop()),('钻石不足 · 充值不可用',shop('topup')),('蚁后 · 在岗与未解锁',queen())])
    sheet('community','06','账号与社区',[('设置 · 账号与返回',settings()),('日榜 · 空态',community('rank')),('消息 · 互助入口',community('inbox'))])
    sheet('actions','07','操作弹板',[('道具 · 使用前说明',action('tool')),('倍速 · 视频不可用',action('speed')),('重开 · 二次确认',action('confirm'))])
    sheet('system','08','系统',[('加载 · 装载进度',home(True)),('引导 · 高亮前排',play('guide')),('GM · 隔离与六列',gm())])
    sheet('social','09','伙伴与互助',[('拜访 · 原摊位',stall(True)),('互助金币 · 到账分镜',stall(True,True)),('手领补给券',community('ticket'))])
    sheet('reward-states','10','奖励状态',[('重玩 · 无新收货',result('replay')),('可选广告 · 独立入口',result('ad')),('赠钻 · 到账分镜',shop('flight'))])
    sheet('compact','11','短屏 · 360×480',[('短屏引导',play('guide',True)),('紧凑活动 · 无横幅',event(short=True)),('短屏失败 · 免费重试',result('full',True))],True)
    sheet('details','12','规则与提示',[('规则说明 · 前排至暂存',rules()),('遮挡 Toast 与独立急送签',play('toast')),('伙伴列表 · 消息提醒',community('friends'))])


if __name__=='__main__':
    main()
