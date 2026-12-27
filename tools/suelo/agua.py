"""Separa el agua del resto de obstáculos en la última capa del modelo ya exportado, sin volver a cargar el original."""
import numpy as np, json, sys
src, dst = sys.argv[1:3]; b=bytearray(open(src,'rb').read()); n=int.from_bytes(b[:4],'little'); h=json.loads(b[4:4+n]); o0=4+n; assert len(h['g'])==6
A=[[4,10,12,14,30,47,53,92,95,29],[7,55],[54,60,97,122],[13,127,117,128],[1,2,6,26,49,101]]; R=[i for i in range(1,151) if not any(i in g for g in A)]; W=[22,27,61,105,110,114,129]; assert [len(g) for g in A]+[len(R)]==h['g'],h['g']
old=sum(A,[])+R; new=sum(A,[])+[i for i in R if i not in W]+W; ix=[old.index(i) for i in new]
name,op,sh,s,o,so,bo=[l for l in h['l'] if l[0]=='logits/semantic'][0]; assert sh[3]==len(old); N=int(np.prod(sh)); C=sh[3]
q=np.frombuffer(b,np.int8,N,o0+o).reshape(sh)[...,ix].copy(); sc=np.frombuffer(b,'<f4',C,o0+so)[ix].copy(); bi=np.frombuffer(b,'<f4',C,o0+bo)[ix].copy(); b[o0+o:o0+o+N]=q.tobytes(); b[o0+so:o0+so+C*4]=sc.tobytes(); b[o0+bo:o0+bo+C*4]=bi.tobytes()
h['g']=h['g'][:5]+[h['g'][5]-len(W),len(W)]; j=json.dumps(h,separators=(',',':')).encode(); j+=b' '*((-(len(j)+4))%4); open(dst,'wb').write(len(j).to_bytes(4,'little')+j+bytes(b[o0:])); print(h['g'])
