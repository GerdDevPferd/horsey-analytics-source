"""Künstliche Trainingsfelder für die Figurenerkennung im Buchleser (src/lib/figurNetz.ts).

Zeichnet einzelne Brettfelder mit freien Figurensätzen und Schachschriften auf leere, graue, schraffierte oder gerasterte Felder,
mit Rahmenlinien, Kreuzen, Pfeilen, Strichlinien, Ziffern, Durchschein, Unschärfe und Rauschen wie in gescannten Büchern.

Aufruf: python3 felder.py <figuren.json> <schriften-ordner> <anzahl> <ziel.npz>
  figuren.json: {"satz|wK": Base64 aus 96×96×(Grauwert, Deckkraft)}; Figuren-SVGs etwa aus lichess-org/lila, public/piece
  schriften-ordner: enthält usr/share der entpackten Debian-Pakete texlive-games (skaknew), fonts-symbola, fonts-freefont-ttf, fonts-dejavu-core
Braucht numpy, opencv-python-headless, pillow.
"""
import json,base64,sys,os,numpy as np,cv2
from multiprocessing import Pool
from PIL import Image,ImageDraw,ImageFont
cv2.setNumThreads(1)
KL='.PNBRQKpnbrqk'
def laden():
    P=json.load(open(sys.argv[1])); S={}
    for k,v in P.items():
        s,f=k.split('|'); a=np.frombuffer(base64.b64decode(v),np.uint8).reshape(96,96,2).astype(np.float32)/255
        S.setdefault(s,{})[f[1] if f[0]=='w' else f[1].lower()]=(a[...,0],a[...,1])
    D=sys.argv[2].rstrip('/')+'/usr/share/'
    def aus(path,zeichen):
        o={}
        F=ImageFont.truetype(path,150)
        for k,c in zeichen.items():
            im=Image.new('L',(300,300),0); ImageDraw.Draw(im).text((60,40),c,font=F,fill=255); a=np.array(im)
            o[k]=a
        ys,xs=np.where(np.max(list(o.values()),0)>40); y1=ys.max(); r=int((ys.max()-ys.min())*1.12)
        out={}
        for k,a in o.items():
            x=np.where(a.max(0)>40)[0]; cx=(x.min()+x.max())//2; x0=max(0,cx-r//2); y0=max(0,y1+int(r*.05)-r)
            t=cv2.resize(a[y0:y0+r,x0:x0+r],(96,96),interpolation=cv2.INTER_AREA)
            m=np.zeros((98,98),np.uint8); f=(t<90).astype(np.uint8); f=np.pad(f,1,constant_values=1); mm=np.zeros((100,100),np.uint8); cv2.floodFill(f,mm,(0,0),2)
            innen=(f[1:-1,1:-1]!=2).astype(np.float32); al=np.maximum(innen,t/255.); out[k]=(1-(t/255.)/np.maximum(al,1e-3),al.astype(np.float32))
        return out
    U=dict(zip('KQRBNPkqrbnp',[chr(0x2654+i) for i in range(12)]))
    for n,p in (('sym','fonts/truetype/ancient-scripts/Symbola_hint.ttf'),('fser','fonts/truetype/freefont/FreeSerif.ttf'),('fmono','fonts/truetype/freefont/FreeMono.ttf'),('dv','fonts/truetype/dejavu/DejaVuSans.ttf')): S[n]=aus(D+p,U)
    L={k:k for k in 'KQRBNPkqrbnp'}
    for n in ('AlphaDia','SkakNew-Diagram'): S[n]=aus(D+f'texlive/texmf-dist/fonts/type1/public/skaknew/{n}.pfb',L)
    return S
S=None
BUCH=['alpha','merida','leipzig','companion','chess7','cburnett','AlphaDia','SkakNew-Diagram','sym','fser','chessnut','maestro','pirouetti']
G=128
YY,XX=np.mgrid[0:G,0:G].astype(np.float32)
def grund(r,dunkel_art,par):
    if dunkel_art==0: return np.full((G,G),par['h'],np.float32)
    ang=par['ang']; u=XX*np.cos(ang)+YY*np.sin(ang)
    if dunkel_art==1: return np.where(((u/par['ab']+par['ph'])%1)<par['fuell'],par['ti'],1.).astype(np.float32)
    v=-XX*np.sin(ang)+YY*np.cos(ang)
    return np.where(np.hypot((u/par['ab'])%1-.5,(v/par['ab'])%1-.5)<par['fuell']*.75,par['ti'],1.).astype(np.float32)
def pfeil(im,r,f):
    """dicker Pfeil, von dem oft nur ein Stück im Feld liegt"""
    an=r.integers(8)*np.pi/4 if r.random()<.7 else r.uniform(0,6.28); c,si=np.cos(an),np.sin(an); w=r.uniform(5,15); l=r.uniform(20,170); z=w*r.uniform(1.6,2.8); o=r.normal(0,4)
    e=r.uniform(-60,75) if r.random()<.8 else 200; P=[(e-l,-w),(e-z*1.4,-w),(e-z*1.4,-z),(e,0),(e-z*1.4,z),(e-z*1.4,w),(e-l,w)]
    cv2.fillPoly(im,[np.array([(64+c*a-si*(b+o),64+si*a+c*(b+o)) for a,b in P],np.int32)],f)
def spitze(im,r,f):
    """dünne Linie (durchgezogen oder gestrichelt) mit Pfeilspitze, die irgendwo im Feld endet; auch mehrere Spitzen hintereinander"""
    an=r.integers(8)*np.pi/4 if r.random()<.8 else r.uniform(0,6.28); c,si=np.cos(an),np.sin(an); w=int(r.integers(1,7)); l=r.uniform(16,46); z=l*r.uniform(.3,.55); o=r.normal(0,9); e=r.uniform(-25,64)
    pt=lambda a,b:(int(64+c*a-si*(b+o)),int(64+si*a+c*(b+o)))
    if r.random()<.9:
        st=r.uniform(8,24) if r.random()<.35 else 400; t=-120.
        while t<e-l: cv2.line(im,pt(t,0),pt(min(t+st*.65,e-l),0),f,w); t+=st
        if r.random()<.3: cv2.line(im,pt(e,0),pt(150,0),f,w)
    cv2.fillPoly(im,[np.array([pt(e,0),pt(e-l,z),pt(e-l*r.uniform(.7,1),0),pt(e-l,-z)],np.int32)],f)
def eins(r):
    names=list(S); s=S[BUCH[r.integers(len(BUCH))] if r.random()<.6 else names[r.integers(len(names))]]
    k=0 if r.random()<.24 else r.integers(1,13)
    art=[0,1,2][r.choice(3,p=[.4,.45,.15])]
    par=dict(h=r.uniform(.45,.88),ang=r.choice([np.pi/4,-np.pi/4,r.uniform(0,3.14)],p=[.65,.2,.15]),ab=128*r.uniform(.03,.17),ph=r.random(),fuell=r.uniform(.15,.55),ti=r.uniform(0,.4))
    alt=r.random()<.12  # alter Druck: dicht und dunkel schraffiert
    if alt: art=1; par.update(ab=128*r.uniform(.03,.07),fuell=r.uniform(.5,.95),ti=r.uniform(0,.15))
    dk=grund(r,art,par); licht=1. if r.random()<.75 else r.uniform(.85,1)
    dunkel=r.random()<.5
    zelle=106.7; m=(G-zelle)/2
    cx=np.floor((XX-m)/zelle).astype(int); cy=np.floor((YY-m)/zelle).astype(int)
    dm=((cx+cy)%2==0)==dunkel
    im=np.where(dm,dk,licht).astype(np.float32)
    if r.random()<.2:  # Gitter-/Rahmenlinien
        w=r.uniform(1,4)
        for a in (m,m+zelle):
            if r.random()<.6: im[np.abs(XX-a)<w]=0
            if r.random()<.6: im[np.abs(YY-a)<w]=0
    elif r.random()<.35:
        w=r.uniform(1,5); seite=r.integers(4); a=(m,m+zelle)[seite%2]; im[(np.abs(XX-a) if seite<2 else np.abs(YY-a))<w]=0
        aus=((XX<m-w) if seite==0 else (XX>m+zelle+w) if seite==1 else (YY<m-w) if seite==2 else (YY>m+zelle+w)); im[aus]=1
    def setzen(im,k,dx,dy,sc):
        L,A=s[KL[k]]; M=np.array([[sc*zelle/96,0,G/2-sc*zelle/2+dx],[0,sc*zelle/96,G/2-sc*zelle/2+dy]],np.float32)
        a=cv2.warpAffine(A,M,(G,G),flags=cv2.INTER_LINEAR); l=cv2.warpAffine(L*A,M,(G,G),flags=cv2.INTER_LINEAR)
        if halo>0:
            kk=int(halo)*2+1; h=cv2.dilate(a,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(kk,kk))); im=im*(1-h)+h
        return im*(1-a)+l
    halo=r.uniform(1,9) if r.random()<(.25 if alt else .5) else 0
    sc=r.uniform(.72,1.08); 
    # manchmal ragt eine Nachbarfigur herein
    if r.random()<.25:
        d=[(1,0),(-1,0),(0,1),(0,-1)][r.integers(4)]; im=setzen(im,r.integers(1,13),d[0]*zelle,d[1]*zelle,sc)
    if r.random()<(.09 if k==0 else .02): pfeil(im,r,0. if r.random()<.5 else r.uniform(.1,.5))
    if k: im=setzen(im,k,r.normal(0,3),r.normal(0,3.5),sc)
    if r.random()<.06:  # Striche, Punkte, Pfeile
        a=r.integers(0,G,4); cv2.line(im,(int(a[0]),int(a[1])),(int(a[2]),int(a[3])),float(r.random()<.8)*0.,int(r.integers(1,6)))
    if r.random()<.05: cv2.circle(im,(int(r.integers(30,98)),int(r.integers(30,98))),int(r.integers(4,14)),0.,-1 if r.random()<.5 else 2)
    if r.random()<(.45 if k==0 else .04):  # Zeichen im Feld: Kreuz, Strichlinie, Pfeil, Ziffer, Punkt, Kreis
        a=r.integers(7); w=int(r.integers(3,11)); f=0. if r.random()<.75 else r.uniform(.2,.6); q=lambda s=9:int(64+r.normal(0,s))
        if a==0:
            e=r.uniform(18,44); u,v=q(4),q(4); e=int(e); cv2.line(im,(u-e,v-e),(u+e,v+e),f,w); cv2.line(im,(u-e,v+e),(u+e,v-e),f,w)
        elif a<=2:
            an=r.choice([0,np.pi/2,np.pi/4,-np.pi/4,r.uniform(0,6.28)],p=[.3,.3,.1,.1,.2]); c,si=np.cos(an),np.sin(an); st=r.uniform(12,50); an0=r.uniform(-90,-60); l=st*r.uniform(.4,.9) if r.random()<.75 else 200; o=r.normal(0,8); t=an0
            en=90 if r.random()<.7 else r.uniform(-20,30)
            while t<en:
                e=min(t+l,en); cv2.line(im,(int(64+c*t-si*o),int(64+si*t+c*o)),(int(64+c*e-si*o),int(64+si*e+c*o)),f,w); t+=max(st,8)
            if en<90:
                z=w*r.uniform(1.8,3); cv2.fillPoly(im,[np.array([[64+c*(en+z)-si*o,64+si*(en+z)+c*o],[64+c*en-si*(o+z),64+si*en+c*(o+z)],[64+c*en-si*(o-z),64+si*en+c*(o-z)]],np.int32)],f)
        elif a<=4:
            t='0123456789abcdefghxABCDEFGH+?!*'[r.integers(31)]; F=int(r.integers(4)); mk=np.zeros((G,G),np.uint8); cv2.putText(mk,t,(q(5)-24,q(5)+24),F,float(r.uniform(1.2,3)),255,w); im=np.where(mk>127,f,im).astype(np.float32)
        elif a==5: cv2.circle(im,(q(),q()),int(r.integers(5,30)),f,-1)
        else: cv2.circle(im,(q(4),q(4)),int(r.integers(15,48)),f,max(2,w//2))
    if r.random()<.12:  # Durchschein der Rückseite, Flecken
        t=cv2.GaussianBlur(r.random((G,G)).astype(np.float32),(0,0),r.uniform(1.5,8)); t=(t-t.min())/(t.max()-t.min()); im=im*(1-r.uniform(.05,.3)*(t>.5 if r.random()<.5 else t))
    if r.random()<(.16 if k==0 else .05):
        for _ in range(1 if r.random()<.75 else 2): spitze(im,r,0. if r.random()<.8 else r.uniform(.1,.5))
    if r.random()<(.2 if k==0 else .1):  # Papier mit Punktraster oder grauem Ton
        ab=r.uniform(3,9); ph=r.uniform(0,6.28,2); t=(np.cos(XX*6.28/ab+ph[0])*np.cos(YY*6.28/ab+ph[1])+1)/2; t=t*r.uniform(.3,1)+r.random((G,G)).astype(np.float32)*r.uniform(0,.6)
        im=im*(1-r.uniform(.08,.5)*np.clip(t,0,1).astype(np.float32))
    # Scan: dicker/dünner, Versatz, Größe, Unschärfe, Schwarzweiß, Rauschen
    if r.random()<.25: im=cv2.erode(im,np.ones((3,3)),iterations=int(r.integers(1,3)))
    elif r.random()<.15: im=cv2.dilate(im,np.ones((3,3)))
    z=r.uniform(.94,1.06); w=r.normal(0,1.); M=cv2.getRotationMatrix2D((G/2,G/2),w,z); M[:,2]+=r.normal(0,3.5,2)
    im=cv2.warpAffine(im,M,(G,G),borderMode=cv2.BORDER_REPLICATE)
    n=int(r.choice([128,r.integers(20,40),r.integers(35,90)],p=[.2,.4,.4]))
    if n<128: im=cv2.resize(im,(n,n),interpolation=cv2.INTER_AREA)
    if r.random()<.25: im=(im>r.uniform(.35,.65)).astype(np.float32)
    if r.random()<.5: im=cv2.GaussianBlur(im,(0,0),n/128*r.uniform(.5,4))
    im=cv2.resize(im,(32,32),interpolation=cv2.INTER_AREA if n>=32 else cv2.INTER_LINEAR)
    lo=r.uniform(0,.12); hi=r.uniform(.94,1); im=(im-lo)/(hi-lo) if r.random()<.7 else im
    if r.random()<.3: im=im+r.normal(0,r.uniform(.01,.08),im.shape)
    if r.random()<.2: im=np.clip(im,0,1)**r.uniform(.6,1.6)
    return (np.clip(im,0,1)*255).astype(np.uint8),k
def lauf(a):
    global S
    seed,n=a
    if S is None: S=laden()
    r=np.random.default_rng(seed); e=[eins(r) for _ in range(n)]
    return np.stack([x[0] for x in e]),np.array([x[1] for x in e],np.uint8)
if __name__=='__main__':
    N=int(sys.argv[3]); 
    with Pool(4) as p: e=p.map(lauf,[(i+12000,2500) for i in range(N//2500)],chunksize=1)
    X=np.concatenate([x[0] for x in e]); Y=np.concatenate([x[1] for x in e]); np.savez(sys.argv[4],X=X,Y=Y)
