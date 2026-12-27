"""Coordenadas de cada zona: busca el lugar por nombre en Overture (lugares, edificios, plazas…) junto a su municipio. Las que llevan @lat,lon son yacimientos fuera del pueblo."""
import duckdb,glob,json,re,unicodedata,math,os,sys
D='/home/user/es-datos'; H=os.path.dirname(os.path.abspath(__file__)); c=duckdb.connect(); c.execute('set threads=4')
Z=lambda s: unicodedata.normalize('NFD',s.lower()).encode('ascii','ignore').decode()
W=set('de del la las el los els les l d y a en i o the of do da dos das'.split())
def N(s): return [w for w in re.sub(r'[^a-z0-9 ]',' ',Z(s)).split() if w not in W]
REG={'1':['CL'],'2':['AN'],'3':['MD','CM','EX'],'4':['GA','AS','CB','PV','NC','RI','AR'],'5':['CT','VC','MC','IB','CN','CE','ML']}
R=[(os.path.basename(f)[0],[x.strip() for x in l.rstrip('\n').split(' | ')]) for f in sorted(glob.glob(H+'/[1-5]-*.txt')) for l in open(f) if l.strip() and l[0]!='#']
mun=c.execute(f"select names.\"primary\",(bbox.xmin+bbox.xmax)/2,(bbox.ymin+bbox.ymax)/2,coalesce(population,0),substr(region,4),subtype,array_to_string(map_values(names.common),'|') from '{D}/division/*.parquet' where subtype in('locality','neighborhood','localadmin','macrohood') and names.\"primary\" is not null").fetchall()
M={}
for n,x,y,p,r,s,al in mun:
    for v in {n,*n.split('/'),*n.split(' - '),*(al or '').split('|')}:
        if v: M.setdefault(' '.join(N(v)),[]).append((p*(3 if s=='locality' else 1),x,y,r,n))
FIJO={'Santiago de Compostela':(-8.5448,42.8805),'Tarragona':(1.2571,41.1172),'Caldas de Reis':(-8.6423,42.6043),'Sagunto':(-.2730,39.6800),'Elche/Elx':(-.6990,38.2670),'Alacant / Alicante':(-.4837,38.3437)}
P=[]
for g,r in R:
    if r[3] in FIJO: P.append((r,*FIJO[r[3]])); continue
    m=[v for k in {' '.join(N(r[3])),*[' '.join(N(q)) for q in r[3].split('/')]} for v in M.get(k,[]) if v[3] in REG[g]]
    if not m: print('SIN MUNICIPIO',r[0],r[3]); continue
    b=max(m); P.append((r,b[1],b[2]))
c.execute('create temp table m(id varchar,x double,y double)'); 
for r,x,y in P: c.execute('insert into m values(?,?,?)',(r[0],x,y))
src=[]
for t,cf in (('place','confidence'),('b_building','1.0'),('b_land_use','.95'),('b_infrastructure','.8'),('b_segment','.6'),('b_land','.7')):
    f=f'{D}/{t}/*.parquet'
    try: src.append(f"select names.\"primary\" n,(bbox.xmin+bbox.xmax)/2 x,(bbox.ymin+bbox.ymax)/2 y,{cf} c,'{t}' t from '{f}' where names.\"primary\" is not null"); c.execute(src[-1]+' limit 1')
    except Exception as e: src.pop(); print(t,str(e)[:90])
rows=c.execute(f"select m.id,s.n,s.x,s.y,s.c,s.t from ({' union all '.join(src)}) s join m on s.x between m.x-.085 and m.x+.085 and s.y between m.y-.065 and m.y+.065").fetchall(); print(len(rows),'candidatos')
C={}
for i,n,x,y,q,t in rows: C.setdefault(i,[]).append((n,x,y,q,t))
out={}
for r,mx,my in P:
    a=r[4]; m=re.search(r'@([-\d.]+),([-\d.]+)',a)
    if m: out[r[0]]=(float(m[1]),float(m[2]),'fijo',r[3]); continue
    q=N(a); mt=set(N(r[3])); best=None
    for n,x,y,cf,t in C.get(r[0],[]):
        k=N(n); s=set(k); inter=sum(w in s for w in q)
        if not inter: continue
        rec=inter/len(q); pre=sum(w in q or w in mt for w in k)/len(k); sc=rec*2+pre+cf*.25-(math.hypot((x-mx)*.75,y-my)*3)
        if best is None or sc>best[0]: best=(sc,rec,pre,n,x,y,t)
    if best and best[1]>=.99 and best[2]>=.5: out[r[0]]=(round(best[5],5),round(best[4],5),best[3],r[3])
    else: print('DUDA',r[0],'|',r[3],'|',a,'| centro %.4f,%.4f'%(my,mx),'|',best and (round(best[1],2),round(best[2],2),best[3],round(best[5],4),round(best[4],4)))
json.dump(out,open(H+'/lugares.json','w'),ensure_ascii=False,indent=0); print(len(out),'de',len(R))
