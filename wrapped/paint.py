import sys,json,zlib,os,numpy as np
from PIL import Image,ImageFilter
d=sys.argv[1]; D=json.load(open(d+'/data.json')); here=os.path.dirname(os.path.abspath(__file__))
def lch(L,C,h):
    for c in np.arange(C,0,-.005):
        a,b=c*np.cos(np.radians(h)),c*np.sin(np.radians(h)); l,m,s=(L+.3963377774*a+.2158037573*b)**3,(L-.1055613458*a-.0638541728*b)**3,(L-.0894841775*a-1.291485548*b)**3
        r=np.array([4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s])
        if r.min()>=-.002 and r.max()<=1.002: break
    r=r.clip(0,1); return (np.where(r<=.0031308,12.92*r,1.055*r**(1/2.4)-.055)*255)
def hues():
    f=d+'/ava/chat.jpg'; out=[]
    if os.path.exists(f):
        x=np.asarray(Image.open(f).convert('RGB').resize((64,64)),float)/255; x=np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4).reshape(-1,3)
        lms=np.cbrt(x@np.array([[.4122214708,.5363325363,.0514459929],[.2119034982,.6806995451,.1073969566],[.0883024619,.2817188376,.6299787005]]).T)
        a=lms@np.array([1.9779984951,-2.428592205,.4505937099]); b=lms@np.array([.0259040371,.7827717662,-.8086757660]); C=np.hypot(a,b); h=np.degrees(np.arctan2(b,a))%360
        w=np.histogram(h,72,(0,360),weights=np.where(C>.045,C,0))[0]; w=sum(np.roll(w,k) for k in (-2,-1,0,1,2)); tot=w.sum()
        while len(out)<3 and tot>6 and w.max()>.1*tot:
            i=int(w.argmax()); c=i*5+2.5; out.append(c); w=np.where(abs((np.arange(72)*5+2.5-c+180)%360-180)<45,0,w)
    seed=zlib.crc32(str(D['chat']).encode()); src=len(out); base=out[0] if out else seed%360
    for k in (150,75,225,0):
        c=(base+k)%360
        if len(out)<3 and all(abs((c-o+180)%360-180)>=45 for o in out): out.append(c)
    return out,src
H,src=hues(); far=lambda h:abs((h-27+180)%360-180); red=max(H,key=far); deep=sorted([h for h in H if h!=red],key=lambda h:40<h<150)[0]; deep=deep if not 40<deep<120 else (deep+230)%360
if far(red)<60: red=295
light=lambda h:lch(.9 if 85<h<150 else .84,.2,h); cols={0:(light(H[0]),.62),1:(light(H[1]),.6),2:(light(H[2]),.6),3:(lch(.43,.19,red),.5),4:(lch(.33,.045,H[0]),.12),5:(light(H[0]),.62),6:(lch(.44,.18,deep),.5),7:(lch(.94,.03,H[0]),.74),8:(lch(.86,.03,H[2]),.7)}
style=D.get('style','classic'); night=D.get('night'); mood=D.get('light') or ''
if style=='cube': cols.update({k:(lch(.955,.012,H[i]),.8) for k,i in ((0,0),(1,1),(2,2),(3,1),(5,0),(6,2),(7,0),(8,2))})   # a white cube is white in every hall; the colour is in the works
if style=='flat': cols.update({k:(lch(.87,.085,H[i]),.66) for k,i in ((0,0),(1,1),(2,2),(5,0))})          # wallpaper tones
yy,xx=np.mgrid[0:1920,0:1080]; wp=Image.open(here+'/assets/wallpaper.jpg').convert('L'); paper=np.ones((1920,1080)); paper[:1522]=1+.75*(np.clip(np.asarray(wp).astype(float)/np.asarray(wp.filter(ImageFilter.GaussianBlur(60))).astype(float),.78,1.08)-1)   # the wallpaper of a flat is a photographed damask; only its pattern is kept, the colour is the chat's
cone=np.clip((230+.5*yy-abs(xx-540))/300,0,1); cone=cone*cone*(3-2*cone)*(1-.18*(yy/1920)**2); lamp=(.24+.46*cone)[...,None]*np.array([.82,.88,1.06])   # at night one lamp is on: a cone of light from the ceiling with a soft edge
a=np.asarray(Image.open(here+'/assets/wall.jpg').convert('RGB').resize((1080,1920),Image.LANCZOS)).astype(float); L=a.mean(2); e=1522
wall=np.asarray(Image.fromarray(L.astype('uint8')).filter(ImageFilter.GaussianBlur(3))).astype(float); k0=np.clip((wall/np.percentile(wall[:e],99)-.35)/.65,0,1); tex=(L-wall)*.6
safe=(.2+.62*np.exp(-(((xx-540)/640)**2+((yy-260)/980)**2)))[...,None]*np.array([1.22,.36,.33])   # a darkroom: one red safelight
cool=(1+.1*np.exp(-yy/420))[...,None]*np.array([.92,.985,1.06])   # office hours: the cold light of fluorescent tubes somewhere above the frame
sx=xx-.5*(yy-170); sun=(yy>170)&(yy<830)&(sx>190)&(sx<590)&(abs(sx-390)>9)&(abs(yy-500)>9); sun=np.asarray(Image.fromarray((sun*255).astype('uint8')).filter(ImageFilter.GaussianBlur(5))).astype(float)/255   # the weekend: sun through a window lies on the wall
floor=np.asarray(Image.open(here+'/assets/concrete.jpg').convert('RGB').resize((1080,1920-e),Image.LANCZOS)).astype(float)   # a white cube stands on polished concrete, photographed with the shadow gap under its wall
ry=(yy-1750)/100; band=abs(ry)<1; rug=np.zeros((1920,1080,3)); rug[1650:1850]=np.tile(np.asarray(Image.open(here+'/assets/runner.jpg').convert('RGB')).astype(float),(1,2,1))[:,:1080]   # a photographed runner down every hall, flattened the way the floor is; its tile is 575 wide, half the step between halls, so the pattern never breaks
for n,(rgb,lo) in cols.items():
    if n not in (0,4,*D['halls']): continue   # only the halls this museum has, and the two every museum borrows from
    o=rgb[None,None]*(lo+(1.04-lo)*k0)[...,None]+tex[...,None]; out=a*(.45 if n==4 else 1)
    dk=.45 if n==4 else 1
    if style=='flat' and n!=4 and n!=7: o=o*paper[...,None]
    if style=='cube': out[e:]=floor*dk
    if style=='flat': out=np.where(band[...,None],rug*((L/L[e:].mean())**.5)[...,None]*dk,out); out[1850:1857]*=np.linspace(.7,1,7)[:,None,None]
    out[:e]=o[:e]
    if style=='flat': out[e:1624]=L[e:1624,:,None]/255*np.array([122,78,52])*dk   # the white skirting board of the photo becomes dark wood
    if night and n!=4: out=out*lamp
    if style=='lab': out=(out.mean(2,keepdims=True)*.8+out*.2)*safe*(2.2 if n==4 else 1)   # under a safelight every wall is the same red, only darker or lighter
    if mood=='office' and n!=4: out=out*cool
    if mood=='weekend' and n!=4:
        out=out*np.array([1.06,.985,.86])
        if n not in (3,6): out[:e]=out[:e]*(1+.15*sun[:e,:,None])
    Image.fromarray(out.clip(0,255).astype('uint8')).save(f'{d}/room_{n}.jpg',quality=93)
if style=='cube':   # the frames of a white cube: the same carved moulding, lacquered in the chat's own colour
    f=np.asarray(Image.open(here+'/assets/frame.png').convert('RGBA')).astype(float); g=f[...,:3].mean(2)/255; lo,hi=np.percentile(g[f[...,3]>128],[2,99.5]); g=np.clip((g-lo)/(hi-lo),0,1)**.85
    ramp=np.array([lch(.2+.74*v,.05+.18*np.sin(np.pi*min(1,v*1.15))**.8,H[0]) for v in np.linspace(0,1,64)]); f[...,:3]=ramp[(g*63).astype(int)]; Image.fromarray(f.astype('uint8')).save(d+'/frame.png')
hx=lambda c:'#%02x%02x%02x'%tuple(int(v) for v in c); cube=style=='cube'; D['ink']={'letter':'#17151d' if cube else hx(light(H[0])),'side':hx(light(H[0])) if cube else hx(lch(.5,.15,H[0])),'num':'#17151d' if cube else '#f6f2ff','wall':'#f3eee2' if night or style=='lab' else '#15121f'}; json.dump(D,open(d+'/data.json','w'),ensure_ascii=False); print('hues',[round(h) for h in H],'from photo:',src)
