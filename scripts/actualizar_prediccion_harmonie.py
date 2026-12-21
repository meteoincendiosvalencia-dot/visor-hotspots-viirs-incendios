"""Download selected numeric precipitation horizons from AEMET HARMONIE-AROME."""
import base64
import datetime as dt
import io
import json
import math
import os
from pathlib import Path
import tarfile
import tempfile
import time
from urllib.parse import urlsplit

import numpy as np
import pygrib
import requests

API = "https://opendata.aemet.es/opendata/api/modelos/numericos/harmonie/pb"
KEY = os.environ.get("AEMET_API_KEY", "").strip()
OUT = Path("hidrologia-saih/datos/prediccion_harmonie.json")
UTC = dt.timezone.utc
LIMIT = 25 * 1024 * 1024
# Grid centres, including the whole Comunitat Valenciana and Júcar headwaters.
SOUTH, WEST, NORTH, EAST, STEP = 37.5, -4.0, 41.5, 1.25, 0.025
ROWS = round((NORTH-SOUTH)/STEP)+1
COLS = round((EAST-WEST)/STEP)+1
PERIODS = (1, 3, 6, 12, 24, 48)
session = requests.Session()
last_call = 0.0

class MissingForecast(Exception):
    pass

def fetch(run, hour):
    global last_call
    time.sleep(max(0, 1.5-(time.monotonic()-last_call)))
    last_call = time.monotonic()
    url = f"{API}/pasada/{run:%H}/alcance/{hour}/parametro/61/formato/grib"
    with session.get(url, headers={"api_key":KEY}, timeout=45, allow_redirects=False) as response:
        print(f"H+{hour}: HTTP {response.status_code}")
        if response.status_code == 404:
            raise MissingForecast(f"H+{hour} no disponible")
        if response.status_code != 200:
            raise RuntimeError(f"OpenData HTTP {response.status_code}")
        obj = response.json()
    if obj.get("estado") == 404:
        raise MissingForecast(f"H+{hour} no disponible")
    if obj.get("estado") != 200 or not isinstance(obj.get("datos"),str):
        raise RuntimeError(f"OpenData no devolvió datos (estado {obj.get('estado')})")
    url = obj["datos"]
    if urlsplit(url).scheme != "https" or urlsplit(url).hostname != "opendata.aemet.es":
        raise RuntimeError("Servidor de descarga inesperado")
    blob = bytearray()
    with session.get(url,stream=True,timeout=(15,60),allow_redirects=False) as response:
        if response.status_code != 200:
            raise RuntimeError(f"Descarga HTTP {response.status_code}")
        for chunk in response.iter_content(65536):
            blob.extend(chunk)
            if len(blob)>LIMIT:
                raise RuntimeError("Respuesta superior a 25 MiB")
    if blob.startswith(b"GRIB"):
        return bytes(blob)
    with tarfile.open(fileobj=io.BytesIO(blob),mode="r:*") as archive:
        members=[m for m in archive.getmembers() if m.isfile()
                 and m.name.lower().endswith((".grb",".grib",".grib1",".grib2")) and 0<m.size<=LIMIT]
        if len(members)!=1:
            raise RuntimeError("Número de archivos GRIB inesperado")
        print(Path(members[0].name).name)
        with archive.extractfile(members[0]) as f:
            return f.read()

def decode(blob, run, hour):
    with tempfile.NamedTemporaryFile(suffix=".grb") as f:
        f.write(blob); f.flush()
        with pygrib.open(f.name) as messages:
            for g in messages:
                def get(name):
                    return g[name] if g.valid_key(name) else None
                if get("indicatorOfParameter")!=61:
                    continue
                actual=dt.datetime.strptime(f"{get('dataDate')}{get('dataTime'):04d}","%Y%m%d%H%M").replace(tzinfo=UTC)
                validity=dt.datetime.strptime(f"{get('validityDate')}{get('validityTime'):04d}","%Y%m%d%H%M").replace(tzinfo=UTC)
                if actual!=run or validity!=run+dt.timedelta(hours=hour):
                    raise RuntimeError("Pasada u horizonte inesperados")
                if get("stepType")!="accum" or get("startStep")!=0 or get("endStep")!=hour:
                    raise RuntimeError("Acumulación GRIB inesperada")
                if get("gridType")!="regular_ll" or any(abs(float(get(k))-STEP)>1e-5 for k in ("iDirectionIncrementInDegrees","jDirectionIncrementInDegrees")):
                    raise RuntimeError("Rejilla incompatible")
                units=str(get("units") or "unknown").lower().replace(" ","")
                # AEMET parameter 61: total accumulated precipitation (kg/m² = mm water equivalent).
                if units not in {"unknown","kgm**-2","kgm^-2","kgm-2","kg/m^2","kg/m2","kgm⁻²","mm"}:
                    raise RuntimeError("Unidad GRIB inesperada")
                values=np.ma.filled(np.ma.asarray(g.values,dtype=np.float64),np.nan)
                lat,lon=g.latlons()
                lon=(lon+180)%360-180
                rr=np.rint((lat-SOUTH)/STEP).astype(int)
                cc=np.rint((lon-WEST)/STEP).astype(int)
                inside=(rr>=0)&(rr<ROWS)&(cc>=0)&(cc<COLS)
                if np.count_nonzero(inside)!=ROWS*COLS:
                    raise RuntimeError("Cobertura incompleta del recorte")
                if np.any(np.abs(lat[inside]-(SOUTH+rr[inside]*STEP))>1e-4) or np.any(np.abs(lon[inside]-(WEST+cc[inside]*STEP))>1e-4):
                    raise RuntimeError("Centros de celda incompatibles")
                flat=rr[inside]*COLS+cc[inside]
                if np.unique(flat).size!=ROWS*COLS:
                    raise RuntimeError("Celdas duplicadas")
                grid=np.full((ROWS,COLS),np.nan)
                grid[rr[inside],cc[inside]]=values[inside]
                if not np.isfinite(grid).any():
                    raise RuntimeError("Recorte sin datos")
                return grid, units
    raise RuntimeError("No hay mensaje de precipitación 61")

def main():
    if not KEY:
        raise SystemExit("Falta AEMET_API_KEY")
    now=dt.datetime.now(UTC)
    run=now-dt.timedelta(hours=5)
    run=run.replace(hour=run.hour-run.hour%6,minute=0,second=0,microsecond=0)
    base_hour=math.ceil((now-run).total_seconds()/3600)
    base=run+dt.timedelta(hours=base_hour)
    if OUT.exists():
        prev=json.loads(OUT.read_text())
        if prev.get("run_at")==run.isoformat() and prev.get("valid_from")==base.isoformat() and prev.get("periods",{}).get("48",{}).get("data"):
            print("Ya existe la captura de esta pasada y hora inicial; no se consulta AEMET.")
            return
    print("Pasada:",run.isoformat(),"Inicio intervalos:",base.isoformat())
    baseline,units=decode(fetch(run,base_hour),run,base_hour)
    periods={}
    for hours in PERIODS:
        h=base_hour+hours
        entry={"end":(base+dt.timedelta(hours=hours)).isoformat()}
        try:
            grid,u=decode(fetch(run,h),run,h)
            if u!=units:
                raise RuntimeError("Unidades incoherentes")
            delta=grid-baseline
            # GRIB packing can yield slight negative differences; larger ones are missing.
            valid=np.isfinite(delta)&(delta>=-0.1)&(delta<=6553.4)
            if np.count_nonzero(valid)<0.95*delta.size:
                raise RuntimeError("Exceso de celdas inválidas")
            packed=np.full(delta.shape,65535,dtype="<u2")
            packed[valid]=np.rint(np.maximum(0,delta[valid])*10).astype("<u2")
            entry["data"]=base64.b64encode(packed.tobytes(order="C")).decode("ascii")
            print(f"+{hours} h: {np.count_nonzero(valid)} celdas; máximo {float(np.nanmax(delta[valid])):.2f} mm")
        except MissingForecast as e:
            if hours!=48:
                raise
            entry["reason"]="Horizonte no disponible en esta pasada"
            print(str(e))
        periods[str(hours)]=entry
    manifest={"source":"AEMET OpenData","model":"HARMONIE-AROME","parameter":61,
              "variable":"Precipitación total acumulada (equivalente líquido)","unit":"mm",
              "run_at":run.isoformat(),"captured_at":now.isoformat(),"valid_from":base.isoformat(),
              "grid":{"south":SOUTH,"west":WEST,"north":NORTH,"east":EAST,"step":STEP,"rows":ROWS,"cols":COLS},
              "encoding":"uint16le_base64","scale":0.1,"nodata":65535,"periods":periods}
    OUT.parent.mkdir(parents=True,exist_ok=True)
    OUT.write_text(json.dumps(manifest,separators=(",",":"),ensure_ascii=False)+"\n")
    print("Captura publicada:",OUT.stat().st_size,"bytes")

if __name__=="__main__":
    main()
