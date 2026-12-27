"""Edificios: por tandas y solo los bloques que tocan España, para no llenar el disco."""
import duckdb,glob,os,shapely,numpy as np,time
D='../es-datos'; c=duckdb.connect(); c.execute("set threads=4; set memory_limit='9GB'; set preserve_insertion_order=false; set partitioned_write_max_open_files=900")
es=shapely.from_wkb(c.sql(f"select ST_AsWKB(geometry) g from '{D}/division_area/*.parquet' where country='ES' and subtype='country' and is_land").fetchall()[0][0]).simplify(.0005).buffer(.01); shapely.prepare(es)
g=np.array([(i,j) for i in range(70) for j in range(60)]); m=shapely.intersects(es,shapely.box(-20+g[:,0]*.4,27+g[:,1]*.32,-20+(g[:,0]+1)*.4,27+(g[:,1]+1)*.32)); B=[int(i*1000+j) for i,j in g[m]]; c.execute("create table b(blk bigint)"); c.executemany("insert into b values (?)",[(x,) for x in B]); print(len(B),'bloques',flush=True)
F=sorted(glob.glob(f'{D}/building/*.parquet')); t=time.time(); os.makedirs(f'{D}/b_building',exist_ok=True)
for k in range(0,len(F),310):
    c.execute(f"""copy (select * from (select id,names.primary as nm,sources[1].dataset as src,height,num_floors,is_underground,subtype,class,ST_AsWKB(geometry) g,bbox.xmin x0,bbox.ymin y0,bbox.xmax x1,bbox.ymax y1,
      cast(floor((bbox.xmin+.0005+20)/.4) as bigint)*1000+cast(floor((bbox.ymin+.0005-27)/.32) as bigint) blk from read_parquet({F[k:k+310]!r}) where not coalesce(is_underground,false)) where blk in (select blk from b)) to '{D}/b_building' (format parquet, partition_by (blk), compression zstd, append)""")
    print(k,round(time.time()-t),'s',flush=True)
print('LISTO',flush=True)
