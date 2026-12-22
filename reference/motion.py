"""Reference for MOTION: loading screen, living grain, soft ripples, expression.
Where this and look.py disagree about ripples, this file wins (softer).
Run: pip install numpy pillow opencv-python-headless
     python reference/motion.py [seconds ...]   -> frames in shots/reference/
Timeline: logo gathers 0-1.8s, prompts until 7.95s (key press), sink, pool opens 9.65s,
Cm9 soft at 11.8s, same chord hard at 14.3s, released at 17.0s.
Key parts: Live (grain that drifts and is reborn), ripples(), metal() (gold to bronze), expr()."""
import os, sys
import cv2
from look import *
from look import HERE
W,H=1280,720; FPS=30; T=7.0; CX,CY=640,318
D7=[50,66,69,72]; mean,far,L0,C0=colour(D7,.8)
rng=np.random.default_rng(11)
# --- logo mask: D, raised 7, ipple
F=font
S=230; fD,f7=F(S),F(int(S*.40)); base=CY+80
wD=fD.getlength('D'); w7=f7.getlength('7'); wi=fD.getlength('ipple'); tot=wD+w7+wi-8; x0=CX-tot/2
def mask(items):
    m=Image.new('L',(W,H)); d=ImageDraw.Draw(m)
    for x,y,s,f in items: d.text((x,y),s,font=f,fill=255,anchor='ls')
    return np.nonzero(np.asarray(m)>110)
capD=fD.getbbox('D',anchor='ls')[1]; cap7=f7.getbbox('7',anchor='ls')[1]
mA=mask([(x0,base,'D',fD),(x0+wD-6,base+capD-cap7-20,'7',f7)]); mB=mask([(x0+wD+w7-8,base,'ipple',fD)])
dens=1.05
def pick(m):
    n=int(len(m[0])*dens); i=rng.integers(0,len(m[0]),n); return m[1][i]+rng.random(n),m[0][i]+rng.random(n)
ax,ay=pick(mA); bx,by=pick(mB); X0=np.r_[ax,bx]; Y0=np.r_[ay,by]; n=len(X0); isA=np.arange(n)<len(ax)
e=rng.exponential(1,n)*S*.011; X0=X0+rng.normal(0,1,n)*e; Y0=Y0+rng.normal(0,1,n)*e
p=np.clip((X0-x0)/(wD+w7),0,1)
lc=lch(np.where(isA,rng.normal(.80,.06,n),rng.normal(.86,.06,n)).clip(0,.96),np.where(isA,.15,.018),np.where(isA,mean+far*p,mean))
al=rng.gamma(1.0,1,n)*.75; ph=rng.random(n)*6.28; dl=rng.random(n)
sa=rng.random(n)*6.28; sr=rng.gamma(2,60,n)
# --- resting pool
N=520000; th=rng.random(N)*2*np.pi; u=1.28*np.sqrt(rng.random(N)); rid=rng.random(N); R=225
tt=np.clip((u-.12)/.85+rng.normal(0,.1,N),0,1); tt=tt*tt*(3-2*tt)
pc=lch(np.clip(L0+.05-.05*tt+rng.normal(0,.05,N),.2,.95),np.full(N,C0*.8),mean+far*tt)
ct,st=np.cos(th),np.sin(th); pa=rng.uniform(.4,1.6,N); jx,jy=rng.normal(0,1,(2,N))
fe=np.clip((u-.62)/.62,0,1); edge=(1-fe*fe*(3-2*fe))**1.5; jg=.8+5*fe**2
ss=lambda a,b,x:(lambda q:q*q*(3-2*q))(np.clip((x-a)/(b-a),0,1))
def tone2(add):
    pk=add.max(-1,keepdims=True)+1e-6; im=(add/pk*(1-np.exp(-pk*1.5))).astype(np.float32)
    s=cv2.resize(im,(W//4,H//4),interpolation=cv2.INTER_AREA); s=cv2.resize(cv2.GaussianBlur(s,(0,0),7),(W,H))
    return np.clip(np.array([.027,.027,.031],np.float32)+im*.97+s*.22,0,1)
D=4.9; T=14.0+D; pm=Image.new('RGB',(W,H),(0,0,0)); piano(ImageDraw.Draw(pm),W,H,75,[],(0,0,0)); pm=np.asarray(pm)/255.
CH=[48,63,67,70,74]; pn=Image.new('RGB',(W,H),(0,0,0)); piano(ImageDraw.Draw(pn),W,H,75,CH,c8(.76,.15,348)); pn=np.asarray(pn)/255.
def flow(x,y,t):  # slow swirling current
    a,b=x/70,y/70
    return np.sin(b*1.7+t*1.3)+.7*np.sin(b*3.1-a*1.9-t*2.1)+.4*np.sin(a*5+t*3), np.sin(a*1.9-t*1.5)+.7*np.sin(a*3.3+b*1.6+t*1.9)+.4*np.sin(b*5.3-t*2.7)
class Live:
    """Letters as living sand: every grain drifts, fades, and is reborn elsewhere in the glyph."""
    def __init__(s,m,size,dens,seed):
        r=np.random.default_rng(seed); s.m=m; s.n=int(len(m[0])*dens); s.size=size; n=s.n; s.K=16
        s.i=r.integers(0,len(m[0]),(s.K,n)); s.life=r.uniform(.55,1.7,n); s.ph=r.random(n)
        s.e=r.exponential(1,n)*size*.016+(r.random(n)<.10)*r.exponential(size*.07,n)   # always some strays
        s.an=r.random((s.K,n))*6.28; s.al=r.gamma(1,1,n); s.dl=r.random(n); s.sr=r.gamma(2,60,n); s.nz=r.normal(0,1,n); s.dir=r.random(n)*6.28
    def at(s,t):
        c=t/s.life+s.ph; k=np.floor(c).astype(int)%s.K; f=c%1; j=np.arange(s.n); q=s.i[k,j]; a=s.an[k,j]
        x=s.m[1][q]+a/6.28; y=s.m[0][q]+.5; fx,fy=flow(x,y,t); g=s.size/230
        dr=(f-.35)*9*g; x=x+np.cos(a+f*2)*s.e+fx*(2.2*g+dr*.5); y=y+np.sin(a+f*2)*s.e+fy*(2.2*g+dr*.5)
        return x,y,np.sin(np.pi*f)**.7*s.al
def ripples(x,y,t,src,lam,amp):
    ox=oy=h=0
    for (sx,sy,t0) in src:
        if t<t0: continue
        d=np.hypot(x-sx,y-sy)+1; a=t-t0; w=np.sin((d-a*120)/lam)*np.exp(-((d-a*120)/(70+a*60))**2)*np.exp(-a*.55); h=h+w; ox=ox+(x-sx)/d*w*amp; oy=oy+(y-sy)/d*w*amp
    return ox,oy,h
mk=(np.r_[mA[0],mB[0]],np.r_[mA[1],mB[1]]); logo=Live(mk,230,1.7,3)
fT=F(118); mt=mask([(44,142,'Cm9',fT)]); txt=Live(mt,118,2.6,4); tx0,tx1=mt[1].min(),mt[1].max()
def metal(p,dl):  # gold D7 melting into bronze along the word
    p=np.clip(p,0,1); return lch(np.clip(np.interp(p,[0,.3,.65,1],[.84,.77,.65,.53])+dl,.15,.97),np.interp(p,[0,.3,.65,1],[.14,.135,.12,.10]),np.interp(p,[0,.3,.65,1],[84,76,65,56]))
drops=[(430,300,.9),(860,360,1.5),(640,250,2.1),(300,380,2.6),(960,280,3.0)]
xL,xR=mk[1].min(),mk[1].max(); th0=th.copy(); wob=rng.random((3,N))*6.28; nl=rng.normal(0,.055,N)
m2,f2,L2,C2=colour(CH,.7); pal2=lch(np.clip(L2+.07*(1-tt)+nl,.2,.95),np.full(N,C2),m2+f2*tt); pal1=metal(np.clip(u-.05,0,1),nl)
TC,T2,TR=6.9,9.4,12.1
def expr(t):  # how hard it is being played: eases in on each strike, dies away like a piano note
    e=0
    for t0,v in ((TC,.25),(T2,1.0)):
        a=t-t0
        if a>0: g=1-np.exp(-a*5)*(1+a*5); e=e*(1-g)+v*np.exp(-.22*a)*g
    return e
KEY=D+3.05
drops=drops+[(400,280,4.0),(900,350,4.9),(620,390,5.9),(320,300,6.7),(1000,300,7.3),(640,330,KEY)]
class Prompt(Live):
    def __init__(s,text,a,b,seed):
        s.f=F(40); s.x=CX-s.f.getlength(text)/2; m=mask([(s.x,618,text,s.f)]); s.a,s.b=a,b; super().__init__(m,62,6.5,seed); s.lo,s.hi=m[1].min(),m[1].max(); s.e*=.55
    def draw(s,t):
        if t<s.a or t>s.b+1.5: return 0
        X,Y,a0=s.at(t); g=ss(0,1,(t-s.a-s.dl*.45)/.75); k=(1-g)**2; p=(X-s.lo)/(s.hi-s.lo)
        q=np.clip((t-s.b-(1-p)*.45-s.dl*.2)/.75,0,1); h=np.sin(p*11-t*3.2)
        X=X+k*np.cos(s.dir)*s.sr*.45+q**1.4*95*s.life; Y=Y+k*np.sin(s.dir)*s.sr*.3+h*2.2-q**1.4*34*s.al
        return grain(W,H,X,Y,.40*a0*g*(1-q)**1.3*(1+.3*h),metal(p*.8+s.nz*.05,.02+.05*h+s.nz*.05))
PR=[Prompt("Go on, play something",1.9,4.4,21),Prompt("The pond is a little too quiet",4.9,KEY,22)]
def frame(tt_):
    add=np.zeros((H,W,3)); t=tt_-D
    for z_ in PR: add=add+z_.draw(tt_)
    if t<5.8:
        X,Y,a0=logo.at(tt_+3); g=ss(0,1,(tt_-.1-logo.dl*.6)/1.3); k=(1-g)**2
        ox,oy,h=ripples(X,Y,tt_,drops,27,3.6); X=X+ox;Y=Y+oy; p=(X-xL)/(xR-xL)
        X=X+k*np.cos(logo.dir+1.5*k)*logo.sr; Y=Y+k*np.sin(logo.dir+1.5*k)*logo.sr
        dx,dy=X-CX,Y-CY; d=np.hypot(dx,dy)
        q=np.clip((t-3.35-d/1500-logo.dl*.25)/1.95,0,1); s=1/(1+9*q**2.6); a=.6*q**1.5+.10*np.sin(d/40-t*2.5)*ss(0,.4,q); ca,sn=np.cos(a),np.sin(a)
        X=CX+(dx*ca-dy*sn)*s; Y=CY+(dx*sn+dy*ca)*s
        sh=.09*np.sin(p*7-tt_*2.6)+.07*np.clip(h,-1,1)+logo.nz*.06
        add+=grain(W,H,X,Y,.78*a0*g**1.5*(1+.35*np.clip(h,-1,1))*s**2.3*(1-ss(.8,1,q)),metal(p+logo.nz*.05,sh))
    if t>4.75:
        q=t-4.75; front=1.45*(1-np.exp(-q*1.15)); rev=1-ss(front-.22,front,u)
        c5=(1-np.exp(-max(t-TC,0)*4.2)*(1+max(t-TC,0)*4.2)); re=max(t-TR,0); c5*=np.exp(-re*1.9)*(1+re*1.9)
        TH=th0+.05*np.sin(t*.9+wob[0])+.03*np.sin(u*9-t*1.3); U=u*(1+.022*np.sin(t*1.7+wob[1])+.012*np.sin(t*3.1+wob[2]))
        sp=((1+np.cos(5*(TH+np.pi/2+.05*np.sin(t*.8))))/2)**1.2; ex=expr(t); A=(.24+.44*ex)*c5
        sc=1+A*np.clip(U,0,1.3)**1.6*(sp-.44); val=1-np.clip((U-.35)/.65,0,1)*(1-sp)*.93*c5
        x,y=U*sc*np.cos(TH),U*sc*np.sin(TH); kk=4.4+1.0*c5
        warp=.38*np.sin(3*TH+t*.9+U*3)+(.22+.2*ex)*np.sin(4*x-t*1.0)+(.22+.2*ex)*np.sin(4.5*y+t*.8)
        w=np.cos(2*np.pi*kk*U**.92-q*2.1+warp)*(1-.3*np.clip(U,0,1))
        if t>TC:
            for dx_,dy_,t0,v in ((.3,-.22,TC,.25),(-.34,.1,TC+.05,.25),(.05,.4,TC+.1,.25),(.3,-.22,T2,1),(-.34,.1,T2+.03,1),(.05,.4,T2+.06,1)):
                a=t-t0
                if a>0: d=np.hypot(x-dx_,y-dy_); w=w+(.14+.34*v)*np.cos(2*np.pi*4.2*d-a*5)*np.exp(-d*1.9)*np.exp(-a*.9)*(1-np.exp(-a*4))
        w*=(.45+.55*val); c=1/(1+np.exp(-(1.75+.55*ex)*w)); keep=rid<(.07+.93*c**1.5)*np.sqrt(edge)*rev*(.35+.65*np.minimum(sc,1.25)**2/1.56)
        dim=.62+.7*np.exp(-q*1.3)+(.10+.55*ex)*c5; cf=ss(0,.35,(t-TC)*1.0-u) if t>TC else np.zeros(N)
        cb=ss(0,.5,(t-TR)*.8-u*.6) if t>TR else np.zeros(N); mx=(cf*(1-cb))[:,None]; col=pal1*(1-mx)+pal2*mx
        a_=.30*dim*(.45+.75*c)*np.sqrt(edge)*pa*rev*val**1.3; RR=R*(1+(.03+.14*ex)*c5); jj=jg+2.2*(1-val)
        add+=grain(W,H,(CX+x*RR+jx*jj)[keep],(CY+y*RR+jy*jj)[keep],a_[keep],col[keep])
    if t>TC:
        X,Y,a0=txt.at(t); g=ss(0,1,(t-TC-txt.dl*.12)/.28); k=(1-g)**2; p=(X-tx0)/(tx1-tx0)
        ox,oy,h=ripples(X,Y,t,[(70,120,TC+.1),(230,90,TC+1.3),(90,80,T2),(200,130,T2+.5)],22,1.0+2.4*expr(t))
        q=np.clip((t-TR-.1-(1-p)*.75-txt.dl*.2)/1.0,0,1) if t>TR else 0
        X=X+ox+k*np.cos(txt.dir)*txt.sr*.5+q**1.4*150*txt.life; Y=Y+oy+k*np.sin(txt.dir)*txt.sr*.5-q**1.4*55*txt.al+q*14*np.sin(X/40)
        add+=grain(W,H,X,Y,.62*a0*g*(1-q)**1.3*(1+.35*np.clip(h,-1,1)),lch(np.clip(.80+txt.nz*.07+.08*np.sin(p*6-t*3),0,.96),np.full(txt.n,.10),m2+f2*p))
    im=tone2(add); on=ss(TC-.02,TC+.06,t)*(1-ss(TR,TR+.5,t))*(1-.75*ss(T2-.22,T2-.17,t)*(1-ss(T2-.02,T2+.05,t))); pp=pm*(1-on)+pn*on; im=np.maximum(im,pp*ss(5.6,6.7,t)*(pp>.04)); return (im*255).astype(np.uint8)
if __name__=='__main__':
    os.makedirs(os.path.join(HERE,'..','shots','reference'),exist_ok=True)
    for t in [float(a) for a in sys.argv[1:]] or [1.2,3.4,4.75,8.6,9.5,10,11.5,13.4,15]:
        Image.fromarray(frame(t)).save(os.path.join(HERE,'..','shots','reference',f'motion-{t:05.2f}s.png'))
