"""Pesos del reconocedor de suelo → un binario de enteros de 8 bits por canal. Modelo original: DeepLabV3+ MobileNetV2 ADE20K (TensorFlow Models, Apache 2.0)."""
import numpy as np, json, sys
from red import folded
GR=[[4,10,12,14,30,47,53,92,95,29],[7,55],[54,60,97,122],[13,127,117,128],[1,2,6,26,49,101],None,[22,27,61,105,110,114,129]]; GR[5]=[i for i in range(1,151) if not any(g and i in g for g in GR)]; ORD=sum(GR,[])
F=folded('ade'); _o,_W,_B,_s=F['logits/semantic']; F['logits/semantic']=(_o,_W[...,ORD],_B[ORD],_s); print('MAC'); body=bytearray(); L=[]
# De las 151 clases solo interesan unas pocas: la última capa se reduce a esas, y las demás se agrupan por su máximo en el móvil
for n,(op,W,B,s) in F.items():
    ax=(0,1,3) if op=='D' else (0,1,2); m=np.abs(W).max(axis=ax); m=np.where(m<1e-9,1e-9,m); q=np.clip(np.round(W/(m.reshape(1,1,-1,1) if op=='D' else m)*127),-127,127).astype(np.int8)
    o=len(body); body+=q.tobytes(); 
    while len(body)%4: body.append(0)
    so=len(body); body+=(m/127).astype('<f4').tobytes(); bo=len(body); body+=B.astype('<f4').tobytes()
    L.append([n.replace('MobilenetV2/','').replace('expanded_conv','e'),op,list(W.shape),int(s),o,so,bo])
h=json.dumps(dict(g=[len(g) for g in GR],l=L),separators=(',',':')).encode(); h+=b' '*((-(len(h)+4))%4); open(sys.argv[1],'wb').write(len(h).to_bytes(4,'little')+h+bytes(body)); print(len(body)/1e6,'MB')
