#!/usr/bin/env python3
"""NASA FIRMS VIIRS NOAA-20/21 -> GeoJSON para la Comunitat Valenciana.

No se publica una captura si falla alguna descarga o validacion. La clave NASA
solo existe en GitHub Actions y nunca aparece en los archivos publicos.
"""
import csv
from datetime import datetime, timedelta, timezone
from io import StringIO
import json
import os
from pathlib import Path
import tempfile

import requests
from shapely.geometry import Point, shape
from shapely.prepared import prep

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'datos'/'hotspots'
REGION=ROOT/'datos'/'comunitat_valenciana.geojson'
API='https://firms.modaps.eosdis.nasa.gov/api/area/csv'
BBOX='-1.9,37.75,0.9,40.95'
SENSORS={'NOAA-20':'VIIRS_NOAA20_NRT','NOAA-21':'VIIRS_NOAA21_NRT'}

def read_region():
    data=json.loads(REGION.read_text(encoding='utf-8'))
    geometries=[f['geometry'] for f in data['features']
                if f.get('geometry',{}).get('type') in ('Polygon','MultiPolygon')]
    if len(geometries)!=1:
        raise RuntimeError('Limite geografico ausente o ambiguo')
    p=shape(geometries[0])
    if not p.is_valid or p.is_empty or not 1<p.area<6:
        raise RuntimeError('Limite geografico invalido')
    return prep(p)

def download_csv(key,sensor,days,date=None):
    if not key:
        raise RuntimeError('Falta el secreto FIRMS_MAP_KEY')
    path=f'{API}/{key}/{sensor}/{BBOX}/{days}'
    if date:path+='/'+date
    # Nunca se imprimen URLs que contienen la clave secreta.
    try:
        r=requests.get(path,timeout=80,headers={'User-Agent':'MetVlc-VIIRS/1.1'})
        if r.status_code!=200:raise RuntimeError('NASA FIRMS HTTP '+str(r.status_code))
        if len(r.content)>15000000:raise RuntimeError('Respuesta excesivamente grande')
        return r.text
    except requests.RequestException as e:
        raise RuntimeError('Error de conexion NASA FIRMS: '+type(e).__name__) from None

def parse_csv(body,satellite,now):
    if not body.strip() or '<html' in body[:300].lower():
        raise RuntimeError('NASA devolvio una respuesta vacia o HTML')
    rows=csv.DictReader(StringIO(body.lstrip('\ufeff')))
    if not rows.fieldnames or not {'latitude','longitude','acq_date','acq_time'}.issubset({x.lower().strip() for x in rows.fieldnames}):
        raise RuntimeError('NASA devolvio columnas CSV no reconocidas')
    feats=[]
    def number(x):
        try:return float(x)
        except (ValueError,TypeError):return None
    for original in rows:
        row={k.lower().strip():v for k,v in original.items() if k}
        try:
            lat=float(row['latitude']);lon=float(row['longitude'])
            timestamp=datetime.strptime(row['acq_date'].strip()+row['acq_time'].strip().zfill(4),'%Y-%m-%d%H%M').replace(tzinfo=timezone.utc)
            age=(now-timestamp).total_seconds()/3600
            if not (-90<=lat<=90 and -180<=lon<=180 and -0.5<=age<=168):
                continue
        except (ValueError,TypeError,KeyError):
            continue
        feats.append({'type':'Feature','geometry':{'type':'Point','coordinates':[lon,lat]},
          'properties':{'fecha_utc':timestamp.isoformat().replace('+00:00','Z'),
          'satelite':satellite,'sensor':'VIIRS 375 m','confianza':str(row.get('confidence') or ''),
          'frp_mw':number(row.get('frp')),'brillo_ti4_k':number(row.get('bright_ti4')),
          'dia_noche':str(row.get('daynight') or ''),'fuente':'NASA FIRMS · VIIRS NOAA-20/21'}})
    return feats

def unique(features):
    records={}
    for f in features:
        p=f['properties'];lon,lat=f['geometry']['coordinates']
        k=(p['satelite'],p['fecha_utc'],round(lon,5),round(lat,5))
        records[k]=f
    return sorted(records.values(),key=lambda x:x['properties']['fecha_utc'],reverse=True)

def write_products(products,manifest):
    # Preparar todos los temporales antes de sustituir los archivos actuales.
    OUT.mkdir(parents=True,exist_ok=True)
    temps=[]
    try:
        for name,value in {**products,'manifest_hotspots.json':manifest}.items():
            dest=OUT/name
            with tempfile.NamedTemporaryFile('w',dir=OUT,encoding='utf-8',delete=False) as fp:
                json.dump(value,fp,ensure_ascii=False,separators=(',',':'))
                temp=Path(fp.name)
            temps.append((temp,dest))
        for temp,dest in temps:temp.replace(dest)
    finally:
        for temp,_ in temps:temp.unlink(missing_ok=True)

def main():
    key=os.getenv('FIRMS_MAP_KEY','').strip()
    if not key:raise RuntimeError('Configura FIRMS_MAP_KEY en GitHub Actions secrets')
    now=datetime.now(timezone.utc)
    region=read_region()
    date_older=(now.date()-timedelta(days=6)).isoformat()
    all_features=[];by_sensor={}
    for satellite,source in SENSORS.items():
        # La API permite 1-5 dias: una descarga reciente de 5 y otra
        # historica de 2 dias (desde hace 6 dias), por satelite.
        csvs=(download_csv(key,source,5),download_csv(key,source,2,date_older))
        raw=[]
        for body in csvs:raw.extend(parse_csv(body,satellite,now))
        pts=[f for f in unique(raw) if region.covers(Point(*f['geometry']['coordinates']))]
        by_sensor[satellite]=len(pts)
        all_features.extend(pts)
    all_features=unique(all_features)
    products={};counts={}
    for name,hours in (('24h',24),('48h',48),('72h',72),('7d',168)):
        selected=[]
        for feat in all_features:
            dt=datetime.fromisoformat(feat['properties']['fecha_utc'].replace('Z','+00:00'))
            age=(now-dt).total_seconds()/3600
            if 0<=age<=hours:selected.append(feat)
        products['hotspots_'+name+'.geojson']={'type':'FeatureCollection','features':selected}
        counts[name]=len(selected)
    manifest={'version':1,'status':'published','fuente':'NASA FIRMS · VIIRS NOAA-20 y NOAA-21',
        'captured_at':now.isoformat().replace('+00:00','Z'),
        'zona':'Comunitat Valenciana · poligono exacto',
        'counts':counts,'satellites':by_sensor,
        'last_detection_utc':all_features[0]['properties']['fecha_utc'] if all_features else None,
        'request_count':2*len(SENSORS),
        'notes':'Anomalias termicas; no equivalen a incendios confirmados.'}
    write_products(products,manifest)
    print('Actualizacion completada. Conteo:',counts,'sensores:',by_sensor)

if __name__=='__main__':main()
