#!/usr/bin/env python3
"""Descarga SIAR exclusivamente manual; acumulados de intervalos completos de 30 min UTC."""
import json, math, os, re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "hidrologia-saih" / "datos"
BASE = "https://servicio.mapa.gob.es/siarapi/API/V1/"
STEP = timedelta(minutes=30)
PERIODS = (1, 3, 4, 6, 8, 12, 24, 48, 72)
LOCAL = ZoneInfo("Europe/Madrid")

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def safe_error_detail(raw, token):
    """Diagnóstico limitado a códigos y categorías: nunca reproduce el JSON crudo."""
    try:
        data=json.loads(raw)
    except (ValueError, UnicodeError, TypeError):
        return "cuerpo vacío o no interpretable como JSON"
    if not isinstance(data,dict):
        return "JSON sin objeto de error"
    fields=("status","code","codigo","Codigo","CodigoError","errorCode","codigoError","MensajeRespuesta","error","message","mensaje","detail","title")
    codes=[]
    descriptions=[]
    # Solo inspeccionar campos de error conocidos; no imprimir sus valores libres.
    for key in fields:
        val=data.get(key)
        if isinstance(val,dict):
            for k,v in val.items():
                if k in fields and isinstance(v,(str,int)) and not isinstance(v,bool):
                    if k in fields[:7] and re.fullmatch(r"\d{1,4}",str(v)) and str(v)!=token:
                        codes.append(f"{k}={v}")
                    else:
                        descriptions.append(str(v))
        elif isinstance(val,(str,int)) and not isinstance(val,bool):
            if key in fields[:7] and re.fullmatch(r"\d{1,4}",str(val)) and str(val)!=token:
                codes.append(f"{key}={val}")
            else:
                descriptions.append(str(val))
    message=" ".join(descriptions).casefold()
    # Mostrar únicamente etiquetas fijas; no exponer tokens, URL, identificadores o contraseñas.
    categories=[]
    for pattern,label in (
        (r"caduc|expir","token o sesión caducados"),
        (r"token|clave|credential|credencial","mención de credenciales"),
        (r"forbidden|prohibid|denegad|access denied","acceso denegado"),
        (r"unauthori[sz]ed|no autoriz|no autentic|authentication","autenticación o autorización"),
        (r"permiso|permission|privileg","permisos"),
        (r"quota|cuota|l[ií]mite|exced|too many|rate limit","cuota o límite"),
        (r"internal server error|error interno","error interno del servidor"),
        (r"invalid|inv[aá]lid|incorrect","valor inválido"),
    ):
        if re.search(pattern,message):
            categories.append(label)
    details=codes+categories
    if not details:
        return "JSON sin código o mensaje de error reconocible"
    return "; ".join(dict.fromkeys(details))

def request(path, token, params=()):
    print(f"SIAR: consultando {path}", flush=True)
    url = BASE + path + "?" + urlencode([("token", token), *params])
    try:
        with build_opener(NoRedirect).open(Request(url, headers={"Accept":"application/json","User-Agent":"MetVlc-Observacion/1.0"}), timeout=55) as resp:
            raw = resp.read(20_000_001)
    except HTTPError as e:
        # Leer el cuerpo de error de forma acotada; no volcarlo al log.
        mime = e.headers.get_content_type() if e.headers else ""
        kind = "JSON" if mime == "application/json" or mime.endswith("+json") else "HTML" if mime == "text/html" else "otro"
        try: detail=safe_error_detail(e.read(8192),token) if kind=="JSON" else "sin diagnóstico JSON"
        except Exception: detail="no se pudo leer el diagnóstico"
        raise RuntimeError(f"SIAR HTTP {e.code} en {path}; respuesta {kind}. Detalle seguro: {detail}.") from None
    except (URLError, TimeoutError, ValueError):
        raise RuntimeError("Error de conexión SIAR") from None
    if len(raw)>20_000_000:
        raise RuntimeError("Respuesta SIAR demasiado grande")
    try:
        data=json.loads(raw)
    except (ValueError, UnicodeError):
        raise RuntimeError("Respuesta SIAR no es JSON") from None
    if not isinstance(data,dict) or data.get("MensajeRespuesta") or "datos" not in data:
        raise RuntimeError(f"SIAR rechazó {path} o devolvió un formato inesperado. Detalle seguro: {safe_error_detail(raw,token)}")
    return data["datos"]

def coord(value, axis):
    # Formato DMS compacto del catálogo: DDMMSSmmmH (longitud puede tener 3 grados).
    m=re.fullmatch(r"(\d{2,3})(\d{2})(\d{5})([NSEW])",str(value).strip().upper())
    if not m: return None
    d,minutes,sec,hem=m.groups()
    if int(minutes)>=60 or int(sec)>=60000 or hem not in ("EW" if axis=="lon" else "NS"): return None
    n=int(d)+int(minutes)/60+int(sec)/3600000
    return -n if hem in "WS" else n

def distance(a,b):
    x,y=map(math.radians,a); u,v=map(math.radians,b)
    h=math.sin((y-v)/2)**2+math.cos(y)*math.cos(v)*math.sin((x-u)/2)**2
    return 6371*2*math.asin(min(1,math.sqrt(h)))

def select_stations(raw, targets):
    if not isinstance(raw,list): raise ValueError("Catálogo SIAR inválido")
    candidates={}
    for row in raw:
        if not isinstance(row,dict) or row.get("Fecha_Baja"): continue
        code=str(row.get("Codigo","")).strip()
        lon,lat=coord(row.get("Longitud"),"lon"),coord(row.get("Latitud"),"lat")
        if not re.fullmatch(r"[A-Z]{1,3}\d{1,5}",code) or lon is None or lat is None: continue
        if not (-3.5<=lon<=1 and 37.5<=lat<=41.2): continue
        candidates[code]={"code":code,"name":str(row.get("Estacion") or code),"coordinates":[lon,lat],"related":[]}
    chosen={}
    for target in targets:
        p=target["properties"]
        if p.get("tipo") not in ("embalse","aforo"): continue
        if not candidates: break
        s=min(candidates.values(),key=lambda s:distance(s["coordinates"],target["geometry"]["coordinates"]))
        km=distance(s["coordinates"],target["geometry"]["coordinates"])
        if km<=25:
            chosen.setdefault(s["code"],s)["related"].append({"name":p["nombre"],"distance_km":round(km,1)})
    if len(chosen)<3: raise ValueError("Catálogo SIAR: cobertura insuficiente o coordenadas no reconocidas")
    return chosen

def timestamp(row):
    try:
        date=datetime.fromisoformat(str(row["Fecha"]).replace("Z","+00:00")).date()
        h=int(row["HorMin"])
        if h==2400: return datetime.combine(date,datetime.min.time(),timezone.utc)+timedelta(days=1)
        if h<0 or h//100>=24 or h%100 not in (0,30): return None
        return datetime.combine(date,datetime.min.time(),timezone.utc)+timedelta(hours=h//100,minutes=h%100)
    except (ValueError,TypeError,KeyError): return None

def precip(value):
    try:
        if isinstance(value,bool): return None
        x=float(value)
        return x if math.isfinite(x) and 0<=x<=1000 else None
    except (ValueError,TypeError): return None

def total(samples,end,n):
    if n<=0: return None
    values=[samples.get(end-i*STEP) for i in range(n)]
    return round(math.fsum(values),1) if all(v is not None for v in values) else None

def build(raw, catalog, now):
    if not isinstance(raw,list): raise ValueError("Observaciones SIAR sin lista")
    samples={code:{} for code in catalog}
    for r in raw:
        if not isinstance(r,dict): continue
        code=str(r.get("Estacion","")).strip()
        if code not in samples: continue
        t=timestamp(r)
        if not t or not now-timedelta(hours=96)<=t<=now: continue
        v=precip(r.get("Precipitacion"))
        s=samples[code]
        s[t]=None if t in s and s[t]!=v else v
    out={}
    fresh=0
    for code,s in samples.items():
        valid=[t for t,v in s.items() if v is not None]
        if not valid: continue
        end=max(valid)
        if now-end<=timedelta(hours=4): fresh+=1
        totals={f"{h}h":total(s,end,h*2) for h in PERIODS}
        local=end.astimezone(LOCAL)
        midnight=local.replace(hour=0,minute=0,second=0,microsecond=0).astimezone(timezone.utc)
        totals["day"]=total(s,end,(end-midnight)//STEP) if local.date()==now.astimezone(LOCAL).date() else None
        out[code]={"measured_at_utc":end.isoformat(),"totals":totals}
    if fresh<min(3,len(catalog)): raise ValueError("SIAR: cobertura reciente insuficiente; se conserva última captura")
    return {"version":1,"status":"published","source":"MAPA · SiAR","source_url":"https://servicio.mapa.gob.es/siarweb/","captured_at":now.isoformat(timespec="seconds"),"catalog":list(catalog.values()),"stations":out}

def main():
    raw_token=os.environ.get("SIAR_API_TOKEN","")
    token=raw_token.strip()
    if not token: raise SystemExit("Falta SIAR_API_TOKEN")
    print(f"SIAR: secreto presente; longitud tras recorte: {len(token)} caracteres; espacios exteriores retirados: {len(raw_token)!=len(token)}", flush=True)
    now=datetime.now(timezone.utc)
    catalog=select_stations(request("Info/ESTACIONES",token),json.loads((DATA/"estaciones.geojson").read_text())["features"])
    limits=request("Info/ACCESOS",token)
    if isinstance(limits,list) and len(limits)==1: limits=limits[0]
    if not isinstance(limits,dict): raise ValueError("SIAR: no se pudieron verificar los límites")
    start=(now-timedelta(hours=76)).date()
    days=(now.date()-start).days+1
    estimate=days*48*len(catalog)
    for maxkey,usedkey,required in (
        ("MaxRegistrosMinuto","RegistrosAcumuladosMinuto",estimate),
        ("MaxRegistrosDia","RegistrosAcumuladosDia",estimate),
        ("MaxAccesosMinuto","NumAccesosMinutoActual",1),
        ("MaxAccesosDia","NumAccesosDiaActual",1)):
        try: remaining=int(limits[maxkey])-int(limits[usedkey])
        except (KeyError,ValueError,TypeError): raise ValueError("SIAR: límites no reconocidos") from None
        if remaining<required: raise ValueError("SIAR: cuota insuficiente para consulta completa; no se realiza descarga")
    params=[("Id",c) for c in sorted(catalog)]+[("FechaInicial",start.isoformat()),("FechaFinal",now.date().isoformat())]
    raw=request("Datos/Horarios/ESTACION",token,params)
    snapshot=build(raw,catalog,now)
    dest=DATA/"precipitacion_siar.json"
    temp=dest.with_suffix(".tmp")
    temp.write_text(json.dumps(snapshot,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    temp.replace(dest)
    print(f"SIAR: {len(snapshot['stations'])}/{len(catalog)} estaciones publicadas")

if __name__=="__main__":
    try: main()
    except (RuntimeError, ValueError) as exc: raise SystemExit(str(exc)) from None
