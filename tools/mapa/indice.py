"""Índice de teselas existentes: un bit por tesela. d 500x450, c 125x113, r 32x29. deflate raw."""
import os,zlib
B='mapa'; W=[('d',500,450),('c',125,113),('r',32,29)]; n=sum(w*h for _,w,h in W); b=bytearray((n+7)//8); o=0; C={}
for l,w,h in W:
    for x in os.listdir(f'{B}/{l}'):
        for f in os.listdir(f'{B}/{l}/{x}'):
            if not f.endswith('.bin'): continue
            X,Y=int(x),int(f[:-4]); i=o+Y*w+X; b[i>>3]|=1<<(i&7); C[l]=C.get(l,0)+1
    o+=w*h
z=zlib.compressobj(9,zlib.DEFLATED,-15); d=z.compress(bytes(b))+z.flush(); open(f'{B}/indice.bin','wb').write(d); print(C,len(d))
