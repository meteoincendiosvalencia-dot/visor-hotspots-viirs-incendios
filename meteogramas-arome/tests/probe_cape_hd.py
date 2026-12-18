"""Comprueba si Open-Meteo da CAPE NATIVO para AROME HD (y nunca fallback seamless)."""
import json
from urllib.parse import urlencode
from urllib.request import urlopen,Request
from urllib.error import HTTPError,URLError

url="https://api.open-meteo.com/v1/meteofrance?"+urlencode({
    "latitude":39.4699,"longitude":-0.3763,"forecast_days":2,
    "hourly":"cape","models":"meteofrance_arome_france_hd",
    "timezone":"Europe/Madrid"})
print("Consultando CAPE en modelo HD explícito",flush=True)
try:
    with urlopen(Request(url,headers={"User-Agent":"MetVlc-AROME-HD-CAPE-Probe/1.0"}),timeout=30) as resp:
        obj=json.load(resp)
    print("error=",obj.get("error"),"reason=",obj.get("reason"),flush=True)
    h=obj.get("hourly",{})
    capes=h.get("cape",[])
    print("CAPE-HD longitud=",len(capes),"no_null=",sum(x is not None for x in capes),
          "primeros=",capes[:8],flush=True)
    if not capes or not any(v is not None for v in capes): print("RESULTADO: SIN CAPE HD",flush=True)
    else: print("RESULTADO: CAPE HD DISPONIBLE",flush=True)
except HTTPError as exc:
    print("RESULTADO: ERROR HTTP",exc.code,exc.read()[:500],flush=True)
except URLError as exc:print("RESULTADO: ERROR DE RED",repr(exc),flush=True)
