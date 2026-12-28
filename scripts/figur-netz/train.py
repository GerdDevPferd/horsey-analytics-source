"""Training des Figuren-Netzes. Aufruf: python3 train.py <künstlich.npz> <ziel.npz> <Durchgänge> [echt.npz] [start.npz]
npz mit X (n×32×32, uint8, 0 = Tinte) und Y (Index in „.PNBRQKpnbrqk“); echte Felder zählen doppelt und werden leicht verschoben.
Danach: python3 export.py <ziel.npz> ../../src/lib/figurNetz.json. Braucht jax, optax, numpy.
"""
import sys
import time

import jax
import jax.numpy as jnp
import numpy as np
import optax

CH=(12,24,40)
def init(key):
    ks=jax.random.split(key,4); c=1; p={}
    for i,o in enumerate(CH): p[f'w{i}']=jax.random.normal(ks[i],(3,3,c,o))*np.sqrt(2/(9*c)); p[f'b{i}']=jnp.zeros(o); c=o
    p['wd']=jax.random.normal(ks[3],(4*4*c,13))*.02; p['bd']=jnp.zeros(13); return p
def netz(p,x):
    x=x[...,None]
    for i in range(3):
        x=jax.lax.conv_general_dilated(x,p[f'w{i}'],(1,1),'SAME',dimension_numbers=('NHWC','HWIO','NHWC'))+p[f'b{i}']
        x=jax.nn.relu(x); x=jax.lax.reduce_window(x,-jnp.inf,jax.lax.max,(1,2,2,1),(1,2,2,1),'VALID')
    return x.reshape(x.shape[0],-1)
def kopf(p,h): return h@p['wd']+p['bd']
pred=jax.jit(lambda p,x: kopf(p,netz(p,x)))
def logits(p,X,bs=4096): return np.concatenate([np.asarray(pred(p,jnp.asarray(X[i:i+bs],jnp.float32)/255)) for i in range(0,len(X),bs)])
def train(X,Y,ep,lr=4e-3,p=None,w=None,seed=0,bs=256,log=None):
    p=p or init(jax.random.PRNGKey(seed)); n=len(X)//bs*ep; o=optax.adamw(optax.cosine_onecycle_schedule(n,lr,pct_start=.15),weight_decay=1e-3); s=o.init(p)
    @jax.jit
    def st(p,s,x,y,k):
        def L(p):
            h=netz(p,x.astype(jnp.float32)/255); h=h*jax.random.bernoulli(k,.8,h.shape)/.8
            return optax.softmax_cross_entropy(kopf(p,h),optax.smooth_labels(jax.nn.one_hot(y,13),.02)).mean()
        l,g=jax.value_and_grad(L)(p); u,s2=o.update(g,s,p); return optax.apply_updates(p,u),s2,l
    r=np.random.default_rng(seed); k=jax.random.PRNGKey(seed+1); t=time.time()
    for e in range(ep):
        pm=r.permutation(len(X)) if w is None else r.choice(len(X),len(X),p=w)
        for i in range(0,len(X)-bs+1,bs):
            k,q=jax.random.split(k); j=pm[i:i+bs]; p,s,l=st(p,s,X[j],Y[j],q)
        if log: print(e,round(float(l),3),log(p),round(time.time()-t),flush=True)
    return p
if __name__=='__main__':
    kuenstlich,ziel,ep=sys.argv[1:4]
    d=np.load(kuenstlich); X,Y=d['X'],d['Y'].astype(np.int32); Xt,Yt=X[-8000:],Y[-8000:]; X,Y=X[:-8000],Y[:-8000]
    if len(sys.argv)>4 and sys.argv[4]!='-':
        r=np.random.default_rng(3); e=np.load(sys.argv[4]); x=e['X'].reshape(-1,32,32); y=e['Y'].reshape(-1).astype(np.int32); leer=np.where(y==0)[0]
        j=np.concatenate([np.where(y>0)[0],r.permutation(leer)[:len(leer)//3]])
        X=np.concatenate([X]+[np.stack([np.roll(a,(r.integers(-1,2),r.integers(-1,2)),(0,1)) for a in x[j]]) for _ in range(2)]); Y=np.concatenate([Y,y[j],y[j]])
    p=dict(np.load(sys.argv[5])) if len(sys.argv)>5 else None
    p=train(X,Y,int(ep),lr=2e-3 if p else 4e-3,p=p,log=lambda p:(logits(p,Xt).argmax(1)==Yt).mean().round(4))
    np.savez(ziel,**p)
