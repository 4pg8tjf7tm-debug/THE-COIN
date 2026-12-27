"""Junta el catálogo, las coordenadas y las referencias de mercado en public/data/tesoros.json."""
import glob,json,os,re,sys,urllib.parse
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H)
from comparables import C,F
L=json.load(open(H+'/lugares.json')); X=json.load(open(H+'/ajustes.json')); A=json.load(open(H+'/articulos.json'))
W=lambda t:'https://es.wikipedia.org/wiki/'+urllib.parse.quote(t.replace(' ','_'),safe='()_,')
SRC={'copa-2026':('FIFA: España, campeona del mundo de 2026','https://inside.fifa.com/es/organisation/news/espana-campeona-mundial-2026-nueva-york-nueva-jersey'),
 'anillo-isabel':('Turismo de Castilla y León: Palacio de los Vivero','https://www.turismocastillayleon.com/es/patrimonio-cultura/palacios/palacio-vivero-chancilleria'),
 'raqueta-nadal':('Euronews: el museo de Nadal en Manacor','https://www.euronews.com/2026/05/14/rafa-nadal-opens-his-museum-in-mallorca-and-rules-out-role-in-real-madrid-elections'),
 'casco-jerez':('Museo Arqueológico de Jerez: casco griego','https://www.jerez.es/en/webs-municipales/archaeological-museum/collection/selection-of-pieces/piece-detail/casco-griego-corintio')}
ART={'exvoto-ibero':'Cueva de los Muñecos','lagarto-jaen':'Lagarto de la Malena','imhotep-menorca':"Torre d'en Galmés",'candil-union':'Festival del Cante de las Minas','gargantilla-irulegi':'Mano de Irulegui'}
V={'falcata-ullastret':4900,'exvoto-ibero':1180,'fibula-numancia':3650,'antorcha-92':2350,'cervatillo':320000,'espada-boabdil':390000,'guantelete-manrique':4450,'candado-rande':640,'candado-ripoll':310,'estribo-gran-capitan':4150}
P=[]
for f in sorted(glob.glob(H+'/[1-5]-*.txt')):
    for l in open(f):
        if l.strip() and l[0]!='#': P.append([x.strip() for x in l.rstrip('\n').split(' | ')])
seen=set(); vals={}; out=[]
for r in P:
    i,n,ep,mun,lug,spec,dim,val,key,tipo,art,story=r; assert i not in seen,i; seen.add(i)
    v=V.get(i,int(val)); 
    while v in vals: v+=10 if v<10000 else 100   # cada pieza, un valor distinto
    vals[v]=i; la,lo=(X.get(i) or L[i])[:2]; lug=re.sub(r'\s*@.*','',lug)
    if i in SRC: s=SRC[i]
    else:
        t=ART.get(i) or A.get(i) or art.split('||')[0]; assert t and t!='-',i; s=('Wikipedia: '+t,W(t))
    out.append([i,n,ep,mun,lug,round(la,5),round(lo,5),spec,max(map(float,dim.split(','))),v,tipo,story,s[0],s[1],key if key in C else ''])
D={'fecha':F,'comp':{k:list(v) for k,v in C.items() if any(o[14]==k for o in out)},'t':out}
p=H+'/../../public/data/tesoros.json'; json.dump(D,open(p,'w'),ensure_ascii=False,separators=(',',':')); print(len(out),'piezas',os.path.getsize(p)//1024,'KB; sin comparable:',sum(o[14]=='' for o in out))
