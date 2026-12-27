import zlib,sys,numpy as np,cv2
def dec(p):
    b=np.frombuffer(zlib.decompress(open(p,'rb').read(),-15),np.uint8); end=np.nonzero(b<128)[0]; st=np.concatenate([[0],end[:-1]+1]); n=end-st+1; v=np.zeros(len(end),np.int64)
    for i in range(int(n.max())): m=n>i; v[m]|=(b[st[m]+i].astype(np.int64)&127)<<(7*i)
    return v
class R:
    def __init__(s,v): s.v=v; s.i=0
    def n(s): s.i+=1; return int(s.v[s.i-1])
    def a(s,k): s.i+=k; return s.v[s.i-k:s.i]
    def xy(s,k): a=s.a(k*2).reshape(-1,2); a=np.where(a&1,-(a+1)//2,a//2); return a.cumsum(0)
def main(p,out,S=1600,x0=0,y0=0,z=1.0):
    r=R(dec(p)); assert r.n()==1; im=np.full((S,S,3),(171,211,230),np.uint8); T=lambda c:np.column_stack(((c[:,0]/16384-x0)*S*z,S-(c[:,1]/16384-y0)*S*z)).astype(np.int32)
    col=dict(urban=(154,198,220),farm=(151,205,223),scrub=(131,187,201),wood=(124,154,111),grass=(136,192,179),park=(138,176,134),pitch=(132,186,157),water=(130,127,47),plaza=(194,228,243)); info={}
    def polys(c,h=False):
        n=r.n(); l=r.a(n); 
        if h: ne=int(((l&1)==0).sum()); H=r.a(ne); C=r.a(ne)
        pts=r.xy(int((l>>1).sum())); o=np.concatenate([[0],np.cumsum(l>>1)]); cur=[]
        for i in range(n):
            if not l[i]&1 and cur: cv2.fillPoly(im,cur,c); cur=[]
            cur.append(T(pts[o[i]:o[i+1]]))
        if cur: cv2.fillPoly(im,cur,c)
        return n
    for k,c in col.items(): info[k]=polys(c)
    n=r.n(); C=r.a(n); L=r.a(n); P=r.xy(int(L.sum())); o=np.concatenate([[0],np.cumsum(L)]); info['lin']=n
    for i in range(n): cv2.polylines(im,[T(P[o[i]:o[i+1]])],False,(94,179,238) if C[i]<4 else (90,106,124) if C[i]==15 else (223,244,253),max(1,int((14 if C[i]<4 else 6 if C[i]<10 else 2)/4400*S*z)))
    info['edif']=polys((100,160,200),True); n=r.n(); r.xy(n); info['arb']=n; n=r.n(); info['rot']=n
    if n: c=r.a(2*n); an=r.a(n); pr=r.a(n); ln=r.a(n); t=bytes(r.a(r.n()).astype(np.uint8)).decode().split('\n'); info['ej']=t[:6]
    n=r.n(); info['cel']=n; pts=np.zeros((0,2),int)
    if n: r.a(n); m=int(r.a(n).sum()); pts=r.xy(m); kd=r.a(m); info['seg']=np.bincount(kd).tolist()
    for q in T(pts): cv2.circle(im,tuple(int(v) for v in q),2,(0,0,220),-1)
    n=r.n(); info['calles']=n
    if n: r.a(n); r.a(n); m=int(r.a(n).sum()); pts=r.xy(m); r.a(m); info['pcalle']=m
    for q in T(pts): cv2.circle(im,tuple(int(v) for v in q),2,(200,0,160),-1)
    assert r.i==len(r.v); print(info); cv2.imwrite(out,im)
if __name__=='__main__': main(sys.argv[1],sys.argv[2],1400,*map(float,sys.argv[3:]))
