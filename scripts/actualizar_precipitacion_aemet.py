#!/usr/bin/env python3
"""Captura manual de observación convencional AEMET y acumulados horarios completos."""
import argparse
import json
import math
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "hidrologia-saih" / "datos"
ENDPOINT = "https://opendata.aemet.es/opendata/api/observacion/convencional/todas"
SOURCE = "AEMET OpenData · observación convencional"
HOUR = timedelta(hours=1)
PERIODS = (1, 4, 8, 12, 24, 48, 72)
LOCAL = ZoneInfo("Europe/Madrid")

def hour(s):
    try:
        dt = datetime.fromisoformat(str(s).replace("Z","+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt = dt.astimezone(timezone.utc)
        return dt if dt.minute == dt.second == dt.microsecond == 0 else None
    except (ValueError,TypeError):
        return None

def precip(s):
    if isinstance(s, bool):
        return None
    try:
        v = float(s)
        return v if math.isfinite(v) and 0 <= v <= 1000 else None
    except (ValueError, TypeError):
        return None

def accumulated(samples, end, hours):
    values = [samples.get(end-i*HOUR) for i in range(hours)]
    return round(math.fsum(values), 1) if hours > 0 and all(v is not None for v in values) else None

def build_snapshot(raw, catalog, previous, now):
    if not isinstance(raw,list):
        raise ValueError("Respuesta AEMET sin lista de observaciones")
    keep_from = now - timedelta(hours=80)
    incoming = {}
    for item in raw:
        if not isinstance(item,dict):
            continue
        code = str(item.get("idema","")).strip()
        if code not in catalog:
            continue
        stamp = hour(item.get("fint"))
        if stamp is None or not keep_from < stamp <= now:
            continue
        # AEMET identifica la hora final (UTC); prec mide los 60 minutos anteriores.
        v = precip(item.get("prec"))
        readings = incoming.setdefault(code,{})
        if stamp in readings and readings[stamp] != v:
            readings[stamp] = None  # Duplicado contradictorio: no sumar ni escoger al azar.
        else:
            readings[stamp] = v

    recent = sum(any(v is not None and now-t <= timedelta(hours=3) for t,v in values.items())
                 for values in incoming.values())
    if recent < min(5,len(catalog)):
        raise ValueError(f"Captura rechazada: solo {recent} estaciones con precipitación reciente. Se conserva la anterior.")
    stations = {}
    previous_stations=previous.get("stations",{})
    for code in catalog:
        samples = {}
        for label, value in previous_stations.get(code,{}).get("samples",{}).items():
            stamp = hour(label)
            if stamp is not None and keep_from < stamp <= now:
                samples[stamp] = precip(value)
        samples.update(incoming.get(code,{}))
        if not samples:
            continue
        end = max(samples)
        totals = {f"{h}h": accumulated(samples,end,h) for h in PERIODS}
        local_end = end.astimezone(LOCAL)
        midnight = local_end.replace(hour=0,minute=0,second=0,microsecond=0).astimezone(timezone.utc)
        elapsed = (end-midnight)//HOUR
        totals["day"] = accumulated(samples,end,elapsed) if local_end.date() == now.astimezone(LOCAL).date() else None
        stations[code] = {"measured_at_utc":end.isoformat(),"totals":totals,
                          "samples":{t.isoformat():v for t,v in sorted(samples.items())}}
    return {"version":1,"status":"published","source":SOURCE,"source_url":"https://opendata.aemet.es/",
            "captured_at":now.isoformat(timespec="seconds"),"stations":stations}

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def download_json(url):
    try:
        request=Request(url,headers={"Accept":"application/json","User-Agent":"MetVlc-Observacion/1.0"})
        with build_opener(NoRedirect).open(request,timeout=45) as response:
            payload=response.read(25_000_001)
            charset=response.headers.get_content_charset()
    except HTTPError as exc:
        # Nunca escribir la URL de autenticación ni la clave en logs.
        if exc.code in (401,403):
            raise RuntimeError("AEMET rechazó la clave; comprueba AEMET_API_KEY") from None
        raise RuntimeError(f"AEMET HTTP {exc.code}") from None
    except (URLError,TimeoutError):
        raise RuntimeError("Error de conexión con AEMET") from None
    if len(payload)>25_000_000:
        raise RuntimeError("Respuesta AEMET demasiado grande")
    for enc in dict.fromkeys([charset,"utf-8-sig","iso-8859-15"]):
        if not enc:
            continue
        try:
            return json.loads(payload.decode(enc))
        except (UnicodeError,LookupError,json.JSONDecodeError):
            continue
    raise RuntimeError("Respuesta JSON AEMET inválida")

def fetch_observations(key):
    envelope=download_json(ENDPOINT+"?"+urlencode({"api_key":key}))
    if not isinstance(envelope,dict) or str(envelope.get("estado"))!="200":
        status=envelope.get("estado") if isinstance(envelope,dict) else "desconocido"
        if str(status) in ("401","403"):
            raise RuntimeError("AEMET rechazó la clave; comprueba AEMET_API_KEY")
        raise RuntimeError("AEMET no devolvió una descarga válida")
    url=envelope.get("datos")
    if not isinstance(url,str):
        raise RuntimeError("AEMET no devolvió la URL temporal")
    parsed=urlsplit(url)
    if parsed.scheme!="https" or parsed.hostname!="opendata.aemet.es" or parsed.username or parsed.password or parsed.port not in (None,443):
        raise RuntimeError("URL temporal AEMET no válida")
    return download_json(url)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    source=parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--json",type=Path)
    source.add_argument("--descargar",action="store_true")
    parser.add_argument("--salida",type=Path,default=DATA/"precipitacion_aemet.json")
    args=parser.parse_args()
    catalog={s["code"]:s for s in json.loads((DATA/"estaciones_precipitacion_aemet.json").read_text())["stations"]}
    previous=json.loads(args.salida.read_text()) if args.salida.exists() else {}
    if args.descargar:
        key=os.environ.get("AEMET_API_KEY","").strip()
        if not key:
            raise SystemExit("Falta el secreto AEMET_API_KEY")
        raw=fetch_observations(key)
    else:
        raw=json.loads(args.json.read_text())
    out=build_snapshot(raw,catalog,previous,datetime.now(timezone.utc))
    temp=args.salida.with_suffix(".tmp")
    temp.write_text(json.dumps(out,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    temp.replace(args.salida)
    print(f"Captura AEMET validada: {len(out['stations'])}/{len(catalog)} estaciones")

if __name__=="__main__":
    main()
