# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow"]
# ///
"""Prototype: repaint swordsman frames into the mage (hat, robe, staff).

Usage: uv run tools/art/repaint_mage.py OUT_DIR
Writes mage-<frame>.png, mage-<frame>.txt (how far the foot anchor moved) and a preview sheet.
All coordinates in F are pixels in the source swordsman frame.
"""
import math,colorsys,os,sys
from PIL import Image,ImageDraw
S=os.path.join(os.path.dirname(os.path.abspath(__file__)),"../../public/assets/swordsman/")
OUT_DIR=sys.argv[1]
ROBE=[(20,17,44),(33,31,74),(49,52,116),(74,86,166),(112,132,212)]
SCARF=[(16,58,70),(24,102,112),(52,164,164),(140,226,214)]
HAIR=[(84,88,112),(132,140,168),(186,194,214),(232,238,248)]
GOLD=[(120,74,24),(206,146,52),(255,220,128)]
WOOD=[(52,30,26),(98,60,40),(150,100,62)]
OUT=(24,10,34); P=26
F={
 "idle0":dict(eye=(40, 23),head=(38,18),face=(31,18,43,30),hair=(28,8,47,27),hands=[(55,31,5)],sword=[[(-1,-6),(10,-4),(33,8),(30,25),(-1,8)],[(41,18),(56,18),(55,27),(47,29),(41,27)],[(60,33),(68,33),(68,42),(60,41)]],
   staff=((49,1),(58,79)),skirt=[(25,45),(42,45),(49,58),(57,75),(48,79),(36,77),(23,80),(9,76),(5,67),(15,56)]),
 "run0":dict(eye=(60, 13),head=(58,9),face=(52,9,64,20),hair=(49,0,68,17),hands=[(26,36,4.5),(70,28,6)],sword=[[(-1,66),(-1,58),(18,36),(24,32),(33,40),(24,48),(8,66)]],
   staff=((3,61),(37,24)),skirt=[(41,38),(57,37),(66,48),(71,60),(60,63),(48,59),(34,63),(19,63),(17,56),(30,47)]),
 # Seated side-saddle on the levitating staff: upper body from the run frame, legs replaced by a tucked robe
 "ride":dict(src="run0",eye=(60,13),head=(58,9),face=(52,9,64,20),hair=(49,0,68,17),hands=[(70,28,6)],
   sword=[[(-1,66),(-1,58),(18,36),(24,26),(33,40),(24,48),(8,66)],[(-1,42),(80,42),(80,74),(-1,74)]],
   staff=((92,46),(6,54)),staff_first=True,skirt=[(41,36),(57,36),(66,42),(69,49),(60,56),(44,58),(26,60),(6,68),(-6,66),(8,56),(28,46)],
   foot=[(58,54),(66,53),(71,60),(66,63),(58,60)]),
 "atk1":dict(eye=(38, 12),head=(37,9),face=(30,9,43,20),hair=(27,0,45,17),hands=[(43,23,4.5),(43,32,3.5)],sword=[[(43,13),(84,13),(84,28),(46,30),(44,28)]],
   staff=((79,20),(20,27)),skirt=[(22,35),(40,35),(49,46),(56,63),(44,66),(30,63),(16,67),(3,62),(3,52),(14,42)]),
 "upper":dict(eye=(28, 25),head=(25,23),face=(19,23,32,33),hair=(16,15,34,31),hands=[(46,34,5)],sword=[[(40,26),(58,-1),(65,-1),(65,10),(54,30),(56,37),(50,36),(48,29)]],
   staff=((59,3),(33,55)),skirt=[(18,50),(33,50),(46,55),(49,64),(43,73),(30,72),(16,77),(4,71),(2,62),(9,54)]),
}
def lum(p):return (p[0]*3+p[1]*6+p[2])/10
def pick(pal,t):return pal[max(0,min(len(pal)-1,int(t*len(pal))))]
def poly(size,pts):
    m=Image.new("1",size);ImageDraw.Draw(m).polygon([(x+P,y+P) for x,y in pts],fill=1,outline=1);return m.load()
def inside(b,x,y):return b[0]<=x<=b[2] and b[1]<=y<=b[3]
def build(name):
    f=F[name];src=Image.open(S+f.get("src",name)+".png").convert("RGBA");w,h=src.width+2*P,src.height+2*P
    im=Image.new("RGBA",(w,h));px=im.load();s=src.load()
    sw=[poly((w,h),q) for q in f["sword"]]
    for y in range(src.height):
        for x in range(src.width):
            p=s[x,y]
            if p[3]<128:continue
            X,Y=x+P,y+P;hh,sa,v=colorsys.rgb_to_hsv(*[c/255 for c in p[:3]]);hh*=360
            hand=any((x-a)**2+(y-b)**2<=r*r for a,b,r in f["hands"]);skin=8<=hh<=45 and sa>.25 and v>.45
            if any(m[X,Y] for m in sw) and not (hand and skin):continue
            L=lum(p)
            if skin and (hand or inside(f["face"],x,y)):c=p[:3]
            elif inside(f["face"],x,y) and y<f["face"][3]-1 and x>f["face"][0]+2 and (L<75 or (sa>.5 and hh>340 and y>f["eye"][1]+1)):c=(206,140,104)
            elif inside(f["hair"],x,y) and not(sa>.55 and v>.35):c=pick(HAIR,L/95)
            elif sa>.5 and (hh<12 or hh>345) and v>.3:c=pick(SCARF,(L-25)/75)
            elif skin:c=pick(ROBE,.35+(L-110)/190)     # bare arms -> sleeves
            else:c=pick(ROBE,.12+L/170)
            px[X,Y]=c+(255,)
    ex,ey=f["eye"]
    for dx,dy,c in ((0,0,(28,26,62)),(0,1,(28,26,62)),(-1,0,(240,240,250)),(-1,1,(120,150,220)),(-2,-2,(120,122,146)),(-1,-2,(120,122,146)),(0,-2,(120,122,146))):px[ex+P+dx,ey+P+dy]=c+(255,)
    if f.get("foot"):
        fm=poly((w,h),f["foot"])
        for y in range(h):
            for x in range(w):
                if fm[x,y]:px[x,y]=pick(ROBE,.12+.3*((x+y)%5==0))+(255,)
    # skirt with folds and gold hem
    m=poly((w,h),f["skirt"])
    ys=[y for y in range(h) if any(m[x,y] for x in range(w))];y0,y1=min(ys),max(ys)
    for y in ys:
        xs=[x for x in range(w) if m[x,y]];a,b=min(xs),max(xs)
        for x in xs:
            u=(x-a)/max(1,b-a);d=(y-y0)/(y1-y0)
            t=.42+.26*math.sin(u*math.pi*(5.2)+.7+d*.6)*(.35+d)+(.16*(u-.5)) -.10*(1-d)
            if y+3<h and not m[x,y+3]:c=pick(GOLD,.2+u*.7)
            else:c=pick(ROBE,t)
            px[x,y]=c+(255,)
        if y<y0+2:
            for x in xs:px[x,y]=pick(GOLD,.3+.6*(x-a)/max(1,b-a))+(255,)
    hx,hy=f["head"][0]+P,f["head"][1]+P
    # staff goes behind the hand but over the robe
    (ax,ay),(bx,by)=f["staff"];ax+=P;ay+=P;bx+=P;by+=P
    n=int(max(abs(bx-ax),abs(by-ay)));keep={}
    for a,b,r in f["hands"]:
        for y in range(int(b+P-r),int(b+P+r)+1):
            for x in range(int(a+P-r),int(a+P+r)+1):
                q=px[x,y]
                if q[3] and q[0]>150 and q[0]>q[2]+20:keep[x,y]=q
    steep=abs(by-ay)>abs(bx-ax)
    for i in range(n+1):
        x=round(ax+(bx-ax)*i/n);y=round(ay+(by-ay)*i/n)
        for k,c in ((-1,WOOD[2]),(0,WOOD[1]),(1,WOOD[0])):
            px[(x+k,y) if steep else (x,y+k)]=c+(255,)
    ox,oy=round(ax),round(ay)
    for y in range(-7,8):
        for x in range(-7,8):
            r=math.hypot(x,y)
            if r<=4.4:px[ox+x,oy+y]=((236,255,255) if math.hypot(x+1.4,y+1.4)<1.7 else (120,232,255) if r<2.9 else (44,150,226))+(255,)
            elif r<=6.3 and (x*(bx-ax)+y*(by-ay))/math.hypot(bx-ax,by-ay)>-1.5:px[ox+x,oy+y]=GOLD[1 if x+y<0 else 0]+(255,)
    for q,c in keep.items():px[q]=c
    # hat: same stamp for every frame, so proportions cannot drift
    cone=[(-9,-1),(9,0),(7,-7),(3,-13),(-3,-19),(-11,-23),(-18,-22),(-13,-18),(-9,-11)]
    cm=poly((w,h),[(hx-P+a,hy-P+b) for a,b in cone])
    for y in range(h):
        xs=[x for x in range(w) if cm[x,y]]
        for x in xs:
            u=(x-min(xs))/max(1,max(xs)-min(xs));c=pick(ROBE,.18+.62*u-(.12 if (x+y*2)%9==0 else 0))
            if hy-5<=y<=hy-3:c=pick(GOLD,.15+.8*u)
            px[x,y]=c+(255,)
    for x in range(-16,17):
        t=1-(x/16.5)**2;yc=round(-.5+ (x*x)/90 - x*.06)
        for k in range(-round(1.6*t)-1,round(1.4*t)+1):px[hx+x,hy+yc+k]=pick(ROBE,.75 if k<0 else .28)+(255,)
    # drop stray specks left over from the removed sword
    seen=set()
    for y in range(h):
        for x in range(w):
            if px[x,y][3] and (x,y) not in seen:
                st=[(x,y)];comp=[];seen.add((x,y))
                while st:
                    a,b=st.pop();comp.append((a,b))
                    for i in(-1,0,1):
                        for j in(-1,0,1):
                            q=(a+i,b+j)
                            if 0<=q[0]<w and 0<=q[1]<h and q not in seen and px[q][3]:seen.add(q);st.append(q)
                if len(comp)<60:
                    for q in comp:px[q]=(0,0,0,0)
    # 1px outline like the originals
    o=im.copy();op=o.load()
    for y in range(1,h-1):
        for x in range(1,w-1):
            if px[x,y][3]==0 and any(px[x+i,y+j][3] for i,j in((1,0),(-1,0),(0,1),(0,-1))):op[x,y]=OUT+(255,)
    return o,src
Z=Image.new("RGB",(5*600,560),(70,78,74))
for i,n in enumerate(F):
    o,src=build(n);bb=o.getbbox();c=o.crop(bb);c.save(f"{OUT_DIR}/mage-{n}.png")
    from pathlib import Path
    Path(f"{OUT_DIR}/mage-{n}.txt").write_text(f"{P-bb[0]} {P-bb[1]}")
    q=c.resize((c.width*5,c.height*5),0);Z.paste(q,(i*600+10,20),q);print(n,c.size)
Z.save(f"{OUT_DIR}/mage-sheet.png")
