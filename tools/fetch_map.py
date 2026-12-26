import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq, sys, time, os
# Detrás de un proxy: define HTTPS_PROXY y SSL_CERT_FILE antes de ejecutarlo.
from pyarrow.fs import S3FileSystem
s3=S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ.get('HTTPS_PROXY'),tls_ca_file_path=os.environ.get('SSL_CERT_FILE')) 
x0,y0,x1,y1=-4.83,41.575,-4.665,41.71
import pyarrow.compute as pc
f=(pc.field('bbox','xmin')<x1)&(pc.field('bbox','xmax')>x0)&(pc.field('bbox','ymin')<y1)&(pc.field('bbox','ymax')>y0)
for th,ty in [('transportation','segment'),('base','land_use'),('base','water'),('base','land'),('base','infrastructure'),('base','land_cover'),('buildings','building'),('divisions','division_area'),('places','place')]:
    t=time.time()
    try:
        d=ds.dataset(f'overturemaps-us-west-2/release/2026-12-16.0/theme={th}/type={ty}/',filesystem=s3)
        tb=d.to_table(filter=f); pq.write_table(tb,f'{ty}.parquet'); print(ty,tb.num_rows,round(time.time()-t),flush=True)
    except Exception as e: print(ty,'ERR',str(e)[:300],flush=True)
