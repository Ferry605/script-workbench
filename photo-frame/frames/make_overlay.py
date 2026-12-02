# -*- coding: utf-8 -*-
"""生成 5 张品牌叠加层 PNG（720x1109 RGBA 透明底）：白牌 + 用户 logo / 新英文。
输入 brand-source.jpg 是用户提供的 logo 原图（已随仓库保存）。
生成的 brand-N.png 由 build.py 贴到相框上；无需任何外部临时目录。"""
import os
from PIL import Image, ImageDraw, ImageFont

DEST=r'C:/Users/Lenovo/WorkBuddy/Claw/script-workbench/photo-frame/frames'
LOGO=r'C:/Users/Lenovo/Documents/xwechat_files/wxid_e12cpislq17222_f051/temp/RWTemp/2026-12/06627fcc2f07818926050478066031f1/50dc66b3b335854ecc311f64d30e4a26.jpg'
W,H=720,1109

def transparent(im, cut=18, gain=1.7):
    import numpy as np
    a=np.array(im.convert('RGB'))
    al=np.clip((255-a.min(2).astype(float)-cut)*gain,0,255).astype(np.uint8)
    return Image.fromarray(np.dstack([a,al]),'RGBA')

def make_lockup():
    src=Image.open(LOGO).convert('RGB'); w,h=src.size
    cam=transparent(src.crop((int(.262*w),int(.188*h),int(.705*w),int(.540*h))))
    txt=transparent(src.crop((int(.062*w),int(.530*h),int(.938*w),int(.790*h))))
    CH=86; cw=int(CH*cam.width/cam.height); cam=cam.resize((cw,CH),Image.LANCZOS)
    TH=68; tw=int(TH*txt.width/txt.height); txt=txt.resize((tw,TH),Image.LANCZOS)
    pad=6; total_w=pad+cw+12+tw+pad; total_h=126
    out=Image.new('RGBA',(total_w,total_h),(255,255,255,255))
    out.alpha_composite(cam,(pad,(total_h-CH)//2))
    out.alpha_composite(txt,(pad+cw+12,(total_h-TH)//2))
    return out

BANDS={
 1:(.212,.938,.920,1.000),
 2:(.262,.936,.752,1.000),
 3:(.192,.936,.832,1.000),
 4:(.212,.938,.925,1.000),
 5:(.306,.944,.722,1.000),
}
TITLES={
 2:(.118,.052,.882,.122,'shadow'),
 5:(.158,.060,.842,.146,'serif'),
}
FONT_BOLD=r'C:/Windows/Fonts/arialbd.ttf'
FONT_SERIF=r'C:/Windows/Fonts/georgiab.ttf'
if not os.path.exists(FONT_SERIF): FONT_SERIF=r'C:/Windows/Fonts/timesbd.ttf'

def px(v,k): return int(v*(W if k%2==0 else H))

def draw_card(lay,box,radius=5):
    d=ImageDraw.Draw(lay)
    d.rounded_rectangle(list(box),radius=radius,fill=(255,255,255,255),
                        outline=(228,218,218,255),width=1)

def add_logo(lay,lock,box,scale=.74):
    x0,y0,x1,y1=box; bw,bh=x1-x0,y1-y0
    s=min(bh*scale/lock.height, bw*.90/lock.width)
    lw,lh=max(1,int(lock.width*s)),max(1,int(lock.height*s))
    im=lock.resize((lw,lh),Image.LANCZOS)
    lay.alpha_composite(im,(x0+(bw-lw)//2,y0+(bh-lh)//2))

def add_text(lay,box,text,font_path,style):
    x0,y0,x1,y1=box; bw,bh=x1-x0,y1-y0
    d=ImageDraw.Draw(lay); best=None
    for sz in range(10,140):
        f=ImageFont.truetype(font_path,sz); bb=d.textbbox((0,0),text,font=f)
        tw,th=bb[2]-bb[0],bb[3]-bb[1]
        if tw<=bw*.90 and th<=bh*.66: best=(f,bb,tw,th)
        else: break
    f,bb,tw,th=best
    x=x0+(bw-tw)/2-bb[0]; y=y0+(bh-th)/2-bb[1]
    if style=='shadow':
        d.text((x+3,y+3),text,font=f,fill=(190,180,178,255))
        d.text((x,y),text,font=f,fill=(38,34,38,255),stroke_width=3,stroke_fill=(255,255,255,255))
    else:
        d.text((x,y),text,font=f,fill=(34,30,34,255))

lock=make_lockup()
for i in range(1,6):
    lay=Image.new('RGBA',(W,H),(0,0,0,0))
    band=tuple(px(v,k) for k,v in enumerate(BANDS[i]))
    draw_card(lay,band)
    add_logo(lay,lock,band)
    if i in TITLES:
        tb=TITLES[i]; box=tuple(px(v,k) for k,v in enumerate(tb[:4]))
        draw_card(lay,box,radius=5)
        fp=FONT_BOLD if tb[4]=='shadow' else FONT_SERIF
        add_text(lay,box,'VENOM × PHOTOGRAPHY',fp,tb[4])
    p=os.path.join(DEST,'brand-%d.png'%i); lay.save(p)
    print('brand-%d.png %dKB'%(i,os.path.getsize(p)//1024))
