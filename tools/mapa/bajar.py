"""Descarga de Overture Maps solo los grupos de filas que tocan España (peninsula+Baleares+Ceuta+Melilla y Canarias)."""
import os,sys,time,json
from concurrent.futures import ThreadPoolExecutor
import pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc
from pyarrow.fs import S3FileSystem, FileSelector
CA=os.environ.get('SSL_CERT_FILE') or '/root/.ccr/ca-bundle.crt'
s3=S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ.get('HTTPS_PROXY'),tls_ca_file_path=CA)
REL='overturemaps-us-west-2/release/2026-12-16.0'
BOX=[(-9.40,35.10,4.45,43.95),(-18.30,27.55,-13.30,29.50)]
T={'building':('buildings',['id','names','sources','height','num_floors','is_underground','subtype','class','geometry','bbox']),
 'segment':('transportation',['names','subtype','class','subclass','road_flags','rail_flags','access_restrictions','sources','geometry','bbox']),
 'land_use':('base',['names','subtype','class','geometry','bbox','wikidata']),'land':('base',['names','subtype','class','geometry','bbox']),
 'water':('base',['names','subtype','class','geometry','bbox','is_intermittent']),'infrastructure':('base',['names','subtype','class','geometry','bbox','wikidata']),
 'land_cover':('base',None),'division_area':('divisions',None),'division':('divisions',None),'place':('places',['id','names','basic_category','taxonomy','confidence','geometry','bbox'])}
def hit(a): return any(a[0]<b[2] and a[2]>b[0] and a[1]<b[3] and a[3]>b[1] for b in BOX)
def stats(rg,cols):
    d={}
    for i in range(rg.num_columns):
        c=rg.column(i); p=c.path_in_schema
        if p.startswith('bbox.') and c.statistics is not None: d[p[5:]]=(c.statistics.min,c.statistics.max)
    return (d['xmin'][0],d['ymin'][0],d['xmax'][1],d['ymax'][1])
def run(t):
    th,cols=T[t]; os.makedirs(t,exist_ok=True); fs=s3.get_file_info(FileSelector(f'{REL}/theme={th}/type={t}/')); t0=time.time()
    def foot(f):
        for k in range(5):
            try:
                h=pq.ParquetFile(s3.open_input_file(f.path)); m=h.metadata; return [(f.path,i,m.row_group(i).num_rows) for i in range(m.num_row_groups) if hit(stats(m.row_group(i),cols))]
            except Exception as e: err=e; time.sleep(1+k)
        raise err
    with ThreadPoolExecutor(24) as ex: rg=[x for l in ex.map(foot,fs) for x in l]
    print(t,'grupos',len(rg),'filas',sum(r[2] for r in rg),round(time.time()-t0),'s',flush=True)
    def get(j):
        i,(p,g,n)=j; out=f'{t}/{i:05d}.parquet'
        if os.path.exists(out): return 0
        for k in range(6):
            try:
                h=pq.ParquetFile(s3.open_input_file(p),pre_buffer=True); names=[c for c in (cols or h.schema_arrow.names) if c in h.schema_arrow.names]; tb=h.read_row_group(g,columns=names); break
            except Exception as e: err=e; time.sleep(2+k*2)
        else: raise err
        b=tb['bbox'].combine_chunks(); f=lambda k:pc.struct_field(b,k); m=None
        for x0,y0,x1,y1 in BOX:
            q=pc.and_(pc.and_(pc.less(f('xmin'),x1),pc.greater(f('xmax'),x0)),pc.and_(pc.less(f('ymin'),y1),pc.greater(f('ymax'),y0))); m=q if m is None else pc.or_(m,q)
        tb=tb.filter(m); pq.write_table(tb,out+'.tmp',compression='zstd'); os.rename(out+'.tmp',out); return tb.num_rows
    n=0
    with ThreadPoolExecutor(6) as ex:
        for i,r in enumerate(ex.map(get,enumerate(rg))):
            n+=r
            if i%40==0: print(t,i,len(rg),n,round(time.time()-t0),'s',flush=True)
    print(t,'LISTO',n,round(time.time()-t0),'s',flush=True)
for t in sys.argv[1:]: run(t)
