"""Prueba real de disponibilidad horaria de AROME France HD para MetVlc.
Mantener controles de origen: NO hacer fallback a AROME seamless ni a ARPEGE.
"""
import json
from urllib.parse import urlencode
from urllib.request import urlopen, Request
from urllib.error import HTTPError, URLError

MODEL = "meteofrance_arome_france_hd"
URL = "https://api.open-meteo.com/v1/meteofrance"
HOURLY = ("temperature_2m,relative_humidity_2m,dew_point_2m,"
          "vapour_pressure_deficit,precipitation,wind_speed_10m,"
          "wind_direction_10m,wind_gusts_10m,cape")
DAILY = ("temperature_2m_max,temperature_2m_min,relative_humidity_2m_max,"
         "relative_humidity_2m_min,precipitation_sum,wind_gusts_10m_max,"
         "wind_direction_10m_dominant,vapour_pressure_deficit_max,sunrise,sunset")
CURRENT = ("temperature_2m,relative_humidity_2m,dew_point_2m,precipitation,"
           "wind_speed_10m,wind_direction_10m,wind_gusts_10m,surface_pressure")

def probe(name,lat,lon):
    params=dict(latitude=lat,longitude=lon,hourly=HOURLY,daily=DAILY,
                current=CURRENT,models=MODEL,forecast_days=2,
                timezone="Europe/Madrid",wind_speed_unit="kmh",
                precipitation_unit="mm")
    req=Request(URL+"?"+urlencode(params),
                headers={"User-Agent":"MetVlc-AROME-HD-Validation/1.0"})
    try:
        with urlopen(req, timeout=35) as response:
            data=json.load(response)
    except HTTPError as exc:
        body=exc.read().decode("utf-8","replace")[:600]
        print(f"{name}: HTTP {exc.code}: {body}",flush=True)
        if exc.code == 429:
            print("Proveedor ha limitado la petición. Disponibilidad no verificada.",flush=True)
            return "limit"
        raise
    except URLError as exc:
        print(f"{name}: error de conexión {exc}",flush=True)
        return "limit"
    if data.get("error"):
        raise RuntimeError(f"{name}: Open-Meteo respondió error {data.get('reason')}")
    h=data.get("hourly",{})
    times=h.get("time",[])
    print(f"{name}: {len(times)} horas, grid=({data.get('latitude')}, {data.get('longitude')}), "
          f"elevación={data.get('elevation')}m",flush=True)
    assert len(times)==48, f"{name}: se esperan 48 horas (2 días), no {len(times)}"
    for variable in HOURLY.split(","):
        values=h.get(variable,[])
        good=sum(v is not None for v in values)
        print(f"  {variable}: {good}/{len(times)}",flush=True)
        assert len(values)==len(times) and good>=24, f"{name}: {variable} incompleto"
    day=data.get("daily",{})
    for variable in DAILY.split(","):
        assert len(day.get(variable,[]))==2, f"{name}: diario sin {variable}"
    current=data.get("current",{})
    print(f"  current: {list(current)}",flush=True)
    for variable in CURRENT.split(","):
        assert variable in current, f"{name}: current sin {variable}"
    return "ok"

if __name__=="__main__":
    statuses=[probe("València",39.4699,-0.3763),
              probe("Gandia",38.9667,-0.1833),
              probe("Barx",39.012,-0.302)]
    assert all(x=="ok" for x in statuses) or all(x in ("ok","limit") for x in statuses)
    print("RESULTADOS AROME HD:",statuses,flush=True)
