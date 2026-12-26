import numpy as np, sys
W,H,F=240,320,15; f=(H/2)/np.tan(np.radians(67/2)); h=1.25; p=np.radians(-50); rng=np.random.default_rng(3)
n=1024; tex=np.zeros((n,n))
for s,a in((4,.5),(8,.8),(16,1),(32,1),(64,.7)):
    g=rng.random((n//s+2,n//s+2)); y,x=np.mgrid[0:n,0:n]/s; i,j=y.astype(int),x.astype(int); v,u=y-i,x-j
    tex+=a*(g[i,j]*(1-u)*(1-v)+g[i,j+1]*u*(1-v)+g[i+1,j]*(1-u)*v+g[i+1,j+1]*u*v)
tex=(tex-tex.min())/(tex.max()-tex.min())*170+40
u,v=np.meshgrid((np.arange(W)+.5-W/2)/f,-(np.arange(H)+.5-H/2)/f); d=np.stack([u,v,-np.ones_like(u)],-1)
c,s=np.cos(p),np.sin(p); R=np.array([[1,0,0],[0,c,-s],[0,s,c]]); r=d@R.T; t=-h/r[...,1]; gx,gz=r[...,0]*t,r[...,2]*t
o=open(sys.argv[1],'wb'); o.write(f'YUV4MPEG2 W{W} H{H} F{F}:1 Ip A1:1 C420jpeg\n'.encode())
mode=sys.argv[2] if len(sys.argv)>2 else ''
for k in range(F*(18 if mode=='sin-luz' else 8)):
    a=k/(F*8)*2*np.pi; X=.35*np.sin(a); Z=-.25*(1-np.cos(a)); q=((gz+Z)*160+n/2)%n; w=((gx+X)*160+n/2)%n; im=tex[q.astype(int),w.astype(int)]+rng.normal(0,2,(H,W))
    dark=mode=='noche' or k>=F*13; im=im*.03+3 if mode=='sin-luz' and F*8<=k<F*13 else im*.05+rng.normal(18,9,(H,W)) if mode and dark else im
    o.write(b'FRAME\n'); o.write(np.clip(im,0,255).astype('u1').tobytes()); o.write(bytes([128])*(W*H//2))
