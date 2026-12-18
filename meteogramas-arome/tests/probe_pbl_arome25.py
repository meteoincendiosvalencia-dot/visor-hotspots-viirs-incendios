"""Validar si Open-Meteo entrega PBL auténtica para AROME 2,5 km, sin Best Match.
La ausencia o error se registra como no disponible; nunca se usa GFS como reemplazo.
"""
from urllib.request import urlopen,Request
from urllib.parse import urlencode
from urllib.error import HTTPError,URLError
import json
for endpoint in ("/v1/meteofrance","/v1/forecast"):
    params=dict(latitude=39.4699,longitude=-0.3763,forecast_days=2,
                models="meteofrance_arome_france0025",hourly="boundary_layer_height",
                timezone="Europe/Madrid")
    url="https://api.open-meteo.com"+endpoint+"?"+urlencode(params)
    try:
        with urlopen(Request(url,headers={"User-Agent":"MetVlc-AROME-PBL-Check/1.0"}),timeout=20) as r:
            d=json.load(r)
        h=d.get("hourly",{})
        v=h.get("boundary_layer_height",[])
        valid=sum(x is not None for x in v)
        print(endpoint,"hours",len(v),"valid",valid,"values",v[:5],flush=True)
    except HTTPError as e:
        print(endpoint,"HTTP",e.code,e.read()[:400],flush=True)
    except URLError as e:
        print(endpoint,"connection",e,flush=True)
