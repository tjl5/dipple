"""Python script that rendered the reference stills. Source of truth for the LOOK
(falloffs, valley fade, grain noise). Not part of the site.
Run: pip install numpy pillow && python reference/look.py  -> writes look-*.png here"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
HERE=os.path.dirname(os.path.abspath(__file__))
rng=np.random.default_rng(4)
def lab(L,C,h): h=np.radians(h);return np.array([L,C*np.cos(h),C*np.sin(h)])
def rgb(o):
    L,a,b=o[...,0],o[...,1],o[...,2]
    l=(L+.3963377774*a+.2158037573*b)**3;m=(L-.1055613458*a-.0638541728*b)**3;s=(L-.0894841775*a-1.291485548*b)**3
    r=np.stack([4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s],-1)
    r=np.clip(r,0,1);return np.where(r<=.0031308,12.92*r,1.055*r**(1/2.4)-.055)
def font(s,w='Regular'):
    d=os.path.join(HERE,'fonts');q=os.path.join(d,'Satoshi-Medium.otf')
    return ImageFont.truetype(q if os.path.exists(q) else os.path.join(d,'texgyreheros-regular.otf'),s)
def blob(W,H,cx,cy,R,n,A,p,new,old,k,drops,rot,N,ga):
    th=rng.random(N)*2*np.pi; u=np.sqrt(rng.random(N)); 
    rim=rng.random(N)<.05; u[rim]=1-np.abs(rng.normal(0,.012,rim.sum()))
    shed=rng.random(N)<.045; u[shed]=1+rng.exponential(.10,shed.sum())
    sp=(((1+np.cos(n*(th-rot)))/2)**p if n else np.zeros(N)); mean=.42 if n else 0
    r=u*(1+A*np.clip(u,0,1.3)**1.6*(sp-mean)); x=r*np.cos(th);y=r*np.sin(th)
    w=np.cos(2*np.pi*k*u**.92-.6)*(.95-.35*u)
    for dx,dy,s in drops:
        d=np.hypot(x-dx,y-dy); w=w+s*np.cos(2*np.pi*k*1.15*d)*np.exp(-d*2.6)
    c=1/(1+np.exp(-3.1*w)); keep=(rng.random(N)<.05+.95*c**1.5)|rim|shed
    t=np.clip((u-.30)/.62+rng.normal(0,.13,N),0,1)[:,None]; t=t*t*(3-2*t)
    col=lab(*new)*(1-t)+lab(*old)*t; col[:,0]+=rng.normal(0,.05,N)+.10*(c-.5)
    disp=1+.012*w; x=cx+x*R*disp+rng.normal(0,.7,N); y=cy+y*R*disp+rng.normal(0,.7,N)
    a=ga*(.45+.75*c)*np.where(shed,np.exp(-(u-1)*4)*1.3,1)*rng.uniform(.4,1.6,N)
    kp=keep&(x>1)&(x<W-2)&(y>1)&(y<H-2); x,y,a=x[kp],y[kp],a[kp]; C=rgb(col[kp])
    out=np.zeros((H*W,3)); xi=x.astype(int);yi=y.astype(int);fx=x-xi;fy=y-yi
    for dx,wx in((0,1-fx),(1,fx)):
        for dy,wy in((0,1-fy),(1,fy)):
            i=(yi+dy)*W+xi+dx
            for ch in range(3): out[:,ch]+=np.bincount(i,C[:,ch]*a*wx*wy,H*W)
    return out.reshape(H,W,3)
def tone(add):
    pk=add.max(-1,keepdims=True)+1e-6; a=1-np.exp(-pk*1.5); im=add/pk*a
    g=Image.fromarray((np.clip(im,0,1)*255).astype('uint8')); s=g.size
    g=np.asarray(g.resize((s[0]//4,s[1]//4)).filter(ImageFilter.GaussianBlur(9)).resize(s,Image.BICUBIC))/255.
    return Image.fromarray((np.clip(np.array([.027,.027,.031])+im*.97+g*.20,0,1)*255).astype('uint8'))
white=lambda m:(m%12) in(0,2,4,5,7,9,11)
def piano(D,W,H,h,on,col):
    ww=W/52;k=0;line=(38,38,42);hi=tuple(int(v*.62) for v in col);fill=tuple(int(v*.13) for v in col);B=[]
    top=H-h; on_=[]
    for m in range(21,109):
        if white(m):
            q=[k*ww,top,(k+1)*ww,H+2]; k+=1
            D.rectangle(q,outline=line); 
            if m in on: on_.append(q)
        else: B.append((m,[k*ww-ww*.3,top,k*ww+ww*.3,top+h*.6]))
    for q in on_: D.rectangle(q,fill=fill,outline=hi)
    for m,q in B: D.rectangle(q,fill=fill if m in on else (7,7,8),outline=hi if m in on else line)
c8=lambda *o:tuple(int(v*255) for v in rgb(lab(*o)))
def colour(notes,vel):
    """notes -> hue(u) gradient. Each pitch class sits at a hue on the circle of fifths."""
    h=np.array([30*((7*n)%12) for n in notes],float); v=np.exp(1j*np.radians(h)).mean()
    mean=np.degrees(np.angle(v)); d=(h-mean+180)%360-180; far=d[np.argmax(np.abs(d))]
    L=np.clip(.70+(np.mean(notes)-60)*.006,.58,.84); C=.10+.08*vel
    return mean%360,far,L,C
def grain(W,H,x,y,a,C):
    k=(x>1)&(x<W-2)&(y>1)&(y<H-2);x,y,a,C=x[k],y[k],a[k],C[k];o=np.zeros((H*W,3));xi=x.astype(int);yi=y.astype(int);fx=x-xi;fy=y-yi
    for dx,wx in((0,1-fx),(1,fx)):
        for dy,wy in((0,1-fy),(1,fy)):
            for c in range(3):o[:,c]+=np.bincount((yi+dy)*W+xi+dx,C[:,c]*a*wx*wy,H*W)
    return o.reshape(H,W,3)
def lch(L,C,h): h=np.radians(h);return rgb(np.stack([L,C*np.cos(h),C*np.sin(h)],-1))
def pool(W,H,cx,cy,R,notes,vel,k,drops,N,ga,rot=-np.pi/2):
    n=len({m%12 for m in notes}); n=0 if n<3 else n
    th=rng.random(N)*2*np.pi;u=1.28*np.sqrt(rng.random(N))
    sp=((1+np.cos(n*(th-rot)))/2)**1.2 if n else np.ones(N)
    A=(.25+.5*vel) if n else 0
    sc=1+A*np.clip(u,0,1.3)**1.6*(sp-.44) if n else np.ones(N)
    x=u*sc*np.cos(th);y=u*sc*np.sin(th)
    w=np.cos(2*np.pi*k*u**.92-.6)*(.95-.3*np.clip(u,0,1))
    for dx,dy,s in drops:
        d=np.hypot(x-dx,y-dy);w=w+s*np.cos(2*np.pi*k*1.15*d)*np.exp(-d*2.6)
    out=np.clip((u-.35)/.65,0,1)
    val=1-out*(1-sp)*.93                       # low-amplitude zones between spikes fade
    w=w*(.45+.55*val)*np.clip(1.25-.55*u,.3,1)
    c=1/(1+np.exp(-3*w)); f=np.clip((u-.62)/.62,0,1); edge=(1-f*f*(3-2*f))**1.5   # wide feather
    dens=np.minimum(sc,1.25)**2/1.56           # cancel bunching where rings squeeze together
    keep=rng.random(N)<(.05+.95*c**1.4)*np.sqrt(edge)*(.35+.65*dens)
    mean,far,L,C=colour(notes,vel)
    t=np.clip((u-.12)/.85+rng.normal(0,.10,N),0,1);t=t*t*(3-2*t)
    col=lch(np.clip(L+.07*(1-t)+rng.normal(0,.05,N)+.1*(c-.5),.2,.95),np.full(N,C),mean+far*t+rng.normal(0,5,N))
    sg=.7+7*f**2+3*(1-val); x=cx+x*R+rng.normal(0,1,N)*sg;y=cy+y*R+rng.normal(0,1,N)*sg
    a=ga*(.45+.75*c)*np.sqrt(edge)*val**1.3*rng.uniform(.4,1.6,N)
    return grain(W,H,x[keep],y[keep],a[keep],col[keep])
def words(W,H,x0,y0,s,size,notes,vel,fade,anchor='la',N=90000,ga=.5):
    f=font(size);m=Image.new('L',(W,H));ImageDraw.Draw(m).text((x0,y0),s,font=f,fill=255,anchor=anchor)
    yy,xx=np.nonzero(np.asarray(m)>110);lo,hi=xx.min(),xx.max();i=rng.integers(0,len(xx),N)
    x=xx[i]+rng.random(N);y=yy[i]+rng.random(N);p=(x-lo)/(hi-lo+1)
    q=np.clip(fade*1.9-(1-p)*.95+rng.normal(0,.10,N),0,1)         # dissolves from the right
    far_=q**1.7; spr=rng.exponential(1,N)*size*.018;x2=x+rng.normal(0,1,N)*spr+far_*(size*1.3*rng.gamma(1.6,.6,N))+rng.normal(0,.5,N)
    y2=y+rng.normal(0,1,N)*spr-far_*size*.45*rng.gamma(1.3,.6,N)+far_*size*.16*np.sin(x/size*5+y/size*4)+rng.normal(0,.5,N)
    mean,farh,L,C=colour(notes,vel)
    col=lch(np.clip(rng.normal(.82,.08,N),0,.97),np.full(N,.10),mean+farh*p)
    a=ga*(1-q)**1.2*rng.gamma(.9,1.1,N)+.05*ga*(q>0)*(1-q)
    return grain(W,H,x2,y2,a,col)
if __name__=='__main__':
    W,H=1920,1080
    notes=[48,63,67,70,74]
    add=pool(W,H,960,490,345,notes,.7,8.5,[(.30,-.22,.55),(-.34,.10,.5),(.05,.40,.45)],3600000,.21)
    add+=words(W,H,64,56,"Cm9",150,notes,.7,.27,N=30000,ga=.75)
    im=tone(add);mean,far,L,C=colour(notes,.7);piano(ImageDraw.Draw(im),W,H,112,notes,c8(L,C,mean));im.save(os.path.join(HERE,'look-full.png'))
    S=[("A",[69],.25,4,[]),("C",[60,64,67],.45,6,[(.2,.1,.4)]),("E7",[52,64,68,71,74],1,9,[(.3,-.2,.8),(-.3,.2,.8),(.1,.35,.6)]),("Bm11",[47,62,66,69,73,76],.6,8,[(-.35,-.1,.6),(.3,.25,.5)])]
    add=np.zeros((H,W,3))
    for i,(s,ns,v,k,dr) in enumerate(S):
        cx=480+960*(i%2);cy=232+540*(i//2);print(s,[round(float(z),2) for z in colour(ns,v)])
        add+=pool(W,H,cx,cy,165,ns,v,k,dr,1000000,.27,-np.pi/2 if i!=2 else -np.pi/4)
        add+=words(W,H,cx,cy+243,s,54,ns,v,.06,'mm',2600*len(s),.8)
    tone(add).save(os.path.join(HERE,'look-chords.png'))
