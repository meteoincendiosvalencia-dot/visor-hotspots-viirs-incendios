#!/usr/bin/env python3
"""ICV 2018: GeoTIFF EPSG:25830 5 m -> mosaicos PNG Web Mercator 25 m."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
from math import floor, ceil
import numpy as np
import rasterio
from rasterio.warp import reproject, transform_bounds, Resampling
from rasterio.transform import from_origin
from PIL import Image

SIZE=1024
CLASSES={
  0:('#ffffff',0), 1:('#000000',0),
  2:('#ffff00',255), 3:('#ff8500',255), 4:('#910000',255),
}

def generate(tif,out,pixel=25):
    out.mkdir(parents=True,exist_ok=True)
    colors=[0]*768;alpha=[0]*256
    for code,(col,a) in CLASSES.items():
        colors[3*code:3*code+3]=[int(col[i:i+2],16) for i in [1,3,5]]
        alpha[code]=a
    side=SIZE*pixel
    with rasterio.open(tif) as src:
        if str(src.crs)!='EPSG:25830' or src.count!=1 or src.dtypes[0]!='uint8':
            raise RuntimeError('No corresponde al GeoTIFF de pendiente ICV')
        if src.width!=39089 or src.height!=66041 or tuple(src.res)!=(5,5):
            raise RuntimeError('Dimensiones inesperadas: comprobar que la descarga es el raster correcto')
        west,south,east,north=transform_bounds(src.crs,'EPSG:3857',*src.bounds,densify_pts=21)
        x0=floor(west/side)*side;y0=ceil(north/side)*side
        cols=ceil((east-x0)/side);rows=ceil((y0-south)/side)
        if not (1<=rows<40 and 1<=cols<40):
            raise RuntimeError('Extensión incorrecta de raster')
        tiles=[]
        for row in range(rows):
            for col in range(cols):
                dest=np.zeros((SIZE,SIZE),dtype=np.uint8)
                reproject(
                    source=rasterio.band(src,1),destination=dest,
                    src_transform=src.transform,src_crs=src.crs,src_nodata=src.nodata,
                    dst_transform=from_origin(x0+col*side,y0-row*side,pixel,pixel),
                    dst_crs='EPSG:3857',dst_nodata=0,resampling=Resampling.nearest
                )
                unique=set(np.unique(dest).tolist())
                if not unique.issubset({0,1,2,3,4}):
                    raise RuntimeError('Raster con clases desconocidas: '+str(unique))
                count=sum(np.count_nonzero(dest==c) for c in (2,3,4))
                if not count:continue
                filename=f'r{row:02d}-c{col:02d}.png'
                image=Image.fromarray(dest,mode='P')
                image.putpalette(colors)
                image.info['transparency']=bytes(alpha)
                image.save(out/filename,optimize=True,compress_level=7)
                tiles.append({'row':row,'col':col,'file':filename,'visible_pixels':int(count)})
            print('Procesada fila',row+1,'de',rows,'mosaicos',len(tiles),flush=True)
    if not tiles:raise RuntimeError('No se han generado teselas de pendiente')
    manifest={
        'version':1,'source':'ICV GVA 2018 · Mapa pendientes (regulación territorial)',
        'source_crs':'EPSG:25830','source_pixel_size_m':5,
        'web_crs':'EPSG:3857','pixel_size_m':pixel,'tile_size_px':SIZE,
        'origin_upper_left_m':[x0,y0],'rows':rows,'cols':cols,'tiles':tiles,
        'legend':[{'value':0,'label':'Hasta 25 % (transparente)','color':'transparent'},
         {'value':2,'label':'Más del 25 % hasta 30 %','color':'#ffff00'},
         {'value':3,'label':'Más del 30 % hasta 50 %','color':'#ff8500'},
         {'value':4,'label':'Más del 50 %','color':'#910000'}],
        'note':'Clasificación, no porcentaje exacto. Remuestreo vecino más próximo a 25 m.',
        'generated_utc':datetime.now(timezone.utc).isoformat()
    }
    (out/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    print('Mosaicos completos:',len(tiles),flush=True)

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--tif',type=Path,required=True)
    ap.add_argument('--out',type=Path,default=Path('datos/pendiente'))
    args=ap.parse_args()
    generate(args.tif,args.out)
