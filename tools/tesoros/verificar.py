"""Contrasta cada pieza con su artículo de referencia (Wikipedia en español, volcado local de 2023)."""
import re,sys,glob,json
sys.path.insert(0,'/home/user/wiki'); from q import art
R=[]
for f in sorted(glob.glob('[1-5]-*.txt')):
    for l in open(f):
        if l.strip() and l[0]!='#': R.append([x.strip() for x in l.rstrip('\n').split(' | ')])
T=sorted({r[10].split('||')[0] for r in R if r[10]!='-'}); A={}
for i in range(0,len(T),400): A.update(art(T[i:i+400]))
def red(t,n=0):
    x=A.get(t); m=re.match(r'REDIREC\w+ (.+)',x or '')
    if m and n<3:
        u=m[1].split('\n')[0].strip()
        if u not in A: A.update(art([u]))
        return red(u,n+1)
    return t,x
bad=0; out={}
for r in R:
    if r[10]=='-': print('SIN',r[0]); continue
    t,*rx=r[10].split('||'); u,x=red(t); rx='|'.join(rx)
    m=re.search(rx,x or '',re.S if 0 else 0)
    if not x: print('NO ARTÍCULO',r[0],'|',t); bad+=1
    elif not m: print('NO DATO',r[0],'|',t,'|',rx); bad+=1
    out[r[0]]=u if x else None
print(len(R),'piezas',bad,'por revisar'); json.dump(out,open('/home/user/wiki/arts.json','w'),ensure_ascii=False)
