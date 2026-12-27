"""Reparte cada capa en bloques de 8x8 teselas (0,32 x 0,40 grados) para poder procesarlos por separado."""
import duckdb,sys,os,shutil,time
D='../es-datos'
LAT0,LON0,BH,BW=27.0,-20.0,.32,.40
Q={'building':"id,names.primary as nm,sources[1].dataset as src,height,num_floors,is_underground,subtype,class",
 'segment':"names.primary as nm,subtype,class,subclass,to_json(road_flags)::varchar as rf,to_json(access_restrictions)::varchar as ar,sources[1].dataset as src",
 'land_use':"names.primary as nm,subtype,class",'land':"names.primary as nm,subtype,class",'water':"names.primary as nm,subtype,class",'infrastructure':"names.primary as nm,subtype,class"}
WHERE={'building':"where not coalesce(is_underground,false)",'segment':"where sources[1].dataset='OpenStreetMap'",'infrastructure':"where class in ('parking','parking_space','bridge','generator','transformer','storage_tank','power_tower','silo','substation','fountain','wall','fence','pier','quay','breakwater')",'land':"where subtype<>'physical' or class in ('cliff','beach')"}
for t in sys.argv[1:]:
    t0=time.time(); out=f'{D}/b_{t}'; shutil.rmtree(out,ignore_errors=True); c=duckdb.connect(); c.execute("set threads=3; set memory_limit='8GB'; set preserve_insertion_order=false; set temp_directory='../es-datos/tmp'; set partitioned_write_max_open_files=700")
    c.execute(f"""copy (select {Q[t]}, ST_AsWKB(geometry) g, bbox.xmin x0, bbox.ymin y0, bbox.xmax x1, bbox.ymax y1, bx*1000+byy as blk from (
      select *, unnest(range(cast(floor((bbox.xmin-.003-({LON0}))/{BW}) as bigint), cast(floor((bbox.xmax+.003-({LON0}))/{BW}) as bigint)+1)) as bx from '{D}/{t}/*.parquet' {WHERE.get(t,'')}) s,
      lateral unnest(range(cast(floor((bbox.ymin-.003-{LAT0})/{BH}) as bigint), cast(floor((bbox.ymax+.003-{LAT0})/{BH}) as bigint)+1)) u(byy)
      where bx between 0 and 70 and byy between 0 and 60) to '{out}' (format parquet, partition_by (blk), compression zstd)""")
    print(t,round(time.time()-t0),'s',len(os.listdir(out)),flush=True)
